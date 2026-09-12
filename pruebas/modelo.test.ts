/**
 * El ensamblador del streaming.
 *
 * Es la unica logica de `modelo.ts` que no necesita red, y tambien la unica
 * donde un fallo silencioso corrompe los argumentos que le llegan a una
 * herramienta: si dos llamadas se mezclan, el agente borra el archivo
 * equivocado y nadie sabe por que.
 */

import { describe, expect, it } from "vitest";

import { APIError } from "openai";

import { Ensamblador, esTransitorio } from "../src/modelo.js";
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
