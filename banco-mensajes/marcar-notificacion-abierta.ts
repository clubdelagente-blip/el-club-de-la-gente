// marcar-notificacion-abierta — El Club de la Gente
// Supabase Edge Function · JWT: OFF -- la llama el Service Worker al tocar
// una notificación push, un contexto sin sesión de usuario con la que
// autenticar. Solo marca "abierta_en" la primera vez (no sobreescribe si ya
// estaba marcada), para medir de verdad cuántas notificaciones se abren y
// más adelante cruzarlo con "descuentos" y saber cuáles de verdad convierten
// en uso real. El riesgo de que alguien adivine un UUID random y marque una
// fila ajena como abierta es mínimo y sin impacto real (es solo una métrica,
// no cambia nada sensible), así que no hace falta más seguridad que esta.
//
// POST { id: string }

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
    const { id } = await req.json();
    if (!id) return json({ error: "Falta id" }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { error } = await supabase
      .from("notificaciones_miembro")
      .update({ abierta_en: new Date().toISOString() })
      .eq("id", id)
      .is("abierta_en", null);
    if (error) return json({ error: error.message }, 500);

    return json({ ok: true });
  } catch (e) {
    console.error("Error en marcar-notificacion-abierta:", e);
    return json({ error: "Error interno" }, 500);
  }
});
