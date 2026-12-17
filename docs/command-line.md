# Command line and shortcuts

The options open, start or stop one project. The desktop shortcuts of the app (Windows) use them.

```
NodeRedDesktop --project Main --mode editor --start
```

## Options

| Option | Effect |
|---|---|
| `--project <name or ID>` | Selects the project. Necessary for all options below. The case of the name is not important |
| `--mode editor` | Opens the editor. `admin` has the same effect |
| `--mode dashboard` | Opens the dashboard |
| `--start` | Starts the project if it does not run. Without `--mode`, no window opens |
| `--stop` | Stops the project. No window opens |
| `--fullscreen` | Opens the window in full screen |
| `--show-projects` | Opens only the Projects window. The menu entry of the Linux packages uses it. It needs no `--project`. On Windows, it has no effect if the app already runs |

- If `--project` is the only option, the app opens the dashboard. Without a dashboard address, it opens the editor.
- If the project does not run, add `--start`. Without it, the app shows "project not start" and opens no window.
- If no project has this name or ID, the app shows an error and does nothing more. It never selects a different project.
- The options `--project`, `--mode`, `--start`, `--stop` and `--fullscreen` also accept one dash and `=`, for example `-project=Main`. The last three accept `true`, `false`, `1` and `0`.

Use the ID in a shortcut, because the name can change.

## If the app already runs

The second process sends its arguments to the first one and stops (`electron/services/electron/windowMain.js`). The first process then does this:

1. With `--project`, it does what the options tell it.
2. Without `--project` on Linux, it opens the Projects window. Some desktops show no tray icon. A second start is then the only way to the projects.
3. Without `--project` on Windows, it shows the open windows. If there are none, it opens the startup window. Without a startup window, it opens the Projects window.

## If the app does not run

The app starts as usual: tray icon, redundancy and all projects with `autoStart`. With `--project` or `--show-projects`, the startup window does not open.

The code is in `electron/services/commandLine/CommandLineService.js`.
