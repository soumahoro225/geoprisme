// GéoPrisme – Dossier technique : interface (onglet Foncier)
import * as T from './dt-trace.js?v=2';
import * as D from './dt-core.js?v=5';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ACI = { 1: '#d62828', 2: '#b8a400', 3: '#2e9d3a', 4: '#0e9aa7', 5: '#1f4fd1', 6: '#b3279f', 7: '#2b2f36', 8: '#8a8f98', 9: '#b0b4bb', 30: '#e07b00', 250: '#555', 251: '#666', 252: '#777', 253: '#888', 254: '#aaa' };
const col = c => ACI[c] || '#4a5160';

const S = {
  M: null, name: '', org: [0, 0], paths: null,
  roles: { show: new Set(), cal: new Set(), lots: new Set(), ilots: new Set(), lotTxt: new Set(), ilotTxt: new Set() },
  idxLots: null, idxIlots: null,
  view: { s: 1, cx: 0, cy: 0 }, mode: 'lot',
  clicks: [], parcel: null, ilot: null, ilotKeep: [], bornes: [], ilotSrc: null
};

// ------------------------------------------------------------ chargement
const drop = $('dtDrop'), file = $('dtFile');
if (drop) {
  file.addEventListener('change', () => { if (file.files[0]) load(file.files[0]); });
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('has'); }));
  drop.addEventListener('dragleave', () => drop.classList.remove('has'));
  drop.addEventListener('drop', ev => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) load(f); });
}
function status(t, warn) { const el = $('dtStatus'); el.textContent = t; el.style.color = warn ? '#b3261e' : ''; }

let libre = null;
async function readDWG(buf) {
  if (!libre) {
    status('Chargement du lecteur DWG (8 Mo, une seule fois)…');
    const mod = await import('./vendor/libredwg/dist/libredwg-web.js');
    const base = new URL('./vendor/libredwg/wasm', import.meta.url).href;
    libre = { lib: await mod.LibreDwg.create(base), T: mod.Dwg_File_Type };
  }
  status('Lecture du DWG…');
  const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG);
  if (!data) throw new Error('DWG illisible. Enregistrez le plan en DXF depuis AutoCAD puis rechargez-le.');
  const db = libre.lib.convert(data);
  try { libre.lib.dwg_free(data); } catch (e) { /* rien */ }
  return D.fromLibreDwg(db);
}

async function load(f) {
  try {
    status('Lecture de ' + f.name + '…');
    const buf = await f.arrayBuffer();
    const ext = f.name.split('.').pop().toLowerCase();
    const head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 6)));
    const M = (ext === 'dwg' || /^AC10\d\d/.test(head)) ? await readDWG(buf) : D.parseDXF(buf);
    if (!M.polys.length) throw new Error('Aucun trait lisible dans ce fichier.');
    S.M = M; S.name = f.name;
    const ex = D.robustExtents(M); S.org = [Math.round((ex[0] + ex[2]) / 2), Math.round((ex[1] + ex[3]) / 2)];
    const g = D.guessLayers(M);
    const txtLayers = [...new Set(M.texts.map(t => t.l))];
    S.roles.show = new Set(Object.keys(M.layers).filter(l => M.polys.some(p => p.l === l) || M.texts.some(t => t.l === l) || M.circles.some(c => c.l === l)));
    S.roles.lots = new Set(g.lots); S.roles.ilots = new Set(g.ilots);
    const lt = txtLayers.filter(l => !/ILOT|ÎLOT/i.test(l) && /LOT|PARC|NUM/i.test(l));
    S.roles.lotTxt = new Set(lt.length ? lt : txtLayers.filter(l => !/ILOT|ÎLOT|MAT|ALT|COD|TOPO/i.test(l)));
    S.roles.cal = new Set([...g.lots, ...g.ilots, ...Object.keys(M.layers).filter(l => /VOIE|ROUTE|RUE|PISTE/i.test(l) && M.polys.some(p => p.l === l))]);
    S.roles.ilotTxt = new Set(txtLayers.filter(l => /ILOT|ÎLOT/i.test(l)));
    buildPaths(); rebuildIdx(); renderLayers(); clearSel();
    $('dtViewer').classList.remove('hide'); drop.classList.add('has');
    drop.querySelector('strong').textContent = 'Plan chargé : ' + f.name; drop.querySelector('span').textContent = 'Cliquez ici ou glissez un autre fichier pour changer de plan';
    const small = ex[2] - ex[0] < 200 && Math.abs(ex[0]) < 1000;
    status(M.polys.length.toLocaleString('fr-FR') + ' traits, ' + M.texts.length.toLocaleString('fr-FR') + ' textes, ' + Object.keys(M.layers).length + ' calques.' + (small ? ' Attention : les coordonnées semblent être en unités de feuille, pas en mètres réels.' : ''), small);
    resize(); fit();
  } catch (e) { console.error(e); status('Impossible de lire ce fichier : ' + (e.message || e), true); }
}

// ------------------------------------------------------------ calques
function renderLayers() {
  const M = S.M, names = Object.keys(M.layers).sort((a, b) => a.localeCompare(b, 'fr'));
  const cnt = {}; M.polys.forEach(p => cnt[p.l] = (cnt[p.l] || 0) + 1); const tc = {}; M.texts.forEach(t => tc[t.l] = (tc[t.l] || 0) + 1);
  const used = names.filter(n => cnt[n] || tc[n] || M.circles.some(c => c.l === n));
  $('dtLayCount').textContent = used.length;
  const cb = (role, n, dis) => `<input type="checkbox" data-role="${role}" data-l="${esc(n)}"${S.roles[role].has(n) ? ' checked' : ''}${dis ? ' disabled' : ''} aria-label="${role} ${esc(n)}">`;
  $('dtLayers').innerHTML = '<tr><th>Calque</th><th>Traits</th><th>Textes</th><th>Afficher</th><th>Sur le calque</th><th>Lots</th><th>Îlots</th><th>N° lots</th><th>N° îlots</th></tr>' + used.map(n => `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${col(M.layers[n].color)};margin-right:6px"></span>${esc(n)}</td><td>${cnt[n] || ''}</td><td>${tc[n] || ''}</td><td>${cb('show', n)}</td><td>${cb('cal', n, !cnt[n])}</td><td>${cb('lots', n, !cnt[n])}</td><td>${cb('ilots', n, !cnt[n])}</td><td>${cb('lotTxt', n, !tc[n])}</td><td>${cb('ilotTxt', n, !tc[n])}</td></tr>`).join('');
  $('dtLayers').querySelectorAll('input').forEach(i => i.addEventListener('change', () => {
    const set = S.roles[i.dataset.role]; if (i.checked) set.add(i.dataset.l); else set.delete(i.dataset.l);
    if (i.dataset.role === 'show') buildPaths(); else if (i.dataset.role !== 'cal') rebuildIdx();
    draw();
  }));
}
function rebuildIdx() {
  // les limites d'îlots ferment souvent les lots : on les inclut dans la recherche des parcelles
  S.idxLots = D.segIndex(S.M, new Set([...S.roles.lots, ...S.roles.ilots]), S.roles.lots);
  S.idxIlots = S.roles.ilots.size ? D.segIndex(S.M, S.roles.ilots, S.roles.ilots) : null;
}

// ------------------------------------------------------------ dessin
const cv = $('dtCanvas'); const ctx = cv && cv.getContext('2d');
function buildPaths() {
  const M = S.M, [ox, oy] = S.org, by = {};
  for (const p of M.polys) {
    if (!S.roles.show.has(p.l)) continue;
    const P = by[p.l] || (by[p.l] = new Path2D());
    p.pts.forEach((q, i) => i ? P.lineTo(q[0] - ox, q[1] - oy) : P.moveTo(q[0] - ox, q[1] - oy)); if (p.closed) P.closePath();
  }
  for (const c of M.circles) { if (!S.roles.show.has(c.l)) continue; const P = by[c.l] || (by[c.l] = new Path2D()); P.moveTo(c.x - ox + c.r, c.y - oy); P.arc(c.x - ox, c.y - oy, c.r, 0, Math.PI * 2); }
  S.paths = by;
}
let dpr = 1, W = 0, H = 0;
function resize() { if (!cv) return; dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); draw(); }
window.addEventListener('resize', () => { if (S.M && !$('dtViewer').classList.contains('hide')) resize(); });
function fit(poly) {
  const ex = poly ? poly.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]) : D.robustExtents(S.M);
  const w = Math.max(1, ex[2] - ex[0]), h = Math.max(1, ex[3] - ex[1]);
  S.view.s = Math.min(W / w, H / h) * (poly ? 0.35 : 0.95); S.view.cx = (ex[0] + ex[2]) / 2 - S.org[0]; S.view.cy = (ex[1] + ex[3]) / 2 - S.org[1]; draw();
}
const toWorld = (px, py) => [(px - W / 2) / S.view.s + S.view.cx + S.org[0], -(py - H / 2) / S.view.s + S.view.cy + S.org[1]];
let raf = 0; function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
function paint() {
  if (!ctx || !S.M) return;
  const v = S.view; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = '#fbfcfe'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * (W / 2 - v.cx * v.s), dpr * (H / 2 + v.cy * v.s));
  const lw = 1 / v.s;
  const local = P => { const p = new Path2D(); P.forEach((q, i) => i ? p.lineTo(q[0] - S.org[0], q[1] - S.org[1]) : p.moveTo(q[0] - S.org[0], q[1] - S.org[1])); p.closePath(); return p; };
  if (S.ilot) { const p = local(S.ilot); ctx.fillStyle = 'rgba(31,50,102,.07)'; ctx.fill(p); }
  if (S.parcel) { const p = local(S.parcel); ctx.fillStyle = 'rgba(201,42,128,.22)'; ctx.fill(p); }
  for (const [l, P] of Object.entries(S.paths || {})) { ctx.strokeStyle = col(S.M.layers[l] && S.M.layers[l].color); ctx.lineWidth = (S.roles.lots.has(l) || S.roles.ilots.has(l) ? 1.2 : 0.8) * lw; ctx.stroke(P); }
  if (S.ilot) { const p = local(S.ilot); ctx.setLineDash([8 * lw, 5 * lw]); ctx.strokeStyle = '#1f3266'; ctx.lineWidth = 2.5 * lw; ctx.stroke(p); ctx.setLineDash([]); }
  if (S.parcel) { const p = local(S.parcel); ctx.strokeStyle = '#c92a80'; ctx.lineWidth = 3 * lw; ctx.stroke(p); }
  // textes
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const [wx0, wy1] = toWorld(0, 0), [wx1, wy0] = toWorld(W, H);
  let n = 0; ctx.fillStyle = '#34404b'; ctx.textBaseline = 'alphabetic';
  for (const t of S.M.texts) {
    if (!S.roles.show.has(t.l)) continue; const hp = t.h * v.s; if (hp < 6) continue;
    if (t.x < wx0 || t.x > wx1 || t.y < wy0 || t.y > wy1) continue; if (++n > 2500) break;
    const px = (t.x - S.org[0] - v.cx) * v.s + W / 2, py = -(t.y - S.org[1] - v.cy) * v.s + H / 2;
    ctx.save(); ctx.translate(px, py); ctx.rotate(-t.rot); ctx.font = Math.min(64, hp * 1.15).toFixed(1) + 'px Arial, sans-serif'; ctx.fillText(t.s, 0, 0); ctx.restore();
  }
  // bornes
  if (S.bornes.length) {
    ctx.font = '700 12px Inter, Arial, sans-serif'; ctx.textBaseline = 'middle';
    for (const b of S.bornes) { const px = (b.x - S.org[0] - v.cx) * v.s + W / 2, py = -(b.y - S.org[1] - v.cy) * v.s + H / 2; ctx.fillStyle = '#c92a80'; ctx.beginPath(); ctx.arc(px, py, 4, 0, 7); ctx.fill(); ctx.fillStyle = '#16202a'; ctx.fillText(b.nom, px + 7, py - 8); }
  }
}

// ------------------------------------------------------------ interactions
if (cv) {
  const ptrs = new Map(); let downAt = null, moved = false, pinch = null;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); downAt = [e.offsetX, e.offsetY, e.shiftKey]; moved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: S.view.s }; } });
  cv.addEventListener('pointermove', e => {
    if (S.M) { const w = toWorld(e.offsetX, e.offsetY); $('dtXY').textContent = 'X ' + w[0].toFixed(2) + '  Y ' + w[1].toFixed(2); }
    if (!ptrs.has(e.pointerId)) return; const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()]; S.view.s = pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d; moved = true; draw(); return; }
    const dx = e.offsetX - prev[0], dy = e.offsetY - prev[1];
    if (downAt && Math.hypot(e.offsetX - downAt[0], e.offsetY - downAt[1]) > 4) moved = true;
    if (moved) { S.view.cx -= dx / S.view.s; S.view.cy += dy / S.view.s; draw(); }
  });
  const up = e => { const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (was && !moved && downAt && ptrs.size === 0) pick(e.offsetX, e.offsetY, downAt[2] || e.shiftKey); if (!ptrs.size) downAt = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); downAt = null; });
  cv.addEventListener('wheel', e => { if (!S.M) return; e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0015); const before = toWorld(e.offsetX, e.offsetY); S.view.s *= k; const after = toWorld(e.offsetX, e.offsetY); S.view.cx += before[0] - after[0]; S.view.cy += before[1] - after[1]; draw(); }, { passive: false });
  $('dtFit').addEventListener('click', () => fit());
  $('dtClear').addEventListener('click', () => { clearSel(); draw(); });
  document.querySelectorAll('.dt-modes .btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
}
function setMode(m) {
  S.mode = m; document.querySelectorAll('.dt-modes .btn').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'));
  $('dtHint').textContent = m === 'lot' ? 'Clic : choisir la parcelle · Maj + clic : ajouter un lot voisin (fusion, ex. 1401&1403) · molette ou pincement : zoom · glisser : déplacer' : 'Cliquez à l’intérieur de l’îlot (calques cochés « Îlots », ou à défaut « Lots »). Maj + clic : fusionner plusieurs zones.';
}
function clearSel() { S.clicks = []; S.ilotClicks = []; S.parcel = null; S.ilot = null; S.bornes = []; S.ilotKeep = []; $('dtSelInfo').classList.add('hide'); $('dtFormCard').classList.add('hide'); $('dtOutCard').classList.add('hide'); }

function pick(px, py, add) { if (S.M) pickW(toWorld(px, py), add); }
function pickW(w, add) {
  if (!S.M) return;
  if (S.mode === 'ilot') {
    S.ilotClicks = add ? (S.ilotClicks || []).concat([w]) : [w];
    const r = D.findParcel(S.idxIlots || S.idxLots, S.ilotClicks);
    if (r.error) { status(r.error, true); S.ilotClicks.pop(); return; }
    setIlot(r.poly, true); setMode('lot'); status('Îlot choisi : ' + S.ilotBornes.length + ' sommets.'); return;
  }
  S.clicks = add && S.parcel ? S.clicks.concat([w]) : [w];
  const t0 = performance.now();
  const r = D.findParcel(S.idxLots, S.clicks);
  if (r.error) { status(r.error, true); if (add) S.clicks.pop(); return; }
  S.parcel = r.poly; S.ord = 0; S.rev = false;
  // numéros
  const nums = S.clicks.map(c => { const one = S.clicks.length > 1 ? D.findParcel(S.idxLots, [c]) : r; const T = one.poly ? D.textsInside(S.M, one.poly, l => S.roles.lotTxt.has(l)) : []; return D.guessNumber(T); }).filter(Boolean);
  $('dt_lot').value = [...new Set(nums)].join('&');
  // îlot automatique
  const ip = D.interiorPoint(r.poly);
  if (S.idxIlots) { const il = D.findParcel(S.idxIlots, [ip]); if (!il.error) setIlot(il.poly, false); else { S.ilot = null; S.ilotBornes = []; } }
  else { S.ilot = null; S.ilotBornes = []; }
  renderIlot();
  if (S.ilot) {
    const T = D.textsInside(S.M, S.ilot, l => S.roles.ilotTxt.has(l));
    const n = D.guessNumber(T); if (n) $('dt_ilot').value = n;
  }
  makeBornes(); showSel(r, performance.now() - t0);
  $('dtFormCard').classList.remove('hide'); $('dtOutCard').classList.add('hide');
  status('Parcelle trouvée' + (r.count > 1 ? ' (' + r.count + ' lots fusionnés)' : '') + ' : ' + S.bornes.length + ' sommets.');
  draw();
}
function setIlot(poly, manual) {
  S.ilot = poly; const P = D.orderCW(poly);
  S.ilotBornes = P.map(p => ({ x: p[0], y: p[1], keep: true }));
  if (manual) { const T = D.textsInside(S.M, poly, l => S.roles.ilotTxt.has(l)); const n = D.guessNumber(T); if (n) $('dt_ilot').value = n; }
  renderIlot(); draw();
}
function makeBornes() {
  let P = D.orderCW(S.parcel); if (S.rev) { P = P.slice(0, 1).concat(P.slice(1).reverse()); }
  const k = ((S.ord % P.length) + P.length) % P.length; P = P.slice(k).concat(P.slice(0, k));
  const old = new Map(S.bornes.map(b => [D.f3(b.x) + ',' + D.f3(b.y), b]));
  S.bornes = P.map((p, i) => { const o = old.get(D.f3(p[0]) + ',' + D.f3(p[1])); return { nom: 'B' + (i + 1), x: p[0], y: p[1], mat: o ? o.mat : matNear(p), obs: o ? o.obs : '' }; });
  renderBornes();
}
// Matricule d'un point levé (bloc avec attribut MAT, ou texte de matricule) à moins de 5 cm de la borne
function matNear(p) {
  let best = null, bd = 0.05;
  for (const q of S.M.points || []) { const d = Math.hypot(q.x - p[0], q.y - p[1]); if (d < bd) { const v = q.a.MAT || q.a.MATRICULE || q.a.NUM || q.a.POINT || q.a.PT || q.a.NOM; if (v) { bd = d; best = v; } } }
  return best ? String(best).replace(/^\s*(pt|p|point)\.?\s*/i, '').trim() : '';
}
function showSel(r, ms) {
  const C = D.compute(S.bornes.map(b => [b.x, b.y]));
  $('dtSelInfo').innerHTML = `<span class="dt-chip">Lot ${esc($('dt_lot').value || '?')}</span><span class="dt-chip">Îlot ${esc($('dt_ilot').value || '?')}</span><span class="dt-chip">${S.bornes.length} bornes</span><span class="dt-chip">${D.f3(C.surface)} m²</span><span class="dt-chip">${D.pad2(C.ha)} ha ${D.pad2(C.a)} a ${D.pad2(C.ca)} ca</span>`;
  $('dtSelInfo').classList.remove('hide');
}
$('dtRot') && $('dtRot').addEventListener('click', () => { S.ord++; makeBornes(); draw(); });
$('dtRev') && $('dtRev').addEventListener('click', () => { S.rev = !S.rev; S.ord = 0; makeBornes(); draw(); });

function renderBornes() {
  const B = S.bornes, C = D.compute(B.map(b => [b.x, b.y]));
  $('dtBornes').innerHTML = '<tr><th>Borne</th><th>Matricule (point)</th><th>X</th><th>Y</th><th>Angle (gr)</th><th>Distance (m)</th><th>Gisement (gr)</th><th>Observation</th></tr>' + B.map((b, i) => `<tr><td><input type="text" data-i="${i}" data-f="nom" value="${esc(b.nom)}" style="width:70px"></td><td><input type="text" data-i="${i}" data-f="mat" value="${esc(b.mat)}" style="width:110px"></td><td class="num">${D.f3(b.x)}</td><td class="num">${D.f3(b.y)}</td><td class="num">${D.f3(C.ang[i])}</td><td class="num">${D.f3(C.dist[i])} <span class="muted">→ ${esc(B[(i + 1) % B.length].nom)}</span></td><td class="num">${D.f3(C.gis[i])}</td><td><input type="text" data-i="${i}" data-f="obs" value="${esc(b.obs)}"></td></tr>`).join('');
  $('dtBornes').querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { S.bornes[+inp.dataset.i][inp.dataset.f] = inp.value; if (inp.dataset.f === 'nom') draw(); }));
  const okA = Math.abs(C.angClosure) < 0.002;
  $('dtCalc').innerHTML = `<div class="kpi"><strong>${D.f3(C.surface)}</strong><span>Surface (m²)</span></div><div class="kpi"><strong>${D.pad2(C.ha)} ha ${D.pad2(C.a)} a ${D.pad2(C.ca)} ca</strong><span>Contenance</span></div><div class="kpi"><strong>${D.f3(C.perim)}</strong><span>Périmètre (m)</span></div><div class="kpi"><strong>${okA ? '✓' : D.f3(C.angClosure)}</strong><span>Somme des angles = (n−2)×200 gr</span></div>`;
  if (S.parcel) showSel();
}
function renderIlot() {
  let k = 0;
  $('dtIlotTab').innerHTML = (S.ilotBornes || []).length ? '<tr><th>Garder</th><th>Borne</th><th>X</th><th>Y</th></tr>' + S.ilotBornes.map((b, i) => `<tr><td><input type="checkbox" data-i="${i}"${b.keep ? ' checked' : ''} aria-label="Garder le sommet"></td><td>${b.keep ? 'B' + (++k) : '<span class="muted">—</span>'}</td><td class="num">${D.f3(b.x)}</td><td class="num">${D.f3(b.y)}</td></tr>`).join('') : '<tr><td class="muted">Aucun îlot détecté. Cochez le calque des îlots dans « Calques du plan », ou cliquez « Choisir l’îlot » puis cliquez dans l’îlot.</td></tr>';
  $('dtIlotTab').querySelectorAll('input').forEach(c => c.addEventListener('change', () => { S.ilotBornes[+c.dataset.i].keep = c.checked; renderIlot(); }));
}

// ------------------------------------------------------------ champs mémorisés
const KEEP = 'gp_dt_cabinet_v1';
try { const o = JSON.parse(localStorage.getItem(KEEP) || '{}'); document.querySelectorAll('#dtForm [data-keep]').forEach(i => { if (o[i.id] != null) i.value = o[i.id]; }); } catch (e) { /* stockage indisponible */ }
document.querySelectorAll('#dtForm [data-keep]').forEach(i => i.addEventListener('change', () => { try { const o = {}; document.querySelectorAll('#dtForm [data-keep]').forEach(j => o[j.id] = j.value); localStorage.setItem(KEEP, JSON.stringify(o)); } catch (e) { /* rien */ } }));

// ------------------------------------------------------------ génération
const v = id => ($('dt_' + id).value || '').trim();
function collect() {
  const d = {
    centre: v('centre'), lotissement: v('lotissement'), ilot: v('ilot'), lot: v('lot'), parcelle: v('parcelle'), nature: v('nature') || 'MORCELLEMENT',
    tf: v('tf'), tfNo: v('tfNo'), fusion: v('fusion'), requisition: v('requisition'), section: v('section'), noPlan: v('noPlan'), livre: v('livre'), cedant: v('cedant'), bureau: v('bureau'), systeme: v('systeme') || 'WGS84',
    demandeurs: $('dt_demandeurs').value.split(/\n/).map(x => x.trim()).filter(Boolean),
    dateBornage: v('dateBornage'), dateConsult: v('dateConsult'), noDossier: v('noDossier'),
    docs: { cadSection: v('cadSection'), cadDossier: v('cadDossier'), topoProjet: v('topoProjet'), topoDossier: v('topoDossier'), bnetd: v('bnetd'), cabinet: v('cabinet'), cabinetDoc: v('cabinetDoc'), autres: v('autres') },
    cabinet: v('cabinet'), cabinetAdr: v('cabinetAdr'), lieu: v('lieu'), geometre: v('geometre'), titre: v('titre'), oge: v('oge'),
    bornes: S.bornes.map(b => ({ nom: b.nom.trim() || '?', x: b.x, y: b.y, mat: (b.mat || '').trim(), obs: (b.obs || '').trim() }))
  };
  let k = 0; d.ilotBornes = (S.ilotBornes || []).filter(b => b.keep).map(b => ({ nom: 'B' + (++k), x: b.x, y: b.y }));
  d.calc = D.compute(d.bornes.map(b => [b.x, b.y]));
  return d;
}
const urls = [];
function dl(name, content, type) { const u = URL.createObjectURL(new Blob([content], { type })); urls.push(u); return `<a class="btn small sec" href="${u}" download="${esc(name)}">${esc(name)}</a>`; }
$('dtForm') && $('dtForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!S.bornes.length) { $('dtFormMsg').textContent = 'Choisissez d’abord une parcelle sur le plan.'; return; }
  const d = collect(), miss = [];
  if (!d.lot) miss.push('lot'); if (!d.centre) miss.push('centre'); if (!d.demandeurs.length) miss.push('demandeur'); if (!d.dateBornage) miss.push('date du bornage');
  if (d.bornes.some(b => !b.mat)) miss.push('matricules des bornes');
  $('dtFormMsg').textContent = miss.length ? 'Généré avec des champs vides : ' + miss.join(', ') + '.' : '';
  // traçabilité : enregistrement au registre, numéro et QR code (obligatoire)
  let trace;
  try { trace = await T.enregistrer(d); } catch (err) { $('dtFormMsg').textContent = 'Dossier non généré : enregistrement au registre impossible (' + err.message + '). Vérifiez la connexion puis recommencez.'; return; }
  const qr = await T.matrice(trace.url), img = await T.png(qr), pied = T.piedRTF(img, trace);
  const fn = (p, q) => D.baseName(d.lot) + '_' + p + '_1.' + q;
  const files = [
    [fn('DOSSIER', 'RTF'), T.avecPied(D.rtfDossier(d), pied), 'application/rtf'],
    [fn('RAPPORT', 'RTF'), T.avecPied(D.rtfRapport(d), pied), 'application/rtf'],
    [fn('TABLEAU', 'RTF'), T.avecPied(D.rtfTableau(d), pied), 'application/rtf'],
    [fn('RETOUR', 'RTF'), T.avecPied(D.rtfRetour(d), pied), 'application/rtf']
  ];
  const ech = +$('dt_ech').value || 0, echSit = +$('dt_echSit').value || 5000;
  const cal = D.buildCalque(d, S.M, {
    echelle: ech, echelleSit: echSit,
    layersPlan: S.roles.cal, layersSit: new Set([...S.roles.lots].filter(l => S.roles.cal.has(l))), layersIlot: new Set([...S.roles.ilots].filter(l => S.roles.cal.has(l))),
    lotTextFilter: l => S.roles.lotTxt.has(l), ilotTextFilter: l => S.roles.ilotTxt.has(l)
  });
  T.qrCalque(cal, qr, trace);
  files.push([fn('CALQUE', 'dxf'), D.toDXF(cal), 'application/dxf']);
  urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  let html = '';
  try {
    if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('./vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    const z = new window.JSZip(); files.forEach(f => z.file(f[0], f[1]));
    const blob = await z.generateAsync({ type: 'blob' }); const u = URL.createObjectURL(blob); urls.push(u);
    html += `<a class="btn small" href="${u}" download="${esc(D.baseName(d.lot))}_dossier_technique.zip">Tout télécharger (.zip)</a>`;
  } catch (err) { /* ZIP indisponible : fichiers un par un */ }
  html += files.map(f => dl(...f)).join('');
  $('dtDownloads').innerHTML = html;
  $('dtOutSub').textContent = `Lot ${d.lot} · îlot ${d.ilot} · ${d.bornes.length} bornes · ${D.f3(d.calc.surface)} m² (${D.pad2(d.calc.ha)} ha ${D.pad2(d.calc.a)} a ${D.pad2(d.calc.ca)} ca) · calque au 1/${cal.echelle}`;
  $('dtPreview').innerHTML = D.toSVG(cal);
  $('dtTrace').innerHTML = '<img src="' + img.dataUrl + '" alt="QR code de vérification" width="96" height="96" style="border:1px solid var(--line);border-radius:8px">' +
    '<div><div style="font-size:17px;font-weight:800;color:var(--navy)">' + esc(trace.numero) + '</div><div>Code de vérification : <code>' + esc(trace.code) + '</code></div>' +
    '<div class="muted" style="font-size:13px">' + (trace.nouveau ? 'Enregistré au registre.' : 'Dossier identique déjà enregistré : même numéro et même QR code.') + ' <a href="' + esc(trace.url) + '" target="_blank" rel="noopener">Tester la vérification ↗</a></div></div>';
  T.chargerRegistre();
  $('dtOutCard').classList.remove('hide'); $('dtOutCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// Onglet affiché après le chargement : recalcule la taille du canevas
addEventListener('hashchange', () => { if (location.hash === '#foncier' && S.M) setTimeout(resize, 30); });
// Accès de diagnostic (console)

// ------------------------------------------------------------ recherche d'un lot par son numéro (saisie)
const normNum = s => String(s || '').replace(/^\s*(lot|ilot|îlot|n°|no)\s*[:.]?\s*/i, '').replace(/\s+/g, '').replace(/^0+(?=\d)/, '').toUpperCase();
const centreTxt = t => [t.x + Math.cos(t.rot) * t.h * 0.3 * t.s.length, t.y + Math.sin(t.rot) * t.h * 0.3 * t.s.length + t.h * 0.4];
function ilotDe(pt) {
  if (!S.idxIlots) return '';
  const il = D.findParcel(S.idxIlots, [pt]); if (il.error || !il.poly) return '';
  return normNum(D.guessNumber(D.textsInside(S.M, il.poly, l => S.roles.ilotTxt.has(l))));
}
function trouverLot(num, ilot) {
  const n = normNum(num), i = normNum(ilot);
  let c = S.M.texts.filter(t => S.roles.lotTxt.has(t.l) && normNum(t.s) === n);
  if (!c.length) c = S.M.texts.filter(t => !S.roles.ilotTxt.has(t.l) && normNum(t.s) === n);
  const pts = c.map(centreTxt).filter(p => !D.findParcel(S.idxLots, [p]).error);
  if (!pts.length) return { pts: [], total: 0 };
  // doublons du même lot (plusieurs étiquettes dans la même parcelle)
  const uniques = []; for (const p of pts) { const poly = D.findParcel(S.idxLots, [p]).poly; if (!uniques.some(u => D.pointIn(poly, u[0], u[1]))) uniques.push(p); }
  const filtres = i ? uniques.filter(p => ilotDe(p) === i) : uniques;
  return { pts: filtres.length ? filtres : (i ? [] : uniques), total: uniques.length, ilotIgnore: false };
}
function rechercher() {
  if (!S.M) { status('Chargez d’abord le plan du lotissement.', true); return; }
  const saisie = ($('dtFindLot').value || '').trim(), ilot = ($('dtFindIlot') && $('dtFindIlot').value || '').trim();
  if (!saisie) { $('dtFindLot').focus(); return; }
  const nums = saisie.split(/\s*[&+,;]\s*/).filter(Boolean);
  setMode('lot');
  let premier = true, total = 0;
  for (const n of nums) {
    const r = trouverLot(n, ilot);
    if (!r.pts.length) { status(r.total ? 'Lot ' + n + ' introuvable dans l’îlot ' + ilot + ' (il existe dans un autre îlot : videz le champ îlot pour le voir).' : 'Lot ' + n + ' introuvable sur ce plan. Vérifiez le numéro ou les calques « N° lots » ci-dessous.', true); return; }
    total = Math.max(total, r.pts.length);
    pickW(r.pts[0], !premier); premier = false;
  }
  if (S.parcel) fit(S.parcel);
  if (ilot && !$('dt_ilot').value) $('dt_ilot').value = ilot;
  if (total > 1) status(($('dtStatus').textContent || '') + ' Attention : ' + total + ' lots portent ce numéro sur le plan, précisez l’îlot.', true);
}
if ($('dtFind')) $('dtFind').addEventListener('submit', ev => { ev.preventDefault(); rechercher(); });

window.__gpDT = { S, toScreen: (x, y) => [(x - S.org[0] - S.view.cx) * S.view.s + W / 2, -(y - S.org[1] - S.view.cy) * S.view.s + H / 2] };

// Accès pour l'envoi d'un lot depuis OGECI Géofoncier (foncier-ogeci.js)
window.gpFoncier = window.gpFoncier || {};
window.gpFoncier.dt = { charger: f => load(f), choisir: w => { setMode('lot'); pickW(w, false); if (S.parcel) fit(S.parcel); return !!S.parcel; } };
