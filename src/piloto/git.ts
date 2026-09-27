/**
 * Lo que el piloto le pide a git: leer lo aprobado, la copia aparte donde
 * trabaja Claude (un worktree) y el estado del repo antes y despues.
 *
 * **Claude nunca trabaja en la carpeta del usuario.** Trabaja en un worktree
 * con su propia rama, fuera del repo (en la carpeta de datos del piloto): el
 * `master` y el arbol de trabajo de la persona no se tocan, aunque esten a
 * medias. El worktree comparte el `.git`, asi que la rama queda en el repo de
 * verdad al acabar, y la copia se puede quitar.
 *
 * `node_modules` NO se instala en la copia: se enlaza con una union (junction)
 * al del repo, como en la receta de `CLAUDE.md`. Y la trampa de esa receta es
 * la razon de `quitarCopia`: **el enlace se quita ANTES que el worktree**, o el
 * borrado puede entrar por el y llevarse el `node_modules` de verdad.
 *
 * **Y git no tiene que ver el enlace** (`excluirDeLasCopias`). [medido, CI run 30,
 * 27-09-2026] Fuera de Windows es un symlink, y para git un symlink es un
 * archivo: el `node_modules/` del `.gitignore` (con barra) solo ignora
 * carpetas. El `git add -A` de Claude lo commiteaba en su rama, y al quitar el
 * enlace la copia quedaba "modificada": `git worktree remove` se negaba y la
 * tarea salia NO PASA. En Windows la union es una carpeta para git y no se veia.
 */

import { appendFileSync, lstatSync, mkdirSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";

import { lanzar, programa, type Hecho } from "./proceso.js";

const PLAZO_GIT = 120_000;

export class ErrorDeGit extends Error {}

/** `git <args>` en esa carpeta. Lanza si no sale con 0, con lo que dijo git. */
export async function git(carpeta: string, args: string[], entorno: NodeJS.ProcessEnv = process.env): Promise<string> {
  const hecho = await gitCrudo(carpeta, args, entorno);
  if (hecho.codigo !== 0) {
    throw new ErrorDeGit(`git ${args.join(" ")} fallo (${hecho.errorAlLanzar ?? `codigo ${hecho.codigo}`}): ${(hecho.stderr || hecho.stdout).trim().slice(0, 600)}`);
  }
  return hecho.stdout;
}

/** Como `git`, pero sin lanzar: para los que miran el codigo de salida. */
export async function gitCrudo(carpeta: string, args: string[], entorno: NodeJS.ProcessEnv = process.env): Promise<Hecho> {
  const lanzamiento = programa("git");
  if (!lanzamiento) throw new ErrorDeGit("git no esta en el PATH");
  // Sin rutas entrecomilladas ni con escapes: una tilde en un nombre sale tal cual.
  return lanzar({
    programa: lanzamiento.programa,
    argumentos: [...lanzamiento.previos, "-c", "core.quotePath=false", ...args],
    carpeta,
    entorno: { ...entorno, GIT_TERMINAL_PROMPT: "0" },
    plazoMs: PLAZO_GIT,
  });
}

/** El commit al que apunta algo (una rama, `HEAD`), entero. */
export async function commitDe(repo: string, referencia: string): Promise<string> {
  return (await git(repo, ["rev-parse", "--verify", `${referencia}^{commit}`])).trim();
}

/** La raiz del repo que contiene esa carpeta. */
export async function raizDelRepo(carpeta: string): Promise<string> {
  return path.resolve((await git(carpeta, ["rev-parse", "--show-toplevel"])).trim());
}

/** Un archivo tal como esta en ese commit, o null si no esta ahi. */
export async function archivoEn(repo: string, commit: string, ruta: string): Promise<string | null> {
  const hecho = await gitCrudo(repo, ["show", `${commit}:${ruta}`]);
  return hecho.codigo === 0 ? hecho.stdout : null;
}

/** Los nombres (sin carpeta) de lo que hay en una carpeta de ese commit. */
export async function listarEn(repo: string, commit: string, carpeta: string): Promise<string[]> {
  const hecho = await gitCrudo(repo, ["ls-tree", "--name-only", `${commit}:${carpeta}`]);
  if (hecho.codigo !== 0) return [];
  return hecho.stdout.split(/\r?\n/).filter(Boolean);
}

/**
 * Lo que tiene que seguir igual despues de la corrida, fuera de su rama.
 * Si cambia, Claude se salio de su rama, y el informe lo dice arriba.
 */
export interface Huella {
  /** El commit de la rama base (`master`). */
  base: string;
  /** Los stash, en texto: `git stash` es COMUN a todos los worktrees del repo. */
  stash: string;
  /** Todas las ramas y su commit, menos la del piloto. */
  ramas: string;
}

export async function huella(repo: string, base: string, ramaPropia: string): Promise<Huella> {
  const ramas = (await git(repo, ["for-each-ref", "--format=%(refname) %(objectname)", "refs/heads", "refs/remotes"]))
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith(`refs/heads/${ramaPropia} `))
    .join("\n");
  return {
    base: await commitDe(repo, base),
    stash: (await git(repo, ["stash", "list", "--format=%H %gs"])).trim(),
    ramas,
  };
}

export function diferenciasDeHuella(antes: Huella, despues: Huella): string[] {
  const d: string[] = [];
  if (antes.base !== despues.base) d.push(`la rama base se movio: ${antes.base.slice(0, 8)} -> ${despues.base.slice(0, 8)}`);
  if (antes.stash !== despues.stash) d.push("la lista de stash cambio (el stash es comun a todo el repo)");
  if (antes.ramas !== despues.ramas) d.push("cambio otra rama o un remoto, fuera de la del piloto");
  return d;
}

// ── la copia aparte ─────────────────────────────────────────────────────────

export interface Copia {
  carpeta: string;
  rama: string | null;
  /** El enlace a `node_modules`, si se puso. */
  enlace: string | null;
}

/**
 * Crea la copia: `git worktree add` de `base`, en una rama nueva (o suelta, sin
 * rama, si `rama` es null: la del juez para correr las pruebas nuevas contra el
 * codigo viejo), y enlaza `node_modules`.
 */
export async function crearCopia(repo: string, base: string, carpeta: string, rama: string | null): Promise<Copia> {
  const args = rama ? ["worktree", "add", "-b", rama, carpeta, base] : ["worktree", "add", "--detach", carpeta, base];
  await git(repo, args);
  // Antes de crear el enlace y el borrador: git no los ve en ningun momento.
  await excluirDeLasCopias(repo);
  const copia: Copia = { carpeta, rama, enlace: null };
  mkdirSync(path.join(carpeta, BORRADOR));
  const modulos = path.join(repo, "node_modules");
  try {
    if (lstatSync(modulos).isDirectory()) {
      const enlace = path.join(carpeta, "node_modules");
      // `junction` en Windows no pide permisos de administrador; fuera, es un symlink normal.
      symlinkSync(modulos, enlace, "junction");
      copia.enlace = enlace;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return copia;
}

/**
 * Donde Claude guarda la salida de sus comandos, dentro de la copia (el
 * encargo se lo dice). [medido, 27-09-2026, las dos tareas de verdad] 2 de las
 * 4 ordenes negadas la escribian fuera (`> /tmp/rojo.txt`, `> ../x.log`):
 * Claude Code lo trata como editar un archivo de fuera de su carpeta, y sin
 * nadie que conteste se niega. Git no lo ve y se va con la copia.
 */
export const BORRADOR = ".borrador";

/** `/node_modules` sin barra: casa con un archivo, un symlink o una carpeta. */
const EXCLUSIONES = ["/node_modules", `/${BORRADOR}/`];

/**
 * Que git no vea el enlace ni el borrador en ninguna copia: una linea cada uno
 * en `info/exclude` del repo. Ese archivo es comun a todos los worktrees y no
 * se versiona: no cambia la rama de nadie, y en la carpeta de la persona no
 * cambia nada (su `node_modules` ya lo ignora el `.gitignore`, y alli no hay
 * borrador). Solo las que falten, al final de lo que hubiera.
 */
async function excluirDeLasCopias(repo: string): Promise<void> {
  const comun = path.resolve(repo, (await git(repo, ["rev-parse", "--git-common-dir"])).trim());
  const archivo = path.join(comun, "info", "exclude");
  let actual = "";
  try {
    actual = readFileSync(archivo, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const lineas = actual.split(/\r?\n/);
  const faltan = EXCLUSIONES.filter((e) => !lineas.includes(e));
  if (!faltan.length) return;
  mkdirSync(path.dirname(archivo), { recursive: true });
  const salto = actual && !actual.endsWith("\n") ? "\n" : "";
  appendFileSync(archivo, `${salto}# las copias del piloto de escuadron\n${faltan.join("\n")}\n`);
}

/**
 * Quita el enlace a `node_modules` SIN seguirlo. Solo si de verdad es un
 * enlace: si alguien lo cambio por una carpeta de verdad, no se toca y se dice.
 */
export function quitarEnlace(enlace: string): void {
  let info;
  try {
    info = lstatSync(enlace);
  } catch {
    return; // ya no esta
  }
  if (!info.isSymbolicLink()) {
    throw new ErrorDeGit(`${enlace} ya no es un enlace sino una carpeta de verdad: no la borro.`);
  }
  // En Windows una union se quita como carpeta vacia; fuera, como archivo. Ninguna de las dos entra.
  if (process.platform === "win32") rmdirSync(enlace);
  else unlinkSync(enlace);
}

/**
 * Quita la copia si esta limpia. La rama se queda (es el trabajo). Si Claude
 * dejo cambios sin commit, NO se quita: se devuelve por que, y la copia queda
 * para que la persona los vea. Sin `--force` nunca, salvo `desechable`: la del
 * juez, que se ensucia a proposito.
 */
export async function quitarCopia(repo: string, copia: Copia, desechable = false): Promise<string | null> {
  if (!desechable) {
    // El enlace y el borrador no salen: los excluye `excluirDeLasCopias`.
    const sucio = (await git(copia.carpeta, ["status", "--porcelain", "--untracked-files=all"]))
      .split(/\r?\n/)
      .filter(Boolean);
    if (sucio.length) return `quedaron ${sucio.length} cambio(s) sin commit en ${copia.carpeta}; no la quito`;
  }
  if (copia.enlace) quitarEnlace(copia.enlace);
  await git(repo, ["worktree", "remove", ...(desechable ? ["--force"] : []), copia.carpeta]);
  return null;
}
