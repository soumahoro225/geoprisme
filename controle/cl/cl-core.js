// GéoPrisme – Certificat de localisation : calculs et document Word (sans DOM)
import * as D from '../dt/dt-core.js?v=5';

const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export function dateLongue(iso, avecJour = true) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return (avecJour ? JOURS[d.getDay()] + ' ' : '') + m[3] + ' ' + MOIS[+m[2] - 1] + ' ' + m[1];
}
export function heureLongue(hhmm) { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? (+m[1]) + ' heures ' + m[2] + ' min' : ''; }
const f2 = v => (Math.round(v * 100) / 100).toFixed(2);
export const fmtM2 = v => (Math.round(v) + '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// ------------------------------------------------------------ limites (voisins) de la parcelle
// idx : index des limites (lots + îlots) ; textFilter : calques des numéros de lots
export function limites(M, idx, P, textFilter) {
  const n = P.length, cw = D.polyArea(P) < 0; const out = [];
  const segs = idx.segs;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
    const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L;
    let nx = ey, ny = -ex; // normale à droite
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (D.pointIn(P, mx + nx * 0.3, my + ny * 0.3)) { nx = -nx; ny = -ny; }
    const az = (Math.atan2(nx, ny) * 180 / Math.PI + 360) % 360;
    const cote = az >= 315 || az < 45 ? 'Nord' : az < 135 ? 'Est' : az < 225 ? 'Sud' : 'Ouest';
    // voisin : face contenant un point 1,2 m à l'extérieur (au tiers et aux deux tiers du côté)
    const voisins = new Set(); let voie = false, largeur = null;
    for (const t of [0.3, 0.5, 0.7]) {
      const px = a[0] + (b[0] - a[0]) * t + nx * 1.2, py = a[1] + (b[1] - a[1]) * t + ny * 1.2;
      const f = D.findParcel(idx, [[px, py]]);
      const num = f.poly ? D.guessNumber(D.textsInside(M, f.poly, textFilter)) : '';
      if (num && f.poly && Math.abs(D.polyArea(f.poly)) < 20000) voisins.add(num); else voie = true;
    }
    if (voie && !voisins.size) {
      // largeur de la voie : premier trait rencontré en face (rayon depuis le milieu du côté)
      const R = 80, qx = mx + nx * R, qy = my + ny * R; let best = Infinity;
      for (const s of idx.query(Math.min(mx, qx) - 1, Math.min(my, qy) - 1, Math.max(mx, qx) + 1, Math.max(my, qy) + 1)) {
        const t = rayHit(mx, my, nx, ny, s); if (t != null && t > 0.5 && t < best) {
          // ignorer un trait parallèle quasi colinéaire au côté lui-même
          best = t;
        }
      }
      if (isFinite(best) && best < R) largeur = Math.round(best * 2) / 2;
    }
    out.push({ i, cote, voisins: [...voisins], voie: voie && !voisins.size, largeur, long: L });
  }
  // regroupement par côté
  const C = {};
  for (const e of out) {
    const c = C[e.cote] || (C[e.cote] = { lots: new Set(), voies: [] });
    e.voisins.forEach(v => c.lots.add(v)); if (e.voie) c.voies.push(e.largeur);
  }
  const ordre = ['Nord', 'Sud', 'Est', 'Ouest'], txt = {};
  for (const k of ordre) {
    const c = C[k]; if (!c) continue; const parts = [];
    const lots = [...c.lots].sort((x, y) => parseInt(x) - parseInt(y));
    if (lots.length) parts.push(lots.length > 1 ? 'les lots ' + lots.slice(0, -1).join(', ') + ' et ' + lots[lots.length - 1] : 'le lot ' + lots[0]);
    if (c.voies.length) { const w = c.voies.filter(v => v != null); const lw = w.length ? Math.max(...w) : null; parts.push(lw ? 'une voie de ' + f2(lw) + ' m' : 'une voie'); }
    txt[k] = parts.join(' et ');
  }
  return txt;
}
function rayHit(ox, oy, dx, dy, s) {
  const sx = s[2] - s[0], sy = s[3] - s[1], den = dx * sy - dy * sx; if (Math.abs(den) < 1e-12) return null;
  const wx = s[0] - ox, wy = s[1] - oy, t = (wx * sy - wy * sx) / den, u = (wx * dy - wy * dx) / den;
  return (u >= -1e-9 && u <= 1 + 1e-9) ? t : null;
}

// ------------------------------------------------------------ appariement plan / levé
// Pour chaque sommet théorique, point levé le plus proche (tolérance en m)
export function apparier(P, leves, tol) {
  return P.map(p => { let best = null, bd = tol; for (const q of leves) { const d = Math.hypot(q.x - p[0], q.y - p[1]); if (d <= bd) { bd = d; best = q; } } return best ? { pt: best, ecart: bd } : null; });
}

// ------------------------------------------------------------ Word (.docx) minimal, sans dépendance
const X = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BODY = 'Bookman Old Style', HEAD = 'Tw Cen MT', BLUE = '0070C0';
function run(t, o = {}) {
  const pr = `<w:rFonts w:ascii="${o.font || BODY}" w:hAnsi="${o.font || BODY}" w:cs="${o.font || BODY}"/>` + (o.b ? '<w:b/><w:bCs/>' : '') + (o.i ? '<w:i/>' : '') + (o.u ? '<w:u w:val="single"/>' : '') + (o.color ? `<w:color w:val="${o.color}"/>` : '') + `<w:sz w:val="${o.sz || 20}"/><w:szCs w:val="${o.sz || 20}"/>` + (o.sup ? '<w:vertAlign w:val="superscript"/>' : '');
  return String(t).split('\n').map((x, k) => (k ? '<w:r><w:br/></w:r>' : '') + `<w:r><w:rPr>${pr}</w:rPr><w:t xml:space="preserve">${X(x)}</w:t></w:r>`).join('');
}
// texte enrichi léger : **gras**
function rich(t, o = {}) { return String(t).split(/(\*\*[^*]+\*\*)/).map(s => s.startsWith('**') ? run(s.slice(2, -2), Object.assign({}, o, { b: true })) : s ? run(s, o) : '').join(''); }
function para(runs, o = {}) {
  const pp = `<w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.pageBefore ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 120 : o.after}" w:line="${o.line || 276}" w:lineRule="auto"/>${o.ind ? `<w:ind w:left="${o.ind}" w:hanging="${o.hang || 0}"/>` : ''}<w:jc w:val="${o.jc || 'both'}"/></w:pPr>`;
  return `<w:p>${pp}${runs}</w:p>`;
}
const H = (t) => para(run(t, { font: HEAD, b: true, u: true, color: BLUE, sz: 22 }), { before: 240, after: 120, keep: true, jc: 'left' });
const check = (t) => para(run('\u2713 ', { font: 'Segoe UI Symbol', sz: 20 }) + rich(t), { ind: 720, hang: 360, after: 40, jc: 'left' });
function cell(content, o = {}) {
  const w = o.w ? `<w:tcW w:w="${o.w}" w:type="dxa"/>` : '';
  const b = o.noBorder ? '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>' : '';
  return `<w:tc><w:tcPr>${w}${o.vm ? `<w:vMerge${o.vm === 'start' ? ' w:val="restart"' : ''}/>` : ''}${b}<w:vAlign w:val="center"/></w:tcPr>${content || '<w:p/>'}</w:tc>`;
}
function table(rows, widths, o = {}) {
  const bd = o.noBorder ? '<w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders>' : '<w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders>';
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/>${o.center ? '<w:jc w:val="center"/>' : ''}${bd}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
}
const tr = (cells, h) => `<w:tr>${h ? `<w:trPr><w:trHeight w:val="${h}"/></w:trPr>` : ''}${cells.join('')}</w:tr>`;
const cp = (t, o = {}) => para(run(t, Object.assign({ sz: 18 }, o)), { after: 0, jc: o.jc || 'center', keep: o.keep });
function image(rid, idn, wEmu, hEmu, name) {
  return `<w:p><w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${wEmu}" cy="${hEmu}"/><wp:docPr id="${idn}" name="${X(name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${idn}" name="${X(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

// d : données du certificat ; imgs : [{name, bytes:Uint8Array, type:'png'|'jpeg', w, h, titre}]
export function buildDocx(d, imgs) {
  const objet = `LE LOT ${d.lot} ILOT ${d.ilot}${d.tf ? ' TITRE FONCIER N°' + d.tf : ''}${d.communeTF ? ' DE ' + d.communeTF.toUpperCase() : ''}`;
  const court = `lot ${d.lot} ilot ${d.ilot}${d.tf ? ' titre foncier numéro ' + d.tf : ''}${d.communeTF ? ' de ' + d.communeTF : ''}`;
  let b = '';
  b += para(run('CERTIFICAT DE LOCALISATION', { font: HEAD, b: true, color: BLUE, sz: 24 }), { jc: 'center', after: 0 });
  b += para(run('PORTANT SUR ' + objet, { font: HEAD, b: true, color: BLUE, sz: 24 }), { jc: 'center', after: 0 });
  b += para(run('SISE A ' + (d.lieu || '').toUpperCase(), { font: HEAD, b: true, color: BLUE, sz: 24 }), { jc: 'center', after: 360 });
  const dem = d.demQualite === 'notaire' ? `de l'étude de **Maître ${d.demNom}** Notaire${d.demAdr ? ', ' + d.demAdr : ''}` : `de **${d.demNom}**${d.demAdr ? ', ' + d.demAdr : ''}`;
  b += para(rich(`En application de ${d.loi}, et à la demande ${dem},`));
  b += para(rich(`Nous, **${d.geoNom}, ${d.geoTitre}${d.geoAdr ? ', ' + d.geoAdr : ''}${d.geoTel ? ', téléphone : ' + d.geoTel : ''}**${d.geoMail ? ' email : **' + d.geoMail + '**' : ''}, nous sommes rendus le ${dateLongue(d.dateVisite)}${d.heureVisite ? ' à ' + heureLongue(d.heureVisite) : ''} à ${d.lieu}${d.commune ? ', dans la commune de ' + d.commune : ''} dans le but de relever les éléments planimétriques pour l'établissement du **Certificat de Localisation** du ${court}.`));
  b += H('LOCALISATION DU ' + objet);
  b += para(rich(`D'une contenance de ${fmtM2(d.surfTitre)} m², d'après ${d.docRef} que nous avons reçu ; le ${court} est situé à ${d.lieu}. C'est un terrain ${d.nature}.`));
  b += para(run('Il est limité :'), { after: 40, jc: 'left' });
  for (const k of ['Nord', 'Sud', 'Est', 'Ouest']) if (d.limites[k]) b += check(`${k === 'Est' || k === 'Ouest' ? "à l'" + k.toLowerCase() : 'au ' + k} par ${d.limites[k]}`);
  b += H('REFERENCE DU ' + objet);
  if (d.tf) b += para(rich(`Le titre foncier ${d.tf} est inscrit dans le livre foncier de ${(d.livre || d.communeTF || '').toUpperCase()}, au bordereau analytique de la conservation foncière.`));
  b += para(rich(`${d.tf ? 'Le titre foncier ' + d.tf : 'Le lot ' + d.lot} est au nom de **${d.proprio}**, d'après ${d.docRef}${d.docEmetteur ? ' délivré par ' + d.docEmetteur : ''}${d.docDate ? ' en date du ' + dateLongue(d.docDate, false) : ''}.`));
  b += H('ELEMENTS DU LEVE TOPOGRAPHIQUE :');
  b += para(run(`Le lot objet du présent certificat de localisation est ${d.etat}.`), { after: 40 });
  if (d.clotures) b += para(run(d.clotures), { after: 40 });
  b += para(run('Nous avons observé les limites et cela nous a permis de ressortir les mesures du terrain.'), { after: 40 });
  b += para(run('Après les relevés planimétriques, nous avons obtenu les résultats suivants :'), { keep: true });
  // tableau des distances : une ligne par borne, distances fusionnées sur deux lignes
  // le tableau reste d'un seul tenant (paragraphes « lié au suivant » sauf la dernière ligne)
  const W = [1300, 2600, 2600], K = { b: true, keep: true }, rows = [tr([cell(cp('BORNES', K), { w: W[0] }), cell(cp('DISTANCES REELLES', K), { w: W[1] }), cell(cp('DISTANCES OBSERVEES', K), { w: W[2] })], 300)];
  d.cotes.forEach((c, j) => {
    const last = j === d.cotes.length - 1, k1 = { keep: true }, k2 = { keep: !last };
    rows.push(tr([cell(cp(c.de, k1), { w: W[0] }), cell(cp(c.reelle, k1), { w: W[1], vm: 'start' }), cell(cp(c.observee, k1), { w: W[2], vm: 'start' })], 280));
    rows.push(tr([cell(cp(c.a, k2), { w: W[0] }), cell(para('', { after: 0, keep: !last }), { w: W[1], vm: 'cont' }), cell(para('', { after: 0, keep: !last }), { w: W[2], vm: 'cont' })], 280));
  });
  b += table(rows, W) + para('', { after: 60 });
  b += H("COEFFICIENT D'OCCUPATION DU " + objet);
  const cos = [['Superficie réelle du titre foncier', fmtM2(d.surfTitre) + ' m²'], ['Superficie obtenue après relevé', fmtM2(d.surfLeve) + ' m²'], ['Superficie bâtie :', fmtM2(d.surfBatie) + ' m²'], ["Coefficient d'occupation du sol (bâti)", d.cosBati + ' %'], ["Coefficient d'occupation du sol (non bâti)", d.cosNonBati + ' %']];
  b += table(cos.map(r => tr([cell(para(run(r[0]), { after: 0, jc: 'left' }), { w: 5200, noBorder: true }), cell(para(run(r[1], { b: true }), { after: 0, jc: 'right' }), { w: 1600, noBorder: true })])), [5200, 1600], { noBorder: true });
  b += H('CONCLUSION');
  b += para(run(d.conclusion, { b: true }));
  b += para(run(`Fait à ${d.lieuSignature || 'Abidjan'} le, ${dateLongue(d.dateCertificat, false).toUpperCase()}`, { b: true }), { jc: 'right', before: 240, after: 0 });
  b += para(run(d.geoSignTitre || 'Le Géomètre Expert Agréé', { b: true }), { jc: 'right', after: 0 });
  b += para(run(d.geoNom), { jc: 'right', after: 0 });
  // annexes
  b += para(run('ANNEXES', { font: HEAD, sz: 144 }), { jc: 'center', pageBefore: true, before: 4800 });
  const rels = []; let k = 0, title = '';
  imgs.forEach((im, i) => {
    const rid = 'rIdImg' + (i + 1), file = 'image' + (i + 1) + '.' + (im.type === 'png' ? 'png' : 'jpeg'); rels.push({ rid, file, bytes: im.bytes });
    const maxW = 6.3 * 914400, maxH = 8.3 * 914400; let w = maxW, h = maxW * im.h / im.w; if (h > maxH) { h = maxH; w = maxH * im.w / im.h; }
    if (im.titre && im.titre !== title) { b += para(run(im.titre, { font: HEAD, sz: 22, b: true }), { pageBefore: i === 0 || im.page, jc: 'left', after: 120 }); title = im.titre; }
    b += image(rid, ++k, Math.round(w), Math.round(h), file);
  });
  const sect = `<w:sectPr><w:footerReference w:type="default" r:id="rIdFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1134" w:bottom="1417" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${b}${sect}</w:body></w:document>`;
  const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="9355"/></w:tabs></w:pPr>${run(d.reference || '', { color: '4F81BD', sz: 16 })}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:tab/></w:r>${run(d.piedCabinet || '', { color: '4F81BD', sz: 16 })}</w:p></w:ftr>`;
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Certificat de localisation – lot ${X(d.lot)} îlot ${X(d.ilot)}</dc:title><dc:creator>${X(d.geoNom)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>${rels.map(r => `<Relationship Id="${r.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${r.file}"/>`).join('')}</Relationships>`,
    'word/document.xml': doc,
    'word/footer1.xml': footer
  };
  rels.forEach(r => { files['word/media/' + r.file] = r.bytes; });
  return files;
}
