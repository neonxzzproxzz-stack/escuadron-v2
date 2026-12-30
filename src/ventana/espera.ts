/**
 * La linea de actividad del final del hilo: que hace el turno ahora y desde
 * cuando. «Ejecutando un comando · 1 min 17 s», como la de Claude Code (usuario,
 * 18-11-2026, con su captura: «solo dice esperando al modelo, no dice que es lo
 * que hace»).
 *
 * Nacio como «Esperando al modelo · 1:05», por silencios que no se pueden pintar
 * de otra forma. [medido, 24-09-2026, proxy contra NVIDIA con GLM 5.3] El
 * proveedor NO manda los argumentos de una herramienta segun se escriben: los
 * manda enteros al final (116,9 s sin un byte y luego 15.984 caracteres de un
 * trozo; 87,0 s y 19.686). Y a veces tarda en empezar (32,8 s antes del primer
 * dato de un `correr`). En esos ratos una ventana quieta parece colgada: el
 * usuario corto turnos que iban bien. Eso sigue: el reloj cuenta y es verdad.
 * Lo nuevo es que dice QUE se espera, y que esta mientras dure el turno, no solo
 * pasados 5 s de silencio: siempre abajo, cambia el texto y no aparece y
 * desaparece (que era por lo que tenia umbral).
 *
 * Lo que dice es lo que se sabe, no una adivinanza: del modelo, «Pensando»
 * mientras no manda nada o razona (un silencio de NVIDIA puede ser escribir los
 * argumentos de una llamada: no se distingue, y «Pensando» no lo niega) y
 * «Escribiendo» con el texto llegando; de una herramienta, cual y sobre que; de
 * una pregunta, que se espera a la persona.
 *
 * Puro y aparte de `ventana.ts` para poder probarlo sin navegador, como
 * `marcado.ts`.
 */

import type { EventoDeVentana } from "../eventos.js";
import { nombreDe, patronCorto, verbo } from "./filas.js";

export interface Actividad {
  /** Lo que se lee: «Pensando», «Ejecutando un comando», «Editando caja.ts». */
  texto: string;
  /** A quien se espera. Cambia el dibujo: a la persona no se la apura (el loto no se deshace, respira). */
  quien: "modelo" | "herramienta" | "persona";
  /** Desde cuando, para el reloj. Una ventana que se conecta a mitad cuenta desde que se conecto: de menos, nunca de mas. */
  desde: number;
}

/** Del modelo, sin volver a empezar el reloj si ya era eso: razonar a trozos es seguir pensando. */
function delModelo(texto: string, ahora: number, antes: Actividad | null): Actividad {
  return antes?.quien === "modelo" && antes.texto === texto ? antes : { texto, quien: "modelo", desde: ahora };
}

/**
 * Lo que hace el turno despues de este evento, o null si no hay turno en marcha.
 *
 * Un evento nuevo obliga a decidir aqui que dice (el `never` del final): sin eso
 * caeria callado en un lado u otro, como pasaba con la espera.
 */
export function actividadTras(evento: EventoDeVentana, ahora: number, antes: Actividad | null): Actividad | null {
  switch (evento.tipo) {
    // Se le pide un paso, o vuelve a tener la palabra tras una herramienta o un parrafo.
    case "inicio":
    case "paso":
    case "pensando":
      return delModelo("Pensando", ahora, antes);
    case "textoFin":
    case "resultado":
      return delModelo("Pensando", ahora, antes);
    case "trozo":
      return delModelo("Escribiendo", ahora, antes);
    case "herramienta":
      return {
        texto: queHace(evento.nombre, evento.pista, evento.archivoNuevo === true, evento.descripcion),
        quien: "herramienta",
        desde: ahora,
      };
    // El modelo esta escribiendo una llamada: lo que escribe es el archivo o el comando.
    // Lo de argumentos cortos (leer, buscar) pasaria en un parpadeo: sigue lo de antes.
    case "preparando": {
      if (evento.nombre === "correr") return delModelo("Preparando un comando", ahora, antes);
      if (evento.nombre !== "escribir_archivo" && evento.nombre !== "editar_archivo") return antes;
      return delModelo(queHace(evento.nombre, evento.ruta ?? "", evento.archivoNuevo === true), ahora, antes);
    }
    case "permiso":
      return { texto: "Esperando tu permiso", quien: "persona", desde: ahora };
    // No dicen que hace el turno: lo de antes sigue, con su reloj. Un aviso (un
    // reintento) es parte de esperar al modelo; el tema, el fondo o el nombre de
    // una carpeta se cambian a mitad de turno y no son el turno.
    case "plan":
    case "punto":
    case "aviso":
    case "usuario":
    case "comando":
    case "sinComando":
    case "tema":
    case "fondo":
    case "nombre":
    case "modelo":
    case "modo":
    case "deshecho":
    case "rehecho":
      return antes;
    // El turno acabo, o empieza otra conversacion.
    case "charla":
    case "fin":
    case "error":
    case "cancelado":
    case "listo":
    case "esperando":
    case "hola":
      return null;
    default: {
      const sinDecidir: never = evento;
      void sinDecidir;
      return null;
    }
  }
}

/**
 * Una herramienta en marcha, en palabras: el verbo de su fila (`filas.ts`) y sobre
 * que. Un comando no se repite (es largo y su fila ya lo ensena): dice lo que hace
 * si trae su descripcion, como la linea del grupo de Claude Code («Running the full
 * suite again», usuario, 18-11, con su captura), o «Ejecutando un comando».
 */
export function queHace(nombre: string, pista: string, archivoNuevo = false, descripcion?: string): string {
  switch (nombre) {
    case "correr":
      return descripcion || "Ejecutando un comando";
    case "leer_archivo":
    case "escribir_archivo":
    case "editar_archivo":
    case "mover":
    case "borrar":
      return pista ? `${verbo(nombre, "corriendo", archivoNuevo)} ${nombreDe(pista)}` : verbo(nombre, "corriendo", archivoNuevo);
    case "buscar":
      return pista ? `Buscando «${patronCorto(pista)}»` : "Buscando";
    case "listar":
      return `Listando ${pista || "archivos"}`;
    case "ver_codigo":
      return "Analizando el código";
    case "memoria":
      return "Consultando memoria del proyecto";
    case "leer_url":
      return pista ? `Consultando ${patronCorto(pista)}` : "Consultando página web";
    case "explorar":
      return pista ? `Explorando «${patronCorto(pista)}»` : "Explorando el código";
    case "leer_skill":
      return pista ? `Cargando skill ${patronCorto(pista)}` : "Cargando skill";
    case "ver_pagina":
      return pista ? `Viendo ${patronCorto(pista)}` : "Viendo página";
    case "terminar":
      return "Terminando";
    default:
      // Una de Claude Code sin nombre de escuadron (`WebFetch`, `Task`): la suya.
      return `Usando ${nombre}`;
  }
}

/**
 * Cuanto lleva, como Claude Code («1min 17s»), con los espacios del castellano.
 * Nada en el primer segundo: un «0 s» parpadearia en cada cambio.
 */
export function textoDelTiempo(desde: number, ahora: number): string | null {
  const segundos = Math.floor((ahora - desde) / 1000);
  if (segundos < 1) return null;
  if (segundos < 60) return `${segundos} s`;
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return segundos % 60 ? `${minutos} min ${segundos % 60} s` : `${minutos} min`;
  return `${Math.floor(minutos / 60)} h ${minutos % 60} min`;
}

/**
 * El paso en la linea de estado de la ventana («Trabajando · paso 3 de 24»). Sin
 * tope (Claude Code no lo tiene), «paso 3»: no se inventa uno.
 */
export function textoDelPaso(n: number, de?: number): string {
  return de === undefined ? `paso ${n}` : `paso ${n} de ${de}`;
}
