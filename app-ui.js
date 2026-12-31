/* ============================================================
   EL CLUB DE LA GENTE — Capa de aplicación (movimiento)
   Va en el <head>, sin defer: la entrada y el sentido de cada
   transición se deciden ANTES del primer pintado.
   Solo la cargan las páginas del Club. dashboard.js también corre en
   ContaClub, donde window.ClubUI no existe y todo sigue como siempre.
   ============================================================ */
(function () {
  var raiz = document.documentElement;
  var ISO_G = "M53.23 75.44C58.31 75.10 62.23 74.33 67.24 72.70C68.17 72.40 69.40 71.91 70.95 71.22C75.30 69.28 76.65 69.17 79.48 70.52C81.26 71.37 81.52 71.27 80.61 70.07C80.27 69.63 79.89 68.82 79.67 68.09C79.29 66.81 79.18 53.45 79.54 52.10C79.89 50.75 80.78 49.52 81.95 48.72C82.60 48.28 82.90 47.90 82.73 47.73C82.66 47.66 78.48 47.61 68.37 47.58L54.10 47.53L54.10 47.83C54.10 48.07 54.23 48.25 54.79 48.79C55.66 49.65 56.09 50.26 56.50 51.28L56.83 52.10L62.63 52.12L68.43 52.15L68.50 56.37C68.60 61.91 68.47 63.00 67.58 64.32C65.39 67.59 55.88 69.58 48.10 68.41C38.97 67.03 32.55 62.05 30.43 54.69C28.47 47.88 31.17 40.12 37.11 35.48C46.27 28.33 61.94 28.72 71.38 36.34C72.23 37.02 72.88 37.66 74.28 39.20C75.17 40.16 75.30 39.92 75.06 37.75C74.90 36.28 74.75 35.30 74.47 33.84C73.76 30.05 73.50 28.49 73.33 26.90C73.16 25.35 73.09 25.30 71.77 25.80C70.35 26.34 67.88 26.27 63.77 25.57C62.36 25.34 60.21 25.03 59.38 24.95C59.03 24.92 58.37 24.85 57.91 24.80C50.50 23.96 42.64 24.57 36.96 26.43C14.62 33.73 10.17 58.67 29.14 70.21C32.97 72.54 36.75 73.91 42.04 74.90C45.21 75.49 49.43 75.69 53.23 75.44Z";
  var ISO_C = "M55.24 66.16C56.88 65.99 58.64 65.65 59.86 65.28C60.32 65.13 60.91 64.98 61.18 64.93C62.33 64.71 64.03 64.33 64.17 64.25C64.31 64.18 64.34 63.82 64.39 61.45C64.43 59.96 64.48 58.23 64.51 57.61C64.60 55.93 64.38 55.65 63.71 56.60C62.51 58.31 62.00 58.85 60.74 59.75C57.95 61.74 53.49 62.27 50.02 61.01C41.77 58.03 39.45 46.87 45.73 40.36C50.59 35.33 59.45 35.80 63.19 41.29C64.29 42.91 64.68 42.82 64.50 40.97C64.46 40.54 64.40 38.88 64.37 37.29C64.33 35.69 64.28 34.37 64.26 34.34C64.23 34.32 63.57 34.16 62.79 33.99C62.01 33.82 60.74 33.51 59.96 33.30C51.64 31.01 42.79 32.73 37.62 37.64C31.84 43.13 31.06 52.56 35.87 58.98C39.72 64.14 47.37 66.97 55.24 66.16Z";

  /* ---------- Visita: sin barra de miembro ----------
     Quien no tiene sesión solo está mirando: la barra de abajo (Tienda, Perfil…)
     es para miembros. El mapa, además, solo la muestra si se abrió desde la app
     (?app=1); desde la portada o un enlace suelto sale limpio aunque haya sesión. */
  var visita = !haySesion() || (/Mapa/.test(location.pathname) && !/[?&]app=1/.test(location.search) &&
    !/\/(Perfil|Directorio)/.test(document.referrer));
  if (visita) raiz.classList.add("visita");
  function haySesion() {
    try { return Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); }); } catch (e) { return false; }
  }

  /* ---------- Entrada: la C y la G giran por su lado y encajan ----------
     Sale una vez por apertura de la app; al pasar de una página a otra no. */
  var vieneDelClub = document.referrer && document.referrer.indexOf(location.origin) === 0;
  var vista = false;
  try { vista = sessionStorage.getItem("ecdlg_intro_app") === "1"; sessionStorage.setItem("ecdlg_intro_app", "1"); } catch (e) {}
  var conIntro = !vista && !vieneDelClub;
  if (conIntro) raiz.classList.add("con-intro");

  function intro() {
    if (!conIntro) return;
    var el = document.createElement("div");
    el.className = "intro-app";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<div class="intro-app__sello"><i class="intro-app__onda"></i><i class="intro-app__onda"></i>' +
      '<svg viewBox="0 0 100 100"><path class="iso-g" d="' + ISO_G + '"/><path class="iso-c" d="' + ISO_C + '"/></svg></div>' +
      '<p class="intro-app__lema"><span>Juntos</span> <span>ahorramos</span> <span>más</span></p>';
    document.body.appendChild(el);
    var t0 = performance.now(), fuera = false;
    function salir() {
      if (fuera) return; fuera = true;
      setTimeout(function () {
        el.classList.add("is-fuera"); raiz.classList.remove("con-intro"); raiz.classList.add("intro-lista");
        setTimeout(function () { el.remove(); }, 750);
        // La entrada de apertura sale una sola vez: si la clase se queda, se repite
        // en cada regreso a Inicio y se cruza con el deslizamiento de la pantalla.
        setTimeout(function () { raiz.classList.remove("intro-lista"); brillar(); }, 1300);
      }, Math.max(0, 1500 - (performance.now() - t0)));
    }
    document.addEventListener("DOMContentLoaded", salir);
    setTimeout(salir, 3500); // con mala conexión no se queda tapando la app
  }

  /* ---------- Sentido de las transiciones ----------
     Pestañas: se deslizan hacia el lado donde está la otra en la barra.
     Secciones internas: entran por la derecha y al volver salen por ahí.
     ClubCard: sube desde abajo, como sacarla del bolsillo. */
  var PESTANAS = ["inicio", "aliados", "mapa", "tienda", "perfil"];
  function sentido(de, a, volver) {
    if (a === "clubcard") return "sube";
    if (de === "clubcard") return "baja";
    var i = PESTANAS.indexOf(de), j = PESTANAS.indexOf(a);
    if (i > -1 && j > -1) return j > i ? "izq" : "der";
    if (volver || (j > -1 && i < 0)) return "atras";
    return "entra";
  }
  function lugar(url, esOrigen) {
    try {
      var u = new URL(url, location.href), p = decodeURIComponent(u.pathname);
      if (/Directorio/.test(p)) return "aliados";
      if (/Mapa/.test(p)) return "mapa";
      if (/Perfil/.test(p)) return (esOrigen ? sessionStorage.getItem("ecdlg_panel_app") : history.state && history.state.panel) || u.searchParams.get("panel") || "inicio";
      return p;
    } catch (e) { return ""; }
  }

  // Entre páginas (Perfil <-> Directorio <-> Planes...)
  addEventListener("pageswap", function (e) {
    var t = e.viewTransition;
    if (t) [t.ready, t.finished].forEach(function (p) { if (p) p.catch(function () {}); }); // si la otra página no la usa, no es un error
  });
  addEventListener("pagereveal", function (e) {
    if (!e.viewTransition) return;
    e.viewTransition.ready.catch(function () {}); // saltarla no es un error
    if (conIntro) { e.viewTransition.skipTransition(); return; }
    var act = window.navigation && navigation.activation, volver = false, de = document.referrer;
    if (act && act.from) {
      de = act.from.url;
      volver = act.navigationType === "traverse" && act.entry.index < act.from.index;
    }
    raiz.dataset.nav = sentido(lugar(de, true), lugar(location.href), volver);
    e.viewTransition.finished.catch(function () {}).finally(function () { delete raiz.dataset.nav; });
  });

  // La ClubCard siempre se encuentra de frente: al cambiar de pantalla, al volver
  // desde otra página y al salir de la app se endereza, sin que se vea el giro.
  function cardDeFrente() {
    document.querySelectorAll(".ccv2__flip.is-back").forEach(function (f) {
      f.classList.add("sin-giro");
      f.classList.remove("is-back");
      void f.offsetWidth; // aplica el cambio antes de devolver la animación
      f.classList.remove("sin-giro");
    });
  }
  addEventListener("pagehide", cardDeFrente);
  addEventListener("pageshow", cardDeFrente);
  document.addEventListener("visibilitychange", function () { if (document.hidden) cardDeFrente(); });

  // Un toque a mitad del giro lo devolvería a destiempo de las caras: se espera a que termine.
  var ultimoGiro = -9999;
  document.addEventListener("click", function (e) {
    var boton = e.target.closest("#cc-flip-toggle"), flip = e.target.closest(".app .ccv2__flip");
    if (!boton && (!flip || e.target.closest(".ccv2__flip button"))) return;
    var t = performance.now();
    if (t - ultimoGiro < 1400) e.stopPropagation(); else ultimoGiro = t;
  }, true);

  // Remate al llegar: la tarjeta visible se asienta y le pasa un brillo.
  // Empieza cuando la pantalla ya está quieta y desde su tamaño normal.
  var finBrillo = 0;
  function brillar() {
    var c = document.querySelector(".panel-view.is-active .ccv2"); if (!c) return;
    clearTimeout(finBrillo);
    c.classList.remove("llego"); void c.offsetWidth; c.classList.add("llego");
    finBrillo = setTimeout(function () { c.classList.remove("llego"); }, 1300);
  }

  // Entre paneles de la misma página. "cambiar" es quien toca el DOM.
  var actual = null, ultimaPestana = "inicio", enCurso = null;
  function alCambiar(panel) {
    actual = panel; tocados = [];
    try { sessionStorage.setItem("ecdlg_panel_app", panel); } catch (e) {}
    var esPestana = PESTANAS.indexOf(panel) > -1;
    if (esPestana) ultimaPestana = panel;
    document.body.dataset.panel = panel;
    document.body.dataset.nivel = esPestana ? "pestana" : "interna";
    window.scrollTo({ top: 0, behavior: "instant" });
    marcarPestana(ultimaPestana);
    alDesplazar();
  }
  function transicion(panel, cambiar, op) {
    op = op || {};
    if (actual === panel) { cambiar(); return; }
    var hacer = function () { cardDeFrente(); cambiar(); alCambiar(panel); };
    if (actual === null || op.sinMover || document.hidden) {
      if (actual === null && !conIntro) setTimeout(brillar, 700);
      hacer(); return;
    }
    var tipo = sentido(actual, panel, op.volver);
    if (enCurso) enCurso.skipTransition();
    if (!document.startViewTransition) { // navegadores viejos: entra solo lo nuevo
      hacer();
      var v = document.querySelector(".panel-view.is-active");
      if (v) { v.dataset.entra = tipo; setTimeout(function () { delete v.dataset.entra; brillar(); }, 450); }
      return;
    }
    raiz.dataset.nav = tipo;
    // Entre Inicio y ClubCard viaja la misma tarjeta, no dos distintas.
    if ((actual === "inicio" && panel === "clubcard") || (actual === "clubcard" && panel === "inicio")) raiz.dataset.viaja = "1";
    else delete raiz.dataset.viaja;
    var t = enCurso = document.startViewTransition(hacer);
    t.ready.catch(function () {});
    t.finished.finally(function () { if (enCurso === t) { enCurso = null; delete raiz.dataset.nav; delete raiz.dataset.viaja; brillar(); } });
  }

  /* ---------- Al salir de la app y volver: siempre en Inicio ----------
     Solo en el celular y con sesión, en Perfil y Directorio. El cambio se hace
     al salir, para que al volver ya esté Inicio en pantalla.
     Excepción: si hay algo a medio llenar (un formulario, un pago, una foto que
     se está eligiendo) se conserva, porque salir a WhatsApp o al banco es parte
     de ese paso. */
  var enPerfil = /Perfil/.test(location.pathname), enDirectorio = /Directorio/.test(location.pathname);
  var tocados = [], navegando = false, eligiendo = false;
  function hayNavegacion() { navegando = true; }
  function conSesionMovil() {
    if (innerWidth > 860 || !(enPerfil || enDirectorio)) return false;
    return haySesion();
  }
  function aMedias() {
    if (eligiendo) return true;
    var m = document.getElementById("modal-tienda");
    if (m && m.style.display !== "none" && m.querySelector("input:not([type=hidden]), textarea")) return true;
    return tocados.some(function (c) { return c.isConnected && c.value; });
  }
  document.addEventListener("input", function (e) {
    var c = e.target;
    if (!c.matches("textarea, input") || /^(search|date|month|checkbox|radio|range)$/.test(c.type)) return;
    if (/search|buscar/i.test(c.id + " " + c.className) || c.closest(".dir-search, .tienda-search")) return;
    if (tocados.indexOf(c) < 0) tocados.push(c);
  }, true);
  document.addEventListener("click", function (e) { if (e.target.matches("input[type=file]")) eligiendo = true; }, true);
  document.addEventListener("change", function (e) { if (e.target.type === "file") eligiendo = false; }, true);
  addEventListener("pagehide", hayNavegacion);
  addEventListener("pageshow", function () { navegando = false; });
  function marcaFuera(v) { try { if (v) sessionStorage.setItem("ecdlg_fuera", "1"); else sessionStorage.removeItem("ecdlg_fuera"); } catch (e) {} }

  // Si el celular cerró la página mientras estaba en segundo plano, vuelve a cargar aquí.
  var desdeInicio = false;
  try { desdeInicio = sessionStorage.getItem("ecdlg_fuera") === "1"; } catch (e) {}
  marcaFuera(false);
  if (conIntro && history.state && history.state.panel) desdeInicio = true; // apertura nueva que el sistema restauró
  desdeInicio = desdeInicio && conSesionMovil();
  if (desdeInicio && enDirectorio) location.replace("Perfil.html");

  function alSalir() {
    if (navegando || !conSesionMovil() || aMedias()) return;
    marcaFuera(true);
    if (enPerfil && window.irPanel && actual !== "inicio" && document.body.dataset.scrollY === undefined) {
      history.replaceState({ panel: "inicio" }, "", "Perfil.html");
      irPanel("inicio");
    } else if (enPerfil) window.scrollTo({ top: 0, behavior: "instant" });
  }
  function alVolver() {
    eligiendo = false;
    var fuera = false;
    try { fuera = sessionStorage.getItem("ecdlg_fuera") === "1"; } catch (e) {}
    marcaFuera(false);
    if (fuera && enPerfil) setTimeout(brillar, 250);
    // En Aliados, o con una ventana abierta, se entra de nuevo a Inicio.
    if (fuera && (enDirectorio || document.body.dataset.scrollY !== undefined)) location.replace("Perfil.html");
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) alSalir(); else alVolver(); });

  /* ---------- Barra inferior ---------- */
  function marcarPestana(p) {
    var barra = document.querySelector(".barra-app"); if (!barra) return;
    var i = PESTANAS.indexOf(p);
    barra.style.setProperty("--i", i);
    barra.classList.toggle("en-card", i < 0 || p === "mapa");
    barra.querySelectorAll("[data-pestana]").forEach(function (b) {
      var on = b.dataset.pestana === p;
      b.classList.toggle("is-on", on);
      if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }

  /* ---------- Encabezado: sólido apenas se desplaza el contenido ---------- */
  function alDesplazar() {
    var tope = document.body.dataset.panel === "inicio" ? 150 : 6;
    document.body.classList.toggle("con-scroll", scrollY > tope);
    document.body.classList.toggle("desplazado", scrollY > 2);
  }

  /* ---------- Hojas que se cierran arrastrando hacia abajo ---------- */
  function arrastrable(hoja, scroll, cerrar) {
    if (!hoja) return;
    var y0 = 0, dy = 0, activo = false;
    hoja.addEventListener("touchstart", function (e) {
      var s = scroll && scroll();
      activo = innerWidth <= 860 && !(s && s.scrollTop > 0) && !e.target.closest("input, textarea, select, [data-no-arrastre], .aliado-carrusel");
      y0 = e.touches[0].clientY; dy = 0;
    }, { passive: true });
    hoja.addEventListener("touchmove", function (e) {
      if (!activo) return;
      dy = e.touches[0].clientY - y0;
      if (dy <= 0) { hoja.style.translate = ""; return; }
      hoja.style.transition = "none";
      hoja.style.translate = "0 " + dy + "px";
    }, { passive: true });
    function soltar() {
      if (!activo) return; activo = false;
      hoja.style.transition = "";
      if (dy > 110) { cerrar(); setTimeout(function () { hoja.style.translate = ""; }, 380); }
      else if (dy > 0) {
        hoja.animate([{ translate: "0 " + dy + "px" }, { translate: "0 0" }], { duration: 320, easing: "cubic-bezier(.16,1,.3,1)" });
        hoja.style.translate = "";
      }
    }
    hoja.addEventListener("touchend", soltar); hoja.addEventListener("touchcancel", soltar);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var conSesion = haySesion();
    var delMapa = visita && document.querySelector(".mp-logo");
    if (delMapa) { delMapa.href = "index.html"; delMapa.setAttribute("aria-label", "Volver a la página principal"); }
    // Con sesión, "volver" y el logo llevan al Inicio de la app, no a la portada web.
    if (conSesion) document.querySelectorAll(".checkout-back, .checkout-top .logo, .dir-top .logo, .app-suelta > .logo").forEach(function (a) {
      a.href = "Perfil.html";
      if (a.classList.contains("checkout-back")) a.lastChild.textContent = " Volver";
    });

    document.querySelectorAll("[data-clic]").forEach(function (b) {
      b.addEventListener("click", function () { var o = document.querySelector(b.dataset.clic); if (o) o.click(); });
    });
    // Las filas de aliado/profesional aparecen cuando dashboard.js muestra las del menú.
    document.querySelectorAll("[data-espejo]").forEach(function (fila) {
      var o = document.querySelector(fila.dataset.espejo); if (!o) return;
      var copiar = function () {
        fila.hidden = o.hidden;
        var txt = fila.dataset.espejoTxt && document.querySelector(fila.dataset.espejoTxt);
        var destino = fila.querySelector("[data-txt]");
        if (txt && destino && destino.textContent !== txt.textContent) destino.textContent = txt.textContent;
        var b = o.querySelector("[data-panel]"); if (b) fila.dataset.irPanel = b.dataset.panel;
      };
      copiar(); new MutationObserver(copiar).observe(o, { attributes: true, childList: true, subtree: true, characterData: true });
      fila.addEventListener("click", function () { var b = o.querySelector("[data-panel]"); if (b) b.click(); });
    });
    // El menú de Perfil repite el nombre y el número que dashboard.js pone en la barra lateral
    [["sb-name", "menu-nombre"], ["sb-num", "menu-num"]].forEach(function (par) {
      var o = document.getElementById(par[0]), d = document.getElementById(par[1]); if (!o || !d) return;
      var copia = function () { d.textContent = o.textContent.trim() === "Miembro #" ? "" : o.textContent; };
      copia(); new MutationObserver(copia).observe(o, { childList: true, characterData: true, subtree: true });
    });
    var atras = document.getElementById("topbar-atras");
    if (atras) atras.addEventListener("click", function () {
      // Si se entró directo a la sección no hay a dónde volver: va a la pestaña
      if (history.state && history.state.previo) history.back(); else window.irPanel && irPanel(ultimaPestana);
    });
    if (document.querySelector(".dir-top")) marcarPestana("aliados");
    document.addEventListener("click", function (e) {
      if (navigator.vibrate && e.target.closest(".barra-app a, .barra-app button")) { try { navigator.vibrate(8); } catch (x) {} }
    });
    addEventListener("scroll", alDesplazar, { passive: true }); alDesplazar();

    var hoja = document.getElementById("sheet");
    arrastrable(hoja, function () { return document.getElementById("sheet-scroll"); }, function () { document.getElementById("sheet-close").click(); });
    var caja = document.getElementById("modal-tienda-box");
    arrastrable(caja, function () { return caja; }, function () { var c = document.getElementById("modal-tienda-close"); if (c) c.click(); });
  });

  window.ClubUI = { intro: intro, transicion: transicion, desdeInicio: desdeInicio };
})();
