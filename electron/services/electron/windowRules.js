import { app, session } from 'electron';
import Logger from '../Logger.js';

const appPage = process.env.NODE_ENV === 'dev' ? 'http://localhost:5173/' : 'file:';

// The other permissions stay off, for example camera, location, and links that start other programs.
const permitted = ['clipboard-sanitized-write', 'fullscreen', 'notifications'];

// These rules apply to all windows. Call this before the first window opens.
export default function () {
  // No spellchecker. With `spellcheck: false`, Electron still downloads a dictionary from Google.
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback) => callback(permitted.includes(permission)));
  session.defaultSession.setPermissionCheckHandler((contents, permission) => permitted.includes(permission));

  app.on('web-contents-created', (event, contents) => {
    // The app window has all functions of the app. A page in its frame must not replace the page of the app.
    contents.on('will-navigate', details => {
      const current = contents.getURL();
      if (!current.startsWith(appPage) || details.url.split('#')[0] === current.split('#')[0]) return;
      details.preventDefault();
      Logger.error(`A page tried to replace the app window: ${new URL(details.url).origin}`);
    });
  });
}
