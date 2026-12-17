# User guide

Contents: [Upgrade](#upgrade) · [From version 2.9.0 with the Windows installer](#from-version-290-with-the-windows-installer) · [Linux](#linux) · [Where your data is](#where-your-data-is) · [Backup](#backup) · [Network access](#network-access) · [Git folder](#git-folder) · [TLS and MQTTS](#tls-and-mqtts) · [Data that goes to the internet](#data-that-goes-to-the-internet) · [If there is a problem](#if-there-is-a-problem)

## Upgrade

### Windows

1. Select **Quit** in the tray menu.
2. Make a copy of the full app folder. This is your backup.
3. Unzip the new version into a new, temporary folder. Copy the files in its folder `NodeRedDesktop-win32-x64` into your app folder, and replace the old files. Your data stays, because the ZIP does not contain it.
4. Start the app and check your flows.
5. If there is a problem, quit the app and use the backup. Do not run the two copies at the same time.

### Linux packages

Quit the app, then install the new file. Your data stays.

For the `.tar.gz`, use the steps for Windows. Its folder is `NodeRedDesktop-linux-x64`.

## From version 2.9.0 with the Windows installer

This project has no installer for Windows. To continue with the portable copy:

1. **Do not uninstall the old app yet.** Its uninstaller deletes all flows.
2. Select **Quit** in the tray menu of the old app. If it runs as a Windows service, stop the service.
3. Unzip the portable copy into a folder where you can write, not into `Program Files`. Copy the folder `Node-RED` from the old app folder, normally `C:\Program Files\Node-RED-Desktop`, to the new one. It must be beside `NodeRedDesktop.exe`.
4. Start the new app and check your flows.
5. Does a project use a static folder or certificates from the old app folder? Copy them to a different folder, then select them again in the project settings. Do this also if they are in `Node-RED`. Without this step, they fail after you uninstall the old app.
6. Make a backup of the new `Node-RED` folder. Then you can uninstall the old app.

## Linux

**On Ubuntu 24.04 and later, use the `.deb`.** A portable file does not start there. The sandbox needs the AppArmor profile that the `.deb` installs.

Install the package, then start the app from the menu of your desktop:

```bash
sudo apt install ./Node-RED-Desktop-<version>-linux-amd64.deb      # Ubuntu, Debian, Mint
sudo dnf install ./Node-RED-Desktop-<version>-linux-x86_64.rpm     # Fedora
```

**Portable file:** unpack the `.tar.gz` into a folder where you can write, then start `NodeRedDesktop`.

Remove the package:

```bash
sudo apt remove node-red-desktop      # or: sudo dnf remove node-red-desktop
```

Your data stays after the removal. If you do not need it, delete the data folder.

**No tray icon:** some desktops show no tray icon without an extension, for example GNOME on Fedora and Debian. Start the app again to open the Projects window. It has a **Quit** button. A right-click on the app icon also shows a **Projects** action.

Import / Export, desktop shortcuts and the service are only on Windows.

## Where your data is

| Copy | Folder |
|---|---|
| Portable (`.zip`, `.tar.gz`) | `Node-RED`, beside the app |
| `.deb` and `.rpm` | `~/.local/share/Node-RED-Desktop/Node-RED`, or in `$XDG_DATA_HOME` if you set it |

You can move the full folder of a portable copy to a different place.

The flows of a project that uses **Open Git folder** are not there: they stay in your clone.

## Backup

Quit the app, then make a copy of the `Node-RED` folder. It contains the projects, settings and passwords. Keep the copy in a safe place.

Also make a copy of these items, if you use them:

- **Git folder:** the flows and the credentials file are in your clone. Copy it, or commit and push your work. The key of the credentials is in `Node-RED/settings.json`.
- **Static folder or certificates** that are not in the `Node-RED` folder.

## Network access

A new project accepts connections only from this PC. To open it to your network:

1. Select **Enabled security** and add a user.
2. Set **Allow network access** to on.

A project from an old version can still accept connections from the network. Its settings show a warning if it has no login.

## Git folder

1. Clone your repository with your Git tool.
2. Select **New Project**, then **Open Git folder**, and select the clone.
3. If the credentials file is encrypted, enter its original key. If it is new, keep a copy of the key that the app makes.

The app adds the names of the flow files to `package.json` in the clone. It makes no other change, and it never deletes the clone. You can commit and change branches in the Node-RED editor. Use your own Git tool to push, pull and rebase. Stop the project before you pull or change a branch with a different tool.

## TLS and MQTTS

Does your server use a certificate from your company CA? Put the CA certificate into the certificate store of the operating system. Then start the project again. **If you select "Use TLS" in an MQTT broker node, also select a TLS configuration.** Without one, Node-RED does not check the certificate of the broker. Other computers can then read your passwords. Do not switch off the certificate check in the TLS configuration.

## Data that goes to the internet

- The portable copy and the Linux packages ask GitHub for the latest version when they start. You can switch this off in **Settings**.
- Node-RED telemetry is off. If you switch it on in the Node-RED editor, Node-RED sends data to `telemetry.nodered.org`.

## If there is a problem

1. Look at the project list. It shows why a project failed.
2. Open the project, then the **LOG** tab.
3. For a problem of the app, select **Open logs folder** in the tray menu. The file is `app.log` in `Node-RED/logs`.
