/* Panneau « Communication » : montre ce qui circule entre le PC et le boîtier.
   Lecture seule : il n'envoie rien sur la liaison. */
(() => {
  const CHN = ['LA', 'LL', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
  const MAX_LOG = 300;
  let rxLines = 0, txBytes = 0, txFrames = 0, skipped = 0, totalFrames = 0;
  let lastReport = '', lastFrame = null, lastBox = 'none', lastRxAt = 0, lastKey = '', t0 = performance.now(), lastLogAt = 0;
  const log = [];

  const btn = document.createElement('button');
  btn.id = 'btnMon'; btn.textContent = '🔌 Communication';
  const header = document.querySelector('header');
  header.insertBefore(btn, document.getElementById('btnConnect'));

  const card = document.createElement('div');
  card.className = 'card moncard hidden';
  card.innerHTML = `
    <div class="row"><h2 style="margin:0">Communication PC ↔ boîtier</h2><span class="spacer"></span>
      <label class="chk inl"><input type="checkbox" id="monAll"> Tous les messages reçus</label>
      <button id="monCopy">Copier</button><button id="monClear">Effacer</button></div>
    <p class="small" id="monState"></p>
    <div class="monstats">
      <div><span>PC → boîtier : trames/s</span><b id="monFps">0</b></div>
      <div><span>PC → boîtier : débit</span><b id="monBps">0</b></div>
      <div><span>Boîtier → PC : messages/s</span><b id="monRx">0</b></div>
      <div><span>Tampon du boîtier</span><b id="monBuf">–</b></div>
      <div><span>Coupures</span><b id="monUnd">–</b></div>
      <div><span>Paquets non envoyés</span><b id="monSkip">0</b></div>
      <div><span>DAC bus A / bus B</span><b id="monDac">–</b></div>
    </div>
    <h3>Dernière trame envoyée</h3>
    <div class="monmono" id="monHex">aucune</div>
    <div class="scrollx" id="monCh"></div>
    <h3>Dernier message reçu</h3>
    <div class="monmono" id="monLast">aucun</div>
    <h3>Journal</h3>
    <div class="monmono monlog" id="monLog"></div>`;
  const column = document.querySelector('main > section.col');
  column.insertBefore(card, column.firstChild);
  const q = id => card.querySelector('#' + id);
  const visible = () => !card.classList.contains('hidden');

  function add(text) {
    const d = new Date();
    log.push(`${d.toLocaleTimeString('fr-FR')}.${String(d.getMilliseconds()).padStart(3, '0')}  ${text}`);
    if (log.length > MAX_LOG) log.splice(0, log.length - MAX_LOG);
    lastLogAt = performance.now();
  }
  TAP.ev = msg => add('• ' + msg);
  TAP.skip = () => { skipped++; };
  TAP.tx = (bytes, kind) => {
    const size = kind === 'v2' ? 17 : 1, n = bytes.length / size;
    txBytes += bytes.length; txFrames += n; totalFrames += n;
    lastFrame = bytes.slice(bytes.length - size); lastBox = kind;
  };
  TAP.rx = line => {
    if (!line) return;
    rxLines++; lastRxAt = performance.now(); lastReport = line;
    // Le boîtier parle 20 fois par seconde : on ne note que les changements et un rappel périodique
    const key = line.replace(/^B2?:\d+\s*/, '');
    if (q('monAll').checked || key !== lastKey || performance.now() - lastLogAt > 2000) add('← ' + line);
    lastKey = key;
  };

  const hex = v => v.toString(16).toUpperCase().padStart(2, '0');
  const num = (v, d) => v.toFixed(d).replace('.', ',');
  function showFrame() {
    if (!lastFrame) return;
    q('monHex').textContent = Array.from(lastFrame, hex).join(' ');
    let codes, names, full, mid, k;
    if (lastBox === 'v2') {
      codes = CHN.map((_, c) => (lastFrame[1 + 2 * c] << 6) | lastFrame[2 + 2 * c]);
      names = CHN; full = 4095; mid = 2048; k = P.k2;
    } else { codes = [lastFrame[0]]; names = ['II']; full = 255; mid = 128; k = P.k1; }
    const row = (title, vals) => `<tr><th>${title}</th>${vals.map(v => `<td>${v}</td>`).join('')}</tr>`;
    q('monCh').innerHTML = `<table><tbody>${row('Électrode', names)}${row('Code DAC', codes)}`
      + row('Sortie DAC (V), calculée', codes.map(c => num(c * 3.3 / full, 3)))
      + row('À l\'électrode (mV), calculé', codes.map(c => num((c - mid) * 3.3 / full / k * 1000, 2)))
      + '</tbody></table>';
  }

  function tick() {
    const now = performance.now(), dt = (now - t0) / 1000; t0 = now;
    const fps = txFrames / dt, bps = txBytes / dt, rps = rxLines / dt;
    txFrames = txBytes = rxLines = 0;
    if (!visible()) return;
    const on = box !== 'none';
    const silent = on && now - lastRxAt > 1500;
    q('monState').textContent = !on ? 'Aucun boîtier connecté : rien ne circule.'
      : silent ? '⚠ Le boîtier ne répond plus.'
      : 'Liaison active. Les valeurs « calculées » viennent de ce que le PC envoie : ce ne sont pas des mesures.';
    q('monState').classList.toggle('warn', silent);
    q('monFps').textContent = Math.round(fps);
    q('monBps').textContent = num(bps / 1000, 1) + ' ko/s';
    q('monRx').textContent = Math.round(rps);
    q('monSkip').textContent = skipped;
    const m = on && /^B2?:(\d+)\s+U:(\d+)(?:\s+A:(\w+)\s+B:(\w+))?/.exec(lastReport);
    q('monBuf').textContent = m ? m[1] : '–';
    q('monUnd').textContent = m ? m[2] : '–';
    q('monDac').textContent = m && m[3] ? [m[3], m[4]].map(a => a === '00' ? 'absent' : '0x' + a).join(' / ') : '–';
    q('monLast').textContent = lastReport || 'aucun';
    showFrame();
    const el = q('monLog'), bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 30;
    const text = log.join('\n');
    if (el.textContent !== text) { el.textContent = text; if (bottom) el.scrollTop = el.scrollHeight; }
  }
  setInterval(tick, 500);

  btn.onclick = () => { card.classList.toggle('hidden'); btn.classList.toggle('active', visible()); tick(); };
  q('monClear').onclick = () => { log.length = 0; skipped = 0; tick(); };
  q('monCopy').onclick = () => {
    const t = document.createElement('textarea'); t.value = log.join('\n');
    document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    q('monCopy').textContent = 'Copié'; setTimeout(() => q('monCopy').textContent = 'Copier', 1200);
  };
})();
