/**
 * El ciclo de afinar, entero y sin gastar una llamada: el juez, lo que ve quien
 * propone y lo que pasa cuando algo falla. `correrEnCopia` con el banco de verdad.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { Pedir } from "../src/bucle.js";
import type { Evento } from "../src/eventos.js";
import type { Mensaje } from "../src/historial.js";
import {
  afinar,
  decidir,
  leerJsonDeRespuesta,
  mediana,
  misionDeProponer,
  N_PARA_ADOPTAR,
  resumir,
  type Corrida,
  type Dependencias,
  type Medida,
  type TareaParaAfinar,
} from "../src/oficio/afinar.js";
import { correrEnCopia, paraAfinar, prohibidasDe, trazaDe } from "../src/oficio/corrida.js";
import type { Oficio } from "../src/oficio/oficio.js";
import { TAREAS } from "../banco/tareas.mjs";
import { contesta, llamada } from "./banco.js";

const corrida = (acerto: boolean, pasos: number, tokens: number | null = 1000, fallo: string | null = null): Corrida => ({
  etiqueta: "x",
  acerto,
  pasos,
  tokens,
  segundos: 1,
  traza: "",
  falloDelProveedor: fallo,
});
const varias = (acerto: boolean, pasos: number[], tokens: number | null = 1000): Corrida[] =>
  pasos.map((p) => corrida(acerto, p, tokens));
const medida = (tarea: string, base: Corrida[], candidato: Corrida[]): Medida => ({ tarea, base, candidato });

describe("decidir: un programa, no una opinion", () => {
  const N = N_PARA_ADOPTAR;

  it("acertar mas se adopta", () => {
    const m = medida("t", [...varias(true, [8, 8]), ...varias(false, [9, 9, 9])], varias(true, [9, 9, 9, 9, 9]));
    expect(decidir(m, [], N).decision).toBe("adoptado");
  });

  it("acertar menos se rechaza, aunque gaste menos pasos: rendirse pronto sale barato", () => {
    const m = medida("t", varias(true, [10, 10, 10, 10, 10]), [...varias(true, [3, 3, 3, 3]), corrida(false, 2)]);
    const hecho = decidir(m, [], N);
    expect(hecho.decision).toBe("rechazado");
    expect(hecho.motivo).toContain("acierta menos");
  });

  it("menos pasos sin mas tokens se adopta; con mas tokens no: el oficio se paga en cada llamada", () => {
    const base = varias(true, [10, 10, 10, 10, 10], 1000);
    expect(decidir(medida("t", base, varias(true, [8, 8, 8, 8, 8], 900)), [], N).decision).toBe("adoptado");
    expect(decidir(medida("t", base, varias(true, [8, 8, 8, 8, 8], 1500)), [], N).decision).toBe("rechazado");
  });

  it("igual de pasos solo vale si baja un 5 % de tokens", () => {
    const base = varias(true, [10, 10, 10, 10, 10], 1000);
    expect(decidir(medida("t", base, varias(true, [10, 10, 10, 10, 10], 940)), [], N).decision).toBe("adoptado");
    expect(decidir(medida("t", base, varias(true, [10, 10, 10, 10, 10], 990)), [], N).decision).toBe("rechazado");
  });

  it("si nadie acierta no hay nada que comparar", () => {
    const m = medida("t", varias(false, [10, 10, 10, 10, 10]), varias(false, [2, 2, 2, 2, 2]));
    expect(decidir(m, [], N).decision).toBe("rechazado");
  });

  it("un hueco de tokens no es un cero: no se usa para decir que bajaron", () => {
    const base = varias(true, [10, 10, 10, 10, 10], null);
    expect(decidir(medida("t", base, varias(true, [10, 10, 10, 10, 10], 5)), [], N).decision).toBe("rechazado");
    expect(resumir(base).tokens).toBeNull();
  });

  it("un control que empeora lo tumba: lo que solo mejora su tarea es sobreajuste", () => {
    const buena = medida("t", varias(true, [10, 10, 10, 10, 10]), varias(true, [8, 8, 8, 8, 8], 900));
    const igual = medida("c", varias(true, [6, 6, 6, 6, 6]), varias(true, [7, 7, 7, 7, 7], 900));
    expect(decidir(buena, [igual], N).decision).toBe("adoptado");
    const peor = medida("c", varias(true, [6, 6, 6, 6, 6]), varias(true, [9, 9, 9, 9, 9], 900));
    const hecho = decidir(buena, [peor], N);
    expect(hecho.decision).toBe("rechazado");
    expect(hecho.motivo).toContain("c empeora");
    const falla = medida("c", varias(true, [6, 6, 6, 6, 6]), [...varias(true, [6, 6, 6, 6]), corrida(false, 6)]);
    expect(decidir(buena, [falla], N).decision).toBe("rechazado");
  });

  it("por debajo de N=5 no se adopta: una corrida no es una medida", () => {
    const m = medida("t", varias(true, [10, 10, 10]), varias(true, [8, 8, 8], 900));
    const hecho = decidir(m, [], 3);
    expect(hecho.decision).toBe("ensayo");
    expect(hecho.motivo).toContain("no es una medida");
  });

  it("un error del proveedor no es un fallo del agente: si son muchos, no se concluye", () => {
    const caidas = Array.from({ length: 4 }, () => corrida(false, 0, null, "503"));
    const m = medida("t", varias(true, [10, 10, 10, 10, 10]), [...caidas, corrida(true, 2)]);
    expect(decidir(m, [], N).decision).toBe("sin_concluir");
    // Una sola caida no cuenta, ni a favor ni en contra.
    const una = medida("t", varias(true, [10, 10, 10, 10, 10]), [corrida(false, 0, null, "503"), ...varias(true, [8, 8, 8, 8], 900)]);
    expect(decidir(una, [], N).decision).toBe("adoptado");
  });

  it("los pasos son solo de las que aciertan, con la mediana de `medir.js`", () => {
    expect(mediana([3, 1, 2, 4])).toBe(3);
    expect(mediana([])).toBeNull();
    expect(resumir([corrida(true, 8), corrida(false, 1), corrida(true, 10)]).pasos).toBe(10);
  });
});

const TAREA: TareaParaAfinar = { nombre: "lectura", que: "orientarse", encargo: "Arregla el descuento.", prohibidas: ["carrito"] };
const propuesta = (sistema: string, notas = "porque si"): string => JSON.stringify({ sistema, guias: {}, lecciones: [], notas });

/** Un ciclo de mentira: corridas por guion, respuestas por guion, y guarda lo que vio el que propone. */
function montar(
  respuestas: Array<string | Error>,
  medir: (oficio: Oficio | null, etiqueta: string) => Corrida = (oficio) =>
    oficio ? corrida(true, 5, 900) : corrida(true, 10, 1000),
) {
  const vistos: Mensaje[][] = [];
  const corridas: Array<{ etiqueta: string; oficio: Oficio | null }> = [];
  const pendientes = [...respuestas];
  const deps: Dependencias = {
    correr: async (_t, oficio, etiqueta) => {
      corridas.push({ etiqueta, oficio });
      return { ...medir(oficio, etiqueta), etiqueta, traza: `traza de ${etiqueta}` };
    },
    pedirAlMejorador: async (mensajes) => {
      vistos.push(mensajes);
      const siguiente = pendientes.shift();
      if (siguiente === undefined) throw new Error("pidio de mas");
      if (siguiente instanceof Error) throw siguiente;
      return siguiente;
    },
  };
  return { deps, vistos, corridas };
}
const opciones = { tarea: TAREA, controles: [], n: N_PARA_ADOPTAR, oficioActual: null, intentos: [] };

describe("afinar: el ciclo", () => {
  it("propone dos, prueba cada uno, compone, mide y adopta si mejora", async () => {
    const { deps, corridas, vistos } = montar([
      propuesta("Empieza por el mapa."),
      propuesta("Busca el fallo por su sintoma."),
      propuesta("Empieza por el mapa y busca por el sintoma.", "junta las dos"),
      JSON.stringify({ cuando: "un fallo sin nombrar", leccion: "empieza por el mapa", evidencia: "bajo de 10 a 5" }),
    ]);
    const hecho = await afinar(opciones, deps);
    expect(hecho.decision).toBe("adoptado");
    expect(hecho.candidato?.sistema).toBe("Empieza por el mapa y busca por el sintoma.");
    expect(hecho.leccion?.leccion).toBe("empieza por el mapa");
    // La de partida + 2 pruebas + 4 de antes + 5 del nuevo: la de partida cuenta como una de antes.
    expect(corridas.map((c) => c.etiqueta)).toEqual([
      "base-1", "general-1", "oficio-1", "base-2", "base-3", "base-4", "base-5",
      "nuevo-1", "nuevo-2", "nuevo-3", "nuevo-4", "nuevo-5",
    ]);
    expect(vistos).toHaveLength(4);
    expect(hecho.medidas[0]?.base).toHaveLength(5);
  });

  it("el que propone no ve el veredicto, ni en la propuesta ni al componer", async () => {
    // Dos mundos que solo se distinguen en lo que dijo el juez: el que propone tiene
    // que recibir lo mismo, letra por letra. Si no, aprenderia a contentar al juez.
    const respuestas = [propuesta("Uno."), propuesta("Dos."), propuesta("Tres."), "{}"];
    const acierta = montar(respuestas, () => corrida(true, 5));
    const falla = montar(respuestas, () => corrida(false, 5));
    await afinar(opciones, acierta.deps);
    await afinar(opciones, falla.deps);
    expect(acierta.vistos.slice(0, 3)).toEqual(falla.vistos.slice(0, 3));
    expect(misionDeProponer("general", TAREA, corrida(true, 3), null, [])).toEqual(
      misionDeProponer("general", TAREA, corrida(false, 3), null, []),
    );
  });

  it("una propuesta que no vale se devuelve con lo que tiene mal, una vez", async () => {
    const { deps, vistos } = montar([
      propuesta("El fallo esta en carrito.js."),
      propuesta("Bien, sin nombrar nada."),
      propuesta("Dos."),
      propuesta("Compuesto."),
      "{}",
    ]);
    const hecho = await afinar(opciones, deps);
    expect(hecho.decision).toBe("adoptado");
    const segundo = vistos[1]!;
    expect(segundo.at(-1)?.content).toContain("memorizar");
  });

  it("dos propuestas malas seguidas heredan el de ahora, sin tumbar el ciclo", async () => {
    const { deps, corridas } = montar([
      "esto no es json",
      "tampoco",
      propuesta("Otra propuesta."),
      propuesta("Compuesto."),
      "{}",
    ]);
    const hecho = await afinar(opciones, deps);
    expect(hecho.decision).toBe("adoptado");
    expect(corridas.some((c) => c.etiqueta === "general-1")).toBe(false);
  });

  it("si no ve nada que cambiar, no gasta ni una corrida mas", async () => {
    const sin = JSON.stringify({ sin_cambios: true, notas: "esta bien" });
    const { deps, corridas } = montar([sin, sin]);
    const hecho = await afinar(opciones, deps);
    expect(hecho.decision).toBe("sin_cambios");
    expect(corridas).toHaveLength(1);
    expect(hecho.notas).toContain("esta bien");
  });

  it("devolver el mismo oficio no es un cambio", async () => {
    const actual: Oficio = { sistema: "Igual.", guias: {}, lecciones: [] };
    const { deps, corridas } = montar([propuesta("Igual."), propuesta("Igual.")]);
    const hecho = await afinar({ ...opciones, oficioActual: actual }, deps);
    expect(hecho.decision).toBe("sin_cambios");
    expect(corridas).toHaveLength(1);
  });

  it("si el proveedor se cae al proponer se sigue sin propuesta; y sin partida, ni se empieza", async () => {
    const caido = montar([new Error("503"), new Error("503")]);
    const hecho = await afinar(opciones, caido.deps);
    expect(hecho.decision).toBe("sin_cambios");
    expect(hecho.notas).toContain("503");

    const sinPartida = montar([], () => corrida(false, 0, null, "401 clave mala"));
    const nada = await afinar(opciones, sinPartida.deps);
    expect(nada.decision).toBe("sin_concluir");
    expect(sinPartida.vistos).toHaveLength(0);
  });

  it("los controles se miden con el oficio de antes y con el nuevo", async () => {
    const { deps, corridas } = montar([propuesta("Uno."), propuesta("Dos."), propuesta("Tres."), "{}"]);
    await afinar({ ...opciones, n: 5, controles: [{ ...TAREA, nombre: "edicion" }] }, deps);
    expect(corridas.filter((c) => c.etiqueta.startsWith("base")).length).toBe(5 + 5);
    expect(corridas.filter((c) => c.etiqueta.startsWith("nuevo")).length).toBe(5 + 5);
  });

  it("una leccion que no sale no estropea lo adoptado", async () => {
    const { deps } = montar([propuesta("Uno."), propuesta("Dos."), propuesta("Tres."), new Error("503")]);
    const hecho = await afinar(opciones, deps);
    expect(hecho.decision).toBe("adoptado");
    expect(hecho.leccion).toBeNull();
  });

  it("lee el JSON con lo que sabe hacer un modelo alrededor", () => {
    expect(leerJsonDeRespuesta('Aqui va:\n```json\n{"a": 1}\n```\nListo.')).toEqual({ a: 1 });
    expect(leerJsonDeRespuesta('Te propongo {"a": 2} y ya.')).toEqual({ a: 2 });
    expect(() => leerJsonDeRespuesta("nada")).toThrow();
  });
});

describe("lo que no puede salir del juez", () => {
  it("la traza dice lo que hizo el agente, y ningun evento queda sin decidir", () => {
    const eventos: Evento[] = [
      { tipo: "herramienta", paso: 1, nombre: "buscar", pista: "total" },
      { tipo: "resultado", paso: 1, nombre: "buscar", texto: "a.js:3", fallo: false },
      { tipo: "resultado", paso: 2, nombre: "correr", texto: "x".repeat(1000), fallo: true },
    ];
    const traza = trazaDe(eventos);
    expect(traza).toContain("[paso 1] buscar(total)");
    expect(traza).toContain("FALLO");
    expect(traza).toContain("caracteres mas");
  });
});

describe("correrEnCopia, con una tarea de verdad y sin API", () => {
  const limpiar: string[] = [];
  afterEach(() => {
    while (limpiar.length) rmSync(limpiar.pop()!, { recursive: true, force: true });
  });
  const tmp = (): string => {
    const d = mkdtempSync(path.join(tmpdir(), "escuadron-corrida-"));
    limpiar.push(d);
    return d;
  };

  function tarea(): Parameters<typeof correrEnCopia>[0] {
    const carpeta = tmp();
    writeFileSync(path.join(carpeta, "cuenta.js"), "export const uno = 2;\n");
    return {
      nombre: "prueba",
      que: "arreglar",
      carpeta,
      maxPasos: 6,
      turnos: ["Pon uno a 1."],
      juez: () => ({ acerto: true, motivo: "EL JUEZ DICE ESTO" }),
    };
  }

  it("trabaja en una copia, mide y no filtra lo que dijo el juez", async () => {
    const t = tarea();
    const guion = [
      contesta("", [llamada("listar")]),
      contesta("", [llamada("terminar", { resumen: "hecho" })]),
    ];
    const vistos: string[] = [];
    const pedir: Pedir = async (mensajes) => {
      vistos.push(String(mensajes[0]?.content));
      return guion.shift()!;
    };
    const oficio: Oficio = { sistema: "Mira primero el mapa.", guias: {}, lecciones: [] };
    const hecho = await correrEnCopia(t, { pedir, modelo: "m", oficio, etiqueta: "e", almacenes: tmp() });
    expect(hecho.acerto).toBe(true);
    expect(hecho.falloDelProveedor).toBeNull();
    expect(hecho.traza).toContain("listar");
    expect(hecho.traza).not.toContain("EL JUEZ DICE ESTO");
    expect(vistos[0]).toContain("Mira primero el mapa.");
  }, 60_000);

  it("una caida del proveedor se apunta como tal, no como un fallo del agente", async () => {
    const pedir: Pedir = async () => {
      throw new Error("503 saturado");
    };
    const hecho = await correrEnCopia(tarea(), { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
    expect(hecho.falloDelProveedor).toContain("503");
    expect(hecho.tokens).toBeNull();
  }, 60_000);

  it("lo que un oficio no puede nombrar sale de los archivos de la tarea", () => {
    const carpeta = tmp();
    mkdirSync(path.join(carpeta, "src"));
    writeFileSync(path.join(carpeta, "src", "carrito.js"), "");
    writeFileSync(path.join(carpeta, "README.md"), "");
    writeFileSync(path.join(carpeta, "src", "a.js"), "");
    expect(prohibidasDe(carpeta)).toEqual(["carrito"]);
    const lectura = TAREAS.find((x) => x.nombre === "lectura")!;
    expect(paraAfinar(lectura as never).prohibidas).toContain("carrito");
  });
});
