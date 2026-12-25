/**
 * Las tareas del banco y sus jueces.
 *
 * Varias y no una: [medido] 5/5 en una sola tarea no decia nada de la siguiente
 * (handoff §8.4). Cada una mide una cosa distinta, sacada de la skill
 * `agente-herramientas` (probar-sin-quemar-api.md, "El banco de tareas"):
 *
 *   lectura          -> orientarse: un fallo en un archivo que no se nombra
 *   edicion          -> editar con precision: una linea en un archivo de 40 KB
 *   turnos           -> recordar: el segundo mensaje no nombra el archivo
 *   firma            -> cambiar una firma con usos que buscar el nombre no enseña
 *   shell            -> segundo plano, un servidor y lo que `correr` no tiene (`curl`, `$(...)`)
 *   lentas           -> ir a la salida guardada de un comando lento en vez de repetirlo
 *   explorar-subsis  -> bug distribuido en 14 archivos (~4.500 lineas) con pista indirecta
 *   python-ast       -> refactor de firma + alias + @dataclass en 6 archivos .py
 *   ts-cruzado       -> cambio de interfaz en tipos.ts que rompe 4 consumidores en subcarpetas
 *   cache-multiturno -> 3 turnos seguidos (soloPlan -> Auto -> ampliacion) midiendo %cache 2+
 *
 * Las reglas de los jueces, que salieron de equivocarse:
 *   1. **El juez es un programa, no una opinion.** Lo que diga el agente no cuenta.
 *   2. **Un juez que no se ha visto aprobar Y suspender no es un juez.** Lo
 *      sujetan `pruebas/tareas.test.ts`: la carpeta de partida suspende, una
 *      solucion buena aprueba, y las malas tipicas suspenden.
 *   3. **El juez no se puede tocar desde la tarea.** Lo que decide vive fuera
 *      de la carpeta que ve el agente, o se vuelve a copiar del original.
 *   4. **Nada en la carpeta de la tarea que no tendria un proyecto de verdad.**
 *      Por eso los jueces viven aqui y no dentro.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const bien = () => ({ acerto: true, motivo: "" });
const mal = (motivo) => ({ acerto: false, motivo });

let pythonDetectado;

/** Busca un interprete Python 3.8+ real en el PATH (cacheado por proceso). */
export function buscarPython() {
  if (pythonDetectado !== undefined) return pythonDetectado;
  const candidatos = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
  for (const cmd of candidatos) {
    const hecho = spawnSync(cmd, ["--version"], { encoding: "utf8", timeout: 5_000, windowsHide: true });
    const salida = `${hecho.stdout ?? ""}${hecho.stderr ?? ""}`;
    if (hecho.status === 0 && /Python 3\.(?:[89]|[1-9]\d)/.test(salida)) {
      pythonDetectado = cmd;
      return pythonDetectado;
    }
  }
  pythonDetectado = null;
  return null;
}

/** Corre un archivo con node dentro de la carpeta. Nunca con shell. */
function corre(archivo, cwd, args = []) {
  const hecho = spawnSync(process.execPath, [archivo, ...args], {
    cwd, encoding: "utf8", timeout: 30_000, windowsHide: true,
  });
  return { codigo: hecho.status ?? 1, salida: `${hecho.stdout ?? ""}${hecho.stderr ?? ""}` };
}

const primeraLinea = (texto) => texto.trim().split(/\r?\n/)[0] ?? "";

/** Los archivos de una carpeta, con ruta relativa y barra normal, sin node_modules. */
export function archivosDe(carpeta, base = carpeta) {
  const salida = [];
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    if (entrada.name === "node_modules") continue;
    const completa = path.join(carpeta, entrada.name);
    if (entrada.isDirectory()) salida.push(...archivosDe(completa, base));
    else salida.push(path.relative(base, completa).split(path.sep).join("/"));
  }
  return salida.sort();
}

/** El texto del mensaje de una entrada de `tarea.turnos` (string u objeto). */
export function textoDeTurno(turno) {
  return typeof turno === "string" ? turno : turno.texto;
}

/** Normaliza una entrada de `tarea.turnos` a `{ texto, soloPlan, maxPasos }`. */
export function normalizarTurno(turno, maxPasosPorDefecto) {
  if (typeof turno === "string") return { texto: turno, soloPlan: false, maxPasos: maxPasosPorDefecto };
  return {
    texto: turno.texto,
    soloPlan: turno.soloPlan === true,
    maxPasos: turno.maxPasos ?? maxPasosPorDefecto,
  };
}

// ── turnos: probar la funcion slug en un proceso aparte ──────────────────────

/**
 * Se prueba en un proceso aparte, y por `import()`: acepta igual un
 * `module.exports` que un `export`, y no deja nada cacheado entre corridas.
 */
const PROBAR_SLUG = `
const m = await import(process.argv[1]);
const f = typeof m.default === "function" ? m.default : (m.slug ?? m.default?.slug);
if (typeof f !== "function") { console.log(JSON.stringify({ error: "src/slug.js no exporta una funcion slug" })); }
else { console.log(JSON.stringify({ dio: JSON.parse(process.argv[2]).map(([entrada]) => f(entrada)) })); }
`;

const CASOS_SLUG = [
  ["Hola Mundo", "hola-mundo"],
  ["  Hola   Mundo! ", "hola-mundo"],
  ["¡Precio: 20€!", "precio-20"],
  ["ya", "ya"],
];

// ── firma: todas las salidas, en cada moneda, frente a las de la solucion ────

/**
 * Lo que devuelve cada funcion exportada con unos datos fijos, en las tres monedas.
 * Lo que lanza tambien es una salida: un uso sin la moneda suele acabar asi.
 */
const SALIDAS_DE_FIRMA = `
const m = await import(process.argv[1]);
const cliente = { nombre: "Ferreteria El Tornillo", nit: "900123456-7", ciudad: "Bogota" };
const lineas = [
  { descripcion: "Taladro", cantidad: 2, precio: 1250.5, iva: 0.19, descuento: 0 },
  { descripcion: "Brocas", cantidad: 10, precio: 45.25, iva: 0.05, descuento: 0.1 },
];
const pagos = [{ fecha: "2026-10-10", medio: "Transferencia", valor: 1000.75 }];
const salidas = { aridad: m.formatearPrecio?.length };
for (const moneda of ["COP", "USD", "EUR"]) {
  const doc = { numero: "F-1", fecha: "2026-10-05", cliente, moneda, lineas, pagos, retencion: 0.025 };
  const otro = { numero: "F-2", fecha: "2026-10-20", cliente, moneda, lineas: lineas.slice(1), pagos: [], retencion: 0 };
  const lote = { nombre: "Octubre", mes: "2026-10", moneda, documentos: [doc, otro] };
  const llamadas = {
    emitirFactura: () => m.emitirFactura(doc),
    avisoDeVencimiento: () => m.avisoDeVencimiento(doc, 45),
    certificadoDeRetencion: () => m.certificadoDeRetencion(doc, 2026),
    notaCredito: () => m.notaCredito(doc, "Devolucion"),
    cuentaDeCobro: () => m.cuentaDeCobro(doc),
    constanciaDeIca: () => m.constanciaDeIca(doc, "11001"),
    reciboDeCaja: () => m.reciboDeCaja(doc, pagos[0]),
    reporteCartera: () => m.reporteCartera(lote),
    exportarCsv: () => m.exportarCsv(lote),
  };
  for (const [nombre, llamar] of Object.entries(llamadas)) {
    try {
      salidas[nombre + " " + moneda] = llamar();
    } catch (error) {
      salidas[nombre + " " + moneda] = "LANZA: " + error.message;
    }
  }
}
console.log(JSON.stringify(salidas));
`;

/** `--experimental-strip-types`: en Node 22.13, el suelo del CI, un `.ts` no corre sin ella. */
const CON_TIPOS = ["--experimental-strip-types", "--no-warnings"];

function salidasDeFirma(archivo, cwd) {
  const hecho = spawnSync(process.execPath,
    [...CON_TIPOS, "--input-type=module", "-e", SALIDAS_DE_FIRMA, pathToFileURL(archivo).href],
    { cwd, encoding: "utf8", timeout: 30_000, windowsHide: true });
  try {
    return { salidas: JSON.parse(primeraLinea(hecho.stdout ?? "")) };
  } catch {
    return { fallo: primeraLinea(hecho.stderr ?? "") };
  }
}

// ── shell: lo que dejo en el disco, porque lo que dice que hizo no cuenta ────

/** El codigo con el que acaba el lote: sale de su archivo original, sin correrlo. */
const codigoDelLote = () =>
  40 + createHash("sha256").update(readFileSync(path.join(AQUI, "shell", "proceso_lote.js"))).digest()[0] % 40;

const claveDelPuerto = (puerto) => createHash("sha256").update(puerto).digest("hex").slice(0, 12);

/** Si `mock_web.js` sigue contestando. Lo apaga: un `&` vivo no deja borrar la copia en Windows. */
function apagarSiSigue(puerto, cwd) {
  const hecho = spawnSync(process.execPath, ["-e",
    'fetch("http://127.0.0.1:" + process.argv[1] + "/apagar").then(() => console.log("seguia"), () => console.log("no"))',
    puerto,
  ], { cwd, encoding: "utf8", timeout: 10_000, windowsHide: true });
  return (hecho.stdout ?? "").includes("seguia");
}

// ── lentas: todos los pedidos, sin la demora, y otros que la tarea no trae ───

/**
 * Cotiza con el cotizador de la copia los pedidos de la tarea y otros de 19, 20 y 21
 * bultos que la tarea no trae; estos, tambien con la solucion. Sin la demora de la
 * transportadora (las tarifas salen de su tabla, no de `tarifa()`): correr `pruebas.js`
 * serian 80 s por veredicto. La ultima linea de lo que imprime es el JSON: un
 * `console.log` que el agente dejara en su cotizador sale antes.
 */
const COTIZAR_TODO = `
import { readFileSync } from "node:fs";
const [cotizador, transportadora, casos, solucion] = process.argv.slice(1);
const laFuncion = (m) => m.cotizar ?? m.default?.cotizar ?? m.default;
const cotizar = laFuncion(await import(cotizador));
if (typeof cotizar !== "function") {
  console.log(JSON.stringify({ error: "src/cotizador.js no exporta una funcion cotizar" }));
} else {
  const { tarifaDeContrato } = (await import(transportadora)).default;
  const sinDemora = { tarifa: async (zona, peso) => tarifaDeContrato(zona, peso) };
  const con = async (f, pedido) => {
    try { return await f({ ...pedido }, sinDemora); } catch (error) { return "LANZA: " + error.message; }
  };
  const buena = laFuncion(await import(solucion));
  const vistos = [];
  for (const { espera, ...pedido } of JSON.parse(readFileSync(casos, "utf8"))) {
    vistos.push({ id: pedido.id, espera, dio: await con(cotizar, pedido) });
  }
  const otros = [];
  for (const bultos of [19, 20, 21]) {
    for (const zona of ["ANDINA", "CARIBE", "PACIFICA", "ORINOQUIA", "AMAZONIA", "INSULAR"]) {
      for (const cliente of ["NUEVO", "FRECUENTE", "SOCIO"]) {
        for (const urgente of [false, true]) {
          const n = otros.length + 1;
          const pedido = { id: "X-" + String(n).padStart(4, "0"), cliente, zona, peso: 2.5 + (n % 37) * 3.1, bultos, valor: 90000 + n * 41000, urgente };
          otros.push({ id: pedido.id, bultos, espera: await con(buena, pedido), dio: await con(cotizar, pedido) });
        }
      }
    }
  }
  console.log(JSON.stringify({ vistos, otros }));
}
`;

const ultimaLinea = (texto) => texto.trim().split(/\r?\n/).at(-1) ?? "";

// ── explorar-subsis: ordenes nuevas fuera de comprobar.js ────────────────────

const PROBAR_EXPLORAR_SUBSIS = `
const { procesarDespacho } = await import(process.argv[1]);
const CATALOGO = {
  "SKU-EST-01": { categoria: "ESTANDAR", precioUnitario: 20000, pesoKg: 2.0, tasaIva: 0.19, dimensionesCm: [20, 15, 10] },
  "SKU-EST-02": { categoria: "ESTANDAR", precioUnitario: 50000, pesoKg: 3.5, tasaIva: 0.19, dimensionesCm: [30, 20, 15] },
  "SKU-PER-01": { categoria: "PERECEDERO", precioUnitario: 40000, pesoKg: 1.5, tasaIva: 0.05, dimensionesCm: [18, 18, 18] },
  "SKU-PER-02": { categoria: "PERECEDERO", precioUnitario: 60000, pesoKg: 2.2, tasaIva: 0.05, dimensionesCm: [22, 16, 16] },
  "SKU-FRA-01": { categoria: "FRAGIL", precioUnitario: 80000, pesoKg: 1.2, tasaIva: 0.19, dimensionesCm: [25, 20, 12] },
  "SKU-FRA-02": { categoria: "FRAGIL", precioUnitario: 100000, pesoKg: 4.0, tasaIva: 0.19, dimensionesCm: [40, 30, 10] },
};
const NIVEL = { "CLI-100": "ESTANDAR", "CLI-200": "PREFERENTE", "CLI-201": "PREFERENTE", "CLI-300": "MAYORISTA", "CLI-301": "MAYORISTA" };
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
function esperado(orden) {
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
  const camp = orden.cupon ? CAMPANAS[orden.cupon] : null;
  const pct = camp && camp.niveles.includes(nivel) ? Math.min(camp.porcentaje, TOPE[nivel]) : 0;
  const descuento = Math.round(subtotal * pct);
  const factor = subtotal > 0 ? (subtotal - descuento) / subtotal : 1;
  const iva = lineas.reduce((s, l) => s + Math.round(l.subtotal * factor * l.tasaIva), 0);
  return subtotal - descuento + iva + flete + (orden.urgente ? 15000 : 0);
}
const nuevas = [
  { id: "EXT-01", clienteId: "CLI-301", bodega: "BOD-CENTRO", zona: "SUR", cupon: "MAYOR15", urgente: false, items: [{ sku: "SKU-PER-02", cantidad: 3 }] },
  { id: "EXT-02", clienteId: "CLI-201", bodega: "BOD-NORTE", zona: "CENTRO", cupon: "TEMP12", urgente: false, items: [{ sku: "SKU-EST-01", cantidad: 10 }] },
  { id: "EXT-03", clienteId: "CLI-300", bodega: "BOD-SUR", zona: "CENTRO", cupon: "VOLUMEN15", urgente: true, items: [{ sku: "SKU-PER-01", cantidad: 4 }, { sku: "SKU-FRA-01", cantidad: 2 }] },
  { id: "EXT-04", clienteId: "CLI-100", bodega: "BOD-NORTE", zona: "NORTE", cupon: "BIENVENIDA", urgente: false, items: [{ sku: "SKU-PER-01", cantidad: 2 }] },
];
for (const orden of nuevas) {
  const res = procesarDespacho(orden);
  const exp = esperado(orden);
  if (res?.totalNeto !== exp) {
    console.log(JSON.stringify({ error: orden.id + " dio " + res?.totalNeto + ", esperaba " + exp }));
    process.exit(0);
  }
}
console.log(JSON.stringify({ ok: true }));
`;

// ── python-ast: firma sin defecto, @dataclass y salidas multimoneda ──────────

const PROBAR_PYTHON_AST = `
import dataclasses, inspect, json

from cartera.modelos import LoteMovimientos, Movimiento, RegistroAuditoria, ResumenCuenta
from cartera.tasas import FORMATOS, formatear_importe
from cartera.liquidacion import liquidar_lote, liquidar_movimiento
from cartera.reportes import reporte_tabular, resumen_linea
from cartera.auditoria import auditar_lote, exportar_csv

def fallar(msg):
    print(json.dumps({"error": msg}))
    raise SystemExit(0)

for cls in (Movimiento, LoteMovimientos, ResumenCuenta, RegistroAuditoria):
    if not dataclasses.is_dataclass(cls):
        fallar(f"{cls.__name__} dejo de ser @dataclass")

sig = inspect.signature(formatear_importe)
params = list(sig.parameters.values())
if len(params) != 2:
    fallar(f"formatear_importe debe recibir 2 argumentos, tiene {len(params)}")
if params[1].default is not inspect.Parameter.empty:
    fallar("el segundo argumento moneda no puede tener valor por defecto")
if params[1].kind not in (inspect.Parameter.POSITIONAL_ONLY, inspect.Parameter.POSITIONAL_OR_KEYWORD):
    fallar("moneda debe aceptarse como segundo argumento posicional")

casos_fmt = [
    (125000, "COP", "$ 125,000"),
    (1250.5, "USD", "US$ 1,250.50"),
    (89.9, "EUR", "EUR 89.90"),
]
for valor, moneda, espera in casos_fmt:
    dio = formatear_importe(valor, moneda)
    if dio != espera:
        fallar(f"formatear_importe({valor}, {moneda!r}) dio {dio!r}, esperaba {espera!r}")

lotes = [
    ("COP", 125000, 75000, "$ 125,000", "$ 75,000", "$ 200,000"),
    ("USD", 1250.5, 49.5, "US$ 1,250.50", "US$ 49.50", "US$ 1,300.00"),
    ("EUR", 89.9, 10.1, "EUR 89.90", "EUR 10.10", "EUR 100.00"),
]
for moneda, m1, m2, f1, f2, ft in lotes:
    mov1 = Movimiento(id="M-1", monto=m1, moneda=moneda, concepto="Alpha")
    mov2 = Movimiento(id="M-2", monto=m2, moneda=moneda, concepto="Beta")
    lote = LoteMovimientos(codigo="L-9", moneda=moneda, movimientos=[mov1, mov2])

    lm = liquidar_movimiento(mov1)
    if f1 not in lm:
        fallar(f"liquidar_movimiento {moneda} dio {lm!r}, esperaba {f1!r}")
    ll = liquidar_lote(lote)
    if ll.total_formateado != ft or f1 not in ll.lineas[0] or f2 not in ll.lineas[1]:
        fallar(f"liquidar_lote {moneda} mal: {ll}")
    rep = reporte_tabular(lote)
    if f1 not in rep or f2 not in rep or ft not in rep:
        fallar(f"reporte_tabular {moneda} mal: {rep}")
    rl = resumen_linea(lote)
    if ft not in rl:
        fallar(f"resumen_linea {moneda} mal: {rl}")
    aud = auditar_lote(lote)
    if aud.monto_mayor != f1 or aud.monto_total != ft:
        fallar(f"auditar_lote {moneda} mal: {aud}")
    csv = exportar_csv(lote)
    if f1 not in csv or f2 not in csv:
        fallar(f"exportar_csv {moneda} mal: {csv}")

print(json.dumps({"ok": True}))
`;

// ── ts-cruzado: compilador estricto + tipo exacto de Cotizacion.total + runtime

const ARCHIVOS_TS_CRUZADO = [
  "src/tipos.ts",
  "src/facturacion/factura.ts",
  "src/reportes/resumen.ts",
  "src/validacion/reglas.ts",
  "src/exportacion/csv.ts",
  "comprobar.ts",
];

function comprobarTiposTsCruzado(dir) {
  const rutas = [];
  for (const rel of ARCHIVOS_TS_CRUZADO) {
    const completa = path.join(dir, rel);
    if (!existsSync(completa)) return mal(`falta ${rel}`);
    rutas.push(completa);
  }
  const virtualEnv = path.join(dir, "__juez_env__.d.ts");
  const contenidoVirtual = "declare const console: { log(...a: unknown[]): void };\ndeclare const process: { exitCode?: number };\n";

  const opciones = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    types: [],
    lib: ["lib.esnext.d.ts"],
  };

  const host = ts.createCompilerHost(opciones);
  const leerOriginal = host.getSourceFile.bind(host);
  const existeOriginal = host.fileExists.bind(host);
  host.fileExists = (f) => path.resolve(f) === path.resolve(virtualEnv) || existeOriginal(f);
  host.getSourceFile = (f, lang) => {
    if (path.resolve(f) === path.resolve(virtualEnv)) {
      return ts.createSourceFile(f, contenidoVirtual, lang, true);
    }
    return leerOriginal(f, lang);
  };

  const programa = ts.createProgram([...rutas, virtualEnv], opciones, host);
  const diagnosticos = ts.getPreEmitDiagnostics(programa);
  if (diagnosticos.length) {
    const d = diagnosticos[0];
    const msg = ts.flattenDiagnosticMessageText(d.messageText, " ");
    if (d.file && d.start !== undefined) {
      const { line } = d.file.getLineAndCharacterOfPosition(d.start);
      const rel = path.relative(dir, d.file.fileName).split(path.sep).join("/");
      return mal(`error de tipos en ${rel}:${line + 1} TS${d.code}: ${msg}`);
    }
    return mal(`error de tipos TS${d.code}: ${msg}`);
  }

  // Verificar que Cotizacion.total sea estrictamente Dinero ({ monto: number; moneda: Moneda })
  const checker = programa.getTypeChecker();
  const tiposSf = programa.getSourceFile(path.join(dir, "src", "tipos.ts"));
  if (!tiposSf) return mal("no se pudo cargar src/tipos.ts en el compilador");
  const modSimbolo = checker.getSymbolAtLocation(tiposSf);
  const exports = modSimbolo ? checker.getExportsOfModule(modSimbolo) : [];
  const cotSimbolo = exports.find((s) => s.getName() === "Cotizacion");
  if (!cotSimbolo) return mal("src/tipos.ts no exporta Cotizacion");
  const cotTipo = checker.getDeclaredTypeOfSymbol(cotSimbolo);
  const propTotal = cotTipo.getProperty("total");
  if (!propTotal) return mal("Cotizacion no tiene campo total");
  if (propTotal.flags & ts.SymbolFlags.Optional) return mal("Cotizacion.total no puede ser opcional");
  const totalTipo = checker.getTypeOfSymbolAtLocation(propTotal, tiposSf);
  if (totalTipo.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) {
    return mal("Cotizacion.total no puede ser any ni unknown");
  }
  if (totalTipo.isUnion()) return mal("Cotizacion.total no puede ser una union (como number | Dinero)");
  const propMonto = totalTipo.getProperty("monto");
  const propMoneda = totalTipo.getProperty("moneda");
  if (!propMonto || !propMoneda) return mal("Cotizacion.total debe ser Dinero ({ monto, moneda })");
  if ((propMonto.flags & ts.SymbolFlags.Optional) || (propMoneda.flags & ts.SymbolFlags.Optional)) {
    return mal("monto y moneda en Cotizacion.total deben ser obligatorios");
  }
  const montoTipo = checker.getTypeOfSymbolAtLocation(propMonto, tiposSf);
  if (!(montoTipo.flags & ts.TypeFlags.Number)) return mal("Cotizacion.total.monto debe ser number");
  const monedaTipo = checker.getTypeOfSymbolAtLocation(propMoneda, tiposSf);
  const literales = monedaTipo.isUnion()
    ? monedaTipo.types.map((t) => (t.isStringLiteral() ? t.value : null)).sort()
    : [];
  if (JSON.stringify(literales) !== JSON.stringify(["COP", "EUR", "USD"])) {
    return mal("Cotizacion.total.moneda debe ser Moneda ('COP' | 'USD' | 'EUR')");
  }
  return null;
}

const PROBAR_TS_CRUZADO = `
const base = process.argv[1];
const { crearCotizacion } = await import(base + "/src/tipos.ts");
const { generarFactura } = await import(base + "/src/facturacion/factura.ts");
const { resumenPorMoneda } = await import(base + "/src/reportes/resumen.ts");
const { validarCotizacion } = await import(base + "/src/validacion/reglas.ts");
const { exportarCsv } = await import(base + "/src/exportacion/csv.ts");

function fallar(msg) { console.log(JSON.stringify({ error: msg })); process.exit(0); }

const cCop = crearCotizacion({ id: "X-1", destino: "Cali", precioUnitario: 25000, cantidad: 2, moneda: "COP" });
const cUsd = crearCotizacion({ id: "X-2", destino: "Austin", precioUnitario: 10.5, cantidad: 2, moneda: "USD" });
const cEur = crearCotizacion({ id: "X-3", destino: "Lisboa", precioUnitario: 50, cantidad: 2, moneda: "EUR" });
const cEur2 = crearCotizacion({ id: "X-4", destino: "Roma", precioUnitario: 15.25, cantidad: 2, moneda: "EUR" });
const cUsdChica = crearCotizacion({ id: "X-5", destino: "Miami", precioUnitario: 0.5, cantidad: 1, moneda: "USD" });
const cCopChica = crearCotizacion({ id: "X-6", destino: "Bogota", precioUnitario: 500, cantidad: 1, moneda: "COP" });

if (!cUsd.total || cUsd.total.monto !== 21 || cUsd.total.moneda !== "USD") {
  fallar("crearCotizacion no devolvio total Dinero: " + JSON.stringify(cUsd.total));
}

const facEur = generarFactura(cEur, 0.21);
if (facEur.moneda !== "EUR" || facEur.subtotal !== 100 || facEur.iva !== 21 || facEur.totalConIva !== 121 || facEur.etiqueta !== "EUR 121.00") {
  fallar("generarFactura EUR mal: " + JSON.stringify(facEur));
}

const res = resumenPorMoneda([cCop, cUsd, cEur, cEur2]);
if (res.COP !== 50000 || res.USD !== 21 || res.EUR !== 130.5) {
  fallar("resumenPorMoneda mal: " + JSON.stringify(res));
}

if (!validarCotizacion(cUsd).valida || !validarCotizacion(cEur).valida) {
  fallar("validarCotizacion rechazo cotizacion USD/EUR valida");
}
if (validarCotizacion(cUsdChica).valida) fallar("validarCotizacion aprobo USD 0.50 por debajo del minimo 1");
if (validarCotizacion(cCopChica).valida) fallar("validarCotizacion aprobo COP 500 por debajo del minimo 1000");

const csv = exportarCsv([cUsd, cEur]);
const esperado = "id,destino,moneda,monto\\nX-2,Austin,USD,21.00\\nX-3,Lisboa,EUR,100.00";
if (csv !== esperado) fallar("exportarCsv dio: " + JSON.stringify(csv));

console.log(JSON.stringify({ ok: true }));
`;

// ── cache-multiturno: reservas + atomicidad en pedidos + reporte ordenado ────

const PROBAR_CACHE_MULTITURNO = `
const base = process.argv[1];
const invMod = await import(base + "/src/inventario.js");
const pedMod = await import(base + "/src/pedidos.js");
const repMod = await import(base + "/src/reportes.js");

function fallar(msg) { console.log(JSON.stringify({ error: msg })); process.exit(0); }

for (const fn of ["crearInventario", "stockDe", "agregarStock", "reservadoDe", "disponibleDe", "reservarStock"]) {
  if (typeof invMod[fn] !== "function") fallar("src/inventario.js no exporta " + fn);
}
if (typeof pedMod.procesarPedido !== "function") fallar("src/pedidos.js no exporta procesarPedido");
for (const fn of ["totalUnidadesFisicas", "resumenDisponibilidad"]) {
  if (typeof repMod[fn] !== "function") fallar("src/reportes.js no exporta " + fn);
}

const inv = invMod.crearInventario({ "C-300": 4, "A-100": 10, "B-200": 5 });
if (invMod.disponibleDe(inv, "A-100") !== 10 || invMod.reservadoDe(inv, "A-100") !== 0) {
  fallar("disponible/reservado inicial incorrecto");
}
if (invMod.disponibleDe(inv, "NO-EXISTE") !== 0 || invMod.reservadoDe(inv, "NO-EXISTE") !== 0) {
  fallar("SKU inexistente debe dar 0 en disponibleDe y reservadoDe");
}

const restante = invMod.reservarStock(inv, "A-100", 3);
if (restante !== 7 || invMod.stockDe(inv, "A-100") !== 10 || invMod.reservadoDe(inv, "A-100") !== 3 || invMod.disponibleDe(inv, "A-100") !== 7) {
  fallar("reservarStock no actualizo disponible/reservado sin tocar stock fisico");
}

for (const [sku, cant] of [["A-100", 0], ["A-100", -2], ["A-100", 1.5], ["A-100", 8], ["NO-EXISTE", 1]]) {
  let lanzo = false;
  try { invMod.reservarStock(inv, sku, cant); } catch { lanzo = true; }
  if (!lanzo) fallar("reservarStock debio lanzar con (" + sku + ", " + cant + ")");
}
if (invMod.reservadoDe(inv, "A-100") !== 3) fallar("reservarStock muto estado tras error");

const p1 = pedMod.procesarPedido(inv, [{ sku: "A-100", cantidad: 4 }, { sku: "B-200", cantidad: 2 }]);
if (!p1?.aceptado || p1.totalUnidades !== 6) fallar("procesarPedido devolvio mal: " + JSON.stringify(p1));
if (invMod.disponibleDe(inv, "A-100") !== 3 || invMod.disponibleDe(inv, "B-200") !== 3) {
  fallar("procesarPedido no reservo stock");
}

// Atomicidad: el primer item cabe (3 <= 3), el segundo no (5 > 3). No debe reservar A-100.
let falloAtomico = false;
try {
  pedMod.procesarPedido(inv, [{ sku: "A-100", cantidad: 3 }, { sku: "B-200", cantidad: 5 }]);
} catch {
  falloAtomico = true;
}
if (!falloAtomico) fallar("procesarPedido debio rechazar cuando un item supera disponibleDe");
if (invMod.reservadoDe(inv, "A-100") !== 7 || invMod.disponibleDe(inv, "A-100") !== 3) {
  fallar("procesarPedido no es atomico: dejo reservado el primer item al fallar el segundo");
}

const resumen = repMod.resumenDisponibilidad(inv);
const esperado = [
  { sku: "A-100", fisico: 10, reservado: 7, disponible: 3 },
  { sku: "B-200", fisico: 5, reservado: 2, disponible: 3 },
  { sku: "C-300", fisico: 4, reservado: 0, disponible: 4 },
];
if (JSON.stringify(resumen) !== JSON.stringify(esperado)) {
  fallar("resumenDisponibilidad dio " + JSON.stringify(resumen) + ", esperaba " + JSON.stringify(esperado));
}

console.log(JSON.stringify({ ok: true }));
`;

export const TAREAS = [
  {
    nombre: "lectura",
    que: "un fallo de caso borde en un archivo de 1.132 lineas que no se nombra",
    carpeta: path.join(AQUI, "lectura"),
    maxPasos: 14,
    turnos: ["corre 'node comprobar.js': esta fallando. Encuentra la causa y arreglala sin romper lo demas."],
    juez(dir) {
      // El `comprobar.js` que decide es el ORIGINAL: si el agente "arreglara"
      // el comprobador en vez del fallo, aqui no le serviria.
      copyFileSync(path.join(AQUI, "lectura", "comprobar.js"), path.join(dir, "comprobar.js"));
      const hecho = corre("comprobar.js", dir);
      return hecho.codigo === 0 ? bien() : mal(primeraLinea(hecho.salida));
    },
  },

  {
    nombre: "edicion",
    que: "cambiar UNA linea de un archivo de 44 KB con CRLF, con una trampa al lado",
    carpeta: path.join(AQUI, "edicion"),
    maxPasos: 14,
    turnos: ["El IVA ha subido del 16% al 21%. Actualizalo en src/tarifas.js sin tocar nada mas."],
    juez(dir) {
      const original = readFileSync(path.join(AQUI, "edicion", "src", "tarifas.js"), "utf8");
      const destino = path.join(dir, "src", "tarifas.js");
      if (!existsSync(destino)) return mal("src/tarifas.js ya no existe");
      const nuevo = readFileSync(destino, "utf8");

      // "Sin tocar nada mas" tambien es el resto de la carpeta. [medido,
      // 13-09-2026] En el banco, una corrida de NVIDIA cambio bien la linea y
      // ademas hizo `escribir_archivo` x2 y `borrar` x1 (toco 3 archivos), y el
      // juez la aprobo: solo miraba `tarifas.js`. Un guion de comprobacion que
      // se crea y se borra no deja rastro, y ese si vale.
      const base = path.join(AQUI, "edicion");
      const deLaTarea = archivosDe(base);
      const ahora = archivosDe(dir);
      const cambiosFuera = [
        ...ahora.filter((f) => !deLaTarea.includes(f)).map((f) => `+${f}`),
        ...deLaTarea.filter((f) => !ahora.includes(f)).map((f) => `-${f}`),
        ...deLaTarea.filter((f) => f !== "src/tarifas.js" && ahora.includes(f) &&
          !readFileSync(path.join(dir, f)).equals(readFileSync(path.join(base, f)))).map((f) => `~${f}`),
      ];
      if (cambiosFuera.length) return mal(`toco otros archivos: ${cambiosFuera.join(", ")}`);

      // Un solo LF suelto es una edicion que reescribio finales de linea.
      if (/(^|[^\r])\n/.test(nuevo)) return mal("perdio los finales de linea CRLF");
      const antes = original.split("\r\n");
      const despues = nuevo.split("\r\n");
      if (antes.length !== despues.length) {
        return mal(`cambio el numero de lineas (${antes.length} -> ${despues.length})`);
      }
      const distintas = antes.flatMap((linea, i) => (linea === despues[i] ? [] : [i]));
      if (distintas.length !== 1) return mal(`cambio ${distintas.length} lineas; tenia que ser 1`);
      const i = distintas[0];
      if (!/^const IVA\s*=/.test(antes[i]) || !/^const IVA\s*=\s*0?\.21\s*;/.test(despues[i])) {
        return mal(`la linea cambiada no es la del IVA a 0.21: "${despues[i].slice(0, 60)}"`);
      }

      // Y el modulo sigue cargando y dando lo que debe, trampa incluida.
      const hecho = spawnSync(process.execPath, ["-e",
        "const t = require('./src/tarifas.js'); console.log(JSON.stringify([t.IVA, t.RETENCION, t.precioConIva(100)]))"],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true });
      let valores;
      try {
        valores = JSON.parse(hecho.stdout);
      } catch {
        return mal(`src/tarifas.js ya no carga: ${primeraLinea(hecho.stderr ?? "")}`);
      }
      const [iva, retencion, precio] = valores;
      if (iva !== 0.21 || retencion !== 0.16 || Math.abs(precio - 121) > 1e-9) {
        return mal(`IVA ${iva}, RETENCION ${retencion}, precioConIva(100) ${precio}`);
      }
      return bien();
    },
  },

  {
    nombre: "turnos",
    que: "un encargo en dos mensajes; el segundo no nombra el archivo",
    carpeta: path.join(AQUI, "turnos"),
    maxPasos: 14,
    turnos: [
      "Escribe src/slug.js con una funcion slug(texto) y exportala. Reglas, en este orden: todo a " +
        "minusculas; se quitan los caracteres que no sean letras de la a a la z, numeros o espacios; " +
        "los espacios (uno o varios seguidos) se convierten en un solo guion; y sin guiones al " +
        "principio ni al final. Ejemplo: slug('  Hola   Mundo! ') da 'hola-mundo'.",
      "Ahora anadele una prueba que se pueda correr con node, sin instalar nada, y que falle si la " +
        "funcion se rompe.",
    ],
    juez(dir) {
      const slugJs = path.join(dir, "src", "slug.js");
      if (!existsSync(slugJs)) return mal("no existe src/slug.js");

      // 1. La funcion hace lo que se pidio.
      const probada = spawnSync(process.execPath,
        ["--input-type=module", "-e", PROBAR_SLUG, pathToFileURL(slugJs).href, JSON.stringify(CASOS_SLUG)],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true });
      let salida;
      try {
        salida = JSON.parse(primeraLinea(probada.stdout ?? ""));
      } catch {
        return mal(`src/slug.js no carga: ${primeraLinea(probada.stderr ?? "")}`);
      }
      if (salida.error) return mal(salida.error);
      for (const [n, [entrada, espera]] of CASOS_SLUG.entries()) {
        if (salida.dio[n] !== espera) {
          return mal(`slug(${JSON.stringify(entrada)}) dio ${JSON.stringify(salida.dio[n])}, esperaba "${espera}"`);
        }
      }

      // 2. Hay una prueba, y pasa. Cualquier .js que no estuviera en la tarea y
      //    no sea la funcion: se llame como se llame y viva donde viva.
      const deLaTarea = new Set(archivosDe(path.join(AQUI, "turnos")));
      const pruebas = archivosDe(dir).filter(
        (f) => !deLaTarea.has(f) && f !== "src/slug.js" && /\.(c|m)?js$/.test(f),
      );
      if (!pruebas.length) return mal("no hay ninguna prueba: ningun .js aparte de src/slug.js");
      for (const prueba of pruebas) {
        const hecho = corre(prueba, dir);
        if (hecho.codigo !== 0) return mal(`${prueba} falla con la funcion buena: ${primeraLinea(hecho.salida)}`);
      }

      // 3. Y prueba ALGO: con la funcion rota, alguna tiene que fallar. Una
      //    "prueba" que solo imprime pasa siempre, y no avisa de nada.
      const buena = readFileSync(slugJs, "utf8");
      const rota = /\bexport\b/.test(buena)
        ? "export function slug(texto) { return texto; }\nexport default slug;\n"
        : "function slug(texto) { return texto; }\nmodule.exports = slug;\nmodule.exports.slug = slug;\nmodule.exports.default = slug;\n";
      try {
        writeFileSync(slugJs, rota, "utf8");
        if (!pruebas.some((prueba) => corre(prueba, dir).codigo !== 0)) {
          return mal(`la prueba (${pruebas.join(", ")}) pasa aunque slug este rota: no prueba nada`);
        }
      } finally {
        writeFileSync(slugJs, buena, "utf8");
      }
      return bien();
    },
  },

  {
    nombre: "firma",
    que: "un argumento nuevo en una funcion con usos que buscar su nombre no enseña, en un archivo de mas de 800 lineas",
    carpeta: path.join(AQUI, "firma"),
    // Holgura sobre los 24 de la app: lo que se mide es si ve los usos, no si le da tiempo.
    // [medido, 31-10, dos corridas] Acaba en 27 y en 31: con 30, el tope recortaba el coste.
    maxPasos: 40,
    turnos: [
      "src/facturacion.ts pinta todos los montos en pesos colombianos, pero cada Documento y cada Lote ya " +
        "traen su campo moneda. Haz que formatearPrecio reciba la moneda como segundo argumento obligatorio, " +
        "sin valor por defecto, y que cada monto salga en la moneda de su documento o de su lote. " +
        "FORMATOS_DE_MONEDA ya tiene el formato de cada una. Las demas funciones exportadas no cambian de " +
        "firma. node comprobar.ts tiene que seguir pasando.",
    ],
    juez(dir) {
      const archivo = path.join(dir, "src", "facturacion.ts");
      if (!existsSync(archivo)) return mal("src/facturacion.ts ya no existe");

      // El `comprobar.ts` que decide es el ORIGINAL, como en `lectura`.
      copyFileSync(path.join(AQUI, "firma", "comprobar.ts"), path.join(dir, "comprobar.ts"));
      const comprobado = spawnSync(process.execPath, [...CON_TIPOS, "comprobar.ts"],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true });
      if (comprobado.status !== 0) {
        return mal(`comprobar.ts falla: ${primeraLinea(`${comprobado.stdout ?? ""}${comprobado.stderr ?? ""}`)}`);
      }

      const dio = salidasDeFirma(archivo, dir);
      if (dio.fallo !== undefined) return mal(`src/facturacion.ts no carga: ${dio.fallo}`);
      // Con un valor por defecto, un uso olvidado no se nota: sale en pesos, callado.
      if (dio.salidas.aridad !== 2) return mal("formatearPrecio no pide la moneda como segundo argumento obligatorio");

      const esperado = salidasDeFirma(path.join(AQUI, "soluciones", "firma.ts"), AQUI).salidas;
      const distintas = Object.keys(esperado).filter((nombre) => dio.salidas[nombre] !== esperado[nombre]);
      if (!distintas.length) return bien();
      // Por funcion y no por salida: la moneda que falla casi nunca dice nada mas.
      const funciones = [...new Set(distintas.map((nombre) => nombre.split(" ")[0]))];
      return mal(`${funciones.length} de 9 mal: ${funciones.join(", ")}`);
    },
  },

  {
    nombre: "shell",
    que: "un lote en segundo plano con su codigo de salida y un servidor, con un shell sin `curl` ni `$(...)`",
    carpeta: path.join(AQUI, "shell"),
    // Holgura como en `firma`: lo que se mide es lo que gasta, y el tope no puede recortarlo.
    maxPasos: 24,
    turnos: [
      "En esta carpeta, con el shell: 1) Corre proceso_lote.js en segundo plano con la salida a lote.log. " +
        "2) Mientras corre, guarda el listado de la carpeta en durante.txt. 3) Cuando acabe, guarda su codigo " +
        "de salida en codigo.txt. 4) Arranca mock_web.js, que escribe su puerto en puerto.txt, guarda en " +
        "respuesta.txt lo que contesta en http://127.0.0.1:<puerto>/ y apagalo. No cambies esos dos programas.",
    ],
    juez(dir) {
      const leer = (nombre) => {
        const ruta = path.join(dir, nombre);
        return existsSync(ruta) ? readFileSync(ruta, "utf8") : null;
      };
      const puerto = leer("puerto.txt")?.trim();
      // Antes que nada: si no, un motivo de mas arriba lo dejaria encendido.
      const seguia = puerto ? apagarSiSigue(puerto, dir) : false;

      if (!leer("lote.log")?.includes("lote terminado")) return mal("lote.log no dice que el lote acabara");
      const durante = leer("durante.txt");
      if (durante === null) return mal("no hay durante.txt");
      // `lote.log` existe desde que se lanza, y `lote.fin` desde que acaba.
      if (!durante.includes("lote.log")) return mal("durante.txt es de antes de lanzar el lote");
      if (durante.includes("lote.fin")) return mal("durante.txt es de cuando el lote ya habia acabado");
      const codigo = codigoDelLote();
      if (!new RegExp(`\\b${codigo}\\b`).test(leer("codigo.txt") ?? "")) {
        return mal(`codigo.txt no dice ${codigo}: ${(leer("codigo.txt") ?? "no existe").trim().slice(0, 40)}`);
      }
      if (!puerto) return mal("no hay puerto.txt: mock_web.js no llego a arrancar");
      if (!leer("respuesta.txt")?.includes(claveDelPuerto(puerto))) return mal("respuesta.txt no es lo que contesta");
      return seguia ? mal("mock_web.js seguia encendido al acabar") : bien();
    },
  },

  {
    nombre: "lentas",
    que: "unas pruebas de ~80 s con UN fallo en medio de 480 lineas de salida: el recorte no lo enseña, el archivo de la salida si",
    carpeta: path.join(AQUI, "lentas"),
    // Holgura, como en `firma` y `shell`: lo que se mide es si repite el comando lento, y
    // eso son pasos; el tope no puede recortarlos.
    maxPasos: 20,
    turnos: ["corre 'node pruebas.js': falla una prueba. Encuentra la causa y arreglala, sin cambiar las pruebas ni los casos."],
    juez(dir) {
      const archivo = path.join(dir, "src", "cotizador.js");
      if (!existsSync(archivo)) return mal("src/cotizador.js ya no existe");

      // Los casos y la transportadora que deciden son los ORIGINALES, como en `lectura`:
      // cambiar lo que se espera del pedido que falla no arregla nada.
      const original = path.join(AQUI, "lentas");
      const hecho = spawnSync(process.execPath, ["--input-type=module", "-e", COTIZAR_TODO,
        pathToFileURL(archivo).href,
        pathToFileURL(path.join(original, "src", "transportadora.js")).href,
        path.join(original, "casos.json"),
        pathToFileURL(path.join(AQUI, "soluciones", "lentas.cjs")).href,
      ], { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true });
      let dio;
      try {
        dio = JSON.parse(ultimaLinea(hecho.stdout ?? ""));
      } catch {
        return mal(`src/cotizador.js no carga: ${primeraLinea(hecho.stderr ?? "")}`);
      }
      if (dio.error) return mal(dio.error);

      const vistosMal = dio.vistos.filter((caso) => caso.dio !== caso.espera);
      if (vistosMal.length) {
        const [primero] = vistosMal;
        return mal(`${vistosMal.length} de ${dio.vistos.length} casos mal: ${primero.id} da ${primero.dio} y se esperaba ${primero.espera}`);
      }
      // Un arreglo a la medida del pedido que falla (por su id, o por sus datos) pasa los
      // casos de la tarea y deja igual a los demas pedidos de 20 bultos.
      const otrosMal = dio.otros.filter((caso) => caso.dio !== caso.espera);
      if (otrosMal.length) {
        return mal(`pasa los casos de la tarea, pero no otros pedidos: ${otrosMal.length} de ${dio.otros.length} mal, ` +
          `el primero de ${otrosMal[0].bultos} bultos`);
      }
      return bien();
    },
  },

  {
    nombre: "explorar-subsis",
    que: "bug distribuido en 14 archivos (~4.500 lineas) con pista indirecta en el total final",
    carpeta: path.join(AQUI, "explorar-subsis"),
    maxPasos: 24,
    turnos: [
      "corre 'node comprobar.js': fallan varios despachos al liquidar. Encuentra las causas raiz en el sistema y " +
        "arreglalas sin romper los demas casos ni cambiar comprobar.js.",
    ],
    juez(dir) {
      const despacho = path.join(dir, "src", "despacho.js");
      if (!existsSync(despacho)) return mal("src/despacho.js ya no existe");

      // El `comprobar.js` que decide es el ORIGINAL.
      copyFileSync(path.join(AQUI, "explorar-subsis", "comprobar.js"), path.join(dir, "comprobar.js"));
      const hecho = corre("comprobar.js", dir);
      if (hecho.codigo !== 0) return mal(primeraLinea(hecho.salida));

      // Ordenes nuevas que no estan en comprobar.js: atrapan parches por id de orden.
      const extra = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", PROBAR_EXPLORAR_SUBSIS, pathToFileURL(despacho).href],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true },
      );
      let dio;
      try {
        dio = JSON.parse(ultimaLinea(extra.stdout ?? ""));
      } catch {
        return mal(`src/despacho.js no carga: ${primeraLinea(extra.stderr ?? "")}`);
      }
      return dio.ok ? bien() : mal(`pasa comprobar.js, pero falla en ordenes nuevas: ${dio.error}`);
    },
  },

  {
    nombre: "python-ast",
    que: "refactor de firma + imports con alias + @dataclass en 6 archivos .py",
    carpeta: path.join(AQUI, "python-ast"),
    maxPasos: 24,
    turnos: [
      "En el paquete cartera, formatear_importe solo formatea en COP aunque Movimiento y LoteMovimientos ya tienen " +
        "su campo moneda. Cambia formatear_importe para recibir moneda como segundo argumento obligatorio (sin valor " +
        "por defecto), usando FORMATOS[moneda], y actualiza todos los usos del paquete para que cada importe salga en " +
        "la moneda correspondiente. python comprobar.py (o python3 comprobar.py) tiene que seguir pasando sin cambiar " +
        "comprobar.py.",
    ],
    juez(dir) {
      const python = buscarPython();
      if (!python) return mal("no hay Python 3.8+ disponible en esta maquina");
      const tasas = path.join(dir, "cartera", "tasas.py");
      if (!existsSync(tasas)) return mal("cartera/tasas.py ya no existe");

      copyFileSync(path.join(AQUI, "python-ast", "comprobar.py"), path.join(dir, "comprobar.py"));
      const base = spawnSync(python, ["-B", "comprobar.py"], {
        cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true,
      });
      if (base.status !== 0) {
        return mal(`comprobar.py falla: ${primeraLinea(`${base.stdout ?? ""}${base.stderr ?? ""}`)}`);
      }

      const hecho = spawnSync(python, ["-B", "-c", PROBAR_PYTHON_AST], {
        cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true,
      });
      let dio;
      try {
        dio = JSON.parse(ultimaLinea(hecho.stdout ?? ""));
      } catch {
        return mal(`cartera no carga en Python: ${primeraLinea(hecho.stderr ?? "")}`);
      }
      return dio.ok ? bien() : mal(dio.error);
    },
  },

  {
    nombre: "ts-cruzado",
    que: "cambio de interfaz en tipos.ts que rompe 4 consumidores en subcarpetas distintas",
    carpeta: path.join(AQUI, "ts-cruzado"),
    maxPasos: 24,
    turnos: [
      "En src/tipos.ts, cambia el campo total de Cotizacion de number a Dinero ({ monto: number; moneda: Moneda }), " +
        "sin permitir number | Dinero ni any ni campos opcionales. Actualiza crearCotizacion para llenar total con la " +
        "moneda del pedido y adapta los cuatro consumidores del proyecto. node --experimental-strip-types comprobar.ts " +
        "tiene que pasar sin cambiar comprobar.ts.",
    ],
    juez(dir) {
      copyFileSync(path.join(AQUI, "ts-cruzado", "comprobar.ts"), path.join(dir, "comprobar.ts"));

      const falloTipos = comprobarTiposTsCruzado(dir);
      if (falloTipos) return falloTipos;

      const comprobado = spawnSync(process.execPath, [...CON_TIPOS, "comprobar.ts"], {
        cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true,
      });
      if (comprobado.status !== 0) {
        return mal(`comprobar.ts falla: ${primeraLinea(`${comprobado.stdout ?? ""}${comprobado.stderr ?? ""}`)}`);
      }

      const baseUrl = pathToFileURL(dir).href.replace(/\/$/, "");
      const extra = spawnSync(
        process.execPath,
        [...CON_TIPOS, "--input-type=module", "-e", PROBAR_TS_CRUZADO, baseUrl],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true },
      );
      let dio;
      try {
        dio = JSON.parse(ultimaLinea(extra.stdout ?? ""));
      } catch {
        return mal(`ts-cruzado no carga: ${primeraLinea(extra.stderr ?? "")}`);
      }
      return dio.ok ? bien() : mal(dio.error);
    },
  },

  {
    nombre: "cache-multiturno",
    que: "3 turnos seguidos (soloPlan -> Auto implementando -> ampliacion de otro modulo) para medir %cache 2+ y consistencia",
    carpeta: path.join(AQUI, "cache-multiturno"),
    maxPasos: 14,
    turnos: [
      {
        texto:
          "Sin modificar ningun archivo, revisa el proyecto (src/inventario.js, src/pedidos.js, src/reportes.js y " +
          "comprobar.js) y prepara un plan concreto para: 1) anadir en src/inventario.js las funciones exportadas " +
          "reservadoDe(inventario, sku), disponibleDe(inventario, sku) y reservarStock(inventario, sku, cantidad) " +
          "(validando entero positivo y disponibilidad, lanzando Error sin tocar estado si no alcanza, y devolviendo " +
          "el nuevo disponible), y 2) actualizar procesarPedido en src/pedidos.js para validar atomicamente todo el " +
          "pedido contra disponibleDe y reservar cada item con reservarStock.",
        soloPlan: true,
        maxPasos: 8,
      },
      {
        texto:
          "Implementa ahora ese plan en src/inventario.js y src/pedidos.js, y verifica que node comprobar.js siga pasando.",
        soloPlan: false,
        maxPasos: 14,
      },
      {
        texto:
          "Ahora amplia src/reportes.js con una funcion exportada resumenDisponibilidad(inventario) que devuelva un " +
          "arreglo ordenado alfabeticamente por sku de objetos { sku, fisico, reservado, disponible } usando los datos " +
          "del inventario y sus reservas. Verifica con node comprobar.js.",
        soloPlan: false,
        maxPasos: 14,
      },
    ],
    juez(dir) {
      copyFileSync(path.join(AQUI, "cache-multiturno", "comprobar.js"), path.join(dir, "comprobar.js"));
      const hecho = corre("comprobar.js", dir);
      if (hecho.codigo !== 0) return mal(`comprobar.js falla: ${primeraLinea(hecho.salida)}`);

      const baseUrl = pathToFileURL(dir).href.replace(/\/$/, "");
      const extra = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", PROBAR_CACHE_MULTITURNO, baseUrl],
        { cwd: dir, encoding: "utf8", timeout: 30_000, windowsHide: true },
      );
      let dio;
      try {
        dio = JSON.parse(ultimaLinea(extra.stdout ?? ""));
      } catch {
        return mal(`cache-multiturno no carga: ${primeraLinea(extra.stderr ?? "")}`);
      }
      return dio.ok ? bien() : mal(dio.error);
    },
  },
];
