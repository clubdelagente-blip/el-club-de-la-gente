// enviar-push — El Club de la Gente
// Supabase Edge Function · JWT: OFF (la llama el Database Webhook de Supabase
// sobre "notificaciones_miembro", no un usuario -- ver nota de seguridad abajo)
//
// Cada vez que CUALQUIER función inserta una fila en "notificaciones_miembro"
// (aprobar-membresia.ts, revisar-membresias.ts, regalar-vitalicia.ts,
// validar-referidos.ts, verificar-comprobante.ts, verificar-foto-perfil.ts,
// avisar-eventos-educacion.ts), el Database Webhook configurado en Supabase
// llama esta función con esa misma fila -- así que agregar un aviso nuevo en
// cualquiera de esas funciones manda push automáticamente, sin tocar nada acá.
//
// SEGURIDAD: como el JWT está OFF (el webhook no manda un token de usuario),
// cualquiera que adivinara esta URL podría mandar push arbitrarios a
// cualquiera si no se valida nada. Por eso exige el header "x-push-secret"
// con el mismo valor configurado como header custom del webhook en Supabase
// (ver PUSH_WEBHOOK_SECRET en los Secrets) -- sin eso, 401 directo.
//
// POST (body = payload estándar de un Database Webhook de Supabase)
// { type: "INSERT", table: "notificaciones_miembro", record: { miembro_id, titulo, cuerpo, url, imagen_url, ... } }
//
// "url" es opcional -- a dónde abrir al tocar la notificación. Si la fila no
// trae "url" (la mayoría de las 7 funciones de arriba no lo mandan), cae a
// Perfil.html de toda la vida.
//
// "imagen_url" es opcional (la pone notificar-categoria.ts cuando la
// notificación es de un aliado puntual) -- si viene, el push se manda con
// foto grande, no solo texto. "badge" se calcula acá mismo (cuántas
// notificaciones sin abrir tiene ese miembro ahora mismo) para que el
// Service Worker pueda prender el contador del ícono de la app de una,
// incluso si el celular nunca llegó a abrir el Club.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const PUSH_WEBHOOK_SECRET = Deno.env.get("PUSH_WEBHOOK_SECRET")!;
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY")!;
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY")!;
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT")!;

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  if (req.headers.get("x-push-secret") !== PUSH_WEBHOOK_SECRET) {
    return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: { "Content-Type": "application/json" } });
  }

  try {
    const payload = await req.json();
    const record = payload?.record;
    if (!record?.miembro_id || !record?.titulo) {
      return new Response(JSON.stringify({ ok: true, enviados: 0, motivo: "sin miembro_id/titulo" }), { headers: { "Content-Type": "application/json" } });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: subs, error: errSubs } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("miembro_id", record.miembro_id);
    if (errSubs) console.error("Error buscando push_subscriptions:", errSubs);

    const { count: sinAbrir } = await supabase
      .from("notificaciones_miembro")
      .select("id", { count: "exact", head: true })
      .eq("miembro_id", record.miembro_id)
      .is("abierta_en", null);

    const payloadJson = JSON.stringify({
      id: record.id,
      title: record.titulo,
      body: record.cuerpo || "",
      url: record.url || "/Perfil.html",
      image: record.imagen_url || undefined,
      badge: sinAbrir ?? undefined,
    });

    let enviados = 0;
    for (const s of subs || []) {
      const subscription = { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } };
      try {
        await webpush.sendNotification(subscription, payloadJson);
        enviados++;
      } catch (e) {
        const status = e?.statusCode;
        if (status === 404 || status === 410) {
          // Suscripción vencida/revocada por el navegador -- se borra sola,
          // no hace falta ningún cron aparte de limpieza.
          await supabase.from("push_subscriptions").delete().eq("id", s.id);
        } else {
          console.error("Error mandando push a", s.endpoint, status, e?.body || e);
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, enviados }), { headers: { "Content-Type": "application/json" } });
  } catch (e) {
    console.error("Error en enviar-push:", e);
    return new Response(JSON.stringify({ error: "Error interno" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
});
