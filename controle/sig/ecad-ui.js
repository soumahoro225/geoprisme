// GéoPrisme – e-cadastre : cartothèque des localités et SIG web (Leaflet + Supabase)
import * as D from '../dt/dt-core.js?v=5';
import * as G from './sig-core.js?v=3';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = (v, d = 0) => (+v || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const E = { locs: [], couches: [], cur: null, map: null, layers: {}, data: {}, hl: null };
const sb = () => window.gpSB;
const msg = (t, w) => { const e = $('ecMsg'); e.textContent = t; e.style.color = w ? '#b3261e' : ''; };
if (!$('ecCards')) throw new Error('panneau absent');

// ------------------------------------------------------------ chargement de Leaflet
let LL = null;
function leaflet() {
  if (LL) return LL;
  LL = new Promise((ok, ko) => {
    const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = new URL('../../vendor/leaflet-1.9.4/leaflet.css', import.meta.url).href; document.head.appendChild(c);
    const s = document.createElement('script'); s.src = new URL('../../vendor/leaflet-1.9.4/leaflet.js', import.meta.url).href; s.onload = () => ok(window.L); s.onerror = () => ko(new Error('carte indisponible (pas de réseau ?)')); document.head.appendChild(s);
  });
  return LL;
}

// ------------------------------------------------------------ cartothèque
async function loadList() {
  if (!sb()) return;
  const [a, b] = await Promise.all([sb().from('ecad_localites').select('*').order('nom'), sb().from('ecad_couches').select('*').order('cree_le')]);
  if (a.error) { msg('Lecture impossible : ' + a.error.message + '. La base e-cadastre est-elle installée ?', true); return; }
  E.locs = a.data || []; E.couches = b.data || []; renderCards();
}
function renderCards() {
  $('ecCards').innerHTML = E.locs.map(l => {
    const C = E.couches.filter(c => c.localite_id === l.id), parc = C.filter(c => c.genre === 'parcelles'), np = parc.reduce((s, c) => s + (c.nb_objets || 0), 0);
    const last = C.length ? new Date(C[C.length - 1].cree_le).toLocaleDateString('fr-FR') : '';
    return `<button type="button" class="mod ec-card" data-id="${l.id}"><span class="${np ? 'live' : 'soon'}">${np ? nf(np) + ' parcelles' : 'Aucune donnée'}</span><h3>${esc(l.nom)}</h3><p>${esc(l.region ? 'Région ' + l.region : '')} · UTM ${esc(l.zone_utm)}N<br>${C.length} couche(s)${last ? ' · mise à jour le ' + last : ''}</p></button>`;
  }).join('') || '<p class="muted">Aucune localité.</p>';
  $('ecCards').querySelectorAll('.ec-card').forEach(b => b.addEventListener('click', () => open(b.dataset.id)));
}
addEventListener('gp-session', loadList);
if (window.gpSB) loadList();
$('ecAddLoc').addEventListener('click', () => $('ecLocForm').classList.toggle('hide'));
$('ecLocCancel').addEventListener('click', () => $('ecLocForm').classList.add('hide'));
$('ecLocForm').addEventListener('submit', async e => {
  e.preventDefault(); const lat = parseFloat($('ecLat').value.replace(',', '.')), lon = parseFloat($('ecLon').value.replace(',', '.'));
  const r = await sb().from('ecad_localites').insert({ nom: $('ecNom').value.trim(), region: $('ecRegion').value.trim(), zone_utm: +$('ecZone').value, lat: isFinite(lat) ? lat : null, lon: isFinite(lon) ? lon : null });
  if (r.error) { msg('Création refusée : ' + r.error.message, true); return; }
  $('ecLocForm').reset(); $('ecLocForm').classList.add('hide'); loadList();
});

// ------------------------------------------------------------ SIG web d'une localité
async function open(id) {
  const l = E.locs.find(x => x.id === id); if (!l) return; E.cur = l;
  $('ecList').classList.add('hide'); $('ecView').classList.remove('hide'); $('ecTitle').textContent = l.nom + (l.region ? ' · ' + l.region : '');
  $('ecFound').textContent = ''; $('ecUp').textContent = ''; $('ecSearch').value = '';
  let L; try { L = await leaflet(); } catch (e) { $('ecStats').textContent = e.message; return; }
  if (!E.map) {
    E.map = L.map('ecMap', { zoomControl: true, preferCanvas: true });
    const plan = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics' });
    sat.addTo(E.map); E.base = { 'Satellite': sat, 'Plan': plan };
    E.ctl = L.control.layers(E.base, {}, { collapsed: true }).addTo(E.map);
    L.control.scale({ imperial: false }).addTo(E.map);
    E.map.on('zoomend moveend', labels);
  }
  setTimeout(() => E.map.invalidateSize(), 50);
  for (const k of Object.keys(E.layers)) { E.map.removeLayer(E.layers[k]); E.ctl.removeLayer(E.layers[k]); }
  E.layers = {}; E.data = {};
  if (l.lat != null) E.map.setView([l.lat, l.lon], 15);
  await loadLayers();
}
$('ecBack').addEventListener('click', () => { $('ecView').classList.add('hide'); $('ecList').classList.remove('hide'); renderCards(); });
$('ecFull').addEventListener('click', () => { const w = $('ecWrap'); if (document.fullscreenElement) document.exitFullscreen(); else if (w.requestFullscreen) w.requestFullscreen().then(() => setTimeout(() => E.map.invalidateSize(), 200)); });
document.addEventListener('fullscreenchange', () => setTimeout(() => E.map && E.map.invalidateSize(), 200));

const STY = { OK: '#1f7a4d', PLUSIEURS_NUMEROS: '#d98b00' };
function styleOf(genre) {
  if (genre === 'ilots') return () => ({ color: '#1f3266', weight: 2.5, fill: false });
  if (genre === 'parcelles') return f => { const c = STY[f.properties.CONTROLE] || (f.properties.CONTROLE ? '#b3261e' : '#1f7a4d'); return { color: c, weight: 1.2, fillColor: c, fillOpacity: 0.28 }; };
  return () => ({ color: '#c92a80', weight: 1.5, fillOpacity: 0.15 });
}
function popup(p) { return '<table style="font:12.5px Inter,Arial,sans-serif;border-collapse:collapse">' + Object.entries(p).map(([k, v]) => `<tr><td style="padding:2px 8px 2px 0;color:#5b6670">${esc(k)}</td><td style="padding:2px 0;font-weight:600">${esc(v)}</td></tr>`).join('') + '</table>'; }
async function loadLayers() {
  const L = window.L, C = E.couches.filter(c => c.localite_id === E.cur.id);
  let bounds = null;
  for (const c of C) {
    try {
      let gj = E.data[c.id];
      if (!gj) { const r = await sb().storage.from('ecadastre').download(c.chemin); if (r.error) throw r.error; gj = JSON.parse(await r.data.text()); E.data[c.id] = gj; }
      const lay = L.geoJSON(gj, {
        style: styleOf(c.genre),
        pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 4, color: '#fff', weight: 1, fillColor: '#c92a80', fillOpacity: 1 }),
        onEachFeature: (f, l2) => { l2.bindPopup(popup(f.properties || {})); l2._num = f.properties && f.properties.NUM; l2._genre = c.genre; }
      }).addTo(E.map);
      E.layers[c.id] = lay; E.ctl.addOverlay(lay, esc(c.nom));
      const b = lay.getBounds(); if (b.isValid()) bounds = bounds ? bounds.extend(b) : b;
    } catch (e) { console.error(e); }
  }
  // îlots au-dessus des parcelles
  Object.entries(E.layers).forEach(([id, l]) => { const c = C.find(x => x.id === id); if (c && c.genre === 'ilots') l.bringToFront(); });
  if (bounds) E.map.fitBounds(bounds, { padding: [20, 20] });
  renderSide(); labels();
}
let labelsOn = false;
function labels() {
  if (!E.map) return; const on = E.map.getZoom() >= 18;
  if (on === labelsOn && on === false) return; labelsOn = on;
  for (const lay of Object.values(E.layers)) lay.eachLayer(l => {
    if (l._genre !== 'parcelles' && l._genre !== 'ilots') return;
    if (on && l._num && E.map.getBounds().intersects(l.getBounds())) { if (!l.getTooltip()) l.bindTooltip(String(l._genre === 'ilots' ? 'Îlot ' + l._num : l._num), { permanent: true, direction: 'center', className: 'ec-tip' }); }
    else if (l.getTooltip()) l.unbindTooltip();
  });
}
function renderSide() {
  const C = E.couches.filter(c => c.localite_id === E.cur.id);
  const parc = C.filter(c => c.genre === 'parcelles'), il = C.filter(c => c.genre === 'ilots');
  let anomalies = 0; for (const c of parc) for (const f of (E.data[c.id] || { features: [] }).features) if (f.properties.CONTROLE && f.properties.CONTROLE !== 'OK') anomalies++;
  const surf = parc.reduce((s, c) => s + (c.surface_m2 || 0), 0);
  $('ecStats').innerHTML = `<div class="kpis" style="margin:0;grid-template-columns:1fr 1fr"><div class="kpi"><strong>${nf(parc.reduce((s, c) => s + c.nb_objets, 0))}</strong><span>Parcelles</span></div><div class="kpi"><strong>${nf(il.reduce((s, c) => s + c.nb_objets, 0))}</strong><span>Îlots</span></div><div class="kpi"><strong>${nf(surf / 10000, 2)}</strong><span>Hectares lotis</span></div><div class="kpi"><strong style="color:${anomalies ? '#b3261e' : ''}">${nf(anomalies)}</strong><span>À vérifier</span></div></div>`;
  $('ecLayers').innerHTML = C.length ? C.map(c => `<div class="ec-lay"><input type="checkbox" data-id="${c.id}" checked aria-label="Afficher ${esc(c.nom)}"><span title="${esc(c.nom)} · ${esc(c.source)} · ${new Date(c.cree_le).toLocaleDateString('fr-FR')}">${esc(c.nom)} <span class="muted">(${nf(c.nb_objets)})</span></span><button type="button" data-zoom="${c.id}" title="Zoomer" aria-label="Zoomer sur ${esc(c.nom)}">⌖</button><button type="button" data-dl="${c.id}" title="Télécharger (GeoJSON)" aria-label="Télécharger ${esc(c.nom)}">⭳</button><button type="button" data-del="${c.id}" title="Supprimer" aria-label="Supprimer ${esc(c.nom)}" style="color:#b3261e">×</button></div>`).join('') : '<p class="muted" style="font-size:13px;margin:0">Aucune couche : ajoutez le plan de la localité ci-dessous.</p>';
  $('ecLayers').querySelectorAll('input').forEach(i => i.addEventListener('change', () => { const l = E.layers[i.dataset.id]; if (!l) return; if (i.checked) l.addTo(E.map); else E.map.removeLayer(l); }));
  $('ecLayers').querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', () => { const l = E.layers[b.dataset.zoom]; if (l && l.getBounds().isValid()) E.map.fitBounds(l.getBounds()); }));
  $('ecLayers').querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', () => { const c = C.find(x => x.id === b.dataset.dl), gj = E.data[c.id]; if (!gj) return; const u = URL.createObjectURL(new Blob([JSON.stringify(gj)], { type: 'application/geo+json' })); const a = document.createElement('a'); a.href = u; a.download = (E.cur.nom + '_' + c.nom).replace(/[^\w\-]+/g, '_') + '.geojson'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 3000); }));
  $('ecLayers').querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => delLayer(b.dataset.del)));
}
async function delLayer(id) {
  const c = E.couches.find(x => x.id === id); if (!c || !confirm('Supprimer la couche « ' + c.nom + ' » de ' + E.cur.nom + ' ? Cette action est définitive.')) return;
  const r = await sb().from('ecad_couches').delete().eq('id', id); if (r.error) { alert('Suppression refusée : ' + r.error.message); return; }
  await sb().storage.from('ecadastre').remove([c.chemin]);
  if (E.layers[id]) { E.map.removeLayer(E.layers[id]); E.ctl.removeLayer(E.layers[id]); delete E.layers[id]; }
  E.couches = E.couches.filter(x => x.id !== id); renderSide();
}

// ------------------------------------------------------------ recherche d'un lot
function search() {
  const q = $('ecSearch').value.trim(); if (!q) return; const hits = [];
  for (const lay of Object.values(E.layers)) lay.eachLayer(l => { if (l._genre === 'parcelles' && l._num && String(l._num).split('&').includes(q)) hits.push(l); });
  if (E.hl) { E.hl.remove(); E.hl = null; }
  if (!hits.length) { $('ecFound').textContent = 'Lot ' + q + ' introuvable dans les couches affichées.'; return; }
  const l = hits[0]; E.map.fitBounds(l.getBounds(), { maxZoom: 19, padding: [60, 60] });
  E.hl = window.L.geoJSON(l.toGeoJSON(), { style: { color: '#c92a80', weight: 4, fillOpacity: 0.1 } }).addTo(E.map);
  setTimeout(() => l.openPopup(), 350);
  $('ecFound').textContent = hits.length > 1 ? hits.length + ' parcelles portent ce numéro : la première est affichée.' : 'Lot ' + q + ' trouvé.';
}
$('ecGo').addEventListener('click', search);
$('ecSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); search(); } });

// ------------------------------------------------------------ ajout de données
let libre = null;
async function readPlan(f) {
  const buf = await f.arrayBuffer(), head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 6)));
  if (/\.dwg$/i.test(f.name) || /^AC10\d\d/.test(head)) {
    if (!libre) { const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js'); libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type }; }
    const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG); if (!data) throw new Error('DWG illisible, enregistrez-le en DXF');
    const db = libre.lib.convert(data); try { libre.lib.dwg_free(data); } catch (e) { /* rien */ } return D.fromLibreDwg(db);
  }
  return D.parseDXF(buf);
}
const up = t => { $('ecUp').textContent = t; };
async function store(genre, nom, gj, source, surf) {
  const path = E.cur.id + '/' + Date.now() + '_' + genre + '.geojson';
  const r = await sb().storage.from('ecadastre').upload(path, new Blob([JSON.stringify(gj)], { type: 'application/geo+json' }), { contentType: 'application/geo+json', upsert: false });
  if (r.error) throw new Error('envoi refusé : ' + r.error.message);
  const ins = await sb().from('ecad_couches').insert({ localite_id: E.cur.id, nom, genre, chemin: path, nb_objets: gj.features.length, surface_m2: surf, source }).select().single();
  if (ins.error) { await sb().storage.from('ecadastre').remove([path]); throw new Error('enregistrement refusé : ' + ins.error.message); }
  E.couches.push(ins.data); E.data[ins.data.id] = gj;
}
$('ecFile').addEventListener('change', async () => {
  const files = [...$('ecFile').files]; if (!files.length || !E.cur) return; $('ecFile').disabled = true;
  const bilans = [];
  for (const f of files) {
    try {
      const base = f.name.replace(/\.[^.]+$/, '');
      if (/\.(geo)?json$/i.test(f.name)) {
        up('Lecture de ' + f.name + '…'); const gj = JSON.parse(await f.text()); if (!gj.features) throw new Error('ce fichier n’est pas une collection GeoJSON');
        const genre = /ilot|îlot/i.test(f.name) ? 'ilots' : /parcel|lot/i.test(f.name) ? 'parcelles' : 'autre';
        const surf = gj.features.reduce((s, x) => s + (+(x.properties || {}).SURF_M2 || 0), 0) || null;
        up('Envoi de ' + f.name + '…'); await store(genre, base, gj, f.name, surf); bilans.push(f.name + ' : ' + gj.features.length + ' objets');
      } else {
        up('Lecture de ' + f.name + '…'); const M = await readPlan(f);
        const g = D.guessLayers(M), r = D.guessTextRoles(M);
        up('Reconstruction des parcelles de ' + f.name + '…'); await new Promise(res => setTimeout(res, 20));
        const { out, rep } = G.convert(M, { lim: new Set(g.lots), ilotLim: new Set(g.ilots), numTxt: l => r.lot.includes(l), ilotTxt: l => r.ilot.includes(l), idTxt: r.id.length ? l => r.id.includes(l) : null, sectionLim: r.sectionLim.length ? new Set(r.sectionLim) : null, sectionTxt: l => r.sectionTxt.includes(l), seulementNumerotees: true });
        if (!out.parcelles.length) throw new Error('aucune parcelle fermée et numérotée trouvée (calques des lots : ' + (g.lots.join(', ') || 'aucun') + ', numéros : ' + (r.lot.join(', ') || 'aucun') + ')');
        const crs = E.cur.zone_utm === 29 ? 32629 : 32630, surf = out.parcelles.reduce((s, p) => s + p.a.SURF_M2, 0);
        up('Envoi des parcelles…'); await store('parcelles', base + ' – parcelles', JSON.parse(G.toGeoJSON('poly', out.parcelles, crs)), f.name, surf);
        if (out.ilots.length) { up('Envoi des îlots…'); await store('ilots', base + ' – îlots', JSON.parse(G.toGeoJSON('poly', out.ilots, crs)), f.name, out.ilots.reduce((s, p) => s + p.a.SURF_M2, 0)); }
        const P = rep.parcelles;
        bilans.push(`${f.name} : ${out.parcelles.length} parcelles, ${out.ilots.length} îlots (calques ${g.lots.join(', ')} ; numéros ${r.lot.join(', ')})${P.doublons.length ? ' · ' + P.doublons.length + ' doublon(s)' : ''}${P.orphelins.length ? ' · ' + P.orphelins.length + ' numéro(s) hors contour fermé' : ''}`);
      }
    } catch (e) { console.error(e); bilans.push(f.name + ' : impossible, ' + e.message); }
  }
  up(bilans.join(' — '));
  for (const k of Object.keys(E.layers)) { E.map.removeLayer(E.layers[k]); E.ctl.removeLayer(E.layers[k]); } E.layers = {};
  await loadLayers();
  $('ecFile').disabled = false; $('ecFile').value = '';
});
addEventListener('resize', () => { if (E.map && !$('ecView').classList.contains('hide')) setTimeout(() => E.map.invalidateSize(), 50); });
window.__gpEC = E;
