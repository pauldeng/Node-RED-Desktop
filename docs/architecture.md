# Architecture

Contents: [Files](#files) · [Start](#start) · [Stop](#stop) · [Workers](#workers) · [Windows](#windows) · [User interface](#user-interface) · [IPC](#ipc) · [Logs](#logs)

## Files

| Folder | Contents |
|---|---|
| `electron/main.js` | Start and stop of the app |
| `electron/ipc-handlers/` | The routes that the user interface calls |
| `electron/model/` | Actions on projects and app settings |
| `electron/services/` | Settings file, workers, windows, tray, Git folder, import and export |
| `src/pages/`, `src/components/` | Pages and dialogs |
| `src/utils/` | Notifications, and the state of a worker |
| `test/` | End-to-end tests |
| `bin/` | WinSW and 7-Zip for Windows. The build copies them beside the app |

## Start

`electron/main.js` does these steps in sequence:

1. A portable copy or a Linux package sets its Electron profile to `<baseFolder>/Node-RED/.profile`. This must be before Electron is ready.
2. `windowMain()` takes the single-instance lock. If the app already runs, the new process sends its arguments to the first one and stops. See [command-line.md](command-line.md).
3. `windowRules()` sets the rules for all windows.
4. `Settings_file.initCheckFile()` makes `settings.json` if it is missing, and corrects its absolute paths.
5. The redundancy code starts the workers. If redundancy is off, it starts all projects with `autoStart`.
6. The app registers the IPC routes and makes the tray icon.
7. The app handles `--project`, then looks for a new version.

Step 1 must be before step 2. Without its own folder, a copy uses the lock of a different copy. It then stops without a message.

`main.js` loads the route files with `await import()` after Electron is ready.

## Stop

The `will-quit` event waits for `ProjectTransfer.shutdown()` and `ChildProcessManagerRED.stopAll()`. Do not use `before-quit`, because the user can still cancel the quit at that time.

If the user closes the Projects window, the app continues in the tray.

## Workers

- **Manager:** `electron/services/childProcess/ChildProcessManagerRED.js`
- **Worker:** `electron/services/childProcess/NodeRedServerChildProcess.js`

The manager starts each project with `fork()`. It has one record for each project ID, and changes to one project run one at a time. The states are `stopped`, `starting`, `running`, `stopping` and `failed`.

The worker sends these messages:

| Message | Meaning |
|---|---|
| `{ cmd: 'started' }` | Node-RED runs and listens |
| `{ cmd: 'metrics', rssBytes, cpuPercent }` | Sent each second |
| `{ cmd: 'failed', message }` | Node-RED cannot continue, for example because the port is in use |

**Stop of a worker:**

1. The manager sends `{ cmd: 'stop' }`.
2. The worker stops Node-RED, which saves the context, and exits.
3. If the worker still runs after 10 seconds, the manager ends it. `nodeCloseTimeout` is 7 seconds, so that Node-RED has time to save the context.

If the app crashes, the worker sees that the connection closed, and stops itself.

**Restart after a failure:** with `autoRestart`, the manager tries again up to 5 times. The delay becomes longer each time.

**Certificates:** each worker gets `NODE_USE_SYSTEM_CA=1`. It then also trusts the CA certificates of the operating system.

## Windows

- `electronTray.js` makes the tray icon and the Projects window.
- `ElectronWindow.js` opens the editor and dashboard windows. It accepts only `http` and `https` addresses. If an address is already open, it shows that window.
- `windowRules.js` applies to all windows. It limits the permissions, and it prevents that a page replaces the page of the app. It also switches off the spellchecker, because Electron downloads a dictionary from Google.
- `Settings_file.trustsCertificate()` accepts an unknown certificate in two conditions: the address is this PC, or a project uses exactly this certificate.

**On Linux,** some desktops show no tray icon. For this reason, a second start opens the Projects window, and this window has a **Quit** button.

## User interface

- **Routes:** `src/router/index.js` has `/projects`, `/settings` and `/transfer`.
- **Polling:** the project table and the project dialog ask for the state each second. The LOG tab asks for the log each 1.5 seconds. A hidden window does not ask.
- **EDITOR tab:** the dialog keeps its iframe while it is open (`v-show`). If you remove the iframe, the user loses the changes that they did not deploy. Show a warning for each action that closes it.

## IPC

The preload script `electron/services/electron/windowMain_Preload.js` gives `window.api` to the page:

```js
window.api.get(route)              // calls the channel `GET:${route}`
window.api.post(route, data)       // `POST:${route}`
window.api.put(route, data)        // `PUT:${route}`
window.api.delete(route, data)     // `DELETE:${route}`
window.api.onTransferProgress(fn)  // progress of an import or export
window.api.isWindows()
```

**To add a route:** register `ipcMain.handle('<VERB>:/<name>', …)` in a file of `electron/ipc-handlers/`. Use GET to read, POST to create or start an action, PUT to change, and DELETE to delete.

The route files are the full list. The names of these routes do not show all that they do:

| Route | Effect |
|---|---|
| `GET:/ctl_project_getStatus` | A stopped project is not in the list |
| `POST:/ctl_project_startWoker` | Answers only when Node-RED runs or fails |
| `POST:/ctl_project_addProject` | Starts the project if `autoStart` is on. An error can name the `field` of the form |
| `PUT:/ctl_project_updateProject` | The form sends only its own fields. `applyForm()` keeps all other settings of the project |
| `DELETE:/ctl_project_deleteProject` | Deletes the project folder. It keeps a folder that a different project uses, and the Git clone |
| `POST:/git/inspect` | Only reads. It changes nothing in the clone |
| `POST:/ctl_project_windows_openEditor` | `action` is `open_editor`, `open_editor_web`, `open_dashboard`, `open_dashboard_web` or `open_folder`. `_web` opens the browser of the system |

### Git folder

`electron/services/GitFolder.js` opens a local clone as a project. It makes the link `<userDir>/projects/<name>` to the clone. On Windows, the link is a junction. Node-RED then uses the clone with its Projects function. In the clone, the app changes only `package.json`.

## Logs

- **Project:** `<userDir>/logs/YYYYMMDD_log_nodered.txt`. A new file starts each day, and the app keeps 14 days.
- **App:** `Node-RED/logs/app.log`. At 5 MB, it becomes `app.log.old`.
