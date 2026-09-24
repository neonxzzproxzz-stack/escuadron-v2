#!/usr/bin/env node
/**
 * La app de escritorio, primera version: el servidor de la ventana y una
 * ventana de Edge en modo app que lo carga.
 *
 *   node dist/app.js --dir trabajo
 *   node dist/app.js --dir trabajo --plan
 *   node dist/app.js --dir trabajo --sin-ventana    (solo el servidor: abre tu la direccion)
 *
 * Edge en modo app es la prueba (decision del usuario, 23-09): Chromium sin
 * barra ni pestanas, ya instalado en Windows. La app final sera Electron, que
 * es tambien Chromium: cargara la misma direccion, y este archivo pasara a ser
 * su proceso principal. Por eso la ventana no sabe nada de Edge.
 *
 * Cerrar la ventana cierra esto (tras una gracia, para que F5 no lo tumbe), y
 * Ctrl+C aqui tambien: en los dos casos se corta el turno que hubiera.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { Conversacion, MAX_PASOS } from "./bucle.js";
import { Caja } from "./caja.js";
import { resolverEjecutable } from "./comando.js";
import { crearPedir } from "./modelo.js";
import { Puntos } from "./puntos.js";
import { arrancarServidor } from "./servidor.js";
import { Sesion } from "./sesion.js";

const aqui = path.dirname(fileURLToPath(import.meta.url));

/**
 * Edge viene con Windows 10 y 11, pero no siempre en el mismo sitio. Con
 * `--navegador` vale cualquier Chromium (Chrome, Brave): todos entienden `--app`.
 */
function buscarNavegador(pedido: string | undefined): string | null {
  if (pedido) return existsSync(pedido) ? pedido : resolverEjecutable(pedido);
  const candidatos =
    process.platform === "win32"
      ? [process.env["ProgramFiles(x86)"], process.env["ProgramFiles"], process.env["LOCALAPPDATA"]]
          .filter((base): base is string => Boolean(base))
          .map((base) => path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"))
      : [];
  for (const candidato of candidatos) if (existsSync(candidato)) return candidato;
  for (const nombre of ["microsoft-edge", "google-chrome", "chromium", "chromium-browser"]) {
    const encontrado = resolverEjecutable(nombre);
    if (encontrado) return encontrado;
  }
  return null;
}

/**
 * Un perfil propio para la ventana, al lado de los hilos y los puntos: sin el,
 * la ventana compartiria cookies, extensiones y sesiones con tu navegador de
 * siempre, y cerrar Edge cerraria tambien la app.
 */
function perfilDeLaVentana(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "ventana");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "ventana");
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      dir: { type: "string", default: "trabajo" },
      pasos: { type: "string" },
      modelo: { type: "string" },
      "base-url": { type: "string" },
      plan: { type: "boolean" },
      "sin-ventana": { type: "boolean" },
      navegador: { type: "string" },
    },
  });
  const carpeta = path.resolve(values.dir ?? "trabajo");

  const maxPasos = values.pasos === undefined ? MAX_PASOS : Number(values.pasos);
  if (!Number.isInteger(maxPasos) || maxPasos < 1) {
    console.error(`\n  --pasos tiene que ser un entero mayor que 0 (llego '${values.pasos}').\n`);
    return 2;
  }

  // Como la CLI: la clave sale del entorno o del .env de la carpeta desde la
  // que se lanza.
  if (existsSync(".env")) process.loadEnvFile(".env");
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    console.error("\n  Falta OPENAI_API_KEY. Ponla en el entorno o en un .env al lado.\n");
    return 1;
  }

  const modelo = values.modelo ?? process.env["ESCUADRON_MODELO"] ?? "gpt-4o-mini";
  const baseURL = values["base-url"] ?? process.env["OPENAI_BASE_URL"];
  const pedir = crearPedir({ apiKey, modelo, ...(baseURL ? { baseURL } : {}) });
  const caja = new Caja(carpeta);
  const base = { maxPasos, ...(values.plan ? { soloPlan: true } : {}) };
  const llamada = resolverEjecutable("escuadron") ? "escuadron" : `node "${path.join(aqui, "cli.js")}"`;

  let cerrando = false;
  const servidor = await arrancarServidor({
    carpetaVentana: path.join(aqui, "ventana"),
    carpeta,
    modelo,
    soloPlan: Boolean(values.plan),
    llamada,
    // Una conversacion nueva cada vez, sobre la misma caja: la caja es la
    // carpeta, y la conversacion es lo que se recuerda.
    crearSesion: (alEvento) =>
      new Sesion(new Conversacion(caja, pedir, modelo, new Puntos(caja.raiz)), {
        carpeta,
        base,
        preguntar: true,
        alEvento,
      }),
    alQuedarseSolo: () => {
      console.log("\n  Ventana cerrada. Hasta luego.\n");
      void cerrar();
    },
  });

  async function cerrar(): Promise<void> {
    if (cerrando) return;
    cerrando = true;
    await servidor.cerrar();
  }

  // En la terminal, Ctrl+C cierra la app entera. Un segundo, si algo no suelta.
  process.on("SIGINT", () => {
    if (cerrando) process.exit(130);
    console.log("\n  Cerrando…");
    void cerrar();
  });

  console.log(`\n  escuadron  ·  ${carpeta}  ·  ${modelo}${values.plan ? "  ·  MODO PLAN" : ""}`);

  const navegador = values["sin-ventana"] ? null : buscarNavegador(values.navegador);
  if (navegador) {
    const hijo = spawn(
      navegador,
      [
        `--app=${servidor.url}`,
        `--user-data-dir=${perfilDeLaVentana()}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1200,820",
      ],
      { detached: true, stdio: "ignore" },
    );
    hijo.on("error", (error) => console.log(`  No se pudo abrir la ventana (${error.message}).`));
    hijo.unref();
    console.log("  Abriendo la ventana. Ctrl+C aqui la cierra.");
  } else if (!values["sin-ventana"]) {
    console.log("  No encontre Edge ni otro Chromium para abrir la ventana (prueba --navegador <ruta>).");
  }
  // La direccion lleva la llave de la API: es para ti, en tu terminal.
  console.log(`  ${navegador ? "Si no se abre" : "Abre"}: ${servidor.url}\n`);
  return 0;
}

main().then(
  (codigo) => {
    if (codigo !== 0) process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error(`\n  ✗ ${(error as Error).stack ?? String(error)}\n`);
    process.exitCode = 1;
  },
);
