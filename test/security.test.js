import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

// A web page that a project shows. Each button fills one part of the page.
async function webPage(t, buttons) {
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(request.url === '/' ? `<style>button { display: block; width: 100%; height: 60px }</style>${Object.entries(buttons).map(([name, action]) => `<button onclick="${action}">${name}</button>`).join('')}<p></p>` : `<h1>${request.url}</h1>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `127.0.0.1:${server.address().port}`;
}

test('CI: a web page in the manager window cannot get the functions of the app', async t => {
  const app = await App.create(t);
  const host = await webPage(t, { leave: `top.location = '/top'`, open: `window.open('/popup')` });
  app.writeSettings(settings(project('Demo', await freePort(), { autoStart: true, UrlAdmin: `http://${host}/` })));
  await app.start();
  await app.openManager();
  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'editor');

  await app.attachFrame(host);
  await app.click('button', 'open');
  await app.attach(`${host}/popup`);
  assert.equal(await app.read('typeof window.api'), 'undefined');
  await app.closeWindow();

  await app.attach('index.html');
  await app.attachFrame(host);
  await app.click('button', 'leave');
  // Chromium asks the page first, so the warning of the open editor comes before the refusal. Use the worst answer.
  await app.clickDialog('Node-RED Desktop', 0, 2);
  await until('the app refuses', () => app.log.includes(`tried to replace the app window: http://${host}\n`));
  await app.attach('index.html');
  assert.equal(await app.read('typeof window.api'), 'object');
  await app.attachFrame(host); // the editor is still open
  await app.find('button', 'leave');
  await app.screenshot('security-1-stays');
});

test('a web page gets no location or microphone, and the app does not download dictionaries', async t => {
  const app = await App.create(t);
  const host = await webPage(t, {
    location: `navigator.geolocation.getCurrentPosition(() => {}, e => document.querySelector('p').textContent = e.message)`,
    microphone: `navigator.mediaDevices.getUserMedia({ audio: true }).catch(e => document.querySelector('p').textContent = e.name)`
  });
  const hosts = [];
  const proxy = http.createServer().on('connect', (request, socket) => { hosts.push(request.url); socket.destroy(); });
  await new Promise(resolve => proxy.listen(0, '127.0.0.1', resolve));
  t.after(() => proxy.close());
  app.writeSettings(settings(project('Demo', await freePort(), { UrlDashboard: `http://${host}/` })));
  await app.start(`--proxy-server=127.0.0.1:${proxy.address().port}`);
  await app.openManager();
  await app.click('.name-chip', 'Demo');
  await app.type('.v-dialog textarea', 'a wrogn word');
  await app.click('.v-tab', 'info');
  await app.click('.v-dialog .v-btn', 'dashboard local');

  await app.attach(host);
  const answer = text => until(text, async () => await app.read(`document.querySelector('p').textContent`) === text);
  await app.click('button', 'location');
  await answer('User denied Geolocation');
  await app.click('button', 'microphone');
  await answer('NotAllowedError');
  await sleep(1000);
  assert.deepEqual(hosts.filter(name => name.includes('gvt1.com')), []);
});

test('the Node-RED editor in the manager window copies and downloads a flow, and opens a window', async t => {
  const app = await App.create(t);
  const port = await freePort();
  app.writeSettings(settings(project('Demo', port, { autoStart: true })));
  fs.mkdirSync(path.join(app.data, 'Demo'));
  fs.writeFileSync(path.join(app.data, 'Demo/flows.json'), JSON.stringify([{ id: 'tab1', type: 'tab', label: 'Flow 1' }, { id: 'note1', type: 'comment', z: 'tab1', name: 'my note', x: 200, y: 100, wires: [] }]));
  await app.start();
  await app.openManager();
  await app.click('.name-chip', 'Demo');
  await app.click('.v-tab', 'editor');
  await app.attachFrame(String(port));
  await app.find('#red-ui-header-button-deploy');
  const exportFlow = async button => {
    await app.click('.red-ui-tab-label', 'Flow 1');
    await app.key('ctrl+e');
    await app.find(button);
    await app.screenshot('security-2-export');
    await app.click(button);
  };
  await exportFlow('#red-ui-clipboard-dialog-export');
  await until('the copy', () => execFileSync('xsel', ['-b', '-o'], { env: app.env, timeout: 2000 }).includes('my note'));

  await app.click('#red-ui-sidebar-debug-open');
  await app.attach('debug/view/view.html');
  assert.equal(await app.read('Boolean(window.opener) && typeof window.api'), 'undefined');
  await app.closeWindow();
  await app.attach('index.html');
  await app.attachFrame(String(port));

  await exportFlow('#red-ui-clipboard-dialog-download');
  const file = path.join(app.dir, 'saved-flow.json');
  await until('the save dialog', () => app.xdotool('search', '--onlyvisible', '--name', '^data:'));
  await sleep(1000);
  await app.focus();
  app.xdotool('key', 'ctrl+a');
  app.xdotool('type', '--delay', '15', file);
  await sleep(500); // GTK completes the name
  await app.key('alt+s');
  await until('the download', () => fs.readFileSync(file, 'utf8').includes('my note'));
});
