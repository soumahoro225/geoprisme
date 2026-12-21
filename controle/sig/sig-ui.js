// GéoPrisme – Conversion DWG/DXF vers SIG : interface (onglet SIG)
import * as D from '../dt/dt-core.js?v=5';
import * as G from './sig-core.js?v=3';

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { M: null, roles: {}, res: null, view: { s: 1, cx: 0, cy: 0 }, org: [0, 0] };
const status = (t, warn) => { const el = $('sgStatus'); el.textContent = t; el.style.color = warn ? '#b3261e' : ''; };

// ------------------------------------------------------------ chargement
const drop = $('sgDrop'), file = $('sgFile');
if (drop) {
  file.addEventListener('change', () => { if (file.files[0]) load(file.files[0]); });
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, ev => { ev.preventDefault(); drop.classList.add('has'); }));
  drop.addEventListener('dragleave', () => drop.classList.remove('has'));
  drop.addEventListener('drop', ev => { ev.preventDefault(); const f = ev.dataTransfer.files[0]; if (f) load(f); });
}
let libre = null;
async function readDWG(buf) {
  if (!libre) {
    status('Chargement du lecteur DWG (8 Mo, une seule fois)…');
    const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js');
    libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type };
  }
  status('Lecture du DWG…');
  const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG);
  if (!data) throw new Error('DWG illisible. Enregistrez le plan en DXF depuis AutoCAD puis rechargez-le.');
  const db = libre.lib.convert(data); try { libre.lib.dwg_free(data); } catch (e) { /* rien */ }
  return D.fromLibreDwg(db);
}
async function load(f) {
  try {
    status('Lecture de ' + f.name + '…');
    const buf = await f.arrayBuffer();
    const head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 6)));
    const M = (/\.dwg$/i.test(f.name) || /^AC10\d\d/.test(head)) ? await readDWG(buf) : D.parseDXF(buf);
    if (!M.polys.length) throw new Error('Aucun trait lisible dans ce fichier.');
    S.M = M; S.res = null; $('sgOut').classList.add('hide');
    const g = D.guessLayers(M), txt = [...new Set(M.texts.map(t => t.l))];
    const has = l => M.polys.some(p => p.l === l);
    const lt = txt.filter(l => !/ILOT|ÎLOT/i.test(l) && /LOT|PARC|NUM/i.test(l));
    S.roles = {
      lim: new Set(g.lots), ilot: new Set(g.ilots),
      num: new Set(D.guessTextRoles(M).lot.length ? D.guessTextRoles(M).lot : (lt.length ? lt : txt.filter(l => !/ILOT|ÎLOT|MAT|ALT|COD|TOPO/i.test(l)))), inum: new Set(D.guessTextRoles(M).ilot.length ? D.guessTextRoles(M).ilot : txt.filter(l => /ILOT|ÎLOT/i.test(l))),
      lig: new Set(Object.keys(M.layers).filter(has)), txt: new Set(txt)
    };
    renderLayers();
    $('sgName').value = f.name.replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 60);
    const ex = D.robustExtents(M); const utm = ex[0] > 160000 && ex[2] < 840000 && ex[1] > 0 && ex[3] < 1200000;
    $('sgCrs').value = utm ? '32630' : '0';
    $('sgSetup').classList.remove('hide'); drop.classList.add('has');
    drop.querySelector('strong').textContent = 'Plan chargé : ' + f.name; drop.querySelector('span').textContent = 'Cliquez ici ou glissez un autre fichier pour changer de plan';
    status(M.polys.length.toLocaleString('fr-FR') + ' traits, ' + M.texts.length.toLocaleString('fr-FR') + ' textes, ' + (M.points || []).length + ' points levés (blocs avec attributs), ' + Object.keys(M.layers).length + ' calques.' + (utm ? '' : ' Coordonnées hors UTM : vérifiez le système.'), !utm);
  } catch (e) { console.error(e); status('Impossible de lire ce fichier : ' + (e.message || e), true); }
}
function renderLayers() {
  const M = S.M, cnt = {}, tc = {}; M.polys.forEach(p => cnt[p.l] = (cnt[p.l] || 0) + 1); M.texts.forEach(t => tc[t.l] = (tc[t.l] || 0) + 1);
  const names = Object.keys(M.layers).filter(n => cnt[n] || tc[n]).sort((a, b) => a.localeCompare(b, 'fr'));
  const cb = (r, n, dis) => `<input type="checkbox" data-r="${r}" data-l="${esc(n)}"${S.roles[r].has(n) ? ' checked' : ''}${dis ? ' disabled' : ''} aria-label="${r} ${esc(n)}">`;
  $('sgLayers').innerHTML = '<tr><th>Calque</th><th>Traits</th><th>Textes</th><th>Limites parcelles</th><th>Limites îlots</th><th>N° parcelles</th><th>N° îlots</th><th>Exporter les traits</th><th>Exporter les textes</th></tr>' +
    names.map(n => `<tr><td>${esc(n)}</td><td>${cnt[n] || ''}</td><td>${tc[n] || ''}</td><td>${cb('lim', n, !cnt[n])}</td><td>${cb('ilot', n, !cnt[n])}</td><td>${cb('num', n, !tc[n])}</td><td>${cb('inum', n, !tc[n])}</td><td>${cb('lig', n, !cnt[n])}</td><td>${cb('txt', n, !tc[n])}</td></tr>`).join('');
  $('sgLayers').querySelectorAll('input').forEach(i => i.addEventListener('change', () => { const s = S.roles[i.dataset.r]; if (i.checked) s.add(i.dataset.l); else s.delete(i.dataset.l); }));
}

// ------------------------------------------------------------ conversion
let urls = [];
$('sgRun') && $('sgRun').addEventListener('click', async () => {
  if (!S.M) return;
  const btn = $('sgRun'); btn.disabled = true; btn.textContent = 'Conversion…'; await new Promise(r => setTimeout(r, 30));
  try {
    const t0 = performance.now();
    const crs = +$('sgCrs').value, base = ($('sgName').value || 'plan').replace(/[^\w\-]+/g, '_');
    const { out, rep } = G.convert(S.M, {
      lim: S.roles.lim, ilotLim: S.roles.ilot, numTxt: l => S.roles.num.has(l), ilotTxt: l => S.roles.inum.has(l),
      lignes: S.roles.lig, textes: S.roles.txt, seulementNumerotees: $('sgOnlyNum').checked
    });
    S.res = { out, rep, crs };
    const fmts = new Set([...document.querySelectorAll('.sgFmt:checked')].map(i => i.value));
    const layers = [['parcelles', 'poly', out.parcelles], ['ilots', 'poly', out.ilots], ['sommets', 'point', out.sommets], ['points_leves', 'point', out.points], ['lignes', 'line', out.lignes], ['textes', 'point', out.textes]].filter(l => l[2].length);
    const files = {};
    for (const [n, k, f] of layers) {
      if (fmts.has('shp')) for (const [fn, b] of Object.entries(G.toShapefile(base + '_' + n, k, f, crs))) files['shapefile/' + fn] = b;
      if (fmts.has('geojson')) files['geojson/' + base + '_' + n + '.geojson'] = G.toGeoJSON(k, f, crs);
    }
    if (fmts.has('kml') && crs) files['kml/' + base + '.kml'] = G.toKML(base, [
      { nom: 'Parcelles', kind: 'poly', feats: out.parcelles, style: { line: 'ff802ac9', fill: '33802ac9', w: 1.5 } },
      { nom: 'Îlots', kind: 'poly', feats: out.ilots, style: { line: 'ff66321f', fill: '00000000', w: 2.5 } },
      { nom: 'Points levés', kind: 'point', feats: out.points, style: { line: 'ffffffff', fill: '00000000' } }
    ].filter(l => l.feats.length), crs);
    if (fmts.has('csv')) { if (out.parcelles.length) files['csv/' + base + '_parcelles.csv'] = G.toCSV(out.parcelles); if (out.sommets.length) files['csv/' + base + '_sommets.csv'] = G.toCSV(out.sommets); if (out.points.length) files['csv/' + base + '_points_leves.csv'] = G.toCSV(out.points); }
    urls.forEach(u => URL.revokeObjectURL(u)); urls = [];
    if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('../dt/vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    const z = new window.JSZip(); for (const [n, b] of Object.entries(files)) z.file(n, b);
    const lisez = `Conversion GéoPrisme – ${new Date().toLocaleString('fr-FR')}\r\nSource : ${S.M && $('sgName').value}\r\nSystème : ${G.CRS[crs].nom}\r\nShapefile : coordonnées du plan, fichier .prj fourni, attributs en UTF-8 (.cpg).\r\nGeoJSON et KML : longitude/latitude WGS84.\r\nParcelles : ${out.parcelles.length} · Îlots : ${out.ilots.length} · Sommets : ${out.sommets.length} · Points levés : ${out.points.length}\r\n`;
    z.file('LISEZMOI.txt', lisez);
    const blob = await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }); const u = URL.createObjectURL(blob); urls.push(u);
    $('sgDl').innerHTML = `<a class="btn" href="${u}" download="${esc(base)}_SIG.zip">Télécharger le ZIP (${(blob.size / 1048576).toFixed(1).replace('.', ',')} Mo)</a>`;
    const P = rep.parcelles || { total: 0, sansNum: 0, multi: 0, orphelins: [], doublons: [] };
    $('sgKpi').innerHTML = [[out.parcelles.length, 'Parcelles'], [out.ilots.length, 'Îlots'], [out.sommets.length, 'Sommets'], [out.points.length, 'Points levés'], [out.lignes.length, 'Lignes'], [out.textes.length, 'Textes']].map(k => `<div class="kpi"><strong>${k[0].toLocaleString('fr-FR')}</strong><span>${k[1]}</span></div>`).join('');
    const li = (ok, t) => `<li style="margin:6px 0"><span class="pill ${ok ? 'ok' : 'warn'}">${ok ? 'OK' : 'À voir'}</span> ${t}</li>`;
    const multiL = out.parcelles.filter(p => p.a.CONTROLE === 'PLUSIEURS_NUMEROS').map(p => p.a.NUM);
    $('sgRep').innerHTML = '<ul style="list-style:none;padding:0;margin:0">' +
      li(!P.orphelins.length, P.orphelins.length ? `${P.orphelins.length} numéro(s) de parcelle hors de tout contour fermé : <strong>${esc(P.orphelins.slice(0, 40).map(o => o.s).join(', '))}</strong>${P.orphelins.length > 40 ? '…' : ''}. Leurs contours sont ouverts ou sur un calque non coché.` : 'Chaque numéro de parcelle est dans un contour fermé.') +
      li(!P.doublons.length, P.doublons.length ? `Numéros en double : <strong>${esc(P.doublons.join(', '))}</strong>.` : 'Aucun numéro de parcelle en double.') +
      li(!multiL.length, multiL.length ? `${multiL.length} contour(s) avec plusieurs numéros (lots fusionnés ou limite manquante) : ${esc(multiL.join(', '))}.` : 'Aucun contour avec plusieurs numéros.') +
      li(true, `${P.sansNum} polygone(s) sans numéro ${$('sgOnlyNum').checked ? 'ignoré(s) (voies, espaces libres…)' : 'exporté(s) avec CONTROLE = SANS_NUMERO'}.`) +
      (rep.ilots ? li(!rep.ilots.sansNum, `${rep.ilots.total} îlot(s)${rep.ilots.sansNum ? ', dont ' + rep.ilots.sansNum + ' sans numéro' : ''} ; ${out.parcelles.filter(p => !p.a.ILOT).length} parcelle(s) non rattachée(s) à un îlot.`) : '') +
      li(true, 'Géométries : polygones fermés, sans chevauchement (reconstruits à partir des limites, tolérance 4 mm).') +
      '</ul>' + `<p class="muted" style="font-size:13px">Traitement : ${Math.round(performance.now() - t0)} ms.</p>`;
    $('sgOut').classList.remove('hide'); $('sgPick').textContent = '';
    resize(); fit(); $('sgOut').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) { console.error(e); status('Erreur pendant la conversion : ' + (e.message || e), true); }
  btn.disabled = false; btn.textContent = 'Convertir';
});

// ------------------------------------------------------------ aperçu
const cv = $('sgCanvas'), ctx = cv && cv.getContext('2d'); let W = 0, H = 0, dpr = 1;
function resize() { dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); paint(); }
function fit() {
  const all = S.res.out.parcelles.length ? S.res.out.parcelles : S.res.out.ilots; if (!all.length) return;
  let b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of all) for (const q of p.poly) b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[0]), Math.max(b[3], q[1])];
  S.org = [Math.round((b[0] + b[2]) / 2), Math.round((b[1] + b[3]) / 2)]; S.view = { s: Math.min(W / (b[2] - b[0] || 1), H / (b[3] - b[1] || 1)) * 0.95, cx: 0, cy: 0 }; paint();
}
const toW = (px, py) => [(px - W / 2) / S.view.s + S.view.cx + S.org[0], -(py - H / 2) / S.view.s + S.view.cy + S.org[1]];
let raf = 0; const draw = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); };
function paint() {
  if (!ctx || !S.res) return; const v = S.view;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#fbfcfe'; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(dpr * v.s, 0, 0, -dpr * v.s, dpr * (W / 2 - v.cx * v.s), dpr * (H / 2 + v.cy * v.s));
  const lw = 1 / v.s, o = S.org;
  const path = P => { const p = new Path2D(); P.forEach((q, i) => i ? p.lineTo(q[0] - o[0], q[1] - o[1]) : p.moveTo(q[0] - o[0], q[1] - o[1])); p.closePath(); return p; };
  for (const p of S.res.out.parcelles) {
    const c = p.a.CONTROLE === 'OK' ? '31,122,77' : p.a.CONTROLE === 'PLUSIEURS_NUMEROS' ? '217,139,0' : '179,38,30';
    const P = path(p.poly); ctx.fillStyle = `rgba(${c},${p === S.sel ? .55 : .18})`; ctx.fill(P); ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = lw; ctx.stroke(P);
  }
  ctx.strokeStyle = '#1f3266'; ctx.lineWidth = 2 * lw; for (const i of S.res.out.ilots) ctx.stroke(path(i.poly));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (v.s > 0.6) {
    ctx.fillStyle = '#16202a'; ctx.font = '11px Inter, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; let n = 0;
    for (const p of S.res.out.parcelles) { if (!p.a.NUM) continue; const c = D.interiorPoint(p.poly); const x = (c[0] - o[0] - v.cx) * v.s + W / 2, y = -(c[1] - o[1] - v.cy) * v.s + H / 2; if (x < 0 || y < 0 || x > W || y > H) continue; if (++n > 1500) break; ctx.fillText(p.a.NUM, x, y); }
  }
}
if (cv) {
  let down = null, moved = false;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); down = [e.offsetX, e.offsetY]; moved = false; });
  cv.addEventListener('pointermove', e => {
    if (S.res) { const w = toW(e.offsetX, e.offsetY); $('sgXY').textContent = 'X ' + w[0].toFixed(2) + '  Y ' + w[1].toFixed(2); }
    if (!down) return; const dx = e.offsetX - down[0], dy = e.offsetY - down[1]; if (Math.hypot(dx, dy) > 3) moved = true;
    if (moved) { S.view.cx -= dx / S.view.s; S.view.cy += dy / S.view.s; down = [e.offsetX, e.offsetY]; draw(); }
  });
  cv.addEventListener('pointerup', e => {
    if (down && !moved && S.res) {
      const [x, y] = toW(e.offsetX, e.offsetY); const p = S.res.out.parcelles.find(q => D.pointIn(q.poly, x, y)); S.sel = p || null;
      $('sgPick').innerHTML = p ? Object.entries(p.a).map(([k, v]) => `<strong>${esc(k)}</strong> ${esc(v)}`).join(' · ') : ''; draw();
    }
    down = null;
  });
  cv.addEventListener('wheel', e => { if (!S.res) return; e.preventDefault(); const b = toW(e.offsetX, e.offsetY); S.view.s *= Math.exp(-e.deltaY * 0.0015); const a = toW(e.offsetX, e.offsetY); S.view.cx += b[0] - a[0]; S.view.cy += b[1] - a[1]; draw(); }, { passive: false });
  addEventListener('resize', () => { if (S.res) resize(); });
  addEventListener('hashchange', () => { if (location.hash === '#sig' && S.res) setTimeout(resize, 30); });
}
