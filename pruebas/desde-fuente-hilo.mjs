/**
 * La regla de `desde-fuente.mjs`, en la forma que pide `module.register`: un
 * modulo con un `resolve` ASINCRONO que Node carga en su hilo de cargadores.
 *
 * Solo se usa donde no hay `registerHooks` (Node < 22.15, y el suelo de
 * `engines` es 22.13). La decision vive en `aTs`, que importan las dos vias:
 * si cada una llevara su copia, un arreglo en una dejaria la otra probando
 * otra cosa.
 */

/**
 * El `.ts` que hay que probar en lugar de `especificador`, o null si ese error
 * no es el de un `.js` que falta tras no construir.
 */
export function aTs(especificador, error) {
  const relativo = especificador.startsWith("./") || especificador.startsWith("../");
  if (error?.code !== "ERR_MODULE_NOT_FOUND" || !relativo || !especificador.endsWith(".js")) return null;
  return `${especificador.slice(0, -3)}.ts`;
}

export async function resolve(especificador, contexto, siguiente) {
  try {
    return await siguiente(especificador, contexto);
  } catch (error) {
    const ts = aTs(especificador, error);
    if (!ts) throw error;
    return siguiente(ts, contexto);
  }
}
