/**
 * Como se lanza el selector de carpetas de Windows (`src/selector-carpeta.ts`).
 * El selector solo corre en Windows; su orden se mira en cualquier sistema.
 */

import { describe, expect, it } from "vitest";

import { ordenParaElegir } from "../src/selector-carpeta.js";

const EL_DE_SIEMPRE = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";

describe("la orden del selector de carpetas", () => {
  // Con el nombre suelto, `spawn` en Windows lo busca primero en la carpeta
  // actual: un `powershell.exe` de un repo bajado correria en vez del de Windows.
  it("lanza el PowerShell de Windows por su ruta entera, la de SystemRoot", () => {
    expect(ordenParaElegir({ SystemRoot: "D:\\WINNT" }).programa).toBe(
      "D:\\WINNT\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    );
  });

  it("sin SystemRoot, o vacia, el de C:\\Windows: nunca una ruta relativa, que tambien se busca desde la carpeta actual", () => {
    expect(ordenParaElegir({}).programa).toBe(EL_DE_SIEMPRE);
    expect(ordenParaElegir({ SystemRoot: "" }).programa).toBe(EL_DE_SIEMPRE);
  });
});
