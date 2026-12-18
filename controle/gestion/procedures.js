/* GéoPrisme · Suivi des procédures foncières et administratives */
import { $, esc, dfr, today, jours } from './comptoir.js?v=2';

const sb = () => window.gpSB, G = () => window.gpG;
const STAT = { en_cours: ['En cours', 'info'], bloquee: ['Bloquée', 'ko'], terminee: ['Terminée', 'ok'], abandonnee: ['Abandonnée', 'na'] };
let MO = [], PR = [], ET = [], PI = [], cur = null, affCur = null, pret = false;

const etapes = id => ET.filter(e => e.procedure_id === id).sort((a, b) => a.ordre - b.ordre || a.id - b.id);
const pieces = id => PI.filter(p => p.procedure_id === id).sort((a, b) => a.id - b.id);
const courante = id => etapes(id).find(e => !e.date_faite) || null;
const attente = e => e && e.date_debut ? jours(e.date_debut, today()) : 0;
const enRetard = p => { const e = courante(p.id); return p.statut === 'en_cours' && e && e.delai_jours > 0 && attente(e) > e.delai_jours; };
const dossier = id => G().dossiers.find(d => d.id === id);
const peutEcrire = () => !document.body.classList.contains('lecture-seule');

async function charger() {
  if (!G() || !sb()) return;
  const r = await Promise.all([sb().from('procedure_modeles').select('*').order('id'), sb().from('procedures').select('*').order('id', { ascending: false }), sb().from('procedure_etapes').select('*'), sb().from('procedure_pieces').select('*')]);
  if (r[0].error) { $('prList').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 8 » dans Supabase.</p>'; return; }
  [MO, PR, ET, PI] = r.map(x => x.data || []); pret = true;
  $('dtProcMod').innerHTML = MO.filter(m => m.actif).map(m => '<option value="' + m.id + '">' + esc(m.nom) + '</option>').join('');
  liste(); affaire(); modeles();
  if (cur) ouvrir(cur, true);
}

// ---------- vue d'ensemble ----------
function ligne(p, avecAff) {
  const es = etapes(p.id), faits = es.filter(e => e.date_faite).length, e = courante(p.id), d = dossier(p.dossier_id), manq = pieces(p.id).filter(x => !x.recue).length;
  return '<tr class="prRow" data-p="' + p.id + '" tabindex="0">' + (avecAff ? '<td><strong>' + esc(d ? G().refTxt(d) : '') + '</strong><br><span class="muted">' + esc(d ? d.client_nom : '') + '</span></td>' : '') + '<td>' + esc(p.titre) + '<br><span class="muted">' + esc([p.administration, p.numero_depot ? 'n° ' + p.numero_depot : ''].filter(Boolean).join(' · ')) + '</span></td><td><span class="prog"><i style="width:' + (es.length ? Math.round(100 * faits / es.length) : 0) + '%"></i></span>' + faits + ' / ' + es.length + (manq ? '<br><span class="pill warn">' + manq + ' pièce' + (manq > 1 ? 's' : '') + ' manquante' + (manq > 1 ? 's' : '') + '</span>' : '') + '</td><td>' + (p.statut === 'terminee' ? 'Terminée le ' + dfr(p.date_fin) : e ? esc(e.libelle) + '<br><span class="muted">depuis ' + attente(e) + ' j' + (e.delai_jours ? ' (prévu ' + e.delai_jours + ' j)' : '') + '</span>' + (enRetard(p) ? ' <span class="pill ko">En retard</span>' : '') + (e.bloque ? ' <span class="pill ko">Bloquée</span>' : '') : '—') + '</td><td>' + (p.derniere_relance ? dfr(p.derniere_relance) : '<span class="muted">—</span>') + '</td><td><span class="pill ' + STAT[p.statut][1] + '">' + STAT[p.statut][0] + '</span></td></tr>';
}
function liste() {
  if (!pret) return;
  const mois = today().slice(0, 7);
  $('prKpi').innerHTML = [[PR.filter(p => p.statut === 'en_cours').length, 'En cours'], [PR.filter(enRetard).length, 'En retard sur le délai'], [PR.filter(p => p.statut === 'bloquee' || (p.statut === 'en_cours' && courante(p.id) && courante(p.id).bloque)).length, 'Bloquées'], [PR.filter(p => p.statut === 'terminee' && (p.date_fin || '').slice(0, 7) === mois).length, 'Terminées ce mois'], [PI.filter(x => !x.recue && (PR.find(p => p.id === x.procedure_id) || {}).statut === 'en_cours').length, 'Pièces manquantes']].map(k => '<div class="kpi"><strong>' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  const q = $('prQ').value.trim().toLowerCase(), f = $('prF').value;
  const rows = PR.filter(p => (f === 'retard' ? enRetard(p) : !f || p.statut === f) && (!q || (() => { const d = dossier(p.dossier_id); return [p.titre, p.administration, p.numero_depot, d && G().refTxt(d), d && d.client_nom].join(' ').toLowerCase().includes(q); })()))
    .sort((a, b) => (enRetard(b) - enRetard(a)) || (attente(courante(b.id)) - attente(courante(a.id))));
  $('prList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Affaire</th><th>Procédure</th><th>Avancement</th><th>Étape en cours</th><th>Dernière relance</th><th>Statut</th></tr></thead><tbody>' + rows.map(p => ligne(p, true)).join('') + '</tbody></table>' : '<p class="muted">' + (PR.length ? 'Aucune procédure ne correspond.' : 'Aucune procédure suivie. Démarrez-en une depuis la fiche d’une affaire.') + '</p>';
  $('prList').querySelectorAll('.prRow').forEach(tr => { const go = () => ouvrir(+tr.dataset.p); tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
}

// ---------- dans la fiche affaire ----------
function affaire() {
  if (!affCur || !pret) return;
  const rows = PR.filter(p => p.dossier_id === affCur);
  $('dtProc').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Procédure</th><th>Avancement</th><th>Étape en cours</th><th>Relance</th><th>Statut</th></tr></thead><tbody>' + rows.map(p => ligne(p, false)).join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune procédure administrative suivie pour cette affaire.</p>';
  $('dtProc').querySelectorAll('.prRow').forEach(tr => tr.addEventListener('click', () => ouvrir(+tr.dataset.p)));
}
addEventListener('gp-dossier', e => { affCur = e.detail.id; affaire(); });
$('dtProcGo').addEventListener('click', async () => {
  const m = MO.find(x => x.id === +$('dtProcMod').value), d = dossier(affCur); if (!m || !d) return;
  const r = await sb().from('procedures').insert({ dossier_id: d.id, titre: m.nom, administration: m.administration }).select().single();
  if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
  const et = (m.etapes || []).map((x, i) => ({ procedure_id: r.data.id, ordre: i, libelle: x.l, delai_jours: +x.d || 0, date_debut: i === 0 ? today() : null }));
  const pc = (m.pieces || []).map(l => ({ procedure_id: r.data.id, libelle: l }));
  const r2 = await Promise.all([et.length ? sb().from('procedure_etapes').insert(et) : { error: null }, pc.length ? sb().from('procedure_pieces').insert(pc) : { error: null }]);
  if (r2.some(x => x.error)) G().toast('Procédure créée, mais : ' + r2.filter(x => x.error).map(x => x.error.message).join(' '));
  await G().journal(d.id, 'Procédure « ' + m.nom + ' » démarrée.');
  G().toast('Procédure démarrée.'); cur = r.data.id; await charger(); ouvrir(r.data.id);
});

// ---------- fiche d'une procédure ----------
function ouvrir(id, quiet) {
  const p = PR.find(x => x.id === id); if (!p) { cur = null; $('prPanel').classList.add('hide'); return; }
  cur = id; const d = dossier(p.dossier_id), es = etapes(id), ps = pieces(id), e0 = courante(id), w = peutEcrire();
  $('prTitle').innerHTML = esc(p.titre) + ' <span class="pill ' + STAT[p.statut][1] + '">' + STAT[p.statut][0] + '</span>' + (enRetard(p) ? ' <span class="pill ko">En retard</span>' : '');
  let h = '<p>' + (d ? 'Affaire <a href="#" id="prAff"><strong>' + esc(G().refTxt(d)) + '</strong></a> · ' + esc(d.client_nom) : '') + ' · démarrée le ' + dfr(p.date_debut) + '</p>';
  h += '<form id="prHead" class="ivf"><div><label class="lbl" for="phAdm">Administration</label><input type="text" id="phAdm" value="' + esc(p.administration) + '"></div><div><label class="lbl" for="phNum">N° de dépôt / récépissé</label><input type="text" id="phNum" value="' + esc(p.numero_depot) + '"></div><div><label class="lbl" for="phSt">Statut</label><select id="phSt">' + Object.keys(STAT).map(k => '<option value="' + k + '"' + (k === p.statut ? ' selected' : '') + '>' + STAT[k][0] + '</option>').join('') + '</select></div><div style="flex:2 1 240px"><label class="lbl" for="phNotes">Notes</label><input type="text" id="phNotes" value="' + esc(p.notes) + '"></div><div style="align-self:flex-end"><button class="btn small" type="submit">Enregistrer</button></div></form>';
  h += '<h3 style="margin:16px 0 4px;color:var(--navy);font-size:16px">Étapes</h3>' + es.map(e => {
    const fait = !!e.date_faite, enCours = e0 && e.id === e0.id;
    return '<div class="et' + (fait ? ' done' : '') + (enCours ? ' cur' : '') + '"><span class="ic" aria-hidden="true">' + (fait ? '✅' : e.bloque ? '⛔' : enCours ? '⏳' : '○') + '</span><div class="lb"><strong>' + esc(e.libelle) + '</strong>' + (e.delai_jours ? ' <span class="muted">· délai prévu ' + e.delai_jours + ' j</span>' : '') + '<br><span class="muted" style="font-size:13px">' + (fait ? 'Faite le ' + dfr(e.date_faite) + (e.reference ? ' · réf. ' + esc(e.reference) : '') : enCours ? 'En attente depuis le ' + dfr(e.date_debut) + ' (' + attente(e) + ' j)' : 'À venir') + (e.notes ? ' · ' + esc(e.notes) : '') + '</span>'
      + (enCours && w ? '<div class="row" style="gap:6px;margin-top:6px"><input type="date" class="eD" value="' + today() + '" aria-label="Date" style="width:auto"><input type="text" class="eR" placeholder="Référence (n° de récépissé…)" style="flex:1 1 160px"><button class="btn small" type="button" data-fait="' + e.id + '">Étape faite</button><button class="btn small sec" type="button" data-bloc="' + e.id + '">' + (e.bloque ? 'Débloquer' : 'Bloquée') + '</button></div>' : '') + '</div><div>' + (fait && w ? '<button class="btn small sec" type="button" data-defait="' + e.id + '" title="Annuler cette étape">↺</button>' : '') + '</div></div>';
  }).join('') + (w ? '<div class="row" style="margin-top:8px;gap:6px"><input type="text" id="prNewEt" placeholder="Ajouter une étape" style="flex:1 1 220px"><input type="number" id="prNewD" min="0" placeholder="Délai (j)" style="max-width:110px"><button class="btn small sec" type="button" id="prAddEt">Ajouter</button></div>' : '');
  h += '<h3 style="margin:18px 0 4px;color:var(--navy);font-size:16px">Pièces à fournir</h3>' + (ps.length ? ps.map(x => '<label class="task"><input type="checkbox" data-pc="' + x.id + '"' + (x.recue ? ' checked' : '') + (w ? '' : ' disabled') + '> <span>' + esc(x.libelle) + (x.recue && x.date_recue ? ' <span class="muted">· reçue le ' + dfr(x.date_recue) + '</span>' : '') + '</span></label>').join('') : '<p class="muted" style="margin:0">Aucune pièce listée.</p>') + (w ? '<div class="row" style="margin-top:8px;gap:6px"><input type="text" id="prNewPc" placeholder="Ajouter une pièce" style="flex:1 1 220px"><button class="btn small sec" type="button" id="prAddPc">Ajouter</button></div>' : '');
  if (w) h += '<div class="gd-acts"><button class="btn small sec" type="button" id="prRel">Noter une relance de l’administration</button>' + (d && d.client_tel ? '<button class="btn small sec" type="button" id="prWa">Informer le client par WhatsApp</button>' : '') + (G().isAdmin() ? '<button class="btn small sec" type="button" id="prDel" style="border-color:#b3261e;color:#b3261e">Supprimer la procédure</button>' : '') + '</div>';
  $('prBody').innerHTML = h;
  brancher(p, es, ps);
  const b = document.querySelector('.subtabs [data-sub=proc]'); if (b && b.getAttribute('aria-selected') !== 'true') b.click();
  $('prPanel').classList.remove('hide'); if (!quiet) $('prPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function brancher(p, es, ps) {
  const on = (id, ev, f) => { const el = $(id); if (el) el.addEventListener(ev, f); };
  const ok = async (r, msg, jr) => { const errs = [].concat(r).filter(x => x && x.error); if (errs.length) { G().toast('Refusé : ' + errs[0].error.message); return false; } if (jr) await G().journal(p.dossier_id, 'Procédure « ' + p.titre + ' » : ' + jr); if (msg) G().toast(msg); await charger(); return true; };
  on('prAff', 'click', e => { e.preventDefault(); G().openDossier(p.dossier_id); });
  on('prHead', 'submit', async e => {
    e.preventDefault(); const o = { administration: $('phAdm').value.trim(), numero_depot: $('phNum').value.trim(), statut: $('phSt').value, notes: $('phNotes').value.trim() };
    if (o.statut === 'terminee' && !p.date_fin) o.date_fin = today();
    ok(await sb().from('procedures').update(o).eq('id', p.id), 'Procédure enregistrée.', o.statut !== p.statut ? 'statut « ' + STAT[o.statut][0] + ' ».' : o.numero_depot !== p.numero_depot && o.numero_depot ? 'n° de dépôt ' + o.numero_depot + '.' : '');
  });
  $('prBody').querySelectorAll('[data-fait]').forEach(b => b.addEventListener('click', async () => {
    const e = es.find(x => x.id === +b.dataset.fait), row = b.closest('.et'), dt = row.querySelector('.eD').value || today(), ref = row.querySelector('.eR').value.trim();
    const suiv = es.find(x => !x.date_faite && x.id !== e.id && x.ordre >= e.ordre);
    const reqs = [sb().from('procedure_etapes').update({ date_faite: dt, reference: ref, bloque: false }).eq('id', e.id)];
    if (suiv && !suiv.date_debut) reqs.push(sb().from('procedure_etapes').update({ date_debut: dt }).eq('id', suiv.id));
    if (!suiv) reqs.push(sb().from('procedures').update({ statut: 'terminee', date_fin: dt }).eq('id', p.id));
    ok(await Promise.all(reqs), suiv ? 'Étape faite. Suivante : ' + suiv.libelle + '.' : 'Procédure terminée.', 'étape « ' + e.libelle + ' » faite le ' + dfr(dt) + (ref ? ' (réf. ' + ref + ')' : '') + (suiv ? '.' : ' : procédure terminée.'));
  }));
  $('prBody').querySelectorAll('[data-bloc]').forEach(b => b.addEventListener('click', async () => {
    const e = es.find(x => x.id === +b.dataset.bloc), motif = b.closest('.et').querySelector('.eR').value.trim();
    if (!e.bloque && !motif) { G().toast('Indiquez le motif du blocage dans le champ « Référence ».'); b.closest('.et').querySelector('.eR').focus(); return; }
    ok(await sb().from('procedure_etapes').update({ bloque: !e.bloque, notes: e.bloque ? e.notes : 'Bloquée : ' + motif }).eq('id', e.id), e.bloque ? 'Étape débloquée.' : 'Blocage noté.', e.bloque ? 'étape « ' + e.libelle + ' » débloquée.' : 'étape « ' + e.libelle + ' » bloquée : ' + motif + '.');
  }));
  $('prBody').querySelectorAll('[data-defait]').forEach(b => b.addEventListener('click', async () => {
    const e = es.find(x => x.id === +b.dataset.defait);
    const reqs = [sb().from('procedure_etapes').update({ date_faite: null }).eq('id', e.id)];
    if (p.statut === 'terminee') reqs.push(sb().from('procedures').update({ statut: 'en_cours', date_fin: null }).eq('id', p.id));
    ok(await Promise.all(reqs), 'Étape rouverte.', 'étape « ' + e.libelle + ' » rouverte.');
  }));
  on('prAddEt', 'click', async () => {
    const l = $('prNewEt').value.trim(); if (!l) return;
    const pasFaites = !es.some(x => !x.date_faite);
    ok(await sb().from('procedure_etapes').insert({ procedure_id: p.id, ordre: es.length ? Math.max(...es.map(x => x.ordre)) + 1 : 0, libelle: l, delai_jours: +$('prNewD').value || 0, date_debut: pasFaites ? today() : null }), 'Étape ajoutée.');
  });
  $('prBody').querySelectorAll('[data-pc]').forEach(c => c.addEventListener('change', async () => {
    const x = ps.find(z => z.id === +c.dataset.pc);
    ok(await sb().from('procedure_pieces').update({ recue: c.checked, date_recue: c.checked ? today() : null }).eq('id', x.id), '', (c.checked ? 'pièce reçue : ' : 'pièce à nouveau manquante : ') + x.libelle + '.');
  }));
  on('prAddPc', 'click', async () => { const l = $('prNewPc').value.trim(); if (!l) return; ok(await sb().from('procedure_pieces').insert({ procedure_id: p.id, libelle: l }), 'Pièce ajoutée.'); });
  on('prRel', 'click', async () => { const e = courante(p.id); ok(await sb().from('procedures').update({ derniere_relance: today() }).eq('id', p.id), 'Relance notée.', 'relance auprès de l’administration' + (p.administration ? ' (' + p.administration + ')' : '') + (e ? ' pour l’étape « ' + e.libelle + ' »' : '') + '.'); });
  on('prWa', 'click', () => {
    const d = dossier(p.dossier_id), e = courante(p.id), manq = pieces(p.id).filter(x => !x.recue).map(x => x.libelle);
    const txt = 'Bonjour ' + d.client_nom + ', point sur votre dossier « ' + p.titre + ' » (affaire ' + G().refTxt(d) + ') : ' + (p.statut === 'terminee' ? 'la procédure est terminée.' : e ? 'étape en cours « ' + e.libelle + ' » depuis le ' + dfr(e.date_debut) + '.' : '') + (manq.length ? ' Pièces encore attendues de votre part : ' + manq.join(', ') + '.' : '') + ' Nous restons à votre disposition. GéoPrisme Ingénierie.';
    let n = String(d.client_tel).replace(/\D/g, ''); if (n.length === 10) n = '225' + n;
    window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(txt), '_blank', 'noopener');
    G().journal(p.dossier_id, 'Client informé par WhatsApp de l’avancement de la procédure « ' + p.titre + ' ».');
  });
  on('prDel', 'click', () => {
    const b = $('prDel'), s = document.createElement('span'); s.innerHTML = ' <strong style="color:#b3261e">Supprimer définitivement ?</strong> <button class="btn small" type="button" style="background:#b3261e">Confirmer</button>'; b.after(s); b.disabled = true;
    s.querySelector('button').addEventListener('click', async () => { if (await ok(await sb().from('procedures').delete().eq('id', p.id), 'Procédure supprimée.', 'procédure supprimée.')) { cur = null; $('prPanel').classList.add('hide'); } });
  });
}

// ---------- modèles (admin) ----------
function modeles() {
  if (!G().isAdmin()) return;
  const v = $('pmSel').value;
  $('pmSel').innerHTML = MO.map(m => '<option value="' + m.id + '">' + esc(m.nom) + (m.actif ? '' : ' (masqué)') + '</option>').join('') + '<option value="new">+ Nouveau modèle</option>';
  $('pmSel').value = v && [...$('pmSel').options].some(o => o.value === v) ? v : (MO[0] ? String(MO[0].id) : 'new');
  remplir();
}
function remplir() {
  const m = MO.find(x => x.id === +$('pmSel').value);
  $('pmNom').value = m ? m.nom : ''; $('pmAdm').value = m ? m.administration : ''; $('pmActif').checked = m ? m.actif : true;
  $('pmEt').value = m ? (m.etapes || []).map(e => e.l + (e.d ? ' | ' + e.d : '')).join('\n') : '';
  $('pmPi').value = m ? (m.pieces || []).join('\n') : '';
}
$('pmSel').addEventListener('change', remplir);
$('pmSave').addEventListener('click', async () => {
  const etapes = $('pmEt').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [a, b] = l.split('|'); return { l: a.trim(), d: +(b || '').trim() || 0 }; });
  const o = { nom: $('pmNom').value.trim(), administration: $('pmAdm').value.trim(), actif: $('pmActif').checked, etapes, pieces: $('pmPi').value.split('\n').map(l => l.trim()).filter(Boolean) };
  if (!o.nom || !etapes.length) { G().toast('Indiquez un nom et au moins une étape.'); return; }
  const id = $('pmSel').value, r = id === 'new' ? await sb().from('procedure_modeles').insert(o).select().single() : await sb().from('procedure_modeles').update(o).eq('id', +id).select().single();
  if (r.error) { G().toast('Refusé : ' + r.error.message); return; }
  G().toast('Modèle enregistré. Il s’applique aux nouvelles procédures.'); await charger(); $('pmSel').value = String(r.data.id); remplir();
});

$('prQ').addEventListener('input', liste);
$('prF').addEventListener('change', liste);
$('prClose').addEventListener('click', () => { cur = null; $('prPanel').classList.add('hide'); });
addEventListener('gp-data', charger);
if (window.gpG) charger();
