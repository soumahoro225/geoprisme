// GéoPrisme Levé – fonctionnement hors ligne
const C = 'gp-leve-v1';
const SHELL = ['./', './index.html', './leve.js?v=1', './manifest.webmanifest', './icon-192.png', './icon-512.png', '../dt/dt-core.js?v=3', '../../images/logo.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // réseau d'abord (mises à jour), cache si hors ligne ; le lecteur DWG est mis en cache à la première utilisation
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || caches.match(e.request, { ignoreSearch: true }))));
});
