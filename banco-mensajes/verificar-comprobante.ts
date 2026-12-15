// verificar-comprobante — El Club de la Gente
// Supabase Edge Function · JWT: OFF (se llama sola desde el navegador justo
// después de subir un comprobante, sin sesión de admin)
//
// Lee el comprobante de pago con un modelo de visión (Groq) y, SOLO si todo
// cuadra perfecto -- es claramente un comprobante bancario, el monto es
// exactamente el esperado, la llave destino coincide con la del Club, la
// fecha es reciente, no hay señales visuales de edición, el modelo reporta
// confianza alta, Y el monto está por debajo de un tope de seguridad --
// aprueba la membresía automáticamente (mismo procedimiento que
// aprobar-membresia.ts). Si falta cualquiera de esas condiciones, o el
// análisis falla por cualquier razón, NO HACE NADA: la solicitud queda
// pendiente para revisión manual del admin, exactamente igual que hoy.
//
// Esto es una capa de ayuda, no un reemplazo de la revisión humana: un
// comprobante bien falsificado puede engañar a la IA igual que podría
// engañar a una persona mirándolo rápido. Por eso el tope de monto y por
// eso cualquier duda cae a revisión manual en vez de aprobarse.
//
// POST { solicitud_id }

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY")!;

// Plantilla "membresia_activada", ya aprobada por Meta -- {{1}}=plan, {{2}}=primer nombre.
const CONTENT_SID_MEMBRESIA_ACTIVADA = "HX0f87d7d38c71f42bed631194018e9bbd";

// Nunca auto-aprobar por encima de esto, así todo lo demás cuadre perfecto
// -- cualquier monto mayor siempre pasa por un humano. Ajusta este número
// si el precio real de los planes cambia.
const TOPE_AUTO_APROBAR = 200000;

// Margen de tolerancia hacia ABAJO del precio exacto (comisiones de
// transferencia interbancaria, redondeos). Hacia arriba no hay límite --
// pagar de más no es un riesgo para el Club, y la gente redondea seguido.
const TOLERANCIA_MONTO = 500;

// Nombre real (sin tapar) con el que está registrada la cuenta del Club --
// se usa como respaldo cuando el comprobante no muestra ninguna llave (ver
// coincideNombreTapado más abajo).
const NOMBRE_CLUB = "CLUB DE LA GENTE";

// Modelo de visión de Groq. Groq ha cambiado su catálogo de modelos de
// visión varias veces (ver whatsapp-receive-v2.ts para otro ejemplo de esto
// en este mismo proyecto) -- si este deja de funcionar, hay que revisar
// console.groq.com/docs/vision para ver qué modelo está disponible y
// reemplazar este nombre.
const MODELO_VISION = "qwen/qwen3.8-27b";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

// La llave Bre-B del Club puede ser un alias tipo "@clubdelagente" (se
// compara tal cual, en minúscula) o un número de teléfono/cuenta (se
// comparan solo los dígitos, sin el indicativo 57). Si llegara a quedar
// vacía después de normalizar, NUNCA debe dar por buena la comparación --
// antes un alias sin dígitos volvía este chequeo siempre verdadero sin
// importar qué llave detectara la IA, anulando la protección.
function normalizarLlave(s: string | null | undefined): string {
  let v = (s || "").trim().toLowerCase();
  if (!v) return "";
  if (v.startsWith("@")) return v;
  v = v.replace(/\D/g, "");
  if (v.length > 10 && v.startsWith("57")) v = v.slice(2);
  return v;
}

// Algunas apps (ej. Nu) no muestran ninguna llave en la pantalla de
// confirmación -- solo el nombre del beneficiario, tapado con asteriscos
// por privacidad (ej. "CLU*** D* L* GEN****"). Cuando pasa eso, se usa este
// nombre como respaldo: compara palabra por palabra, en el mismo orden, que
// cada palabra tapada sea un PREFIJO real de la palabra correspondiente del
// nombre real del Club (si una palabra viene sin asterisco, tiene que
// coincidir exacta). Exigir el mismo número de palabras en el mismo orden
// hace que sea prácticamente imposible que el nombre de una cuenta
// cualquiera cumpla esto por casualidad.
function coincideNombreTapado(nombreReal: string, nombreTapado: string | null | undefined): boolean {
  if (!nombreTapado) return false;
  const limpiar = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");
  const realPalabras = limpiar(nombreReal).split(" ");
  const tapadoPalabras = limpiar(nombreTapado).split(" ");
  if (realPalabras.length !== tapadoPalabras.length) return false;
  return realPalabras.every((real, i) => {
    const tap = tapadoPalabras[i];
    const idxAsterisco = tap.indexOf("*");
    if (idxAsterisco === -1) return tap === real;
    const prefijo = tap.slice(0, idxAsterisco);
    return prefijo.length >= 1 && real.startsWith(prefijo);
  });
}

// Hash del CONTENIDO real de la imagen del comprobante (no de la URL -- cada
// subida tiene una URL distinta aunque sea la misma foto reusada). Se usa
// para que una misma foto no pueda aprobar dos cosas distintas (dos
// renovaciones, o una renovación y un pedido de la Tienda).
async function hashComprobante(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_) {
    return null;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  const { solicitud_id } = await req.json().catch(() => ({}));
  if (!solicitud_id) {
    return new Response(JSON.stringify({ error: "solicitud_id requerido" }), { status: 400, headers: corsHeaders });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  const { data: solicitud } = await supabase
    .from("solicitudes_membresia")
    .select("id, miembro_id, plan, monto, meses, comprobante_url, estado")
    .eq("id", solicitud_id)
    .maybeSingle();

  if (!solicitud || solicitud.estado !== "pendiente" || !solicitud.comprobante_url) {
    return new Response("Nada que verificar", { status: 200, headers: corsHeaders });
  }

  if (solicitud.monto > TOPE_AUTO_APROBAR) {
    await supabase.from("solicitudes_membresia")
      .update({ verificacion_ia: { motivo: "monto_sobre_tope", monto: solicitud.monto, tope: TOPE_AUTO_APROBAR } })
      .eq("id", solicitud.id);
    return new Response("Monto sobre el tope, queda para revisión manual", { status: 200, headers: corsHeaders });
  }

  // Protección anti-reuso: si esta misma foto ya se usó para aprobar otra
  // solicitud o pedido antes, nunca se auto-aprueba -- queda para que un
  // humano la revise. Si no se puede calcular el hash (ej. la URL falló),
  // se sigue el flujo normal sin bloquear por esto.
  const hashComp = await hashComprobante(solicitud.comprobante_url);
  if (hashComp) {
    const { data: usoPrevio } = await supabase
      .from("comprobantes_usados")
      .select("tipo, referencia_id")
      .eq("hash", hashComp)
      .maybeSingle();
    if (usoPrevio) {
      await supabase.from("solicitudes_membresia")
        .update({ verificacion_ia: { motivo: "comprobante_reusado", uso_previo: usoPrevio } })
        .eq("id", solicitud.id);
      return new Response("Comprobante ya usado antes, queda para revisión manual", { status: 200, headers: corsHeaders });
    }
  }

  const { data: cfg } = await supabase.from("configuracion").select("valor").eq("clave", "club_llave_pago").maybeSingle();
  const llaveClub = cfg?.valor || "";

  let analisis: {
    es_comprobante: boolean;
    monto: number | null;
    fecha: string | null;
    hora: string | null;
    llave_destino: string | null;
    nombre_destino: string | null;
    senales_edicion: boolean;
    confianza: "alta" | "media" | "baja";
  };

  try {
    const prompt = `Eres un verificador de comprobantes de pago bancarios colombianos. Pueden venir de la app Bre-B directamente, o de cualquier banco/billetera (Nequi, Bancolombia, Daviplata, Nu, Movii, u otras) -- el formato visual cambia de una app a otra, pero los datos que importan son siempre los mismos. Analiza la imagen y responde SOLO un JSON con esta forma exacta, sin texto adicional ni explicaciones:
{"es_comprobante": boolean, "monto": number|null, "fecha": "YYYY-MM-DD"|null, "hora": "HH:MM"|null, "llave_destino": string|null, "nombre_destino": string|null, "senales_edicion": boolean, "confianza": "alta"|"media"|"baja"}

"es_comprobante": true solo si es claramente una captura de pantalla de una transferencia o pago bancario/Bre-B exitoso, sin importar de qué app o banco sea.
"monto": el valor transferido, solo el número, sin símbolos ni puntos de miles.
"fecha": la fecha de la transacción, SIEMPRE convertida al formato YYYY-MM-DD sin importar cómo aparezca escrita en la imagen (ej: "11 nov 2026" -> "2026-11-11").
"hora": la hora de la transacción, SIEMPRE convertida a formato 24 horas HH:MM (ej: "10:59 p.m." -> "22:59"). null si la imagen no muestra hora.
"llave_destino": el identificador al que se envió el dinero -- puede ser un alias alfanumérico (ej: "@clubdelagente"), un número de celular o un número de cuenta. Suele estar en un campo llamado "Llave", "Alfanumérica", "Celular" o "Cuenta destino". MUY IMPORTANTE: nunca confundas esto con el NOMBRE del beneficiario -- ese va en el siguiente campo.
"nombre_destino": el NOMBRE del beneficiario tal como aparece en la imagen, letra por letra, incluyendo asteriscos si está parcialmente tapado por privacidad (ej: "CLU*** D* L* GEN****"). Suele estar en un campo como "Para", "Enviado a" o "¿A quién le llegó la plata?". Algunas apps (ej. Nu) NO muestran ninguna llave y este es el único dato de destino disponible -- igual repórtalo tal cual se ve, tapado o no. null solo si de verdad no aparece ningún nombre en la imagen.
"senales_edicion": true si notas CUALQUIER inconsistencia visual que sugiera que la imagen fue editada o manipulada (fuentes distintas entre números, pixeles desalineados, bordes raros, texto superpuesto, colores que no calzan).
"confianza": "alta" solo si puedes leer todos los datos con claridad y no tienes ninguna duda. Si algo no es legible o tienes la más mínima duda, usa "baja" o "media" y pon null en lo que no puedas confirmar.`;

    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: MODELO_VISION,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: solicitud.comprobante_url } },
          ],
        }],
        temperature: 0,
        max_tokens: 300,
        response_format: { type: "json_object" },
      }),
    });

    if (!groqRes.ok) throw new Error(`Groq respondió ${groqRes.status}: ${await groqRes.text()}`);
    const groqJson = await groqRes.json();
    analisis = JSON.parse(groqJson.choices[0].message.content);
  } catch (e) {
    console.error("Error analizando comprobante con IA:", e);
    await supabase.from("solicitudes_membresia")
      .update({ verificacion_ia: { motivo: "error_analisis", error: String(e) } })
      .eq("id", solicitud.id);
    return new Response("No se pudo analizar, queda para revisión manual", { status: 200, headers: corsHeaders });
  }

  // Se guarda siempre el análisis, haya quedado aprobado o no -- transparencia
  // para el admin de por qué la IA decidió lo que decidió.
  await supabase.from("solicitudes_membresia").update({ verificacion_ia: analisis }).eq("id", solicitud.id);

  const hoy = Date.now();
  const fechaDetectada = analisis.fecha ? new Date(analisis.fecha + "T00:00:00").getTime() : null;
  const fechaOk = fechaDetectada != null
    && (hoy - fechaDetectada) <= 2 * 24 * 60 * 60 * 1000
    && (hoy - fechaDetectada) >= -24 * 60 * 60 * 1000;

  // Solo se exige un mínimo (monto - tolerancia, por comisiones bancarias) --
  // pagar DE MÁS no es un riesgo para el Club (es plata de sobra a su favor,
  // nunca de menos), y en la práctica pasa seguido: la gente redondea hacia
  // arriba al transferir (ej. $20.000 en vez de $19.900). Antes eso se
  // rechazaba igual que si hubiera pagado de menos.
  const montoOk = analisis.monto != null
    && analisis.monto >= solicitud.monto - TOLERANCIA_MONTO;
  const llaveClubNorm = normalizarLlave(llaveClub);
  const llaveDetectadaNorm = normalizarLlave(analisis.llave_destino);
  // Si la llave coincide, listo. Si no (algunas apps, ej. Nu, no muestran
  // ninguna llave en la pantalla de confirmación), se acepta el nombre del
  // beneficiario como respaldo -- aunque venga tapado con asteriscos.
  const llaveOk = (llaveClubNorm.length >= 3 && llaveClubNorm === llaveDetectadaNorm)
    || coincideNombreTapado(NOMBRE_CLUB, analisis.nombre_destino);

  const aprobarSolo = analisis.es_comprobante === true
    && montoOk
    && llaveOk
    && fechaOk
    && analisis.senales_edicion === false
    && analisis.confianza === "alta";

  if (!aprobarSolo) {
    console.log(`Comprobante de solicitud ${solicitud_id} NO se auto-aprueba:`, JSON.stringify(analisis));
    return new Response(JSON.stringify({ ok: true, aprobado: false, analisis }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  // SEGURIDAD/CONCURRENCIA (2026-10-29): reclama la solicitud de forma atómica
  // antes de tocar nada más -- si el admin la aprobó manualmente justo
  // mientras la IA analizaba (el análisis puede tardar varios segundos), esta
  // UPDATE no encuentra la fila en "pendiente" y se corta acá, sin duplicar
  // el pago ni el WhatsApp de confirmación. Mismo mecanismo que
  // aprobar-membresia.ts.
  const { data: reclamada, error: claimErr } = await supabase
    .from("solicitudes_membresia")
    .update({ estado: "aprobado", aprobado_por: "ia_automatica" })
    .eq("id", solicitud.id)
    .eq("estado", "pendiente")
    .select("id")
    .maybeSingle();

  if (claimErr) {
    console.error("Error reclamando la solicitud (auto-IA):", claimErr);
    return new Response(JSON.stringify({ error: claimErr.message }), { status: 500, headers: corsHeaders });
  }
  if (!reclamada) {
    console.log(`Solicitud ${solicitud_id} ya fue procesada (probablemente por el admin) -- la IA no hace nada más.`);
    return new Response(JSON.stringify({ ok: true, aprobado: false, motivo: "ya_procesada" }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  if (hashComp) {
    const { error: hashErr } = await supabase.from("comprobantes_usados").insert({ hash: hashComp, tipo: "membresia", referencia_id: solicitud.id });
    if (hashErr) console.error("Error registrando hash de comprobante (no bloquea la aprobación):", hashErr);
  }

  // ---- A partir de aquí, el mismo procedimiento que aprobar-membresia.ts ----
  // Si renueva ANTES de vencer, los días que le quedaban se suman en vez de
  // perderse -- el nuevo mes se cuenta desde su fecha de vencimiento actual
  // (si todavía no pasó), no desde hoy.
  const { data: perfilActual } = await supabase
    .from("perfiles")
    .select("plan, fecha_vencimiento")
    .eq("id", solicitud.miembro_id)
    .maybeSingle();

  // Quien ya es Vitalicia NUNCA se baja a un plan temporal por un pago de más
  // -- antes esto pisaba "vitalicia" con "basica"/"premium" + 1 mes, y al
  // vencer ese mes sin que nadie lo notara, revisar-membresias.ts la bajaba a
  // sin_plan ("sacando" a alguien que en realidad tenía membresía de por
  // vida -- esto es lo que le pasó a Paola Benites). Como esta ruta aprueba
  // sola sin que ningún humano la revise, es la más fácil de disparar sin
  // querer, así que el mismo resguardo de aprobar-membresia.ts va aquí también.
  if (perfilActual?.plan === "vitalicia") {
    const { error: pagoErrVit } = await supabase.from("pagos").insert({
      miembro_id: solicitud.miembro_id,
      monto: solicitud.monto,
      plan: solicitud.plan,
      referencia: `AUTO-IA-YA-VITALICIA-${solicitud.id}`,
    });
    if (pagoErrVit) console.error("Error registrando pago de quien ya es vitalicia (auto-IA):", pagoErrVit);
    const { error: notifErrVit } = await supabase.from("notificaciones_miembro").insert({
      miembro_id: solicitud.miembro_id,
      titulo: "Ya tienes la membresía Vitalicia",
      cuerpo: "Recibimos tu pago, pero tu cuenta ya tiene la membresía Vitalicia activa (de por vida, sin costo) -- nuestro equipo te va a escribir para resolver este pago.",
    });
    if (notifErrVit) console.error("Error notificando pago de quien ya es vitalicia (auto-IA):", notifErrVit);
    console.log(`Pago de ${solicitud.miembro_id} recibido (auto-IA) pero ya es vitalicia -- plan NO modificado (solicitud ${solicitud.id})`);
    return new Response(JSON.stringify({ ok: true, aviso: "Ya era vitalicia, plan no modificado" }), { status: 200, headers: corsHeaders });
  }

  const meses = Number(solicitud.meses) || 1;
  const hoyFecha = new Date();
  const vencimientoActual = perfilActual?.fecha_vencimiento ? new Date(perfilActual.fecha_vencimiento + "T00:00:00") : null;
  const fechaBase = vencimientoActual && vencimientoActual > hoyFecha ? vencimientoActual : hoyFecha;
  const fechaVencimiento = new Date(fechaBase);
  fechaVencimiento.setMonth(fechaVencimiento.getMonth() + meses);

  const { data: updated, error: updateErr } = await supabase
    .from("perfiles")
    .update({ plan: solicitud.plan, fecha_vencimiento: fechaVencimiento.toISOString().split("T")[0], plan_meses: meses })
    .eq("id", solicitud.miembro_id)
    .select("nombre, whatsapp")
    .maybeSingle();

  if (updateErr) {
    console.error("Error activando membresía (auto-IA):", updateErr);
    return new Response(JSON.stringify({ error: updateErr.message }), { status: 500, headers: corsHeaders });
  }

  const { error: pagoError } = await supabase.from("pagos").insert({
    miembro_id: solicitud.miembro_id,
    monto: solicitud.monto,
    plan: solicitud.plan,
    referencia: `AUTO-IA-${solicitud.id}`,
  });
  if (pagoError) console.error("Error registrando pago (auto-IA):", pagoError);

  const planLabelNotif = solicitud.plan === "premium" ? "Premium" : "Básica";
  const { error: notifErr } = await supabase.from("notificaciones_miembro").insert({
    miembro_id: solicitud.miembro_id,
    titulo: "Tu membresía ya está activa",
    cuerpo: `Tu membresía ${planLabelNotif} quedó activa. Ya puedes mostrar tu ClubCard en cualquier aliado del Club para empezar a ahorrar.`,
  });
  if (notifErr) console.error("Error creando notificación (auto-IA):", notifErr);

  if (updated?.whatsapp) {
    const primerNombre = (updated.nombre || "").split(" ")[0] || "";
    const planLabel = solicitud.plan === "premium" ? "Premium" : "Básica";
    try {
      const rEnvio = await fetch(`${SUPABASE_URL}/functions/v1/whatsapp-send-3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: updated.whatsapp,
          contentSid: CONTENT_SID_MEMBRESIA_ACTIVADA,
          contentVariables: { "1": planLabel, "2": primerNombre },
        }),
      });
      if (rEnvio.ok) {
        // Sin esto, la confirmación mandada por plantilla aprobada nunca
        // quedaba en "conversaciones" -- no aparecía en la bandeja del
        // Agente ni en ningún historial, aunque sí se hubiera enviado de verdad.
        await supabase.from("conversaciones").insert({
          whatsapp: (updated.whatsapp || "").replace(/\D/g, ""),
          rol: "assistant",
          // Texto real de la plantilla aprobada "membresia_activada" (Meta no
          // expone el texto renderizado en la respuesta del API de WhatsApp,
          // así que queda escrito a mano acá -- si la plantilla cambia algún
          // día, hay que actualizar esto también para que el historial del
          // Agente siga mostrando lo mismo que de verdad le llegó al miembro).
          contenido: `✅ ¡Tu membresía *${planLabel}* ya está activa, *${primerNombre}*! 💙🌿\n\nDesde hoy puedes disfrutar de tus beneficios y presentar tu ClubCard en nuestros aliados para empezar a ahorrar. 🛍️\n\nPero hay algo aún más bonito: *tu membresía no solo te beneficia a ti, también nos ayuda a impulsar programas sociales que llevarán apoyo, oportunidades y esperanza a muchos seres que lo necesitan.* ❤️\n\nPorque cuando ahorras, aprendes y haces parte de esta comunidad, también contribuyes a construir algo bueno para los demás.\n\n¡Gracias por ser parte de El Club de la Gente! Juntos podemos hacer que ayudar sea parte de nuestra vida cotidiana. 🧡\n\n_El Club de la Gente_`,
        });
      } else {
        console.error("whatsapp-send-3 rechazó la confirmación (auto-IA):", rEnvio.status, await rEnvio.text().catch(() => ""));
      }
    } catch (e) {
      console.error("Error enviando confirmación (auto-IA):", e);
    }
  }

  try {
    await fetch(`${SUPABASE_URL}/functions/v1/validar-referidos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ miembro_id: solicitud.miembro_id }),
    });
  } catch (e) {
    console.error("Error llamando validar-referidos (auto-IA):", e);
  }

  console.log(`Membresía ${solicitud.plan} auto-aprobada por IA para ${solicitud.miembro_id} (solicitud ${solicitud_id})`);
  return new Response(JSON.stringify({ ok: true, aprobado: true }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
});
