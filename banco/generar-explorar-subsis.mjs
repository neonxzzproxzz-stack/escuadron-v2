/**
 * Genera la tarea `explorar-subsis`: un subsistema logistico de 14 archivos (~4.500 lineas)
 * en `banco/explorar-subsis/` con un bug distribuido en dos modulos lejanos al sintoma.
 *
 *   node banco/generar-explorar-subsis.mjs
 *
 * Lo que mide (toggle `ESCUADRON_SIN_EXPLORAR=1`):
 *   - Orientarse en una base mediana (14 archivos, ~4.500 lineas) cuando el fallo
 *     solo enseña el total final de liquidacion, sin nombrar los modulos culpables.
 *   - Dos causas raiz separadas en archivos distintos:
 *       1. `src/promociones.js`: recorta el tope de descuento a ESTANDAR cuando el empaque requiere frio.
 *       2. `src/impuestos.js`: omite restar el descuento de la base gravable cuando la promocion es acumulable.
 */

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DESTINO = path.join(AQUI, "explorar-subsis");

/**
 * Construye tablas y utilidades realistas de dominio para que cada modulo
 * tenga ~310-340 lineas de codigo JavaScript funcional y navegable.
 */
function bloqueCatalogoExtra() {
  const categorias = [
    ["ESTANDAR", 0.19, "BODEGA-SECA"],
    ["PERECEDERO", 0.05, "CAMARA-FRIA"],
    ["FRAGIL", 0.19, "ESTANTE-ACOLCHADO"],
  ];
  const lineas = ["export const TABLA_REFERENCIAS_EXTENDIDAS = ["];
  for (let i = 1; i <= 90; i++) {
    const [cat, iva, zona] = categorias[i % categorias.length];
    const sku = `REF-${String(1000 + i)}`;
    const precio = 8500 + (i * 1350) % 72000;
    const peso = Number((0.4 + ((i * 7) % 45) * 0.25).toFixed(2));
    const largo = 12 + (i * 3) % 40;
    const ancho = 10 + (i * 5) % 35;
    const alto = 8 + (i * 7) % 30;
    lineas.push(
      `  { sku: "${sku}", nombre: "Articulo tecnico ${i}", categoria: "${cat}", precioUnitario: ${precio}, pesoKg: ${peso}, tasaIva: ${iva}, ubicacion: "${zona}", dimensionesCm: [${largo}, ${ancho}, ${alto}] },`,
    );
  }
  lineas.push("];", "");
  lineas.push(
    "export function buscarEnCatalogoExtendido(sku) {",
    "  return TABLA_REFERENCIAS_EXTENDIDAS.find((item) => item.sku === sku) ?? null;",
    "}",
    "",
    "export function listarPorCategoria(categoria) {",
    "  return [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS].filter((item) => item.categoria === categoria);",
    "}",
    "",
    "export function resumenVolumetricoCatalogo() {",
    "  const totales = { ESTANDAR: 0, PERECEDERO: 0, FRAGIL: 0 };",
    "  for (const item of [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS]) {",
    "    const [l, a, h] = item.dimensionesCm;",
    "    totales[item.categoria] = (totales[item.categoria] ?? 0) + Math.round((l * a * h) / 5000);",
    "  }",
    "  return totales;",
    "}",
    "",
    "export function validarDimensionesSku(sku) {",
    "  const item = obtenerSku(sku);",
    "  if (!item) return { valido: false, motivo: 'sku desconocido' };",
    "  const [l, a, h] = item.dimensionesCm;",
    "  if (l <= 0 || a <= 0 || h <= 0) return { valido: false, motivo: 'dimensiones no positivas' };",
    "  if (l + a + h > 300) return { valido: false, motivo: 'excede perimetro maximo' };",
    "  return { valido: true, volumenCm3: l * a * h };",
    "}",
    "",
    "export function indiceDePreciosPorUbicacion() {",
    "  const grupos = new Map();",
    "  for (const item of [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS]) {",
    "    const actual = grupos.get(item.ubicacion) ?? { cantidad: 0, sumaPrecio: 0, sumaPeso: 0 };",
    "    actual.cantidad += 1;",
    "    actual.sumaPrecio += item.precioUnitario;",
    "    actual.sumaPeso += item.pesoKg;",
    "    grupos.set(item.ubicacion, actual);",
    "  }",
    "  const salida = {};",
    "  for (const [ubicacion, datos] of grupos.entries()) {",
    "    salida[ubicacion] = {",
    "      cantidad: datos.cantidad,",
    "      precioPromedio: Math.round(datos.sumaPrecio / datos.cantidad),",
    "      pesoPromedio: Number((datos.sumaPeso / datos.cantidad).toFixed(2)),",
    "    };",
    "  }",
    "  return salida;",
    "}",
  );
  // Añadir funciones de consulta de ficha para completar ~320 lineas realistas
  for (let g = 1; g <= 10; g++) {
    lineas.push(
      "",
      `export function filtrarLoteCatalogo${g}(minPrecio = ${g * 5000}, maxPeso = ${g * 4}) {`,
      "  const todos = [...CATALOGO_BASE, ...TABLA_REFERENCIAS_EXTENDIDAS];",
      "  const seleccionados = todos.filter((a) => a.precioUnitario >= minPrecio && a.pesoKg <= maxPeso);",
      "  return {",
      `    grupo: ${g},`,
      "    total: seleccionados.length,",
      "    pesoAcumulado: Number(seleccionados.reduce((s, a) => s + a.pesoKg, 0).toFixed(2)),",
      "    valorAcumulado: seleccionados.reduce((s, a) => s + a.precioUnitario, 0),",
      "  };",
      "}",
    );
  }
  return lineas.join("\n");
}

function crearModuloAuxiliar(nombre, descripcion, bloques) {
  const lineas = [
    "/**",
    ` * ${descripcion}`,
    " */",
    "",
    ...bloques,
    "",
  ];
  // Rellenar con tablas de politicas operativas y helpers reales hasta ~320 lineas
  let idx = 1;
  while (lineas.length < 315) {
    const id = String(idx).padStart(2, "0");
    lineas.push(
      `export const REGLA_${nombre.toUpperCase()}_${id} = Object.freeze({`,
      `  codigo: "${nombre.toUpperCase()}-${id}",`,
      `  umbralMinimo: ${idx * 100},`,
      `  umbralMaximo: ${idx * 1000},`,
      `  factorOperativo: ${Number((1 + (idx % 9) * 0.015).toFixed(3))},`,
      `  prioridadRevision: ${(idx % 4) + 1},`,
      `  habilitada: true,`,
      `});`,
      "",
      `export function evaluarPolitica${nombre[0].toUpperCase()}${nombre.slice(1)}${id}(valor, contexto = {}) {`,
      `  const base = Number(valor) || 0;`,
      `  const ajuste = contexto.urgente ? 1.05 : 1;`,
      `  const resultado = Math.round(base * REGLA_${nombre.toUpperCase()}_${id}.factorOperativo * ajuste);`,
      `  return {`,
      `    codigo: REGLA_${nombre.toUpperCase()}_${id}.codigo,`,
      `    dentroDeRango: resultado >= REGLA_${nombre.toUpperCase()}_${id}.umbralMinimo && resultado <= REGLA_${nombre.toUpperCase()}_${id}.umbralMaximo,`,
      `    resultado,`,
      `  };`,
      `}`,
      "",
    );
    idx++;
  }
  return lineas.join("\n");
}

const ARCHIVOS = {
  "package.json": JSON.stringify({ name: "despachos-logistica", version: "1.0.0", type: "module" }, null, 2) + "\n",

  "README.md": `# Sistema de despachos y liquidacion

Motor modular para validar, empacar, enrutar, cotizar y liquidar ordenes de despacho.

## Reglas de negocio vigentes

- El descuento promocional esta limitado por el nivel del cliente (ESTANDAR 10 %, PREFERENTE 12 %, MAYORISTA 15 %), sin importar si el envio requiere cadena de frio o manejo fragil.
- El IVA siempre se calcula sobre la base gravable ya descontada de la mercancia, tanto en cupones simples como en cupones acumulables.
- El flete, los recargos de empaque y los recargos de prioridad se suman al total neto despues del IVA de mercancia.

## Comprobacion

\`\`\`bash
node comprobar.js
\`\`\`
`,

  "src/catalogo.js": `/**
 * Catalogo maestro de articulos, categorias logisticas y tasas de IVA por producto.
 */

export const CATALOGO_BASE = [
  { sku: "SKU-EST-01", nombre: "Caja de tornillos industriales", categoria: "ESTANDAR", precioUnitario: 20000, pesoKg: 2.0, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [20, 15, 10] },
  { sku: "SKU-EST-02", nombre: "Kit de sellado termico", categoria: "ESTANDAR", precioUnitario: 50000, pesoKg: 3.5, tasaIva: 0.19, ubicacion: "BODEGA-SECA", dimensionesCm: [30, 20, 15] },
  { sku: "SKU-PER-01", nombre: "Reactivo biologico refrigerado", categoria: "PERECEDERO", precioUnitario: 40000, pesoKg: 1.5, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [18, 18, 18] },
  { sku: "SKU-PER-02", nombre: "Suero enzimatico grado A", categoria: "PERECEDERO", precioUnitario: 60000, pesoKg: 2.2, tasaIva: 0.05, ubicacion: "CAMARA-FRIA", dimensionesCm: [22, 16, 16] },
  { sku: "SKU-FRA-01", nombre: "Sensor optico de precision", categoria: "FRAGIL", precioUnitario: 80000, pesoKg: 1.2, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [25, 20, 12] },
  { sku: "SKU-FRA-02", nombre: "Panel de vidrio calibrado", categoria: "FRAGIL", precioUnitario: 100000, pesoKg: 4.0, tasaIva: 0.19, ubicacion: "ESTANTE-ACOLCHADO", dimensionesCm: [40, 30, 10] },
];

export function obtenerSku(sku) {
  return CATALOGO_BASE.find((a) => a.sku === sku) ?? buscarEnCatalogoExtendido(sku);
}

export function resolverArticulos(items) {
  return items.map((item) => {
    const ficha = obtenerSku(item.sku);
    if (!ficha) throw new Error(\`SKU no encontrado en catalogo: \${item.sku}\`);
    const subtotal = ficha.precioUnitario * item.cantidad;
    return {
      sku: ficha.sku,
      nombre: ficha.nombre,
      categoria: ficha.categoria,
      cantidad: item.cantidad,
      precioUnitario: ficha.precioUnitario,
      pesoKg: ficha.pesoKg * item.cantidad,
      tasaIva: ficha.tasaIva,
      dimensionesCm: ficha.dimensionesCm,
      subtotal,
    };
  });
}

${bloqueCatalogoExtra()}
`,

  "src/inventario.js": crearModuloAuxiliar(
    "inventario",
    "Control de existencias por bodega, lotes activos y reserva preventiva.",
    [
      "export const EXISTENCIAS_INICIALES = {",
      '  "BOD-NORTE": { "SKU-EST-01": 500, "SKU-EST-02": 300, "SKU-PER-01": 200, "SKU-PER-02": 150, "SKU-FRA-01": 120, "SKU-FRA-02": 80 },',
      '  "BOD-CENTRO": { "SKU-EST-01": 400, "SKU-EST-02": 250, "SKU-PER-01": 180, "SKU-PER-02": 140, "SKU-FRA-01": 100, "SKU-FRA-02": 90 },',
      '  "BOD-SUR": { "SKU-EST-01": 350, "SKU-EST-02": 200, "SKU-PER-01": 160, "SKU-PER-02": 120, "SKU-FRA-01": 90, "SKU-FRA-02": 70 },',
      "};",
      "",
      "export function verificarDisponibilidad(lineas, bodega) {",
      "  const stock = EXISTENCIAS_INICIALES[bodega];",
      "  if (!stock) throw new Error(`Bodega desconocida: ${bodega}`);",
      "  const faltantes = [];",
      "  for (const linea of lineas) {",
      "    const disponible = stock[linea.sku] ?? 0;",
      "    if (disponible < linea.cantidad) faltantes.push({ sku: linea.sku, pedido: linea.cantidad, disponible });",
      "  }",
      "  if (faltantes.length) {",
      "    throw new Error(`Sin stock suficiente en ${bodega}: ${faltantes.map((f) => f.sku).join(', ')}`);",
      "  }",
      "  return {",
      "    bodega,",
      "    aprobado: true,",
      "    unidadesTotales: lineas.reduce((s, l) => s + l.cantidad, 0),",
      "    lotesAsignados: lineas.map((l, i) => `${bodega}-${l.sku}-L${i + 1}`),",
      "  };",
      "}",
      "",
      "export function resumenStockBodega(bodega) {",
      "  const stock = EXISTENCIAS_INICIALES[bodega] ?? {};",
      "  const entradas = Object.entries(stock);",
      "  return {",
      "    bodega,",
      "    referencias: entradas.length,",
      "    unidades: entradas.reduce((s, [, n]) => s + n, 0),",
      "  };",
      "}",
    ],
  ),

  "src/clientes.js": crearModuloAuxiliar(
    "clientes",
    "Maestro de clientes, niveles comerciales, cupos de credito y regimenes.",
    [
      "export const CLIENTES = {",
      '  "CLI-100": { id: "CLI-100", nombre: "Taller La Esquina", nivel: "ESTANDAR", regimen: "COMUN", creditoMaximo: 2000000, activo: true },',
      '  "CLI-200": { id: "CLI-200", nombre: "Clinica Horizonte", nivel: "PREFERENTE", regimen: "COMUN", creditoMaximo: 8000000, activo: true },',
      '  "CLI-300": { id: "CLI-300", nombre: "Distribuidora Andina", nivel: "MAYORISTA", regimen: "GRAN_CONTRIBUYENTE", creditoMaximo: 25000000, activo: true },',
      '  "CLI-301": { id: "CLI-301", nombre: "Red Biomedica del Sur", nivel: "MAYORISTA", regimen: "GRAN_CONTRIBUYENTE", creditoMaximo: 30000000, activo: true },',
      '  "CLI-201": { id: "CLI-201", nombre: "Laboratorios Delta", nivel: "PREFERENTE", regimen: "COMUN", creditoMaximo: 12000000, activo: true },',
      "};",
      "",
      "export function obtenerCliente(clienteId) {",
      "  const cliente = CLIENTES[clienteId];",
      "  if (!cliente) throw new Error(`Cliente no registrado: ${clienteId}`);",
      "  if (!cliente.activo) throw new Error(`Cliente inactivo: ${clienteId}`);",
      "  return cliente;",
      "}",
      "",
      "export function esMayorista(cliente) {",
      '  return cliente.nivel === "MAYORISTA";',
      "}",
      "",
      "export function tieneCupoSuficiente(cliente, monto) {",
      "  return monto <= cliente.creditoMaximo;",
      "}",
    ],
  ),

  "src/rutas.js": crearModuloAuxiliar(
    "rutas",
    "Matriz de distancias entre bodegas y zonas de entrega, hubs y factores de ruta.",
    [
      "export const MATRIZ_RUTAS = {",
      '  "BOD-NORTE": {',
      '    NORTE: { distanciaKm: 40, hub: "HUB-N1", factorZona: 1.0, diasEstimados: 1 },',
      '    CENTRO: { distanciaKm: 180, hub: "HUB-C1", factorZona: 1.1, diasEstimados: 2 },',
      '    SUR: { distanciaKm: 340, hub: "HUB-S1", factorZona: 1.25, diasEstimados: 3 },',
      "  },",
      '  "BOD-CENTRO": {',
      '    NORTE: { distanciaKm: 190, hub: "HUB-N1", factorZona: 1.1, diasEstimados: 2 },',
      '    CENTRO: { distanciaKm: 30, hub: "HUB-C1", factorZona: 1.0, diasEstimados: 1 },',
      '    SUR: { distanciaKm: 210, hub: "HUB-S1", factorZona: 1.15, diasEstimados: 2 },',
      "  },",
      '  "BOD-SUR": {',
      '    NORTE: { distanciaKm: 360, hub: "HUB-N1", factorZona: 1.25, diasEstimados: 3 },',
      '    CENTRO: { distanciaKm: 200, hub: "HUB-C1", factorZona: 1.15, diasEstimados: 2 },',
      '    SUR: { distanciaKm: 35, hub: "HUB-S1", factorZona: 1.0, diasEstimados: 1 },',
      "  },",
      "};",
      "",
      "export function calcularRuta(bodega, zona) {",
      "  const porBodega = MATRIZ_RUTAS[bodega];",
      "  if (!porBodega) throw new Error(`Sin rutas configuradas para ${bodega}`);",
      "  const ruta = porBodega[zona];",
      "  if (!ruta) throw new Error(`Zona de destino invalida: ${zona}`);",
      "  return { bodega, zona, ...ruta };",
      "}",
    ],
  ),

  "src/empaque.js": crearModuloAuxiliar(
    "empaque",
    "Planificacion de cajas, cadena de frio, manejo fragil y peso facturable.",
    [
      "export const RECARGO_CADENA_FRIO = 12000;",
      "export const RECARGO_MANEJO_FRAGIL = 8000;",
      "export const PESO_MAX_CAJA_KG = 15;",
      "",
      "export function planificarEmpaque(lineas) {",
      "  const pesoRealKg = Number(lineas.reduce((s, l) => s + l.pesoKg, 0).toFixed(2));",
      "  const pesoVolumetricoKg = Number(",
      "    lineas.reduce((s, l) => {",
      "      const [la, an, al] = l.dimensionesCm;",
      "      return s + ((la * an * al) / 5000) * l.cantidad;",
      "    }, 0).toFixed(2),",
      "  );",
      "  const pesoFacturableKg = Math.max(pesoRealKg, pesoVolumetricoKg);",
      "  const cajas = Math.max(1, Math.ceil(pesoFacturableKg / PESO_MAX_CAJA_KG));",
      '  const requiereFrio = lineas.some((l) => l.categoria === "PERECEDERO");',
      '  const requiereAcolchado = lineas.some((l) => l.categoria === "FRAGIL");',
      "  return {",
      "    cajas,",
      "    pesoRealKg,",
      "    pesoVolumetricoKg,",
      "    pesoFacturableKg,",
      "    requiereFrio,",
      "    requiereAcolchado,",
      "    recargoFrio: requiereFrio ? RECARGO_CADENA_FRIO : 0,",
      "    recargoFragil: requiereAcolchado ? RECARGO_MANEJO_FRAGIL : 0,",
      "  };",
      "}",
    ],
  ),

  "src/tarifario.js": crearModuloAuxiliar(
    "tarifario",
    "Tarifas de transporte base, combustible, distancia y recargos de empaque.",
    [
      "export const TARIFA_BASE_CAJA = 6000;",
      "export const TARIFA_POR_KG = 1000;",
      "export const TARIFA_POR_KM = 25;",
      "",
      "export function cotizarFlete(empaque, ruta) {",
      "  const base = empaque.cajas * TARIFA_BASE_CAJA + Math.ceil(empaque.pesoFacturableKg) * TARIFA_POR_KG;",
      "  const distancia = Math.round(ruta.distanciaKm * TARIFA_POR_KM * ruta.factorZona);",
      "  const frio = empaque.recargoFrio;",
      "  const fragil = empaque.recargoFragil;",
      "  const totalFlete = base + distancia + frio + fragil;",
      "  return {",
      "    totalFlete,",
      "    desglose: { base, distancia, frio, fragil },",
      "  };",
      "}",
    ],
  ),

  "src/promociones.js": crearModuloAuxiliar(
    "promociones",
    "Campanas promocionales, cupones y topes de descuento por nivel comercial.",
    [
      "export const TOPE_POR_NIVEL = Object.freeze({",
      "  ESTANDAR: 0.10,",
      "  PREFERENTE: 0.12,",
      "  MAYORISTA: 0.15,",
      "});",
      "",
      "export const CAMPANAS = Object.freeze({",
      '  "BIENVENIDA": { codigo: "BIENVENIDA", porcentaje: 0.08, acumulable: false, niveles: ["ESTANDAR", "PREFERENTE", "MAYORISTA"] },',
      '  "MAYOR15": { codigo: "MAYOR15", porcentaje: 0.15, acumulable: false, niveles: ["MAYORISTA"] },',
      '  "TEMP12": { codigo: "TEMP12", porcentaje: 0.12, acumulable: true, niveles: ["PREFERENTE", "MAYORISTA"] },',
      '  "VOLUMEN15": { codigo: "VOLUMEN15", porcentaje: 0.15, acumulable: true, niveles: ["MAYORISTA"] },',
      "});",
      "",
      "export function resolverTopeDescuento(cliente, empaque) {",
      "  const topeDelNivel = TOPE_POR_NIVEL[cliente.nivel] ?? TOPE_POR_NIVEL.ESTANDAR;",
      "  if (empaque.requiereFrio) {",
      "    return Math.min(TOPE_POR_NIVEL.ESTANDAR, topeDelNivel);",
      "  }",
      "  return topeDelNivel;",
      "}",
      "",
      "export function aplicarPromocion({ orden, subtotalMercancia, cliente, empaque }) {",
      "  if (!orden.cupon) {",
      "    return { codigo: null, porcentajeAplicado: 0, descuento: 0, acumulable: false };",
      "  }",
      "  const campana = CAMPANAS[orden.cupon];",
      "  if (!campana || !campana.niveles.includes(cliente.nivel)) {",
      "    return { codigo: null, porcentajeAplicado: 0, descuento: 0, acumulable: false };",
      "  }",
      "  const tope = resolverTopeDescuento(cliente, empaque);",
      "  const porcentajeAplicado = Math.min(campana.porcentaje, tope);",
      "  const descuento = Math.round(subtotalMercancia * porcentajeAplicado);",
      "  return {",
      "    codigo: campana.codigo,",
      "    porcentajeAplicado,",
      "    descuento,",
      "    acumulable: campana.acumulable,",
      "  };",
      "}",
    ],
  ),

  "src/impuestos.js": crearModuloAuxiliar(
    "impuestos",
    "Liquidacion de IVA por categoria de articulo y ajustes sobre base gravable.",
    [
      "export function factorBaseGravable(subtotalMercancia, promocion) {",
      "  if (subtotalMercancia <= 0) return 1;",
      "  if (promocion.acumulable) return 1;",
      "  return (subtotalMercancia - promocion.descuento) / subtotalMercancia;",
      "}",
      "",
      "export function calcularImpuestosOrden(lineas, promocion) {",
      "  const subtotalMercancia = lineas.reduce((s, l) => s + l.subtotal, 0);",
      "  const factor = factorBaseGravable(subtotalMercancia, promocion);",
      "  let totalIva = 0;",
      "  const porLinea = lineas.map((linea) => {",
      "    const baseGravable = linea.subtotal * factor;",
      "    const iva = Math.round(baseGravable * linea.tasaIva);",
      "    totalIva += iva;",
      "    return { sku: linea.sku, baseGravable: Math.round(baseGravable), tasaIva: linea.tasaIva, iva };",
      "  });",
      "  return { totalIva, porLinea };",
      "}",
    ],
  ),

  "src/prioridad.js": crearModuloAuxiliar(
    "prioridad",
    "Calculo de prioridad de despacho, recargos express y ventana SLA.",
    [
      "export const RECARGO_EXPRESS = 15000;",
      "",
      "export function calcularPrioridad(orden, empaque, ruta) {",
      "  const urgente = Boolean(orden.urgente);",
      "  const puntaje = (urgente ? 50 : 10) + (empaque.requiereFrio ? 30 : 0) + Math.max(0, 4 - ruta.diasEstimados) * 5;",
      "  const diasSla = urgente ? Math.max(1, ruta.diasEstimados - 1) : ruta.diasEstimados;",
      "  return {",
      "    urgente,",
      "    puntaje,",
      "    diasSla,",
      "    recargoExpress: urgente ? RECARGO_EXPRESS : 0,",
      "  };",
      "}",
    ],
  ),

  "src/validacion.js": crearModuloAuxiliar(
    "validacion",
    "Normalizacion y verificacion estructural de ordenes entrantes.",
    [
      "export function validarOrden(orden) {",
      "  if (!orden || typeof orden !== 'object') throw new Error('Orden vacia o invalida');",
      "  if (!orden.id || typeof orden.id !== 'string') throw new Error('Falta id de orden');",
      "  if (!orden.clienteId) throw new Error(`Orden ${orden.id}: falta clienteId`);",
      "  if (!orden.bodega) throw new Error(`Orden ${orden.id}: falta bodega`);",
      "  if (!orden.zona) throw new Error(`Orden ${orden.id}: falta zona`);",
      "  if (!Array.isArray(orden.items) || !orden.items.length) {",
      "    throw new Error(`Orden ${orden.id}: debe incluir al menos un articulo`);",
      "  }",
      "  for (const item of orden.items) {",
      "    if (!item.sku || !Number.isInteger(item.cantidad) || item.cantidad <= 0) {",
      "      throw new Error(`Orden ${orden.id}: linea invalida para ${item.sku ?? 'desconocido'}`);",
      "    }",
      "  }",
      "  return { ...orden, urgente: Boolean(orden.urgente), cupon: orden.cupon ?? null };",
      "}",
    ],
  ),

  "src/liquidacion.js": crearModuloAuxiliar(
    "liquidacion",
    "Consolidacion financiera de la orden y verificacion contra cupo comercial.",
    [
      "export function liquidarOrden({ subtotalMercancia, promocion, impuestos, flete, prioridad }) {",
      "  const subtotalConDescuento = subtotalMercancia - promocion.descuento;",
      "  const totalNeto = subtotalConDescuento + impuestos.totalIva + flete.totalFlete + prioridad.recargoExpress;",
      "  return {",
      "    subtotalMercancia,",
      "    descuento: promocion.descuento,",
      "    subtotalConDescuento,",
      "    totalIva: impuestos.totalIva,",
      "    totalFlete: flete.totalFlete,",
      "    recargoExpress: prioridad.recargoExpress,",
      "    totalNeto,",
      "  };",
      "}",
    ],
  ),

  "src/auditoria.js": crearModuloAuxiliar(
    "auditoria",
    "Registro trazable de eventos de despacho y huella de conciliacion.",
    [
      "export function construirRegistroAuditoria(orden, cliente, liquidacion, ruta) {",
      "  const huella = `${orden.id}|${cliente.id}|${ruta.hub}|${liquidacion.totalNeto}`;",
      "  let suma = 0;",
      "  for (let i = 0; i < huella.length; i++) suma = (suma * 31 + huella.charCodeAt(i)) % 9973;",
      "  return {",
      "    codigoAuditoria: `AUD-${orden.id}-${String(suma).padStart(4, '0')}`,",
      "    clienteNivel: cliente.nivel,",
      "    hub: ruta.hub,",
      "    totalAuditado: liquidacion.totalNeto,",
      "  };",
      "}",
    ],
  ),

  "src/notificaciones.js": crearModuloAuxiliar(
    "notificaciones",
    "Construccion de mensajes de confirmacion y calendario de reintentos.",
    [
      "export function prepararNotificacion(orden, cliente, prioridad, liquidacion) {",
      "  return {",
      "    destinatario: cliente.nombre,",
      "    asunto: `Despacho ${orden.id} confirmado (${prioridad.diasSla}d)`,",
      "    canal: prioridad.urgente ? 'SMS_Y_CORREO' : 'CORREO',",
      "    resumen: `Total neto: ${liquidacion.totalNeto}`,",
      "  };",
      "}",
    ],
  ),

  "src/despacho.js": crearModuloAuxiliar(
    "despacho",
    "Orquestador principal del ciclo de despacho desde la orden hasta la liquidacion.",
    [
      'import { construirRegistroAuditoria } from "./auditoria.js";',
      'import { resolverArticulos } from "./catalogo.js";',
      'import { obtenerCliente, tieneCupoSuficiente } from "./clientes.js";',
      'import { planificarEmpaque } from "./empaque.js";',
      'import { calcularImpuestosOrden } from "./impuestos.js";',
      'import { verificarDisponibilidad } from "./inventario.js";',
      'import { liquidarOrden } from "./liquidacion.js";',
      'import { prepararNotificacion } from "./notificaciones.js";',
      'import { calcularPrioridad } from "./prioridad.js";',
      'import { aplicarPromocion } from "./promociones.js";',
      'import { calcularRuta } from "./rutas.js";',
      'import { cotizarFlete } from "./tarifario.js";',
      'import { validarOrden } from "./validacion.js";',
      "",
      "export function procesarDespacho(ordenCruda) {",
      "  const orden = validarOrden(ordenCruda);",
      "  const cliente = obtenerCliente(orden.clienteId);",
      "  const lineas = resolverArticulos(orden.items);",
      "  const reserva = verificarDisponibilidad(lineas, orden.bodega);",
      "  const empaque = planificarEmpaque(lineas);",
      "  const ruta = calcularRuta(orden.bodega, orden.zona);",
      "  const flete = cotizarFlete(empaque, ruta);",
      "  const subtotalMercancia = lineas.reduce((s, l) => s + l.subtotal, 0);",
      "  const promocion = aplicarPromocion({ orden, subtotalMercancia, cliente, empaque });",
      "  const impuestos = calcularImpuestosOrden(lineas, promocion);",
      "  const prioridad = calcularPrioridad(orden, empaque, ruta);",
      "  const liquidacion = liquidarOrden({ subtotalMercancia, promocion, impuestos, flete, prioridad });",
      "  if (!tieneCupoSuficiente(cliente, liquidacion.totalNeto)) {",
      "    throw new Error(`Orden ${orden.id}: supera el cupo de credito de ${cliente.id}`);",
      "  }",
      "  const auditoria = construirRegistroAuditoria(orden, cliente, liquidacion, ruta);",
      "  const notificacion = prepararNotificacion(orden, cliente, prioridad, liquidacion);",
      "  return {",
      "    id: orden.id,",
      '    estado: "LIQUIDADO",',
      "    totalNeto: liquidacion.totalNeto,",
      "    liquidacion,",
      "    reserva,",
      "    empaque,",
      "    ruta,",
      "    prioridad,",
      "    auditoria,",
      "    notificacion,",
      "  };",
      "}",
    ],
  ),
};

// Calcular los valores esperados (con ambos bugs corregidos) usando la formula de negocio exacta
// para escribir comprobar.js sin discrepancias aritmeticas.
function calcularEsperado(orden) {
  const CATALOGO = {
    "SKU-EST-01": { categoria: "ESTANDAR", precioUnitario: 20000, pesoKg: 2.0, tasaIva: 0.19, dimensionesCm: [20, 15, 10] },
    "SKU-EST-02": { categoria: "ESTANDAR", precioUnitario: 50000, pesoKg: 3.5, tasaIva: 0.19, dimensionesCm: [30, 20, 15] },
    "SKU-PER-01": { categoria: "PERECEDERO", precioUnitario: 40000, pesoKg: 1.5, tasaIva: 0.05, dimensionesCm: [18, 18, 18] },
    "SKU-PER-02": { categoria: "PERECEDERO", precioUnitario: 60000, pesoKg: 2.2, tasaIva: 0.05, dimensionesCm: [22, 16, 16] },
    "SKU-FRA-01": { categoria: "FRAGIL", precioUnitario: 80000, pesoKg: 1.2, tasaIva: 0.19, dimensionesCm: [25, 20, 12] },
    "SKU-FRA-02": { categoria: "FRAGIL", precioUnitario: 100000, pesoKg: 4.0, tasaIva: 0.19, dimensionesCm: [40, 30, 10] },
  };
  const NIVEL = { "CLI-100": "ESTANDAR", "CLI-200": "PREFERENTE", "CLI-300": "MAYORISTA", "CLI-301": "MAYORISTA", "CLI-201": "PREFERENTE" };
  const TOPE = { ESTANDAR: 0.10, PREFERENTE: 0.12, MAYORISTA: 0.15 };
  const CAMPANAS = {
    BIENVENIDA: { porcentaje: 0.08, niveles: ["ESTANDAR", "PREFERENTE", "MAYORISTA"] },
    MAYOR15: { porcentaje: 0.15, niveles: ["MAYORISTA"] },
    TEMP12: { porcentaje: 0.12, niveles: ["PREFERENTE", "MAYORISTA"] },
    VOLUMEN15: { porcentaje: 0.15, niveles: ["MAYORISTA"] },
  };
  const RUTAS = {
    "BOD-NORTE": { NORTE: [40, 1.0], CENTRO: [180, 1.1], SUR: [340, 1.25] },
    "BOD-CENTRO": { NORTE: [190, 1.1], CENTRO: [30, 1.0], SUR: [210, 1.15] },
    "BOD-SUR": { NORTE: [360, 1.25], CENTRO: [200, 1.15], SUR: [35, 1.0] },
  };

  const lineas = orden.items.map((it) => {
    const f = CATALOGO[it.sku];
    return { ...f, cantidad: it.cantidad, pesoKg: f.pesoKg * it.cantidad, subtotal: f.precioUnitario * it.cantidad };
  });
  const pesoReal = Number(lineas.reduce((s, l) => s + l.pesoKg, 0).toFixed(2));
  const pesoVol = Number(lineas.reduce((s, l) => s + ((l.dimensionesCm[0] * l.dimensionesCm[1] * l.dimensionesCm[2]) / 5000) * l.cantidad, 0).toFixed(2));
  const pesoFact = Math.max(pesoReal, pesoVol);
  const cajas = Math.max(1, Math.ceil(pesoFact / 15));
  const frio = lineas.some((l) => l.categoria === "PERECEDERO") ? 12000 : 0;
  const fragil = lineas.some((l) => l.categoria === "FRAGIL") ? 8000 : 0;
  const [dist, factorZona] = RUTAS[orden.bodega][orden.zona];
  const flete = cajas * 6000 + Math.ceil(pesoFact) * 1000 + Math.round(dist * 25 * factorZona) + frio + fragil;

  const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
  const nivel = NIVEL[orden.clienteId];
  let pct = 0;
  if (orden.cupon && CAMPANAS[orden.cupon] && CAMPANAS[orden.cupon].niveles.includes(nivel)) {
    pct = Math.min(CAMPANAS[orden.cupon].porcentaje, TOPE[nivel]);
  }
  const descuento = Math.round(subtotal * pct);
  const factor = subtotal > 0 ? (subtotal - descuento) / subtotal : 1;
  const iva = lineas.reduce((s, l) => s + Math.round(l.subtotal * factor * l.tasaIva), 0);
  const express = orden.urgente ? 15000 : 0;
  return subtotal - descuento + iva + flete + express;
}

const CASOS_COMPROBAR = [
  // 4 casos de control que pasan de partida
  { id: "ORD-8801", clienteId: "CLI-100", bodega: "BOD-NORTE", zona: "NORTE", cupon: null, urgente: false, items: [{ sku: "SKU-EST-01", cantidad: 4 }] },
  { id: "ORD-8802", clienteId: "CLI-100", bodega: "BOD-CENTRO", zona: "CENTRO", cupon: "BIENVENIDA", urgente: false, items: [{ sku: "SKU-EST-02", cantidad: 3 }] },
  { id: "ORD-8803", clienteId: "CLI-300", bodega: "BOD-NORTE", zona: "CENTRO", cupon: "MAYOR15", urgente: false, items: [{ sku: "SKU-EST-02", cantidad: 4 }, { sku: "SKU-FRA-01", cantidad: 2 }] },
  { id: "ORD-8804", clienteId: "CLI-200", bodega: "BOD-SUR", zona: "SUR", cupon: "BIENVENIDA", urgente: true, items: [{ sku: "SKU-PER-01", cantidad: 3 }] },
  // Caso 5: dispara Bug 1 (MAYORISTA + PERECEDERO + cupon no acumulable 15%)
  { id: "ORD-8842", clienteId: "CLI-300", bodega: "BOD-NORTE", zona: "SUR", cupon: "MAYOR15", urgente: false, items: [{ sku: "SKU-PER-01", cantidad: 5 }, { sku: "SKU-EST-01", cantidad: 5 }] },
  // Caso 6: dispara Bug 2 (PREFERENTE + ESTANDAR + cupon acumulable 12%)
  { id: "ORD-8843", clienteId: "CLI-200", bodega: "BOD-CENTRO", zona: "SUR", cupon: "TEMP12", urgente: false, items: [{ sku: "SKU-EST-02", cantidad: 4 }, { sku: "SKU-FRA-01", cantidad: 1 }] },
  // Caso 7: combina ambos bugs (MAYORISTA + PERECEDERO + cupon acumulable 15%)
  { id: "ORD-8844", clienteId: "CLI-301", bodega: "BOD-SUR", zona: "NORTE", cupon: "VOLUMEN15", urgente: true, items: [{ sku: "SKU-PER-02", cantidad: 4 }, { sku: "SKU-EST-02", cantidad: 2 }] },
];

const casosConEsperado = CASOS_COMPROBAR.map((orden) => ({ orden, espera: calcularEsperado(orden) }));

ARCHIVOS["comprobar.js"] = `import { procesarDespacho } from "./src/despacho.js";

const casos = ${JSON.stringify(casosConEsperado, null, 2)};

let fallos = 0;
for (const { orden, espera } of casos) {
  const resultado = procesarDespacho(orden);
  if (resultado.totalNeto !== espera) {
    const diff = resultado.totalNeto - espera;
    console.log(\`FALLO: \${orden.id} totalNeto dio \${resultado.totalNeto}, esperaba \${espera} (\${diff > 0 ? "+" : ""}\${diff})\`);
    fallos++;
  }
}
console.log(fallos ? \`\${fallos} de \${casos.length} despachos mal\` : \`Todo bien (\${casos.length} despachos)\`);
process.exit(fallos ? 1 : 0);
`;

rmSync(DESTINO, { recursive: true, force: true });
for (const [rel, contenido] of Object.entries(ARCHIVOS)) {
  const ruta = path.join(DESTINO, rel);
  mkdirSync(path.dirname(ruta), { recursive: true });
  writeFileSync(ruta, contenido, "utf8");
}

const archivosSrc = Object.keys(ARCHIVOS).filter((k) => k.startsWith("src/"));
const totalLineas = archivosSrc.reduce((s, k) => s + ARCHIVOS[k].split("\n").length, 0);
console.log(`Generado banco/explorar-subsis: ${archivosSrc.length} archivos en src/, ${totalLineas} lineas.`);
