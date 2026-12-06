"use strict";
/* Scénarios de contrôle : génération d'une liste de tests, déroulé guidé, rapport PDF / CSV.
   S'appuie sur les globales de app.js : P, CLEAN, gen, syncControls, running, box. */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = s => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };
  const fr = (v, d = 1) => (+v).toFixed(d).replace('.', ',');

  /* ---------- catalogue des tests ---------- */
  const T = (id, g, t, cfg, o) => Object.assign({ id, g, t, cfg }, o);
  const TESTS = [
    T('etal', 'Métrologie', 'Étalonnage 1 mV', { src: 'test', wave: 'square', freq: 0.5 },
      { set: 'Gain 10 mm/mV, vitesse 25 mm/s, filtres par défaut.', ask: 'Hauteur du créneau en D2', unit: 'mm', exp: 10, tol: { pct: 5 } }),
    T('sens5', 'Métrologie', 'Sensibilité 5 mm/mV', { src: 'test', wave: 'square', freq: 0.5 },
      { set: 'Gain 5 mm/mV.', ask: 'Hauteur du créneau en D2', unit: 'mm', exp: 5, tol: { pct: 5 } }),
    T('sens20', 'Métrologie', 'Sensibilité 20 mm/mV', { src: 'test', wave: 'square', freq: 0.5 },
      { set: 'Gain 20 mm/mV.', ask: 'Hauteur du créneau en D2', unit: 'mm', exp: 20, tol: { pct: 5 } }),
    T('v25', 'Métrologie', 'Vitesse papier 25 mm/s', { src: 'test', wave: 'pulse', pulseHr: 60 },
      { set: 'Vitesse 25 mm/s.', ask: 'Écart entre deux impulsions', unit: 'mm', exp: 25, tol: { pct: 5 } }),
    T('v50', 'Métrologie', 'Vitesse papier 50 mm/s', { src: 'test', wave: 'pulse', pulseHr: 60 },
      { set: 'Vitesse 50 mm/s.', ask: 'Écart entre deux impulsions', unit: 'mm', exp: 50, tol: { pct: 5 } }),
    T('tc', 'Métrologie', 'Constante de temps (passe-haut)', { src: 'test', wave: 'square', freq: 0.05 },
      { set: 'Filtre de ligne de base au plus bas (0,05 Hz ou désactivé).', check: 'Le plateau du créneau décroît lentement (constante de temps ≥ 3,2 s) au lieu de retomber aussitôt.' }),
    T('fr067', 'Réponse en fréquence', 'Réponse 0,67 Hz', { src: 'test', wave: 'sine', freq: 0.67 },
      { set: 'Gain 10 mm/mV, filtre de ligne de base au plus bas.', ask: 'Amplitude crête-à-crête en D2', unit: 'mm', exp: 10, tol: { pct: 10 } }),
    T('fr10', 'Réponse en fréquence', 'Réponse 10 Hz (référence)', { src: 'test', wave: 'sine', freq: 10 },
      { set: 'Gain 10 mm/mV.', ask: 'Amplitude crête-à-crête en D2', unit: 'mm', exp: 10, tol: { pct: 5 } }),
    T('fr40', 'Réponse en fréquence', 'Réponse 40 Hz', { src: 'test', wave: 'sine', freq: 40 },
      { set: 'Filtre passe-bas réglé au-delà de 40 Hz (100 ou 150 Hz).', ask: 'Amplitude crête-à-crête en D2', unit: 'mm', exp: 10, tol: { pct: 10 } }),
    T('fr150', 'Réponse en fréquence', 'Réponse 150 Hz', { src: 'test', wave: 'sine', freq: 150 },
      { set: 'Filtre passe-bas 150 Hz.', ask: 'Amplitude crête-à-crête en D2', unit: 'mm', exp: 7.1, tol: { min: 7 }, expTxt: '≥ 7 mm (−3 dB)' }),
    T('fc40', 'Fréquence cardiaque', 'FC 40 bpm', { src: 'synth', rhythm: 'sinus', hr: 40 }, { ask: 'FC affichée', unit: 'bpm', exp: 40, tol: { abs: 2 } }),
    T('fc60', 'Fréquence cardiaque', 'FC 60 bpm', { src: 'synth', rhythm: 'sinus', hr: 60 }, { ask: 'FC affichée', unit: 'bpm', exp: 60, tol: { abs: 2 } }),
    T('fc120', 'Fréquence cardiaque', 'FC 120 bpm', { src: 'synth', rhythm: 'sinus', hr: 120 }, { ask: 'FC affichée', unit: 'bpm', exp: 120, tol: { abs: 3 } }),
    T('fc180', 'Fréquence cardiaque', 'FC 180 bpm', { src: 'synth', rhythm: 'sinus', hr: 180 }, { ask: 'FC affichée', unit: 'bpm', exp: 180, tol: { abs: 4 } }),
    T('ac', 'Filtres', 'Filtre secteur 50 Hz', { src: 'synth', rhythm: 'sinus', hr: 72, noise: 0.5 },
      { set: 'Activer le filtre AC 50 Hz.', check: 'Le parasite 50 Hz disparaît du tracé (il réapparaît si on désactive le filtre).' }),
    T('emg', 'Filtres', 'Filtres EMG et ligne de base', { src: 'synth', rhythm: 'sinus', hr: 85, emg: 0.12, wander: 0.6, motion: true },
      { set: 'Activer les filtres EMG et ligne de base.', check: 'Tracé exploitable, QRS lisibles, FC affichée cohérente (≈ 85 bpm).' }),
    T('off', 'Sécurité', 'Électrode débranchée', { src: 'synth', rhythm: 'sinus', hr: 72 },
      { set: 'Pendant l\'acquisition, décrocher la fiche LA puis la rebrancher.', check: 'Message « électrode LA débranchée » affiché, puis effacé au rebranchement.' }),
    T('swap', 'Sécurité', 'Inversion des bras RA/LA', { src: 'synth', rhythm: 'sinus', hr: 72, swapArms: true },
      { check: 'D1 négatif (P, QRS et T inversés en D1 et aVL) ; alerte « inversion d\'électrodes » si l\'appareil la propose.' }),
    T('pace', 'Sécurité', 'Détection pacemaker', { src: 'synth', rhythm: 'paced', hr: 70 },
      { set: 'Activer la détection de stimulateur.', check: 'Spicules repérés sur le tracé, interprétation « rythme électro-entraîné ».' }),
  ];
  const DX = [
    ['i_norm', 'ECG normal', { rhythm: 'sinus', hr: 72 }, 'Rythme sinusal, ECG normal'],
    ['i_af', 'Fibrillation auriculaire', { rhythm: 'af', hr: 110 }, 'Fibrillation auriculaire'],
    ['i_fl', 'Flutter 2:1', { rhythm: 'flutter', ratio: 2 }, 'Flutter auriculaire (150 bpm)'],
    ['i_bav1', 'BAV 1', { rhythm: 'bav1', hr: 65 }, 'BAV du 1er degré (PR allongé)'],
    ['i_bav3', 'BAV complet', { rhythm: 'bav3', hr: 35 }, 'BAV complet / rythme d\'échappement'],
    ['i_esv', 'ESV bigéminées', { rhythm: 'sinus', hr: 72, pvc: 2 }, 'Extrasystoles ventriculaires (bigéminisme)'],
    ['i_sta', 'STEMI antérieur', { rhythm: 'sinus', hr: 88, morph: 'stAnt' }, 'Sus-décalage ST antérieur (SCA)'],
    ['i_sti', 'STEMI inférieur', { rhythm: 'sinus', hr: 64, morph: 'stInf' }, 'Sus-décalage ST inférieur (SCA)'],
    ['i_tv', 'Tachycardie ventriculaire', { rhythm: 'vt', hr: 180 }, 'Tachycardie ventriculaire'],
    ['i_fv', 'Fibrillation ventriculaire', { rhythm: 'vf', vfType: 'coarse' }, 'Fibrillation ventriculaire'],
    ['i_asys', 'Asystolie', { rhythm: 'asys' }, 'Asystolie / aucun QRS'],
  ];
  for (const [id, t, cfg, dx] of DX) TESTS.push(T(id, 'Interprétation', t, Object.assign({ src: 'synth' }, cfg),
    { set: 'Lancer un enregistrement 12 dérivations avec interprétation automatique.', dx }));
  const REQUIRED = ['marque', 'modele', 'serie', 'tech'];
  const BY = Object.fromEntries(TESTS.map(t => [t.id, t]));
  const GROUPS = [...new Set(TESTS.map(t => t.g))];
  const TEMPLATES = {
    complet: { name: 'Contrôle complet', ids: TESTS.map(t => t.id), blind: false, shuffle: false },
    rapide: { name: 'Contrôle rapide (annuel)', ids: ['etal', 'v25', 'fc60', 'fc120', 'ac', 'off', 'i_af'], blind: false, shuffle: false },
    metro: { name: 'Métrologie et filtres', ids: TESTS.filter(t => ['Métrologie', 'Réponse en fréquence', 'Fréquence cardiaque', 'Filtres'].includes(t.g)).map(t => t.id), blind: false, shuffle: false },
    interp: { name: 'Interprétation à l\'aveugle', ids: TESTS.filter(t => t.g === 'Interprétation').map(t => t.id), blind: true, shuffle: true },
  };

  /* ---------- évaluation ---------- */
  const expText = t => t.expTxt || (t.exp !== undefined ? `${fr(t.exp, t.unit === 'bpm' ? 0 : 1)} ${t.unit} ${t.tol.pct ? '± ' + t.tol.pct + ' %' : t.tol.abs ? '± ' + t.tol.abs + ' ' + t.unit : ''}` : t.dx || t.check);
  function evaluate(t, v) {
    if (v === null) return null;
    if (t.tol.min !== undefined) return v >= t.tol.min;
    const lim = t.tol.pct ? t.exp * t.tol.pct / 100 : t.tol.abs;
    return Math.abs(v - t.exp) <= lim + 1e-9;
  }

  /* ---------- état ---------- */
  let S = null;                 // { info, steps:[{t, val, txt, verdict, comment, revealed}], i, blind, start, end }
  const INFO = [
    ['site', 'Établissement / service', ''], ['marque', 'Marque', 'Edan'], ['modele', 'Modèle', 'SE-601'],
    ['serie', 'N° de série', ''], ['inventaire', 'N° d\'inventaire', ''], ['tech', 'Technicien', ''],
  ];
  const loadInfo = () => { try { return JSON.parse(localStorage.getItem('ecgsim_info') || '{}'); } catch { return {}; } };
  const saveInfo = i => { try { localStorage.setItem('ecgsim_info', JSON.stringify({ site: i.site, marque: i.marque, modele: i.modele, tech: i.tech })); } catch {} };

  /* ---------- éléments ---------- */
  const btn = document.createElement('button'); btn.id = 'btnScn'; btn.textContent = '📋 Scénario de contrôle';
  $('btnConnect').before(btn);
  const ov = document.createElement('div'); ov.className = 'overlay hidden'; ov.id = 'scnOverlay'; document.body.appendChild(ov);
  const card = document.createElement('div'); card.className = 'card scncard hidden'; card.id = 'scnCard';
  const rightCol = document.querySelector('main > section.col');
  rightCol.prepend(card);
  const presetsCard = $('presets').closest('.card');

  /* ---------- 1. générateur ---------- */
  function openConfig() {
    const info = Object.assign(Object.fromEntries(INFO.map(([k, , d]) => [k, d])), loadInfo());
    ov.innerHTML = `<div class="dialog">
      <h2>Générer un scénario de contrôle</h2>
      <div class="grid2">${INFO.map(([k, l]) => `<label>${l}${REQUIRED.includes(k) ? ' <b class="req">*</b>' : ''}<input type="text" data-info="${k}" value="${esc(info[k] || '')}"${k === 'serie' ? ' list="serials" autocomplete="off"' : ''}></label>`).join('')}</div>
      <datalist id="serials"></datalist>
      <div class="small"><b class="req">*</b> obligatoire. Choisir un n° de série déjà contrôlé remplit la fiche.</div>
      <div class="flash warn small" id="scnErr"></div>
      <h3>Modèle de départ</h3>
      <div class="tplrow">${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" data-tpl="${k}">${t.name}</button>`).join('')}</div>
      <h3>Tests à inclure <span class="small" id="scnCount"></span></h3>
      <div class="testgrid">${GROUPS.map(g => `<fieldset><legend><label class="chk"><input type="checkbox" data-group="${esc(g)}"> ${g}</label></legend>
        ${TESTS.filter(t => t.g === g).map(t => `<label class="chk"><input type="checkbox" data-test="${t.id}"> ${esc(t.t)}</label>`).join('')}</fieldset>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="scnShuffle"> Ordre aléatoire des tests d'interprétation</label>
      <label class="chk"><input type="checkbox" id="scnBlind"> Interprétation à l'aveugle (le tracé et la réponse sont masqués jusqu'à la saisie)</label>
      <div class="dlgbtns"><button type="button" id="scnCancel">Annuler</button><button type="button" class="primary" id="scnGo">Démarrer le contrôle</button></div>
    </div>`;
    ov.classList.remove('hidden');
    const boxes = [...ov.querySelectorAll('[data-test]')];
    const count = () => {
      $('scnCount').textContent = `(${boxes.filter(b => b.checked).length} sélectionnés)`;
      ov.querySelectorAll('[data-group]').forEach(g => {
        const m = boxes.filter(b => BY[b.dataset.test].g === g.dataset.group);
        g.checked = m.every(b => b.checked); g.indeterminate = !g.checked && m.some(b => b.checked);
      });
    };
    const applyTpl = k => { const t = TEMPLATES[k]; boxes.forEach(b => b.checked = t.ids.includes(b.dataset.test)); $('scnShuffle').checked = t.shuffle; $('scnBlind').checked = t.blind; count(); };
    ov.querySelectorAll('[data-tpl]').forEach(b => b.onclick = () => applyTpl(b.dataset.tpl));
    ov.querySelectorAll('[data-group]').forEach(g => g.onchange = () => { boxes.filter(b => BY[b.dataset.test].g === g.dataset.group).forEach(b => b.checked = g.checked); count(); });
    boxes.forEach(b => b.onchange = count);
    applyTpl('rapide');
    const field = k => ov.querySelector(`[data-info=${k}]`);
    window.ecgHistory.devices().then(list => {
      const dl = $('serials'); if (!dl) return;
      dl.innerHTML = list.map(d => `<option value="${esc(d.serie)}">${esc(d.marque + ' ' + d.modele)}</option>`).join('');
      field('serie').oninput = () => {
        const d = list.find(x => x.key === window.ecgHistory.key(field('serie').value));
        if (d) for (const k of ['marque', 'modele', 'inventaire', 'site']) if (d[k]) field(k).value = d[k];
      };
    });
    $('scnCancel').onclick = () => ov.classList.add('hidden');
    $('scnGo').onclick = () => {
      const ids = boxes.filter(b => b.checked).map(b => b.dataset.test);
      if (!ids.length) { $('scnCount').textContent = '— choisis au moins un test'; return; }
      const inf = {}; ov.querySelectorAll('[data-info]').forEach(i => inf[i.dataset.info] = i.value.trim());
      const missing = INFO.filter(([k]) => REQUIRED.includes(k) && !inf[k]);
      if (missing.length) {
        $('scnErr').textContent = 'À remplir avant de démarrer : ' + missing.map(m => m[1]).join(', ') + '.';
        field(missing[0][0]).focus(); field(missing[0][0]).scrollIntoView({ block: 'center' }); return;
      }
      saveInfo(inf);
      let list = ids.map(id => BY[id]);
      if ($('scnShuffle').checked) {
        const ix = list.map((t, k) => t.g === 'Interprétation' ? k : -1).filter(k => k >= 0);
        const sh = ix.map(k => list[k]).sort(() => Math.random() - 0.5);
        ix.forEach((k, n) => list[k] = sh[n]);
      }
      S = { id: 'c' + Date.now(), info: inf, blind: $('scnBlind').checked, i: 0, start: new Date(), end: null,
            steps: list.map(t => ({ t, val: '', txt: '', verdict: null, comment: '', revealed: false })) };
      ov.classList.add('hidden');
      card.classList.remove('hidden'); presetsCard.classList.add('hidden');
      renderStep();
    };
  }

  /* ---------- 2. déroulé ---------- */
  function applyCfg(t) {
    Object.assign(P, CLEAN, t.cfg); gen.reset(); running = true;
    $('btnRun').textContent = '⏸ Pause'; syncControls();
    document.querySelectorAll('#presets button').forEach(x => x.classList.remove('active'));
  }
  function setBlind(on) { document.body.classList.toggle('blind', on); }
  function renderStep() {
    const st = S.steps[S.i], t = st.t, n = S.steps.length;
    applyCfg(t);
    const isDx = t.g === 'Interprétation', hide = isDx && S.blind && !st.revealed;
    setBlind(hide);
    const dxNo = S.steps.slice(0, S.i + 1).filter(s => s.t.g === 'Interprétation').length;
    const title = hide ? `Interprétation n°${dxNo} (à l'aveugle)` : t.t;
    let body = '';
    if (t.exp !== undefined) {
      const ok = evaluate(t, num(st.val));
      body = `<label>${esc(t.ask)} (${t.unit})<input type="text" inputmode="decimal" id="scnVal" value="${esc(st.val)}" placeholder="valeur mesurée"></label>
        <div class="small">Attendu : <b>${esc(expText(t))}</b> <span id="scnAuto">${ok === null ? '' : ok ? '→ conforme' : '→ hors tolérance'}</span></div>`;
    } else if (isDx) {
      body = `<label>Interprétation imprimée par l'ECG<input type="text" id="scnTxt" value="${esc(st.txt)}" placeholder="recopier le diagnostic automatique"></label>
        ${hide ? `<button type="button" id="scnReveal">Afficher la réponse attendue</button>` : `<div class="small">Attendu : <b>${esc(t.dx)}</b></div>`}`;
    } else {
      body = `<div class="checkline">À vérifier : <b>${esc(t.check)}</b></div>`;
    }
    card.innerHTML = `
      <div class="scnhead"><h2>Contrôle ${esc(S.info.marque)} ${esc(S.info.modele)} ${S.info.serie ? '· n° ' + esc(S.info.serie) : ''}</h2>
        <span class="small">Étape ${S.i + 1} / ${n}</span><span class="spacer"></span><button type="button" id="scnStop">Arrêter</button></div>
      <div class="progress"><div style="width:${(S.i / n) * 100}%"></div></div>
      <div class="scnbody">
        <div class="scnstep"><span class="chip">${esc(hide ? 'Interprétation' : t.g)}</span><h3>${esc(title)}</h3>
          ${t.set ? `<p><b>Réglage de l'ECG :</b> ${esc(t.set)}</p>` : ''}
          <p class="small">Le simulateur envoie déjà le signal de cette étape${box === 'none' ? ' (mode démo : aucun boîtier connecté)' : ''}.</p></div>
        <div class="scnform">${body}
          <div class="verdicts">
            <button type="button" data-v="ok" class="${st.verdict === 'ok' ? 'sel ok' : ''}" ${hide ? 'disabled' : ''}>✔ Conforme</button>
            <button type="button" data-v="nok" class="${st.verdict === 'nok' ? 'sel nok' : ''}" ${hide ? 'disabled' : ''}>✖ Non conforme</button>
            <button type="button" data-v="na" class="${st.verdict === 'na' ? 'sel' : ''}" ${hide ? 'disabled' : ''}>Non applicable</button>
          </div>
          <input type="text" id="scnCom" value="${esc(st.comment)}" placeholder="Commentaire (obligatoire si non conforme ou non applicable)">
        </div>
      </div>
      <div class="dlgbtns"><button type="button" id="scnPrev" ${S.i === 0 ? 'disabled' : ''}>← Précédent</button>
        <button type="button" class="primary" id="scnNext">${S.i === n - 1 ? 'Terminer et voir le rapport' : 'Suivant →'}</button></div>`;
    const v = $('scnVal');
    if (v) v.oninput = () => {
      st.val = v.value; const ok = evaluate(t, num(v.value));
      $('scnAuto').textContent = ok === null ? '' : ok ? '→ conforme' : '→ hors tolérance';
      if (ok !== null) { st.verdict = ok ? 'ok' : 'nok'; markVerdict(); }
    };
    const tx = $('scnTxt'); if (tx) tx.oninput = () => st.txt = tx.value;
    const rv = $('scnReveal');
    if (rv) rv.onclick = () => { if (!st.txt.trim()) { tx.focus(); tx.placeholder = 'Saisis d\'abord l\'interprétation de l\'ECG'; return; } st.revealed = true; renderStep(); };
    $('scnCom').oninput = e => st.comment = e.target.value;
    card.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { st.verdict = b.dataset.v; markVerdict(); });
    $('scnPrev').onclick = () => { S.i--; renderStep(); };
    $('scnNext').onclick = () => {
      const err = checkStep(st);
      if (err) { flash(err); return; }
      st.box = box;
      if (S.i < n - 1) { S.i++; renderStep(); } else finish();
    };
    $('scnStop').onclick = () => { if (S.steps.some(s => s.verdict)) finish(true); else close(); };
    (v || tx)?.focus();
  }
  // Saisies obligatoires : renvoie le message de ce qui manque, ou null si l'étape est complète
  function checkStep(s) {
    const t = s.t, com = s.comment.trim();
    if (!s.verdict) return 'Choisis Conforme, Non conforme ou Non applicable.';
    if (s.verdict === 'na') return com ? null : 'Non applicable : indique la raison dans le commentaire.';
    if (t.exp !== undefined) {
      const v = num(s.val);
      if (v === null) return `Saisis la valeur mesurée (un nombre, en ${t.unit}).`;
      if ((s.verdict === 'ok') !== evaluate(t, v) && !com) return 'Le verdict contredit la tolérance : justifie-le dans le commentaire.';
    }
    if (t.g === 'Interprétation' && !s.txt.trim()) return 'Recopie l\'interprétation imprimée par l\'ECG.';
    if (s.verdict === 'nok' && !com) return 'Non conforme : décris le défaut dans le commentaire.';
    return null;
  }
  function markVerdict() {
    const st = S.steps[S.i];
    card.querySelectorAll('[data-v]').forEach(b => b.className = b.dataset.v === st.verdict ? 'sel ' + (st.verdict === 'na' ? '' : st.verdict) : '');
  }
  function flash(msg) {
    let f = card.querySelector('.flash'); if (!f) { f = document.createElement('div'); f.className = 'flash warn small'; card.querySelector('.dlgbtns').before(f); }
    f.textContent = msg;
  }
  function close() { setBlind(false); card.classList.add('hidden'); presetsCard.classList.remove('hidden'); ov.classList.add('hidden'); S = null; }

  /* ---------- 3. rapport ---------- */
  const VTXT = { ok: 'Conforme', nok: 'Non conforme', na: 'N/A' };
  function finish(partial = false) {
    S.end = new Date(); setBlind(false);
    // une étape à laquelle il manque une saisie ne compte pas (cas d'un arrêt en cours de contrôle)
    S.steps.forEach(s => { s.valid = !checkStep(s); });
    const done = S.steps.filter(s => s.valid);
    const nok = done.filter(s => s.verdict === 'nok');
    // sans boîtier pendant au moins un test (ou aucun test validé) : le rapport n'a aucune valeur
    const demo = !done.length || done.some(s => (s.box ?? box) === 'none');
    const global = demo ? 'DÉMONSTRATION — NON VALABLE' : partial && done.length < S.steps.length ? 'Contrôle incomplet' : nok.length ? 'NON CONFORME' : 'CONFORME';
    const gcls = demo ? 'demo' : global === 'CONFORME' ? 'ok' : global === 'NON CONFORME' ? 'nok' : '';
    const d = S.start, date = d.toLocaleDateString('fr-FR'), heure = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const used = demo ? 'none' : (done[done.length - 1].box || box);
    const sim = `Simulateur ECG 12D v1.3.0 —${used === 'v2' ? 'boîtier 12 dérivations' : used === 'v1' ? 'boîtier 1 voie' : 'aucun boîtier connecté (démo)'} — rapport du diviseur ${fr(box === 'v1' ? P.k1 : P.k2, 1)}`;
    const rows = S.steps.map((s, k) => {
      const t = s.t, meas = t.exp !== undefined ? (s.val ? `${s.val} ${t.unit}` : '—') : t.g === 'Interprétation' ? (s.txt || '—') : '—';
      return `<tr><td>${k + 1}</td><td>${esc(t.g)}</td><td>${esc(t.t)}</td><td>${esc(expText(t))}</td><td>${esc(meas)}</td>
        <td class="v ${s.valid ? s.verdict : ''}">${s.valid ? VTXT[s.verdict] : 'Non fait'}</td><td>${esc(s.comment)}</td></tr>`;
    }).join('');
    S.csv = [...(demo ? ['"DÉMONSTRATION — NON VALABLE : aucun boîtier connecté, aucun appareil contrôlé"'] : []), ['N°', 'Groupe', 'Test', 'Attendu', 'Mesuré', 'Verdict', 'Commentaire'].join(';'),
      ...S.steps.map((s, k) => [k + 1, s.t.g, s.t.t, expText(s.t), s.t.exp !== undefined ? s.val : s.txt, s.valid ? VTXT[s.verdict] : 'Non fait', s.comment]
        .map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';'))].join('\r\n');
    const I = S.info;
    ov.innerHTML = `<div class="dialog report-wrap">
      <div class="dlgbtns noprint"><button type="button" id="repBack">← Revenir au contrôle</button><span class="spacer"></span>
        <button type="button" id="repCsv">Exporter CSV</button><button type="button" class="primary" id="repPdf">Enregistrer en PDF</button><button type="button" id="repClose">Fermer</button></div>
      <article class="report" id="report">
        <h1>Rapport de contrôle — électrocardiographe</h1>
        <table class="meta"><tr><th>Appareil</th><td>${esc(I.marque)} ${esc(I.modele)}</td><th>Date</th><td>${date} ${heure}</td></tr>
          <tr><th>N° de série</th><td>${esc(I.serie) || '—'}</td><th>N° d'inventaire</th><td>${esc(I.inventaire) || '—'}</td></tr>
          <tr><th>Établissement / service</th><td>${esc(I.site) || '—'}</td><th>Technicien</th><td>${esc(I.tech) || '—'}</td></tr>
          <tr><th>Moyen de contrôle</th><td colspan="3">${esc(sim)}</td></tr></table>
        <div class="global ${gcls}">Résultat global : ${global}<span>${demo ? 'Aucun boîtier connecté pendant le contrôle : aucun appareil n’a été testé. · ' : ''}${done.length}/${S.steps.length} tests saisis · ${nok.length} non conforme(s)</span></div>
        ${nok.length ? `<p><b>Points non conformes :</b> ${nok.map(s => esc(s.t.t)).join(', ')}.</p>` : ''}
        <table class="res"><thead><tr><th>N°</th><th>Groupe</th><th>Test</th><th>Attendu</th><th>Mesuré / lu</th><th>Verdict</th><th>Commentaire</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="small">Vérification fonctionnelle réalisée avec un simulateur non étalonné : ce rapport ne remplace pas un contrôle qualité métrologique avec un simulateur raccordé.</p>
        ${demo ? '<div class="demo-foot">DÉMONSTRATION — document d’entraînement, ne pas classer ni signer.</div>' : '<div class="sign"><div>Technicien :<br><br>Signature :</div><div>Décision :<br>☐ Remise en service &nbsp; ☐ Mise hors service &nbsp; ☐ Intervention à prévoir</div></div>'}
      </article></div>`;
    ov.classList.remove('hidden');
    const base = `${demo ? 'DEMO-' : ''}controle-ECG-${(I.serie || I.inventaire || 'sans-numero').replace(/[^\w-]+/g, '_')}-${d.toISOString().slice(0, 10)}`;
    // historique : seuls les contrôles complets faits avec un boîtier sont conservés
    const keep = !demo && done.length === S.steps.length;
    const record = !keep ? null : {
      id: S.id, date: d.toISOString(), info: I, global, means: sim,
      steps: S.steps.map(s => ({ id: s.t.id, g: s.t.g, t: s.t.t, unit: s.t.unit || '', exp: expText(s.t), val: s.t.exp !== undefined ? s.val : s.txt, verdict: s.verdict, comment: s.comment })),
    };
    (keep ? window.ecgHistory.upsert(record) : window.ecgHistory.remove(S.id))
      .then(() => flashRep(keep ? 'Contrôle enregistré dans l\'historique.' : 'Non enregistré dans l\'historique (démonstration ou contrôle incomplet).'))
      .catch(e => flashRep('⚠ Historique non enregistré : ' + e.message));
    $('repBack').onclick = () => { ov.classList.add('hidden'); renderStep(); };
    $('repClose').onclick = close;
    $('repPdf').onclick = async () => {
      if (!window.ecgsim) { flashRep('Enregistrement indisponible dans ce mode.'); return; }
      document.body.classList.add('printing');
      try { const f = await window.ecgsim.savePdf(base + '.pdf'); if (f) flashRep('PDF enregistré : ' + f); }
      finally { document.body.classList.remove('printing'); }
    };
    $('repCsv').onclick = async () => {
      if (!window.ecgsim) { flashRep('Enregistrement indisponible dans ce mode.'); return; }
      const f = await window.ecgsim.saveText(base + '.csv', S.csv); if (f) flashRep('CSV enregistré : ' + f);
    };
  }
  function flashRep(msg) {
    let f = ov.querySelector('.repmsg'); if (!f) { f = document.createElement('div'); f.className = 'repmsg small noprint'; ov.querySelector('.dlgbtns').after(f); }
    f.textContent = msg;
  }

  btn.onclick = () => { if (S) { card.scrollIntoView({ behavior: 'smooth' }); return; } openConfig(); };
  window.__scenario = { TESTS, TEMPLATES };   // pour les tests
})();
