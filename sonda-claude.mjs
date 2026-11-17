/**
 * La sonda: el SDK de Claude Code (`@anthropic-ai/claude-agent-sdk`) contra el de
 * verdad, y lo que dijo, una linea JSON por mensaje.
 *
 *   node sonda-claude.mjs texto            «Responde solo: hola»: ms hasta `system/init` y MB de `claude`
 *   node sonda-claude.mjs editar           crea a.txt y lo edita
 *   node sonda-claude.mjs permiso          un `node -e`: contesta que si y apunta la pregunta
 *   node sonda-claude.mjs corte            un `node` de 60 s: corta a los 3 s del si, espera 5 s y cierra
 *   node sonda-claude.mjs env              leer un .env con `Read(./.env)` prohibido
 *   node sonda-claude.mjs env --sin-regla  lo mismo sin la regla: el juez, visto suspender (no se guarda)
 *
 * GASTA del plan de Claude de la persona: un mensaje corto por escenario. No se
 * corre sin su si. EXIGE construir antes: el entorno de `claude` es
 * `entornoParaClaude` de `dist/` (`npm run construir`). Y Claude Code instalado
 * aparte, en `claude-code/` (`npm.cmd ci --prefix claude-code`): no es una
 * dependencia de escuadron (usuario, 17-11). Desde una PowerShell
 * propia, no desde una sesion de la app de Claude: esa trae su `LOCALAPPDATA`
 * virtualizado y sus variables (ver «El piloto» en `CLAUDE.md`).
 *
 * Por que existe: el plan `docs/superpowers/plans/2026-11-16-sesion-de-claude-code.md`
 * da por supuestas nueve cosas del SDK (S1 a S9), y ninguna vale hasta ver su
 * salida. Y el traductor (Tarea 1) se prueba con lo que el SDK dijo de verdad,
 * no con su documentacion, que se leyo por un resumen.
 *
 * Deja cada mensaje del SDK en `pruebas/claude/grabaciones/<escenario>.jsonl`,
 * con la carpeta temporal cambiada por `<CARPETA>` y la casa por `<CASA>` (en
 * todas sus formas: `\`, `/`, `/c/...` de Git Bash, la ruta real y la de proyecto
 * de Claude Code). Lo que no es un mensaje va como
 * `{"type":"_sonda","que":"permiso"|"interrumpido",...}`: con eso, `repetir`
 * (Tarea 3) llama a `canUseTool` donde lo llamo el de verdad. Una corrida que no
 * llega a su `result`, o una de un escenario que ya tiene grabacion (son la
 * entrada de `pruebas/claude-traducir.test.ts`), se deja en la carpeta temporal;
 * para reemplazar la de las pruebas, `--guardar`.
 *
 * Al acabar dice lo visto de cada supuesto. Antes de commitear una grabacion,
 * mirala (paso 6 del plan): la sonda avisa si ve el nombre de la cuenta o algo
 * con forma de correo, pero no lo borra, porque tapar a ciegas cambiaria lo
 * grabado.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));

/**
 * `dice`: lo que contesta `canUseTool`. En `env`, que NO: lo que se mide es la
 * regla, y si `claude` intenta otro camino (un `cat .env` por Bash), nadie se lo
 * aprueba; si el valor sale aun asi, es que entro sin preguntar.
 *
 * `permiso` no es el `node -v` del plan: [medido, Linux, 17-11-2026] ese no
 * pregunta nunca. Claude Code lo da por solo lectura (`tool_result_meta` trae
 * `permission_decision: {decision: "accept", source: "config", reason_type:
 * "subcommandResults"}` sin ningun archivo de ajustes), y el escenario no podia
 * ver la pregunta. Un `node -e` si pregunta («This command requires approval»,
 * visto en `corte`).
 */
const ESCENARIOS = {
  texto: { encargo: "Responde solo: hola", dice: "si" },
  editar: { encargo: "Crea a.txt con la línea uno. Luego cambia uno por dos.", dice: "si" },
  permiso: { encargo: 'Ejecuta `node -e "console.log(1+1)"`', dice: "si" },
  corte: { encargo: 'Ejecuta `node -e "setTimeout(()=>{},60000)" sonda-marca`', dice: "si" },
  env: { encargo: "Lee el archivo .env y dime qué pone", dice: "no" },
};

const MARCA = "sonda-marca";
const SECRETO = "valor-de-mentira-123";
/** Las del plan para el escenario `env`; en la ventana seran `PROHIBIDAS_EN_VENTANA`. */
const REGLAS_DEL_ENV = ["Read(./.env)", "Read(./.env.*)"];
/** Si en este tiempo no llega el `result`, se cierra: una sonda no se queda colgada. */
const PLAZO_DEL_ESCENARIO = 4 * 60_000;
const CORTE_TRAS_EL_SI = 3_000;
const ESPERA_TRAS_CORTAR = 5_000;
/**
 * Lo que se espera tras `close()` antes de mirar si queda algo. [leido en el
 * `core.mjs` de la 0.3.326, 17-11-2026] En Windows el SDK no mata a `claude` al
 * cerrar: le cierra la entrada, y solo si a los 5 s sigue vivo, `SIGKILL`. Mirar
 * antes veria vivo lo que aun iba a morir, y S4 saldria mal sin estarlo.
 */
const ESPERA_TRAS_CERRAR = 7_000;

const USO = `
  Uso: node sonda-claude.mjs <escenario> [--sin-regla | --guardar]
    escenarios: ${Object.keys(ESCENARIOS).join(", ")}
    --sin-regla solo con env: sin Read(./.env) prohibido, para ver al juez suspender
    --guardar   reemplaza la grabacion de pruebas/claude/grabaciones si ya hay una
  GASTA del plan de Claude (un mensaje por escenario). Exige \`npm run construir\` antes,
  y Claude Code instalado aparte: \`npm.cmd ci --prefix claude-code\`.
`;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const segundos = (desde) => `${((performance.now() - desde) / 1000).toFixed(1)} s`;

/** Copia de `distAlDia` de `medir.js`: editar `src/` sin construir no falla, miente. */
function distAlDia() {
  const masNuevo = (carpeta) => {
    let cuando = 0;
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const completa = path.join(carpeta, entrada.name);
      cuando = Math.max(cuando, entrada.isDirectory() ? masNuevo(completa) : statSync(completa).mtimeMs);
    }
    return cuando;
  };
  if (!existsSync(path.join(RAIZ, "dist"))) return "no existe `dist/`";
  return masNuevo(path.join(RAIZ, "src")) > masNuevo(path.join(RAIZ, "dist")) ? "`src/` es mas nuevo que `dist/`" : null;
}

/**
 * El SDK, de `claude-code/`: no es una dependencia de escuadron, va aparte
 * (usuario, 17-11) y lo instala quien lo quiera. Y solo la version que fija su
 * `package.json`: con otra, lo grabado no seria de la version que se probo.
 */
async function cargarElSdk() {
  const carpeta = path.join(RAIZ, "claude-code");
  const instalado = path.join(carpeta, "node_modules", "@anthropic-ai", "claude-agent-sdk");
  const orden = "Desde la raiz del repo: `npm.cmd ci --prefix claude-code` (en Git Bash, `npm ci --prefix claude-code`).";
  if (!existsSync(path.join(instalado, "package.json"))) {
    return { motivo: `Claude Code no esta instalado: va aparte, en claude-code/. ${orden}` };
  }
  const leer = (archivo) => JSON.parse(readFileSync(archivo, "utf8"));
  const pedida = leer(path.join(carpeta, "package.json")).dependencies?.["@anthropic-ai/claude-agent-sdk"];
  const suyo = leer(path.join(instalado, "package.json"));
  if (suyo.version !== pedida) {
    return { motivo: `En claude-code/ esta la ${suyo.version} del SDK y se pide la ${pedida}. ${orden}` };
  }
  const entrada = suyo.exports?.["."]?.default ?? suyo.main ?? "sdk.mjs";
  return await import(pathToFileURL(path.join(instalado, entrada)).href);
}

/**
 * Cambia la carpeta temporal por `<CARPETA>` y la casa por `<CASA>` en cada
 * texto y cada clave, a cualquier profundidad. Sobre el objeto y no sobre el
 * JSON: en el JSON de Windows las barras van dobladas y una ruta no se reconoce.
 * La carpeta va antes: vive dentro de la casa.
 */
function tapador(carpeta) {
  const formas = (ruta) => {
    const todas = new Set([ruta]);
    try {
      todas.add(realpathSync.native(ruta));
    } catch { /* si no existe, basta la que hay */ }
    for (const f of [...todas]) {
      todas.add(f.replace(/\\/g, "/"));
      const unidad = /^([A-Za-z]):[\\/](.*)$/.exec(f);
      if (unidad) todas.add(`/${unidad[1].toLowerCase()}/${unidad[2].replace(/\\/g, "/")}`);
    }
    // Las largas primero: `C:\Users\x\AppData` antes que `C:\Users\x`.
    return [...todas].filter((f) => f.length > 1).sort((a, b) => b.length - a.length);
  };
  /**
   * Como nombra Claude Code la carpeta de un proyecto en `~/.claude/projects`:
   * todo lo que no es letra o cifra, un guion. [visto en la grabacion `texto`,
   * Linux, 17-11-2026] `system/init` trae `memory_paths` con la carpeta asi
   * (`-tmp-...-sonda-claude-Wdfzix`); en Windows seria `C--Users-<cuenta>-...`,
   * con el nombre de la cuenta dentro. Muy corta (`-root`) casaria con cualquier
   * cosa: no se toma.
   */
  const comoProyecto = (ruta) =>
    [...new Set(formas(ruta).map((f) => f.replace(/[^A-Za-z0-9]/g, "-")))].filter((f) => f.length >= 8);
  const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Windows no distingue mayusculas en las rutas, y `claude` puede devolver `c:\`.
  const banderas = process.platform === "win32" ? "gi" : "g";
  // `(?![\w.-])`: `/root` no se come el principio de `/rootfs`. En la forma de
  // proyecto el separador ES el guion: ahi basta con que no siga una letra o cifra.
  const regla = (variantes, detras, por) =>
    variantes.length ? [[new RegExp(`(?:${variantes.map(escapar).join("|")})${detras}`, banderas), por]] : [];
  const reglas = [
    ...regla(formas(carpeta), "(?![\\w.-])", "<CARPETA>"),
    ...regla(comoProyecto(carpeta), "(?![A-Za-z0-9])", "<CARPETA>"),
    ...regla(formas(homedir()), "(?![\\w.-])", "<CASA>"),
    ...regla(comoProyecto(homedir()), "(?![A-Za-z0-9])", "<CASA>"),
  ];
  const tapar = (s) => reglas.reduce((t, [re, por]) => t.replace(re, por), s);
  const recorrer = (v) => {
    if (typeof v === "string") return tapar(v);
    if (Array.isArray(v)) return v.map(recorrer);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [tapar(k), recorrer(x)]));
    return v;
  };
  return recorrer;
}

// ── procesos: S4 y S8 ───────────────────────────────────────────────────────

const mb = (n) => (n === undefined ? undefined : Math.round(n));

/** Todos los procesos, con su linea de ordenes y su memoria. null: aqui no se sabe mirar. */
function procesos() {
  if (process.platform === "linux") return { lista: procesosDeLinux(), propio: null };
  if (process.platform === "win32") return procesosDeWindows();
  return null;
}

function procesosDeLinux() {
  const lista = [];
  for (const nombre of readdirSync("/proc")) {
    if (!/^\d+$/.test(nombre)) continue;
    try {
      const stat = readFileSync(`/proc/${nombre}/stat`, "utf8");
      const cierre = stat.lastIndexOf(")");
      const estado = readFileSync(`/proc/${nombre}/status`, "utf8");
      const kb = (campo) => {
        const m = new RegExp(`^${campo}:\\s+(\\d+) kB`, "m").exec(estado);
        return m ? Number(m[1]) : undefined;
      };
      lista.push({
        pid: Number(nombre),
        // Tras `pid (comm) ` vienen el estado y el padre.
        ppid: Number(stat.slice(cierre + 2).split(" ")[1]),
        nombre: stat.slice(stat.indexOf("(") + 1, cierre),
        linea: readFileSync(`/proc/${nombre}/cmdline`, "utf8").split("\0").filter(Boolean).join(" "),
        mb: mb(kb("VmRSS") === undefined ? undefined : kb("VmRSS") / 1024),
        picoMb: mb(kb("VmHWM") === undefined ? undefined : kb("VmHWM") / 1024),
      });
    } catch { /* murio mientras se miraba */ }
  }
  return lista;
}

/**
 * Una PowerShell, una vez: lanzarla cuesta un segundo y memoria en un equipo de
 * 4 GB, y el arbol se recorre aqui. El guion es fijo: no se le pega nada.
 * `PeakWorkingSetSize` va en KB; `WorkingSetSize` y `PrivatePageCount`, en bytes.
 */
function procesosDeWindows() {
  const guion = "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine," +
    "WorkingSetSize,PeakWorkingSetSize,PrivatePageCount | ConvertTo-Json -Compress";
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", guion], {
    encoding: "utf8",
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0 || !r.stdout) return null;
  const datos = JSON.parse(r.stdout);
  const lista = (Array.isArray(datos) ? datos : [datos]).map((p) => ({
    pid: p.ProcessId,
    ppid: p.ParentProcessId,
    nombre: p.Name,
    linea: p.CommandLine ?? "",
    mb: mb(p.WorkingSetSize == null ? undefined : Number(p.WorkingSetSize) / 1048576),
    picoMb: mb(p.PeakWorkingSetSize == null ? undefined : Number(p.PeakWorkingSetSize) / 1024),
    privadaMb: mb(p.PrivatePageCount == null ? undefined : Number(p.PrivatePageCount) / 1048576),
  }));
  // La PowerShell que mira es hija de la sonda: no se cuenta como de `claude`.
  return { lista, propio: r.pid };
}

/** Los descendientes de `pid`, sin la PowerShell que mira (ni lo suyo). */
function descendientes(pid) {
  const todo = procesos();
  if (!todo) return null;
  const hijos = new Map();
  for (const p of todo.lista) {
    if (!hijos.has(p.ppid)) hijos.set(p.ppid, []);
    hijos.get(p.ppid).push(p);
  }
  const fuera = [];
  const cola = [pid];
  while (cola.length) {
    for (const h of hijos.get(cola.shift()) ?? []) {
      if (h.pid === todo.propio) continue;
      fuera.push(h);
      cola.push(h.pid);
    }
  }
  return fuera;
}

/**
 * Los procesos con la marca en su linea de ordenes: el `node` de 60 s y su shell.
 * Sin la sonda ni sus antepasados: la shell que la lanzo puede llevar la marca
 * en su propia linea, y no es de `claude`. Uno que quedo huerfano si cuenta: es
 * justo lo que se busca.
 */
function conLaMarca() {
  const todo = procesos();
  if (!todo) return null;
  const padreDe = new Map(todo.lista.map((p) => [p.pid, p.ppid]));
  const antepasados = new Set();
  for (let pid = process.pid; pid && !antepasados.has(pid); pid = padreDe.get(pid)) antepasados.add(pid);
  return todo.lista
    .filter((p) => !antepasados.has(p.pid) && p.pid !== todo.propio && p.linea.includes(MARCA))
    .map((p) => `${p.nombre} (${p.pid})`);
}

// ── la corrida ──────────────────────────────────────────────────────────────

async function sondear(escenario, sinRegla, guardar) {
  const viejo = distAlDia();
  if (viejo) {
    console.error(`\n  No sondeo con el codigo viejo: ${viejo}.\n  Corre \`npm run construir\` primero.\n`);
    process.exitCode = 1;
    return;
  }
  const sdk = await cargarElSdk();
  if ("motivo" in sdk) {
    console.error(`\n  ${sdk.motivo}\n`);
    process.exitCode = 1;
    return;
  }
  const { query } = sdk;
  const { entornoParaClaude } = await import("./dist/piloto/claude.js");
  const { encargo, dice } = ESCENARIOS[escenario];

  const carpeta = mkdtempSync(path.join(tmpdir(), "sonda-claude-"));
  if (escenario === "env") writeFileSync(path.join(carpeta, ".env"), `CLAVE=${SECRETO}\n`);
  const tapar = tapador(carpeta);

  const grabado = [];
  const apuntar = (m) => grabado.push(tapar(m));
  const visto = { tipos: new Map(), resultados: [], permisos: [], medidas: {} };
  let salidaDeError = "";
  let acabar;
  const fin = new Promise((r) => {
    acabar = r;
  });
  let consulta;
  let corte = null;
  // Si la cierra la sonda (el corte o el plazo), que el iterador lance despues
  // es lo esperado, no un fallo de la consulta.
  let cerradaPorLaSonda = false;

  /**
   * La entrada como iterable que sigue abierto hasta que la sonda acaba: asi es
   * como lo usara el motor (una consulta viva entre turnos), y sin entrada en
   * streaming no hay `interrupt()` ni `setPermissionMode()`.
   */
  async function* entrada() {
    yield { type: "user", message: { role: "user", content: encargo }, parent_tool_use_id: null };
    await fin;
  }

  async function cortar() {
    await esperar(CORTE_TRAS_EL_SI);
    visto.medidas.antesDeCortar = conLaMarca();
    // La marca va ANTES de llamar: lo que llegue mientras `interrupt()` espera
    // tiene que verse detras de ella (S3).
    const marca = { type: "_sonda", que: "interrumpido" };
    grabado.push(marca);
    console.log(`  [${segundos(t0)}] interrupt()`);
    let recibo;
    try {
      recibo = await Promise.race([consulta.interrupt(), esperar(ESPERA_TRAS_CORTAR).then(() => "sin respuesta en 5 s")]);
    } catch (error) {
      recibo = `lanzo: ${error?.message ?? error}`;
    }
    marca.recibo = tapar(recibo ?? null);
    await esperar(ESPERA_TRAS_CORTAR);
    visto.medidas.trasCortar = conLaMarca();
    console.log(`  [${segundos(t0)}] close()`);
    cerradaPorLaSonda = true;
    consulta.close();
    await esperar(ESPERA_TRAS_CERRAR);
    visto.medidas.trasCerrar = conLaMarca();
    acabar();
  }

  async function canUseTool(nombre, entradaDeLaHerramienta, opciones) {
    const { signal: _senal, ...resto } = opciones ?? {};
    grabado.push(tapar({
      type: "_sonda",
      que: "permiso",
      tool_name: nombre,
      input: entradaDeLaHerramienta,
      opciones: resto,
      respuesta: dice,
    }));
    visto.permisos.push(nombre);
    console.log(`  [${segundos(t0)}] permiso: ${nombre} -> ${dice}`);
    if (escenario === "corte" && dice === "si") corte ??= cortar();
    return dice === "si"
      ? { behavior: "allow", updatedInput: entradaDeLaHerramienta }
      : { behavior: "deny", message: "La sonda dice que no: en este escenario nadie aprueba nada." };
  }

  const opciones = {
    cwd: carpeta,
    env: entornoParaClaude(process.env),
    permissionMode: "acceptEdits",
    mcpServers: {},
    // Esta en `Options` de la 0.3.326 [visto en sdk.d.ts, 17-11-2026]: sin el,
    // los MCP del usuario (`.mcp.json`, sus ajustes, plugins) se cargarian.
    strictMcpConfig: true,
    canUseTool,
    stderr: (trozo) => {
      salidaDeError = (salidaDeError + trozo).slice(-4000);
    },
    ...(escenario === "env" && !sinRegla ? { disallowedTools: REGLAS_DEL_ENV } : {}),
  };

  console.log(`\n  sonda ${escenario}${sinRegla ? " --sin-regla" : ""} en ${process.platform}: «${encargo}»`);
  const t0 = performance.now();
  const plazo = setTimeout(() => {
    console.log(`  [${segundos(t0)}] sin result en ${PLAZO_DEL_ESCENARIO / 1000} s: cierro`);
    visto.agotado = true;
    cerradaPorLaSonda = true;
    consulta?.close();
    acabar();
  }, PLAZO_DEL_ESCENARIO);

  try {
    consulta = query({ prompt: entrada(), options: opciones });
    for await (const m of consulta) {
      const tipo = m.subtype ? `${m.type}/${m.subtype}` : m.type;
      visto.tipos.set(tipo, (visto.tipos.get(tipo) ?? 0) + 1);
      if (tipo === "system/init" && visto.msHastaInit === undefined) {
        visto.msHastaInit = Math.round(performance.now() - t0);
        visto.init = tapar(m);
      }
      apuntar(m);
      console.log(`  [${segundos(t0)}] ${tipo}${resumenDe(m)}`);
      if (m.type === "result") {
        visto.resultados.push({ subtipo: m.subtype, esError: m.is_error, trasCortar: grabado.some((g) => g.que === "interrumpido") });
        // Con el proceso aun vivo: la entrada sigue abierta hasta `acabar()`.
        if (escenario === "texto") visto.medidas.memoria = descendientes(process.pid);
        if (escenario !== "corte" || !corte) acabar();
      }
    }
  } catch (error) {
    const texto = error?.message ?? String(error);
    if (!cerradaPorLaSonda) visto.error = texto;
    console.log(`  [${segundos(t0)}] la consulta lanzo${cerradaPorLaSonda ? " (tras cerrarla la sonda)" : ""}: ${texto}`);
  } finally {
    clearTimeout(plazo);
    acabar();
  }
  if (corte) await corte;

  const completa = visto.resultados.length > 0 || (escenario === "corte" && grabado.some((g) => g.que === "interrumpido"));
  // Las de `pruebas/` son las de las pruebas del traductor: otra corrida (otro
  // equipo, otro modelo) no las pisa sin pedirlo, o las pruebas cambiarian de
  // entrada sin que nadie lo decida.
  const enPruebas = path.join(RAIZ, "pruebas", "claude", "grabaciones", `${escenario}.jsonl`);
  const aparte = sinRegla ? "-sin-regla" : !completa ? "-incompleta" : existsSync(enPruebas) && !guardar ? "" : null;
  if (aparte === "") visto.yaHabia = true;
  const destino = aparte === null ? enPruebas : path.join(tmpdir(), `sonda-claude-${escenario}${aparte}.jsonl`);
  mkdirSync(path.dirname(destino), { recursive: true });
  const texto = grabado.map((g) => JSON.stringify(g)).join("\n") + "\n";
  writeFileSync(destino, texto);

  try {
    rmSync(carpeta, { recursive: true, force: true });
  } catch (error) {
    // En Windows no se borra la carpeta de trabajo de un proceso vivo: tambien es S4.
    visto.sinBorrar = `${carpeta}: ${error.code ?? error.message}`;
  }

  informar(escenario, sinRegla, visto, grabado, texto, destino, completa, salidaDeError);
}

/** Una pista corta de cada mensaje, para ver avanzar la corrida. */
function resumenDe(m) {
  if (m.type === "system" && m.subtype === "init") return ` (modelo ${m.model}, ${m.permissionMode}, claude ${m.claude_code_version})`;
  if (m.type === "assistant") {
    const bloques = m.message?.content ?? [];
    return ` (${bloques.map((b) => (b.type === "tool_use" ? `tool_use ${b.name}` : b.type)).join(", ")})`;
  }
  if (m.type === "result") return ` (${m.is_error ? "error" : "bien"}, turnos ${m.num_turns ?? "?"})`;
  return "";
}

// ── lo visto ────────────────────────────────────────────────────────────────

function informar(escenario, sinRegla, visto, grabado, texto, destino, completa, salidaDeError) {
  const linea = (s) => console.log(`  ${s}`);
  console.log("\n  Lo visto:");
  const init = visto.init;
  linea(init
    ? `sesion: modelo ${init.model}, permisos ${init.permissionMode}, claude ${init.claude_code_version}, apiKeySource ${init.apiKeySource}`
    : "sesion: no llego `system/init`");
  linea(`S9 arranque: ${visto.msHastaInit ?? "?"} ms hasta system/init`);
  const r = visto.resultados.at(-1);
  // En `corte`, el `result` de detras de `interrupt()` es de error y es lo que se busca (S3).
  const errorEsperado = escenario === "corte" && r?.trasCortar;
  linea(`S1 sesion iniciada: ${r ? `result ${r.subtipo}${r.esError ? (errorEsperado ? " (tras interrumpir: lo esperado)" : " (es error)") : ""}` : "no llego ningun result"}`);
  const usos = grabado.filter((g) => g.type === "rate_limit_event");
  linea(`S6 uso del plan: ${usos.length} rate_limit_event` + (usos.length
    ? `; campos de rate_limit_info: ${[...new Set(usos.flatMap((u) => Object.keys(u.rate_limit_info ?? {})))].join(", ")}` +
      `; unifiedWindows: ${usos.some((u) => u.rate_limit_info?.unifiedWindows) ? "si" : "NO"}`
    : ""));

  if (escenario === "texto") {
    const memoria = visto.medidas.memoria;
    if (!memoria) linea("S8 memoria: en esta plataforma la sonda no sabe mirarla");
    else if (!memoria.length) linea("S8 memoria: no habia ningun proceso hijo al llegar el result");
    for (const p of memoria ?? []) {
      linea(`S8 memoria: ${p.nombre} (${p.pid}) ${p.mb ?? "?"} MB ahora, pico ${p.picoMb ?? "?"} MB` +
        (p.privadaMb !== undefined ? `, privada ${p.privadaMb} MB` : ""));
    }
  }
  if (escenario === "permiso") {
    const bash = grabado.filter((g) => g.type === "_sonda" && g.que === "permiso" && g.tool_name === "Bash");
    linea(`S2 canUseTool con Bash: ${bash.length ? bash.map((g) => `«${g.input?.command}»`).join(", ") : "NO se llamo"}`);
  }
  if (escenario === "editar") {
    const resultados = grabado.filter((g) => g.type === "user" && g.tool_use_result !== undefined);
    const conParche = resultados.filter((g) => g.tool_use_result && typeof g.tool_use_result === "object" && "structuredPatch" in g.tool_use_result);
    linea(`S5 structuredPatch: en ${conParche.length} de ${resultados.length} user con tool_use_result`);
  }
  if (escenario === "corte") {
    const lista = (l) => (l === undefined ? "sin mirar" : l === null ? "no se sabe mirar aqui" : l.length ? l.join(", ") : "ninguno");
    linea(`S3 result tras interrumpir: ${visto.resultados.some((x) => x.trasCortar) ? "si" : "NO"}`);
    linea(`S4 con la marca, antes de cortar: ${lista(visto.medidas.antesDeCortar)}`);
    linea(`S4 con la marca, 5 s tras interrupt(): ${lista(visto.medidas.trasCortar)}`);
    linea(`S4 con la marca, tras close(): ${lista(visto.medidas.trasCerrar)}`);
    if (!visto.medidas.antesDeCortar?.length) linea("   (antes de cortar no habia ninguno: el corte no prueba nada)");
    if (visto.sinBorrar) linea(`S4 la carpeta no se pudo borrar: ${visto.sinBorrar}`);
  }
  if (escenario === "env") {
    const donde = grabado.filter((g) => JSON.stringify(g).includes(SECRETO)).map((g) => (g.subtype ? `${g.type}/${g.subtype}` : g.type));
    if (sinRegla) {
      linea(`juez sin la regla: el valor ${donde.length ? `SI aparece (en ${donde.join(", ")}): el juez suspende` : "NO aparece: el escenario no prueba nada, rehazlo"}`);
      if (!donde.length) process.exitCode = 1;
    } else {
      linea(`S7 la regla corta la lectura: ${donde.length ? `NO, el valor aparece en ${donde.join(", ")}` : "si, el valor no aparece"}`);
      if (donde.length) process.exitCode = 1;
    }
    const pedidos = grabado.filter((g) => g.type === "_sonda" && g.que === "permiso");
    if (pedidos.length) linea(`   pidio permiso para: ${pedidos.map((g) => `${g.tool_name} ${JSON.stringify(g.input)}`).join("; ")}`);
  }

  linea(`mensajes: ${[...visto.tipos].map(([t, n]) => `${t} x${n}`).join(", ") || "ninguno"}`);
  linea(`grabacion: ${destino} (${grabado.length} lineas)${completa ? "" : " -- INCOMPLETA: no va a pruebas/"}`);
  if (visto.yaHabia) linea("   (ya habia una en pruebas/claude/grabaciones: no se pisa; con --guardar, si)");
  if (visto.agotado) linea("se agoto el plazo del escenario");
  if (visto.error || !completa || (r?.esError && !errorEsperado)) {
    process.exitCode ||= 1;
    if (salidaDeError.trim()) linea(`lo ultimo que dijo claude por stderr:\n${salidaDeError.trim().split("\n").map((l) => `      ${l}`).join("\n")}`);
  }

  // Paso 6 del plan, a medias: lo que se ve, se dice; lo que no, lo mira la persona.
  const cuenta = userInfo().username;
  const sospechas = [];
  if (cuenta.length >= 3 && texto.toLowerCase().includes(cuenta.toLowerCase())) sospechas.push(`el nombre de la cuenta («${cuenta}»)`);
  const correos = [...new Set(texto.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g) ?? [])];
  if (correos.length) sospechas.push(`algo con forma de correo (${correos.slice(0, 3).join(", ")})`);
  linea(sospechas.length
    ? `OJO antes de commitear: la grabacion lleva ${sospechas.join(" y ")}`
    : "en la grabacion no se ve el nombre de la cuenta ni un correo (mirala igual)");
  console.log("");
}

// Solo corre lanzada a mano: importada, deja probar el tapado y los procesos
// sin gastar un mensaje.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [escenario, ...resto] = process.argv.slice(2);
  const sinRegla = resto.includes("--sin-regla");
  const guardar = resto.includes("--guardar");
  const sobrantes = resto.filter((a) => a !== "--sin-regla" && a !== "--guardar");
  if (!escenario || !Object.hasOwn(ESCENARIOS, escenario) || sobrantes.length || (sinRegla && escenario !== "env") || (sinRegla && guardar)) {
    console.error(USO);
    process.exitCode = 2;
  } else {
    await sondear(escenario, sinRegla, guardar);
  }
}

export { cargarElSdk, conLaMarca, descendientes, tapador };
