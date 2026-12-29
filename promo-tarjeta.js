/* ============================================================
   EL CLUB DE LA GENTE — Tarjeta de promoción del perfil del aliado
   La usan Directorio (directorio.js) y la vista previa de Admin.
   Estilos: promo-tarjeta.css
   ============================================================ */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cop = (n) => "$" + Math.max(0, Math.round(n || 0)).toLocaleString("es-CO");
export const esVideo = (url) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url || "");

export function mediosPromo(p) {
  const m = Array.isArray(p.fotos_urls) && p.fotos_urls.length ? p.fotos_urls : [p.foto_url];
  return m.filter(Boolean).slice(0, 4);
}
export function pctDerivada(p) {
  if (p.tipo !== "porcentaje") return null;
  if (p.descuento_pct) return p.descuento_pct;
  if (p.precio_normal && p.ahorro_fijo) return Math.round((p.ahorro_fijo / p.precio_normal) * 100);
  return null;
}
export function badgePromo(p) {
  const pct = pctDerivada(p);
  if (p.tipo === "porcentaje") return pct != null ? `${pct}%` : "Descuento";
  if (p.tipo === "2x1") return "2×1";
  if (p.tipo === "monto_fijo") return p.ahorro_fijo ? `-${cop(p.ahorro_fijo)}` : "Descuento";
  if (p.tipo === "precio_especial") return p.precio_descuento != null ? cop(p.precio_descuento) : "Precio especial";
  if (p.tipo === "regalo") return "Gratis";
  return "Promo";
}
export const tituloPromo = (p) => p.titulo || (p.descripcion || "").split("\n")[0].slice(0, 80) || "Promoción";

/* ---------- Cuándo aplica (siempre hora Colombia) ---------- */
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const SEMANA = [...DIAS.slice(1), "domingo"];
const DIA_LEE = { lunes: "lunes", martes: "martes", miercoles: "miércoles", jueves: "jueves", viernes: "viernes", sabado: "sábado", domingo: "domingo" };
const fechaLee = (f) => new Date(f + "T12:00:00").toLocaleDateString("es-CO", { day: "numeric", month: "long" });
const ahoraCo = () => new Date(Date.now() - 5 * 3600 * 1000);

export const promoVencida = (p) => !!p.fecha_fin && p.fecha_fin < ahoraCo().toISOString().slice(0, 10);

function diasLee(dias) {
  const o = SEMANA.filter(d => dias.includes(d)), i = o.map(d => SEMANA.indexOf(d));
  if (o.length > 2 && i.every((v, k) => !k || v === i[k - 1] + 1)) return `De ${DIA_LEE[o[0]]} a ${DIA_LEE[o[o.length - 1]]}`;
  const plural = o.map(d => DIA_LEE[d] + (/o$/.test(d) ? "s" : ""));
  return `Solo ${plural.length > 1 ? `${plural.slice(0, -1).join(", ")} y ${plural[plural.length - 1]}` : plural[0]}`;
}
// { hoy: ¿se puede usar en este momento?, txt: cómo decirlo en la tarjeta }
export function estadoPromo(p) {
  if (promoVencida(p)) return { hoy: false, txt: `Venció el ${fechaLee(p.fecha_fin)}` };
  if (p.es_cumpleanos) return { hoy: false, cumple: true, txt: "El día de tu cumpleaños" };
  const co = ahoraCo(), hoy = co.toISOString().slice(0, 10), hora = co.toISOString().slice(11, 16);
  if (p.fecha_inicio && p.fecha_inicio > hoy) return { hoy: false, txt: `Desde el ${fechaLee(p.fecha_inicio)}` };
  const ini = (p.hora_inicio || "").slice(0, 5), fin = (p.hora_fin || "").slice(0, 5);
  const horario = ini && fin ? `de ${ini} a ${fin}` : ini ? `desde las ${ini}` : fin ? `hasta las ${fin}` : "";
  const dias = p.dias_aplica?.length && p.dias_aplica.length < 7 ? p.dias_aplica : null;
  if (dias && !dias.includes(DIAS[co.getUTCDay()])) return { hoy: false, txt: diasLee(dias) + (horario ? `, ${horario}` : "") };
  const dentro = ini && fin && ini > fin ? (hora >= ini || hora <= fin) : (!ini || hora >= ini) && (!fin || hora <= fin);
  if (!dentro) return { hoy: false, txt: `Hoy ${horario}` };
  return { hoy: true, txt: "Disponible hoy" + (horario ? `, ${horario}` : p.fecha_fin ? `, hasta el ${fechaLee(p.fecha_fin)}` : "") };
}
export function condicionesPromo(p) {
  const c = [];
  if (p.monto_minimo) c.push(`Compra mínima ${cop(p.monto_minimo)}`);
  // Si el título ya nombra el producto ("Migao casero"), no se repite.
  if (p.aplica_a === "producto_especifico" && p.producto_especifico && !tituloPromo(p).toLowerCase().includes(p.producto_especifico.trim().toLowerCase())) c.push(`Solo en ${p.producto_especifico}`);
  if (p.solo_premium) c.push("Solo Premium y Vitalicia");
  return c;
}

/* ---------- HTML ---------- */
export const pctHtml = (p) => `<span class="pr-pct">${p.tipo === "porcentaje" && p.pct_hasta ? "<small>Hasta</small> " : ""}${esc(badgePromo(p))}</span>`;
export function precioHtml(p) {
  if (!p.precio_normal || p.pct_hasta || !["porcentaje", "monto_fijo", "precio_especial"].includes(p.tipo)) return "";
  const pct = pctDerivada(p);
  const nuevo = p.precio_descuento ?? (p.ahorro_fijo ? p.precio_normal - p.ahorro_fijo : pct ? p.precio_normal * (1 - pct / 100) : null);
  if (nuevo == null || nuevo >= p.precio_normal) return "";
  return `<span class="pr-precio"><s><span class="pr-oculto">Antes </span>${cop(p.precio_normal)}</s> <b><span class="pr-oculto">ahora </span>${cop(nuevo)}</b></span>`;
}
export function estadoHtml(p) {
  const e = estadoPromo(p);
  return `<span class="pr-estado${e.hoy ? " es-hoy" : ""}">${esc(e.txt)}</span>${condicionesPromo(p).map(c => `<span class="pr-estado">${esc(c)}</span>`).join("")}`;
}
export function tarjetaPromo(p, cc) {
  const medios = mediosPromo(p);
  // Los flyers ya traen todo escrito dentro de la imagen: se muestran enteros.
  const flyer = medios.length === 1 && medios[0].includes("flyer=1");
  const portada = medios.find(u => !esVideo(u)) || medios[0];
  const media = !portada ? "" : esVideo(portada)
    ? `<video src="${esc(portada)}#t=0.1" muted playsinline preload="metadata"></video>`
    : `<img src="${esc(portada)}" alt="" loading="lazy">`;
  return `
  <button type="button" class="pr-card${flyer ? " pr-card--flyer" : ""}" id="promo-${esc(p.id)}" data-ver-promo="${esc(p.id)}" style="--pr-cc:${cc}">
    <span class="pr-foto${media ? "" : " sin-foto"}">${media}${pctHtml(p)}</span>
    <span class="pr-txt">
      <span class="pr-tit">${esc(tituloPromo(p))}</span>
      ${precioHtml(p)}
      <span class="pr-estados">${estadoHtml(p)}</span>
    </span>
  </button>`;
}
