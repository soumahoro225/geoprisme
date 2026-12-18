/* GéoPrisme · Sécurité : alertes, règles, journal des connexions, sauvegarde (admin) */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dtfr = d => { const x = new Date(d); return x.toLocaleDateString('fr-FR') + ' ' + x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };
const EV = { connexion: ['Connexion', 'ok'], ouverture: ['Ouverture', 'na'], deconnexion: ['Déconnexion', 'na'], inactivite: ['Inactivité', 'warn'], echec: ['Mot de passe erroné', 'ko'], mdp_change: ['Mot de passe changé', 'info'] };
const sb = () => window.gpSB;
let journal = [], alertes = [];

async function charger() {
  const G = window.gpG; if (!G || !G.isAdmin() || !sb()) return;
  const [a, j, p] = await Promise.all([sb().from('alertes').select('*').order('le', { ascending: false }).limit(100), sb().from('connexions').select('*').order('le', { ascending: false }).limit(500), sb().from('parametres').select('*')]);
  if (a.error) { $('seAlertes').innerHTML = '<p class="msg">Module indisponible : exécutez le script « gestion étape 5 » dans Supabase.</p>'; return; }
  alertes = a.data || []; journal = j.data || [];
  const P = Object.fromEntries((p.data || []).map(x => [x.cle, x.valeur]));
  $('seInact').value = P.inactivite_min || 30; $('seSeuil').value = P.seuil_echecs || 5; $('seDuree').value = P.duree_mdp_jours || 90; $('seLong').value = P.longueur_mdp || 10;
  const nv = alertes.filter(x => !x.vue).length;
  $('secBanner').classList.toggle('hide', !nv);
  $('secBanner').textContent = nv ? '⚠ ' + nv + ' alerte' + (nv > 1 ? 's' : '') + ' de sécurité non vue' + (nv > 1 ? 's' : '') + ' : ' + alertes.find(x => !x.vue).message + ' Cliquez pour voir.' : '';
  rendre();
}
function rendre() {
  $('seAlertes').innerHTML = alertes.length ? '<table class="stack"><thead><tr><th>Date</th><th>Alerte</th><th></th></tr></thead><tbody>' + alertes.map(x => '<tr' + (x.vue ? '' : ' style="background:#fbe7e6"') + '><td>' + dtfr(x.le) + '</td><td>' + esc(x.message) + '</td><td>' + (x.vue ? '<span class="muted">Vue</span>' : '<button class="btn small sec" type="button" data-vu="' + x.id + '">Marquer comme vue</button>') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune alerte.</p>';
  $('seAlertes').querySelectorAll('[data-vu]').forEach(b => b.addEventListener('click', async () => { await sb().from('alertes').update({ vue: true }).eq('id', +b.dataset.vu); charger(); }));
  const q = $('seQ').value.trim().toLowerCase(), ev = $('seEv').value;
  const rows = journal.filter(x => (!ev || x.evenement === ev) && (!q || [x.email, x.ip, x.appareil].join(' ').toLowerCase().includes(q)));
  const nom = x => { const G = window.gpG, p = x.user_id && G.team.find(t => t.id === x.user_id); return p ? esc(p.nom) + '<br><span class="muted">' + esc(x.email) + '</span>' : esc(x.email || '—'); };
  $('seJournal').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Date et heure</th><th>Utilisateur</th><th>Événement</th><th>Appareil</th><th>Adresse IP</th></tr></thead><tbody>' + rows.map(x => '<tr><td>' + dtfr(x.le) + '</td><td>' + nom(x) + '</td><td><span class="pill ' + (EV[x.evenement] || ['', 'na'])[1] + '">' + esc((EV[x.evenement] || [x.evenement])[0]) + '</span></td><td>' + esc(x.appareil) + '</td><td>' + esc(x.ip || '—') + '</td></tr>').join('') + '</tbody></table>' : '<p class="muted">Aucun événement.</p>';
}
$('seQ').addEventListener('input', rendre);
$('seEv').addEventListener('change', rendre);
$('secBanner').addEventListener('click', () => { const b = document.querySelector('.subtabs [data-sub=secu]'); if (b) b.click(); });
$('seAllSeen').addEventListener('click', async () => { const ids = alertes.filter(x => !x.vue).map(x => x.id); if (ids.length) await sb().from('alertes').update({ vue: true }).in('id', ids); charger(); });
$('seForm').addEventListener('submit', async e => {
  e.preventDefault();
  const v = { inactivite_min: $('seInact').value, seuil_echecs: $('seSeuil').value, duree_mdp_jours: $('seDuree').value, longueur_mdp: $('seLong').value };
  if (Object.values(v).some(x => !(+x > 0))) { window.gpG.toast('Valeurs invalides.'); return; }
  const r = await sb().from('parametres').upsert(Object.entries(v).map(([cle, valeur]) => ({ cle, valeur: String(+valeur) })));
  window.gpG.toast(r.error ? 'Enregistrement refusé : ' + r.error.message : 'Règles enregistrées. Elles s’appliquent à la prochaine ouverture de l’espace.');
});

// ---------- sauvegarde ----------
const TABLES = ['profils', 'clients', 'dossiers', 'taches', 'journal', 'interventions', 'materiel', 'intervention_materiel', 'absences', 'documents', 'document_versions', 'pointages', 'pointage_temps', 'pointage_depenses', 'locations', 'location_lignes', 'impressions', 'impression_lignes', 'tarifs_impression', 'devis', 'devis_lignes', 'factures', 'facture_lignes', 'paiements', 'relances', 'procedure_modeles', 'procedures', 'procedure_etapes', 'procedure_pieces', 'comptes', 'ecritures', 'ecriture_lignes', 'fournisseurs', 'categories_achat', 'achats', 'achat_paiements', 'ecad_localites', 'ecad_couches', 'parametres', 'connexions', 'alertes'];
function csv(rows) {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = v => { if (v == null) return ''; const s = typeof v === 'object' ? JSON.stringify(v) : String(v); return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '\ufeff' + cols.join(';') + '\r\n' + rows.map(r => cols.map(c => cell(r[c])).join(';')).join('\r\n');
}
async function jszip() { if (!window.JSZip) await new Promise((ok, ko) => { const s = document.createElement('script'); s.src = new URL('../dt/vendor/jszip.min.js', import.meta.url).href; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); return window.JSZip; }
$('seExport').addEventListener('click', async () => {
  const btn = $('seExport'), st = $('seExpSt'); btn.disabled = true;
  const out = {}, cpt = {};
  try {
    for (const t of TABLES) {
      st.textContent = 'Lecture de « ' + t + ' »…';
      let rows = [], from = 0;
      for (;;) {
        const r = await sb().from(t).select('*').range(from, from + 999);
        if (r.error) { rows = null; break; }
        rows = rows.concat(r.data || []); if (!r.data || r.data.length < 1000) break; from += 1000;
      }
      if (rows) { if (t === 'document_versions') rows.forEach(x => delete x.recherche); out[t] = rows; cpt[t] = rows.length; }
    }
    st.textContent = 'Compression…';
    const Z = await jszip(), z = new Z(), d = new Date(), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '_' + String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0');
    z.file('sauvegarde_' + stamp + '.json', JSON.stringify({ date: d.toISOString(), tables: out }, null, 1));
    for (const [t, rows] of Object.entries(out)) if (rows.length) z.file('csv/' + t + '.csv', csv(rows));
    z.file('LISEZMOI.txt', 'Sauvegarde GéoPrisme du ' + d.toLocaleString('fr-FR') + '\r\n\r\n' + Object.entries(cpt).map(([t, n]) => t + ' : ' + n + ' ligne(s)').join('\r\n') + '\r\n\r\nLes fichiers des documents (GED) restent dans le stockage Supabase et ne sont pas inclus.\r\n');
    const blob = await z.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = 'geoprisme_sauvegarde_' + stamp + '.zip'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    st.textContent = 'Sauvegarde téléchargée : ' + Object.values(cpt).reduce((s, n) => s + n, 0) + ' lignes dans ' + Object.keys(cpt).length + ' tables.';
  } catch (err) { st.textContent = 'Échec : ' + err.message; }
  btn.disabled = false;
});

addEventListener('gp-data', charger);
if (window.gpG) charger();
