/* ============================================================
   EL CLUB DE LA GENTE — La foto 3D de Fusagasugá
   Es una imagen hecha en Blender con las siluetas y alturas reales de los
   edificios (mapa/fuente/cine/LEEME.md dice de dónde salen). Aquí se calcula en qué punto de la
   imagen cae cada latitud y longitud: misma cámara, misma cuenta.
   MapLibre solo la mueve y la acerca; por eso se le pasan coordenadas de
   la imagen, no las reales.
   ============================================================ */
const R = 6378137, rad = Math.PI / 180;
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * rad / 2)) * R;
let V;

export async function cargarVista(base) {
  const r = await fetch(base + "vista.json?v=3");
  if (!r.ok) throw new Error("vista " + r.status);
  V = await r.json();
  return V;
}
// Punto de la imagen (en píxeles) -> coordenada que entiende MapLibre
const aMapa = (x, y) => [(V.ox + x) / V.mundo * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (V.oy + y) / V.mundo))) / rad];
function alto(x, y) {
  const g = V.relieve, i = Math.min(Math.max((x - g.x0) / g.paso, 0), g.nx - 1.001), j = Math.min(Math.max((y - g.y0) / g.paso, 0), g.ny - 1.001);
  const a = Math.floor(i), b = Math.floor(j), u = i - a, v = j - b, h = (p, q) => g.z[q * g.nx + p];
  return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v;
}
/** Lugar real -> píxel de la imagen, o null si queda por fuera de ella. */
export function enPixel(lng, lat) {
  const k = Math.cos(V.lat0 * rad), x = (lng - V.lng0) * rad * R * k, y = (mercY(lat) - mercY(V.lat0)) * k, z = alto(x, y);
  const f = V.P.map(p => p[0] * x + p[1] * y + p[2] * z + p[3]);
  if (f[3] <= 0) return null;
  const px = (f[0] / f[3] + 1) / 2 * V.ancho, py = (1 - f[1] / f[3]) / 2 * V.alto;
  if (px < V.ancho * .015 || px > V.ancho * .985 || py < V.alto * .05 || py > V.alto * .985) return null;
  return [px, py];
}
/** Lo mismo, como coordenada de MapLibre. */
export function enFoto(lng, lat) { const p = enPixel(lng, lat); return p && aMapa(...p); }
/** Al revés: punto de la imagen (coordenada de MapLibre) -> [lng, lat] real, o null si es por fuera. */
export function desdeFoto(lng, lat) {
  const px = (lng + 180) / 360 * V.mundo - V.ox, py = (1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) / 2 * V.mundo - V.oy;
  if (px < 0 || py < 0 || px > V.ancho || py > V.alto) return null;
  const u = px / V.ancho * 2 - 1, v = 1 - py / V.alto * 2, [A, B, , W] = V.P, k = Math.cos(V.lat0 * rad);
  const a = [0, 1, 2, 3].map(i => A[i] - u * W[i]), b = [0, 1, 2, 3].map(i => B[i] - v * W[i]), det = a[0] * b[1] - a[1] * b[0];
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < 40; i++) {
    const p = -(a[2] * z + a[3]), q = -(b[2] * z + b[3]);
    x = (p * b[1] - a[1] * q) / det; y = (a[0] * q - p * b[0]) / det;
    const n = alto(x, y); if (Math.abs(n - z) < .02) break;
    z += (n - z) * .7;
  }
  return [V.lng0 + x / (rad * R * k), (2 * Math.atan(Math.exp((y / k + mercY(V.lat0)) / R)) - Math.PI / 2) / rad];
}
export const bordes = () => { const a = aMapa(0, V.alto), b = aMapa(V.ancho, 0); return [a, b]; };
export const recuadro = (x0, y0, x1, y1) => [aMapa(V.ancho * x0, V.alto * y1), aMapa(V.ancho * x1, V.alto * y0)];
/** Zoom con el que la imagen llena la pantalla sin dejar bordes. */
export const zoomLleno = (w, h) => Math.log2(Math.max(w / V.ancho, h / V.alto)) + 5;

export function estiloCine(base) {
  const z = (...p) => ["interpolate", ["linear"], ["zoom"], ...p];
  const luz = (c, w = 1.6) => ({ "text-color": c, "text-halo-color": "rgba(6,14,11,.88)", "text-halo-width": w, "text-halo-blur": .5 });
  const de = (t) => ["==", ["get", "t"], t];
  const letra = (talla, extra = {}) => ({ "text-field": ["get", "n"], "text-font": ["figtree"], "text-size": talla, ...extra });
  // En pantallas finas (celulares) se piden cuadritos más detallados.
  return {
    version: 8,
    glyphs: base + "letras/{fontstack}/{range}.pbf",
    sources: {
      cine: { type: "raster", tiles: [base + "cine/{z}/{x}/{y}.webp?v=3"], tileSize: devicePixelRatio > 1.4 ? 128 : 256, minzoom: 2, maxzoom: 6, bounds: bordes().flat(), attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Overture Maps · Microsoft · Google Open Buildings · Meta/WRI · Copernicus Sentinel · SRTM. Fachadas y colores aproximados' },
      nombres: { type: "geojson", data: base + "nombres.json?v=3" },
    },
    layers: [
      { id: "fondo", type: "background", paint: { "background-color": "#0B1410" } },
      { id: "cine", type: "raster", source: "cine", paint: { "raster-fade-duration": 180 } },
      { id: "calles", type: "symbol", source: "nombres", filter: de("calle"), minzoom: 4.5, layout: letra(z(4.5, 11, 6.2, 15), { "symbol-placement": "line", "symbol-spacing": 420, "text-padding": 6 }), paint: luz("#fff") },
      { id: "avenidas", type: "symbol", source: "nombres", filter: de("avenida"), minzoom: 3.7, layout: letra(z(3.7, 11, 6, 16), { "symbol-placement": "line", "symbol-spacing": 520 }), paint: luz("#FFDF8A") },
      { id: "barrios", type: "symbol", source: "nombres", filter: de("barrio"), minzoom: 2, maxzoom: 5.6, layout: letra(z(2, 10, 3.3, 11, 5, 15), { "text-max-width": 7, "text-padding": 10 }), paint: luz("#E9EFE6") },
      { id: "conjuntos", type: "symbol", source: "nombres", filter: de("conjunto"), minzoom: 4.6, layout: letra(z(4.6, 10.5, 6, 13), { "text-max-width": 7, "text-padding": 8 }), paint: luz("#D5E6D0") },
      ...[[2, 5, z(5, 11.5, 6.2, 13.5), "#F3EBDD"], [1, 3.4, z(3.4, 11.5, 6, 15), "#FFE3A1"], [0, 1.4, z(1.4, 11, 2.6, 12, 5, 16), "#FFD15C"]].map(([v, desde, talla, color]) => (
        { id: "lugares" + v, type: "symbol", source: "nombres", filter: ["all", de("lugar"), ["==", ["get", "v"], v]], minzoom: desde, layout: letra(talla, { "text-font": ["bricolage"], "text-max-width": 9, "text-anchor": "bottom", "text-offset": [0, -.5], "symbol-sort-key": ["get", "o"], "text-padding": 6 }), paint: luz(color, 1.8) })),
    ],
  };
}
