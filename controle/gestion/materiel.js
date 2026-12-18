/* GéoPrisme · Inventaire du matériel, disponibilité et sorties */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dfr = d => { if (!d) return '—'; const p = String(d).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const CAT = { gnss: 'GNSS', station_totale: 'Station totale', niveau: 'Niveau', drone: 'Drone', scanner: 'Scanner laser', vehicule: 'Véhicule', informatique: 'Informatique', accessoire: 'Accessoire (trépied, canne, mire…)', autre: 'Autre' };
const ETAT = { disponible: ['Disponible', 'ok'], maintenance: ['En maintenance', 'warn'], hors_service: ['Hors service', 'ko'] };

$('maC').innerHTML = '<option value="">Toutes</option>' + Object.keys(CAT).map(k => '<option value="' + k + '">' + CAT[k] + '</option>').join('');
$('maCat').innerHTML = Object.keys(CAT).map(k => '<option value="' + k + '">' + CAT[k] + '</option>').join('');
$('maJ').value = iso(new Date());
let curId = null;

function sortie(m, jour) {
  const G = window.gpG;
  const i = G.interv.find(i => i.jour === jour && i.statut !== 'annulee' && G.affect.some(a => a.intervention_id === i.id && a.materiel_id === m.id));
  if (!i) { const lo = G.enLocation(m.id, jour); if (!lo) return null; const c = G.clients.find(x => x.id === lo.client_id); return 'Loué · ' + lo.numero + (c ? ' · ' + c.nom : ''); }
  const d = G.dossiers.find(x => x.id === i.dossier_id);
  return G.techName(i.agent_id) + (d ? ' · ' + G.refTxt(d) : '');
}
function etal(m) {
  if (!m.prochain_etalonnage) return '';
  const j = (new Date(m.prochain_etalonnage + 'T12:00') - new Date()) / 864e5;
  return j < 0 ? '<span class="pill ko">Étalonnage dépassé</span>' : j <= 30 ? '<span class="pill warn">Étalonnage le ' + dfr(m.prochain_etalonnage) + '</span>' : '<span class="muted">Étalonnage le ' + dfr(m.prochain_etalonnage) + '</span>';
}
function render() {
  const G = window.gpG; if (!G) return;
  const q = $('maQ').value.trim().toLowerCase(), c = $('maC').value, jour = $('maJ').value || iso(new Date());
  const all = G.materiel;
  const pris = all.filter(m => m.etat === 'disponible' && sortie(m, jour)).length;
  const alertes = all.filter(m => m.prochain_etalonnage && (new Date(m.prochain_etalonnage + 'T12:00') - new Date()) / 864e5 <= 30 && m.etat !== 'hors_service').length;
  $('maKpi').innerHTML = [[all.filter(m => m.etat === 'disponible').length - pris, 'Disponibles le ' + dfr(jour)], [pris, 'Sortis le ' + dfr(jour)], [all.filter(m => m.etat === 'maintenance').length, 'En maintenance'], [alertes, 'Étalonnages à prévoir (30 j)']].map(k => '<div class="kpi"><strong>' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  const rows = all.filter(m => (!c || m.categorie === c) && (!q || [m.code, m.designation, m.marque, m.modele, m.numero_serie].join(' ').toLowerCase().includes(q)));
  $('maList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Code</th><th>Matériel</th><th>Catégorie</th><th>N° de série</th><th>Le ' + dfr(jour) + '</th><th>État</th></tr></thead><tbody>' + rows.map(m => {
    const s = m.etat === 'disponible' ? sortie(m, jour) : null;
    return '<tr class="maRow" data-m="' + m.id + '" tabindex="0"><td><strong>' + esc(m.code) + '</strong></td><td>' + esc(m.designation) + '<br><span class="muted">' + esc([m.marque, m.modele].filter(Boolean).join(' ')) + '</span></td><td>' + esc(CAT[m.categorie]) + (m.louable ? '<br><span class="pill info">Location' + (m.tarif_jour ? ' ' + Math.round(m.tarif_jour).toLocaleString('fr-FR') + ' F/j' : '') + '</span>' : '') + '</td><td>' + esc(m.numero_serie) + '</td><td>' + (m.etat !== 'disponible' ? '—' : s ? '<span class="pill warn">Sorti</span><br><span class="muted">' + esc(s) + '</span>' : '<span class="pill ok">Au bureau</span>') + '</td><td><span class="pill ' + ETAT[m.etat][1] + '">' + ETAT[m.etat][0] + '</span> ' + etal(m) + '</td></tr>';
  }).join('') + '</tbody></table>' : '<p class="muted">' + (all.length ? 'Aucun matériel ne correspond.' : 'Inventaire vide. ' + (G.isAdmin() ? 'Ajoutez votre matériel avec « Nouveau matériel ».' : '')) + '</p>';
  $('maList').querySelectorAll('.maRow').forEach(tr => { tr.addEventListener('click', () => ouvrir(+tr.dataset.m)); tr.addEventListener('keydown', e => { if (e.key === 'Enter') ouvrir(+tr.dataset.m); }); });
  if (curId) ouvrir(curId, true);
}
function ouvrir(id, quiet) {
  const G = window.gpG, m = id ? G.materiel.find(x => x.id === id) : null; curId = m ? m.id : null;
  $('maTitle').textContent = m ? m.code + ' · ' + m.designation : 'Nouveau matériel';
  $('maId').value = m ? m.id : '';
  $('maDes').value = m ? m.designation : ''; $('maCat').value = m ? m.categorie : 'gnss'; $('maMarque').value = m ? m.marque : ''; $('maModele').value = m ? m.modele : '';
  $('maSerie').value = m ? m.numero_serie : ''; $('maEtat').value = m ? m.etat : 'disponible'; $('maEt1').value = m && m.dernier_etalonnage || ''; $('maEt2').value = m && m.prochain_etalonnage || ''; $('maNotes').value = m ? m.notes : '';
  $('maLou').value = m && m.louable ? '1' : '0'; $('maTarif').value = m && m.tarif_jour != null ? m.tarif_jour : ''; $('maCaution').value = m && m.caution != null ? m.caution : '';
  $('maForm').querySelectorAll('input,select,textarea').forEach(el => { el.disabled = !G.isAdmin(); });
  $('maErr').textContent = '';
  const ivs = m ? G.interv.filter(i => G.affect.some(a => a.intervention_id === i.id && a.materiel_id === m.id)).sort((a, b) => b.jour.localeCompare(a.jour)) : [];
  $('maDel').classList.toggle('hide', !m || ivs.length > 0);
  $('maUse').innerHTML = !m ? '' : ivs.length ? '<table class="stack"><thead><tr><th>Date</th><th>Agent</th><th>Affaire</th><th>Statut</th></tr></thead><tbody>' + ivs.map(i => { const d = G.dossiers.find(x => x.id === i.dossier_id); return '<tr class="dRow" data-id="' + i.dossier_id + '" tabindex="0"><td>' + dfr(i.jour) + '</td><td>' + esc(G.techName(i.agent_id)) + '</td><td>' + esc(d ? G.refTxt(d) + ' · ' + d.client_nom : '') + '</td><td>' + (i.statut === 'realisee' ? 'Réalisée' : i.statut === 'annulee' ? 'Annulée' : 'Prévue') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Aucune sortie enregistrée.</p>';
  $('maUse').querySelectorAll('.dRow').forEach(tr => tr.addEventListener('click', () => G.openDossier(+tr.dataset.id)));
  $('maPanel').classList.remove('hide');
  if (!quiet) { $('maPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); if (G.isAdmin()) $('maDes').focus(); }
}
$('maNew').addEventListener('click', () => ouvrir(null));
$('maCancel').addEventListener('click', () => { curId = null; $('maPanel').classList.add('hide'); });
$('maForm').addEventListener('submit', async e => {
  e.preventDefault(); const G = window.gpG, id = $('maId').value;
  const v = { designation: $('maDes').value.trim(), categorie: $('maCat').value, marque: $('maMarque').value.trim(), modele: $('maModele').value.trim(), numero_serie: $('maSerie').value.trim(), etat: $('maEtat').value, dernier_etalonnage: $('maEt1').value || null, prochain_etalonnage: $('maEt2').value || null, notes: $('maNotes').value.trim(), louable: $('maLou').value === '1', tarif_jour: $('maTarif').value === '' ? null : +$('maTarif').value, caution: $('maCaution').value === '' ? null : +$('maCaution').value };
  if (!v.designation) { $('maErr').textContent = 'Indiquez la désignation.'; return; }
  const r = await (id ? window.gpSB.from('materiel').update(v).eq('id', +id).select().single() : window.gpSB.from('materiel').insert(v).select().single());
  if (r.error) { $('maErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
  curId = r.data.id; G.toast(id ? 'Matériel modifié.' : 'Matériel ' + r.data.code + ' ajouté.'); G.reload();
});
$('maDel').addEventListener('click', async () => {
  const r = await window.gpSB.from('materiel').delete().eq('id', curId);
  if (r.error) { window.gpG.toast('Suppression refusée.'); return; }
  curId = null; $('maPanel').classList.add('hide'); window.gpG.toast('Matériel supprimé.'); window.gpG.reload();
});
['maQ', 'maC', 'maJ'].forEach(id => $(id).addEventListener(id === 'maQ' ? 'input' : 'change', render));
addEventListener('gp-data', render);
if (window.gpG) render();
