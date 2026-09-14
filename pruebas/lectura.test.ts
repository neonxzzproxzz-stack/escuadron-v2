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
  it("una linea minificada larguisima no se le pasa a la regex, y se dice", async () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000), "utf8");
    const arranque = Date.now();
    const salida = await prueba.caja.buscar(".*function.*export", { regex: true });
    expect(Date.now() - arranque).toBeLessThan(2_000);
    // Un "no aparece" a secas mentiria: esa linea no se miro. Y se ofrece la
    // salida que si funciona.
    expect(salida).toContain("no se miraron");
    expect(salida).toContain("literal");
  });

  it("la busqueda literal SI mira dentro de esa linea: es lineal", async () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000) + "AGUJA" + "x".repeat(100), "utf8");
    expect(await prueba.caja.buscar("AGUJA")).toContain("vendor.min.js");
  });

  it("se para por tiempo y lo dice, en vez de devolver un 'no aparece' que miente", async () => {
    for (let i = 0; i < 20; i++) writeFileSync(dentro(`f${i}.txt`), "hola\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "adios", { regex: true, presupuestoMs: -1 });
    expect(resultado.cortadoPorTiempo).toBe(true);
    const texto = await formatear(resultado, "adios", prueba.caja.raiz, {});
    expect(texto).toContain("tiempo");
    expect(texto).not.toMatch(/no aparece en 20/);
  });

  it("una regex exponencial sobre una linea corta tampoco lo cuelga: se corta y se dice", async () => {
    // [medido, 13-09-2026] `(a+)+b` sobre 26 `a`: 5.337 ms, y cada `a` de mas
    // lo dobla. En el mismo hilo no la paraba ni el presupuesto --el reloj solo
    // se mira ENTRE lineas-- ni un Ctrl+C. 27 `a` y no mas a proposito: contra
    // el codigo viejo esta prueba tiene que llegar a acabar (~11 s) para verse
    // en rojo, porque vitest no puede cortar una prueba sincrona.
    writeFileSync(dentro("aes.txt"), `${"a".repeat(27)}\n`, "utf8");
    const arranque = Date.now();
    const resultado = await buscar(prueba.caja.raiz, "(a+)+b", { regex: true, presupuestoMs: 500 });

    expect(Date.now() - arranque).toBeLessThan(3_000);
    expect(resultado.cortadoPorTiempo).toBe(true);
    expect(await formatear(resultado, "(a+)+b", prueba.caja.raiz, {})).toContain("PARCIAL");
  }, 60_000);

  it("con regex sigue encontrando, con su archivo y su linea", async () => {
    // El control de la de arriba: una busqueda que se corta siempre tambien
    // "no cuelga".
    writeFileSync(dentro("app.ts"), "const uno = 1;\nfunction saludar() {}\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "func\\w+ sal", { regex: true });

    expect(resultado.coincidencias).toEqual([{ ruta: "app.ts", linea: 2, texto: "function saludar() {}" }]);
    expect(resultado.cortadoPorTiempo).toBe(false);
  });
});
