/**
 * Que el tope por modelo (`src/topes.ts`) llegue a todos los que crean un
 * `pedir`: la CLI, lanzada de verdad contra un proveedor de mentira en 127.0.0.1,
 * y la app, `medir.js` y `afinar.js`, mirando su fuente.
 *
 * Esos tres no se pueden lanzar aqui: la app abre un navegador y los otros dos
 * gastan API y leen `dist/` (ver `tareas.test.ts`, que mira `medir.js` igual).
 * Lo suyo de verdad (`crearPedirPorModelo`, `topeDeSalida`, `lineaDelTope`) se
 * prueba en `topes.test.ts`; aqui solo que lo usan.
 *
 * El arnes de la CLI es una copia corta del de `cli.test.ts`, que es de otra
 * sesion: cada proceso en una carpeta temporal (la CLI lee el `.env` de donde se
 * lanza, y el del repo tiene una clave de verdad) y el proveedor SIEMPRE en
 * 127.0.0.1.
 */

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { entornoSinClaves } from "../src/caja.js";

vi.setConfig({ testTimeout: 90_000 });
const PLAZO_MS = 25_000;

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
const CLI = path.join(RAIZ, "src", "cli.ts");
const GANCHO = new URL("./desde-fuente.mjs", import.meta.url).href;

let base: string;
let cwd: string;
let datos: string;
let trabajo: string;
let servidor: Server | undefined;
let url = "";
let guion: Array<(res: ServerResponse) => void> = [];
let cuerpos: Array<Record<string, unknown>> = [];

beforeEach(async () => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-topes-cli-"));
  cwd = path.join(base, "cwd");
  datos = path.join(base, "datos");
  trabajo = path.join(base, "trabajo");
  for (const carpeta of [cwd, datos, trabajo]) mkdirSync(carpeta, { recursive: true });
  guion = [];
  cuerpos = [];
  const nuevo = createServer((req, res) => {
    let crudo = "";
    req.setEncoding("utf8");
    req.on("data", (trozo: string) => (crudo += trozo));
    req.on("end", () => {
      try {
        cuerpos.push(JSON.parse(crudo) as Record<string, unknown>);
      } catch {
        cuerpos.push({ crudo });
      }
      const siguiente = guion.shift();
      if (siguiente) return siguiente(res);
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "el guion del proveedor de mentira se acabo" } }));
    });
  });
  servidor = nuevo;
  await new Promise<void>((listo) => nuevo.listen(0, "127.0.0.1", () => listo()));
  url = `http://127.0.0.1:${(nuevo.address() as AddressInfo).port}/v1`;
});

afterEach(async () => {
  const viejo = servidor;
  servidor = undefined;
  if (viejo) {
    viejo.closeAllConnections();
    await new Promise<void>((listo) => viejo.close(() => listo()));
  }
  rmSync(base, { recursive: true, force: true, maxRetries: 3 });
});

/** El de la maquina sin claves ni nada nuestro; los datos, en la carpeta temporal. */
function entorno(extra: Record<string, string>): NodeJS.ProcessEnv {
  const limpio: NodeJS.ProcessEnv = {};
  for (const [nombre, valor] of Object.entries(entornoSinClaves())) {
    if (/^(OPENAI_|ESCUADRON_|NODE_OPTIONS$|NO_COLOR$|FORCE_COLOR$)/i.test(nombre)) continue;
    limpio[nombre] = valor;
  }
  return { ...limpio, LOCALAPPDATA: datos, XDG_DATA_HOME: datos, OPENAI_BASE_URL: url, OPENAI_API_KEY: "clave-de-mentira", ...extra };
}

/** Lanza la CLI con un encargo y espera a que salga: la salida y los errores, juntos. */
function lanzar(args: string[], extra: Record<string, string> = {}): Promise<{ codigo: number | null; todo: string }> {
  return new Promise((listo, fallo) => {
    const hijo = spawn(
      process.execPath,
      ["--experimental-transform-types", "--disable-warning=ExperimentalWarning", "--import", GANCHO, CLI, ...args],
      { cwd, env: entorno(extra), stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
    let todo = "";
    hijo.stdout.setEncoding("utf8").on("data", (trozo: string) => (todo += trozo));
    hijo.stderr.setEncoding("utf8").on("data", (trozo: string) => (todo += trozo));
    const plazo = setTimeout(() => {
      hijo.kill();
      fallo(new Error(`la CLI no termino en ${PLAZO_MS} ms\n${todo}`));
    }, PLAZO_MS);
    hijo.on("error", (error) => {
      clearTimeout(plazo);
      fallo(error);
    });
    hijo.on("close", (codigo) => {
      clearTimeout(plazo);
      listo({ codigo, todo });
    });
  });
}

const contesta = (res: ServerResponse): void => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "Hola." } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 } })}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
};

/** `topes.json` donde lo busca la CLI hija: en su carpeta de datos. */
const guardarTopes = (contenido: unknown): string => {
  const archivo = path.join(datos, "escuadron", "topes.json");
  mkdirSync(path.dirname(archivo), { recursive: true });
  writeFileSync(archivo, JSON.stringify(contenido), "utf8");
  return archivo;
};

const escribirEnviado = (cuerpo: Record<string, unknown> | undefined): string =>
  ((cuerpo?.["tools"] ?? []) as Array<{ function: { name: string; description: string } }>).find(
    (h) => h.function.name === "escribir_archivo",
  )?.function.description ?? "(sin escribir_archivo)";

describe("la CLI usa el tope de su modelo", () => {
  it("con ESCUADRON_MAX_TOKENS, ese, en la peticion y en lo que lee el modelo", async () => {
    guion = [contesta];
    const { codigo, todo } = await lanzar(["hola", "--dir", trabajo], { ESCUADRON_MAX_TOKENS: "16384" });
    expect(codigo, todo).toBe(0);
    expect(cuerpos[0]?.["max_tokens"]).toBe(16_384);
    expect(escribirEnviado(cuerpos[0])).toContain((16_384).toLocaleString("es"));
  });

  it("con el archivo, el de ese modelo y proveedor; otro modelo, el de por defecto", async () => {
    guardarTopes({ version: 1, maxTokens: { [url]: { grande: 16_384 } } });
    guion = [contesta, contesta];
    const grande = await lanzar(["hola", "--dir", trabajo, "--modelo", "grande"]);
    const otro = await lanzar(["hola", "--dir", trabajo, "--modelo", "otro"]);
    expect(grande.codigo, grande.todo).toBe(0);
    expect(otro.codigo, otro.todo).toBe(0);
    expect(cuerpos.map((c) => [c["model"], c["max_tokens"]])).toEqual([
      ["grande", 16_384],
      ["otro", 32_768],
    ]);
  });

  it("una variable que no vale se dice, y se sigue con lo siguiente", async () => {
    guion = [contesta];
    const { codigo, todo } = await lanzar(["hola", "--dir", trabajo], { ESCUADRON_MAX_TOKENS: "muchos" });
    expect(codigo, todo).toBe(0);
    expect(todo).toContain("ESCUADRON_MAX_TOKENS");
    expect(todo).toContain("'muchos'");
    expect(cuerpos[0]?.["max_tokens"]).toBe(32_768);
  });

  it("si el proveedor rechaza el tope, la persona ve que paso y donde bajarlo", async () => {
    const archivo = guardarTopes({ version: 1, maxTokens: { [url]: { grande: 65_536 } } });
    guion = [
      (res) => {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "max_tokens is too large: 65536. This model supports at most 16384 completion tokens." } }));
      },
    ];
    const { codigo, todo } = await lanzar(["hola", "--dir", trabajo, "--modelo", "grande"]);
    expect(codigo, todo).toBe(1);
    expect(todo).toContain("max_tokens = 65.536");
    expect(todo).toContain("This model supports at most 16384");
    expect(todo).toContain(archivo);
    // Ni un reintento, ni con otro valor.
    expect(cuerpos.map((c) => c["max_tokens"])).toEqual([65_536]);
  });
});

describe("las demas caras crean su `pedir` con el tope de su modelo", () => {
  const fuente = (archivo: string): string => readFileSync(path.join(RAIZ, archivo), "utf8");

  /** Los argumentos de cada llamada a `nombre(` del texto, hasta su parentesis de cierre. */
  const llamadas = (texto: string, nombre: string): string[] => {
    const encontradas: string[] = [];
    const patron = new RegExp(`\\b${nombre}\\(`, "g");
    for (let m = patron.exec(texto); m; m = patron.exec(texto)) {
      let hondo = 1;
      let i = m.index + m[0].length;
      for (; i < texto.length && hondo > 0; i++) {
        if (texto[i] === "(") hondo++;
        else if (texto[i] === ")") hondo--;
      }
      encontradas.push(texto.slice(m.index + m[0].length, i - 1));
    }
    return encontradas;
  };

  it("la CLI, `medir.js` y `afinar.js`: ningun `crearPedir` sin el tope ni sin donde bajarlo", () => {
    for (const archivo of ["src/cli.ts", "medir.js", "afinar.js"]) {
      const suyas = llamadas(fuente(archivo), "crearPedir");
      expect(suyas.length, archivo).toBeGreaterThan(0);
      for (const argumentos of suyas) {
        expect(argumentos, archivo).toMatch(/maxTokens: tope\.maxTokens/);
        expect(argumentos, archivo).toMatch(/comoBajarElTope: tope\.comoBajarlo/);
      }
      expect(llamadas(fuente(archivo), "topeDeSalida").length, archivo).toBe(1);
    }
  });

  it("la app, con un `pedir` por modelo que lleva el suyo, tambien al cambiar en el selector", () => {
    const app = fuente("src/app.ts");
    expect(llamadas(app, "crearPedir")).toEqual([]);
    expect(llamadas(app, "crearPedirPorModelo")).toHaveLength(1);
  });

  it("`medir.js` y `afinar.js` lo dicen en la cabecera: con otro tope es otra tabla", () => {
    for (const archivo of ["medir.js", "afinar.js"]) {
      expect(llamadas(fuente(archivo), "lineaDelTope"), archivo).toEqual(["tope"]);
    }
  });
});
