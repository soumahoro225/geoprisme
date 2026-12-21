// OGECI Géofoncier · Dossiers techniques des géomètres-experts (registre national)
// Réutilise l'outil Dossier technique de GéoPrisme (/controle/dt) en l'inscrivant dans le registre national ogeci_dt_registre.
import { initTableau, charger as chargerTableau } from './tableau-bord.js?v=2';
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SB = window.supabase.createClient('https://qcnrrzhopwiizhqpjrwu.supabase.co', 'sb_publishable_X1a443itSvKikmtkcQ7sPA_Fej-nQt7', { auth: { persistSession: true, autoRefreshToken: true } });
window.gpSB = SB;
let profil = null, expert = null, outilCharge = false, TABLEAU = [];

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
  const tb = await SB.from('ogeci_tableau').select('rang,region,geometre,cabinet').eq('actif', true).order('region').order('geometre');
  TABLEAU = tb.data && tb.data.length ? tb.data.map(t => [t.region, t.geometre, t.cabinet]) : (window.TABLEAU_ORDRE || []);
  const regions = [...new Set(TABLEAU.map(t => t[0]))];
  $('og_nom').innerHTML = '<option value="">Choisir dans le tableau de l’Ordre…</option>' + regions.map(r => '<optgroup label="' + esc(r) + '">' + TABLEAU.filter(t => t[0] === r).map(t => '<option value="' + esc(t[1]) + '">' + esc(t[1] + ' · ' + t[2]) + '</option>').join('') + '</optgroup>').join('');
  const e = await SB.from('ogeci_comptes_experts').select('*').eq('user_id', profil.id).maybeSingle();
  if (e.error) return gate('Registre national indisponible : ' + esc(e.error.message));
  expert = e.data;
  $('ogTabs').classList.remove('hide');
  initTableau(SB, profil, expert);
  if (!expert) { const h = location.hash; if (h === '#stats' || h === '#mes') vue(h.slice(1)); else montrerIdentite(); } else await pret();
}

function montrerIdentite() {
  ['ogMonter', 'ogMes', 'ogStats', 'ogMoi'].forEach(i => $(i).classList.add('hide'));
  $('ogIdCard').querySelector('.sub').textContent = 'Pour monter des dossiers techniques, choisissez votre nom dans le tableau de l’Ordre (édition de janvier 2024) : chaque dossier est inscrit au registre national à votre nom. Un nom ne peut être rattaché qu’à un seul compte. Le tableau de bord (onglet Statistiques) reste accessible sans cette déclaration.';
  $('ogIdCard').classList.remove('hide');
  if (expert) { $('og_nom').value = expert.expert_nom; $('og_cab').value = expert.expert_cabinet; $('og_region').value = expert.region; $('og_oge').value = expert.numero_oge; $('og_adr').value = expert.adresse; }
}
$('og_nom').addEventListener('change', () => {
  const t = TABLEAU.find(x => x[1] === $('og_nom').value);
  if (t) { $('og_cab').value = t[2]; $('og_region').value = t[0]; }
});
$('ogIdForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const v = { expert_nom: $('og_nom').value.trim(), expert_cabinet: $('og_cab').value.trim(), region: $('og_region').value.trim(), numero_oge: $('og_oge').value.trim(), adresse: $('og_adr').value.trim() };
  const m = $('ogIdMsg'); m.classList.add('hide');
  if (!v.expert_nom) { m.textContent = 'Choisissez votre nom dans le tableau de l’Ordre.'; m.classList.remove('hide'); return; }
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
  if (!outilCharge) { outilCharge = true; await import('/controle/dt/dt-ui.js?v=9'); }
  remplirCabinet(); setTimeout(remplirCabinet, 300);
  vue(location.hash === '#stats' ? 'stats' : location.hash === '#mes' ? 'mes' : 'monter');
  recevoirOgeci();
}

function vue(v) {
  if (v !== 'stats' && !expert) { document.querySelectorAll('#ogTabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); montrerIdentite(); return; }
  $('ogIdCard').classList.add('hide');
  document.querySelectorAll('#ogTabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $('ogMonter').classList.toggle('hide', v !== 'monter'); $('ogMes').classList.toggle('hide', v !== 'mes'); $('ogStats').classList.toggle('hide', v !== 'stats');
  history.replaceState(null, '', v === 'monter' ? location.pathname : '#' + v);
  if (v === 'stats') chargerTableau(); if (v === 'mes') $('dtRegReload') && $('dtRegReload').click();
}
document.querySelectorAll('#ogTabs button').forEach(b => b.addEventListener('click', () => vue(b.dataset.v)));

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

demarrer();
