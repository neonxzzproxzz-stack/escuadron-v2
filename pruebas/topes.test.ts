/**
 * El tope de tokens de salida por modelo (`src/topes.ts`) y lo que arrastra en
 * `crearPedir`: el vigilante del silencio, el plazo del `fetch` de Node y el error
 * de un proveedor que lo rechaza.
 *
 * [usuario, 12-11-2026] «mejor evitar que tolerar y no quiero que un modelo como
 * Nemotron nos haga menos»: 8.192 era una constante calibrada con Nemotron, y un
 * archivo que no cabia en la respuesta se cortaba y se perdia (el CSS de una
 * landing, 19 veces seguidas en 35 minutos).
 *
 * Todo en carpetas temporales propias y contra un proveedor de mentira en
 * 127.0.0.1: nada sale de la maquina ni toca la carpeta de datos de la app.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APIError } from "openai";

import type { Pedir } from "../src/bucle.js";
import { carpetaDeHilos } from "../src/hilos.js";
import {
  CABECERA_MAX, MAX_TOKENS, PLAZO_DE_NODE, SILENCIO_MAX, SILENCIO_TECHO, crearPedir, rechazaElTope, silencioPara,
} from "../src/modelo.js";
import { rutaDelRecuerdo } from "../src/recuerdo.js";
import { TOPE_MAX, TOPE_MIN, crearPedirPorModelo, leerTopes, lineaDelTope, rutaDeTopes, topeDeSalida } from "../src/topes.js";

const NVIDIA = "https://integrate.api.nvidia.com/v1";
const NEMOTRON = "nvidia/nemotron-3-ultra-550b-a55b";
const OPENAI = "https://api.openai.com/v1";

let base: string;
/** En una subcarpeta que aun no existe: la primera vez, la de datos tampoco existe. */
let archivo: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-topes-"));
  archivo = path.join(base, "escuadron", "topes.json");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  rmSync(base, { recursive: true, force: true });
});

const guardar = (contenido: unknown): void => {
  mkdirSync(path.dirname(archivo), { recursive: true });
  writeFileSync(archivo, typeof contenido === "string" ? contenido : JSON.stringify(contenido), "utf8");
};

/** Un archivo bueno con un tope para ese modelo de ese proveedor. */
const conTope = (proveedor: string, modelo: string, maxTokens: number) => ({
  version: 1,
  maxTokens: { [proveedor]: { [modelo]: maxTokens } },
});

describe("el archivo de los topes", () => {
  it("vive en la carpeta de datos, junto a recuerdo.json", () => {
    expect(rutaDeTopes()).toBe(path.join(path.dirname(carpetaDeHilos()), "topes.json"));
    expect(path.dirname(rutaDeTopes())).toBe(path.dirname(rutaDelRecuerdo()));
  });

  it("que no exista no es un fallo: la primera vez no hay nada", () => {
    expect(leerTopes(archivo)).toEqual({ topes: null });
  });

  it("uno bueno se lee entero", () => {
    guardar({ version: 1, maxTokens: { [NVIDIA]: { [NEMOTRON]: 16_384, "z-ai/glm-5.3": 32_768 }, [OPENAI]: { "gpt-4o": 4_096 } } });
    expect(leerTopes(archivo).topes?.maxTokens).toEqual({
      [NVIDIA]: { [NEMOTRON]: 16_384, "z-ai/glm-5.3": 32_768 },
      [OPENAI]: { "gpt-4o": 4_096 },
    });
  });

  it("uno guardado con BOM se lee: es para editarlo a mano, y en Windows se cuela", () => {
    // `Set-Content -Encoding UTF8` de PowerShell 5.1 escribe la marca delante, y
    // `JSON.parse` no la acepta. Hecha de su numero: escrita, no se ve.
    const marca = String.fromCharCode(0xfeff);
    guardar(marca + JSON.stringify(conTope(NVIDIA, NEMOTRON, 16_384)));
    expect(leerTopes(archivo)).toEqual({ topes: conTope(NVIDIA, NEMOTRON, 16_384) });
  });

  it("uno roto no lanza: se dice por que, con la ruta", () => {
    guardar("{ esto no es json");
    const leido = leerTopes(archivo);
    expect(leido.topes).toBeNull();
    expect(leido.motivo).toContain(archivo);
  });

  it("un tope fuera de los limites dice CUAL y entre que cifras tiene que estar", () => {
    for (const malo of [0, 512, TOPE_MIN - 1, TOPE_MAX + 1, 1_000_000, 16_384.5, "16384", -8_192]) {
      guardar(conTope(NVIDIA, NEMOTRON, malo as number));
      const leido = leerTopes(archivo);
      expect(leido.topes, String(malo)).toBeNull();
      expect(leido.motivo, String(malo)).toContain(NEMOTRON);
      expect(leido.motivo, String(malo)).toContain(TOPE_MIN.toLocaleString("es"));
      expect(leido.motivo, String(malo)).toContain(TOPE_MAX.toLocaleString("es"));
    }
    // Los dos bordes valen.
    for (const bueno of [TOPE_MIN, TOPE_MAX]) {
      guardar(conTope(NVIDIA, NEMOTRON, bueno));
      expect(leerTopes(archivo).topes, String(bueno)).not.toBeNull();
    }
  });

  it("sin version, con otra, o con un modelo de varias lineas, no vale", () => {
    for (const malo of [
      { maxTokens: {} },
      { version: 2, maxTokens: {} },
      { version: 1, maxTokens: { [NVIDIA]: { "uno\ndos": 4_096 } } },
      { version: 1, maxTokens: { [NVIDIA]: { "": 4_096 } } },
      { version: 1, maxTokens: [] },
    ]) {
      guardar(malo);
      const leido = leerTopes(archivo);
      expect(leido.topes, JSON.stringify(malo)).toBeNull();
      expect(leido.motivo, JSON.stringify(malo)).toContain(archivo);
    }
  });

  it("uno inflado a mano no se lee", () => {
    const modelos = Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`modelo-${i}-${"x".repeat(20)}`, 4_096]));
    guardar({ version: 1, maxTokens: { [NVIDIA]: modelos } });
    const leido = leerTopes(archivo);
    expect(leido.topes).toBeNull();
    expect(leido.motivo).toMatch(/bytes/);
  });
});

describe("de donde sale el tope de un modelo", () => {
  const de = (modelo: string, baseURL: string | undefined, entorno: NodeJS.ProcessEnv = {}) =>
    topeDeSalida({ modelo, baseURL, entorno, ruta: archivo });

  it("sin nada puesto, el de por defecto: 32.768", () => {
    const tope = de(NEMOTRON, NVIDIA);
    expect(MAX_TOKENS).toBe(32_768);
    expect(tope.maxTokens).toBe(MAX_TOKENS);
    expect(tope.origen).toMatch(/por defecto/);
    expect(tope.avisos).toEqual([]);
  });

  it("el del archivo, por proveedor y modelo", () => {
    guardar({ version: 1, maxTokens: { [NVIDIA]: { [NEMOTRON]: 16_384 }, [OPENAI]: { [NEMOTRON]: 2_048 } } });
    const tope = de(NEMOTRON, NVIDIA);
    expect(tope.maxTokens).toBe(16_384);
    expect(tope.origen).toContain(archivo);
    expect(tope.avisos).toEqual([]);
    // Otro modelo del mismo proveedor: el de siempre.
    expect(de("z-ai/glm-5.3", NVIDIA).maxTokens).toBe(MAX_TOKENS);
    // El mismo modelo en otro proveedor es otro: un modelo de uno no existe en el otro.
    expect(de(NEMOTRON, "https://api.tokenharbor.example/v1").maxTokens).toBe(MAX_TOKENS);
  });

  it("el proveedor, como en recuerdo.json: sin las barras del final, y sin URL es el de OpenAI", () => {
    guardar({ version: 1, maxTokens: { [`${NVIDIA}/`]: { [NEMOTRON]: 16_384 }, [OPENAI]: { "gpt-4o": 4_096 } } });
    expect(de(NEMOTRON, NVIDIA).maxTokens).toBe(16_384);
    expect(de(NEMOTRON, `${NVIDIA}//`).maxTokens).toBe(16_384);
    expect(de("gpt-4o", undefined).maxTokens).toBe(4_096);
    expect(de("gpt-4o", "").maxTokens).toBe(4_096);
  });

  it("ESCUADRON_MAX_TOKENS manda sobre el archivo, para todos los modelos", () => {
    guardar(conTope(NVIDIA, NEMOTRON, 4_096));
    const tope = de(NEMOTRON, NVIDIA, { ESCUADRON_MAX_TOKENS: "16384" });
    expect(tope.maxTokens).toBe(16_384);
    expect(tope.origen).toContain("ESCUADRON_MAX_TOKENS");
    expect(de("otro", NVIDIA, { ESCUADRON_MAX_TOKENS: "32768" }).maxTokens).toBe(32_768);
  });

  it("una variable que no vale se dice y no se usa: manda lo siguiente", () => {
    guardar(conTope(NVIDIA, NEMOTRON, 4_096));
    for (const mala of ["abc", "0", "1000", "200000", "16384.5", "16_384", "16.384", "-8192", " ", "1e4"]) {
      const tope = de(NEMOTRON, NVIDIA, { ESCUADRON_MAX_TOKENS: mala });
      expect(tope.maxTokens, mala).toBe(4_096);
      expect(tope.avisos, mala).toHaveLength(1);
      expect(tope.avisos[0], mala).toContain("ESCUADRON_MAX_TOKENS");
      expect(tope.avisos[0], mala).toContain(`'${mala}'`);
      expect(tope.avisos[0], mala).toContain(TOPE_MIN.toLocaleString("es"));
      expect(tope.avisos[0], mala).toContain(TOPE_MAX.toLocaleString("es"));
    }
    // Y sin archivo, al de siempre.
    rmSync(archivo);
    expect(de(NEMOTRON, NVIDIA, { ESCUADRON_MAX_TOKENS: "abc" }).maxTokens).toBe(MAX_TOKENS);
  });

  it("vacia es como no puesta: no se avisa de nada", () => {
    const tope = de(NEMOTRON, NVIDIA, { ESCUADRON_MAX_TOKENS: "" });
    expect(tope.maxTokens).toBe(MAX_TOKENS);
    expect(tope.avisos).toEqual([]);
  });

  it("un archivo roto se dice y se ignora: el de siempre", () => {
    guardar(conTope(NVIDIA, NEMOTRON, 999_999));
    const tope = de(NEMOTRON, NVIDIA);
    expect(tope.maxTokens).toBe(MAX_TOKENS);
    expect(tope.avisos).toHaveLength(1);
    expect(tope.avisos[0]).toContain(archivo);
  });
});

describe("el vigilante del silencio sigue al tope", () => {
  /** [medido, 24-09-2026, proxy contra NVIDIA] Nemotron ultra: 8.192 tokens en 197,7 s sin mandar un byte. */
  const enGenerarse = (maxTokens: number): number => (maxTokens * 197_700) / 8_192;

  it("con 8.192, los 300 s del suelo", () => {
    expect(silencioPara(8_192)).toBe(SILENCIO_MAX);
    expect(SILENCIO_MAX).toBe(300_000);
  });

  it("nunca baja de los 300 s, aunque el tope sea menor", () => {
    for (const tope of [TOPE_MIN, 2_048, 4_096, 8_192]) expect(silencioPara(tope)).toBe(SILENCIO_MAX);
  });

  it("crece con el tope hasta SILENCIO_TECHO (600 s) y nunca baja de SILENCIO_MAX", () => {
    // [medido, 25-12-2026, directo desde Windows contra NVIDIA] Sin proxy de contenedor
    // no llegan comentarios `:`, asi que `silencioMax` es el unico detector de hang en el
    // cuerpo: se acota por defecto a SILENCIO_TECHO (600 s = 10 min) para no esperar 20-79 min.
    expect(SILENCIO_TECHO).toBe(600_000);
    let anterior = 0;
    for (let tope = TOPE_MIN; tope <= TOPE_MAX; tope += 1_024) {
      const silencio = silencioPara(tope, {});
      expect(silencio, String(tope)).toBeGreaterThanOrEqual(SILENCIO_MAX);
      expect(silencio, String(tope)).toBeLessThanOrEqual(SILENCIO_TECHO);
      expect(silencio, String(tope)).toBeGreaterThanOrEqual(anterior);
      // Hasta 16.384 sigue cubriendo el peor caso sin streaming (197,7 s por cada 8.192).
      if (tope <= 16_384) expect(silencio, String(tope)).toBeGreaterThanOrEqual(enGenerarse(tope));
      // En segundos enteros: es lo que lee la persona en el error.
      expect(silencio % 1_000, String(tope)).toBe(0);
      anterior = silencio;
    }
    expect(silencioPara(16_384, {})).toBeGreaterThan(2 * 197_700);
    expect(silencioPara(MAX_TOKENS, {})).toBe(SILENCIO_TECHO);
    expect(silencioPara(TOPE_MAX, {})).toBe(SILENCIO_TECHO);
  });

  it("ESCUADRON_SILENCIO_MAX (en segundos) permite ajustar el techo para proveedores lentos e ignora basura", () => {
    expect(silencioPara(MAX_TOKENS, { ESCUADRON_SILENCIO_MAX: "900" })).toBe(900_000);
    expect(silencioPara(8_192, { ESCUADRON_SILENCIO_MAX: "120" })).toBe(120_000);
    for (const basura of ["", "0", "-5", "abc", "Infinity", "999999"]) {
      expect(silencioPara(MAX_TOKENS, { ESCUADRON_SILENCIO_MAX: basura }), basura).toBe(SILENCIO_TECHO);
    }
  });
});

/**
 * Un proveedor de mentira en 127.0.0.1, como el de `modelo.test.ts` (copiado y no
 * importado: aquel archivo es de otra sesion).
 */
let servidor: Server | undefined;
let url = "";
let cuerpos: Array<Record<string, unknown>> = [];

async function levantar(atender: (res: ServerResponse, cuerpo: Record<string, unknown>) => void): Promise<void> {
  cuerpos = [];
  const nuevo = createServer((req, res) => {
    let crudo = "";
    req.setEncoding("utf8");
    req.on("data", (trozo: string) => (crudo += trozo));
    req.on("end", () => {
      let cuerpo: Record<string, unknown>;
      try {
        cuerpo = JSON.parse(crudo) as Record<string, unknown>;
      } catch {
        cuerpo = {};
      }
      cuerpos.push(cuerpo);
      atender(res, cuerpo);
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

const contestaHola = (res: ServerResponse): void => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "hola" } }] })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
};

const preguntar = (pedir: Pedir, alEvento: Parameters<Pedir>[1]["alEvento"] = () => {}) =>
  pedir([{ role: "user", content: "hola" }], { paso: 1, alEvento });

/** La descripcion de `escribir_archivo` tal y como le llego al proveedor. */
const escribirEnviado = (cuerpo: Record<string, unknown> | undefined): string =>
  ((cuerpo?.["tools"] ?? []) as Array<{ function: { name: string; description: string } }>).find(
    (h) => h.function.name === "escribir_archivo",
  )?.function.description ?? "(sin escribir_archivo)";

/** Las opciones con las que se construyo un `Agent` de undici (`Symbol(options)`). */
const opcionesDelDespachador = (despachador: unknown): Record<string, unknown> | undefined => {
  if (!despachador || typeof despachador !== "object") return undefined;
  const clave = Object.getOwnPropertySymbols(despachador).find((s) => s.description === "options");
  return clave ? ((despachador as Record<symbol, Record<string, unknown>>)[clave]) : undefined;
};

describe("crearPedir: el silencio que aguanta sale del tope", () => {
  it("con 8.192, al `fetch` no le cambia nada", async () => {
    await levantar(contestaHola);
    const vistos: unknown[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (entrada: unknown, init?: { dispatcher?: unknown }) => {
      if (String(entrada).startsWith(url)) vistos.push(init?.dispatcher);
      return real(entrada as never, init as never);
    });
    await preguntar(crearPedir({ apiKey: "x", modelo: "m", baseURL: url, maxTokens: 8_192, reintentos: 0 }));
    expect(vistos).toEqual([undefined]);
  }, 20_000);

  it("con un tope mayor, el plazo propio de Node (300 s) no corta antes que el vigilante", async () => {
    // [medido, 13-11-2026] El `fetch` de Node (undici) corta a los 300 s sin
    // cabeceras o sin un trozo del cuerpo, por debajo del SDK y del vigilante.
    await levantar(contestaHola);
    const vistos: unknown[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", (entrada: unknown, init?: { dispatcher?: unknown }) => {
      if (String(entrada).startsWith(url)) vistos.push(init?.dispatcher);
      return real(entrada as never, init as never);
    });
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, maxTokens: 16_384 });
    await preguntar(pedir);
    await preguntar(pedir);

    expect(vistos).toHaveLength(2);
    const opciones = opcionesDelDespachador(vistos[0]);
    expect(silencioPara(16_384)).toBeGreaterThan(PLAZO_DE_NODE);
    // Cabeceras (TTFB) van acotadas a CABECERA_MAX + holgura (330 s), no a los 10-20 min
    // del cuerpo del stream: una cola muerta o TCP half-open antes de los headers no debe
    // quedarse colgada 20 minutos sin reintentar.
    expect(opciones?.["headersTimeout"]).toBe(CABECERA_MAX + 30_000);
    expect(opciones?.["bodyTimeout"]).toBeGreaterThan(silencioPara(16_384));
    // Uno por `pedir`, no uno por peticion.
    expect(vistos[1]).toBe(vistos[0]);
  }, 20_000);

  /**
   * El vigilante con su reloj de mentira: un proveedor que manda un trozo y se
   * calla. El reloj solo cubre `setTimeout` (el vigilante y el del SDK); los
   * sockets son de verdad.
   */
  async function cuandoCorta(opciones: { maxTokens?: number }): Promise<{ aLos: (ms: number) => Promise<boolean>; error: () => Promise<Error> }> {
    await levantar((res) => {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "voy" } }] })}\n\n`);
      // y nada mas
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let primerTrozo: () => void = () => {};
    const llego = new Promise<void>((listo) => (primerTrozo = listo));
    let acabo = false;
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, ...opciones });
    const promesa = preguntar(pedir, (evento) => {
      if (evento.tipo === "trozo") primerTrozo();
    });
    const resultado = promesa.then(
      () => new Error("no corto"),
      (error: unknown) => error as Error,
    );
    void resultado.then(() => (acabo = true));
    await llego;
    let reloj = 0;
    return {
      aLos: async (ms) => {
        await vi.advanceTimersByTimeAsync(ms - reloj);
        reloj = ms;
        // Lo que tarde en soltarse el socket es de verdad: se le deja un rato.
        for (let i = 0; i < 20 && !acabo; i++) await new Promise((listo) => setImmediate(listo));
        return acabo;
      },
      error: () => resultado,
    };
  }

  it("con 8.192 corta a los 300 s del suelo", async () => {
    const vigilante = await cuandoCorta({ maxTokens: 8_192 });
    expect(await vigilante.aLos(SILENCIO_MAX - 1_000)).toBe(false);
    expect(await vigilante.aLos(SILENCIO_MAX + 1_000)).toBe(true);
    expect((await vigilante.error()).message).toMatch(/300 s sin mandar nada/);
  }, 20_000);

  it("con 16.384 aguanta lo que tarda en generarse y corta pasado ese silencio", async () => {
    const silencio = silencioPara(16_384);
    const vigilante = await cuandoCorta({ maxTokens: 16_384 });
    expect(await vigilante.aLos(SILENCIO_MAX + 60_000)).toBe(false);
    expect(await vigilante.aLos(silencio - 1_000)).toBe(false);
    expect(await vigilante.aLos(silencio + 1_000)).toBe(true);
    expect((await vigilante.error()).message).toContain(`${silencio / 1000} s sin mandar nada`);
  }, 20_000);
});

describe("un proveedor que rechaza el tope", () => {
  const RECHAZO = "max_tokens is too large: 16384. This model supports at most 4096 completion tokens, whereas you provided 16384.";

  const rechaza = (mensaje: string) => (res: ServerResponse) => {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: mensaje, type: "invalid_request_error" } }));
  };

  it("dice que paso y que hacer, y no lo reintenta a escondidas con otro valor", async () => {
    await levantar(rechaza(RECHAZO));
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "el-modelo",
      baseURL: url,
      reintentos: 3,
      esperaBaseMs: 1,
      maxTokens: 16_384,
      comoBajarElTope: "Sale de ESCUADRON_MAX_TOKENS=16384: bajala o quitala.",
    });
    const error = await preguntar(pedir).then(
      () => null,
      (e: unknown) => e as Error,
    );

    expect(error?.message).toContain("max_tokens = 16.384");
    expect(error?.message).toContain("el-modelo");
    expect(error?.message).toContain(RECHAZO);
    expect(error?.message).toContain("Sale de ESCUADRON_MAX_TOKENS=16384: bajala o quitala.");
    // Una peticion, con el tope pedido: ni reintento ni otro valor.
    expect(cuerpos.map((c) => c["max_tokens"])).toEqual([16_384]);
  }, 20_000);

  it("sin saber de donde sale, dice al menos que se baje el de ese modelo", async () => {
    await levantar(rechaza(RECHAZO));
    const pedir = crearPedir({ apiKey: "x", modelo: "el-modelo", baseURL: url, reintentos: 0, maxTokens: 16_384 });
    const error = await preguntar(pedir).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error?.message).toMatch(/baja el tope de ese modelo/i);
  }, 20_000);

  it("un parametro que no acepta (`max_completion_tokens`) no es un tope demasiado alto: se deja como llega", async () => {
    const otro = "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.";
    await levantar(rechaza(otro));
    const pedir = crearPedir({ apiKey: "x", modelo: "m", baseURL: url, reintentos: 0, maxTokens: 16_384, comoBajarElTope: "BAJALO" });
    const error = await preguntar(pedir).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error?.message).toContain(otro);
    expect(error?.message).not.toContain("BAJALO");
  }, 20_000);

  it("solo un 400 que nombra el tope", () => {
    const de = (estado: number, mensaje: string) =>
      APIError.generate(estado, { error: { message: mensaje } }, mensaje, new Headers());
    const vllmContexto =
      "'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens (8192 > 32768 - 28000).";
    expect(rechazaElTope(de(400, RECHAZO))).toBe(true);
    expect(rechazaElTope(de(400, "'max_tokens' or 'max_completion_tokens' is too large: 32768."))).toBe(true);
    expect(rechazaElTope(de(400, vllmContexto))).toBe(false);
    expect(rechazaElTope(de(400, "Unsupported parameter: 'max_tokens' is not supported with this model."))).toBe(false);
    expect(rechazaElTope(de(400, "messages: field required"))).toBe(false);
    expect(rechazaElTope(de(500, RECHAZO))).toBe(false);
    expect(rechazaElTope(new Error(RECHAZO))).toBe(false);
  });

  it("un 400 de vLLM/NVIDIA por contexto lleno aunque nombre max_tokens NO se reescribe como fallo del tope", async () => {
    const vllmContexto =
      "'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens (8192 > 32768 - 28000).";
    await levantar(rechaza(vllmContexto));
    const pedir = crearPedir({
      apiKey: "x",
      modelo: "m",
      baseURL: url,
      reintentos: 0,
      maxTokens: 8_192,
      comoBajarElTope: "BAJALO_EN_TOPES",
    });
    const error = await preguntar(pedir).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error).toBeInstanceOf(APIError);
    expect(error?.message).toContain(vllmContexto);
    expect(error?.message).not.toContain("BAJALO_EN_TOPES");
  }, 20_000);

  it("donde bajarlo, segun de donde salga", () => {
    const deLaVariable = topeDeSalida({ modelo: NEMOTRON, baseURL: NVIDIA, entorno: { ESCUADRON_MAX_TOKENS: "16384" }, ruta: archivo });
    expect(deLaVariable.comoBajarlo).toContain("ESCUADRON_MAX_TOKENS");

    guardar(conTope(NVIDIA, NEMOTRON, 16_384));
    const delArchivo = topeDeSalida({ modelo: NEMOTRON, baseURL: NVIDIA, entorno: {}, ruta: archivo });
    expect(delArchivo.comoBajarlo).toContain(archivo);
    expect(delArchivo.comoBajarlo).toContain(NEMOTRON);
    expect(delArchivo.comoBajarlo).toContain(NVIDIA);
  });

  it("con el de siempre, da el texto exacto que hay que poner en el archivo, y ese texto vale", () => {
    const porDefecto = topeDeSalida({ modelo: NEMOTRON, baseURL: `${NVIDIA}/`, entorno: {}, ruta: archivo });
    expect(porDefecto.comoBajarlo).toContain(archivo);
    const ejemplo = /(\{"version":1.*\}\}\})/.exec(porDefecto.comoBajarlo)?.[1];
    expect(ejemplo).toBeDefined();
    guardar(ejemplo!);
    const despues = topeDeSalida({ modelo: NEMOTRON, baseURL: NVIDIA, entorno: {}, ruta: archivo });
    expect(despues.avisos).toEqual([]);
    expect(despues.maxTokens).toBeLessThan(MAX_TOKENS);
  });
});

describe("cada modelo con el suyo (la app, tambien al cambiar en el selector)", () => {
  it("lo que ve el modelo en `escribir_archivo` es lo mismo que va en la peticion, modelo a modelo", async () => {
    await levantar((res) => contestaHola(res));
    guardar(conTope(url, "grande", 16_384));
    const pedirPara = crearPedirPorModelo({ apiKey: "x", baseURL: url, entorno: {}, ruta: archivo, avisar: () => {} });

    await preguntar(pedirPara("grande"));
    await preguntar(pedirPara("normal"));

    expect(cuerpos.map((c) => [c["model"], c["max_tokens"]])).toEqual([
      ["grande", 16_384],
      ["normal", MAX_TOKENS],
    ]);
    expect(escribirEnviado(cuerpos[0])).toContain((16_384).toLocaleString("es"));
    expect(escribirEnviado(cuerpos[0])).not.toContain(MAX_TOKENS.toLocaleString("es"));
    expect(escribirEnviado(cuerpos[1])).toContain(MAX_TOKENS.toLocaleString("es"));
  }, 20_000);

  it("el mismo modelo sin cambios es el mismo `pedir`; editado el archivo, el siguiente lleva el nuevo", async () => {
    await levantar((res) => contestaHola(res));
    guardar(conTope(url, "grande", 16_384));
    const pedirPara = crearPedirPorModelo({ apiKey: "x", baseURL: url, entorno: {}, ruta: archivo, avisar: () => {} });

    const primero = pedirPara("grande");
    expect(pedirPara("grande")).toBe(primero);

    guardar(conTope(url, "grande", 32_768));
    await preguntar(pedirPara("grande"));
    expect(cuerpos.at(-1)?.["max_tokens"]).toBe(32_768);
  }, 20_000);

  it("lo que hay que decir se dice una vez, no cada vez que se cambia de modelo", () => {
    guardar("{ roto");
    const avisos: string[] = [];
    const pedirPara = crearPedirPorModelo({
      apiKey: "x",
      baseURL: NVIDIA,
      entorno: { ESCUADRON_MAX_TOKENS: "mucho" },
      ruta: archivo,
      avisar: (texto) => avisos.push(texto),
    });
    pedirPara("a");
    pedirPara("b");
    pedirPara("a");
    expect(avisos).toHaveLength(2);
    expect(avisos.join("\n")).toContain("ESCUADRON_MAX_TOKENS");
    expect(avisos.join("\n")).toContain(archivo);
  });
});

describe("la linea de la cabecera del banco", () => {
  it("dice el tope, de donde sale y el silencio que aguanta", () => {
    const siempre = lineaDelTope(topeDeSalida({ modelo: NEMOTRON, baseURL: NVIDIA, entorno: {}, ruta: archivo }));
    expect(siempre).toContain(MAX_TOKENS.toLocaleString("es"));
    expect(siempre).toMatch(/por defecto/);
    expect(siempre).toContain(`${silencioPara(MAX_TOKENS) / 1000} s`);

    const otro = lineaDelTope(topeDeSalida({ modelo: NEMOTRON, baseURL: NVIDIA, entorno: { ESCUADRON_MAX_TOKENS: "16384" }, ruta: archivo }));
    expect(otro).toContain("16.384");
    expect(otro).toContain("ESCUADRON_MAX_TOKENS");
    expect(otro).toContain(`${silencioPara(16_384) / 1000} s`);
  });
});
