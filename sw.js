/* Bridge English — Service Worker
   Guarda la app en el dispositivo para usarla sin conexión.
   Estrategia: responde desde la caché y actualiza en segundo plano
   (una versión nueva se ve en la siguiente visita). */

/* Sube este número en cada publicación nueva de la app. */
const PREFIX = 'bridge-english-';
const CACHE_NAME = PREFIX + 'v10';
const APP = './index.html';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  // Si la descarga falla, la instalación falla y sigue activa la versión anterior
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.add(new Request(APP, { cache: 'reload' })))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Borra solo las cachés antiguas de esta app (el dominio puede tener otras)
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Lo demás (por ejemplo, la sincronización con GitHub) va directo a la red
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !FONT_HOSTS.includes(url.hostname)) return;

  // La página de la app se guarda una sola vez, sin importar cómo se abra
  const scope = new URL(self.registration.scope).pathname;
  const isApp = req.mode === 'navigate' && (url.pathname === scope || url.pathname === scope + 'index.html');
  const key = isApp ? APP : req;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(key);
    const network = (isApp ? fetch(APP, { cache: 'no-cache' }) : fetch(req)).then((res) => {
      // La hoja de estilos de las fuentes llega como respuesta "opaca"
      if (res.ok || res.type === 'opaque') cache.put(key, res.clone()).catch(() => {});
      return res;
    });

    if (cached) {
      event.waitUntil(network.catch(() => {}));
      return cached;
    }
    try {
      return await network;
    } catch (error) {
      // Sin conexión y sin copia guardada: una navegación recibe la app
      const app = req.mode === 'navigate' && await cache.match(APP);
      return app || Response.error();
    }
  })());
});
