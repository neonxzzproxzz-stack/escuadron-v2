/**
 * Antes de las pruebas: que `node_modules` sea el que pide `package-lock.json`.
 *
 * Tras fusionar una rama que cambia el lock, `node_modules` sigue con lo de antes
 * hasta `npm ci`, y la bateria corre con las versiones viejas sin decirlo: [medido
 * por el usuario, 31-10] salio `RUN v5.0.0` con el lock pidiendo 5.0.5, y el
 * agente seguia con el `zod` viejo. Mirarlo cuesta milisegundos (unos cuarenta
 * `package.json`), y lo corre npm antes de `test` y de `todo` (`pretest`,
 * `pretodo`).
 *
 * Lo opcional que falta no cuenta: los binarios de otras plataformas
 * (`@rolldown/binding-*`) estan en el lock y no se instalan. Lo opcional que SI
 * esta, con otra version, cuenta igual.
 *
 *   node pruebas/dependencias.mjs [carpeta]     por defecto, la de ahora
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const TOPE_LISTA = 8;

function comprobar(raiz) {
  let lock;
  try {
    lock = JSON.parse(readFileSync(path.join(raiz, "package-lock.json"), "utf8"));
  } catch (error) {
    return [`no se pudo leer package-lock.json: ${error.message}`];
  }
  const distintos = [];
  for (const [donde, entrada] of Object.entries(lock.packages ?? {})) {
    if (!donde.startsWith("node_modules/") || entrada.link) continue;
    const nombre = donde.slice(donde.lastIndexOf("node_modules/") + "node_modules/".length);
    const archivo = path.join(raiz, ...donde.split("/"), "package.json");
    if (!existsSync(archivo)) {
      if (!entrada.optional && !entrada.devOptional) distintos.push(`${nombre}: falta (pide ${entrada.version})`);
      continue;
    }
    let instalada;
    try {
      instalada = JSON.parse(readFileSync(archivo, "utf8")).version;
    } catch {
      instalada = "(su package.json no se lee)";
    }
    if (instalada !== entrada.version) distintos.push(`${nombre}: ${instalada} instalada, pide ${entrada.version}`);
  }
  return distintos;
}

const raiz = path.resolve(process.argv[2] ?? ".");
const distintos = comprobar(raiz);
if (distintos.length) {
  const lista = distintos.slice(0, TOPE_LISTA).map((d) => `    ${d}`);
  if (distintos.length > TOPE_LISTA) lista.push(`    ...y ${distintos.length - TOPE_LISTA} mas`);
  console.error(
    `\n  node_modules no es el que pide package-lock.json (${distintos.length}):\n${lista.join("\n")}\n\n` +
      "  Pasa tras fusionar una rama que cambia dependencias. Corre `npm.cmd ci` (en Git Bash,\n" +
      "  `npm ci`) y vuelve a lanzar las pruebas: con lo de antes se probaria otro codigo.\n",
  );
  // `exitCode` y no `process.exit()`: ver el mismo comentario en `medir.js`.
  process.exitCode = 1;
}
