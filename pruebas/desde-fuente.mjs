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
 *
 * **Dos formas de engancharse, segun el Node.** `registerHooks` (sincrono, en el
 * mismo hilo) existe desde v23.5.0 y v22.15.0 [VERIFICADO en la documentacion
 * de Node, 16-09-2026]. [medido, CI #1 del 14-09-2026] Importarlo con nombre en
 * Node 22.13 --el suelo de `engines`-- era un SyntaxError al cargar: el hijo
 * moria antes de arrancar y caian las 15 pruebas de la CLI a la vez. Por eso se
 * mira si esta y, si no, se usa `module.register` (v20.6.0), que corre la regla
 * en el hilo de cargadores. Se prefiere `registerHooks` donde exista: `register`
 * esta obsoleto desde v25.9.0.
 */

import modulo from "node:module";

import { aTs } from "./desde-fuente-hilo.mjs";

if (typeof modulo.registerHooks === "function") {
  modulo.registerHooks({
    resolve(especificador, contexto, siguiente) {
      try {
        return siguiente(especificador, contexto);
      } catch (error) {
        const ts = aTs(especificador, error);
        if (!ts) throw error;
        return siguiente(ts, contexto);
      }
    },
  });
} else {
  modulo.register("./desde-fuente-hilo.mjs", import.meta.url);
}
