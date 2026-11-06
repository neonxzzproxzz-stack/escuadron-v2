/**
 * El inicio de la ventana en el tema oscuro: la ficha de la carpeta y el «hace
 * cuanto» de «Seguir con…» (usuario, 06-11-2026). Puro, porque la ventana no
 * tiene pruebas de DOM. Lo que se sujeta: la ficha no promete lo que la caja no
 * cumple (encierro, deshacer, correr en modo plan).
 */

import { describe, expect, it } from "vitest";

import type { FichaDeCarpeta } from "../src/eventos.js";
import { PERMITIDOS } from "../src/caja.js";
import { filasDeLaFicha, haceCuanto } from "../src/ventana/inicio.js";
import type { FilaDeFicha } from "../src/ventana/inicio.js";

const FICHA: FichaDeCarpeta = {
  raiz: "C:\\Users\\samuel\\escuadron-v2",
  programas: [...PERMITIDOS],
  aprobados: [],
  nodeEncerrado: true,
  deshacer: null,
  prohibe: [],
};

const rotulos = (filas: FilaDeFicha[]): string[] => filas.map((f) => f.rotulo);
const fila = (filas: FilaDeFicha[], rotulo: string): FilaDeFicha | undefined => filas.find((f) => f.rotulo === rotulo);

describe("la ficha de la carpeta", () => {
  it("en Auto: donde escribe, que corre sin preguntar, que pregunta y si se puede deshacer", () => {
    const filas = filasDeLaFicha(FICHA, false);

    expect(rotulos(filas)).toEqual(["Archivos", "Corre sin preguntar", "Pregunta antes de", "Deshacer"]);
    expect(fila(filas, "Archivos")).toMatchObject({ texto: "lee y escribe solo dentro de", codigos: [FICHA.raiz] });
    expect(fila(filas, "Deshacer")?.texto).toMatch(/punto de retorno/);
  });

  it("a la vista, los programas de cada familia; los demas, detras de «y N más», sin perder ni repetir ninguno", () => {
    const corre = fila(filasDeLaFicha(FICHA, false), "Corre sin preguntar")!;

    expect(corre.codigos).toEqual(["node", "python", "git", "npm", "rg"]);
    expect([...corre.codigos!, ...corre.resto!].sort()).toEqual([...PERMITIDOS].sort());
    expect(corre.resto).not.toContain("node");
  });

  it("correr sin preguntar no es correr encerrado: se dice cual lo esta, y sin --permission, que ninguno", () => {
    expect(fila(filasDeLaFicha(FICHA, false), "Corre sin preguntar")?.nota).toMatch(/node no puede escribir fuera.*python, a medias/);
    const sinCaja = fila(filasDeLaFicha({ ...FICHA, nodeEncerrado: false }, false), "Corre sin preguntar")?.nota;
    expect(sinCaja).toMatch(/ninguno va encerrado/);
    expect(sinCaja).not.toMatch(/no puede escribir fuera/);
  });

  it("sin puntos de retorno no promete deshacer, y dice por que", () => {
    const deshacer = fila(filasDeLaFicha({ ...FICHA, deshacer: "no hay git en este equipo" }, false), "Deshacer");

    expect(deshacer).toMatchObject({ texto: "no hay puntos de retorno", nota: "no hay git en este equipo" });
  });

  it("lo aprobado aqui y lo que prohibe el proyecto, solo si hay", () => {
    const filas = filasDeLaFicha({ ...FICHA, aprobados: ["docker"], prohibe: ["correr(npm publish *)"] }, false);

    expect(fila(filas, "Aprobados aquí")?.codigos).toEqual(["docker"]);
    expect(fila(filas, "El proyecto prohíbe")).toMatchObject({ codigos: ["correr(npm publish *)"], nota: "escuadron.json" });
    expect(rotulos(filasDeLaFicha(FICHA, false))).not.toContain("Aprobados aquí");
    expect(rotulos(filasDeLaFicha(FICHA, false))).not.toContain("El proyecto prohíbe");
  });

  it("en modo plan no ensena lo que correria ni lo que se deshace: no corre ni escribe nada", () => {
    const filas = filasDeLaFicha({ ...FICHA, aprobados: ["docker"], prohibe: ["borrar"] }, true);

    expect(rotulos(filas)).toEqual(["Archivos", "Corre", "El proyecto prohíbe"]);
    expect(fila(filas, "Archivos")?.texto).toBe("solo lee, dentro de");
    expect(fila(filas, "Corre")?.texto).toMatch(/nada en modo plan/);
    expect(filas.flatMap((f) => f.codigos ?? [])).not.toContain("node");
  });
});

describe("hace cuanto, para «Seguir con…»", () => {
  const ahora = new Date("2026-11-06T18:00:00Z");
  const antes = (segundos: number): Date => new Date(ahora.getTime() - segundos * 1000);

  it("en la unidad que se lee de un vistazo", () => {
    expect(haceCuanto(antes(10), ahora)).toBe("ahora");
    expect(haceCuanto(antes(5 * 60), ahora)).toBe("hace 5 minutos");
    expect(haceCuanto(antes(2 * 3600), ahora)).toBe("hace 2 horas");
    expect(haceCuanto(antes(26 * 3600), ahora)).toBe("ayer");
    expect(haceCuanto(antes(3 * 86_400), ahora)).toBe("hace 3 días");
    expect(haceCuanto(antes(65 * 86_400), ahora)).toBe("hace 2 meses");
  });
});
