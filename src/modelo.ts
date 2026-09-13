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
 *    suyos, callados: se apagan (ver `crearPedir`).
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

import OpenAI, { APIError } from "openai";

import type { Pedir, Respuesta } from "./bucle.js";
import type { LlamadaDeHerramienta } from "./historial.js";
import { esquemaParaElModelo } from "./herramientas.js";
import { deLaRespuesta } from "./uso.js";
import type { Uso } from "./uso.js";

export const REINTENTOS = 6;
export const ESPERA_BASE = 2_000; // ms

/**
 * Cuanto puede estar el proveedor sin mandar NADA --ni cabeceras, ni un trozo
 * de texto, ni uno de razonamiento-- antes de darlo por colgado.
 *
 * Tres minutos y no menos: [medido, v1] un modelo grande en nivel gratuito
 * tardaba de 1,5 a 3 minutos por paso, y el primer trozo puede llegar tarde si
 * el proveedor encola. Como el reloj se reinicia con CADA trozo, un modelo que
 * razona en voz alta no lo dispara aunque tarde diez minutos.
 */
export const SILENCIO_MAX = 180_000; // ms

export interface OpcionesDeModelo {
  apiKey: string;
  modelo: string;
  baseURL?: string;
  maxTokens?: number;
  temperatura?: number;
  /** Existen para poder probar reintentos y cortes sin esperar minutos. */
  reintentos?: number;
  esperaBaseMs?: number;
  silencioMaxMs?: number;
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

/** Un fallo del proveedor del que tiene sentido reintentar. */
export function esTransitorio(error: unknown): boolean {
  if (error instanceof APIError) {
    const estado = error.status ?? 0;
    if (estado === 408 || estado === 409 || estado === 429 || estado >= 500) return true;
    // Un 400 o un 401 son fallos NUESTROS: reintentarlos es perder dos minutos
    // para recibir exactamente el mismo error.
    if (estado >= 400) return false;
  }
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

function motivo(error: unknown): string {
  if (error instanceof APIError) return `${error.status ?? "?"} ${error.name}`;
  return (error as Error).name;
}

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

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
  private readonly porIndice = new Map<number, LlamadaDeHerramienta>();

  anadir(trozo: {
    choices?: Array<{
      delta?: {
        content?: string | null;
        tool_calls?: Array<{
          index: number;
          id?: string;
          function?: { name?: string; arguments?: string };
        }>;
      };
    }>;
  }): string {
    const delta = trozo.choices?.[0]?.delta;
    if (!delta) return "";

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

  get respuesta(): Respuesta {
    const llamadas = [...this.porIndice.entries()]
      .sort(([a], [b]) => a - b)
      .map(([indice, llamada]) => ({
        ...llamada,
        // Un id vacio deja el historial invalido en el turno siguiente. Si el
        // proveedor no lo manda, se inventa uno estable en vez de fallar.
        id: llamada.id || `call_${indice}_${Date.now()}`,
      }));
    return { texto: this.texto, llamadas };
  }
}

export function crearPedir(opciones: OpcionesDeModelo): Pedir {
  const reintentos = opciones.reintentos ?? REINTENTOS;
  const esperaBase = opciones.esperaBaseMs ?? ESPERA_BASE;
  const silencioMax = opciones.silencioMaxMs ?? SILENCIO_MAX;

  const cliente = new OpenAI({
    apiKey: opciones.apiKey,
    ...(opciones.baseURL ? { baseURL: opciones.baseURL } : {}),
    // Los reintentos viven en UN sitio, el de abajo, que avisa en pantalla.
    // [medido, node_modules/openai/client.js:240] el SDK trae 2 propios y
    // callados: debajo de los 6 nuestros eran hasta 21 intentos por paso sin un
    // solo aviso.
    maxRetries: 0,
    // [medido, client.js:230] por defecto son 10 minutos. Y solo cubre hasta las
    // cabeceras: `fetchWithTimeout` hace `clearTimeout` en el `finally` del
    // fetch, asi que el cuerpo del stream no lo vigila. Eso lo hace `vigilar`.
    timeout: silencioMax,
  });
  const herramientas = esquemaParaElModelo();
  // Se apaga sola si el proveedor no acepta `stream_options`, y se queda
  // apagada para el resto del proceso: volver a pedirlo en cada paso seria un
  // 400 por paso.
  let pedirUso = true;

  return async (mensajes, { paso, alEvento }) => {
    let intentos = 0;

    for (;;) {
      const ensamblador = new Ensamblador();
      let emitido = false;
      // El uso llega en el ULTIMO trozo, y ese viene SIN `choices` (por eso el
      // ensamblador tolera `choices: []`). `null` no es cero: es "el proveedor
      // no lo dijo", y se cuenta aparte. Ver `uso.ts`.
      let usoVisto: Uso | null = null;
      // El vigilante del silencio: se rearma con CADA trozo, tambien los de
      // razonamiento que el ensamblador ignora, y si salta corta la peticion.
      const control = new AbortController();
      let callado = false;
      let reloj: NodeJS.Timeout | undefined;
      const vigilar = (): void => {
        clearTimeout(reloj);
        reloj = setTimeout(() => {
          callado = true;
          control.abort();
        }, silencioMax);
      };

      try {
        vigilar();
        const flujo = await cliente.chat.completions.create(
          {
            model: opciones.modelo,
            messages: mensajes as never,
            tools: herramientas as never,
            tool_choice: "auto",
            temperature: opciones.temperatura ?? 0.4,
            max_tokens: opciones.maxTokens ?? 8_192,
            stream: true,
            // Sin esta linea un proveedor compatible con OpenAI NO manda
            // `usage` cuando se hace streaming, y entonces no hay forma de
            // saber lo que cuesta un turno. Es la diferencia entre medir el
            // gasto y adivinarlo. Se cae sola si el proveedor la rechaza.
            ...(pedirUso ? { stream_options: { include_usage: true } } : {}),
          },
          { signal: control.signal },
        );

        for await (const trozo of flujo) {
          vigilar();
          const suyo = deLaRespuesta((trozo as { usage?: unknown }).usage);
          if (suyo) usoVisto = suyo;
          const nuevo = ensamblador.anadir(trozo as never);
          if (nuevo) {
            emitido = true;
            alEvento({ tipo: "trozo", paso, texto: nuevo });
          }
        }
        // [medido, 12-09-2026] Abortado a mitad del stream, el iterador del SDK
        // NO lanza: termina como si el modelo hubiera acabado, y esto devolvia
        // `{ texto: "", llamadas: [] }`. Peor que colgarse: el bucle lo cobraria
        // como un paso sin nada y seguiria gastando presupuesto en silencio.
        if (callado) throw new Error("abortado por silencio");
        return { ...ensamblador.respuesta, uso: usoVisto };
      } catch (original) {
        // Un aborto nuestro llega del SDK como "Request was aborted", que no
        // dice nada. Se cambia por lo que paso de verdad, y con "timeout"
        // dentro para que `esTransitorio` lo reintente.
        const error = callado
          ? new Error(`El proveedor lleva ${silencioMax / 1000} s sin mandar nada (timeout).`)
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
        // Si ya salio texto en pantalla no se reintenta: volver a empezar lo
        // escribiria dos veces, y eso confunde mas que el propio fallo.
        if (emitido || !esTransitorio(error) || intentos >= reintentos) throw error;
        intentos++;
        const espera = esperaBase * 2 ** (intentos - 1);
        alEvento({
          tipo: "aviso",
          texto: `${motivo(error)}; reintento ${intentos}/${reintentos} en ${espera / 1000}s`,
        });
        await esperar(espera);
      } finally {
        clearTimeout(reloj);
      }
    }
  };
}
