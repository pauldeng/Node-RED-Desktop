import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

// A flow that runs `code` one time, immediately after Node-RED starts.
function writeFlow(app, name, code, delay = 0.1) {
  fs.mkdirSync(path.join(app.data, name), { recursive: true });
  fs.writeFileSync(path.join(app.data, name, 'flows.json'), JSON.stringify([
    { id: 'tab1', type: 'tab', label: 'Flow' },
    { id: 'inject1', type: 'inject', z: 'tab1', props: [], once: true, onceDelay: delay, repeat: '', x: 100, y: 100, wires: [['function1']] },
    { id: 'function1', type: 'function', z: 'tab1', func: code, outputs: 1, libs: [{ var: 'process', module: 'process' }], x: 300, y: 100, wires: [[]] }
  ]));
}

const connects = port => new Promise(resolve => {
  const socket = net.connect(port, '127.0.0.1').once('connect', () => resolve(socket)).once('error', () => resolve(null));
});
const isOpen = async port => { const socket = await connects(port); socket?.destroy(); return Boolean(socket); };
const log = (app, name) => {
  const folder = path.join(app.data, name, 'logs');
  return fs.existsSync(folder) ? fs.readdirSync(folder).map(file => fs.readFileSync(path.join(folder, file), 'utf8')).join('') : '';
};

// The last worker state that the app gives to its window.
const status = async (app, name) => (await app.read(`window.api.get('/ctl_project_getStatus')`)).find(worker => worker.name === name);

test('a stop, a quit and an app crash save the context and free the port', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port, { autoStart: true })));
  const saved = path.join(app.data, 'Demo/context/global/global.json');

  const clickStop = async () => {
    await app.openManager();
    await app.click('tbody .v-checkbox input');
    await app.click('.v-btn', 'stop');
  };
  const ways = { clickStop, quit: () => app.quit(),
    quitWithWindow: async () => { await app.openManager(); await app.quit(); },
    // Chromium ends the app at the second signal. The worker must still complete its stop.
    secondSignal: async () => { const { main } = app; main.kill('SIGTERM'); await sleep(1000); main.kill('SIGTERM'); await main.exited; },
    crash: () => app.main.kill('SIGKILL') };
  for (const [way, stop] of Object.entries(ways)) {
    // The slow node does not close in time. The output has no reader after a crash.
    writeFlow(app, 'Demo', `global.set('way', '${way}', 'file');
      node.on('close', done => { });
      setInterval(() => process.stdout.write('tick '), 100); node.warn('context is set');`);
    fs.rmSync(path.join(app.data, 'Demo/logs'), { recursive: true, force: true });
    await app.start();
    await until('the flow runs', () => log(app, 'Demo').includes('context is set'));
    const editor = await connects(port); // an open connection must not prevent the stop
    editor.on('error', () => {});
    await stop();
    await until(`the port is free after ${way}`, async () => !await isOpen(port), 12);
    await until(`the context is saved after ${way}`, () => JSON.parse(fs.readFileSync(saved, 'utf8')).way === way, 12);
    if (way.startsWith('quit')) assert.equal(app.main.exitCode, 0);
    await app.kill();
  }
});

test('the app quits when no project runs', async t => {
  const app = await App.create(t);
  app.writeSettings(settings(project('Demo', await freePort())));
  await app.start();
  app.main.kill('SIGTERM');
  await until('the app exits', () => app.main.exitCode === 0, 5);
});

test('a worker that does not respond is ended after 10 seconds', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port, { autoStart: true })));
  writeFlow(app, 'Demo', `node.warn('busy'); setTimeout(() => { while (true); }, 200);`);
  await app.start();
  await until('the flow runs', () => log(app, 'Demo').includes('busy'));
  await sleep(500);
  const start = Date.now();
  await app.quit();
  assert.ok(Date.now() - start > 9000);
  assert.equal(await isOpen(port), false);
});

test('fast stops and starts of a project do not lose its worker', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port)));
  writeFlow(app, 'Demo', `node.warn('context is set'); node.on('close', done => { setTimeout(done, 3000); });`);
  await app.start();
  await app.openManager();
  await app.click('tbody .v-checkbox input');
  const running = async () => (await status(app, 'Demo'))?.state === 'running';

  await app.moveTo(await app.find('.v-btn', 'start'));
  app.xdotool('click', '--repeat', 2, '--delay', 20, 1);
  await until('Demo runs', running);
  await until('the flow runs', () => log(app, 'Demo').includes('context is set'));
  const { pid } = await status(app, 'Demo');

  await app.click('.v-btn', 'stop');
  assert.equal((await status(app, 'Demo')).state, 'stopping');
  await app.click('.v-btn', 'start'); // the last click wins
  await until('a new worker runs', async () => { const now = await status(app, 'Demo'); return now?.state === 'running' && now.pid !== pid; });

  await app.click('.v-btn', 'stop');
  await until('Demo stops', async () => !await status(app, 'Demo'));
  await sleep(1000);
  assert.equal(await isOpen(port), false);
});

test('a used port gives an error, and the next try uses the new port', async t => {
  const app = await App.create(t);
  const [used, free] = [await freePort(), await freePort()];
  const other = net.createServer().listen(used);
  t.after(() => other.close());
  app.writeSettings(settings(project('Demo', used, { autoStart: true })));
  await app.start();
  await app.openManager();
  const failed = await until('Demo fails', async () => { const now = await status(app, 'Demo'); return now?.state === 'failed' && now; });
  assert.equal(failed.lastError, `Port ${used} is already in use.`);
  assert.equal(failed.pid, null);

  await app.click('.name-chip', 'Demo');
  await app.type('.v-dialog input[type=number]', String(free));
  await app.click('.v-dialog .v-btn', 'update');
  const now = await until('Demo runs', async () => { const now = await status(app, 'Demo'); return now?.state === 'running' && now; }, 40);
  assert.equal(now.lastError, null);
  assert.ok(await isOpen(free));
});

test('a project that fails stays in the list, and the delay grows if it fails again', async t => {
  const app = await App.create(t);
  const names = ['Once', 'Again'];
  app.writeSettings(settings(...await Promise.all(names.map(async name => project(name, await freePort(), { autoStart: true, autoRestart: name === 'Again' })))));
  for (const name of names) writeFlow(app, name, `process.nextTick(() => { throw new Error('The pump is gone'); });`, 1);
  await app.start();
  await app.openManager();
  await until('the second retry', () => app.log.includes('Again: restarting in 4000ms (attempt 2/5)'), 30);
  const once = await status(app, 'Once');
  assert.equal(once.state, 'failed');
  assert.equal(once.lastError, 'The pump is gone');
  assert.ok(!app.log.includes('Once: restarting'));
});
