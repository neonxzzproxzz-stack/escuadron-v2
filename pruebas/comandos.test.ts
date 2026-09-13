/**
 * Comandos guardados. Lo delicado no es leer un archivo: es el nombre.
 *
 * `/fallo` sale de lo que teclea una persona y acaba en una ruta del disco, asi
 * que es una entrada sin confianza como cualquier otra. Aqui se comprueba que
 * no se pueda salir de la carpeta, y que lo que el usuario escribe detras no se
 * pierda nunca.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  HUECO,
  comandosQueHay,
  expandir,
  leerComando,
  noExiste,
  nombreInvocado,
} from "../src/comandos.js";

let carpeta: string;
let base: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-cmd-"));
  carpeta = path.join(base, "comandos");
  mkdirSync(carpeta, { recursive: true });
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

const guardar = (nombre: string, texto: string) =>
  writeFileSync(path.join(carpeta, `${nombre}.md`), texto, "utf8");

describe("invocar un comando guardado", () => {
  it("solo con la barra delante", () => {
    // Sin esto, `escuadron "fallo en el login"` se leeria como una invocacion.
    expect(nombreInvocado("/fallo")).toBe("fallo");
    expect(nombreInvocado("fallo")).toBe(null);
    expect(nombreInvocado(undefined)).toBe(null);
  });

  it("lee la plantilla que hay guardada", () => {
    guardar("fallo", `Corri ${HUECO}. Arreglalo con prueba en rojo primero.`);
    expect(leerComando("fallo", carpeta)?.texto).toContain("prueba en rojo");
  });

  it("y dice que no existe cuando no existe", () => {
    expect(leerComando("nada", carpeta)).toBe(null);
  });
});

describe("el nombre de un comando es entrada sin confianza", () => {
  /**
   * Lo que teclea una persona acaba en una ruta del disco. El nombre se valida
   * contra una lista blanca y NO se limpia: lo que no casa, no se busca.
   */
  it("no se puede salir de la carpeta con `..`, y el de fuera existe de verdad", () => {
    // El archivo se PLANTA fuera a proposito. Sin el, esta prueba no probaria
    // nada: `existsSync` daria false igual y pasaria aunque la validacion del
    // nombre no estuviera puesta. Una prueba que no puede fallar no es prueba.
    writeFileSync(path.join(base, "secreto.md"), "esto no se puede leer", "utf8");
    expect(leerComando("../secreto", carpeta)).toBe(null);
    expect(leerComando("..", carpeta)).toBe(null);
    expect(leerComando("sub/otro", carpeta)).toBe(null);
    expect(leerComando("sub\\otro", carpeta)).toBe(null);
  });

  it("ni con una ruta absoluta", () => {
    expect(leerComando("C:/Windows/win", carpeta)).toBe(null);
    expect(leerComando("/etc/passwd", carpeta)).toBe(null);
  });

  it("y un nombre normal sigue valiendo", () => {
    guardar("mi-comando_2", "hola");
    expect(leerComando("mi-comando_2", carpeta)?.texto).toBe("hola");
  });
});

describe("lo que el usuario escribe detras no se pierde", () => {
  it("va donde diga el hueco", () => {
    expect(expandir(`Corri ${HUECO}. Arreglalo.`, "npm test")).toBe("Corri npm test. Arreglalo.");
  });

  it("y si la plantilla no tiene hueco, se aNade en vez de tirarse", () => {
    // El caso normal la primera vez que alguien escribe una plantilla. Perder
    // lo que tecleo seria el peor comportamiento posible.
    expect(expandir("Revisa la seguridad.", "mira tambien el login")).toBe(
      "Revisa la seguridad.\n\nmira tambien el login",
    );
  });

  it("una plantilla sin nada detras se queda como esta", () => {
    expect(expandir("Actualiza el handoff.", "   ")).toBe("Actualiza el handoff.");
  });

  it("y el hueco se sustituye todas las veces que aparezca", () => {
    expect(expandir(`${HUECO} y otra vez ${HUECO}`, "X")).toBe("X y otra vez X");
  });
});

describe("cuando se pide uno que no esta, se dice cuales SI hay", () => {
  it("los enumera", () => {
    // Un "no existe" a secas deja a la persona adivinando como se llamaba.
    guardar("fallo", "x");
    guardar("cerrar", "y");
    expect(comandosQueHay(carpeta)).toEqual(["cerrar", "fallo"]);
    const dicho = noExiste("fayo", carpeta);
    expect(dicho).toContain("/cerrar");
    expect(dicho).toContain("/fallo");
  });

  it("y si no hay ninguno, explica como se crea uno", () => {
    const dicho = noExiste("fallo", carpeta);
    expect(dicho).toContain(carpeta);
    expect(dicho).toContain(HUECO);
  });
});
