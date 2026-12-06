// Pont minimal entre la page et le processus principal (enregistrement des rapports)
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ecgsim', {
  savePdf: name => ipcRenderer.invoke('save-pdf', name),
  saveText: (name, text) => ipcRenderer.invoke('save-text', name, text),
  histLoad: () => ipcRenderer.invoke('hist-load'),
  histSave: list => ipcRenderer.invoke('hist-save', list),
});
