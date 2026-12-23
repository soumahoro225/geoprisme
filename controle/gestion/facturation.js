/* GéoPrisme · Devis, factures, encaissements, impayés et relances */
import { $, esc, dfr, today, fcfa, jours, MODES, opts, champClient, brancherClient, clientOuCreer, imprimer, logo } from './comptoir.js?v=4';

const sb = () => window.gpSB, G = () => window.gpG;
const SDV = { brouillon: ['Brouillon', 'na'], envoye: ['Envoyé', 'info'], accepte: ['Accepté', 'ok'], refuse: ['Refusé', 'ko'] };
const SFA = { brouillon: ['Brouillon', 'na'], emise: ['Émise', 'info'], partielle: ['Payée en partie', 'warn'], payee: ['Payée', 'ok'], annulee: ['Annulée', 'ko'] };
const TYPE = { facture: 'Facture', acompte: 'Facture d’acompte', avoir: 'Avoir' };
const MODES_P = Object.fromEntries(Object.entries(MODES).filter(([k]) => k));
let DV = [], DL = [], FA = [], FL = [], PA = [], RE = [], P = {}, vue = 'devis', cur = null, pret = false;

const actif = () => document.body.classList.contains('factu');
const client = id => G().clients.find(c => c.id === id) || { nom: '—', numero: '', telephone: '', email: '', adresse: '' };
const dossier = id => id ? G().dossiers.find(d => d.id === id) : null;
const lignesDe = (k, id) => (k === 'devis' ? DL.filter(l => l.devis_id === id) : FL.filter(l => l.facture_id === id)).sort((a, b) => a.ordre - b.ordre || a.id - b.id);
const reste = f => f.statut === 'annulee' || f.type === 'avoir' ? 0 : Math.max(0, f.total_ttc - f.paye);
const retard = f => (f.statut === 'emise' || f.statut === 'partielle') && f.echeance && f.echeance < today() ? jours(f.echeance, today()) : 0;
const pill = (S, s) => '<span class="pill ' + S[s][1] + '">' + S[s][0] + '</span>';
const nf = n => Math.round(+n || 0).toLocaleString('fr-FR');

// ---------- montant en lettres ----------
const U = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const D = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
function s100(n, fin) {
  if (n < 20) return U[n];
  const d = Math.floor(n / 10), u = n % 10;
  if (d === 7 || d === 9) return D[d] + (d === 7 && u === 1 ? ' et ' : '-') + U[10 + u];
  if (u === 0) return D[d] + (d === 8 && fin ? 's' : '');
  if (u === 1 && d !== 8) return D[d] + ' et un';
  return D[d] + '-' + U[u];
}
function s1000(n, fin) { const c = Math.floor(n / 100), r = n % 100; let s = ''; if (c) s = (c > 1 ? U[c] + ' ' : '') + 'cent' + (c > 1 && !r && fin ? 's' : ''); if (r) s += (s ? ' ' : '') + s100(r, fin); return s; }
export function enLettres(x) {
  let n = Math.round(Math.abs(+x || 0)); if (!n) return 'Zéro franc CFA'; if (n === 1) return 'Un franc CFA';
  const md = Math.floor(n / 1e9), mi = Math.floor(n / 1e6) % 1000, k = Math.floor(n / 1000) % 1000, r = n % 1000, p = [];
  if (md) p.push(s1000(md, true) + ' milliard' + (md > 1 ? 's' : ''));
  if (mi) p.push(s1000(mi, true) + ' million' + (mi > 1 ? 's' : ''));
  if (k) p.push(k === 1 ? 'mille' : s1000(k, false) + ' mille');
  if (r) p.push(s1000(r, true));
  const t = p.join(' ') + ((md || mi) && !k && !r ? ' de' : '') + ' francs CFA';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ---------- chargement ----------
async function charger() {
  if (!G() || !actif() || !sb()) return;
  const r = await Promise.all(['devis', 'devis_lignes', 'factures', 'facture_lignes', 'paiements', 'relances'].map(t => sb().from(t).select('*').order('id', { ascending: false }).limit(5000)).concat([sb().from('parametres').select('*')]));
  if (r[0].error) { $('faList').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 7 » dans Supabase.</p>'; return; }
  [DV, DL, FA, FL, PA, RE] = r.slice(0, 6).map(x => x.data || []);
  P = Object.fromEntries((r[6].data || []).map(x => [x.cle, x.valeur]));
  pret = true;
  const manque = ['ent_rccm', 'ent_ncc'].filter(k => !P[k]);
  $('faIdent').classList.toggle('hide', !manque.length);
  $('faIdent').textContent = manque.length ? 'Le RCCM et le NCC ne sont pas encore renseignés (onglet Paramètres) : ils sont obligatoires sur les factures. Vous pouvez préparer des devis et des brouillons en attendant l’immatriculation.' : '';
  kpi(); liste(); affaire();
  if (cur && cur.id) ouvrir(cur.k, cur.id, true);
}

function kpi() {
  const mois = today().slice(0, 7), em = FA.filter(f => f.statut !== 'brouillon' && (f.date_facture || '').slice(0, 7) === mois);
  const ca = em.filter(f => f.type !== 'avoir').reduce((s, f) => s + +f.total_ttc, 0) - em.filter(f => f.type === 'avoir').reduce((s, f) => s + +f.total_ttc, 0);
  const enc = PA.filter(p => p.date_paiement.slice(0, 7) === mois).reduce((s, p) => s + +p.montant, 0);
  const du = FA.reduce((s, f) => s + reste(f), 0), ret = FA.filter(retard), att = DV.filter(d => d.statut === 'envoye');
  const acc = DV.filter(d => d.statut === 'accepte').length, ref = DV.filter(d => d.statut === 'refuse').length;
  $('faKpi').innerHTML = [[fcfa(ca), 'Facturé ce mois (TTC)'], [fcfa(enc), 'Encaissé ce mois'], [fcfa(du), 'Reste à encaisser'], [ret.length + ' · ' + fcfa(ret.reduce((s, f) => s + reste(f), 0)), 'Factures en retard'], [att.length + ' · ' + fcfa(att.reduce((s, d) => s + +d.total_ttc, 0)), 'Devis en attente de réponse'], [acc + ref ? Math.round(100 * acc / (acc + ref)) + ' %' : '—', 'Devis acceptés']].map(k => '<div class="kpi"><strong style="font-size:19px">' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
}

// ---------- listes ----------
const FILTRES = { devis: [['', 'Tous'], ['ouverts', 'Brouillons et envoyés'], ['brouillon', 'Brouillons'], ['envoye', 'Envoyés'], ['accepte', 'Acceptés'], ['refuse', 'Refusés']], factures: [['', 'Toutes'], ['brouillon', 'Brouillons'], ['ouvertes', 'Émises non soldées'], ['payee', 'Payées'], ['annulee', 'Annulées'], ['avoir', 'Avoirs']], impayes: [['', 'Toutes'], ['retard', 'En retard seulement']], paiements: [['', 'Tous'], ['mois', 'Ce mois'], ['mprec', 'Mois précédent']] };
function setVue(v) {
  vue = v; document.querySelectorAll('#faTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v ? 'true' : 'false'));
  $('faFilt').classList.toggle('hide', v === 'param');
  if (FILTRES[v]) $('faF').innerHTML = FILTRES[v].map(o => '<option value="' + o[0] + '">' + o[1] + '</option>').join('');
  if (v === 'devis') $('faF').value = 'ouverts';
  liste();
}
function liste() {
  if (!pret) return;
  const q = $('faQ').value.trim().toLowerCase(), f = $('faF').value, ok = (...t) => !q || t.join(' ').toLowerCase().includes(q);
  let h = '';
  if (vue === 'devis') {
    const rows = DV.filter(d => (f === 'ouverts' ? d.statut === 'brouillon' || d.statut === 'envoye' : !f || d.statut === f) && ok(d.numero, client(d.client_id).nom, d.objet, dossier(d.dossier_id) ? G().refTxt(dossier(d.dossier_id)) : ''));
    h = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Objet</th><th>Montant TTC</th><th>Statut</th></tr></thead><tbody>' + rows.map(d => '<tr class="faRow" data-k="devis" data-id="' + d.id + '" tabindex="0"><td><strong>' + esc(d.numero) + '</strong></td><td>' + dfr(d.date_devis) + '</td><td>' + esc(client(d.client_id).nom) + '</td><td>' + esc(d.objet) + (dossier(d.dossier_id) ? '<br><span class="muted">' + esc(G().refTxt(dossier(d.dossier_id))) + '</span>' : '') + '</td><td>' + fcfa(d.total_ttc) + '</td><td>' + pill(SDV, d.statut) + (d.statut === 'envoye' && jours(d.date_devis, today()) > d.validite_jours ? ' <span class="pill ko">Expiré</span>' : '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucun devis.</p>';
  } else if (vue === 'factures') {
    const rows = FA.filter(x => (f === 'ouvertes' ? x.statut === 'emise' || x.statut === 'partielle' : f === 'avoir' ? x.type === 'avoir' : !f || x.statut === f) && ok(x.numero, client(x.client_id).nom, x.objet));
    h = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Objet</th><th>Montant TTC</th><th>Reste</th><th>Statut</th></tr></thead><tbody>' + rows.map(x => '<tr class="faRow" data-k="facture" data-id="' + x.id + '" tabindex="0"><td><strong>' + esc(x.numero || 'Brouillon n° ' + x.id) + '</strong><br><span class="muted">' + TYPE[x.type] + '</span></td><td>' + dfr(x.date_facture) + '</td><td>' + esc(client(x.client_id).nom) + '</td><td>' + esc(x.objet) + '</td><td>' + (x.type === 'avoir' ? '− ' : '') + fcfa(x.total_ttc) + '</td><td>' + (reste(x) ? '<strong>' + fcfa(reste(x)) + '</strong>' + (retard(x) ? '<br><span class="pill ko">' + retard(x) + ' j de retard</span>' : '') : '—') + '</td><td>' + pill(SFA, x.statut) + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucune facture.</p>';
  } else if (vue === 'impayes') {
    const rows = FA.filter(x => reste(x) > 0 && x.statut !== 'brouillon' && (f !== 'retard' || retard(x)) && ok(x.numero, client(x.client_id).nom)).sort((a, b) => retard(b) - retard(a));
    h = rows.length ? '<table class="stack"><thead><tr><th>Facture</th><th>Client</th><th>Échéance</th><th>Reste dû</th><th>Dernière relance</th><th>Relancer</th></tr></thead><tbody>' + rows.map(x => { const c = client(x.client_id), rl = RE.filter(r => r.facture_id === x.id)[0]; return '<tr><td><a href="#" data-open="' + x.id + '"><strong>' + esc(x.numero) + '</strong></a></td><td>' + esc(c.nom) + '<br><span class="muted">' + esc(c.telephone) + '</span></td><td>' + dfr(x.echeance) + (retard(x) ? '<br><span class="pill ko">' + retard(x) + ' j de retard</span>' : '') + '</td><td><strong>' + fcfa(reste(x)) + '</strong></td><td>' + (rl ? dfr(rl.cree_le) + ' · ' + esc(rl.canal) + '<br><span class="muted">' + RE.filter(r => r.facture_id === x.id).length + ' relance(s)</span>' : '<span class="muted">Aucune</span>') + '</td><td><div class="row" style="gap:6px">' + (c.telephone ? '<button class="btn small" type="button" data-rel="whatsapp" data-f="' + x.id + '">WhatsApp</button>' : '') + (c.email ? '<button class="btn small sec" type="button" data-rel="email" data-f="' + x.id + '">E-mail</button>' : '') + '<button class="btn small sec" type="button" data-rel="telephone" data-f="' + x.id + '">Appel noté</button></div></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Aucune facture impayée.</p>';
  } else if (vue === 'paiements') {
    const mo = today().slice(0, 7), d0 = new Date(); d0.setMonth(d0.getMonth() - 1); const mp = d0.toISOString().slice(0, 7);
    const rows = PA.filter(p => (!f || (f === 'mois' ? p.date_paiement.slice(0, 7) === mo : p.date_paiement.slice(0, 7) === mp)) && ok(p.reference, (FA.find(x => x.id === p.facture_id) || {}).numero, client((FA.find(x => x.id === p.facture_id) || {}).client_id).nom));
    const parMode = {}; rows.forEach(p => { parMode[p.mode] = (parMode[p.mode] || 0) + +p.montant; });
    h = (rows.length ? '<div class="ac-tot">' + Object.entries(parMode).map(([m, v]) => '<span><strong>' + fcfa(v) + '</strong> ' + MODES[m] + '</span>').join('') + '</div>' : '') + (rows.length ? '<table class="stack"><thead><tr><th>Date</th><th>Facture</th><th>Client</th><th>Mode</th><th>Référence</th><th>Montant</th></tr></thead><tbody>' + rows.map(p => { const x = FA.find(z => z.id === p.facture_id) || {}; return '<tr><td>' + dfr(p.date_paiement) + '</td><td><a href="#" data-open="' + x.id + '">' + esc(x.numero || '') + '</a></td><td>' + esc(client(x.client_id).nom) + '</td><td>' + MODES[p.mode] + '</td><td>' + esc(p.reference) + '</td><td><strong>' + fcfa(p.montant) + '</strong></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Aucun encaissement.</p>');
  } else h = parametres();
  $('faList').innerHTML = h;
  $('faList').querySelectorAll('.faRow').forEach(tr => { const go = () => ouvrir(tr.dataset.k, +tr.dataset.id); tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  $('faList').querySelectorAll('[data-open]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); ouvrir('facture', +a.dataset.open); }));
  $('faList').querySelectorAll('[data-rel]').forEach(b => b.addEventListener('click', () => relancer(+b.dataset.f, b.dataset.rel)));
  if (vue === 'param') brancherParam();
}

// ---------- paramètres de l'entreprise ----------
const CHAMPS = [['ent_raison_sociale', 'Raison sociale'], ['ent_forme', 'Forme juridique (ex. SARLU)'], ['ent_capital', 'Capital (FCFA)'], ['ent_rccm', 'N° RCCM'], ['ent_ncc', 'N° de compte contribuable (NCC)'], ['ent_regime', 'Régime d’imposition / centre des impôts'], ['ent_adresse', 'Adresse'], ['ent_telephone', 'Téléphone'], ['ent_email', 'E-mail'], ['ent_banque', 'Banque et RIB'], ['tva_taux', 'Taux de TVA par défaut (%)'], ['devis_validite', 'Validité des devis (jours)'], ['echeance_jours', 'Échéance des factures (jours)']];
function parametres() {
  return '<form id="faParam"><div class="params">' + CHAMPS.map(([k, l]) => '<div><label class="lbl" for="p_' + k + '">' + l + '</label><input type="text" id="p_' + k + '" value="' + esc(P[k] || '') + '"></div>').join('') + '</div><label class="lbl" for="p_conditions_paiement">Conditions de paiement (imprimées sur les factures)</label><textarea id="p_conditions_paiement" style="min-height:70px;font-family:inherit">' + esc(P.conditions_paiement || '') + '</textarea><p class="muted" style="font-size:13px">Le taux de TVA et les mentions obligatoires sont à faire confirmer par votre comptable. Mettez 0 si l’entreprise n’est pas assujettie à la TVA.</p><div class="row"><button class="btn" type="submit">Enregistrer</button></div></form>';
}
function brancherParam() {
  $('faParam').addEventListener('submit', async e => {
    e.preventDefault();
    const rows = CHAMPS.map(([k]) => ({ cle: k, valeur: $('p_' + k).value.trim() })).concat([{ cle: 'conditions_paiement', valeur: $('p_conditions_paiement').value.trim() }]);
    const r = await sb().from('parametres').upsert(rows); G().toast(r.error ? 'Refusé : ' + r.error.message : 'Paramètres enregistrés.'); if (!r.error) charger();
  });
}

// ---------- éditeur (devis, ou facture en brouillon) ----------
function ligneTr(l) {
  return '<tr><td><input type="text" class="lDes" value="' + esc(l.designation || '') + '" placeholder="Levé topographique, bornage, plan…"></td><td><input type="number" class="lQ" step="0.01" value="' + (l.quantite == null ? 1 : +l.quantite) + '" style="max-width:90px"></td><td><input type="text" class="lU" value="' + esc(l.unite || '') + '" placeholder="forfait, ha, jour…" style="max-width:110px"></td><td><input type="number" class="lP" step="1" value="' + (l.prix_unitaire == null ? '' : +l.prix_unitaire) + '" style="max-width:130px"></td><td class="r lT"></td><td><button type="button" class="btn small sec lX" aria-label="Retirer la ligne">✕</button></td></tr>';
}
function editeur(k, x, preset) {
  x = x || {}; preset = preset || {};
  const cid = x.client_id || preset.client_id, c = cid ? G().clients.find(z => z.id === cid) || null : null;
  const did = x.dossier_id || preset.dossier_id || '';
  const affs = G().dossiers.filter(d => d.statut !== 'annule');
  let h = '<form id="faForm"><div class="params">' + champClient('fa', c)
    + '<div><label class="lbl" for="faAff">Affaire liée (facultatif)</label><select id="faAff"><option value="">—</option>' + affs.map(d => '<option value="' + d.id + '"' + (d.id === +did ? ' selected' : '') + '>' + esc(G().refTxt(d) + ' · ' + d.client_nom) + '</option>').join('') + '</select></div>'
    + '<div style="grid-column:1/-1"><label class="lbl" for="faObj">Objet</label><input type="text" id="faObj" value="' + esc(x.objet || preset.objet || '') + '"></div>';
  if (k === 'devis') h += '<div><label class="lbl" for="faDate">Date du devis</label><input type="date" id="faDate" value="' + (x.date_devis || today()) + '"></div><div><label class="lbl" for="faVal">Validité (jours)</label><input type="number" id="faVal" min="1" value="' + (x.validite_jours || P.devis_validite || 30) + '"></div>';
  else h += '<div><label class="lbl" for="faType">Type</label><select id="faType">' + opts({ facture: 'Facture', acompte: 'Facture d’acompte' }, x.type || 'facture') + '</select></div><div><label class="lbl" for="faEch">Échéance (vide = automatique)</label><input type="date" id="faEch" value="' + (x.echeance || '') + '"></div>';
  h += '<div><label class="lbl" for="faTva">TVA (%)</label><input type="number" id="faTva" min="0" step="0.01" value="' + (x.tva_taux != null ? +x.tva_taux : P.tva_taux || 18) + '"></div><div><label class="lbl" for="faRem">Remise (FCFA, hors taxes)</label><input type="number" id="faRem" min="0" step="1" value="' + (+x.remise || 0) + '"></div></div>'
    + '<div class="tw" style="margin-top:12px"><table class="lgn"><thead><tr><th>Désignation</th><th>Quantité</th><th>Unité</th><th>Prix unitaire HT</th><th class="r">Total HT</th><th></th></tr></thead><tbody id="faL"></tbody></table></div><button type="button" class="btn small sec" id="faAdd" style="margin-top:8px">+ Ajouter une ligne</button>'
    + '<div id="faTot" style="margin:12px 0;text-align:right"></div><label class="lbl" for="faNotes">Notes (imprimées)</label><textarea id="faNotes" style="min-height:60px;font-family:inherit">' + esc(x.notes || '') + '</textarea>'
    + '<p id="faErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p><div class="row"><button class="btn" type="submit" id="faSave">Enregistrer</button>' + (x.id ? '<button class="btn sec" type="button" id="faDel" style="border-color:#b3261e;color:#b3261e">Supprimer ' + (k === 'devis' ? 'le devis' : 'le brouillon') + '</button>' : '') + '</div></form>';
  return h;
}
function brancherEditeur(k, x, preset) {
  brancherClient('fa');
  const ls = x && x.id ? lignesDe(k, x.id) : (preset && preset.lignes) || [{}];
  ls.forEach(l => $('faL').insertAdjacentHTML('beforeend', ligneTr(l)));
  const calc = () => {
    let ht = 0; $('faL').querySelectorAll('tr').forEach(tr => { const t = Math.round((+tr.querySelector('.lQ').value || 0) * (+tr.querySelector('.lP').value || 0)); tr.querySelector('.lT').textContent = nf(t); ht += t; });
    ht -= +$('faRem').value || 0; const tva = Math.round(ht * (+$('faTva').value || 0) / 100);
    $('faTot').innerHTML = 'Total HT <strong>' + fcfa(ht) + '</strong> · TVA ' + (+$('faTva').value || 0) + ' % <strong>' + fcfa(tva) + '</strong><br><span class="tot">Total TTC ' + fcfa(ht + tva) + '</span>';
  };
  const wire = tr => { tr.querySelectorAll('input').forEach(i => i.addEventListener('input', calc)); tr.querySelector('.lX').addEventListener('click', () => { tr.remove(); calc(); }); };
  $('faL').querySelectorAll('tr').forEach(wire);
  $('faAdd').addEventListener('click', () => { $('faL').insertAdjacentHTML('beforeend', ligneTr({})); wire($('faL').lastElementChild); $('faL').lastElementChild.querySelector('.lDes').focus(); calc(); });
  ['faTva', 'faRem'].forEach(id => $(id).addEventListener('input', calc));
  $('faAff').addEventListener('change', () => { const d = dossier(+$('faAff').value); if (d && !$('faObj').value) $('faObj').value = d.objet || ''; if (d && d.client_id && !$('faCli').value) { const c = client(d.client_id); $('faCli').value = c.nom + ' (' + c.numero + ')'; $('faCli').dispatchEvent(new Event('input')); } });
  calc();
  $('faForm').addEventListener('submit', async e => {
    e.preventDefault(); $('faErr').textContent = '';
    const lignes = [...$('faL').querySelectorAll('tr')].map((tr, i) => ({ ordre: i, designation: tr.querySelector('.lDes').value.trim(), quantite: +tr.querySelector('.lQ').value || 0, unite: tr.querySelector('.lU').value.trim(), prix_unitaire: Math.round(+tr.querySelector('.lP').value || 0) })).filter(l => l.designation);
    if (!lignes.length) { $('faErr').textContent = 'Ajoutez au moins une ligne avec une désignation.'; return; }
    $('faSave').disabled = true;
    const rc = await clientOuCreer('fa', true);
    if (rc.erreur) { $('faErr').textContent = rc.erreur; $('faSave').disabled = false; return; }
    const v = { client_id: rc.client.id, dossier_id: +$('faAff').value || null, objet: $('faObj').value.trim(), tva_taux: +$('faTva').value || 0, remise: +$('faRem').value || 0, notes: $('faNotes').value.trim() };
    const T = k === 'devis' ? 'devis' : 'factures', TL = k === 'devis' ? 'devis_lignes' : 'facture_lignes', fk = k === 'devis' ? 'devis_id' : 'facture_id';
    if (k === 'devis') { v.date_devis = $('faDate').value || today(); v.validite_jours = +$('faVal').value || 30; }
    else { v.type = $('faType').value; v.echeance = $('faEch').value || null; if (preset && preset.devis_id) v.devis_id = preset.devis_id; }
    const r = x && x.id ? await sb().from(T).update(v).eq('id', x.id).select().single() : await sb().from(T).insert(v).select().single();
    if (r.error) { $('faErr').textContent = 'Enregistrement refusé : ' + r.error.message; $('faSave').disabled = false; return; }
    const id = r.data.id;
    if (x && x.id) { const d = await sb().from(TL).delete().eq(fk, id); if (d.error) { $('faErr').textContent = d.error.message; $('faSave').disabled = false; return; } }
    const rl = await sb().from(TL).insert(lignes.map(l => Object.assign({ [fk]: id }, l)));
    if (rl.error) { $('faErr').textContent = 'Lignes refusées : ' + rl.error.message; $('faSave').disabled = false; return; }
    G().toast(k === 'devis' ? 'Devis ' + r.data.numero + ' enregistré.' : 'Brouillon de facture enregistré.');
    cur = { k, id }; charger();
  });
  const del = $('faDel');
  if (del) del.addEventListener('click', () => confirmer(del, 'Supprimer définitivement ?', async () => {
    const r = await sb().from(k === 'devis' ? 'devis' : 'factures').delete().eq('id', x.id);
    if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
    cur = null; $('faPanel').classList.add('hide'); G().toast('Supprimé.'); charger();
  }));
}
function confirmer(btn, texte, f) {
  const s = document.createElement('span'); s.innerHTML = ' <strong style="color:#b3261e">' + esc(texte) + '</strong> <button class="btn small" type="button" style="background:#b3261e">Confirmer</button> <button class="btn small sec" type="button">Non</button>';
  btn.after(s); btn.disabled = true;
  s.querySelectorAll('button')[0].addEventListener('click', () => { s.remove(); btn.disabled = false; f(); });
  s.querySelectorAll('button')[1].addEventListener('click', () => { s.remove(); btn.disabled = false; });
}

// ---------- ouverture d'un devis ou d'une facture ----------
function nouveau(k, preset) {
  cur = { k, id: null };
  $('faTitle').textContent = k === 'devis' ? 'Nouveau devis' : 'Nouvelle facture (brouillon)';
  $('faBody').innerHTML = editeur(k, null, preset); brancherEditeur(k, null, preset);
  montrer(false);
}
function montrer(quiet) {
  const b = document.querySelector('.subtabs [data-sub=fac]'); if (b && b.getAttribute('aria-selected') !== 'true') b.click();
  $('faPanel').classList.remove('hide'); if (!quiet) $('faPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function ouvrir(k, id, quiet) {
  const x = (k === 'devis' ? DV : FA).find(z => z.id === id); if (!x) { cur = null; $('faPanel').classList.add('hide'); return; }
  cur = { k, id };
  const c = client(x.client_id), dos = dossier(x.dossier_id);
  if (k === 'devis') {
    $('faTitle').innerHTML = 'Devis ' + esc(x.numero) + ' ' + pill(SDV, x.statut);
    const fs = FA.filter(f => f.devis_id === x.id);
    let h = x.statut === 'accepte' || x.statut === 'refuse' ? lecture('devis', x) : editeur('devis', x);
    h += '<div class="gd-acts"><button class="btn small sec" type="button" id="faPrint">Imprimer / PDF</button>' + (c.telephone ? '<button class="btn small sec" type="button" id="faWa">Envoyer par WhatsApp</button>' : '')
      + (x.statut === 'brouillon' ? '<button class="btn small sec" type="button" id="faSent">Marquer envoyé</button>' : '')
      + (x.statut === 'brouillon' || x.statut === 'envoye' ? '<button class="btn small" type="button" id="faAcc">Accepté par le client</button><button class="btn small sec" type="button" id="faRef">Refusé</button>' : '') + '</div>';
    if (x.statut === 'accepte') {
      h += '<div class="gd-acts"><div><label class="lbl" for="faPct">Acompte (%)</label><input type="number" id="faPct" min="1" max="100" value="50" style="max-width:90px"></div><button class="btn small" type="button" id="faAcpt">Facture d’acompte</button><button class="btn small" type="button" id="faSolde">Facture ' + (fs.some(f => f.type === 'acompte' && f.statut !== 'annulee') ? 'du solde' : 'totale') + '</button>'
        + (G().isAdmin() && dos && !dos.numero ? '<button class="btn small sec" type="button" id="faBc">Enregistrer comme bon de commande de l’affaire</button>' : '') + (G().isAdmin() && !dos ? '<button class="btn small sec" type="button" id="faAffNew">Créer l’affaire</button>' : '') + '</div>';
    }
    if (fs.length) h += '<p style="margin:8px 0 0">Factures liées : ' + fs.map(f => '<a href="#" data-of="' + f.id + '">' + esc(f.numero || 'brouillon n° ' + f.id) + '</a> (' + SFA[f.statut][0].toLowerCase() + ')').join(', ') + '</p>';
    $('faBody').innerHTML = h;
    if (x.statut !== 'accepte' && x.statut !== 'refuse') brancherEditeur('devis', x);
  } else {
    $('faTitle').innerHTML = (x.numero ? TYPE[x.type] + ' ' + esc(x.numero) : 'Brouillon de ' + TYPE[x.type].toLowerCase()) + ' ' + pill(SFA, x.statut);
    let h = x.statut === 'brouillon' ? editeur('facture', x) : lecture('facture', x);
    h += '<div class="gd-acts"><button class="btn small sec" type="button" id="faPrint">' + (x.statut === 'brouillon' ? 'Aperçu' : 'Imprimer / PDF') + '</button>' + (x.statut !== 'brouillon' && c.telephone ? '<button class="btn small sec" type="button" id="faWa">Envoyer par WhatsApp</button>' : '')
      + (x.statut === 'brouillon' ? '<button class="btn small" type="button" id="faEmit">Émettre la facture</button>' : '')
      + ((x.statut === 'emise' || x.statut === 'partielle' || x.statut === 'payee') && x.type !== 'avoir' ? '<button class="btn small sec" type="button" id="faAvoir" style="border-color:#b3261e;color:#b3261e">Annuler par un avoir</button>' : '') + '</div>';
    if ((x.statut === 'emise' || x.statut === 'partielle') && x.type !== 'avoir') h += '<form id="faPay" class="ivf"><div><label class="lbl" for="fpM">Montant encaissé</label><input type="number" id="fpM" min="1" value="' + reste(x) + '"></div><div><label class="lbl" for="fpMode">Mode</label><select id="fpMode">' + opts(MODES_P, 'especes') + '</select></div><div><label class="lbl" for="fpD">Date</label><input type="date" id="fpD" value="' + today() + '"></div><div style="flex:2 1 200px"><label class="lbl" for="fpRef">Référence (n° de transaction, chèque…)</label><input type="text" id="fpRef"></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer l’encaissement</button></div></form>';
    const ps = PA.filter(p => p.facture_id === x.id), rs = RE.filter(r => r.facture_id === x.id);
    if (ps.length) h += '<h3 style="margin:14px 0 6px;color:var(--navy);font-size:15px">Encaissements</h3><table class="stack"><tbody>' + ps.map(p => '<tr><td>' + dfr(p.date_paiement) + '</td><td>' + MODES[p.mode] + '</td><td>' + esc(p.reference) + '</td><td><strong>' + fcfa(p.montant) + '</strong></td><td class="muted">' + esc(G().techName(p.cree_par)) + '</td></tr>').join('') + '</tbody></table>';
    if (rs.length) h += '<p class="muted" style="margin-top:8px">Relances : ' + rs.map(r => dfr(r.cree_le) + ' (' + esc(r.canal) + ')').join(', ') + '</p>';
    $('faBody').innerHTML = h;
    if (x.statut === 'brouillon') brancherEditeur('facture', x);
  }
  brancherActions(k, x);
  montrer(quiet);
}
function lecture(k, x) {
  const c = client(x.client_id), dos = dossier(x.dossier_id), ls = lignesDe(k, x.id);
  return '<p><strong>' + esc(c.nom) + '</strong> <span class="muted">' + esc(c.numero) + '</span>' + (dos ? ' · affaire ' + esc(G().refTxt(dos)) : '') + '<br>' + esc(x.objet) + '<br><span class="muted">' + (k === 'devis' ? 'Daté du ' + dfr(x.date_devis) + ', valable ' + x.validite_jours + ' jours' : 'Émise le ' + dfr(x.date_facture) + ', échéance ' + dfr(x.echeance)) + '</span></p>'
    + '<table class="stack"><thead><tr><th>Désignation</th><th>Quantité</th><th>Prix unitaire HT</th><th>Total HT</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.designation) + '</td><td>' + (+l.quantite).toLocaleString('fr-FR') + ' ' + esc(l.unite) + '</td><td>' + fcfa(l.prix_unitaire) + '</td><td>' + fcfa(Math.round(l.quantite * l.prix_unitaire)) + '</td></tr>').join('') + '</tbody></table>'
    + '<p style="text-align:right">' + (+x.remise ? 'Remise ' + fcfa(x.remise) + ' · ' : '') + 'Total HT <strong>' + fcfa(x.total_ht) + '</strong> · TVA ' + (+x.tva_taux) + ' % <strong>' + fcfa(x.total_tva) + '</strong><br><span class="tot">Total TTC ' + fcfa(x.total_ttc) + '</span>' + (k === 'facture' && x.type !== 'avoir' ? '<br>Encaissé ' + fcfa(x.paye) + (reste(x) ? ' · <strong style="color:#b3261e">reste ' + fcfa(reste(x)) + '</strong>' : '') : '') + '</p>';
}

function brancherActions(k, x) {
  const on = (id, f) => { const el = $(id); if (el) el.addEventListener('click', f); };
  const T = k === 'devis' ? 'devis' : 'factures';
  const maj = async (o, msg) => { const r = await sb().from(T).update(o).eq('id', x.id); G().toast(r.error ? 'Refusé : ' + r.error.message : msg); if (!r.error) charger(); return !r.error; };
  on('faPrint', () => document_(k, x));
  on('faWa', () => { const c = client(x.client_id); wa(c.telephone, 'Bonjour ' + c.nom + ', voici ' + (k === 'devis' ? 'notre devis ' + x.numero : 'notre facture ' + x.numero) + ' de ' + fcfa(x.total_ttc) + ' TTC' + (x.objet ? ' pour : ' + x.objet : '') + '. Le document PDF suit dans ce message. ' + (P.ent_raison_sociale || 'GéoPrisme Ingénierie') + '.'); if (k === 'devis' && x.statut === 'brouillon') maj({ statut: 'envoye' }, 'Devis marqué envoyé.'); });
  on('faSent', () => maj({ statut: 'envoye' }, 'Devis marqué envoyé.'));
  on('faAcc', () => maj({ statut: 'accepte' }, 'Devis accepté.'));
  on('faRef', () => maj({ statut: 'refuse' }, 'Devis refusé.'));
  on('faAcpt', () => depuisDevis(x, 'acompte', +$('faPct').value || 0));
  on('faSolde', () => depuisDevis(x, 'facture'));
  on('faBc', async () => {
    const r = await sb().from('dossiers').update({ bc_numero: x.numero, bc_date: today(), bc_montant: x.total_ttc }).eq('id', x.dossier_id).select().single();
    if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
    await G().journal(x.dossier_id, 'Devis ' + x.numero + ' accepté (' + fcfa(x.total_ttc) + ' TTC) enregistré comme bon de commande : référence ' + r.data.numero + ' réservée.');
    G().toast('Affaire passée en projet : ' + r.data.numero + '.'); G().reload();
  });
  on('faAffNew', async () => {
    const c = client(x.client_id);
    const r = await sb().from('dossiers').insert({ prestation: 'autre', objet: x.objet, client_id: c.id, client_nom: c.nom, client_tel: c.telephone || '', client_email: c.email || '', commune: c.commune || '', bc_numero: x.numero, bc_date: today(), bc_montant: x.total_ttc }).select().single();
    if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
    await sb().from('devis').update({ dossier_id: r.data.id }).eq('id', x.id);
    await G().journal(r.data.id, 'Affaire créée depuis le devis accepté ' + x.numero + ' (' + fcfa(x.total_ttc) + ' TTC) : référence ' + r.data.numero + ' réservée. Pensez à préciser la prestation.');
    G().toast('Affaire ' + r.data.numero + ' créée.'); G().reload();
  });
  $('faBody').querySelectorAll('[data-of]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); ouvrir('facture', +a.dataset.of); }));
  const emit = $('faEmit');
  if (emit) emit.addEventListener('click', () => {
    const manque = ['ent_rccm', 'ent_ncc'].filter(k2 => !P[k2]).map(k2 => k2 === 'ent_rccm' ? 'RCCM' : 'NCC');
    if (!lignesDe('facture', x.id).length) { G().toast('Enregistrez d’abord les lignes de la facture.'); return; }
    confirmer(emit, (manque.length ? manque.join(' et ') + ' non renseignés. ' : '') + 'Après émission, la facture reçoit son numéro et ne peut plus être modifiée.', async () => {
      const r = await sb().from('factures').update({ statut: 'emise' }).eq('id', x.id).select().single();
      if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
      if (x.dossier_id) await G().journal(x.dossier_id, TYPE[x.type] + ' ' + r.data.numero + ' émise : ' + fcfa(r.data.total_ttc) + ' TTC, échéance ' + dfr(r.data.echeance) + '.');
      G().toast('Facture ' + r.data.numero + ' émise.'); charger();
    });
  });
  const av = $('faAvoir');
  if (av) av.addEventListener('click', () => confirmer(av, 'Un avoir du même montant sera émis et la facture passera à « Annulée ».' + (+x.paye ? ' Les ' + fcfa(x.paye) + ' déjà encaissés seront à rembourser au client.' : ''), async () => {
    const r = await sb().from('factures').insert({ type: 'avoir', client_id: x.client_id, dossier_id: x.dossier_id, devis_id: x.devis_id, facture_origine: x.id, objet: 'Avoir annulant la facture ' + x.numero + (x.objet ? ' (' + x.objet + ')' : ''), tva_taux: x.tva_taux, remise: x.remise }).select().single();
    if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
    const rl = await sb().from('facture_lignes').insert(lignesDe('facture', x.id).map((l, i) => ({ facture_id: r.data.id, ordre: i, designation: l.designation, quantite: l.quantite, unite: l.unite, prix_unitaire: l.prix_unitaire })));
    if (rl.error) { G().toast('Refusé : ' + rl.error.message); return; }
    const e2 = await sb().from('factures').update({ statut: 'emise' }).eq('id', r.data.id).select().single();
    if (e2.error) { G().toast('Refusé : ' + e2.error.message); return; }
    await sb().from('factures').update({ statut: 'annulee' }).eq('id', x.id);
    if (x.dossier_id) await G().journal(x.dossier_id, 'Facture ' + x.numero + ' annulée par l’avoir ' + e2.data.numero + '.');
    G().toast('Avoir ' + e2.data.numero + ' émis.'); cur = { k: 'facture', id: r.data.id }; charger();
  }));
  const pay = $('faPay');
  if (pay) pay.addEventListener('submit', async e => {
    e.preventDefault();
    const v = { facture_id: x.id, montant: +$('fpM').value || 0, mode: $('fpMode').value, date_paiement: $('fpD').value || today(), reference: $('fpRef').value.trim() };
    if (v.montant <= 0) { G().toast('Indiquez le montant.'); return; }
    const r = await sb().from('paiements').insert(v);
    if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
    if (x.dossier_id) await G().journal(x.dossier_id, 'Encaissement de ' + fcfa(v.montant) + ' (' + MODES[v.mode] + (v.reference ? ', réf. ' + v.reference : '') + ') sur la facture ' + x.numero + '.');
    G().toast('Encaissement enregistré.'); charger();
  });
}

async function depuisDevis(dv, type, pct) {
  const acomptes = FA.filter(f => f.devis_id === dv.id && f.type === 'acompte' && f.statut !== 'annulee' && f.statut !== 'brouillon');
  let lignes, remise = 0, objet;
  if (type === 'acompte') {
    if (!(pct > 0 && pct <= 100)) { G().toast('Pourcentage d’acompte invalide.'); return; }
    lignes = [{ designation: 'Acompte de ' + pct + ' % sur le devis ' + dv.numero + (dv.objet ? ' : ' + dv.objet : ''), quantite: 1, unite: 'forfait', prix_unitaire: Math.round(dv.total_ht * pct / 100) }];
    objet = 'Acompte ' + pct + ' % · ' + (dv.objet || dv.numero);
  } else {
    lignes = lignesDe('devis', dv.id).map(l => ({ designation: l.designation, quantite: l.quantite, unite: l.unite, prix_unitaire: l.prix_unitaire }));
    acomptes.forEach(a => lignes.push({ designation: 'Déduction de l’acompte facturé ' + a.numero, quantite: 1, unite: '', prix_unitaire: -a.total_ht }));
    remise = +dv.remise || 0; objet = dv.objet || ('Devis ' + dv.numero);
  }
  const r = await sb().from('factures').insert({ type: type === 'acompte' ? 'acompte' : 'facture', client_id: dv.client_id, dossier_id: dv.dossier_id, devis_id: dv.id, objet, tva_taux: dv.tva_taux, remise, notes: 'Selon devis ' + dv.numero + ' du ' + dfr(dv.date_devis) + '.' }).select().single();
  if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
  const rl = await sb().from('facture_lignes').insert(lignes.map((l, i) => Object.assign({ facture_id: r.data.id, ordre: i }, l)));
  if (rl.error) { G().toast('Refusé : ' + rl.error.message); return; }
  G().toast('Brouillon de facture créé : vérifiez-le puis émettez-le.'); cur = { k: 'facture', id: r.data.id }; vue = 'factures'; setVue('factures'); charger();
}

// ---------- relances ----------
function wa(tel, texte) {
  let n = String(tel || '').replace(/\D/g, '');
  if (n.length === 10 && n[0] === '0') n = '225' + n; else if (n.length === 10) n = '225' + n;
  window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(texte), '_blank', 'noopener');
}
async function relancer(fid, canal) {
  const x = FA.find(f => f.id === fid), c = client(x.client_id);
  const txt = 'Bonjour ' + c.nom + ', sauf erreur de notre part, la facture ' + x.numero + ' du ' + dfr(x.date_facture) + (x.objet ? ' (' + x.objet + ')' : '') + ' reste à régler pour ' + fcfa(reste(x)) + ', échéance le ' + dfr(x.echeance) + '. Vous pouvez payer par Orange Money, Wave, MTN, Moov, virement ou en espèces à notre bureau. Merci. ' + (P.ent_raison_sociale || 'GéoPrisme Ingénierie') + ', ' + (P.ent_telephone || '');
  if (canal === 'whatsapp') wa(c.telephone, txt);
  else if (canal === 'email') location.href = 'mailto:' + encodeURIComponent(c.email) + '?subject=' + encodeURIComponent('Facture ' + x.numero + ' – rappel') + '&body=' + encodeURIComponent(txt);
  const r = await sb().from('relances').insert({ facture_id: fid, canal, notes: canal === 'telephone' ? 'Appel téléphonique' : '' });
  G().toast(r.error ? 'Relance non notée : ' + r.error.message : 'Relance notée.'); charger();
}

// ---------- document imprimable ----------
function document_(k, x) {
  const c = client(x.client_id), dos = dossier(x.dossier_id), ls = lignesDe(k, x.id);
  const titre = k === 'devis' ? 'Devis' : x.statut === 'brouillon' ? 'Brouillon – ' + TYPE[x.type] : TYPE[x.type];
  const num = k === 'devis' ? x.numero : x.numero || 'non émise';
  const ident = [P.ent_forme, P.ent_capital ? 'capital ' + P.ent_capital + ' FCFA' : '', P.ent_rccm ? 'RCCM ' + P.ent_rccm : '', P.ent_ncc ? 'NCC ' + P.ent_ncc : '', P.ent_regime].filter(Boolean).join(' · ');
  const entete = '<div class="en" style="display:flex;justify-content:space-between;gap:20px"><div style="display:flex;align-items:center;gap:14px"><img src="' + logo() + '" alt="" style="height:62px"><div><h1>' + esc(P.ent_raison_sociale || 'GéoPrisme Ingénierie') + '</h1><small>Géomatique · Topographie · Bâtiment</small><small>' + esc([P.ent_adresse, P.ent_telephone, P.ent_email].filter(Boolean).join(' · ')) + '</small></div></div><div style="text-align:right"><h1 style="color:#c92a80">' + esc(titre) + '</h1><small>N° ' + esc(num) + '</small><small>' + (k === 'devis' ? 'Date : ' + dfr(x.date_devis) + '<br>Valable ' + x.validite_jours + ' jours' : 'Date : ' + dfr(x.date_facture || today()) + (x.echeance ? '<br>Échéance : ' + dfr(x.echeance) : '')) + '</small></div></div>';
  const corps = (x.statut === 'brouillon' && k === 'facture' ? '<p style="color:#b3261e;font-weight:700;font-size:16px">BROUILLON – document sans valeur de facture</p>' : '')
    + '<table style="margin-bottom:10px"><tr><td style="width:55%;border:0"><strong>Objet</strong><br>' + esc(x.objet || '—') + (dos ? '<br><span class="muted">Affaire ' + esc(G().refTxt(dos)) + '</span>' : '') + (k === 'facture' && x.devis_id ? '<br><span class="muted">Selon devis ' + esc((DV.find(d => d.id === x.devis_id) || {}).numero || '') + '</span>' : '') + (x.type === 'avoir' && x.facture_origine ? '<br><span class="muted">Annule la facture ' + esc((FA.find(f => f.id === x.facture_origine) || {}).numero || '') + '</span>' : '') + '</td><td style="border:1px solid #ccc;padding:8px"><strong>' + esc(c.nom) + '</strong>' + ([c.contact, c.adresse, c.commune].filter(Boolean).length ? '<br>' + esc([c.contact, c.adresse, c.commune].filter(Boolean).join(', ')) : '') + (c.telephone ? '<br>Tél. ' + esc(c.telephone) : '') + (c.email ? '<br>' + esc(c.email) : '') + '<br><span class="muted">Client ' + esc(c.numero) + '</span></td></tr></table>'
    + '<table><thead><tr><th>Désignation</th><th class="r">Quantité</th><th class="r">Prix unitaire HT</th><th class="r">Total HT</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.designation) + '</td><td class="r">' + (+l.quantite).toLocaleString('fr-FR') + ' ' + esc(l.unite) + '</td><td class="r">' + nf(l.prix_unitaire) + '</td><td class="r">' + nf(Math.round(l.quantite * l.prix_unitaire)) + '</td></tr>').join('')
    + (+x.remise ? '<tr><td colspan="3">Remise</td><td class="r">− ' + nf(x.remise) + '</td></tr>' : '') + '<tr><td colspan="3"><strong>Total HT</strong></td><td class="r"><strong>' + nf(x.total_ht) + '</strong></td></tr><tr><td colspan="3">TVA ' + (+x.tva_taux).toLocaleString('fr-FR') + ' %</td><td class="r">' + nf(x.total_tva) + '</td></tr><tr class="tot"><td colspan="3">' + (x.type === 'avoir' ? 'Montant de l’avoir TTC' : 'Total TTC') + '</td><td class="r">' + fcfa(x.total_ttc) + '</td></tr>'
    + (k === 'facture' && x.type !== 'avoir' && +x.paye ? '<tr><td colspan="3">Déjà réglé</td><td class="r">' + fcfa(x.paye) + '</td></tr><tr><td colspan="3"><strong>Reste à payer</strong></td><td class="r"><strong>' + fcfa(reste(x)) + '</strong></td></tr>' : '') + '</tbody></table>'
    + '<p>' + (k === 'devis' ? 'Arrêté le présent devis' : x.type === 'avoir' ? 'Arrêté le présent avoir' : 'Arrêtée la présente facture') + ' à la somme de : <strong>' + esc(enLettres(x.total_ttc)) + '</strong> TTC.</p>'
    + (x.notes ? '<p>' + esc(x.notes).replace(/\n/g, '<br>') + '</p>' : '')
    + (k === 'devis' ? '<div class="sig"><div>Pour ' + esc(P.ent_raison_sociale || 'GéoPrisme Ingénierie') + '<br><span class="muted">Date et signature</span></div><div>Bon pour accord du client<br><span class="muted">Date, signature et cachet</span></div></div>' : '<h2>Conditions de paiement</h2><div class="cond">' + esc(P.conditions_paiement || '') + (P.ent_banque ? '\nBanque : ' + esc(P.ent_banque) : '') + '</div>')
    + '<p class="muted" style="margin-top:24px;border-top:1px solid #ddd;padding-top:6px;font-size:10.5px;text-align:center">' + esc(P.ent_raison_sociale || 'GéoPrisme Ingénierie') + (ident ? ' · ' + esc(ident) : '') + '</p>';
  imprimer(titre + ' ' + num, corps, false, entete);
}

// ---------- affaire : devis et factures liés ----------
let affCur = null;
function affaire() {
  if (!affCur || !actif() || !pret) return;
  const dv = DV.filter(d => d.dossier_id === affCur), fa = FA.filter(f => f.dossier_id === affCur);
  const tot = fa.filter(f => f.statut !== 'brouillon' && f.statut !== 'annulee' && f.type !== 'avoir').reduce((s, f) => s + +f.total_ttc, 0), enc = fa.reduce((s, f) => s + +f.paye, 0);
  $('dtFac').innerHTML = dv.length + fa.length ? '<table class="stack"><tbody>' + dv.map(d => '<tr class="faRow" data-k="devis" data-id="' + d.id + '" tabindex="0"><td><strong>' + esc(d.numero) + '</strong> devis</td><td>' + esc(d.objet) + '</td><td>' + fcfa(d.total_ttc) + '</td><td>' + pill(SDV, d.statut) + '</td></tr>').join('') + fa.map(f => '<tr class="faRow" data-k="facture" data-id="' + f.id + '" tabindex="0"><td><strong>' + esc(f.numero || 'Brouillon') + '</strong> ' + TYPE[f.type].toLowerCase() + '</td><td>' + esc(f.objet) + '</td><td>' + (f.type === 'avoir' ? '− ' : '') + fcfa(f.total_ttc) + '</td><td>' + pill(SFA, f.statut) + '</td></tr>').join('') + '</tbody></table><p class="muted" style="margin:6px 0 0">Facturé ' + fcfa(tot) + ' · encaissé ' + fcfa(enc) + '</p>' : '<p class="muted" style="margin:0">Aucun devis ni facture pour cette affaire.</p>';
  $('dtFac').querySelectorAll('.faRow').forEach(tr => tr.addEventListener('click', () => ouvrir(tr.dataset.k, +tr.dataset.id)));
}
addEventListener('gp-dossier', e => { affCur = e.detail.id; affaire(); });
$('dtNewDev').addEventListener('click', () => { const d = dossier(affCur); if (d) nouveau('devis', { client_id: d.client_id, dossier_id: d.id, objet: d.objet }); });

$('faNewDev').addEventListener('click', () => nouveau('devis'));
$('faNewFac').addEventListener('click', () => nouveau('facture'));
$('faClose').addEventListener('click', () => { cur = null; $('faPanel').classList.add('hide'); });
document.querySelectorAll('#faTabs button').forEach(b => b.addEventListener('click', () => setVue(b.dataset.v)));
$('faQ').addEventListener('input', liste);
$('faF').addEventListener('change', liste);
setVue('devis');
addEventListener('gp-data', charger);
if (window.gpG) charger();
