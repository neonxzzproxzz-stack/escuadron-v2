/**
 * Genera `banco/edicion/src/tarifas.js`, el archivo grande de la tarea `edicion`.
 *
 *   node banco/generar-tarifas.mjs
 *
 * Se guarda el generador, y no solo lo generado, porque el script del fixture
 * de `lectura` se perdio y rehacerlo a mano no era reproducible (handoff,
 * apendice).
 *
 * Lo que tiene que cumplir el archivo, cada cosa por lo que mide:
 *   - **Mas de 40 KB y mas de 800 lineas.** Reescribirlo entero no cabe en una
 *     respuesta, y leerlo sin rango devuelve el indice: obliga a la edicion
 *     quirurgica y a buscar.
 *   - **CRLF.** Una edicion que reescribe los finales de linea deja un diff de
 *     dos mil lineas: el juez lo suspende.
 *   - **Una trampa:** `RETENCION = 0.16` arriba del todo, y `16` en nombres de
 *     funcion. Un "cambia 0.16 por 0.21 en todas partes" rompe la retencion.
 *   - **`const IVA` no sale en el indice** (el esquema solo recoge funciones):
 *     hay que encontrarlo con `buscar`.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ZONAS = 350;
const DONDE_EL_IVA = 175;

const lineas = [
  "// Tarifas de envio y calculos de facturacion.",
  "// Generado por banco/generar-tarifas.mjs: no se edita a mano.",
  "'use strict';",
  "",
  "const RETENCION = 0.16; // retencion de profesionales, NO es el IVA",
  "",
];
for (let n = 1; n <= ZONAS; n++) {
  lineas.push(`function tarifaZona${n}(kilos) {`, `  const base = ${n} * 1.5;`,
    "  return Math.round(base * kilos * 100) / 100;", "}", "");
  if (n === DONDE_EL_IVA) {
    lineas.push("const IVA = 0.16; // IVA general", "", "function precioConIva(base) {",
      "  return base * (1 + IVA);", "}", "");
  }
}
lineas.push("module.exports = {", "  IVA,", "  RETENCION,", "  precioConIva,");
for (let n = 1; n <= ZONAS; n++) lineas.push(`  tarifaZona${n},`);
lineas.push("};", "");

const destino = path.join(path.dirname(fileURLToPath(import.meta.url)), "edicion", "src", "tarifas.js");
mkdirSync(path.dirname(destino), { recursive: true });
const texto = lineas.join("\r\n");
writeFileSync(destino, texto, "utf8");
console.log(`${destino}: ${lineas.length} lineas, ${(Buffer.byteLength(texto) / 1024).toFixed(1)} KB, CRLF`);
