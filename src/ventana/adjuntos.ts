/**
 * Los archivos que la persona adjunta desde la caja de la ventana (el «+», como
 * en Claude): que se admite y como viajan dentro del mensaje.
 *
 * Puro, y en la carpeta de la ventana, porque lo usan los dos lados: la ventana,
 * para decir que no en cuanto se elige el archivo (no al enviar); el servidor,
 * para no fiarse de ella; y la sesion, para repintar. La ventana no puede cargar
 * nada de fuera de `dist/ventana/` (es lo unico que se sirve); al reves, si.
 *
 * El contenido va DENTRO del mensaje del usuario, como texto: el historial, el
 * hilo guardado y el modelo no conocen otra cosa. Por eso el formato se tiene
 * que poder deshacer (`separarAdjuntos`): al repintar, la persona ve lo que
 * escribio y una ficha por archivo, no las 2.000 lineas de su CSV. **Los textos
 * de `CABECERA` no se cambian**: los reconoce en los hilos ya guardados.
 *
 * Imagenes, todavia no (usuario, 03-11-2026): el motor solo manda texto. Se
 * dice al elegirla, y no se ofrece una opcion apagada (no se pone nada que no
 * funcione).
 */

export interface Adjunto {
  nombre: string;
  contenido: string;
}

/** Lo que se pinta de un adjunto: su ficha, sin el contenido. */
export interface AdjuntoVisto {
  nombre: string;
  lineas: number;
}

/** Cuantos archivos en un mensaje. */
export const TOPE_ADJUNTOS = 10;
/**
 * Caracteres entre TODOS los de un mensaje: lo de una lectura entera
 * (`TOPE_CARACTERES_LECTURA`, `lectura.ts`), unos 15.000 tokens. El mensaje del
 * usuario no se encoge nunca, y se paga en cada llamada mientras siga en el
 * historial: uno mas grande se le pide al agente, que lo lee por tramos.
 */
export const TOPE_CARACTERES_ADJUNTOS = 60_000;
/** Lineas de un archivo: un CSV de lineas cortas cabria en los caracteres y no en esto. */
export const TOPE_LINEAS_ADJUNTO = 2_000;
/** El largo de linea de leer (`TOPE_LINEA_LECTURA`): mas que esto es un minificado. */
export const TOPE_LINEA_ADJUNTO = 2_000;
export const TOPE_NOMBRE_ADJUNTO = 200;
/**
 * Lo que se mira antes de leer el archivo: un caracter UTF-8 son 4 bytes como
 * mucho, asi que con mas no hay forma de que quepa. Sin esto, elegir un video
 * de 2 GB lo cargaba entero en la ventana para decir que no.
 */
export const TOPE_BYTES_ADJUNTO = TOPE_CARACTERES_ADJUNTOS * 4;

/** Las imagenes que se reconocen por la extension cuando el sistema no da el tipo. */
const IMAGENES = /\.(png|jpe?g|gif|webp|bmp|ico|heic|heif|avif|tiff?)$/i;

/** Si es una imagen. Un SVG no: es XML, texto que el agente lee y edita. */
export function esImagen(nombre: string, tipo = ""): boolean {
  if (/^image\/svg/i.test(tipo) || /\.svg$/i.test(nombre)) return false;
  return /^image\//i.test(tipo) || IMAGENES.test(nombre);
}

/** El texto tal y como viaja: sin BOM y con saltos `\n` (los `\r` cuestan tokens y nadie los lee). */
export function normalizarAdjunto(contenido: string): string {
  return contenido.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function contarLineas(contenido: string): number {
  if (!contenido) return 0;
  const lineas = contenido.split("\n").length;
  return contenido.endsWith("\n") ? lineas - 1 : lineas;
}

/** «60.000»: los topes se dicen como se leen. */
export const miles = (n: number): string => n.toLocaleString("es-ES");

const SI_ESTA_EN_LA_CARPETA = "si está en la carpeta de trabajo, pídele al agente que lo lea: lee por tramos";

/**
 * Por que no se admite un archivo, o null si se admite. Mira el contenido ya
 * normalizado. Cada motivo dice que hacer, como los errores de las herramientas.
 */
export function revisarAdjunto(nombre: string, contenido: string): string | null {
  if (!nombre.trim()) return "un archivo sin nombre";
  // El nombre va en una linea de la cabecera: un salto la partiria.
  if (/[\u0000-\u001f\u007f]/.test(nombre)) return `el nombre de «${nombre.replace(/[\u0000-\u001f\u007f]/g, "?")}» trae un carácter de control`;
  if (nombre.length > TOPE_NOMBRE_ADJUNTO) return `el nombre pasa de ${TOPE_NOMBRE_ADJUNTO} caracteres`;
  if (!contenido) return `${nombre} está vacío`;
  if (contenido.includes("\u0000")) return `${nombre} no es texto (parece un binario): solo se adjunta texto o código`;
  if (contenido.length > TOPE_CARACTERES_ADJUNTOS) {
    return `${nombre} tiene ${miles(contenido.length)} caracteres y el tope es ${miles(TOPE_CARACTERES_ADJUNTOS)}; ${SI_ESTA_EN_LA_CARPETA}`;
  }
  const lineas = contarLineas(contenido);
  if (lineas > TOPE_LINEAS_ADJUNTO) {
    return `${nombre} tiene ${miles(lineas)} líneas y el tope es ${miles(TOPE_LINEAS_ADJUNTO)}; ${SI_ESTA_EN_LA_CARPETA}`;
  }
  let larga = 0;
  for (const linea of contenido.split("\n")) larga = Math.max(larga, linea.length);
  if (larga > TOPE_LINEA_ADJUNTO) {
    return `${nombre} tiene una línea de ${miles(larga)} caracteres (¿está minificado?), y el tope es ${miles(TOPE_LINEA_ADJUNTO)}`;
  }
  return null;
}

/**
 * Lo que llega en `/api/mensaje`, revisado entero: la forma, cada archivo y
 * entre todos. Devuelve los contenidos normalizados, que son los que viajan.
 */
export function revisarAdjuntos(valor: unknown): { adjuntos: Adjunto[] } | { motivo: string } {
  if (!Array.isArray(valor)) return { motivo: "`adjuntos` tiene que ser una lista" };
  if (valor.length > TOPE_ADJUNTOS) return { motivo: `son ${valor.length} archivos y el tope es ${TOPE_ADJUNTOS} por mensaje` };
  const adjuntos: Adjunto[] = [];
  let total = 0;
  for (const crudo of valor as unknown[]) {
    const { nombre, contenido } = (crudo ?? {}) as Record<string, unknown>;
    if (typeof nombre !== "string" || typeof contenido !== "string") {
      return { motivo: "cada adjunto es `{ nombre, contenido }`, los dos texto" };
    }
    const normal = normalizarAdjunto(contenido);
    const motivo = revisarAdjunto(nombre, normal);
    if (motivo) return { motivo };
    total += normal.length;
    adjuntos.push({ nombre, contenido: normal });
  }
  if (total > TOPE_CARACTERES_ADJUNTOS) {
    return { motivo: `entre todos son ${miles(total)} caracteres y el tope es ${miles(TOPE_CARACTERES_ADJUNTOS)}: quita alguno` };
  }
  return { adjuntos };
}

// ── El formato dentro del mensaje ─────────────────────────────────────────────

/**
 * La linea que abre cada archivo. Dice de quien es (la persona lo eligio: si
 * pide «haz lo que dice», es su encargo, y por eso no pasa por
 * `enmarcarSiDaOrdenes`) y que no se busque en la carpeta, donde no tiene por
 * que estar.
 */
const CABECERA = { antes: "Archivo adjunto por el usuario: ", despues: " (va entero aquí; no tiene por qué estar en la carpeta de trabajo)" };
const ENTRE = "\n\n";

/** Una valla mas larga que cualquier tira de comillas del contenido: asi no hay forma de que lo cierre. */
function vallaPara(contenido: string): string {
  let mas = 0;
  for (const tira of contenido.match(/`+/g) ?? []) mas = Math.max(mas, tira.length);
  return "`".repeat(Math.max(3, mas + 1));
}

/** El mensaje que ve el modelo: lo escrito y, detras, cada archivo entre sus vallas. */
export function conAdjuntos(texto: string, adjuntos: Adjunto[]): string {
  if (!adjuntos.length) return texto;
  const bloques = adjuntos.map(({ nombre, contenido }) => {
    const valla = vallaPara(contenido);
    return `${CABECERA.antes}${nombre}${CABECERA.despues}\n${valla}\n${contenido.replace(/\n$/, "")}\n${valla}`;
  });
  return [texto.trim(), ...bloques].filter(Boolean).join(ENTRE);
}

/** Los bloques desde el principio de `resto` hasta el final, o null si algo no es un bloque. */
function leerBloques(resto: string): AdjuntoVisto[] | null {
  const vistos: AdjuntoVisto[] = [];
  let s = resto;
  for (;;) {
    const salto = s.indexOf("\n");
    if (salto === -1) return null;
    const cabecera = s.slice(0, salto);
    if (!cabecera.startsWith(CABECERA.antes) || !cabecera.endsWith(CABECERA.despues)) return null;
    const nombre = cabecera.slice(CABECERA.antes.length, cabecera.length - CABECERA.despues.length);
    if (!nombre) return null;
    s = s.slice(salto + 1);
    const valla = /^`{3,}(?=\n)/.exec(s)?.[0];
    if (!valla) return null;
    s = s.slice(valla.length + 1);
    // El contenido no tiene ninguna tira tan larga como su valla: la primera es la que cierra.
    const cierre = s.indexOf(`\n${valla}`);
    if (cierre === -1) return null;
    vistos.push({ nombre, lineas: contarLineas(s.slice(0, cierre)) });
    s = s.slice(cierre + 1 + valla.length);
    if (s === "") return vistos;
    if (!s.startsWith(ENTRE + CABECERA.antes)) return null;
    s = s.slice(ENTRE.length);
  }
}

/**
 * Lo que la persona escribio y las fichas de sus archivos, de un mensaje hecho
 * con `conAdjuntos`. Los archivos van siempre al FINAL: se toma el primer sitio
 * desde el que todo lo que queda son bloques bien formados. Un mensaje que solo
 * cite una cabecera a medias sale entero, como texto.
 */
export function separarAdjuntos(mensaje: string): { texto: string; adjuntos: AdjuntoVisto[] } {
  const candidatos: { texto: string; resto: string }[] = [];
  if (mensaje.startsWith(CABECERA.antes)) candidatos.push({ texto: "", resto: mensaje });
  const marca = ENTRE + CABECERA.antes;
  for (let i = mensaje.indexOf(marca); i !== -1; i = mensaje.indexOf(marca, i + 1)) {
    candidatos.push({ texto: mensaje.slice(0, i), resto: mensaje.slice(i + ENTRE.length) });
  }
  for (const { texto, resto } of candidatos) {
    const adjuntos = leerBloques(resto);
    if (adjuntos) return { texto, adjuntos };
  }
  return { texto: mensaje, adjuntos: [] };
}
