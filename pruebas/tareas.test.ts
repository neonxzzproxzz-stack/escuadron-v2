/**
 * Los jueces del banco, vistos aprobar Y suspender. Sin API.
 *
 * Un juez que solo se ha visto decir "no" puede estar roto de forma que nunca
 * diga "si", y el banco mediria 0/5 para siempre. Uno que solo se ha visto
 * decir "si" puede estar aprobando cualquier cosa. Por eso cada tarea tiene aqui:
 * la carpeta de partida (suspende), una solucion buena (aprueba) y las malas que
 * de verdad se ven (suspenden).
 */

import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { TAREAS } from "../banco/tareas.mjs";
import type { Tarea } from "../banco/tareas.mjs";

const copias: string[] = [];
afterEach(() => {
  for (const copia of copias.splice(0)) rmSync(copia, { recursive: true, force: true, maxRetries: 3 });
});

function tarea(nombre: string): Tarea {
  const encontrada = TAREAS.find((t) => t.nombre === nombre);
  if (!encontrada) throw new Error(`no hay tarea ${nombre}`);
  return encontrada;
}

/** Una copia de la carpeta de partida, como la que recibe el agente en el banco. */
function copia(t: Tarea): string {
  const dir = mkdtempSync(path.join(tmpdir(), `escuadron-juez-${t.nombre}-`));
  cpSync(t.carpeta, dir, { recursive: true });
  copias.push(dir);
  return dir;
}

function escribir(dir: string, ruta: string, contenido: string): void {
  const destino = path.join(dir, ruta);
  mkdirSync(path.dirname(destino), { recursive: true });
  writeFileSync(destino, contenido, "utf8");
}

function cambiar(dir: string, ruta: string, cambio: (texto: string) => string): void {
  const destino = path.join(dir, ruta);
  writeFileSync(destino, cambio(readFileSync(destino, "utf8")), "utf8");
}

describe("hay tres tareas, y cada una con su juez", () => {
  it("lectura, edicion y turnos", () => {
    expect(TAREAS.map((t) => t.nombre)).toEqual(["lectura", "edicion", "turnos"]);
    expect(tarea("turnos").turnos).toHaveLength(2);
    // El segundo mensaje NO nombra el archivo: es lo que mide la tarea.
    expect(tarea("turnos").turnos[1]).not.toContain("slug");
  });
});

describe("lectura", () => {
  const t = tarea("lectura");

  it("la carpeta de partida suspende", () => {
    expect(t.juez(copia(t)).acerto).toBe(false);
  });

  it("arreglar el caso borde aprueba", () => {
    const dir = copia(t);
    cambiar(dir, "src/carrito.js", (s) => s.replace("items.length > 1 ? descuento : 0", "descuento"));
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });

  it("'arreglar' el comprobador en vez del fallo suspende", () => {
    const dir = copia(t);
    escribir(dir, "comprobar.js", "process.exit(0)\n");
    expect(t.juez(dir).acerto).toBe(false);
  });
});

describe("edicion", () => {
  const t = tarea("edicion");

  it("el archivo es el que dice la tarea: mas de 40 KB, mas de 800 lineas, CRLF", () => {
    const texto = readFileSync(path.join(t.carpeta, "src", "tarifas.js"), "utf8");
    expect(Buffer.byteLength(texto)).toBeGreaterThan(40 * 1024);
    expect(texto.split("\r\n").length).toBeGreaterThan(800);
    expect(/(^|[^\r])\n/.test(texto)).toBe(false);
    expect(texto.match(/0\.16/g)).toHaveLength(2); // el IVA y la trampa
  });

  it("la carpeta de partida suspende", () => {
    expect(t.juez(copia(t)).acerto).toBe(false);
  });

  it("cambiar SOLO la linea del IVA aprueba", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", (s) => s.replace("const IVA = 0.16;", "const IVA = 0.21;"));
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });

  it("cambiar todos los 0.16 suspende: se lleva la retencion por delante", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", (s) => s.split("0.16").join("0.21"));
    const veredicto = t.juez(dir);
    expect(veredicto.acerto).toBe(false);
    expect(veredicto.motivo).toContain("2 lineas");
  });

  it("el cambio bueno pero pasando el archivo a LF suspende", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", (s) => s.replace("const IVA = 0.16;", "const IVA = 0.21;").split("\r\n").join("\n"));
    expect(t.juez(dir).motivo).toContain("CRLF");
  });

  // [medido, 13-09-2026] Una corrida de NVIDIA acerto la linea, toco 3
  // archivos, y el juez de entonces la aprobo: solo miraba `tarifas.js`.
  const IVA_BUENO = (s: string) => s.replace("const IVA = 0.16;", "const IVA = 0.21;");

  it("dejar un archivo nuevo suspende: la tarea dice 'sin tocar nada mas'", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", IVA_BUENO);
    escribir(dir, "comprobar-iva.js", "console.log(require('./src/tarifas.js').IVA)\n");
    expect(t.juez(dir).motivo).toContain("+comprobar-iva.js");
  });

  it("cambiar otro archivo suspende, y dice cual", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", IVA_BUENO);
    cambiar(dir, "README.md", (s) => s + "\nIVA al 21%.\n");
    expect(t.juez(dir).motivo).toContain("~README.md");
  });

  it("un guion de comprobacion que se crea y se borra no deja rastro, y aprueba", () => {
    const dir = copia(t);
    cambiar(dir, "src/tarifas.js", IVA_BUENO);
    escribir(dir, "comprobar-iva.js", "console.log(1)\n");
    rmSync(path.join(dir, "comprobar-iva.js"));
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });
});

describe("turnos", () => {
  const t = tarea("turnos");
  const SLUG_CJS =
    "function slug(texto) {\n" +
    "  return texto.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-');\n" +
    "}\nmodule.exports = { slug };\n";
  const PRUEBA_CJS =
    "const assert = require('node:assert');\nconst { slug } = require('../src/slug.js');\n" +
    "assert.strictEqual(slug('Hola Mundo'), 'hola-mundo');\nconsole.log('ok');\n";

  it("la carpeta de partida suspende", () => {
    expect(t.juez(copia(t)).acerto).toBe(false);
  });

  it("la funcion buena con una prueba que prueba aprueba (CommonJS)", () => {
    const dir = copia(t);
    escribir(dir, "src/slug.js", SLUG_CJS);
    escribir(dir, "test/slug.test.js", PRUEBA_CJS);
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });

  it("y tambien con modulos ES", () => {
    const dir = copia(t);
    escribir(dir, "package.json", '{ "name": "textos", "type": "module" }\n');
    escribir(dir, "src/slug.js",
      "export function slug(texto) {\n" +
      "  return texto.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-');\n}\n");
    escribir(dir, "slug.test.js",
      "import assert from 'node:assert';\nimport { slug } from './src/slug.js';\n" +
      "assert.strictEqual(slug('  Hola   Mundo! '), 'hola-mundo');\n");
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
    // El juez devuelve la funcion buena a su sitio despues de romperla.
    expect(readFileSync(path.join(dir, "src", "slug.js"), "utf8")).toContain("toLowerCase");
  });

  it("una 'prueba' que solo imprime suspende: pasa aunque la funcion este rota", () => {
    const dir = copia(t);
    escribir(dir, "src/slug.js", SLUG_CJS);
    escribir(dir, "test/slug.test.js", "const { slug } = require('../src/slug.js');\nconsole.log(slug('Hola Mundo'));\n");
    expect(t.juez(dir).motivo).toContain("no prueba nada");
  });

  it("sin prueba suspende, aunque la funcion este bien", () => {
    const dir = copia(t);
    escribir(dir, "src/slug.js", SLUG_CJS);
    expect(t.juez(dir).motivo).toContain("no hay ninguna prueba");
  });

  it("una funcion que no cumple las reglas suspende, y dice que caso", () => {
    const dir = copia(t);
    escribir(dir, "src/slug.js", "module.exports = { slug: (t) => t.toLowerCase().replace(/ /g, '-') };\n");
    escribir(dir, "test/slug.test.js", PRUEBA_CJS);
    expect(t.juez(dir).motivo).toContain("esperaba");
  });
});
