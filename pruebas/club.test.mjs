/* Pruebas de lo que no se puede dañar: registro, pago, ClubCard, descuento,
   viajes, talleres y archivos privados.
   Abren las páginas reales con una base de datos de mentira: ninguna petición
   sale del computador, así que no crean cuentas ni mandan WhatsApps. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const MIEMBRO = "00000000-0000-0000-0000-000000000001";
const NEGOCIO = "00000000-0000-0000-0000-0000000000b1";
const TALLER = "00000000-0000-0000-0000-0000000000e1";
const PRIVADO = "/storage/v1/object/authenticated/privado/";
const PUBLICO = "https://egwaedadpqfwnbfosiao.supabase.co/storage/v1/object/public/contenido/";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const FOTO = { name: "comprobante.png", mimeType: "image/png", buffer: PNG };
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2" };

let navegador, servidor, U;
before(async () => {
  servidor = http.createServer(async (req, res) => {
    const ruta = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[/\\]+/, "") || "index.html";
    try {
      const cuerpo = await readFile(join(RAIZ, ruta));
      res.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] || "application/octet-stream" }).end(cuerpo);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  U = `http://127.0.0.1:${servidor.address().port}/`;
  navegador = await chromium.launch();
});
after(async () => { await navegador?.close(); servidor?.close(); });

const token = (id) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: id, exp: 4e9 })).toString("base64url")}.x`;
const sesion = (id) => ({ access_token: token(id), refresh_token: "r", expires_in: 9e8, expires_at: 4e9, token_type: "bearer", user: { id, aud: "authenticated", user_metadata: {} } });

/* responder({ nombre, metodo, datos, ruta, url }) devuelve lo que contesta la
   base para esa petición; undefined = lista vacía. */
async function abrir({ entrarComo, movil = true } = {}, responder = () => {}) {
  const contexto = await navegador.newContext({ viewport: movil ? { width: 390, height: 844 } : { width: 1280, height: 900 }, serviceWorkers: "block" });
  const pagina = await contexto.newPage();
  pagina.setDefaultTimeout(8000);
  const pedidos = [], errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  if (entrarComo) {
    await contexto.addInitScript((s) => localStorage.setItem("sb-egwaedadpqfwnbfosiao-auth-token", JSON.stringify(s)), sesion(entrarComo));
  }
  await contexto.route((u) => u.origin !== new URL(U).origin, async (r) => {
    const q = r.request(), url = new URL(q.url());
    if (!url.hostname.endsWith("supabase.co")) return r.abort();
    const cabeceras = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    const json = (d, status = 200, extra = {}) => r.fulfill({ status, headers: { ...cabeceras, ...extra }, contentType: "application/json", body: JSON.stringify(d ?? null) });
    if (q.method() === "OPTIONS") return json({});
    const crudo = q.postData() || "";
    let datos = {}; try { datos = JSON.parse(crudo); } catch { /* archivo */ }
    const p = { nombre: url.pathname.split("/").pop(), metodo: q.method(), datos, ruta: decodeURIComponent(url.pathname), url };
    if (p.metodo !== "GET" && p.metodo !== "HEAD") pedidos.push(p);
    const x = await responder(p);
    if (x?.__estado) return json(x.cuerpo, x.__estado, x.cabeceras);
    if (p.ruta.startsWith("/storage/v1/object/") && x === undefined) return json({ Key: "k", Id: "i", signedURL: "/object/sign/x?token=t" });
    if (p.ruta === "/auth/v1/user") return json({ id: entrarComo || MIEMBRO, aud: "authenticated", user_metadata: {} });
    const una = (q.headers().accept || "").includes("pgrst.object");
    if (Array.isArray(x)) return json(una ? x[0] : x);
    if (x === undefined) return json(una ? null : []);
    return json(x);
  });
  return { pagina, contexto, pedidos, errores, de: (n) => pedidos.filter((p) => p.nombre === n), subidas: () => pedidos.filter((p) => p.ruta.startsWith("/storage/v1/object/") && !p.ruta.includes("/sign/")).map((p) => p.ruta.replace("/storage/v1/object/", "")) };
}
async function esperar(f, que) {
  for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail("No pasó: " + que);
}
const cerrar = async (v) => { assert.deepEqual(v.errores, []); await v.contexto.close(); };

test("registro de miembro: la cuenta solo se crea con el código de WhatsApp", async () => {
  const v = await abrir({}, (p) => {
    if (p.nombre === "auth-otp") {
      if (p.datos.action === "send") return { ok: true };
      return p.datos.code === "123456" ? { hashed_token: "h", existente: false, recuperada: false } : { __estado: 401, cuerpo: { error: "Código incorrecto" } };
    }
    if (p.nombre === "verify") return sesion(MIEMBRO);
  });
  const g = v.pagina;
  await g.goto(U + "Registro.html?modo=registro");
  await g.waitForTimeout(600);
  if (await g.locator("[data-role=miembro]").isVisible()) await g.click("[data-role=miembro]");
  await g.fill("#campo-nombre", "Ana Paz");
  await g.fill("#campo-fecha", "1990-01-01");
  await g.fill("#campo-wa", "311 000 0000");
  await g.check("#check-terminos");
  await g.click("#form-registro button[type=submit]");
  await g.waitForSelector("#reg-otp", { state: "visible" });
  await g.fill("#reg-otp", "999999");
  await g.click("#reg-paso-otp button[type=submit]");
  await esperar(async () => /incorrecto/i.test(await g.textContent("#auth-error")), "avisar del código malo");
  assert.equal(v.de("perfiles").length, 0);
  await g.fill("#reg-otp", "123456");
  await g.click("#reg-paso-otp button[type=submit]");
  await esperar(() => v.de("perfiles").length > 0, "guardar el perfil");
  await cerrar(v);
});

test("registro de profesional: entra con plan Gratis y su documento queda privado", async () => {
  const v = await abrir({}, (p) => { if (p.nombre === "signup") return sesion(MIEMBRO); });
  const g = v.pagina;
  await g.goto(U + "Registro.html?rol=profesional");
  await g.waitForTimeout(600);
  await g.fill("#prof-nombre", "Eva Ruiz");
  await g.selectOption("#prof-area", { index: 1 });
  await g.fill("#prof-wa", "3110000000");
  await g.fill("#prof-email", "eva@ejemplo.co");
  await g.fill("#prof-pass", "clave-larga-1");
  await g.setInputFiles("#prof-docs-input", FOTO);
  await g.check("#prof-terminos");
  await g.click("#form-profesional button[type=submit]");
  await esperar(() => v.de("perfiles").length > 0, "guardar el perfil");
  assert.equal(v.de("perfiles")[0].datos.plan, "gratis");
  const [doc] = v.de("profesionales")[0].datos.documentos;
  assert.ok(doc.includes(`${PRIVADO}profesional/${MIEMBRO}/`), doc);
  assert.ok(v.subidas().every((s) => s.startsWith("privado/")));
  await cerrar(v);
});

test("pago: se elige el tiempo y el comprobante queda privado", async () => {
  const v = await abrir({}, (p) => {
    if (p.nombre === "planes_duraciones") return [1, 3, 6, 12].map((meses, i) => ({ plan_slug: "basica", meses, precio: [14900, 39900, 74900, 149000][i], precio_texto: "$x", orden: i }));
    if (p.nombre === "planes") return [{ slug: "basica", nombre: "Básico", tag: "Plan Básico", precio: 14900, precio_texto: "$14.900", activo: true, beneficios: [] }];
    if (p.nombre === "configuracion") return [{ valor: "llave" }];
  });
  const g = v.pagina;
  await g.goto(`${U}Planes.html?renovar=basica&id=${MIEMBRO}`);
  await g.click('[data-meses="12"]');
  await g.setInputFiles("#pago-comprobante", FOTO);
  await g.click("#pago-confirmar");
  await esperar(() => v.de("solicitudes_membresia").length > 0, "crear la solicitud");
  const s = v.de("solicitudes_membresia")[0].datos;
  assert.equal(s.meses, 12);
  assert.equal(s.monto, 149000);
  assert.ok(s.comprobante_url.includes(`${PRIVADO}membresia/${MIEMBRO}/`), s.comprobante_url);
  await cerrar(v);
});

const perfil = { id: MIEMBRO, nombre: "Ana Paz", rol: "miembro", plan: "premium", whatsapp: "3110000000", fecha_nacimiento: "1990-01-01", fecha_vencimiento: "2099-01-01", onboarding_completado: true, segmentacion_completada: true };
test("ClubCard: al voltearla muestra el código de verificación", async () => {
  const v = await abrir({ entrarComo: MIEMBRO }, (p) => {
    if (p.nombre === "perfiles") return [perfil];
    if (p.nombre === "generar_codigo_verificacion") return "4821";
  });
  const g = v.pagina;
  await g.goto(U + "Perfil.html");
  await g.waitForSelector("#cc-flip-inicio", { state: "visible" });
  await esperar(async () => {
    await g.locator("#cc-flip-inicio").dispatchEvent("click");
    await g.waitForTimeout(300);
    return (await g.locator(".cc-codigo-verif").allTextContents()).some((t) => t.includes("48 21"));
  }, "mostrar el código");
  await cerrar(v);
});

const enVerificar = (extra) => (p) => {
  if (p.nombre === "verificar_codigo_miembro") return p.datos.p_codigo === "1234" ? "ok" : "invalido";
  if (p.nombre === "perfil_verificado" || p.nombre === "perfil_publico_por_id") return [perfil];
  return extra?.(p);
};
async function pasarPuerta(g) {
  await g.goto(`${U}Verificar.html?id=${MIEMBRO}`);
  await g.fill("#codigo-input", "9999");
  await g.click("#btn-verificar-codigo");
  await g.waitForSelector("text=Código incorrecto");
  await g.fill("#codigo-input", "1234");
  await g.click("#btn-verificar-codigo");
  await g.waitForSelector("#in-codigo");
}
test("descuento: sin el código no se ve al miembro; con él se aplica la promoción", async () => {
  const v = await abrir({}, enVerificar((p) => {
    if (p.nombre === "resolver_aliado_por_codigo") return [{ id: NEGOCIO, nombre: "Panadería" }];
    if (p.nombre === "aliados_publico") return [{ id: NEGOCIO, nombre: "Panadería", categoria: "Comida", activo: true, planes_visibles: ["premium"] }];
    if (p.nombre.startsWith("promociones")) return [{ id: "p1", aliado_id: NEGOCIO, titulo: "Todo el pan", tipo: "porcentaje", descuento_pct: 10, activa: true }];
    if (p.nombre === "aplicar_descuento_directorio") return { ok: true };
  }));
  const g = v.pagina;
  await pasarPuerta(g);
  await g.fill("#in-codigo", "7777");
  await g.click("#btn-codigo");
  await g.click('.promo[data-promo="p1"]');
  await g.fill("#aliado-monto", "50000");
  await g.click("#aliado-confirmar");
  await g.waitForSelector("text=¡Descuento aplicado!");
  const d = v.de("aplicar_descuento_directorio")[0].datos;
  assert.deepEqual([d.p_compra, d.p_ahorro, d.p_miembro_id], [50000, 5000, MIEMBRO]);
  await cerrar(v);
});

test("viaje: manda el código del pasajero y pide otro si venció", async () => {
  let vencido = false;
  const v = await abrir({}, enVerificar((p) => {
    if (p.nombre === "profesionales_publico") return [{ id: "c1", nombre: "Leo", es_conductor: true }];
    if (p.nombre === "registrar-viaje-conductor") return vencido ? { __estado: 401, cuerpo: { error: "El código del pasajero venció.", codigo_vencido: true } } : { ok: true, ahorro: 1500 };
  }));
  const g = v.pagina;
  const viaje = async () => {
    await pasarPuerta(g);
    await g.fill("#in-codigo", "3220000000");
    await g.click("#btn-codigo");
    await g.click('.uber-tipo-btn[data-tipo="moto"]');
    await g.fill("#uber-monto", "15000");
    await g.click("#uber-aplicar");
  };
  await viaje();
  await g.waitForSelector("text=¡Descuento aplicado!");
  assert.equal(v.de("registrar-viaje-conductor")[0].datos.codigo, "1234");
  vencido = true;
  await viaje();
  await g.waitForSelector("text=El código del pasajero venció.");
  assert.ok(await g.isVisible("#codigo-input"));
  await cerrar(v);
});

for (const [estado, texto] of [["ok", "Asistencia confirmada"], ["lleno", "ya no tiene cupos"], ["pasado", "ya pasó"]]) {
  test(`taller desde WhatsApp: ${estado}`, async () => {
    const v = await abrir({}, (p) => {
      if (p.nombre === "eventos_educacion") return [{ id: TALLER, titulo: "Ahorro en casa", fecha: "2099-01-10" }];
      if (p.nombre === "perfil_publico_por_id") return [perfil];
      if (p.nombre === "confirmar_taller") return estado;
    });
    await v.pagina.goto(`${U}ConfirmarEvento.html?evento=${TALLER}&miembro=${MIEMBRO}`);
    await v.pagina.click("#btn-confirmar");
    await v.pagina.waitForSelector(`text=${texto}`);
    await cerrar(v);
  });
}

const admin = (extra) => (p) => {
  if (p.nombre === "perfiles") return [{ ...perfil, rol: "admin" }];
  return extra?.(p);
};
test("Admin: pasa los archivos antiguos a privado sin perder ninguno", async () => {
  const filas = {
    solicitudes_membresia: [{ id: "a1", miembro_id: MIEMBRO, comprobante_url: PUBLICO + "viejo-1.jpg" }, { id: "a2", miembro_id: MIEMBRO, comprobante_url: "manual-efectivo" }],
    profesionales: [{ id: "f1", user_id: MIEMBRO, documentos: [PUBLICO + "doc-1.pdf", PUBLICO + "doc-2.pdf"], contrato_url: null, nombre: "Eva" }],
    pedidos_club: [{ id: "g1", miembro_id: MIEMBRO, comprobante_url: PUBLICO + "sin-permiso.jpg" }],
  };
  const orden = [];
  const v = await abrir({ entrarComo: MIEMBRO, movil: false }, admin((p) => {
    if (p.ruta.startsWith("/storage/") && p.metodo === "DELETE") { orden.push("borra " + p.datos.prefixes[0]); return [{ name: p.datos.prefixes[0] }]; }
    if (p.metodo === "HEAD") return { __estado: 200, cuerpo: [], cabeceras: { "content-range": "*/0" } };
    if (p.metodo === "PATCH") {
      if (p.nombre === "pedidos_club") return [];
      orden.push("guarda " + p.nombre);
      const f = filas[p.nombre].find((x) => p.url.searchParams.get("id") === "eq." + x.id);
      Object.assign(f, p.datos);
      return [{ id: f.id }];
    }
    if (p.metodo === "GET" && filas[p.nombre]) {
      if (p.url.searchParams.get("id")?.startsWith("gt.")) return [];
      const campo = [...p.url.searchParams].find(([, x]) => x === "not.is.null")?.[0];
      return filas[p.nombre].filter((f) => !campo || f[campo]);
    }
  }));
  const g = v.pagina;
  await g.goto(U + "Admin.html");
  await g.waitForTimeout(1500);
  await g.locator('.ad-link[data-panel="config"]').first().dispatchEvent("click");
  await g.click("#cfg-privado");
  await g.waitForSelector("text=2 listos y 1 no se pudieron mover");
  assert.ok(filas.solicitudes_membresia[0].comprobante_url.includes(PRIVADO + "membresia/"));
  assert.equal(filas.solicitudes_membresia[1].comprobante_url, "manual-efectivo");
  assert.ok(filas.profesionales[0].documentos.length === 2 && filas.profesionales[0].documentos.every((d) => d.includes(PRIVADO)));
  assert.deepEqual(orden, ["guarda solicitudes_membresia", "borra viejo-1.jpg", "guarda profesionales", "borra doc-1.pdf", "borra doc-2.pdf"]);
  await cerrar(v);
});

test("Admin: el comprobante privado se abre con un permiso temporal", async () => {
  const v = await abrir({ entrarComo: MIEMBRO, movil: false }, admin());
  const g = v.pagina;
  await g.goto(U + "Admin.html");
  await g.waitForTimeout(1200);
  await g.evaluate((h) => { const a = document.createElement("a"); a.href = h; a.id = "prueba"; a.target = "_blank"; a.textContent = "x"; document.body.append(a); }, `https://egwaedadpqfwnbfosiao.supabase.co${PRIVADO}membresia/${MIEMBRO}/1.jpg`);
  const [nueva] = await Promise.all([v.contexto.waitForEvent("page"), g.locator("#prueba").dispatchEvent("click")]);
  await esperar(() => nueva.url().includes("token=t"), "abrir el enlace firmado");
  const firma = v.pedidos.find((p) => p.ruta.includes("/object/sign/privado/"));
  assert.equal(firma.datos.expiresIn, 300);
  await cerrar(v);
});

test("ContaClub sigue guardando en su propia carpeta", async () => {
  const v = await abrir();
  await v.pagina.goto(U + "Terminos.html");
  const r = await v.pagina.evaluate(async () => {
    const { subirPrivado } = await import("./privado.js");
    const usados = [];
    const falso = { supabaseUrl: "https://otro.supabase.co", storage: { from: (b) => (usados.push(b), { upload: async () => ({}), getPublicUrl: (p) => ({ data: { publicUrl: "pub/" + p } }) }) } };
    return { url: await subirPrivado(falso, "factura/n1", new File(["x"], "f.pdf")), usados };
  });
  assert.ok(/^pub\/factura-n1-.*\.pdf$/.test(r.url), r.url);
  assert.ok(r.usados.every((b) => b === "contenido"));
  await cerrar(v);
});

test("todas las páginas abren sin errores y sin librerías de afuera", async () => {
  for (const h of ["index", "Planes", "Directorio", "Registro", "Login", "Carta", "Cliente", "Invitacion", "Bienvenida", "MisCortesias", "Privacidad", "Terminos"]) {
    const v = await abrir();
    const externas = [];
    v.pagina.on("request", (q) => { if (/jsdelivr|unpkg|cdnjs|esm\.sh/.test(q.url())) externas.push(q.url()); });
    await v.pagina.goto(U + h + ".html");
    await v.pagina.waitForTimeout(700);
    assert.deepEqual(externas, [], h);
    assert.deepEqual(v.errores, [], h);
    await v.contexto.close();
  }
});

test("Admin: Suscripciones muestra quién vence y prepara el mensaje", async () => {
  const dia = (n) => new Date(Date.now() - 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  const v = await abrir({ entrarComo: MIEMBRO, movil: false }, (p) => {
    if (p.nombre !== "perfiles") return;
    if (p.metodo === "HEAD") return { __estado: 200, cuerpo: [], cabeceras: { "content-range": "*/12" } };
    if (p.url.search.includes("fecha_vencimiento=gte")) return [
      { id: "v1", nombre: "Beto Díaz", whatsapp: "3110000001", plan: "sin_plan", fecha_vencimiento: dia(-3) },
      { id: "p1", nombre: "Ana <b>Paz", whatsapp: "3110000000", plan: "basica", fecha_vencimiento: dia(2), numero_miembro: 7 },
      { id: "p2", nombre: "Leo Ruiz", whatsapp: null, plan: "premium", fecha_vencimiento: dia(20) },
    ];
    return [{ ...perfil, rol: "admin" }];
  });
  const g = v.pagina;
  await g.goto(U + "Admin.html");
  await g.waitForTimeout(1200);
  await g.locator('.ad-link[data-panel="suscripciones"]').first().dispatchEvent("click");
  await g.waitForSelector("#p-suscripciones table");
  assert.deepEqual(await g.locator("#p-suscripciones .ad-metric__num").allTextContents(), ["12", "1", "1"]);
  const enlaces = await g.locator("#p-suscripciones a.ad-btn--wa").evaluateAll((l) => l.map((a) => decodeURIComponent(a.href)));
  assert.equal(enlaces.length, 2);
  assert.ok(enlaces[0].startsWith("https://wa.me/573110000000") && enlaces[0].includes("renovar=basica&id=p1"), enlaces[0]);
  assert.ok(enlaces[1].includes("venció") && enlaces[1].includes("Planes.html?id=v1"), enlaces[1]);
  if (process.env.CAPTURA) {
    await g.screenshot({ path: process.env.CAPTURA + "1.png" });
    await g.setViewportSize({ width: 390, height: 844 });
    await g.waitForTimeout(400);
    await g.screenshot({ path: process.env.CAPTURA + "2.png" });
  }
  await cerrar(v);
});

test("las páginas públicas tienen descripción para Google y WhatsApp", async () => {
  for (const h of ["index", "Planes", "Directorio", "Registro", "Login", "Terminos", "Privacidad", "Carta", "Cliente", "Invitacion", "ConfirmarEvento"]) {
    const s = await readFile(join(RAIZ, h + ".html"), "utf8");
    for (const m of ['name="description"', 'property="og:title"', 'property="og:description"', 'property="og:image"']) assert.equal(s.split(m).length, 2, `${h}: ${m}`);
  }
});

test("barra de abajo: el centro abre el mapa y la ClubCard sigue a la mano", async () => {
  const v = await abrir({ entrarComo: MIEMBRO }, (p) => (p.nombre === "perfiles" ? [{ ...perfil, respuestas_segmentacion: { ocupacion: "x" } }] : undefined));
  const g = v.pagina;
  await g.setViewportSize({ width: 390, height: 844 });
  await g.goto(U + "Perfil.html");
  await g.waitForSelector("#cc-flip-inicio", { state: "visible" });
  await g.waitForSelector(".intro-app", { state: "detached" });
  await g.locator('.barra-app [data-ir="perfil"]').click();
  if (process.env.CAPTURA) { await g.waitForTimeout(1200); await g.screenshot({ path: process.env.CAPTURA + "perfil.png" }); }
  await g.locator('.menu-app .fila[data-ir="clubcard"]').click();
  await g.waitForSelector('.panel-view[data-panel="clubcard"].is-active');
  if (process.env.CAPTURA) { await g.waitForTimeout(1200); await g.screenshot({ path: process.env.CAPTURA + "card.png" }); }
  await g.locator(".barra-app__card").click();
  await g.waitForURL(/Mapa\.html/);
  assert.equal(await g.locator(".barra-app .is-on").textContent(), "Mapa");
  if (process.env.CAPTURA) { await g.waitForTimeout(5000); await g.screenshot({ path: process.env.CAPTURA + "mapa.png" }); }
  await cerrar(v);
});

const PLAZA = [71.629, 17.438];
test("mapa: solo ubica a los aliados con local y abre su ficha", async () => {
  const v = await abrir({}, (p) => {
    if (p.nombre === "aliados_publico") return [
      { id: "a1", nombre: "Con <b>local", categoria: "Salud", whatsapp: "3110000000" },
      { id: "a2", nombre: "Desde casa", categoria: "Moda" },
      { id: "a3", nombre: "En la vereda", categoria: "Moda" },
    ];
    if (p.nombre === "aliados_mapa") return [{ aliado_id: "a1", lat: 4.3414, lng: -74.3621 }, { aliado_id: "a3", lat: 4.26, lng: -74.5 }];
    if (p.nombre === "promociones") return [{ id: "x", aliado_id: "a1", tipo: "porcentaje", descuento_pct: 20, titulo: "Gafas", activa: true }];
  });
  const g = v.pagina;
  await g.goto(U + "Mapa.html");
  await g.waitForSelector(".mp-item");
  assert.equal(await g.locator("#mp-cuenta").textContent(), "1 en el mapa y 2 por fuera");
  await g.waitForSelector(".pin");
  assert.equal(await g.locator(".pin").count(), 1);
  // La cuenta de la foto: esquina de la Plaza Mayor, medida en la imagen
  const d = await g.evaluate(async () => { const m = await import("./mapa-cine.js?v=5"); return m.enFoto(-74.36196, 4.34376); });
  assert.ok(d && Math.abs(d[0] - PLAZA[0]) < .3 && Math.abs(d[1] - PLAZA[1]) < .3, String(d));
  await g.locator('[data-a="a3"]').dispatchEvent("click");
  assert.ok((await g.locator("#mp-ficha .mp-acc").innerHTML()).includes("destination=4.26,-74.5"));
  await g.locator("#mp-cerrar").click();
  await g.locator('[data-a="a1"]').click();
  assert.equal(await g.locator("#mp-ficha h2").textContent(), "Con <b>local");
  assert.ok((await g.locator("#mp-ficha .mp-acc").innerHTML()).includes("destination=4.3414,-74.3621"));
  await g.locator("#mp-cerrar").click();
  await g.locator('[data-a="a2"]').dispatchEvent("click");
  assert.ok(!(await g.locator("#mp-ficha").innerHTML()).includes("google.com/maps"));
  await cerrar(v);
});

test("Admin: ubicar aliados guarda el punto, pasa al siguiente y marca los que no tienen local", async () => {
  const v = await abrir({ entrarComo: MIEMBRO }, (p) => {
    if (p.nombre === "perfiles") return [{ ...perfil, rol: "admin" }];
    if (p.nombre === "aliados") return [
      { id: "a1", nombre: "Alfa <i>", activo: true, direccion: "Cra 7" }, { id: "a2", nombre: "Beta", activo: true },
      { id: "a3", nombre: "Apagado", activo: false }, { id: "a4", nombre: "Otro negocio", activo: true, contaclub_standalone: true },
    ];
  });
  const g = v.pagina;
  await g.goto(U + "Admin.html");
  await g.waitForTimeout(1200);
  await g.locator('.ad-link[data-panel="aliados"]').first().dispatchEvent("click");
  await g.locator('#p-aliados .ad-toolbar [data-ubicar]').click();
  await g.waitForFunction(() => window.__ubMapa);
  assert.equal(await g.locator("#ub-lista button").count(), 2);
  assert.ok((await g.locator("#ub-cuenta").textContent()).includes("Faltan 2 de 2"));
  await g.locator("#ub-ok").click();
  assert.match(await g.locator("#ub-msg").textContent(), /Acércate/);
  // Direcciones: el cruce y los metros; y lo que no se entiende se dice
  await g.locator("#ub-txt").fill("mi casa");
  await g.locator("#ub-ir").click();
  await g.waitForFunction(() => /No encontré ese lugar/.test(document.querySelector("#ub-msg").textContent));
  // Por nombre: el centro comercial queda debajo de la punta
  await g.locator("#ub-txt").fill("La Querencia");
  await g.locator("#ub-ir").click();
  await g.waitForFunction(() => /C\.C\. La Querencia/.test(document.querySelector("#ub-msg").textContent));
  if (process.env.CAPTURA) { await g.waitForTimeout(2500); await g.screenshot({ path: process.env.CAPTURA + "quer.png" }); }
  await g.locator("#ub-txt").fill("Cra. 7 #6-24");
  await g.locator("#ub-ir").click();
  await g.waitForFunction(() => /Carrera 7 con Calle 6/.test(document.querySelector("#ub-msg").textContent));
  if (process.env.CAPTURA) { await g.waitForTimeout(2500); await g.screenshot({ path: process.env.CAPTURA + "ub0.png" }); }
  await g.locator("#ub-txt").fill("https://www.google.com/maps/place/X/@4.30,-74.30,17z/data=!3d4.341493!4d-74.362178");
  await g.locator("#ub-ir").click();
  if (process.env.CAPTURA) { await g.waitForTimeout(2500); await g.screenshot({ path: process.env.CAPTURA + "ub.png" }); await g.setViewportSize({ width: 1280, height: 800 }); await g.waitForTimeout(1500); await g.screenshot({ path: process.env.CAPTURA + "ub2.png" }); }
  await g.locator("#ub-ok").click();
  const guardados = () => v.pedidos.filter((p) => p.nombre === "aliados_ubicacion");
  await esperar(() => guardados().length === 1, "guardar el punto");
  const u1 = guardados()[0];
  assert.deepEqual([u1.datos.aliado_id, u1.datos.lat, u1.datos.lng, u1.datos.sin_local], ["a1", 4.341493, -74.362178, false]);
  await g.waitForFunction(() => /Falta 1/.test(document.querySelector("#ub-cuenta").textContent));
  await g.locator("#ub-sin").click();
  await esperar(() => guardados().length === 2, "marcar sin local");
  const u2 = guardados()[1];
  assert.deepEqual([u2.datos.aliado_id, u2.datos.lat, u2.datos.sin_local], ["a2", null, true]);
  await cerrar(v);
});

// Dos negocios en el mismo edificio, uno con otra sede y uno muy al occidente
const VECINOS = (p) => {
  if (p.nombre === "aliados_publico") return [{ id: "a1", nombre: "Uno", categoria: "Salud" }, { id: "a2", nombre: "Dos", categoria: "Moda" }, { id: "a3", nombre: "Lejos", categoria: "Moda" }];
  if (p.nombre === "aliados_mapa") return [
    { aliado_id: "a1", lat: 4.3250, lng: -74.3628, sede_id: "s1", sede_nombre: "Manila <b>" }, { aliado_id: "a1", lat: 4.3305, lng: -74.3636, sede_id: null, sede_nombre: null },
    { aliado_id: "a2", lat: 4.3250, lng: -74.3628 }, { aliado_id: "a3", lat: 4.3296, lng: -74.3874 }];
};
const tapados = (g) => g.evaluate(() => { const r = [...document.querySelectorAll(".pin")].map((e) => e.getBoundingClientRect()); return r.filter((a, i) => r.some((b, j) => j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1)).length; });
test("mapa: se ven todos los logos sin taparse y cada sede tiene el suyo", async () => {
  const v = await abrir({}, VECINOS), g = v.pagina;
  await g.goto(U + "Mapa.html");
  await esperar(async () => await g.locator(".pin").count() === 4, "cuatro logos");
  await g.waitForTimeout(6500);
  assert.equal(await g.locator(".pin").count(), 4);
  await esperar(async () => await tapados(g) === 0, "que ningún logo tape a otro");
  assert.equal(await g.locator("#mp-cuenta").textContent(), "3 aliados");
  if (process.env.CAPTURA) await g.screenshot({ path: process.env.CAPTURA + "sedes.png" });
  await g.locator('[data-a="a1"]').click();
  assert.deepEqual(await g.locator("[data-sede]").allTextContents(), ["Principal", "Manila <b>"]);
  await g.locator('[data-sede="s1"]').click();
  assert.equal(await g.locator('[data-sede="s1"]').getAttribute("aria-pressed"), "true");
  assert.ok((await g.locator(".mp-sedes a").nth(1).getAttribute("href")).endsWith("destination=4.325,-74.3628"));
  if (process.env.CAPTURA) { await g.waitForTimeout(3000); await g.screenshot({ path: process.env.CAPTURA + "sedes2.png" }); }
  await cerrar(v);
});
test("mapa de la portada: los mismos logos, y cada uno abre su ficha", async () => {
  const v = await abrir({}, VECINOS), g = v.pagina;
  await g.goto(U + "index.html");
  await g.locator("#mapa").scrollIntoViewIfNeeded();
  await esperar(async () => await g.locator("#mapa .pin").count() === 4, "los logos en la portada");
  assert.equal(await tapados(g), 0);
  assert.equal(await g.locator("#mapa .pin", { hasText: "Lejos" }).getAttribute("href"), "Mapa.html?desde=inicio&aliado=a3");
  await g.goto(U + "Mapa.html?aliado=a3");
  await esperar(async () => await g.locator("#mp-ficha h2").textContent().catch(() => "") === "Lejos", "abrir la ficha del aliado");
  await cerrar(v);
});
test("Admin: ubicar otra sede la guarda aparte y no cambia el local principal", async () => {
  let sedes = [];
  const v = await abrir({ entrarComo: MIEMBRO }, (p) => {
    if (p.nombre === "perfiles") return [{ ...perfil, rol: "admin" }];
    if (p.nombre === "aliados") return [{ id: "a1", nombre: "Alfa", activo: true }];
    if (p.nombre === "aliados_ubicacion") return [{ aliado_id: "a1", lat: 4.3305, lng: -74.3636, sin_local: false }];
    if (p.nombre === "aliados_sedes") {
      if (p.metodo === "POST") return { id: "s1", ...p.datos };
      if (p.metodo === "GET") return sedes;
    }
  });
  const g = v.pagina;
  await g.goto(U + "Admin.html");
  await g.waitForTimeout(1200);
  await g.locator('.ad-link[data-panel="aliados"]').first().dispatchEvent("click");
  await g.locator("#p-aliados .ad-toolbar [data-ubicar]").click();
  await g.waitForFunction(() => window.__ubMapa);
  await g.locator('[data-s="+"]').click();
  await g.locator("#ub-txt").fill("La Querencia");
  await g.locator("#ub-ir").click();
  await g.waitForFunction(() => /La Querencia/.test(document.querySelector("#ub-msg").textContent));
  await g.locator("#ub-ok").click();
  assert.match(await g.locator("#ub-msg").textContent(), /nombre/); // sin nombre no guarda
  await g.locator("#ub-sede").fill("La Querencia");
  if (process.env.CAPTURA) { await g.waitForTimeout(2500); await g.screenshot({ path: process.env.CAPTURA + "sede.png" }); }
  await g.locator("#ub-ok").click();
  await esperar(() => v.de("aliados_sedes").length === 1, "guardar la sede");
  const s = v.de("aliados_sedes")[0].datos;
  assert.deepEqual([s.aliado_id, s.nombre], ["a1", "La Querencia"]);
  assert.ok(Math.hypot(s.lat - 4.32925, s.lng + 74.3874) < .0004);
  await g.waitForFunction(() => /2 sedes/.test(document.querySelector("#ub-lista").textContent));
  await g.locator("#ub-sin").click(); // pide confirmar antes de quitar
  assert.equal(v.de("aliados_sedes").length, 1);
  await g.locator("#ub-sin").click();
  await esperar(() => v.de("aliados_sedes").some((p) => p.metodo === "DELETE"), "quitar la sede");
  assert.equal(v.de("aliados_ubicacion").length, 0);
  await cerrar(v);
});

test("mapa: quien llega de la portada o no tiene sesión no ve la barra de miembro", async () => {
  for (const [entrarComo, ruta, barra] of [[undefined, "Mapa.html", false], [undefined, "Directorio.html", false], [MIEMBRO, "Mapa.html?desde=inicio", false], [MIEMBRO, "Mapa.html", false], [MIEMBRO, "Mapa.html?app=1", true]]) {
    const v = await abrir({ entrarComo }, VECINOS), g = v.pagina;
    await g.goto(U + ruta);
    if (ruta[0] === "M") await g.waitForSelector(".mp-item");
    assert.equal(await g.locator(".barra-app").isVisible(), barra, ruta + " " + !!entrarComo);
    if (ruta[0] === "M") assert.equal(await g.locator(".mp-logo").getAttribute("href"), barra ? "Directorio.html" : "index.html");
    else assert.ok(await g.locator(".dir-top .logo").isVisible()); // para volver a la portada
    if (process.env.CAPTURA) { await g.waitForTimeout(3500); await g.screenshot({ path: process.env.CAPTURA + (ruta[0] === "M" ? "vis" : "dir") + +!!entrarComo + +barra + ".png" }); }
    await cerrar(v);
  }
});
