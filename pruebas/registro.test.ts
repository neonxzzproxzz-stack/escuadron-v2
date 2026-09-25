/**
 * El registro de la app: los `error` y los `aviso` de la ventana, en un
 * archivo que sobrevive a cerrarla.
 *
 * [medido, 25-09-2026] El hilo 20260925-051538-7ad0 murio en la ventana por un
 * fallo al hablar con el modelo, y el texto del proveedor no quedo en ningun
 * sitio: vivia solo en el registro en memoria del servidor, y no salia ni por
 * stdout ni por stderr.
 *
 * Todo en una carpeta temporal propia, nunca en la de datos de la app: fuera de
 * las pruebas es la del usuario (ver `pruebas/aislar.ts`).
 */

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { carpetaDeHilos } from "../src/hilos.js";
import { anadirAlRegistro, lineaDeRegistro, rutaDelRegistro } from "../src/registro.js";

let base: string;
/** En una subcarpeta que aun no existe: la primera vez, la de datos tampoco existe. */
let archivo: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-registro-"));
  archivo = path.join(base, "escuadron", "registro.log");
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

const CONTEXTO = { modelo: "nvidia/nemotron-3-ultra-550b-a55b", carpeta: "C:\\Users\\samuel\\trabajo" };
const HORA = new Date("2026-09-25T05:15:38.123Z");

/** Las lineas de un archivo del registro. La ultima termina en salto: no queda una a medias. */
function lineasDe(ruta: string): string[] {
  const texto = readFileSync(ruta, "utf8");
  expect(texto.endsWith("\n")).toBe(true);
  return texto.slice(0, -1).split("\n");
}

const apuntar = (texto: string, tipo = "error", secretos: string[] = [], tope?: number): void =>
  anadirAlRegistro(archivo, lineaDeRegistro({ tipo, texto }, CONTEXTO, secretos, HORA), tope);

describe("el registro de la app", () => {
  it("anade una linea por evento: la hora, el tipo, el modelo, la carpeta y el texto", () => {
    apuntar("Error: 503 Service temporarily overloaded");
    apuntar("reintento 1/3 en 2s", "aviso");

    const lineas = lineasDe(archivo);
    expect(lineas).toHaveLength(2);
    expect(lineas[0]!.split("\t")).toEqual([
      "2026-09-25T05:15:38.123Z",
      "error",
      CONTEXTO.modelo,
      CONTEXTO.carpeta,
      "Error: 503 Service temporarily overloaded",
    ]);
    expect(lineas[1]!.split("\t")[1]).toBe("aviso");
  });

  it("los saltos de linea (y los tabuladores) del texto se escapan: un evento es una linea", () => {
    apuntar('Error: 503\n{"detail":"overloaded"}\r\nfin\tsuelto\rcr');
    apuntar("la siguiente");

    const lineas = lineasDe(archivo);
    expect(lineas).toHaveLength(2);
    const campos = lineas[0]!.split("\t");
    expect(campos).toHaveLength(5);
    expect(campos[4]).toBe('Error: 503\\n{"detail":"overloaded"}\\nfin\\tsuelto\\rcr');
  });

  it("la clave no se escribe: cada aparicion se tapa con ***", () => {
    const clave = "nvapi-ABCDEFGH12345678";
    apuntar(`401 Unauthorized: la clave ${clave} no vale (${clave})`, "error", [clave]);
    // Justo 8 caracteres ya es una clave.
    apuntar("otra: abcd1234 fin", "error", ["abcd1234"]);
    // Si una contiene a otra, la larga va primero: al reves quedaria su cola a la vista.
    apuntar("dos: abcdefgh-XYZ12345", "error", ["abcdefgh", "abcdefgh-XYZ12345"]);

    const escrito = readFileSync(archivo, "utf8");
    expect(escrito).not.toContain(clave);
    expect(escrito).not.toContain("abcd1234");
    const [primera, segunda, tercera] = lineasDe(archivo);
    expect(primera!.split("\t")[4]).toBe("401 Unauthorized: la clave *** no vale (***)");
    expect(segunda!.split("\t")[4]).toBe("otra: *** fin");
    expect(tercera!.split("\t")[4]).toBe("dos: ***");
  });

  it("una clave vacia o de menos de 8 caracteres no se tapa: taparia medio texto", () => {
    apuntar("abc 1234567 def", "error", ["", "1234567"]);

    expect(lineasDe(archivo)[0]!.split("\t")[4]).toBe("abc 1234567 def");
  });

  it("pasado el tope, el archivo pasa a registro.1.log (pisando el anterior) y se empieza otro", () => {
    // Las lineas miden lo mismo: con este tope caben dos por archivo. El tope se
    // inyecta; 1 MB de verdad no hace falta para ver la rotacion.
    const largo = Buffer.byteLength(`${lineaDeRegistro({ tipo: "error", texto: "evento 0" }, CONTEXTO, [], HORA)}\n`);
    const tope = 2 * largo + 10;
    for (let n = 1; n <= 5; n++) apuntar(`evento ${n}`, "error", [], tope);

    const rotado = path.join(path.dirname(archivo), "registro.1.log");
    expect(lineasDe(rotado).map((l) => l.split("\t")[4])).toEqual(["evento 3", "evento 4"]);
    expect(lineasDe(archivo).map((l) => l.split("\t")[4])).toEqual(["evento 5"]);
    // Solo dos archivos: el viejo se pisa, no se acumulan.
    expect(readdirSync(path.dirname(archivo)).sort()).toEqual(["registro.1.log", "registro.log"]);
    expect(statSync(rotado).size).toBeLessThanOrEqual(tope);
  });

  it("una linea que sola pasa del tope se escribe igual, tambien la primera", () => {
    // Sin archivo previo no hay nada que renombrar: renombrar igual lanzaria
    // ENOENT y el evento se perderia por largo.
    apuntar("primera, mas larga que el tope", "error", [], 10);
    apuntar("segunda, tambien", "error", [], 10);

    const rotado = path.join(path.dirname(archivo), "registro.1.log");
    expect(lineasDe(rotado).map((l) => l.split("\t")[4])).toEqual(["primera, mas larga que el tope"]);
    expect(lineasDe(archivo).map((l) => l.split("\t")[4])).toEqual(["segunda, tambien"]);
  });

  it("vive en la carpeta de datos de la app, al lado de los hilos", () => {
    const ruta = rutaDelRegistro();
    expect(path.basename(ruta)).toBe("registro.log");
    expect(path.dirname(ruta)).toBe(path.dirname(carpetaDeHilos()));
  });
});
