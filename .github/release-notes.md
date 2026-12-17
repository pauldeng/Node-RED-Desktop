This is the first release of this fork of [vitormnm/Node-RED-Desktop](https://github.com/vitormnm/Node-RED-Desktop). It contains Node-RED 5.0.11 and Electron 45.8.1.

## Files

| System | File |
|---|---|
| Windows 10/11 (portable) | `...-win-x64.zip` |
| Ubuntu, Debian, Mint | `...-linux-amd64.deb` |
| Fedora | `...-linux-x86_64.rpm` |
| Arch and others (portable) | `...-linux-x64.tar.gz` |

- **Windows:** the app has no signature. Windows can show a SmartScreen warning at the first start.
- **You have the installed version 2.9.0?** Do not uninstall it before you copy your flows: its uninstaller deletes them. [Read the procedure](https://github.com/pauldeng/Node-RED-Desktop/blob/main/docs/user-guide.md#from-version-290-with-the-windows-installer).
- **Ubuntu 24.04 and later:** use the `.deb`. The `.tar.gz` does not start there.
- **Linux:** Import / Export is not available.

## Your data is safer

- A project save keeps all settings, for example the context storage and the theme.
- The app writes `settings.json` safely and keeps a good copy. Before, a power failure during a save could lose the project list.
- A stop or a quit saves the context data of the flows.
- The app warns you before it closes an editor. The editor can have changes that you did not deploy.

## Safer network access

- A new project accepts connections only from this PC. Set **Allow network access** to on to change this. Your existing projects do not change.
- The app refuses dangerous project names, static folders and addresses, and certificates that it does not know.

## New

- Linux packages. An installed copy keeps its data in `~/.local/share/Node-RED-Desktop`.
- The Windows ZIP is fully portable: all data stays in the app folder, and it needs no admin rights.
- Open a local Git clone as a project.
- The project list shows the state of each project and why it failed. You can open, start and stop a project from its row.
- Node-RED trusts the CA certificates of the operating system.
- Options: keep the PC awake, start at sign-in (Windows), and a notice about new versions.
- Logs: one file for each day, kept for 14 days. The tray menu opens the logs folder of the app.

## Changed

- A desktop shortcut that uses a project number (`--project 0`) no longer operates. Make it again.
