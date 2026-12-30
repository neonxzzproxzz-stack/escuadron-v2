/**
 * El ciclo de afinar, entero y sin gastar una llamada: el juez, lo que ve quien
 * propone y lo que pasa cuando algo falla. `correrEnCopia` con el banco de verdad.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { Pedir, Respuesta } from "../src/bucle.js";
import type { Evento } from "../src/eventos.js";
import type { Mensaje } from "../src/historial.js";
import {
  afinar,
  decidir,
  leerJsonDeRespuesta,
  mediana,
  misionDeComponer,
  misionDeProponer,
  N_PARA_ADOPTAR,
  probabilidadDeSuerte,
  resumir,
  type Corrida,
  type Dependencias,
  type Medida,
  type TareaParaAfinar,
} from "../src/oficio/afinar.js";
import { correrEnCopia, paraAfinar, prohibidasDe, trazaDe } from "../src/oficio/corrida.js";
import type { Decision, Intento, Oficio } from "../src/oficio/oficio.js";
import { bien, fallido } from "../src/resultado.js";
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

  it("acertar mas se adopta si no cabe en la suerte", () => {
    const m = medida("t", [corrida(true, 8), ...varias(false, [9, 9, 9, 9])], varias(true, [9, 9, 9, 9, 9]));
    expect(decidir(m, [], N).decision).toBe("adoptado");
    // De 2 a 5 aciertos de 5 sale por suerte el 8 % de las veces (Fisher: 21 de 252).
    const poco = medida("t", [...varias(true, [8, 8]), ...varias(false, [9, 9, 9])], varias(true, [9, 9, 9, 9, 9]));
    const hecho = decidir(poco, [], N);
    expect(hecho.decision).toBe("rechazado");
    expect(hecho.motivo).toContain("cabe en la suerte");
    expect(hecho.motivo).toContain("el 8 %");
  });

  it("una bajada de la mediana que cabe en la suerte no se adopta, y dice que hace falta", () => {
    // Los pasos de antes y de ahora son casi los mismos, repartidos distinto.
    const m = medida("t", varias(true, [8, 10, 12, 12, 14]), varias(true, [8, 10, 11, 12, 14], 900));
    const hecho = decidir(m, [], N);
    expect(hecho.decision).toBe("rechazado");
    expect(hecho.motivo).toContain("mas N");
  });

  it("la probabilidad de suerte cuenta todos los repartos, y con 0 y 1 es la de Fisher", () => {
    expect(probabilidadDeSuerte([10, 10, 10, 10, 10], [8, 8, 8, 8, 8])).toBeCloseTo(1 / 252);
    expect(probabilidadDeSuerte([1, 1, 1, 0, 0], [0, 0, 0, 0, 0])).toBeCloseTo(21 / 252);
    expect(probabilidadDeSuerte([5, 5], [5, 5])).toBe(1);
    expect(probabilidadDeSuerte([], [1])).toBe(1);
    // Mas de 200.000 repartos: se sortean con semilla fija, y sale lo mismo cada vez.
    const muchos = Array.from({ length: 15 }, (_, i) => 10 + (i % 5));
    const menos = muchos.map((p) => p - 2);
    const una = probabilidadDeSuerte(muchos, menos);
    expect(una).toBe(probabilidadDeSuerte(muchos, menos));
    expect(una).toBeLessThan(0.05);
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

describe("decidir y la suerte: lo que cabe en el ruido no es una mejora", () => {
  const N = N_PARA_ADOPTAR;
  // [medido, CLAUDE.md «Medir»] la misma tarea dio 8, 10, 12, 12 y 14 pasos.
  const PASOS = [8, 10, 12, 12, 14];

  /** Un sorteo con semilla (mulberry32): la misma cuenta cada vez que se corre. */
  function sorteo(semilla: number): () => number {
    let s = semilla >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Cuantas veces se adopta un oficio cuyas corridas salen del mismo reparto que las
   * de antes, con `menos` pasos menos en cada una. Los tokens, proporcionales a los
   * pasos con un 10 % de ruido [SUPUESTO: no se ha medido su reparto]. Con un
   * control que tampoco cambia, como `node afinar.js lectura --control edicion`.
   */
  function adoptadas(menos: number, conControl: boolean, veces = 2000): number {
    const azar = sorteo(20261031);
    const una = (quita: number): Corrida => {
      const pasos = PASOS[Math.floor(azar() * PASOS.length)]! - quita;
      return corrida(true, pasos, Math.round(pasos * 6000 * (0.9 + 0.2 * azar())));
    };
    const cinco = (quita = 0): Corrida[] => Array.from({ length: N }, () => una(quita));
    let adoptado = 0;
    for (let i = 0; i < veces; i++) {
      const controles = conControl ? [medida("c", cinco(), cinco())] : [];
      if (decidir(medida("t", cinco(), cinco(menos)), controles, N).decision === "adoptado") adoptado++;
    }
    return adoptado / veces;
  }

  it("un oficio que no cambia nada casi nunca se adopta por suerte", () => {
    // [medido, 31-10] con "cualquier bajada de la mediana", el 28 % con el control y
    // el 39 % sin el; con la prueba de la suerte, el 2 y el 3 %.
    expect(adoptadas(0, true)).toBeLessThan(0.05);
    expect(adoptadas(0, false)).toBeLessThan(0.05);
  });

  it("una mejora grande se sigue adoptando: rechazarlo todo tambien pasaria la de arriba", () => {
    // Sin control, para mirar solo esto: [medido, 31-10] el 99,5 %. Con el control
    // y su holgura de 1 paso baja al 73 %: el ruido del control tumba una de cada
    // cuatro, igual que antes de este cambio.
    expect(adoptadas(6, false)).toBeGreaterThan(0.95);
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
  it("de lo intentado antes, el que propone ve que se probo y si se quedo, nunca las cuentas del juez", () => {
    const intento = (decision: Decision, motivo: string): Intento => ({
      id: "20261031-120000-abcd",
      fecha: "2026-10-31T12:00:00.000Z",
      modelo: "m",
      tarea: "lectura",
      decision,
      motivo,
      oficio: { sistema: "Lee el mapa antes de abrir nada.", guias: {}, lecciones: [] },
      notas: "en el paso 3 leyo tres archivos que no hacian falta",
      leccion: null,
    });
    // Los dos acabaron sin quedarse; solo se distinguen en lo que dijo el juez.
    const uno = [intento("rechazado", "no mejora: antes 5/5 aciertan, mediana 12 pasos y 70000 tokens; ahora 5/5 aciertan, mediana 12 pasos y 69000 tokens.")];
    const otro = [intento("ensayo", "gasta menos pasos sin gastar mas tokens, pero con N=1 no es una medida: antes 1/1 aciertan, mediana 12 pasos; ahora 1/1 aciertan, mediana 9 pasos.")];
    const base = corrida(true, 10);
    const misiones = [
      (i: Intento[]) => misionDeProponer("general", TAREA, base, null, i),
      (i: Intento[]) => misionDeComponer(TAREA, base, [], null, i),
    ];
    for (const mision of misiones) {
      expect(mision(uno)).toEqual(mision(otro));
      const texto = JSON.stringify(mision(uno));
      expect(texto).toContain("leyo tres archivos que no hacian falta");
      expect(texto).not.toMatch(/aciertan|mediana|5\/5|tokens;/);
    }
  });

  it("la traza dice lo que hizo el agente, y ningun evento queda sin decidir", () => {
    const eventos: Evento[] = [
      { tipo: "herramienta", paso: 1, nombre: "buscar", pista: "total" },
      { tipo: "resultado", paso: 1, nombre: "buscar", ...bien("a.js:3") },
      { tipo: "resultado", paso: 2, nombre: "correr", ...fallido("x".repeat(1000)) },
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

  it("lo que el agente deja en segundo plano no tumba la corrida al borrar la copia", async () => {
    const guion = [
      contesta("", [llamada("correr", { comando: "node -e \"setInterval(() => {}, 1000)\" > vivo.log 2>&1 &" })]),
      contesta("", [llamada("terminar", { resumen: "hecho" })]),
    ];
    const pedir: Pedir = async () => guion.shift()!;
    const hecho = await correrEnCopia(tarea(), { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
    expect(hecho.acerto).toBe(true);
    expect(hecho.falloDelProveedor).toBeNull();
  }, 60_000);

  it("una caida del proveedor se apunta como tal, no como un fallo del agente", async () => {
    const pedir: Pedir = async () => {
      throw new Error("503 saturado");
    };
    const hecho = await correrEnCopia(tarea(), { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
    expect(hecho.falloDelProveedor).toContain("503");
    expect(hecho.tokens).toBeNull();
  }, 60_000);

  /**
   * Lo que el agente deja con `&` no puede seguir vivo cuando juzga el juez, ni
   * durante la corrida siguiente: el juez veria un archivo que el trabajo sigue
   * cambiando, su CPU falsearia los segundos de las otras, y en Windows borrar la
   * carpeta con el proceso dentro da EPERM. El trabajo dice su pid con `jobs`.
   */
  describe("lo que dejo en segundo plano", () => {
    const pids: number[] = [];
    const vivo = (pid: number): boolean => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    afterEach(() => {
      // Contra el codigo viejo, el trabajo seguiria vivo: que no se quede corriendo.
      for (const pid of pids.splice(0)) if (vivo(pid)) process.kill(pid, "SIGKILL");
    });

    const lanza = contesta("", [
      llamada("correr", {
        comando: `node -e "console.log('pid=' + process.pid); setInterval(() => {}, 1000)" & sleep 1 && jobs`,
      }),
    ]);
    /** El pid que imprimio el trabajo, del resultado de `correr` que ve el modelo. */
    const pidDe = (mensajes: readonly { content?: unknown }[]): number => {
      const texto = mensajes.map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
      const hallado = /pid=(\d+)/.exec(texto);
      if (!hallado) throw new Error(`el trabajo no dijo su pid:\n${texto.slice(-2000)}`);
      const pid = Number(hallado[1]);
      pids.push(pid);
      return pid;
    };

    it("se para, y se espera a que muera, antes del juez", async () => {
      const t = tarea();
      let pid = 0;
      const guion = [lanza, contesta("", [llamada("terminar", { resumen: "hecho" })])];
      const pedir: Pedir = async (mensajes) => {
        if (guion.length === 1) pid = pidDe(mensajes);
        return guion.shift()!;
      };
      let vivoAlJuzgar: boolean | null = null;
      t.juez = () => {
        vivoAlJuzgar = vivo(pid);
        return { acerto: true, motivo: "" };
      };
      const hecho = await correrEnCopia(t, { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
      expect(hecho.falloDelProveedor).toBeNull();
      expect(pid).toBeGreaterThan(0);
      expect(vivoAlJuzgar).toBe(false);
    }, 60_000);

    it("tambien si la corrida acaba en un error, antes de borrar la copia", async () => {
      // Un proveedor caido lo recoge el turno y llega al juez. Lo que acaba en el
      // `catch`, sin pasar por el juez, es una respuesta que el bucle no sabe leer.
      let pid = 0;
      let llamadas = 0;
      const pedir: Pedir = async (mensajes) => {
        if (llamadas++ === 0) return lanza;
        pid = pidDe(mensajes);
        return { texto: "" } as unknown as Respuesta;
      };
      let juzgado = false;
      const t = tarea();
      t.juez = () => {
        juzgado = true;
        return { acerto: true, motivo: "" };
      };
      const hecho = await correrEnCopia(t, { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
      expect(hecho.falloDelProveedor).not.toBeNull();
      expect(juzgado).toBe(false);
      expect(pid).toBeGreaterThan(0);
      expect(vivo(pid)).toBe(false);
    }, 60_000);
  });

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

  it("soporta turnos con objeto { texto, soloPlan, maxPasos } y cuenta cierres de `charla` en pasos y tokens", async () => {
    const t = tarea();
    t.turnos = [
      { texto: "Analiza sin tocar archivos.", soloPlan: true, maxPasos: 4 },
      { texto: "Aplica el cambio.", soloPlan: false, maxPasos: 6 },
    ];
    expect(paraAfinar(t).encargo).toBe("Analiza sin tocar archivos.\n\nAplica el cambio.");

    const sistemasVistos: string[] = [];
    const guion = [
      // Turno 1 (soloPlan: true): cierra hablando (`charla`, sin `terminar`) en paso 1.
      { texto: "Plan listo: cambiar uno a 1.", llamadas: [], uso: { entrada: 100, salida: 20, total: 120, cacheados: 0 } },
      // Turno 2 (Auto): trabaja y cierra con `terminar` en paso 2.
      { ...contesta("", [llamada("listar")]), uso: { entrada: 200, salida: 30, total: 230, cacheados: 150 } },
      { ...contesta("", [llamada("terminar", { resumen: "hecho" })]), uso: { entrada: 250, salida: 40, total: 290, cacheados: 200 } },
    ];
    const pedir: Pedir = async (mensajes) => {
      sistemasVistos.push(String(mensajes[0]?.content));
      return guion.shift()!;
    };
    const hecho = await correrEnCopia(t, { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
    expect(hecho.acerto).toBe(true);
    expect(hecho.falloDelProveedor).toBeNull();
    // Turno 1 fue en modo plan (solo lectura) y Turno 2 en modo Auto.
    expect(sistemasVistos[0]).toMatch(/MODO PLAN|solo lectura/i);
    expect(sistemasVistos[1]).not.toMatch(/MODO PLAN/i);
    // 1 paso de `charla` + 2 pasos de `fin` = 3 pasos; tokens = 120 + 230 + 290 = 640.
    expect(hecho.pasos).toBe(3);
    expect(hecho.tokens).toBe(640);
  }, 60_000);

  it("si un turno `charla` no trajo `uso`, `tokens` queda null (parcial no se compara)", async () => {
    const t = tarea();
    t.turnos = [
      { texto: "Responde en plan.", soloPlan: true },
      "Ahora termina.",
    ];
    const guion = [
      // Turno 1 (`charla`) SIN uso
      { texto: "Plan listo.", llamadas: [] },
      // Turno 2 (`fin`) CON uso
      { ...contesta("", [llamada("listar")]), uso: { entrada: 100, salida: 10, total: 110 } },
      { ...contesta("", [llamada("terminar", { resumen: "hecho" })]), uso: { entrada: 120, salida: 15, total: 135 } },
    ];
    const pedir: Pedir = async () => guion.shift()!;
    const hecho = await correrEnCopia(t, { pedir, modelo: "m", oficio: null, etiqueta: "e", almacenes: tmp() });
    expect(hecho.pasos).toBe(3);
    expect(hecho.tokens).toBeNull();
  }, 60_000);
});
