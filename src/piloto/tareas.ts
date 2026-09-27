/**
 * Que tareas puede correr el piloto, y con que encargo.
 *
 * **Solo las aprobadas, y aprobar es commitear.** Una tarea es un
 * `piloto/tareas/<id>.md` que esta en la rama base (`master`), y el encargo
 * general, `piloto/encargo.md`, tambien: se leen de ese COMMIT, no del disco.
 * Asi un archivo a medias, o uno que dejo otra sesion sin que la persona lo
 * viera, no llega a Claude como si fuera una orden suya (la misma idea que los
 * comandos guardados de `src/comandos.ts`: el texto que se convierte en encargo
 * tiene que venir de la persona).
 *
 * El id se valida contra una lista blanca y no se limpia, como el de un hilo:
 * `../x` no es un nombre raro, es salir de la carpeta.
 */

import { archivoEn, listarEn } from "./git.js";

export const CARPETA_DE_TAREAS = "piloto/tareas";
export const ENCARGO = "piloto/encargo.md";

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

export function idValido(id: string): boolean {
  return ID.test(id);
}

export interface Tarea {
  id: string;
  titulo: string;
  texto: string;
}

export async function listarTareas(repo: string, commit: string): Promise<string[]> {
  return (await listarEn(repo, commit, CARPETA_DE_TAREAS))
    .filter((n) => n.endsWith(".md"))
    .map((n) => n.slice(0, -3))
    .filter(idValido)
    .sort();
}

export async function leerTarea(repo: string, commit: string, id: string): Promise<Tarea | { error: string }> {
  if (!idValido(id)) {
    return { error: `«${id}» no es un id de tarea: minusculas, numeros y guiones, hasta 48.` };
  }
  const texto = await archivoEn(repo, commit, `${CARPETA_DE_TAREAS}/${id}.md`);
  if (texto === null) {
    const hay = await listarTareas(repo, commit);
    return {
      error: `La tarea «${id}» no esta commiteada en la base (${commit.slice(0, 8)}): el piloto solo corre ` +
        `las aprobadas. ${hay.length ? `Hay: ${hay.join(", ")}.` : `No hay ninguna en ${CARPETA_DE_TAREAS}/.`}`,
    };
  }
  const titulo = /^#\s+(.+)$/m.exec(texto)?.[1]?.trim() ?? id;
  return { id, titulo, texto: texto.replace(/\r\n/g, "\n").trim() };
}

export interface Hueco {
  rama: string;
  base: string;
  tarea: string;
}

/**
 * El encargo: la plantilla aprobada con sus huecos rellenos. Un hueco que la
 * plantilla pida y no exista, o uno que sobre, es un error: un `{{algo}}` que
 * llega tal cual a Claude es una instruccion a medias.
 */
export function rellenarEncargo(plantilla: string, huecos: Hueco): string | { error: string } {
  const valores: Record<string, string> = { ...huecos };
  const pedidos = new Set([...plantilla.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1] ?? ""));
  const desconocidos = [...pedidos].filter((p) => !(p in valores));
  if (desconocidos.length) return { error: `${ENCARGO} pide huecos que no existen: ${desconocidos.join(", ")}` };
  const sinUsar = Object.keys(valores).filter((k) => !pedidos.has(k));
  if (sinUsar.length) return { error: `${ENCARGO} no usa los huecos: ${sinUsar.join(", ")}` };
  // Con una funcion: un `$&` dentro de la tarea no es un patron de reemplazo.
  return plantilla.replace(/\r\n/g, "\n").replace(/\{\{(\w+)\}\}/g, (_, nombre: string) => valores[nombre] ?? "").trim();
}

export async function leerEncargo(repo: string, commit: string): Promise<string | { error: string }> {
  const plantilla = await archivoEn(repo, commit, ENCARGO);
  return plantilla ?? { error: `${ENCARGO} no esta commiteado en la base (${commit.slice(0, 8)}).` };
}
