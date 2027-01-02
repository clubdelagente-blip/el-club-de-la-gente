/* ============================================================
   Videos de los productos en la carta. Un producto con video_url muestra el
   video donde iba la foto; imagen_url queda como portada mientras carga.
   Solo suena y se mueve el que está a la vista: los demás no gastan datos.
   ============================================================ */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const PLAY = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>`;
const MUDO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path class="cv-ondas" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="cv-tacha" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>`;

export const tieneVideo = (p) => /^https:\/\//.test(p?.video_url || "");
/** El video en lugar de la foto. El preparador (video-subir.js) marca con "-mudo" los que no traen sonido. */
export const videoHtml = (p, clase) => `<video class="${clase}" data-video="${esc(p.video_url)}"${p.imagen_url ? ` poster="${esc(p.imagen_url)}"` : ""} muted loop playsinline disablepictureinpicture preload="none" aria-label="Video de ${esc(p.nombre)}"></video>
    <button type="button" class="cv-play" data-video-play aria-label="Ver el video de ${esc(p.nombre)}" hidden>${PLAY}</button>`;
export const sonidoHtml = (p) => /-mudo\.\w+$/.test(p.video_url) ? "" : `<button type="button" class="carta-rail-btn cv-sonido" data-video-sonido aria-pressed="false" aria-label="Sonido del video">${MUDO}</button>`;
export const marcaVideo = `<span class="cv-marca" aria-hidden="true">${PLAY}</span>`;

// Con ahorro de datos o menos movimiento, el cliente decide si lo ve.
const aPedido = () => matchMedia("(prefers-reduced-motion: reduce)").matches || navigator.connection?.saveData === true;
let sonido = false;

/** Maneja los videos que haya dentro de raiz (también los que lleguen después, llamando revisar). */
export function videosEn(raiz, { umbral = 0.6 } = {}) {
  let lista = [], actual = null;
  const boton = (v) => v.parentElement?.querySelector("[data-video-play]");
  const poner = (v, carga) => { if (!v.getAttribute("src")) v.src = v.dataset.video; if (carga) v.preload = "auto"; };
  async function ver(v, tocado) {
    poner(v, true); v.muted = !sonido;
    try { await v.play(); if (boton(v)) boton(v).hidden = true; }
    catch (e) {
      if (e.name === "AbortError") return;
      // Con sonido puede no dejar; sin sonido casi siempre sí.
      if (!v.muted) { sonido = false; marcar(); return ver(v, tocado); }
      if (boton(v)) boton(v).hidden = !!v.error;
    }
  }
  const marcar = () => raiz.querySelectorAll("[data-video-sonido]").forEach(b => b.setAttribute("aria-pressed", sonido));
  const ojo = new IntersectionObserver((es) => {
    for (const e of es) {
      const v = e.target;
      if (e.intersectionRatio < umbral) { v.pause(); if (actual === v) actual = null; continue; }
      actual = v; const i = lista.indexOf(v);
      if (aPedido()) { if (v.paused && boton(v)) boton(v).hidden = false; continue; }
      ver(v);
      // El siguiente se adelanta; los lejanos sueltan la memoria del celular.
      if (lista[i + 1]) poner(lista[i + 1], true);
      lista.forEach((x, j) => { if (Math.abs(j - i) > 3 && x.getAttribute("src")) { x.removeAttribute("src"); x.load(); } });
    }
  }, { root: raiz === document.body ? null : raiz, threshold: [0, umbral] });
  const revisar = () => {
    lista.filter(v => !v.isConnected).forEach(v => ojo.unobserve(v));
    lista = [...raiz.querySelectorAll("video[data-video]")];
    lista.forEach(v => { if (!v.dataset.listo) { v.dataset.listo = 1; v.muted = true; v.addEventListener("error", () => { if (boton(v)) boton(v).hidden = true; }); ojo.observe(v); } });
  };
  raiz.addEventListener("click", (e) => {
    const play = e.target.closest("[data-video-play]"), son = e.target.closest("[data-video-sonido]");
    if (play) { e.stopPropagation(); ver(play.parentElement.querySelector("video"), true); }
    if (son) { sonido = !sonido; marcar(); const v = son.closest("[data-carta-card]")?.querySelector("video"); if (v) { v.muted = !sonido; if (v.paused) ver(v, true); } }
  }, true);
  document.addEventListener("visibilitychange", () => { if (!actual?.isConnected) return; if (document.hidden) actual.pause(); else if (!aPedido()) ver(actual); });
  revisar();
  return revisar;
}
