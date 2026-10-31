/**
 * La comprobacion de antes de las pruebas: que `node_modules` sea el que pide
 * `package-lock.json`. Con carpetas de mentira, y una vez contra este repo.
 */

import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const GUION = path.join(REPO, "pruebas", "dependencias.mjs");

const limpiar: string[] = [];
afterEach(() => {
  while (limpiar.length) rmSync(limpiar.pop()!, { recursive: true, force: true });
});

type Entrada = { version: string; optional?: boolean; devOptional?: boolean };

/** Una carpeta con su lock y lo que hay instalado de verdad. */
function carpeta(lock: Record<string, Entrada>, instalado: Record<string, string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "escuadron-dependencias-"));
  limpiar.push(dir);
  const paquetes: Record<string, unknown> = { "": { name: "x", version: "0.0.0" } };
  for (const [nombre, entrada] of Object.entries(lock)) paquetes[`node_modules/${nombre}`] = entrada;
  writeFileSync(path.join(dir, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages: paquetes }));
  for (const [nombre, version] of Object.entries(instalado)) {
    const donde = path.join(dir, "node_modules", ...nombre.split("/"));
    mkdirSync(donde, { recursive: true });
    writeFileSync(path.join(donde, "package.json"), JSON.stringify({ name: nombre, version }));
  }
  return dir;
}

function comprobar(dir: string): { codigo: number | null; salida: string } {
  const hecho = spawnSync(process.execPath, [GUION, dir], { encoding: "utf8" });
  return { codigo: hecho.status, salida: `${hecho.stdout}${hecho.stderr}` };
}

describe("node_modules tiene que ser el del package-lock.json", () => {
  it("si coincide, sigue sin decir nada", () => {
    const dir = carpeta({ zod: { version: "4.6.7" }, "@vitest/mocker": { version: "5.0.5" } }, { zod: "4.6.7", "@vitest/mocker": "5.0.5" });
    expect(comprobar(dir)).toEqual({ codigo: 0, salida: "" });
  });

  it("una version vieja lo para, dice cual y que hacer", () => {
    // [medido por el usuario, 31-10] tras fusionar, `RUN v5.0.0` con el lock pidiendo 5.0.5.
    const dir = carpeta({ vitest: { version: "5.0.5" }, zod: { version: "4.6.7" } }, { vitest: "5.0.0", zod: "4.6.7" });
    const { codigo, salida } = comprobar(dir);
    expect(codigo).toBe(1);
    expect(salida).toContain("vitest: 5.0.0 instalada, pide 5.0.5");
    expect(salida).not.toContain("zod");
    expect(salida).toContain("npm.cmd ci");
  });

  it("lo que falta lo para; lo opcional que falta, no (los binarios de otra plataforma)", () => {
    const falta = carpeta({ zod: { version: "4.6.7" } }, {});
    expect(comprobar(falta).codigo).toBe(1);
    expect(comprobar(falta).salida).toContain("zod: falta");
    const opcional = carpeta(
      { "@rolldown/binding-win32-x64-msvc": { version: "1.2.16", optional: true }, otra: { version: "1.0.0", devOptional: true } },
      {},
    );
    expect(comprobar(opcional)).toEqual({ codigo: 0, salida: "" });
  });

  it("este repo, tal como esta instalado, pasa", () => {
    expect(comprobar(REPO)).toEqual({ codigo: 0, salida: "" });
  });
});
