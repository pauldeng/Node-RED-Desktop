// Lets main-process modules run under `node --test`: 'electron' is replaced by a stub
// whose "executable" lives in a fresh temporary folder.
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nrd-test-'));
export const settingsPath = path.join(root, 'Node-RED', 'settings.json');
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));

const stub = `
  export const app = { isPackaged: false, getPath: () => ${JSON.stringify(path.join(root, 'app.exe'))}, getVersion: () => '0.0.0', getAppPath: () => ${JSON.stringify(root)} };
  export class BrowserWindow { static getAllWindows() { return []; } }
  export const ipcMain = {}, screen = {}, dialog = {}, shell = {};
`;
registerHooks({
  resolve: (specifier, context, next) => specifier === 'electron'
    ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true }
    : next(specifier, context)
});

export const readSettings = () => JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
export const writeSettings = value => fs.writeFileSync(settingsPath, JSON.stringify(value));
