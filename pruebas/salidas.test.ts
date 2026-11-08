/**
 * El escritor de la salida entera (`src/salidas.ts`, paso A del plan de `correr`):
 * cuando crea el archivo, sus topes, de quien es cada uno y cuando se borra. Lo que
 * ve el modelo, en `caja.test.ts` («la salida que no cabe se guarda entera»).
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Salidas, enUnidades, rutaParaElModelo } from "../src/salidas.js";

let base: string;
const abiertas: Salidas[] = [];
/** Unas salidas en `base`, que se borran al acabar la prueba. */
function salidas(topes: { archivo?: number; matar?: number } = {}, enMemoria = 100): Salidas {
  const nuevas = new Salidas({ carpeta: base, ...topes }, enMemoria);
  abiertas.push(nuevas);
  return nuevas;
}
beforeEach(() => (base = mkdtempSync(path.join(tmpdir(), "escuadron-salidas-"))));
afterEach(() => {
  for (const s of abiertas.splice(0)) s.borrarTodo();
  rmSync(base, { recursive: true, force: true, maxRetries: 3 });
});

describe("el escritor de la salida entera", () => {
  it("guarda en memoria hasta su tope, y al pasarlo crea el archivo con todo", () => {
    const escritor = salidas().escritor(() => {});
    escritor.anadir("a".repeat(60));
    expect(escritor.ruta).toBeNull();
    expect(existsSync(base) && readdirSync(base).length).toBeFalsy();
    escritor.anadir("b".repeat(60));
    expect(escritor.ruta).not.toBeNull();
    escritor.anadir("\nc\n");
    escritor.cerrar();
    expect(readFileSync(escritor.ruta!, "utf8")).toBe(`${"a".repeat(60)}${"b".repeat(60)}\nc\n`);
    // Como `leer_archivo`: el salto final abre otra linea, vacia.
    expect(escritor.lineas).toBe(3);
  });

  it("cuenta las lineas como `leer_archivo`: la ultima sin salto cuenta, y el salto final abre otra", () => {
    // [visto al revisar A y B, 07-11] Contaba como un editor (3 y 3), y la ruta no casaba
    // con el «de N» de `leer_archivo` para el mismo archivo. Esa comparacion, en
    // `caja.test.ts` («las lineas que dice la ruta son las que cuenta `leer_archivo`»).
    const escritor = salidas({}, 0).escritor(() => {});
    escritor.anadir("uno\ndos\ntr");
    escritor.anadir("es");
    expect(escritor.lineas).toBe(3);
    escritor.anadir("\n");
    expect(escritor.lineas).toBe(4);
    escritor.cerrar();
    expect(escritor.lineas).toBe(readFileSync(escritor.ruta!, "utf8").split(/\r?\n/).length);
  });

  it("el aviso del tope cuenta: esta en el archivo", () => {
    const escritor = salidas({ archivo: 25 }, 0).escritor(() => {});
    escritor.anadir("linea\n".repeat(10));
    escritor.cerrar();
    expect(escritor.lleno).toBe(true);
    expect(escritor.lineas).toBe(readFileSync(escritor.ruta!, "utf8").split(/\r?\n/).length);
  });

  it("deja de crecer en su tope sin partir un caracter, y lo dice dentro", () => {
    const escritor = salidas({ archivo: 1001 }, 0).escritor(() => {});
    escritor.anadir("ñ".repeat(2000)); // 2 bytes cada una: el tope cae a mitad de una
    escritor.anadir("despues");
    escritor.cerrar();
    const bytes = readFileSync(escritor.ruta!);
    const texto = bytes.toString("utf8");
    expect(escritor.lleno).toBe(true);
    expect(texto).not.toContain("\uFFFD");
    expect(texto.startsWith("ñ".repeat(500) + "\n[escuadron: el archivo se paro aqui")).toBe(true);
    expect(texto).not.toContain("despues");
  });

  it("al pasar del tope para matar avisa UNA vez, y sigue sin romper nada", () => {
    let avisos = 0;
    const escritor = salidas({ archivo: 50, matar: 300 }, 0).escritor(() => avisos++);
    for (let i = 0; i < 10; i++) escritor.anadir("x".repeat(100));
    expect(avisos).toBe(1);
    expect(escritor.pasado).toBe(true);
  });

  it("si no puede crear el archivo, lo dice y la linea sigue", () => {
    writeFileSync(path.join(base, "tapon"), "", "utf8");
    const escritor = new Salidas({ carpeta: path.join(base, "tapon", "dentro") }, 0).escritor(() => {});
    expect(() => escritor.anadir("hola")).not.toThrow();
    expect(escritor.ruta).toBeNull();
    expect(escritor.fallo).toBeTruthy();
  });

  it("los tamanos, para decirselos a alguien", () => {
    expect(enUnidades(64 * 1024 * 1024)).toBe("64 MiB");
    expect(enUnidades(5 * 1024 ** 3)).toBe("5 GiB");
    expect(enUnidades(20 * 1024)).toBe("20 KiB");
  });
});

describe("de quien es cada salida", () => {
  it("solo las que se le dieron, por su ruta absoluta; en Windows, sin mirar mayusculas", () => {
    const mias = salidas({}, 0);
    const escritor = mias.escritor(() => {});
    escritor.anadir("x");
    const ruta = escritor.ruta!;
    expect(mias.propia(ruta)).toBe(ruta);
    expect(mias.propia(rutaParaElModelo(ruta))).toBe(ruta);
    if (process.platform === "win32") expect(mias.propia(ruta.toUpperCase())).not.toBeNull();
    expect(mias.propia(path.basename(ruta))).toBeNull();
    const puesta = path.join(path.dirname(ruta), "99.txt");
    writeFileSync(puesta, "", "utf8");
    expect(mias.propia(puesta)).toBeNull();
    expect(mias.esDeLaCarpeta(puesta)).toBe(true);
    expect(mias.esDeLaCarpeta(path.join(tmpdir(), "otra.txt"))).toBe(false);
    // La de otras salidas con la misma carpeta (otra conversacion a la vez) no es suya.
    const otra = salidas({}, 0).escritor(() => {});
    otra.anadir("y");
    expect(mias.propia(otra.ruta!)).toBeNull();
  });

  it("otra conversacion (`olvidar`): se cierran, se borran y ya no son de nadie", () => {
    const mias = salidas({}, 0);
    const escritor = mias.escritor(() => {});
    escritor.anadir("x");
    const ruta = escritor.ruta!;
    mias.olvidar();
    expect(existsSync(ruta)).toBe(false);
    expect(mias.propia(ruta)).toBeNull();
    escritor.anadir("tarde");
    expect(existsSync(ruta)).toBe(false);
    // Ni aunque algo vuelva a poner un archivo ahi (o no se hubiera dejado borrar).
    writeFileSync(ruta, "puesto", "utf8");
    expect(mias.propia(ruta)).toBeNull();
  });
});

describe("no se acumulan", () => {
  const GANCHO = new URL("./desde-fuente.mjs", import.meta.url).href;
  // El `.ts` tal cual: el gancho solo traduce los `.js` de las importaciones relativas.
  const MODULO = pathToFileURL(path.resolve("src/salidas.ts")).href;

  /** Un proceso que crea una salida en `base` y sale como diga `salir`. */
  function proceso(salir: string): Promise<string> {
    const guion = path.join(base, "..", `${path.basename(base)}-guion.mjs`);
    writeFileSync(guion,
      `import { Salidas } from ${JSON.stringify(MODULO)};\n` +
      `const e = new Salidas({ carpeta: ${JSON.stringify(base)} }, 0).escritor(() => {});\n` +
      `e.anadir("hola"); console.log(e.ruta); ${salir}\n`, "utf8");
    return new Promise((listo, fallo) => {
      const hijo = spawn(process.execPath,
        ["--experimental-transform-types", "--disable-warning=ExperimentalWarning", "--import", GANCHO, guion]);
      let salida = "";
      hijo.stdout.on("data", (t: Buffer) => (salida += t.toString()));
      hijo.on("error", fallo);
      hijo.on("close", () => {
        rmSync(guion, { force: true });
        listo(salida.trim());
      });
    });
  }

  it("al salir el proceso se borra su carpeta", async () => {
    const ruta = await proceso("");
    expect(ruta).toMatch(/\.txt$/);
    expect(existsSync(ruta)).toBe(false);
    expect(readdirSync(base)).toEqual([]);
  }, 30_000);

  it("la de un proceso que murio sin salir se barre al crear la siguiente; la de uno vivo, no", async () => {
    const ruta = await proceso(`process.kill(process.pid, "SIGKILL");`);
    expect(existsSync(ruta)).toBe(true);
    const viva = path.join(base, `${process.pid}-0000`);
    mkdirSync(viva);
    const ajena = path.join(base, "no-es-de-escuadron");
    mkdirSync(ajena);
    salidas({}, 0).escritor(() => {}).anadir("x");
    expect(existsSync(path.dirname(ruta))).toBe(false);
    expect(existsSync(viva)).toBe(true);
    expect(existsSync(ajena)).toBe(true);
  }, 30_000);
});
