/* ============================================================
   EL CLUB DE LA GENTE — Los logos de los aliados sobre el mapa
   Cada local tiene su punto exacto y su logo unido por una línea. Los
   logos se empujan entre sí para que ninguno tape a otro; el que queda
   por fuera de la vista sale en el borde con una flecha.
   Lo usan Mapa.html (mapa.js) y la portada (mapa-inicio.js).
   ============================================================ */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const SVG = "http://www.w3.org/2000/svg", AIRE = 5, TALLO = 20;

/** Separa las cajas. l: [{ x, y (el punto), w, h, ox, oy (del punto al centro de la caja) }]. Cambia ox y oy. */
export function repartir(l, area, vueltas = 12, fijos = []) {
  const choca = (cx, cy, w, h, X, Y, W, H) => { const dx = (w + W) / 2 - Math.abs(cx - X), dy = (h + H) / 2 - Math.abs(cy - Y); return dx > 0 && dy > 0 && [dx, dy]; };
  const adentro = (c) => {
    c.cx = Math.max(area.x0 + c.w / 2, Math.min(area.x1 - c.w / 2, c.cx));
    c.cy = Math.max(area.y0 + c.h / 2, Math.min(area.y1 - c.h / 2, c.cy));
  };
  const L = l.map(p => ({ p, w: p.w, h: p.h, cx: p.x + p.ox, cy: p.y + p.oy }));
  L.forEach(adentro);
  for (let v = 0; v < vueltas; v++) {
    for (const c of L) { c.cx += (c.p.x - c.cx) * .05; c.cy += (c.p.y - TALLO - c.h / 2 - c.cy) * .05; }
    // Que ningún logo quede encima del punto de otro (ni del suyo)
    for (const c of L) for (const q of L) {
      if (q.p.fuera) continue;
      const d = choca(c.cx, c.cy, c.w, c.h, q.p.x, q.p.y, 14, 14); if (!d) continue;
      if (d[1] <= d[0] * 1.6) c.cy += (c.cy <= q.p.y ? -1 : 1) * d[1] * .5; else c.cx += (c.cx <= q.p.x ? -1 : 1) * d[0] * .5;
    }
    for (let r = 0; r < 4; r++) {
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
        const a = L[i], b = L[j], d = choca(a.cx, a.cy, a.w + AIRE, a.h + AIRE, b.cx, b.cy, b.w, b.h); if (!d) continue;
        if (d[0] < d[1]) { const s = (a.cx === b.cx ? i < j : a.cx < b.cx) ? -1 : 1; a.cx += s * d[0] / 2; b.cx -= s * d[0] / 2; }
        else { const s = (a.cy === b.cy ? i < j : a.cy < b.cy) ? -1 : 1; a.cy += s * d[1] / 2; b.cy -= s * d[1] / 2; }
      }
      for (const c of L) {
        for (const f of fijos) { // botones que no se deben tapar
          const X = (f.x0 + f.x1) / 2, Y = (f.y0 + f.y1) / 2, d = choca(c.cx, c.cy, c.w, c.h, X, Y, f.x1 - f.x0 + 8, f.y1 - f.y0 + 8); if (!d) continue;
          if (d[0] < d[1]) c.cx += (c.cx < X ? -1 : 1) * d[0]; else c.cy += (c.cy < Y ? -1 : 1) * d[1];
        }
        adentro(c);
      }
    }
  }
  let mov = 0;
  for (const c of L) { const ox = c.cx - c.p.x, oy = c.cy - c.p.y; mov = Math.max(mov, Math.abs(ox - c.p.ox), Math.abs(oy - c.p.oy)); c.p.ox = ox; c.p.oy = oy; }
  return mov;
}

/** cont: donde se dibujan. enlace(item): si se da, cada logo es un link; si no, un botón que llama a tocar(item). */
export function capaPines(cont, { tocar, enlace } = {}) {
  const capa = document.createElement("div"), svg = document.createElementNS(SVG, "svg"), vivos = new Map();
  capa.className = "pines"; svg.setAttribute("aria-hidden", "true"); capa.append(svg); cont.append(capa);
  function nuevo(t) {
    const a = t.a, el = document.createElement(enlace ? "a" : "button"), g = document.createElementNS(SVG, "g");
    if (enlace) el.href = enlace(t); else el.type = "button";
    el.className = `pin${a.hoy ? " hoy" : ""}`;
    el.setAttribute("aria-label", a.nombre + (t.sede ? `, ${t.sede}` : "") + (a.insignia ? `, ${a.insignia} hoy` : ""));
    el.innerHTML = `<span class="pin__v"><span class="pin__n">${esc(a.nombre)}${t.sede ? `<small>${esc(t.sede)}</small>` : ""}</span><span class="pin__c">${a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="" draggable="false">` : `<span class="mp-inicial">${esc((a.nombre || "?").trim()[0])}</span>`}</span>${/\d/.test(a.insignia || "") ? `<span class="pin__p">${esc(a.insignia)}</span>` : ""}</span><i class="pin__f" aria-hidden="true"></i>`;
    g.innerHTML = `<line class="hilo hilo--s"/><line class="hilo"/><circle r="8" class="halo"/><circle r="4.5" class="punto"/>`;
    const n = { el, g, lineas: [...g.querySelectorAll("line")], puntos: [...g.querySelectorAll("circle")], c: el.querySelector(".pin__c"), f: el.querySelector(".pin__f"), item: t };
    if (!enlace) el.onclick = (e) => { e.stopPropagation(); tocar(n.item); };
    svg.append(g); capa.append(el);
    // Si el nombre quedó en dos líneas, la etiqueta se ajusta a lo que ocupa
    const nom = el.querySelector(".pin__n"), r = document.createRange(); r.selectNodeContents(nom);
    if (nom.offsetHeight > 26) { const L = [...r.getClientRects()], ant = nom.offsetWidth, a0 = (Math.max(...L.map(q => q.right)) - Math.min(...L.map(q => q.left))) * ant / (nom.getBoundingClientRect().width || ant); if (a0 > 20 && a0 + 18 < ant) nom.style.width = Math.ceil(a0) + 18 + "px"; }
    medir(n);
    n.ox = 0; n.oy = -TALLO - n.h / 2; n.nuevo = true;
    return n;
  }
  function medir(n) { n.w = n.el.offsetWidth; n.h = n.el.offsetHeight; n.ly = n.c.offsetTop + n.c.offsetHeight / 2 - n.h / 2; }
  return {
    /** items: [{ k, a, sede, x, y, es }]. area: dónde pueden ir los logos. bordes: mostrar en el borde los de afuera. */
    pintar(items, area, { bordes = false, fijos = [], vueltas = 12, ancho: W = cont.clientWidth, alto: H = cont.clientHeight } = {}) {
      const ver = new Set(), l = [];
      for (const t of items) {
        const fuera = t.x < 0 || t.y < 0 || t.x > W || t.y > H;
        if (fuera && !bordes) continue;
        ver.add(t.k);
        let n = vivos.get(t.k); if (!n) vivos.set(t.k, n = nuevo(t));
        n.item = t; n.x = t.x; n.y = t.y; n.fuera = fuera;
        l.push(n);
      }
      for (const [k, n] of vivos) if (!ver.has(k)) { n.el.remove(); n.g.remove(); vivos.delete(k); }
      const mov = repartir(l, area, l.some(n => n.nuevo) ? 260 : vueltas, fijos);
      for (const n of l) {
        const x = n.x + n.ox, y = n.y + n.oy, ly = y + n.ly;
        n.nuevo = false;
        n.el.style.transform = `translate(${(x - n.w / 2).toFixed(1)}px,${(y - n.h / 2).toFixed(1)}px)`;
        n.el.style.zIndex = n.item.es ? 5000 : Math.max(1, Math.round(n.y));
        n.el.classList.toggle("es", !!n.item.es); n.el.classList.toggle("fuera", n.fuera);
        n.g.style.display = n.fuera ? "none" : "";
        if (n.fuera) { const g = Math.atan2(n.y - ly, n.x - x); n.f.style.transform = `translate(${n.w / 2 + Math.cos(g) * (n.c.offsetWidth / 2 + 7)}px,${n.h / 2 + n.ly + Math.sin(g) * (n.c.offsetWidth / 2 + 7)}px) rotate(${g}rad)`; }
        else {
          for (const s of n.lineas) { s.setAttribute("x1", n.x); s.setAttribute("y1", n.y); s.setAttribute("x2", x); s.setAttribute("y2", ly); }
          for (const c of n.puntos) { c.setAttribute("cx", n.x); c.setAttribute("cy", n.y); }
        }
      }
      return mov;
    },
    remedir() { for (const n of vivos.values()) medir(n); },
  };
}
/** Una entrada por cada local: el principal y las demás sedes. */
export const locales = (filas, id) => filas.filter(f => f.aliado_id === id && Number.isFinite(f.lat) && Number.isFinite(f.lng))
  .map(f => ({ id: f.sede_id || "", nombre: f.sede_nombre || "", lat: f.lat, lng: f.lng }))
  .sort((a, b) => !!a.id - !!b.id || a.nombre.localeCompare(b.nombre, "es"));
