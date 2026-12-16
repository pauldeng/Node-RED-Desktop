import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, until } from './app.js';

test('a project saved in the form keeps its other settings, and Node-RED uses them', async t => {
  const app = await App.create(t);
  const port = await freePort();
  const demo = project('Demo', port, { gitFolder: '/somewhere' });
  demo.settings.editorTheme.theme = 'my-theme';
  app.writeSettings(settings(demo));
  await app.start();
  await app.openManager();

  await app.click('.name-chip', 'Demo');
  await app.type('.v-dialog textarea', 'changed with the keyboard');
  await app.screenshot('save-1-form');
  await app.click('.v-dialog .v-btn', 'update');
  assert.equal(await app.message(), 'Project saved successfully');

  const saved = app.readSettings().projects[0];
  assert.equal(saved.description, 'changed with the keyboard');
  assert.equal(saved.gitFolder, '/somewhere');
  assert.equal(saved.settings.editorTheme.theme, 'my-theme');
  assert.deepEqual(saved.settings.contextStorage, demo.settings.contextStorage);

  await app.click('tbody .v-checkbox-btn input');
  await app.click('.v-btn', 'start');
  const stores = await until('Node-RED starts', async () => (await (await fetch(`http://127.0.0.1:${port}/red/admin/settings`)).json()).context?.stores?.sort().join());
  assert.equal(stores, 'file,memoryOnly');
  await app.screenshot('save-2-started');
});

test('a failed save keeps the project and its flows, and the user sees an error', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('One', await freePort()), project('Two', await freePort())));
  for (const name of ['One', 'Two']) { fs.mkdirSync(path.join(app.data, name)); fs.writeFileSync(path.join(app.data, name, 'flows.json'), '[]'); }
  await app.start();
  await app.openManager();
  const names = () => app.readSettings().projects.map(p => p.name);

  const fromMenu = async () => {
    await app.click('.name-chip', 'One', 3);
    await app.click('.v-list-item', 'delete');
    await app.screenshot('delete-1-confirm');
    await app.click('.v-dialog .v-btn', 'delete');
  };
  const fromDialog = async () => {
    await app.click('.name-chip', 'Two');
    await app.click('.v-tab', 'info');
    await app.screenshot('delete-2-info');
    await app.click('.v-dialog .v-btn', 'delete project');
    await app.click('.v-dialog .v-btn', 'delete');
  };

  for (const [way, remove] of Object.entries({ fromMenu, fromDialog })) {
    fs.chmodSync(app.data, 0o555); // the app cannot write, as on a full or read-only disk
    await remove();
    assert.equal(await app.message(), 'Could not save settings.json.');
    await app.screenshot(`delete-3-error-${way}`);
    fs.chmodSync(app.data, 0o755);
    assert.deepEqual(names(), ['One', 'Two']);
    assert.ok(fs.existsSync(path.join(app.data, 'One/flows.json')) && fs.existsSync(path.join(app.data, 'Two/flows.json')));
    await until('the message closes', async () => !await app.read(`document.querySelector('.v-snackbar__content')`));
  }

  await fromMenu();
  await until('the project is gone', () => names().join() === 'Two' && !fs.existsSync(path.join(app.data, 'One')));
  await until('the list shows it', async () => await app.read(`document.querySelectorAll('.name-chip').length`) === 1); // the next row moves up
  await fromDialog();
  await until('both projects are gone', () => names().length === 0 && !fs.existsSync(path.join(app.data, 'Two')));
  await app.screenshot('delete-4-done');
});

test('the app recovers from a damaged settings.json', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Demo', await freePort())));
  await app.start();
  await app.quit();

  for (const damage of ['', '\0\0\0\0', '{"app":{"na', null]) {
    if (damage === null) fs.rmSync(app.settingsPath); else fs.writeFileSync(app.settingsPath, damage);
    await app.start();
    assert.equal(app.readSettings().projects[0].name, 'Demo');
    if (damage !== null) assert.equal(fs.readFileSync(`${app.settingsPath}.damaged`, 'utf8'), damage);
    await app.quit();
  }
  assert.deepEqual(fs.readdirSync(app.data).filter(name => name.endsWith('.tmp')), []);

  // No good copy: show an error, and do not write over the file.
  fs.rmSync(`${app.settingsPath}.bak`);
  fs.writeFileSync(app.settingsPath, '{"app":');
  app.log = '';
  app.main = app.launch();
  await until('the error', () => app.log.includes('there is no good copy'));
  await app.focus();
  await app.screenshot('recover-no-copy');
  await app.key('Return');
  assert.equal(await app.main.exited, 1);
  assert.equal(fs.readFileSync(app.settingsPath, 'utf8'), '{"app":');
});
