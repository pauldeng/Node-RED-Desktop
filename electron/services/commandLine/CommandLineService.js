import http from 'node:http';
import https from 'node:https';
import { dialog } from 'electron';

import Settings_file from '../Settings_file.js';
import ElectronWindow from '../electron/ElectronWindow.js';
import ChildProcessManagerRED from '../childProcess/ChildProcessManagerRED.js';
import Logger from '../Logger.js';

class CommandLineService {
  // Options: --project <name or ID>, --mode <dashboard|editor>, and the flags --fullscreen, --start and --stop.
  // One dash is also permitted, and a value can follow a space or "=". A flag without a value is true.
  parseArgs(argv = process.argv) {
    const result = { hasProject: false, project: null, mode: null, fullscreen: false, start: false, stop: false };

    for (let i = 0; i < argv.length; i++) {
      const [, name, inline] = argv[i].match(/^--?(project|mode|fullscreen|start|stop)(?:=(.*))?$/i) ?? [];
      if (!name) continue;

      const key = name.toLowerCase();
      const next = argv[i + 1]?.startsWith('-') ? undefined : argv[i + 1];
      const value = (inline ?? next)?.replace(/^["']|["']$/g, '').trim();

      if (typeof result[key] === 'boolean') {
        const isValue = inline !== undefined || /^(true|false|0|1)$/i.test(value);
        result[key] = isValue ? /^(true|1)$/i.test(value) : true;
        if (!isValue) continue; // the next argument is not for this flag
      } else if (value !== undefined) {
        result[key] = key === 'mode' ? value.toLowerCase() : value;
      }
      if (inline === undefined && next !== undefined) i++;
    }

    result.hasProject = result.project !== null;
    return result;
  }

  hasProjectArg(argv) {
    return this.parseArgs(argv).hasProject;
  }

  // There is no other match: a shortcut must never act on a different project.
  findProject(value, { projects = [] }) {
    return projects.find(p => p.id === value)
      ?? projects.find(p => p.name === value)
      ?? projects.find(p => p.name?.toLowerCase() === value.toLowerCase());
  }

  // True if a server answers at this address. A self-signed certificate is permitted.
  checkUrlReachable(url) {
    return new Promise((resolve) => {
      try {
        const client = new URL(url).protocol === 'https:' ? https : http;
        const req = client.get(url, { timeout: 1500, rejectUnauthorized: false }, (res) => {
          res.destroy();
          resolve(true);
        });
        req.on('error', () => resolve(false));
        req.on('timeout', () => req.destroy(new Error('timeout')));
      } catch {
        resolve(false);
      }
    });
  }

  // Opens the window of the project, or starts or stops it without a window.
  // Returns true if the arguments name a project, also after an error: the caller must then open nothing else.
  async handleArgs(argv) {
    const args = this.parseArgs(argv);
    if (!args.hasProject) return false;

    try {
      const project = this.findProject(args.project, await Settings_file.getFile());
      if (!project) {
        Logger.error(`CommandLineService: Project "${args.project}" not found`);
        await dialog.showMessageBox({
          type: "error",
          title: "Node-RED-Desktop",
          message: `Project "${args.project}" not found.`,
          detail: "Nothing was started or stopped. If the project was renamed or deleted, create the shortcut again."
        });
        return true;
      }

      if (args.stop) {
        await ChildProcessManagerRED.stopWorker(project.id);
        Logger.info(`CommandLineService: Project "${project.name}" stopped`);
        return true;
      }

      if (args.start && !args.mode) { // only a start, without a window
        Logger.info(`CommandLineService: Starting project "${project.name}"`);
        await ChildProcessManagerRED.starWorker(project.id);
        return true;
      }

      const url = ['editor', 'admin'].includes(args.mode)
        ? project.UrlAdmin || project.UrlDashboard
        : project.UrlDashboard || project.UrlAdmin;

      if (!await this.checkUrlReachable(url)) {
        if (!args.start) {
          Logger.info("project not start");
          await dialog.showMessageBox({ type: "info", title: "Node-RED-Desktop", message: "project not start" });
          return true;
        }
        Logger.info(`CommandLineService: Starting project "${project.name}"`);
        await ChildProcessManagerRED.starWorker(project.id);
      }

      ElectronWindow.BrowserWindowURL(url, args.fullscreen);
    } catch (err) {
      Logger.error('CommandLineService: Error opening project:', err);
    }
    return true;
  }
}

export default new CommandLineService();
