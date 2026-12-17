import { app, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import Logger from '../services/Logger.js';

class ProjectShortcut {
  // Makes a .lnk file on the desktop of the user. args: the options of CommandLineService.
  createDesktopShortcut({ name, args, description }) {
    if (process.platform !== 'win32') {
      return { status: false, message: 'Desktop shortcuts can only be created on Windows.' };
    }

    if (!/^[^<>:"/\\|?*\x00-\x1f]+$/.test(name)) {
      return { status: false, message: 'Invalid shortcut name.' };
    }

    const target = app.getPath('exe');
    const file = path.join(app.getPath('desktop'), `${name}.lnk`);
    if (fs.existsSync(file)) {
      return { status: false, message: `"${name}.lnk" is already on the desktop. Use a different name.` };
    }
    const options = app.isPackaged
      ? { target, args, cwd: path.dirname(target), description, icon: target, iconIndex: 0 }
      : { target, args: `"${app.getAppPath()}" ${args}`, cwd: app.getAppPath(), description };

    if (!shell.writeShortcutLink(file, 'create', options)) {
      Logger.error(`Could not create the shortcut ${file}`);
      return { status: false, message: 'Failed to write shortcut file on Desktop.' };
    }
    Logger.info(`Created the shortcut ${file} with the options: ${args}`);
    return { status: true };
  }
}

export default new ProjectShortcut();
