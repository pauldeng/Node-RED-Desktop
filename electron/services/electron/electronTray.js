// tray.mjs (ou tray.js se "type": "module" no package.json)
import { app, nativeImage, nativeTheme, Tray, Menu, BrowserWindow, screen, shell } from "electron";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

import Settings_file from "../Settings_file.js";
import ElectronWindow from "./ElectronWindow.js";
import Logger, { logsFolder } from "../Logger.js";

export default async function () {
    Menu.setApplicationMenu(null);
    app.on("window-all-closed", () => {}); // the app and its flows continue in the tray
    // On these signals, Electron closes the windows but does not quit if "window-all-closed" has a handler.
    for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => app.quit());
    const top = {}; // prevent gc to keep the tray icon
    let mainWindow = null;

    // __dirname replacement para ESM
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);

    const setupTray = async () => {
        const settings_file = await Settings_file.getFile();

        const tooltip = settings_file.app.name;

        const rootPath = app.getAppPath();

        // Icons
        const iconPath = path.join(rootPath, "electron" ,  "resources", "red.png");
        const icon = nativeImage.createFromPath(iconPath);

        //create
        top.tray = new Tray(icon);

        top.tray.on("click", () => {
            openWindow("projects");
        });

        const menu = Menu.buildFromTemplate([
            {
                label: "Settings",
                click: () => {
                    openWindow("settings");
                },
            },
            { type: "separator" },
            {
                label: "Projects",
                click: () => {
                    openWindow("projects");
                },
            },
            { type: "separator" },
            { label: "Open logs folder", click: () => shell.openPath(logsFolder) },
            { type: "separator" },
            { role: "Quit" },
        ]);


        top.tray.setToolTip(tooltip);
        top.tray.setContextMenu(menu);
    };

    if (app.isReady()) {
        await setupTray();
    } else {
        app.once("ready", setupTray);
    }

    function buildRendererUrl(iPage) {
        const isDev = process.env.NODE_ENV === "dev";
        if (isDev) {
            return `http://localhost:5173/#/${iPage}`;
        }

        const indexPath = path.join(__dirname, "..", "..", "..", "dist", "index.html");
        return `${pathToFileURL(indexPath).href}#/${iPage}`;
    }

    // The size and position at the last close. This belongs to the PC, so it is not in settings.json.
    const placeFile = path.join(app.getPath("userData"), "manager-window.json");

    function readPlace() {
        let saved = null;
        try {
            saved = JSON.parse(fs.readFileSync(placeFile, "utf8"));
        } catch { /* first use */ }

        // Keep the window on a screen, because the screens can change. The default is the bottom right corner.
        const display = saved ? screen.getDisplayMatching(saved) : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
        const area = display.workArea;
        const width = Math.min(saved?.width ?? 700, area.width);
        const height = Math.min(saved?.height ?? 600, area.height);
        return {
            x: Math.max(area.x, Math.min(saved?.x ?? Infinity, area.x + area.width - width)),
            y: Math.max(area.y, Math.min(saved?.y ?? Infinity, area.y + area.height - height)),
            width,
            height,
            maximized: saved ? saved.maximized : process.platform === "linux",
        };
    }

    function savePlace(win) {
        try {
            const maximized = win.isMaximized();
            const bounds = maximized ? win.getNormalBounds() : win.getBounds();
            fs.writeFileSync(placeFile, JSON.stringify({ ...bounds, maximized }));
        } catch (error) {
            Logger.error(`Could not save ${placeFile}: ${error}`);
        }
    }

    return openWindow;

    async function openWindow(iPage) {
        const targetUrl = buildRendererUrl(iPage);
        const theme = (await Settings_file.getFile().catch(() => null))?.app.theme;
        const light = theme === "light" || (theme === "system" && !nativeTheme.shouldUseDarkColors);

        if (mainWindow) {
            if (mainWindow.webContents.getURL() !== targetUrl) mainWindow.loadURL(targetUrl);
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
            return;
        }

        const { maximized, ...bounds } = readPlace();
        const win = mainWindow = new BrowserWindow({
            ...bounds,
            // Windows: the tab row of the page is the title bar. The page gives its colour.
            ...(process.platform === "win32" && { titleBarStyle: "hidden", titleBarOverlay: { color: "#212121", symbolColor: "#FFFFFF", height: 36 } }),
            show: false,
            backgroundColor: light ? "#FFFFFF" : "#121212",
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                preload: path.join(__dirname, "windowMain_Preload.js"),
            },
        });

        win.webContents.on("did-change-theme-color", (event, color) => {
            if (process.platform !== "win32" || !color) return;
            win.setTitleBarOverlay({ color, symbolColor: parseInt(color.slice(1, 3), 16) < 128 ? "#FFFFFF" : "#000000" });
        });

        ElectronWindow.warnBeforeUnload(win);
        win.on("close", () => savePlace(win));
        win.on("closed", () => {
            clearTimeout(showTimer);
            mainWindow = null;
        });

        let shown = false;
        const showWindow = () => {
            if (shown) return;
            shown = true;
            if (maximized) win.maximize();
            win.show();
            win.focus();
        };
        win.once("ready-to-show", showWindow);
        // ready-to-show does not always come on Linux.
        win.webContents.once("did-finish-load", showWindow);
        const showTimer = setTimeout(showWindow, 3000);

        win.loadURL(targetUrl);
    }
}
