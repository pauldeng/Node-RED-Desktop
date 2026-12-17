import { app } from 'electron';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const exeFolder = path.dirname(app.getPath('exe'));

// `npm run package:linux` puts this file into the .deb and the .rpm. Their app folder is read-only.
export const isLinuxPackage = existsSync(path.join(exeFolder, 'resources', 'linux-package'));

// False only for a copy from the Windows installer, which puts its uninstaller beside the app.
export const isPortable = !existsSync(path.join(exeFolder, 'unins000.exe'));

// XDG: ignore a path that is empty or not absolute.
const xdgData = path.isAbsolute(process.env.XDG_DATA_HOME ?? '') ? process.env.XDG_DATA_HOME : path.join(homedir(), '.local', 'share');

// Contains the Node-RED folder with all data. Relative paths in settings.json start here.
export const baseFolder = isLinuxPackage ? path.join(xdgData, 'Node-RED-Desktop') : exeFolder;
