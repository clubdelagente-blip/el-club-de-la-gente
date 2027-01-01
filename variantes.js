/* ============================================================
   Tallas y colores de un producto. Lo usan la carta pública (carta.js), el
   panel (dashboard.js) y, desde ContaClub, tomar-pedido.js y premium.js.
   p.variantes = [{ id, talla, color, n }]; n es cuántas quedan. La base valida
   y descuenta (contaclub-web/supabase/07_tallas.sql). En un sitio sin esa
   columna, p.variantes no existe y nada de esto aparece.
   ============================================================ */
const hoja = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./variantes.css?v=1", import.meta.url).href });
document.head.append(hoja);

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const limpia = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const TONOS = { negro: "#1b1b1b", blanco: "#fff", gris: "#9a9fa3", plateado: "#c5cacd", azul: "#2f62b5", celeste: "#8fc4ea", turquesa: "#2aa9a5", rojo: "#c8322b", vinotinto: "#6d1f2c", verde: "#3b7d4f", oliva: "#6c7040", menta: "#a9dcc3", amarillo: "#f0c53a", mostaza: "#c9952b", dorado: "#cda349", naranja: "#e87a2d", terracota: "#b65d3c", rosado: "#eda4b9", rosa: "#eda4b9", fucsia: "#cf2f7c", morado: "#6f4a9e", lila: "#bda6dc", beige: "#dfcdae", crema: "#f1e7d0", cafe: "#70492f", marron: "#70492f", camel: "#bd8a55" };
const punto = (color) => { const base = TONOS[limpia(color).split(/\s+/).findLast(p => TONOS[p])]; /* "verde oliva" es oliva */ return base ? `<i class="va-punto" style="--tono:${base}"></i>` : ""; };

export const variantesDe = (p) => Array.isArray(p?.variantes) && p.variantes.length ? p.variantes : null;
export const nombreVariante = (v) => [v.talla, v.color].filter(Boolean).join(", ");
/** Cómo queda escrita en el pedido, junto a las adiciones. */
export const textoVariante = (v) => [["Talla", v.talla], ["Color", v.color]].filter(([, x]) => x).map(([grupo, opcion]) => ({ grupo, opcion, precio_adicional: 0 }));
/** "M, Negro y L, Negro": las que ya no tienen unidades. */
export const acabadas = (p) => (variantesDe(p) || []).filter(v => !(Number(v.n) > 0));

const distintos = (l) => [...new Set(l.map(x => x || ""))];

/** Botones para escoger. Llama a alCambiar(variante) cuando ya se sabe cuál es, o con null. */
export function elegirVariante(host, variantes, { lleva = () => 0, alCambiar = () => {} } = {}) {
  const tallas = distintos(variantes.map(v => v.talla)), colores = distintos(variantes.map(v => v.color));
  const libre = (v) => Math.max(0, Number(v.n || 0) - lleva(v.id)), hay = (t, c) => variantes.some(v => (t === null || (v.talla || "") === t) && (c === null || (v.color || "") === c) && libre(v) > 0);
  let talla = tallas.length === 1 ? tallas[0] : null, color = colores.length === 1 ? colores[0] : null;
  const cual = () => talla === null || color === null ? null : variantes.find(v => (v.talla || "") === talla && (v.color || "") === color) || null;
  const grupo = (titulo, k, l, elegida, sirve, antes) => l.length === 1 && !l[0] ? "" : `<fieldset class="va-grupo"><legend>${titulo}</legend><div class="va-ops">${l.map((x, i) => `<button type="button" data-va="${k}" data-i="${i}" aria-pressed="${x === elegida}" ${sirve(x) ? "" : "disabled"}>${antes(x)}${esc(x || "Único")}</button>`).join("")}</div></fieldset>`;
  function pintar() {
    const v = cual(), n = v && libre(v);
    host.innerHTML = grupo("Talla", "talla", tallas, talla, (t) => hay(t, null), () => "") + grupo("Color", "color", colores, color, (c) => hay(talla, c), punto)
      + `<p class="va-quedan" role="status">${v && n <= 3 ? n === 1 ? "Queda 1" : `Quedan ${n}` : ""}</p>`;
  }
  host.onclick = (e) => {
    const b = e.target.closest("[data-va]"); if (!b) return;
    if (b.dataset.va === "talla") { talla = tallas[b.dataset.i]; if (color !== null && !hay(talla, color)) color = null; } else color = colores[b.dataset.i];
    pintar(); host.querySelector(`[data-va=${b.dataset.va}][data-i="${b.dataset.i}"]`)?.focus({ preventScroll: true }); alCambiar(cual());
  };
  pintar();
  return {
    elegida: cual, libres: () => { const v = cual(); return v ? libre(v) : 0; },
    falta: () => talla === null && color === null ? "la talla y el color" : talla === null ? "la talla" : color === null ? "el color" : "",
  };
}

/* ---------- Armarlas: se marcan tallas y colores, y se dice cuántas hay ---------- */
const JUEGOS = { Ropa: ["XS", "S", "M", "L", "XL", "XXL", "Única"], Pantalón: ["6", "8", "10", "12", "14", "16", "28", "30", "32", "34", "36", "38"], Zapatos: ["34", "35", "36", "37", "38", "39", "40", "41", "42", "43"] };
const COLORES = ["Negro", "Blanco", "Gris", "Beige", "Café", "Azul", "Verde", "Rojo", "Rosado", "Amarillo"];
const clave = (t, c) => `${t}|${c}`;
const ordenar = (l) => { const r = (x) => JUEGOS.Ropa.indexOf(x) >= 0 ? JUEGOS.Ropa.indexOf(x) : /^\d+([.,]\d+)?$/.test(x) ? 100 + parseFloat(x.replace(",", ".")) : 1000; return [...l].sort((a, b) => r(a) - r(b)); };

export function editarVariantes(host, iniciales) {
  const viejas = new Map((iniciales || []).map(v => [clave(v.talla || "", v.color || ""), v])), cuanto = new Map([...viejas].map(([k, v]) => [k, String(v.n)]));
  let tallas = distintos((iniciales || []).map(v => v.talla)).filter(Boolean), colores = distintos((iniciales || []).map(v => v.color)).filter(Boolean);
  let juego = Object.keys(JUEGOS).find(k => tallas.some(t => JUEGOS[k].includes(t))) || "Ropa";
  const filas = () => ordenar(tallas).length ? ordenar(tallas) : [""], columnas = () => colores.length ? colores : [""];
  const chips = (k, l, puestas, antes) => [...l, ...puestas.filter(x => !l.includes(x))].map(x => `<button type="button" data-pon="${k}" data-v="${esc(x)}" aria-pressed="${puestas.includes(x)}">${antes(x)}${esc(x)}</button>`).join("");
  const otra = (k, texto) => `<span class="va-otra"><input class="cfg-input" maxlength="24" data-otra="${k}" placeholder="${texto}" aria-label="${texto}"><button type="button" data-suma="${k}">Agregar</button></span>`;
  const total = () => filas().flatMap(t => columnas().map(c => parseInt(cuanto.get(clave(t, c))) || 0)).reduce((a, b) => a + b, 0);
  const verTotal = () => { const e = host.querySelector(".va-total"); if (e) { const n = total(); e.textContent = n === 1 ? "1 unidad en total" : `${n.toLocaleString("es-CO")} unidades en total`; } };
  function pintar() {
    host.innerHTML = `<div class="va-ed">
      <fieldset class="va-grupo"><legend>Tallas</legend><div class="va-juegos" role="group" aria-label="Tipo de talla">${Object.keys(JUEGOS).map(k => `<button type="button" data-juego="${k}" aria-pressed="${k === juego}">${k}</button>`).join("")}</div><div class="va-ops">${chips("t", JUEGOS[juego], tallas, () => "")}</div>${otra("t", "Otra talla")}</fieldset>
      <fieldset class="va-grupo"><legend>Colores <small>Si solo hay uno, sáltalo</small></legend><div class="va-ops">${chips("c", COLORES, colores, punto)}</div>${otra("c", "Otro color")}</fieldset>
      ${tallas.length || colores.length ? `<fieldset class="va-grupo"><legend>¿Cuántas tienes? <small>Deja vacío lo que no vendes</small></legend>${columnas().map(c => `<div class="va-fila">${c ? `<b>${punto(c)}${esc(c)}</b>` : ""}<div>${filas().map(t => `<label><span>${esc(t || "Cantidad")}</span><input class="cfg-input" type="text" inputmode="numeric" maxlength="6" data-k="${esc(clave(t, c))}" aria-label="${esc([t && `Talla ${t}`, c].filter(Boolean).join(", "))}" value="${esc(cuanto.get(clave(t, c)) ?? "")}"></label>`).join("")}</div></div>`).join("")}<p class="va-total"></p></fieldset>` : ""}</div>`;
    verTotal();
  }
  const sumar = (k) => {
    const i = host.querySelector(`[data-otra=${k}]`), v = i.value.trim().replace(/\|/g, "/"); if (!v) return;
    const l = k === "t" ? tallas : colores, conocida = (k === "t" ? JUEGOS[juego] : COLORES).find(x => limpia(x) === limpia(v)) || (k === "t" && v.length <= 4 ? v.toUpperCase() : v[0].toUpperCase() + v.slice(1));
    if (!l.some(x => limpia(x) === limpia(v))) l.push(conocida);
    pintar(); host.querySelector(`[data-otra=${k}]`).focus();
  };
  host.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return; const x = b.dataset;
    if (x.juego) { juego = x.juego; pintar(); host.querySelector(`[data-juego="${juego}"]`).focus(); }
    else if (x.suma) sumar(x.suma);
    else if (x.pon) { const l = x.pon === "t" ? tallas : colores, i = l.indexOf(x.v); if (i >= 0) l.splice(i, 1); else l.push(x.v); pintar(); [...host.querySelectorAll(`[data-pon=${x.pon}]`)].find(y => y.dataset.v === x.v)?.focus(); }
  };
  host.oninput = (e) => { const i = e.target; if (!i.dataset.k) return; i.value = i.value.replace(/\D/g, ""); cuanto.set(i.dataset.k, i.value); verTotal(); };
  host.onkeydown = (e) => { if (e.key === "Enter" && e.target.dataset.otra) { e.preventDefault(); sumar(e.target.dataset.otra); } };
  pintar();
  /** Las que tienen cantidad escrita. Las que ya existían conservan su id: los pedidos viejos las nombran por él. */
  return { leer: () => columnas().flatMap(c => filas().map(t => ({ t, c, n: cuanto.get(clave(t, c)) }))).filter(x => (x.t || x.c) && x.n !== undefined && x.n !== "")
    .map(x => ({ id: viejas.get(clave(x.t, x.c))?.id || Math.random().toString(36).slice(2, 10), talla: x.t, color: x.c, n: parseInt(x.n) })) };
}
