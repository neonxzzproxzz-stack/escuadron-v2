/**
 * Los fallos de RED con el proveedor: se reintentan, y el aviso dice cual fue.
 *
 * [usuario, 14-11-2026, Nemotron por NVIDIA con `ESCUADRON_MAX_TOKENS=32768`] Tras
 * escribir un `estilos.css` de 96.976 caracteres en una llamada (unos 8 minutos),
 * el paso siguiente fallo asi:
 *
 *     ! ? Error; reintento 1/6 en 2s
 *     ✗ Error: Connection error.
 *
 * «Connection error.» es el `APIConnectionError` del SDK: sin estado, y su frase
 * no casa con `SATURADO`, asi que no se reintentaba nunca y un corte de red de un
 * momento tiraba el turno entero. Y el aviso no decia que habia fallado.
 *
 * [medido, 14-11-2026, contra un servidor de mentira] Un servidor que cierra la
 * conexion sin contestar da exactamente ese error (causa `UND_ERR_SOCKET`), con el
 * `fetch` de siempre y con el `Agent` de plazo propio (topes de mas de 8.192): no
 * es cosa del `Agent`.
 *
 * El servidor de mentira es una copia del de `pruebas/modelo.test.ts`, en 127.0.0.1:
 * nada sale de la maquina.
 */

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { APIConnectionError, APIConnectionTimeoutError, APIError } from "openai";

import { crearPedir, esTransitorio } from "../src/modelo.js";

/** Lo que manda undici cuando el otro lado cierra: la forma de verdad, sin red. */
const deRed = (code: string, mensaje = "other side closed"): APIConnectionError =>
  new APIConnectionError({
    cause: Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error(mensaje), { code }) }),
  });

describe("esTransitorio: los fallos de red", () => {
  it("un «Connection error.» se reintenta: es un corte de red, no un fallo nuestro", () => {
    expect(esTransitorio(deRed("UND_ERR_SOCKET"))).toBe(true);
    expect(esTransitorio(deRed("ECONNRESET", "read ECONNRESET"))).toBe(true);
    expect(esTransitorio(new APIConnectionError({}))).toBe(true);
  });

  it("y su hermano del plazo, aunque lo diga con otras palabras", () => {
    expect(esTransitorio(new APIConnectionTimeoutError({ message: "Se acabo el plazo" }))).toBe(true);
  });

  it("pero no el despachador que no casa con el fetch: eso es nuestro y no se arregla esperando", () => {
    // El SDK lo detecta asi (`isUndiciDispatcherVersionMismatchError`, client.js), y
    // aqui se le pasa un `Agent` propio con un tope alto (`despachadorConPlazo`).
    const mezcla = new APIConnectionError({
      cause: Object.assign(new TypeError("fetch failed"), {
        cause: Object.assign(new Error("invalid onRequestStart method"), { code: "UND_ERR_INVALID_ARG" }),
      }),
    });
    expect(esTransitorio(mezcla)).toBe(false);
  });

  it("lo de antes no cambia: un 400 sigue sin reintentarse", () => {
    expect(esTransitorio(new APIError(400, undefined, "bad request", undefined))).toBe(false);
  });
});

describe("crearPedir ante un corte de red", () => {
  let servidor: Server | undefined;
  let url = "";
  let peticiones = 0;

  async function levantar(atender: (req: IncomingMessage, res: ServerResponse, n: number) => void): Promise<void> {
    peticiones = 0;
    const nuevo = createServer((req, res) => {
      const n = ++peticiones;
      req.resume();
      req.on("end", () => atender(req, res, n));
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

  /** Cierra la conexion sin contestar: lo que ve el cliente es «Connection error.». */
  const colgar = (req: IncomingMessage): void => {
    req.socket.destroy();
  };

  const contestar = (res: ServerResponse): void => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
  };

  it("se reintenta, y se avisa", async () => {
    await levantar((req, res, n) => (n === 1 ? colgar(req) : contestar(res)));
    const avisos: string[] = [];
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(2);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("reintento 1/2");
  }, 20_000);

  it("con el Agent de plazo propio (un tope mayor de 8.192), igual", async () => {
    await levantar((req, res, n) => (n === 1 ? colgar(req) : contestar(res)));
    const avisos: string[] = [];
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      maxTokens: 32_768,
      reintentos: 2,
      esperaBaseMs: 1,
    });

    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });

    expect(respuesta.texto).toBe("hola");
    expect(avisos.filter((a) => a.includes("reintento"))).toHaveLength(1);
  }, 20_000);
});
