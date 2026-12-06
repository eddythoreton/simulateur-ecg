// Simulateur ECG — processus principal Electron
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Historique des contrôles : un fichier JSON dans le profil de l'utilisateur
const histFile = () => path.join(app.getPath('userData'), 'historique-controles.json');
ipcMain.handle('hist-load', () => {
  if (!fs.existsSync(histFile())) return [];
  // un fichier illisible provoque une erreur : il ne sera jamais écrasé par une liste vide
  const data = JSON.parse(fs.readFileSync(histFile(), 'utf8'));
  if (!Array.isArray(data)) throw new Error('fichier d\'historique invalide : ' + histFile());
  return data;
});
ipcMain.handle('hist-save', (e, list) => {
  if (!Array.isArray(list)) throw new Error('liste attendue');
  const f = histFile();
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak');        // version précédente conservée
  fs.writeFileSync(f + '.tmp', JSON.stringify(list, null, 1), 'utf8');
  fs.renameSync(f + '.tmp', f);
});

// Enregistrement des rapports de contrôle (PDF de la fenêtre, ou texte CSV)
async function askPath(win, name, label, ext) {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('desktop'), name),
    filters: [{ name: label, extensions: [ext] }],
  });
  return r.canceled ? null : r.filePath;
}
ipcMain.handle('save-pdf', async (e, name) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const file = await askPath(win, name, 'PDF', 'pdf');
  if (!file) return null;
  win.setBackgroundColor('#ffffff');      // sinon la couleur sombre de la fenêtre encadre la page
  let data;
  try { data = await e.sender.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } }); }
  finally { win.setBackgroundColor('#0f1418'); }
  fs.writeFileSync(file, data);
  return file;
});
ipcMain.handle('save-text', async (e, name, text) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const file = await askPath(win, name, 'CSV', 'csv');
  if (!file) return null;
  fs.writeFileSync(file, '﻿' + text, 'utf8');   // BOM : accents corrects dans Excel
  return file;
});

// Puces USB-série courantes des cartes ESP32 / Arduino
const KNOWN_VIDS = ['10c4', '1a86', '0403', '303a', '2341', '239a'];
const vidOf = p => {
  const v = String(p.vendorId || '').toLowerCase();
  if (!v) return '';
  return /^\d+$/.test(v) ? Number(v).toString(16).padStart(4, '0') : v;
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 940, minWidth: 900, minHeight: 600,
    backgroundColor: '#0f1418',
    title: 'Simulateur ECG 12 dérivations',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') },
  });

  const ses = win.webContents.session;
  ses.setPermissionCheckHandler((wc, permission) => permission === 'serial');
  ses.setDevicePermissionHandler(details => details.deviceType === 'serial');

  // Choix du port série (Electron n'a pas de fenêtre de choix intégrée)
  ses.on('select-serial-port', async (event, portList, webContents, callback) => {
    event.preventDefault();
    if (!portList.length) {
      dialog.showMessageBox(win, { type: 'warning', title: 'Aucun port', message: 'Aucun port série détecté.', detail: "Branche le boîtier ESP32 en USB (câble de données) et vérifie que le pilote CP210x ou CH340 est installé." });
      return callback('');
    }
    const ranked = [...portList].sort((a, b) => KNOWN_VIDS.includes(vidOf(b)) - KNOWN_VIDS.includes(vidOf(a)));
    if (ranked.length === 1) return callback(ranked[0].portId);
    const labels = ranked.map(p => `${p.portName || ''}  ${p.displayName || ''}`.trim());
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: 'Choisir le boîtier', message: 'Sur quel port est branché le boîtier simulateur ?',
      buttons: [...labels, 'Annuler'], cancelId: labels.length, defaultId: 0,
    });
    callback(response < ranked.length ? ranked[response].portId : '');
  });

  win.loadFile(path.join(__dirname, 'src', 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
