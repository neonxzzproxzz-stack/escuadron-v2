/**
 * La copia aparte donde trabaja Claude, y lo que el piloto lee de git.
 *
 * La prueba que mas importa es la del enlace a `node_modules`: la receta de
 * `CLAUDE.md` avisa de que quitar el worktree con el enlace dentro puede
 * llevarse el `node_modules` de verdad. Aqui se comprueba que el de verdad
 * sigue entero despues.
 */

import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { archivoEn, commitDe, crearCopia, diferenciasDeHuella, git, huella, quitarCopia, quitarEnlace } from "../src/piloto/git.js";
import { leerEncargo, leerTarea, listarTareas, rellenarEncargo } from "../src/piloto/tareas.js";
import { repoDePlantilla, type RepoDePrueba } from "./piloto-ayuda.js";

/**
 * [medido, 27-09-2026] Con la bateria entera y ~300 MB libres, las de git de
 * aqui se caian por tiempo (el `beforeEach` pasaba de 10 s, y alguna prueba
 * de 5 s); solas, en verde. Como en `puntos.test.ts`: el plazo nunca fue lo
 * que se prueba, solo se le da a git el tiempo que necesita en este equipo.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

let repo: RepoDePrueba;
// Hecho una vez y copiado en cada prueba (ver `repoDePlantilla`): lo que se prueba son las ordenes del piloto.
const conModulos = repoDePlantilla((r) => {
  mkdirSync(path.join(r.raiz, "node_modules", "paquete"), { recursive: true });
  writeFileSync(path.join(r.raiz, "node_modules", "paquete", "index.js"), "module.exports = 1;\n");
});
beforeEach(() => {
  repo = conModulos();
});
afterEach(() => repo.borrar());

describe("la copia aparte", () => {
  it("crea la rama desde la base, enlaza node_modules, y al quitarla el node_modules de verdad sigue entero", async () => {
    const base = await commitDe(repo.raiz, "master");
    const destino = path.join(path.dirname(repo.raiz), "copia");
    const copia = await crearCopia(repo.raiz, base, destino, "piloto/prueba");

    expect(await commitDe(repo.raiz, "piloto/prueba")).toBe(base);
    expect(readFileSync(path.join(destino, "node_modules", "paquete", "index.js"), "utf8")).toContain("module.exports");
    expect(copia.enlace).toBe(path.join(destino, "node_modules"));

    expect(await quitarCopia(repo.raiz, copia)).toBeNull();
    expect(existsSync(destino)).toBe(false);
    expect(readFileSync(path.join(repo.raiz, "node_modules", "paquete", "index.js"), "utf8")).toContain("module.exports");
    // La rama es el trabajo: se queda.
    expect(await commitDe(repo.raiz, "piloto/prueba")).toBe(base);
  });

  it("con cambios sin commit NO se quita, y dice por que", async () => {
    const copia = await crearCopia(repo.raiz, "master", path.join(path.dirname(repo.raiz), "copia"), "piloto/sucia");
    writeFileSync(path.join(copia.carpeta, "a-medias.txt"), "sin commit\n");
    expect(await quitarCopia(repo.raiz, copia)).toMatch(/1 cambio\(s\) sin commit/);
    expect(existsSync(path.join(copia.carpeta, "a-medias.txt"))).toBe(true);
    expect(existsSync(path.join(repo.raiz, "node_modules", "paquete", "index.js"))).toBe(true);
  });

  it("la desechable (la del juez) se quita aunque este sucia, sin llevarse node_modules", async () => {
    const copia = await crearCopia(repo.raiz, "master", path.join(path.dirname(repo.raiz), "viejo"), null);
    writeFileSync(path.join(copia.carpeta, "ensuciada.txt"), "x\n");
    expect(await quitarCopia(repo.raiz, copia, true)).toBeNull();
    expect(existsSync(copia.carpeta)).toBe(false);
    expect(existsSync(path.join(repo.raiz, "node_modules", "paquete", "index.js"))).toBe(true);
  });

  it("git no ve el enlace aunque el .gitignore no lo cubra: ni un `git add -A` lo mete en la rama", async () => {
    // [medido, CI run 30, 27-09-2026] En Linux el enlace es un symlink, y para
    // git un symlink es un archivo: `node_modules/` (con barra) solo ignora
    // carpetas. El `git add -A` de Claude lo commiteaba; al quitar el enlace, la
    // copia quedaba "modificada", `git worktree remove` se negaba y la tarea
    // salia NO PASA. En Windows la union es una carpeta para git y no se veia.
    // Sin `.gitignore` se ve en los dos sistemas.
    repo.git("rm", "-q", ".gitignore");
    repo.git("commit", "-qm", "sin gitignore");
    const destino = path.join(path.dirname(repo.raiz), "copia");
    const copia = await crearCopia(repo.raiz, "master", destino, "piloto/add");

    expect(await git(destino, ["status", "--porcelain", "--untracked-files=all"])).toBe("");
    writeFileSync(path.join(destino, "arreglo.txt"), "hecho\n");
    await git(destino, ["add", "-A"]);
    await git(destino, ["-c", "commit.gpgsign=false", "commit", "-qm", "arreglo"]);
    expect(repo.git("ls-tree", "-r", "--name-only", "piloto/add")).not.toMatch(/node_modules/);

    expect(await quitarCopia(repo.raiz, copia)).toBeNull();
    expect(existsSync(destino)).toBe(false);
    expect(existsSync(path.join(repo.raiz, "node_modules", "paquete", "index.js"))).toBe(true);
  });

  it("la exclusion del enlace va una sola vez y no pisa lo que la persona tenia en info/exclude", async () => {
    const exclude = path.join(repo.raiz, ".git", "info", "exclude");
    mkdirSync(path.dirname(exclude), { recursive: true });
    writeFileSync(exclude, "# de la persona\n*.log");
    await crearCopia(repo.raiz, "master", path.join(path.dirname(repo.raiz), "una"), "piloto/una");
    await crearCopia(repo.raiz, "master", path.join(path.dirname(repo.raiz), "otra"), null);

    const texto = readFileSync(exclude, "utf8");
    expect(texto.startsWith("# de la persona\n*.log\n")).toBe(true);
    expect(texto.split(/\r?\n/).filter((l) => l === "/node_modules")).toHaveLength(1);
    expect(texto.split(/\r?\n/).filter((l) => l === "/.borrador/")).toHaveLength(1);
  });

  it("la copia trae un borrador donde Claude guarda salidas: git no lo ve y se va con la copia", async () => {
    // [medido, 27-09-2026, las dos tareas de verdad] 2 de las 4 ordenes negadas
    // escribian su salida fuera de la copia (`> /tmp/rojo.txt`, `> ../x.log`):
    // Claude Code lo trata como editar un archivo de fuera, y sin nadie que
    // conteste se niega. Dentro de la copia se deja, pero ensuciaba la rama.
    const destino = path.join(path.dirname(repo.raiz), "copia");
    const copia = await crearCopia(repo.raiz, "master", destino, "piloto/borrador");
    expect(existsSync(path.join(destino, ".borrador"))).toBe(true);
    writeFileSync(path.join(destino, ".borrador", "rojo.log"), "FAIL\n");

    expect(await git(destino, ["status", "--porcelain", "--untracked-files=all"])).toBe("");
    expect(await quitarCopia(repo.raiz, copia)).toBeNull();
    expect(existsSync(destino)).toBe(false);
  });

  it("si el enlace se cambio por una carpeta de verdad, no se borra", () => {
    const carpeta = path.join(path.dirname(repo.raiz), "no-es-enlace");
    mkdirSync(path.join(carpeta, "dentro"), { recursive: true });
    expect(() => quitarEnlace(carpeta)).toThrow(/no la borro/);
    expect(existsSync(path.join(carpeta, "dentro"))).toBe(true);
    // Y un enlace de verdad si se quita, sin tocar a donde apunta.
    const enlace = path.join(path.dirname(repo.raiz), "enlace");
    symlinkSync(carpeta, enlace, "junction");
    quitarEnlace(enlace);
    expect(existsSync(enlace)).toBe(false);
    expect(existsSync(path.join(carpeta, "dentro"))).toBe(true);
  });
});

describe("la huella de lo que no es de su rama", () => {
  it("ve que se movio la base, que cambio el stash y que aparecio otra rama; la propia no cuenta", async () => {
    const antes = await huella(repo.raiz, "master", "piloto/mia");
    repo.git("branch", "piloto/mia");
    repo.escribir("README.md", "cambio en el arbol\n");
    repo.git("stash", "push", "-q", "-m", "de otro");
    expect(diferenciasDeHuella(antes, await huella(repo.raiz, "master", "piloto/mia"))).toEqual([
      "la lista de stash cambio (el stash es comun a todo el repo)",
    ]);
    repo.git("stash", "drop", "-q");
    repo.escribir("otro.txt", "x\n");
    repo.commit("en master");
    repo.git("branch", "otra");
    const d = diferenciasDeHuella(antes, await huella(repo.raiz, "master", "piloto/mia"));
    expect(d).toEqual([expect.stringContaining("la rama base se movio"), "cambio otra rama o un remoto, fuera de la del piloto"]);
  });
});

describe("las tareas aprobadas", () => {
  it("solo corre lo commiteado en la base: un archivo en el disco sin commit no existe", async () => {
    repo.escribir("piloto/tareas/aprobada.md", "# Una aprobada\n\nHaz X.\n");
    repo.escribir("piloto/encargo.md", "Rama {{rama}} desde {{base}}.\n\n{{tarea}}\n");
    repo.commit("tareas");
    repo.escribir("piloto/tareas/sin-commit.md", "# Nadie la vio\n");
    const base = await commitDe(repo.raiz, "master");

    expect(await listarTareas(repo.raiz, base)).toEqual(["aprobada"]);
    expect(await leerTarea(repo.raiz, base, "aprobada")).toEqual({ id: "aprobada", titulo: "Una aprobada", texto: "# Una aprobada\n\nHaz X." });
    expect(await leerTarea(repo.raiz, base, "sin-commit")).toEqual({ error: expect.stringContaining("solo corre las aprobadas") });
    expect(await leerEncargo(repo.raiz, base)).toContain("{{rama}}");
  });

  it("un id con ruta no se limpia: se rechaza", async () => {
    const base = await commitDe(repo.raiz, "master");
    for (const id of ["../README", "a/b", "Mayus", "", "x".repeat(49)]) {
      expect(await leerTarea(repo.raiz, base, id), id).toEqual({ error: expect.stringContaining("no es un id de tarea") });
    }
  });

  it("un archivo que no esta en ese commit es null, no un error", async () => {
    expect(await archivoEn(repo.raiz, "master", "no/existe.md")).toBeNull();
  });
});

describe("el encargo", () => {
  const huecos = { rama: "piloto/x", base: "master", tarea: "Arregla $& y {{rama}}" };

  it("rellena cada hueco, y lo que trae la tarea no se vuelve a rellenar", () => {
    expect(rellenarEncargo("En {{rama}} desde {{base}}:\n{{tarea}}", huecos)).toBe("En piloto/x desde master:\nArregla $& y {{rama}}");
  });

  it("un hueco que no existe o uno que sobra es un error: no llega a Claude a medias", () => {
    expect(rellenarEncargo("{{rama}} {{base}} {{tarea}} {{otro}}", huecos)).toEqual({ error: expect.stringContaining("otro") });
    expect(rellenarEncargo("{{rama}} {{tarea}}", huecos)).toEqual({ error: expect.stringContaining("no usa los huecos: base") });
  });
});
