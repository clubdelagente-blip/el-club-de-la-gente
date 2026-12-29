// whatsapp-send — El Club de la Gente
// Supabase Edge Function (publicada como whatsapp-send-3) · JWT: OFF
//
// QUIÉN PUEDE MANDAR QUÉ (2026-12-29)
// La URL es pública (está en el código de la web), así que no se confía en
// quien llama salvo que traiga la sesión de un administrador:
//
//  · Administrador (header Authorization con su sesión): texto libre, fotos,
//    audios y plantillas, a cualquier celular colombiano. Lo usa Admin.html.
//  · Cualquier otro (registro, pagos, Verificar, funciones internas): solo a
//    números ya registrados, y solo plantillas aprobadas por Meta o uno de los
//    TEXTOS_FIJOS de abajo, que se vuelven a armar acá. Los enlaces a sitios
//    ajenos al Club se quitan de las variables.
//
// Antes cualquiera podía mandarle a un miembro el texto que quisiera, con el
// número oficial del Club. Si una función nueva necesita otro texto, hay que
// agregarlo a TEXTOS_FIJOS (o, mejor, crear una plantilla).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const TWILIO_SID = Deno.env.get("TWILIO_ACCOUNT_SID")!;
const TWILIO_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN")!;
// URGENTE (2026-10-29): esto estaba fijo en el número de Sandbox
// (+14155238886) incluso después de pasar a cuenta de pago con Sender de
// producción aprobado (+573170142609) -- la inmensa mayoría de los mensajes
// del Club seguían intentando salir desde el número viejo. Ahora usa la
// misma variable de entorno que ya configuró auth-otp.ts.
const FROM = "whatsapp:" + Deno.env.get("TWILIO_WHATSAPP_FROM")!;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// El Admin chatea en vivo con esta misma función: su límite es amplio. El de
// los demás solo tiene que alcanzar para avisos automáticos.
const LIMITE_ADMIN = 60;
const LIMITE_OTROS = 20;
const VENTANA_MIN = 10;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Celular en 10 dígitos, sin el 57. Vacío si no es un número colombiano.
function diezDigitos(valor: unknown): string {
  let d = String(valor ?? "").replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("57")) d = d.slice(2);
  return d.length === 10 ? d : "";
}

// Un nombre o un plan dentro de un texto fijo: solo letras, números y espacios.
const limpio = (v: string, siVacio: string) =>
  v.replace(/[^\p{L}\p{M}\p{N} '·()-]/gu, "").trim().slice(0, 40) || siVacio;

const TEXTOS_FIJOS: { patron: RegExp; armar: (m: RegExpMatchArray) => string }[] = [
  { // auth.js y checkout.js
    patron: /^¡Hola, \*([^\n]*?)\*! 👀 Tu comprobante de pago de la membresía \*([^\n]*?)\* quedó en revisión manual/u,
    armar: (m) => `¡Hola, *${limpio(m[1], "Miembro")}*! 👀 Tu comprobante de pago de la membresía *${limpio(m[2], "del Club")}* quedó en revisión manual de nuestro equipo.\n\nTe avisaremos por aquí apenas quede verificado. Mientras tanto, ya puedes entrar a tu cuenta aquí: https://elclubdelagente.com/Registro.html?modo=login\n\n_El Club de la Gente_`,
  },
  { // auth.js (se registró pagando primero)
    patron: /^¡Hola, \*([^\n]*?)\*! 💙🌿\n\n¡Ya eres parte de \*El Club de la Gente\*! 🎉🤝\n\nRecibimos tu comprobante de pago de la membresía \*([^\n]*?)\*\./u,
    armar: (m) => `¡Hola, *${limpio(m[1], "Miembro")}*! 💙🌿\n\n¡Ya eres parte de *El Club de la Gente*! 🎉🤝\n\nRecibimos tu comprobante de pago de la membresía *${limpio(m[2], "del Club")}*. Nos alegra muchísimo darte la bienvenida a esta comunidad donde juntos *ahorramos, aprendemos y ayudamos*. 🧡\n\n¡Prepárate para disfrutar de tus beneficios y ser parte de algo que va más allá de una membresía!\n\nEntra a tu cuenta cuando quieras aquí: https://elclubdelagente.com/Registro.html?modo=login\n\n*¡Qué alegría tenerte aquí!* 💙\n\n_El Club de la Gente_`,
  },
  { // verificar-foto-perfil
    patron: /^Hola ([^\n]*?), quitamos tu foto de perfil del Club/u,
    armar: (m) => `Hola ${limpio(m[1], "")}, quitamos tu foto de perfil del Club porque no cumplía con las normas de la comunidad. Puedes subir una nueva cuando quieras desde tu perfil en la app.\n\nEl Club de la Gente`,
  },
  { // regalar-vitalicia (cuenta que ya existía)
    patron: /^🎁 ¡Hola ([^\n]*?)! El Club de la Gente te regaló la membresía \*Vitalicia\*/u,
    armar: (m) => `🎁 ¡Hola ${limpio(m[1], "Miembro")}! El Club de la Gente te regaló la membresía *Vitalicia* — descuentos ilimitados para siempre en todos los aliados, sin ningún costo. Ya está activa en tu cuenta.\n\nEl Club de la Gente`,
  },
];

// Avisos que manda el sistema solo: cada uno sale una vez al día por persona,
// aunque alguien ponga a correr de nuevo la función que los envía.
const UNA_VEZ_AL_DIA = new Set([
  "HXff073eb3a93c3735d92b8a7dea3be4fa", // cumpleaños (Premium)
  "HX3f6892fbda13a2f0c9725bc696c60c26", // cumpleaños (los demás)
  "HXfe3ec7941a7cbeeb7d023e9fd4c28158", // fecha especial
  "HX023ee3ad2125404f0501fc552e50fe58", // renovación, 3 días antes
  "HXad47d75a9fa4487e305e554f29f8724d", // renovación, 1 día antes
  "HX371335f8855ff3dce0890e8e3237f2de", // membresía vencida
  "HX13636f2eda495f25ab49aa1807d7d8a3", // vitalicia por referidos
]);

// Quita de una variable los enlaces que no son del Club. WhatsApp convierte en
// enlace también "sitio.com" sin https, por eso se revisan las dos formas.
const DOMINIOS_CLUB = ["elclubdelagente.com", "contaclub.online", new URL(SUPABASE_URL).hostname];
const ENLACE = /[a-z][a-z0-9+.-]*:\/\/\S+|\b(?:[\p{L}\p{N}-]+\.)+(?:com|co|net|org|info|biz|io|app|dev|me|link|site|online|shop|store|top|xyz|club|live|vip|pro|ly|gl|gd|cc|ru|cn|tk|ml|ga|cf|gq|to|us|uk|es|mx|br|ar|cl|pe|ec|ve|page|web|website|space|fun|click|icu)\b\S*/giu;
function sinEnlacesAjenos(texto: string): string {
  return texto.replace(ENLACE, (e) => {
    try {
      const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(e) ? e : "https://" + e);
      const host = u.hostname.replace(/^www\./, "");
      if (u.protocol === "https:" && !u.username && DOMINIOS_CLUB.includes(host)) return e;
    } catch (_) { /* no es un enlace válido: se quita igual */ }
    return "(enlace omitido)";
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // ---------- Quién llama ----------
    let esAdmin = false;
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (token) {
      const { data: sesion } = await supabase.auth.getUser(token);
      if (sesion?.user) {
        const { data: perfil } = await supabase.from("perfiles").select("rol").eq("id", sesion.user.id).maybeSingle();
        esAdmin = perfil?.rol === "admin";
      }
    }

    // ---------- Qué quiere mandar ----------
    // contentSid/contentVariables manda una plantilla aprobada por Meta en vez
    // de texto libre -- necesario fuera de la ventana de 24h.
    const { to, body, mediaUrl, contentSid, contentVariables } = await req.json();
    if (!to || (!body && !mediaUrl && !contentSid)) return responder({ error: "Faltan datos" }, 400);
    if (body && (typeof body !== "string" || body.length > 1000)) return responder({ error: "Mensaje inválido" }, 400);
    if (mediaUrl && (typeof mediaUrl !== "string" || !/^https:\/\//.test(mediaUrl))) return responder({ error: "Media inválida" }, 400);
    if (contentSid && (typeof contentSid !== "string" || !/^HX[0-9a-f]{32}$/.test(contentSid))) return responder({ error: "contentSid inválido" }, 400);
    if (contentVariables && (typeof contentVariables !== "object" || Array.isArray(contentVariables))) return responder({ error: "contentVariables inválido" }, 400);

    const numero = diezDigitos(to);
    if (!numero) return responder({ error: "Número inválido" }, 400);

    let texto: string | undefined = body || undefined;
    let variables = contentVariables;
    if (!esAdmin) {
      if (mediaUrl) return responder({ error: "Inicia sesión como administrador para enviar archivos" }, 403);
      if (!contentSid) {
        texto = undefined;
        for (const t of TEXTOS_FIJOS) {
          const m = (body as string).match(t.patron);
          if (m) { texto = t.armar(m); break; }
        }
        if (!texto) {
          console.warn("Rechazado: texto libre sin sesión de administrador");
          return responder({ error: "Inicia sesión como administrador para escribir mensajes" }, 403);
        }
      }
      if (variables) {
        variables = Object.fromEntries(
          Object.entries(variables).map(([k, v]) => [k, sinEnlacesAjenos(String(v ?? "")).slice(0, 1000)])
        );
      }

      // Solo números que ya están en la base. El "%" entre dígitos encuentra
      // el número aunque se haya guardado con espacios, guiones o +57.
      const patronNumero = "%" + numero.split("").join("%") + "%";
      const [p, a, c] = await Promise.all([
        supabase.from("perfiles").select("whatsapp").like("whatsapp", patronNumero).limit(20),
        supabase.from("aliados").select("whatsapp").like("whatsapp", patronNumero).limit(20),
        supabase.from("configuracion").select("valor").eq("clave", "numero_admin_notificaciones").maybeSingle(),
      ]);
      if (p.error || a.error) throw p.error || a.error;
      const guardados = [...(p.data || []), ...(a.data || [])].map((r) => r.whatsapp);
      if (![...guardados, c.data?.valor].some((w) => diezDigitos(w) === numero)) {
        console.warn(`Rechazado: el número terminado en ${numero.slice(-4)} no está registrado`);
        return responder({ error: "Número no autorizado" }, 403);
      }
    }

    // ---------- Límite de frecuencia por destinatario ----------
    const desde = new Date(Date.now() - VENTANA_MIN * 60 * 1000).toISOString();
    const { count } = await supabase
      .from("whatsapp_envios_log")
      .select("id", { count: "exact", head: true })
      .eq("numero", numero)
      .gt("created_at", desde);
    if ((count ?? 0) >= (esAdmin ? LIMITE_ADMIN : LIMITE_OTROS)) {
      console.warn(`Límite de envíos alcanzado para el número terminado en ${numero.slice(-4)}`);
      return responder({ error: "Demasiados mensajes a este número, intenta más tarde" }, 429);
    }

    // ---------- Avisos de una vez al día ----------
    let clave = "";
    if (!esAdmin && contentSid && UNA_VEZ_AL_DIA.has(contentSid)) {
      const diaColombia = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
      clave = `${contentSid}:${numero}:${diaColombia}`;
      const { error: repetido } = await supabase.from("avisos_enviados").insert({ clave });
      if (repetido?.code === "23505") return responder({ error: "Este aviso ya se envió hoy" }, 409);
      if (repetido) { console.error("No se pudo anotar el aviso:", repetido); clave = ""; }
    }

    // ---------- Envío ----------
    const campos: Record<string, string> = { From: FROM, To: "whatsapp:+57" + numero };
    if (contentSid) {
      campos.ContentSid = contentSid;
      if (variables) campos.ContentVariables = JSON.stringify(variables);
    } else if (texto) {
      campos.Body = texto;
    }
    if (mediaUrl) campos.MediaUrl = mediaUrl;

    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${TWILIO_SID}:${TWILIO_TOKEN}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(campos).toString(),
    });
    const json = await r.json();
    if (!r.ok) {
      console.error("Twilio rechazó el envío:", JSON.stringify(json));
      if (clave) await supabase.from("avisos_enviados").delete().eq("clave", clave);
      return responder({ error: json.message }, 400);
    }

    console.log(`Enviado, sid=${json.sid}`);
    const { error: logErr } = await supabase.from("whatsapp_envios_log").insert({ numero });
    if (logErr) console.error("Error registrando envío en whatsapp_envios_log:", logErr);
    return responder({ ok: true, sid: json.sid });
  } catch (e) {
    console.error("Error inesperado en whatsapp-send:", e);
    return responder({ error: "Error interno. Intenta de nuevo." }, 500);
  }
});
