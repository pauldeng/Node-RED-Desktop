// node-red-child-esm.js
import http from 'http';
import https from 'https';
import express from 'express';
import RED from 'node-red';
import path from 'path';
import fs from 'fs';

function sanitizePackageName(name) {
  if (!name) return 'node-red-project';
  
  // Convert to lowercase and normalize accents/diacritics
  let cleanName = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // Replace invalid characters with hyphens
  cleanName = cleanName.replace(/[^a-z0-9_.-]/g, "-");

  // Remove leading dots, underscores, or hyphens
  cleanName = cleanName.replace(/^([._-])+/, "");

  // Merge consecutive hyphens, dots, or underscores
  cleanName = cleanName.replace(/-+/g, "-");
  cleanName = cleanName.replace(/\.+/g, ".");
  cleanName = cleanName.replace(/_+/g, "_");

  if (!cleanName) {
    cleanName = 'node-red-project';
  }

  return cleanName.substring(0, 214);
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

  // Update/create package.json in userDir to match current settings name, description, and version
  try {
    const userDir = settings_read.userDir;
    if (userDir) {
      if (!fs.existsSync(userDir)) {
        fs.mkdirSync(userDir, { recursive: true });
      }
      
      const packageJsonPath = path.join(userDir, 'package.json');
      const projName = jsonParam.settings.name || 'node-red-project';
      const projDesc = jsonParam.settings.description || 'A Node-RED Project';
      const projVersion = jsonParam.settings.version || '0.0.1';
      
      const sanitizedName = sanitizePackageName(projName);
      
      let pkg = {};
      if (fs.existsSync(packageJsonPath)) {
        try {
          const data = fs.readFileSync(packageJsonPath, 'utf8');
          pkg = JSON.parse(data);
        } catch (e) {
          // ignore parsing error, start fresh
        }
      }
      
      pkg.name = sanitizedName;
      pkg.description = projDesc;
      pkg.version = projVersion;
      
      if (!pkg.dependencies) {
        pkg.dependencies = {};
      }
      
      fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2), 'utf8');
    }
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

  // Initialise the runtime with a server and settings
  RED.init(server, settings_read);

  // Serve the editor UI from /red (httpAdminRoot)
  app.use(settings_read.httpAdminRoot, RED.httpAdmin);

  // Serve the http nodes UI from /api (httpNodeRoot)
  app.use(settings_read.httpNodeRoot, RED.httpNode);

  // No uiHost (a project from an old version): all network interfaces.
  server.listen(settings_read.uiPort, settings_read.uiHost);

  const listening = new Promise(resolve => server.once('listening', resolve));
  server.on('error', (err) => {
    console.error(err);
    fail(err.code === 'EADDRINUSE' ? `Port ${settings_read.uiPort} is already in use.` : err.message);
  });

  // Start the runtime
  started = RED.start();
  if (!process.connected) stop(); // The app ended while this file loaded.
  Promise.all([started, listening]).then(() => {
    if (stopping) return;

    process.send({ cmd: 'started' }, () => {});

    // Periodic stats for the parent process to display
    let prevCpu = process.cpuUsage();
    let prevHr = process.hrtime.bigint();
    let prevRu = process.resourceUsage();
    metricsTimer = setInterval(() => {
      const memory = process.memoryUsage();
      const nowHr = process.hrtime.bigint();
      const elapsedUs = Number(nowHr - prevHr) / 1000;
      prevHr = nowHr;

      const cpuDelta = process.cpuUsage(prevCpu);
      prevCpu = process.cpuUsage();

      const cpuUsedUs = cpuDelta.user + cpuDelta.system;
      const cpuPercent = elapsedUs > 0 ? (cpuUsedUs / elapsedUs) * 100 : 0;

      const ru = process.resourceUsage();
      const readDelta = ru.fsRead - prevRu.fsRead;
      const writeDelta = ru.fsWrite - prevRu.fsWrite;
      prevRu = ru;

      const metrics = {
        cmd: 'metrics',
        rssBytes: memory.rss,
        cpuPercent,
        diskReadBytesPerSec: elapsedUs > 0 ? (readDelta / (elapsedUs / 1e6)) : 0,
        diskWriteBytesPerSec: elapsedUs > 0 ? (writeDelta / (elapsedUs / 1e6)) : 0,
      };

      process.send(metrics, () => {});
    }, 1000);
  });
})();
