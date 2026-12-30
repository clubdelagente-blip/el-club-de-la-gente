/* ============================================================
   EL CLUB DE LA GENTE — Mapa de aliados
   El mapa vive en /mapa (calles de OpenStreetMap y veredas del DANE ya
   recortadas; se rehace con mapa/fuente/generar.py). No llama a ningún
   servicio de mapas de afuera.
   Un aliado sale en el mapa solo si tiene lat y lng. Los demás van en
   "Sin local en el mapa": no se publica dónde vive quien atiende en casa.
   ============================================================ */
import { estadoPromo, promoVencida, tituloPromo, pctHtml, badgePromo } from "./promo-tarjeta.js?v=1";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const QUIETO = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CENTRO = [-74.3645, 4.3405];
const MUNICIPIO = [[-74.5486, 4.2267], [-74.2756, 4.4231]];
const movil = () => innerWidth <= 1000;

let ALIADOS = [], filtro = "", elegido = null, yo = null, map = null, marcas = new Map(), puntoYo = null;

/* ---------- Datos ---------- */
async function cargar() {
  if (window.MAPA_DATOS) return window.MAPA_DATOS; // vista previa
  const { supabase } = await import("./supabase.js");
  const [a, p] = await Promise.all([
    supabase.from("aliados_publico").select("id, nombre, categoria, imagen_url, whatsapp, whatsapp_atencion, direccion, lat, lng").eq("activo", true).eq("contaclub_standalone", false).order("nombre"),
    supabase.from("promociones").select("*").eq("activa", true),
  ]);
  if (a.error) throw a.error;
  return { aliados: a.data, promos: p.data || [] };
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
  $("#mp-lista").innerHTML = en.map(item).join("") + (sin.length ? `<h2>Sin local en el mapa</h2><p>Atienden a domicilio o por WhatsApp.</p>${sin.map(item).join("")}` : "");
  $("#mp-cuenta").textContent = !v.length ? "Ningún aliado con ese filtro" : en.length === v.length ? `${v.length} ${v.length === 1 ? "aliado" : "aliados"}` : `${en.length} en el mapa y ${sin.length} sin local`;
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
  if (elegido?.enMapa && map && volar) mover({ center: [elegido.lng, elegido.lat], zoom: Math.max(map.getZoom(), 17), pitch: 58, padding: margen() }, 1500);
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
  ? { top: 90, bottom: elegido ? Math.min(innerHeight * .55, 400) : 210, left: 10, right: 10 }
  : { top: 80, bottom: 30, left: 400, right: 30 };
const mover = (o, ms) => QUIETO ? map.jumpTo(o) : map.flyTo({ ...o, duration: ms, essential: true });
function todoFusa(ms = 2200) {
  const c = map.cameraForBounds(MUNICIPIO, { padding: { ...margen(), ...(movil() ? { left: 16, right: 16 } : { right: 160 }) } });
  mover({ center: c.center, zoom: c.zoom, pitch: 30, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } }, ms);
}
function encuadrar(l, ms = 1400) {
  if (!l.length) return;
  const b = new maplibregl.LngLatBounds();
  l.forEach(a => b.extend([a.lng, a.lat]));
  const p = margen();
  const c = map.cameraForBounds(b, { padding: { top: p.top + 70, bottom: p.bottom + 20, left: p.left + 40, right: p.right + 40 }, maxZoom: 18.5, bearing: -18 });
  mover({ center: c.center, zoom: Math.min(c.zoom, 18.5), pitch: 52, bearing: -18, padding: { top: 0, bottom: 0, left: 0, right: 0 } }, ms);
}

/* ---------- Dibujo del mapa ---------- */
const VEREDAS = ["#BFE2AE", "#FFDF85", "#F8BE9C", "#A6D8E7", "#D5C8EE", "#F5C3D2"];
const VECINOS = [["Silvania", -74.402, 4.412], ["Arbeláez", -74.428, 4.262], ["Pasca", -74.285, 4.33], ["Tibacuy", -74.475, 4.348], ["Pandi", -74.49, 4.225], ["Sibaté", -74.262, 4.43]];
const z = (...p) => ["interpolate", ["linear"], ["zoom"], ...p];
const via = (...c) => ["in", ["get", "class"], ["literal", c]];
const GRANDES = via("motorway", "trunk", "primary", "secondary", "tertiary");
const MEDIAS = via("minor", "service", "track", "busway", "bus_guideway");
function estilo(base) {
  const t = (id, sl, type, paint, extra = {}) => ({ id, type, source: "fusa", "source-layer": sl, paint, ...extra });
  const g = (id, tipo, type, paint, extra = {}) => ({ id, type, source: "ver", filter: ["==", ["get", "t"], tipo], paint, ...extra });
  const texto = (color, halo) => ({ "text-color": color, "text-halo-color": halo, "text-halo-width": 1.6 });
  // El canto amarillo de la isla: la misma silueta corrida hacia abajo.
  const canto = [14, 11, 8, 5, 3].map((d, i) => g("canto" + i, "isla", "fill", { "fill-color": i ? "#F5C518" : "#C99B06", "fill-translate": [0, d], "fill-translate-anchor": "viewport", "fill-antialias": true }, { maxzoom: 13.5 }));
  return {
    version: 8,
    glyphs: base + "letras/{fontstack}/{range}.pbf",
    light: { anchor: "viewport", color: "#fff", intensity: .32, position: [1.3, 200, 35] },
    sources: {
      fusa: { type: "vector", tiles: [base + "{z}/{x}/{y}.pbf"], minzoom: 10, maxzoom: 14, bounds: MUNICIPIO.flat(), attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · OpenMapTiles · Veredas: DANE' },
      ver: { type: "geojson", data: base + "fusagasuga.json" },
      vecinos: { type: "geojson", data: { type: "FeatureCollection", features: VECINOS.map(([n, x, y]) => ({ type: "Feature", properties: { n }, geometry: { type: "Point", coordinates: [x, y] } })) } },
    },
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": "#0A4F2A" } },
      ...canto,
      g("tierra", "isla", "fill", { "fill-color": "#F1F4E6" }),
      g("veredas", "vereda", "fill", { "fill-color": ["match", ["get", "c"], ...VEREDAS.flatMap((c, i) => [i, c]), "#fff"], "fill-opacity": z(12, 1, 14.5, .28) }),
      t("bosque", "landcover", "fill", { "fill-color": "#8CC77F", "fill-opacity": z(11, .25, 14, .5) }, { filter: via("wood", "grass") }),
      t("parque", "park", "fill", { "fill-color": "#8CC77F", "fill-opacity": .35 }),
      g("casco", "casco", "fill", { "fill-color": "#FFFFFF", "fill-opacity": z(12, 1, 14.5, .55) }),
      t("verdes", "landuse", "fill", { "fill-color": "#BFE2AE" }, { filter: via("cemetery", "pitch", "stadium", "playground", "school", "university", "college") }),
      g("lindes", "vereda", "line", { "line-color": "#fff", "line-width": z(10, 1.4, 14, 3), "line-opacity": z(12.5, 1, 15, .3) }, { layout: { "line-join": "round" } }),
      t("rio", "waterway", "line", { "line-color": "#5FB4D1", "line-width": z(10, .7, 13, 1.6, 17, 6) }, { layout: { "line-cap": "round" } }),
      t("agua", "water", "fill", { "fill-color": "#7CC5DD" }),
      t("calles-b", "transportation", "line", { "line-color": "#CFD6C6", "line-width": z(13, .8, 16, 9, 18, 26) }, { filter: MEDIAS, minzoom: 12.5, layout: { "line-cap": "round", "line-join": "round" } }),
      t("vias-b", "transportation", "line", { "line-color": "#B98E05", "line-width": z(10, 1.6, 13, 4.6, 16, 16, 18, 40) }, { filter: GRANDES, layout: { "line-cap": "round", "line-join": "round" } }),
      t("calles", "transportation", "line", { "line-color": "#fff", "line-width": z(13, .4, 16, 7, 18, 23) }, { filter: MEDIAS, minzoom: 13, layout: { "line-cap": "round", "line-join": "round" } }),
      t("sendas", "transportation", "line", { "line-color": "#B9C4AE", "line-width": 1.6, "line-dasharray": [2, 2] }, { filter: via("path"), minzoom: 15 }),
      t("vias", "transportation", "line", { "line-color": "#F5C518", "line-width": z(10, 1, 13, 3.2, 16, 13, 18, 35) }, { filter: GRANDES, layout: { "line-cap": "round", "line-join": "round" } }),
      t("casas", "building", "fill-extrusion", { "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 5], 4, "#FBF3E4", 14, "#F6D9BF", 30, "#EDB695"], "fill-extrusion-height": z(14, 0, 15.2, ["*", 1.5, ["coalesce", ["get", "render_height"], 5]]), "fill-extrusion-opacity": .96, "fill-extrusion-vertical-gradient": true }, { minzoom: 14 }),
      t("n-calles", "transportation_name", "symbol", texto("#4E5852", "#fff"), { minzoom: 15, layout: { "text-field": ["get", "name"], "text-font": ["figtree"], "text-size": z(15, 11.5, 18, 15), "symbol-placement": "line", "text-rotation-alignment": "map", "text-pitch-alignment": "viewport" } }),
      t("n-poi", "poi", "symbol", texto("#1B5E7D", "#fff"), { minzoom: 15.5, layout: { "text-field": ["get", "name"], "text-font": ["figtree"], "text-size": 13, "text-max-width": 8 } }),
      t("n-barrios", "place", "symbol", texto("#0A4F2A", "#fff"), { minzoom: 13.6, maxzoom: 16.8, filter: via("neighbourhood", "quarter"), layout: { "text-field": ["get", "name"], "text-font": ["figtree"], "text-size": z(13.6, 12, 16, 15), "text-max-width": 7, "text-padding": 10 } }),
      g("n-veredas", "nombre", "symbol", texto("#1B211E", "rgba(255,255,255,.75)"), { maxzoom: 14, layout: { "text-field": ["get", "n"], "text-font": ["figtree"], "text-size": z(10, 10.5, 12, 15), "text-max-width": 6, "symbol-sort-key": ["-", 0, ["get", "a"]], "text-padding": 1 } }),
      { id: "n-vecinos", type: "symbol", source: "vecinos", maxzoom: 13.5, layout: { "text-field": ["get", "n"], "text-font": ["figtree"], "text-size": 14, "text-allow-overlap": false }, paint: { "text-color": "#BFE2AE" } },
    ],
  };
}
function crearMapa() {
  const base = window.MAPA_BASE || new URL("mapa/", location.href).href;
  map = new maplibregl.Map({
    container: "mapa", style: estilo(base), bounds: MUNICIPIO, fitBoundsOptions: { padding: { ...margen(), ...(movil() ? {} : { right: 160 }) } }, pitch: 30,
    minZoom: 9.4, maxZoom: 19, maxPitch: 65, maxBounds: [[-74.95, 3.95], [-73.95, 4.72]], attributionControl: false,
    locale: { "AttributionControl.ToggleAttribution": "Mostrar fuentes", "Map.Title": "Mapa" },
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), movil() ? "top-right" : "bottom-right");
  window.__mapa = map;
  map.on("moveend", pintarPines);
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
