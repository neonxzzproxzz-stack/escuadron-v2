/**
 * Como dice la ventana lo que hace cada herramienta: «Editando» mientras corre,
 * «Editó estilo.css +10 −13» al acabar, como Claude Code (usuario, 03-11-2026).
 * Puro, porque la ventana no tiene pruebas de DOM.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Caja } from "../src/caja.js";
import { diferencia } from "../src/diferencia.js";
import { HERRAMIENTAS } from "../src/herramientas.js";
import { VERBOS, cuentas, restoDelResultado, verbo } from "../src/ventana/filas.js";

describe("el verbo de cada fila", () => {
  it("se conjuga con lo que pasa: haciendo, hecho, o el infinitivo si fallo", () => {
    expect(verbo("editar_archivo", "corriendo", false)).toBe("Editando");
    expect(verbo("editar_archivo", "bien", false)).toBe("Editó");
    // «Editó … falló» se contradice: lo que fallo no se hizo.
    expect(verbo("editar_archivo", "falla", false)).toBe("Editar");
    expect(verbo("leer_archivo", "bien", false)).toBe("Leyó");
  });

  it("escribir un archivo que no existia es crearlo, mientras corre y al acabar", () => {
    expect(verbo("escribir_archivo", "corriendo", true)).toBe("Creando");
    expect(verbo("escribir_archivo", "bien", true)).toBe("Creó");
    expect(verbo("escribir_archivo", "falla", true)).toBe("Crear");
    // Sobre uno que ya estaba, no.
    expect(verbo("escribir_archivo", "corriendo", false)).toBe("Escribiendo");
    expect(verbo("escribir_archivo", "bien", false)).toBe("Escribió");
  });

  it("todas las herramientas de la lista tienen el suyo, menos `correr` (va con su `$`) y `plan`", () => {
    // Una que falte sale con su nombre crudo (`ver_codigo`): no rompe, pero se ve a medias.
    const sinVerbo = Object.keys(HERRAMIENTAS).filter((n) => n !== "correr" && n !== "plan" && !(n in VERBOS));
    expect(sinVerbo).toEqual([]);
  });

  it("una que no conoce sale con su nombre, sin inventarse nada", () => {
    expect(verbo("otra_herramienta", "bien", false)).toBe("otra_herramienta");
  });

  it("los verbos caben en su columna: ninguno pasa de 11 letras", () => {
    // La columna es fija para que la ruta no salte al pasar de «Escribiendo» a
    // «Creó»; un verbo mas largo se partiria en dos lineas.
    const largos = Object.values(VERBOS)
      .flatMap((v) => [v.haciendo, v.hecho, v.fallido])
      .filter((v) => v.length > 11);
    expect(largos).toEqual([]);
  });
});

describe("las cuentas junto a la ruta", () => {
  it("lo anadido y lo quitado, con el menos de verdad (−), y sin el lado que es cero", () => {
    expect(cuentas(diferencia("a\nb\n", "a\nc\nd\n"))).toEqual({ texto: ["+2", "−1"], aproximado: false });
    expect(cuentas(diferencia(null, "a\n"))).toEqual({ texto: ["+1", null], aproximado: false });
    expect(cuentas(diferencia("a\nb\n", "a\n"))).toEqual({ texto: [null, "−1"], aproximado: false });
  });

  it("si no cambio nada, se dice; un 0 no es una cuenta", () => {
    expect(cuentas(diferencia("a\n", "a\n"))).toEqual({ texto: null, aproximado: false });
  });

  it("las grandes con su punto de miles, y las aproximadas se marcan", () => {
    const viejo = Array.from({ length: 12000 }, (_, i) => `v${i}`).join("\n");
    const nuevo = Array.from({ length: 12000 }, (_, i) => `n${i}`).join("\n");
    expect(cuentas(diferencia(viejo, nuevo))).toEqual({ texto: ["+12.000", "−12.000"], aproximado: true });
  });
});

describe("lo que queda del resultado bajo el diff", () => {
  let carpeta: string;
  let caja: Caja;
  beforeEach(() => {
    carpeta = mkdtempSync(path.join(tmpdir(), "escuadron-filas-"));
    caja = new Caja(carpeta);
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  // Con los textos de la caja de verdad: si un dia cambian, esto sale en rojo y
  // no una ventana que repite «Editado a.txt: 1 sustitucion(es)…» debajo del diff.
  it("sin la linea que ya dice el diff, al escribir y al editar", () => {
    expect(restoDelResultado("escribir_archivo", caja.escribirArchivo("a.txt", "uno\ndos\n").texto)).toBe("");
    caja.leerArchivo("a.txt");
    const editado = caja.editarArchivo("a.txt", { viejo: "dos", nuevo: "tres" }).texto;
    expect(editado).toContain("Editado"); // que de verdad es el texto de una edicion que salio bien
    expect(restoDelResultado("editar_archivo", editado)).toBe("");
  });

  it("lo que el diff no dice se queda: el aviso de los saltos y los errores nuevos", () => {
    writeFileSync(path.join(carpeta, "b.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("b.txt");
    const conAviso = caja.editarArchivo("b.txt", { viejo: "dos", nuevo: "DOS" }).texto;
    expect(restoDelResultado("editar_archivo", conAviso)).toMatch(/^Aviso: el archivo mezclaba finales de linea/);

    const conErrores = `${caja.escribirArchivo("c.ts", "x\n").texto}\n\nTras este cambio, c.ts tiene 1 error(es) que antes no tenia`;
    expect(restoDelResultado("escribir_archivo", conErrores)).toBe("Tras este cambio, c.ts tiene 1 error(es) que antes no tenia");
  });

  it("la zona editada tampoco: el diff ya la ensena; lo de alrededor se queda", () => {
    writeFileSync(path.join(carpeta, "d.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("d.txt");
    const editado = caja.editarArchivo("d.txt", { viejo: "dos", nuevo: "DOS" }).texto;
    const conErrores = `${editado}\n\nTras este cambio, d.txt tiene 1 error(es) que antes no tenia`;
    expect(restoDelResultado("editar_archivo", conErrores)).toBe(
      "Aviso: el archivo mezclaba finales de linea; ahora son todos CRLF.\n\n" +
      "Tras este cambio, d.txt tiene 1 error(es) que antes no tenia",
    );
  });

  it("la linea de editar de ahora y la de los hilos de antes, las dos", () => {
    // [usuario, 12-11] Una edicion por llamada: la linea ya no dice «en N edicion(es)». Un
    // hilo guardado antes trae la de antes, y al reabrirlo tampoco se repite bajo el diff.
    const resumen = "\n(8 -> 8 caracteres, mismas lineas)";
    expect(restoDelResultado("editar_archivo", `Editado a.txt: 1 sustitucion(es).${resumen}`)).toBe("");
    expect(restoDelResultado("editar_archivo", `Editado a.txt: 2 sustitucion(es) en 2 edicion(es).${resumen}`)).toBe("");
  });

  it("un texto que no conoce se ensena entero: mejor de mas que comerse algo", () => {
    expect(restoDelResultado("editar_archivo", "otra cosa")).toBe("otra cosa");
  });
});
