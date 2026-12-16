import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { App, freePort, project, settings, until } from './app.js';

test('the app writes its log to a file of limited size, and the tray menu opens the folder', async t => {
  const app = await App.create(t);
  const opened = app.defaultProgram();
  app.writeSettings(settings(project('Demo', await freePort())));
  const logs = path.join(app.data, 'logs'), file = path.join(logs, 'app.log');

  fs.writeFileSync(logs, 'this is not a folder'); // the app cannot write its log, but it starts
  await app.start();
  await app.openManager();
  await app.quit();

  fs.rmSync(logs);
  fs.mkdirSync(logs);
  fs.writeFileSync(file, 'old line\n'.repeat(600_000));
  await app.start();
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /^[^\n]+ - \[info\] starting application\n/);
  assert.match(text, /application started\n$/);
  assert.match(fs.readFileSync(`${file}.old`, 'utf8'), /^old line\n/);

  app.tray.stdin.write('Open logs folder\n');
  await until('the folder opens', () => opened().join() === logs);
});
