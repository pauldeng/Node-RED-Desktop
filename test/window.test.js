import test from 'node:test';
import assert from 'node:assert/strict';
import { App, freePort, project, settings, until } from './app.js';

test('the manager window keeps its size and position, and stays on the screen', async t => {
  const app = await App.create(t);
  app.writeSettings(settings());
  await app.start();
  const place = () => app.read('[screenX, screenY, outerWidth, outerHeight].join()');
  const placed = (x, y, width, height) => until(`the place ${[x, y, width, height]}`, async () => await place() === [x, y, width, height].join());
  const close = async () => {
    app.closeWindow();
    await until('the window closes', async () => !(await app.targets()).some(item => item.url.includes('index.html')));
  };
  const set = async (x, y, width, height) => {
    const id = app.xdotool('getwindowfocus');
    app.xdotool('windowsize', id, width, height);
    app.xdotool('windowmove', id, x, y);
    await placed(x, y, width, height);
  };

  await app.openManager();
  await placed(400, 200, 700, 600); // the first time: in the corner
  await set(40, 60, 900, 500);
  await close();
  await app.openManager();
  await placed(40, 60, 900, 500);
  await app.screenshot('window-1-same-place');

  await set(900, 600, 800, 550); // partly outside the screen
  await app.quit();
  await app.start();
  await app.openManager();
  await placed(300, 250, 800, 550);
  await app.screenshot('window-2-on-screen');
});

test('only http and https addresses load in the app windows', async t => {
  const app = await App.create(t);
  const bad = 'file:///etc/hostname';
  const value = settings(project('Demo', await freePort(), { autoStart: true, UrlAdmin: bad }));
  Object.assign(value.app.startupProjectWindow, { enabled: true, id: 'id-Demo', url: bad });
  app.writeSettings(value);
  const refused = count => until(`refusal ${count}`, () => app.log.split(`permitted: ${bad}`).length > count);
  const opened = async () => (await app.targets()).some(item => item.url.startsWith(bad));
  await app.start();
  await refused(1); // the startup window

  await app.openManager();
  await app.click('.row-actions .v-btn', 'open editor');
  await refused(2);

  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'editor');
  await app.find('.v-alert');
  await app.screenshot('window-3-bad-address');
  assert.equal(await opened(), false);
  app.launch('--project', 'Demo', '--mode', 'editor', '--start'); // a desktop shortcut
  await refused(3);
});
