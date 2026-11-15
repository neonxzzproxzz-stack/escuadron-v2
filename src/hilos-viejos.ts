/**
 * Los hilos guardados antes de las marcas (`marcas.ts`, 14-11-2026): de quien es
 * cada trozo de sus mensajes del usuario, decidido por el TEXTO, como se decidia
 * entonces.
 *
 * Lo usa SOLO `leerHilo` (`hilos.ts`), y solo con un hilo que no trae `marcas`,
 * para ponerselas: desde ahi todo va por la marca. Ningun otro archivo lo importa
 * (lo vigila `pruebas/marcas.test.ts`), y por eso los textos del bucle ya se
 * pueden cambiar: los de aqui son los que llevan los hilos de antes, copiados tal
 * cual estaban en `bucle.ts` en 107f04e, y NO se tocan nunca. Un texto que el
 * bucle estrene despues no hace falta anadirlo: va con su marca.
 *
 * Lo que este archivo reconoce lo prueban dos hilos guardados por esa version
 * (`pruebas/marcas/*-sin-marcas.json`) contra lo que entonces pintaba `repasar`.
 */

import type { Trozo } from "./marcas.js";

/** El empujon y `CORTADA`, enteros. */
const ENTEROS: readonly string[] = [
  "Usa las herramientas para hacer el trabajo, o llama a `terminar` si ya esta.",
  "ERROR: tu respuesta se corto al llegar al tope de tokens de salida, y lo que estabas escribiendo " +
    "se perdio: no se ha ejecutado nada. Si era un archivo grande, no cabe en una respuesta: escribe " +
    "una primera parte con escribir_archivo y anade el resto por trozos con editar_archivo.",
];
/** El aviso del final, el freno sin correr y el plan pendiente, por su principio. */
const PRINCIPIOS: readonly string[] = [
  "AVISO: te quedan ",
  "ERROR: todavia no. Escribiste ",
  "Tu plan todavia tiene pasos sin hacer: ",
];
/** La llamada escrita como texto: por su principio y lo que dice en medio. */
const LLAMADA_EN_TEXTO = { principio: "ERROR: tu llamada a `", dentro: "` llego como TEXTO dentro de tu respuesta" };

/** Las notas de un corte, enteras (las de `TRAS_UN_CORTE`). */
const TRAS_UN_CORTE: readonly string[] = Object.values({
  usuario:
    "(El usuario interrumpio tu turno anterior antes de que acabara. Lo que llegaste a " +
    "hacer sigue en el disco, pero no lo cerraste ni lo verificaste: no lo des por hecho.)",
  error:
    "(Tu turno anterior se corto por un fallo al hablar con el modelo antes de que " +
    "acabara. Lo que llegaste a hacer sigue en el disco.)",
  usuarioSinTocar:
    "(El usuario interrumpio tu turno anterior antes de que acabara. No llegaste a tocar " +
    "nada en el disco.)",
  errorSinTocar:
    "(Tu turno anterior se corto por un fallo al hablar con el modelo antes de que " +
    "acabara. No llegaste a tocar nada en el disco.)",
  usuarioDeOtro:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y el usuario lo interrumpio " +
    "antes de que acabara. Lo que llego a hacer sigue en el disco, pero no lo cerro ni lo " +
    "verifico: no lo des por hecho.)",
  usuarioDeOtroSinTocar:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y el usuario lo interrumpio " +
    "antes de que acabara. No llego a tocar nada en el disco.)",
  errorDeOtro:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y se corto por un fallo al " +
    "hablar con ese modelo antes de que acabara. Lo que llego a hacer sigue en el disco.)",
  errorDeOtroSinTocar:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y se corto por un fallo al " +
    "hablar con ese modelo antes de que acabara. No llego a tocar nada en el disco.)",
  usuarioDeOtroSinContestar:
    "(El principio de este mensaje, hasta el primer aviso entre parentesis, se lo mando el " +
    "usuario a otro modelo, y lo interrumpio antes de que contestara: ese modelo no llego a " +
    "responder ni a tocar nada en el disco.)",
  errorDeOtroSinContestar:
    "(El principio de este mensaje, hasta el primer aviso entre parentesis, se lo mando el " +
    "usuario a otro modelo, que se corto por un fallo antes de contestar: no llego a responder " +
    "ni a tocar nada en el disco.)",
  pasos:
    "(Tu turno anterior se quedo sin pasos antes de que lo cerraras con `terminar`. Lo que " +
    "llegaste a hacer sigue en el disco, sin cerrar ni verificar: no lo des por hecho. Si en ese " +
    "turno se te pidio que cerraras ya, era para aquel turno, no para este mensaje: en este " +
    "tienes pasos nuevos.)",
  pasosSinTocar:
    "(Tu turno anterior se quedo sin pasos antes de que lo cerraras con `terminar`. No llegaste " +
    "a tocar nada en el disco. Si en ese turno se te pidio que cerraras ya, era para aquel turno, " +
    "no para este mensaje: en este tienes pasos nuevos.)",
  pasosDeOtro:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y se quedo sin pasos antes de " +
    "cerrarlo con `terminar`. Lo que llego a hacer sigue en el disco, sin cerrar ni verificar: no " +
    "lo des por hecho. Si en ese turno se le pidio que cerrara ya, era para aquel turno, no para " +
    "este mensaje: en este tienes pasos nuevos.)",
  pasosDeOtroSinTocar:
    "(El turno anterior no era tuyo: lo llevaba otro modelo, y se quedo sin pasos antes de " +
    "cerrarlo con `terminar`. No llego a tocar nada en el disco. Si en ese turno se le pidio que " +
    "cerrara ya, era para aquel turno, no para este mensaje: en este tienes pasos nuevos.)",
  pasosDeOtroSinContestar:
    "(El principio de este mensaje, hasta el primer aviso entre parentesis, se lo mando el " +
    "usuario a otro modelo, y el turno se quedo sin pasos antes de que contestara: ese modelo " +
    "no llego a responder ni a tocar nada en el disco.)",
});
/** Las de cambio de modelo, de modo y de deshacer: una linea con su principio, hasta el `)` del final. */
const PRINCIPIOS_DE_NOTA: readonly string[] = ["(Cambio de modelo: ", "(Cambio de modo: ", "(Deshacer: "];

/** Si el bucle escribio entero ese mensaje: lo que era `loEscribioElBucle` hasta el 14-11. */
function enteroDelBucle(contenido: string): boolean {
  return (
    ENTEROS.includes(contenido) ||
    PRINCIPIOS.some((principio) => contenido.startsWith(principio)) ||
    (contenido.startsWith(LLAMADA_EN_TEXTO.principio) && contenido.includes(LLAMADA_EN_TEXTO.dentro))
  );
}

const escapar = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Las notas que el bucle antepone, las que haya seguidas, cada una con su `\n\n` (lo que era `loQueEscribio`, en `sesion.ts`). */
const NOTAS = `(?:(?:${[
  ...TRAS_UN_CORTE.map(escapar),
  ...PRINCIPIOS_DE_NOTA.map((principio) => `${escapar(principio)}[^\\n]*\\)`),
].join("|")})\\n\\n)*`;
const ENCUADRE = /^Carpeta de trabajo: [^\n]*\n\nMensaje del usuario: /;
const JUNTADO = new RegExp(`\\n\\n${NOTAS}Mensaje nuevo del usuario: `, "g");
const NOTAS_DELANTE = new RegExp(`^${NOTAS}`);

/**
 * La marca de un mensaje del usuario de un hilo de antes, por su texto: entero del
 * bucle, o el encuadre, las notas y lo que separa un mensaje juntado como del
 * bucle, y lo demas de la persona, sin recortar (los espacios los quita quien lo
 * pinta, como entonces).
 */
export function marcaPorElTexto(contenido: string): Trozo[] {
  if (enteroDelBucle(contenido)) return [{ de: "bucle", largo: contenido.length }];
  const trozos: Trozo[] = [];
  const delBucle = (largo: number): void => {
    if (largo > 0) trozos.push({ de: "bucle", largo });
  };
  const encuadre = ENCUADRE.exec(contenido)?.[0].length ?? 0;
  delBucle(encuadre);
  const resto = contenido.slice(encuadre);
  /** Un tramo entre separadores: sus notas de delante son del bucle, y lo demas de la persona. */
  const tramo = (texto: string): void => {
    const notas = NOTAS_DELANTE.exec(texto)?.[0].length ?? 0;
    delBucle(notas);
    trozos.push({ de: "persona", largo: texto.length - notas });
  };
  let desde = 0;
  for (const separador of resto.matchAll(JUNTADO)) {
    tramo(resto.slice(desde, separador.index));
    delBucle(separador[0].length);
    desde = separador.index + separador[0].length;
  }
  tramo(resto.slice(desde));
  return trozos;
}
