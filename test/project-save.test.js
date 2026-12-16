import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { readSettings, writeSettings } from './setup.js';

const { default: Settings_file } = await import('../electron/services/Settings_file.js');
const { default: ControlProject } = await import('../electron/model/ControlProject.js');
const { default: Workers } = await import('../electron/services/childProcess/ChildProcessManagerRED.js');

const freePort = () => new Promise(resolve => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('saving the form keeps settings it does not edit, and Node-RED receives them', async (t) => {
  await Settings_file.initCheckFile();
  const uiPort = await freePort();
  const file = readSettings();
  file.app.startupProjectWindow.enabled = false;
  Object.assign(file.projects[0], { gitFolder: '/somewhere', custom: 1 });
  Object.assign(file.projects[0].settings, { credentialSecret: 'abc', fileWorkingDirectory: '/data' });
  Object.assign(file.projects[0].settings.editorTheme, { theme: 'my-theme', tours: false });
  file.projects[0].settings.editorTheme.projects.workflow = { mode: 'auto' };
  writeSettings(file);

  const form = structuredClone(file.projects[0]);
  // The form only knows its own fields; live data and other keys must not matter.
  form.projectsStatus = { text: 'running' };
  for (const key of ['contextStorage', 'credentialSecret', 'fileWorkingDirectory']) delete form.settings[key];
  form.settings.editorTheme = { page: { title: 'New title' }, projects: { enabled: false } };
  form.description = 'changed';
  form.uiPort = String(uiPort); // text fields send strings
  form.adminAuth = true;
  const password = randomUUID(); // the worker is briefly reachable from the network
  form.settings.adminAuth = { type: 'credentials', users: [{ username: 'me', password, permissions: '*' }] };
  assert.deepEqual(await ControlProject.update(form), { status: true });

  const saved = readSettings().projects[0];
  assert.equal(saved.description, 'changed');
  assert.equal(saved.uiPort, uiPort);
  assert.equal(saved.settings.uiPort, uiPort);
  assert.equal(saved.gitFolder, '/somewhere');
  assert.equal(saved.custom, 1);
  assert.equal('projectsStatus' in saved, false);
  assert.equal(saved.settings.credentialSecret, 'abc');
  assert.equal(saved.settings.fileWorkingDirectory, '/data');
  assert.deepEqual(saved.settings.contextStorage, file.projects[0].settings.contextStorage);
  assert.deepEqual(saved.settings.editorTheme, {
    page: { title: 'New title' }, projects: { enabled: false, workflow: { mode: 'auto' } }, theme: 'my-theme', tours: false
  });

  // End to end: the worker really runs with the saved settings.
  t.after(() => Workers.stopWorker(saved.id, saved.name));
  await Workers.starWorker(saved.id, saved.name);
  const base = `http://127.0.0.1:${uiPort}/red/admin`;
  // Node-RED answers before it has finished loading, so ask until it has.
  const until = async (ask) => {
    for (let i = 0; i < 80; i++) {
      const value = await ask().catch(() => null);
      if (value) return value;
      await new Promise(r => setTimeout(r, 250));
    }
    assert.fail('Node-RED did not start');
  };
  const token = await until(() => fetch(`${base}/auth/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: 'node-red-admin', grant_type: 'password', scope: '*', username: 'me', password })
  }).then(r => r.ok ? r.json() : null));
  const live = await until(() => fetch(`${base}/settings`, { headers: { Authorization: `Bearer ${token.access_token}` } })
    .then(r => r.json()).then(v => v.context?.stores?.length ? v : null));
  assert.deepEqual(live.context.stores.sort(), ['file', 'memoryOnly']);
  assert.match(await fetch(`${base}/`).then(r => r.text()), /<title>New title<\/title>/);
});

test('saving keeps limited permissions and extra user fields', async () => {
  for (const permissions of [['flows.read'], '']) { // '' means no access in Node-RED
    const file = readSettings();
    const user = file.projects[0].settings.adminAuth.users[0];
    Object.assign(user, { permissions, image: 'me.png' });
    writeSettings(file);
    const form = structuredClone(file.projects[0]);
    delete form.settings.adminAuth.users[0].image;
    assert.equal((await ControlProject.update(form)).status, true);
    assert.deepEqual(readSettings().projects[0].settings.adminAuth.users, [user]);
  }
});

test('an earlier save that lost contextStorage is repaired', async () => {
  const file = readSettings();
  delete file.projects[0].settings.contextStorage;
  writeSettings(file);
  assert.equal((await ControlProject.update(structuredClone(file.projects[0]))).status, true);
  assert.equal(readSettings().projects[0].settings.contextStorage.file.module, 'localfilesystem');
});

test('an unknown project or a bad port changes nothing', async () => {
  const before = readSettings();
  const form = structuredClone(before.projects[0]);
  assert.equal((await ControlProject.update({ ...form, id: 'nope' })).status, false);
  assert.equal((await ControlProject.update({ ...form, uiPort: '70000' })).status, false);
  assert.deepEqual(readSettings(), before);
});

test('simultaneous changes are all kept', async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => Settings_file.update(s => { s.app[`k${i}`] = i; })));
  const { app } = readSettings();
  for (let i = 0; i < 20; i++) assert.equal(app[`k${i}`], i);
  await assert.rejects(Settings_file.update(() => { throw new Error('no'); }), /no/);
  await Settings_file.update(s => { s.app.after = true; }); // one failure does not block the queue
  assert.equal(readSettings().app.after, true);
});

test('adding a project writes a complete project', async () => {
  const form = structuredClone(readSettings().projects[0]);
  Object.assign(form, { name: 'Second', autoStart: false, adminAuth: false, uiPort: 1899 });
  delete form.settings.contextStorage;
  assert.deepEqual(await ControlProject.add(form), { status: true });
  const added = readSettings().projects.at(-1);
  assert.equal(added.name, 'Second');
  assert.notEqual(added.id, form.id);
  assert.equal(added.settings.adminAuth, null);
  assert.equal(added.settings.contextStorage.default, 'memoryOnly');
  assert.equal((await ControlProject.add(form)).status, false); // same name
});
