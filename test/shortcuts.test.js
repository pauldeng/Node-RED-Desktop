import test from 'node:test';
import assert from 'node:assert/strict';
import { App, freePort, project, settings, sleep, until } from './app.js';

const answers = async port => (await fetch(`http://127.0.0.1:${port}/red/admin/settings`).catch(() => null))?.ok === true;

test('a shortcut finds a project by ID or name, and an unknown project starts and stops nothing', async t => {
  const app = await App.create(t);
  const [onePort, twoPort] = [await freePort(), await freePort()];
  const value = settings(project('One', onePort), project('Two', twoPort));
  // The startup project must not start in place of the unknown project.
  value.app.startupProjectWindow = { enabled: true, fullscreen: false, id: 'id-One', url: value.projects[0].UrlAdmin };
  app.writeSettings(value);
  await app.start();

  // As a desktop shortcut does: call the app again while it runs.
  const shortcut = async (...args) => { app.log = ''; await app.launch(...args).exited; };
  const refused = async (name, ...args) => {
    await shortcut('--project', name, ...args);
    await until('the error', () => app.log.includes(`Project "${name}" not found`));
    await app.focus();
    await app.screenshot(`shortcut-unknown${args[0] ?? ''}`);
    await app.key('Return');
    await sleep(3000); // enough time for Node-RED to start or stop
  };

  await refused('Old name', '--start');
  await refused('Old name', '--mode', 'editor', '--start');
  await refused('project0', '--start'); // an old name, not a position in the list
  assert.equal(await answers(onePort), false);
  assert.equal(await answers(twoPort), false);

  await shortcut('--project', 'one', '--start');
  await until('One starts', () => answers(onePort));
  await refused('Old name', '--stop');
  assert.equal(await answers(onePort), true);

  await shortcut('--project', 'id-Two', '--start');
  await until('Two starts', () => answers(twoPort));
  await shortcut('--project', 'id-Two', '--stop');
  await until('Two stops', async () => !await answers(twoPort));
  assert.equal(await answers(onePort), true);
});
