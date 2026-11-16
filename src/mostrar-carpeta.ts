/**
 * «Mostrar en la carpeta»: abre la carpeta de trabajo en el explorador de
 * archivos del sistema (usuario, 16-11-2026, con una captura del menu de la
 * carpeta de DeepSeek).
 *
 * Depende del envoltorio, como el selector (`selector-carpeta.ts`): lo llama
 * `app.ts`, y el servidor solo sabe que hay una funcion que abre una ruta, que
 * es siempre la carpeta de AHORA (la ventana no manda ninguna). En Electron se
 * cambia por `shell.openPath` y no cambia nada mas.
 *
 * Sin shell debajo: un `cmd /c start` expandiria un `%` de la ruta, que en
 * Windows puede ir en el nombre de una carpeta.
 */

import { spawn } from "node:child_process";
import path from "node:path";

import { entornoSinClaves } from "./caja.js";
import { resolverEjecutable } from "./comando.js";

/** Que se lanza para abrir una carpeta en cada sistema. */
export interface OrdenParaMostrar {
  programa: string;
  args: string[];
  /**
   * La linea va tal cual, sin que Node la entrecomille (`windowsVerbatimArguments`).
   * Solo con el Explorador: ver `ordenParaMostrar`.
   */
  talCual: boolean;
}

/**
 * La orden que abre `carpeta` en `plataforma`.
 *
 * Con la ruta entera del programa: en Windows, uno lanzado solo por su nombre
 * se busca ANTES en la carpeta actual que en el PATH (el `search_path` de
 * libuv), y un `explorer.exe` dejado alli se ejecutaria en su lugar. El de
 * Windows vive en `%SystemRoot%`.
 *
 * En Windows, `explorer.exe` no lee sus argumentos como los demas programas:
 * la coma separa sus opciones (`/select,`), y Node solo entrecomilla lo que
 * lleva espacios, asi que `C:\a,b` le llegaria partida. Por eso la ruta va
 * entre comillas puestas aqui, y la linea tal cual. Una ruta de Windows no
 * puede llevar `"`, y la que acaba en `\` (la raiz de una unidad) lleva un `.`
 * detras: con `\"` la comilla de cierre se leeria como escapada.
 * [SIN VER en Windows: el CI no abre ventanas.]
 */
export function ordenParaMostrar(
  carpeta: string,
  plataforma: NodeJS.Platform,
  entorno: NodeJS.ProcessEnv = process.env,
): OrdenParaMostrar {
  if (plataforma === "win32") {
    const ruta = carpeta.endsWith("\\") ? `${carpeta}.` : carpeta;
    const explorador = path.win32.join(entorno["SystemRoot"] || "C:\\Windows", "explorer.exe");
    return { programa: explorador, args: [`"${ruta}"`], talCual: true };
  }
  if (plataforma === "darwin") return { programa: "/usr/bin/open", args: [carpeta], talCual: false };
  // Fuera de Windows, `spawn` busca solo en el PATH (execvp), como una terminal.
  return { programa: "xdg-open", args: [carpeta], talCual: false };
}

/** Si en esta maquina hay con que abrir una carpeta: si no, la ventana no ofrece «Mostrar en la carpeta». */
export function puedeMostrarCarpetas(plataforma: NodeJS.Platform = process.platform): boolean {
  if (plataforma === "win32" || plataforma === "darwin") return true;
  return resolverEjecutable("xdg-open") !== null;
}

/**
 * Lanza la orden y acaba en cuanto el programa arranca: no se espera a que
 * cierre, ni se mira su codigo (`explorer.exe` sale con 1 cuando le pasa la
 * carpeta a la ventana del Explorador que ya estaba abierta). Lanza si el
 * programa no se pudo arrancar. Sin las variables con claves, como todo lo que
 * se lanza desde aqui.
 */
export function lanzarParaMostrar(orden: OrdenParaMostrar): Promise<void> {
  return new Promise((listo, fallo) => {
    const hijo = spawn(orden.programa, orden.args, {
      detached: true,
      stdio: "ignore",
      env: entornoSinClaves(),
      windowsVerbatimArguments: orden.talCual,
    });
    hijo.once("error", fallo);
    hijo.once("spawn", () => {
      hijo.unref();
      listo();
    });
  });
}

/** Abre `carpeta` con el explorador de archivos de esta maquina. */
export function mostrarCarpeta(carpeta: string): Promise<void> {
  const orden = ordenParaMostrar(carpeta, process.platform);
  // El mismo que encontro `puedeMostrarCarpetas`: si no, se ofreceria uno y se lanzaria otro.
  if (orden.programa === "xdg-open") orden.programa = resolverEjecutable("xdg-open") ?? orden.programa;
  return lanzarParaMostrar(orden);
}
