/* GéoPrisme Contrôle · connexion par compte et gestion des dossiers (Supabase) */
(function () {
  'use strict';
  var SB_URL = 'https://qcnrrzhopwiizhqpjrwu.supabase.co';
  var SB_KEY = 'sb_publishable_X1a443itSvKikmtkcQ7sPA_Fej-nQt7';
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function dfr(d) { if (!d) return '—'; var p = String(d).slice(0, 10).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : esc(d); }
  function dtfr(d) { if (!d) return ''; var x = new Date(d); return x.toLocaleDateString('fr-FR') + ' ' + x.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }

  var PRESTA = { topographie: 'Topographie', foncier: 'Foncier', sig: 'SIG', photogrammetrie: 'Photogrammétrie', copropriete: 'Étude de copropriété', impression: 'Impression', autre: 'Autre' };
  var STATUT = { preparation: 'Préparation', terrain: 'Terrain', traitement: 'Traitement', controle: 'Contrôle qualité', livre: 'Livré', annule: 'Annulé' };
  var STATUT_CLS = { preparation: 'na', terrain: 'warn', traitement: 'warn', controle: 'warn', livre: 'ok', annule: 'ko' };
  var MODELES = {
    topographie: ['Devis validé par le client', 'Plans existants et coordonnées des bornes connues récupérés', 'Système de coordonnées du chantier défini', 'GNSS prêt : batteries, base, mobile, carnet', 'Niveau, mire et trépieds vérifiés', 'Rendez-vous et accès au site confirmés avec le client', 'Fiche de terrain et codification préparées'],
    foncier: ['Devis validé par le client', 'Pièces foncières du client collectées (lettre d\u2019attribution, attestation, ACD…)', 'Copie de la pièce d\u2019identité du client', 'Plan de lotissement ou extrait cadastral récupéré', 'Coordonnées des bornes voisines récupérées', 'Géomètre-expert partenaire informé', 'Riverains convoqués si bornage contradictoire', 'GNSS prêt'],
    sig: ['Devis validé par le client', 'Données sources reçues', 'Système de coordonnées et modèle de données définis', 'Format de livraison confirmé', 'Planning de livraison fixé'],
    photogrammetrie: ['Devis validé par le client', 'Autorisation de vol et zone vérifiées', 'Météo du jour de vol vérifiée', 'Batteries du drone et cartes mémoire prêtes', 'Plan de vol préparé (recouvrement, GSD)', 'Points de calage et de contrôle à poser repérés', 'GNSS prêt'],
    copropriete: ['Devis validé par le client', 'Plans de l\u2019immeuble récupérés', 'Liste des lots et des propriétaires', 'Accès aux locaux organisé', 'Règle de mesure des surfaces confirmée', 'Clé de répartition confirmée avec le notaire'],
    impression: ['Fichiers reçus (PDF)', 'Formats, couleur et nombre d\u2019exemplaires confirmés', 'Adresse de retrait ou de livraison confirmée', 'Paiement reçu'],
    autre: ['Besoin du client précisé', 'Devis validé par le client']
  };

  var sb = null, me = null, team = [], dossiers = [], cur = null, filt = { q: '', statut: '', tech: '' };

  // ---------- login ----------
  function gateMsg(t) { $('gErr').textContent = t; }
  function init() {
    if (!window.supabase || !window.supabase.createClient) { gateMsg('Connexion indisponible : vérifiez votre accès à Internet puis rechargez la page.'); return; }
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (r) { if (r.data && r.data.session) enter(r.data.session.user); });
    $('gateForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('gBtn'); btn.disabled = true; btn.textContent = 'Connexion…'; gateMsg('');
      sb.auth.signInWithPassword({ email: $('gUser').value.trim(), password: $('gPass').value }).then(function (r) {
        btn.disabled = false; btn.textContent = 'Se connecter'; $('gPass').value = '';
        if (r.error) { gateMsg(/invalid/i.test(r.error.message) ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible : ' + r.error.message); return; }
        enter(r.data.user);
      });
    });
    $('btnLogout').addEventListener('click', function () { sb.auth.signOut().then(function () { location.reload(); }); });
    $('gForgot').addEventListener('click', function () {
      var em = $('gUser').value.trim(); if (!em) { gateMsg('Saisissez d\u2019abord votre e-mail, puis cliquez à nouveau.'); return; }
      sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname }).then(function (r) { gateMsg(r.error ? 'Envoi impossible : ' + r.error.message : 'Si ce compte existe, un e-mail de réinitialisation vient d\u2019être envoyé.'); });
    });
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') openPwd(true); });
  }
  function enter(user) {
    sb.from('profils').select('*').eq('id', user.id).single().then(function (r) {
      me = r.data || { id: user.id, nom: user.email, role: 'technicien' };
      if (me.actif === false) { gateMsg('Ce compte est désactivé. Contactez la direction.'); sb.auth.signOut(); return; }
      var g = $('gate'); if (g) g.remove();
      $('who').textContent = (me.nom || user.email) + (me.role === 'admin' ? ' · admin' : '');
      $('userBox').classList.remove('hide');
      document.body.classList.toggle('is-admin', me.role === 'admin');
      document.body.classList.toggle('dossiers-seul', me.role !== 'admin' && me.outils_metier === false);
      var sansDos = me.role !== 'admin' && me.acces_dossiers === false;
      document.body.classList.toggle('sans-dossiers', sansDos && me.outils_metier !== false);
      dispatchEvent(new Event('gp-acces'));
      window.gpSB = sb; window.gpMe = me; dispatchEvent(new Event('gp-session'));
      if (sansDos && me.outils_metier === false) { document.querySelector('main').innerHTML = '<p class="msg" style="margin:40px auto;max-width:600px">Aucun accès n\u2019est encore ouvert pour ce compte. Contactez la direction.</p>'; return; }
      if (sansDos) return;
      loadAll();
    });
  }

  // ---------- data ----------
  function loadAll() {
    Promise.all([sb.from('profils').select('*').order('nom'), sb.from('dossiers').select('*').order('id', { ascending: false })]).then(function (rs) {
      team = rs[0].data || []; dossiers = rs[1].data || [];
      if (rs[1].error) { $('dList').innerHTML = '<p class="msg">Lecture des dossiers impossible : ' + esc(rs[1].error.message) + '</p>'; return; }
      renderFilters(); renderList(); renderTeam();
      if (cur) { var c = dossiers.filter(function (d) { return d.id === cur; })[0]; if (c) openDossier(c.id); }
    });
  }
  function techName(id) { var t = team.filter(function (p) { return p.id === id; })[0]; return t ? (t.nom || '—') : '—'; }
  function journal(did, msg) { return sb.from('journal').insert({ dossier_id: did, message: msg, auteur: me.id }); }

  // ---------- list ----------
  function renderFilters() {
    var ts = $('fTech'), v = ts.value;
    ts.innerHTML = '<option value="">Tous les techniciens</option>' + team.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.nom || p.id) + '</option>'; }).join('');
    ts.value = v;
    $('fTechWrap').classList.toggle('hide', me.role !== 'admin');
  }
  function renderList() {
    var q = filt.q.toLowerCase();
    var rows = dossiers.filter(function (d) {
      if (filt.statut === 'encours' && (d.statut === 'livre' || d.statut === 'annule')) return false;
      if (filt.statut && filt.statut !== 'encours' && d.statut !== filt.statut) return false;
      if (filt.tech && d.technicien_id !== filt.tech) return false;
      if (q && (d.numero + ' ' + d.client_nom + ' ' + d.commune + ' ' + d.quartier + ' ' + d.objet).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var counts = {}; dossiers.forEach(function (d) { counts[d.statut] = (counts[d.statut] || 0) + 1; });
    $('dKpi').innerHTML = ['preparation', 'terrain', 'traitement', 'controle', 'livre'].map(function (s) { return '<div class="kpi"><strong>' + (counts[s] || 0) + '</strong><span>' + STATUT[s] + '</span></div>'; }).join('');
    if (!rows.length) { $('dList').innerHTML = '<p class="muted" style="margin:8px 0">' + (dossiers.length ? 'Aucun dossier ne correspond aux filtres.' : (me.role === 'admin' ? 'Aucun dossier pour l\u2019instant. Créez le premier avec « Nouveau dossier ».' : 'Aucun dossier ne vous est attribué pour l\u2019instant.')) + '</p>'; return; }
    $('dList').innerHTML = '<table class="stack"><thead><tr><th>N°</th><th>Prestation</th><th>Client</th><th>Lieu</th><th>Technicien</th><th>Date prévue</th><th>Statut</th></tr></thead><tbody>' + rows.map(function (d) {
      return '<tr class="dRow" data-id="' + d.id + '" tabindex="0"><td><strong>' + esc(d.numero) + '</strong>' + (d.priorite === 'urgente' ? ' <span class="pill ko">Urgent</span>' : '') + '</td><td>' + esc(PRESTA[d.prestation] || d.prestation) + '<br><span class="muted">' + esc(d.objet) + '</span></td><td>' + esc(d.client_nom) + '</td><td>' + esc([d.commune, d.quartier].filter(Boolean).join(', ')) + '</td><td>' + esc(techName(d.technicien_id)) + '</td><td>' + dfr(d.date_prevue) + '</td><td><span class="pill ' + STATUT_CLS[d.statut] + '">' + STATUT[d.statut] + '</span></td></tr>';
    }).join('') + '</tbody></table>';
    Array.prototype.forEach.call(document.querySelectorAll('.dRow'), function (tr) {
      tr.addEventListener('click', function () { openDossier(+tr.dataset.id); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') openDossier(+tr.dataset.id); });
    });
  }

  // ---------- new / edit form ----------
  function techOptions(sel) { return '<option value="">— Non attribué —</option>' + team.filter(function (p) { return p.actif !== false; }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.nom || p.id) + (p.role === 'admin' ? ' (admin)' : '') + '</option>'; }).join(''); }
  function openForm(d) {
    d = d || {};
    $('fmTitle').textContent = d.id ? 'Modifier le dossier ' + d.numero : 'Nouveau dossier';
    $('fmId').value = d.id || '';
    $('fmPresta').value = d.prestation || 'topographie'; $('fmPresta').disabled = !!d.id;
    $('fmObjet').value = d.objet || ''; $('fmClient').value = d.client_nom || ''; $('fmTel').value = d.client_tel || ''; $('fmMail').value = d.client_email || '';
    $('fmCommune').value = d.commune || ''; $('fmQuartier').value = d.quartier || ''; $('fmLoc').value = d.localisation || '';
    $('fmDate').value = d.date_prevue || ''; $('fmPrio').value = d.priorite || 'normale'; $('fmNotes').value = d.notes || '';
    $('fmTech').innerHTML = techOptions(d.technicien_id);
    $('fmErr').textContent = '';
    $('formPanel').classList.remove('hide'); $('detailPanel').classList.add('hide');
    $('formPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('fmObjet').focus();
  }
  function submitForm(e) {
    e.preventDefault();
    var id = $('fmId').value, oldD = id ? dossiers.filter(function (x) { return x.id === +id; })[0] : null;
    var v = { objet: $('fmObjet').value.trim(), client_nom: $('fmClient').value.trim(), client_tel: $('fmTel').value.trim(), client_email: $('fmMail').value.trim(), commune: $('fmCommune').value.trim(), quartier: $('fmQuartier').value.trim(), localisation: $('fmLoc').value.trim(), date_prevue: $('fmDate').value || null, technicien_id: $('fmTech').value || null, priorite: $('fmPrio').value, notes: $('fmNotes').value.trim() };
    if (!v.client_nom) { $('fmErr').textContent = 'Indiquez au moins le nom du client.'; return; }
    var btn = $('fmSave'); btn.disabled = true;
    if (!id) {
      v.prestation = $('fmPresta').value;
      sb.from('dossiers').insert(v).select().single().then(function (r) {
        btn.disabled = false;
        if (r.error) { $('fmErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
        var d = r.data, tasks = (MODELES[d.prestation] || MODELES.autre).map(function (l, i) { return { dossier_id: d.id, libelle: l, ordre: i }; });
        sb.from('taches').insert(tasks).then(function () {
          journal(d.id, 'Dossier créé' + (d.technicien_id ? ' et attribué à ' + techName(d.technicien_id) : '') + '.').then(function () {
            $('formPanel').classList.add('hide'); cur = d.id; toast('Dossier ' + d.numero + ' créé.'); loadAll();
          });
        });
      });
    } else {
      sb.from('dossiers').update(v).eq('id', +id).select().single().then(function (r) {
        btn.disabled = false;
        if (r.error) { $('fmErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
        var msg = 'Fiche du dossier modifiée.';
        if (oldD && oldD.technicien_id !== v.technicien_id) msg = 'Dossier réattribué à ' + techName(v.technicien_id) + '.';
        journal(+id, msg).then(function () { $('formPanel').classList.add('hide'); cur = +id; loadAll(); });
      });
    }
  }

  // ---------- detail ----------
  function openDossier(id) {
    var d = dossiers.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    cur = id;
    var admin = me.role === 'admin';
    var loc = d.localisation, locHtml = '—';
    if (loc) { locHtml = /^https:\/\//.test(loc) ? '<a href="' + esc(loc) + '" target="_blank" rel="noopener">Ouvrir la localisation</a>' : (/^-?\d+(\.\d+)?\s*[,; ]\s*-?\d+(\.\d+)?$/.test(loc) ? '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc.replace(/[; ]+/, ',')) + '" target="_blank" rel="noopener">' + esc(loc) + '</a>' : esc(loc)); }
    $('dtTitle').textContent = d.numero + ' · ' + (PRESTA[d.prestation] || d.prestation);
    $('dtInfo').innerHTML = [['Objet', esc(d.objet) || '—'], ['Client', esc(d.client_nom)], ['Téléphone', esc(d.client_tel) || '—'], ['E-mail', esc(d.client_email) || '—'], ['Lieu', esc([d.commune, d.quartier].filter(Boolean).join(', ')) || '—'], ['Localisation', locHtml], ['Ouvert le', dfr(d.date_ouverture)], ['Date prévue', dfr(d.date_prevue)], ['Technicien', esc(techName(d.technicien_id))], ['Priorité', d.priorite === 'urgente' ? '<span class="pill ko">Urgente</span>' : 'Normale'], ['Notes', esc(d.notes) || '—']].map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('');
    $('dtStatut').innerHTML = Object.keys(STATUT).map(function (s) { return '<option value="' + s + '"' + (s === d.statut ? ' selected' : '') + '>' + STATUT[s] + '</option>'; }).join('');
    $('dtEdit').classList.toggle('hide', !admin); $('dtDel').classList.toggle('hide', !admin);
    $('detailPanel').classList.remove('hide'); $('formPanel').classList.add('hide');
    $('dtTasks').innerHTML = '<p class="muted">Chargement…</p>'; $('dtLog').innerHTML = '';
    Promise.all([sb.from('taches').select('*').eq('dossier_id', id).order('ordre'), sb.from('journal').select('*').eq('dossier_id', id).order('cree_le', { ascending: false })]).then(function (rs) {
      var ts = rs[0].data || [], js = rs[1].data || [], done = ts.filter(function (t) { return t.fait; }).length;
      $('dtProg').textContent = done + ' / ' + ts.length + ' fait' + (done > 1 ? 's' : '');
      $('dtTasks').innerHTML = ts.length ? ts.map(function (t) { return '<label class="task"><input type="checkbox" data-t="' + t.id + '"' + (t.fait ? ' checked' : '') + '> <span>' + esc(t.libelle) + '</span></label>'; }).join('') : '<p class="muted">Aucune tâche.</p>';
      Array.prototype.forEach.call($('dtTasks').querySelectorAll('input'), function (cb) {
        cb.addEventListener('change', function () {
          var t = ts.filter(function (x) { return x.id === +cb.dataset.t; })[0];
          sb.from('taches').update({ fait: cb.checked }).eq('id', t.id).then(function (r) { if (r.error) { cb.checked = !cb.checked; toast('Modification refusée.'); return; } journal(id, (cb.checked ? 'Fait : ' : 'Décoché : ') + t.libelle).then(function () { openDossier(id); }); });
        });
      });
      $('dtLog').innerHTML = js.length ? js.map(function (j) { return '<li><span class="muted">' + dtfr(j.cree_le) + ' · ' + esc(techName(j.auteur)) + '</span><br>' + esc(j.message) + '</li>'; }).join('') : '<li class="muted">Aucune entrée.</li>';
    });
    $('detailPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function changeStatut() {
    var d = dossiers.filter(function (x) { return x.id === cur; })[0], s = $('dtStatut').value; if (!d || s === d.statut) return;
    var before = d.statut;
    sb.from('dossiers').update({ statut: s }).eq('id', cur).then(function (r) {
      if (r.error) { toast('Changement refusé : ' + r.error.message); $('dtStatut').value = before; return; }
      journal(cur, 'Statut : ' + STATUT[before] + ' → ' + STATUT[s] + '.').then(loadAll);
    });
  }
  function addNote(e) {
    e.preventDefault(); var t = $('dtNote').value.trim(); if (!t) return;
    journal(cur, t).then(function (r) { if (r.error) { toast('Note refusée.'); return; } $('dtNote').value = ''; openDossier(cur); });
  }
  function toControl() {
    var d = dossiers.filter(function (x) { return x.id === cur; })[0]; if (!d) return;
    $('dDossier').value = d.numero; $('dClient').value = d.client_nom; $('dChantier').value = [d.commune, d.quartier].filter(Boolean).join(', ');
    var t = team.filter(function (p) { return p.id === d.technicien_id; })[0]; if (t) $('dTech').value = t.initiales || t.nom || '';
    if (me) $('dCtrl').value = me.initiales || me.nom || '';
    location.hash = '#topographie';
    var au = document.querySelector('.subtabs [data-sub=audit]'); if (au) au.click();
  }

  // ---------- delete (in-page dialog) ----------
  function askDelete() {
    var d = dossiers.filter(function (x) { return x.id === cur; })[0]; if (!d) return;
    $('dlgText').textContent = 'Supprimer définitivement le dossier ' + d.numero + ' (' + d.client_nom + '), sa liste de préparation et son journal ? Cette action est irréversible. Pour garder une trace, préférez le statut « Annulé ».';
    $('dlg').classList.remove('hide'); $('dlgNo').focus();
  }
  function doDelete() {
    sb.from('dossiers').delete().eq('id', cur).then(function (r) {
      $('dlg').classList.add('hide');
      if (r.error) { toast('Suppression refusée : ' + r.error.message); return; }
      cur = null; $('detailPanel').classList.add('hide'); toast('Dossier supprimé.'); loadAll();
    });
  }

  // ---------- team ----------
  function renderTeam() {
    var box = $('teamCard'); box.classList.toggle('hide', me.role !== 'admin'); if (me.role !== 'admin') return;
    $('teamList').innerHTML = '<table class="stack"><thead><tr><th>Nom</th><th>Initiales</th><th>Rôle</th><th>Actif</th><th>Dossiers</th><th>Outils métier</th><th>Dossiers en cours</th></tr></thead><tbody>' + team.map(function (p) {
      var n = dossiers.filter(function (d) { return d.technicien_id === p.id && d.statut !== 'livre' && d.statut !== 'annule'; }).length;
      return '<tr><td><input type="text" data-p="' + esc(p.id) + '" data-f="nom" value="' + esc(p.nom) + '" aria-label="Nom"></td><td><input type="text" data-p="' + esc(p.id) + '" data-f="initiales" value="' + esc(p.initiales) + '" aria-label="Initiales" style="max-width:90px"></td><td><select data-p="' + esc(p.id) + '" data-f="role" aria-label="Rôle"' + (p.id === me.id ? ' disabled' : '') + '><option value="technicien"' + (p.role === 'technicien' ? ' selected' : '') + '>Technicien</option><option value="admin"' + (p.role === 'admin' ? ' selected' : '') + '>Admin</option></select></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="actif"' + (p.actif !== false ? ' checked' : '') + (p.id === me.id ? ' disabled' : '') + ' aria-label="Actif"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="acces_dossiers"' + (p.acces_dossiers !== false ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin voit toujours tous les onglets"' : '') + ' aria-label="Accès aux dossiers"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="outils_metier"' + (p.outils_metier !== false ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin voit toujours tous les onglets"' : '') + ' aria-label="Outils métier"></td><td>' + n + '</td></tr>';
    }).join('') + '</tbody></table>';
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-p]'), function (el) {
      el.addEventListener('change', function () {
        var o = {}; o[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim();
        sb.from('profils').update(o).eq('id', el.dataset.p).then(function (r) { toast(r.error ? 'Modification refusée.' : 'Équipe mise à jour.'); if (!r.error) loadAll(); });
      });
    });
  }

  // ---------- password change ----------
  function openPwd(recovery) { $('pwdDlg').classList.remove('hide'); $('pwdMsg').textContent = recovery ? 'Choisissez votre nouveau mot de passe.' : ''; $('pwd1').focus(); }
  function savePwd(e) {
    e.preventDefault(); var a = $('pwd1').value, b = $('pwd2').value;
    if (a.length < 10) { $('pwdMsg').textContent = 'Au moins 10 caractères.'; return; }
    if (a !== b) { $('pwdMsg').textContent = 'Les deux mots de passe sont différents.'; return; }
    sb.auth.updateUser({ password: a }).then(function (r) { $('pwd1').value = ''; $('pwd2').value = ''; if (r.error) { $('pwdMsg').textContent = 'Échec : ' + r.error.message; return; } $('pwdDlg').classList.add('hide'); toast('Mot de passe modifié.'); });
  }

  var tmo; function toast(t) { var el = $('toast'); el.textContent = t; el.classList.remove('hide'); clearTimeout(tmo); tmo = setTimeout(function () { el.classList.add('hide'); }, 3500); }

  // ---------- wiring ----------
  $('btnNew').addEventListener('click', function () { openForm(null); });
  $('fmCancel').addEventListener('click', function () { $('formPanel').classList.add('hide'); });
  $('dForm').addEventListener('submit', submitForm);
  $('dtClose').addEventListener('click', function () { cur = null; $('detailPanel').classList.add('hide'); });
  $('dtStatut').addEventListener('change', changeStatut);
  $('dtNoteForm').addEventListener('submit', addNote);
  $('dtEdit').addEventListener('click', function () { openForm(dossiers.filter(function (x) { return x.id === cur; })[0]); });
  $('dtCtl').addEventListener('click', toControl);
  $('dtDel').addEventListener('click', askDelete);
  $('dlgNo').addEventListener('click', function () { $('dlg').classList.add('hide'); });
  $('dlgYes').addEventListener('click', doDelete);
  $('fQ').addEventListener('input', function (e) { filt.q = e.target.value; renderList(); });
  $('fStatut').addEventListener('change', function (e) { filt.statut = e.target.value; renderList(); });
  $('fTech').addEventListener('change', function (e) { filt.tech = e.target.value; renderList(); });
  $('btnRefresh').addEventListener('click', loadAll);
  $('btnPwd').addEventListener('click', function () { openPwd(false); });
  $('pwdForm').addEventListener('submit', savePwd);
  $('pwdCancel').addEventListener('click', function () { $('pwdDlg').classList.add('hide'); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('dlg').classList.add('hide'); $('pwdDlg').classList.add('hide'); } });
  init();
})();
