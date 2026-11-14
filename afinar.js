/**
 * Afinar: el agente mejora su oficio con una tarea del banco. La logica vive en
 * `src/oficio/`, con sus pruebas; esto solo lo conecta con el proveedor de verdad.
 *
 *   node afinar.js lectura --control edicion     # adopta si mejora, con N=5
 *   node afinar.js lectura --n 1                 # ensayo: prueba el ciclo y no adopta
 *   node afinar.js --ver                         # el oficio de este modelo y lo intentado
 *   node afinar.js --olvidar                     # vuelve al agente de fabrica
 *
 * SI gasta API, como `medir.js`: unas 4 + 2N corridas de la tarea, 2N por control y
 * hasta 7 peticiones al que propone. Con NVIDIA no se cobra, pero el cupo no se sabe.
 * El modelo y la clave salen igual que en `medir.js`.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { crearPedir } from "./dist/modelo.js";
import { afinar, enPalabras, resumir } from "./dist/oficio/afinar.js";
import { correrEnCopia, paraAfinar } from "./dist/oficio/corrida.js";
import { caracteres, guardarOficio, leerIntentos, leerOficio, olvidarOficio, registrarIntento, textoParaElSistema } from "./dist/oficio/oficio.js";
import { lineaDelTope, topeDeSalida } from "./dist/topes.js";
import { TAREAS } from "./banco/tareas.mjs";

function distAlDia() {
  const masNuevo = (carpeta) => {
    let cuando = 0;
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const completa = path.join(carpeta, entrada.name);
      cuando = Math.max(cuando, entrada.isDirectory() ? masNuevo(completa) : statSync(completa).mtimeMs);
    }
    return cuando;
  };
  if (!existsSync("dist")) return "no existe `dist/`";
  return masNuevo("src") > masNuevo("dist") ? "`src/` es mas nuevo que `dist/`" : null;
}

function clave() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  const env = path.resolve("..", "escuadron", ".env");
  if (!existsSync(env)) return null;
  const linea = readFileSync(env, "utf8").split(/\r?\n/).find((l) => l.startsWith("NVIDIA_API_KEY_MUSE="));
  return linea ? linea.slice("NVIDIA_API_KEY_MUSE=".length).trim() : null;
}

function ver(modelo) {
  const leido = leerOficio(modelo);
  console.log(`\n  Modelo: ${modelo}`);
  if ("roto" in leido) console.log(`  El oficio guardado esta roto: ${leido.roto}`);
  else if ("nada" in leido) console.log("  Sin oficio: el agente de fabrica.");
  else {
    console.log(`  Oficio: version ${leido.guardado.version}, ${caracteres(leido.guardado.oficio)} caracteres, adoptado ${leido.guardado.adoptado}`);
    console.log(textoParaElSistema(leido.guardado.oficio));
  }
  const intentos = leerIntentos(modelo, 20);
  console.log(`\n  Intentos: ${intentos.length}`);
  for (const i of intentos) console.log(`  ${i.id}  ${i.tarea.padEnd(9)} ${i.decision.padEnd(13)} ${i.motivo}`);
  console.log();
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      n: { type: "string" },
      control: { type: "string", multiple: true },
      ver: { type: "boolean" },
      olvidar: { type: "boolean" },
    },
  });
  // El de referencia del banco: `nemotron-3-super` da 404 y `glm-5.3`, 410 [medido, 30-10-2026].
  const modelo = process.env.ESCUADRON_MODELO ?? "nvidia/nemotron-3-ultra-550b-a55b";
  const baseURL = process.env.OPENAI_BASE_URL ?? "https://integrate.api.nvidia.com/v1";
  if (values.ver) {
    ver(modelo);
    return 0;
  }
  if (values.olvidar) {
    console.log(olvidarOficio(modelo) ? `\n  Olvidado: ${modelo} vuelve al agente de fabrica.\n` : `\n  ${modelo} no tenia oficio.\n`);
    return 0;
  }

  const n = Number(values.n ?? 5);
  const nombreDeLaTarea = positionals[0];
  const nombres = TAREAS.map((t) => t.nombre).join(", ");
  const buscar = (nombre) => TAREAS.find((t) => t.nombre === nombre);
  const tarea = buscar(nombreDeLaTarea);
  if (!tarea) {
    console.error(`\n  Dime que tarea: node afinar.js <tarea>. Las que hay: ${nombres}.\n`);
    return 2;
  }
  if (!Number.isInteger(n) || n < 1) {
    console.error(`\n  --n tiene que ser un entero mayor que 0 (llego '${values.n}').\n`);
    return 2;
  }
  const controles = (values.control ?? []).map(buscar);
  if (controles.some((c) => !c)) {
    console.error(`\n  No conozco ese control. Las que hay: ${nombres}.\n`);
    return 2;
  }
  const viejo = distAlDia();
  if (viejo) {
    console.error(`\n  No afino con el codigo viejo: ${viejo}.\n  Corre \`npm run construir\` primero.\n`);
    return 2;
  }
  const apiKey = clave();
  if (!apiKey) {
    console.error("Falta la clave: pon OPENAI_API_KEY en el entorno.");
    return 1;
  }

  const lectura = leerOficio(modelo);
  if ("roto" in lectura) console.log(`\n  El oficio guardado esta roto y se ignora: ${lectura.roto}`);
  const oficioActual = "guardado" in lectura ? lectura.guardado.oficio : null;
  // El tope de salida de ese modelo, como en `medir.js`: el mismo para los dos.
  const tope = topeDeSalida({ modelo, baseURL });
  for (const aviso of tope.avisos) console.log(`\n  ! ${aviso}`);
  const pedir = crearPedir({ apiKey, modelo, baseURL, maxTokens: tope.maxTokens, comoBajarElTope: tope.comoBajarlo });
  const pedirSinHerramientas = crearPedir({
    apiKey,
    modelo,
    baseURL,
    sinHerramientas: true,
    maxTokens: tope.maxTokens,
    comoBajarElTope: tope.comoBajarlo,
  });
  const almacenes = mkdtempSync(path.join(tmpdir(), "escuadron-afinar-puntos-"));
  const delBanco = new Map(TAREAS.map((t) => [t.nombre, t]));

  console.log(`\n  Afinar: ${tarea.nombre}, N=${n}${controles.length ? `, control ${controles.map((c) => c.nombre).join(", ")}` : ""}`);
  console.log(`  modelo: ${modelo}  ·  ${baseURL}`);
  console.log(`  oficio de partida: ${"guardado" in lectura ? `version ${lectura.guardado.version}` : "ninguno"}`);
  console.log(`  ver_codigo y errores tras editar: ${process.env.ESCUADRON_SIN_VISION === "1" ? "APAGADOS (ESCUADRON_SIN_VISION=1)" : "encendidos"}`);
  // Como en `medir.js`: con otro tope, otras medidas.
  console.log(`  ${lineaDelTope(tope)}\n`);

  try {
    const resultado = await afinar(
      {
        tarea: paraAfinar(tarea),
        controles: controles.map(paraAfinar),
        n,
        oficioActual,
        intentos: leerIntentos(modelo),
      },
      {
        correr: (t, oficio, etiqueta) => correrEnCopia(delBanco.get(t.nombre), { pedir, modelo, oficio, etiqueta, almacenes }),
        pedirAlMejorador: async (mensajes) => (await pedirSinHerramientas(mensajes, { paso: 1, alEvento: () => {} })).texto,
        decir: (linea) => console.log(`  ${linea}`),
      },
    );

    registrarIntento({
      modelo,
      tarea: tarea.nombre,
      decision: resultado.decision,
      motivo: resultado.motivo,
      oficio: resultado.candidato,
      notas: resultado.notas,
      leccion: resultado.leccion,
    });
    console.log(`\n  == ${resultado.decision.toUpperCase()}: ${resultado.motivo}`);
    for (const m of resultado.medidas) {
      console.log(`  ${m.tarea.padEnd(10)} antes: ${enPalabras(resumir(m.base))}`);
      console.log(`  ${" ".repeat(10)} ahora: ${enPalabras(resumir(m.candidato))}`);
    }
    if (resultado.candidato) {
      console.log(`\n  El oficio probado (${caracteres(resultado.candidato)} caracteres):${textoParaElSistema(resultado.candidato)}`);
    }
    if (resultado.decision === "adoptado") {
      const version = guardarOficio(modelo, resultado.candidato);
      console.log(`\n  Adoptado como version ${version}. Para volver atras: node afinar.js --olvidar`);
    }
    if (resultado.leccion) console.log(`\n  Leccion: cuando ${resultado.leccion.cuando}: ${resultado.leccion.leccion}`);
    console.log();
    return resultado.decision === "sin_concluir" ? 1 : 0;
  } finally {
    rmSync(almacenes, { recursive: true, force: true, maxRetries: 3 });
  }
}

// `exitCode` y no `process.exit()`: ver el mismo comentario en `medir.js`.
main().then((c) => { process.exitCode = c; }, (e) => { console.error(e); process.exitCode = 1; });
