# Node-RED-Desktop

Node-RED as a desktop app for Windows and Linux. The app contains Node-RED and Node.js, so you install nothing else.

This is a fork of [vitormnm/Node-RED-Desktop](https://github.com/vitormnm/Node-RED-Desktop).

![Node-RED-Desktop](resources/node-red-desktop-demonstration.gif)

## Download

Get the file for your system from the [release page](https://github.com/pauldeng/Node-RED-Desktop/releases):

| System | File |
|---|---|
| Windows 10/11 (portable) | `...-win-x64.zip` |
| Ubuntu, Debian, Mint | `...-linux-amd64.deb` |
| Fedora | `...-linux-x86_64.rpm` |
| Arch and others (portable) | `...-linux-x64.tar.gz` |

**Do you have version 2.9.0 from the Windows installer?** Do not uninstall it yet: its uninstaller deletes your flows. [Move your data first](docs/user-guide.md#from-version-290-with-the-windows-installer).

## Start

**Windows:**

1. Unzip the file into a folder where you can write, for example your Documents folder. Do not use `Program Files`.
2. Start `NodeRedDesktop.exe`. The editor opens, and the icon is in the system tray.

**Linux:** install the package, then start the app from your menu. See [Linux](docs/user-guide.md#linux).

## What it does

- **Many projects:** each project is a separate Node-RED server with its own port.
- **Automatic restart:** the app starts a failed project again.
- **Portable:** copy the folder and run it. It needs no administrator rights.
- **Safe at the start:** a new project accepts connections only from your PC. You can add a login and HTTPS.
- **Git:** open a local Git clone as a project.
- **Company certificates:** Node-RED trusts the CA certificates of your system.
- **Logs:** one file for each project and day, for 14 days.
- **Redundancy:** a second PC starts the projects if the first one fails.
- **Windows only:** desktop shortcuts, import and export, and start as a Windows service.

## More information

- [User guide](docs/user-guide.md): upgrade, backup, network access, Git, TLS, Linux
- [Command line](docs/command-line.md): open, start or stop a project from a shortcut
- [Service and redundancy](docs/service-and-redundancy.md)
- **For developers:** [AGENTS.md](AGENTS.md) is the map of the code, for people and for AI agents. [Builds and releases](docs/build-and-release.md) and [tests](docs/testing.md) have the commands.

## Authors and license

- [@vitormnm](https://vitormiao.com/) made the original app. If it is useful to you, you can [support this work](https://buymeacoffee.com/vitormnm).
- [@pauldeng](https://github.com/pauldeng) maintains this fork.

[MIT License](LICENSE)
