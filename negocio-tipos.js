/* ============================================================
   Qué cambia según el tipo de negocio: cómo se llaman las cosas, qué estilo
   de carta se sugiere y cómo se organizan sus cuentas. Lo usan dashboard.js
   (los dos sitios) y el asistente de ContaClub (empezar.js).

   Las cuentas: cada negocio tiene un "costo directo" (lo que gasta por
   vender) distinto. Un restaurante compra insumos, una tienda compra
   mercancía y una barbería paga comisiones. En gastos, las categorías con
   directo: true se restan primero, para ver la ganancia bruta.
   ============================================================ */
const d = (nombre) => ({ nombre, directo: true });
const g = (nombre) => ({ nombre, directo: false });
const FIJOS = [g("Arriendo"), g("Servicios públicos"), g("Publicidad"), g("Mantenimiento"), g("Impuestos"), g("Otros")];

const FAMILIAS = {
  comida: { carta: "Carta", cosa: "producto", cosas: "productos", venta: "pedido", ventas: "pedidos", directo: "Insumos", costeo: "Recetas y costos" },
  comercio: { carta: "Catálogo", cosa: "producto", cosas: "productos", venta: "venta", ventas: "ventas", directo: "Mercancía", costeo: "Costo por producto" },
  servicio: { carta: "Servicios", cosa: "servicio", cosas: "servicios", venta: "servicio", ventas: "servicios", directo: "Comisiones y productos usados", costeo: "Costo por servicio" },
};

export const TIPOS_NEGOCIO = {
  restaurante: { familia: "comida", nombre: "Restaurante", estilo: "lista", color: "#164a2c", mesas: true,
    categorias: ["Entradas", "Platos fuertes", "Postres", "Bebidas"],
    gastos: [d("Mercado e insumos"), d("Bebidas"), d("Empaques"), g("Nómina"), g("Gas"), ...FIJOS], ingresos: ["Ventas en mesa", "Domicilios", "Eventos", "Otros"] },
  bar: { familia: "comida", nombre: "Bar", estilo: "carrusel", color: "#7a3e12", mesas: true,
    categorias: ["Cocteles", "Cervezas", "Licores", "Para picar"],
    gastos: [d("Licores y cervezas"), d("Hielo e insumos"), g("Nómina"), g("Música y eventos"), g("Seguridad"), ...FIJOS], ingresos: ["Ventas en barra", "Ventas en mesa", "Eventos y cover", "Otros"] },
  cafeteria: { familia: "comida", nombre: "Cafetería o panadería", estilo: "carrusel", color: "#92400e", mesas: true,
    categorias: ["Panes", "Pasteles", "Bebidas calientes", "Bebidas frías"],
    gastos: [d("Café e insumos"), d("Harinas y horneado"), d("Empaques"), g("Nómina"), g("Gas"), ...FIJOS], ingresos: ["Ventas en mostrador", "Encargos", "Domicilios", "Otros"] },
  heladeria: { familia: "comida", nombre: "Heladería o postres", estilo: "carrusel", color: "#9d174d", mesas: true,
    categorias: ["Sabores", "Toppings", "Combos"],
    gastos: [d("Helado e insumos"), d("Frutas y toppings"), d("Vasos y empaques"), g("Nómina"), ...FIJOS], ingresos: ["Ventas en mostrador", "Domicilios", "Eventos", "Otros"] },
  ropa: { familia: "comercio", nombre: "Ropa y accesorios", estilo: "vitrina", color: "#1d3557", mesas: false,
    categorias: ["Nuevo", "Mujer", "Hombre", "Accesorios"],
    gastos: [d("Compra de mercancía"), d("Bolsas y empaques"), g("Envíos"), g("Nómina"), g("Cambios y devoluciones"), ...FIJOS], ingresos: ["Ventas en tienda", "Ventas por redes", "Otros"] },
  tienda: { familia: "comercio", nombre: "Tienda o minimercado", estilo: "vitrina", color: "#14532d", mesas: false,
    categorias: ["Ofertas", "Despensa", "Aseo", "Bebidas"],
    gastos: [d("Compra de mercancía"), d("Bolsas y empaques"), g("Productos vencidos o dañados"), g("Nómina"), ...FIJOS], ingresos: ["Ventas en mostrador", "Domicilios", "Otros"] },
  barberia: { familia: "servicio", nombre: "Barbería", estilo: "lista", color: "#1e3a5f", mesas: false,
    categorias: ["Cortes", "Barba", "Combos", "Productos"],
    gastos: [d("Comisiones del equipo"), d("Productos e insumos"), g("Nómina"), g("Máquinas y herramientas"), ...FIJOS], ingresos: ["Servicios", "Venta de productos", "Alquiler de silla", "Otros"] },
  estetica: { familia: "servicio", nombre: "Belleza y estética", estilo: "lista", color: "#86198f", mesas: false,
    categorias: ["Uñas", "Cabello", "Faciales", "Productos"],
    gastos: [d("Comisiones del equipo"), d("Productos e insumos"), g("Nómina"), g("Equipos"), ...FIJOS], ingresos: ["Servicios", "Venta de productos", "Alquiler de puesto", "Otros"] },
  otro: { familia: "comercio", nombre: "Otro negocio", estilo: "vitrina", color: "#095544", mesas: true, categorias: [],
    gastos: [d("Compras para vender"), g("Nómina"), g("Transporte"), ...FIJOS], ingresos: ["Ventas", "Servicios", "Otros"] },
};
Object.values(TIPOS_NEGOCIO).forEach(t => { t.voz = FAMILIAS[t.familia]; });

// Sin tipo elegido: la organización que ya tenían todas las cuentas.
const GENERAL = {
  familia: null, nombre: "Negocio", mesas: true, categorias: [], voz: { ...FAMILIAS.comida, directo: "Inventario" },
  gastos: [d("Inventario"), ...["Nómina", "Arriendo", "Servicios públicos", "Transporte", "Publicidad", "Mantenimiento", "Otros"].map(g)],
  ingresos: ["Ventas", "Servicios", "Otros"],
};
export const tipoNegocio = (clave) => TIPOS_NEGOCIO[clave] || GENERAL;

const normal = (s) => String(s || "").trim().toLowerCase();
const DIRECTAS = new Set(["inventario", "insumos", "mercancía", "mercancia", "materia prima",
  ...Object.values(TIPOS_NEGOCIO).flatMap(t => t.gastos.filter(x => x.directo).map(x => normal(x.nombre)))]);
/** ¿Esta categoría de gasto es lo que cuesta vender (y no un gasto fijo)? */
export const esCostoDirecto = (nombreCategoria) => DIRECTAS.has(normal(nombreCategoria));
