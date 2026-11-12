/**
 * Edicion quirurgica: buscar un texto exacto y sustituirlo.
 *
 * Por que existe: escribir el archivo entero sale del mismo cupo de tokens que
 * la respuesta del modelo. [medido en el v1] con 8.192 tokens NO cabe un
 * archivo de 45 KB: pierdes la respuesta a medias. Ademas, reemitir 500 lineas
 * para cambiar 3 es caro, lento, y cada reescritura es una ocasion de alterar
 * en silencio codigo que nadie pidio tocar.
 *
 * Las decisiones que hacen que esto sea seguro y no un `replace` con lazo:
 *
 * 1. **Texto exacto, JAMAS numeros de linea.** Los numeros se desplazan en
 *    cuanto cambia algo arriba, y el modelo los cuenta mal. El texto se ancla.
 *
 * 2. **Si aparece dos veces, NO se toca nada.** Es la propiedad importante del
 *    modulo entero. Reemplazar "el primero que aparezca" corrompe archivos de
 *    una forma que nadie nota hasta mucho despues.
 *
 * 3. **Todo o nada.** Se aplica sobre una copia en memoria; si la tercera
 *    falla, el disco no se ha tocado. Un archivo a medio editar es peor que
 *    uno sin editar.
 *
 * 4. **Los errores ensenan a arreglarlo.** Contra un modelo que tarda minutos
 *    por paso, un "no encontrado" a secas quema un paso entero.
 *
 * 5. **Se respetan finales de linea y BOM.** Sin cuidado, cambiar una linea de
 *    un archivo CRLF lo reescribe entero y el diff sale de mil lineas -- un
 *    diff que nadie va a revisar.
 */

import { readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs";

export class EdicionImposible extends Error {}

export interface Edicion {
  viejo: string;
  nuevo: string;
  /** true para sustituir TODAS las apariciones, no solo una. */
  todas?: boolean;
}

export interface Archivo {
  /** Siempre con \n, para poder comparar de un modo. */
  contenido: string;
  /** Lo que usaba el archivo: "\r\n" o "\n". */
  eol: string;
  bom: boolean;
  mezclabaSaltos: boolean;
}

const BOM = "﻿";

/**
 * Lee el archivo dejando constancia de su forma original.
 *
 * Se decodifica en estricto a proposito. Ser permisivo seria comodo para LEER,
 * pero aqui despues se ESCRIBE: cada byte que no fuera UTF-8 volveria al disco
 * convertido en U+FFFD y el archivo quedaria corrompido en silencio. Mejor
 * negarse y decirlo.
 */
export function cargar(ruta: string): Archivo {
  const crudo = readFileSync(ruta);
  let texto = crudo.toString("utf8");

  const bom = texto.startsWith(BOM);
  if (bom) texto = texto.slice(1);

  // Node no lanza al decodificar UTF-8 invalido: mete U+FFFD. Como despues se
  // escribe, hay que detectarlo a mano o se corrompe el archivo en silencio.
  if (texto.includes("�")) {
    throw new EdicionImposible(
      `'${ruta}' no es UTF-8 valido. No lo edito: escribirlo de vuelta lo corromperia.`,
    );
  }

  const crlf = (texto.match(/\r\n/g) ?? []).length;
  const lf = (texto.match(/\n/g) ?? []).length - crlf;
  return {
    contenido: texto.replace(/\r\n/g, "\n"),
    eol: crlf > lf ? "\r\n" : "\n",
    bom,
    mezclabaSaltos: crlf > 0 && lf > 0,
  };
}

/**
 * Escribe devolviendo el final de linea y el BOM que tenia.
 *
 * Se escribe primero a un temporal al lado y luego se reemplaza de golpe. Si
 * el proceso muere a mitad, el original sigue entero: sin esto, un corte deja
 * el archivo truncado y el trabajo perdido.
 */
export function guardar(ruta: string, archivo: Archivo, contenido: string): void {
  const datos = (archivo.bom ? BOM : "") + contenido.replace(/\n/g, archivo.eol);
  const temporal = `${ruta}.editando`;
  try {
    writeFileSync(temporal, datos, "utf8");
    renameSync(temporal, ruta);
  } finally {
    try {
      unlinkSync(temporal);
    } catch {
      /* ya no esta: es lo normal, el rename se lo llevo */
    }
  }
}

function cuentaApariciones(texto: string, aguja: string): number {
  if (!aguja) return 0;
  let total = 0;
  let desde = 0;
  for (;;) {
    const donde = texto.indexOf(aguja, desde);
    if (donde === -1) return total;
    total++;
    desde = donde + aguja.length;
  }
}

function lineaDe(texto: string, posicion: number): number {
  return texto.slice(0, posicion).split("\n").length;
}

/** Las lineas donde aparece, para poder decirle al modelo cuales desambiguar. */
function dondeAparece(texto: string, aguja: string, tope: number): number[] {
  const sitios: number[] = [];
  let desde = 0;
  while (sitios.length < tope) {
    const donde = texto.indexOf(aguja, desde);
    if (donde === -1) break;
    sitios.push(lineaDe(texto, donde));
    desde = donde + aguja.length;
  }
  return sitios;
}

/**
 * Aplica las ediciones sobre una copia. Devuelve el contenido nuevo y cuantas
 * sustituciones hizo cada una. Si alguna falla, lanza y NADA se ha tocado.
 */
export function aplicar(archivo: Archivo, ediciones: Edicion[]): {
  contenido: string;
  veces: number[];
} {
  let contenido = archivo.contenido;
  const veces: number[] = [];

  for (const [indice, edicion] of ediciones.entries()) {
    // El modelo manda el texto con \n; el archivo ya esta normalizado igual.
    const viejo = edicion.viejo.replace(/\r\n/g, "\n");
    const nuevo = edicion.nuevo.replace(/\r\n/g, "\n");

    if (!viejo) {
      throw new EdicionImposible(
        `La edicion ${indice + 1} tiene \`viejo\` vacio. Para crear un archivo ` +
        `desde cero usa escribir_archivo.`,
      );
    }

    const cuantas = cuentaApariciones(contenido, viejo);

    if (cuantas === 0) {
      throw new EdicionImposible(pistaDeNoEncontrado(contenido, viejo, indice));
    }
    if (cuantas > 1 && !edicion.todas) {
      const lineas = dondeAparece(contenido, viejo, 6);
      throw new EdicionImposible(
        `La edicion ${indice + 1} no es unica: ese texto aparece ${cuantas} veces ` +
        `(lineas ${lineas.join(", ")}${cuantas > lineas.length ? ", ..." : ""}). ` +
        `NO se ha tocado nada. Anade lineas de alrededor hasta que sea unico, o ` +
        `manda \`todas: true\` si de verdad quieres cambiarlas todas.`,
      );
    }

    const antes = contenido;
    contenido = edicion.todas
      ? contenido.split(viejo).join(nuevo)
      : contenido.replace(viejo, () => nuevo);
    // [revision del 10-11, con el modelo de mentira] `viejo` igual a `nuevo` decia
    // «Editado: 1 sustitucion(es)» y reescribia el archivo: el modelo creia que habia
    // arreglado algo. Una sola que no cambia nada tumba todas, como cualquier otro
    // fallo: el modelo cree que hizo algo que no hizo.
    if (contenido === antes) {
      throw new EdicionImposible(
        `La edicion ${indice + 1} no cambia nada: \`viejo\` y \`nuevo\` son el mismo texto` +
        `${edicion.viejo === edicion.nuevo ? "" : " (solo cambia el final de linea, y el archivo conserva el suyo)"}. ` +
        `NO se ha tocado nada. Si querias cambiar algo, \`nuevo\` tiene que traer el texto ya ` +
        `cambiado; si el archivo ya esta como lo quieres, no hace falta editarlo.`,
      );
    }
    veces.push(edicion.todas ? cuantas : 1);
  }

  // Cada una cambia algo, pero juntas se deshacen: el archivo quedaria como estaba.
  if (contenido === archivo.contenido) {
    throw new EdicionImposible(
      `Las ${ediciones.length} ediciones se anulan entre si: el archivo quedaria exactamente como ` +
      `estaba. NO se ha tocado nada. Vuelve a leer la zona y manda solo el cambio que quieres.`,
    );
  }

  return { contenido, veces };
}

/**
 * El texto tal y como esta en el archivo, cuando lo unico que baila es la
 * indentacion. Devuelve null si no lo encuentra asi.
 */
function textoExactoEquivalente(contenido: string, viejo: string): string | null {
  const buscadas = viejo.split("\n").map((l) => l.trim());
  const lineas = contenido.split("\n");
  for (let i = 0; i + buscadas.length <= lineas.length; i++) {
    let casa = true;
    for (let j = 0; j < buscadas.length; j++) {
      if (lineas[i + j]!.trim() !== buscadas[j]) {
        casa = false;
        break;
      }
    }
    if (casa) return lineas.slice(i, i + buscadas.length).join("\n");
  }
  return null;
}

/**
 * El error que ensena a arreglarlo. Contra un modelo a minutos por paso, un
 * "no encontrado" a secas es un paso tirado.
 */
function pistaDeNoEncontrado(contenido: string, viejo: string, indice: number): string {
  const base = `La edicion ${indice + 1} no encontro su texto. NO se ha tocado nada.`;

  // El fallo mas comun con diferencia: la indentacion.
  const sinSangria = viejo.split("\n").map((l) => l.trim()).join("\n");
  const contenidoSinSangria = contenido.split("\n").map((l) => l.trim()).join("\n");
  if (sinSangria && contenidoSinSangria.includes(sinSangria)) {
    // Y se le DA el texto, no se le manda a buscarlo. [medido, corriendo de
    // verdad] Con un "esta pero con otra indentacion" a secas, el agente
    // reintento TRES veces seguidas y agoto el turno: sin ver cual era la
    // indentacion buena, cada intento es otra adivinanza. Con el texto
    // delante, es una correccion de un paso.
    //
    // No se aplica solo, a proposito: en un lenguaje donde la sangria es
    // sintaxis, "arreglarsela" es cambiar lo que el modelo pidio.
    const exacto = textoExactoEquivalente(contenido, viejo);
    if (exacto !== null) {
      return `${base}\nEl texto esta, pero con OTRA indentacion. Este es el texto exacto ` +
        `del archivo: copialo tal cual entre las lineas de guiones, sin ellas.\n` +
        `-----\n${exacto}\n-----`;
    }
    return `${base}\nEl texto SI esta, pero con otra indentacion. Vuelve a leer esa zona ` +
      `y copia el contenido que va DESPUES del \`|\`, con sus espacios.`;
  }

  // La primera linea suele bastar para situarlo.
  const primera = viejo.split("\n")[0]!.trim();
  if (primera.length > 3) {
    const lineas = contenido.split("\n");
    for (let i = 0; i < lineas.length; i++) {
      if (lineas[i]!.trim() === primera) {
        return `${base}\nLa linea ${i + 1} empieza igual, pero lo que sigue no coincide. ` +
          `Vuelve a leer esa zona con leer_archivo y copia el texto exacto.`;
      }
    }
  }
  return `${base}\nVuelve a leer el archivo: puede que ya lo hayas cambiado.`;
}

/** Un resumen corto del cambio. El modelo no necesita el diff entero. */
export function resumen(antes: string, despues: string): string {
  const a = antes.split("\n").length;
  const d = despues.split("\n").length;
  const delta = d - a;
  const cambio = delta === 0 ? "mismas lineas" : delta > 0 ? `+${delta} lineas` : `${delta} lineas`;
  return `(${antes.length} -> ${despues.length} caracteres, ${cambio})`;
}
