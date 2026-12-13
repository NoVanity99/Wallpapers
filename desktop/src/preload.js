const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  catalog: () => ipcRenderer.invoke('catalog'),
  state: () => ipcRenderer.invoke('state'),
  set: (patch) => ipcRenderer.invoke('set', patch),
  setCustom: (id, custom) => ipcRenderer.invoke('setCustom', id, custom),
  toggleFavorite: (id) => ipcRenderer.invoke('toggleFavorite', id),
  random: () => ipcRenderer.invoke('random'),
  checkUpdate: () => ipcRenderer.invoke('checkUpdate'),
  openExternal: (what) => ipcRenderer.invoke('openExternal', what),
  onState: (fn) => ipcRenderer.on('state', (_e, s) => fn(s)),
  onCursor: (fn) => ipcRenderer.on('cursor', (_e, x, y) => fn(x, y)),
  onSmoke: (fn) => ipcRenderer.on('smoke', (_e, step, id) => fn(step, (r) => ipcRenderer.send('smokeResult', { ...r, id }))),
});
