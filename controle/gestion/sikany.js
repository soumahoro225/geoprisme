/* GéoPrisme · Logistique SIKANY : matériel de l'école SIKANY (inventaire, sorties, retours) */
import { $, esc, dfr, today, fcfa, imprimer } from './comptoir.js?v=4';
import { CAT, NIVEAU, CATALOGUE } from './sikany-catalogue.js?v=1';

const ETAT = { bon: ['Bon état', 'ok'], a_reparer: ['À réparer', 'warn'], maintenance: ['En maintenance', 'warn'], hors_service: ['Hors service', 'ko'], perdu: ['Perdu', 'ko'] };
const TYPE = { etudiant: 'Élève / étudiant', formateur: 'Enseignant / formateur', classe: 'Classe / promotion', personnel: 'Personnel', externe: 'Externe' };
const RET = { bon: 'Bon état', a_reparer: 'À réparer', hors_service: 'Hors service', perdu: 'Perdu' };
const sb = () => window.gpSB;
const admin = () => window.gpG && window.gpG.isAdmin && window.gpG.isAdmin();
const toast = t => window.gpG && window.gpG.toast ? window.gpG.toast(t) : alert(t);
const msgErr = e => String(e && e.message || e);

let mat = [], mvt = [], vue = 'inv', curId = null, charge = false;
$('skC').innerHTML = '<option value="">Toutes</option>' + Object.keys(CAT).map(k => '<option value="' + k + '">' + CAT[k] + '</option>').join('');
$('skCat').innerHTML = Object.keys(CAT).map(k => '<option value="' + k + '">' + CAT[k] + '</option>').join('');
$('skNiv').innerHTML = Object.keys(NIVEAU).map(k => '<option value="' + k + '">' + NIVEAU[k] + '</option>').join('');
$('skN').innerHTML = '<option value="">Tous</option>' + Object.keys(NIVEAU).map(k => '<option value="' + k + '">' + NIVEAU[k] + '</option>').join('');
$('skEtat').innerHTML = Object.keys(ETAT).map(k => '<option value="' + k + '">' + ETAT[k][0] + '</option>').join('');

// ------------------------------------------------------------ onglets Matériel GéoPrisme / Logistique SIKANY
function onglet(v) {
  document.querySelectorAll('#maTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v ? 'true' : 'false'));
  $('maGp').classList.toggle('hide', v !== 'gp'); $('maSik').classList.toggle('hide', v !== 'sik');
  try { localStorage.setItem('gp_mat_onglet', v); } catch (e) { /* rien */ }
  if (v === 'sik' && !charge) charger();
}
document.querySelectorAll('#maTabs button').forEach(b => b.addEventListener('click', () => onglet(b.dataset.v)));
document.querySelectorAll('#skVues button').forEach(b => b.addEventListener('click', () => { vue = b.dataset.v; document.querySelectorAll('#skVues button').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false')); render(); }));

async function charger() {
  if (!sb()) return;
  const [a, b] = await Promise.all([sb().from('sik_materiel').select('*').order('id'), sb().from('sik_mouvements').select('*').order('id', { ascending: false })]);
  if (a.error || b.error) { $('skList').innerHTML = '<p class="msg">Logistique SIKANY indisponible : exécutez le script « gestion étape 13 » dans Supabase.</p>'; return; }
  mat = a.data || []; mvt = b.data || []; charge = true; render();
}
const dehors = id => mvt.filter(m => m.materiel_id === id && !m.retour_le).reduce((s, m) => s + m.quantite, 0);
const enRetard = m => !m.retour_le && m.retour_prevu && m.retour_prevu < today();
const article = id => mat.find(x => x.id === id) || { code: '?', designation: '?' };

function render() {
  const q = $('skQ').value.trim().toLowerCase(), c = $('skC').value, nv = $('skN').value;
  // liste des articles (filtrée par catégorie et niveau), en gardant le choix courant
  const choix = $('skA').value, dispoA = mat.filter(m => (!c || m.categorie === c) && (!nv || m.niveau === nv)).sort((a, b) => a.designation.localeCompare(b.designation, 'fr'));
  $('skA').innerHTML = '<option value="">Tous les articles (' + dispoA.length + ')</option>' + Object.keys(CAT).filter(k => dispoA.some(m => m.categorie === k)).map(k => '<optgroup label="' + esc(CAT[k]) + '">' + dispoA.filter(m => m.categorie === k).map(m => '<option value="' + m.id + '">' + esc(m.designation) + ' (' + esc(m.code) + ')</option>').join('') + '</optgroup>').join('');
  if (choix && dispoA.some(m => String(m.id) === choix)) $('skA').value = choix;
  const art = +$('skA').value || 0;
  const totalQ = mat.reduce((s, m) => s + m.quantite, 0), sortis = mvt.filter(m => !m.retour_le).reduce((s, m) => s + m.quantite, 0);
  const valeur = mat.reduce((s, m) => s + (+m.valeur || 0) * (m.quantite || 0), 0);
  $('skKpi').innerHTML = [[mat.length, 'articles (' + totalQ + ' unités)'], [totalQ - sortis, 'unités au magasin'], [sortis, 'unités sorties'], [mvt.filter(enRetard).length, 'sorties en retard'], [mat.filter(m => m.etat !== 'bon').length, 'articles à réparer / indisponibles'], [valeur ? fcfa(valeur) : '—', 'valeur de l’inventaire']]
    .map(k => '<div class="kpi"><strong>' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  
  if (vue === 'inv') {
    const rows = mat.filter(m => (!art || m.id === art) && (!c || m.categorie === c) && (!nv || m.niveau === nv) && (!q || [m.code, m.designation, m.marque, m.modele, m.numero_serie, m.emplacement].join(' ').toLowerCase().includes(q)));
    $('skList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Code</th><th>Article</th><th>Catégorie</th><th>Niveau</th><th>Emplacement</th><th>Quantité</th><th>Disponible</th><th>État</th></tr></thead><tbody>' + rows.map(m => {
      const d = m.quantite - dehors(m.id);
      return '<tr class="skRow" data-m="' + m.id + '" tabindex="0"><td><strong>' + esc(m.code) + '</strong></td><td>' + esc(m.designation) + '<br><span class="muted">' + esc([m.marque, m.modele, m.numero_serie && 'n° ' + m.numero_serie].filter(Boolean).join(' · ')) + '</span></td><td>' + esc(CAT[m.categorie] || m.categorie) + '</td><td>' + esc(NIVEAU[m.niveau] || '') + '</td><td>' + esc(m.emplacement || '—') + '</td><td>' + (m.quantite || '<span class="muted">à compter</span>') + '</td><td>' + (!m.quantite || (m.etat !== 'bon' && m.quantite <= 1) ? '—' : '<span class="pill ' + (d > 0 ? 'ok' : 'warn') + '">' + d + ' / ' + m.quantite + '</span>') + '</td><td><span class="pill ' + ETAT[m.etat][1] + '">' + ETAT[m.etat][0] + '</span></td></tr>';
    }).join('') + '</tbody></table>' : '<p class="muted">' + (mat.length ? 'Aucun article ne correspond.' : 'Inventaire SIKANY vide. ' + (admin() ? 'Ajoutez les articles avec « Nouvel article » ou « Catalogue type d’une école ».' : 'Un administrateur doit saisir l’inventaire.')) + '</p>';
    $('skList').querySelectorAll('.skRow').forEach(tr => { tr.addEventListener('click', () => ouvrir(+tr.dataset.m)); tr.addEventListener('keydown', e => { if (e.key === 'Enter') ouvrir(+tr.dataset.m); }); });
  } else {
    const rows = mvt.filter(m => (!art || m.materiel_id === art) && (!c || article(m.materiel_id).categorie === c) && (!nv || article(m.materiel_id).niveau === nv) && (vue === 'cours' ? !m.retour_le : true) && (!q || [m.numero, m.beneficiaire, m.promotion, m.motif, article(m.materiel_id).code, article(m.materiel_id).designation].join(' ').toLowerCase().includes(q)));
    $('skList').innerHTML = tableMvt(rows, true) || '<p class="muted">' + (vue === 'cours' ? 'Aucune sortie en cours : tout le matériel est rentré.' : 'Aucun mouvement enregistré.') + '</p>';
    brancherMvt($('skList'));
  }
  if (curId) ouvrir(curId, true);
}

function tableMvt(rows, avecArticle) {
  if (!rows.length) return '';
  return '<table class="stack"><thead><tr><th>Bon</th>' + (avecArticle ? '<th>Article</th>' : '') + '<th>Bénéficiaire</th><th>Sortie</th><th>Retour</th><th>État</th><th></th></tr></thead><tbody>' + rows.map(m => {
    const a = article(m.materiel_id), r = enRetard(m);
    const etat = m.retour_le ? '<span class="pill ' + (m.etat_retour === 'bon' ? 'ok' : 'ko') + '">Rendu' + (m.quantite_rendue < m.quantite ? ' ' + m.quantite_rendue + '/' + m.quantite : '') + ' · ' + esc(RET[m.etat_retour] || '') + '</span>' : r ? '<span class="pill ko">En retard</span>' : '<span class="pill warn">Sorti</span>';
    return '<tr><td><strong>' + esc(m.numero) + '</strong></td>' + (avecArticle ? '<td>' + esc(a.code) + ' · ' + esc(a.designation) + (m.quantite > 1 ? ' <strong>× ' + m.quantite + '</strong>' : '') + '</td>' : '') + '<td>' + esc(m.beneficiaire) + '<br><span class="muted">' + esc([TYPE[m.type_beneficiaire], m.promotion, m.telephone].filter(Boolean).join(' · ')) + '</span>' + (m.motif ? '<br><span class="muted">' + esc(m.motif) + '</span>' : '') + '</td><td>' + dfr(m.date_sortie) + '</td><td>' + (m.retour_le ? dfr(m.retour_le) : 'prévu ' + dfr(m.retour_prevu)) + (m.observation ? '<br><span class="muted">' + esc(m.observation) + '</span>' : '') + '</td><td>' + etat + '</td><td style="white-space:nowrap">' + (!m.retour_le ? '<button class="btn small" type="button" data-retour="' + m.id + '">Retour</button> ' : '') + '<button class="btn small sec" type="button" data-bon="' + m.id + '">Bon</button></td></tr>';
  }).join('') + '</tbody></table>';
}
function brancherMvt(box) {
  box.querySelectorAll('[data-bon]').forEach(b => b.addEventListener('click', () => bon(mvt.find(m => m.id === +b.dataset.bon))));
  box.querySelectorAll('[data-retour]').forEach(b => b.addEventListener('click', () => formRetour(b.closest('td'), mvt.find(m => m.id === +b.dataset.retour))));
}
function formRetour(td, m) {
  td.innerHTML = '<div style="display:grid;gap:6px;min-width:220px"><input type="date" value="' + today() + '" aria-label="Date de retour">' + (m.quantite > 1 ? '<label style="font-size:12px">Quantité rendue <input type="number" min="0" max="' + m.quantite + '" value="' + m.quantite + '" style="width:80px"></label>' : '') +
    '<select aria-label="État au retour">' + Object.keys(RET).map(k => '<option value="' + k + '">' + RET[k] + '</option>').join('') + '</select><input type="text" placeholder="Observation (facultatif)"><button class="btn small" type="button">Valider le retour</button></div>';
  const [d] = td.querySelectorAll('input[type=date]'), q = td.querySelector('input[type=number]'), e = td.querySelector('select'), o = td.querySelector('input[type=text]');
  td.querySelector('button').addEventListener('click', async () => {
    const maj = { retour_le: d.value || today(), etat_retour: e.value, quantite_rendue: q ? +q.value : m.quantite, observation: [m.observation, o.value.trim()].filter(Boolean).join(' · ') };
    const r = await sb().from('sik_mouvements').update(maj).eq('id', m.id);
    if (r.error) { toast(msgErr(r.error)); return; }
    toast('Retour enregistré (' + m.numero + ').'); await charger();
  });
}

// ------------------------------------------------------------ fiche article
function ouvrir(id, quiet) {
  const m = id ? mat.find(x => x.id === id) : null; curId = m ? m.id : null;
  $('skTitle').textContent = m ? m.code + ' · ' + m.designation : 'Nouvel article';
  $('skId').value = m ? m.id : '';
  $('skDes').value = m ? m.designation : ''; $('skCat').value = m ? m.categorie : 'mobilier'; $('skNiv').value = m ? (m.niveau || 'commun') : 'commun'; suggestions(); $('skQte').value = m ? m.quantite : 1;
  $('skMarque').value = m ? m.marque : ''; $('skModele').value = m ? m.modele : ''; $('skSerie').value = m ? m.numero_serie : ''; $('skLieu').value = m ? m.emplacement : '';
  $('skEtat').value = m ? m.etat : 'bon'; $('skAcq').value = m && m.date_acquisition || ''; $('skVal').value = m && m.valeur != null ? m.valeur : ''; $('skNotes').value = m ? m.notes : '';
  $('skForm').querySelectorAll('input,select,textarea').forEach(el => { el.disabled = !admin(); });
  $('skErr').textContent = ''; $('skDel').classList.toggle('hide', !m || !admin()); $('skSortieDe').classList.toggle('hide', !m);
  const h = m ? mvt.filter(x => x.materiel_id === m.id) : [];
  $('skUse').innerHTML = m ? (tableMvt(h, false) || '<p class="muted">Aucun mouvement pour cet article.</p>') : '<p class="muted">Enregistrez l’article pour suivre ses sorties.</p>';
  brancherMvt($('skUse'));
  $('skPanel').classList.remove('hide'); $('skSortiePanel').classList.add('hide');
  if (!quiet) $('skPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('skNew').addEventListener('click', () => ouvrir(null));
function suggestions() { $('skSugg').innerHTML = CATALOGUE.filter(x => x.categorie === $('skCat').value).map(x => '<option value="' + esc(x.designation) + '">').join(''); }
$('skCat').addEventListener('change', suggestions);
$('skDes').addEventListener('change', () => { const x = CATALOGUE.find(i => i.designation === $('skDes').value); if (x) { $('skCat').value = x.categorie; $('skNiv').value = x.niveau; } });

// ------------------------------------------------------------ catalogue type d'une école
$('skCatalogue').addEventListener('click', () => { $('skCatPanel').classList.toggle('hide'); majCatalogue(); });
function majCatalogue() {
  const niv = [...document.querySelectorAll('#skCatNiv input:checked')].map(i => i.value);
  const deja = new Set(mat.map(m => m.designation.toLowerCase()));
  const a = CATALOGUE.filter(x => niv.includes(x.niveau) && !deja.has(x.designation.toLowerCase()));
  $('skCatInfo').textContent = a.length + ' article' + (a.length > 1 ? 's' : '') + ' à ajouter (quantité 0, à compter ensuite), ' + CATALOGUE.filter(x => niv.includes(x.niveau)).length + ' dans le catalogue pour ces niveaux.';
  return a;
}
document.querySelectorAll('#skCatNiv input').forEach(i => i.addEventListener('change', majCatalogue));
$('skCatGo').addEventListener('click', async () => {
  const a = majCatalogue(); if (!a.length) { toast('Rien à ajouter : ces articles sont déjà dans l’inventaire.'); return; }
  $('skCatGo').disabled = true;
  const r = await sb().from('sik_materiel').insert(a.map(x => ({ designation: x.designation, categorie: x.categorie, niveau: x.niveau, quantite: 0 })));
  $('skCatGo').disabled = false;
  if (r.error) { toast(msgErr(r.error)); return; }
  $('skCatPanel').classList.add('hide'); toast(a.length + ' articles ajoutés à l’inventaire SIKANY : saisissez les quantités en ouvrant chaque article.'); await charger();
});
$('skCancel').addEventListener('click', () => { curId = null; $('skPanel').classList.add('hide'); });
$('skForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = { designation: $('skDes').value.trim(), categorie: $('skCat').value, niveau: $('skNiv').value, quantite: Math.max(0, parseInt($('skQte').value, 10) || 0), marque: $('skMarque').value.trim(), modele: $('skModele').value.trim(), numero_serie: $('skSerie').value.trim(), emplacement: $('skLieu').value.trim(), etat: $('skEtat').value, date_acquisition: $('skAcq').value || null, valeur: $('skVal').value === '' ? null : +$('skVal').value, notes: $('skNotes').value.trim() };
  if (!v.designation) { $('skErr').textContent = 'Indiquez la désignation.'; return; }
  const id = +$('skId').value;
  if (id && v.quantite < dehors(id)) { $('skErr').textContent = 'La quantité ne peut pas être inférieure aux unités actuellement sorties (' + dehors(id) + ').'; return; }
  const r = id ? await sb().from('sik_materiel').update(v).eq('id', id).select().single() : await sb().from('sik_materiel').insert(v).select().single();
  if (r.error) { $('skErr').textContent = msgErr(r.error); return; }
  curId = r.data.id; toast((id ? 'Article mis à jour : ' : 'Article ajouté : ') + r.data.code); await charger();
});
$('skDel').addEventListener('click', async () => {
  const id = +$('skId').value; if (!id) return;
  if (mvt.some(m => m.materiel_id === id)) { $('skErr').textContent = 'Cet article a des mouvements : passez-le plutôt « Hors service » ou « Perdu » pour garder l’historique.'; return; }
  if (!confirm('Supprimer définitivement cet article de l’inventaire SIKANY ?')) return;
  const r = await sb().from('sik_materiel').delete().eq('id', id);
  if (r.error) { $('skErr').textContent = msgErr(r.error); return; }
  curId = null; $('skPanel').classList.add('hide'); toast('Article supprimé.'); await charger();
});

// ------------------------------------------------------------ sortie
function formSortie(matId) {
  const dispo = mat.filter(m => !['maintenance', 'hors_service', 'perdu'].includes(m.etat) && m.quantite - dehors(m.id) > 0);
  if (!dispo.length) { toast(mat.length ? 'Aucun article disponible : tout est sorti ou indisponible.' : 'Ajoutez d’abord des articles à l’inventaire SIKANY.'); return; }
  $('sksMat').innerHTML = dispo.map(m => '<option value="' + m.id + '">' + esc(m.code + ' · ' + m.designation) + ' (' + (m.quantite - dehors(m.id)) + ' disponible' + (m.quantite - dehors(m.id) > 1 ? 's' : '') + ')</option>').join('');
  if (matId && dispo.some(m => m.id === matId)) $('sksMat').value = matId;
  ['skssNom', 'skssPromo', 'skssTel', 'skssMotif', 'skssObs'].forEach(i => { $(i).value = ''; });
  $('skssQte').value = 1; $('skssDate').value = today(); const r = new Date(); r.setDate(r.getDate() + 1); $('skssRetour').value = r.toISOString().slice(0, 10);
  $('skssErr').textContent = ''; $('skPanel').classList.add('hide'); $('skSortiePanel').classList.remove('hide');
  $('skSortiePanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('skssNom').focus();
}
$('skNewSortie').addEventListener('click', () => formSortie());
$('skSortieDe').addEventListener('click', () => { const id = +$('skId').value; if (id) formSortie(id); });
$('skssCancel').addEventListener('click', () => $('skSortiePanel').classList.add('hide'));
$('skSortieForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = { materiel_id: +$('sksMat').value, quantite: Math.max(1, parseInt($('skssQte').value, 10) || 1), type_beneficiaire: $('skssType').value, beneficiaire: $('skssNom').value.trim(), promotion: $('skssPromo').value.trim(), telephone: $('skssTel').value.trim(), motif: $('skssMotif').value.trim(), date_sortie: $('skssDate').value || today(), retour_prevu: $('skssRetour').value || null, observation: $('skssObs').value.trim() };
  if (!v.beneficiaire) { $('skssErr').textContent = 'Indiquez le bénéficiaire.'; return; }
  if (v.retour_prevu && v.retour_prevu < v.date_sortie) { $('skssErr').textContent = 'Le retour prévu est avant la date de sortie.'; return; }
  const r = await sb().from('sik_mouvements').insert(v).select().single();
  if (r.error) { $('skssErr').textContent = msgErr(r.error); return; }
  $('skSortiePanel').classList.add('hide'); toast('Sortie enregistrée : ' + r.data.numero); await charger(); bon(mvt.find(m => m.id === r.data.id));
});

// ------------------------------------------------------------ bon de sortie et export
function bon(m) {
  if (!m) return; const a = article(m.materiel_id);
  imprimer('Bon de sortie ' + m.numero,
    '<h2 style="font-size:18px;margin-top:0">Logistique SIKANY · bon de sortie ' + esc(m.numero) + '</h2>'
    + '<table><tr><td style="width:50%"><strong>Bénéficiaire</strong><br>' + esc(m.beneficiaire) + '<br>' + esc(TYPE[m.type_beneficiaire]) + (m.promotion ? ' · ' + esc(m.promotion) : '') + '<br>Tél. ' + esc(m.telephone || '—') + '</td><td><strong>Période</strong><br>Sortie : ' + dfr(m.date_sortie) + '<br>Retour prévu : ' + dfr(m.retour_prevu) + (m.retour_le ? '<br>Rendu le : ' + dfr(m.retour_le) + ' (' + esc(RET[m.etat_retour] || '') + ')' : '') + (m.motif ? '<br>Motif : ' + esc(m.motif) : '') + '</td></tr></table>'
    + '<h2>Matériel</h2><table><thead><tr><th>Code</th><th>Désignation</th><th>N° de série</th><th class="r">Quantité</th></tr></thead><tbody><tr><td>' + esc(a.code) + '</td><td>' + esc(a.designation) + (a.marque ? '<br><span class="muted">' + esc([a.marque, a.modele].filter(Boolean).join(' ')) + '</span>' : '') + '</td><td>' + esc(a.numero_serie || '') + '</td><td class="r">' + m.quantite + '</td></tr></tbody></table>'
    + (m.observation ? '<p>Observation : ' + esc(m.observation) + '</p>' : '')
    + '<p class="cond">Le bénéficiaire reconnaît avoir reçu le matériel ci-dessus en bon état et s’engage à le restituer complet à la date prévue. Toute perte ou détérioration sera signalée immédiatement à la logistique.</p>'
    + '<div class="sig"><div>Remis par (GéoPrisme, logistique SIKANY)</div><div>Reçu par le bénéficiaire</div><div>Retour constaté le</div></div>');
}
$('skCsv').addEventListener('click', () => {
  const lignes = vue === 'inv'
    ? [['Code', 'Désignation', 'Catégorie', 'Marque', 'Modèle', 'N° de série', 'Emplacement', 'Quantité', 'Disponible', 'État', 'Acquisition', 'Valeur (FCFA)']].concat(mat.map(m => [m.code, m.designation, CAT[m.categorie] || m.categorie, m.marque, m.modele, m.numero_serie, m.emplacement, m.quantite, m.quantite - dehors(m.id), ETAT[m.etat][0], dfr(m.date_acquisition), m.valeur == null ? '' : m.valeur]))
    : [['Bon', 'Article', 'Quantité', 'Bénéficiaire', 'Type', 'Classe', 'Téléphone', 'Motif', 'Sortie', 'Retour prévu', 'Rendu le', 'Quantité rendue', 'État au retour', 'Observation']].concat(mvt.filter(m => vue === 'hist' || !m.retour_le).map(m => [m.numero, article(m.materiel_id).code + ' ' + article(m.materiel_id).designation, m.quantite, m.beneficiaire, TYPE[m.type_beneficiaire], m.promotion, m.telephone, m.motif, dfr(m.date_sortie), dfr(m.retour_prevu), m.retour_le ? dfr(m.retour_le) : '', m.quantite_rendue == null ? '' : m.quantite_rendue, RET[m.etat_retour] || '', m.observation]));
  const t = '\ufeff' + lignes.map(r => r.map(v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/csv' })); a.download = 'SIKANY_' + (vue === 'inv' ? 'inventaire' : 'sorties') + '_' + today() + '.csv'; a.click();
});
$('skQ').addEventListener('input', render); $('skC').addEventListener('change', render); $('skN').addEventListener('change', render); $('skA').addEventListener('change', render);
addEventListener('gp-data', () => { if (charge) charger(); });
let o = 'gp'; try { o = localStorage.getItem('gp_mat_onglet') || 'gp'; } catch (e) { /* rien */ }
onglet(o === 'sik' ? 'sik' : 'gp');
if (o === 'sik') { const t = setInterval(() => { if (sb()) { clearInterval(t); charger(); } }, 300); }
