/* GéoPrisme · Impressions de plans : commandes, tarifs, ticket */
import { $, esc, dfr, today, fcfa, MODES, opts, champClient, brancherClient, clientOuCreer, imprimer } from './comptoir.js?v=4';

const STAT = { a_faire: ['À imprimer', 'warn'], imprime: ['Imprimée, à remettre', 'info'], livre: ['Remise au client', 'ok'], annule: ['Annulée', 'na'] };
const FORMATS = ['A0', 'A1', 'A2', 'A3', 'A4'], COUL = { nb: 'Noir et blanc', couleur: 'Couleur' }, SUP = { papier: 'Papier', calque: 'Calque' };
const sb = () => window.gpSB, G = () => window.gpG;
let cmds = [], lignes = [], tarifs = [], cur = null;

async function charger() {
  if (!G() || !document.body.classList.contains('comptoir') || !sb()) return;
  const [a, b, t] = await Promise.all([sb().from('impressions').select('*').order('id', { ascending: false }).limit(1000), sb().from('impression_lignes').select('*'), sb().from('tarifs_impression').select('*')]);
  if (a.error) { $('imList').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 6 » dans Supabase.</p>'; return; }
  cmds = a.data || []; lignes = b.data || []; tarifs = t.data || [];
  rendre(); grille();
}
const prix = (f, c, s) => { const t = tarifs.find(x => x.format === f && x.couleur === c && x.support === s); return t && t.prix != null ? +t.prix : null; };
const lg = id => lignes.filter(l => l.impression_id === id);
const nomCli = x => { const c = x.client_id && G().clients.find(c => c.id === x.client_id); return c ? c.nom : x.client_nom || 'Client de passage'; };

function rendre() {
  const t = today(), mois = t.slice(0, 7), ok = cmds.filter(x => x.statut !== 'annule');
  $('imKpi').innerHTML = [[cmds.filter(x => x.statut === 'a_faire').length, 'À imprimer'], [cmds.filter(x => x.statut === 'imprime').length, 'À remettre'], [fcfa(ok.filter(x => x.cree_le.slice(0, 10) === t).reduce((s, x) => s + +x.total, 0)), 'Commandes du jour'], [fcfa(ok.filter(x => x.cree_le.slice(0, 7) === mois).reduce((s, x) => s + +x.total, 0)), 'Commandes du mois'], [fcfa(ok.reduce((s, x) => s + Math.max(0, x.total - x.paye), 0)), 'Reste à encaisser']].map(k => '<div class="kpi"><strong style="font-size:20px">' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  const q = $('imQ').value.trim().toLowerCase(), f = $('imF').value;
  const rows = cmds.filter(x => (f === 'actives' ? x.statut === 'a_faire' || x.statut === 'imprime' : f === 'impaye' ? x.statut !== 'annule' && +x.paye < +x.total : !f || x.statut === f) && (!q || [x.numero, nomCli(x), x.client_tel, x.notes].join(' ').toLowerCase().includes(q)));
  $('imList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Date</th><th>Client</th><th>Tirages</th><th>Montant</th><th>Statut</th></tr></thead><tbody>' + rows.slice(0, 300).map(x => {
    const ls = lg(x.id);
    return '<tr class="imRow" data-i="' + x.id + '" tabindex="0"><td><strong>' + esc(x.numero) + '</strong></td><td>' + dfr(x.cree_le) + '</td><td>' + esc(nomCli(x)) + '<br><span class="muted">' + esc(x.client_tel) + '</span></td><td>' + ls.map(l => l.quantite + ' × ' + esc(l.format) + ' ' + (l.couleur === 'nb' ? 'N&B' : 'couleur') + (l.support === 'calque' ? ' calque' : '')).join('<br>') + '</td><td>' + fcfa(x.total) + (+x.paye < +x.total && x.statut !== 'annule' ? '<br><span class="pill ko">Reste ' + fcfa(x.total - x.paye) + '</span>' : '') + '</td><td><span class="pill ' + STAT[x.statut][1] + '">' + STAT[x.statut][0] + '</span></td></tr>';
  }).join('') + '</tbody></table>' : '<p class="muted">' + (cmds.length ? 'Aucune commande ne correspond.' : 'Aucune commande pour l’instant.') + '</p>';
  $('imList').querySelectorAll('.imRow').forEach(tr => { const go = () => ouvrir(+tr.dataset.i); tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  if (cur) ouvrir(cur, true);
}

// ---------- tarifs (admin) ----------
function grille() {
  if (!G().isAdmin()) return;
  $('imTarifGrid').innerHTML = '<table class="lgn"><thead><tr><th>Format</th>' + Object.keys(SUP).map(s => Object.keys(COUL).map(c => '<th>' + SUP[s] + ' · ' + COUL[c] + '</th>').join('')).join('') + '</tr></thead><tbody>' + FORMATS.map(f => '<tr><td><strong>' + f + '</strong></td>' + Object.keys(SUP).map(s => Object.keys(COUL).map(c => { const p = prix(f, c, s); return '<td><input type="number" min="0" step="50" data-t="' + f + '|' + c + '|' + s + '" value="' + (p == null ? '' : p) + '" aria-label="' + f + ' ' + SUP[s] + ' ' + COUL[c] + '" style="max-width:120px"></td>'; }).join('')).join('') + '</tr>').join('') + '</tbody></table>' + (tarifs.every(t => t.prix == null) ? '<p class="msg" style="margin-top:8px">Aucun tarif saisi : indiquez vos prix par feuille, ils se rempliront automatiquement dans les commandes.</p>' : '');
}
$('imTarifs').addEventListener('submit', async e => {
  e.preventDefault();
  const rows = [...$('imTarifGrid').querySelectorAll('[data-t]')].map(i => { const [format, couleur, support] = i.dataset.t.split('|'); return { format, couleur, support, prix: i.value === '' ? null : +i.value }; });
  const r = await sb().from('tarifs_impression').upsert(rows);
  G().toast(r.error ? 'Refusé : ' + r.error.message : 'Tarifs enregistrés.'); if (!r.error) charger();
});

// ---------- nouvelle commande ----------
function ligneHtml(i) {
  return '<tr data-l="' + i + '"><td><input type="text" class="lD" placeholder="Plan de bornage lot 12…"></td><td><select class="lF">' + FORMATS.map(f => '<option' + (f === 'A1' ? ' selected' : '') + '>' + f + '</option>').join('') + '</select></td><td><select class="lC">' + opts(COUL, 'nb') + '</select></td><td><select class="lS">' + opts(SUP, 'papier') + '</select></td><td><input type="number" class="lQ" min="1" value="1" style="max-width:80px"></td><td><input type="number" class="lP" min="0" step="50" style="max-width:110px"></td><td class="lT" style="white-space:nowrap"></td><td><button type="button" class="btn small sec lX" aria-label="Retirer la ligne">✕</button></td></tr>';
}
function nouvelle() {
  cur = null; let n = 0;
  $('imTitle').textContent = 'Nouvelle commande';
  $('imBody').innerHTML = '<form id="imForm"><div class="params">' + champClient('im') + '</div>'
    + '<p class="muted" style="font-size:13px;margin:4px 0 10px">Client de passage : saisissez simplement son nom ; il n’est pas ajouté au fichier clients.</p>'
    + '<div class="tw"><table class="lgn"><thead><tr><th>Désignation</th><th>Format</th><th>Couleur</th><th>Support</th><th>Quantité</th><th>Prix unitaire</th><th>Total</th><th></th></tr></thead><tbody id="imL"></tbody></table></div>'
    + '<button type="button" class="btn small sec" id="imAdd" style="margin-top:8px">+ Ajouter une ligne</button>'
    + '<div class="params" style="margin-top:12px"><div><label class="lbl" for="imPaye">Montant encaissé (FCFA)</label><input type="number" id="imPaye" min="0" step="50"></div><div><label class="lbl" for="imMode">Mode de paiement</label><select id="imMode">' + opts(MODES, 'especes') + '</select></div><div><label class="lbl" for="imSt">Statut</label><select id="imSt">' + opts({ a_faire: 'À imprimer', imprime: 'Déjà imprimée', livre: 'Remise au client' }, 'a_faire') + '</select></div><div><label class="lbl" for="imNotes">Notes</label><input type="text" id="imNotes" placeholder="Fichier reçu par WhatsApp…"></div></div>'
    + '<p class="tot" id="imTot" style="margin:14px 0 0"></p><p id="imErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p><div class="row"><button class="btn" type="submit" id="imSave">Enregistrer</button><label class="task" style="border:0"><input type="checkbox" id="imTicket" checked> <span>Imprimer le ticket</span></label></div></form>';
  brancherClient('im');
  let payeTouche = false;
  const calc = () => {
    let tot = 0;
    $('imL').querySelectorAll('tr').forEach(tr => { const q = +tr.querySelector('.lQ').value || 0, p = +tr.querySelector('.lP').value || 0; tr.querySelector('.lT').textContent = fcfa(q * p); tot += q * p; });
    $('imTot').textContent = 'Total ' + fcfa(tot); if (!payeTouche) $('imPaye').value = tot; return tot;
  };
  const auto = tr => { const p = prix(tr.querySelector('.lF').value, tr.querySelector('.lC').value, tr.querySelector('.lS').value); tr.querySelector('.lP').value = p == null ? '' : p; calc(); };
  const ajouter = () => {
    $('imL').insertAdjacentHTML('beforeend', ligneHtml(n++)); const tr = $('imL').lastElementChild;
    ['.lF', '.lC', '.lS'].forEach(s => tr.querySelector(s).addEventListener('change', () => auto(tr)));
    ['.lQ', '.lP'].forEach(s => tr.querySelector(s).addEventListener('input', calc));
    tr.querySelector('.lX').addEventListener('click', () => { tr.remove(); calc(); });
    auto(tr);
  };
  $('imAdd').addEventListener('click', ajouter); ajouter();
  $('imPaye').addEventListener('input', () => { payeTouche = true; });
  $('imForm').addEventListener('submit', async e => {
    e.preventDefault(); $('imErr').textContent = '';
    const ls = [...$('imL').querySelectorAll('tr')].map(tr => ({ designation: tr.querySelector('.lD').value.trim(), format: tr.querySelector('.lF').value, couleur: tr.querySelector('.lC').value, support: tr.querySelector('.lS').value, quantite: +tr.querySelector('.lQ').value || 0, prix_unitaire: tr.querySelector('.lP').value === '' ? null : +tr.querySelector('.lP').value }));
    if (!ls.length || ls.some(l => l.quantite < 1)) { $('imErr').textContent = 'Ajoutez au moins une ligne avec une quantité.'; return; }
    if (ls.some(l => l.prix_unitaire == null)) { $('imErr').textContent = 'Indiquez le prix de chaque ligne (ou saisissez les tarifs).'; return; }
    $('imSave').disabled = true;
    const rc = await clientOuCreer('im', false);
    if (rc.erreur) { $('imErr').textContent = rc.erreur; $('imSave').disabled = false; return; }
    const tot = calc(), v = { client_id: rc.client ? rc.client.id : null, client_nom: rc.client ? rc.client.nom : rc.nom, client_tel: rc.client ? (rc.client.telephone || $('imTel').value.trim()) : rc.tel, total: tot, paye: +$('imPaye').value || 0, mode_paiement: +$('imPaye').value ? $('imMode').value : '', statut: $('imSt').value, notes: $('imNotes').value.trim() };
    const r = await sb().from('impressions').insert(v).select().single();
    if (r.error) { $('imErr').textContent = 'Commande refusée : ' + r.error.message; $('imSave').disabled = false; return; }
    const rl = await sb().from('impression_lignes').insert(ls.map(l => Object.assign({ impression_id: r.data.id }, l))).select();
    if (rl.error) { $('imErr').textContent = 'Lignes refusées : ' + rl.error.message; $('imSave').disabled = false; return; }
    G().toast('Commande ' + r.data.numero + ' enregistrée.');
    if ($('imTicket').checked) ticket(r.data, rl.data);
    cur = r.data.id; charger();
  });
  $('imPanel').classList.remove('hide'); $('imPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('imCli').focus();
}

// ---------- fiche d'une commande ----------
function ouvrir(id, quiet) {
  const x = cmds.find(c => c.id === id); if (!x) { cur = null; return; }
  cur = id; const ls = lg(id), reste = x.total - x.paye;
  $('imTitle').innerHTML = esc(x.numero) + ' <span class="pill ' + STAT[x.statut][1] + '">' + STAT[x.statut][0] + '</span>';
  let h = '<p><strong>' + esc(nomCli(x)) + '</strong> ' + esc(x.client_tel) + ' · le ' + dfr(x.cree_le) + ' par ' + esc(G().techName(x.cree_par)) + (x.notes ? '<br><span class="muted">' + esc(x.notes) + '</span>' : '') + '</p>'
    + '<table class="stack"><thead><tr><th>Désignation</th><th>Tirage</th><th>Quantité</th><th>Prix unitaire</th><th>Total</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.designation || '—') + '</td><td>' + esc(l.format) + ' · ' + COUL[l.couleur] + ' · ' + SUP[l.support] + '</td><td>' + l.quantite + '</td><td>' + fcfa(l.prix_unitaire) + '</td><td>' + fcfa(l.quantite * l.prix_unitaire) + '</td></tr>').join('') + '</tbody></table>'
    + '<p class="tot" style="margin:10px 0">Total ' + fcfa(x.total) + ' · encaissé ' + fcfa(x.paye) + (x.mode_paiement ? ' (' + MODES[x.mode_paiement] + ')' : '') + (reste > 0 && x.statut !== 'annule' ? ' · <span style="color:#b3261e">reste ' + fcfa(reste) + '</span>' : '') + '</p>'
    + '<div class="row"><button class="btn small sec" type="button" id="imPrint">Imprimer le ticket</button>' + (x.statut === 'a_faire' ? '<button class="btn small" type="button" id="imDone">Marquer imprimée</button>' : '') + (x.statut === 'a_faire' || x.statut === 'imprime' ? '<button class="btn small" type="button" id="imGive">Remise au client</button><button class="btn small sec" type="button" id="imCancel" style="border-color:#b3261e;color:#b3261e">Annuler</button>' : '') + '</div>';
  if (reste > 0 && x.statut !== 'annule') h += '<form id="imPay" class="ivf"><div><label class="lbl" for="ipPaye">Total encaissé (FCFA)</label><input type="number" id="ipPaye" min="0" step="50" value="' + x.total + '"></div><div><label class="lbl" for="ipMode">Mode</label><select id="ipMode">' + opts(MODES, x.mode_paiement || 'especes') + '</select></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer le paiement</button></div></form>';
  $('imBody').innerHTML = h;
  const maj = async (o, msg) => { const r = await sb().from('impressions').update(o).eq('id', x.id); G().toast(r.error ? 'Refusé : ' + r.error.message : msg); if (!r.error) charger(); };
  const on = (id, ev, f) => { const el = $(id); if (el) el.addEventListener(ev, f); };
  on('imPrint', 'click', () => ticket(x, ls));
  on('imDone', 'click', () => maj({ statut: 'imprime' }, 'Commande imprimée.'));
  on('imGive', 'click', () => maj({ statut: 'livre' }, 'Commande remise au client.'));
  on('imCancel', 'click', () => maj({ statut: 'annule' }, 'Commande annulée.'));
  on('imPay', 'submit', e => { e.preventDefault(); maj({ paye: +$('ipPaye').value || 0, mode_paiement: $('ipMode').value }, 'Paiement enregistré.'); });
  $('imPanel').classList.remove('hide');
  if (!quiet) $('imPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function ticket(x, ls) {
  const reste = x.total - x.paye;
  imprimer('Ticket ' + x.numero, '<p><strong>Ticket ' + esc(x.numero) + '</strong><br>' + new Date(x.cree_le).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) + '<br>Client : ' + esc(nomCli(x)) + (x.client_tel ? ' · ' + esc(x.client_tel) : '') + '</p>'
    + '<table><thead><tr><th>Tirage</th><th class="r">Qté</th><th class="r">Montant</th></tr></thead><tbody>' + ls.map(l => '<tr><td>' + esc(l.format) + ' ' + (l.couleur === 'nb' ? 'N&B' : 'couleur') + (l.support === 'calque' ? ' calque' : '') + (l.designation ? '<br><span class="muted">' + esc(l.designation) + '</span>' : '') + '<br><span class="muted">' + fcfa(l.prix_unitaire) + ' l’unité</span></td><td class="r">' + l.quantite + '</td><td class="r">' + fcfa(l.quantite * l.prix_unitaire) + '</td></tr>').join('')
    + '<tr class="tot"><td colspan="2">Total</td><td class="r">' + fcfa(x.total) + '</td></tr><tr><td colspan="2">Payé' + (x.mode_paiement ? ' (' + MODES[x.mode_paiement] + ')' : '') + '</td><td class="r">' + fcfa(x.paye) + '</td></tr>' + (reste > 0 ? '<tr><td colspan="2"><strong>Reste à payer</strong></td><td class="r"><strong>' + fcfa(reste) + '</strong></td></tr>' : '') + '</tbody></table><p style="text-align:center;margin-top:12px">Merci de votre confiance.</p>', true);
}

$('imNew').addEventListener('click', nouvelle);
$('imClose').addEventListener('click', () => { cur = null; $('imPanel').classList.add('hide'); });
$('imQ').addEventListener('input', rendre);
$('imF').addEventListener('change', rendre);
addEventListener('gp-data', charger);
if (window.gpG) charger();
