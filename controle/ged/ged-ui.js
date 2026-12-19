/* GéoPrisme · Gestion électronique des documents (GED) : dépôt, versions, verrouillage, états, recherche, archivage */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dfr = d => { if (!d) return '—'; const p = String(d).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
const dtfr = d => { const x = new Date(d); return x.toLocaleDateString('fr-FR') + ' ' + x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const taille = n => n < 1024 ? n + ' o' : n < 1048576 ? (n / 1024).toFixed(0) + ' Ko' : (n / 1048576).toFixed(1).replace('.', ',') + ' Mo';

export const CAT = { devis: 'Devis', bon_commande: 'Bon de commande', plan: 'Plan (DWG, DXF, PDF)', calcul: 'Calcul / carnet de terrain', rapport: 'Rapport / dossier technique', pieces_client: 'Pièces du client', correspondance: 'Correspondance', photo: 'Photo', facture: 'Facture', autre: 'Autre' };
export const ETAT = { projet: ['Projet', 'na'], discussion: ['En discussion', 'info'], a_reviser: ['À réviser', 'ko'], nouvelle_version: ['Nouvelle version', 'warn'], valide: ['Validé', 'ok'] };

let G = null, docs = [], cur = null, filt = { q: '', etat: '', cat: '', arch: false }, hits = null;
const sb = () => window.gpSB, me = () => window.gpMe, admin = () => me() && me().role === 'admin';
const voitArch = () => admin() || (me() && me().acces_archives);
const dossier = id => (G ? G.dossiers : []).find(d => d.id === id);
const docRef = d => { const a = dossier(d.dossier_id); return (a ? G.refTxt(a) : 'Affaire ' + d.dossier_id) + ' · D' + String(d.sequence).padStart(2, '0'); };
const pill = d => d.archive_le ? '<span class="pill arch">Archivé le ' + dfr(d.archive_le) + '</span>' : '<span class="pill ' + ETAT[d.etat][1] + '">' + ETAT[d.etat][0] + '</span>';
const lock = d => d.version === 0 ? '<span class="muted">sans fichier</span>' : d.verrouille ? '🔒 v' + d.version : '<strong style="color:#8a5a00">🔓 v' + d.version + ' ouvert</strong>';

function opts(sel, obj, first) { sel.innerHTML = (first ? '<option value="">' + first + '</option>' : '') + Object.keys(obj).map(k => '<option value="' + k + '">' + (Array.isArray(obj[k]) ? obj[k][0] : obj[k]) + '</option>').join(''); }
opts($('gdCat'), CAT); opts($('gdnCat'), CAT); opts($('gdFEtat'), ETAT, 'Tous'); opts($('gdFCat'), CAT, 'Toutes');

// ---------- chargement ----------
async function load() {
  G = window.gpG; if (!G || !sb()) return;
  const r = await sb().from('documents').select('*').order('cree_le', { ascending: false });
  if (r.error) { $('gdList').innerHTML = '<p class="msg">Documents indisponibles : exécutez le script « gestion étape 2 » dans Supabase.</p>'; $('dtDocs').innerHTML = ''; return; }
  docs = r.data || [];
  $('gdArchWrap').classList.toggle('hide', !voitArch());
  renderList(); if (cur) renderAffaire(cur);
}
addEventListener('gp-data', load);
addEventListener('gp-dossier', e => { cur = e.detail.id; renderAffaire(cur); });
if (window.gpG) load();

// ---------- liste globale ----------
function renderList() {
  const vis = docs.filter(d => filt.arch || !d.archive_le);
  const n = k => vis.filter(d => !d.archive_le && d.etat === k).length;
  $('gdKpi').innerHTML = Object.keys(ETAT).map(k => '<div class="kpi"><strong>' + n(k) + '</strong><span>' + ETAT[k][0] + '</span></div>').join('');
  const q = filt.q.trim().toLowerCase();
  let rows = vis.filter(d => (!filt.etat || d.etat === filt.etat) && (!filt.cat || d.categorie === filt.cat));
  if (q) {
    const a = d => { const x = dossier(d.dossier_id); return x ? [G.refTxt(x), x.client_nom, x.objet, x.mots_cles].join(' ') : ''; };
    const loc = new Set(rows.filter(d => [docRef(d), d.titre, d.mots_cles, CAT[d.categorie], a(d)].join(' ').toLowerCase().includes(q)).map(d => d.id));
    const fts = hits || new Map();
    rows = rows.filter(d => loc.has(d.id) || fts.has(d.id)).sort((x, y) => (fts.get(y.id)?.rang || 0) - (fts.get(x.id)?.rang || 0));
  }
  $('gdList').innerHTML = rows.length ? table(rows, true) : '<p class="muted">' + (docs.length ? 'Aucun document ne correspond.' : 'Aucun document pour l’instant. Ajoutez-en avec le formulaire ci-dessous.') + '</p>';
  wire($('gdList'));
}
function table(rows, withAff) {
  return '<table class="stack"><thead><tr><th>Référence</th><th>Document</th>' + (withAff ? '<th>Client</th>' : '') + '<th>Version</th><th>Déposé</th><th>État</th></tr></thead><tbody>' + rows.map(d => {
    const a = dossier(d.dossier_id), h = hits && hits.get(d.id);
    return '<tr class="gdRow" data-doc="' + d.id + '" tabindex="0"><td><strong>' + esc(docRef(d)) + '</strong></td><td>' + esc(d.titre) + '<br><span class="muted">' + esc(CAT[d.categorie]) + (d.mots_cles ? ' · ' + esc(d.mots_cles) : '') + '</span>' + (h && h.extrait ? '<br><span style="font-size:13px">… ' + esc(h.extrait).replace(/«/g, '<mark>').replace(/»/g, '</mark>') + ' …</span>' : '') + '</td>' + (withAff ? '<td>' + esc(a ? a.client_nom : '') + '</td>' : '') + '<td>' + lock(d) + '</td><td>' + dfr(d.modifie_le) + '<br><span class="muted">' + esc(G.techName(d.cree_par)) + '</span></td><td>' + pill(d) + '</td></tr>';
  }).join('') + '</tbody></table>';
}
function wire(box) {
  box.querySelectorAll('.gdRow').forEach(tr => {
    tr.addEventListener('click', () => openDoc(+tr.dataset.doc));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') openDoc(+tr.dataset.doc); });
  });
}
let tq = null;
$('gdQ').addEventListener('input', e => {
  filt.q = e.target.value; clearTimeout(tq);
  if (filt.q.trim().length < 2) { hits = null; renderList(); return; }
  renderList();
  tq = setTimeout(async () => {
    const r = await sb().rpc('recherche_documents', { q: filt.q.trim() });
    hits = new Map((r.data || []).map(h => [h.document_id, h])); renderList();
  }, 350);
});
$('gdFEtat').addEventListener('change', e => { filt.etat = e.target.value; renderList(); });
$('gdFCat').addEventListener('change', e => { filt.cat = e.target.value; renderList(); });
$('gdArch').addEventListener('change', e => { filt.arch = e.target.checked; renderList(); });

// ---------- documents d'une affaire ----------
function renderAffaire(id) {
  const rows = docs.filter(d => d.dossier_id === id);
  const live = rows.filter(d => !d.archive_le), arch = rows.length - live.length;
  $('dtDocs').innerHTML = (live.length ? table(live, false) : '<p class="muted" style="margin:0">Aucun document pour cette affaire.</p>') + (arch ? '<p class="muted" style="font-size:13px">' + arch + ' document' + (arch > 1 ? 's' : '') + ' archivé' + (arch > 1 ? 's' : '') + ' : voir l’onglet Documents, case « Afficher les archives ».</p>' : '');
  wire($('dtDocs'));
}

// ---------- dépôt ----------
let statusId = 'gdStatus';
function status(t, warn) { const el = $(statusId); el.textContent = t; el.style.color = warn ? '#b3261e' : ''; }
async function deposer(doc, f, commentaire) {
  const a = dossier(doc.dossier_id);
  status('Lecture du texte de ' + f.name + ' pour la recherche…');
  let texte = '';
  try { const T = await import('./ged-texte.js?v=1'); texte = await T.extraire(f, status); } catch (e) { texte = ''; }
  status('Envoi de ' + f.name + ' (' + taille(f.size) + ')…');
  const safe = f.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
  const chemin = doc.dossier_id + '/' + doc.id + '/v' + (doc.version + 1) + '_' + Date.now() + '_' + safe;
  const up = await sb().storage.from('ged').upload(chemin, f, { contentType: f.type || 'application/octet-stream', upsert: false });
  if (up.error) throw new Error(/exceed|size|large/i.test(up.error.message) ? 'fichier trop volumineux (50 Mo au plus)' : up.error.message);
  const r = await sb().from('document_versions').insert({ document_id: doc.id, chemin, nom_fichier: f.name, taille: f.size, type_mime: f.type || '', commentaire: commentaire || '', texte: texte.slice(0, 400000) }).select('id,version').single();
  if (r.error) { throw new Error(r.error.message); }
  await G.journal(doc.dossier_id, 'Document ' + docRef(doc).split(' · ').pop() + ' « ' + doc.titre + ' » : ' + (r.data.version > 1 ? 'nouvelle version v' + r.data.version : 'déposé') + ' (' + f.name + ').' + (commentaire ? ' ' + commentaire : ''));
  return r.data.version;
}
// p = préfixe des champs : 'gd' (fiche d'une affaire) ou 'gdn' (onglet Documents)
async function ajouter(p, dossierId) {
  statusId = p + 'Status';
  const files = [...$(p + 'File').files];
  if (!dossierId) { status('Choisissez l’affaire.', true); return; }
  if (!files.length) { status('Choisissez au moins un fichier.', true); return; }
  const btn = $(p + 'Go'); btn.disabled = true; let ok = 0;
  for (const f of files) {
    const titre = files.length === 1 && $(p + 'Titre').value.trim() ? $(p + 'Titre').value.trim() : f.name.replace(/\.[^.]+$/, '');
    const r = await sb().from('documents').insert({ dossier_id: dossierId, titre, categorie: $(p + 'Cat').value, mots_cles: $(p + 'Mots').value.trim() }).select().single();
    if (r.error) { status('Création refusée : ' + r.error.message, true); continue; }
    try { await deposer(r.data, f); ok++; } catch (err) { status(f.name + ' : envoi impossible, ' + err.message + '. La fiche est créée, vous pourrez y déposer le fichier.', true); }
  }
  btn.disabled = false;
  if (ok) { $(p + 'File').value = ''; $(p + 'Titre').value = ''; status(ok + ' document' + (ok > 1 ? 's déposés et verrouillés.' : ' déposé et verrouillé.')); G.toast(ok + ' document' + (ok > 1 ? 's' : '') + ' déposé' + (ok > 1 ? 's' : '') + '.'); }
  statusId = 'gdStatus';
  dispatchEvent(new Event('gp-reload'));
}
$('gdForm').addEventListener('submit', e => { e.preventDefault(); ajouter('gd', cur); });
$('gdnForm').addEventListener('submit', e => { e.preventDefault(); ajouter('gdn', +$('gdnAff').value); });
function remplirAffaires() {
  G = G || window.gpG; const sel = $('gdnAff'); if (!sel || !G) return; const v = sel.value;
  const ds = (G.dossiers || []).filter(d => d.statut !== 'annule').slice().sort((a, b) => (b.id - a.id));
  sel.innerHTML = '<option value="">— Choisir l’affaire —</option>' + ds.map(d => '<option value="' + d.id + '">' + esc(G.refTxt(d) + ' · ' + (d.client_nom || '') + (d.objet ? ' · ' + d.objet : '')) + '</option>').join('');
  if (v) sel.value = v;
  $('gdNewCard').classList.toggle('hide', !ds.length && !admin());
  const st = $('gdnStatus'), msg = 'Aucune affaire pour l’instant : créez d’abord une affaire dans « Affaires ».';
  if (!ds.length) st.textContent = msg; else if (st.textContent === msg) st.textContent = '';
}
addEventListener('gp-data', remplirAffaires); if (window.gpG) setTimeout(remplirAffaires, 0);
addEventListener('gp-reload', () => { const b = $('btnRefresh'); if (b) b.click(); });

// ---------- fiche document ----------
async function openDoc(id) {
  const d = docs.find(x => x.id === id); if (!d) return;
  const a = dossier(d.dossier_id);
  $('gdDT').textContent = docRef(d) + ' · ' + d.titre;
  $('gdDSub').textContent = CAT[d.categorie] + (a ? ' · ' + a.client_nom + (a.objet ? ' · ' + a.objet : '') : '');
  $('gdDlg').classList.remove('hide');
  $('gdDBody').innerHTML = '<p class="muted">Chargement…</p>';
  const r = await sb().from('document_versions').select('id,version,chemin,nom_fichier,taille,commentaire,cree_par,cree_le').eq('document_id', id).order('version', { ascending: false });
  const vs = r.data || [];
  const peutDeposer = !d.archive_le && (d.version === 0 || !d.verrouille);
  let h = '<div class="row" style="gap:8px;align-items:center">' + pill(d) + ' ' + lock(d) + (d.mots_cles ? ' <span class="muted">Mots-clés : ' + esc(d.mots_cles) + '</span>' : '') + '</div>';
  h += '<h4 style="margin:14px 0 6px;color:var(--navy)">Versions</h4>' + (vs.length ? '<table class="stack"><thead><tr><th>Version</th><th>Fichier</th><th>Déposé</th><th></th></tr></thead><tbody>' + vs.map(v => '<tr><td><strong>v' + v.version + '</strong>' + (v.version === d.version ? ' <span class="muted">(en vigueur)</span>' : '') + '</td><td>' + esc(v.nom_fichier) + '<br><span class="muted">' + taille(v.taille) + (v.commentaire ? ' · ' + esc(v.commentaire) : '') + '</span></td><td>' + dtfr(v.cree_le) + '<br><span class="muted">' + esc(G.techName(v.cree_par)) + '</span></td><td><button class="btn small sec" type="button" data-dl="' + v.id + '">Télécharger</button></td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucun fichier.</p>');
  if (peutDeposer) h += '<div class="gd-acts"><div style="flex:2 1 220px"><label class="lbl" for="gdNv">' + (d.version ? 'Nouvelle version' : 'Fichier') + '</label><input type="file" id="gdNv"></div><div style="flex:2 1 200px"><label class="lbl" for="gdNvC">Ce qui change</label><input type="text" id="gdNvC" placeholder="Corrections demandées par le Cadastre…"></div><button class="btn small" type="button" id="gdNvGo">Déposer et verrouiller</button></div>';
  else if (!d.archive_le) h += '<p class="muted" style="font-size:13px;margin:10px 0">Document verrouillé : pour déposer une nouvelle version, l’administrateur doit d’abord le déverrouiller.</p>';
  if (!d.archive_le) {
    h += '<div class="gd-acts">';
    if (admin()) h += '<div><label class="lbl" for="gdEtat">État</label><select id="gdEtat">' + Object.keys(ETAT).map(k => '<option value="' + k + '"' + (k === d.etat ? ' selected' : '') + '>' + ETAT[k][0] + '</option>').join('') + '</select></div>';
    else h += '<button class="btn small sec" type="button" data-etat="a_reviser">Signaler « à réviser »</button><button class="btn small sec" type="button" data-etat="discussion">Soumettre à discussion</button>';
    if (admin() && d.verrouille && d.version > 0) h += '<div style="flex:2 1 220px"><label class="lbl" for="gdMotif">Motif du déverrouillage</label><input type="text" id="gdMotif" placeholder="Corrections du plan après visite"></div><button class="btn small sec" type="button" id="gdUnlock">Déverrouiller</button>';
    if (admin() && !d.verrouille && d.version > 0) h += '<button class="btn small sec" type="button" id="gdLock">Reverrouiller</button>';
    h += '</div><div class="gd-acts"><div><label class="lbl" for="gdArchD">Date d’archivage</label><input type="date" id="gdArchD" value="' + today() + '"></div><button class="btn small sec" type="button" id="gdArchGo">Archiver</button><span class="muted" style="font-size:13px;flex:1 1 200px">Un document archivé n’est plus visible que des personnes autorisées.</span></div>';
  } else if (admin()) h += '<div class="gd-acts"><button class="btn small sec" type="button" id="gdUnarch">Sortir des archives</button></div>';
  if (admin()) h += '<div class="gd-acts" style="background:#fbe7e6"><button class="btn small sec" type="button" id="gdDel" style="border-color:#b3261e;color:#b3261e">Supprimer le document et toutes ses versions</button><span id="gdDelOk"></span></div>';
  $('gdDBody').innerHTML = h;

  $('gdDBody').querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', async () => {
    const v = vs.find(x => x.id === +b.dataset.dl); b.disabled = true; b.textContent = 'Téléchargement…';
    const f = await sb().storage.from('ged').download(v.chemin); b.disabled = false; b.textContent = 'Télécharger';
    if (f.error || !f.data) { G.toast('Téléchargement impossible.'); return; }
    const u = URL.createObjectURL(f.data), l = document.createElement('a'); l.href = u; l.download = v.nom_fichier; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  }));
  const maj = async (o, msg) => {
    const r = await sb().from('documents').update(o).eq('id', d.id).select().single();
    if (r.error) { G.toast('Modification refusée : ' + r.error.message); return; }
    await G.journal(d.dossier_id, 'Document ' + docRef(d).split(' · ').pop() + ' « ' + d.titre + ' » : ' + msg);
    Object.assign(d, r.data); G.toast('Document mis à jour.'); dispatchEvent(new Event('gp-reload')); openDoc(d.id);
  };
  const on = (id, f) => { const el = $(id); if (el) el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'click', f); };
  on('gdNvGo', async () => {
    const f = $('gdNv').files[0]; if (!f) { G.toast('Choisissez le fichier.'); return; }
    $('gdNvGo').disabled = true; $('gdNvGo').textContent = 'Envoi…';
    try { const v = await deposer(d, f, $('gdNvC').value.trim()); G.toast('Version v' + v + ' déposée et verrouillée.'); dispatchEvent(new Event('gp-reload')); setTimeout(() => openDoc(d.id), 900); }
    catch (err) { G.toast('Envoi impossible : ' + err.message); $('gdNvGo').disabled = false; $('gdNvGo').textContent = 'Déposer et verrouiller'; }
  });
  on('gdEtat', e => maj({ etat: e.target.value }, 'état « ' + ETAT[e.target.value][0] + ' ».'));
  $('gdDBody').querySelectorAll('[data-etat]').forEach(b => b.addEventListener('click', () => maj({ etat: b.dataset.etat }, 'état « ' + ETAT[b.dataset.etat][0] + ' » demandé par ' + G.techName(me().id) + '.')));
  on('gdUnlock', () => { const m = $('gdMotif').value.trim(); if (!m) { G.toast('Indiquez le motif du déverrouillage.'); $('gdMotif').focus(); return; } maj({ verrouille: false }, 'déverrouillé pour une nouvelle version. Motif : ' + m); });
  on('gdLock', () => maj({ verrouille: true }, 'reverrouillé sans nouvelle version.'));
  on('gdArchGo', () => { const dt = $('gdArchD').value; if (!dt) return; maj({ archive_le: dt }, 'archivé le ' + dfr(dt) + '.'); });
  on('gdUnarch', () => maj({ archive_le: null }, 'sorti des archives.'));
  on('gdDel', () => {
    $('gdDelOk').innerHTML = '<strong style="color:#b3261e">Irréversible : ' + vs.length + ' fichier' + (vs.length > 1 ? 's' : '') + ' supprimé' + (vs.length > 1 ? 's' : '') + '.</strong> <button class="btn small" type="button" id="gdDelYes" style="background:#b3261e">Confirmer</button>';
    $('gdDelYes').addEventListener('click', async () => {
      if (vs.length) await sb().storage.from('ged').remove(vs.map(v => v.chemin));
      const r = await sb().from('documents').delete().eq('id', d.id);
      if (r.error) { G.toast('Suppression refusée.'); return; }
      await G.journal(d.dossier_id, 'Document ' + docRef(d).split(' · ').pop() + ' « ' + d.titre + ' » supprimé avec ses ' + vs.length + ' version(s).');
      $('gdDlg').classList.add('hide'); G.toast('Document supprimé.'); dispatchEvent(new Event('gp-reload'));
    });
  });
}
$('gdClose').addEventListener('click', () => $('gdDlg').classList.add('hide'));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('gdDlg').classList.add('hide'); });
