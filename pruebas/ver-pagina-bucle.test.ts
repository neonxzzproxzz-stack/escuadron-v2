/**
 * Pruebas de integracion de Fase 3: `ver_pagina` conectada a `Conversacion`,
 * `herramientas.ts`, `puertas.ts`, `cierre.ts`, `sistema.ts`, `filas.ts`, `espera.ts`
 * y proteccion de `ultimoUsoEntrada` frente a picos de tokens de vision.
 */

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import http from "node:http";
import type { Duplex } from "node:stream";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Conversacion, pistaDe } from "../src/bucle.js";
import type { Pedir } from "../src/bucle.js";
import { crearEstadoDeCierre, registrarEfectoDeVerificacion } from "../src/bucle/cierre.js";
import { lecturaEnParalelo } from "../src/bucle/puertas.js";
import { sistemaBase } from "../src/bucle/sistema.js";
import { HERRAMIENTAS, nombresParaElModelo } from "../src/herramientas.js";
import { historialRoto } from "../src/historial.js";
import type { MensajeSaliente } from "../src/historial.js";
import { marcasRotas } from "../src/marcas.js";
import { ClienteCdp } from "../src/navegador/cdp.js";
import { SesionBrowser } from "../src/navegador/sesion-browser.js";
import { bien, fallido, resultadosRotos } from "../src/resultado.js";
import { queHace } from "../src/ventana/espera.js";
import { partesDeLinea, resumenDeRacha } from "../src/ventana/filas.js";
import { Banco, contesta, deTipo, llamada } from "./banco.js";

function codificarTramaTexto(texto: string): Buffer {
  const carga = Buffer.from(texto, "utf8");
  if (carga.length < 126) return Buffer.concat([Buffer.from([0x81, carga.length]), carga]);
  const cab = Buffer.alloc(4);
  cab[0] = 0x81;
  cab[1] = 126;
  cab.writeUInt16BE(carga.length, 2);
  return Buffer.concat([cab, carga]);
}

async function crearMockCdp(conExcepcionJs: boolean): Promise<{ wsUrl: string; cerrar(): Promise<void> }> {
  const sockets = new Set<Duplex>();
  const srv = http.createServer();
  srv.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    const enviar = (obj: Record<string, unknown>): void => {
      if (!socket.destroyed) socket.write(codificarTramaTexto(JSON.stringify(obj)));
    };
    let acc = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      acc = Buffer.concat([acc, chunk]);
      while (acc.length >= 2) {
        const opcode = acc[0]! & 0x0f;
        const masked = (acc[1]! & 0x80) !== 0;
        let len = acc[1]! & 0x7f;
        let off = 2;
        if (len === 126) {
          if (acc.length < 4) return;
          len = acc.readUInt16BE(2);
          off = 4;
        }
        const total = off + (masked ? 4 : 0) + len;
        if (acc.length < total) return;
        let carga: Buffer;
        if (masked) {
          const m = acc.subarray(off, off + 4);
          const raw = acc.subarray(off + 4, total);
          carga = Buffer.alloc(len);
          for (let i = 0; i < len; i++) carga[i] = raw[i]! ^ m[i % 4]!;
        } else {
          carga = acc.subarray(off, total);
        }
        acc = acc.subarray(total);
        if (opcode !== 0x1) continue;
        const msg = JSON.parse(carga.toString("utf8")) as Record<string, unknown>;
        const id = msg["id"] as number;
        const method = msg["method"] as string;
        const params = (msg["params"] ?? {}) as Record<string, unknown>;
        if (method === "Target.createBrowserContext") enviar({ id, result: { browserContextId: "ctx" } });
        else if (method === "Target.createTarget") enviar({ id, result: { targetId: "tgt" } });
        else if (method === "Target.attachToTarget") enviar({ id, result: { sessionId: "sid" } });
        else if (method === "Page.navigate") {
          enviar({ id, result: { frameId: "f1" } });
          if (conExcepcionJs) {
            enviar({
              method: "Runtime.exceptionThrown",
              sessionId: "sid",
              params: { exceptionDetails: { exception: { description: "TypeError: rota" } } },
            });
          }
          setTimeout(() => enviar({ method: "Page.loadEventFired", sessionId: "sid", params: { timestamp: 1 } }), 10);
        } else if (method === "Runtime.evaluate") {
          const expr = String(params["expression"] ?? "");
          if (expr.includes("culpablesOverflow")) {
            enviar({
              id,
              result: {
                result: {
                  value: {
                    titulo: "Landing OK",
                    anchoViewport: 1280,
                    altoViewport: 800,
                    scrollWidth: 1280,
                    scrollHeight: 900,
                    overflowHorizontal: 0,
                    culpablesOverflow: [],
                    imagenesRotasTotal: 0,
                    imagenesRotas: [],
                    tieneMetaViewport: true,
                    conteoH1: 1,
                    controlesSinEtiquetaTotal: 0,
                    controlesSinEtiqueta: [],
                    textosTruncadosTotal: 0,
                    textosTruncados: [],
                  },
                },
              },
            });
          } else {
            enviar({ id, result: { result: { value: "http://127.0.0.1:1234/index.html" } } });
          }
        } else if (method === "Page.captureScreenshot") {
          enviar({ id, result: { data: Buffer.from("jpeg-mock-bytes").toString("base64") } });
        } else {
          enviar({ id, result: {} });
        }
      }
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const addr = srv.address();
  if (addr === null || typeof addr === "string") throw new Error("sin puerto");
  return {
    wsUrl: `ws://127.0.0.1:${addr.port}/devtools/browser/mock`,
    cerrar: () =>
      new Promise<void>((r) => {
        for (const s of sockets) s.destroy();
        srv.close(() => r());
      }),
  };
}

describe("Fase 3: integracion de ver_pagina en bucle, cierre, sistema y caras", () => {
  let banco: Banco;

  beforeEach(() => {
    banco = new Banco();
  });

  afterEach(() => {
    banco.cerrar();
  });

  it("esquema valida XOR entre url y ruta, se excluye de lecturaEnParalelo y respeta ESCUADRON_SIN_NAVEGADOR=1", () => {
    expect(HERRAMIENTAS.ver_pagina.args.safeParse({ ruta: "index.html" }).success).toBe(true);
    expect(HERRAMIENTAS.ver_pagina.args.safeParse({ url: "http://localhost:5173" }).success).toBe(true);
    expect(HERRAMIENTAS.ver_pagina.args.safeParse({}).success).toBe(false);
    expect(HERRAMIENTAS.ver_pagina.args.safeParse({ ruta: "index.html", url: "http://localhost:5173" }).success).toBe(false);

    expect(
      lecturaEnParalelo(llamada("ver_pagina", { ruta: "index.html" }), banco.caja, { deny: [], ignorado: [], verificar: null }),
    ).toBeNull();

    const antes = process.env["ESCUADRON_SIN_NAVEGADOR"];
    try {
      delete process.env["ESCUADRON_SIN_NAVEGADOR"];
      expect(nombresParaElModelo()).toContain("ver_pagina");
      expect(sistemaBase()).toContain("`ver_pagina`");

      process.env["ESCUADRON_SIN_NAVEGADOR"] = "1";
      expect(nombresParaElModelo()).not.toContain("ver_pagina");
      expect(sistemaBase()).not.toContain("`ver_pagina`");
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_NAVEGADOR"];
      else process.env["ESCUADRON_SIN_NAVEGADOR"] = antes;
    }
  });

  it("pistaDe, filas y espera muestran textos naturales para ver_pagina", () => {
    const pista = pistaDe({ ruta: "index.html" }, "ver_pagina");
    expect(pista).toBe("index.html (escritorio, movil)");
    expect(pistaDe({ url: "http://localhost:5173/", vistas: ["movil"] }, "ver_pagina")).toBe("http://localhost:5173/ (movil)");

    expect(partesDeLinea({ nombre: "ver_pagina", pista }, "corriendo", false)).toEqual({
      verbo: "Viendo",
      objeto: "index.html (escritorio, movil)",
      codigo: false,
    });
    expect(partesDeLinea({ nombre: "ver_pagina", pista }, "bien", false).verbo).toBe("Visto");
    expect(queHace("ver_pagina", pista)).toBe("Viendo index.html (escritorio, movil)");

    const racha = resumenDeRacha([{ nombre: "ver_pagina", pista, estado: "bien", nuevo: false }]);
    expect(racha.tramos.map((t) => t.texto).join("")).toBe("Inspeccionó index.html");
  });

  it("registrarEfectoDeVerificacion limpia JS/TS de sinVerificar solo si ver_pagina acabo limpia y conserva .py", () => {
    const estado = crearEstadoDeCierre(null);
    estado.sinVerificar.push("app.js", "ui.ts", "backend.py");

    // Con fallo o con excepciones JS no limpia nada.
    registrarEfectoDeVerificacion(estado, "ver_pagina", { ruta: "index.html" }, fallido("ERROR").datos, { verificoPagina: false });
    expect(estado.sinVerificar).toEqual(["app.js", "ui.ts", "backend.py"]);

    registrarEfectoDeVerificacion(estado, "ver_pagina", { ruta: "index.html" }, bien("ok").datos, { verificoPagina: false });
    expect(estado.sinVerificar).toEqual(["app.js", "ui.ts", "backend.py"]);

    // Limpia sin excepciones JS: limpia app.js y ui.ts, mantiene backend.py.
    registrarEfectoDeVerificacion(estado, "ver_pagina", { ruta: "index.html" }, bien("ok").datos, { verificoPagina: true });
    expect(estado.sinVerificar).toEqual(["backend.py"]);
  });

  it("en un turno completo, ver_pagina limpia verifica JS de navegador, proyecta imagen solo en paso k y no contamina ultimoUsoEntrada", async () => {
    writeFileSync(path.join(banco.carpeta, "index.html"), "<!doctype html><title>Web</title><script src='app.js'></script>");
    const mock = await crearMockCdp(false);
    const sesion = new SesionBrowser({
      conectarMock: (senal) => ClienteCdp.conectar(mock.wsUrl, { ...(senal ? { senal } : {}) }),
    });

    const vistasEnviadas: MensajeSaliente[][] = [];
    let paso = 0;
    const pedir: Pedir = async (mensajes) => {
      vistasEnviadas.push(JSON.parse(JSON.stringify(mensajes)) as MensajeSaliente[]);
      paso++;
      if (paso === 1) {
        return {
          texto: "",
          llamadas: [llamada("escribir_archivo", { ruta: "app.js", contenido: "window.ok = true;\n" })],
          uso: { entrada: 500, salida: 30, total: 530 },
        };
      }
      if (paso === 2) {
        return {
          texto: "",
          llamadas: [llamada("ver_pagina", { ruta: "index.html", vistas: ["escritorio"] })],
          uso: { entrada: 600, salida: 30, total: 630 },
        };
      }
      if (paso === 3) {
        // Este paso SI lleva imagen efimera y reporta un pico de 2.500 tokens de entrada que NO debe contaminar ultimoUsoEntrada.
        return {
          texto: "",
          llamadas: [llamada("leer_archivo", { ruta: "app.js" })],
          uso: { entrada: 2_500, salida: 25, total: 2_525 },
        };
      }
      return {
        texto: "",
        llamadas: [llamada("terminar", { resumen: "Web creada y verificada en navegador." })],
        uso: { entrada: 750, salida: 25, total: 775 },
      };
    };

    const conversacion = new Conversacion(banco.caja, pedir, "modelo-vl", null, null, null, null, sesion);
    try {
      const resumen = await conversacion.turno("crea app.js y revisa index.html", {
        maxPasos: 8,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(resumen).toBe("Web creada y verificada en navegador.");
      // No hubo frenoSinCorrer porque ver_pagina paso sin excepciones JS.
      expect(deTipo(banco.eventos, "resultado").some((r) => r.nombre === "terminar" && r.datos.fallo)).toBe(false);

      // Paso 3 (indice 2) recibio la imagen efimera; paso 4 (indice 3) ya NO la recibio.
      const pasoConImagen = vistasEnviadas[2]!;
      const pasoSiguiente = vistasEnviadas[3]!;
      expect(pasoConImagen.some((m) => m.role === "user" && Array.isArray(m.content))).toBe(true);
      expect(pasoSiguiente.some((m) => m.role === "user" && Array.isArray(m.content))).toBe(false);

      // Historial e invariantes intactos (0 base64 en estado).
      const estado = conversacion.estado()!;
      expect(JSON.stringify(estado)).not.toContain("data:image/jpeg");
      expect(historialRoto(estado.mensajes)).toBe("");
      expect(marcasRotas(estado.mensajes)).toBe("");
      expect(resultadosRotos(estado.mensajes)).toBe("");

      // Verificar que `ultimoUsoEntrada` NO guardo el pico de 2_500 tokens de vision (guardo 750 del paso 4, y tras paso 3 seguia en 600).
      const ultimoUso = (conversacion as unknown as { contexto: { ultimoUsoEntrada: { tokens: number } | null } }).contexto
        .ultimoUsoEntrada;
      expect(ultimoUso?.tokens).toBe(750);
    } finally {
      conversacion.cerrar();
      await mock.cerrar();
    }
  });

  it("si ver_pagina detecta una excepcion JS, el freno de cierre sigue exigiendo arreglar/verificar", async () => {
    writeFileSync(path.join(banco.carpeta, "index.html"), "<!doctype html><title>Web</title>");
    const mock = await crearMockCdp(true);
    const sesion = new SesionBrowser({
      conectarMock: (senal) => ClienteCdp.conectar(mock.wsUrl, { ...(senal ? { senal } : {}) }),
    });

    let paso = 0;
    const pedir: Pedir = async () => {
      paso++;
      if (paso === 1) return contesta("", [llamada("escribir_archivo", { ruta: "app.js", contenido: "boom();\n" })]);
      if (paso === 2) return contesta("", [llamada("ver_pagina", { ruta: "index.html", vistas: ["escritorio"] })]);
      if (paso === 3) return contesta("", [llamada("terminar", { resumen: "Intento cerrar con excepcion." })]);
      return contesta("", [llamada("terminar", { resumen: "Cierre final tras freno." })]);
    };

    const conversacion = new Conversacion(banco.caja, pedir, "modelo-vl", null, null, null, null, sesion);
    try {
      await conversacion.turno("crea app.js", {
        maxPasos: 8,
        alEvento: (e) => banco.eventos.push(e),
      });
      // El primer `terminar` fue frenado porque `ver_pagina` vio 1 excepcion JS.
      const terminados = deTipo(banco.eventos, "resultado").filter((r) => r.nombre === "terminar");
      expect(terminados).toHaveLength(1);
      expect(terminados[0]!.datos.fallo).toBe(true);
      expect(terminados[0]!.texto).toContain("app.js");
    } finally {
      conversacion.cerrar();
      await mock.cerrar();
    }
  });
});
