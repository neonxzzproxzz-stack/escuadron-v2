/**
 * Quien escribio cada mensaje `user` del historial: la persona o el bucle.
 *
 * Las referencias de `pruebas/marcas/` se sacaron con el codigo de ANTES de las
 * marcas (107f04e), y no se rehacen a mano: son lo que se mandaba al proveedor y
 * lo que se pintaba al reabrir un hilo. Si un cambio las rompe a proposito (otro
 * texto del bucle, otro escenario), `npx vitest run pruebas/marcas.test.ts -u` las
 * rehace, y el diff de `enviado.json` ensena que cambio en lo que ve el modelo.
 * `hilo-sin-marcas.json` y `notas-sin-marcas.json` son hilos guardados por esa
 * version: no se rehacen nunca.
 */

import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Banco } from "./banco.js";
import { recorrer, referencia } from "./marcas-escenario.js";
import { leerHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";
import { repasar, tituloDe } from "../src/sesion.js";

let banco: Banco;
let hilos: string;
beforeEach(() => {
  banco = new Banco();
  hilos = mkdtempSync(path.join(tmpdir(), "escuadron-hilos-"));
});
afterEach(() => {
  banco.cerrar();
  rmSync(hilos, { recursive: true, force: true });
});

/** Un hilo de `pruebas/marcas/`, leido como lo lee la app: por `leerHilo`. */
function leido(archivo: string, id: string): Hilo {
  copyFileSync(path.join(import.meta.dirname, "marcas", archivo), path.join(hilos, `${id}.json`));
  const resultado = leerHilo(id, hilos);
  if ("motivo" in resultado) throw new Error(resultado.motivo);
  return resultado.hilo;
}

describe("lo que se manda al proveedor", () => {
  it("es identico al de antes de las marcas, mensaje a mensaje y peticion a peticion", async () => {
    const { enviados } = await recorrer(banco.caja);
    await expect(referencia(enviados, banco.caja.raiz)).toMatchFileSnapshot("./marcas/enviado.json");
  });
});

describe("un hilo guardado antes de las marcas", () => {
  it("se pinta como se pintaba: lo de la persona, y nada del bucle como suyo", async () => {
    const hilo = leido("hilo-sin-marcas.json", "20261114-230000-ab12");
    const { mensajes, puntos, cambios } = hilo.estado;
    const pintado = { titulo: tituloDe(mensajes), eventos: repasar(mensajes, puntos, cambios) };
    await expect(`${JSON.stringify(pintado, null, 1)}\n`).toMatchFileSnapshot("./marcas/repaso.json");
  });

  it("con cada nota y cada aviso que el bucle llego a escribir, sueltos, juntados y seguidos", async () => {
    const { mensajes } = leido("notas-sin-marcas.json", "20261114-231500-cd34").estado;
    const dichos = repasar(mensajes).flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    await expect(`${JSON.stringify({ titulo: tituloDe(mensajes), dichos }, null, 1)}\n`).toMatchFileSnapshot(
      "./marcas/notas-repaso.json",
    );
  });
});
