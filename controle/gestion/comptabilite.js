/* GéoPrisme · Comptabilité : journaux, grand livre, balance, comptes clients, TVA, écritures manuelles, export */
import { $, esc, dfr, today } from './comptoir.js?v=4';

const sb = () => window.gpSB, G = () => window.gpG;
const JOURNAUX = { VT: 'Ventes (factures et avoirs)', VC: 'Ventes au comptoir', AC: 'Achats', CA: 'Caisse', BQ: 'Banque', MM: 'Mobile Money', OD: 'Opérations diverses' };
const MAP = [['cpt_clients', 'Clients'], ['cpt_tva_collectee', 'TVA collectée'], ['cpt_ventes', 'Ventes de prestations (factures)'], ['cpt_ventes_location', 'Locations de matériel'], ['cpt_ventes_impression', 'Impressions de plans'], ['cpt_caisse', 'Caisse (espèces)'], ['cpt_banque', 'Banque (virement, chèque)'], ['cpt_mobile_money', 'Mobile Money'], ['cpt_fournisseurs', 'Fournisseurs'], ['cpt_tva_deductible', 'TVA récupérable sur achats'], ['cpt_tva_deductible_immo', 'TVA récupérable sur immobilisations']];
let EC = [], LI = [], CP = [], P = {}, vue = 'journal', pret = false;
const n0 = v => Math.round(+v || 0).toLocaleString('fr-FR');
const ym = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

function periode() {
  const v = $('cpDate').value || ym(new Date()), [y, m] = v.split('-').map(Number), t = $('cpPer').value;
  if (t === 'annee') return [y + '-01-01', y + '-12-31', 'Année ' + y];
  const fin = new Date(y, m - 1 + (t === 'trim' ? 3 : 1), 0);
  return [v + '-01', fin.getFullYear() + '-' + String(fin.getMonth() + 1).padStart(2, '0') + '-' + String(fin.getDate()).padStart(2, '0'), t === 'trim' ? 'Trimestre à partir de ' + v : v];
}
const ecr = id => EC.find(e => e.id === id);
const libCompte = n => (CP.find(c => c.numero === n) || {}).libelle || '';
const dans = (l, a, b) => { const e = ecr(l.ecriture_id); return e && e.date_ecriture >= a && e.date_ecriture <= b; };

async function charger() {
  if (!G() || !document.body.classList.contains('factu') || !sb()) return;
  const page = async t => { let out = [], from = 0; for (;;) { const r = await sb().from(t).select('*').order('id').range(from, from + 999); if (r.error) return null; out = out.concat(r.data || []); if (!r.data || r.data.length < 1000) return out; from += 1000; } };
  const [e, l, c, p] = await Promise.all([page('ecritures'), page('ecriture_lignes'), sb().from('comptes').select('*').order('numero'), sb().from('parametres').select('*')]);
  if (!e) { $('cpBody').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 9 » dans Supabase.</p>'; return; }
  EC = e; LI = l || []; CP = c.data || []; P = Object.fromEntries((p.data || []).map(x => [x.cle, x.valeur])); pret = true;
  rendre();
}

function kpi(a, b) {
  const L = LI.filter(l => dans(l, a, b)), solde = (pref, sens) => L.filter(l => pref.some(p => l.compte.startsWith(p))).reduce((s, l) => s + (sens * (l.credit - l.debit)), 0);
  const ventes = [P.cpt_ventes || '706', P.cpt_ventes_location || '7083', P.cpt_ventes_impression || '7071'];
  const treso = [P.cpt_caisse || '571', P.cpt_banque || '521', P.cpt_mobile_money || '5215'];
  const enc = L.filter(l => treso.includes(l.compte)).reduce((s, l) => s + (+l.debit), 0);
  const cl = LI.filter(l => l.compte === (P.cpt_clients || '411') && ecr(l.ecriture_id).date_ecriture <= b).reduce((s, l) => s + (l.debit - l.credit), 0);
  $('cpKpi').innerHTML = [[n0(solde(ventes, 1)), 'Chiffre d’affaires HT'], [n0(solde([P.cpt_tva_collectee || '4431'], 1)), 'TVA collectée'], [n0(enc), 'Encaissements'], [n0(cl), 'Créances clients (fin de période)'], [EC.filter(e => e.date_ecriture >= a && e.date_ecriture <= b).length, 'Écritures']].map(k => '<div class="kpi"><strong style="font-size:19px">' + k[0] + '</strong><span>' + k[1] + (k[1] !== 'Écritures' ? ' (FCFA)' : '') + '</span></div>').join('');
}

function setVue(v) { vue = v; document.querySelectorAll('#cpTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v ? 'true' : 'false')); rendre(); }
function rendre() {
  if (!pret) return;
  const [a, b, lib] = periode(); kpi(a, b);
  const f = $('cpFilt'); let h = '';
  if (vue === 'journal') {
    f.innerHTML = '<div><label class="lbl" for="cpJ">Journal</label><select id="cpJ" style="width:auto"><option value="">Tous les journaux</option>' + Object.entries(JOURNAUX).map(([k, v]) => '<option value="' + k + '">' + k + ' · ' + v + '</option>').join('') + '</select></div>' + exportBtn();
    $('cpJ').value = f.dataset.j || ''; $('cpJ').addEventListener('change', e => { f.dataset.j = e.target.value; rendre(); });
    const es = EC.filter(e => e.date_ecriture >= a && e.date_ecriture <= b && (!f.dataset.j || e.journal === f.dataset.j)).sort((x, y) => x.date_ecriture.localeCompare(y.date_ecriture) || x.id - y.id);
    let td = 0, tc = 0;
    h = es.length ? '<table class="stack cpe"><thead><tr><th>Date</th><th>N°</th><th>Compte</th><th>Libellé</th><th class="num">Débit</th><th class="num">Crédit</th></tr></thead><tbody>' + es.map(e => '<tr class="h"><td>' + dfr(e.date_ecriture) + '</td><td><strong>' + esc(e.numero) + '</strong></td><td colspan="4"><strong>' + esc(e.libelle) + '</strong>' + (e.piece ? ' <span class="muted">· pièce ' + esc(e.piece) + '</span>' : '') + '</td></tr>' + LI.filter(l => l.ecriture_id === e.id).map(l => { td += +l.debit; tc += +l.credit; return '<tr><td></td><td></td><td>' + esc(l.compte) + '</td><td><span class="muted">' + esc(libCompte(l.compte)) + (l.tiers ? ' · ' + esc(l.tiers) : '') + '</span></td><td class="num">' + (+l.debit ? n0(l.debit) : '') + '</td><td class="num">' + (+l.credit ? n0(l.credit) : '') + '</td></tr>'; }).join('')).join('') + '<tr class="h"><td colspan="4"><strong>Total ' + esc(lib) + '</strong></td><td class="num"><strong>' + n0(td) + '</strong></td><td class="num"><strong>' + n0(tc) + '</strong></td></tr></tbody></table>' : '<p class="muted">Aucune écriture sur la période.</p>';
  } else if (vue === 'gl') {
    const comptes = [...new Set(LI.map(l => l.compte))].sort();
    f.innerHTML = '<div><label class="lbl" for="cpC">Compte</label><select id="cpC" style="width:auto">' + comptes.map(c => '<option value="' + c + '">' + c + ' · ' + esc(libCompte(c)) + '</option>').join('') + '</select></div>' + exportBtn();
    if (f.dataset.c && comptes.includes(f.dataset.c)) $('cpC').value = f.dataset.c; $('cpC').addEventListener('change', e => { f.dataset.c = e.target.value; rendre(); });
    const c = $('cpC').value; if (!c) { $('cpBody').innerHTML = '<p class="muted">Aucune écriture.</p>'; brancherExport(); return; }
    const avant = LI.filter(l => l.compte === c && ecr(l.ecriture_id).date_ecriture < a), an = avant.reduce((s, l) => s + (l.debit - l.credit), 0);
    const ls = LI.filter(l => l.compte === c && dans(l, a, b)).sort((x, y) => ecr(x.ecriture_id).date_ecriture.localeCompare(ecr(y.ecriture_id).date_ecriture) || x.id - y.id);
    let s = an, td = 0, tc = 0;
    h = '<table class="stack"><thead><tr><th>Date</th><th>Écriture</th><th>Libellé</th><th class="num">Débit</th><th class="num">Crédit</th><th class="num">Solde</th></tr></thead><tbody><tr><td colspan="5"><em>Report à nouveau au ' + dfr(a) + '</em></td><td class="num">' + sd(an) + '</td></tr>' + ls.map(l => { const e = ecr(l.ecriture_id); s += l.debit - l.credit; td += +l.debit; tc += +l.credit; return '<tr><td>' + dfr(e.date_ecriture) + '</td><td>' + esc(e.numero) + '</td><td>' + esc(l.libelle || e.libelle) + (l.tiers ? '<br><span class="muted">' + esc(l.tiers) + '</span>' : '') + '</td><td class="num">' + (+l.debit ? n0(l.debit) : '') + '</td><td class="num">' + (+l.credit ? n0(l.credit) : '') + '</td><td class="num">' + sd(s) + '</td></tr>'; }).join('') + '<tr class="h"><td colspan="3"><strong>Total de la période</strong></td><td class="num"><strong>' + n0(td) + '</strong></td><td class="num"><strong>' + n0(tc) + '</strong></td><td class="num"><strong>' + sd(s) + '</strong></td></tr></tbody></table>';
  } else if (vue === 'balance') {
    f.innerHTML = exportBtn('balance');
    const rows = balance(a, b);
    const T = k => rows.reduce((s, r) => s + r[k], 0);
    h = '<table class="stack"><thead><tr><th>Compte</th><th>Libellé</th><th class="num">Report débiteur</th><th class="num">Report créditeur</th><th class="num">Débit période</th><th class="num">Crédit période</th><th class="num">Solde débiteur</th><th class="num">Solde créditeur</th></tr></thead><tbody>' + rows.map(r => '<tr><td><strong>' + esc(r.c) + '</strong></td><td>' + esc(libCompte(r.c)) + '</td>' + ['ad', 'ac', 'd', 'cr', 'sd', 'sc'].map(k => '<td class="num">' + (r[k] ? n0(r[k]) : '') + '</td>').join('') + '</tr>').join('') + '<tr class="h"><td colspan="2"><strong>Totaux</strong></td>' + ['ad', 'ac', 'd', 'cr', 'sd', 'sc'].map(k => '<td class="num"><strong>' + n0(T(k)) + '</strong></td>').join('') + '</tr></tbody></table>' + (T('d') === T('cr') && T('sd') === T('sc') ? '<p class="muted">Balance équilibrée.</p>' : '<p class="msg">Attention : balance déséquilibrée.</p>');
  } else if (vue === 'tiers') {
    f.innerHTML = '';
    const c = P.cpt_clients || '411', m = {};
    LI.filter(l => l.compte === c && ecr(l.ecriture_id).date_ecriture <= b).forEach(l => { const k = l.tiers || '(sans tiers)'; m[k] = m[k] || { d: 0, c: 0 }; m[k].d += +l.debit; m[k].c += +l.credit; });
    const rows = Object.entries(m).map(([t, v]) => [t, v.d, v.c, v.d - v.c]).sort((x, y) => y[3] - x[3]);
    h = rows.length ? '<table class="stack"><thead><tr><th>Client</th><th class="num">Facturé</th><th class="num">Réglé</th><th class="num">Reste dû au ' + dfr(b) + '</th></tr></thead><tbody>' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td class="num">' + n0(r[1]) + '</td><td class="num">' + n0(r[2]) + '</td><td class="num"><strong' + (r[3] > 0 ? ' style="color:#b3261e"' : '') + '>' + n0(r[3]) + '</strong></td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucun compte client mouvementé.</p>';
  } else if (vue === 'tva') {
    f.innerHTML = '';
    const y = b.slice(0, 4), ventes = [P.cpt_ventes || '706', P.cpt_ventes_location || '7083', P.cpt_ventes_impression || '7071'], tva = P.cpt_tva_collectee || '4431', ded = [P.cpt_tva_deductible || '4452', P.cpt_tva_deductible_immo || '4451'];
    const mois = [...Array(12)].map((_, i) => y + '-' + String(i + 1).padStart(2, '0'));
    const v = (m, cs, sens) => LI.filter(l => cs.includes(l.compte) && ecr(l.ecriture_id).date_ecriture.slice(0, 7) === m).reduce((s, l) => s + sens * (l.credit - l.debit), 0);
    let th = 0, tt = 0, td = 0;
    h = '<table class="stack"><thead><tr><th>Mois ' + y + '</th><th class="num">Chiffre d’affaires HT</th><th class="num">TVA collectée</th><th class="num">TVA déductible</th><th class="num">TVA nette</th></tr></thead><tbody>' + mois.map(m => { const a1 = v(m, ventes, 1), t1 = v(m, [tva], 1), d1 = v(m, ded, -1); th += a1; tt += t1; td += d1; return '<tr><td>' + new Date(m + '-15').toLocaleDateString('fr-FR', { month: 'long' }) + '</td><td class="num">' + n0(a1) + '</td><td class="num">' + n0(t1) + '</td><td class="num">' + n0(d1) + '</td><td class="num"><strong>' + (t1 - d1 >= 0 ? n0(t1 - d1) + ' à payer' : n0(d1 - t1) + ' crédit') + '</strong></td></tr>'; }).join('') + '<tr class="h"><td><strong>Total ' + y + '</strong></td><td class="num"><strong>' + n0(th) + '</strong></td><td class="num"><strong>' + n0(tt) + '</strong></td><td class="num"><strong>' + n0(td) + '</strong></td><td class="num"><strong>' + (tt - td >= 0 ? n0(tt - td) + ' à payer' : n0(td - tt) + ' crédit') + '</strong></td></tr></tbody></table><p class="muted" style="font-size:13px">Estimation à partir des écritures (TVA déductible des achats saisis avec une facture conforme). La déclaration et le paiement restent à établir avec votre comptable.</p>';
  } else if (vue === 'od') {
    f.innerHTML = '';
    h = '<form id="odForm"><div class="params"><div><label class="lbl" for="odD">Date</label><input type="date" id="odD" value="' + today() + '"></div><div><label class="lbl" for="odP">Pièce</label><input type="text" id="odP" placeholder="N° de facture fournisseur, de reçu…"></div><div style="grid-column:span 2"><label class="lbl" for="odL">Libellé</label><input type="text" id="odL" placeholder="Achat de bornes, carburant, loyer…"></div></div><datalist id="odCpt">' + CP.map(c => '<option value="' + esc(c.numero) + '">' + esc(c.libelle) + '</option>').join('') + '</datalist>'
      + '<table class="lgn" style="margin-top:10px"><thead><tr><th>Compte</th><th>Libellé de ligne</th><th>Débit</th><th>Crédit</th><th></th></tr></thead><tbody id="odLs"></tbody></table><button type="button" class="btn small sec" id="odAdd" style="margin-top:6px">+ Ligne</button><p id="odTot" style="margin:10px 0"></p><p id="odErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p><button class="btn" type="submit">Enregistrer l’écriture</button><p class="muted" style="font-size:13px">L’écriture est enregistrée dans le journal OD et ne peut plus être modifiée. Elle doit être équilibrée (total débit = total crédit).</p></form>';
  } else {
    f.innerHTML = '';
    h = '<form id="cpParam"><h3 class="fmh">Comptes utilisés par les écritures automatiques</h3><div class="params">' + MAP.map(([k, l]) => '<div><label class="lbl" for="m_' + k + '">' + l + '</label><input type="text" id="m_' + k + '" list="cpList" value="' + esc(P[k] || '') + '"></div>').join('') + '<div><label class="lbl" for="m_tvac">TVA sur les ventes au comptoir</label><select id="m_tvac"><option value="oui">Montants TTC, TVA séparée</option><option value="non">Pas de TVA</option></select></div></div><datalist id="cpList">' + CP.map(c => '<option value="' + esc(c.numero) + '">' + esc(c.libelle) + '</option>').join('') + '</datalist><div class="row" style="margin-top:8px"><button class="btn" type="submit">Enregistrer</button></div><p class="muted" style="font-size:13px">Numéros proposés selon le plan comptable SYSCOHADA : faites-les valider par votre comptable. Un changement ne s’applique qu’aux écritures suivantes.</p></form>'
      + '<h3 class="fmh">Plan comptable</h3><table class="stack"><thead><tr><th>Compte</th><th>Libellé</th></tr></thead><tbody>' + CP.map(c => '<tr><td><strong>' + esc(c.numero) + '</strong></td><td><input type="text" data-cp="' + esc(c.numero) + '" value="' + esc(c.libelle) + '" aria-label="Libellé du compte ' + esc(c.numero) + '"></td></tr>').join('') + '</tbody></table><div class="row" style="margin-top:8px;gap:6px"><input type="text" id="cpNewN" placeholder="N° (ex. 6053)" style="max-width:140px"><input type="text" id="cpNewL" placeholder="Libellé" style="flex:1 1 220px"><button class="btn small sec" type="button" id="cpNewGo">Ajouter le compte</button></div>';
  }
  $('cpBody').innerHTML = h;
  brancherExport();
  if (vue === 'od') brancherOD();
  if (vue === 'param') brancherParam();
}
const sd = s => s ? n0(Math.abs(s)) + (s > 0 ? ' D' : ' C') : '0';
function balance(a, b) {
  const m = {};
  LI.forEach(l => {
    const e = ecr(l.ecriture_id); if (!e || e.date_ecriture > b) return;
    const r = m[l.compte] = m[l.compte] || { c: l.compte, an: 0, d: 0, cr: 0 };
    if (e.date_ecriture < a) r.an += l.debit - l.credit; else { r.d += +l.debit; r.cr += +l.credit; }
  });
  return Object.values(m).sort((x, y) => x.c.localeCompare(y.c)).map(r => {
    const fin = r.an + r.d - r.cr;
    return { c: r.c, ad: Math.max(r.an, 0), ac: Math.max(-r.an, 0), d: r.d, cr: r.cr, sd: Math.max(fin, 0), sc: Math.max(-fin, 0) };
  });
}

// ---------- export pour le comptable ----------
function exportBtn(t) { return '<div style="margin-left:auto"><button class="btn small sec" type="button" id="cpExp" data-t="' + (t || 'ecritures') + '">Exporter (Excel / CSV)</button></div>'; }
function brancherExport() {
  const btn = $('cpExp'); if (!btn) return;
  btn.addEventListener('click', () => {
    const [a, b] = periode(), cell = v => { const s = String(v == null ? '' : v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    let lignes, nom;
    if (btn.dataset.t === 'balance') {
      lignes = [['Compte', 'Libellé', 'Report débiteur', 'Report créditeur', 'Débit', 'Crédit', 'Solde débiteur', 'Solde créditeur']].concat(balance(a, b).map(r => [r.c, libCompte(r.c), r.ad, r.ac, r.d, r.cr, r.sd, r.sc]));
      nom = 'balance_' + a + '_' + b + '.csv';
    } else {
      lignes = [['JournalCode', 'JournalLib', 'EcritureNum', 'EcritureDate', 'CompteNum', 'CompteLib', 'CompAuxNum', 'PieceRef', 'EcritureLib', 'Debit', 'Credit']];
      EC.filter(e => e.date_ecriture >= a && e.date_ecriture <= b).sort((x, y) => x.date_ecriture.localeCompare(y.date_ecriture) || x.id - y.id).forEach(e => LI.filter(l => l.ecriture_id === e.id).forEach(l => lignes.push([e.journal, JOURNAUX[e.journal], e.numero, e.date_ecriture.replace(/-/g, ''), l.compte, libCompte(l.compte), l.tiers, e.piece, l.libelle || e.libelle, String(+l.debit).replace('.', ','), String(+l.credit).replace('.', ',')])));
      nom = 'ecritures_' + a + '_' + b + '.csv';
    }
    const blob = new Blob(['\ufeff' + lignes.map(r => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = nom; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  });
}

// ---------- écriture manuelle ----------
function brancherOD() {
  const ligne = () => { $('odLs').insertAdjacentHTML('beforeend', '<tr><td><input type="text" class="oC" list="odCpt" style="max-width:120px"></td><td><input type="text" class="oL"></td><td><input type="number" class="oD" min="0" step="1" style="max-width:130px"></td><td><input type="number" class="oK" min="0" step="1" style="max-width:130px"></td><td><button type="button" class="btn small sec oX" aria-label="Retirer">✕</button></td></tr>'); const tr = $('odLs').lastElementChild; tr.querySelectorAll('input').forEach(i => i.addEventListener('input', tot)); tr.querySelector('.oX').addEventListener('click', () => { tr.remove(); tot(); }); };
  const lire = () => [...$('odLs').querySelectorAll('tr')].map(tr => ({ compte: tr.querySelector('.oC').value.trim(), libelle: tr.querySelector('.oL').value.trim(), debit: +tr.querySelector('.oD').value || 0, credit: +tr.querySelector('.oK').value || 0 })).filter(l => l.compte && (l.debit || l.credit));
  const tot = () => { const ls = lire(), d = ls.reduce((s, l) => s + l.debit, 0), c = ls.reduce((s, l) => s + l.credit, 0); $('odTot').innerHTML = 'Débit <strong>' + n0(d) + '</strong> · Crédit <strong>' + n0(c) + '</strong> ' + (d === c && d ? '<span class="pill ok">Équilibrée</span>' : '<span class="pill ko">Écart ' + n0(d - c) + '</span>'); };
  ligne(); ligne(); tot();
  $('odAdd').addEventListener('click', ligne);
  $('odForm').addEventListener('submit', async e => {
    e.preventDefault(); const ls = lire(), d = ls.reduce((s, l) => s + l.debit, 0), c = ls.reduce((s, l) => s + l.credit, 0);
    if (!$('odL').value.trim()) { $('odErr').textContent = 'Indiquez le libellé.'; return; }
    if (!d || d !== c) { $('odErr').textContent = 'L’écriture doit être équilibrée.'; return; }
    const r = await sb().rpc('saisir_ecriture', { p_date: $('odD').value || today(), p_piece: $('odP').value.trim(), p_libelle: $('odL').value.trim(), p_lignes: ls });
    if (r.error) { $('odErr').textContent = 'Refusée : ' + r.error.message; return; }
    G().toast('Écriture enregistrée.'); vue = 'journal'; $('cpFilt').dataset.j = 'OD'; await charger(); setVue('journal');
  });
}

// ---------- paramètres (admin) ----------
function brancherParam() {
  $('m_tvac').value = P.compta_tva_comptoir || 'oui';
  $('cpParam').addEventListener('submit', async e => {
    e.preventDefault();
    const rows = MAP.map(([k]) => ({ cle: k, valeur: $('m_' + k).value.trim() })).concat([{ cle: 'compta_tva_comptoir', valeur: $('m_tvac').value }]);
    const manq = rows.filter(r => r.cle.startsWith('cpt_') && !CP.some(c => c.numero === r.valeur));
    if (manq.length) { G().toast('Ajoutez d’abord le compte ' + manq[0].valeur + ' au plan comptable.'); return; }
    const r = await sb().from('parametres').upsert(rows); G().toast(r.error ? 'Refusé : ' + r.error.message : 'Paramètres enregistrés.'); if (!r.error) charger();
  });
  $('cpBody').querySelectorAll('[data-cp]').forEach(i => i.addEventListener('change', async () => { const r = await sb().from('comptes').update({ libelle: i.value.trim() }).eq('numero', i.dataset.cp); G().toast(r.error ? 'Refusé.' : 'Libellé enregistré.'); }));
  $('cpNewGo').addEventListener('click', async () => {
    const n = $('cpNewN').value.trim(), l = $('cpNewL').value.trim(); if (!/^\d{2,10}$/.test(n) || !l) { G().toast('Numéro (chiffres) et libellé requis.'); return; }
    const r = await sb().from('comptes').insert({ numero: n, libelle: l }); G().toast(r.error ? 'Refusé : ' + r.error.message : 'Compte ajouté.'); if (!r.error) charger();
  });
}

$('cpDate').value = ym(new Date());
document.querySelectorAll('#cpTabs button').forEach(b => b.addEventListener('click', () => setVue(b.dataset.v)));
$('cpPer').addEventListener('change', rendre);
$('cpDate').addEventListener('change', rendre);
addEventListener('gp-data', charger);
if (window.gpG) charger();
