/**
 * Pruebas unitarias de Fase 2: soporte multimodal efimero por `WeakMap`,
 * proyeccion desacoplada en `proyectarImagenes`, cero base64 en `hilos.json`,
 * proteccion de `compactarContexto`/`ultimoUsoEntrada` y degradacion automatica
 * en `src/modelo.ts` ante proveedores solo-texto.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { APIError } from "openai";
import { afterEach, describe, expect, it } from "vitest";

import { compactarContexto } from "../src/bucle/contexto.js";
import type { EstadoDeContexto } from "../src/bucle/contexto.js";
import {
  MARCO_VISUAL_CAPTURAS,
  proyectarImagenes,
  vistaParaElModelo,
} from "../src/compactar.js";
import type { Evento } from "../src/eventos.js";
import { guardarHilo, leerHilo } from "../src/hilos.js";
import { historialRoto, tamano } from "../src/historial.js";
import type { Mensaje } from "../src/historial.js";
import { delBucle, marcasRotas, mensajeDe } from "../src/marcas.js";
import type { MensajeDelHistorial } from "../src/marcas.js";
import { crearPedir, esContextoLleno, quitarImagenesDeMensajes, rechazaImagenes } from "../src/modelo.js";
import { bien, conImagenes, imagenesDe, mensajeDeResultado, resultadosRotos } from "../src/resultado.js";
import type { ImagenDePagina } from "../src/resultado.js";
import { Contador } from "../src/uso.js";

const IMG_DEMO: ImagenDePagina = {
  vista: "escritorio",
  ancho: 1280,
  alto: 800,
  mimeType: "image/jpeg",
  base64: "BASE64_DE_PRUEBA_SUPER_SECRETO_XYZ123",
};

describe("Fase 2: WeakMap de imagenes y proyeccion efimera", () => {
  it("hilos.ts guarda 0 bytes de base64 y conserva historialRoto/marcasRotas/resultadosRotos en verde", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "escuadron-hilo-img-"));
    try {
      const resConFoto = conImagenes(bien("Informe textual compacto de pagina."), [IMG_DEMO]);
      const msgUser = mensajeDe({ de: "persona", texto: "mira index.html" });
      const msgTool = mensajeDeResultado("c1", resConFoto);
      expect(imagenesDe(msgTool)).toHaveLength(1);

      const mensajes: MensajeDelHistorial[] = [
        msgUser,
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "c1", type: "function", function: { name: "ver_pagina", arguments: '{"ruta":"index.html"}' } }],
        },
        msgTool,
        { role: "assistant", content: "Todo se ve correcto." },
      ];

      expect(historialRoto(mensajes)).toBe("");
      expect(marcasRotas(mensajes)).toBe("");
      expect(resultadosRotos(mensajes)).toBe("");

      const id = "20261230-120000-abcd";
      guardarHilo(
        {
          version: 1,
          id,
          carpeta: "/proyecto",
          creado: "2026-12-30T12:00:00.000Z",
          actualizado: "2026-12-30T12:00:00.000Z",
          titulo: "mira index.html",
          estado: { mensajes, corte: null },
        },
        dir,
      );

      const crudoEnDisco = readFileSync(path.join(dir, `${id}.json`), "utf8");
      expect(crudoEnDisco).not.toContain(IMG_DEMO.base64);
      expect(crudoEnDisco).not.toContain("data:image/jpeg");
      expect(crudoEnDisco).toContain("Informe textual compacto de pagina.");

      const leido = leerHilo(id, dir);
      expect("motivo" in leido).toBe(false);
      if (!("motivo" in leido)) {
        expect(historialRoto(leido.hilo.estado.mensajes)).toBe("");
        expect(marcasRotas(leido.hilo.estado.mensajes)).toBe("");
        expect(resultadosRotos(leido.hilo.estado.mensajes)).toBe("");
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("adjunta imagenes solo en el paso k y en el paso k+1 ya no viajan", () => {
    const toolConImg = mensajeDeResultado("c1", conImagenes(bien("Informe de pagina"), [IMG_DEMO]));
    const vistaPasoK: Mensaje[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "inspecciona" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "ver_pagina", arguments: '{"ruta":"index.html"}' } }],
      },
      toolConImg,
    ];

    const proyK = proyectarImagenes(vistaPasoK);
    expect(proyK.conImagenes).toBe(true);
    expect(proyK.mensajes).toHaveLength(vistaPasoK.length + 1);
    const ultimoK = proyK.mensajes.at(-1)!;
    expect(ultimoK.role).toBe("user");
    expect(Array.isArray(ultimoK.content)).toBe(true);
    if (ultimoK.role === "user" && Array.isArray(ultimoK.content)) {
      expect(ultimoK.content[0]).toEqual({
        type: "text",
        text: expect.stringContaining(MARCO_VISUAL_CAPTURAS),
      });
      expect(ultimoK.content[1]).toEqual({
        type: "image_url",
        image_url: { url: `data:image/jpeg;base64,${IMG_DEMO.base64}`, detail: "auto" },
      });
    }

    // Paso k+1: el modelo responde y llama a otra herramienta sin imagenes -> 0 imagenes viajan.
    const toolSinImg = mensajeDeResultado("c2", bien("editado ok"));
    const vistaPasoKMas1: Mensaje[] = [
      ...vistaPasoK,
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c2", type: "function", function: { name: "editar_archivo", arguments: '{"ruta":"index.html"}' } }],
      },
      toolSinImg,
    ];
    const proyKMas1 = proyectarImagenes(vistaPasoKMas1);
    expect(proyKMas1.conImagenes).toBe(false);
    expect(proyKMas1.mensajes).toBe(vistaPasoKMas1);
    expect(JSON.stringify(proyKMas1.mensajes)).not.toContain(IMG_DEMO.base64);
  });

  it("fusiona nota delBucle en un unico user multipart (nunca 2 user seguidos) y compactarContexto recibe 100 % texto", async () => {
    const msgUser = mensajeDe({ de: "persona", texto: "revisa la pagina" });
    const msgTool = mensajeDeResultado("c1", conImagenes(bien("Informe largo: " + "X".repeat(8_000)), [IMG_DEMO]));
    const notaFinal = delBucle("AVISO: te quedan 2 pasos de 10. Cierra ya.");

    const historial: MensajeDelHistorial[] = [
      { role: "system", content: "sys" },
      msgUser,
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "ver_pagina", arguments: '{"ruta":"index.html"}' } }],
      },
      msgTool,
      notaFinal,
    ];

    // 1. vistaParaElModelo devuelve siempre texto puro.
    const vista = vistaParaElModelo(historial, null);
    for (const m of vista) {
      expect(typeof m.content === "string" || m.content === null).toBe(true);
    }
    expect(tamano(vista)).toBeGreaterThan(8_000);

    // 2. proyectarImagenes fusiona la nota delBucle en un UNICO mensaje user (nunca dos user seguidos).
    const proyectada = proyectarImagenes(vista);
    expect(proyectada.conImagenes).toBe(true);
    expect(proyectada.mensajes).toHaveLength(vista.length);
    for (let i = 1; i < proyectada.mensajes.length; i++) {
      expect(proyectada.mensajes[i - 1]!.role === "user" && proyectada.mensajes[i]!.role === "user").toBe(false);
    }
    const ultimo = proyectada.mensajes.at(-1)!;
    expect(ultimo.role).toBe("user");
    expect(Array.isArray(ultimo.content)).toBe(true);
    if (ultimo.role === "user" && Array.isArray(ultimo.content)) {
      const bloqueTexto = ultimo.content[0];
      expect(bloqueTexto?.type).toBe("text");
      if (bloqueTexto?.type === "text") {
        expect(bloqueTexto.text).toContain("AVISO: te quedan 2 pasos de 10.");
        expect(bloqueTexto.text).toContain(MARCO_VISUAL_CAPTURAS);
      }
    }

    // Al despojar imagenes de ese mensaje fusionado, se recupera intacto el texto delBucle.
    const sinImg = quitarImagenesDeMensajes(proyectada.mensajes);
    expect(sinImg.quitadas).toBe(true);
    expect(sinImg.mensajes).toHaveLength(vista.length);
    expect(sinImg.mensajes.at(-1)).toEqual({ role: "user", content: notaFinal.content });

    // 3. compactarContexto nunca recibe arrays ni produce "[object Object]".
    let recibioArray = false;
    let textoResumenEnviado = "";
    const estadoCtx: EstadoDeContexto = {
      compactacion: null,
      ultimoUsoEntrada: null,
      contextoDescubierto: null,
      rechazosProactivos: 0,
      charsAlRechazarProactivo: null,
    };
    await compactarContexto({
      mensajes: historial,
      caja: {
        raiz: "/proyecto",
        leidos: new Map(),
        listaTocados: () => [],
        olvidarLeidosSalvo: () => {},
      },
      pedir: async (ms) => {
        for (const m of ms) {
          if (Array.isArray(m.content)) recibioArray = true;
        }
        textoResumenEnviado = JSON.stringify(ms);
        return { texto: "## Objetivo y restricciones del usuario\nRevisar.\n## Estado actual y siguiente paso concreto\nCerrar.", llamadas: [] };
      },
      contador: new Contador(),
      estado: estadoCtx,
      estadoEfimero: null,
      textoUsuario: "revisa la pagina",
      pasoActual: 2,
      vistaActual: vista,
      forzado: true,
      conPermiso: false,
      planActualLineas: [],
      sinVerificar: [],
      ultimaFallida: null,
      alEvento: () => {},
    });
    expect(recibioArray).toBe(false);
    expect(textoResumenEnviado).not.toContain("[object Object]");
    expect(textoResumenEnviado).not.toContain(IMG_DEMO.base64);
  });
});

describe("Fase 2: rechazaImagenes y degradacion limpia en crearPedir", () => {
  const servidores: http.Server[] = [];

  afterEach(async () => {
    while (servidores.length > 0) {
      const s = servidores.pop()!;
      await new Promise<void>((r) => s.close(() => r()));
    }
  });

  it("rechazaImagenes distingue rechazo de vision vs 400 de contexto lleno", () => {
    const errVision = new APIError(400, { message: "Model does not support image_url input" }, "Model does not support image_url input", new Headers());
    const errArray = new APIError(422, { message: "Invalid content: expected string, got array" }, "Invalid content: expected string, got array", new Headers());
    const errContexto = new APIError(
      400,
      { message: "This model's maximum context length is 32768 tokens and your request with image_url exceeds maximum context length" },
      "This model's maximum context length is 32768 tokens and your request with image_url exceeds maximum context length",
      new Headers(),
    );
    const err401 = new APIError(401, { message: "image_url unauthorized" }, "image_url unauthorized", new Headers());
    const errStreamMultimodal = new APIError(
      undefined,
      { message: "Received multimodal data but multimodal processing is not enabled." },
      "Received multimodal data but multimodal processing is not enabled.",
      new Headers(),
    );

    expect(rechazaImagenes(errVision)).toBe(true);
    expect(rechazaImagenes(errArray)).toBe(true);
    expect(rechazaImagenes(errStreamMultimodal)).toBe(true);
    expect(esContextoLleno(errContexto)).toBe(true);
    expect(rechazaImagenes(errContexto)).toBe(false);
    expect(rechazaImagenes(err401)).toBe(false);
  });

  it("ante 400 de vision, crearPedir reintenta una vez en solo texto eliminando el envoltorio de capturas y emite aviso", async () => {
    const cuerposRecibidos: Array<{ messages: Array<{ role: string; content: unknown }> }> = [];
    const servidor = http.createServer((req, res) => {
      const trozos: Buffer[] = [];
      req.on("data", (c: Buffer) => trozos.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(trozos).toString("utf8")) as {
          messages: Array<{ role: string; content: unknown }>;
        };
        cuerposRecibidos.push(body);
        const traeImagen = body.messages.some((m) => Array.isArray(m.content));
        if (traeImagen) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "This model does not support vision / image_url inputs." } }));
          return;
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.write(
          `data: ${JSON.stringify({ choices: [{ delta: { content: "Respondido solo con texto." }, finish_reason: "stop" }] })}\n\n`,
        );
        res.write("data: [DONE]\n\n");
        res.end();
      });
    });
    servidores.push(servidor);
    await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
    const addr = servidor.address();
    if (addr === null || typeof addr === "string") throw new Error("sin puerto");

    const pedir = crearPedir({
      apiKey: "test-key",
      modelo: "modelo-solo-texto",
      baseURL: `http://127.0.0.1:${addr.port}/v1`,
      reintentos: 0,
    });

    const toolConImg = mensajeDeResultado("c1", conImagenes(bien("Informe de pagina"), [IMG_DEMO]));
    const vista: Mensaje[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "revisa" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "ver_pagina", arguments: '{"ruta":"index.html"}' } }],
      },
      toolConImg,
    ];
    const proy = proyectarImagenes(vista);

    const eventos: Evento[] = [];
    const resp = await pedir(proy.mensajes, { paso: 1, alEvento: (e) => eventos.push(e) });

    expect(resp.texto).toBe("Respondido solo con texto.");
    // 1.a peticion llevo imagen y recibio 400; 2.a peticion reintento sin el envoltorio user huerfano.
    expect(cuerposRecibidos).toHaveLength(2);
    expect(cuerposRecibidos[0]!.messages.at(-1)?.role).toBe("user");
    expect(Array.isArray(cuerposRecibidos[0]!.messages.at(-1)?.content)).toBe(true);
    expect(cuerposRecibidos[1]!.messages.at(-1)?.role).toBe("tool");
    expect(cuerposRecibidos[1]!.messages.every((m) => !Array.isArray(m.content))).toBe(true);
    expect(eventos.some((e) => e.tipo === "aviso" && e.texto.includes("no acepta imagenes"))).toBe(true);

    // En la siguiente llamada del mismo `pedir`, ya ni intenta mandar imagenes (ahorra el 400).
    const resp2 = await pedir(proy.mensajes, { paso: 2, alEvento: (e) => eventos.push(e) });
    expect(resp2.texto).toBe("Respondido solo con texto.");
    expect(cuerposRecibidos).toHaveLength(3);
    expect(cuerposRecibidos[2]!.messages.at(-1)?.role).toBe("tool");
  });
});
