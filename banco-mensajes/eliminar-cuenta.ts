// eliminar-cuenta — El Club de la Gente
// Supabase Edge Function · JWT: OFF (se verifica a mano que el token sea del propio miembro)
//
// "Eliminar mi cuenta" de autoservicio -- lo exige Apple para aceptar la app
// en el App Store (Guideline 5.1.1(v): toda app que permita crear una
// cuenta tiene que permitir borrarla también, dentro de la misma app, sin
// depender de escribirle a soporte).
//
// No se borra la fila de "perfiles" ni las membresías/transacciones que
// apuntan a ella -- eso dispararía las mismas FK que ya mordieron durante la
// limpieza de la cuenta de prueba (perfiles_referido_por_fkey y demás), y
// además la contabilidad del Club necesita conservar ese historial. En vez
// de borrar, se ANONIMIZA el perfil (se limpia todo dato personal real:
// nombre, foto, fecha de nacimiento, segmentación, WhatsApp) y se bloquea el
// acceso (ban permanente + se libera el correo interno
// "{numero}@clubdelagente.app" para que, si ese número de WhatsApp lo
// recicla una persona real distinta más adelante, pueda registrarse sin
// chocar con esta cuenta vieja).
//
// POST {} con Authorization: Bearer <token de la propia cuenta a eliminar>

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
    const miembroId = userData.user.id;

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: perfil, error: perfilErr } = await supabase
      .from("perfiles").select("id, rol, whatsapp, cuenta_eliminada").eq("id", miembroId).maybeSingle();
    if (perfilErr || !perfil) return json({ error: "No encontramos tu cuenta." }, 404);
    if (perfil.rol === "admin") {
      return json({ error: "Las cuentas de administrador no se pueden eliminar desde aquí. Escríbenos por WhatsApp." }, 403);
    }
    if (perfil.cuenta_eliminada) return json({ error: "Esta cuenta ya fue eliminada." }, 400);

    const whatsappAnterior = perfil.whatsapp;

    const { error: updErr } = await supabase.from("perfiles").update({
      nombre: "Usuario eliminado",
      whatsapp: null,
      fecha_nacimiento: null,
      genero: null,
      ocupacion: null,
      barrio: null,
      categorias_interes: null,
      tiene_mascotas: false,
      tiene_hijos: false,
      impacto_social: false,
      canal_preferido: null,
      contenido_preferido: null,
      respuestas_segmentacion: {},
      estilo_comunicacion: null,
      interes_uber_moto: null,
      interes_uber_carro: null,
      interes_talleres: null,
      interes_voluntariado: null,
      foto_url: null,
      cuenta_eliminada: true,
      cuenta_eliminada_en: new Date().toISOString(),
    }).eq("id", miembroId);
    if (updErr) {
      console.error("[eliminar-cuenta] error anonimizando perfil:", updErr);
      return json({ error: "No pudimos eliminar tu cuenta. Intenta de nuevo." }, 500);
    }

    // Si además tiene un negocio vinculado (aliado), se desactiva el acceso
    // -- su historial de carta/pedidos/contabilidad se conserva intacto.
    await supabase.from("aliados").update({ activo: false }).eq("user_id", miembroId);

    // Libera el correo interno real (para que el número de WhatsApp quede
    // disponible a futuro) y bloquea el acceso de forma permanente.
    const { error: banErr } = await supabase.auth.admin.updateUserById(miembroId, {
      email: `eliminado-${miembroId}@clubdelagente.app`,
      ban_duration: "876000h",
    });
    if (banErr) console.error("[eliminar-cuenta] error bloqueando acceso:", banErr);

    if (whatsappAnterior) {
      await supabase.from("conversaciones").delete().eq("whatsapp", whatsappAnterior);
    }

    return json({ ok: true });
  } catch (err) {
    console.error("[eliminar-cuenta] crash:", err);
    return json({ error: "Error interno. Revisa los logs." }, 500);
  }
});
