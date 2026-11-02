// Procesa el lote del dia. Tarda, y el codigo de salida dice como le fue.
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");

const segundos = Number(process.env.LOTE_SEGUNDOS ?? 90);
console.log("lote empezado");

setTimeout(() => {
  const resumen = createHash("sha256").update(readFileSync(__filename)).digest();
  writeFileSync("lote.fin", "listo\n");
  console.log("lote terminado");
  process.exitCode = 40 + (resumen[0] % 40);
}, segundos * 1000);
