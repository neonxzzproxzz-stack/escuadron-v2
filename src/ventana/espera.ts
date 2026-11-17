/**
 * Cuanto lleva el modelo sin mandar nada, para la linea "Esperando al modelo ·
 * 1:05" del final del hilo.
 *
 * Existe porque hay silencios que no se pueden pintar de otra forma. [medido,
 * 24-09-2026, proxy contra NVIDIA con GLM 5.3] El proveedor NO manda los
 * argumentos de una herramienta segun se escriben: los manda enteros al final
 * (116,9 s sin un byte y luego 15.984 caracteres de un trozo; 87,0 s y 19.686).
 * Y a veces tarda en empezar (32,8 s antes del primer dato de un `correr`). En
 * esos ratos no llega nada que ensenar, y una ventana quieta parece colgada: el
 * usuario corto turnos que iban bien. Un contador de KB no se moveria; el tiempo
 * esperando si, y es verdad.
 *
 * Puro y aparte de `ventana.ts` para poder probarlo sin navegador, como
 * `marcado.ts`.
 */

import type { EventoDeVentana } from "../eventos.js";

/**
 * Lo que tiene que durar un silencio para ensenarlo. [medido, mismo proxy] Con
 * el modelo razonando con normalidad hubo huecos de hasta 3,0 s entre trozos:
 * por debajo de eso la linea apareceria y se iria mientras piensa.
 */
export const UMBRAL_ESPERA = 5_000; // ms

/**
 * Desde cuando se espera al modelo despues de este evento, o null si ya no se
 * le espera a el.
 *
 * Solo cuenta mientras se espera AL MODELO: desde que se le pide un paso hasta
 * que acaba de contestar. Una herramienta en marcha (un `correr` puede tardar
 * minutos) o la pregunta de borrar (espera a la persona) no son el modelo, y
 * decir ahi "esperando al modelo" seria mentir.
 *
 * Una ventana que se conecta a mitad de paso recibe lo pasado de golpe, y el
 * reloj empieza al conectarse: cuenta de menos, nunca de mas.
 */
export function esperaTras(tipo: EventoDeVentana["tipo"], ahora: number, desde: number | null): number | null {
  switch (tipo) {
    // Se le acaba de pedir un paso.
    case "paso":
      return ahora;
    // Llego algo suyo, o el aviso de un reintento: se le sigue esperando, desde ahora.
    case "pensando":
    case "trozo":
    case "textoFin":
    case "aviso":
      return desde === null ? null : ahora;
    // Otro aspecto (tema, fondo o imagen) o el nombre de una carpeta, que se
    // pueden cambiar a mitad de turno: no dicen nada del modelo.
    case "tema":
    case "fondo":
    case "nombre":
      return desde;
    // Se ejecuta algo, se pregunta a la persona, o no hay turno.
    case "plan":
    case "herramienta":
    case "resultado":
    case "punto":
    case "permiso":
    case "charla":
    case "fin":
    case "error":
    case "cancelado":
    case "listo":
    case "esperando":
    case "inicio":
    case "usuario":
    case "comando":
    case "sinComando":
    case "hola":
    case "modelo":
    case "modo":
    case "deshecho":
    case "rehecho":
      return null;
    default: {
      // Un evento nuevo obliga a decidir si es esperar al modelo: sin esto,
      // caeria callado en un lado u otro.
      const sinDecidir: never = tipo;
      void sinDecidir;
      return null;
    }
  }
}

/** La linea, o null si no se espera o el silencio aun no llega al umbral. */
export function textoDeEspera(desde: number | null, ahora: number): string | null {
  if (desde === null) return null;
  const ms = ahora - desde;
  if (ms < UMBRAL_ESPERA) return null;
  const segundos = Math.floor(ms / 1000);
  return `Esperando al modelo · ${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, "0")}`;
}

/**
 * El paso en la linea de estado de la ventana («Trabajando · paso 3 de 24»). Sin
 * tope (Claude Code no lo tiene), «paso 3»: no se inventa uno.
 */
export function textoDelPaso(n: number, de?: number): string {
  return de === undefined ? `paso ${n}` : `paso ${n} de ${de}`;
}
