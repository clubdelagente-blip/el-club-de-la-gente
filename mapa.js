/* ============================================================
   EL CLUB DE LA GENTE — Mapa de aliados
   El mapa vive en /mapa (calles de OpenStreetMap y veredas del DANE ya
   recortadas; se rehace con mapa/fuente/generar.py). No llama a ningún
   servicio de mapas de afuera.
   Un aliado sale en el mapa solo si en Admin le pusieron el pin. Los demás
   van en "Sin punto en el mapa": no se publica dónde vive quien atiende en casa.
   ============================================================ */
import { estadoPromo, promoVencida, tituloPromo, pctHtml, badgePromo } from "./promo-tarjeta.js?v=1";
import { estilo, MUNICIPIO, ponerTechos } from "./mapa-dibujo.js?v=2";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const QUIETO = matchMedia("(prefers-reduced-motion: reduce)").matches;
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
}
const visibles = () => ALIADOS.filter(a => !filtro || (filtro === "hoy" ? a.hoy : a.cats.includes(filtro)));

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
  const v = visibles(), en = v.filter(a => a.enMapa), sin = v.filter(a => !a.enMapa);
  if (yo) en.sort((a, b) => metros(a) - metros(b));
  const item = (a) => {
    const m = metros(a);
    const sub = [m != null ? lejos(m) : "", a.hoy ? `${badgePromo(a.hoy)} hoy` : a.cats[0]].filter(Boolean).join(" · ");
    return `<button type="button" class="mp-item" data-a="${esc(a.id)}">${logo(a)}<span><b>${esc(a.nombre)}</b><small class="${a.hoy ? "hoy" : ""}">${esc(sub)}</small></span></button>`;
  };
  $("#mp-lista").innerHTML = en.map(item).join("") + (sin.length ? `<h2>Sin punto en el mapa</h2><p>Escríbeles para saber cómo atienden.</p>${sin.map(item).join("")}` : "");
  $("#mp-cuenta").textContent = !v.length ? "Ningún aliado con ese filtro" : en.length === v.length ? `${v.length} ${v.length === 1 ? "aliado" : "aliados"}` : `${en.length} en el mapa y ${sin.length} sin punto`;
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
  if (elegido?.enMapa && map && volar) mover({ center: [elegido.lng, elegido.lat], zoom: Math.max(map.getZoom(), 17), pitch: 62, padding: margen() }, 1500);
  pintarPines();
  if (elegido) $("#mp-cerrar").focus({ preventScroll: true });
}
let tAviso;
function aviso(t) { const e = $("#mp-aviso"); e.textContent = t; e.classList.add("on"); clearTimeout(tAviso); tAviso = setTimeout(() => e.classList.remove("on"), 4500); }

/* ---------- Logos en el mapa ---------- */
// Los que se montarían uno sobre otro se juntan en un círculo con el número.
function pintarPines() {
  if (!map) return;
  let grupos = visibles().filter(a => a.enMapa).map(a => ({ ...map.project([a.lng, a.lat]), l: [a] }));
  // Se junta el par más cercano, una y otra vez, hasta que ninguno se tape.
  // De muy cerca ya no se juntan: así se ven los que comparten edificio.
  while (map.getZoom() < 18.4) {
    let par = null, min = 62;
    grupos.forEach((g, i) => grupos.slice(i + 1).forEach(h => {
      if (g.l[0] === elegido || h.l[0] === elegido) return;
      const d = Math.hypot(g.x - h.x, g.y - h.y);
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
        b.innerHTML = `<i></i><span class="pin__c">${logo(a).replace(' loading="lazy"', "")}</span>${pct ? `<span class="pin__p">${esc(pct)}</span>` : ""}<span class="pin__n">${esc(a.nombre)}</span>`;
        b.onclick = (e) => { e.stopPropagation(); elegir(a.id); };
      } else {
        b.className = "grupo brota";
        b.setAttribute("aria-label", `${g.l.length} aliados. Acercar`);
        b.innerHTML = `${g.l.length}<small>aliados</small>`;
        b.onclick = (e) => { e.stopPropagation(); encuadrar(g.l); };
      }
      caja.append(b);
      const c = uno ? [a.lng, a.lat] : [0, 1].map(i => g.l.reduce((s, x) => s + (i ? x.lat : x.lng), 0) / g.l.length);
      m = new maplibregl.Marker({ element: caja, anchor: "bottom", opacityWhenCovered: "1" }).setLngLat(c).addTo(map);
      marcas.set(k, m);
    }
    m.getElement().style.zIndex = a === elegido ? 5000 : Math.max(1, Math.round(g.y)); // el de adelante tapa al de atrás
    m.getElement().firstChild.classList.toggle("es", a === elegido);
  }
  for (const [k, m] of marcas) if (!vivos.has(k)) { m.remove(); marcas.delete(k); }
}

/* ---------- Cámara ---------- */
const margen = () => movil()
  ? { top: 90, bottom: elegido ? Math.min(innerHeight * .55, 400) : 210, left: 10, right: 10 }
  : { top: 80, bottom: 30, left: 400, right: 30 };
const mover = (o, ms) => QUIETO ? map.jumpTo(o) : map.flyTo({ ...o, duration: ms, essential: true });
function todoFusa(ms = 2200) {
  const c = map.cameraForBounds(MUNICIPIO, { padding: { ...margen(), ...(movil() ? { left: 16, right: 16 } : { left: 440, right: 160 }) } });
  mover({ center: c.center, zoom: c.zoom, pitch: 42, bearing: -8, padding: { top: 0, bottom: 0, left: 0, right: 0 } }, ms);
}
function encuadrar(l, ms = 1400) {
  if (!l.length) return;
  const b = new maplibregl.LngLatBounds();
  l.forEach(a => b.extend([a.lng, a.lat]));
  const p = margen();
  const c = map.cameraForBounds(b, { padding: { top: p.top + 70, bottom: p.bottom + 20, left: p.left + 40, right: p.right + 40 }, maxZoom: 18.5, bearing: -18 });
  mover({ center: c.center, zoom: Math.min(c.zoom, 18.5), pitch: 58, bearing: -18, padding: { top: 0, bottom: 0, left: 0, right: 0 } }, ms);
}

/* ---------- Dibujo del mapa ---------- */
function crearMapa() {
  const base = window.MAPA_BASE || new URL("mapa/", location.href).href;
  map = new maplibregl.Map({
    container: "mapa", style: estilo(base), bounds: MUNICIPIO, fitBoundsOptions: { padding: { ...margen(), ...(movil() ? { left: 16, right: 16 } : { left: 440, right: 160 }) } }, pitch: 42, bearing: -8,
    minZoom: 9.4, maxZoom: 19, maxPitch: 72, maxBounds: [[-74.98, 3.76], [-73.82, 4.89]], attributionControl: false, pixelRatio: Math.min(devicePixelRatio || 1, 2),
    locale: { "AttributionControl.ToggleAttribution": "Mostrar fuentes", "Map.Title": "Mapa" },
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), movil() ? "top-right" : "bottom-right");
  window.__mapa = map;
  map.on("style.load", () => ponerTechos(map));
  map.on("moveend", pintarPines);
  // El relieve llega después que los pines: en cada cuadro se vuelven a apoyar en el suelo.
  map.on("render", () => [...marcas.values(), puntoYo].forEach(m => m && m.setLngLat(m.getLngLat())));
  let toque = false;
  ["mousedown", "touchstart", "wheel"].forEach(e => map.on(e, () => { toque = true; }));
  map.on("click", () => { if (elegido) elegir(null); });
  map.once("load", () => {
    pintarPines();
    document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
    // La entrada: primero todo el municipio, luego baja hasta los aliados.
    setTimeout(() => { if (!toque && !elegido) encuadrar(visibles().filter(a => a.enMapa), 3800); }, QUIETO ? 0 : 1300);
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
      puntoYo.setLngLat(p).addTo(map);
      encuadrar([{ lng: p[0], lat: p[1] }, ...visibles().filter(a => a.enMapa).sort((a, b) => metros(a) - metros(b)).slice(0, 3)]);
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
  if (map) encuadrar(visibles().filter(a => a.enMapa));
});
$("#mp-lista").addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) elegir(b.dataset.a); });
$("#mp-ficha").addEventListener("click", (e) => { if (e.target.closest("#mp-cerrar")) elegir(null); });
$("#mp-cerca").addEventListener("click", cerca);
$("#mp-todo").addEventListener("click", () => { if (map) { elegir(null); todoFusa(); } });
addEventListener("keydown", (e) => { if (e.key === "Escape" && elegido) elegir(null); });

/* ---------- Arranque ---------- */
try {
  preparar(await cargar());
  pintarFiltros(); pintarLista();
} catch (e) {
  console.error("mapa:", e);
  $("#mp-cuenta").textContent = "No pudimos cargar los aliados. Revisa tu conexión y vuelve a entrar.";
}
try { crearMapa(); } catch (e) {
  console.error("mapa:", e);
  map = null;
  $(".mp-ctrl").hidden = true;
  aviso("Este dispositivo no puede mostrar el mapa. Aquí tienes la lista de aliados.");
}
