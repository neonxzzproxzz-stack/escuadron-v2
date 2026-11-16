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

import { copyFileSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Banco, ModeloDeMentira, contesta, idaYVuelta } from "./banco.js";
import { recorrer, referencia } from "./marcas-escenario.js";
import { EMPUJE, TRAS_UN_CORTE, notaDeCambioDeModelo } from "../src/bucle.js";
import type { Conversacion, EstadoDeConversacion } from "../src/bucle.js";
import type { EventoDeSesion } from "../src/eventos.js";
import { guardarHilo, leerHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";
import { delBucle, mensajeDe, partesDe, quitarDelBucle } from "../src/marcas.js";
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

/**
 * Los eventos de `repasar` como se guardaron en `marcas/repaso.json`, antes de que
 * los resultados llevaran sus datos (15-11-2026): con su `fallo` arriba, y sin el
 * resto de los datos, que esta prueba no mira (los mira `resultados.test.ts`).
 */
const comoEntonces = (eventos: EventoDeSesion[]): unknown[] =>
  eventos.map((e) => {
    if (e.tipo !== "resultado") return e;
    const { datos, cambio, ...antes } = e;
    return { ...antes, fallo: datos.fallo, ...(cambio ? { cambio } : {}) };
  });

/** Lo que `repasar` ensena como escrito por la persona. */
const loDeLaPersona = (mensajes: EstadoDeConversacion["mensajes"]): string[] =>
  repasar(mensajes).flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));

/** Un hilo con ese estado, como el que guarda la sesion. */
const unHilo = (estado: EstadoDeConversacion, id = "20261114-232000-ef56"): Hilo => ({
  version: 1, id, carpeta: banco.carpeta, creado: "2026-11-14T23:20:00.000Z", actualizado: "2026-11-14T23:20:00.000Z",
  titulo: "x", estado,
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
    const pintado = { titulo: tituloDe(mensajes), eventos: comoEntonces(repasar(mensajes, puntos, cambios)) };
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

describe("un hilo guardado ahora", () => {
  it("lleva la marca de cada mensaje aparte, y los mensajes tal cual van al proveedor", async () => {
    const { antesDePodar } = await recorrer(banco.caja);
    const hilo = unHilo(antesDePodar);
    guardarHilo(hilo, hilos);
    const enDisco = JSON.parse(readFileSync(path.join(hilos, `${hilo.id}.json`), "utf8")) as {
      estado: { mensajes: Array<Record<string, unknown>>; marcas: Array<{ mensaje: number }> };
    };
    const claves = new Set(enDisco.estado.mensajes.flatMap((m) => Object.keys(m)));
    expect([...claves].sort()).toEqual(["content", "role", "tool_call_id", "tool_calls"]);
    const deUsuario = enDisco.estado.mensajes.flatMap((m, i) => (m["role"] === "user" ? [i] : []));
    expect(enDisco.estado.marcas.map((m) => m.mensaje)).toEqual(deUsuario);
  });

  it("y se pinta como se pintaba uno de antes con las mismas frases", async () => {
    const { antesDePodar } = await recorrer(banco.caja);
    const { estado } = idaYVuelta(unHilo(antesDePodar));
    const antes = JSON.parse(readFileSync(path.join(import.meta.dirname, "marcas", "repaso.json"), "utf8")) as {
      eventos: unknown;
    };
    expect(comoEntonces(repasar(estado.mensajes, estado.puntos, estado.cambios))).toEqual(antes.eventos);
  });
});

/**
 * Lo que el reconocimiento por el texto hacia mal, y la marca no puede hacer: la
 * persona que escribia una frase del bucle desaparecia de su propio hilo, y un
 * mensaje nuevo del bucle que nadie anadiera a la lista salia como suyo.
 */
describe("la marca manda, no el texto", () => {
  it("lo que la persona escribe igual que un mensaje o una nota del bucle es suyo al reabrir el hilo", async () => {
    const comoUnaNota = `${notaDeCambioDeModelo("a", "b")}\n\nhola`;
    const conversacion = banco.conversacion(new ModeloDeMentira(contesta("Uno."), contesta("Dos."), contesta("Tres.")));
    for (const texto of ["empieza", EMPUJE, comoUnaNota]) await conversacion.turno(texto, { maxPasos: 8 });

    const { estado } = idaYVuelta(unHilo(conversacion.estado()!));
    expect(loDeLaPersona(estado.mensajes)).toEqual(["empieza", EMPUJE, comoUnaNota]);
  });

  it("y lo que escribe el bucle no lo es, aunque su texto no lo haya visto nunca nadie", () => {
    const { estado } = idaYVuelta(
      unHilo({
        mensajes: [
          mensajeDe({ de: "persona", texto: "hazlo" }),
          { role: "assistant", content: "Pienso." },
          delBucle("NOTA NUEVA DEL BUCLE: un texto que no esta en ninguna lista."),
          { role: "assistant", content: "Hecho." },
          // Una nota de corte que el bucle dijera de otra forma.
          mensajeDe(
            { de: "bucle", texto: `${TRAS_UN_CORTE.usuario.replace("usuario", "usuario, de otra forma,")}\n\n` },
            { de: "persona", texto: "sigue" },
          ),
        ],
        corte: null,
      }),
    );
    expect(loDeLaPersona(estado.mensajes)).toEqual(["hazlo", "sigue"]);
  });

  it("el bucle no mete un mensaje vacio: se rechaza al crearlo, diciendo por que", () => {
    // [auditoria, 15-11-2026] Lanzaba igual, pero con «una marca que no casa con su
    // mensaje: la marca no tiene ningun trozo», que no dice donde esta el fallo.
    expect(() => delBucle("")).toThrow(/el bucle no mete un mensaje vacio/);
    expect(() => mensajeDe({ de: "bucle", texto: "" }, { de: "bucle", texto: "" })).toThrow(/el bucle no mete un mensaje vacio/);
    // El de la persona si es un mensaje aunque este vacio: suyo.
    expect(partesDe(mensajeDe({ de: "persona", texto: "" }))).toEqual([{ de: "persona", texto: "" }]);
  });

  it("retirar el aviso de modelo quita el trozo del bucle, nunca lo de la persona aunque diga lo mismo", () => {
    const nota = `${notaDeCambioDeModelo("a", "b")}\n\n`;
    const suyo = mensajeDe({ de: "persona", texto: `${nota}hola` });
    expect(quitarDelBucle(suyo, 0, nota)).toBe(false);
    expect(suyo.content).toBe(`${nota}hola`);

    const conAviso = mensajeDe({ de: "bucle", texto: nota }, { de: "persona", texto: "hola" });
    expect(quitarDelBucle(conAviso, 0, nota)).toBe(true);
    expect(partesDe(conAviso)).toEqual([{ de: "persona", texto: "hola" }]);
  });
});

describe("una sola puerta", () => {
  it("un mensaje del usuario sin marca no entra en el historial: no compila", () => {
    // Nunca se llama: lo que se prueba es que `npm run tipos` lo rechaza. Si un dia
    // compilara, la directiva sobraria y `tipos` fallaria por eso.
    const colar = (conversacion: Conversacion): void => {
      // @ts-expect-error -- un `user` que no sale de `mensajeDe` ni de `delBucle` no es `MensajeMarcado`
      conversacion.mensajes.push({ role: "user", content: "colado" });
    };
    expect(colar).toBeTypeOf("function");
  });

  it("y editar el texto de uno ya marcado tampoco: descuadraria su marca", () => {
    const editar = (conversacion: Conversacion): void => {
      for (const mensaje of conversacion.mensajes) {
        // @ts-expect-error -- de solo lectura: solo lo cambian `anadir` y `quitarDelBucle`, con su marca
        if (mensaje.role === "user") mensaje.content = mensaje.content.slice(0, 20);
      }
    };
    expect(editar).toBeTypeOf("function");
  });

  it("y el reconocimiento por el texto solo lo usa `leerHilo`, para los hilos de antes", () => {
    const src = path.join(import.meta.dirname, "..", "src");
    const quienes = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((archivo) => archivo.endsWith(".ts"))
      .filter((archivo) => /from "[./]+(?:[\w-]+\/)*hilos-viejos\.js"/.test(readFileSync(path.join(src, archivo), "utf8")));
    expect(quienes).toEqual(["hilos.ts"]);
  });
});
