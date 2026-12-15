// vender-membresia-manual — El Club de la Gente
// Supabase Edge Function · JWT: OFF (se verifica a mano que sea un admin real)
//
// El equipo del Club sale a vender membresías en la calle -- este endpoint
// deja crear (o activar/renovar) la cuenta de un miembro desde Admin en un
// solo paso: nombre, WhatsApp, fecha de nacimiento, plan y cómo pagó
// (efectivo o transferencia, con comprobante). Mismo mecanismo de cuenta
// sin contraseña que regalar-vitalicia.ts, pero esto es una VENTA real:
// deja el pago y la solicitud registrados (cuentan en Admin > Ventas y en
// la contabilidad), no solo activa el plan en silencio.
//
// SEGURIDAD:
// - Exige token de sesión real y rol='admin' (igual que aprobar-membresia.ts).
// - El precio SIEMPRE se lee de la tabla "planes" en el servidor -- nunca
//   del monto que mande el navegador.
// - Si la persona ya es Vitalicia, se rechaza -- nunca se le baja de plan
//   por una venta nueva (mismo criterio reforzado en toda la plataforma
//   después del caso de Paola Benites, ver aprobar-membresia.ts).
//
// POST { nombre, whatsapp, fecha_nacimiento, plan: "basica"|"premium",
//        metodo_pago: "efectivo"|"transferencia", comprobante_url? }

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

// Plantilla "membresia_activada", ya aprobada por Meta -- {{1}}=plan, {{2}}=primer nombre.
const CONTENT_SID_MEMBRESIA_ACTIVADA = "HX0f87d7d38c71f42bed631194018e9bbd";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: corsHeaders });

  const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data: userData, error: userErr } = await supabaseAuth.auth.getUser(token);
  if (userErr || !userData?.user) return new Response(JSON.stringify({ error: "No autorizado" }), { status: 401, headers: corsHeaders });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  const { data: perfilLlamador } = await supabase.from("perfiles").select("rol").eq("id", userData.user.id).maybeSingle();
  if (perfilLlamador?.rol !== "admin") {
    return new Response(JSON.stringify({ error: "No tienes permisos de administrador" }), { status: 403, headers: corsHeaders });
  }

  const { nombre, whatsapp, fecha_nacimiento, plan, metodo_pago, comprobante_url } = await req.json().catch(() => ({}));
  if (!nombre?.trim() || !whatsapp) {
    return new Response(JSON.stringify({ error: "Nombre y WhatsApp son obligatorios" }), { status: 400, headers: corsHeaders });
  }
  if (!fecha_nacimiento) {
    return new Response(JSON.stringify({ error: "Falta la fecha de nacimiento" }), { status: 400, headers: corsHeaders });
  }
  if (!["basica", "premium"].includes(plan)) {
    return new Response(JSON.stringify({ error: "Plan inválido" }), { status: 400, headers: corsHeaders });
  }
  if (!["efectivo", "transferencia"].includes(metodo_pago)) {
    return new Response(JSON.stringify({ error: "Método de pago inválido" }), { status: 400, headers: corsHeaders });
  }
  if (metodo_pago === "transferencia" && !comprobante_url) {
    return new Response(JSON.stringify({ error: "Falta el comprobante de la transferencia" }), { status: 400, headers: corsHeaders });
  }

  let digits = String(whatsapp).replace(/\D/g, "");
  while (digits.length > 10 && digits.startsWith("57")) digits = digits.slice(2);
  if (!/^3\d{9}$/.test(digits)) {
    return new Response(JSON.stringify({ error: "Número de WhatsApp inválido (10 dígitos, debe empezar en 3)" }), { status: 400, headers: corsHeaders });
  }

  const { data: filaPlan } = await supabase.from("planes").select("precio, tag, nombre").eq("slug", plan).maybeSingle();
  if (!filaPlan || !(Number(filaPlan.precio) > 0)) {
    return new Response(JSON.stringify({ error: "No se pudo leer el precio del plan" }), { status: 500, headers: corsHeaders });
  }
  const monto = Number(filaPlan.precio);
  const planLabel = filaPlan.tag || filaPlan.nombre || (plan === "premium" ? "Premium" : "Básica");

  const { data: existente } = await supabase
    .from("perfiles")
    .select("id, plan, fecha_vencimiento")
    .eq("whatsapp", digits)
    .maybeSingle();

  let miembroId: string;
  let esNuevo = false;

  if (existente) {
    if (existente.plan === "vitalicia") {
      return new Response(
        JSON.stringify({ error: "Esta persona ya tiene la membresía Vitalicia -- no se le puede vender un plan por debajo." }),
        { status: 409, headers: corsHeaders }
      );
    }
    miembroId = existente.id;
  } else {
    esNuevo = true;
    // Mismo email ficticio que usa auth-otp.ts para el login por WhatsApp --
    // así esta persona puede entrar después solo con su número, sin
    // contraseña, exactamente igual que si se hubiera registrado sola.
    const email = `${digits}@clubdelagente.app`;
    const { data: linkData, error: linkErr } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
    if (linkErr || !linkData?.user?.id) {
      console.error("Error creando cuenta nueva:", linkErr);
      return new Response(JSON.stringify({ error: "No se pudo crear la cuenta" }), { status: 500, headers: corsHeaders });
    }
    miembroId = linkData.user.id;

    const { error: perfError } = await supabase.from("perfiles").insert({
      id: miembroId,
      nombre: nombre.trim(),
      whatsapp: digits,
      rol: "miembro",
      plan: "gratis",
      fecha_nacimiento,
    });
    if (perfError) {
      console.error("Error creando perfil:", perfError);
      return new Response(JSON.stringify({ error: perfError.message }), { status: 500, headers: corsHeaders });
    }
  }

  // Si ya tenía un plan pago vigente (ej. renueva o sube de plan en la
  // calle), los días que le quedaban se suman en vez de perderse -- mismo
  // criterio que aprobar-membresia.ts.
  const hoy = new Date();
  const vencimientoActual = existente?.fecha_vencimiento ? new Date(existente.fecha_vencimiento + "T00:00:00") : null;
  const fechaBase = vencimientoActual && vencimientoActual > hoy ? vencimientoActual : hoy;
  const fechaVencimiento = new Date(fechaBase);
  fechaVencimiento.setMonth(fechaVencimiento.getMonth() + 1);

  const { data: actualizado, error: updErr } = await supabase
    .from("perfiles")
    .update({ plan, fecha_vencimiento: fechaVencimiento.toISOString().split("T")[0], plan_meses: 1 })
    .eq("id", miembroId)
    .select("nombre")
    .maybeSingle();
  if (updErr) {
    console.error("Error activando membresía:", updErr);
    return new Response(JSON.stringify({ error: updErr.message }), { status: 500, headers: corsHeaders });
  }

  const solicitudId = crypto.randomUUID();
  const { error: solErr } = await supabase.from("solicitudes_membresia").insert({
    id: solicitudId,
    miembro_id: miembroId,
    plan,
    monto,
    estado: "aprobado",
    comprobante_url: comprobante_url || `manual-${metodo_pago}`,
  });
  if (solErr) console.error("Error registrando solicitud de venta manual:", solErr);

  const { error: pagoError } = await supabase.from("pagos").insert({
    miembro_id: miembroId,
    monto,
    plan,
    referencia: `VENTA-MANUAL-${metodo_pago.toUpperCase()}-${solicitudId}`,
  });
  if (pagoError) console.error("Error registrando pago de venta manual:", pagoError);

  const primerNombre = (actualizado?.nombre || nombre).trim().split(" ")[0];
  try {
    const rEnvio = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-send-3`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: digits,
        contentSid: CONTENT_SID_MEMBRESIA_ACTIVADA,
        contentVariables: { "1": planLabel, "2": primerNombre },
      }),
    });
    if (rEnvio.ok) {
      // Texto real de la plantilla aprobada "membresia_activada" (ver
      // aprobar-membresia.ts) -- se guarda en "conversaciones" para que el
      // Agente lo tenga en el historial, igual que cualquier otra
      // aprobación. A una cuenta NUEVA se le agrega cómo entrar, porque a
      // diferencia de un autoregistro, esta persona nunca vio el formulario.
      const textoBase = `✅ ¡Tu membresía *${planLabel}* ya está activa, *${primerNombre}*! 💙🌿\n\nDesde hoy puedes disfrutar de tus beneficios y presentar tu ClubCard en nuestros aliados para empezar a ahorrar. 🛍️\n\nPero hay algo aún más bonito: *tu membresía no solo te beneficia a ti, también nos ayuda a impulsar programas sociales que llevarán apoyo, oportunidades y esperanza a muchos seres que lo necesitan.* ❤️\n\nPorque cuando ahorras, aprendes y haces parte de esta comunidad, también contribuyes a construir algo bueno para los demás.\n\n¡Gracias por ser parte de El Club de la Gente! Juntos podemos hacer que ayudar sea parte de nuestra vida cotidiana. 🧡\n\n_El Club de la Gente_`;
      const textoFinal = esNuevo
        ? `${textoBase}\n\nPara entrar a tu cuenta cuando quieras, ve a elclubdelagente.com, toca "Iniciar sesión" y pon tu número de WhatsApp -- te llega un código, sin contraseña que recordar.`
        : textoBase;
      await supabase.from("conversaciones").insert({ whatsapp: digits, rol: "assistant", contenido: textoFinal });
    } else {
      console.error("whatsapp-send-3 rechazó la confirmación de venta manual:", rEnvio.status, await rEnvio.text().catch(() => ""));
    }
  } catch (e) {
    console.error("Error enviando confirmación de venta manual:", e);
  }

  console.log(`Venta manual: ${plan} activado para ${miembroId} (${esNuevo ? "cuenta nueva" : "cuenta existente"}), metodo=${metodo_pago}`);
  return new Response(JSON.stringify({ ok: true, nuevo: esNuevo }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
