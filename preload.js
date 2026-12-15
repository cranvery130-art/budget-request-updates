// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  loadDraft: () => ipcRenderer.invoke('draft:load'),
  saveDraft: (text) => ipcRenderer.invoke('draft:save', text),
  openDraftFolder: () => ipcRenderer.invoke('draft:openFolder'),
  version: () => ipcRenderer.invoke('app:version'),
  saveXlsx: (opts) => ipcRenderer.invoke('file:saveXlsx', opts),
  showSaved: () => ipcRenderer.invoke('file:showSaved'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdatePage: () => ipcRenderer.invoke('update:page'),
  onUpdateProgress: (fn) => { ipcRenderer.removeAllListeners('update:progress'); ipcRenderer.on('update:progress', (_e, p) => fn(p)); },
});
