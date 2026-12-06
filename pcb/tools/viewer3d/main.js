import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2330);
const camera = new THREE.PerspectiveCamera(40, innerWidth/innerHeight, 1, 2000);
camera.position.set(120, 160, 190);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 10, 0);
controls.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(100,200,120); scene.add(sun);
const grid = new THREE.GridHelper(300, 30, 0x44546d, 0x2b384b); grid.position.y = -0.01; scene.add(grid);

const M = (c, o={}) => new THREE.MeshStandardMaterial({color:c, roughness:.6, metalness:.1, ...o});
const mat = {
  pcb: M(0x0b6b3a, {roughness:.5}), gold: M(0xd9b24a,{metalness:.9,roughness:.3}),
  res: M(0xd8c39a), body: M(0x2e6bd1), black: M(0x15181d), silver: M(0xbfc6cf,{metalness:.8,roughness:.35}),
  capDisc: M(0xd9822b), capEl: M(0x1d3f8f), mod: M(0x1a4fa3), box: M(0x7c8798,{transparent:true,opacity:.35,side:THREE.DoubleSide}),
  boxEdge: 0xaab6c8, post: M(0xcfd5de), esp: M(0x10131a), wire: 0xe04a3a
};
const cx = 100, cy = 100;           // centre de la carte (mm KiCad)
const BOARD_T = 1.6, STAND = 6;
const pcbGroup = new THREE.Group();   // carte + composants
const names = new Map();              // mesh -> libellé
function tag(obj, label){ obj.traverse(o=>{ if(o.isMesh) names.set(o,label); }); return obj; }
const P = (x,y,h=0) => new THREE.Vector3(x-cx, h, y-cy);   // KiCad -> monde (x, haut, z)

// --- Carte 100 x 100 avec 4 trous M3
const shape = new THREE.Shape(); shape.moveTo(-50,-50); shape.lineTo(50,-50); shape.lineTo(50,50); shape.lineTo(-50,50); shape.closePath();
for (const [hx,hy] of [[53.5,146.5],[146.5,146.5],[146.5,53.5],[110.5,53.5]]) {
  const h = new THREE.Path(); h.absarc(hx-cx, hy-cy, 1.6, 0, Math.PI*2, true); shape.holes.push(h);
}
const boardGeo = new THREE.ExtrudeGeometry(shape, {depth:BOARD_T, bevelEnabled:false});
boardGeo.rotateX(Math.PI/2);           // plan XZ, épaisseur vers le bas
const board = new THREE.Mesh(boardGeo, mat.pcb); board.position.y = 0;  // face dessus à y=0
tag(board, 'Carte 100 × 100 mm, 2 couches'); pcbGroup.add(board);
const TOP = 0;

function cyl(r, h, m, seg=20){ return new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,seg), m); }
function box(w,h,d,m){ return new THREE.Mesh(new THREE.BoxGeometry(w,h,d), m); }

// --- Résistances axiales (R1–R8 22 kΩ, R9–R16 100 Ω) : rotation -90° = axe selon +Y KiCad
const resistors = {R1:[57,108],R2:[67.16,108],R3:[77.32,108],R4:[87.48,108],R5:[97.64,108],R6:[107.8,108],R7:[117.96,108],R8:[128.12,108],
  R9:[62.08,118.16],R10:[72.24,118.16],R11:[82.4,118.16],R12:[92.56,118.16],R13:[102.72,118.16],R14:[112.88,118.16],R15:[123.04,118.16],R16:[133.2,118.16]};
for (const [ref,[x,y]] of Object.entries(resistors)) {
  const g = new THREE.Group();
  const body = cyl(1.25, 6.3, mat.res); body.rotation.x = Math.PI/2; body.position.set(0, 1.35, 5.08);
  const lead = cyl(.3, 10.16, mat.silver); lead.rotation.x = Math.PI/2; lead.position.set(0, 1.35, 5.08);
  g.add(body, lead);
  for (const z of [0,10.16]) { const pin = cyl(.3,3,mat.silver); pin.position.set(0,-.5,z); g.add(pin); }
  g.position.copy(P(x,y,TOP));
  const val = +ref.slice(1) <= 8 ? '22 kΩ' : '100 Ω';
  pcbGroup.add(tag(g, `${ref} — résistance ${val}`));
}
// --- Condensateurs
for (const [ref,x,y,val] of [['C1',53,91.5,'100 nF'],['C2',80,91.5,'100 nF']]) {
  const c = cyl(2.5, 2.5, mat.capDisc, 24); c.rotation.x = Math.PI/2; c.position.copy(P(x+1.25,y,TOP+3.5)); c.rotation.z = 0;
  const leg = box(.4,3,.4,mat.silver); leg.position.copy(P(x,y,TOP+1)); const leg2 = leg.clone(); leg2.position.x += 2.5;
  pcbGroup.add(tag(c, `${ref} — condensateur céramique ${val}`), leg, leg2);
}
{ const c = cyl(2.5, 11, mat.capEl, 24); c.position.copy(P(110,66,TOP+5.5)); const top = cyl(2.45,.2,mat.silver); top.position.y = 5.5; c.add(top);
  pcbGroup.add(tag(c, 'C3 — condensateur chimique 10 µF')); }
// --- Barrettes U2/U3 (1×9) pour modules MCP4728, rotation 90° : rangée le long de +X
for (const [ref,x,y] of [['U2',53,95],['U3',80,95]]) {
  const hdr = box(2.54*9, 2.5, 2.5, mat.black); hdr.position.copy(P(x+2.54*4,y,TOP+1.25));
  const g = new THREE.Group(); g.add(hdr);
  for (let i=0;i<9;i++){ const p = box(.64,6,.64,mat.gold); p.position.copy(P(x+i*2.54,y,TOP+4)); g.add(p); }
  pcbGroup.add(tag(g, `${ref} — barrette 1×9 (module DAC MCP4728)`));
  // module MCP4728 indicatif posé à côté de la barrette
  const mod = box(2.54*9+2, 1.2, 11, mat.mod); mod.position.copy(P(x+2.54*4,y+8.5,TOP+9));
  const chip = box(5,1.4,4.5,mat.black); chip.position.y = 1.2; mod.add(chip);
  pcbGroup.add(tag(mod, `Module MCP4728 (${ref === 'U2' ? 'DAC n°1' : 'DAC n°2'}) — position indicative`));
}
// --- ESP32 DevKitC : rangées de broches y=58 et y=83.4, x de 58 à 103.72, USB vers le bord gauche
{
  const g = new THREE.Group();
  const x0 = 103.72-45.72, x1 = 103.72, yA = 58, yB = 58+25.4;
  for (const y of [yA, yB]) {
    const soc = box(x1-x0+2.54, 8.5, 2.54, mat.black); soc.position.copy(P((x0+x1)/2, y, TOP+4.25)); g.add(soc);
  }
  const pcbE = box(x1-x0+8, 1.6, 28, mat.esp); pcbE.position.copy(P((x0+x1)/2-3, (yA+yB)/2, TOP+9.5));
  const shield = box(18, 3, 18, mat.silver); shield.position.copy(P(x1-6, (yA+yB)/2, TOP+11.9));
  const ant = box(14, .3, 20, M(0x2a2f3a)); ant.position.copy(P(x1+3, (yA+yB)/2, TOP+10.5));
  const usb = box(6, 2.6, 7.5, mat.silver); usb.position.copy(P(x0-5.5, (yA+yB)/2, TOP+11.4));
  const chip = box(6, 1, 6, mat.black); chip.position.copy(P(x0+8, (yA+yB)/2, TOP+10.5));
  g.add(pcbE, shield, ant, usb, chip);
  pcbGroup.add(tag(g, 'U1 — ESP32 DevKitC 38 broches'));
}
// --- Plots J1..J10 (électrodes) en bas de carte
const jx = [57,67.16,77.32,87.48,97.64,107.8,117.96,128.12,138.3,144];
const jPads = [];
jx.forEach((x,i)=>{ const p = cyl(1.4,.5,mat.gold,20); p.position.copy(P(x,138,TOP+.3)); pcbGroup.add(tag(p, `J${i+1} — sortie électrode ${i+1}`)); jPads.push(p.position.clone()); });
// --- Trous de fixation, marquage
for (const [hx,hy] of [[53.5,146.5],[146.5,146.5],[146.5,53.5],[110.5,53.5]]) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.6,3,24), mat.gold); ring.rotation.x = -Math.PI/2; ring.position.copy(P(hx,hy,TOP+.02)); pcbGroup.add(ring);
}
scene.add(pcbGroup);

// --- Montage : entretoises, boîtier, couvercle, boutons-pression, fils
const montage = new THREE.Group(); scene.add(montage);
const BOX = {w:120, d:120, h:50, wall:2.5};
const floorY = -STAND - BOARD_T;                 // sol du boîtier, sous la carte
const boxGroup = new THREE.Group(), lidGroup = new THREE.Group(), posts = new THREE.Group(), snaps = new THREE.Group(), wires = new THREE.Group();
{ // bas du boîtier : fond + 4 parois (ouverture USB côté gauche, 10 trous côté avant)
  const wallMat = mat.box;
  const base = box(BOX.w, BOX.wall, BOX.d, wallMat); base.position.set(0, floorY-BOX.wall/2, 0);
  const wallH = BOX.h - BOX.wall*2 ;
  const midY = floorY + wallH/2 - 0.0;
  const wBack = box(BOX.w, wallH, BOX.wall, wallMat); wBack.position.set(0, midY, -BOX.d/2+BOX.wall/2);
  const wFront = box(BOX.w, wallH, BOX.wall, wallMat); wFront.position.set(0, midY, BOX.d/2-BOX.wall/2);
  const wLeft = box(BOX.wall, wallH, BOX.d, wallMat); wLeft.position.set(-BOX.w/2+BOX.wall/2, midY, 0);
  const wRight = box(BOX.wall, wallH, BOX.d, wallMat); wRight.position.set(BOX.w/2-BOX.wall/2, midY, 0);
  for (const m of [base,wBack,wFront,wLeft,wRight]) { boxGroup.add(m); const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({color:mat.boxEdge,transparent:true,opacity:.5})); e.position.copy(m.position); boxGroup.add(e); tag(m,'Boîtier ABS (indicatif 120 × 120 × 50 mm)'); }
  // couvercle
  const lid = box(BOX.w, BOX.wall, BOX.d, wallMat); lid.position.set(0, floorY + wallH + BOX.wall/2, 0);
  lidGroup.add(lid); const e = new THREE.LineSegments(new THREE.EdgesGeometry(lid.geometry), new THREE.LineBasicMaterial({color:mat.boxEdge,transparent:true,opacity:.6})); e.position.copy(lid.position); lidGroup.add(e);
  tag(lid,'Couvercle');
  // entretoises M3 sous les 4 trous
  for (const [hx,hy] of [[53.5,146.5],[146.5,146.5],[146.5,53.5],[110.5,53.5]]) {
    const s = cyl(3, STAND, mat.post, 6); s.position.set(hx-cx, floorY+STAND/2, hy-cy); posts.add(tag(s,'Entretoise M3 de 6 mm'));
    const v = cyl(1.5, STAND+BOARD_T+2, mat.silver, 12); v.position.set(hx-cx, floorY+(STAND+BOARD_T+2)/2, hy-cy); posts.add(v);
  }
  // 10 boutons-pression dorés sur la paroi avant, alignés sur les plots J1..J10
  jx.forEach((x,i)=>{
    const s = cyl(3.6, 3, mat.gold, 24); s.rotation.x = Math.PI/2; s.position.set(x-cx, floorY+STAND+BOARD_T+2.5, BOX.d/2-BOX.wall/2); snaps.add(tag(s, `Bouton-pression ${i+1} (câble patient)`));
    const pts = [jPads[i].clone().add(new THREE.Vector3(0,.5,0)), new THREE.Vector3(x-cx, jPads[i].y+3, jPads[i].z+5), s.position.clone()];
    wires.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.CatmullRomCurve3(pts).getPoints(16)), new THREE.LineBasicMaterial({color:mat.wire})));
  });
  // ouverture USB (liseré sur la paroi gauche, au niveau de l'ESP32)
  const usbHole = box(.6, 4, 9, M(0x050607)); usbHole.position.set(-BOX.w/2+BOX.wall+.1, floorY+STAND+BOARD_T+12, 58+12.7+0.0-cy+0.0);
  usbHole.position.z = (58+12.7)-cy; boxGroup.add(tag(usbHole,'Ouverture USB'));
  montage.add(boxGroup, posts, snaps, wires); montage.add(lidGroup);
}

// --- Modes
const state = {mode:'pcb'};
function layout(){
  const explode = +document.getElementById('explode').value/100;
  const mont = state.mode === 'mont';
  montage.visible = mont;
  pcbGroup.position.y = mont ? STAND + BOARD_T + floorY + 0 : 0;   // en mode PCB la carte repose sur le plan
  pcbGroup.position.y = mont ? (floorY + STAND + BOARD_T + explode*30) : 0;
  boxGroup.visible = document.getElementById('showBox').checked;
  lidGroup.visible = document.getElementById('showLid').checked;
  wires.visible = document.getElementById('showWires').checked;
  lidGroup.position.y = explode*90;
  posts.position.y = 0; snaps.position.y = 0; boxGroup.position.y = 0;
  wires.position.y = 0;
}
function setMode(m){ state.mode = m; document.getElementById('bPcb').classList.toggle('on', m==='pcb'); document.getElementById('bMont').classList.toggle('on', m==='mont');
  document.getElementById('optsMont').style.display = m==='mont' ? 'block' : 'none';
  if (m==='pcb') { camera.position.set(110,170,150); controls.target.set(0,5,0); } else { camera.position.set(170,150,210); controls.target.set(0,-5,0); }
  layout(); }
document.getElementById('bPcb').onclick = ()=>setMode('pcb');
document.getElementById('bMont').onclick = ()=>setMode('mont');
for (const id of ['explode','showBox','showLid','showWires']) document.getElementById(id).addEventListener('input', layout);
setMode('pcb');

// --- Info-bulle au survol
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), tip = document.getElementById('tip');
addEventListener('pointermove', e => {
  mouse.set(e.clientX/innerWidth*2-1, -(e.clientY/innerHeight)*2+1);
  ray.setFromCamera(mouse, camera);
  const hits = ray.intersectObjects([pcbGroup, ...(state.mode==='mont' ? [montage] : [])], true).filter(h=>h.object.visible && names.has(h.object));
  if (hits.length) { tip.textContent = names.get(hits[0].object); tip.style.display='block'; tip.style.left=(e.clientX+14)+'px'; tip.style.top=(e.clientY+14)+'px'; } else tip.style.display='none';
});
addEventListener('resize', () => { camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const autoBox = document.getElementById('auto');
(function loop(){ controls.autoRotate = autoBox.checked; controls.autoRotateSpeed = 1.5; controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); })();
