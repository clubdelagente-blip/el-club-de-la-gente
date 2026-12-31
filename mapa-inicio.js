/* ============================================================
   EL CLUB DE LA GENTE — El mapa de la portada
   La misma imagen 3D y los mismos logos de Mapa.html, quietos: aquí no
   se carga MapLibre. Encuadra a los aliados según el tamaño de la caja.
   ============================================================ */
import { cargarVista, enPixel } from "./mapa-cine.js?v=5";
import { capaPines, locales } from "./mapa-pines.js?v=1";
import { estadoPromo, promoVencida, badgePromo } from "./promo-tarjeta.js?v=1";

const caja = document.getElementById("mapa-l-foto"), base = new URL("mapa/", import.meta.url).href;
const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
let V, puntos = [], capa = null, foto = null, ultimo = "";

function encuadre(W, H) {
  const min = Math.max(W / V.ancho, H / V.alto) * 1.002, m = W < 700 ? 30 : 70, arriba = W < 700 ? 90 : 120, abajo = 40;
  let l = puntos.slice(), x0, x1, y0, y1, e;
  const medio = (i) => puntos.map(p => p.p[i]).sort((a, b) => a - b)[puntos.length >> 1];
  if (!l.length) return { e: min, x: V.ancho * .72, y: V.alto * .5 };
  const o = [medio(0), medio(1)];
  l.sort((a, b) => Math.hypot(a.p[0] - o[0], a.p[1] - o[1]) - Math.hypot(b.p[0] - o[0], b.p[1] - o[1]));
  for (;;) { // si no caben todos, el más lejano sale en el borde
    const xs = l.map(p => p.p[0]), ys = l.map(p => p.p[1]);
    x0 = Math.min(...xs); x1 = Math.max(...xs); y0 = Math.min(...ys); y1 = Math.max(...ys);
    e = Math.min((W - 2 * m) / Math.max(1, x1 - x0), (H - arriba - abajo) / Math.max(1, y1 - y0));
    if (e >= min || l.length < 2) break;
    l.pop();
  }
  e = Math.max(min, Math.min(e, .22));
  return { e, x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (arriba - abajo) / 2 / e };
}
function pintar() {
  const W = caja.clientWidth, H = caja.clientHeight, clave = W + "x" + H + ":" + puntos.length;
  if (!W || clave === ultimo) return;
  ultimo = clave;
  const { e, x, y } = encuadre(W, H);
  const iz = Math.max(0, Math.min(V.ancho * e - W, x * e - W / 2)), ar = Math.max(0, Math.min(V.alto * e - H, y * e - H / 2));
  // Los cuadritos con el detalle justo para esta pantalla
  const n = Math.max(0, Math.min(4, Math.floor(Math.log2(1 / (e * Math.min(devicePixelRatio || 1, 2)))))), z = 6 - n, t = 256 * 2 ** n;
  const nueva = document.createElement("div"); nueva.className = "mapa-l__img";
  for (let i = Math.floor((iz / e + V.ox) / t); i * t < (iz + W) / e + V.ox; i++) for (let j = Math.floor((ar / e + V.oy) / t); j * t < (ar + H) / e + V.oy; j++) {
    const g = new Image(); g.alt = ""; g.decoding = "async"; g.src = `${base}cine/${z}/${i}/${j}.webp?v=3`;
    g.style.cssText = `left:${(i * t - V.ox) * e - iz}px;top:${(j * t - V.oy) * e - ar}px;width:${t * e + .6}px;height:${t * e + .6}px`;
    nueva.append(g);
  }
  foto ? foto.replaceWith(nueva) : caja.prepend(nueva);
  foto = nueva;
  if (!puntos.length) return;
  capa ||= capaPines(caja, { enlace: (t) => `Mapa.html?desde=inicio&aliado=${encodeURIComponent(t.a.id)}${t.s ? `&sede=${encodeURIComponent(t.s)}` : ""}` });
  capa.remedir();
  const items = puntos.map(q => ({ ...q, x: q.p[0] * e - iz, y: q.p[1] * e - ar }));
  capa.pintar(items, { x0: 6, y0: W < 700 ? 44 : 34, x1: W - 6, y1: H - 24 }, { bordes: true, vueltas: 260 });
}
async function arrancar() {
  const { pedir, aliados } = window.CLUB;
  const datos = Promise.all([aliados, pedir("aliados_mapa?select=*"), pedir("promociones?select=*&activa=eq.true").catch(() => [])]);
  datos.catch(() => {});
  V = await cargarVista(base);
  try {
    const [as, u, ps] = await datos;
    puntos = as.flatMap(a => {
      const hoy = ps.find(p => p.aliado_id === a.id && !promoVencida(p) && estadoPromo(p).hoy), b = { ...a, hoy, insignia: hoy ? badgePromo(hoy) : "" }, l = locales(u, a.id);
      return l.map(s => ({ k: a.id + ":" + s.id, s: s.id, a: b, sede: l.length < 2 ? "" : s.nombre || (s.id ? "Otra sede" : "Principal"), p: enPixel(s.lng, s.lat) }));
    }).filter(q => q.p);
  } catch (e) { console.error("mapa inicio:", e); } // sin aliados queda la ciudad sola
  await document.fonts?.ready;
  pintar();
  if (!quieto) caja.classList.add("entra");
  new ResizeObserver(pintar).observe(caja);
}
if (caja && window.CLUB?.pedir) {
  const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); arrancar().catch(e => console.error("mapa inicio:", e)); } }, { rootMargin: "500px" });
  o.observe(caja);
}
