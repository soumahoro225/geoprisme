// GéoPrisme – Conversion DWG/DXF vers formats SIG (cœur sans DOM, testable sous Node)
import * as D from '../dt/dt-core.js?v=4';

// ---------------------------------------------------------------- projections
export const CRS = {
  32630: { nom: 'WGS 84 / UTM zone 30N (EPSG:32630)', zone: 30, prj: utmPrj(30) },
  32629: { nom: 'WGS 84 / UTM zone 29N (EPSG:32629)', zone: 29, prj: utmPrj(29) },
  0: { nom: 'Coordonnées locales (sans projection)', zone: 0, prj: '' }
};
function utmPrj(z) {
  const cm = -183 + 6 * z;
  return `PROJCS["WGS_1984_UTM_Zone_${z}N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",${cm.toFixed(1)}],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
}
// UTM (hémisphère nord) -> longitude, latitude WGS84 (Krüger, précision < 1 mm)
export function utmToLonLat(x, y, zone) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f);
  const A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
  const b1 = n / 2 - 2 * n * n / 3 + 37 * n ** 3 / 96, b2 = n * n / 48 + n ** 3 / 15, b3 = 17 * n ** 3 / 480;
  const d1 = 2 * n - 2 * n * n / 3 - 2 * n ** 3, d2 = 7 * n * n / 3 - 8 * n ** 3 / 5, d3 = 56 * n ** 3 / 15;
  const xi = y / (k0 * A), eta = (x - 500000) / (k0 * A);
  const xp = xi - (b1 * Math.sin(2 * xi) * Math.cosh(2 * eta) + b2 * Math.sin(4 * xi) * Math.cosh(4 * eta) + b3 * Math.sin(6 * xi) * Math.cosh(6 * eta));
  const ep = eta - (b1 * Math.cos(2 * xi) * Math.sinh(2 * eta) + b2 * Math.cos(4 * xi) * Math.sinh(4 * eta) + b3 * Math.cos(6 * xi) * Math.sinh(6 * eta));
  const chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
  const lat = chi + d1 * Math.sin(2 * chi) + d2 * Math.sin(4 * chi) + d3 * Math.sin(6 * chi);
  const lon0 = (-183 + 6 * zone) * Math.PI / 180;
  const lon = lon0 + Math.atan2(Math.sinh(ep), Math.cos(xp));
  return [lon * 180 / Math.PI, lat * 180 / Math.PI];
}

// ---------------------------------------------------------------- conversion
// opts : { lim:Set (limites des parcelles), ilotLim:Set, numTxt:fn(layer), ilotTxt:fn(layer), lignes:Set, textes:Set, seulementNumerotees:bool }
export function convert(M, opts) {
  const rep = { alertes: [] };
  const out = { parcelles: [], ilots: [], sommets: [], lignes: [], textes: [], points: [] };
  // -- parcelles
  if (opts.lim && opts.lim.size) {
    const idx = D.segIndex(M, new Set([...opts.lim, ...(opts.ilotLim || [])]), opts.lim);
    const g = D.buildGraph(idx.segs);
    const faces = D.allFaces(g, 1);
    const numTexts = M.texts.filter(t => opts.numTxt(t.l)), idTexts = opts.idTxt ? M.texts.filter(t => opts.idTxt(t.l)) : [];
    const used = new Set();
    let sansNum = 0, multi = 0;
    for (const f of faces) {
      const P = f.poly; if (P.length < 3) continue;
      const T = numTexts.filter(t => inBox(P, t) && D.pointIn(P, t.x, t.y));
      T.forEach(t => used.add(t));
      const num = D.guessNumber(T);
      if (!num) { sansNum++; if (opts.seulementNumerotees) continue; }
      if (num.includes('&')) multi++;
      const C = D.compute(D.orderCW(P));
      const idp = opts.idTxt ? D.guessNumber(idTexts.filter(t => inBox(P, t) && D.pointIn(P, t.x, t.y))) : '';
      out.parcelles.push({ poly: P, a: Object.assign({ NUM: num, ILOT: '' }, opts.idTxt ? { ID_PARCEL: idp } : {}, opts.sectionLim ? { SECTION: '' } : {}, { SURF_M2: round(C.surface, 3), PERIM_M: round(C.perim, 3), NB_SOMMET: P.length, CONTROLE: !num ? 'SANS_NUMERO' : num.includes('&') ? 'PLUSIEURS_NUMEROS' : 'OK' }) });
    }
    // numéros de lots non placés dans une parcelle fermée
    const orphelins = numTexts.filter(t => !used.has(t) && /^[A-Za-z]?\d+[A-Za-z]?$/.test(t.s.trim()));
    rep.parcelles = { total: out.parcelles.length, sansNum, multi, orphelins: orphelins.map(t => ({ s: t.s, x: t.x, y: t.y })), doublons: [], faces: faces.length };
  }
  // -- îlots
  if (opts.ilotLim && opts.ilotLim.size) {
    const idx = D.segIndex(M, opts.ilotLim, opts.ilotLim);
    const faces = D.allFaces(D.buildGraph(idx.segs), 10);
    const T0 = M.texts.filter(t => opts.ilotTxt(t.l));
    for (const f of faces) {
      const P = f.poly; const T = T0.filter(t => inBox(P, t) && D.pointIn(P, t.x, t.y)); const num = D.guessNumber(T);
      if (!num && opts.seulementNumerotees && T0.length) continue;
      out.ilots.push({ poly: P, a: { NUM: num, SURF_M2: round(Math.abs(D.polyArea(P)), 3), NB_LOTS: 0 } });
    }
    // rattachement parcelle -> îlot
    for (const p of out.parcelles) {
      const ip = D.interiorPoint(p.poly);
      const il = out.ilots.find(i => inBox(i.poly, { x: ip[0], y: ip[1] }) && D.pointIn(i.poly, ip[0], ip[1]));
      if (il) { p.a.ILOT = il.a.NUM; il.a.NB_LOTS++; }
    }
    rep.ilots = { total: out.ilots.length, sansNum: out.ilots.filter(i => !i.a.NUM).length };
  }
  // -- sections (facultatif)
  if (opts.sectionLim && opts.sectionLim.size) {
    const idx = D.segIndex(M, opts.sectionLim, opts.sectionLim), faces = D.allFaces(D.buildGraph(idx.segs), 100);
    const T0 = M.texts.filter(t => opts.sectionTxt && opts.sectionTxt(t.l));
    const secs = faces.map(f => ({ poly: f.poly, nom: (T0.find(t => D.pointIn(f.poly, t.x, t.y)) || { s: '' }).s.trim() }));
    for (const p of out.parcelles) { const ip = D.interiorPoint(p.poly); const sc = secs.find(x => inBox(x.poly, { x: ip[0], y: ip[1] }) && D.pointIn(x.poly, ip[0], ip[1])); if (sc) p.a.SECTION = sc.nom; }
    rep.sections = secs.length;
  }
  // -- doublons : même numéro dans le même îlot (ou même numéro tout court s'il n'y a pas d'îlots)
  if (out.parcelles.length) {
    const avecIlot = out.ilots.length > 0, key = p => avecIlot ? p.a.ILOT + '|' + p.a.NUM : p.a.NUM;
    const cnt = {}, cntNum = {}; out.parcelles.forEach(p => { if (p.a.NUM) { cnt[key(p)] = (cnt[key(p)] || 0) + 1; cntNum[p.a.NUM] = (cntNum[p.a.NUM] || 0) + 1; } });
    const dk = new Set(Object.keys(cnt).filter(k => cnt[k] > 1));
    out.parcelles.forEach(p => { if (p.a.NUM && dk.has(key(p))) p.a.CONTROLE = 'NUMERO_EN_DOUBLE'; });
    rep.parcelles.doublons = [...dk].map(k => avecIlot ? 'lot ' + k.split('|')[1] + (k.split('|')[0] ? ' (îlot ' + k.split('|')[0] + ')' : ' (hors îlot)') : k);
    rep.parcelles.numerosRepetes = Object.keys(cntNum).filter(k => cntNum[k] > 1).length;
  }
  // -- sommets des parcelles (uniques)
  const key = p => p[0].toFixed(3) + ',' + p[1].toFixed(3); const som = new Map();
  for (const p of out.parcelles) for (const q of p.poly) { const k = key(q); if (!som.has(k)) som.set(k, { pt: q, lots: new Set() }); if (p.a.NUM) som.get(k).lots.add(p.a.NUM); }
  let k = 0; for (const s of som.values()) out.sommets.push({ pt: s.pt, a: { ID: ++k, X: round(s.pt[0], 3), Y: round(s.pt[1], 3), LOTS: [...s.lots].join(';').slice(0, 250) } });
  // -- lignes brutes
  if (opts.lignes && opts.lignes.size) for (const p of M.polys) if (opts.lignes.has(p.l)) out.lignes.push({ pts: p.closed ? p.pts.concat([p.pts[0]]) : p.pts, a: { CALQUE: p.l, FERMEE: p.closed ? 'O' : 'N', LONG_M: round(len(p.pts, p.closed), 3) } });
  // -- textes
  if (opts.textes && opts.textes.size) for (const t of M.texts) if (opts.textes.has(t.l)) out.textes.push({ pt: [t.x, t.y], a: { CALQUE: t.l, TEXTE: t.s.slice(0, 254), HAUTEUR: round(t.h, 3), ANGLE_DEG: round(t.rot * 180 / Math.PI, 2) } });
  // -- points levés (blocs avec attributs)
  const tags = new Set(); (M.points || []).forEach(p => Object.keys(p.a).forEach(t => tags.add(t)));
  const tagList = [...tags].slice(0, 30);
  for (const p of M.points || []) { const a = { X: round(p.x, 3), Y: round(p.y, 3) }; tagList.forEach(t => a[fieldName(t)] = p.a[t] == null ? '' : String(p.a[t])); out.points.push({ pt: [p.x, p.y], a }); }
  rep.lignes = out.lignes.length; rep.textes = out.textes.length; rep.points = out.points.length; rep.sommets = out.sommets.length;
  return { out, rep };
}
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
function len(P, closed) { let s = 0; for (let i = 1; i < P.length; i++) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (closed && P.length > 1) s += Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]); return s; }
function inBox(P, t) {
  if (!P._b) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } Object.defineProperty(P, '_b', { value: [x0, y0, x1, y1] }); }
  const b = P._b; return t.x >= b[0] && t.x <= b[2] && t.y >= b[1] && t.y <= b[3];
}
export function fieldName(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]/g, '_').toUpperCase().slice(0, 10) || 'CHAMP'; }

// ---------------------------------------------------------------- Shapefile (shp, shx, dbf, prj, cpg)
const enc = new TextEncoder();
function dbf(records, fields) {
  // fields : [{name, type:'C'|'N', len, dec}]
  const nF = fields.length, hLen = 32 + 32 * nF + 1, rLen = 1 + fields.reduce((s, f) => s + f.len, 0);
  const buf = new ArrayBuffer(hLen + rLen * records.length + 1), dv = new DataView(buf), u8 = new Uint8Array(buf);
  const now = new Date(); dv.setUint8(0, 3); dv.setUint8(1, now.getFullYear() - 1900); dv.setUint8(2, now.getMonth() + 1); dv.setUint8(3, now.getDate());
  dv.setUint32(4, records.length, true); dv.setUint16(8, hLen, true); dv.setUint16(10, rLen, true); dv.setUint8(29, 0);
  fields.forEach((f, i) => { const o = 32 + i * 32; u8.set(enc.encode(f.name.slice(0, 10)), o); dv.setUint8(o + 11, f.type.charCodeAt(0)); dv.setUint8(o + 16, f.len); dv.setUint8(o + 17, f.dec || 0); });
  dv.setUint8(hLen - 1, 0x0d);
  let o = hLen;
  for (const r of records) {
    u8[o++] = 0x20;
    for (const f of fields) {
      let v = r[f.name]; let b;
      if (f.type === 'N') { const s = v === '' || v == null || !isFinite(v) ? '' : (+v).toFixed(f.dec || 0); b = enc.encode(s.padStart(f.len).slice(-f.len)); }
      else { b = enc.encode(v == null ? '' : String(v)); if (b.length > f.len) { let s = String(v); while (enc.encode(s).length > f.len) s = s.slice(0, -1); b = enc.encode(s); } }
      const cell = new Uint8Array(f.len).fill(0x20); cell.set(b, f.type === 'N' ? f.len - b.length : 0); u8.set(cell, o); o += f.len;
    }
  }
  u8[o] = 0x1a; return u8;
}
function schema(records) {
  const keys = []; records.forEach(r => Object.keys(r).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
  return keys.map(k => {
    const vals = records.map(r => r[k]).filter(v => v !== '' && v != null);
    const num = vals.length && vals.every(v => typeof v === 'number');
    if (num) { const dec = vals.some(v => !Number.isInteger(v)) ? 3 : 0; const w = Math.max(...vals.map(v => v.toFixed(dec).length)); return { name: k, type: 'N', len: Math.min(19, Math.max(w + 1, 4)), dec }; }
    const w = Math.max(1, ...vals.map(v => enc.encode(String(v)).length)); return { name: k, type: 'C', len: Math.min(254, w) };
  });
}
function shpCore(type, geoms) {
  // geoms : Point -> [x,y] ; PolyLine/Polygon -> [[ [x,y]... ] parts ]
  const recs = geoms.map(g => {
    if (type === 1) return { len: 20, g };
    const n = g.reduce((s, p) => s + p.length, 0); return { len: 44 + 4 * g.length + 16 * n, g };
  });
  const shpLen = 100 + recs.reduce((s, r) => s + 8 + r.len, 0), shxLen = 100 + 8 * recs.length;
  const shp = new DataView(new ArrayBuffer(shpLen)), shx = new DataView(new ArrayBuffer(shxLen));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of recs) { const pts = type === 1 ? [r.g] : r.g.flat(); for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } }
  if (!recs.length) { x0 = y0 = x1 = y1 = 0; }
  for (const [dv, L] of [[shp, shpLen], [shx, shxLen]]) { dv.setInt32(0, 9994); dv.setInt32(24, L / 2); dv.setInt32(28, 1000, true); dv.setInt32(32, type, true); dv.setFloat64(36, x0, true); dv.setFloat64(44, y0, true); dv.setFloat64(52, x1, true); dv.setFloat64(60, y1, true); }
  let o = 100;
  recs.forEach((r, i) => {
    shx.setInt32(100 + i * 8, o / 2); shx.setInt32(104 + i * 8, r.len / 2);
    shp.setInt32(o, i + 1); shp.setInt32(o + 4, r.len / 2); o += 8;
    shp.setInt32(o, type, true);
    if (type === 1) { shp.setFloat64(o + 4, r.g[0], true); shp.setFloat64(o + 12, r.g[1], true); o += 20; return; }
    const pts = r.g.flat(); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of pts) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); }
    shp.setFloat64(o + 4, a, true); shp.setFloat64(o + 12, b, true); shp.setFloat64(o + 20, c, true); shp.setFloat64(o + 28, d, true);
    shp.setInt32(o + 36, r.g.length, true); shp.setInt32(o + 40, pts.length, true);
    let q = o + 44, start = 0; r.g.forEach(part => { shp.setInt32(q, start, true); q += 4; start += part.length; });
    for (const p of pts) { shp.setFloat64(q, p[0], true); shp.setFloat64(q + 8, p[1], true); q += 16; }
    o += r.len;
  });
  return { shp: new Uint8Array(shp.buffer), shx: new Uint8Array(shx.buffer) };
}
const ringCW = P => { const R = P.map(p => [p[0], p[1]]); if (D.polyArea(R) > 0) R.reverse(); R.push([R[0][0], R[0][1]]); return R; };
export function toShapefile(name, kind, feats, crs) {
  const type = kind === 'point' ? 1 : kind === 'line' ? 3 : 5;
  const geoms = feats.map(f => kind === 'point' ? f.pt : kind === 'line' ? [f.pts] : [ringCW(f.poly)]);
  const { shp, shx } = shpCore(type, geoms);
  const recs = feats.map(f => f.a); const fields = schema(recs);
  const files = { [name + '.shp']: shp, [name + '.shx']: shx, [name + '.dbf']: dbf(recs, fields), [name + '.cpg']: 'UTF-8' };
  if (CRS[crs] && CRS[crs].prj) files[name + '.prj'] = CRS[crs].prj;
  return files;
}

// ---------------------------------------------------------------- GeoJSON (WGS84 lon/lat, RFC 7946) et KML
function ll(p, zone) { const q = utmToLonLat(p[0], p[1], zone); return [Math.round(q[0] * 1e8) / 1e8, Math.round(q[1] * 1e8) / 1e8]; }
export function toGeoJSON(kind, feats, crs) {
  const z = CRS[crs] && CRS[crs].zone; const T = z ? (p => ll(p, z)) : (p => [p[0], p[1]]);
  const geom = f => kind === 'point' ? { type: 'Point', coordinates: T(f.pt) } : kind === 'line' ? { type: 'LineString', coordinates: f.pts.map(T) } : { type: 'Polygon', coordinates: [ringCCW(f.poly).map(T)] };
  const fc = { type: 'FeatureCollection', features: feats.map(f => ({ type: 'Feature', properties: f.a, geometry: geom(f) })) };
  if (!z) fc.crs_note = 'Coordonnées locales, non projetées en WGS84';
  return JSON.stringify(fc);
}
const ringCCW = P => { const R = P.map(p => [p[0], p[1]]); if (D.polyArea(R) < 0) R.reverse(); R.push([R[0][0], R[0][1]]); return R; };
const xml = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function toKML(titre, layers, crs) {
  // layers : [{nom, kind, feats, style:{line, fill}}]
  const z = CRS[crs].zone; const T = p => ll(p, z).join(',');
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${xml(titre)}</name>`;
  layers.forEach((L, i) => { s += `<Style id="s${i}"><LineStyle><color>${L.style.line}</color><width>${L.style.w || 1.5}</width></LineStyle><PolyStyle><color>${L.style.fill}</color></PolyStyle><IconStyle><scale>0.6</scale></IconStyle><LabelStyle><scale>0.7</scale></LabelStyle></Style>`; });
  layers.forEach((L, i) => {
    s += `<Folder><name>${xml(L.nom)}</name>`;
    for (const f of L.feats) {
      const nm = f.a.NUM || f.a.TEXTE || f.a.MAT || f.a.ID || '';
      const desc = '<table>' + Object.entries(f.a).map(([k, v]) => `<tr><td><b>${xml(k)}</b></td><td>${xml(v)}</td></tr>`).join('') + '</table>';
      let g;
      if (L.kind === 'point') g = `<Point><coordinates>${T(f.pt)}</coordinates></Point>`;
      else if (L.kind === 'line') g = `<LineString><tessellate>1</tessellate><coordinates>${f.pts.map(T).join(' ')}</coordinates></LineString>`;
      else g = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${ringCCW(f.poly).map(T).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
      s += `<Placemark><name>${xml(nm)}</name><description><![CDATA[${desc}]]></description><styleUrl>#s${i}</styleUrl>${g}</Placemark>`;
    }
    s += '</Folder>';
  });
  return s + '</Document></kml>';
}
// CSV pour Excel français : séparateur « ; » et virgule décimale
export function toCSV(feats) {
  if (!feats.length) return '';
  const keys = Object.keys(feats[0].a);
  const q = v => { const s = v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + keys.join(';') + '\r\n' + feats.map(f => keys.map(k => q(f.a[k])).join(';')).join('\r\n') + '\r\n';
}
