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

import { crearPedir, describirFallo, esTransitorio } from "../src/modelo.js";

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

  it("y un corte a MITAD del cuerpo, que undici levanta como «terminated» y no como APIError", () => {
    // [medido, 14-11-2026, contra NVIDIA] La conexion se corto a los 86 s de una
    // respuesta, mientras el modelo escribia los argumentos: `TypeError: terminated`.
    const terminado = (code: string): TypeError =>
      Object.assign(new TypeError("terminated"), { cause: Object.assign(new Error("other side closed"), { code }) });
    expect(esTransitorio(terminado("UND_ERR_SOCKET"))).toBe(true);
    expect(esTransitorio(terminado("ECONNRESET"))).toBe(true);
    // Sin una causa de red, un TypeError sigue siendo un fallo nuestro.
    expect(esTransitorio(new TypeError("terminated"))).toBe(false);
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

describe("describirFallo: que fallo, en una linea corta", () => {
  it("con el mensaje y el codigo de la causa", () => {
    const texto = describirFallo(deRed("UND_ERR_SOCKET"));
    expect(texto).toContain("Connection error.");
    expect(texto).toContain("UND_ERR_SOCKET");
  });

  it("el codigo se busca por toda la cadena de causas", () => {
    expect(describirFallo(deRed("UND_ERR_CONNECT_TIMEOUT", "Connect Timeout Error"))).toContain(
      "UND_ERR_CONNECT_TIMEOUT",
    );
  });

  it("una sola linea, recortada", () => {
    const largo = new Error(`primera linea ${"x".repeat(500)}\nsegunda linea`);
    const texto = describirFallo(largo);
    expect(texto).not.toContain("\n");
    expect(texto).not.toContain("segunda");
    expect(texto.length).toBeLessThanOrEqual(200);
    expect(texto).toContain("…");
    // Corta, para que no lo tape el recorte: la segunda linea se va igual.
    const corto = describirFallo(new Error("primera linea\n    at algo (x.js:1:1)"));
    expect(corto).toContain("primera linea");
    expect(corto).not.toContain("at algo");
  });

  it("sin codigo detras, el punto final se quita: el aviso sigue con «; reintento»", () => {
    // [medido, 14-11-2026, contra NVIDIA] salia «(timeout).; reintento 1/6».
    expect(describirFallo(new Error("lleva 1187 s sin mandar nada (timeout)."))).toBe(
      "Error: lleva 1187 s sin mandar nada (timeout)",
    );
    // Con el codigo detras, el punto no estorba y se deja.
    expect(describirFallo(deRed("UND_ERR_SOCKET"))).toContain("Connection error. (UND_ERR_SOCKET)");
  });

  it("con estado, el estado; y no lo repite aunque el SDK lo ponga delante del mensaje", () => {
    const texto = describirFallo(new APIError(503, undefined, "upstream caido", undefined));
    expect(texto).toContain("503");
    expect(texto).toContain("upstream caido");
    expect(texto.match(/503/g)).toHaveLength(1);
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

  it("se reintenta, y el aviso dice que fallo", async () => {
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
    expect(avisos[0]).toContain("Connection error.");
    expect(avisos[0]).toContain("UND_ERR_SOCKET");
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

  it("si se agotan los reintentos, el error final dice que fallo y cuantas veces se probo", async () => {
    await levantar((req) => colgar(req));
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    const fallo = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }).then(
      () => null,
      (error: Error) => error,
    );

    expect(peticiones).toBe(3);
    expect(fallo?.message).toContain("Connection error.");
    expect(fallo?.message).toContain("UND_ERR_SOCKET");
    expect(fallo?.message).toContain("agotaron los 2 reintentos");
  }, 20_000);

  /** Manda las cabeceras y un trozo, y corta la conexion: un corte a mitad del cuerpo. */
  const cortarTras = (req: IncomingMessage, res: ServerResponse, delta: object): void => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
    setTimeout(() => req.socket.destroy(), 50);
  };

  it("un corte a mitad del cuerpo, antes de ningun texto, se reintenta", async () => {
    // Mientras razona, o mientras el proveedor guarda los argumentos de una
    // herramienta (NVIDIA los manda enteros al final), no ha salido nada que se
    // repita: como dice `crearPedir`, «si el proveedor se cae mientras piensa, se
    // reintenta». [medido, 14-11-2026] Antes moria con «TypeError: terminated».
    await levantar((req, res, n) =>
      n === 1 ? cortarTras(req, res, { reasoning_content: "pienso" }) : contestar(res),
    );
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
    expect(avisos[0]).toContain("terminated");
    expect(avisos[0]).toContain("UND_ERR_SOCKET");
  }, 20_000);

  it("pero si ya salio texto en pantalla, no: repetirlo lo escribiria dos veces", async () => {
    await levantar((req, res, n) => (n === 1 ? cortarTras(req, res, { content: "Hola, " }) : contestar(res)));
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 2, esperaBaseMs: 1 });

    await expect(
      pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} }),
    ).rejects.toThrow(/terminated/);
    expect(peticiones).toBe(1);
  }, 20_000);
});
