/**
 * Lo que la terminal ensena del resultado de una herramienta. Puro: `cli.ts` lo
 * llama y pinta. Lo que lee el modelo no pasa por aqui: es el mismo de siempre.
 *
 * La terminal ensena el principio de cada resultado (`TOPE_EN_PANTALLA`; la ventana,
 * todo). Desde el paso A, un `correr` con mucha salida empieza por una linea larga
 * con la ruta del archivo donde esta entera, que es donde la necesita el modelo, y
 * esa linea ocupaba casi todo el hueco: la persona veia la ruta (cortada, si era
 * larga) y poco o nada de como acabo ni de lo que imprimio; en un `ERROR`, un trozo
 * de la razon [visto el 07-11, con Nemotron]. Ahora, de un `correr` que no cabe:
 *
 *   - **Las notas de delante no cuentan en el hueco y van detras.** La de la ruta,
 *     acortada a la frase que nombra el archivo: lo demas (como leerla con
 *     `leer_archivo`) se lo dice al modelo, no a la persona. La ruta no se corta.
 *   - **El hueco se reparte entre como acabo y lo impreso.** La primera linea de un
 *     `ERROR` o de lo que paso a segundo plano es larga (que hacer ahora), y sola se
 *     lo comia: cada parte tiene su mitad, y lo que a una le sobra es de la otra.
 *
 * Lo corto, y lo de las demas herramientas, sale como siempre.
 *
 * Que es nota, que parte de ella es para la persona y que es el marco lo dicen los
 * datos del resultado (sus `tramos`, `resultado.ts`), puestos por quien escribio el
 * texto. Hasta el 15-11-2026 se buscaba en el texto: las notas por su forma entre
 * parentesis, y la ruta por la forma de una salida guardada.
 */

import type { DatosDeResultado } from "./eventos.js";
import { piezasDe } from "./resultado.js";

/** Cuanto de un resultado se ensena en la terminal. El modelo ve mas. */
export const TOPE_EN_PANTALLA = 400;

/** La marca de que ahi se corto. */
const CORTE = " …";

export interface EnPantalla {
  /** El resultado, recortado: se pinta en rojo si fallo. */
  texto: string;
  /**
   * Las notas de escuadron que un `correr` llevaba delante (donde esta la salida
   * entera, el aviso de un `cd`), para pintarlas detras y aparte: no son el fallo.
   */
  notas: string[];
}

const recortar = (texto: string, tope: number): string =>
  texto.length > tope ? texto.slice(0, tope) + CORTE : texto;

/**
 * Como acabo y el principio de lo impreso, en `TOPE_EN_PANTALLA` caracteres. La
 * primera linea dice como acabo; si es corta («codigo de salida: 1»), sale lo mismo
 * que cortando a secas. Si es larga, deja para lo de detras hasta la mitad.
 */
function comoAcaboYLoImpreso(resto: string): string {
  const salto = resto.indexOf("\n");
  const detras = salto === -1 ? "" : resto.slice(salto + 1);
  if (resto.length <= TOPE_EN_PANTALLA || !detras) return recortar(resto, TOPE_EN_PANTALLA);
  const primera = resto.slice(0, salto);
  // El salto entre las dos cuenta, como contaba al cortar a secas.
  const paraLaPrimera = TOPE_EN_PANTALLA - 1 - Math.min(detras.length, TOPE_EN_PANTALLA / 2);
  const paraLoDeDetras = TOPE_EN_PANTALLA - 1 - Math.min(primera.length, paraLaPrimera);
  return `${recortar(primera, paraLaPrimera)}\n${recortar(detras, paraLoDeDetras)}`;
}

/** Una nota de delante, mientras se junta: la parte de la persona, y si detras iba algo para el modelo. */
interface Nota {
  paraLaPersona: string;
  conMasParaElModelo: boolean;
}

/**
 * Una nota, como le sirve a la persona. La que nombra una salida guardada, hasta el
 * final de la frase que da la ruta, que es donde la parte quien la escribe
 * (`notaConRuta`, en `ejecutor.ts`): lo de detras, como leerla, es para el modelo y
 * sale como « …)». Las demas, enteras. Sin su salto: cada una va en su linea.
 */
function paraLaPersona({ paraLaPersona: texto, conMasParaElModelo }: Nota): string {
  const linea = texto.endsWith("\n") ? texto.slice(0, -1) : texto;
  return conMasParaElModelo ? `${linea}${CORTE})` : recortar(linea, TOPE_EN_PANTALLA);
}

/**
 * Un `correr` por partes, por sus tramos: el marco de delante, las notas (cada una
 * con su parte para el modelo) y lo demas, en su orden. Lo que no tiene notas vuelve
 * entero en `resto`.
 */
function partes(texto: string, datos: DatosDeResultado): { marco: string; notas: string[]; resto: string } {
  let marco = "";
  let resto = "";
  const notas: string[] = [];
  let enCabeza = true;
  let abierta: Nota | null = null;
  const cerrar = (): void => {
    if (abierta) notas.push(paraLaPersona(abierta));
    abierta = null;
  };
  for (const pieza of piezasDe(texto, datos.tramos)) {
    if (pieza.es === "marco" && enCabeza) {
      marco += pieza.texto;
      continue;
    }
    enCabeza = false;
    if (pieza.es === "nota") {
      cerrar();
      abierta = { paraLaPersona: pieza.texto, conMasParaElModelo: false };
    } else if (pieza.es === "notaDelModelo" && abierta) {
      abierta.conMasParaElModelo = true;
    } else {
      cerrar();
      resto += pieza.texto;
    }
  }
  cerrar();
  return { marco, notas, resto };
}

/** Lo que se ensena en la terminal del resultado de la herramienta `nombre`, por sus datos. */
export function resultadoEnPantalla(nombre: string, texto: string, datos: DatosDeResultado): EnPantalla {
  if (texto.length <= TOPE_EN_PANTALLA) return { texto, notas: [] };
  if (nombre !== "correr") return { texto: recortar(texto, TOPE_EN_PANTALLA), notas: [] };
  const { marco, notas, resto } = partes(texto, datos);
  // El marco de `enmarcarSiDaOrdenes` se sigue viendo entero: lo que protege es que se vea.
  return { texto: marco + comoAcaboYLoImpreso(resto), notas };
}

// ── la linea de cada paso y la cabecera del turno ──────────────────────────

/**
 * La linea que separa cada paso en la terminal. Sin tope (`de`: un motor que no lo
 * tiene, como Claude Code) solo el numero: un tope inventado se leeria como dato.
 */
export function lineaDelPaso(n: number, de?: number): string {
  return de === undefined ? `── paso ${n} ──` : `── paso ${n}/${de} ──`;
}

/** Lo que va en gris detras del modelo, en la cabecera del turno. Los pasos, solo si hay tope. */
export function datosDelTurno(carpeta: string, pasos?: number): string {
  return pasos === undefined ? `  ·  ${carpeta}` : `  ·  ${carpeta}  ·  ${pasos} pasos`;
}
