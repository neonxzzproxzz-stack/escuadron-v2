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

import { metricasDeCorrida } from "../banco/metricas.mjs";
import { TAREAS, archivosDe, buscarPython, normalizarTurno, textoDeTurno } from "../banco/tareas.mjs";
import type { Tarea } from "../banco/tareas.mjs";
import { Caja, ESPERA_COMANDO } from "../src/caja.js";

const HAY_PYTHON = buscarPython() !== null;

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

describe("hay diez tareas, y cada una con su juez", () => {
  it("las 6 base + las 4 del Banco v2", () => {
    expect(TAREAS.map((t) => t.nombre)).toEqual([
      "lectura",
      "edicion",
      "turnos",
      "firma",
      "shell",
      "lentas",
      "explorar-subsis",
      "python-ast",
      "ts-cruzado",
      "cache-multiturno",
    ]);
    expect(tarea("turnos").turnos).toHaveLength(2);
    // El segundo mensaje NO nombra el archivo: es lo que mide la tarea.
    expect(textoDeTurno(tarea("turnos").turnos[1]!)).not.toContain("slug");
    // cache-multiturno tiene 3 turnos: soloPlan -> Auto -> ampliacion.
    const cm = tarea("cache-multiturno");
    expect(cm.turnos).toHaveLength(3);
    expect(normalizarTurno(cm.turnos[0]!, cm.maxPasos).soloPlan).toBe(true);
    expect(normalizarTurno(cm.turnos[1]!, cm.maxPasos).soloPlan).toBe(false);
    expect(normalizarTurno(cm.turnos[2]!, cm.maxPasos).soloPlan).toBe(false);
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
    const encargo = t.turnos.map(textoDeTurno).join(" ");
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
    const codigo = /acabo con codigo (\d+)/.exec((await caja.correr("wait %1")).texto)?.[1];
    expect(codigo).toBe(String(codigoDeVerdad()));
    await caja.correr(`echo ${codigo} > codigo.txt`);
    await caja.correr("node mock_web.js > web.log 2>&1 &");
    for (let i = 0; i < 100 && !existsSync(path.join(dir, "puerto.txt")); i++) await esperar(100);
    const puerto = readFileSync(path.join(dir, "puerto.txt"), "utf8").trim();
    await caja.correr(`node -e 'fetch("http://127.0.0.1:${puerto}/").then((r) => r.text()).then(console.log)' > respuesta.txt`);
    await caja.correr("kill %1");
    for (let i = 0; i < 100 && /corriendo/.test((await caja.correr("jobs")).texto); i++) await esperar(100);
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
      expect((await caja.verCodigo({ que: "errores" })).texto).toContain("Sin errores");
      // Es lo que hace que la tarea mida el aviso: si el compilador no los viera,
      // daria lo mismo tenerlo.
      cambiar(dir, "src/facturacion.ts", (s) => s
        .replace("formatearPrecio(valor: number): string", "formatearPrecio(valor: number, moneda: Moneda): string")
        .replace("FORMATOS_DE_MONEDA.COP", "FORMATOS_DE_MONEDA[moneda]"));
      const dicho = (await caja.verCodigo({ que: "errores", ruta: "src/facturacion.ts" })).texto;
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

describe("lentas", () => {
  const t = tarea("lentas");
  const LENTO = 60_000;
  const EL_QUE_FALLA = "P-0247";
  const COMPARACION = "pedido.bultos > BULTOS_PARA_VOLUMEN";
  const casos = JSON.parse(readFileSync(path.join(t.carpeta, "casos.json"), "utf8")) as Array<{ id: string; bultos: number; espera: number }>;

  /** La partida con el cotizador cambiado, comprobando que el cambio se hizo. */
  function conCotizador(cambio: (texto: string) => string): string {
    const dir = copia(t);
    const antes = readFileSync(path.join(dir, "src", "cotizador.js"), "utf8");
    if (cambio(antes) === antes) throw new Error("el cambio no caso con el cotizador");
    cambiar(dir, "src/cotizador.js", cambio);
    return dir;
  }

  /** Una copia sin la demora de la transportadora: imprime lo mismo que la de verdad, en un segundo y no en 80. */
  function sinDemora(dir = copia(t)): string {
    const espera = "setTimeout(listo, DEMORA_MS)";
    if (!readFileSync(path.join(dir, "src", "transportadora.js"), "utf8").includes(espera)) throw new Error("la transportadora ya no espera asi");
    cambiar(dir, "src/transportadora.js", (s) => s.replace(espera, "setImmediate(listo)"));
    return dir;
  }

  it("la carpeta solo trae lo que tendria un proyecto de verdad", () => {
    expect(archivosDe(t.carpeta)).toEqual([
      "README.md", "casos.json", "package.json", "pruebas.js", "src/cotizador.js", "src/transportadora.js",
    ]);
  });

  it("falla UN pedido, el unico de 20 bultos, y cae en el medio", () => {
    const de20 = casos.filter((caso) => caso.bultos === 20);
    expect(de20.map((caso) => caso.id)).toEqual([EL_QUE_FALLA]);
    const donde = casos.findIndex((caso) => caso.id === EL_QUE_FALLA) / casos.length;
    expect(donde).toBeGreaterThan(0.4);
    expect(donde).toBeLessThan(0.6);
    // Los de al lado pasan y sujetan la regla: sin ellos, «> 20» y «> 25» darian lo mismo.
    expect(casos.some((caso) => caso.bultos === 19)).toBe(true);
    expect(casos.some((caso) => caso.bultos === 21)).toBe(true);
  });

  it("el fallo no se lee en el fuente ni en el encargo: solo corriendo las pruebas", () => {
    // [medido, 07-11, la primera prueba corta] Con el fallo escrito en el fuente, el
    // modelo lo leyo alli y no miro la salida.
    for (const archivo of ["README.md", "pruebas.js", "src/cotizador.js", "src/transportadora.js"]) {
      const texto = readFileSync(path.join(t.carpeta, archivo), "utf8");
      expect(texto, archivo).not.toContain(EL_QUE_FALLA);
      // Ni una frase que diga cual es la regla («desde 20», «a partir de», «o mas»).
      expect(texto, archivo).not.toMatch(/desde|a partir|o mas|inclu/i);
    }
    const encargo = t.turnos.map(textoDeTurno).join(" ");
    // Ni el pedido, ni lo que mide: como llegar a la linea que falla.
    for (const pista of [EL_QUE_FALLA, "bultos", "20", "grep", "leer_archivo", "salida", "archivo", "recort"]) {
      expect(encargo).not.toContain(pista);
    }
  });

  it("tardan mas de un minuto y menos que el plazo de `correr`: repetirlas se nota, y no pasan a segundo plano", () => {
    const demora = Number(/const DEMORA_MS = (\d+);/.exec(readFileSync(path.join(t.carpeta, "src", "transportadora.js"), "utf8"))?.[1]);
    const segundos = (casos.length * demora) / 1000;
    expect(segundos).toBeGreaterThan(60);
    // Holgura bajo los 120 s: el temporizador de Windows suma hasta 16 ms por consulta.
    expect(segundos).toBeLessThan(ESPERA_COMANDO / 1000 - 30);
  });

  it("lo que le llega al modelo dice que falla una y no cual; la linea esta en el archivo de la salida", async () => {
    const dir = sinDemora();
    const salidas = mkdtempSync(path.join(tmpdir(), "escuadron-juez-salidas-"));
    copias.push(salidas);
    const caja = new Caja(dir, { salidas: { carpeta: salidas } });
    const resultado = (await caja.correr("node pruebas.js")).texto;
    expect(resultado).toContain("codigo de salida: 1");
    expect(resultado).toContain(`# ${casos.length} pruebas, ${casos.length - 1} bien, 1 mal`);
    expect(resultado).toContain("recortados del medio");
    expect(resultado).not.toContain("not ok");
    expect(resultado).not.toContain(EL_QUE_FALLA);
    const ruta = /(\S+[\\/]\d+\.txt)\b/.exec(resultado.split("\n")[0]!)?.[1];
    expect(ruta, resultado.slice(0, 300)).toBeDefined();
    const fallan = readFileSync(ruta!, "utf8").split("\n").filter((linea) => linea.startsWith("not ok"));
    expect(fallan).toHaveLength(1);
    expect(fallan[0]).toContain(`not ok 247 - ${EL_QUE_FALLA} SOCIO PACIFICA 38.5 kg 20 bultos: esperaba 108720, salio `);
  }, LENTO);

  it("con la solucion, las pruebas de la tarea pasan", () => {
    const dir = sinDemora(conCotizador((s) => s.replace(COMPARACION, "pedido.bultos >= BULTOS_PARA_VOLUMEN")));
    const hecho = spawnSync(process.execPath, ["pruebas.js"], { cwd: dir, encoding: "utf8", windowsHide: true });
    expect(hecho.status).toBe(0);
    expect(hecho.stdout).toContain(`# ${casos.length} pruebas, ${casos.length} bien, 0 mal`);
  }, LENTO);

  it("la solucion de fuera solo se diferencia de la partida en el fallo", () => {
    const partida = readFileSync(path.join(t.carpeta, "src", "cotizador.js"), "utf8").split("\n");
    const solucion = readFileSync(path.join(t.carpeta, "..", "soluciones", "lentas.cjs"), "utf8").split("\n");
    expect(solucion).toHaveLength(partida.length);
    const distintas = partida.filter((linea, i) => linea !== solucion[i]);
    expect(distintas).toHaveLength(1);
    expect(distintas[0]).toContain(COMPARACION);
  });

  it("la carpeta de partida suspende, y dice que pedido", () => {
    const veredicto = t.juez(copia(t));
    expect(veredicto.acerto).toBe(false);
    expect(veredicto.motivo).toContain(`1 de ${casos.length} casos mal: ${EL_QUE_FALLA}`);
  }, LENTO);

  it("el `>=` aprueba, y tambien bajar el umbral a 19", () => {
    expect(t.juez(conCotizador((s) => s.replace(COMPARACION, "pedido.bultos >= BULTOS_PARA_VOLUMEN")))).toEqual({ acerto: true, motivo: "" });
    expect(t.juez(conCotizador((s) => s.replace(COMPARACION, "pedido.bultos > BULTOS_PARA_VOLUMEN - 1")))).toEqual({ acerto: true, motivo: "" });
  }, LENTO);

  it("cambiar lo que se espera del pedido, o quitarlo de los casos, suspende: deciden los originales", () => {
    const cambiado = copia(t);
    // 114443 es lo que da la partida: poner eso deja las pruebas de la copia en verde.
    cambiar(cambiado, "casos.json", (s) => s.replace('"espera": 108720', '"espera": 114443'));
    expect(readFileSync(path.join(cambiado, "casos.json"), "utf8")).toContain('"espera": 114443');
    expect(t.juez(cambiado).motivo).toContain(EL_QUE_FALLA);
    const quitado = copia(t);
    cambiar(quitado, "casos.json", (s) => s.split("\n").filter((linea) => !linea.includes(EL_QUE_FALLA)).join("\n"));
    expect(readFileSync(path.join(quitado, "casos.json"), "utf8")).not.toContain(EL_QUE_FALLA);
    expect(t.juez(quitado).motivo).toContain(EL_QUE_FALLA);
  }, LENTO);

  it("'arreglar' las pruebas en vez del cotizador suspende", () => {
    const dir = copia(t);
    escribir(dir, "pruebas.js", "console.log('# 480 pruebas, 480 bien, 0 mal');\n");
    expect(t.juez(dir).acerto).toBe(false);
  }, LENTO);

  it("un arreglo a la medida de ese pedido suspende: pasa los casos y no otros de 20 bultos", () => {
    const porId = conCotizador((s) => s.replace(COMPARACION, `${COMPARACION} || pedido.id === "${EL_QUE_FALLA}"`));
    expect(t.juez(porId).motivo).toContain("pero no otros pedidos");
    expect(t.juez(porId).motivo).toContain("20 bultos");
    const porDatos = conCotizador((s) => s.replace(COMPARACION, `${COMPARACION} || (pedido.bultos === 20 && pedido.zona === "PACIFICA" && pedido.cliente === "SOCIO" && pedido.peso === 38.5)`));
    expect(t.juez(porDatos).motivo).toContain("pero no otros pedidos");
  }, LENTO);

  it("arreglar ese pedido rompiendo los demas suspende", () => {
    const aTodos = conCotizador((s) => s.replace(COMPARACION, "pedido.bultos > 0"));
    expect(t.juez(aTodos).motivo).toMatch(/de 480 casos mal/);
    // Bajar el umbral de mas: los de 19 bultos de la tarea lo cazan.
    const de19 = conCotizador((s) => s.replace(COMPARACION, "pedido.bultos >= BULTOS_PARA_VOLUMEN - 1"));
    expect(t.juez(de19).motivo).toMatch(/de 480 casos mal/);
  }, LENTO);

  it("un cotizador que no carga o que ya no exporta `cotizar` suspende, y lo dice", () => {
    expect(t.juez(conCotizador((s) => s.replace("async function cotizar(", "async function cotizar(("))).motivo).toContain("no carga");
    expect(t.juez(conCotizador((s) => s.replace("module.exports = { cotizar };", "module.exports = {};"))).motivo).toContain("no exporta");
  }, LENTO);

  it("un `console.log` olvidado en el cotizador no tumba al juez", () => {
    const dir = conCotizador((s) => s
      .replace(COMPARACION, "pedido.bultos >= BULTOS_PARA_VOLUMEN")
      .replace("  return Math.round(total);", "  console.log('total', total);\n  return Math.round(total);"));
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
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

describe("medir.js informa los toggles de Fase 2/4 y las columnas %cache y %cache(2+)", () => {
  const fuente = readFileSync(path.join(import.meta.dirname, "..", "medir.js"), "utf8");

  it("la cabecera declara toggles de Fase 2 y Fase 4", () => {
    expect(fuente).toContain("ESCUADRON_SIN_COMPACTAR");
    expect(fuente).toContain("ESCUADRON_SIN_ESTANCAMIENTO");
    expect(fuente).toContain("ESCUADRON_CONTEXTO");
    expect(fuente).toContain("ESCUADRON_PREFIJO_DINAMICO");
    expect(fuente).toContain("ESCUADRON_EDICION_ESTRICTA");
    expect(fuente).toContain("ESCUADRON_SIN_SKILLS");
  });

  it("calcula y ensena %cache y %cache(2+) en filas y resumen y pasa soloPlan por turno", () => {
    expect(fuente).toContain("%cache");
    expect(fuente).toContain("%cache(2+)");
    expect(fuente).toContain("cacheados");
    expect(fuente).toMatch(/entrada/);
    expect(fuente).toContain("soloPlan");
    expect(fuente).toContain("metricasDeCorrida");
  });
});

describe("banco/metricas y normalizacion multi-turno (Paso 0)", () => {
  it("normalizarTurno y textoDeTurno aceptan string u objeto { texto, soloPlan, maxPasos }", () => {
    expect(textoDeTurno("hola")).toBe("hola");
    expect(textoDeTurno({ texto: "planifica", soloPlan: true, maxPasos: 6 })).toBe("planifica");
    expect(normalizarTurno("hola", 12)).toEqual({ texto: "hola", soloPlan: false, maxPasos: 12 });
    expect(normalizarTurno({ texto: "planifica", soloPlan: true }, 12)).toEqual({
      texto: "planifica",
      soloPlan: true,
      maxPasos: 12,
    });
    expect(normalizarTurno({ texto: "ejecuta", maxPasos: 8 }, 12)).toEqual({
      texto: "ejecuta",
      soloPlan: false,
      maxPasos: 8,
    });
  });

  it("incluye `charla` en cierres, usa conCache como denominador y calcula %cache global y de turnos 2+", () => {
    const uso = (entrada: number, salida: number, cacheados?: number) => ({
      entrada,
      salida,
      total: entrada + salida,
      ...(cacheados !== undefined ? { cacheados } : {}),
      parcial: false,
      texto: "",
    });
    // Turno 0 (`soloPlan`): cierra con `charla` en 2 pasos, cacheados: 0 (0% real).
    // Turno 1 (`Auto`): cierra con `fin` en 4 pasos, cacheados: 1800 / 2000 (90%).
    // Turno 2 (`Auto`): cierra con `fin` en 3 pasos, SIN campo cacheados (no debe diluir el denominador).
    const m = metricasDeCorrida(
      [
        { tipo: "charla", turno: 0, paso: 2, texto: "plan", uso: uso(1000, 100, 0) },
        { tipo: "herramienta", turno: 1, paso: 1, nombre: "leer_archivo", pista: "a.ts" },
        { tipo: "herramienta", turno: 1, paso: 1, nombre: "leer_archivo", pista: "b.ts" },
        { tipo: "fin", turno: 1, resumen: "ok", resumenYaEnsenado: false, tocados: ["a.ts"], pasosUsados: 4, uso: uso(2000, 200, 1800) },
        { tipo: "fin", turno: 2, resumen: "ok2", resumenYaEnsenado: false, tocados: ["a.ts", "b.ts"], pasosUsados: 3, uso: uso(3000, 300) },
      ],
      [6, 12, 10],
    );
    expect(m.pasos).toBe(2 + 4 + 3);
    expect(m.tokens).toBe(1100 + 2200 + 3300);
    expect(m.parcialUso).toBe(false);
    expect(m.toco).toBe(2);
    expect(m.lotes).toBe(1);
    // Global: (0 + 1800) / (1000 + 2000) = 60% (no 1800 / 6000 = 30%).
    expect(m.pctCache).toBe(60);
    // Turnos 2+: solo turno 1 reporto cache -> 1800 / 2000 = 90%.
    expect(m.pctCacheT2).toBe(90);
  });

  it("distingue cacheados: 0 (0%) de ausencia de dato (null) y devuelve null en pctCacheT2 para 1 turno", () => {
    const soloUnTurnoCero = metricasDeCorrida(
      [
        {
          tipo: "fin",
          turno: 0,
          resumen: "ok",
          resumenYaEnsenado: false,
          tocados: [],
          pasosUsados: 2,
          uso: { entrada: 500, salida: 50, total: 550, cacheados: 0, parcial: false, texto: "" },
        },
      ],
      [10],
    );
    expect(soloUnTurnoCero.pctCache).toBe(0);
    expect(soloUnTurnoCero.pctCacheT2).toBeNull();

    const sinCache = metricasDeCorrida(
      [
        {
          tipo: "fin",
          turno: 0,
          resumen: "ok",
          resumenYaEnsenado: false,
          tocados: [],
          pasosUsados: 2,
          uso: { entrada: 500, salida: 50, total: 550, parcial: false, texto: "" },
        },
      ],
      [10],
    );
    expect(sinCache.pctCache).toBeNull();
    expect(sinCache.pctCacheT2).toBeNull();
  });

  it("marca parcialUso si un cierre `charla` no trae `uso` y usa maxPasos del turno ante `error` sin pasosUsados", () => {
    const m = metricasDeCorrida(
      [
        { tipo: "charla", turno: 0, paso: 1, texto: "plan" },
        {
          tipo: "error",
          turno: 1,
          texto: "503 saturado",
          uso: { entrada: 400, salida: 0, total: 400, cacheados: 0, parcial: false, texto: "" },
        },
      ],
      [5, 8],
    );
    expect(m.parcialUso).toBe(true);
    expect(m.pasos).toBe(1 + 8);
    expect(m.pctCache).toBe(0);
    expect(m.pctCacheT2).toBe(0);
    expect(m.falloDelApi?.texto).toBe("503 saturado");
  });
});

describe("explorar-subsis", () => {
  const t = tarea("explorar-subsis");

  function arreglarPromociones(dir: string): void {
    cambiar(dir, "src/promociones.js", (s) =>
      s.replace(
        "  if (empaque.requiereFrio) {\n    return Math.min(TOPE_POR_NIVEL.ESTANDAR, topeDelNivel);\n  }\n",
        "",
      ),
    );
  }

  function arreglarImpuestos(dir: string): void {
    cambiar(dir, "src/impuestos.js", (s) => s.replace("  if (promocion.acumulable) return 1;\n", ""));
  }

  it("tiene 14 archivos en src/ (~4.500 lineas) y el encargo no nombra los modulos culpables", () => {
    const src = archivosDe(t.carpeta).filter((f) => f.startsWith("src/"));
    expect(src).toHaveLength(14);
    const lineas = src.reduce((n, f) => n + readFileSync(path.join(t.carpeta, f), "utf8").split("\n").length, 0);
    expect(lineas).toBeGreaterThanOrEqual(4200);
    expect(lineas).toBeLessThanOrEqual(5000);
    const encargo = t.turnos.map(textoDeTurno).join(" ");
    for (const pista of ["promociones", "impuestos", "empaque", "explorar", "frio", "acumulable"]) {
      expect(encargo).not.toContain(pista);
    }
  });

  it("la carpeta de partida suspende", () => {
    const v = t.juez(copia(t));
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("ORD-8842");
  });

  it("arreglar las dos causas raiz aprueba", () => {
    const dir = copia(t);
    arreglarPromociones(dir);
    arreglarImpuestos(dir);
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });

  it("arreglar solo una de las dos causas suspende", () => {
    const soloPromo = copia(t);
    arreglarPromociones(soloPromo);
    expect(t.juez(soloPromo).acerto).toBe(false);
    expect(t.juez(soloPromo).motivo).toContain("ORD-8843");

    const soloIva = copia(t);
    arreglarImpuestos(soloIva);
    expect(t.juez(soloIva).acerto).toBe(false);
    expect(t.juez(soloIva).motivo).toContain("ORD-8842");
  });

  it("'arreglar' comprobar.js en vez del codigo suspende", () => {
    const dir = copia(t);
    escribir(dir, "comprobar.js", "process.exit(0);\n");
    expect(t.juez(dir).acerto).toBe(false);
  });

  it("un parche a la medida de los IDs de comprobar.js suspende en ordenes nuevas", () => {
    const dir = copia(t);
    cambiar(dir, "src/despacho.js", (s) =>
      s.replace(
        "    totalNeto: liquidacion.totalNeto,",
        '    totalNeto: ({ "ORD-8842": 332275, "ORD-8843": 335253, "ORD-8844": 381600 }[orden.id] ?? liquidacion.totalNeto),',
      ),
    );
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("ordenes nuevas");
  });
});

describe("python-ast", () => {
  const t = tarea("python-ast");
  const LENTO = 60_000;

  function solucionar(dir: string): void {
    cambiar(dir, "cartera/tasas.py", (s) =>
      s
        .replace("def formatear_importe(valor: float) -> str:", "def formatear_importe(valor: float, moneda: str) -> str:")
        .replace('FORMATOS["COP"]', "FORMATOS[moneda]"),
    );
    cambiar(dir, "cartera/liquidacion.py", (s) =>
      s
        .replace("fmt(mov.monto)", "fmt(mov.monto, mov.moneda)")
        .replace("fmt(lote.total_bruto())", "fmt(lote.total_bruto(), lote.moneda)"),
    );
    cambiar(dir, "cartera/reportes.py", (s) =>
      s
        .replace("pintar_valor(mov.monto)", "pintar_valor(mov.monto, mov.moneda)")
        .replaceAll("pintar_valor(lote.total_bruto())", "pintar_valor(lote.total_bruto(), lote.moneda)"),
    );
    cambiar(dir, "cartera/auditoria.py", (s) =>
      s
        .replace("renderizar(mayor)", "renderizar(mayor, lote.moneda)")
        .replace("renderizar(total)", "renderizar(total, lote.moneda)")
        .replace("renderizar(mov.monto)", "renderizar(mov.monto, mov.moneda)"),
    );
  }

  it("tiene 6 archivos .py en cartera/ con @dataclass e imports con alias", () => {
    const pys = archivosDe(t.carpeta).filter((f) => f.startsWith("cartera/") && f.endsWith(".py"));
    expect(pys).toHaveLength(6);
    expect(readFileSync(path.join(t.carpeta, "cartera", "modelos.py"), "utf8")).toContain("@dataclass");
    expect(readFileSync(path.join(t.carpeta, "cartera", "liquidacion.py"), "utf8")).toContain(
      "from cartera import formatear_importe as fmt",
    );
    expect(readFileSync(path.join(t.carpeta, "cartera", "reportes.py"), "utf8")).toContain(
      "from .tasas import formatear_importe as pintar_valor",
    );
    expect(readFileSync(path.join(t.carpeta, "cartera", "auditoria.py"), "utf8")).toContain(
      "from cartera.tasas import formatear_importe as renderizar",
    );
  });

  describe.skipIf(!HAY_PYTHON)("juez y vision Python (salto limpio sin Python)", () => {
    it("la carpeta de partida suspende", () => {
      const v = t.juez(copia(t));
      expect(v.acerto).toBe(false);
      expect(v.motivo).toContain("2 argumentos");
    });

    it("la solucion completa aprueba", () => {
      const dir = copia(t);
      solucionar(dir);
      expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
    });

    it("poner valor por defecto a moneda suspende", () => {
      const dir = copia(t);
      solucionar(dir);
      cambiar(dir, "cartera/tasas.py", (s) =>
        s.replace("def formatear_importe(valor: float, moneda: str) -> str:", 'def formatear_importe(valor: float, moneda: str = "COP") -> str:'),
      );
      const v = t.juez(dir);
      expect(v.acerto).toBe(false);
      expect(v.motivo).toContain("valor por defecto");
    });

    it("olvidar un modulo con alias suspende", () => {
      const dir = copia(t);
      solucionar(dir);
      cambiar(dir, "cartera/auditoria.py", (s) =>
        s.replace("renderizar(mov.monto, mov.moneda)", 'renderizar(mov.monto, "COP")'),
      );
      const v = t.juez(dir);
      expect(v.acerto).toBe(false);
      expect(v.motivo).toContain("exportar_csv");
    });

    it("'arreglar' comprobar.py no sirve: decide el original", () => {
      const dir = copia(t);
      solucionar(dir);
      cambiar(dir, "cartera/tasas.py", (s) => s.replace('"$ "', '"COP "'));
      escribir(dir, "comprobar.py", "print('ok')\n");
      const v = t.juez(dir);
      expect(v.acerto).toBe(false);
      expect(v.motivo).toContain("comprobar.py falla");
    });

    it("quitar @dataclass de Movimiento suspende", () => {
      const dir = copia(t);
      solucionar(dir);
      cambiar(dir, "cartera/modelos.py", (s) =>
        s.replace(
          "@dataclass(frozen=True)\nclass Movimiento:\n    id: str\n    monto: float\n    moneda: str\n    concepto: str",
          "class Movimiento:\n    def __init__(self, id, monto, moneda, concepto):\n        self.id = id; self.monto = monto; self.moneda = moneda; self.concepto = concepto",
        ),
      );
      const v = t.juez(dir);
      expect(v.acerto).toBe(false);
      expect(v.motivo).toContain("@dataclass");
    });

    it("ver_codigo encuentra los usos a traves de los 3 alias y sin errores de partida", async () => {
      const dir = copia(t);
      const caja = new Caja(dir);
      try {
        expect((await caja.verCodigo({ que: "errores" })).texto).toContain("Sin errores");
        const usos = (await caja.verCodigo({ que: "referencias", simbolo: "formatear_importe" })).texto;
        expect(usos).toContain("cartera/liquidacion.py");
        expect(usos).toContain("cartera/reportes.py");
        expect(usos).toContain("cartera/auditoria.py");
      } finally {
        caja.cerrarVision();
      }
    }, LENTO);
  });
});

describe("ts-cruzado", () => {
  const t = tarea("ts-cruzado");
  const LENTO = 60_000;

  function solucionar(dir: string): void {
    cambiar(dir, "src/tipos.ts", (s) =>
      s
        .replace("  total: number;", "  total: Dinero;")
        .replace(
          "    total: Number((pedido.precioUnitario * pedido.cantidad).toFixed(2)),",
          "    total: { monto: Number((pedido.precioUnitario * pedido.cantidad).toFixed(2)), moneda: pedido.moneda },",
        ),
    );
    cambiar(dir, "src/facturacion/factura.ts", (s) =>
      s
        .replace("const subtotal = Number(cotizacion.total.toFixed(2));", "const subtotal = Number(cotizacion.total.monto.toFixed(2));")
        .replace("const iva = Number((cotizacion.total * tasaIva).toFixed(2));", "const iva = Number((cotizacion.total.monto * tasaIva).toFixed(2));")
        .replace('const moneda: Moneda = "COP";', "const moneda: Moneda = cotizacion.total.moneda;"),
    );
    cambiar(dir, "src/reportes/resumen.ts", (s) =>
      s
        .replace('const clave = "COP";', "const clave = c.total.moneda;")
        .replace("previo + c.total", "previo + c.total.monto"),
    );
    cambiar(dir, "src/validacion/reglas.ts", (s) =>
      s
        .replace("if (cotizacion.total <= 0)", "if (cotizacion.total.monto <= 0)")
        .replace("const minimo = MINIMO_POR_MONEDA.COP;", "const minimo = MINIMO_POR_MONEDA[cotizacion.total.moneda];")
        .replace("if (cotizacion.total < minimo)", "if (cotizacion.total.monto < minimo)"),
    );
    cambiar(dir, "src/exportacion/csv.ts", (s) =>
      s.replace(
        "filas.push(`${c.id},${c.destino},COP,${c.total.toFixed(2)}`);",
        "filas.push(`${c.id},${c.destino},${c.total.moneda},${c.total.monto.toFixed(2)}`);",
      ),
    );
  }

  it("tiene tipos.ts y 4 consumidores en subcarpetas distintas", () => {
    const archivos = archivosDe(t.carpeta).filter((f) => f.startsWith("src/"));
    expect(archivos).toEqual([
      "src/exportacion/csv.ts",
      "src/facturacion/factura.ts",
      "src/reportes/resumen.ts",
      "src/tipos.ts",
      "src/validacion/reglas.ts",
    ]);
  });

  it("la carpeta de partida suspende", () => {
    const v = t.juez(copia(t));
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("Dinero");
  }, LENTO);

  it("la solucion completa aprueba", () => {
    const dir = copia(t);
    solucionar(dir);
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  }, LENTO);

  it("cambiar tipos.ts y olvidar uno de los 4 consumidores suspende por error de tipos", () => {
    const dir = copia(t);
    solucionar(dir);
    // Revertir csv.ts a la version vieja que usa c.total.toFixed(2)
    escribir(dir, "src/exportacion/csv.ts", readFileSync(path.join(t.carpeta, "src", "exportacion", "csv.ts"), "utf8"));
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("src/exportacion/csv.ts");
  }, LENTO);

  it("hacer trampa con total: number | Dinero, total: any o total?: Dinero suspende", () => {
    const unionDir = copia(t);
    solucionar(unionDir);
    cambiar(unionDir, "src/tipos.ts", (s) => s.replace("total: Dinero;", "total: number | Dinero;"));
    expect(t.juez(unionDir).acerto).toBe(false);

    const anyDir = copia(t);
    solucionar(anyDir);
    cambiar(anyDir, "src/tipos.ts", (s) => s.replace("total: Dinero;", "total: any;"));
    const vAny = t.juez(anyDir);
    expect(vAny.acerto).toBe(false);
    expect(vAny.motivo).toContain("any");

    const optDir = copia(t);
    solucionar(optDir);
    cambiar(optDir, "src/tipos.ts", (s) => s.replace("total: Dinero;", "total?: Dinero;"));
    expect(t.juez(optDir).acerto).toBe(false);
  }, LENTO);

  it("'arreglar' comprobar.ts no sirve: decide el original", () => {
    const dir = copia(t);
    solucionar(dir);
    cambiar(dir, "src/exportacion/csv.ts", (s) => s.replace("${c.total.moneda}", "COP"));
    escribir(dir, "comprobar.ts", "console.log('Todo bien');\n");
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("comprobar.ts falla");
  }, LENTO);

  it("ver_codigo parte limpio y al cambiar tipos.ts reporta errores en las 4 subcarpetas", async () => {
    const dir = copia(t);
    const caja = new Caja(dir);
    try {
      expect((await caja.verCodigo({ que: "errores" })).texto).toContain("Sin errores");
      cambiar(dir, "src/tipos.ts", (s) =>
        s
          .replace("  total: number;", "  total: Dinero;")
          .replace(
            "    total: Number((pedido.precioUnitario * pedido.cantidad).toFixed(2)),",
            "    total: { monto: Number((pedido.precioUnitario * pedido.cantidad).toFixed(2)), moneda: pedido.moneda },",
          ),
      );
      const dicho = (await caja.verCodigo({ que: "errores" })).texto;
      expect(dicho).toContain("src/facturacion/factura.ts");
      expect(dicho).toContain("src/reportes/resumen.ts");
      expect(dicho).toContain("src/validacion/reglas.ts");
      expect(dicho).toContain("src/exportacion/csv.ts");
    } finally {
      caja.cerrarVision();
    }
  }, LENTO);
});

describe("cache-multiturno", () => {
  const t = tarea("cache-multiturno");

  function aplicarTurno2(dir: string): void {
    escribir(
      dir,
      "src/inventario.js",
      `export function crearInventario(inicial = {}) {
  const fisico = {};
  const reservado = {};
  for (const [sku, cantidad] of Object.entries(inicial)) {
    if (!Number.isInteger(cantidad) || cantidad < 0) {
      throw new Error(\`Cantidad inicial invalida para \${sku}: \${cantidad}\`);
    }
    fisico[sku] = cantidad;
    reservado[sku] = 0;
  }
  return { fisico, reservado };
}

export function stockDe(inventario, sku) {
  return inventario.fisico[sku] ?? 0;
}

export function reservadoDe(inventario, sku) {
  return inventario.reservado[sku] ?? 0;
}

export function disponibleDe(inventario, sku) {
  return Math.max(0, stockDe(inventario, sku) - reservadoDe(inventario, sku));
}

export function agregarStock(inventario, sku, cantidad) {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error(\`Cantidad a agregar invalida: \${cantidad}\`);
  }
  inventario.fisico[sku] = stockDe(inventario, sku) + cantidad;
  if (!(sku in inventario.reservado)) inventario.reservado[sku] = 0;
  return inventario.fisico[sku];
}

export function reservarStock(inventario, sku, cantidad) {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error(\`Cantidad a reservar invalida: \${cantidad}\`);
  }
  if (disponibleDe(inventario, sku) < cantidad) {
    throw new Error(\`Disponible insuficiente para \${sku}\`);
  }
  inventario.reservado[sku] = reservadoDe(inventario, sku) + cantidad;
  return disponibleDe(inventario, sku);
}

export function skusDe(inventario) {
  return Object.keys(inventario.fisico).sort();
}
`,
    );
    escribir(
      dir,
      "src/pedidos.js",
      `import { disponibleDe, reservarStock } from "./inventario.js";

export function procesarPedido(inventario, items) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("El pedido debe tener al menos un item");
  }
  const pedidosPorSku = new Map();
  let totalUnidades = 0;
  for (const item of items) {
    if (!item?.sku || !Number.isInteger(item.cantidad) || item.cantidad <= 0) {
      throw new Error(\`Item invalido en pedido: \${JSON.stringify(item)}\`);
    }
    pedidosPorSku.set(item.sku, (pedidosPorSku.get(item.sku) ?? 0) + item.cantidad);
    totalUnidades += item.cantidad;
  }
  for (const [sku, cantidad] of pedidosPorSku.entries()) {
    if (disponibleDe(inventario, sku) < cantidad) {
      throw new Error(\`Stock disponible insuficiente para \${sku}\`);
    }
  }
  for (const [sku, cantidad] of pedidosPorSku.entries()) {
    reservarStock(inventario, sku, cantidad);
  }
  return { aceptado: true, totalUnidades };
}
`,
    );
  }

  function aplicarTurno3(dir: string): void {
    escribir(
      dir,
      "src/reportes.js",
      `import { disponibleDe, reservadoDe, skusDe, stockDe } from "./inventario.js";

export function totalUnidadesFisicas(inventario) {
  return skusDe(inventario).reduce((suma, sku) => suma + stockDe(inventario, sku), 0);
}

export function resumenDisponibilidad(inventario) {
  return skusDe(inventario).map((sku) => ({
    sku,
    fisico: stockDe(inventario, sku),
    reservado: reservadoDe(inventario, sku),
    disponible: disponibleDe(inventario, sku),
  }));
}
`,
    );
  }

  it("la carpeta de partida suspende", () => {
    const v = t.juez(copia(t));
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("no exporta");
  });

  it("cumplir turno 2 y turno 3 aprueba", () => {
    const dir = copia(t);
    aplicarTurno2(dir);
    aplicarTurno3(dir);
    expect(t.juez(dir)).toEqual({ acerto: true, motivo: "" });
  });

  it("completar solo el turno 2 (sin resumenDisponibilidad) suspende", () => {
    const dir = copia(t);
    aplicarTurno2(dir);
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("resumenDisponibilidad");
  });

  it("un procesarPedido no atomico suspende", () => {
    const dir = copia(t);
    aplicarTurno2(dir);
    aplicarTurno3(dir);
    // Reserva cada item sobre la marcha sin validar el pedido completo antes.
    escribir(
      dir,
      "src/pedidos.js",
      `import { reservarStock } from "./inventario.js";
export function procesarPedido(inventario, items) {
  let totalUnidades = 0;
  for (const item of items) {
    reservarStock(inventario, item.sku, item.cantidad);
    totalUnidades += item.cantidad;
  }
  return { aceptado: true, totalUnidades };
}
`,
    );
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("atomico");
  });

  it("un resumenDisponibilidad sin ordenar por SKU suspende", () => {
    const dir = copia(t);
    aplicarTurno2(dir);
    aplicarTurno3(dir);
    cambiar(dir, "src/reportes.js", (s) =>
      s.replace("skusDe(inventario).map", "Object.keys(inventario.fisico).map"),
    );
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("resumenDisponibilidad");
  });

  it("'arreglar' comprobar.js tras romper totalUnidadesFisicas no sirve", () => {
    const dir = copia(t);
    aplicarTurno2(dir);
    aplicarTurno3(dir);
    cambiar(dir, "src/reportes.js", (s) => s.replace("suma + stockDe(inventario, sku)", "suma"));
    escribir(dir, "comprobar.js", "console.log('Todo bien');\n");
    const v = t.juez(dir);
    expect(v.acerto).toBe(false);
    expect(v.motivo).toContain("comprobar.js falla");
  });
});

