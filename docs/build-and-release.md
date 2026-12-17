# Builds and releases

Contents: [Windows](#windows) · [Linux](#linux) · [What is in a package](#what-is-in-a-package) · [Release](#release) · [Windows installer](#windows-installer)

## Windows

Run `npm run build64` on Windows. The app is in `build/NodeRedDesktop-win32-x64`.

## Linux

`npm run build64linux` makes the app in `build/NodeRedDesktop-linux-x64`.

`npm run package:linux` also makes three files in `build/`. It needs `rpmbuild` (Ubuntu package `rpm`).

| File | Contents |
|---|---|
| `Node-RED-Desktop-<version>-linux-x64.tar.gz` | Portable copy |
| `Node-RED-Desktop-<version>-linux-amd64.deb` | Package for Ubuntu, Debian and Mint |
| `Node-RED-Desktop-<version>-linux-x86_64.rpm` | Package for Fedora |

- `electron-builder` makes the two packages from the finished app (`installer/linux.json`).
- The packages install to `/opt/Node-RED-Desktop`.
- The script adds the file `resources/linux-package` after it makes the `.tar.gz`. For this reason, only the packages use the data folder of the user.
- `deb.depends` in `linux.json` replaces the default list of `electron-builder`. Keep the list complete.
- The `.deb` installs an AppArmor profile. Ubuntu 24.04 and later need it for the Chromium sandbox.
- `installer/rpm-after-remove.sh` replaces the default script, which removes the command `NodeRedDesktop` during an upgrade.

## What is in a package

The `--ignore` options in `package.json` leave out the source, tests, documents, source maps and type files. The type files of `@node-red/editor-client` stay, because the Function node uses them for its code hints. `npm run trim` removes the Chromium languages other than `en-US`.

Does the app not need a new top-level file or folder? Add it to `--ignore` in both build commands.

## Release

1. Set `version` in `package.json` and `package-lock.json`.
2. Write the text of the release in `.github/release-notes.md`.
3. Run `npm test` and merge to `main`.
4. Push the tag `v<version>`, for example `v2.10.0`. It must agree with `package.json`.
5. `.github/workflows/release.yml` runs the essential tests. Then it makes a **draft** release with the Windows ZIP and the three Linux files.
6. Try the files of the draft, then publish it.

The app compares this tag with its own version. A tag such as `v2` gives no message to the users.

## Windows installer

`installer/Node-Red-Installer.iss` is for the Inno Setup Compiler. Build the Windows package first.

The releases of this fork do not contain an installer. It has the same `AppId`, name and folder as the installer of the original project. One installer would replace the other.
