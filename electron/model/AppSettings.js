import { app, powerSaveBlocker } from 'electron';
import Settings_file from "../services/Settings_file.js";
import { isPortable } from "../services/folders.js";

// "Start when I sign in": only for the portable copy on Windows.
function setLoginItem(openAtLogin) {
  if (process.platform === 'win32' && isPortable && app.isPackaged) app.setLoginItemSettings({ openAtLogin });
}

let awake = null;
function setKeepAwake(keepAwake) {
  if (keepAwake && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  if (!keepAwake && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
  }
}

export async function applySystemOptions() {
  const { openAtLogin, keepAwake } = (await Settings_file.getFile()).app;
  // The user can move the app folder, so the path in Windows can be old. If it is correct, do not write it:
  // that would cancel a "Disable" in Task Manager.
  if (openAtLogin && !app.getLoginItemSettings().openAtLogin) setLoginItem(true);
  setKeepAwake(keepAwake === true);
}

class RedudancySettings {
  
  async set_RedudancySettings(iPayload) {
    await Settings_file.update(settings_file => {
      settings_file.redundancy = {
        enabled: iPayload.redundancy.enabled,
        type: iPayload.redundancy.type,
        ip: iPayload.redundancy.ip,
        port: parseInt(iPayload.redundancy.port) ,
        timeout_ms_primary: 250,
        timeout_ms_secondary: 500,
      };
    });
  }

  async set_startupProjectWindow(iPayload) {
    const openAtLogin = iPayload.app.openAtLogin === true;
    const keepAwake = iPayload.app.keepAwake === true;
    const changed = await Settings_file.update(settings_file => {
      const { app } = settings_file;
      const changed = openAtLogin !== (app.openAtLogin === true);
      app.openAtLogin = openAtLogin;
      app.keepAwake = keepAwake;
      app.theme = iPayload.app.theme || "dark";
      app.checkVersions = iPayload.app.checkVersions !== false;

      settings_file.app.startupProjectWindow = {
        enabled: iPayload.app.startupProjectWindow.enabled,
        fullscreen: iPayload.app.startupProjectWindow.fullscreen,
        id: iPayload.app.startupProjectWindow.id,
        url: iPayload.app.startupProjectWindow.url,
      };
      return changed;
    });
    if (changed) setLoginItem(openAtLogin);
    setKeepAwake(keepAwake);
  }

  async set_ServiceSettings(iPayload) {
    const settings_file = await Settings_file.getFile();

    if (!settings_file.app) {
      settings_file.app = {};
    }

    const serviceData = iPayload.app?.service || iPayload.service || {};

    settings_file.app.service = {
      name: serviceData.name || "Node-RED-Desktop",
      description: serviceData.description || "Node-RED-Desktop",
      onFailureAction: serviceData.onFailureAction || "restart",
      onFailureDelay: serviceData.onFailureDelay || "5 sec",
      startMode: serviceData.startMode || "Automatic",
      logMode: serviceData.logMode || "roll",
      logSizeThreshold: serviceData.logSizeThreshold !== undefined && serviceData.logSizeThreshold !== null && serviceData.logSizeThreshold !== "" ? Number(serviceData.logSizeThreshold) : 10240,
      logKeepFiles: serviceData.logKeepFiles !== undefined && serviceData.logKeepFiles !== null && serviceData.logKeepFiles !== "" ? Number(serviceData.logKeepFiles) : 5
    };

    delete settings_file.service;

    await Settings_file.WriteFile(settings_file);
  }
}

export default new RedudancySettings();
