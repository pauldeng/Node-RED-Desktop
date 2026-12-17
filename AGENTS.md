# AGENTS.md — Node-RED-Desktop

> This document is the authoritative guide for AI coding agents working on this repository. Read it in full before making any changes.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Repository Layout](#3-repository-layout)
4. [Architecture](#4-architecture)
   - [Electron Main Process](#41-electron-main-process)
   - [Renderer Process (Vue 3 SPA)](#42-renderer-process-vue-3-spa)
   - [IPC Bridge (Preload)](#43-ipc-bridge-preload)
   - [Node-RED Child Processes](#44-node-red-child-processes)
5. [IPC API Reference](#5-ipc-api-reference)
6. [Configuration File (`settings.json`)](#6-configuration-file-settingsjson)
7. [Key Services & Models](#7-key-services--models)
8. [Redundancy System](#8-redundancy-system)
9. [Windows Service Integration (WinSW)](#9-windows-service-integration-winsw)
10. [Development Workflow](#10-development-workflow)
11. [Build & Packaging](#11-build--packaging)
12. [Coding Conventions](#12-coding-conventions)
13. [Important Constraints & Gotchas](#13-important-constraints--gotchas)
14. [Command-Line Parameters & Desktop Shortcuts](#14-command-line-parameters--desktop-shortcuts)

---

## 1. Project Overview

**Node-RED-Desktop** is a cross-platform Electron desktop application that bundles Node-RED and Node.js so users can run one or more Node-RED instances without installing Node.js or Node-RED separately.

Key features:
- **Multiple instances** — each "project" runs as an isolated Node-RED server on its own port via a Node.js child process.
- **Windows service** — wrap the whole app as a Windows service using WinSW so it starts at boot.
- **Primary / secondary redundancy** — two machines communicate via UDP heartbeat; the secondary takes over automatically if the primary goes offline.
- **Per-project logging** — the output of each worker goes to one log file for each day. The app keeps 14 days.
- **Git folder** — a project can use the flows in a local Git clone of the user.
- **Portable** — without the installer, all data of the app stays in the app folder. The Linux `.deb` and `.rpm` keep it in `$XDG_DATA_HOME/Node-RED-Desktop` (normally `~/.local/share/Node-RED-Desktop`).
- **In-app Node-RED editor** — the editor can be opened in an embedded `BrowserWindow` or in the default system browser.
- **Admin authentication** — per-project bcrypt-hashed credentials stored in `settings.json`.
- **HTTPS support** — optional TLS for any project.

Supported platforms: Windows 10/11 x64, Linux x64 (`.deb`, `.rpm` and `.tar.gz`). Import / Export, the Windows service and shortcuts operate only on Windows.

---

## 2. Technology Stack

| Layer | Technology | Version (package.json) |
|---|---|---|
| Desktop shell | Electron | 45.x |
| Frontend framework | Vue 3 (Composition API `<script setup>`) | 3.5.x |
| UI component library | Vuetify | 4.x |
| Routing | Vue Router (hash history) | 5.x |
| Build tool | Vite | 8.x |
| Node-RED runtime | node-red | 5.0.x |
| Password hashing | bcryptjs | 3.x |
| Packaging | @electron/packager | 20.x |
| Windows service wrapper | WinSW (binary in `bin/WinSW/`) | bundled |

**Module system:** The entire project uses **ES Modules** (`"type": "module"` in `package.json`). This includes the Electron main process. Do **not** use `require()`. The only exception is the preload script, because a sandboxed preload cannot use ES Modules.

---

## 3. Repository Layout

```
Node-RED-Desktop/
├── electron/                   # Electron main-process code
│   ├── main.js                 # Entry point — bootstraps everything
│   ├── ipc-handlers/           # ipcMain.handle() route registration
│   │   ├── project.js          # Project CRUD, worker control, Git and file selection
│   │   ├── settings.js         # App settings + WinSW service routes
│   │   └── transfer.js         # Import / export routes
│   ├── model/                  # Business logic (called by ipc-handlers)
│   │   ├── AppSettings.js      # App settings, keep-awake and "start when I sign in"
│   │   ├── ControlProject.js   # add / update / delete project logic
│   │   ├── Password_settings.js    # bcrypt hashing for adminAuth users
│   │   ├── ProjectLog.js       # Reads the end of the newest log file of a project
│   │   ├── ProjectShortcut.js  # Creates a .lnk file on the Windows desktop
│   │   ├── Project_openElectronWindow.js  # Opens editor/dashboard windows
│   │   └── ReorderProject.js   # Saves the order of the projects
│   ├── resources/              # App icons (nodered.ico, red.png)
│   └── services/
│       ├── GitFolder.js        # Opens a local Git clone as a project
│       ├── folders.js          # isPortable, isLinuxPackage and baseFolder: where the data is
│       ├── Logger.js           # App log: console and Node-RED/logs/app.log
│       ├── ProjectTransfer.js  # Import / export, and the checks of names and folders
│       ├── Settings_file.js    # Read/write Node-RED/settings.json
│       ├── versionCheck.js     # Tells the user about a new release
│       ├── childProcess/
│       │   ├── ChildProcessManagerRED.js   # Manages forked Node-RED workers
│       │   └── NodeRedServerChildProcess.js # Runs inside each forked worker
│       ├── commandLine/
│       │   └── CommandLineService.js  # CLI parameter parser & shortcut window launcher
│       ├── electron/
│       │   ├── ElectronWindow.js      # Opens editor and dashboard windows
│       │   ├── electronTray.js        # System-tray icon, menu and manager window
│       │   ├── windowMain.js          # Single-instance lock enforcement
│       │   ├── windowMain_Preload.js  # Context-bridge (preload script)
│       │   └── windowRules.js         # Permissions and navigation rules for all windows
│       ├── redundancy/
│       │   ├── redundacy.js           # Dispatcher — reads config, picks mode
│       │   ├── redundacy_primary.js   # Sends UDP heartbeats
│       │   └── redundacy_secondary.js # Listens for heartbeats, auto-failover
│       └── winSW/
│           └── WinSW.js               # Creates/starts/stops/deletes Windows service
├── src/                        # Renderer (Vue 3 SPA)
│   ├── main.js, App.vue        # Vue app bootstrap, theme
│   ├── router/index.js         # Hash-based routes: /projects, /settings, /transfer
│   ├── plugins/                # Vuetify
│   ├── layouts/DefaultLayout.vue   # Tabs; on Windows they are also the title bar
│   ├── pages/                  # Projects, Settings, Transfer (Import / Export)
│   ├── components/
│   │   ├── GlobalNotification.vue      # Toast/snackbar
│   │   ├── ProjectContextMenu.vue      # Menu of the right mouse button in the table
│   │   ├── ProjectDialog.vue           # Project dialog (tabs: Settings/Info/Log/Editor/Dashboard)
│   │   ├── ProjectDialogInfo.vue       # State, RAM, CPU and actions
│   │   ├── ProjectDialogLog.vue        # End of the log, refreshed each 1.5 s
│   │   ├── ProjectDialogPreviewPanel.vue # iframe for editor/dashboard
│   │   ├── ProjectDialogSettings.vue   # Per-project settings form
│   │   ├── ProjectShortcutDialog.vue   # Desktop shortcut form (Windows)
│   │   └── ProjectTable.vue            # Projects list with start/stop/search/drag
│   └── utils/
│       ├── notify.js           # Shows a notification
│       └── worker.js           # State colours, start/stop/restart
├── test/                       # End-to-end tests (`npm test`)
├── installer/
│   ├── Node-Red-Installer.iss  # Inno Setup script for Windows installer
│   ├── linux.json              # electron-builder config for the .deb and .rpm
│   └── icons/                  # Icons of the Linux packages
├── bin/                        # External binaries copied beside the packaged executable
│   ├── WinSW/                  # WinSW binary + generated XML config (runtime)
│   └── 7zip/                   # 7-Zip executable
├── .github/workflows/          # test.yml: the CI tier. release.yml: a draft release for a version tag
├── build/                      # electron-packager output and test data (gitignored)
├── dist/                       # Vite production build output
├── public/                     # Static assets served by Vite dev server
├── resources/                  # Project-level assets (GIF demo, button SVG)
├── index.html                  # Vite HTML entry
├── vite.config.js              # Vite config (base './', Vue plugin, Roboto font)
└── package.json                # Scripts, dependencies, Electron entry point
```

---

## 4. Architecture

### 4.1 Electron Main Process

**Entry:** [`electron/main.js`](electron/main.js)

Startup sequence:
1. A portable copy or a Linux package puts its Electron profile in `<baseFolder>/Node-RED/.profile`. Then `windowMain()` takes the single-instance lock and registers the `second-instance` handler (handles CLI parameters, window focus, and `startupProjectWindow` fallback).
2. `app.whenReady()` — Electron is ready. `windowRules()` sets the rules for all windows.
3. Dynamically imports (ESM `await import(...)`) all services: redundancy dispatcher, IPC handlers, Logger, Settings_file.
4. `Settings_file.initCheckFile()` — Creates `Node-RED/settings.json` with defaults if missing; updates absolute `userDir` / `StaticPatch` paths for all projects.
5. `redundancy()` — Decides whether to start all workers immediately or wait for heartbeat logic.
6. Registers all IPC routes via `registerProjectRoutes()` and `registerSettingsRoutes()`.
7. `electronTray()` — Creates the system-tray icon and context menu (runs after `app.ready`).

On `will-quit`: waits for `ProjectTransfer.shutdown()` and `ChildProcessManagerRED.stopAll()`, then quits. Do not use `before-quit`: the user can still cancel the quit there. Close the manager window, and the app continues in the tray.

### 4.2 Renderer Process (Vue 3 SPA)

**Entry:** [`src/main.js`](src/main.js) → [`src/App.vue`](src/App.vue)

- Uses **Vue Router with hash history** (`createWebHashHistory`), so URLs look like `file://...index.html#/projects`. This is required for Electron `loadFile` compatibility.
- All routing is declared in [`src/router/index.js`](src/router/index.js). Routes are nested under `DefaultLayout.vue`.
- Communicates with the main process exclusively through `window.api.*` (injected by the preload script). **Never** use Node.js APIs directly in renderer code.
- UI polling: `ProjectTable` calls `GET:/checkSettings` and `GET:/ctl_project_getStatus` every **1 second**, and renders only after a change. `ProjectDialog` polls the status every **1 second**, and the LOG tab polls the log every **1.5 seconds**. A hidden window does not poll.
- The EDITOR tab keeps its iframe while the dialog is open (`v-show`). If the iframe is removed, flow changes that are not deployed are lost. Each action that closes it shows a warning.

### 4.3 IPC Bridge (Preload)

**File:** [`electron/services/electron/windowMain_Preload.js`](electron/services/electron/windowMain_Preload.js)

Exposes `window.api` to the renderer with these methods:

```js
window.api.get(route)             // ipcRenderer.invoke(`GET:${route}`)
window.api.post(route, data)      // ipcRenderer.invoke(`POST:${route}`, data)
window.api.put(route, data)       // ipcRenderer.invoke(`PUT:${route}`, data)
window.api.delete(route, data)    // ipcRenderer.invoke(`DELETE:${route}`, data)
window.api.onTransferProgress(fn) // progress of an import or export
window.api.isWindows()            // true on Windows
```

`contextIsolation: true` and `nodeIntegration: false` are enforced on all windows created by `electronTray.js`.

### 4.4 Node-RED Child Processes

**Manager:** [`electron/services/childProcess/ChildProcessManagerRED.js`](electron/services/childProcess/ChildProcessManagerRED.js)  
**Worker:** [`electron/services/childProcess/NodeRedServerChildProcess.js`](electron/services/childProcess/NodeRedServerChildProcess.js)

- Each Node-RED project is launched with Node.js `fork()`, passing the full project config as a JSON string in `process.argv[2]`.
- `stdio: ['pipe', 'pipe', 'pipe', 'ipc']` — stdout and stderr are piped to a daily log file `<userDir>/logs/YYYYMMDD_log_nodered.txt`. The app keeps 14 days.
- The worker sends JSON messages back to the manager via `process.send()`:
  - `{ cmd: 'started' }` — Node-RED runs and listens.
  - `{ cmd: 'metrics', rssBytes, cpuPercent }` — sent every **1 second**.
  - `{ cmd: 'failed', message }` — Node-RED cannot continue, for example because the port is in use.
- The manager has one record for each project ID, and changes to one project run one at a time. State: `stopped`, `starting`, `running`, `stopping`, `failed`.
- **Stop:** the manager sends `{ cmd: 'stop' }`. The worker stops Node-RED, which saves the context, and exits. The manager ends the process after 10 seconds. `nodeCloseTimeout` is 7 seconds, so Node-RED has time to save the context. If the app crashes, the worker sees that the connection closed and stops itself.
- With `autoRestart`, the manager starts a failed worker again, up to 5 times, with a longer delay each time.
- Each worker gets `NODE_USE_SYSTEM_CA=1`, so it also trusts the CA certificates of the operating system.
- If `settings.app.startupProjectWindow.enabled` is true, the manager opens a `BrowserWindow` to the configured URL on first startup.

---

## 5. IPC API Reference

All channels are registered in [`electron/ipc-handlers/project.js`](electron/ipc-handlers/project.js) and [`electron/ipc-handlers/settings.js`](electron/ipc-handlers/settings.js).

### Project Routes

| Channel | Method | Handler | Description |
|---|---|---|---|
| `POST:/quit` | `ipcMain.handle` | `app.quit()` | Quits the app. The Quit button of the Projects window (not on Windows) uses it |
| `GET:/checkSettings` | `ipcMain.handle` | `Settings_file.getFile()` | Returns the full `settings.json` object |
| `GET:/ctl_project_getStatus` | `ipcMain.handle` | `ChildProcessManagerRED.getStatus()` | Returns array of `{id, name, pid, rssBytes, cpuPercent, state, lastError}`. A stopped project is not in the list |
| `POST:/ctl_project_addProject` | `ipcMain.handle` | `ControlProject.add(data)` | Creates a new project; starts worker if `autoStart` is true |
| `PUT:/ctl_project_updateProject` | `ipcMain.handle` | `ControlProject.update(data)` | Updates project settings in `settings.json` |
| `DELETE:/ctl_project_deleteProject` | `ipcMain.handle` | `ControlProject.delete(data)` | Stops worker, removes project from config, deletes `userDir` |
| `POST:/ctl_project_startWoker` | `ipcMain.handle` | `ChildProcessManagerRED.starWorker(id)` | Starts a worker. Returns `{status, message}` when Node-RED runs or fails |
| `POST:/ctl_project_stopWoker` | `ipcMain.handle` | `ChildProcessManagerRED.stopWorker(id)` | Stops a worker |
| `POST:/ctl_project_restartWoker` | `ipcMain.handle` | `ChildProcessManagerRED.restartWorker(id)` | Stops and starts a worker |
| `PUT:/ctl_project_reorderProjects` | `ipcMain.handle` | `ReorderProject.reorder(orderedIds)` | Saves the order of the projects |
| `POST:/ctl_project_log_tail` | `ipcMain.handle` | `ProjectLog.getTail({id, lines})` | Returns the last N lines of the newest log file |
| `POST:/ctl_project_select_path` | `ipcMain.handle` | — | Shows a file or folder dialog (`{title, folder, filters}`). Returns the path |
| `POST:/ctl_project_createShortcut` | `ipcMain.handle` | `ProjectShortcut.createDesktopShortcut()` | Creates a desktop shortcut (Windows only) |
| `POST:/ctl_project_windows_openEditor` | `ipcMain.handle` | `Project_openElectronWindow.setActionOpen(action, id, fullscreen)` | Opens editor/dashboard in Electron window or browser |
| `GET:/git` | `ipcMain.handle` | `gitInstalled()` | Returns `true` if Git is installed |
| `POST:/git/inspect` | `ipcMain.handle` | `inspectGitFolder(folder, flowFile)` | Reads what the form needs to open a Git folder. It changes nothing |

#### `open_editor` actions for `POST:/ctl_project_windows_openEditor`

| `action` value | Behavior |
|---|---|
| `open_editor` | Opens `UrlAdmin` in a new `BrowserWindow` |
| `open_editor_web` | Opens `UrlAdmin` in the system's default browser |
| `open_dashboard` | Opens `UrlDashboard` in a new `BrowserWindow` |
| `open_dashboard_web` | Opens `UrlDashboard` in the system's default browser |
| `open_folder` | Opens `settings.userDir` in the OS file explorer |

### Settings Routes

| Channel | Method | Handler | Description |
|---|---|---|---|
| `POST:/ctl_serverConfig_settings_save` | `ipcMain.handle` | `AppSettings.set_RedudancySettings()` + `AppSettings.set_startupProjectWindow()` | Saves redundancy config and startup window settings |
| `POST:/ctl_serverConfig_service` | `ipcMain.handle` | `WinSW.createService()` | Creates and installs the Windows service |
| `DELETE:/ctl_serverConfig_service` | `ipcMain.handle` | `WinSW.DeleteService()` | Deletes the Windows service via `SC DELETE` |

### Push Events (Main → Renderer)

| Event | Payload | Trigger |
|---|---|---|
| `transfer:progress` | `{ operation, percent, stage }` | Progress of an import or export |

---

## 6. Configuration File (`settings.json`)

**Path at runtime:** `<baseFolder>/Node-RED/settings.json`. `baseFolder` (`electron/services/folders.js`) is the folder of the executable. In a Linux package it is `$XDG_DATA_HOME/Node-RED-Desktop`, or `~/.local/share/Node-RED-Desktop` if the variable is empty or not a full path. A Linux package has the marker file `resources/linux-package`.

This file is created automatically on first launch with sensible defaults by `Settings_file.#Creat_file()`.

### Schema

```jsonc
{
  "app": {
    "name": "Node-RED Desktop2",
    "version": "<package.json version>", // Synchronized from app.getVersion() at startup
    "startupProjectWindow": {
      "enabled": true,        // Auto-open a browser window on startup
      "fullscreen": false,
      "id": "<project-uuid>", // Which project to open
      "url": "http://localhost:1880/red/admin/"
    },
    "description": "",
    "theme": "dark",          // "dark" | "light" | "system"
    "keepAwake": false,       // No automatic sleep while the app runs. Sleep by the user or a closed lid still operates
    "openAtLogin": false,     // Windows, portable copy only
    "checkVersions": true,    // Look for a new release at the start (not for a copy from the Windows installer)
    "service": {
      "name": "Node-RED-Desktop",
      "description": "Node-RED-Desktop",
      "onFailureAction": "restart",
      "onFailureDelay": "5 sec",
      "startMode": "Automatic",
      "logMode": "roll",      // "roll" | "roll-by-size" | "none" | "append" | "reset"
      "logSizeThreshold": 10240, // KB (used when logMode is "roll-by-size", default 10240 = 10MB)
      "logKeepFiles": 5       // number of rolled files to keep
    }
  },
  "redundancy": {
    "enabled": false,
    "type": "primary",        // "primary" | "secondary"
    "ip": "127.0.0.1",        // primary→secondary IP; secondary→primary IP
    "port": 41235,            // UDP port for heartbeats
    "timeout_ms_primary": 250,    // How often primary sends heartbeats (ms)
    "timeout_ms_secondary": 500   // How long secondary waits before failover (ms)
  },
  "projects": [
    {
      "name": "Main",
      "id": "<uuid>",
      "description": "",
      "uiPort": 1880,
      "autoStart": true,
      "autoRestart": true,
      "gitFolder": "<path>",  // Only for a project that uses a Git clone of the user
      "UrlAdmin": "http://localhost:1880/red/admin/",
      "UrlDashboard": "http://localhost:1880/Dashboard/",
      "adminAuth": false,     // true = credentials required
      "settings": {           // Passed directly to Node-RED's init()
        "flowFile": "flows.json",
        "httpAdminRoot": "/red/admin",
        "httpNodeRoot": "/",
        "uiPort": 1880,
        "uiHost": "127.0.0.1",  // "0.0.0.0" = "Allow network access". Missing (old project) = all networks
        "fileWorkingDirectory": "Node-RED/Main",  // Start folder for relative file names in flows
        "ui": { "path": "/" },
        "editorTheme": {
          "page": { "title": "Node-RED-Desktop Main" },
          "projects": { "enabled": false },
          "tours": true
        },
        "userDir": "<abs-path-to-project-data-dir>",  // Set at runtime
        "StaticPatch": "<abs-path-to-static-folder>",  // Set at runtime
        "StaticFolder": "static",                       // Relative folder name
        "functionGlobalContext": {},
        "adminAuth": null,    // null or { type, users: [{username, password (bcrypt), permissions}] }
        "https": {
          "enabled": false,
          "key": "",   // Absolute, or relative to baseFolder
          "cert": ""   // Absolute, or relative to baseFolder
        },
        "telemetry": { "enabled": false, "updateNotification": false },
        "contextStorage": {
          "default": "memoryOnly",
          "memoryOnly": { "module": "memory" },
          "file": { "module": "localfilesystem" }
        }
      }
    }
  ]
}
```

**Important:** `userDir` and `StaticPatch` are **always rewritten** from their relative names on every startup by `Settings_file.writePatchProject()`. Other paths in the app folder (static folder, certificates, `fileWorkingDirectory`) are saved relative to it, so the user can move the folder.

**Files:** a save writes a temporary file and then renames it. `settings.json.bak` is the last good save. If `settings.json` is damaged, the app uses the copy and keeps the damaged file as `settings.json.damaged`.

---

## 7. Key Services & Models

### `Settings_file` (`electron/services/Settings_file.js`)
Singleton. Handles all reads and writes to `settings.json`.

| Method | Description |
|---|---|
| `initCheckFile()` | Creates file if missing; rewrites absolute paths |
| `getFile()` | Async — returns a fresh copy of the settings |
| `update(fn)` | Async — **use this for each change.** Changes run one at a time on a fresh copy, and a failed save throws. Do not call it inside `fn` |
| `WriteFile(payload)` | Async — used by `update()`. Do not call it from other files |
| `trustsCertificate(url, certificate)` | `true` for this PC, or for exactly the certificate of a project |
| `Createfolder(path)` | Async — `mkdir -p` |
| `deleteFolder(path)` | Async — `rm -rf` |
| `checkFile(path)` | Async — returns `true` if path exists |

### `ChildProcessManagerRED` (`electron/services/childProcess/ChildProcessManagerRED.js`)
Singleton. Manages all forked Node-RED workers.

| Method | Description |
|---|---|
| `startAll()` | Starts workers for all projects with `autoStart: true` |
| `stopAll()` | Stops all workers |
| `starWorker(id)` | Starts a single worker (no-op if already running) |
| `restartWorker(id)` | Stops and starts a single worker |
| `stopWorker(id)` | Stops a single worker |
| `getStatus()` | Returns runtime metrics for all running workers |

### `ControlProject` (`electron/model/ControlProject.js`)
Singleton. Business logic for project CRUD.

- `add(payload)` — Checks the name, folder and port, hashes passwords (if `adminAuth`), writes to `settings.json`, optionally starts worker. An error can name the form `field`.
- The form sends its own fields only. `applyForm()` keeps all other settings of the project, for example settings added by hand.
- `update(payload)` — Updates project by `id`, re-hashes passwords if needed.
- `delete(payload)` — Stops worker, removes from config, then deletes `userDir`. It keeps a folder that a different project uses, and it never deletes the Git folder of the user.

### `GitFolder` (`electron/services/GitFolder.js`)
Opens a local Git clone as a project: `<userDir>/projects/<name>` is a link (Windows: a junction) to the clone, and the Node-RED Projects feature uses it. The app changes only `package.json` in the clone.

### `Logger` (`electron/services/Logger.js`)
Singleton. Writes to the console and to `Node-RED/logs/app.log`. At 5 MB, the old file becomes `app.log.old`. The tray menu opens the folder.

### `Password_settings` (`electron/model/Password_settings.js`)
Singleton. Uses `bcryptjs` with 10 salt rounds. Preserves already-hashed passwords (detected by `$2a$`/`$2b$`/`$2y$` prefix) so updates don't double-hash.

### `ProjectLog` (`electron/model/ProjectLog.js`)
Singleton. Reads the last N lines (the UI uses 150, at most 64 KB) of the newest `YYYYMMDD_log_nodered.txt` in `<userDir>/logs/`.

### `WinSW` (`electron/services/winSW/WinSW.js`)
Singleton. Generates `bin/WinSW/WinSW.xml` and invokes `WinSW.exe install` / `net start` / `net stop` / `SC DELETE` to manage the Windows service.

### `ElectronWindow` (`electron/services/electron/ElectronWindow.js`)
Singleton. Opens `BrowserWindow` instances by URL. It shows the window again if the address is already open, and refuses addresses that are not http or https.

### `CommandLineService` (`electron/services/commandLine/CommandLineService.js`)
Singleton. Parses executable CLI parameters (`--project`, `--mode`, `--fullscreen`, `--start`, `--stop`), checks background server connectivity, controls background worker execution, and launches project windows for desktop shortcuts.

---

## 8. Redundancy System

The redundancy system allows two separate machines (or processes) to provide high-availability Node-RED.

**Files:** `electron/services/redundancy/`

### How It Works

1. `redundacy.js` reads `settings.json` on startup:
   - If `redundancy.enabled === false` → start all workers immediately.
   - If `type === "primary"` → run `redundacy_primary.js`.
   - If `type === "secondary"` → run `redundacy_secondary.js`.

2. **Primary** (`redundacy_primary.js`):
   - Starts all workers immediately.
   - Sends a UDP `"HEARTBEAT"` packet to the secondary's `ip:port` every `timeout_ms_primary` ms (default 250 ms).

3. **Secondary** (`redundacy_secondary.js`):
   - Binds a UDP server on the configured `port`.
   - Checks heartbeat freshness every 100 ms.
   - If the last heartbeat is older than `timeout_ms_secondary` ms (default 500 ms) → calls `ChildProcessManagerRED.startAll()`.
   - When heartbeats resume → calls `ChildProcessManagerRED.stopAll()`.

> **Configuration:** Set `redundancy.ip` to the **other** machine's IP. Primary points at secondary; secondary points at primary.

---

## 9. Windows Service Integration (WinSW)

The `bin/WinSW/` directory ships with `WinSW.exe` (WinSW v2.12.0). The `WinSW.js` service:
1. Writes a `WinSW.xml` config pointing to the app's `.exe` with configured `startMode`, `onFailureAction`, and log rotation settings.
2. Supports WinSW v2.12.0 log modes:
   - `roll` (default): Rolls logs on startup.
   - `roll-by-size`: Rolls logs when size exceeds `logSizeThreshold` (default: 10240 KB = 10 MB) and keeps `logKeepFiles` (default: 5).
   - `none`: Disables service stdout/stderr logging.
   - `append`: Appends to existing log files.
   - `reset`: Truncates/resets logs on startup.
3. Runs `WinSW.exe install` → registers the service.
4. The service runs the full Electron app on system boot (headless, tray-only).

**Requires admin privileges** to install/delete the service.

---

## 10. Development Workflow

### Prerequisites

- Node.js 24 (do **not** use a global Node-RED)
- `npm install` to install all dependencies

### Running in Dev Mode

```bash
npm run dev
```

This runs `cross-env NODE_ENV=dev concurrently "vite" "wait-on http://localhost:5173 && electron ."`.

- Vite starts a dev server on `http://localhost:5173`.
- Electron loads the renderer from that URL instead of the `dist/` folder.
- Dev tools open automatically for `ElectronWindow.BrowserWindowURL` calls when `NODE_ENV=dev`.
- The system tray navigates using `http://localhost:5173/#/projects` and `http://localhost:5173/#/settings` in dev mode.

### Tests

```bash
npm run test:ci           # CI tier: the essential tests, less than 1 minute
npm test                  # local tier: all tests, approximately 3 minutes. Run it before each commit of app code
E2E_PACKAGED=1 npm test   # tests build/NodeRedDesktop-linux-x64
npm run coverage          # all tests, then the lines that did not run
```

A test is in the CI tier if its name starts with `CI: `. Keep this tier short: start, save, security and data loss. GitHub runs it for each pull request, each push to `main` and each release (`.github/workflows/test.yml`).

The tests run on Linux. They start the real app on a virtual display and use a real mouse and keyboard (`test/app.js`). They need `xvfb`, `xdotool`, `imagemagick`, `dbus-daemon`, Git and Python with `gi`. After each installation of Electron, `node_modules/electron/dist/chrome-sandbox` must belong to root with mode 4755. Do not add unit tests or mocks. Do not use `--no-sandbox`.

### Running in Production Mode (without packaging)

```bash
npm run prod
```

Same as dev but without `NODE_ENV=dev`, so dev tools are not opened.

### Vite Build Only

```bash
npm run build
```

Outputs to `dist/`. The Electron main process serves `dist/index.html` in production.

---

## 11. Build & Packaging

> **Default Build Command:** Always use `npm run build64` as the default build command to build the frontend and package the application for validation.

### Windows 64-bit (Default Build)

```bash
npm run build64
```

This:
1. Runs `vite build`.
2. Runs `electron-packager` → outputs to `build/NodeRedDesktop-win32-x64/`.
3. Copies `bin/` into the package directory, outside the ASAR archive.

The packaged app excludes `src/`, and the `vue`, `vite`, `vue-router` packages from `node_modules` (they are bundled by Vite into `dist/`).

### Linux x64

```bash
npm run build64linux
```

Same as above but targets `linux`.

### Linux packages

```bash
npm run package:linux
```

This runs `build64linux`, then makes three files in `build/`: `Node-RED-Desktop-<version>-linux-amd64.deb`, `-linux-x86_64.rpm` and `-linux-x64.tar.gz`. It needs `rpmbuild` (Ubuntu package `rpm`) and bash. The `.tar.gz` is the portable copy. `electron-builder` makes the packages (`installer/linux.json`, `--prepackaged`, `--publish never`). They install to `/opt/Node-RED-Desktop`. The `.deb` installs an AppArmor profile, which Ubuntu 24.04 and later need for the sandbox. Do not use `--no-sandbox`. The script adds the marker file `resources/linux-package` after it makes the `.tar.gz`, so that only the packages have it.

### Both Builds

`npm run trim` (part of each build) removes the Chromium languages other than `en-US`.

### Release

Push a version tag, for example `v2.10.0`. `.github/workflows/release.yml` then builds a draft release with the Windows installer, the portable ZIP and the three Linux files (job `linux`). The tag must agree with `version` in `package.json`.

### Windows Installer

An Inno Setup script is provided at [`installer/Node-Red-Installer.iss`](installer/Node-Red-Installer.iss). Run it with Inno Setup Compiler after building the Windows package.

---

## 12. Coding Conventions

### Module System

- **All new files must use ES Modules** (`import`/`export`). Do not introduce `require()`.

### Singletons

Services and models export a **singleton** (`export default new ClassName()`). Do not instantiate them elsewhere.

### Error Handling

- Main-process async functions should `try/catch` and return `{ status: false, message: "..." }` objects to the renderer on failure.
- Use `Logger.error()` for all caught errors in the main process.
- Show the user each failure of an action that they started.
- The renderer uses `notify.error()` / `notify.success()` (from `src/utils/notify.js`) to display toast notifications.

### IPC Route Naming

Routes follow a REST-like convention:
- `GET:/<resource>` for reads
- `POST:/<resource>` for creates/actions
- `PUT:/<resource>` for updates
- `DELETE:/<resource>` for deletes

Always prefix with the HTTP verb followed by `:`.

### Vue Components

- Use `<script setup>` Composition API.
- Use `reactive()` for form state, `ref()` for simple values.
- Avoid direct DOM manipulation; use Vuetify components.
- Polling intervals must be cleared in `onUnmounted()`.
- **Button Layout** — Buttons that have both an icon and text must always place the icon at the beginning (left) followed by the text. Use the `prepend-icon` prop (e.g., `<v-btn prepend-icon="mdi-play">start</v-btn>`) or place `<v-icon start>` inside the button slot before the text. Standardize standard action buttons (e.g. across Info, Editor, Dashboard, Projects list, and Settings) to a fixed width of `160px` using the `.action-btn` class with `justify-content: start !important;` so that they remain consistently sized and left-aligned.

### Paths

- **Never hard-code absolute paths.** For data, use `baseFolder` from `electron/services/folders.js`. For the app files (for example `bin/`), use `path.dirname(app.getPath('exe'))`. The app folder of a Linux package is read-only: never write there.
- Static paths are resolved at runtime and written back to `settings.json` by `Settings_file.writePatchProject()`.

---

## 13. Important Constraints & Gotchas

1. **Single-instance lock** — `windowMain.js` calls `app.requestSingleInstanceLock({ argv: process.argv })`. If the app is already running, the second instance exits immediately with `app.exit(0)`. In the primary instance, `second-instance` receives the forwarded arguments and handles them: if `--project` CLI parameters are present, it opens the requested project window; if launched without parameters, it focuses existing windows or opens `settings.app.startupProjectWindow` if no user window is open. Without a startup window, it opens the manager window. On Linux, a start without `--project` always opens the Projects window (section 14, rule 4). Do not bypass this.

2. **ESM dynamic imports in main process** — Services are loaded with `await import()` inside the `start()` function in `main.js` to avoid issues with Electron ESM top-level await. Follow this pattern for new services.

3. **`__dirname` unavailable in ESM** — Use the `fileURLToPath(import.meta.url)` pattern:
   ```js
   import { fileURLToPath } from 'url';
   import path from 'path';
   const __filename = fileURLToPath(import.meta.url);
   const __dirname = path.dirname(__filename);
   ```

4. **Vite base path** — `vite.config.js` sets `base: './'` so all asset paths are relative, which is required for `file://` loading in production Electron.

5. **Hash router** — The renderer **must** use `createWebHashHistory`. Do not switch to `createWebHistory` (it will break `loadFile`).

6. **Password hashing** — Passwords are bcrypt-hashed in the main process (`Password_settings.js`), not in the renderer. Passwords are stored hashed in `settings.json` and are preserved as-is on update (detected by the `$2a$`/`$2b$`/`$2y$` bcrypt prefix).

7. **Port conflicts** — If the port is in use, the worker reports `failed`, and the UI shows the reason in `lastError`. A save refuses a port that a different project has.

8. **Log file rotation** — Log files are named `YYYYMMDD_log_nodered.txt` and appended to (not overwritten). At midnight, the app starts a new file. It deletes files that are older than 14 days.

9. **`settings.json` mutations** — Always use `Settings_file.update(fn)`. A `getFile()` and a later write can lose a different change.

10. **WinSW requires admin** — Service install/delete will fail without elevated privileges. The app does not self-elevate; the user must run it as administrator or use a UAC-prompted shortcut when managing the service.

11. **Node-RED bundled in `node_modules`** — The packaged `node_modules/node-red` is what ships inside the `.asar`. The child process requires the Node.js binary bundled with Electron. `app.getPath('exe')` points to the Electron-wrapped Node.js binary.

12. **Names and folders** — Use `allowedName()` and `ownFolder()` from `ProjectTransfer.js` before you create or delete a project folder. The static folder must not contain the `Node-RED` folder or be in it, because all users can read static files without a login.

13. **Network access** — A new project listens only on `127.0.0.1`. Do not change this default: a Node-RED editor without a login can run commands on the PC.

14. **Default build command** — Always use `npm run build64` as the default command to build and package the project for testing and validation.

---

## 14. Command-Line Parameters & Desktop Shortcuts

The application supports command-line parameters passed to the Electron executable (`NodeRedDesktop.exe` or `electron .`). This feature is primarily designed to create desktop shortcuts that open a dedicated editor or dashboard window for a specific Node-RED project while the runtime is already running in the background (as a Windows service via WinSW or in the system tray).

### Supported Parameters

| Parameter | Type / Values | Default | Description |
|---|---|---|---|
| `--project <val>` | `string` (name or ID) | `null` | The project identifier in `settings.json`: the ID, the exact name, or the name with different upper and lower case. If there is no such project, the app shows an error and does nothing else. The shortcuts of the app use the ID, because it stays the same after a new name. |
| `--mode <val>` | `"dashboard"` \| `"editor"` (or `"admin"`) | `null` | Determines which URL to open: `"dashboard"` opens `UrlDashboard`, `"editor"` (or `"admin"`) opens `UrlAdmin`. If omitted and `--start` is passed, the project worker is started in background **without opening any window**. |
| `--fullscreen [val]` | `boolean` (`true` \| `false` \| `1` \| `0`) | `false` | When `true`, opens the BrowserWindow in fullscreen mode. When `false` (default), opens the window maximized. Specifying `--fullscreen` without a value defaults to `true`. |
| `--start [val]` | `boolean` (`true` \| `false` \| `1` \| `0`) | `false` | **Worker startup rule**: Initiates the project worker. If passed with `--mode`, starts the worker (if stopped) and opens the window — or if already running, simply opens the window. If passed **without** `--mode`, starts the worker in background without opening any window. If omitted or `false` when the project is stopped, displays `"project not start"` and does not start the worker. |
| `--stop [val]` | `boolean` (`true` \| `false` \| `1` \| `0`) | `false` | **Worker stop rule**: Halts the specified project worker (`ChildProcessManagerRED.stopWorker`) in the background and does **not** open any window. |

### Syntax Variations Supported

All parameters support standard CLI formats:
- Space-separated: `--project "Main" --mode dashboard --fullscreen true --start`
- Start worker only (no window): `--project "Main" --start`
- Stop worker only (no window): `--project "Main" --stop`
- Equals sign: `--project=Main --mode=dashboard --fullscreen=true --start=true`
- Single dash: `-project Main -mode dashboard -fullscreen true -start`
- Flag style for booleans: `--fullscreen --start --stop` (evaluates to `true`)
- Values with surrounding quotes are automatically stripped: `--project "\"Main\""` -> `"Main"`

### Business Rules & Architecture Flow

1. **Background Service Detection & Windowless Control:**
   - **Stop Action (`--stop`):** If `--stop` (or `--stop true`) is passed, `CommandLineService` stops the project worker via `ChildProcessManagerRED.stopWorker(project.id)`, logs the action, and opens no window. The app continues in the tray.
   - **Start Only Action (`--project ... --start` without `--mode`):** If `--start` is passed without `--mode`, `CommandLineService` initiates the project worker (if not already running) and opens no window. The app continues in the tray.
   - **Start with Window (`--project ... --mode <dashboard|editor> [--start]`):**
     - Checks if the project's port/URL is already responding.
     - If Node-RED is already responding: simply opens the `BrowserWindow` directly without restarting or duplicating workers (even if `--start` is passed).
     - If Node-RED is **not** responding:
       - If `--start` was passed: starts the worker via `ChildProcessManagerRED.starWorker(...)` and opens the window.
       - If `--start` was omitted or `false`: displays `"project not start"` (a dialog and the app log) and aborts without opening a blank window.

2. **Single-Instance Lock Behavior (`windowMain.js`):**
   - When the user launches a shortcut while the application is already running in the tray/desktop:
     - The second instance forwards `process.argv` via `app.requestSingleInstanceLock({ argv: process.argv })`.
     - The second instance immediately exits cleanly via `app.exit(0)`.
     - The primary running instance catches the `second-instance` event, parses the forwarded `argv`, and opens the requested project window.
     - The window is brought to the front with `restore()`, `focus()`, and `moveTop()`.

3. **Initial Startup Behavior (`main.js`):**
   - If the application is launched from cold start with `--project`:
     - System tray (`electronTray()`) and background redundancy (`redudancy()`) are initialized as normal.
     - `ChildProcessManagerRED.disableStartupWindow()` is called to prevent duplicate windows from popping up alongside the requested shortcut project window.
     - `CommandLineService.handleArgs(process.argv)` is executed to open the target project window.

4. **Executable Click Without Parameters (Second-Instance Rule):**
   - **On Linux:** always opens the Projects window, and the rules below do not apply. Some desktops (GNOME on Fedora and Debian) show no tray icon, so the Projects window has a Quit button (IPC route `POST:/quit`). The menu entry of the packages also has a "Projects" action. It uses `--show-projects`, which opens only the Projects window, also if the app did not run.
   - When the user launches `NodeRedDesktop.exe` without any CLI parameters while an instance is already running:
     - **If any user window is already open:** Restores, shows, focuses, and brings the open window(s) to the front (`win.restore()`, `win.show()`, `win.focus()`, `win.moveTop()`).
     - **If no user window is open (app running purely in background / tray):** Reads the current `settings.json` and opens the window configured in `settings.app.startupProjectWindow` (`url`, `fullscreen`), ensuring the worker for `startupProjectWindow.id` is started if needed.

## 15. Project and Settings Transfer

The **Import / Export** tab uses `electron/services/ProjectTransfer.js` through routes in `electron/ipc-handlers/transfer.js`. The service uses Windows `bin/7zip/7za.exe`. An export does not include the Git folder of a project, and an import does not make its link again. The `.nrd` file is a ZIP containing `settings.json` and selected project directories under `projects/<project-id>/`. Project files can contain credentials and other sensitive data.

Export selects projects and the redundancy, service, and startupProjectWindow sections independently. The service stages the chosen project directories and archives only selected settings. Import validates and extracts the archive into temporary staging, then compares projects by ID or case-insensitive name and each available settings section against current settings. The review shows current and incoming values and allows individual selections, initially unchecked.

Export follows project symbolic links and Windows junctions, copying their targets into the archive as ordinary files and directories, including targets outside the project. Links are not recreated on import. Circular directory links are skipped and shown to the user after export.

On confirmation, the service checks that the archive and current settings have not changed since review. Existing running projects must be stopped before replacement. The service stages replacements and retains temporary backups until settings are saved; failures attempt to restore the old folders. Imported paths are recalculated for the local installation. Redundancy changes require an application restart; service configuration requires reinstallation of the Windows service. Imported projects remain stopped until started separately. The bundled 7-Zip is Windows-only.

Transfer progress is sent to the initiating renderer through the `transfer:progress` IPC event. The displayed percentage combines transfer stages; 7-Zip provides compression and extraction progress. On normal application shutdown, active transfers are canceled, 7-Zip is stopped, and the application waits for cleanup or import rollback before exiting. A forced process termination or power loss cannot perform this cleanup.
