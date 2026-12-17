# Settings file and data folders

Contents: [Where the data is](#where-the-data-is) · [Changes](#changes) · [Saves and recovery](#saves-and-recovery) · [Paths](#paths) · [Fields](#fields)

## Where the data is

All data is in `<baseFolder>/Node-RED`. `electron/services/folders.js` selects `baseFolder`:

| Copy | `baseFolder` | How the app knows |
|---|---|---|
| Portable (`.zip`, `.tar.gz`) | Folder of the executable | The other two do not apply |
| Linux package (`.deb`, `.rpm`) | `$XDG_DATA_HOME/Node-RED-Desktop`, normally `~/.local/share/Node-RED-Desktop` | The file `resources/linux-package` exists |
| Windows installer | Folder of the executable | The file `unins000.exe` exists |

The folder contains `settings.json`, one folder for each project, `logs` and `.profile` (the Electron profile). Only a copy from the Windows installer keeps its profile in the normal Electron folder.

## Changes

Use `Settings_file.update(fn)`:

```js
await Settings_file.update(settings => { settings.app.theme = 'light'; });
```

- Changes run one at a time, each on a fresh copy.
- A failed save throws. Tell the user.
- Do not call `update()` in `fn`: it would wait for itself.
- `getFile()` gives a copy to read. A change of this copy has no effect.

## Saves and recovery

A save writes a temporary file, and then renames it. `settings.json.bak` is the last good save. If `settings.json` is damaged, the app uses the backup. It keeps the damaged file as `settings.json.damaged`.

## Paths

- At each start, the app writes `userDir` and `StaticPatch` again. Do not rely on a change of them.
- If these paths are in `baseFolder`, the app saves them relative to it: static folder, certificates and `fileWorkingDirectory`. The user can then move the folder.

## Fields

`Settings_file.js` (`#Creat_file`) has the full default file. This list has only the fields with a meaning that is not clear from the name.

**`app`**

| Field | Meaning |
|---|---|
| `theme` | `dark`, `light` or `system` |
| `keepAwake` | The PC does not go to sleep automatically. Sleep by the user still operates |
| `openAtLogin` | Only for a portable copy on Windows |
| `checkVersions` | Look for a new release at each start. A copy from the Windows installer never looks |
| `skipVersion` | The user does not want a message about this version |
| `startupProjectWindow` | The window that opens at the start |

**`projects[]`**

| Field | Meaning |
|---|---|
| `id` | Never changes. Shortcuts use it |
| `gitFolder` | Only for a project that uses a Git clone |
| `adminAuth` | `true` if a login is necessary. `settings.adminAuth` has the users with their hashed passwords |
| `settings` | Goes to Node-RED. Settings that the user adds by hand stay after a save |
| `settings.uiHost` | `127.0.0.1`: only this PC. `0.0.0.0`: "Allow network access". Missing (old project): all networks |
| `settings.fileWorkingDirectory` | Start folder for relative file names in flows |
| `settings.https.key`, `.cert` | Absolute, or relative to `baseFolder` |
