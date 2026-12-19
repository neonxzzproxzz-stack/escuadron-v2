/**
 * El banco: corre las tareas de `banco/tareas.mjs` N veces cada una y dice
 * cuantas veces acierta y en cuantos pasos.
 *
 *   node medir.js                 # 3 corridas de cada tarea
 *   node medir.js 5               # 5 de cada una
 *   node medir.js 5 edicion       # 5 solo de `edicion` (se pueden poner varias)
 *
 * Por que existe: una corrida no es una medida. La misma tarea dio 8, 9, 11, 12
 * y 12 pasos con el mismo modelo y el mismo codigo. Y por que varias tareas:
 * [medido] 5/5 en una sola no decia nada de la siguiente (handoff §8.4).
 *
 * Lo que se mide, y por que cada cosa:
 *   - **acerto**: lo decide el juez de la tarea, un programa, DESPUES de que el
 *     agente termine. No lo que el agente dice que hizo.
 *   - **cerro**: llamo a `terminar` en todos los turnos en vez de agotarse.
 *   - **pasos**: lo que costo, sumando los turnos. Solo se compara entre las
 *     corridas que aciertan.
 *   - **toco**: cuantos archivos cambio. Mas de los necesarios es irse por las ramas.
 *   - **lotes**: respuestas con dos o mas herramientas a la vez. Contesta si el
 *     modelo agrupa de verdad, que el total de herramientas no dice.
 *
 * Cada corrida lleva su MARCA al principio del mensaje de sistema (`conMarca`), y
 * por eso son corridas independientes: sin ella, las 5 de una tarea empezaban por
 * el mismo mensaje, y una entrada corrupta en la cache del proveedor las tumbaba
 * todas a la vez (ver `conMarca`).
 *
 * Cada corrida trabaja en una COPIA TEMPORAL de la tarea y la borra al acabar.
 * Antes el banco escribia en `banco-lectura/`, dentro del repo, y solo
 * restauraba `carrito.js`: un archivo que el agente creara en la corrida 2
 * seguia ahi en la 3, y un `git add -A` a mitad de banco se llevaba un
 * `carrito.js` a medio arreglar.
 *
 * NO es una prueba determinista: gasta llamadas al API. Vive fuera de `npm
 * test` a proposito. Los jueces si se prueban sin API: `pruebas/tareas.test.ts`.
 */

import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Caja } from "./dist/caja.js";
import { Conversacion } from "./dist/bucle.js";
import { crearPedir } from "./dist/modelo.js";
import { fuenteDeOficio, leerOficio } from "./dist/oficio/oficio.js";
import { Puntos } from "./dist/puntos.js";
import { lineaDelTope, topeDeSalida } from "./dist/topes.js";
import { TAREAS } from "./banco/tareas.mjs";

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

function clave() {
  const env = path.resolve("..", "escuadron", ".env");
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  if (!existsSync(env)) return null;
  const linea = readFileSync(env, "utf8").split(/\r?\n/).find((l) => l.startsWith("NVIDIA_API_KEY_MUSE="));
  return linea ? linea.slice("NVIDIA_API_KEY_MUSE=".length).trim() : null;
}

/** La mediana de arriba con un numero par de datos, como en las tablas viejas. */
function mediana(numeros) {
  if (!numeros.length) return null;
  const orden = [...numeros].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
}

/**
 * `pedir`, con una marca distinta por corrida al principio del mensaje de sistema.
 * Solo en lo que se manda: el historial de la conversacion no la lleva.
 *
 * [medido, 12-11-2026, Nemotron 3 Ultra por NVIDIA, cortando tras el primer paso y
 * alternando a la misma hora] El mensaje de `edicion` sin la frase de la zona salia
 * basura (2 de 2: «\n�- ( Equation», «不\n情報…») y con ella trabajaba (2 de 2); el
 * mismo sin zona con una marca aleatoria delante, 2 de 2 bien, y sin marca, 2 de 2
 * basura. Esa tarde, las 5 corridas de una tanda caian juntas (`edicion` sin zona,
 * 0/5; `firma` con zona, la mayoria), cada una con el mismo principio que las demas.
 * [SUPUESTO: una entrada corrupta en la cache de prefijos del proveedor; no se ve
 * por dentro.] Con la marca, una entrada asi solo puede tumbar una corrida, y las
 * dos condiciones de una A/B llevan el mismo tipo de marca.
 */
function conMarca(pedir) {
  const marca = `[corrida ${randomBytes(4).toString("hex")}]\n`;
  return (mensajes, contexto) => {
    const [primero, ...resto] = mensajes;
    if (primero?.role !== "system") return pedir(mensajes, contexto);
    return pedir([{ ...primero, content: marca + primero.content }, ...resto], contexto);
  };
}

async function unaCorrida(tarea, pedir, almacenes, oficio) {
  const dir = mkdtempSync(path.join(tmpdir(), `escuadron-banco-${tarea.nombre}-`));
  cpSync(tarea.carpeta, dir, { recursive: true });
  const eventos = [];
  const arranque = Date.now();
  let cerro = true;
  const caja = new Caja(dir);
  try {
    // Con red, como la CLI: un banco que mide otra configuracion que la que
    // usa la gente mide otra cosa.
    const conversacion = new Conversacion(caja, conMarca(pedir), "banco", new Puntos(dir, { almacenes }), oficio);
    for (const [indice, texto] of tarea.turnos.entries()) {
      const resumen = await conversacion.turno(texto, {
        maxPasos: tarea.maxPasos,
        alEvento: (evento) => eventos.push({ ...evento, turno: indice }),
      });
      // Un turno que no cierra deja el encargo a medias: seguir con el
      // siguiente mediria otra cosa.
      if (resumen === null) {
        cerro = false;
        break;
      }
    }
    const segundos = (Date.now() - arranque) / 1000;
    // Lo que dejo con `&`, muerto ANTES del juez: si no, el juez ve un archivo que
    // el trabajo sigue cambiando, y su CPU cuenta en los segundos de las corridas
    // siguientes. Si ni muerto acaba, la fila lo dice: esa corrida no es limpia.
    const vivos = await caja.pararSegundoPlano();

    const cierres = eventos.filter((e) => e.tipo === "fin" || e.tipo === "error");
    const herramientas = eventos.filter((e) => e.tipo === "herramienta");
    const porRespuesta = new Map();
    for (const h of herramientas) {
      const clave = `${h.turno}:${h.paso}`;
      porRespuesta.set(clave, (porRespuesta.get(clave) ?? 0) + 1);
    }
    // El motivo va en la fila. Sin el, un 403 del proveedor salia como un
    // agente que no sabe, y no habia llegado a hablar con ningun modelo.
    const falloDelApi = cierres.find((e) => e.tipo === "error" && !e.texto.startsWith("Se agotaron"));
    // Lo que costo en tokens. `null` no es cero: es que el proveedor no lo
    // dijo, y eso sale como `-` en la tabla en vez de como un 0 que parece
    // medido. Si algun cierre lo trae y otro no, queda marcado como parcial.
    const conUso = cierres.filter((e) => e.uso);
    const tokens = conUso.length ? conUso.reduce((suma, e) => suma + e.uso.total, 0) : null;
    const parcialUso = conUso.length > 0 && (conUso.length < cierres.length || conUso.some((e) => e.uso.parcial));
    // %cache solo si el proveedor reporta `cacheados`; un hueco sigue siendo `-`, nunca 0%.
    const conCache = conUso.filter((e) => typeof e.uso.cacheados === "number");
    const entradaTotal = conUso.reduce((suma, e) => suma + e.uso.entrada, 0);
    const cacheadosTotal = conCache.reduce((suma, e) => suma + e.uso.cacheados, 0);
    const pctCache = conCache.length > 0 && entradaTotal > 0 ? Math.round((cacheadosTotal / entradaTotal) * 100) : null;

    const veredicto = tarea.juez(dir);
    // La tabla dice cuanto costo; que hizo y que leyo el modelo, solo los eventos.
    if (process.env.ESCUADRON_TRAZAS) {
      mkdirSync(process.env.ESCUADRON_TRAZAS, { recursive: true });
      writeFileSync(path.join(process.env.ESCUADRON_TRAZAS, `${tarea.nombre}-${arranque}.json`),
        JSON.stringify({ tarea: tarea.nombre, cerro, segundos, veredicto, eventos }));
    }
    return {
      tokens,
      parcialUso,
      pctCache,
      acerto: veredicto.acerto,
      cerro,
      pasos: cierres.reduce((suma, e) => suma + (e.pasosUsados ?? tarea.maxPasos), 0),
      toco: new Set(cierres.flatMap((e) => e.tocados ?? [])).size,
      lotes: [...porRespuesta.values()].filter((n) => n >= 2).length,
      segundos,
      herramientas: herramientas.map((h) => h.nombre),
      motivo: vivos.length
        ? `SIGUIO VIVO tras pararlo: ${vivos.join("; ")}`.slice(0, 90)
        : falloDelApi ? falloDelApi.texto.slice(0, 90) : veredicto.motivo.slice(0, 90),
    };
  } finally {
    // Tambien si acabo por un error: lo de `&` muerto y esperado, y despues el borrado con
    // reintentos, como en `correrEnCopia`: en Windows no se borra una carpeta con un proceso dentro.
    await caja.pararSegundoPlano();
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }).catch(() => {});
  }
}

async function main() {
  const args = process.argv.slice(2);
  const veces = Number(args.find((a) => /^\d+$/.test(a)) ?? 3);
  const pedidas = args.filter((a) => !/^\d+$/.test(a));
  const desconocidas = pedidas.filter((n) => !TAREAS.some((t) => t.nombre === n));
  if (desconocidas.length) {
    console.error(`\n  No hay tarea '${desconocidas.join("', '")}'. Las que hay: ${TAREAS.map((t) => t.nombre).join(", ")}.\n`);
    return 2;
  }
  const tareas = pedidas.length ? TAREAS.filter((t) => pedidas.includes(t.nombre)) : TAREAS;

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
  // El de referencia, como en `afinar.js`: `nemotron-3-super` da 404 [medido, 30-10-2026, y
  // otra vez el 12-11: sin ESCUADRON_MODELO, la fila salia con el 404 y sin hablar con nadie].
  const modelo = process.env.ESCUADRON_MODELO ?? "nvidia/nemotron-3-ultra-550b-a55b";
  const baseURL = process.env.OPENAI_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
  // El tope de salida de ese modelo, como en la CLI: `ESCUADRON_MAX_TOKENS` o
  // `topes.json`, y sin nada el de siempre. Va en la cabecera, abajo.
  const tope = topeDeSalida({ modelo, baseURL });
  for (const aviso of tope.avisos) console.log(`\n  ! ${aviso}`);
  const pedir = crearPedir({ apiKey, modelo, baseURL, maxTokens: tope.maxTokens, comoBajarElTope: tope.comoBajarlo });
  // Los puntos de retorno del banco, en un temporal: no se llenan los datos de
  // la aplicacion con puntos de carpetas que se borran al acabar cada corrida.
  const almacenes = mkdtempSync(path.join(tmpdir(), "escuadron-banco-puntos-"));

  // La configuracion va en la cabecera: una tabla que se copia al handoff sin
  // decir con que se saco no se puede comparar con la siguiente. El modelo sobre
  // todo: esto NO lee el `.env` (la CLI si).
  const indice = process.env.ESCUADRON_SIN_INDICE === "1" ? "APAGADO (ESCUADRON_SIN_INDICE=1)" : "encendido";
  console.log(`\n  Banco: ${tareas.map((t) => t.nombre).join(", ")}, ${veces} corridas de cada una, indice ${indice}`);
  console.log(`  modelo: ${modelo}  ·  ${baseURL}`);
  // Sale en la cabecera por lo mismo que el modelo: con otro oficio es otra tabla. El
  // banco se presenta como "banco" al modelo, asi que la fuente se pide con el suyo.
  const fuente = fuenteDeOficio();
  const oficio = () => fuente(modelo);
  const guardado = leerOficio(modelo);
  console.log(`  oficio: ${process.env.ESCUADRON_SIN_OFICIO === "1" ? "APAGADO (ESCUADRON_SIN_OFICIO=1)" : "guardado" in guardado ? `version ${guardado.guardado.version}` : "ninguno"}`);
  // Lo mismo: sin `ver_codigo` ni los errores tras editar es otro agente, y otra tabla.
  const sinVision = process.env.ESCUADRON_SIN_VISION === "1";
  const sinAviso = process.env.ESCUADRON_SIN_AVISO === "1";
  console.log(`  ver_codigo: ${sinVision ? "APAGADO (ESCUADRON_SIN_VISION=1)" : "encendido"}  ·  errores tras editar: ${sinVision ? "APAGADOS (ESCUADRON_SIN_VISION=1)" : sinAviso ? "APAGADOS (ESCUADRON_SIN_AVISO=1)" : "encendidos"}`);
  // Y sin la zona tras editar, el resultado de `editar_archivo` es otro: otra tabla.
  console.log(`  zona tras editar: ${process.env.ESCUADRON_SIN_ZONA === "1" ? "APAGADA (ESCUADRON_SIN_ZONA=1)" : "encendida"}`);
  // Fase 2 (contexto, auto-compactacion y estancamiento): medible A/B con toggles.
  const compactar = process.env.ESCUADRON_SIN_COMPACTAR === "1" ? "APAGADA (ESCUADRON_SIN_COMPACTAR=1)" : "encendida";
  const estancamiento = process.env.ESCUADRON_SIN_ESTANCAMIENTO === "1" ? "APAGADO (ESCUADRON_SIN_ESTANCAMIENTO=1)" : "encendido";
  const contexto = process.env.ESCUADRON_CONTEXTO ? `${process.env.ESCUADRON_CONTEXTO} tokens (ESCUADRON_CONTEXTO)` : "auto";
  console.log(`  compactar: ${compactar}  ·  estancamiento: ${estancamiento}  ·  contexto: ${contexto}`);
  // Fase 3 (explorar, memoria, leer_url, verificacion git): medible A/B con toggles.
  const explorar = process.env.ESCUADRON_SIN_EXPLORAR === "1" ? "APAGADO (ESCUADRON_SIN_EXPLORAR=1)" : "encendido";
  const memoria = process.env.ESCUADRON_SIN_MEMORIA === "1" ? "APAGADA (ESCUADRON_SIN_MEMORIA=1)" : "encendida";
  const web = process.env.ESCUADRON_SIN_WEB === "1" ? "APAGADA (ESCUADRON_SIN_WEB=1)" : "encendida";
  console.log(`  explorar: ${explorar}  ·  memoria: ${memoria}  ·  leer_url: ${web}`);
  // Las tablas de antes del 12-11 van sin marca: sus corridas no eran independientes.
  console.log("  marca por corrida: si (corridas independientes de la cache del proveedor)");
  // Con otro tope es otra tabla: caben otros archivos en una llamada, y se espera
  // otro silencio. Las de antes del 13-11 son todas con el de por defecto.
  console.log(`  ${lineaDelTope(tope)}`);

  const resumen = [];
  for (const tarea of tareas) {
    console.log(`\n  == ${tarea.nombre}: ${tarea.que}`);
    console.log(`     ${tarea.turnos.length} turno(s), tope ${tarea.maxPasos} pasos por turno\n`);
    console.log("  #   acerto  cerro   pasos  toco   lotes  seg    tokens      %cache");
    console.log("  ──────────────────────────────────────────────────────────────────");

    const corridas = [];
    for (let i = 1; i <= veces; i++) {
      let r;
      try {
        r = await unaCorrida(tarea, pedir, almacenes, oficio);
      } catch (error) {
        r = { acerto: false, cerro: false, pasos: tarea.maxPasos * tarea.turnos.length, toco: 0, lotes: 0,
              segundos: 0, herramientas: [], tokens: null, parcialUso: false, pctCache: null,
              motivo: String(error.message).slice(0, 90) };
      }
      corridas.push(r);
      const textoTokens = r.tokens === null ? "-" : r.tokens.toLocaleString("es") + (r.parcialUso ? "*" : "");
      const textoCache = r.pctCache === null ? "-" : `${r.pctCache}%`;
      console.log(
        `  ${String(i).padEnd(4)}${(r.acerto ? "si" : "NO").padEnd(8)}${(r.cerro ? "si" : "NO").padEnd(8)}` +
        `${String(r.pasos).padEnd(7)}${String(r.toco).padEnd(7)}${String(r.lotes).padEnd(7)}` +
        `${r.segundos.toFixed(0).padEnd(7)}${textoTokens.padEnd(12)}${textoCache}` +
        (!r.acerto && r.motivo ? `   (${r.motivo})` : ""),
      );
    }

    const aciertos = corridas.filter((r) => r.acerto);
    const pasos = aciertos.map((r) => r.pasos).sort((a, b) => a - b);
    const cierran = corridas.filter((r) => r.cerro).length;
    console.log("  ────────────────────────────────────────────");
    console.log(`  acierta: ${aciertos.length}/${veces}   cierra: ${cierran}/${veces}` +
      (pasos.length ? `   pasos de las que aciertan: ${pasos.join(", ")} (mediana ${mediana(pasos)})` : ""));
    const cuenta = {};
    for (const r of corridas) for (const h of r.herramientas) cuenta[h] = (cuenta[h] ?? 0) + 1;
    console.log(`  herramientas: ${Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(([n, c]) => `${n}×${c}`).join("  ")}`);

    resumen.push({
      nombre: tarea.nombre,
      aciertos: aciertos.length,
      cierran,
      pasos: mediana(pasos),
      segundos: mediana(corridas.map((r) => Math.round(r.segundos))),
      lotes: corridas.reduce((suma, r) => suma + r.lotes, 0),
      tokens: mediana(corridas.filter((r) => r.tokens !== null).map((r) => r.tokens)),
      parcialUso: corridas.some((r) => r.parcialUso),
      pctCache: mediana(corridas.filter((r) => r.pctCache !== null).map((r) => r.pctCache)),
    });
  }

  console.log("\n  == resumen\n");
  console.log("  tarea      acierta  cierra   pasos(med)  seg(med)  lotes  tokens(med)  %cache");
  for (const r of resumen) {
    const textoTokens = r.tokens === null ? "-" : r.tokens.toLocaleString("es") + (r.parcialUso ? "*" : "");
    const textoCache = r.pctCache === null ? "-" : `${r.pctCache}%`;
    console.log(`  ${r.nombre.padEnd(11)}${`${r.aciertos}/${veces}`.padEnd(9)}${`${r.cierran}/${veces}`.padEnd(9)}` +
      `${String(r.pasos ?? "-").padEnd(12)}${String(r.segundos ?? "-").padEnd(10)}${String(r.lotes).padEnd(7)}` +
      `${textoTokens.padEnd(13)}${textoCache}`);
  }
  // La estrella no se explica sola, y una tabla que se copia al handoff tiene
  // que poder leerse sin el codigo al lado.
  if (resumen.some((r) => r.parcialUso)) {
    console.log("\n  * el total de tokens esta INCOMPLETO: algun paso no lo informo el proveedor");
  }
  if (resumen.every((r) => r.tokens === null)) {
    console.log("\n  (sin tokens: este proveedor no manda `usage`. No se estiman.)");
  }
  const total = resumen.reduce((suma, r) => suma + r.aciertos, 0);
  console.log(`\n  total: ${total}/${veces * tareas.length} aciertan\n`);

  rmSync(almacenes, { recursive: true, force: true, maxRetries: 3 });
  return total === veces * tareas.length ? 0 : 1;
}

// `exitCode` y no `process.exit()`: en Node 24 sobre Windows, salir a pelo justo
// despues de una llamada HTTP revienta en libuv y el codigo sale 127 en vez de 1
// [medido, 12-09-2026: 5 de 5]. Ver el mismo comentario en `src/cli.ts`.
main().then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 1; });
