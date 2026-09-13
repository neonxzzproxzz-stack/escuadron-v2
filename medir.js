/**
 * El banco: corre la MISMA tarea N veces y dice cuantas veces acierta y en
 * cuantos pasos.
 *
 *   node medir.js            # 3 corridas
 *   node medir.js 10         # 10 corridas
 *
 * Por que existe: una corrida no es una medida. Tres corridas de esta misma
 * tarea dieron 10 pasos, agotarse, y 12 pasos -- con el mismo modelo y el
 * mismo banco. Con esa varianza, atribuirle a un cambio del codigo la
 * diferencia entre 10 y 12 es vender ruido como mejora.
 *
 * Lo que se mide, y por que cada cosa:
 *   - **acerto**: `comprobar.js` del banco pasa DESPUES de que el agente
 *     termine. No lo que el agente dice que hizo: lo que dice el interprete.
 *   - **cerro**: llamo a `terminar` en vez de agotarse. Un turno que acierta y
 *     no cierra deja al usuario sin resumen y sin saber que paso.
 *   - **pasos**: lo que costo. Solo se compara entre corridas que acertaron.
 *   - **toco**: cuantos archivos cambio. Mas de uno en esta tarea es que se
 *     fue por las ramas.
 *
 * NO es una prueba determinista: gasta llamadas al API. Vive fuera de `npm
 * test` a proposito.
 */

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Caja } from "./dist/caja.js";
import { Conversacion } from "./dist/bucle.js";
import { crearPedir } from "./dist/modelo.js";
import { Puntos } from "./dist/puntos.js";

/**
 * Los puntos de retorno del banco, en un temporal. Se mide con la red puesta
 * porque la CLI la pone: un banco que mide otra configuracion que la que usa la
 * gente mide otra cosa. Y en un temporal para no llenar los datos de la
 * aplicacion con puntos de una carpeta que se restaura en cada corrida.
 */
const ALMACENES = mkdtempSync(path.join(tmpdir(), "escuadron-banco-puntos-"));

const BANCO = path.resolve("banco-lectura");
/**
 * La copia prístina vive FUERA de la carpeta de trabajo, a proposito.
 *
 * Estuvo dentro (`banco-lectura/.original/`) durante las primeras 5 corridas y
 * eso contamino la medida: `.original` no esta en las carpetas ignoradas, asi
 * que el agente veia 7 archivos en vez de 6 y `buscar precioFinal` le devolvia
 * coincidencias de una copia que no habia que tocar. Un banco tiene que
 * ensenar exactamente lo que ensenaria un proyecto de verdad.
 */
const ORIGINAL = path.resolve("banco", "carrito-original.js");
const OBJETIVO = path.join(BANCO, "src", "carrito.js");

/**
 * `dist/` tiene que ser mas nuevo que `src/`, y se comprueba.
 *
 * Es la trampa mas facil de este repo: `npm test` lee el fuente y esto lee
 * `dist/`. Editas `src/`, corres el banco, y mides el codigo VIEJO sin
 * enterarte -- no falla, miente. La regla va en codigo y no en el README por
 * lo mismo de siempre: un aviso escrito solo funciona si alguien lo lee.
 */
function distAlDia() {
  const masNuevo = (carpeta) => {
    let cuando = 0;
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const completa = path.join(carpeta, entrada.name);
      cuando = Math.max(cuando, entrada.isDirectory()
        ? masNuevo(completa)
        : statSync(completa).mtimeMs);
    }
    return cuando;
  };
  if (!existsSync("dist")) return "no existe `dist/`";
  return masNuevo("src") > masNuevo("dist") ? "`src/` es mas nuevo que `dist/`" : null;
}
const TAREA =
  "corre 'node comprobar.js': esta fallando. Encuentra la causa y arreglala sin romper lo demas.";
const MAX_PASOS = 14;

/** Deja el banco exactamente como estaba. Sin esto, la corrida 2 empieza arreglada. */
function reiniciar() {
  copyFileSync(ORIGINAL, OBJETIVO);
}

/** Lo que dice el interprete, no lo que dice el agente. */
function acierta() {
  try {
    execFileSync(process.execPath, ["comprobar.js"], { cwd: BANCO, stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function clave() {
  const env = path.resolve("..", "escuadron", ".env");
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  if (!existsSync(env)) return null;
  const linea = readFileSync(env, "utf8").split(/\r?\n/).find((l) => l.startsWith("NVIDIA_API_KEY_MUSE="));
  return linea ? linea.slice("NVIDIA_API_KEY_MUSE=".length).trim() : null;
}

async function unaCorrida(pedir) {
  reiniciar();
  const caja = new Caja(BANCO);
  const conversacion = new Conversacion(caja, pedir, "banco", new Puntos(BANCO, { almacenes: ALMACENES }));
  const eventos = [];

  const arranque = Date.now();
  const resumen = await conversacion.turno(TAREA, {
    maxPasos: MAX_PASOS,
    alEvento: (e) => eventos.push(e),
  });
  const segundos = (Date.now() - arranque) / 1000;

  const cierre = eventos.find((e) => e.tipo === "fin" || e.tipo === "error");
  const herramientas = eventos.filter((e) => e.tipo === "herramienta").map((e) => e.nombre);
  return {
    acerto: acierta(),
    cerro: resumen !== null,
    pasos: cierre?.pasosUsados ?? MAX_PASOS,
    toco: (cierre?.tocados ?? []).length,
    segundos,
    herramientas,
    // El motivo va en la fila. Sin el, un 403 del proveedor ("verifica tu
    // correo") salia como "acerto NO, cerro NO, 14 pasos": parecia que el
    // agente no sabe, y no habia llegado a hablar con ningun modelo.
    ...(cierre?.tipo === "error" ? { fallo: cierre.texto.slice(0, 90) } : {}),
  };
}

async function main() {
  const veces = Number(process.argv[2] ?? 3);

  const viejo = distAlDia();
  if (viejo) {
    console.error(`\n  No mido con el codigo viejo: ${viejo}.\n  Corre \`npm run construir\` primero.\n`);
    return 2;
  }

  const apiKey = clave();
  if (!apiKey) {
    console.error("Falta la clave: pon OPENAI_API_KEY en el entorno.");
    return 1;
  }
  const modelo = process.env.ESCUADRON_MODELO ?? "nvidia/nemotron-3-super-120b-a12b";
  const baseURL = process.env.OPENAI_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
  const pedir = crearPedir({ apiKey, modelo, baseURL });

  // La configuracion va en la cabecera de la tabla: una tabla que se copia al
  // handoff sin decir con que se saco no se puede comparar con la siguiente.
  // El modelo sobre todo: esto NO lee el `.env` (la CLI si), asi que una
  // configuracion puesta solo ahi mediria el modelo por defecto sin avisar.
  const indice = process.env.ESCUADRON_SIN_INDICE === "1" ? "APAGADO (ESCUADRON_SIN_INDICE=1)" : "encendido";
  console.log(`\n  Banco: ${veces} corridas de la misma tarea, tope ${MAX_PASOS} pasos, indice ${indice}`);
  console.log(`  modelo: ${modelo}  ·  ${baseURL}\n`);
  console.log("  #   acerto  cerro   pasos  toco   seg");
  console.log("  ─────────────────────────────────────");

  const corridas = [];
  for (let i = 1; i <= veces; i++) {
    let r;
    try {
      r = await unaCorrida(pedir);
    } catch (error) {
      r = { acerto: false, cerro: false, pasos: MAX_PASOS, toco: 0, segundos: 0,
            herramientas: [], fallo: String(error.message).slice(0, 60) };
    }
    corridas.push(r);
    console.log(
      `  ${String(i).padEnd(4)}${(r.acerto ? "si" : "NO").padEnd(8)}` +
      `${(r.cerro ? "si" : "NO").padEnd(8)}${String(r.pasos).padEnd(7)}` +
      `${String(r.toco).padEnd(7)}${r.segundos.toFixed(0)}` +
      (r.fallo ? `   (${r.fallo})` : ""),
    );
  }

  const aciertos = corridas.filter((r) => r.acerto);
  const pasos = aciertos.map((r) => r.pasos).sort((a, b) => a - b);
  console.log("  ─────────────────────────────────────");
  console.log(`\n  acierta: ${aciertos.length}/${veces}` +
    `   cierra: ${corridas.filter((r) => r.cerro).length}/${veces}`);
  if (pasos.length) {
    const media = pasos.reduce((a, b) => a + b, 0) / pasos.length;
    console.log(`  pasos de las que aciertan: ${pasos.join(", ")}` +
      `  (mediana ${pasos[Math.floor(pasos.length / 2)]}, media ${media.toFixed(1)})`);
  }
  // Que herramientas usa, para ver si el indice y el agrupado se usan de verdad.
  const cuenta = {};
  for (const r of corridas) for (const h of r.herramientas) cuenta[h] = (cuenta[h] ?? 0) + 1;
  console.log(`  herramientas: ${Object.entries(cuenta).sort((a, b) => b[1] - a[1])
    .map(([n, c]) => `${n}×${c}`).join("  ")}\n`);

  reiniciar();
  rmSync(ALMACENES, { recursive: true, force: true, maxRetries: 3 });
  return aciertos.length === veces ? 0 : 1;
}

// `exitCode` y no `process.exit()`: en Node 24 sobre Windows, salir a pelo justo
// despues de una llamada HTTP revienta en libuv y el codigo sale 127 en vez de 1
// [medido, 12-09-2026: 5 de 5]. Ver el mismo comentario en `src/cli.ts`.
main().then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 1; });
