/**
 * El diff de lo que una herramienta le hizo a un archivo: de aqui salen el
 * «+10 −13» que la ventana pone junto a «Editó estilo.css» y las lineas que
 * ensena al abrir la fila. Unas cuentas que no cuadran se ven a la primera
 * (son las que la persona compara con su editor), asi que se prueban contra
 * una LCS hecha a mano, no contra lo que devuelva el codigo.
 */

import { describe, expect, it } from "vitest";

import { CONTEXTO, TOPE_LARGO_DE_LINEA, TOPE_LINEAS_ENSENADAS, diferencia } from "../src/diferencia.js";

/** Las lineas 1..n, cada una distinta: un archivo donde nada casa por casualidad. */
const numeradas = (n: number, prefijo = "linea"): string[] => Array.from({ length: n }, (_, i) => `${prefijo} ${i + 1}`);
const texto = (lineas: string[]): string => lineas.map((l) => `${l}\n`).join("");

describe("las cuentas", () => {
  it("un archivo nuevo es todo anadido, y lo dice", () => {
    const cambio = diferencia(null, "a\nb\nc\n");
    expect(cambio).toMatchObject({ creado: true, anadidas: 3, quitadas: 0, sinEnsenar: 0, aproximado: false });
    expect(cambio.tramos).toEqual([
      [
        { tipo: "+", n: 1, texto: "a" },
        { tipo: "+", n: 2, texto: "b" },
        { tipo: "+", n: 3, texto: "c" },
      ],
    ]);
  });

  it("un archivo nuevo y vacio no tiene lineas", () => {
    expect(diferencia(null, "")).toMatchObject({ creado: true, anadidas: 0, quitadas: 0, tramos: [] });
  });

  it("lo que no cambia no cuenta, ni sale", () => {
    const igual = texto(numeradas(50));
    expect(diferencia(igual, igual)).toMatchObject({ creado: false, anadidas: 0, quitadas: 0, tramos: [] });
  });

  it("CRLF, el BOM y el salto del final no son cambios: el archivo se lee igual", () => {
    // `editarArchivo` compara en LF y sin BOM (`edicion.cargar`); `escribirArchivo`
    // lee el viejo tal cual del disco. Sin normalizar, reescribir un CRLF con el
    // mismo texto salia como el archivo entero quitado y vuelto a poner.
    expect(diferencia("\uFEFFa\r\nb\r\n", "a\nb\n")).toMatchObject({ anadidas: 0, quitadas: 0 });
    expect(diferencia("a\nb", "a\nb\n")).toMatchObject({ anadidas: 0, quitadas: 0 });
  });

  it("una linea cambiada en medio es una quitada y una anadida, con su contexto y sus numeros", () => {
    const antes = numeradas(20);
    const despues = [...antes];
    despues[9] = "la diez, cambiada";
    const cambio = diferencia(texto(antes), texto(despues));
    expect(cambio).toMatchObject({ anadidas: 1, quitadas: 1 });
    expect(cambio.tramos).toEqual([
      [
        { tipo: "=", n: 7, texto: "linea 7" },
        { tipo: "=", n: 8, texto: "linea 8" },
        { tipo: "=", n: 9, texto: "linea 9" },
        // La quitada con su numero en el viejo, la anadida con el del nuevo: los dos son el 10.
        { tipo: "-", n: 10, texto: "linea 10" },
        { tipo: "+", n: 10, texto: "la diez, cambiada" },
        { tipo: "=", n: 11, texto: "linea 11" },
        { tipo: "=", n: 12, texto: "linea 12" },
        { tipo: "=", n: 13, texto: "linea 13" },
      ],
    ]);
  });

  it("los numeros siguen al archivo NUEVO tras lineas anadidas antes", () => {
    const antes = numeradas(30);
    const despues = [...antes.slice(0, 2), "nueva A", "nueva B", ...antes.slice(2)];
    despues[22] = "cambiada"; // era «linea 21», ahora en la posicion 23 del nuevo
    const cambio = diferencia(texto(antes), texto(despues));
    expect(cambio).toMatchObject({ anadidas: 3, quitadas: 1 });
    const segundo = cambio.tramos[1]!;
    expect(segundo.find((l) => l.tipo === "-")).toEqual({ tipo: "-", n: 21, texto: "linea 21" });
    expect(segundo.find((l) => l.tipo === "+")).toEqual({ tipo: "+", n: 23, texto: "cambiada" });
  });

  it("dos cambios lejos son dos tramos; con poco entre medias, uno solo", () => {
    const antes = numeradas(40);
    const lejos = [...antes];
    lejos[4] = "x";
    lejos[30] = "y";
    expect(diferencia(texto(antes), texto(lejos)).tramos).toHaveLength(2);

    const cerca = [...antes];
    cerca[4] = "x";
    // Seis iguales entre medias: el contexto de uno toca el del otro, como en git.
    cerca[4 + 2 * CONTEXTO + 1] = "y";
    expect(diferencia(texto(antes), texto(cerca)).tramos).toHaveLength(1);
  });

  it("las cuentas son las minimas: las de una LCS hecha a mano, en cien archivos al azar", () => {
    // Con tres lineas posibles casan muchas por casualidad: es donde un diff
    // descuidado cuenta de mas.
    let semilla = 7;
    const azar = (): number => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const archivo = (): string[] => Array.from({ length: Math.floor(azar() * 25) }, () => "abc"[Math.floor(azar() * 3)]!);
    for (let vez = 0; vez < 100; vez++) {
      const a = archivo();
      const b = archivo();
      const comun = lcs(a, b);
      const cambio = diferencia(texto(a), texto(b));
      expect({ quitadas: cambio.quitadas, anadidas: cambio.anadidas }).toEqual({
        quitadas: a.length - comun,
        anadidas: b.length - comun,
      });
      // Y lo ensenado cuadra con lo contado (aqui todo cabe).
      const lineas = cambio.tramos.flat();
      expect(lineas.filter((l) => l.tipo === "-")).toHaveLength(cambio.quitadas);
      expect(lineas.filter((l) => l.tipo === "+")).toHaveLength(cambio.anadidas);
    }
  });
});

describe("los topes", () => {
  it("se ensenan como mucho TOPE_LINEAS_ENSENADAS lineas, y se dice cuantas faltan; las cuentas, enteras", () => {
    const cambio = diferencia(null, texto(numeradas(1000)));
    expect(cambio.anadidas).toBe(1000);
    expect(cambio.tramos.flat()).toHaveLength(TOPE_LINEAS_ENSENADAS);
    expect(cambio.sinEnsenar).toBe(1000 - TOPE_LINEAS_ENSENADAS);
  });

  it("una linea larguisima se corta con puntos suspensivos", () => {
    const larga = "x".repeat(TOPE_LARGO_DE_LINEA * 3);
    const [linea] = diferencia(null, `${larga}\n`).tramos.flat();
    expect(linea!.texto).toHaveLength(TOPE_LARGO_DE_LINEA + 1);
    expect(linea!.texto.endsWith("…")).toBe(true);
  });

  it("un archivo grande con un cambio arriba y otro abajo sale exacto, no como todo cambiado", () => {
    // Recortar lo comun de los extremos no basta: entre los dos cambios quedan
    // miles de lineas iguales, y un diff que se rinde las contaria todas.
    const antes = numeradas(5000);
    const despues = [...antes];
    despues[3] = "arriba";
    despues[4990] = "abajo";
    const desde = Date.now();
    const cambio = diferencia(texto(antes), texto(despues));
    expect(cambio).toMatchObject({ anadidas: 2, quitadas: 2, aproximado: false });
    expect(Date.now() - desde).toBeLessThan(2000);
  });

  it("dos archivos que no se parecen en nada no se comparan linea a linea: se dice que es aproximado", () => {
    const desde = Date.now();
    const cambio = diferencia(texto(numeradas(4000, "vieja")), texto(numeradas(4000, "nueva")));
    expect(cambio).toMatchObject({ anadidas: 4000, quitadas: 4000, aproximado: true });
    expect(Date.now() - desde).toBeLessThan(2000);
  });
});

/** La longitud de la subsecuencia comun mas larga, por la tabla de siempre. */
function lcs(a: string[], b: string[]): number {
  const tabla = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      tabla[i]![j] = a[i - 1] === b[j - 1] ? tabla[i - 1]![j - 1]! + 1 : Math.max(tabla[i - 1]![j]!, tabla[i]![j - 1]!);
    }
  }
  return tabla[a.length]![b.length]!;
}
