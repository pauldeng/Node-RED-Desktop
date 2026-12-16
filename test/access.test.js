import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, until } from './app.js';

const messageGone = app => until('the message closes', async () => !await app.read(`document.querySelector('.v-snackbar__content')`));
const nameField = '.v-dialog form > .v-text-field:first-child input';

test('a new project cannot get a dangerous name', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Main', await freePort())));
  await app.start();
  await app.openManager();

  await app.click('.v-btn', 'new project');
  const refused = { '..': 'not permitted', 'settings.json.bak': 'not permitted', 'com1.txt': 'not permitted', 'a/b': 'not permitted', 'main': 'already exists' };
  for (const [name, reason] of Object.entries(refused)) {
    await app.type(nameField, name);
    await app.click('.v-dialog .v-btn', 'save');
    assert.match(await app.message(), new RegExp(reason), name);
    await app.screenshot(`name-${reason.replace(' ', '-')}`);
    await messageGone(app);
  }
  assert.deepEqual(app.readSettings().projects.map(p => p.name), ['Main']);

  await app.type(nameField, 'Second');
  await app.click('.v-dialog .v-btn', 'save');
  assert.equal(await app.message(), 'Project saved successfully');
});

test('a delete never removes a folder that is not only the folder of this project', async t => {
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
    await messageGone(app);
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

  await app.click('tbody .v-checkbox input');
  await app.click('.v-btn', 'start');
  await until('Node-RED starts', async () => (await fetch(`http://127.0.0.1:${port}/red/admin/settings`)).ok);
});
