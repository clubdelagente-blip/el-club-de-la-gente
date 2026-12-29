/* ============================================================
   EL CLUB DE LA GENTE — Módulo 6 · Lógica del backoffice
   ============================================================ */

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const ic = (n) => `<i data-lucide="${n}"></i>`;
const nf = new Intl.NumberFormat("es-CO");
const COP = (n) => "$" + nf.format(Math.round(n || 0));
const COPk = (n) => n >= 1000000 ? "$" + (n / 1000000).toFixed(1).replace(".0", "") + "M" : "$" + nf.format(n);
const ini = (nombre) => nombre.split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PLAN_LBL_MAP = { gratis: "Gratis", basica: "Básico", premium: "Premium", vitalicia: "Vitalicia" };
const planLbl = (p) => PLAN_LBL_MAP[p] || "Sin plan";
// Expuestos por window para que el script inline (type="module") de Admin.html
// pueda reusarlos sin depender del scope compartido entre script clasico y modulo.
window.nf = nf; window.ini = ini; window.planLbl = planLbl;
// overflow:hidden en el body NO basta en iOS Safari para bloquear el scroll
// de fondo detrás de un modal -- el truco que sí funciona ahí es "congelar"
// el body con position:fixed, guardando y restaurando el scroll.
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
window.bloquearScroll = bloquearScroll; window.desbloquearScroll = desbloquearScroll;

/* ---------- TÍTULOS DE PANEL ---------- */
const PANELES = {
  bandeja:      { t: "Pendientes", s: "Lo que necesita tu aprobación" },
  dashboard:    { t: "Inicio", s: "Lo que hay por hacer y cómo va el Club" },
  miembros:     { t: "Miembros", s: "Gestión de la base de miembros" },
  aliados:      { t: "Aliados", s: "Establecimientos, fotos y descuentos" },
  planes:       { t: "Planes", s: "Precios y beneficios de cada membresía" },
  profesionales:{ t: "Profesionales", s: "Asesores jurídicos, psicológicos y contables" },
  viajes:       { t: "Viajes Uber", s: "Historial de viajes aplicados por conductores del Club — anular o corregir" },
  tienda:       { t: "Tienda del Club", s: "Productos que vende el Club directamente, con envío gestionado" },
  contenido:    { t: "Contenido", s: "Imágenes, videos y publicaciones de la web" },
  programas:    { t: "Programas sociales", s: "Programas, fundaciones, eventos y voluntarios" },
  educacion:    { t: "Educación", s: "Talleres presenciales gratuitos para todos los miembros" },
  sorteos:      { t: "Sorteos", s: "Registra ganadores y valida la entrega de los premios" },
  ventas:       { t: "Ventas", s: "Historial de transacciones y proyecciones" },
  suscripciones:{ t: "Suscripciones", s: "Renovaciones y cobros automáticos" },
  contabilidad: { t: "Contabilidad", s: "Ingresos, gastos y balance del Club" },
  agente:       { t: "WhatsApp", s: "Bandeja de conversaciones y difusión masiva" },
  preguntas:    { t: "Formulario de bienvenida", s: "Preguntas que se le hacen al miembro nuevo tras pagar" },
  config:       { t: "Configuración", s: "Ajustes generales de la plataforma" },
};

/* ============================================================
   RENDER: DASHBOARD
   ============================================================ */
function renderDashboard() {
  $("#p-dashboard").innerHTML = `<div style="text-align:center;padding:60px 20px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div>`;
  window.cargarDashboardReal?.();
}
function renderBandeja() {
  $("#p-bandeja").innerHTML = `<div style="text-align:center;padding:60px 20px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div>`;
  window.cargarBandejaReal?.();
}
function metric(icon, num, lbl, sub, chip, dir) {
  return `<div class="ad-metric">
    <div class="ad-metric__top"><span class="ad-metric__ic">${ic(icon)}</span>${chip ? `<span class="ad-metric__chip ${dir}">${ic(dir === "up" ? "trending-up" : "trending-down")} ${chip}</span>` : ""}</div>
    <div class="ad-metric__num">${num}</div><div class="ad-metric__lbl">${lbl}</div><div class="ad-metric__sub">${sub}</div>
  </div>`;
}
window.metric = metric;

/* ============================================================
   RENDER: MIEMBROS
   ============================================================ */
let miembroTab = "todos", miembroQ = "";
function renderMiembros() {
  $("#p-miembros").innerHTML = `
    <div class="ad-card" style="margin-bottom:20px">
      <div class="ad-card__head"><div><div class="ad-card__title">Miembros por plan</div><div class="ad-card__sub">Distribución actual de la base</div></div></div>
      <div class="ad-chart" id="m-chart" style="height:150px"></div>
    </div>
    <details class="ad-card" style="margin-bottom:20px">
      <summary class="ad-card__head" style="cursor:pointer;list-style:none">
        <div><div class="ad-card__title">Miembros por categoría de interés</div><div class="ad-card__sub">Según lo que respondieron en el Formulario de bienvenida</div></div>
        <i data-lucide="chevron-down" class="ad-card__chev" style="width:18px;height:18px;flex:none"></i>
      </summary>
      <div id="m-cats-breakdown"></div>
    </details>
    <div class="ad-toolbar">
      <div class="ad-tabs" id="m-tabs">
        ${["todos", "gratis", "basica", "premium", "inactivos"].map(t => `<button class="ad-tab ${t === miembroTab ? "is-on" : ""}" data-tab="${t}">${{ todos: "Todos", gratis: "Gratis", basica: "Básico", premium: "Premium", inactivos: "Inactivos" }[t]}</button>`).join("")}
      </div>
      <div class="ad-search-in"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><input id="m-search" placeholder="Buscar por nombre o número…" autocomplete="off"></div>
      <div class="ad-spacer"></div>
      <button class="ad-btn" id="m-csv">${ic("download")} Exportar CSV</button>
      <button class="ad-btn ad-btn--wa" id="m-wa">${ic("message-circle")} WhatsApp masivo</button>
    </div>
    <div class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th>Miembro</th><th>Plan</th><th>Estado</th><th style="text-align:right">Referidos</th><th style="text-align:right">Ahorro total</th></tr></thead>
        <tbody id="m-body"></tbody>
      </table>
    </div>`;
  window.cargarMiembrosReal?.(miembroTab, miembroQ);
  window.cargarCategoriasInteresBreakdown?.();
  if (window.lucide) lucide.createIcons();
}

/* ============================================================
   RENDER: SORTEOS
   ============================================================ */
function renderSorteos() {
  $("#p-sorteos").innerHTML = `
    <div class="ad-toolbar">
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="ad-btn" data-sorteo-filtro="todos">Todos</button>
        <button class="ad-btn" data-sorteo-filtro="pendientes">Por entregar</button>
        <button class="ad-btn" data-sorteo-filtro="entregados">Entregados</button>
      </div>
      <div class="ad-spacer"></div>
      <button class="ad-btn ad-btn--verde" id="sorteo-add">${ic("plus")} Registrar ganador</button>
    </div>
    <div class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th>Sorteo / Premio</th><th>Ganador</th><th>Fecha del sorteo</th><th style="text-align:right">Entrega</th></tr></thead>
        <tbody id="sorteos-body"><tr><td colspan="4" style="text-align:center;padding:40px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
      </table>
    </div>`;
  if (window.lucide) lucide.createIcons();
  window.cargarSorteosAdmin?.();
}
window.renderSorteos = renderSorteos;

/* ============================================================
   RENDER: TIENDA
   ============================================================ */
function renderTienda() {
  $("#p-tienda").innerHTML = `
    <div class="ad-tabs" id="tienda-tabs" style="margin-bottom:20px;width:fit-content">
      <button class="ad-tab is-on" data-tiendatab="club" data-is-tab>Tienda del Club</button>
      <button class="ad-tab" data-tiendatab="pedidos" data-is-tab>Pedidos</button>
      <button class="ad-tab" data-tiendatab="aliados" data-is-tab>Tiendas de aliados</button>
    </div>
    <div id="tiendatab-club">
      <div class="ad-metrics" id="tienda-metrics" style="margin-bottom:20px;grid-template-columns:repeat(3,1fr)"></div>
      <div style="display:flex;gap:12px;margin-bottom:20px">
        <button class="ad-btn ad-btn--verde" id="cat-add">${ic("folder-plus")} Nueva categoría</button>
        <button class="ad-btn ad-btn--verde" id="prod-add">${ic("plus")} Agregar producto</button>
      </div>
      <details class="ad-card" style="margin-bottom:20px">
        <summary class="ad-card__head" style="cursor:pointer;list-style:none">
          <div class="ad-card__title">Categorías</div>
          <i data-lucide="chevron-down" class="ad-card__chev" style="width:18px;height:18px;flex:none"></i>
        </summary>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead><tr><th>Nombre</th><th>Productos</th><th style="text-align:right">Estado</th></tr></thead>
            <tbody id="cats-body"><tr><td colspan="3" style="text-align:center;padding:30px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
          </table>
        </div>
      </details>
      <div class="ad-card">
        <div class="ad-card__head"><div class="ad-card__title">Productos</div></div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>Precio miembro</th><th style="text-align:right">Estado</th></tr></thead>
            <tbody id="prods-body"><tr><td colspan="5" style="text-align:center;padding:30px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
          </table>
        </div>
      </div>
    </div>
    <div id="tiendatab-pedidos" style="display:none">
      <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap" id="pc-filtros">
        ${[['todos','Todos'],['pendiente_pago','Pendientes de pago'],['pagado','Pagados'],['pedido_proveedor','Pedidos al proveedor'],['en_transito','En tránsito'],['aduana','Aduana'],['entregado','Entregados'],['cancelado','Cancelados']].map(([val,lbl])=>
          `<button class="ad-btn" data-pc-filtro="${val}" style="font-size:14px">${lbl}</button>`
        ).join('')}
      </div>
      <div class="ad-table-wrap">
        <table class="ad-table">
          <thead><tr><th>Producto</th><th>Miembro</th><th>Envío</th><th>Monto</th><th>Estado</th><th style="text-align:right">Acción</th></tr></thead>
          <tbody id="pc-body"><tr><td colspan="6" style="text-align:center;padding:30px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
        </table>
      </div>
    </div>
    <div id="tiendatab-aliados" style="display:none">
      <div class="ad-card" style="margin-bottom:20px">
        <div class="ad-card__head"><div class="ad-card__title">Productos pendientes de aprobación</div></div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead><tr><th>Producto</th><th>Tienda</th><th>Precio</th><th style="text-align:right">Acción</th></tr></thead>
            <tbody id="prodal-pend-body"><tr><td colspan="4" style="text-align:center;padding:30px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
          </table>
        </div>
      </div>
      <div class="ad-card">
        <div class="ad-card__head"><div class="ad-card__title">Tiendas de aliados activas</div></div>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead><tr><th>Tienda</th><th>Aliado</th><th>Productos</th><th>Pedidos</th><th style="text-align:right">Ventas confirmadas</th></tr></thead>
            <tbody id="tiendas-aliados-body"><tr><td colspan="5" style="text-align:center;padding:30px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></td></tr></tbody>
          </table>
        </div>
      </div>
    </div>`;
  if (window.lucide) lucide.createIcons();
  window.cargarTiendaAdmin?.();
  $$("[data-tiendatab]").forEach(b => b.addEventListener("click", () => {
    const tab = b.dataset.tiendatab;
    $$("[data-tiendatab]").forEach(x => x.classList.toggle("is-on", x === b));
    $("#tiendatab-club").style.display = tab === "club" ? "" : "none";
    $("#tiendatab-pedidos").style.display = tab === "pedidos" ? "" : "none";
    $("#tiendatab-aliados").style.display = tab === "aliados" ? "" : "none";
    if (tab === "pedidos") window.cargarPedidosClubAdmin?.();
    if (tab === "aliados") window.cargarTiendasAliados?.();
  }));
}
window.renderTienda = renderTienda;

/* ============================================================
   RENDER: CONTENIDO
   ============================================================ */
function renderContenido() {
  $("#p-contenido").innerHTML = `
    <div class="ad-drop" id="ad-drop">
      <div class="ad-drop__ic">${ic("upload-cloud")}</div>
      <h3>Arrastra tus archivos aquí</h3>
      <p>O haz clic para seleccionar imágenes y videos</p>
      <div class="ad-drop__hint">JPG · PNG · MP4 — máximo 50 MB · se reflejan en tiempo real en la web pública</div>
    </div>
    <div class="ad-card__head" style="margin-bottom:16px"><div class="ad-card__title">Contenido publicado</div><div class="ad-card__sub">${ADM_CONTENIDO.length} piezas</div></div>
    <div class="ad-gallery" id="ad-gallery">
      ${ADM_CONTENIDO.map((c, i) => `
        <div class="ad-asset" data-asset="${i}">
          <div class="ad-asset__thumb"><span class="ad-asset__type">${c.tipo}</span>${ic(c.icon)}</div>
          <div class="ad-asset__body">
            <div><div class="ad-asset__name">${c.nombre}</div><div class="ad-asset__date">${c.fecha}</div></div>
            <button class="ad-asset__del" data-del="${i}" title="Eliminar">${ic("trash-2")}</button>
          </div>
        </div>`).join("")}
    </div>`;
  if (window.lucide) lucide.createIcons();
}

/* ============================================================
   RENDER: EDUCACIÓN
   ============================================================ */
function renderEducacion() {
  $("#p-educacion").innerHTML = `
    <div class="ad-tabs" style="margin-bottom:20px;width:fit-content">
      <button class="ad-tab is-on" data-edutab="eventos" data-is-tab>Eventos</button>
      <button class="ad-tab" data-edutab="facilitadores" data-is-tab>Facilitadores</button>
      <button class="ad-tab" data-edutab="categorias" data-is-tab>Categorías</button>
    </div>
    <div id="edutab-eventos"><div style="text-align:center;padding:40px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div></div>
    <div id="edutab-facilitadores" style="display:none"><div style="text-align:center;padding:40px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div></div>
    <div id="edutab-categorias" style="display:none"><div style="text-align:center;padding:40px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div></div>`;
  if (window.lucide) lucide.createIcons();
  window.cargarEventosEducacionAdmin?.();
  $$("[data-edutab]").forEach(b => b.addEventListener("click", () => {
    const tab = b.dataset.edutab;
    $$("[data-edutab]").forEach(x => x.classList.toggle("is-on", x === b));
    $("#edutab-eventos").style.display = tab === "eventos" ? "" : "none";
    $("#edutab-facilitadores").style.display = tab === "facilitadores" ? "" : "none";
    $("#edutab-categorias").style.display = tab === "categorias" ? "" : "none";
    if (tab === "facilitadores") window.cargarFacilitadoresAdmin?.();
    if (tab === "categorias") window.cargarCategoriasEducacionAdmin?.();
  }));
}
window.renderEducacion = renderEducacion;

/* ============================================================
   RENDER: VENTAS
   ============================================================ */
function renderVentas() {
  $("#p-ventas").innerHTML = `<div style="text-align:center;padding:60px 20px"><span class="brand-loader"><img src="icon-club.png" alt=""></span></div>`;
  window.cargarVentasReal?.();
}

/* ============================================================
   RENDER: SUSCRIPCIONES
   ============================================================ */
const COBRO = { auto: { c: "activo", t: "Automático" }, pend: { c: "pend", t: "Pendiente" }, fallido: { c: "fallido", t: "Fallido" } };
function renderSuscripciones() {
  const s = ADM_SUSC_METRICAS;
  $("#p-suscripciones").innerHTML = `
    <div class="ad-metrics">
      ${metric("badge-check", nf.format(s.activas), "Suscripciones activas", "", "", "up").replace(/<span class="ad-metric__chip up">.*?<\/span>/, "")}
      ${metric("clock", s.vencen, "Vencen esta semana", "requieren recordatorio", "", "up").replace(/<span class="ad-metric__chip up">.*?<\/span>/, "")}
      ${metric("x-circle", s.canceladas, "Canceladas", "este mes", "", "up").replace(/<span class="ad-metric__chip up">.*?<\/span>/, "")}
      ${metric("repeat", s.renovacion, "Tasa de renovación", "", "", "up").replace(/<span class="ad-metric__chip up">.*?<\/span>/, "")}
    </div>
    <div class="ad-toolbar"><div class="ad-card__title">Próximas renovaciones</div><div class="ad-spacer"></div><button class="ad-btn ad-btn--wa" id="s-rem">${ic("bell")} Enviar recordatorios</button></div>
    <div class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th>Miembro</th><th>Plan</th><th>Renueva</th><th style="text-align:right">Cobro automático</th></tr></thead>
        <tbody>
          ${ADM_RENOVACIONES.length ? ADM_RENOVACIONES.map(r => `
            <tr>
              <td><div class="ad-cell-user"><span class="ad-av">${ini(r.nombre)}</span><div><div class="ad-cell-user__name">${r.nombre}</div><div class="ad-table__num">#${r.num}</div></div></div></td>
              <td><span class="ad-pill ${r.plan}"><span class="d"></span>${planLbl(r.plan)}</span></td>
              <td><span class="ad-table__num">${r.fecha}</span></td>
              <td style="text-align:right"><span class="ad-pill ${COBRO[r.cobro].c}"><span class="d"></span>${COBRO[r.cobro].t}</span></td>
            </tr>`).join("") : `<tr><td colspan="4" style="text-align:center;padding:30px;color:var(--txt-40)">Este panel todavía no está conectado a datos reales</td></tr>`}
        </tbody>
      </table>
    </div>`;
  if (window.lucide) lucide.createIcons();
}

/* ============================================================
   RENDER: CONFIGURACIÓN
   ============================================================ */
function renderConfig() {
  const items = [
    { n: "Pagos por transferencia manual (Bre-B)", d: "El miembro sube su comprobante y el admin lo aprueba en Ventas", on: true },
    { n: "Mensajes de WhatsApp automáticos", d: "Bienvenida, resumen mensual y recordatorios de renovación", on: true },
    { n: "Sincronización con la web pública", d: "Los cambios en aliados y programas se reflejan en tiempo real", on: true },
    { n: "Notificaciones al panel", d: "Avisos de nuevos miembros, pagos y descuentos aplicados", on: true },
    { n: "Modo mantenimiento de la web", d: "Muestra una página de 'volvemos pronto' a los visitantes", on: false },
  ];
  $("#p-config").innerHTML = `
    <div style="font-size:17px;font-weight:700;color:var(--txt);margin-bottom:10px">Notificaciones del equipo</div>
    <div class="ad-set" style="margin-bottom:24px">
      <div class="ad-set__row" style="flex-direction:column;align-items:stretch;gap:10px">
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">WhatsApp para avisos del Agente (postulaciones, escalamientos a humano, etc.)</label>
          <input id="cfg-num-admin" type="tel" placeholder="3001234567" style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <span style="font-size:13px;color:var(--txt-40)">A este número le llegan los avisos automáticos (por ejemplo cuando el Agente de WhatsApp detecta que alguien necesita hablar con una persona real).</span>
        <button class="ad-btn ad-btn--verde" id="cfg-num-save" style="align-self:flex-start">${ic("check")} Guardar número</button>
      </div>
    </div>
    <div style="font-size:17px;font-weight:700;color:var(--txt);margin-bottom:10px">Servicio de transporte (Uber moto / carro)</div>
    <div class="ad-set" style="margin-bottom:24px">
      <div class="ad-set__row" style="flex-direction:column;align-items:stretch;gap:10px">
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">Link del grupo de WhatsApp — Moto</label>
          <input id="cfg-grupo-moto" type="url" placeholder="https://chat.whatsapp.com/..." style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">Link del grupo de WhatsApp — Carro</label>
          <input id="cfg-grupo-carro" type="url" placeholder="https://chat.whatsapp.com/..." style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <span style="font-size:13px;color:var(--txt-40)">El Agente de WhatsApp le comparte este link al miembro cuando pide un viaje. Si lo dejas vacío, el Agente le avisa que el servicio aún no está disponible.</span>
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">Descuento Uber del Club (%)</label>
          <input id="cfg-uber-pct" type="number" min="1" max="100" placeholder="10" style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <span style="font-size:13px;color:var(--txt-40)">Porcentaje de descuento que recibe el miembro en cada viaje. Los viajes ya registrados no cambian -- solo afecta a los nuevos.</span>
        <button class="ad-btn ad-btn--verde" id="cfg-grupo-save" style="align-self:flex-start">${ic("check")} Guardar cambios</button>
      </div>
    </div>
    <div class="ad-set">
      ${items.map((it, i) => `
        <div class="ad-set__row">
          <div><div class="ad-set__name">${it.n}</div><div class="ad-set__desc">${it.d}</div></div>
          <div class="ad-toggle ${it.on ? "is-on" : ""}" data-toggle="${i}"></div>
        </div>`).join("")}
    </div>
    <div class="ad-toolbar"><div class="ad-spacer"></div><button class="ad-btn ad-btn--verde" id="cfg-save">${ic("check")} Guardar cambios</button></div>
    <div style="font-size:17px;font-weight:700;color:var(--txt);margin:28px 0 10px">Cuenta de Admin</div>
    <div class="ad-set">
      <div class="ad-set__row" style="flex-direction:column;align-items:stretch;gap:10px">
        <span style="font-size:13px;color:var(--txt-40)">Por seguridad, la contraseña actual no se puede ver -- solo se puede cambiar por una nueva.</span>
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">Nueva contraseña</label>
          <input id="cfg-pass-nueva" type="password" placeholder="Mínimo 8 caracteres" autocomplete="new-password" style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <div>
          <label style="font-size:14px;color:var(--txt-40);display:block;margin-bottom:5px">Repetir nueva contraseña</label>
          <input id="cfg-pass-repetir" type="password" placeholder="Repite la contraseña" autocomplete="new-password" style="width:100%;padding:10px 12px;border-radius:8px;border:1px solid var(--line-2);background:#fff;color:var(--txt);font-size:15px">
        </div>
        <button class="ad-btn ad-btn--verde" id="cfg-pass-save" style="align-self:flex-start">${ic("key")} Cambiar contraseña</button>
      </div>
    </div>`;
  window.cargarConfigTransporte?.();
  if (window.lucide) lucide.createIcons();
}

/* ============================================================
   MÓDULO 7 — AGENTE DE WHATSAPP (bandeja del admin, datos reales)
   ============================================================ */
function renderAgente() {
  $("#p-agente").innerHTML = `
    <div class="ad-toolbar">
      <div class="ad-card__title" id="ag-title">Conversaciones</div>
      <div class="ad-spacer"></div>
      <button class="ad-btn" id="ag-broadcast-push">${ic("bell")} Difusión push</button>
      <button class="ad-btn ad-btn--verde" id="ag-broadcast">${ic("megaphone")} Difusión masiva</button>
    </div>
    <div class="ad-metrics" id="ag-stats" style="margin-bottom:18px"></div>
    <div class="ag-wrap" id="ag-wrap">
      <div class="ag-list">
        <div class="ag-list__top">
          <div class="ag-list__title"><h3>Bandeja</h3><span class="n" id="ag-pend-n"></span></div>
          <div class="ag-search-mini">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input id="ag-search" placeholder="Buscar conversación…" autocomplete="off">
          </div>
        </div>
        <ul class="ag-convs" id="ag-convs"><li style="padding:30px;text-align:center"><span class="brand-loader"><img src="icon-club.png" alt=""></span></li></ul>
      </div>
      <div class="ag-thread" id="ag-thread"></div>
    </div>`;
  if (window.lucide) lucide.createIcons();
  window.cargarAgenteReal?.();
}

function updateAgCount() { window.actualizarAgCountReal?.(); }

window.ADM_WA_PLANTILLAS = ADM_WA_PLANTILLAS;

/* ============================================================
   MODAL DE MIEMBRO
   ============================================================ */
function cerrarModal() { $("#ad-modal-ov").classList.remove("is-open"); desbloquearScroll(); }

/* ---------- TOAST ---------- */
let toastT;
function toast(msg) {
  const t = $("#ad-toast");
  t.innerHTML = ic("check") + `<span>${msg}</span>`;
  if (window.lucide) lucide.createIcons();
  t.classList.add("is-show");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("is-show"), 3200);
}

/* ============================================================
   NAVEGACIÓN
   ============================================================ */
const RENDERED = {};
function irPanel(panel) {
  $$(".ad-panel").forEach(p => p.classList.toggle("is-active", p.id === "p-" + panel));
  $$(".ad-link[data-panel], .ad-barra [data-panel]").forEach(l => l.classList.toggle("is-active", l.dataset.panel === panel));
  const mas = $("#ad-mas"), enMas = !!mas?.querySelector(`[data-panel="${panel}"]`);
  if (enMas) mas.open = true;
  // En el celular, las secciones que no están en la barra viven en "Más".
  $("#ad-barra-mas")?.classList.toggle("is-active", !$(`.ad-barra [data-panel="${panel}"]`));
  $("#ad-h1").textContent = PANELES[panel].t;
  $("#ad-sub").textContent = PANELES[panel].s;
  if ($("#admin").classList.contains("menu-open")) { $("#admin").classList.remove("menu-open"); desbloquearScroll(); }
  if (!RENDERED[panel]) {
    // window.X (no la variable local sin prefijo) para las funciones que vive en el
    // script inline de Admin.html: ese script es type="module" y puede tardar un
    // instante en terminar de cargar (importa supabase-js desde un CDN), y una
    // referencia sin prefijo a un nombre que todavia no existe en ningun lado
    // (ni local ni en window) lanza ReferenceError y rompe TODO irPanel -- incluidos
    // paneles que no tienen nada que ver, como pasó con Dashboard.
    const fn = ({ bandeja: renderBandeja, dashboard: renderDashboard, miembros: renderMiembros, aliados: window.renderAliados, planes: window.renderPlanes, profesionales: window.renderProfesionales, viajes: window.renderViajesUber, tienda: renderTienda, contenido: renderContenido, programas: window.renderProgramas, educacion: renderEducacion, sorteos: renderSorteos, ventas: renderVentas, suscripciones: renderSuscripciones, contabilidad: window.renderContabilidad, config: renderConfig, agente: renderAgente, preguntas: window.renderPreguntas })[panel];
    if (fn) { fn(); RENDERED[panel] = true; }
  } else if (panel === "dashboard") window.cargarDashboardReal?.();   // al volver, los pendientes ya cambiaron
  else if (panel === "bandeja") window.cargarBandejaReal?.();
  if (window.lucide) lucide.createIcons();
  $(".ad-main")?.scrollTo?.({ top: 0 });
  window.scrollTo({ top: 0 });
}

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener("DOMContentLoaded", () => {
  // Fecha actual
  $("#ad-date").textContent = new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  irPanel("dashboard");
  updateAgCount();
  window.cargarBandejaReal?.();
  RENDERED.bandeja = true;

  // Nav
  $$(".ad-link[data-panel], .ad-barra [data-panel]").forEach(l => l.addEventListener("click", () => irPanel(l.dataset.panel)));
  $("#ad-barra-mas")?.addEventListener("click", () => { $("#ad-mas").open = true; $("#ad-burger").click(); });
  $("#ad-burger")?.addEventListener("click", () => {
    const abierto = $("#admin").classList.toggle("menu-open");
    if (abierto) bloquearScroll(); else desbloquearScroll();
  });
  $("#ad-backdrop")?.addEventListener("click", () => { $("#admin").classList.remove("menu-open"); desbloquearScroll(); });

  // Delegación global
  document.addEventListener("click", (e) => {
    const goto = e.target.closest("[data-goto]");
    if (goto) { irPanel(goto.dataset.goto); return; }

    const mTab = e.target.closest("[data-tab]");
    if (mTab) { miembroTab = mTab.dataset.tab; $$("#m-tabs .ad-tab").forEach(t => t.classList.toggle("is-on", t === mTab)); window.filtrarMiembrosReal?.(miembroTab, miembroQ); return; }

    const row = e.target.closest("tr[data-miembro]");
    if (row) { window.abrirMiembroReal?.(row.dataset.miembro); return; }

    // "Escribir por WhatsApp" del modal de miembro -- antes abría un wa.me
    // (mandaba desde el WhatsApp personal de quien esté en el panel); ahora
    // lleva directo al chat de ese número dentro de Agente WhatsApp, para
    // que el mensaje salga siempre desde el número oficial del Club.
    const irAgente = e.target.closest("[data-ir-agente]");
    if (irAgente) { cerrarModal(); irPanel("agente"); window.abrirConvReal?.(irAgente.dataset.irAgente); return; }

    // --- Agente WhatsApp ---
    const conv = e.target.closest("[data-conv]");
    if (conv) { window.abrirConvReal?.(conv.dataset.conv); return; }
    const tpl = e.target.closest("[data-tpl]");
    if (tpl) { const inp = $("#ag-input"); if (inp) { inp.value = ADM_WA_PLANTILLAS[tpl.dataset.tpl].txt; inp.focus(); inp.style.height = "auto"; inp.style.height = inp.scrollHeight + "px"; } return; }
    if (e.target.closest("#ag-send")) { window.enviarMsgReal?.(); return; }
    if (e.target.closest("#ag-attach-btn")) { $("#ag-attach-input")?.click(); return; }
    if (e.target.closest("#ag-attach-remove")) { window.agRemoveAttach?.(); return; }
    if (e.target.closest("#ag-mic-btn")) { window.agStartRecording?.(); return; }
    if (e.target.closest("#ag-rec-cancel")) { window.agCancelRecording?.(); return; }
    if (e.target.closest("#ag-rec-send")) { window.agSendRecording?.(); return; }
    if (e.target.closest("#ag-broadcast")) { window.abrirDifusionReal?.(); return; }
    if (e.target.closest("#ag-broadcast-push")) { window.abrirDifusionPush?.(); return; }
    const verM = e.target.closest("[data-ver-miembro]");
    if (verM) { window.abrirMiembroReal?.(verM.dataset.verMiembro); return; }
    const aud = e.target.closest("[data-aud]");
    if (aud) { $$(".ag-aud .ag-aud__opt").forEach(o => o.classList.toggle("is-on", o === aud)); return; }
    const bcTpl = e.target.closest("[data-bc-tpl]");
    if (bcTpl) { const m = $("#ag-bc-msg"); if (m) m.value = ADM_WA_PLANTILLAS[bcTpl.dataset.bcTpl].txt; return; }
    if (e.target.closest("#ag-bc-send")) {
      const sel = $(".ag-aud .ag-aud__opt.is-on");
      window.enviarDifusionReal?.(sel?.dataset.aud || "todos");
      return;
    }
    if (e.target.closest("#ag-bc-push-send")) {
      const sel = $(".ag-aud .ag-aud__opt.is-on");
      window.enviarDifusionPush?.(sel?.dataset.aud || "todos");
      return;
    }

    if (e.target.closest("#a-add")) { window.abrirAgregarAliado?.(); return; }
    if (e.target.closest("#prof-add")) { window.abrirAgregarProfesional?.(); return; }
    if (e.target.closest("#prof-guardar")) { cerrarModal(); toast("Profesional guardado · publicado en la web"); return; }
    if (e.target.closest("#modal-close") || e.target.id === "ad-modal-ov") { cerrarModal(); return; }
    if (e.target.closest("#aliado-guardar")) { cerrarModal(); toast("Aliado guardado · publicado en el directorio"); return; }
    if (e.target.closest("#m-csv")) { window.exportarMiembrosCSV?.(); return; }
    if (e.target.closest("#v-csv")) { toast("Exportando CSV…"); return; }
    if (e.target.closest("#m-wa")) { toast("Mensaje masivo programado por WhatsApp"); return; }
    if (e.target.closest("#s-rem")) { toast("Recordatorios enviados a los que vencen pronto"); return; }
    if (e.target.closest("#cfg-save")) { toast("Configuración guardada"); return; }

    const tog = e.target.closest("[data-toggle]");
    if (tog) { tog.classList.toggle("is-on"); return; }

    const del = e.target.closest("[data-del]");
    if (del) { del.closest(".ad-asset").remove(); toast("Contenido eliminado"); return; }

    const drop = e.target.closest("#ad-drop");
    if (drop) { toast("Selector de archivos abierto"); return; }
  });

  // Búsqueda + drag&drop (delegado en input/dragover)
  document.addEventListener("input", (e) => {
    if (e.target.id === "m-search") { miembroQ = e.target.value; window.filtrarMiembrosReal?.(miembroTab, miembroQ); }
    if (e.target.id === "a-search") { window.filtrarAliadosReal?.(e.target.value); }
    if (e.target.id === "ag-search") { window.filtrarConvsReal?.(e.target.value); }
    if (e.target.id === "ag-input") { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px"; }
  });

  // Adjuntar foto/video en el Agente WhatsApp
  document.addEventListener("change", (e) => {
    if (e.target.id === "ag-attach-input") { window.agAttachFile?.(e.target.files[0]); e.target.value = ""; }
  });

  // Enter para enviar mensaje del agente
  document.addEventListener("keydown", (e) => {
    if (e.target.id === "ag-input" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); window.enviarMsgReal?.(); }
  });
  document.addEventListener("dragover", (e) => { const d = e.target.closest("#ad-drop"); if (d) { e.preventDefault(); d.classList.add("is-over"); } });
  document.addEventListener("dragleave", (e) => { const d = e.target.closest("#ad-drop"); if (d) d.classList.remove("is-over"); });
  document.addEventListener("drop", (e) => { const d = e.target.closest("#ad-drop"); if (d) { e.preventDefault(); d.classList.remove("is-over"); toast("Archivo subido · se reflejará en la web"); } });

  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarModal(); });

  if (window.lucide) lucide.createIcons();
});
