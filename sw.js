// Guarda o jogo todo no telemóvel. Muda VERSAO sempre que publicares alterações.
const VERSAO = 'casario-4';
const FILES = [
  './', 'index.html', 'style.css', 'manifest.webmanifest', 'vendor/three.min.js', 'vendor/bricolage.woff2',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['main', 'ui', 'tools', 'ops', 'world', 'house', 'rooms', 'store', 'geometry', 'materials', 'surfaces', 'shading', 'gi', 'gi-worker', 'post', 'life', 'weather', 'terrain', 'catalog', 'catalog2', 'walk', 'saves', 'sound', 'sample', 'icons'].map((f) => `src/${f}.js`),
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO && k.startsWith('casario-')).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(async (c) => (await c.match(e.request, { ignoreSearch: true })) || fetch(e.request)));
});
