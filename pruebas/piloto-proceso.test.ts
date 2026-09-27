/**
 * Como lanza el piloto sus programas, que Windows no se suspenda, y la orden
 * de la terminal.
 *
 * La de mas peso es la del plazo: un `claude -p` cortado deja vivos a sus
 * nietos (la bateria que lanzo) si solo se mata al hijo. Con `spawnSync` le
 * paso a la caja [medido, 12-09-2026]; aqui se comprueba que el NIETO muere.
 */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { mantenerDespierto } from "../src/piloto/despierto.js";
import { leerArgumentos } from "../src/piloto/opciones.js";
import { comoAcabo, lanzar } from "../src/piloto/proceso.js";
import { guion } from "./piloto-ayuda.js";

const temporales: string[] = [];
afterEach(() => {
  for (const t of temporales.splice(0)) rmSync(t, { recursive: true, force: true });
});
function temporal(): string {
  const t = mkdtempSync(path.join(tmpdir(), "piloto-proceso-"));
  temporales.push(t);
  return t;
}

function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("lanzar", () => {
  it("da cada linea en cuanto llega, tambien la ultima sin salto, y la entrada llega entera", async () => {
    const carpeta = temporal();
    const eco = guion(carpeta, "eco.mjs", `
      let e = ""; process.stdin.on("data", (t) => (e += t));
      process.stdin.on("end", () => { process.stdout.write("uno\\r\\ndos\\n"); process.stderr.write("aviso\\n"); process.stdout.write("recibi " + e.length); });
    `);
    const lineas: string[] = [];
    const hecho = await lanzar({
      programa: process.execPath, argumentos: [eco], carpeta, entorno: process.env, plazoMs: 30_000,
      entrada: "ñ".repeat(100_000), alLinea: (l, canal) => lineas.push(`${canal}:${l}`),
    });
    expect(hecho.codigo).toBe(0);
    expect(lineas).toEqual(expect.arrayContaining(["stdout:uno", "stdout:dos", "stderr:aviso", "stdout:recibi 100000"]));
    expect(lineas.filter((l) => l.startsWith("stdout:"))).toEqual(["stdout:uno", "stdout:dos", "stdout:recibi 100000"]);
    expect(comoAcabo(hecho)).toBe("codigo 0");
  });

  // [medido, 26-09-2026, rompiendo `matarArbol` por un `kill()`] Con un nieto
  // normal, en Windows esta prueba salia verde igual: Node mete a sus hijos en
  // un «job» que se los lleva cuando el padre muere, y el hijo aqui es Node. Un
  // padre que no lo sea (no se sabe que hace `claude.exe`) no da eso. Por eso el
  // nieto se escapa del job con `detached` —en Windows solo: fuera, `detached`
  // le daria su propio grupo de procesos, y el grupo es justo lo que mata
  // `matarArbol` alli—.
  it("el plazo mata el ARBOL: el nieto tampoco sobrevive, aunque no dependa del padre", async () => {
    const carpeta = temporal();
    const nieto = guion(carpeta, "nieto.mjs", "setInterval(() => {}, 1000);");
    const pidDelNieto = path.join(carpeta, "pid");
    const hijo = guion(carpeta, "hijo.mjs", `
      import { spawn } from "node:child_process"; import { writeFileSync } from "node:fs";
      const n = spawn(process.execPath, [${JSON.stringify(nieto)}], { stdio: "ignore", detached: process.platform === "win32" });
      n.unref();
      writeFileSync(${JSON.stringify(pidDelNieto)}, String(n.pid));
      console.log("listo");
      setInterval(() => {}, 1000);
    `);
    const hecho = await lanzar({ programa: process.execPath, argumentos: [hijo], carpeta, entorno: process.env, plazoMs: 3_000 });
    expect(hecho.cortadoPorPlazo).toBe(true);
    expect(comoAcabo(hecho)).toMatch(/cortado por el plazo/);
    const pid = Number(readFileSync(pidDelNieto, "utf8"));
    // taskkill /T /F puede tardar un momento en llegar al ultimo.
    for (let i = 0; i < 20 && vivo(pid); i++) await new Promise((r) => setTimeout(r, 250));
    const seguia = vivo(pid);
    // Si sobrevivio, no se deja vivo en la maquina: se mata aqui y la prueba falla.
    if (seguia) process.kill(pid);
    expect(seguia).toBe(false);
  }, 30_000);

  it("la senal corta ya, y dice que fue el usuario", async () => {
    const carpeta = temporal();
    const lento = guion(carpeta, "lento.mjs", "setInterval(() => {}, 1000);");
    const corte = new AbortController();
    setTimeout(() => corte.abort(), 500);
    const hecho = await lanzar({ programa: process.execPath, argumentos: [lento], carpeta, entorno: process.env, plazoMs: 60_000, senal: corte.signal });
    expect(hecho.interrumpido).toBe(true);
    expect(hecho.cortadoPorPlazo).toBe(false);
    expect(comoAcabo(hecho)).toBe("cortado por el usuario");
  }, 30_000);

  it("un programa que no existe no lanza: vuelve con el motivo", async () => {
    const hecho = await lanzar({ programa: path.join(temporal(), "no-existe.exe"), argumentos: [], carpeta: temporal(), entorno: process.env, plazoMs: 5_000 });
    expect(hecho.errorAlLanzar).toBeTruthy();
    expect(comoAcabo(hecho)).toMatch(/^no arranco/);
  });
});

describe.skipIf(process.platform !== "win32")("mantenerDespierto, en Windows", () => {
  it("Windows acepta la peticion, y al soltarla PowerShell acaba", async () => {
    const despierto = await mantenerDespierto();
    expect(despierto).toMatchObject({ puesto: true });
    const inicio = Date.now();
    await despierto.soltar();
    // Sin su entrada, acaba solo: no hace falta matarlo (eso tardaria 5 s).
    expect(Date.now() - inicio).toBeLessThan(4_000);
  }, 60_000);
});

describe("los argumentos", () => {
  it("por defecto, lo que decidio el usuario: Opus 5.5 con esfuerzo Extra", () => {
    expect(leerArgumentos(["aviso-modelo"])).toMatchObject({ tarea: "aviso-modelo", modelo: "claude-opus-5-5", esfuerzo: "xhigh", base: "master", ensayo: false });
  });

  it("una opcion que no existe es un error: una errata de --ensayo no puede lanzar la tarea de verdad", () => {
    expect(leerArgumentos(["aviso-modelo", "--ensallo"])).toEqual({ error: "no conozco la opcion --ensallo" });
    expect(leerArgumentos(["aviso-modelo", "--ensayo"])).toMatchObject({ ensayo: true });
  });

  it("valores fuera de rango, un esfuerzo que no existe, dos tareas o ninguna: error", () => {
    expect(leerArgumentos(["x", "--esfuerzo", "extra"])).toEqual({ error: expect.stringContaining("--esfuerzo es uno de") });
    expect(leerArgumentos(["x", "--minutos", "0"])).toEqual({ error: expect.stringContaining("--minutos") });
    expect(leerArgumentos(["x", "--presupuesto"])).toEqual({ error: expect.stringContaining("--presupuesto") });
    expect(leerArgumentos(["x", "y"])).toEqual({ error: expect.stringContaining("una tarea por corrida") });
    expect(leerArgumentos([])).toEqual({ error: expect.stringContaining("falta la tarea") });
    expect(leerArgumentos(["--lista"])).toMatchObject({ lista: true });
    expect(leerArgumentos(["--sonda"])).toMatchObject({ sonda: true });
    expect(leerArgumentos(["x"])).toMatchObject({ topeSemana: 92 });
    expect(leerArgumentos(["x", "--tope-semana", "85"])).toMatchObject({ topeSemana: 85 });
    expect(leerArgumentos(["x", "--tope-semana", "120"])).toEqual({ error: expect.stringContaining("--tope-semana") });
    // La ventana de 5 h, al 80% por defecto (usuario, 27-09-2026).
    expect(leerArgumentos(["x"])).toMatchObject({ topeCincoHoras: 80 });
    expect(leerArgumentos(["x", "--tope-5h", "95"])).toMatchObject({ topeCincoHoras: 95 });
    expect(leerArgumentos(["x", "--tope-5h", "0"])).toEqual({ error: expect.stringContaining("--tope-5h") });
    expect(leerArgumentos(["x", "--sonda"])).toEqual({ error: "la sonda no lleva tarea" });
  });
});
