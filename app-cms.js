/* ============================================================
   EL CLUB DE LA GENTE — CMS público
   Carga aliados, programas y anuncios desde Supabase
   ============================================================ */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const supabase = createClient(
  "https://egwaedadpqfwnbfosiao.supabase.co",
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnd2FlZGFkcHFmd25iZm9zaWFvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA3Njc2ODcsImV4cCI6MjA5NjM0MzY4N30.NrBPX8HhTcs_y-QG3o_GoEAednFc0TqUunkQe1dblT4"
);

const ic = (n) => `<i data-lucide="${n}"></i>`;
const ICON_WA = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="flex-shrink:0"><path d="M17.472 14.382c-.297-.149-1.758-.868-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.288.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12.004 2C6.486 2 2 6.486 2 12.004c0 2.123.666 4.09 1.804 5.714L2.5 22l4.418-1.265A9.955 9.955 0 0 0 12.004 22C17.522 22 22 17.514 22 12.004 22 6.486 17.522 2 12.004 2zm0 18.18a8.14 8.14 0 0 1-4.15-1.136l-.298-.177-3.11.89.903-3.03-.194-.31a8.15 8.15 0 0 1-1.25-4.413c0-4.5 3.66-8.157 8.1-8.157 4.44 0 8.09 3.656 8.09 8.157 0 4.5-3.65 8.176-8.09 8.176z"/></svg>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Igual que en directorio.js: la descripción del aliado viene con
// **negrilla** en formato markdown (la genera la IA así) -- esto la convierte
// en <strong> real y respeta los saltos de línea, en vez de mostrar los
// asteriscos tal cual.
const descHtml = (s) => esc(s ?? "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");

// Registra cada tarjeta nueva (ya insertada en el DOM) en el observer de
// entrada de app.js, UNA POR UNA -- antes dependían de que el contenedor
// completo del grid entrara/saliera de la pantalla como bloque (el
// contenedor también tenía .fade-up), y en listas cortas (ej. 2 vacantes
// de Bolsa de trabajo) ese contenedor rebotaba justo en el borde de la
// pantalla, escondiendo y mostrando TODAS las tarjetas juntas de golpe --
// eso era el parpadeo. Cada tarjeta ahora se vigila sola.
function observarTarjetasNuevas(contenedor) {
  if (!contenedor) return;
  contenedor.querySelectorAll('.fade-up, .img-pop').forEach((el) => window.observarEntrada?.(el));
}

/* Color por categoría -- mismo mapeo que directorio.js, para que el borde
   de cada tarjeta del carrusel combine con el color de su categoría. */
const COLORES_CAT = [
  [/odont/i, "#4FA8E0"], [/veterinar|mascota/i, "#F5B942"], [/turis/i, "#2FA76F"],
  [/canasta|fruver|mercado|supermercado/i, "#8BC53F"], [/ropa|moda|accesorio/i, "#9B6BD9"],
  [/helad/i, "#FF7AA8"], [/gastronom|comida|restaurante/i, "#DFA0B4"], [/cafeter/i, "#FF9F45"], [/barber/i, "#1E88A8"],
  [/bienestar|salud|spa/i, "#FF6B5C"], [/belleza|estetic/i, "#E85D9E"],
  [/educaci|tutor/i, "#5B6EE1"], [/deporte|gym/i, "#F4511E"], [/tecnolog/i, "#00BCD4"],
  [/regalo/i, "#EAB749"],
];
function colorCategoria(categoria) {
  const c = categoria || "";
  for (const [rx, color] of COLORES_CAT) if (rx.test(c)) return color;
  return "#0E8A3E";
}

/* Formato de pesos y texto del badge de descuento -- mismo cálculo que
   directorio.js (duplicado a propósito, cada archivo tiene su copia). */
const nf = new Intl.NumberFormat("es-CO");
const fmtCOP = (n) => "$" + nf.format(Math.max(0, Math.round(n || 0)));
function pctDerivada(p) {
  if (p.tipo !== "porcentaje") return null;
  if (p.descuento_pct) return p.descuento_pct;
  if (p.precio_normal && p.ahorro_fijo) return Math.round((p.ahorro_fijo / p.precio_normal) * 100);
  return null;
}
function badgePromo(p) {
  const pct = pctDerivada(p);
  if (p.tipo === "porcentaje") return pct != null ? `${pct}%` : "% dcto.";
  if (p.tipo === "2x1") return "2×1";
  if (p.tipo === "monto_fijo") return p.ahorro_fijo ? `-${fmtCOP(p.ahorro_fijo)}` : "Descuento";
  if (p.tipo === "precio_especial") return p.precio_descuento != null ? fmtCOP(p.precio_descuento) : "Precio especial";
  if (p.tipo === "regalo") return "🎁";
  return "Promo";
}

/* Sticker amarillo de vigencia de la tarjeta (PromoCard v2) -- combina la
   fecha de cierre ("Solo hasta X") con los días en que aplica la promo
   ("Lun-Vie" si son consecutivos, o "Lun/Mié/Vie" si no), duplicado a
   propósito (mismo patrón que directorio.js y Admin.html). */
const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS_ORDEN = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
const DIAS_CORTO = { lunes: "Lun", martes: "Mar", miercoles: "Mié", jueves: "Jue", viernes: "Vie", sabado: "Sáb", domingo: "Dom" };
function textoDiasAplica(dias) {
  if (!Array.isArray(dias) || !dias.length || dias.length >= 7) return "";
  const ordenados = DIAS_ORDEN.filter(d => dias.includes(d));
  const idxs = ordenados.map(d => DIAS_ORDEN.indexOf(d));
  const contiguo = idxs.length > 1 && idxs.every((v, i) => i === 0 || v === idxs[i - 1] + 1);
  if (contiguo) return `${DIAS_CORTO[ordenados[0]]}-${DIAS_CORTO[ordenados[ordenados.length - 1]]}`;
  return ordenados.map(d => DIAS_CORTO[d]).join("/");
}
// Si hay fecha Y días, el sticker queda de 2 líneas ("Solo hasta X" arriba,
// los días abajo); si solo hay uno de los dos, una sola línea con "Solo"
// adelante en cualquier caso.
function vigenciaHtml(p) {
  const fechaTxt = p.fecha_fin ? (() => {
    const f = new Date(p.fecha_fin + "T00:00:00");
    return `Solo hasta ${f.getDate()} de ${MES_CORTO[f.getMonth()]}`;
  })() : "";
  const diasTxt = textoDiasAplica(p.dias_aplica);
  if (!fechaTxt && !diasTxt) return "";
  if (fechaTxt && diasTxt) return `<span class="pm-vigencia"><span class="pm-vigencia__l1">${esc(fechaTxt)}</span><span class="pm-vigencia__l2">${esc(diasTxt)}</span></span>`;
  return `<span class="pm-vigencia">${esc(fechaTxt || `Solo ${diasTxt}`)}</span>`;
}
// Mismo sticker que vigenciaHtml, para la condición "compra mínima" que ya
// existía en el dato (p.monto_minimo) pero nunca se mostraba en ningún lado.
function minimoHtml(p) {
  if (!p.monto_minimo) return "";
  return `<span class="pm-vigencia">Desde ${fmtCOP(p.monto_minimo)}</span>`;
}
/* ---------- Tarjeta de promoción (PromoCard v2) ----------
   Carrusel de hasta 4 fotos/video (quieto hasta el primer click, luego
   rota cada 3s y deja correr el video completo antes de avanzar),
   ClubCard de ticket con el % dinámico, y color de fondo por categoría.
   Compartida entre el carrusel de la portada y la ficha del aliado en el
   Directorio (duplicada a propósito -- cada archivo tiene su copia). */
function esMediaVideo(url) {
  return /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url || "");
}
// Agrupa las fotos/videos en páginas del carrusel: dos fotos seguidas
// comparten página (una al lado de la otra), para no dejar fondo vacío a
// los lados de una foto vertical. Un video SIEMPRE va solo en su propia
// página (nunca se empareja) -- corta cualquier racha de fotos pendiente
// apenas aparece uno.
function agruparMediosParaPaginas(urls) {
  const grupos = [];
  let fotosPendientes = [];
  const soltarFotos = () => {
    while (fotosPendientes.length >= 2) grupos.push(fotosPendientes.splice(0, 2));
    if (fotosPendientes.length === 1) grupos.push(fotosPendientes.splice(0, 1));
  };
  urls.forEach(url => {
    if (esMediaVideo(url)) { soltarFotos(); grupos.push([url]); }
    else fotosPendientes.push(url);
  });
  soltarFotos();
  return grupos;
}
function mediaPageHtml(grupo) {
  if (grupo.length === 2) {
    return `<div class="pm-page pm-page--media-par">${grupo.map(url => `<div class="pm-page__mitad"><img src="${url}" alt="" loading="lazy"></div>`).join("")}</div>`;
  }
  const url = grupo[0];
  return esMediaVideo(url)
    ? `<div class="pm-page pm-page--media"><video src="${url}" muted playsinline preload="metadata" loop></video></div>`
    : `<div class="pm-page pm-page--media"><img src="${url}" alt="" loading="lazy"></div>`;
}
function promoCardHtml(p, al) {
  const cc = colorCategoria(al?.categoria);
  const medios = (Array.isArray(p.fotos_urls) && p.fotos_urls.length ? p.fotos_urls : (p.foto_url ? [p.foto_url] : [])).slice(0, 4);
  const primerMedia = medios[0];
  const thumbHtml = primerMedia
    ? (esMediaVideo(primerMedia)
        ? `<video src="${primerMedia}" muted playsinline preload="metadata"></video>`
        : `<img src="${primerMedia}" alt="" loading="lazy">`)
    : `<div class="pm-thumb__ph">${ic("image")}</div>`;
  // Arranca en el índice 1, no 0 -- la foto en el índice 0 ya se ve como
  // miniatura en la página de info (arriba); repetirla acá hacía que al
  // deslizar por primera vez se viera "la misma foto dos veces seguidas".
  const mediosExtra = medios.slice(1);
  const gruposExtra = agruparMediosParaPaginas(mediosExtra);
  const mediaPagesHtml = gruposExtra.map(mediaPageHtml).join("");
  const totalPaginas = 1 + gruposExtra.length;
  const dotsHtml = totalPaginas > 1
    ? `<div class="pm-pager__dots">${Array.from({ length: totalPaginas }).map((_, i) => `<span class="${i === 0 ? "is-on" : ""}"></span>`).join("")}</div>`
    : "";
  // Esta tarjeta vive en la portada pública (visitantes sin cuenta) -- es
  // solo vitrina para mostrar el tipo de promos que hay, NUNCA debe dar
  // acceso directo a reclamarla (eso es exclusivo de miembros, dentro del
  // Directorio). Por eso el CTA siempre invita a hacerse miembro, nunca es
  // un link real de WhatsApp.
  const ctaHtml = `<a class="pm-wa-lock" href="#membresias">${ic("lock")}Hazte miembro</a>`;
  return `
  <div class="pm-card" style="--pm-cc:${cc}">
    <div class="pm-pager" data-pm-carrusel aria-label="Desliza para ver fotos y videos de la promoción">
      <div class="pm-pager__track">
        <div class="pm-page pm-page--info">
          <div class="pm-info">
            <div class="pm-info__top">
              <div class="pm-info__aliado">
                <div class="pm-info__logo">${al?.imagen_url ? `<img src="${al.imagen_url}" alt="">` : ""}</div>
                <span class="pm-info__nombre">${esc(al?.nombre || "")}</span>
              </div>
            </div>
            <h3 class="pm-titulo">${esc(p.titulo || "Promoción")}</h3>
            <span class="pm-tipo">${p.tipo === "porcentaje" && p.pct_hasta ? `<span class="pm-tipo__pre">Hasta</span>` : ""}${esc(badgePromo(p))}${p.tipo === "porcentaje" ? `<span class="pm-tipo__dto">OFF</span>` : ""}</span>
            ${vigenciaHtml(p)}
            ${minimoHtml(p)}
            <button type="button" class="pm-vermas" data-pm-vermas>Ver más ${ic("chevron-right")}</button>
            <button type="button" class="pm-condiciones" data-pm-condiciones>Términos y condiciones</button>
            ${p.condiciones ? `<p class="pm-condiciones-txt" hidden>${esc(p.condiciones)}</p>` : ""}
            <div class="pm-desc" data-pm-desc hidden>
              ${p.descripcion ? `<p class="pm-desc__txt">${descHtml(p.descripcion)}</p>` : ""}
              ${ctaHtml}
            </div>
          </div>
          <div class="pm-thumb"><div class="pm-thumb__inner">${thumbHtml}</div></div>
        </div>
        ${mediaPagesHtml}
      </div>
      ${dotsHtml}
    </div>
    <div class="pm-club-mark"><img src="icon-club-isotipo.png" alt="El Club de la Gente"></div>
  </div>`;
}
// Paginador de la tarjeta entera -- página 1 es la info + foto chica de
// referencia, y hay una página más por cada foto/video, a pantalla
// completa. Solo se mueve arrastrando (dedo o mouse), sin autoplay.
// stopPropagation en cada evento es clave: esta tarjeta vive dentro de
// otro carrusel (tarjeta a tarjeta, de la portada), y sin esto el
// arrastre movía a los dos a la vez.
function initPmCarrusel(root) {
  const pages = [...root.querySelectorAll(".pm-page")];
  if (pages.length <= 1) return;
  const dots = [...root.querySelectorAll(".pm-pager__dots span")];
  const track = root.querySelector(".pm-pager__track");
  let idx = 0, arrastrando = false, startX = 0, deltaX = 0;

  function mostrar(i, animar) {
    idx = Math.max(0, Math.min(pages.length - 1, i));
    track.style.transition = animar ? "transform .35s cubic-bezier(.65,0,.35,1)" : "none";
    track.style.transform = `translateX(calc(-${idx * 100}% + ${arrastrando ? deltaX : 0}px))`;
    dots.forEach((d, di) => d.classList.toggle("is-on", di === idx));
    pages.forEach((pg, pi) => {
      const v = pg.querySelector(":scope > video");
      if (!v) return;
      if (pi === idx) { v.currentTime = 0; v.play().catch(() => {}); }
      else v.pause();
    });
  }
  function iniciar(clientX, e) { e.stopPropagation(); arrastrando = true; startX = clientX; deltaX = 0; }
  function mover(clientX, e) { if (!arrastrando) return; e.stopPropagation(); deltaX = clientX - startX; mostrar(idx, false); }
  function soltar(e) {
    if (!arrastrando) return;
    e?.stopPropagation();
    const umbral = root.offsetWidth * 0.18;
    if (deltaX < -umbral && idx < pages.length - 1) idx += 1;
    else if (deltaX > umbral && idx > 0) idx -= 1;
    arrastrando = false;
    deltaX = 0;
    mostrar(idx, true);
  }
  // mousemove/mouseup van en window (el mouse puede salirse de la tarjeta
  // mientras se arrastra), pero solo mientras dura el arrastre -- antes
  // quedaban pegados ahí para siempre cada vez que este carrusel se volvía a
  // armar (cargarCarruselPromos se puede volver a llamar), sumando un
  // listener más escuchando TODO el mouse de la página en cada ocasión.
  function moverMouse(e) { mover(e.clientX, e); }
  function soltarMouse(e) {
    window.removeEventListener("mousemove", moverMouse);
    window.removeEventListener("mouseup", soltarMouse);
    soltar(e);
  }

  root.addEventListener("touchstart", (e) => iniciar(e.touches[0].clientX, e), { passive: true });
  root.addEventListener("touchmove", (e) => mover(e.touches[0].clientX, e), { passive: true });
  root.addEventListener("touchend", (e) => soltar(e), { passive: true });
  root.addEventListener("mousedown", (e) => {
    iniciar(e.clientX, e);
    e.preventDefault();
    window.addEventListener("mousemove", moverMouse);
    window.addEventListener("mouseup", soltarMouse);
  });

  mostrar(0, false);
}
// Mide si el título de la promo quedó en 2 líneas (ya insertada en el DOM,
// con el layout calculado) y le agrega a la tarjeta la clase que achica
// el título y el % en conjunto -- duplicado a propósito (mismo patrón que
// directorio.js y Admin.html). OJO: usa offsetHeight, NO scrollHeight --
// con -webkit-line-clamp, Safari/iOS reporta scrollHeight como si el
// título no estuviera recortado (más alto de lo que en verdad se ve), así
// que títulos de 1 sola línea activaban el achique por error.
function ajustarArmoniaPromoCard(card) {
  const titulo = card.querySelector(".pm-titulo");
  if (!titulo) return;
  const altoLinea = parseFloat(getComputedStyle(titulo).lineHeight) || 21;
  card.classList.toggle("pm-card--titulo-largo", titulo.offsetHeight > altoLinea * 1.5);
}

/* ---------- Aliados ---------- */
async function cargarAliadosPub() {
  const { data, error } = await supabase
    .from('aliados_publico')
    .select('*')
    .eq('contaclub_standalone', false)
    .order('created_at', { ascending: true });

  if (error || !data?.length) return;

  const grid = document.querySelector('#aliados-grid, .aliados__grid');
  if (!grid) return;

  grid.innerHTML = data.map((a, i) => `
    <article class="aliado fade-up" data-aliado="${i}" style="--delay:${i * 110}ms">
      <div class="aliado__img">
        ${a.imagen_url
          ? `<img src="${a.imagen_url}" alt="${a.nombre}" style="width:100%;height:100%;object-fit:cover">`
          : `<span class="aliado__img-placeholder">${ic('store')}</span>`}
        <span class="aliado__pct">${a.descuento || ''}</span>
      </div>
      <div class="aliado__body">
        <div class="aliado__cat">${a.categoria || ''}</div>
        <div class="aliado__nombre">${a.nombre}</div>
        <p class="aliado__desc">${a.descripcion ? descHtml(a.descripcion) : ''}</p>
        <button class="aliado__cta" data-aliado-btn="${i}">Ver beneficio ${ic('arrow-right')}</button>
      </div>
    </article>`).join('');

  // Sincronizar array global para que el sheet funcione
  if (typeof ALIADOS !== 'undefined') {
    ALIADOS.splice(0, ALIADOS.length, ...data.map(a => ({
      nombre: a.nombre,
      categoria: a.categoria || '',
      icon: 'store',
      pct: a.descuento || '',
      foto: a.imagen_url || '',
      desc: a.descripcion || '',
      direccion: a.direccion || '',
      maps_url: a.maps_url || '',
      descuentos: [{ pct: a.descuento || '', nombre: 'Descuento para miembros', desc: '' }],
    })));
  }

  if (window.lucide) lucide.createIcons();
}

/* ---------- Planes (precios y beneficios editables desde Admin) ---------- */
let PLANES_LANDING = {}; // slug -> fila de "planes", para poblar el modal de ClubCard

let DURACIONES_LANDING = {}; // slug -> [fila de "planes_duraciones", ...], solo informativo para el precio "Desde"

function tarjetaPlanHtml(p, i) {
  const esPremium = p.slug === "premium";
  const esVitalicia = p.slug === "vitalicia";
  const claseSlug = esPremium ? "plan--premium" : esVitalicia ? "plan--vitalicia" : p.slug === "gratis" ? "plan--gratis" : "plan--basica";
  // Básica/Premium se pueden pagar también por 3/6/12 meses (ver
  // Planes.html) -- acá solo se muestra "Desde $X" para que el precio no
  // quede engañoso; elegir cuántos meses se hace ya adentro del checkout.
  const tieneDuraciones = (DURACIONES_LANDING[p.slug] || []).length > 0;
  const precioMostrado = tieneDuraciones ? `Desde ${esc(p.precio_texto)}` : esc(p.precio_texto);

  return `
    <article class="plan ${claseSlug} fade-up" data-cc-modal="${p.slug}" style="--delay:${i * 110}ms;cursor:pointer">
      ${p.recomendado ? `<span class="plan__badge-rec" id="badge-rec">Recomendado</span>` : ""}
      <span class="plan__tag">${esc(p.tag)}</span>
      ${p.ribbon_texto ? `<span style="display:inline-block;font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;background:var(--verde,#0E8A3E);color:#fff;padding:7px 14px;border-radius:100px;margin-top:12px;">${esc(p.ribbon_texto)}</span>` : ""}
      ${(p.antes_texto || p.ahorra_texto) ? `<div class="plan__precio-row">
        ${p.antes_texto ? `<span class="plan__antes">${esc(p.antes_texto)}</span>` : ""}
        ${p.ahorra_texto ? `<span class="plan__ahorra">${esc(p.ahorra_texto)}</span>` : ""}
      </div>` : ""}
      <div class="plan__precio">${precioMostrado}<small> ${esc(p.precio_sufijo || "")}</small></div>
      <div class="plan__ciclo">${esc(p.ciclo_texto || "")}</div>
      <ul class="plan__beneficios">
        ${(p.beneficios || []).map(b => `<li><span class="dot"></span>${esc(b)}</li>`).join("")}
      </ul>
      <button type="button" class="plan__cc-toggle">Ver mi ClubCard ${ic('credit-card')}</button>
    </article>`;
}

/* ---------- Decoración navideña de la ClubCard (temporal) ----------
   Copia deliberada de decorarClubCardNavidad() y sus helpers en
   dashboard.js -- este modal es su propio archivo, sin acceso a esas
   funciones (mismo criterio que el resto de la "Copia deliberada del
   bloque .ccv2*" de este archivo). Si se edita el diseño, replicar
   el cambio también allá. */
const CCV2_NAVIDAD_NS = "http://www.w3.org/2000/svg";
function ccv2NavidadEl(tag, attrs) {
  const n = document.createElementNS(CCV2_NAVIDAD_NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}
function ccv2NavidadPuntoCuadratica(x0, y0, x1, y1, x2, y2, t) {
  const mt = 1 - t;
  return { x: mt * mt * x0 + 2 * mt * t * x1 + t * t * x2, y: mt * mt * y0 + 2 * mt * t * y1 + t * t * y2 };
}
function ccv2NavidadRama(svg, x0, y0, x1, y1, x2, y2, nAdornos, grosor) {
  const g = ccv2NavidadEl("g", {});
  g.appendChild(ccv2NavidadEl("path", { d: `M ${x0} ${y0} Q ${x1} ${y1} ${x2} ${y2}`, fill: "none", stroke: "#153f24", "stroke-width": grosor + 3, "stroke-linecap": "round", opacity: "0.9" }));
  g.appendChild(ccv2NavidadEl("path", { d: `M ${x0} ${y0} Q ${x1} ${y1} ${x2} ${y2}`, fill: "none", stroke: "#2c6b3f", "stroke-width": grosor, "stroke-linecap": "round", "stroke-dasharray": "1.5,5", opacity: "0.95" }));
  for (let i = 0; i < nAdornos; i++) {
    const p = ccv2NavidadPuntoCuadratica(x0, y0, x1, y1, x2, y2, (i + 0.5) / nAdornos);
    if (i % 2 === 0) {
      g.appendChild(ccv2NavidadEl("circle", { cx: p.x, cy: p.y + 3, r: 5.2, fill: "#c23b3b", stroke: "#7a1f1f", "stroke-width": 0.6 }));
      g.appendChild(ccv2NavidadEl("circle", { cx: p.x - 1.6, cy: p.y + 1.4, r: 1.5, fill: "rgba(255,255,255,.65)" }));
    } else {
      const luz = ccv2NavidadEl("g", { class: "ccv2-navidad__luz", style: `animation-delay:${(i * 0.27).toFixed(2)}s` });
      luz.appendChild(ccv2NavidadEl("circle", { cx: p.x, cy: p.y + 3, r: 6, fill: "#EAB749", opacity: "0.35" }));
      luz.appendChild(ccv2NavidadEl("circle", { cx: p.x, cy: p.y + 3, r: 2.6, fill: "#ffe9b0", stroke: "#EAB749", "stroke-width": 0.6 }));
      g.appendChild(luz);
    }
  }
  svg.appendChild(g);
}
function ccv2NavidadGorro(svg, cx, cy, escala, rotacionDeg) {
  const g = ccv2NavidadEl("g", { transform: `translate(${cx} ${cy}) rotate(${rotacionDeg}) scale(${escala})` });
  g.appendChild(ccv2NavidadEl("path", { d: "M -16 2 C -16 -22 14 -34 26 -40 C 10 -14 6 2 6 2 Z", fill: "#c23b3b", stroke: "#7a1f1f", "stroke-width": 1 }));
  g.appendChild(ccv2NavidadEl("path", { d: "M -16 2 C -10 -8 2 -6 6 2 Z", fill: "#7a1f1f", opacity: "0.5" }));
  g.appendChild(ccv2NavidadEl("ellipse", { cx: -5, cy: 3, rx: 13, ry: 5.5, fill: "#f4f1ea", stroke: "#d8d2c4", "stroke-width": 0.6 }));
  g.appendChild(ccv2NavidadEl("circle", { cx: 26, cy: -40, r: 6.5, fill: "#f4f1ea", stroke: "#d8d2c4", "stroke-width": 0.6 }));
  svg.appendChild(g);
}
function decorarClubCardNavidad() {
  document.querySelectorAll(".ccv2-card--front:not(.ccv2-navidad-listo)").forEach((card) => {
    card.classList.add("ccv2-navidad-listo");
    const svg = ccv2NavidadEl("svg", { class: "ccv2-navidad", viewBox: "0 0 500 315", preserveAspectRatio: "none", "aria-hidden": "true" });
    ccv2NavidadRama(svg, -6, -6, 250, 32, 506, -6, 9, 7);
    ccv2NavidadRama(svg, -6, 321, 250, 286, 506, 321, 9, 7);
    ccv2NavidadRama(svg, -6, -6, 30, 158, -6, 321, 6, 7);
    ccv2NavidadRama(svg, 506, -6, 470, 158, 506, 321, 6, 7);
    // Sobre el pico de la "A" de "LA" (última letra, segunda línea del logo
    // apilado "EL / CLUB DE LA / GENTE", logo-club.png).
    ccv2NavidadGorro(svg, 320, 108, 0.6, -15);
    card.appendChild(svg);
  });
}

/* ---------- Modal compartido de ClubCard (una sola tarjeta, misma altura siempre) ---------- */
function crearModalClubCard() {
  if (document.getElementById('cc-modal-ov')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="cc-modal-ov" id="cc-modal-ov">
      <div class="cc-modal">
        <button type="button" class="cc-modal__close" id="cc-modal-close">${ic('x')}</button>
        <div class="ccv2" id="cc-modal-ccv2">
          <div class="ccv2__flip" id="cc-modal-flip">
            <div class="ccv2-card ccv2-card--front">
              <img src="marco-card.png" class="ccv2-frame-img" alt="">
              <div class="ccv2-front__in">
                <span class="ccv2-brand">CLUBCARD</span>
                <div class="ccv2-mid"><img src="logo-club.png" class="ccv2-logo-img" alt=""></div>
                <div class="ccv2-footer">
                  <div class="ccv2-name">TU NOMBRE AQUÍ</div>
                  <div class="ccv2-codigo"><span class="ccv2-codigo__lbl">Código:</span><span class="ccv2-codigo__val">300 000 0000</span></div>
                </div>
              </div>
            </div>
            <div class="ccv2-card ccv2-card--back">
              <img src="marco-ornamento.png" class="ccv2-orn-img" alt="">
              <div class="ccv2-back__in">
                <div class="ccv2-back__qr">${ic('qr-code')}</div>
                <p class="ccv2-back__txt">Con este código QR exclusivo puedes acceder a todas las promociones que tenemos para ti y más sorpresas.</p>
              </div>
            </div>
          </div>
        </div>
        <p class="cc-modal__hint">Toca la tarjeta para voltearla</p>
        <div class="cc-modal__urgencia" id="cc-modal-urgencia" hidden>🚀 Últimos días de promo por lanzamiento</div>
        <a class="btn btn--primario" id="cc-modal-cta" href="#" style="width:100%;text-align:center">Comprar</a>
      </div>
    </div>`);
  if (window.lucide) lucide.createIcons();
  decorarClubCardNavidad();

  const ov = document.getElementById('cc-modal-ov');
  const cerrar = () => ov.classList.remove('is-open');
  document.getElementById('cc-modal-close')?.addEventListener('click', cerrar);
  ov.addEventListener('click', (e) => { if (e.target === ov) cerrar(); });
  document.getElementById('cc-modal-flip')?.addEventListener('click', () => {
    document.getElementById('cc-modal-flip').classList.toggle('is-back');
  });
}

function abrirModalClubCard(slug) {
  const p = PLANES_LANDING[slug];
  if (!p) return;
  crearModalClubCard();

  const ccv2 = document.getElementById('cc-modal-ccv2');
  ccv2.className = 'ccv2 ccv2--' + slug;
  document.getElementById('cc-modal-flip')?.classList.remove('is-back');

  const esPago = slug === 'basica' || slug === 'premium';
  const urgencia = document.getElementById('cc-modal-urgencia');
  if (urgencia) urgencia.hidden = !esPago;

  const cta = document.getElementById('cc-modal-cta');
  if (cta) {
    // Si esta página se abrió con "?ref=<id>" (ej. el link de referido de
    // un miembro, o la landing de invitación), ese ref se arrastra hasta
    // Registro.html para que el referido siga contando -- sin esto, el
    // ref se perdía apenas el visitante tocaba "Ver mi ClubCard".
    const ref = new URLSearchParams(location.search).get('ref');
    const refQS = ref ? `&ref=${encodeURIComponent(ref)}` : '';
    cta.textContent = esPago ? 'Comprar' : 'Unirme gratis';
    cta.href = (esPago ? `Registro.html?plan=${slug}&comprar=1` : 'Registro.html?modo=registro') + refQS;
  }

  document.getElementById('cc-modal-ov')?.classList.add('is-open');
}

// La promo de Black Friday ya terminó -- el precio normal (hoy $14.900/
// $19.900, con opciones de 3/6/12 meses en "planes_duraciones") ya vive en
// la tabla "planes", así que esta vista ya no necesita ningún override especial.
async function cargarPlanesPub() {
  const [{ data, error }, { data: duraciones }] = await Promise.all([
    supabase.from('planes').select('*').order('orden'),
    supabase.from('planes_duraciones').select('plan_slug'),
  ]);
  if (error || !data?.length) return; // sin datos: deja el contenido estático de respaldo tal cual

  const cont = document.querySelector('.planes');
  if (!cont) return;
  DURACIONES_LANDING = {};
  (duraciones || []).forEach(d => { (DURACIONES_LANDING[d.plan_slug] ||= []).push(d); });
  // La vitalicia no se "elige" con clic — se gana con 5 referidos, igual que en Planes.html
  const planesVisibles = data.filter(p => p.slug !== 'vitalicia');
  PLANES_LANDING = Object.fromEntries(data.map(p => [p.slug, p]));
  cont.innerHTML = planesVisibles.map(tarjetaPlanHtml).join('');
  observarTarjetasNuevas(cont);
  if (window.lucide) lucide.createIcons();

  cont.querySelectorAll('[data-cc-modal]').forEach(card => {
    card.addEventListener('click', () => abrirModalClubCard(card.dataset.ccModal));
  });
}

/* ---------- Programas ---------- */
async function cargarProgramasPub() {
  const { data, error } = await supabase
    .from('programas')
    .select('*')
    .order('created_at', { ascending: true });

  if (error || !data?.length) return;

  const grid = document.querySelector('#programas-grid');
  if (!grid) return;

  PROGRAMAS_LANDING = Object.fromEntries(data.map(p => [p.id, p]));

  const LIMITE = 6;
  const tarjeta = p => `
    <div class="programa-card fade-up" data-prog-modal="${p.id}" style="cursor:pointer">
      ${p.imagen_url ? `
      <div class="programa-card__img-wrap">
        <img src="${p.imagen_url}" alt="${esc(p.nombre)}" style="width:100%;height:180px;object-fit:cover;display:block">
        ${p.categoria ? `<span class="programa-card__cat">${esc(p.categoria)}</span>` : ''}
      </div>` : ''}
      <div style="padding:20px">
        <h3 style="font-family:var(--display);font-size:20px;font-weight:600;color:inherit">${esc(p.nombre)}</h3>
      </div>
    </div>`;

  grid.innerHTML = data.slice(0, LIMITE).map(tarjeta).join('');
  observarTarjetasNuevas(grid);
  if (window.lucide) lucide.createIcons();
  grid.querySelectorAll('[data-prog-modal]').forEach(card => {
    card.addEventListener('click', () => abrirModalPrograma(card.dataset.progModal));
  });

  if (data.length > LIMITE) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'programas-ver-mas';
    btn.className = 'btn btn--secundario';
    btn.textContent = `Ver ${data.length - LIMITE} programas más`;
    btn.addEventListener('click', () => {
      grid.insertAdjacentHTML('beforeend', data.slice(LIMITE).map(tarjeta).join(''));
      observarTarjetasNuevas(grid);
      if (window.lucide) lucide.createIcons();
      grid.querySelectorAll('[data-prog-modal]').forEach(card => {
        card.addEventListener('click', () => abrirModalPrograma(card.dataset.progModal));
      });
      btn.remove();
    });
    grid.insertAdjacentElement('afterend', btn);
  }
}

/* ---------- Modal de programa (descripción completa) ---------- */
let PROGRAMAS_LANDING = {};
function crearModalPrograma() {
  if (document.getElementById('prog-modal-ov')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="cc-modal-ov" id="prog-modal-ov">
      <div class="cc-modal prog-modal">
        <button type="button" class="cc-modal__close" id="prog-modal-close">${ic('x')}</button>
        <div class="prog-modal__img-wrap" id="prog-modal-img-wrap" hidden>
          <img id="prog-modal-img" src="" alt="">
          <span class="programa-card__cat" id="prog-modal-cat" hidden></span>
        </div>
        <h3 class="prog-modal__nombre" id="prog-modal-nombre"></h3>
        <p class="prog-modal__desc" id="prog-modal-desc"></p>
      </div>
    </div>`);
  if (window.lucide) lucide.createIcons();

  const ov = document.getElementById('prog-modal-ov');
  const cerrar = () => ov.classList.remove('is-open');
  document.getElementById('prog-modal-close')?.addEventListener('click', cerrar);
  ov.addEventListener('click', (e) => { if (e.target === ov) cerrar(); });
}

function abrirModalPrograma(id) {
  const p = PROGRAMAS_LANDING[id];
  if (!p) return;
  crearModalPrograma();

  const imgWrap = document.getElementById('prog-modal-img-wrap');
  const img = document.getElementById('prog-modal-img');
  const cat = document.getElementById('prog-modal-cat');
  if (p.imagen_url) {
    img.src = p.imagen_url;
    img.alt = p.nombre || '';
    imgWrap.hidden = false;
  } else {
    imgWrap.hidden = true;
  }
  if (cat) {
    if (p.categoria) { cat.textContent = p.categoria; cat.hidden = false; }
    else cat.hidden = true;
  }
  document.getElementById('prog-modal-nombre').textContent = p.nombre || '';
  document.getElementById('prog-modal-desc').textContent = p.descripcion || '';

  document.getElementById('prog-modal-ov')?.classList.add('is-open');
}

/* ---------- Profesionales ---------- */
async function cargarProfesionalesPub() {
  const { data, error } = await supabase
    .from('profesionales_publico')
    .select('*')
    .eq('mostrar_landing', true)
    .order('created_at', { ascending: true });

  if (error || !data?.length) return;

  const grid = document.querySelector('#profesionales-grid');
  if (!grid) return;
  const seccion = document.querySelector('#profesionales');
  if (seccion) seccion.style.display = '';

  grid.innerHTML = data.map((p, i) => `
    <div class="profe-card fade-up" style="--delay:${i * 110}ms">
      ${p.imagen_url ? `<img class="img-pop" src="${p.imagen_url}" alt="${esc(p.nombre)}" style="width:72px;height:72px;border-radius:50%;object-fit:cover;margin-bottom:12px">` : `<span style="width:72px;height:72px;border-radius:50%;background:var(--verde-soft,#e8f5ec);display:flex;align-items:center;justify-content:center;margin-bottom:12px;font-size:24px;font-weight:700;color:var(--verde)">${esc((p.nombre||'P')[0])}</span>`}
      <div style="font-weight:600;font-size:15px;margin-bottom:4px">${esc(p.nombre)}</div>
      <div style="font-size:13px;opacity:.6;margin-bottom:8px">${esc(p.area || '')}</div>
      <p style="font-size:13px;opacity:.6;line-height:1.5">${esc(p.descripcion || '')}</p>
    </div>`).join('');

  observarTarjetasNuevas(grid);
  if (window.lucide) lucide.createIcons();
}

/* ---------- Eventos educativos (próximos + historial) ---------- */
function tarjetaEvento(e, confirmados) {
  const fechaFmt = new Date(e.fecha + 'T00:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  const facil = e.facilitadores_educacion;
  const cat = e.categorias_educacion?.nombre;

  let badgeCupo = '';
  if (e.cupo_maximo) {
    const restantes = e.cupo_maximo - confirmados;
    badgeCupo = restantes > 0
      ? `<span style="font-size:11px;font-weight:700;padding:4px 10px;border-radius:20px;background:#fff4e5;color:#b9770e;white-space:nowrap">🔥 Quedan ${restantes} cupos</span>`
      : `<span style="font-size:11px;font-weight:700;padding:4px 10px;border-radius:20px;background:#fdeaea;color:#c0392b;white-space:nowrap">Cupos agotados</span>`;
  }

  return `
    <div class="programa-card fade-up">
      <div class="programa-card__img-wrap">
        <img src="${e.imagen_url || 'icon-club.png'}" alt="${esc(e.titulo)}" style="width:100%;height:160px;object-fit:cover;display:block">
        ${cat ? `<span class="programa-card__cat">${esc(cat)}</span>` : ''}
      </div>
      <div style="padding:20px">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:10px">
          <span style="font-size:12px;font-weight:700;padding:4px 12px;border-radius:20px;background:var(--verde-soft,#e8f5ee);color:var(--verde,#095544)">${fechaFmt}</span>
          ${badgeCupo}
        </div>
        <h3 style="font-family:var(--display);font-size:19px;font-weight:600;margin-bottom:8px">${esc(e.titulo)}</h3>
        ${e.descripcion ? `<p style="font-size:13.5px;opacity:.7;line-height:1.6;margin-bottom:14px">${esc(e.descripcion)}</p>` : ''}
        ${facil?.nombre ? `
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px">
          ${facil.foto_url
            ? `<img src="${facil.foto_url}" alt="${esc(facil.nombre)}" style="width:28px;height:28px;border-radius:50%;object-fit:cover">`
            : `<span style="width:28px;height:28px;border-radius:50%;background:var(--verde-soft,#e8f5ec);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;color:var(--verde)">${esc(facil.nombre[0])}</span>`}
          <span style="font-size:13px;opacity:.6">Dictado por ${esc(facil.nombre)}</span>
        </div>` : ''}
        <a href="Registro.html?modo=registro" class="btn btn--primario" style="width:100%;justify-content:center">Únete gratis para participar &rarr;</a>
      </div>
    </div>`;
}

function tarjetaHistorialEvento(e) {
  const fechaFmt = new Date(e.fecha + 'T00:00:00').toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });
  return `
    <div class="historial-edu-card">
      ${e.imagen_url
        ? `<img src="${e.imagen_url}" alt="${esc(e.titulo)}">`
        : `<div style="height:120px;background:var(--verde-soft,#e8f5ec);display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:700;color:var(--verde)">${esc((e.titulo || 'E')[0])}</div>`}
      <div class="historial-edu-card__body">
        <div style="font-size:11px;color:rgba(0,0,0,.45);margin-bottom:4px">${fechaFmt}</div>
        <div style="font-size:13.5px;font-weight:600;line-height:1.3">${esc(e.titulo)}</div>
      </div>
    </div>`;
}

async function cargarEventosEducativosPub() {
  const seccion = document.querySelector('#educacion');
  const grid = document.querySelector('#eventos-edu-grid');
  const histWrap = document.querySelector('#eventos-edu-historial-wrap');
  const histTrack = document.querySelector('#eventos-edu-historial');
  if (!seccion || !grid) return;

  const hoy = new Date().toISOString().slice(0, 10);
  const SEL = '*, facilitadores_educacion(nombre, foto_url), categorias_educacion(nombre)';

  const [{ data: proximos }, { data: historial }] = await Promise.all([
    supabase.from('eventos_educacion').select(SEL).eq('activo', true).gte('fecha', hoy).order('fecha', { ascending: true }).limit(6),
    supabase.from('eventos_educacion').select(SEL).eq('activo', true).lt('fecha', hoy).order('fecha', { ascending: false }).limit(8),
  ]);

  if (!proximos?.length && !historial?.length) return;

  let confirmadosMap = new Map();
  const idsConCupo = (proximos || []).filter(e => e.cupo_maximo).map(e => e.id);
  if (idsConCupo.length) {
    const { data: confs } = await supabase.from('confirmaciones_evento').select('evento_id').in('evento_id', idsConCupo);
    (confs || []).forEach(c => confirmadosMap.set(c.evento_id, (confirmadosMap.get(c.evento_id) || 0) + 1));
  }

  if (proximos?.length) {
    grid.innerHTML = proximos.map(e => tarjetaEvento(e, confirmadosMap.get(e.id) || 0)).join('');
    observarTarjetasNuevas(grid);
  }

  if (historial?.length && histWrap && histTrack) {
    histTrack.innerHTML = historial.map(tarjetaHistorialEvento).join('');
    histWrap.style.display = '';
  }

  seccion.style.display = '';
  if (window.lucide) lucide.createIcons();
}

/* ---------- Bolsa de trabajo ---------- */
async function cargarVacantesPub() {
  const seccion = document.querySelector('#bolsa-trabajo');
  const grid = document.querySelector('#bolsa-grid');
  if (!seccion || !grid) return;

  const { data, error } = await supabase
    .from('vacantes')
    .select('*')
    .eq('estado', 'aprobada')
    .eq('activo', true)
    .order('created_at', { ascending: false });

  if (error || !data?.length) return;

  const idsAliadosVacPub = [...new Set(data.map(v => v.aliado_id).filter(Boolean))];
  if (idsAliadosVacPub.length) {
    const { data: aliadosVacPub } = await supabase.from('aliados_publico').select('id, nombre, imagen_url').in('id', idsAliadosVacPub);
    const mapaVacPub = new Map((aliadosVacPub || []).map(a => [a.id, a]));
    data.forEach(v => { v.aliados = mapaVacPub.get(v.aliado_id) || null; });
  }

  grid.innerHTML = data.map((v, i) => `
    <div class="profe-card fade-up" style="--delay:${i * 110}ms">
      ${v.aliados?.imagen_url ? `<img class="img-pop" src="${v.aliados.imagen_url}" alt="${esc(v.aliados.nombre || '')}" style="width:56px;height:56px;border-radius:10px;object-fit:cover;margin-bottom:12px">` : `<span style="width:56px;height:56px;border-radius:10px;background:var(--verde-soft,#e8f5ec);display:flex;align-items:center;justify-content:center;margin-bottom:12px;font-size:20px;font-weight:700;color:var(--verde)">${esc((v.aliados?.nombre || 'V')[0])}</span>`}
      <div style="font-weight:600;font-size:15px;margin-bottom:4px">${esc(v.titulo)}</div>
      <div style="font-size:13px;opacity:.6;margin-bottom:8px">${esc(v.aliados?.nombre || '')}</div>
      ${v.descripcion ? `<p style="font-size:13px;opacity:.6;line-height:1.5;margin-bottom:14px">${esc(v.descripcion)}</p>` : ''}
      <a class="btn btn--primario" style="width:100%;justify-content:center" href="Registro.html?modo=registro">Regístrate para postularte</a>
    </div>`).join('');

  observarTarjetasNuevas(grid);
  seccion.style.display = '';
  if (window.lucide) lucide.createIcons();
}

/* ---------- Carrusel de promociones destacadas (solo visual) ---------- */
async function cargarCarruselPromos() {
  const { data: promos, error } = await supabase
    .from('promociones')
    .select('*')
    .eq('en_carrusel', true)
    .eq('activa', true)
    .or('foto_url.not.is.null,fotos_urls.not.is.null')
    .order('created_at', { ascending: false });

  if (error || !promos?.length) return;

  const aliadoIds = [...new Set(promos.map(p => p.aliado_id))];
  const { data: aliadosData } = await supabase
    .from('aliados_publico')
    .select('id, nombre, categoria, whatsapp, whatsapp_atencion, imagen_url, direccion')
    .in('id', aliadoIds);
  const aliadosMap = new Map((aliadosData || []).map(a => [a.id, a]));

  const wrap = document.getElementById('promo-carrusel-wrap');
  const track = document.getElementById('promo-carrusel-track');
  if (!wrap || !track) return;

  // La lista se duplica SOLO cuando el scroll automático está activo
  // (escritorio) -- ahí sí hace falta para que el loop se vea infinito sin
  // corte. En celular esa animación se apaga (ver @media 600px en
  // styles.css) y el usuario desliza manualmente, así que duplicar ahí
  // mostraba la primera promo otra vez apenas se llegaba a la última.
  const esMovil = window.matchMedia("(max-width: 600px)").matches;
  const items = esMovil ? promos : [...promos, ...promos];
  track.innerHTML = items.map(p => {
    const al = aliadosMap.get(p.aliado_id);
    const esFlyer = (p.foto_url || '').includes('flyer=1');
    if (esFlyer) {
      return `
      <div class="promo-card" style="--pc-cc:${colorCategoria(al?.categoria)}">
        <img class="promo-card__img" src="${p.foto_url}" alt="${esc(p.descripcion || '')}" style="height:auto;aspect-ratio:4/5;object-fit:cover">
      </div>`;
    }
    return promoCardHtml(p, al);
  }).join('');
  track.querySelectorAll('[data-pm-carrusel]').forEach(initPmCarrusel);
  track.querySelectorAll('.pm-card').forEach(ajustarArmoniaPromoCard);
  wrap.style.display = 'block';
  // El elemento estaba display:none al cargar la página, así que el
  // IntersectionObserver original (armado en app.js al cargar) nunca lo
  // pudo "ver" a tiempo. Se registra ahora que ya existe/es visible --
  // entra animado como el resto, y se repite igual al subir/bajar.
  window.observarEntrada?.(wrap);

  // En celular: una tarjeta a todo el ancho que salta sola a la siguiente
  // cada 2s (el desfile continuo de escritorio no cabe bien en pantallas
  // chicas). Tocarla la congela para leerla, y se puede arrastrar con el
  // dedo para moverse manualmente entre promociones.
  if (window.matchMedia('(max-width: 600px)').matches) {
    let idx = 0;
    let intervalId = null;
    let pausado = false;
    let arrastrando = false;
    let startX = 0;
    let deltaX = 0;
    let normalizarTimeout = null;

    // "items" trae cada promo duplicada ([...promos, ...promos]) para que al
    // llegar al final se pueda seguir avanzando hacia una copia idéntica de
    // la primera -- en vez de saltar de golpe (animado) desde el final hasta
    // el principio, que se veía como un brinco. Al terminar la transición
    // hacia esa copia, se reposiciona en silencio (sin transición) al mismo
    // punto en el original: como es idéntico, no se nota el salto.
    function irA(i, animar) {
      idx = Math.max(0, i);
      track.style.transition = animar ? 'transform .35s ease' : 'none';
      track.style.transform = `translateX(calc(-${idx * 100}vw + ${deltaX}px))`;
      clearTimeout(normalizarTimeout);
      if (animar) {
        normalizarTimeout = setTimeout(() => {
          if (idx >= promos.length) {
            idx -= promos.length;
            track.style.transition = 'none';
            // Fuerza al navegador a aplicar "sin transición" antes de mover
            // la tarjeta -- si no, en Safari/iOS a veces el cambio de
            // transición y el de posición quedan en el mismo paquete visual
            // y el salto se ve animado hacia atrás (como si retrocediera).
            void track.offsetWidth;
            track.style.transform = `translateX(calc(-${idx * 100}vw))`;
          }
        }, 360);
      }
    }
    function detenerAuto() { if (intervalId) clearInterval(intervalId); intervalId = null; }
    function iniciarAuto() {
      detenerAuto();
      intervalId = setInterval(() => { if (!pausado && !arrastrando) irA(idx + 1, true); }, 2000);
    }

    track.addEventListener('touchstart', (e) => {
      pausado = true;
      arrastrando = true;
      startX = e.touches[0].clientX;
      deltaX = 0;
    }, { passive: true });
    track.addEventListener('touchmove', (e) => {
      if (!arrastrando) return;
      deltaX = e.touches[0].clientX - startX;
      irA(idx, false);
    }, { passive: true });
    track.addEventListener('touchend', () => {
      arrastrando = false;
      const umbral = window.innerWidth * 0.18;
      if (deltaX < -umbral) idx += 1;
      else if (deltaX > umbral) idx -= 1;
      deltaX = 0;
      irA(idx, true);
      setTimeout(() => { pausado = false; }, 2500);
    }, { passive: true });

    irA(0, false);
    iniciarAuto();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  cargarPlanesPub();
  cargarProgramasPub();
  cargarProfesionalesPub();
  cargarEventosEducativosPub();
  cargarVacantesPub();
  cargarCarruselPromos();
});
