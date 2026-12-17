# AGENTS.md

Node-RED-Desktop is an Electron app that contains Node-RED and Node.js. The user runs one or more Node-RED servers ("projects") without a separate installation. Each project is a child process with its own port and data folder.

- **Systems:** Windows 10/11 x64 and Linux x64.
- **Main process:** `electron/`, ES modules.
- **User interface:** `src/`, Vue 3 and Vuetify.

This file is a map. Before you change an area, read its document.

## Read before you change

| Area | Document |
|---|---|
| Processes, start and stop, workers, windows, IPC routes, user interface | [docs/architecture.md](docs/architecture.md) |
| `settings.json`, data folders, saves and recovery | [docs/settings.md](docs/settings.md) |
| `--project` and the other options, desktop shortcuts, second start | [docs/command-line.md](docs/command-line.md) |
| Import / Export (`.nrd` files) | [docs/import-export.md](docs/import-export.md) |
| Windows service and redundancy | [docs/service-and-redundancy.md](docs/service-and-redundancy.md) |
| End-to-end tests | [docs/testing.md](docs/testing.md) |
| Builds, Linux packages, releases | [docs/build-and-release.md](docs/build-and-release.md) |
| Text for users | [README.md](README.md), [docs/user-guide.md](docs/user-guide.md) |

## Commands

Use Node.js 24.

```bash
npm install
npm run dev                        # Vite and Electron, with the developer tools
npm run test:ci                    # essential tests, less than 1 minute
npm test                           # all tests, approximately 3 minutes
npm run build && node --test test/git.test.js   # one test file
npm run build64                    # Windows app (on Windows)
npm run build64linux               # Linux app
npm run package:linux              # .tar.gz, .deb and .rpm
```

The tests run only on Linux. They need some system programs: see [docs/testing.md](docs/testing.md).

## A change is complete when

1. `npm test` passes. For a change of documents only, this is not necessary.
2. The package for your system builds, if you changed dependencies, build scripts or file paths.
3. You looked at a screenshot, if you changed the user interface.
4. The document of the area agrees with the code.

## Rules that protect the user

- **Settings:** change `settings.json` only with `Settings_file.update(fn)`. A `getFile()` with a later write can lose a different change.
- **Project data:** use `allowedName()` and `ownFolder()` from `electron/services/ProjectTransfer.js` before you create or delete a project folder. A bad name can point to a folder outside the project.
- **Git folder:** never delete the Git clone of the user. It is their work, and the app only has a link to it.
- **Static folder:** it must not contain the `Node-RED` folder or be in it. All users can read static files without a login.
- **Network:** a new project listens only on `127.0.0.1`. A person who can open a Node-RED editor without a login can run commands on the PC.
- **Sandbox:** do not use `--no-sandbox`, also not in tests. It removes the protection between web pages and the PC.
- **Passwords:** hash them in the main process (`Password_settings.js`). Do not log them.
- **Errors:** show the user each failure of an action that they started. Log each error that you catch with `Logger.error()`.

## Code conventions

- Use ES modules. Only the preload script uses `require()`, because a sandboxed preload cannot use ES modules.
- Most services and models export one instance (`export default new Name()`). Import it, and do not make a second one.
- For data, make paths from `baseFolder` (`electron/services/folders.js`). For files of the app, such as `bin/`, use the folder of the executable. A Linux package cannot write to its app folder.
- A route that can fail returns `{ status: false, message }`. The user interface shows it with `src/utils/notify.js`.
- The user interface reaches the main process only through `window.api`.
- Keep `base: './'` in `vite.config.js` and the hash history of the router. The packaged app loads its page from a file.
- Vue: use `<script setup>` and Vuetify components. Stop each timer in `onUnmounted()`.
- Buttons: put the icon before the text (`prepend-icon`). Standard action buttons use the class `action-btn`, so that they have the same width.
- Write text, comments and documents in English. Use short, active sentences, as in ASD-STE100.
- Make the smallest change that corrects the cause. Do not add a package for something that a few lines can do.

## Names that look wrong but are correct

Do not "correct" these names, because saved settings or callers use them: `StaticPatch` (path), `starWorker`, `ctl_project_startWoker`, `redundacy.js`.
