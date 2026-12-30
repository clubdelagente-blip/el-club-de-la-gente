/* ============================================================
   EL CLUB DE LA GENTE — Admin: poner a cada aliado en el mapa
   El pin está fijo en el centro y se mueve el mapa por debajo: con el
   dedo es más exacto que arrastrar un pin. Guarda en aliados_ubicacion.
   ============================================================ */
import { estilo, MUNICIPIO } from "./mapa-dibujo.js?v=2";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CENTRO = [-74.3645, 4.3405];
const dentro = (la, lo) => la > 4.2 && la < 4.45 && lo > -74.57 && lo < -74.25;

// Acepta "4.3414, -74.3621" o un link largo de Google Maps.
export function leerPunto(t) {
  const s = decodeURIComponent(String(t || "").replace(/%(?![0-9a-f]{2})/gi, "%25"));
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/[?&](?:q|query|destination|ll)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/) || s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || s.match(/^\s*(-?\d+\.\d+)\s*[,;\s]\s*(-?\d+\.\d+)\s*$/);
  return m ? { lat: +m[1], lng: +m[2] } : null;
}
const cargarLibreria = () => window.maplibregl ? Promise.resolve() : new Promise((si, no) => {
  const c = document.createElement("link"); c.rel = "stylesheet"; c.href = "vendor/maplibre-gl-4.7.1.css";
  const s = document.createElement("script"); s.src = "vendor/maplibre-gl-4.7.1.js"; s.onload = si; s.onerror = no;
  document.head.append(c, s);
});

export async function abrirUbicador(supabase, aliados, primero) {
  const lista = aliados.filter(a => a.activo && !a.contaclub_standalone).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const ov = document.createElement("div");
  ov.className = "ub"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Ubicar aliados en el mapa");
  ov.innerHTML = `
    <div class="ub-cab"><div><h2>Ubicar aliados</h2><p id="ub-cuenta">Cargando…</p></div><button type="button" class="ad-btn" id="ub-salir">Cerrar</button></div>
    <div class="ub-lista" id="ub-lista"></div>
    <div class="ub-mapa"><div id="ub-mapa"></div><div class="ub-pin" id="ub-pin" aria-hidden="true"><span></span></div>
      <button type="button" class="ad-btn ub-gps" id="ub-gps">Estoy en el local</button></div>
    <div class="ub-pie">
      <p id="ub-msg" role="status"></p>
      <div class="ub-pegar"><input id="ub-txt" type="text" autocomplete="off" aria-label="Coordenadas o link de Google Maps" placeholder="O pega las coordenadas de Google Maps"><button type="button" class="ad-btn" id="ub-ir">Ir</button></div>
      <div class="ub-acc"><button type="button" class="ad-btn" id="ub-sin">No tiene local</button><button type="button" class="ad-btn ad-btn--verde" id="ub-ok">Guardar aquí</button></div>
    </div>`;
  document.body.append(ov);
  window.bloquearScroll?.();
  const $ = (s) => ov.querySelector(s);
  const volver = document.activeElement;
  let map = null, puntos = new Map(), actual = null, ocupado = false;
  const cerrar = () => { map?.remove(); ov.remove(); removeEventListener("keydown", tecla); window.desbloquearScroll?.(); volver?.focus?.(); };
  const tecla = (e) => { if (e.key === "Escape") cerrar(); };
  addEventListener("keydown", tecla);
  $("#ub-salir").onclick = cerrar;
  const msg = (t, mal) => { $("#ub-msg").textContent = t; $("#ub-msg").classList.toggle("mal", !!mal); };
  const estado = (a) => { const p = puntos.get(a.id); return !p ? ["falta", "Falta"] : p.sin_local ? ["sin", "Sin local"] : ["ok", "Ubicado"]; };

  function pintar() {
    const faltan = lista.filter(a => !puntos.has(a.id)).length;
    $("#ub-cuenta").textContent = faltan ? `${faltan === 1 ? "Falta 1" : `Faltan ${faltan}`} de ${lista.length}` : "Listo, no falta ninguno";
    $("#ub-lista").innerHTML = lista.map(a => { const [c, t] = estado(a); return `<button type="button" data-u="${esc(a.id)}" class="${a === actual ? "es" : ""}" aria-pressed="${a === actual}">${a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="">` : ""}<span><b>${esc(a.nombre)}</b><small class="${c}">${t}</small></span></button>`; }).join("");
  }
  function elegir(a) {
    actual = a; pintar();
    $("#ub-lista .es")?.scrollIntoView({ block: "nearest", inline: "center" });
    const p = puntos.get(a.id), v = p && !p.sin_local;
    $("#ub-pin").querySelector("span").innerHTML = a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="">` : esc(a.nombre[0]);
    map?.jumpTo({ center: v ? [p.lng, p.lat] : CENTRO, zoom: v ? 18 : 15.5 });
    $("#ub-txt").value = "";
    msg(`${a.nombre}${a.direccion ? ` · ${a.direccion}` : ""}. ${v ? "Ya está ubicado; mueve el mapa si quieres corregirlo." : "Mueve el mapa hasta que la punta quede en el local."}`);
  }
  async function guardar(datos, dicho) {
    if (!actual || ocupado) return;
    ocupado = true; const a = actual;
    ov.querySelectorAll(".ub-acc button").forEach(b => { b.disabled = true; });
    const fila = { aliado_id: a.id, lat: null, lng: null, sin_local: false, ...datos, actualizado: new Date().toISOString() };
    const { error } = await supabase.from("aliados_ubicacion").upsert(fila, { onConflict: "aliado_id" }).then(r => r, e => ({ error: e }));
    ocupado = false;
    ov.querySelectorAll(".ub-acc button").forEach(b => { b.disabled = false; });
    if (error) { console.error("ubicación:", error); return msg("No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.", true); }
    puntos.set(a.id, fila);
    const sig = lista.find(x => !puntos.has(x.id));
    if (sig) { elegir(sig); msg(`${a.nombre}: ${dicho}. Ahora ubica ${sig.nombre}${sig.direccion ? ` (${sig.direccion})` : ""}.`); }
    else { pintar(); msg(`${a.nombre}: ${dicho}. Ya no falta ninguno.`); }
  }
  const irA = (la, lo) => { if (!dentro(la, lo)) return msg("Ese punto queda fuera de Fusagasugá.", true); map.jumpTo({ center: [lo, la], zoom: 18.3 }); msg("Revisa que la punta quede en el local y toca “Guardar aquí”."); };
  $("#ub-lista").onclick = (e) => { const b = e.target.closest("[data-u]"); if (b) elegir(lista.find(a => a.id === b.dataset.u)); };
  $("#ub-sin").onclick = () => guardar({ sin_local: true }, "sin local");
  $("#ub-ok").onclick = () => {
    const c = map.getCenter();
    if (!dentro(c.lat, c.lng)) return msg("Ese punto queda fuera de Fusagasugá.", true);
    if (map.getZoom() < 16.5) return msg("Acércate más para que el punto quede exacto.", true);
    guardar({ lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }, "guardado");
  };
  const pegar = () => { const t = $("#ub-txt").value, p = leerPunto(t); if (p) irA(p.lat, p.lng); else msg(/goo\.gl/.test(t) ? "Ese link corto no trae el punto. En Google Maps, deja el dedo sobre el local y copia los números que salen arriba." : "No encontré coordenadas ahí. Se ven así: 4.341493, -74.362178", true); };
  $("#ub-ir").onclick = pegar;
  $("#ub-txt").onkeydown = (e) => { if (e.key === "Enter") pegar(); };
  $("#ub-gps").onclick = () => {
    msg("Buscando dónde estás…");
    if (!navigator.geolocation) return msg("Este navegador no permite usar la ubicación.", true);
    navigator.geolocation.getCurrentPosition(({ coords: c }) => ov.isConnected && irA(c.latitude, c.longitude), () => msg("No pudimos ver tu ubicación. Dale permiso en el navegador.", true), { enableHighAccuracy: true, timeout: 12000 });
  };

  const [r] = await Promise.all([supabase.from("aliados_ubicacion").select("*"), cargarLibreria().catch(() => {})]);
  if (!ov.isConnected) return;
  if (r.error) {
    console.error("ubicaciones:", r.error);
    $("#ub-cuenta").textContent = "No se pudieron cargar las ubicaciones.";
    ov.querySelectorAll(".ub-acc button, #ub-ir, #ub-gps").forEach(b => { b.disabled = true; });
    return msg(r.error.code === "PGRST205" ? "Falta pegar el código del mapa en Supabase." : "Revisa tu conexión y vuelve a abrir.", true);
  }
  puntos = new Map(r.data.map(p => [p.aliado_id, p]));
  try {
    map = new maplibregl.Map({ container: $("#ub-mapa"), style: estilo(new URL("mapa/", location.href).href, { plano: true }), center: CENTRO, zoom: 15.5, minZoom: 11, maxZoom: 19.5, maxBounds: [[-74.7, 4.1], [-74.1, 4.55]], pitchWithRotate: false, dragRotate: false, attributionControl: { compact: true } });
    map.touchZoomRotate.disableRotation();
    window.__ubMapa = map;
  } catch (e) {
    console.error("mapa:", e);
    ov.querySelectorAll("#ub-ok, #ub-ir, #ub-gps").forEach(b => { b.disabled = true; });
    pintar(); return msg("Este dispositivo no puede mostrar el mapa. Prueba en otro.", true);
  }
  const ini = lista.find(a => a.id === primero) || lista.find(a => !puntos.has(a.id)) || lista[0];
  if (ini) elegir(ini); else pintar();
}
