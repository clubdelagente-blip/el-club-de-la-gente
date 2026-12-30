/* ============================================================
   EL CLUB DE LA GENTE — Cómo se dibuja el mapa de Fusagasugá
   Lo usan Mapa.html (mapa.js) y Admin (ubicar-aliados.js).
   Foto y relieve: mapa/fuente/satelite.py · Calles y veredas:
   generar.py · Casas, sombras y árboles: casas.py.
   ============================================================ */
export const MUNICIPIO = [[-74.5486, 4.2267], [-74.2756, 4.4231]];
const FOTO = [-74.66, 4.12, -74.16, 4.53];
const LEJOS = [-75.05, 3.70, -73.75, 4.95];
const VECINOS = [["Silvania", -74.3875, 4.4036], ["Arbeláez", -74.4156, 4.2725], ["Pasca", -74.3011, 4.3081], ["Tibacuy", -74.4528, 4.3483], ["Pandi", -74.4861, 4.1906], ["Granada", -74.3508, 4.5189]];
const z = (...p) => ["interpolate", ["linear"], ["zoom"], ...p];
const via = (...c) => ["in", ["get", "class"], ["literal", c]];
const GRANDES = via("motorway", "trunk", "primary", "secondary", "tertiary");
const MEDIAS = via("minor", "service", "busway", "bus_guideway", "raceway");
const RED = { layout: { "line-cap": "round", "line-join": "round" } };
const PARED = ["#EFE6D6", "#E3D3BC", "#F4F1EA", "#D9B99A", "#C9CDC6", "#E8C9A8", "#B9836A"];
const TECHO = ["#A9573A", "#8E4A34", "#9AA09E", "#C2BBAE", "#7E98A6"];
const ARBOL = ["#3F6B2E", "#4E7D36", "#35592B", "#5F8A3E"];
const elige = (k, l) => ["match", ["get", k], ...l.slice(0, -1).flatMap((c, i) => [i, c]), l[l.length - 1]];

// plano: vista desde arriba, sin casas en 3D, para poner los pines con exactitud.
export function estilo(base, { plano = false } = {}) {
  const t = (id, sl, type, paint, extra = {}) => ({ id, type, source: "fusa", "source-layer": sl, paint, ...extra });
  const g = (id, tipo, type, paint, extra = {}) => ({ id, type, source: "ver", filter: ["==", ["get", "t"], tipo], paint, ...extra });
  const claro = (color = "#fff", halo = "rgba(12,24,14,.85)", w = 1.7) => ({ "text-color": color, "text-halo-color": halo, "text-halo-width": w, "text-halo-blur": .4 });
  const letra = (campo, talla, extra = {}) => ({ "text-field": ["get", campo], "text-font": ["figtree"], "text-size": talla, ...extra });
  const alto = ["get", "h"];
  const volumen = plano ? [
    t("manzanas", "building", "fill", { "fill-color": "#E9DFCF", "fill-outline-color": "#B9AB95", "fill-opacity": .93 }, { minzoom: 14.5 }),
  ] : [
    t("sombras", "sombra", "fill", { "fill-color": "#0D1410", "fill-opacity": z(14.3, 0, 15.3, .38), "fill-antialias": true }, { minzoom: 14.3 }),
    t("paredes", "casa", "fill-extrusion", { "fill-extrusion-color": elige("m", PARED), "fill-extrusion-height": z(14.2, 0, 15.2, alto), "fill-extrusion-vertical-gradient": true }, { minzoom: 14.2 }),
    t("techos", "casa", "fill-extrusion", { "fill-extrusion-color": elige("t", TECHO), "fill-extrusion-base": z(14.2, 0, 15.2, alto), "fill-extrusion-height": z(14.2, .4, 15.2, ["+", alto, .45]) }, { minzoom: 14.2 }),
    // De cerca, las tejas y las láminas.
    t("tejas", "casa", "fill-extrusion", { "fill-extrusion-pattern": ["match", ["get", "t"], [0, 1], "teja", 2, "lamina", 4, "lamina", "placa"], "fill-extrusion-base": ["+", alto, .4], "fill-extrusion-height": ["+", alto, .5], "fill-extrusion-opacity": z(16.2, 0, 17, .85) }, { minzoom: 16.2 }),
    t("arboles", "arbol", "fill-extrusion", { "fill-extrusion-color": elige("k", ARBOL), "fill-extrusion-base": ["get", "b"], "fill-extrusion-height": alto }, { minzoom: 14.8 }),
  ];
  return {
    version: 8,
    glyphs: base + "letras/{fontstack}/{range}.pbf",
    light: { anchor: "map", color: "#FFF1DC", intensity: .42, position: [1.4, 235, 38] },
    sky: { "sky-color": "#6FA8D6", "horizon-color": "#DDE8EA", "fog-color": "#CBD9D8", "sky-horizon-blend": .7, "horizon-fog-blend": .75, "fog-ground-blend": .55, "atmosphere-blend": 0 },
    ...(plano ? {} : { terrain: { source: "relieve", exaggeration: 1.25 } }),
    sources: {
      lejos: { type: "raster", tiles: [base + "l/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 8, maxzoom: 10, bounds: LEJOS },
      foto: { type: "raster", tiles: [base + "s/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 11, maxzoom: 14, bounds: FOTO, attribution: "Foto: Copernicus Sentinel" },
      relieve: { type: "raster-dem", tiles: [base + "r/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 9, maxzoom: 11, bounds: LEJOS, encoding: "terrarium", attribution: "Relieve: SRTM" },
      luz: { type: "raster-dem", tiles: [base + "r/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 9, maxzoom: 11, bounds: LEJOS, encoding: "terrarium" },
      fusa: { type: "vector", tiles: [base + "{z}/{x}/{y}.pbf?v=2"], minzoom: 10, maxzoom: 14, bounds: MUNICIPIO.flat(), attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · OpenMapTiles · Veredas: DANE' },
      ver: { type: "geojson", data: base + "fusagasuga.json?v=2", tolerance: .2 },
      vecinos: { type: "geojson", data: { type: "FeatureCollection", features: VECINOS.map(([n, x, y]) => ({ type: "Feature", properties: { n }, geometry: { type: "Point", coordinates: [x, y] } })) } },
    },
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": "#4B5B3C" } },
      { id: "lejos", type: "raster", source: "lejos", paint: { "raster-fade-duration": 200, "raster-saturation": z(14, .05, 17, -.15), "raster-contrast": .06, "raster-brightness-min": z(9, .07, 14, .03) } },
      { id: "foto", type: "raster", source: "foto", paint: { "raster-fade-duration": 200, "raster-saturation": z(14, .05, 17, -.15), "raster-contrast": .06, "raster-brightness-min": z(9, .07, 14, .03) } },
      ...(plano ? [] : [{ id: "luz", type: "hillshade", source: "luz", paint: { "hillshade-illumination-direction": 315, "hillshade-exaggeration": z(9, .3, 13, .24, 15, 0), "hillshade-shadow-color": "#0B1A10", "hillshade-highlight-color": "#FFF3D6", "hillshade-accent-color": "#1B2A18" } }]),
      g("fuera", "fuera", "fill", { "fill-color": "#07140C", "fill-opacity": z(11, .36, 13.5, 0) }, { maxzoom: 13.5 }),
      g("lindes", "vereda", "line", { "line-color": "#fff", "line-width": z(10, .7, 13, 1.4), "line-opacity": z(11, .55, 14, .2), "line-dasharray": [3, 2] }, { maxzoom: 14 }),
      g("borde-b", "isla", "line", { "line-color": "#F5C518", "line-width": z(9, 7, 13, 16), "line-blur": z(9, 6, 13, 14), "line-opacity": .55 }, { maxzoom: 14, ...RED }),
      g("borde", "isla", "line", { "line-color": "#FFD94A", "line-width": z(9, 1.8, 13, 3.4) }, { maxzoom: 14, ...RED }),
      g("suelo", "isla", "fill", { "fill-color": "#A39C8B", "fill-opacity": z(15, 0, 16.6, .72) }, { minzoom: 15 }),
      t("pasto", "landcover", "fill", { "fill-color": "#6E8F4B", "fill-opacity": z(14.5, 0, 16.5, .8) }, { filter: via("wood", "grass"), minzoom: 14.5 }),
      t("rio", "waterway", "line", { "line-color": "#4D7F86", "line-width": z(12, .8, 14, 2, 17, 8), "line-opacity": .9 }, { minzoom: 12, ...RED }),
      t("agua", "water", "fill", { "fill-color": "#3F737D" }),
      t("anden", "transportation", "line", { "line-color": "#CFC9BB", "line-width": z(14, 1.2, 16, 11, 18, 34) }, { filter: MEDIAS, minzoom: 14, ...RED }),
      t("anden-g", "transportation", "line", { "line-color": "#D6D0C2", "line-width": z(10, .8, 13, 2.6, 16, 18, 18, 48), "line-opacity": z(10, .55, 14, 1) }, { filter: GRANDES, ...RED }),
      t("asfalto", "transportation", "line", { "line-color": "#6B6E70", "line-width": z(14, .6, 16, 7.5, 18, 25) }, { filter: MEDIAS, minzoom: 14.4, ...RED }),
      t("trocha", "transportation", "line", { "line-color": "#BFA27C", "line-width": z(14, .8, 17, 5), "line-opacity": .85 }, { filter: via("path", "track"), minzoom: 14.5, ...RED }),
      t("asfalto-g", "transportation", "line", { "line-color": "#585B5E", "line-width": z(13, 1.2, 16, 14, 18, 39) }, { filter: GRANDES, minzoom: 13, ...RED }),
      t("raya", "transportation", "line", { "line-color": "#F2D25C", "line-width": z(15.5, .7, 18, 2.4), "line-dasharray": [6, 6] }, { filter: GRANDES, minzoom: 15.5 }),
      ...volumen,
      t("n-calles", "transportation_name", "symbol", claro(), { minzoom: 15, layout: letra("name", z(15, 11.5, 18, 15), { "symbol-placement": "line", "text-pitch-alignment": "viewport" }) }),
      t("n-poi", "poi", "symbol", claro("#CDEBFF"), { minzoom: 15.5, layout: letra("name", 13, { "text-max-width": 8 }) }),
      t("n-barrios", "place", "symbol", claro("#FFE9A3"), { minzoom: 13.6, maxzoom: 16.8, filter: via("neighbourhood", "quarter"), layout: letra("name", z(13.6, 12, 16, 15.5), { "text-max-width": 7, "text-padding": 12 }) }),
      g("n-veredas", "nombre", "symbol", claro(), { maxzoom: 13.8, layout: letra("n", z(10, 11, 12, 15), { "text-max-width": 6, "symbol-sort-key": ["-", 0, ["get", "a"]], "text-padding": 3 }) }),
      { id: "n-vecinos", type: "symbol", source: "vecinos", maxzoom: 14, layout: letra("n", 14), paint: claro("#D5DDD3") },
    ],
  };
}

/* Texturas de los techos, dibujadas aquí para no descargar imágenes. */
export function ponerTechos(map) {
  const hacer = (n, w, h, f) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); f(x, w, h); map.addImage(n, x.getImageData(0, 0, w, h), { pixelRatio: 4 }); };
  const uno = (i) => { const s = Math.sin(i * 91.7) * 43758.5; return s - Math.floor(s); };
  hacer("teja", 64, 64, (x) => {
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const k = uno(r * 8 + c), g = x.createLinearGradient(c * 8, 0, c * 8 + 8, 0), b = 128 + k * 46;
      g.addColorStop(0, `rgb(${b * .66},${b * .42},${b * .33})`); g.addColorStop(.5, `rgb(${b * 1.08},${b * .68},${b * .52})`); g.addColorStop(1, `rgb(${b * .7},${b * .44},${b * .35})`);
      x.fillStyle = g; x.fillRect(c * 8, r * 8, 8, 8); x.fillStyle = "rgba(50,18,10,.45)"; x.fillRect(c * 8, r * 8 + 6.6, 8, 1.4);
    }
  });
  hacer("lamina", 32, 64, (x) => { for (let c = 0; c < 32; c++) { const b = 150 + Math.sin(c / 32 * Math.PI * 16) * 22; x.fillStyle = `rgb(${b},${b + 6},${b + 8})`; x.fillRect(c, 0, 1, 64); } x.fillStyle = "rgba(120,80,50,.16)"; x.fillRect(4, 0, 9, 64); x.fillStyle = "rgba(40,50,55,.35)"; x.fillRect(0, 62, 32, 2); });
  hacer("placa", 64, 64, (x) => { x.fillStyle = "#BDB6A8"; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 500; i++) { const k = uno(i); x.fillStyle = k > .5 ? "rgba(255,255,255,.12)" : "rgba(60,55,45,.12)"; x.fillRect(uno(i + 900) * 64, uno(i + 1800) * 64, 1 + k * 3, 1 + k * 2); } });
}
