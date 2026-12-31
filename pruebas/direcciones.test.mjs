import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { leerDireccion, buscarDireccion, usarCalles, usarSitios, buscarSitio } from "../direcciones.js";
usarCalles(JSON.parse(readFileSync(new URL("../mapa/calles.json", import.meta.url))));
const partes = (t) => { const d = leerDireccion(t); return d && [d.via.t + (d.via.id || d.via.nombre), d.cruce?.id, d.metros]; };

test("direcciones: entiende las formas comunes de escribirlas", () => {
  assert.deepEqual(partes("Cl. 22 #4820, Fusagasugá"), ["c22", "48", 20]);
  assert.deepEqual(partes("Calle 22 # 48 - 20"), ["c22", "48", 20]);
  assert.deepEqual(partes("cra 7 no. 6-24"), ["k7", "6", 24]);
  assert.deepEqual(partes("Carrera 6 # 16 Bis - 17"), ["k6", "16bis", 17]);
  assert.deepEqual(partes("Avenida Las Palmas # 8-20 local 3"), ["alas palmas", "8", 20]);
  assert.deepEqual(partes("Kr 5B No 21 33"), ["k5b", "21", 33]);
  assert.equal(partes("mi casa"), null);
  assert.equal(partes("carnicería El Buen Corte"), null);
});
test("direcciones: cae cerca de sitios conocidos", () => {
  const metros = (t, la, lo) => { const d = buscarDireccion(t); return Math.hypot(d.lat - la, d.lng - lo) * 111000; };
  assert.ok(metros("Carrera 7 # 6-24", 4.34376, -74.36196) < 90); // Plaza Mayor
  assert.ok(metros("Calle 22 # 48-20", 4.3301, -74.3918) < 250); // sin cruce en el mapa: deja en la Carrera 48
  assert.equal(buscarDireccion("Calle 22 # 48-20").exacto, false);
});
usarSitios(JSON.parse(readFileSync(new URL("../mapa/sitios.json", import.meta.url))));
test("direcciones: encuentra lugares por su nombre", () => {
  const d = (t) => buscarSitio(t)?.dicho;
  for (const t of ["La Querencia", "la querencia", "Centro Comercial La Querencia", "C.C. La Querencia local 14", "cc querencia"]) assert.equal(d(t), "C.C. La Querencia", t);
  const q = buscarSitio("La Querencia");
  assert.ok(Math.hypot(q.lat - 4.32925, q.lng + 74.3874) * 111000 < 30);
  assert.equal(d("exito"), "Éxito");
  assert.equal(d("Calle 22 # 12-24"), undefined); // las direcciones siguen siendo direcciones
  assert.equal(d("Cra 6 # 6-30 barrio Manila"), undefined);
  assert.equal(d("no existe este sitio"), undefined);
});
