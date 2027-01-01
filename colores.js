/* ============================================================
   Colores de marca: entender un código pegado, sacar el color de un logo y
   ajustar un color para que el texto encima se lea. Lo usan dashboard.js y
   ContaClub (empezar.js, panel.js).
   ============================================================ */
const dos = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
const aHex = (c) => "#" + c.map(dos).join("");
const aRgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// Acepta #0B3D2E, 0b3d2e, #abc, #0B3D2EFF, rgb(11, 61, 46) y "11, 61, 46".
// Devuelve "#rrggbb" en minúscula, o null si no es un color.
export function leerColor(texto) {
  const t = String(texto ?? "").trim().toLowerCase().replace(/;$/, "");
  const h = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
  if (h) return "#" + (h[1].length === 3 ? [...h[1]].map(x => x + x).join("") : h[1].slice(0, 6));
  const r = /^(?:rgba?\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)?$/.exec(t);
  return r && r.slice(1).every(x => +x < 256) ? aHex(r.slice(1).map(Number)) : null;
}

const luz = (h) => { const [r, g, b] = aRgb(h).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
export const contrasteBlanco = (h) => 1.05 / (luz(h) + .05);
export const mezclar = (a, b, cuanto) => { const x = aRgb(a), y = aRgb(b); return aHex(x.map((v, i) => v + (y[i] - v) * cuanto)); };
// El mismo color, oscurecido solo lo necesario para leer texto blanco encima.
export function paraBlanco(h, minimo = 4.5) {
  for (let i = 0; i <= 20; i++) { const c = mezclar(h, "#000000", i / 20); if (contrasteBlanco(c) >= minimo) return c; }
  return "#000000";
}

// El color que más se nota en un logo, sin contar blancos, negros ni grises.
export async function colorDeImagen(archivo) {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const l = 48, c = Object.assign(document.createElement("canvas"), { width: l, height: l }), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0, l, l);
    const d = x.getImageData(0, 0, l, l).data, grupos = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const [r, g, b, a] = d.subarray(i, i + 4), max = Math.max(r, g, b), dif = max - Math.min(r, g, b);
      if (a < 200 || dif < 45 || max < 50) continue;
      const tono = max === r ? ((g - b) / dif + 6) % 6 : max === g ? (b - r) / dif + 2 : (r - g) / dif + 4;
      // Primero por tono; dentro del tono, el matiz que más se repite. Así los
      // bordes difuminados no ensucian el color.
      const k = Math.floor(tono * 3), e = grupos.get(k) || { n: 0, m: new Map() }, q = (r >> 4) << 8 | (g >> 4) << 4 | b >> 4, t = e.m.get(q) || [0, 0, 0, 0];
      t[0] += r; t[1] += g; t[2] += b; t[3]++; e.m.set(q, t); e.n += dif / max; grupos.set(k, e);
    }
    const g = [...grupos.values()].sort((a, b) => b.n - a.n)[0];
    if (!g || g.n < l * l * .015) return null;
    const m = [...g.m.values()].sort((a, b) => b[3] - a[3])[0];
    return aHex(m.slice(0, 3).map(v => v / m[3]));
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
