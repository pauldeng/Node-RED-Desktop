const { ipcRenderer, contextBridge } = require('electron')

contextBridge.exposeInMainWorld('api', {
    isWindows: () => process.platform === 'win32',
    get: (route) => ipcRenderer.invoke(`GET:${route}`),
    post: (route, data) => ipcRenderer.invoke(`POST:${route}`, data),
    put: (route, data) => ipcRenderer.invoke(`PUT:${route}`, data),
    delete: (route, data) => ipcRenderer.invoke(`DELETE:${route}`, data),
    onTransferProgress: (callback) => {
        const handler = (_event, data) => callback(data);
        ipcRenderer.on('transfer:progress', handler);
        return () => ipcRenderer.removeListener('transfer:progress', handler);
    },
})
