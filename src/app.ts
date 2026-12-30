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
 *
 * Sin `--dir` ni `--modelo`, arranca con la carpeta y el modelo de la ultima
 * vez (`recuerdo.ts`).
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { Conversacion, MAX_PASOS } from "./bucle.js";
import type { Pedir } from "./bucle.js";
import { Caja, faltaEnAnadidas } from "./caja.js";
import { resolverEjecutable } from "./comando.js";
import { almacenDeMemoria } from "./memoria.js";
import { fuenteDeOficio } from "./oficio/oficio.js";
import { listarModelos, puedeUsar } from "./modelos.js";
import { Puntos } from "./puntos.js";
import { fuenteDeSkills } from "./skills.js";
import {
  claveDeProveedor,
  decidirArranque,
  leerRecuerdo,
  recordar,
  recordarFondo,
  recordarNombres,
  recordarTema,
  rutaDeLaImagen,
  rutaDelRecuerdo,
} from "./recuerdo.js";
import { anadirAlRegistro, lineaDeRegistro, rutaDelRegistro } from "./registro.js";
import { arrancarServidor } from "./servidor.js";
import { mostrarCarpeta, puedeMostrarCarpetas } from "./mostrar-carpeta.js";
import { elegirCarpetaEnWindows } from "./selector-carpeta.js";
import { Sesion } from "./sesion.js";
import { crearPedirPorModelo } from "./topes.js";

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
      // Sin valor por defecto: sin `--dir` manda la carpeta de la ultima vez.
      dir: { type: "string" },
      // Como el `--add-dir` de Claude Code: valen para toda carpeta de trabajo que se abra.
      "add-dir": { type: "string", multiple: true },
      pasos: { type: "string" },
      modelo: { type: "string" },
      "base-url": { type: "string" },
      plan: { type: "boolean" },
      "sin-ventana": { type: "boolean" },
      navegador: { type: "string" },
    },
  });
  const anadidas = values["add-dir"] ?? [];
  const falta = faltaEnAnadidas(anadidas);
  if (falta) {
    console.error(`\n  ${falta}\n`);
    return 2;
  }
  const maxPasos = values.pasos === undefined ? MAX_PASOS : Number(values.pasos);
  if (!Number.isInteger(maxPasos) || maxPasos < 1) {
    console.error(`\n  --pasos tiene que ser un entero mayor que 0 (llego '${values.pasos}').\n`);
    return 2;
  }

  // Antes del .env: la variable puesta al lanzar manda sobre el modelo de la
  // ultima vez, y la del .env no (ver `recuerdo.ts`). `loadEnvFile` no pisa una
  // que ya exista, asi que despues ya no se distinguen.
  const modeloDelEntorno = process.env["ESCUADRON_MODELO"] || undefined;
  // Como la CLI: la clave sale del entorno o del .env de la carpeta desde la
  // que se lanza.
  if (existsSync(".env")) process.loadEnvFile(".env");
  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    console.error("\n  Falta OPENAI_API_KEY. Ponla en el entorno o en un .env al lado.\n");
    return 1;
  }

  const baseURL = values["base-url"] ?? process.env["OPENAI_BASE_URL"];
  const proveedor = claveDeProveedor(baseURL);
  const archivoDelRecuerdo = rutaDelRecuerdo();
  const leido = leerRecuerdo(archivoDelRecuerdo);
  const { carpeta, modelo, notas } = decidirArranque({
    dir: values.dir,
    modeloAMano: values.modelo || modeloDelEntorno,
    modeloDelEnv: modeloDelEntorno ? undefined : process.env["ESCUADRON_MODELO"] || undefined,
    proveedor,
    recuerdo: leido.recuerdo,
    porDefecto: { carpeta: "trabajo", modelo: "gpt-4o-mini" },
  });
  let recuerdoRoto = false;
  /** Para la proxima vez. Si no se puede escribir, se dice una vez: repetirlo en cada cambio taparia lo demas. */
  const guardarRecuerdo = (guardar: () => void): void => {
    try {
      guardar();
    } catch (error) {
      if (recuerdoRoto) return;
      recuerdoRoto = true;
      console.error(`  No se pudo guardar en ${archivoDelRecuerdo} (${(error as Error).message}): la proxima vez no lo recordare.`);
    }
  };
  // Un `pedir` por modelo, cada uno con su tope de salida (`topes.ts`), hecho la
  // primera vez que hace falta: la ventana deja elegir otro entre turnos (ver
  // `/api/modelo` en `servidor.ts`). Lo que no vale del tope, aqui, como lo de
  // `recuerdo.json`.
  const pedirPara: (elegido: string) => Pedir = crearPedirPorModelo({
    apiKey,
    baseURL,
    avisar: (texto) => console.log(`  ${texto}`),
  });
  // La lista se pide una vez; si falla, se vuelve a pedir la vez siguiente.
  let lista: Promise<string[]> | null = null;
  const modelos = (): Promise<string[]> => {
    lista ??= listarModelos({ apiKey, baseURL, entorno: process.env["ESCUADRON_MODELOS"] }).catch((error: unknown) => {
      lista = null;
      throw error;
    });
    return lista;
  };
  // Una caja por carpeta, hecha la primera vez: desde la ventana se puede
  // cambiar de carpeta (ver `/api/carpeta` en `servidor.ts`).
  const cajas = new Map<string, Caja>();
  const cajaDe = (donde: string): Caja => {
    let caja = cajas.get(donde);
    if (!caja) {
      caja = new Caja(donde, { anadidas });
      cajas.set(donde, caja);
    }
    return caja;
  };
  const base = { maxPasos, ...(values.plan ? { soloPlan: true } : {}) };
  const llamada = resolverEjecutable("escuadron") ? "escuadron" : `node "${path.join(aqui, "cli.js")}"`;
  const archivoDelRegistro = rutaDelRegistro();
  let registroRoto = false;

  let cerrando = false;
  const servidor = await arrancarServidor({
    carpetaVentana: path.join(aqui, "ventana"),
    carpeta,
    modelo,
    soloPlan: Boolean(values.plan),
    ...(leido.recuerdo?.tema ? { tema: leido.recuerdo.tema } : {}),
    ...(leido.recuerdo?.fondos ? { fondos: leido.recuerdo.fondos } : {}),
    ...(leido.recuerdo?.oscurecer !== undefined ? { oscurecer: leido.recuerdo.oscurecer } : {}),
    ...(leido.recuerdo?.alConversar !== undefined ? { alConversar: leido.recuerdo.alConversar } : {}),
    ...(leido.recuerdo?.encuadre ? { encuadre: leido.recuerdo.encuadre } : {}),
    // El que la persona le puso a cada carpeta en el lateral: solo se ve en la app.
    ...(leido.recuerdo?.nombres ? { nombres: leido.recuerdo.nombres } : {}),
    // Al lado de `recuerdo.json`: la imagen de fondo que elija la persona, ya en WebP.
    archivoDeImagen: rutaDeLaImagen(),
    llamada,
    modelos,
    pedirPara,
    comprobarModelo: (elegido) => puedeUsar({ apiKey, baseURL, modelo: elegido }),
    // El selector del sistema depende del envoltorio: hoy, el de Windows.
    ...(process.platform === "win32" ? { elegirCarpeta: elegirCarpetaEnWindows } : {}),
    // «Mostrar en la carpeta», tambien: el Explorador (y fuera de Windows, el del sistema si hay).
    ...(puedeMostrarCarpetas() ? { mostrarCarpeta } : {}),
    // Una conversacion nueva cada vez, sobre la caja de su carpeta: la caja es
    // la carpeta, y la conversacion es lo que se recuerda.
    crearSesion: (alEvento, elegido, donde) =>
      new Sesion(
        new Conversacion(
          cajaDe(donde),
          pedirPara(elegido),
          elegido,
          new Puntos(cajaDe(donde).raiz),
          fuenteDeOficio(),
          almacenDeMemoria(),
          fuenteDeSkills(),
        ),
        {
        carpeta: donde,
        base,
        preguntar: true,
        alEvento,
      }),
    // Los errores y avisos de la ventana, a disco y a stderr: al cerrar la app,
    // lo que el servidor tiene en memoria se pierde (ver `registro.ts`).
    registrar: (evento, contexto) => {
      const linea = lineaDeRegistro(evento, contexto, [apiKey]);
      // Antes que el disco: si escribir falla, stderr (que guarda quien vigila
      // la app) ya la tiene.
      console.error(linea);
      try {
        anadirAlRegistro(archivoDelRegistro, linea);
      } catch (error) {
        // Una vez, como el hilo que no se pudo guardar: repetirlo en cada
        // evento taparia los propios errores.
        if (registroRoto) return;
        registroRoto = true;
        console.error(`  No se pudo escribir en ${archivoDelRegistro} (${(error as Error).message}): solo queda en esta consola.`);
      }
    },
    // Para la proxima vez: el servidor avisa al arrancar y en cada cambio.
    alCambiar: (ahora) => guardarRecuerdo(() => recordar({ ...ahora, proveedor }, archivoDelRecuerdo)),
    alCambiarTema: (tema) => guardarRecuerdo(() => recordarTema(tema, archivoDelRecuerdo)),
    alCambiarFondo: (fondo) => guardarRecuerdo(() => recordarFondo(fondo, archivoDelRecuerdo)),
    alCambiarNombres: (nombres) => guardarRecuerdo(() => recordarNombres(nombres, archivoDelRecuerdo)),
    alQuedarseSolo: () => {
      console.log("\n  Ventana cerrada. Hasta luego.\n");
      void cerrar();
    },
  });

  async function cerrar(): Promise<void> {
    if (cerrando) return;
    cerrando = true;
    await servidor.cerrar();
    for (const caja of cajas.values()) caja.cerrarVision();
  }

  // En la terminal, Ctrl+C cierra la app entera. Un segundo, si algo no suelta.
  process.on("SIGINT", () => {
    if (cerrando) process.exit(130);
    console.log("\n  Cerrando…");
    void cerrar();
  });

  console.log(`\n  escuadron  ·  ${carpeta}  ·  ${modelo}${values.plan ? "  ·  MODO PLAN" : ""}`);
  console.log(`  Errores y avisos: ${archivoDelRegistro}`);
  if (leido.motivo) console.log(`  No uso lo de la ultima vez: ${leido.motivo}.`);
  for (const nota of notas) console.log(`  ${nota}`);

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
