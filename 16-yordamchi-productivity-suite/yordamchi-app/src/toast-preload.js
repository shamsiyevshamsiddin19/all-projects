'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('toast', {
  onAdd: (cb) => ipcRenderer.on('toast:add', (_e, p) => cb(p)),
  click: (id, route) => ipcRenderer.send('toast:click', { id, route }),
  closed: (id) => ipcRenderer.send('toast:closed', { id }),
  height: (h) => ipcRenderer.send('toast:height', Number(h) || 0),
});
