/**
 * El inicio de la ventana en el tema oscuro (usuario, 06-11): la caja de
 * escribir en el centro y, debajo, la ficha de la carpeta y «Seguir con…».
 *
 * Sustituye al icono, «¿Qué construimos hoy?» y el parrafo, que parecian de un
 * agente cualquiera: la ficha dice lo que solo un harness puede decir, que
 * hace el agente AQUI. Por eso cada fila sale de `FichaDeCarpeta`, que es lo
 * que la maquina cumple, y no se escribe nada que la caja no sostenga: la de
 * `node` es de verdad (`--permission`), la de `python` va a medias y las demas
 * no hay (CLAUDE.md, «La caja y lo que llega de fuera»).
 *
 * Puro, sin DOM: lo prueba `pruebas/inicio.test.ts`; `ventana.ts` lo monta.
 */

import type { FichaDeCarpeta } from "../eventos.js";

export interface FilaDeFicha {
  rotulo: string;
  /** Lo que dice, en la letra de leer. */
  texto?: string;
  /** Nombres de la maquina (una ruta, programas, reglas), en monoespaciada. */
  codigos?: string[];
  /** Los que no caben a la vista: un boton «y N más» los ensena. */
  resto?: string[];
  /** Una precision detras, en gris. */
  nota?: string;
}

/**
 * Los programas que se ven sin abrir la lista, en este orden, si estan en
 * ella. Los de cada familia (`node`, `python`, `git`) y los dos que mas se
 * piden; el orden de `PERMITIDOS` empieza por `npx`, `tsc` y `vitest`.
 */
const DESTACADOS = ["node", "python", "git", "npm", "rg"];

export function filasDeLaFicha(ficha: FichaDeCarpeta, soloPlan: boolean): FilaDeFicha[] {
  const prohibe: FilaDeFicha[] = ficha.prohibe.length
    ? [{ rotulo: "El proyecto prohíbe", codigos: ficha.prohibe, nota: "escuadron.json" }]
    : [];
  // En modo plan no escribe ni corre nada (`soloLee`, y `correr` tambien fuera):
  // decir aqui lo que correria sin preguntar seria ensenar lo que no va a pasar.
  if (soloPlan) {
    return [
      { rotulo: "Archivos", texto: "solo lee, dentro de", codigos: [ficha.raiz] },
      { rotulo: "Corre", texto: "nada en modo plan: no escribe, no borra y no corre" },
      ...prohibe,
    ];
  }

  const vistos = DESTACADOS.filter((p) => ficha.programas.includes(p));
  const resto = ficha.programas.filter((p) => !vistos.includes(p));
  const filas: FilaDeFicha[] = [
    { rotulo: "Archivos", texto: "lee y escribe solo dentro de", codigos: [ficha.raiz] },
    {
      rotulo: "Corre sin preguntar",
      codigos: vistos,
      resto,
      // Lo que la lista blanca NO dice: correr sin preguntar no es correr
      // encerrado. Sin `--permission` (Node viejo) tampoco `node` lo esta.
      nota: ficha.nodeEncerrado
        ? "node no puede escribir fuera de la carpeta; python, a medias; los demás, sí"
        : "ninguno va encerrado: este Node no tiene --permission",
    },
  ];
  if (ficha.aprobados.length) {
    filas.push({ rotulo: "Aprobados aquí", codigos: ficha.aprobados, nota: "elegiste no volver a preguntar" });
  }
  filas.push(
    { rotulo: "Pregunta antes de", texto: "correr otro programa · borrar un archivo" },
    ficha.deshacer === null
      ? { rotulo: "Deshacer", texto: "cada mensaje que toque algo deja un punto de retorno" }
      : { rotulo: "Deshacer", texto: "no hay puntos de retorno", nota: ficha.deshacer },
    ...prohibe,
  );
  return filas;
}

const RELATIVO = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** «ahora», «hace 5 minutos», «hace 2 horas», «ayer», «hace 3 días», «hace 2 meses». */
export function haceCuanto(fecha: Date, ahora: Date): string {
  const segundos = Math.round((ahora.getTime() - fecha.getTime()) / 1000);
  if (segundos < 45) return RELATIVO.format(0, "second");
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return RELATIVO.format(-minutos, "minute");
  const horas = Math.round(minutos / 60);
  if (horas < 24) return RELATIVO.format(-horas, "hour");
  const dias = Math.round(horas / 24);
  if (dias < 30) return RELATIVO.format(-dias, "day");
  return RELATIVO.format(-Math.round(dias / 30), "month");
}
