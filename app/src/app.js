"use strict";
/* Simulateur ECG 12 dérivations — moteur de signal, liaison boîtier, affichage.
   Convention : le générateur produit 8 dérivations indépendantes
   [I, II, V1..V6] en mV ; on en déduit les potentiels d'électrodes
   (RA = référence 0) : LA = I, LL = II, Vk = Vk + (I+II)/3. */

const FS = 500;
const TARGET_LEVEL = 800;
const LEADS = ['I', 'II', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

const P = {
  src: 'synth', rhythm: 'sinus', morph: 'normal', hr: 72, ratio: 4, vfType: 'coarse', pvc: 0,
  wave: 'square', freq: 0.5, pulseHr: 60, amp: 1,
  noise: 0, lineHz: 50, wander: 0, emg: 0, swapArms: false, motion: false,
  stZone: 'none', stMm: 2,
  k1: 236, k2: 221,
};
/* Sus-décalage ST réglable : part de la hauteur demandée sur [I, II, V1..V6].
   inférieur : II = III = aVF = niveau, miroir aVL = -½ ; latéral : I = aVL = V5 = V6 = niveau, miroir III = -1. */
const ST_ZONE = { ant: [0, 0, 1, 1, 1, 1, 0, 0], inf: [0, 1, 0, 0, 0, 0, 0, 0], lat: [1, 0, 0, 0, 0, 0, 1, 1] };
const ST_ZONE_TXT = { ant: 'antérieur (V1 à V4)', inf: 'inférieur (II, III, aVF ; miroir en aVL)', lat: 'latéral (I, aVL, V5, V6 ; miroir en III)' };
const stActive = () => P.stZone !== 'none' && P.stMm > 0 && ['sinus', 'bav1', 'af', 'flutter'].includes(P.rhythm);
const HR_DEFAULT = { sinus: 72, af: 95, bav1: 65, bav3: 35, paced: 70, vt: 180 };

/* ---------------- Modèle vectoriel (dipôle cardiaque) ----------------
   x = gauche, y = bas, z = avant. Les dérivations sont des projections. */
const PREC_GAIN = 1.8;
const VDIR = [
  [-0.55, 0.10, 0.83], [-0.20, 0.10, 0.98], [0.20, 0.15, 0.97],
  [0.50, 0.20, 0.84], [0.80, 0.15, 0.58], [0.95, 0.10, 0.30],
];
function project(x, y, z, out) {
  out[0] = x;
  out[1] = 0.5 * x + 0.866 * y;
  for (let i = 0; i < 6; i++) {
    const d = VDIR[i];
    out[2 + i] = PREC_GAIN * (d[0] * x + d[1] * y + d[2] * z);
  }
  return out;
}
const sc = (v, a) => [v[0] * a, v[1] * a, v[2] * a];
const W = {
  P:     sc([0.5, 0.8, 0.15], 0.18),
  Q:     sc([-0.3, 0.0, 0.5], 0.35),
  R:     sc([0.75, 0.55, -0.1], 1.2),
  S:     sc([-0.3, -0.2, -0.5], 0.5),
  T:     sc([0.6, 0.6, 0.35], 0.3),
  Tinv:  sc([-0.7, 0.1, -0.2], 0.3),
  stAnt: sc([-0.1, 0.0, 1.0], 0.25),
  stInf: sc([0.0, 1.0, 0.1], 0.2),
  stDep: sc([0.5, 0.5, 0.4], -0.12),
  V1:    sc([-0.3, -0.7, 0.6], 1.2),
  V2:    sc([0.5, 0.4, -0.6], 0.6),
  VT:    sc([0.3, 0.6, -0.5], 0.4),
  PM1:   sc([0.6, -0.5, -0.6], 1.1),   // complexe stimulé (aspect BBG)
  PM2:   sc([0.3, 0.2, -0.4], 0.5),
  PMT:   sc([-0.5, 0.3, 0.4], 0.35),
  F:     [-0.2, 0.3, 0.9],             // ondes f de FA
  FL:    [0.0, 1.0, 0.3],              // flutter
  FV1:   [0.6, 0.6, 0.5],
  FV2:   [-0.5, 0.4, 0.7],
  SPIKE: [0.3, 0.9, 0.3],
};

class Gen {
  constructor() { this.t = 0; this.out = new Float64Array(8); this.reset(); }
  reset() {
    this.comps = []; this.spikes = []; this.stWin = [];
    this.nextBeat = this.t + 0.3; this.nextP = this.t + 0.15; this.beatCount = 0;
    this.vfPhase = 0; this.recPos = 0; this.motionUntil = 0; this.motionAmp = [0, 0, 0];
  }
  g(mu, s, v) { this.comps.push({ mu, s, v, end: mu + 5 * s }); }

  sinusBeat(T, rr, opt = {}) {
    const r = Math.min(Math.max(rr, 0.2), 2);
    const qt = 0.4 * Math.sqrt(Math.min(r, 1.5));
    const pr = opt.pr || Math.min(0.16, 0.25 * r + 0.06);
    if (!opt.noP) this.g(T - pr, 0.022, W.P);
    this.g(T - 0.022, 0.007, W.Q);
    this.g(T, 0.011, W.R);
    this.g(T + 0.025, 0.010, W.S);
    const tMu = T + 0.62 * qt, tS = 0.11 * qt;
    switch (P.morph) {
      case 'stAnt': this.g(T + 0.1, 0.05, W.stAnt); this.g(T + 0.2 * qt + 0.1, 0.06, W.stAnt); break;
      case 'stInf': this.g(T + 0.1, 0.05, W.stInf); this.g(T + 0.2 * qt + 0.1, 0.06, W.stInf); break;
      case 'stDep': this.g(T + 0.1, 0.045, W.stDep); break;
    }
    this.g(tMu, tS, P.morph === 'tInv' ? W.Tinv : W.T);
    // palier ST : monte à la fin du QRS, reste plat (mesure à J+60 ms), puis se fond dans l'onde T
    const flatEnd = Math.max(T + 0.115, tMu - 0.5 * tS);
    this.stWin.push({ a: T + 0.028, b: T + 0.05, c: flatEnd, d: Math.max(flatEnd + 0.04, tMu + tS) });
  }
  stEnvelope(t) {
    while (this.stWin.length && this.stWin[0].d < t) this.stWin.shift();
    let e = 0;
    for (const w of this.stWin) {
      if (t <= w.a || t >= w.d) continue;
      const x = t < w.b ? (t - w.a) / (w.b - w.a) : t > w.c ? (w.d - t) / (w.d - w.c) : 1;
      e = Math.max(e, 0.5 - 0.5 * Math.cos(Math.PI * x));
    }
    return e;
  }
  ventBeat(T, rr, paced = false) {
    const r = Math.min(Math.max(rr, 0.25), 2);
    if (paced) {
      this.spikes.push(T - 0.012);
      this.g(T + 0.02, 0.035, W.PM1); this.g(T + 0.09, 0.03, W.PM2); this.g(T + 0.22 + 0.12 * r, 0.06, W.PMT);
    } else {
      this.g(T, 0.032, W.V1); this.g(T + 0.065, 0.03, W.V2); this.g(T + 0.2 + 0.12 * r, 0.06, W.VT);
    }
  }
  schedule(h) {
    const rr = 60 / P.hr;
    switch (P.rhythm) {
      case 'sinus': case 'bav1':
        while (this.nextBeat < h) {
          this.beatCount++;
          if (P.pvc > 0 && this.beatCount % P.pvc === 0) {
            this.ventBeat(this.nextBeat - 0.35 * rr, rr);
            this.nextBeat += 2 * rr;
          } else {
            this.sinusBeat(this.nextBeat, rr, P.rhythm === 'bav1' ? { pr: 0.30 } : {});
            this.nextBeat += rr;
          }
        }
        break;
      case 'af':
        while (this.nextBeat < h) {
          const r = rr * (0.6 + 0.8 * Math.random());
          this.sinusBeat(this.nextBeat, r, { noP: true }); this.nextBeat += r;
        }
        break;
      case 'flutter':
        while (this.nextBeat < h) { const r = 0.2 * P.ratio; this.sinusBeat(this.nextBeat, r, { noP: true }); this.nextBeat += r; }
        break;
      case 'bav3':
        while (this.nextP < h) { this.g(this.nextP, 0.022, W.P); this.nextP += 0.8; }
        while (this.nextBeat < h) { this.ventBeat(this.nextBeat, rr); this.nextBeat += rr; }
        break;
      case 'paced':
        while (this.nextBeat < h) { this.ventBeat(this.nextBeat, rr, true); this.nextBeat += rr; }
        break;
      case 'vt':
        while (this.nextBeat < h) { this.ventBeat(this.nextBeat, rr); this.nextBeat += rr; }
        break;
    }
  }
  synth(t) {
    this.schedule(t + 1.5);
    let x = 0, y = 0, z = 0;
    const keep = [];
    for (const c of this.comps) {
      if (c.end < t) continue;
      keep.push(c);
      const d = (t - c.mu) / c.s;
      if (d > -5) { const e = Math.exp(-0.5 * d * d); x += c.v[0] * e; y += c.v[1] * e; z += c.v[2] * e; }
    }
    this.comps = keep;
    let b = 0, bv = null;
    switch (P.rhythm) {
      case 'af':
        b = 0.06 * (Math.sin(2 * Math.PI * 5.3 * t) + 0.7 * Math.sin(2 * Math.PI * 6.7 * t + 1) + 0.5 * Math.sin(2 * Math.PI * 4.1 * t + 2));
        bv = W.F; break;
      case 'flutter': {
        const ph = (t / 0.2) % 1;
        b = -0.25 * (ph < 0.75 ? ph / 0.75 : (1 - ph) / 0.25) + 0.12; bv = W.FL; break;
      }
      case 'vf': {
        const a = P.vfType === 'coarse' ? 0.7 : 0.2;
        const env = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.4 * t);
        this.vfPhase += 2 * Math.PI * (5 + 1.2 * Math.sin(2 * Math.PI * 0.27 * t)) / FS;
        const s1 = a * env * Math.sin(this.vfPhase), s2 = a * env * 0.5 * Math.sin(1.7 * this.vfPhase + 0.5);
        x += W.FV1[0] * s1 + W.FV2[0] * s2; y += W.FV1[1] * s1 + W.FV2[1] * s2; z += W.FV1[2] * s1 + W.FV2[2] * s2;
        break;
      }
    }
    if (bv) { x += bv[0] * b; y += bv[1] * b; z += bv[2] * b; }
    project(x, y, z, this.out);
    for (let i = 0; i < 8; i++) this.out[i] *= P.amp;
    // sus-décalage réglable : ajouté après le réglage d'amplitude, pour rester exact en mm
    const st = this.stEnvelope(t);
    if (st && stActive()) { const z0 = ST_ZONE[P.stZone], v = st * P.stMm / 10; for (let i = 0; i < 8; i++) this.out[i] += z0[i] * v; }
    // impulsion de stimulation (1 échantillon = 2 ms)
    if (this.spikes.length) {
      while (this.spikes.length && this.spikes[0] < t - 1 / FS) this.spikes.shift();
      if (this.spikes.length && this.spikes[0] <= t) {
        const sp = project(W.SPIKE[0] * 2.5, W.SPIKE[1] * 2.5, W.SPIKE[2] * 2.5, new Float64Array(8));
        for (let i = 0; i < 8; i++) this.out[i] += sp[i] / PREC_GAIN * (i < 2 ? 1 : 0.6);
        this.spikes.shift();
      }
    }
    return this.out;
  }
  test(t) {
    const A = P.amp; let v;
    switch (P.wave) {
      case 'square': v = ((t * P.freq) % 1) < 0.5 ? A : 0; break;
      case 'sine': v = (A / 2) * Math.sin(2 * Math.PI * P.freq * t); break;
      case 'tri': { const ph = (t * P.freq) % 1; v = A * (ph < 0.5 ? 2 * ph - 0.5 : 1.5 - 2 * ph); break; }
      case 'pulse': v = (t % (60 / P.pulseHr)) < 0.1 ? A : 0; break;
    }
    this.out.fill(v);   // I = II = V1..V6 = v  (III = 0)
    return this.out;
  }
  rec() {
    const r = REC;
    if (!r) { this.out.fill(0); return this.out; }
    const i = this.recPos;
    for (let k = 0; k < 8; k++) this.out[k] = r.leads[k][i] * P.amp;
    this.recPos = (i + 1) % r.n;
    return this.out;
  }
  next() {
    const t = (this.t += 1 / FS);
    if (P.src === 'synth') return this.synth(t);
    if (P.src === 'test') return this.test(t);
    return this.rec();
  }
}
const gen = new Gen();

/* ---------------- Dérivations -> électrodes + conditions réelles ---------------- */
const EL = new Float64Array(8);      // LA, LL, V1..V6 (par rapport à RA)
let motionT = 0;
function electrodes(L, t) {
  const wct = (L[0] + L[1]) / 3;
  EL[0] = L[0]; EL[1] = L[1];
  for (let i = 0; i < 6; i++) EL[2 + i] = L[2 + i] + wct;
  if (P.swapArms) {                  // RA et LA permutés : nouvelle référence = ancien LA
    const la = EL[0];
    EL[0] = -la;
    for (let i = 1; i < 8; i++) EL[i] -= la;
  }
  if (P.noise) { const n = P.noise * Math.sin(2 * Math.PI * P.lineHz * t); for (let i = 0; i < 8; i++) EL[i] += n * (i < 2 ? 1 : 0.85 + 0.03 * i); }
  if (P.wander) for (let i = 0; i < 8; i++) EL[i] += P.wander * (0.4 + 0.08 * i) * Math.sin(2 * Math.PI * 0.3 * t + i * 0.7);
  if (P.emg) for (let i = 0; i < 8; i++) EL[i] += P.emg * (Math.random() * 2 - 1) * (i < 2 ? 1.2 : 0.7);
  if (P.motion) {
    if (t > motionT) { motionT = t + 2 + Math.random() * 6; gen.motionUntil = t + 0.4 + Math.random() * 0.6; gen.motionAmp = [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]; }
    if (t < gen.motionUntil) {
      const ph = 1 - (gen.motionUntil - t) / 1.0;
      const m = 1.5 * Math.sin(Math.PI * Math.min(ph * 2, 1)) * gen.motionAmp[0];
      EL[0] += m; EL[1] += m * gen.motionAmp[1];
      for (let i = 2; i < 8; i++) EL[i] += m * gen.motionAmp[2] * 0.5;
    }
  }
  return EL;
}
// 12 dérivations vues par l'ECG à partir des électrodes
function twelve(E, out) {
  const la = E[0], ll = E[1], wct = (la + ll) / 3;
  out[0] = la; out[1] = ll; out[2] = ll - la;
  out[3] = -(la + ll) / 2; out[4] = la - ll / 2; out[5] = ll - la / 2;
  for (let i = 0; i < 6; i++) out[6 + i] = E[2 + i] - wct;
  return out;
}

/* ---------------- Liaison série ---------------- */
let port = null, writer = null, reader = null, box = 'none', deviceLevel = 0, underruns = 0, writing = false, mcpInfo = '';
let clipCount = 0;
// Points d'écoute de la liaison, remplis par monitor.js
const TAP = { rx() {}, tx() {}, skip() {}, ev() {} };

function dac8(mv) { let c = Math.round(128 + (mv * P.k1 / 1000) / 3.3 * 255); if (c < 0 || c > 255) { clipCount++; c = c < 0 ? 0 : 255; } return c; }
function dac12(mv) { let c = Math.round(2048 + (mv * P.k2 / 1000) / 3.3 * 4095); if (c < 0 || c > 4095) { clipCount++; c = c < 0 ? 0 : 4095; } return c; }

async function openAt(baud, re, timeout) {
  await port.open({ baudRate: baud, bufferSize: 65536 });
  reader = port.readable.getReader();
  const dec = new TextDecoder(); let buf = '';
  const deadline = performance.now() + timeout;
  let found = null;
  while (!found && performance.now() < deadline) {
    const r = await Promise.race([reader.read(), new Promise(res => setTimeout(() => res({ timeout: true }), 300))]);
    if (r.timeout) continue;
    if (r.done) break;
    buf += dec.decode(r.value, { stream: true });
    const m = re.exec(buf); if (m) found = m;
    if (buf.length > 4000) buf = buf.slice(-1000);
  }
  if (!found) { try { await reader.cancel(); } catch {} reader.releaseLock(); await port.close(); return false; }
  return true;
}
async function connect() {
  if (box !== 'none') return disconnect();
  if (!('serial' in navigator)) { alert('Port série indisponible.'); return; }
  try {
    setStatus('Recherche du boîtier…');
    port = await navigator.serial.requestPort();
    TAP.ev('Port choisi, recherche du boîtier…');
    if (await openAt(921600, /B2:\d+/, 3500)) box = 'v2';
    else if (await openAt(115200, /B:\d+/, 3500)) box = 'v1';
    else { port = null; setStatus(); TAP.ev('Aucune réponse du boîtier sur ce port'); alert("Aucun boîtier simulateur n'a répondu sur ce port.\nVérifie que le firmware est bien téléversé et que le moniteur série Arduino est fermé."); return; }
    writer = port.writable.getWriter();
    deviceLevel = 0; TAP.ev(box === 'v2' ? 'Connecté : boîtier 12 dérivations, 921600 bauds' : 'Connecté : boîtier 1 voie, 115200 bauds'); readLoop(); refresh();
  } catch (e) { port = null; box = 'none'; setStatus(); TAP.ev('Connexion impossible : ' + e.message); if (e.name !== 'NotFoundError') alert('Connexion impossible : ' + e.message); }
}
async function disconnect() {
  box = 'none';
  try { await reader.cancel(); } catch {}
  try { reader.releaseLock(); } catch {}
  try { writer.releaseLock(); } catch {}
  try { await port.close(); } catch {}
  port = writer = reader = null; TAP.ev('Déconnecté'); refresh();
}
async function readLoop() {
  const dec = new TextDecoder(); let buf = '';
  try {
    while (box !== 'none') {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        TAP.rx(line);
        const m = /^B2?:(\d+)\s+U:(\d+)(?:\s+A:(\w+)\s+B:(\w+))?/.exec(line);
        if (m) { deviceLevel = +m[1]; underruns = +m[2]; if (m[3]) mcpInfo = `MCP4728 : bus A ${m[3] === '00' ? 'absent ⚠' : '0x' + m[3]}, bus B ${m[4] === '00' ? 'absent ⚠' : '0x' + m[4]}`; }
      }
    }
  } catch (e) { console.warn(e); }
  if (box !== 'none') { await disconnect(); alert('Boîtier déconnecté.'); }
}

/* ---------------- Pompe temps réel ---------------- */
let running = true, lastPump = performance.now(), frac = 0;
const view = [];          // file d'affichage : Float32Array(12) par échantillon
const L12 = new Float64Array(12);
function pump() {
  const now = performance.now();
  const dt = Math.min(now - lastPump, 2000); lastPump = now;
  if (!running) return;
  let n;
  if (box !== 'none') {
    n = Math.round(dt * FS / 1000 + (TARGET_LEVEL - deviceLevel) * 0.15);
    n = Math.max(0, Math.min(n, 600));
    deviceLevel += n - dt * FS / 1000;
  } else { frac += dt * FS / 1000; n = Math.floor(frac); frac -= n; }
  if (!n) return;
  const frame = box === 'v2' ? 17 : 1;
  const bytes = new Uint8Array(n * frame);
  for (let s = 0; s < n; s++) {
    const L = gen.next();
    const E = electrodes(L, gen.t);
    if (box === 'v2') {
      const o = s * 17; bytes[o] = 0xFF;
      for (let c = 0; c < 8; c++) { const v = dac12(E[c]); bytes[o + 1 + 2 * c] = v >> 6; bytes[o + 2 + 2 * c] = v & 63; }
    } else if (box === 'v1') bytes[s] = dac8(E[1]);
    view.push(Float32Array.from(twelve(E, L12)));
  }
  if (view.length > FS * 5) view.splice(0, view.length - FS * 5);
  if (box !== 'none' && writer && !writing) {
    writing = true;
    writer.write(bytes).then(() => TAP.tx(bytes, box)).catch(e => { console.warn(e); TAP.ev('Erreur d\'envoi : ' + e.message); }).finally(() => writing = false);
  } else if (box !== 'none') TAP.skip();
}
setInterval(pump, 20);

/* ---------------- Affichage 12 dérivations ---------------- */
const NAMES = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
const LAYOUT = [[0, 3, 6, 9], [1, 4, 7, 10], [2, 5, 8, 11]];   // disposition standard 3x4
const PX_MM = 4, ROW_H = 140, H = ROW_H * 4, BASE = 82;   // BASE : ligne de base sous le titre, place pour ±1,5 mV
const cv = document.getElementById('screen'), ctx = cv.getContext('2d');
let bg = null, xs = 0, xl = 0, prevY = null, prevStrip = null, lastDraw = performance.now(), drawFrac = 0;
function buildBg() {
  const w = cv.clientWidth || 1000; cv.width = w; cv.height = H;
  bg = document.createElement('canvas'); bg.width = w; bg.height = H;
  const b = bg.getContext('2d');
  b.fillStyle = '#000'; b.fillRect(0, 0, w, H);
  for (let px = 0; px < w; px += PX_MM) { b.fillStyle = (px / PX_MM) % 5 ? '#11241a' : '#25503a'; b.fillRect(px, 0, 1, H); }
  for (let py = 0; py < H; py += PX_MM) { b.fillStyle = (py / PX_MM) % 5 ? '#11241a' : '#25503a'; b.fillRect(0, py, w, 1); }
  b.fillStyle = '#7fd6a4'; b.font = '12px Segoe UI';
  const cw = w / 4;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) b.fillText(NAMES[LAYOUT[r][c]], c * cw + 6, r * ROW_H + 16);
  b.fillText('II (rythme)', 6, 3 * ROW_H + 16);
  b.fillStyle = '#25503a'; for (let c = 1; c < 4; c++) b.fillRect(c * cw, 0, 2, 3 * ROW_H);
  b.fillRect(0, 3 * ROW_H, w, 2);
  ctx.drawImage(bg, 0, 0); xs = xl = 0; prevY = null; prevStrip = null;
}
function draw() {
  const now = performance.now();
  drawFrac += (now - lastDraw) * FS / 1000; lastDraw = now;
  let n = Math.floor(drawFrac); drawFrac -= n;
  if (view.length > FS * 2.5) n += 2;
  n = Math.min(n, view.length);
  const speed = +document.getElementById('speed').value, gain = +document.getElementById('gain').value;
  const px = speed * PX_MM / FS, k = gain * PX_MM, w = cv.width, cw = w / 4;
  ctx.strokeStyle = '#3cf08a'; ctx.lineWidth = 1.4;
  for (let s = 0; s < n; s++) {
    const v = view.shift();
    const nxs = xs + px, nxl = xl + px;
    const ys = [];
    ctx.beginPath();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
      const x0 = c * cw, idx = LAYOUT[r][c], y = r * ROW_H + BASE - v[idx] * k;
      ys.push(y);
      const ex = Math.floor(x0 + xs) + 3, ew = Math.min(10, Math.floor(x0 + cw) - ex - 1);
      if (ew > 0) ctx.drawImage(bg, ex, r * ROW_H + 20, ew, ROW_H - 20, ex, r * ROW_H + 20, ew, ROW_H - 20);
      if (prevY) { ctx.moveTo(x0 + xs, Math.max(r * ROW_H + 20, Math.min((r + 1) * ROW_H - 2, prevY[ys.length - 1]))); ctx.lineTo(x0 + nxs, Math.max(r * ROW_H + 20, Math.min((r + 1) * ROW_H - 2, y))); }
    }
    const ysl = Math.max(3 * ROW_H + 20, Math.min(H - 2, 3 * ROW_H + BASE - v[1] * k));   // jamais dans la zone du titre
    const exl = Math.floor(xl) + 3; ctx.drawImage(bg, exl, 3 * ROW_H + 20, 10, ROW_H - 20, exl, 3 * ROW_H + 20, 10, ROW_H - 20);
    if (prevStrip !== null) { ctx.moveTo(xl, prevStrip); ctx.lineTo(nxl, ysl); }
    ctx.stroke();
    prevY = ys; prevStrip = ysl; xs = nxs; xl = nxl;
    if (xs >= cw - 2) {
      xs = 0; prevY = null;
      for (let c = 0; c < 4; c++) { const x0 = Math.floor(c * cw) + 1; ctx.drawImage(bg, x0, 20, 14, 3 * ROW_H - 20, x0, 20, 14, 3 * ROW_H - 20); }
    }
    if (xl >= w - 2) { xl = 0; prevStrip = null; ctx.drawImage(bg, 0, 3 * ROW_H + 20, 14, ROW_H - 20, 0, 3 * ROW_H + 20, 14, ROW_H - 20); }
  }
  requestAnimationFrame(draw);
}
window.addEventListener('resize', buildBg);

/* ---------------- Lecture WFDB (PhysioNet) ---------------- */
let REC = null, PTBXL = null;
function parseHea(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#'));
  const h = lines[0].trim().split(/\s+/);
  if (h[0].includes('/')) throw new Error('Enregistrements multi-segments non gérés.');
  const nsig = +h[1], fs = parseFloat(h[2]) || 250, nsamp = +h[3] || 0;
  const sigs = [];
  for (let i = 1; i <= nsig; i++) {
    const t = lines[i].trim().split(/\s+/);
    const fmt = parseInt(t[1]);
    let gain = 200, base = null, units = 'mV';
    const gm = /^([\d.eE+-]+)(?:\(([-\d]+)\))?(?:\/(\S+))?/.exec(t[2] || '');
    if (gm) { gain = parseFloat(gm[1]) || 200; if (gm[2] !== undefined) base = +gm[2]; if (gm[3]) units = gm[3]; }
    const zero = t[4] !== undefined ? +t[4] : 0;
    sigs.push({ file: t[0], fmt, gain, base: base ?? zero, units, name: (t.slice(8).join(' ') || `sig${i}`).trim() });
  }
  return { name: h[0], nsig, fs, nsamp, sigs };
}
function readDat(hea, buf) {
  const fmt = hea.sigs[0].fmt, ns = hea.nsig, dv = new DataView(buf);
  let n, raw = hea.sigs.map(() => null);
  if (fmt === 16) {
    n = Math.floor(buf.byteLength / 2 / ns);
    raw = hea.sigs.map(() => new Int16Array(n));
    for (let i = 0; i < n; i++) for (let s = 0; s < ns; s++) raw[s][i] = dv.getInt16((i * ns + s) * 2, true);
  } else if (fmt === 212) {
    const total = Math.floor(buf.byteLength / 3) * 2; n = Math.floor(total / ns);
    raw = hea.sigs.map(() => new Int16Array(n));
    const u8 = new Uint8Array(buf); let k = 0;
    const push = v => { if (v & 0x800) v -= 0x1000; const s = k % ns, i = (k / ns) | 0; if (i < n) raw[s][i] = v; k++; };
    for (let p = 0; p + 2 < u8.length; p += 3) { push(u8[p] | ((u8[p + 1] & 0x0F) << 8)); push(u8[p + 2] | ((u8[p + 1] & 0xF0) << 4)); }
  } else throw new Error(`Format WFDB ${fmt} non géré (seuls 16 et 212 le sont).`);
  if (hea.nsamp && hea.nsamp < n) n = hea.nsamp;
  return hea.sigs.map((s, j) => {
    const f = new Float32Array(n), div = s.gain * (/^u/i.test(s.units) ? 1000 : 1);
    for (let i = 0; i < n; i++) f[i] = (raw[j][i] - s.base) / div;
    return f;
  });
}
function resample(x, fsIn) {
  if (Math.abs(fsIn - FS) < 0.01) return x;
  const n = Math.floor(x.length * FS / fsIn), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const p = i * fsIn / FS, j = Math.floor(p), f = p - j; y[i] = x[j] * (1 - f) + (x[Math.min(j + 1, x.length - 1)]) * f; }
  return y;
}
function buildRecord(hea, sigs) {
  const by = {};
  hea.sigs.forEach((s, i) => { let nm = s.name.toUpperCase().replace(/^MLII$/, 'II').replace(/^ML/, ''); by[nm] = resample(sigs[i], hea.fs); });
  const n = Math.min(...Object.values(by).map(a => a.length));
  const z = () => new Float32Array(n);
  let I = by.I, II = by.II;
  if (!I && II && by.III) { I = z(); for (let i = 0; i < n; i++) I[i] = II[i] - by.III[i]; }
  if (!II && I && by.III) { II = z(); for (let i = 0; i < n; i++) II[i] = I[i] + by.III[i]; }
  const first = Object.values(by)[0];
  let partial = false;
  if (!II) { II = first; partial = true; }
  if (!I) { I = z(); for (let i = 0; i < n; i++) I[i] = II[i] * 0.5; partial = true; }
  const V = [1, 2, 3, 4, 5, 6].map(k => by['V' + k] || null);
  const anyV = V.find(v => v);
  if (V.some(v => !v)) partial = true;
  const leads = [I, II, ...V.map(v => v || anyV || II)].map(a => a.subarray(0, n));
  // retrait de la composante continue (moyenne) par dérivation
  for (const a of leads) { let m = 0; for (let i = 0; i < n; i++) m += a[i]; m /= n; for (let i = 0; i < n; i++) a[i] -= m; }
  return { name: hea.name, n, fsIn: hea.fs, dur: n / FS, names: hea.sigs.map(s => s.name), partial, leads };
}
const SCP = {
  NORM: 'ECG normal', SR: 'rythme sinusal', AFIB: 'fibrillation auriculaire', AFLT: 'flutter auriculaire', STACH: 'tachycardie sinusale',
  SBRAD: 'bradycardie sinusale', SARRH: 'arythmie sinusale', PVC: 'extrasystoles ventriculaires', PAC: 'extrasystoles auriculaires',
  '1AVB': 'BAV 1er degré', '2AVB': 'BAV 2e degré', '3AVB': 'BAV 3e degré', CLBBB: 'bloc de branche gauche complet', CRBBB: 'bloc de branche droit complet',
  IRBBB: 'bloc de branche droit incomplet', ILBBB: 'BBG incomplet', LAFB: 'hémibloc antérieur gauche', LPFB: 'hémibloc postérieur gauche',
  LVH: 'hypertrophie ventriculaire gauche', RVH: 'hypertrophie ventriculaire droite', IMI: 'infarctus inférieur', ASMI: 'infarctus antéroseptal',
  AMI: 'infarctus antérieur', ALMI: 'infarctus antérolatéral', LMI: 'infarctus latéral', ILMI: 'infarctus inférolatéral', PMI: 'infarctus postérieur',
  ISC_: 'ischémie', NDT: 'anomalies non spécifiques de T', NST_: 'anomalies non spécifiques de ST', LAO_LAE: 'hypertrophie auriculaire gauche',
  WPW: 'Wolff-Parkinson-White', PACE: 'rythme électro-entraîné', LNGQT: 'QT long', ABQRS: 'QRS anormal', LOWT: 'ondes T de bas voltage',
  INVT: 'ondes T inversées', STD_: 'sous-décalage ST', STE_: 'sus-décalage ST', SVTAC: 'tachycardie supraventriculaire', PSVT: 'TSV paroxystique',
};
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function ptbLookup(name) {
  if (!PTBXL) return null;
  const { head, rows } = PTBXL;
  const iHr = head.indexOf('filename_hr'), iLr = head.indexOf('filename_lr');
  const r = rows.find(r => (r[iHr] || '').endsWith('/' + name) || (r[iLr] || '').endsWith('/' + name));
  if (!r) return null;
  const get = k => r[head.indexOf(k)];
  const codes = {};
  for (const m of (get('scp_codes') || '').matchAll(/'([^']+)':\s*([\d.]+)/g)) codes[m[1]] = +m[2];
  return { age: get('age'), sex: get('sex') === '1' ? 'F' : 'H', codes, report: get('report') };
}
async function loadFiles(files) {
  const byName = {};
  for (const f of files) byName[f.name.toLowerCase()] = f;
  const csv = files.find(f => /\.csv$/i.test(f.name));
  if (csv) {
    const rows = parseCsv(await csv.text());
    PTBXL = { head: rows[0], rows: rows.slice(1) };
  }
  const heaF = files.find(f => /\.hea$/i.test(f.name));
  if (!heaF) { if (csv) refresh(); else alert('Sélectionne un fichier .hea et son .dat.'); return; }
  try {
    const hea = parseHea(await heaF.text());
    const datF = byName[hea.sigs[0].file.toLowerCase()];
    if (!datF) throw new Error(`Fichier ${hea.sigs[0].file} manquant : sélectionne-le avec le .hea.`);
    const sigs = readDat(hea, await datF.arrayBuffer());
    REC = buildRecord(hea, sigs);
    P.src = 'rec'; P.amp = 1; gen.reset(); syncControls();
  } catch (e) { alert('Lecture impossible : ' + e.message); }
}

/* ---------------- Interface ---------------- */
const $ = id => document.getElementById(id);
const fmt = (v, d = 2) => (+v).toFixed(d).replace('.', ',');
function setStatus(msg) {
  $('dot').className = 'dot' + (box !== 'none' ? ' on' : '');
  $('statusTxt').textContent = msg || (box === 'v2' ? 'Boîtier 12 dérivations connecté' : box === 'v1' ? 'Boîtier 1 voie connecté (D2 seule)' : 'Mode démo — aucun boîtier');
  $('btnConnect').textContent = box !== 'none' ? 'Déconnecter' : 'Connecter le boîtier';
}
function leadTable(vals) {
  return `<table><thead><tr>${NAMES.map(n => `<th>${n}</th>`).join('')}</tr></thead><tbody><tr>${vals.map(v => `<td>${fmt(v)}</td>`).join('')}</tr></tbody></table>`;
}
function expectText() {
  const hr = Math.round(P.hr), sw = P.swapArms ? '<br>⚠ <b>Inversion RA/LA active</b> : l\'ECG doit afficher I négatif (P, QRS et T inversés en I et aVL), II et III échangés, et idéalement signaler une <b>inversion d\'électrodes</b>.' : '';
  if (P.src === 'test') {
    const a = fmt(P.amp);
    const body = {
      square: `Créneau 0 → <b>${a} mV</b> à ${P.freq} Hz sur I, II et V1–V6 (III ≈ 0). À 10 mm/mV le front doit mesurer <b>${fmt(P.amp * 10, 1)} mm</b>. À 0,05–0,125 Hz on observe la décroissance due au filtre passe-haut (constante de temps ≥ 3,2 s).`,
      sine: `Sinusoïde <b>${a} mV crête-à-crête</b> à ${P.freq} Hz. Compare l'amplitude imprimée à celle mesurée à 10 Hz pour la réponse en fréquence.`,
      tri: `Triangle <b>${a} mV crête-à-crête</b> à ${P.freq} Hz : vérifie linéarité et absence d'écrêtage.`,
      pulse: `Impulsions 100 ms toutes les ${fmt(60 / P.pulseHr, 2)} s : <b>${fmt(25 * 60 / P.pulseHr, 1)} mm</b> d'écart à 25 mm/s, FC affichée ≈ <b>${P.pulseHr}</b>.`,
    }[P.wave];
    return body + sw;
  }
  if (P.src === 'rec') {
    if (!REC) return 'Charge un enregistrement réel pour comparer l\'interprétation automatique du SE-601 au diagnostic de référence.';
    const ref = ptbLookup(REC.name);
    let s = `<b>${REC.name}</b> — ${REC.names.length} dérivations, ${REC.fsIn} Hz, ${fmt(REC.dur, 1)} s (lu en boucle).`;
    if (REC.partial) s += `<br><span class="warn">Enregistrement incomplet (${REC.names.join(', ')}) : seules les dérivations présentes sont réalistes.</span>`;
    if (ref) {
      const list = Object.entries(ref.codes).sort((a, b) => b[1] - a[1]).map(([c, p]) => `${SCP[c] || c}${p ? ` (${p} %)` : ''}`).join(', ');
      s += `<br>Patient : ${ref.sex}, ${ref.age} ans.<br>Diagnostic de référence (PTB-XL) : <b>${list}</b>`;
      if (ref.report) s += `<br><span class="small">Compte rendu original : ${ref.report}</span>`;
    } else if (PTBXL) s += '<br><span class="small">Pas trouvé dans ptbxl_database.csv.</span>';
    else s += '<br><span class="small">Ajoute ptbxl_database.csv pour voir le diagnostic de référence.</span>';
    return s + sw;
  }
  const morph = { normal: '', stAnt: ', <b>sus-décalage ST V1–V4</b> (évoque un SCA antérieur)', stInf: ', <b>sus-décalage ST II, III, aVF</b> avec miroir en aVL (SCA inférieur)', stDep: ', <b>sous-décalage ST</b> diffus', tInv: ', <b>ondes T négatives</b> en I, aVL, V5–V6' }[P.morph];
  const r = {
    sinus: `Rythme sinusal, <b>FC ≈ ${hr} bpm</b>${hr > 100 ? ' (tachycardie sinusale)' : hr < 60 ? ' (bradycardie sinusale)' : ''}${P.pvc ? `, <b>ESV 1/${P.pvc}</b>` : ''}`,
    bav1: `Rythme sinusal à ${hr} bpm avec <b>PR = 300 ms → BAV 1er degré</b>`,
    af: `Rythme irrégulier sans onde P, FC moyenne ≈ <b>${hr} bpm</b> → <b>fibrillation auriculaire</b>`,
    flutter: `Ondes F en dents de scie (II, III, aVF, V1), conduction ${P.ratio}:1, <b>FC ≈ ${300 / P.ratio} bpm</b> → <b>flutter</b>`,
    bav3: `P à 75/min dissociées, QRS larges à <b>${hr} bpm</b> → <b>BAV complet</b>`,
    paced: `Spicules de stimulation suivis de QRS larges à <b>${hr} bpm</b> → <b>rythme électro-entraîné</b> (active la détection pacemaker du SE-601)`,
    vt: `QRS larges réguliers sans P, <b>${hr} bpm</b> → <b>tachycardie ventriculaire</b>`,
    vf: 'Activité chaotique sans QRS → <b>fibrillation ventriculaire</b>',
    asys: 'Ligne plate → <b>aucun QRS détecté</b>',
  }[P.rhythm];
  const stTxt = stActive() ? `, <b>sus-décalage ST de ${fmt(P.stMm, 1)} mm</b> (à 10 mm/mV) en ${ST_ZONE_TXT[P.stZone]}. Augmente par pas de 0,5 mm et note la valeur à partir de laquelle l'ECG le signale` : '';
  return r + (['sinus', 'bav1', 'af', 'flutter'].includes(P.rhythm) ? morph : '') + stTxt + '.' + sw;
}
function refresh() {
  setStatus();
  for (const b of document.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.src === P.src);
  $('srcSynth').classList.toggle('hidden', P.src !== 'synth');
  $('srcRec').classList.toggle('hidden', P.src !== 'rec');
  $('srcTest').classList.toggle('hidden', P.src !== 'test');
  const r = P.rhythm;
  $('grpHr').classList.toggle('hidden', ['flutter', 'vf', 'asys'].includes(r));
  $('grpFlutter').classList.toggle('hidden', r !== 'flutter');
  $('grpVf').classList.toggle('hidden', r !== 'vf');
  $('grpPvc').classList.toggle('hidden', r !== 'sinus');
  $('morph').disabled = !['sinus', 'bav1', 'af', 'flutter'].includes(r);
  $('grpSt').classList.toggle('hidden', !['sinus', 'bav1', 'af', 'flutter'].includes(r));
  $('grpStMm').classList.toggle('hidden', P.stZone === 'none');
  $('stVal').textContent = fmt(P.stMm, 1);
  $('grpFreq').classList.toggle('hidden', P.wave === 'pulse');
  $('grpPulse').classList.toggle('hidden', P.wave !== 'pulse');
  $('hrVal').textContent = P.hr; $('freqVal').textContent = P.freq; $('pulseVal').textContent = P.pulseHr;
  $('ampVal').textContent = P.src === 'synth' ? '×' + fmt(P.amp) : P.src === 'rec' ? '×' + fmt(P.amp) : fmt(P.amp) + ' mV';
  $('ampNote').textContent = P.src === 'test' && ['sine', 'tri'].includes(P.wave) ? '(crête-à-crête)' : P.src !== 'test' ? '(1 = taille réelle)' : '';
  $('noiseVal').textContent = fmt(P.noise); $('wanderVal').textContent = fmt(P.wander); $('emgVal').textContent = fmt(P.emg);
  const k = box === 'v1' ? P.k1 : P.k2;
  $('kVal').textContent = fmt(k, 1); $('k').value = k;
  $('rangeVal').textContent = fmt(1650 / k, 1);
  $('boxInfo').textContent = box === 'v1' ? 'Boîtier 1 voie : seule la dérivation II est fidèle.' : box === 'v2' ? ('Boîtier 12 dérivations. ' + mcpInfo) : 'Le rapport ci-dessous s\'applique au boîtier 12 dérivations (221 par défaut).';
  $('expectTxt').innerHTML = expectText();
  if (REC) $('recInfo').textContent = `${REC.name}\n${REC.names.join(' · ')}\n${REC.fsIn} Hz → 500 Hz · ${fmt(REC.dur, 1)} s`;
}
function syncControls() {
  for (const id of ['rhythm', 'morph', 'stZone', 'stMm', 'hr','ratio', 'vfType', 'pvc', 'wave', 'pulseHr', 'amp', 'noise', 'lineHz', 'wander', 'emg']) $(id).value = P[id];
  $('freq').value = String(P.freq); $('swapArms').checked = P.swapArms; $('motion').checked = P.motion;
  refresh();
}
const num = id => e => { P[id] = +e.target.value; refresh(); };
$('rhythm').onchange = e => { P.rhythm = e.target.value; if (HR_DEFAULT[P.rhythm]) P.hr = HR_DEFAULT[P.rhythm]; gen.reset(); syncControls(); };
$('morph').onchange = e => { P.morph = e.target.value; if (P.morph !== 'normal') P.stZone = 'none'; syncControls(); };
$('stZone').onchange = e => { P.stZone = e.target.value; if (P.stZone !== 'none') P.morph = 'normal'; syncControls(); };
$('stMm').oninput = e => { P.stMm = +e.target.value; refresh(); };
$('vfType').onchange = e => { P.vfType = e.target.value; refresh(); };
$('wave').onchange = e => { P.wave = e.target.value; refresh(); };
for (const id of ['hr', 'ratio', 'pvc', 'freq', 'pulseHr', 'amp', 'noise', 'lineHz', 'wander', 'emg']) $(id).addEventListener(['hr', 'pulseHr', 'amp', 'noise', 'wander', 'emg'].includes(id) ? 'input' : 'change', num(id));
$('swapArms').onchange = e => { P.swapArms = e.target.checked; refresh(); };
$('motion').onchange = e => { P.motion = e.target.checked; refresh(); };
$('k').onchange = e => {
  const v = Math.max(10, +e.target.value || 221);
  if (box === 'v1') P.k1 = v; else P.k2 = v;
  try { localStorage.setItem('ecgsim_k', JSON.stringify({ k1: P.k1, k2: P.k2 })); } catch {}
  refresh();
};
for (const b of document.querySelectorAll('.tab')) b.onclick = () => { P.src = b.dataset.src; P.amp = 1; gen.reset(); syncControls(); };
$('btnLoad').onclick = () => $('fileIn').click();
$('fileIn').onchange = e => { loadFiles([...e.target.files]); e.target.value = ''; };
$('btnConnect').onclick = connect;
$('btnRun').onclick = () => { running = !running; $('btnRun').textContent = running ? '⏸ Pause' : '▶ Reprendre'; };

const CLEAN = { noise: 0, wander: 0, emg: 0, swapArms: false, motion: false, pvc: 0, morph: 'normal', stZone: 'none', stMm: 2, amp: 1 };
const PRESETS = [
  ['Étalonnage 1 mV', { src: 'test', wave: 'square', freq: 0.5 }],
  ['Vitesse papier (1/s)', { src: 'test', wave: 'pulse', pulseHr: 60 }],
  ['Passe-haut 0,05 Hz', { src: 'test', wave: 'square', freq: 0.05 }],
  ['Réponse 0,67 Hz', { src: 'test', wave: 'sine', freq: 0.67 }],
  ['Réponse 40 Hz', { src: 'test', wave: 'sine', freq: 40 }],
  ['Réponse 150 Hz', { src: 'test', wave: 'sine', freq: 150 }],
  ['Sinusal 60', { src: 'synth', rhythm: 'sinus', hr: 60 }],
  ['Sinusal 120', { src: 'synth', rhythm: 'sinus', hr: 120 }],
  ['Sinusal 180', { src: 'synth', rhythm: 'sinus', hr: 180 }],
  ['Bradycardie 40', { src: 'synth', rhythm: 'sinus', hr: 40 }],
  ['Patient agité', { src: 'synth', rhythm: 'sinus', hr: 85, emg: 0.12, wander: 0.6, motion: true }],
  ['Parasite 50 Hz', { src: 'synth', rhythm: 'sinus', hr: 72, noise: 0.5 }],
  ['Inversion bras', { src: 'synth', rhythm: 'sinus', hr: 72, swapArms: true }],
  ['STEMI antérieur', { src: 'synth', rhythm: 'sinus', hr: 88, morph: 'stAnt' }],
  ['STEMI inférieur', { src: 'synth', rhythm: 'sinus', hr: 64, morph: 'stInf' }],
  ['ESV bigéminées', { src: 'synth', rhythm: 'sinus', hr: 72, pvc: 2 }],
  ['Fibrillation auriculaire', { src: 'synth', rhythm: 'af', hr: 110 }],
  ['Flutter 2:1', { src: 'synth', rhythm: 'flutter', ratio: 2 }],
  ['BAV 1', { src: 'synth', rhythm: 'bav1', hr: 65 }],
  ['BAV complet', { src: 'synth', rhythm: 'bav3', hr: 35 }],
  ['Pacemaker VVI 70', { src: 'synth', rhythm: 'paced', hr: 70 }],
  ['TV 180', { src: 'synth', rhythm: 'vt', hr: 180 }],
  ['FV', { src: 'synth', rhythm: 'vf', vfType: 'coarse' }],
  ['Asystolie', { src: 'synth', rhythm: 'asys' }],
];
const pbox = $('presets');
for (const [name, cfg] of PRESETS) {
  const b = document.createElement('button'); b.textContent = name;
  b.onclick = () => {
    Object.assign(P, CLEAN, cfg); gen.reset(); syncControls();
    pbox.querySelectorAll('button').forEach(x => x.classList.remove('active')); b.classList.add('active');
  };
  pbox.appendChild(b);
}
setInterval(() => {
  $('bufTxt').textContent = box !== 'none' ? `Tampon ${Math.max(0, Math.round(deviceLevel))} · coupures ${underruns}` : '';
  $('clipWarn').classList.toggle('hidden', clipCount === 0); clipCount = 0;
}, 500);

try { const k = JSON.parse(localStorage.getItem('ecgsim_k') || 'null'); if (k) Object.assign(P, k); } catch {}
syncControls(); buildBg(); requestAnimationFrame(draw);
