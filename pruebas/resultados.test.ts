/**
 * Lo que dice cada resultado de herramienta aparte de su texto.
 *
 * Las referencias de `pruebas/resultados/` se sacaron con el codigo de ANTES de que
 * los resultados llevaran sus datos (73404b1), cuando todo se leia del texto, y no se
 * rehacen a mano: son lo que se mandaba al proveedor, lo que pintaban la terminal y
 * la ventana en vivo, y lo que pintaban al reabrir un hilo. `hilo-sin-datos.json` es
 * un hilo guardado por esa version: no se rehace nunca.
 */

import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Banco, idaYVuelta } from "./banco.js";
import { normalizar, recorrer, referencia } from "./resultados-escenario.js";
import { Conversacion } from "../src/bucle.js";
import type { EstadoDeConversacion } from "../src/bucle.js";
import type { DatosDeResultado, Evento, EventoDeSesion } from "../src/eventos.js";
import { guardarHilo, leerHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";
import type { Mensaje } from "../src/historial.js";
import {
  datosDe, datosRotos, mensajeDeResultado, ponerDatos, recortarResultado, resultado, resultadosRotos,
} from "../src/resultado.js";
import { datosPorElTexto } from "../src/resultados-viejos.js";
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

/** Un hilo con ese estado, como el que guarda la sesion. */
const unHilo = (estado: EstadoDeConversacion, id = "20261115-140000-cd34"): Hilo => ({
  version: 1, id, carpeta: banco.carpeta, creado: "2026-11-15T14:00:00.000Z", actualizado: "2026-11-15T14:00:00.000Z",
  titulo: "prepara", estado,
});

describe("un hilo guardado ahora", { timeout: 60_000 }, () => {
  it("lleva los datos de cada resultado aparte, y los mensajes tal cual van al proveedor", async () => {
    const { estado } = await recorrer(banco.caja);
    const hilo = unHilo(estado);
    guardarHilo(hilo, hilos);
    const enDisco = JSON.parse(readFileSync(path.join(hilos, `${hilo.id}.json`), "utf8")) as {
      estado: { mensajes: Array<Record<string, unknown>>; resultados: Array<{ mensaje: number }> };
    };
    const claves = new Set(enDisco.estado.mensajes.flatMap((m) => Object.keys(m)));
    expect([...claves].sort()).toEqual(["content", "role", "tool_call_id", "tool_calls"]);
    const deHerramienta = enDisco.estado.mensajes.flatMap((m, i) => (m["role"] === "tool" ? [i] : []));
    expect(enDisco.estado.resultados.map((r) => r.mensaje)).toEqual(deHerramienta);
  });

  it("y al reabrirlo se pinta como se pintaba uno de antes con los mismos resultados", async () => {
    const { estado } = await recorrer(banco.caja);
    const { estado: leido } = idaYVuelta(unHilo(estado));
    // `repaso.json` viene de `hilo-sin-datos.json` (73404b1), cuando `npx` aun estaba en `PERMITIDOS`.
    const antes = JSON.parse(
      readFileSync(path.join(import.meta.dirname, "resultados", "repaso.json"), "utf8").replaceAll(
        "npm, npx, pip",
        "npm, pip",
      ),
    ) as unknown;
    expect(sinMaquina(pintados(repasar(leido.mensajes, leido.puntos, leido.cambios)))).toEqual(antes);
  });

  it("con unos datos que no casan con su resultado no se retoma: lo leido de disco no se da por bueno", async () => {
    const { estado } = await recorrer(banco.caja);
    const hilo = unHilo(estado);
    guardarHilo(hilo, hilos);
    const archivo = path.join(hilos, `${hilo.id}.json`);
    const guardado = readFileSync(archivo, "utf8");
    type EnDisco = {
      estado: { resultados: Array<{ mensaje: number; datos: { fallo: unknown; correr?: unknown; tramos: Array<{ es: string; largo: number }> } }> };
    };
    const roturas: Array<[string, (h: EnDisco) => void]> = [
      ["un tramo de mas", (h) => void (h.estado.resultados[0]!.datos.tramos[0]!.largo += 1)],
      ["un tramo que no es nada", (h) => void (h.estado.resultados[0]!.datos.tramos[0]!.es = "veneno")],
      ["los de un mensaje que no es un resultado", (h) => void (h.estado.resultados[0]!.mensaje = 0)],
      ["uno de menos", (h) => void h.estado.resultados.pop()],
      ["sin decir si fallo", (h) => void (h.estado.resultados[0]!.datos.fallo = "no")],
      ["en segundo plano y con codigo", (h) => {
        const deCorrer = h.estado.resultados.find((r) => r.datos.correr !== undefined)!;
        deCorrer.datos.correr = { codigo: 0, segundoPlano: true };
      }],
    ];
    for (const [que, romper] of roturas) {
      const roto = JSON.parse(guardado) as EnDisco;
      romper(roto);
      writeFileSync(archivo, JSON.stringify(roto));
      expect(leerHilo(hilo.id, hilos), que).toHaveProperty("motivo");
    }
    writeFileSync(archivo, guardado);
    expect(leerHilo(hilo.id, hilos)).toHaveProperty("hilo");
  });
});

describe("lo que dicen los datos", { timeout: 60_000 }, () => {
  it("cada resultado del escenario dice de si lo mismo que se leia en su texto", async () => {
    const { eventos } = await recorrer(banco.caja);
    const loQueDice = (datos: DatosDeResultado): unknown => ({
      fallo: datos.fallo,
      codigo: datos.correr?.codigo ?? null,
      segundoPlano: datos.correr?.segundoPlano ?? false,
    });
    for (const e of eventos) {
      if (e.tipo !== "resultado") continue;
      expect(loQueDice(e.datos), `${e.nombre}: ${e.texto.slice(0, 120)}`).toEqual(loQueDice(datosPorElTexto(e.nombre, e.texto)));
    }
  });

  it("encoger un resultado mueve sus tramos con su texto, y no cambia lo que dice de si", () => {
    const largo = resultado(
      false,
      [{ es: "nota", texto: `(${"n".repeat(300)})\n` }, { es: "codigo", texto: "codigo de salida: 0\n" }, { es: "texto", texto: "x".repeat(5_000) }],
      { correr: { codigo: 0, segundoPlano: false } },
    );
    const mensaje = mensajeDeResultado("c1", largo);
    recortarResultado(mensaje, 400, "\n[...recortado]");
    expect(mensaje.content).toBe(`${largo.texto.slice(0, 400)}\n[...recortado]`);
    const datos = datosDe(mensaje);
    expect(datosRotos(mensaje.content, datos)).toBe("");
    expect(datos.tramos).toEqual([
      { es: "nota", largo: 303 }, { es: "codigo", largo: 20 }, { es: "texto", largo: 77 }, { es: "texto", largo: 15 },
    ]);
    expect(datos.correr).toEqual({ codigo: 0, segundoPlano: false });
    expect(datos.fallo).toBe(false);
  });

  it("un resultado sin sus datos no entra en el hilo: guardarlo, retomarlo o pintarlo lanza", async () => {
    const { estado } = await recorrer(banco.caja);
    const i = estado.mensajes.findIndex((m) => m.role === "tool");
    // Una copia sin lo pegado: como un `push({ role: "tool", ... })` que no pasara por `mensajeDeResultado`.
    const suelto = { ...(estado.mensajes[i] as Extract<Mensaje, { role: "tool" }>) };
    const sinDatos = { ...estado, mensajes: estado.mensajes.map((m, j) => (j === i ? suelto : m)) };
    expect(resultadosRotos(sinDatos.mensajes)).toContain(`el resultado ${i} no trae sus datos`);
    expect(() => guardarHilo(unHilo(sinDatos), hilos)).toThrow(/no trae sus datos/);
    expect(() => new Conversacion(banco.caja, async () => ({ texto: "", llamadas: [] })).retomar(sinDatos)).toThrow(
      /no trae sus datos/,
    );
    expect(() => repasar(sinDatos.mensajes)).toThrow(/sin sus datos/);
    expect(() => ponerDatos(suelto, { fallo: false, tramos: [{ es: "texto", largo: suelto.content.length + 1 }] })).toThrow(
      /no casan/,
    );
  });

  it("reconocer un resultado por su texto queda en `resultados-viejos.ts`, y solo lo usa `leerHilo`", () => {
    const src = path.join(import.meta.dirname, "..", "src");
    const quienes = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((archivo) => archivo.endsWith(".ts"))
      .filter((archivo) => /from "[./]+(?:[\w-]+\/)*resultados-viejos\.js"/.test(readFileSync(path.join(src, archivo), "utf8")));
    expect(quienes).toEqual(["hilos.ts"]);
  });
});
