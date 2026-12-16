import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

const git = (folder, ...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], { encoding: 'utf8' });
const flow = label => [{ id: 'tab', type: 'tab', label }, { id: 'broker', type: 'mqtt-broker', name: 'Broker', broker: '127.0.0.1', port: '1', autoConnect: false }];
const indent = value => JSON.stringify(value, null, 4);

// The encrypted format of Node-RED (flows_cred.json).
function encrypt(value, key) {
  const iv = randomBytes(16), cipher = createCipheriv('aes-256-ctr', createHash('sha256').update(key).digest(), iv);
  return JSON.stringify({ $: iv.toString('hex') + cipher.update(JSON.stringify(value), 'utf8', 'base64') + cipher.final('base64') });
}

// A clone, as the user makes it with Git.
function clone(app, name, files) {
  const origin = path.join(app.dir, `${name}-origin`), folder = path.join(app.dir, name);
  fs.mkdirSync(origin);
  git(origin, 'init', '-q');
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(origin, file), text);
  git(origin, 'add', '.');
  git(origin, 'commit', '-q', '-m', 'flows');
  git(app.dir, 'clone', '-q', origin, folder);
  return folder;
}

async function openGitFolder(app, folder) {
  const windows = () => app.xdotool('search', '--onlyvisible', '--name', '.').split('\n').length;
  const before = windows();
  await app.click('.v-dialog .v-btn', 'open git folder');
  await until('the folder dialog', () => windows() > before);
  await sleep(500);
  await app.focus();
  const dialog = app.xdotool('getwindowfocus');
  app.xdotool('windowsize', dialog, 1000, 600, 'windowmove', dialog, 0, 0);
  await sleep(500);
  app.xdotool('type', '--delay', '15', folder);
  await sleep(500);
  await app.screenshot('git-0-dialog');
  await app.moveTo([950, 570]); // Open
  app.xdotool('click', 1); // closes the list of names
  await sleep(300);
  app.xdotool('click', 1);
  await until('the dialog closes', () => windows() === before);
  await app.focus();
}

const messageGone = app => until('the message closes', async () => !await app.read(`document.querySelector('.v-snackbar__content')`));
const startFirst = async app => {
  await until('the list shows it', async () => await app.read(`document.querySelectorAll('.name-chip').length`) === app.readSettings().projects.length);
  await app.click('tbody .v-checkbox input');
  await app.click('.v-btn', 'start');
};

test('a cloned Git folder opens with its original key, Deploy saves in it, and a delete keeps it', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings());
  const files = { 'flows.json': indent(flow('From Git')), 'flows_cred.json': encrypt({ broker: { user: 'me', password: 'secret-1' } }, 'original') };
  const folder = clone(app, 'my-flows', files);
  const unchanged = () => Object.entries(files).forEach(([file, text]) => assert.equal(fs.readFileSync(path.join(folder, file), 'utf8'), text));
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  await openGitFolder(app, folder);

  await app.type(await app.field('Credentials key'), 'wrong');
  await app.screenshot('git-1-encrypted');
  await app.type(await app.field('Port'), String(port));
  await app.click('.v-dialog .v-btn', 'save');
  assert.match(await app.message(), /This key does not open flows_cred.json/);
  assert.equal(git(folder, 'status', '--porcelain'), '');
  await app.type(await app.field('Credentials key'), 'original');
  await app.click('.v-dialog .v-btn', 'save');
  await until('the save', () => app.readSettings().projects[0]?.gitFolder === folder);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'package.json')))['node-red'], { settings: { flowFile: 'flows.json', credentialsFile: 'flows_cred.json' } });
  unchanged();

  await startFirst(app);
  const api = (url, options) => fetch(`http://127.0.0.1:${port}/red/admin/${url}`, options).then(response => response.json());
  await until('the flows of the clone load', async () => (await api('flows'))[0]?.label === 'From Git');
  assert.equal((await api('credentials/mqtt-broker/broker')).user, 'me');
  unchanged();

  await api('flows', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Node-RED-API-Version': 'v2' }, body: JSON.stringify({ flows: flow('Changed').map(node => node.id === 'broker' ? { ...node, credentials: { user: 'me', password: 'secret-2' } } : node) }) });
  assert.match(git(folder, 'diff', 'flows.json'), /\+.*Changed/);
  assert.match(git(folder, 'diff', 'flows_cred.json'), /\+.*"\$"/);
  assert.doesNotMatch(git(folder, 'diff'), /secret-/);

  // Git for this project cannot be changed in the form.
  await app.click('.name-chip', 'my-flows');
  await app.find(await app.field('Git folder'));
  await app.screenshot('git-2-project');
  await app.click('.v-dialog .v-btn', 'update');
  await messageGone(app);
  assert.equal(app.readSettings().projects[0].settings.flowFile, 'my-flows');

  await app.click('.name-chip', 'my-flows', 3);
  await app.click('.v-list-item', 'delete');
  await app.screenshot('git-3-delete');
  await app.click('.v-dialog .v-btn', 'delete');
  await until('the project is gone', () => !app.readSettings().projects.length && !fs.existsSync(path.join(app.data, 'my-flows')));
  for (const file of ['.git/HEAD', 'flows.json', 'flows_cred.json', 'package.json']) assert.ok(fs.existsSync(path.join(folder, file)), file);
  assert.match(fs.readFileSync(path.join(folder, 'flows.json'), 'utf8'), /Changed/);
});

test('the app keeps the other data in package.json, and refuses a folder that it must not use', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Main', await freePort())));
  fs.mkdirSync(path.join(app.data, 'Main'));
  git(path.join(app.data, 'Main'), 'init', '-q');
  const original = '{\n\t"name": "mine",\n\t"scripts": { "x": "y" },\n\t"node-red": { "version": ">=4" }\n}\n';
  const folder = clone(app, 'two', { 'a.json': indent(flow('A')), 'b.json': indent(flow('B')), 'other.json': '{}', 'package.json': original });
  fs.mkdirSync(path.join(folder, 'sub'));
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  for (const [wrong, reason] of [[path.join(app.data, 'Main'), /Node-RED folder/], [path.join(folder, 'sub'), /Select the top folder/]]) {
    await openGitFolder(app, wrong);
    assert.match(await app.message(), reason);
    await messageGone(app);
  }
  await openGitFolder(app, folder);
  await app.click('.v-dialog .v-select:has(input)');
  await app.click('.v-list-item', 'b.json');
  await app.click(await app.field('Credentials key'));
  await app.screenshot('git-4-new-key');
  await app.type(await app.field('Credentials key'), ' ');
  await app.key('BackSpace');
  await app.find('.v-dialog .v-alert');
  await app.screenshot('git-5-no-key');
  await app.type(await app.field('Port'), String(await freePort()));
  await app.click('.v-dialog .v-btn', 'save');
  const saved = await until('the save', () => app.readSettings().projects[1]);
  assert.equal(saved.settings.credentialSecret, undefined);
  const text = fs.readFileSync(path.join(folder, 'package.json'), 'utf8');
  assert.deepEqual(JSON.parse(text), { name: 'mine', scripts: { x: 'y' }, 'node-red': { version: '>=4', settings: { flowFile: 'b.json', credentialsFile: 'b_cred.json' } } });
  assert.match(text, /^\{\n\t"name"[^]*\}\n$/);

  await messageGone(app);
  await app.click('.v-btn', 'new project');
  fs.symlinkSync(folder, `${folder}-link`); // a different path to the same clone
  await openGitFolder(app, `${folder}-link`);
  await app.type(await app.field('Name'), 'Again');
  await app.type(await app.field('Port'), String(await freePort()));
  await app.click('.v-dialog .v-btn', 'save');
  assert.match(await app.message(), /"two" already uses this Git folder/);
});

test('a project that uses Git does not start without Git or without its names in package.json', async t => {
  const app = await App.create(t);
  const port = await freePort();
  const folder = clone(app, 'flows', { 'flows.json': indent(flow('From Git')), 'package.json': '{}' });
  const demo = project('Demo', port, { gitFolder: folder });
  Object.assign(demo.settings, { flowFile: 'flows' });
  demo.settings.editorTheme.projects.enabled = true;
  app.writeSettings(settings(demo));
  const { PATH } = app.env;
  app.env.PATH = path.join(app.dir, 'empty');
  await app.start();
  app.env.PATH = PATH;
  await app.openManager();
  await startFirst(app);
  await until('the error', () => app.log.includes('Git is not installed'));
  await app.click('.v-btn', 'new project');
  await app.screenshot('git-6-not-installed');
  await app.quit();

  await app.start();
  await app.openManager();
  await startFirst(app);
  await until('the error', () => app.log.includes('must contain the names of the flow file'));
  assert.equal(await fetch(`http://127.0.0.1:${port}/`).catch(() => 'stopped'), 'stopped');

  fs.writeFileSync(path.join(folder, 'package.json'), indent({ 'node-red': { settings: { flowFile: 'flows.json', credentialsFile: 'flows_cred.json' } } }));
  await app.click('.v-btn', 'start');
  await until('the flows load', async () => (await (await fetch(`http://127.0.0.1:${port}/red/admin/flows`)).json())[0]?.label === 'From Git');
  assert.equal(fs.realpathSync(path.join(app.data, 'Demo/projects/flows')), folder);
});
