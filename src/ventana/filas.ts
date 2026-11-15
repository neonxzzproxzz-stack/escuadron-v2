/**
 * Como dice la ventana lo que hace cada herramienta, conjugado como en Claude
 * Code (usuario, 03-11-2026): «Editando estilo.css» mientras corre, «Editó
 * estilo.css +10 −13» al acabar. Si fallo, el infinitivo: «Editó … falló» se
 * contradice, y lo que fallo no se hizo.
 *
 * Aparte de `ventana.ts` y sin DOM, para probarlo (`pruebas/filas.test.ts`).
 */

import type { CambioDeArchivo, DatosDeResultado, QueEsElTramo } from "../eventos.js";

export interface Conjugacion {
  haciendo: string;
  hecho: string;
  fallido: string;
}

/**
 * Los nombres son los de `HERRAMIENTAS` (`src/herramientas.ts`), que la ventana
 * no puede importar: no es Node. Que no falte ninguna lo mira la prueba; una
 * que faltara saldria con su nombre crudo. `correr` no esta: se pinta como una
 * linea de terminal, con su `$`. Ninguno pasa de 11 letras: la columna es fija
 * para que la ruta no salte al cambiar de «Escribiendo» a «Creó».
 */
export const VERBOS: Record<string, Conjugacion> = {
  leer_archivo: { haciendo: "Leyendo", hecho: "Leyó", fallido: "Leer" },
  escribir_archivo: { haciendo: "Escribiendo", hecho: "Escribió", fallido: "Escribir" },
  editar_archivo: { haciendo: "Editando", hecho: "Editó", fallido: "Editar" },
  mover: { haciendo: "Moviendo", hecho: "Movió", fallido: "Mover" },
  borrar: { haciendo: "Borrando", hecho: "Borró", fallido: "Borrar" },
  buscar: { haciendo: "Buscando", hecho: "Buscó", fallido: "Buscar" },
  ver_codigo: { haciendo: "Analizando", hecho: "Analizó", fallido: "Analizar" },
  listar: { haciendo: "Listando", hecho: "Listó", fallido: "Listar" },
  // Solo sale cuando el bucle lo frena (`frenoSinCorrer`): siempre fallido.
  terminar: { haciendo: "Terminando", hecho: "Terminó", fallido: "Terminar" },
};

/** `escribir_archivo` donde no habia nada: crear, no escribir. */
const CREAR: Conjugacion = { haciendo: "Creando", hecho: "Creó", fallido: "Crear" };

export type EstadoDeFila = "corriendo" | "bien" | "falla" | "sigue";

/** `archivoNuevo`: lo que dijo el `herramienta`, o el `creado` del cambio al acabar. */
export function verbo(nombre: string, estado: EstadoDeFila, archivoNuevo: boolean): string {
  const conjugacion = nombre === "escribir_archivo" && archivoNuevo ? CREAR : VERBOS[nombre];
  if (!conjugacion) return nombre;
  if (estado === "corriendo") return conjugacion.haciendo;
  return estado === "falla" ? conjugacion.fallido : conjugacion.hecho;
}

/**
 * Lo que va junto a la ruta: «+10» y «−13» (el menos de verdad, U+2212, como en
 * Claude), sin el lado que es cero. `texto` null si no cambio nada: «+0 −0» es
 * ruido, y la fila lo dice en palabras.
 */
export function cuentas(cambio: CambioDeArchivo): { texto: [string | null, string | null] | null; aproximado: boolean } {
  const { anadidas, quitadas, aproximado } = cambio;
  if (anadidas === 0 && quitadas === 0) return { texto: null, aproximado };
  return {
    texto: [
      anadidas ? `+${anadidas.toLocaleString("es")}` : null,
      quitadas ? `−${quitadas.toLocaleString("es")}` : null,
    ],
    aproximado,
  };
}

/** El texto de un resultado sin los tramos de un tipo, por sus datos (`DatosDeResultado.tramos`). */
function sinTramos(texto: string, datos: DatosDeResultado, quitar: QueEsElTramo): string {
  let queda = "";
  let desde = 0;
  for (const { es, largo } of datos.tramos) {
    if (es !== quitar) queda += texto.slice(desde, desde + largo);
    desde += largo;
  }
  return queda + texto.slice(desde);
}

/** Lo que la fila de una herramienta ensena al acabar (`ventana.ts` lo monta en el DOM). */
export interface FilaAcabada {
  estado: Exclude<EstadoDeFila, "corriendo">;
  /** Lo que va junto a la ruta: «salida 0», «en segundo plano», «falló»; `salida` lo colorea. */
  meta: { texto: string; salida?: "bien" | "falla" } | null;
  /**
   * Lo que se ensena al abrirla: con un cambio, lo que el diff no dice (los errores
   * nuevos, el aviso de los saltos de linea), o null si no queda nada; sin el, la
   * salida, sin la linea del codigo, que ya va junto al comando.
   */
  cuerpo: string | null;
}

/**
 * Como acaba la fila de un `resultado`, por sus datos y nunca por su texto: si fallo,
 * con que codigo acabo, si sigue en segundo plano y que tramos no se repiten. Hasta el
 * 15-11-2026 todo eso se buscaba en el texto (`src/ventana/salida.ts`, y aqui
 * `restoDelResultado`).
 */
export function filaAcabada(evento: {
  texto: string;
  datos: DatosDeResultado;
  cambio?: CambioDeArchivo;
}): FilaAcabada {
  const { datos } = evento;
  const codigo = datos.correr?.codigo ?? null;
  const sigue = datos.correr?.segundoPlano === true && !datos.fallo;
  const estado = sigue ? "sigue" : datos.fallo ? "falla" : "bien";
  const meta: FilaAcabada["meta"] = sigue
    ? { texto: "en segundo plano" }
    : codigo !== null
      ? { texto: `salida ${codigo}`, salida: codigo === 0 ? "bien" : "falla" }
      : datos.fallo
        ? { texto: "falló", salida: "falla" }
        : null;
  if (evento.cambio) return { estado, meta, cuerpo: sinTramos(evento.texto, datos, "loDiceElDiff").trim() || null };
  return { estado, meta, cuerpo: sinTramos(evento.texto, datos, "codigo") || "(sin salida)" };
}
