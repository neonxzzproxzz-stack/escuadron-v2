/**
 * Pruebas unitarias del micro-servidor estatico confinado (`src/navegador/servidor-estatico.ts`).
 * Valida confinamiento a `caja.raiz`, symlinks/junctions, `.git/`, secretos,
 * reglas `deny` (`ver_pagina` y `leer_archivo`), MIME `.mjs`, `Cache-Control: no-store`
 * y fallback seguro de subcarpeta de build (`dist/index.html`).
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { arrancarServidorEstatico, type ServidorEstatico } from "../src/navegador/servidor-estatico.js";

function pedirCrudo(
  origen: string,
  rutaCruda: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; cuerpo: string }> {
  const { hostname, port } = new URL(origen);
  return new Promise((resolver, rechazar) => {
    const req = http.request({ hostname, port: Number(port), path: rutaCruda, method: "GET" }, (res) => {
      const trozos: Buffer[] = [];
      res.on("data", (c: Buffer) => trozos.push(c));
      res.on("end", () =>
        resolver({
          status: res.statusCode ?? 0,
          headers: res.headers,
          cuerpo: Buffer.concat(trozos).toString("utf8"),
        }),
      );
    });
    req.on("error", rechazar);
    req.end();
  });
}

describe("servidor-estatico: confinamiento, MIME y seguridad", () => {
  let raiz: string;
  let fuera: string;
  const servidores: ServidorEstatico[] = [];

  beforeEach(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "escuadron-estatico-"));
    fuera = mkdtempSync(path.join(tmpdir(), "escuadron-fuera-"));
    writeFileSync(path.join(raiz, "index.html"), "<!doctype html><title>Hola</title><script type='module' src='/app.mjs'></script>");
    writeFileSync(path.join(raiz, "app.mjs"), "export const x = 1;\n");
    writeFileSync(path.join(raiz, ".env"), "OPENAI_API_KEY=secreto123\n");
    mkdirSync(path.join(raiz, ".git"), { recursive: true });
    writeFileSync(path.join(raiz, ".git", "HEAD"), "ref: refs/heads/master\n");
    mkdirSync(path.join(raiz, "sub"), { recursive: true });
    writeFileSync(path.join(raiz, "sub", "privado.txt"), "top-secret\n");
    writeFileSync(path.join(fuera, "ajeno.txt"), "NO DEBE SERVIRSE\n");
  });

  afterEach(async () => {
    while (servidores.length > 0) {
      await servidores.pop()!.cerrar();
    }
    rmSync(raiz, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
  });

  it("sirve HTML y .mjs con MIME exacto y Cache-Control: no-store", async () => {
    const srv = await arrancarServidorEstatico({ raiz, rutaInicial: "index.html" });
    servidores.push(srv);

    const html = await pedirCrudo(srv.origen, "/index.html");
    expect(html.status).toBe(200);
    expect(html.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(html.headers["cache-control"]).toBe("no-store");
    expect(html.cuerpo).toContain("<title>Hola</title>");

    const mjs = await pedirCrudo(srv.origen, "/app.mjs");
    expect(mjs.status).toBe(200);
    expect(mjs.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    expect(mjs.headers["cache-control"]).toBe("no-store");
    expect(mjs.cuerpo).toContain("export const x = 1");
  });

  it("bloquea .., %2e%2e, .git/, .env/secretos y listado de directorios", async () => {
    const srv = await arrancarServidorEstatico({ raiz, rutaInicial: "index.html" });
    servidores.push(srv);

    expect((await pedirCrudo(srv.origen, "/../ajeno.txt")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/..%2Fajeno.txt")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/%2e%2e/ajeno.txt")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/.git/HEAD")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/.env")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/sub")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/")).status).toBe(403);

    await expect(arrancarServidorEstatico({ raiz, rutaInicial: "../ajeno.txt" })).rejects.toThrow();
    await expect(arrancarServidorEstatico({ raiz, rutaInicial: ".env" })).rejects.toThrow();
    await expect(arrancarServidorEstatico({ raiz, rutaInicial: ".git/HEAD" })).rejects.toThrow();
    await expect(arrancarServidorEstatico({ raiz, rutaInicial: path.join(raiz, "index.html") })).rejects.toThrow();
  });

  it("bloquea symlinks/junctions que escapen de caja.raiz", async () => {
    const enlaceCarpeta = path.join(raiz, "escape-dir");
    const tipo = process.platform === "win32" ? "junction" : "dir";
    symlinkSync(fuera, enlaceCarpeta, tipo);

    const srv = await arrancarServidorEstatico({ raiz, rutaInicial: "index.html" });
    servidores.push(srv);

    const res = await pedirCrudo(srv.origen, "/escape-dir/ajeno.txt");
    expect(res.status).toBe(403);
    expect(res.cuerpo).not.toContain("NO DEBE SERVIRSE");
    await expect(arrancarServidorEstatico({ raiz, rutaInicial: "escape-dir/ajeno.txt" })).rejects.toThrow();
  });

  it("obedece reglas deny de escuadron.json tanto en ver_pagina como en leer_archivo", async () => {
    writeFileSync(
      path.join(raiz, "escuadron.json"),
      JSON.stringify({
        permisos: {
          deny: ["leer_archivo(sub/*)", "ver_pagina(bloqueado.html)"],
        },
      }),
    );
    writeFileSync(path.join(raiz, "bloqueado.html"), "<h1>No</h1>");

    const srv = await arrancarServidorEstatico({ raiz, rutaInicial: "index.html" });
    servidores.push(srv);

    expect((await pedirCrudo(srv.origen, "/sub/privado.txt")).status).toBe(403);
    expect((await pedirCrudo(srv.origen, "/bloqueado.html")).status).toBe(403);
    await expect(arrancarServidorEstatico({ raiz, rutaInicial: "bloqueado.html" })).rejects.toThrow();
  });

  it("resuelve rutas absolutas /assets/... desde la subcarpeta de build cuando no existen en la raiz", async () => {
    mkdirSync(path.join(raiz, "dist", "assets"), { recursive: true });
    writeFileSync(path.join(raiz, "dist", "index.html"), "<script type='module' src='/assets/main.mjs'></script>");
    writeFileSync(path.join(raiz, "dist", "assets", "main.mjs"), "console.log('ok');\n");
    writeFileSync(path.join(raiz, "dist", ".env"), "SECRET=1\n");

    const srv = await arrancarServidorEstatico({ raiz, rutaInicial: "dist/index.html" });
    servidores.push(srv);
    expect(srv.usoFallbackSubcarpeta()).toBe(false);

    const asset = await pedirCrudo(srv.origen, "/assets/main.mjs");
    expect(asset.status).toBe(200);
    expect(asset.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    expect(srv.usoFallbackSubcarpeta()).toBe(true);

    // El fallback nunca abre secretos ni rutas prohibidas dentro de la subcarpeta.
    expect((await pedirCrudo(srv.origen, "/.env")).status).toBe(403);
  });
});
