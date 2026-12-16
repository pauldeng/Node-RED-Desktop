// main.js  (ESM)  →  certifique-se que NO package.json existe:  "type": "module"

import { app, BrowserWindow, dialog } from "electron";
import path from 'path';
import ChildProcessManagerRED from "./services/childProcess/ChildProcessManagerRED.js";
import electronTray from "./services/electron/electronTray.js";
import windowMain from "./services/electron/windowMain.js";
import windowRules from "./services/electron/windowRules.js";
import Settings_file from "./services/Settings_file.js";
import CommandLineService from "./services/commandLine/CommandLineService.js";
import ProjectTransfer from "./services/ProjectTransfer.js";
import Logger from "./services/Logger.js";
import versionCheck from "./services/versionCheck.js";

import { fileURLToPath } from 'url';
async function start() {

  await app.whenReady();
  const isPrimary = await windowMain();
  if (!isPrimary) {
    return;
  }
  windowRules();

  // IMPORTA MÓDULOS DINAMICAMENTE (boa prática no Electron ESM)
  const { default: redudancy } = await import("./services/redundancy/redundacy.js");
  const { registerProjectRoutes } = await import("./ipc-handlers/project.js");
  const { registerSettingsRoutes } = await import("./ipc-handlers/settings.js");
  const { registerTransferRoutes } = await import("./ipc-handlers/transfer.js");

  Logger.info("starting application");

  //Check file and projects patch
  await Settings_file.initCheckFile();

  // If CLI parameter --project was provided, disable default startupProjectWindow
  if (CommandLineService.hasProjectArg(process.argv)) {
    ChildProcessManagerRED.disableStartupWindow();
  }

  //Verified redundancy and start node-red server
  redudancy();

  //Controllers view config
  registerProjectRoutes();
  registerSettingsRoutes();
  registerTransferRoutes();

  // Always initialize system tray for the application
  await electronTray();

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

// inicia o app
start().catch((error) => {
  Logger.error(error);
  dialog.showErrorBox("Node-RED Desktop could not start", error.message);
  app.exit(1);
});

// eventos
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
