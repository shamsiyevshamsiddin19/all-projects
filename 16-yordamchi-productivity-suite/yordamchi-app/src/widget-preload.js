'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('widget', {
  get: () => ipcRenderer.invoke('widget:get'),
  onState: (cb) => ipcRenderer.on('widget:state', (_e, s) => cb(s)),
  toggle: (p, i) => ipcRenderer.invoke('widget:toggle', p, i),
  resize: (h) => ipcRenderer.send('widget:resize', h),
  openApp: () => ipcRenderer.send('widget:open-app'),
  refresh: () => ipcRenderer.send('widget:refresh'),
  hide: () => ipcRenderer.send('widget:hide'),
});
