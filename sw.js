// Aplicativo instalável: guarda só os arquivos do próprio site (telas, estilos, scripts, logo).
// Nada que venha do banco é guardado aqui: ingressos, perfis e financeiro sempre vêm da rede.
// Os mapas da missão ficam num cache à parte (cdb-mapas), apagado ao sair da conta.
const CACHE = 'cdb-v10';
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
