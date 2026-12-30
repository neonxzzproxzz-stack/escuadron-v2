/**
 * Pruebas de Fase 1 para `src/navegador/`:
 *  1. Cliente CDP sobre servidor WebSocket mock RFC 6455 (0 dependencias, valido en CI sin Chrome).
 *  2. Politica de red anti-SSRF (`file://`, `169.254.169.254`, otro puerto local, redirects).
 *  3. Prueba real contra Chromium/Edge local si esta instalado: overflow horizontal,
 *     `console.error`, imagen rota, `100vh` intacto con `pagina_completa: true`,
 *     latencia de 2.a llamada caliente y 0 procesos residuales al cerrar.
 */

import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import type { Duplex } from "node:stream";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { buscarNavegador } from "../src/navegador/buscar.js";
import { ClienteCdp, ErrorCdpCancelado } from "../src/navegador/cdp.js";
import { SesionBrowser } from "../src/navegador/sesion-browser.js";
import { evaluarPeticionDeRed, validarUrlLocal, verPagina } from "../src/navegador/ver-pagina.js";
import { imagenesDe } from "../src/resultado.js";

// ── Servidor WebSocket minimo (RFC 6455, solo texto) para probar CDP sin deps ──

interface ConexionWsMock {
  enviar(objeto: Record<string, unknown>): void;
  cerrar(): void;
}

interface ServidorWsMock {
  wsUrl: string;
  cerrar(): Promise<void>;
}

function codificarTramaTexto(texto: string): Buffer {
  const carga = Buffer.from(texto, "utf8");
  const largo = carga.length;
  if (largo < 126) {
    return Buffer.concat([Buffer.from([0x81, largo]), carga]);
  }
  if (largo < 65536) {
    const cab = Buffer.alloc(4);
    cab[0] = 0x81;
    cab[1] = 126;
    cab.writeUInt16BE(largo, 2);
    return Buffer.concat([cab, carga]);
  }
  const cab = Buffer.alloc(10);
  cab[0] = 0x81;
  cab[1] = 127;
  cab.writeBigUInt64BE(BigInt(largo), 2);
  return Buffer.concat([cab, carga]);
}

async function crearServidorWsMock(
  alMensaje: (msg: Record<string, unknown>, conn: ConexionWsMock) => void,
): Promise<ServidorWsMock> {
  const sockets = new Set<Duplex>();
  const servidor = http.createServer();

  servidor.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (typeof key !== "string") {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));

    const conn: ConexionWsMock = {
      enviar: (obj) => {
        if (!socket.destroyed) socket.write(codificarTramaTexto(JSON.stringify(obj)));
      },
      cerrar: () => {
        if (!socket.destroyed) socket.destroy();
      },
    };

    let acumulado = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      acumulado = Buffer.concat([acumulado, chunk]);
      while (acumulado.length >= 2) {
        const opcode = acumulado[0]! & 0x0f;
        const enmascarado = (acumulado[1]! & 0x80) !== 0;
        let largo = acumulado[1]! & 0x7f;
        let offset = 2;
        if (largo === 126) {
          if (acumulado.length < 4) return;
          largo = acumulado.readUInt16BE(2);
          offset = 4;
        } else if (largo === 127) {
          if (acumulado.length < 10) return;
          largo = Number(acumulado.readBigUInt64BE(2));
          offset = 10;
        }
        const total = offset + (enmascarado ? 4 : 0) + largo;
        if (acumulado.length < total) return;

        let carga: Buffer;
        if (enmascarado) {
          const mascara = acumulado.subarray(offset, offset + 4);
          const cruda = acumulado.subarray(offset + 4, total);
          carga = Buffer.alloc(largo);
          for (let i = 0; i < largo; i++) carga[i] = cruda[i]! ^ mascara[i % 4]!;
        } else {
          carga = acumulado.subarray(offset, total);
        }
        acumulado = acumulado.subarray(total);

        if (opcode === 0x8) {
          socket.end();
          return;
        }
        if (opcode === 0x1) {
          try {
            const parsed = JSON.parse(carga.toString("utf8")) as Record<string, unknown>;
            alMensaje(parsed, conn);
          } catch {
            // Ignorar trama invalida.
          }
        }
      }
    });
  });

  await new Promise<void>((resolver) => servidor.listen(0, "127.0.0.1", resolver));
  const dir = servidor.address();
  if (dir === null || typeof dir === "string") throw new Error("sin puerto mock");

  return {
    wsUrl: `ws://127.0.0.1:${dir.port}/devtools/browser/mock`,
    cerrar: () =>
      new Promise<void>((resolver) => {
        for (const s of sockets) s.destroy();
        servidor.close(() => resolver());
      }),
  };
}

describe("buscarNavegador y validacion de origen/red", () => {
  it("buscarNavegador respeta ruta explicita y ESCUADRON_NAVEGADOR", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "escuadron-nav-"));
    try {
      const falso = path.join(dir, "mi-chromium");
      writeFileSync(falso, "");
      expect(buscarNavegador(falso, {})).toBe(falso);
      expect(buscarNavegador(undefined, { ESCUADRON_NAVEGADOR: falso })).toBe(falso);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("validarUrlLocal solo admite http:// hacia loopback sin credenciales", () => {
    expect(validarUrlLocal("http://127.0.0.1:5173/app").origen).toBe("http://127.0.0.1:5173");
    expect(validarUrlLocal("http://localhost:3000/").origen).toBe("http://localhost:3000");
    expect(validarUrlLocal("http://[::1]:8080/x").origen).toBe("http://[::1]:8080");

    expect(() => validarUrlLocal("https://example.com")).toThrow(/leer_url/);
    expect(() => validarUrlLocal("http://example.com")).toThrow(/leer_url/);
    expect(() => validarUrlLocal("file:///etc/passwd")).toThrow();
    expect(() => validarUrlLocal("http://user:pass@localhost:3000")).toThrow(/credenciales/i);
  });

  it("evaluarPeticionDeRed bloquea file://, 169.254.169.254, otros puertos locales y redirects externos", async () => {
    const origenObjetivo = "http://127.0.0.1:41234";

    expect(
      (await evaluarPeticionDeRed({ url: "http://127.0.0.1:41234/index.html", metodo: "GET", resourceType: "Document", origenObjetivo, bloquearExternos: false })).permitir,
    ).toBe(true);
    expect(
      (await evaluarPeticionDeRed({ url: "data:image/png;base64,AAA", metodo: "GET", resourceType: "Image", origenObjetivo, bloquearExternos: true })).permitir,
    ).toBe(true);
    expect(
      (await evaluarPeticionDeRed({ url: "file:///etc/passwd", metodo: "GET", resourceType: "Fetch", origenObjetivo, bloquearExternos: false })).permitir,
    ).toBe(false);
    expect(
      (await evaluarPeticionDeRed({ url: "http://169.254.169.254/latest/meta-data/", metodo: "GET", resourceType: "Image", origenObjetivo, bloquearExternos: false })).permitir,
    ).toBe(false);
    // Otro puerto local (como el servidor de ventana de escuadron) queda bloqueado.
    expect(
      (await evaluarPeticionDeRed({ url: "http://127.0.0.1:59999/api/estado", metodo: "GET", resourceType: "Image", origenObjetivo, bloquearExternos: false })).permitir,
    ).toBe(false);
    // Navegacion top-level externa siempre bloqueada.
    expect(
      (await evaluarPeticionDeRed({ url: "https://evil.example/", metodo: "GET", resourceType: "Document", origenObjetivo, bloquearExternos: false })).permitir,
    ).toBe(false);
    // Subrecurso externo pasivo GET permitido con DNS publico, bloqueado si resuelve a privada o en modo estricto.
    expect(
      (await evaluarPeticionDeRed({
        url: "https://fonts.example.com/inter.woff2",
        metodo: "GET",
        resourceType: "Font",
        origenObjetivo,
        bloquearExternos: false,
        resolverDns: async () => [{ address: "93.184.216.34", family: 4 }],
      })).permitir,
    ).toBe(true);
    expect(
      (await evaluarPeticionDeRed({
        url: "https://rebind.example.com/inter.woff2",
        metodo: "GET",
        resourceType: "Font",
        origenObjetivo,
        bloquearExternos: false,
        resolverDns: async () => [{ address: "169.254.169.254", family: 4 }],
      })).permitir,
    ).toBe(false);
    expect(
      (await evaluarPeticionDeRed({
        url: "https://fonts.example.com/inter.woff2",
        metodo: "GET",
        resourceType: "Font",
        origenObjetivo,
        bloquearExternos: true,
        resolverDns: async () => [{ address: "93.184.216.34", family: 4 }],
      })).permitir,
    ).toBe(false);
  });
});

describe("ClienteCdp y verPagina con servidor CDP mock (sin navegador real)", () => {
  const servidores: ServidorWsMock[] = [];
  const clientes: ClienteCdp[] = [];

  afterEach(async () => {
    while (clientes.length > 0) clientes.pop()!.cerrar();
    while (servidores.length > 0) await servidores.pop()!.cerrar();
  });

  it("enruta JSON-RPC con sessionId, rechaza timeouts, AbortSignal y cierres abruptos", async () => {
    const srv = await crearServidorWsMock((msg, conn) => {
      const id = msg["id"] as number;
      const metodo = msg["method"] as string;
      if (metodo === "Echo") {
        conn.enviar({ id, result: { eco: msg["params"], sid: msg["sessionId"] ?? null } });
      } else if (metodo === "ErrorCdp") {
        conn.enviar({ id, error: { code: -32000, message: "fallo simulado" } });
      } else if (metodo === "CerrarEnVuelo") {
        conn.cerrar();
      }
      // "Colgado" no responde nunca para probar timeout y AbortSignal.
    });
    servidores.push(srv);

    const cdp = await ClienteCdp.conectar(srv.wsUrl);
    clientes.push(cdp);

    const eco = await cdp.enviar("Echo", { a: 1 }, "sid-42");
    expect(eco).toEqual({ eco: { a: 1 }, sid: "sid-42" });

    await expect(cdp.enviar("ErrorCdp")).rejects.toThrow(/fallo simulado/);
    await expect(cdp.enviar("Colgado", {}, undefined, { plazoMs: 40 })).rejects.toThrow(/Tiempo agotado/);

    const ac = new AbortController();
    const promesaAbort = cdp.enviar("Colgado", {}, undefined, { senal: ac.signal, plazoMs: 5_000 });
    setTimeout(() => ac.abort(), 20);
    await expect(promesaAbort).rejects.toThrow(ErrorCdpCancelado);

    await expect(cdp.enviar("CerrarEnVuelo")).rejects.toThrow(/cerro|Error/i);
  });

  it("verPagina mock recoge consola/excepciones, bloquea file:// y 169.254.169.254, emula reduced-motion y adjunta JPEG", async () => {
    const metodosVistos: Array<{ method: string; params: Record<string, unknown> }> = [];
    const fallosFetch: Array<{ requestId: string; errorReason: string }> = [];
    let disposed = false;

    const srv = await crearServidorWsMock((msg, conn) => {
      const id = msg["id"] as number;
      const method = msg["method"] as string;
      const params = (msg["params"] ?? {}) as Record<string, unknown>;
      metodosVistos.push({ method, params });

      if (method === "Target.createBrowserContext") {
        conn.enviar({ id, result: { browserContextId: "ctx-1" } });
      } else if (method === "Target.createTarget") {
        conn.enviar({ id, result: { targetId: "tgt-1" } });
      } else if (method === "Target.attachToTarget") {
        conn.enviar({ id, result: { sessionId: "sid-1" } });
      } else if (method === "Target.disposeBrowserContext") {
        disposed = true;
        conn.enviar({ id, result: {} });
      } else if (method === "Fetch.failRequest") {
        fallosFetch.push({
          requestId: String(params["requestId"] ?? ""),
          errorReason: String(params["errorReason"] ?? ""),
        });
        conn.enviar({ id, result: {} });
      } else if (method === "Page.navigate") {
        conn.enviar({ id, result: { frameId: "f-1" } });
        // Simular peticiones maliciosas interceptadas por Fetch + errores consola/red + load.
        conn.enviar({
          method: "Fetch.requestPaused",
          sessionId: "sid-1",
          params: { requestId: "req-file", request: { url: "file:///etc/passwd", method: "GET" }, resourceType: "Fetch" },
        });
        conn.enviar({
          method: "Fetch.requestPaused",
          sessionId: "sid-1",
          params: {
            requestId: "req-meta",
            request: { url: "http://169.254.169.254/latest/meta-data/", method: "GET" },
            resourceType: "Image",
          },
        });
        conn.enviar({
          method: "Runtime.consoleAPICalled",
          sessionId: "sid-1",
          params: { type: "error", args: [{ value: "Fallo en app.js" }] },
        });
        conn.enviar({
          method: "Runtime.exceptionThrown",
          sessionId: "sid-1",
          params: { exceptionDetails: { lineNumber: 11, exception: { description: "ReferenceError: boom" } } },
        });
        conn.enviar({
          method: "Network.responseReceived",
          sessionId: "sid-1",
          params: { response: { status: 404, url: "http://127.0.0.1:4321/falta.png" } },
        });
        setTimeout(() => {
          conn.enviar({ method: "Page.loadEventFired", sessionId: "sid-1", params: { timestamp: 1 } });
        }, 25);
      } else if (method === "Runtime.evaluate") {
        const expr = String(params["expression"] ?? "");
        if (expr.includes("culpablesOverflow")) {
          conn.enviar({
            id,
            result: {
              result: {
                value: {
                  titulo: "Mi Landing",
                  anchoViewport: 1280,
                  altoViewport: 800,
                  scrollWidth: 1400,
                  scrollHeight: 1900,
                  overflowHorizontal: 120,
                  culpablesOverflow: ["div.hero (+120px)"],
                  imagenesRotasTotal: 1,
                  imagenesRotas: ["/falta.png"],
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
        } else if (expr === "window.location.href") {
          conn.enviar({ id, result: { result: { value: "http://127.0.0.1:4321/" } } });
        } else {
          conn.enviar({ id, result: { result: { value: null } } });
        }
      } else if (method === "Page.captureScreenshot") {
        conn.enviar({ id, result: { data: Buffer.from("fake-jpeg").toString("base64") } });
      } else {
        conn.enviar({ id, result: {} });
      }
    });
    servidores.push(srv);

    const sesion = new SesionBrowser({
      conectarMock: (senal) => ClienteCdp.conectar(srv.wsUrl, { ...(senal ? { senal } : {}) }),
    });
    try {
      const salida = await verPagina(
        { url: "http://127.0.0.1:4321/", vistas: ["escritorio"], captura: true },
        { raiz: tmpdir(), sesion },
      );
      expect(salida.resultado.datos.fallo).toBe(false);
      expect(salida.excepcionesJs).toBe(1);
      expect(salida.resultado.texto).toContain("Mi Landing");
      expect(salida.resultado.texto).toContain("console.error: Fallo en app.js");
      expect(salida.resultado.texto).toContain("ReferenceError: boom");
      expect(salida.resultado.texto).toContain("HTTP 404");
      expect(salida.resultado.texto).toContain("overflow horizontal +120px");
      expect(salida.resultado.texto).toContain("div.hero (+120px)");
      expect(salida.resultado.texto).toContain("1 img rota(s)");
      expect(disposed).toBe(true);

      // Politica anti-SSRF bloqueo file:// y metadata cloud.
      expect(fallosFetch.map((f) => f.requestId).sort()).toEqual(["req-file", "req-meta"]);
      expect(metodosVistos.some((m) => m.method === "Emulation.setEmulatedMedia")).toBe(true);

      // Captura adjunta por WeakMap (nunca dentro de texto).
      const imgs = imagenesDe(salida.resultado);
      expect(imgs).toHaveLength(1);
      expect(imgs[0]?.vista).toBe("escritorio");
      expect(salida.resultado.texto).not.toContain(imgs[0]!.base64);
    } finally {
      sesion.cerrar();
    }
  });

  it("si vence el plazo mientras Page.navigate esta en vuelo no deja unhandledRejection en cargaLista", async () => {
    const srv = await crearServidorWsMock((msg, conn) => {
      const id = msg["id"] as number;
      const metodo = msg["method"] as string;
      if (metodo === "Target.createBrowserContext") {
        conn.enviar({ id, result: { browserContextId: "ctx-timeout" } });
      } else if (metodo === "Target.createTarget") {
        conn.enviar({ id, result: { targetId: "tgt-timeout" } });
      } else if (metodo === "Target.attachToTarget") {
        conn.enviar({ id, result: { sessionId: "sid-timeout" } });
      } else if (metodo === "Page.navigate") {
        // Nunca responde: fuerza que el timer de plazoMs aborte mientras cargaLista aun no fue awaited.
      } else {
        conn.enviar({ id, result: {} });
      }
    });
    servidores.push(srv);

    const noManejados: unknown[] = [];
    const alNoManejado = (motivo: unknown): void => {
      noManejados.push(motivo);
    };
    process.on("unhandledRejection", alNoManejado);

    const sesion = new SesionBrowser({
      conectarMock: (senal) => ClienteCdp.conectar(srv.wsUrl, { ...(senal ? { senal } : {}) }),
    });
    try {
      const salida = await verPagina(
        { url: "http://127.0.0.1:4321/", vistas: ["escritorio"], captura: false },
        { raiz: tmpdir(), sesion, plazoMs: 80 },
      );
      await new Promise((r) => setTimeout(r, 40));
      expect(salida.resultado.datos.fallo).toBe(true);
      expect(salida.resultado.texto).toContain("tardo mas de");
      expect(noManejados).toHaveLength(0);
    } finally {
      process.off("unhandledRejection", alNoManejado);
      sesion.cerrar();
    }
  });
});

const navegadorReal = buscarNavegador();
const describirReal = navegadorReal !== null ? describe : describe.skip;

describirReal("verPagina real contra Chromium/Edge local", () => {
  let raiz: string;
  let sesion: SesionBrowser;

  afterEach(() => {
    sesion?.cerrar();
    if (raiz) rmSync(raiz, { recursive: true, force: true });
  });

  it("detecta overflow, console.error, imagen rota, mantiene 100vh con pagina_completa y reutiliza proceso caliente", async () => {
    raiz = mkdtempSync(path.join(tmpdir(), "escuadron-real-browser-"));
    writeFileSync(
      path.join(raiz, "index.html"),
      `<!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Prueba Visual Real</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          .hero { height: 100vh; background: #1e293b; color: white; }
          .bloque { height: 600px; background: #334155; }
          .desborde { width: 1600px; height: 40px; background: red; }
        </style>
      </head>
      <body>
        <section class="hero"><h1>Hero 100vh</h1></section>
        <section class="bloque">
          <div class="desborde">Demasiado ancho</div>
          <img src="/no-existe.png" alt="rota">
          <button></button>
        </section>
        <script>console.error("error visual de prueba");</script>
      </body>
      </html>`,
    );

    sesion = new SesionBrowser();

    // 1.a llamada (arranque en frio + 2 vistas + pagina_completa: true)
    const primera = await verPagina(
      { ruta: "index.html", vistas: ["escritorio", "movil"], captura: true, pagina_completa: true },
      { raiz, sesion, bloquearExternos: true },
    );
    expect(primera.resultado.datos.fallo).toBe(false);
    expect(primera.excepcionesJs).toBe(0);
    expect(primera.resultado.texto).toContain("Prueba Visual Real");
    expect(primera.resultado.texto).toContain("error visual de prueba");
    expect(primera.resultado.texto).toContain("overflow horizontal");
    expect(primera.resultado.texto).toContain("div.desborde");
    expect(primera.resultado.texto).toContain("1 img rota(s)");
    expect(primera.resultado.texto).toContain("1 control(es) sin etiqueta");
    // 100vh en escritorio (800px) + bloque (600px) = 1400px (si el viewport se hubiera estirado a 2400, scrollHeight seria 3000px).
    expect(primera.resultado.texto).toContain("escritorio (1280x800, scrollHeight=1400px)");
    // En movil (`mobile: true`), el shrink-to-fit de Chromium no debe enmascarar el overflow frente a 390px.
    expect(primera.resultado.texto).toMatch(/movil \(390x844, scrollHeight=\d+px\): overflow horizontal \+\d+px/);

    const imgs1 = imagenesDe(primera.resultado);
    expect(imgs1).toHaveLength(2);
    expect(imgs1[0]?.mimeType).toBe("image/jpeg");
    expect(imgs1[0]!.base64.length).toBeGreaterThan(500);
    // Verificar cabecera JPEG real (0xFF 0xD8 0xFF -> "/9j/").
    expect(imgs1[0]!.base64.startsWith("/9j/")).toBe(true);
    expect(imgs1[0]!.alto).toBe(1400);

    // 2.a llamada (proceso caliente, 2 vistas)
    const t0 = Date.now();
    const segunda = await verPagina(
      { ruta: "index.html", vistas: ["escritorio", "movil"], captura: true },
      { raiz, sesion, bloquearExternos: true },
    );
    const msCaliente = Date.now() - t0;
    expect(segunda.resultado.datos.fallo).toBe(false);
    expect(imagenesDe(segunda.resultado)).toHaveLength(2);
    expect(msCaliente).toBeLessThan(2_500);

    // 3.a llamada con captura: false -> 0 imagenes
    const sinFoto = await verPagina(
      { ruta: "index.html", vistas: ["escritorio"], captura: false },
      { raiz, sesion, bloquearExternos: true },
    );
    expect(sinFoto.resultado.datos.fallo).toBe(false);
    expect(imagenesDe(sinFoto.resultado)).toHaveLength(0);

    // Cierre limpio
    expect(sesion.activo).toBe(true);
    sesion.cerrar();
    expect(sesion.activo).toBe(false);
  }, 20_000);
});
