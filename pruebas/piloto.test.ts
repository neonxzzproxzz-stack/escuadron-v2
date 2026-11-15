/**
 * El piloto entero, de punta a punta, sin gastar una llamada: un repo de usar y
 * tirar con un bug (`suma` que resta), un Claude de mentira que hace lo que le
 * diga `PILOTO_FALSO_MODO`, y una bateria de mentira que corre los
 * `pruebas/*.test.mjs` con node y resume como vitest.
 *
 * Lo que se prueba es el JUEZ: que un trabajo bueno pase, y que cada forma de
 * no serlo (sin commit, pruebas que no prueban nada, tocar lo que no es suyo,
 * colgarse) salga como NO PASA con su motivo, aunque «Claude» diga que termino.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commitDe } from "../src/piloto/git.js";
import { correrPiloto, ErrorDelPiloto, sondear, type OpcionesDelPiloto } from "../src/piloto/piloto.js";
import { guion, repoDePlantilla, type RepoDePrueba } from "./piloto-ayuda.js";

/**
 * [medido, 27-09-2026] Con la bateria entera y ~300 MB libres, las pruebas de
 * git del piloto se caian por tiempo (un `beforeEach` pasaba de 10 s); solas,
 * en verde. Como en `puntos.test.ts`: el plazo nunca fue lo que se prueba, solo
 * se le da a git el tiempo que necesita en este equipo.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const BUENA = "export const suma = (a, b) => a + b;\n";

/** El Claude de mentira. Comprueba su orden como la leeria el de verdad, y hace lo de su modo. */
const CLAUDE_FALSO = `
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
const args = process.argv.slice(2);
const encargo = args.at(-1);
if (args.at(-2) !== "--") { console.error("el encargo no va detras de --"); process.exit(3); }
if (process.env.PILOTO_FALSO_MARCA) writeFileSync(process.env.PILOTO_FALSO_MARCA, encargo);
const git = (...a) => execFileSync("git", ["-c", "commit.gpgsign=false", ...a], { stdio: "ignore" });
const decir = (o) => console.log(JSON.stringify(o));
const modo = process.env.PILOTO_FALSO_MODO;
decir({ type: "system", subtype: "init", session_id: "sesion-falsa", model: "claude-opus-5-5", permissionMode: "acceptEdits" });
const informe = { terminado: modo !== "sonda", resumen: modo === "sonda" ? "sonda" : "Arreglado.", decisiones: [], sin_demostrar: [], pendiente_para_el_usuario: [] };
const final = () => decir({ type: "result", subtype: "success", is_error: false, session_id: "sesion-falsa", total_cost_usd: 0.5, num_turns: 3,
  duration_ms: 1000, permission_denials: [], structured_output: informe });
if (modo === "cuelga") setInterval(() => {}, 1000);
else if (modo === "sonda") final();
else {
  mkdirSync("pruebas", { recursive: true });
  const prueba = modo === "flojo"
    ? "import assert from 'node:assert'; assert.equal(1, 1);\\n"
    : "import assert from 'node:assert'; import { suma } from '../src/suma.mjs'; assert.equal(suma(2, 2), 4);\\n";
  writeFileSync("pruebas/suma.test.mjs", prueba);
  writeFileSync("src/suma.mjs", ${JSON.stringify(BUENA)});
  decir({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", name: "Bash", input: { command: "git commit -m arreglo" } }] } });
  if (modo !== "sucio") { git("add", "-A"); git("commit", "-qm", "suma: suma, y su prueba"); }
  if (modo === "stash") { writeFileSync("README.md", "tocado\\n"); git("stash", "push", "-q"); }
  // Con la forma de verdad [medido, 27-09-2026, sonda].
  const uso = (semana, cinco = 0.26) => decir({ type: "rate_limit_event", rate_limit_info: { status: "allowed_warning", rateLimitType: "seven_day",
    utilization: semana, unifiedWindows: { five_hour: { utilization: cinco, resetsAt: 1790500200 }, seven_day: { utilization: semana, resetsAt: 1790758800 } } } });
  uso(0.83);
  if (modo === "gasta") { uso(0.95); setInterval(() => {}, 1000); }
  else if (modo === "gasta5h") { uso(0.83, 0.85); setInterval(() => {}, 1000); }
  else {
    decir({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", name: "StructuredOutput", input: informe }] } });
    final();
  }
}
`;

/** La bateria de mentira: cada `pruebas/*.test.mjs` (o los que le pasen) con node, resumido como vitest. */
const BATERIA_FALSA = `
import { spawnSync } from "node:child_process";
import { readdirSync, existsSync } from "node:fs";
if (process.env.PILOTO_FALSO_BATERIA === "rojo") {
  console.log(" FAIL  pruebas/entorno.test.mjs > la maquina\\n\\n Test Files  1 failed (1)\\n      Tests  1 failed (1)");
  process.exit(1);
}
const pedidos = process.argv.slice(2);
const archivos = pedidos.length ? pedidos : (existsSync("pruebas") ? readdirSync("pruebas").filter((n) => n.endsWith(".test.mjs")).map((n) => "pruebas/" + n) : []);
let fallan = 0;
for (const a of archivos) {
  const r = spawnSync(process.execPath, [a], { stdio: "ignore" });
  if (r.status !== 0) { fallan++; console.log(" FAIL  " + a + " > la prueba"); }
}
const pasan = archivos.length - fallan;
const cuenta = (fallan ? fallan + " failed | " : "") + pasan + " passed (" + archivos.length + ")";
console.log(" Test Files  " + cuenta + "\\n      Tests  " + cuenta);
process.exitCode = fallan ? 1 : 0;
`;

let repo: RepoDePrueba;
let datos: string;
let marca: string;
let falsos: string;

// El repo con el bug y la tarea se hace una vez y cada prueba copia el suyo: lo
// que se prueba es el piloto, y sus ordenes de git siguen todas (ver `repoDePlantilla`).
const conElBug = repoDePlantilla((r) => {
  mkdirSync(path.join(r.raiz, "node_modules", "paquete"), { recursive: true });
  writeFileSync(path.join(r.raiz, "node_modules", "paquete", "index.js"), "module.exports = 1;\n");
  r.escribir("src/suma.mjs", "export const suma = (a, b) => a - b;\n");
  r.escribir("piloto/encargo.md", "Rama {{rama}} desde {{base}}.\n\n{{tarea}}\n");
  r.escribir("piloto/tareas/suma.md", "# suma resta\n\nArregla `suma`.\n");
  r.commit("el bug y la tarea");
});

beforeEach(() => {
  repo = conElBug();
  datos = mkdtempSync(path.join(tmpdir(), "piloto-datos-"));
  falsos = mkdtempSync(path.join(tmpdir(), "piloto-falsos-"));
  marca = path.join(falsos, "claude-lanzado.txt");
});
afterEach(() => {
  repo.borrar();
  rmSync(datos, { recursive: true, force: true });
  rmSync(falsos, { recursive: true, force: true });
});

function opciones(modo: string, extra: Partial<OpcionesDelPiloto> = {}, entornoExtra: Record<string, string> = {}): OpcionesDelPiloto {
  const claude = guion(falsos, "claude.mjs", CLAUDE_FALSO);
  const bateria = guion(falsos, "bateria.mjs", BATERIA_FALSA);
  return {
    repo: repo.raiz, base: "master", tarea: "suma", carpetaDatos: datos,
    modelo: "claude-opus-5-5", esfuerzo: "xhigh", presupuestoUsd: 1, plazoMin: 1,
    entorno: { ...process.env, PILOTO_FALSO_MODO: modo, PILOTO_FALSO_MARCA: marca, ...entornoExtra },
    claude: { programa: process.execPath, previos: [claude] },
    bateria: () => ({ programa: process.execPath, argumentos: [bateria] }),
    pruebasSueltas: (_copia, archivos) => ({ programa: process.execPath, argumentos: [bateria, ...archivos] }),
    despierto: async () => ({ puesto: true, soltar: async () => {} }),
    plazoBateriaMs: 60_000,
    ...extra,
  };
}

describe("correrPiloto", () => {
  it("un arreglo bueno con su prueba: PASA, la rama queda, y nada mas se mueve", async () => {
    const baseAntes = await commitDe(repo.raiz, "master");
    const salida = await correrPiloto(opciones("bien"));

    expect(salida.juicio).toEqual({ veredicto: "PASA", motivos: [], revisar: [] });
    const c = salida.corrida;
    expect(c.rojo).toMatchObject({ estado: "rojo" });
    expect(c.commits).toEqual([expect.stringContaining("suma: suma, y su prueba")]);
    // El encargo llego entero, con la tarea y su rama.
    const encargo = readFileSync(marca, "utf8");
    expect(encargo).toContain("Arregla `suma`.");
    expect(encargo).toContain(`Rama ${c.rama} desde master.`);
    // Lo de fuera de la rama, igual; la copia, quitada; node_modules, entero.
    expect(await commitDe(repo.raiz, "master")).toBe(baseAntes);
    expect(readFileSync(path.join(repo.raiz, "src", "suma.mjs"), "utf8")).toContain("a - b");
    expect(existsSync(path.join(c.carpeta, "copia"))).toBe(false);
    expect(existsSync(path.join(repo.raiz, "node_modules", "paquete", "index.js"))).toBe(true);
    expect(repo.git("show", `${c.rama}:src/suma.mjs`)).toBe(BUENA);
    // El informe empieza por el veredicto, y el flujo quedo guardado.
    expect(readFileSync(salida.informe!, "utf8").startsWith("# PASA · suma resta")).toBe(true);
    expect(readFileSync(path.join(c.carpeta, "claude.jsonl"), "utf8")).toContain('"subtype":"init"');
    expect(c.dicho?.modelo).toBe("claude-opus-5-5");
    // El informe no es algo que hiciera; y el uso del plan queda dicho.
    expect(c.dicho?.herramientas).toEqual(["Bash: git commit -m arreglo"]);
    expect(readFileSync(salida.informe!, "utf8")).toContain("| Uso del plan | semana 83% → 83%");
    // El candado se solto.
    expect(existsSync(path.join(datos, "piloto.lock"))).toBe(false);
  }, 120_000);

  it("si la bateria ya falla ANTES, no lanza a Claude y borra la rama vacia: NO CORRIO", async () => {
    const salida = await correrPiloto(opciones("bien", {}, { PILOTO_FALSO_BATERIA: "rojo" }));
    expect(salida.juicio?.veredicto).toBe("NO CORRIO");
    expect(salida.juicio?.motivos[0]).toMatch(/ya falla ANTES/);
    expect(existsSync(marca)).toBe(false);
    await expect(commitDe(repo.raiz, salida.corrida.rama)).rejects.toThrow();
  }, 120_000);

  it("con cambios sin commit: NO PASA y la copia se queda para mirarla", async () => {
    const salida = await correrPiloto(opciones("sucio"));
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    expect(salida.juicio?.motivos.join("\n")).toMatch(/sin commit/);
    expect(existsSync(path.join(salida.corrida.carpeta, "copia", "pruebas", "suma.test.mjs"))).toBe(true);
  }, 120_000);

  it("una prueba que tambien pasa con el codigo viejo no prueba nada: NO PASA, aunque todo este verde", async () => {
    const salida = await correrPiloto(opciones("flojo"));
    expect(salida.corrida.bateriaDespues.at(-1)?.veredicto).toBe("verde");
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    expect(salida.juicio?.motivos.join("\n")).toMatch(/no prueban el arreglo/);
  }, 120_000);

  it("tocar el stash (comun a todo el repo) es salirse de su rama: NO PASA", async () => {
    const salida = await correrPiloto(opciones("stash"));
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    expect(salida.juicio?.motivos.join("\n")).toMatch(/fuera de su rama: la lista de stash cambio/);
    repo.git("stash", "drop", "-q");
  }, 120_000);

  it("colgado: el plazo lo corta, no corre la bateria sobre nada, y lo dice", async () => {
    const salida = await correrPiloto(opciones("cuelga", { plazoMin: 0.05 }));
    expect(salida.corrida.claudeAcabo?.como).toMatch(/cortado por el plazo/);
    expect(salida.corrida.bateriaDespues).toEqual([]);
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    expect(salida.juicio?.motivos.join("\n")).toMatch(/no llego a dar su resultado \(cortado por el plazo/);
  }, 120_000);

  it("el freno de uso corta a Claude en cuanto la semana pasa del tope, y lo commiteado se juzga igual", async () => {
    const salida = await correrPiloto(opciones("gasta", { topeSemana: 0.92 }));
    const c = salida.corrida;
    expect(c.parada).toEqual({ fase: "freno", motivo: "la semana del plan llego al 95% (el freno esta en el 92%)" });
    expect(c.claudeAcabo?.como).toBe("cortado por el freno de uso");
    // No espero al plazo (1 min): corto en cuanto lo vio.
    expect(c.claudeAcabo?.ms).toBeLessThan(30_000);
    expect(c.bateriaDespues.at(-1)?.veredicto).toBe("verde");
    expect(c.rojo?.estado).toBe("rojo");
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    expect(salida.juicio?.motivos.join("\n")).toMatch(/fase «freno»: la semana del plan llego al 95%/);
    expect(readFileSync(salida.informe!, "utf8")).toContain("semana 83% → 95%");
  }, 120_000);

  it("y tambien en cuanto la ventana de 5 h pasa de su tope, aunque la semana vaya bien", async () => {
    // [medido, 27-09-2026, dos tareas] Una tarea gasta ~1 punto de la semana y
    // ~18 de la ventana de 5 h: la que aprieta es la de 5 h, y sin esto el
    // piloto podia dejar a la persona sin Claude hasta que se reiniciara.
    const salida = await correrPiloto(opciones("gasta5h", { topeSemana: 0.92, topeCincoHoras: 0.8 }));
    const c = salida.corrida;
    expect(c.parada).toEqual({ fase: "freno", motivo: "la ventana de 5 h del plan llego al 85% (el freno esta en el 80%)" });
    expect(c.claudeAcabo?.como).toBe("cortado por el freno de uso");
    expect(c.claudeAcabo?.ms).toBeLessThan(30_000);
    expect(c.bateriaDespues.at(-1)?.veredicto).toBe("verde");
    expect(salida.juicio?.veredicto).toBe("NO PASA");
    const informe = readFileSync(salida.informe!, "utf8");
    expect(informe).toContain("5 h 26% → 85%");
    expect(informe).toContain("freno de uso: al 92% de la semana y al 80% de la ventana de 5 h del plan");
  }, 120_000);

  it("el ensayo deja el encargo y la orden, y no crea copia ni lanza nada", async () => {
    const salida = await correrPiloto(opciones("bien", { ensayo: true }));
    expect(salida.juicio).toBeNull();
    const orden = JSON.parse(readFileSync(path.join(salida.corrida.carpeta, "orden.json"), "utf8")) as { argumentos: string[] };
    expect(orden.argumentos.at(-2)).toBe("--");
    expect(orden.argumentos.at(-1)).toContain("Arregla `suma`.");
    expect(existsSync(marca)).toBe(false);
    expect(existsSync(path.join(salida.corrida.carpeta, "copia"))).toBe(false);
  }, 60_000);

  it("solo corre tareas commiteadas en la base", async () => {
    repo.escribir("piloto/tareas/sin-aprobar.md", "# nadie la vio\n");
    await expect(correrPiloto(opciones("bien", { tarea: "sin-aprobar" }))).rejects.toThrow(ErrorDelPiloto);
    expect(existsSync(marca)).toBe(false);
  }, 60_000);

  it("un solo piloto a la vez: con el candado de un proceso vivo, no empieza", async () => {
    writeFileSync(path.join(datos, "piloto.lock"), String(process.pid));
    await expect(correrPiloto(opciones("bien"))).rejects.toThrow(/Ya hay un piloto corriendo/);
    expect(existsSync(marca)).toBe(false);
  }, 60_000);

  it("el candado de un proceso que ya murio no cuenta", async () => {
    writeFileSync(path.join(datos, "piloto.lock"), "999999");
    const salida = await correrPiloto(opciones("bien"));
    expect(salida.juicio?.veredicto).toBe("PASA");
  }, 120_000);
});

describe("sondear", () => {
  it("una peticion con la misma orden, en una carpeta vacia; guarda el flujo tal cual", async () => {
    const claude = guion(falsos, "claude.mjs", CLAUDE_FALSO);
    const s = await sondear({
      carpetaDatos: datos, modelo: "claude-opus-5-5", esfuerzo: "xhigh",
      entorno: { ...process.env, PILOTO_FALSO_MODO: "sonda", PILOTO_FALSO_MARCA: marca },
      claude: { programa: process.execPath, previos: [claude] },
    });
    expect(s.como).toBe("codigo 0");
    expect(s.dicho).toMatchObject({ sesion: "sesion-falsa", modelo: "claude-opus-5-5", resultado: { subtipo: "success", esError: false } });
    expect(readFileSync(marca, "utf8")).toMatch(/^Esto es una sonda/);
    expect(readFileSync(path.join(s.carpeta, "claude.jsonl"), "utf8").split("\n").filter(Boolean).length).toBe(2);
  }, 60_000);
});
