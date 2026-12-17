// Runs the real app for end-to-end tests on Linux: own folder, own display, own desktop session.
// All input is real mouse and keyboard input (xdotool). DevTools only finds elements and takes screenshots.
// Set E2E_PACKAGED=1 to test the output of `npm run build64linux`.
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as timeout } from 'node:timers/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

const repo = path.join(import.meta.dirname, '..');
const electron = fs.realpathSync(path.join(repo, 'node_modules/electron/dist'));
const packaged = Boolean(process.env.E2E_PACKAGED);
const source = packaged ? path.join(repo, 'build/NodeRedDesktop-linux-x64') : electron;
export const shots = process.env.E2E_SHOTS || path.join(repo, 'build/e2e/shots');

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function until(what, ask, seconds = 20) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(150)) {
    try { const value = await ask(); if (value) return value; } catch (error) { last = error; }
  }
  throw new Error(`Timeout: ${what}`, { cause: last });
}

export const freePort = () => new Promise(resolve => {
  const server = net.createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

// A complete project, as the app saves it.
export const project = (name, uiPort, extra = {}) => ({
  name, id: `id-${name}`, description: `${name} project`, version: '0.0.1', uiPort, autoStart: false, autoRestart: true,
  UrlAdmin: `http://127.0.0.1:${uiPort}/red/admin/`, UrlDashboard: `http://127.0.0.1:${uiPort}/`, adminAuth: false, ...extra,
  settings: {
    flowFile: 'flows.json', httpAdminRoot: '/red/admin', httpNodeRoot: '/', uiPort, ui: { path: '/' },
    editorTheme: { page: { title: name }, projects: { enabled: false }, tours: false },
    functionGlobalContext: {}, adminAuth: null, StaticFolder: 'static', https: { enabled: false, key: '', cert: '' },
    telemetry: { enabled: false, updateNotification: false },
    contextStorage: { default: 'memoryOnly', memoryOnly: { module: 'memory' }, file: { module: 'localfilesystem' } },
    ...extra.settings
  }
});

export const settings = (...projects) => ({
  app: { name: 'Test', theme: 'dark', startupProjectWindow: { enabled: false, fullscreen: false, id: '', url: '' }, service: { name: 'Test', description: 'Test' } },
  redundancy: { enabled: false, type: 'primary', ip: '127.0.0.1', port: 41235, timeout_ms_primary: 250, timeout_ms_secondary: 500 },
  projects
});

// True if Node-RED answers.
export const answers = (port, host = '127.0.0.1') => fetch(`http://${host}:${port}/red/admin/settings`).then(response => response.ok, () => false);

export class App {
  // t: the node:test context. The folder, display and processes are removed after the test.
  static async create(t) {
    const app = new App();
    fs.mkdirSync(path.join(repo, 'build/e2e'), { recursive: true });
    fs.mkdirSync(shots, { recursive: true });
    app.name = t.name.replace(/\W+/g, '-').slice(0, 60);
    app.dir = fs.mkdtempSync(path.join(repo, 'build/e2e/app-'));
    app.data = path.join(app.dir, 'Node-RED');
    app.profile = path.join(app.dir, 'profile');
    app.profileArgs = [`--user-data-dir=${app.profile}`]; // empty: the app selects its own folder
    app.settingsPath = path.join(app.data, 'settings.json');
    // Hard links: quick, and they use no disk space. chrome-sandbox belongs to root, so it cannot be linked.
    const entries = fs.readdirSync(source).filter(name => !['chrome-sandbox', 'Node-RED'].includes(name));
    execFileSync('cp', ['-al', ...entries.map(name => path.join(source, name)), app.dir]);
    fs.rmSync(path.join(app.dir, 'resources/linux-package'), { force: true }); // else the app would use the real data folder of the user
    fs.mkdirSync(app.data);

    app.xvfb = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1100x800x24'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe'] });
    app.display = `:${(await new Promise(resolve => app.xvfb.stdio[3].once('data', resolve))).toString().trim()}`;
    app.bus = spawn('dbus-daemon', [`--config-file=${import.meta.dirname}/bus.conf`, '--nofork', '--print-address=1'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const address = (await new Promise(resolve => app.bus.stdout.once('data', resolve))).toString().trim();
    app.env = { ...process.env, DISPLAY: app.display, DBUS_SESSION_BUS_ADDRESS: address, XDG_CURRENT_DESKTOP: 'KDE', GSETTINGS_BACKEND: 'memory', CHROME_DEVEL_SANDBOX: path.join(electron, 'chrome-sandbox') };
    delete app.env.WAYLAND_DISPLAY;
    app.tray = spawn('python3', [path.join(import.meta.dirname, 'tray.py')], { env: app.env, stdio: ['pipe', 'pipe', 'inherit'] });
    app.icons = 0;
    const ready = new Promise(resolve => createInterface({ input: app.tray.stdout }).on('line', line => line === 'ready' ? resolve() : app.icons++));
    await ready;

    t.after(async () => {
      if (!t.passed) { await app.screenshot(`FAILED-${app.name}`); console.log(app.log); }
      if (process.env.NODE_V8_COVERAGE && app.main) await Promise.race([app.quit(), timeout(12_000, null, { ref: false })]); // the app writes its coverage when it quits
      await app.kill();
      for (const child of [app.tray, app.bus, app.xvfb]) child.kill();
      for (const folder of [app.dir, app.data]) fs.chmodSync(folder, 0o755);
      fs.rmSync(app.dir, { recursive: true, force: true });
    });
    return app;
  }

  readSettings() { return JSON.parse(fs.readFileSync(this.settingsPath, 'utf8')); }
  writeSettings(value) { fs.writeFileSync(this.settingsPath, JSON.stringify(value)); }

  // Starts the app. With `args`, this is also how a desktop shortcut calls a running app.
  launch(...args) {
    const exe = path.join(this.dir, packaged ? 'NodeRedDesktop' : 'electron');
    const child = spawn(exe, [...(packaged ? [] : [repo]), '--ozone-platform=x11', ...this.profileArgs, '--remote-debugging-port=0', '--host-resolver-rules=MAP api.github.com ~NOTFOUND', '--proxy-server=direct://', ...args], { env: this.env, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { this.log += data; });
    child.exited = new Promise(resolve => child.once('exit', resolve));
    return child;
  }

  async start(...args) {
    this.log = '';
    const icons = this.icons;
    fs.rmSync(path.join(this.profile, 'DevToolsActivePort'), { force: true });
    this.main = this.launch(...args);
    await until('the app starts', () => this.log.includes('application started') && this.icons > icons);
    // Keep it: each later launch() writes its own port to this file.
    this.port = fs.readFileSync(path.join(this.profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
    if (process.env.NODE_V8_COVERAGE) await (await import('./coverage.js')).recordPages(this.port, this.main.exited);
  }

  // Quits as the desktop does at sign-out.
  async quit() { this.main.kill('SIGTERM'); await this.main.exited; }

  // Stops everything that runs from this test's folder, also after a crash test.
  async kill() {
    this.page?.close();
    for (const pid of fs.readdirSync('/proc').filter(name => /^\d+$/.test(name))) {
      try { if (fs.readlinkSync(`/proc/${pid}/exe`).startsWith(this.dir + path.sep)) process.kill(Number(pid), 'SIGKILL'); } catch { /* not ours, or gone */ }
    }
    await this.main?.exited;
  }

  // Clicks the tray icon and connects to the manager window.
  async openManager() {
    this.tray.stdin.write('click\n');
    await this.attach('index.html');
    await this.find('.v-data-table th');
  }

  // The open pages and frames.
  async targets() {
    return (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
  }

  // Connects to the Node-RED page in a frame of the manager window. `attach('index.html')` goes back.
  async attachFrame(url) {
    const offset = await until('the frame', () => this.read(`(() => { const b = [...document.querySelectorAll('iframe')].find(e => e.offsetParent && e.src.includes(${JSON.stringify(url)})).getBoundingClientRect(); return [b.x, b.y]; })()`));
    await this.attach(url);
    this.offset = offset;
  }

  // Connects to the window whose address contains `url`.
  async attach(url) {
    this.offset = [0, 0];
    this.page?.close();
    const target = await until(`window ${url}`, async () => (await this.targets()).find(item => item.url.includes(url)));
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    const waiting = new Map();
    let last = 0;
    socket.onmessage = ({ data }) => { const message = JSON.parse(data); waiting.get(message.id)?.(message); };
    this.page = {
      close: () => socket.close(),
      send: (method, params = {}) => new Promise(resolve => { waiting.set(++last, resolve); socket.send(JSON.stringify({ id: last, method, params })); })
    };
    await this.focus();
  }

  // Reads from the page. Do not use it to change the page: use the mouse and keyboard.
  async read(expression) {
    const { result } = await this.page.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  }

  xdotool(...args) { return execFileSync('xdotool', args.map(String), { env: this.env }).toString().trim(); }

  // There is no window manager on the test display, so the test gives the window the keyboard.
  async focus() {
    await until('the window is visible', () => {
      const ids = this.xdotool('search', '--onlyvisible', '--name', '.').split('\n');
      this.xdotool('windowfocus', '--sync', ids.at(-1));
      return true;
    });
  }

  // Waits until a visible element stands still and is not covered. Returns its centre on the screen.
  find(selector, text = '') {
    let before;
    return until(`${selector} "${text}"`, async () => {
      const at = await this.read(`(() => {
        const text = ${JSON.stringify(text.toLowerCase())};
        for (const e of [...document.querySelectorAll(${JSON.stringify(selector)})].reverse()) {
          if (text && e.textContent.trim().toLowerCase() !== text) continue;
          e.scrollIntoView({ block: 'nearest' });
          const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2, top = document.elementFromPoint(x, y);
          if (b.width && top && (e.contains(top) || top.contains(e))) return [screenX + x, screenY + y].map(Math.round);
        }
      })()`);
      if (at) at.forEach((_, i) => { at[i] = Math.round(at[i] + this.offset[i]); });
      const still = at && String(at) === before;
      before = String(at);
      return still && at;
    });
  }

  async moveTo([x, y]) {
    const { X, Y } = Object.fromEntries(this.xdotool('getmouselocation', '--shell').split('\n').map(line => line.split('=')));
    for (let i = 1; i <= 8; i++) { this.xdotool('mousemove', Math.round(+X + (x - X) * i / 8), Math.round(+Y + (y - Y) * i / 8)); await sleep(12); }
  }

  async click(selector, text, button = 1) {
    await this.moveTo(await this.find(selector, text));
    this.xdotool('click', button);
    await sleep(150);
  }

  async drag(from, to) {
    await this.moveTo(from);
    this.xdotool('mousedown', 1);
    await this.moveTo(to);
    this.xdotool('mouseup', 1);
    await sleep(150);
  }

  // Makes a small program the default one for folders and web addresses. Returns what the app opened with it.
  defaultProgram() {
    const opened = path.join(this.dir, 'opened.txt'), program = path.join(this.dir, 'program.sh');
    fs.writeFileSync(program, `#!/bin/sh\necho "$1" >> '${opened}'\n`, { mode: 0o755 });
    const types = ['inode/directory', 'inode/mount-point', 'x-scheme-handler/http', 'x-scheme-handler/https'];
    fs.mkdirSync(path.join(this.dir, 'xdg/applications'), { recursive: true });
    fs.writeFileSync(path.join(this.dir, 'xdg/applications/program.desktop'), `[Desktop Entry]\nType=Application\nName=Program\nExec="${program}" %u\nMimeType=${types.join(';')};\n`);
    fs.writeFileSync(path.join(this.dir, 'xdg/mimeapps.list'), `[Default Applications]\n${types.map(type => `${type}=program.desktop\n`).join('')}`);
    Object.assign(this.env, { XDG_CURRENT_DESKTOP: 'GNOME', XDG_DATA_HOME: path.join(this.dir, 'xdg'), XDG_CONFIG_HOME: path.join(this.dir, 'xdg') });
    return () => fs.existsSync(opened) ? fs.readFileSync(opened, 'utf8').trim().split('\n') : [];
  }

  // Asks the window to close, as its X button does.
  closeWindow() {
    const id = this.xdotool('getwindowfocus');
    execFileSync('python3', ['-c', `
import ctypes as c
x = c.CDLL('libX11.so.6'); L = c.c_long
x.XOpenDisplay.restype = c.c_void_p; x.XInternAtom.restype = L
d = c.c_void_p(x.XOpenDisplay(None)); atom = lambda name: x.XInternAtom(d, name, 0)
class Event(c.Structure): _fields_ = [('type', c.c_int), ('serial', L), ('sent', c.c_int), ('display', c.c_void_p), ('window', L), ('message', L), ('format', c.c_int), ('data', L * 5), ('pad', L * 24)]
e = Event(33, 0, 1, d, ${id}, atom(b'WM_PROTOCOLS'), 32, (L * 5)(atom(b'WM_DELETE_WINDOW')))
x.XSendEvent(d, L(${id}), 0, L(0), c.byref(e)); x.XSync(d, 0)`], { env: this.env });
    return sleep(500);
  }

  // Clicks a button of a native message box. The buttons have equal widths at the bottom.
  async clickDialog(title, index, count) {
    const id = await until(`dialog ${title}`, () => this.xdotool('search', '--onlyvisible', '--name', `^${title}$`));
    await sleep(500);
    const { X, Y, WIDTH, HEIGHT } = Object.fromEntries(this.xdotool('getwindowgeometry', '--shell', id).split('\n').map(line => line.split('=')));
    await this.moveTo([Math.round(+X + WIDTH * (index + 0.5) / count), +Y + +HEIGHT - 24]);
    this.xdotool('click', 1);
    await sleep(300);
  }

  // Clicks a field, removes its text, and types.
  async type(selector, text) {
    await this.click(selector);
    this.xdotool('key', 'ctrl+a');
    this.xdotool('type', '--delay', '15', text);
    await sleep(150);
  }

  // The selector of the field with this label.
  async field(label) {
    const id = await until(`the field ${label}`, () => this.read(`[...document.querySelectorAll('label')].findLast(e => e.htmlFor && e.textContent === ${JSON.stringify(label)})?.htmlFor`));
    return `[id="${id}"]`;
  }

  key(name) { this.xdotool('key', name); return sleep(150); }

  message() { return until('a message', () => this.read(`document.querySelector('.v-snackbar__content')?.textContent.trim()`)); }
  messageGone() { return until('the message closes', async () => !await this.read(`document.querySelector('.v-snackbar__content')`)); }

  // The full test display, with native dialogs. The reviewer looks at these files.
  async screenshot(name) {
    await sleep(400);
    execFileSync('import', ['-window', 'root', path.join(shots, `${name}.png`)], { env: this.env });
  }
}
