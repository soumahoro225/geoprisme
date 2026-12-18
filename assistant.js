/* Assistant guidé GéoPrisme : réponses fixes, puis passage sur WhatsApp. */
(function () {
  var WA = '2250779020540';

  var css = [
    '.gp-launch{position:fixed;right:24px;bottom:24px;z-index:60;display:flex;align-items:center;gap:10px;height:60px;padding:0 22px 0 18px;border:0;border-radius:999px;background:#c92a80;color:#fff;font:700 16px Inter,system-ui,sans-serif;box-shadow:0 6px 20px rgba(22,21,31,.25);cursor:pointer}',
    '.gp-launch:hover{background:#a8226a}',
    '.gp-panel{position:fixed;right:24px;bottom:96px;z-index:61;width:370px;max-width:calc(100vw - 32px);height:560px;max-height:calc(100vh - 120px);display:none;flex-direction:column;background:#fff;border-radius:20px;box-shadow:0 18px 50px rgba(22,21,31,.28);overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#16202a}',
    '.gp-panel.open{display:flex}',
    '.gp-head{background:#1f3266;color:#fff;padding:16px 18px;display:flex;align-items:center;gap:12px}',
    '.gp-head img{width:38px;height:38px;border-radius:10px;background:#fff;padding:4px;box-sizing:border-box}',
    '.gp-head strong{display:block;font:800 16px Montserrat,Inter,sans-serif}',
    '.gp-head span{font-size:13px;color:#d9def0}',
    '.gp-close{margin-left:auto;width:40px;height:40px;border:0;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;font-size:22px;line-height:1;cursor:pointer}',
    '.gp-log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#f8f8fb}',
    '.gp-msg{max-width:88%;padding:10px 14px;border-radius:16px;font-size:14.5px;line-height:1.5;white-space:pre-line}',
    '.gp-bot{background:#fff;border:1px solid #e6e5ee;border-bottom-left-radius:4px;align-self:flex-start}',
    '.gp-me{background:#1f3266;color:#fff;border-bottom-right-radius:4px;align-self:flex-end}',
    '.gp-choices{display:flex;flex-wrap:wrap;gap:8px;padding:12px 16px 16px;border-top:1px solid #e6e5ee;background:#fff}',
    '.gp-choices button,.gp-choices a{min-height:40px;padding:8px 14px;border-radius:999px;border:2px solid #1f3266;background:#fff;color:#1f3266;font:600 14px Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}',
    '.gp-choices button:hover{background:#e7eaf3}',
    '.gp-choices .gp-wa{background:#c92a80;border-color:#c92a80;color:#fff}',
    '.gp-form{display:flex;flex-direction:column;gap:8px;width:100%}',
    '.gp-form label{font-size:13px;font-weight:600;color:#34404b}',
    '.gp-form input{height:42px;border:1px solid #c9cbd8;border-radius:10px;padding:0 12px;font:15px Inter,system-ui,sans-serif}',
    '@media (max-width:640px){.gp-launch{right:16px;bottom:16px}.gp-launch .gp-txt{display:none}.gp-launch{padding:0 18px}.gp-panel{right:16px;bottom:88px;height:calc(100vh - 110px)}}'
  ].join('');
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var topics = {
    topo: { label: 'Levé ou implantation', me: 'J\'ai besoin d\'un levé ou d\'une implantation',
      text: 'Nous réalisons les levés de terrain, les implantations de bâtiments et de lots, le nivellement, les cubatures et les plans de récolement.\n\nUne équipe équipée (GNSS, station totale, niveau) se déplace à la journée, à la semaine ou au mois, toujours avec son opérateur.',
      service: 'un levé ou une implantation topographique' },
    foncier: { label: 'Bornage, lotissement, ACD', me: 'Je voudrais un bornage, un lotissement ou un ACD',
      text: 'Les bornages, lotissements et dossiers d\'ACD sont réalisés en partenariat avec un cabinet de géomètre-expert agréé, qui vérifie et signe les documents fonciers.\n\nNous préparons avec vous la liste des pièces à fournir.',
      service: 'un dossier foncier (bornage, lotissement ou ACD)' },
    drone: { label: 'Drone, cartographie, SIG', me: 'Je m\'intéresse au drone et à la cartographie',
      text: 'Relevés par drone, cartographie, SIG, modèles numériques de terrain et livrables numériques exploitables dans vos logiciels.',
      service: 'un relevé par drone ou de la cartographie' },
    print: { label: 'Imprimer des plans A0/A1', me: 'Je veux imprimer des plans',
      text: 'Impression de plans A0 et A1 en noir ou en couleur, le jour même, dès 1 exemplaire : A0 à partir de 3 000 F, A1 à partir de 2 000 F. Pliage A4 offert, 10 % de remise dès 10 exemplaires.\n\nCalculez le prix exact avec notre calculateur, puis envoyez vos fichiers (PDF de préférence) sur WhatsApp. Livraison possible sur chantier dans le Grand Abidjan.',
      service: 'l\'impression de plans A0/A1', print: true },
    interieur: { label: 'Plans intérieurs', me: 'J\'ai besoin de plans intérieurs',
      text: 'Relevés d\'intérieur et plans d\'état des lieux pour vos projets de rénovation, d\'aménagement ou de mise en location.',
      service: 'des plans intérieurs' },
    adressage: { label: 'Adressage de rue', me: 'Je m\'intéresse à l\'adressage',
      text: 'Dénomination et numérotation des voies, géolocalisation des bâtiments et cartographie d\'adressage pour les communes, les lotissements et les promoteurs.',
      service: 'un projet d\'adressage' }
  };

  var launch = document.createElement('button');
  launch.className = 'gp-launch'; launch.type = 'button';
  launch.setAttribute('aria-expanded', 'false'); launch.setAttribute('aria-controls', 'gp-panel');
  launch.setAttribute('aria-label', 'Ouvrir l\'assistant GéoPrisme');
  launch.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"></path></svg><span class="gp-txt">Besoin d\'aide ?</span>';

  var panel = document.createElement('div');
  panel.className = 'gp-panel'; panel.id = 'gp-panel';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Assistant GéoPrisme');
  panel.innerHTML = '<div class="gp-head"><img src="images/logo.png" alt=""><div><strong>GéoPrisme Ingénierie</strong><span>Devis sous 24 h</span></div><button type="button" class="gp-close" aria-label="Fermer">×</button></div><div class="gp-log" aria-live="polite"></div><div class="gp-choices"></div>';
  document.body.appendChild(panel); document.body.appendChild(launch);

  var log = panel.querySelector('.gp-log'), choices = panel.querySelector('.gp-choices');
  var started = false;

  function say(text, who) {
    var d = document.createElement('div');
    d.className = 'gp-msg ' + (who === 'me' ? 'gp-me' : 'gp-bot');
    d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight;
  }
  function btn(label, fn, cls) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    if (cls) b.className = cls; b.addEventListener('click', fn); choices.appendChild(b); return b;
  }
  function waLink(label, msg) {
    var a = document.createElement('a'); a.className = 'gp-wa';
    a.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(msg);
    a.target = '_blank'; a.rel = 'noopener'; a.textContent = label; choices.appendChild(a); return a;
  }
  function clear() { choices.innerHTML = ''; }

  function menu() {
    clear();
    Object.keys(topics).forEach(function (k) {
      var t = topics[k]; btn(t.label, function () { say(t.me, 'me'); answer(t); });
    });
    btn('Prendre un rendez-vous', rdv);
    btn('Zones et délais', zones); btn('Horaires et bureau', bureau);
    waLink('Parler à quelqu\'un', 'Bonjour GéoPrisme, j\'ai une question.');
  }
  function after(service) {
    clear();
    btn('Demander un devis', function () { say('Je voudrais un devis', 'me'); devis(service); }, 'gp-wa');
    btn('Autre question', function () { say('J\'ai une autre question', 'me'); say('Bien sûr, que souhaitez-vous savoir ?'); menu(); });
  }
  function answer(t) {
    say(t.text);
    if (t.print) {
      clear();
      var c = document.createElement('a'); c.href = '#tirages'; c.textContent = 'Calculer le prix'; c.addEventListener('click', function () { panel.classList.remove('open'); launch.setAttribute('aria-expanded', 'false'); }); choices.appendChild(c);
      waLink('Envoyer mes fichiers', 'Bonjour GéoPrisme, je souhaite faire imprimer des plans (format A0/A1). Je vous envoie mes fichiers.');
      btn('Autre question', function () { say('J\'ai une autre question', 'me'); say('Bien sûr, que souhaitez-vous savoir ?'); menu(); });
    } else after(t.service);
  }
  function devis(service) {
    say('Où se trouve le terrain ou le projet ? Ce n\'est pas obligatoire, mais cela nous aide à chiffrer plus vite.');
    clear();
    var f = document.createElement('form'); f.className = 'gp-form';
    f.innerHTML = '<label for="gp-lieu">Commune ou quartier</label><input id="gp-lieu" type="text" autocomplete="address-level2" placeholder="Ex. : Bingerville, Akwaba City">';
    choices.appendChild(f);
    var a = waLink('Continuer sur WhatsApp', '');
    function upd() {
      var lieu = f.querySelector('input').value.trim();
      a.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Bonjour GéoPrisme, je souhaite un devis pour ' + service + (lieu ? ' à ' + lieu : '') + '.');
    }
    f.addEventListener('input', upd); f.addEventListener('submit', function (e) { e.preventDefault(); a.click(); }); upd();
    btn('Retour', function () { menu(); });
    f.querySelector('input').focus();
  }
  function rdv() {
    say('Je voudrais prendre un rendez-vous', 'me');
    say('Choisissez un créneau de 30 minutes dans notre agenda, du lundi au vendredi entre 9 h et 18 h.');
    clear();
    var a = document.createElement('a'); a.className = 'gp-wa'; a.href = '#rendez-vous'; a.textContent = 'Voir les créneaux';
    a.addEventListener('click', function () { panel.classList.remove('open'); launch.setAttribute('aria-expanded', 'false'); });
    choices.appendChild(a);
    btn('Autre question', function () { say('J\'ai une autre question', 'me'); say('Bien sûr, que souhaitez-vous savoir ?'); menu(); });
  }
  function zones() {
    say('Où intervenez-vous ?', 'me');
    say('Partout en Côte d\'Ivoire : toutes les communes du Grand Abidjan, et aussi Yamoussoukro, Bouaké, San-Pédro, Daloa, Korhogo et le reste du pays.\n\nNous envoyons un devis sous 24 heures. Le délai d\'intervention dépend du lieu et de la taille du projet.');
    after('une intervention');
  }
  function bureau() {
    say('Quels sont vos horaires ?', 'me');
    say('Bureau : Cocody, route d\'Abatta, Abidjan.\nDu lundi au vendredi, de 9 h à 18 h.\nE-mail : contact@geoprisme.com');
    clear();
    var m = document.createElement('a'); m.href = 'https://www.google.com/maps/search/?api=1&query=5.3481917,-3.9235797';
    m.target = '_blank'; m.rel = 'noopener'; m.textContent = 'Voir sur Google Maps'; choices.appendChild(m);
    btn('Autre question', function () { say('J\'ai une autre question', 'me'); say('Bien sûr, que souhaitez-vous savoir ?'); menu(); });
  }

  function open() {
    panel.classList.add('open'); launch.setAttribute('aria-expanded', 'true');
    if (!started) { started = true; say('Bonjour et bienvenue chez GéoPrisme Ingénierie.\nComment pouvons-nous vous aider ?'); menu(); }
    var first = choices.querySelector('button,a,input'); if (first) first.focus();
  }
  function close() { panel.classList.remove('open'); launch.setAttribute('aria-expanded', 'false'); launch.focus(); }
  launch.addEventListener('click', function () { panel.classList.contains('open') ? close() : open(); });
  panel.querySelector('.gp-close').addEventListener('click', close);
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();
