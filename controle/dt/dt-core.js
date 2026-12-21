// GéoPrisme – Dossier technique : cœur de calcul (sans DOM, testable sous Node)
// Lecture DXF/DWG, recherche de parcelle par clic, calculs (grades), pièces RTF et calque DXF.

// ---------------------------------------------------------------- utilitaires
export const r3 = v => Math.round(v * 1000) / 1000;
export const f3 = v => (Math.round(v * 1000) / 1000).toFixed(3);
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- modèle de dessin
// { layers: {nom:{color}}, polys:[{l, pts:[[x,y]..], closed}], texts:[{l,x,y,h,s,rot}], circles:[{l,x,y,r}] }
function emptyModel() { return { layers: {}, polys: [], texts: [], circles: [], points: [] }; }

function arcPts(cx, cy, r, a0, a1, ccw = true) {
  // a0,a1 en radians ; sens trigonométrique
  let da = a1 - a0; if (ccw) { while (da <= 0) da += TAU; } else { while (da >= 0) da -= TAU; }
  const n = Math.max(2, Math.ceil(Math.abs(da) / (Math.PI / 36)));
  const out = []; for (let i = 0; i <= n; i++) { const a = a0 + da * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return out;
}
function bulgePts(p, q, b) {
  if (!b) return [p, q];
  const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy); if (c < 1e-9) return [p, q];
  const th = 4 * Math.atan(b), R = Math.abs(c / (2 * Math.sin(th / 2)));
  const h = (c / 2) / Math.tan(th / 2), nx = -dy / c, ny = dx / c;
  const C = [(p[0] + q[0]) / 2 + nx * h, (p[1] + q[1]) / 2 + ny * h];
  return arcPts(C[0], C[1], R, Math.atan2(p[1] - C[1], p[0] - C[0]), Math.atan2(q[1] - C[1], q[0] - C[0]), b > 0);
}
function polyWithBulges(verts, closed) {
  // verts: [{x,y,b}]
  const out = [];
  const n = verts.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = verts[i], c = verts[(i + 1) % n];
    const seg = bulgePts([a.x, a.y], [c.x, c.y], a.b || 0);
    if (out.length) seg.shift();
    out.push(...seg);
  }
  if (!m && n) out.push([verts[0].x, verts[0].y]);
  if (closed && out.length > 1) { const f = out[0], l = out[out.length - 1]; if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) out.pop(); }
  return out;
}
export function cleanMText(s) {
  return String(s || '').replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/\\~/g, ' ').replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '').replace(/\s+/g, ' ').trim();
}
function decodeU(s) { return s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); }

// ---------------------------------------------------------------- lecteur DXF (ASCII)
export function parseDXF(buf) {
  let txt;
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  try { txt = new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { txt = new TextDecoder('windows-1252').decode(u8); }
  if (/^AutoCAD Binary DXF/.test(txt.slice(0, 22))) throw new Error('DXF binaire non pris en charge : enregistrez le plan en DXF ASCII ou en DWG.');
  const lines = txt.split(/\r?\n/);
  const pairs = []; for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i], 10), lines[i + 1].replace(/\s+$/, '')]);
  const raw = { layers: {}, blocks: {}, entities: [] };
  let i = 0, section = null, curBlock = null;
  function readEntity() {
    const type = pairs[i][1]; const e = { type, g: [] }; i++;
    while (i < pairs.length && pairs[i][0] !== 0) { e.g.push(pairs[i]); i++; }
    return e;
  }
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { section = pairs[i + 1] && pairs[i + 1][1]; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { section = null; i++; continue; }
    if (c === 0 && v === 'EOF') break;
    if (section === 'TABLES' && c === 0 && v === 'LAYER') {
      const e = readEntity(); let name = null, col = 7;
      for (const [k, w] of e.g) { if (k === 2) name = w; if (k === 62) col = Math.abs(parseInt(w, 10)); }
      if (name) raw.layers[name] = { color: col }; continue;
    }
    if (section === 'BLOCKS' && c === 0) {
      if (v === 'BLOCK') { const e = readEntity(); let name = '', bx = 0, by = 0; for (const [k, w] of e.g) { if (k === 2) name = w; if (k === 10) bx = +w; if (k === 20) by = +w; } curBlock = { name, base: [bx, by], ents: [] }; raw.blocks[name] = curBlock; continue; }
      if (v === 'ENDBLK') { readEntity(); curBlock = null; continue; }
      const e = readEntity(); if (curBlock) curBlock.ents.push(e); continue;
    }
    if (section === 'ENTITIES' && c === 0) { raw.entities.push(readEntity()); continue; }
    i++;
  }
  // regrouper POLYLINE + VERTEX + SEQEND
  function group(list) {
    const out = [];
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      if (e.type === 'POLYLINE') { e.vertices = []; while (k + 1 < list.length && list[k + 1].type === 'VERTEX') { e.vertices.push(list[++k]); } if (k + 1 < list.length && list[k + 1].type === 'SEQEND') k++; out.push(e); }
      else if (e.type === 'INSERT' && list[k + 1] && list[k + 1].type === 'ATTRIB') { e.attribs = []; while (k + 1 < list.length && list[k + 1].type === 'ATTRIB') e.attribs.push(list[++k]); if (k + 1 < list.length && list[k + 1].type === 'SEQEND') k++; out.push(e); }
      else if (e.type !== 'VERTEX' && e.type !== 'SEQEND') out.push(e);
    }
    return out;
  }
  raw.entities = group(raw.entities); for (const b of Object.values(raw.blocks)) b.ents = group(b.ents);
  // conversion vers une forme commune
  const conv = e => {
    const G = {}; const multi = {}; for (const [k, w] of e.g) { if (!(k in G)) G[k] = w; (multi[k] = multi[k] || []).push(w); }
    const L = G[8] || '0';
    const n = k => G[k] !== undefined ? parseFloat(G[k]) : 0;
    switch (e.type) {
      case 'LINE': return { type: 'LINE', layer: L, a: [n(10), n(20)], b: [n(11), n(21)] };
      case 'LWPOLYLINE': {
        const v = []; let cur = null;
        for (const [k, w] of e.g) { if (k === 10) { cur = { x: +w, y: 0, b: 0 }; v.push(cur); } else if (k === 20 && cur) cur.y = +w; else if (k === 42 && cur) cur.b = +w; }
        return { type: 'PL', layer: L, verts: v, closed: (parseInt(G[70] || 0, 10) & 1) === 1 };
      }
      case 'POLYLINE': {
        const fl = parseInt(G[70] || 0, 10); if (fl & (16 | 64)) return null;
        const v = (e.vertices || []).map(x => { const H = {}; for (const [k, w] of x.g) if (!(k in H)) H[k] = w; return { x: +(H[10] || 0), y: +(H[20] || 0), b: +(H[42] || 0), f: parseInt(H[70] || 0, 10) }; }).filter(x => !(x.f & 16));
        return { type: 'PL', layer: L, verts: v, closed: (fl & 1) === 1 };
      }
      case 'ARC': return { type: 'ARC', layer: L, c: [n(10), n(20)], r: n(40), a0: n(50) * Math.PI / 180, a1: n(51) * Math.PI / 180 };
      case 'CIRCLE': return { type: 'CIRCLE', layer: L, c: [n(10), n(20)], r: n(40) };
      case 'TEXT': case 'ATTRIB': {
        const h72 = parseInt(G[72] || 0, 10), v73 = parseInt(G[73] || G[74] || 0, 10);
        const useAlign = (h72 || v73) && G[11] !== undefined;
        return { type: 'TEXT', layer: L, p: useAlign ? [n(11), n(21)] : [n(10), n(20)], h: n(40), s: decodeU(G[1] || ''), rot: n(50) * Math.PI / 180, tag: e.type === 'ATTRIB' ? (G[2] || '') : '' };
      }
      case 'MTEXT': { const s = (multi[3] || []).join('') + (G[1] || ''); return { type: 'TEXT', layer: L, p: [n(10), n(20)], h: n(40), s: cleanMText(decodeU(s)), rot: G[50] !== undefined ? n(50) * Math.PI / 180 : (G[11] !== undefined ? Math.atan2(n(21), n(11)) : 0) }; }
      case 'INSERT': return { type: 'INSERT', layer: L, name: G[2], p: [n(10), n(20)], sx: G[41] !== undefined ? n(41) : 1, sy: G[42] !== undefined ? n(42) : 1, rot: n(50) * Math.PI / 180, attribs: (e.attribs || []).map(conv).filter(Boolean) };
      case 'SPLINE': {
        const fx = multi[11] || [], fy = multi[21] || [], cx = multi[10] || [], cy = multi[20] || [];
        const X = fx.length > 1 ? fx : cx, Y = fx.length > 1 ? fy : cy;
        return { type: 'PL', layer: L, verts: X.map((x, j) => ({ x: +x, y: +Y[j], b: 0 })), closed: (parseInt(G[70] || 0, 10) & 1) === 1 };
      }
      case 'POINT': return null;
      default: return null;
    }
  };
  const common = { layers: raw.layers, blocks: {}, entities: raw.entities.map(conv).filter(Boolean) };
  for (const [k, b] of Object.entries(raw.blocks)) common.blocks[k] = { base: b.base, ents: b.ents.map(conv).filter(Boolean) };
  return buildModel(common);
}

// ---------------------------------------------------------------- base libredwg (DWG) -> forme commune
export function fromLibreDwg(db) {
  const P = p => [p ? p.x : 0, p ? p.y : 0];
  const conv = e => {
    const L = e.layer || '0';
    switch (e.type) {
      case 'LINE': return { type: 'LINE', layer: L, a: P(e.startPoint), b: P(e.endPoint) };
      case 'LWPOLYLINE': return { type: 'PL', layer: L, verts: (e.vertices || []).map(v => ({ x: v.x, y: v.y, b: v.bulge || 0 })), closed: (e.flag & 1) === 1 };
      case 'POLYLINE2D': case 'POLYLINE3D': return { type: 'PL', layer: L, verts: (e.vertices || []).map(v => { const q = v.point || v; return { x: q.x, y: q.y, b: v.bulge || 0 }; }), closed: (e.flag & 1) === 1 };
      case 'ARC': return { type: 'ARC', layer: L, c: P(e.center), r: e.radius, a0: e.startAngle, a1: e.endAngle };
      case 'CIRCLE': return { type: 'CIRCLE', layer: L, c: P(e.center), r: e.radius };
      case 'TEXT': case 'ATTRIB': {
        const t = (e.text && typeof e.text === 'object') ? Object.assign({}, e.text, { tag: e.tag }) : e;
        if (e.type === 'ATTRIB' && e.mtext && typeof e.mtext.text === 'string' && e.mtext.text) return { type: 'TEXT', layer: L, p: P(e.mtext.insertionPoint), h: e.mtext.textHeight || 1, s: cleanMText(e.mtext.text), rot: e.mtext.rotation || 0, tag: e.tag };
        const al = (t.halign || t.valign) && t.endPoint && (t.endPoint.x || t.endPoint.y);
        return { type: 'TEXT', layer: L, p: al ? P(t.endPoint) : P(t.startPoint || t.insertionPoint), h: t.textHeight || 1, s: typeof t.text === 'string' ? t.text : '', rot: t.rotation || 0, tag: e.tag };
      }
      case 'MTEXT': return { type: 'TEXT', layer: L, p: P(e.insertionPoint), h: e.textHeight || 1, s: cleanMText(e.text), rot: e.rotation || (e.direction ? Math.atan2(e.direction.y, e.direction.x) : 0) };
      case 'INSERT': return { type: 'INSERT', layer: L, name: e.name, p: P(e.insertionPoint), sx: e.xScale || 1, sy: e.yScale || 1, rot: e.rotation || 0, attribs: (e.attribs || []).map(conv).filter(Boolean) };
      case 'SPLINE': { const pts = (e.fitPoints && e.fitPoints.length > 1) ? e.fitPoints : (e.controlPoints || []); return { type: 'PL', layer: L, verts: pts.map(q => ({ x: q.x, y: q.y, b: 0 })), closed: !!(e.flag & 1) }; }
      default: return null;
    }
  };
  const layers = {};
  const lt = db.tables && db.tables.LAYER && db.tables.LAYER.entries || [];
  for (const l of lt) layers[l.name] = { color: Math.abs(l.colorIndex || 7) };
  const blocks = {};
  const br = db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries || [];
  for (const b of br) blocks[b.name] = { base: P(b.basePoint), ents: (b.entities || []).map(conv).filter(Boolean) };
  return buildModel({ layers, blocks, entities: (db.entities || []).map(conv).filter(Boolean) });
}

function buildModel(c) {
  const M = emptyModel(); M.layers = Object.assign({}, c.layers);
  const touch = l => { if (!M.layers[l]) M.layers[l] = { color: 7 }; };
  function emit(e, T, layerOverride, depth) {
    const L = (e.layer === '0' && layerOverride) ? layerOverride : e.layer; touch(L);
    const tp = p => T(p);
    switch (e.type) {
      case 'LINE': M.polys.push({ l: L, pts: [tp(e.a), tp(e.b)], closed: false }); break;
      case 'PL': { if (e.verts.length < 2) break; const pts = polyWithBulges(e.verts, e.closed).map(tp); M.polys.push({ l: L, pts, closed: e.closed }); break; }
      case 'ARC': M.polys.push({ l: L, pts: arcPts(e.c[0], e.c[1], e.r, e.a0, e.a1, true).map(tp), closed: false }); break;
      case 'CIRCLE': { const c0 = tp(e.c), c1 = tp([e.c[0] + e.r, e.c[1]]); M.circles.push({ l: L, x: c0[0], y: c0[1], r: Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) }); break; }
      case 'TEXT': { if (!e.s) break; const p0 = tp(e.p), p1 = tp([e.p[0] + Math.cos(e.rot), e.p[1] + Math.sin(e.rot)]), ph = tp([e.p[0], e.p[1] + e.h]); M.texts.push({ l: L, x: p0[0], y: p0[1], h: Math.hypot(ph[0] - p0[0], ph[1] - p0[1]), s: String(e.s), rot: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), tag: e.tag || '' }); break; }
      case 'INSERT': {
        if (depth > 8) break; const b = c.blocks[e.name];
        if (b) {
          const cs = Math.cos(e.rot), sn = Math.sin(e.rot);
          const T2 = p => { const x = (p[0] - b.base[0]) * e.sx, y = (p[1] - b.base[1]) * e.sy; return T([e.p[0] + x * cs - y * sn, e.p[1] + x * sn + y * cs]); };
          for (const x of b.ents) emit(x, T2, L, depth + 1);
        }
        for (const a of e.attribs || []) emit(a, T, L, depth + 1);
        if ((e.attribs || []).length) { const q = T(e.p), at = {}; for (const a of e.attribs) if (a.tag) at[String(a.tag).toUpperCase()] = a.s; M.points.push({ x: q[0], y: q[1], a: at }); }
        break;
      }
    }
  }
  const I = p => [p[0], p[1]];
  for (const e of c.entities) emit(e, I, null, 0);
  // doublons (attributs présents à la fois dans le bloc et à part)
  const seen = new Set(); M.texts = M.texts.filter(t => { const k = t.l + '|' + t.s + '|' + t.x.toFixed(3) + '|' + t.y.toFixed(3); if (seen.has(k)) return false; seen.add(k); return true; });
  return M;
}

export function extents(M, layers) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const ok = l => !layers || layers.has(l);
  for (const p of M.polys) if (ok(p.l)) for (const q of p.pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  for (const c of M.circles) if (ok(c.l)) { x0 = Math.min(x0, c.x - c.r); x1 = Math.max(x1, c.x + c.r); y0 = Math.min(y0, c.y - c.r); y1 = Math.max(y1, c.y + c.r); }
  if (!isFinite(x0)) for (const t of M.texts) if (ok(t.l)) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
  return isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, 100, 100];
}

// Suppression des valeurs aberrantes (entités isolées à des km) pour un cadrage utile
export function robustExtents(M) {
  const xs = [], ys = [];
  for (const p of M.polys) for (const q of p.pts) { xs.push(q[0]); ys.push(q[1]); }
  if (xs.length < 20) return extents(M);
  xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
  const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.floor(f * (a.length - 1))))];
  const x0 = q(xs, .01), x1 = q(xs, .99), y0 = q(ys, .01), y1 = q(ys, .99), w = Math.max(x1 - x0, y1 - y0) * 0.08;
  return [x0 - w, y0 - w, x1 + w, y1 + w];
}

// ---------------------------------------------------------------- devinette des calques
export function guessLayers(M) {
  const names = Object.keys(M.layers);
  const has = l => M.polys.some(p => p.l === l);
  const lots = names.filter(n => has(n) && /(^|[^A-Z])(LOT|LOTS|PARC|PARCEL|PARCELLE|PARCELLES|PARCELLAIRE|MORCEL)/i.test(n) && !/ILOT|ÎLOT|NUM|NOM|TEXT|TXT|COT|SURF|SUPERF|NON APPROUV|ANCIEN/i.test(n));
  const ilots = names.filter(n => has(n) && /ILOT|ÎLOT|BLOC/i.test(n) && !/NUM|NOM|TEXT|TXT|SURF|SUPERF|COTAT|ANCIEN/i.test(n));
  return { lots: lots.length ? lots : names.filter(has), ilots };
}

// Rôles des calques de textes : numéros de lots, d'îlots, identifiant de parcelle, sections
export function guessTextRoles(M) {
  const by = {}; for (const t of M.texts) { const b = by[t.l] || (by[t.l] = { n: 0, num: 0 }); b.n++; if (/^[A-Za-z]?\d+[A-Za-z]?$/.test(t.s.trim())) b.num++; }
  const EXCL = /SURF|SUPERF|COTAT|COTE|POINT|SOMMET|EQUIP|ÉQUIP|QUARTIER|TOPO|MAT|ALT|COD|CROIS|CARTOUCHE|CADRE|ANNOT/i;
  const pick = (re, bonus, excl) => Object.entries(by).filter(([l, b]) => re.test(l) && !EXCL.test(l) && (!excl || !excl.test(l)) && b.num >= 3).map(([l, b]) => [l, b.num * (bonus && bonus.test(l) ? 1.5 : 1)]).sort((a, b) => b[1] - a[1]);
  const lot = pick(/LOT|PARC|NUM|NOM/i, /LOT/i, /ILOT|ÎLOT|PARCEL|SECTION/i), ilot = pick(/ILOT|ÎLOT/i), id = pick(/PARCEL/i), sec = Object.keys(by).filter(l => /SECTION/i.test(l));
  return { lot: lot.length ? [lot[0][0]] : [], ilot: ilot.length ? [ilot[0][0]] : [], id: id.length ? [id[0][0]] : [], sectionTxt: sec, sectionLim: Object.keys(M.layers).filter(l => /SECTION/i.test(l) && M.polys.some(p => p.l === l)) };
}

// ---------------------------------------------------------------- index spatial des segments
export function segIndex(M, layerSet, closeOpen) {
  // closeOpen : ferme les polylignes ouvertes de 3 sommets et plus (contours de lots tracés sans « clore »)
  const segs = [];
  for (const p of M.polys) {
    if (!layerSet.has(p.l)) continue;
    const n = p.pts.length, m = (p.closed || (closeOpen && closeOpen.has(p.l) && n >= 3)) ? n : n - 1;
    for (let i = 0; i < m; i++) { const a = p.pts[i], b = p.pts[(i + 1) % n]; if (a[0] !== b[0] || a[1] !== b[1]) segs.push([a[0], a[1], b[0], b[1]]); }
  }
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of segs) { x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]); y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]); }
  const cell = Math.max(5, Math.sqrt(((x1 - x0) * (y1 - y0)) / Math.max(1, segs.length)) * 2 || 10);
  const grid = new Map();
  segs.forEach((s, k) => {
    const ia = Math.floor(Math.min(s[0], s[2]) / cell), ib = Math.floor(Math.max(s[0], s[2]) / cell), ja = Math.floor(Math.min(s[1], s[3]) / cell), jb = Math.floor(Math.max(s[1], s[3]) / cell);
    if ((ib - ia + 1) * (jb - ja + 1) > 4000) { const key = 'big'; (grid.get(key) || grid.set(key, []).get(key)).push(k); return; }
    for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) { const key = i + ',' + j; let a = grid.get(key); if (!a) grid.set(key, a = []); a.push(k); }
  });
  return {
    segs, cell, query(bx0, by0, bx1, by1) {
      const seen = new Set(), out = [];
      const add = k => { if (seen.has(k)) return; seen.add(k); const s = segs[k]; if (Math.max(s[0], s[2]) < bx0 || Math.min(s[0], s[2]) > bx1 || Math.max(s[1], s[3]) < by0 || Math.min(s[1], s[3]) > by1) return; out.push(s); };
      const ia = Math.floor(bx0 / cell), ib = Math.floor(bx1 / cell), ja = Math.floor(by0 / cell), jb = Math.floor(by1 / cell);
      if ((ib - ia + 1) * (jb - ja + 1) > 250000) { segs.forEach((s, k) => add(k)); return out; }
      for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) { const a = grid.get(i + ',' + j); if (a) for (const k of a) add(k); }
      const big = grid.get('big'); if (big) for (const k of big) add(k);
      return out;
    }
  };
}

// ---------------------------------------------------------------- graphe planaire et faces
const EPS = 0.002;  // tolérance de croisement (m)
const SNAP = 0.004; // fusion des sommets (m)
export function buildGraph(segs) {
  // 1. découpe aux intersections (grille : chaque paire n'est testée que dans sa première case commune)
  const n = segs.length, cuts = segs.map(() => [0, 1]);
  const lens = segs.map(s => Math.hypot(s[2] - s[0], s[3] - s[1])).sort((p, q) => p - q);
  const cell = Math.max(0.5, (lens[Math.floor(lens.length / 2)] || 1) * 2);
  const G = new Map(), rng = new Array(n), big = [];
  segs.forEach((s, k) => {
    const ia = Math.floor((Math.min(s[0], s[2]) - EPS) / cell), ib = Math.floor((Math.max(s[0], s[2]) + EPS) / cell), ja = Math.floor((Math.min(s[1], s[3]) - EPS) / cell), jb = Math.floor((Math.max(s[1], s[3]) + EPS) / cell);
    rng[k] = [ia, ib, ja, jb];
    if ((ib - ia + 1) * (jb - ja + 1) > 4096) { big.push(k); return; }
    for (let i = ia; i <= ib; i++) for (let j = ja; j <= jb; j++) { const key = i + ',' + j; let a = G.get(key); if (!a) G.set(key, a = []); a.push(k); }
  });
  function test(i, j) {
    const s = segs[i], t = segs[j];
    const rx = s[2] - s[0], ry = s[3] - s[1], qx = t[2] - t[0], qy = t[3] - t[1];
    const ls = Math.hypot(rx, ry), lt = Math.hypot(qx, qy); if (ls < 1e-9 || lt < 1e-9) return;
    if (Math.max(s[0], s[2]) + EPS < Math.min(t[0], t[2]) || Math.max(t[0], t[2]) + EPS < Math.min(s[0], s[2]) || Math.max(s[1], s[3]) + EPS < Math.min(t[1], t[3]) || Math.max(t[1], t[3]) + EPS < Math.min(s[1], s[3])) return;
    const den = rx * qy - ry * qx, wx = t[0] - s[0], wy = t[1] - s[1];
    if (Math.abs(den) / (ls * lt) > 1e-9) {
      const ts = (wx * qy - wy * qx) / den, tt = (wx * ry - wy * rx) / den, es = EPS / ls, et = EPS / lt;
      if (ts > -es && ts < 1 + es && tt > -et && tt < 1 + et) { cuts[i].push(Math.min(1, Math.max(0, ts))); cuts[j].push(Math.min(1, Math.max(0, tt))); }
    } else {
      const dist = Math.abs(wx * ry - wy * rx) / ls; if (dist > EPS) return;
      for (const [P, Q, k, L, R] of [[t, s, i, ls, [rx, ry]], [s, t, j, lt, [qx, qy]]]) {
        for (const e of [[P[0], P[1]], [P[2], P[3]]]) { const tt2 = ((e[0] - Q[0]) * R[0] + (e[1] - Q[1]) * R[1]) / (L * L); if (tt2 > 0 && tt2 < 1) cuts[k].push(tt2); }
      }
    }
  }
  for (const [key, a] of G) {
    const [ci, cj] = key.split(',').map(Number);
    for (let u = 0; u < a.length; u++) for (let v = u + 1; v < a.length; v++) {
      const i = a[u], j = a[v], ri = rng[i], rj = rng[j];
      if (Math.max(ri[0], rj[0]) !== ci || Math.max(ri[2], rj[2]) !== cj) continue; // paire déjà vue dans une case précédente
      test(i, j);
    }
  }
  for (const i of big) for (let j = 0; j < n; j++) if (j !== i && !(big.includes(j) && j < i)) test(i, j);
  // 2. sommets fusionnés
  const nodes = [], nmap = new Map();
  const nodeId = (x, y) => {
    const gx = Math.round(x / SNAP), gy = Math.round(y / SNAP);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const id = nmap.get((gx + dx) + ',' + (gy + dy)); if (id !== undefined && Math.hypot(nodes[id][0] - x, nodes[id][1] - y) <= SNAP * 1.5) return id; }
    const id = nodes.length; nodes.push([x, y]); nmap.set(gx + ',' + gy, id); return id;
  };
  const edges = new Map();
  segs.forEach((s, k) => {
    const c = [...new Set(cuts[k].map(v => Math.round(v * 1e9) / 1e9))].sort((p, q) => p - q);
    let prev = nodeId(s[0], s[1]);
    for (let m = 1; m < c.length; m++) {
      const x = s[0] + (s[2] - s[0]) * c[m], y = s[1] + (s[3] - s[1]) * c[m];
      const id = c[m] === 1 ? nodeId(s[2], s[3]) : nodeId(x, y);
      if (id !== prev) { const key = prev < id ? prev + '-' + id : id + '-' + prev; if (!edges.has(key)) edges.set(key, [Math.min(prev, id), Math.max(prev, id)]); }
      prev = id;
    }
  });
  // 3. élagage des culs-de-sac
  const adj = nodes.map(() => new Set());
  for (const [a, b] of edges.values()) { adj[a].add(b); adj[b].add(a); }
  const stack = []; adj.forEach((s, k) => { if (s.size === 1) stack.push(k); });
  while (stack.length) { const k = stack.pop(); if (adj[k].size !== 1) continue; const [o] = adj[k]; adj[k].delete(o); adj[o].delete(k); if (adj[o].size === 1) stack.push(o); }
  // 4. demi-arêtes triées par angle
  const out = adj.map((s, k) => [...s].map(o => ({ to: o, ang: Math.atan2(nodes[o][1] - nodes[k][1], nodes[o][0] - nodes[k][0]) })).sort((p, q) => p.ang - q.ang));
  return { nodes, out };
}
function traceFace(g, u, v) {
  // parcours face à gauche (virage le plus à gauche)
  const start = u + '>' + v, poly = [u], used = [start];
  let a = u, b = v;
  for (let step = 0; step < 100000; step++) {
    const lst = g.out[b]; const k = lst.findIndex(e => e.to === a); if (k < 0) return null;
    const nx = lst[(k - 1 + lst.length) % lst.length].to;
    a = b; b = nx; const key = a + '>' + b;
    if (key === start) return { ids: poly, hes: used };
    poly.push(a); used.push(key);
  }
  return null;
}
function areaOf(P) { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; }
export function polyArea(P) { return areaOf(P); }
export function pointIn(P, x, y) {
  let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c;
}
function faceAt(g, px, py) {
  // rayon horizontal vers +x : arête la plus proche
  let best = null, bd = Infinity;
  g.out.forEach((lst, a) => {
    for (const e of lst) {
      const b = e.to; if (b < a) continue;
      const A = g.nodes[a], B = g.nodes[b];
      if ((A[1] > py) === (B[1] > py)) continue;
      const x = A[0] + (py - A[1]) * (B[0] - A[0]) / (B[1] - A[1]);
      if (x > px && x - px < bd) { bd = x - px; best = [a, b]; }
    }
  });
  if (!best) return null;
  let [a, b] = best; const A = g.nodes[a], B = g.nodes[b];
  if ((B[0] - A[0]) * (py - A[1]) - (B[1] - A[1]) * (px - A[0]) < 0) [a, b] = [b, a];
  const f = traceFace(g, a, b); if (!f) return null;
  const P = f.ids.map(k => g.nodes[k]);
  if (areaOf(P) <= 0 || !pointIn(P, px, py)) return null;
  return f;
}
function simplify(P) {
  // supprime sommets doublons et colinéaires (écart < 1 mm)
  let Q = P.slice(), changed = true;
  while (changed && Q.length > 3) {
    changed = false;
    for (let i = 0; i < Q.length && Q.length > 3; i++) {
      const a = Q[(i - 1 + Q.length) % Q.length], b = Q[i], c = Q[(i + 1) % Q.length];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const d = L < 1e-9 ? 0 : Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L;
      const along = ((b[0] - a[0]) * (c[0] - a[0]) + (b[1] - a[1]) * (c[1] - a[1])) / (L * L || 1);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.001 || (d < 0.001 && along > 0 && along < 1)) { Q.splice(i, 1); changed = true; i--; }
    }
  }
  return Q;
}
// Toutes les faces fermées d'un graphe (polygones bornés, sens trigonométrique)
export function allFaces(g, minArea = 0.01) {
  const seen = new Set(), out = [];
  g.out.forEach((lst, a) => {
    for (const e of lst) {
      const key = a + '>' + e.to; if (seen.has(key)) continue;
      const f = traceFace(g, a, e.to); if (!f) { seen.add(key); continue; }
      f.hes.forEach(h => seen.add(h));
      const P = f.ids.map(k => g.nodes[k]); const A = areaOf(P);
      if (A > minArea) out.push({ poly: simplify(P.map(p => [p[0], p[1]])), ids: f.ids, area: A });
    }
  });
  return out;
}
// Faces contenant chacun des points (même graphe) ; fusion si plusieurs
export function findParcel(idx, points) {
  let R = 40;
  for (let tries = 0; tries < 8; tries++, R *= 2.2) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of points) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const segs = idx.query(x0 - R, y0 - R, x1 + R, y1 + R);
    if (segs.length < 3) continue;
    if (segs.length > 60000) break;
    const g = buildGraph(segs);
    const faces = points.map(([x, y]) => faceAt(g, x, y));
    if (faces.some(f => !f)) continue;
    // la face doit être entièrement dans la fenêtre (sinon elle peut être tronquée)
    let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity;
    for (const f of faces) for (const k of f.ids) { const p = g.nodes[k]; fx0 = Math.min(fx0, p[0]); fx1 = Math.max(fx1, p[0]); fy0 = Math.min(fy0, p[1]); fy1 = Math.max(fy1, p[1]); }
    if (fx0 < x0 - R * 0.98 || fx1 > x1 + R * 0.98 || fy0 < y0 - R * 0.98 || fy1 > y1 + R * 0.98) continue;
    // fusion par annulation des arêtes communes
    const keys = new Set(); faces.forEach(f => f.hes.forEach(h => keys.add(h)));
    const uniq = [...new Set(faces.map(f => f.hes.join('|')))];
    const bd = [];
    for (const h of keys) { const [a, b] = h.split('>'); if (!keys.has(b + '>' + a)) bd.push([+a, +b]); }
    const nextOf = new Map(); for (const [a, b] of bd) { if (nextOf.has(a)) return { error: 'Les lots choisis ne forment pas une seule parcelle (ils se touchent par un seul point).' }; nextOf.set(a, b); }
    const s0 = bd[0][0]; const ring = [s0]; let c = nextOf.get(s0);
    while (c !== s0 && ring.length <= bd.length) { ring.push(c); c = nextOf.get(c); }
    if (ring.length !== bd.length) return { error: 'Les lots choisis ne sont pas contigus.' };
    const P = simplify(ring.map(k => [g.nodes[k][0], g.nodes[k][1]]));
    return { poly: P, count: uniq.length };
  }
  return { error: 'Aucune parcelle fermée trouvée à cet endroit. Vérifiez que les calques des lots sont cochés et que les contours sont fermés.' };
}

// Point intérieur garanti (pour chercher l'îlot autour d'une parcelle)
export function interiorPoint(P) {
  let cx = 0, cy = 0; const A = areaOf(P);
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], k = p[0] * q[1] - q[0] * p[1]; cx += (p[0] + q[0]) * k; cy += (p[1] + q[1]) * k; }
  cx /= 6 * A; cy /= 6 * A; if (pointIn(P, cx, cy)) return [cx, cy];
  // balayage horizontal au milieu
  const ys = P.map(p => p[1]).sort((a, b) => a - b), y = (ys[0] + ys[ys.length - 1]) / 2 + 1e-4, xs = [];
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
  xs.sort((a, b) => a - b); return [(xs[0] + xs[1]) / 2, y];
}

// Textes à l'intérieur d'un polygone
export function textsInside(M, P, layerFilter) {
  return M.texts.filter(t => (!layerFilter || layerFilter(t.l)) && pointIn(P, t.x + Math.cos(t.rot) * t.h * 0.3 * t.s.length, t.y + Math.sin(t.rot) * t.h * 0.3 * t.s.length + t.h * 0.4));
}
export function guessNumber(texts) {
  const c = texts.map(t => t.s.replace(/^\s*(lot|ilot|îlot|n°|no)\s*[:.]?\s*/i, '').trim()).filter(s => /^[A-Za-z]?\d+[A-Za-z]?(\s*(&|-|\/)\s*\d+)*$/.test(s));
  const u = [...new Set(c)]; u.sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0));
  return u.join('&');
}

// ---------------------------------------------------------------- ordre des sommets et calculs
// Sens horaire, départ au sommet le plus au nord (comme les dossiers du Cadastre)
export function orderCW(P, start) {
  let Q = P.map(p => [p[0], p[1]]); // pleine précision : les calculs du Cadastre ne partent pas des valeurs arrondies
  if (areaOf(Q) > 0) Q.reverse();
  let k = 0;
  if (start === undefined) { for (let i = 1; i < Q.length; i++) if (Q[i][1] > Q[k][1] + 0.0005 || (Math.abs(Q[i][1] - Q[k][1]) <= 0.0005 && Q[i][0] > Q[k][0])) k = i; }
  else k = ((start % Q.length) + Q.length) % Q.length;
  return Q.slice(k).concat(Q.slice(0, k));
}
export function gis(a, b) { // gisement en grades, depuis le nord, sens horaire
  let g = Math.atan2(b[0] - a[0], b[1] - a[1]) * 200 / Math.PI; if (g < 0) g += 400; return g;
}
export function compute(P) {
  const n = P.length, D = [], Gm = [], A = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; D.push(Math.hypot(b[0] - a[0], b[1] - a[1])); Gm.push(gis(a, b)); }
  for (let i = 0; i < n; i++) { const prev = P[(i - 1 + n) % n], cur = P[i], next = P[(i + 1) % n]; let x = gis(cur, prev) - gis(cur, next); x = ((x % 400) + 400) % 400; A.push(x); }
  const S = Math.abs(areaOf(P));
  const m2 = Math.round(S); const ha = Math.floor(m2 / 10000), a = Math.floor((m2 % 10000) / 100), ca = m2 % 100;
  const sumA = A.reduce((s, v) => s + v, 0), theo = (n - 2) * 200;
  return { dist: D, gis: Gm, ang: A, surface: S, ha, a, ca, perim: D.reduce((s, v) => s + v, 0), angClosure: sumA - theo };
}
export const pad2 = v => String(v).padStart(2, '0');

// ---------------------------------------------------------------- RTF
const rtfEsc = s => String(s == null ? '' : s).replace(/[\\{}]/g, m => '\\' + m).replace(/[\u0080-\uffff]/g, ch => { const c = ch.charCodeAt(0); return '\\u' + (c > 32767 ? c - 65536 : c) + '?'; }).replace(/\n/g, '\\line ').replace(/\t/g, '\\tab ');
const RTF_HEAD = '{\\rtf1\\ansi\\ansicpg1252\\deff0\\deflang1036{\\fonttbl{\\f0\\froman\\fcharset0 Times New Roman;}{\\f1\\fswiss\\fcharset0 Arial;}{\\f2\\froman\\fcharset0 Bookman Old Style;}}\n{\\colortbl;\\red0\\green0\\blue0;}\n\\paperw11907\\paperh16840\\margl1134\\margr1134\\margt1134\\margb1134\\widowctrl\\f1\\fs20\n';
function par(text, o = {}) {
  const al = o.align === 'c' ? '\\qc' : o.align === 'r' ? '\\qr' : '\\ql';
  const fmt = (o.font != null ? '\\f' + o.font : '') + (o.size ? '\\fs' + Math.round(o.size * 2) : '') + (o.b ? '\\b' : '') + (o.i ? '\\i' : '') + (o.ul === 2 ? '\\uldb' : o.ul ? '\\ul' : '');
  const sp = (o.sb ? '\\sb' + o.sb : '') + (o.sa ? '\\sa' + o.sa : '') + (o.li ? '\\li' + o.li : '') + (o.tabs ? o.tabs.map(t => '\\tx' + t).join('') : '');
  return '\\pard\\plain' + al + sp + '{' + fmt + ' ' + text + '}\\par\n';
}
function cells(widths, contents, o = {}) {
  // une ligne de tableau ; widths en twips ; contents : chaînes RTF déjà échappées
  const brd = o.border === false ? '' : '\\clbrdrt\\brdrs\\brdrw10\\clbrdrl\\brdrs\\brdrw10\\clbrdrb\\brdrs\\brdrw10\\clbrdrr\\brdrs\\brdrw10';
  let x = 0, s = '\\trowd\\trgaph70' + (o.center ? '\\trqc' : '') + (o.height ? '\\trrh' + o.height : '') + '\n';
  widths.forEach((w, k) => { x += w; s += (o.vc ? '\\clvertalc' : '') + ((o.cellBorders && o.cellBorders[k] === false) ? '' : brd) + '\\cellx' + x + '\n'; });
  contents.forEach((c, k) => { const al = (o.aligns && o.aligns[k]) || o.align || 'c'; s += '\\pard\\intbl' + (al === 'c' ? '\\qc' : al === 'r' ? '\\qr' : '\\ql') + '{' + (o.fmt || '') + ' ' + c + '}\\cell\n'; });
  return s + '\\row\n';
}
const E = rtfEsc;
function headerBlock(d, opts = {}) {
  // en-tête en deux colonnes (modèles TABLEAU et RETOUR)
  const left = ['REPUBLIQUE DE COTE D\u2019IVOIRE', '', 'MINISTERE DE L\u2019ECONOMIE', 'ET DES FINANCES', 'DIRECTION DES IMPOTS'].map(E).join('\\line ') + '\\line {\\b\\fs22 DIRECTION DU CADASTRE}';
  const dem = d.demandeurs.length ? d.demandeurs : [''];
  const right = [
    'Centre\u00a0: ' + d.centre,
    'Ilot\u00a0: ' + (opts.noIlot ? '' : d.ilot) + '\t\tLot\u00a0: ' + d.lot,
    'Morcellement de TF\u00a0: ' + d.tf,
    'Section\u00a0: ' + d.section,
    'Livre Foncier\u00a0: ' + d.livre,
    'C\u00e9dant\u00a0:\t' + d.cedant,
  ].map(E).join('\\line ') + '\\line ' + E('Demandeur\u00a0: ' + dem[0]) + dem.slice(1).map(x => '\\line \\tab ' + E(x)).join('');
  return cells([4100, 5539], ['{\\fs17 ' + left + '}', '{\\fs17 ' + right + '}'], { border: false, aligns: ['c', 'l'], fmt: '\\f1' });
}
function titleRTF(t) { return par(E(t), { align: 'c', font: 2, size: 14, b: true, ul: 1, sb: 360, sa: 360 }); }

export function rtfTableau(d) {
  const P = d.bornes; let s = RTF_HEAD + headerBlock(d) + par('', {}) + par('', {}) + titleRTF('TABLEAU DE COORDONNEES') + par('', {});
  const W = [1400, 2100, 2100, 2100];
  s += cells(W, ['{\\b Bornes}', '{\\b X}', '{\\b Y}', '{\\b Observations}'], { center: true, fmt: '\\f0\\fs22' });
  P.forEach(b => { s += cells(W, [E(b.nom), f3(b.x), f3(b.y), E(b.obs || '')], { center: true, fmt: '\\f0\\fs22' }); });
  return s + par('') + '}';
}
export function rtfRetour(d) {
  const P = d.bornes, C = d.calc, n = P.length;
  let s = RTF_HEAD + headerBlock(d, { noIlot: true }) + par('') + titleRTF('CALCUL RETOUR');
  const W = [800, 900, 1500, 1500, 1200, 1350, 1350]; const tot = W.reduce((a, b) => a + b, 0);
  const F = '\\f0\\fs17';
  s += cells([tot - 2200, 2200], ['CALCUL DE SURFACE', ''], { center: true, fmt: F, aligns: ['l', 'c'], height: 500, vc: true });
  s += cells([1600, 1900, 2900, 2200], ['ILOT\u00a0:' + d.ilot, 'LOT\u00a0: ' + d.lot, 'SURFACE\u00a0: ' + f3(C.surface) + ' m\u00b2', pad2(C.ha) + ' Ha ' + pad2(C.a) + ' A ' + pad2(C.ca) + ' Ca'].map(E), { center: true, fmt: F, height: 500, vc: true });
  s += cells([W[0] + W[1] + W[2] + W[3], W[4] + W[5] + W[6]], ['COORDONNEES', 'CALCUL RETOUR'], { center: true, fmt: F, height: 500, vc: true });
  s += cells(W, ['POINT', 'BORNE', 'X', 'Y', 'ANGLES', 'DISTANCES', 'GISEMENTS'], { center: true, fmt: F, height: 500, vc: true });
  for (let i = 0; i <= n; i++) {
    const b = P[i % n], first = i === 0, last = i === n;
    const dist = first ? '' : f3(C.dist[i - 1]), g = first ? '' : f3(C.gis[i - 1]);
    s += cells(W, [E(b.mat || ''), E(b.nom), last ? '' : f3(b.x), last ? '' : f3(b.y), last ? '' : f3(C.ang[i]), dist, g], { center: true, fmt: F, height: 560, vc: true });
  }
  return s + par('') + '}';
}
export function rtfRapport(d) {
  let s = RTF_HEAD;
  s += cells([4800, 4839], [E('MINISTERE DE L\u2019ECONOMIE') + '\\line ' + E('DIRECTION DES IMPOTS') + '\\line {\\b\\fs22 DIRECTION DU CADASTRE}', E('REPUBLIQUE DE COTE D\u2019IVOIRE')], { border: false, aligns: ['c', 'r'], fmt: '\\f1\\fs17' });
  s += par('') + par('') + par(E('RAPPORT DU GEOMETRE'), { align: 'c', font: 2, size: 14, b: true, ul: 1, sa: 360 });
  const T = '\\f0\\fs20';
  const line = (a, b) => par(E(a) + (b != null ? '\\tab ' + E(b) : ''), { font: 0, size: 10, tabs: [3600, 5200] });
  s += par(E('Livre Foncier\u00a0: ' + d.livre) + '\\tab ' + E('Centre\u00a0: ' + d.centre), { font: 0, size: 10, tabs: [3900] });
  s += par(E('Lotissement\u00a0: ' + d.lotissement) + '\\tab ' + E('Ilot\u00a0: ' + d.ilot) + '\\tab ' + E('Lot\u00a0: ' + d.lot), { font: 0, size: 10, tabs: [3900, 5600] });
  s += par(E('Morcellement de TF\u00a0: ' + d.tf) + '\\tab ' + E('Section\u00a0: ' + d.section), { font: 0, size: 10, tabs: [3900] });
  s += par('') + par('');
  s += par(E('Date de bornage fait sur le terrain par le G\u00e9om\u00e8tre') + '\\tab ' + E(': ' + frDate(d.dateBornage)), { font: 0, size: 10, tabs: [4400] });
  s += par(E('Date de consultation des documents cadastraux') + '\\tab ' + E(': ' + frDate(d.dateConsult)), { font: 0, size: 10, tabs: [4400] });
  s += par('');
  const dots = (lab, v) => par(E(lab) + ' ' + E(v ? v : '................  n\u00e9ant  ................'), { font: 0, size: 10 });
  s += par(E('DOCUMENTS DE BASE UTILISES'), { font: 0, size: 11, b: true });
  s += par('{\\b ' + E('CADASTRE') + '} ' + E(':'), { font: 0, size: 11 });
  s += par(E('N\u00b0 de la section du plan\u00a0: ' + (d.docs.cadSection || '')), { font: 0, size: 10 });
  s += par(E('N\u00b0 du dossier ' + (d.docs.cadDossier || '......................................................')), { font: 0, size: 10 });
  s += par('{\\b ' + E('SERVICE DE LA TOPOGRAPHIE\u00a0:') + '}', { font: 0, size: 11 });
  s += dots('Projet\u00a0:', d.docs.topoProjet); s += dots('N\u00b0 du dossier\u00a0:', d.docs.topoDossier);
  s += par('{\\b ' + E('BNETD') + '} :', { font: 0, size: 11 });
  s += dots('Document utilis\u00e9', d.docs.bnetd);
  s += par('') + par('{\\b ' + E('GEOMETRE PRIVE') + '}', { font: 0, size: 11 });
  s += par(E('Nom du cabinet : ' + (d.docs.cabinet || '')), { font: 0, size: 10 });
  s += dots('Document utilis\u00e9', d.docs.cabinetDoc);
  s += par('');
  s += par('{\\b ' + E('AUTRES') + '} ' + E(': ' + (d.docs.autres || '............. n\u00e9ant .............')), { font: 0, size: 10 });
  s += par(E('LES COORDONNEES SONT CELLES DU SYSTEME ' + (d.systeme || 'WGS84')), { font: 0, size: 10, b: true });
  s += par(E('COORDONNEES DES SOMMETS DE L\u2019ILOT UTILISE OU POLYGONATION'), { font: 0, size: 10, b: true, i: true });
  s += par('') + par(E('ILOT N\u00b0 ' + d.ilot), { align: 'c', font: 0, size: 11, b: true, i: true, sa: 240 });
  const W = [1300, 2100, 2100];
  s += cells(W, ['{\\b Bornes}', '{\\b X}', '{\\b Y}'], { center: true, fmt: T });
  (d.ilotBornes || []).forEach(b => { s += cells(W, [E(b.nom), f3(b.x), f3(b.y)], { center: true, fmt: T }); });
  if (!(d.ilotBornes || []).length) s += par(E('(Sommets de l\u2019\u00eelot non d\u00e9finis)'), { align: 'c', font: 0, size: 10, i: true });
  return s + par('') + '}';
}
export function rtfDossier(d) {
  let s = RTF_HEAD;
  s += cells([4800, 4839], [E('MINISTERE DE L\u2019ECONOMIE ET DES FINANCES') + '\\line \\line ' + E('DIRECTION GENERALE DES IMPOTS') + '\\line \\line ' + E('DIRECTION DU CADASTRE'), E('REPUBLIQUE DE COTE D\u2019IVOIRE') + '\\line \\line ' + E('Union \u2013 Discipline - Travail')], { border: false, aligns: ['c', 'c'], fmt: '\\f1\\fs17' });
  s += par('') + par('') + par('') + par('') + par('');
  s += '\\trowd\\trgaph200\\trqc\\trrh2600\\clvertalc\\clbrdrt\\brdrs\\brdrw60\\clbrdrl\\brdrs\\brdrw60\\clbrdrb\\brdrs\\brdrw60\\clbrdrr\\brdrs\\brdrw60\\cellx6600\n\\pard\\intbl\\qc{\\f1\\fs90\\b DOSSIER DE\\line CALCULS}\\cell\n\\row\n';
  s += par('') + par('') + par('') + par('') + par('');
  s += par(E('DOSSIER TECHNIQUE DE ' + (d.nature || 'MORCELLEMENT')), { align: 'c', font: 1, size: 20, b: true, ul: 2 });
  s += par('') + par('') + par('') + par('') + par('');
  s += par(E('CENTRE\u00a0: ' + d.centre), { font: 1, size: 14, sa: 160 });
  s += par(E('Ilot\u00a0:  ' + d.ilot) + '\\tab ' + E('Lot\u00a0: ' + d.lot), { font: 1, size: 14, tabs: [2800], sa: 160 });
  const dem = d.demandeurs.length ? d.demandeurs : [''];
  s += par(E('Demandeur : ' + dem[0]), { font: 1, size: 14, b: true });
  dem.slice(1).forEach(x => { s += par(E(x), { font: 1, size: 14, b: true, li: 1880 }); });
  return s + '}';
}
export function frDate(iso) { if (!iso) return ''; const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? m[3] + '/' + m[2] + '/' + m[1] : iso; }

// ---------------------------------------------------------------- calque (mise en page du modèle, unités : cm)
function clipSeg(a, b, x0, y0, x1, y1) { // Liang–Barsky
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1];
  const p = [-dx, dx, -dy, dy], q = [a[0] - x0, x1 - a[0], a[1] - y0, y1 - a[1]];
  for (let i = 0; i < 4; i++) { if (p[i] === 0) { if (q[i] < 0) return null; } else { const r = q[i] / p[i]; if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } } }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}
const readable = a => { let x = ((a % TAU) + TAU) % TAU; if (x > Math.PI / 2 && x <= 3 * Math.PI / 2) x -= Math.PI; return x; };
const SCALES = [100, 200, 250, 500, 1000, 1250, 2000, 2500, 5000, 10000];

export function buildCalque(d, M, opts) {
  // opts : { layersPlan:Set, layersSit:Set, ilotTextFilter:fn, lotTextFilter:fn }
  const ents = []; // {k:'line'|'pl'|'circle'|'text', l, ...}
  const L = (l, a, b) => ents.push({ k: 'line', l, a, b });
  const PL = (l, pts, closed) => ents.push({ k: 'pl', l, pts, closed });
  const T = (l, x, y, h, s, o = {}) => ents.push({ k: 'text', l, x, y, h, s: String(s), rot: o.rot || 0, al: o.al || 'l', w: o.w || 1 });
  const C = (l, x, y, r) => ents.push({ k: 'circle', l, x, y, r });
  const P = d.bornes.map(b => [b.x, b.y]), n = P.length, Cc = d.calc;
  // ---- cadres
  PL('CADRES', [[0, 28.71], [0, 33.71], [34.46, 33.71], [34.46, 28.71]], true);
  T('RENSEIGNEMENTS', 17.23, 31.21, 1.6, ('LOT ' + d.lot).toUpperCase(), { al: 'm' });
  PL('CADRES', [[0, 0], [0, 27.71], [21.01, 27.71], [21.01, 0]], true);
  PL('CADRES', [[1, 0.5], [1, 22.8], [20.05, 22.8], [20.05, 0.5]], true);
  PL('CADRES', [[1, 16.5], [1, 22.8], [8, 22.8], [8, 16.5]], true);
  PL('CADRES', [[1, 15.8], [1, 16.5], [8, 16.5], [8, 15.8]], true);
  L('CADRES', [3.27, 26.34], [4.27, 26.34]); L('CADRES', [2.75, 25.59], [4.75, 25.59]); L('CADRES', [12.13, 23.03], [20.18, 23.03]);
  // flèche du nord
  PL('CADRES', [[10.34, 19.55], [10.5, 20.21], [10.67, 19.55]], false); L('CADRES', [10.5, 18.24], [10.5, 20.21]);
  PL('CADRES', [[10.34, 18.33], [10.67, 18.33], [10.67, 18.24], [10.34, 18.24]], true); T('RENSEIGNEMENTS', 10.32, 18.7, 0.4, 'N');
  // ---- renseignements
  const R = (x, y, h, s) => T('RENSEIGNEMENTS', x, y, h, s);
  R(1.6, 26.7, 0.22, 'Republique de C\u00f4te d\u2019Ivoire'); R(0.9, 25.9, 0.2, 'Minist\u00e8re de l\u2019Economie et des Finances');
  R(2.1, 24.8, 0.23, 'Direction du Cadastre'); R(2.4, 24.0, 0.24, 'Bureau d\u2019' + (d.bureau || 'ABIDJAN').toUpperCase());
  R(8, 25.8, 0.3, 'T.F.No: ' + (d.tfNo || '')); R(8, 24.9, 0.3, 'Section: ' + (d.section || '')); R(8, 24.0, 0.3, 'No du Plan: ' + (d.noPlan || ''));
  R(12, 27, 0.2, 'Centre: '); R(13.4, 27, 0.25, d.centre);
  R(12, 26.5, 0.22, 'Ilot:' + d.ilot); R(15, 26.5, 0.22, 'Lot:'); R(16, 26.5, 0.22, d.lot); R(18.5, 26.5, 0.22, 'Parcelle: ' + (d.parcelle || ''));
  R(12, 26, 0.22, 'Morcellement du TF: ' + (d.tf || '')); R(12, 25.5, 0.22, 'Fusion des TF.....: ' + (d.fusion || '')); R(12, 25, 0.22, 'Requisition ......: ' + (d.requisition || ''));
  R(12, 24.5, 0.22, 'Livre Foncier de :'); R(15.9, 24.5, 0.22, d.livre); R(12, 24, 0.22, 'C\u00e9dant: '); R(14.4, 24, 0.22, d.cedant);
  R(12, 23.5, 0.22, 'Demandeur:');
  const dem = d.demandeurs.length ? d.demandeurs : ['']; const dh = dem.length > 4 ? 0.12 : 0.16, dstep = dem.length > 4 ? 0.16 : 0.2;
  dem.forEach((x, k) => R(14.35, 23.7 - k * dstep, dh, x));
  R(8.7, 22.1, 0.23, 'NOTA: Toute reproduction officielle doit obligatoirement'); R(9.9, 21.6, 0.23, 'comporter le timbre sec du Service du Cadastre');
  R(12, 20.8, 0.3, 'Contenance:');
  R(14.6, 20.8, 0.45, pad2(Cc.ha)); R(15.45, 20.8, 0.25, 'ha'); R(16.3, 20.8, 0.45, pad2(Cc.a)); R(17.15, 20.8, 0.25, 'a'); R(17.9, 20.8, 0.45, pad2(Cc.ca)); R(18.75, 20.8, 0.25, 'ca');
  R(2.0, 4.0, 0.2, 'Copie certifi\u00e9e conforme'); R(2.0, 3.5, 0.2, 'Abidjan, le :'); R(2.0, 3.0, 0.2, 'Le G\u00e9om\u00e8tre Assermente du Cadastre');
  R(1.3, 0.8, 0.22, 'No:OGE-CI/' + (d.oge || '................')); R(1.3, 0.1, 0.22, 'No:' + (d.noDossier || ''));
  T('RENSEIGNEMENTS', 15.3, 4.4, 0.22, 'Lev\u00e9 et Dress\u00e9 par ' + (d.cabinet || ''), { al: 'c' });
  T('RENSEIGNEMENTS', 15.3, 4.0, 0.22, d.cabinetAdr || '', { al: 'c' });
  T('RENSEIGNEMENTS', 15.3, 3.6, 0.22, (d.lieu || 'ABIDJAN').toUpperCase() + ', le ' + frDate(d.dateBornage).replace(/\//g, '-'), { al: 'c' });
  T('RENSEIGNEMENTS', 15.3, 1.2, 0.3, (d.geometre || '').toUpperCase(), { al: 'c' });
  T('RENSEIGNEMENTS', 15.3, 0.8, 0.24, (d.titre || 'GEOMETRE-EXPERT AGREE').toUpperCase(), { al: 'c' });
  // ---- plan principal
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity; for (const p of P) { bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); }
  const W0 = [1, 4.65, 20.05, 15.8]; // fenêtre du plan (cm)
  const avail = Math.min((W0[2] - W0[0]) / (bx1 - bx0 || 1), (W0[3] - W0[1]) / (by1 - by0 || 1)) * 0.62; // cm par m
  let ech = opts.echelle || SCALES.find(s => 100 / s <= avail) || 10000; const k = 100 / ech; // cm/m
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, ox = (W0[0] + W0[2]) / 2, oy = (W0[1] + W0[3]) / 2 + 0.2;
  const toS = p => [ox + (p[0] - cx) * k, oy + (p[1] - cy) * k];
  T('RENSEIGNEMENTS', 7.5, 0.8, 0.28, 'ECHELLE : 1/' + ech);
  const segsIn = (layers, win, to, layer) => {
    for (const pl of M.polys) {
      if (!layers.has(pl.l)) continue; const m = pl.closed ? pl.pts.length : pl.pts.length - 1;
      for (let i = 0; i < m; i++) { const a = to(pl.pts[i]), b = to(pl.pts[(i + 1) % pl.pts.length]); const c = clipSeg(a, b, ...win); if (c && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 0.005) L(layer, c[0], c[1]); }
    }
  };
  segsIn(opts.layersPlan, W0, toS, 'LOTVOISIN1');
  // numéros des lots voisins
  for (const t of M.texts) {
    if (!opts.lotTextFilter(t.l)) continue; const s = toS([t.x, t.y]);
    if (s[0] < W0[0] + 0.3 || s[0] > W0[2] - 1.2 || s[1] < W0[1] + 0.2 || s[1] > W0[3] - 0.3) continue;
    const v = t.s.trim(); T('NUMLOTVOISIN', s[0], s[1], 0.22, /^\d/.test(v) ? 'Lot ' + v : v, { al: 'm' });
  }
  const S = P.map(toS);
  PL('LOT', S, true);
  const cen = S.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]);
  S.forEach((p, i) => {
    C('BORNE', p[0], p[1], 0.05);
    const pr = S[(i - 1 + n) % n], nx = S[(i + 1) % n];
    const u1 = norm([pr[0] - p[0], pr[1] - p[1]]), u2 = norm([nx[0] - p[0], nx[1] - p[1]]);
    let bis = norm([u1[0] + u2[0], u1[1] + u2[1]]); if (!bis[0] && !bis[1]) bis = [-u1[1], u1[0]];
    const inside = pointIn(S, p[0] + bis[0] * 0.05, p[1] + bis[1] * 0.05) ? 1 : -1; const bi = [bis[0] * inside, bis[1] * inside];
    T('NOMSOMMET', p[0] - bi[0] * 0.35, p[1] - bi[1] * 0.35, 0.22, d.bornes[i].nom, { al: 'm' });
    T('ANGLE', p[0] + bi[0] * 0.75, p[1] + bi[1] * 0.75, 0.2, f3(Cc.ang[i]), { al: 'm', rot: readable(Math.atan2(bi[1], bi[0]) + Math.PI / 2) });
    // distance au milieu du côté, à l'extérieur
    const q = nx, mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, e = norm([q[0] - p[0], q[1] - p[1]]);
    let nrm = [e[1], -e[0]]; if (pointIn(S, mx + nrm[0] * 0.05, my + nrm[1] * 0.05)) nrm = [-nrm[0], -nrm[1]];
    T('DISTANCE', mx + nrm[0] * 0.25, my + nrm[1] * 0.25, 0.22, f3(Cc.dist[i]), { al: 'm', rot: readable(Math.atan2(e[1], e[0])) });
  });
  // croisillons
  const step = ech <= 250 ? 20 : ech <= 500 ? 50 : ech <= 1250 ? 100 : 200;
  const wx0 = cx + (W0[0] - ox) / k, wx1 = cx + (W0[2] - ox) / k, wy0 = cy + (W0[1] - oy) / k, wy1 = cy + (W0[3] - oy) / k;
  for (let X = Math.ceil(wx0 / step) * step; X < wx1; X += step) {
    const sx = toS([X, 0])[0]; if (sx < W0[0] + 0.5 || sx > W0[2] - 0.5) continue;
    L('CROISILLON', [sx, W0[1]], [sx, W0[1] + 0.3]); L('CROISILLON', [sx, W0[3]], [sx, W0[3] - 0.3]);
    T('CROISILLON', sx + 0.07, W0[1] + 0.25, 0.2, String(X), { rot: Math.PI / 2 }); T('CROISILLON', sx + 0.07, W0[3] - 1.4, 0.2, String(X), { rot: Math.PI / 2 });
    for (let Y = Math.ceil(wy0 / step) * step; Y < wy1; Y += step) {
      const s2 = toS([X, Y]); if (s2[1] < W0[1] + 0.5 || s2[1] > W0[3] - 0.5) continue;
      L('CROISILLON', [s2[0] - 0.3, s2[1]], [s2[0] + 0.3, s2[1]]); L('CROISILLON', [s2[0], s2[1] - 0.3], [s2[0], s2[1] + 0.3]);
    }
  }
  for (let Y = Math.ceil(wy0 / step) * step; Y < wy1; Y += step) {
    const sy = toS([0, Y])[1]; if (sy < W0[1] + 0.5 || sy > W0[3] - 0.5) continue;
    L('CROISILLON', [W0[0], sy], [W0[0] + 0.3, sy]); L('CROISILLON', [W0[2], sy], [W0[2] - 0.3, sy]);
    T('CROISILLON', W0[0] + 0.35, sy - 0.1, 0.2, String(Y)); T('CROISILLON', W0[2] - 1.45, sy - 0.1, 0.2, String(Y));
  }
  // ---- plan de situation
  const W1 = [1, 16.5, 8, 22.8]; const es = opts.echelleSit || 5000, ks = 100 / es;
  const sx0 = (W1[0] + W1[2]) / 2, sy0 = (W1[1] + W1[3]) / 2;
  const toSit = p => [sx0 + (p[0] - cx) * ks, sy0 + (p[1] - cy) * ks];
  segsIn(opts.layersSit, W1, toSit, 'LOTVOISIN2');
  if (opts.layersIlot && opts.layersIlot.size) segsIn(opts.layersIlot, W1, toSit, 'ILOTVOISIN2');
  PL('LOT', P.map(toSit), true);
  for (const t of M.texts) {
    if (!opts.ilotTextFilter(t.l) || !/^[A-Za-z]?\d+[A-Za-z]?$/.test(t.s.trim())) continue; const s = toSit([t.x, t.y]);
    if (s[0] < W1[0] + 0.35 || s[0] > W1[2] - 0.35 || s[1] < W1[1] + 0.35 || s[1] > W1[3] - 0.35) continue;
    T('NUMILOTVOISIN', s[0], s[1], 0.22, t.s.trim(), { al: 'm' }); C('CERCLE', s[0], s[1], 0.33);
  }
  T('RENSEIGNEMENTS', 2.5, 16.0, 0.28, 'ECHELLE : 1/' + es);
  // ---- tableau des coordonnées
  T('COORDONNEES', 23.4, 26.72, 0.4, 'TABLEAU DES COORDONNEES');
  const X = [21.51, 23.01, 26.11, 29.21, 31.71, 34.01];
  const rh = Math.min(0.8, 24.4 / (n + 1)), top = 25.91, hdr = 24.91;
  L('COORDONNEES', [X[0], top], [X[5], top]); L('COORDONNEES', [X[0], hdr], [X[4], hdr]);
  X.forEach(x => L('COORDONNEES', [x, top], [x, x === X[5] ? hdr - rh / 2 : hdr]));
  T('COORDONNEES', 22.26, 25.41, 0.224, 'BORNES', { al: 'm' }); T('COORDONNEES', 24.56, 25.41, 0.336, 'X', { al: 'm' }); T('COORDONNEES', 27.66, 25.41, 0.336, 'Y', { al: 'm' });
  T('COORDONNEES', 30.46, 25.41, 0.224, 'ANGLES', { al: 'm' }); T('COORDONNEES', 32.86, 25.41, 0.224, 'DISTANCES', { al: 'm' });
  for (let i = 0; i <= n; i++) {
    const y1 = hdr - i * rh, y2 = y1 - rh, b = d.bornes[i % n];
    L('COORDONNEES', [X[0], y2], [X[4], y2]); for (let j = 0; j < 5; j++) L('COORDONNEES', [X[j], y1], [X[j], y2]);
    const ym = (y1 + y2) / 2, th = Math.min(0.248, rh * 0.32);
    T('COORDONNEES', 22.26, ym, th * 0.9, b.nom, { al: 'm' });
    if (i < n) { T('COORDONNEES', 24.56, ym, th, f3(b.x), { al: 'm' }); T('COORDONNEES', 27.66, ym, th, f3(b.y), { al: 'm' }); T('COORDONNEES', 30.46, ym, th * 0.9, f3(Cc.ang[i]), { al: 'm' }); }
    if (i < n) {
      const z1 = y1 - rh / 2, z2 = z1 - rh; L('COORDONNEES', [X[4], z2], [X[5], z2]); L('COORDONNEES', [X[5], z1], [X[5], z2]);
      T('COORDONNEES', 32.86, (z1 + z2) / 2, th * 0.9, f3(Cc.dist[i]), { al: 'm' });
    }
  }
  return { ents, echelle: ech };
}
function norm(v) { const l = Math.hypot(v[0], v[1]); return l ? [v[0] / l, v[1] / l] : [0, 0]; }

// ---------------------------------------------------------------- écriture DXF (R12, lisible par AutoCAD, BricsCAD, QGIS)
const LAYER_COLORS = { CADRES: 7, RENSEIGNEMENTS: 7, LOT: 1, BORNE: 1, NOMSOMMET: 1, DISTANCE: 5, ANGLE: 3, LOTVOISIN1: 6, LOTVOISIN2: 8, ILOTVOISIN2: 3, NUMLOTVOISIN: 7, NUMILOTVOISIN: 7, CERCLE: 30, CROISILLON: 4, COORDONNEES: 5, QRCODE: 7 };
export function toDXF(cal) {
  const out = []; const w = (c, v) => out.push(String(c), String(v));
  const num = v => (Math.round(v * 1e6) / 1e6).toString();
  const enc = s => String(s).replace(/[^\x00-\x7f]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 5); w(9, '$EXTMIN'); w(10, 0); w(20, 0); w(9, '$EXTMAX'); w(10, 34.46); w(20, 33.71); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'TABLES');
  w(0, 'TABLE'); w(2, 'LTYPE'); w(70, 1); w(0, 'LTYPE'); w(2, 'CONTINUOUS'); w(70, 0); w(3, 'Solid line'); w(72, 65); w(73, 0); w(40, 0); w(0, 'ENDTAB');
  const layers = Object.keys(LAYER_COLORS);
  w(0, 'TABLE'); w(2, 'LAYER'); w(70, layers.length + 1);
  w(0, 'LAYER'); w(2, '0'); w(70, 0); w(62, 7); w(6, 'CONTINUOUS');
  for (const l of layers) { w(0, 'LAYER'); w(2, l); w(70, 0); w(62, LAYER_COLORS[l]); w(6, 'CONTINUOUS'); }
  w(0, 'ENDTAB');
  w(0, 'TABLE'); w(2, 'STYLE'); w(70, 2); for (const [nm, ft] of [['STANDARD', 'txt'], ['ROMANC', 'romanc.shx']]) { w(0, 'STYLE'); w(2, nm); w(70, 0); w(40, 0); w(41, 1); w(50, 0); w(71, 0); w(42, 0.2); w(3, ft); w(4, ''); } w(0, 'ENDTAB');
  w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const e of cal.ents) {
    if (e.k === 'line') { w(0, 'LINE'); w(8, e.l); w(10, num(e.a[0])); w(20, num(e.a[1])); w(30, 0); w(11, num(e.b[0])); w(21, num(e.b[1])); w(31, 0); }
    else if (e.k === 'pl') { w(0, 'POLYLINE'); w(8, e.l); w(66, 1); w(10, 0); w(20, 0); w(30, 0); w(70, e.closed ? 1 : 0); for (const p of e.pts) { w(0, 'VERTEX'); w(8, e.l); w(10, num(p[0])); w(20, num(p[1])); w(30, 0); } w(0, 'SEQEND'); w(8, e.l); }
    else if (e.k === 'circle') { w(0, 'CIRCLE'); w(8, e.l); w(10, num(e.x)); w(20, num(e.y)); w(30, 0); w(40, num(e.r)); }
    else if (e.k === 'solid') { w(0, 'SOLID'); w(8, e.l); w(10, num(e.x0)); w(20, num(e.y0)); w(30, 0); w(11, num(e.x1)); w(21, num(e.y0)); w(31, 0); w(12, num(e.x0)); w(22, num(e.y1)); w(32, 0); w(13, num(e.x1)); w(23, num(e.y1)); w(33, 0); }
    else if (e.k === 'text') {
      w(0, 'TEXT'); w(8, e.l); w(10, num(e.x)); w(20, num(e.y)); w(30, 0); w(40, num(e.h)); w(1, enc(e.s)); if (e.rot) w(50, num(e.rot * 180 / Math.PI)); w(7, 'ROMANC');
      if (e.al === 'm' || e.al === 'c') { w(72, e.al === 'm' ? 4 : 1); w(11, num(e.x)); w(21, num(e.y)); w(31, 0); }
    }
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------- rendu SVG (aperçu)
const SVG_COL = { LOT: '#c92a80', BORNE: '#c92a80', NOMSOMMET: '#c92a80', DISTANCE: '#1f3266', ANGLE: '#1f7a4d', LOTVOISIN1: '#8a3d8a', LOTVOISIN2: '#7a7f8c', ILOTVOISIN2: '#2e7d32', CERCLE: '#d98b00', CROISILLON: '#0e7c86', COORDONNEES: '#1f3266' };
export function toSVG(cal) {
  const H = 33.71, x = v => (+v).toFixed(3), y = v => (H - v).toFixed(3);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.5 -0.5 35.5 34.7" font-family="Arial, sans-serif"><rect x="-0.5" y="-0.5" width="35.5" height="34.7" fill="#fff"/>';
  for (const e of cal.ents) {
    const c = SVG_COL[e.l] || '#16202a', sw = e.l === 'LOT' ? 0.04 : 0.015;
    if (e.k === 'line') s += `<line x1="${x(e.a[0])}" y1="${y(e.a[1])}" x2="${x(e.b[0])}" y2="${y(e.b[1])}" stroke="${c}" stroke-width="${sw}"/>`;
    else if (e.k === 'pl') s += `<${e.closed ? 'polygon' : 'polyline'} points="${e.pts.map(p => x(p[0]) + ',' + y(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}"/>`;
    else if (e.k === 'solid') s += `<rect x="${x(e.x0)}" y="${y(e.y1)}" width="${(e.x1 - e.x0).toFixed(3)}" height="${(e.y1 - e.y0).toFixed(3)}" fill="#16202a"/>`;
    else if (e.k === 'circle') s += `<circle cx="${x(e.x)}" cy="${y(e.y)}" r="${x(e.r)}" fill="none" stroke="${c}" stroke-width="0.015"/>`;
    else if (e.k === 'text') {
      const anchor = e.al === 'm' || e.al === 'c' ? 'middle' : 'start', base = e.al === 'm' ? 'central' : 'alphabetic';
      s += `<text x="${x(e.x)}" y="${y(e.y)}" font-size="${(e.h * 1.38).toFixed(3)}" fill="${c}" text-anchor="${anchor}" dominant-baseline="${base}"${e.rot ? ` transform="rotate(${(-e.rot * 180 / Math.PI).toFixed(2)} ${x(e.x)} ${y(e.y)})"` : ''}>${esc(e.s)}</text>`;
    }
  }
  return s + '</svg>';
}

// ---------------------------------------------------------------- noms de fichiers comme les modèles
export function baseName(lot) { const s = String(lot || 'LOT').replace(/[^0-9A-Za-z]+/g, ''); return s || 'LOT'; }
