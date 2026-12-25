/**
 * La CLI, lanzada de verdad: otro proceso `node`, con su codigo de salida, lo
 * que pinta y un proveedor de mentira en 127.0.0.1.
 *
 * Hasta aqui `cli.ts` solo se habia comprobado a mano. Lo que se sujeta es lo
 * que solo existe en la cara de terminal: el contrato del codigo de salida (0
 * cerro, 1 no, 2 mal llamada), que lo que no necesita modelo no gaste una
 * llamada, que el deshacer que se imprime lleve a un punto que de verdad
 * deshace, y que con la entrada redirigida no se quede esperando a un teclado.
 *
 * Nada sale de la maquina. La URL del proveedor apunta SIEMPRE a 127.0.0.1,
 * tambien en las pruebas que no deberian llamarle: asi un fallo se cuenta en
 * `vistas` en vez de llegar a un proveedor de verdad. Y cada proceso arranca
 * en una carpeta temporal: el `.env` del repo tiene una clave de verdad, y la
 * CLI lee el `.env` de la carpeta desde la que se lanza.
 */

import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { entornoSinClaves } from "../src/caja.js";
import { rutaParaElModelo } from "../src/salidas.js";

// Cada lanzamiento arranca Node, compila el fuente y carga el SDK: ~3 s con la
// maquina en reposo [medido, 14-09-2026], y el doble con poca RAM libre. El
// plazo de cada proceso va por debajo de este para que un cuelgue se vea como
// "no termino", con su salida, y no como un timeout mudo de vitest.
vi.setConfig({ testTimeout: 90_000 });
const PLAZO_MS = 25_000;

const CLI = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const GANCHO = new URL("./desde-fuente.mjs", import.meta.url).href;

interface Salida {
  codigo: number | null;
  salida: string;
  errores: string;
}

interface Vista {
  cuerpo: Record<string, unknown>;
  autorizacion: string | undefined;
}

let base: string;
/** Desde donde se lanza: sin `.env`, salvo que la prueba ponga uno. */
let cwd: string;
/** `LOCALAPPDATA` y `XDG_DATA_HOME` del hijo: puntos y comandos, de usar y tirar. */
let datos: string;
/** El `--dir`. */
let trabajo: string;

let servidor: Server | undefined;
let url = "";
let guion: Array<(res: ServerResponse) => void> = [];
let vistas: Vista[] = [];

beforeEach(async () => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-cli-"));
  cwd = path.join(base, "cwd");
  datos = path.join(base, "datos");
  trabajo = path.join(base, "trabajo");
  for (const carpeta of [cwd, datos, trabajo]) mkdirSync(carpeta, { recursive: true });

  guion = [];
  vistas = [];
  const nuevo = createServer((req, res) => {
    let crudo = "";
    req.setEncoding("utf8");
    req.on("data", (trozo: string) => (crudo += trozo));
    req.on("end", () => {
      let cuerpo: Record<string, unknown>;
      try {
        cuerpo = JSON.parse(crudo) as Record<string, unknown>;
      } catch {
        cuerpo = { crudo };
      }
      vistas.push({ cuerpo, autorizacion: req.headers.authorization });
      const siguiente = guion.shift();
      if (siguiente) return siguiente(res);
      // Un 400 y no un 500: un 500 se reintenta y la prueba tardaria minutos
      // en decir que el guion era corto.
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

/**
 * El entorno del hijo: el de la maquina sin nada que parezca una clave ni
 * nada nuestro, con los almacenes en la carpeta temporal y el proveedor en
 * 127.0.0.1. `NO_COLOR` fuera tambien: la ausencia de color se tiene que
 * deber a que la salida no es una terminal, no a esa variable.
 */
function entorno(extra: Record<string, string>): NodeJS.ProcessEnv {
  const limpio: NodeJS.ProcessEnv = {};
  // Las claves, con el filtro de la caja: uno propio quitaba `GIT_CONFIG_KEY_0` (lleva
  // KEY) y dejaba `GIT_CONFIG_COUNT`, y todo git fallaba con "missing config key
  // GIT_CONFIG_KEY_0" donde el entorno trae ese grupo [medido, 31-10, la nube].
  for (const [nombre, valor] of Object.entries(entornoSinClaves())) {
    if (/^(OPENAI_|ESCUADRON_|NODE_OPTIONS$|NO_COLOR$|FORCE_COLOR$)/i.test(nombre)) continue;
    limpio[nombre] = valor;
  }
  return { ...limpio, LOCALAPPDATA: datos, XDG_DATA_HOME: datos, OPENAI_BASE_URL: url, ...extra };
}

/**
 * Lanza la CLI y espera a que salga.
 *
 * La entrada se deja ABIERTA y sin escribir nada, a proposito: es lo que ve la
 * CLI cuando la llama un guion, y si se pusiera a leer de ahi se quedaria
 * esperando -- que es justo lo que tiene que poder fallar.
 */
function lanzar(
  args: string[],
  extra: Record<string, string> = {},
  /**
   * `entrada`: lo que se escribe en su stdin, que luego se CIERRA (el chat lee
   * hasta el final). `alArrancar`: para mandarle senales mientras trabaja.
   */
  como: { entrada?: string; alArrancar?: (hijo: ChildProcess) => void } = {},
): Promise<Salida> {
  return new Promise((listo, fallo) => {
    const hijo = spawn(
      process.execPath,
      ["--experimental-transform-types", "--disable-warning=ExperimentalWarning", "--import", GANCHO, CLI, ...args],
      { cwd, env: entorno(extra), stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
    if (como.entrada !== undefined) hijo.stdin.end(como.entrada);
    como.alArrancar?.(hijo);
    let salida = "";
    let errores = "";
    hijo.stdout.setEncoding("utf8").on("data", (trozo: string) => (salida += trozo));
    hijo.stderr.setEncoding("utf8").on("data", (trozo: string) => (errores += trozo));
    const plazo = setTimeout(() => {
      hijo.kill();
      fallo(new Error(`la CLI no termino en ${PLAZO_MS} ms\n--- salida ---\n${salida}\n--- errores ---\n${errores}`));
    }, PLAZO_MS);
    hijo.on("error", (error) => {
      clearTimeout(plazo);
      fallo(error);
    });
    hijo.on("close", (codigo) => {
      clearTimeout(plazo);
      listo({ codigo, salida, errores });
    });
  });
}

const CON_CLAVE = { OPENAI_API_KEY: "clave-de-mentira" };

/** Lo que devolveria un proveedor compatible con OpenAI, en streaming. */
function enStream(res: ServerResponse, trozos: unknown[]): void {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const trozo of trozos) res.write(`data: ${JSON.stringify(trozo)}\n\n`);
  res.write("data: [DONE]\n\n");
  res.end();
}

const USO = { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 };
let ids = 0;

type Tanda = Array<[nombre: string, args: unknown]>;

const trozoDeLlamadas = (llamadas: Tanda) => ({
  choices: [
    {
      delta: {
        tool_calls: llamadas.map(([nombre, args], index) => ({
          index,
          id: `call_${++ids}`,
          type: "function",
          function: { name: nombre, arguments: JSON.stringify(args) },
        })),
      },
    },
  ],
});

/** Una respuesta con una tanda de herramientas. */
const pideHerramientas =
  (...llamadas: Tanda) =>
  (res: ServerResponse): void =>
    enStream(res, [trozoDeLlamadas(llamadas), { choices: [], usage: USO }]);

const contestaTexto =
  (texto: string) =>
  (res: ServerResponse): void =>
    enStream(res, [{ choices: [{ delta: { content: texto } }] }, { choices: [], usage: USO }]);

/** Texto y una tanda de herramientas en la MISMA respuesta. */
const contestaYPide =
  (texto: string, ...llamadas: Tanda) =>
  (res: ServerResponse): void =>
    enStream(res, [{ choices: [{ delta: { content: texto } }] }, trozoDeLlamadas(llamadas), { choices: [], usage: USO }]);

/** Cuantas veces sale `texto` en `salida`. */
const veces = (salida: string, texto: string): number => salida.split(texto).length - 1;

const mensajesDe = (vista: Vista | undefined) =>
  (vista?.cuerpo["messages"] ?? []) as Array<{ role: string; content: unknown }>;

/**
 * El encargo tal y como le llego al modelo, sin el encuadre del bucle
 * (`Carpeta de trabajo: …\n\nMensaje del usuario: …`). Entero y exacto: con un
 * `toContain`, un encargo al que se le pegara algo detras pasaria igual.
 */
const encargoDe = (vista: Vista | undefined): string => {
  const primero = String(mensajesDe(vista).find((m) => m.role === "user")?.content ?? "");
  const marca = "\n\nMensaje del usuario: ";
  const donde = primero.indexOf(marca);
  return donde === -1 ? `(sin encuadre) ${primero}` : primero.slice(donde + marca.length);
};

const guardarComando = (nombre: string, texto: string): void => {
  const carpeta = path.join(datos, "escuadron", "comandos");
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(path.join(carpeta, `${nombre}.md`), texto, "utf8");
};

describe("lo que no necesita modelo no gasta una llamada", () => {
  it("--ayuda sale con 0 y ensena como se usa", async () => {
    const r = await lanzar(["--ayuda"], CON_CLAVE);
    expect(r.codigo, r.errores).toBe(0);
    expect(r.salida).toContain("--deshacer <punto>");
    expect(r.salida).toContain("--plan");
    expect(vistas).toHaveLength(0);
  });

  it("sin encargo sale con 2 y no con 0: quien la llame desde un guion tiene que ver que la llamo mal", async () => {
    const r = await lanzar([], CON_CLAVE);
    expect(r.codigo, r.errores).toBe(2);
    expect(r.salida).toContain("--deshacer <punto>");
    expect(vistas).toHaveLength(0);
  });

  it("--pasos invalido sale con 2, y se mira ANTES que la clave", async () => {
    // Sin clave a proposito: si la clave se mirara primero, saldria con 1 y el
    // aviso seria el de la clave, que no es lo que esta mal.
    const sinClave = await lanzar(["--pasos", "0", "haz algo"]);
    expect(sinClave.codigo, sinClave.errores).toBe(2);
    expect(sinClave.errores).toContain("--pasos tiene que ser un entero");
    expect(sinClave.errores).not.toContain("OPENAI_API_KEY");

    // `Number("abc")` es NaN: con clave, un tope NaN se "agotaria" sin dar una vuelta.
    const conClave = await lanzar(["--pasos", "abc", "haz algo"], CON_CLAVE);
    expect(conClave.codigo, conClave.errores).toBe(2);
    expect(vistas).toHaveLength(0);
  });

  it("sin clave sale con 1 y dice de donde se lee", async () => {
    const r = await lanzar(["haz algo"]);
    expect(r.codigo, r.errores).toBe(1);
    expect(r.errores).toContain("Falta OPENAI_API_KEY");
    expect(vistas).toHaveLength(0);
  });

  it("un /comando que no existe para con 2 y dice cuales hay", async () => {
    guardarComando("fallo", "Corri $ARGS.");
    const r = await lanzar(["/fayo", "npm test"], CON_CLAVE);
    expect(r.codigo, r.errores).toBe(2);
    expect(r.errores).toContain("/fallo");
    expect(vistas).toHaveLength(0);
  });

  it("--puntos de una carpeta sin puntos sale con 0 y lo dice", async () => {
    const r = await lanzar(["--puntos", "--dir", trabajo]);
    expect(r.codigo, r.errores).toBe(0);
    expect(r.salida).toContain("No hay puntos guardados");
    expect(vistas).toHaveLength(0);
  });

  it("--deshacer a un punto que no existe sale con 1, y el motivo va por stderr", async () => {
    const r = await lanzar(["--deshacer", "abc1234", "--dir", trabajo]);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.errores).toContain("No pude volver");
    expect(vistas).toHaveLength(0);
  });
});

describe("un turno contra el proveedor de mentira", () => {
  it("cierra con 0, y el punto que imprime se lista y deshace de verdad", async () => {
    // La clave, del `.env` de la carpeta desde la que se lanza; el proveedor,
    // de --base-url aunque el entorno diga otro. El del entorno es un puerto de
    // 127.0.0.1 donde no escucha nadie: si la bandera se ignorara, no se
    // hablaria con nadie de fuera, solo no llegaria al de mentira.
    writeFileSync(path.join(cwd, ".env"), "OPENAI_API_KEY=clave-del-env\n", "utf8");
    guion = [pideHerramientas(["escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" }], ["terminar", { resumen: "nota escrita" }])];

    const turno = await lanzar(
      ["escribe la nota", "--dir", trabajo, "--modelo", "modelo-de-prueba", "--base-url", url],
      { OPENAI_BASE_URL: "http://127.0.0.1:9/v1" },
    );

    expect(turno.codigo, turno.salida + turno.errores).toBe(0);
    expect(existsSync(path.join(trabajo, "nota.txt"))).toBe(true);
    expect(vistas).toHaveLength(1);
    expect(vistas[0]?.autorizacion).toBe("Bearer clave-del-env");
    expect(vistas[0]?.cuerpo["model"]).toBe("modelo-de-prueba");
    expect(encargoDe(vistas[0])).toBe("escribe la nota");

    expect(turno.salida).toContain("✓ nota escrita");
    expect(turno.salida).toContain("tocados: nota.txt");
    expect(turno.salida).toContain("30 tokens");
    // La salida es una tuberia, no una terminal: un color ahi ensucia cualquier
    // archivo o guion que la recoja.
    expect(turno.salida).not.toContain("\x1b[");

    // La orden se imprime entera y con la carpeta. No se ejecuta tal cual: la
    // llamada impresa es `node "…/cli.ts"`, que sin las banderas de este
    // archivo no arranca. Se sacan de ella el punto y la carpeta.
    const orden = /Para deshacer: .+ --deshacer ([0-9a-f]{7,40}) --dir "([^"]+)"/.exec(turno.salida);
    expect(orden, turno.salida).not.toBeNull();
    const punto = orden![1]!;
    expect(path.resolve(orden![2]!)).toBe(path.resolve(trabajo));

    const lista = await lanzar(["--puntos", "--dir", trabajo]);
    expect(lista.codigo, lista.errores).toBe(0);
    expect(lista.salida).toContain(punto.slice(0, 12));

    const deshecho = await lanzar(["--deshacer", punto, "--dir", trabajo]);
    expect(deshecho.codigo, deshecho.errores).toBe(0);
    expect(existsSync(path.join(trabajo, "nota.txt"))).toBe(false);
    expect(deshecho.salida).toMatch(/para rehacer: .+ --deshacer [0-9a-f]{7,40} --dir /);
    expect(vistas).toHaveLength(1);
  });

  it("un turno que se agota sale con 1: dejo trabajo a medias, y lo gastado se ensena igual", async () => {
    guion = [pideHerramientas(["listar", {}])];
    const r = await lanzar(["mira que hay", "--dir", trabajo, "--pasos", "1"], CON_CLAVE);
    expect(r.codigo, r.salida + r.errores).toBe(1);
    expect(r.salida).toContain("Se agotaron los 1 pasos");
    expect(r.salida).toContain("30 tokens");
    expect(vistas).toHaveLength(1);
  });

  it("ensena lo que el modelo razona antes de actuar, y no se lo reenvia", async () => {
    guion = [
      (res) =>
        enStream(res, [
          { choices: [{ delta: { reasoning_content: "Voy a mirar la carpeta." } }] },
          {
            choices: [
              {
                delta: {
                  tool_calls: [
                    { index: 0, id: "call_razona", type: "function", function: { name: "listar", arguments: "{}" } },
                  ],
                },
              },
            ],
          },
          { choices: [], usage: USO },
        ]),
      pideHerramientas(["terminar", { resumen: "mirado" }]),
    ];
    const r = await lanzar(["mira que hay", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    const donde = r.salida.indexOf("Voy a mirar la carpeta.");
    expect(donde, r.salida).toBeGreaterThan(-1);
    // Antes de la herramienta: es lo que penso para decidirla.
    expect(donde).toBeLessThan(r.salida.indexOf("listar"));
    // Y no vuelve al modelo: reenviarlo cobraria esos tokens otra vez en cada paso.
    expect(JSON.stringify(vistas[1]?.cuerpo["messages"])).not.toContain("Voy a mirar la carpeta.");
  });

  it("un razonamiento que llega con la respuesta ya empezada no la parte: sale detras, entero", async () => {
    // El orden de la terminal del usuario [medido el 17-09]: la respuesta salia
    // partida en tres lineas, "H", "(piensa) ." y "ola. ¿En que...".
    guion = [
      (res) =>
        enStream(res, [
          { choices: [{ delta: { reasoning_content: "El usuario solo saluda. Respondo con texto" } }] },
          { choices: [{ delta: { content: "H" } }] },
          { choices: [{ delta: { reasoning_content: "." } }] },
          { choices: [{ delta: { content: "ola. ¿En que quieres que te ayude?" } }] },
          { choices: [], usage: USO },
        ]),
    ];
    const r = await lanzar(["hola", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    const respuesta = r.salida.indexOf("Hola. ¿En que quieres que te ayude?");
    expect(respuesta, r.salida).toBeGreaterThan(-1);
    // Lo que penso tarde no se tira: sale detras de la respuesta, con su marca.
    expect(r.salida.indexOf("(piensa) .", respuesta), r.salida).toBeGreaterThan(respuesta);
  });

  it("una respuesta de texto tambien ensena lo que costo", async () => {
    guion = [contestaTexto("Hola, dime que necesitas.")];
    const r = await lanzar(["hola", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(r.salida).toContain("Hola, dime que necesitas.");
    expect(r.salida).toContain("30 tokens");
  });

  it("un turno que escribe y cierra con texto lo ensena una vez, y el cierre sigue diciendo lo demas", async () => {
    // [visto por el usuario en la ventana, 27-09-2026; aqui salia igual, por
    // lectura] Salia el texto y luego `✓ <el mismo texto>`. El ✓ se queda, sin
    // el texto: lo tocado, el deshacer, el gasto y los pasos no se habian dicho.
    const listo = "Listo: la nota esta en nota.txt.";
    guion = [pideHerramientas(["escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" }]), contestaTexto(listo)];
    const r = await lanzar(["escribe la nota", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(veces(r.salida, listo), r.salida).toBe(1);
    const cierre = r.salida.indexOf("✓", r.salida.indexOf(listo));
    expect(cierre, r.salida).toBeGreaterThan(-1);
    const tras = r.salida.slice(cierre);
    expect(tras).toContain("tocados: nota.txt");
    expect(tras).toMatch(/para deshacer: .+ --deshacer [0-9a-f]{7,40} --dir /);
    expect(tras).toContain("60 tokens");
    expect(tras).toContain("2 pasos");
  });

  it("con `terminar`, el ✓ sigue diciendo su resumen, y el texto de la respuesta sale aparte", async () => {
    guion = [
      pideHerramientas(["escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" }]),
      contestaYPide("Ya esta.", ["terminar", { resumen: "nota escrita en nota.txt" }]),
    ];
    const r = await lanzar(["escribe la nota", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(r.salida).toContain("✓ nota escrita en nota.txt");
    expect(veces(r.salida, "nota escrita en nota.txt"), r.salida).toBe(1);
    expect(veces(r.salida, "Ya esta."), r.salida).toBe(1);
  });

  it("un texto y `terminar` con ese mismo resumen, en la misma respuesta, salen una vez", async () => {
    const dicho = "Nota escrita en nota.txt.";
    guion = [
      pideHerramientas(["escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" }]),
      contestaYPide(dicho, ["terminar", { resumen: dicho }]),
    ];
    const r = await lanzar(["escribe la nota", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(veces(r.salida, dicho), r.salida).toBe(1);
    expect(r.salida).toContain("tocados: nota.txt");
  });

  it("un error del proveedor sale con 1 y lo pinta, sin reintentar un 401", async () => {
    // Lo que esto NO sujeta: el 127 de Node 24 en Windows (ver el final de
    // `cli.ts`, medido 5 de 5 tras un 403 de un proveedor de verdad). [medido,
    // 14-09-2026] Cambiando `exitCode` por `process.exit()`, contra este
    // servidor de 127.0.0.1 sale con 1 igual: el fallo de libuv no se reproduce
    // aqui, y esta prueba pasa con y sin el arreglo. No quites `exitCode`
    // fiandote de ella.
    guion = [
      (res) => {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "clave invalida" } }));
      },
    ];
    const r = await lanzar(["haz algo", "--dir", trabajo], CON_CLAVE);
    expect(r.codigo, r.salida + r.errores).toBe(1);
    expect(r.salida).toContain("✗");
    expect(vistas).toHaveLength(1); // un 401 no se reintenta
  });

  it("--plan lo dice, no ofrece programas y no deja escribir", async () => {
    guion = [
      pideHerramientas(["escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" }]),
      pideHerramientas(["terminar", { resumen: "plan contado" }]),
    ];
    const r = await lanzar(["escribe la nota", "--dir", trabajo, "--plan"], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(r.salida).toContain("MODO PLAN");
    // Ensenar la lista de programas invitaria a creer que puede correrlos.
    expect(r.salida).not.toContain("puede correr:");
    expect(r.salida).not.toContain("punto de retorno");
    expect(existsSync(path.join(trabajo, "nota.txt"))).toBe(false);
    const negado = mensajesDe(vistas[1]).find((m) => m.role === "tool");
    expect(String(negado?.content)).toContain("MODO PLAN");
  });

  it("un /comando guardado ES el encargo, con lo de detras en su hueco", async () => {
    guardarComando("fallo", "Corri $ARGS. Arreglalo con prueba en rojo primero.");
    guion = [contestaTexto("Entendido.")];
    const r = await lanzar(["/fallo", "npm", "test", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    // Se ensena cual se uso: si no, aparece un encargo que nadie tecleo.
    expect(r.salida).toContain("/fallo");
    expect(encargoDe(vistas[0])).toBe("Corri npm test. Arreglalo con prueba en rojo primero.");
  });

  it("con la entrada redirigida no pregunta antes de borrar: esperar a un teclado que no existe es colgarse", async () => {
    writeFileSync(path.join(trabajo, "viejo.txt"), "adios\n", "utf8");
    guion = [pideHerramientas(["borrar", { ruta: "viejo.txt" }], ["terminar", { resumen: "borrado" }])];
    const r = await lanzar(["borra viejo.txt", "--dir", trabajo], CON_CLAVE);

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(r.salida).not.toContain("¿Borrar");
    expect(existsSync(path.join(trabajo, "viejo.txt"))).toBe(false);
  });

  it("de un `correr` con mucha salida se ve como acabo, el principio de lo impreso y donde esta entera", async () => {
    // [visto el 07-11, con Nemotron] La linea de la ruta, que va delante para el modelo,
    // ocupaba casi todo lo que la terminal ensena de un resultado: salia la ruta (cortada,
    // si era larga) y poco o nada de como acabo ni de lo que imprimio.
    writeFileSync(
      path.join(trabajo, "mucho.js"),
      "for (let i = 1; i <= 300; i++) console.log('ok ' + i + ' - el caso ' + i + ' hace lo que tiene que hacer');\n" +
        "process.exitCode = Number(process.argv[2] ?? 0);\n",
      "utf8",
    );
    guion = [
      pideHerramientas(["correr", { comando: "node mucho.js 1" }]),
      // Un rechazo a media linea, con lo de antes ya corrido: un `ERROR` con la ruta en su primera linea.
      pideHerramientas(["correr", { comando: "node mucho.js && echo x > .git/x" }]),
      pideHerramientas(["terminar", { resumen: "mirado" }]),
    ];
    const r = await lanzar(["corre las pruebas", "--dir", trabajo], CON_CLAVE);
    expect(r.codigo, r.salida + r.errores).toBe(0);

    const salidas = rutaParaElModelo(path.join(datos, "escuadron", "salidas"));
    /** La linea que dice donde esta la salida entera, y donde cae en lo pintado de ese paso. */
    const dondeEsta = (paso: string): { linea: string; indice: number } => {
      const linea = paso.split("\n").find((l) => l.includes(`${salidas}/`)) ?? "";
      return { linea, indice: paso.indexOf(linea) };
    };
    const [, uno = "", dos = ""] = r.salida.split("── paso ");

    expect(uno, r.salida).toContain("     codigo de salida: 1\n     ok 1 - el caso 1 hace lo que tiene que hacer\n     ok 2 - ");
    expect(uno).toContain("     ok 6 - ");
    const donde = dondeEsta(uno);
    // La ruta, entera, detras de lo impreso...
    expect(donde.linea, uno).toMatch(/\/\d+-[0-9a-f]+\/1\.txt/);
    expect(donde.indice).toBeGreaterThan(uno.indexOf("     ok 6 - "));
    // ...y sin lo que solo le sirve al modelo (como leerla con sus herramientas).
    expect(donde.linea.length, donde.linea).toBeLessThan(salidas.length + 120);

    expect(dos, r.salida).toMatch(/\n {5}ERROR: [^(]/);
    expect(dos).toContain("     ok 1 - el caso 1 hace lo que tiene que hacer\n     ok 2 - ");
    const dondeDos = dondeEsta(dos);
    expect(dondeDos.linea, dos).toMatch(/\/\d+-[0-9a-f]+\/2\.txt/);
    expect(dondeDos.indice).toBeGreaterThan(dos.indexOf("     ok 2 - "));
  });

  // Como el Ctrl+C del chat: en Windows `kill` no pasa por el manejador.
  it.skipIf(process.platform === "win32")(
    "Ctrl+C en un encargo suelto sale con 130, y sin decir que dejo algo en el disco si solo pensaba",
    async () => {
      guion = [
        (res) => {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.flushHeaders();
        },
      ];
      let mirar: NodeJS.Timeout | undefined;
      const r = await lanzar(["tarda mucho", "--dir", trabajo], CON_CLAVE, {
        alArrancar: (hijo) => {
          mirar = setInterval(() => {
            if (vistas.length !== 1) return;
            clearInterval(mirar);
            hijo.kill("SIGINT");
          }, 100);
        },
      });
      clearInterval(mirar);

      expect(r.codigo, r.salida + r.errores).toBe(130);
      expect(r.salida).toContain("Interrumpido");
      expect(r.salida).not.toContain("sigue en el disco");
    },
  );
});

describe("el modo chat: varios mensajes, una conversacion", () => {
  /**
   * `--chat` (o sin encargo con una terminal delante) no sale al cerrar el
   * turno: espera el mensaje siguiente con la memoria del hilo. Aqui se prueba
   * por una tuberia --cada linea es un mensaje, y el final de la entrada cierra
   * el chat--, que es lo unico que se puede lanzar sin una terminal de verdad.
   * Las teclas (Ctrl+C en el `>`, flechas) no se pueden probar asi.
   */
  it("cada linea es un turno de la MISMA conversacion, y la cabecera sale una vez", async () => {
    guion = [contestaTexto("Hola, dime."), contestaTexto("Sigo aqui.")];
    const r = await lanzar(["--chat", "--dir", trabajo], CON_CLAVE, { entrada: "hola\nsigues?\n" });

    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(vistas).toHaveLength(2);
    // La memoria del hilo: lo de antes viaja en la segunda peticion.
    const primera = mensajesDe(vistas[0]);
    const segunda = mensajesDe(vistas[1]);
    expect(segunda.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(segunda[0]?.content).toBe(primera[0]?.content);
    expect(segunda[2]?.content).toBe("Hola, dime.");
    expect(segunda[3]?.content).toBe("Estado del turno: modo Auto. En este turno tienes 24 pasos.\n\nsigues?");
    expect(r.salida).toContain("Sigo aqui.");
    // Repetir modelo, carpeta y programas en cada mensaje es ruido.
    expect(r.salida.split("puede correr:").length - 1).toBe(1);
  });

  it("/salir cierra aunque quede entrada detras, y un /comando que no existe no llega al modelo", async () => {
    const r = await lanzar(["--chat", "--dir", trabajo], CON_CLAVE, {
      entrada: "/noexiste\n/salir\nesto no se manda\n",
    });
    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(vistas).toHaveLength(0);
    expect(r.salida + r.errores).toContain("No hay ningun comando '/noexiste'");
  });

  it("un /comando guardado tambien vale dentro del chat", async () => {
    guardarComando("fallo", "Corri $ARGS. Arreglalo.");
    guion = [contestaTexto("Entendido.")];
    const r = await lanzar(["--chat", "--dir", trabajo], CON_CLAVE, { entrada: "/fallo npm test\n" });
    expect(r.codigo, r.salida + r.errores).toBe(0);
    expect(encargoDe(vistas[0])).toBe("Corri npm test. Arreglalo.");
  });

  // En Windows no se le puede mandar un Ctrl+C a un proceso de prueba: `kill`
  // lo mata sin pasar por su manejador. Esta la contesta el CI de Linux.
  it.skipIf(process.platform === "win32")(
    "Ctrl+C corta el turno en marcha y NO el programa: el chat sigue con el mensaje siguiente",
    async () => {
      guion = [
        // Se queda pensando: cabeceras y nada mas.
        (res) => {
          res.writeHead(200, { "content-type": "text/event-stream" });
          res.flushHeaders();
        },
        contestaTexto("Vale, sigo."),
      ];
      let mirar: NodeJS.Timeout | undefined;
      const r = await lanzar(["--chat", "--dir", trabajo], CON_CLAVE, {
        entrada: "tarda mucho\nsigue\n",
        alArrancar: (hijo) => {
          mirar = setInterval(() => {
            if (vistas.length !== 1) return;
            clearInterval(mirar);
            hijo.kill("SIGINT");
          }, 100);
        },
      });
      clearInterval(mirar);

      expect(r.codigo, r.salida + r.errores).toBe(0);
      expect(r.salida).toContain("Interrumpido");
      // Se corto pensando, sin ejecutar nada: no hay nada suyo en el disco.
      expect(r.salida).not.toContain("sigue en el disco");
      expect(vistas).toHaveLength(2);
      const ultimo = String(mensajesDe(vistas[1]).at(-1)?.content);
      expect(ultimo).toContain("interrumpio");
      expect(ultimo).toContain("sigue");
    },
  );
});

describe("los hilos: la conversacion sobrevive a cerrar el programa", () => {
  /**
   * Cada turno que acaba se guarda en `<datos>/escuadron/hilos`, y `--seguir`
   * lo retoma en OTRO proceso con la memoria entera. Lo que no se puede
   * retomar se rechaza antes de pedir la clave, sin llamar al modelo.
   */
  const hilosGuardados = (): string[] => {
    const carpeta = path.join(datos, "escuadron", "hilos");
    return existsSync(carpeta) ? readdirSync(carpeta).filter((a) => a.endsWith(".json")) : [];
  };

  it("el chat se guarda al acabar el turno, --hilos lo lista y --seguir lo retoma con la memoria", async () => {
    guion = [contestaTexto("Hola, dime."), contestaTexto("Sigo aqui.")];
    const primero = await lanzar(["--chat", "--dir", trabajo], CON_CLAVE, { entrada: "hola\n" });
    expect(primero.codigo, primero.salida + primero.errores).toBe(0);
    expect(hilosGuardados()).toHaveLength(1);
    // Se dice como seguir: sin la orden, el hilo guardado no lo encuentra nadie.
    expect(primero.salida).toContain("--seguir");

    const lista = await lanzar(["--hilos", "--dir", trabajo]);
    expect(lista.codigo, lista.salida + lista.errores).toBe(0);
    expect(lista.salida).toContain(hilosGuardados()[0]!.slice(0, -".json".length));
    expect(lista.salida).toContain("hola");

    const segundo = await lanzar(["--seguir", "--chat", "--dir", trabajo], CON_CLAVE, { entrada: "sigues?\n" });
    expect(segundo.codigo, segundo.salida + segundo.errores).toBe(0);
    expect(segundo.salida).toContain("retomando");
    const visto = mensajesDe(vistas[1]);
    expect(visto.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(visto[2]?.content).toBe("Hola, dime.");
    expect(visto[3]?.content).toBe("Estado del turno: modo Auto. En este turno tienes 24 pasos.\n\nsigues?");
    // El mismo hilo, puesto al dia: no uno nuevo por cada vez que se retoma.
    expect(hilosGuardados()).toHaveLength(1);
  });

  it("un encargo suelto tambien se guarda, y --seguir con encargo continua ese hilo", async () => {
    guion = [contestaTexto("Hecho."), contestaTexto("Y eso tambien.")];
    const primero = await lanzar(["hola", "--dir", trabajo], CON_CLAVE);
    expect(primero.codigo, primero.salida + primero.errores).toBe(0);

    const segundo = await lanzar(["--seguir", "y ahora?", "--dir", trabajo], CON_CLAVE);
    expect(segundo.codigo, segundo.salida + segundo.errores).toBe(0);
    expect(mensajesDe(vistas[1]).map((m) => m.content)).toContain("Hecho.");
  });

  it("--seguir sin hilo en esa carpeta sale con 2, antes que la clave y sin llamar al modelo", async () => {
    // Sin clave a proposito: si la clave se mirara antes, saldria con 1 y el
    // aviso seria el de la clave, que no es lo que esta mal.
    const r = await lanzar(["--seguir", "hola", "--dir", trabajo]);
    expect(r.codigo, r.salida + r.errores).toBe(2);
    expect(r.errores).toContain("No hay ningun hilo");
    expect(vistas).toHaveLength(0);
  });

  it("un hilo de otra carpeta no se retoma, y se dice de cual es", async () => {
    guion = [contestaTexto("Hola.")];
    await lanzar(["hola", "--dir", trabajo], CON_CLAVE);
    const id = hilosGuardados()[0]!.slice(0, -".json".length);
    const otra = path.join(base, "otra");
    mkdirSync(otra);

    const r = await lanzar(["--hilo", id, "hola", "--dir", otra], CON_CLAVE);
    expect(r.codigo, r.salida + r.errores).toBe(2);
    expect(r.errores).toContain(trabajo);
    expect(vistas).toHaveLength(1);
  });

  it("un id que no es un id, o --seguir y --hilo a la vez, salen con 2", async () => {
    const fuera = await lanzar(["--hilo", "../secreto", "hola", "--dir", trabajo]);
    expect(fuera.codigo, fuera.salida + fuera.errores).toBe(2);
    expect(fuera.errores).toContain("no es un id de hilo");

    // La ambiguedad no se resuelve, se rechaza: cual de los dos queria. Con un
    // hilo que EXISTE y sin clave: si no se mirara, pasaria de largo hasta la
    // clave y saldria con 1.
    guion = [contestaTexto("Hola.")];
    await lanzar(["hola", "--dir", trabajo], CON_CLAVE);
    const id = hilosGuardados()[0]!.slice(0, -".json".length);
    const los2 = await lanzar(["--seguir", "--hilo", id, "hola", "--dir", trabajo]);
    expect(los2.codigo, los2.salida + los2.errores).toBe(2);
    expect(los2.errores).toContain("elige uno");
    expect(vistas).toHaveLength(1);
  });
});
