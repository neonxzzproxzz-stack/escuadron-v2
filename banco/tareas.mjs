/**
 * Las tareas del banco y sus jueces.
 *
 * Varias y no una: [medido] 5/5 en una sola tarea no decia nada de la siguiente
 * (handoff §8.4). Cada una mide una cosa distinta, sacada de la skill
 * `agente-herramientas` (probar-sin-quemar-api.md, "El banco de tareas"):
 *
 *   lectura  -> orientarse: un fallo en un archivo que no se nombra
 *   edicion  -> editar con precision: una linea en un archivo de 40 KB
 *   turnos   -> recordar: el segundo mensaje no nombra el archivo
 *   firma    -> cambiar una firma con usos que buscar el nombre no enseña
 *   shell    -> segundo plano, un servidor y lo que `correr` no tiene (`curl`, `$(...)`)
 *   lentas   -> ir a la salida guardada de un comando lento en vez de repetirlo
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

const AQUI = path.dirname(fileURLToPath(import.meta.url));

const bien = () => ({ acerto: true, motivo: "" });
const mal = (motivo) => ({ acerto: false, motivo });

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
];
