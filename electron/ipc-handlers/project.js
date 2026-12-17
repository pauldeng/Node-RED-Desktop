import { ipcMain, BrowserWindow, app, dialog } from 'electron';

import ChildProcessManagerRED from "../services/childProcess/ChildProcessManagerRED.js";
import ControlProject from "../model/ControlProject.js";
import Settings_file from "../services/Settings_file.js"
import { isPortable } from "../services/folders.js";

import Project_openElectronWindow from "../model/Project_openElectronWindow.js"
import ProjectLog from "../model/ProjectLog.js";
import { gitInstalled, inspectGitFolder } from "../services/GitFolder.js";
import ReorderProject from "../model/ReorderProject.js";
import ProjectShortcut from "../model/ProjectShortcut.js";

export function registerProjectRoutes() {

  ipcMain.handle('POST:/quit', () => app.quit());

  ipcMain.handle('GET:/checkSettings', async () => ({
    ...await Settings_file.getFile(),
    appVersion: app.getVersion(),
    isPortable
  }));

  ipcMain.handle('GET:/ctl_project_getStatus', () => ChildProcessManagerRED.getStatus());
  ipcMain.handle('POST:/ctl_project_startWoker', (event, { id }) => ChildProcessManagerRED.starWorker(id));
  ipcMain.handle('POST:/ctl_project_stopWoker', (event, { id }) => ChildProcessManagerRED.stopWorker(id));
  ipcMain.handle('POST:/ctl_project_restartWoker', (event, { id }) => ChildProcessManagerRED.restartWorker(id));

  ipcMain.handle('POST:/ctl_project_addProject', (event, data) => ControlProject.add(data));
  ipcMain.handle('PUT:/ctl_project_updateProject', (event, data) => ControlProject.update(data));
  ipcMain.handle('DELETE:/ctl_project_deleteProject', (event, data) => ControlProject.delete(data));
  ipcMain.handle('PUT:/ctl_project_reorderProjects', (event, { orderedIds }) => ReorderProject.reorder(orderedIds));

  ipcMain.handle('POST:/ctl_project_log_tail', (event, data) => ProjectLog.getTail(data));
  ipcMain.handle('POST:/ctl_project_createShortcut', (event, data) => ProjectShortcut.createDesktopShortcut(data));
  ipcMain.handle('POST:/ctl_project_windows_openEditor', (event, { action, id, fullscreen }) => {
    Project_openElectronWindow.setActionOpen(action, id, fullscreen);
  });

  // Returns the path, or undefined if the user cancels.
  ipcMain.handle('POST:/ctl_project_select_path', async (event, { title, folder, filters }) => {
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title,
      properties: [folder ? 'openDirectory' : 'openFile'],
      filters
    });
    return filePaths[0];
  });

  ipcMain.handle('GET:/git', gitInstalled);

  ipcMain.handle('POST:/git/inspect', async (event, { folder, flowFile }) => {
    try {
      return { status: true, ...await inspectGitFolder(folder, flowFile) };
    } catch (error) {
      return { status: false, message: error.message };
    }
  });
}
