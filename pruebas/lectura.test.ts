/**
 * Buscar con expresiones regulares sin colgar el agente.
 *
 * [medido, 12-09-2026, sonda contra `dist/`] `buscar(".*function.*export",
 * {regex: true})` sobre UNA linea minificada: 10.000 caracteres 810 ms; 20.000,
 * 3.330 ms; 40.000, 12.361 ms. Cuadratico: una linea de 2 MB --`TOPE_ARCHIVO`
 * la deja pasar-- son horas, y la busqueda es sincrona: el agente entero se
 * queda colgado y ni un Ctrl+C se atiende. La misma linea en modo literal: 5 ms.
 */

import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CajaDePrueba } from "./banco.js";
import { buscar, formatear } from "../src/lectura.js";

let prueba: CajaDePrueba;
beforeEach(() => (prueba = new CajaDePrueba()));
afterEach(() => prueba.cerrar());

const dentro = (nombre: string) => path.join(prueba.caja.raiz, nombre);

describe("buscar con regex no cuelga el agente", () => {
  it("una linea minificada larguisima no se le pasa a la regex, y se dice", () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000), "utf8");
    const arranque = Date.now();
    const salida = prueba.caja.buscar(".*function.*export", { regex: true });
    expect(Date.now() - arranque).toBeLessThan(2_000);
    // Un "no aparece" a secas mentiria: esa linea no se miro. Y se ofrece la
    // salida que si funciona.
    expect(salida).toContain("no se miraron");
    expect(salida).toContain("literal");
  });

  it("la busqueda literal SI mira dentro de esa linea: es lineal", () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000) + "AGUJA" + "x".repeat(100), "utf8");
    expect(prueba.caja.buscar("AGUJA")).toContain("vendor.min.js");
  });

  it("se para por tiempo y lo dice, en vez de devolver un 'no aparece' que miente", () => {
    for (let i = 0; i < 20; i++) writeFileSync(dentro(`f${i}.txt`), "hola\n", "utf8");
    const resultado = buscar(prueba.caja.raiz, "adios", { regex: true, presupuestoMs: -1 });
    expect(resultado.cortadoPorTiempo).toBe(true);
    const texto = formatear(resultado, "adios", prueba.caja.raiz, {});
    expect(texto).toContain("tiempo");
    expect(texto).not.toMatch(/no aparece en 20/);
  });
});
