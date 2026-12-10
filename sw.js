// Aplicativo instalável: guarda só os arquivos do próprio site (telas, estilos, scripts, logo).
// Nada que venha do banco é guardado aqui: ingressos, perfis e financeiro sempre vêm da rede.
// Os mapas da missão ficam num cache à parte (cdb-mapas), apagado ao sair da conta.
const CACHE = 'cdb-v11';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'assets/logo-96.webp', 'assets/logo-96.png']).catch(() => {}))); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'cdb-mapas').map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', (e) => { if (e.data === 'limpar') { caches.delete(CACHE); caches.delete('cdb-mapas'); } });
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') { // telas: rede primeiro; sem rede, abre a última versão guardada
    e.respondWith(fetch(req).then((r) => { if (r.ok && !/^\/(evento|campo|operador|unidade|airsoft|campos|eventos)(\/|$)/.test(url.pathname)) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); } return r; })
      .catch(() => caches.match(req).then((r) => r || caches.match('./'))));
    return;
  }
  if (!/\.(js|css|png|jpg|webp|svg|woff2?|webmanifest)$/.test(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((guardado) => {
    const rede = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => guardado);
    return guardado || rede;
  })));
});

// Avisos no celular: com o app aberto na tela, quem toca o som de ferrolho é o próprio app; fechado, o celular mostra a notificação
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { titulo: e.data ? e.data.text() : '' }; }
  const titulo = d.titulo || 'Airsoft Base Brasil';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const aberto = cs.find((c) => c.visibilityState === 'visible' && c.focused);
    if (aberto) { aberto.postMessage({ tipo: 'push', ...d }); return undefined; }
    return self.registration.showNotification(titulo, {
      body: d.texto || '', icon: new URL('assets/icone-192.png', self.registration.scope).href, badge: new URL('assets/badge-96.png', self.registration.scope).href,
      tag: d.id || undefined, renotify: true, vibrate: [60, 40, 60, 40, 140], data: { link: d.link || '#/avisos' },
    });
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = (e.notification.data && e.notification.data.link) || '#/avisos';
  const url = new URL(link.startsWith('#') ? './' + link : link, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) return c.focus().then((f) => (f || c).navigate(url)).catch(() => self.clients.openWindow(url));
    return self.clients.openWindow(url);
  }));
});
