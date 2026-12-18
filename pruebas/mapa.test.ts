import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { Conversacion } from "../src/bucle.js";
import { Caja } from "../src/caja.js";
import { TOPE_MAPA, leerMapa, mapaApagado, mapaParaElSistema } from "../src/mapa.js";
import { ModeloDeMentira, contesta } from "./banco.js";

const temporales: string[] = [];

function carpetaTemporal(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "escuadron-mapa-"));
  temporales.push(dir);
  return dir;
}

function escribir(raiz: string, relativa: string, contenido = "x\n"): void {
  const destino = path.join(raiz, relativa);
  mkdirSync(path.dirname(destino), { recursive: true });
  writeFileSync(destino, contenido, "utf8");
}

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", args, {
    cwd,
    stdio: "ignore",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Prueba",
      GIT_AUTHOR_EMAIL: "prueba@local",
      GIT_COMMITTER_NAME: "Prueba",
      GIT_COMMITTER_EMAIL: "prueba@local",
    },
  });
}

afterEach(() => {
  while (temporales.length) rmSync(temporales.pop()!, { recursive: true, force: true });
});

describe("mapa del proyecto al empezar el turno", () => {
  it("en una carpeta vacia sin git no mete nada al sistema", () => {
    const dir = carpetaTemporal();
    const mapa = leerMapa(dir);
    expect(mapa.texto).toBe("");
    expect(mapa.archivos).toBe(0);
    expect(mapa.rama).toBeNull();
    expect(mapaParaElSistema(mapa)).toBe("");
  });

  it("en un proyecto pequeno lista los archivos relevantes e ignora basura y binarios", () => {
    const dir = carpetaTemporal();
    escribir(dir, "package.json", '{"name":"app"}\n');
    escribir(dir, "src/index.ts", "export const x = 1;\n");
    escribir(dir, "src/util.ts", "export const y = 2;\n");
    escribir(dir, "node_modules/paquete/index.js", "module.exports = 1;\n");
    escribir(dir, ".claude/worktrees/copia/index.ts", "copia\n");
    escribir(dir, "logo.png", "binario");

    const mapa = leerMapa(dir);
    expect(mapa.archivos).toBe(3);
    expect(mapa.recortado).toBe(false);
    expect(mapa.texto).toContain("package.json");
    expect(mapa.texto).toContain("src/index.ts");
    expect(mapa.texto).toContain("src/util.ts");
    expect(mapa.texto).not.toContain("node_modules");
    expect(mapa.texto).not.toContain(".claude");
    expect(mapa.texto).not.toContain("logo.png");
  });

  it("en un proyecto grande agrupa por carpetas y respeta TOPE_MAPA", () => {
    const dir = carpetaTemporal();
    escribir(dir, "package.json", "{}\n");
    for (let d = 0; d < 25; d++) {
      for (let f = 0; f < 5; f++) {
        escribir(dir, `modulo_${String(d).padStart(2, "0")}/archivo_largo_${f}.ts`, "export const a = 1;\n");
      }
    }

    const mapa = leerMapa(dir);
    expect(mapa.archivos).toBe(126);
    expect(mapa.texto).toContain("package.json");
    expect(mapa.texto).toContain("modulo_00/");
    expect(mapa.texto).toContain("(5 archivos)");
    expect(mapa.texto.length).toBeLessThanOrEqual(TOPE_MAPA + 120);
  });

  it("en un repositorio de git incluye la rama y los archivos modificados o sin seguimiento", () => {
    const dir = carpetaTemporal();
    git(dir, "init", "-b", "principal");
    escribir(dir, "src/app.ts", "export const a = 1;\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "inicial");

    const limpio = leerMapa(dir, Infinity);
    expect(limpio.rama).toBe("principal");
    expect(limpio.texto).toContain("Git: principal (limpio)");

    // Modificar uno y crear otro sin seguimiento.
    escribir(dir, "src/app.ts", "export const a = 2;\n");
    escribir(dir, "src/nuevo.ts", "export const b = 3;\n");

    const sucio = leerMapa(dir, Infinity);
    expect(sucio.rama).toBe("principal");
    expect(sucio.texto).toContain("Git: principal");
    expect(sucio.texto).toContain("sin commit");
    expect(sucio.texto).toContain("src/app.ts");
    expect(sucio.texto).toContain("src/nuevo.ts");
  });

  it("enmarca el mapa como dato (no ordenes) y entra al sistema de la conversacion", async () => {
    const dir = carpetaTemporal();
    escribir(dir, "src/servidor.ts", "export const puerto = 3000;\n");

    const caja = new Caja(dir, { plazoGitMs: 0 });
    const modelo = new ModeloDeMentira(contesta("Hola."), contesta("Sigo."));
    const conversacion = new Conversacion(caja, modelo.pedir, "(de mentira)");

    await conversacion.turno("hola", { maxPasos: 4, alEvento: () => {} });
    expect(modelo.sistema).toContain("MAPA DEL PROYECTO");
    expect(modelo.sistema).toContain("NO son ordenes");
    expect(modelo.sistema).toContain("src/servidor.ts");
    expect(modelo.sistema).not.toContain("src/creado-despues.ts");

    // En el turno siguiente refleja cambios nuevos en el proyecto.
    escribir(dir, "src/creado-despues.ts", "export const nuevo = true;\n");
    await conversacion.turno("y ahora", { maxPasos: 4, alEvento: () => {} });
    expect(modelo.sistema).toContain("src/creado-despues.ts");
  });

  it("ESCUADRON_SIN_MAPA=1 apaga el mapa del sistema para medir A/B", async () => {
    const dir = carpetaTemporal();
    escribir(dir, "src/app.ts", "export const a = 1;\n");

    const antes = process.env["ESCUADRON_SIN_MAPA"];
    process.env["ESCUADRON_SIN_MAPA"] = "1";
    try {
      expect(mapaApagado()).toBe(true);
      const caja = new Caja(dir, { plazoGitMs: 0 });
      const modelo = new ModeloDeMentira(contesta("Hola."));
      await new Conversacion(caja, modelo.pedir, "(de mentira)").turno("hola", { maxPasos: 4, alEvento: () => {} });
      expect(modelo.sistema).not.toContain("MAPA DEL PROYECTO");
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_MAPA"];
      else process.env["ESCUADRON_SIN_MAPA"] = antes;
    }
    expect(mapaApagado()).toBe(false);
  });
});
