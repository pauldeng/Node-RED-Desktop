import test from 'node:test';
import assert from 'node:assert/strict';
import { App, freePort, project, settings, sleep, until } from './app.js';

const ADMIN = 'red/admin';

async function startWithProject(t) {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port, { autoStart: true })));
  await app.start();
  await until('Node-RED starts', async () => (await fetch(`http://127.0.0.1:${port}/red/admin/`)).ok);
  await app.openManager();
  return app;
}

async function addNode(app) {
  const [x, y] = await app.find('.red-ui-palette-node[data-palette-type="inject"]');
  await app.drag([x, y], [x + 165, y - 230]);
  await until('the node is in the flow', async () => await nodes(app) === 1);
}

const nodes = app => app.read(`document.querySelectorAll('#red-ui-workspace-chart .red-ui-flow-node-group').length`);

test('the editor keeps its changes on other tabs, and each way to close it gives a warning', async t => {
  const app = await startWithProject(t);
  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'editor');
  await app.attachFrame(ADMIN);
  await addNode(app);
  await app.screenshot('editor-1-node-added');

  const unchanged = async () => {
    await app.click('.v-tab', 'editor');
    await app.attachFrame(ADMIN);
    assert.equal(await nodes(app), 1);
    await app.attach('index.html');
  };

  await app.attach('index.html');
  for (const tab of ['log', 'dashboard', 'settings', 'info']) await app.click('.v-tab', tab);
  await app.click('.v-dialog .v-btn', 'stop');
  await until('the project stops', () => app.read(`document.querySelector('.status-text').textContent === 'stopped'`));
  await unchanged();
  await app.screenshot('editor-2-still-there');

  const ways = {
    'close button': () => app.click('.v-dialog .v-toolbar .v-btn'),
    Escape: () => app.key('Escape'),
    'click outside': async () => { await app.moveTo(await app.read('[screenX + 6, screenY + 300]')); app.xdotool('click', 1); },
    'tray menu': () => app.tray.stdin.write('Settings\n'),
    save: () => app.click('.v-dialog .v-btn', 'update')
  };
  for (const [way, close] of Object.entries(ways)) {
    await app.click('.v-tab', 'settings');
    await close();
    await app.find('.v-card-title', 'Close the editor?');
    await app.screenshot(`editor-3-warning-${way.replace(' ', '-')}`);
    await app.click('.v-btn', 'keep open');
    await unchanged();
  }

  const open = async () => (await app.targets()).some(item => item.url.includes('index.html'));
  app.closeWindow();
  await sleep(1000);
  await app.focus();
  await app.screenshot('editor-4-window-warning');
  await app.key('Return'); // "Keep open" is the default
  await app.focus();
  await unchanged();

  await app.click('.v-dialog .v-toolbar .v-btn');
  await app.click('.v-btn', 'close editor');
  await until('the dialog closes', () => app.read(`!document.querySelector('iframe')`));
  app.closeWindow(); // no editor, so no warning
  await until('the window closes', async () => !await open());
});

test('flows continue when all windows are closed, also after a cancelled Quit', async t => {
  const app = await startWithProject(t);
  const [{ uiPort }] = app.readSettings().projects;
  const windows = async () => (await app.targets()).filter(item => item.type === 'page').length;
  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'editor');
  await app.attachFrame(ADMIN);
  await addNode(app);
  await app.attach('index.html');

  app.tray.stdin.write('Quit\n');
  await sleep(1000);
  await app.focus();
  await app.key('Return'); // "Keep open"
  await app.focus();
  await app.attachFrame(ADMIN);
  assert.equal(await nodes(app), 1);
  await app.attach('index.html');
  await sleep(1500); // a quit that continues would stop the project
  assert.equal(await app.read(`document.querySelector('.state').textContent`), 'running');
  assert.ok((await fetch(`http://127.0.0.1:${uiPort}/red/admin/`)).ok);
  await app.click('.v-dialog .v-toolbar .v-btn');
  await app.click('.v-btn', 'close editor');
  await until('the dialog closes', () => app.read(`!document.querySelector('iframe')`));
  app.closeWindow();
  await until('no window is open', async () => await windows() === 0);

  await sleep(2000);
  assert.ok((await fetch(`http://127.0.0.1:${uiPort}/red/admin/`)).ok);
  await app.openManager();
  app.tray.stdin.write('Quit\n');
  await app.main.exited;
});
