// Edge Function: generar-sesion-aliado
// Genera un link de acceso (magic link) para que el Admin pueda entrar al
// panel "Mi negocio" de un aliado, como si fuera él -- sin necesitar su
// contraseña. Solo responde a una sesión iniciada cuyo perfil tenga
// rol = 'admin'. Usa la Service Role key, que solo existe acá en el
// servidor, nunca en el navegador.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    // 1. Quién llama: tiene que ser una sesión válida de un administrador.
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return responder({ error: "Inicia sesión como administrador" }, 401);

    const { data: sesion, error: errSesion } = await supabaseAdmin.auth.getUser(token);
    if (errSesion || !sesion?.user) {
      return responder({ error: "Tu sesión venció. Vuelve a entrar a Admin." }, 401);
    }

    const { data: perfil, error: errPerfil } = await supabaseAdmin
      .from("perfiles")
      .select("rol")
      .eq("id", sesion.user.id)
      .maybeSingle();
    if (errPerfil || perfil?.rol !== "admin") {
      return responder({ error: "Solo un administrador puede hacer esto" }, 403);
    }

    // 2. A qué aliado quiere entrar.
    const { aliado_id } = await req.json();
    if (!aliado_id) return responder({ error: "Falta aliado_id" }, 400);

    const { data: aliado, error: errAliado } = await supabaseAdmin
      .from("aliados")
      .select("user_id, nombre")
      .eq("id", aliado_id)
      .maybeSingle();
    if (errAliado || !aliado) return responder({ error: "Aliado no encontrado" }, 404);
    if (!aliado.user_id) {
      return responder({ error: "Este aliado todavía no tiene cuenta de acceso -- créala primero desde 'Editar'." }, 400);
    }

    const { data: userData, error: errUser } = await supabaseAdmin.auth.admin.getUserById(aliado.user_id);
    if (errUser || !userData?.user?.email) {
      return responder({ error: "No se pudo obtener la cuenta del aliado" }, 400);
    }

    // 3. El link de acceso.
    const { data: linkData, error: errLink } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: userData.user.email,
      options: { redirectTo: "https://elclubdelagente.com/Perfil.html" },
    });
    if (errLink || !linkData?.properties?.action_link) {
      return responder({ error: errLink?.message || "No se pudo generar el acceso" }, 400);
    }

    console.log(`Admin ${sesion.user.id} entró al panel del aliado ${aliado_id}`);
    return responder({ link: linkData.properties.action_link });
  } catch (e) {
    console.error("generar-sesion-aliado:", e);
    return responder({ error: "Error interno. Intenta de nuevo." }, 500);
  }
});
