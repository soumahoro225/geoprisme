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
  var STATUT = { demande: 'Demande', preparation: 'Projet · préparation', terrain: 'Terrain', traitement: 'Traitement', controle: 'Contrôle qualité', livre: 'Livré', annule: 'Annulé' };
  var STATUT_CLS = { demande: 'na', preparation: 'na', terrain: 'warn', traitement: 'warn', controle: 'warn', livre: 'ok', annule: 'ko' };
  var MODELES = {
    topographie: ['Devis validé par le client', 'Plans existants et coordonnées des bornes connues récupérés', 'Système de coordonnées du chantier défini', 'GNSS prêt : batteries, base, mobile, carnet', 'Niveau, mire et trépieds vérifiés', 'Rendez-vous et accès au site confirmés avec le client', 'Fiche de terrain et codification préparées'],
    foncier: ['Devis validé par le client', 'Pièces foncières du client collectées (lettre d\u2019attribution, attestation, ACD…)', 'Copie de la pièce d\u2019identité du client', 'Plan de lotissement ou extrait cadastral récupéré', 'Coordonnées des bornes voisines récupérées', 'Géomètre-expert partenaire informé', 'Riverains convoqués si bornage contradictoire', 'GNSS prêt'],
    sig: ['Devis validé par le client', 'Données sources reçues', 'Système de coordonnées et modèle de données définis', 'Format de livraison confirmé', 'Planning de livraison fixé'],
    photogrammetrie: ['Devis validé par le client', 'Autorisation de vol et zone vérifiées', 'Météo du jour de vol vérifiée', 'Batteries du drone et cartes mémoire prêtes', 'Plan de vol préparé (recouvrement, GSD)', 'Points de calage et de contrôle à poser repérés', 'GNSS prêt'],
    copropriete: ['Devis validé par le client', 'Plans de l\u2019immeuble récupérés', 'Liste des lots et des propriétaires', 'Accès aux locaux organisé', 'Règle de mesure des surfaces confirmée', 'Clé de répartition confirmée avec le notaire'],
    impression: ['Fichiers reçus (PDF)', 'Formats, couleur et nombre d\u2019exemplaires confirmés', 'Adresse de retrait ou de livraison confirmée', 'Paiement reçu'],
    autre: ['Besoin du client précisé', 'Devis validé par le client']
  };

  var CTYPE = { particulier: 'Particulier', entreprise: 'Entreprise', collectivite: 'Collectivité territoriale', administration: 'Administration', autre: 'Autre' };
  var materiel = [], affect = [], absences = [], locations = [], locLignes = [];
  var sb = null, me = null, team = [], dossiers = [], clients = [], interv = [], cur = null, filt = { q: '', statut: '', tech: '' };
  function isAdmin() { return me && me.role === 'admin'; }
  function ref(d) { return d.numero ? esc(d.numero) : 'Demande n° ' + d.id; }
  function fcfa(n) { return n == null || n === '' ? '—' : Number(n).toLocaleString('fr-FR') + ' FCFA'; }
  function hm(t) { return t ? String(t).slice(0, 5).replace(':', 'h') : ''; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function cliOf(d) { return d && d.client_id ? clients.filter(function (c) { return c.id === d.client_id; })[0] : null; }

  // ---------- sécurité : appareil, paramètres, inactivité ----------
  var LIEN_MDP = /type=(invite|recovery)/.test(location.hash || '');
  var PARAM = { inactivite_min: 30, seuil_echecs: 5, duree_mdp_jours: 90, longueur_mdp: 10 }, mdpForce = false;
  function appareil() {
    var u = navigator.userAgent, b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Navigateur';
    var o = /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iOS' : /Windows NT 10/.test(u) ? 'Windows 10/11' : /Windows NT 6\.1/.test(u) ? 'Windows 7' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : '';
    return b + (o ? ' · ' + o : '') + ' · écran ' + screen.width + '×' + screen.height;
  }
  function noter(ev) { return sb.rpc('noter_connexion', { p_evenement: ev, p_appareil: appareil() }).then(function () {}, function () {}); }
  var tInact = null, tAvert = null;
  function inactivite() {
    var ms = Math.max(1, +PARAM.inactivite_min || 30) * 60000;
    clearTimeout(tInact); clearTimeout(tAvert);
    tAvert = setTimeout(function () { toast('Sans activité, vous serez déconnecté dans une minute.'); }, Math.max(0, ms - 60000));
    tInact = setTimeout(function () { noter('inactivite').then(function () { return sb.auth.signOut(); }).then(function () { location.href = location.pathname + '?inactif=' + PARAM.inactivite_min; }); }, ms);
  }
  function suivreActivite() {
    var last = 0;
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(function (ev) { addEventListener(ev, function () { var n = Date.now(); if (n - last > 15000) { last = n; inactivite(); } }, { passive: true }); });
    inactivite();
  }
  var TRIVIAUX = ['password', 'motdepasse', 'azerty', 'qwerty', 'abc123', 'admin', 'geoprisme', 'bienvenue', 'soleil', 'abidjan', 'cotedivoire', 'iloveyou', 'welcome', 'letmein'];
  function mdpTrivial(m) {
    var b = m.toLowerCase(), loc = ((me && me.email) || '').split('@')[0].toLowerCase(), nom = ((me && me.nom) || '').toLowerCase().split(/\s+/);
    if (/^(.)\1+$/.test(m)) return 'un seul caractère répété';
    if ('0123456789012345678901234567890'.indexOf(b) >= 0 || 'abcdefghijklmnopqrstuvwxyz'.indexOf(b) >= 0 || '98765432109876543210'.indexOf(b) >= 0) return 'une suite trop simple';
    if (/^\d+$/.test(m)) return 'uniquement des chiffres';
    if (TRIVIAUX.some(function (t) { return b.indexOf(t) >= 0 && b.replace(/[^a-z]/g, '').length <= t.length + 2; })) return 'un mot de passe trop courant';
    if (loc && loc.length > 2 && b.indexOf(loc.replace(/[^a-z]/g, '')) >= 0) return 'votre identifiant';
    if (nom.some(function (x) { return x.length > 2 && b.indexOf(x) >= 0; })) return 'votre nom';
    if (!/[a-zA-Z]/.test(m) || !/[^a-zA-Z]/.test(m)) return 'pas de mélange de lettres et de chiffres ou symboles';
    return '';
  }

  // ---------- login ----------
  function gateMsg(t) { $('gErr').textContent = t; }
  function init() {
    if (!window.supabase || !window.supabase.createClient) { gateMsg('Connexion indisponible : vérifiez votre accès à Internet puis rechargez la page.'); return; }
    sb = window.supabase.createClient(SB_URL, SB_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (r) { if (r.data && r.data.session) enter(r.data.session.user, false); });
    var qi = /[?&]inactif=(\d+)/.exec(location.search); if (qi) gateMsg('Vous avez été déconnecté après ' + qi[1] + ' minutes sans activité. Reconnectez-vous.');
    $('gateForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('gBtn'); btn.disabled = true; btn.textContent = 'Connexion…'; gateMsg('');
      sb.auth.signInWithPassword({ email: $('gUser').value.trim(), password: $('gPass').value }).then(function (r) {
        btn.disabled = false; btn.textContent = 'Se connecter'; $('gPass').value = '';
        if (r.error) {
          if (/invalid/i.test(r.error.message)) sb.rpc('noter_echec', { p_email: $('gUser').value.trim(), p_appareil: appareil() }).then(function () {}, function () {});
          gateMsg(/invalid/i.test(r.error.message) ? 'E-mail ou mot de passe incorrect.' : 'Connexion impossible : ' + r.error.message); return;
        }
        enter(r.data.user, true);
      });
    });
    $('btnLogout').addEventListener('click', function () { noter('deconnexion').then(function () { return sb.auth.signOut(); }).then(function () { try { sessionStorage.removeItem('gp_ouvert'); } catch (e) {} location.href = location.pathname; }); });
    $('gForgot').addEventListener('click', function () {
      var em = $('gUser').value.trim(); if (!em) { gateMsg('Saisissez d\u2019abord votre e-mail, puis cliquez à nouveau.'); return; }
      sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname }).then(function (r) { gateMsg(r.error ? 'Envoi impossible : ' + r.error.message : 'Si ce compte existe, un e-mail vient d\u2019être envoyé avec un lien pour choisir un nouveau mot de passe. Rien reçu après quelques minutes (pensez aux indésirables) ? Demandez un lien à la direction.'); });
    });
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY' || (LIEN_MDP && ev === 'SIGNED_IN')) { LIEN_MDP = false; mdpForce = true; openPwd(true); } });
  }
  function enter(user, fresh) {
    sb.from('profils').select('*').eq('id', user.id).single().then(function (r) {
      me = r.data || { id: user.id, nom: user.email, role: 'technicien' }; me.email = user.email;
      if (me.actif === false) { gateMsg('Ce compte est désactivé. Contactez la direction.'); sb.auth.signOut(); return; }
      var g = $('gate'); if (g) g.remove();
      if (/[?&]inactif=/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
      var deja = false; try { deja = sessionStorage.getItem('gp_ouvert') === user.id; sessionStorage.setItem('gp_ouvert', user.id); } catch (e) {}
      if (fresh || !deja) noter(fresh ? 'connexion' : 'ouverture');
      document.body.classList.toggle('lecture-seule', me.role !== 'admin' && me.lecture_seule === true);
      sb.from('parametres').select('*').then(function (pr) { (pr.data || []).forEach(function (x) { PARAM[x.cle] = x.valeur; }); suivreActivite(); });
      sb.rpc('mdp_expire').then(function (x) { if (x && x.data === true) { mdpForce = true; openPwd(false); $('pwdMsg').textContent = 'Votre mot de passe a plus de ' + PARAM.duree_mdp_jours + ' jours : choisissez-en un nouveau pour continuer.'; } }, function () {});
      $('who').textContent = (me.nom || user.email) + (me.role === 'admin' ? ' · admin' : '');
      $('userBox').classList.remove('hide');
      document.body.classList.toggle('is-admin', me.role === 'admin');
      document.body.classList.toggle('dossiers-seul', me.role !== 'admin' && me.outils_metier === false);
      var sansDos = me.role !== 'admin' && me.acces_dossiers === false, compt = me.role === 'admin' || me.acces_comptoir === true;
      document.body.classList.toggle('comptoir', compt);
      document.body.classList.toggle('factu', me.role === 'admin' || me.acces_facturation === true);
      document.body.classList.toggle('comptoir-seul', sansDos && compt);
      document.body.classList.toggle('sans-dossiers', sansDos && !compt && me.outils_metier !== false);
      dispatchEvent(new Event('gp-acces'));
      window.gpSB = sb; window.gpMe = me; dispatchEvent(new Event('gp-session'));
      if (sansDos && !compt && me.outils_metier === false) { document.querySelector('main').innerHTML = '<p class="msg" style="margin:40px auto;max-width:600px">Aucun accès n\u2019est encore ouvert pour ce compte. Contactez la direction.</p>'; return; }
      if (sansDos && !compt) return;
      if (sansDos) { var bl = document.querySelector('.subtabs [data-sub=loc]'); if (bl) bl.click(); location.hash = '#dossiers'; }
      else if (!isAdmin()) { var b = document.querySelector('.subtabs [data-sub=aff]'); if (b && !/^(loc|imp|plan|act|docs|mat)$/.test(localStorage.getItem('gp_sub_gest') || '')) b.click(); }
      loadAll();
    });
  }

  // ---------- data ----------
  function loadAll() {
    Promise.all([sb.from('profils').select('*').order('nom'), sb.from('dossiers').select('*').order('id', { ascending: false }), sb.from('clients').select('*').order('nom'), sb.from('interventions').select('*').order('jour').order('heure_debut'), sb.from('materiel').select('*').order('code'), sb.from('intervention_materiel').select('*'), sb.from('absences').select('*').order('du'), sb.from('locations').select('*').order('id', { ascending: false }), sb.from('location_lignes').select('*')]).then(function (rs) {
      team = rs[0].data || []; dossiers = rs[1].data || []; clients = rs[2].data || []; interv = rs[3].data || [];
      materiel = rs[4].data || []; affect = rs[5].data || []; absences = rs[6].data || []; locations = rs[7].data || []; locLignes = rs[8].data || [];
      if (rs[4].error) toast('Base à mettre à jour : exécutez le script « gestion étape 3 » dans Supabase.');
      if (rs[1].error) { $('dList').innerHTML = '<p class="msg">Lecture des affaires impossible : ' + esc(rs[1].error.message) + '</p>'; return; }
      if (rs[2].error || rs[3].error) { toast('Base à mettre à jour : exécutez le script « gestion étape 1 » dans Supabase.'); }
      renderFilters(); renderList(); renderIv(); renderTeam(); renderClients();
      window.gpG = { me: me, team: team, dossiers: dossiers, interv: interv, materiel: materiel, affect: affect, absences: absences, locations: locations, locLignes: locLignes, clients: clients, enLocation: enLocation, loueSur: loueSur, techName: techName, journal: journal, toast: toast, openDossier: openDossier, reload: loadAll, planifier: planifier, matPick: matPick, matOf: matOf, isAdmin: isAdmin, refTxt: function (d) { return d.numero || 'Demande n° ' + d.id; } };
      dispatchEvent(new Event('gp-data'));
      if (cur) { var c = dossiers.filter(function (d) { return d.id === cur; })[0]; if (c) openDossier(c.id, true); }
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
      var c = cliOf(d);
      if (q && [d.numero, 'demande n° ' + d.id, d.client_nom, c && c.numero, d.commune, d.quartier, d.objet, d.mots_cles, d.bc_numero, d.adresse_site].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var counts = {}; dossiers.forEach(function (d) { counts[d.statut] = (counts[d.statut] || 0) + 1; });
    $('dKpi').innerHTML = ['demande', 'preparation', 'terrain', 'traitement', 'controle', 'livre'].map(function (s) { return '<div class="kpi"><strong>' + (counts[s] || 0) + '</strong><span>' + STATUT[s] + '</span></div>'; }).join('');
    if (!rows.length) { $('dList').innerHTML = '<p class="muted" style="margin:8px 0">' + (dossiers.length ? 'Aucune affaire ne correspond aux filtres.' : (me.role === 'admin' ? 'Aucune affaire pour l\u2019instant. Créez la première avec « Nouvelle affaire ».' : 'Aucune affaire ne vous est attribuée pour l\u2019instant.')) + '</p>'; return; }
    $('dList').innerHTML = '<table class="stack"><thead><tr><th>Référence</th><th>Prestation</th><th>Client</th><th>Lieu</th><th>Responsable</th><th>Date prévue</th><th>Statut</th></tr></thead><tbody>' + rows.map(function (d) {
      return '<tr class="dRow" data-id="' + d.id + '" tabindex="0"><td>' + (d.numero ? '<strong>' + esc(d.numero) + '</strong>' : '<span class="muted">' + ref(d) + '</span>') + (d.priorite === 'urgente' ? ' <span class="pill ko">Urgent</span>' : '') + '</td><td>' + esc(PRESTA[d.prestation] || d.prestation) + '<br><span class="muted">' + esc(d.objet) + '</span>' + '</td><td>' + esc(d.client_nom) + (cliOf(d) ? '<br><span class="muted">' + esc(cliOf(d).numero) + '</span>' : '') + '</td><td>' + esc([d.commune, d.quartier].filter(Boolean).join(', ')) + '</td><td>' + esc(techName(d.technicien_id)) + '</td><td>' + dfr(d.date_prevue) + '</td><td><span class="pill ' + STATUT_CLS[d.statut] + '">' + STATUT[d.statut] + '</span></td></tr>';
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
    $('fmTitle').textContent = d.id ? 'Modifier l\u2019affaire ' + (d.numero || 'n° ' + d.id) : 'Nouvelle affaire';
    $('fmId').value = d.id || '';
    var c = cliOf(d);
    $('clientsDL').innerHTML = clients.map(function (x) { return '<option value="' + esc(x.nom + ' (' + x.numero + ')') + '">'; }).join('');
    $('fmClientId').value = c ? c.id : '';
    $('fmCType').value = c ? c.type : 'particulier'; $('fmCAdr').value = c ? c.adresse : '';
    $('fmClientInfo').textContent = c ? 'Client existant ' + c.numero : '';
    $('fmMots').value = d.mots_cles || ''; $('fmAdrSite').value = d.adresse_site || '';
    $('fmBcNum').value = d.bc_numero || ''; $('fmBcDate').value = d.bc_date || ''; $('fmBcMt').value = d.bc_montant == null ? '' : d.bc_montant;
    $('fmBcDate').disabled = !!d.numero;
    $('fmBcInfo').textContent = d.numero ? 'Référence ' + d.numero + ' réservée, la date ne peut plus changer.' : 'La référence sera réservée à l\u2019enregistrement.';
    $('fmPresta').value = d.prestation || 'topographie'; $('fmPresta').disabled = !!d.id;
    $('fmObjet').value = d.objet || ''; $('fmClient').value = c ? c.nom + ' (' + c.numero + ')' : (d.client_nom || ''); $('fmTel').value = d.client_tel || ''; $('fmMail').value = d.client_email || '';
    $('fmCommune').value = d.commune || ''; $('fmQuartier').value = d.quartier || ''; $('fmLoc').value = d.localisation || '';
    $('fmDate').value = d.date_prevue || ''; $('fmPrio').value = d.priorite || 'normale'; $('fmNotes').value = d.notes || '';
    $('fmTech').innerHTML = techOptions(d.technicien_id);
    $('fmErr').textContent = '';
    $('formPanel').classList.remove('hide'); $('detailPanel').classList.add('hide');
    $('formPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); (d.id ? $('fmObjet') : $('fmClient')).focus();
  }
  function pickClient() {
    var t = $('fmClient').value.trim(), m = t.match(/\((CL-\d+)\)$/), c = null;
    if (m) c = clients.filter(function (x) { return x.numero === m[1]; })[0];
    if (!c && t) { var same = clients.filter(function (x) { return x.nom.toLowerCase() === t.toLowerCase(); }); if (same.length === 1) c = same[0]; }
    return c || null;
  }
  function onClientInput() {
    var c = pickClient();
    $('fmClientId').value = c ? c.id : '';
    $('fmClientInfo').textContent = c ? 'Client existant ' + c.numero : ($('fmClient').value.trim() ? 'Nouveau client : il sera créé à l\u2019enregistrement.' : '');
    if (c) { $('fmCType').value = c.type; $('fmTel').value = c.telephone; $('fmMail').value = c.email; $('fmCAdr').value = c.adresse; if (!$('fmCommune').value) $('fmCommune').value = c.commune; }
  }
  function saveClient() {
    var c = pickClient(), nom = $('fmClient').value.trim().replace(/\s*\(CL-\d+\)$/, '');
    var v = { type: $('fmCType').value, telephone: $('fmTel').value.trim(), email: $('fmMail').value.trim(), adresse: $('fmCAdr').value.trim() };
    if (c) {
      if (c.type === v.type && c.telephone === v.telephone && c.email === v.email && c.adresse === v.adresse) return Promise.resolve({ data: c });
      return sb.from('clients').update(v).eq('id', c.id).select().single();
    }
    v.nom = nom; v.commune = $('fmCommune').value.trim();
    return sb.from('clients').insert(v).select().single();
  }
  function submitForm(e) {
    e.preventDefault();
    var id = $('fmId').value, oldD = id ? dossiers.filter(function (x) { return x.id === +id; })[0] : null;
    if (!$('fmClient').value.trim()) { $('fmErr').textContent = 'Indiquez le client.'; return; }
    var mt = $('fmBcMt').value;
    var v = { objet: $('fmObjet').value.trim(), client_tel: $('fmTel').value.trim(), client_email: $('fmMail').value.trim(), commune: $('fmCommune').value.trim(), quartier: $('fmQuartier').value.trim(), localisation: $('fmLoc').value.trim(), date_prevue: $('fmDate').value || null, technicien_id: $('fmTech').value || null, priorite: $('fmPrio').value, notes: $('fmNotes').value.trim(), mots_cles: $('fmMots').value.split(',').map(function (x) { return x.trim(); }).filter(Boolean).join(', '), adresse_site: $('fmAdrSite').value.trim(), bc_numero: $('fmBcNum').value.trim(), bc_montant: mt === '' ? null : +mt };
    if (!oldD || !oldD.numero) v.bc_date = $('fmBcDate').value || null;
    var btn = $('fmSave'); btn.disabled = true; $('fmErr').textContent = '';
    saveClient().then(function (rc) {
      if (rc.error) { btn.disabled = false; $('fmErr').textContent = 'Client non enregistré : ' + rc.error.message; return; }
      var c = rc.data; v.client_id = c.id; v.client_nom = c.nom;
      if (!id) {
        v.prestation = $('fmPresta').value;
        sb.from('dossiers').insert(v).select().single().then(function (r) {
          btn.disabled = false;
          if (r.error) { $('fmErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
          var d = r.data, tasks = (MODELES[d.prestation] || MODELES.autre).map(function (l, i) { return { dossier_id: d.id, libelle: l, ordre: i }; });
          sb.from('taches').insert(tasks).then(function () {
            var msg = (d.numero ? 'Affaire créée en projet, bon de commande ' + (d.bc_numero || '') + ' du ' + dfr(d.bc_date) + ' : référence ' + d.numero + ' réservée' : 'Demande enregistrée (en attente du bon de commande)') + ' pour le client ' + c.numero + '.';
            if (d.technicien_id) msg += ' Responsable : ' + techName(d.technicien_id) + '.';
            journal(d.id, msg).then(function () {
              $('formPanel').classList.add('hide'); cur = d.id; toast(d.numero ? 'Affaire ' + d.numero + ' créée.' : 'Demande n° ' + d.id + ' créée.'); loadAll();
            });
          });
        });
      } else {
        sb.from('dossiers').update(v).eq('id', +id).select().single().then(function (r) {
          btn.disabled = false;
          if (r.error) { $('fmErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
          var d = r.data, msgs = [];
          if (oldD && !oldD.numero && d.numero) msgs.push('Bon de commande ' + (d.bc_numero || '') + ' du ' + dfr(d.bc_date) + ' enregistré : l\u2019affaire passe en projet, référence ' + d.numero + ' réservée.');
          if (oldD && oldD.technicien_id !== v.technicien_id) msgs.push('Responsable : ' + techName(v.technicien_id) + '.');
          if (!msgs.length) msgs.push('Fiche de l\u2019affaire modifiée.');
          journal(+id, msgs.join(' ')).then(function () { $('formPanel').classList.add('hide'); cur = +id; if (d.numero && !(oldD && oldD.numero)) toast('Référence ' + d.numero + ' réservée.'); loadAll(); });
        });
      }
    });
  }

  // ---------- detail ----------
  function openDossier(id, quiet) {
    var d = dossiers.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    cur = id;
    var sbt = document.querySelector('.subtabs [data-sub=aff]'); if (!quiet && sbt && sbt.getAttribute('aria-selected') !== 'true') sbt.click();
    var admin = me.role === 'admin';
    var loc = d.localisation, locHtml = '—';
    if (loc) { locHtml = /^https:\/\//.test(loc) ? '<a href="' + esc(loc) + '" target="_blank" rel="noopener">Ouvrir la localisation</a>' : (/^-?\d+(\.\d+)?\s*[,; ]\s*-?\d+(\.\d+)?$/.test(loc) ? '<a href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc.replace(/[; ]+/, ',')) + '" target="_blank" rel="noopener">' + esc(loc) + '</a>' : esc(loc)); }
    var c = cliOf(d);
    $('dtTitle').textContent = (d.numero || 'Demande n° ' + d.id) + ' · ' + (PRESTA[d.prestation] || d.prestation);
    $('dtInfo').innerHTML = [['Objet', esc(d.objet) || '—'], ['Client', esc(d.client_nom) + (c ? ' <span class="muted">· ' + esc(c.numero) + ' · ' + esc(CTYPE[c.type] || '') + '</span>' : '')], ['Adresse du client', c ? esc(c.adresse) || '—' : '—'], ['Téléphone', esc(d.client_tel) || '—'], ['E-mail', esc(d.client_email) || '—'], ['Bon de commande', d.bc_date ? esc(d.bc_numero || 's/n') + ' du ' + dfr(d.bc_date) + (d.bc_montant != null ? ' · ' + fcfa(d.bc_montant) : '') : '<span class="pill na">En attente</span>'], ['Mots-clés', esc(d.mots_cles) || '—'], ['Adresse du site', esc(d.adresse_site) || '—'], ['Lieu', esc([d.commune, d.quartier].filter(Boolean).join(', ')) || '—'], ['Localisation', locHtml], ['Ouvert le', dfr(d.date_ouverture)], ['Date prévue', dfr(d.date_prevue)], ['Responsable', esc(techName(d.technicien_id))], ['Priorité', d.priorite === 'urgente' ? '<span class="pill ko">Urgente</span>' : 'Normale'], ['Notes', esc(d.notes) || '—']].map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('');
    $('dtStatut').innerHTML = Object.keys(STATUT).map(function (s) { return '<option value="' + s + '"' + (s === d.statut ? ' selected' : '') + '>' + STATUT[s] + '</option>'; }).join('');
    $('dtEdit').classList.toggle('hide', !admin); $('dtDel').classList.toggle('hide', !admin);
    $('dtStatut').disabled = !(admin || d.technicien_id === me.id) || d.statut === 'demande';
    $('dtStatut').title = d.statut === 'demande' ? 'Saisissez le bon de commande (Modifier) pour passer l\u2019affaire en projet.' : '';
    renderDtIv(d);
    dispatchEvent(new CustomEvent('gp-dossier', { detail: d }));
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
    if (!quiet) $('detailPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    $('dDossier').value = d.numero || ''; $('dClient').value = d.client_nom; $('dChantier').value = [d.commune, d.quartier].filter(Boolean).join(', ');
    var t = team.filter(function (p) { return p.id === d.technicien_id; })[0]; if (t) $('dTech').value = t.initiales || t.nom || '';
    if (me) $('dCtrl').value = me.initiales || me.nom || '';
    location.hash = '#topographie';
    var au = document.querySelector('.subtabs [data-sub=audit]'); if (au) au.click();
  }

  // ---------- delete (in-page dialog) ----------
  function askDelete() {
    var d = dossiers.filter(function (x) { return x.id === cur; })[0]; if (!d) return;
    $('dlgText').textContent = 'Supprimer définitivement l\u2019affaire ' + (d.numero || 'n° ' + d.id) + ' (' + d.client_nom + '), sa liste de préparation, ses interventions et son journal ? Cette action est irréversible. Pour garder une trace, préférez le statut « Annulé ».';
    $('dlg').classList.remove('hide'); $('dlgNo').focus();
  }
  function doDelete() {
    sb.from('dossiers').delete().eq('id', cur).then(function (r) {
      $('dlg').classList.add('hide');
      if (r.error) { toast('Suppression refusée : ' + r.error.message); return; }
      cur = null; $('detailPanel').classList.add('hide'); toast('Affaire supprimée.'); loadAll();
    });
  }

  // ---------- interventions ----------
  function ivRow(i, withRef) {
    var d = dossiers.filter(function (x) { return x.id === i.dossier_id; })[0];
    var h = [hm(i.heure_debut), hm(i.heure_fin)].filter(Boolean).join(' – ');
    var st = i.statut === 'realisee' ? '<span class="pill ok">Réalisée</span>' : i.statut === 'annulee' ? '<span class="pill ko">Annulée</span>' : '<span class="pill warn">Prévue</span>';
    var act = '';
    if (i.statut === 'prevue' && (i.agent_id === me.id || isAdmin())) act += '<button class="btn small sec" type="button" data-iv-done="' + i.id + '">Réalisée</button> ';
    if (isAdmin() && !withRef) act += '<button class="btn small sec" type="button" data-iv-del="' + i.id + '" style="border-color:#b3261e;color:#b3261e">Retirer</button>';
    return '<tr' + (withRef && d ? ' class="dRow" data-id="' + d.id + '" tabindex="0"' : '') + '><td><strong>' + dfr(i.jour) + '</strong><br><span class="muted">' + h + '</span></td>' + (withRef ? '<td>' + (d ? '<strong>' + ref(d) + '</strong><br><span class="muted">' + esc(d.client_nom) + '</span>' : '—') + '</td>' : '') + '<td>' + esc(techName(i.agent_id)) + '</td><td>' + (i.lieu === 'bureau' ? 'Bureau' : 'Terrain') + '<br><span class="muted">' + esc(i.adresse) + '</span></td><td>' + (esc(i.consignes) || '<span class="muted">—</span>') + (matOf(i.id).length ? '<br><span class="muted">Matériel : ' + matOf(i.id).map(function (m) { return esc(m.code + ' ' + m.designation); }).join(', ') + '</span>' : '') + (i.compte_rendu ? '<br><em>Compte rendu : ' + esc(i.compte_rendu) + '</em>' : '') + '</td><td>' + st + (act ? '<div class="row" style="margin-top:6px">' + act + '</div>' : '') + '</td></tr>';
  }
  function wireIv(box) {
    Array.prototype.forEach.call(box.querySelectorAll('[data-iv-done]'), function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); doneIv(+b.dataset.ivDone, b); }); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-iv-del]'), function (b) { b.addEventListener('click', function (e) { e.stopPropagation(); delIv(+b.dataset.ivDel); }); });
    Array.prototype.forEach.call(box.querySelectorAll('tr.dRow'), function (tr) { tr.addEventListener('click', function () { openDossier(+tr.dataset.id); }); });
  }
  function renderIv() {
    var t = today(), mine = interv.filter(function (i) { return i.statut === 'prevue' && i.jour >= t && (isAdmin() || i.agent_id === me.id); });
    $('ivTitle').textContent = isAdmin() ? 'Interventions à venir' : 'Mes interventions à venir';
    $('ivCount').textContent = mine.length ? mine.length + ' prévue' + (mine.length > 1 ? 's' : '') : '';
    $('ivList').innerHTML = mine.length ? '<table class="stack"><thead><tr><th>Date</th><th>Affaire</th><th>Agent</th><th>Lieu</th><th>Consignes</th><th></th></tr></thead><tbody>' + mine.slice(0, 30).map(function (i) { return ivRow(i, true); }).join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune intervention prévue.</p>';
    wireIv($('ivList'));
  }
  function renderDtIv(d) {
    var rows = interv.filter(function (i) { return i.dossier_id === d.id; });
    $('dtIv').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>Date</th><th>Agent</th><th>Lieu</th><th>Consignes</th><th></th></tr></thead><tbody>' + rows.map(function (i) { return ivRow(i, false); }).join('') + '</tbody></table>' : '<p class="muted" style="margin:0">Aucune intervention planifiée.</p>';
    wireIv($('dtIv'));
    if (isAdmin()) {
      $('ivAgent').innerHTML = '<option value="">— Choisir —</option>' + team.filter(function (p) { return p.actif !== false; }).map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === d.technicien_id ? ' selected' : '') + '>' + esc(p.nom || p.id) + '</option>'; }).join('');
      $('ivJour').value = d.date_prevue && d.date_prevue >= today() ? d.date_prevue : today();
      $('ivAdr').value = d.adresse_site || [d.quartier, d.commune].filter(Boolean).join(', ');
      matPick($('ivMat'), $('ivJour').value);
    }
  }
  // Location en cours ou réservée qui occupe l'appareil le jour j (fin = retour prévu, ou aujourd'hui si en retard)
  function finLoc(x) { var t = today(); return x.statut === 'en_cours' && t > x.retour_prevu ? t : x.retour_prevu; }
  function enLocation(matId, j, sauf) { return loueSur(matId, j, j, sauf); }
  function loueSur(matId, du, au, sauf) {
    return locations.filter(function (x) { return x.id !== sauf && (x.statut === 'reservee' || x.statut === 'en_cours') && x.date_sortie <= au && finLoc(x) >= du && locLignes.some(function (l) { return l.location_id === x.id && l.materiel_id === matId; }); })[0] || null;
  }
  function matOf(ivId) { return affect.filter(function (a) { return a.intervention_id === ivId; }).map(function (a) { return materiel.filter(function (m) { return m.id === a.materiel_id; })[0]; }).filter(Boolean); }
  // Cases à cocher du matériel, avec ce qui est déjà pris le jour choisi
  function matPick(box, jour) {
    if (!materiel.length) { box.innerHTML = '<span class="muted">Aucun matériel dans l\u2019inventaire (sous-onglet Matériel).</span>'; return; }
    var pris = {};
    interv.forEach(function (i) { if (i.jour === jour && i.statut !== 'annulee') matOf(i.id).forEach(function (m) { var d = dossiers.filter(function (x) { return x.id === i.dossier_id; })[0]; pris[m.id] = (d ? (d.numero || 'demande n° ' + d.id) : '') + ', ' + techName(i.agent_id); }); });
    var coche = {}; Array.prototype.forEach.call(box.querySelectorAll('input:checked'), function (c) { coche[c.value] = 1; });
    box.innerHTML = materiel.filter(function (m) { return m.etat !== 'hors_service'; }).map(function (m) {
      var lo = enLocation(m.id, jour);
      var ko = m.etat !== 'disponible' ? 'en maintenance' : pris[m.id] ? 'pris : ' + pris[m.id] : lo ? 'en location : ' + lo.numero : '';
      return '<label class="mp' + (ko ? ' off' : '') + '"><input type="checkbox" value="' + m.id + '"' + (ko ? ' disabled' : coche[m.id] ? ' checked' : '') + '> <span><strong>' + esc(m.code) + '</strong> ' + esc(m.designation) + (ko ? '<br><em>' + esc(ko) + '</em>' : '') + '</span></label>';
    }).join('');
  }
  function planifier(v, matIds) {
    return sb.from('interventions').insert(v).select().single().then(function (r) {
      if (r.error) return { error: r.error.message };
      var iv = r.data, errs = [];
      return Promise.all(matIds.map(function (id) { return sb.from('intervention_materiel').insert({ intervention_id: iv.id, materiel_id: +id }).then(function (x) { if (x.error) errs.push(x.error.message); }); })).then(function () {
        var mats = materiel.filter(function (m) { return matIds.indexOf(String(m.id)) >= 0 || matIds.indexOf(m.id) >= 0; });
        return journal(v.dossier_id, 'Intervention planifiée le ' + dfr(v.jour) + (v.heure_debut ? ' à ' + hm(v.heure_debut) : '') + ' pour ' + techName(v.agent_id) + ' (' + (v.lieu === 'bureau' ? 'bureau' : 'terrain') + (v.adresse ? ', ' + v.adresse : '') + ')' + (mats.length ? ', matériel : ' + mats.map(function (m) { return m.code; }).join(', ') : '') + '.').then(function () { return { data: iv, errs: errs }; });
      });
    });
  }
  function addIv(e) {
    e.preventDefault();
    var d = dossiers.filter(function (x) { return x.id === cur; })[0]; if (!d) return;
    var v = { dossier_id: d.id, agent_id: $('ivAgent').value || null, jour: $('ivJour').value, heure_debut: $('ivDeb').value || null, heure_fin: $('ivFin').value || null, lieu: $('ivLieu').value, adresse: $('ivAdr').value.trim(), consignes: $('ivCons').value.trim() };
    if (!v.agent_id || !v.jour) { toast('Choisissez l\u2019agent et la date.'); return; }
    var mats = Array.prototype.map.call($('ivMat').querySelectorAll('input:checked'), function (c) { return c.value; });
    planifier(v, mats).then(function (r) {
      if (r.error) { toast('Intervention refusée : ' + r.error); return; }
      $('ivCons').value = ''; Array.prototype.forEach.call($('ivMat').querySelectorAll('input'), function (c) { c.checked = false; });
      toast(r.errs.length ? 'Intervention planifiée, mais : ' + r.errs.join(' ') : 'Intervention planifiée.'); loadAll();
    });
  }
  function doneIv(id, btn) {
    var i = interv.filter(function (x) { return x.id === id; })[0]; if (!i) return;
    var cell = btn.parentNode;
    cell.innerHTML = '<input type="text" placeholder="Compte rendu (facultatif)" aria-label="Compte rendu" style="flex:1 1 160px"><button class="btn small" type="button">Valider</button>';
    var inp = cell.querySelector('input'); inp.focus();
    inp.addEventListener('click', function (e) { e.stopPropagation(); });
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); });
    cell.querySelector('button').addEventListener('click', function (e) {
      e.stopPropagation();
      var cr = inp.value.trim();
      sb.from('interventions').update({ statut: 'realisee', compte_rendu: cr }).eq('id', id).then(function (r) {
        if (r.error) { toast('Modification refusée.'); return; }
        journal(i.dossier_id, 'Intervention du ' + dfr(i.jour) + ' réalisée par ' + techName(i.agent_id) + (cr ? ' : ' + cr : '.')).then(loadAll);
      });
    });
  }
  function delIv(id) {
    var i = interv.filter(function (x) { return x.id === id; })[0]; if (!i) return;
    sb.from('interventions').delete().eq('id', id).then(function (r) {
      if (r.error) { toast('Suppression refusée.'); return; }
      journal(i.dossier_id, 'Intervention du ' + dfr(i.jour) + ' (' + techName(i.agent_id) + ') retirée.').then(loadAll);
    });
  }

  // ---------- clients ----------
  var clCur = null, clFilt = { q: '', t: '' };
  function renderClients() {
    if (!isAdmin()) return;
    var q = clFilt.q.toLowerCase();
    var rows = clients.filter(function (c) {
      if (clFilt.t && c.type !== clFilt.t) return false;
      return !q || [c.numero, c.nom, c.contact, c.telephone, c.email, c.commune, c.adresse].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    $('clList').innerHTML = rows.length ? '<table class="stack"><thead><tr><th>N°</th><th>Client</th><th>Type</th><th>Téléphone</th><th>Commune</th><th>Affaires</th></tr></thead><tbody>' + rows.map(function (c) {
      var n = dossiers.filter(function (d) { return d.client_id === c.id; }).length;
      return '<tr class="clRow" data-c="' + c.id + '" tabindex="0"><td><strong>' + esc(c.numero) + '</strong></td><td>' + esc(c.nom) + (c.contact ? '<br><span class="muted">' + esc(c.contact) + '</span>' : '') + '</td><td>' + esc(CTYPE[c.type] || c.type) + '</td><td>' + esc(c.telephone) + '</td><td>' + esc(c.commune) + '</td><td>' + n + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="muted">' + (clients.length ? 'Aucun client ne correspond.' : 'Aucun client pour l\u2019instant.') + '</p>';
    Array.prototype.forEach.call($('clList').querySelectorAll('.clRow'), function (tr) {
      tr.addEventListener('click', function () { openClient(+tr.dataset.c); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter') openClient(+tr.dataset.c); });
    });
    if (clCur) openClient(clCur, true);
  }
  function openClient(id, quiet) {
    var c = id ? clients.filter(function (x) { return x.id === id; })[0] : null; clCur = c ? c.id : null;
    $('clTitle').textContent = c ? c.numero + ' · ' + c.nom : 'Nouveau client';
    $('clId').value = c ? c.id : '';
    $('clNom').value = c ? c.nom : ''; $('clType').value = c ? c.type : 'particulier'; $('clContact').value = c ? c.contact : '';
    $('clTel').value = c ? c.telephone : ''; $('clMail').value = c ? c.email : ''; $('clAdr').value = c ? c.adresse : ''; $('clCom').value = c ? c.commune : ''; $('clNotes').value = c ? c.notes : '';
    $('clErr').textContent = '';
    var aff = c ? dossiers.filter(function (d) { return d.client_id === c.id; }) : [];
    $('clDel').classList.toggle('hide', !c || aff.length > 0);
    $('clAff').innerHTML = !c ? '<p class="muted">Enregistrez le client pour lui rattacher des affaires.</p>' : aff.length ? '<table class="stack"><thead><tr><th>Référence</th><th>Prestation</th><th>Objet</th><th>Statut</th></tr></thead><tbody>' + aff.map(function (d) { return '<tr class="dRow" data-id="' + d.id + '" tabindex="0"><td><strong>' + ref(d) + '</strong></td><td>' + esc(PRESTA[d.prestation] || d.prestation) + '</td><td>' + esc(d.objet) + '</td><td><span class="pill ' + STATUT_CLS[d.statut] + '">' + STATUT[d.statut] + '</span></td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Aucune affaire pour ce client.</p>';
    Array.prototype.forEach.call($('clAff').querySelectorAll('.dRow'), function (tr) { tr.addEventListener('click', function () { openDossier(+tr.dataset.id); }); });
    $('clPanel').classList.remove('hide');
    if (!quiet) { $('clPanel').scrollIntoView({ behavior: 'smooth', block: 'start' }); $('clNom').focus(); }
  }
  function saveClientForm(e) {
    e.preventDefault();
    var id = $('clId').value, v = { nom: $('clNom').value.trim(), type: $('clType').value, contact: $('clContact').value.trim(), telephone: $('clTel').value.trim(), email: $('clMail').value.trim(), adresse: $('clAdr').value.trim(), commune: $('clCom').value.trim(), notes: $('clNotes').value.trim() };
    if (!v.nom) { $('clErr').textContent = 'Indiquez le nom du client.'; return; }
    (id ? sb.from('clients').update(v).eq('id', +id).select().single() : sb.from('clients').insert(v).select().single()).then(function (r) {
      if (r.error) { $('clErr').textContent = 'Enregistrement impossible : ' + r.error.message; return; }
      clCur = r.data.id; toast(id ? 'Client modifié.' : 'Client ' + r.data.numero + ' créé.');
      var linked = id ? dossiers.filter(function (d) { return d.client_id === +id && d.client_nom !== v.nom; }) : [];
      Promise.all(linked.map(function (d) { return sb.from('dossiers').update({ client_nom: v.nom }).eq('id', d.id); })).then(loadAll);
    });
  }
  function delClient() {
    var c = clients.filter(function (x) { return x.id === clCur; })[0]; if (!c) return;
    sb.from('clients').delete().eq('id', c.id).then(function (r) { if (r.error) { toast('Suppression refusée.'); return; } clCur = null; $('clPanel').classList.add('hide'); toast('Client supprimé.'); loadAll(); });
  }

  // ---------- team ----------
  function renderTeam() {
    if (me.role !== 'admin') return;
    $('teamList').innerHTML = '<table class="stack"><thead><tr><th>Nom</th><th>Initiales</th><th>Rôle</th><th>Actif</th><th>Dossiers</th><th>Outils métier</th><th>Archives</th><th>Comptoir</th><th>Facturation</th><th>Lecture seule</th><th>Affaires en cours</th><th>Compte</th></tr></thead><tbody>' + team.map(function (p) {
      var n = dossiers.filter(function (d) { return d.technicien_id === p.id && d.statut !== 'livre' && d.statut !== 'annule'; }).length;
      return '<tr><td><input type="text" data-p="' + esc(p.id) + '" data-f="nom" value="' + esc(p.nom) + '" aria-label="Nom" style="min-width:160px"></td><td><input type="text" data-p="' + esc(p.id) + '" data-f="initiales" value="' + esc(p.initiales) + '" aria-label="Initiales" style="max-width:90px"></td><td><select data-p="' + esc(p.id) + '" data-f="role" aria-label="Rôle"' + (p.id === me.id ? ' disabled' : '') + '><option value="technicien"' + (p.role === 'technicien' ? ' selected' : '') + '>Technicien</option><option value="admin"' + (p.role === 'admin' ? ' selected' : '') + '>Admin</option></select></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="actif"' + (p.actif !== false ? ' checked' : '') + (p.id === me.id ? ' disabled' : '') + ' aria-label="Actif"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="acces_dossiers"' + (p.acces_dossiers !== false ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin voit toujours tous les onglets"' : '') + ' aria-label="Accès aux dossiers"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="outils_metier"' + (p.outils_metier !== false ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin voit toujours tous les onglets"' : '') + ' aria-label="Outils métier"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="acces_archives"' + (p.acces_archives || p.role === 'admin' ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin voit toujours les archives"' : '') + ' aria-label="Accès aux archives"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="acces_comptoir"' + (p.acces_comptoir || p.role === 'admin' ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin a tous les droits"' : '') + ' aria-label="Location et impressions"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="acces_facturation"' + (p.acces_facturation || p.role === 'admin' ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin a tous les droits"' : '') + ' aria-label="Devis et factures"></td><td><input type="checkbox" data-p="' + esc(p.id) + '" data-f="lecture_seule"' + (p.lecture_seule ? ' checked' : '') + (p.role === 'admin' ? ' disabled title="Un admin a tous les droits"' : '') + ' aria-label="Lecture seule"></td><td>' + n + '</td><td style="white-space:nowrap"><button class="btn small" type="button" data-env="' + esc(p.id) + '" title="Envoie au membre un e-mail pour choisir ou réinitialiser son mot de passe">Renvoyer l’e-mail</button> <button class="btn small sec" type="button" data-lien="' + esc(p.id) + '" title="Lien à transmettre vous-même (WhatsApp…)">Lien manuel</button>' + (p.id === me.id ? '' : ' <button class="btn small sec" type="button" data-sup="' + esc(p.id) + '" style="color:#b3261e;border-color:#b3261e" title="Supprimer ce compte">Supprimer</button>') + '</td></tr>';
    }).join('') + '</tbody></table>';
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-env]'), function (b) {
      b.addEventListener('click', function () {
        var p = team.filter(function (x) { return x.id === b.dataset.env; })[0]; b.disabled = true;
        equipeFn({ action: 'envoyer', id: b.dataset.env }).then(function (r) { b.disabled = false; if (r.erreur) { toast(r.erreur); return; } montrerLien(p ? p.nom : '', r.email, r.lien, false, r.envoye, r.raison); });
      });
    });
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-lien]'), function (b) {
      b.addEventListener('click', function () {
        var p = team.filter(function (x) { return x.id === b.dataset.lien; })[0]; b.disabled = true;
        equipeFn({ action: 'lien', id: b.dataset.lien }).then(function (r) { b.disabled = false; if (r.erreur) { toast(r.erreur); return; } montrerLien(p ? p.nom : '', r.email, r.lien, false); });
      });
    });
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-sup]'), function (b) {
      b.addEventListener('click', function () {
        var p = team.filter(function (x) { return x.id === b.dataset.sup; })[0]; if (!p) return;
        tmSupId = p.id;
        $('tmDlgText').textContent = 'Supprimer le compte de ' + p.nom + ' ? Il ne pourra plus se connecter. Si ce membre a déjà travaillé dans le cabinet (affaires, factures, feuilles de temps…), son compte sera seulement désactivé pour garder l’historique ; sinon il sera effacé définitivement.';
        $('tmDlg').classList.remove('hide'); $('tmDlgNo').focus();
      });
    });
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-f=actif]'), function (el) {
      el.addEventListener('change', function (e) {
        e.stopImmediatePropagation(); el.disabled = true;
        equipeFn({ action: el.checked ? 'reactiver' : 'desactiver', id: el.dataset.p }).then(function (r) {
          el.disabled = false;
          if (r.erreur) { el.checked = !el.checked; toast(r.erreur); return; }
          toast(r.actif ? 'Compte réactivé.' : 'Compte désactivé : le membre ne peut plus se connecter.'); loadAll();
        });
      });
    });
    Array.prototype.forEach.call($('teamList').querySelectorAll('[data-p]:not([data-f=actif])'), function (el) {
      el.addEventListener('change', function () {
        var o = {}; o[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value.trim();
        sb.from('profils').update(o).eq('id', el.dataset.p).then(function (r) { toast(r.error ? 'Modification refusée.' : 'Équipe mise à jour.'); if (!r.error) loadAll(); });
      });
    });
  }

  // ---------- nouveau membre (fonction serveur « equipe », réservée aux admins) ----------
  function equipeFn(body) {
    return sb.functions.invoke('equipe', { body: body }).then(function (r) {
      if (r.error) {
        var c = r.error.context;
        if (c && typeof c.json === 'function') return c.json().then(function (j) { return { erreur: j.erreur || r.error.message }; }, function () { return { erreur: r.error.message }; });
        return { erreur: r.error.message };
      }
      return r.data || { erreur: 'Réponse vide.' };
    }, function (e) { return { erreur: e.message }; });
  }
  function montrerLien(nom, email, lien, nouveau, envoye, raison) {
    $('tmRes').classList.remove('hide');
    if (envoye) {
      $('tmResT').textContent = (nouveau ? 'Compte créé pour ' : 'E-mail renvoyé à ') + (nom || email) + ' : un e-mail lui a été envoyé à ' + email + ' pour choisir son mot de passe.';
      $('tmManuel').classList.add('hide'); toast('E-mail envoyé à ' + email + '.');
    } else {
      var txt = 'Bonjour ' + (nom || '').split(' ')[0] + ', ' + (nouveau ? 'votre compte GéoPrisme est créé (identifiant : ' + email + '). ' : '') + 'ouvrez ce lien pour choisir votre mot de passe, puis connectez-vous sur geoprisme.com/controle : ' + lien;
      $('tmResT').textContent = (envoye === false ? 'L’e-mail n’a pas pu partir' + (raison ? ' (' + raison + ')' : '') + ' : transmettez ce lien vous-même à ' : (nouveau ? 'Compte créé pour ' : 'Lien de connexion pour ')) + (nom || email) + ' (' + email + ')';
      $('tmLienV').value = lien || ''; $('tmMsg').value = txt; $('tmManuel').classList.remove('hide');
    }
    $('tmRes').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function ajouterMembre(e) {
    e.preventDefault();
    var v = { action: 'creer', nom: $('tmNom').value.trim(), email: $('tmMail').value.trim(), initiales: $('tmIni').value.trim(), role: $('tmRole').value, acces_dossiers: $('tmAD').checked, outils_metier: $('tmOM').checked, acces_comptoir: $('tmCO').checked, acces_facturation: $('tmFA').checked, acces_archives: $('tmAR').checked };
    if (!v.nom || !v.email) { $('tmErr').textContent = 'Indiquez le nom et l’e-mail.'; return; }
    $('tmErr').textContent = ''; $('tmGo').disabled = true; $('tmGo').textContent = 'Création…';
    equipeFn(v).then(function (r) {
      $('tmGo').disabled = false; $('tmGo').textContent = 'Créer le compte';
      if (r.erreur) { $('tmErr').textContent = r.erreur; return; }
      $('tmForm').reset(); $('tmAD').checked = true; $('tmOM').checked = true;
      montrerLien(v.nom, r.email, r.lien, true, r.envoye, r.raison); if (!r.envoye) toast('Compte créé.'); loadAll();
    });
  }
  var tmSupId = null;
  function supprimerMembre() {
    if (!tmSupId) return; var id = tmSupId; tmSupId = null;
    $('tmDlgYes').disabled = true;
    equipeFn({ action: 'supprimer', id: id }).then(function (r) {
      $('tmDlgYes').disabled = false; $('tmDlg').classList.add('hide');
      if (r.erreur) { toast(r.erreur); return; }
      toast(r.supprime ? 'Compte supprimé.' : 'Ce membre a un historique dans le cabinet : son compte est désactivé (il ne peut plus se connecter) et ses travaux sont conservés.');
      loadAll();
    });
  }
  function suggestion() {
    if ($('tmMail').dataset.touche) return;
    var n = $('tmNom').value.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z\s-]/g, '').split(/\s+/).filter(Boolean);
    $('tmMail').value = n.length > 1 ? n[0] + '.' + n.slice(1).join('') + '@geoprisme.com' : n.length ? n[0] + '@geoprisme.com' : '';
    $('tmIni').value = n.map(function (x) { return x[0]; }).join('').toUpperCase().slice(0, 3);
  }

  // ---------- password change ----------
  function openPwd(recovery) { $('pwdDlg').classList.remove('hide'); $('pwdCancel').classList.toggle('hide', mdpForce); $('pwdLen').textContent = PARAM.longueur_mdp; $('pwdMsg').textContent = recovery ? 'Choisissez votre nouveau mot de passe.' : ''; $('pwd1').focus(); }
  function savePwd(e) {
    e.preventDefault(); var a = $('pwd1').value, b = $('pwd2').value;
    var lg = Math.max(6, +PARAM.longueur_mdp || 10), tr = mdpTrivial(a);
    if (a.length < lg) { $('pwdMsg').textContent = 'Au moins ' + lg + ' caractères.'; return; }
    if (tr) { $('pwdMsg').textContent = 'Mot de passe refusé : ' + tr + '.'; return; }
    if (a !== b) { $('pwdMsg').textContent = 'Les deux mots de passe sont différents.'; return; }
    sb.auth.updateUser({ password: a }).then(function (r) { $('pwd1').value = ''; $('pwd2').value = ''; if (r.error) { $('pwdMsg').textContent = 'Échec : ' + r.error.message; return; } noter('mdp_change'); mdpForce = false; $('pwdDlg').classList.add('hide'); toast('Mot de passe modifié.'); });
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
  $('tmDlgNo').addEventListener('click', function () { tmSupId = null; $('tmDlg').classList.add('hide'); });
  $('tmDlgYes').addEventListener('click', supprimerMembre);
  $('fQ').addEventListener('input', function (e) { filt.q = e.target.value; renderList(); });
  $('fStatut').addEventListener('change', function (e) { filt.statut = e.target.value; renderList(); });
  $('fTech').addEventListener('change', function (e) { filt.tech = e.target.value; renderList(); });
  $('btnRefresh').addEventListener('click', loadAll);
  $('fmClient').addEventListener('input', onClientInput);
  $('ivForm').addEventListener('submit', addIv);
  $('ivJour').addEventListener('change', function () { matPick($('ivMat'), $('ivJour').value); });
  $('clNew').addEventListener('click', function () { openClient(null); });
  $('clForm').addEventListener('submit', saveClientForm);
  $('clCancel').addEventListener('click', function () { clCur = null; $('clPanel').classList.add('hide'); });
  $('clDel').addEventListener('click', delClient);
  $('clQ').addEventListener('input', function (e) { clFilt.q = e.target.value; renderClients(); });
  $('clT').addEventListener('change', function (e) { clFilt.t = e.target.value; renderClients(); });
  $('btnPwd').addEventListener('click', function () { openPwd(false); });
  $('pwdForm').addEventListener('submit', savePwd);
  $('tmForm').addEventListener('submit', ajouterMembre);
  $('tmNom').addEventListener('input', suggestion);
  $('tmMail').addEventListener('input', function () { $('tmMail').dataset.touche = '1'; });
  $('tmCopy').addEventListener('click', function () { $('tmMsg').select(); (navigator.clipboard ? navigator.clipboard.writeText($('tmMsg').value) : Promise.reject()).then(function () { toast('Message copié.'); }, function () { document.execCommand('copy'); toast('Message copié.'); }); });
  $('tmWa').addEventListener('click', function () { var n = $('tmTel').value.replace(/\D/g, ''); if (n.length === 10) n = '225' + n; window.open('https://wa.me/' + n + '?text=' + encodeURIComponent($('tmMsg').value), '_blank', 'noopener'); });
  $('tmMailto').addEventListener('click', function () { var em = ($('tmResT').textContent.match(/\(([^)]+@[^)]+)\)/) || [])[1] || ''; location.href = 'mailto:' + encodeURIComponent(em) + '?subject=' + encodeURIComponent('Votre accès à l’espace GéoPrisme') + '&body=' + encodeURIComponent($('tmMsg').value); });
  $('pwdCancel').addEventListener('click', function () { if (!mdpForce) $('pwdDlg').classList.add('hide'); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { $('dlg').classList.add('hide'); $('tmDlg').classList.add('hide'); tmSupId = null; if (!mdpForce) $('pwdDlg').classList.add('hide'); } });
  init();
})();
