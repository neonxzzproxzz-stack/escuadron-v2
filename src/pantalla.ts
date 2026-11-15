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
 */

import { finDeLaRutaGuardada, partesDeCorrer } from "./ventana/salida.js";

/** Cuanto de un resultado se ensena en la terminal. El modelo ve mas. */
export const TOPE_EN_PANTALLA = 400;

/** La marca de que ahi se corto. */
const CORTE = " …";

/**
 * Hasta donde se sigue una nota detras de la ruta, buscando el final de su frase.
 * Las de `correr` lo tienen a menos de 100 caracteres («…, y el archivo se paro
 * ahi;»); mas alla, se corta en la ruta.
 */
const COLA_DE_LA_NOTA = 120;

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

/**
 * Una nota, como le sirve a la persona. La que nombra una salida guardada, hasta el
 * final de la frase que da la ruta: dos puntos pegados a ella («esta en <ruta>:
 * aqui va recortada…») o el primer punto o punto y coma («en <ruta> estan sus
 * primeras N lineas, y el archivo se paro ahi;»). Por la forma y no por el texto,
 * que es para el modelo y cambia. Las demas, enteras.
 */
function paraLaPersona(nota: string): string {
  const fin = finDeLaRutaGuardada(nota);
  if (fin === -1) return recortar(nota, TOPE_EN_PANTALLA);
  const cola = nota.slice(fin);
  // Un punto entre cifras («1.234 lineas») no acaba la frase.
  const cierre = cola.startsWith(":") ? 0 : cola.search(/[.;](?=[\s)]|$)/);
  const hasta = fin + (cierre > 0 && cierre <= COLA_DE_LA_NOTA ? cierre : 0);
  // Si lo que queda fuera es solo el cierre, ya era corta.
  return /^[.:;]?\)?$/.test(nota.slice(hasta)) ? nota : `${nota.slice(0, hasta)}${CORTE})`;
}

/** Lo que se ensena en la terminal del resultado de la herramienta `nombre`. */
export function resultadoEnPantalla(nombre: string, texto: string): EnPantalla {
  if (texto.length <= TOPE_EN_PANTALLA) return { texto, notas: [] };
  if (nombre !== "correr") return { texto: recortar(texto, TOPE_EN_PANTALLA), notas: [] };
  const { marco, notas, resto } = partesDeCorrer(texto);
  // El marco de `enmarcarSiDaOrdenes` se sigue viendo entero: lo que protege es que se vea.
  return { texto: marco + comoAcaboYLoImpreso(resto), notas: notas.map(paraLaPersona) };
}
