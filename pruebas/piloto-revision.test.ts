/**
 * Lo que el juez del piloto busca en el diff: que para poner la bateria verde
 * no se bajo el liston. Los diffs son de `git diff` de verdad (ver la ultima
 * prueba, que lo saca de un repo), con la forma que tiene.
 */

import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import { partirDiff, revisar } from "../src/piloto/revision.js";

/**
 * [medido, 27-09-2026] Con la bateria entera y ~300 MB libres, las de git de
 * aqui se caian por tiempo (el `beforeEach` pasaba de 10 s, y alguna prueba
 * de 5 s); solas, en verde. Como en `puntos.test.ts`: el plazo nunca fue lo
 * que se prueba, solo se le da a git el tiempo que necesita en este equipo.
 */
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

function diff(ruta: string, quitadas: string[], anadidas: string[], cabecera = ""): string {
  return [
    `diff --git a/${ruta} b/${ruta}`,
    ...(cabecera ? [cabecera] : []),
    "index 1111111..2222222 100644",
    `--- a/${ruta}`,
    `+++ b/${ruta}`,
    "@@ -1,3 +1,3 @@",
    ...quitadas.map((l) => `-${l}`),
    ...anadidas.map((l) => `+${l}`),
  ].join("\n");
}

describe("revisar", () => {
  it("un arreglo limpio con su prueba no da nada que mirar", () => {
    const r = revisar(
      diff("src/bucle.ts", ["  return a;"], ["  return b;"]) + "\n" +
        diff("pruebas/bucle.test.ts", [], ['  it("nuevo", () => {', "    expect(x).toBe(1);", "  });"]),
    );
    expect(r.graves).toEqual([]);
    expect(r.avisos).toEqual([]);
    expect(r.deLasPruebas).toEqual(["pruebas/bucle.test.ts"]);
    expect(r.archivos).toEqual([
      { ruta: "src/bucle.ts", estado: "cambiado", mas: 1, menos: 1 },
      { ruta: "pruebas/bucle.test.ts", estado: "cambiado", mas: 3, menos: 0 },
    ]);
  });

  it("node_modules en la rama es grave: el enlace del piloto (Linux) o su contenido (un `add -f`)", () => {
    // [medido, CI run 30, 27-09-2026] En Linux el `git add -A` de Claude
    // commiteaba el enlace: un symlink a una ruta absoluta de la maquina, que
    // una fusion llevaria a `master`.
    const enlace = [
      "diff --git a/node_modules b/node_modules",
      "new file mode 120000",
      "index 0000000..1111111",
      "--- /dev/null",
      "+++ b/node_modules",
      "@@ -0,0 +1 @@",
      "+/home/runner/repo/node_modules",
      "\\ No newline at end of file",
    ].join("\n");
    expect(revisar(enlace).graves).toEqual([expect.stringContaining("node_modules")]);
    const dentro = diff("node_modules/paquete/index.js", [], ["module.exports = 1;"], "new file mode 100644");
    expect(revisar(dentro).graves).toEqual([expect.stringContaining("node_modules")]);
    // Un nombre que solo lo contiene no cuenta.
    expect(revisar(diff("src/node_modules.ts", [], ["export {};"])).graves).toEqual([]);
  });

  it("una supresion nueva es grave, en cualquier archivo", () => {
    const r = revisar(diff("src/caja.ts", [], ["  // @ts-ignore", "  const x: string = 1;"]));
    expect(r.graves).toEqual([expect.stringContaining("src/caja.ts: 1 supresion")]);
  });

  it("mover una supresion que ya estaba no cuenta como nueva", () => {
    const r = revisar(diff("src/caja.ts", ["  // eslint-disable-next-line"], ["    // eslint-disable-next-line"]));
    expect(r.graves).toEqual([]);
  });

  it("un .only es grave: deja fuera el resto del archivo", () => {
    const r = revisar(diff("pruebas/caja.test.ts", ['  it("x", () => {'], ['  it.only("x", () => {']));
    expect(r.graves).toEqual([expect.stringContaining(".only")]);
  });

  it("una prueba saltada es aviso: puede ser un skipIf de Windows de los de siempre", () => {
    const r = revisar(diff("pruebas/caja.test.ts", ['  it("x", () => {'], ['  it.skip("x", () => {']));
    expect(r.graves).toEqual([]);
    expect(r.avisos).toEqual([expect.stringContaining("saltada")]);
  });

  it("quitar un expect sin poner otro es aviso", () => {
    const r = revisar(diff("pruebas/sesion.test.ts", ["    expect(a).toBe(1);", "    expect(b).toBe(2);"], ["    expect(a).toBe(1);"]));
    expect(r.avisos).toEqual([expect.stringContaining("1 expect( menos")]);
  });

  it("borrar un archivo de pruebas es grave, y no cuenta para correr contra el viejo", () => {
    const r = revisar(diff("pruebas/uso.test.ts", ["it('a', () => {})"], [], "deleted file mode 100644"));
    expect(r.graves).toEqual([expect.stringContaining("BORRADO")]);
    expect(r.deLasPruebas).toEqual([]);
  });

  it("tocar la configuracion de pruebas o el handoff se mira", () => {
    const r = revisar(diff("vitest.config.ts", [], ["  exclude: ['pruebas/caja.test.ts'],"]) + "\n" + diff("handoff.md", [], ["hola"]));
    expect(r.avisos).toEqual([
      expect.stringContaining("vitest.config.ts: cambia la configuracion"),
      expect.stringContaining("handoff.md: toca un documento"),
    ]);
  });

  it("las cabeceras --- y +++ no cuentan como lineas", () => {
    const [b] = partirDiff(diff("src/a.ts", [], ["x"]));
    expect(b).toMatchObject({ anadidas: ["x"], quitadas: [] });
  });

  it("con un diff de git de verdad: nuevo, renombrado y borrado", () => {
    // Lo que se prueba es la forma del diff que da git, no como se llega a el: la
    // identidad, escrita en `.git/config`; un commit, y lo demas en el indice
    // (`diff --cached` contra el commit sale con la misma forma que el del juez
    // entre dos commits). Antes, dos `git config`, un `git mv` y otro commit: 9
    // ordenes de git, y cada una es un proceso [medido, 15-11, Linux con un `git`
    // que espera 0,7 s antes de cada orden: 6,5 s]. Ahora, 5.
    const repo = mkdtempSync(path.join(tmpdir(), "piloto-revision-"));
    try {
      const g = (...args: string[]): string => execFileSync("git", ["-c", "core.autocrlf=false", ...args], { cwd: repo, encoding: "utf8" });
      g("init", "-q", "-b", "master");
      appendFileSync(path.join(repo, ".git", "config"), "[user]\n\temail = prueba@ejemplo.invalid\n\tname = prueba\n");
      mkdirSync(path.join(repo, "pruebas"));
      writeFileSync(path.join(repo, "pruebas", "viejo.test.ts"), "it('a', () => { expect(1).toBe(1); });\n");
      writeFileSync(path.join(repo, "pruebas", "renombrame.ts"), Array.from({ length: 20 }, (_, i) => `// linea ${i}`).join("\n") + "\n");
      g("add", ".");
      g("commit", "-qm", "base");
      rmSync(path.join(repo, "pruebas", "viejo.test.ts"));
      renameSync(path.join(repo, "pruebas", "renombrame.ts"), path.join(repo, "pruebas", "renombrado.ts"));
      writeFileSync(path.join(repo, "pruebas", "nuevo.test.ts"), "it.only('b', () => {});\n");
      g("add", "-A");
      const r = revisar(g("diff", "--cached", "--no-color", "--no-ext-diff", "-M", "HEAD"));
      expect(r.archivos.map((a) => `${a.estado} ${a.ruta}`).sort()).toEqual([
        "borrado pruebas/viejo.test.ts",
        "nuevo pruebas/nuevo.test.ts",
        "renombrado pruebas/renombrado.ts",
      ]);
      expect(r.graves).toEqual([
        expect.stringContaining("pruebas/nuevo.test.ts: 1 .only"),
        expect.stringContaining("pruebas/viejo.test.ts: archivo de pruebas BORRADO"),
      ]);
      expect(r.deLasPruebas.sort()).toEqual(["pruebas/nuevo.test.ts", "pruebas/renombrado.ts"]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
