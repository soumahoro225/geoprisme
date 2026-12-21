// GéoPrisme – Certificat de localisation : interface (Foncier)
import * as D from '../dt/dt-core.js?v=5';
import * as C from './cl-core.js?v=2';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f3 = v => (Math.round(v * 1000) / 1000).toFixed(3), f2 = v => (Math.round(v * 100) / 100).toFixed(2);
const S = { M: null, idx: null, lotTxt: null, clicks: [], P: null, leves: [], match: [], obs: [], photos: [], view: { s: 1, cx: 0, cy: 0 }, org: [0, 0], paths: null, lim: {} };
const status = (t, w) => { const e = $('clStatus'); e.textContent = t; e.style.color = w ? '#b3261e' : ''; };
if (!$('clDrop')) throw new Error('panneau absent');

// ------------------------------------------------------------ plan
let libre = null;
async function readPlan(f) {
  const buf = await f.arrayBuffer(), head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 6)));
  if (/\.dwg$/i.test(f.name) || /^AC10\d\d/.test(head)) {
    if (!libre) { status('Chargement du lecteur DWG…'); const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js'); libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type }; }
    const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG); if (!data) throw new Error('DWG illisible, enregistrez-le en DXF');
    const db = libre.lib.convert(data); try { libre.lib.dwg_free(data); } catch (e) { /* rien */ } return D.fromLibreDwg(db);
  }
  return D.parseDXF(buf);
}
function wireDrop(drop, input, fn) {
  input.addEventListener('change', () => { if (input.files[0]) fn(input.files); });
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('has'); }));
  drop.addEventListener('drop', ev => { ev.preventDefault(); if (ev.dataTransfer.files[0]) fn(ev.dataTransfer.files); });
}
wireDrop($('clDrop'), $('clFile'), files => chargerPlan(files));
async function chargerPlan(files) {
  const f = files[0];
  try {
    status('Lecture de ' + f.name + '…'); const M = await readPlan(f); if (!M.polys.length) throw new Error('aucun trait');
    S.M = M; const g = D.guessLayers(M); S.lim = new Set([...g.lots, ...g.ilots]);
    S.idx = D.segIndex(M, S.lim, new Set(g.lots));
    const txt = [...new Set(M.texts.map(t => t.l))], lt = txt.filter(l => !/ILOT|ÎLOT/i.test(l) && /LOT|PARC|NUM/i.test(l));
    S.lotTxt = new Set(lt.length ? lt : txt.filter(l => !/ILOT|ÎLOT|MAT|ALT|COD|TOPO/i.test(l))); S.ilotTxt = new Set(txt.filter(l => /ILOT|ÎLOT/i.test(l)));
    S.idxI = g.ilots.length ? D.segIndex(M, new Set(g.ilots), new Set(g.ilots)) : null;
    const ex = D.robustExtents(M); S.org = [Math.round((ex[0] + ex[2]) / 2), Math.round((ex[1] + ex[3]) / 2)];
    buildPaths(); $('clViewer').classList.remove('hide'); $('clDrop').classList.add('has');
    $('clDrop').querySelector('strong').textContent = 'Plan chargé : ' + f.name; $('clDrop').querySelector('span').textContent = 'Cliquez ici ou glissez un autre fichier pour changer de plan';
    status(M.polys.length.toLocaleString('fr-FR') + ' traits, ' + M.texts.length.toLocaleString('fr-FR') + ' textes. Calques des lots : ' + g.lots.join(', ') + '.');
    S.clicks = []; S.P = null; resize(); fit();
  } catch (e) { console.error(e); status('Impossible de lire ce plan : ' + e.message, true); }
}

// ------------------------------------------------------------ visionneuse
const cv = $('clCanvas'), ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1;
function buildPaths() { const o = S.org, p = new Path2D(), q = new Path2D(); for (const pl of S.M.polys) { const tgt = S.lim.has(pl.l) ? p : q; pl.pts.forEach((v, i) => i ? tgt.lineTo(v[0] - o[0], v[1] - o[1]) : tgt.moveTo(v[0] - o[0], v[1] - o[1])); if (pl.closed) tgt.closePath(); } S.paths = [p, q]; }
function resize() { dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); paint(); }
function fit(poly) { const b = poly ? poly.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]) : D.robustExtents(S.M); S.view = { s: Math.min(W / (b[2] - b[0] || 1), H / (b[3] - b[1] || 1)) * (poly ? 0.3 : 0.95), cx: (b[0] + b[2]) / 2 - S.org[0], cy: (b[1] + b[3]) / 2 - S.org[1] }; paint(); }
const toW = (px, py) => [(px - W / 2) / S.view.s + S.view.cx + S.org[0], -(py - H / 2) / S.view.s + S.view.cy + S.org[1]];
const toS = (x, y) => [(x - S.org[0] - S.view.cx) * S.view.s + W / 2, -(y - S.org[1] - S.view.cy) * S.view.s + H / 2];
let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
function paint() {
  if (!S.M || !W) return; const v = S.view, o = S.org;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#fbfcfe'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * (W / 2 - v.cx * v.s), dpr * (H / 2 + v.cy * v.s));
  if (S.P) { const p = new Path2D(); S.P.forEach((q, i) => i ? p.lineTo(q[0] - o[0], q[1] - o[1]) : p.moveTo(q[0] - o[0], q[1] - o[1])); p.closePath(); ctx.fillStyle = 'rgba(201,42,128,.22)'; ctx.fill(p); ctx.strokeStyle = '#c92a80'; ctx.lineWidth = 3 / v.s; ctx.stroke(p); }
  ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = 1 / v.s; ctx.stroke(S.paths[0]); ctx.strokeStyle = '#b0b4bb'; ctx.lineWidth = 0.7 / v.s; ctx.stroke(S.paths[1]);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#34404b'; let n = 0;
  for (const t of S.M.texts) { const hp = t.h * v.s; if (hp < 7 || !S.lotTxt.has(t.l) && !S.ilotTxt.has(t.l)) continue; const [x, y] = toS(t.x, t.y); if (x < 0 || y < 0 || x > W || y > H || ++n > 1500) continue; ctx.font = Math.min(40, hp * 1.1).toFixed(0) + 'px Arial'; ctx.fillText(t.s, x, y); }
  for (const l of S.leves) { const [x, y] = toS(l.x, l.y); if (x < 0 || y < 0 || x > W || y > H) continue; ctx.fillStyle = '#1f4fd1'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill(); }
}
{
  let down = null, moved = false;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); down = [e.offsetX, e.offsetY, e.shiftKey]; moved = false; });
  cv.addEventListener('pointermove', e => { if (!down) return; const dx = e.offsetX - down[0], dy = e.offsetY - down[1]; if (Math.hypot(dx, dy) > 4) moved = true; if (moved) { S.view.cx -= dx / S.view.s; S.view.cy += dy / S.view.s; down[0] = e.offsetX; down[1] = e.offsetY; draw(); } });
  cv.addEventListener('pointerup', e => { if (down && !moved && S.M) pick(e.offsetX, e.offsetY, down[2] || e.shiftKey); down = null; });
  cv.addEventListener('wheel', e => { if (!S.M) return; e.preventDefault(); const b = toW(e.offsetX, e.offsetY); S.view.s *= Math.exp(-e.deltaY * 0.0015); const a = toW(e.offsetX, e.offsetY); S.view.cx += b[0] - a[0]; S.view.cy += b[1] - a[1]; draw(); }, { passive: false });
  addEventListener('resize', () => { if (S.M) resize(); });
  document.querySelectorAll('[data-sub=cl]').forEach(b => b.addEventListener('click', () => setTimeout(() => { if (S.M) resize(); }, 30)));
}
function pick(px, py, add) { pickW(toW(px, py), add); }
function pickW(w, add) {
  S.clicks = add && S.P ? S.clicks.concat([w]) : [w];
  const r = D.findParcel(S.idx, S.clicks); if (r.error) { status(r.error, true); if (add) S.clicks.pop(); return; }
  S.P = D.orderCW(r.poly);
  const nums = S.clicks.map(c => { const o = S.clicks.length > 1 ? D.findParcel(S.idx, [c]) : r; return o.poly ? D.guessNumber(D.textsInside(S.M, o.poly, l => S.lotTxt.has(l))) : ''; }).filter(Boolean);
  $('cl_lot').value = [...new Set(nums)].join('&');
  if (S.idxI) { const il = D.findParcel(S.idxI, [D.interiorPoint(S.P)]); if (il.poly) { const n = D.guessNumber(D.textsInside(S.M, il.poly, l => S.ilotTxt.has(l))); if (n) $('cl_ilot').value = n; } }
  const Cc = D.compute(S.P); if (!$('cl_surfTitre').value) $('cl_surfTitre').dataset.auto = '1';
  if ($('cl_surfTitre').dataset.auto) $('cl_surfTitre').value = Math.round(Cc.surface);
  status('Recherche des limites…'); draw();
  setTimeout(() => {
    const L = C.limites(S.M, S.idx, S.P, l => S.lotTxt.has(l));
    $('cl_limN').value = L.Nord || ''; $('cl_limS').value = L.Sud || ''; $('cl_limE').value = L.Est || ''; $('cl_limO').value = L.Ouest || '';
    status('Parcelle : lot ' + ($('cl_lot').value || '?') + ', îlot ' + ($('cl_ilot').value || '?') + ', ' + S.P.length + ' bornes, ' + f3(Cc.surface) + ' m².');
  }, 20);
  $('clSel').textContent = ''; $('clLeveCard').classList.remove('hide'); $('clFormCard').classList.remove('hide'); $('clOut').classList.add('hide');
  rematch();
}

// ------------------------------------------------------------ levé terrain
wireDrop($('clCsv').closest('label'), $('clCsv'), async files => {
  const txt = await files[0].text(); const lines = txt.replace(/^\ufeff/, '').split(/\r?\n/).filter(l => l.trim());
  const sep = (lines[0].match(/;/g) || []).length >= 2 ? ';' : (lines[0].match(/\t/g) || []).length >= 2 ? '\t' : ',';
  const pts = []; for (const l of lines) { const c = l.split(sep).map(s => s.trim().replace(/^"|"$/g, '')); const x = parseFloat((c[1] || '').replace(',', '.')), y = parseFloat((c[2] || '').replace(',', '.')); if (isFinite(x) && isFinite(y) && x > 1000) pts.push({ mat: c[0], x, y, code: c[4] || '' }); }
  S.leves = pts; $('clCsvLbl').textContent = files[0].name + ' · ' + pts.length + ' points'; rematch(); draw();
});
$('clTol').addEventListener('change', rematch);
function rematch() {
  if (!S.P) return; const n = S.P.length;
  S.match = S.leves.length ? C.apparier(S.P, S.leves, +$('clTol').value || 2) : S.P.map(() => null);
  S.obs = S.P.map((p, i) => { const a = S.match[i], b = S.match[(i + 1) % n]; return a && b ? Math.hypot(b.pt.x - a.pt.x, b.pt.y - a.pt.y) : null; });
  renderBornes();
  if (S.match.every(Boolean)) { const S2 = Math.abs(D.polyArea(S.match.map(m => [m.pt.x, m.pt.y]))); $('cl_surfLeve').value = Math.round(S2); }
  else if (!$('cl_surfLeve').value || $('cl_surfLeve').dataset.auto) { $('cl_surfLeve').value = Math.round(D.compute(S.P).surface); $('cl_surfLeve').dataset.auto = '1'; }
}
function renderBornes() {
  const n = S.P.length, Cc = D.compute(S.P);
  $('clBornes').innerHTML = '<tr><th>Côté</th><th>Distance réelle (plan)</th><th>Distance observée</th><th>Écart</th><th>Borne</th><th>Point levé associé</th><th>Écart de position</th></tr>' + S.P.map((p, i) => {
    const o = S.obs[i], m = S.match[i], e = o != null ? o - Cc.dist[i] : null;
    return `<tr><td>B${i + 1} – B${(i + 1) % n + 1}</td><td class="num">${f3(Cc.dist[i])}</td><td><input type="text" data-i="${i}" value="${o != null ? f2(o) : ''}" style="width:90px" aria-label="Distance observée B${i + 1}-B${(i + 1) % n + 1}"></td><td class="num" style="color:${e != null && Math.abs(e) > 0.1 ? '#b3261e' : ''}">${e != null ? (e >= 0 ? '+' : '') + f2(e) : ''}</td><td>B${i + 1}</td><td>${m ? esc(m.pt.mat) : '<span class="muted">—</span>'}</td><td class="num">${m ? f2(m.ecart) + ' m' : ''}</td></tr>`;
  }).join('');
  $('clBornes').querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => { const v = parseFloat(inp.value.replace(',', '.')); S.obs[+inp.dataset.i] = isFinite(v) ? v : null; }));
}

// ------------------------------------------------------------ photos
$('clPhotos').addEventListener('change', async () => {
  for (const f of $('clPhotos').files) { try { S.photos.push(await shrink(f)); } catch (e) { /* image illisible */ } }
  $('clPhotos').value = ''; thumbs();
});
function thumbs() {
  $('clThumbs').innerHTML = S.photos.map((p, i) => `<div style="position:relative;flex:0 0 auto"><img src="${p.url}" alt="Photo ${i + 1}" style="height:90px;border-radius:8px;border:1px solid var(--line)"><button type="button" data-i="${i}" aria-label="Retirer la photo ${i + 1}" style="position:absolute;top:2px;right:2px;border:0;border-radius:50%;width:24px;height:24px;background:#b3261e;color:#fff;cursor:pointer">×</button></div>`).join('');
  $('clThumbs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { S.photos.splice(+b.dataset.i, 1); thumbs(); }));
}
async function shrink(f) {
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)); return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'jpeg', w: c.width, h: c.height, url: URL.createObjectURL(blob) };
}

// ------------------------------------------------------------ plan de localisation (image)
async function planImage(d) {
  const Wc = 1800, Hc = 1300, c = document.createElement('canvas'); c.width = Wc; c.height = Hc; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, Wc, Hc);
  const P = S.P; let b = P.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const m = Math.max(b[2] - b[0], b[3] - b[1]) * 0.9 + 10; b = [b[0] - m, b[1] - m, b[2] + m, b[3] + m];
  const area = [60, 150, Wc - 60, Hc - 150], k = Math.min((area[2] - area[0]) / (b[2] - b[0]), (area[3] - area[1]) / (b[3] - b[1]));
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, T = (x, y) => [(area[0] + area[2]) / 2 + (x - cx) * k, (area[1] + area[3]) / 2 - (y - cy) * k];
  g.save(); g.beginPath(); g.rect(area[0], area[1], area[2] - area[0], area[3] - area[1]); g.clip();
  g.strokeStyle = '#9aa0aa'; g.lineWidth = 1.5;
  for (const s of S.idx.query(b[0], b[1], b[2], b[3])) { const p = T(s[0], s[1]), q = T(s[2], s[3]); g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); }
  g.fillStyle = '#5b6670'; g.font = '22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const t of S.M.texts) { if (!S.lotTxt.has(t.l) || t.x < b[0] || t.x > b[2] || t.y < b[1] || t.y > b[3]) continue; const p = T(t.x, t.y); g.fillText(/^\d/.test(t.s) ? 'Lot ' + t.s : t.s, p[0], p[1]); }
  const path = pts => { g.beginPath(); pts.forEach((q, i) => { const p = T(q[0], q[1]); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.closePath(); };
  path(P); g.fillStyle = 'rgba(201,42,128,.15)'; g.fill(); g.strokeStyle = '#c92a80'; g.lineWidth = 5; g.stroke();
  const n = P.length, Cc = D.compute(P);
  const SP = P.map(q => T(q[0], q[1]));
  P.forEach((q, i) => {
    const p = SP[i], p2 = SP[(i + 1) % n]; g.fillStyle = '#c92a80'; g.beginPath(); g.arc(p[0], p[1], 8, 0, 7); g.fill();
    const mx = (p[0] + p2[0]) / 2, my = (p[1] + p2[1]) / 2, L = Math.hypot(p2[0] - p[0], p2[1] - p[1]) || 1; let nx = (p2[1] - p[1]) / L, ny = -(p2[0] - p[0]) / L;
    if (D.pointIn(SP, mx + nx * 5, my + ny * 5)) { nx = -nx; ny = -ny; }
    let ang = Math.atan2(p2[1] - p[1], p2[0] - p[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    g.save(); g.translate(mx + nx * 22, my + ny * 22); g.rotate(ang); g.fillStyle = '#1f3266'; g.font = 'bold 24px Arial'; g.fillText(f3(Cc.dist[i]) + ' m', 0, 0); g.restore();
  });
  const ctr = P.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]);
  P.forEach((q, i) => { const p = T(q[0], q[1]), c0 = T(ctr[0], ctr[1]); const dx = p[0] - c0[0], dy = p[1] - c0[1], l = Math.hypot(dx, dy) || 1; g.fillStyle = '#c92a80'; g.font = 'bold 28px Arial'; g.fillText('B' + (i + 1), p[0] + dx / l * 36, p[1] + dy / l * 36); });
  if (S.match.some(Boolean)) {
    const M2 = S.match.map(x => x ? [x.pt.x, x.pt.y] : null);
    if (M2.every(Boolean)) { path(M2); g.setLineDash([14, 10]); g.strokeStyle = '#1f4fd1'; g.lineWidth = 3; g.stroke(); g.setLineDash([]); }
    M2.forEach(q => { if (!q) return; const p = T(q[0], q[1]); g.fillStyle = '#1f4fd1'; g.beginPath(); g.arc(p[0], p[1], 6, 0, 7); g.fill(); });
  }
  g.restore();
  g.strokeStyle = '#16202a'; g.lineWidth = 2; g.strokeRect(area[0], area[1], area[2] - area[0], area[3] - area[1]);
  g.fillStyle = '#1f3266'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('PLAN DE LOCALISATION – LOT ' + d.lot + ' ÎLOT ' + d.ilot, Wc / 2, 60);
  g.font = '26px Arial'; g.fillStyle = '#34404b'; g.fillText((d.tf ? 'Titre foncier n° ' + d.tf + ' · ' : '') + d.lieu + ' · WGS 84 / UTM 30N', Wc / 2, 108);
  // nord et échelle
  const nx = area[2] - 70, ny = area[1] + 90; g.fillStyle = '#16202a'; g.beginPath(); g.moveTo(nx, ny - 55); g.lineTo(nx + 20, ny + 5); g.lineTo(nx, ny - 8); g.lineTo(nx - 20, ny + 5); g.closePath(); g.fill(); g.font = 'bold 30px Arial'; g.fillText('N', nx, ny + 40);
  const sm = [1, 2, 5, 10, 20, 50, 100].find(v => v * k > 160) || 100; g.fillRect(area[0] + 30, area[3] - 40, sm * k, 10); g.font = '24px Arial'; g.textAlign = 'left'; g.fillText(sm + ' m', area[0] + 30, area[3] - 55);
  // légende
  g.font = '24px Arial'; let lx = area[0]; const ly = Hc - 80;
  const leg = [['#c92a80', 'Limites du lot (plan)', 0], ['#1f4fd1', 'Bornes relevées sur le terrain', 1], ['#9aa0aa', 'Parcellaire voisin', 0]];
  for (const [col, t, dash] of leg) { g.strokeStyle = col; g.lineWidth = 5; if (dash) g.setLineDash([14, 10]); g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + 60, ly); g.stroke(); g.setLineDash([]); g.fillStyle = '#16202a'; g.fillText(t, lx + 75, ly + 8); lx += 120 + g.measureText(t).width; }
  g.fillStyle = '#5b6670'; g.font = '20px Arial'; g.fillText('Distances : valeurs du plan. Établi par ' + (d.piedCabinet || 'GéoPrisme Ingénierie') + ' le ' + C.dateLongue(d.dateCertificat, false) + '.', area[0], Hc - 30);
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'png', w: Wc, h: Hc, url: URL.createObjectURL(blob) };
}

// ------------------------------------------------------------ champs mémorisés et génération
const KEEP = 'gp_cl_cabinet_v1';
try { const o = JSON.parse(localStorage.getItem(KEEP) || '{}'); document.querySelectorAll('#clForm [data-keep]').forEach(i => { if (o[i.id] != null) i.value = o[i.id]; }); } catch (e) { /* rien */ }
document.querySelectorAll('#clForm [data-keep]').forEach(i => i.addEventListener('change', () => { try { const o = {}; document.querySelectorAll('#clForm [data-keep]').forEach(j => o[j.id] = j.value); localStorage.setItem(KEEP, JSON.stringify(o)); } catch (e) { /* rien */ } }));
['cl_surfTitre', 'cl_surfLeve'].forEach(id => $(id).addEventListener('input', () => delete $(id).dataset.auto));
const today = new Date().toISOString().slice(0, 10); if (!$('cl_dateCertificat').value) $('cl_dateCertificat').value = today;
const v = id => ($('cl_' + id).value || '').trim();
let url = null;
$('clForm').addEventListener('submit', async e => {
  e.preventDefault(); if (!S.P) { $('clMsg').textContent = 'Choisissez d’abord la parcelle sur le plan.'; return; }
  const btn = e.submitter || $('clForm').querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const n = S.P.length, Cc = D.compute(S.P);
    const surfLeve = +v('surfLeve') || Math.round(Cc.surface), surfBatie = +v('surfBatie') || 0;
    const cosB = surfLeve ? Math.round(100 * surfBatie / surfLeve) : 0;
    const d = {
      lot: v('lot'), ilot: v('ilot'), tf: v('tf'), communeTF: v('communeTF'), lieu: v('lieu'), commune: v('commune'), livre: v('livre') || v('communeTF'), nature: v('nature'),
      demQualite: v('demQualite'), demNom: v('demNom'), demAdr: v('demAdr'), dateVisite: v('dateVisite'), heureVisite: v('heureVisite'), dateCertificat: v('dateCertificat') || today, reference: v('reference'),
      surfTitre: +v('surfTitre') || Math.round(Cc.surface), proprio: v('proprio'), docRef: v('docRef'), docEmetteur: v('docEmetteur'), docDate: v('docDate'),
      limites: { Nord: v('limN'), Sud: v('limS'), Est: v('limE'), Ouest: v('limO') }, etat: v('etat'), clotures: v('clotures'), surfLeve, surfBatie, cosBati: cosB, cosNonBati: 100 - cosB,
      geoNom: v('geoNom') || 'NOM DU GÉOMÈTRE-EXPERT', geoTitre: v('geoTitre'), geoAdr: v('geoAdr'), geoTel: v('geoTel'), geoMail: v('geoMail'), lieuSignature: v('lieuSignature'), piedCabinet: v('piedCabinet'), loi: v('loi'),
      cotes: S.P.map((p, i) => ({ de: 'B' + (i + 1), a: 'B' + ((i + 1) % n + 1), reelle: f3(Cc.dist[i]), observee: S.obs[i] != null ? f2(S.obs[i]) : '' }))
    };
    const court = `lot ${d.lot} ilot ${d.ilot}${d.tf ? ' titre foncier ' + d.tf : ''}`;
    d.conclusion = v('conclusion') || `Telles sont les observations et remarques faites sur le ${court} sise à ${d.lieu.toUpperCase()}${d.commune ? ' commune de ' + d.commune.toUpperCase() : ''} dont ${d.proprio || '…'} est propriétaire d'après ${d.docRef}${d.docEmetteur ? ' délivré par ' + d.docEmetteur : ''}${d.docDate ? ' en date du ' + C.dateLongue(d.docDate, false) : ''}.`;
    const miss = []; if (!d.lot) miss.push('lot'); if (!d.lieu) miss.push('situé à'); if (!d.demNom) miss.push('demandeur'); if (!d.proprio) miss.push('propriétaire'); if (!d.dateVisite) miss.push('date de visite'); if (!v('geoNom')) miss.push('géomètre signataire'); if (d.cotes.some(c => !c.observee)) miss.push('distances observées');
    const imgs = [];
    let plan = null; if ($('clPlanAnnexe').checked) { plan = await planImage(d); imgs.push(Object.assign({ titre: 'PLAN DE LOCALISATION DU LOT' }, plan)); }
    S.photos.forEach((p, i) => imgs.push(Object.assign({ titre: 'IDENTIFICATION DU LOT', page: i === 0 && !!plan }, p)));
    const files = C.buildDocx(d, imgs);
    if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('../dt/vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    const z = new window.JSZip(); for (const [k, b] of Object.entries(files)) z.file(k, b);
    const blob = await z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
    const name = ('CL_LOT_' + d.lot + '_ILOT_' + d.ilot + (d.tf ? '_TF' + d.tf : '')).replace(/[^\w\-]+/g, '_') + '.docx';
    $('clDl').innerHTML = `<a class="btn" href="${url}" download="${esc(name)}">Télécharger ${esc(name)}</a>`;
    if (plan) { $('clPlanImg').src = plan.url; $('clPlanImg').classList.remove('hide'); } else $('clPlanImg').classList.add('hide');
    $('clMsg').textContent = miss.length ? 'Généré avec des champs vides : ' + miss.join(', ') + '.' : '';
    $('clOut').classList.remove('hide'); $('clOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) { console.error(err); $('clMsg').textContent = 'Erreur : ' + err.message; }
  btn.disabled = false;
});
window.__gpCL = { S, toS };

// Accès pour l'envoi d'un lot depuis OGECI Géofoncier (foncier-ogeci.js)
window.gpFoncier = window.gpFoncier || {};
window.gpFoncier.cl = { charger: f => chargerPlan([f]), choisir: w => { pickW(w, false); if (S.P) fit(S.P); return !!S.P; } };
