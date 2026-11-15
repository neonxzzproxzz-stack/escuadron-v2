/**
 * Lo que el piloto sabe de `claude -p`: donde esta, con que entorno y con que
 * orden se lanza, y como se lee su flujo.
 *
 * El flujo de las pruebas tiene la forma de la documentacion de Claude Code
 * [SUPUESTO hasta la primera corrida de verdad: entonces se cambian estas
 * lineas por las que salgan].
 */

import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { entornoSinClaves } from "../src/caja.js";
import {
  argumentosDeClaude, buscarClaude, compararVersiones, configSinPush, entornoParaClaude, LectorDeFlujo, PERMITIDAS,
  PROHIBIDAS, versionMasAlta,
} from "../src/piloto/claude.js";
import { repoDePlantilla, type RepoDePrueba } from "./piloto-ayuda.js";

/**
 * [medido, 27-09-2026] Con la bateria entera y ~300 MB libres, las de git de
 * aqui se caian por tiempo (el `beforeEach` pasaba de 10 s, y alguna prueba
 * de 5 s); solas, en verde. Como en `puntos.test.ts`: el plazo nunca fue lo
 * que se prueba, solo se le da a git el tiempo que necesita en este equipo.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const temporales: string[] = [];
afterEach(() => {
  for (const t of temporales.splice(0)) rmSync(t, { recursive: true, force: true });
});
function temporal(): string {
  const t = mkdtempSync(path.join(tmpdir(), "piloto-claude-"));
  temporales.push(t);
  return t;
}
/** Como `temporal`, pero vive hasta que acaba el archivo: lo que se hace una vez y se copia. */
const delArchivo: string[] = [];
afterAll(() => {
  for (const t of delArchivo.splice(0)) rmSync(t, { recursive: true, force: true });
});
function temporalDelArchivo(): string {
  const t = mkdtempSync(path.join(tmpdir(), "piloto-claude-"));
  delArchivo.push(t);
  return t;
}

describe("donde esta claude", () => {
  it("las versiones se comparan por numeros, no como texto", () => {
    expect(compararVersiones("2.1.99", "2.1.281")).toBeLessThan(0);
    expect(compararVersiones("2.1.281", "2.1.280")).toBeGreaterThan(0);
    expect(compararVersiones("2.1", "2.1.0")).toBe(0);
  });

  it("en la carpeta de la app elige la version mas alta que TENGA claude.exe", () => {
    const carpeta = temporal();
    for (const v of ["2.1.99", "2.1.280", "2.1.281", "2.2.0"]) mkdirSync(path.join(carpeta, v));
    for (const v of ["2.1.99", "2.1.280", "2.1.281"]) writeFileSync(path.join(carpeta, v, "claude.exe"), "");
    mkdirSync(path.join(carpeta, "no-es-version"));
    expect(versionMasAlta(carpeta)).toBe("2.1.281");
    expect(versionMasAlta(path.join(carpeta, "no-existe"))).toBeNull();
  });

  it("ESCUADRON_CLAUDE manda, y si no existe se dice en vez de buscar otro", () => {
    const carpeta = temporal();
    const exe = path.join(carpeta, "claude.exe");
    writeFileSync(exe, "");
    expect(buscarClaude({ ESCUADRON_CLAUDE: exe })).toEqual({ ruta: exe, origen: "ESCUADRON_CLAUDE" });
    const falta = buscarClaude({ ESCUADRON_CLAUDE: path.join(carpeta, "otro.exe") });
    expect(falta).toEqual({ error: expect.stringContaining("no existe") });
  });

  it("sin PATH que lo tenga, lo busca en la carpeta de la app de escritorio", () => {
    const appData = temporal();
    const carpeta = path.join(appData, "Claude", "claude-code", "2.1.281");
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(path.join(carpeta, "claude.exe"), "");
    const vacio = temporal();
    const antes = process.env["PATH"];
    process.env["PATH"] = vacio;
    try {
      expect(buscarClaude({ APPDATA: appData })).toEqual({ ruta: path.join(carpeta, "claude.exe"), origen: "app de escritorio" });
      expect(buscarClaude({})).toEqual({ error: expect.stringContaining("No encuentro claude") });
    } finally {
      process.env["PATH"] = antes;
    }
  });

  it("desde una terminal normal, lo encuentra en la carpeta de verdad del paquete de la app", () => {
    // [medido, 27-09-2026] Fuera de la app, %APPDATA%\Claude no existe: el paquete lo virtualiza.
    const local = temporal();
    const carpeta = path.join(local, "Packages", "Claude_pzs8sxrjxfjjc", "LocalCache", "Roaming", "Claude", "claude-code", "2.1.281");
    mkdirSync(carpeta, { recursive: true });
    writeFileSync(path.join(carpeta, "claude.exe"), "");
    mkdirSync(path.join(local, "Packages", "OtraApp_abc"), { recursive: true });
    const antes = process.env["PATH"];
    process.env["PATH"] = temporal();
    try {
      expect(buscarClaude({ APPDATA: temporal(), LOCALAPPDATA: local })).toEqual({ ruta: path.join(carpeta, "claude.exe"), origen: "app de escritorio" });
    } finally {
      process.env["PATH"] = antes;
    }
  });
});

describe("el entorno de claude", () => {
  it("quita las claves y TODO lo de la sesion de la app, y deja lo demas", () => {
    const e = entornoParaClaude({
      PATH: "/bin", APPDATA: "C:/x", OPENAI_API_KEY: "sk-no", NVIDIA_API_KEY_MUSE: "nv-no",
      ANTHROPIC_API_KEY: "sk-ant-no", ANTHROPIC_BASE_URL: "http://127.0.0.1:1/proxy",
      CLAUDE_CODE_SESSION_ID: "abc", CLAUDE_CODE_CHILD_SESSION: "1", CLAUDECODE: "1",
    });
    expect(e["PATH"]).toBe("/bin");
    expect(e["APPDATA"]).toBe("C:/x");
    for (const quitada of ["OPENAI_API_KEY", "NVIDIA_API_KEY_MUSE", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_CHILD_SESSION", "CLAUDECODE"]) {
      expect(e[quitada], quitada).toBeUndefined();
    }
    expect(e["GIT_TERMINAL_PROMPT"]).toBe("0");
  });

  it("deja pasar lo que es de la persona: el token de `claude setup-token`, Git Bash y la configuracion", () => {
    const e = entornoParaClaude({ CLAUDE_CODE_OAUTH_TOKEN: "t", CLAUDE_CODE_GIT_BASH_PATH: "C:/bash.exe", CLAUDE_CONFIG_DIR: "C:/cfg" });
    expect(e).toMatchObject({ CLAUDE_CODE_OAUTH_TOKEN: "t", CLAUDE_CODE_GIT_BASH_PATH: "C:/bash.exe", CLAUDE_CONFIG_DIR: "C:/cfg" });
  });

  it("ninguna GIT_CONFIG_COUNT/KEY/VALUE ni PARAMETERS pasa: a medias rompe git, y el valor puede ser un token", () => {
    const e = entornoParaClaude({
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.extraHeader", GIT_CONFIG_VALUE_0: "Authorization: x",
      GIT_CONFIG_PARAMETERS: "'http.extraHeader'='Authorization: x'", PATH: "/bin",
    });
    expect(Object.keys(e).filter((k) => k.startsWith("GIT_CONFIG_"))).toEqual([]);
  });

  it("la configuracion sin push incluye la de la persona, o la de un piloto de fuera si la hay", () => {
    const casa = temporal();
    writeFileSync(path.join(casa, ".gitconfig"), "[user]\n\tname = x\n");
    const propia = configSinPush({ HOME: casa });
    expect(propia).toContain(`path = "${path.join(casa, ".gitconfig").replace(/\\/g, "/")}"`);
    expect(propia).toContain('pushInsteadOf = ""');
    const anidada = configSinPush({ HOME: casa, GIT_CONFIG_GLOBAL: "C:\\fuera\\gitconfig-sin-push" });
    expect(anidada).toContain('path = "C:/fuera/gitconfig-sin-push"');
    expect(anidada).not.toContain(".gitconfig\"");
  });

  describe("con un remoto de verdad", () => {
    /*
     * Lo que se prueba es lo que git hace con cada entorno (`add`, `commit` y
     * `push`): el repo y su remoto vacio son preparacion, y se hacen una vez.
     * Cada prueba copia el repo (`repoDePlantilla`) y el `.git` de un `git init
     * --bare`, y el remoto se apunta en `.git/config`, que es lo que escribe
     * `git remote add`. Cada orden de git es un proceso: esas 8 eran 5,6 s de cada
     * prueba [medido, 15-11, Linux con un `git` que espera 0,7 s antes de cada
     * orden], antes de la primera que se prueba.
     */
    const nuevoRepo = repoDePlantilla();
    let remotoVacio: string;
    beforeAll(() => {
      remotoVacio = path.join(temporalDelArchivo(), "vacio.git");
      execFileSync("git", ["init", "-q", "--bare", remotoVacio]);
    });
    let repo: RepoDePrueba;
    afterEach(() => repo.borrar());
    /** El repo de partida con `origin` en un remoto vacio, al lado. */
    function conRemoto(): RepoDePrueba {
      const conEl = nuevoRepo();
      const remoto = path.join(path.dirname(conEl.raiz), "remoto.git");
      cpSync(remotoVacio, remoto, { recursive: true });
      appendFileSync(
        path.join(conEl.raiz, ".git", "config"),
        `[remote "origin"]\n\turl = ${remoto.replace(/\\/g, "/")}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
      );
      return conEl;
    }

    /**
     * El entorno de partida, sin la configuracion global de nadie: si esta
     * prueba corre dentro de un piloto (la bateria de su copia), el
     * `process.env` ya trae SU bloqueo, y el control saldria bloqueado tambien.
     */
    function deBase(): NodeJS.ProcessEnv {
      const vacia = path.join(temporal(), "gitconfig-vacia");
      writeFileSync(vacia, "");
      return { ...process.env, GIT_CONFIG_GLOBAL: vacia };
    }
    function conBloqueo(entorno: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
      const archivo = path.join(temporal(), "gitconfig-sin-push");
      writeFileSync(archivo, configSinPush(entorno));
      return entornoParaClaude(entorno, archivo);
    }
    const git = (entorno: NodeJS.ProcessEnv, ...args: string[]): boolean => {
      try {
        execFileSync("git", ["-c", "commit.gpgsign=false", ...args], { cwd: repo.raiz, env: entorno, stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    };

    it("con la configuracion del piloto, `git push` falla; sin ella, el mismo push funciona", () => {
      repo = conRemoto();
      const base = deBase();
      expect(git(conBloqueo(base), "push", "-q", "origin", "master")).toBe(false);
      // El control: el remoto funciona, lo que lo para es la configuracion.
      expect(git(base, "push", "-q", "origin", "master")).toBe(true);
    });

    it("y lo demas de git sigue funcionando: con el filtro de claves encima y con un piloto dentro de otro", () => {
      // [medido, 27-09-2026] Con el bloqueo en GIT_CONFIG_*, esto fallaba:
      // «missing config key GIT_CONFIG_KEY_0», y la bateria de la copia salio roja.
      repo = conRemoto();
      const fuera = conBloqueo(deBase());
      const dentro = conBloqueo(fuera);
      for (const entorno of [fuera, entornoSinClaves(fuera), dentro, entornoSinClaves(dentro)]) {
        repo.escribir(`x-${Math.random()}.txt`, "x\n");
        expect(git(entorno, "add", "-A")).toBe(true);
        expect(git(entorno, "commit", "-qm", "x")).toBe(true);
        expect(git(entorno, "push", "-q", "origin", "master")).toBe(false);
      }
    });
  });
});

describe("la orden", () => {
  const configuracion = {
    modelo: "claude-opus-5-5", esfuerzo: "xhigh" as const, presupuestoUsd: 20,
    permitidas: PERMITIDAS, prohibidas: PROHIBIDAS, esquema: { type: "object" },
  };

  it("el encargo va el ULTIMO y detras de `--`: si no, las listas de herramientas se lo comen", () => {
    const encargo = "--no-soy-una-opcion\nsegunda linea";
    const args = argumentosDeClaude(configuracion, encargo);
    expect(args.at(-1)).toBe(encargo);
    expect(args.at(-2)).toBe("--");
    expect(args.indexOf("--")).toBe(args.length - 2);
  });

  it("modelo y esfuerzo van siempre: el settings.json del usuario dice sonnet y low", () => {
    const args = argumentosDeClaude(configuracion, "x");
    expect(args.slice(args.indexOf("--model"), args.indexOf("--model") + 2)).toEqual(["--model", "claude-opus-5-5"]);
    expect(args.slice(args.indexOf("--effort"), args.indexOf("--effort") + 2)).toEqual(["--effort", "xhigh"]);
  });

  it("nadie contesta: los permisos que pedirian persona se niegan, y va sin MCP", () => {
    const args = argumentosDeClaude(configuracion, "x");
    expect(args.slice(args.indexOf("--permission-prompts"), args.indexOf("--permission-prompts") + 2)).toEqual(["--permission-prompts", "none"]);
    expect(args).toContain("--strict-mcp-config");
    expect(args[args.indexOf("--output-format") + 1]).toBe("stream-json");
  });

  it("lo que gasta API o sale de su rama esta prohibido, y nada prohibido esta tambien permitido", () => {
    for (const p of ["Bash(git push*)", "Bash(node medir.js*)", "Bash(git checkout *)", "WebFetch"]) expect(PROHIBIDAS).toContain(p);
    expect(PERMITIDAS.filter((p) => PROHIBIDAS.includes(p))).toEqual([]);
  });
});

describe("el flujo", () => {
  const lineas = [
    JSON.stringify({ type: "system", subtype: "init", session_id: "s-1", model: "claude-opus-5-5", permissionMode: "acceptEdits" }),
    JSON.stringify({ type: "assistant", parent_tool_use_id: null, message: { content: [
      { type: "text", text: "Leo CLAUDE.md" },
      { type: "tool_use", name: "Bash", input: { command: "npm run todo" } },
    ] } }),
    JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", content: "ok" }] } }),
    JSON.stringify({ type: "system", subtype: "api_retry", attempt: 1, error: "overloaded", error_status: 529 }),
    JSON.stringify({ type: "assistant", parent_tool_use_id: "t-9", message: { content: [
      { type: "tool_use", name: "Edit", input: { file_path: "src/bucle.ts" } },
    ] } }),
    "esto no es json",
    JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "hecho", session_id: "s-1",
      total_cost_usd: 1.25, num_turns: 12, duration_ms: 60_000,
      usage: { input_tokens: 10, output_tokens: 20 },
      permission_denials: [{ tool_name: "Bash", tool_use_id: "u", tool_input: { command: "git push" } }],
      structured_output: { terminado: true } }),
  ];

  it("saca la sesion, el modelo, cada herramienta (tambien las de un subagente) y el resultado", () => {
    const lector = new LectorDeFlujo();
    const vistas = lineas.map((l) => lector.leer(l));
    const d = lector.dicho;
    expect(d).toMatchObject({ sesion: "s-1", modelo: "claude-opus-5-5", modoDePermisos: "acceptEdits", ultimoTexto: "Leo CLAUDE.md" });
    expect(d.herramientas).toEqual(["Bash: npm run todo", "(subagente) Edit: src/bucle.ts"]);
    expect(d.reintentos).toEqual(["overloaded (529)"]);
    expect(d.lineasRaras).toBe(1);
    expect(d.resultado).toEqual({
      subtipo: "success", esError: false, texto: "hecho", costeUsd: 1.25, turnos: 12, ms: 60_000,
      tokens: { entrada: 10, salida: 20 }, negados: ["Bash: git push"], estructurado: { terminado: true },
    });
    expect(vistas[1]).toBe("Bash: npm run todo");
  });

  it("el uso del plan, con la forma de verdad: guarda el primero y el ultimo, y solo avisa si cambia", () => {
    // [medido, 27-09-2026, la sonda] Tal cual llego, menos uuid y session_id.
    const evento = (semana: number): string => JSON.stringify({ type: "rate_limit_event", rate_limit_info: {
      status: "allowed_warning", resetsAt: 1790758800, rateLimitType: "seven_day", utilization: semana, isUsingOverage: false,
      surpassedThreshold: 0.75, unifiedWindows: { five_hour: { utilization: 0.26, resetsAt: 1790500200 }, seven_day: { utilization: semana, resetsAt: 1790758800 } },
    } });
    const lector = new LectorDeFlujo();
    expect(lector.leer(evento(0.83))).toBe("uso del plan: semana 83%, 5 h 26%");
    expect(lector.leer(evento(0.831))).toBeNull();
    expect(lector.leer(evento(0.9))).toBe("uso del plan: semana 90%, 5 h 26%");
    expect(lector.dicho.uso).toEqual({
      primero: { semana: { uso: 0.83, reinicio: 1790758800 }, cincoHoras: { uso: 0.26, reinicio: 1790500200 }, estado: "allowed_warning" },
      ultimo: { semana: { uso: 0.9, reinicio: 1790758800 }, cincoHoras: { uso: 0.26, reinicio: 1790500200 }, estado: "allowed_warning" },
    });
    expect(lector.dicho.lineasRaras).toBe(0);
  });

  it("el informe llega como la herramienta StructuredOutput: no cuenta como algo que hizo", () => {
    const lector = new LectorDeFlujo();
    lector.leer(JSON.stringify({ type: "assistant", parent_tool_use_id: null, message: { content: [{ type: "tool_use", name: "StructuredOutput", input: { terminado: true } }] } }));
    expect(lector.dicho.herramientas).toEqual([]);
  });

  it("lo que no dijo no aparece como cero", () => {
    const lector = new LectorDeFlujo();
    lector.leer(JSON.stringify({ type: "result", subtype: "error_during_execution" }));
    expect(lector.dicho.resultado).toEqual({ subtipo: "error_during_execution", esError: true, negados: [] });
  });
});
