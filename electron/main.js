import { app, dialog } from "electron";
import fs from 'node:fs';
import path from 'path';
import ChildProcessManagerRED from "./services/childProcess/ChildProcessManagerRED.js";
import electronTray from "./services/electron/electronTray.js";
import windowMain from "./services/electron/windowMain.js";
import windowRules from "./services/electron/windowRules.js";
import Settings_file from "./services/Settings_file.js";
import { baseFolder, isLinuxPackage, isPortable } from "./services/folders.js";
import { applySystemOptions } from "./model/AppSettings.js";
import CommandLineService from "./services/commandLine/CommandLineService.js";
import ProjectTransfer from "./services/ProjectTransfer.js";
import Logger from "./services/Logger.js";
import versionCheck from "./services/versionCheck.js";

// The portable copy keeps all its data in its own folder, and a Linux package in the data folder of the user.
// This must run before Electron is ready.
function useDataFolder() {
  const data = path.join(baseFolder, 'Node-RED');
  fs.mkdirSync(data, { recursive: true, mode: isLinuxPackage ? 0o700 : 0o777 }); // other users of the PC must not read it
  const probe = path.join(data, `.write-test-${process.pid}`);
  fs.writeFileSync(probe, '');
  fs.rmSync(probe, { recursive: true, force: true, maxRetries: 5 }); // a virus scanner can hold it for a moment
  if (app.commandLine.hasSwitch('user-data-dir')) return;

  // An old project can have the name ".profile".
  const names = ['settings.json', 'settings.json.bak'].flatMap(file => {
    try {
      return JSON.parse(fs.readFileSync(path.join(data, file), 'utf8')).projects.map(project => String(project.name).toLowerCase());
    } catch {
      return [];
    }
  });
  let profile = '.profile';
  while (names.includes(profile)) profile += '_';
  fs.mkdirSync(path.join(data, profile), { recursive: true });
  app.setPath('userData', path.join(data, profile));
}

async function start() {
  let folderError;
  try {
    if (isPortable) useDataFolder();
  } catch (error) {
    folderError = new Error(`The app cannot write to its ${isLinuxPackage ? 'data folder' : 'folder. Move the app folder to a place where you can write, for example your Documents folder'}. ${error.message}`);
  }

  // Before the lock: without its own folder, this copy would use the lock of a different copy and quit without a message.
  if (folderError) {
    if (process.platform === 'linux') await app.whenReady(); // Linux cannot show an error box before this.
    throw folderError;
  }

  const started = Promise.withResolvers();
  if (!windowMain(started.promise)) return; // A different process of this copy already runs.

  await app.whenReady();
  windowRules();

  const { default: redudancy } = await import("./services/redundancy/redundacy.js");
  const { registerProjectRoutes } = await import("./ipc-handlers/project.js");
  const { registerSettingsRoutes } = await import("./ipc-handlers/settings.js");
  const { registerTransferRoutes } = await import("./ipc-handlers/transfer.js");

  Logger.info("starting application");

  //Check file and projects patch
  await Settings_file.initCheckFile();

  // The "Projects" action in the menu entry of the Linux packages.
  const showProjects = process.argv.includes('--show-projects');

  // If CLI parameter --project was provided, disable default startupProjectWindow
  if (showProjects || CommandLineService.hasProjectArg(process.argv)) {
    ChildProcessManagerRED.disableStartupWindow();
  }

  await applySystemOptions();

  //Verified redundancy and start node-red server
  redudancy();

  //Controllers view config
  registerProjectRoutes();
  registerSettingsRoutes();
  registerTransferRoutes();

  // Always initialize system tray for the application
  const openManager = await electronTray();
  started.resolve(openManager);
  if (showProjects) openManager('projects');

  // Handle CLI parameters on initial startup to open the requested project window
  if (CommandLineService.hasProjectArg(process.argv)) {
    await CommandLineService.handleArgs(process.argv);
  }
  
  Logger.info("application started");
  // A shortcut that only starts or stops a project shows no window.
  const { hasProject, mode, start, stop } = CommandLineService.parseArgs();
  if (!hasProject || !(stop || (start && !mode))) versionCheck();

}

// Permit the self-signed certificate of a project in the editor and dashboard windows.
app.on("certificate-error", (event, webContents, url, error, certificate, callback) => {
  if (Settings_file.trustsCertificate(url, certificate)) {
    event.preventDefault();
    callback(true);
    return;
  }
  callback(false);
});

start().catch((error) => {
  Logger.error(error);
  dialog.showErrorBox("Node-RED Desktop could not start", error.message);
  app.exit(1);
});

let quitting = false;
let quitReady = false;
// Not before-quit: the user can still cancel the quit then.
app.on("will-quit", (event) => {
  if (quitReady) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  // If the app ends without this event, each worker stops when its connection closes.
  Promise.allSettled([ProjectTransfer.shutdown(), ChildProcessManagerRED.stopAll()]).then(() => {
    quitReady = true;
    setImmediate(() => app.quit()); // Electron ignores app.quit() while it still handles will-quit.
  });
});
