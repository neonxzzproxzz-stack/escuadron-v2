/**
 * La unica pieza que habla con el API. Todo lo demas se prueba sin ella.
 *
 * Dos cosas que no son obvias y que costaron caro en el v1:
 *
 * 1. **Los reintentos viven AQUI, por debajo del bucle.** Antes hacian
 *    `continue` sobre el bucle de pasos: cada saturacion del proveedor se
 *    comia un paso del presupuesto y reintentaba al instante, que es justo lo
 *    que no hay que hacer con un servidor saturado. [medido] 3 reintentos son
 *    14 segundos, y una caida de red dura mas que eso; por eso son 6, con
 *    retroceso: 2+4+8+16+32+64, poco mas de dos minutos.
 *
 * 2. **En streaming, y no por lucirse.** Un modelo grande tarda de 1,5 a 3
 *    minutos por paso: sin esto son tres minutos de pantalla quieta, y una app
 *    quieta parece rota.
 */

import OpenAI, { APIError } from "openai";

import type { Pedir, Respuesta } from "./bucle.js";
import type { LlamadaDeHerramienta } from "./historial.js";
import { esquemaParaElModelo } from "./herramientas.js";

export const REINTENTOS = 6;
export const ESPERA_BASE = 2_000; // ms

export interface OpcionesDeModelo {
  apiKey: string;
  modelo: string;
  baseURL?: string;
  maxTokens?: number;
  temperatura?: number;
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
  const cliente = new OpenAI({
    apiKey: opciones.apiKey,
    ...(opciones.baseURL ? { baseURL: opciones.baseURL } : {}),
  });
  const herramientas = esquemaParaElModelo();

  return async (mensajes, { paso, alEvento }) => {
    let intentos = 0;

    for (;;) {
      const ensamblador = new Ensamblador();
      let emitido = false;

      try {
        const flujo = await cliente.chat.completions.create({
          model: opciones.modelo,
          messages: mensajes as never,
          tools: herramientas as never,
          tool_choice: "auto",
          temperature: opciones.temperatura ?? 0.4,
          max_tokens: opciones.maxTokens ?? 8_192,
          stream: true,
        });

        for await (const trozo of flujo) {
          const nuevo = ensamblador.anadir(trozo as never);
          if (nuevo) {
            emitido = true;
            alEvento({ tipo: "trozo", paso, texto: nuevo });
          }
        }
        return ensamblador.respuesta;
      } catch (error) {
        // Si ya salio texto en pantalla no se reintenta: volver a empezar lo
        // escribiria dos veces, y eso confunde mas que el propio fallo.
        if (emitido || !esTransitorio(error) || intentos >= REINTENTOS) throw error;
        intentos++;
        const espera = ESPERA_BASE * 2 ** (intentos - 1);
        alEvento({
          tipo: "aviso",
          texto: `${motivo(error)}; reintento ${intentos}/${REINTENTOS} en ${espera / 1000}s`,
        });
        await esperar(espera);
      }
    }
  };
}
