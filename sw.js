// El Club de la Gente — Service Worker básico
// Objetivo: que las páginas carguen más rápido en visitas repetidas y que
// haya algo mínimo que mostrar sin conexión. No es una app nativa ni
// pretende serlo -- solo cache-first para assets estáticos.
//
// IMPORTANTE sobre el caché: CSS/JS del sitio usan "?v=N" para forzar que el
// navegador pida la versión nueva cuando se edita un archivo (ver commits de
// este repo). El Cache API por defecto compara la URL completa, incluido el
// query string, así que cachear por URL exacta es seguro: al subir "?v=N" el
// Service Worker simplemente ve una URL nueva y no sirve nada viejo.

const CACHE_NAME = "ecdlg-static-v3";

// Extensiones que vale la pena cachear -- nunca HTML (las páginas cambian
// seguido y deben pedirse siempre a la red primero) ni llamadas a Supabase.
const EXTENSIONES_CACHEABLES = /\.(css|js|png|jpg|jpeg|svg|webp|woff2?)$/i;

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((nombres) =>
      Promise.all(nombres.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // nunca Supabase, Twilio, CDNs externos, etc.

  // Páginas (navegación): red primero, para que nunca se quede pegado en una
  // versión vieja del HTML -- si no hay red, se sirve lo último que sí cargó.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).then((res) => {
        const copia = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req, copia));
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  if (!EXTENSIONES_CACHEABLES.test(url.pathname)) return;

  // Assets estáticos: caché primero (rápido), y de paso se refresca en
  // segundo plano para la próxima visita.
  event.respondWith(
    caches.match(req).then((cacheado) => {
      const enRed = fetch(req).then((res) => {
        if (res.ok) {
          const copia = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copia));
        }
        return res;
      }).catch(() => cacheado);
      return cacheado || enRed;
    })
  );
});

// Notificaciones push -- el payload lo arma enviar-push.ts (Edge Function)
// como JSON {title, body, url}, así que acá solo hay que mostrarlo.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch (_) {}
  event.waitUntil(
    self.registration.showNotification(data.title || "El Club de la Gente", {
      body: data.body || "",
      icon: "icon-club.png",
      badge: "icon-club.png",
      data: { url: data.url || "/Perfil.html" },
    })
  );
});

// Al tocar la notificación: si ya hay una pestaña del Club abierta, la
// enfoca en vez de abrir una nueva.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/Perfil.html";
  event.waitUntil(
    clients.matchAll({ type: "window" }).then((lista) => {
      const abierta = lista.find((c) => c.url.includes(new URL(url, self.location).pathname));
      if (abierta) return abierta.focus();
      return clients.openWindow(url);
    })
  );
});
