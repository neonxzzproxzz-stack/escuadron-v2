/**
 * Deja lanzar `src/cli.ts` como proceso de verdad sin construir `dist/`.
 *
 * `npm test` lee el fuente; si las pruebas de la CLI leyeran `dist/`, un
 * `src/` editado y sin construir pasaria en verde probando el codigo viejo.
 *
 * Dos piezas, y las dos hacen falta:
 *  - `--experimental-transform-types` (lo pone quien lanza): [medido, 14-09-2026,
 *    Node v24.15.0] con el modo por defecto, que solo borra tipos, `bucle.ts:242`
 *    revienta con ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX por las propiedades en el
 *    constructor (`readonly caja: Caja`).
 *  - Este gancho: el fuente importa `./caja.js`, que solo existe tras `tsc`. Si
 *    el `.js` no esta, se busca el `.ts` de al lado. Nada mas: un especificador
 *    que no es relativo, o un `.js` que si existe, pasa tal cual.
 */

import { registerHooks } from "node:module";

registerHooks({
  resolve(especificador, contexto, siguiente) {
    try {
      return siguiente(especificador, contexto);
    } catch (error) {
      const relativo = especificador.startsWith("./") || especificador.startsWith("../");
      if (error?.code !== "ERR_MODULE_NOT_FOUND" || !relativo || !especificador.endsWith(".js")) throw error;
      return siguiente(`${especificador.slice(0, -3)}.ts`, contexto);
    }
  },
});
