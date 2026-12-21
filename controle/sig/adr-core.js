// GéoPrisme – Adressage : rues déduites des façades de lots, numérotation, noms importés (sans DOM)
import * as D from '../dt/dt-core.js?v=5';

// ------------------------------------------------------------ lecture des noms (CSV, TXT, Excel .xlsx)
export async function lireNoms(file, JSZip) {
  const name = file.name.toLowerCase();
  let lignes;
  if (/\.xlsx$/.test(name)) {
    const z = await JSZip.loadAsync(await file.arrayBuffer());
    const ss = z.file('xl/sharedStrings.xml') ? await z.file('xl/sharedStrings.xml').async('string') : '';
    const shared = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join(''));
    const wb = await z.file('xl/workbook.xml').async('string');
    const first = (/<sheet [^>]*r:id="([^"]+)"/.exec(wb) || [])[1];
    const rels = await z.file('xl/_rels/workbook.xml.rels').async('string');
    const target = ((new RegExp('Id="' + first + '"[^>]*Target="([^"]+)"').exec(rels) || new RegExp('Target="([^"]+)"[^>]*Id="' + first + '"').exec(rels) || [])[1] || 'worksheets/sheet1.xml').replace(/^\/?xl\//, '');
    const sh = await z.file('xl/' + target).async('string');
    lignes = [...sh.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(r => [...r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
      const t = (/t="(\w+)"/.exec(c[1]) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(c[2] || '') || [])[1], is = (/<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '') || [])[1];
      return t === 's' ? shared[+v] : t === 'inlineStr' ? is : v;
    }));
  } else {
    const txt = (await file.text()).replace(/^\ufeff/, '');
    const L = txt.split(/\r?\n/).filter(l => l.trim());
    const sep = L.some(l => l.includes(';')) ? ';' : L.some(l => l.includes('\t')) ? '\t' : /\.csv$/.test(name) ? ',' : null;
    lignes = L.map(l => sep ? l.split(sep).map(s => s.trim().replace(/^"|"$/g, '')) : [l.trim()]);
  }
  const dec = s => String(s == null ? '' : s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  // colonne des noms : celle dont l'en-tête contient « nom » ou « rue », sinon la première colonne non numérique
  let col = 0; const h = (lignes[0] || []).map(x => dec(x).toLowerCase());
  const hi = h.findIndex(x => /nom|rue|voie|street|libell/.test(x)); let start = 0;
  if (hi >= 0) { col = hi; start = 1; } else if (h.length > 1) { col = (lignes[0] || []).findIndex(x => isNaN(parseFloat(x))); if (col < 0) col = 0; }
  return [...new Set(lignes.slice(start).map(r => dec(r[col])).filter(Boolean))];
}

// ------------------------------------------------------------ façades des lots
function bbox(P) { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of P) { a[0] = Math.min(a[0], p[0]); a[1] = Math.min(a[1], p[1]); a[2] = Math.max(a[2], p[0]); a[3] = Math.max(a[3], p[1]); } return a; }
function rayHit(ox, oy, dx, dy, s) {
  const sx = s[2] - s[0], sy = s[3] - s[1], den = dx * sy - dy * sx; if (Math.abs(den) < 1e-12) return null;
  const wx = s[0] - ox, wy = s[1] - oy, t = (wx * sy - wy * sx) / den, u = (wx * dy - wy * dx) / den;
  return (u >= -1e-9 && u <= 1 + 1e-9) ? t : null;
}
// lots : [{poly, num}] ; idx : index des limites (lots + îlots)
export function facades(lots, idx, opts = {}) {
  const cell = 60, grid = new Map();
  lots.forEach((l, i) => { l.b = bbox(l.poly); for (let x = Math.floor(l.b[0] / cell); x <= Math.floor(l.b[2] / cell); x++) for (let y = Math.floor(l.b[1] / cell); y <= Math.floor(l.b[3] / cell); y++) { const k = x + ',' + y; (grid.get(k) || grid.set(k, []).get(k)).push(i); } });
  const lotAt = (x, y) => { const a = grid.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)); if (a) for (const i of a) { const b = lots[i].b; if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && D.pointIn(lots[i].poly, x, y)) return i; } return -1; };
  const out = [], minL = opts.minFacade || 3, maxW = opts.maxLargeur || 60;
  lots.forEach((l, li) => {
    const P = l.poly, n = P.length;
    for (let k = 0; k < n; k++) {
      const a = P[k], b = P[(k + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < minL) continue;
      const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L; let nx = ey, ny = -ex;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (D.pointIn(P, mx + nx * 0.3, my + ny * 0.3)) { nx = -nx; ny = -ny; }
      // la façade donne sur une voie si, de l'autre côté, il n'y a pas de lot (deux points de contrôle)
      let voisin = false; for (const t of [0.25, 0.5, 0.75]) { if (lotAt(a[0] + (b[0] - a[0]) * t + nx * 0.8, a[1] + (b[1] - a[1]) * t + ny * 0.8) >= 0) { voisin = true; break; } } if (voisin) continue;
      // largeur : premier trait en face
      let w = null; const qx = mx + nx * maxW, qy = my + ny * maxW;
      for (const s of idx.query(Math.min(mx, qx) - 1, Math.min(my, qy) - 1, Math.max(mx, qx) + 1, Math.max(my, qy) + 1)) { const t = rayHit(mx, my, nx, ny, s); if (t != null && t > 1.5 && (w == null || t < w)) w = t; }
      // l'autre rive doit être un lot (sinon espace ouvert : largeur inconnue)
      if (w != null && lotAt(mx + nx * (w + 0.8), my + ny * (w + 0.8)) < 0 && lotAt(mx + nx * (w + 3), my + ny * (w + 3)) < 0) w = w;
      const half = w != null ? w / 2 : (opts.demiDefaut || 6);
      out.push({ lot: li, a, b, L, ex, ey, nx, ny, mx, my, w, cx: mx + nx * half, cy: my + ny * half });
    }
  });
  out.lotAt = lotAt;
  return out;
}

// ------------------------------------------------------------ regroupement des façades en rues
export function rues(F, opts = {}) {
  const tolAng = (opts.tolAngle || 8) * Math.PI / 180, used = new Uint8Array(F.length), streets = [];
  const ang = f => { let a = Math.atan2(f.ey, f.ex); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI; return a; };
  const A = F.map(ang);
  const order = F.map((f, i) => i).sort((i, j) => F[j].L - F[i].L);
  // grille sur les points d'axe
  const cell = 40, grid = new Map(); F.forEach((f, i) => { const k = Math.floor(f.cx / cell) + ',' + Math.floor(f.cy / cell); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  for (const s0 of order) {
    if (used[s0]) continue;
    const f0 = F[s0]; let dx = Math.cos(A[s0]), dy = Math.sin(A[s0]); const ox = f0.cx, oy = f0.cy;
    const tolD = Math.max(2.5, (f0.w || 10) / 3);
    // croissance le long de la droite, de proche en proche
    const members = new Set([s0]); let changed = true, lo = -f0.L / 2, hi = f0.L / 2; const proj = i => (F[i].cx - ox) * dx + (F[i].cy - oy) * dy;
    while (changed) {
      changed = false;
      const gap = Math.max(30, (f0.w || 12) * 2.5);
      for (const end of [lo - gap, hi + gap]) {
        const px = ox + dx * (end > 0 ? hi : lo), py = oy + dy * (end > 0 ? hi : lo), R = gap + 30;
        for (let gx = Math.floor((px - R) / cell); gx <= Math.floor((px + R) / cell); gx++) for (let gy = Math.floor((py - R) / cell); gy <= Math.floor((py + R) / cell); gy++) {
          const a = grid.get(gx + ',' + gy); if (!a) continue;
          for (const i of a) {
            if (used[i] || members.has(i)) continue;
            let da = Math.abs(A[i] - A[s0]); da = Math.min(da, Math.PI - da); if (da > tolAng) continue;
            const f = F[i], perp = Math.abs(-(f.cx - ox) * dy + (f.cy - oy) * dx); if (perp > tolD) continue;
            const p = proj(i), h = f.L / 2; if (p + h < lo - gap || p - h > hi + gap) continue;
            // l'espace entre la rue et la nouvelle façade ne doit pas traverser un lot (sinon ce sont deux rues alignées)
            if (F.lotAt && (p - h > hi || p + h < lo)) {
              const s0g = p - h > hi ? hi : p + h, s1g = p - h > hi ? p - h : lo; let bloque = false;
              for (let q = s0g + 1; q < s1g; q += 2) { if (F.lotAt(ox + dx * q, oy + dy * q) >= 0) { bloque = true; break; } }
              if (bloque) continue;
            }
            members.add(i); lo = Math.min(lo, p - h); hi = Math.max(hi, p + h); changed = true;
          }
        }
      }
    }
    members.forEach(i => used[i] = 1);
    const M = [...members]; if (M.length < (opts.minFacades || 2) && f0.L < 15) continue;
    // axe ajusté : moyenne des points d'axe
    let sx = 0, sy = 0; M.forEach(i => { sx += F[i].cx; sy += F[i].cy; }); const cx = sx / M.length, cy = sy / M.length;
    let a0 = Infinity, a1 = -Infinity; M.forEach(i => { for (const q of [F[i].a, F[i].b]) { const t = (q[0] - cx) * dx + (q[1] - cy) * dy; a0 = Math.min(a0, t); a1 = Math.max(a1, t); } });
    const ws = M.map(i => F[i].w).filter(v => v != null).sort((p, q) => p - q);
    streets.push({ facades: M, p0: [cx + dx * a0, cy + dy * a0], p1: [cx + dx * a1, cy + dy * a1], dir: [dx, dy], long: a1 - a0, largeur: ws.length ? ws[ws.length >> 1] : null });
  }
  streets.sort((a, b) => b.long - a.long);
  return streets;
}

// ------------------------------------------------------------ numérotation
// opts : { mode:'sequentiel'|'metrique', origine:[x,y] (on part de l'extrémité la plus proche), pairsADroite:true }
export function numeroter(streets, F, lots, opts = {}) {
  const adr = [];
  streets.forEach((s, si) => {
    let p0 = s.p0, p1 = s.p1;
    if (opts.origine && Math.hypot(p1[0] - opts.origine[0], p1[1] - opts.origine[1]) < Math.hypot(p0[0] - opts.origine[0], p0[1] - opts.origine[1])) { [p0, p1] = [p1, p0]; }
    if (s.inv) [p0, p1] = [p1, p0];
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1, dx = (p1[0] - p0[0]) / L, dy = (p1[1] - p0[1]) / L;
    s.debut = p0; s.fin = p1;
    const cotes = { d: [], g: [] };
    for (const i of s.facades) {
      const f = F[i]; const t = (f.mx - p0[0]) * dx + (f.my - p0[1]) * dy;
      const side = (dx * (f.my - p0[1]) - dy * (f.mx - p0[0])) < 0 ? 'd' : 'g'; // droite dans le sens de la rue
      cotes[side].push({ i, t });
    }
    for (const side of ['d', 'g']) {
      const pair = (side === 'd') === (opts.pairsADroite !== false);
      cotes[side].sort((u, v) => u.t - v.t);
      let k = 0;
      for (const c of cotes[side]) {
        let num;
        if (opts.mode === 'metrique') { num = Math.max(1, Math.round(c.t)); if ((num % 2 === 0) !== pair) num += 1; }
        else { num = pair ? 2 * (++k) : 2 * (++k) - 1; }
        const f = F[c.i];
        adr.push({ rue: si, facade: c.i, lot: f.lot, numero: num, cote: pair ? 'pair' : 'impair', t: c.t, x: f.mx - f.nx * 1.5, y: f.my - f.ny * 1.5, long: f.L });
      }
    }
  });
  // adresse principale d'un lot : la plus longue façade (à égalité, la rue la plus longue)
  const best = new Map();
  for (const a of adr) { const b = best.get(a.lot); if (!b || a.long > b.long + 0.01 || (Math.abs(a.long - b.long) <= 0.01 && streets[a.rue].long > streets[b.rue].long)) best.set(a.lot, a); }
  adr.forEach(a => a.principale = best.get(a.lot) === a);
  return adr;
}

// ------------------------------------------------------------ attribution des noms
export function nommer(streets, noms, opts = {}) {
  const ordre = streets.map((s, i) => i);
  const c = s => [(s.p0[0] + s.p1[0]) / 2, (s.p0[1] + s.p1[1]) / 2];
  if (opts.ordre === 'nord') ordre.sort((i, j) => c(streets[j])[1] - c(streets[i])[1]);
  else if (opts.ordre === 'ouest') ordre.sort((i, j) => c(streets[i])[0] - c(streets[j])[0]);
  else ordre.sort((i, j) => streets[j].long - streets[i].long);
  let k = 0, code = 0;
  for (const i of ordre) {
    if (streets[i].nomManuel) continue;
    streets[i].nom = k < noms.length ? noms[k++] : (opts.prefixe || 'Rue') + ' ' + String(++code).padStart(3, '0');
  }
  return streets;
}
