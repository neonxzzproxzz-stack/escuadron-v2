/**
 * Lo que comparten las pruebas del piloto: un repo de git de usar y tirar, con
 * su `master`, y guiones de `node` que hacen de programas de mentira (Claude,
 * la bateria, vitest). Nada de esto toca el repo de verdad ni la carpeta de
 * datos del usuario.
 */

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll } from "vitest";

export interface RepoDePrueba {
  raiz: string;
  git(...args: string[]): string;
  escribir(ruta: string, texto: string): void;
  commit(mensaje: string): void;
  borrar(): void;
}

/** Un repo con un commit en `master`, usuario propio (el CI no tiene uno global) y sin firma. */
export function repoDePrueba(prefijo = "piloto-repo-"): RepoDePrueba {
  const base = mkdtempSync(path.join(tmpdir(), prefijo));
  const raiz = path.join(base, "repo");
  mkdirSync(raiz);
  const repo = enCarpeta(base, raiz);
  repo.git("init", "-q", "-b", "master");
  repo.git("config", "user.email", "prueba@ejemplo.invalid");
  repo.git("config", "user.name", "prueba");
  // Tambien para los `git` que lanza el piloto en este repo: sin avisos de CRLF en la salida.
  repo.git("config", "core.autocrlf", "false");
  repo.escribir(".gitignore", "node_modules/\n");
  repo.escribir("README.md", "repo de prueba\n");
  repo.git("add", ".");
  repo.git("commit", "-qm", "base");
  return repo;
}

/**
 * Lo mismo que `repoDePrueba`, mas lo que haga `preparar`, hecho UNA vez por
 * archivo de pruebas: cada prueba se lleva una copia de la carpeta, `.git`
 * incluido, sin lanzar git. Se llama al cargar el archivo (fuera de las
 * pruebas), donde registra su `beforeAll` y su `afterAll`.
 *
 * Cada orden de git es un proceso, y en un Windows cargado cada uno cuesta: el
 * repo de partida son 6 ordenes, y el del piloto entero, 8 [medido, 15-11,
 * Linux con un `git` que espera 0,7 s antes de cada orden: 5,6 s de cada prueba
 * eran esto, antes de que el piloto lanzara la primera suya]. La copia es el
 * mismo repo: los mismos commits, y lo que no esta en git (un `node_modules`)
 * tambien. El indice guarda las fechas de los archivos de la plantilla; git ve
 * que no casan y los vuelve a leer, y salen igual.
 */
export function repoDePlantilla(preparar: (repo: RepoDePrueba) => void = () => {}, prefijo = "piloto-repo-"): () => RepoDePrueba {
  let plantilla: RepoDePrueba | undefined;
  beforeAll(() => {
    plantilla = repoDePrueba(`${prefijo}plantilla-`);
    preparar(plantilla);
  });
  afterAll(() => plantilla?.borrar());
  return () => {
    if (!plantilla) throw new Error("repoDePlantilla se llama al cargar el archivo de pruebas, no dentro de una prueba");
    const base = mkdtempSync(path.join(tmpdir(), prefijo));
    const raiz = path.join(base, "repo");
    cpSync(plantilla.raiz, raiz, { recursive: true });
    return enCarpeta(base, raiz);
  };
}

/** El repo que vive en `raiz`, dentro de la carpeta temporal `base`, que es lo que se borra. */
function enCarpeta(base: string, raiz: string): RepoDePrueba {
  const git = (...args: string[]): string =>
    execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const escribir = (ruta: string, texto: string): void => {
    const completa = path.join(raiz, ruta);
    mkdirSync(path.dirname(completa), { recursive: true });
    writeFileSync(completa, texto);
  };
  return {
    raiz,
    git,
    escribir,
    commit: (mensaje) => {
      git("add", "-A");
      git("commit", "-qm", mensaje);
    },
    borrar: () => rmSync(base, { recursive: true, force: true }),
  };
}

/** Un guion de node en una carpeta temporal; devuelve su ruta. */
export function guion(carpeta: string, nombre: string, codigo: string): string {
  mkdirSync(carpeta, { recursive: true });
  const ruta = path.join(carpeta, nombre);
  writeFileSync(ruta, codigo);
  return ruta;
}
