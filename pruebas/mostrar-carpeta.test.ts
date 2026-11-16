/**
 * «Mostrar en la carpeta» (usuario, 16-11-2026, el menu de la carpeta del
 * lateral como el de DeepSeek): la orden que abre la carpeta en el explorador
 * de cada sistema. Ninguna prueba abre un explorador de verdad: el de Windows se
 * mira por la orden, y el lanzador con `node`, que esta en todos.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { lanzarParaMostrar, ordenParaMostrar } from "../src/mostrar-carpeta.js";

describe("la orden de cada sistema", () => {
  const WINDOWS = { SystemRoot: "C:\\Windows" };

  it("en Windows, el Explorador con la ruta entre comillas y la linea tal cual: la coma no la parte", () => {
    expect(ordenParaMostrar("C:\\Users\\ana\\mis cosas,v2", "win32", WINDOWS)).toEqual({
      programa: "C:\\Windows\\explorer.exe",
      args: ['"C:\\Users\\ana\\mis cosas,v2"'],
      talCual: true,
    });
  });

  it("en Windows, la raiz de una unidad no acaba en `\\\"`: la comilla de cierre se leeria escapada", () => {
    expect(ordenParaMostrar("C:\\", "win32", WINDOWS).args).toEqual(['"C:\\."']);
    expect(ordenParaMostrar("\\\\servidor\\compartida\\", "win32", WINDOWS).args).toEqual(['"\\\\servidor\\compartida\\."']);
  });

  // Solo por su nombre, Windows lo buscaria antes en la carpeta actual (libuv):
  // un `explorer.exe` dejado en la carpeta desde la que se lanza la app se ejecutaria.
  it("en Windows, el Explorador por su ruta entera, la de `SystemRoot`, nunca solo por el nombre", () => {
    expect(ordenParaMostrar("C:\\x", "win32", { SystemRoot: "D:\\WINNT" }).programa).toBe("D:\\WINNT\\explorer.exe");
    expect(ordenParaMostrar("C:\\x", "win32", {}).programa).toBe("C:\\Windows\\explorer.exe");
  });

  it("en macOS `open` y en Linux `xdg-open`, con la ruta como un solo argumento y sin tocarla", () => {
    expect(ordenParaMostrar("/Users/ana/mis cosas", "darwin")).toEqual({ programa: "/usr/bin/open", args: ["/Users/ana/mis cosas"], talCual: false });
    expect(ordenParaMostrar("/home/ana/a,b $X", "linux")).toEqual({ programa: "xdg-open", args: ["/home/ana/a,b $X"], talCual: false });
  });
});

describe("lanzarla", () => {
  let base: string;

  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), "escuadron-mostrar-"));
  });

  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it("le llega la ruta entera como un argumento, y acaba en cuanto arranca", async () => {
    const salida = path.join(base, "argumentos.json");
    const carpeta = path.join(base, "mis cosas, $HOME y %PATH%");
    const guion = `require("fs").writeFileSync(${JSON.stringify(salida)}, JSON.stringify(process.argv.slice(1)))`;

    await lanzarParaMostrar({ programa: process.execPath, args: ["-e", guion, carpeta], talCual: false });
    for (let i = 0; i < 100; i++) {
      try {
        readFileSync(salida);
        break;
      } catch {
        await new Promise((listo) => setTimeout(listo, 50));
      }
    }

    expect(JSON.parse(readFileSync(salida, "utf8"))).toEqual([carpeta]);
  });

  it("un programa que no esta lanza, y se sabe por que", async () => {
    await expect(
      lanzarParaMostrar({ programa: path.join(base, "no-existe-el-explorador"), args: [base], talCual: false }),
    ).rejects.toMatchObject({ code: "ENOENT" });
  });
});
