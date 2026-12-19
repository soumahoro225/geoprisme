// GéoPrisme – réception d'un lot envoyé depuis OGECI Géofoncier (/ogeci/)
// L'appli OGECI dépose dans le stockage local un petit plan DXF (UTM 30N) et le point du lot ;
// on ouvre Foncier › Dossier technique ou Certificat de localisation, on charge ce plan et on sélectionne le lot.
const KEY = 'gp-ogeci-envoi';
const $ = id => document.getElementById(id);
const pause = ms => new Promise(r => setTimeout(r, ms));

async function recevoir() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { p = null; }
  if (!p || !p.dxf || !p.outil) return;
  if (Date.now() - (p.t || 0) > 15 * 60 * 1000) { localStorage.removeItem(KEY); return; }
  // attendre la connexion et le chargement de l'outil
  for (let i = 0; i < 300; i++) {
    const pret = window.gpFoncier && window.gpFoncier[p.outil] && !$('gate'); // l'écran de connexion est retiré une fois connecté
    const panneau = $('panel-foncier');
    if (pret && panneau && !document.body.classList.contains('dossiers-seul')) break;
    if (document.body.classList.contains('dossiers-seul')) { localStorage.removeItem(KEY); return; }
    await pause(200);
  }
  if (!(window.gpFoncier && window.gpFoncier[p.outil])) return;
  localStorage.removeItem(KEY);
  if (location.hash !== '#foncier') location.hash = '#foncier';
  const onglet = document.querySelector('.subtabs button[data-sub="' + p.outil + '"]');
  if (onglet) onglet.click();
  await pause(80);
  const api = window.gpFoncier[p.outil];
  await api.charger(new File([p.dxf], p.nom || 'OGECI.dxf', { type: 'application/dxf' }));
  await pause(60);
  const ok = api.choisir(p.point);
  const set = (id, v) => { const el = $(id); if (el && v && !el.value) el.value = v; };
  const pre = p.outil === 'dt' ? 'dt_' : 'cl_';
  set(pre + 'lot', p.lot); set(pre + 'ilot', p.ilot);
  if (p.outil === 'dt') set('dt_lotissement', p.localite); else { set('cl_lieu', p.localite); }
  const st = $(p.outil === 'dt' ? 'dtStatus' : 'clStatus');
  if (st) st.textContent = (ok ? 'Lot ' + (p.lot || p.reference || '') + (p.ilot ? ', îlot ' + p.ilot : '') + ' reçu d’OGECI Géofoncier. ' : 'Plan reçu d’OGECI : cliquez sur le lot. ') + (st.textContent || '');
  const carte = $(p.outil === 'dt' ? 'dtFormCard' : 'clFormCard');
  (carte && !carte.classList.contains('hide') ? carte : $(p.outil === 'dt' ? 'dtViewer' : 'clViewer') || document.body).scrollIntoView({ behavior: 'smooth', block: 'start' });
}
recevoir();
