/**
 * El traductor de Claude Code (`src/claude/traducir.ts`): los mensajes del SDK,
 * dichos como los `Evento` que la ventana ya pinta.
 *
 * Las entradas salen de las grabaciones de `sonda-claude.mjs` contra el SDK de
 * verdad (`pruebas/claude/grabaciones/`, 0.3.326, Linux, 17-11-2026), enteras o
 * recortadas a lo que cada prueba mira, y nunca de la documentacion: la forma de
 * un mensaje la dice lo que llego. Lo que ninguna grabacion trae (dos herramientas
 * a la vez, un subagente, un tope de uso pasado) se arma con la forma de un
 * mensaje grabado, cambiando solo lo que la prueba necesita.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { NOMBRES, SOLO_MIRAN, TOPE_DE_RESULTADO, Traductor } from "../src/claude/traducir.js";
import { eventosRotos } from "../src/eventos.js";
import type { Evento } from "../src/eventos.js";
import { datosRotos } from "../src/resultado.js";
import { deTipo } from "./banco.js";

const GRABACIONES = path.join(path.dirname(fileURLToPath(import.meta.url)), "claude", "grabaciones");

/** Una grabacion, sin las lineas de la sonda (`_sonda`): esas no son mensajes del SDK. */
function grabacion(nombre: string): unknown[] {
  return readFileSync(path.join(GRABACIONES, nombre), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as { type?: string })
    .filter((m) => m.type !== "_sonda");
}

/** Un turno entero: el `paso` del principio y lo de cada mensaje. */
function turno(mensajes: unknown[], carpeta = "<CARPETA>"): { eventos: Evento[]; t: Traductor } {
  const t = new Traductor(carpeta);
  return { eventos: [...t.empezarTurno(), ...mensajes.flatMap((m) => t.leer(m))], t };
}

const tipos = (eventos: Evento[]): string[] => eventos.map((e) => e.tipo);

// ── la forma de los mensajes grabados, recortada ────────────────────────────

const asistente = (id: string, bloques: unknown[], padre: string | null = null): unknown => ({
  type: "assistant",
  message: { model: "claude-opus-5-5", id, type: "message", role: "assistant", content: bloques, stop_reason: null },
  parent_tool_use_id: padre,
  session_id: "ses-1",
});
const pide = (id: string, name: string, input: Record<string, unknown>): unknown =>
  ({ type: "tool_use", id, name, input, caller: { type: "direct" } });
const devuelve = (id: string, content: unknown, extra: Record<string, unknown> = {}, padre: string | null = null): unknown => ({
  type: "user",
  message: { role: "user", content: [{ tool_use_id: id, type: "tool_result", content, ...extra }] },
  parent_tool_use_id: padre,
  session_id: "ses-1",
});
/** Como el de `permiso.jsonl`, con el uso que pida la prueba. */
const usoDelPlan = (cincoHoras: number, semana: number, estado = "allowed"): unknown => ({
  type: "rate_limit_event",
  rate_limit_info: {
    status: estado,
    resetsAt: 1794901800,
    rateLimitType: "five_hour",
    overageStatus: "rejected",
    isUsingOverage: false,
    unifiedWindows: {
      five_hour: { utilization: cincoHoras, resetsAt: 1794901800, status: estado },
      seven_day: { utilization: semana, resetsAt: 1794992400, status: "allowed" },
    },
  },
  session_id: "ses-1",
});
/** El `result` de `corte.jsonl`, recortado, con el subtipo que pida la prueba. */
const finalDeError = (subtype: string): unknown => ({
  type: "result",
  subtype,
  is_error: true,
  num_turns: 3,
  total_cost_usd: 0.0439211,
  usage: { input_tokens: 2, cache_creation_input_tokens: 4819, cache_read_input_tokens: 12522, output_tokens: 128 },
  session_id: "ses-1",
});

/** Cada `resultado`, con el nombre de la `herramienta` que tiene delante: si casan, cada uno salio bajo SU fila. */
function parejas(eventos: Evento[]): Array<[string, string]> {
  const fuera: Array<[string, string]> = [];
  let abierta = "";
  for (const e of eventos) {
    if (e.tipo === "herramienta") abierta = e.nombre;
    if (e.tipo === "resultado") fuera.push([abierta, e.nombre]);
  }
  return fuera;
}

describe("los mensajes del SDK, dichos como eventos de escuadron", () => {
  it("un texto solo acaba en charla, con lo gastado", () => {
    const mensajes = grabacion("texto.jsonl");
    const { eventos } = turno(mensajes);
    const final = mensajes.find((m) => (m as { type?: string }).type === "result") as {
      total_cost_usd: number;
      usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number };
    };
    const u = final.usage;
    // De la grabacion, no escrito aqui: rehecha con otro modelo, cuesta otra cosa.
    const coste = final.total_cost_usd.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    expect(tipos(eventos)).toEqual(["paso", "textoFin", "charla"]);
    expect(deTipo(eventos, "textoFin")[0]?.texto).toBe("hola");
    expect(deTipo(eventos, "charla")[0]?.uso).toMatchObject({
      entrada: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
      salida: u.output_tokens,
      total: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens + u.output_tokens,
      cacheados: u.cache_read_input_tokens,
      parcial: false,
    });
    // El coste lo calcula Claude Code a precio de lista: con suscripcion no se paga asi.
    expect(deTipo(eventos, "charla")[0]?.uso?.texto).toContain(`≈ ${coste} $ según Claude Code; con suscripción no es tu factura`);
  });

  it("dice que modelo y que sesion, por su `system/init`", () => {
    const mensajes = grabacion("texto.jsonl");
    const init = mensajes[0] as { type: string; subtype: string; model: string; session_id: string };
    const { t } = turno(mensajes);

    expect(init).toMatchObject({ type: "system", subtype: "init" });
    expect(t.modelo).toBe(init.model);
    expect(t.sesion).toBe(init.session_id);
  });

  it("un Bash sale como correr, su fila antes y su resultado detras", () => {
    const { eventos } = turno(grabacion("permiso.jsonl"));
    const fila = deTipo(eventos, "herramienta")[0];
    const salida = deTipo(eventos, "resultado")[0];

    expect(fila).toMatchObject({ nombre: "correr", pista: 'node -e "console.log(1+1)"' });
    expect(salida).toMatchObject({ nombre: "correr", texto: "2", datos: { fallo: false } });
    // Sin codigo de salida: Claude Code no lo dice, y no se inventa.
    expect(salida?.datos.correr).toBeUndefined();
    expect(eventos.indexOf(fila!)).toBeLessThan(eventos.indexOf(salida!));
  });

  it("un paso al empezar y otro al cerrar cada tanda de resultados, sin tope", () => {
    const { eventos } = turno(grabacion("permiso.jsonl"));

    expect(tipos(eventos).filter((x) => x === "paso")).toHaveLength(2);
    expect(deTipo(eventos, "paso").map((p) => p.n)).toEqual([1, 2]);
    expect(deTipo(eventos, "paso").every((p) => p.de === undefined)).toBe(true);
  });

  it("dos tool_use en un mensaje y los resultados al reves: cada resultado detras de SU herramienta", () => {
    const { eventos } = turno([
      asistente("msg_1", [pide("toolu_r", "Read", { file_path: "<CARPETA>/a.txt" }), pide("toolu_g", "Grep", { pattern: "uno" })]),
      devuelve("toolu_g", "a.txt"),
      devuelve("toolu_r", "1\tuno\n"),
    ]);

    expect(eventosRotos(eventos)).toBe("");
    expect(parejas(eventos)).toEqual([["buscar", "buscar"], ["leer_archivo", "leer_archivo"]]);
  });

  it("y si llegan en dos mensajes, como manda el SDK cada bloque: la segunda espera a que se cierre la primera", () => {
    // [visto en `env.jsonl`] Un mensaje de la API con dos bloques llega como dos
    // `assistant` con el mismo `message.id`: la primera fila sale en cuanto llega.
    const { eventos } = turno([
      asistente("msg_1", [pide("toolu_r", "Read", { file_path: "<CARPETA>/a.txt" })]),
      asistente("msg_1", [pide("toolu_g", "Grep", { pattern: "uno" })]),
      devuelve("toolu_g", "a.txt"),
      devuelve("toolu_r", "1\tuno\n"),
    ]);

    expect(eventosRotos(eventos)).toBe("");
    expect(parejas(eventos)).toEqual([["leer_archivo", "leer_archivo"], ["buscar", "buscar"]]);
    expect(tipos(eventos)).toEqual(["paso", "herramienta", "resultado", "herramienta", "resultado", "paso"]);
  });

  it("lo de un subagente no se pinta: su fila es la de su herramienta", () => {
    const t = new Traductor("<CARPETA>");
    t.empezarTurno();
    const eventos = [
      ...t.leer(asistente("msg_s", [{ type: "text", text: "miro" }, pide("toolu_s", "Bash", { command: "ls" })], "toolu_task")),
      ...t.leer(devuelve("toolu_s", "a.txt", {}, "toolu_task")),
    ];

    expect(eventos).toEqual([]);
  });

  it("un resultado que no cabe se recorta, lo dice y sus tramos cuadran", () => {
    const largo = "linea de un archivo muy largo\n".repeat(1_000);
    const { eventos } = turno([
      asistente("msg_1", [pide("toolu_r", "Read", { file_path: "<CARPETA>/largo.txt" })]),
      devuelve("toolu_r", largo),
    ]);
    const r = deTipo(eventos, "resultado")[0]!;

    expect(r.texto.length).toBeLessThan(TOPE_DE_RESULTADO + 200);
    expect(r.texto.startsWith(largo.slice(0, TOPE_DE_RESULTADO))).toBe(true);
    expect(r.texto).toContain(`${(largo.length - TOPE_DE_RESULTADO).toLocaleString("es")} caracteres más`);
    expect(datosRotos(r.texto, r.datos)).toBe("");
  });

  it("un tool_result con is_error se pinta como fallo", () => {
    const { eventos } = turno(grabacion("env.jsonl"));
    const r = deTipo(eventos, "resultado")[0]!;

    expect(r).toMatchObject({ nombre: "leer_archivo", datos: { fallo: true } });
    expect(r.texto).toContain("denied by your permission settings");
  });

  it("tras editar acaba en fin, con lo tocado", () => {
    const { eventos } = turno(grabacion("editar.jsonl"));
    const fin = deTipo(eventos, "fin")[0];

    expect(tipos(eventos).at(-1)).toBe("fin");
    expect(fin).toMatchObject({ tocados: ["a.txt"], resumenYaEnsenado: true, pasosUsados: 3 });
    expect(fin?.uso?.parcial).toBe(false);
  });

  it("un Edit trae su cambio con los numeros de linea del parche, y un Write que crea, como nuevo", () => {
    const { eventos } = turno(grabacion("editar.jsonl"));
    const [escrito, editado] = deTipo(eventos, "resultado");

    expect(escrito).toMatchObject({ nombre: "escribir_archivo", cambio: { creado: true, anadidas: 1, quitadas: 0 } });
    expect(editado).toMatchObject({ nombre: "editar_archivo", cambio: { creado: false, anadidas: 1, quitadas: 1 } });
    expect(editado?.cambio?.tramos).toEqual([[{ tipo: "-", n: 1, texto: "uno" }, { tipo: "+", n: 1, texto: "dos" }]]);
    expect(deTipo(eventos, "herramienta").map((h) => h.pista)).toEqual(["a.txt", "a.txt"]);
  });

  it("un resultado sin parche no trae cambio: no se inventan numeros de linea", () => {
    const { eventos } = turno([
      asistente("msg_1", [pide("toolu_e", "Edit", { file_path: "<CARPETA>/a.txt", old_string: "uno", new_string: "dos" })]),
      devuelve("toolu_e", "The file <CARPETA>/a.txt has been updated successfully.", {}),
    ]);

    expect(deTipo(eventos, "resultado")[0]?.cambio).toBeUndefined();
  });

  it("un result de error dice el subtipo en palabras", () => {
    const de = (subtipo: string): string => deTipo(turno([finalDeError(subtipo)]).eventos, "error")[0]?.texto ?? "";

    expect(de("error_max_turns")).toContain("agotó sus turnos");
    expect(de("error_max_budget_usd")).toContain("llegó a su tope de gasto");
    expect(de("error_during_execution")).toContain("falló a mitad del turno");
    expect(de("error_raro_nuevo")).toContain("error_raro_nuevo");
  });

  it("solo mirar acaba en charla; tocar algo, en fin", () => {
    expect(tipos(turno(grabacion("env.jsonl")).eventos).at(-1)).toBe("charla");
    expect(tipos(turno(grabacion("permiso.jsonl")).eventos).at(-1)).toBe("fin");
    expect([...SOLO_MIRAN].sort()).toEqual(["Glob", "Grep", "Read", "TodoWrite"]);
  });

  it("lo que piensa sale como pensando; uno vacio (llega solo con su firma) no", () => {
    const { eventos } = turno([asistente("msg_1", [{ type: "thinking", thinking: "", signature: "x" }, { type: "thinking", thinking: "miro el archivo", signature: "y" }])]);

    expect(deTipo(eventos, "pensando").map((p) => p.texto)).toEqual(["miro el archivo"]);
  });

  it("lo que no se conoce se cuenta y no rompe", () => {
    const t = new Traductor("<CARPETA>");
    t.empezarTurno();

    expect(t.leer({ type: "otra_cosa" })).toEqual([]);
    expect(t.leer("basura")).toEqual([]);
    expect(t.leer({ type: "assistant", message: "sin bloques" })).toEqual([]);
    expect(t.desconocidos).toBe(3);
  });

  it("el aviso del plan sale una vez al pasar el tope, por ventana", () => {
    const t = new Traductor("<CARPETA>");
    t.empezarTurno();
    const debajo = t.leer(usoDelPlan(0.79, 0.5));
    const primera = t.leer(usoDelPlan(0.81, 0.5));
    const segunda = t.leer(usoDelPlan(0.83, 0.5));
    const semana = t.leer(usoDelPlan(0.83, 0.93));

    expect(debajo).toEqual([]);
    expect(tipos(primera)).toEqual(["aviso"]);
    expect(segunda).toEqual([]);
    expect(tipos(semana)).toEqual(["aviso"]);
    expect(deTipo(primera, "aviso")[0]?.texto).toMatch(/81 %.*5 horas/);
    expect(deTipo(semana, "aviso")[0]?.texto).toMatch(/93 %.*semana/);
  });

  it("un rejected dice a que hora se reinicia", () => {
    const t = new Traductor("<CARPETA>");
    t.empezarTurno();
    const [aviso] = deTipo(t.leer(usoDelPlan(1, 0.5, "rejected")), "aviso");

    expect(aviso?.texto).toMatch(/\d{1,2}:\d{2}/);
  });

  it("un Bash con `description` la lleva a su fila, en una linea; sin ella, no hay campo", () => {
    // [usuario, 18-11] La fila de un comando dice que hace, como en Claude Code.
    const { eventos } = turno([
      asistente("msg_1", [pide("toolu_a", "Bash", { command: "npm test", description: "Corre las\n pruebas" })]),
      devuelve("toolu_a", "ok"),
      asistente("msg_2", [pide("toolu_b", "Bash", { command: "ls" })]),
      devuelve("toolu_b", "a.txt"),
      asistente("msg_3", [pide("toolu_c", "Read", { file_path: "<CARPETA>/a.txt", description: "no es de Bash" })]),
    ]);
    const filas = deTipo(eventos, "herramienta");

    expect(filas.map((f) => f.descripcion)).toEqual(["Corre las pruebas", undefined, undefined]);
    expect(filas[1]).not.toHaveProperty("descripcion");
    expect(filas[2]).not.toHaveProperty("descripcion");
  });

  it("la pista de un archivo es relativa, tambien con c:\\ en vez de C:\\", () => {
    const { eventos } = turno(
      [asistente("msg_1", [pide("toolu_r", "Read", { file_path: "c:\\Users\\x\\proyecto\\src\\a.ts" })])],
      "C:\\Users\\x\\proyecto",
    );

    expect(deTipo(eventos, "herramienta")[0]?.pista).toBe("src\\a.ts");
  });

  it("una herramienta sin nombre de escuadron sale con el suyo", () => {
    const { eventos } = turno([asistente("msg_1", [pide("toolu_w", "WebFetch", { url: "https://example.com" })])]);

    expect(deTipo(eventos, "herramienta")[0]?.nombre).toBe("WebFetch");
    expect(NOMBRES["Bash"]).toBe("correr");
  });

  it("cortado: el cancelado con lo contado hasta el corte", () => {
    const t = new Traductor("<CARPETA>");
    t.empezarTurno();
    for (const m of grabacion("corte.jsonl").slice(0, 2)) t.leer(m);
    const cancelado = t.cortado();

    expect(cancelado).toMatchObject({ tipo: "cancelado", tocados: [], pudoTocar: true, pasosUsados: 1 });
    expect(cancelado.tipo === "cancelado" && cancelado.gasto).toMatch(/no se sabe/);
  });

  const grabaciones = readdirSync(GRABACIONES).filter((a) => a.endsWith(".jsonl"));

  it.each(grabaciones)("la grabacion %s se traduce sin romper la pantalla", (archivo) => {
    const { eventos, t } = turno(grabacion(archivo));

    expect(eventosRotos(eventos)).toBe("");
    expect(["charla", "fin", "error", "cancelado"]).toContain(eventos.at(-1)?.tipo);
    expect(t.desconocidos).toBe(0);
  });
});
