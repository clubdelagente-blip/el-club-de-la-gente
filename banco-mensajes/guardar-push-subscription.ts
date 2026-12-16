// guardar-push-subscription — El Club de la Gente
// Supabase Edge Function · JWT: OFF (se verifica a mano, igual que cambiar-whatsapp.ts)
//
// El navegador de un miembro, al activar notificaciones desde Configuración
// (dashboard.js), genera una "suscripción" (endpoint + llaves de cifrado) y
// la manda acá para guardarla en push_subscriptions. SIEMPRE se usa el
// miembro_id del propio token de sesión (nunca uno que mande el body) --
// mismo motivo de seguridad documentado en cambiar-whatsapp.ts: el miembro_id
// es público (va en los links de referidos), así que confiar en uno que
// mande el cliente permitiría guardar la suscripción de un dispositivo
// ajeno en la cuenta de otra persona.
//
// POST { endpoint, keys: { p256dh, auth } }   (requiere Authorization: Bearer <token de sesión>)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "No autorizado" }, 401);

    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    const { data: userData, error: userErr } = await supabaseAuth.auth.getUser(token);
    if (userErr || !userData?.user) return json({ error: "No autorizado" }, 401);

    const { endpoint, keys } = await req.json();
    if (!endpoint || !keys?.p256dh || !keys?.auth) return json({ error: "Suscripción incompleta" }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // upsert por "endpoint" -- si el mismo navegador ya tenía una suscripción
    // (ej. cerró sesión y entró con otra cuenta), se reasigna el miembro_id
    // en vez de duplicar la fila.
    const { error: upsertErr } = await supabase.from("push_subscriptions").upsert({
      miembro_id: userData.user.id,
      endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
      user_agent: req.headers.get("User-Agent") || null,
    }, { onConflict: "endpoint" });

    if (upsertErr) {
      console.error("Error guardando push_subscription:", upsertErr);
      return json({ error: "Error interno. Intenta de nuevo." }, 500);
    }

    return json({ ok: true });
  } catch (e) {
    console.error("Error en guardar-push-subscription:", e);
    return json({ error: "Error interno. Intenta de nuevo." }, 500);
  }
});
