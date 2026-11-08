/**
 * Leer el resultado de un `correr` (`src/ejecutor.ts`, al final de `correr`): su
 * codigo de salida y la linea que lo dice.
 *
 * Lo leen los dos lados: el bucle, para saber si fallo y si verifica algo (el freno
 * de `terminar`), y la ventana, para la cabecera «salida 0» y para no repetir esa
 * linea en la salida. Antes eran dos copias de la misma regex, y las dos buscaban
 * la frase en TODO el texto: un `correr` que acababa en `ERROR` (un corte, un
 * rechazo a media linea) contaba como verificado si lo que imprimio el programa
 * traia «codigo de salida: 0» [visto al hacer el paso B, 02-11], y la ventana le
 * ponia «salida 0» en verde. Un guion de pruebas puede imprimir esa frase.
 *
 * Por eso se lee solo de la CABECERA, que escribe escuadron y va delante de lo
 * impreso. Puro y en la carpeta de la ventana, como `adjuntos.ts`: la ventana no
 * puede cargar nada de fuera de `dist/ventana/`; al reves, si.
 */

/**
 * Lo que pone `enmarcarSiDaOrdenes` (`src/notas.ts`) delante de un resultado que
 * trae texto que da ordenes. Copiado, porque la ventana no carga `notas.ts`: una
 * prueba (`pruebas/salida.test.ts`) mira que casen.
 */
const AVISO_DEL_MARCO = "AVISO: esto trae texto que intenta darte ordenes";
const INICIO_DEL_MARCO = "\n--- contenido, a partir de aqui ---\n";

/** El resultado sin el marco de `enmarcarSiDaOrdenes`, si lo lleva. */
export function sinMarco(resultado: string): string {
  if (!resultado.startsWith(AVISO_DEL_MARCO)) return resultado;
  const inicio = resultado.indexOf(INICIO_DEL_MARCO);
  return inicio === -1 ? resultado : resultado.slice(inicio + INICIO_DEL_MARCO.length);
}

/**
 * La cabecera de una linea que acabo, en el orden en que la escribe `correr`: las
 * notas de escuadron entre parentesis, cada una en su linea (donde esta la salida
 * entera, desde el paso A; el aviso de un `cd` que ya no existe), donde corrio y el
 * codigo. Lo impreso va siempre detras, asi que nada suyo cae aqui. Lo de detras del
 * numero es la explicacion de una tuberia (`1 (lo dio ...)`); sin numero, una senal
 * (`ninguno (lo termino la senal SIGKILL)`), que no es un codigo.
 */
const CABECERA = /^((?:\([^\n]*\)\n){0,2})(en [^\n]* -- )?codigo de salida: (-?\d+)([^\n]*)/;

/** El codigo de salida de un `correr`, o null si no acabo con uno (un `ERROR`, lo que paso a segundo plano). */
export function codigoDeSalida(resultado: string): number | null {
  const encontrado = CABECERA.exec(sinMarco(resultado));
  return encontrado ? Number(encontrado[3]) : null;
}

/**
 * La salida de un `correr` sin la linea de su codigo, que ya va en la cabecera
 * de la ventana (`salida 0`). Solo si va sola en su linea: con el sitio delante o
 * la explicacion de una tuberia detras, dice algo mas y se deja.
 */
export function sinLineaDelCodigo(resultado: string): string {
  const cuerpo = sinMarco(resultado);
  const encontrado = CABECERA.exec(cuerpo);
  if (!encontrado || encontrado[2] || encontrado[4]) return resultado;
  const marco = resultado.slice(0, resultado.length - cuerpo.length);
  const desde = (encontrado[1] ?? "").length;
  const hasta = encontrado[0].length;
  return marco + cuerpo.slice(0, desde) + cuerpo.slice(cuerpo[hasta] === "\n" ? hasta + 1 : hasta);
}
