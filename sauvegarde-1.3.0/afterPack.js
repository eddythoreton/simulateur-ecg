// Applique l'icône et les infos de version sur l'exécutable (sans outil de signature)
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function (context) {
  const exe = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  execFileSync(path.join(__dirname, 'rcedit-x64.exe'), [exe,
    '--set-icon', path.join(__dirname, 'icon.ico'),
    '--set-version-string', 'ProductName', 'Simulateur ECG',
    '--set-version-string', 'FileDescription', 'Simulateur ECG 12 dérivations',
    '--set-file-version', '1.3.0', '--set-product-version', '1.3.0']);
};
