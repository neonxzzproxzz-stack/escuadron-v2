/**
 * Como dice la ventana lo que hace cada herramienta, conjugado como en Claude
 * Code (usuario, 03-11-2026): «Editando estilo.css» mientras corre, «Editó
 * estilo.css +10 −13» al acabar. Si fallo, el infinitivo: «Editó … falló» se
 * contradice, y lo que fallo no se hizo.
 *
 * Aparte de `ventana.ts` y sin DOM, para probarlo (`pruebas/filas.test.ts`).
 */

import type { CambioDeArchivo } from "../eventos.js";
import { codigoDeSalida, pasoASegundoPlano, sinLineaDelCodigo } from "./salida.js";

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

/**
 * La linea que abre la zona editada en el resultado de `editar_archivo` (`zona`, en
 * `src/edicion.ts`). Aqui y no alli porque la ventana no puede importar lo de Node, y
 * tiene que reconocerla para no repetir bajo el diff lo que el diff ya ensena.
 */
export const ZONA_EDITADA = "Asi queda, con su alrededor (para seguir editando ahi no hace falta releerlo):";

/**
 * Las lineas de resumen que la caja le da al modelo y que el diff ya dice, por
 * herramienta (`escribirArchivo` y `editarArchivo`, en `caja.ts`), y la zona editada
 * (`ZONA_EDITADA`). Lo demas se queda: el aviso de los finales de linea, lo de fuera
 * de la carpeta, los errores nuevos tras editar.
 */
const YA_LO_DICE_EL_DIFF: Record<string, RegExp[]> = {
  escribir_archivo: [/^Escrito .* \(\d+ caracteres\)$/],
  // Con «en N edicion(es)», la de antes del 12-11, que traen los hilos guardados; sin el, la
  // de ahora (una edicion por llamada).
  editar_archivo: [/^Editado .*: \d+ sustitucion\(es\)( en \d+ edicion\(es\))?\.$/, /^\(\d+ -> \d+ caracteres, [^)\n]*\)$/],
};

/** Lo que se ensena bajo el diff: el resultado sin lo que el diff ya cuenta, o "" si no queda nada. */
export function restoDelResultado(nombre: string, texto: string): string {
  const lineas = texto.split("\n");
  // La zona va de su linea de entrada a la primera vacia: los errores nuevos vienen
  // detras de una linea en blanco, y ninguna linea de la zona esta vacia (cada una
  // lleva su numero).
  if (nombre === "editar_archivo") {
    const desde = lineas.indexOf(ZONA_EDITADA);
    if (desde !== -1) {
      const vacia = lineas.indexOf("", desde);
      lineas.splice(desde, (vacia === -1 ? lineas.length : vacia) - desde);
    }
  }
  // Solo la primera de cada una: un error de debajo podria parecerse.
  for (const patron of YA_LO_DICE_EL_DIFF[nombre] ?? []) {
    const i = lineas.findIndex((linea) => patron.test(linea));
    if (i !== -1) lineas.splice(i, 1);
  }
  return lineas.join("\n").trim();
}

/** Lo que la fila de una herramienta ensena al acabar (`ventana.ts` lo monta en el DOM). */
export interface FilaAcabada {
  estado: Exclude<EstadoDeFila, "corriendo">;
  /** Lo que va junto a la ruta: «salida 0», «en segundo plano», «falló»; `salida` lo colorea. */
  meta: { texto: string; salida?: "bien" | "falla" } | null;
  /**
   * Lo que se ensena al abrirla: con un cambio, lo que el diff no dice, o null si no
   * queda nada; sin el, la salida.
   */
  cuerpo: string | null;
}

/** Como acaba la fila de un `resultado`. */
export function filaAcabada(evento: { nombre: string; texto: string; fallo: boolean; cambio?: CambioDeArchivo }): FilaAcabada {
  const codigo = codigoDeSalida(evento.texto);
  const sigue = evento.nombre === "correr" && !evento.fallo && pasoASegundoPlano(evento.texto);
  const estado = sigue ? "sigue" : evento.fallo ? "falla" : "bien";
  const meta: FilaAcabada["meta"] = sigue
    ? { texto: "en segundo plano" }
    : codigo !== null
      ? { texto: `salida ${codigo}`, salida: codigo === 0 ? "bien" : "falla" }
      : evento.fallo
        ? { texto: "falló", salida: "falla" }
        : null;
  if (evento.cambio) return { estado, meta, cuerpo: restoDelResultado(evento.nombre, evento.texto) || null };
  const salida = evento.nombre === "correr" ? sinLineaDelCodigo(evento.texto) : evento.texto;
  return { estado, meta, cuerpo: salida || "(sin salida)" };
}
