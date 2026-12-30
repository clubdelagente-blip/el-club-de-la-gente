/* ============================================================
   EL CLUB DE LA GENTE — Cómo se dibuja el mapa de Fusagasugá
   Lo usan Mapa.html (mapa.js) y Admin (ubicar-aliados.js).
   ============================================================ */
export const MUNICIPIO = [[-74.5486, 4.2267], [-74.2756, 4.4231]];
const VEREDAS = ["#BFE2AE", "#FFDF85", "#F8BE9C", "#A6D8E7", "#D5C8EE", "#F5C3D2"];
const VECINOS = [["Silvania", -74.402, 4.412], ["Arbeláez", -74.428, 4.262], ["Pasca", -74.285, 4.33], ["Tibacuy", -74.475, 4.348], ["Pandi", -74.49, 4.225], ["Sibaté", -74.262, 4.43]];
const z = (...p) => ["interpolate", ["linear"], ["zoom"], ...p];
const via = (...c) => ["in", ["get", "class"], ["literal", c]];
const GRANDES = via("motorway", "trunk", "primary", "secondary", "tertiary");
const MEDIAS = via("minor", "service", "track", "busway", "bus_guideway");
export function estilo(base) {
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
