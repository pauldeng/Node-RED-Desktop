import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

const long = 'A long description that does not fit in the column, so the screen must cut it and not the code';

test('each row starts and stops its project, and opens one editor window', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Demo', await freePort(), { description: long }), project('Other', await freePort())));
  await app.start();
  await app.openManager();
  await app.screenshot('rows-1-stopped');
  const text = '.row-actions .v-btn';
  const editors = async () => (await app.targets()).filter(item => item.url.includes('red/admin')).length;

  await app.click(text, 'start');
  await until('the last row shows Stop', () => app.read(`[...document.querySelectorAll('tbody tr')].at(-1).textContent.includes('Stop')`));
  await app.click(text, 'stop');
  await until('it stops', () => app.read(`[...document.querySelectorAll('tbody tr')].at(-1).textContent.includes('Start')`));
  await app.click(text, 'start');
  await until('the editor can open', () => app.read(`[...document.querySelectorAll('tbody tr')].at(-1).querySelector('.row-actions .v-btn:not([disabled])')?.textContent.includes('Open editor')`));
  await app.screenshot('rows-2-running');

  await app.click(text, 'open editor');
  await app.attach('red/admin');
  await app.find('#red-ui-header-button-deploy');
  await app.screenshot('rows-3-editor');
  assert.equal(await editors(), 1);

  // The manager comes back to the front, and its button shows the same editor window.
  await app.openManager();
  await app.click(text, 'open editor');
  await sleep(1500);
  assert.equal(await editors(), 1);
  await app.screenshot('rows-4-editor-again');
  await app.attach('red/admin');
  await app.find('#red-ui-header-button-deploy');
  app.closeWindow();
  await until('the editor closes', async () => await editors() === 0);
  await app.openManager();
  await app.click(text, 'open editor');
  await until('a new editor opens', async () => await editors() === 1);
});

test('the delete message names the folder, and Info is readable in the light theme', async t => {
  const app = await App.create(t);
  const value = settings(project('Demo', await freePort(), { description: long }));
  value.app.theme = 'light';
  app.writeSettings(value);
  const folder = path.join(app.data, 'Demo');
  await app.start();
  await app.openManager();
  await app.screenshot('light-1-table');

  await app.click('.name-chip', 'Demo', 3);
  await app.click('.v-list-item', 'delete');
  await app.find('.delete-folder', folder);
  await app.screenshot('light-2-delete');
  await app.click('.v-btn', 'cancel');

  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'info');
  await app.screenshot('light-3-info');
  await app.click('.v-dialog .v-btn', 'delete project');
  await app.find('.delete-folder', folder);
  await app.screenshot('light-4-delete-from-info');
  await app.click('.v-dialog .v-btn', 'delete');
  await until('the project is gone', () => app.readSettings().projects.length === 0 && !fs.existsSync(folder));
  await until('the dialog closes', () => app.read(`!document.querySelector('.v-dialog .v-tab')`));
});
