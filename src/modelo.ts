/**
 * La unica pieza que habla con el API. Todo lo demas se prueba sin ella.
 *
 * Tres cosas que no son obvias y que costaron caro:
 *
 * 1. **Los reintentos viven AQUI, por debajo del bucle, y SOLO aqui.** Antes
 *    hacian `continue` sobre el bucle de pasos: cada saturacion del proveedor se
 *    comia un paso del presupuesto y reintentaba al instante, que es justo lo
 *    que no hay que hacer con un servidor saturado. [medido] 3 reintentos son
 *    14 segundos, y una caida de red dura mas que eso; por eso son 6, con
 *    retroceso: 2+4+8+16+32+64, poco mas de dos minutos. Y el SDK trae los
 *    suyos, callados: se apagan (ver `crearPedir`). Si el proveedor dice cuanto
 *    esperar (`Retry-After`), se espera eso en vez del retroceso; y en un paso
 *    nunca se esperan mas de 5 minutos en total, pida lo que pida.
 *
 * 2. **En streaming, y no por lucirse.** Un modelo grande tarda de 1,5 a 3
 *    minutos por paso: sin esto son tres minutos de pantalla quieta, y una app
 *    quieta parece rota.
 *
 * 3. **Un stream que se calla se corta.** El `timeout` del SDK no lo vigila.
 *
 * 4. **Pedir el gasto no puede tumbar el agente.** En streaming hay que pedir
 *    `stream_options: { include_usage: true }` o no llega `usage`, pero no todos
 *    los compatibles con OpenAI lo aceptan: [medido, contra un servidor de
 *    mentira] uno que lo rechaza devuelve `400 Unrecognized request argument`, y
 *    un 400 NO se reintenta --y hace bien: es un fallo nuestro--, asi que con
 *    ese proveedor el agente no daria ni un paso. Contar tokens es informativo:
 *    se reintenta UNA vez sin pedirlo y se deja de pedir para el resto.
 */

import OpenAI, { APIConnectionError, APIError } from "openai";

import type { Pedir, Respuesta } from "./bucle.js";
import { textoPrevioDeMultipart } from "./compactar.js";
import type { MensajeSaliente } from "./compactar.js";
import type { LlamadaDeHerramienta, Mensaje } from "./historial.js";
import { esquemaParaElModelo } from "./herramientas.js";
import { deLaRespuesta } from "./uso.js";
import type { Uso } from "./uso.js";

export const REINTENTOS = 6;
export const ESPERA_BASE = 2_000; // ms

/**
 * El tope de tokens de salida de UNA respuesta, razonamiento incluido, cuando no
 * se pone otro: cada modelo puede llevar el suyo (`topes.ts`, que se lo pasa a
 * `crearPedir`). La misma cifra va en la peticion y en el esquema de
 * `escribir_archivo`: un modelo que no la sabe manda el archivo entero, se corta
 * y lo pierde. El vigilante del silencio la sigue sola (`silencioPara`).
 *
 * Subido de 8.192 a 32.768 el 24-12-2026: los modelos que razonan comparten
 * este presupuesto entre `reasoning_content` y `tool_calls`. [medido, 24-12-2026,
 * `firma` con `nemotron-3.5-super-vl-120b-a12b`] con 8.192 el paso 5 se corto a
 * los 96,6 s sin aplicar ninguna edicion; con 32.768 aplico las 5 ediciones de
 * golpe sin cortarse. Claude Code y OpenCode usan tambien 32k por defecto.
 */
export const MAX_TOKENS = 32_768;

/**
 * Cuanto puede estar el proveedor sin mandar NADA --ni cabeceras, ni un trozo
 * de texto, ni uno de razonamiento-- antes de darlo por colgado.
 *
 * Cinco minutos. El reloj se reinicia con CADA trozo, y un modelo que razona en
 * voz alta no lo dispara aunque tarde diez minutos; pero no todo llega en
 * trozos. [medido, 24-09-2026, proxy contra NVIDIA] NVIDIA NO manda los
 * argumentos de una herramienta segun se escriben: los guarda y los manda
 * enteros al final. Nemotron ultra estuvo 197,7 s sin mandar un byte mientras
 * generaba 8.192 tokens (`MAX_TOKENS`, arriba), y con los 180 s de antes el
 * vigilante corto tres veces seguidas la escritura de un index.html: el turno
 * murio con la carpeta vacia. Con el tope de 8.192 y esa velocidad, 300 s deja
 * margen; lo que se pierde es tardar dos minutos mas en ver un proveedor
 * colgado de verdad, y eso la ventana ya lo ensena (su linea de actividad:
 * «Pensando · 2 min 10 s»).
 *
 * Es el suelo (medido con 8.192): con un tope mayor, `silencioPara`.
 */
export const SILENCIO_MAX = 300_000; // ms

/**
 * [medido, 24-09-2026, ver `SILENCIO_MAX`] Lo que tarda en salir un token sin que
 * llegue nada: 197,7 s para 8.192, unos 24 ms.
 */
const MS_POR_TOKEN_CALLADO = 197_700 / 8_192;

/**
 * La holgura de hoy sobre lo medido: 300 s para 197,7 s son 1,52 veces. Con 1,5,
 * 8.192 da 297 s y queda en los 300 s del suelo.
 */
const HOLGURA_DEL_SILENCIO = 1.5;

/**
 * Techo por defecto del vigilante de silencio en el cuerpo del stream (10 min).
 *
 * [medido, 25-12-2026, directo desde Windows contra NVIDIA con `proxy-medida.mjs`]
 * En 4 respuestas reales de `nvidia/nemotron-3.5-super-vl-120b-a12b` (hasta 43,7 s y
 * 3.754 tokens de salida, `escribir_archivo` de 4.461 chars), NVIDIA envio **NINGUN
 * comentario `:`** y el mayor hueco sin contenido fue de **11,5 s** (1,4–2,0 s en las
 * cortas). Los `:` cada 15 s medidos el 14-11-2026 los inyectaba el proxy del contenedor:
 * en Windows `silencioMax` es el unico detector de cuelgue real en el cuerpo. Acotar el
 * default a 600 s evita esperas de 20–79 min; para proveedores extraordinariamente lentos
 * sin streaming existe `ESCUADRON_SILENCIO_MAX` (en segundos, 1–7200).
 */
export const SILENCIO_TECHO = 600_000; // ms
const SILENCIO_OVERRIDE_MAX_S = 7_200;

/**
 * Cuanto puede callar el proveedor con ese tope: lo que tardaria en generar el
 * tope entero sin mandar nada, con la holgura de hoy, en segundos enteros (es lo
 * que lee la persona si corta), entre `SILENCIO_MAX` (300 s) y `SILENCIO_TECHO`
 * (600 s). 8.192 son 300 s; 16.384, 594 s; 32.768+, 600 s.
 *
 * Si `ESCUADRON_SILENCIO_MAX` trae un numero valido en segundos (1–7200), manda
 * sobre el calculo automatico.
 */
export function silencioPara(
  maxTokens: number,
  entorno: Record<string, string | undefined> = process.env,
): number {
  const crudo = entorno["ESCUADRON_SILENCIO_MAX"]?.trim();
  if (crudo) {
    const seg = Number(crudo);
    if (Number.isFinite(seg) && seg >= 1 && seg <= SILENCIO_OVERRIDE_MAX_S) {
      return Math.round(seg) * 1_000;
    }
  }
  const enGenerarse = Math.ceil((maxTokens * MS_POR_TOKEN_CALLADO * HOLGURA_DEL_SILENCIO) / 1000) * 1000;
  return Math.min(SILENCIO_TECHO, Math.max(SILENCIO_MAX, enGenerarse));
}

/**
 * El plazo propio del `fetch` de Node, por debajo del SDK y del vigilante: undici
 * corta a los 300 s sin cabeceras y a los 300 s sin un trozo del cuerpo.
 * [medido, 13-11-2026, Node 22.23 contra un servidor que callaba] los dos a los
 * 300,9 s, con `UND_ERR_HEADERS_TIMEOUT` y `UND_ERR_BODY_TIMEOUT`. Hasta aqui
 * coincidia con `SILENCIO_MAX` y no se notaba; con un silencio mayor, Node cortaria
 * antes que el vigilante, sin su mensaje y sin que nadie supiera por que. El SDK
 * avisa de lo mismo (`client.js`: «configure a matching undici fetch»).
 */
export const PLAZO_DE_NODE = 300_000; // ms

/**
 * Plazo maximo esperando las cabeceras HTTP (TTFB), independiente del cuerpo del stream.
 * Aunque `silencioPara(32_768)` suba a 10 min para el cuerpo, una conexion colgada
 * antes de devolver cabeceras HTTP 200 (cola muerta, TCP half-open) no tiene latidos
 * y no debe tardar 10 minutos en reintentarse.
 */
export const CABECERA_MAX = SILENCIO_MAX; // ms

/**
 * Lo minimo que se espera un LATIDO antes de dar la conexion por muerta.
 *
 * [medido, 14-11-2026, proxy de contenedor contra NVIDIA] Llegaba un comentario SSE `:`
 * cada 15 s (14,94–15,07 s). [medido, 25-12-2026, directo desde Windows contra NVIDIA]
 * Sin proxy intermedio NVIDIA envio 0 comentarios `:` en 4 respuestas (hasta 43,7 s):
 * los `:` del 14-11 los ponia el proxy del contenedor. Este vigilante sigue siendo util
 * con cualquier proveedor o proxy que si emita `:` (p. ej. proxies corporativos o
 * proveedores SSE con keep-alive), y con los que no laten nunca se arma y queda
 * `silencioPara` acotado a `SILENCIO_TECHO` (600 s).
 */
export const LATIDO_MIN = 60_000; // ms
const LATIDOS_PERDIDOS = 4;

/** Lo que `crearPedir` le cuelga a cada peticion para enterarse de cabeceras y bytes. */
interface ConLatidos {
  alAbrir?: () => void;
  alLlegar?: (latido: boolean) => void;
}

/**
 * El `fetch` de siempre, que ademas avisa al llegar las cabeceras (`alAbrir`) y de
 * cada trozo de BYTES de la respuesta y de si traia un comentario SSE (una linea que
 * empieza por `:`), que es lo que el SDK no ensena. El `fetch` global se busca en
 * cada llamada, no al cargar: asi lo que lo sustituya (una prueba) sigue valiendo.
 */
const fetchConLatidos = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const { alAbrir, alLlegar, ...resto } = (init ?? {}) as RequestInit & ConLatidos;
  const respuesta = await fetch(url, resto);
  alAbrir?.();
  if (!alLlegar || !respuesta.body) return respuesta;
  const texto = new TextDecoder();
  // El ultimo caracter del trozo anterior: un `\n` y un `:` pueden llegar en dos.
  let ultimo = "\n";
  const vigilado = respuesta.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(bytes, salida) {
        const nuevo = texto.decode(bytes, { stream: true });
        alLlegar((ultimo + nuevo).includes("\n:"));
        if (nuevo) ultimo = nuevo.slice(-1);
        salida.enqueue(bytes);
      },
    }),
  );
  return new Response(vigilado, {
    status: respuesta.status,
    statusText: respuesta.statusText,
    headers: respuesta.headers,
  });
};

/**
 * Un `Agent` del undici que trae Node, con esos plazos, o null si no se puede.
 *
 * Sin dependencias: `undici` no se importa (seria la cuarta, ver `package.json`).
 * Se toma la clase del despachador global de Node, que existe en cuanto se carga
 * su `fetch` (por eso el `data:`, que no sale de la maquina), y es la misma version
 * que la de ese `fetch`: uno de otra version no se puede mezclar con el. Si un dia
 * Node deja de guardarlo ahi, se dice (ver `crearPedir`) y se sigue con el de 300 s.
 */
async function despachadorConPlazo(headersMs: number, bodyMs: number): Promise<object | null> {
  const clave = Symbol.for("undici.globalDispatcher.1");
  const global = globalThis as unknown as Record<symbol, { constructor?: unknown } | undefined>;
  try {
    if (!global[clave]) await fetch("data:,");
    const Clase = global[clave]?.constructor;
    if (typeof Clase !== "function") return null;
    return new (Clase as new (opciones: object) => object)({ headersTimeout: headersMs, bodyTimeout: bodyMs });
  } catch {
    return null;
  }
}

/**
 * Lo mas que se espera en UN paso entre reintentos, sumando todas las esperas:
 * lo que pida el proveedor con `Retry-After` y el retroceso.
 *
 * Cinco minutos. Un limite por minuto pide del orden de 60 s --el plan gratis
 * de UnoRouter daba 1 peticion por minuto (12-09, ver el handoff)-- y esperar
 * eso es lo correcto. Lo que pase de minutos es una cuota, no un atasco:
 * esperarlo con la pantalla quieta parece un agente colgado, y reintentar
 * antes es gastar para oir lo mismo. El retroceso de siempre (126 s) cabe
 * entero. [DESCONOCIDO: que cabeceras mandan de verdad Token Harbor, NVIDIA y
 * UnoRouter; esto solo se ha visto contra un servidor de mentira.]
 *
 * Se suma y no se mira reintento a reintento: [auditoria, 14-09-2026] con el
 * tope solo por reintento, un proveedor que contestara siempre
 * `Retry-After: 299` tenia el agente parado 6 x 299 s, media hora.
 */
export const ESPERA_MAX_POR_PASO = 300_000; // ms

export interface OpcionesDeModelo {
  apiKey: string;
  modelo: string;
  baseURL?: string;
  /** Sin el, `MAX_TOKENS`. El silencio que se aguanta sale de aqui (`silencioPara`). */
  maxTokens?: number;
  /**
   * De donde sale `maxTokens` y como se baja (`topeDeSalida`, en `topes.ts`): va en
   * el error si el proveedor lo rechaza. Sin el, solo que se baje el de ese modelo.
   */
  comoBajarElTope?: string;
  temperatura?: number;
  /** Existen para poder probar reintentos y cortes sin esperar minutos. */
  reintentos?: number;
  esperaBaseMs?: number;
  esperaMaxMs?: number;
  silencioMaxMs?: number;
  cabeceraMaxMs?: number;
  latidoMinMs?: number;
  /**
   * Para preguntarle algo que se contesta con texto (`oficio/afinar.ts`). Sin
   * herramientas delante no puede ponerse a usarlas, y se ahorran sus descripciones.
   */
  sinHerramientas?: boolean;
}

/**
 * Frases que delatan una saturacion del proveedor cuando NO llega como
 * `APIError`.
 *
 * [medido, corriendo de verdad contra NVIDIA] El proveedor mando "Service
 * temporarily overloaded" DENTRO del stream: el SDK la levanto como un `Error`
 * pelado --su `name` era "Error"-- asi que `instanceof APIError` no la veia y
 * el turno murio en el paso 4 sin reintentar ni una vez. Justo el caso para el
 * que existen los reintentos.
 *
 * Mirar el mensaje es fragil y se sabe. Pero el reparto de riesgos no esta
 * repartido: reintentar de mas cuesta dos minutos de espera, y reintentar de
 * menos tira una tarea con varias llamadas ya pagadas. Por eso esto es un
 * COMPLEMENTO del tipo, nunca su sustituto.
 */
const SATURADO =
  /overload|saturad|rate.?limit|too many requests|timeout|timed out|temporarily|unavailable|try again|hang up|econnreset|socket/i;

/**
 * Los `code` de la cadena de causas de un error, del de fuera al de dentro: el SDK
 * envuelve el `TypeError: fetch failed` de undici, que envuelve el de verdad
 * (`UND_ERR_SOCKET`, `ECONNRESET`, `ENOTFOUND`...). Con tope, por si la cadena da
 * la vuelta.
 */
function codigosDeLaCausa(error: unknown): string[] {
  const codigos: string[] = [];
  let actual: unknown = error;
  for (let i = 0; i < 8 && typeof actual === "object" && actual !== null; i++) {
    const { code, cause } = actual as { code?: unknown; cause?: unknown };
    if (typeof code === "string" && code) codigos.push(code);
    actual = cause;
  }
  return codigos;
}

/**
 * Los codigos de undici y del sistema que delatan un fallo de RED: la conexion se
 * corto, no se pudo abrir o se quedo sin plazo. Un error con uno de estos en su
 * cadena de causas es un corte, venga con el tipo que venga.
 */
const CODIGOS_DE_RED = new Set([
  "UND_ERR_SOCKET",
  "UND_ERR_CLOSED",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ETIMEDOUT",
  "EPIPE",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETDOWN",
  "ENETUNREACH",
  "EHOSTUNREACH",
]);

/** Un fallo del proveedor del que tiene sentido reintentar. */
export function esTransitorio(error: unknown): boolean {
  // Un fallo de RED: la peticion no llego o la respuesta no volvio (el SDK lo
  // levanta como «Connection error.» o «Request timed out.», sin estado). [usuario,
  // 14-11-2026] Sin esto un corte de un momento tiraba el turno entero tras un
  // archivo de 8 minutos: la frase no casa con `SATURADO`. La excepcion, el
  // despachador que no casa con el `fetch` (el SDK lo reconoce por este codigo):
  // es nuestro, como un 400, y esperar no lo arregla.
  if (error instanceof APIConnectionError) return !codigosDeLaCausa(error).includes("UND_ERR_INVALID_ARG");
  if (error instanceof APIError) {
    const estado = error.status ?? 0;
    if (estado === 408 || estado === 409 || estado === 429 || estado >= 500) return true;
    // Un 400 o un 401 son fallos NUESTROS: reintentarlos es perder dos minutos
    // para recibir exactamente el mismo error.
    if (estado >= 400) return false;
  }
  // Un corte a MITAD del cuerpo no llega como `APIConnectionError`: undici lo
  // levanta mientras se lee el stream, como `TypeError: terminated` con la causa
  // de red debajo. [medido, 14-11-2026, contra NVIDIA] se corto a los 86 s de una
  // respuesta; sin esto el turno moria. Si ya salio texto, quien no reintenta es
  // `crearPedir` (`emitido`), no esto.
  if (codigosDeLaCausa(error).some((codigo) => CODIGOS_DE_RED.has(codigo))) return true;
  const mensaje = error instanceof Error ? error.message : "";
  return SATURADO.test(mensaje);
}

/**
 * Si el proveedor ha rechazado NUESTRA peticion del gasto.
 *
 * Estrecho a proposito: se exige que el mensaje nombre el campo. Ensancharlo a
 * "cualquier 400" apagaria el contador de tokens ante un error nuestro
 * cualquiera, y nadie se enteraria de por que dejo de haber numeros -- justo la
 * degradacion silenciosa que este archivo evita en todo lo demas.
 */
export function rechazaElUso(error: unknown): boolean {
  const mensaje = error instanceof Error ? error.message : "";
  if (!/stream_options|include_usage/i.test(mensaje)) return false;
  return !(error instanceof APIError) || (error.status ?? 400) === 400;
}

/**
 * Limites por minuto o cuota: nunca son un contexto lleno, aunque mencionen
 * `tokens` o `context`. Compactar ante un 429 o un limite de TPM no arregla
 * nada y tiraria contexto util.
 */
const PATRON_TPM_O_CUOTA = /tokens?\s+per\s+min|rate.?limit|\btpm\b|quota/i;

/**
 * Frases con las que OpenAI, vLLM/NVIDIA, DeepSeek, OpenRouter, Anthropic y
 * LiteLLM avisan de que los mensajes ya no caben en la ventana del modelo.
 */
const PATRON_CONTEXTO_LLENO =
  /context_length_exceeded|context_window_exceeded|ContextWindowExceededError|maximum context length|context window.*exceed|exceeds? (?:the )?(?:model'?s |endpoint'?s )?(?:maximum )?(?:context|input|token)|prompt is too long|prompt_too_long|input (?:is too long|token count.*exceeds)|reduce the length of (?:the )?messages|too many tokens.*(?:context|limit|window)|maximum prompt length/i;

/** Estados HTTP donde un rechazo puede ser por contexto lleno (nunca 401/402/403/404/429/5xx). */
const ESTADOS_DE_CONTEXTO = new Set([400, 413, 422]);

/**
 * Si el proveedor rechazo la peticion porque el historial no cabe en la ventana
 * del modelo (400, 413, 422 o un error dentro del stream SSE).
 */
export function esContextoLleno(error: unknown): boolean {
  if (error instanceof APIError) {
    if (error.status === undefined || !ESTADOS_DE_CONTEXTO.has(error.status)) return false;
  } else if (!(error instanceof Error)) {
    return false;
  }
  const mensaje = error instanceof Error ? error.message : "";
  if (PATRON_TPM_O_CUOTA.test(mensaje)) return false;
  if (error instanceof APIError) {
    if (error.code === "context_length_exceeded" || error.code === "context_window_exceeded") return true;
    if (error.status === 413) return true;
  }
  return PATRON_CONTEXTO_LLENO.test(mensaje);
}

const VENTANA_MIN_EN_ERROR = 4_096;
const VENTANA_MAX_EN_ERROR = 10_000_000;

const PATRONES_VENTANA_EN_ERROR = [
  /maximum context length is (\d+)/i,
  /Max Input Tokens\s*=\s*(\d+)/i,
  />\s*(\d+)\s*maximum/i,
  /tokens allowed \((\d+)\)/i,
];

/**
 * La ventana total de tokens que declara el proveedor en un error de contexto
 * lleno, o `null` si no la nombra o cae fuera de un rango creible.
 */
export function techoDeContextoEnError(error: unknown): number | null {
  if (!(error instanceof Error)) return null;
  for (const patron of PATRONES_VENTANA_EN_ERROR) {
    const hallado = patron.exec(error.message);
    if (!hallado) continue;
    const tokens = Number(hallado[1]);
    if (Number.isSafeInteger(tokens) && tokens >= VENTANA_MIN_EN_ERROR && tokens <= VENTANA_MAX_EN_ERROR) {
      return tokens;
    }
  }
  return null;
}

/**
 * Si el proveedor ha rechazado el TOPE de salida: un 400 que nombra `max_tokens`.
 * Con un tope por modelo es un fallo nuestro y se arregla bajandolo; no se
 * reintenta con otro valor a escondidas, se le dice a la persona donde (`crearPedir`).
 *
 * Fuera, el que no acepta el NOMBRE del campo: [OpenAI, sus modelos que razonan]
 * «Unsupported parameter: 'max_tokens' is not supported with this model. Use
 * 'max_completion_tokens' instead». Ahi bajar el tope no arregla nada, y decirlo
 * mandaria a la persona a tocar lo que no es: ese error llega como llega.
 *
 * Tambien fuera el 400 de vLLM/NVIDIA cuando `prompt_tokens + max_tokens` supera
 * la ventana del modelo: nombra `max_tokens`, pero la causa es contexto lleno y
 * el bucle tiene que compactar y reintentar en vez de culpar a `topes.json`.
 */
export function rechazaElTope(error: unknown): boolean {
  if (esContextoLleno(error)) return false;
  if (!(error instanceof APIError) || error.status !== 400) return false;
  return /max_tokens/i.test(error.message) && !/unsupported parameter/i.test(error.message);
}

const ESTADOS_DE_IMAGEN = new Set([400, 415, 422]);
const PATRON_RECHAZA_IMAGENES =
  /image_url|multimodal|\bvision\b|image\s+input|does not support image|images? (?:are|is) not supported|content.*array|expected.*string/i;

/**
 * Si el proveedor rechazo los bloques `image_url` porque el modelo no soporta
 * entradas visuales. Se evalua SIEMPRE detras de `esContextoLleno`: un 400/413
 * por exceso de contexto no significa falta de vision.
 */
export function rechazaImagenes(error: unknown): boolean {
  if (esContextoLleno(error)) return false;
  if (error instanceof APIError) {
    // Un error emitido dentro del stream SSE (p. ej. vLLM/NVIDIA) llega como APIError con status undefined.
    if (error.status !== undefined && !ESTADOS_DE_IMAGEN.has(error.status)) return false;
  } else if (!(error instanceof Error)) {
    return false;
  }
  const mensaje = error instanceof Error ? error.message : "";
  return PATRON_RECHAZA_IMAGENES.test(mensaje);
}

function esMensajeMultipart(m: MensajeSaliente): m is Extract<MensajeSaliente, { content: readonly unknown[] }> {
  return m.role === "user" && Array.isArray(m.content);
}

/** Si algun mensaje saliente lleva contenido multipart con bloques `image_url`. */
export function tieneImagenes(mensajes: readonly MensajeSaliente[]): boolean {
  return mensajes.some((m) => esMensajeMultipart(m) && m.content.some((b) => b.type === "image_url"));
}

/**
 * Despoja los bloques `image_url` de los mensajes salientes para reintentar en
 * solo texto: si el `user` final tenia texto previo fusionado (`delBucle`), lo
 * restaura como `{ role: "user", content: textoPrevio }`; si era solo el
 * envoltorio de capturas, lo elimina entero para no dejar un `user` huerfano.
 */
export function quitarImagenesDeMensajes(mensajes: readonly MensajeSaliente[]): {
  mensajes: Mensaje[];
  quitadas: boolean;
} {
  const limpios: Mensaje[] = [];
  let quitadas = false;
  for (const m of mensajes) {
    if (esMensajeMultipart(m)) {
      quitadas = true;
      const previo = textoPrevioDeMultipart(m);
      if (previo === null) continue;
      if (typeof previo === "string") {
        limpios.push({ role: "user", content: previo });
        continue;
      }
      const textos = m.content
        .filter((b): b is { type: "text"; text: string } => b.type === "text" && b.text.trim() !== "")
        .map((b) => b.text)
        .join("\n\n");
      if (textos) limpios.push({ role: "user", content: textos });
      continue;
    }
    limpios.push(m);
  }
  return { mensajes: limpios, quitadas };
}

/**
 * Cuanto pide esperar el proveedor antes de volver a intentarlo, en ms, o null
 * si no lo dice o dice algo que no se entiende.
 *
 * `retry-after-ms` es la de OpenAI y manda por precisa; `retry-after` es la del
 * estandar HTTP, en segundos o como fecha. Una saturacion que llega DENTRO del
 * stream no trae cabeceras: ahi sigue valiendo el retroceso.
 */
export function esperaPedida(error: unknown, ahora = Date.now()): number | null {
  if (!(error instanceof APIError) || !error.headers) return null;
  const numero = /^\d+(\.\d+)?$/;
  const enMs = error.headers.get("retry-after-ms")?.trim();
  if (enMs && numero.test(enMs)) return Math.round(Number(enMs));
  const crudo = error.headers.get("retry-after")?.trim();
  if (!crudo) return null;
  // Los segundos se miran antes que la fecha: `Date.parse("7")` da el ano 2001.
  if (numero.test(crudo)) return Math.round(Number(crudo) * 1000);
  const cuando = Date.parse(crudo);
  return Number.isNaN(cuando) ? null : Math.max(0, cuando - ahora);
}

/** El largo de lo que se cuenta del mensaje de un fallo: cabe en una linea del aviso. */
const LARGO_DEL_FALLO = 160;

/**
 * Que fallo, en una linea corta: el estado (o «?» si no lo hubo) y el nombre como
 * siempre, mas el mensaje y los codigos de su causa. [usuario, 14-11-2026] Con solo
 * «? Error» no se sabia si fue la red, un plazo o el proveedor: el mensaje dice
 * cual («Connection error.», «Request timed out.»), y el codigo de undici o del
 * sistema (`ECONNRESET`, `UND_ERR_CONNECT_TIMEOUT`, `ENOTFOUND`) dice por que.
 */
export function describirFallo(error: unknown): string {
  const base =
    error instanceof APIError ? `${error.status ?? "?"} ${error.name}` : ((error as Error)?.name ?? "Error");
  let mensaje = (error instanceof Error ? error.message : String(error)).split("\n")[0]!.replace(/\s+/g, " ").trim();
  // El SDK pone el estado delante del mensaje («503 upstream caido»): ya va en la base.
  if (error instanceof APIError && error.status && mensaje.startsWith(`${error.status} `)) {
    mensaje = mensaje.slice(`${error.status} `.length);
  }
  if (mensaje.length > LARGO_DEL_FALLO) mensaje = `${mensaje.slice(0, LARGO_DEL_FALLO - 1)}…`;
  const codigos = [...new Set(codigosDeLaCausa(error))];
  // Sin codigo detras, lo que sigue es «; reintento»: «(timeout).;» sobraba.
  if (!codigos.length) mensaje = mensaje.replace(/\.$/, "");
  return (
    base + (mensaje ? `: ${mensaje}` : "") + (codigos.length ? ` (${codigos.join(", ")})` : "")
  );
}

/** Lo que lanza la peticion cuando la corta la persona. Nunca se reintenta. */
const interrumpida = (): Error => new Error("Interrumpido por el usuario.");

/**
 * Espera, salvo que la corten. Una espera de reintento puede ser de minutos, y
 * un Ctrl+C que no se atiende hasta que acaba es un Ctrl+C que no funciona.
 */
const esperar = (ms: number, corte?: AbortSignal) =>
  new Promise<void>((listo, fallo) => {
    if (corte?.aborted) return fallo(interrumpida());
    const alCortar = (): void => {
      clearTimeout(reloj);
      fallo(interrumpida());
    };
    const reloj = setTimeout(() => {
      corte?.removeEventListener("abort", alCortar);
      listo();
    }, ms);
    corte?.addEventListener("abort", alCortar, { once: true });
  });

/**
 * Milisegundos a segundos para una persona, hacia ARRIBA: redondeando al mas
 * cercano, 300,4 s salia "300 s" junto a "no se espera mas de 300 s".
 */
const segundos = (ms: number): number => Math.ceil(ms / 1000);

/**
 * Junta los trozos del streaming en una respuesta completa.
 *
 * Las llamadas a herramientas llegan partidas: el `name` en un trozo y el JSON
 * de los argumentos en varios. Hay que acumular por INDICE, no por orden de
 * llegada -- con dos herramientas a la vez, sus trozos vienen intercalados.
 *
 * Se exporta para poder probarlo: es la unica logica de este archivo que no
 * necesita red, y tambien la unica donde un fallo silencioso corrompe los
 * argumentos que recibe una herramienta.
 */
export class Ensamblador {
  texto = "";
  /**
   * Lo que el modelo razona antes de contestar. Va APARTE y no entra en
   * `respuesta`: la respuesta vuelve al historial y se reenvia en cada paso, y
   * reenviar el razonamiento pagaria sus tokens otra vez en cada vuelta.
   */
  pensado = "";
  /** El `finish_reason` del proveedor, si lo dijo. "length" es el tope de tokens. */
  fin: string | null = null;
  private readonly porIndice = new Map<number, LlamadaDeHerramienta>();
  /** De cada llamada ya dicha (`preparadas`), si ya se dijo su ruta. */
  private readonly dichas = new Map<number, boolean>();

  anadir(trozo: {
    choices?: Array<{
      finish_reason?: string | null;
      delta?: {
        content?: string | null;
        reasoning_content?: string | null;
        reasoning?: string | null;
        tool_calls?: Array<{
          index: number;
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
  }): string {
    // Antes de mirar el delta: [medido, 24-09-2026] NVIDIA manda el
    // `finish_reason` en un trozo propio, sin nada que anadir.
    const fin = trozo.choices?.[0]?.finish_reason;
    if (fin) this.fin = fin;
    const delta = trozo.choices?.[0]?.delta;
    if (!delta) return "";

    // DeepSeek lo manda en `reasoning_content`; [SUPUESTO] otros compatibles con
    // OpenAI, en `reasoning`. No se ha medido con ninguno de los dos todavia.
    const pensado = delta.reasoning_content ?? delta.reasoning;
    if (pensado) this.pensado += pensado;

    let nuevo = "";
    if (delta.content) {
      this.texto += delta.content;
      nuevo = delta.content;
    }
    for (const cruda of delta.tool_calls ?? []) {
      const actual = this.porIndice.get(cruda.index) ?? {
        id: "",
        type: "function" as const,
        function: { name: "", arguments: "" },
      };
      if (cruda.id) actual.id = cruda.id;
      if (cruda.function?.name) actual.function.name += cruda.function.name;
      if (cruda.function?.arguments) actual.function.arguments += cruda.function.arguments;
      this.porIndice.set(cruda.index, actual);
    }
    return nuevo;
  }

  /**
   * Lo nuevo de las llamadas desde la ultima vez: la que empezo a llegar y la ruta que
   * ya se lee entera en sus argumentos, cada cosa una vez (el evento `preparando`). El
   * nombre se da por entero cuando llegan sus argumentos: antes puede venir partido.
   */
  preparadas(): Array<{ nombre: string; ruta?: string }> {
    const nuevas: Array<{ nombre: string; ruta?: string }> = [];
    for (const [indice, llamada] of this.porIndice) {
      const { name: nombre, arguments: argumentos } = llamada.function;
      if (!nombre || !argumentos) continue;
      const conRuta = this.dichas.get(indice);
      if (conRuta) continue;
      const ruta = rutaYaEscrita(argumentos);
      if (conRuta === false && ruta === null) continue;
      this.dichas.set(indice, ruta !== null);
      nuevas.push(ruta === null ? { nombre } : { nombre, ruta });
    }
    return nuevas;
  }

  get respuesta(): Respuesta {
    const llamadas = [...this.porIndice.entries()]
      .sort(([a], [b]) => a - b)
      .map(([indice, llamada]) => ({
        ...llamada,
        // Un id vacio deja el historial invalido en el turno siguiente. Si el
        // proveedor no lo manda, se inventa uno estable en vez de fallar.
        id: llamada.id || `call_${indice}_${Date.now()}`,
      }));
    return { texto: this.texto, llamadas, ...(this.fin === "length" ? { cortada: true } : {}) };
  }
}

/** La `ruta` de unos argumentos a medio llegar, si ya esta entera (con su comilla de cierre). */
function rutaYaEscrita(argumentos: string): string | null {
  const encontrada = /"ruta"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(argumentos);
  if (!encontrada) return null;
  try {
    return JSON.parse(`"${encontrada[1]}"`) as string;
  } catch {
    return null;
  }
}

export function crearPedir(opciones: OpcionesDeModelo): Pedir {
  const reintentos = opciones.reintentos ?? REINTENTOS;
  const esperaBase = opciones.esperaBaseMs ?? ESPERA_BASE;
  const maxTokens = opciones.maxTokens ?? MAX_TOKENS;
  // Del tope, para que nadie pueda subir uno sin el otro (ver `SILENCIO_MAX`).
  const silencioMax = opciones.silencioMaxMs ?? silencioPara(maxTokens);
  // Cabeceras (TTFB) acotadas a CABECERA_MAX (300 s) aunque el cuerpo aguante mas.
  const cabeceraMax = opciones.cabeceraMaxMs ?? Math.min(silencioMax, CABECERA_MAX);
  const esperaMax = opciones.esperaMaxMs ?? ESPERA_MAX_POR_PASO;
  const latidoMin = opciones.latidoMinMs ?? LATIDO_MIN;
  // Por encima de lo que aguanta el `fetch` de Node, uno propio que aguante mas
  // que el vigilante: el que corta y lo dice tiene que ser el. Con margen, porque
  // los dos relojes no arrancan a la vez. Por debajo, el de siempre: sin un tope
  // mayor, nada cambia.
  const plazoDeFetch =
    silencioMax > PLAZO_DE_NODE || cabeceraMax > PLAZO_DE_NODE
      ? { headersMs: cabeceraMax + 30_000, bodyMs: silencioMax + 30_000 }
      : null;
  let despachador: Promise<object | null> | undefined;

  const cliente = new OpenAI({
    apiKey: opciones.apiKey,
    ...(opciones.baseURL ? { baseURL: opciones.baseURL } : {}),
    // Los reintentos viven en UN sitio, el de abajo, que avisa en pantalla.
    // [medido, node_modules/openai/client.js:240] el SDK trae 2 propios y
    // callados: debajo de los 6 nuestros eran hasta 21 intentos por paso sin un
    // solo aviso.
    maxRetries: 0,
    // Para ver los latidos, que el SDK se traga (ver `LATIDO_MIN`).
    fetch: fetchConLatidos,
    // [medido, client.js:230] por defecto son 10 minutos. Y solo cubre hasta las
    // cabeceras: `fetchWithTimeout` hace `clearTimeout` en el `finally` del
    // fetch, asi que el cuerpo del stream no lo vigila. Eso lo hace `vigilar`.
    timeout: cabeceraMax,
  });
  // Dos, porque `correr` no promete lo mismo si hay quien conteste (`herramientas.ts`).
  const herramientasConPermiso = esquemaParaElModelo(maxTokens, true);
  const herramientasSinNadie = esquemaParaElModelo(maxTokens, false);
  const subconjuntos = new Map<string, ReturnType<typeof esquemaParaElModelo>>();
  // Se apaga sola si el proveedor no acepta `stream_options`, y se queda
  // apagada para el resto del proceso: volver a pedirlo en cada paso seria un
  // 400 por paso.
  let pedirUso = true;
  // Se apaga sola si este modelo rechaza bloques `image_url`, degradando a solo texto.
  let soportaImagenes = true;

  return async (mensajes, { paso, alEvento, senal: corte, conPermiso, herramientas: soloEstas }) => {
    let herramientas: ReturnType<typeof esquemaParaElModelo> | null;
    if (opciones.sinHerramientas || (soloEstas !== undefined && soloEstas.length === 0)) {
      herramientas = null;
    } else if (soloEstas !== undefined) {
      const clave = `${conPermiso ? "1" : "0"}:${soloEstas.join(",")}`;
      let cached = subconjuntos.get(clave);
      if (!cached) {
        cached = esquemaParaElModelo(maxTokens, Boolean(conPermiso), soloEstas);
        subconjuntos.set(clave, cached);
      }
      herramientas = cached;
    } else {
      herramientas = conPermiso ? herramientasConPermiso : herramientasSinNadie;
    }
    // Uno por `pedir`, hecho la primera vez. Si no se puede, se dice una vez: un
    // silencio de mas de 300 s se cortaria, y quien suba el tope tiene que saberlo.
    if (plazoDeFetch !== null && !despachador) {
      despachador = despachadorConPlazo(plazoDeFetch.headersMs, plazoDeFetch.bodyMs);
      if (!(await despachador)) {
        alEvento({
          tipo: "aviso",
          texto:
            `no se pudo dar al fetch de Node un plazo de ${segundos(plazoDeFetch.bodyMs)} s: si el proveedor calla mas de ` +
            `${segundos(PLAZO_DE_NODE)} s, se cortara antes que los ${segundos(silencioMax)} s de este tope`,
        });
      }
    }
    const conPlazo = despachador ? await despachador : null;
    let mensajesEnvio: MensajeSaliente[] = soportaImagenes ? mensajes : quitarImagenesDeMensajes(mensajes).mensajes;
    let reintentoSinImagenes = false;
    let intentos = 0;
    /** Lo esperado entre reintentos en ESTE paso. Ver `ESPERA_MAX_POR_PASO`. */
    let esperado = 0;

    for (;;) {
      if (corte?.aborted) throw interrumpida();
      const ensamblador = new Ensamblador();
      let emitido = false;
      // El uso llega en el ULTIMO trozo, y ese viene SIN `choices` (por eso el
      // ensamblador tolera `choices: []`). `null` no es cero: es "el proveedor
      // no lo dijo", y se cuenta aparte. Ver `uso.ts`.
      let usoVisto: Uso | null = null;
      // El vigilante del silencio: arranca en `cabeceraMax` hasta recibir las
      // cabeceras HTTP y luego pasa a `silencioMax` para el cuerpo, rearmandose
      // con CADA trozo (tambien los de razonamiento que el ensamblador ignora).
      const control = new AbortController();
      let callado = false;
      let plazoVigilado = cabeceraMax;
      let reloj: NodeJS.Timeout | undefined;
      const vigilar = (ms = silencioMax): void => {
        clearTimeout(reloj);
        plazoVigilado = ms;
        reloj = setTimeout(() => {
          callado = true;
          control.abort();
        }, ms);
      };
      // El vigilante de los LATIDOS (ver `LATIDO_MIN`): mira BYTES, no trozos, y no
      // se arma hasta ver el primer latido; sin latidos, vale solo el del silencio.
      // `ultimoByte` se reinicia en `alAbrir` al llegar las cabeceras para que un
      // prefill lento nunca infle `mayorHueco` del cuerpo del stream.
      let caida = false;
      let armado = false;
      let esperandoCabeceras = true;
      let ultimoByte = Date.now();
      let mayorHueco = 0;
      let plazoDeLatido = latidoMin;
      let relojDeLatido: NodeJS.Timeout | undefined;
      const alAbrir = (): void => {
        if (!esperandoCabeceras) return;
        esperandoCabeceras = false;
        ultimoByte = Date.now();
        vigilar(silencioMax);
      };
      const alLlegar = (latido: boolean): void => {
        const ahora = Date.now();
        if (latido) armado = true;
        if (armado) mayorHueco = Math.max(mayorHueco, ahora - ultimoByte);
        ultimoByte = ahora;
        if (!armado) return;
        clearTimeout(relojDeLatido);
        plazoDeLatido = Math.max(latidoMin, LATIDOS_PERDIDOS * mayorHueco);
        relojDeLatido = setTimeout(() => {
          caida = true;
          control.abort();
        }, plazoDeLatido);
      };
      // El corte de la persona usa el mismo interruptor que el vigilante: es la
      // unica forma de soltar un stream a medias.
      const alCortar = (): void => control.abort();
      corte?.addEventListener("abort", alCortar, { once: true });

      try {
        vigilar(cabeceraMax);
        const flujo = await cliente.chat.completions.create(
          {
            model: opciones.modelo,
            messages: mensajesEnvio as never,
            ...(herramientas === null ? {} : { tools: herramientas as never, tool_choice: "auto" as const }),
            temperature: opciones.temperatura ?? 0.4,
            max_tokens: maxTokens,
            stream: true,
            // Sin esta linea un proveedor compatible con OpenAI NO manda
            // `usage` cuando se hace streaming, y entonces no hay forma de
            // saber lo que cuesta un turno. Es la diferencia entre medir el
            // gasto y adivinarlo. Se cae sola si el proveedor la rechaza.
            ...(pedirUso ? { stream_options: { include_usage: true } } : {}),
          },
          // `dispatcher` es de undici, no del `RequestInit` estandar que tipa el SDK, y
          // `alAbrir`/`alLlegar` son de `fetchConLatidos`: el SDK pasa `fetchOptions` tal cual.
          {
            signal: control.signal,
            fetchOptions: { ...(conPlazo ? { dispatcher: conPlazo } : {}), alAbrir, alLlegar } as never,
          },
        );
        alAbrir();

        for await (const trozo of flujo) {
          vigilar(silencioMax);
          const suyo = deLaRespuesta((trozo as { usage?: unknown }).usage);
          if (suyo) usoVisto = suyo;
          const antes = ensamblador.pensado.length;
          const nuevo = ensamblador.anadir(trozo as never);
          // El razonamiento se ensena pero NO marca `emitido`: si el proveedor se
          // cae mientras piensa, se reintenta aunque ese texto gris salga dos
          // veces. Perder el paso por no repetirlo seria peor.
          const pensadoNuevo = ensamblador.pensado.slice(antes);
          if (pensadoNuevo) alEvento({ tipo: "pensando", paso, texto: pensadoNuevo });
          if (nuevo) {
            emitido = true;
            alEvento({ tipo: "trozo", paso, texto: nuevo });
          }
          // Como el razonamiento, tampoco marca `emitido`: es un aviso, no lo escrito.
          for (const llamada of ensamblador.preparadas()) alEvento({ tipo: "preparando", paso, ...llamada });
        }
        // [medido, 12-09-2026] Abortado a mitad del stream, el iterador del SDK
        // NO lanza: termina como si el modelo hubiera acabado, y esto devolvia
        // `{ texto: "", llamadas: [] }`. Peor que colgarse: el bucle lo cobraria
        // como un paso sin nada y seguiria gastando presupuesto en silencio.
        if (corte?.aborted) throw interrumpida();
        if (callado) throw new Error("abortado por silencio");
        if (caida) throw new Error("abortado por falta de latidos");
        return { ...ensamblador.respuesta, uso: usoVisto };
      } catch (original) {
        // Antes que nada: un corte no es una caida. Reintentarlo seria volver a
        // llamar justo despues de que la persona pidiera parar.
        if (corte?.aborted) throw interrumpida();
        // Un aborto nuestro llega del SDK como "Request was aborted", que no
        // dice nada. Se cambia por lo que paso de verdad, y con "timeout"
        // dentro para que `esTransitorio` lo reintente.
        const error = callado
          ? new Error(`El proveedor lleva ${plazoVigilado / 1000} s sin mandar nada (timeout).`)
          : caida
            ? new Error(
                // Al segundo mas cercano: con NVIDIA, «60 s» y «15 s», no «61» y «16».
                `La conexion se da por caida: ${Math.round(plazoDeLatido / 1000)} s sin un byte, cuando el ` +
                  `proveedor mandaba un latido cada ${Math.round(mayorHueco / 1000)} s o menos (timeout).`,
              )
            : original;
        // Si lo que le ha molestado es NUESTRA peticion del gasto, se deja de
        // pedir y se repite el paso. No gasta reintento a proposito: no es una
        // caida del proveedor, es un campo nuestro que el no conoce.
        if (pedirUso && !emitido && rechazaElUso(error)) {
          pedirUso = false;
          alEvento({
            tipo: "aviso",
            texto: "este proveedor no acepta `stream_options`: se sigue, pero sin contar tokens",
          });
          continue;
        }
        // Si el modelo no acepta entradas visuales, degradar limpiamente a solo texto
        // una unica vez (sin apagar la vision ante un 400 de contexto lleno).
        if (!emitido && !reintentoSinImagenes && tieneImagenes(mensajesEnvio) && rechazaImagenes(error)) {
          soportaImagenes = false;
          reintentoSinImagenes = true;
          mensajesEnvio = quitarImagenesDeMensajes(mensajesEnvio).mensajes;
          alEvento({
            tipo: "aviso",
            texto:
              `el modelo \`${opciones.modelo}\` no acepta imagenes: se reintenta este paso solo con el informe textual`,
          });
          continue;
        }
        // Un tope que el proveedor no acepta: ni se reintenta ni se prueba otro
        // valor a escondidas (el archivo diria uno y se usaria otro). Se dice que
        // paso, con sus palabras, y donde se baja.
        if (rechazaElTope(error)) {
          const explicado = new Error(
            `El proveedor no acepta el tope de salida de ${opciones.modelo} (max_tokens = ` +
              `${maxTokens.toLocaleString("es")}). Dijo: «${(error as Error).message}». ` +
              (opciones.comoBajarElTope ?? "Baja el tope de ese modelo."),
          );
          explicado.name = (error as Error).name;
          throw explicado;
        }
        // Si ya salio texto en pantalla no se reintenta: volver a empezar lo
        // escribiria dos veces, y eso confunde mas que el propio fallo.
        if (emitido || !esTransitorio(error)) throw error;
        const pedida = esperaPedida(error);
        if (intentos >= reintentos) {
          // Un error es un paso perdido: si el proveedor dijo cuando volver, ese
          // es justo el dato que necesita quien lo vuelva a lanzar.
          // Lo que fallo y cuantas veces: «Connection error.» a secas no decia ni el
          // por que ni que ya se habia insistido.
          if (pedida === null) throw new Error(`${describirFallo(error)}; se agotaron los ${reintentos} reintentos.`);
          throw new Error(
            `${describirFallo(error)}; se agotaron los ${reintentos} reintentos, y el proveedor pide esperar ` +
            `${segundos(pedida)} s antes de volver a intentarlo.`,
          );
        }
        // Lo que pida el proveedor si lo dice, pero nunca menos que el primer
        // escalon del retroceso: uno que conteste "0" no se martillea.
        const espera = pedida !== null ? Math.max(pedida, esperaBase) : esperaBase * 2 ** intentos;
        if (esperado + espera > esperaMax) {
          throw new Error(
            `${describirFallo(error)}; ${pedida !== null ? "el proveedor pide esperar" : "tocaria esperar"} ` +
            `${segundos(pedida ?? espera)} s antes de volver a intentarlo` +
            (esperado ? `, y ya se llevan ${segundos(esperado)} s esperando en este paso` : "") +
            `. Aqui no se esperan mas de ${segundos(esperaMax)} s por paso: tanto no es un atasco, ` +
            `suele ser una cuota. Vuelve a lanzar el encargo pasado ese tiempo.`,
          );
        }
        intentos++;
        esperado += espera;
        alEvento({
          tipo: "aviso",
          texto:
            `${describirFallo(error)}; reintento ${intentos}/${reintentos} en ${espera / 1000}s` +
            (pedida !== null ? " (lo pide el proveedor)" : ""),
        });
        await esperar(espera, corte);
      } finally {
        clearTimeout(reloj);
        clearTimeout(relojDeLatido);
        corte?.removeEventListener("abort", alCortar);
      }
    }
  };
}
