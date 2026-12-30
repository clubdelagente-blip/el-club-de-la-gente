// auth-otp — El Club de la Gente
// Supabase Edge Function · JWT: ON
// Genera y verifica códigos OTP enviados por WhatsApp para login seguro.
//
// POST { action: "send",   phone: "3001234567" }
// POST { action: "verify", phone: "3001234567", code: "123456" }
// POST { action: "verify", phone, code, registro: { nombre, fecha_nacimiento } }
//   -> además crea la cuenta: así nadie registra un número que no es suyo.
//
// Los topes de envío (por número y en total) los pone la base de datos:
// trigger trg_limitar_codigos, en proteger-acciones.sql.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL        = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TWILIO_ACCOUNT_SID  = Deno.env.get("TWILIO_ACCOUNT_SID")!;
const TWILIO_AUTH_TOKEN   = Deno.env.get("TWILIO_AUTH_TOKEN")!;
const TWILIO_FROM         = Deno.env.get("TWILIO_WHATSAPP_FROM")!;
const OTP_SALT            = Deno.env.get("OTP_SALT") ?? "ecdlg-otp-salt-2026";
// Plantilla "codigo_acceso" (WhatsApp Authentication), ya aprobada por Meta --
// reemplaza el Body de texto libre, que ya no sirve fuera del Sandbox.
const CONTENT_SID_CODIGO_ACCESO = "HX049ba09e8379963ad6c1967d7b4adf21";

const cors = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

async function hashCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(code + OTP_SALT);
  const buf  = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Código de 6 dígitos con el generador seguro, no con Math.random().
function codigoSeguro(): string {
  const n = crypto.getRandomValues(new Uint32Array(1))[0];
  return String(100000 + (n % 900000));
}

function claveAleatoria(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b => b.toString(16).padStart(2, "0")).join("");
}

// Desde esta fecha, una cuenta que nunca entró con código no está confirmada:
// pudo crearla alguien con el número de otra persona.
const CONFIRMAR_DESDE = Date.parse("2026-12-29T00:00:00Z");

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST")    return new Response("Method not allowed", { status: 405, headers: cors });

  try {
  const { action, phone, code, registro } = await req.json();
  // Siempre en 10 dígitos sin el indicativo "57" -- si esto no coincide
  // exactamente con lo que usó el registro para armar el correo interno
  // (dígitos + "@clubdelagente.app"), generateLink crea una cuenta nueva y
  // vacía en vez de resolver a la que ya existe.
  let digits = (phone ?? "").replace(/\D/g, "");
  while (digits.length > 10 && digits.startsWith("57")) digits = digits.slice(2);

  if (!digits || digits.length < 7) return json({ error: "Número inválido" }, 400);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // ── ENVIAR OTP ────────────────────────────────────────────────────────────
  if (action === "send") {
    if (!/^3\d{9}$/.test(digits)) return json({ error: "Número inválido" }, 400);

    // Generar código de 6 dígitos
    const otpCode  = codigoSeguro();
    const codeHash = await hashCode(otpCode);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabase.from("otp_tokens").delete().lt("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const { error: insertErr } = await supabase
      .from("otp_tokens")
      .insert({ phone: digits, code_hash: codeHash, expires_at: expiresAt });

    if (insertErr?.message?.includes("otp_limite")) {
      return json({ error: "Pediste varios códigos seguidos. Espera unos minutos e intenta de nuevo." }, 429);
    }
    if (insertErr) {
      console.error("[send] Error guardando OTP:", insertErr);
      return json({ error: "Error interno. Intenta de nuevo." }, 500);
    }
    // Los códigos anteriores de este número dejan de servir.
    await supabase.from("otp_tokens").update({ used: true }).eq("phone", digits).eq("used", false).neq("code_hash", codeHash);
    // Enviar por WhatsApp via Twilio -- plantilla Authentication aprobada en
    // vez de Body de texto libre (fuera del Sandbox, Meta exige plantilla).
    const to = digits.startsWith("57") ? `+${digits}` : `+57${digits}`;

    const formData = new URLSearchParams({
      From: `whatsapp:${TWILIO_FROM}`,
      To:   `whatsapp:${to}`,
      ContentSid: CONTENT_SID_CODIGO_ACCESO,
      ContentVariables: JSON.stringify({ "1": otpCode }),
    });

    const twilioRes = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method:  "POST",
        headers: {
          "Authorization": `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}`,
          "Content-Type":  "application/x-www-form-urlencoded",
        },
        body: formData,
      }
    );

    if (!twilioRes.ok) {
      const txt = await twilioRes.text();
      console.error("[send] Twilio error:", txt);
      return json({ error: "No se pudo enviar el código. Verifica tu número." }, 500);
    }

    return json({ ok: true });
  }

  // ── VERIFICAR OTP ─────────────────────────────────────────────────────────
  if (action === "verify") {
    const otp = (code ?? "").replace(/\s/g, "");
    if (!otp || otp.length !== 6 || !/^\d+$/.test(otp)) {
      return json({ error: "El código debe tener 6 dígitos." }, 400);
    }

    const { data: token, error: tokenErr } = await supabase
      .from("otp_tokens")
      .select("id, code_hash, intentos")
      .eq("phone", digits)
      .eq("used", false)
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (tokenErr || !token) {
      return json({ error: "Código incorrecto o vencido. Solicita uno nuevo." }, 401);
    }

    // Limite de intentos por codigo -- sin esto, se podian probar los
    // 1.000.000 de combinaciones de 6 digitos dentro de la ventana de 10 min.
    const MAX_INTENTOS = 5;
    if ((token.intentos ?? 0) >= MAX_INTENTOS) {
      await supabase.from("otp_tokens").update({ used: true }).eq("id", token.id);
      return json({ error: "Demasiados intentos. Solicita un código nuevo." }, 429);
    }

    // El intento se cuenta ANTES de comparar, y solo si nadie lo contó a la vez:
    // así no sirve mandar muchos códigos en paralelo para saltarse el límite.
    const contar = supabase.from("otp_tokens")
      .update({ intentos: (token.intentos ?? 0) + 1 }).eq("id", token.id).eq("used", false);
    const { data: contado } = await (token.intentos == null
      ? contar.is("intentos", null)
      : contar.eq("intentos", token.intentos)).select("id");
    if (!contado?.length) return json({ error: "Espera un momento e intenta de nuevo." }, 429);

    const codeHash = await hashCode(otp);
    if (token.code_hash !== codeHash) {
      return json({ error: "Código incorrecto o vencido. Solicita uno nuevo." }, 401);
    }

    // Marcar como usado (solo puede usarse una vez)
    await supabase.from("otp_tokens").update({ used: true }).eq("id", token.id);

    const email = `${digits}@clubdelagente.app`;

    // Registro: la cuenta se crea aquí, con el número ya comprobado.
    let existente = false;
    if (registro) {
      const nombre = String(registro.nombre ?? "").trim().slice(0, 80);
      const fecha = String(registro.fecha_nacimiento ?? "");
      if (!nombre || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return json({ error: "Completa tu nombre y fecha de nacimiento." }, 400);
      const { error: crearErr } = await supabase.auth.admin.createUser({
        email,
        password: claveAleatoria(),
        email_confirm: true,
        user_metadata: { nombre, whatsapp: digits, fecha_nacimiento: fecha, rol: "miembro" },
        app_metadata: { whatsapp_confirmado: true },
      });
      if (crearErr) {
        if (crearErr.code !== "email_exists" && !/already/i.test(crearErr.message || "")) {
          console.error("[registro] createUser error:", crearErr);
          return json({ error: "No pudimos crear tu cuenta. Intenta de nuevo." }, 500);
        }
        existente = true;
      }
    }

    // Generar enlace mágico para el email ficticio del miembro
    const enlace = () => supabase.auth.admin.generateLink({ type: "magiclink", email });
    let { data: linkData, error: linkErr } = await enlace();

    // Primera vez que el dueño del número entra con código: si alguien más
    // había creado la cuenta, su contraseña y sus sesiones dejan de servir.
    let recuperada = false;
    const usuario = linkData?.user;
    if (!linkErr && usuario && !usuario.app_metadata?.whatsapp_confirmado && Date.parse(usuario.created_at) >= CONFIRMAR_DESDE) {
      // Los aliados reciben su acceso del Club, con contraseña: no se toca.
      const { data: aliado } = await supabase.from("aliados").select("id")
        .eq("user_id", usuario.id).not("contaclub_standalone", "is", true).limit(1).maybeSingle();
      const { error: confErr } = await supabase.auth.admin.updateUserById(usuario.id, {
        ...(aliado ? {} : { password: claveAleatoria() }),
        app_metadata: { whatsapp_confirmado: true },
      });
      if (confErr) {
        console.error("[verify] no se pudo confirmar la cuenta:", confErr);
        return json({ error: "Error al generar acceso. Intenta de nuevo." }, 500);
      }
      if (!aliado) {
        const { error: sesErr } = await supabase.rpc("cerrar_sesiones_cuenta", { p_id: usuario.id });
        if (sesErr) console.error("[verify] no se cerraron las sesiones anteriores:", sesErr);
        recuperada = true;
      }
      ({ data: linkData, error: linkErr } = await enlace());
    }

    if (linkErr || !linkData?.properties?.hashed_token) {
      console.error("generateLink error:", linkErr);
      return json({ error: "Error al generar acceso. Intenta de nuevo." }, 500);
    }

    return json({ hashed_token: linkData.properties.hashed_token, existente, recuperada });
  }

  return json({ error: "Acción no reconocida" }, 400);

  } catch (err) {
    console.error("[auth-otp] crash:", err);
    return json({ error: "Error interno. Revisa los logs." }, 500);
  }
});
