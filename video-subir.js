/* ============================================================
   Prepara el video de un producto antes de subirlo: el dueño escoge desde
   dónde empieza y qué parte se ve, y sale vertical, de 15 segundos como
   máximo, hasta 1080 x 1920 y en un formato que abre cualquier celular.
   Todo pasa en su equipo; al servidor solo llega el resultado.

     const r = await elegirVideo(archivo);   // null si cancela
     r.video, r.portada                      // dos File listos para subir
   ============================================================ */
const SEGUNDOS = 15, ANCHO = 1080, ALTO = 1920, FLUJO = 5e6, PESO_DIRECTO = 30e6;
const hoja = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./video-subir.css?v=1", import.meta.url).href });
document.head.append(hoja);
const par = (n) => Math.max(2, Math.round(n / 2) * 2);
const reloj = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const esVideo = (f) => !!f && (f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(f.name));

export function elegirVideo(archivo) {
  return new Promise((listo) => {
    const url = URL.createObjectURL(archivo), antes = document.activeElement, d = document.createElement("dialog");
    d.className = "vs"; d.setAttribute("aria-labelledby", "vs-t");
    d.innerHTML = `<h2 id="vs-t">Ajusta tu video</h2>
      <div class="vs-marco"><video playsinline muted loop></video><span class="vs-espera">Abriendo…</span></div>
      <div class="vs-controles" hidden>
        <label class="vs-desde" hidden><span>Desde dónde empieza <b></b></span><input type="range" min="0" step="0.1" value="0"><small>La carta muestra ${SEGUNDOS} segundos. Mueve la barra hasta la mejor parte.</small></label>
        <label class="vs-lado" hidden><span>Qué parte se ve</span><input type="range" min="0" max="100" value="50"><small>Tu video es horizontal y la carta es vertical. Graba con el celular parado y se verá completo.</small></label>
      </div>
      <p class="vs-mal" role="alert" hidden></p>
      <div class="vs-avance" hidden><i></i></div>
      <div class="vs-botones"><button type="button" class="vs-no">Cancelar</button><button type="button" class="vs-si" disabled>Usar este video</button></div>`;
    document.body.append(d);
    const $ = (s) => d.querySelector(s), v = $("video"), si = $(".vs-si"), desde = $(".vs-desde input"), lado = $(".vs-lado input");
    let tarea = null, cerrado = false;
    const cerrar = (r) => { if (cerrado) return; cerrado = true; tarea?.cancel?.(); v.removeAttribute("src"); v.load(); URL.revokeObjectURL(url); d.close(); d.remove(); antes?.focus?.(); listo(r); };
    const mal = (t) => { $(".vs-mal").textContent = t; $(".vs-mal").hidden = false; $(".vs-espera").hidden = true; };
    $(".vs-no").onclick = () => cerrar(null); d.addEventListener("cancel", (e) => { e.preventDefault(); cerrar(null); });
    d.showModal(); v.src = url;
    v.onerror = () => { if (!cerrado) mal("Este equipo no puede abrir ese video. Súbelo desde el celular con el que lo grabaste, o escoge otro."); };
    v.onloadedmetadata = async () => {
      // Algunos grabados en el navegador no dicen cuánto duran hasta buscar el final.
      if (!Number.isFinite(v.duration)) await new Promise(r => { v.ondurationchange = () => Number.isFinite(v.duration) && r(); v.currentTime = 1e7; setTimeout(r, 3000); });
      const total = Number.isFinite(v.duration) ? v.duration : SEGUNDOS, W = v.videoWidth, H = v.videoHeight;
      if (!W || !H) { mal("No encontramos imagen en ese archivo. Escoge otro video."); return; }
      const vuelta = () => { const t = Number(desde.value); if (v.currentTime > t + SEGUNDOS || v.currentTime < t - .5) v.currentTime = t; };
      $(".vs-espera").hidden = true; $(".vs-controles").hidden = false; si.disabled = false;
      $(".vs-desde").hidden = total <= SEGUNDOS + .5; desde.max = Math.max(0, total - SEGUNDOS);
      const ver = () => { $(".vs-desde b").textContent = `${reloj(desde.value)} de ${reloj(total)}`; }; ver();
      desde.oninput = () => { ver(); v.currentTime = Number(desde.value); };
      $(".vs-lado").hidden = W / H <= .6; lado.oninput = () => { v.style.objectPosition = `${lado.value}% 50%`; };
      v.ontimeupdate = vuelta; v.currentTime = 0; v.play().catch(() => {});
      si.onclick = async () => {
        si.disabled = desde.disabled = lado.disabled = true; si.textContent = "Preparando…"; $(".vs-mal").hidden = true; $(".vs-avance").hidden = false;
        const avance = (p) => { $(".vs-avance i").style.width = `${Math.round(p * 100)}%`; si.textContent = `Preparando ${Math.round(p * 100)} %`; };
        try {
          const corte = { desde: Number(desde.value), hasta: Math.min(total, Number(desde.value) + SEGUNDOS), x: Number(lado.value) / 100, W, H };
          const portada = await sacarPortada(v, corte, vuelta);
          const video = await convertir(archivo, corte, avance, (t) => { tarea = t; });
          cerrar({ video, portada });
        } catch (e) {
          if (cerrado) return;
          console.error(e); tarea = null; $(".vs-avance").hidden = true; si.disabled = desde.disabled = lado.disabled = false; si.textContent = "Usar este video";
          mal(e.paraLeer || "No pudimos preparar el video. Intenta con otro, o súbelo desde tu celular."); v.play().catch(() => {});
        }
      };
    };
  });
}

// La parte vertical que se ve, igual a como la muestra el marco.
function recorte({ W, H, x }) {
  const w = Math.min(W, H * 9 / 16), h = Math.min(H, W * 16 / 9);
  return { left: Math.round((W - w) * x), top: Math.round((H - h) / 2), width: Math.round(w), height: Math.round(h) };
}
async function sacarPortada(v, corte, vuelta) {
  v.pause(); v.ontimeupdate = null;
  await new Promise(r => { v.onseeked = r; v.currentTime = Math.max(.05, corte.desde + .05); setTimeout(r, 2500); });
  const r = recorte(corte), e = Math.min(1, ALTO / r.height), c = document.createElement("canvas");
  c.width = par(r.width * e); c.height = par(r.height * e);
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(v, r.left, r.top, r.width, r.height, 0, 0, c.width, c.height);
  v.ontimeupdate = vuelta;
  const b = await new Promise(s => c.toBlob(s, "image/jpeg", .88));
  return b && new File([b], "portada.jpg", { type: "image/jpeg" });
}
const falla = (t) => Object.assign(new Error(t), { paraLeer: t });

/** Exportada para poder probarla con otro formato. */
export async function convertir(archivo, corte, avance = () => {}, alEmpezar = () => {}, codec = "avc") {
  const r = recorte(corte), e = Math.min(1, ALTO / r.height, ANCHO / r.width), width = par(r.width * e), height = par(r.height * e);
  const bitrate = Math.round(Math.max(1.8e6, FLUJO * width * height / (ANCHO * ALTO)));
  const B = await import("./vendor/mediabunny-1.66.8.min.mjs");
  if (!("VideoEncoder" in window) || !await B.canEncodeVideo(codec, { width, height, bitrate })) {
    // Navegador viejo: va como vino, si es liviano y de un formato que abre en todas partes.
    if (/^video\/(mp4|webm)$/.test(archivo.type) && archivo.size <= PESO_DIRECTO) return new File([archivo], `video.${archivo.type.split("/")[1]}`, { type: archivo.type });
    throw falla("Este navegador no puede preparar el video. Actualízalo, o súbelo desde tu celular.");
  }
  const input = new B.Input({ source: new B.BlobSource(archivo), formats: B.ALL_FORMATS });
  const pista = await input.getPrimaryVideoTrack();
  if (!pista || !await pista.canDecode()) throw falla("Este equipo no puede abrir ese video. Súbelo desde el celular con el que lo grabaste.");
  const ritmo = (await pista.computePacketStats(90)).averagePacketRate, target = new B.BufferTarget();
  const c = await B.Conversion.init({
    input, output: new B.Output({ format: new B.Mp4OutputFormat({ fastStart: "in-memory" }), target }), tracks: "primary", showWarnings: false, tags: {},
    video: { codec, bitrate, crop: r, width, height, fit: "fill", forceTranscode: true, allowTransformationMetadata: false, keyFrameInterval: 2, ...(ritmo > 32 ? { frameRate: 30 } : {}) },
    audio: { codec: "aac" }, trim: { start: corte.desde, end: corte.hasta },
  });
  if (!c.isValid || !c.utilizedTracks.some(t => t.type === "video" || t.isVideoTrack?.())) throw falla("No pudimos preparar ese video. Intenta con otro.");
  const conSonido = c.utilizedTracks.some(t => t.type === "audio" || t.isAudioTrack?.());
  alEmpezar(c); c.onProgress = avance; await c.execute();
  return new File([target.buffer], `video${conSonido ? "" : "-mudo"}.mp4`, { type: "video/mp4" });
}
