# Import / Export

The **Import / Export** tab saves projects and settings in one `.nrd` file. It operates only on Windows, because it uses `bin/7zip/7za.exe`.

- **Service:** `electron/services/ProjectTransfer.js`
- **Routes:** `electron/ipc-handlers/transfer.js`

## File

A `.nrd` file is a ZIP with `settings.json` and the project folders in `projects/<project-id>/`. It can contain credentials.

## Export

- The user selects projects and the settings sections: redundancy, service and startup window.
- The export copies the targets of links as normal files. If a target is outside the project, the user must agree first.
- The export leaves out links that make a circle, and shows them to the user.
- The export does not contain the Git clone of a project.

## Import

1. The service checks the file and unpacks it into a temporary folder.
2. It compares each project (by ID or name) and each settings section with the current ones.
3. The user selects what to import. At first, the selection is empty.
4. The service checks that the file and the settings did not change after step 2.
5. It keeps the old folders until it saves the settings. After a failure, it puts them back.

**After an import:**

- The projects do not start automatically.
- A change of redundancy needs a restart of the app.
- A change of the service needs a new installation of the service.
- The link to a Git clone is not made again.

Stop a project before an import replaces it.

## Progress and quit

The event `transfer:progress` sends `{ operation, percent, stage }` to the page that started the operation.

If the user quits the app, the service first stops 7-Zip and puts the old folders back. This is not possible after a power failure.
