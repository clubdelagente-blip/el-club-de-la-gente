/* ============================================================
   EL CLUB DE LA GENTE — Módulo 3 · Lógica de checkout
   ============================================================ */
import { supabase } from './supabase.js';
import { comprimirImagen } from './imagen.js';

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const ic = (n) => `<i data-lucide="${n}"></i>`;

// Plantillas de WhatsApp aprobadas por Meta -- fuera del Sandbox ya no se
// puede mandar texto libre a un número que no escribió primero.
const CONTENT_SID_AVISO_NUEVA_SOLICITUD = "HXdaf8eaff5e1d758d19ae263ac29fa8cd";

// Mismo toast que ya usa directorio.js -- antes los errores de pago (el
// momento más sensible de todo el flujo) salían con un alert() nativo del
// navegador, frío y a veces mostrando el mensaje técnico crudo de Supabase.
let toastT;
function toast(msg, check = false) {
  const t = $("#toast");
  if (!t) return;
  t.innerHTML = (check ? `<span class="chk">${ic("check")}</span>` : "") + `<span>${msg}</span>`;
  if (window.lucide) lucide.createIcons();
  t.classList.add("is-show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("is-show"), 4200);
}

const PLANES_SIN_PAGO = ["gratis", "vitalicia"]; // se activan solos, no piden comprobante de pago
const fmt = new Intl.NumberFormat("es-CO");

function primerNombreDe(nombre) {
  return (nombre || "").split(" ")[0] || "Miembro";
}

// Avisa al propio miembro, por WhatsApp, que su comprobante no se pudo
// aprobar solo (quedó para revisión manual del equipo) -- antes esto solo
// se veía en pantalla, y si cerraba el navegador no se enteraba de nada
// hasta que el admin lo aprobara a mano. Mismo patrón que auth.js (flujo de
// "pagar primero y registrarse"), duplicado a propósito -- este archivo es
// para miembros ya existentes que suben de plan desde su perfil.
async function avisarRevisionManual(miembroId, planLabel) {
  const { data: perfil } = await supabase.from("perfiles").select("nombre, whatsapp").eq("id", miembroId).maybeSingle();
  if (!perfil?.whatsapp) return;
  fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to: perfil.whatsapp,
      body: `¡Hola, *${primerNombreDe(perfil.nombre)}*! 👀 Tu comprobante de pago de la membresía *${planLabel}* quedó en revisión manual de nuestro equipo.\n\nTe avisaremos por aquí apenas quede verificado. Mientras tanto, ya puedes entrar a tu cuenta aquí: https://elclubdelagente.com/Registro.html?modo=login\n\n_El Club de la Gente_`,
    }),
  }).catch(() => {});
}

let PLANES = {}; // se llena desde Supabase → { slug: fila de la tabla "planes" }
let DURACIONES = {}; // { slug: [fila de "planes_duraciones", ...] } -- solo basica/premium tienen

let estado = {
  plan: localStorage.getItem("ecdlg_plan") || "premium",
  metodo: "tarjeta",
};

let estadoPago = { plan: null, precio: 0, planLabel: "", miembroId: null, meses: 1 };

/* ---------- Vistas ---------- */
function setWizard(step) {
  $$(".wstep").forEach(el => {
    const n = +el.dataset.step;
    el.classList.toggle("done", n < step);
    el.classList.toggle("active", n === step);
  });
}
function mostrar(id, step) {
  $$(".checkout-view").forEach(v => v.classList.toggle("is-active", v.id === id));
  setWizard(step);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- Carga de planes desde Supabase ---------- */
async function cargarPlanes() {
  const [{ data, error }, { data: duraciones }] = await Promise.all([
    supabase.from("planes").select("*").order("orden"),
    supabase.from("planes_duraciones").select("*").order("orden"),
  ]);
  if (error || !data || !data.length) return false;
  PLANES = {};
  data.forEach(p => { PLANES[p.slug] = p; });
  DURACIONES = {};
  (duraciones || []).forEach(d => { (DURACIONES[d.plan_slug] ||= []).push(d); });
  return data;
}

function etiquetaMeses(m) { return m === 1 ? "1 mes" : `${m} meses`; }

// Opciones de pago por 1/3/6/12 meses de un plan (Básica/Premium) -- vive
// adentro de la misma tarjeta (no es un paso aparte del wizard): al elegir
// el plan, la tarjeta se marca "seleccionada" (ver CSS .is-selected) y esto
// se revela ahí mismo. Elegir una duración específica es lo que de verdad
// manda a pago (ver wireTarjetas) -- elegir solo la tarjeta no alcanza.
function duracionesHtml(slug) {
  const lista = DURACIONES[slug];
  if (!lista || !lista.length) return "";
  return `
    <div class="plan-pick__duraciones">
      ${lista.map(d => `
        <button type="button" class="plan-pick__duracion${d.recomendado ? " es-recomendada" : ""}" data-meses="${d.meses}" data-precio="${d.precio}">
          <span class="plan-pick__duracion-meses">${etiquetaMeses(d.meses)}${d.recomendado ? " <em>· Recomendado</em>" : ""}</span>
          <span class="plan-pick__duracion-precio">${d.precio_texto}</span>
          ${d.ahorra_texto ? `<span class="plan-pick__duracion-ahorra">${d.ahorra_texto}</span>` : ""}
        </button>`).join("")}
    </div>`;
}

function tarjetaHtml(p) {
  const esVitalicia = p.slug === "vitalicia";
  const clasesConColor = ["gratis", "basica", "premium", "vitalicia"];
  const clase = clasesConColor.includes(p.slug) ? ` plan-pick--${p.slug}` : "";

  return `
    <article class="plan-pick${clase}" data-plan="${p.slug}">
      ${p.recomendado ? `<span class="plan-pick__badge-rec" id="badge-rec">Recomendado</span>` : ""}
      ${p.ribbon_texto ? `<div style="position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:#095544;color:#fff;font-size:10px;font-weight:700;letter-spacing:.12em;padding:4px 14px;border-radius:99px;white-space:nowrap">${p.ribbon_texto}</div>` : ""}
      ${p.urgencia_texto ? `<div style="font-size:11px;font-weight:700;color:#b45309;background:#fef3c7;border-radius:8px;padding:6px 10px;margin-bottom:12px;text-align:center">${p.urgencia_texto}</div>` : ""}
      <div class="plan-pick__head">
        <span class="plan-pick__tag">${p.tag}</span>
        ${esVitalicia ? "" : '<span class="radio"></span>'}
      </div>
      ${(p.antes_texto || p.ahorra_texto) ? `<div class="plan-pick__precio-row">
        ${p.antes_texto ? `<span class="plan-pick__antes">${p.antes_texto}</span>` : ""}
        ${p.ahorra_texto ? `<span class="plan-pick__ahorra">${p.ahorra_texto}</span>` : ""}
      </div>` : ""}
      <div class="plan-pick__precio">${p.precio_texto}<small> ${p.precio_sufijo || ""}</small></div>
      <div class="plan-pick__ciclo">${p.ciclo_texto || ""}</div>
      ${duracionesHtml(p.slug)}
      <ul class="plan-pick__bens">
        ${(p.beneficios || []).map(b => `<li><span class="dot"></span>${b}</li>`).join("")}
      </ul>
      <div class="plan-pick__state">${p.cta_texto || "Elegir"}</div>
    </article>`;
}

function renderTarjetas(lista) {
  $("#plan-grid").innerHTML = lista.map(tarjetaHtml).join("");
}

/* ---------- Selección de plan ---------- */
function pintarSeleccion() {
  $$(".plan-pick").forEach(card => {
    if (!card.dataset.plan) return;
    const p = PLANES[card.dataset.plan];
    if (!p) return;
    const on = card.dataset.plan === estado.plan;
    card.classList.toggle("is-selected", on);
    card.querySelector(".plan-pick__state").textContent = on ? "Seleccionado ✓" : (p.cta_texto || "Elegir " + (p.nombre || p.tag));
  });
}

/* ---------- Pago manual (Bre-B): muestra la llave del Club y pide comprobante ---------- */
async function cargarLlavePago() {
  const { data } = await supabase.from("configuracion").select("valor").eq("clave", "club_llave_pago").maybeSingle();
  return data?.valor || null;
}

async function abrirPagoManual(plan, card, miembroIdForzado = null, meses = 1, precioOverride = null) {
  const p = PLANES[plan];
  const precio = Number(precioOverride ?? p?.precio);
  if (!p || !Number.isFinite(precio) || precio <= 0) {
    toast("Este plan no tiene un precio configurado correctamente. Escríbenos por WhatsApp para activarlo manualmente.");
    return;
  }

  const estadoEl = card.querySelector(".plan-pick__state");
  const textoOriginal = estadoEl.textContent;
  estadoEl.textContent = "Un momento…";

  // Link directo de renovación (?renovar=plan&id=miembroId, desde el
  // recordatorio de WhatsApp): confía en el id igual que ya hace
  // Bienvenida.html?id=, para que renueve sin depender de que su sesión
  // del navegador siga activa en ese dispositivo -- si no viene forzado,
  // sigue exigiendo sesión real como antes.
  let miembroId = miembroIdForzado;
  if (!miembroId) {
    const { data: { session } } = await supabase.auth.getSession();
    miembroId = session?.user?.id;
  }
  if (!miembroId) {
    estadoEl.textContent = textoOriginal;
    toast("Debes iniciar sesión antes de pagar. Vuelve a intentarlo desde tu perfil.");
    return;
  }

  // La promo de Black Friday (precio fijo de renovación) ya terminó -- el
  // precio normal de la tabla "planes" (9.900/19.900) es ahora el precio
  // permanente, así que ya no hace falta revisar nada especial acá.
  estadoPago = { plan, precio, planLabel: p.tag || p.nombre || plan, miembroId, meses };
  estadoEl.textContent = textoOriginal;

  $("#pago-sub").textContent = `Vas a pagar tu membresía ${estadoPago.planLabel}${meses > 1 ? ` por ${etiquetaMeses(meses)}` : ""}.`;
  $("#pago-monto").textContent = fmt.format(precio) + " COP";
  $("#pago-llave").value = "Cargando…";
  $("#pago-comprobante").value = "";
  mostrar("view-pago", 3);

  const llave = await cargarLlavePago();
  $("#pago-llave").value = llave || "No configurada — escríbenos por WhatsApp";
}

function wireTarjetas() {
  $$(".plan-pick").forEach(card => {
    if (!card.dataset.plan) return;
    card.addEventListener("click", (e) => {
      // El clic vino de un botón de duración -- ese botón ya maneja todo él
      // solo (ver abajo), no hay que repetir la selección acá también.
      if (e.target.closest(".plan-pick__duracion")) return;
      const plan = card.dataset.plan;
      estado.plan = plan;
      pintarSeleccion();
      localStorage.setItem("ecdlg_plan", plan);

      if (PLANES_SIN_PAGO.includes(plan)) {
        location.href = "Perfil.html?activar=" + plan + "&nuevo=1";
        return;
      }
      // Básica/Premium con opciones de duración: seleccionar la tarjeta solo
      // la despliega (ver CSS .is-selected .plan-pick__duraciones) -- hace
      // falta elegir una duración puntual para pasar a pago.
      if (DURACIONES[plan]?.length) return;
      abrirPagoManual(plan, card);
    });

    card.querySelectorAll(".plan-pick__duracion").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const plan = card.dataset.plan;
        estado.plan = plan;
        pintarSeleccion();
        localStorage.setItem("ecdlg_plan", plan);
        abrirPagoManual(plan, card, null, Number(btn.dataset.meses), Number(btn.dataset.precio));
      });
    });
  });
}

function wirePago() {
  $("#pago-copiar")?.addEventListener("click", () => {
    const btn = $("#pago-copiar");
    navigator.clipboard.writeText($("#pago-llave")?.value || "").then(() => {
      const orig = btn.textContent;
      btn.textContent = "Copiada";
      setTimeout(() => { btn.textContent = orig; }, 2000);
    });
  });
  $("#pago-volver")?.addEventListener("click", () => mostrar("view-plan", 2));
  $("#pago-confirmar")?.addEventListener("click", async () => {
    const btn = $("#pago-confirmar");
    const file = $("#pago-comprobante")?.files?.[0];
    if (!file) { toast("Sube el comprobante de pago"); return; }
    btn.disabled = true; btn.textContent = "Enviando…";

    const fileComprimido = await comprimirImagen(file);
    const ext = fileComprimido.name.split(".").pop();
    const path = `comprobante-membresia-${estadoPago.miembroId}-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from("contenido").upload(path, fileComprimido, { upsert: true });
    if (upErr) { toast("No se pudo subir el comprobante. Revisa tu conexión e intenta de nuevo."); btn.disabled = false; btn.textContent = "Confirmar pago"; return; }
    const comprobante_url = supabase.storage.from("contenido").getPublicUrl(path).data.publicUrl;

    // Id generado en el navegador (no depende de que el SELECT post-insert
    // tenga permiso de RLS para devolverlo -- evita el mismo bug de "no se
    // guardó" que ya salió antes con las vacantes por faltar esa política).
    const nuevaSolicitudId = crypto.randomUUID();
    const { error } = await supabase.from("solicitudes_membresia").insert({
      id: nuevaSolicitudId,
      miembro_id: estadoPago.miembroId,
      plan: estadoPago.plan,
      monto: estadoPago.precio,
      meses: estadoPago.meses || 1,
      comprobante_url,
    });
    if (error) {
      // El mensaje técnico de Supabase queda en consola para depurar, pero no
      // se le muestra crudo al miembro en el momento más sensible del flujo.
      console.error("Error guardando solicitud de membresía:", error);
      toast("No se pudo confirmar el pago. Intenta de nuevo o escríbenos por WhatsApp.");
      btn.disabled = false; btn.textContent = "Confirmar pago";
      return;
    }

    localStorage.setItem("ecdlg_plan", estadoPago.plan);
    btn.disabled = false; btn.textContent = "Confirmar pago";
    mostrar("view-pendiente", 4);

    // Verificación automática del comprobante con IA — no bloquea nada (el
    // miembro ya está viendo "pago pendiente"), pero sí se le muestra un
    // aviso en vivo de qué está pasando. De paso, esto sirve para confirmar
    // desde el celular mismo si este código se está llegando a ejecutar,
    // sin depender de revisar logs en Supabase.
    const verifEl = document.getElementById("verif-ia-status");
    if (verifEl) { verifEl.textContent = "🤖 Verificando tu comprobante automáticamente…"; verifEl.style.display = "block"; }
    fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/verificar-comprobante", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solicitud_id: nuevaSolicitudId }),
    }).then(async (r) => {
      const j = await r.json().catch(() => ({}));
      if (verifEl) {
        verifEl.textContent = j.aprobado
          ? "✅ ¡Tu membresía ya quedó activa! Revisa tu perfil."
          : "👀 Tu comprobante quedó en revisión manual del equipo.";
      }
      if (!j.aprobado) avisarRevisionManual(estadoPago.miembroId, estadoPago.planLabel);
    }).catch(() => {
      if (verifEl) verifEl.textContent = "👀 Tu comprobante quedó en revisión manual del equipo.";
      avisarRevisionManual(estadoPago.miembroId, estadoPago.planLabel);
    });

    // Avisar al equipo para que revise el comprobante — fire-and-forget.
    supabase.from("configuracion").select("valor").eq("clave", "numero_admin_notificaciones").maybeSingle()
      .then(({ data }) => {
        if (!data?.valor) return;
        fetch("https://egwaedadpqfwnbfosiao.supabase.co/functions/v1/whatsapp-send-3", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            to: data.valor,
            contentSid: CONTENT_SID_AVISO_NUEVA_SOLICITUD,
            contentVariables: { "1": estadoPago.planLabel, "2": fmt.format(estadoPago.precio) },
          }),
        }).catch(() => {});
      }).catch(() => {});
  });
}

/* ---------- INIT ---------- */
document.addEventListener("DOMContentLoaded", async () => {
  if (window.lucide) lucide.createIcons();

  // Capturar ID del miembro si viene desde el agente de WhatsApp
  const urlId = new URLSearchParams(location.search).get("id");
  if (urlId) localStorage.setItem("ecdlg_miembro_id", urlId);

  mostrar("view-plan", 2);

  const data = await cargarPlanes();
  if (!data) {
    $("#plan-grid").innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:40px 0;color:var(--tinta-45)">
      No pudimos cargar los planes en este momento. Intenta de nuevo en unos minutos.
    </div>`;
    return;
  }
  // La vitalicia no se compra aquí — se gana con 5 referidos activos, no se
  // muestra como opción seleccionable en esta pantalla.
  renderTarjetas(data.filter(p => p.slug !== "vitalicia"));
  if (window.lucide) lucide.createIcons();
  pintarSeleccion();
  wireTarjetas();
  wirePago();

  // Link directo de renovación (desde el recordatorio de WhatsApp): salta
  // la pantalla de elegir plan y va directo a la pantalla de pago con el
  // mismo plan que ya tenía -- solo funciona si llega con sesión activa,
  // igual que cualquier otro pago (abrirPagoManual ya lo exige).
  const renovarPlan = new URLSearchParams(location.search).get("renovar");
  if (renovarPlan && PLANES[renovarPlan]) {
    const card = document.querySelector(`.plan-pick[data-plan="${renovarPlan}"]`);
    if (card) abrirPagoManual(renovarPlan, card, urlId || null);
  }
});
