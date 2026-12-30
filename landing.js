/* ============================================================
   EL CLUB DE LA GENTE — Movimiento de la portada
   Título por palabras, escena de la ClubCard en el hero, flechas de
   promociones y contador del ejemplo de ahorro. Sin librerías.
   Respeta "reducir movimiento" del sistema: todo queda visible y quieto.
   ============================================================ */
(function () {
  const raiz = document.documentElement;
  const porId = (id) => document.getElementById(id);
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)");
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const nf = new Intl.NumberFormat("es-CO");

  if (reducido.matches) raiz.classList.add("sin-movimiento");

  /* ---------- Enlaces de registro: conservan el referido (?ref=) ---------- */
  const ref = new URLSearchParams(location.search).get("ref");
  if (ref) document.querySelectorAll("a[data-registro]").forEach((a) => {
    a.href += (a.getAttribute("href").includes("?") ? "&" : "?") + "ref=" + encodeURIComponent(ref);
  });

  /* ---------- Título del hero: cada palabra sube desde su propia máscara ---------- */
  const titulo = porId("hero-title");
  if (titulo && !reducido.matches) {
    const palabras = titulo.textContent.trim().split(/\s+/);
    titulo.setAttribute("aria-label", titulo.textContent.trim());
    titulo.innerHTML = palabras
      .map((p, i) => `<span class="pal" aria-hidden="true"><span style="--i:${i}">${p}</span></span>`).join(" ");
  }

  /* ---------- Escena del hero ----------
     La ClubCard se acerca y se valida (brillo), entra la foto de una promo
     real y sale su tiquete desde detrás de la tarjeta. */
  const escena = porId("escena");
  const card = porId("escena-card");
  const foto = porId("escena-foto");
  const tiquete = porId("escena-tiquete");
  const pausa = porId("escena-pausa");
  let visible = true;

  // Pide la foto reducida; si falla, intenta con la original.
  const cargarImagen = (src) => new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => { img.onerror = mal; img.src = src; };
    img.alt = "";
    img.src = window.CLUB.mini(src, 640);
  });
  const quieto = () => raiz.classList.contains("sin-movimiento") || !visible || document.hidden;

  function contarPct(el, hasta) {
    if (raiz.classList.contains("sin-movimiento")) { el.textContent = hasta + "%"; return; }
    const t0 = performance.now();
    (function paso(t) {
      const p = Math.max(0, Math.min((t - t0) / 650, 1));
      el.textContent = Math.round(hasta * (1 - Math.pow(1 - p, 3))) + "%";
      if (p < 1) requestAnimationFrame(paso);
    })(t0);
  }

  async function mostrarPromo(p) {
    const img = await cargarImagen(p.foto); // si falla, se salta esta promo
    tiquete.classList.remove("is-fuera");
    card.classList.add("is-valida");
    await espera(180);

    img.className = "escena__img";
    foto.appendChild(img);
    void img.offsetWidth;
    img.classList.add("is-in");

    porId("esc-aliado").textContent = p.aliado;
    porId("esc-titulo").textContent = p.titulo;
    porId("esc-pre").textContent = p.hasta ? "Hasta" : "";
    const logo = porId("esc-logo");
    logo.hidden = !p.logo;
    if (p.logo) logo.src = window.CLUB.mini(p.logo, 96);

    await espera(200);
    tiquete.classList.add("is-fuera");
    contarPct(porId("esc-pct"), p.pct);
    await espera(700);
    card.classList.remove("is-valida");
    foto.querySelectorAll(".escena__img:not(:last-child), .escena__marca").forEach((n) => n.remove());
  }

  async function iniciarEscena() {
    if (!escena || !window.CLUB) return;
    let promos, aliados;
    try { [promos, aliados] = await Promise.all([window.CLUB.escena, window.CLUB.aliados]); }
    catch (e) { return; } // sin conexión: quedan la ClubCard y la marca
    if (!promos.length) return;
    const porAliado = new Map(aliados.map((a) => [a.id, a]));
    promos.forEach((p) => {
      const a = porAliado.get(p.aliado_id);
      p.aliado = a?.nombre || "";
      p.logo = a?.imagen_url || "";
    });
    while (!raiz.classList.contains("listo")) await espera(50);
    if (promos.length > 1 && !reducido.matches) pausa.hidden = false;

    let i = 0, fallos = 0;
    while (fallos < promos.length) {
      try { await mostrarPromo(promos[i % promos.length]); fallos = 0; }
      catch (e) { fallos++; i++; continue; }
      if (promos.length < 2 || reducido.matches) return;
      i++;
      cargarImagen(promos[i % promos.length].foto).catch(() => {}); // la siguiente, lista de una vez
      await espera(4200);
      while (quieto()) await espera(300);
    }
  }
  iniciarEscena();

  if (escena) {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(escena);

    // La tarjeta sigue al mouse con una inclinación suave (solo con puntero fino)
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !reducido.matches) {
      const hero = porId("hero");
      let pend = false, x = 0, y = 0;
      hero.addEventListener("pointermove", (e) => {
        x = e.clientX / window.innerWidth - 0.5;
        y = (e.clientY - hero.getBoundingClientRect().top) / hero.offsetHeight - 0.5;
        if (pend) return;
        pend = true;
        requestAnimationFrame(() => {
          pend = false;
          escena.style.setProperty("--mx", x.toFixed(3));
          escena.style.setProperty("--my", y.toFixed(3));
        });
      });
      hero.addEventListener("pointerleave", () => {
        escena.style.setProperty("--mx", 0);
        escena.style.setProperty("--my", 0);
      });
    }
  }

  pausa?.addEventListener("click", () => {
    const parado = raiz.classList.toggle("sin-movimiento");
    pausa.setAttribute("aria-label", parado ? "Reanudar animaciones" : "Pausar animaciones");
    pausa.querySelector("path").setAttribute("d", parado ? "M8 5v14l11-7z" : "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
  });

  /* ---------- Ejemplo de ahorro: el precio baja al aparecer ---------- */
  const baja = document.querySelector("[data-baja]");
  if (baja && !reducido.matches) {
    const de = +baja.dataset.baja, a = +baja.dataset.a;
    baja.textContent = "$" + nf.format(de);
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      obs.disconnect();
      setTimeout(() => {
        const t0 = performance.now();
        (function paso(t) {
          const p = Math.max(0, Math.min((t - t0) / 1000, 1));
          const v = de + (a - de) * (1 - Math.pow(1 - p, 3));
          baja.textContent = "$" + nf.format(Math.round(v / 100) * 100);
          if (p < 1) requestAnimationFrame(paso);
        })(t0);
      }, 700);
    }, { threshold: 0.6 });
    obs.observe(baja);
  }

  /* ---------- Flechas de promociones ---------- */
  const track = porId("promo-carrusel-track");
  const flechas = porId("promo-flechas");
  if (track && flechas) {
    const [ant, sig] = flechas.querySelectorAll("button");
    const actualizar = () => {
      const max = track.scrollWidth - track.clientWidth;
      flechas.hidden = max < 8;
      ant.disabled = track.scrollLeft < 8;
      sig.disabled = track.scrollLeft > max - 8;
    };
    flechas.addEventListener("click", (e) => {
      const b = e.target.closest("[data-dir]");
      const primera = track.querySelector(".pv");
      if (!b || !primera) return;
      const paso = primera.offsetWidth + 24;
      const cuantas = Math.max(1, Math.floor(track.clientWidth / paso) - 1);
      track.scrollBy({ left: b.dataset.dir * paso * cuantas, behavior: reducido.matches ? "auto" : "smooth" });
    });
    track.addEventListener("scroll", actualizar, { passive: true });
    window.addEventListener("resize", actualizar);
    window.addEventListener("club:promos", actualizar);
    actualizar();
  }

  /* ---------- Video del mapa: se descarga solo al acercarse y para si no se ve ---------- */
  const vuelo = porId("mapa-video");
  if (vuelo && !reducido.matches && !navigator.connection?.saveData && "IntersectionObserver" in window) {
    new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return vuelo.pause();
      if (!vuelo.src) vuelo.src = vuelo.dataset.src;
      vuelo.play().catch(() => {});
    }, { rootMargin: "150px" }).observe(vuelo);
  }

  /* ---------- "Hazte miembro" dentro del modal: lo cierra y baja a planes ---------- */
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-cerrar-pm]")) porId("pm-modal-ov")?.classList.remove("is-open");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") document.querySelectorAll(".pm-modal-ov.is-open, .cc-modal-ov.is-open").forEach((m) => m.classList.remove("is-open"));
  });
})();
