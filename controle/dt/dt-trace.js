/* GéoPrisme · Traçabilité des dossiers techniques : enregistrement, QR code, registre */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const URL_VERIF = 'https://geoprisme.com/verif/?c=';
const sb = () => window.gpSB;
// Cible du registre : GéoPrisme par défaut ; la plateforme OGECI définit window.gpDTCible (registre national).
const C = () => Object.assign({ table: 'dt_registre', verif: URL_VERIF, pied: 'Généré par l’application GéoPrisme. Authenticité : scanner le QR code ou saisir le code sur geoprisme.com/verif', admin: () => window.gpMe && window.gpMe.role === 'admin', par: l => (window.gpG && window.gpG.techName ? window.gpG.techName(l.genere_par) : '') || '—' }, window.gpDTCible || {});

async function sha256(txt) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Empreinte du dossier : même parcelle, mêmes bornes, mêmes demandeurs => même enregistrement (pas de doublon). */
export function empreinte(d) {
  return sha256(JSON.stringify({ n: d.nature, c: d.centre, l: d.lotissement, i: d.ilot, lot: d.lot, dem: d.demandeurs, b: d.bornes.map(b => [b.nom, Math.round(b.x * 1000), Math.round(b.y * 1000)]) }));
}

/** Enregistre le dossier dans le registre (ou retrouve l'enregistrement identique) et renvoie { numero, code, url, nouveau }. */
export async function enregistrer(d) {
  if (!sb()) throw new Error('connexion à la base indisponible');
  const emp = await empreinte(d);
  const deja = await sb().from(C().table).select('numero,code').eq('empreinte', emp).is('annule_le', null).order('id', { ascending: false }).limit(1);
  if (deja.error) throw new Error(/does not exist|relation/i.test(deja.error.message) ? 'registre absent : exécutez le script « gestion étape 12 » dans Supabase' : deja.error.message);
  if (deja.data && deja.data.length) return { ...deja.data[0], url: C().verif + deja.data[0].code, nouveau: false };
  const n = d.bornes.length, cx = d.bornes.reduce((a, b) => a + b.x, 0) / n, cy = d.bornes.reduce((a, b) => a + b.y, 0) / n;
  const r = await sb().from(C().table).insert({
    nature: d.nature || 'MORCELLEMENT', centre: d.centre || '', lotissement: d.lotissement || '', ilot: d.ilot || '', lot: d.lot || '',
    surface_m2: Math.round(d.calc.surface * 1000) / 1000, nb_bornes: n, systeme: d.systeme || '', x: Math.round(cx * 1000) / 1000, y: Math.round(cy * 1000) / 1000,
    demandeurs: (d.demandeurs || []).join(' ; '), empreinte: emp
  }).select('numero,code').single();
  if (r.error) throw new Error(r.error.message);
  return { ...r.data, url: C().verif + r.data.code, nouveau: true };
}

// ------------------------------------------------------------ QR code
async function lib() {
  if (window.qrcode) return window.qrcode;
  await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('./vendor/qrcode.js?v=1', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
  return window.qrcode;
}
/** Matrice du QR code (true = module noir), correction d'erreur M. */
export async function matrice(texte) {
  const q = (await lib())(0, 'M'); q.addData(texte); q.make();
  const n = q.getModuleCount(), m = [];
  for (let r = 0; r < n; r++) { const ligne = []; for (let c = 0; c < n; c++) ligne.push(q.isDark(r, c)); m.push(ligne); }
  return m;
}
/** Image PNG du QR code (octets), avec la marge blanche réglementaire de 4 modules. */
export async function png(m, px = 8) {
  const n = m.length, t = (n + 8) * px, cv = document.createElement('canvas'); cv.width = cv.height = t;
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, t, t); g.fillStyle = '#000';
  m.forEach((l, r) => l.forEach((v, c) => { if (v) g.fillRect((c + 4) * px, (r + 4) * px, px, px); }));
  const url = cv.toDataURL('image/png'), bin = atob(url.split(',')[1]);
  const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i);
  return { octets: o, taille: t, dataUrl: url };
}

// ------------------------------------------------------------ RTF : pied de page avec le QR code sur chaque page
const rtfTxt = s => String(s).replace(/[\\{}]/g, c => '\\' + c).replace(/[^\x00-\x7f]/g, ch => { const k = ch.charCodeAt(0); return k < 256 ? "\\'" + k.toString(16).padStart(2, '0') : '\\u' + (k > 32767 ? k - 65536 : k) + '?'; });
export function piedRTF(img, trace) {
  const hex = [...img.octets].map(b => b.toString(16).padStart(2, '0')).join('').replace(/(.{128})/g, '$1\n');
  const cote = 1020; // 1,8 cm
  return '{\\footer\\pard\\plain\\ql\\f1\\fs14\\tx1300 {\\pict\\pngblip\\picw' + img.taille + '\\pich' + img.taille + '\\picwgoal' + cote + '\\pichgoal' + cote + '\n' + hex + '}\\tab ' +
    rtfTxt('Dossier technique n° ' + trace.numero + ' · code de vérification ' + trace.code) + '\\line\\tab ' +
    rtfTxt(C().pied) + '\\par}\n';
}
export function avecPied(rtf, pied) {
  const k = rtf.indexOf('\\widowctrl\\f1\\fs20\n');
  return k < 0 ? rtf : rtf.slice(0, k + 19) + pied + rtf.slice(k + 19);
}

// ------------------------------------------------------------ calque DXF : QR code dans le coin bas, sous la fenêtre du plan
export function qrCalque(cal, m, trace, x0 = 9.0, y0 = 1.8, cote = 2.4) {
  const n = m.length, k = cote / n;
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!m[r][c]) { c++; continue; }
      let f = c; while (f + 1 < n && m[r][f + 1]) f++;
      const y1 = y0 + cote - r * k, yb = y1 - k;
      cal.ents.push({ k: 'solid', l: 'QRCODE', x0: x0 + c * k, y0: yb, x1: x0 + (f + 1) * k, y1 });
      c = f + 1;
    }
  }
  cal.ents.push({ k: 'text', l: 'QRCODE', x: x0 + cote / 2, y: y0 - 0.3, h: 0.16, s: trace.numero + '  ' + trace.code, rot: 0, al: 'c', w: 1 });
  cal.ents.push({ k: 'text', l: 'QRCODE', x: x0 + cote / 2, y: y0 - 0.55, h: 0.13, s: 'geoprisme.com/verif', rot: 0, al: 'c', w: 1 });
}

// ------------------------------------------------------------ registre (liste interne)
let lignes = [];
const dfr = d => d ? new Date(d).toLocaleDateString('fr-FR') + ' ' + new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
export async function chargerRegistre() {
  const box = $('dtRegList'); if (!box || !sb()) return;
  const r = await sb().from(C().table).select('*').order('id', { ascending: false }).limit(500);
  if (r.error) { box.innerHTML = '<p class="msg">Registre indisponible : exécutez le script « gestion étape 12 » dans Supabase.</p>'; return; }
  lignes = r.data || []; rendre();
}
function rendre() {
  const box = $('dtRegList'), q = ($('dtRegQ').value || '').trim().toLowerCase();
  const admin = C().admin();
  const rows = lignes.filter(l => !q || [l.numero, l.code, l.lot, l.ilot, l.lotissement, l.centre, l.demandeurs].join(' ').toLowerCase().includes(q));
  $('dtRegKpi').textContent = lignes.length + ' dossier' + (lignes.length > 1 ? 's' : '') + ' enregistré' + (lignes.length > 1 ? 's' : '') + ' · ' + lignes.filter(l => l.annule_le).length + ' annulé(s) · ' + lignes.reduce((a, l) => a + (l.nb_verifications || 0), 0) + ' vérification(s) par QR code';
  box.innerHTML = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Code</th><th>Généré le</th><th>Parcelle</th><th>Demandeur</th><th>Surface</th><th>Par</th><th>Vérifié</th><th>État</th>' + (admin ? '<th></th>' : '') + '</tr></thead><tbody>' + rows.map(l =>
    '<tr><td><strong>' + esc(l.numero) + '</strong></td><td><code>' + esc(l.code) + '</code></td><td>' + dfr(l.genere_le) + '</td><td>' + esc([l.lotissement, l.ilot && 'îlot ' + l.ilot, l.lot && 'lot ' + l.lot].filter(Boolean).join(' · ')) + '<br><span class="muted">' + esc(l.nature) + (l.centre ? ' · ' + esc(l.centre) : '') + '</span></td><td>' + esc(l.demandeurs) + '</td><td>' + (l.surface_m2 != null ? Number(l.surface_m2).toLocaleString('fr-FR', { minimumFractionDigits: 3 }) + ' m²' : '—') + '</td><td>' + esc(C().par(l)) + '</td><td>' + (l.nb_verifications ? l.nb_verifications + ' fois<br><span class="muted">' + dfr(l.derniere_verification) + '</span>' : '—') + '</td><td>' +
    (l.annule_le ? '<span class="pill ko">Annulé</span><br><span class="muted">' + esc(l.motif_annulation || '') + '</span>' : '<span class="pill ok">Valide</span>') + '</td>' +
    (admin ? '<td>' + (l.annule_le ? '<button class="btn small sec" type="button" data-retablir="' + l.id + '">Rétablir</button>' : '<button class="btn small sec" type="button" data-annuler="' + l.id + '">Annuler</button>') + '</td>' : '') + '</tr>').join('') + '</tbody></table>'
    : '<p class="muted">' + (lignes.length ? 'Aucun dossier ne correspond.' : 'Aucun dossier technique généré pour l’instant.') + '</p>';
  box.querySelectorAll('[data-annuler]').forEach(b => b.addEventListener('click', () => {
    const tr = b.closest('td'); tr.innerHTML = '<input type="text" placeholder="Motif de l’annulation" style="min-width:180px"> <button class="btn small" type="button">Confirmer</button>';
    const inp = tr.querySelector('input'); inp.focus();
    tr.querySelector('button').addEventListener('click', async () => {
      if (!inp.value.trim()) { inp.focus(); return; }
      const r = await sb().from(C().table).update({ annule_le: new Date().toISOString(), motif_annulation: inp.value.trim() }).eq('id', +b.dataset.annuler);
      if (r.error) alertMsg(r.error.message); chargerRegistre();
    });
  }));
  box.querySelectorAll('[data-retablir]').forEach(b => b.addEventListener('click', async () => {
    const r = await sb().from(C().table).update({ annule_le: null }).eq('id', +b.dataset.retablir);
    if (r.error) alertMsg(r.error.message); chargerRegistre();
  }));
}
function alertMsg(t) { if (window.gpG && window.gpG.toast) window.gpG.toast(t); }
if ($('dtRegQ')) $('dtRegQ').addEventListener('input', rendre);
if ($('dtRegReload')) $('dtRegReload').addEventListener('click', chargerRegistre);
addEventListener('gp-data', chargerRegistre);
if (window.gpSB) setTimeout(chargerRegistre, 0);
