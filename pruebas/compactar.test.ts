/**
 * Auto-compactacion iterativa anclada, vista desacoplada y presupuesto real (`src/compactar.ts`).
 */

import { describe, expect, it } from "vitest";

import {
  COLA_CALIENTE_CHARS,
  MAX_RECUPERACIONES_CONTEXTO,
  TOPE_RESUMEN,
  armarResumenCompactado,
  compactacionApagada,
  contextoConfigurado,
  excedePresupuesto,
  instruccionDeCompactacion,
  limiteDeCaracteres,
  resumenMecanico,
  rutasEnCola,
  vistaParaElModelo,
} from "../src/compactar.js";
import { LIMITE_HISTORIAL, historialRoto } from "../src/historial.js";
import type { Mensaje } from "../src/historial.js";

const sistema: Mensaje = { role: "system", content: "sistema fijo" };
const user = (content: string): Mensaje => ({ role: "user", content });
const asst = (content: string | null, tool_calls?: Extract<Mensaje, { role: "assistant" }>["tool_calls"]): Mensaje =>
  tool_calls ? { role: "assistant", content, tool_calls } : { role: "assistant", content };
const tool = (id: string, content: string): Mensaje => ({ role: "tool", tool_call_id: id, content });

describe("vistaParaElModelo", () => {
  const historialBase = (): Mensaje[] => [
    sistema,
    user("encargo 1"),
    asst(null, [{ id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"a.ts"}' } }]),
    tool("c1", "contenido viejo"),
    asst("termine parte 1"),
    user("encargo 2"),
    asst(null, [{ id: "c2", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"b.ts"}' } }]),
    tool("c2", "contenido nuevo"),
  ];

  it("sin compactacion devuelve el historial intacto", () => {
    const m = historialBase();
    expect(vistaParaElModelo(m, null, "encargo 2")).toEqual(m);
  });

  it("con frontera en `user`, antepone el resumen como prefijo sin mutar `mensajes` ni duplicar `user`", () => {
    const m = historialBase();
    const copiaAntes = JSON.stringify(m);
    const vista = vistaParaElModelo(m, { desde: 5, resumen: "[RESUMEN]" }, "encargo 2");

    expect(JSON.stringify(m)).toBe(copiaAntes); // transcript intacto
    expect(vista[0]).toEqual(sistema);
    expect(vista[1]).toEqual({ role: "user", content: "[RESUMEN]\n\nencargo 2" });
    expect(vista[2]).toEqual(m[6]);
    expect(vista[3]).toEqual(m[7]);
    expect(vista).toHaveLength(4);
    // Nunca dos `user` seguidos.
    for (let i = 1; i < vista.length; i++) {
      expect(vista[i - 1]!.role === "user" && vista[i]!.role === "user").toBe(false);
    }
    expect(historialRoto(vista)).toBe("");
  });

  it("con frontera en `assistant`, inserta un unico `user` con resumen y encargo actual", () => {
    const m = historialBase();
    const vista = vistaParaElModelo(m, { desde: 6, resumen: "[RESUMEN]" }, "encargo 2");

    expect(vista[0]).toEqual(sistema);
    expect(vista[1]).toEqual({
      role: "user",
      content: "[RESUMEN]\n\nEncargo actual del usuario: encargo 2",
    });
    expect(vista[2]).toEqual(m[6]);
    expect(vista[3]).toEqual(m[7]);
    expect(historialRoto(vista)).toBe("");
  });

  it("con frontera al final (cola vacia), inserta un unico `user` valido", () => {
    const m = historialBase();
    const vista = vistaParaElModelo(m, { desde: m.length, resumen: "[RESUMEN]" }, "encargo 2");

    expect(vista).toHaveLength(2);
    expect(vista[1]!.role).toBe("user");
    expect(vista[1]!.content).toContain("[RESUMEN]");
    expect(vista[1]!.content).toContain("encargo 2");
    expect(historialRoto(vista)).toBe("");
  });

  it("inyecta modo y presupuesto efimeros en caliente al proyectar sin congelarlos en compactacion.resumen", () => {
    const m = historialBase();
    const comp = { desde: 5, resumen: "[RESUMEN PERSISTIDO]" };
    const vistaPlan = vistaParaElModelo(m, comp, "encargo 2", { soloPlan: true, maxPasos: 6 });
    const vistaAuto = vistaParaElModelo(m, comp, "encargo 2", {
      soloPlan: false,
      maxPasos: 24,
      carpetasPermitidas: ["/externa"],
    });

    expect(comp.resumen).toBe("[RESUMEN PERSISTIDO]");
    expect(vistaPlan[1]!.content).toContain("MODO PLAN");
    expect(vistaPlan[1]!.content).toContain("6 pasos");
    expect(vistaAuto[1]!.content).toContain("Auto");
    expect(vistaAuto[1]!.content).toContain("24 pasos");
    expect(vistaAuto[1]!.content).not.toContain("6 pasos");
    expect(vistaAuto[1]!.content).toContain("/externa");
    expect(historialRoto(vistaPlan)).toBe("");
    expect(historialRoto(vistaAuto)).toBe("");
  });
});

describe("plantillas, estado de maquina y resumen mecanico", () => {
  it("instruccionDeCompactacion incluye las 5 secciones exactas y la regla de actualizacion iterativa solo con resumen previo", () => {
    const primera = instruccionDeCompactacion(false);
    const iterativa = instruccionDeCompactacion(true);
    for (const titulo of [
      "## Objetivo y restricciones del usuario",
      "## Decisiones tomadas y enfoques descartados",
      "## Archivos relevantes y cambios realizados",
      "## Errores y resultados de pruebas",
      "## Estado actual y siguiente paso concreto",
    ]) {
      expect(primera).toContain(titulo);
      expect(iterativa).toContain(titulo);
    }
    expect(primera).not.toContain("ACTUALÍZALO");
    expect(iterativa).toContain("ACTUALÍZALO");
  });

  it("armarResumenCompactado anade el bloque verificado por la maquina y respeta TOPE_RESUMEN", () => {
    const bloque = armarResumenCompactado("x".repeat(TOPE_RESUMEN + 5_000), {
      planActual: ["[hecho] leer", "[en curso] editar"],
      tocadosEnTurno: ["src/a.ts"],
      sinVerificar: ["src/a.ts"],
      ultimaFallida: { comando: "npm test", codigo: 1 },
      leidosAntes: ["src/viejo.ts"],
    });
    expect(bloque.length).toBeLessThanOrEqual(TOPE_RESUMEN);
    expect(bloque).toContain("## Estado verificado por la máquina (fuente de verdad)");
    expect(bloque).toContain("[en curso] editar");
    expect(bloque).toContain("src/a.ts");
    expect(bloque).toContain("npm test (código 1)");
    expect(bloque).toContain("src/viejo.ts");
    expect(bloque).toContain("Continúa el trabajo desde el último paso pendiente");
  });

  it("resumenMecanico arma un resumen extractivo determinista con rutas y errores", () => {
    const compacto: Mensaje[] = [
      user("arregla el bug en calc.ts"),
      asst(null, [{ id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"src/calc.ts"}' } }]),
      tool("c1", "const x = 1;"),
      asst(null, [{ id: "c2", type: "function", function: { name: "correr", arguments: '{"comando":"node test.js"}' } }]),
      tool("c2", "ERROR: fallo assertion en test.js"),
    ];
    const resumen = resumenMecanico(compacto, "arregla el bug en calc.ts");
    expect(resumen).toContain("## Objetivo y restricciones del usuario");
    expect(resumen).toContain("arregla el bug en calc.ts");
    expect(resumen).toContain("src/calc.ts");
    expect(resumen).toContain("fallo assertion en test.js");
  });

  it("rutasEnCola extrae rutas de herramientas en la cola activa", () => {
    const cola: Mensaje[] = [
      asst(null, [
        { id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"src/a.ts"}' } },
        { id: "c2", type: "function", function: { name: "editar_archivo", arguments: '{"ruta":"src/b.ts","viejo":"x","nuevo":"y"}' } },
        { id: "c3", type: "function", function: { name: "mover", arguments: '{"origen":"src/c.ts","destino":"src/d.ts"}' } },
      ]),
    ];
    expect(rutasEnCola(cola)).toEqual(["src/a.ts", "src/b.ts", "src/d.ts"]);
  });
});

describe("presupuesto y configuracion", () => {
  it("constantes esperadas por la especificacion", () => {
    expect(TOPE_RESUMEN).toBe(12_000);
    expect(COLA_CALIENTE_CHARS).toBe(32_000);
    expect(MAX_RECUPERACIONES_CONTEXTO).toBe(2);
  });

  it("contextoConfigurado valida ESCUADRON_CONTEXTO en [4096, 10000000]", () => {
    expect(contextoConfigurado({})).toBeNull();
    expect(contextoConfigurado({ ESCUADRON_CONTEXTO: "32768" })).toBe(32_768);
    expect(contextoConfigurado({ ESCUADRON_CONTEXTO: "100" })).toBeNull();
    expect(contextoConfigurado({ ESCUADRON_CONTEXTO: "abc" })).toBeNull();
  });

  it("excedePresupuesto usa tokens reales si conoce la ventana y LIMITE_HISTORIAL si no", () => {
    const grande = [sistema, user("a".repeat(50_000))];
    // Sin ventana conocida: 50k < 240k -> false.
    expect(excedePresupuesto(grande, { ventanaTokens: null, maxTokensSalida: 8_192, ultimoUso: null })).toBe(false);
    // Con ventana conocida 16.384 (umbral = floor((16384 - 8192)*0.8) = 6553 tokens): 50k chars >> 6553 tokens -> true.
    expect(excedePresupuesto(grande, { ventanaTokens: 16_384, maxTokensSalida: 8_192, ultimoUso: null })).toBe(true);
    // Con uso real medido que ya supera el umbral (incluso con menos chars por el peso de tools).
    const chico = [sistema, user("hola")];
    expect(
      excedePresupuesto(chico, {
        ventanaTokens: 32_768,
        maxTokensSalida: 8_192,
        ultimoUso: { tokens: 20_000, charsVista: 100 },
      }),
    ).toBe(true);
    // Sin ventana conocida, mas de LIMITE_HISTORIAL -> true.
    const enorme = [sistema, user("x".repeat(LIMITE_HISTORIAL + 100))];
    expect(excedePresupuesto(enorme, { ventanaTokens: null, maxTokensSalida: 8_192, ultimoUso: null })).toBe(true);
  });

  it("limiteDeCaracteres descuenta el peso real de `tools` medido en ultimoUso para que Nivel 1 actue antes que Nivel 2", () => {
    // Ventana 16.000 -> umbral = 6.246 tokens.
    // Vista de 10.000 chars pero `ultimoUso.tokens = 7.500` (porque `tools` ocupan ~4.500 tokens).
    // Con `umbral * 2.0 = 12.492`, Nivel 1 creia que sobraba sitio (> 10.000) y no recortaba nada.
    const presupuesto = {
      ventanaTokens: 16_000,
      maxTokensSalida: 8_192,
      ultimoUso: { tokens: 7_500, charsVista: 10_000 },
    };
    expect(limiteDeCaracteres(presupuesto)).toBeLessThan(10_000);
    expect(limiteDeCaracteres(presupuesto)).toBeGreaterThanOrEqual(4_000);
  });

  it("ESCUADRON_SIN_COMPACTAR=1 apaga la compactacion", () => {
    const antes = process.env["ESCUADRON_SIN_COMPACTAR"];
    try {
      delete process.env["ESCUADRON_SIN_COMPACTAR"];
      expect(compactacionApagada()).toBe(false);
      process.env["ESCUADRON_SIN_COMPACTAR"] = "1";
      expect(compactacionApagada()).toBe(true);
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_COMPACTAR"];
      else process.env["ESCUADRON_SIN_COMPACTAR"] = antes;
    }
  });
});
