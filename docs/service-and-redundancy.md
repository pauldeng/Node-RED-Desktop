# Windows service and redundancy

## Windows service

The app can run as a Windows service with WinSW 2.12.0 (`bin/WinSW/`). The code is in `electron/services/winSW/WinSW.js`.

- The app writes `bin/WinSW/WinSW.xml` from `app.service` in `settings.json`. Then it runs `WinSW.exe install`.
- The installation and the removal need administrator rights. The app does not ask for them: the user must start the app as administrator.
- The service starts the full app with the PC.

`logMode` selects the log of the service:

| Value | Effect |
|---|---|
| `roll` (default) | New log at each start |
| `roll-by-size` | New log above `logSizeThreshold` KB. It keeps `logKeepFiles` files |
| `append` | Adds to the old log |
| `reset` | Deletes the old log at each start |
| `none` | No log |

## Redundancy

Two PCs have the same projects. The primary PC runs them. If it fails, the secondary PC starts them. The code is in `electron/services/redundancy/`.

| Type | Effect |
|---|---|
| `primary` | Starts all projects. Sends `HEARTBEAT` by UDP to `ip:port` each 250 ms |
| `secondary` | Listens on `port`. If there is no heartbeat for 500 ms, it starts the projects. If the heartbeat comes back, it stops them |

Set `redundancy.ip` to the address of the **other** PC.

The heartbeat has no login. Use redundancy only in a network that you trust.
