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
import type { CambioDeArchivo } from "../src/eventos.js";
import { conMas, type Resultado } from "../src/resultado.js";
import { datosPorElTexto } from "../src/resultados-viejos.js";
import { VERBOS, cuentas, filaAcabada, verbo } from "../src/ventana/filas.js";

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

  /** Un cambio cualquiera: con el, la fila ensena el diff y debajo lo que el diff no dice. */
  const CAMBIO: CambioDeArchivo = { creado: false, anadidas: 1, quitadas: 1, tramos: [], sinEnsenar: 0, aproximado: false };
  /** Lo que sale bajo el diff, por los datos del resultado; "" si nada. */
  const debajo = ({ texto, datos }: Resultado): string => filaAcabada({ texto, datos, cambio: CAMBIO }).cuerpo ?? "";
  /** Lo mismo con un texto de un hilo de antes, con los datos que le pone `leerHilo`. */
  const debajoDeAntes = (nombre: string, texto: string): string => debajo({ texto, datos: datosPorElTexto(nombre, texto) });
  /** Los errores nuevos, como los anade `conErroresNuevos` (`herramientas.ts`). */
  const conErrores = (r: Resultado, ruta: string): Resultado =>
    conMas(r, [{ es: "texto", texto: `\n\nTras este cambio, ${ruta} tiene 1 error(es) que antes no tenia` }]);

  // Con los datos de la caja de verdad: si un dia cambian, esto sale en rojo y
  // no una ventana que repite «Editado a.txt: 1 sustitucion(es)…» debajo del diff.
  it("sin la linea que ya dice el diff, al escribir y al editar", () => {
    expect(debajo(caja.escribirArchivo("a.txt", "uno\ndos\n"))).toBe("");
    caja.leerArchivo("a.txt");
    const editado = caja.editarArchivo("a.txt", { viejo: "dos", nuevo: "tres" });
    expect(editado.texto).toContain("Editado"); // que de verdad es el texto de una edicion que salio bien
    expect(debajo(editado)).toBe("");
  });

  it("lo que el diff no dice se queda: el aviso de los saltos y los errores nuevos", () => {
    writeFileSync(path.join(carpeta, "b.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("b.txt");
    const conAviso = caja.editarArchivo("b.txt", { viejo: "dos", nuevo: "DOS" });
    expect(debajo(conAviso)).toMatch(/^Aviso: el archivo mezclaba finales de linea/);
    expect(debajo(conErrores(caja.escribirArchivo("c.ts", "x\n"), "c.ts"))).toBe(
      "Tras este cambio, c.ts tiene 1 error(es) que antes no tenia",
    );
  });

  it("la zona editada tampoco: el diff ya la ensena; lo de alrededor se queda", () => {
    writeFileSync(path.join(carpeta, "d.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("d.txt");
    const editado = caja.editarArchivo("d.txt", { viejo: "dos", nuevo: "DOS" });
    expect(editado.texto).toContain("Asi queda"); // que de verdad trae la zona
    expect(debajo(conErrores(editado, "d.txt"))).toBe(
      "Aviso: el archivo mezclaba finales de linea; ahora son todos CRLF.\n\n" +
      "Tras este cambio, d.txt tiene 1 error(es) que antes no tenia",
    );
  });

  it("en un hilo de antes, la linea de editar de entonces y la de antes del 12-11, las dos", () => {
    // [usuario, 12-11] Una edicion por llamada: la linea ya no dice «en N edicion(es)». Un
    // hilo guardado antes trae la de antes, y al reabrirlo tampoco se repite bajo el diff.
    const resumen = "\n(8 -> 8 caracteres, mismas lineas)";
    expect(debajoDeAntes("editar_archivo", `Editado a.txt: 1 sustitucion(es).${resumen}`)).toBe("");
    expect(debajoDeAntes("editar_archivo", `Editado a.txt: 2 sustitucion(es) en 2 edicion(es).${resumen}`)).toBe("");
  });

  it("un texto de antes que no conoce se ensena entero: mejor de mas que comerse algo", () => {
    expect(debajoDeAntes("editar_archivo", "otra cosa")).toBe("otra cosa");
  });
});
