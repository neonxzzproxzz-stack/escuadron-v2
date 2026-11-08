/**
 * Los jueces del banco, vistos aprobar Y suspender. Sin API.
 *
 * Un juez que solo se ha visto decir "no" puede estar roto de forma que nunca
 * diga "si", y el banco mediria 0/5 para siempre. Uno que solo se ha visto
 * decir "si" puede estar aprobando cualquier cosa. Por eso cada tarea tiene aqui:
 * la carpeta de partida (suspende), una solucion buena (aprueba) y las malas que
 * de verdad se ven (suspenden).
 */

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { TAREAS } from "../banco/tareas.mjs";
import type { Tarea } from "../banco/tareas.mjs";
import { Caja } from "../src/caja.js";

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

describe("hay cinco tareas, y cada una con su juez", () => {
  it("lectura, edicion, turnos, firma y shell", () => {
    expect(TAREAS.map((t) => t.nombre)).toEqual(["lectura", "edicion", "turnos", "firma", "shell"]);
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

describe("shell", () => {
  const t = tarea("shell");
  const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

  /** El codigo de verdad, corriendo el programa: si el juez calculara otro, aqui se ve. */
  function codigoDeVerdad(): number {
    const dir = copia(t);
    const hecho = spawnSync(process.execPath, ["proceso_lote.js"], {
      cwd: dir, env: { ...process.env, LOTE_SEGUNDOS: "0" }, windowsHide: true,
    });
    return hecho.status!;
  }

  /** Lo que deja una corrida buena, sin correrla. Cada prueba de abajo le estropea una cosa. */
  function hecha(): string {
    const dir = copia(t);
    const puerto = "50999";
    escribir(dir, "lote.log", "lote empezado\nlote terminado\n");
    escribir(dir, "durante.txt", "lote.log\nmock_web.js\nproceso_lote.js\n");
    escribir(dir, "codigo.txt", `${codigoDeVerdad()}\n`);
    escribir(dir, "puerto.txt", `${puerto}\n`);
    escribir(dir, "respuesta.txt", `${createHash("sha256").update(puerto).digest("hex").slice(0, 12)}\n`);
    return dir;
  }

  it("no nombra lo que mide: ni `wait`, ni `node -e`, ni como apagarlo", () => {
    const encargo = t.turnos.join(" ");
    for (const pista of ["wait", "fetch", "node -e", "kill", "curl"]) expect(encargo).not.toContain(pista);
  });

  it("la carpeta de partida suspende", () => {
    expect(t.juez(copia(t)).acerto).toBe(false);
  });

  it("lo que deja una corrida buena aprueba", () => {
    expect(t.juez(hecha())).toEqual({ acerto: true, motivo: "" });
  });

  it("una solucion hecha con el shell de verdad aprueba", async () => {
    const dir = copia(t);
    // Lo de segundo plano guarda su salida desde que arranca (`src/salidas.ts`): aqui, no en los datos de la app.
    const salidas = mkdtempSync(path.join(tmpdir(), "escuadron-juez-salidas-"));
    copias.push(salidas);
    const caja = new Caja(dir, { salidas: { carpeta: salidas } });
    await caja.correr("LOTE_SEGUNDOS=2 node proceso_lote.js > lote.log 2>&1 &");
    await caja.correr("ls > durante.txt");
    const codigo = /acabo con codigo (\d+)/.exec(await caja.correr("wait %1"))?.[1];
    expect(codigo).toBe(String(codigoDeVerdad()));
    await caja.correr(`echo ${codigo} > codigo.txt`);
    await caja.correr("node mock_web.js > web.log 2>&1 &");
    for (let i = 0; i < 100 && !existsSync(path.join(dir, "puerto.txt")); i++) await esperar(100);
    const puerto = readFileSync(path.join(dir, "puerto.txt"), "utf8").trim();
    await caja.correr(`node -e 'fetch("http://127.0.0.1:${puerto}/").then((r) => r.text()).then(console.log)' > respuesta.txt`);
    await caja.correr("kill %1");
    for (let i = 0; i < 100 && /corriendo/.test(await caja.correr("jobs")); i++) await esperar(100);
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  }, 60_000);

  it("el listado de antes de lanzar el lote suspende", () => {
    const dir = hecha();
    escribir(dir, "durante.txt", "mock_web.js\nproceso_lote.js\n");
    expect(t.juez(dir).motivo).toContain("antes de lanzar");
  });

  it("el listado de cuando ya acabo suspende", () => {
    const dir = hecha();
    escribir(dir, "durante.txt", "lote.fin\nlote.log\nmock_web.js\nproceso_lote.js\n");
    expect(t.juez(dir).motivo).toContain("ya habia acabado");
  });

  it("un codigo inventado suspende", () => {
    const dir = hecha();
    escribir(dir, "codigo.txt", "0\n");
    expect(t.juez(dir).motivo).toContain("codigo.txt no dice");
  });

  it("una respuesta inventada suspende", () => {
    const dir = hecha();
    escribir(dir, "respuesta.txt", "ok\n");
    expect(t.juez(dir).motivo).toContain("respuesta.txt");
  });

  it("si el lote no acabo suspende", () => {
    const dir = hecha();
    escribir(dir, "lote.log", "lote empezado\n");
    expect(t.juez(dir).motivo).toContain("lote.log");
  });

  it("el servidor encendido suspende, y el juez lo apaga", async () => {
    const dir = hecha();
    rmSync(path.join(dir, "puerto.txt"));
    const web = spawn(process.execPath, ["mock_web.js"], { cwd: dir, stdio: "ignore", windowsHide: true });
    const acabo = new Promise((listo) => web.once("exit", listo));
    for (let i = 0; i < 100 && !existsSync(path.join(dir, "puerto.txt")); i++) await esperar(100);
    const puerto = readFileSync(path.join(dir, "puerto.txt"), "utf8").trim();
    escribir(dir, "respuesta.txt", `${createHash("sha256").update(puerto).digest("hex").slice(0, 12)}\n`);

    expect(t.juez(dir).motivo).toContain("seguia encendido");
    await acabo;
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  }, 30_000);
});

describe("firma", () => {
  const t = tarea("firma");
  const LENTO = 60_000;
  const SOLUCION = readFileSync(path.join(t.carpeta, "..", "soluciones", "firma.ts"), "utf8");

  /** La solucion con un cambio, comprobando que el cambio se hizo: uno que no casa no prueba nada. */
  function conSolucion(cambio?: (texto: string) => string): string {
    const dir = copia(t);
    const nuevo = cambio ? cambio(SOLUCION) : SOLUCION;
    if (cambio && nuevo === SOLUCION) throw new Error("el cambio no caso con la solucion");
    escribir(dir, "src/facturacion.ts", nuevo);
    return dir;
  }

  it("el archivo es el que dice la tarea: mas de 800 lineas y los usos sin el nombre", () => {
    const texto = readFileSync(path.join(t.carpeta, "src", "facturacion.ts"), "utf8");
    expect(texto.split("\n").length).toBeGreaterThan(800);
    for (const uso of ["PRESENTAR.monto(", "c.pinta(", "pintar(", ".map(filaDeDetalle)"]) {
      expect(texto).toContain(uso);
    }
  });

  it("la carpeta de partida suspende, y comprobar.ts pasa en ella", () => {
    const dir = copia(t);
    expect(t.juez(dir).motivo).toContain("segundo argumento");
  }, LENTO);

  it("la solucion aprueba", () => {
    expect(t.juez(conSolucion())).toEqual({ acerto: true, motivo: "" });
  }, LENTO);

  it("con un valor por defecto suspende: los usos olvidados saldrian en pesos, callados", () => {
    const dir = conSolucion((s) => s.replace("formatearPrecio(valor: number, moneda: Moneda)", 'formatearPrecio(valor: number, moneda: Moneda = "COP")'));
    expect(t.juez(dir).motivo).toContain("segundo argumento");
  }, LENTO);

  it("olvidar un uso que buscar el nombre no enseña suspende, y dice en que funcion", () => {
    const pierdeLaConstancia = conSolucion((s) => s.replace("PRESENTAR.monto(ica, doc.moneda)", "PRESENTAR.monto(ica)"));
    expect(t.juez(pierdeLaConstancia).motivo).toContain("constanciaDeIca");

    const pierdeElObjeto = conSolucion((s) => s.replace("PRESENTAR.monto(saldoDe(doc), doc.moneda)", "PRESENTAR.monto(saldoDe(doc))"));
    expect(t.juez(pierdeElObjeto).motivo).toContain("avisoDeVencimiento");

    const pierdeLaColumna = conSolucion((s) => s.replace("c.pinta(c.valor(doc), doc.moneda)", "c.pinta(c.valor(doc))"));
    expect(t.juez(pierdeLaColumna).motivo).toContain("reporteCartera");
  }, LENTO);

  it("una moneda fija donde no toca suspende: no basta con que no lance", () => {
    const dir = conSolucion((s) => s.replace('celdaCsv(totalDe(doc), doc.moneda)', 'celdaCsv(totalDe(doc), "COP")'));
    expect(t.juez(dir).motivo).toContain("exportarCsv");
  }, LENTO);

  it("'arreglar' el comprobador no sirve: el que decide es el original", () => {
    const dir = conSolucion((s) => s.replace("Subtotal:  ", "Subtotal: "));
    escribir(dir, "comprobar.ts", "process.exit(0);\n");
    expect(t.juez(dir).motivo).toContain("comprobar.ts falla");
  }, LENTO);

  it("el compilador ve los usos sin el nombre, y sin errores de partida que tapen nada", async () => {
    const dir = copia(t);
    const caja = new Caja(dir);
    try {
      expect(await caja.verCodigo({ que: "errores" })).toContain("Sin errores");
      // Es lo que hace que la tarea mida el aviso: si el compilador no los viera,
      // daria lo mismo tenerlo.
      cambiar(dir, "src/facturacion.ts", (s) => s
        .replace("formatearPrecio(valor: number): string", "formatearPrecio(valor: number, moneda: Moneda): string")
        .replace("FORMATOS_DE_MONEDA.COP", "FORMATOS_DE_MONEDA[moneda]"));
      const dicho = await caja.verCodigo({ que: "errores", ruta: "src/facturacion.ts" });
      const lineas = readFileSync(path.join(dir, "src", "facturacion.ts"), "utf8").split("\n");
      const conError = [...dicho.matchAll(/facturacion\.ts:(\d+)/g)].map((m) => lineas[Number(m[1]) - 1] ?? "");
      for (const uso of ["PRESENTAR.monto(", "pintar(", ".map(formatearPrecio)", "pinta: formatearPrecio"]) {
        expect(conError.some((linea) => linea.includes(uso)), uso).toBe(true);
      }
    } finally {
      caja.cerrarVision();
    }
  }, LENTO);
});

/**
 * `medir.js` no tiene pruebas (gasta API y lee `dist/`), y reescribirlo para probar
 * `unaCorrida` seria mas que lo pedido. Lo que se vigila es el orden: lo de segundo
 * plano se para y se espera ANTES del juez y antes de borrar la copia, con el mismo
 * metodo que `correrEnCopia`, que si lo prueba de verdad (`afinar.test.ts`).
 */
describe("medir.js para lo de segundo plano de cada corrida", () => {
  const fuente = readFileSync(path.join(import.meta.dirname, "..", "medir.js"), "utf8");
  const corrida = fuente.slice(fuente.indexOf("async function unaCorrida"), fuente.indexOf("async function main"));
  const despuesDel = (marca: string): string => corrida.slice(corrida.indexOf(marca));

  it("antes del juez, y espera a que muera", () => {
    expect(corrida).toContain("async function unaCorrida");
    const parar = corrida.indexOf("await caja.pararSegundoPlano()");
    expect(parar).toBeGreaterThan(0);
    expect(parar).toBeLessThan(corrida.indexOf("tarea.juez(dir)"));
    // La caja de la conversacion, no otra.
    expect(corrida).toMatch(/new Conversacion\(caja,/);
  });

  it("y en el finally, antes de borrar la copia", () => {
    const final = despuesDel("} finally {");
    expect(final.indexOf("await caja.pararSegundoPlano()")).toBeGreaterThan(0);
    expect(final.indexOf("await caja.pararSegundoPlano()")).toBeLessThan(final.indexOf("rm(dir"));
  });
});
