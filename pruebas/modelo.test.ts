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

import { Ensamblador, crearPedir, esTransitorio } from "../src/modelo.js";
import { esquemaParaElModelo, NOMBRES } from "../src/herramientas.js";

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

describe("crearPedir no se cuelga ni reintenta a escondidas", () => {
  /**
   * Un proveedor de mentira en 127.0.0.1: nada de esto sale de la maquina ni
   * gasta una llamada de verdad.
   */
  let servidor: Server | undefined;
  let url = "";
  let peticiones = 0;

  async function levantar(atender: (res: ServerResponse) => void): Promise<void> {
    peticiones = 0;
    const nuevo = createServer((req, res) => {
      peticiones++;
      req.resume();
      atender(res);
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
});

describe("el esquema que ve el modelo sale de UNA declaracion", () => {
  it("una funcion por herramienta, sin lista escrita a mano", () => {
    const esquema = esquemaParaElModelo();
    expect(esquema.map((h) => h.function.name)).toEqual(NOMBRES);
  });

  it("cada una lleva descripcion y parametros con forma de JSON Schema", () => {
    for (const herramienta of esquemaParaElModelo()) {
      expect(herramienta.function.description.length).toBeGreaterThan(40);
      expect(herramienta.function.parameters["type"]).toBe("object");
      // `$schema` ocupa en CADA llamada y la API no lo quiere.
      expect(herramienta.function.parameters).not.toHaveProperty("$schema");
    }
  });

  it("`leer_archivo` le dice al modelo sus limites y el batching", () => {
    // Lo que se le oculte de sus limites se lo inventa, siempre hacia arriba.
    const leer = esquemaParaElModelo().find((h) => h.function.name === "leer_archivo")!;
    expect(leer.function.description).toContain("800");
    expect(leer.function.description.toLowerCase()).toContain("un solo paso");
    expect(leer.function.description).toContain("esquema");
  });

  it("`correr` enumera lo que se puede correr, no lo que no", () => {
    const correr = esquemaParaElModelo().find((h) => h.function.name === "correr")!;
    expect(correr.function.description).toContain("node");
    expect(correr.function.description).toContain("NO hay shell");
  });
});
