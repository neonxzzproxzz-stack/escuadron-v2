/**
 * Todo lo que el piloto sabe de `claude -p`: donde esta, con que se lanza, que
 * entorno recibe y como se lee lo que va diciendo.
 *
 * [medido, 26-09-2026, `claude.exe --help` de la 2.1.281] Las opciones que se
 * usan aqui existen: `--output-format stream-json`, `--model`, `--effort`
 * (low|medium|high|xhigh|max), `--permission-mode`, `--permission-prompts none`,
 * `--allowedTools`, `--disallowedTools`, `--max-budget-usd`, `--json-schema`,
 * `--strict-mcp-config`, `--no-chrome` y `--resume`. [medido, 27-09-2026, la
 * primera sonda con Opus 5.5 y la 2.1.281] El flujo trae, en este orden:
 * `system/commands_changed`, `system/init` (con `model`, `permissionMode` y
 * `mcp_servers: []`), el informe como una llamada a la herramienta
 * `StructuredOutput`, un `rate_limit_event` con el uso del plan, su
 * `tool_result`, y el `result` con `structured_output`. Aun asi se lee con
 * manga ancha (lo que no se reconoce se cuenta, no rompe) y lo que falta se
 * dice, no se pone a cero: la forma puede cambiar con una version.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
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
 * el que trae la app de escritorio (`carpetasDeLaApp`: donde depende de si se
 * mira desde dentro de la app o desde fuera), y habia dos versiones (2.1.280 y
 * 2.1.281). La carpeta cambia con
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

  const probados = [enPath ? `${enPath} (es un .cmd: no se lanza sin shell)` : "el PATH"];
  for (const carpeta of carpetasDeLaApp(entorno)) {
    probados.push(carpeta);
    const version = versionMasAlta(carpeta);
    if (version) return { ruta: path.join(carpeta, version, "claude.exe"), origen: "app de escritorio" };
  }
  return {
    error: `No encuentro claude. Mire en: ${probados.join("; ")}. Instalalo con \`claude install\` desde ` +
      "la app, o pon su ruta en ESCUADRON_CLAUDE.",
  };
}

/**
 * Donde deja la app de escritorio sus `claude.exe`, visto desde dentro y desde fuera.
 *
 * [medido, 27-09-2026] La app esta instalada como paquete de Windows (MSIX,
 * `Claude_pzs8sxrjxfjjc`), y un paquete tiene su `AppData\Roaming`
 * VIRTUALIZADO: los procesos que lanza la app (una sesion de Claude Code) ven
 * `%APPDATA%\Claude\claude-code\...`, pero una terminal normal no ve nada ahi
 * («no se reconoce como nombre de un cmdlet»); la carpeta de verdad es
 * `%LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\Roaming\Claude\claude-code`.
 * Se miran las dos, primero la de dentro. El id del paquete no se escribe fijo.
 */
export function carpetasDeLaApp(entorno: NodeJS.ProcessEnv): string[] {
  const carpetas: string[] = [];
  const appData = entorno["APPDATA"];
  if (appData) carpetas.push(path.join(appData, "Claude", "claude-code"));
  const local = entorno["LOCALAPPDATA"];
  const paquetes = local ? path.join(local, "Packages") : null;
  if (paquetes && existsSync(paquetes)) {
    for (const nombre of readdirSync(paquetes).filter((n) => /^Claude_[a-z0-9]+$/i.test(n)).sort()) {
      carpetas.push(path.join(paquetes, nombre, "LocalCache", "Roaming", "Claude", "claude-code"));
    }
  }
  return carpetas;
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
 * - **Sin push, en git**, si se le pasa `sinPush` (el archivo de `configSinPush`):
 *   va en `GIT_CONFIG_GLOBAL`, que heredan todos los `git` que lance, sin tocar
 *   la configuracion del repo. Protege de un descuido, no de un agente que
 *   quiera saltarselo (puede cambiar la variable), igual que la caja: el que
 *   decide la fusion es la persona.
 * - **Ninguna `GIT_CONFIG_COUNT`/`_KEY_n`/`_VALUE_n` ni `GIT_CONFIG_PARAMETERS`**,
 *   ni las de la persona: se las lleva `entornoSinClaves` (`src/caja.ts`), en
 *   grupo. [medido, 27-09-2026, la primera corrida: NO CORRIO] El bloqueo iba
 *   antes ahi, y el filtro de claves se llevaba solo `GIT_CONFIG_KEY_0`: TODO
 *   git fallaba con «missing config key GIT_CONFIG_KEY_0», dentro de las
 *   pruebas que lanzan escuadron.
 * - `GIT_TERMINAL_PROMPT=0`: un git que pida usuario no se queda esperando a un
 *   teclado que no hay.
 */
export function entornoParaClaude(entorno: NodeJS.ProcessEnv = process.env, sinPush?: string): NodeJS.ProcessEnv {
  const limpio = Object.fromEntries(
    Object.entries(entornoSinClaves(entorno)).filter(([nombre]) => !/^(CLAUDE|ANTHROPIC)/i.test(nombre)),
  );
  // Despues del filtro de claves: el token lleva TOKEN en el nombre y se habria ido.
  for (const nombre of DE_LA_PERSONA) {
    const valor = entorno[nombre];
    if (valor) limpio[nombre] = valor;
  }
  return { ...limpio, ...(sinPush ? { GIT_CONFIG_GLOBAL: sinPush } : {}), GIT_TERMINAL_PROMPT: "0" };
}

/** Las `CLAUDE*` que son configuracion de la persona, no de la sesion que lanza el piloto. */
const DE_LA_PERSONA = ["CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CONFIG_DIR"];

/**
 * La configuracion global de git para la corrida: la de la persona, incluida
 * tal cual (su nombre y correo para los commits), y encima el bloqueo del push.
 *
 * `pushInsteadOf` con prefijo vacio casa con TODA url y la reescribe a una que
 * no existe. Con `GIT_CONFIG_GLOBAL` puesto, git ya no lee `~/.gitconfig` ni
 * `~/.config/git/config`: por eso se incluyen aqui. Si ya habia un
 * `GIT_CONFIG_GLOBAL` (un piloto dentro de otro: sus pruebas), se incluye ese,
 * y el bloqueo se suma.
 */
export function configSinPush(entorno: NodeJS.ProcessEnv = process.env): string {
  const casa = entorno["HOME"] || entorno["USERPROFILE"] || homedir();
  const incluidas = entorno["GIT_CONFIG_GLOBAL"]
    ? [entorno["GIT_CONFIG_GLOBAL"]]
    : [path.join(casa, ".gitconfig"), path.join(entorno["XDG_CONFIG_HOME"] || path.join(casa, ".config"), "git", "config")]
      .filter(esArchivo);
  // Barras normales: en un valor entre comillas, `\` es un escape para git.
  const incluir = incluidas.map((r) => `[include]\n\tpath = "${r.replace(/\\/g, "/").replace(/"/g, '\\"')}"\n`).join("");
  return `# Hecho por el piloto de escuadron para una corrida: sin push.\n${incluir}` +
    `[url "sin-push-desde-el-piloto://"]\n\tpushInsteadOf = ""\n`;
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
  /** El uso del plan, el primero y el ultimo que dijo (`rate_limit_event`). */
  uso?: { primero: UsoDelPlan; ultimo: UsoDelPlan };
}

/** Cuanto lleva gastado el plan, de 0 a 1, y cuando se reinicia cada ventana (segundos Unix). */
export interface UsoDelPlan {
  semana?: { uso: number; reinicio?: number };
  cincoHoras?: { uso: number; reinicio?: number };
  /** `allowed`, `allowed_warning`... tal cual lo dice. */
  estado?: string;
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

const Ventana = z.object({ utilization: z.number(), resetsAt: z.number().optional() });

/**
 * [medido, 27-09-2026, sonda] `{"type":"rate_limit_event","rate_limit_info":
 * {"status":"allowed_warning","rateLimitType":"seven_day","utilization":0.83,
 * "unifiedWindows":{"five_hour":{"utilization":0.26,"resetsAt":...},
 * "seven_day":{...}}}}`. Es lo que la documentacion solo daba a la barra de
 * estado, y lo que hace falta para no dejar a la persona sin Claude.
 */
const EventoDeUso = z.object({
  type: z.literal("rate_limit_event"),
  rate_limit_info: z.object({
    status: z.string().optional(),
    unifiedWindows: z.object({ five_hour: Ventana.optional(), seven_day: Ventana.optional() }).optional(),
  }),
});

/**
 * El uso del plan que dice un `rate_limit_event`, o null si el mensaje no es uno.
 * Fuera de `LectorDeFlujo` porque lo leen dos: el piloto, para frenar, y el
 * traductor de la ventana (`claude/traducir.ts`), para avisar. Lo que falta no es
 * un cero: una ventana que no viene no esta en el resultado.
 */
export function usoDelPlan(mensaje: unknown): UsoDelPlan | null {
  const uso = EventoDeUso.safeParse(mensaje);
  if (!uso.success) return null;
  const info = uso.data.rate_limit_info;
  const ventana = (v: z.infer<typeof Ventana> | undefined): { uso: number; reinicio?: number } | undefined =>
    v ? { uso: v.utilization, ...(v.resetsAt !== undefined ? { reinicio: v.resetsAt } : {}) } : undefined;
  const semana = ventana(info.unifiedWindows?.seven_day);
  const cincoHoras = ventana(info.unifiedWindows?.five_hour);
  return {
    ...(semana ? { semana } : {}),
    ...(cincoHoras ? { cincoHoras } : {}),
    ...(info.status ? { estado: info.status } : {}),
  };
}

/** El informe final llega como una llamada a esta herramienta: no es algo que hiciera. */
const HERRAMIENTA_DEL_INFORME = "StructuredOutput";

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
    const ahora = usoDelPlan(mensaje);
    if (ahora) {
      const antes = this.dicho.uso?.ultimo;
      this.dicho.uso = { primero: this.dicho.uso?.primero ?? ahora, ultimo: ahora };
      // Solo se ensena si cambio un punto entero: llega con cada respuesta.
      const pct = (u: UsoDelPlan | undefined): string =>
        `semana ${Math.round((u?.semana?.uso ?? 0) * 100)}%, 5 h ${Math.round((u?.cincoHoras?.uso ?? 0) * 100)}%`;
      return antes && pct(antes) === pct(ahora) ? null : `uso del plan: ${pct(ahora)}`;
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
        if (b.type === "tool_use" && b.name && b.name !== HERRAMIENTA_DEL_INFORME) {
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
