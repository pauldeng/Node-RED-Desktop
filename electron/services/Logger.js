import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';

export const logsFolder = path.join(path.dirname(app.getPath('exe')), 'Node-RED', 'logs');
const logFile = path.join(logsFolder, 'app.log');

class Logger {
    #getTimestamp() {
        const now = new Date();
        const pad = (n) => n.toString().padStart(2, '0');

        const day = pad(now.getDate());
        const month = pad(now.getMonth() + 1);
        const year = now.getFullYear();

        const hours = pad(now.getHours());
        const minutes = pad(now.getMinutes());
        const seconds = pad(now.getSeconds());

        return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
    }

    #write(line) {
        try {
            fs.mkdirSync(logsFolder, { recursive: true });
            if (fs.statSync(logFile, { throwIfNoEntry: false })?.size > 5 * 1024 * 1024) fs.renameSync(logFile, `${logFile}.old`);
            fs.appendFileSync(logFile, `${line}\n`);
        } catch { /* a full disk or a locked file must not stop the app */ }
    }

    info(message) {
        const line = `${this.#getTimestamp()} - [info] ${message}`;
        console.log(line);
        this.#write(line);
    }


    error(...messages) {
        const line = format(`${this.#getTimestamp()} - [error]`, ...messages);
        console.error(line);
        this.#write(line);
    }
}

export default new Logger();
