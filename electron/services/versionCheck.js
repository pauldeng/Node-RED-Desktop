import { app, dialog, net, shell } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import pkg from '../../package.json' with { type: 'json' };
import Settings_file from './Settings_file.js';
import Logger from './Logger.js';

// The installer puts its uninstaller beside the app.
const isPortable = !existsSync(path.join(path.dirname(app.getPath('exe')), 'unins000.exe'));

// Asks GitHub for the latest release, and tells the user if it is new.
export default async function () {
  try {
    const { checkVersions, skipVersion } = (await Settings_file.getFile()).app;
    if (!isPortable || checkVersions === false) return;

    const answer = await net.fetch(`${pkg.repository.replace('//github.com/', '//api.github.com/repos/')}/releases/latest`, {
      credentials: 'omit',
      // The default headers contain the versions of the app and the system, and the language of the user.
      headers: { 'User-Agent': 'Node-RED-Desktop', 'Accept-Language': '*' }
    });
    if (!answer.ok) return; // there is no release

    const tag = (await answer.json()).tag_name;
    const version = /^v?(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
    if (!version || version === skipVersion || version.localeCompare(app.getVersion(), 'en', { numeric: true }) <= 0) return;

    const { response } = await dialog.showMessageBox({
      type: 'info',
      title: 'Node-RED Desktop',
      message: `Node-RED Desktop ${version} is available`,
      detail: `You have version ${app.getVersion()}. Download opens the release page in your browser.`,
      buttons: ['Download', 'Later', 'Skip this version'],
      defaultId: 1,
      cancelId: 1
    });
    if (response === 0) await shell.openExternal(`${pkg.repository}/releases/tag/${tag}`);
    if (response === 2) await Settings_file.update(settings => { settings.app.skipVersion = version; });
  } catch (error) {
    Logger.info(`No version check: ${error.message}`); // for example, there is no connection
  }
}
