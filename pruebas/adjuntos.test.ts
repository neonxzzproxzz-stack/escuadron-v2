/**
 * Los archivos adjuntos de la ventana (el «+» de la caja): que se admite y el
 * formato con el que viajan dentro del mensaje del usuario.
 *
 * El formato se tiene que poder deshacer: al repintar un hilo, la persona ve su
 * mensaje y una ficha por archivo. Si `separarAdjuntos` no reconoce un bloque,
 * le sale el contenido entero como si lo hubiera escrito; si reconoce lo que no
 * es, le esconde parte de lo que escribio.
 */

import { describe, expect, it } from "vitest";

import { TOPE_CARACTERES_LECTURA, TOPE_LINEA_LECTURA } from "../src/lectura.js";
import {
  TOPE_ADJUNTOS, TOPE_CARACTERES_ADJUNTOS, TOPE_LINEAS_ADJUNTO, TOPE_LINEA_ADJUNTO, conAdjuntos, esImagen,
  normalizarAdjunto, revisarAdjunto, revisarAdjuntos, separarAdjuntos,
} from "../src/ventana/adjuntos.js";

describe("el mensaje con archivos se deshace en lo escrito y sus fichas", () => {
  it("lo escrito, y cada archivo con su nombre y sus lineas", () => {
    const mensaje = conAdjuntos("revisa esto", [
      { nombre: "notas.txt", contenido: "uno\ndos\ntres\n" },
      { nombre: "datos.csv", contenido: "a,b\n1,2" },
    ]);
    expect(mensaje).toContain("uno\ndos\ntres");
    expect(separarAdjuntos(mensaje)).toEqual({
      texto: "revisa esto",
      adjuntos: [
        { nombre: "notas.txt", lineas: 3 },
        { nombre: "datos.csv", lineas: 2 },
      ],
    });
  });

  it("sin texto, solo los archivos", () => {
    const mensaje = conAdjuntos("  ", [{ nombre: "a.md", contenido: "# hola" }]);
    expect(separarAdjuntos(mensaje)).toEqual({ texto: "", adjuntos: [{ nombre: "a.md", lineas: 1 }] });
  });

  it("sin archivos, el mensaje no cambia", () => {
    expect(conAdjuntos("  hola  ", [])).toBe("  hola  ");
    expect(separarAdjuntos("hola")).toEqual({ texto: "hola", adjuntos: [] });
  });

  it("un archivo con vallas de markdown dentro no cierra la suya antes de tiempo", () => {
    const contenido = "texto\n```ts\nconst a = 1;\n```\ny ````cuatro````\n";
    const mensaje = conAdjuntos("mira", [{ nombre: "LEEME.md", contenido }, { nombre: "b.txt", contenido: "b" }]);
    expect(mensaje).toContain("`````\n" + contenido.trimEnd() + "\n`````");
    expect(separarAdjuntos(mensaje).adjuntos).toEqual([
      { nombre: "LEEME.md", lineas: 5 },
      { nombre: "b.txt", lineas: 1 },
    ]);
  });

  it("lo escrito que se PARECE a un archivo adjunto sigue siendo lo escrito", () => {
    const citado = "Archivo adjunto por el usuario: x.txt (va entero aquí; no tiene por qué estar en la carpeta de trabajo)";
    // Sin vallas detras, no es un bloque: no se esconde nada.
    expect(separarAdjuntos(`que significa esto?\n\n${citado}`).adjuntos).toEqual([]);
    expect(separarAdjuntos(`que significa esto?\n\n${citado}\n\`\`\`\nhola`).adjuntos).toEqual([]);
    // Y con un archivo de verdad detras, lo citado se queda en el texto.
    const mensaje = conAdjuntos(`${citado}\n\nhola`, [{ nombre: "y.txt", contenido: "y" }]);
    expect(separarAdjuntos(mensaje)).toEqual({ texto: `${citado}\n\nhola`, adjuntos: [{ nombre: "y.txt", lineas: 1 }] });
  });

  it("texto despues del ultimo archivo: no es un mensaje de la ventana, sale entero", () => {
    const mensaje = conAdjuntos("hola", [{ nombre: "a.txt", contenido: "a" }]) + "\n\nP.D.: otra cosa";
    expect(separarAdjuntos(mensaje)).toEqual({ texto: mensaje, adjuntos: [] });
  });
});

describe("que se admite", () => {
  it("texto y codigo, si", () => {
    expect(revisarAdjunto("app.ts", "export const a = 1;\n")).toBeNull();
  });

  it("un binario, un vacio o un nombre con salto de linea, no, y se dice por que", () => {
    expect(revisarAdjunto("foto.bin", "PNG\u0000\u0001")).toMatch(/no es texto/);
    expect(revisarAdjunto("vacio.txt", "")).toMatch(/vacío/);
    // El nombre va en la linea de la cabecera: un salto la partiria.
    expect(revisarAdjunto("a\nb.txt", "x")).toMatch(/carácter de control/);
  });

  it("los tres ejes: caracteres, lineas y largo de linea; y el que pasa dice que hacer", () => {
    const largo = revisarAdjunto("grande.txt", "x".repeat(TOPE_CARACTERES_ADJUNTOS + 1));
    expect(largo).toMatch(/caracteres/);
    expect(largo).toMatch(/pídele al agente que lo lea/);
    expect(revisarAdjunto("filas.csv", "1\n".repeat(TOPE_LINEAS_ADJUNTO + 1))).toMatch(/líneas/);
    expect(revisarAdjunto("filas.csv", "1\n".repeat(TOPE_LINEAS_ADJUNTO))).toBeNull();
    expect(revisarAdjunto("app.min.js", "x".repeat(TOPE_LINEA_ADJUNTO + 1))).toMatch(/minificado/);
  });

  it("no entra mas de lo que entraria leyendolo: los topes no pasan de los de `leer`", () => {
    expect(TOPE_CARACTERES_ADJUNTOS).toBeLessThanOrEqual(TOPE_CARACTERES_LECTURA);
    expect(TOPE_LINEA_ADJUNTO).toBeLessThanOrEqual(TOPE_LINEA_LECTURA);
  });

  it("las imagenes se reconocen, por el tipo o por la extension; un SVG no es una", () => {
    expect(esImagen("captura.png", "image/png")).toBe(true);
    expect(esImagen("FOTO.JPG")).toBe(true);
    expect(esImagen("logo.svg", "image/svg+xml")).toBe(false);
    expect(esImagen("notas.txt", "text/plain")).toBe(false);
  });

  it("sin BOM y con saltos \\n: los \\r no viajan", () => {
    expect(normalizarAdjunto("\uFEFFa\r\nb\rc\n")).toBe("a\nb\nc\n");
  });
});

describe("lo que llega al servidor se revisa entero", () => {
  it("la forma, cuantos son y entre todos", () => {
    expect(revisarAdjuntos("a.txt")).toEqual({ motivo: expect.stringMatching(/lista/) });
    expect(revisarAdjuntos([{ nombre: "a.txt" }])).toEqual({ motivo: expect.stringMatching(/nombre, contenido/) });
    const muchos = Array.from({ length: TOPE_ADJUNTOS + 1 }, (_, i) => ({ nombre: `${i}.txt`, contenido: "x" }));
    expect(revisarAdjuntos(muchos)).toEqual({ motivo: expect.stringMatching(/tope es 10/) });
    // Algo mas de la mitad del tope, en lineas de 1.000: cada uno cabe solo, los dos juntos no.
    const mitad = `${"x".repeat(999)}\n`.repeat(Math.ceil(TOPE_CARACTERES_ADJUNTOS / 2_000) + 1);
    expect(revisarAdjuntos([{ nombre: "a.txt", contenido: mitad }])).toHaveProperty("adjuntos");
    expect(revisarAdjuntos([
      { nombre: "a.txt", contenido: mitad },
      { nombre: "b.txt", contenido: mitad },
    ])).toEqual({ motivo: expect.stringMatching(/entre todos/) });
  });

  it("devuelve los contenidos normalizados, que son los que viajan", () => {
    expect(revisarAdjuntos([{ nombre: "a.txt", contenido: "\uFEFFa\r\nb" }])).toEqual({
      adjuntos: [{ nombre: "a.txt", contenido: "a\nb" }],
    });
  });
});
