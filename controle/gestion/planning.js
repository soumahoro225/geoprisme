/* GéoPrisme · Planning hebdomadaire : agents × jours (interventions, matériel, absences) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hm = t => t ? String(t).slice(0, 5).replace(':', 'h') : '';
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MOTIF = { conge: 'Congé', maladie: 'Maladie', formation: 'Formation', bureau: 'Travail de bureau', mission: 'Mission hors affaire', autre: 'Autre' };
export { MOTIF };

function lundi(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
function semaineISO(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); }

let debut = lundi(new Date()), cell = null, filtre = '';
try { filtre = localStorage.getItem('gp-plan-agent') || ''; } catch (e) {}

function render() {
  const G = window.gpG; if (!G) return;
  const jours = [...Array(7)].map((_, i) => { const d = new Date(debut); d.setDate(d.getDate() + i); return d; });
  const fin = jours[6], auj = iso(new Date());
  $('plWeek').textContent = (filtre && G.isAdmin() ? G.techName(filtre) + ' · ' : '') + 'Semaine ' + semaineISO(debut) + ' · du ' + debut.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) + ' au ' + fin.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const actifs = G.team.filter(p => p.actif !== false), sel = $('plAgent');
  if (G.isAdmin()) {
    const opts = '<option value="">Tous les agents</option>' + actifs.map(p => '<option value="' + esc(p.id) + '">' + esc(p.nom || '—') + '</option>').join('');
    if (sel.dataset.o !== opts) { sel.innerHTML = opts; sel.dataset.o = opts; sel.value = actifs.some(p => p.id === filtre) ? filtre : ''; }
  }
  if (filtre && !actifs.some(p => p.id === filtre)) filtre = '';
  const agents = G.isAdmin() ? actifs.filter(p => !filtre || p.id === filtre) : G.team.filter(p => p.id === G.me.id);
  const ivs = G.interv.filter(i => i.statut !== 'annulee' && i.jour >= iso(debut) && i.jour <= iso(fin));
  const abs = G.absences.filter(a => a.au >= iso(debut) && a.du <= iso(fin));
  let h = '<table class="plg"><thead><tr><th style="width:150px">Agent</th>' + jours.map((d, k) => '<th class="' + (iso(d) === auj ? 'td' : '') + '">' + JOURS[k] + '<br><span class="muted" style="font-weight:400">' + d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + '</span></th>').join('') + '</tr></thead><tbody>';
  const stats = [];
  for (const a of agents) {
    let nIv = 0, nAbs = 0, nTer = 0;
    h += '<tr><td class="ag">' + esc(a.nom || '—') + (a.initiales ? '<br><span class="muted" style="font-weight:400">' + esc(a.initiales) + '</span>' : '') + '</td>';
    jours.forEach((d, k) => {
      const j = iso(d);
      let c = '';
      for (const b of abs.filter(b => b.agent_id === a.id && b.du <= j && b.au >= j)) { nAbs++; c += '<span class="chip abs">' + esc(MOTIF[b.motif]) + (b.notes ? '<br><span class="muted">' + esc(b.notes) + '</span>' : '') + (G.isAdmin() ? ' <a href="#" data-abs="' + b.id + '" class="noprint" style="font-size:12px">retirer</a>' : '') + '</span>'; }
      for (const i of ivs.filter(i => i.agent_id === a.id && i.jour === j)) {
        nIv++; if (i.lieu !== 'bureau') nTer++;
        const dos = G.dossiers.find(x => x.id === i.dossier_id), mats = G.matOf(i.id);
        c += '<span class="chip ' + (i.statut === 'realisee' ? 'ok' : i.lieu === 'bureau' ? 'bur' : '') + '" data-dos="' + i.dossier_id + '" tabindex="0" title="Ouvrir l’affaire">' + '<strong>' + esc([hm(i.heure_debut), hm(i.heure_fin)].filter(Boolean).join('–') || 'Journée') + '</strong> ' + esc(dos ? G.refTxt(dos) : '') + '<br>' + (i.lieu === 'bureau' ? 'Bureau' : 'Terrain') + (i.adresse ? ' · ' + esc(i.adresse) : '') + (dos ? '<br><span class="muted">' + esc(dos.client_nom) + '</span>' : '') + (mats.length ? '<br>🧰 ' + mats.map(m => esc(m.code)).join(', ') : '') + (i.statut === 'realisee' ? '<br>✔ Réalisée' : '') + '</span>';
      }
      h += '<td class="' + (k >= 5 ? 'we' : '') + '">' + c + '<button type="button" class="plus noprint" data-ag="' + a.id + '" data-j="' + j + '" aria-label="Planifier pour ' + esc(a.nom) + ' le ' + d.toLocaleDateString('fr-FR') + '">+</button></td>';
    });
    h += '</tr>'; stats.push([a, nIv, nTer, nAbs]);
  }
  h += '</tbody></table>';
  $('plGrid').innerHTML = agents.length ? h : '<p class="muted">Aucun agent.</p>';
  const tot = stats.reduce((s, x) => s + x[1], 0);
  $('plKpi').innerHTML = '<div class="kpi"><strong>' + tot + '</strong><span>Interventions de la semaine</span></div>' + stats.filter(x => G.isAdmin() && !filtre).map(x => '<div class="kpi"><strong>' + x[1] + '</strong><span>' + esc(x[0].nom) + ' · ' + x[2] + ' terrain' + (x[3] ? ' · ' + x[3] + ' j. absent' : '') + '</span></div>').join('');
  $('plGrid').querySelectorAll('[data-dos]').forEach(el => { const go = () => G.openDossier(+el.dataset.dos); el.addEventListener('click', go); el.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
  $('plGrid').querySelectorAll('.plus').forEach(b => b.addEventListener('click', () => ouvrir(b.dataset.ag, b.dataset.j)));
  $('plGrid').querySelectorAll('[data-abs]').forEach(l => l.addEventListener('click', async e => {
    e.preventDefault(); const r = await window.gpSB.from('absences').delete().eq('id', +l.dataset.abs);
    G.toast(r.error ? 'Suppression refusée.' : 'Absence retirée.'); if (!r.error) G.reload();
  }));
}

function type() { return document.querySelector('input[name=plType]:checked').value; }
function bascule() { $('plIv').classList.toggle('hide', type() !== 'iv'); $('plAbs').classList.toggle('hide', type() !== 'abs'); }
function ouvrir(agentId, jour) {
  const G = window.gpG; cell = { agentId, jour };
  $('plDT').textContent = 'Planifier pour ' + G.techName(agentId);
  $('plDSub').textContent = new Date(jour + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const ouvertes = G.dossiers.filter(d => d.statut !== 'livre' && d.statut !== 'annule');
  $('plAff').innerHTML = '<option value="">— Choisir l’affaire —</option>' + ouvertes.map(d => '<option value="' + d.id + '">' + esc(G.refTxt(d) + ' · ' + d.client_nom + (d.objet ? ' · ' + d.objet : '')) + '</option>').join('');
  $('plAdr').value = ''; $('plCons').value = ''; $('plFin').value = ''; $('plErr').textContent = '';
  $('plDu').value = jour; $('plAu').value = jour; $('plNotes').value = '';
  $('plMat').innerHTML = ''; G.matPick($('plMat'), jour);
  bascule(); $('plDlg').classList.remove('hide'); $('plAff').focus();
}
$('plAff').addEventListener('change', () => { const d = window.gpG.dossiers.find(x => x.id === +$('plAff').value); if (d) $('plAdr').value = d.adresse_site || [d.quartier, d.commune].filter(Boolean).join(', '); });
document.querySelectorAll('input[name=plType]').forEach(r => r.addEventListener('change', bascule));
$('plCancel').addEventListener('click', () => $('plDlg').classList.add('hide'));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('plDlg').classList.add('hide'); });
$('plForm').addEventListener('submit', async e => {
  e.preventDefault(); const G = window.gpG; $('plErr').textContent = '';
  if (type() === 'iv') {
    const did = +$('plAff').value; if (!did) { $('plErr').textContent = 'Choisissez l’affaire.'; return; }
    const v = { dossier_id: did, agent_id: cell.agentId, jour: cell.jour, heure_debut: $('plDeb').value || null, heure_fin: $('plFin').value || null, lieu: $('plLieu').value, adresse: $('plAdr').value.trim(), consignes: $('plCons').value.trim() };
    const mats = [...$('plMat').querySelectorAll('input:checked')].map(c => c.value);
    const r = await G.planifier(v, mats);
    if (r.error) { $('plErr').textContent = 'Refusé : ' + r.error; return; }
    G.toast(r.errs.length ? 'Planifié, mais : ' + r.errs.join(' ') : 'Intervention planifiée.');
  } else {
    const v = { agent_id: cell.agentId, du: $('plDu').value, au: $('plAu').value, motif: $('plMotif').value, notes: $('plNotes').value.trim() };
    if (!v.du || !v.au || v.au < v.du) { $('plErr').textContent = 'Vérifiez les dates.'; return; }
    const r = await window.gpSB.from('absences').insert(v);
    if (r.error) { $('plErr').textContent = 'Refusé : ' + r.error.message; return; }
    G.toast('Absence enregistrée.');
  }
  $('plDlg').classList.add('hide'); G.reload();
});
$('plPrev').addEventListener('click', () => { debut.setDate(debut.getDate() - 7); render(); });
$('plNext').addEventListener('click', () => { debut.setDate(debut.getDate() + 7); render(); });
$('plToday').addEventListener('click', () => { debut = lundi(new Date()); render(); });
$('plAgent').addEventListener('change', () => { filtre = $('plAgent').value; try { localStorage.setItem('gp-plan-agent', filtre); } catch (e) {} render(); });
$('plPrint').addEventListener('click', () => window.print());
addEventListener('gp-data', render);
if (window.gpG) render();
