/**
 * Quien escribio cada mensaje `user` del historial: la persona o el bucle.
 *
 * El bucle mete los suyos como `user` --el empujon, `CORTADA`, el aviso del
 * final, los frenos-- y le antepone notas al de la persona (cambio de modelo,
 * de modo, un deshacer, un corte) y su encuadre. `podar` solo puede cortar en
 * uno de la persona, y `repasar` solo puede ensenar como suyo lo que ella
 * escribio. Hasta el 14-11-2026 eso se decidia por el TEXTO, comparando
 * principios de frase: ningun texto del bucle se podia cambiar, uno nuevo que
 * nadie anadiera a la lista salia al reabrir el hilo como escrito por la persona
 * y `podar` podia cortar en el, y la persona que escribiera tal cual una de esas
 * frases desaparecia de su propio hilo.
 *
 * Ahora cada mensaje del usuario lleva su MARCA: de que trozos esta hecho y de
 * quien es cada uno, por su largo. Va pegada al mensaje (`marcas`, abajo, por el
 * objeto: como `cambioDe` en `bucle.ts`), asi que NO viaja en el JSON que se le
 * manda al proveedor, ni cambia lo que mide `tamano`. En disco va aparte, en
 * `estado.marcas` (`hilos.ts`), y se vuelve a pegar al leer.
 *
 * Imposible en vez de tolerado: el historial de una conversacion es
 * `MensajeDelHistorial[]`, donde un `user` tiene que ser `MensajeMarcado`, y uno
 * de esos solo sale de aqui (`mensajeDe`, `delBucle`, `marcar`). Un
 * `push({ role: "user", content })` en `bucle.ts` no compila. Lo que lee la
 * marca y no la encuentra LANZA: un mensaje sin marca es un fallo del codigo, no
 * algo que adivinar por el texto. Ese texto solo se mira al leer un hilo de antes
 * (`hilos-viejos.ts`), para ponerle la marca.
 *
 * No es la marca de `medir.js` (`conMarca`), que va en el sistema de cada corrida.
 */

import type { Mensaje } from "./historial.js";
import { datosDe, ponerDatos } from "./resultado.js";
import type { ResultadoEnHistorial } from "./resultado.js";

export type Autor = "persona" | "bucle";

/** Un tramo de un mensaje del usuario, por su largo: los de un mensaje suman su `content`. */
export interface Trozo {
  de: Autor;
  largo: number;
}

/** Un tramo con su texto: como se construye un mensaje, y como se lee. */
export interface Parte {
  de: Autor;
  texto: string;
}

/** La marca de un mensaje en un hilo guardado: la posicion del mensaje y sus trozos. */
export interface MarcaGuardada {
  mensaje: number;
  trozos: Trozo[];
}

type DeUsuario = Extract<Mensaje, { role: "user" }>;

declare const marcado: unique symbol;
/**
 * Un mensaje del usuario que ya dice quien escribio cada trozo. Solo existe en el
 * tipo (el simbolo no esta en el objeto): lo que lo hace imposible de fabricar sin
 * pasar por aqui es que ningun literal lo cumple.
 *
 * Y su texto, de solo lectura: cambiarlo sin cambiar su marca la descuadra, y solo
 * lo cambian `anadir` y `quitarDelBucle`, con ella. [auditoria, 15-11-2026] Con el
 * texto editable, recortar un mensaje del usuario compilaba sin un `as`, y al acabar
 * el turno `estado()` lanzaba por la marca descuadrada.
 */
export type MensajeMarcado = Readonly<DeUsuario> & { readonly [marcado]: true };

/** Lo unico que escribe en el texto de un mensaje marcado: `anadir` y `quitarDelBucle`, que mueven su marca con el. */
const editable = (mensaje: MensajeMarcado): DeUsuario => mensaje as DeUsuario;

/**
 * El historial de una conversacion: como `Mensaje`, salvo que cada `user` lleva su
 * marca, y cada `tool`, los datos de su resultado (`resultado.ts`).
 */
export type MensajeDelHistorial = Exclude<Mensaje, { role: "user" } | { role: "tool" }> | MensajeMarcado | ResultadoEnHistorial;

/** Por el objeto, no por la posicion: `podar` mueve las posiciones, y el mensaje se va con su marca. */
const marcas = new WeakMap<object, readonly Trozo[]>();

/** Por que `trozos` no vale como marca de un mensaje con ese texto, o "" si vale. */
export function marcaRota(contenido: string, trozos: readonly Trozo[]): string {
  if (!trozos.length) return "la marca no tiene ningun trozo";
  let suma = 0;
  for (const trozo of trozos) {
    if (trozo.de !== "persona" && trozo.de !== "bucle") return `un trozo de '${String(trozo.de)}', que no es nadie`;
    if (!Number.isSafeInteger(trozo.largo) || trozo.largo < 0) return `un trozo de largo ${trozo.largo}`;
    suma += trozo.largo;
  }
  if (suma !== contenido.length) {
    return `sus trozos suman ${suma} caracteres y el mensaje tiene ${contenido.length}`;
  }
  return "";
}

/**
 * Le pega su marca a un mensaje que ya existe: uno leido de disco, o la copia de
 * uno marcado. Lanza si no casa con el texto: ponerla mal seria peor que no tenerla.
 */
export function marcar(mensaje: DeUsuario, trozos: readonly Trozo[]): MensajeMarcado {
  const rota = marcaRota(mensaje.content, trozos);
  if (rota) throw new Error(`una marca que no casa con su mensaje: ${rota}`);
  marcas.set(mensaje, trozos.map(({ de, largo }) => ({ de, largo })));
  return mensaje as MensajeMarcado;
}

const trozosDeLasPartes = (partes: readonly Parte[]): Trozo[] =>
  partes.map(({ de, texto }) => ({ de, largo: texto.length }));

/**
 * Las partes que valen: un trozo vacio del bucle no dice nada (una nota que no
 * toca). Uno vacio de la persona si: es SU mensaje aunque no escribiera nada.
 */
const queValen = (partes: readonly Parte[]): Parte[] => partes.filter((p) => p.texto !== "" || p.de === "persona");

/**
 * Un mensaje nuevo del usuario, hecho de sus partes: las de la persona y las del
 * bucle, en orden. Uno sin nada --solo partes del bucle, y vacias-- lanza: no le
 * diria nada al modelo, y un proveedor puede rechazarlo. Es un fallo del codigo, y
 * se dice como tal al crearlo, no como una marca que no casa mas adelante.
 */
export function mensajeDe(...partes: Parte[]): MensajeMarcado {
  const validas = queValen(partes);
  if (!validas.length) throw new Error("el bucle no mete un mensaje vacio en el historial: no tendria nada que decir");
  return marcar({ role: "user", content: validas.map((p) => p.texto).join("") }, trozosDeLasPartes(validas));
}

/** Un mensaje que escribe el bucle entero: el empujon, `CORTADA`, el aviso del final, los frenos. */
export function delBucle(texto: string): MensajeMarcado {
  return mensajeDe({ de: "bucle", texto });
}

/** La marca de un mensaje, o lanza: leerla de uno que no la tiene es un fallo del codigo. */
function trozosDe(mensaje: DeUsuario): readonly Trozo[] {
  const trozos = marcas.get(mensaje);
  if (!trozos) {
    throw new Error(
      `un mensaje del usuario sin marca de quien lo escribio: ${JSON.stringify(mensaje.content.slice(0, 60))}`,
    );
  }
  return trozos;
}

/** La marca de un mensaje, o null si no la tiene (o no es del usuario). */
export function marcaDe(mensaje: Mensaje): readonly Trozo[] | null {
  return mensaje.role === "user" ? (marcas.get(mensaje) ?? null) : null;
}

/** Anade partes al final: el mensaje del turno que murio sin respuesta, juntado con el nuevo. */
export function anadir(mensaje: MensajeMarcado, ...partes: Parte[]): void {
  const antes = trozosDe(mensaje);
  const validas = queValen(partes);
  editable(mensaje).content += validas.map((p) => p.texto).join("");
  marcas.set(mensaje, [...antes, ...trozosDeLasPartes(validas)]);
}

/**
 * Quita el trozo del bucle que empieza en `desde` y dice `texto` (el aviso de
 * cambio de modelo de un turno que murio sin contestar). false, y nada tocado, si
 * ahi no hay un trozo del bucle con ese texto: lo de la persona no se quita nunca.
 */
export function quitarDelBucle(mensaje: MensajeMarcado, desde: number, texto: string): boolean {
  const trozos = trozosDe(mensaje);
  let inicio = 0;
  for (const [i, trozo] of trozos.entries()) {
    if (inicio > desde) break;
    if (inicio === desde && trozo.de === "bucle" && trozo.largo === texto.length && mensaje.content.startsWith(texto, desde)) {
      editable(mensaje).content = mensaje.content.slice(0, desde) + mensaje.content.slice(desde + texto.length);
      marcas.set(mensaje, trozos.filter((_, j) => j !== i));
      return true;
    }
    inicio += trozo.largo;
  }
  return false;
}

/** Las partes de un mensaje con su texto, en orden. Lanza si no tiene marca. */
export function partesDe(mensaje: DeUsuario): Parte[] {
  let inicio = 0;
  return trozosDe(mensaje).map(({ de, largo }) => {
    const texto = mensaje.content.slice(inicio, inicio + largo);
    inicio += largo;
    return { de, texto };
  });
}

/** Si el mensaje lo escribio entero el bucle. Por su marca, nunca por su texto. */
export function loEscribioElBucle(mensaje: DeUsuario): boolean {
  return trozosDe(mensaje).every((trozo) => trozo.de === "bucle");
}

/**
 * Lo que escribio la persona en un mensaje, sin el encuadre ni las notas del
 * bucle: una vez por cada vez que hablo (uno juntado lleva dos), sin los espacios
 * de los bordes y sin los vacios, como se pinta.
 */
export function loQueEscribio(mensaje: DeUsuario): string[] {
  return partesDe(mensaje)
    .filter((parte) => parte.de === "persona")
    .map((parte) => parte.texto.trim())
    .filter(Boolean);
}

/**
 * Por que las marcas de un historial no valen, dicho para un error, o "" si valen:
 * el primer mensaje del usuario sin marca, o con una que ya no casa con su texto.
 * Para guardar y retomar un hilo, y para las pruebas del bucle: un mensaje que se
 * colara sin pasar por aqui, o un texto cambiado sin su marca (con un `as`), sale
 * en todas. [auditoria, 15-11-2026] Solo miraba que la hubiera: `guardarHilo`
 * escribia una que no casaba, y ese hilo ya no se abria (`leerHilo` si lo mira).
 */
export function marcasRotas(mensajes: readonly Mensaje[]): string {
  for (const [i, mensaje] of mensajes.entries()) {
    if (mensaje.role !== "user") continue;
    const trozos = marcas.get(mensaje);
    if (!trozos) return `el mensaje ${i} del usuario no dice quien lo escribio: ${JSON.stringify(mensaje.content.slice(0, 60))}`;
    const rota = marcaRota(mensaje.content, trozos);
    if (rota) return `la marca del mensaje ${i} del usuario no casa con su texto: ${rota}`;
  }
  return "";
}

/**
 * Una copia del historial con lo pegado a cada mensaje pegado a su copia: la marca
 * de cada uno del usuario y los datos de cada resultado (`resultado.ts`). Es el
 * estado que se guarda (`Conversacion.estado`) y el que se retoma. Lanza si a uno
 * le falta: copiarlo sin ello seria perderlo.
 */
export function copiaMarcada(mensajes: readonly Mensaje[]): MensajeDelHistorial[] {
  const copia = structuredClone(mensajes) as Mensaje[];
  return copia.map((mensaje, i) => {
    if (mensaje.role === "user") return marcar(mensaje, trozosDe(mensajes[i] as DeUsuario));
    if (mensaje.role === "tool") return ponerDatos(mensaje, datosDe(mensajes[i] as Extract<Mensaje, { role: "tool" }>));
    return mensaje;
  });
}

/** Las marcas de un historial para guardarlo en disco, una por mensaje del usuario. Lanza si a uno le falta. */
export function marcasParaGuardar(mensajes: readonly Mensaje[]): MarcaGuardada[] {
  return mensajes.flatMap((mensaje, i) =>
    mensaje.role === "user" ? [{ mensaje: i, trozos: trozosDe(mensaje).map(({ de, largo }) => ({ de, largo })) }] : [],
  );
}

/**
 * Pega las marcas de un hilo guardado a sus mensajes, o dice por que no casan.
 * Todas o ninguna: una por cada mensaje del usuario, en su sitio y con los largos
 * de su texto. Lo leido de disco no se da por bueno, y una marca de mas, de menos
 * o fuera de sitio ensenaria como de la persona lo que no escribio.
 */
export function ponerMarcasGuardadas(mensajes: readonly Mensaje[], guardadas: readonly MarcaGuardada[]): string {
  const deUsuario = mensajes.flatMap((mensaje, i) => (mensaje.role === "user" ? [i] : []));
  if (guardadas.length !== deUsuario.length) {
    return `trae ${guardadas.length} marcas para ${deUsuario.length} mensajes del usuario`;
  }
  for (const [n, { mensaje, trozos }] of guardadas.entries()) {
    if (mensaje !== deUsuario[n]) return `la marca ${n} es del mensaje ${mensaje}, que no es el ${n + 1}.º del usuario`;
    const rota = marcaRota((mensajes[mensaje] as DeUsuario).content, trozos);
    if (rota) return `la marca del mensaje ${mensaje} no casa: ${rota}`;
  }
  for (const { mensaje, trozos } of guardadas) marcar(mensajes[mensaje] as DeUsuario, trozos);
  return "";
}
