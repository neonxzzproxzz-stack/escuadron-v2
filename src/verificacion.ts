/**
 * Verificacion de cierre estricta:
 *  1. Detecta archivos temporales/basura nuevos sin rastrear en `git status`
 *     al intentar cerrar (comparando contra una foto al inicio del turno para
 *     nunca culpar al agente de archivos que la persona ya tenia).
 *  2. Comprueba si una linea ejecutada en `correr` cumple con el comando
 *     `"verificar"` declarado por el proyecto en `escuadron.json` (ej. `npm test`).
 *
 * Seguridad:
 *  - Solo lanza `git` si hay `.git` subiendo por el arbol, siempre con
 *    `core.fsmonitor=false` y `entornoSinClaves()`, igual que `mapa.ts`.
 *  - `"verificar"` nunca se auto-ejecuta ni amplia permisos: solo recuerda
 *    correrlo por `correr` antes de cerrar.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { entornoSinClaves } from "./caja.js";
import { resolverEjecutable } from "./comando.js";
import { PLAZO_GIT_MS } from "./lectura.js";
import { reglaQueBloquea } from "./permisos.js";
import { ErrorDeShell, analizar, literal } from "./shell.js";

/** `ESCUADRON_SIN_VERIFICACION_GIT=1` apaga la comprobacion de basura en git al cerrar. */
export function verificacionGitApagada(): boolean {
  return process.env["ESCUADRON_SIN_VERIFICACION_GIT"] === "1";
}

function estaEnGit(raiz: string): boolean {
  let actual = path.resolve(raiz);
  for (;;) {
    if (existsSync(path.join(actual, ".git"))) return true;
    const padre = path.dirname(actual);
    if (padre === actual) return false;
    actual = padre;
  }
}

/**
 * Los archivos sin rastrear (`?? `) que ve `git status` en `raiz`, relativos
 * con `/`. Devuelve `null` fuera de un repositorio git, si `git` no esta,
 * si `plazoGitMs <= 0` o si esta apagado.
 */
export function sinRastrearEnGit(raiz: string, plazoGitMs = PLAZO_GIT_MS): Set<string> | null {
  if (verificacionGitApagada() || plazoGitMs <= 0 || !estaEnGit(raiz)) return null;
  const git = resolverEjecutable("git");
  if (!git) return null;
  const hecho = spawnSync(git, ["-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-uall", "-z"], {
    cwd: raiz,
    env: entornoSinClaves(),
    timeout: Number.isFinite(plazoGitMs) ? plazoGitMs : undefined,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 4 * 1024 * 1024,
  });
  if (hecho.error || hecho.status !== 0) return null;
  const resultado = new Set<string>();
  const entradas = hecho.stdout.toString("utf8").split("\0");
  for (const entrada of entradas) {
    if (!entrada.startsWith("?? ")) continue;
    const ruta = entrada.slice(3).replace(/\\/g, "/");
    if (ruta) resultado.add(ruta);
  }
  return resultado;
}

const EXTENSIONES_BASURA = new Set([
  ".tmp", ".temp", ".bak", ".orig", ".rej", ".swp", ".swo",
  ".log", ".out", ".pid", ".pyc", ".pyo", ".tsbuildinfo",
]);

const NOMBRES_BASURA = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

const CARPETAS_BASURA = new Set(["tmp", ".tmp", ".borrador", "__pycache__"]);

const PREFIJO_BASURA = /^(?:tmp_|temp_|debug_|scratch_|basura|repro_|prueba_rapida|test_tmp)/i;

/** Si una ruta relativa corresponde a un archivo temporal o basura de depuracion. */
export function esBasuraTemporal(ruta: string): boolean {
  const normalizada = ruta.replace(/\\/g, "/");
  const partes = normalizada.split("/").filter(Boolean);
  if (!partes.length) return false;
  if (partes.slice(0, -1).some((p) => CARPETAS_BASURA.has(p.toLowerCase()))) return true;
  const base = partes.at(-1)!;
  const baseMin = base.toLowerCase();
  if (NOMBRES_BASURA.has(baseMin)) return true;
  if (base.endsWith("~") || (base.startsWith("#") && base.endsWith("#"))) return true;
  const ext = path.extname(baseMin);
  if (EXTENSIONES_BASURA.has(ext)) return true;
  if (PREFIJO_BASURA.test(base)) return true;
  return false;
}

export interface HallazgoDeBasura {
  /** Archivos temporales/basura nuevos creados durante el turno. */
  basura: string[];
  /** Otros archivos sin rastrear creados por efecto secundario (p. ej. `correr`) fuera de `tocados`. */
  inesperadosDeCorrer: string[];
}

/**
 * Compara los archivos sin rastrear de ahora contra la foto inicial del turno.
 * Solo reporta archivos NUEVOS del turno: lo que el usuario ya tenia antes
 * nunca se senala.
 */
export function detectarBasuraAlCerrar(
  antes: ReadonlySet<string> | null,
  ahora: ReadonlySet<string> | null,
  tocados: readonly string[],
): HallazgoDeBasura {
  if (antes === null || ahora === null) return { basura: [], inesperadosDeCorrer: [] };
  const tocadosSet = new Set(tocados.map((t) => t.replace(/\\/g, "/")));
  const basura: string[] = [];
  const inesperadosDeCorrer: string[] = [];
  for (const ruta of [...ahora].sort()) {
    if (antes.has(ruta)) continue;
    if (esBasuraTemporal(ruta)) {
      basura.push(ruta);
    } else if (!tocadosSet.has(ruta)) {
      inesperadosDeCorrer.push(ruta);
    }
  }
  return { basura, inesperadosDeCorrer };
}

function normalizarEspacios(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * Comprueba si `ejecutado` (una linea de `correr` que acabo con codigo 0 y en
 * primer plano) ejecuto efectivamente el comando `requerido` declarado en
 * `escuadron.json`.
 *
 * Acepta coincidencia exacta (ignorando espacios extra), redirecciones/tuberias
 * sobre ese comando (`npm test 2>&1 | tail -20`) o encadenamiento (`npm run
 * tipos && npm test`), pero rechaza segundo plano (`&`), subconjuntos filtrados
 * (`npm test -- caja`) o comandos de otro tipo (`echo npm test`).
 */
export function comandoCumpleVerificacion(ejecutado: string, requerido: string): boolean {
  const reqNorm = normalizarEspacios(requerido);
  if (!reqNorm) return false;
  let lineasEjec;
  let lineasReq;
  try {
    lineasEjec = analizar(ejecutado);
    lineasReq = analizar(reqNorm);
  } catch (error) {
    if (error instanceof ErrorDeShell) return normalizarEspacios(ejecutado) === reqNorm;
    throw error;
  }
  // Comandos en segundo plano (`&`) no han demostrado nada todavia.
  const delante = lineasEjec.filter((c) => !c.fondo);
  if (!delante.length) return false;

  // Extrae los tokens literales de cada comando simple (sin redirecciones).
  const firmaComando = (palabras: ReadonlyArray<Parameters<typeof literal>[0]>): string | null => {
    const partes: string[] = [];
    for (const p of palabras) {
      const lit = literal(p);
      if (lit === null) return null;
      partes.push(lit);
    }
    return partes.join(" ");
  };

  // Si `requerido` es un unico comando simple (lo normal: `npm test`, `pytest`, `npm run todo`):
  const reqComandos = lineasReq.flatMap((c) => c.tuberias.flatMap((t) => t.comandos));
  if (reqComandos.length === 1) {
    const firmaReq = firmaComando(reqComandos[0]!.palabras);
    if (firmaReq !== null) {
      for (const cadena of delante) {
        for (const tuberia of cadena.tuberias) {
          for (const cmd of tuberia.comandos) {
            if (firmaComando(cmd.palabras) === firmaReq) return true;
          }
        }
      }
    }
  }

  // Fallback para `requerido` compuesto (ej. `npm run tipos && npm test`): coincidencia exacta normalizada.
  return normalizarEspacios(ejecutado) === reqNorm;
}

export function frenoSinVerificarProyecto(
  requerido: string,
  fallida: { comando: string; codigo: number } | null,
): string {
  const fallo =
    fallida !== null
      ? ` Lo ultimo que corriste (\`${fallida.comando.slice(0, 120)}\`) salio con codigo ${fallida.codigo}.`
      : "";
  return (
    `ERROR: todavia no. Este proyecto declara en \`escuadron.json\` el comando de verificacion ` +
    `\`${requerido}\`, y tras tus cambios aun no ha pasado con salida 0.${fallo} ` +
    `Correlo con \`correr\` antes de cerrar; si falla y no puedes arreglarlo, vuelve a cerrar explicando el fallo.`
  );
}

export function frenoPorBasuraGit(basura: string[]): string {
  const muestra = basura.slice(0, 8).join(", ") + (basura.length > 8 ? ` y ${basura.length - 8} mas` : "");
  return (
    `ERROR: todavia no. \`git status\` muestra archivo(s) temporal(es) o de depuracion nuevos sin limpiar: ` +
    `${muestra}. Si los creaste solo para probar o depurar, borralos con \`borrar\` antes de cerrar; ` +
    `si forman parte intencional del trabajo, vuelve a llamar a \`terminar\` explicando por que se quedan.`
  );
}

const TOPE_MANIFIESTO = 64 * 1024;
const SCRIPTS_SECUNDARIOS = ["todo", "typecheck", "tipos", "check"] as const;

function leerTextoSeguro(ruta: string): string | null {
  try {
    const st = statSync(ruta, { throwIfNoEntry: false });
    if (!st || !st.isFile() || st.size > TOPE_MANIFIESTO) return null;
    return readFileSync(ruta, "utf8");
  } catch {
    return null;
  }
}

/**
 * Detecta un comando de verificacion seguro desde `package.json` o `pyproject.toml`/
 * `pytest.ini` para proponerlo al modelo cuando el proyecto no declara `"verificar"`
 * en `escuadron.json`. Jamas se auto-ejecuta ni amplia permisos; si `deny` lo prohibe,
 * devuelve `null`.
 */
export function detectarVerificacionDelProyecto(raiz: string, deny: string[] = []): string | null {
  const permitido = (cmd: string): string | null =>
    reglaQueBloquea({ deny, ignorado: [], verificar: null }, "correr", { comando: cmd }) === null ? cmd : null;

  const pkgCrudo = leerTextoSeguro(path.join(raiz, "package.json"));
  if (pkgCrudo !== null) {
    try {
      const pkg = JSON.parse(pkgCrudo) as { scripts?: Record<string, unknown> };
      const scripts = pkg && typeof pkg === "object" && pkg.scripts && typeof pkg.scripts === "object" ? pkg.scripts : null;
      if (scripts !== null) {
        const testScript = typeof scripts["test"] === "string" ? scripts["test"].trim() : "";
        if (testScript && !/no test specified/i.test(testScript)) {
          return permitido("npm test");
        }
        for (const nombre of SCRIPTS_SECUNDARIOS) {
          const valor = scripts[nombre];
          if (typeof valor === "string" && valor.trim()) {
            return permitido(`npm run ${nombre}`);
          }
        }
      }
    } catch {
      /* JSON invalido: seguir buscando otros manifiestos */
    }
  }

  if (existsSync(path.join(raiz, "pytest.ini")) || existsSync(path.join(raiz, "conftest.py"))) {
    return permitido("pytest");
  }
  const pyCrudo = leerTextoSeguro(path.join(raiz, "pyproject.toml"));
  if (pyCrudo !== null && (/\[tool\.pytest\b/i.test(pyCrudo) || /\bpytest\b/i.test(pyCrudo))) {
    return permitido("pytest");
  }
  return null;
}
