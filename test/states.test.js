import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { App, freePort, project, settings, until } from './app.js';

test('a failed start shows the reason, and each state has a word', async t => {
  const app = await App.create(t);
  const port = await freePort();
  const other = net.createServer().listen(port);
  t.after(() => other.close());
  const reason = `Port ${port} is already in use.`;
  app.writeSettings(settings(project('Free', await freePort()), project('Busy', port)));
  await app.start();
  await app.openManager();
  const row = name => app.read(`[...document.querySelectorAll('tbody tr')].find(e => e.querySelector('.name-chip').textContent.trim() === '${name}').textContent`);
  const state = (name, text) => until(`${name} is ${text}`, async () => (await row(name)).includes(text));
  await state('Busy', 'stopped');
  await app.screenshot('states-1-stopped');

  await app.click('.row-actions .v-btn', 'start'); // the last row: Busy
  assert.equal(await app.message(), `Busy: ${reason}`);
  await state('Busy', 'failed');
  await state('Busy', reason);
  await state('Free', 'stopped');
  await app.screenshot('states-2-failed');

  await app.click('.name-chip', 'Busy');
  await app.click('.v-tab', 'info');
  await app.find('.v-dialog .v-alert', reason);
  await app.screenshot('states-3-info');
  other.close();
  await app.click('.v-dialog .v-btn', 'start');
  await until('Info shows running', () => app.read(`document.querySelector('.status-text').textContent === 'running' && !document.querySelector('.v-dialog .v-alert')`));
  await app.screenshot('states-4-info-running');
  await app.click('.v-dialog .v-toolbar .v-btn');
  await state('Busy', 'running');
  assert.ok(!(await row('Busy')).includes(reason));
});

test('the select-all box shows its state, and Start and Stop need a selection', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('One', await freePort()), project('Two', await freePort())));
  await app.start();
  await app.openManager();
  const is = (all, some, enabled) => until(`all ${all}, some ${some}, enabled ${enabled}`, async () => await app.read(`(() => {
    const box = document.querySelector('thead input'), icon = document.querySelector('thead .v-selection-control .v-icon');
    const buttons = [...document.querySelectorAll('.sticky-actions .v-btn')];
    return [box.checked && !box.indeterminate, icon.className.includes('minus'), buttons.every(b => !b.disabled)].join();
  })()`) === [all, some, enabled].join(), 5);

  await is(false, false, false);
  await app.click('tbody .v-checkbox-btn input');
  await is(false, true, true);
  await app.screenshot('states-5-one-selected');
  await app.click('thead .v-checkbox-btn input');
  await is(true, false, true);
  await app.click('.sticky-actions .v-btn', 'start');
  await until('both run', () => app.read(`[...document.querySelectorAll('.state')].every(e => e.textContent === 'running')`));
  await app.screenshot('states-6-all-running');
  await app.click('thead .v-checkbox-btn input');
  await is(false, false, false);
});
