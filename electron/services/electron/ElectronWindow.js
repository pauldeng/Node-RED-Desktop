import { BrowserWindow, dialog, nativeTheme } from 'electron';
import Logger from '../Logger.js';

export const isWebUrl = url => /^https?:\/\//i.test(url);

class ElectronWindow {
    #isDev = process.env.NODE_ENV === 'dev';
    #openWindows = new Map(); // requested URL -> window
    /**
     * Opens a BrowserWindow and loads the specified URL, or shows the window that already has it.
     *
     * @param {string} iURL - The URL to be loaded in the window.
     * @param {boolean} iFullScreen - Whether the window should open in fullscreen mode.
     */

    BrowserWindowURL(iURL, iFullScreen = false, iConfig = {}) {
        if (!isWebUrl(iURL)) {
            Logger.error(`Only http and https addresses are permitted: ${iURL}`);
            return;
        }

        const existing = this.#openWindows.get(iURL);
        if (existing) {
            if (existing.loadFailed) existing.loadURL(iURL);
            if (existing.isMinimized()) existing.restore();
            existing.show();
            existing.setFullScreen(iFullScreen); // after show(): on Windows, show() can undo it
            existing.focus();
            existing.moveTop();
            return existing;
        }

        const defaultConfig = {
            width: 1280,
            height: 800,
            show: false,
            backgroundColor: nativeTheme.shouldUseDarkColors ? '#121212' : '#FFFFFF', // as the Node-RED editor
            webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
            },
        };

        const winde = new BrowserWindow({ ...defaultConfig, ...iConfig });

        this.#openWindows.set(iURL, winde);
        winde.once('closed', () => this.#openWindows.delete(iURL));

        let isShown = false;
        const showWindow = () => {
            if (!isShown) {
                isShown = true;
                if (iFullScreen) {
                    winde.setFullScreen(true);
                } else {
                    winde.maximize();
                }
                winde.show();
                if (winde.isMinimized()) {
                    winde.restore();
                }
                winde.focus();
                winde.moveTop();
            }
        };

        winde.once('ready-to-show', showWindow);

        // Fallback for Linux/Wayland environments where ready-to-show may deadlock
        winde.webContents.once('did-finish-load', () => {
            setTimeout(showWindow, 100);
        });

        // Fallback in case of loading error: retry once if server is still starting up
        let retried = false;
        winde.webContents.on('did-finish-load', () => { winde.loadFailed = false; });
        winde.webContents.on('did-fail-load', (event, errorCode, description, url, isMainFrame) => {
            if (!isMainFrame || errorCode === -3 /* ERR_ABORTED: the page stays */) return;
            winde.loadFailed = true;
            if (errorCode === -102 /* ERR_CONNECTION_REFUSED */ && !retried) {
                retried = true;
                setTimeout(() => {
                    if (!winde.isDestroyed()) {
                        winde.loadURL(iURL);
                    }
                }, 800);
            } else {
                showWindow();
            }
        });

        if (this.#isDev) {
            winde.webContents.openDevTools();
        }

        this.warnBeforeUnload(winde);
        winde.loadURL(iURL);
        return winde;
    }

    // Without this, Electron refuses to close a window that has unsaved changes, and shows nothing.
    warnBeforeUnload(winde) {
        winde.webContents.on("will-prevent-unload", (event) => {
            const choice = dialog.showMessageBoxSync(winde, {
                type: "question",
                title: "Node-RED Desktop",
                buttons: ["Close editor", "Keep open"],
                defaultId: 1,
                cancelId: 1,
                message: "Close the editor?",
                detail: "Changes that you did not deploy will be lost.",
            });
            if (choice === 0) event.preventDefault(); // lets the window close
        });
    }
}

export default new ElectronWindow()
