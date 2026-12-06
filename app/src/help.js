"use strict";
/* Mode aide : explications pour technicien biomédical (pas médecin).
   - fiche "Comprendre le signal en cours"
   - bulles au survol (préréglages, tests du scénario, réglages, dérivations)
   - fenêtre "Les bases de l'ECG" */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const H = (t, quoi, voir, pourquoi, panne) => ({ t, quoi, voir, pourquoi, panne });

  /* ---------- fiches : c'est quoi / comment le voir / pourquoi le tester / si ce n'est pas bon ---------- */
  const TOPICS = {
    etal: H("Étalonnage 1 mV (créneau)",
      "Un signal carré d'amplitude connue : exactement 1 millivolt. C'est la « règle graduée » de l'ECG.",
      "À 10 mm/mV, le créneau doit mesurer 10 mm de haut, soit 2 grands carreaux.",
      "Si l'amplitude est fausse, le médecin lit des ondes trop grandes ou trop petites.",
      "Vérifie le gain réglé sur l'ECG, puis le rapport du diviseur de ton boîtier, puis le câble patient. En dernier lieu, l'étage d'entrée ou l'impression."),
    sens: H("Sensibilité (gain 5 ou 20 mm/mV)",
      "Le gain règle la hauteur du tracé : 5 mm/mV réduit de moitié, 20 mm/mV double.",
      "Le même créneau de 1 mV doit mesurer 5 mm, puis 20 mm.",
      "On vérifie que chaque position de gain est juste, pas seulement celle par défaut.",
      "Un seul gain faux évoque un problème de réglage ou de logiciel ; tous faux évoque l'étalonnage ou l'impression."),
    papier: H("Vitesse papier",
      "Une impulsion toutes les secondes. Elle sert de chronomètre pour vérifier le défilement.",
      "À 25 mm/s : 25 mm (5 grands carreaux) entre deux impulsions. À 50 mm/s : 50 mm.",
      "Le médecin calcule la fréquence et les durées d'après la distance sur le papier.",
      "Contrôle le rouleau d'entraînement, la qualité et la largeur du papier, la porte papier, puis le moteur."),
    passehaut: H("Constante de temps (filtre passe-haut)",
      "Le filtre passe-haut supprime les dérives lentes de la ligne de base. Un créneau très lent montre comment il agit.",
      "Le plateau du créneau redescend doucement vers zéro. Il doit lui falloir au moins 3,2 s pour tomber à environ 37 % (réglage 0,05 Hz).",
      "Un filtre trop fort déforme le segment ST et peut faire croire à un infarctus, ou le masquer.",
      "Vérifie d'abord le réglage du filtre de ligne de base. Si le réglage est bon, suspecte la carte d'acquisition."),
    basse: H("Réponse en fréquence : basses fréquences",
      "Une sinusoïde très lente (0,67 Hz), comme les composantes lentes du cœur (ondes T, segment ST).",
      "L'amplitude imprimée doit rester proche de celle mesurée à 10 Hz.",
      "On vérifie que l'ECG ne rabote pas les ondes lentes.",
      "Filtre de ligne de base trop haut : repasse-le à 0,05 Hz."),
    ref10: H("Réponse en fréquence : référence 10 Hz",
      "Une sinusoïde à 10 Hz, au milieu de la bande utile. C'est la mesure de référence.",
      "Environ 10 mm crête à crête à 10 mm/mV.",
      "Les autres fréquences se comparent à cette valeur.",
      "Si cette référence est fausse, revois d'abord l'étalonnage 1 mV."),
    haute: H("Réponse en fréquence : hautes fréquences",
      "Des sinusoïdes rapides (40 ou 150 Hz), comme les pointes très brèves du QRS.",
      "L'amplitude baisse un peu quand la fréquence monte. À la fréquence de coupure du filtre, il reste environ 70 % (−3 dB).",
      "Un ECG trop filtré arrondit et diminue les pics du QRS, ce qui fausse certains diagnostics.",
      "Vérifie le filtre passe-bas ou EMG : souvent réglé sur 25 ou 35 Hz sans qu'on le remarque."),
    fc: H("Rythme sinusal à fréquence connue",
      "Le rythme normal du cœur : il part du nœud sinusal, son « stimulateur naturel ». Normal au repos : 60 à 100 bpm.",
      "Une onde P, puis un QRS, puis une onde T, de façon régulière.",
      "La fréquence est connue : on contrôle le chiffre affiché par l'ECG.",
      "Si la FC est fausse, regarde si l'ECG compte aussi les grandes ondes T (double comptage), le niveau de bruit, et l'amplitude du signal."),
    brady: H("Bradycardie",
      "Un cœur lent : moins de 60 bpm. Normal chez un sportif ou pendant le sommeil, parfois pathologique.",
      "Tracé normal, mais les complexes sont très espacés.",
      "On vérifie la mesure de FC dans le bas de la plage.",
      "Les premières secondes peuvent être fausses : attends que la moyenne se stabilise."),
    tachy: H("Tachycardie sinusale",
      "Un cœur rapide mais qui part du bon endroit : plus de 100 bpm (effort, fièvre, stress, hémorragie…).",
      "Complexes normaux et rapprochés. À grande vitesse, l'onde P peut se confondre avec le T précédent.",
      "On vérifie la mesure de FC dans le haut de la plage.",
      "Un chiffre doublé ou divisé par deux évoque un problème de détection."),
    norm: H("ECG normal",
      "Un cœur qui fonctionne normalement. C'est la référence.",
      "Rythme régulier, une P avant chaque QRS, QRS fins, segment ST au niveau de la ligne de base.",
      "L'interprétation automatique ne doit pas inventer d'anomalie.",
      "Si l'ECG voit une maladie ici, vérifie le câblage, les filtres et l'étalonnage."),
    af: H("Fibrillation auriculaire (FA)",
      "Les oreillettes ne se contractent plus : elles tremblent de façon désordonnée. Trouble du rythme très fréquent, qui favorise les caillots et l'AVC.",
      "Pas d'onde P, une ligne de base qui frémit, et des QRS espacés de façon totalement irrégulière.",
      "C'est l'un des diagnostics automatiques les plus utiles : on vérifie qu'il sort.",
      "Un tremblement musculaire ou un parasite peut imiter une FA, ou la cacher."),
    flutter: H("Flutter auriculaire",
      "Les oreillettes tournent en boucle très vite, environ 300 fois par minute. Les ventricules ne suivent qu'un battement sur 2, 3 ou 4.",
      "Des dents de scie, bien visibles en II, III et aVF. En 2:1, la FC est d'environ 150 bpm.",
      "Un piège classique pour l'interprétation automatique.",
      "En 2:1, l'ECG peut le confondre avec une tachycardie : note ce qu'il écrit."),
    bav1: H("BAV du 1er degré",
      "BAV = bloc auriculo-ventriculaire. Le courant passe des oreillettes aux ventricules, mais avec du retard.",
      "L'espace entre le début de la P et le QRS (PR) dépasse 200 ms, soit plus de 5 petits carreaux à 25 mm/s. Chaque P reste suivie d'un QRS.",
      "On vérifie la mesure automatique de l'intervalle PR.",
      "Si le PR est mal mesuré, regarde si l'onde P est bien visible (bruit, filtres)."),
    bav3: H("BAV complet (3e degré)",
      "Le courant ne passe plus du tout. Les ventricules battent seuls, lentement. Situation grave, souvent traitée par un pacemaker.",
      "Les P ont leur propre rythme, les QRS larges et lents ont le leur : aucun lien entre les deux.",
      "On vérifie l'alarme ou le diagnostic, et la FC basse.",
      "L'ECG peut compter les ondes P comme des battements : compare la FC affichée."),
    esv: H("Extrasystoles ventriculaires (ESV)",
      "Un battement en avance, parti d'un ventricule. « Bigéminisme » : une ESV un battement sur deux.",
      "Un QRS prématuré, large et bizarre, sans onde P devant, suivi d'une pause.",
      "On vérifie la détection des battements anormaux.",
      "Certains appareils ne comptent pas les ESV dans la FC : la valeur affichée peut baisser."),
    stAnt: H("Sus-décalage ST antérieur (infarctus)",
      "Une artère qui nourrit l'avant du cœur est bouchée (souvent l'interventriculaire antérieure). Urgence vitale.",
      "Le segment ST, juste après le QRS, est surélevé en V1 à V4.",
      "L'interprétation doit signaler un infarctus ou un sus-décalage.",
      "Un filtre passe-haut mal réglé ou des électrodes inversées peuvent le déformer."),
    stInf: H("Sus-décalage ST inférieur (infarctus)",
      "Atteinte de la paroi du bas du cœur, souvent par l'artère coronaire droite. Urgence vitale.",
      "ST surélevé en II, III et aVF, avec l'image « en miroir » (abaissée) en aVL.",
      "On vérifie que l'appareil localise correctement l'atteinte.",
      "Contrôle le câblage des membres : II, III et aVF dépendent de l'électrode de la jambe gauche."),
    stReg: H("Sus-décalage ST réglable (recherche du seuil)",
      "Le même signe qu'un infarctus, mais dont tu choisis la hauteur, de 0 à 5 mm, et la zone.",
      "Après le QRS, un palier surélevé de la hauteur réglée (mesurée 60 ms après la fin du QRS, à 10 mm/mV), dans la zone choisie, avec le miroir à l'opposé.",
      "Pour savoir à partir de quelle hauteur ton ECG signale l'anomalie : monte par pas de 0,5 mm et relance une analyse à chaque palier.",
      "Vérifie d'abord l'étalonnage 1 mV et le filtre de ligne de base à 0,05 Hz. Les seuils des algorithmes varient selon la dérivation, l'âge et le sexe saisis."),
    stDep: H("Sous-décalage du segment ST",
      "Le segment ST est abaissé : il peut traduire un manque d'oxygène du muscle cardiaque.",
      "Après le QRS, le tracé passe sous la ligne de base.",
      "On vérifie que l'ECG respecte et mesure les petits décalages.",
      "Les filtres de ligne de base trop forts créent de faux décalages."),
    tinv: H("Ondes T inversées",
      "L'onde T correspond à la « recharge » du cœur. Inversée dans certaines dérivations, elle peut signaler une souffrance.",
      "En I, aVL, V5 et V6, l'onde T pointe vers le bas.",
      "On vérifie la restitution des ondes lentes.",
      "Pense à une inversion d'électrodes avant de conclure."),
    vt: H("Tachycardie ventriculaire (TV)",
      "Le cœur s'emballe à partir d'un ventricule. Il se remplit mal. Urgence, peut évoluer vers la fibrillation ventriculaire.",
      "QRS larges, réguliers, rapides (souvent 150 à 200 bpm), sans onde P visible.",
      "On vérifie l'alarme et le diagnostic.",
      "Note la FC affichée : un QRS large peut être compté deux fois."),
    vf: H("Fibrillation ventriculaire (FV)",
      "Les ventricules tremblent sans pomper : c'est un arrêt cardiaque. Le traitement est le choc par défibrillateur.",
      "Un tracé chaotique, sans aucun QRS reconnaissable.",
      "On vérifie que l'appareil le signale et n'annonce pas une FC rassurante.",
      "Un gros parasite ou une électrode qui bouge peut imiter une FV."),
    asys: H("Asystolie",
      "Plus aucune activité électrique : arrêt cardiaque. Ce rythme ne se choque pas.",
      "Une ligne plate.",
      "L'ECG ne doit détecter aucun QRS et ne pas inventer de fréquence avec le bruit.",
      "Sur un patient, on vérifie d'abord les électrodes : une ligne plate peut venir d'un câble débranché."),
    paced: H("Pacemaker (stimulateur VVI)",
      "Un boîtier implanté envoie de petites impulsions pour faire battre le ventricule. VVI : il stimule et écoute le ventricule.",
      "Une fine pointe verticale (spicule) juste avant chaque QRS large.",
      "On vérifie la détection de stimulateur de l'ECG.",
      "Active la détection pacemaker. Le spicule du boîtier fait maison est plus long que le réel : une non-détection n'accuse pas forcément l'ECG."),
    ac: H("Parasite secteur 50 Hz",
      "Le réseau électrique rayonne et se superpose au signal du cœur.",
      "Une ligne épaisse et régulièrement dentelée.",
      "Le filtre secteur (AC) de l'ECG doit l'éliminer.",
      "En vrai : terre de la prise, câble patient, électrodes sèches, appareils voisins, filtre désactivé."),
    emg: H("Patient agité : EMG, respiration, mouvements",
      "Les muscles produisent aussi de l'électricité (EMG). La respiration et les mouvements font dériver la ligne.",
      "Tracé hérissé, ligne de base qui ondule, à-coups.",
      "On vérifie que les filtres rendent le tracé lisible sans le déformer.",
      "En vrai : patient détendu et au chaud, électrodes neuves, peau préparée, câbles non tendus."),
    off: H("Électrode débranchée",
      "L'ECG surveille le contact de chaque électrode.",
      "Il doit afficher quelle électrode est débranchée, puis effacer le message au rebranchement.",
      "Sans cette alarme, on peut enregistrer un tracé faux sans le savoir.",
      "Teste fiche par fiche. Un message permanent évoque un fil coupé ou un connecteur abîmé."),
    swap: H("Inversion des électrodes des bras",
      "Erreur de pose très fréquente : la fiche R et la fiche L sont échangées.",
      "La dérivation I est à l'envers (P, QRS et T négatifs), II et III sont échangées.",
      "Certains ECG le détectent et préviennent.",
      "Vérifie les repères R et L, pas seulement les couleurs."),
  };

  const BY_PRESET = {
    "Étalonnage 1 mV": "etal", "Vitesse papier (1/s)": "papier", "Passe-haut 0,05 Hz": "passehaut", "Réponse 0,67 Hz": "basse",
    "Réponse 40 Hz": "haute", "Réponse 150 Hz": "haute", "Sinusal 60": "fc", "Sinusal 120": "tachy", "Sinusal 180": "tachy",
    "Bradycardie 40": "brady", "Patient agité": "emg", "Parasite 50 Hz": "ac", "Inversion bras": "swap", "STEMI antérieur": "stAnt",
    "STEMI inférieur": "stInf", "ESV bigéminées": "esv", "Fibrillation auriculaire": "af", "Flutter 2:1": "flutter", "BAV 1": "bav1",
    "BAV complet": "bav3", "Pacemaker VVI 70": "paced", "TV 180": "vt", "FV": "vf", "Asystolie": "asys",
  };
  const BY_TEST = {
    etal: "etal", sens5: "sens", sens20: "sens", v25: "papier", v50: "papier", tc: "passehaut", fr067: "basse", fr10: "ref10",
    fr40: "haute", fr150: "haute", fc40: "brady", fc60: "fc", fc120: "tachy", fc180: "tachy", ac: "ac", emg: "emg", off: "off",
    swap: "swap", pace: "paced", i_norm: "norm", i_af: "af", i_fl: "flutter", i_bav1: "bav1", i_bav3: "bav3", i_esv: "esv",
    i_sta: "stAnt", i_sti: "stInf", i_tv: "vt", i_fv: "vf", i_asys: "asys",
  };

  // fiche correspondant à ce que le simulateur envoie en ce moment
  function currentKey() {
    if (P.swapArms) return "swap";
    if (P.src === "test") {
      if (P.wave === "pulse") return "papier";
      if (P.wave === "sine") return P.freq < 2 ? "basse" : P.freq <= 20 ? "ref10" : "haute";
      return P.freq < 0.2 ? "passehaut" : "etal";
    }
    if (P.src === "rec") return null;
    if (P.motion || P.emg > 0) return "emg";
    if (P.noise > 0) return "ac";
    if (stActive()) return "stReg";
    const map = { af: "af", flutter: "flutter", bav1: "bav1", bav3: "bav3", paced: "paced", vt: "vt", vf: "vf", asys: "asys" };
    if (map[P.rhythm] && !(P.morph !== "normal" && ["af", "flutter", "bav1"].includes(P.rhythm))) return map[P.rhythm];
    if (P.morph !== "normal") return { stAnt: "stAnt", stInf: "stInf", stDep: "stDep", tInv: "tinv" }[P.morph];
    if (P.pvc > 0) return "esv";
    return P.hr < 60 ? "brady" : P.hr > 100 ? "tachy" : "fc";
  }
  const sheet = k => {
    const h = TOPICS[k];
    return `<dl><dt>C'est quoi ?</dt><dd>${esc(h.quoi)}</dd><dt>Ce que tu dois voir</dt><dd>${esc(h.voir)}</dd>
      <dt>Pourquoi on le teste</dt><dd>${esc(h.pourquoi)}</dd><dt>Si ce n'est pas bon</dt><dd>${esc(h.panne)}</dd></dl>`;
  };

  /* ---------- bulles ---------- */
  const SIMPLE = [
    ['[data-src="synth"]', "Synthèse : le logiciel fabrique le tracé. Tu choisis le rythme et la forme."],
    ['[data-src="rec"]', "Enregistrement réel : rejoue l'ECG d'un vrai patient, avec le diagnostic du cardiologue."],
    ['[data-src="test"]', "Signaux de test : formes simples pour les contrôles techniques (mesures)."],
    ["#stZone", "Zone du cœur où ajouter le sus-décalage ST."],
    ["#stMm", "Hauteur du sus-décalage, en mm à 10 mm/mV (10 mm = 1 mV)."],
    ["#amp", "Amplitude : taille du signal. 1 = taille réelle."],
    ["#noise", "Parasite secteur : ajoute le 50 Hz du réseau électrique."],
    ["#wander", "Dérive de ligne de base : la respiration fait monter et descendre le tracé."],
    ["#emg", "Bruit musculaire : tremblements du patient."],
    ["#swapArms", "Échange les électrodes des deux bras, comme une erreur de pose."],
    ["#motion", "Ajoute des à-coups comme quand le patient bouge."],
    ["#k", "Rapport du diviseur : réglage d'étalonnage de ton boîtier. Plus grand = signal plus grand."],
    ["#speed", "Vitesse de défilement de l'aperçu : 25 mm/s est le standard."],
    ["#gain", "Hauteur du tracé : 10 mm/mV est le standard."],
    ["#btnConnect", "Relie le logiciel à ton boîtier ESP32 par USB."],
    ["#btnScn", "Contrôle guidé étape par étape, avec rapport."],
    ["#btnHist", "Les contrôles enregistrés, appareil par appareil."],
  ];
  const LEADS = {
    "I": "I : regarde le cœur depuis la gauche (bras gauche moins bras droit).",
    "II": "II : vue depuis le bas, dans l'axe du cœur (jambe gauche moins bras droit). L'onde P s'y voit bien.",
    "III": "III : vue du bas, côté droit (jambe gauche moins bras gauche).",
    "aVR": "aVR : vue depuis l'épaule droite. Le tracé y est normalement à l'envers.",
    "aVL": "aVL : vue depuis l'épaule gauche (paroi latérale).",
    "aVF": "aVF : vue depuis les pieds (paroi inférieure).",
    "V1": "V1 : précordiale, 4e espace intercostal à droite du sternum.",
    "V2": "V2 : 4e espace intercostal à gauche du sternum (cloison).",
    "V3": "V3 : entre V2 et V4 (face avant).",
    "V4": "V4 : 5e espace intercostal, sous le milieu de la clavicule (pointe du cœur).",
    "V5": "V5 : au niveau de V4, ligne axillaire antérieure (côté gauche).",
    "V6": "V6 : au niveau de V4, sur la ligne du milieu de l'aisselle.",
  };

  const tip = document.createElement("div"); tip.className = "tip hidden"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip);
  let on = false;
  try { on = localStorage.getItem("ecgsim_help") === "1"; } catch {}

  function tipFor(el, ev) {
    const preset = el.closest("#presets button");
    if (preset) { const k = BY_PRESET[preset.textContent]; if (k) return { el: preset, html: `<b>${esc(TOPICS[k].t)}</b><br>${esc(TOPICS[k].quoi)}` }; }
    const test = el.closest(".testgrid label");
    if (test) { const i = test.querySelector("[data-test]"); const k = i && BY_TEST[i.dataset.test]; if (k) return { el: test, html: `<b>${esc(TOPICS[k].t)}</b><br>${esc(TOPICS[k].quoi)}<br><i>${esc(TOPICS[k].pourquoi)}</i>` }; }
    if (el.id === "screen" && ev) {
      const r = el.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
      // bornes des deux côtés : sur la bordure du tracé la position peut sortir très légèrement de [0, 1]
      const row = Math.max(0, Math.min(3, Math.floor(y * 4))), col = Math.max(0, Math.min(3, Math.floor(x * 4)));
      const name = row === 3 ? "II" : [["I", "aVR", "V1", "V4"], ["II", "aVL", "V2", "V5"], ["III", "aVF", "V3", "V6"]][row][col];
      return { el, html: esc(LEADS[name]) + (row === 3 ? "<br><i>Bande de rythme : II en continu.</i>" : "") };
    }
    for (const [sel, text] of SIMPLE) { const m = el.closest(sel); if (m) return { el: m, html: esc(text) }; }
    return null;
  }
  function place(x, y) {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - w - 8)) + "px";
    tip.style.top = (y + 18 + h > innerHeight ? Math.max(8, y - h - 12) : y + 18) + "px";
  }
  function show(target, ev, x, y) {
    const r = on && target instanceof Element ? tipFor(target, ev) : null;
    if (!r) { tip.classList.add("hidden"); return; }
    tip.innerHTML = r.html; tip.classList.remove("hidden"); place(x, y);
  }
  document.addEventListener("mousemove", e => show(e.target, e, e.clientX, e.clientY));
  document.addEventListener("focusin", e => { const r = e.target.getBoundingClientRect(); show(e.target, null, r.left, r.bottom - 12); });
  document.addEventListener("scroll", () => tip.classList.add("hidden"), true);
  document.addEventListener("click", () => tip.classList.add("hidden"), true);

  /* ---------- fiche du signal en cours ---------- */
  const card = document.createElement("div"); card.className = "card helpcard hidden"; card.id = "helpCard";
  document.querySelector(".expect").after(card);
  let shown;
  function refreshCard() {
    const k = currentKey();
    if (k === shown) return;
    shown = k;
    card.innerHTML = `<div class="scnhead"><h2>Comprendre : ${esc(k ? TOPICS[k].t : "enregistrement réel")}</h2><span class="spacer"></span><button type="button" id="btnBases">📖 Les bases de l'ECG</button></div>
      ${k ? sheet(k) : "<p>Tracé d'un vrai patient : lis le diagnostic de référence affiché au-dessus, puis compare avec l'interprétation de ton ECG.</p>"}
      <p class="small">Aide à la compréhension pour le contrôle technique. L'interprétation d'un ECG de patient revient au médecin.</p>`;
    $("btnBases").onclick = openBases;
  }

  /* ---------- explication dans l'étape du scénario (jamais en mode aveugle) ---------- */
  const scn = $("scnCard");
  new MutationObserver(() => {
    const step = scn.querySelector(".scnstep");
    if (!on || !step || step.querySelector(".scnhelp")) return;
    const title = step.querySelector("h3").textContent;
    const t = window.__scenario.TESTS.find(x => x.t === title);
    if (!t) return;
    const d = document.createElement("details"); d.className = "scnhelp"; d.open = true;
    d.innerHTML = `<summary>Comprendre ce test</summary>${sheet(BY_TEST[t.id])}`;
    step.appendChild(d);
  }).observe(scn, { childList: true, subtree: true });

  /* ---------- les bases ---------- */
  const ov = document.createElement("div"); ov.className = "overlay hidden"; ov.id = "basesOverlay"; document.body.appendChild(ov);
  function openBases() {
    const rows = r => `<table><tbody>${r.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</tbody></table>`;
    ov.innerHTML = `<div class="dialog bases"><div class="scnhead"><h2>Les bases de l'ECG, pour un technicien</h2><span class="spacer"></span><button type="button" id="basesClose">Fermer</button></div>
      <p>L'ECG enregistre l'activité électrique du cœur avec des électrodes posées sur la peau. Le signal est très faible : environ 1 mV.</p>
      <svg viewBox="0 0 520 150" role="img" aria-label="Un battement : onde P, complexe QRS, segment ST et onde T">
        <path d="M10,100 H70 C85,100 85,75 100,75 C115,75 115,100 130,100 H170 L182,112 L198,20 L214,128 L224,100 H280 C320,100 320,55 350,55 C380,55 385,100 410,100 H510" fill="none" stroke="var(--accent)" stroke-width="2.5"/>
        <g fill="currentColor" font-size="13" text-anchor="middle"><text x="100" y="65">P</text><text x="198" y="14">QRS</text><text x="252" y="90">ST</text><text x="350" y="45">T</text><text x="135" y="132">PR</text></g>
        <path d="M70,116 H182" stroke="currentColor" fill="none"/>
      </svg>
      <h3>Les ondes</h3>${rows([["P", "les oreillettes s'activent"], ["PR", "temps de passage des oreillettes aux ventricules (normal : 120 à 200 ms)"], ["QRS", "les ventricules s'activent et le cœur pompe (normal : moins de 120 ms)"], ["ST", "court palier après le QRS ; il doit être au niveau de la ligne de base"], ["T", "les ventricules se « rechargent »"]])}
      <h3>Lire le papier (25 mm/s, 10 mm/mV)</h3>${rows([["1 petit carreau (1 mm)", "40 ms en largeur, 0,1 mV en hauteur"], ["1 grand carreau (5 mm)", "200 ms, 0,5 mV"], ["Calcul de la FC", "300 divisé par le nombre de grands carreaux entre deux QRS (rythme régulier)"]])}
      <h3>10 électrodes, 12 dérivations</h3>${rows([["Membres", "R, L, F et N donnent I, II, III, aVR, aVL, aVF. N sert de référence anti-parasite."], ["Précordiales", "C1 à C6 donnent V1 à V6, autour du cœur sur la poitrine."]])}
      <h3>Les filtres</h3>${rows([["Ligne de base (passe-haut)", "enlève les dérives lentes ; trop fort, il déforme le ST"], ["EMG / passe-bas", "enlève les tremblements ; trop fort, il rabote le QRS"], ["Secteur (AC)", "enlève le 50 Hz"]])}
      <p class="small">Valeurs usuelles chez l'adulte, données pour comprendre les contrôles. Elles ne servent pas à poser un diagnostic.</p></div>`;
    ov.classList.remove("hidden");
    $("basesClose").onclick = () => ov.classList.add("hidden");
  }

  /* ---------- bouton ---------- */
  const btn = document.createElement("button"); btn.id = "btnHelp";
  $("btnConnect").before(btn);
  function apply() {
    btn.textContent = on ? "❓ Aide : activée" : "❓ Mode aide";
    btn.classList.toggle("active", on);
    card.classList.toggle("hidden", !on);
    if (!on) tip.classList.add("hidden");
    const old = scn.querySelector(".scnhelp"); if (!on && old) old.remove();
    if (on) { refreshCard(); scn.appendChild(document.createComment("")).remove(); }
  }
  btn.onclick = () => { on = !on; try { localStorage.setItem("ecgsim_help", on ? "1" : "0"); } catch {} apply(); };
  setInterval(() => { if (on) refreshCard(); }, 300);
  apply();
  window.__help = { TOPICS, BY_PRESET, BY_TEST, currentKey };   // pour les tests
})();
