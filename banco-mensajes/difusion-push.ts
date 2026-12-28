// difusion-push — El Club de la Gente (desplegada en Supabase como "difusion-push-ts")
// Supabase Edge Function · JWT: OFF (se verifica a mano: exige el token de
// sesión de una cuenta con rol='admin'. Antes no pedía nada y cualquiera con
// la URL, visible en Admin.html, podía notificar a todo el Club)
//
// Es la versión "general" de notificar-categoria: en vez de calcular la
// audiencia por categoría de interés, Admin.html ya calculó y manda la
// lista exacta de miembro_id a avisar (la misma lógica de audiencias que
// usa "Difusión masiva" por WhatsApp -- todos/premium/básica/vencen/
// inactivos/por categoría). Solo inserta en "notificaciones_miembro" --
// el Database Webhook configurado sobre esa tabla (ver enviar-push.ts) es
// quien de verdad manda el push a cada fila insertada. Como efecto
// secundario bueno: también aparece en la campanita dentro de la app para
// quien no tenga las notificaciones push activadas.
//
// POST { miembro_ids: string[], titulo, cuerpo, url? }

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

// Solo un admin con sesión real puede mandar avisos -- mismo chequeo que
// eliminar-miembro.ts. Devuelve la respuesta de error, o null si puede pasar.
async function rechazarSiNoEsAdmin(req: Request): Promise<Response | null> {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "No autorizado" }, 401);

  const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: userData, error: userErr } = await supabaseAuth.auth.getUser(token);
  if (userErr || !userData?.user) return json({ error: "No autorizado" }, 401);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const { data: perfil } = await supabase.from("perfiles").select("rol").eq("id", userData.user.id).maybeSingle();
  if (perfil?.rol !== "admin") return json({ error: "No tienes permisos de administrador" }, 403);
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const rechazo = await rechazarSiNoEsAdmin(req);
    if (rechazo) return rechazo;

    const { miembro_ids, titulo, cuerpo, url } = await req.json();
    if (!Array.isArray(miembro_ids) || !miembro_ids.length || !titulo) return json({ error: "Falta miembro_ids o titulo" }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const filas = miembro_ids.map((id: string) => ({ miembro_id: id, titulo, cuerpo: cuerpo || "", url: url || null }));
    const { error: errIns } = await supabase.from("notificaciones_miembro").insert(filas);
    if (errIns) return json({ error: errIns.message }, 500);

    return json({ ok: true, enviados: filas.length });
  } catch (e) {
    console.error("Error en difusion-push:", e);
    return json({ error: "Error interno" }, 500);
  }
});
