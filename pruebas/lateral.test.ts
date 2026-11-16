/**
 * El lateral de conversaciones de la ventana (`src/ventana/lateral.ts`): cuanto
 * hace de cada una, buscar por el nombre y cuantas se ven. Puro, porque la
 * ventana no tiene pruebas de DOM; lo pintado se mira con la app abierta.
 */

import { describe, expect, it } from "vitest";

import { aLaVista, coincide, conLaDeAhora, cuandoCorto, salePlegada, textoDeEliminarEspacio, VISIBLES } from "../src/ventana/lateral.js";
import type { EspacioListado } from "../src/ventana/lateral.js";

const MIN = 60_000;
const H = 60 * MIN;
const D = 24 * H;

describe("cuanto hace, en corto", () => {
  // Un lunes a media mañana, hora local: las fechas de abajo salen de restarle.
  const ahora = new Date(2026, 10, 16, 10, 30);
  const hace = (ms: number): string => cuandoCorto(new Date(ahora.getTime() - ms), ahora);

  it("menos de un minuto es «ahora»; una fecha del futuro, tambien", () => {
    expect(hace(0)).toBe("ahora");
    expect(hace(59_000)).toBe("ahora");
    expect(hace(-5 * MIN)).toBe("ahora");
  });

  it("minutos, horas y dias, redondeando hacia abajo como un reloj", () => {
    expect(hace(MIN)).toBe("1 min");
    expect(hace(26 * MIN)).toBe("26 min");
    // A los 59 min y 50 s todavia no es «1 h»; redondeando, salia «60 min».
    expect(hace(59 * MIN + 50_000)).toBe("59 min");
    expect(hace(H)).toBe("1 h");
    expect(hace(23 * H + 59 * MIN)).toBe("23 h");
    expect(hace(D)).toBe("1 d");
    expect(hace(6 * D + 23 * H)).toBe("6 d");
  });

  it("de una a tres semanas, en semanas; desde la cuarta, la fecha", () => {
    expect(hace(7 * D)).toBe("1 sem");
    expect(hace(27 * D)).toBe("3 sem");
    // 28 dias antes del 16-11 es el 19-10, del mismo año: dia y mes.
    expect(hace(28 * D)).toBe(new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(2026, 9, 19)));
    expect(hace(28 * D)).toMatch(/^19 oct/);
  });

  it("de otro año, el mes y el año, sin el dia", () => {
    expect(cuandoCorto(new Date(2025, 9, 12), ahora)).toMatch(/^oct\.? 2025$/);
  });

  it("una fecha que no se entiende no dice nada, ni «NaN min»", () => {
    expect(cuandoCorto(new Date("no es una fecha"), ahora)).toBe("");
  });
});

describe("buscar por el nombre", () => {
  it("sin tildes ni mayusculas, en las dos direcciones", () => {
    expect(coincide("Revisión del handoff", "revision")).toBe(true);
    expect(coincide("revision del handoff", "Revisión")).toBe(true);
    expect(coincide("Medir FIRMA con N=10", "firma")).toBe(true);
  });

  it("todas las palabras, en cualquier orden; si falta una, no casa", () => {
    expect(coincide("Por qué falla la prueba de podar", "podar prueba")).toBe(true);
    expect(coincide("Por qué falla la prueba de podar", "podar windows")).toBe(false);
  });

  it("sin palabras casan todas", () => {
    expect(coincide("Cualquiera", "")).toBe(true);
    expect(coincide("Cualquiera", "   ")).toBe(true);
  });
});

describe("cuantas se ven", () => {
  const lista = (n: number): Array<{ titulo: string }> => Array.from({ length: n }, (_, i) => ({ titulo: `conversacion ${i + 1}` }));

  it("hasta el tope, todas y sin «Mostrar más»", () => {
    const hilos = lista(VISIBLES);
    expect(aLaVista(hilos, { consulta: "", verTodas: false })).toEqual({ filas: hilos, sobran: 0 });
  });

  it("pasado el tope, las mas recientes y cuantas sobran; con «ver todas», todas, y siguen sobrando las mismas", () => {
    const hilos = lista(16);
    const plegada = aLaVista(hilos, { consulta: "", verTodas: false, visibles: 10 });
    expect(plegada.filas.map((h) => h.titulo)).toEqual(hilos.slice(0, 10).map((h) => h.titulo));
    expect(plegada.sobran).toBe(6);
    const abierta = aLaVista(hilos, { consulta: "", verTodas: true, visibles: 10 });
    expect(abierta.filas).toHaveLength(16);
    // Para el boton de «Mostrar menos»: sin esto no sabria que hay que plegar.
    expect(abierta.sobran).toBe(6);
  });

  it("buscando, todas las que casan aunque pasen del tope, y nada que mostrar de más", () => {
    const hilos = [...lista(12), { titulo: "otra cosa" }];
    const vista = aLaVista(hilos, { consulta: "CONVERSACIÓN", verTodas: false, visibles: 10 });
    expect(vista.filas).toHaveLength(12);
    expect(vista.sobran).toBe(0);
    expect(aLaVista(hilos, { consulta: "nada de esto", verTodas: false }).filas).toEqual([]);
  });

  it("una busqueda de solo espacios es no buscar", () => {
    const vista = aLaVista(lista(16), { consulta: "   ", verTodas: false, visibles: 10 });
    expect(vista.filas).toHaveLength(10);
    expect(vista.sobran).toBe(6);
  });
});

/**
 * [usuario, 16-11-2026] «Eliminar espacio de trabajo», del menu de la carpeta
 * como el de DeepSeek: se van sus conversaciones y su nombre puesto, y la
 * carpeta del disco no. El cuadro lo dice antes, con cuantas.
 */
describe("lo que dice el cuadro de eliminar el espacio de trabajo", () => {
  it("cuantas conversaciones se van, en singular o en plural, y que la carpeta se queda", () => {
    expect(textoDeEliminarEspacio(7, null, "escuadron-v2")).toBe(
      "Se eliminarán para siempre sus 7 conversaciones. La carpeta «escuadron-v2» y sus archivos no se tocan.",
    );
    expect(textoDeEliminarEspacio(1, null, "escuadron-v2")).toBe(
      "Se eliminará para siempre su conversación. La carpeta «escuadron-v2» y sus archivos no se tocan.",
    );
  });

  it("con nombre puesto, tambien el nombre; sin conversaciones, solo el nombre", () => {
    expect(textoDeEliminarEspacio(2, "Mi agente", "escuadron-v2")).toBe(
      "Se eliminarán para siempre sus 2 conversaciones y el nombre «Mi agente». La carpeta «escuadron-v2» y sus archivos no se tocan.",
    );
    expect(textoDeEliminarEspacio(1, "Mi agente", "escuadron-v2")).toBe(
      "Se eliminarán para siempre su conversación y el nombre «Mi agente». La carpeta «escuadron-v2» y sus archivos no se tocan.",
    );
    expect(textoDeEliminarEspacio(0, "Mi agente", "escuadron-v2")).toBe(
      "Se eliminará el nombre «Mi agente». La carpeta «escuadron-v2» y sus archivos no se tocan.",
    );
  });

  it("sin nada que eliminar no hay texto: la opcion va apagada", () => {
    expect(textoDeEliminarEspacio(0, null, "escuadron-v2")).toBe("");
  });
});

// Todas las carpetas en el lateral (usuario, 16-11: como Claude Code).
describe("la carpeta de ahora, siempre en el lateral", () => {
  const hilo = { id: "20261116-101010-abcd", titulo: "una", actualizado: "2026-11-16T10:10:10.000Z", mensajes: 2 };
  const otra: EspacioListado = { carpeta: "/p/otra", nombre: "La otra", hilos: [hilo] };

  it("si ya esta, la lista tal cual y en su sitio, sin tocar la de antes", () => {
    const deAhora: EspacioListado = { carpeta: "/p/aqui", nombre: null, hilos: [] };
    const lista = [otra, deAhora];

    const vista = conLaDeAhora(lista, "/p/aqui", "Nombre del saludo");

    expect(vista).toEqual([otra, deAhora]);
    expect(vista).not.toBe(lista);
  });

  it("si no esta (la lista es de la carpeta de antes), delante, sin conversaciones y con el nombre del saludo", () => {
    expect(conLaDeAhora([otra], "/p/nueva", "Mi agente")).toEqual([{ carpeta: "/p/nueva", nombre: "Mi agente", hilos: [] }, otra]);
    expect(conLaDeAhora([], "/p/nueva", null)).toEqual([{ carpeta: "/p/nueva", nombre: null, hilos: [] }]);
  });

  it("por la ruta exacta: la misma con otra forma de escribirla no la sustituye", () => {
    // El servidor manda la de ahora con la ruta del saludo; la ventana no sabe si las mayusculas cuentan.
    expect(conLaDeAhora([otra], "/P/OTRA", null).map((e) => e.carpeta)).toEqual(["/P/OTRA", "/p/otra"]);
  });
});

// Como en Claude Code (usuario, 16-11): plegadas todas menos la de ahora.
describe("que carpetas salen plegadas", () => {
  it("sin elegir: la de ahora abierta y las demas plegadas", () => {
    expect(salePlegada(undefined, true)).toBe(false);
    expect(salePlegada(undefined, false)).toBe(true);
  });

  it("lo que eligio la persona con la flecha manda, en las dos", () => {
    expect(salePlegada(false, false)).toBe(false);
    expect(salePlegada(true, true)).toBe(true);
  });
});
