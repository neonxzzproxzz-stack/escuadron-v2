/**
 * El historial de la conversacion, y los dos frenos que impiden que reviente.
 *
 * La invariante de este archivo no es un detalle: un `tool_call` que se queda
 * sin su mensaje `tool` hace que la API devuelva 400 y se pierda el turno
 * entero. Cada vez que el bucle mete un mensaje a mitad --el empujon al
 * trabajo, el aviso de pasos-- hay que volver a pasarle `historialRoto`.
 */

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

/**
 * Presupuesto de historial en caracteres. Por encima de esto se hace sitio: el
 * modelo tiene un techo de contexto y un hilo largo lo revienta.
 */
export const LIMITE_HISTORIAL = 240_000;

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

export function tamano(mensajes: Mensaje[]): number {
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
export function historialRoto(mensajes: Mensaje[]): string {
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
 * Tira turnos viejos ENTEROS si el historial se pasa del presupuesto.
 *
 * Se corta siempre en un mensaje de la PERSONA, nunca en medio de un turno.
 * Perder un turno completo es feo; dejar el historial invalido rompe la
 * conversacion entera.
 *
 * De la persona, no cualquier `user`: el bucle mete los suyos a mitad de turno
 * (el aviso de pasos, el empujon, los frenos), y cuales son lo sabe el
 * (`loEscribioElBucle`, en `bucle.ts`, que importa este archivo: por eso se
 * pasa). [revision del 10-11, con el modelo de mentira] Cortando en el primer
 * `user`, el historial podado empezaba por «AVISO: te quedan 3 pasos», sin el
 * encargo, y `historialRoto` no lo ve. Un mensaje de la persona con notas
 * delante (cambio de modelo, de modo, un deshacer, un corte) sigue siendo suyo.
 * Obligatorio a proposito: un valor por defecto aqui seria el fallo de antes.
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
export function podar(
  mensajes: Mensaje[],
  limite: number,
  loEscribioElBucle: (contenido: string) => boolean,
): number {
  let quitados = 0;
  while (tamano(mensajes) > limite) {
    let corte = -1;
    for (let i = 2; i < mensajes.length; i++) {
      const mensaje = mensajes[i]!;
      if (mensaje.role === "user" && !loEscribioElBucle(mensaje.content)) {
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
 * Hace sitio DENTRO del turno, encogiendo resultados viejos y grandes.
 *
 * Hace falta porque `podar` solo puede correr entre turnos, y el historial
 * crece mientras el turno dura: leer un archivo de 2.000 lineas son ~116.000
 * caracteres, casi la mitad del presupuesto, en tres llamadas. Dos archivos
 * asi y la peticion se pasa del contexto del modelo; ese error NO es
 * transitorio, asi que el turno muere con lo escrito a medias en el disco.
 *
 * No se BORRA ningun mensaje, se recorta su contenido. Un `tool` que
 * desaparece deja su `tool_call` huerfano: el mismo 400 que `podar` lleva
 * evitando desde el principio.
 */
export function encogerResultadosViejos(
  mensajes: Mensaje[],
  limite = LIMITE_HISTORIAL,
): void {
  let queda = tamano(mensajes);
  if (queda <= limite) return; // lo normal: no se paga nada

  // Primero lo viejo de verdad. Si con eso basta --y casi siempre basta-- el
  // modelo conserva entero todo el contexto reciente.
  queda = encogerHasta(mensajes, queda, limite, mensajes.length - RECIENTES_INTOCABLES);
  if (queda <= limite) return;

  // No basto: un solo archivo enorme puede llenar el presupuesto el. Entonces
  // se encoge tambien lo reciente, MENOS el ultimo resultado, que es el que el
  // modelo tiene que leer para decidir el paso siguiente.
  let ultimo = 0;
  for (let i = 0; i < mensajes.length; i++) {
    if (mensajes[i]!.role === "tool") ultimo = i;
  }
  encogerHasta(mensajes, queda, limite, ultimo);
}

function encogerHasta(
  mensajes: Mensaje[],
  queda: number,
  limite: number,
  hasta: number,
): number {
  for (let i = 1; i < Math.max(1, hasta); i++) {
    const mensaje = mensajes[i]!;
    if (mensaje.role !== "tool") continue;
    const contenido = mensaje.content;
    if (contenido.length <= RESTO_DE_RESULTADO * 2) continue; // encogerlo no daria sitio

    mensaje.content =
      contenido.slice(0, RESTO_DE_RESULTADO) +
      `\n[...recortado para hacer sitio: eran ${contenido.length} caracteres. ` +
      `Si te hace falta entero, vuelve a pedirlo.]`;
    queda -= contenido.length - mensaje.content.length;
    if (queda <= limite) break;
  }
  return queda;
}
