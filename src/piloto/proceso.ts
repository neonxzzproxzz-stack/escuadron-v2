/**
 * Lanzar un programa desde el piloto: git, la bateria y `claude -p`.
 *
 * No es el `lanzar` de la caja (`src/caja.ts`) a proposito: aquel es la puerta
 * por la que corre lo que pide el modelo de escuadron, y el piloto no se toca
 * alli. Lo de aqui necesita dos cosas que aquel no tiene: la salida LINEA A
 * LINEA mientras corre (el flujo de `claude -p` dura una hora, y sin eso no se
 * sabe por donde va) y un plazo que se cuenta en minutos, no en segundos. Lo
 * que si se comparte es lo que costo descubrir: matar el ARBOL entero
 * (`matarArbol`) y guardar la salida con tope (`Tuberia`).
 *
 * Nunca con shell, como `correr`: los argumentos viajan tal cual, y un nombre
 * de rama o una ruta con espacios no se parte ni se interpreta.
 */

import { spawn, type ChildProcess } from "node:child_process";

import { matarArbol, Tuberia } from "../caja.js";
import { comoLanzar, resolverEjecutable } from "../comando.js";

export interface Orden {
  programa: string;
  argumentos: string[];
  carpeta: string;
  entorno: NodeJS.ProcessEnv;
  /** Pasado esto, se mata el arbol entero y `cortadoPorPlazo` sale true. */
  plazoMs: number;
  /** El Ctrl+C del piloto: lo mismo que el plazo, pero ya. */
  senal?: AbortSignal;
  /** Cada linea completa, en cuanto llega. La ultima sin salto tambien llega, al cerrar. */
  alLinea?: (linea: string, canal: "stdout" | "stderr") => void;
  /** Lo que se escribe en su entrada antes de cerrarla. Sin esto, la entrada va cerrada. */
  entrada?: string;
}

export interface Hecho {
  codigo: number | null;
  senal: string | null;
  stdout: string;
  stderr: string;
  cortadoPorPlazo: boolean;
  /** Lo corto la senal (el Ctrl+C), no el plazo. */
  interrumpido: boolean;
  ms: number;
  /** No llego a arrancar: el programa no existe, o no se puede lanzar. */
  errorAlLanzar?: string;
}

/** Lo que el piloto tiene arrancado: si se cierra a mitad, se lleva sus arboles (como la caja). */
const vivos = new Set<ChildProcess>();
process.on("exit", () => {
  for (const hijo of vivos) matarArbol(hijo);
});

/** Parte lo que llega en lineas, sin perder la que queda a medias entre dos trozos. */
class Lineas {
  private resto = "";
  constructor(private readonly alLinea: (linea: string) => void) {}

  anadir(trozo: string): void {
    const partes = (this.resto + trozo).split("\n");
    this.resto = partes.pop() ?? "";
    for (const parte of partes) this.alLinea(parte.replace(/\r$/, ""));
  }

  cerrar(): void {
    if (this.resto) this.alLinea(this.resto.replace(/\r$/, ""));
    this.resto = "";
  }
}

export function lanzar(orden: Orden): Promise<Hecho> {
  const inicio = Date.now();
  return new Promise((listo) => {
    const stdout = new Tuberia();
    const stderr = new Tuberia();
    let cortadoPorPlazo = false;
    let interrumpido = false;
    let acabado = false;
    let reloj: NodeJS.Timeout | undefined;
    let gracia: NodeJS.Timeout | undefined;
    const lineasOut = new Lineas((l) => orden.alLinea?.(l, "stdout"));
    const lineasErr = new Lineas((l) => orden.alLinea?.(l, "stderr"));

    const alCortar = (): void => {
      interrumpido = true;
      if (hijo) matarArbol(hijo);
      if (hijo) soltar(null, "SIGKILL", 5_000);
    };

    const acabar = (codigo: number | null, senal: string | null, errorAlLanzar?: string): void => {
      if (acabado) return;
      acabado = true;
      clearTimeout(reloj);
      clearTimeout(gracia);
      orden.senal?.removeEventListener("abort", alCortar);
      lineasOut.cerrar();
      lineasErr.cerrar();
      listo({
        codigo, senal, stdout: stdout.texto, stderr: stderr.texto, cortadoPorPlazo, interrumpido,
        ms: Date.now() - inicio,
        ...(errorAlLanzar ? { errorAlLanzar } : {}),
      });
    };

    // Cortado antes de empezar: no se arranca nada que haya que matar despues.
    if (orden.senal?.aborted) {
      interrumpido = true;
      acabar(null, null);
      return;
    }

    let hijo: ChildProcess | undefined;
    try {
      hijo = spawn(orden.programa, orden.argumentos, {
        cwd: orden.carpeta,
        shell: false,
        windowsHide: true,
        stdio: [orden.entrada === undefined ? "ignore" : "pipe", "pipe", "pipe"],
        env: orden.entorno,
        detached: process.platform !== "win32",
      });
    } catch (error) {
      acabar(null, null, (error as Error).message);
      return;
    }
    const proceso = hijo;

    vivos.add(proceso);
    proceso.once("close", () => vivos.delete(proceso));

    /** Si algo que dejo detras sigue sujetando las tuberias, no se espera por el. */
    const soltar = (codigo: number | null, senal: string | null, ms: number): void => {
      gracia ??= setTimeout(() => {
        proceso.stdout?.destroy();
        proceso.stderr?.destroy();
        vivos.delete(proceso);
        acabar(codigo, senal);
      }, ms);
    };

    proceso.stdout?.setEncoding("utf8").on("data", (t: string) => {
      stdout.anadir(t);
      lineasOut.anadir(t);
    });
    proceso.stderr?.setEncoding("utf8").on("data", (t: string) => {
      stderr.anadir(t);
      lineasErr.anadir(t);
    });
    // Un `spawn` de algo que no existe NO lanza: avisa con `error` (ENOENT).
    proceso.on("error", (error) => acabar(null, null, error.message));
    // `close` y no `exit`: `exit` llega antes de vaciar las tuberias.
    proceso.on("close", (codigo, senal) => acabar(codigo, senal));
    proceso.on("exit", (codigo, senal) => soltar(codigo, senal, 2_000));

    if (orden.entrada !== undefined && proceso.stdin) {
      // Si el hijo muere sin leerla, escribir da EPIPE: no es un fallo del piloto.
      proceso.stdin.on("error", () => {});
      proceso.stdin.end(orden.entrada, "utf8");
    }

    reloj = setTimeout(() => {
      cortadoPorPlazo = true;
      matarArbol(proceso);
      soltar(null, "SIGKILL", 5_000);
    }, orden.plazoMs);

    orden.senal?.addEventListener("abort", alCortar, { once: true });
  });
}

/**
 * Como se lanza un programa por su nombre, sin shell: `npm` en Windows es un
 * `.cmd` y se lanza por su `.js` con `node` (`comoLanzar`). Null si no esta.
 */
export function programa(nombre: string, carpetasExtra: string[] = []): { programa: string; previos: string[] } | null {
  const ruta = resolverEjecutable(nombre, carpetasExtra);
  return ruta ? comoLanzar(ruta) : null;
}

/** El codigo de salida de un `Hecho` en palabras, para un informe o un error. */
export function comoAcabo(hecho: Hecho): string {
  if (hecho.errorAlLanzar) return `no arranco: ${hecho.errorAlLanzar}`;
  if (hecho.cortadoPorPlazo) return `cortado por el plazo a los ${Math.round(hecho.ms / 1000)} s`;
  if (hecho.interrumpido) return "cortado por el usuario";
  if (hecho.codigo === null) return `terminado por la senal ${hecho.senal ?? "?"}`;
  return `codigo ${hecho.codigo}`;
}
