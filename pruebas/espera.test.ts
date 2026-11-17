/**
 * El reloj de "Esperando al modelo" de la ventana.
 *
 * [medido, 24-09-2026, proxy contra NVIDIA con GLM 5.3] El proveedor manda los
 * argumentos de una herramienta ENTEROS al final: 116,9 s sin un byte y despues
 * 15.984 caracteres de golpe. En ese rato la ventana no tenia nada que pintar,
 * parecia colgada, y el usuario corto turnos que iban bien. Un contador de lo
 * que va escribiendo no puede moverse si no llega nada; lo unico honesto es
 * decir cuanto se lleva esperando, y solo cuando se espera AL MODELO.
 */

import { describe, expect, it } from "vitest";

import type { EventoDeVentana } from "../src/eventos.js";
import { UMBRAL_ESPERA, esperaTras, textoDeEspera, textoDelPaso } from "../src/ventana/espera.js";

describe("esperaTras: cuando se espera al modelo", () => {
  it("al pedirle un paso empieza a contar, y cada cosa que manda lo pone a cero", () => {
    let desde = esperaTras("paso", 1_000, null);
    expect(desde).toBe(1_000);
    for (const [tipo, ahora] of [["pensando", 2_000], ["trozo", 3_000], ["textoFin", 4_000], ["aviso", 5_000]] as const) {
      desde = esperaTras(tipo, ahora, desde);
      expect(desde).toBe(ahora);
    }
  });

  it("lo que llega sin estar esperando no arranca el reloj", () => {
    // Un aviso fuera de un paso (el de las reglas del proyecto, al empezar) no
    // es el modelo callado.
    expect(esperaTras("aviso", 5_000, null)).toBe(null);
    expect(esperaTras("trozo", 5_000, null)).toBe(null);
  });

  it("con una herramienta en marcha, una pregunta a la persona o el turno acabado, no se espera al modelo", () => {
    // `correr` puede tardar minutos (un `npm install`) y la pregunta de borrar
    // espera a la persona: decir ahi "esperando al modelo" seria mentir.
    const noEsElModelo: EventoDeVentana["tipo"][] = [
      "plan", "herramienta", "resultado", "punto", "permiso", "charla", "fin", "error", "cancelado",
      "listo", "esperando", "inicio", "usuario", "comando", "sinComando", "hola", "modelo",
    ];
    for (const tipo of noEsElModelo) expect(esperaTras(tipo, 5_000, 1_000), tipo).toBe(null);
  });

  it("cambiar el tema a mitad de una espera no la corta ni la reinicia", () => {
    // Se puede elegir con un turno en marcha: no dice nada del modelo.
    expect(esperaTras("tema", 9_000, 1_000)).toBe(1_000);
    expect(esperaTras("tema", 9_000, null)).toBe(null);
  });

  it("cambiar el fondo o la imagen a mitad de una espera, tampoco", () => {
    expect(esperaTras("fondo", 9_000, 1_000)).toBe(1_000);
    expect(esperaTras("fondo", 9_000, null)).toBe(null);
  });
});

describe("textoDeEspera", () => {
  it("nada si no se espera, o si aun no se nota", () => {
    // [medido, 24-09] Razonando con normalidad hubo huecos de 3,0 s entre trozos.
    expect(UMBRAL_ESPERA).toBeGreaterThan(3_000);
    expect(textoDeEspera(null, 100_000)).toBe(null);
    expect(textoDeEspera(10_000, 10_000 + UMBRAL_ESPERA - 1)).toBe(null);
  });

  it("pasado el umbral, minutos y segundos, sin redondear hacia arriba", () => {
    expect(textoDeEspera(0, UMBRAL_ESPERA)).toBe("Esperando al modelo · 0:05");
    expect(textoDeEspera(0, 65_900)).toBe("Esperando al modelo · 1:05");
    expect(textoDeEspera(0, 723_000)).toBe("Esperando al modelo · 12:03");
  });

  it("el caso medido: tras el ultimo trozo, 116,9 s callado hasta que llega el archivo entero", () => {
    let desde = esperaTras("paso", 0, null);
    desde = esperaTras("pensando", 800, desde);
    desde = esperaTras("trozo", 7_431, desde);
    expect(textoDeEspera(desde, 7_431 + 116_900)).toBe("Esperando al modelo · 1:56");
    // Llega la herramienta: ya no se espera al modelo, se ejecuta.
    expect(esperaTras("herramienta", 124_354, desde)).toBe(null);
  });
});

describe("textoDelPaso: el paso en la linea de estado", () => {
  it("«paso 3 de 24» con tope, y «paso 3» sin el (Claude Code no lo dice)", () => {
    expect(textoDelPaso(3, 24)).toBe("paso 3 de 24");
    expect(textoDelPaso(3)).toBe("paso 3");
  });
});
