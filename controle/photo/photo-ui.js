/* GéoPrisme · Photogrammétrie : lecture des résultats du moteur (phase1_analyse.json, phase2_homologues.json) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (x, d = 1) => x == null || x === '' ? '—' : Number(x).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ST = { ok: ['Conforme', 'ok'], warn: ['À surveiller', 'warn'], ko: ['Non conforme', 'ko'], na: ['Non évalué', 'na'] };
let P1 = null, P2 = null;

function status(t, err) { const el = $('phStatus'); el.textContent = t; el.style.color = err ? '#b3261e' : ''; }

async function charger(files) {
  const msgs = [];
  for (const f of files) {
    try {
      const d = JSON.parse(await f.text());
      if (d.phase === 1 && Array.isArray(d.photos)) { P1 = d; msgs.push(f.name + ' : analyse des photos'); }
      else if (d.phase === 2 && Array.isArray(d.couples)) { P2 = d; msgs.push(f.name + ' : points homologues'); }
      else msgs.push(f.name + ' : fichier non reconnu (attendu : phase1_analyse.json ou phase2_homologues.json)');
    } catch (e) { msgs.push(f.name + ' : illisible (' + e.message + ')'); }
  }
  status(msgs.join(' · '), !P1 && !P2);
  const dz = $('phDrop');
  dz.classList.toggle('has', !!(P1 || P2));
  dz.querySelector('strong').textContent = [P1 && 'Phase 1 chargée', P2 && 'Phase 2 chargée'].filter(Boolean).join(' · ') || 'Choisir les fichiers du moteur';
  afficher();
}

function verdict(v, titre) {
  const s = ST[v] || ST.na;
  return '<div class="verdict ' + s[1] + '"><span class="big">' + esc(s[0]) + '</span><span>' + esc(titre) + '</span></div>';
}
function controles(C) {
  return '<div class="tw"><table class="stack"><thead><tr><th>Code</th><th>Contrôle</th><th>Résultat</th><th>Détail</th></tr></thead><tbody>' + C.map(c => {
    const s = ST[c.statut] || ST.na;
    const ph = c.photos && c.photos.length && c.statut !== 'ok' ? '<br><span class="muted" style="font-size:12px">' + esc(c.photos.slice(0, 12).join(', ')) + (c.photos.length > 12 ? ' …' : '') + '</span>' : '';
    return '<tr><td>' + esc(c.code) + '</td><td>' + esc(c.libelle) + '</td><td><span class="pill ' + s[1] + '">' + s[0] + '</span></td><td>' + esc(c.detail) + ph + '</td></tr>';
  }).join('') + '</tbody></table></div>';
}
function kv(rows) { return '<dl class="kv">' + rows.map(([a, b]) => '<dt>' + esc(a) + '</dt><dd>' + esc(b) + '</dd>').join('') + '</dl>'; }

function carte() {
  const ph = (P1 && P1.photos) || [];
  if (ph.length < 2) return '';
  const W = 760, H = 500;
  const xs = [], ys = [];
  ph.forEach(p => { (p.emprise || [[p.e, p.n]]).forEach(([x, y]) => { xs.push(x); ys.push(y); }); });
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  const k = Math.min((W - 40) / ((maxx - minx) || 1), (H - 40) / ((maxy - miny) || 1));
  const X = e => (20 + (e - minx) * k).toFixed(1), Y = n => (H - 20 - (n - miny) * k).toFixed(1);
  const pos = {}; ph.forEach(p => { pos[p.nom] = p; });
  const probl = new Set(); (P1.controles || []).forEach(c => { if (c.statut === 'ko' || c.statut === 'warn') (c.photos || []).forEach(n => probl.add(n)); });
  let g = '';
  ph.forEach(p => { if (p.emprise) g += '<polygon points="' + p.emprise.map(([x, y]) => X(x) + ',' + Y(y)).join(' ') + '" fill="#1f3266" fill-opacity="0.05" stroke="#1f3266" stroke-opacity="0.22" stroke-width="0.6"/>'; });
  if (P2) {
    const vmax = Math.max(1, ...P2.couples.filter(c => c.valide).map(c => c.inliers));
    P2.couples.forEach(c => {
      const a = pos[c.a], b = pos[c.b]; if (!a || !b) return;
      g += c.valide
        ? '<line x1="' + X(a.e) + '" y1="' + Y(a.n) + '" x2="' + X(b.e) + '" y2="' + Y(b.n) + '" stroke="#1f3266" stroke-opacity="0.35" stroke-width="' + (0.3 + 2.2 * c.inliers / vmax).toFixed(2) + '"><title>' + esc(c.a + ' – ' + c.b + ' : ' + c.inliers + ' points') + '</title></line>'
        : '<line x1="' + X(a.e) + '" y1="' + Y(a.n) + '" x2="' + X(b.e) + '" y2="' + Y(b.n) + '" stroke="#b3261e" stroke-opacity="0.4" stroke-dasharray="3 3" stroke-width="0.8"/>';
    });
  } else {
    const lignes = {}; ph.forEach(p => { (lignes[p.ligne] = lignes[p.ligne] || []).push(p); });
    Object.values(lignes).forEach(l => { l.sort((a, b) => a.rang - b.rang); g += '<polyline points="' + l.map(p => X(p.e) + ',' + Y(p.n)).join(' ') + '" fill="none" stroke="#c92a80" stroke-width="1.2" stroke-opacity="0.7"/>'; });
  }
  ph.forEach(p => {
    const bad = probl.has(p.nom) || (P2 && (P2.controles || []).some(c => c.statut !== 'ok' && (c.photos || []).includes(p.nom)));
    g += '<circle cx="' + X(p.e) + '" cy="' + Y(p.n) + '" r="' + (bad ? 3.4 : 2.3) + '" fill="' + (bad ? '#b3261e' : '#c92a80') + '"><title>' + esc(p.nom + ' · ligne ' + p.ligne + (p.gsd_cm ? ' · GSD ' + nf(p.gsd_cm, 2) + ' cm' : '')) + '</title></circle>';
  });
  const cible = Math.max((maxx - minx) / 5, 1), base = Math.pow(10, Math.floor(Math.log10(cible)));
  const m = [base, 2 * base, 5 * base].filter(b => b <= cible).pop();
  g += '<line x1="20" y1="' + (H - 8) + '" x2="' + (20 + m * k).toFixed(1) + '" y2="' + (H - 8) + '" stroke="#16202a" stroke-width="2"/><text x="' + (24 + m * k).toFixed(1) + '" y="' + (H - 4) + '" font-size="11">' + m + ' m</text>';
  g += '<text x="' + (W - 22) + '" y="22" font-size="13" font-weight="700" text-anchor="middle">N</text><path d="M' + (W - 22) + ',26 l-5,12 h10 z" fill="#16202a"/>';
  return '<section><h3 style="margin:0 0 6px;font-size:16px;color:var(--navy)">' + (P2 ? 'Graphe de connexion du bloc' : 'Plan de vol reconstitué') + '</h3><p class="muted" style="font-size:13px;margin:0 0 8px">' +
    (P2 ? 'Un trait par couple de photos apparié (épaisseur = points communs) ; tirets rouges : couples sans liaison fiable.' : 'Emprises au sol (bleu), lignes de vol (rose).') + ' Points rouges : photos à revoir. EPSG:' + esc(P1.resume && P1.resume.epsg) + '.</p>' +
    '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" style="max-width:' + W + 'px;background:#fafbff;border:1px solid var(--line);border-radius:12px">' + g + '</svg></section>';
}

function afficher() {
  const out = $('phOut'); let h = '';
  if (P1) {
    const R = P1.resume || {};
    h += '<section>' + verdict(P1.verdict, 'Phase 1 · analyse des photographies · ' + (P1.dossier || '')) + '</section>';
    h += '<section>' + kv([['Photos', R.photos], ['Caméra', R.camera], ['Système', 'UTM EPSG:' + R.epsg], ['Lignes de vol', R.lignes], ['Hauteur de vol', nf(R.hauteur_m) + ' m'],
      ['GSD', nf(R.gsd_cm, 2) + ' cm/pixel'], ['Surface couverte', nf(R.surface_ha, 2) + ' ha'], ['Recouvrement longitudinal', nf(R.rec_long, 0) + ' %'], ['Recouvrement latéral', nf(R.rec_lat, 0) + ' %'],
      ['Photos par point (médiane)', nf(R.multiplicite, 0)], ['Vol', (R.debut || '—').replace('T', ' ') + ' → ' + ((R.fin || '').slice(11) || '—')], ['Analyse', (P1.date || '').replace('T', ' ') + ' · moteur ' + (P1.version || '')]]) + '</section>';
    h += '<section>' + controles(P1.controles || []) + '</section>';
  }
  if (P2) {
    const R = P2.resume || {};
    h += '<section>' + verdict(P2.verdict, 'Phase 2 · points homologues · ' + (R.methode || '')) + '</section>';
    h += '<section>' + kv([['Points détectés (médiane / photo)', R.points_detectes_median], ['Couples testés', R.couples_testes], ['Couples valides', R.couples_valides],
      ['Appariements cohérents (médiane / couple)', R.inliers_median], ['Points homologues', R.points_homologues], ['Points vus sur 3 photos ou plus', R.points_3plus],
      ['Multiplicité moyenne', nf(R.multiplicite_moyenne, 2)], ['Blocs', R.composantes]]) + '</section>';
    h += '<section>' + controles(P2.controles || []) + '</section>';
  }
  if (P1) h += carte();
  if (P1) {
    const p2 = {}; if (P2) (P2.photos || []).forEach(p => { p2[p.nom] = p; });
    h += '<details class="adv"><summary>Détail par photo (' + P1.photos.length + ')</summary><div class="tw" style="max-height:420px"><table class="stack"><thead><tr><th>Photo</th><th>Ligne</th><th>E</th><th>N</th><th>GSD (cm)</th><th>Rec. long.</th><th>Rec. lat.</th><th>RTK</th>' + (P2 ? '<th>Voisines</th><th>Homologues</th>' : '') + '</tr></thead><tbody>' +
      P1.photos.map(p => '<tr><td>' + esc(p.nom) + '</td><td>' + p.ligne + '</td><td>' + nf(p.e, 2) + '</td><td>' + nf(p.n, 2) + '</td><td>' + nf(p.gsd_cm, 2) + '</td><td>' + nf(p.rec_long, 0) + ' %</td><td>' + nf(p.rec_lat, 0) + ' %</td><td>' + (p.rtk == null ? '—' : p.rtk === 50 ? 'fixe' : p.rtk) + '</td>' +
        (P2 ? '<td>' + ((p2[p.nom] || {}).couples ?? '—') + '</td><td>' + ((p2[p.nom] || {}).homologues ?? '—') + '</td>' : '') + '</tr>').join('') + '</tbody></table></div></details>';
  }
  if (!P1 && P2) h += '<p class="muted">Ajoutez phase1_analyse.json pour voir le graphe de connexion sur le plan de vol.</p>';
  out.innerHTML = h;
  out.classList.toggle('hide', !h);
}

const dz = $('phDrop'), inp = $('phFile');
dz.addEventListener('click', () => inp.click());
dz.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inp.click(); } });
dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('has'); });
dz.addEventListener('dragleave', () => dz.classList.toggle('has', !!(P1 || P2)));
dz.addEventListener('drop', e => { e.preventDefault(); charger([...e.dataTransfer.files]); });
inp.addEventListener('change', () => { charger([...inp.files]); inp.value = ''; });
