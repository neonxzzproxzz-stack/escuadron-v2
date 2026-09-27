/**
 * Lo que comparten las pruebas del piloto: un repo de git de usar y tirar, con
 * su `master`, y guiones de `node` que hacen de programas de mentira (Claude,
 * la bateria, vitest). Nada de esto toca el repo de verdad ni la carpeta de
 * datos del usuario.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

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
  const git = (...args: string[]): string =>
    execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { cwd: raiz, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const escribir = (ruta: string, texto: string): void => {
    const completa = path.join(raiz, ruta);
    mkdirSync(path.dirname(completa), { recursive: true });
    writeFileSync(completa, texto);
  };
  git("init", "-q", "-b", "master");
  git("config", "user.email", "prueba@ejemplo.invalid");
  git("config", "user.name", "prueba");
  // Tambien para los `git` que lanza el piloto en este repo: sin avisos de CRLF en la salida.
  git("config", "core.autocrlf", "false");
  escribir(".gitignore", "node_modules/\n");
  escribir("README.md", "repo de prueba\n");
  git("add", ".");
  git("commit", "-qm", "base");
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
