/**
 * Lo que la ventana dice de una carpeta: que puede hacer el agente AQUI.
 *
 * Primero fue una tabla bajo la caja, en el inicio del tema oscuro, y se quito
 * (usuario, 06-11: «un harness famoso no tendria por que explicar lo que puede
 * hacer»): de sus filas, tres eran iguales en todas las carpetas, y explicar
 * cada vez lo de siempre es ruido. Ahora:
 *
 * - `excepcionesDe`: solo lo que se sale de lo normal en ESTA carpeta (no hay
 *   deshacer, el proyecto prohibe algo, aprobaste algo aqui, `node` sin caja),
 *   como un chip junto a la carpeta. En una carpeta normal, nada.
 * - `filasDeLaFicha`: la lista entera, en Configuracion, para quien la busque.
 *
 * Todo sale de `FichaDeCarpeta`, que es lo que la maquina cumple, y no se
 * escribe nada que la caja no sostenga: la de `node` es de verdad
 * (`--permission`), la de `python` va a medias y las demas no hay (CLAUDE.md,
 * «La caja y lo que llega de fuera»).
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

export interface Excepcion {
  /** De que es: la ventana elige su icono por esto. */
  tipo: "deshacer" | "caja" | "reglas" | "aprobados";
  /** Lo que dice el chip, corto. */
  chip: string;
  /** Un riesgo (en ambar) y no solo un dato. */
  alerta: boolean;
  titulo: string;
  texto: string;
  codigos?: string[];
}

const plural = (n: number, uno: string, varios: string): string => `${n} ${n === 1 ? uno : varios}`;
const conMayuscula = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * Lo que en ESTA carpeta no es como siempre, de lo mas serio a lo menos: los
 * riesgos primero. En modo plan no escribe ni corre nada, asi que deshacer, la
 * caja de `node` y lo aprobado no cuentan; las reglas del proyecto si, que
 * tambien pueden cerrar lecturas (`leer_archivo(secretos/*)`).
 */
export function excepcionesDe(ficha: FichaDeCarpeta, soloPlan: boolean): Excepcion[] {
  const lista: Excepcion[] = [];
  if (!soloPlan && ficha.deshacer !== null) {
    lista.push({
      tipo: "deshacer",
      chip: "Sin deshacer",
      alerta: true,
      titulo: "Aquí no se puede deshacer",
      texto: `${conMayuscula(ficha.deshacer)}. Lo que cambie el agente se queda así: sin puntos de retorno, no sale «Volver a antes de este mensaje».`,
    });
  }
  if (!soloPlan && !ficha.nodeEncerrado) {
    lista.push({
      tipo: "caja",
      chip: "node sin caja",
      alerta: true,
      titulo: "node corre sin encierro",
      texto: "Este Node no tiene --permission (hace falta la 22.13 o más): lo que corra el agente con node puede escribir fuera de la carpeta.",
    });
  }
  if (ficha.prohibe.length) {
    lista.push({
      tipo: "reglas",
      chip: `escuadron.json · ${plural(ficha.prohibe.length, "regla", "reglas")}`,
      alerta: false,
      titulo: "El proyecto prohíbe",
      texto: "Lo dice el escuadron.json de esta carpeta: se rechaza sin preguntarte.",
      codigos: ficha.prohibe,
    });
  }
  if (!soloPlan && ficha.aprobados.length) {
    lista.push({
      tipo: "aprobados",
      chip: plural(ficha.aprobados.length, "aprobado aquí", "aprobados aquí"),
      alerta: false,
      titulo: "Corren sin preguntar en esta carpeta",
      texto: "Elegiste no volver a preguntar por ellos aquí.",
      codigos: ficha.aprobados,
    });
  }
  return lista;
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
