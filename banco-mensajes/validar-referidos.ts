// validar-referidos — El Club de la Gente
// Supabase Edge Function · JWT: OFF
//
// La llaman verificar-comprobante y aprobar-membresias sin sesión. No importa
// quién la llame: solo premia si el invitado tiene un pago registrado, y una
// sola vez por invitado.
//
// Después de cada pago aprobado, revisa si el nuevo miembro tiene referidor
// y le da sus premios reales:
//
// 1. Cada referido que llega a "activo" (básica/premium/vitalicia) por
//    primera vez le da a SU referidor 1 mes gratis -- una sola vez por cada
//    referido (si ese referido renueva después normalmente, no vuelve a
//    disparar el premio; se marca con perfiles.referido_bonus_otorgado).
//    Si el referidor está en Gratis/sin plan, se le activa Básica por ese
//    mes. Si ya paga Básica o Premium, se le extiende SU MISMO plan un mes
//    (nunca se le baja de categoría).
// 2. Al llegar a 5 referidos activos (conteo en vivo, no depende de los
//    premios ya entregados), sube a Vitalicia -- igual que antes.
//
// Si el referidor está pagando un plan activo con tiempo por delante, estos
// premios NUNCA le cortan lo que ya pagó: se suman meses, o (para la
// vitalicia) se marca pendiente y revisar-membresias.ts la activa sola el
// día que ese tiempo pagado termine.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const { miembro_id } = await req.json().catch(() => ({}));
  if (!miembro_id) return new Response("miembro_id requerido", { status: 400 });

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  // Buscar si este miembro tiene referidor, y si ese referido ya le dio el
  // mes gratis a su referidor antes (para no repetirlo en cada renovación).
  const { data: miembro, error: errMiembro } = await supabase
    .from("perfiles")
    .select("referido_por, referido_bonus_otorgado")
    .eq("id", miembro_id)
    .single();

  if (errMiembro || !miembro?.referido_por) {
    return new Response("Sin referidor", { status: 200 });
  }

  const referidorId = miembro.referido_por;

  // Sin un pago real del invitado no hay premio.
  const { data: pago, error: errPago } = await supabase
    .from("pagos")
    .select("miembro_id")
    .eq("miembro_id", miembro_id)
    .gt("monto", 0)
    .limit(1)
    .maybeSingle();
  if (errPago) {
    console.error("Error buscando el pago del invitado:", errPago);
    return new Response("Error", { status: 500 });
  }
  if (!pago) return new Response("El invitado todavía no ha pagado", { status: 200 });

  const { data: referidor, error: errRef } = await supabase
    .from("perfiles")
    .select("plan, vitalicia_pendiente, fecha_vencimiento")
    .eq("id", referidorId)
    .single();

  if (errRef || !referidor) return new Response("Referidor no encontrado", { status: 200 });

  // ---- 1. Mes gratis por ESTE referido (una sola vez por referido) ----
  // Se aparta el premio antes de entregarlo: si llegan dos llamadas a la vez,
  // solo una lo consigue.
  let premioApartado = false;
  if (!miembro.referido_bonus_otorgado && referidor.plan !== "vitalicia") {
    const { data: apartado, error: errApartar } = await supabase
      .from("perfiles")
      .update({ referido_bonus_otorgado: true })
      .eq("id", miembro_id)
      .not("referido_bonus_otorgado", "is", true)
      .select("id");
    if (errApartar) console.error("Error apartando el premio:", errApartar);
    premioApartado = !errApartar && (apartado?.length ?? 0) > 0;
  }
  if (premioApartado) {
    const hoy = new Date();
    const vencActual = referidor.fecha_vencimiento ? new Date(referidor.fecha_vencimiento + "T00:00:00") : null;
    const tienePlanPagoActivo = ["basica", "premium"].includes(referidor.plan as string) && vencActual !== null && vencActual > hoy;

    const nuevoPlan = tienePlanPagoActivo ? (referidor.plan as string) : "basica";
    const fechaBase = tienePlanPagoActivo ? (vencActual as Date) : hoy;
    const nuevaFecha = new Date(fechaBase);
    nuevaFecha.setMonth(nuevaFecha.getMonth() + 1);
    const nuevaFechaStr = nuevaFecha.toISOString().split("T")[0];

    // BUG REAL (2026-12-01): esta función lee "referidor.plan" UNA VEZ al
    // principio y recién escribe 20+ líneas después -- si justo en ese
    // intervalo un admin le regala Vitalicia a esta misma persona desde
    // Admin > Ventas (ej. durante una jornada de ventas en la calle, con
    // referidos y regalos pasando al tiempo), este UPDATE pisaba esa
    // Vitalicia recién puesta con "basica" (el valor por defecto de la
    // línea de arriba), usando el plan viejo que ya no era cierto. El
    // ".neq('plan','vitalicia')" hace que el UPDATE revise el plan ACTUAL
    // en la base de datos en el mismo instante de escribir, no el que se
    // leyó al principio -- si para entonces ya es vitalicia, esta fila
    // sencillamente no hace match y no se actualiza nada.
    const { data: actualizado, error: errBono } = await supabase
      .from("perfiles")
      .update({ plan: nuevoPlan, fecha_vencimiento: nuevaFechaStr })
      .eq("id", referidorId)
      .neq("plan", "vitalicia")
      .select("plan, fecha_vencimiento")
      .maybeSingle();

    if (errBono) {
      console.error("Error dando el mes gratis por referido:", errBono);
      await supabase.from("perfiles").update({ referido_bonus_otorgado: false }).eq("id", miembro_id);
    } else if (!actualizado) {
      // Se volvió Vitalicia justo en este instante (ver nota arriba) -- no
      // se le pisa nada, y como ya tiene lo mejor posible, el referido
      // igual se marca como "ya premiado" para no reintentar el mes gratis
      // después.
      referidor.plan = "vitalicia";
      console.log(`Referidor ${referidorId} ya era vitalicia al momento de dar el mes gratis -- no se tocó el plan.`);
    } else {
      // Reflejar el cambio en la variable local -- el chequeo de vitalicia
      // de más abajo usa este mismo "referidor" y necesita ver el plan y la
      // fecha ya actualizados, no los de antes del mes gratis.
      referidor.plan = actualizado.plan;
      referidor.fecha_vencimiento = actualizado.fecha_vencimiento;

      const fechaFmtBono = new Date(nuevaFechaStr + "T00:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
      const { error: notifBono } = await supabase.from("notificaciones_miembro").insert({
        miembro_id: referidorId,
        titulo: "¡Ganaste un mes gratis!",
        cuerpo: `Por invitar a un nuevo miembro al Club, ganaste 1 mes gratis de tu membresía. Tu nueva fecha de vencimiento es el ${fechaFmtBono}.`,
      });
      if (notifBono) console.error("Error creando notificación de mes gratis:", notifBono);

      console.log(`Mes gratis entregado a ${referidorId} por referido ${miembro_id} (nuevo vencimiento: ${nuevaFechaStr})`);
    }
  }

  // ---- 2. Vitalicia a los 5 referidos activos (igual que antes) ----
  if (referidor.plan === "vitalicia" || referidor.vitalicia_pendiente) {
    return new Response("Mes gratis entregado (si aplicaba) -- ya es vitalicio o ya está pendiente", { status: 200 });
  }

  // Contar referidos activos del referidor (con fecha de creación -- se usa
  // abajo para detectar un patrón sospechoso: 5 cuentas "activas" creadas
  // casi el mismo día suena más a alguien armando cuentas propias que a
  // referidos reales traídos uno a uno en el tiempo).
  const { data: referidosActivos, error: errCount } = await supabase
    .from("perfiles")
    .select("id, created_at")
    .eq("referido_por", referidorId)
    .in("plan", ["basica", "premium", "vitalicia"]);

  if (errCount) {
    console.error("Error contando referidos:", errCount);
    return new Response("Error", { status: 500 });
  }

  const count = referidosActivos?.length ?? 0;
  console.log(`Referidor ${referidorId} tiene ${count} referidos activos`);

  if (count < 5) return new Response("Mes gratis entregado (si aplicaba) -- aún no llega a 5 para la vitalicia", { status: 200 });

  // Días entre el referido más viejo y el más nuevo de este grupo -- NO
  // bloquea nada (la vitalicia se gana igual), solo deja una alerta para
  // que el admin la revise si el patrón se ve armado artificialmente.
  const UMBRAL_DIAS_SOSPECHOSO = 10;
  const fechas = referidosActivos.map((r: { created_at: string }) => new Date(r.created_at).getTime());
  const spanDias = Math.round((Math.max(...fechas) - Math.min(...fechas)) / (24 * 60 * 60 * 1000));
  const esSospechoso = spanDias <= UMBRAL_DIAS_SOSPECHOSO;
  if (esSospechoso) {
    const { error: errAlerta } = await supabase.from("alertas_referidos").insert({
      referidor_id: referidorId,
      dias_entre_referidos: spanDias,
    });
    if (errAlerta) console.error("Error creando alerta de referidos sospechosos:", errAlerta);
  }

  // ¿Tiene un plan pago activo todavía corriendo (incluyendo meses gratis ya
  // ganados por referidos)? Si sí, no se le corta -- se le marca como
  // pendiente y revisar-membresias.ts la activa sola cuando ese tiempo
  // termine. Si no tiene nada pago activo (gratis/sin_plan), se activa de
  // inmediato.
  const hoy2 = new Date().toISOString().slice(0, 10);
  const tienePlanPagoActivo2 = ["basica", "premium"].includes(referidor.plan as string) &&
    referidor.fecha_vencimiento && (referidor.fecha_vencimiento as string) > hoy2;

  if (tienePlanPagoActivo2) {
    const { error: errPendiente } = await supabase
      .from("perfiles")
      .update({ vitalicia_pendiente: true })
      .eq("id", referidorId);

    if (errPendiente) {
      console.error("Error marcando vitalicia pendiente:", errPendiente);
      return new Response("Error", { status: 500 });
    }

    const fechaFmt = new Date((referidor.fecha_vencimiento as string) + "T00:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric" });
    const { error: notifErr } = await supabase.from("notificaciones_miembro").insert({
      miembro_id: referidorId,
      titulo: "¡Ya ganaste la membresía Vitalicia!",
      cuerpo: `Por tus 5 referidos activos, ya ganaste la membresía Vitalicia. Primero completas el tiempo que ya tienes (incluyendo meses gratis ganados por referidos) y el ${fechaFmt} se activa sola, sin que tengas que pagar ni hacer nada.`,
    });
    if (notifErr) console.error("Error creando notificación de vitalicia pendiente:", notifErr);

    console.log(`Vitalicia pendiente marcada para ${referidorId} (se activa el ${referidor.fecha_vencimiento})`);
    return new Response("Vitalicia pendiente", { status: 200 });
  }

  // Sin plan pago activo -> se activa de inmediato
  const { error: errUpdate } = await supabase
    .from("perfiles")
    .update({ plan: "vitalicia", vitalicia_pendiente: false })
    .eq("id", referidorId);

  if (errUpdate) {
    console.error("Error actualizando a vitalicia:", errUpdate);
    return new Response("Error", { status: 500 });
  }

  const { error: notifErr2 } = await supabase.from("notificaciones_miembro").insert({
    miembro_id: referidorId,
    titulo: "¡Ganaste la membresía Vitalicia!",
    cuerpo: "Por tus 5 referidos activos, tu membresía ya quedó en Vitalicia — descuentos ilimitados para siempre, sin ningún costo.",
  });
  if (notifErr2) console.error("Error creando notificación de vitalicia:", notifErr2);

  console.log(`Membresía vitalicia activada para ${referidorId}`);

  return new Response("Vitalicia activada", { status: 200 });
});
