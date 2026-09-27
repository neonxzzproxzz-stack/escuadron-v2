/**
 * Todo lo que el piloto sabe de `claude -p`: donde esta, con que se lanza, que
 * entorno recibe y como se lee lo que va diciendo.
 *
 * [medido, 26-09-2026, `claude.exe --help` de la 2.1.281] Las opciones que se
 * usan aqui existen: `--output-format stream-json`, `--model`, `--effort`
 * (low|medium|high|xhigh|max), `--permission-mode`, `--permission-prompts none`,
 * `--allowedTools`, `--disallowedTools`, `--max-budget-usd`, `--json-schema`,
 * `--strict-mcp-config`, `--no-chrome` y `--resume`. La FORMA del flujo
 * (`system/init`, `assistant`, `result`...) sale de la documentacion de Claude
 * Code, no de una corrida: [SUPUESTO hasta la primera corrida de verdad] por eso
 * se lee con manga ancha (lo que no se reconoce se cuenta, no rompe) y lo que
 * falta se dice, no se pone a cero.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import { entornoSinClaves } from "../caja.js";
import { resolverEjecutable } from "../comando.js";

// ── donde esta ──────────────────────────────────────────────────────────────

export interface ClaudeEncontrado {
  ruta: string;
  /** De donde salio, para el informe: una actualizacion de la app cambia la carpeta. */
  origen: "ESCUADRON_CLAUDE" | "PATH" | "app de escritorio";
}

/**
 * [medido, 26-09-2026] En este equipo `claude` NO esta en el PATH: solo existe
 * el que trae la app de escritorio, en `%APPDATA%\Claude\claude-code\<version>\
 * claude.exe`, y habia dos versiones (2.1.280 y 2.1.281). La carpeta cambia con
 * cada actualizacion, asi que no se escribe fija: se elige la version MAS ALTA,
 * comparando por numeros (2.1.99 < 2.1.281, que como texto saldria al reves).
 * Orden: lo que el usuario ponga en `ESCUADRON_CLAUDE` (tiene que existir: si
 * no, se dice, no se busca otro), el PATH, y la app.
 */
export function buscarClaude(entorno: NodeJS.ProcessEnv = process.env): ClaudeEncontrado | { error: string } {
  const puesto = entorno["ESCUADRON_CLAUDE"];
  if (puesto) {
    return esArchivo(puesto)
      ? { ruta: path.resolve(puesto), origen: "ESCUADRON_CLAUDE" }
      : { error: `ESCUADRON_CLAUDE apunta a ${puesto}, que no existe. Quitala o corrige la ruta.` };
  }
  const enPath = resolverEjecutable("claude");
  if (enPath && !/\.(cmd|bat)$/i.test(enPath)) return { ruta: enPath, origen: "PATH" };

  const appData = entorno["APPDATA"];
  const probados = [enPath ? `${enPath} (es un .cmd: no se lanza sin shell)` : "el PATH"];
  if (appData) {
    const carpeta = path.join(appData, "Claude", "claude-code");
    probados.push(carpeta);
    const version = versionMasAlta(carpeta);
    if (version) return { ruta: path.join(carpeta, version, "claude.exe"), origen: "app de escritorio" };
  }
  return {
    error: `No encuentro claude. Mire en: ${probados.join("; ")}. Instalalo con \`claude install\` desde ` +
      "la app, o pon su ruta en ESCUADRON_CLAUDE.",
  };
}

function esArchivo(ruta: string): boolean {
  try {
    return statSync(ruta).isFile();
  } catch {
    return false;
  }
}

/** La carpeta `x.y.z` mas alta que tenga dentro un `claude.exe`, o null. */
export function versionMasAlta(carpeta: string): string | null {
  if (!existsSync(carpeta)) return null;
  const versiones = readdirSync(carpeta)
    .filter((n) => /^\d+(\.\d+)*$/.test(n) && esArchivo(path.join(carpeta, n, "claude.exe")))
    .sort(compararVersiones);
  return versiones.at(-1) ?? null;
}

export function compararVersiones(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

// ── con que entorno ─────────────────────────────────────────────────────────

/**
 * El entorno de `claude -p`: el de la persona, menos lo que no debe heredar.
 *
 * - **Las claves** (`entornoSinClaves`): la bateria y los guiones que corra no
 *   tienen por que ver la de NVIDIA ni la de OpenAI.
 * - **Todo `CLAUDE*` y `ANTHROPIC*`.** [medido, 26-09-2026] Lanzado desde una
 *   sesion de la app de escritorio, el entorno trae unas 25 variables de ESA
 *   sesion (`CLAUDE_CODE_SESSION_ID`, `CLAUDE_CODE_CHILD_SESSION`,
 *   `ANTHROPIC_BASE_URL` al proxy de la app...): heredadas, el hijo se cree
 *   parte de una sesion que no es la suya. Y con un `ANTHROPIC_API_KEY` puesto
 *   cobraria por API en vez de usar la suscripcion. Sin ellas usa su propio
 *   inicio de sesion (`claude auth login`). Las excepciones son de la persona,
 *   no de una sesion (`DE_LA_PERSONA`): `CLAUDE_CODE_OAUTH_TOKEN`, la credencial
 *   de `claude setup-token`, que se pone justo para esto; y donde esta Git Bash
 *   y la carpeta de configuracion, que sin ellas en Windows podria no arrancar
 *   o leer otra.
 * - **Sin push, en git**: `pushInsteadOf` con prefijo vacio casa con TODA url, y
 *   la reescribe a una que no existe. Va por `GIT_CONFIG_*`, que heredan todos
 *   los `git` que lance, sin tocar la configuracion del repo. Protege de un
 *   descuido, no de un agente que quiera saltarselo (puede borrar la variable),
 *   igual que la caja: el que decide la fusion es la persona.
 * - `GIT_TERMINAL_PROMPT=0`: un git que pida usuario no se queda esperando a un
 *   teclado que no hay.
 */
export function entornoParaClaude(entorno: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const limpio = Object.fromEntries(
    Object.entries(entornoSinClaves(entorno)).filter(([nombre]) => !/^(CLAUDE|ANTHROPIC)/i.test(nombre)),
  );
  // Despues del filtro de claves: el token lleva TOKEN en el nombre y se habria ido.
  for (const nombre of DE_LA_PERSONA) {
    const valor = entorno[nombre];
    if (valor) limpio[nombre] = valor;
  }
  return { ...limpio, ...sinPush(limpio), GIT_TERMINAL_PROMPT: "0" };
}

/** Las `CLAUDE*` que son configuracion de la persona, no de la sesion que lanza el piloto. */
const DE_LA_PERSONA = ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CONFIG_DIR"];

/** Las variables que bloquean `git push` (ver `entornoParaClaude`), detras de las `GIT_CONFIG_*` que ya hubiera. */
export function sinPush(entorno: NodeJS.ProcessEnv): Record<string, string> {
  const hay = Number(entorno["GIT_CONFIG_COUNT"] ?? 0);
  const n = Number.isInteger(hay) && hay >= 0 ? hay : 0;
  return {
    GIT_CONFIG_COUNT: String(n + 1),
    [`GIT_CONFIG_KEY_${n}`]: "url.sin-push-desde-el-piloto://.pushInsteadOf",
    [`GIT_CONFIG_VALUE_${n}`]: "",
  };
}

// ── con que orden ───────────────────────────────────────────────────────────

export interface Configuracion {
  modelo: string;
  esfuerzo: "low" | "medium" | "high" | "xhigh" | "max";
  /** Tope de gasto de ESTA llamada (estimado por Claude Code, no la factura). */
  presupuestoUsd: number;
  permitidas: string[];
  prohibidas: string[];
  /** El esquema del informe final (`--json-schema`). */
  esquema: object;
}

/**
 * Lo que puede hacer sin preguntar, dentro de su copia del repo. `acceptEdits`
 * ya le deja escribir archivos ahi; esto son los comandos. Con
 * `--permission-prompts none` lo que no este aqui se NIEGA sin esperar a nadie,
 * y sale en `permission_denials` (el informe lo lista).
 *
 * `node` va entero porque el listón lo pide (los guiones de roturas de
 * `CLAUDE.md` se corren con `node`), y con eso puede hacer casi de todo: lo que
 * lo sujeta es la copia aparte, el entorno sin claves y sin push, y que la
 * persona lee el diff y la lista de comandos antes de fusionar.
 */
export const PERMITIDAS = [
  "Read", "Glob", "Grep", "Edit", "Write", "TodoWrite",
  "Bash(npm run *)", "Bash(npm test*)", "Bash(npx vitest *)", "Bash(npx tsc *)", "Bash(node *)",
  "Bash(git status*)", "Bash(git diff*)", "Bash(git log*)", "Bash(git show*)", "Bash(git add *)",
  "Bash(git commit *)", "Bash(git stash *)", "Bash(git restore *)", "Bash(git rev-parse *)",
  "Bash(cp *)", "Bash(cmp *)", "Bash(diff *)", "Bash(tr *)", "Bash(wc *)", "Bash(ls*)", "Bash(cat *)",
  "Bash(head *)", "Bash(tail *)", "Bash(grep *)", "Bash(mkdir *)",
];

/**
 * Lo que no, aunque algo de arriba lo cubriera: una regla que niega gana a una
 * que permite. `medir.js` gasta API; cambiar de rama, reescribir la historia o
 * tocar el remoto es salirse de su rama; la red, porque la tarea no la necesita.
 */
export const PROHIBIDAS = [
  "Bash(git push*)", "Bash(git remote*)", "Bash(git checkout *)", "Bash(git switch*)", "Bash(git reset*)",
  "Bash(git rebase*)", "Bash(git merge*)", "Bash(git branch *)", "Bash(git worktree*)", "Bash(git tag*)",
  "Bash(git clean*)", "Bash(git config*)", "Bash(git stash drop*)", "Bash(git stash clear*)",
  "Bash(node medir.js*)", "Bash(node --env-file*)", "Bash(npm install*)", "Bash(npm i *)", "Bash(npx -y*)",
  "Bash(curl*)", "Bash(rm -rf*)", "WebFetch", "WebSearch",
];

/**
 * Los argumentos de `claude`, con el encargo AL FINAL y detras de `--`.
 *
 * `--allowedTools` y `--disallowedTools` toman una LISTA de valores: puesto
 * detras de ellas, el encargo se leeria como una herramienta mas. Con `--`
 * delante, todo lo que sigue es texto, empiece por lo que empiece.
 */
export function argumentosDeClaude(c: Configuracion, encargo: string): string[] {
  return [
    "-p",
    "--output-format", "stream-json",
    // `stream-json` con `-p` lo exige la documentacion; sin el, no hay flujo.
    "--verbose",
    // Puestos siempre: el `settings.json` del usuario trae `"model": "sonnet"` y
    // `"effortLevel": "low"` [medido, 26-09-2026], y mandarian si no.
    "--model", c.modelo,
    "--effort", c.esfuerzo,
    "--permission-mode", "acceptEdits",
    "--permission-prompts", "none",
    // Ningun MCP: los del usuario (Roblox Studio, Chrome...) no pintan nada en
    // la tarea, y cada uno es memoria en un equipo de 4 GB.
    "--strict-mcp-config",
    "--no-chrome",
    "--max-budget-usd", String(c.presupuestoUsd),
    "--json-schema", JSON.stringify(c.esquema),
    "--allowedTools", ...c.permitidas,
    "--disallowedTools", ...c.prohibidas,
    "--",
    encargo,
  ];
}

// ── que va diciendo ─────────────────────────────────────────────────────────

/** Lo que el piloto saca del flujo. Cada campo que falta es «no lo dijo», nunca un cero. */
export interface LoQueDijo {
  sesion?: string;
  /** El modelo que la sesion dice que usa (`system/init`), no el que se pidio. */
  modelo?: string;
  modoDePermisos?: string;
  /** Una linea por herramienta que pidio, en orden: los comandos, enteros. */
  herramientas: string[];
  /** Su ultimo texto, por si no llega el resultado. */
  ultimoTexto?: string;
  resultado?: Resultado;
  /** Lineas que no eran JSON o no tenian forma de mensaje: se cuentan, no rompen. */
  lineasRaras: number;
  /** Reintentos del API que anuncio (`system/api_retry`), con su categoria. */
  reintentos: string[];
}

export interface Resultado {
  subtipo: string;
  esError: boolean;
  texto?: string;
  costeUsd?: number;
  turnos?: number;
  ms?: number;
  tokens?: { entrada?: number; salida?: number; cacheLeida?: number; cacheCreada?: number };
  negados: string[];
  estructurado?: unknown;
}

const Init = z.object({
  type: z.literal("system"),
  subtype: z.literal("init"),
  session_id: z.string().optional(),
  model: z.string().optional(),
  permissionMode: z.string().optional(),
});

const Reintento = z.object({
  type: z.literal("system"),
  subtype: z.literal("api_retry"),
  attempt: z.number().optional(),
  error: z.string().optional(),
  error_status: z.number().nullable().optional(),
});

const Bloque = z.object({
  type: z.string(),
  text: z.string().optional(),
  name: z.string().optional(),
  input: z.record(z.string(), z.unknown()).optional(),
});

const Asistente = z.object({
  type: z.literal("assistant"),
  parent_tool_use_id: z.string().nullable().optional(),
  message: z.object({ content: z.array(Bloque) }),
});

const Final = z.object({
  type: z.literal("result"),
  subtype: z.string(),
  is_error: z.boolean().optional(),
  result: z.string().optional(),
  session_id: z.string().optional(),
  total_cost_usd: z.number().optional(),
  num_turns: z.number().optional(),
  duration_ms: z.number().optional(),
  usage: z.object({
    input_tokens: z.number().optional(),
    output_tokens: z.number().optional(),
    cache_read_input_tokens: z.number().optional(),
    cache_creation_input_tokens: z.number().optional(),
  }).partial().optional(),
  permission_denials: z.array(z.object({
    tool_name: z.string().optional(),
    tool_input: z.unknown().optional(),
  })).optional(),
  structured_output: z.unknown().optional(),
});

/** Una linea de lo que hizo con una herramienta, para leerla por la manana. */
function describirHerramienta(nombre: string, entrada: Record<string, unknown> | undefined): string {
  const texto = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
  const detalle =
    texto(entrada?.["command"]) ??
    texto(entrada?.["file_path"]) ??
    texto(entrada?.["pattern"]) ??
    texto(entrada?.["path"]) ??
    "";
  return detalle ? `${nombre}: ${detalle.replace(/\s+/g, " ").slice(0, 400)}` : nombre;
}

export class LectorDeFlujo {
  readonly dicho: LoQueDijo = { herramientas: [], lineasRaras: 0, reintentos: [] };

  /** Lee una linea del flujo. Devuelve una linea corta para ensenar en la terminal, o null. */
  leer(linea: string): string | null {
    if (!linea.trim()) return null;
    let mensaje: unknown;
    try {
      mensaje = JSON.parse(linea);
    } catch {
      this.dicho.lineasRaras++;
      return null;
    }
    const init = Init.safeParse(mensaje);
    if (init.success) {
      if (init.data.session_id) this.dicho.sesion = init.data.session_id;
      if (init.data.model) this.dicho.modelo = init.data.model;
      if (init.data.permissionMode) this.dicho.modoDePermisos = init.data.permissionMode;
      return `sesion ${init.data.session_id ?? "?"} con ${init.data.model ?? "modelo sin decir"}`;
    }
    const reintento = Reintento.safeParse(mensaje);
    if (reintento.success) {
      const r = reintento.data;
      const que = `${r.error ?? "?"}${r.error_status ? ` (${r.error_status})` : ""}`;
      this.dicho.reintentos.push(que);
      return `reintento ${r.attempt ?? "?"} del API: ${que}`;
    }
    const asistente = Asistente.safeParse(mensaje);
    if (asistente.success) {
      // Los de un subagente llevan `parent_tool_use_id`: se cuentan sus
      // herramientas igual (tocan el mismo disco), marcadas.
      const marca = asistente.data.parent_tool_use_id ? "(subagente) " : "";
      const vistas: string[] = [];
      for (const b of asistente.data.message.content) {
        if (b.type === "tool_use" && b.name) {
          const d = marca + describirHerramienta(b.name, b.input);
          this.dicho.herramientas.push(d);
          vistas.push(d);
        } else if (b.type === "text" && b.text?.trim() && !marca) {
          this.dicho.ultimoTexto = b.text;
        }
      }
      return vistas.length ? vistas.join("\n") : null;
    }
    const final = Final.safeParse(mensaje);
    if (final.success) {
      const f = final.data;
      if (f.session_id) this.dicho.sesion ??= f.session_id;
      this.dicho.resultado = {
        subtipo: f.subtype,
        esError: f.is_error ?? f.subtype !== "success",
        ...(f.result !== undefined ? { texto: f.result } : {}),
        ...(f.total_cost_usd !== undefined ? { costeUsd: f.total_cost_usd } : {}),
        ...(f.num_turns !== undefined ? { turnos: f.num_turns } : {}),
        ...(f.duration_ms !== undefined ? { ms: f.duration_ms } : {}),
        ...(f.usage
          ? {
            tokens: {
              ...(f.usage.input_tokens !== undefined ? { entrada: f.usage.input_tokens } : {}),
              ...(f.usage.output_tokens !== undefined ? { salida: f.usage.output_tokens } : {}),
              ...(f.usage.cache_read_input_tokens !== undefined ? { cacheLeida: f.usage.cache_read_input_tokens } : {}),
              ...(f.usage.cache_creation_input_tokens !== undefined ? { cacheCreada: f.usage.cache_creation_input_tokens } : {}),
            },
          }
          : {}),
        negados: (f.permission_denials ?? []).map((d) =>
          describirHerramienta(d.tool_name ?? "?", typeof d.tool_input === "object" && d.tool_input !== null
            ? (d.tool_input as Record<string, unknown>)
            : undefined)),
        ...(f.structured_output !== undefined ? { estructurado: f.structured_output } : {}),
      };
      return `resultado: ${f.subtype}`;
    }
    // Un `user` con resultados de herramientas, eventos parciales, avisos...: no
    // hacen falta para juzgar, y no son raros.
    if (typeof mensaje === "object" && mensaje !== null && "type" in mensaje) return null;
    this.dicho.lineasRaras++;
    return null;
  }
}
