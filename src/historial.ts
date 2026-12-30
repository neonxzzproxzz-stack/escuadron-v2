/**
 * El historial de la conversacion, y los dos frenos que impiden que reviente.
 *
 * La invariante de este archivo no es un detalle: un `tool_call` que se queda
 * sin su mensaje `tool` hace que la API devuelva 400 y se pierda el turno
 * entero. Cada vez que el bucle mete un mensaje a mitad --el empujon al
 * trabajo, el aviso de pasos-- hay que volver a pasarle `historialRoto`.
 */

import { loEscribioElBucle } from "./marcas.js";
import type { MensajeDelHistorial } from "./marcas.js";
import { recortarResultado } from "./resultado.js";

export interface LlamadaDeHerramienta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export type Mensaje =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: LlamadaDeHerramienta[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** Bloque multimodal de un mensaje saliente hacia la API (nunca guardado en el historial). */
export type BloqueDeContenido =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } };

/** Mensaje `user` efimero con capturas visuales adjuntas para la peticion al modelo. */
export interface MensajeMultipart {
  role: "user";
  content: BloqueDeContenido[];
}

/** Mensaje que acepta `Pedir`: historial de texto + posible mensaje `user` multipart efimero. */
export type MensajeSaliente = Mensaje | MensajeMultipart;

/**
 * Presupuesto de historial en caracteres. Por encima de esto se hace sitio: el
 * modelo tiene un techo de contexto y un hilo largo lo revienta.
 */
export const LIMITE_HISTORIAL = 240_000;

/**
 * A que fraccion del limite baja Pasada 1 cuando se dispara una epoca de
 * micro-compactacion: en vez de recortar un mensaje viejo en cada paso (lo que
 * invalida el KV-cache del proveedor en cada vuelta), se recorta un lote de una
 * vez para ganar varios pasos seguidos con prefijo estable.
 */
export const FACTOR_OBJETIVO_EPOCA = 0.65;

/**
 * Lo que queda de un resultado grande cuando hay que hacer sitio. Suficiente
 * para que el modelo reconozca de que iba --la cabecera de una lectura o el
 * codigo de salida de un comando van al principio-- y sepa si le hace falta
 * volver a pedirlo.
 */
export const RESTO_DE_RESULTADO = 400;

/**
 * Los ultimos mensajes no se encogen en la primera pasada: son el contexto con
 * el que el modelo trabaja AHORA, y encogerle el archivo que acaba de leer le
 * obliga a leerlo otra vez, que es el paso que se queria ahorrar.
 */
export const RECIENTES_INTOCABLES = 6;

export function tamano(mensajes: readonly MensajeSaliente[]): number {
  let total = 0;
  for (const mensaje of mensajes) total += JSON.stringify(mensaje).length;
  return total;
}

/**
 * Devuelve el problema, o "" si el historial es valido para la API.
 *
 * Se comprueba en las pruebas, no en produccion: es una invariante del codigo
 * que escribimos nosotros, no de lo que llega de fuera. En el v1 cazo un fallo
 * que jamas se vio en produccion, y esa es exactamente su utilidad.
 */
export function historialRoto(mensajes: readonly MensajeSaliente[]): string {
  let esperando: string[] = [];

  for (const mensaje of mensajes) {
    if (mensaje.role === "assistant" && mensaje.tool_calls?.length) {
      // Antes de abrir otra tanda: si la anterior quedo a medias, eso ya esta
      // roto. El v1 no lo miraba aqui y una tanda huerfana pasaba inadvertida.
      if (esperando.length) {
        return `un assistant abrio otra tanda con ${esperando.join(", ")} sin responder`;
      }
      esperando = mensaje.tool_calls.map((llamada) => llamada.id);
      continue;
    }
    if (mensaje.role === "tool") {
      const donde = esperando.indexOf(mensaje.tool_call_id);
      if (donde === -1) {
        return `un \`tool\` sin su llamada: ${JSON.stringify(mensaje).slice(0, 80)}`;
      }
      esperando.splice(donde, 1);
      continue;
    }
    if (esperando.length) {
      return `un ${mensaje.role} se colo antes de responder a ${esperando.join(", ")}`;
    }
  }

  return esperando.length ? `quedaron llamadas sin responder: ${esperando.join(", ")}` : "";
}

/**
 * Si `indice` es un punto limpio donde cortar `mensajes` para empezar la cola
 * activa de una vista compactada: nunca sobre `system` (`0`), nunca en medio de
 * una tanda `tool_calls`/`tool` y nunca empezando en un `tool`.
 */
export function esFronteraLimpia(mensajes: Mensaje[], indice: number): boolean {
  if (!Number.isInteger(indice) || indice < 1 || indice > mensajes.length) return false;
  if (indice < mensajes.length) {
    const siguiente = mensajes[indice]!;
    if (siguiente.role === "tool" || siguiente.role === "system") return false;
  }
  let esperando: string[] = [];
  for (let i = 0; i < indice; i++) {
    const mensaje = mensajes[i]!;
    if (mensaje.role === "assistant" && mensaje.tool_calls?.length) {
      if (esperando.length) return false;
      esperando = mensaje.tool_calls.map((llamada) => llamada.id);
    } else if (mensaje.role === "tool") {
      const donde = esperando.indexOf(mensaje.tool_call_id);
      if (donde === -1) return false;
      esperando.splice(donde, 1);
    } else if (esperando.length) {
      return false;
    }
  }
  return esperando.length === 0;
}

/**
 * Busca la frontera limpia mas temprana `>= minimo` tal que `mensajes.slice(desde)`
 * quepa dentro de `presupuestoCola` caracteres. Nunca parte una tanda `tool_calls`/`tool`.
 */
export function buscarFronteraDeCola(
  mensajes: Mensaje[],
  presupuestoCola: number,
  minimo = 1,
): number {
  const desdeMin = Math.max(1, Math.min(minimo, mensajes.length));
  const limpias = new Array<boolean>(mensajes.length + 1).fill(false);
  let esperando: string[] = [];
  let valido = true;

  for (let i = 0; i < mensajes.length; i++) {
    const mensaje = mensajes[i]!;
    if (i >= desdeMin && valido && esperando.length === 0 && mensaje.role !== "tool" && mensaje.role !== "system") {
      limpias[i] = true;
    }
    if (!valido) continue;
    if (mensaje.role === "assistant" && mensaje.tool_calls?.length) {
      if (esperando.length) {
        valido = false;
      } else {
        esperando = mensaje.tool_calls.map((llamada) => llamada.id);
      }
    } else if (mensaje.role === "tool") {
      const donde = esperando.indexOf(mensaje.tool_call_id);
      if (donde === -1) {
        valido = false;
      } else {
        esperando.splice(donde, 1);
      }
    } else if (esperando.length) {
      valido = false;
    }
  }
  if (valido && esperando.length === 0) limpias[mensajes.length] = true;

  let cola = 0;
  let elegida = mensajes.length;
  for (let i = mensajes.length - 1; i >= desdeMin; i--) {
    cola += JSON.stringify(mensajes[i]).length;
    if (cola > presupuestoCola) break;
    if (limpias[i]) elegida = i;
  }
  return elegida;
}

/**
 * Tira turnos viejos ENTEROS si el historial se pasa del presupuesto.
 *
 * Se corta siempre en un mensaje de la PERSONA, nunca en medio de un turno.
 * Perder un turno completo es feo; dejar el historial invalido rompe la
 * conversacion entera.
 *
 * De la persona, no cualquier `user`: el bucle mete los suyos a mitad de turno
 * (el aviso de pasos, el empujon, los frenos), y cuales son lo dice su marca
 * (`marcas.ts`), no su texto: por eso pide `MensajeDelHistorial`, donde cada
 * `user` la lleva. [revision del 10-11, con el modelo de mentira] Cortando en el
 * primer `user`, el historial podado empezaba por «AVISO: te quedan 3 pasos», sin
 * el encargo, y `historialRoto` no lo ve. Un mensaje de la persona con notas
 * delante (cambio de modelo, de modo, un deshacer, un corte) sigue siendo suyo.
 *
 * Solo vale ENTRE turnos. Dentro de uno, el unico turno que queda es el que se
 * esta dando y cortarlo se llevaria el encargo: para eso esta la de abajo.
 *
 * Devuelve cuantos mensajes quito, todos del principio (detras del sistema):
 * lo que queda retrocede eso. Quien guarde la posicion de un mensaje la tiene
 * que mover con el (los puntos de deshacer, `bucle.ts`): sin eso, al retomar
 * el hilo el boton de un turno salia bajo el mensaje de otro [medido, prueba
 * en rojo, 28-09-2026].
 */
export function podar(mensajes: MensajeDelHistorial[], limite: number): number {
  let quitados = 0;
  while (tamano(mensajes) > limite) {
    let corte = -1;
    for (let i = 2; i < mensajes.length; i++) {
      const mensaje = mensajes[i]!;
      if (mensaje.role === "user" && !loEscribioElBucle(mensaje)) {
        corte = i;
        break;
      }
    }
    if (corte === -1) break; // solo queda un turno: no se toca
    mensajes.splice(1, corte - 1);
    quitados += corte - 1;
  }
  return quitados;
}

/**
 * Hace sitio DENTRO del turno, encogiendo resultados viejos y grandes por epocas.
 *
 * Hace falta porque `podar` solo puede correr entre turnos, y el historial
 * crece mientras el turno dura: leer un archivo de 2.000 lineas son ~116.000
 * caracteres, casi la mitad del presupuesto, en tres llamadas. Dos archivos
 * asi y la peticion se pasa del contexto del modelo; ese error NO es
 * transitorio, asi que el turno muere con lo escrito a medias en el disco.
 *
 * Con histeresis (`objetivo = limite * FACTOR_OBJETIVO_EPOCA`): al cruzar
 * `limite`, Pasada 1 encoge en un solo lote lo viejo hasta bajar a `objetivo`
 * para que los pasos siguientes conserven el prefijo en el KV-cache. Pasada 2
 * solo corre si tras Pasada 1 sigue por encima de `limite`, y ahi para justo en
 * `limite` para tocar lo minimo posible del contexto reciente.
 *
 * No se BORRA ningun mensaje, se recorta su contenido. Un `tool` que
 * desaparece deja su `tool_call` huerfano: el mismo 400 que `podar` lleva
 * evitando desde el principio.
 *
 * Y no solo lo leido: lo escrito va en los ARGUMENTOS de las llamadas
 * (`argumentosEncogidos`). [revision del 10-11, con el modelo de mentira] Con
 * solo los `tool`, 14 escrituras de 20.000 caracteres dejaban el historial en
 * 283.683 con el limite en 240.000, igual antes y despues de encoger.
 *
 * Un resultado se recorta con `recortarResultado`, que mueve sus tramos con su
 * texto (`resultado.ts`): lo que dice de si --si fallo, su codigo-- no cambia, y
 * al reabrir el hilo se pinta como se pinto, aunque el texto ya no lo diga.
 */
export function encogerResultadosViejos(
  mensajes: MensajeDelHistorial[],
  limite = LIMITE_HISTORIAL,
  objetivo = Math.floor(limite * FACTOR_OBJETIVO_EPOCA),
): boolean {
  let queda = tamano(mensajes);
  if (queda <= limite) return false; // lo normal: no se paga nada

  // Primero lo viejo de verdad, bajando en un solo lote hasta `objetivo` para
  // no volver a mutar el prefijo en cada paso siguiente.
  const recientes = mensajes.length - RECIENTES_INTOCABLES;
  const metaPasada1 = Math.min(limite, Math.max(0, objetivo));
  const pasada1 = encogerHasta(mensajes, queda, metaPasada1, recientes, recientes);
  queda = pasada1.queda;
  if (queda <= limite) return pasada1.cambio;

  // No basto: un solo archivo enorme puede llenar el presupuesto el. Entonces
  // se encoge tambien lo reciente, MENOS el ultimo resultado, que es el que el
  // modelo tiene que leer para decidir el paso siguiente, y la ultima tanda de
  // llamadas, que es lo que acaba de hacer y a lo que contesta ese resultado.
  let ultimoResultado = 0;
  let ultimaTanda = 0;
  for (let i = 0; i < mensajes.length; i++) {
    const mensaje = mensajes[i]!;
    if (mensaje.role === "tool") ultimoResultado = i;
    if (mensaje.role === "assistant" && mensaje.tool_calls?.length) ultimaTanda = i;
  }
  const pasada2 = encogerHasta(mensajes, queda, limite, ultimoResultado, ultimaTanda);
  return pasada1.cambio || pasada2.cambio;
}

/** Encoge los `tool` de antes de `hastaResultado` y las llamadas de antes de `hastaLlamada`, de lo mas viejo a lo nuevo. */
function encogerHasta(
  mensajes: MensajeDelHistorial[],
  queda: number,
  objetivo: number,
  hastaResultado: number,
  hastaLlamada: number,
): { queda: number; cambio: boolean } {
  let cambio = false;
  for (let i = 1; i < Math.max(hastaResultado, hastaLlamada); i++) {
    const mensaje = mensajes[i]!;
    if (mensaje.role === "tool" && i < hastaResultado) {
      const contenido = mensaje.content;
      if (contenido.length <= RESTO_DE_RESULTADO * 2) continue; // encogerlo no daria sitio

      recortarResultado(
        mensaje,
        RESTO_DE_RESULTADO,
        `\n[...recortado para hacer sitio: eran ${contenido.length} caracteres. ` +
          `Si te hace falta entero, vuelve a pedirlo.]`,
      );
      queda -= contenido.length - mensaje.content.length;
      cambio = true;
    } else if (mensaje.role === "assistant" && i < hastaLlamada && mensaje.tool_calls) {
      // En su sitio, sin sustituir la llamada: su id y su orden no cambian.
      for (const llamada of mensaje.tool_calls) {
        const encogidos = argumentosEncogidos(llamada.function);
        if (encogidos === null) continue;
        // Como lo cuenta `tamano`: los argumentos van dentro del JSON como texto, escapados.
        queda -= JSON.stringify(llamada.function.arguments).length - JSON.stringify(encogidos).length;
        llamada.function.arguments = encogidos;
        cambio = true;
      }
    } else {
      continue;
    }
    if (queda <= objetivo) break;
  }
  return { queda, cambio };
}

/** Lo que queda de un texto escrito que ya no cabe. El archivo, como este ahora, esta en el disco. */
function notaDeLoEscrito(largo: number): string {
  return (
    `[recortado para hacer sitio: eran ${largo} caracteres. El archivo esta en el disco: si te ` +
    `hace falta, leelo con leer_archivo.]`
  );
}

/**
 * Los argumentos de una escritura o una edicion vieja con lo escrito cambiado por
 * una nota (`notaDeLoEscrito`), o null si no hay nada que ganar.
 *
 * JSON valido y con la misma forma, porque se reenvian al proveedor y los leen
 * otros: `ruta` intacta (de ella sale la pista de la fila al reabrir un hilo,
 * `repasar`), `contenido` una cadena, `viejo` y `nuevo` sueltos, con su `todas`
 * (una edicion por llamada, desde el 12-11), y en un hilo de antes, `ediciones`
 * una lista de tantas como habia, con sus textos cortos tal cual. El «+10 −13» y
 * el diff de la ventana no salen de aqui: van en `cambios`, colgados del `tool`.
 *
 * Unos argumentos que no son JSON (llegaron cortados) no se tocan: no tienen
 * forma que conservar, y su `tool` ya dice que no se ejecuto nada.
 */
function argumentosEncogidos(funcion: { name: string; arguments: string }): string | null {
  if (funcion.name !== "escribir_archivo" && funcion.name !== "editar_archivo") return null;
  if (funcion.arguments.length <= RESTO_DE_RESULTADO * 2) return null;
  let crudos: unknown;
  try {
    crudos = JSON.parse(funcion.arguments);
  } catch {
    return null;
  }
  // Con `=== null`, que estrecha tambien sin `strictNullChecks` (`ver_codigo`).
  if (typeof crudos !== "object" || crudos === null || Array.isArray(crudos)) return null;
  const args = crudos as Record<string, unknown>;
  const encoger = (texto: unknown): unknown =>
    typeof texto === "string" && texto.length > RESTO_DE_RESULTADO ? notaDeLoEscrito(texto.length) : texto;

  /** `viejo` y `nuevo` de una edicion, en su sitio: lo demas (`todas`), igual. */
  const encogerEdicion = (edicion: Record<string, unknown>): Record<string, unknown> => {
    const una = { ...edicion };
    for (const campo of ["viejo", "nuevo"]) if (campo in una) una[campo] = encoger(una[campo]);
    return una;
  };

  let nuevos: Record<string, unknown>;
  if (funcion.name === "escribir_archivo") {
    nuevos = { ...args, contenido: encoger(args["contenido"]) };
  } else {
    // La de ahora: los campos sueltos.
    nuevos = encogerEdicion(args);
    // La de un hilo de antes del 12-11: `ediciones`, una lista. Un texto ahi no se toca.
    const ediciones = args["ediciones"];
    if (Array.isArray(ediciones)) {
      nuevos["ediciones"] = ediciones.map((edicion: unknown) =>
        typeof edicion !== "object" || edicion === null || Array.isArray(edicion)
          ? edicion
          : encogerEdicion(edicion as Record<string, unknown>));
    }
  }
  const texto = JSON.stringify(nuevos);
  return texto.length < funcion.arguments.length ? texto : null;
}
