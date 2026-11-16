/**
 * El aspecto de la ventana: el fondo de cada tema y la imagen de la persona.
 *
 * [usuario, 15-11-2026] «Que se pueda elegir la imagen de fondo que se quiera,
 * y que al estilo oscuro tambien se le pueda poner una imagen.» Hasta entonces
 * el fondo iba con el tema: el de escuadron, con la ilustracion; el oscuro,
 * liso (03-11). Ahora **cada tema recuerda el suyo**: el de siempre mientras
 * no se elija otro, asi que quien no toca nada ve lo de antes, y cambiar de
 * tema sigue cambiando el aspecto entero, fondo incluido.
 *
 * **La imagen es una sola, y en WebP.** La ventana la reduce y la convierte
 * antes de mandarla (`medidaDelFondo`): asi da igual lo que elija la persona
 * (una foto de 40 MB del movil, un PNG de 8.000 px), lo que se guarda pesa
 * cientos de KB, cabe en la memoria de un equipo de 4 GB y el servidor solo
 * tiene que reconocer un formato.
 *
 * Puro y en la carpeta de la ventana, como `adjuntos.ts`, porque lo usan los
 * dos lados: la ventana, para decir que no antes de abrir el archivo; el
 * servidor y `recuerdo.ts`, para no fiarse ni de ella ni del disco.
 */

import type { Encuadre, EstadoDelFondo, Fondo, Tema } from "../eventos.js";

/**
 * Los temas que hay (usuario, 03-11 y 16-11-2026). Lo que llega de la ventana o
 * del archivo se mira contra esto. Aqui y no en `recuerdo.ts`, que usa `node:fs`:
 * la ventana tambien la necesita, para leer el de `data-tema`.
 *
 * Espejo es el oscuro que le gusto, con su imagen, y el vidrio desenfocado de
 * los selectores tambien en el plan y en las filas del hilo («lo de crear, lo
 * que corre python»). Es otro tema y no un cambio del oscuro: ese se queda como
 * lo eligio. Lo que lo hace distinto es solo CSS (`estilo.css`).
 */
export const TEMAS = ["escuadron", "oscuro", "espejo"] as const satisfies readonly Tema[];

/** Si `valor` es uno de `TEMAS`: lo de `data-tema` es texto, y uno que no se conoce no se pinta. */
export function esTema(valor: unknown): valor is Tema {
  return (TEMAS as readonly unknown[]).includes(valor);
}

/** Los que hay. Lo que llega de la ventana o del archivo se mira contra esto. */
export const FONDOS = ["liso", "ilustracion", "imagen"] as const satisfies readonly Fondo[];

/**
 * El de cada tema mientras no se elija otro. Los dos primeros, el que tenian
 * antes de poder elegir. Espejo, la imagen de la persona: su vidrio desenfoca
 * lo de detras, y encima del liso no se veria; mientras no hay ninguna, se ve
 * la ilustracion (`SIN_IMAGEN`), y en cuanto la hay, la suya, la suba desde el
 * tema que sea.
 */
export const FONDO_DE_SIEMPRE: Readonly<Record<Tema, Fondo>> = { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" };

/** Lo que se ve en vez de una imagen que no hay. En los dos primeros, el de siempre. */
const SIN_IMAGEN: Readonly<Record<Tema, Exclude<Fondo, "imagen">>> = {
  escuadron: "ilustracion",
  oscuro: "liso",
  espejo: "ilustracion",
};

/**
 * Cuanto se oscurece la imagen de la persona, en %: los pasos del deslizador.
 * Una foto clara deja el texto blanco sin leer; la ilustracion no lo necesita
 * (su velo se ajusto con ella) y no lleva deslizador. Hasta 80: con mas, para
 * eso esta el fondo liso.
 */
export const OSCURECER = [0, 10, 20, 30, 40, 50, 60, 70, 80] as const;
export const OSCURECER_DE_SIEMPRE = 30;

/**
 * Cuanto MAS se oscurece la imagen mientras hay conversacion, con los mismos
 * pasos (usuario, 16-11-2026: «cuando uno crea una sesion se ve mas claro, y
 * cuando escribe la IA el fondo se pone mas oscuro: ponlo para que se pueda
 * personalizar, sin que se oscurezca o en modo oscuro»). Con 0, se queda como
 * al empezar. Sin tocarlo, el velo negro al 50 % de antes. La ilustracion no
 * lo lleva, como el otro: su velo se ajusto con ella.
 */
export const AL_CONVERSAR_DE_SIEMPRE = 50;

/**
 * Como se pone la imagen (usuario, 16-11-2026: «que la imagen se pueda ver
 * bien… no digo de calidad, sino como se ve, como que no completa»). Llenar
 * cubre la ventana y recorta lo que no cabe: una foto vertical en una pantalla
 * ancha pierde casi todo. Completa la ensena entera a la derecha del lateral,
 * con lo que sobra hecho de ella misma, desenfocado. Sin elegir, llenar, que
 * es como se veia.
 */
export const ENCUADRES = ["llenar", "completa"] as const satisfies readonly Encuadre[];
export const ENCUADRE_DE_SIEMPRE: Encuadre = "llenar";

/** Si `valor` es uno de `ENCUADRES`: lo que llega de la ventana o del archivo se mira contra esto. */
export function esEncuadre(valor: unknown): valor is Encuadre {
  return (ENCUADRES as readonly unknown[]).includes(valor);
}

/**
 * Lo que puede pesar la imagen ya en WebP. Reducida a `medidaDelFondo`, una
 * foto se queda en unos cientos de KB; esto deja sitio a una con mucho grano
 * sin que un cuerpo de 8 MB llegue a la memoria del servidor.
 */
export const TOPE_IMAGEN = 6 * 1024 * 1024;

/**
 * Lo que se mira antes de abrir el archivo que elige la persona: una foto del
 * movil pesa de 3 a 12 MB. Abrir uno de 2 GB para decir que no dejaria la
 * ventana sin memoria (lo mismo que `TOPE_BYTES_ADJUNTO`).
 */
export const TOPE_ARCHIVO_IMAGEN = 50 * 1024 * 1024;

/** Lo que el navegador sabe abrir y se ofrece al elegir. Un SVG no: es un documento, no una foto. */
export const TIPOS_DE_IMAGEN = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp", "image/avif"] as const;

/** Las mismas, por la extension, para cuando el sistema no da el tipo. */
const EXTENSIONES = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;

const QUE_ELEGIR = "elige una imagen PNG, JPG, WebP, GIF, BMP o AVIF";

/**
 * Lo que tiene que cubrir la imagen: una pantalla de 2560 x 1440 entera, con
 * `cover`. Mas resolucion no se ve en un fondo, y pesa.
 */
const CUBRIR = { ancho: 2560, alto: 1440 };
/** Ningun lado pasa de esto: una panoramica que cubriera a lo alto saldria de 20.000 px. */
const LADO_MAXIMO = 4096;

const MEGAS = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });
const megas = (bytes: number): string => `${MEGAS.format(bytes / (1024 * 1024))} MB`;

/** `RIFF`, cuatro bytes de tamano y `WEBP`: lo unico que se guarda y se sirve. */
export function esWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const ascii = (desde: number): string => String.fromCharCode(...bytes.subarray(desde, desde + 4));
  return ascii(0) === "RIFF" && ascii(8) === "WEBP";
}

/** Por que no vale una imagen que llega a guardarse (de la ventana o del disco), o null si vale. */
export function revisarImagen(bytes: Uint8Array): string | null {
  if (!esWebp(bytes)) return "no es una imagen WebP (la ventana las convierte antes de mandarlas)";
  return pasaDelTope(bytes.length);
}

/** Si una imagen de `bytes` pasa de `TOPE_IMAGEN`, por que no vale; si no, null. Para mirarlo sin leerla. */
export function pasaDelTope(bytes: number): string | null {
  return bytes > TOPE_IMAGEN ? `la imagen pesa ${megas(bytes)}; el tope es ${megas(TOPE_IMAGEN)}` : null;
}

/**
 * Por que no se puede usar de fondo el archivo que eligio la persona, o null
 * si se puede intentar abrirlo. Antes de abrirlo: un tipo que el navegador no
 * abre se diria como «esta danada», que no es verdad.
 */
export function revisarArchivoDeImagen(archivo: { nombre: string; tipo: string; bytes: number }): string | null {
  // Por el tipo o por la extension: un mismo formato tiene otros nombres
  // (`image/x-ms-bmp`, `image/pjpeg`), y uno que el navegador no abre (HEIC, SVG)
  // no pasa por ninguno de los dos.
  const tipo = archivo.tipo.toLowerCase();
  const conoce = (TIPOS_DE_IMAGEN as readonly string[]).includes(tipo) || EXTENSIONES.test(archivo.nombre);
  if (!conoce) return `«${archivo.nombre}» no sirve de fondo: ${QUE_ELEGIR}.`;
  if (archivo.bytes > TOPE_ARCHIVO_IMAGEN) {
    return `«${archivo.nombre}» pesa ${megas(archivo.bytes)}; el tope es ${megas(TOPE_ARCHIVO_IMAGEN)}.`;
  }
  return null;
}

/**
 * A que tamano se guarda una imagen de `ancho` x `alto`: la mas pequena que
 * cubre `CUBRIR` sin deformarse, sin agrandarla (no gana detalle) y sin que
 * ningun lado pase de `LADO_MAXIMO`.
 */
export function medidaDelFondo(ancho: number, alto: number): { ancho: number; alto: number } {
  const escala = Math.min(1, Math.max(CUBRIR.ancho / ancho, CUBRIR.alto / alto), LADO_MAXIMO / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/**
 * El fondo que se ve en un tema: el suyo, salvo que sea una imagen que no hay
 * (no se ha elegido ninguna, se borro a mano o no se pudo leer); entonces, el
 * de siempre de ese tema, o la ilustracion en Espejo (`SIN_IMAGEN`).
 */
export function fondoQueSeVe(estado: Pick<EstadoDelFondo, "fondos" | "imagen">, tema: Tema): Fondo {
  const suyo = estado.fondos[tema];
  return suyo === "imagen" && !estado.imagen ? SIN_IMAGEN[tema] : suyo;
}

/** Lo que dice la muestra de un tema en Configuracion, debajo de su nombre. */
export function detalleDelFondo(fondo: Fondo): string {
  switch (fondo) {
    case "ilustracion":
      return "Con la ilustración";
    case "imagen":
      return "Con tu imagen";
    case "liso":
      return "Fondo liso";
  }
}

/** Uno de los pasos de `OSCURECER` (tambien los de `alConversar`): lo demas no llega ni a la pagina ni al archivo. */
export function esOscurecer(valor: unknown): valor is number {
  return (OSCURECER as readonly unknown[]).includes(valor);
}
