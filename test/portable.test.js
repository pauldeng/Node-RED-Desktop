import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { App, freePort, project, settings, until } from './app.js';

// The app selects its own profile folder, as it does for the user.
async function createPortable(t) {
  const app = await App.create(t);
  app.profileArgs = [];
  app.profile = path.join(app.data, '.profile');
  app.env.XDG_CONFIG_HOME = path.join(app.dir, 'config'); // the Linux equivalent of %APPDATA%
  return app;
}

test('a portable copy keeps its data in its folder, and a second start shows the window of the first', async t => {
  const app = await createPortable(t);
  app.profile += '_';
  app.writeSettings(settings(project('.profile', await freePort()))); // an old project can have this name
  await app.start();
  await app.openManager();
  assert.ok(!fs.existsSync(path.join(app.data, '.profile')));
  assert.deepEqual(fs.readdirSync(app.dir).includes('config') ? fs.readdirSync(app.env.XDG_CONFIG_HOME).filter(name => /red|electron/i.test(name)) : [], []);

  const second = app.launch();
  assert.equal(await Promise.race([second.exited, new Promise(resolve => setTimeout(resolve, 10000, 'still runs'))]), 0);
  await until('the first app handles it', () => app.log.includes('Second instance event triggered'));
  assert.equal(app.log.match(/starting application/g).length, 1);
});

test('CI: the user can move the app folder', async t => {
  const app = await createPortable(t);
  const port = await freePort();
  const [key, cert] = ['my.key', 'my.cert'].map(name => path.join(app.dir, name));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  fs.mkdirSync(path.join(app.dir, 'www'));
  fs.writeFileSync(path.join(app.dir, 'www/hello.txt'), 'hello');
  app.writeSettings(settings(project('Main', port, { autoStart: true, settings: { https: { enabled: true, key, cert }, StaticFolder: path.join(app.dir, 'www'), fileWorkingDirectory: path.join(app.data, 'Main') } })));
  await app.start();
  await app.quit();

  const old = app.dir;
  app.dir = `${old}-moved`;
  fs.renameSync(old, app.dir);
  app.data = path.join(app.dir, 'Node-RED');
  app.settingsPath = path.join(app.data, 'settings.json');
  app.profile = path.join(app.data, '.profile');
  assert.doesNotMatch(JSON.stringify({ ...app.readSettings().projects[0].settings, userDir: '', StaticPatch: '' }), new RegExp(old));
  const folder = path.join(app.data, 'Main');
  fs.writeFileSync(path.join(folder, 'flows.json'), JSON.stringify([
    { id: 'tab', type: 'tab', label: 'Flow' },
    { id: 'in', z: 'tab', type: 'inject', props: [{ p: 'payload' }], payload: 'hello', payloadType: 'str', once: true, onceDelay: 0.1, wires: [['out']] },
    { id: 'out', z: 'tab', type: 'file', filename: 'result.txt', filenameType: 'str', appendNewline: false, overwriteFile: 'true', wires: [[]] }
  ]));

  await app.start();
  const get = url => new Promise((resolve, reject) => https.get(`https://127.0.0.1:${port}/${url}`, { rejectUnauthorized: false }, async response => resolve((await response.toArray()).join(''))).on('error', reject));
  assert.equal(await until('the static file', () => get('hello.txt')), 'hello');
  await until('the flow writes the file', () => fs.readFileSync(path.join(folder, 'result.txt'), 'utf8') === 'hello');
  await app.openManager();
  await app.click('.name-chip', 'Main');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');
  assert.equal(app.readSettings().projects[0].settings.StaticFolder, 'www');
});

test('the app shows a message and exits if it cannot write to its folder', async t => {
  const app = await createPortable(t);
  // An installed copy runs. It uses the shared profile folder, and not a folder of its own.
  const installed = await createPortable(t);
  installed.env.XDG_CONFIG_HOME = app.env.XDG_CONFIG_HOME;
  fs.writeFileSync(path.join(installed.dir, 'unins000.exe'), '');
  installed.writeSettings(settings());
  installed.log = '';
  installed.main = installed.launch();
  await until('the installed copy starts', () => installed.log.includes('application started'));

  app.writeSettings(settings());
  fs.chmodSync(app.data, 0o555);
  app.log = '';
  app.main = app.launch();
  await until('the error', () => app.log.includes('cannot write to its folder'));
  await app.focus();
  await app.screenshot('portable-no-write');
  await app.key('Return');
  assert.equal(await app.main.exited, 1);
});
