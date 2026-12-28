// notificar-categoria — El Club de la Gente
// Supabase Edge Function · JWT: OFF (se verifica a mano: exige el token de
// sesión de una cuenta con rol='admin'. Antes no pedía nada y cualquiera con
// la URL, visible en Admin.html, podía notificar a todo el Club)
//
// Le avisa por notificación push a todos los miembros que marcaron cierta
// categoría de interés en el Formulario de bienvenida. Lo usa Admin.html
// para avisar de una promoción nueva de un aliado, y automáticamente cuando
// un aliado se crea o se reactiva. Solo inserta en "notificaciones_miembro"
// -- el Database Webhook configurado sobre esa tabla (ver enviar-push.ts) es
// quien de verdad manda el push a cada fila insertada.
//
// POST { categorias: string[], titulo, cuerpo, url?, aliado_id? } o
//      { todos: true, titulo, cuerpo, url?, aliado_id? }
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
//
// "aliado_id" es opcional -- cuando viene (siempre que la notificación es
// sobre un aliado puntual: promo nueva o aliado nuevo), se usa para:
//  1) Ponerle a la notificación la foto del aliado (push con imagen, no solo
//     texto -- se nota mucho más entre las demás notificaciones del celular)
//     y un emoji al inicio del título según su categoría.
//  2) Guardar ese aliado_id en la fila -- así después se puede cruzar con la
//     tabla "descuentos" y saber si la notificación de verdad terminó en una
//     compra, no solo en un clic (ver notificaciones-mejoras-v2.sql).
// Si no viene (ej. la "Difusión push" manual de Admin, que no es de un
// aliado puntual), todo funciona igual que antes, sin foto ni emoji.
//
// El cuerpo del mensaje se personaliza con el primer nombre de cada
// destinatario ("¡Hola Juliana! ...") -- un texto genérico se pierde fácil
// entre notificaciones de otras apps; un nombre de pila no.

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

// Mismo criterio de palabras clave que iconoCategoria()/colorCategoria() en
// directorio.js, pero a emoji -- así el aliado se reconoce de un vistazo en
// el push, igual que ya se reconoce por ícono/color en el Directorio.
const EMOJI_CAT: [RegExp, string][] = [
  [/odont/i, "🦷"], [/veterinar|mascota/i, "🐾"], [/turis/i, "✈️"],
  [/canasta|fruver|mercado|supermercado/i, "🥦"], [/ropa|moda|accesorio/i, "👕"],
  [/helad/i, "🍦"], [/gastronom|comida|restaurante|cafeter/i, "🍔"], [/barber|cuidado personal/i, "✂️"],
  [/bienestar|salud|spa/i, "💆"], [/belleza|estetic/i, "✨"],
  [/educaci|tutor/i, "🎓"], [/deporte|gym/i, "🏋️"], [/tecnolog/i, "💻"],
  [/regalo/i, "🎁"],
];
function emojiCategoria(categoria: string | null | undefined): string {
  const c = categoria || "";
  for (const [rx, emoji] of EMOJI_CAT) if (rx.test(c)) return emoji;
  return "🏪";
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
  // Sin esto, el navegador bloquea la llamada que hace Admin.html ANTES de
  // que llegue a esta función (preflight CORS) -- se veía como "error de
  // conexión" sin ningún detalle real en la consola.
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const rechazo = await rechazarSiNoEsAdmin(req);
    if (rechazo) return rechazo;

    const { categorias, todos, titulo, cuerpo, url, aliado_id } = await req.json();
    if (!todos && (!Array.isArray(categorias) || !categorias.length)) return json({ error: "Falta categorias o todos" }, 400);
    if (!titulo) return json({ error: "Falta titulo" }, 400);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    let tituloFinal = titulo;
    let imagenUrl: string | null = null;
    if (aliado_id) {
      const { data: aliado } = await supabase.from("aliados").select("categoria, imagen_url").eq("id", aliado_id).maybeSingle();
      if (aliado) {
        tituloFinal = `${emojiCategoria(aliado.categoria)} ${titulo}`;
        imagenUrl = aliado.imagen_url || null;
      }
    }

    const { data: perfiles, error: errP } = await supabase.from("perfiles").select("id, nombre, categorias_interes, categorias_silenciadas");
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

    const filas = destinatarios.map((p) => {
      const primerNombre = (p.nombre || "").trim().split(" ")[0] || "";
      const cuerpoPersonalizado = primerNombre ? `¡Hola ${primerNombre}! ${cuerpo || ""}` : (cuerpo || "");
      return {
        miembro_id: p.id,
        titulo: tituloFinal,
        cuerpo: cuerpoPersonalizado,
        url: url || null,
        aliado_id: aliado_id || null,
        imagen_url: imagenUrl,
      };
    });
    const { error: errIns } = await supabase.from("notificaciones_miembro").insert(filas);
    if (errIns) return json({ error: errIns.message }, 500);

    return json({ ok: true, enviados: filas.length });
  } catch (e) {
    console.error("Error en notificar-categoria:", e);
    return json({ error: "Error interno" }, 500);
  }
});
