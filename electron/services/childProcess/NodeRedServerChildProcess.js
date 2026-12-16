// node-red-child-esm.js
import http from 'http';
import https from 'https';
import net from 'net';
import express from 'express';
import RED from 'node-red';
import path from 'path';
import fs from 'fs';

// npm permits only these names.
function packageName(name) {
  return name.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // removes accents
    .replace(/[^a-z0-9_.-]/g, "-")
    .replace(/^[._-]+/, "")
    .replace(/([._-])\1+/g, "$1")
    .slice(0, 214) || "node-red-project";
}

// Windows permits a second program on a port if the address is different, for example 127.0.0.1 and all networks.
// Then "localhost" can open the other program.
function answersOnThisPc(port) {
  return Promise.all(['127.0.0.1', '::1'].map(host => new Promise(resolve => {
    const socket = net.connect(port, host, () => { socket.destroy(); resolve(true); });
    socket.on('error', () => resolve(false));
  }))).then(answers => answers.includes(true));
}

// It runs on Node-RED in a process originating from the childprocess.
(async () => {
  const jsonParam = JSON.parse(process.argv[2]);
  let server, started, metricsTimer;
  let stopping = false;

  async function stop() {
    if (stopping) return;
    stopping = true;
    setTimeout(() => process.exit(1), 10_000);
    clearInterval(metricsTimer);
    server.close(); // Do not wait: an open editor keeps its connection.
    try {
      await started;
      await RED.stop();
    } catch (err) {
      console.error('Error during stop:', err);
    }
    process.exit(0);
  }

  // Tells the app why Node-RED cannot continue. The app then ends this process.
  function fail(message) {
    if (stopping) return; // Continue to save the context.
    process.send({ cmd: 'failed', message }, () => {});
    setTimeout(() => process.exit(1), 1000);
  }

  process.on('message', (msg) => { if (msg?.cmd === 'stop') stop(); });
  process.on('disconnect', stop); // The app quit or crashed.
  // If the app crashed, nobody reads the output. A failed write must not end the stop procedure.
  process.stdout.on('error', () => {});
  process.stderr.on('error', () => {});
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err);
    fail(err?.message || String(err));
  });

  process.title = jsonParam.name;

  const execPath = path.dirname(jsonParam.execPath);
  // Creat settings and read
  const settings_read = jsonParam.settings.settings;

  // The app saves the paths in its own folder as relative paths.
  if (settings_read.fileWorkingDirectory) settings_read.fileWorkingDirectory = path.resolve(execPath, settings_read.fileWorkingDirectory);

  // Node-RED saves the installed modules in package.json. If the file is damaged, do not replace it: this would remove them.
  try {
    const file = path.join(settings_read.userDir, 'package.json');
    const pkg = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    pkg.name = packageName(jsonParam.settings.name);
    pkg.description = jsonParam.settings.description || 'A Node-RED Project';
    pkg.version = jsonParam.settings.version || '0.0.1';
    pkg.dependencies ??= {};
    fs.writeFileSync(file, JSON.stringify(pkg, null, 2));
  } catch (err) {
    console.error('Failed to update project package.json:', err);
  }

  // Create an Express app and a server
  const app = express();
  server = http.createServer(app);

  if (jsonParam.settings.settings.https?.enabled === true) {
    const https_settings = {
      key: fs.readFileSync(path.resolve(execPath, settings_read.https.key)),
      cert: fs.readFileSync(path.resolve(execPath, settings_read.https.cert)),
    };

    server = https.createServer(https_settings, app);
  }

  // Add a simple route for static content served from 'public'
  app.use('/', express.static(settings_read.StaticPatch));

  // A node that does not close must not use all of the 10 seconds: Node-RED saves the context after the nodes close.
  settings_read.nodeCloseTimeout ??= 7000;

  // At a sign-out, Windows ends this process before the app knows it, so nothing can save the context then.
  // Save changes after 5 seconds, not after 30.
  for (const store of Object.values(settings_read.contextStorage ?? {})) {
    if (store.module === 'localfilesystem') store.config = { flushInterval: 5, ...store.config };
  }

  // Initialise the runtime with a server and settings
  RED.init(server, settings_read);

  // Serve the editor UI from /red (httpAdminRoot)
  app.use(settings_read.httpAdminRoot, RED.httpAdmin);

  // Serve the http nodes UI from /api (httpNodeRoot)
  app.use(settings_read.httpNodeRoot, RED.httpNode);

  const portInUse = `Port ${settings_read.uiPort} is already in use.`;
  Promise.resolve(process.platform === 'win32' && answersOnThisPc(settings_read.uiPort)).then(used => {
    if (used) fail(portInUse);
    else if (!stopping) server.listen(settings_read.uiPort, settings_read.uiHost); // no uiHost (a project from an old version): all network interfaces
  });

  const listening = new Promise(resolve => server.once('listening', resolve));
  server.on('error', (err) => {
    console.error(err);
    fail(err.code === 'EADDRINUSE' ? portInUse : err.message);
  });

  // Start the runtime
  started = RED.start();
  if (!process.connected) stop(); // The app ended while this file loaded.
  Promise.all([started, listening]).then(() => {
    if (stopping) return;

    process.send({ cmd: 'started' }, () => {});

    // Periodic stats for the parent process to display
    let prevCpu = process.cpuUsage();
    let prevTime = performance.now();
    metricsTimer = setInterval(() => {
      const cpu = process.cpuUsage(prevCpu);
      const time = performance.now();
      const cpuPercent = (cpu.user + cpu.system) / (time - prevTime) / 10; // microseconds and milliseconds
      prevCpu = process.cpuUsage();
      prevTime = time;
      process.send({ cmd: 'metrics', rssBytes: process.memoryUsage.rss(), cpuPercent }, () => {});
    }, 1000);
  });
})();
