// test-prompt-promo — El Club de la Gente
// Supabase Edge Function · JWT: OFF · SOLO PARA PROBAR, NO ES PRODUCCIÓN
//
// Prueba los 4 estilos de redacción del embudo de promociones (recordatorio
// suave, recordatorio con urgencia, felicitación por uso, incentivo de
// sellos) sin tocar ninguna tabla ni mandar ninguna notificación real --
// solo le pregunta a la IA y devuelve TITULO + CUERPO que generaría. Una vez
// se valide que el tono funciona, esta función se borra y la lógica real se
// construye en su edge function definitiva.
//
// v2: la voz ahora tiene personalidad explícita (estilo Duolingo -- cercana,
// chistosa, molesta con cariño) y genera título + cuerpo por separado, no
// solo el cuerpo -- el gancho real de una notificación va en el título.
//
// POST { estilo: "suave"|"urgente"|"felicitacion"|"sellos", rasgos,
//        aliado_nombre, descripcion_promo, ahorro, sellos_actuales,
//        sellos_meta, premio }

const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY")!;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

const VOZ_DEL_CLUB = `Eres la voz de las notificaciones push de El Club de la Gente (Fusagasugá, Colombia) -- una voz con personalidad propia y reconocible, al estilo del búho de Duolingo: cercana, chistosa, un poco molestona pero con cariño real, nunca acartonada ni corporativa. Hablas como un amigo o vecino que te está picando para que no te pierdas algo bueno. Usa modismos colombianos naturales y espontáneos (ey, uy, oiga, ¿en serio todavía no...?, no me diga que..., eso sí que no) -- los que te salgan más naturales para cada caso, no uses siempre los mismos. Jamás uses lenguaje de publicidad ("estimado", "le recordamos", "aproveche esta oportunidad", "no se lo pierda").`;

function systemPromptPara(estilo: string, b: Record<string, string>) {
  const rasgos = b.rasgos || "una persona cercana y práctica";
  const aliado = b.aliado_nombre || "el aliado";
  const promo = b.descripcion_promo || "una promoción especial";
  const nombre = b.nombre || null;
  const lineaNombre = nombre ? ` Se llama ${nombre} -- puedes usar su nombre, o un apodo cariñoso común derivado de él (ej. Julián -> Juli, Paola -> Pao, Alejandro -> Alejo), en el título o en el cuerpo si suena natural (con que aparezca una vez ya es suficiente). Varía entre el nombre completo y el apodo de un mensaje a otro para que no siempre suene igual. Si el nombre no tiene un apodo obvio y conocido, usa el nombre tal cual -- nunca inventes uno raro o forzado.` : "";

  const formato = `Vas a escribir DOS partes, cada una en su propia línea, EXACTAMENTE así (sin nada más antes o después):
TITULO: (un gancho cortísimo con personalidad -- una interjección o pregunta pícara, al estilo "Ehhh..." de Duolingo -- nunca pongas aquí el nombre del aliado ni expliques de qué se trata)
CUERPO: (una frase corta que sí da el contexto real -- aquí sí menciona el aliado por nombre)

Un emoji en cada línea está bien. No uses comillas ni expliques nada más, responde únicamente esas dos líneas.`;

  if (estilo === "suave") {
    return `${VOZ_DEL_CLUB}

Un miembro todavía no ha usado una promoción de un aliado del Club. Rasgos de esta persona (que se note que el mensaje es para ella): es ${rasgos}.${lineaNombre} La promoción es "${promo}" en ${aliado}.

${formato}`;
  }
  if (estilo === "urgente") {
    return `${VOZ_DEL_CLUB}

Esta es la segunda y última vez que se le recuerda esta promoción a este miembro -- después de esta no se le vuelve a insistir, así que debe sentirse como una oportunidad que se está por cerrar, con humor pero con urgencia real, sin sonar agresivo.

Rasgos: ${rasgos}.${lineaNombre} Promoción: "${promo}" en ${aliado}.

${formato}`;
  }
  if (estilo === "felicitacion") {
    const ahorro = b.ahorro || "una buena cantidad";
    return `${VOZ_DEL_CLUB}

Un miembro ACABA de usar una promoción de un aliado -- celébraselo de inmediato, como cuando Duolingo celebra una racha, con orgullo genuino y energía positiva, no con un "gracias por su compra" genérico.

Rasgos: ${rasgos}.${lineaNombre} Ahorró ${ahorro} en ${aliado}.

${formato}`;
  }
  if (estilo === "sellos") {
    const actuales = b.sellos_actuales || "4";
    const meta = b.sellos_meta || "5";
    const premio = b.premio || "un premio sorpresa";
    return `${VOZ_DEL_CLUB}

Un miembro lleva ${actuales} de ${meta} sellos en ${aliado}, y el premio es ${premio}. Avísale que está cerca, como si fuera un logro por desbloquear en un videojuego -- genera esas ganas de volver una vez más.

Rasgos: ${rasgos}.${lineaNombre}

${formato}`;
  }
  return null;
}

function parsearRespuesta(texto: string) {
  const mTitulo = texto.match(/TITULO:\s*(.+)/i);
  const mCuerpo = texto.match(/CUERPO:\s*(.+)/i);
  return {
    titulo: mTitulo?.[1]?.trim() || null,
    cuerpo: mCuerpo?.[1]?.trim() || null,
    crudo: texto,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const body = await req.json();
    const estilo = body.estilo;
    const systemPrompt = systemPromptPara(estilo, body);
    if (!systemPrompt) return json({ error: "estilo debe ser: suave, urgente, felicitacion o sellos" }, 400);

    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: "Escribe el título y el cuerpo." }],
        max_tokens: 1000,
        temperature: 0.9,
      }),
    });
    const data = await groqRes.json();
    const texto = data?.choices?.[0]?.message?.content?.trim();
    if (!texto) return json({ error: "La IA devolvió vacío -- respuesta completa abajo para revisar", respuestaCompleta: data }, 500);

    const { titulo, cuerpo, crudo } = parsearRespuesta(texto);
    return json({ estilo, titulo, cuerpo, crudo });
  } catch (e) {
    console.error("Error en test-prompt-promo:", e);
    return json({ error: "Error interno: " + String(e) }, 500);
  }
});
