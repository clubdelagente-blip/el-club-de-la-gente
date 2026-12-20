// difusion-push — El Club de la Gente
// Supabase Edge Function · JWT: OFF (la llama Admin.html directo, mismo
// patrón ya usado ahí para notificar-categoria -- herramienta interna, no
// expuesta al público)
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
