/* ============================================================
   Estilos de la carta distintos a Reels: Carrusel, Vitrina y Lista.
   Solo cambian cómo se VEN los productos. El carrito, las adiciones, los
   "me gusta", los comentarios y el pago siguen en carta.js: acá se usan los
   mismos atributos data-* (data-qty-mas, data-personalizar...) y carta.js
   les pone los eventos con enlazar().
   ============================================================ */
import { tieneVideo, videoHtml, marcaVideo, videosEn } from "./carta-video.js?v=1";

const ESTILOS = ["reels", "carrusel", "vitrina", "lista"];
const COP = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CO");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// Una categoría: su nombre y la foto de su primer producto.
export function pildoraHtml(cat, prods, color) {
  const foto = prods.find(p => p.imagen_url)?.imagen_url;
  return `<button type="button" class="carta-cat-pill${color ? " con-color" : ""}${foto ? " con-foto" : ""}" data-filtro-cat="${esc(cat)}"${color ? ` style="--cat-color:${esc(color)}"` : ""}>${foto ? `<img src="${esc(foto)}" alt="" loading="lazy">` : ""}<span>${esc(cat)}</span></button>`;
}
export const centrarPildora = (fila, b) => fila.scrollTo({ left: b.offsetLeft - (fila.clientWidth - b.offsetWidth) / 2, behavior: sinMovimiento() ? "auto" : "smooth" });

// El estilo lo elige el negocio en su panel (solo ContaClub, donde existe la
// función estilo_carta_publico). Ante cualquier duda o error: Reels.
export async function obtenerEstilo(supabase, negocioId) {
  if (!/(^|\.)contaclub\.online$/.test(location.hostname)) return "reels";
  // Vista previa del panel: muestra el estilo elegido antes de guardarlo.
  const previo = new URLSearchParams(location.search).get("estilo");
  if (window.self !== window.top && ESTILOS.includes(previo)) return previo;
  try {
    const { data } = await supabase.rpc("estilo_carta_publico", { p_negocio_id: negocioId });
    return ESTILOS.includes(data) ? data : "reels";
  } catch { return "reels"; }
}

const ICONO_FOTO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/></svg>`;
const ICONO_MAS = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

function accionHtml(p, ctx, conTexto) {
  if (ctx.estaAgotado(p)) return `<span class="ce-agotado">Agotado</span>`;
  const nombre = esc(p.nombre);
  if (ctx.modoDesde || ctx.tieneGrupos(p)) {
    return `<button type="button" class="ce-elegir${conTexto ? " ce-elegir--texto" : ""}" data-personalizar="${p.id}" aria-label="Elegir ${nombre}">${conTexto ? "Elegir" : ICONO_MAS}</button>`;
  }
  return `<div class="ce-qty${conTexto ? " ce-qty--texto" : ""}" data-qty-wrap="${p.id}">
    <button type="button" class="ce-qty__menos" data-qty-menos="${p.id}" aria-label="Quitar uno de ${nombre}">−</button>
    <span class="ce-qty__n" data-qty-n="${p.id}" aria-live="polite">0</span>
    <button type="button" class="ce-qty__mas" data-qty-mas="${p.id}" aria-label="Añadir ${nombre}">${conTexto ? `<span class="ce-qty__txt">Añadir</span>` : ""}${ICONO_MAS}</button>
  </div>`;
}

function tarjetaHtml(p, cat, ctx) {
  const agotado = ctx.estaAgotado(p);
  const conTexto = ctx.estilo === "carrusel";
  // En el carrusel el video corre en la tarjeta del centro; en los demás, al abrir el producto.
  const foto = conTexto && tieneVideo(p) ? "" : p.imagen_url ? `<img src="${esc(p.imagen_url)}" alt="" loading="lazy">` : `<span class="ce-sinfoto">${ICONO_FOTO}</span>`;
  return `<article class="ce-card${agotado ? " agotada" : ""}" data-carta-card="${p.id}" data-categoria="${esc(cat)}">
    <div class="ce-card__media"><button type="button" class="ce-card__foto" data-detalle="${p.id}" aria-label="Ver ${esc(p.nombre)}">${foto}</button>${!tieneVideo(p) ? "" : conTexto ? videoHtml(p, "ce-card__video") : marcaVideo}${conTexto ? "" : accionHtml(p, ctx, false)}</div>
    <div class="ce-card__texto">
      <h3>${esc(p.nombre)}</h3>
      ${p.descripcion ? `<p>${esc(p.descripcion)}</p>` : ""}
      <strong>${ctx.modoDesde ? "Desde " : ""}${COP(p.precio)}</strong>
      ${conTexto ? accionHtml(p, ctx, true) : ""}
    </div>
  </article>`;
}

function avisoHtml(a, color) {
  const dentro = `<strong>${esc(a.titulo)}</strong>${a.subtitulo ? `<span>${esc(a.subtitulo)}</span>` : ""}`;
  return a.link
    ? `<a class="ce-aviso" style="--aviso:${esc(color)}" href="${esc(a.link)}" target="_blank" rel="noopener">${dentro}</a>`
    : `<div class="ce-aviso" style="--aviso:${esc(color)}">${dentro}</div>`;
}

// Letra clara u oscura según el fondo de tarjeta que haya elegido el negocio.
function textoSobre(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || "");
  if (!m) return null;
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16));
  return (r * 299 + g * 587 + b * 114) / 1000 < 140 ? "#ffffff" : null;
}

export function pintarEstilo(ctx) {
  const { estilo, grid, grupos, negocio } = ctx;
  const carrusel = estilo === "carrusel";
  document.body.classList.add("carta-estilo", `carta-estilo--${estilo}`);
  const claro = textoSobre(negocio.carta_color_tarjeta);
  if (claro) document.documentElement.style.setProperty("--ce-sobre-tarjeta", claro);

  // ---------- Encabezado: logo y nombre arriba, categorías debajo ----------
  const chrome = document.getElementById("carta-chrome");
  const util = chrome?.querySelector(".carta-util-row");
  util?.insertAdjacentHTML("afterbegin", `<div class="ce-negocio">${negocio.imagen_url ? `<img src="${esc(negocio.imagen_url)}" alt="">` : ""}<h1>${esc(negocio.nombre)}</h1></div>`);
  const medir = () => document.documentElement.style.setProperty("--ce-alto-chrome", `${chrome?.offsetHeight || 0}px`);
  if (chrome) new ResizeObserver(medir).observe(chrome);

  // ---------- Productos ----------
  const color = negocio.carta_aviso_color || "#164a2c";
  const avisos = ctx.avisos.length ? `<div class="ce-avisos">${ctx.avisos.map(a => avisoHtml(a, color)).join("")}</div>` : "";
  if (carrusel) {
    grid.innerHTML = `${avisos}<div class="ce-pista" id="ce-pista" tabindex="0" role="region" aria-label="Productos, desliza hacia los lados">${grupos.map(([cat, prods]) => prods.map(p => tarjetaHtml(p, cat, ctx)).join("")).join("")}</div>
      <div class="ce-nav"><button type="button" data-ir="-1" aria-label="Producto anterior">‹</button><span id="ce-contador"></span><button type="button" data-ir="1" aria-label="Producto siguiente">›</button></div>`;
  } else {
    const portada = negocio.carta_portada_url ? `<img class="ce-portada" src="${esc(negocio.carta_portada_url)}" alt="">` : "";
    grid.innerHTML = `<div class="ce-cuerpo">${portada}${avisos}${grupos.map(([cat, prods]) => `
      <section data-seccion="${esc(cat)}">${ctx.mostrarPills || cat !== "Otros" ? `<h2>${esc(cat)}</h2>` : ""}
        <div class="ce-productos">${prods.map(p => tarjetaHtml(p, cat, ctx)).join("")}</div>
      </section>`).join("")}</div>`;
  }

  // ---------- Categorías: saltan a la suya y se resaltan solas ----------
  const pillsEl = document.getElementById("carta-cat-pills");
  const pista = document.getElementById("ce-pista");
  const conPills = ctx.mostrarPills && grupos.length > 1;
  chrome?.classList.toggle("ce-sin-pills", !conPills);
  if (pillsEl) pillsEl.innerHTML = conPills ? grupos.map(([cat, prods]) => pildoraHtml(cat, prods, ctx.colorDeCategoria(cat))).join("") : "";
  const pills = [...(pillsEl?.children || [])];
  let activa = null;
  function resaltar(cat) {
    if (cat === activa) return;
    activa = cat;
    pills.forEach(b => {
      const on = b.dataset.filtroCat === cat;
      b.classList.toggle("is-on", on);
      if (on) centrarPildora(pillsEl, b);
    });
  }

  const suave = () => (sinMovimiento() ? "auto" : "smooth");
  let alActualizar;
  if (carrusel) {
    const tarjetas = [...pista.children];
    const contador = document.getElementById("ce-contador");
    const [antes, despues] = grid.querySelectorAll(".ce-nav button");
    let actual = 0;
    const irA = (i) => {
      const t = tarjetas[Math.max(0, Math.min(tarjetas.length - 1, i))];
      pista.scrollTo({ left: t.offsetLeft - (pista.clientWidth - t.offsetWidth) / 2, behavior: suave() });
    };
    alActualizar = () => {
      const centro = pista.scrollLeft + pista.clientWidth / 2;
      let mejor = Infinity;
      tarjetas.forEach((t, i) => {
        const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - centro);
        if (d < mejor) { mejor = d; actual = i; }
      });
      tarjetas.forEach((t, i) => t.classList.toggle("is-centro", i === actual));
      contador.textContent = `${actual + 1} de ${tarjetas.length}`;
      antes.disabled = actual === 0;
      despues.disabled = actual === tarjetas.length - 1;
      resaltar(tarjetas[actual].dataset.categoria);
    };
    antes.addEventListener("click", () => irA(actual - 1));
    despues.addEventListener("click", () => irA(actual + 1));
    pista.addEventListener("keydown", (e) => {
      if (e.target !== pista || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault(); irA(actual + (e.key === "ArrowRight" ? 1 : -1));
    });
    pills.forEach(b => b.addEventListener("click", () => irA(tarjetas.findIndex(t => t.dataset.categoria === b.dataset.filtroCat))));
  } else {
    const secciones = [...grid.querySelectorAll("[data-seccion]")];
    const margen = () => (chrome?.offsetHeight || 0) + 8;
    alActualizar = () => {
      const alFinal = grid.scrollTop > 0 && grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 4;
      const pasada = secciones.filter(s => s.getBoundingClientRect().top <= margen() + 24).pop();
      resaltar((alFinal ? secciones[secciones.length - 1] : pasada || secciones[0]).dataset.seccion);
    };
    pills.forEach(b => b.addEventListener("click", () => {
      const s = secciones.find(x => x.dataset.seccion === b.dataset.filtroCat);
      grid.scrollTo({ top: grid.scrollTop + s.getBoundingClientRect().top - margen(), behavior: suave() });
    }));
  }
  let raf = null;
  (pista || grid).addEventListener("scroll", () => { raf ||= requestAnimationFrame(() => { raf = null; alActualizar(); }); }, { passive: true });
  addEventListener("resize", () => alActualizar());
  medir();
  alActualizar();

  // ---------- Detalle: el producto a pantalla completa, como en Reels ----------
  const detalle = document.createElement("div");
  detalle.className = "ce-detalle";
  detalle.hidden = true;
  detalle.setAttribute("role", "dialog");
  detalle.setAttribute("aria-modal", "true");
  document.body.appendChild(detalle);
  if (carrusel) videosEn(pista, { umbral: 0.8 });
  const videosDetalle = videosEn(detalle);
  let origen = null;
  const cerrar = () => { if (detalle.hidden) return; detalle.hidden = true; detalle.innerHTML = ""; origen?.focus({ preventScroll: true }); };
  const productos = new Map(grupos.flatMap(([cat, prods]) => prods.map(p => [String(p.id), { p, cat }])));
  grid.addEventListener("click", (e) => {
    // En la tarjeta, todo lo que no sea un botón de pedir abre el detalle.
    const card = e.target.closest(".ce-card");
    if (!card || e.target.closest(".ce-qty, .ce-elegir, .ce-agotado")) return;
    const { p, cat } = productos.get(card.dataset.cartaCard);
    origen = card.querySelector("[data-detalle]");
    detalle.setAttribute("aria-label", p.nombre);
    detalle.innerHTML = `${ctx.detalleHtml(p, cat)}<button type="button" class="ce-detalle__cerrar" aria-label="Volver a la carta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`;
    detalle.hidden = false;
    ctx.enlazar(detalle, p); videosDetalle();
    const btn = detalle.querySelector(".ce-detalle__cerrar");
    btn.addEventListener("click", cerrar);
    btn.focus({ preventScroll: true });
  });
  addEventListener("keydown", (e) => { if (e.key === "Escape") cerrar(); });
}
