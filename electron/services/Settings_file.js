// Settings_file.js
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'path';
import { app } from 'electron';
import Logger from './Logger.js';
import { randomUUID, X509Certificate } from 'node:crypto';
import { isIn } from './ProjectTransfer.js';

const diretorioExecucao = path.dirname(app.getPath('exe'));

// The installer puts its uninstaller beside the app.
export const isPortable = !existsSync(path.join(diretorioExecucao, 'unins000.exe'));

// Paths in the app folder are saved relative to it, so that the user can move the folder.
export function saveRelativePaths(settings) {
  const relative = file => file && isIn(diretorioExecucao, path.resolve(diretorioExecucao, file))
    ? path.relative(diretorioExecucao, path.resolve(diretorioExecucao, file)) || '.'
    : file;
  settings.StaticFolder = relative(settings.StaticFolder);
  settings.fileWorkingDirectory = relative(settings.fileWorkingDirectory);
  if (settings.https) Object.assign(settings.https, { key: relative(settings.https.key), cert: relative(settings.https.cert) });
}

// Caminho para o arquivo JSON na raiz do projeto
const filePath = path.join(diretorioExecucao, 'Node-RED', 'settings.json');

// Patch node-red exe
const NodeRedPath = path.join(diretorioExecucao, 'Node-RED', 'main');

// static http
const StaticPatch = path.join(diretorioExecucao, 'Node-RED', 'static');

const backupPath = `${filePath}.bak`;
const damagedPath = `${filePath}.damaged`;

// Antivirus or backup software can lock a file for a moment on Windows.
async function retryLocked(fn) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === 10 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

// A power failure leaves the old file or the new file, never a part of one.
export async function replaceFile(file, content) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, content, { flag: 'wx', flush: true });
    await retryLocked(() => fs.rename(temp, file));
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => {});
    throw error;
  }
}

async function readSettings(file) {
  const settings = JSON.parse(await retryLocked(() => fs.readFile(file, 'utf8')));
  if (!settings?.app || !Array.isArray(settings.projects)) throw new SyntaxError('The content is not complete.');
  return settings;
}

class Settings_file {
  #cachedSettings = null;
  #queue = Promise.resolve();

  async initCheckFile() {
    // Check Patch projects (getFile creates the file if it is missing)
    await this.writePatchProject();
  }

  async writePatchProject() {
    const settings_file = await this.getFile();
    settings_file.app.version = app.getVersion();

    settings_file.projects.forEach(element => {
      const project_name = element.name;
      const staticFolder = element.settings.StaticFolder;

      const projectPath = path.join(diretorioExecucao, 'Node-RED', project_name);
      const staticPath = path.resolve(diretorioExecucao, staticFolder || 'static');

      element.settings.userDir = projectPath;
      element.settings.StaticPatch = staticPath;
      saveRelativePaths(element.settings);
    });

    await this.WriteFile(settings_file);
  }

  // Change settings.json: changes run one at a time on a fresh copy, and a failed save throws.
  // Do not call update() from inside fn: it would wait for itself.
  update(fn) {
    const run = this.#queue.then(async () => {
      const settings = await this.getFile();
      const result = await fn(settings);
      if (!await this.WriteFile(settings)) throw new Error('Could not save settings.json.');
      return result;
    });
    this.#queue = run.catch(() => {});
    return run;
  }

  async WriteFile(iPayload) {
    try {
      const ContentJson = JSON.stringify(iPayload, null, 2);
      await replaceFile(filePath, ContentJson);
      this.#cachedSettings = iPayload;
      await replaceFile(backupPath, ContentJson).catch(error => Logger.error(`Could not save ${backupPath}: ${error}`));
      return true;
    } catch (error) {
      Logger.error(`Could not save ${filePath}: ${error}`);
      return false;
    }
  }

  async getFile() {
    const result = await readSettings(filePath).catch(error => this.#recover(error));

    if (result.service) {
      result.app.service = result.service;
      delete result.service;
      await this.WriteFile(result);
    }

    this.#cachedSettings = result;
    return result;
  }

  // settings.json is missing or damaged: use the last good save. The next save repairs the file.
  async #recover(error) {
    const missing = error.code === 'ENOENT';
    if (!missing && !(error instanceof SyntaxError)) throw error;

    const backup = await readSettings(backupPath).catch(backupError => {
      if (backupError.code !== 'ENOENT' && !(backupError instanceof SyntaxError)) throw backupError;
      return null;
    });

    if (backup) {
      Logger.error(`${filePath} is ${missing ? 'missing' : 'damaged'}. The app uses ${backupPath}.`);
      if (!missing) await fs.copyFile(filePath, damagedPath).catch(copyError => Logger.error(`Could not save ${damagedPath}: ${copyError}`));
      return backup;
    }

    if (!missing) throw new Error(`${filePath} is damaged and there is no good copy of it. ${error.message}`);

    Logger.info("create default settings.json");
    await this.#Creat_file();
    return readSettings(filePath);
  }

  // Trust this PC, or exactly the certificate that a project is configured to use.
  trustsCertificate(url, { data }) {
    const { hostname } = new URL(url);
    if (/^(localhost|.+\.localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(hostname)) return true;

    return this.#cachedSettings.projects.some(({ settings: { https } }) => {
      try {
        return https?.enabled === true && new X509Certificate(readFileSync(path.resolve(diretorioExecucao, https.cert))).raw.equals(new X509Certificate(data).raw);
      } catch {
        return false; // a certificate that cannot be read
      }
    });
  }

  async Createfolder(ipatch) {
    try {
      await fs.mkdir(ipatch, { recursive: true });
      return { status: true };
    } catch {
      return { status: false };
    }
  }

  async deleteFolder(ipatch) {
    try {
      // Remove the links to Git folders first: the delete must never go into a folder of the user.
      const links = (await fs.readdir(path.join(ipatch, 'projects'), { withFileTypes: true }).catch(() => [])).filter(entry => entry.isSymbolicLink());
      for (const link of links) await fs.unlink(path.join(ipatch, 'projects', link.name));
      await fs.rm(ipatch, { recursive: true, force: true });
      return { status: true };
    } catch (err) {
      Logger.error(err);
      return { status: false };
    }
  }

  async #Creat_file() {
    try {
      const UUID = randomUUID();
      const content = {
        app: {
          name: "Node-RED Desktop2",
          version: app.getVersion(),
          theme: "dark",
          startupProjectWindow: {
            enabled: true,
            fullscreen: false,
            id: UUID,
            url: "http://localhost:1880/red/admin/"
          },
          description: "",
          service: {
            name: "Node-RED-Desktop",
            description: "Node-RED-Desktop",
            onFailureAction: "restart",
            onFailureDelay: "5 sec",
            startMode: "Automatic",
            logMode: "roll",
            logSizeThreshold: 10240,
            logKeepFiles: 5
          }
        },
        redundancy: {
          enabled: false,
          type: "primary",
          ip: "127.0.0.1",
          port: 41235,
          timeout_ms_primary: 250,
          timeout_ms_secondary: 500
        },
        projects: [
          {
            name: "Main",
            id: UUID,
            description: "",
            version: "0.0.1",
            uiPort: 1880,
            autoStart: true,
            autoRestart: true,
            UrlAdmin: "http://localhost:1880/red/admin/",
            UrlDashboard: "http://localhost:1880/Dashboard/",
            adminAuth: false,
            settings: {
              flowFile: "flows.json",
              httpAdminRoot: "/red/admin",
              httpNodeRoot: "/",
              uiPort: 1880,
              uiHost: "127.0.0.1",
              ui: {
                path: "/"
              },
              editorTheme: {
                page: {
                  title: "Node-RED-Desktop Main"
                },
                projects: {
                  enabled: false
                },
                tours: true
              },
              userDir: NodeRedPath,
              fileWorkingDirectory: path.join(diretorioExecucao, 'Node-RED', 'Main'),
              StaticPatch: StaticPatch,
              functionGlobalContext: {},
              adminAuth: null,
              StaticFolder: "static",
              https: {
                enabled: false,
                key: "",
                cert: ""
              },
              telemetry: {
                enabled: false,
                updateNotification: false
              },
              contextStorage: {
                default: "memoryOnly",
                memoryOnly: { module: 'memory' },
                file: { module: 'localfilesystem' }
              }
            }
          }
        ]
      };

      // Cria o diretório (e subpastas) caso não exista
      await fs.mkdir(NodeRedPath, { recursive: true });

      return await this.WriteFile(content);
    } catch (err) {
      Logger.error(err);
      return false;
    }
  }
}

export default new Settings_file();
