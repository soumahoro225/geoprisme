/* GéoPrisme · Achats et fournisseurs : factures d'achat, TVA déductible, justificatifs, règlements */
import { $, esc, dfr, today, fcfa, jours, MODES, opts } from './comptoir.js?v=4';

const sb = () => window.gpSB, G = () => window.gpG;
const ST = { a_payer: ['À payer', 'warn'], partiel: ['Payé en partie', 'info'], paye: ['Payé', 'ok'], annule: ['Annulé', 'na'] };
const MODES_P = Object.fromEntries(Object.entries(MODES).filter(([k]) => k));
let FO = [], AC = [], RG = [], CA = [], P = {}, vue = 'achats', cur = null, foCur = null, pret = false;

const actif = () => document.body.classList.contains('factu');
const fo = id => FO.find(f => f.id === id) || { nom: '—', numero: '' };
const cat = c => CA.find(x => x.code === c) || { libelle: c, compte: '' };
const reste = a => a.statut === 'annule' ? 0 : Math.max(0, a.total_ttc - a.paye);
const enRetard = a => (a.statut === 'a_payer' || a.statut === 'partiel') && a.echeance && a.echeance < today();

async function charger() {
  if (!G() || !actif() || !sb()) return;
  const r = await Promise.all([sb().from('fournisseurs').select('*').order('nom'), sb().from('achats').select('*').order('id', { ascending: false }).limit(5000), sb().from('achat_paiements').select('*').order('id'), sb().from('categories_achat').select('*').order('ordre'), sb().from('parametres').select('*')]);
  if (r[0].error) { $('achList').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 10 » dans Supabase.</p>'; return; }
  [FO, AC, RG, CA] = r.slice(0, 4).map(x => x.data || []); P = Object.fromEntries((r[4].data || []).map(x => [x.cle, x.valeur])); pret = true;
  const v = $('achC').value; $('achC').innerHTML = '<option value="">Toutes</option>' + CA.map(c => '<option value="' + esc(c.code) + '">' + esc(c.libelle) + '</option>').join(''); $('achC').value = v;
  kpi(); liste();
  if (cur) ouvrir(cur, true);
}
function kpi() {
  const m = today().slice(0, 7), mo = AC.filter(a => a.statut !== 'annule' && a.date_achat.slice(0, 7) === m);
  $('achKpi').innerHTML = [[fcfa(mo.reduce((s, a) => s + +a.total_ttc, 0)), 'Achats du mois (TTC)'], [fcfa(mo.filter(a => a.tva_deductible).reduce((s, a) => s + +a.total_tva, 0)), 'TVA déductible du mois'], [fcfa(AC.reduce((s, a) => s + reste(a), 0)), 'Reste à payer aux fournisseurs'], [AC.filter(enRetard).length, 'Échéances dépassées']].map(k => '<div class="kpi"><strong style="font-size:19px">' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
}
function setVue(v) { vue = v; document.querySelectorAll('#achTabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === v ? 'true' : 'false')); $('achFilt').classList.toggle('hide', v !== 'achats'); liste(); }
function liste() {
  if (!pret) return;
  let h = '';
  if (vue === 'achats') {
    const q = $('achQ').value.trim().toLowerCase(), f = $('achF').value, c = $('achC').value, m = today().slice(0, 7);
    const rows = AC.filter(a => (f === 'ouverts' ? a.statut === 'a_payer' || a.statut === 'partiel' : f === 'retard' ? enRetard(a) : f === 'mois' ? a.date_achat.slice(0, 7) === m : !f || a.statut === f) && (!c || a.categorie === c) && (!q || [a.numero, fo(a.fournisseur_id).nom, a.objet, a.ref_fournisseur].join(' ').toLowerCase().includes(q)));
    h = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Date</th><th>Fournisseur</th><th>Objet</th><th>Montant TTC</th><th>Reste</th><th>Statut</th></tr></thead><tbody>' + rows.map(a => { const d = a.dossier_id && G().dossiers.find(x => x.id === a.dossier_id); return '<tr class="achRow" data-a="' + a.id + '" tabindex="0"><td><strong>' + esc(a.numero) + '</strong>' + (a.ref_fournisseur ? '<br><span class="muted">' + esc(a.ref_fournisseur) + '</span>' : '') + '</td><td>' + dfr(a.date_achat) + '</td><td>' + esc(fo(a.fournisseur_id).nom) + '</td><td>' + esc(a.objet || cat(a.categorie).libelle) + '<br><span class="muted">' + esc(cat(a.categorie).libelle) + (d ? ' · ' + esc(G().refTxt(d)) : '') + '</span>' + (a.justificatif ? ' 📎' : '') + '</td><td>' + fcfa(a.total_ttc) + '</td><td>' + (reste(a) ? '<strong>' + fcfa(reste(a)) + '</strong>' + (enRetard(a) ? '<br><span class="pill ko">Échéance ' + dfr(a.echeance) + '</span>' : '') : '—') + '</td><td><span class="pill ' + ST[a.statut][1] + '">' + ST[a.statut][0] + '</span></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">' + (AC.length ? 'Aucun achat ne correspond.' : 'Aucun achat enregistré. Commencez par « + Nouvel achat ».') + '</p>';
  } else if (vue === 'fournisseurs') {
    h = FO.length ? '<table class="stack"><thead><tr><th>N°</th><th>Fournisseur</th><th>Contact</th><th>Achats</th><th>Reste à payer</th></tr></thead><tbody>' + FO.map(f => { const as = AC.filter(a => a.fournisseur_id === f.id && a.statut !== 'annule'); return '<tr class="foRow" data-f="' + f.id + '" tabindex="0"><td><strong>' + esc(f.numero) + '</strong></td><td>' + esc(f.nom) + (f.categorie ? '<br><span class="muted">' + esc(cat(f.categorie).libelle) + '</span>' : '') + '</td><td>' + esc([f.contact, f.telephone].filter(Boolean).join(' · ')) + '</td><td>' + as.length + ' · ' + fcfa(as.reduce((s, a) => s + +a.total_ttc, 0)) + '</td><td>' + fcfa(as.reduce((s, a) => s + reste(a), 0)) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Aucun fournisseur.</p>';
  } else {
    h = '<table class="stack"><thead><tr><th>Catégorie</th><th>Compte</th><th>Immobilisation</th></tr></thead><tbody>' + CA.map(c => '<tr><td>' + esc(c.libelle) + '</td><td><input type="text" data-cc="' + esc(c.code) + '" value="' + esc(c.compte) + '" style="max-width:120px" aria-label="Compte de ' + esc(c.libelle) + '"></td><td>' + (c.immobilisation ? 'Oui' : '—') + '</td></tr>').join('') + '</tbody></table><p class="muted" style="font-size:13px">Numéros SYSCOHADA proposés, à faire valider par votre comptable. Le compte doit exister au plan comptable (Comptabilité › Paramètres). Un changement ne s’applique qu’aux achats suivants.</p>';
  }
  $('achList').innerHTML = h;
  $('achList').querySelectorAll('.achRow').forEach(tr => { const go = () => ouvrir(+tr.dataset.a); tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  $('achList').querySelectorAll('.foRow').forEach(tr => tr.addEventListener('click', () => fiche(+tr.dataset.f)));
  $('achList').querySelectorAll('[data-cc]').forEach(i => i.addEventListener('change', async () => { const r = await sb().from('categories_achat').update({ compte: i.value.trim() }).eq('code', i.dataset.cc); G().toast(r.error ? 'Refusé : le compte doit exister au plan comptable.' : 'Compte enregistré.'); charger(); }));
}

// ---------- fournisseur ----------
function fiche(id) {
  const f = id ? FO.find(x => x.id === id) : null; foCur = f ? f.id : null; cur = null;
  $('achTitle').textContent = f ? f.numero + ' · ' + f.nom : 'Nouveau fournisseur';
  const champ = (k, l, t) => '<div><label class="lbl" for="fo_' + k + '">' + l + '</label><input type="' + (t || 'text') + '" id="fo_' + k + '" value="' + esc(f ? f[k] : '') + '"></div>';
  $('achBody').innerHTML = '<form id="foForm"><div class="params">' + champ('nom', 'Nom ou raison sociale *') + champ('contact', 'Personne à contacter') + champ('telephone', 'Téléphone') + champ('email', 'E-mail') + champ('adresse', 'Adresse') + champ('ncc', 'N° contribuable (NCC)') + '<div><label class="lbl" for="fo_categorie">Catégorie habituelle</label><select id="fo_categorie"><option value="">—</option>' + CA.map(c => '<option value="' + esc(c.code) + '"' + (f && f.categorie === c.code ? ' selected' : '') + '>' + esc(c.libelle) + '</option>').join('') + '</select></div></div><label class="lbl" for="fo_notes">Notes</label><input type="text" id="fo_notes" value="' + esc(f ? f.notes : '') + '"><p id="foErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p><div class="row"><button class="btn" type="submit">Enregistrer</button>' + (f ? '<button class="btn sec" type="button" id="foAch">+ Achat chez ce fournisseur</button>' : '') + '</div></form>';
  $('foForm').addEventListener('submit', async e => {
    e.preventDefault(); const v = {}; ['nom', 'contact', 'telephone', 'email', 'adresse', 'ncc', 'notes'].forEach(k => { v[k] = $('fo_' + k).value.trim(); }); v.categorie = $('fo_categorie').value || null;
    if (!v.nom) { $('foErr').textContent = 'Indiquez le nom.'; return; }
    const r = f ? await sb().from('fournisseurs').update(v).eq('id', f.id).select().single() : await sb().from('fournisseurs').insert(v).select().single();
    if (r.error) { $('foErr').textContent = 'Refusé : ' + r.error.message; return; }
    G().toast(f ? 'Fournisseur modifié.' : 'Fournisseur ' + r.data.numero + ' créé.'); await charger(); fiche(r.data.id);
  });
  if ($('foAch')) $('foAch').addEventListener('click', () => nouvel(f.id));
  montrer();
}
function montrer(quiet) { const b = document.querySelector('.subtabs [data-sub=ach]'); if (b && b.getAttribute('aria-selected') !== 'true') b.click(); $('achPanel').classList.remove('hide'); if (!quiet) $('achPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); }

// ---------- nouvel achat ----------
function nouvel(foId) {
  cur = null; foCur = null;
  const fx = foId ? FO.find(f => f.id === foId) : null, taux = +(P.tva_taux || 18);
  $('achTitle').textContent = 'Nouvel achat';
  $('achBody').innerHTML = '<form id="achForm"><div class="params">'
    + '<div><label class="lbl" for="aFo">Fournisseur * (choisir ou saisir un nouveau)</label><input type="text" id="aFo" list="aFoDL" autocomplete="off" value="' + esc(fx ? fx.nom + ' (' + fx.numero + ')' : '') + '"><datalist id="aFoDL">' + FO.map(f => '<option value="' + esc(f.nom + ' (' + f.numero + ')') + '">').join('') + '</datalist></div>'
    + '<div><label class="lbl" for="aRef">N° de la facture du fournisseur</label><input type="text" id="aRef"></div>'
    + '<div><label class="lbl" for="aDate">Date</label><input type="date" id="aDate" value="' + today() + '"></div>'
    + '<div><label class="lbl" for="aEch">Échéance de paiement</label><input type="date" id="aEch" value="' + today() + '"></div>'
    + '<div><label class="lbl" for="aCat">Catégorie *</label><select id="aCat">' + CA.map(c => '<option value="' + esc(c.code) + '"' + (fx && fx.categorie === c.code ? ' selected' : '') + '>' + esc(c.libelle) + '</option>').join('') + '</select></div>'
    + '<div><label class="lbl" for="aAff">Affaire concernée (facultatif)</label><select id="aAff"><option value="">—</option>' + G().dossiers.filter(d => d.statut !== 'annule').map(d => '<option value="' + d.id + '">' + esc(G().refTxt(d) + ' · ' + d.client_nom) + '</option>').join('') + '</select></div>'
    + '<div style="grid-column:1/-1"><label class="lbl" for="aObj">Objet</label><input type="text" id="aObj" placeholder="Gasoil Hilux, 50 bornes, loyer de décembre…"></div>'
    + '<div><label class="lbl" for="aSaisie">Montant saisi</label><select id="aSaisie"><option value="ttc">TTC (montant payé)</option><option value="ht">Hors taxes</option></select></div>'
    + '<div><label class="lbl" for="aMt">Montant (FCFA) *</label><input type="number" id="aMt" min="0" step="1"></div>'
    + '<div><label class="lbl" for="aTva">TVA (%)</label><input type="number" id="aTva" min="0" step="0.01" value="' + taux + '"></div>'
    + '<div><label class="lbl" for="aDed">TVA déductible</label><select id="aDed"><option value="1">Oui (facture avec TVA et NCC du fournisseur)</option><option value="0">Non</option></select></div></div>'
    + '<p class="tot" id="aTot" style="margin:10px 0"></p>'
    + '<div class="ivf"><div><label class="lbl" for="aPaye">Réglé aujourd’hui (FCFA)</label><input type="number" id="aPaye" min="0" step="1" value="0"></div><div><label class="lbl" for="aMode">Mode</label><select id="aMode">' + opts(MODES_P, 'especes') + '</select></div><div style="flex:2 1 220px"><label class="lbl" for="aFile">Justificatif (photo ou PDF de la facture)</label><input type="file" id="aFile" accept="image/*,application/pdf"></div></div>'
    + '<label class="lbl" for="aNotes">Notes</label><input type="text" id="aNotes"><p id="aErr" role="alert" style="color:#b3261e;font-size:14px;min-height:20px"></p><div class="row"><button class="btn" type="submit" id="aSave">Enregistrer l’achat</button></div><p class="muted" style="font-size:13px">L’achat est enregistré en comptabilité dès sa validation ; ses montants ne pourront plus être modifiés (en cas d’erreur, annulez-le et saisissez-le à nouveau).</p></form>';
  const calc = () => {
    const m = +$('aMt').value || 0, t = +$('aTva').value || 0, ht = $('aSaisie').value === 'ttc' ? Math.round(m / (1 + t / 100)) : m, tva = $('aSaisie').value === 'ttc' ? m - ht : Math.round(ht * t / 100);
    $('aTot').textContent = 'HT ' + fcfa(ht) + ' · TVA ' + fcfa(tva) + ' · TTC ' + fcfa(ht + tva) + ($('aDed').value === '1' && tva ? ' · TVA récupérable ' + fcfa(tva) : '');
    return { ht, tva };
  };
  ['aMt', 'aTva'].forEach(id => $(id).addEventListener('input', calc)); ['aSaisie', 'aDed'].forEach(id => $(id).addEventListener('change', calc));
  $('aFo').addEventListener('input', () => { const f = trouverFo(); if (f && f.categorie) $('aCat').value = f.categorie; });
  calc();
  $('achForm').addEventListener('submit', async e => {
    e.preventDefault(); $('aErr').textContent = '';
    const { ht, tva } = calc(); if (!ht) { $('aErr').textContent = 'Indiquez le montant.'; return; }
    const nomFo = $('aFo').value.trim().replace(/\s*\(FO-\d+\)$/, ''); if (!nomFo) { $('aErr').textContent = 'Indiquez le fournisseur.'; return; }
    $('aSave').disabled = true;
    let f = trouverFo();
    if (!f) { const r = await sb().from('fournisseurs').insert({ nom: nomFo, categorie: $('aCat').value }).select().single(); if (r.error) { $('aErr').textContent = 'Fournisseur refusé : ' + r.error.message; $('aSave').disabled = false; return; } f = r.data; FO.push(f); }
    const v = { fournisseur_id: f.id, ref_fournisseur: $('aRef').value.trim(), date_achat: $('aDate').value || today(), echeance: $('aEch').value || null, categorie: $('aCat').value, dossier_id: +$('aAff').value || null, objet: $('aObj').value.trim(), total_ht: ht, tva_taux: +$('aTva').value || 0, total_tva: tva, tva_deductible: $('aDed').value === '1', notes: $('aNotes').value.trim() };
    const r = await sb().from('achats').insert(v).select().single();
    if (r.error) { $('aErr').textContent = 'Achat refusé : ' + r.error.message; $('aSave').disabled = false; return; }
    const fichier = $('aFile').files[0]; if (fichier) await joindre(r.data, fichier);
    const p = Math.min(+$('aPaye').value || 0, r.data.total_ttc);
    if (p > 0) { const rp = await sb().from('achat_paiements').insert({ achat_id: r.data.id, montant: p, mode: $('aMode').value }); if (rp.error) G().toast('Règlement refusé : ' + rp.error.message); }
    if (v.dossier_id) await G().journal(v.dossier_id, 'Achat ' + r.data.numero + ' rattaché à l’affaire : ' + (v.objet || cat(v.categorie).libelle) + ', ' + fcfa(r.data.total_ttc) + ' TTC (' + f.nom + ').');
    G().toast('Achat ' + r.data.numero + ' enregistré.'); cur = r.data.id; charger();
  });
  montrer(); $('aFo').focus();
}
function trouverFo() { const t = $('aFo').value.trim(), m = t.match(/\((FO-\d+)\)$/); let f = m ? FO.find(x => x.numero === m[1]) : null; if (!f && t) { const s = FO.filter(x => x.nom.toLowerCase() === t.toLowerCase()); if (s.length === 1) f = s[0]; } return f || null; }
async function joindre(a, fichier) {
  if (fichier.size > 20 * 1048576) { G().toast('Justificatif trop lourd (20 Mo au plus).'); return; }
  const chemin = a.id + '/' + Date.now() + '_' + fichier.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.\-]+/g, '_').slice(-80);
  const up = await sb().storage.from('achats').upload(chemin, fichier, { contentType: fichier.type || 'application/octet-stream' });
  if (up.error) { G().toast('Justificatif non envoyé : ' + up.error.message); return; }
  await sb().from('achats').update({ justificatif: chemin, justificatif_nom: fichier.name }).eq('id', a.id);
}

// ---------- fiche d'un achat ----------
function ouvrir(id, quiet) {
  const a = AC.find(x => x.id === id); if (!a) { cur = null; $('achPanel').classList.add('hide'); return; }
  cur = id; foCur = null; const f = fo(a.fournisseur_id), d = a.dossier_id && G().dossiers.find(x => x.id === a.dossier_id), rs = RG.filter(r => r.achat_id === a.id);
  $('achTitle').innerHTML = 'Achat ' + esc(a.numero) + ' <span class="pill ' + ST[a.statut][1] + '">' + ST[a.statut][0] + '</span>';
  let h = '<dl class="kv"><dt>Fournisseur</dt><dd>' + esc(f.nom) + ' <span class="muted">' + esc(f.numero) + '</span></dd><dt>Facture du fournisseur</dt><dd>' + (esc(a.ref_fournisseur) || '—') + ' du ' + dfr(a.date_achat) + ', échéance ' + dfr(a.echeance) + '</dd><dt>Objet</dt><dd>' + (esc(a.objet) || '—') + '</dd><dt>Catégorie</dt><dd>' + esc(cat(a.categorie).libelle) + ' <span class="muted">(compte ' + esc(cat(a.categorie).compte) + ')</span></dd>' + (d ? '<dt>Affaire</dt><dd>' + esc(G().refTxt(d) + ' · ' + d.client_nom) + '</dd>' : '') + '<dt>Montants</dt><dd>HT ' + fcfa(a.total_ht) + ' · TVA ' + (+a.tva_taux) + ' % ' + fcfa(a.total_tva) + (a.tva_deductible ? ' (déductible)' : ' (non déductible)') + ' · <strong>TTC ' + fcfa(a.total_ttc) + '</strong></dd><dt>Réglé</dt><dd>' + fcfa(a.paye) + (reste(a) ? ' · <strong style="color:#b3261e">reste ' + fcfa(reste(a)) + '</strong>' : '') + '</dd>' + (a.notes ? '<dt>Notes</dt><dd>' + esc(a.notes) + '</dd>' : '') + '<dt>Justificatif</dt><dd>' + (a.justificatif ? '<button class="btn small sec" type="button" id="aDl">' + esc(a.justificatif_nom || 'Télécharger') + '</button>' : (a.statut !== 'annule' ? '<input type="file" id="aJoin" accept="image/*,application/pdf" aria-label="Joindre le justificatif">' : '—')) + '</dd></dl>';
  if (rs.length) h += '<h3 style="margin:14px 0 6px;color:var(--navy);font-size:15px">Règlements</h3><table class="stack"><tbody>' + rs.map(r => '<tr><td>' + dfr(r.date_paiement) + '</td><td>' + MODES[r.mode] + '</td><td>' + esc(r.reference) + '</td><td><strong>' + fcfa(r.montant) + '</strong></td></tr>').join('') + '</tbody></table>';
  if (a.statut === 'a_payer' || a.statut === 'partiel') h += '<form id="aPay" class="ivf"><div><label class="lbl" for="apM">Montant réglé</label><input type="number" id="apM" min="1" value="' + reste(a) + '"></div><div><label class="lbl" for="apMode">Mode</label><select id="apMode">' + opts(MODES_P, 'especes') + '</select></div><div><label class="lbl" for="apD">Date</label><input type="date" id="apD" value="' + today() + '"></div><div style="flex:2 1 200px"><label class="lbl" for="apRef">Référence</label><input type="text" id="apRef" placeholder="N° de transaction, de chèque…"></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer le règlement</button></div></form>';
  if (a.statut === 'a_payer' && !+a.paye) h += '<div class="gd-acts" style="background:#fbe7e6"><button class="btn small sec" type="button" id="aAnn" style="border-color:#b3261e;color:#b3261e">Annuler cet achat</button><span class="muted" style="font-size:13px">Une écriture inverse est passée en comptabilité.</span></div>';
  $('achBody').innerHTML = h;
  const on = (k, ev, fn) => { const el = $(k); if (el) el.addEventListener(ev, fn); };
  on('aDl', 'click', async () => { const r = await sb().storage.from('achats').download(a.justificatif); if (r.error) { G().toast('Téléchargement impossible.'); return; } const u = URL.createObjectURL(r.data), l = document.createElement('a'); l.href = u; l.download = a.justificatif_nom || 'justificatif'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); });
  on('aJoin', 'change', async e => { if (e.target.files[0]) { await joindre(a, e.target.files[0]); G().toast('Justificatif joint.'); charger(); } });
  on('aPay', 'submit', async e => {
    e.preventDefault(); const v = { achat_id: a.id, montant: +$('apM').value || 0, mode: $('apMode').value, date_paiement: $('apD').value || today(), reference: $('apRef').value.trim() };
    if (v.montant <= 0) return;
    const r = await sb().from('achat_paiements').insert(v); G().toast(r.error ? 'Refusé : ' + r.error.message : 'Règlement enregistré.'); if (!r.error) charger();
  });
  on('aAnn', 'click', () => {
    const b = $('aAnn'), s = document.createElement('span'); s.innerHTML = ' <strong style="color:#b3261e">Confirmer l’annulation ?</strong> <button class="btn small" type="button" style="background:#b3261e">Oui, annuler</button>'; b.after(s); b.disabled = true;
    s.querySelector('button').addEventListener('click', async () => { const r = await sb().from('achats').update({ statut: 'annule' }).eq('id', a.id); G().toast(r.error ? 'Refusé : ' + r.error.message : 'Achat annulé.'); if (!r.error) charger(); });
  });
  montrer(quiet);
}

$('acNewAch').addEventListener('click', () => nouvel());
$('acNewFo').addEventListener('click', () => fiche(null));
$('achClose').addEventListener('click', () => { cur = null; foCur = null; $('achPanel').classList.add('hide'); });
document.querySelectorAll('#achTabs button').forEach(b => b.addEventListener('click', () => setVue(b.dataset.v)));
['achQ'].forEach(id => $(id).addEventListener('input', liste));
['achF', 'achC'].forEach(id => $(id).addEventListener('change', liste));
addEventListener('gp-data', charger);
if (window.gpG) charger();
