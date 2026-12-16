import Settings_file from "../services/Settings_file.js";
import path from 'path';
import { app, BrowserWindow } from 'electron';
import Password_settings from "../model/Password_settings.js";

import ChildProcessManagerRED from '../services/childProcess/ChildProcessManagerRED.js';
import { randomUUID } from 'crypto';
const diretorioExecucao = path.dirname(app.getPath('exe'));
import Logger from "../services/Logger.js";

function hasDuplicateUsernames(users) {
    const normalized = new Set();

    for (const user of users) {
        const username = String(user?.username ?? "").trim().toLowerCase();
        if (!username) {
            continue;
        }

        if (normalized.has(username)) {
            return true;
        }

        normalized.add(username);
    }

    return false;
}

// Applies the form's own fields to a project and keeps everything else it contains.
function applyForm(project, form, adminAuth) {
    const uiPort = Number(form.uiPort);
    if (!Number.isInteger(uiPort) || uiPort < 1 || uiPort > 65535) {
        throw new Error("Port must be a whole number from 1 to 65535.");
    }

    const old = project.settings ?? {};
    const next = form.settings;

    return {
        ...project,
        "description": form.description ?? "",
        "version": form.version ?? "0.0.1",
        "uiPort": uiPort,
        "autoStart": form.autoStart,
        "autoRestart": form.autoRestart ?? true,
        "UrlAdmin": form.UrlAdmin,
        "UrlDashboard": form.UrlDashboard,
        "adminAuth": form.adminAuth,
        "settings": {
            "ui": { "path": "/" },
            "functionGlobalContext": {},
            "telemetry": { "enabled": false, "updateNotification": false },
            "contextStorage": {
                "default": "memoryOnly",
                "memoryOnly": { module: 'memory' },
                "file": { module: 'localfilesystem' }
            },
            ...old,
            "flowFile": next.flowFile,
            "httpAdminRoot": next.httpAdminRoot,
            "httpNodeRoot": next.httpNodeRoot,
            "uiPort": uiPort,
            "editorTheme": {
                "tours": false,
                ...old.editorTheme,
                "page": { ...old.editorTheme?.page, "title": next.editorTheme.page.title },
                "projects": { ...old.editorTheme?.projects, "enabled": next.editorTheme.projects.enabled }
            },
            "userDir": path.join(diretorioExecucao, "Node-RED", project.name),
            "StaticPatch": path.resolve(diretorioExecucao, next.StaticFolder || "static"),
            "StaticFolder": next.StaticFolder,
            "adminAuth": adminAuth && {
                ...old.adminAuth,
                ...adminAuth,
                "users": adminAuth.users.map(user => ({
                    ...old.adminAuth?.users?.find(u => u.username === user.username),
                    ...user
                }))
            },
            "https": {
                ...old.https,
                "enabled": next.https.enabled,
                "key": next.https.key,
                "cert": next.https.cert
            }
        }
    };
}

async function readAdminAuth(form) {
    if (form.adminAuth != true) {
        return null;
    }

    const users = Array.isArray(form.settings?.adminAuth?.users) ? form.settings.adminAuth.users : [];
    if (hasDuplicateUsernames(users)) {
        throw new Error("Duplicate usernames are not allowed.");
    }

    return await Password_settings.enable_password_writing(users);
}

function refreshWindows() {
    BrowserWindow.getAllWindows().forEach(win => {
        win.webContents.send("ctl_serverConfig_uploadProject_msg", { texto: 'refresh' });
    });
}

class ControlProject {

    async add(iPayload) {
        try {
            const adminAuth = await readAdminAuth(iPayload);
            const id = randomUUID();

            await Settings_file.update(settings => {
                if (settings.projects.some(p => p.name === iPayload.name)) {
                    throw new Error("Project name already exists.");
                }

                settings.projects.push(applyForm({ "name": iPayload.name, id }, iPayload, adminAuth));
            });

            if (iPayload.autoStart == true) {
                await ChildProcessManagerRED.starWorker(id, iPayload.name)
            }

            Logger.info(`${iPayload.name} created`)
            refreshWindows();
            return { "status": true }

        } catch (error) {
            Logger.error(`Could not create project: ${error}`)
            return { "status": false, "message": error.message }
        }
    }

    async update(iPayload) {
        try {
            const adminAuth = await readAdminAuth(iPayload);

            await Settings_file.update(settings => {
                const index = settings.projects.findIndex(p => p.id === iPayload.id);
                if (index === -1) {
                    throw new Error("Project not found.");
                }

                settings.projects[index] = applyForm(settings.projects[index], iPayload, adminAuth);
            });

            Logger.info(`${iPayload.name} update`)
            refreshWindows();
            return { "status": true }

        } catch (error) {
            Logger.error(`Could not update project: ${error}`)
            return { "status": false, "message": error.message }
        }
    }

    async delete(iPayload) {

        try {

            await ChildProcessManagerRED.stopWorker(iPayload.id, iPayload.name)

            var settings_file = await Settings_file.getFile();

            //check id delete
            var index = 0
            var index_delete = null
            settings_file.projects.forEach(element => {

                if (element.id == iPayload.id) {

                    index_delete = index
                }

                index++
            });

            let userDir = settings_file.projects[index_delete].settings.userDir

            settings_file.projects.splice(index_delete, 1); // 1 é a quantidade de elementos a remover

            await Settings_file.WriteFile(settings_file);
            await Settings_file.deleteFolder(userDir);

            Logger.info(`${iPayload.name} delete`)

            BrowserWindow.getAllWindows().forEach(win => {
                win.webContents.send("ctl_serverConfig_uploadProject_msg", { texto: 'refresh' });
            });
            return { "status": true }

        } catch (error) {
            Logger.error("delete error", error)

            return { "status": false }
        }

    }

}
export default new ControlProject();
