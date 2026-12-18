/**
 * El ensamblador del streaming.
 *
 * Es la unica logica de `modelo.ts` que no necesita red, y tambien la unica
 * donde un fallo silencioso corrompe los argumentos que le llegan a una
 * herramienta: si dos llamadas se mezclan, el agente borra el archivo
 * equivocado y nadie sabe por que.
 */

import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { APIError } from "openai";

import {
  Ensamblador,
  MAX_TOKENS,
  SILENCIO_MAX,
  crearPedir,
  esContextoLleno,
  esTransitorio,
  esperaPedida,
  rechazaElUso,
  techoDeContextoEnError,
} from "../src/modelo.js";
import { esquemaParaElModelo, NOMBRES } from "../src/herramientas.js";
import type { Evento } from "../src/eventos.js";

/** Un trozo del stream, con la forma que manda la API. */
const trozo = (delta: unknown) => ({ choices: [{ delta: delta as never }] });

describe("Ensamblador", () => {
  it("junta el texto y lo devuelve trozo a trozo para pintarlo en vivo", () => {
    const e = new Ensamblador();
    expect(e.anadir(trozo({ content: "Hola " }))).toBe("Hola ");
    expect(e.anadir(trozo({ content: "mundo" }))).toBe("mundo");
    expect(e.respuesta.texto).toBe("Hola mundo");
    expect(e.respuesta.llamadas).toEqual([]);
  });

  it("junta una llamada que llega partida en varios trozos", () => {
    // Asi llega de verdad: el nombre en un trozo y el JSON en pedazos.
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 0, id: "call_1", function: { name: "leer_" } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { name: "archivo" } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: '{"ruta"' } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: ': "a.ts"}' } }] }));

    const [llamada] = e.respuesta.llamadas;
    expect(llamada).toMatchObject({ id: "call_1", function: { name: "leer_archivo" } });
    expect(JSON.parse(llamada!.function.arguments)).toEqual({ ruta: "a.ts" });
  });

  it("dice la llamada que empieza a llegar y, en cuanto se lee entera, su ruta; cada cosa una vez", () => {
    // [usuario, 18-11: «Creando» como en Claude Code] Mientras el modelo escribe un
    // archivo grande, la ventana dice cual: el nombre llega antes que los argumentos.
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 0, id: "c", function: { name: "escribir_" } }] }));
    // El nombre puede llegar partido: hasta que llegan sus argumentos no se da por entero.
    expect(e.preparadas()).toEqual([]);
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { name: "archivo", arguments: '{"ru' } }] }));
    expect(e.preparadas()).toEqual([{ nombre: "escribir_archivo" }]);
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: 'ta": "web/in' } }] }));
    expect(e.preparadas()).toEqual([]);
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: 'dex.html", "contenido": "<h1>' } }] }));
    expect(e.preparadas()).toEqual([{ nombre: "escribir_archivo", ruta: "web/index.html" }]);
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: 'Hola</h1>"}' } }] }));
    expect(e.preparadas()).toEqual([]);
  });

  it("con todo de una vez (asi lo manda NVIDIA), nombre y ruta en un solo aviso", () => {
    // [medido, 18-11, Nemotron 3 Ultra] nombre y 1.072 caracteres en un trozo, tras 5,1 s callado.
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 0, id: "c", function: { name: "editar_archivo", arguments: '{"ruta":"src\\\\a.ts","viejo":"x","nuevo":"y"}' } }] }));
    expect(e.preparadas()).toEqual([{ nombre: "editar_archivo", ruta: "src\\a.ts" }]);
    expect(e.preparadas()).toEqual([]);
  });

  it("no mezcla dos llamadas cuyos trozos vienen intercalados", () => {
    // El caso que hace que agrupar por orden de llegada no valga: se agrupa
    // por INDICE. Y es justo el caso del batching, que es lo que queremos que
    // el modelo haga.
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 0, id: "a", function: { name: "leer_archivo" } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 1, id: "b", function: { name: "buscar" } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { arguments: '{"ruta":"uno.ts"}' } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 1, function: { arguments: '{"patron":"dos"}' } }] }));

    const llamadas = e.respuesta.llamadas;
    expect(llamadas).toHaveLength(2);
    expect(llamadas[0]).toMatchObject({ id: "a", function: { name: "leer_archivo" } });
    expect(JSON.parse(llamadas[0]!.function.arguments)).toEqual({ ruta: "uno.ts" });
    expect(llamadas[1]).toMatchObject({ id: "b", function: { name: "buscar" } });
    expect(JSON.parse(llamadas[1]!.function.arguments)).toEqual({ patron: "dos" });
  });

  it("las devuelve en orden de indice aunque lleguen al reves", () => {
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 1, id: "b", function: { name: "listar" } }] }));
    e.anadir(trozo({ tool_calls: [{ index: 0, id: "a", function: { name: "buscar" } }] }));
    expect(e.respuesta.llamadas.map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("un id que no llega se inventa: sin el, el turno siguiente da 400", () => {
    const e = new Ensamblador();
    e.anadir(trozo({ tool_calls: [{ index: 0, function: { name: "listar", arguments: "{}" } }] }));
    expect(e.respuesta.llamadas[0]!.id).not.toBe("");
  });

  it("un trozo vacio o sin delta no rompe nada", () => {
    const e = new Ensamblador();
    expect(e.anadir({ choices: [] })).toBe("");
    expect(e.anadir(trozo(undefined))).toBe("");
    expect(e.respuesta).toEqual({ texto: "", llamadas: [] });
  });

  it("el razonamiento se junta APARTE: ni en el texto ni en la respuesta", () => {
    // La respuesta es lo que se guarda en el historial y se reenvia en cada
    // paso. Si el razonamiento entrara ahi, se pagarian sus tokens otra vez en
    // cada vuelta.
    const e = new Ensamblador();
    expect(e.anadir(trozo({ reasoning_content: "Primero miro " }))).toBe("");
    e.anadir(trozo({ reasoning_content: "el archivo." }));
    expect(e.anadir(trozo({ content: "Hecho." }))).toBe("Hecho.");

    expect(e.pensado).toBe("Primero miro el archivo.");
    expect(e.respuesta).toEqual({ texto: "Hecho.", llamadas: [] });
  });

  it("tambien si el proveedor lo llama `reasoning`", () => {
    // [SUPUESTO] Hay compatibles con OpenAI que usan ese nombre. Ninguno de los
    // proveedores medidos en este proyecto lo ha mandado.
    const e = new Ensamblador();
    e.anadir(trozo({ reasoning: "pienso" }));
    expect(e.pensado).toBe("pienso");
    expect(e.respuesta.texto).toBe("");
  });
});

describe("esTransitorio: de que tiene sentido reintentar", () => {
  /**
   * [medido, corriendo de verdad contra NVIDIA] El proveedor devolvio
   * "Service temporarily overloaded" DENTRO del stream, asi que el SDK la
   * levanto como un `Error` normal --`name` era "Error", no "APIError"-- y
   * `instanceof APIError` no la veia. El turno murio en el paso 4 sin
   * reintentar ni una vez, que es justo el caso para el que existen los
   * reintentos. Mirar solo el tipo no basta.
   */
  it("la saturacion que llega como Error pelado tambien se reintenta", () => {
    expect(esTransitorio(new Error("Service temporarily overloaded"))).toBe(true);
  });

  it("y sus hermanas", () => {
    for (const mensaje of [
      "Rate limit exceeded",
      "Too Many Requests",
      "upstream connect error, service unavailable",
      "socket hang up, please try again later",
      "Request timeout",
    ]) {
      expect(esTransitorio(new Error(mensaje)), mensaje).toBe(true);
    }
  });

  it("un APIError con estado de servidor tambien", () => {
    expect(esTransitorio(new APIError(503, undefined, "boom", undefined))).toBe(true);
    expect(esTransitorio(new APIError(429, undefined, "boom", undefined))).toBe(true);
  });

  it("pero un fallo NUESTRO no se reintenta: reintentarlo es perder dos minutos", () => {
    expect(esTransitorio(new APIError(400, undefined, "bad request", undefined))).toBe(false);
    expect(esTransitorio(new APIError(401, undefined, "no key", undefined))).toBe(false);
    expect(esTransitorio(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(esTransitorio(new TypeError("x is not a function"))).toBe(false);
  });
});

describe("esperaPedida: cuanto pide esperar el proveedor", () => {
  /**
   * `Retry-After` es el proveedor diciendo cuando volver. Sin leerlo, el
   * retroceso reintenta a ciegas: a los 2 s contra un limite por minuto (el plan
   * gratis de UnoRouter daba 1 peticion por minuto, 12-09) gasta los reintentos
   * chocando, o espera 64 s cuando le pedian 5.
   */
  const conCabeceras = (cabeceras: Record<string, string>) =>
    new APIError(429, undefined, "too many requests", new Headers(cabeceras));

  it("en segundos", () => {
    expect(esperaPedida(conCabeceras({ "retry-after": "7" }))).toBe(7_000);
  });

  it("la de milisegundos manda sobre la de segundos: es la mas precisa", () => {
    expect(esperaPedida(conCabeceras({ "retry-after-ms": "1500", "retry-after": "7" }))).toBe(1_500);
  });

  it("como fecha HTTP, contada desde ahora", () => {
    const ahora = Date.parse("2026-09-14T10:00:00Z");
    expect(esperaPedida(conCabeceras({ "retry-after": "Mon, 14 Sep 2026 10:00:30 GMT" }), ahora)).toBe(30_000);
  });

  it("una fecha ya pasada es cero, no una espera negativa", () => {
    const ahora = Date.parse("2026-09-14T10:00:00Z");
    expect(esperaPedida(conCabeceras({ "retry-after": "Mon, 14 Sep 2026 09:59:00 GMT" }), ahora)).toBe(0);
  });

  it("lo que no se entiende, o no esta, es null: entonces vale el retroceso de siempre", () => {
    expect(esperaPedida(conCabeceras({ "retry-after": "pronto" }))).toBe(null);
    expect(esperaPedida(conCabeceras({}))).toBe(null);
    // La saturacion que llega dentro del stream no trae cabeceras.
    expect(esperaPedida(new Error("Service temporarily overloaded"))).toBe(null);
  });
});

describe("rechazaElUso: solo cuando el 400 es por NUESTRO campo", () => {
  /**
   * Estrecho a proposito. Si esto se ensanchara a "cualquier 400", el contador
   * de tokens se apagaria ante un error nuestro cualquiera y nadie sabria por
   * que dejo de haber numeros.
   */
  it("lo pilla cuando el mensaje nombra el campo", () => {
    expect(rechazaElUso(new APIError(400, undefined, "Unrecognized request argument: stream_options", undefined))).toBe(true);
    expect(rechazaElUso(new Error("unknown field include_usage"))).toBe(true);
  });

  it("pero NO con un 400 cualquiera", () => {
    expect(rechazaElUso(new APIError(400, undefined, "messages: too long", undefined))).toBe(false);
    expect(rechazaElUso(new Error("Service temporarily overloaded"))).toBe(false);
    expect(rechazaElUso(undefined)).toBe(false);
  });

  it("ni con un 500 que lo nombre: eso es una caida, no un rechazo", () => {
    // Un 5xx se reintenta tal cual; apagar el contador ahi seria perder los
    // tokens del resto de la sesion por una caida pasajera.
    expect(rechazaElUso(new APIError(503, undefined, "stream_options upstream error", undefined))).toBe(false);
  });
});

describe("esContextoLleno y techoDeContextoEnError", () => {
  const de = (estado: number, mensaje: string, codigo?: string) =>
    APIError.generate(
      estado,
      { error: { message: mensaje, ...(codigo ? { code: codigo } : {}) } },
      mensaje,
      new Headers(),
    );

  it("detecta 400, 413, 422 y errores mid-stream de OpenAI, vLLM/NVIDIA, DeepSeek, OpenRouter y LiteLLM", () => {
    const positivos: Array<[string, unknown]> = [
      [
        "OpenAI code",
        de(
          400,
          "This model's maximum context length is 128000 tokens. However, your messages resulted in 135000 tokens. Please reduce the length of the messages.",
          "context_length_exceeded",
        ),
      ],
      ["OpenAI code sin frase", de(400, "invalid request", "context_length_exceeded")],
      ["context_window_exceeded code", de(400, "bad input", "context_window_exceeded")],
      [
        "vLLM / NVIDIA max_tokens + context",
        de(
          400,
          "'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens (8192 > 32768 - 28000).",
        ),
      ],
      [
        "DeepSeek",
        de(400, "This model's maximum context length is 65536 tokens. However, you requested 70000 tokens."),
      ],
      [
        "OpenRouter / Anthropic",
        de(400, "Provider returned error: prompt is too long: 210000 tokens > 200000 maximum"),
      ],
      ["LiteLLM", de(400, "litellm.ContextWindowExceededError: context window limit exceeded")],
      ["HTTP 413", de(413, "Payload Too Large")],
      ["HTTP 422", de(422, "Input token count exceeds the maximum number of tokens allowed (1048576).")],
      ["NVIDIA Max Input Tokens", de(400, "Request exceeds the model's maximum input length (Max Input Tokens=32768)")],
      ["Mid-stream SSE OpenRouter", new Error("prompt is too long: 205000 tokens > 200000 maximum")],
      ["Mid-stream SSE vLLM", new Error("maximum context length is 65536 tokens")],
    ];
    for (const [etiqueta, error] of positivos) {
      expect(esContextoLleno(error), etiqueta).toBe(true);
    }
  });

  it("rechaza 429/TPM, cuotas, max_tokens puro y errores de red o permisos", () => {
    const negativos: Array<[string, unknown]> = [
      ["429 TPM", de(429, "Rate limit reached: Request too large for model (TPM limit exceeded, context window)")],
      ["400 TPM", de(400, "Tokens per min (TPM): Limit 30000, Requested 45000. Exceeds maximum input tokens.")],
      ["Mid-stream rate limit", new Error("Rate limit exceeded: too many tokens per minute")],
      ["Mid-stream quota", new Error("Quota exceeded for maximum context requests")],
      [
        "max_tokens puro",
        de(400, "max_tokens is too large: 16384. This model supports at most 4096 completion tokens, whereas you provided 16384."),
      ],
      ["401", de(401, "Invalid API key (maximum context length)")],
      ["402", de(402, "Insufficient credits (prompt is too long)")],
      ["403", de(403, "Forbidden (context_length_exceeded)", "context_length_exceeded")],
      ["404", de(404, "Not found (prompt is too long)")],
      ["500", de(500, "Internal error: maximum context length")],
      ["503", de(503, "Service unavailable: prompt is too long")],
      ["Error cualquiera", new Error("Connection error.")],
      ["undefined", undefined],
      ["null", null],
    ];
    for (const [etiqueta, error] of negativos) {
      expect(esContextoLleno(error), etiqueta).toBe(false);
    }
  });

  it("extrae la ventana real cuando el error la declara y descarta valores absurdos", () => {
    expect(
      techoDeContextoEnError(
        de(
          400,
          "'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens.",
        ),
      ),
    ).toBe(32_768);
    expect(techoDeContextoEnError(de(400, "Input too big: Max Input Tokens=65536"))).toBe(65_536);
    expect(techoDeContextoEnError(new Error("prompt is too long: 210000 tokens > 200000 maximum"))).toBe(200_000);
    expect(
      techoDeContextoEnError(de(422, "Input token count exceeds the maximum number of tokens allowed (1048576).")),
    ).toBe(1_048_576);
    // Fuera del rango [4_096, 10_000_000] se descarta.
    expect(techoDeContextoEnError(de(400, "maximum context length is 512 tokens"))).toBeNull();
    expect(techoDeContextoEnError(de(400, "maximum context length is 99999999 tokens"))).toBeNull();
    expect(techoDeContextoEnError(new Error("sin numero"))).toBeNull();
    expect(techoDeContextoEnError(null)).toBeNull();
  });
});

describe("crearPedir no se cuelga ni reintenta a escondidas", () => {
  /**
   * Un proveedor de mentira en 127.0.0.1: nada de esto sale de la maquina ni
   * gasta una llamada de verdad.
   */
  let servidor: Server | undefined;
  let url = "";
  let peticiones = 0;
  /**
   * El cuerpo de la ultima peticion. Existe para poder comprobar QUE se pidio y
   * no solo que se contesto: un servidor de mentira contesta lo que le mandes,
   * asi que una prueba que solo mira la respuesta pasaria igual sin el arreglo.
   */
  let ultimoCuerpo: Record<string, unknown> | null = null;

  async function levantar(atender: (res: ServerResponse) => void): Promise<void> {
    peticiones = 0;
    ultimoCuerpo = null;
    const nuevo = createServer((req, res) => {
      peticiones++;
      let crudo = "";
      req.on("data", (trozo) => (crudo += trozo));
      req.on("end", () => {
        try {
          ultimoCuerpo = JSON.parse(crudo) as Record<string, unknown>;
        } catch {
          ultimoCuerpo = null;
        }
        atender(res);
      });
    });
    servidor = nuevo;
    await new Promise<void>((listo) => nuevo.listen(0, "127.0.0.1", () => listo()));
    url = `http://127.0.0.1:${(nuevo.address() as AddressInfo).port}/v1`;
  }

  afterEach(async () => {
    const viejo = servidor;
    servidor = undefined;
    if (!viejo) return;
    viejo.closeAllConnections();
    await new Promise<void>((listo) => viejo.close(() => listo()));
  });

  it("los reintentos son SOLO los nuestros, y cada uno se avisa", async () => {
    // [medido, 12-09-2026, node_modules/openai/client.js:240] El SDK trae
    // `maxRetries` 2 por defecto, y callados. Debajo de los 6 nuestros eran
    // hasta 21 intentos por paso sin un solo aviso en pantalla.
    await levantar((res) => {
      res.writeHead(500, { "content-type": "application/json" });
      res.end('{"error":{"message":"boom"}}');
    });
    const avisos: string[] = [];
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    await expect(
      pedir([{ role: "user", content: "hola" }], {
        paso: 1,
        alEvento: (e) => {
          if (e.tipo === "aviso") avisos.push(e.texto);
        },
      }),
    ).rejects.toThrow();
    expect(peticiones).toBe(3); // el primero y dos reintentos, ni uno mas
    expect(avisos).toHaveLength(2);
  }, 20_000);

  it("si el proveedor dice cuanto esperar, se espera eso y no el retroceso", async () => {
    const llegadas: number[] = [];
    await levantar((res) => {
      llegadas.push(Date.now());
      if (llegadas.length === 1) {
        res.writeHead(429, { "content-type": "application/json", "retry-after": "1" });
        res.end('{"error":{"message":"despacio"}}');
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const avisos: string[] = [];
    // Retroceso de 1 ms a proposito: si la cabecera se ignora, el reintento sale
    // al instante y la diferencia entre llegadas lo delata.
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });

    expect(respuesta.texto).toBe("hola");
    expect(llegadas).toHaveLength(2);
    expect(llegadas[1]! - llegadas[0]!).toBeGreaterThanOrEqual(900);
    // Se dice de donde sale la espera: un "reintento en 1s" suelto parece el retroceso.
    expect(avisos[0]).toContain("lo pide el proveedor");
  }, 20_000);

  it("si pide esperar mas de lo razonable, no se queda mudo esperando: lo dice y para", async () => {
    // Una hora no es un atasco, es una cuota. Esperarla con la pantalla quieta
    // parece un agente colgado, y reintentar antes es gastar para oir lo mismo.
    await levantar((res) => {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "3600" });
      res.end('{"error":{"message":"cuota agotada"}}');
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    const arranque = Date.now();
    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/3600 s/);
    expect(peticiones).toBe(1);
    expect(Date.now() - arranque).toBeLessThan(5_000);
  }, 20_000);

  it("la espera se suma por paso: muchas cortas tampoco pasan del tope", async () => {
    // [auditoria, 14-09-2026] Con el tope solo por reintento, un proveedor que
    // contestara siempre `Retry-After: 299` tenia el agente parado 6 x 299 s:
    // media hora. El tope se baja aqui a 1,5 s para no esperar cinco minutos.
    await levantar((res) => {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "1" });
      res.end('{"error":{"message":"despacio"}}');
    });
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 5,
      esperaBaseMs: 1,
      esperaMaxMs: 1_500,
    });

    const arranque = Date.now();
    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/ya se llevan 1 s esperando/);
    expect(peticiones).toBe(2); // la primera, y un reintento tras 1 s; el segundo ya no cabe
    expect(Date.now() - arranque).toBeLessThan(5_000);
  }, 20_000);

  it("si se acaban los reintentos y el proveedor dijo cuanto esperar, el error lo dice", async () => {
    // Un error es un paso perdido: si se sabe cuando volver, se da ese dato.
    await levantar((res) => {
      res.writeHead(429, { "content-type": "application/json", "retry-after": "42" });
      res.end('{"error":{"message":"despacio"}}');
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/esperar 42 s/);
    expect(peticiones).toBe(1);
  }, 20_000);

  it("los segundos del mensaje se redondean hacia arriba: 300,4 no se presenta como 300", async () => {
    // Redondeando al mas cercano salia "pide esperar 300 s ... no se espera mas
    // de 300 s", que parece contradecirse.
    await levantar((res) => {
      res.writeHead(429, { "content-type": "application/json", "retry-after-ms": "300400" });
      res.end('{"error":{"message":"despacio"}}');
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/pide esperar 301 s/);
    expect(peticiones).toBe(1);
  }, 20_000);

  it("mientras llega una llamada a trozos avisa de cual es (`preparando`), sin contarlo como lo escrito", async () => {
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const llamada = (args: string, extra: Record<string, unknown> = {}) =>
        `data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, ...extra, function: { ...extra["function"] as object, arguments: args } }] } }] })}\n\n`;
      res.write(llamada('{"ruta": "web/hola.html", ', { id: "c1", function: { name: "escribir_archivo" } }));
      res.write(llamada('"contenido": "<h1>Hola</h1>"}'));
      res.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "tool_calls" }] })}\n\n`);
      res.end("data: [DONE]\n\n");
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });
    const vistos: Evento[] = [];

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 3, alEvento: (e) => vistos.push(e) });

    expect(vistos.filter((e) => e.tipo === "preparando")).toEqual([
      { tipo: "preparando", paso: 3, nombre: "escribir_archivo", ruta: "web/hola.html" },
    ]);
    expect(respuesta.llamadas).toHaveLength(1);
  }, 20_000);

  it("un proveedor que manda las cabeceras y se calla se corta, y lo dice", async () => {
    // El `timeout` del SDK solo vigila hasta las cabeceras
    // (`fetchWithTimeout`: `clearTimeout` en el `finally` del fetch); el cuerpo
    // del stream no lo vigilaba nadie. [medido] GLM gratis tardo 217 y 300 s
    // en contestar que estaba saturado: sin vigilante, un proveedor que no
    // contesta nunca deja al agente colgado para siempre.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.flushHeaders();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, silencioMaxMs: 300 });

    const arranque = Date.now();
    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/sin mandar nada/);
    expect(Date.now() - arranque).toBeLessThan(5_000);
  }, 20_000);

  it("un corte del usuario a mitad del stream lanza en el acto, y no se reintenta", async () => {
    // El Ctrl+C del chat. [medido, 12-09-2026, ver abajo en `crearPedir`] el
    // iterador del SDK abortado NO lanza: sin mirar la senal, un corte seria
    // una respuesta vacia cobrada como paso. Y un corte no es una caida: si se
    // reintentara, la persona pediria parar y el agente volveria a llamar.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: "pensando..." } }] })}\n\n`);
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 3, esperaBaseMs: 50, silencioMaxMs: 8_000 });
    const control = new AbortController();
    setTimeout(() => control.abort(), 300);

    const arranque = Date.now();
    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {}, senal: control.signal }),
    ).rejects.toThrow(/nterrumpi/);
    expect(Date.now() - arranque).toBeLessThan(3_000);
    expect(peticiones).toBe(1);
  }, 20_000);

  it("y tambien corta la espera entre reintentos, que puede ser de minutos", async () => {
    await levantar((res) => {
      res.writeHead(503, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "saturado" } }));
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 3, esperaBaseMs: 60_000 });
    const control = new AbortController();
    const avisos: string[] = [];
    const enCurso = pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      // Se corta en cuanto avisa del reintento: es decir, ya esperando.
      alEvento: (e) => {
        if (e.tipo === "aviso") {
          avisos.push(e.texto);
          setTimeout(() => control.abort(), 100);
        }
      },
      senal: control.signal,
    });

    const arranque = Date.now();
    await expect(enCurso).rejects.toThrow(/nterrumpi/);
    expect(Date.now() - arranque).toBeLessThan(5_000);
    expect(avisos).toHaveLength(1);
    expect(peticiones).toBe(1);
  }, 20_000);

  it("trae de vuelta los tokens que gasto, y los pide en la peticion", async () => {
    // En streaming, un proveedor compatible con OpenAI NO manda `usage` a menos
    // que se le pida con `stream_options: { include_usage: true }`. Sin esa
    // linea no hay forma de saber lo que cuesta un turno, que es justo lo que
    // le faltaba al banco para poder comparar proveedores por dinero.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const manda = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      manda({ choices: [{ delta: { content: "hola" } }] });
      // El trozo del uso llega el ULTIMO y SIN choices: por eso el ensamblador
      // tiene que tolerar `choices: []`, cosa que ya hacia.
      manda({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } });
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.texto).toBe("hola");
    expect(respuesta.uso).toEqual({ entrada: 10, salida: 20, total: 30 });
    // Lo que de verdad sujeta el arreglo: sin esto la prueba pasaria igual,
    // porque este servidor manda el uso se lo pidan o no.
    expect(ultimoCuerpo?.["stream_options"]).toEqual({ include_usage: true });
  }, 20_000);

  it("la peticion lleva el `correr` que toca: con permiso solo si el turno dice que hay quien conteste", async () => {
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "{}" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });
    const mensajes = [{ role: "user" as const, content: "hola" }];
    const correrEnviado = (): string =>
      (ultimoCuerpo?.["tools"] as Array<{ function: { name: string; description: string } }>).find(
        (h) => h.function.name === "correr",
      )!.function.description;

    await pedir(mensajes, { paso: 1, alEvento: () => {}, conPermiso: true });
    expect(correrEnviado()).toContain("llamalo directamente");
    await pedir(mensajes, { paso: 2, alEvento: () => {}, conPermiso: false });
    expect(correrEnviado()).not.toContain("llamalo directamente");
    await pedir(mensajes, { paso: 3, alEvento: () => {} });
    expect(correrEnviado()).not.toContain("llamalo directamente");
  }, 20_000);

  it("sin herramientas no las manda: al que escribe el oficio se le pide solo texto", async () => {
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "{}" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const conHerramientas = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });
    await conHerramientas([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });
    expect(ultimoCuerpo?.["tools"]).toBeDefined();

    const sin = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, sinHerramientas: true });
    const respuesta = await sin([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });
    expect(respuesta.texto).toBe("{}");
    expect(ultimoCuerpo?.["tools"]).toBeUndefined();
    expect(ultimoCuerpo?.["tool_choice"]).toBeUndefined();
  }, 20_000);

  it("el esquema le dice al modelo el MISMO tope que va en la peticion", async () => {
    // Si el esquema dijera mas de lo que se pide, el modelo mandaria el archivo
    // entero y se cortaria; si dijera menos, partiria archivos que caben, y
    // cada trozo es un paso.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });

    for (const maxTokens of [4_096, undefined]) {
      const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, maxTokens });
      await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

      const pedido = ultimoCuerpo?.["max_tokens"] as number;
      expect(pedido).toBe(maxTokens ?? MAX_TOKENS);
      const herramientas = ultimoCuerpo?.["tools"] as Array<{ function: { name: string; description: string } }>;
      const escribir = herramientas.find((h) => h.function.name === "escribir_archivo")!;
      expect(escribir.function.description).toContain(pedido.toLocaleString("es"));
    }
  }, 20_000);

  it("un proveedor que RECHACE stream_options no puede romper el agente", async () => {
    // El riesgo de pedir el uso: `stream_options` no es universal, y algunos
    // compatibles con OpenAI devuelven 400 ante un campo que no conocen. Un 400
    // NO se reintenta (y hace bien: es un fallo nuestro), asi que un proveedor
    // asi se quedaria sin poder dar ni un paso. Contar tokens es informativo:
    // no puede tumbar el agente. Se reintenta UNA vez sin pedirlo.
    let vistas = 0;
    await levantar((res) => {
      vistas++;
      if (ultimoCuerpo?.["stream_options"]) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end('{"error":{"message":"Unrecognized request argument: stream_options"}}');
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.texto).toBe("hola");
    expect(respuesta.uso ?? null).toBe(null); // sin uso, pero VIVO
    expect(vistas).toBe(2); // el rechazado y el bueno
  }, 20_000);

  it("y si el proveedor NO manda uso, es null y no cero", async () => {
    // La regla del modulo `uso.ts`, comprobada de punta a punta: un hueco no se
    // convierte en un cero por el camino.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });
    expect(respuesta.texto).toBe("hola");
    expect(respuesta.uso ?? null).toBe(null);
  }, 20_000);

  it("el razonamiento sale en vivo por su propio evento, y no se mezcla con la respuesta", async () => {
    // DeepSeek manda lo que piensa en `reasoning_content`, y se tiraba: solo se
    // contaban sus tokens. Con un modelo que piensa antes de contestar, la
    // pantalla se quedaba quieta justo cuando mas estaba pasando.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const manda = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      manda({ choices: [{ delta: { reasoning_content: "Miro " } }] });
      manda({ choices: [{ delta: { reasoning_content: "primero." } }] });
      manda({ choices: [{ delta: { content: "hola" } }] });
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pensado: string[] = [];
    const trozos: string[] = [];
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "pensando") pensado.push(e.texto);
        if (e.tipo === "trozo") trozos.push(e.texto);
      },
    });

    expect(pensado.join("")).toBe("Miro primero.");
    expect(trozos.join("")).toBe("hola");
    expect(respuesta.texto).toBe("hola");
  }, 20_000);

  it("una respuesta que el proveedor corta por el tope sale marcada como cortada", async () => {
    // [medido, 24-09-2026, NVIDIA con Nemotron ultra] Se quedo sin `max_tokens` a
    // mitad de un archivo y el proveedor tiro la llamada entera: solo llego
    // `finish_reason: "length"`, en su propio trozo. Sin la marca, el bucle lo
    // veia como una respuesta vacia cualquiera.
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const manda = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);
      manda({ choices: [{ delta: { reasoning_content: "Escribo el archivo." } }] });
      manda({ choices: [], usage: { prompt_tokens: 381, completion_tokens: 8192, total_tokens: 8573 } });
      manda({ choices: [{ finish_reason: "length" }] });
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.cortada).toBe(true);
    expect(respuesta.llamadas).toEqual([]);
  }, 20_000);

  it("y una que acaba bien, no", async () => {
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" }, finish_reason: "stop" }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.cortada ?? false).toBe(false);
  }, 20_000);
});

describe("el vigilante del silencio", () => {
  it("deja acabar lo que el proveedor retiene hasta el final", () => {
    // [medido, 24-09-2026, NVIDIA con Nemotron ultra] NVIDIA no manda los
    // argumentos de una herramienta segun se escriben: 197,7 s sin un byte
    // mientras generaba 8.192 tokens (el `max_tokens` de siempre). Con 180 s el
    // vigilante corto tres veces seguidas la escritura de un index.html, y el
    // turno murio con "180 s sin mandar nada" y la carpeta vacia.
    expect(SILENCIO_MAX).toBeGreaterThan(197_700);
  });
});

describe("el esquema que ve el modelo sale de UNA declaracion", () => {
  it("una funcion por herramienta, sin lista escrita a mano", () => {
    const esquema = esquemaParaElModelo(MAX_TOKENS);
    expect(esquema.map((h) => h.function.name)).toEqual(NOMBRES);
  });

  it("cada una lleva descripcion y parametros con forma de JSON Schema", () => {
    for (const herramienta of esquemaParaElModelo(MAX_TOKENS)) {
      expect(herramienta.function.description.length).toBeGreaterThan(40);
      expect(herramienta.function.parameters["type"]).toBe("object");
      // `$schema` ocupa en CADA llamada y la API no lo quiere.
      expect(herramienta.function.parameters).not.toHaveProperty("$schema");
    }
  });

  it("`leer_archivo` le dice al modelo sus limites y el batching", () => {
    // Lo que se le oculte de sus limites se lo inventa, siempre hacia arriba.
    const leer = esquemaParaElModelo(MAX_TOKENS).find((h) => h.function.name === "leer_archivo")!;
    expect(leer.function.description).toContain("800");
    expect(leer.function.description.toLowerCase()).toContain("un solo paso");
    expect(leer.function.description).toContain("esquema");
  });

  it("`editar_archivo` dice que el resultado trae la zona y no hace falta releerla; con ESCUADRON_SIN_ZONA=1, como antes", () => {
    const de = (nombre: string): string =>
      esquemaParaElModelo(MAX_TOKENS).find((h) => h.function.name === nombre)!.function.description;
    const editar = de("editar_archivo");
    const escribir = de("escribir_archivo");
    expect(editar).toContain("no hace falta releer");
    process.env["ESCUADRON_SIN_ZONA"] = "1";
    try {
      expect(de("editar_archivo")).not.toContain("no hace falta releer");
      expect(de("editar_archivo").length).toBeLessThan(editar.length);
      // `escribir_archivo` no trae zona: el modelo acaba de mandar el contenido entero.
      expect(de("escribir_archivo")).toBe(escribir);
    } finally {
      delete process.env["ESCUADRON_SIN_ZONA"];
    }
  });

  /**
   * [usuario, 12-11] Una edicion por llamada, como la de Claude Code: sin lista, no hay lista
   * que mandar como texto, que es lo que hizo Nemotron 8 veces en 3 de 41 corridas de `firma`
   * [medido, 12-11, en las trazas del banco].
   */
  it("`editar_archivo` no trae listas ni objetos anidados: `ruta`, `viejo`, `nuevo` y `todas`, sueltos", () => {
    const editar = esquemaParaElModelo(MAX_TOKENS).find((h) => h.function.name === "editar_archivo")!;
    const parametros = editar.function.parameters as {
      properties: Record<string, Record<string, unknown>>;
      required: string[];
    };
    expect(Object.keys(parametros.properties)).toEqual(["ruta", "viejo", "nuevo", "todas"]);
    expect(parametros.required).toEqual(["ruta", "viejo", "nuevo"]);
    for (const [nombre, propiedad] of Object.entries(parametros.properties)) {
      expect(["string", "boolean"], nombre).toContain(propiedad["type"]);
    }
    // En todo el esquema: ni una lista, ni mas objeto que el de los argumentos.
    const texto = JSON.stringify(parametros);
    expect(texto).not.toContain('"array"');
    expect(texto.match(/"object"/g)).toHaveLength(1);
  });

  it("y dice que varios cambios son varias llamadas en la misma respuesta, que cuestan un paso", () => {
    const texto = esquemaParaElModelo(MAX_TOKENS).find((h) => h.function.name === "editar_archivo")!.function.description;
    expect(texto).toContain("MISMA respuesta");
    expect(texto).toContain("un solo paso");
  });

  it("`correr` enumera lo que se puede correr, y dice lo que su shell no tiene", () => {
    const correr = esquemaParaElModelo(MAX_TOKENS).find((h) => h.function.name === "correr")!;
    const texto = correr.function.description;
    expect(texto).toContain("node");
    expect(texto).toContain("grep");
    // Lo que se le oculte de sus limites se lo inventa: lo que no hay, dicho.
    expect(texto).toContain("No hay `$(...)`");
    // Y como se deja un servidor, que antes no se podia.
    expect(texto).toContain("`jobs`");
    expect(texto).toContain("kill %1");
    // Sin esto pedia "plazo: 0 = infinito": lo que pasa de 600 s, en segundo
    // plano, que no tiene plazo. Y en `plazo`, que es el que lee al pedir mas.
    expect(texto).toContain("no tiene plazo");
    const parametros = correr.function.parameters as { properties: { plazo: { description: string } } };
    expect(parametros.properties.plazo.description).toContain("&");
  });

  describe("fuera de la carpeta de trabajo: lo sabe por el esquema, y solo si hay quien conteste", () => {
    // [usuario, 02-11] Quiso un `.md` en sus Descargas y el agente no pudo. Con el
    // permiso de `correr` funciono decirle que escuadron pregunta por el: lo llama.
    const CON_RUTAS = ["leer_archivo", "escribir_archivo", "editar_archivo", "mover", "borrar", "buscar", "ver_codigo", "listar", "correr"];
    const descripcion = (nombre: string, conPermiso?: boolean): string =>
      esquemaParaElModelo(MAX_TOKENS, conPermiso).find((h) => h.function.name === nombre)!.function.description;

    it("con alguien, cada herramienta con rutas dice que escuadron pregunta y que la llame directamente", () => {
      for (const nombre of CON_RUTAS) {
        const texto = descripcion(nombre, true);
        expect(texto, nombre).toContain("escuadron le pregunta a la persona por ti");
        expect(texto, nombre).toContain("directamente");
        expect(texto, nombre).toContain("`~`");
        expect(texto, nombre).toContain("no hay deshacer");
      }
      expect(descripcion("buscar", true)).toContain("`en`");
      // Lo de antes («`>` no escribe fuera») seria mentira con alguien delante.
      expect(descripcion("correr", true)).not.toContain("no escribe fuera de la carpeta de trabajo");
    });

    it("sin nadie, ni una palabra de salir: el esquema del banco no cambia", () => {
      for (const nombre of CON_RUTAS) {
        expect(descripcion(nombre, false), nombre).not.toContain("escuadron le pregunta a la persona");
        expect(descripcion(nombre, false), nombre).not.toContain("`~`");
      }
      expect(descripcion("correr", false)).toContain("`>` no escribe fuera de la carpeta de trabajo");
    });
  });

  describe("lo que `correr` promete depende de si hay quien conteste", () => {
    const deCorrer = (conPermiso?: boolean): string =>
      esquemaParaElModelo(MAX_TOKENS, conPermiso).find((h) => h.function.name === "correr")!.function.description;

    it("con alguien, lo de fuera de la lista se llama directamente: escuadron pregunta", () => {
      expect(deCorrer(true)).toContain("escuadron se lo pregunta al usuario por ti");
      expect(deCorrer(true)).toContain("llamalo directamente");
    });

    it("sin nadie no promete un permiso que nadie puede dar", () => {
      // [visto, 01-11, una corrida del banco sobre `217aaae`] Con el texto de arriba,
      // `curl` se rechazo y le costo un paso: le habian dicho que lo llamara.
      const texto = deCorrer(false);
      expect(texto).not.toContain("escuadron se lo pregunta");
      expect(texto).not.toContain("llamalo directamente");
      expect(texto).toContain("Ningun otro programa corre");
      expect(texto).toContain("no lo intentes");
      expect(texto).toMatch(/\bgrep\b/);
    });

    it("si nadie dice que hay alguien, no se promete nada", () => {
      expect(deCorrer()).toBe(deCorrer(false));
    });

    it("lo demas es igual en los dos", () => {
      const final = "Para mover y borrar usa `mover` y `borrar`, no `mv` ni `rm`: esas respetan la caja.";
      for (const conPermiso of [true, false]) {
        expect(deCorrer(conPermiso)).toContain("No hay `$(...)`");
        expect(deCorrer(conPermiso)).toContain("kill %1");
        expect(deCorrer(conPermiso).endsWith(final)).toBe(true);
      }
    });

    it("avisa de que un guion no lanza programas, antes de que escriba uno", () => {
      // [medido, 01-11, tarea `shell`] «para eso, un guion», sin mas: una corrida escribio
      // un orquestador con `spawn`, choco con la caja y gasto 192.082 tokens, no ~120.000.
      for (const conPermiso of [true, false]) {
        expect(deCorrer(conPermiso)).toContain("un guion de node o python no puede lanzar otros programas");
      }
    });
  });

  // [medido, 24-09-2026, proxy contra NVIDIA] Un archivo que no cabe en
  // `max_tokens` se corta y se pierde entero, y el esquema decia "el archivo
  // ENTERO, no un fragmento" mientras `CORTADA` pedia partirlo: el esquema se
  // lee justo antes de llamar, asi que mandaba el y se volvia a cortar.
  const escribirCon = (maxTokens: number) =>
    esquemaParaElModelo(maxTokens).find((h) => h.function.name === "escribir_archivo")!;

  it("`escribir_archivo` dice cuanto cabe en una respuesta y como partir lo que no", () => {
    const texto = escribirCon(8_192).function.description;
    expect(texto).toContain((8_192).toLocaleString("es"));
    expect(texto).toContain((20_000).toLocaleString("es"));
    expect(texto).toContain("primera parte");
    expect(texto).toContain("editar_archivo");
  });

  it("`contenido` ya no prohibe partir, pero sigue sin dejar huecos", () => {
    const parametros = escribirCon(8_192).function.parameters as {
      properties: { contenido: { description: string } };
    };
    const contenido = parametros.properties.contenido.description;
    expect(contenido).not.toMatch(/no un fragmento/i);
    expect(contenido).toContain("primera parte");
    // Lo que protegia "no un fragmento": que el modelo mande solo lo que
    // cambia y un comentario por el resto, y el resto se pierda.
    expect(contenido).toContain("resto igual");
  });

  it("la cifra sale del `max_tokens`, no esta escrita a mano", () => {
    const texto = escribirCon(4_096).function.description;
    expect(texto).toContain((4_096).toLocaleString("es"));
    expect(texto).toContain((10_000).toLocaleString("es"));
    expect(texto).not.toContain((8_192).toLocaleString("es"));
  });
});
