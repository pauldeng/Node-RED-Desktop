import { app } from 'electron';
import Settings_file, { isPortable } from "../services/Settings_file.js";

// "Start when I sign in": only for the portable copy on Windows.
function setLoginItem(openAtLogin) {
  if (process.platform === 'win32' && isPortable && app.isPackaged) app.setLoginItemSettings({ openAtLogin });
}

// At each start: the user can move the app folder, so the path in Windows can be old.
export async function keepLoginItem() {
  if ((await Settings_file.getFile()).app.openAtLogin) setLoginItem(true);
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
    const changed = await Settings_file.update(settings_file => {
      const { app } = settings_file;
      const changed = openAtLogin !== (app.openAtLogin === true);
      app.openAtLogin = openAtLogin;
      app.theme = iPayload.app.theme || "dark";

      settings_file.app.startupProjectWindow = {
        enabled: iPayload.app.startupProjectWindow.enabled,
        fullscreen: iPayload.app.startupProjectWindow.fullscreen,
        id: iPayload.app.startupProjectWindow.id,
        url: iPayload.app.startupProjectWindow.url,
      };
      return changed;
    });
    if (changed) setLoginItem(openAtLogin);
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
