// OGECI Géofoncier · Dossiers techniques des géomètres-experts (registre national)
// Réutilise l'outil Dossier technique de GéoPrisme (/controle/dt) en l'inscrivant dans le registre national ogeci_dt_registre.
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SB = window.supabase.createClient('https://qcnrrzhopwiizhqpjrwu.supabase.co', 'sb_publishable_X1a443itSvKikmtkcQ7sPA_Fej-nQt7', { auth: { persistSession: true, autoRefreshToken: true } });
window.gpSB = SB;
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
let profil = null, expert = null, outilCharge = false;

function gate(t) { $('ogGate').classList.remove('hide'); $('ogGateMsg').innerHTML = t; }

async function demarrer() {
  const { data: { session } } = await SB.auth.getSession();
  if (!session) return gate('Connectez-vous d’abord sur <a href="/ogeci/">OGECI Géofoncier</a> (mêmes identifiants), puis revenez sur cette page.');
  const p = await SB.from('profiles').select('id,email,full_name,role,active').eq('id', session.user.id).maybeSingle();
  if (p.error || !p.data) return gate('Profil OGECI introuvable pour ce compte. Contactez l’administrateur de la plateforme.');
  if (!p.data.active) return gate('Ce compte a été désactivé par un administrateur.');
  profil = p.data;
  const admin = profil.role === 'administrateur';
  window.gpDTCible = {
    table: 'ogeci_dt_registre', verif: 'https://geoprisme.com/verif/?o=',
    pied: 'Registre national des dossiers techniques de l’OGECI. Authenticité : scanner le QR code ou saisir le code sur geoprisme.com/verif',
    admin: () => true, // la base n’affiche que les dossiers de l’expert (ou tous pour un administrateur) et n’autorise l’annulation qu’à eux
    par: l => l.expert_nom || '—'
  };
  $('ogGate').classList.add('hide');
  $('ogExperts').innerHTML = (window.TABLEAU_ORDRE || []).map(([r, n, c]) => '<option value="' + esc(n) + '">' + esc(c + ' · ' + r) + '</option>').join('');
  const e = await SB.from('ogeci_comptes_experts').select('*').eq('user_id', profil.id).maybeSingle();
  if (e.error) return gate('Registre national indisponible : ' + esc(e.error.message));
  expert = e.data;
  $('ogTabs').classList.remove('hide');
  if (admin) $('ogStatsSub').textContent = 'Registre national : tous les géomètres-experts (vue administrateur de l’Ordre). Dossiers valides ; les annulés sont comptés à part.';
  if (!expert) montrerIdentite(); else await pret();
}

function montrerIdentite() {
  ['ogMonter', 'ogMes', 'ogStats', 'ogMoi'].forEach(i => $(i).classList.add('hide'));
  $('ogIdCard').classList.remove('hide');
  if (expert) { $('og_nom').value = expert.expert_nom; $('og_cab').value = expert.expert_cabinet; $('og_region').value = expert.region; $('og_oge').value = expert.numero_oge; $('og_adr').value = expert.adresse; }
}
$('og_nom').addEventListener('input', () => {
  const t = (window.TABLEAU_ORDRE || []).find(x => x[1] === $('og_nom').value.trim().toUpperCase());
  if (t) { $('og_cab').value = t[2]; $('og_region').value = t[0]; }
});
$('ogIdForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = { expert_nom: $('og_nom').value.trim(), expert_cabinet: $('og_cab').value.trim(), region: $('og_region').value.trim(), numero_oge: $('og_oge').value.trim(), adresse: $('og_adr').value.trim() };
  const m = $('ogIdMsg'); m.classList.add('hide');
  if (v.expert_nom.length < 3) { m.textContent = 'Indiquez votre nom.'; m.classList.remove('hide'); return; }
  const r = expert ? await SB.from('ogeci_comptes_experts').update(v).eq('user_id', profil.id).select().single() : await SB.from('ogeci_comptes_experts').insert(v).select().single();
  if (r.error) { m.textContent = r.error.message; m.classList.remove('hide'); return; }
  expert = r.data; $('ogIdCard').classList.add('hide'); await pret();
});
$('ogMoiEdit').addEventListener('click', montrerIdentite);

function remplirCabinet() {
  const set = (id, v, force) => { const el = $(id); if (el && v && (force || !el.value)) el.value = v; };
  set('dt_geometre', expert.expert_nom, true); set('dt_cabinet', expert.expert_cabinet || expert.expert_nom, true);
  set('dt_oge', expert.numero_oge, true); set('dt_cabinetAdr', expert.adresse, true);
  const g = $('dt_geometre'); if (g) { g.readOnly = true; g.title = 'Le signataire est l’expert déclaré pour ce compte.'; }
}

async function pret() {
  $('ogMoi').classList.remove('hide'); $('ogMoiNom').textContent = expert.expert_nom; $('ogMoiCab').textContent = [expert.expert_cabinet, expert.region].filter(Boolean).join(' · ');
  if (!outilCharge) { outilCharge = true; await import('/controle/dt/dt-ui.js?v=8'); }
  remplirCabinet(); setTimeout(remplirCabinet, 300);
  vue(location.hash === '#stats' ? 'stats' : location.hash === '#mes' ? 'mes' : 'monter');
  recevoirOgeci();
}

function vue(v) {
  document.querySelectorAll('#ogTabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('ogMonter').classList.toggle('hide', v !== 'monter'); $('ogMes').classList.toggle('hide', v !== 'mes'); $('ogStats').classList.toggle('hide', v !== 'stats');
  history.replaceState(null, '', v === 'monter' ? location.pathname : '#' + v);
  if (v === 'stats') stats(); if (v === 'mes') $('dtRegReload') && $('dtRegReload').click();
}
document.querySelectorAll('#ogTabs button').forEach(b => b.addEventListener('click', () => { if (expert) vue(b.dataset.v); }));

// ------------------------------------------------------------ lot envoyé depuis la carte OGECI
async function recevoirOgeci() {
  let p = null; try { p = JSON.parse(localStorage.getItem('gp-ogeci-envoi') || 'null'); } catch (e) { p = null; }
  if (!p || !p.dxf || p.outil !== 'dt' || Date.now() - (p.t || 0) > 15 * 60 * 1000) return;
  localStorage.removeItem('gp-ogeci-envoi');
  for (let i = 0; i < 100 && !(window.gpFoncier && window.gpFoncier.dt); i++) await new Promise(r => setTimeout(r, 100));
  const api = window.gpFoncier && window.gpFoncier.dt; if (!api) return;
  await api.charger(new File([p.dxf], p.nom || 'OGECI.dxf', { type: 'application/dxf' }));
  await new Promise(r => setTimeout(r, 60));
  const ok = api.choisir(p.point);
  const set = (id, v) => { const el = $(id); if (el && v && !el.value) el.value = v; };
  set('dt_lot', p.lot); set('dt_ilot', p.ilot); set('dt_lotissement', p.localite);
  remplirCabinet();
  const st = $('dtStatus'); if (st) st.textContent = (ok ? 'Lot ' + (p.lot || '') + (p.ilot ? ', îlot ' + p.ilot : '') + ' reçu de la carte OGECI. ' : 'Plan reçu de la carte OGECI : cliquez sur le lot. ') + (st.textContent || '');
}

// ------------------------------------------------------------ statistiques annuelles
let derniere = [];
const anneeCourante = new Date().getFullYear();
$('ogAnnee').innerHTML = Array.from({ length: anneeCourante - 2025 }, (_, k) => anneeCourante - k).map(a => '<option>' + a + '</option>').join('');
$('ogAnnee').addEventListener('change', stats);
async function stats() {
  const an = +$('ogAnnee').value;
  const r = await SB.rpc('ogeci_dt_stats', { p_annee: an });
  if (r.error) { $('ogKpis').innerHTML = '<p class="msg">' + esc(r.error.message) + '</p>'; return; }
  derniere = r.data || [];
  const tot = derniere.reduce((a, l) => a + Number(l.nb), 0), ann = derniere.reduce((a, l) => a + Number(l.nb_annules), 0);
  const parExpert = new Map();
  for (const l of derniere) { const k = l.expert_nom; const e = parExpert.get(k) || { nom: k, cab: l.expert_cabinet, reg: l.region, mois: Array(12).fill(0), nb: 0, ann: 0, surf: 0 }; e.mois[l.mois - 1] += Number(l.nb); e.nb += Number(l.nb); e.ann += Number(l.nb_annules); e.surf += Number(l.surface); parExpert.set(k, e); }
  const experts = [...parExpert.values()].sort((a, b) => b.nb - a.nb);
  const moi = experts.find(e => e.nom === expert.expert_nom);
  const nbExperts = experts.filter(e => e.nom !== '(autres géomètres-experts)').length;
  const kpi = (v, l) => '<div class="kpi"><strong>' + v + '</strong><span>' + l + '</span></div>';
  $('ogKpis').innerHTML = kpi(tot.toLocaleString('fr-FR'), 'dossiers valides en ' + an) + kpi(ann, 'annulés') +
    (profil.role === 'administrateur' ? kpi(nbExperts, 'géomètres-experts actifs') : kpi(moi ? moi.nb : 0, 'dont les vôtres')) +
    kpi((experts.reduce((a, e) => a + e.surf, 0) / 10000).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' ha', 'surface totale');
  const mois = Array(12).fill(0); derniere.forEach(l => mois[l.mois - 1] += Number(l.nb));
  const max = Math.max(1, ...mois);
  $('ogBars').innerHTML = mois.map((v, k) => '<div style="height:' + (v / max * 100) + '%"><em>' + (v || '') + '</em><span>' + MOIS[k] + '</span></div>').join('');
  $('ogParExpertT').textContent = profil.role === 'administrateur' ? 'Par géomètre-expert' : 'Vos dossiers et ceux de vos confrères';
  $('ogParExpert').innerHTML = experts.length ? '<table class="og"><thead><tr><th>Géomètre-expert</th><th>Cabinet</th><th>Région</th>' + MOIS.map(m => '<th class="n">' + m + '</th>').join('') + '<th class="n">Total</th><th class="n">Annulés</th></tr></thead><tbody>' +
    experts.map(e => '<tr><td><b>' + esc(e.nom) + '</b></td><td>' + esc(e.cab) + '</td><td>' + esc(e.reg) + '</td>' + e.mois.map(v => '<td class="n">' + (v || '') + '</td>').join('') + '<td class="n"><b>' + e.nb + '</b></td><td class="n">' + (e.ann || '') + '</td></tr>').join('') +
    '</tbody><tfoot><tr><td colspan="3"><b>Total national</b></td>' + mois.map(v => '<td class="n"><b>' + (v || '') + '</b></td>').join('') + '<td class="n"><b>' + tot + '</b></td><td class="n">' + (ann || '') + '</td></tr></tfoot></table>'
    : '<p class="muted">Aucun dossier technique en ' + an + '.</p>';
}
$('ogCsv').addEventListener('click', () => {
  const an = $('ogAnnee').value, lignes = [['Expert', 'Cabinet', 'Région', 'Mois', 'Dossiers valides', 'Annulés', 'Surface (m²)']];
  derniere.forEach(l => lignes.push([l.expert_nom, l.expert_cabinet, l.region, l.mois, l.nb, l.nb_annules, l.surface]));
  const csv = '\ufeff' + lignes.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'OGECI_dossiers_techniques_' + an + '.csv'; a.click();
});

demarrer();
