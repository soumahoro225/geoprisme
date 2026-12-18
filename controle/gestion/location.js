/* GéoPrisme · Location de matériel : réservation, sortie, retour, caution, bon de location */
import { $, esc, dfr, today, fcfa, jours, MODES, opts, champClient, brancherClient, clientOuCreer, imprimer } from './comptoir.js?v=2';

const STAT = { reservee: ['Réservée', 'info'], en_cours: ['En cours', 'warn'], rendue: ['Rendue', 'ok'], annulee: ['Annulée', 'na'] };
const CAUT = { aucune: 'Aucune', encaissee: 'Encaissée', rendue: 'Rendue', retenue: 'Retenue' };
const sb = () => window.gpSB;
let cur = null, conditions = '';

const G = () => window.gpG;
const retard = x => x.statut === 'en_cours' && today() > x.retour_prevu;
const lignes = id => G().locLignes.filter(l => l.location_id === id).map(l => Object.assign({}, l, { m: G().materiel.find(m => m.id === l.materiel_id) || { code: '?', designation: '' } }));
const client = x => G().clients.find(c => c.id === x.client_id) || { nom: '—', numero: '', telephone: '' };
const totalDu = x => +x.total + +x.supplement;
const pill = x => retard(x) ? '<span class="pill ko">En retard</span>' : '<span class="pill ' + STAT[x.statut][1] + '">' + STAT[x.statut][0] + '</span>';

function rendre() {
  if (!G() || !document.body.classList.contains('comptoir')) return;
  const L = G().locations, t = today(), mois = t.slice(0, 7);
  const ca = L.filter(x => x.statut !== 'annulee' && x.date_sortie.slice(0, 7) === mois).reduce((s, x) => s + totalDu(x), 0);
  const caut = L.filter(x => x.caution_statut === 'encaissee').reduce((s, x) => s + +x.caution_montant, 0);
  const du = L.filter(x => x.statut !== 'annulee').reduce((s, x) => s + Math.max(0, totalDu(x) - x.paye), 0);
  $('loKpi').innerHTML = [[L.filter(x => x.statut === 'en_cours').length, 'En cours'], [L.filter(retard).length, 'En retard'], [L.filter(x => x.statut === 'reservee').length, 'Réservées'], [fcfa(ca), 'Chiffre du mois'], [fcfa(du), 'Reste à encaisser'], [fcfa(caut), 'Cautions détenues']].map(k => '<div class="kpi"><strong style="font-size:20px">' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  const q = $('loQ').value.trim().toLowerCase(), f = $('loF').value;
  const rows = L.filter(x => (f === 'actives' ? x.statut === 'reservee' || x.statut === 'en_cours' : f === 'retard' ? retard(x) : !f || x.statut === f)
    && (!q || [x.numero, client(x).nom, client(x).telephone, lignes(x.id).map(l => l.m.code + ' ' + l.m.designation).join(' ')].join(' ').toLowerCase().includes(q)));
  $('loList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Client</th><th>Matériel</th><th>Période</th><th>Montant</th><th>Statut</th></tr></thead><tbody>' + rows.map(x => {
    const c = client(x), reste = totalDu(x) - x.paye;
    return '<tr class="loRow" data-l="' + x.id + '" tabindex="0"><td><strong>' + esc(x.numero) + '</strong></td><td>' + esc(c.nom) + '<br><span class="muted">' + esc(c.telephone) + '</span></td><td>' + lignes(x.id).map(l => esc(l.m.code + ' ' + l.m.designation)).join('<br>') + '</td><td>' + dfr(x.date_sortie) + ' → ' + dfr(x.retour_reel || x.retour_prevu) + '<br><span class="muted">' + x.jours + ' j' + (x.retour_reel ? ' · rendu' : ' · retour prévu') + '</span></td><td>' + fcfa(totalDu(x)) + (reste > 0 && x.statut !== 'annulee' ? '<br><span class="pill ko">Reste ' + fcfa(reste) + '</span>' : '') + '</td><td>' + pill(x) + '</td></tr>';
  }).join('') + '</tbody></table>' : '<p class="muted">' + (L.length ? 'Aucune location ne correspond.' : 'Aucune location pour l’instant.') + '</p>';
  $('loList').querySelectorAll('.loRow').forEach(tr => { const go = () => ouvrir(+tr.dataset.l); tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  if (cur) ouvrir(cur, true);
}

// ---------- nouvelle location ----------
function dispo(m, du, au) {
  if (m.etat !== 'disponible') return 'en maintenance';
  const lo = G().loueSur(m.id, du, au); if (lo) return 'loué : ' + lo.numero;
  const iv = G().interv.find(i => i.statut !== 'annulee' && i.jour >= du && i.jour <= au && G().affect.some(a => a.intervention_id === i.id && a.materiel_id === m.id));
  if (iv) { const d = G().dossiers.find(x => x.id === iv.dossier_id); return 'intervention le ' + dfr(iv.jour) + (d ? ' (' + G().refTxt(d) + ')' : ''); }
  return '';
}
function nouvelle() {
  cur = null;
  const t = today(), dm = new Date(); dm.setDate(dm.getDate() + 1);
  $('loTitle').textContent = 'Nouvelle location';
  $('loBody').innerHTML = '<form id="loForm"><div class="params">' + champClient('lo') + '<div><label class="lbl" for="loCni">Pièce d’identité (type et n°)</label><input type="text" id="loCni" placeholder="CNI C00…"></div>'
    + '<div><label class="lbl" for="loDu">Sortie le</label><input type="date" id="loDu" value="' + t + '" required></div><div><label class="lbl" for="loAu">Retour prévu le</label><input type="date" id="loAu" value="' + dm.toISOString().slice(0, 10) + '" required></div></div>'
    + '<h3 class="fmh">Matériel à louer</h3><p class="muted" style="margin:0 0 6px;font-size:13px">Cochez les appareils remis au client. Le tarif et la caution se reprennent de la fiche Matériel et restent modifiables ici.</p><div class="tw"><table class="lgn" id="loMat"></table></div>'
    + '<div class="params" style="margin-top:12px"><div><label class="lbl" for="loRem">Remise (FCFA)</label><input type="number" id="loRem" min="0" step="500" value="0"></div><div><label class="lbl" for="loCau">Caution (FCFA)</label><input type="number" id="loCau" min="0" step="1000" value="0"></div><div><label class="lbl" for="loCauS">Caution</label><select id="loCauS">' + opts({ aucune: 'Pas de caution', encaissee: 'Encaissée' }, 'encaissee') + '</select></div>'
    + '<div><label class="lbl" for="loPaye">Montant encaissé (FCFA)</label><input type="number" id="loPaye" min="0" step="500" value="0"></div><div><label class="lbl" for="loMode">Mode de paiement</label><select id="loMode">' + opts(MODES, '') + '</select></div><div><label class="lbl" for="loSortie">Le matériel part</label><select id="loSortie"><option value="1">Maintenant (sortie immédiate)</option><option value="0">Plus tard (réservation)</option></select></div></div>'
    + '<label class="lbl" for="loNotes">Notes</label><input type="text" id="loNotes" placeholder="Accessoires remis : trépied, canne, batteries…">'
    + '<p class="tot" id="loTot" style="margin:14px 0 0"></p><p id="loErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p>'
    + '<div class="row"><button class="btn" type="submit" id="loSave">Enregistrer la location</button></div></form>';
  brancherClient('lo');
  const admin = G().isAdmin();
  const maj = () => {
    const du = $('loDu').value, au = $('loAu').value;
    const avant = {}; $('loMat').querySelectorAll('tr[data-m]').forEach(tr => { avant[tr.dataset.m] = { c: tr.querySelector('.mC').checked, t: tr.querySelector('.mT').value, k: tr.querySelector('.mK').value }; });
    const liste = G().materiel.filter(m => m.etat !== 'hors_service');
    if (!liste.length) { $('loMat').innerHTML = '<tr><td class="muted">Aucun matériel dans l’inventaire : ajoutez vos appareils dans le sous-onglet Matériel.</td></tr>'; calc(false); return; }
    $('loMat').innerHTML = '<thead><tr><th></th><th>Appareil</th><th>Disponibilité</th><th>Tarif / jour (FCFA)</th><th>Caution (FCFA)</th></tr></thead><tbody>' + liste.map(m => {
      const ko = du && au ? dispo(m, du, au) : '', interdit = !m.louable && !admin, a = avant[m.id] || {};
      const t = a.t != null ? a.t : (m.tarif_jour != null ? m.tarif_jour : ''), k = a.k != null ? a.k : (m.caution != null ? m.caution : '');
      return '<tr data-m="' + m.id + '"' + (ko || interdit ? ' style="opacity:.55"' : '') + '><td><input type="checkbox" class="mC" aria-label="Louer ' + esc(m.code) + '"' + (ko || interdit ? ' disabled' : a.c ? ' checked' : '') + '></td><td><strong>' + esc(m.code) + '</strong> ' + esc(m.designation) + (m.numero_serie ? '<br><span class="muted">n° ' + esc(m.numero_serie) + '</span>' : '') + '</td><td>' + (ko ? '<span class="pill ko">' + esc(ko) + '</span>' : interdit ? '<span class="muted">Non proposé à la location (à activer par la direction)</span>' : '<span class="pill ok">Disponible</span>' + (!m.louable ? '<br><span class="muted" style="font-size:12px">sera proposé à la location</span>' : '')) + '</td><td><input type="number" class="mT" min="0" step="500" value="' + esc(t) + '" style="max-width:130px"' + (interdit ? ' disabled' : '') + '></td><td><input type="number" class="mK" min="0" step="1000" value="' + esc(k) + '" style="max-width:130px"' + (interdit ? ' disabled' : '') + '></td></tr>';
    }).join('') + '</tbody>';
    $('loMat').querySelectorAll('.mC').forEach(c => c.addEventListener('change', () => calc(true)));
    $('loMat').querySelectorAll('.mT,.mK').forEach(c => c.addEventListener('input', () => calc(true)));
    calc(false);
  };
  const choix = () => [...$('loMat').querySelectorAll('tr[data-m]')].filter(tr => tr.querySelector('.mC').checked).map(tr => ({ m: G().materiel.find(x => x.id === +tr.dataset.m), t: +tr.querySelector('.mT').value || 0, k: +tr.querySelector('.mK').value || 0 }));
  const calc = cautAuto => {
    const du = $('loDu').value, au = $('loAu').value, n = Math.max(1, jours(du, au) || 0);
    const ms = choix();
    if (cautAuto) $('loCau').value = ms.reduce((s, x) => s + x.k, 0);
    const st = ms.reduce((s, x) => s + x.t, 0) * n, tot = Math.max(0, st - (+$('loRem').value || 0));
    $('loTot').textContent = (au < du ? 'Le retour doit suivre la sortie. ' : '') + n + ' jour' + (n > 1 ? 's' : '') + ' · ' + ms.length + ' appareil' + (ms.length > 1 ? 's' : '') + ' · Total ' + fcfa(tot) + (+$('loCau').value ? ' + caution ' + fcfa($('loCau').value) : '');
    return { n, ms, tot };
  };
  ['loDu', 'loAu'].forEach(id => $(id).addEventListener('change', maj));
  $('loRem').addEventListener('input', () => calc(false)); $('loCau').addEventListener('input', () => calc(false));
  maj();
  $('loForm').addEventListener('submit', async e => {
    e.preventDefault(); $('loErr').textContent = '';
    const { n, ms, tot } = calc(false), du = $('loDu').value, au = $('loAu').value;
    if (!ms.length) { $('loErr').textContent = 'Cochez au moins un appareil dans « Matériel à louer ».'; return; }
    if (ms.some(x => !x.t)) { $('loErr').textContent = 'Indiquez le tarif par jour de chaque appareil coché.'; return; }
    if (au < du) { $('loErr').textContent = 'Vérifiez les dates.'; return; }
    $('loSave').disabled = true;
    const rc = await clientOuCreer('lo', true);
    if (rc.erreur) { $('loErr').textContent = rc.erreur; $('loSave').disabled = false; return; }
    // Un appareil pas encore proposé à la location le devient, avec le tarif saisi (direction seulement)
    const aActiver = ms.filter(x => !x.m.louable || x.m.tarif_jour == null);
    if (aActiver.length) {
      const ra = await Promise.all(aActiver.map(x => sb().from('materiel').update({ louable: true, tarif_jour: x.t, caution: x.k || null }).eq('id', x.m.id)));
      const e = ra.find(z => z.error); if (e) { $('loErr').textContent = 'Matériel non activé pour la location : ' + e.error.message; $('loSave').disabled = false; return; }
    }
    const v = { client_id: rc.client.id, piece_identite: $('loCni').value.trim(), date_sortie: du, retour_prevu: au, jours: n, remise: +$('loRem').value || 0, total: tot, caution_montant: +$('loCau').value || 0, caution_statut: +$('loCau').value ? $('loCauS').value : 'aucune', paye: +$('loPaye').value || 0, mode_paiement: $('loMode').value, notes: $('loNotes').value.trim(), statut: $('loSortie').value === '1' ? 'en_cours' : 'reservee' };
    const r = await sb().from('locations').insert(v).select().single();
    if (r.error) { $('loErr').textContent = 'Location refusée : ' + r.error.message; $('loSave').disabled = false; return; }
    const rl = await sb().from('location_lignes').insert(ms.map(x => ({ location_id: r.data.id, materiel_id: x.m.id, tarif_jour: x.t })));
    if (rl.error) {
      await sb().from('locations').update({ statut: 'annulee', notes: 'Annulée automatiquement : ' + rl.error.message }).eq('id', r.data.id);
      $('loErr').textContent = 'Matériel refusé : ' + rl.error.message + ' La location a été annulée.'; $('loSave').disabled = false; G().reload(); return;
    }
    cur = r.data.id; G().toast('Location ' + r.data.numero + ' enregistrée.'); G().reload();
  });
  $('loPanel').classList.remove('hide'); $('loPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('loCli').focus();
}

// ---------- fiche d'une location ----------
function ouvrir(id, quiet) {
  const x = G().locations.find(l => l.id === id); if (!x) { cur = null; return; }
  cur = id;
  const c = client(x), ls = lignes(id), parJour = ls.reduce((s, l) => s + +l.tarif_jour, 0), reste = totalDu(x) - x.paye;
  $('loTitle').innerHTML = esc(x.numero) + ' ' + pill(x);
  let h = '<dl class="kv"><dt>Client</dt><dd>' + esc(c.nom) + ' <span class="muted">' + esc(c.numero) + ' · ' + esc(c.telephone) + '</span></dd><dt>Pièce d’identité</dt><dd>' + (esc(x.piece_identite) || '—') + '</dd><dt>Période</dt><dd>Sortie le ' + dfr(x.date_sortie) + ', retour prévu le ' + dfr(x.retour_prevu) + (x.retour_reel ? ', rendu le ' + dfr(x.retour_reel) : '') + ' (' + x.jours + ' j)</dd>'
    + '<dt>Matériel</dt><dd>' + ls.map(l => esc(l.m.code + ' ' + l.m.designation) + ' · ' + fcfa(l.tarif_jour) + ' / j').join('<br>') + '</dd>'
    + '<dt>Montant</dt><dd>' + fcfa(x.total) + (+x.remise ? ' (remise ' + fcfa(x.remise) + ')' : '') + (+x.supplement ? ' + retard ' + fcfa(x.supplement) : '') + ' · encaissé ' + fcfa(x.paye) + (x.mode_paiement ? ' (' + MODES[x.mode_paiement] + ')' : '') + (reste > 0 && x.statut !== 'annulee' ? ' · <strong style="color:#b3261e">reste ' + fcfa(reste) + '</strong>' : '') + '</dd>'
    + '<dt>Caution</dt><dd>' + (+x.caution_montant ? fcfa(x.caution_montant) + ' · ' + CAUT[x.caution_statut] : 'Aucune') + '</dd>' + (x.etat_retour ? '<dt>État au retour</dt><dd>' + esc(x.etat_retour) + '</dd>' : '') + (x.notes ? '<dt>Notes</dt><dd>' + esc(x.notes) + '</dd>' : '') + '</dl>';
  h += '<div class="row" style="margin-top:12px"><button class="btn small sec" type="button" id="loPrint">Imprimer le bon de location</button>' + (x.statut === 'reservee' ? '<button class="btn small" type="button" id="loGo">Remettre le matériel au client</button><button class="btn small sec" type="button" id="loCancel" style="border-color:#b3261e;color:#b3261e">Annuler la réservation</button>' : '') + '</div>';
  if (x.statut === 'en_cours') {
    const rr = today(), ret = Math.max(0, jours(x.retour_prevu, rr));
    h += '<h3 style="margin:18px 0 6px;color:var(--navy);font-size:16px">Retour du matériel</h3><form id="loRet" class="ivf"><div><label class="lbl" for="lrDate">Rendu le</label><input type="date" id="lrDate" value="' + rr + '"></div><div><label class="lbl" for="lrSup">Jours de retard facturés (FCFA)</label><input type="number" id="lrSup" min="0" step="500" value="' + ret * parJour + '"></div><div style="flex:2 1 240px"><label class="lbl" for="lrEtat">État du matériel au retour</label><input type="text" id="lrEtat" placeholder="Complet, bon état / batterie manquante…"></div>'
      + (+x.caution_montant && x.caution_statut === 'encaissee' ? '<div><label class="lbl" for="lrCau">Caution</label><select id="lrCau">' + opts({ rendue: 'Rendue au client', retenue: 'Retenue' }, 'rendue') + '</select></div>' : '')
      + '<div><label class="lbl" for="lrPaye">Total encaissé (FCFA)</label><input type="number" id="lrPaye" min="0" step="500" value="' + (totalDu(x) + ret * parJour) + '"></div><div><label class="lbl" for="lrMode">Mode</label><select id="lrMode">' + opts(MODES, x.mode_paiement || 'especes') + '</select></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer le retour</button></div><p class="muted" style="flex:1 1 100%;margin:0;font-size:13px">' + (ret ? ret + ' jour(s) de retard au tarif de ' + fcfa(parJour) + ' par jour.' : 'Rendu dans les temps.') + '</p></form>';
  }
  if (x.statut !== 'annulee' && x.statut !== 'en_cours' && reste > 0) h += '<form id="loPay" class="ivf"><div><label class="lbl" for="lpPaye">Total encaissé (FCFA)</label><input type="number" id="lpPaye" min="0" step="500" value="' + x.paye + '"></div><div><label class="lbl" for="lpMode">Mode</label><select id="lpMode">' + opts(MODES, x.mode_paiement || 'especes') + '</select></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer le paiement</button></div></form>';
  $('loBody').innerHTML = h;
  const maj = async (o, msg) => { const r = await sb().from('locations').update(o).eq('id', x.id); G().toast(r.error ? 'Refusé : ' + r.error.message : msg); if (!r.error) G().reload(); };
  const on = (id, ev, f) => { const el = $(id); if (el) el.addEventListener(ev, f); };
  on('loPrint', 'click', () => bon(x));
  on('loGo', 'click', () => maj({ statut: 'en_cours' }, 'Matériel remis au client.'));
  on('loCancel', 'click', () => maj({ statut: 'annulee' }, 'Réservation annulée.'));
  on('loRet', 'submit', e => { e.preventDefault(); const o = { statut: 'rendue', retour_reel: $('lrDate').value || today(), supplement: +$('lrSup').value || 0, etat_retour: $('lrEtat').value.trim(), paye: +$('lrPaye').value || 0, mode_paiement: $('lrMode').value }; if ($('lrCau')) o.caution_statut = $('lrCau').value; maj(o, 'Retour enregistré.'); });
  on('lrSup', 'input', () => { $('lrPaye').value = totalDu(x) + (+$('lrSup').value || 0); });
  on('loPay', 'submit', e => { e.preventDefault(); maj({ paye: +$('lpPaye').value || 0, mode_paiement: $('lpMode').value }, 'Paiement enregistré.'); });
  $('loPanel').classList.remove('hide');
  if (!quiet) $('loPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function bon(x) {
  const c = client(x), ls = lignes(x.id), reste = totalDu(x) - x.paye;
  imprimer('Bon de location ' + x.numero,
    '<h2 style="font-size:18px;margin-top:0">Bon de location ' + esc(x.numero) + '</h2>'
    + '<table><tr><td style="width:50%"><strong>Locataire</strong><br>' + esc(c.nom) + (c.numero ? ' (' + esc(c.numero) + ')' : '') + '<br>Tél. ' + esc(c.telephone || '—') + '<br>Pièce d’identité : ' + esc(x.piece_identite || '—') + '</td><td><strong>Période</strong><br>Sortie : ' + dfr(x.date_sortie) + '<br>Retour prévu : ' + dfr(x.retour_prevu) + (x.retour_reel ? '<br>Rendu le : ' + dfr(x.retour_reel) : '') + '<br>Durée facturée : ' + x.jours + ' jour(s)</td></tr></table>'
    + '<h2>Matériel</h2><table><thead><tr><th>Code</th><th>Désignation</th><th>N° de série</th><th class="r">Tarif / jour</th><th class="r">Montant</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.m.code) + '</td><td>' + esc(l.m.designation) + '</td><td>' + esc(l.m.numero_serie || '') + '</td><td class="r">' + fcfa(l.tarif_jour) + '</td><td class="r">' + fcfa(l.tarif_jour * x.jours) + '</td></tr>').join('')
    + (+x.remise ? '<tr><td colspan="4">Remise</td><td class="r">− ' + fcfa(x.remise) + '</td></tr>' : '') + (+x.supplement ? '<tr><td colspan="4">Jours de retard</td><td class="r">' + fcfa(x.supplement) + '</td></tr>' : '')
    + '<tr class="tot"><td colspan="4">Total</td><td class="r">' + fcfa(totalDu(x)) + '</td></tr><tr><td colspan="4">Encaissé' + (x.mode_paiement ? ' (' + MODES[x.mode_paiement] + ')' : '') + '</td><td class="r">' + fcfa(x.paye) + '</td></tr>' + (reste > 0 ? '<tr><td colspan="4"><strong>Reste à payer</strong></td><td class="r"><strong>' + fcfa(reste) + '</strong></td></tr>' : '') + '</tbody></table>'
    + '<p>Caution : ' + (+x.caution_montant ? fcfa(x.caution_montant) + ' (' + CAUT[x.caution_statut].toLowerCase() + ')' : 'aucune') + (x.notes ? '<br>Remarques : ' + esc(x.notes) : '') + (x.etat_retour ? '<br>État au retour : ' + esc(x.etat_retour) : '') + '</p>'
    + '<h2>Conditions de location</h2><div class="cond">' + esc(conditions) + '</div>'
    + '<div class="sig"><div>Pour GéoPrisme Ingénierie<br><span class="muted">Date et signature</span></div><div>Le locataire, « lu et approuvé »<br><span class="muted">Date et signature</span></div></div>'
    + (x.statut === 'rendue' ? '<div class="sig"><div>Retour constaté par GéoPrisme<br><span class="muted">Date et signature</span></div><div>Le locataire<br><span class="muted">Date et signature</span></div></div>' : ''));
}

$('loNew').addEventListener('click', nouvelle);
$('loClose').addEventListener('click', () => { cur = null; $('loPanel').classList.add('hide'); });
$('loQ').addEventListener('input', rendre);
$('loF').addEventListener('change', rendre);
addEventListener('gp-data', async () => {
  rendre();
  if (!conditions && sb()) { const r = await sb().from('parametres').select('valeur').eq('cle', 'conditions_location'); conditions = r.data && r.data[0] ? r.data[0].valeur : ''; $('loCond').value = conditions; }
});
$('loCondForm').addEventListener('submit', async e => {
  e.preventDefault(); const v = $('loCond').value.trim();
  const r = await sb().from('parametres').upsert({ cle: 'conditions_location', valeur: v });
  if (!r.error) conditions = v; G().toast(r.error ? 'Refusé : ' + r.error.message : 'Conditions enregistrées.');
});
if (window.gpG) rendre();
