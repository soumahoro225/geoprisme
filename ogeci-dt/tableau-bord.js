// OGECI · Tableau de bord national des dossiers techniques (carte, indicateurs, graphiques)
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const PAL = ['#0b7a46', '#c92a80', '#1e88e5', '#f4511e', '#8e24aa', '#00897b', '#6d4c41', '#3949ab', '#c0ca33', '#e53935', '#5e35b1', '#fb8c00', '#546e7a', '#d81b60'];
const fr = (n, d = 0) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: d });
const AUTRES = '(autres géomètres-experts)';

// villes de référence (centres des régions du tableau de l'Ordre)
const VILLES = [
  ['Abidjan', 5.345, -4.024, 'Abidjan', 40], ['Yamoussoukro', 6.82, -5.277, 'Yamoussoukro', 6], ['Bouaké', 7.69, -5.03, 'Bouaké-Katiola', 8], ['San-Pédro', 4.75, -6.64, 'San-Pédro-Sassandra-Soubré', 7],
  ['Korhogo', 9.458, -5.629, 'Korhogo-Ferkessédougou-Boundiali', 5], ['Daloa', 6.877, -6.45, 'Daloa-Bouaflé', 5], ['Man', 7.412, -7.554, 'Man-Duékoué-Guiglo', 4], ['Gagnoa', 6.131, -5.951, 'Gagnoa-Divo', 4],
  ['Abengourou', 6.73, -3.496, 'Abengourou-Aboisso', 3], ['Agboville', 5.928, -4.213, 'Agboville-Adzopé', 3], ['Bondoukou', 8.04, -2.8, 'Bondoukou-Bouna', 2], ['Dimbokro', 6.648, -4.705, 'Dimbokro-Daoukro', 2],
  ['Odienné', 9.51, -7.565, 'Odienné-Touba-Minignan', 1], ['Séguéla', 7.961, -6.673, 'Séguéla-Mankono', 1], ['Grand-Bassam', 5.211, -3.738, 'Abidjan', 4], ['Bingerville', 5.355, -3.885, 'Abidjan', 4]
];

let ctx = null, lignes = [], demo = false, carte = null, calque = null, mode = 'points', graphes = {};

export function initTableau(SB, profil, expert) {
  ctx = { SB, profil, expert, admin: profil.role === 'administrateur' };
  const an = new Date().getFullYear();
  $('ogAnnee').innerHTML = Array.from({ length: Math.max(1, an - 2025) }, (_, k) => an - k).map(a => '<option>' + a + '</option>').join('');
  if (ctx.admin) { $('ogStatsSub').textContent = 'Registre national de l’OGECI · vue administrateur : tous les géomètres-experts.'; $('tbDemoBox').classList.remove('hide'); }
  else { $('ogStatsSub').textContent = 'Vos dossiers en détail ; ceux de vos confrères sont anonymisés (position arrondie à 500 m).'; $('tbExpertBox').classList.add('hide'); }
  ['ogAnnee'].forEach(i => $(i).addEventListener('change', charger));
  ['tbRegion', 'tbExpert'].forEach(i => $(i).addEventListener('change', rendre));
  $('tbDemo').addEventListener('change', () => { demo = $('tbDemo').checked; $('tbDemoMsg').classList.toggle('hide', !demo); charger(); });
  $('tbMode').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { mode = b.dataset.m; $('tbMode').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); dessinerCarte(); }));
  $('tbPrint').addEventListener('click', () => window.print());
  $('ogCsv').addEventListener('click', csv);
}

export async function charger() {
  const an = +$('ogAnnee').value;
  if (demo) lignes = fictives(an);
  else {
    const r = await ctx.SB.rpc('ogeci_dt_tableau', { p_annee: an });
    if (r.error) { $('ogKpis').innerHTML = '<p class="msg">' + esc(r.error.message) + '</p>'; return; }
    lignes = (r.data || []).map(l => ({ ...l, ...position(l) }));
  }
  const regs = [...new Set(lignes.map(l => l.region).filter(Boolean))].sort();
  const exps = [...new Set(lignes.map(l => l.expert_nom).filter(n => n && n !== AUTRES))].sort();
  const garde = (id, vals) => { const v = $(id).value; $(id).innerHTML = '<option value="">' + (id === 'tbRegion' ? 'Toutes' : 'Tous') + '</option>' + vals.map(x => '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>').join(''); };
  garde('tbRegion', regs); garde('tbExpert', exps);
  rendre();
}

function position(l) {
  if (l.x == null || l.y == null) return { lat: null, lng: null };
  const zone = /29/.test(l.systeme || '') ? 29 : 30;
  try { const [lng, lat] = window.proj4('+proj=utm +zone=' + zone + ' +datum=WGS84 +units=m +no_defs', 'EPSG:4326', [+l.x, +l.y]); return lat > 3 && lat < 11.5 && lng > -9 && lng < -2 ? { lat, lng } : { lat: null, lng: null }; }
  catch (e) { return { lat: null, lng: null }; }
}

function filtrees(annee) {
  const reg = $('tbRegion').value, ex = $('tbExpert').value;
  return lignes.filter(l => new Date(l.genere_le).getFullYear() === annee && (!reg || l.region === reg) && (!ex || l.expert_nom === ex));
}

function rendre() {
  const an = +$('ogAnnee').value, cur = filtrees(an), prev = filtrees(an - 1);
  const ok = cur.filter(l => !l.annule), okp = prev.filter(l => !l.annule), ann = cur.length - ok.length;
  const surf = ok.reduce((a, l) => a + (+l.surface_m2 || 0), 0);
  const experts = new Set(ok.map(l => l.expert_nom).filter(n => n !== AUTRES));
  const verifs = cur.reduce((a, l) => a + (l.nb_verifications || 0), 0);
  const evol = okp.length ? (ok.length - okp.length) / okp.length * 100 : null;
  const mien = ok.filter(l => l.mien).length;
  const k = (v, l, e, cls) => '<div class="tb-kpi"><b>' + v + '</b><span>' + l + '</span>' + (e ? '<em class="' + (cls || '') + '">' + e + '</em>' : '') + '</div>';
  $('ogKpis').innerHTML =
    k(fr(ok.length), 'dossiers techniques valides en ' + an, evol == null ? (okp.length ? '' : 'pas de données ' + (an - 1)) : (evol >= 0 ? '▲ +' : '▼ ') + fr(evol, 1) + ' % par rapport à ' + (an - 1), evol == null ? '' : evol >= 0 ? 'up' : 'down') +
    k(fr(ann), 'annulés', cur.length ? fr(ann / cur.length * 100, 1) + ' % des dossiers émis' : '') +
    (ctx.admin || demo ? k(fr(experts.size), 'géomètres-experts actifs', 'sur 63 inscrits au tableau') : k(fr(mien), 'vos dossiers valides', ok.length ? fr(mien / ok.length * 100, 1) + ' % du total national' : '')) +
    k(fr(surf / 10000, 1) + ' ha', 'surface totale bornée', '') +
    k(fr(ok.length ? surf / ok.length : 0) + ' m²', 'contenance moyenne', '') +
    k(fr(verifs), 'vérifications par QR code', 'contrôles d’authenticité');
  if (carte) carte._cadre = false;
  dessinerCarte(); lotissements(ok); graphiques(ok, okp, an); tableau(cur);
}

// ------------------------------------------------------------ carte
function dessinerCarte() {
  const L = window.L; if (!L) return;
  if (!carte) {
    carte = L.map('tbMap', { zoomSnap: 0.5 }).setView([7.6, -5.5], 6.5);
    const plan = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(carte);
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri' });
    L.control.layers({ Plan: plan, Satellite: sat }, {}, { position: 'topright' }).addTo(carte); L.control.scale({ imperial: false }).addTo(carte);
  }
  carte.invalidateSize();
  if (calque) { carte.removeLayer(calque); calque = null; }
  if (carte._leg) { carte.removeControl(carte._leg); carte._leg = null; }
  const an = +$('ogAnnee').value, pts = filtrees(an).filter(l => !l.annule && l.lat != null);
  $('tbMapNote').textContent = pts.length + ' dossier' + (pts.length > 1 ? 's' : '') + ' localisé' + (pts.length > 1 ? 's' : '') + ' sur la carte' + (filtrees(an).filter(l => !l.annule && l.lat == null).length ? ' · ' + filtrees(an).filter(l => !l.annule && l.lat == null).length + ' sans coordonnées exploitables' : '') + (ctx.admin || demo ? '' : ' · dossiers des confrères à 500 m près');
  const top = [...compter(pts, l => l.expert_nom)].sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  const couleurExpert = n => n === AUTRES ? '#90a4ae' : (top.indexOf(n) >= 0 ? PAL[top.indexOf(n)] : '#78909c');
  if (mode === 'points') {
    calque = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 45, iconCreateFunction: c => { const n = c.getChildCount(); const t = n < 10 ? 30 : n < 50 ? 38 : 46; return L.divIcon({ html: '<div style="width:' + t + 'px;height:' + t + 'px;line-height:' + t + 'px;border-radius:50%;background:#0b7a46e6;color:#fff;text-align:center;font:700 12px Inter,sans-serif;box-shadow:0 0 0 5px #0b7a4640">' + n + '</div>', className: '', iconSize: [t, t] }); } });
    pts.forEach(l => {
      const m = L.marker([l.lat, l.lng], { icon: L.divIcon({ className: '', html: '<div class="tb-pin" style="background:' + couleurExpert(l.expert_nom) + '"></div>', iconSize: [14, 14] }) });
      m.bindPopup('<b>' + esc(l.numero || 'Dossier technique') + '</b><br>' + esc(l.expert_nom) + (l.expert_cabinet ? ' · ' + esc(l.expert_cabinet) : '') + '<br>' + esc(l.lotissement || '') + '<br>' + fr(+l.surface_m2 || 0) + ' m² · ' + new Date(l.genere_le).toLocaleDateString('fr-FR') + '<br><span style="color:#666">' + esc(l.nature || '') + '</span>');
      calque.addLayer(m);
    });
    if (ctx.admin || demo) legende(top.map((n, i) => [PAL[i], n]).concat(top.length ? [['#78909c', 'autres experts']] : []));
  } else if (mode === 'grille') {
    // densité : carrés de 0,1° (environ 11 km)
    const pas = carte.getZoom() >= 10 ? 0.01 : carte.getZoom() >= 8 ? 0.05 : 0.1, cases = new Map();
    pts.forEach(l => { const k = Math.floor(l.lat / pas) + ',' + Math.floor(l.lng / pas); cases.set(k, (cases.get(k) || 0) + 1); });
    const max = Math.max(1, ...cases.values()); calque = L.layerGroup();
    cases.forEach((n, k) => { const [a, b] = k.split(',').map(Number); const t = n / max; L.rectangle([[a * pas, b * pas], [(a + 1) * pas, (b + 1) * pas]], { weight: 0.5, color: '#7a1450', fillColor: chaleur(t), fillOpacity: 0.25 + t * 0.6 }).bindTooltip(n + ' dossier' + (n > 1 ? 's' : '')).addTo(calque); });
    legende([[chaleur(0.05), 'faible'], [chaleur(0.5), 'moyenne'], [chaleur(1), 'forte (' + max + ' dossiers)']]);
  } else {
    // par région : cercles proportionnels au centre de chaque région
    const par = compter(pts, l => l.region || 'Non renseignée'), max = Math.max(1, ...par.values()); calque = L.layerGroup();
    par.forEach((n, reg) => {
      const v = VILLES.find(x => x[3] === reg) || null; const ps = pts.filter(l => (l.region || 'Non renseignée') === reg);
      const c = v ? [v[1], v[2]] : [ps.reduce((a, l) => a + l.lat, 0) / ps.length, ps.reduce((a, l) => a + l.lng, 0) / ps.length];
      L.circleMarker(c, { radius: 10 + 34 * Math.sqrt(n / max), color: '#fff', weight: 2, fillColor: '#c92a80', fillOpacity: 0.75 }).bindTooltip('<b>' + esc(reg) + '</b><br>' + n + ' dossier' + (n > 1 ? 's' : ''), { direction: 'top' }).addTo(calque);
      L.marker(c, { interactive: false, icon: L.divIcon({ className: '', html: '<div style="transform:translate(-50%,-50%);font:800 12px Inter,sans-serif;color:#fff;text-shadow:0 0 3px #0008">' + n + '</div>', iconSize: [0, 0] }) }).addTo(calque);
    });
  }
  calque.addTo(carte);
  if (!carte._cadre) { carte._cadre = true; const cadrer = () => { carte.invalidateSize(); if (pts.length) carte.fitBounds(L.latLngBounds(pts.map(l => [l.lat, l.lng])).pad(0.1), { maxZoom: 12 }); else carte.setView([7.6, -5.5], 6.5); }; cadrer(); setTimeout(cadrer, 120); }
}
const chaleur = t => `hsl(${Math.round(55 - 55 * t)}, 90%, ${Math.round(60 - 18 * t)}%)`;
function legende(items) {
  if (!items.length) return;
  const L = window.L, c = L.control({ position: 'bottomleft' });
  c.onAdd = () => { const d = L.DomUtil.create('div', 'tb-leg'); d.innerHTML = items.map(([col, t]) => '<div><i style="background:' + col + '"></i>' + esc(t) + '</div>').join(''); return d; };
  c.addTo(carte); carte._leg = c;
}
function compter(arr, f) { const m = new Map(); arr.forEach(x => { const k = f(x); m.set(k, (m.get(k) || 0) + 1); }); return m; }

// ------------------------------------------------------------ lotissements
function lotissements(ok) {
  const t = [...compter(ok.filter(l => l.lotissement), l => l.lotissement)].sort((a, b) => b[1] - a[1]).slice(0, 10), max = t.length ? t[0][1] : 1;
  $('tbLots').innerHTML = t.length ? t.map(([n, v]) => '<div class="tb-lot"><span>' + esc(n) + '</span><b>' + v + '</b><i><s style="width:' + (v / max * 100) + '%"></s></i></div>').join('') : '<p class="muted">Aucun lotissement renseigné.</p>';
}

// ------------------------------------------------------------ graphiques
function graphe(id, cfg) { if (graphes[id]) graphes[id].destroy(); graphes[id] = new window.Chart($(id), cfg); }
function graphiques(ok, okp, an) {
  if (!window.Chart) return;
  window.Chart.defaults.font.family = 'Inter, system-ui, sans-serif'; window.Chart.defaults.color = '#5b6670';
  const parMois = a => { const m = Array(12).fill(0); a.forEach(l => m[new Date(l.genere_le).getMonth()]++); return m; };
  graphe('chMois', { type: 'bar', data: { labels: MOIS, datasets: [{ label: String(an), data: parMois(ok), backgroundColor: '#0b7a46', borderRadius: 5 }, { type: 'line', label: String(an - 1), data: parMois(okp), borderColor: '#c92a80', backgroundColor: '#c92a80', tension: 0.3, pointRadius: 3 }] }, options: { maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } } } });
  const reg = [...compter(ok, l => l.region || 'Non renseignée')].sort((a, b) => b[1] - a[1]);
  graphe('chRegion', { type: 'bar', data: { labels: reg.map(x => x[0]), datasets: [{ data: reg.map(x => x[1]), backgroundColor: '#c92a80', borderRadius: 4 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false }, ticks: { font: { size: 11 } } } } } });
  const ex = [...compter(ok, l => l.expert_nom)].filter(x => x[0] !== AUTRES || !(ctx.admin || demo)).sort((a, b) => b[1] - a[1]).slice(0, 10);
  $('chExpertT').textContent = ctx.admin || demo ? 'Géomètres-experts les plus actifs' : 'Vous et vos confrères';
  graphe('chExpert', { type: 'bar', data: { labels: ex.map(x => x[0]), datasets: [{ data: ex.map(x => x[1]), backgroundColor: ex.map((x, i) => PAL[i % PAL.length]), borderRadius: 4 }] }, options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { grid: { display: false }, ticks: { font: { size: 11 } } } } } });
  const nat = [...compter(ok, l => (l.nature || 'MORCELLEMENT').toUpperCase())].sort((a, b) => b[1] - a[1]);
  graphe('chNature', { type: 'doughnut', data: { labels: nat.map(x => x[0]), datasets: [{ data: nat.map(x => x[1]), backgroundColor: PAL, borderWidth: 2 }] }, options: { maintainAspectRatio: false, cutout: '58%', plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } } } });
  const tr = [['< 300 m²', 0, 300], ['300–500', 300, 500], ['500–800', 500, 800], ['800–1 500', 800, 1500], ['> 1 500 m²', 1500, 1e12]];
  graphe('chSurf', { type: 'bar', data: { labels: tr.map(t => t[0]), datasets: [{ label: 'Dossiers', data: tr.map(t => ok.filter(l => +l.surface_m2 >= t[1] && +l.surface_m2 < t[2]).length), backgroundColor: '#1e88e5', borderRadius: 4 }] }, options: { maintainAspectRatio: false, plugins: { legend: { display: false }, title: { display: true, text: 'Contenances' } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false }, ticks: { font: { size: 10 } } } } } });
}

// ------------------------------------------------------------ tableau par expert
function tableau(cur) {
  const m = new Map();
  cur.forEach(l => { const e = m.get(l.expert_nom) || { nom: l.expert_nom, cab: l.expert_cabinet, reg: l.region, mois: Array(12).fill(0), nb: 0, ann: 0, surf: 0 }; if (l.annule) e.ann++; else { e.nb++; e.mois[new Date(l.genere_le).getMonth()]++; e.surf += +l.surface_m2 || 0; } m.set(l.expert_nom, e); });
  const ex = [...m.values()].sort((a, b) => b.nb - a.nb), tot = Array(12).fill(0); ex.forEach(e => e.mois.forEach((v, i) => tot[i] += v));
  $('ogParExpertT').textContent = ctx.admin || demo ? 'Détail par géomètre-expert' : 'Vos dossiers et ceux de vos confrères';
  $('ogParExpert').innerHTML = ex.length ? '<table class="og"><thead><tr><th>Géomètre-expert</th><th>Cabinet</th><th>Région</th>' + MOIS.map(x => '<th class="n">' + x + '</th>').join('') + '<th class="n">Total</th><th class="n">Annulés</th><th class="n">Surface (ha)</th></tr></thead><tbody>' +
    ex.map(e => '<tr><td><b>' + esc(e.nom) + '</b></td><td>' + esc(e.cab) + '</td><td>' + esc(e.reg) + '</td>' + e.mois.map(v => '<td class="n">' + (v || '') + '</td>').join('') + '<td class="n"><b>' + e.nb + '</b></td><td class="n">' + (e.ann || '') + '</td><td class="n">' + fr(e.surf / 10000, 2) + '</td></tr>').join('') +
    '</tbody><tfoot><tr><td colspan="3"><b>Total</b></td>' + tot.map(v => '<td class="n"><b>' + (v || '') + '</b></td>').join('') + '<td class="n"><b>' + ex.reduce((a, e) => a + e.nb, 0) + '</b></td><td class="n">' + (ex.reduce((a, e) => a + e.ann, 0) || '') + '</td><td class="n">' + fr(ex.reduce((a, e) => a + e.surf, 0) / 10000, 2) + '</td></tr></tfoot></table>'
    : '<p class="muted">Aucun dossier technique pour cette sélection.</p>';
}

function csv() {
  const an = +$('ogAnnee').value, cur = filtrees(an);
  const rows = [['N°', 'Date', 'Géomètre-expert', 'Cabinet', 'Région', 'Nature', 'Lotissement', 'Surface (m²)', 'Annulé', 'Vérifications QR']].concat(cur.map(l => [l.numero || '', new Date(l.genere_le).toLocaleDateString('fr-FR'), l.expert_nom, l.expert_cabinet, l.region, l.nature, l.lotissement, l.surface_m2, l.annule ? 'oui' : 'non', l.nb_verifications]));
  const t = '\ufeff' + rows.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = 'OGECI_dossiers_techniques_' + an + (demo ? '_DEMO' : '') + '.csv'; a.click();
}

// ------------------------------------------------------------ données fictives (aperçu de présentation)
function fictives(an) {
  let g = an * 7919; const rnd = () => { g = (g * 16807) % 2147483647; return (g - 1) / 2147483646; };
  const T = window.TABLEAU_ORDRE || [], poids = VILLES.reduce((a, v) => a + v[4], 0), out = [];
  const natures = [['MORCELLEMENT', 70], ['FUSION', 10], ['MORCELLEMENT ET FUSION', 8], ['LOTISSEMENT', 7], ['RÉQUISITION', 5]];
  const pick = (arr, w) => { let r = rnd() * arr.reduce((a, x) => a + w(x), 0); for (const x of arr) { r -= w(x); if (r <= 0) return x; } return arr[0]; };
  for (const [annee, n, jusqua] of [[an - 1, 300, 12], [an, 420, new Date().getFullYear() === an ? new Date().getMonth() + 1 : 12]]) {
    for (let i = 0; i < n; i++) {
      const v = pick(VILLES, x => x[4]);
      const locaux = T.filter(e => e[0] === v[3]), e = locaux.length && rnd() < 0.75 ? locaux[Math.floor(rnd() * locaux.length)] : T[Math.floor(rnd() * T.length)];
      const mois = Math.min(jusqua - 1, Math.floor(Math.pow(rnd(), 0.85) * jusqua)), jour = 1 + Math.floor(rnd() * 27);
      const r = 0.06 * Math.sqrt(-2 * Math.log(rnd() + 1e-9)), a = rnd() * 2 * Math.PI;
      out.push({ mien: false, numero: 'OGECI-DT-' + annee + '-' + String(i + 1).padStart(5, '0') + ' (fictif)', genere_le: new Date(annee, mois, jour, 10).toISOString(), expert_nom: e[1], expert_cabinet: e[2], region: v[3],
        nature: pick(natures, x => x[1])[0], lotissement: v[0] + ' ' + ['Extension', 'Résidentiel', 'Cité', 'Village'][Math.floor(rnd() * 4)] + ' ' + (1 + Math.floor(rnd() * 4)),
        surface_m2: Math.round(250 + Math.pow(rnd(), 2) * 1800), lat: v[1] + r * Math.cos(a), lng: v[2] + r * Math.sin(a), annule: rnd() < 0.04, nb_verifications: Math.floor(rnd() * 4) });
    }
  }
  return out;
}
