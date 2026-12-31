/* ============================================================
   EL CLUB DE LA GENTE — Entiende direcciones de Fusagasugá
   "Cl. 22 #48-20" -> cruce de la Calle 22 con la Carrera 48, y 20 metros
   hacia la 49. Usa mapa/calles.json (OpenStreetMap); no llama a nadie.
   El punto es aproximado: siempre hay que revisarlo en el mapa.
   ============================================================ */
const TIPOS = [[/^(calle|clle|cll|cl|c)(?=[\s.\d]|$)/, "c"], [/^(carrera|cra|crr|kra|cr|kr|k)(?=[\s.\d]|$)/, "k"], [/^(diagonal|diag|dg|dig)(?=[\s.\d]|$)/, "d"], [/^(transversal|transv|trans|trasv|tras|tranv|tv|tr)(?=[\s.\d]|$)/, "t"], [/^(avenida|avda|ave|av)(?=[\s.\d]|$)/, "a"]];
const llano = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[°º]/g, "").trim();
const NUM = /^(\d{1,3})\s*([a-h](?![a-z]))?\s*(bis)?\s*([a-d](?![a-z]))?\s*(norte|este|n(?![a-z°.o])|e(?![a-z]))?/;
const numero = (s) => { const m = llano(s).match(NUM); return m && { n: +m[1], id: m[1] + (m[2] || "") + (m[3] || "") + (m[4] || "") + (m[5] ? m[5][0] : ""), sufijo: m[5] ? m[5][0] : "", largo: m[0].trimEnd().length }; };
function via(s) {
  s = llano(s);
  for (const [r, t] of TIPOS) {
    const m = s.match(r); if (!m) continue;
    const resto = s.slice(m[0].length).replace(/^[\s.]+/, ""), q = numero(resto);
    return q ? { t, ...q, resto: resto.slice(q.largo) } : { t, nombre: resto.split(/#|\bn[o.]|\bcon\b|\d/)[0].trim(), resto };
  }
  return null;
}
/** "Cl. 22 #4820" -> { via, cruce, metros }. null si no parece una dirección. */
export function leerDireccion(texto) {
  const v = via(texto); if (!v || (!v.id && !v.nombre)) return null;
  let r = v.resto.replace(/^[^#\d]*?(?:#|\bno?\.?(?=\s*\d)|\bnumero\b|\bcon\b)/, "").replace(/^[\s#.°,-]+/, "");
  if (!v.id) { const i = v.resto.search(/\d/); r = i < 0 ? "" : v.resto.slice(i); }
  const otra = via(r); // "Calle 22 con Carrera 48"
  if (otra?.id) return { via: v, cruce: otra, metros: 0 };
  const junto = r.match(/^(\d{1,2})(\d{2})(?![\d\s]*[a-h-])/); // "#4820"
  if (junto && r.match(/^\d+/)[0].length >= 3) return { via: v, cruce: { n: +junto[1], id: String(+junto[1]) }, metros: +junto[2] };
  const c = numero(r); if (!c) return { via: v, cruce: null, metros: 0 };
  const m = r.slice(c.largo).match(/^\s*[-–—]?\s*(\d{1,3})(?!\d)/);
  return { via: v, cruce: { n: c.n, id: c.id }, metros: m ? +m[1] : 0 };
}

const KX = 111320 * Math.cos(4.34 * Math.PI / 180), KY = 110574;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let red;
/** datos: { nombre: [[lng, lat, lng, lat…], …] } */
export function usarCalles(datos) {
  red = Object.entries(datos).map(([nombre, ls]) => {
    const v = via(nombre) || { t: "a", nombre: llano(nombre) }, pts = [];
    for (const l of ls) for (let i = 0; i + 3 < l.length; i += 2) {
      const a = [l[i] * KX, l[i + 1] * KY], b = [l[i + 2] * KX, l[i + 3] * KY], n = Math.max(1, Math.ceil(dist(a, b) / 4));
      for (let j = i ? 1 : 0; j <= n; j++) pts.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
    }
    return { nombre, ...v, pts };
  });
}
function cerca(A, B) { let m = [Infinity]; for (const p of A) for (const q of B) { const d = dist(p, q); if (d < m[0]) m = [d, p]; } return m; }
// Todos los sitios donde se cruzan (una misma numeración puede repetirse en otro barrio)
function cruces(A, B) {
  const l = [];
  for (const p of A) { let d = Infinity; for (const q of B) d = Math.min(d, dist(p, q)); if (d < 14) { const x = l.find(c => dist(c.p, p) < 60); if (!x) l.push({ p, d }); else if (d < x.d) { x.p = p; x.d = d; } } }
  return l.map(x => x.p);
}
const mismas = (v) => {
  if (!v.id) return red.filter(r => r.nombre && v.nombre && llano(r.nombre).includes(v.nombre));
  const de = (id) => red.filter(r => r.id === id && r.t === v.t);
  const e = de(v.id); return e.length ? e : [...de(v.id + "n"), ...de(v.id + "e")];
};
let sitios = [];
const limpio = (s) => llano(s).replace(/centro comercial|\bc\.?\s?c\b\.?/g, " cc ").replace(/[^a-z0-9]+/g, " ").replace(/\b(la|el|los|las)\b/g, " ").replace(/ +/g, " ").trim();
/** lista: [[nombre, lng, lat], …] de lugares conocidos (mapa/sitios.json) */
export function usarSitios(lista) { sitios = lista.map(([n, lng, lat]) => { const q = limpio(n); return { dicho: n, lng, lat, q, corto: q.replace(/^(cc|barrio|parque|hotel|iem|colegio|conjunto) /, "") }; }); }
/** "La Querencia", "local 12 centro comercial Manila" -> el lugar, o null. */
export function buscarSitio(texto) {
  const t = limpio(texto); if (t.length < 3) return null;
  const v = leerDireccion(texto), cc = /\bcc\b/.test(t);
  if (v?.via.id && !cc) return null; // es una dirección
  const tiene = (a, b) => ` ${a} `.includes(` ${b} `);
  return sitios.find(s => s.q === t) || sitios.find(s => s.corto === t) || sitios.find(s => tiene(t, s.q)) || (cc && v?.via.id ? null : sitios.find(s => t.length > 3 && s.q.includes(t)) || null);
}
/** Devuelve { lat, lng, exacto, dicho } o null. exacto: encontró el cruce. */
export function buscarDireccion(texto) {
  const d = red && leerDireccion(texto); if (!d) return null;
  const vias = mismas(d.via); if (!vias.length) return null;
  const A = vias.flatMap(v => v.pts), sale = (p, exacto, dicho) => ({ lng: p[0] / KX, lat: p[1] / KY, exacto, dicho });
  const medio = A.reduce((s, p) => [s[0] + p[0] / A.length, s[1] + p[1] / A.length], [0, 0]);
  const centro = A.reduce((m, p) => dist(p, medio) < dist(m, medio) ? p : m, A[0]);
  if (!d.cruce) return sale(centro, false, vias[0].nombre);
  // Contra una calle o diagonal van carreras y transversales, y al revés
  const contra = d.cruce.t ? [d.cruce.t] : d.via.t === "k" || d.via.t === "t" ? ["c", "d"] : d.via.t === "a" ? ["k", "c", "t", "d"] : ["k", "t"];
  const posibles = red.filter(r => r.id && contra.includes(r.t) && !vias.includes(r));
  let C = null, P = null;
  for (const t of contra) {
    for (const r of mismas({ t, id: d.cruce.id })) { const c = cruces(A, r.pts); if (c.length) { C = r; P = c; break; } }
    if (P) break;
  }
  if (!P) {
    // No se cruzan en el mapa, pero pasan cerca
    const otras = contra.flatMap(t => mismas({ t, id: d.cruce.id }));
    const [m, p] = otras.length ? cerca(otras.flatMap(r => r.pts), A) : [Infinity];
    if (m < 130) return sale(p, false, `${vias[0].nombre} con ${otras[0].nombre}`);
    // El número más parecido que sí la cruce
    const o = posibles.filter(r => Math.abs(r.n - d.cruce.n) <= 2).sort((a, b) => Math.abs(a.n - d.cruce.n) - Math.abs(b.n - d.cruce.n));
    for (const r of o) { const c = cruces(A, r.pts); if (c.length) return sale(c[0], false, `${vias[0].nombre} con ${r.nombre}`); }
    // Solo se conoce una de las dos calles: la más corta deja más cerca
    const largo = (l) => Math.max(...[0, 1].map(i => Math.max(...l.map(p => p[i])) - Math.min(...l.map(p => p[i]))));
    const B = otras.length ? otras[0].pts : null;
    if (B && largo(B) < largo(A)) return sale(B[B.length >> 1], false, otras[0].nombre);
    return sale(centro, false, vias[0].nombre);
  }
  // Hacia dónde sube la numeración, para caminar los metros
  const p = P[0]; let q = null, baja = null;
  if (d.metros > 3) for (const r of posibles.filter(r => r.t === C.t && r.n !== C.n && r.sufijo === C.sufijo && Math.abs(r.n - C.n) <= 3).sort((a, b) => Math.abs(a.n - C.n) - Math.abs(b.n - C.n))) {
    const c = cruces(A, r.pts).sort((a, b) => dist(a, p) - dist(b, p))[0];
    if (!c || dist(c, p) > 450) continue;
    if (r.n > C.n) { q = c; break; } baja ||= c;
  }
  if (!q && baja) q = [2 * p[0] - baja[0], 2 * p[1] - baja[1]];
  let f = p;
  if (q) { const l = A.filter(x => Math.abs(dist(x, p) - d.metros) < 4); if (l.length) f = l.reduce((m, x) => dist(x, q) < dist(m, q) ? x : m); }
  return { ...sale(f, true, `${vias[0].nombre} con ${C.nombre}`), repetida: P.length > 1 };
}
