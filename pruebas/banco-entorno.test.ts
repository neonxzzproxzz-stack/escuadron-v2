import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  MODELO_BANCO_POR_DEFECTO,
  URL_BANCO_POR_DEFECTO,
  comprobarModeloDelBanco,
  configuracionDelBanco,
} from "../banco/entorno.mjs";

const RAIZ = path.join(import.meta.dirname, "..");

describe("banco/entorno: configuracion compartida y preflight 404", () => {
  it("configuracionDelBanco devuelve el modelo y URL por defecto y respeta el entorno", () => {
    expect(configuracionDelBanco({})).toEqual({
      modelo: MODELO_BANCO_POR_DEFECTO,
      baseURL: URL_BANCO_POR_DEFECTO,
    });
    expect(
      configuracionDelBanco({
        ESCUADRON_MODELO: "otro/modelo",
        OPENAI_BASE_URL: "http://127.0.0.1:9999/v1",
      }),
    ).toEqual({
      modelo: "otro/modelo",
      baseURL: "http://127.0.0.1:9999/v1",
    });
  });

  it("comprobarModeloDelBanco ante 404 (false) devuelve error claro con modelo, 404 y ESCUADRON_MODELO", async () => {
    const comprobar = vi.fn(async () => false);
    const res = await comprobarModeloDelBanco({
      apiKey: "clave-de-prueba",
      baseURL: URL_BANCO_POR_DEFECTO,
      modelo: "nvidia/modelo-caido",
      comprobar,
      env: {},
    });
    expect(comprobar).toHaveBeenCalledOnce();
    expect(res.ok).toBe(false);
    expect(res.error).toContain("nvidia/modelo-caido");
    expect(res.error).toContain("404");
    expect(res.error).toContain("ESCUADRON_MODELO");
  });

  it("comprobarModeloDelBanco ante null (429/503/red) devuelve ok con aviso no bloqueante", async () => {
    const comprobar = vi.fn(async () => null);
    const res = await comprobarModeloDelBanco({
      apiKey: "clave-de-prueba",
      baseURL: URL_BANCO_POR_DEFECTO,
      modelo: MODELO_BANCO_POR_DEFECTO,
      comprobar,
      env: {},
    });
    expect(comprobar).toHaveBeenCalledOnce();
    expect(res.ok).toBe(true);
    expect(res.aviso).toBeTruthy();
    expect(res.aviso).toContain(MODELO_BANCO_POR_DEFECTO);
  });

  it("comprobarModeloDelBanco ante true devuelve ok sin aviso", async () => {
    const comprobar = vi.fn(async () => true);
    const res = await comprobarModeloDelBanco({
      apiKey: "clave-de-prueba",
      baseURL: URL_BANCO_POR_DEFECTO,
      modelo: MODELO_BANCO_POR_DEFECTO,
      comprobar,
      env: {},
    });
    expect(comprobar).toHaveBeenCalledOnce();
    expect(res).toEqual({ ok: true });
  });

  it("con ESCUADRON_SIN_PREFLIGHT=1 no llama al comprobador y devuelve ok", async () => {
    const comprobar = vi.fn(async () => false);
    const res = await comprobarModeloDelBanco({
      apiKey: "clave-de-prueba",
      baseURL: URL_BANCO_POR_DEFECTO,
      modelo: "nvidia/modelo-caido",
      comprobar,
      env: { ESCUADRON_SIN_PREFLIGHT: "1" },
    });
    expect(comprobar).not.toHaveBeenCalled();
    expect(res).toEqual({ ok: true });
  });

  it("medir.js y afinar.js importan banco/entorno.mjs y corren comprobarModeloDelBanco (afinar tras --ver/--olvidar)", () => {
    for (const archivo of ["medir.js", "afinar.js"]) {
      const fuente = readFileSync(path.join(RAIZ, archivo), "utf8");
      expect(fuente, archivo).toContain("./banco/entorno.mjs");
      expect(fuente, archivo).toContain("configuracionDelBanco");
      expect(fuente, archivo).toContain("comprobarModeloDelBanco");
      expect(fuente, archivo).not.toContain("nvidia/nemotron-3-ultra-550b-a55b");
    }
    const afinar = readFileSync(path.join(RAIZ, "afinar.js"), "utf8");
    const posVer = afinar.indexOf("if (values.ver)");
    const posOlvidar = afinar.indexOf("if (values.olvidar)");
    const posPreflight = afinar.indexOf("await comprobarModeloDelBanco");
    expect(posVer).toBeGreaterThan(0);
    expect(posOlvidar).toBeGreaterThan(posVer);
    expect(posPreflight).toBeGreaterThan(posOlvidar);
  });
});
