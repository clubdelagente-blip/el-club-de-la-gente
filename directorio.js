/* ============================================================
   EL CLUB DE LA GENTE — Módulo 5
   Directorio real (Supabase) · buscador · filtros por plan · calculadora
   ============================================================ */
import { supabase } from './supabase.js';
import { nombresMiembros } from './nombres.js';
import { tarjetaPromo, estadoPromo, promoVencida, tituloPromo, pctHtml, precioHtml, estadoHtml, mediosPromo, esVideo, pctDerivada, badgePromo } from './promo-tarjeta.js?v=1';

/* ---------- HELPERS ---------- */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const ic = (n) => `<i data-lucide="${n}"></i>`;
const ICON_WA = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="flex-shrink:0"><path d="M17.472 14.382c-.297-.149-1.758-.868-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.288.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12.004 2C6.486 2 2 6.486 2 12.004c0 2.123.666 4.09 1.804 5.714L2.5 22l4.418-1.265A9.955 9.955 0 0 0 12.004 22C17.522 22 22 17.514 22 12.004 22 6.486 17.522 2 12.004 2zm0 18.18a8.14 8.14 0 0 1-4.15-1.136l-.298-.177-3.11.89.903-3.03-.194-.31a8.15 8.15 0 0 1-1.25-4.413c0-4.5 3.66-8.157 8.1-8.157 4.44 0 8.09 3.656 8.09 8.157 0 4.5-3.65 8.176-8.09 8.176z"/></svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Las descripciones de los aliados vienen con **negrilla** en formato markdown
// (las genera la IA así) -- esto las escapa igual que esc() pero además
// convierte **texto** en <strong> y respeta los saltos de línea, para que
// se lea como texto formateado en vez de mostrar los asteriscos tal cual.
const descHtml = (s) => esc(s ?? "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");

// Plantilla "descuento_confirmado_beneficio", ya aprobada por Meta -- {{1}}=nombre
// del aliado, {{2}}=descripción del beneficio.
const CONTENT_SID_DESCUENTO_CONFIRMADO_BENEFICIO = "HX0cd6a44f46a89233ea800c9513a48029";

// Plantilla "descuento_confirmado_pct", ya aprobada por Meta -- {{1}}=nombre
// del aliado, {{2}}=ahorro, {{3}}=monto de la compra.
const CONTENT_SID_DESCUENTO_CONFIRMADO_PCT = "HX97ddfc6468b5751748cb2b1abef30147";
const nf = new Intl.NumberFormat("es-CO");
const fmtCOP = (n) => "$" + nf.format(Math.max(0, Math.round(n || 0)));
function norm(s) {
  return (s || "").toLowerCase()
    .replace(/[áàäâã]/g, "a").replace(/[éèëê]/g, "e").replace(/[íìïî]/g, "i")
    .replace(/[óòöôõ]/g, "o").replace(/[úùüû]/g, "u").replace(/ñ/g, "n");
}
// overflow:hidden en el body NO basta en iOS Safari para bloquear el scroll
// de fondo detrás de un modal/sheet -- el truco que sí funciona ahí es
// "congelar" el body con position:fixed, guardando y restaurando el scroll.
function bloquearScroll() {
  if (document.body.dataset.scrollY !== undefined) return; // ya estaba bloqueado
  const y = window.scrollY || window.pageYOffset || 0;
  document.body.dataset.scrollY = y;
  document.body.style.position = "fixed";
  document.body.style.top = `-${y}px`;
  document.body.style.left = "0";
  document.body.style.right = "0";
  document.body.style.width = "100%";
}
function desbloquearScroll() {
  if (document.body.dataset.scrollY === undefined) return; // no había bloqueo activo
  const y = parseInt(document.body.dataset.scrollY, 10);
  document.body.style.position = "";
  document.body.style.top = "";
  document.body.style.left = "";
  document.body.style.right = "";
  document.body.style.width = "";
  delete document.body.dataset.scrollY;
  window.scrollTo(0, y);
}

/* Ícono por palabra clave de categoría (aproximado, no requiere que el admin lo elija) */
const ICONOS_CAT = [
  [/odont/i, "smile"], [/veterinar/i, "paw-print"], [/turis/i, "mountain-snow"],
  [/mascota/i, "paw-print"], [/canasta|fruver|mercado|supermercado/i, "shopping-basket"],
  [/ropa|moda|accesorio/i, "shirt"], [/helad/i, "ice-cream"], [/comida|restaurante|cafeter/i, "sandwich"],
  [/barber|cuidado personal/i, "scissors"], [/bienestar|salud|spa/i, "heart-pulse"], [/belleza|estetic/i, "sparkles"],
  [/educaci|tutor/i, "graduation-cap"], [/deporte|gym/i, "dumbbell"], [/tecnolog/i, "laptop"],
  [/regalo/i, "gift"],
];
function iconoCategoria(categoria) {
  const c = categoria || "";
  for (const [rx, icon] of ICONOS_CAT) if (rx.test(c)) return icon;
  return "store";
}

/* Color por categoría -- le da variedad y energía visual al directorio sin
   que el admin tenga que elegir nada (se deriva del mismo texto de siempre). */
const COLORES_CAT = [
  [/odont/i, "#4FA8E0"], [/veterinar|mascota/i, "#F5B942"], [/turis/i, "#2FA76F"],
  [/canasta|fruver|mercado|supermercado/i, "#8BC53F"], [/ropa|moda|accesorio/i, "#9B6BD9"],
  [/helad/i, "#FF7AA8"], [/gastronom|comida|restaurante/i, "#DFA0B4"], [/cafeter/i, "#FF9F45"], [/barber|cuidado personal/i, "#1E88A8"],
  [/bienestar|salud|spa/i, "#FF6B5C"], [/belleza|estetic/i, "#E85D9E"],
  [/educaci|tutor/i, "#5B6EE1"], [/deporte|gym/i, "#F4511E"], [/tecnolog/i, "#00BCD4"],
  [/regalo/i, "#EAB749"],
];
function colorCategoria(categoria) {
  const c = categoria || "";
  for (const [rx, color] of COLORES_CAT) if (rx.test(c)) return color;
  return "#095544";
}
function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
function ccVars(categoria) {
  const cc = colorCategoria(categoria);
  return `--cc:${cc};--cc-soft:${hexToRgba(cc, .14)};--cc-glow:${hexToRgba(cc, .45)}`;
}

/* ---------- CONTEXTO DEL VISITANTE ---------- */
const _p = new URLSearchParams(location.search);
const MIEMBRO_ID  = _p.get("miembro");
const MIEMBRO_WA  = _p.get("wa") || "";
const PLAN_URL = _p.get("plan"); // viene de Verificar.html cuando un aliado escanea a un miembro

const LIMITE_DESCUENTOS = { gratis: 0, basica: 5, premium: Infinity, vitalicia: Infinity };
let PLAN_ACTUAL = "gratis";
let LIMITE_ALCANZADO = false; // es POR ALIADO: se recalcula al abrir cada ficha (openSheet)
let SIN_ACCESO_ALIADOS = false; // Gratis: 0 descuentos de aliado, mensaje distinto a "llegaste al límite"

// Quién tiene el navegador abierto ahora mismo (si hay sesión). Se usa para
// distinguir "el aliado escaneó el QR de este miembro" (nadie con sesión, o
// alguien más) de "el propio miembro abrió su link" (sesión = MIEMBRO_ID) --
// la calculadora de aplicar promoción solo es para el primer caso.
let VIEWER_USER_ID = null;

/* Resuelve el plan real del visitante:
   1) ?plan= en la URL (un aliado viendo lo que le corresponde a un miembro escaneado)
   2) sesión activa de Supabase (un miembro navegando desde su propio dashboard)
   3) sin sesión ni parámetro: visitante anónimo → solo ve el nivel Gratis */
// "planes_visibles" en Admin solo ofrece Gratis/Básico/Premium (no hay
// casilla de Vitalicia) -- así que ningún aliado podría marcarse visible
// para ese plan y a un miembro vitalicio nunca le aparecería nada. Vitalicia
// es el plan más alto que existe, así que hereda automáticamente todo lo que
// ve Premium, sin que el admin tenga que reconfigurar cada aliado.
function aliadoVisibleParaPlan(planesVisibles, plan) {
  const lista = planesVisibles && planesVisibles.length ? planesVisibles : ["basica", "premium"];
  if (plan === "vitalicia") return lista.includes("vitalicia") || lista.includes("premium");
  return lista.includes(plan);
}

async function resolverPlanVisitante() {
  const { data: { session } } = await supabase.auth.getSession();
  VIEWER_USER_ID = session?.user?.id || null;
  if (PLAN_URL) return PLAN_URL;
  if (session?.user?.id) {
    const { data } = await supabase.from("perfiles").select("plan").eq("id", session.user.id).maybeSingle();
    if (data?.plan && data.plan !== "sin_plan") return data.plan;
  }
  return "gratis";
}

// ¿Este miembro ya gastó sus descuentos del mes EN ESTE ALIADO? El conteo lo da
// la base de datos y exige el código del negocio, así que solo se sabe de una
// si el dispositivo ya lo tiene guardado (Verificar.html). Si no, se deja
// seguir: al confirmar, aplicar_descuento_directorio vuelve a revisar.
async function limiteAlcanzadoEn(aliadoId) {
  const limite = LIMITE_DESCUENTOS[PLAN_ACTUAL] ?? 1;
  if (!MIEMBRO_ID || limite === Infinity || limite === 0) return false;
  try {
    const auth = JSON.parse(localStorage.getItem("ecdlg_aliado_auth") || "null");
    if (auth?.id !== aliadoId || !auth.codigo) return false;
    const { data } = await supabase.rpc("estado_aliado_para_miembro", {
      p_miembro_id: MIEMBRO_ID, p_aliado_id: aliadoId, p_codigo: auth.codigo,
    });
    return !!data?.ok && (data.usos_aliado || 0) >= limite;
  } catch (_) { return false; }
}

// El límite mensual y el código del negocio se revalidan DENTRO de la función
// de Supabase (aplicar_descuento_directorio) -- antes se insertaba directo en
// "descuentos" confiando en un límite calculado en el navegador, que se podía
// saltar editando la URL (?usos=0). Ahora la base de datos vuelve a contar
// los usos reales de este mes antes de dejar insertar.
async function registrarDescuento({ aliado_id, categoria, descuento_pct, compra, ahorro, codigo, promocion_id }) {
  if (!MIEMBRO_ID) return { ok: false, error: null };
  const { data, error } = await supabase.rpc("aplicar_descuento_directorio", {
    p_miembro_id: MIEMBRO_ID, p_aliado_id: aliado_id, p_codigo: codigo,
    p_categoria: categoria, p_descuento_pct: descuento_pct,
    p_compra: compra || null, p_ahorro: ahorro || 0,
    p_promocion_id: promocion_id || null,
  });
  if (error || !data?.ok) {
    const motivo = error?.message || { codigo_invalido: "Código incorrecto", sin_acceso: "Este plan no incluye descuentos de aliados", limite_alcanzado: "Ya se usó el límite mensual en este aliado" }[data?.error] || "desconocido";
    console.error("registrarDescuento:", motivo);
    return { ok: false, error: { message: motivo } };
  }
  return { ok: true, error: null };
}

/* ---------- ESTADO ---------- */
let ALIADOS = [];
let GRUPOS = ["Todos"];
let filtroActivo = "Todos";
let query = "";
let ERROR_CARGA = false;

/* ---------- CARGA DE ALIADOS (filtrados por plan) ---------- */
async function cargarAliados() {
  // Nota: "codigo_aliado" NUNCA se pide acá a propósito — se valida server-side (RPC verificar_codigo_aliado)
  const { data, error } = await supabase.from("aliados_publico")
    .select("id, nombre, categoria, descuento, descripcion, whatsapp, whatsapp_atencion, direccion, maps_url, ofrece_domicilio, ofrece_agenda, instagram, imagen_url, fotos_carrusel, destacado, planes_visibles")
    .eq("activo", true).eq("contaclub_standalone", false).order("nombre");
  ERROR_CARGA = !!error;
  const todos = data || [];
  // Gratis ve el directorio completo como vitrina (marcado "bloqueado" el
  // que no le corresponde) para incentivar a subir de plan, en vez de
  // simplemente no mostrarle nada -- el resto de planes sigue viendo solo
  // lo que ya le corresponde, como siempre.
  ALIADOS = PLAN_ACTUAL === "gratis"
    ? todos.map(a => ({ ...a, _bloqueado: !aliadoVisibleParaPlan(a.planes_visibles, "gratis") }))
    : todos.filter(a => aliadoVisibleParaPlan(a.planes_visibles, PLAN_ACTUAL));

  const cats = new Set();
  ALIADOS.forEach(a => (a.categoria || "").split(",").map(s => s.trim()).filter(Boolean).forEach(c => cats.add(c)));
  GRUPOS = ["Todos", ...[...cats].sort()];
}

/* ---------- RENDER FILTROS ---------- */
// Mismo criterio visual que los íconos de categoría de la Tienda del Club:
// círculo de color + texto debajo.
function renderFiltros() {
  $("#dir-filtros").innerHTML = GRUPOS.map(g => `
    <button class="dir-chip${g === filtroActivo ? " is-on" : ""}" data-grupo="${esc(g)}" style="${g === "Todos" ? "" : ccVars(g)}">
      <span class="dir-chip__circle">${ic(g === "Todos" ? "layout-grid" : iconoCategoria(g))}</span>
      <span class="dir-chip__lbl">${esc(g)}</span>
    </button>`
  ).join("");
  if (window.lucide) lucide.createIcons();
}

/* ---------- RENDER GRID ---------- */
function aliadosFiltrados() {
  const q = norm(query.trim());
  return ALIADOS.filter(a => {
    const cats = (a.categoria || "").split(",").map(s => s.trim());
    const okGrupo = filtroActivo === "Todos" || cats.includes(filtroActivo);
    const okQ = !q || norm(a.nombre).includes(q) || norm(a.categoria).includes(q);
    return okGrupo && okQ;
  });
}
function renderGrid() {
  const list = aliadosFiltrados();
  const cont = $("#dir-grid");
  $("#dir-count").innerHTML = `<b>${list.length}</b> ${list.length === 1 ? "aliado" : "aliados"}${filtroActivo !== "Todos" ? " · " + esc(filtroActivo) : ""}`;

  if (!list.length) {
    if (ERROR_CARGA) {
      cont.innerHTML = `<div class="dir-empty">${ic("wifi-off")}<h3>No pudimos cargar el directorio</h3><p>Hubo un problema de conexión. Revisa tu internet e intenta de nuevo.</p><button class="btn btn--primario" id="dir-reintentar-btn" style="margin-top:14px">Reintentar</button></div>`;
      if (window.lucide) lucide.createIcons();
      $("#dir-reintentar-btn")?.addEventListener("click", async () => {
        await cargarAliados();
        renderFiltros();
        renderGrid();
      });
      return;
    }
    cont.innerHTML = `<div class="dir-empty">${ic("search-x")}<h3>Sin resultados</h3><p>No encontramos aliados para tu búsqueda. Prueba con otra categoría.</p></div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  const proximoCard = `
    <article class="dir-card--proximo" style="animation-delay:${Math.min(list.length * 45, 400)}ms">
      <span class="dir-card--proximo__badge">Muy pronto</span>
      <div class="dir-card--proximo__titulo">Vienen más aliados</div>
      <p class="dir-card--proximo__txt">Cada semana se suman nuevos negocios al Club para que ahorres más. Vuelve pronto a ver quién llegó.</p>
    </article>`;

  cont.innerHTML = list.map((a, i) => `
    <article class="dir-card" data-aliado="${a.id}" tabindex="0" style="${ccVars(a.categoria)};animation-delay:${Math.min(i * 45, 400)}ms">
      <div class="dir-card__logo">
        ${a.imagen_url
          ? `<img src="${esc(a.imagen_url)}" alt="">`
          : `<span class="dir-card__logo-ic">${ic(iconoCategoria(a.categoria))}</span>`}
      </div>
      <div class="dir-card__nombre">${esc(a.nombre)}</div>
      <div class="dir-card__cat">${esc(a.categoria || "Aliado del Club")}</div>
      <div class="dir-card__badge">${ic("flame")}<span>${esc(a.descuento || "Beneficio especial")}</span></div>
    </article>`).join("") + proximoCard;
  if (window.lucide) lucide.createIcons();
}

/* ============================================================
   SHEET (detalle del aliado + sus promociones reales)
   ============================================================ */
const overlay = $("#sheet-overlay");
const sheet = $("#sheet");
const sheetInner = $("#sheet-inner");
let aliadoActual = null;
let carruselInterval = null;

function wireCarrusel() {
  if (carruselInterval) { clearInterval(carruselInterval); carruselInterval = null; }
  const cont = sheetInner.querySelector(".aliado-carrusel");
  if (!cont) return;
  const slides = cont.children;
  if (slides.length < 2) return;
  const dots = [...sheetInner.querySelectorAll(".aliado-carrusel-dot")];
  let idx = 0;
  const irA = (i) => {
    idx = i;
    cont.scrollTo({ left: cont.clientWidth * idx, behavior: "smooth" });
    dots.forEach((d, di) => d.classList.toggle("is-on", di === idx));
  };
  carruselInterval = setInterval(() => irA((idx + 1) % slides.length), 2000);
  // Si el miembro desliza con el dedo, se respeta su control y se detiene el auto-avance
  cont.addEventListener("touchstart", () => {
    if (carruselInterval) { clearInterval(carruselInterval); carruselInterval = null; }
  }, { passive: true, once: true });
  dots.forEach((dot) => dot.addEventListener("click", () => {
    if (carruselInterval) { clearInterval(carruselInterval); carruselInterval = null; }
    irA(+dot.dataset.dot);
  }));
}

function wireResenas(a) {
  $("[data-revelar-domicilio]")?.addEventListener("click", () => {
    const extra = $("[data-domicilio-extra]");
    if (extra) extra.style.display = extra.style.display === "none" ? "flex" : "none";
  });
  $$("[data-ver-promo]", sheetInner).forEach(el => el.addEventListener("click", () => {
    const p = a.promociones.find(x => String(x.id) === el.dataset.verPromo);
    if (p) abrirPromo(p, a);
  }));
  // La descripción se recorta a 4 líneas; el botón solo sale si de verdad sobra texto.
  const desc = $("#aliado-desc"), leer = $("#aliado-leer");
  if (desc && leer) {
    leer.hidden = desc.scrollHeight <= desc.clientHeight + 4;
    leer.addEventListener("click", () => { desc.classList.remove("desc-corta"); leer.remove(); });
  }
  if (!VIEWER_USER_ID) return;
  let seleccion = a._miResena?.estrellas || 0;
  const botones = $$("#resena-stars [data-estrella]");
  if (!botones.length) return;
  const pintar = () => botones.forEach(b => {
    const icono = b.querySelector("svg, i");
    if (!icono) return;
    const lleno = +b.dataset.estrella <= seleccion;
    icono.style.color = lleno ? "#EAB749" : "#ccc";
    icono.style.fill = lleno ? "#EAB749" : "none";
  });
  botones.forEach(b => b.addEventListener("click", () => { seleccion = +b.dataset.estrella; pintar(); }));
  $("#resena-enviar")?.addEventListener("click", async () => {
    if (!seleccion) { toast("Elige de 1 a 5 estrellas", false); return; }
    const btn = $("#resena-enviar");
    btn.disabled = true;
    const comentario = $("#resena-comentario")?.value.trim() || null;
    const { error } = await supabase.from("aliados_resenas")
      .upsert({ aliado_id: a.id, miembro_id: VIEWER_USER_ID, estrellas: seleccion, comentario }, { onConflict: "aliado_id,miembro_id" });
    if (error) { toast("Error guardando tu reseña", false); btn.disabled = false; return; }
    toast("¡Gracias por tu reseña!");
    await openSheet(a.id);
    // El comentario ya quedó guardado y se ve arriba en la lista de reseñas
    // -- limpiar la caja después de publicar evita que se vea el mismo
    // texto dos veces seguidas (en la lista Y precargado abajo para editar).
    const ta = $("#resena-comentario");
    if (ta) ta.value = "";
  });
}

async function openSheet(aliadoId) {
  const a = ALIADOS.find(x => x.id === aliadoId);
  if (!a) return;
  aliadoActual = a;
  sheetInner.innerHTML = `<p style="text-align:center;padding:60px 0"><span class="brand-loader"><img src="icon-club.png" alt=""></span></p>`;
  overlay.classList.add("is-open");
  sheet.classList.add("is-open");
  bloquearScroll();
  $("#sheet-scroll").scrollTop = 0;
  if (window.lucide) lucide.createIcons();

  const { data } = await supabase.from("promociones").select("*").eq("aliado_id", a.id).eq("activa", true).order("created_at", { ascending: false });
  // Las vencidas no se muestran; las que se pueden usar ahora van primero.
  a.promociones = (data || []).filter(p => !promoVencida(p)).sort((x, y) => estadoPromo(y).hoy - estadoPromo(x).hoy);

  // El nombre de quien escribió la reseña se trae aparte (ese embed resolvía
  // contra "perfiles", protegida por RLS, y quien ve la reseña casi nunca es
  // quien la escribió).
  const { data: resenasRaw } = await supabase.from("aliados_resenas").select("estrellas, comentario, miembro_id").eq("aliado_id", a.id).order("created_at", { ascending: false });
  const resenas = resenasRaw || [];
  const idsAutoresResena = [...new Set(resenas.map(r => r.miembro_id).filter(Boolean))];
  if (idsAutoresResena.length) {
    const autores = await nombresMiembros(idsAutoresResena);
    const mapaAutores = new Map((autores || []).map(p => [p.id, p]));
    resenas.forEach(r => { r.perfiles = mapaAutores.get(r.miembro_id) || null; });
  }
  a._resenas = resenas;
  if (VIEWER_USER_ID) {
    const { data: miResena } = await supabase.from("aliados_resenas").select("estrellas, comentario").eq("aliado_id", a.id).eq("miembro_id", VIEWER_USER_ID).maybeSingle();
    a._miResena = miResena || null;
  } else {
    a._miResena = null;
  }

  const alcanzado = await limiteAlcanzadoEn(a.id);
  if (aliadoActual !== a) return; // abrieron otra ficha mientras cargaba
  LIMITE_ALCANZADO = alcanzado;

  sheetInner.innerHTML = sheetAliado(a);
  if (window.lucide) lucide.createIcons();
  wireCalc(a);
  wireCarrusel();
  wireResenas(a);
}
function closeSheet() {
  overlay.classList.remove("is-open");
  sheet.classList.remove("is-open");
  desbloquearScroll();
  if (carruselInterval) { clearInterval(carruselInterval); carruselInterval = null; }
}

/* ---------- Mejorar plan (vitrina para Gratis) ---------- */
let _planesCache = null;
async function abrirModalMejorarPlan(aliado) {
  const ov = document.createElement("div");
  ov.className = "mp-ov";
  ov.style.cssText = "position:fixed;inset:0;z-index:300;background:rgba(2,27,26,.6);display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto";
  ov.innerHTML = `
    <div style="background:#fff;border-radius:18px;padding:28px 24px;max-width:480px;width:100%;position:relative;margin:auto">
      <button type="button" id="mp-close" style="position:absolute;top:14px;right:14px;width:32px;height:32px;border-radius:50%;border:none;background:#f1f1ee;display:flex;align-items:center;justify-content:center;cursor:pointer">${ic("x")}</button>
      <div style="text-align:center;margin-bottom:20px">
        <span style="display:inline-flex;width:40px;height:40px;border-radius:50%;background:#fef3c7;color:#b45309;align-items:center;justify-content:center;margin-bottom:12px">${ic("lock")}</span>
        <h2 style="font-family:'Anton',sans-serif;font-size:22px;font-weight:700;margin-bottom:6px">Desbloquea ${esc(aliado.nombre)}</h2>
        <p style="font-size:13.5px;color:#666;line-height:1.5">El plan Gratis no incluye descuentos de aliados. Sube de plan para acceder a este y a todos los demás.</p>
      </div>
      <div id="mp-planes" style="display:flex;flex-direction:column;gap:12px">
        <p style="text-align:center;padding:20px 0;color:#999;font-size:13px">Cargando planes…</p>
      </div>
    </div>`;
  document.body.appendChild(ov);
  bloquearScroll();
  if (window.lucide) lucide.createIcons();
  const cerrar = () => { ov.remove(); desbloquearScroll(); };
  ov.querySelector("#mp-close").addEventListener("click", cerrar);
  ov.addEventListener("click", (e) => { if (e.target === ov) cerrar(); });

  if (!_planesCache) {
    const [{ data }, { data: duraciones }] = await Promise.all([
      supabase.from("planes").select("slug, tag, precio_texto, precio_sufijo, beneficios").in("slug", ["basica", "premium"]).order("orden"),
      supabase.from("planes_duraciones").select("plan_slug").in("plan_slug", ["basica", "premium"]),
    ]);
    const slugsConDuraciones = new Set((duraciones || []).map(d => d.plan_slug));
    _planesCache = (data || []).map(p => ({ ...p, tieneDuraciones: slugsConDuraciones.has(p.slug) }));
  }
  const cont = ov.querySelector("#mp-planes");
  if (!_planesCache.length) { cont.innerHTML = `<p style="text-align:center;padding:20px 0;color:#999;font-size:13px">No pudimos cargar los planes. Intenta de nuevo en un momento.</p>`; return; }
  cont.innerHTML = _planesCache.map(p => `
    <div style="border:1.5px solid #ebebeb;border-radius:14px;padding:18px">
      <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:10px">
        <span style="font-weight:700;font-size:15px">${esc(p.tag)}</span>
        <span style="font-weight:700;font-size:17px;color:var(--verde,#095544)">${p.tieneDuraciones ? "Desde " : ""}${esc(p.precio_texto)}<small style="font-weight:500;font-size:11px;color:#999"> ${esc(p.precio_sufijo || "")}</small></span>
      </div>
      <ul style="list-style:none;padding:0;margin:0 0 14px;display:flex;flex-direction:column;gap:6px">
        ${(p.beneficios || []).slice(0, 3).map(b => `<li style="font-size:12.5px;color:#555;display:flex;gap:8px"><span style="color:var(--verde,#095544)">•</span>${esc(b)}</li>`).join("")}
      </ul>
      <a class="btn btn--primario" style="width:100%;text-align:center;display:block" href="Planes.html?renovar=${p.slug}">Comprar ${esc(p.tag)}</a>
    </div>`).join("");
  if (window.lucide) lucide.createIcons();
}

function beneficioTexto(p) {
  if (p.tipo === "porcentaje") {
    const pct = pctDerivada(p);
    if (pct == null) return "Descuento porcentual — consulta el % con el establecimiento.";
    return (p.precio_normal && p.ahorro_fijo) ? `Ahorras ${pct}% (${fmtCOP(p.ahorro_fijo)} sobre ${fmtCOP(p.precio_normal)})` : `Ahorras ${pct}% en tu compra.`;
  }
  if (p.tipo === "2x1") return "Paga 1 y recibe 2.";
  if (p.tipo === "monto_fijo") return p.ahorro_fijo ? `Ahorras ${fmtCOP(p.ahorro_fijo)} fijo.` : "Descuento de monto fijo.";
  if (p.tipo === "precio_especial") return (p.precio_normal && p.precio_descuento) ? `Precio especial: ${fmtCOP(p.precio_descuento)} en vez de ${fmtCOP(p.precio_normal)}.` : "Precio especial para miembros.";
  if (p.tipo === "regalo") return p.titulo ? `Gratis para miembros: ${p.titulo}.` : "Gratis para miembros del Club.";
  return "Beneficio especial para miembros del Club.";
}
/* ---------- Detalle de una promoción ---------- */
function abrirPromo(p, al) {
  document.querySelector(".pd")?.remove();
  const medios = mediosPromo(p), est = estadoPromo(p);
  const bloqueado = al._bloqueado || SIN_ACCESO_ALIADOS;
  const faltaPremium = !bloqueado && p.solo_premium && !["premium", "vitalicia"].includes(PLAN_ACTUAL);
  // Un aliado viendo la ficha de un miembro escaneado no necesita estos botones.
  const esNegocio = MIEMBRO_ID && VIEWER_USER_ID !== MIEMBRO_ID;
  // whatsapp_atencion = número público; si no lo configuró, el de siempre.
  const wa = String(al.whatsapp_atencion || al.whatsapp || "").replace(/\D/g, "");
  const waLink = !bloqueado && wa
    ? `https://wa.me/57${wa}?text=${encodeURIComponent(`Hola, quiero aprovechar la promoción "${tituloPromo(p)}" de ${al.nombre || ""} que vi en El Club de la Gente`)}` : "";
  const usar = esNegocio ? ""
    : bloqueado ? `<button type="button" class="pd__btn" data-pd-mejorar>${ic("lock")}Mejorar mi plan para usarla</button>`
    : faltaPremium ? `<a class="pd__btn" href="Planes.html?renovar=premium">Pasar a Premium para usarla</a>`
    : est.hoy || est.cumple ? `${est.cumple ? "<p>Es para miembros Premium y Vitalicia, el día de su cumpleaños.</p>" : ""}<a class="pd__btn" href="Perfil.html?panel=clubcard">Usar mi descuento</a>`
    : `<p>Ahora no se puede usar. ${esc(est.txt)}.</p>`;
  const pie = usar + (waLink && !esNegocio ? `<a class="pd__btn pd__btn--claro" href="${esc(waLink)}" target="_blank" rel="noopener">${ICON_WA}${usar.includes("pd__btn") ? "WhatsApp" : "Preguntar por WhatsApp"}</a>` : "");

  const dlg = document.createElement("dialog");
  dlg.className = `pd${medios.length ? "" : " sin-foto"}`;
  dlg.setAttribute("aria-label", tituloPromo(p));
  dlg.innerHTML = `
    <button type="button" class="pd__x" aria-label="Cerrar">${ic("x")}</button>
    <div class="pd__scroll">
      ${medios.length ? `<div class="pd__fotos">${medios.map(u => esVideo(u)
        ? `<video src="${esc(u)}#t=0.1" controls muted playsinline preload="metadata"></video>`
        : `<img src="${esc(u)}" alt="">`).join("")}</div>` : ""}
      ${medios.length > 1 ? `<span class="pd__cuantas">Desliza para ver las ${medios.length} fotos</span>` : ""}
      <div class="pd__cuerpo">
        ${pctHtml(p)}
        <h2>${esc(tituloPromo(p))}</h2>
        ${precioHtml(p)}
        <div class="pr-estados">${estadoHtml(p)}</div>
        ${p.descripcion && p.descripcion !== p.titulo ? `<p>${descHtml(p.descripcion)}</p>` : ""}
        ${p.condiciones ? `<h3>Condiciones</h3><p>${descHtml(p.condiciones)}</p>` : ""}
        <p><a href="Terminos.html" target="_blank" rel="noopener">Términos y condiciones del Club</a></p>
      </div>
    </div>
    ${pie ? `<div class="pd__pie">${pie}</div>` : ""}`;
  document.body.appendChild(dlg);
  if (window.lucide) lucide.createIcons();
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest(".pd__x")) dlg.close();
    if (e.target.closest("[data-pd-mejorar]")) { dlg.close(); abrirModalMejorarPlan(al); }
  });
  dlg.showModal();
}

function estrellasIconos(valor, size) {
  const redondeado = Math.round(valor || 0);
  return `<span style="display:inline-flex;gap:1px">${[1, 2, 3, 4, 5].map(n => `<i data-lucide="star" style="width:${size}px;height:${size}px;${n <= redondeado ? 'color:#EAB749;fill:#EAB749' : 'color:#ccc;fill:none'}"></i>`).join('')}</span>`;
}
function starsHtml(avg, size) {
  size = size || 14;
  const llenas = Math.round(avg || 0);
  let html = '';
  for (let i = 1; i <= 5; i++) html += `<span style="color:${i <= llenas ? 'var(--cc)' : '#ddd'};font-size:${size}px;line-height:1">★</span>`;
  return html;
}
function sheetAliado(a) {
  const promos = a.promociones || [];
  const cc = colorCategoria(a.categoria);
  const resenas = a._resenas || [];
  const avgResena = resenas.length ? (resenas.reduce((s, r) => s + r.estrellas, 0) / resenas.length) : null;
  const seleccionResena = a._miResena?.estrellas || 0;
  const resenasAjenas = resenas.filter(r => r.miembro_id !== VIEWER_USER_ID);
  const listaResenas = resenasAjenas.length
    ? resenasAjenas.map(r => `
      <div style="padding:10px 0;border-bottom:1px solid #f5f5f5">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
          <span style="font-size:12.5px;font-weight:600;color:#333">${esc((r.perfiles?.nombre || 'Miembro').split(' ')[0])}</span>
          ${estrellasIconos(r.estrellas, 12)}
        </div>
        ${r.comentario ? `<p style="font-size:12.5px;color:#666;line-height:1.5;margin:0">${esc(r.comentario)}</p>` : ''}
      </div>`).join('')
    : (a._miResena
      ? ''
      : `<p style="font-size:12.5px;color:#999;padding:4px 0 12px">Sé el primero en dejar una reseña de este aliado.</p>`);
  const formResena = VIEWER_USER_ID ? `
      <div style="border-top:1px solid #f0f0f0;padding-top:12px;margin-top:4px">
        <div style="font-size:12.5px;font-weight:600;margin-bottom:8px;color:#444">${a._miResena ? "Tu reseña" : "Deja tu reseña"}</div>
        <div id="resena-stars" style="display:flex;gap:4px;margin-bottom:8px">
          ${[1, 2, 3, 4, 5].map(n => `<button type="button" data-estrella="${n}" style="background:none;border:none;cursor:pointer;padding:2px"><i data-lucide="star" style="width:22px;height:22px;${n <= seleccionResena ? 'color:#EAB749;fill:#EAB749' : 'color:#ccc;fill:none'}"></i></button>`).join('')}
        </div>
        <textarea id="resena-comentario" rows="2" placeholder="Cuéntanos qué te pareció (opcional)" style="width:100%;border:1px solid #ddd;border-radius:8px;padding:8px;font-size:16px;font-family:inherit;resize:vertical;box-sizing:border-box">${esc(a._miResena?.comentario || "")}</textarea>
        <button type="button" id="resena-enviar" class="btn btn--primario" style="font-size:12.5px;padding:8px 14px;margin-top:8px">${a._miResena ? "Actualizar reseña" : "Enviar reseña"}</button>
      </div>` : '';
  // whatsapp_atencion = número de atención al cliente (público); si el
  // aliado no lo configuró, se cae al número personal como siempre.
  const waAtencion = a.whatsapp_atencion || a.whatsapp;
  return `
    <div style="${ccVars(a.categoria)}">
    <div style="background:linear-gradient(135deg, var(--cc-soft), transparent 70%);border-radius:18px;padding:16px;margin:-6px -6px 14px">
      <div style="display:flex;align-items:center;gap:14px">
        <div style="width:60px;height:60px;border-radius:50%;flex:none;overflow:hidden;display:grid;place-items:center;background:#fff;box-shadow:0 0 0 4px #fff, 0 6px 18px -8px var(--cc-glow)">
          ${a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : `<span style="color:${cc}">${ic(iconoCategoria(a.categoria))}</span>`}
        </div>
        <div style="min-width:0;flex:1">
          <div class="sheet__cat" style="color:${cc}">${esc(a.categoria || "Aliado del Club")}</div>
          <h2 class="sheet__nombre" style="margin-top:2px">${esc(a.nombre)}</h2>
        </div>
      </div>
      <div class="ali-pie">
        <span class="ali-pie__cal">${resenas.length ? `${starsHtml(avgResena, 15)} ${avgResena.toFixed(1)} · ${resenas.length} reseña${resenas.length === 1 ? '' : 's'}` : "Aún sin reseñas"}</span>
        ${a.instagram ? `<a class="ali-red" href="${esc(a.instagram)}" target="_blank" rel="noopener" aria-label="Instagram"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg></a>` : ''}
        ${(waAtencion && a.ofrece_domicilio) ? `<button type="button" class="ali-red" data-revelar-domicilio aria-label="Pedir a domicilio">${ICON_WA}</button>` : ''}
      </div>
      ${(waAtencion && (a.ofrece_domicilio || a.ofrece_agenda)) ? `
      <div style="margin-top:14px;display:flex;flex-direction:column;gap:10px">
        ${a.ofrece_domicilio ? `
        <div data-domicilio-extra style="display:none;flex-direction:column;gap:10px">
          <p style="font-size:12px;color:#888;margin:0;line-height:1.4">¿Pides a domicilio? Comparte con el negocio la clave dinámica que aparece al voltear tu ClubCard, para que pueda validar tu descuento sin que estés presencialmente.</p>
          <a class="btn btn--primario btn--bloque" target="_blank" href="https://wa.me/57${String(waAtencion).replace(/\D/g, '')}?text=${encodeURIComponent('Hola, soy miembro de El Club de la Gente y quiero hacer un pedido en ' + (a.nombre || ''))}">${ICON_WA}Escribir</a>
        </div>` : ''}
      </div>` : ''}
    </div>
    <div class="sheet__sub" id="promos-disponibles">Promociones</div>
    ${promos.length
      ? `<div class="pr-lista">${promos.map(p => tarjetaPromo(p, cc)).join("")}</div>`
      : `<p class="sheet__desc">Este aliado no tiene promociones por ahora. Pregunta directamente en el negocio.</p>`}

    ${(() => {
      // Sin fotos reales del aliado, antes se mostraba su logo (el mismo
      // círculo chico de arriba) como si fuera una foto grande -- quedaba
      // repetido y sin aportar nada, así que ahora simplemente no se
      // muestra esta sección.
      const fotos = Array.isArray(a.fotos_carrusel) ? a.fotos_carrusel : [];
      if (!fotos.length) return '';
      return `
        <div class="aliado-carrusel-wrap">
          <div class="aliado-carrusel">${fotos.map(url => esVideo(url) ? `<video src="${esc(url)}" muted autoplay loop playsinline></video>` : `<img src="${esc(url)}" alt="${esc(a.nombre)}">`).join("")}</div>
          ${fotos.length > 1 ? `<div class="aliado-carrusel-dots">${fotos.map((_, i) => `<span class="aliado-carrusel-dot${i === 0 ? " is-on" : ""}" data-dot="${i}" style="--cc:${cc}"></span>`).join("")}</div>` : ""}
        </div>`;
    })()}

    <div class="sheet__sub">Sobre este aliado</div>
    <p class="sheet__desc desc-corta" id="aliado-desc">${a.descripcion ? descHtml(a.descripcion) : "Aliado de El Club de la Gente."}</p>
    <button type="button" class="leer-mas" id="aliado-leer">Leer más</button>

    ${(a.direccion || a.maps_url) ? `
    <div class="sheet__sub">Cómo llegar</div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:var(--cc-soft);border-radius:12px;padding:14px 16px;margin-bottom:4px">
      ${a.direccion ? `<span style="font-size:13.5px;color:var(--tinta);display:flex;align-items:center;gap:7px;font-weight:600">${ic("map-pin")}${esc(a.direccion)}</span>` : '<span></span>'}
      ${/^https?:\/\//i.test(a.maps_url || "") ? `<a href="${esc(a.maps_url)}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:5px;padding:8px 14px;background:${cc};color:#fff;border-radius:99px;font-size:12px;font-weight:700;text-decoration:none;white-space:nowrap">${ic("navigation")}Ver en mapa</a>` : ''}
    </div>` : ''}

    <div class="sheet__sub" style="margin-top:34px">Reseñas${resenas.length ? ` · ${avgResena.toFixed(1)} (${resenas.length})` : ''}</div>
    <div style="margin-bottom:10px">${listaResenas}</div>
    ${formResena}

    ${(promos.length && MIEMBRO_ID && VIEWER_USER_ID !== MIEMBRO_ID) ? `
    <div class="sheet__sub" style="margin-top:34px">Aplicar promoción</div>
    <button type="button" class="btn btn--secundario btn--bloque" id="calc-toggle">${ic('calculator')} Abrir calculadora de descuento</button>
    <div class="calc" id="calc-wrap" style="display:none">
      <span class="calc__lbl">Tu beneficio en vivo</span>
      <div class="calc__title">¿Cuánto ahorras hoy?</div>
      <div class="calc__grid">
        <div class="calc__field" id="calc-monto-wrap">
          <label>Valor de tu compra</label>
          <div class="calc__input-wrap">
            <span class="peso">$</span>
            <input type="text" inputmode="numeric" id="calc-monto" placeholder="0" autocomplete="off">
          </div>
        </div>
        <div class="calc__field">
          <label>Promoción a aplicar</label>
          <select id="calc-desc">
            ${promos.map((p, pi) => `<option value="${pi}">${badgePromo(p)} · ${esc(tituloPromo(p))}</option>`).join("")}
          </select>
        </div>
      </div>
      <p id="calc-fijo" style="display:none;font-size:13px;color:#555;background:#f5f4f0;border-radius:8px;padding:12px 14px;margin:4px 0 0"></p>
      <div class="calc__field" id="calc-pct-variable-wrap" style="display:none;margin-top:10px">
        <label id="calc-pct-variable-label">¿Qué % le vas a aplicar hoy?</label>
        <div class="calc__input-wrap">
          <input type="text" inputmode="numeric" id="calc-pct-variable" placeholder="0" autocomplete="off" style="padding-left:16px;padding-right:34px">
          <span class="sufijo">%</span>
        </div>
      </div>
      <div class="calc__field" id="calc-ahorro-manual-wrap" style="display:none;margin-top:10px">
        <label>¿Cuánto ahorraste hoy? (valor aproximado)</label>
        <div class="calc__input-wrap">
          <span class="peso">$</span>
          <input type="text" inputmode="numeric" id="calc-ahorro-manual" placeholder="0" autocomplete="off">
        </div>
      </div>
      <div class="calc__result" id="calc-result">
        <div class="calc__cel">
          <small>Pagas</small>
          <div class="calc__cel-num" id="calc-pagas">$0</div>
        </div>
        <div class="calc__cel calc__cel--ahorro">
          <small>Ahorraste</small>
          <div class="calc__cel-num" id="calc-ahorro">$0</div>
        </div>
      </div>
      ${SIN_ACCESO_ALIADOS
        ? `<div style="margin-top:16px;padding:16px;background:#fef3c7;border-radius:12px;text-align:center">
            <div style="font-weight:700;color:#b45309;font-size:14px;margin-bottom:4px">⚠ Exclusivo desde el plan Básico</div>
            <p style="font-size:12px;color:#92400e;line-height:1.4">El plan Gratis no incluye descuentos de aliados. Este miembro puede actualizar su membresía para desbloquearlos.</p>
           </div>`
        : LIMITE_ALCANZADO
        ? `<div style="margin-top:16px;padding:16px;background:#fef3c7;border-radius:12px;text-align:center">
            <div style="font-weight:700;color:#b45309;font-size:14px;margin-bottom:4px">⚠ Límite mensual alcanzado</div>
            <p style="font-size:12px;color:#92400e;line-height:1.4">Este miembro ya usó sus descuentos de este mes en este aliado. En los demás aliados sigue teniendo los suyos.</p>
           </div>`
        : `<button class="btn btn--primario btn--bloque" id="calc-aplicar" style="margin-top:16px">Aplicar descuento &rarr;</button>
           <div id="calc-codigo-wrap" style="display:none;margin-top:16px">
             <label style="font-size:12px;color:#666;display:block;margin-bottom:6px">Pídele al negocio su código de aliado para confirmar</label>
             <input type="text" id="calc-codigo" placeholder="Código" inputmode="numeric" autocomplete="off" style="width:100%;padding:12px 14px;border:1px solid #ddd;border-radius:10px;font-size:18px;letter-spacing:.1em;text-align:center">
             <button class="btn btn--primario btn--bloque" id="calc-confirmar" style="margin-top:10px">Confirmar y aplicar &rarr;</button>
             <p id="calc-codigo-error" style="display:none;color:#c0392b;font-size:12px;margin-top:8px;text-align:center">Código incorrecto. Pídeselo de nuevo al negocio.</p>
           </div>`
      }
      <div id="calc-exito" style="display:none;text-align:center;padding:24px 0 8px">
        <div style="font-size:48px;line-height:1">✓</div>
        <div style="font-family:'Anton',sans-serif;font-size:24px;font-weight:700;margin:10px 0 6px">¡Descuento aplicado!</div>
        <p style="font-size:13px;color:#666;line-height:1.5">Gracias por tu compra en el Club.<br>Tu ahorro ya quedó registrado.</p>
      </div>
      <p class="calc__nota" id="calc-nota"></p>
    </div>` : ""}
    </div>
  `;
}

/* ---------- CALCULADORA (se adapta al tipo de promoción elegida) ---------- */
function wireCalc(a) {
  const promos = a.promociones || [];
  if (!promos.length || !MIEMBRO_ID || VIEWER_USER_ID === MIEMBRO_ID) return;

  // Colapsada por defecto -- antes se veía siempre abierta de una vez, aunque
  // el aliado todavía no hubiera decidido aplicar nada.
  const toggleBtn = $("#calc-toggle");
  const calcWrap = $("#calc-wrap");
  toggleBtn?.addEventListener("click", () => {
    const abierta = calcWrap.style.display !== "none";
    calcWrap.style.display = abierta ? "none" : "block";
    toggleBtn.innerHTML = abierta ? `${ic('calculator')} Abrir calculadora de descuento` : `${ic('x')} Cerrar calculadora`;
    if (window.lucide) lucide.createIcons();
  });

  const montoWrap = $("#calc-monto-wrap");
  const resultWrap = $("#calc-result");
  const fijoEl = $("#calc-fijo");
  const inMonto = $("#calc-monto");
  const ahorroManualWrap = $("#calc-ahorro-manual-wrap");
  const inAhorroManual = $("#calc-ahorro-manual");
  const pctVariableWrap = $("#calc-pct-variable-wrap");
  const pctVariableLabel = $("#calc-pct-variable-label");
  const inPctVariable = $("#calc-pct-variable");
  const selDesc = $("#calc-desc");
  const elPagas = $("#calc-pagas");
  const elAhorro = $("#calc-ahorro");
  const notaEl = $("#calc-nota");
  let monto = 0;
  let ahorroManual = 0;
  // Para una promo "Hasta X%" (pct_hasta), el % de verdad varía según lo que
  // compre cada quien -- en vez de asumir siempre el tope X, el aliado
  // escribe acá el % real que le está aplicando a ESTA compra.
  let pctVariable = 0;

  function esPorcentajeUsable(p) { return p.tipo === "porcentaje" && pctDerivada(p) != null; }
  // 2x1 y Personalizado no tienen un ahorro fijo configurable en Admin (el
  // beneficio varía según lo que compre cada quien) -- se le pide al miembro
  // que escriba cuánto ahorró para que sí quede reflejado en su ahorro total.
  function necesitaAhorroManual(p) { return p.tipo === "2x1" || p.tipo === "personalizado"; }

  function esPctVariable(p) { return esPorcentajeUsable(p) && p.pct_hasta; }
  function pctAplicado(p) { return esPctVariable(p) ? pctVariable : pctDerivada(p); }

  function actualizarModo() {
    const p = promos[+selDesc.value];
    const usaPorcentaje = esPorcentajeUsable(p);
    const manual = necesitaAhorroManual(p);
    const variable = esPctVariable(p);
    montoWrap.style.display = usaPorcentaje ? "" : "none";
    resultWrap.style.display = usaPorcentaje ? "" : "none";
    fijoEl.style.display = usaPorcentaje ? "none" : "block";
    if (!usaPorcentaje) fijoEl.textContent = beneficioTexto(p);
    ahorroManualWrap.style.display = manual ? "" : "none";
    if (inAhorroManual) inAhorroManual.value = "";
    ahorroManual = 0;
    pctVariableWrap.style.display = variable ? "" : "none";
    if (variable) pctVariableLabel.textContent = `¿Qué % le vas a aplicar hoy? (hasta ${pctDerivada(p)}%)`;
    if (inPctVariable) inPctVariable.value = "";
    pctVariable = 0;
    notaEl.textContent = variable
      ? "Escribe el % real que le vas a aplicar a esta compra (el tope es el de la promoción) y toca el botón para aplicar y notificar al miembro."
      : usaPorcentaje
      ? "Ingresa el valor de la compra y toca el botón para aplicar el descuento y notificar al miembro."
      : manual
      ? "Escribe cuánto ahorraste con este beneficio y toca el botón para aplicarlo y notificar al miembro."
      : "Toca el botón para aplicar este beneficio y notificar al miembro.";
    recalc();
  }

  inPctVariable?.addEventListener("input", () => {
    const p = promos[+selDesc.value];
    const max = pctDerivada(p) || 100;
    let val = parseInt(inPctVariable.value.replace(/\D/g, ""), 10) || 0;
    if (val > max) val = max;
    pctVariable = val;
    inPctVariable.value = val ? String(val) : "";
    recalc();
  });

  function recalc() {
    const p = promos[+selDesc.value];
    if (!esPorcentajeUsable(p)) return;
    const pct = (pctAplicado(p) || 0) / 100;
    const ahorro = monto * pct;
    elAhorro.textContent = fmtCOP(ahorro);
    elPagas.textContent = fmtCOP(monto - ahorro);
  }
  function ahorroDe(p) {
    if (esPorcentajeUsable(p)) return Math.round(monto * ((pctAplicado(p) || 0) / 100));
    if (necesitaAhorroManual(p)) return ahorroManual;
    return p.ahorro_fijo || 0;
  }
  inMonto?.addEventListener("input", () => {
    const raw = inMonto.value.replace(/\D/g, "");
    monto = parseInt(raw, 10) || 0;
    inMonto.value = monto ? nf.format(monto) : "";
    recalc();
  });
  inAhorroManual?.addEventListener("input", () => {
    const raw = inAhorroManual.value.replace(/\D/g, "");
    ahorroManual = parseInt(raw, 10) || 0;
    inAhorroManual.value = ahorroManual ? nf.format(ahorroManual) : "";
  });
  selDesc.addEventListener("change", actualizarModo);

  const btnAplicar = $("#calc-aplicar");
  const exitoEl = $("#calc-exito");
  const codigoWrap = $("#calc-codigo-wrap");
  const inCodigo = $("#calc-codigo");
  const btnConfirmar = $("#calc-confirmar");
  const codigoError = $("#calc-codigo-error");

  // Para una promo "Hasta X%", el historial debe quedar con el % REAL que se
  // aplicó esta vez, no con el tope anunciado (badgePromo siempre usa el tope).
  function etiquetaAplicada(p) { return esPctVariable(p) ? `${pctVariable}%` : badgePromo(p); }

  async function finalizarAplicacion(p, usaPorcentaje, ahorro, codigo) {
    if (MIEMBRO_ID) {
      const { ok, error } = await registrarDescuento({
        aliado_id: a.id, categoria: a.categoria,
        descuento_pct: etiquetaAplicada(p), compra: usaPorcentaje ? monto : null, ahorro, codigo,
        promocion_id: p.id,
      });
      if (!ok) {
        toast("Error: " + (error?.message || "desconocido"), false);
        if (btnConfirmar) {
          btnConfirmar.disabled = false;
          btnConfirmar.textContent = "Confirmar y aplicar →";
        }
        return;
      }
    }

    if (MIEMBRO_WA) {
      const bodyPayload = usaPorcentaje
        ? { to: MIEMBRO_WA, contentSid: CONTENT_SID_DESCUENTO_CONFIRMADO_PCT, contentVariables: { "1": a.nombre, "2": fmtCOP(ahorro), "3": fmtCOP(monto) } }
        : { to: MIEMBRO_WA, contentSid: CONTENT_SID_DESCUENTO_CONFIRMADO_BENEFICIO, contentVariables: { "1": a.nombre, "2": p.descripcion } };
      fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      }).catch(() => {});
    }

    if (codigoWrap) codigoWrap.style.display = "none";
    if (notaEl) notaEl.style.display = "none";
    exitoEl.style.display = "block";
    if (window.lucide) lucide.createIcons();
  }

  btnAplicar?.addEventListener("click", () => {
    const p = promos[+selDesc.value];
    const usaPorcentaje = esPorcentajeUsable(p);
    if (usaPorcentaje && !monto) { toast("Ingresa el valor de la compra primero", false); inMonto.focus(); return; }
    if (esPctVariable(p) && !pctVariable) { toast("Ingresa el % que le vas a aplicar primero", false); inPctVariable?.focus(); return; }
    if (necesitaAhorroManual(p) && !ahorroManual) { toast("Escribe cuánto ahorraste primero", false); inAhorroManual?.focus(); return; }

    // Sin miembro identificado no hay nada real que proteger (es solo vista previa)
    if (!MIEMBRO_ID) {
      finalizarAplicacion(p, usaPorcentaje, ahorroDe(p));
      return;
    }

    // Con miembro identificado: el negocio debe confirmar con su código antes de registrar nada
    btnAplicar.style.display = "none";
    if (codigoWrap) codigoWrap.style.display = "block";
    if (codigoError) codigoError.style.display = "none";
    inCodigo?.focus();
  });

  btnConfirmar?.addEventListener("click", async () => {
    const codigo = (inCodigo?.value || "").trim();
    if (!codigo) { toast("Escribe el código del negocio", false); inCodigo?.focus(); return; }

    btnConfirmar.disabled = true;
    btnConfirmar.textContent = "Verificando...";
    if (codigoError) codigoError.style.display = "none";

    const { data: valido, error } = await supabase.rpc("verificar_codigo_aliado", {
      p_aliado_id: a.id, p_codigo: codigo,
    });

    if (error || !valido) {
      btnConfirmar.disabled = false;
      btnConfirmar.textContent = "Confirmar y aplicar →";
      if (codigoError) codigoError.style.display = "block";
      inCodigo?.focus();
      return;
    }

    const p = promos[+selDesc.value];
    const usaPorcentaje = esPorcentajeUsable(p);
    await finalizarAplicacion(p, usaPorcentaje, ahorroDe(p), codigo);
  });

  actualizarModo();
}

/* ---------- TOAST ---------- */
let toastT;
function toast(msg, check = true) {
  const t = $("#toast");
  t.innerHTML = (check ? `<span class="chk">${ic("check")}</span>` : "") + `<span>${msg}</span>`;
  if (window.lucide) lucide.createIcons();
  t.classList.add("is-show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("is-show"), 3400);
}

/* ---------- INIT ---------- */
// Sin este límite de tiempo, si la conexión se quedaba colgada el Directorio
// se quedaba en su estado de carga inicial para siempre -- ni mostraba el
// aviso de "no pudimos cargar" que ya existe más abajo.
function conTimeout(promesa, ms) {
  return Promise.race([
    promesa,
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}

document.addEventListener("DOMContentLoaded", async () => {
  try {
    PLAN_ACTUAL = await conTimeout(resolverPlanVisitante(), 12000);
    const limite = LIMITE_DESCUENTOS[PLAN_ACTUAL] ?? 1;
    SIN_ACCESO_ALIADOS = limite === 0;

    await conTimeout(cargarAliados(), 12000);
  } catch (_) {
    ERROR_CARGA = true;
  }
  renderFiltros();
  renderGrid();
  if (window.lucide) lucide.createIcons();

  // Si se llega con ?abrir=<id> (ej. desde "Aliados para ti" del Inicio del
  // miembro, o desde una notificación), se abre la ficha de ese aliado
  // directo, sin que tenga que buscarlo de nuevo en la grilla. Si además
  // trae ?promo=<id> (la notificación era sobre una promo puntual), baja
  // directo hasta esa tarjeta en vez de dejarlo en el tope de la ficha --
  // esa es la acción real que la notificación prometía, no solo la info
  // general del aliado.
  const abrirId = _p.get("abrir");
  const promoId = _p.get("promo");
  if (abrirId) {
    history.replaceState({}, "", location.pathname + location.search.replace(/[?&]abrir=[^&]*/, "").replace(/[?&]promo=[^&]*/, "").replace(/^&/, "?"));
    if (ALIADOS.some(a => a.id === abrirId)) {
      openSheet(abrirId).then(() => {
        if (!promoId) return;
        const tarjeta = document.getElementById(`promo-${promoId}`);
        if (!tarjeta) return;
        tarjeta.scrollIntoView({ behavior: "smooth", block: "center" });
        tarjeta.classList.add("pm-destacada");
        setTimeout(() => tarjeta.classList.remove("pm-destacada"), 2200);
      });
    }
  }

  // Buscador en vivo
  $("#dir-search").addEventListener("input", (e) => { query = e.target.value; renderGrid(); });

  // Filtros
  $("#dir-filtros").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-grupo]");
    if (!chip) return;
    filtroActivo = chip.dataset.grupo;
    renderFiltros();
    renderGrid();
  });

  // Menú (burger) -- mismo patrón de .nav__mobile de la portada
  const dirMenu = $("#dir-menu");
  const dirBurger = $("#dir-burger");
  function cerrarDirMenu() {
    if (!dirMenu.classList.contains("is-open")) return;
    dirMenu.classList.remove("is-open");
    dirBurger.innerHTML = ic("menu");
    if (window.lucide) lucide.createIcons();
    desbloquearScroll();
  }
  dirBurger?.addEventListener("click", () => {
    const abierto = dirMenu.classList.toggle("is-open");
    dirBurger.innerHTML = ic(abierto ? "x" : "menu");
    if (window.lucide) lucide.createIcons();
    if (abierto) bloquearScroll(); else desbloquearScroll();
  });
  $$("#dir-menu a").forEach(a => a.addEventListener("click", cerrarDirMenu));

  // Clicks globales (abrir sheet, cerrar)
  document.addEventListener("click", (e) => {
    const card = e.target.closest("[data-aliado-btn], [data-aliado]");
    if (card) { openSheet(card.dataset.aliadoBtn ?? card.dataset.aliado); return; }
    if (e.target.closest("#sheet-close") || e.target === overlay) closeSheet();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.querySelector(".pd[open]")) closeSheet();
    if (e.key === "Enter") {
      const card = e.target.closest(".dir-card[data-aliado]");
      if (card) openSheet(card.dataset.aliado);
    }
  });
});
