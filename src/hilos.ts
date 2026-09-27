/**
 * Hilos guardados: la conversacion del chat sobrevive a cerrar el programa.
 *
 *   escuadron --seguir --dir trabajo        retoma el ultimo hilo de esa carpeta
 *   escuadron --hilo <id> --dir trabajo     retoma uno concreto
 *   escuadron --hilos --dir trabajo         los que hay
 *
 * **Se guarda solo al ACABAR un turno**, salga como salga (cierre, charla,
 * error o corte): es el unico momento en que toda llamada de la tanda tiene su
 * `tool`. Un hilo guardado a mitad de turno se retomaria con una llamada sin
 * respuesta, y eso es un 400 en el primer mensaje. Por lo mismo, lo que se lee
 * de disco pasa por `historialRoto` antes de volver al modelo.
 *
 * **Un hilo es de UNA carpeta.** Su primer mensaje dice cual, y el modelo se
 * acuerda de lo que leyo alli: retomarlo en otra seria hablarle de archivos que
 * no estan. Cambiar de carpeta es empezar hilo nuevo.
 *
 * **Lo que guarda:** lo que el agente leyo de tus archivos y lo que tu
 * escribiste, en claro. Los secretos que se deciden por nombre (`.env`, claves)
 * ya llegan tapados al historial (`lectura.ts`); lo que pegues tu en el chat,
 * no. Es una copia de contenido del proyecto FUERA del proyecto, junto a los
 * puntos de retorno.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import type { EstadoDeConversacion } from "./bucle.js";
import { historialRoto } from "./historial.js";
import { TOPE_RUTAS } from "./puntos.js";

export interface Hilo {
  version: 1;
  id: string;
  /** La carpeta de trabajo, resuelta. Ver `mismaCarpeta`. */
  carpeta: string;
  creado: string;
  actualizado: string;
  /** El primer encargo, recortado: lo que sale en `--hilos`. */
  titulo: string;
  estado: EstadoDeConversacion;
}

/** `AAAAMMDD-HHMMSS-xxxx`, en UTC. Sin puntos ni barras: ver `leerHilo`. */
const ID_VALIDO = /^\d{8}-\d{6}-[0-9a-f]{4}$/;

/**
 * Un hilo no es un dataset. El historial se poda por debajo de 240.000
 * caracteres entre turnos (`historial.ts`); esto es solo el techo contra un
 * archivo que alguien haya inflado a mano.
 */
const TOPE_ARCHIVO = 16 * 1024 * 1024;

/**
 * Donde viven los hilos en esta maquina: al lado de los puntos y los comandos.
 *
 * Misma forma que `carpetaDeComandos` y `carpetaDeAlmacenes`, y por lo mismo
 * que ellas NO se comparte: cada una es una ruta que no puede moverse sin
 * perder lo que la gente tiene guardado ahi.
 */
export function carpetaDeHilos(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "hilos");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "hilos");
}

/** Con la fecha delante: ordenar los archivos es ordenarlos por cuando se crearon. */
export function idNuevo(ahora = new Date()): string {
  const fecha = ahora.toISOString().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
  return `${fecha}-${randomBytes(2).toString("hex")}`;
}

/**
 * Si dos rutas son la misma carpeta de trabajo.
 *
 * En Windows sin distinguir mayusculas: `C:\Users\x\trabajo` y
 * `c:\users\x\Trabajo` son la misma, y tratarlas como dos haria que `--seguir`
 * no encontrara el hilo segun como se escribio `--dir`.
 */
export function mismaCarpeta(a: string, b: string): boolean {
  const x = path.resolve(a);
  const y = path.resolve(b);
  return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * Lo que tiene que tener un hilo leido de disco. Solo los roles que se
 * guardan: un `system` ahi dentro seria alguien metiendole instrucciones al
 * modelo por la puerta de atras.
 */
const LLAMADA = z.object({
  id: z.string(),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const MENSAJE = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: z.string() }),
  z.object({ role: z.literal("assistant"), content: z.string().nullable(), tool_calls: z.array(LLAMADA).optional() }),
  z.object({ role: z.literal("tool"), tool_call_id: z.string(), content: z.string() }),
]);
/** Un texto que acaba dentro de un aviso al modelo: una linea y corta. */
const UNA_LINEA = /^[^\r\n]{0,500}$/;
/** El nombre de un modelo: una linea, corta y no vacia. */
const NOMBRE_DE_MODELO = /^[^\r\n]{1,200}$/;

const HILO = z.object({
  version: z.literal(1),
  id: z.string().regex(ID_VALIDO),
  carpeta: z.string(),
  creado: z.string(),
  actualizado: z.string(),
  titulo: z.string(),
  estado: z.object({
    mensajes: z.array(MENSAJE).min(1),
    corte: z.enum(["usuario", "error"]).nullable(),
    // De quien era el turno cortado y si toco algo. Sin esto en el esquema, zod
    // lo quitaria al leer y retomar volveria a decirle al modelo que el turno
    // muerto de otro era suyo. Los hilos de antes del 27-09 no lo traen.
    turnoCortado: z.object({ modelo: z.string().regex(NOMBRE_DE_MODELO), pudoTocar: z.boolean() }).optional(),
    // Acaba dentro de un aviso al modelo (`notaDeCambioDeModelo`): una sola
    // linea y corta, o un hilo editado a mano le colaria parrafos enteros.
    modelo: z.string().regex(NOMBRE_DE_MODELO).optional(),
    // Sin esto zod lo quitaria al leer, y retomar en el otro modo no se diria.
    soloPlan: z.boolean().optional(),
    // Los puntos de la conversacion: retomarla trae los botones de deshacer. El
    // hash acaba en una orden de git, asi que 40 hexadecimales y nada mas.
    puntos: z
      .array(
        z.object({
          punto: z.string().regex(/^[0-9a-f]{40}$/),
          mensaje: z.number().int().nonnegative(),
          antesDe: z.string().regex(UNA_LINEA),
        }),
      )
      .optional(),
    // Lo deshecho que el modelo aun no sabe. Acaba dentro de un aviso para el:
    // en una linea, como el modelo de arriba.
    deshecho: z
      .object({
        antesDe: z.string().regex(UNA_LINEA),
        rutas: z.array(z.string().regex(UNA_LINEA)).max(TOPE_RUTAS),
        hayMas: z.boolean(),
      })
      .optional(),
  }),
});

/** El problema de un estado para volver al modelo, o "" si vale. */
function estadoRoto(estado: EstadoDeConversacion): string {
  if (estado.mensajes[0]?.role !== "user") return "no empieza por un mensaje del usuario";
  return historialRoto(estado.mensajes);
}

/**
 * Escribe el hilo, sustituyendo al que tenga su id. Lanza si no se puede.
 *
 * Primero a un temporal y luego `rename`: un cierre a mitad de escritura deja
 * el hilo anterior entero, no un JSON cortado que ya no se podria retomar.
 */
export function guardarHilo(hilo: Hilo, carpeta = carpetaDeHilos()): void {
  if (!ID_VALIDO.test(hilo.id)) throw new Error(`'${hilo.id}' no es un id de hilo`);
  const roto = estadoRoto(hilo.estado);
  if (roto) throw new Error(`no se guarda un hilo que no se podria retomar: ${roto}`);
  mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, `${hilo.id}.json`);
  const temporal = `${destino}.${process.pid}.tmp`;
  writeFileSync(temporal, JSON.stringify(hilo), "utf8");
  renameSync(temporal, destino);
}

/**
 * El hilo, o por que no se puede retomar. No lanza: lo que se lee de disco
 * puede venir roto, y eso se le dice a la persona, no se le tira un stack.
 *
 * El id se valida contra una lista blanca y NO se limpia, como el nombre de un
 * comando guardado: `../secreto` no es un id raro, es salir de la carpeta.
 */
export function leerHilo(id: string, carpeta = carpetaDeHilos()): { hilo: Hilo } | { motivo: string } {
  if (!ID_VALIDO.test(id)) {
    return { motivo: `'${id}' no es un id de hilo (son como 20260922-211507-a1b2; los tienes con --hilos)` };
  }
  const ruta = path.join(carpeta, `${id}.json`);
  if (!existsSync(ruta)) return { motivo: `no hay ningun hilo '${id}' en ${carpeta}` };
  let crudo: unknown;
  try {
    if (statSync(ruta).size > TOPE_ARCHIVO) return { motivo: `el hilo '${id}' pasa de ${TOPE_ARCHIVO} bytes` };
    crudo = JSON.parse(readFileSync(ruta, "utf8"));
  } catch (error) {
    return { motivo: `el hilo '${id}' no se puede leer: ${(error as Error).message}` };
  }
  const leido = HILO.safeParse(crudo);
  if (!leido.success || leido.data.id !== id) {
    return { motivo: `el archivo de '${id}' no es un hilo valido` };
  }
  const hilo = leido.data as Hilo;
  const roto = estadoRoto(hilo.estado);
  if (roto) return { motivo: `el hilo '${id}' no se puede retomar: ${roto}` };
  return { hilo };
}

/**
 * Los hilos de una carpeta de trabajo, el mas reciente primero.
 *
 * Uno que no se puede leer no tumba la lista: se salta. Lee cada archivo
 * entero; con cientos de hilos grandes habria que guardar un indice aparte.
 */
export function hilosDe(carpetaDeTrabajo: string, carpeta = carpetaDeHilos()): Hilo[] {
  return todos(carpeta).filter((hilo) => mismaCarpeta(hilo.carpeta, carpetaDeTrabajo));
}

/**
 * Las carpetas de trabajo de los hilos guardados, una vez cada una y la del
 * mas reciente primero: el menu de la carpeta en la ventana. Salen de lo que
 * ya hay en disco, sin lista aparte que mantener.
 */
export function carpetasRecientes(carpeta = carpetaDeHilos(), tope = 8): string[] {
  const vistas: string[] = [];
  for (const hilo of todos(carpeta)) {
    if (vistas.length >= tope) break;
    if (!vistas.some((vista) => mismaCarpeta(vista, hilo.carpeta))) vistas.push(hilo.carpeta);
  }
  return vistas;
}

/** Todos los hilos que se pueden leer, el mas reciente primero. */
function todos(carpeta: string): Hilo[] {
  let archivos: string[];
  try {
    archivos = readdirSync(carpeta).filter((a) => a.endsWith(".json"));
  } catch {
    return []; // no esta la carpeta: no es un fallo, es que no hay ninguno
  }
  const hilos: Hilo[] = [];
  for (const archivo of archivos) {
    const leido = leerHilo(archivo.slice(0, -".json".length), carpeta);
    if ("hilo" in leido) hilos.push(leido.hilo);
  }
  return hilos.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
}
