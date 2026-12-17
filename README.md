# Node-RED-Desktop

A cross-platform desktop application that bundles Node-RED and Node.js in a single Electron shell. No separate installation of Node.js or Node-RED is required.

## Features

- **Multiple Instances**: Run multiple isolated Node-RED servers on different ports via Node.js child processes.
- **Automatic Crash Recovery**: Automatically restarts failed or crashed instances with back-off delay (configurable via `autoRestart` option).
- **Embedded & External Browsing**: Open Node-RED editor and dashboard in custom Electron windows or the system's default browser.
- **Windows Service Wrapper**: Install and run the application as a Windows service at system boot using the bundled WinSW.
- **Desktop Shortcuts & CLI Launch**: Generate Windows desktop shortcuts per project from the UI or launch via CLI parameters (`--project`, `--mode`, `--fullscreen`, `--start`, `--stop`).
- **High-Availability Redundancy**: Primary/Secondary redundancy mode using UDP heartbeat synchronization for automatic failover.
- **Per-Instance Logging**: One log file for each day and each instance. The app keeps 14 days.
- **Secure Admin Authentication**: Protect instances using custom bcrypt-hashed credentials stored in configuration.
- **HTTPS Support**: Secure local instances using TLS certificate and key files.
- **Git**: Use the flows in a local Git clone. Deploy saves into your clone.
- **Company certificates**: Node-RED trusts the CA certificates of the operating system.
- **Portable**: Copy the app folder and run it. It needs no admin rights. On Linux, use the `.tar.gz`.
- **Cross-Platform Support**: Compatible with Windows 10/11 x64 and Linux x64 (Ubuntu, Debian, Mint, Fedora and others).

![node-red-desktop](/resources/node-red-desktop-demonstration.gif) 

## Use

### Portable copy

1. Unzip the app into a folder where you can write, for example your Documents folder. Do not use `Program Files`.
2. Start `NodeRedDesktop.exe`. The icon is in the system tray.

All data of the app is in the `Node-RED` folder beside the app. You can move the full app folder to a different place. The flows of a project that uses **Open Git folder** are not there: they stay in your clone.

**To upgrade:**

1. Select **Quit** in the tray menu.
2. Make a copy of the full app folder. This is your backup.
3. Unzip the new version into a new, temporary folder. Copy the files in its folder `NodeRedDesktop-win32-x64` into your app folder, and replace the old files. Your data stays, because the ZIP does not contain it.
4. Start the app and check your flows.
5. If there is a problem, quit the app and use the backup. Do not run the two copies at the same time.

### Linux

Download the file for your system from the release page:

| System | File |
|---|---|
| Ubuntu, Debian, Mint | `Node-RED-Desktop-<version>-linux-amd64.deb` |
| Fedora | `Node-RED-Desktop-<version>-linux-x86_64.rpm` |
| Arch and others | `Node-RED-Desktop-<version>-linux-x64.tar.gz` (portable) |

**On Ubuntu 24.04 and later, use the `.deb`.** A portable file does not start there, because the sandbox needs the AppArmor profile that the `.deb` installs.

**Install:** `sudo apt install ./Node-RED-Desktop-<version>-linux-amd64.deb` or `sudo dnf install ./Node-RED-Desktop-<version>-linux-x86_64.rpm`. The app is in `/opt/Node-RED-Desktop`. Start it from the menu of your desktop.

**Portable file:** unpack the `.tar.gz` into a folder where you can write, then start `NodeRedDesktop`. All data stays in the `Node-RED` folder beside the app, as in the Windows portable copy.

**Data:** the packages keep all data in `~/.local/share/Node-RED-Desktop` (or `$XDG_DATA_HOME/Node-RED-Desktop`). It contains the `Node-RED` folder.

**To upgrade:** quit the app, then install the new file. Your data stays. The app tells you about new versions.

**To remove:** `sudo apt remove node-red-desktop` or `sudo dnf remove node-red-desktop`. Your data stays. Delete the data folder if you do not need it.

**No tray icon:** some desktops, for example GNOME on Fedora and Debian, show no tray icon without an extension. Start the app again to open the Projects window. It has a **Quit** button. Right-click on the app icon also shows a **Projects** action.

Import / Export is only on Windows.

### Installed copy (Windows)

**Version 2.9.0 and older: do not uninstall the app before you upgrade.** The old uninstaller deletes all flows. Make a copy of the `Node-RED` folder, then run the new installer over the old version. The new uninstaller keeps the `Node-RED` folder.

### Backup

Make a copy of the `Node-RED` folder while the app is closed. For the Linux packages, it is in the data folder (see Linux). It contains the projects, settings and passwords. Keep the copy in a safe place.

The flows and the credentials file of a project that uses **Open Git folder** are in your clone. Make a copy of this folder also, or commit and push your work. The credentials key is in `Node-RED/settings.json`.

If your static folder or certificates are not in the `Node-RED` folder, make a copy of them also.

### Network access

A new project accepts connections only from this PC. To open it to your network, select **Enabled security**, add a user, and then set **Allow network access** to on. A project from an old version can still accept connections from the network. Its settings show a warning if it has no login.

### Git folder

1. Clone your repository with your Git tool.
2. Select **New Project**, then **Open Git folder**, and select the clone.
3. If the credentials file is encrypted, enter its original key. If it is new, keep a copy of the key that the app makes.

The app adds the names of the flow files to `package.json` in the clone. It makes no other change, and it never deletes the clone. You can commit and change branches in the Node-RED editor. Use your own Git tool to push, pull and rebase. Stop the project before you pull or change a branch with a different tool.

### TLS and MQTTS

Put the certificate of your company CA into the certificate store of the operating system, then start the project again. **In an MQTT broker node, if you select "Use TLS", always select a TLS configuration also.** Without one, Node-RED does not check the certificate of the broker, and other computers can then read your passwords. Do not switch off the certificate check in the TLS configuration.

### Data that goes to the internet

- The portable copy and the Linux packages ask GitHub for the latest version when they start. You can switch this off in **Settings**.
- Node-RED telemetry is off. If you switch it on in the Node-RED editor, Node-RED sends data to `telemetry.nodered.org`.

## Build

clone app, open the project directory

```bash
  npm install
```
Build 64 bits
```bash
  npm run build64
```
Test (Linux, see `AGENTS.md`)
```bash
  npm test
```
### Support the development of this project and others if you found it useful.
<a href="https://buymeacoffee.com/vitormnm">
    <img src="./resources/bmc-button.svg" alt="Logo" width="200">
</a>

## author

- [@vitormnm](https://vitormiao.com/)

[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](https://choosealicense.com/licenses/mit/)


