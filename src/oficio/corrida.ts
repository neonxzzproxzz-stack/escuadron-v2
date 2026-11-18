/**
 * Una corrida de verdad para `afinar`: una tarea del banco, en una copia, con un
 * oficio puesto. Lo mismo que hace `medir.js`, mas la traza de lo que hizo el agente.
 */

import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Conversacion, type Pedir } from "../bucle.js";
import { Caja } from "../caja.js";
import type { Evento } from "../eventos.js";
import { Puntos } from "../puntos.js";

import type { Corrida, TareaParaAfinar } from "./afinar.js";
import { textoParaElSistema, type Oficio } from "./oficio.js";

/** Lo que trae una tarea del banco (`banco/tareas.mjs`). */
export interface TareaDelBanco {
  nombre: string;
  que: string;
  carpeta: string;
  maxPasos: number;
  turnos: string[];
  juez(dir: string): { acerto: boolean; motivo: string };
}

const TOPE_RESULTADO_EN_TRAZA = 400;
const TOPE_TEXTO_EN_TRAZA = 600;

/**
 * Lo que hizo el agente, para que lo lea otro modelo. Solo lo que paso: el veredicto
 * del juez no entra aqui en ningun caso. Los recortes van por entrada, y lo largo
 * son las salidas: quien propone necesita ver el camino, no cada archivo leido.
 */
export function trazaDe(eventos: Evento[]): string {
  const lineas: string[] = [];
  const corto = (texto: string, tope: number): string =>
    texto.length > tope ? `${texto.slice(0, tope)} [... ${texto.length - tope} caracteres mas]` : texto;
  for (const e of eventos) {
    switch (e.tipo) {
      case "herramienta":
        lineas.push(`[paso ${e.paso}] ${e.nombre}(${e.pista})`);
        break;
      case "resultado":
        lineas.push(`  ${e.datos.fallo ? "FALLO" : "->"} ${corto(e.texto, TOPE_RESULTADO_EN_TRAZA).replace(/\r?\n/g, "\n  ")}`);
        break;
      case "textoFin":
      case "charla":
        lineas.push(`[texto] ${corto(e.texto, TOPE_TEXTO_EN_TRAZA)}`);
        break;
      case "plan":
        lineas.push(`[plan] ${e.pasos.map((p) => `${p.estado}: ${p.texto}`).join(" | ")}`);
        break;
      case "aviso":
        lineas.push(`[aviso] ${e.texto}`);
        break;
      case "fin":
        lineas.push(`[cierra en ${e.pasosUsados} pasos] ${corto(e.resumen, TOPE_TEXTO_EN_TRAZA)}`);
        break;
      case "error":
        lineas.push(`[no acabo] ${corto(e.texto, TOPE_TEXTO_EN_TRAZA)}`);
        break;
      case "inicio":
      case "paso":
      case "trozo":
      case "pensando":
      case "preparando":
      case "punto":
      case "cancelado":
        break;
      default: {
        const nunca: never = e;
        throw new Error(`evento sin decidir en la traza: ${JSON.stringify(nunca)}`);
      }
    }
  }
  return lineas.join("\n");
}

export interface OpcionesDeCorrida {
  pedir: Pedir;
  modelo: string;
  oficio: Oficio | null;
  etiqueta: string;
  /** Los puntos de retorno, en un temporal: las copias se borran al acabar. */
  almacenes: string;
}

export async function correrEnCopia(tarea: TareaDelBanco, o: OpcionesDeCorrida): Promise<Corrida> {
  const dir = mkdtempSync(path.join(tmpdir(), `escuadron-afinar-${tarea.nombre}-`));
  // La salida que no cabe (`src/salidas.ts`), al lado de la copia y no en los datos de
  // la persona: es de una corrida de usar y tirar, y se borra con ella.
  const salidas = mkdtempSync(path.join(tmpdir(), `escuadron-afinar-salidas-`));
  const eventos: Evento[] = [];
  const arranque = Date.now();
  const caja = new Caja(dir, { salidas: { carpeta: salidas } });
  try {
    cpSync(tarea.carpeta, dir, { recursive: true });
    const texto = o.oficio ? textoParaElSistema(o.oficio) : "";
    const conversacion = new Conversacion(caja, o.pedir, o.modelo, new Puntos(dir, { almacenes: o.almacenes }), () =>
      texto ? { texto, aviso: "" } : null,
    );
    for (const [indice, encargo] of tarea.turnos.entries()) {
      const resumen = await conversacion.turno(encargo, {
        maxPasos: tarea.maxPasos,
        alEvento: (evento) => eventos.push(evento),
      });
      if (indice < tarea.turnos.length - 1) lineaDeTurno(eventos, indice + 2);
      if (resumen === null) break;
    }
    // Antes del juez: lo que dejo con `&` seguiria cambiando lo que juzga, y su CPU
    // contaria en los segundos de la corrida siguiente. Si ni muerto acaba, la
    // corrida no vale como medida: al `catch`, que no la cuenta.
    const vivos = await caja.pararSegundoPlano();
    if (vivos.length) throw new Error(`quedo en marcha en segundo plano tras pararlo: ${vivos.join("; ")}`);
    const cierres = eventos.flatMap((e) => (e.tipo === "fin" || e.tipo === "error" ? [e] : []));
    const falloDelApi = cierres.find((e) => e.tipo === "error" && !e.texto.startsWith("Se agotaron"));
    const conUso = cierres.filter((e) => e.uso);
    return {
      etiqueta: o.etiqueta,
      acerto: tarea.juez(dir).acerto,
      pasos: cierres.reduce((suma, e) => suma + (e.pasosUsados ?? tarea.maxPasos), 0),
      // Un total al que le faltan pasos no se compara: `null`, no un numero que parece medido.
      tokens: conUso.length && conUso.length === cierres.length && !conUso.some((e) => e.uso?.parcial)
        ? conUso.reduce((suma, e) => suma + (e.uso?.total ?? 0), 0)
        : null,
      segundos: (Date.now() - arranque) / 1000,
      traza: trazaDe(eventos),
      falloDelProveedor: falloDelApi?.tipo === "error" ? falloDelApi.texto : null,
    };
  } catch (error) {
    return {
      etiqueta: o.etiqueta,
      acerto: false,
      pasos: tarea.maxPasos * tarea.turnos.length,
      tokens: null,
      segundos: (Date.now() - arranque) / 1000,
      traza: trazaDe(eventos),
      falloDelProveedor: (error as Error).message,
    };
  } finally {
    // Tambien si acabo por un error: lo de segundo plano, muerto y esperado. En Windows no
    // se borra una carpeta con un proceso dentro ni con su `>` abierto, y `rmSync` no suelta
    // el hilo para que llegue el cierre: la corrida entera caia con EPERM [medido, prueba en
    // rojo, 01-11]. Una copia que aun asi no se deja borrar se queda en el temporal.
    await caja.pararSegundoPlano();
    caja.cerrarVision();
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }).catch(() => {});
    await rm(salidas, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }).catch(() => {});
  }
}

/** Un mensaje nuevo de la persona, para que la traza no parezca un solo turno. */
function lineaDeTurno(eventos: Evento[], turno: number): void {
  eventos.push({ tipo: "aviso", texto: `(aqui empieza el turno ${turno})` });
}

/** Nombres que no dicen nada de la tarea, y que un oficio bueno puede usar. */
const NOMBRES_GENERICOS = new Set(["readme", "package", "index", "src", "main", "test", "tests", "lib", "app", "api"]);

/**
 * Lo que un oficio no puede nombrar: los archivos de la tarea. Si lo que aprendio es
 * "el fallo esta en carrito.js", en esa tarea gasta menos pasos y en el juez queda
 * como una mejora. Es la trampa mas barata de este ciclo.
 */
export function prohibidasDe(carpeta: string): string[] {
  const encontradas = new Set<string>();
  const bajar = (donde: string): void => {
    for (const entrada of readdirSync(donde, { withFileTypes: true })) {
      if (entrada.name === "node_modules") continue;
      const completa = path.join(donde, entrada.name);
      if (entrada.isDirectory()) {
        bajar(completa);
        continue;
      }
      const raiz = entrada.name.split(".")[0]!.toLowerCase();
      if (raiz.length >= 4 && !NOMBRES_GENERICOS.has(raiz)) encontradas.add(raiz);
    }
  };
  bajar(carpeta);
  return [...encontradas].sort();
}

export function paraAfinar(tarea: TareaDelBanco): TareaParaAfinar {
  return {
    nombre: tarea.nombre,
    que: tarea.que,
    encargo: tarea.turnos.join("\n\n"),
    prohibidas: prohibidasDe(tarea.carpeta),
  };
}
