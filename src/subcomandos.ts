/**
 * Permisos por subcomando para programas de `PERMITIDOS` cuyo nombre no basta
 * para decidir si son seguros (`git`, `npm`, `pip` y `python -m pip`).
 *
 * Lista blanca de subcomandos seguros (solo lectura en `git`/`pip`, pruebas y
 * ejecucion local en `npm`): lo que no esta en la lista —`git push`, `git reset`,
 * `git clean`, `npm install`, `npm publish`, `npm exec`, `pip install`, alias de
 * git o subcomandos desconocidos— exige confirmacion explicita de la persona y
 * nunca se guarda como "no volver a preguntar".
 *
 * `npx` salio de `PERMITIDOS` directamente: ejecuta paquetes externos por diseno.
 */

const PYTHON_INTERPRETES = new Set(["python", "python3", "py"]);

/** Subcomandos de `git` de solo lectura que no mutan el repo ni tocan remotos. */
const GIT_SOLO_LECTURA = new Set([
  "status", "diff", "log", "show", "blame", "shortlog",
  "rev-parse", "rev-list", "ls-files", "ls-tree", "cat-file",
  "describe", "merge-base", "name-rev", "grep", "check-ignore", "check-attr",
  "version", "help", "count-objects", "for-each-ref", "show-ref",
  "diff-tree", "diff-files", "diff-index", "whatchanged",
]);

/** Banderas globales de `git` que no cambian configuracion ni carpeta de trabajo. */
const GIT_GLOBALES_SEGURAS = new Set([
  "-p", "--paginate", "-P", "--no-pager", "--no-replace-objects",
  "--bare", "--literal-pathspecs", "--glob-pathspecs", "--noglob-pathspecs",
  "--icase-pathspecs", "--no-optional-locks", "--no-advice",
  "-v", "--version", "-h", "--help",
]);

/** Banderas de `git branch` de solo listado/consulta. */
const GIT_BRANCH_LECTURA = new Set([
  "-a", "--all", "-r", "--remotes", "-v", "-vv", "--verbose",
  "--list", "-l", "--show-current", "--merged", "--no-merged",
  "--color", "--no-color", "--abbrev", "--column", "--no-column",
  "-h", "--help",
]);
const GIT_BRANCH_LECTURA_CON_VALOR = new Set([
  "--contains", "--no-contains", "--merged", "--no-merged",
  "--points-at", "--sort", "--format", "--color", "--abbrev", "--column",
]);

/** Banderas de `git tag` de solo listado/consulta. */
const GIT_TAG_LECTURA = new Set([
  "-l", "--list", "-n", "--merged", "--no-merged",
  "--color", "--no-color", "--column", "--no-column",
  "-h", "--help",
]);
const GIT_TAG_LECTURA_CON_VALOR = new Set([
  "-n", "--contains", "--no-contains", "--merged", "--no-merged",
  "--points-at", "--sort", "--format", "--color", "--column",
]);

/** Banderas de `git config` que solo leen valores. */
const GIT_CONFIG_LECTURA = new Set([
  "--get", "--get-all", "--get-regexp", "--get-urlmatch",
  "--list", "-l", "--show-origin", "--show-scope",
  "--name-only", "--null", "-z", "--bool", "--int", "--path",
  "--local", "--global", "--system", "--worktree",
  "--default", "-h", "--help",
]);
const GIT_CONFIG_ESCRITURA = new Set([
  "--add", "--unset", "--unset-all", "--replace-all",
  "--rename-section", "--remove-section", "--edit", "-e",
  "--set", "--set-all",
]);

/** Subcomandos de `npm` seguros para correr tests, scripts locales e inspeccion. */
const NPM_SEGUROS = new Set([
  "test", "t", "tst", "run", "run-script", "start", "stop", "restart",
  "ls", "list", "ll", "la", "view", "show", "info", "v",
  "outdated", "explain", "why", "query", "prefix", "root", "bin", "help",
]);

/** Banderas globales de `npm` que requieren permiso por alterar ejecucion/registro/config. */
const NPM_BANDERAS_PELIGROSAS = new Set([
  "--script-shell", "--userconfig", "--globalconfig", "--registry",
]);
const NPM_BANDERAS_CON_VALOR = new Set([
  "--prefix", "-C", "--workspace", "-w", "--loglevel", "--cache",
  "--script-shell", "--userconfig", "--globalconfig", "--registry",
]);

/** Subcomandos de `pip` de solo lectura. */
const PIP_SOLO_LECTURA = new Set(["list", "show", "freeze", "check", "inspect", "help", "debug"]);
const PIP_BANDERAS_CON_VALOR = new Set([
  "--python", "--proxy", "--retries", "--timeout", "--exists-action",
  "--trusted-host", "--cert", "--client-cert", "--cache-dir", "--log",
  "--keyring-provider", "--use-feature", "--use-deprecated",
]);

/** Opciones de `python` que consumen el argumento siguiente antes de `-m`. */
const PYTHON_CON_VALOR = new Set(["-W", "-X", "--check-hash-based-pycs"]);

/** Si `programa` tiene reglas de permiso por subcomando. */
export function tieneSubcomandoControlado(programa: string): boolean {
  return programa === "git" || programa === "npm" || programa === "pip" || PYTHON_INTERPRETES.has(programa);
}

/** Si `aprobados` autoriza esa clave de subcomando (exacta o el programa entero para una linea dinamica). */
export function estaAprobadoPorSubcomando(
  programa: string,
  clave: string,
  aprobados: ReadonlySet<string>,
): boolean {
  if (aprobados.has(clave) || aprobados.has(programa)) return true;
  // `python -m pip install` devuelve clave `"pip install"`, que tambien cubre `"pip"`.
  const base = clave.split(" ")[0] ?? "";
  return base !== "" && aprobados.has(base);
}

function comprobarGit(argumentos: string[]): string | null {
  let i = 0;
  while (i < argumentos.length) {
    const arg = argumentos[i]!;
    if (arg === "--") return "git";
    if (!arg.startsWith("-")) break;
    const base = arg.split("=")[0]!;
    if (GIT_GLOBALES_SEGURAS.has(arg)) {
      i++;
      continue;
    }
    // Banderas globales que alteran configuracion, carpeta o binario (`-c`, `-C`, `--git-dir`, etc.).
    return `git ${base}`;
  }
  if (i >= argumentos.length) return null;
  const sub = argumentos[i]!;
  const resto = argumentos.slice(i + 1);

  if (GIT_SOLO_LECTURA.has(sub)) {
    // `--output` en `git diff`/`show`/`log` escribe un archivo fuera de `resolver`.
    if (resto.some((a) => a === "--output" || a.startsWith("--output="))) return `git ${sub}`;
    return null;
  }
  if (sub === "branch") {
    return esGitBranchLectura(resto) ? null : "git branch";
  }
  if (sub === "tag") {
    return esGitTagLectura(resto) ? null : "git tag";
  }
  if (sub === "remote") {
    return esGitRemoteLectura(resto) ? null : "git remote";
  }
  if (sub === "stash") {
    const accion = resto.find((a) => !a.startsWith("-"));
    return accion === "list" || accion === "show" ? null : "git stash";
  }
  if (sub === "config") {
    return esGitConfigLectura(resto) ? null : "git config";
  }
  if (sub === "symbolic-ref") {
    if (resto.some((a) => a === "-d" || a === "--delete")) return "git symbolic-ref";
    const posicionales = resto.filter((a) => !a.startsWith("-"));
    return posicionales.length <= 1 ? null : "git symbolic-ref";
  }
  return `git ${sub}`;
}

function esGitBranchLectura(args: string[]): boolean {
  let esperandoValor = false;
  let tieneList = false;
  for (const arg of args) {
    if (esperandoValor) {
      esperandoValor = false;
      continue;
    }
    if (arg === "--") break;
    if (arg.startsWith("-")) {
      const igual = arg.indexOf("=");
      const nombre = igual === -1 ? arg : arg.slice(0, igual);
      if (nombre === "-l" || nombre === "--list") tieneList = true;
      if (GIT_BRANCH_LECTURA.has(arg)) continue;
      if (GIT_BRANCH_LECTURA_CON_VALOR.has(nombre)) {
        if (igual === -1) esperandoValor = true;
        continue;
      }
      return false;
    }
    // Un argumento posicional sin `--list` crea una rama nueva (`git branch nueva`).
    if (!tieneList) return false;
  }
  return true;
}

function esGitTagLectura(args: string[]): boolean {
  let esperandoValor = false;
  let tieneList = false;
  for (const arg of args) {
    if (esperandoValor) {
      esperandoValor = false;
      continue;
    }
    if (arg === "--") break;
    if (arg.startsWith("-")) {
      const igual = arg.indexOf("=");
      const nombre = igual === -1 ? arg : arg.slice(0, igual);
      if (nombre === "-l" || nombre === "--list") tieneList = true;
      if (GIT_TAG_LECTURA.has(arg)) continue;
      if (GIT_TAG_LECTURA_CON_VALOR.has(nombre)) {
        if (igual === -1) esperandoValor = true;
        continue;
      }
      return false;
    }
    // Un argumento posicional sin `-l`/`--list` crea una etiqueta (`git tag v1.0`).
    if (!tieneList) return false;
  }
  return true;
}

function esGitRemoteLectura(args: string[]): boolean {
  if (!args.length) return true;
  if (args.every((a) => a === "-v" || a === "--verbose" || a === "-h" || a === "--help")) return true;
  const sub = args.find((a) => !a.startsWith("-"));
  return sub === "show" || sub === "get-url";
}

function esGitConfigLectura(args: string[]): boolean {
  let vioLectura = false;
  for (const arg of args) {
    const nombre = arg.split("=")[0]!;
    if (GIT_CONFIG_ESCRITURA.has(nombre)) return false;
    if (
      nombre === "--get" || nombre === "--get-all" || nombre === "--get-regexp" ||
      nombre === "--get-urlmatch" || nombre === "--list" || nombre === "-l" ||
      nombre === "-h" || nombre === "--help"
    ) {
      vioLectura = true;
      continue;
    }
    if (arg.startsWith("-") && !GIT_CONFIG_LECTURA.has(nombre)) return false;
  }
  return vioLectura;
}

function comprobarNpm(argumentos: string[]): string | null {
  let i = 0;
  while (i < argumentos.length) {
    const arg = argumentos[i]!;
    if (arg === "--") return "npm";
    if (!arg.startsWith("-")) break;
    const igual = arg.indexOf("=");
    const nombre = igual === -1 ? arg : arg.slice(0, igual);
    if (NPM_BANDERAS_PELIGROSAS.has(nombre)) return `npm ${nombre}`;
    if (igual === -1 && NPM_BANDERAS_CON_VALOR.has(nombre)) {
      i += 2;
      continue;
    }
    i++;
  }
  if (i >= argumentos.length) return null;
  const sub = argumentos[i]!.toLowerCase();
  const resto = argumentos.slice(i + 1);

  if (NPM_SEGUROS.has(sub)) {
    // Tambien vigilar banderas peligrosas tras el subcomando (`npm test --script-shell=...`).
    for (const arg of resto) {
      if (arg === "--") break;
      const nombre = arg.split("=")[0]!;
      if (NPM_BANDERAS_PELIGROSAS.has(nombre)) return `npm ${nombre}`;
    }
    return null;
  }
  if (sub === "audit") {
    const subAudit = resto.find((a) => !a.startsWith("-"));
    return subAudit === "fix" ? "npm audit" : null;
  }
  if (sub === "config" || sub === "c") {
    const accion = resto.find((a) => !a.startsWith("-"));
    return accion === "get" || accion === "list" || accion === "ls" ? null : `npm ${sub}`;
  }
  // `npm version` sin argumentos solo imprime versiones; con argumento muta package.json y git.
  if (sub === "version") {
    const posicionales = resto.filter((a) => !a.startsWith("-"));
    return posicionales.length === 0 ? null : "npm version";
  }
  return `npm ${sub}`;
}

function comprobarPip(argumentos: string[]): string | null {
  let i = 0;
  while (i < argumentos.length) {
    const arg = argumentos[i]!;
    if (arg === "--") return "pip";
    if (!arg.startsWith("-")) break;
    const igual = arg.indexOf("=");
    const nombre = igual === -1 ? arg : arg.slice(0, igual);
    if (igual === -1 && PIP_BANDERAS_CON_VALOR.has(nombre)) {
      i += 2;
      continue;
    }
    i++;
  }
  if (i >= argumentos.length) return null;
  const sub = argumentos[i]!.toLowerCase();
  const resto = argumentos.slice(i + 1);

  if (PIP_SOLO_LECTURA.has(sub)) return null;
  if (sub === "config") {
    const accion = resto.find((a) => !a.startsWith("-"));
    return accion === "list" || accion === "get" || accion === "debug" ? null : "pip config";
  }
  if (sub === "cache") {
    const accion = resto.find((a) => !a.startsWith("-"));
    return accion === "dir" || accion === "info" || accion === "list" ? null : "pip cache";
  }
  return `pip ${sub}`;
}

function extraerPipDePython(argumentos: string[]): string[] | null {
  for (let i = 0; i < argumentos.length; i++) {
    const arg = argumentos[i]!;
    if (arg === "--") return null;
    if (arg === "-m") {
      const modulo = argumentos[i + 1];
      if (modulo === "pip" || modulo === "pip.__main__") return argumentos.slice(i + 2);
      return null;
    }
    if (arg.startsWith("-m") && arg.length > 2) {
      const modulo = arg.slice(2);
      if (modulo === "pip" || modulo === "pip.__main__") return argumentos.slice(i + 1);
      return null;
    }
    if (arg.startsWith("-") && !arg.startsWith("--") && arg.includes("c")) return null;
    if (PYTHON_CON_VALOR.has(arg)) {
      i++;
      continue;
    }
    if (!arg.startsWith("-")) return null;
  }
  return null;
}

/**
 * Si `programa` con esos `argumentos` requiere permiso explicito de la persona,
 * devuelve la clave a aprobar (ej. `"git push"`, `"npm install"`, `"pip install"`);
 * `null` si entra en la lista blanca silenciosa.
 */
export function subcomandoQuePidePermiso(programa: string, argumentos: string[]): string | null {
  if (programa === "git") return comprobarGit(argumentos);
  if (programa === "npm") return comprobarNpm(argumentos);
  if (programa === "pip") return comprobarPip(argumentos);
  if (PYTHON_INTERPRETES.has(programa)) {
    const dePip = extraerPipDePython(argumentos);
    if (dePip !== null) return comprobarPip(dePip);
  }
  return null;
}

/**
 * Si una linea con variables (`$SUB`) sobre un programa controlado puede ocultar el
 * subcomando antes de expandir. Conservador en `python`: solo si usa `-m` con variable
 * o `-m pip` con variable, para no molestar a `python $GUION`.
 */
export function subcomandoDinamicoConVariable(
  programa: string,
  palabras: Array<{ literal: string | null; tieneVariable: boolean }>,
): string | null {
  if (programa === "git" || programa === "npm" || programa === "pip") {
    return palabras.some((p) => p.tieneVariable) ? programa : null;
  }
  if (PYTHON_INTERPRETES.has(programa)) {
    for (let i = 0; i < palabras.length; i++) {
      const p = palabras[i]!;
      if (p.literal === "--") return null;
      if (p.literal === "-m") {
        const sig = palabras[i + 1];
        if (!sig) return null;
        if (sig.tieneVariable) return "pip";
        if (sig.literal === "pip" || sig.literal === "pip.__main__") {
          return palabras.slice(i + 2).some((x) => x.tieneVariable) ? "pip" : null;
        }
        return null;
      }
      if (p.literal !== null && p.literal.startsWith("-m") && p.literal.length > 2) {
        const mod = p.literal.slice(2);
        if (mod === "pip" || mod === "pip.__main__") {
          return palabras.slice(i + 1).some((x) => x.tieneVariable) ? "pip" : null;
        }
        return null;
      }
      if (p.tieneVariable) return null;
      if (p.literal !== null && !p.literal.startsWith("-")) return null;
    }
  }
  return null;
}
