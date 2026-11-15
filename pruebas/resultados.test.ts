/**
 * Lo que dice cada resultado de herramienta aparte de su texto.
 *
 * Las referencias de `pruebas/resultados/` se sacaron con el codigo de ANTES de que
 * los resultados llevaran sus datos (73404b1), cuando todo se leia del texto, y no se
 * rehacen a mano: son lo que se mandaba al proveedor, lo que pintaban la terminal y
 * la ventana en vivo, y lo que pintaban al reabrir un hilo. `hilo-sin-datos.json` es
 * un hilo guardado por esa version: no se rehace nunca.
 */

import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Banco } from "./banco.js";
import { normalizar, recorrer, referencia } from "./resultados-escenario.js";
import type { Evento, EventoDeSesion } from "../src/eventos.js";
import { leerHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";
import { resultadoEnPantalla } from "../src/pantalla.js";
import { repasar } from "../src/sesion.js";
import { filaAcabada } from "../src/ventana/filas.js";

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

type DeResultado = Extract<Evento, { tipo: "resultado" }>;

/**
 * Lo que pintan las dos caras de un resultado: la ventana (`filaAcabada`) y la
 * terminal (`resultadoEnPantalla`), y si se pinta como fallo. Antes, del texto;
 * ahora, de sus datos: las referencias, sacadas antes, no cambian.
 */
function caras(evento: DeResultado): unknown {
  return {
    nombre: evento.nombre,
    fallo: evento.datos.fallo,
    ventana: filaAcabada(evento),
    terminal: resultadoEnPantalla(evento.nombre, evento.texto, evento.datos),
  };
}

/** Cada evento como lo ve la persona: los resultados, por lo que pintan sus caras. */
const pintados = (eventos: EventoDeSesion[]): unknown[] =>
  eventos.map((e) => (e.tipo === "resultado" ? { tipo: "resultado", ...(caras(e) as object) } : e));

/** Todos los textos de un valor, sin lo que cambia de una maquina a otra. */
function sinMaquina<T>(valor: T): T {
  const { raiz } = banco.caja;
  const limpio = (v: unknown): unknown =>
    typeof v === "string"
      ? normalizar(v, raiz, banco.salidas)
      : Array.isArray(v)
        ? v.map(limpio)
        : typeof v === "object" && v !== null
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, limpio(x)]))
          : v;
  return limpio(valor) as T;
}

const comoReferencia = (valor: unknown): string => `${JSON.stringify(valor, null, 1)}\n`;

/** Un hilo de `pruebas/resultados/`, leido como lo lee la app: por `leerHilo`. */
function leido(archivo: string, id: string): Hilo {
  copyFileSync(path.join(import.meta.dirname, "resultados", archivo), path.join(hilos, `${id}.json`));
  const resultado = leerHilo(id, hilos);
  if ("motivo" in resultado) throw new Error(resultado.motivo);
  return resultado.hilo;
}

describe("el escenario de todos los resultados", { timeout: 60_000 }, () => {
  it("manda al proveedor lo mismo que antes de los datos, mensaje a mensaje y peticion a peticion", async () => {
    const { enviados } = await recorrer(banco.caja);
    await expect(referencia(enviados, banco.caja.raiz, banco.salidas)).toMatchFileSnapshot("./resultados/enviado.json");
  });

  it("y en vivo, la terminal y la ventana pintan cada resultado como antes", async () => {
    const { eventos } = await recorrer(banco.caja);
    const resultados = eventos.flatMap((e) => (e.tipo === "resultado" ? [caras(e)] : []));
    await expect(comoReferencia(sinMaquina(resultados))).toMatchFileSnapshot("./resultados/caras.json");
  });
});

describe("un hilo guardado antes de los datos", () => {
  it("se pinta como se pintaba", async () => {
    const { mensajes, puntos, cambios } = leido("hilo-sin-datos.json", "20261115-120000-ab12").estado;
    await expect(comoReferencia(pintados(repasar(mensajes, puntos, cambios)))).toMatchFileSnapshot(
      "./resultados/repaso.json",
    );
  });
});
