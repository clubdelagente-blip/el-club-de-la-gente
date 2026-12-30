/* ============================================================
   EL CLUB DE LA GENTE — Módulo 2 · Autenticación con Supabase
   ============================================================ */
import { supabase } from './supabase.js';
import { nombresMiembros } from './nombres.js';
import { comprimirImagen } from './imagen.js';

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];

// Plantillas de WhatsApp aprobadas por Meta -- fuera del Sandbox ya no se
// puede mandar texto libre a un número que no escribió primero.
const CONTENT_SID_AVISO_POSTULACION_ALIADO = "HXd5578c55b4ee0dccb632819a4b1d6edc";
const CONTENT_SID_AVISO_POSTULACION_PROFESIONAL = "HXb0b7bbf56754ab37b19affc01eb8139d";
const CONTENT_SID_BIENVENIDA_PLAN_GRATIS = "HX49497d7c3926d0d4c69fb8e6cf15301e";
const CONTENT_SID_BIENVENIDA_PAGO_ERROR = "HX62d9d2cc97f88fa857b4d219f27bb08b";
const CONTENT_SID_AVISO_NUEVA_SOLICITUD = "HXdaf8eaff5e1d758d19ae263ac29fa8cd";

// Deja siempre el número de celular en 10 dígitos, sin el indicativo "57"
// -- si esto no fuera consistente entre el registro y el login, el correo
// interno (dígitos + "@clubdelagente.app") no coincidiría y se crearía una
// cuenta nueva y vacía cada vez que alguien lo escriba distinto.
function normalizarWhatsapp(raw) {
  let d = (raw || "").replace(/\D/g, "");
  while (d.length > 10 && d.startsWith("57")) d = d.slice(2);
  return d;
}

// Número de WhatsApp donde llegan los avisos de postulaciones nuevas
// (aliados/profesionales) -- se lee de "configuracion" para que cambiarlo
// no implique buscar el número hardcodeado en varios archivos.
async function numeroAdmin() {
  const { data } = await supabase.from("configuracion").select("valor").eq("clave", "numero_admin_notificaciones").maybeSingle();
  return data?.valor || "3043394870";
}

function primerNombreDe(nombre) {
  return (nombre || "").split(" ")[0] || "Miembro";
}

// Avisa al propio miembro, por WhatsApp, que su comprobante no se pudo
// aprobar solo (quedó para revisión manual del equipo) -- antes esto solo
// se veía en pantalla, y si cerraba el navegador no se enteraba de nada
// hasta que el admin lo aprobara a mano días después.
function avisarRevisionManual(waDigits, primerNombre, planLabel) {
  if (!waDigits) return;
  fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to: waDigits,
      body: `¡Hola, *${primerNombre}*! 👀 Tu comprobante de pago de la membresía *${planLabel}* quedó en revisión manual de nuestro equipo.\n\nTe avisaremos por aquí apenas quede verificado. Mientras tanto, ya puedes entrar a tu cuenta aquí: https://elclubdelagente.com/Registro.html?modo=login\n\n_El Club de la Gente_`,
    }),
  }).catch(() => {});
}

// ---------- "Pagar primero, registrarse después" (visitantes nuevos) ----------
// El comprobante (File) se retiene en memoria -- recién se sube y se crea la
// solicitud cuando ya existe un miembro_id real, dentro del handler de
// #form-registro. Nada de esto toca Planes.html/checkout.js (flujo de
// miembros ya logueados, sin cambios).
let pendingPago = null;     // { plan, precio, planLabel, meses, file }
let pagoPrevioState = null; // fila de "planes" validada para ?comprar=1
let duracionesPrevioState = []; // filas de "planes_duraciones" del plan elegido (si tiene)

// BUG REAL (2026-12-01): "pendingPago" solo vivía en memoria -- si el
// celular recargaba la pestaña mientras la persona salía a buscar la foto
// del comprobante (pasa seguido: Safari/Chrome en Android a veces mata la
// pestaña en segundo plano por memoria), "pendingPago" quedaba en null sin
// avisar nada, y al terminar de registrarse se creaba una cuenta Gratis
// normal, SIN ninguna solicitud de membresía -- ni pendiente ni rechazada,
// simplemente nunca existió. Así es como alguien "pagó, mandó el
// comprobante" pero le quedó la cuenta en Gratis. Ahora se guarda también
// en sessionStorage (comprimido primero, nunca el original pesado) y se
// restaura solo al cargar la página si sigue ahí.
const PENDING_PAGO_KEY = "ecdlg_pendingPago";
function fileABase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
async function base64AFile(dataUrl, fileName) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], fileName, { type: blob.type });
}
async function persistirPendingPago() {
  if (!pendingPago) { try { sessionStorage.removeItem(PENDING_PAGO_KEY); } catch {} return; }
  try {
    const fileBase64 = await fileABase64(pendingPago.file);
    sessionStorage.setItem(PENDING_PAGO_KEY, JSON.stringify({
      plan: pendingPago.plan, precio: pendingPago.precio, planLabel: pendingPago.planLabel, meses: pendingPago.meses || 1,
      fileName: pendingPago.file.name, fileBase64,
    }));
  } catch (e) { console.error("No se pudo guardar el comprobante pendiente en sessionStorage:", e); }
}
async function restaurarPendingPago() {
  let guardado;
  try { guardado = JSON.parse(sessionStorage.getItem(PENDING_PAGO_KEY) || "null"); } catch { guardado = null; }
  if (!guardado) return false;
  try {
    const file = await base64AFile(guardado.fileBase64, guardado.fileName);
    pendingPago = { plan: guardado.plan, precio: guardado.precio, planLabel: guardado.planLabel, meses: guardado.meses || 1, file };
    return true;
  } catch (e) {
    console.error("No se pudo restaurar el comprobante pendiente:", e);
    try { sessionStorage.removeItem(PENDING_PAGO_KEY); } catch {}
    return false;
  }
}

// La promo de Black Friday (primer mes con descuento + precio fijo de
// renovación) ya terminó y no vuelve -- el precio normal de Básica/Premium
// (hoy $14.900/$19.900, con opciones de pago por 3/6/12 meses en la tabla
// "planes_duraciones") vive en la tabla "planes", así que este archivo no
// necesita ningún precio especial ni fecha límite -- cargarPlanPago() es
// un simple select.
async function cargarPlanPago(slug) {
  const { data } = await supabase.from("planes").select("*").eq("slug", slug).maybeSingle();
  return data || null;
}
async function cargarDuracionesPago(slug) {
  const { data } = await supabase.from("planes_duraciones").select("*").eq("plan_slug", slug).order("orden");
  return data || [];
}
function etiquetaMesesPago(m) { return m === 1 ? "1 mes" : `${m} meses`; }
// Mismo componente que checkout.js (ver duracionOpcionHtml) -- CSS
// duplicado en auth.css porque Registro.html no carga estilos.css.
function duracionOpcionHtmlPago(d) {
  return `
    <button type="button" class="duracion-opcion${d.recomendado ? " es-recomendada" : ""}" data-meses="${d.meses}" data-precio="${d.precio}">
      <span class="duracion-opcion__meses">${etiquetaMesesPago(d.meses)}${d.recomendado ? " <em>· Recomendado</em>" : ""}</span>
      <span class="duracion-opcion__precio">${d.precio_texto}</span>
      ${d.ahorra_texto ? `<span class="duracion-opcion__ahorra">${d.ahorra_texto}</span>` : ""}
    </button>`;
}
// Si el plan tiene opciones de 1/3/6/12 meses, se eligen ANTES de la pantalla
// de pago (mismo orden que checkout.js: elegir plan -> elegir duración ->
// pagar) -- si no tiene (no debería pasar hoy, solo basica/premium llegan
// aquí), se salta directo a mostrarPagoPrevio con el precio de "planes".
function mostrarDuracionPrevia(plan) {
  $("#dp-titulo").textContent = `¿Por cuánto tiempo quieres tu plan ${(plan.tag || plan.nombre || "").replace(/^plan /i, "")}?`;
  $("#dp-grid").innerHTML = duracionesPrevioState.map(duracionOpcionHtmlPago).join("");
  mostrarVista("view-duracion-previa");
  $(".stepper").style.visibility = "hidden";
}
async function cargarLlavePago() {
  const { data } = await supabase.from("configuracion").select("valor").eq("clave", "club_llave_pago").maybeSingle();
  return data?.valor || null;
}
// Vuelve el checklist de pago previo a su estado inicial (solo el paso 1
// abierto) -- hace falta llamarlo cada vez que se muestra la vista, por si
// la persona ya la había recorrido antes (ej. volvió atrás) y quedó algún
// paso marcado como cumplido o un comprobante viejo seleccionado.
function resetPagoPrevioPasos() {
  $$(".pp-step").forEach((el, i) => {
    el.classList.toggle("is-locked", i > 0);
    const num = el.querySelector(".pp-step__num");
    if (num) num.textContent = String(i + 1);
  });
  const comprobante = $("#pp-comprobante");
  if (comprobante) comprobante.value = "";
}
// Marca el paso "completado" como cumplido (✓) y abre el paso "siguiente"
// -- mientras un paso siga bloqueado, ni su botón ni su contenido se pueden
// usar (.is-locked trae pointer-events:none), así que no hay forma de
// saltarse uno.
function ppAvanzar(completado, siguiente) {
  const stepCompletado = $(`#pp-step-${completado}`);
  if (stepCompletado) {
    const num = stepCompletado.querySelector(".pp-step__num");
    if (num) num.textContent = "✓";
  }
  const stepSiguiente = $(`#pp-step-${siguiente}`);
  if (stepSiguiente) {
    stepSiguiente.classList.remove("is-locked");
    stepSiguiente.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}
function mostrarPagoPrevio(plan, meses = 1, precioOverride = null) {
  const precio = Number(precioOverride ?? plan.precio);
  pagoPrevioState = { ...plan, precio, meses };
  $("#pp-title").textContent = `Paga tu membresía ${plan.tag || plan.nombre}.`;
  $("#pp-sub").textContent = `Vas a pagar tu membresía ${plan.tag || plan.nombre}${meses > 1 ? ` por ${etiquetaMesesPago(meses)}` : ""}.`;
  $("#pp-monto").textContent = new Intl.NumberFormat("es-CO").format(precio) + " COP";
  $("#pp-llave").value = "Cargando…";
  resetPagoPrevioPasos();
  mostrarVista("view-pago-previo");
  $(".stepper").style.visibility = "hidden";
  cargarLlavePago().then(llave => { $("#pp-llave").value = llave || "No configurada — escríbenos por WhatsApp"; });
}
function irAExitoPagoPendiente({ nombre, plan, ok }) {
  const primerNombre = (nombre || "").split(" ")[0] || "Miembro";
  $("#exito-eyebrow").textContent = "Pago en verificación";
  $("#exito-nombre").textContent = `¡Gracias, ${primerNombre}!`;
  $("#exito-msg").innerHTML = ok
    ? `Recibimos tu comprobante de la membresía <b>${plan}</b>. Te informaremos por WhatsApp apenas lo verifiquemos, para que puedas acceder a todos tus beneficios.`
    : `Tuvimos un problema guardando tu comprobante de la membresía <b>${plan}</b> — escríbenos por WhatsApp para completarlo y activar tu cuenta.`;
  // La cuenta ya existe aunque el pago siga sin verificar (solo activa el
  // plan Gratis mientras tanto) -- antes se escondía este botón por completo
  // y la persona se quedaba sin ningún lugar a dónde ir hasta que le
  // llegara el WhatsApp de aprobación. Ahora sí puede entrar.
  const cta = $("#exito-cta");
  if (cta) {
    cta.setAttribute("href", "Perfil.html");
    cta.innerHTML = `Entrar a mi cuenta <span class="ar">&rarr;</span>`;
    cta.style.display = "";
  }
  $(".stepper").style.visibility = "hidden";
  const wa = $("#exito-social"); if (wa) wa.hidden = true;
  const verifEl = $("#verif-ia-status");
  if (verifEl) {
    if (ok) { verifEl.textContent = "🤖 Verificando tu comprobante automáticamente…"; verifEl.style.display = "block"; }
    else verifEl.style.display = "none";
  }
  mostrarVista("view-exito");
  if (window.lucide) lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- ARQUETIPOS (número de misión) ---------- */
const ARQUETIPOS = {
  1:  { nombre: "El Líder",            tono: "directo y motivador" },
  2:  { nombre: "El Diplomático",      tono: "empático y colaborativo" },
  3:  { nombre: "El Creativo",         tono: "alegre y expresivo" },
  4:  { nombre: "El Constructor",      tono: "estable y confiable" },
  5:  { nombre: "El Aventurero",       tono: "dinámico y libre" },
  6:  { nombre: "El Protector",        tono: "cálido y familiar" },
  7:  { nombre: "El Místico",          tono: "reflexivo y profundo" },
  8:  { nombre: "El Ejecutivo",        tono: "poderoso y ambicioso" },
  9:  { nombre: "El Humanista",        tono: "compasivo y universal" },
  11: { nombre: "El Iluminado",        tono: "inspirador y visionario" },
  22: { nombre: "El Maestro Constructor", tono: "transformador" },
  33: { nombre: "El Maestro Sanador",  tono: "amoroso y sanador" },
};

function calcularMision(fechaISO) {
  if (!fechaISO) return null;
  const digitos = fechaISO.replace(/\D/g, "");
  const sumar = (s) => [...s].reduce((a, d) => a + (+d), 0);
  let n = sumar(digitos);
  while (n > 9 && n !== 11 && n !== 22 && n !== 33) n = sumar(String(n));
  return n;
}

/* ---------- REGISTRO PROFESIONAL: documentos de verificación ---------- */
// Grid de cuadraditos con "+" — el <input type=file multiple> nativo no
// funcionaba de forma confiable (mismo problema que ya resolvimos para las
// fotos de la Tienda del Club), así que se suben de a uno.
let profDocs = [];
function renderProfDocsGrid() {
  const cont = $("#prof-docs-grid");
  if (!cont) return;
  cont.innerHTML = profDocs.map((f, i) => {
    const esImg = f.type.startsWith("image/");
    return `<div style="position:relative;width:64px;height:64px">
      ${esImg
        ? `<img src="${URL.createObjectURL(f)}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;border:1px solid rgba(26,26,24,.15)">`
        : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#f5f4f0;border-radius:8px;border:1px solid rgba(26,26,24,.15);font-size:10px;text-align:center;padding:4px;overflow:hidden;word-break:break-word">${f.name}</div>`}
      <button type="button" data-rm-doc="${i}" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;background:#c0392b;color:#fff;border:none;font-size:12px;line-height:1;cursor:pointer">&times;</button>
    </div>`;
  }).join("") + (profDocs.length < 5 ? `<button type="button" id="prof-docs-add" style="width:64px;height:64px;border:2px dashed #ccc;border-radius:8px;background:none;cursor:pointer;font-size:24px;color:#999;line-height:1">+</button>` : "");
  $("#prof-docs-add")?.addEventListener("click", () => $("#prof-docs-input")?.click());
  cont.querySelectorAll("[data-rm-doc]").forEach(b => b.addEventListener("click", () => { profDocs.splice(+b.dataset.rmDoc, 1); renderProfDocsGrid(); }));
}

/* ---------- REGISTRO ALIADO: categorías y subcategorías ---------- */
// Arranca con esta lista por defecto y se reemplaza por las opciones reales de
// la pregunta "categorías de interés" del Formulario de bienvenida en cuanto
// carga la página -- así quien se postula ve las mismas categorías y
// subcategorías que ya usa el Admin para dar de alta un aliado nuevo.
let CATS_ALIADO = ['Restaurante / Cafetería', 'Salud y bienestar', 'Belleza y estética', 'Barbería', 'Odontología', 'Veterinaria', 'Ropa y accesorios', 'Supermercado / Tienda', 'Educación', 'Deporte y gym', 'Tecnología'];
let SUBCATS_ALIADO = {};
let _catsAliadoCargadas = false;
async function cargarCategoriasAliado() {
  if (_catsAliadoCargadas) return;
  _catsAliadoCargadas = true;
  try {
    const { data: master } = await supabase.from('preguntas_segmentacion').select('id,opciones').eq('guardar_como_categorias', true).limit(1);
    if (master?.[0]) {
      if (master[0].opciones?.length) CATS_ALIADO = master[0].opciones;
      const { data: hijos } = await supabase.from('preguntas_segmentacion').select('mostrar_si_respuesta,opciones').eq('pregunta_padre_id', master[0].id);
      SUBCATS_ALIADO = {};
      (hijos || []).forEach(h => { if (h.mostrar_si_respuesta && h.opciones?.length) SUBCATS_ALIADO[h.mostrar_si_respuesta] = h.opciones; });
    }
  } catch (_) { /* si falla, se queda con la lista por defecto */ }
  renderCatGrid();
}
function renderCatGrid() {
  const cont = $("#cat-grid");
  if (!cont) return;
  const antes = $$(".cat-opt.is-on:not(#cat-otra-btn)").map(b => b.dataset.cat);
  const otraAntes = $("#cat-otra-btn")?.classList.contains("is-on");
  cont.innerHTML = CATS_ALIADO.map(c => `<button type="button" class="cat-opt${antes.includes(c) ? ' is-on' : ''}" data-cat="${c}">${c}</button>`).join('')
    + `<button type="button" class="cat-opt${otraAntes ? ' is-on' : ''}" data-cat="Otra" id="cat-otra-btn">Otra</button>`;
  $$(".cat-opt").forEach(btn => {
    btn.addEventListener("click", () => {
      btn.classList.toggle("is-on");
      const otraInput = $("#al-cat-otra");
      const alguienEsOtra = $("#cat-otra-btn")?.classList.contains("is-on");
      if (otraInput) otraInput.style.display = alguienEsOtra ? "block" : "none";
      actualizarAlCatHidden();
      renderSubcatsAliado();
    });
  });
  actualizarAlCatHidden();
  renderSubcatsAliado();
}
function actualizarAlCatHidden() {
  const seleccionadas = $$(".cat-opt.is-on:not(#cat-otra-btn)").map(b => b.dataset.cat);
  const otraInput = $("#al-cat-otra");
  const alguienEsOtra = $("#cat-otra-btn")?.classList.contains("is-on");
  if (alguienEsOtra && otraInput?.value.trim()) seleccionadas.push(otraInput.value.trim());
  const hidden = $("#al-cat");
  if (hidden) hidden.value = seleccionadas.join(", ");
}
// Muestra, por cada categoría marcada, sus subcategorías (si la pregunta de
// esa categoría en el Formulario de bienvenida tiene una hija con opciones) --
// mismo patrón que renderFaSubcats() en Admin.
function renderSubcatsAliado() {
  const catsSel = $$(".cat-opt.is-on:not(#cat-otra-btn)").map(b => b.dataset.cat);
  const wrap = $("#al-subcats-wrap");
  if (!wrap) return;
  const actuales = ($("#al-subcat")?.value || "").split(",").map(s => s.trim()).filter(Boolean);
  const grupos = catsSel.filter(c => SUBCATS_ALIADO[c]?.length);
  if (!grupos.length) { wrap.style.display = "none"; wrap.innerHTML = ""; const h = $("#al-subcat"); if (h) h.value = ""; return; }
  wrap.style.display = "";
  wrap.innerHTML = grupos.map(cat => `
    <div style="margin-bottom:10px">
      <div style="font-size:12px;font-weight:600;margin-bottom:6px">${cat}</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${SUBCATS_ALIADO[cat].map(s => `<button type="button" class="cat-opt${actuales.includes(s) ? ' is-on' : ''}" data-subcat="${s}" style="font-size:13px;padding:8px 14px">${s}</button>`).join('')}</div>
    </div>`).join('');
  wrap.querySelectorAll("[data-subcat]").forEach(chip => chip.addEventListener("click", () => { chip.classList.toggle("is-on"); actualizarSubcatHidden(); }));
  actualizarSubcatHidden();
}
function actualizarSubcatHidden() {
  const sel = $$("#al-subcats-wrap [data-subcat].is-on").map(b => b.dataset.subcat);
  const h = $("#al-subcat");
  if (h) h.value = sel.join(", ");
}

/* ---------- REGISTRO ALIADO: logotipo del negocio ---------- */
let alLogo = null;
function renderAlLogoGrid() {
  const cont = $("#al-logo-grid");
  if (!cont) return;
  cont.innerHTML = alLogo
    ? `<div style="position:relative;width:64px;height:64px">
        <img src="${URL.createObjectURL(alLogo)}" style="width:100%;height:100%;object-fit:cover;border-radius:8px;border:1px solid rgba(26,26,24,.15)">
        <button type="button" id="al-logo-rm" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;border-radius:50%;background:#c0392b;color:#fff;border:none;font-size:12px;line-height:1;cursor:pointer">&times;</button>
      </div>`
    : `<button type="button" id="al-logo-add" style="width:64px;height:64px;border:2px dashed #ccc;border-radius:8px;background:none;cursor:pointer;font-size:24px;color:#999;line-height:1">+</button>`;
  $("#al-logo-add")?.addEventListener("click", () => $("#al-logo-input")?.click());
  $("#al-logo-rm")?.addEventListener("click", () => { alLogo = null; renderAlLogoGrid(); });
}

/* ---------- NAVEGACIÓN DE VISTAS ---------- */
function mostrarVista(id) {
  $$(".auth-view").forEach(v => v.classList.toggle("is-active", v.id === id));
}
function setTab(tab) {
  $$(".auth-tab").forEach(t => t.classList.toggle("is-active", t.dataset.tab === tab));
  mostrarVista(tab === "login" ? "view-login" : "view-registro");
  if (tab !== "login") resetRoles();
  $(".stepper").style.visibility = "visible";
}

/* ---------- REGISTRO: selección de rol ---------- */
function resetRoles() {
  const roles = $("#reg-roles"), wrap = $("#reg-form-wrap");
  if (roles) roles.hidden = false;
  if (wrap) wrap.hidden = true;
  const aviso = $("#reg-pago-aviso");
  if (aviso) aviso.hidden = true;
}
function elegirRol(rol) {
  localStorage.setItem("ecdlg_rol", rol);
  $("#reg-roles").hidden = true;
  $("#reg-form-wrap").hidden = false;

  const eyebrow = { miembro: "Crea tu cuenta · Miembro", aliado: "Crea tu cuenta · Aliado", profesional: "Crea tu cuenta · Profesional" };
  const title   = { miembro: "Únete al club.", aliado: "Suma tu negocio.", profesional: "Conecta con tus clientes." };
  $("#reg-eyebrow").textContent = eyebrow[rol] || eyebrow.miembro;
  $("#reg-title").textContent   = title[rol]   || title.miembro;

  $("#form-registro").hidden    = rol !== "miembro";
  $("#reg-paso-otp").hidden     = true;
  $("#form-aliado").hidden      = rol !== "aliado";
  $("#form-profesional").hidden = rol !== "profesional";
  if (rol === "profesional") { profDocs = []; renderProfDocsGrid(); }
  if (rol === "aliado") { alLogo = null; renderAlLogoGrid(); renderCatGrid(); cargarCategoriasAliado(); }

  if (window.lucide) lucide.createIcons();
}

/* ---------- HELPERS DE UI ---------- */
function setLoading(btn, loading, texto) {
  btn.disabled = loading;
  btn.textContent = loading ? "Un momento..." : texto;
}
function mostrarError(msg) {
  let el = $("#auth-error");
  if (!el) {
    el = document.createElement("p");
    el.id = "auth-error";
    el.style.cssText = "color:#c0392b;font-size:13px;margin-top:8px;text-align:center;";
    $("#reg-form-wrap")?.appendChild(el);
  }
  el.textContent = msg;
  setTimeout(() => { if (el) el.textContent = ""; }, 5000);
}

/* ---------- INIT ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  if (window.lucide) lucide.createIcons();

  supabase.auth.onAuthStateChange(async (event, session) => {
    // Recuperación de contraseña — llega desde el link del email
    if (event === "PASSWORD_RECOVERY") {
      mostrarVista("view-recovery");
      $(".stepper").style.visibility = "hidden";
      return;
    }

  });

  const params = new URLSearchParams(location.search);
  const planElegido = params.get("plan");
  if (planElegido) localStorage.setItem("ecdlg_plan", planElegido);
  const refId = params.get("ref");
  if (refId) localStorage.setItem("ecdlg_ref", refId);

  // "Pagar primero" -- solo si comprar=1 Y el plan es uno pagado real
  // (basica/premium) con precio configurado. Un "?plan=" suelto, sin
  // comprar=1, sigue cayendo en el flujo de siempre (solo guarda
  // ecdlg_plan para que Planes.html lo use después de registrarse).
  let filaPlanPago = null;
  if (params.get("comprar") === "1" && planElegido) {
    const fila = await cargarPlanPago(planElegido);
    if (fila && ["basica", "premium"].includes(fila.slug) && Number(fila.precio) > 0) {
      filaPlanPago = fila;
      duracionesPrevioState = await cargarDuracionesPago(fila.slug);
    }
  }

  // Ocultar tabs según el modo de entrada
  const modo = params.get("modo");
  const tabInicial = (params.get("tab") === "login" || modo === "login") ? "login" : "registro";

  if (filaPlanPago) {
    // Igual que checkout.js: si el plan tiene opciones de 1/3/6/12 meses, se
    // eligen antes de pasar a la pantalla de pago.
    if (duracionesPrevioState.length) mostrarDuracionPrevia(filaPlanPago);
    else mostrarPagoPrevio(filaPlanPago);
  } else {
    setTab(tabInicial);
    if (modo === "registro" || modo === "login") {
      const tabs = $("#auth-tabs");
      if (tabs) tabs.style.display = "none";
    }
    if (modo === "login") {
      // Ocultar "¿No tienes cuenta? Regístrate gratis"
      const switchLink = $("#view-login .auth-switch");
      if (switchLink) switchLink.style.display = "none";
    }
  }

  // Si la pestaña se recargó con un comprobante ya adjunto (ver nota del
  // bug real de 2026-12-01 junto a "pendingPago"), se restaura acá -- pisa
  // lo que haya decidido el bloque de arriba, porque la persona ya estaba a
  // mitad del registro con su pago listo, no en el paso 1.
  if (await restaurarPendingPago()) {
    setTab("registro");
    elegirRol("miembro");
    const aviso = $("#reg-pago-aviso");
    if (aviso) {
      aviso.hidden = false;
      aviso.textContent = `Tu comprobante de ${pendingPago.planLabel} quedó listo — solo falta crear tu cuenta.`;
    }
  }

  // Tabs
  $$(".auth-tab").forEach(t => t.addEventListener("click", () => setTab(t.dataset.tab)));
  $$("[data-goto]").forEach(b => b.addEventListener("click", () => setTab(b.dataset.goto)));

  // Selección de rol
  $$("[data-role]").forEach(b => b.addEventListener("click", () => elegirRol(b.dataset.role)));
  $("#reg-back")?.addEventListener("click", resetRoles);

  // Pantalla de pago previo -- checklist de 4 pasos obligatorios (ver
  // ppAvanzar): copiar llave -> pagar por Bre-B -> subir comprobante -> crear
  // cuenta. Copiar la llave y adjuntar el comprobante avanzan solos (ese
  // clic / esa selección de archivo YA es la acción del paso); pagar y
  // crear cuenta necesitan un botón porque no hay forma de confirmarlos
  // automáticamente.
  $("#pp-copiar")?.addEventListener("click", () => {
    const btn = $("#pp-copiar");
    const input = $("#pp-llave");
    const marcarCopiada = () => {
      const orig = btn.textContent;
      btn.textContent = "Copiada";
      setTimeout(() => { btn.textContent = orig; }, 2000);
      ppAvanzar(1, 2);
    };
    // Respaldo para navegadores donde navigator.clipboard falla o no existe
    // (pasa en algunos navegadores de celular/webviews) -- sin esto, el
    // clic no hacía nada visible y la persona quedaba atascada sin poder
    // avanzar al paso 2. Deja la llave seleccionada en el campo para
    // copiarla a mano como último recurso, pero igual deja avanzar -- no
    // tiene sentido bloquear el resto del pago solo porque el copiado
    // automático falló.
    const copiarConRespaldo = () => {
      input?.select();
      input?.setSelectionRange?.(0, 99999);
      try { document.execCommand("copy"); } catch {}
      marcarCopiada();
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(input?.value || "").then(marcarCopiada).catch(copiarConRespaldo);
    } else {
      copiarConRespaldo();
    }
  });
  $("#pp-ya-pague")?.addEventListener("click", () => ppAvanzar(2, 3));
  $("#pp-comprobante")?.addEventListener("change", () => {
    if ($("#pp-comprobante")?.files?.[0]) ppAvanzar(3, 4);
  });
  $("#pp-continuar")?.addEventListener("click", async () => {
    const file = $("#pp-comprobante")?.files?.[0];
    if (!file) { alert("Sube el comprobante de pago"); return; }
    // Comprimir YA (no solo al subirlo) -- lo que queda en memoria/sessionStorage
    // durante el resto del registro es liviano, nunca la foto original pesada.
    const fileComprimido = await comprimirImagen(file).catch(() => file);
    pendingPago = {
      plan: pagoPrevioState.slug,
      precio: Number(pagoPrevioState.precio),
      planLabel: pagoPrevioState.tag || pagoPrevioState.nombre || pagoPrevioState.slug,
      meses: pagoPrevioState.meses || 1,
      file: fileComprimido,
    };
    persistirPendingPago(); // sobrevive a una recarga de la pestaña (ver nota arriba)
    setTab("registro");
    elegirRol("miembro"); // pagar ya implica "miembro" -- se salta el selector de rol
    const aviso = $("#reg-pago-aviso");
    if (aviso) {
      aviso.hidden = false;
      aviso.textContent = `Tu comprobante de ${pendingPago.planLabel} quedó listo — solo falta crear tu cuenta.`;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  $("#pp-omitir")?.addEventListener("click", () => {
    pendingPago = null;
    persistirPendingPago();
    setTab("registro");
    elegirRol("miembro");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  $("#dp-grid")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".duracion-opcion");
    if (!btn || !filaPlanPago) return;
    mostrarPagoPrevio(filaPlanPago, Number(btn.dataset.meses), Number(btn.dataset.precio));
  });
  $("#dp-omitir")?.addEventListener("click", () => {
    setTab("registro");
    elegirRol("miembro");
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Documentos de verificación del profesional
  $("#prof-docs-input")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || profDocs.length >= 5) return;
    profDocs.push(file);
    renderProfDocsGrid();
  });

  // Logotipo del negocio (aliado)
  $("#al-logo-input")?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    alLogo = file;
    renderAlLogoGrid();
  });

  // Link directo desde el footer ("¿Quieres ser aliado?" / "¿Quieres ser profesional?")
  // o desde "Únete gratis aquí" en la pantalla de éxito de aliado/profesional.
  const rolParam = params.get("rol");
  if (!filaPlanPago && tabInicial === "registro" && ["aliado", "profesional", "miembro"].includes(rolParam)) {
    elegirRol(rolParam);
  }

  // Categorías aliado — se renderizan dinámicamente, ver renderCatGrid()
  $("#al-cat-otra")?.addEventListener("input", actualizarAlCatHidden);

  // Área profesional — mostrar campo libre si elige "Otra"
  $("#prof-area")?.addEventListener("change", (e) => {
    const otraInput = $("#prof-area-otra");
    if (otraInput) otraInput.style.display = e.target.value === "Otra" ? "block" : "none";
  });

  // ---------- LOGIN (2 pasos: teléfono → OTP) ----------
  let _loginPhone = "";

  // Recuerda el número del último login exitoso -- en iPhone (app agregada a
  // pantalla de inicio), iOS a veces borra la sesión guardada sin avisar
  // (limpieza de almacenamiento del sistema, fuera de nuestro control), y la
  // persona tiene que volver a entrar desde cero. No evita que toque
  // reingresar, pero al menos no tiene que volver a escribir su número --
  // esto NO es información sensible (es el mismo número con el que ya inició
  // sesión en este celular), solo ahorra el paso de taparlo.
  const loginUserInput = $("#login-user");
  if (loginUserInput && !loginUserInput.value) {
    const telRecordado = localStorage.getItem("ecdlg_ultimo_login_tel");
    if (telRecordado) loginUserInput.value = telRecordado;
  }

  function mostrarErrorLogin(msg) {
    const el = $("#login-error");
    if (!el) return;
    el.textContent = msg;
    setTimeout(() => { if (el) el.textContent = ""; }, 6000);
  }

  // Paso 1: número WhatsApp -- solo deja escribir dígitos (inputmode="numeric"
  // solo cambia el teclado en celular, no bloquea pegar texto ni teclado físico)
  $("#login-user")?.addEventListener("input", (e) => {
    const limpio = e.target.value.replace(/\D/g, "");
    if (limpio !== e.target.value) e.target.value = limpio;
  });

  $("#form-login")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const raw = $("#login-user").value.trim();
    const digits = normalizarWhatsapp(raw);
    if (!/^3\d{9}$/.test(digits)) { mostrarErrorLogin("Ingresa un número de WhatsApp colombiano válido (10 dígitos, empieza en 3)."); return; }
    _loginPhone = digits;

    setLoading(btn, true, "Continuar");
    let sendData;
    try {
      const res = await fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/auth-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", phone: digits }),
      });
      sendData = await res.json();
    } catch (_) {
      setLoading(btn, false, "Continuar");
      mostrarErrorLogin("Error de conexión. Intenta de nuevo.");
      return;
    }
    setLoading(btn, false, "Continuar");

    if (sendData?.error) {
      mostrarErrorLogin(sendData.error);
      return;
    }

    // Mostrar paso 2
    const last4  = digits.slice(-4);
    const masked = "•".repeat(Math.max(0, digits.length - 4)) + last4;
    $("#login-otp-msg").textContent = `Enviamos un código al ${masked}. Ingrésalo aquí.`;
    $("#login-step-1").style.display = "none";
    $("#login-step-2").style.display = "";
    setTimeout(() => $("#login-otp")?.focus(), 50);
  });

  // Paso 2: verificar OTP
  $("#btn-verify-otp")?.addEventListener("click", async () => {
    const btn = $("#btn-verify-otp");
    const code = ($("#login-otp")?.value || "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) { mostrarErrorLogin("El código debe tener 6 dígitos."); return; }

    setLoading(btn, true, "Ingresar al club →");
    let verifyData;
    try {
      const res = await fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/auth-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", phone: _loginPhone, code }),
      });
      verifyData = await res.json();
    } catch (_) {
      setLoading(btn, false, "Ingresar al club →");
      mostrarErrorLogin("Error de conexión. Intenta de nuevo.");
      return;
    }
    setLoading(btn, false, "Ingresar al club →");

    if (verifyData?.error) {
      mostrarErrorLogin(verifyData.error);
      return;
    }

    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: verifyData.hashed_token,
      type: "email",
    });

    if (error || !data?.user) {
      mostrarErrorLogin("Error al iniciar sesión. Intenta de nuevo.");
      return;
    }

    const { data: perfil } = await supabase
      .from("perfiles").select("nombre, rol").eq("id", data.user.id).maybeSingle();
    localStorage.setItem("ecdlg_perfil", JSON.stringify({
      nombre: perfil?.nombre || data.user.user_metadata?.nombre || "Miembro",
      primerNombre: (perfil?.nombre || data.user.user_metadata?.nombre || "Miembro").split(" ")[0],
      rol: perfil?.rol || "miembro",
    }));
    localStorage.setItem("ecdlg_ultimo_login_tel", _loginPhone);
    location.href = "Perfil.html";
  });

  // Volver al paso 1
  $("#btn-back-login")?.addEventListener("click", () => {
    _loginPhone = "";
    $("#login-step-1").style.display = "";
    $("#login-step-2").style.display = "none";
    if ($("#login-otp")) $("#login-otp").value = "";
  });

  // Reenviar código
  $("#btn-resend-otp")?.addEventListener("click", async () => {
    const btn = $("#btn-resend-otp");
    btn.disabled = true;
    btn.textContent = "Enviando…";
    await fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/auth-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send", phone: _loginPhone }),
    });
    btn.textContent = "Código reenviado ✓";
    setTimeout(() => { btn.disabled = false; btn.textContent = "Reenviar código"; }, 30000);
  });

  // ---------- LOGIN PROFESIONAL (email + contraseña) ----------
  $("#btn-toggle-login-prof")?.addEventListener("click", () => {
    $("#login-member-mode").style.display = "none";
    $("#form-login-prof").style.display = "";
    mostrarErrorLogin("");
  });

  $("#btn-back-login-prof")?.addEventListener("click", () => {
    $("#form-login-prof").style.display = "none";
    $("#login-member-mode").style.display = "";
    mostrarErrorLogin("");
  });

  $("#form-login-prof")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const email = $("#login-prof-email").value.trim();
    const pass  = $("#login-prof-pass").value;
    if (!email || !pass) { mostrarErrorLogin("Completa correo y contraseña."); return; }

    setLoading(btn, true, "Ingresar");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: pass });
    setLoading(btn, false, "Ingresar");

    if (error || !data?.user) {
      mostrarErrorLogin("Correo o contraseña incorrectos.");
      return;
    }

    const { data: perfil } = await supabase
      .from("perfiles").select("nombre, rol").eq("id", data.user.id).maybeSingle();
    localStorage.setItem("ecdlg_perfil", JSON.stringify({
      nombre: perfil?.nombre || data.user.user_metadata?.nombre || "Profesional",
      primerNombre: (perfil?.nombre || data.user.user_metadata?.nombre || "Profesional").split(" ")[0],
      rol: perfil?.rol || "profesional",
    }));
    location.href = "Perfil.html";
  });

  // ---------- REGISTRO MIEMBRO (2 pasos: datos → código de WhatsApp) ----------
  let _registro = null;

  async function llamarOtp(cuerpo) {
    try {
      const res = await fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/auth-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo),
      });
      const j = await res.json();
      return res.ok || j?.error ? j : { error: "No pudimos conectar. Intenta de nuevo." };
    } catch (_) {
      return { error: "Error de conexión. Intenta de nuevo." };
    }
  }

  function cerrarPasoCodigo() {
    _registro = null;
    $("#reg-paso-otp").hidden = true;
    $("#form-registro").hidden = false;
  }

  $("#form-registro")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const nombre = $("#campo-nombre").value.trim();
    const fechaISO = $("#campo-fecha").value;
    const whatsapp = $("#campo-wa").value.trim();
    const waDigits = normalizarWhatsapp(whatsapp);

    if (!nombre || !waDigits) { mostrarError("Completa todos los campos."); return; }
    if (!/^3\d{9}$/.test(waDigits)) { mostrarError("Escribe un WhatsApp colombiano de 10 dígitos, que empiece en 3."); return; }

    // Validación propia de la fecha -- el navegador ya bloquea con min/max
    // (Registro.html:170) pero con su propio mensaje, en otro idioma o estilo
    // según el navegador, sin pasar por mostrarError(). Esto da un mensaje
    // consistente y en español si falta o está fuera de rango.
    if (!fechaISO) { mostrarError("Ingresa tu fecha de nacimiento."); return; }
    const FECHA_MIN = "1920-01-01", FECHA_MAX = "2012-12-31";
    if (fechaISO < FECHA_MIN || fechaISO > FECHA_MAX) {
      mostrarError("Ingresa una fecha de nacimiento válida (entre 1920 y 2012)."); return;
    }

    // Primero se comprueba que el WhatsApp es de quien se registra; la cuenta
    // la crea auth-otp recién con el código correcto.
    setLoading(btn, true, "Crear mi cuenta →");
    const envio = await llamarOtp({ action: "send", phone: waDigits });
    setLoading(btn, false, "Crear mi cuenta →");
    if (envio.error) { mostrarError(envio.error); return; }
    _registro = { nombre, fechaISO, waDigits };
    $("#reg-otp-msg").textContent = `Enviamos un código de 6 dígitos al WhatsApp ${waDigits.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")}. Escríbelo aquí para crear tu cuenta.`;
    $("#reg-otp").value = "";
    $("#form-registro").hidden = true;
    $("#reg-paso-otp").hidden = false;
    setTimeout(() => $("#reg-otp")?.focus(), 50);
  });

  $("#reg-otp-volver")?.addEventListener("click", cerrarPasoCodigo);
  $("#reg-otp-reenviar")?.addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (!_registro) return;
    b.disabled = true; b.textContent = "Enviando…";
    const envio = await llamarOtp({ action: "send", phone: _registro.waDigits });
    b.textContent = envio.error ? "Reenviar código" : "Código reenviado ✓";
    if (envio.error) mostrarError(envio.error);
    setTimeout(() => { b.disabled = false; b.textContent = "Reenviar código"; }, envio.error ? 5000 : 30000);
  });

  $("#reg-paso-otp")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!_registro) return;
    const btn = e.target.querySelector("button[type=submit]");
    const TXT_BTN = "Confirmar y crear mi cuenta →";
    let { nombre, fechaISO } = _registro;
    const { waDigits } = _registro;
    const code = $("#reg-otp").value.replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) { mostrarError("El código debe tener 6 dígitos."); return; }

    setLoading(btn, true, TXT_BTN);
    const verif = await llamarOtp({ action: "verify", phone: waDigits, code, registro: { nombre, fecha_nacimiento: fechaISO } });
    if (verif.error) { setLoading(btn, false, TXT_BTN); mostrarError(verif.error); return; }
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: verif.hashed_token, type: "email" });
    if (error || !data?.user) {
      setLoading(btn, false, TXT_BTN);
      mostrarError("No pudimos abrir tu cuenta. Pide un código nuevo e intenta otra vez.");
      return;
    }

    // Ese WhatsApp ya tenía cuenta: se entra a la suya, sin pisarle el perfil.
    // Excepción: una cuenta gratis que nadie había confirmado se completa con
    // los datos de quien sí demostró ser el dueño del número.
    let yaTeniaCuenta = false;
    if (verif.existente) {
      const { data: previo } = await supabase.from("perfiles").select("nombre, rol, plan, fecha_nacimiento").eq("id", data.user.id).maybeSingle();
      const sinPlan = !previo?.plan || ["gratis", "sin_plan"].includes(previo.plan);
      yaTeniaCuenta = !!previo?.nombre && !(verif.recuperada && sinPlan);
      if (yaTeniaCuenta) {
        nombre = previo.nombre;
        fechaISO = previo.fecha_nacimiento || fechaISO;
        if (!pendingPago) {
          localStorage.setItem("ecdlg_perfil", JSON.stringify({ nombre, primerNombre: nombre.split(" ")[0], rol: previo.rol || "miembro" }));
          location.href = "Perfil.html";
          return;
        }
      }
    }

    const mision = calcularMision(fechaISO);
    const arquetipo = ARQUETIPOS[mision] || ARQUETIPOS[1];

    // Guardar en localStorage siempre
    localStorage.setItem("ecdlg_perfil", JSON.stringify({
      nombre, primerNombre: nombre.split(" ")[0], fechaISO, whatsapp: waDigits, mision, arquetipo
    }));

    // Guardar el perfil en Supabase — si esto falla, la cuenta de Auth existe
    // pero la persona queda sin fila en "perfiles" (sin plan, sin nada), un
    // estado roto que antes pasaba desapercibido. Ahora se revisa el error.
    let perfilGuardado = yaTeniaCuenta;
    try {
      if (data.user && !yaTeniaCuenta) {
        // El referido guardado en localStorage puede quedar viejo (el
        // referidor borró su cuenta, o se limpió la base) -- si ya no existe,
        // se registra sin referidor en vez de romper todo el registro por
        // una llave foránea inválida.
        let refPor = localStorage.getItem("ecdlg_ref") || null;
        if (refPor) {
          // nombresMiembros (solo id/nombre), no "perfiles" -- este chequeo
          // lee la fila de OTRA persona (el referidor), no la propia, así que
          // depende de poder leer esa fila sin estar autenticado como ella.
          const [refExiste] = await nombresMiembros([refPor]);
          if (!refExiste) {
            refPor = null;
            localStorage.removeItem("ecdlg_ref");
          }
        }
        const { error: perfError } = await supabase.from("perfiles").upsert({
          id: data.user.id,
          nombre,
          whatsapp: waDigits,
          fecha_nacimiento: fechaISO || null,
          rol: "miembro",
          plan: "gratis",
          mision: mision || null,
          referido_por: refPor,
        });
        if (perfError) {
          console.error("Error guardando perfil:", perfError);
        } else {
          perfilGuardado = true;
          localStorage.removeItem("ecdlg_ref");
        }
      }
    } catch (e) {
      console.error("Error en registro:", e);
    }

    setLoading(btn, false, TXT_BTN);

    if (!perfilGuardado) {
      mostrarError("Tu cuenta se creó, pero hubo un error guardando tu perfil. Escríbenos por WhatsApp para completarlo.");
      return;
    }

    // "Pagar primero" -- recién ahora existe un miembro_id real, así que
    // recién ahora se sube el comprobante retenido en memoria y se crea la
    // solicitud (mismo patrón que checkout.js). Un fallo aquí NO bloquea la
    // cuenta ya creada ni la pantalla de éxito -- mismo criterio que el
    // "cuenta se creó pero hubo un error..." de arriba.
    let pagoPendienteOk = false;
    const pagoPendiente = pendingPago;
    if (pagoPendiente) {
      try {
        const fileComprimido = await comprimirImagen(pagoPendiente.file);
        const ext = fileComprimido.name.split(".").pop();
        const path = `comprobante-membresia-${data.user.id}-${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("contenido").upload(path, fileComprimido, { upsert: true });
        if (upErr) throw upErr;
        const comprobante_url = supabase.storage.from("contenido").getPublicUrl(path).data.publicUrl;
        const nuevaSolicitudId = crypto.randomUUID();
        const { error: solErr } = await supabase.from("solicitudes_membresia").insert({
          id: nuevaSolicitudId,
          miembro_id: data.user.id,
          plan: pagoPendiente.plan,
          monto: pagoPendiente.precio,
          meses: pagoPendiente.meses || 1,
          comprobante_url,
        });
        if (solErr) throw solErr;
        pagoPendienteOk = true;
        pendingPago = null;
        try { sessionStorage.removeItem(PENDING_PAGO_KEY); } catch {}
        fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: await numeroAdmin(),
            contentSid: CONTENT_SID_AVISO_NUEVA_SOLICITUD,
            contentVariables: { "1": pagoPendiente.planLabel, "2": new Intl.NumberFormat("es-CO").format(pagoPendiente.precio) },
          }),
        }).catch(() => {});
        // Verificación automática del comprobante con IA — no bloquea nada,
        // pero actualiza el aviso visible que ya quedó mostrado en pantalla
        // (ver irAExitoPagoPendiente).
        fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/verificar-comprobante", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ solicitud_id: nuevaSolicitudId }),
        }).then(async (r) => {
          const verifEl = $("#verif-ia-status");
          const j = await r.json().catch(() => ({}));
          if (j.aprobado) {
            if (verifEl) verifEl.textContent = "✅ ¡Tu membresía ya quedó activa!";
            // Para este flujo (pago antes de registrarse) el botón de entrar
            // a la cuenta se deja oculto por defecto porque normalmente la
            // aprobación tarda -- pero si la IA la aprobó sola en segundos,
            // sí hay que dejarlo entrar ya mismo, no solo avisarle por WhatsApp.
            const cta = $("#exito-cta");
            if (cta) {
              cta.setAttribute("href", "Perfil.html?bienvenida=1");
              cta.innerHTML = `Ir a mi cuenta <span class="ar">&rarr;</span>`;
              cta.style.display = "";
            }
          } else {
            if (verifEl) verifEl.textContent = "👀 Tu comprobante quedó en revisión manual del equipo.";
            avisarRevisionManual(waDigits, primerNombreDe(nombre), pagoPendiente.planLabel);
          }
        }).catch(() => {
          const verifEl = $("#verif-ia-status");
          if (verifEl) verifEl.textContent = "👀 Tu comprobante quedó en revisión manual del equipo.";
          avisarRevisionManual(waDigits, primerNombreDe(nombre), pagoPendiente.planLabel);
        });
      } catch (e) {
        console.error("Error guardando el pago pendiente:", e);
      }
    }

    // Mensaje de bienvenida por WhatsApp — el registro activa Gratis de una
    // vez, así que va directo el mensaje con sus beneficios reales (no el
    // genérico). Con keepalive: sin esto, el location.href de abajo navega
    // antes de que el fetch alcance a salir y el navegador cancela la
    // petición — el mensaje nunca llegaba.
    if (waDigits) {
      const primerNombre = nombre.split(" ")[0];
      // Quien venía de "pagar primero" no recibe el mensaje genérico de
      // bienvenida a Gratis (no tiene sentido venderle los beneficios de
      // Gratis a alguien que ya pagó Básico/Premium) -- recibe uno propio,
      // enfocado solo en que le avisaremos apenas verifiquemos su pago.
      // bienvenida_pago_pendiente (el caso "sí, ok") todavía no está migrada
      // -- sigue en texto libre por ahora.
      let bodyPayload;
      if (pagoPendiente && pagoPendienteOk) {
        bodyPayload = { body: `¡Hola, *${primerNombre}*! 💙🌿\n\n¡Ya eres parte de *El Club de la Gente*! 🎉🤝\n\nRecibimos tu comprobante de pago de la membresía *${pagoPendiente.planLabel}*. Nos alegra muchísimo darte la bienvenida a esta comunidad donde juntos *ahorramos, aprendemos y ayudamos*. 🧡\n\n¡Prepárate para disfrutar de tus beneficios y ser parte de algo que va más allá de una membresía!\n\nEntra a tu cuenta cuando quieras aquí: https://elclubdelagente.com/Registro.html?modo=login\n\n*¡Qué alegría tenerte aquí!* 💙\n\n_El Club de la Gente_` };
      } else if (pagoPendiente) {
        bodyPayload = {
          contentSid: CONTENT_SID_BIENVENIDA_PAGO_ERROR,
          contentVariables: { "1": primerNombre, "2": pagoPendiente.planLabel },
        };
      } else {
        bodyPayload = {
          contentSid: CONTENT_SID_BIENVENIDA_PLAN_GRATIS,
          contentVariables: { "1": primerNombre, "2": `https://elclubdelagente.com/Bienvenida.html?id=${data.user.id}` },
        };
      }
      fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: waDigits, ...bodyPayload }),
        keepalive: true,
      }).catch(() => {});
    }

    if (pagoPendiente) {
      irAExitoPagoPendiente({ nombre, plan: pagoPendiente.planLabel, ok: pagoPendienteOk });
    } else {
      location.href = "Perfil.html?bienvenida=1";
    }
  });

  // ---------- OLVIDÉ MI CONTRASEÑA ----------
  // Solo aplica para profesionales/aliados (email+contraseña). Los miembros
  // ingresan con código OTP enviado a su WhatsApp — no tienen contraseña que olvidar.
  $("#login-forgot-link")?.addEventListener("click", (e) => {
    e.preventDefault();
    mostrarVista("view-forgot");
    $(".stepper").style.visibility = "hidden";
  });
  $("#forgot-back")?.addEventListener("click", () => setTab("login"));

  $("#form-forgot")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const email = $("#forgot-email").value.trim();
    if (!email) return;
    setLoading(btn, true, "Enviar enlace →");
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: "https://elclubdelagente.com/Registro.html",
    });
    setLoading(btn, false, "Enviar enlace →");
    // Mostramos éxito siempre (Supabase no revela si el email existe o no)
    btn.style.display = "none";
    $("#forgot-ok").style.display = "block";
  });

  // ---------- NUEVA CONTRASEÑA (desde el link del email) ----------
  $("#form-recovery")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const pass  = $("#recovery-pass").value;
    const pass2 = $("#recovery-pass2").value;
    if (pass.length < 8) { mostrarError("La contraseña debe tener al menos 8 caracteres."); return; }
    if (pass !== pass2)  { mostrarError("Las contraseñas no coinciden."); return; }
    setLoading(btn, true, "Guardar contraseña →");
    const { error } = await supabase.auth.updateUser({ password: pass });
    setLoading(btn, false, "Guardar contraseña →");
    if (error) { mostrarError("Error al guardar: " + error.message); return; }
    location.href = "Perfil.html";
  });

  // ---------- REGISTRO PROFESIONAL ----------
  $("#form-profesional")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const nombre   = $("#prof-nombre").value.trim();
    const areaBase = $("#prof-area").value;
    const area     = areaBase === "Otra" ? $("#prof-area-otra").value.trim() : areaBase;
    const desc     = $("#prof-desc").value.trim();
    const wa       = normalizarWhatsapp($("#prof-wa").value.trim());
    const email    = $("#prof-email").value.trim();
    const pass     = $("#prof-pass").value;

    if (!nombre || !area || !wa || !email || !pass) {
      mostrarError("Completa todos los campos obligatorios."); return;
    }
    if (pass.length < 8) { mostrarError("La contraseña debe tener al menos 8 caracteres."); return; }

    setLoading(btn, true, "Registrarme como profesional →");

    const { data, error } = await supabase.auth.signUp({
      email,
      password: pass,
      options: { data: { nombre, rol: "profesional" } }
    });

    if (error) {
      setLoading(btn, false, "Registrarme como profesional →");
      mostrarError(error.message === "User already registered"
        ? "Este correo ya tiene cuenta. Inicia sesión."
        : "Error al crear la cuenta. Intenta de nuevo.");
      return;
    }

    let profGuardado = false;
    try {
      if (data.user) {
        // Documentos de verificación (cédula, licencia, SOAT, certificados...)
        const documentos = [];
        for (let i = 0; i < profDocs.length; i++) {
          const file = await comprimirImagen(profDocs[i]);
          const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
          const path = `profesional-doc-${data.user.id}-${Date.now()}-${i}.${ext}`;
          const { error: upErr } = await supabase.storage.from("contenido").upload(path, file);
          if (upErr) console.error("Error subiendo documento:", upErr);
          else documentos.push(supabase.storage.from("contenido").getPublicUrl(path).data.publicUrl);
        }

        const { error: insErr } = await supabase.from("profesionales").insert({
          user_id: data.user.id,
          nombre,
          area,
          descripcion: desc,
          whatsapp: wa,
          documentos,
          activo: false,
        });
        if (insErr) {
          console.error("Error guardando postulación de profesional:", insErr);
        } else {
          profGuardado = true;
          // Los profesionales (incluidos los conductores Uber) hacen parte
          // del Club como aliados/socios, no como miembros que pagan una
          // membresía -- quedan con acceso Premium mientras dure su
          // vinculación, no bloqueados pidiéndoles que paguen.
          await supabase.from("perfiles").upsert({
            id: data.user.id,
            nombre,
            whatsapp: wa,
            rol: "profesional",
            plan: "premium",
          });
        }
      }
    } catch (e) {
      console.error("Error en registro profesional:", e);
    }

    setLoading(btn, false, "Registrarme como profesional →");

    // No mostrar "postulación recibida" ni avisar al Club si en realidad no
    // se guardó nada — sería engañoso y la postulación se perdería en silencio.
    if (!profGuardado) {
      mostrarError("Tu cuenta se creó, pero hubo un error guardando tu postulación. Escríbenos por WhatsApp para completarla.");
      return;
    }

    // Avisar al Club por WhatsApp de la postulación nueva (no queda solo
    // esperando a que alguien revise el panel de Admin)
    fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: await numeroAdmin(),
        contentSid: CONTENT_SID_AVISO_POSTULACION_PROFESIONAL,
        contentVariables: { "1": nombre, "2": area, "3": wa, "4": email },
      }),
    }).catch(() => {});

    localStorage.setItem("ecdlg_perfil", JSON.stringify({ nombre, primerNombre: nombre.split(" ")[0], rol: "profesional" }));
    irAExitoProfesional(nombre);
  });

  // ---------- REGISTRO ALIADO ----------
  $("#form-aliado")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    const negocio = $("#al-negocio").value.trim();
    const categoria = $("#al-cat").value.trim();
    const subcategorias = ($("#al-subcat").value.trim() || "").split(",").map(s => s.trim()).filter(Boolean);
    const descripcion = $("#al-desc").value.trim();
    const nombre = $("#al-nombre").value.trim();
    const fechaNacimiento = $("#al-fecha").value;
    const whatsapp = normalizarWhatsapp($("#al-wa").value.trim());
    const redSocial = $("#al-red").value.trim();
    const ubicacion = $("#al-ubicacion").value.trim();

    if (!negocio || !descripcion || !nombre || !fechaNacimiento || !whatsapp || !redSocial) {
      mostrarError("Completa todos los campos."); return;
    }
    if (!alLogo) { mostrarError("Sube el logotipo del negocio."); return; }

    setLoading(btn, true, "Enviar postulación →");

    let logoUrl = null;
    try {
      const file = await comprimirImagen(alLogo);
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `aliado-logo-postulacion-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("contenido").upload(path, file);
      if (!upErr) logoUrl = supabase.storage.from("contenido").getPublicUrl(path).data.publicUrl;
    } catch (_) { /* si falla la subida, sigue sin logo antes que perder toda la postulación */ }

    const { error } = await supabase.from("aliados_postulaciones").insert({
      nombre_negocio: negocio,
      categoria,
      subcategorias,
      descripcion,
      nombre_responsable: nombre,
      fecha_nacimiento: fechaNacimiento,
      whatsapp,
      red_social: redSocial,
      ubicacion_url: ubicacion || null,
      logo_url: logoUrl,
    });

    setLoading(btn, false, "Enviar postulación →");

    if (error) {
      mostrarError("Error al enviar. Intenta de nuevo.");
      return;
    }

    // Avisar al Club por WhatsApp de la postulación nueva
    fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: await numeroAdmin(),
        contentSid: CONTENT_SID_AVISO_POSTULACION_ALIADO,
        contentVariables: { "1": negocio, "2": categoria || "—", "3": nombre, "4": whatsapp },
      }),
    }).catch(() => {});

    localStorage.setItem("ecdlg_rol", "aliado");
    localStorage.setItem("ecdlg_perfil", JSON.stringify({ nombre, primerNombre: nombre.split(" ")[0], negocio, rol: "aliado" }));
    irAExitoAliado(negocio, nombre);
  });
});

/* ---------- PANTALLA DE ÉXITO ---------- */

function mostrarInvitacionComunidad() {
  const el = $("#exito-comunidad");
  if (el) el.hidden = false;
}

function irAExito({ nombre, fechaISO, whatsapp, login }) {
  const mision = calcularMision(fechaISO);
  const arquetipo = ARQUETIPOS[mision] || ARQUETIPOS[1];
  const primerNombre = (nombre || "").split(" ")[0] || "Miembro";

  $("#exito-nombre").textContent = `¡Bienvenido al club, ${primerNombre}!`;
  $("#exito-msg").innerHTML = login
    ? `Sesión iniciada, ${primerNombre}. Tu club te está esperando.`
    : `Tu perfil ha sido creado, ${primerNombre}. Ya eres parte del club. En pocos minutos recibirás un mensaje de bienvenida en tu WhatsApp.`;

  const cta = $("#exito-cta");
  if (login) {
    cta.setAttribute("href", "Perfil.html");
    cta.innerHTML = `Ver mi perfil <span class="ar">&rarr;</span>`;
  }

  $(".stepper").style.visibility = "hidden";
  mostrarVista("view-exito");
  mostrarInvitacionComunidad();
  if (window.lucide) lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function irAExitoAliado(negocio, nombre) {
  $("#exito-eyebrow").textContent = "Postulación recibida";
  $("#exito-nombre").textContent = `¡Gracias, ${negocio}!`;
  $("#exito-msg").innerHTML = `Recibimos la postulación de <b>${negocio}</b>. Nuestro equipo revisará tu caso y, una vez aprobado, tendrás acceso a tu panel de aliado.`;
  $("#exito-wa-title").textContent = "Te contactaremos por WhatsApp";
  $("#exito-wa-msg").textContent = "En los próximos días un asesor del Club se comunicará contigo para coordinar los detalles de tu alianza.";
  const social = $("#exito-social"); if (social) social.hidden = false;
  const cta = $("#exito-cta");
  cta.setAttribute("href", "Perfil.html?rol=aliado");
  cta.innerHTML = `Ver mi panel de aliado <span class="ar">&rarr;</span>`;
  const verifEl1 = $("#verif-ia-status"); if (verifEl1) verifEl1.style.display = "none";
  $(".stepper").style.visibility = "hidden";
  mostrarVista("view-exito");
  mostrarInvitacionComunidad();
  if (window.lucide) lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function irAExitoProfesional(nombre) {
  const primerNombre = (nombre || "").split(" ")[0] || "Profesional";
  $("#exito-eyebrow").textContent = "Registro recibido";
  $("#exito-nombre").textContent = `¡Gracias, ${primerNombre}!`;
  $("#exito-msg").innerHTML = `Tu cuenta ha sido creada. En cuanto nuestro equipo revise y apruebe tu perfil, aparecerás en el directorio de profesionales del Club.`;
  const waCard = $("#exito-wa-card"); if (waCard) waCard.hidden = true;
  const social = $("#exito-social"); if (social) social.hidden = false;
  const cta = $("#exito-cta");
  cta.setAttribute("href", "Perfil.html");
  cta.innerHTML = `Ir a mi perfil <span class="ar">&rarr;</span>`;
  const verifEl2 = $("#verif-ia-status"); if (verifEl2) verifEl2.style.display = "none";
  $(".stepper").style.visibility = "hidden";
  mostrarVista("view-exito");
  mostrarInvitacionComunidad();
  if (window.lucide) lucide.createIcons();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
