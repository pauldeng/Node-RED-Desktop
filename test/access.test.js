import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { App, answers, freePort, project, settings, sleep, until } from './app.js';


test('a new project cannot get a dangerous name', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Main', await freePort())));
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  const refused = { '..': 'not permitted', 'settings.json.bak': 'not permitted', 'com1.txt': 'not permitted', 'a/b': 'not permitted', 'main': 'already exists' };
  for (const [name, reason] of Object.entries(refused)) {
    await app.type(await app.field('Name'), name);
    await app.click('.v-dialog .v-btn', 'save');
    assert.match(await app.message(), new RegExp(reason), name);
    await app.screenshot(`name-${reason.replace(' ', '-')}`);
    await app.messageGone();
  }
  assert.deepEqual(app.readSettings().projects.map(p => p.name), ['Main']);

  await app.type(await app.field('Name'), 'Second');
  await app.click('.v-dialog .v-btn', 'save');
  assert.equal(await app.message(), 'Project saved successfully');
});

test('CI: a delete never removes a folder that is not only the folder of this project', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('..', await freePort()), project('Main', await freePort()), project('/main', await freePort())));
  fs.mkdirSync(path.join(app.data, 'Main'));
  fs.writeFileSync(path.join(app.data, 'Main/flows.json'), '[]');
  await app.start();
  await app.openManager();

  for (const [name, reason] of [['..', /with this name/], ['Main', /different project/], ['/main', /with this name/]]) {
    const count = app.readSettings().projects.length;
    await app.click('.name-chip', name, 3);
    await app.click('.v-list-item', 'delete');
    await app.click('.v-dialog .v-btn', 'delete');
    assert.match(await app.message(), reason);
    await app.screenshot(`delete-shared-${count}`);
    assert.equal(app.readSettings().projects.length, count - 1);
    assert.ok(fs.existsSync(path.join(app.data, 'Main/flows.json')));
    await app.messageGone();
    await until('the list shows it', async () => await app.read(`document.querySelectorAll('.name-chip').length`) === count - 1);
  }
});

test('an old project with a name that is now refused still saves and starts', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('logs', port)));
  await app.start();
  await app.openManager();

  await app.click('.name-chip', 'logs');
  await app.type('.v-dialog textarea', 'still works');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');
  assert.equal(app.readSettings().projects[0].description, 'still works');

  await app.click('tbody .v-checkbox-btn input');
  await app.click('.v-btn', 'start');
  await until('Node-RED starts', async () => (await fetch(`http://127.0.0.1:${port}/red/admin/settings`)).ok);
});

const lan = Object.values(os.networkInterfaces()).flat().find(item => item.family === 'IPv4' && !item.internal).address;
const start = app => app.click('tbody .v-checkbox-btn input').then(() => app.click('.v-btn', 'start'));
const openEditor = async (app, name) => {
  await app.click('.name-chip', name);
  await app.click('.v-tab', 'info');
  await app.click('.v-dialog .v-btn', 'editor local');
};

// The editor window covers the manager window: bring the manager to the front, as the taskbar does.
const backToManager = async app => {
  await app.attach('index.html');
  app.xdotool('search', '--onlyvisible', '--name', `^${await app.read('document.title')}$`, 'windowraise', 'windowfocus', '--sync');
};

test('CI: the network can connect to a new project only after the user permits it', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings());
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  await app.type('.v-dialog input[type=number]', String(port));
  assert.equal(await app.read(`document.querySelector('.v-switch input').checked`), false);
  await app.find('.v-dialog .v-switch');
  await app.screenshot('network-1-new');
  await app.click('.v-dialog .v-btn', 'save');
  await until('the save', () => app.readSettings().projects[0]?.settings.uiHost === '127.0.0.1');

  await start(app);
  await until('Node-RED starts', () => answers(port));
  assert.equal(await answers(port, lan), false);

  // The saved address uses `localhost`.
  await openEditor(app, 'Project0');
  await app.attach(`localhost:${port}`);
  await app.find('#red-ui-header-button-deploy');
  await backToManager(app);
  await app.click('.v-tab', 'settings');
  await app.click('.v-dialog .v-switch input');
  await app.find('.v-dialog .v-alert');
  await app.screenshot('network-2-warning');
  await app.click('.v-dialog .v-btn', 'update');
  await until('the save', () => app.readSettings().projects[0].settings.uiHost === '0.0.0.0');
  await app.click('.name-chip', 'Project0');
  await app.click('.v-tab', 'info');
  await app.click('.v-dialog .v-btn', 'restart');
  await until('the network can connect', () => answers(port, lan));
});

test('CI: a project with a login needs the password, and an edit keeps it', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port)));
  await app.start();
  await app.openManager();

  await app.click('.name-chip', 'Demo');
  await app.click('.v-checkbox label', 'enabled security');
  await app.click('.v-expansion-panel-title', 'security users');
  await app.click('.v-expansion-panel-text .v-expansion-panel-title');
  await app.type(await app.field('User'), 'admin');
  await app.type(await app.field('Password'), 'secret');
  await app.click('.v-dialog .v-btn', 'update');
  const users = () => app.readSettings().projects[0].settings.adminAuth?.users;
  const [{ password }] = await until('the save', users);
  assert.match(password, /^\$2[aby]\$/); // not the text of the user

  await app.click('.name-chip', 'Demo');
  await app.type(await app.field('Admin title'), 'Plant');
  await app.click('.v-dialog .v-btn', 'update');
  await until('the second save', () => app.readSettings().projects[0].settings.editorTheme.page.title === 'Plant');
  assert.equal(users()[0].password, password);

  await start(app);
  const url = `http://127.0.0.1:${port}/red/admin`;
  await until('Node-RED asks for a login', async () => (await fetch(`${url}/settings`)).status === 401);
  const login = async word => (await fetch(`${url}/auth/token`, { method: 'POST', body: new URLSearchParams({ client_id: 'node-red-admin', grant_type: 'password', scope: '*', username: 'admin', password: word }) })).status;
  assert.equal(await login('wrong'), 403);
  assert.equal(await login('secret'), 200);
});

test('a project from an old version keeps its network access and shows the warning', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Old', port)));
  await app.start();
  await app.openManager();
  await app.click('.name-chip', 'Old');
  assert.equal(await app.read(`document.querySelector('.v-switch input').checked`), true);
  await app.find('.v-dialog .v-alert');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');
  await start(app);
  await until('the network can connect', () => answers(port, lan));
});

test('the app accepts the certificate of a project, and no other bad certificate on the network', async t => {
  const app = await App.create(t);
  const pem = name => {
    const [key, cert] = ['key', 'cert'].map(kind => path.join(app.dir, `${name}.${kind}`));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test', '-keyout', key, '-out', cert], { stdio: 'ignore' });
    return { key, cert };
  };
  const mine = pem('mine'), other = pem('other');
  let connections = 0, requests = 0;
  const server = https.createServer({ key: fs.readFileSync(other.key), cert: fs.readFileSync(other.cert) }, (_, response) => { requests++; response.end('hello'); });
  server.on('connection', () => connections++);
  await new Promise(resolve => server.listen(0, lan, resolve));
  t.after(() => server.close());

  const port = await freePort();
  app.writeSettings(settings(
    project('Mine', port, { autoStart: true, UrlAdmin: `https://${lan}:${port}/red/admin/`, settings: { https: { enabled: true, ...mine } } }),
    project('Other', await freePort(), { autoStart: true, UrlAdmin: `https://${lan}:${server.address().port}/` })
  ));
  await app.start();
  await app.openManager();

  await openEditor(app, 'Mine');
  await app.attach(`${lan}:${port}`);
  await app.find('#red-ui-header-button-deploy');
  await backToManager(app);
  await app.click('.v-dialog .v-btn:has(.mdi-close)');
  await openEditor(app, 'Other');
  await until('the app connects', () => connections > 0);
  await sleep(1500);
  assert.equal(requests, 0);
});

test('a static folder cannot show the private data of the app', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Main', await freePort())));
  const link = path.join(app.dir, 'link');
  fs.symlinkSync(app.data, link);
  const early = path.join(app.dir, 'early'); // the project folder does not exist before the first start
  fs.symlinkSync('Node-RED/Main', early);
  await app.start();
  await app.openManager();

  await app.click('.name-chip', 'Main');
  for (const folder of ['.', 'Node-RED/Main/not-there', link, early]) {
    await app.type('input[title="Select static folder"]', folder);
    await app.click('.v-dialog .v-btn', 'update');
    assert.match(await app.message(), /without a login/, folder);
    await app.screenshot('static-refused');
    assert.equal(app.readSettings().projects[0].settings.StaticFolder, 'static');
    await app.messageGone();
  }

  await app.type('input[title="Select static folder"]', 'not-there-yet');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');
});

test('the app opens only http and https addresses', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Main', await freePort(), { UrlAdmin: 'file:///etc/hostname' })));
  await app.start();
  await app.openManager();
  await openEditor(app, 'Main');
  await until('the app refuses', () => app.log.includes('Only http and https addresses are permitted: file:///etc/hostname'));
});
