/**
 * Los programas de fuera de la lista que la persona dejo correr para siempre en una
 * carpeta de trabajo: «si, y no vuelvas a preguntar por docker aqui» [usuario, 02-11].
 *
 * **Es un archivo de la persona, nunca del proyecto**, junto a los comandos guardados
 * (`LOCALAPPDATA\escuadron\permisos.json`; `XDG_DATA_HOME` fuera de Windows). En la
 * carpeta de trabajo seria lo que `escuadron.json` no deja hacer: un repo bajado
 * autorizandose solo (ver `permisos.ts`).
 *
 * Lo leido se valida entero, como un hilo (zod, los nombres contra lista blanca, un
 * tope de tamano), y no lanza: uno roto se dice y se ignora, y se pregunta por todo.
 */

import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import { carpetaDeComandos } from "./comandos.js";

/** Unas carpetas y unos nombres: pasado esto, alguien lo inflo a mano. */
const TOPE_ARCHIVO = 256 * 1024;

/**
 * Un nombre de programa como lo da `nombreDelPrograma`: sin barras ni `..`, para que
 * un archivo editado a mano no apruebe una ruta. Lo que no case se rechaza, no se limpia.
 */
const NOMBRE = /^[a-z0-9][a-z0-9._+-]{0,63}$/;

const APROBADOS = z.object({
  version: z.literal(1),
  carpetas: z.record(
    z
      .string()
      .regex(/^[^\r\n]{1,1000}$/)
      .refine((ruta) => path.isAbsolute(ruta), "no es una ruta absoluta"),
    z.array(z.string().regex(NOMBRE)).max(200),
  ),
});

export type Aprobados = z.infer<typeof APROBADOS>;

/** `<datos>/escuadron/permisos.json`, al lado de la carpeta de los comandos. */
export function rutaDeAprobados(): string {
  return path.join(path.dirname(carpetaDeComandos()), "permisos.json");
}

/** La clave de una carpeta: resuelta, y en Windows sin mayusculas (`C:\X` y `c:\x` son la misma). */
function claveDeCarpeta(carpeta: string): string {
  const resuelta = path.resolve(carpeta);
  return process.platform === "win32" ? resuelta.toLowerCase() : resuelta;
}

/**
 * Lo guardado, o nada. Que no exista no es un fallo (la primera vez); que no se
 * pueda usar, si, y se dice en `motivo`.
 */
export function leerAprobados(ruta = rutaDeAprobados()): { aprobados: Aprobados | null; motivo?: string } {
  let crudo: unknown;
  try {
    const tamano = statSync(ruta, { throwIfNoEntry: false })?.size;
    if (tamano === undefined) return { aprobados: null };
    if (tamano > TOPE_ARCHIVO) return { aprobados: null, motivo: `${ruta} pasa de ${TOPE_ARCHIVO} bytes` };
    crudo = JSON.parse(readFileSync(ruta, "utf8"));
  } catch (error) {
    return { aprobados: null, motivo: `${ruta} no se puede leer: ${(error as Error).message}` };
  }
  const leido = APROBADOS.safeParse(crudo);
  if (!leido.success) return { aprobados: null, motivo: `${ruta} no tiene la forma que se espera` };
  return { aprobados: leido.data };
}

/** Los programas aprobados para siempre en esa carpeta (los de las demas no cuentan). */
export function aprobadosEn(aprobados: Aprobados | null, carpeta: string): string[] {
  if (!aprobados) return [];
  const clave = claveDeCarpeta(carpeta);
  // Con su tipo a la vista: sin `node_modules`, `ver_codigo` no sabe que es
  // `Aprobados` (zod), y lo que devolvia `find` le salia `{}`, un error falso
  // en este repo [medido, 06-11, la prueba «este repo sale limpio»].
  const carpetas: Record<string, string[]> = aprobados.carpetas;
  return Object.entries(carpetas).find(([c]) => claveDeCarpeta(c) === clave)?.[1] ?? [];
}

/** Si todos esos programas estan aprobados para siempre en esa carpeta. */
export function estanAprobados(aprobados: Aprobados | null, carpeta: string, programas: string[]): boolean {
  if (!programas.length) return false;
  const deAqui = aprobadosEn(aprobados, carpeta);
  return programas.every((p) => deAqui.includes(p));
}

/**
 * Guarda esos programas como aprobados para siempre en esa carpeta, sin tocar lo de
 * las demas. Uno roto se rehace con lo de ahora. Lanza si no puede escribir (o si un
 * nombre no vale): quien llama lo dice. A un temporal y luego `rename`, como un hilo.
 */
export function aprobarParaSiempre(carpeta: string, programas: string[], ruta = rutaDeAprobados()): void {
  const malo = programas.find((p) => !NOMBRE.test(p));
  if (malo !== undefined) throw new Error(`'${malo}' no es un nombre de programa que se pueda guardar`);
  const anterior = leerAprobados(ruta).aprobados?.carpetas ?? {};
  const clave = claveDeCarpeta(carpeta);
  const suya = Object.keys(anterior).find((c) => claveDeCarpeta(c) === clave) ?? path.resolve(carpeta);
  const nuevo: Aprobados = {
    version: 1,
    carpetas: { ...anterior, [suya]: [...new Set([...(anterior[suya] ?? []), ...programas])].sort() },
  };
  mkdirSync(path.dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.tmp`;
  writeFileSync(temporal, JSON.stringify(nuevo, null, 2), "utf8");
  renameSync(temporal, ruta);
}
