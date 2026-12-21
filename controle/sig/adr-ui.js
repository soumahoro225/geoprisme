// GéoPrisme – Adressage : interface (SIG)
import * as D from '../dt/dt-core.js?v=5';
import * as G from './sig-core.js?v=3';
import * as A from './adr-core.js?v=1';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = (v, d = 0) => (+v || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
if (!$('adFile')) throw new Error('panneau absent');
const S = { M: null, nom: 'plan', lots: [], F: null, rues: [], adr: [], noms: [], ori: null, oriMode: false, sel: -1, view: { s: 1, cx: 0, cy: 0 }, org: [0, 0], ilots: [] };
const status = (t, w) => { const e = $('adStatus'); e.textContent = t; e.style.color = w ? '#b3261e' : ''; };
const COLS = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#0aa5a5', '#f032e6', '#7fa30b', '#008080', '#9a6324', '#800000', '#000075'];

async function jszip() { if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('../dt/vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); return window.JSZip; }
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
function wire(drop, input, fn) {
  input.addEventListener('change', () => { if (input.files[0]) fn(input.files[0]); });
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('has'); }));
  drop.addEventListener('drop', ev => { ev.preventDefault(); if (ev.dataTransfer.files[0]) fn(ev.dataTransfer.files[0]); });
}
wire($('adDrop'), $('adFile'), async f => {
  try {
    status('Lecture de ' + f.name + '…'); const M = await readPlan(f); if (!M.polys.length) throw new Error('aucun trait');
    S.M = M; S.nom = f.name.replace(/\.[^.]+$/, ''); S.rues = []; S.adr = []; S.ori = null; $('adOut').classList.add('hide');
    status('Reconstruction des lots…'); await new Promise(r => setTimeout(r, 20));
    const g = D.guessLayers(M), r = D.guessTextRoles(M);
    const { out } = G.convert(M, { lim: new Set(g.lots), ilotLim: new Set(g.ilots), numTxt: l => r.lot.includes(l), ilotTxt: l => r.ilot.includes(l), seulementNumerotees: true });
    if (!out.parcelles.length) throw new Error('aucun lot fermé et numéroté (calques des lots : ' + (g.lots.join(', ') || 'aucun') + ')');
    S.lots = out.parcelles.map(p => ({ poly: p.poly, num: p.a.NUM, ilot: p.a.ILOT, surf: p.a.SURF_M2 })); S.ilots = out.ilots;
    S.idx = D.segIndex(M, new Set([...g.lots, ...g.ilots]), new Set(g.lots));
    const xs = S.lots.flatMap(l => l.poly.map(p => p[0])).sort((a, b) => a - b), ys = S.lots.flatMap(l => l.poly.map(p => p[1])).sort((a, b) => a - b);
    S.centre = [xs[xs.length >> 1], ys[ys.length >> 1]]; S.org = [Math.round(S.centre[0]), Math.round(S.centre[1])];
    $('adDrop').classList.add('has'); $('adDrop').querySelector('strong').textContent = '1. Plan : ' + f.name;
    status(`${nf(S.lots.length)} lots et ${nf(out.ilots.length)} îlots reconstruits (calques ${g.lots.join(', ')} ; numéros ${r.lot.join(', ') || '—'}). ${S.noms.length ? '' : 'Chargez la liste des noms, ou adressez directement (noms provisoires).'}`);
    $('adRun').disabled = false;
  } catch (e) { console.error(e); status('Impossible de lire ce plan : ' + e.message, true); }
});
wire($('adNomsDrop'), $('adNoms'), async f => {
  try {
    S.noms = await A.lireNoms(f, await jszip());
    $('adNomsDrop').classList.add('has'); $('adNomsDrop').querySelector('strong').textContent = '2. Noms : ' + f.name;
    $('adNomsDrop').querySelector('span').textContent = nf(S.noms.length) + ' noms · ' + S.noms.slice(0, 4).join(', ') + (S.noms.length > 4 ? '…' : '');
    $('adListe').innerHTML = S.noms.map(n => `<option value="${esc(n)}">`).join('');
    if (S.rues.length) { A.nommer(S.rues, S.noms, opts()); table(); paint(); }
  } catch (e) { console.error(e); status('Liste de noms illisible : ' + e.message, true); }
});
const opts = () => ({ mode: $('adMode').value, pairsADroite: $('adPairs').value === 'd', ordre: $('adOrdre').value, prefixe: $('adPrefixe').value.trim() || 'Rue', origine: S.ori || S.centre });

// ------------------------------------------------------------ adressage
$('adRun').addEventListener('click', async () => {
  if (!S.lots.length) return; $('adRun').disabled = true; status('Recherche des rues…'); await new Promise(r => setTimeout(r, 20));
  try {
    const t0 = performance.now();
    S.F = A.facades(S.lots, S.idx); S.rues = A.rues(S.F);
    A.nommer(S.rues, S.noms, opts()); renumber();
    status(`${nf(S.rues.length)} rues, ${nf(S.adr.length)} adresses en ${Math.round(performance.now() - t0)} ms.`);
    $('adOut').classList.remove('hide'); resize(); fit(); table(); exports(); $('adOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { console.error(e); status('Erreur : ' + e.message, true); }
  $('adRun').disabled = false;
});
['adMode', 'adPairs'].forEach(id => $(id).addEventListener('change', () => { if (S.rues.length) { renumber(); table(); paint(); exports(); } }));
$('adOrdre').addEventListener('change', () => { if (S.rues.length) { A.nommer(S.rues, S.noms, opts()); table(); paint(); exports(); } });
function renumber() {
  S.adr = A.numeroter(S.rues, S.F, S.lots, opts());
  const sans = S.lots.length - new Set(S.adr.map(a => a.lot)).size;
  $('adKpi').innerHTML = [[S.rues.length, 'Rues'], [S.adr.length, 'Adresses'], [S.lots.length - sans, 'Lots adressés'], [sans, 'Lots sans façade sur rue'], [S.noms.length, 'Noms importés']].map(k => `<div class="kpi"><strong>${nf(k[0])}</strong><span>${k[1]}</span></div>`).join('');
}

// ------------------------------------------------------------ tableau des rues
function table() {
  const q = ($('adFiltre').value || '').trim().toLowerCase();
  const cnt = S.rues.map(() => [0, 0]); S.adr.forEach(a => cnt[a.rue][a.cote === 'pair' ? 0 : 1]++);
  const ids = S.rues.map((r, i) => i).filter(i => !q || String(S.rues[i].nom).toLowerCase().includes(q));
  $('adRues').innerHTML = '<tr><th>#</th><th>Nom</th><th>Longueur</th><th>Largeur</th><th>Pairs</th><th>Impairs</th><th>Sens</th></tr>' + ids.map(i => {
    const r = S.rues[i];
    return `<tr data-i="${i}"${i === S.sel ? ' style="background:#fdf0f7"' : ''}><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${COLS[i % COLS.length]}"></span> ${i + 1}</td><td><input type="text" list="adListe" data-i="${i}" value="${esc(r.nom)}" style="min-width:240px"></td><td class="num">${nf(r.long)} m</td><td class="num">${r.largeur ? nf(r.largeur, 1) + ' m' : '—'}</td><td class="num">${cnt[i][0]}</td><td class="num">${cnt[i][1]}</td><td><button type="button" class="btn small sec" data-inv="${i}" style="min-height:30px;padding:4px 10px">⇄</button></td></tr>`;
  }).join('');
  $('adRues').querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => { const r = S.rues[+inp.dataset.i]; r.nom = inp.value.trim(); r.nomManuel = true; paint(); exports(); }));
  $('adRues').querySelectorAll('[data-inv]').forEach(b => b.addEventListener('click', () => { const r = S.rues[+b.dataset.inv]; r.inv = !r.inv; renumber(); table(); paint(); exports(); }));
  $('adRues').querySelectorAll('tr[data-i]').forEach(tr => tr.addEventListener('click', e => { if (e.target.closest('input,button')) return; S.sel = +tr.dataset.i; zoomRue(S.sel); table(); }));
}
$('adFiltre').addEventListener('input', table);

// ------------------------------------------------------------ carte
const cv = $('adCanvas'), ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1;
function resize() { dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); paint(); }
function fit() { let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of S.lots) for (const p of l.poly) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; S.view = { s: Math.min(W / (b[2] - b[0]), H / (b[3] - b[1])) * 0.95, cx: (b[0] + b[2]) / 2 - S.org[0], cy: (b[1] + b[3]) / 2 - S.org[1] }; paint(); }
function zoomRue(i) { const r = S.rues[i]; S.view.cx = (r.p0[0] + r.p1[0]) / 2 - S.org[0]; S.view.cy = (r.p0[1] + r.p1[1]) / 2 - S.org[1]; S.view.s = Math.min(W, H) / Math.max(60, r.long) * 0.9; paint(); }
const toW = (px, py) => [(px - W / 2) / S.view.s + S.view.cx + S.org[0], -(py - H / 2) / S.view.s + S.view.cy + S.org[1]];
const toS = (x, y) => [(x - S.org[0] - S.view.cx) * S.view.s + W / 2, -(y - S.org[1] - S.view.cy) * S.view.s + H / 2];
let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
function paint() {
  if (!W || !S.lots.length) return; const v = S.view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#fbfcfe'; ctx.fillRect(0, 0, W, H);
  const [x0, y1] = toW(0, 0), [x1, y0] = toW(W, H);
  ctx.lineWidth = 0.7; ctx.strokeStyle = '#a9afba'; ctx.fillStyle = '#eef1f6';
  for (const l of S.lots) { const b = l.b || (l.b = l.poly.reduce((a, p) => [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity])); if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue; ctx.beginPath(); l.poly.forEach((p, k) => { const q = toS(p[0], p[1]); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  S.rues.forEach((r, i) => { const a = toS(r.p0[0], r.p0[1]), b = toS(r.p1[0], r.p1[1]); ctx.strokeStyle = COLS[i % COLS.length]; ctx.lineWidth = i === S.sel ? 6 : 3; ctx.globalAlpha = S.sel >= 0 && i !== S.sel ? 0.45 : 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
  ctx.globalAlpha = 1;
  // noms des rues
  ctx.font = '600 12px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  S.rues.forEach((r, i) => {
    const a = toS(r.p0[0], r.p0[1]), b = toS(r.p1[0], r.p1[1]), len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 90) return;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (m[0] < 0 || m[1] < 0 || m[0] > W || m[1] > H) return;
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    ctx.save(); ctx.translate(m[0], m[1]); ctx.rotate(ang); const w = ctx.measureText(r.nom).width + 10; ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(-w / 2, -9, w, 18); ctx.fillStyle = COLS[i % COLS.length]; ctx.fillText(r.nom, 0, 0); ctx.restore();
  });
  if (v.s > 1.2) { ctx.font = '700 10px Inter, Arial, sans-serif'; let n = 0; for (const a of S.adr) { const p = toS(a.x, a.y); if (p[0] < 0 || p[1] < 0 || p[0] > W || p[1] > H || ++n > 3000) continue; ctx.fillStyle = a.cote === 'pair' ? '#1f4fd1' : '#c92a80'; ctx.fillText(a.numero, p[0], p[1]); } }
  if (S.ori || S.centre) { const o = S.ori || S.centre, p = toS(o[0], o[1]); ctx.fillStyle = '#16202a'; ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(p[0], p[1], 2.5, 0, 7); ctx.fill(); }
}
{
  let down = null, moved = false;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); down = [e.offsetX, e.offsetY]; moved = false; });
  cv.addEventListener('pointermove', e => { if (S.lots.length) { const w = toW(e.offsetX, e.offsetY); $('adXY').textContent = 'X ' + w[0].toFixed(2) + '  Y ' + w[1].toFixed(2); } if (!down) return; const dx = e.offsetX - down[0], dy = e.offsetY - down[1]; if (Math.hypot(dx, dy) > 4) moved = true; if (moved) { S.view.cx -= dx / S.view.s; S.view.cy += dy / S.view.s; down = [e.offsetX, e.offsetY]; draw(); } });
  cv.addEventListener('pointerup', e => {
    if (down && !moved && S.rues.length) {
      const w = toW(e.offsetX, e.offsetY);
      if (S.oriMode) { S.ori = w; S.oriMode = false; $('adOriInfo').textContent = 'Origine : ' + w[0].toFixed(1) + ' / ' + w[1].toFixed(1); renumber(); table(); exports(); paint(); down = null; return; }
      let best = -1, bd = 12 / S.view.s;
      S.rues.forEach((r, i) => { const dx = r.p1[0] - r.p0[0], dy = r.p1[1] - r.p0[1], L2 = dx * dx + dy * dy; const t = Math.max(0, Math.min(1, ((w[0] - r.p0[0]) * dx + (w[1] - r.p0[1]) * dy) / L2)); const d = Math.hypot(r.p0[0] + t * dx - w[0], r.p0[1] + t * dy - w[1]); if (d < bd) { bd = d; best = i; } });
      S.sel = best; $('adFiltre').value = ''; table(); paint();
      if (best >= 0) { const tr = $('adRues').querySelector(`tr[data-i="${best}"]`); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
    }
    down = null;
  });
  cv.addEventListener('wheel', e => { if (!S.lots.length) return; e.preventDefault(); const b = toW(e.offsetX, e.offsetY); S.view.s *= Math.exp(-e.deltaY * 0.0015); const a = toW(e.offsetX, e.offsetY); S.view.cx += b[0] - a[0]; S.view.cy += b[1] - a[1]; draw(); }, { passive: false });
  addEventListener('resize', () => { if (S.rues.length) resize(); });
  document.querySelectorAll('[data-sub=adr]').forEach(b => b.addEventListener('click', () => setTimeout(() => { if (S.rues.length) resize(); }, 30)));
}
$('adOriBtn').addEventListener('click', () => { if (!S.rues.length) { status('Adressez d’abord le plan, puis choisissez l’origine.'); return; } S.oriMode = true; $('adOriInfo').textContent = 'Cliquez sur la carte…'; $('adOut').scrollIntoView({ behavior: 'smooth' }); });

// ------------------------------------------------------------ exports
let urls = [];
function features() {
  const R = S.rues, adr = S.adr;
  const rues = R.map((r, i) => ({ pts: [r.debut, r.fin], a: { ID: i + 1, NOM: r.nom, LONG_M: Math.round(r.long * 10) / 10, LARG_M: r.largeur ? Math.round(r.largeur * 10) / 10 : '', NB_ADR: adr.filter(a => a.rue === i).length } }));
  const pts = adr.map(a => ({ pt: [a.x, a.y], a: { NUMERO: a.numero, RUE: R[a.rue].nom, ADRESSE: a.numero + ' ' + R[a.rue].nom, LOT: S.lots[a.lot].num, ILOT: S.lots[a.lot].ilot || '', COTE: a.cote, PRINCIPAL: a.principale ? 'O' : 'N', X: Math.round(a.x * 1000) / 1000, Y: Math.round(a.y * 1000) / 1000 } }));
  const princ = new Map(adr.filter(a => a.principale).map(a => [a.lot, a]));
  const autres = new Map(); adr.filter(a => !a.principale).forEach(a => { const l = autres.get(a.lot) || []; l.push(a.numero + ' ' + R[a.rue].nom); autres.set(a.lot, l); });
  const parc = S.lots.map((l, i) => { const p = princ.get(i); return { poly: l.poly, a: { LOT: l.num, ILOT: l.ilot || '', NUMERO: p ? p.numero : '', RUE: p ? R[p.rue].nom : '', ADRESSE: p ? p.numero + ' ' + R[p.rue].nom : '', AUTRES_ADR: (autres.get(i) || []).join(' ; ').slice(0, 250), SURF_M2: l.surf } }; });
  return { rues, pts, parc };
}
function dxfPlan(f) {
  const o = []; const w = (c, v) => o.push(c, v); const n = v => (Math.round(v * 1000) / 1000).toString();
  const enc = s => String(s).replace(/[^\x00-\x7f]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 6); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'TABLES'); w(0, 'TABLE'); w(2, 'LAYER'); w(70, 4);
  for (const [l, c] of [['ADR_LOTS', 8], ['ADR_AXES_RUES', 1], ['ADR_NOMS_RUES', 5], ['ADR_NUMEROS', 3]]) { w(0, 'LAYER'); w(2, l); w(70, 0); w(62, c); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB'); w(0, 'ENDSEC'); w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const p of f.parc) { w(0, 'POLYLINE'); w(8, 'ADR_LOTS'); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, 1); for (const q of p.poly) { w(0, 'VERTEX'); w(8, 'ADR_LOTS'); w(10, n(q[0])); w(20, n(q[1])); w(30, 0); } w(0, 'SEQEND'); w(8, 'ADR_LOTS'); }
  for (const r of f.rues) {
    const [a, b] = r.pts; w(0, 'LINE'); w(8, 'ADR_AXES_RUES'); w(10, n(a[0])); w(20, n(a[1])); w(30, 0); w(11, n(b[0])); w(21, n(b[1])); w(31, 0);
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; w(0, 'TEXT'); w(8, 'ADR_NOMS_RUES'); w(10, n(m[0])); w(20, n(m[1])); w(30, 0); w(40, 2.5); w(1, enc(r.a.NOM)); w(50, n(ang)); w(72, 4); w(11, n(m[0])); w(21, n(m[1])); w(31, 0);
  }
  for (const p of f.pts) { w(0, 'TEXT'); w(8, 'ADR_NUMEROS'); w(10, n(p.pt[0])); w(20, n(p.pt[1])); w(30, 0); w(40, 1.2); w(1, String(p.a.NUMERO)); w(72, 4); w(11, n(p.pt[0])); w(21, n(p.pt[1])); w(31, 0); }
  w(0, 'ENDSEC'); w(0, 'EOF'); return o.join('\r\n') + '\r\n';
}
async function exports() {
  urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
  const f = features(), crs = +(S.crs || ($('adFile').dataset.crs || 32630)), base = S.nom.replace(/[^\w\-]+/g, '_') + '_adressage';
  const files = {};
  for (const [n, k, F] of [['rues', 'line', f.rues], ['adresses', 'point', f.pts], ['parcelles', 'poly', f.parc]]) {
    for (const [fn, b] of Object.entries(G.toShapefile(base + '_' + n, k, F, crs))) files['shapefile/' + fn] = b;
    files['geojson/' + base + '_' + n + '.geojson'] = G.toGeoJSON(k, F, crs);
  }
  files[base + '_adresses.csv'] = G.toCSV(f.pts); files[base + '_rues.csv'] = G.toCSV(f.rues);
  files[base + '.kml'] = G.toKML(base, [{ nom: 'Rues', kind: 'line', feats: f.rues, style: { line: 'ff802ac9', fill: '00000000', w: 3 } }, { nom: 'Adresses', kind: 'point', feats: f.pts, style: { line: 'ffffffff', fill: '00000000' } }], crs);
  files[base + '_plan.dxf'] = dxfPlan(f);
  const JZ = await jszip(), z = new JZ(); for (const [k, b] of Object.entries(files)) z.file(k, b);
  const blob = await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }); const u = URL.createObjectURL(blob); urls.push(u);
  const u2 = URL.createObjectURL(new Blob([files[base + '_adresses.csv']], { type: 'text/csv' })); urls.push(u2);
  $('adDl').innerHTML = `<a class="btn" href="${u}" download="${esc(base)}.zip">Tout télécharger (${(blob.size / 1048576).toFixed(1).replace('.', ',')} Mo)</a><a class="btn sec" href="${u2}" download="${esc(base)}_adresses.csv">Liste des adresses (Excel)</a><button type="button" class="btn sec" id="adMyMaps">Intégrer dans Google Maps</button><button type="button" class="btn sec" id="adEarth">Ouvrir dans Google Earth</button><select id="adCrs" style="max-width:260px" aria-label="Projection du plan"><option value="32630"${crs === 32630 ? ' selected' : ''}>Plan en UTM 30N</option><option value="32629"${crs === 32629 ? ' selected' : ''}>Plan en UTM 29N</option></select>`;
  $('adCrs').addEventListener('change', () => { S.crs = +$('adCrs').value; exports(); });
  $('adMyMaps').addEventListener('click', () => google('mymaps')); $('adEarth').addEventListener('click', () => google('earth'));
}
// ------------------------------------------------------------ Google Maps (My Maps) et Google Earth
const xe = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function kmlDoc(titre, placemarks, style) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xe(titre)}</name>${style}${placemarks.join('')}</Document></kml>`;
}
function kmlGoogle(f, crs) {
  const z = crs === 32629 ? 29 : 30, LL = p => { const q = G.utmToLonLat(p[0], p[1], z); return q[0].toFixed(7) + ',' + q[1].toFixed(7); };
  const data = a => '<ExtendedData>' + Object.entries(a).map(([k, v]) => `<Data name="${xe(k)}"><value>${xe(v)}</value></Data>`).join('') + '</ExtendedData>';
  const rue = r => `<Placemark><name>${xe(r.a.NOM)}</name><styleUrl>#rue</styleUrl>${data(r.a)}<LineString><tessellate>1</tessellate><coordinates>${r.pts.map(LL).join(' ')}</coordinates></LineString></Placemark>`;
  const adr = p => `<Placemark><name>${xe(p.a.ADRESSE)}</name><styleUrl>#adr</styleUrl>${data({ NUMERO: p.a.NUMERO, RUE: p.a.RUE, LOT: p.a.LOT, ILOT: p.a.ILOT, COTE: p.a.COTE })}<Point><coordinates>${LL(p.pt)}</coordinates></Point></Placemark>`;
  const st = '<Style id="rue"><LineStyle><color>ff802ac9</color><width>4</width></LineStyle></Style><Style id="adr"><IconStyle><scale>0.6</scale></IconStyle></Style>';
  return { rues: f.rues.map(rue), adr: f.pts.filter(p => p.a.PRINCIPAL === 'O').map(adr), adrAll: f.pts.map(adr), st };
}
async function google(cible) {
  if (!S.rues.length) return;
  const f = features(), crs = +(S.crs || 32630), base = S.nom.replace(/[^\w\-]+/g, '_'), K = kmlGoogle(f, crs);
  let blob, name;
  if (cible === 'mymaps') {
    // My Maps : 2 000 lignes au plus par import → un fichier pour les rues, puis les adresses par paquets de 2 000
    const JZ = await jszip(), zz = new JZ(); zz.file(base + '_1_rues.kml', kmlDoc(S.nom + ' – rues', K.rues, K.st));
    for (let i = 0, k = 2; i < K.adr.length; i += 2000, k++) zz.file(`${base}_${k}_adresses_${i + 1}-${Math.min(i + 2000, K.adr.length)}.kml`, kmlDoc(S.nom + ' – adresses ' + (i + 1) + '-' + Math.min(i + 2000, K.adr.length), K.adr.slice(i, i + 2000), K.st));
    blob = await zz.generateAsync({ type: 'blob', compression: 'DEFLATE' }); name = base + '_google_my_maps.zip';
  } else { blob = new Blob([kmlDoc(S.nom + ' – adressage', K.rues.concat(K.adrAll), K.st)], { type: 'application/vnd.google-earth.kml+xml' }); name = base + '_google_earth.kml'; }
  const u = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  window.open(cible === 'mymaps' ? 'https://www.google.com/maps/d/' : 'https://earth.google.com/web/', '_blank', 'noopener');
  const nAdr = Math.ceil(K.adr.length / 2000);
  $('adGoogleAide').innerHTML = cible === 'mymaps'
    ? `<strong>Google My Maps s’ouvre dans un nouvel onglet.</strong> Le fichier <em>${esc(name)}</em> est téléchargé : décompressez-le, puis dans My Maps :<ol class="plan"><li>« Créer une carte », nommez-la (ex. « Adressage ${esc(S.nom)} »).</li><li>Calque sans titre › <strong>Importer</strong> › choisissez <em>${esc(base)}_1_rues.kml</em>.</li><li>« Ajouter un calque » › Importer › le fichier des adresses${nAdr > 1 ? ' (recommencez pour chacun des ' + nAdr + ' fichiers d’adresses)' : ''}.</li><li>Bouton <strong>Partager</strong> : la carte apparaît ensuite dans l’application Google Maps (Enregistrés › Cartes) pour les personnes autorisées.</li></ol>`
    : `<strong>Google Earth s’ouvre dans un nouvel onglet.</strong> Le fichier <em>${esc(name)}</em> est téléchargé : dans Google Earth, Fichier › <strong>Importer un fichier KML</strong> (ou « Nouveau › Importer un fichier ») et choisissez-le.`;
  $('adGoogleAide').classList.remove('hide');
}
window.__gpAD = { S, toS };
