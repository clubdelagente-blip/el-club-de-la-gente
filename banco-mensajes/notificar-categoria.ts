// notificar-categoria — El Club de la Gente
// Supabase Edge Function · JWT: OFF (la llama Admin.html directo, mismo
// patrón ya usado ahí para whatsapp-send-3 -- herramienta interna, no
// expuesta al público)
//
// Le avisa por notificación push a todos los miembros que marcaron cierta
// categoría de interés en el Formulario de bienvenida. Lo usa Admin.html
// para avisar de una promoción nueva de un aliado, y automáticamente cuando
// un aliado se crea o se reactiva. Solo inserta en "notificaciones_miembro"
// -- el Database Webhook configurado sobre esa tabla (ver enviar-push.ts) es
// quien de verdad manda el push a cada fila insertada.
//
// POST { categorias: string[], titulo, cuerpo, url? } o { todos: true, titulo, cuerpo, url? }
//
// "categorias" es un arreglo porque un aliado puede tener varias a la vez
// (Admin.html permite marcar más de un chip de categoría) -- se avisa a
// quien marcó CUALQUIERA de ellas como interés, no solo a quien las marcó
// todas.
//
// "todos: true" ignora las categorías y le avisa a TODOS los miembros --
// se usa solo para el anuncio único de "nuevo aliado en el Club" (la
// primera vez que se activa, es noticia para todo el mundo, no solo para
// quien ya marcó esa categoría de interés; las recomendaciones de sus
// promociones después de eso sí van segmentadas por categoría, como
// siempre).
//
// Si el miembro silenció alguna de esas categorías desde "Mis categorías"
// en su perfil (perfiles.categorias_silenciadas), no se le avisa por esa
// categoría puntual -- sigue viendo sus descuentos igual, solo no le llega
// la notificación. No aplica con "todos: true".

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
  // Sin esto, el navegador bloquea la llamada que hace Admin.html ANTES de
  // que llegue a esta función (preflight CORS) -- se veía como "error de
  // conexión" sin ningún detalle real en la consola.
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const { categorias, todos, titulo, cuerpo, url } = await req.json();
    if (!todos && (!Array.isArray(categorias) || !categorias.length)) return json({ error: "Falta categorias o todos" }, 400);
    if (!titulo) return json({ error: "Falta titulo" }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: perfiles, error: errP } = await supabase.from("perfiles").select("id, categorias_interes, categorias_silenciadas");
    if (errP) return json({ error: errP.message }, 500);

    // "todos: true" (anuncio de aliado nuevo) no respeta el silencio por
    // categoría a propósito -- no es una promo de una categoría puntual,
    // es una novedad del Club completo.
    const destinatarios = todos
      ? (perfiles || [])
      : (perfiles || []).filter((p) =>
          (p.categorias_interes || []).some((c: string) => categorias.includes(c)) &&
          !(p.categorias_silenciadas || []).some((c: string) => categorias.includes(c))
        );
    if (!destinatarios.length) return json({ ok: true, enviados: 0 });

    const filas = destinatarios.map((p) => ({ miembro_id: p.id, titulo, cuerpo: cuerpo || "", url: url || null }));
    const { error: errIns } = await supabase.from("notificaciones_miembro").insert(filas);
    if (errIns) return json({ error: errIns.message }, 500);

    return json({ ok: true, enviados: filas.length });
  } catch (e) {
    console.error("Error en notificar-categoria:", e);
    return json({ error: "Error interno" }, 500);
  }
});
