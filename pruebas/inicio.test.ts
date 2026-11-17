/**
 * El inicio de la ventana en el tema oscuro: la ficha de la carpeta y el «hace
 * cuanto» de «Seguir con…» (usuario, 06-11-2026). Puro, porque la ventana no
 * tiene pruebas de DOM. Lo que se sujeta: la ficha no promete lo que la caja no
 * cumple (encierro, deshacer, correr en modo plan).
 */

import { describe, expect, it } from "vitest";

import type { FichaDeCarpeta } from "../src/eventos.js";
import { PERMITIDOS } from "../src/caja.js";
import { excepcionesDe, filasDeLaFicha, haceCuanto } from "../src/ventana/inicio.js";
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

describe("lo que se sale de lo normal en esta carpeta (los chips junto a la carpeta)", () => {
  it("en una carpeta normal no sale nada: lo de siempre no se explica cada vez", () => {
    expect(excepcionesDe(FICHA, false)).toEqual([]);
    expect(excepcionesDe(FICHA, true)).toEqual([]);
  });

  it("sin puntos de retorno, un aviso que dice por que y que no habra boton para volver", () => {
    const [sin] = excepcionesDe({ ...FICHA, deshacer: "no hay git en este equipo, y los puntos de retorno lo necesitan" }, false);

    expect(sin).toMatchObject({ chip: "Sin deshacer", alerta: true });
    expect(sin?.texto).toMatch(/^No hay git en este equipo/);
    expect(sin?.texto).toMatch(/Volver a antes de este mensaje/);
  });

  it("las reglas del proyecto y lo aprobado aqui, contados y con sus nombres", () => {
    const lista = excepcionesDe({ ...FICHA, prohibe: ["borrar", "correr(npm publish *)"], aprobados: ["docker"] }, false);

    expect(lista.map((x) => x.chip)).toEqual(["escuadron.json · 2 reglas", "1 aprobado aquí"]);
    expect(lista[0]?.codigos).toEqual(["borrar", "correr(npm publish *)"]);
    expect(lista[1]?.codigos).toEqual(["docker"]);
    expect(excepcionesDe({ ...FICHA, prohibe: ["borrar"] }, false)[0]?.chip).toBe("escuadron.json · 1 regla");
  });

  it("los riesgos van primero: deshacer y node sin caja delante de los datos", () => {
    const lista = excepcionesDe({ ...FICHA, deshacer: "x", nodeEncerrado: false, prohibe: ["borrar"], aprobados: ["make"] }, false);

    expect(lista.map((x) => x.alerta)).toEqual([true, true, false, false]);
    expect(lista[1]?.chip).toBe("node sin caja");
  });

  it("en modo plan no corre ni escribe: solo cuentan las reglas del proyecto", () => {
    const lista = excepcionesDe({ ...FICHA, deshacer: "x", nodeEncerrado: false, prohibe: ["leer_archivo(secretos/*)"], aprobados: ["make"] }, true);

    expect(lista.map((x) => x.chip)).toEqual(["escuadron.json · 1 regla"]);
  });
});

/**
 * Una conversacion que lleva Claude Code (plan del 16-11): ahi no manda la caja de
 * escuadron, y la ficha no puede decir lo que dice de ella. Los textos son los del
 * plan, y aun son del usuario (su decision 4): lo que se sujeta es lo que NO puede
 * decir, no cada palabra.
 */
describe("una conversacion que lleva Claude Code", () => {
  // La que dara su motor: sin lista, sin node encerrado, sin puntos de retorno.
  const DE_CLAUDE: FichaDeCarpeta = {
    raiz: FICHA.raiz,
    programas: [],
    aprobados: [],
    nodeEncerrado: false,
    deshacer: "una sesión de Claude Code no guarda puntos de retorno",
    prohibe: [],
    motor: "claude",
  };

  it("dice que no hay caja ni deshacer, y nada de node", () => {
    const lista = excepcionesDe(DE_CLAUDE, false);
    const filas = filasDeLaFicha(DE_CLAUDE, false);

    expect(lista.map((x) => x.chip)).toEqual(["Sin la caja de escuadron"]);
    expect(lista[0]).toMatchObject({ alerta: true, titulo: "Aquí manda Claude Code" });
    expect(lista[0]?.texto).toMatch(/no se puede deshacer/);
    expect(rotulos(filas)).toEqual(["Archivos", "Corre", "Deshacer"]);
    expect(fila(filas, "Deshacer")?.texto).toBe("no hay puntos de retorno");
    // Ni la caja de node ni la lista blanca: no son de esta conversacion.
    expect(JSON.stringify([lista, filas])).not.toMatch(/node|python/);
  });

  it("en modo plan solo lee y no corre nada; el chip sigue, porque manda Claude Code igual", () => {
    const filas = filasDeLaFicha(DE_CLAUDE, true);

    expect(filas.map((f) => [f.rotulo, f.texto])).toEqual([["Archivos", "solo lee"], ["Corre", "nada en modo plan"]]);
    expect(excepcionesDe(DE_CLAUDE, true).map((x) => x.chip)).toEqual(["Sin la caja de escuadron"]);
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
