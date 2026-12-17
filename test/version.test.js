import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { App, freePort, project, settings, sleep, until } from './app.js';

const current = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../package.json'))).version;

// Starts an HTTPS server on this PC. Chromium switches send the address of GitHub to it, so the app needs no test code.
async function releaseServer(t, app) {
  const [key, cert] = ['key', 'cert'].map(kind => path.join(app.dir, `github.${kind}`));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=api.github.com', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const github = { tag: 'v99.10.0', status: 200, requests: [] };
  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (request, response) => {
    github.requests.push(request);
    response.statusCode = github.status;
    response.end(JSON.stringify({ tag_name: github.tag, html_url: 'https://wrong.example/' }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const publicKey = new X509Certificate(fs.readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' });
  const switches = [`--host-resolver-rules=MAP api.github.com 127.0.0.1:${server.address().port}`, `--ignore-certificate-errors-spki-list=${createHash('sha256').update(publicKey).digest('base64')}`];
  github.start = async (...args) => { github.requests.length = 0; await app.start(...switches, ...args); };
  github.asked = () => until('the app asks for the latest release', () => github.requests.length === 1);
  return github;
}

const title = 'Node-RED Desktop';
const message = app => until('the message', () => app.xdotool('search', '--onlyvisible', '--name', `^${title}$`));
const noMessage = async app => { await sleep(1500); assert.throws(() => app.xdotool('search', '--onlyvisible', '--name', `^${title}$`)); };

test('the app tells the user about a new version: Later, Download and Skip', async t => {
  const app = await App.create(t);
  const opened = app.defaultProgram();
  const github = await releaseServer(t, app);
  app.writeSettings(settings(project('Demo', await freePort())));

  await github.start();
  await github.asked();
  const [{ url, rawHeaders }] = github.requests;
  assert.equal(url, '/repos/pauldeng/Node-RED-Desktop/releases/latest');
  assert.doesNotMatch(rawHeaders.join('\n'), new RegExp(`cookie|linux|windows|electron|${current}|en-`, 'i'));
  await message(app);
  await app.screenshot('version-1-message');
  await app.clickDialog(title, 1, 3);
  await app.quit();

  await github.start();
  await app.clickDialog(title, 0, 3);
  await until('the browser opens', () => opened().length);
  assert.deepEqual(opened(), ['https://github.com/pauldeng/Node-RED-Desktop/releases/tag/v99.10.0']);
  await app.quit();

  await github.start();
  await app.clickDialog(title, 2, 3);
  await until('the save', () => app.readSettings().app.skipVersion === '99.10.0');
  await app.quit();

  await github.start();
  await github.asked();
  await noMessage(app);
  await app.quit();

  github.tag = 'v99.11.0';
  await github.start();
  await message(app); // this version is newer than the skipped version
  await app.quit(); // also while the message is open
});

test('the app shows no message if there is no new version, no release or no connection', async t => {
  const app = await App.create(t);
  const github = await releaseServer(t, app);
  app.writeSettings(settings());
  for (const [tag, status] of [[`v${current}`, 200], ['v2', 200], ['v1.99.99', 200], ['v99.0.0', 404], [{ html: '<b>' }, 200]]) {
    Object.assign(github, { tag, status });
    await github.start();
    await github.asked();
    await noMessage(app);
    await app.quit();
  }
  await app.start(); // this PC cannot find GitHub
  await until('the check stops', () => app.log.includes('No version check: net::ERR_NAME_NOT_RESOLVED'));
  await noMessage(app);
});

test('the user can stop the version checks, and an installed copy or a start without a window makes none', async t => {
  const app = await App.create(t);
  const github = await releaseServer(t, app);
  const value = settings(project('Demo', await freePort()));
  app.writeSettings(value);

  await app.start();
  await app.openManager();
  await app.click('.v-tab', 'settings');
  const label = 'Check for new versions at the start';
  await app.find('.v-checkbox label', label);
  assert.equal(await app.read(`[...document.querySelectorAll('.v-checkbox label')].find(e => e.textContent === '${label}').control.checked`), true);
  await app.click('.v-checkbox label', label);
  await app.click('.v-btn', 'save');
  assert.equal(await app.message(), 'Saved settings');
  await app.screenshot('version-2-setting');
  assert.equal(app.readSettings().app.checkVersions, false);
  await app.quit();
  await github.start();
  await noMessage(app);
  assert.equal(github.requests.length, 0);
  await app.quit();

  app.writeSettings(value); // the checks are on
  await github.start('--project', 'Demo', '--start');
  await noMessage(app);
  assert.equal(github.requests.length, 0);
  await app.quit();

  fs.writeFileSync(path.join(app.dir, 'unins000.exe'), '');
  await github.start();
  await noMessage(app);
  assert.equal(github.requests.length, 0);
});
