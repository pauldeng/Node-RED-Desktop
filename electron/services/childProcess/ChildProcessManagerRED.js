// ChildProcessManagerRED.js
import Settings_file from "../Settings_file.js";
import fs from 'fs/promises';
import path from 'path';
import { fork } from 'child_process';
import { app } from "electron";

import ElectronWindow from "../electron/ElectronWindow.js";
import Logger from "../Logger.js";
import { prepareGit } from "../GitFolder.js";

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 2000;
const GOOD_OPERATION_MS = 60_000;
const STOP_LIMIT_MS = 10_000;
const LOG_DAYS = 14;

// The log file for today (0), or for a number of days before today.
function logName(daysAgo = 0) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const pad = (n) => n.toString().padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_log_nodered.txt`;
}

// Writes the output of a worker to one file for each day. It reads all output, also if a write
// fails, because a worker stops when nobody reads its output.
async function writeLog(stream, folder) {
  let today, failed;
  for await (const chunk of stream) {
    try {
      if (today !== logName()) {
        today = logName();
        const oldest = logName(LOG_DAYS - 1);
        const old = (await fs.readdir(folder)).filter(name => /^\d{8}_log_nodered\.txt$/.test(name) && name < oldest);
        await Promise.all(old.map(name => fs.rm(path.join(folder, name), { force: true })));
      }
      await fs.appendFile(path.join(folder, today), chunk);
      failed = false;
    } catch (error) {
      if (!failed) Logger.error(`Could not write the log in ${folder}:`, error);
      failed = true;
    }
  }
}

class ChildProcessManagerRED {

  // One record for each project: id -> { process, state, lastError, retryCount, ... }
  // state: stopped, starting, running, stopping, failed
  #workers = new Map();
  #initStartupProjectWindow = true;

  disableStartupWindow() {
    this.#initStartupProjectWindow = false;
  }

  async startAll() {
    const { projects } = await Settings_file.getFile();
    await Promise.all(projects.filter(project => project.autoStart === true).map(project => this.starWorker(project.id)));
  }

  async stopAll() {
    await Promise.all([...this.#workers.keys()].map(id => this.stopWorker(id)));
  }

  // start, stop and restart return { status, message }. A start ends when Node-RED runs or fails.
  starWorker(id) {
    return this.#change(id, worker => this.#start(worker, true));
  }

  stopWorker(id) {
    return this.#change(id, worker => this.#stop(worker));
  }

  restartWorker(id) {
    return this.#change(id, async worker => {
      await this.#stop(worker);
      return this.#start(worker, true);
    });
  }

  // Changes to one project run one at a time, so it never has two processes.
  async #change(id, fn) {
    if (!this.#workers.has(id)) {
      this.#workers.set(id, { id, process: null, state: 'stopped', lastError: null, retryCount: 0, pid: null, metrics: {}, queue: Promise.resolve() });
    }
    const worker = this.#workers.get(id);
    const run = worker.queue.then(() => fn(worker));
    worker.queue = run.catch(() => { });
    try {
      // Wait for Node-RED outside the queue: a stop must be possible during the start.
      const { started } = await run ?? {};
      return await started ?? { status: true };
    } catch (error) {
      Logger.error(`Could not start project ${id}: ${error}`);
      Object.assign(worker, { state: 'failed', lastError: error.message });
      return { status: false, message: error.message };
    }
  }

  async #start(worker, byUser) {
    clearTimeout(worker.retryTimer);
    if (byUser) worker.retryCount = 0;
    if (worker.process) return { started: worker.started };

    const { projects } = await Settings_file.getFile();
    const project = projects.find(item => item.id === worker.id);
    if (!project) {
      worker.state = 'stopped';
      return { started: { status: false, message: 'Project not found.' } };
    }
    if (!byUser && project.autoRestart === false) return; // The user changed it during the delay.
    worker.name = project.name;

    Logger.info(`start fork Node-RED: ${project.name} - ${project.id}`);
    await prepareGit(project);
    const logs = path.join(project.settings.userDir, 'logs');
    await Settings_file.Createfolder(logs);

    const parametros = { name: project.name, execPath: app.getPath('exe'), settings: project, id: project.id };
    const child = fork(path.join(import.meta.dirname, 'NodeRedServerChildProcess.js'), [JSON.stringify(parametros)], {
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      env: { ...process.env, NODE_USE_SYSTEM_CA: '1' } // Nodes also trust the CAs of the operating system.
    });

    for (const stream of [child.stdout, child.stderr]) {
      writeLog(stream, logs).catch(error => Logger.error(`${project.name}: could not read the output:`, error));
    }

    const started = Promise.withResolvers();
    const ended = Promise.withResolvers();
    let runningSince = Infinity;
    let failure;

    // During a retry, lastError still shows why the last start failed.
    Object.assign(worker, { process: child, state: 'starting', started: started.promise, ended: ended.promise });
    if (byUser) worker.lastError = null;

    child.on('message', (msg) => {
      if (worker.process !== child) return;
      if (msg?.cmd === 'metrics') {
        worker.metrics = msg;
      } else if (msg?.cmd === 'failed') {
        // The worker waits for this kill, so its message always arrives before its exit.
        failure = msg.message;
        child.kill('SIGKILL');
      } else if (msg?.cmd === 'started' && worker.state === 'starting') {
        runningSince = performance.now();
        Object.assign(worker, { state: 'running', lastError: null, pid: child.pid });
        started.resolve({ status: true });
        this.#openStartupWindow(project.id).catch(error => Logger.error(`Could not open the startup window: ${error}`));
      }
    });

    const end = (reason) => {
      if (worker.process !== child) return;
      Object.assign(worker, { process: null, pid: null, metrics: {} });
      if (worker.state === 'stopping') {
        Logger.info(`Stopped Node-RED: ${project.name}`);
        worker.state = 'stopped';
        started.resolve({ status: true }); // the user stopped it during the start
      } else {
        Object.assign(worker, { state: 'failed', lastError: failure ?? reason });
        Logger.error(`${project.name} failed: ${worker.lastError}`);
        started.resolve({ status: false, message: worker.lastError });
        if (performance.now() - runningSince >= GOOD_OPERATION_MS) worker.retryCount = 0;
        this.#retry(worker).catch(error => Logger.error(`Could not restart ${project.name}:`, error));
      }
      ended.resolve();
    };
    child.once('exit', (code, signal) => end(`Node-RED stopped unexpectedly (${signal ?? `exit code ${code}`}).`));
    child.on('error', (error) => {
      Logger.error(`Error fork Node-RED: ${project.name} - ${project.id}. ${error}`);
      if (!child.pid) end(error.message); // It did not start, so there is no exit event.
    });

    return { started: started.promise };
  }

  async #retry(worker) {
    const project = (await Settings_file.getFile()).projects.find(item => item.id === worker.id);
    if (!project || project.autoRestart === false) return;
    if (worker.retryCount >= MAX_RETRIES) {
      Logger.error(`${project.name}: max retries (${MAX_RETRIES}) reached — giving up. Fix the project config and start it manually.`);
      return;
    }
    const delay = Math.min(BASE_DELAY_MS * 2 ** worker.retryCount, 60_000);
    worker.retryCount++;
    Logger.info(`${project.name}: restarting in ${delay}ms (attempt ${worker.retryCount}/${MAX_RETRIES})`);
    worker.retryTimer = setTimeout(() => this.#change(worker.id, () => worker.state === 'failed' && this.#start(worker, false)), delay);
  }

  async #stop(worker) {
    clearTimeout(worker.retryTimer);
    const child = worker.process;
    if (child) {
      Logger.info(`Stop fork Node-RED: ${worker.name} - ${worker.id}`);
      worker.state = 'stopping';
      const limit = setTimeout(() => {
        Logger.error(`${worker.name}: no stop in 10 seconds. The app ends the process.`);
        child.kill('SIGKILL');
      }, STOP_LIMIT_MS);
      child.send({ cmd: 'stop' });
      await worker.ended;
      clearTimeout(limit);
    }
    Object.assign(worker, { state: 'stopped', lastError: null });
  }

  async #openStartupWindow(id) {
    const { startupProjectWindow } = (await Settings_file.getFile()).app;
    if (this.#initStartupProjectWindow && startupProjectWindow.enabled && startupProjectWindow.id === id) {
      this.#initStartupProjectWindow = false;
      ElectronWindow.BrowserWindowURL(startupProjectWindow.url, startupProjectWindow.fullscreen);
    }
  }

  // Projects that are stopped are not in the list.
  async getStatus() {
    return [...this.#workers.values()].filter(worker => worker.state !== 'stopped').map(worker => ({
      id: worker.id,
      name: worker.name,
      pid: worker.pid,
      rssBytes: worker.metrics.rssBytes ?? null,
      cpuPercent: worker.metrics.cpuPercent ?? null,
      state: worker.state,
      lastError: worker.lastError
    }));
  }
}

export default new ChildProcessManagerRED();
