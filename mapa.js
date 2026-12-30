/* ============================================================
   EL CLUB DE LA GENTE — Mapa de aliados
   El fondo es una imagen 3D de Fusagasugá (ver mapa-cine.js). No llama a
   ningún servicio de mapas de afuera.
   Un aliado sale en el mapa solo si en Admin le pusieron el pin. Los demás
   van en "Sin punto en el mapa": no se publica dónde vive quien atiende en casa.
   ============================================================ */
import { estadoPromo, promoVencida, tituloPromo, pctHtml, badgePromo } from "./promo-tarjeta.js?v=1";
import { cargarVista, enFoto, estiloCine, bordes, recuadro, zoomLleno } from "./mapa-cine.js?v=3";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const QUIETO = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MUNICIPIO = [[-74.5486, 4.2267], [-74.2756, 4.4231]];
const movil = () => innerWidth <= 1000;

let ALIADOS = [], filtro = "", elegido = null, yo = null, map = null, marcas = new Map(), puntoYo = null;

/* ---------- Datos ---------- */
async function cargar() {
  if (window.MAPA_DATOS) return window.MAPA_DATOS; // vista previa
  const { supabase } = await import("./supabase.js");
  const [a, p, u] = await Promise.all([
    supabase.from("aliados_publico").select("id, nombre, categoria, imagen_url, whatsapp, whatsapp_atencion, direccion").eq("activo", true).eq("contaclub_standalone", false).order("nombre"),
    supabase.from("promociones").select("*").eq("activa", true),
    supabase.from("aliados_mapa").select("aliado_id, lat, lng"),
  ]);
  if (a.error || u.error) throw a.error || u.error;
  const punto = new Map(u.data.map(x => [x.aliado_id, x]));
  return { aliados: a.data.map(x => ({ ...x, lat: punto.get(x.id)?.lat, lng: punto.get(x.id)?.lng })), promos: p.data || [] };
}
function preparar({ aliados, promos }) {
  ALIADOS = aliados.map(a => {
    const suyas = promos.filter(p => p.aliado_id === a.id && !promoVencida(p)).sort((x, y) => estadoPromo(y).hoy - estadoPromo(x).hoy);
    return { ...a, promos: suyas, hoy: suyas.find(p => estadoPromo(p).hoy), enMapa: Number.isFinite(a.lat) && Number.isFinite(a.lng), cats: (a.categoria || "").split(",").map(s => s.trim()).filter(Boolean) };
  });
  ALIADOS.forEach(a => { try { a.p = a.enMapa ? enFoto(a.lng, a.lat) : null; } catch { a.p = null; } });
}
const visibles = () => ALIADOS.filter(a => !filtro || (filtro === "hoy" ? a.hoy : a.cats.includes(filtro)));

const enVista = () => visibles().filter(a => a.p);

/* ---------- Distancia ---------- */
function metros(a) {
  if (!yo || !a.enMapa) return null;
  const r = Math.PI / 180, x = (a.lng - yo[0]) * r * Math.cos(yo[1] * r), y = (a.lat - yo[1]) * r;
  return Math.hypot(x, y) * 6371000;
}
const lejos = (m) => m < 1000 ? `a ${Math.max(10, Math.round(m / 10) * 10)} m` : `a ${(m / 1000).toFixed(1).replace(".", ",")} km`;

/* ---------- Panel ---------- */
const logo = (a) => a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="" loading="lazy">` : `<span class="mp-inicial">${esc((a.nombre || "?").trim()[0])}</span>`;
function pintarFiltros() {
  const cats = [...new Set(ALIADOS.flatMap(a => a.cats))].sort((a, b) => a.localeCompare(b, "es"));
  const l = [["", "Todos"], ...(ALIADOS.some(a => a.hoy) ? [["hoy", "Con promoción hoy"]] : []), ...cats.map(c => [c, c])];
  $("#mp-filtros").innerHTML = l.map(([v, t]) => `<button type="button" data-f="${esc(v)}" aria-pressed="${v === filtro}">${esc(t)}</button>`).join("");
}
function pintarLista() {
  const v = visibles(), en = v.filter(a => a.p), lej = v.filter(a => a.enMapa && !a.p), sin = v.filter(a => !a.enMapa);
  if (yo) [en, lej].forEach(l => l.sort((a, b) => metros(a) - metros(b)));
  const item = (a) => {
    const m = metros(a);
    const sub = [m != null ? lejos(m) : "", a.hoy ? `${badgePromo(a.hoy)} hoy` : a.cats[0]].filter(Boolean).join(" · ");
    return `<button type="button" class="mp-item" data-a="${esc(a.id)}">${logo(a)}<span><b>${esc(a.nombre)}</b><small class="${a.hoy ? "hoy" : ""}">${esc(sub)}</small></span></button>`;
  };
  $("#mp-lista").innerHTML = en.map(item).join("") + (lej.length ? `<h2>Por fuera de la imagen</h2><p>No alcanzan a salir en el mapa. Ábrelos para ver cómo llegar.</p>${lej.map(item).join("")}` : "") + (sin.length ? `<h2>Sin punto en el mapa</h2><p>Escríbeles para saber cómo atienden.</p>${sin.map(item).join("")}` : "");
  $("#mp-cuenta").textContent = !v.length ? "Ningún aliado con ese filtro" : en.length === v.length ? `${v.length} ${v.length === 1 ? "aliado" : "aliados"}` : `${en.length} en el mapa y ${v.length - en.length} ${lej.length ? "por fuera" : "sin punto"}`;
}
function pintarFicha(a) {
  const f = $("#mp-ficha");
  document.body.classList.toggle("con-ficha", !!a);
  f.hidden = !a;
  if (!a) { f.innerHTML = ""; return; }
  const wa = String(a.whatsapp_atencion || a.whatsapp || "").replace(/\D/g, "").replace(/^57(?=\d{10}$)/, ""), m = metros(a);
  f.innerHTML = `
    <div class="mp-fcab">${logo(a)}<div><h2>${esc(a.nombre)}</h2><p>${esc([a.cats.join(", "), m != null ? lejos(m) : ""].filter(Boolean).join(" · "))}</p></div>
      <button type="button" class="mp-cerrar" id="mp-cerrar" aria-label="Cerrar"><svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>
    ${a.promos.length ? a.promos.slice(0, 3).map(p => { const e = estadoPromo(p); return `<div class="mp-promo${e.hoy ? " hoy" : ""}"><strong>${pctHtml(p)}</strong><span>${esc(tituloPromo(p))}<em>${esc(e.txt)}</em></span></div>`; }).join("") : `<div class="mp-promo"><span>No tiene promociones por ahora.</span></div>`}
    <div class="mp-acc">
      <a class="pri" href="Directorio.html?abrir=${encodeURIComponent(a.id)}">Ver el aliado</a>
      ${a.enMapa ? `<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${a.lat},${a.lng}">Cómo llegar</a>` : ""}
      ${wa.length === 10 ? `<a target="_blank" rel="noopener" href="https://wa.me/57${wa}">WhatsApp</a>` : ""}
    </div>
    ${a.ejemplo ? `<p class="mp-nota">Ubicación de ejemplo. Falta poner la dirección real.</p>` : ""}`;
  f.scrollTop = 0;
}
function elegir(id, { volar = true } = {}) {
  elegido = ALIADOS.find(a => a.id === id) || null;
  pintarFicha(elegido);
  ajustar();
  if (elegido?.p && map && volar) mover({ center: elegido.p, zoom: Math.max(map.getZoom(), 5.2), padding: margen() }, 1500);
  pintarPines();
  if (elegido) $("#mp-cerrar").focus({ preventScroll: true });
}
let tAviso;
function aviso(t) { const e = $("#mp-aviso"); e.textContent = t; e.classList.add("on"); clearTimeout(tAviso); tAviso = setTimeout(() => e.classList.remove("on"), 4500); }

/* ---------- Logos en el mapa ---------- */
// Los que se montarían uno sobre otro se juntan en un círculo con el número.
function pintarPines() {
  if (!map) return;
  let grupos = enVista().map(a => ({ ...map.project(a.p), l: [a] }));
  // Se junta el par más cercano, una y otra vez, hasta que ninguno se tape.
  // De muy cerca ya no se juntan: así se ven los que comparten edificio.
  while (map.getZoom() < ACERCA - .05) {
    let par = null, min = 76;
    grupos.forEach((g, i) => grupos.slice(i + 1).forEach(h => {
      if (g.l[0] === elegido || h.l[0] === elegido) return;
      const d = Math.hypot((g.x - h.x) / 1.35, g.y - h.y); // más ancho que alto, por los nombres
      if (d < min) { min = d; par = [g, h]; }
    }));
    if (!par) break;
    const [g, h] = par, n = g.l.length, k = h.l.length;
    grupos = grupos.filter(x => x !== g && x !== h);
    grupos.push({ x: (g.x * n + h.x * k) / (n + k), y: (g.y * n + h.y * k) / (n + k), l: [...g.l, ...h.l] });
  }
  const vivos = new Set();
  for (const g of grupos) {
    const uno = g.l.length === 1, a = g.l[0], k = uno ? a.id : "g:" + g.l.map(x => x.id).sort().join();
    vivos.add(k);
    let m = marcas.get(k);
    if (!m) {
      const caja = document.createElement("div"), b = document.createElement("button");
      b.type = "button";
      if (uno) {
        b.className = `pin brota${a.hoy ? " hoy" : ""}`;
        b.setAttribute("aria-label", a.nombre + (a.hoy ? `, ${badgePromo(a.hoy)} hoy` : ""));
        const pct = a.hoy && /\d/.test(badgePromo(a.hoy)) ? badgePromo(a.hoy) : "";
        b.innerHTML = `<i></i><span class="pin__n">${esc(a.nombre)}</span><span class="pin__c">${logo(a).replace(' loading="lazy"', "")}</span>${pct ? `<span class="pin__p">${esc(pct)}</span>` : ""}`;
        b.onclick = (e) => { e.stopPropagation(); elegir(a.id); };
      } else {
        b.className = "grupo brota";
        b.setAttribute("aria-label", `${g.l.length} aliados. Acercar`);
        b.innerHTML = `${g.l.length}<small>aliados</small>`;
        b.onclick = (e) => { e.stopPropagation(); encuadrar(g.l); };
      }
      caja.append(b);
      const c = [0, 1].map(i => g.l.reduce((s, x) => s + x.p[i], 0) / g.l.length);
      m = new maplibregl.Marker({ element: caja, anchor: "bottom" }).setLngLat(c).addTo(map);
      marcas.set(k, m);
    }
    m.getElement().style.zIndex = a === elegido ? 5000 : Math.max(1, Math.round(g.y)); // el de adelante tapa al de atrás
    m.getElement().firstChild.classList.toggle("es", a === elegido);
  }
  for (const [k, m] of marcas) if (!vivos.has(k)) { m.remove(); marcas.delete(k); }
}

/* ---------- Cámara ---------- */
const margen = () => movil()
  ? { top: elegido ? 90 : 140, bottom: 10, left: 10, right: 10 }
  : { top: 80, bottom: 30, left: 400, right: 150 };
const mover = (o, ms) => QUIETO ? map.jumpTo(o) : map.flyTo({ ...o, duration: ms, essential: true });
// En el celular el mapa termina donde empieza el panel: así nada queda tapado.
const caja = $("#mapa");
function ajustar() {
  const b = movil() ? Math.max(0, Math.round(innerHeight - $(".mp-panel").getBoundingClientRect().top - 22)) + "px" : "";
  if (caja.style.bottom === b) return;
  caja.style.bottom = b;
  if (map) { map.resize(); map.setMinZoom(zoomLleno(caja.clientWidth, caja.clientHeight)); }
}
const SIN = { top: 0, bottom: 0, left: 0, right: 0 }, ACERCA = 6.2;
// La ciudad completa, llenando la pantalla
const general = () => ({ center: new maplibregl.LngLatBounds(recuadro(...(movil() ? [.587, 0, .947, 1] : [.29, 0, 1, 1]))).getCenter(), zoom: zoomLleno(caja.clientWidth, caja.clientHeight) + .02, padding: SIN });
const todoFusa = (ms = 2000) => mover(general(), ms);
// Si no caben todos, se queda con el grupo más junto (o con los más cercanos a "desde").
function encuadrar(l, ms = 1400, desde = null) {
  l = l.filter(a => a.p);
  if (!l.length) return;
  const p = margen(), padding = { top: p.top + 110, bottom: p.bottom + 20, left: p.left + 60, right: p.right + 60 };
  const medio = (i) => l.map(a => a.p[i]).sort((a, b) => a - b)[l.length >> 1];
  const o = desde || [medio(0), medio(1)], lejos = (a) => Math.hypot(a.p[0] - o[0], a.p[1] - o[1]);
  l = l.slice().sort((a, b) => lejos(a) - lejos(b));
  let c;
  for (;;) {
    const b = new maplibregl.LngLatBounds();
    l.forEach(a => b.extend(a.p));
    c = map.cameraForBounds(b, { padding, maxZoom: l.length > 1 ? ACERCA : 5.2 });
    if (l.length < 2 || (c && c.zoom >= map.getMinZoom())) break;
    l.pop();
  }
  mover({ center: c.center, zoom: Math.max(c.zoom, map.getMinZoom()), padding: SIN }, ms);
}

/* ---------- Dibujo del mapa ---------- */
function crearMapa() {
  const base = window.MAPA_BASE || new URL("mapa/", location.href).href;
  ajustar();
  const minimo = () => zoomLleno(caja.clientWidth, caja.clientHeight);
  map = new maplibregl.Map({
    container: "mapa", style: estiloCine(base), ...general(), minZoom: minimo(), maxZoom: ACERCA, maxBounds: bordes(), renderWorldCopies: false,
    dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false, pixelRatio: Math.min(devicePixelRatio || 1, 2),
    locale: { "AttributionControl.ToggleAttribution": "Mostrar fuentes", "Map.Title": "Mapa" },
  });
  map.touchZoomRotate.disableRotation(); map.keyboard.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true }), movil() ? "top-right" : "bottom-right");
  window.__mapa = map;
  addEventListener("resize", () => { ajustar(); map.setMinZoom(minimo()); });
  map.on("moveend", pintarPines);
  let toque = false;
  ["mousedown", "touchstart", "wheel"].forEach(e => map.on(e, () => { toque = true; }));
  map.on("click", () => { if (elegido) elegir(null); });
  map.once("load", () => {
    pintarPines();
    document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    // La entrada: primero toda la ciudad, luego baja hasta los aliados.
    setTimeout(() => { if (!toque && !elegido) encuadrar(enVista(), 3600); }, QUIETO ? 0 : 1600);
  });
}

/* ---------- Cerca de mí ---------- */
function cerca() {
  if (!navigator.geolocation) return aviso("Tu navegador no permite usar la ubicación.");
  aviso("Buscando dónde estás…");
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const p = [coords.longitude, coords.latitude];
    if (p[0] < MUNICIPIO[0][0] || p[0] > MUNICIPIO[1][0] || p[1] < MUNICIPIO[0][1] || p[1] > MUNICIPIO[1][1]) return aviso("Parece que no estás en Fusagasugá. Te mostramos todos los aliados.");
    yo = p;
    elegir(null);
    pintarLista();
    if (map) {
      if (!puntoYo) { const e = document.createElement("div"); e.className = "yo"; puntoYo = new maplibregl.Marker({ element: e }); }
      const f = enFoto(...p);
      if (f) { puntoYo.setLngLat(f).addTo(map); encuadrar([{ p: f }, ...enVista().sort((a, b) => metros(a) - metros(b)).slice(0, 3)], 1400, f); }
      else puntoYo.remove();
    }
    $("#mp-lista").scrollTo(0, 0);
    aviso("Listo: primero los que tienes más cerca.");
  }, () => aviso("No pudimos ver tu ubicación. Dale permiso en el navegador e inténtalo de nuevo."), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
}

/* ---------- Eventos ---------- */
$("#mp-filtros").addEventListener("click", (e) => {
  const b = e.target.closest("[data-f]"); if (!b) return;
  filtro = b.dataset.f;
  document.querySelectorAll("#mp-filtros button").forEach(x => x.setAttribute("aria-pressed", x === b));
  elegir(null); pintarLista();
  if (map) encuadrar(enVista());
});
$("#mp-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) elegir(b.dataset.a); });
$("#mp-ficha").addEventListener("click", (e) => { if (e.target.closest("#mp-cerrar")) elegir(null); });
$("#mp-cerca").addEventListener("click", cerca);
$("#mp-todo").addEventListener("click", () => { if (map) { elegir(null); todoFusa(); } });
addEventListener("keydown", (e) => { if (e.key === "Escape" && elegido) elegir(null); });

/* ---------- Arranque ---------- */
const vista = cargarVista(window.MAPA_BASE || new URL("mapa/", location.href).href).catch((e) => { console.error("mapa:", e); return null; });
try {
  const datos = await cargar();
  await vista;
  preparar(datos);
  pintarFiltros(); pintarLista();
} catch (e) {
  console.error("mapa:", e);
  $("#mp-cuenta").textContent = "No pudimos cargar los aliados. Revisa tu conexión y vuelve a entrar.";
}
try { if (!(await vista)) throw new Error("sin imagen"); crearMapa(); } catch (e) {
  console.error("mapa:", e);
  map = null;
  $(".mp-ctrl").hidden = true;
  aviso("Este dispositivo no puede mostrar el mapa. Aquí tienes la lista de aliados.");
}
