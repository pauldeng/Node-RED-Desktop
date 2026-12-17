import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, until } from './app.js';

const errorText = (app, selector) => until('the error', () => app.read(`document.querySelector(${JSON.stringify(selector)}).closest('.v-input').querySelector('.v-messages')?.textContent`));

// In this file, because the first project has the port 1880 and the next test can get the same port.
test('CI: the first start makes a project that only this PC can open', async t => {
  const app = await App.create(t);
  await app.start();
  await app.openManager();
  await app.find('.name-chip', 'Main');
  await app.screenshot('first-start');
  const { projects: [main], ...other } = app.readSettings();
  assert.equal(main.settings.uiHost, '127.0.0.1');
  assert.equal(other.app.startupProjectWindow.id, main.id);
  assert.equal(other.redundancy.enabled, false);
});

test('a new project gets a free port, a theme, and its own folder for relative files', async t => {
  const app = await App.create(t);
  const used = await freePort();
  app.writeSettings(settings(project('Main', used)));
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  await app.type(await app.field('Port'), String(used));
  await app.type(await app.field('Editor theme'), 'midnight-red');
  await app.screenshot('new-1-theme');
  await app.click('.v-dialog .v-btn', 'save');
  assert.match(await app.message(), /"Main" uses port/);
  const port = (await errorText(app, await app.field('Port'))).match(/Port (\d+) is free/)[1];
  await app.find(await app.field('Port'));
  await app.screenshot('new-2-port-used');
  assert.equal(app.readSettings().projects.length, 1);

  await app.type(await app.field('Port'), port);
  await app.click('.v-dialog .v-btn', 'save');
  const saved = await until('the save', () => app.readSettings().projects[1]);
  assert.equal(saved.uiPort, Number(port));
  assert.equal(saved.settings.editorTheme.theme, 'midnight-red');

  // A flow that writes to a relative path, as the user imports it.
  const folder = path.join(app.data, saved.name);
  assert.ok(fs.existsSync(folder)); // before the first start
  fs.writeFileSync(path.join(folder, 'flows.json'), JSON.stringify([
    { id: 'tab', type: 'tab', label: 'Flow' },
    { id: 'in', z: 'tab', type: 'inject', props: [{ p: 'payload' }], payload: 'hello', payloadType: 'str', once: true, onceDelay: 0.1, wires: [['out']] },
    { id: 'out', z: 'tab', type: 'file', filename: 'result.txt', filenameType: 'str', appendNewline: false, overwriteFile: 'true', wires: [[]] }
  ]));
  await until('the list shows it', async () => await app.read(`document.querySelectorAll('.name-chip').length`) === 2);
  await app.click('.row-actions .v-btn', 'start'); // the last row
  await until('the flow writes the file', () => fs.readFileSync(path.join(folder, 'result.txt'), 'utf8') === 'hello');

  await app.click('.name-chip', saved.name);
  await app.type(await app.field('Editor theme'), ' ');
  await app.type(await app.field('Url Dashboard Node-RED'), 'https://panel.example/dashboard');
  await app.type(await app.field('Port'), String(used));
  await app.click('.v-dialog .v-btn', 'update');
  await errorText(app, await app.field('Port'));
  await app.type(await app.field('Port'), port);
  await app.click('.v-dialog .v-btn', 'update');
  await until('the save', () => !('theme' in app.readSettings().projects[1].settings.editorTheme));

  // Only the address of this project follows its port.
  const next = await freePort();
  await app.click('.name-chip', saved.name);
  await app.type(await app.field('Port'), String(next));
  await app.click('.v-dialog .v-btn', 'update');
  const { UrlAdmin, UrlDashboard } = await until('the new port', () => app.readSettings().projects.find(p => p.uiPort === next));
  assert.equal(new URL(UrlAdmin).port, String(next));
  assert.equal(UrlDashboard, 'https://panel.example/dashboard');
});

test('the settings page shows its errors and fills the startup address', async t => {
  const app = await App.create(t);
  const [first, second] = [project('First', await freePort()), project('Second', await freePort())];
  app.writeSettings(settings(first, second));
  await app.start();
  await app.openManager();
  await app.click('.v-tab', 'settings');

  const url = '.settings-card :nth-child(1 of .v-text-field:not(.v-select)) input';
  await app.click(await app.field('enabled'));
  await app.click('.settings-card .v-btn', 'save');
  assert.equal(await errorText(app, url), 'The URL cannot be empty.');
  await app.key('Home'); // scroll to the top
  await app.screenshot('startup-1-errors');

  for (const { name, id, UrlAdmin } of [first, second]) {
    await app.key('Home');
    await app.click('.settings-card :nth-child(1 of .v-select)');
    await app.click('.v-list-item', name);
    assert.equal(await app.read(`document.querySelector('${url}').value`), UrlAdmin);
    await app.click('.settings-card .v-btn', 'save');
    await until('the save', () => app.readSettings().app.startupProjectWindow.id === id);
    assert.equal(app.readSettings().app.startupProjectWindow.url, UrlAdmin);
  }
  await app.key('Home');
  await app.screenshot('startup-2-filled');
});

test('the app keeps the PC awake only if the user selects it', async t => {
  const app = await App.create(t);
  app.writeSettings(settings());
  let calls = '';
  const monitor = spawn('dbus-monitor', ['--address', app.env.DBUS_SESSION_BUS_ADDRESS], { stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => monitor.kill());
  monitor.stdout.on('data', data => { calls += data; });
  // The test bus has no power manager. Chromium looks for one when the app asks to stay awake.
  const inhibited = () => calls.includes('org.freedesktop.PowerManagement');

  await app.start();
  await app.openManager();
  await app.click('.v-tab', 'settings');
  await app.screenshot('awake-1-off');
  assert.equal(inhibited(), false);

  await app.click(await app.field('Keep this PC awake while the app runs'));
  await app.click('.settings-card .v-btn', 'save');
  await until('the request to stay awake', inhibited);
  await app.quit();

  calls = '';
  await app.start();
  await until('the same request after a new start', inhibited);
  await app.openManager();
  await app.click('.v-tab', 'settings');
  await app.find(await app.field('Keep this PC awake while the app runs'));
  await app.screenshot('awake-2-on');
});
