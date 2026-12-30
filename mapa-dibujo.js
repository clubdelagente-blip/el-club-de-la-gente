/* ============================================================
   EL CLUB DE LA GENTE — Mapa plano para poner los pines (Admin)
   Lo usa ubicar-aliados.js. El mapa que ve la gente es mapa-cine.js.
   Foto: mapa/fuente/satelite.py · Calles y veredas: generar.py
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

export function estilo(base) {
  const t = (id, sl, type, paint, extra = {}) => ({ id, type, source: "fusa", "source-layer": sl, paint, ...extra });
  const g = (id, tipo, type, paint, extra = {}) => ({ id, type, source: "ver", filter: ["==", ["get", "t"], tipo], paint, ...extra });
  const claro = (color = "#fff", halo = "rgba(12,24,14,.85)", w = 1.7) => ({ "text-color": color, "text-halo-color": halo, "text-halo-width": w, "text-halo-blur": .4 });
  const letra = (campo, talla, extra = {}) => ({ "text-field": ["get", campo], "text-font": ["figtree"], "text-size": talla, ...extra });
  return {
    version: 8,
    glyphs: base + "letras/{fontstack}/{range}.pbf",
    sources: {
      lejos: { type: "raster", tiles: [base + "l/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 8, maxzoom: 10, bounds: LEJOS },
      foto: { type: "raster", tiles: [base + "s/{z}/{x}/{y}.webp"], tileSize: 256, minzoom: 11, maxzoom: 14, bounds: FOTO, attribution: "Foto: Copernicus Sentinel" },
      fusa: { type: "vector", tiles: [base + "{z}/{x}/{y}.pbf?v=3"], minzoom: 10, maxzoom: 14, bounds: MUNICIPIO.flat(), attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · OpenMapTiles · Veredas: DANE' },
      ver: { type: "geojson", data: base + "fusagasuga.json?v=2", tolerance: .2 },
      vecinos: { type: "geojson", data: { type: "FeatureCollection", features: VECINOS.map(([n, x, y]) => ({ type: "Feature", properties: { n }, geometry: { type: "Point", coordinates: [x, y] } })) } },
    },
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": "#4B5B3C" } },
      { id: "lejos", type: "raster", source: "lejos", paint: { "raster-fade-duration": 200, "raster-saturation": z(14, .05, 17, -.15), "raster-contrast": .06, "raster-brightness-min": z(9, .07, 14, .03) } },
      { id: "foto", type: "raster", source: "foto", paint: { "raster-fade-duration": 200, "raster-saturation": z(14, .05, 17, -.15), "raster-contrast": .06, "raster-brightness-min": z(9, .07, 14, .03) } },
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
      t("manzanas", "building", "fill", { "fill-color": "#E9DFCF", "fill-outline-color": "#B9AB95", "fill-opacity": .93 }, { minzoom: 14.5 }),
      t("n-calles", "transportation_name", "symbol", claro(), { minzoom: 15, layout: letra("name", z(15, 11.5, 18, 15), { "symbol-placement": "line", "text-pitch-alignment": "viewport" }) }),
      t("n-poi", "poi", "symbol", claro("#CDEBFF"), { minzoom: 15.5, layout: letra("name", 13, { "text-max-width": 8 }) }),
      t("n-barrios", "place", "symbol", claro("#FFE9A3"), { minzoom: 13.6, maxzoom: 16.8, filter: via("neighbourhood", "quarter"), layout: letra("name", z(13.6, 12, 16, 15.5), { "text-max-width": 7, "text-padding": 12 }) }),
      g("n-veredas", "nombre", "symbol", claro(), { maxzoom: 13.8, layout: letra("n", z(10, 11, 12, 15), { "text-max-width": 6, "symbol-sort-key": ["-", 0, ["get", "a"]], "text-padding": 3 }) }),
      { id: "n-vecinos", type: "symbol", source: "vecinos", maxzoom: 14, layout: letra("n", 14), paint: claro("#D5DDD3") },
    ],
  };
}
