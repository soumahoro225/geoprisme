// GéoPrisme Levé – application de terrain (Android / Chrome)
// Connexion Bluetooth au récepteur (Web Serial RFCOMM), lecture NMEA, levé, carte, implantation, export.

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f3 = v => (v == null || !isFinite(v)) ? '–' : v.toFixed(3);
function toast(t, ms = 2800) { const el = $('toast'); el.textContent = t; el.classList.remove('hide'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.add('hide'), ms); }

// ------------------------------------------------------------ accès (session de l'espace interne)
try { if (!Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)) && !/[?&]demo/.test(location.search)) $('gate').style.display = 'flex'; } catch (e) { /* rien */ }

// ------------------------------------------------------------ projection UTM (Krüger, WGS84)
const A_ = 6378137, F_ = 1 / 298.257223563, K0 = 0.9996, N_ = F_ / (2 - F_);
const AA = A_ / (1 + N_) * (1 + N_ * N_ / 4 + N_ ** 4 / 64);
const AL = [N_ / 2 - 2 * N_ * N_ / 3 + 5 * N_ ** 3 / 16, 13 * N_ * N_ / 48 - 3 * N_ ** 3 / 5, 61 * N_ ** 3 / 240];
const BE = [N_ / 2 - 2 * N_ * N_ / 3 + 37 * N_ ** 3 / 96, N_ * N_ / 48 + N_ ** 3 / 15, 17 * N_ ** 3 / 480];
const DE = [2 * N_ - 2 * N_ * N_ / 3 - 2 * N_ ** 3, 7 * N_ * N_ / 3 - 8 * N_ ** 3 / 5, 56 * N_ ** 3 / 15];
export function toUTM(lat, lon, zone) {
  const phi = lat * Math.PI / 180, dl = (lon - (-183 + 6 * zone)) * Math.PI / 180, c = 2 * Math.sqrt(N_) / (1 + N_);
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - c * Math.atanh(c * Math.sin(phi)));
  const xi = Math.atan(t / Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.sqrt(1 + t * t));
  let x = eta, y = xi; for (let j = 1; j <= 3; j++) { x += AL[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); y += AL[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
  return [500000 + K0 * AA * x, K0 * AA * y];
}
export function fromUTM(x, y, zone) {
  const xi = y / (K0 * AA), eta = (x - 500000) / (K0 * AA);
  let xp = xi, ep = eta; for (let j = 1; j <= 3; j++) { xp -= BE[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); ep -= BE[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  const chi = Math.asin(Math.sin(xp) / Math.cosh(ep)); let lat = chi; for (let j = 1; j <= 3; j++) lat += DE[j - 1] * Math.sin(2 * j * chi);
  return [lat * 180 / Math.PI, (-183 + 6 * zone) + Math.atan2(Math.sinh(ep), Math.cos(xp)) * 180 / Math.PI];
}

// ------------------------------------------------------------ NMEA
const G = { q: -1, sats: null, hdop: null, pdop: null, lat: null, lon: null, alt: null, sep: 0, age: null, sLat: null, sLon: null, sAlt: null, cog: null, sog: null, t: 0, src: '' };
const listeners = new Set();
function nmeaOk(line) {
  const m = /^\$([^*]+)\*([0-9A-F]{2})\s*$/i.exec(line); if (!m) return false;
  let c = 0; for (const ch of m[1]) c ^= ch.charCodeAt(0); return c === parseInt(m[2], 16);
}
function dm(v, h) { if (!v) return null; const d = Math.floor(parseFloat(v) / 100), m = parseFloat(v) - d * 100; let x = d + m / 60; if (h === 'S' || h === 'W') x = -x; return x; }
export function parseNMEA(line) {
  line = line.trim(); if (!line.startsWith('$') || !nmeaOk(line)) return false;
  const f = line.slice(1, line.indexOf('*')).split(','), type = f[0].slice(-3);
  if (type === 'GGA') {
    G.lat = dm(f[2], f[3]); G.lon = dm(f[4], f[5]); G.q = parseInt(f[6] || '0', 10); G.sats = parseInt(f[7] || '0', 10);
    G.hdop = f[8] ? parseFloat(f[8]) : null; G.alt = f[9] ? parseFloat(f[9]) : null; G.sep = f[11] ? parseFloat(f[11]) : 0; G.age = f[13] ? parseFloat(f[13]) : null;
    G.t = Date.now(); listeners.forEach(fn => fn()); return 'GGA';
  }
  if (type === 'GST') { G.sLat = f[6] ? parseFloat(f[6]) : null; G.sLon = f[7] ? parseFloat(f[7]) : null; G.sAlt = f[8] ? parseFloat(f[8]) : null; G.gstT = Date.now(); return 'GST'; }
  if (type === 'GSA') { if (f[15]) G.pdop = parseFloat(f[15]); return 'GSA'; }
  if (type === 'RMC') { G.sog = f[7] ? parseFloat(f[7]) * 0.514444 : null; G.cog = f[8] ? parseFloat(f[8]) : null; return 'RMC'; }
  return type;
}
const QLAB = { '-1': 'Non connecté', 0: 'Pas de position', 1: 'Autonome', 2: 'DGPS', 4: 'FIX', 5: 'FLOAT', 6: 'Estimé', 9: 'SBAS' };
const sigH = () => (G.sLat != null && G.sLon != null && Date.now() - (G.gstT || 0) < 5000) ? Math.hypot(G.sLat, G.sLon) : null;

// ------------------------------------------------------------ stockage (IndexedDB, hors ligne)
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, ko) => { const r = indexedDB.open('gp-leve', 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); const s = d.createObjectStore('pts', { keyPath: 'id', autoIncrement: true }); s.createIndex('proj', 'proj'); }; r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  return dbp;
}
async function tx(store, mode, fn) { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction(store, mode), s = t.objectStore(store); const r = fn(s); t.oncomplete = () => ok(r instanceof IDBRequest ? r.result : r); t.onerror = () => ko(t.error); }); }
const kvGet = k => tx('kv', 'readonly', s => s.get(k));
const kvSet = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));
const ptsOf = async proj => { const d = await db(); return new Promise((ok, ko) => { const r = d.transaction('pts').objectStore('pts').index('proj').getAll(proj); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); };
const ptAdd = p => tx('pts', 'readwrite', s => s.add(p));
const ptDel = id => tx('pts', 'readwrite', s => s.delete(id));
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* rien */ }

// ------------------------------------------------------------ état de l'application
const S = { projets: [], proj: null, pts: [], cibles: [], target: null, plan: null, reg: { ant: 1.8, crs: 30, epochs: 5, maxH: 3, float: 0, zmode: 'msl' } };
const P = () => S.projets.find(p => p.id === S.proj);
async function init() {
  S.projets = (await kvGet('projets')) || [];
  if (!S.projets.length) { S.projets = [{ id: 'p' + Date.now(), nom: 'Chantier ' + new Date().toLocaleDateString('fr-FR'), crs: 30, cal: null }]; await kvSet('projets', S.projets); }
  S.reg = Object.assign(S.reg, (await kvGet('reglages')) || {});
  S.proj = (await kvGet('projetCourant')) || S.projets[0].id; if (!P()) S.proj = S.projets[0].id;
  await loadProj(); fillSettings();
}
async function loadProj() {
  S.pts = await ptsOf(S.proj); S.cibles = (await kvGet('cibles:' + S.proj)) || []; S.target = null; S.plan = null;
  const pl = await kvGet('plan:' + S.proj); if (pl) loadPlan(pl.name, pl.buf, true);
  renderProj(); renderLast(); renderTargets(); nextMat(); drawMap(); renderCal();
  try { const e = await navigator.storage.estimate(); $('stor').textContent = 'Stockage utilisé : ' + (e.usage / 1048576).toFixed(1) + ' Mo.'; } catch (e) { /* rien */ }
}
function renderProj() {
  $('proj').innerHTML = S.projets.map(p => `<option value="${p.id}"${p.id === S.proj ? ' selected' : ''}>${esc(p.nom)}</option>`).join('');
  $('hProj').textContent = '· ' + (P() ? P().nom : ''); $('crs').value = String(P().crs || 30);
}
$('proj').addEventListener('change', async () => { S.proj = $('proj').value; await kvSet('projetCourant', S.proj); loadProj(); });
$('bNewProj').addEventListener('click', async () => { const n = prompt('Nom du nouveau chantier'); if (!n) return; const p = { id: 'p' + Date.now(), nom: n.trim(), crs: P() ? P().crs : 30, cal: null }; S.projets.push(p); await kvSet('projets', S.projets); S.proj = p.id; await kvSet('projetCourant', S.proj); loadProj(); });
$('bRenProj').addEventListener('click', async () => { const n = prompt('Nouveau nom du chantier', P().nom); if (!n) return; P().nom = n.trim(); await kvSet('projets', S.projets); renderProj(); });
$('crs').addEventListener('change', async () => { P().crs = +$('crs').value; await kvSet('projets', S.projets); update(); });
function fillSettings() { $('pAnt').value = (+S.reg.ant).toFixed(3); $('epochs').value = String(S.reg.epochs); $('maxH').value = S.reg.maxH; $('acceptFloat').value = String(S.reg.float); $('zmode').value = S.reg.zmode; }
['pAnt', 'epochs', 'maxH', 'acceptFloat', 'zmode'].forEach(id => $(id).addEventListener('change', () => { S.reg = { ant: parseFloat(String($('pAnt').value).replace(',', '.')) || 0, epochs: +$('epochs').value, maxH: parseFloat(String($('maxH').value).replace(',', '.')) || 3, float: +$('acceptFloat').value, zmode: $('zmode').value, crs: S.reg.crs }; kvSet('reglages', S.reg); update(); }));

// ------------------------------------------------------------ position courante (projetée, calée)
function cur() {
  if (G.lat == null || G.q <= 0) return null;
  const z = P().crs || 30, [x, y] = toUTM(G.lat, G.lon, z), ant = S.reg.ant || 0;
  let Z = G.alt == null ? null : (S.reg.zmode === 'ell' ? G.alt + (G.sep || 0) : G.alt) - ant;
  const c = P().cal; return { x: x + (c ? c.dx : 0), y: y + (c ? c.dy : 0), z: Z == null ? null : Z + (c && c.dz != null ? c.dz : 0), rawX: x, rawY: y, rawZ: Z };
}
function update() {
  const q = G.q, el = $('hFix'); el.textContent = QLAB[q] || ('Qualité ' + q); el.className = 'fix f' + (q < 0 ? '' : q);
  $('hSat').textContent = G.sats ?? '–'; const h = sigH(); $('hH').textContent = h != null ? (h * 100).toFixed(1) + ' cm' : (G.hdop != null ? 'HDOP ' + G.hdop : '–');
  $('hV').textContent = G.sAlt != null && h != null ? (G.sAlt * 100).toFixed(1) + ' cm' : '–'; $('hAge').textContent = G.age != null ? G.age.toFixed(0) + ' s' : '–'; $('hSrc').textContent = G.src;
  const c = cur();
  $('cX').textContent = c ? f3(c.x) : '–'; $('cY').textContent = c ? f3(c.y) : '–'; $('cZ').textContent = c ? f3(c.z) : '–';
  $('cInfo').textContent = c ? `UTM ${P().crs}N${P().cal ? ' · calage appliqué' : ''} · antenne ${f3(S.reg.ant)} m${G.pdop ? ' · PDOP ' + G.pdop : ''}` : (G.src ? 'En attente d’une position…' : 'Connectez le récepteur dans l’onglet Chantier.');
  updStake(); if (scr === 'carte') drawMap();
}
listeners.add(() => { if (!update.raf) update.raf = requestAnimationFrame(() => { update.raf = 0; update(); }); });

// ------------------------------------------------------------ connexions
let port = null, reader = null, writer = null, geoId = null, demoT = null;
const log = [];
function feed(line) { if (line.length < 6) return; log.push(line); if (log.length > 40) log.shift(); if (scr === 'chantier' && $('nmea').offsetParent) $('nmea').textContent = log.join('\n'); parseNMEA(line); }
async function stopAll() {
  try { if (reader) { await reader.cancel(); reader = null; } } catch (e) { /* rien */ }
  try { if (writer) { writer.releaseLock(); writer = null; } } catch (e) { /* rien */ }
  try { if (port) { await port.close(); port = null; } } catch (e) { /* rien */ }
  if (geoId != null) { navigator.geolocation.clearWatch(geoId); geoId = null; }
  if (demoT) { clearInterval(demoT); demoT = null; }
  G.q = -1; G.src = ''; G.lat = null; $('bDisc').classList.add('hide'); update();
}
$('bDisc').addEventListener('click', stopAll);
$('bBt').addEventListener('click', async () => {
  if (!('serial' in navigator)) { $('connInfo').textContent = 'Ce navigateur ne sait pas se connecter en Bluetooth série. Utilisez Chrome à jour sur Android (ou sur ordinateur).'; return; }
  await stopAll();
  try {
    port = await navigator.serial.requestPort({ allowedBluetoothServiceClassIds: ['00001101-0000-1000-8000-00805f9b34fb'] });
    await port.open({ baudRate: 115200 });
    G.src = 'Bluetooth'; $('bDisc').classList.remove('hide'); $('connInfo').textContent = 'Connecté. Lecture des trames NMEA…';
    writer = port.writable ? port.writable.getWriter() : null;
    (async () => {
      const dec = new TextDecoder(); let buf = ''; reader = port.readable.getReader();
      try { for (;;) { const { value, done } = await reader.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.search(/\r?\n/)) >= 0) { feed(buf.slice(0, i)); buf = buf.slice(i + (buf[i] === '\r' ? 2 : 1)); } if (buf.length > 4096) buf = ''; } }
      catch (e) { $('connInfo').textContent = 'Connexion interrompue : ' + e.message; } finally { try { reader.releaseLock(); } catch (e) { /* rien */ } }
    })();
    setTimeout(() => { if (G.src === 'Bluetooth' && G.lat == null) $('connInfo').textContent = log.length ? 'Données reçues, mais pas encore de trame GGA valide. Le récepteur doit envoyer GGA (et GST) en Bluetooth.' : 'Aucune donnée reçue. Activez la sortie NMEA (GGA, GST) du récepteur vers le Bluetooth, ou envoyez la commande d’activation ci-dessous.'; }, 6000);
  } catch (e) { $('connInfo').textContent = e.name === 'NotFoundError' ? 'Aucun récepteur choisi. Appairez-le d’abord dans les réglages Bluetooth d’Android.' : 'Connexion impossible : ' + e.message; port = null; }
});
$('bCmd').addEventListener('click', async () => { if (!writer) { toast('Connectez d’abord le récepteur.'); return; } await writer.write(new TextEncoder().encode($('cmd').value + '\r\n')); toast('Commande envoyée.'); });
$('bGeo').addEventListener('click', async () => {
  await stopAll(); if (!navigator.geolocation) { toast('Géolocalisation indisponible.'); return; }
  G.src = 'GPS du téléphone'; $('bDisc').classList.remove('hide'); $('connInfo').textContent = 'GPS du téléphone : précision de quelques mètres, pour le repérage. Si l’application du récepteur fournit une « position fictive » Android, la précision RTK passe par ici.';
  geoId = navigator.geolocation.watchPosition(p => {
    const c = p.coords; G.lat = c.latitude; G.lon = c.longitude; G.alt = c.altitude; G.sep = 0; G.q = c.accuracy < 0.05 ? 4 : c.accuracy < 0.5 ? 5 : 1; G.sats = null; G.hdop = null;
    G.sLat = G.sLon = c.accuracy / Math.SQRT2; G.sAlt = c.altitudeAccuracy; G.gstT = Date.now(); G.cog = c.heading; G.sog = c.speed; G.t = Date.now(); listeners.forEach(fn => fn());
  }, e => toast('GPS : ' + e.message), { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
});
$('bDemo').addEventListener('click', async () => {
  await stopAll(); G.src = 'Démo'; $('bDisc').classList.remove('hide'); $('connInfo').textContent = 'Mode démo : position simulée en RTK FIX qui se déplace lentement (lotissement SICOR, Jacqueville).';
  let x = 343078, y = 577852, k = 0;
  const cs = s => { let c = 0; for (const ch of s) c ^= ch.charCodeAt(0); return '$' + s + '*' + c.toString(16).toUpperCase().padStart(2, '0'); };
  const ddm = (v, pos, neg, w) => { const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60; return String(d).padStart(w, '0') + m.toFixed(8).padStart(11, '0') + ',' + (v >= 0 ? pos : neg); };
  demoT = setInterval(() => {
    k++; if (k % 20 === 0) { x += 0.8; y -= 0.5; } // immobile, puis déplacement de 1 m toutes les 20 s
    const nx = x + (Math.random() - .5) * 0.012, ny = y + (Math.random() - .5) * 0.012, [lat, lon] = fromUTM(nx, ny, 30);
    feed(cs(`GNGGA,120000.00,${ddm(lat, 'N', 'S', 2)},${ddm(lon, 'E', 'W', 3)},4,24,0.6,${(6.42 + (Math.random() - .5) * 0.02).toFixed(3)},M,22.1,M,1.0,0000`));
    feed(cs('GNGST,120000.00,0.9,0.01,0.01,0,0.006,0.007,0.011')); feed(cs('GNGSA,A,3,,,,,,,,,,,,,1.1,0.6,0.9'));
  }, 1000);
});

// ------------------------------------------------------------ levé
const CODES = ['BOR', 'CLO', 'BAT', 'TN', 'AXE', 'VOI', 'REG', 'POT', 'ARB', 'MUR'];
$('codes').innerHTML = CODES.map(c => `<button type="button" data-c="${c}">${c}</button>`).join('');
$('codes').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('pCode').value = b.dataset.c; [...$('codes').children].forEach(x => x.classList.toggle('on', x === b)); });
$('pCode').addEventListener('input', () => [...$('codes').children].forEach(x => x.classList.toggle('on', x.dataset.c === $('pCode').value.trim().toUpperCase())));
function nextMat() {
  const ms = S.pts.map(p => p.mat); if (!ms.length) { if (!$('pMat').value) $('pMat').value = '1'; return; }
  const last = ms[ms.length - 1], m = /^(.*?)(\d+)$/.exec(last);
  let v = m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') : last + '1';
  while (ms.includes(v)) { const k = /^(.*?)(\d+)$/.exec(v); v = k[1] + String(+k[2] + 1).padStart(k[2].length, '0'); }
  $('pMat').value = v;
}
function collect(n, maxMs) {
  // moyenne de n positions successives acceptables
  return new Promise((ok, ko) => {
    const got = []; let last = 0; const t0 = Date.now();
    const fn = () => {
      if (G.t === last) return; last = G.t;
      const fixOk = G.q === 4 || (S.reg.float && G.q === 5) || (G.src !== 'Bluetooth' && G.src !== 'Démo');
      if (!fixOk) return; const h = sigH(); if (h != null && h * 100 > S.reg.maxH && G.src !== 'GPS du téléphone') return;
      const c = cur(); if (!c) return; got.push({ c, q: G.q, h, v: G.sAlt, sats: G.sats, pdop: G.pdop });
      $('mProg').firstElementChild.style.width = (100 * got.length / n) + '%';
      if (got.length >= n) { listeners.delete(fn); clearInterval(tm); ok(got); }
    };
    const tm = setInterval(() => { if (Date.now() - t0 > maxMs) { listeners.delete(fn); clearInterval(tm); ko(new Error(got.length ? 'Seulement ' + got.length + ' mesure(s) valide(s) sur ' + n + '.' : 'Aucune mesure valide : position non FIX ou précision insuffisante.')); } }, 300);
    listeners.add(fn);
  });
}
function avg(got) {
  const n = got.length, m = k => got.reduce((s, g) => s + (g.c[k] ?? 0), 0) / n;
  const x = m('x'), y = m('y'), z = got.every(g => g.c.z != null) ? m('z') : null;
  const sd = n > 1 ? Math.sqrt(got.reduce((s, g) => s + (g.c.x - x) ** 2 + (g.c.y - y) ** 2, 0) / (n - 1)) : 0;
  const L = got[n - 1]; return { x, y, z, sd, q: Math.min(...got.map(g => g.q)) === 4 ? 'FIXED' : got.some(g => g.q === 5) ? 'FLOAT' : 'AUTONOME', h: L.h, v: L.v, sats: L.sats, pdop: L.pdop, rawX: got.reduce((s, g) => s + g.c.rawX, 0) / n, rawY: got.reduce((s, g) => s + g.c.rawY, 0) / n, rawZ: z == null ? null : got.reduce((s, g) => s + g.c.rawZ, 0) / n };
}
async function measure(extra = {}) {
  if (G.q < 0) { toast('Connectez d’abord le récepteur (onglet Chantier).'); return null; }
  const mat = $('pMat').value.trim(); if (!mat && !extra.cal) { toast('Saisissez un matricule.'); return null; }
  if (!extra.cal && S.pts.some(p => p.mat === mat) && !confirm('Le matricule ' + mat + ' existe déjà. Enregistrer quand même ?')) return null;
  const btns = [$('bMes'), $('bStakeMes'), $('bCal')]; btns.forEach(b => b.disabled = true); $('mProg').classList.remove('hide'); $('mProg').firstElementChild.style.width = '0'; $('mMsg').innerHTML = '';
  try {
    const got = await collect(S.reg.epochs, 15000 + S.reg.epochs * 2500); const a = avg(got);
    if (extra.cal) return a;
    const p = { proj: S.proj, mat, code: $('pCode').value.trim().toUpperCase(), note: $('pNote').value.trim(), x: a.x, y: a.y, z: a.z, ant: S.reg.ant, sol: a.q, hrms: a.h, vrms: a.v, pdop: a.pdop, sats: a.sats, n: got.length, sd: a.sd, t: new Date().toISOString(), cal: !!P().cal, src: G.src, cible: extra.cible || '' };
    p.id = await ptAdd(p); S.pts.push(p);
    if (navigator.vibrate) navigator.vibrate(120);
    const bouge = a.sd > Math.max(0.02, S.reg.maxH / 100);
    $('mMsg').innerHTML = `<div class="msg ${p.sol === 'FIXED' && !bouge ? 'ok' : 'warn'}">${bouge ? 'Attention : la canne a bougé pendant la mesure. ' : ''}Point <b>${esc(mat)}</b> enregistré · ${p.sol} · ${got.length} mesure(s), dispersion ${(a.sd * 100).toFixed(1)} cm${extra.ecart ? ' · écart à la cible ' + extra.ecart : ''}</div>`;
    $('pNote').value = ''; nextMat(); renderLast(); renderTargets(); return p;
  } catch (e) { $('mMsg').innerHTML = `<div class="msg ko">${esc(e.message)}</div>`; return null; }
  finally { btns.forEach(b => b.disabled = false); $('mProg').classList.add('hide'); }
}
$('bMes').addEventListener('click', () => measure());
function renderLast() {
  const L = S.pts.slice(-8).reverse();
  $('last').innerHTML = L.length ? '<table><tr><th>Mat.</th><th>X</th><th>Y</th><th>Z</th><th>Code</th><th></th></tr>' + L.map(p => `<tr><td><b>${esc(p.mat)}</b></td><td class="n">${f3(p.x)}</td><td class="n">${f3(p.y)}</td><td class="n">${f3(p.z)}</td><td>${esc(p.code)}${p.sol !== 'FIXED' ? ' <span style="color:#8a5a00">' + p.sol + '</span>' : ''}</td><td><button data-del="${p.id}" style="border:0;background:none;color:#b3261e;font-size:18px" aria-label="Supprimer le point ${esc(p.mat)}">×</button></td></tr>`).join('') + `</table><p class="muted" style="margin:6px 0 0">${S.pts.length} point(s) dans ce chantier.</p>` : 'Aucun point.';
}
$('last').addEventListener('click', async e => { const b = e.target.closest('[data-del]'); if (!b) return; const p = S.pts.find(x => x.id === +b.dataset.del); if (!p || !confirm('Supprimer le point ' + p.mat + ' ?')) return; await ptDel(p.id); S.pts = S.pts.filter(x => x !== p); renderLast(); renderTargets(); drawMap(); });

// ------------------------------------------------------------ calage sur point connu
function renderCal() { const c = P().cal; $('calInfo').textContent = c ? `Calage actif : ΔX ${f3(c.dx)} m, ΔY ${f3(c.dy)} m, ΔZ ${c.dz == null ? '–' : f3(c.dz)} m (point ${c.ref || ''}, ${new Date(c.t).toLocaleString('fr-FR')}).` : 'Aucun calage : coordonnées brutes du récepteur.'; }
$('bCal').addEventListener('click', async () => {
  const kx = parseFloat(String($('kX').value).replace(',', '.')), ky = parseFloat(String($('kY').value).replace(',', '.')), kzs = String($('kZ').value).replace(',', '.').trim();
  if (!isFinite(kx) || !isFinite(ky)) { toast('Saisissez le X et le Y du point connu.'); return; }
  const a = await measure({ cal: true }); if (!a) return;
  const c = { dx: kx - a.rawX, dy: ky - a.rawY, dz: kzs && a.rawZ != null ? parseFloat(kzs) - a.rawZ : null, t: Date.now(), ref: kx.toFixed(3) + ' / ' + ky.toFixed(3) };
  if (Math.hypot(c.dx, c.dy) > 50 && !confirm('Translation de ' + Math.hypot(c.dx, c.dy).toFixed(1) + ' m : c’est beaucoup. Vérifiez les coordonnées saisies et la projection. Appliquer quand même ?')) return;
  P().cal = c; await kvSet('projets', S.projets); renderCal(); update(); toast('Calage appliqué.');
});
$('bCalReset').addEventListener('click', async () => { if (!P().cal || !confirm('Annuler le calage ? Les points déjà levés ne changent pas.')) return; P().cal = null; await kvSet('projets', S.projets); renderCal(); update(); });

// ------------------------------------------------------------ import
let D = null, libre = null;
async function core() { if (!D) D = await import('../dt/dt-core.js?v=3'); return D; }
async function loadPlan(name, buf, silent) {
  try {
    const d = await core(); const head = new TextDecoder('latin1').decode(new Uint8Array(buf.slice(0, 6)));
    let M;
    if (/\.dwg$/i.test(name) || /^AC10\d\d/.test(head)) {
      if (!libre) { const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js'); libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type }; }
      const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG); if (!data) throw new Error('DWG illisible'); M = d.fromLibreDwg(libre.lib.convert(data));
    } else M = d.parseDXF(buf);
    const org = d.robustExtents(M); S.plan = { name, M, org: [Math.round((org[0] + org[2]) / 2), Math.round((org[1] + org[3]) / 2)] };
    buildPlanPath(); if (!silent) { toast('Plan chargé : ' + M.polys.length + ' traits.'); fitAll(); }
    $('impInfo').textContent = 'Plan : ' + name + ' (' + M.polys.length + ' traits).';
  } catch (e) { toast('Plan illisible : ' + e.message); }
}
$('fPlan').addEventListener('change', async () => { const f = $('fPlan').files[0]; if (!f) return; const buf = await f.arrayBuffer(); await kvSet('plan:' + S.proj, { name: f.name, buf }); loadPlan(f.name, buf); });
$('fPts').addEventListener('change', async () => {
  const f = $('fPts').files[0]; if (!f) return; const txt = await f.text(); const lines = txt.split(/\r?\n/).filter(l => l.trim());
  const sep = (lines[0].match(/;/g) || []).length >= 2 ? ';' : (lines[0].match(/\t/g) || []).length >= 2 ? '\t' : ',';
  const out = []; for (const l of lines) { const c = l.split(sep).map(s => s.trim().replace(/^"|"$/g, '')); const x = parseFloat((c[1] || '').replace(',', '.')), y = parseFloat((c[2] || '').replace(',', '.')); if (!isFinite(x) || !isFinite(y)) continue; out.push({ mat: c[0], x, y, z: parseFloat((c[3] || '').replace(',', '.')), code: c[4] || '', src: 'import' }); }
  S.cibles = out; await kvSet('cibles:' + S.proj, out); renderTargets(); drawMap(); $('impInfo').textContent = out.length + ' point(s) à implanter importé(s) depuis ' + f.name + '.';
});

// ------------------------------------------------------------ export
function dl(name, content, type) { const u = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
const fname = () => (P().nom || 'chantier').replace(/[^\w\-]+/g, '_') + '_' + new Date().toISOString().slice(0, 10);
$('bCsv').addEventListener('click', () => {
  if (!S.pts.length) { toast('Aucun point à exporter.'); return; }
  const q = v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = ['Matricule;X;Y;Z;Code;Solution;HRMS;VRMS;PDOP;Sats;AntH;Date;NbMesures;Dispersion;Cale;Remarque'].concat(S.pts.map(p => [p.mat, f3(p.x), f3(p.y), p.z == null ? '' : f3(p.z), p.code, p.sol, p.hrms == null ? '' : p.hrms.toFixed(3), p.vrms == null ? '' : p.vrms.toFixed(3), p.pdop ?? '', p.sats ?? '', f3(p.ant), new Date(p.t).toLocaleString('sv-SE').slice(0, 19), p.n, (p.sd || 0).toFixed(3), p.cal ? 'O' : 'N', p.note].map(q).join(';')));
  dl(fname() + '.csv', rows.join('\r\n') + '\r\n', 'text/csv');
});
$('bDxf').addEventListener('click', () => {
  if (!S.pts.length) { toast('Aucun point à exporter.'); return; }
  const o = []; const w = (c, v) => o.push(c, v);
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const p of S.pts) { const L = 'PTS_' + (p.code || 'SANS_CODE').replace(/[^\w]/g, '_'); w(0, 'POINT'); w(8, L); w(10, p.x.toFixed(4)); w(20, p.y.toFixed(4)); w(30, (p.z ?? 0).toFixed(4)); w(0, 'TEXT'); w(8, 'MATRICULES'); w(10, (p.x + 0.3).toFixed(4)); w(20, (p.y + 0.3).toFixed(4)); w(30, (p.z ?? 0).toFixed(4)); w(40, '0.5'); w(1, p.mat); }
  w(0, 'ENDSEC'); w(0, 'EOF'); dl(fname() + '.dxf', o.join('\r\n') + '\r\n', 'application/dxf');
});

// ------------------------------------------------------------ carte
const cv = $('map'), ctx = cv.getContext('2d'); let W = 0, H = 0, dpr = 1; const V = { s: 2, cx: 0, cy: 0, org: null };
function resize() { dpr = window.devicePixelRatio || 1; const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
function origin() { if (!V.org) { const c = cur(); V.org = S.plan ? S.plan.org : c ? [Math.round(c.x), Math.round(c.y)] : S.pts.length ? [Math.round(S.pts[0].x), Math.round(S.pts[0].y)] : S.cibles.length ? [Math.round(S.cibles[0].x), Math.round(S.cibles[0].y)] : [0, 0]; } return V.org; }
function buildPlanPath() { const o = S.plan.org; V.org = o; const p = new Path2D(); for (const pl of S.plan.M.polys) { pl.pts.forEach((q, i) => i ? p.lineTo(q[0] - o[0], q[1] - o[1]) : p.moveTo(q[0] - o[0], q[1] - o[1])); if (pl.closed) p.closePath(); } S.plan.path = p; }
const scr2w = (px, py) => { const o = origin(); return [(px - W / 2) / V.s + V.cx + o[0], -(py - H / 2) / V.s + V.cy + o[1]]; };
const w2scr = (x, y) => { const o = origin(); return [(x - o[0] - V.cx) * V.s + W / 2, -(y - o[1] - V.cy) * V.s + H / 2]; };
function drawMap() {
  if (scr !== 'carte') return; if (!W) resize(); const o = origin();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = '#fbfcfe'; ctx.fillRect(0, 0, W, H);
  if (S.plan && S.plan.path) { ctx.setTransform(dpr * V.s, 0, 0, -dpr * V.s, dpr * (W / 2 - V.cx * V.s), dpr * (H / 2 + V.cy * V.s)); ctx.strokeStyle = '#8a8f98'; ctx.lineWidth = 1 / V.s; ctx.stroke(S.plan.path); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  ctx.font = '600 12px Inter, Arial, sans-serif'; ctx.textBaseline = 'bottom';
  for (const t of S.cibles) { const [x, y] = w2scr(t.x, t.y); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; ctx.fillStyle = '#1f3266'; ctx.fillRect(x - 4, y - 4, 8, 8); if (V.s > 3) ctx.fillText(t.mat, x + 6, y - 4); }
  for (const p of S.pts) { const [x, y] = w2scr(p.x, p.y); if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue; ctx.fillStyle = '#c92a80'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); if (V.s > 3) { ctx.fillStyle = '#16202a'; ctx.fillText(p.mat, x + 6, y - 4); } }
  const c = cur();
  if (S.target) { const [tx, ty] = w2scr(S.target.x, S.target.y); ctx.strokeStyle = '#1f9d55'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(tx, ty, 10, 0, 7); ctx.stroke(); if (c) { const [x, y] = w2scr(c.x, c.y); ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]); } }
  if (c) { const [x, y] = w2scr(c.x, c.y); const h = sigH(); if (h) { ctx.fillStyle = 'rgba(31,79,209,.15)'; ctx.beginPath(); ctx.arc(x, y, Math.max(6, h * V.s), 0, 7); ctx.fill(); } ctx.fillStyle = '#1f4fd1'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 7, 0, 7); ctx.fill(); ctx.stroke(); }
  // échelle
  const m = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find(v => v * V.s > 60) || 1000; ctx.fillStyle = '#16202a'; ctx.fillRect(12, H - 18, m * V.s, 4); ctx.textBaseline = 'alphabetic'; ctx.fillText(m + ' m', 12, H - 24);
}
function fitAll() {
  const P2 = [...S.pts, ...S.cibles].map(p => [p.x, p.y]); const c = cur(); if (c) P2.push([c.x, c.y]);
  let b; if (S.plan) { const d = S.plan.M; b = D.robustExtents(d); } else if (P2.length) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of P2) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; } else return;
  resize(); const o = origin(); V.s = Math.min(W / Math.max(20, b[2] - b[0]), H / Math.max(20, b[3] - b[1])) * 0.9; V.cx = (b[0] + b[2]) / 2 - o[0]; V.cy = (b[1] + b[3]) / 2 - o[1]; drawMap();
}
$('bFitAll').addEventListener('click', fitAll);
$('bCenter').addEventListener('click', () => { const c = cur(); if (!c) { toast('Pas de position.'); return; } const o = origin(); V.cx = c.x - o[0]; V.cy = c.y - o[1]; if (V.s < 5) V.s = 10; drawMap(); });
{
  const ptrs = new Map(); let down = null, moved = false, pinch = null;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]); down = [e.offsetX, e.offsetY]; moved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: V.s }; } });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; const pr = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.offsetX, e.offsetY]);
    if (ptrs.size === 2 && pinch) { const [a, b] = [...ptrs.values()]; V.s = pinch.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d; moved = true; drawMap(); return; }
    if (down && Math.hypot(e.offsetX - down[0], e.offsetY - down[1]) > 6) moved = true;
    if (moved) { V.cx -= (e.offsetX - pr[0]) / V.s; V.cy += (e.offsetY - pr[1]) / V.s; drawMap(); }
  });
  cv.addEventListener('pointerup', e => { const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (was && !moved && !ptrs.size) tapMap(e.offsetX, e.offsetY); });
  cv.addEventListener('wheel', e => { e.preventDefault(); const b = scr2w(e.offsetX, e.offsetY); V.s *= Math.exp(-e.deltaY * 0.0015); const a = scr2w(e.offsetX, e.offsetY); V.cx += b[0] - a[0]; V.cy += b[1] - a[1]; drawMap(); }, { passive: false });
}
function tapMap(px, py) {
  let best = null, bd = 22;
  const cand = [...S.cibles.map(t => ({ ...t, kind: 'cible' })), ...S.pts.map(p => ({ mat: p.mat, x: p.x, y: p.y, z: p.z, code: p.code, kind: 'levé' }))];
  for (const t of cand) { const [x, y] = w2scr(t.x, t.y); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = t; } }
  if (!best && S.plan) { // sommet du plan le plus proche
    const [wx, wy] = scr2w(px, py), r = bd / V.s;
    for (const pl of S.plan.M.polys) for (const q of pl.pts) { if (Math.abs(q[0] - wx) > r || Math.abs(q[1] - wy) > r) continue; const [x, y] = w2scr(q[0], q[1]); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = { mat: 'Sommet ' + q[0].toFixed(2) + ' ' + q[1].toFixed(2), x: q[0], y: q[1], z: NaN, code: pl.l, kind: 'plan' }; } }
  }
  if (best) { setTarget(best); toast('Cible : ' + best.mat + ' — onglet Implanter.'); }
}

// ------------------------------------------------------------ implantation
function setTarget(t) { S.target = t; $('tName').textContent = 'Cible : ' + t.mat; $('tXY').textContent = `X ${f3(t.x)} · Y ${f3(t.y)}${isFinite(t.z) ? ' · Z ' + f3(t.z) : ''}${t.code ? ' · ' + t.code : ''}`; updStake(); drawMap(); }
function updStake() {
  const t = S.target, c = cur(); if (!t || !c) { $('tDist').textContent = '–'; $('tDN').textContent = '–'; $('tDE').textContent = '–'; $('tDZ').textContent = ''; return; }
  const dE = t.x - c.x, dN = t.y - c.y, d = Math.hypot(dE, dN);
  $('tDist').textContent = d < 10 ? (d * 100).toFixed(1) + ' cm' : d.toFixed(2) + ' m';
  $('tDN').textContent = (dN >= 0 ? '+' : '') + dN.toFixed(3); $('tDE').textContent = (dE >= 0 ? '+' : '') + dE.toFixed(3);
  $('tDZ').textContent = isFinite(t.z) && c.z != null ? `Déblai / remblai : ${(c.z - t.z >= 0 ? 'déblai ' : 'remblai ')}${Math.abs(c.z - t.z).toFixed(3)} m` : '';
  const az = Math.atan2(dE, dN) * 180 / Math.PI; $('arrowG').setAttribute('transform', `rotate(${az.toFixed(1)})`);
  const on = d < 0.02; $('onTarget').classList.toggle('hide', !on); $('arrowG').style.opacity = on ? 0 : 1;
  if (on && navigator.vibrate && !updStake.v) { navigator.vibrate([60, 40, 60]); updStake.v = 1; } if (!on) updStake.v = 0;
}
function renderTargets() {
  const q = ($('tSearch').value || '').trim().toLowerCase();
  const L = [...S.cibles.map(t => ({ ...t, kind: 'à implanter' })), ...S.pts.map(p => ({ mat: p.mat, x: p.x, y: p.y, z: p.z, code: p.code, kind: 'levé' }))].filter(t => !q || String(t.mat).toLowerCase().includes(q) || String(t.code).toLowerCase().includes(q)).slice(0, 200);
  $('tList').innerHTML = L.length ? '<table>' + L.map((t, i) => `<tr data-i="${i}" style="cursor:pointer"><td><b>${esc(t.mat)}</b><br><span class="muted">${esc(t.kind)}${t.code ? ' · ' + esc(t.code) : ''}</span></td><td class="n">${f3(t.x)}<br>${f3(t.y)}</td></tr>`).join('') + '</table>' : '<p class="muted">Importez un CSV de points à implanter (onglet Chantier) ou touchez la carte.</p>';
  $('tList').onclick = e => { const r = e.target.closest('tr[data-i]'); if (r) setTarget(L[+r.dataset.i]); };
}
$('tSearch').addEventListener('input', renderTargets);
$('bStakeMes').addEventListener('click', async () => {
  if (S.target && !$('pCode').value) $('pCode').value = S.target.code || '';
  const c = cur(); const ec = S.target && c ? Math.hypot(S.target.x - c.x, S.target.y - c.y) : null;
  await measure({ cible: S.target ? S.target.mat : '', ecart: ec != null ? (ec * 100).toFixed(1) + ' cm' : '' });
});

// ------------------------------------------------------------ navigation
let scr = 'leve';
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
  scr = b.dataset.s; document.querySelectorAll('nav button').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
  document.querySelectorAll('.scr').forEach(s => s.classList.toggle('on', s.id === 's-' + scr));
  if (scr === 'carte') { resize(); if (V.s === 2 && !V.fitted) { V.fitted = 1; fitAll(); } drawMap(); }
  if (scr === 'impl') renderTargets();
  if (scr === 'chantier') $('nmea').textContent = log.join('\n');
}));
addEventListener('resize', () => { if (scr === 'carte') { resize(); drawMap(); } });
window.__gpLeve = { G, S, parseNMEA, toUTM, fromUTM };

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
init().then(update);
