/**
 * Las tareas del banco y sus jueces.
 *
 * Tres y no una: [medido] 5/5 en una sola tarea no decia nada de la siguiente
 * (handoff §8.4). Cada una mide una cosa distinta, sacada de la skill
 * `agente-herramientas` (probar-sin-quemar-api.md, "El banco de tareas"):
 *
 *   lectura  -> orientarse: un fallo en un archivo que no se nombra
 *   edicion  -> editar con precision: una linea en un archivo de 40 KB
 *   turnos   -> recordar: el segundo mensaje no nombra el archivo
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
];
