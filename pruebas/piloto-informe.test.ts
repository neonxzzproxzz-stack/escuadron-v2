/**
 * El juicio del piloto: lo decide el juez, no lo que Claude diga de si mismo.
 * Cada motivo de NO PASA tiene su prueba, partiendo de una corrida que pasa.
 */

import { describe, expect, it } from "vitest";

import type { LoQueDijo } from "../src/piloto/claude.js";
import { escribirInforme, juzgar, leerInformeDeClaude, type Corrida, type InformeDeClaude } from "../src/piloto/informe.js";

const suInforme: InformeDeClaude = {
  terminado: true,
  resumen: "Arregle la nota.",
  decisiones: [{ pregunta: "Que dice la nota", elegida: "Nombrar al ultimo que contesto", otras: ["Quitarla"], reversible: true }],
  sin_demostrar: ["La prueba corta con GLM"],
  pendiente_para_el_usuario: [],
};

function dicho(extra: Partial<LoQueDijo> = {}): LoQueDijo {
  return {
    sesion: "s-1", modelo: "claude-opus-5-5", herramientas: ["Bash: npm run todo"], lineasRaras: 0, reintentos: [],
    resultado: { subtipo: "success", esError: false, costeUsd: 2.5, turnos: 30, ms: 1_800_000, negados: [], estructurado: suInforme },
    ...extra,
  };
}

function buena(): Corrida {
  const bateria = { veredicto: "verde" as const, linea: "540 pasan (544)", como: "codigo 0", ms: 200_000, registro: "b.log" };
  return {
    id: "20260926-150000-aviso-modelo", tarea: { id: "aviso-modelo", titulo: "El aviso miente" }, rama: "piloto/aviso-modelo-20260926-150000",
    base: { nombre: "master", commit: "0123456789abcdef0123456789abcdef01234567" }, inicio: "2026-09-26T20:00:00.000Z",
    carpeta: "C:/datos/corridas/x",
    pedido: { modelo: "claude-opus-5-5", esfuerzo: "xhigh", presupuestoUsd: 20, plazoMin: 90 },
    memoriaLibreMb: { inicio: 700 }, bateriaAntes: [bateria], bateriaDespues: [bateria],
    claudeAcabo: { como: "codigo 0", ms: 1_800_000 }, dicho: dicho(), informeDeClaude: suInforme,
    commits: ["abc1234 prueba en rojo", "def5678 arreglo"], diffCorto: "2 files changed, 40 insertions(+)",
    revision: { archivos: [{ ruta: "src/bucle.ts", estado: "cambiado", mas: 10, menos: 2 }], graves: [], avisos: [], deLasPruebas: ["pruebas/bucle.test.ts"] },
    rojo: { estado: "rojo", detalle: "2 de 40 fallan con el codigo viejo" },
    fueraDeLaRama: [],
  };
}

describe("juzgar", () => {
  it("todo en orden: PASA", () => {
    expect(juzgar(buena())).toEqual({ veredicto: "PASA", motivos: [], revisar: [] });
  });

  const noPasa: [string, (c: Corrida) => void, RegExp][] = [
    ["la bateria despues no es verde", (c) => { c.bateriaDespues = [{ ...c.bateriaDespues[0]!, veredicto: "rojo" }]; }, /bateria despues: rojo/],
    ["no hay commits", (c) => { c.commits = []; }, /no hay commits/],
    ["quedaron cambios sin commit", (c) => { c.copiaQueda = "quedaron 2 cambio(s) sin commit"; }, /sin commit/],
    ["algo fuera de su rama se movio", (c) => { c.fueraDeLaRama = ["la rama base se movio"]; }, /fuera de su rama/],
    ["un grave del diff", (c) => { c.revision!.graves = ["x: 1 .only nuevo"]; }, /\.only/],
    ["sus pruebas pasan con el codigo viejo", (c) => { c.rojo = { estado: "verde", detalle: "40 pasan" }; }, /no prueban el arreglo/],
    ["no anadio pruebas", (c) => { c.rojo = { estado: "sin-pruebas", detalle: "" }; }, /liston pide una prueba/],
    ["Claude acabo con error", (c) => { c.dicho!.resultado = { ...c.dicho!.resultado!, subtipo: "error_max_budget_usd", esError: true }; }, /error_max_budget_usd/],
    ["Claude no dio resultado", (c) => { delete c.dicho!.resultado; }, /no llego a dar su resultado/],
    ["Claude dice que no termino, aunque todo lo demas este verde", (c) => { c.informeDeClaude = { ...suInforme, terminado: false }; }, /NO termino/],
  ];
  for (const [que, romper, motivo] of noPasa) {
    it(`NO PASA si ${que}`, () => {
      const c = buena();
      romper(c);
      const j = juzgar(c);
      expect(j.veredicto).toBe("NO PASA");
      expect(j.motivos.join("\n")).toMatch(motivo);
    });
  }

  it("el informe de Claude no puede mejorar el veredicto: dice terminado y la bateria esta roja", () => {
    const c = buena();
    c.bateriaDespues = [{ ...c.bateriaDespues[0]!, veredicto: "tipos" }];
    expect(juzgar(c).veredicto).toBe("NO PASA");
  });

  it("si el entorno fallo antes de lanzar a Claude, NO CORRIO (no es culpa de la tarea)", () => {
    const c = buena();
    c.parada = { fase: "entorno", motivo: "la bateria ya falla ANTES" };
    expect(juzgar(c)).toEqual({ veredicto: "NO CORRIO", motivos: ["la bateria ya falla ANTES"], revisar: [] });
  });

  const revisar: [string, (c: Corrida) => void, RegExp][] = [
    ["un aviso del diff", (c) => { c.revision!.avisos = ["x: 1 prueba saltada"]; }, /saltada/],
    ["le negaron permisos", (c) => { c.dicho!.resultado!.negados = ["Bash: git push"]; }, /negaron 1 permiso/],
    ["deja algo para el usuario", (c) => { c.informeDeClaude = { ...suInforme, pendiente_para_el_usuario: ["La caja"] }; }, /pendiente para ti: La caja/],
    ["tomo una decision que no es reversible", (c) => {
      c.informeDeClaude = { ...suInforme, decisiones: [{ ...suInforme.decisiones[0]!, reversible: false }] };
    }, /NO reversibles/],
    ["no devolvio su informe", (c) => { c.informeDeClaude = { error: "Claude no devolvio su informe" }; }, /no devolvio su informe/],
    ["la bateria de antes hubo que repetirla", (c) => { c.bateriaAntes = [{ ...c.bateriaAntes[0]!, veredicto: "aborto-nativo" }, c.bateriaAntes[0]!]; }, /repetirla/],
  ];
  for (const [que, tocar, aviso] of revisar) {
    it(`REVISAR si ${que}`, () => {
      const c = buena();
      tocar(c);
      const j = juzgar(c);
      expect(j.veredicto).toBe("REVISAR");
      expect(j.revisar.join("\n")).toMatch(aviso);
    });
  }
});

describe("leerInformeDeClaude", () => {
  it("del structured_output", () => {
    expect(leerInformeDeClaude(dicho())).toEqual(suInforme);
  });

  it("si no vino estructurado, de un JSON en su texto final", () => {
    const d = dicho();
    delete d.resultado!.estructurado;
    d.resultado!.texto = `Aqui va:\n\`\`\`json\n${JSON.stringify(suInforme)}\n\`\`\``;
    expect(leerInformeDeClaude(d)).toEqual(suInforme);
  });

  it("con otra forma, lo dice; no lo da por bueno", () => {
    expect(leerInformeDeClaude(dicho({ resultado: { subtipo: "success", esError: false, negados: [], estructurado: { terminado: "si" } } })))
      .toEqual({ error: "Claude devolvio un informe sin la forma pedida" });
    expect(leerInformeDeClaude({ herramientas: [], lineasRaras: 0, reintentos: [] })).toEqual({ error: "Claude no devolvio su informe" });
  });
});

describe("escribirInforme", () => {
  it("empieza por el veredicto, y los motivos van antes que cualquier otra cosa", () => {
    const c = buena();
    c.commits = [];
    const texto = escribirInforme(c, juzgar(c));
    expect(texto.startsWith("# NO PASA · El aviso miente")).toBe(true);
    expect(texto.indexOf("## Por que no pasa")).toBeLessThan(texto.indexOf("| Rama"));
  });

  it("dice con que modelo y esfuerzo trabajo, y lo que eligio el solo", () => {
    const texto = escribirInforme(buena(), juzgar(buena()));
    expect(texto).toContain("pedido `claude-opus-5-5` con esfuerzo `xhigh`; la sesion dijo `claude-opus-5-5`");
    expect(texto).toContain("Que dice la nota → **Nombrar al ultimo que contesto** (otras: Quitarla)");
    expect(texto).toContain("claude --resume s-1");
  });

  it("la orden de fusionar funciona aunque la base haya avanzado: --no-ff, no --ff-only", () => {
    // [medido, 27-09-2026] La rama del aviso de corte salia de 9da4f09, y en
    // `master` ya estaban encima los commits del cierre: `--ff-only` no cabia.
    const c = buena();
    const texto = escribirInforme(c, juzgar(c));
    expect(texto).toContain(`\`git merge --no-ff ${c.rama}\``);
    expect(texto).not.toContain("--ff-only");
  });

  it("lo que no se sabe se dice, no se pone a cero", () => {
    const c = buena();
    c.dicho!.resultado = { subtipo: "success", esError: false, negados: [] };
    const texto = escribirInforme(c, juzgar(c));
    expect(texto).toContain("success; turnos: no lo dijo; duracion: no lo dijo; gasto: no lo dijo");
    expect(texto).not.toMatch(/~0\.00 USD/);
  });
});
