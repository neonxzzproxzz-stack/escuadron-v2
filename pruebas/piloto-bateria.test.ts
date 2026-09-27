/**
 * Lo que el juez del piloto lee de la bateria, con salidas de verdad
 * (`muestras-piloto.ts`). Lo que importa es que no se crea un verde que no lo
 * es: el aborto nativo deja pruebas sin correr y ninguna fallada.
 */

import { describe, expect, it } from "vitest";

import { enUnaLinea, leerResumen, merecenRepetirse, veredicto } from "../src/piloto/bateria.js";
import { ABORTO, FALLOS, TIPOS, VERDE } from "./muestras-piloto.js";

describe("leerResumen", () => {
  it("la bateria verde de hoy: 538 pasan, 4 saltadas, 21 archivos, nada sin correr", () => {
    const r = leerResumen(VERDE);
    expect(r.pruebas).toEqual({ falladas: 0, pasadas: 538, saltadas: 4, total: 542, sinCorrer: 0 });
    expect(r.archivos).toMatchObject({ pasadas: 21, total: 21 });
    expect(veredicto(r, 0)).toBe("verde");
    expect(enUnaLinea(r)).toBe("538 pasan, 4 saltadas (542), 21 archivos");
  });

  it("el aborto nativo: ninguna fallada pero 42 sin correr, y NO es verde aunque el codigo fuera 0", () => {
    const r = leerResumen(ABORTO);
    expect(r.pruebas).toEqual({ falladas: 0, pasadas: 496, saltadas: 4, total: 542, sinCorrer: 42 });
    expect(r.abortos).toEqual(["C:/repo/pruebas/servidor.test.ts"]);
    expect(r.errores).toBe(1);
    expect(veredicto(r, 1)).toBe("aborto-nativo");
    expect(veredicto(r, 0)).toBe("aborto-nativo");
    expect(merecenRepetirse("aborto-nativo")).toBe(true);
    expect(enUnaLinea(r)).toContain("42 SIN CORRER");
  });

  it("una asercion fallada con un plazo al lado es rojo, no plazo: la asercion no es de la maquina", () => {
    const r = leerResumen(FALLOS);
    expect(r.pruebas).toMatchObject({ falladas: 2, pasadas: 2, saltadas: 1, total: 5 });
    expect(r.falladas).toEqual(["a.test.ts > falla", "a.test.ts > plazo"]);
    expect(r.porPlazo).toBe(1);
    expect(veredicto(r, 1)).toBe("rojo");
    expect(merecenRepetirse("rojo")).toBe(false);
  });

  it("si todo lo fallado es por plazo, se repite antes de creerlo", () => {
    const soloPlazo = FALLOS.replace(/ FAIL {2}a\.test\.ts > falla[\s\S]*?\[1\/2\]⎯\n/, "")
      .replace("Tests  2 failed | 2 passed", "Tests  1 failed | 3 passed");
    const r = leerResumen(soloPlazo);
    expect(r.falladas).toEqual(["a.test.ts > plazo"]);
    expect(veredicto(r, 1)).toBe("plazo");
  });

  it("un error de tipos gana a todo: vitest no llego a correr", () => {
    const r = leerResumen(TIPOS);
    expect(r.erroresDeTipos).toBe(1);
    expect(r.pruebas).toBeNull();
    expect(veredicto(r, 2)).toBe("tipos");
  });

  it("sin resumen no hay veredicto verde, aunque el codigo sea 0", () => {
    expect(veredicto(leerResumen("npm ERR! algo raro\n"), 0)).toBe("sin-resumen");
  });

  it("con dos baterias en la misma salida, vale la ULTIMA", () => {
    const r = leerResumen(ABORTO + "\n" + VERDE);
    expect(r.pruebas?.pasadas).toBe(538);
  });

  it("codigo distinto de 0 con un resumen limpio no es verde", () => {
    expect(veredicto(leerResumen(VERDE), 1)).toBe("rojo");
  });
});
