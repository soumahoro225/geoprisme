/* GéoPrisme · Point d'activité hebdomadaire (temps, achats) et indicateurs d'activité */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const dfr = d => { if (!d) return '—'; const p = String(d).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
const h2 = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR') + ' h';
const fcfa = n => Math.round(n).toLocaleString('fr-FR') + ' FCFA';
const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
const ACT = { terrain: 'Terrain', bureau: 'Bureau (calculs, plans)', deplacement: 'Déplacement', administratif: 'Administratif', formation: 'Formation', autre: 'Autre' };
const NAT = { carburant: 'Carburant', transport: 'Transport', repas: 'Repas', hebergement: 'Hébergement', fournitures: 'Fournitures', bornes: 'Bornes / matériaux', impression: 'Impression', location: 'Location', autre: 'Autre' };
const STAT = { brouillon: ['Brouillon', 'na'], soumis: ['Soumise', 'warn'], valide: ['Validée', 'ok'], rejete: ['À corriger', 'ko'] };
const sb = () => window.gpSB;

function lundi(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
let debut = lundi(new Date()), agent = null, feuille = null, lignes = [], deps = [];
const jours = () => [...Array(7)].map((_, i) => { const d = new Date(debut); d.setDate(d.getDate() + i); return d; });
const opt = (o, sel) => Object.keys(o).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + o[k] + '</option>').join('');

async function charger() {
  const G = window.gpG; if (!G || !sb()) return;
  if (!agent) agent = G.me.id;
  const sel = $('acAgent');
  if (G.isAdmin()) { sel.innerHTML = G.team.filter(p => p.actif !== false).map(p => '<option value="' + p.id + '"' + (p.id === agent ? ' selected' : '') + '>' + esc(p.nom) + '</option>').join(''); }
  const sem = iso(debut), fin = jours()[6];
  $('acWeek').textContent = 'Semaine du ' + debut.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' au ' + fin.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const r = await sb().from('pointages').select('*').eq('semaine', sem);
  if (r.error) { $('acSheet').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 4 » dans Supabase.</p>'; return; }
  const toutes = r.data || [];
  feuille = toutes.find(p => p.agent_id === agent) || null;
  lignes = []; deps = [];
  if (feuille) {
    const [a, b] = await Promise.all([sb().from('pointage_temps').select('*').eq('pointage_id', feuille.id).order('jour'), sb().from('pointage_depenses').select('*').eq('pointage_id', feuille.id).order('jour')]);
    lignes = a.data || []; deps = b.data || [];
  }
  if (G.isAdmin()) await feuillesSemaine(toutes);
  rendre();
}

async function feuillesSemaine(toutes) {
  const G = window.gpG, ids = toutes.map(p => p.id);
  let t = [], d = [];
  if (ids.length) { const [a, b] = await Promise.all([sb().from('pointage_temps').select('pointage_id,heures').in('pointage_id', ids), sb().from('pointage_depenses').select('pointage_id,montant').in('pointage_id', ids)]); t = a.data || []; d = b.data || []; }
  const ag = G.team.filter(p => p.actif !== false);
  $('acSheets').innerHTML = '<table class="stack"><thead><tr><th>Agent</th><th>Heures</th><th>Dépenses</th><th>Feuille</th></tr></thead><tbody>' + ag.map(p => {
    const f = toutes.find(x => x.agent_id === p.id);
    const hh = f ? t.filter(x => x.pointage_id === f.id).reduce((s, x) => s + +x.heures, 0) : 0, dd = f ? d.filter(x => x.pointage_id === f.id).reduce((s, x) => s + +x.montant, 0) : 0;
    return '<tr class="acRow" data-ag="' + p.id + '" tabindex="0"' + (p.id === agent ? ' style="background:#eef1fa"' : '') + '><td><strong>' + esc(p.nom) + '</strong></td><td>' + h2(hh) + '</td><td>' + fcfa(dd) + '</td><td>' + (f ? '<span class="pill ' + STAT[f.statut][1] + '">' + STAT[f.statut][0] + '</span>' : '<span class="muted">Pas de feuille</span>') + '</td></tr>';
  }).join('') + '</tbody></table>';
  $('acSheets').querySelectorAll('.acRow').forEach(tr => tr.addEventListener('click', () => { agent = tr.dataset.ag; charger(); }));
}

function rendre() {
  const G = window.gpG, moi = agent === G.me.id, admin = G.isAdmin();
  const ouverte = admin || (moi && (!feuille || feuille.statut === 'brouillon' || feuille.statut === 'rejete'));
  const affs = G.dossiers.filter(d => d.statut !== 'annule');
  const affOpt = sel => '<option value="">Interne (hors affaire)</option>' + affs.map(d => '<option value="' + d.id + '"' + (+sel === d.id ? ' selected' : '') + '>' + esc(G.refTxt(d) + ' · ' + d.client_nom) + '</option>').join('');
  const jOpt = '<option value="">—</option>' + jours().map((d, i) => '<option value="' + iso(d) + '">' + JOURS[i] + ' ' + d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + '</option>').join('');
  const aff = id => { const d = G.dossiers.find(x => x.id === id); return d ? esc(G.refTxt(d)) + '<br><span class="muted">' + esc(d.client_nom) + '</span>' : '<span class="muted">Interne</span>'; };
  const hh = lignes.reduce((s, x) => s + +x.heures, 0), dd = deps.reduce((s, x) => s + +x.montant, 0);
  let h = '<div class="row" style="gap:10px;align-items:center"><strong style="color:var(--navy)">' + esc(G.techName(agent)) + '</strong> ' + (feuille ? '<span class="pill ' + STAT[feuille.statut][1] + '">' + STAT[feuille.statut][0] + '</span>' + (feuille.soumis_le ? ' <span class="muted">soumise le ' + dfr(feuille.soumis_le) + '</span>' : '') + (feuille.valide_le && feuille.statut === 'valide' ? ' <span class="muted">· validée le ' + dfr(feuille.valide_le) + ' par ' + esc(G.techName(feuille.valide_par)) + '</span>' : '') : '<span class="pill na">Pas encore commencée</span>') + '</div>';
  if (feuille && feuille.statut === 'rejete' && feuille.remarque_admin) h += '<p class="msg" style="margin:10px 0">Remarque de la direction : ' + esc(feuille.remarque_admin) + '</p>';
  h += '<div class="ac-tot"><span><strong>' + h2(hh) + '</strong> travaillées</span><span><strong>' + h2(lignes.filter(x => x.activite === 'terrain').reduce((s, x) => s + +x.heures, 0)) + '</strong> sur le terrain</span><span><strong>' + fcfa(dd) + '</strong> de dépenses</span></div>';
  h += '<h3 style="margin:12px 0 6px;color:var(--navy);font-size:16px">Temps passé</h3>';
  h += lignes.length ? '<table class="stack"><thead><tr><th>Jour</th><th>Affaire</th><th>Activité</th><th>Heures</th><th>Précisions</th><th></th></tr></thead><tbody>' + lignes.map(l => '<tr><td>' + dfr(l.jour) + '</td><td>' + aff(l.dossier_id) + '</td><td>' + ACT[l.activite] + '</td><td><strong>' + h2(+l.heures) + '</strong></td><td>' + esc(l.notes) + '</td><td>' + (ouverte ? '<button class="btn small sec" type="button" data-del-t="' + l.id + '">Retirer</button>' : '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune heure saisie.</p>';
  if (ouverte) h += '<form class="ivf" id="acT"><div><label class="lbl" for="acTJ">Jour</label><select id="acTJ" required>' + jOpt + '</select></div><div style="flex:2 1 240px"><label class="lbl" for="acTA">Affaire</label><select id="acTA">' + affOpt('') + '</select></div><div><label class="lbl" for="acTX">Activité</label><select id="acTX">' + opt(ACT, 'terrain') + '</select></div><div style="flex:0 1 90px"><label class="lbl" for="acTH">Heures</label><input type="number" id="acTH" min="0.25" max="24" step="0.25" required></div><div style="flex:2 1 180px"><label class="lbl" for="acTN">Précisions</label><input type="text" id="acTN"></div><div style="align-self:flex-end"><button class="btn small" type="submit">Ajouter</button></div>' + (moi ? '<div style="flex:1 1 100%"><button class="btn small sec" type="button" id="acReprise">Reprendre mes interventions de la semaine</button></div>' : '') + '</form>';
  h += '<h3 style="margin:18px 0 6px;color:var(--navy);font-size:16px">Achats et dépenses</h3>';
  h += deps.length ? '<table class="stack"><thead><tr><th>Jour</th><th>Affaire</th><th>Nature</th><th>Montant</th><th>Précisions</th><th></th></tr></thead><tbody>' + deps.map(l => '<tr><td>' + dfr(l.jour) + '</td><td>' + aff(l.dossier_id) + '</td><td>' + NAT[l.nature] + '</td><td><strong>' + fcfa(+l.montant) + '</strong></td><td>' + esc(l.notes) + '</td><td>' + (ouverte ? '<button class="btn small sec" type="button" data-del-d="' + l.id + '">Retirer</button>' : '') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune dépense saisie.</p>';
  if (ouverte) h += '<form class="ivf" id="acD"><div><label class="lbl" for="acDJ">Jour</label><select id="acDJ" required>' + jOpt + '</select></div><div style="flex:2 1 240px"><label class="lbl" for="acDA">Affaire</label><select id="acDA">' + affOpt('') + '</select></div><div><label class="lbl" for="acDX">Nature</label><select id="acDX">' + opt(NAT, 'carburant') + '</select></div><div style="flex:0 1 130px"><label class="lbl" for="acDM">Montant (FCFA)</label><input type="number" id="acDM" min="0" step="1" required></div><div style="flex:2 1 180px"><label class="lbl" for="acDN">Précisions</label><input type="text" id="acDN" placeholder="Station, fournisseur…"></div><div style="align-self:flex-end"><button class="btn small" type="submit">Ajouter</button></div></form>';
  if (moi && feuille && (feuille.statut === 'brouillon' || feuille.statut === 'rejete')) h += '<div class="gd-acts"><div style="flex:3 1 260px"><label class="lbl" for="acRem">Remarque pour la direction (facultatif)</label><input type="text" id="acRem" value="' + esc(feuille.remarque_agent) + '"></div><button class="btn" type="button" id="acSub">Soumettre ma feuille</button></div>';
  if (admin && feuille && feuille.statut !== 'brouillon') h += '<div class="gd-acts"><div style="flex:3 1 260px"><label class="lbl" for="acAdm">Remarque à l’agent</label><input type="text" id="acAdm" value="' + esc(feuille.remarque_admin) + '"></div><button class="btn small" type="button" id="acOk">Valider</button><button class="btn small sec" type="button" id="acKo" style="border-color:#b3261e;color:#b3261e">Renvoyer pour correction</button></div>';
  if (feuille && feuille.remarque_agent && !(moi && ouverte)) h += '<p class="muted" style="margin-top:8px">Remarque de l’agent : ' + esc(feuille.remarque_agent) + '</p>';
  $('acSheet').innerHTML = h;
  brancher();
}

async function assurerFeuille() {
  if (feuille) return feuille;
  const r = await sb().from('pointages').insert({ agent_id: agent, semaine: iso(debut) }).select().single();
  if (r.error) { window.gpG.toast('Feuille non créée : ' + r.error.message); return null; }
  return feuille = r.data;
}
function brancher() {
  const G = window.gpG, on = (id, ev, f) => { const el = $(id); if (el) el.addEventListener(ev, f); };
  on('acT', 'submit', async e => {
    e.preventDefault(); const f = await assurerFeuille(); if (!f) return;
    const r = await sb().from('pointage_temps').insert({ pointage_id: f.id, jour: $('acTJ').value, dossier_id: +$('acTA').value || null, activite: $('acTX').value, heures: +$('acTH').value, notes: $('acTN').value.trim() });
    if (r.error) { G.toast('Ligne refusée : ' + r.error.message); return; } charger();
  });
  on('acD', 'submit', async e => {
    e.preventDefault(); const f = await assurerFeuille(); if (!f) return;
    const r = await sb().from('pointage_depenses').insert({ pointage_id: f.id, jour: $('acDJ').value, dossier_id: +$('acDA').value || null, nature: $('acDX').value, montant: +$('acDM').value, notes: $('acDN').value.trim() });
    if (r.error) { G.toast('Dépense refusée : ' + r.error.message); return; } charger();
  });
  on('acReprise', 'click', async () => {
    const j = jours().map(iso), ivs = G.interv.filter(i => i.agent_id === agent && j.includes(i.jour) && i.statut !== 'annulee' && !lignes.some(l => l.jour === i.jour && l.dossier_id === i.dossier_id));
    if (!ivs.length) { G.toast('Aucune nouvelle intervention à reprendre cette semaine.'); return; }
    const f = await assurerFeuille(); if (!f) return;
    const dur = i => { if (i.heure_debut && i.heure_fin) { const [a, b] = [i.heure_debut, i.heure_fin].map(t => +t.slice(0, 2) + t.slice(3, 5) / 60); if (b > a) return Math.round((b - a) * 4) / 4; } return 8; };
    const r = await sb().from('pointage_temps').insert(ivs.map(i => ({ pointage_id: f.id, jour: i.jour, dossier_id: i.dossier_id, activite: i.lieu === 'bureau' ? 'bureau' : 'terrain', heures: dur(i), notes: 'Intervention planifiée' })));
    G.toast(r.error ? 'Reprise refusée : ' + r.error.message : ivs.length + ' intervention(s) reprise(s) : vérifiez les heures.'); charger();
  });
  $('acSheet').querySelectorAll('[data-del-t]').forEach(b => b.addEventListener('click', async () => { await sb().from('pointage_temps').delete().eq('id', +b.dataset.delT); charger(); }));
  $('acSheet').querySelectorAll('[data-del-d]').forEach(b => b.addEventListener('click', async () => { await sb().from('pointage_depenses').delete().eq('id', +b.dataset.delD); charger(); }));
  on('acSub', 'click', async () => {
    if (!lignes.length) { G.toast('Ajoutez au moins une ligne de temps avant de soumettre.'); return; }
    const r = await sb().from('pointages').update({ statut: 'soumis', remarque_agent: $('acRem').value.trim() }).eq('id', feuille.id);
    G.toast(r.error ? 'Soumission refusée.' : 'Feuille soumise à la direction.'); charger();
  });
  const decide = async st => { const r = await sb().from('pointages').update({ statut: st, remarque_admin: $('acAdm').value.trim() }).eq('id', feuille.id); G.toast(r.error ? 'Refusé : ' + r.error.message : st === 'valide' ? 'Feuille validée.' : 'Feuille renvoyée à l’agent.'); charger(); indicateurs(); };
  on('acOk', 'click', () => decide('valide'));
  on('acKo', 'click', () => { if (!$('acAdm').value.trim()) { G.toast('Indiquez ce qu’il faut corriger.'); $('acAdm').focus(); return; } decide('rejete'); });
}

// ---------- indicateurs ----------
function periode() {
  const n = new Date(), v = $('inPer').value;
  if (v === 'mprec') return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)];
  if (v === 'trim') return [new Date(n.getFullYear(), n.getMonth() - 2, 1), new Date(n.getFullYear(), n.getMonth() + 1, 0)];
  if (v === 'annee') return [new Date(n.getFullYear(), 0, 1), new Date(n.getFullYear(), 11, 31)];
  return [new Date(n.getFullYear(), n.getMonth(), 1), new Date(n.getFullYear(), n.getMonth() + 1, 0)];
}
async function indicateurs() {
  const G = window.gpG; if (!G || !sb()) return;
  const [a, b] = periode().map(iso);
  const [P, T, D] = await Promise.all([sb().from('pointages').select('id,agent_id,statut'), sb().from('pointage_temps').select('*').gte('jour', a).lte('jour', b), sb().from('pointage_depenses').select('*').gte('jour', a).lte('jour', b)]);
  if (P.error) { $('inKpi').innerHTML = ''; return; }
  const pt = new Map((P.data || []).map(p => [p.id, p])), seul = $('inVal').checked;
  const ok = x => { const p = pt.get(x.pointage_id); return p && (!seul || p.statut === 'valide'); };
  const t = (T.data || []).filter(ok), d = (D.data || []).filter(ok), ag = x => pt.get(x.pointage_id).agent_id;
  const ivs = G.interv.filter(i => i.jour >= a && i.jour <= b);
  const agents = G.isAdmin() ? G.team.filter(p => p.actif !== false) : G.team.filter(p => p.id === G.me.id);
  const rows = agents.map(p => {
    const mt = t.filter(x => ag(x) === p.id), md = d.filter(x => ag(x) === p.id);
    return { p, h: mt.reduce((s, x) => s + +x.heures, 0), ter: mt.filter(x => x.activite === 'terrain').reduce((s, x) => s + +x.heures, 0), aff: new Set(mt.filter(x => x.dossier_id).map(x => x.dossier_id)).size, dep: md.reduce((s, x) => s + +x.montant, 0), ivp: ivs.filter(i => i.agent_id === p.id && i.statut !== 'annulee').length, ivr: ivs.filter(i => i.agent_id === p.id && i.statut === 'realisee').length };
  });
  const tot = k => rows.reduce((s, r) => s + r[k], 0), max = Math.max(1, ...rows.map(r => r.h));
  $('inKpi').innerHTML = [[h2(tot('h')), 'Heures saisies'], [h2(tot('ter')), 'Heures de terrain'], [tot('ivr') + ' / ' + tot('ivp'), 'Interventions réalisées / prévues'], [fcfa(tot('dep')), 'Dépenses']].map(k => '<div class="kpi"><strong style="font-size:20px">' + k[0] + '</strong><span>' + k[1] + '</span></div>').join('');
  $('inAgents').innerHTML = '<table class="stack"><thead><tr><th>Agent</th><th>Heures (dont terrain)</th><th>Affaires</th><th>Interventions réalisées</th><th>Dépenses</th></tr></thead><tbody>' + rows.map(r => '<tr><td><strong>' + esc(r.p.nom) + '</strong></td><td><span class="bar" style="width:' + Math.round(100 * (r.h - r.ter) / max) + 'px"></span><span class="bar t" style="width:' + Math.round(100 * r.ter / max) + 'px"></span>' + h2(r.h) + ' <span class="muted">(' + h2(r.ter) + ')</span></td><td>' + r.aff + '</td><td>' + r.ivr + ' / ' + r.ivp + '</td><td>' + fcfa(r.dep) + '</td></tr>').join('') + '</tbody></table>';
  if (G.isAdmin()) {
    const ids = [...new Set([...t, ...d].map(x => x.dossier_id))];
    const ar = ids.map(id => { const dos = G.dossiers.find(x => x.id === id); const h = t.filter(x => x.dossier_id === id).reduce((s, x) => s + +x.heures, 0), dp = d.filter(x => x.dossier_id === id).reduce((s, x) => s + +x.montant, 0); return { id, dos, h, dp }; }).sort((x, y) => y.h - x.h);
    $('inAff').innerHTML = ar.length ? '<table class="stack"><thead><tr><th>Affaire</th><th>Heures</th><th>Dépenses</th><th>Bon de commande</th><th>Dépenses / commande</th></tr></thead><tbody>' + ar.map(r => '<tr' + (r.dos ? ' class="dRow" data-id="' + r.id + '" tabindex="0"' : '') + '><td>' + (r.dos ? '<strong>' + esc(G.refTxt(r.dos)) + '</strong><br><span class="muted">' + esc(r.dos.client_nom + (r.dos.objet ? ' · ' + r.dos.objet : '')) + '</span>' : '<span class="muted">Interne (hors affaire)</span>') + '</td><td>' + h2(r.h) + '</td><td>' + fcfa(r.dp) + '</td><td>' + (r.dos && r.dos.bc_montant ? fcfa(+r.dos.bc_montant) : '—') + '</td><td>' + (r.dos && +r.dos.bc_montant ? Math.round(100 * r.dp / r.dos.bc_montant) + ' %' : '—') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucune saisie sur la période.</p>';
    $('inAff').querySelectorAll('.dRow').forEach(tr => tr.addEventListener('click', () => G.openDossier(+tr.dataset.id)));
  }
}

$('acPrev').addEventListener('click', () => { debut.setDate(debut.getDate() - 7); charger(); });
$('acNext').addEventListener('click', () => { debut.setDate(debut.getDate() + 7); charger(); });
$('acToday').addEventListener('click', () => { debut = lundi(new Date()); charger(); });
$('acAgent').addEventListener('change', e => { agent = e.target.value; charger(); });
$('inPer').addEventListener('change', indicateurs);
$('inVal').addEventListener('change', indicateurs);
let pret = false;
addEventListener('gp-data', () => { if (!pret) { pret = true; } charger(); indicateurs(); });
if (window.gpG) { pret = true; charger(); indicateurs(); }
