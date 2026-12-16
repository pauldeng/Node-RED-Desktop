import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';
import { dialog } from 'electron';

import Settings_file from '../Settings_file.js';
import ElectronWindow from '../electron/ElectronWindow.js';
import ChildProcessManagerRED from '../childProcess/ChildProcessManagerRED.js';
import Logger from '../Logger.js';

class CommandLineService {
  /**
   * Parses command-line arguments looking for:
   * --project <name> (or --project=<name>, -project <name>, -project=<name>)
   * --mode <dashboard|editor> (or --mode=<mode>, -mode <mode>)
   * --fullscreen [true|false] (or --fullscreen=<true|false>, -fullscreen [true|false])
   * --start [true|false] (or --start=<true|false>, -start [true|false])
   * --stop [true|false] (or --stop=<true|false>, -stop [true|false])
   *
   * @param {string[]} [argv=process.argv]
   * @returns {{ hasProject: boolean, project: string | null, mode: string | null, fullscreen: boolean, start: boolean, stop: boolean }}
   */
  parseArgs(argv = process.argv) {
    const result = {
      hasProject: false,
      project: null,
      mode: null,
      fullscreen: false,
      start: false,
      stop: false
    };

    if (!Array.isArray(argv) || argv.length === 0) {
      return result;
    }

    const cleanValue = (val) => {
      if (typeof val !== 'string') return '';
      return val.replace(/^["']|["']$/g, '').trim();
    };

    for (let i = 0; i < argv.length; i++) {
      const arg = argv[i];
      if (typeof arg !== 'string') continue;

      // --project <name> or --project=<name>
      if (/^--?project=/i.test(arg)) {
        const value = cleanValue(arg.substring(arg.indexOf('=') + 1));
        if (value) {
          result.project = value;
          result.hasProject = true;
        }
      } else if (/^--?project$/i.test(arg) && i + 1 < argv.length) {
        const nextArg = argv[i + 1];
        if (typeof nextArg === 'string' && !nextArg.startsWith('-')) {
          result.project = cleanValue(nextArg);
          result.hasProject = true;
          i++;
        }
      }

      // --mode <dashboard|editor> or --mode=<dashboard|editor>
      else if (/^--?mode=/i.test(arg)) {
        const value = cleanValue(arg.substring(arg.indexOf('=') + 1)).toLowerCase();
        if (value) {
          result.mode = value;
        }
      } else if (/^--?mode$/i.test(arg) && i + 1 < argv.length) {
        const nextArg = argv[i + 1];
        if (typeof nextArg === 'string' && !nextArg.startsWith('-')) {
          result.mode = cleanValue(nextArg).toLowerCase();
          i++;
        }
      }

      // --fullscreen [true|false] or --fullscreen=[true|false]
      else if (/^--?fullscreen=/i.test(arg)) {
        const value = cleanValue(arg.substring(arg.indexOf('=') + 1)).toLowerCase();
        result.fullscreen = value === 'true' || value === '1';
      } else if (/^--?fullscreen$/i.test(arg)) {
        if (i + 1 < argv.length) {
          const nextArg = argv[i + 1];
          if (typeof nextArg === 'string' && !nextArg.startsWith('-')) {
            const value = cleanValue(nextArg).toLowerCase();
            if (value === 'true' || value === '1') {
              result.fullscreen = true;
              i++;
            } else if (value === 'false' || value === '0') {
              result.fullscreen = false;
              i++;
            } else {
              result.fullscreen = true;
            }
          } else {
            result.fullscreen = true;
          }
        } else {
          result.fullscreen = true;
        }
      }

      // --start [true|false] or --start=[true|false]
      else if (/^--?start=/i.test(arg)) {
        const value = cleanValue(arg.substring(arg.indexOf('=') + 1)).toLowerCase();
        result.start = value === 'true' || value === '1';
      } else if (/^--?start$/i.test(arg)) {
        if (i + 1 < argv.length) {
          const nextArg = argv[i + 1];
          if (typeof nextArg === 'string' && !nextArg.startsWith('-')) {
            const value = cleanValue(nextArg).toLowerCase();
            if (value === 'true' || value === '1') {
              result.start = true;
              i++;
            } else if (value === 'false' || value === '0') {
              result.start = false;
              i++;
            } else {
              result.start = true;
            }
          } else {
            result.start = true;
          }
        } else {
          result.start = true;
        }
      }

      // --stop [true|false] or --stop=[true|false]
      else if (/^--?stop=/i.test(arg)) {
        const value = cleanValue(arg.substring(arg.indexOf('=') + 1)).toLowerCase();
        result.stop = value === 'true' || value === '1';
      } else if (/^--?stop$/i.test(arg)) {
        if (i + 1 < argv.length) {
          const nextArg = argv[i + 1];
          if (typeof nextArg === 'string' && !nextArg.startsWith('-')) {
            const value = cleanValue(nextArg).toLowerCase();
            if (value === 'true' || value === '1') {
              result.stop = true;
              i++;
            } else if (value === 'false' || value === '0') {
              result.stop = false;
              i++;
            } else {
              result.stop = true;
            }
          } else {
            result.stop = true;
          }
        } else {
          result.stop = true;
        }
      }
    }

    return result;
  }

  /**
   * Helper to check if any project argument was passed in argv
   * @param {string[]} [argv=process.argv]
   * @returns {boolean}
   */
  hasProjectArg(argv = process.argv) {
    return this.parseArgs(argv).hasProject;
  }

  /**
   * Finds a project by ID, exact name, or case-insensitive name.
   * There is no other match: a shortcut must never act on a different project.
   *
   * @param {string} value
   * @param {object} settings
   * @returns {object | undefined}
   */
  findProject(value, { projects = [] }) {
    return projects.find(p => p.id === value)
      ?? projects.find(p => p.name === value)
      ?? projects.find(p => p.name?.toLowerCase() === value.toLowerCase());
  }

  /**
   * Resolves the target URL based on mode:
   * mode 'editor' | 'admin' -> UrlAdmin
   * mode 'dashboard' (or default) -> UrlDashboard
   * Falls back to the alternative URL if the selected one is missing.
   *
   * @param {object} project
   * @param {string} mode
   * @returns {string | null}
   */
  resolveProjectUrl(project, mode = 'dashboard') {
    if (!project) return null;

    const normalizedMode = (mode || '').toLowerCase();

    if (normalizedMode === 'editor' || normalizedMode === 'admin') {
      return project.UrlAdmin || project.UrlDashboard || null;
    }

    // Default to dashboard mode
    return project.UrlDashboard || project.UrlAdmin || null;
  }

  /**
   * Probes if the target URL is responding over HTTP/HTTPS (handles self-signed certificates)
   * @param {string} urlStr
   * @returns {Promise<boolean>}
   */
  checkUrlReachable(urlStr) {
    return new Promise((resolve) => {
      try {
        const parsed = new URL(urlStr);
        const isHttps = parsed.protocol === 'https:';
        const client = isHttps ? https : http;

        const req = client.request(parsed, {
          method: 'GET',
          timeout: 1500,
          rejectUnauthorized: false
        }, (res) => {
          res.destroy();
          resolve(true);
        });

        req.on('error', () => resolve(false));
        req.on('timeout', () => {
          req.destroy();
          resolve(false);
        });
        req.end();
      } catch {
        resolve(false);
      }
    });
  }

  /**
   * Opens the project window based on parsed CLI arguments, or starts/stops the project without window
   * @param {{ hasProject: boolean, project: string | null, mode: string | null, fullscreen: boolean, start: boolean, stop: boolean }} parsedArgs
   * @returns {Promise<boolean>}
   */
  async openProjectFromArgs(parsedArgs) {
    try {
      if (!parsedArgs?.hasProject) {
        return false;
      }

      const settings = await Settings_file.getFile();
      const project = this.findProject(parsedArgs.project, settings);

      if (!project) {
        Logger.error(`CommandLineService: Project "${parsedArgs.project}" not found`);
        await dialog.showMessageBox({
          type: "error",
          title: "Node-RED-Desktop",
          message: `Project "${parsedArgs.project}" not found.`,
          detail: "Nothing was started or stopped. If the project was renamed or deleted, create the shortcut again."
        });
        return false;
      }

      // CASE 1: --stop true -> Stops the project and exits without opening any window
      if (parsedArgs.stop === true) {
        Logger.info(`CommandLineService: Stopping project "${project.name}" (ID: ${project.id})...`);
        await ChildProcessManagerRED.stopWorker(project.id, project.name);
        Logger.info(`CommandLineService: Project "${project.name}" stopped`);
        return true;
      }

      const effectiveMode = parsedArgs.mode || 'dashboard';
      const targetUrl = this.resolveProjectUrl(project, effectiveMode);

      // Check if Node-RED is already listening
      const alreadyListening = targetUrl ? await this.checkUrlReachable(targetUrl) : false;

      if (!alreadyListening) {
        // Only start the project if --start true was explicitly passed
        if (parsedArgs.start === true) {
          Logger.info(`CommandLineService: Node-RED server not detected on ${targetUrl}, --start true provided, starting worker...`);
          await ChildProcessManagerRED.starWorker(project.id, project.name);
        } else {
          Logger.info("project not start");
          dialog.showMessageBoxSync({
            type: "info",
            title: "Node-RED-Desktop",
            message: "project not start"
          });
          return false;
        }
      } else {
        Logger.info(`CommandLineService: Node-RED server is already running in background at ${targetUrl}`);
      }

      // CASE 2: If NO --mode was explicitly passed and --start was true:
      // "se eu passar apenas os parametros project e start eu consigo apenas iniciar o projeto sem abrir janela"
      if (!parsedArgs.mode && parsedArgs.start === true) {
        Logger.info(`CommandLineService: Project "${project.name}" started (no --mode specified, window not opened)`);
        return true;
      }

      // CASE 3: Open window (when --mode was provided, or default project window requested)
      if (!targetUrl) {
        Logger.error(`CommandLineService: No URL configured for project "${project.name}" (mode: ${effectiveMode})`);
        return false;
      }

      Logger.info(`CommandLineService: Opening project window "${project.name}" (mode: ${effectiveMode}, fullscreen: ${parsedArgs.fullscreen}) at ${targetUrl}`);

      // Open BrowserWindow directly (Chromium handles connection retries if server is still starting)
      ElectronWindow.BrowserWindowURL(targetUrl, parsedArgs.fullscreen);
      return true;
    } catch (err) {
      Logger.error(`CommandLineService: Error opening project: ${err}`);
      return false;
    }
  }

  /**
   * Main entrypoint to parse arguments and open the corresponding project window
   * @param {string[]} [argv=process.argv]
   * @returns {Promise<boolean>} true if the arguments name a project, also after an error: the caller must then open nothing else
   */
  async handleArgs(argv = process.argv) {
    const parsed = this.parseArgs(argv);
    if (!parsed.hasProject) {
      return false;
    }
    await this.openProjectFromArgs(parsed);
    return true;
  }
}

export default new CommandLineService();
