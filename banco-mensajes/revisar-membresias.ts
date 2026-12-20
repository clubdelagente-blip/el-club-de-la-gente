// revisar-membresias — El Club de la Gente
// Supabase Edge Function · JWT: OFF (la llama pg_cron internamente, 1 vez al día)
//
// 1) A quien se le venció la membresía hoy (o antes) y no renovó, le baja
//    el plan a "sin_plan" -> eso activa la pantalla de ClubCard bloqueada
//    que ya existe en Perfil.html, sin tocar nada más. EXCEPTO a quien ya
//    ganó la Vitalicia por referidos (vitalicia_pendiente=true): a ese se
//    le activa la Vitalicia justo ese día, en vez de bajarlo.
// 2) A quien le vence en 3 días, a quien le vence mañana y a quien le
//    vence hoy mismo, le manda un recordatorio por WhatsApp (plantillas
//    distintas, mismo criterio).
// 3) Aliados y profesionales cuyo contrato (fecha_fin) venció y no se
//    renovó se desactivan solos del Directorio; al profesional además se
//    le quita la membresía vitalicia que traía por estar afiliado.
//
// MIGRACIÓN A PLANTILLA (2026-11-01): el recordatorio de renovación es un
// mensaje que inicia el negocio (no una respuesta dentro de la ventana de
// 24h), así que Meta exige una plantilla aprobada -- ya no se manda el
// párrafo libre completo que redactaba la IA. Plantillas "recordatorio_
// renovacion_v2" (3 días antes), "recordatorio_renovacion_1dia" (1 día
// antes) y "membresia_vencida_hoy" (el mismo día que se vence), mismo
// patrón de variables en las tres: {{1}}=primer nombre, {{2}}=frase corta
// según el número de personalidad de la persona (misma idea que avisar-
// cumpleanos.ts -- la IA la redacta en el momento, solo esa frase; si
// falla, cae a un respaldo fijo), {{3}}=link de pago de su plan.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY")!;

// Plantilla "vitalicia_referidos_3dias", ya aprobada por Meta -- {{1}}=primer nombre.
const CONTENT_SID_VITALICIA_REFERIDOS_3DIAS = "HX13636f2eda495f25ab49aa1807d7d8a3";
// Plantilla "recordatorio_renovacion_v2", ya aprobada por Meta.
const CONTENT_SID_RECORDATORIO_RENOVACION = "HX023ee3ad2125404f0501fc552e50fe58";
// Plantilla "recordatorio_renovacion_1dia", ya aprobada por Meta -- mismo
// patrón de variables que la de 3 días ({{1}}=primer nombre, {{2}}=frase,
// {{3}}=link), solo cambia el texto fijo de "Mañana vence..." en vez de
// "Faltan solo 3 días...".
const CONTENT_SID_RECORDATORIO_RENOVACION_1DIA = "HXad47d75a9fa4487e305e554f29f8724d";
// Plantilla "membresia_vencida_hoy", ya aprobada por Meta -- mismo patrón de
// variables que las otras dos ({{1}}=primer nombre, {{2}}=frase, {{3}}=link),
// se manda el mismo día que el plan ya se bajó a "sin_plan".
const CONTENT_SID_MEMBRESIA_VENCIDA_HOY = "HX371335f8855ff3dce0890e8e3237f2de";

function calcularNumerologia(fechaNacimiento: string): number {
  const digits = fechaNacimiento.replace(/\D/g, "");
  let suma = digits.split("").reduce((acc, d) => acc + parseInt(d), 0);
  while (suma > 9 && suma !== 11 && suma !== 22 && suma !== 33) {
    suma = suma.toString().split("").reduce((acc, d) => acc + parseInt(d), 0);
  }
  return suma;
}

// Mismo resumen de rasgos que avisar-cumpleanos.ts -- duplicado a propósito
// (cada función de aviso es independiente, no comparten import).
const RASGOS_NUMEROLOGIA: Record<number, string> = {
  1: "independiente, orientada a resultados y acción. Valora el reconocimiento directo, sin rodeos.",
  2: "sensible, empática y valora profundamente sentirse escuchada y comprendida.",
  3: "creativa, sociable y expresiva. Le encanta la energía positiva y sentir que pertenece a algo especial.",
  4: "práctica, organizada y confiable. Valora la exactitud y que las cosas cumplan lo que prometen.",
  5: "libre, aventurera y espontánea. Le gustan las novedades, la variedad y sentir que tiene opciones.",
  6: "protectora, responsable y orientada a su familia y comunidad.",
  7: "analítica, reflexiva e independiente intelectualmente. Valora la transparencia y la profundidad.",
  8: "ambiciosa, orientada al éxito y valora el tiempo y los resultados concretos.",
  9: "humanitaria, compasiva y motivada por un propósito mayor que el suyo propio.",
  11: "altamente intuitiva, sensible e inspiradora. Se conecta con la autenticidad y el significado profundo.",
  22: "visionaria, constructora y pragmática a la vez. Piensa en grande pero actúa con precisión.",
  33: "encarna la compasión, el servicio y el amor incondicional hacia los demás.",
};

// Respaldo fijo si la IA falla o no responde -- mismo tono que se le pide,
// con el conteo real de programas sociales (nunca inventado).
function fraseRespaldoRenovacion(fraseProgramas: string): string {
  return `Gracias a personas como tú, hoy seguimos impulsando ${fraseProgramas} que buscan llevar apoyo, oportunidades y esperanza a quienes más lo necesitan. Al renovar, sigues disfrutando tus descuentos y beneficios sin interrupción. 💙`;
}

// Genera SOLO la frase corta de {{2}} -- la plantilla ya trae su propio
// saludo, el aviso del vencimiento, el link y el cierre fijos, así que la IA
// no debe repetir nada de eso. "cuando" es solo para darle contexto correcto
// a la IA (ej. "en 3 días" / "mañana") -- igual se le pide que no lo mencione.
async function redactarFraseRenovacionIA(rasgos: string, fraseProgramas: string, cuando: string): Promise<string | null> {
  // Importante: NO pedirle un número exacto de caracteres/palabras (ver nota
  // en avisar-cumpleanos.ts -- el modelo se pone a contar y devuelve vacío).
  const systemPrompt = `Eres parte del equipo de El Club de la Gente (Fusagasugá, Colombia). Vas a escribir la mitad de un mensaje de WhatsApp que le recuerda a un miembro que su membresía vence ${cuando} y debe renovarla -- tu parte es solo el párrafo de en medio: el saludo, el aviso del vencimiento y el link de pago ya están fijos en otra parte del mensaje.

Rasgos de personalidad de esta persona (úsalos como guía de TONO Y de contenido -- que se note que el mensaje es sobre ella, no genérico; nunca menciones explícitamente que vienen de un "perfil" o "número"): es ${rasgos}

Contexto real para mencionar (no inventes otros datos):
- Gracias a membresías como la suya, el Club sostiene ${fraseProgramas} que llevan apoyo a quienes lo necesitan.
- Al renovar, sigue disfrutando sus descuentos y beneficios sin interrupción.

Instrucciones:
- 2 o 3 oraciones, cálidas y con profundidad real -- que se sienta escrito para esa persona, no genérico.
- NO saludes, NO menciones cuánto falta para que venza (eso ya está en otra parte del mensaje), NO incluyas ningún link ni firmes.
- Un emoji está bien, sin exagerar.
- Responde ÚNICAMENTE con el texto final, sin comillas ni explicaciones.`;

  try {
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: "Escribe el párrafo." }],
        // 1000, no 300 -- gpt-oss-120b gasta parte del presupuesto "pensando"
        // antes de escribir la respuesta final (ver avisar-cumpleanos.ts).
        max_tokens: 1000,
        temperature: 0.8,
      }),
    });
    const data = await groqRes.json();
    const texto = data?.choices?.[0]?.message?.content?.trim();
    if (!texto) {
      console.error("Frase de renovación vacía de la IA, respuesta completa:", JSON.stringify(data));
      return null;
    }
    // La plantilla completa tiene ~1024 caracteres de tope entre el texto
    // fijo y las variables -- 600 deja margen de sobra para 2-3 oraciones.
    if (texto.length <= 600) return texto;
    console.error("Frase de renovación de la IA demasiado larga, usando respaldo:", texto);
    return null;
  } catch (e) {
    console.error("Error generando frase de renovación con IA:", e);
    return null;
  }
}

// Recordatorio de WhatsApp sobre la renovación -- compartido por T-3, T-1 y
// T-0 (la única diferencia real entre los tres es QUIÉN califica, la
// plantilla de Meta y el texto fijo de "cuándo vence"; la preferencia de
// notificación, la frase de la IA y el log en "conversaciones" son iguales).
// Recibe la lista de perfiles YA filtrada por quien llama (cada caso arma su
// propio "quién califica": T-3/T-1 por fecha exacta, T-0 a partir de a quién
// se le acaba de bajar el plan a "sin_plan" en el paso 1).
async function enviarRecordatoriosRenovacion(
  supabase: ReturnType<typeof createClient>,
  perfiles: { id: string; nombre: string | null; whatsapp: string | null; plan: string; fecha_nacimiento: string | null }[],
  contentSid: string,
  tituloFijo: string,
  cuandoIA: string,
  fraseProgramas: string,
): Promise<number> {
  if (!perfiles.length) return 0;

  // Respeta la preferencia real de "Recordatorio de renovación" de Mi Agente
  // -- sin fila en preferencias_notificacion se asume que sí quiere (mismo
  // default que trae esa pantalla), solo se excluye a quien la desactivó.
  const ids = perfiles.map((p) => p.id);
  const { data: prefs } = await supabase
    .from("preferencias_notificacion")
    .select("miembro_id")
    .in("miembro_id", ids)
    .eq("renueva", false);
  const noQuieren = new Set((prefs || []).map((r) => r.miembro_id));

  let enviados = 0;
  for (const p of perfiles) {
    if (!p.whatsapp || noQuieren.has(p.id)) continue;
    const primerNombre = (p.nombre || "").trim().split(" ")[0] || "";
    // Link directo al pago de SU plan actual (Planes.html?renovar=<plan>
    // salta la pantalla de elegir plan y va directo a la llave Bre-B) -- el
    // &id=<miembroId> hace que funcione aunque no tenga sesión activa en ese
    // dispositivo (checkout.js lo toma como miembroId directamente, mismo
    // nivel de confianza que ya usa Bienvenida.html?id=).
    const linkRenovar = `https://elclubdelagente.com/Planes.html?renovar=${p.plan}&id=${p.id}`;

    const numerologia = p.fecha_nacimiento ? calcularNumerologia(p.fecha_nacimiento) : 0;
    const rasgos = RASGOS_NUMEROLOGIA[numerologia];
    const frase = (rasgos ? await redactarFraseRenovacionIA(rasgos, fraseProgramas, cuandoIA) : null) || fraseRespaldoRenovacion(fraseProgramas);
    // Se guarda el texto ya armado (no la plantilla cruda) en "conversaciones"
    // -- es lo que el Agente necesita ver en su historial para entender una
    // respuesta que llegue sobre esto (ver whatsapp-receive-v2.ts).
    const textoRenderizado = `¡Hola ${primerNombre}! 💙\n\n${tituloFijo}\n\n${frase}\n\n💙 Renueva aquí y sigamos haciendo la diferencia:\n${linkRenovar}\n\nEl Club de la Gente`;

    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-send-3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: p.whatsapp,
          contentSid,
          contentVariables: { "1": primerNombre, "2": frase, "3": linkRenovar },
        }),
      });
      if (r.ok) {
        enviados++;
        const whatsappLocal = (p.whatsapp || "").replace(/\D/g, "");
        await supabase.from("conversaciones").insert({ whatsapp: whatsappLocal, rol: "assistant", contenido: textoRenderizado });
      } else {
        console.error("whatsapp-send-3 rechazó el recordatorio a", p.whatsapp, r.status, await r.text().catch(() => ""));
      }
    } catch (e) {
      console.error("Error enviando recordatorio a", p.whatsapp, e);
    }
  }
  return enviados;
}

Deno.serve(async (_req: Request) => {
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  const hoy = new Date().toISOString().slice(0, 10);
  const en3dias = new Date();
  en3dias.setDate(en3dias.getDate() + 3);
  const fecha3dias = en3dias.toISOString().slice(0, 10);
  const en1dia = new Date();
  en1dia.setDate(en1dia.getDate() + 1);
  const fecha1dia = en1dia.toISOString().slice(0, 10);

  // 1) Vencidos: al que ganó Vitalicia por referidos se le activa ahora;
  //    al resto se le baja a sin_plan, como siempre.
  const { data: vencidos, error: errVencidos } = await supabase
    .from("perfiles")
    .select("id, nombre, whatsapp, plan, vitalicia_pendiente, fecha_nacimiento")
    .not("plan", "in", "(gratis,vitalicia,sin_plan)")
    .lte("fecha_vencimiento", hoy);

  if (errVencidos) console.error("Error buscando vencidos:", errVencidos);

  const idsAVitalicia = (vencidos || []).filter((p) => p.vitalicia_pendiente).map((p) => p.id);
  // Lista completa (no solo ids) de a quien se le baja el plan hoy -- se
  // reusa más abajo para mandarle el recordatorio T-0, con el plan que
  // tenía ANTES de bajarlo (para el link de renovación de su mismo plan).
  const aVencidosSinPlan = (vencidos || []).filter((p) => !p.vitalicia_pendiente);
  const idsASinPlan = aVencidosSinPlan.map((p) => p.id);

  if (idsAVitalicia.length) {
    const { error: errVitalicia } = await supabase
      .from("perfiles")
      .update({ plan: "vitalicia", vitalicia_pendiente: false })
      .in("id", idsAVitalicia);
    if (errVitalicia) console.error("Error activando vitalicia ganada por referidos:", errVitalicia);

    for (const id of idsAVitalicia) {
      const { error: notifErr } = await supabase.from("notificaciones_miembro").insert({
        miembro_id: id,
        titulo: "¡Ya eres miembro Vitalicio!",
        cuerpo: "Tu mes pagado terminó y, gracias a tus 5 referidos, tu membresía pasó a Vitalicia — descuentos ilimitados para siempre, sin ningún costo.",
      });
      if (notifErr) console.error("Error notificando vitalicia activada:", notifErr);
    }
  }

  if (idsASinPlan.length) {
    const { error: errBajar } = await supabase.from("perfiles").update({ plan: "sin_plan" }).in("id", idsASinPlan);
    if (errBajar) console.error("Error bajando plan de vencidos:", errBajar);
  }

  // 2) Recordatorios de WhatsApp a quien vence en 3 días, a quien vence
  // mañana y a quien le vence justo hoy (T-0, el grupo de arriba al que se
  // le acaba de bajar el plan).
  // A quien ya ganó la Vitalicia por referidos no se le pide pagar -- en el
  // aviso de 3 días se le avisa aparte que en 3 días se activa sola, sin
  // hacer nada (no recibe el de 1 día ni el de hoy, ya sabe que no debe
  // hacer nada).
  const { data: porVencer3dias, error: err3dias } = await supabase
    .from("perfiles")
    .select("id, nombre, whatsapp, plan, vitalicia_pendiente, fecha_nacimiento")
    .not("plan", "in", "(gratis,vitalicia,sin_plan)")
    .eq("fecha_vencimiento", fecha3dias);
  if (err3dias) console.error("Error buscando quien vence en 3 días:", err3dias);
  const listaPara3dias = (porVencer3dias || []).filter((p) => !p.vitalicia_pendiente);

  const { data: porVencer1dia, error: err1dia } = await supabase
    .from("perfiles")
    .select("id, nombre, whatsapp, plan, vitalicia_pendiente, fecha_nacimiento")
    .not("plan", "in", "(gratis,vitalicia,sin_plan)")
    .eq("fecha_vencimiento", fecha1dia);
  if (err1dia) console.error("Error buscando quien vence mañana:", err1dia);
  const listaPara1dia = (porVencer1dia || []).filter((p) => !p.vitalicia_pendiente);

  const { data: vitaliciaPendiente3dias } = await supabase
    .from("perfiles")
    .select("id, nombre, whatsapp, vitalicia_pendiente")
    .not("plan", "in", "(gratis,vitalicia,sin_plan)")
    .eq("fecha_vencimiento", fecha3dias)
    .eq("vitalicia_pendiente", true);
  for (const p of vitaliciaPendiente3dias || []) {
    if (!p.whatsapp) continue;
    const primerNombre = (p.nombre || "").trim().split(" ")[0] || "";
    try {
      await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-send-3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: p.whatsapp,
          contentSid: CONTENT_SID_VITALICIA_REFERIDOS_3DIAS,
          contentVariables: { "1": primerNombre },
        }),
      });
    } catch (e) {
      console.error("Error enviando aviso de vitalicia por vencer a", p.whatsapp, e);
    }
  }

  // Cuántos programas sociales sostiene el Club ahora mismo -- se menciona
  // en los recordatorios de renovación para que el miembro vea que su
  // membresía no es solo para él. Es el conteo real de "programas" activos
  // (tabla que administra Admin -> Programas sociales), no un registro de
  // a cuál programa en particular fue SU plata -- eso no se rastrea.
  const { count: programasActivos } = await supabase
    .from("programas")
    .select("id", { count: "exact", head: true })
    .eq("activo", true);
  const nProgramas = programasActivos || 0;
  const fraseProgramas = nProgramas === 1 ? "1 programa social" : `${nProgramas} programas sociales`;

  const recordatorios3dias = await enviarRecordatoriosRenovacion(
    supabase, listaPara3dias, CONTENT_SID_RECORDATORIO_RENOVACION,
    "Faltan solo 3 días para que venza tu membresía de El Club de la Gente.",
    "en 3 días", fraseProgramas,
  );
  const recordatorios1dia = await enviarRecordatoriosRenovacion(
    supabase, listaPara1dia, CONTENT_SID_RECORDATORIO_RENOVACION_1DIA,
    "Mañana vence tu membresía de El Club de la Gente.",
    "mañana", fraseProgramas,
  );
  const recordatoriosHoy = await enviarRecordatoriosRenovacion(
    supabase, aVencidosSinPlan, CONTENT_SID_MEMBRESIA_VENCIDA_HOY,
    "Tu membresía de El Club de la Gente venció hoy.",
    "hoy", fraseProgramas,
  );
  const recordatoriosEnviados = recordatorios3dias + recordatorios1dia + recordatoriosHoy;

  // 3a) Aliados cuyo contrato venció sin renovar
  const { data: aliadosVencidos, error: errAliadosVenc } = await supabase
    .from("aliados")
    .select("id")
    .eq("activo", true)
    .not("fecha_fin", "is", null)
    .lte("fecha_fin", hoy);

  if (errAliadosVenc) console.error("Error buscando aliados vencidos:", errAliadosVenc);

  if (aliadosVencidos?.length) {
    const { error: errDesactAliados } = await supabase
      .from("aliados")
      .update({ activo: false })
      .in("id", aliadosVencidos.map((a) => a.id));
    if (errDesactAliados) console.error("Error desactivando aliados vencidos:", errDesactAliados);
  }

  // 3b) Profesionales cuyo contrato venció sin renovar — se desactivan y
  // pierden la membresía vitalicia ligada a estar afiliados
  const { data: profVencidos, error: errProfVenc } = await supabase
    .from("profesionales")
    .select("id, user_id")
    .eq("activo", true)
    .not("fecha_fin", "is", null)
    .lte("fecha_fin", hoy);

  if (errProfVenc) console.error("Error buscando profesionales vencidos:", errProfVenc);

  if (profVencidos?.length) {
    const { error: errDesactProf } = await supabase
      .from("profesionales")
      .update({ activo: false, estado: "pendiente" })
      .in("id", profVencidos.map((p) => p.id));
    if (errDesactProf) console.error("Error desactivando profesionales vencidos:", errDesactProf);

    const userIds = profVencidos.map((p) => p.user_id).filter(Boolean);
    if (userIds.length) {
      const { error: errQuitarPlan } = await supabase.from("perfiles").update({ plan: "sin_plan" }).in("id", userIds);
      if (errQuitarPlan) console.error("Error quitando vitalicia a profesionales vencidos:", errQuitarPlan);
    }
  }

  // 4) Limpieza del log de rate-limit de whatsapp-send (solo se usa para
  // contar envíos de las últimas horas, no hace falta guardarlo más de 1 día)
  const hace1dia = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { error: errLimpiezaLog } = await supabase.from("whatsapp_envios_log").delete().lt("created_at", hace1dia);
  if (errLimpiezaLog) console.error("Error limpiando whatsapp_envios_log:", errLimpiezaLog);

  return new Response(
    JSON.stringify({
      ok: true,
      bajados: vencidos?.length || 0,
      recordatorios_enviados: recordatoriosEnviados,
      recordatorios_3dias: recordatorios3dias,
      recordatorios_1dia: recordatorios1dia,
      recordatorios_hoy: recordatoriosHoy,
      aliados_desactivados: aliadosVencidos?.length || 0,
      profesionales_desactivados: profVencidos?.length || 0,
    }),
    { headers: { "Content-Type": "application/json" } },
  );
});
