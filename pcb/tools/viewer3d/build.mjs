// Construit docs/viewer-3d.html (fichier unique, fonctionne hors ligne).
// Usage : cd pcb/tools/viewer3d && npm install three esbuild && node build.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const out = await build({ entryPoints: ['main.js'], bundle: true, minify: true, format: 'iife', write: false });
const js = out.outputFiles[0].text.replace(/<\/script/g, '<\/script');
const html = readFileSync('template.html', 'utf8').replace('/*BUNDLE*/', () => js);
writeFileSync('../../../docs/viewer-3d.html', html);
console.log('docs/viewer-3d.html écrit,', (html.length/1024).toFixed(0), 'Ko');
