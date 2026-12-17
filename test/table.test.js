import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

test('a drag changes the order, the log follows its end, and two users cannot have one name', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('One', await freePort()), project('Two', await freePort()), project('Three', await freePort())));
  const logs = path.join(app.data, 'One/logs');
  fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(logs, '20200101_log_nodered.txt'), 'old\n');
  const log = path.join(logs, '20200102_log_nodered.txt');
  fs.writeFileSync(log, Array.from({ length: 400 }, (_, i) => `line ${i}\n`).join(''));
  await app.start();
  await app.openManager();

  const order = () => app.readSettings().projects.map(p => p.name).join();
  await app.drag(await app.find('.name-chip', 'three'), await app.find('.name-chip', 'one'));
  await until('the new order is saved', () => order() === 'Three,One,Two');
  await until('the table shows it', async () => await app.read(`[...document.querySelectorAll('.name-chip')].map(e => e.textContent.trim()).join()`) === 'Three,One,Two');

  await app.click('.name-chip', 'one');
  await app.click('.v-dialog .v-tab', 'log');
  const view = () => app.read(`(() => { const e = document.querySelector('.log-content'); return { text: e.textContent, top: e.scrollTop, end: e.scrollHeight - e.clientHeight - e.scrollTop < 7 }; })()`);
  await until('the end of the newest log', async () => { const v = await view(); return v.text.includes('line 399') && v.end; });
  fs.appendFileSync(log, 'new line\n');
  await until('the new line', async () => { const v = await view(); return v.text.includes('new line') && v.end; });
  await app.moveTo(await app.find('.log-content'));
  for (let i = 0; i < 5; i++) app.xdotool('click', 4); // the mouse wheel, up
  await sleep(500);
  const { top, end } = await view();
  assert.equal(end, false);
  fs.appendFileSync(log, 'newest line\n');
  await until('the newest line', async () => (await view()).text.includes('newest line'));
  assert.equal((await view()).top, top);
  await app.screenshot('log-scrolled');

  await app.click('.v-dialog .v-tab', 'info');
  await app.click('.v-dialog .v-tab', 'log');
  await until('the same place in the log', async () => (await view()).top === top);

  await app.click('.v-dialog .v-tab', 'settings');
  await app.click('.v-checkbox label', 'enabled security');
  await app.click('.v-expansion-panel-title', 'security users');
  await app.click('.v-dialog .v-btn', 'add user');
  for (const [index, name] of ['admin', 'Admin'].entries()) {
    await app.click(`.v-expansion-panel-text .v-expansion-panel:nth-child(${index + 1}) .v-expansion-panel-title`);
    await app.type(await app.field('User'), name);
    await app.type(await app.field('Password'), 'secret');
  }
  await app.click('.v-dialog .v-btn', 'update');
  assert.match(await app.message(), /errors in the form/);
  await app.screenshot('users-duplicate');
  assert.match(await app.read(`document.querySelector('.v-dialog').textContent`), /User 2 has a duplicate username/);
  assert.equal(app.readSettings().projects[1].adminAuth, false);
});
