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
 * 3. **Todo o nada.** Se aplica sobre una copia en memoria y se escribe de
 *    golpe; si algo falla, el disco no se ha tocado. Un archivo a medio editar
 *    es peor que uno sin editar. Es UNA edicion por llamada (usuario, 12-11,
 *    como la de Claude Code): varios cambios son varias llamadas, y cada una
 *    ve lo que dejo la anterior.
 *
 * 4. **Los errores ensenan a arreglarlo.** Contra un modelo que tarda minutos
 *    por paso, un "no encontrado" a secas quema un paso entero.
 *
 * 5. **Se respetan finales de linea y BOM.** Sin cuidado, cambiar una linea de
 *    un archivo CRLF lo reescribe entero y el diff sale de mil lineas -- un
 *    diff que nadie va a revisar.
 */

import { readFileSync, writeFileSync, renameSync, unlinkSync } from "node:fs";

/**
 * La linea que abre la zona editada en el resultado de `editar_archivo`. Vivia en
 * `ventana/filas.ts`, porque la ventana la buscaba en el texto para no repetir bajo
 * el diff lo que el diff ya ensena; desde el 15-11-2026 eso lo dicen los datos del
 * resultado (`loDiceElDiff`, `caja.ts`), y es solo texto para el modelo.
 */
export const ZONA_EDITADA = "Asi queda, con su alrededor (para seguir editando ahi no hace falta releerlo):";

export class EdicionImposible extends Error {}

/** Un trozo del texto, `[inicio, fin)` en caracteres. */
export type Tramo = [number, number];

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

/** Donde empieza cada aparicion, sin solaparse y de izquierda a derecha, como `split`. */
function posiciones(texto: string, aguja: string, tope: number): number[] {
  const sitios: number[] = [];
  for (let donde = texto.indexOf(aguja); donde !== -1 && sitios.length < tope; donde = texto.indexOf(aguja, donde + aguja.length)) {
    sitios.push(donde);
  }
  return sitios;
}

/**
 * `ESCUADRON_EDICION_ESTRICTA=1` apaga el ajuste tolerante Nivel 2 (`trimEnd`) para
 * comparar A/B en `medir.js`. Se lee en cada llamada, no al cargar.
 */
export function edicionEstricta(): boolean {
  return process.env["ESCUADRON_EDICION_ESTRICTA"] === "1";
}

/**
 * Busca ventanas de lineas completas que coincidan con `viejo` normalizando solo
 * espacios al final de cada linea (`trimEnd()`), preservando la sangria inicial.
 */
function coincidenciasTrimEnd(
  contenido: string,
  viejo: string,
): Array<{ inicio: number; fin: number; linea: number }> {
  const terminaConSalto = viejo.endsWith("\n");
  const cuerpo = terminaConSalto ? viejo.slice(0, -1) : viejo;
  const buscadas = cuerpo.split("\n").map((l) => l.trimEnd());
  if (!buscadas.some((l) => l.length > 0)) return [];

  const lineas = contenido.split("\n");
  // Si `viejo` termina en `\n`, la ventana debe tener un salto real detras en `contenido`.
  const maxInicio = terminaConSalto ? lineas.length - buscadas.length - 1 : lineas.length - buscadas.length;
  if (maxInicio < 0) return [];

  const inicios: number[] = [];
  let offset = 0;
  for (let i = 0; i < lineas.length; i++) {
    inicios.push(offset);
    offset += lineas[i]!.length + 1;
  }

  const hallazgos: Array<{ inicio: number; fin: number; linea: number }> = [];
  for (let i = 0; i <= maxInicio; i++) {
    let casa = true;
    for (let j = 0; j < buscadas.length; j++) {
      if (lineas[i + j]!.trimEnd() !== buscadas[j]) {
        casa = false;
        break;
      }
    }
    if (!casa) continue;
    const inicio = inicios[i]!;
    const ultimaIdx = i + buscadas.length - 1;
    const fin = inicios[ultimaIdx]! + lineas[ultimaIdx]!.length + (terminaConSalto ? 1 : 0);
    hallazgos.push({ inicio, fin, linea: i + 1 });
  }
  return hallazgos;
}

/**
 * Aplica la edicion sobre una copia. Devuelve el contenido nuevo, cuantas
 * sustituciones hizo y los tramos que cambiaron, en el contenido nuevo. Si
 * falla, lanza y NADA se ha tocado.
 */
export function aplicar(
  archivo: Archivo,
  edicion: Edicion,
  tapar?: (linea: string) => string,
  ruta?: string,
): {
  contenido: string;
  veces: number;
  tramos: Tramo[];
  ajuste?: "trimEnd";
} {
  const contenido = archivo.contenido;
  // El modelo manda el texto con \n; el archivo ya esta normalizado igual.
  const viejo = edicion.viejo.replace(/\r\n/g, "\n");
  const nuevo = edicion.nuevo.replace(/\r\n/g, "\n");

  if (!viejo) {
    throw new EdicionImposible(
      "`viejo` esta vacio, asi que NO se ha tocado nada. Para crear un archivo desde cero usa " +
      "escribir_archivo; para anadir algo, pon en `viejo` un trozo que este al lado y en `nuevo` " +
      "ese trozo con lo anadido.",
    );
  }

  const cuantas = cuentaApariciones(contenido, viejo);

  if (cuantas === 0) {
    // Nivel 2 (`trimEnd`): solo si Nivel 1 dio 0, `!todas`, no esta apagado y no es
    // Markdown (donde dos espacios al final de linea significan `<br>`).
    const esMarkdown = Boolean(ruta && /\.(?:md|markdown)$/i.test(ruta));
    if (!edicion.todas && !edicionEstricta() && !esMarkdown) {
      const sitiosN2 = coincidenciasTrimEnd(contenido, viejo);
      if (sitiosN2.length === 1) {
        const match = sitiosN2[0]!;
        const hecho = contenido.slice(0, match.inicio) + nuevo + contenido.slice(match.fin);
        if (hecho === contenido) {
          throw new EdicionImposible(
            `No cambia nada: \`viejo\` y \`nuevo\` son el mismo texto` +
            `${edicion.viejo === edicion.nuevo ? "" : " (solo cambia el final de linea, y el archivo conserva el suyo)"}. ` +
            `NO se ha tocado nada. Si querias cambiar algo, \`nuevo\` tiene que traer el texto ya ` +
            `cambiado; si el archivo ya esta como lo quieres, no hace falta editarlo.`,
          );
        }
        return {
          contenido: hecho,
          veces: 1,
          tramos: [[match.inicio, match.inicio + nuevo.length]],
          ajuste: "trimEnd",
        };
      }
      if (sitiosN2.length > 1) {
        const lineas = sitiosN2.slice(0, 6).map((s) => s.linea);
        throw new EdicionImposible(
          `\`viejo\` coincide ${sitiosN2.length} veces al ignorar espacios al final de linea ` +
          `(lineas ${lineas.join(", ")}${sitiosN2.length > lineas.length ? ", ..." : ""}). ` +
          `NO se ha tocado nada. Anade lineas de alrededor hasta que sea unico.`,
        );
      }
    }
    throw new EdicionImposible(pistaDeNoEncontrado(contenido, viejo, tapar));
  }
  if (cuantas > 1 && !edicion.todas) {
    const lineas = dondeAparece(contenido, viejo, 6);
    throw new EdicionImposible(
      `\`viejo\` aparece ${cuantas} veces ` +
      `(lineas ${lineas.join(", ")}${cuantas > lineas.length ? ", ..." : ""}). ` +
      `NO se ha tocado nada. Anade lineas de alrededor hasta que sea unico, o ` +
      `manda \`todas: true\` si de verdad quieres cambiarlas todas.`,
    );
  }

  // A mano y no con `split`/`replace`: hace falta saber DONDE queda cada sustitucion
  // para ensenarla (`zona`). Las mismas apariciones que `split`, y la primera sin `todas`.
  const sitios = posiciones(contenido, viejo, edicion.todas ? Infinity : 1);
  let hecho = "";
  let ultimo = 0;
  const tramos: Tramo[] = [];
  for (const sitio of sitios) {
    hecho += contenido.slice(ultimo, sitio);
    tramos.push([hecho.length, hecho.length + nuevo.length]);
    hecho += nuevo;
    ultimo = sitio + viejo.length;
  }
  hecho += contenido.slice(ultimo);
  // [revision del 10-11, con el modelo de mentira] `viejo` igual a `nuevo` decia
  // «Editado: 1 sustitucion(es)» y reescribia el archivo: el modelo creia que habia
  // arreglado algo.
  if (hecho === contenido) {
    throw new EdicionImposible(
      `No cambia nada: \`viejo\` y \`nuevo\` son el mismo texto` +
      `${edicion.viejo === edicion.nuevo ? "" : " (solo cambia el final de linea, y el archivo conserva el suyo)"}. ` +
      `NO se ha tocado nada. Si querias cambiar algo, \`nuevo\` tiene que traer el texto ya ` +
      `cambiado; si el archivo ya esta como lo quieres, no hace falta editarlo.`,
    );
  }

  return { contenido: hecho, veces: edicion.todas ? cuantas : 1, tramos };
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

const CONTEXTO_PISTA = 3;
const TOPE_LINEAS_PISTA = 30;
const TOPE_CARACTERES_PISTA = 3_000;
/** Umbral de parecido (Dice sobre bigramas): por debajo no se pegan lineas al azar. */
const PARECIDO_MINIMO = 0.65;

/** Coeficiente de Dice sobre pares de caracteres contiguos: lineal, sin regex ni falsos positivos en cadenas cortas. */
function parecidoDeLineas(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  // Si los largos difieren demasiado, el maximo posible ya queda bajo el umbral.
  const maxPosible = (2 * Math.min(a.length - 1, b.length - 1)) / (a.length - 1 + b.length - 1);
  if (maxPosible < PARECIDO_MINIMO) return 0;
  const pares = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const par = a.slice(i, i + 2);
    pares.set(par, (pares.get(par) ?? 0) + 1);
  }
  let comunes = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const par = b.slice(i, i + 2);
    const quedan = pares.get(par) ?? 0;
    if (quedan > 0) {
      comunes++;
      pares.set(par, quedan - 1);
    }
  }
  return (2 * comunes) / (a.length - 1 + b.length - 1);
}

/**
 * Formatea las lineas reales del archivo (indices 0-based inclusive) con el mismo
 * formato que `leer_archivo` y tope en los tres ejes: permite corregir la edicion
 * en el paso siguiente sin gastar un paso extra releyendo el archivo.
 */
function bloqueDePista(
  lineas: string[],
  desde: number,
  hasta: number,
  tapar?: (linea: string) => string,
): string {
  const inicio = Math.max(0, desde);
  const fin = Math.min(lineas.length - 1, hasta);
  const salida: string[] = [];
  let caracteres = 0;
  let ultima = inicio - 1;

  for (let i = inicio; i <= fin; i++) {
    if (salida.length >= TOPE_LINEAS_PISTA) break;
    let texto = lineas[i]!;
    if (tapar) texto = tapar(texto);
    if (texto.length > TOPE_LINEA_ZONA) {
      texto = `${texto.slice(0, TOPE_LINEA_ZONA)} … (linea recortada; tenia ${texto.length} caracteres)`;
    }
    const fila = `${String(i + 1).padStart(5)}|${texto}`;
    if (salida.length > 0 && caracteres + fila.length + 1 > TOPE_CARACTERES_PISTA) break;
    salida.push(fila);
    caracteres += fila.length + 1;
    ultima = i;
  }

  if (ultima < fin) {
    salida.push(
      `... (recortado; usa leer_archivo con desde=${ultima + 2} hasta=${fin + 1} si necesitas mas)`,
    );
  }
  return salida.join("\n");
}

/**
 * Situa la zona mas parecida a `viejo` dentro de `lineas` cuando fallo el ajuste
 * exacto, para devolverla en el propio error en vez de mandar a releer.
 */
function zonaMasParecida(
  lineas: string[],
  buscadas: string[],
): { desde: number; hasta: number; aviso: string } | null {
  const recortadas = lineas.map((l) => l.trim());
  const primera = buscadas[0] ?? "";

  // 1. La primera linea coincide exacta (sin sangria): si aparece varias veces,
  // gana el sitio donde casan mas lineas de `viejo` detras.
  if (primera.length > 3) {
    let mejor = -1;
    let mejorCoincidencias = -1;
    for (let i = 0; i < recortadas.length; i++) {
      if (recortadas[i] !== primera) continue;
      let coinciden = 0;
      for (let j = 0; j < buscadas.length && i + j < recortadas.length; j++) {
        if (buscadas[j] && recortadas[i + j] === buscadas[j]) coinciden++;
      }
      if (coinciden > mejorCoincidencias) {
        mejorCoincidencias = coinciden;
        mejor = i;
      }
    }
    if (mejor !== -1) {
      return {
        desde: mejor - CONTEXTO_PISTA,
        hasta: mejor + Math.max(buscadas.length, 1) - 1 + CONTEXTO_PISTA,
        aviso: `La linea ${mejor + 1} empieza igual, pero lo que sigue no coincide.`,
      };
    }
  }

  // 2. La primera linea fallo, pero otra linea distintiva del bloque si coincide.
  if (buscadas.length > 1) {
    const candidatos = new Map<number, number>();
    for (let k = 1; k < buscadas.length; k++) {
      const ancla = buscadas[k]!;
      if (ancla.length <= 5) continue;
      for (let i = 0; i < recortadas.length; i++) {
        if (recortadas[i] !== ancla) continue;
        const inicio = i - k;
        if (candidatos.has(inicio)) continue;
        let puntos = 0;
        for (let j = 0; j < buscadas.length; j++) {
          const fila = inicio + j;
          if (fila >= 0 && fila < recortadas.length && buscadas[j] && recortadas[fila] === buscadas[j]) {
            puntos += buscadas[j]!.length > 5 ? 2 : 1;
          }
        }
        candidatos.set(inicio, puntos);
      }
    }
    let mejorInicio = -1;
    let mejorPuntos = 0;
    for (const [inicio, puntos] of candidatos) {
      if (puntos > mejorPuntos) {
        mejorPuntos = puntos;
        mejorInicio = inicio;
      }
    }
    if (mejorPuntos > 0) {
      const anclaLinea = Math.max(0, mejorInicio);
      return {
        desde: anclaLinea - CONTEXTO_PISTA,
        hasta: anclaLinea + buscadas.length - 1 + CONTEXTO_PISTA,
        aviso: `Lo mas parecido esta alrededor de la linea ${anclaLinea + 1}.`,
      };
    }
  }

  // 3. Ninguna linea exacta: busca la linea mas parecida a la mas larga de `viejo`
  // (p. ej. una errata en un valor o nombre dentro de una sola linea).
  let anclaIdx = -1;
  let ancla = "";
  for (let k = 0; k < buscadas.length; k++) {
    if (buscadas[k]!.length > ancla.length) {
      ancla = buscadas[k]!;
      anclaIdx = k;
    }
  }
  if (ancla.length >= 8) {
    let mejorLinea = -1;
    let mejorPuntaje = PARECIDO_MINIMO;
    for (let i = 0; i < recortadas.length; i++) {
      const candidata = recortadas[i]!;
      if (candidata.length < 4) continue;
      const puntaje = parecidoDeLineas(ancla, candidata);
      if (puntaje >= mejorPuntaje) {
        mejorPuntaje = puntaje;
        mejorLinea = i;
      }
    }
    if (mejorLinea !== -1) {
      const inicio = Math.max(0, mejorLinea - anclaIdx);
      return {
        desde: inicio - CONTEXTO_PISTA,
        hasta: inicio + buscadas.length - 1 + CONTEXTO_PISTA,
        aviso: `Lo mas parecido esta alrededor de la linea ${mejorLinea + 1}.`,
      };
    }
  }

  return null;
}

/**
 * El error que ensena a arreglarlo. Contra un modelo a minutos por paso, un
 * "no encontrado" a secas es un paso tirado.
 */
function pistaDeNoEncontrado(
  contenido: string,
  viejo: string,
  tapar?: (linea: string) => string,
): string {
  const base = "No se encontro `viejo` en el archivo. NO se ha tocado nada.";

  // El fallo mas comun con diferencia: la indentacion.
  const buscadas = viejo.split("\n").map((l) => l.trim());
  const sinSangria = buscadas.join("\n");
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
      const visible = tapar ? exacto.split("\n").map(tapar).join("\n") : exacto;
      return `${base}\nEl texto esta, pero con OTRA indentacion. Este es el texto exacto ` +
        `del archivo: copialo tal cual entre las lineas de guiones, sin ellas.\n` +
        `-----\n${visible}\n-----`;
    }
    return `${base}\nEl texto SI esta, pero con otra indentacion. Vuelve a leer esa zona ` +
      `y copia el contenido que va DESPUES del \`|\`, con sus espacios.`;
  }

  const lineas = contenido.split("\n");
  const cerca = zonaMasParecida(lineas, buscadas);
  if (cerca !== null) {
    const bloque = bloqueDePista(lineas, cerca.desde, cerca.hasta, tapar);
    return (
      `${base}\n${cerca.aviso} Esto es lo que hay ahora en esa zona ` +
      `(copia el texto que va DESPUES del \`|\`, con sus espacios):\n${bloque}`
    );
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

// ── La zona editada ─────────────────────────────────────────────────────────

/**
 * Lo que se ensena tras editar, con tope en los tres ejes como todo lo que entra al
 * contexto. [SUPUESTO, sin medir: los numeros salen de que una zona tipica, una
 * funcion cambiada, son 20-40 lineas, y de que releer un archivo mediano son ~12.000
 * caracteres; el A/B del banco con `ESCUADRON_SIN_ZONA` dira si compensa.]
 */
export const CONTEXTO_ZONA = 3;
export const TOPE_LINEAS_ZONA = 60;
export const TOPE_CARACTERES_ZONA = 6_000;
/** Mas que esto en una linea es generado o minificado, y se comeria el tope de caracteres. */
export const TOPE_LINEA_ZONA = 500;
/** Cuantas zonas de las que no caben se nombran una a una; si son mas, de donde a donde. */
const ZONAS_NOMBRADAS = 10;

/**
 * `ESCUADRON_SIN_ZONA=1` quita la zona del resultado y su frase del esquema: solo
 * existe para medir con y sin (`medir.js`), como `ESCUADRON_SIN_AVISO`. Se lee en
 * cada llamada, no al cargar.
 */
export function zonaApagada(): boolean {
  return process.env["ESCUADRON_SIN_ZONA"] === "1";
}

/** Las lineas de cada tramo, de la primera a la ultima, con su alrededor y juntas si se tocan. */
function zonasDe(contenido: string, tramos: Tramo[]): Array<[number, number]> {
  const saltos: number[] = [];
  for (let i = contenido.indexOf("\n"); i !== -1; i = contenido.indexOf("\n", i + 1)) saltos.push(i);
  const total = saltos.length + 1;
  // La linea de una posicion: una mas que los saltos que tiene delante. Por busqueda
  // binaria: un `todas` con mil apariciones en un archivo grande son mil preguntas.
  const lineaDe = (posicion: number): number => {
    let bajo = 0;
    let alto = saltos.length;
    while (bajo < alto) {
      const medio = (bajo + alto) >> 1;
      if (saltos[medio]! < posicion) bajo = medio + 1;
      else alto = medio;
    }
    return bajo + 1;
  };
  const zonas = tramos
    .map(([inicio, fin]): [number, number] => {
      const primera = lineaDe(inicio);
      // Un tramo vacio (se borro algo) se ensena donde quedo el corte.
      const ultima = fin > inicio ? lineaDe(fin - 1) : primera;
      return [Math.max(1, primera - CONTEXTO_ZONA), Math.min(total, ultima + CONTEXTO_ZONA)];
    })
    .sort((a, b) => a[0] - b[0]);
  const juntas: Array<[number, number]> = [];
  for (const zona of zonas) {
    const anterior = juntas.at(-1);
    if (anterior && zona[0] <= anterior[1] + 1) anterior[1] = Math.max(anterior[1], zona[1]);
    else juntas.push([...zona]);
  }
  return juntas;
}

/**
 * Como queda cada zona cambiada, en el formato de `leer_archivo` (numero, `|` y la
 * linea), con unas lineas de alrededor, para encadenar la edicion siguiente sin
 * releer. [handoff §3.11, trazas de `firma`] Nemotron releia el archivo antes de
 * cada edicion: el resultado no le decia como habia quedado ni en que lineas.
 *
 * Lo que no cabe se dice, con como verlo: si no, el modelo cree que eso era todo.
 * Una zona mas larga que lo que queda ensena sus DOS bordes: es lo que se pega al
 * resto del archivo, y por el final sigue lo que manda `escribir_archivo` con un
 * archivo que no cabe (sustituir el final por el trozo nuevo y ese final); el medio
 * es lo que el modelo acaba de escribir. `tapar`, para un archivo de claves: se
 * ensena como al leerlo.
 */
export function zona(ruta: string, contenido: string, tramos: Tramo[], tapar?: (linea: string) => string): string {
  const lineas = contenido.split("\n");
  const total = lineas.length;
  const zonas = zonasDe(contenido, tramos);
  const fila = (numero: number): string => {
    let texto = lineas[numero - 1]!;
    if (tapar) texto = tapar(texto);
    if (texto.length > TOPE_LINEA_ZONA) {
      texto = `${texto.slice(0, TOPE_LINEA_ZONA)} … (linea recortada; tenia ${texto.length} caracteres)`;
    }
    return `${String(numero).padStart(5)}|${texto}`;
  };
  const cabecera = (desde: number, hasta: number): string => `${ruta}: lineas ${desde}-${hasta} de ${total}`;
  const hueco = (desde: number, hasta: number): string =>
    `(lineas ${desde}-${hasta} sin ensenar: leer_archivo con desde=${desde} hasta=${hasta} si las necesitas)`;
  /** Lo que ocupa un trozo en el resultado, con su salto. */
  const largo = (texto: string): number => texto.length + 1;

  const partes = [ZONA_EDITADA];
  let quedanLineas = TOPE_LINEAS_ZONA;
  let quedanCaracteres = TOPE_CARACTERES_ZONA;
  let cual = 0;
  for (; cual < zonas.length; cual++) {
    const [desde, hasta] = zonas[cual]!;
    const filas = [];
    for (let numero = desde; numero <= hasta; numero++) filas.push(fila(numero));
    const entera = largo(cabecera(desde, hasta)) + filas.reduce((suma, f) => suma + largo(f), 0);
    if (filas.length <= quedanLineas && entera <= quedanCaracteres) {
      partes.push(cabecera(desde, hasta), ...filas);
      quedanLineas -= filas.length;
      quedanCaracteres -= entera;
      continue;
    }
    // No cabe entera: cabeza y cola a la vez, una linea de cada lado por turno, con
    // sitio para dos cabeceras y la nota del hueco (con los numeros mas largos).
    let caracteres = quedanCaracteres - 2 * largo(cabecera(hasta, hasta)) - largo(hueco(hasta, hasta));
    let lineasLibres = quedanLineas;
    let cabeza = desde - 1; // la ultima de la cabeza
    let cola = hasta + 1; // la primera de la cola
    for (let deCabeza = true; cabeza + 1 < cola; deCabeza = !deCabeza) {
      const numero = deCabeza ? cabeza + 1 : cola - 1;
      const coste = largo(filas[numero - desde]!);
      if (lineasLibres < 1 || coste > caracteres) break;
      lineasLibres--;
      caracteres -= coste;
      if (deCabeza) cabeza = numero;
      else cola = numero;
    }
    const ensenadas = cabeza - desde + 1 + (hasta - cola + 1);
    // Menos de lo minimo (la linea cambiada y su alrededor) no orienta: mejor nombrarla
    // con las que no caben. La primera entra siempre: un resultado sin zona no ensena nada.
    if (cual > 0 && ensenadas < Math.min(hasta - desde + 1, 2 * CONTEXTO_ZONA + 1)) break;
    if (cabeza >= desde) partes.push(cabecera(desde, cabeza), ...filas.slice(0, cabeza - desde + 1));
    if (cabeza + 1 < cola) partes.push(hueco(cabeza + 1, cola - 1));
    if (cola <= hasta) partes.push(cabecera(cola, hasta), ...filas.slice(cola - desde));
    // Lo que quede no da para otra zona que se entienda.
    cual++;
    break;
  }

  const sinEnsenar = zonas.slice(cual);
  if (sinEnsenar.length) {
    const donde = sinEnsenar.length <= ZONAS_NOMBRADAS
      ? `en las lineas ${sinEnsenar.map(([desde, hasta]) => `${desde}-${hasta}`).join(", ")}`
      : `entre las lineas ${sinEnsenar[0]![0]} y ${sinEnsenar.at(-1)![1]}`;
    partes.push(
      `(${sinEnsenar.length} ${sinEnsenar.length === 1 ? "zona mas" : "zonas mas"} sin ensenar, ${donde}: ` +
      `leer_archivo con desde y hasta si las necesitas.)`,
    );
  }
  return partes.join("\n");
}
