/**
 * La conexion que muere EN SILENCIO a mitad de una respuesta.
 *
 * [usuario, 14-11-2026] Se le fue la red. Si eso pasa mientras llega una respuesta,
 * la conexion puede quedarse muerta sin dar error (sin RST ni cierre), y lo unico
 * que la cortaba era el vigilante del silencio: 300 s con el tope de siempre, y
 * unos 20 min (`silencioPara(32_768)`) con el tope que usa el usuario.
 *
 * [medido, 14-11-2026, proxy contra NVIDIA, 7 respuestas de hasta 654 s] Mientras
 * calla, NVIDIA manda un comentario SSE `:` cada 15 s (de 14,94 a 15,07 s). El SDK
 * se los traga, pero son bytes: si dejan de llegar, la conexion esta muerta. Por eso
 * un segundo vigilante, de BYTES, que solo se arma tras ver un latido: un proveedor
 * que no los manda sigue como antes, con el del silencio.
 *
 * Servidor de mentira en 127.0.0.1, copiado del de `pruebas/modelo.test.ts`.
 */

import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { crearPedir } from "../src/modelo.js";

let servidor: Server | undefined;
let url = "";
let peticiones = 0;
/** Los relojes de los servidores, para que ninguno siga escribiendo tras la prueba. */
const relojes: NodeJS.Timeout[] = [];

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
  for (const r of relojes.splice(0)) clearInterval(r);
  const viejo = servidor;
  servidor = undefined;
  if (!viejo) return;
  viejo.closeAllConnections();
  await new Promise<void>((listo) => viejo.close(() => listo()));
});

const trozo = (delta: object): string => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;

/** Cabeceras y un trozo de razonamiento: el proveedor ya ha empezado. */
const empezar = (res: ServerResponse): void => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(trozo({ reasoning_content: "pienso" }));
};

const acabar = (res: ServerResponse): void => {
  res.write(trozo({ content: "hola" }));
  res.end("data: [DONE]\n\n");
};

/** Un latido cada `cada` ms, `veces` veces, y despues `luego`. */
const latir = (res: ServerResponse, cada: number, veces: number, luego: () => void): void => {
  let k = 0;
  const reloj = setInterval(() => {
    if (++k > veces) {
      clearInterval(reloj);
      luego();
      return;
    }
    res.write(":\n\n");
  }, cada);
  relojes.push(reloj);
};

describe("el vigilante de los latidos", () => {
  it("si los latidos dejan de llegar, la conexion se da por caida y se reintenta, sin esperar al silencio", async () => {
    // La primera: late unas veces y se queda muda SIN cerrar, como una conexion
    // muerta tras quitar la red. Sin el vigilante, solo la cortaria el del
    // silencio, a los 10 s de esta prueba (20 min con el tope del usuario).
    await levantar((_req, res, n) => {
      empezar(res);
      if (n === 1) latir(res, 50, 4, () => {});
      else acabar(res);
    });
    const avisos: string[] = [];
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 2,
      esperaBaseMs: 1,
      silencioMaxMs: 10_000,
      latidoMinMs: 300,
    });

    const arranque = Date.now();
    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(2);
    expect(Date.now() - arranque).toBeLessThan(5_000);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("latido");
    expect(avisos[0]).toContain("reintento 1/2");
  }, 20_000);

  it("un proveedor que NO manda latidos no se corta antes del silencio de siempre", async () => {
    // Calla 1 s, mas que el minimo de los latidos (0,3 s), sin un solo `:`: es lo de
    // siempre, y lo vigila solo el del silencio.
    await levantar((_req, res) => {
      empezar(res);
      relojes.push(setTimeout(() => acabar(res), 1_000));
    });
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 0,
      silencioMaxMs: 10_000,
      latidoMinMs: 300,
    });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(1);
  }, 20_000);

  it("mientras los latidos siguen llegando, nada se corta aunque no llegue contenido", async () => {
    await levantar((_req, res) => {
      empezar(res);
      latir(res, 50, 20, () => acabar(res));
    });
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 0,
      silencioMaxMs: 10_000,
      latidoMinMs: 300,
    });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(1);
  }, 20_000);

  it("un latido mas lento que el minimo no se toma por una caida: el plazo sigue al ritmo que se ve", async () => {
    // Late cada 0,5 s con un minimo de 0,3 s: con un plazo fijo se cortaria entre
    // latido y latido. El plazo es varias veces el mayor hueco visto.
    await levantar((_req, res) => {
      empezar(res);
      latir(res, 500, 4, () => acabar(res));
    });
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 0,
      silencioMaxMs: 10_000,
      latidoMinMs: 300,
    });

    const respuesta = await pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento: () => {} });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(1);
  }, 20_000);

  it("un prefill lento antes de las cabeceras NO infla mayorHueco del vigilante de latidos", async () => {
    // Retrasa las cabeceras 500 ms y manda latidos `:` cada 50 ms antes de enmudecer.
    // Sin reiniciar `ultimoByte` al llegar las cabeceras, el primer `:` veria un hueco
    // de 500 ms y alargaria el corte a 4 * 500 = 2.000 ms (total > 2.600 ms).
    // Reiniciandolo al abrir cabeceras, `mayorHueco` mide ~50 ms y corta en `latidoMinMs` (250 ms).
    await levantar((_req, res, n) => {
      if (n === 1) {
        relojes.push(setTimeout(() => {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.write(":\n\n");
          latir(res, 50, 3, () => {});
        }, 500));
      } else {
        empezar(res);
        acabar(res);
      }
    });
    const avisos: string[] = [];
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 1,
      esperaBaseMs: 1,
      silencioMaxMs: 10_000,
      latidoMinMs: 250,
    });

    const arranque = Date.now();
    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });
    const duracion = Date.now() - arranque;

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(2);
    expect(duracion).toBeLessThan(1_700);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("latido");
  }, 20_000);

  it("si nunca llegan cabeceras HTTP corta en cabeceraMaxMs sin esperar silencioMaxMs y reintenta", async () => {
    await levantar((_req, res, n) => {
      if (n === 1) return; // nunca responde cabeceras
      empezar(res);
      acabar(res);
    });
    const avisos: string[] = [];
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 1,
      esperaBaseMs: 1,
      silencioMaxMs: 10_000,
      cabeceraMaxMs: 300,
    });

    const arranque = Date.now();
    const respuesta = await pedir([{ role: "user", content: "hola" }], {
      paso: 1,
      alEvento: (e) => {
        if (e.tipo === "aviso") avisos.push(e.texto);
      },
    });

    expect(respuesta.texto).toBe("hola");
    expect(peticiones).toBe(2);
    expect(Date.now() - arranque).toBeLessThan(2_500);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("reintento 1/1");
  }, 20_000);
});

