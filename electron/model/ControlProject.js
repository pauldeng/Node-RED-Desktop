import Settings_file, { saveRelativePaths } from "../services/Settings_file.js";
import path from 'path';
import net from 'node:net';
import { app } from 'electron';
import Password_settings from "../model/Password_settings.js";

import ChildProcessManagerRED from '../services/childProcess/ChildProcessManagerRED.js';
import { allowedName, checkStaticFolder, equalName, ownFolder } from '../services/ProjectTransfer.js';
import { openGitFolder } from '../services/GitFolder.js';
import { randomUUID } from 'crypto';
const diretorioExecucao = path.dirname(app.getPath('exe'));
import Logger from "../services/Logger.js";

const canListen = (port) => new Promise(resolve => {
    const server = net.createServer().once("error", () => resolve(false)).listen(port, () => server.close(() => resolve(true)));
});

async function checkPort(port, others) {
    const uses = (number) => others.find(p => Number(p.uiPort) === number);
    if (!uses(port)) return;

    let free = 1880;
    while (uses(free) || !await canListen(free)) free++;
    throw Object.assign(new Error(`The project "${uses(port).name}" uses port ${port}. Port ${free} is free.`), { field: "uiPort" });
}

// Applies the form's own fields to a project and keeps everything else it contains.
function applyForm(project, form, adminAuth) {
    const uiPort = Number(form.uiPort);
    if (!Number.isInteger(uiPort) || uiPort < 1 || uiPort > 65535) {
        throw new Error("Port must be a whole number from 1 to 65535.");
    }

    const old = project.settings ?? {};
    const next = form.settings;

    const result = {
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
            "flowFile": project.gitFolder ? old.flowFile : next.flowFile,
            "httpAdminRoot": next.httpAdminRoot,
            "httpNodeRoot": next.httpNodeRoot,
            "uiPort": uiPort,
            "uiHost": next.uiHost ?? old.uiHost,
            "editorTheme": {
                "tours": false,
                ...old.editorTheme,
                "theme": next.editorTheme.theme?.trim() || undefined, // an empty field removes it
                "page": { ...old.editorTheme?.page, "title": next.editorTheme.page.title },
                "projects": { ...old.editorTheme?.projects, "enabled": project.gitFolder ? true : next.editorTheme.projects.enabled }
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
    saveRelativePaths(result.settings);
    return result;
}

async function readAdminAuth(form) {
    if (form.adminAuth != true) {
        return null;
    }

    const { users } = form.settings.adminAuth;
    if (new Set(users.map(user => String(user.username ?? "").trim().toLowerCase())).size < users.length) {
        throw new Error("Duplicate usernames are not allowed.");
    }

    return await Password_settings.enable_password_writing(users);
}

class ControlProject {

    async add(iPayload) {
        try {
            const adminAuth = await readAdminAuth(iPayload);
            await checkStaticFolder(iPayload.settings.StaticFolder);
            const id = randomUUID();

            const userDir = await Settings_file.update(async settings => {
                if (!allowedName(iPayload.name)) {
                    throw new Error("This project name is not permitted. Use a different name.");
                }
                if (settings.projects.some(p => equalName(p.name, iPayload.name))) {
                    throw Object.assign(new Error("Project name already exists."), { field: "name" });
                }
                const folder = ownFolder(iPayload.name, settings.projects);

                const project = applyForm({ "name": iPayload.name, id, "settings": { "uiHost": "127.0.0.1", "fileWorkingDirectory": folder } }, iPayload, adminAuth);
                await checkPort(project.uiPort, settings.projects);
                if (iPayload.gitFolder) { // last, because it can change package.json
                    Object.assign(project.settings, await openGitFolder(iPayload, settings.projects));
                    project.settings.editorTheme.projects.enabled = true;
                    project.gitFolder = iPayload.gitFolder;
                }
                settings.projects.push(project);
                return project.settings.userDir;
            });
            await Settings_file.Createfolder(userDir); // "Open folder" and an export need it before the first start

            if (iPayload.autoStart == true) {
                await ChildProcessManagerRED.starWorker(id, iPayload.name)
            }

            Logger.info(`${iPayload.name} created`)
            return { "status": true }

        } catch (error) {
            Logger.error(`Could not create project: ${error}`)
            return { "status": false, "message": error.message, "field": error.field }
        }
    }

    async update(iPayload) {
        try {
            const adminAuth = await readAdminAuth(iPayload);
            await checkStaticFolder(iPayload.settings.StaticFolder);

            await Settings_file.update(async settings => {
                const index = settings.projects.findIndex(p => p.id === iPayload.id);
                if (index === -1) {
                    throw new Error("Project not found.");
                }

                const project = applyForm(settings.projects[index], iPayload, adminAuth);
                await checkPort(project.uiPort, settings.projects.toSpliced(index, 1));
                settings.projects[index] = project;
            });

            Logger.info(`${iPayload.name} update`)
            return { "status": true }

        } catch (error) {
            Logger.error(`Could not update project: ${error}`)
            return { "status": false, "message": error.message, "field": error.field }
        }
    }

    async delete(iPayload) {
        try {
            await ChildProcessManagerRED.stopWorker(iPayload.id, iPayload.name)

            const { name, others } = await Settings_file.update(settings => {
                const index = settings.projects.findIndex(p => p.id === iPayload.id);
                if (index === -1) {
                    throw new Error("Project not found.");
                }

                const [{ name }] = settings.projects.splice(index, 1);
                return { name, others: settings.projects };
            });

            // Only after a good save: a failed save must not cost the user their flows.
            let userDir;
            try {
                userDir = ownFolder(name, others);
            } catch (error) {
                throw new Error(`The project is not in the list now, but its folder is still there. ${error.message}`);
            }
            const { status } = await Settings_file.deleteFolder(userDir);
            if (!status) {
                throw new Error(`The project is not in the list now, but its folder could not be deleted: ${userDir}`);
            }

            Logger.info(`${iPayload.name} delete`)
            return { "status": true }

        } catch (error) {
            Logger.error(`Could not delete project: ${error}`)
            return { "status": false, "message": error.message }
        }
    }

}
export default new ControlProject();
