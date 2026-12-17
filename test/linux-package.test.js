import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { answers, App, freePort, project, settings, sleep, until } from './app.js';

// A copy from the .deb or the .rpm: the user cannot write to the app folder.
async function createInstalled(t) {
  const app = await App.create(t);
  fs.writeFileSync(path.join(app.dir, 'resources/linux-package'), '');
  fs.rmdirSync(app.data);
  app.env.XDG_DATA_HOME = path.join(app.dir, 'share');
  app.env.XDG_CONFIG_HOME = path.join(app.dir, 'config');
  app.env.HOME = path.join(app.dir, 'home'); // a fault in the app must not open the projects of the developer
  for (const folder of [app.env.XDG_DATA_HOME, app.env.XDG_CONFIG_HOME, app.env.HOME]) fs.mkdirSync(folder);
  app.base = path.join(app.env.XDG_DATA_HOME, 'Node-RED-Desktop');
  app.data = path.join(app.base, 'Node-RED');
  app.settingsPath = path.join(app.data, 'settings.json');
  app.profileArgs = [];
  app.profile = path.join(app.data, '.profile');
  fs.mkdirSync(app.data, { recursive: true });
  fs.chmodSync(app.dir, 0o555);
  return app;
}

test('CI: an installed Linux copy keeps all its data in the data folder of the user', async t => {
  const app = await createInstalled(t);
  const port = await freePort();
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-keyout', path.join(app.base, 'my.key'), '-out', path.join(app.base, 'my.cert')], { stdio: 'ignore' });
  fs.mkdirSync(path.join(app.base, 'www'));
  fs.writeFileSync(path.join(app.base, 'www/hello.txt'), 'hello');
  const main = path.join(app.data, 'Main');
  fs.mkdirSync(main);
  fs.writeFileSync(path.join(main, 'flows.json'), JSON.stringify([
    { id: 'tab', type: 'tab', label: 'Flow' },
    { id: 'in', z: 'tab', type: 'inject', props: [{ p: 'payload' }], payload: 'hello', payloadType: 'str', once: true, onceDelay: 0.1, wires: [['out']] },
    { id: 'out', z: 'tab', type: 'file', filename: 'result.txt', filenameType: 'str', appendNewline: false, overwriteFile: 'true', wires: [[]] }
  ]));
  const before = fs.readdirSync(app.dir);
  app.writeSettings(settings(project('Main', port, { autoStart: true, settings: { https: { enabled: true, key: 'my.key', cert: 'my.cert' }, StaticFolder: 'www', fileWorkingDirectory: 'Node-RED/Main' } })));
  await app.start();

  const get = url => new Promise((resolve, reject) => https.get(`https://127.0.0.1:${port}/${url}`, { rejectUnauthorized: false }, async response => resolve((await response.toArray()).join(''))).on('error', reject));
  assert.equal(await until('the static file', () => get('hello.txt')), 'hello');
  await until('the flow writes the file', () => fs.readFileSync(path.join(main, 'result.txt'), 'utf8') === 'hello');
  await app.openManager();
  await app.click('.name-chip', 'Main');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');
  const saved = app.readSettings().projects[0].settings;
  assert.deepEqual([saved.userDir, saved.StaticFolder, saved.https.cert], [main, 'www', 'my.cert']);
  await app.quit();

  assert.ok(fs.existsSync(path.join(app.data, 'logs/app.log')));
  assert.deepEqual(fs.readdirSync(app.dir), before);
  assert.deepEqual(fs.readdirSync(app.env.XDG_DATA_HOME), ['Node-RED-Desktop']);
  assert.deepEqual(fs.readdirSync(app.env.XDG_CONFIG_HOME).filter(name => /red|electron/i.test(name)), []);
});

test('CI: on Linux, a second start opens the projects, and Quit stops the flows', async t => {
  const app = await createInstalled(t);
  const port = await freePort();
  const demo = project('Demo', port, { autoStart: true });
  const value = settings(demo);
  Object.assign(value.app.startupProjectWindow, { enabled: true, id: demo.id, url: demo.UrlAdmin });
  app.writeSettings(value);
  await app.start();
  await app.attach('/red/admin');
  assert.ok(!(await app.targets()).some(item => item.url.includes('index.html')));

  await app.launch().exited; // a click on the menu entry of the app
  await app.attach('index.html');
  await app.find('.name-chip', 'Demo');
  assert.ok(await answers(port));
  await app.screenshot('linux-package-quit');
  await app.click('.v-btn', 'Quit');
  assert.equal(await app.main.exited, 0);
  assert.equal(await answers(port), false);
  assert.match(fs.readFileSync(path.join(app.data, 'logs/app.log'), 'utf8'), /Stopped Node-RED: Demo/);
});

test('the Projects action of the menu entry opens only the projects, and other users cannot read the data', async t => {
  const app = await createInstalled(t);
  fs.rmSync(app.base, { recursive: true }); // the first start
  const umask = process.umask(0o022);
  await app.start('--show-projects');
  process.umask(umask);
  await app.attach('index.html');
  await app.find('.name-chip', 'Main');
  await until('the project starts', () => app.read(`/running|already in use/i.test(document.body.textContent)`));
  await sleep(1500); // the start window would open now
  assert.ok(!(await app.targets()).some(item => item.url.includes('/red/admin')));
  assert.deepEqual([app.base, app.data].map(folder => fs.statSync(folder).mode & 0o777), [0o700, 0o700]);
});
