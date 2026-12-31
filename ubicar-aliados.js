/* ============================================================
   EL CLUB DE LA GENTE — Admin: poner a cada aliado en el mapa
   El pin está fijo en el centro y se mueve el mapa por debajo: con el
   dedo es más exacto que arrastrar un pin. Guarda en aliados_ubicacion.
   Se ve la misma imagen 3D del mapa público; lo que queda por fuera de
   ella se ubica en el mapa plano. Entiende direcciones (direcciones.js).
   ============================================================ */
import { estilo } from "./mapa-dibujo.js?v=3";
import { cargarVista, enFoto, desdeFoto, estiloCine } from "./mapa-cine.js?v=5";
import { usarCalles, usarSitios, buscarSitio, buscarDireccion, leerDireccion } from "./direcciones.js?v=2";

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
    <div class="ub-mapa"><div id="ub-3d"></div><div id="ub-mapa" hidden></div><div class="ub-pin" id="ub-pin" aria-hidden="true"><span></span></div>
      <div class="ub-arriba"><div class="ub-vista" role="group" aria-label="Tipo de mapa"><button type="button" data-v="3d" aria-pressed="true">3D</button><button type="button" data-v="plano" aria-pressed="false">Plano</button></div>
      <button type="button" class="ad-btn" id="ub-gps">Estoy en el local</button></div></div>
    <div class="ub-pie">
      <div class="ub-sedes" id="ub-sedes" role="group" aria-label="Sedes" hidden></div>
      <p id="ub-msg" role="status"></p>
      <label class="ub-nombre" id="ub-nombre" hidden>Nombre de esta sede<input id="ub-sede" type="text" maxlength="40" autocomplete="off" placeholder="Ej: Manila, Centro"></label>
      <div class="ub-pegar"><input id="ub-txt" type="text" autocomplete="off" aria-label="Dirección, nombre del lugar, coordenadas o link de Google Maps" placeholder="Dirección o lugar"><button type="button" class="ad-btn" id="ub-ir">Buscar</button></div>
      <div class="ub-acc"><button type="button" class="ad-btn" id="ub-sin">No tiene local</button><button type="button" class="ad-btn ad-btn--verde" id="ub-ok">Guardar aquí</button></div>
    </div>`;
  document.body.append(ov);
  window.bloquearScroll?.();
  const $ = (s) => ov.querySelector(s);
  const volver = document.activeElement;
  let puntos = new Map(), actual = null, ocupado = false;
  // Las demás sedes van en aliados_sedes. sede: null = la principal; { id } = una guardada; { nueva: true } = sin guardar
  let sedes = [], haySedes = true, sede = null, quitar = false;
  const suyas = (a) => sedes.filter(s => s.aliado_id === a.id);
  function pintarSedes() {
    const p = actual && puntos.get(actual.id), l = actual ? suyas(actual) : [], c = $("#ub-sedes"), ver = !!p || l.length > 0;
    c.hidden = !ver; quitar = false;
    const b = (id, t, es) => `<button type="button" data-s="${esc(id)}" aria-pressed="${es}">${esc(t)}</button>`;
    c.innerHTML = b("", "Principal", !sede) + l.map((s, i) => b(s.id, s.nombre || `Sede ${i + 2}`, sede?.id === s.id)).join("") + b("+", sede?.nueva ? "Sede nueva" : "+ Agregar sede", !!sede?.nueva);
    $("#ub-nombre").hidden = !sede; $("#ub-sede").value = sede?.nombre || "";
    $("#ub-sin").textContent = !sede ? "No tiene local" : sede.nueva ? "Cancelar" : "Quitar sede";
    $("#ub-ok").textContent = sede ? "Guardar sede" : "Guardar aquí";
    c.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }
  function elegirSede(id) {
    if (id === "+" && !haySedes) return msg("Falta pegar el código de las sedes en Supabase.", true);
    sede = id === "+" ? { nueva: true } : sedes.find(s => s.id === id) || null;
    pintarSedes();
    const p = sede?.id ? sede : !sede ? puntos.get(actual.id) : null;
    if (listo() && Number.isFinite(p?.lat)) { if (hay3d) ver("3d"); llevar({ lat: p.lat, lng: p.lng }, true); }
    if (sede?.nueva) { $("#ub-txt").value = ""; msg(`Otra sede de ${actual.nombre}: ponle un nombre, busca su dirección y guarda.`); }
    else msg(sede ? `${actual.nombre}, sede ${sede.nombre || "sin nombre"}. Mueve el mapa si quieres corregirla.` : `${actual.nombre}, local principal.`);
  }
  async function guardarSede(c) {
    if (ocupado) return;
    const nombre = $("#ub-sede").value.trim(), a = actual, s = sede;
    if (!nombre) { $("#ub-sede").focus(); return msg("Ponle un nombre a la sede, por ejemplo el barrio.", true); }
    const datos = { aliado_id: a.id, nombre, lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) };
    ocupado = true;
    const t = supabase.from("aliados_sedes"), { data, error } = await (s.id ? t.update(datos).eq("id", s.id) : t.insert(datos)).select().single().then(r => r, e => ({ error: e }));
    ocupado = false;
    if (error) { console.error("sede:", error); return msg("No se pudo guardar la sede. Revisa tu conexión e inténtalo de nuevo.", true); }
    sedes = [...sedes.filter(x => x.id !== data.id), data];
    if (actual !== a) return pintar();
    sede = data; pintar(); pintarSedes(); msg(`Sede ${nombre} guardada. Puedes agregar otra o seguir con otro aliado.`);
  }
  async function quitarSede() {
    if (ocupado) return;
    if (sede.nueva) return elegirSede("");
    if (!quitar) { quitar = true; $("#ub-sin").textContent = "Sí, quitarla"; return msg(`¿Quitar la sede ${sede.nombre} del mapa?`, true); }
    const s = sede; ocupado = true;
    const { error } = await supabase.from("aliados_sedes").delete().eq("id", s.id).then(r => r, e => ({ error: e }));
    ocupado = false;
    if (error) { console.error("sede:", error); return msg("No se pudo quitar. Revisa tu conexión e inténtalo de nuevo.", true); }
    sedes = sedes.filter(x => x.id !== s.id);
    pintar(); if (sede === s) { elegirSede(""); msg(`Sede ${s.nombre} quitada del mapa.`); }
  }
  // Los dos mapas: el 3D (coordenadas de la imagen) y el plano (reales). Se crean al usarlos.
  const mapas = { "3d": null, plano: null }, base = new URL("mapa/", location.href).href;
  let modo = "3d", hay3d = false, exacto = null;
  const listo = () => mapas[modo];
  function mapa(m) {
    if (mapas[m]) return mapas[m];
    const comun = { dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: true } };
    const x = mapas[m] = m === "3d"
      ? new maplibregl.Map({ ...comun, container: $("#ub-3d"), style: estiloCine(base), center: enFoto(...CENTRO), zoom: 4.2, minZoom: 2.3, maxZoom: 7, renderWorldCopies: false })
      : new maplibregl.Map({ ...comun, container: $("#ub-mapa"), style: estilo(base), center: CENTRO, zoom: 15.5, minZoom: 11, maxZoom: 19.5, maxBounds: [[-74.7, 4.1], [-74.1, 4.55]] });
    x.touchZoomRotate.disableRotation(); x.keyboard.disableRotation();
    // Si lo mueven con la mano, el punto ya no es el que se buscó
    x.on("move", (e) => { if (e.originalEvent) exacto = null; });
    return x;
  }
  // Lugar real que está debajo de la punta del pin
  function punto() {
    if (exacto) return exacto;
    const c = mapas[modo].getCenter();
    if (modo === "plano") return { lat: c.lat, lng: c.lng };
    const p = desdeFoto(c.lng, c.lat); return p && { lat: p[1], lng: p[0] };
  }
  function ver(m) {
    modo = m;
    $("#ub-3d").hidden = m !== "3d"; $("#ub-mapa").hidden = m === "3d";
    ov.querySelectorAll("[data-v]").forEach(b => b.setAttribute("aria-pressed", b.dataset.v === m));
    mapa(m).resize();
    window.__ubMapa = mapas[m];
  }
  // Lleva la punta a un lugar real. Si no sale en la imagen 3D, pasa al plano.
  function llevar(p, cerca) {
    const f = hay3d && enFoto(p.lng, p.lat);
    if (modo === "3d" && !f) ver("plano");
    mapa(modo).jumpTo(modo === "3d" ? { center: f, zoom: cerca ? 5.7 : 4.2 } : { center: [p.lng, p.lat], zoom: cerca ? 18 : 15.5 });
    exacto = p;
  }
  const cerrar = () => { Object.values(mapas).forEach(m => m?.remove()); ov.remove(); removeEventListener("keydown", tecla); window.desbloquearScroll?.(); volver?.focus?.(); };
  const tecla = (e) => { if (e.key === "Escape") cerrar(); };
  addEventListener("keydown", tecla);
  $("#ub-salir").onclick = cerrar;
  const msg = (t, mal) => { $("#ub-msg").textContent = t; $("#ub-msg").classList.toggle("mal", !!mal); };
  const estado = (a) => { const p = puntos.get(a.id); return !p ? ["falta", "Falta"] : p.sin_local ? ["sin", "Sin local"] : ["ok", suyas(a).length ? `${suyas(a).length + 1} sedes` : "Ubicado"]; };

  function pintar() {
    const faltan = lista.filter(a => !puntos.has(a.id)).length;
    $("#ub-cuenta").textContent = faltan ? `${faltan === 1 ? "Falta 1" : `Faltan ${faltan}`} de ${lista.length}` : "Listo, no falta ninguno";
    $("#ub-lista").innerHTML = lista.map(a => { const [c, t] = estado(a); return `<button type="button" data-u="${esc(a.id)}" class="${a === actual ? "es" : ""}" aria-pressed="${a === actual}">${a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="">` : ""}<span><b>${esc(a.nombre)}</b><small class="${c}">${t}</small></span></button>`; }).join("");
  }
  function elegir(a) {
    actual = a; sede = null; pintar(); pintarSedes();
    $("#ub-lista .es")?.scrollIntoView({ block: "nearest", inline: "center" });
    const p = puntos.get(a.id), v = p && !p.sin_local;
    $("#ub-pin").querySelector("span").innerHTML = a.imagen_url ? `<img src="${esc(a.imagen_url)}" alt="">` : esc(a.nombre[0]);
    if (listo()) {
      if (hay3d) ver("3d");
      llevar(v ? { lat: p.lat, lng: p.lng } : { lat: CENTRO[1], lng: CENTRO[0] }, v);
    }
    $("#ub-txt").value = a.direccion || "";
    msg(`${a.nombre}${a.direccion ? ` · ${a.direccion}` : ""}. ${v ? "Ya está ubicado; mueve el mapa si quieres corregirlo." : "Escribe la dirección o mueve el mapa hasta que la punta quede en el local."}`);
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
    else { pintar(); pintarSedes(); msg(`${a.nombre}: ${dicho}. Si tiene otra sede, toca “Agregar sede”.`); }
  }
  const irA = (la, lo, dicho) => { if (!dentro(la, lo)) return msg("Ese punto queda fuera de Fusagasugá.", true); llevar({ lat: la, lng: lo }, true); msg(dicho || "Revisa que la punta quede en el local y toca “Guardar aquí”."); };
  $("#ub-lista").onclick = (e) => { const b = e.target.closest("[data-u]"); if (b) elegir(lista.find(a => a.id === b.dataset.u)); };
  $("#ub-sedes").onclick = (e) => { const b = e.target.closest("[data-s]"); if (b) elegirSede(b.dataset.s); };
  $("#ub-sin").onclick = () => sede ? quitarSede() : guardar({ sin_local: true }, "sin local");
  $("#ub-ok").onclick = () => {
    const c = punto();
    if (!c || !dentro(c.lat, c.lng)) return msg("Ese punto queda fuera de Fusagasugá.", true);
    if (mapas[modo].getZoom() < (modo === "3d" ? 4.6 : 16.5)) return msg("Acércate más para que el punto quede exacto.", true);
    if (sede) return guardarSede(c);
    guardar({ lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6) }, "guardado");
  };
  const pegar = async () => {
    const t = $("#ub-txt").value.trim(), p = leerPunto(t);
    if (!t) return msg("Escribe la dirección, por ejemplo: Calle 7 #6-24.", true);
    if (p) return irA(p.lat, p.lng);
    if (/goo\.gl/.test(t)) return msg("Ese link corto no trae el punto. En Google Maps, deja el dedo sobre el local y copia los números que salen arriba.", true);
    await sitios;
    const s = buscarSitio(t);
    if (s) return irA(s.lat, s.lng, `${s.dicho}. Mueve el mapa hasta la puerta del local y guarda.`);
    if (!leerDireccion(t)) return msg("No encontré ese lugar. Escribe la dirección así: Calle 7 #6-24. También sirven las coordenadas de Google Maps.", true);
    if (!await calles) return msg("No se pudieron cargar las calles. Revisa tu conexión.", true);
    const d = buscarDireccion(t);
    if (!d) return msg("Esa calle no está en el mapa. Busca el local en Google Maps y pega aquí sus coordenadas.", true);
    irA(d.lat, d.lng, d.exacto ? `${d.dicho}. Es aproximado: mueve el mapa hasta la puerta del local y guarda.` : `No encontré ese cruce exacto; te dejé cerca (${d.dicho}). Mueve el mapa hasta el local antes de guardar.`);
  };
  const sitios = fetch(base + "sitios.json?v=1").then(r => r.ok ? r.json() : []).then(usarSitios).catch(e => console.error("sitios:", e));
  const calles = fetch(base + "calles.json?v=1").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => { usarCalles(d); return true; }).catch(e => { console.error("calles:", e); return false; });
  ov.querySelector(".ub-vista").onclick = (e) => {
    const m = e.target.closest("[data-v]")?.dataset.v; if (!m || m === modo || !listo()) return;
    const p = punto(), cerca = mapas[modo].getZoom() > (modo === "3d" ? 4.6 : 16.5), e0 = exacto;
    if (m === "3d" && !hay3d) return msg("La vista 3D no cargó. Usa el plano.", true);
    if (m === "3d" && p && !enFoto(p.lng, p.lat)) return msg("Este lugar queda por fuera de la vista 3D. Ubícalo en el plano.", true);
    ver(m); llevar(p || { lat: CENTRO[1], lng: CENTRO[0] }, cerca); exacto = e0 || p;
  };
  $("#ub-ir").onclick = pegar;
  $("#ub-txt").onkeydown = (e) => { if (e.key === "Enter") pegar(); };
  $("#ub-gps").onclick = () => {
    msg("Buscando dónde estás…");
    if (!navigator.geolocation) return msg("Este navegador no permite usar la ubicación.", true);
    navigator.geolocation.getCurrentPosition(({ coords: c }) => ov.isConnected && irA(c.latitude, c.longitude), () => msg("No pudimos ver tu ubicación. Dale permiso en el navegador.", true), { enableHighAccuracy: true, timeout: 12000 });
  };

  const [r, rs, vista] = await Promise.all([supabase.from("aliados_ubicacion").select("*"), supabase.from("aliados_sedes").select("*").order("creado"), cargarVista(base).catch(e => { console.error("vista:", e); return null; }), cargarLibreria().catch(() => {})]);
  hay3d = !!vista;
  if (!ov.isConnected) return;
  if (r.error) {
    console.error("ubicaciones:", r.error);
    $("#ub-cuenta").textContent = "No se pudieron cargar las ubicaciones.";
    ov.querySelectorAll(".ub-acc button, #ub-ir, #ub-gps").forEach(b => { b.disabled = true; });
    return msg(r.error.code === "PGRST205" ? "Falta pegar el código del mapa en Supabase." : "Revisa tu conexión y vuelve a abrir.", true);
  }
  puntos = new Map(r.data.map(p => [p.aliado_id, p]));
  haySedes = !rs.error; sedes = rs.data || [];
  if (rs.error) console.error("sedes:", rs.error);
  try {
    ver(hay3d ? "3d" : "plano");
  } catch (e) {
    console.error("mapa:", e);
    ov.querySelectorAll("#ub-ok, #ub-ir, #ub-gps").forEach(b => { b.disabled = true; });
    pintar(); return msg("Este dispositivo no puede mostrar el mapa. Prueba en otro.", true);
  }
  const ini = lista.find(a => a.id === primero) || lista.find(a => !puntos.has(a.id)) || lista[0];
  if (ini) elegir(ini); else pintar();
}
