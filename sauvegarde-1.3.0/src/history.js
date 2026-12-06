"use strict";
/* Historique des contrôles, regroupés par appareil (n° de série).
   Stocké dans un fichier du profil Windows (voir main.js). */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = serie => String(serie || '').replace(/\s+/g, '').toUpperCase();
  const day = iso => new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const VTXT = { ok: 'Conforme', nok: 'Non conforme', na: 'N/A' };

  async function all() {
    if (!window.ecgsim) throw new Error('enregistrement indisponible dans ce mode');
    return (await window.ecgsim.histLoad()).sort((a, b) => b.date.localeCompare(a.date));
  }
  // les écritures sont faites une par une pour ne rien perdre
  let queue = Promise.resolve();
  function change(fn) {
    const p = queue.then(async () => { await window.ecgsim.histSave(fn(await all())); });
    queue = p.catch(() => {});
    return p;
  }
  const upsert = rec => change(list => [rec, ...list.filter(r => r.id !== rec.id)]);
  const remove = id => change(list => list.filter(r => r.id !== id));
  function group(list) {
    const m = new Map();
    for (const r of list) {
      const k = key(r.info.serie);
      if (!m.has(k)) m.set(k, { key: k, ...r.info, records: [] });   // liste triée : fiche la plus récente
      m.get(k).records.push(r);
    }
    return [...m.values()];
  }
  const devices = () => all().then(group).catch(() => []);

  /* ---------- écran ---------- */
  const btn = document.createElement('button'); btn.id = 'btnHist'; btn.textContent = '🗂 Historique';
  $('btnConnect').before(btn);
  const ov = document.createElement('div'); ov.className = 'overlay hidden'; ov.id = 'histOverlay'; document.body.appendChild(ov);
  let selected = null, filter = '';

  async function render() {
    let list;
    try { list = await all(); }
    catch (e) {
      ov.innerHTML = `<div class="dialog"><h2>Historique illisible</h2><p>${esc(e.message)}</p><div class="dlgbtns"><button type="button" id="hClose">Fermer</button></div></div>`;
      $('hClose').onclick = () => ov.classList.add('hidden'); return;
    }
    const devs = group(list);
    if (!devs.some(d => d.key === selected)) selected = devs[0]?.key ?? null;
    const dev = devs.find(d => d.key === selected);
    const f = filter.toLowerCase();
    const shown = devs.filter(d => [d.serie, d.inventaire, d.site, d.marque, d.modele].join(' ').toLowerCase().includes(f));
    ov.innerHTML = `<div class="dialog histwrap">
      <div class="scnhead"><h2>Historique des contrôles</h2><span class="small">${devs.length} appareil(s) · ${list.length} contrôle(s)</span><span class="spacer"></span>
        <button type="button" id="hCsv" ${list.length ? '' : 'disabled'}>Exporter tout (CSV)</button><button type="button" id="hClose">Fermer</button></div>
      <div class="repmsg small" id="hMsg"></div>
      ${!devs.length ? '<p>Aucun contrôle enregistré. Un contrôle complet fait avec le boîtier connecté s’ajoute ici automatiquement. Les démonstrations ne sont pas conservées.</p>' : `
      <div class="histgrid">
        <div><input type="text" id="hFilter" placeholder="Rechercher (série, inventaire, service)" value="${esc(filter)}">
          <div class="devlist">${shown.map(d => `<button type="button" data-dev="${esc(d.key)}" class="${d.key === selected ? 'active' : ''}">
            <b>${esc(d.serie)}</b><span class="small">${esc(d.marque)} ${esc(d.modele)}${d.inventaire ? ' · ' + esc(d.inventaire) : ''}</span>
            <span class="small">Dernier : ${day(d.records[0].date)} — <i class="${d.records[0].global === 'CONFORME' ? 'okc' : 'nokc'}">${esc(d.records[0].global)}</i></span></button>`).join('') || '<p class="small">Aucun résultat.</p>'}</div></div>
        <div class="histdetail">${dev ? detail(dev) : ''}</div>
      </div>`}
    </div>`;
    $('hClose').onclick = () => ov.classList.add('hidden');
    $('hCsv').onclick = () => exportCsv(list);
    const fi = $('hFilter');
    if (fi) fi.oninput = () => { filter = fi.value; render().then(() => { const n = $('hFilter'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); };
    ov.querySelectorAll('[data-dev]').forEach(b => b.onclick = () => { selected = b.dataset.dev; render(); });
    ov.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      if (b.dataset.sure) { remove(b.dataset.del).then(render); return; }
      b.dataset.sure = '1'; b.textContent = 'Confirmer la suppression';
    });
  }

  function detail(d) {
    const recs = d.records.slice(0, 6).reverse();            // 6 derniers, du plus ancien au plus récent
    const tests = new Map();
    for (const r of d.records) for (const s of r.steps) if (!tests.has(s.id)) tests.set(s.id, s);
    return `<h3>${esc(d.marque)} ${esc(d.modele)} · n° ${esc(d.serie)}</h3>
      <table><thead><tr><th>Date</th><th>Technicien</th><th>Résultat</th><th>Points non conformes</th><th></th></tr></thead><tbody>
      ${d.records.map(r => `<tr><td>${day(r.date)}</td><td>${esc(r.info.tech)}</td><td class="${r.global === 'CONFORME' ? 'okc' : 'nokc'}">${esc(r.global)}</td>
        <td>${esc(r.steps.filter(s => s.verdict === 'nok').map(s => s.t).join(', ')) || '—'}</td><td><button type="button" data-del="${esc(r.id)}">Supprimer</button></td></tr>`).join('')}
      </tbody></table>
      <h3>Évolution des mesures</h3>
      <div class="scrollx"><table><thead><tr><th>Test</th><th>Attendu</th>${recs.map(r => `<th>${day(r.date)}</th>`).join('')}</tr></thead><tbody>
      ${[...tests.values()].map(t => `<tr><td>${esc(t.t)}</td><td class="small">${t.unit ? esc(t.exp) : ''}</td>${recs.map(r => {
        const s = r.steps.find(x => x.id === t.id);
        if (!s) return '<td>—</td>';
        const text = s.unit && s.val ? `${s.val} ${s.unit}` : VTXT[s.verdict];
        return `<td class="${s.verdict === 'ok' ? 'okc' : s.verdict === 'nok' ? 'nokc' : ''}" title="${esc([s.unit ? '' : s.val, s.comment].filter(Boolean).join(' — '))}">${esc(text)}</td>`;
      }).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="small">Vert : conforme · rouge : non conforme. Survole une case pour lire le diagnostic ou le commentaire.</p>`;
  }

  async function exportCsv(list) {
    const q = c => `"${String(c ?? '').replace(/"/g, '""')}"`;
    const lines = ['Date;Marque;Modèle;N° de série;N° inventaire;Service;Technicien;Résultat global;Test;Attendu;Mesuré;Verdict;Commentaire'];
    for (const r of list) for (const s of r.steps) {
      const i = r.info;
      lines.push([day(r.date), i.marque, i.modele, i.serie, i.inventaire, i.site, i.tech, r.global, s.t, s.exp, s.val, VTXT[s.verdict], s.comment].map(q).join(';'));
    }
    const f = await window.ecgsim.saveText(`historique-controles-ECG-${new Date().toISOString().slice(0, 10)}.csv`, lines.join('\r\n'));
    if (f) $('hMsg').textContent = 'CSV enregistré : ' + f;
  }

  btn.onclick = () => { ov.classList.remove('hidden'); render(); };
  window.ecgHistory = { all, upsert, remove, devices, key };
})();
