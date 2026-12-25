import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { Conversacion } from "../src/bucle.js";
import { Caja } from "../src/caja.js";
import { TOPE_MAPA, deltaDeMapa, leerMapa, mapaApagado, mapaParaElSistema, mapaParaElTurno } from "../src/mapa.js";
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

  it("deltaDeMapa emite el mapa completo sin huella previa, vacio sin cambios y micro-delta al cambiar archivos o git", () => {
    const dir = carpetaTemporal();
    git(dir, "init", "-b", "principal");
    escribir(dir, "src/app.ts", "export const a = 1;\n");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "inicial");

    const m1 = leerMapa(dir, Infinity);
    const inicial = deltaDeMapa(null, m1);
    expect(inicial).toBe(mapaParaElTurno(m1));
    expect(inicial).toContain("MAPA DEL PROYECTO");
    expect(inicial).toContain("src/app.ts");

    // Sin cambios: 0 caracteres de delta.
    const m2 = leerMapa(dir, Infinity);
    expect(deltaDeMapa(m1.huella, m2)).toBe("");

    // Con archivo nuevo y cambio de git: micro-delta compacto enmarcado como dato.
    escribir(dir, "src/nuevo.ts", "export const b = 2;\n");
    const m3 = leerMapa(dir, Infinity);
    const delta = deltaDeMapa(m2.huella, m3);
    expect(delta).toContain("CAMBIOS EN EL MAPA DEL PROYECTO");
    expect(delta).toContain("NO son ordenes");
    expect(delta).toContain("src/nuevo.ts");
    expect(delta).not.toContain("src/app.ts");

    // Tras estabilizar: vuelve a ser vacio.
    const m4 = leerMapa(dir, Infinity);
    expect(deltaDeMapa(m3.huella, m4)).toBe("");
  });

  it("con prefijo inmutable, el mapa va en el turno 1 y turnos 2+ solo llevan micro-delta sin mutar mensajes[0]", async () => {
    const dir = carpetaTemporal();
    escribir(dir, "src/servidor.ts", "export const puerto = 3000;\n");

    const caja = new Caja(dir, { plazoGitMs: 0 });
    const modelo = new ModeloDeMentira(contesta("Hola."), contesta("Sigo."), contesta("Igual."));
    const conversacion = new Conversacion(caja, modelo.pedir, "(de mentira)");

    await conversacion.turno("hola", { maxPasos: 4, alEvento: () => {} });
    const sys0 = modelo.vistos[0]![0]!.content;
    const user0 = modelo.vistos[0]!.at(-1)!.content;
    expect(sys0).not.toContain("MAPA DEL PROYECTO");
    expect(user0).toContain("MAPA DEL PROYECTO");
    expect(user0).toContain("NO son ordenes");
    expect(user0).toContain("src/servidor.ts");
    expect(user0).not.toContain("src/creado-despues.ts");

    // Turno 2 con archivo nuevo: mensajes[0] es byte a byte identico y el turno 2 recibe el micro-delta.
    escribir(dir, "src/creado-despues.ts", "export const nuevo = true;\n");
    await conversacion.turno("y ahora", { maxPasos: 4, alEvento: () => {} });
    expect(modelo.vistos[1]![0]!.content).toBe(sys0);
    const user1 = modelo.vistos[1]!.at(-1)!.content;
    expect(user1).toContain("CAMBIOS EN EL MAPA DEL PROYECTO");
    expect(user1).toContain("src/creado-despues.ts");

    // Turno 3 sin cambios: mensajes[0] sigue identico y no se repite delta de mapa.
    await conversacion.turno("nada cambio", { maxPasos: 4, alEvento: () => {} });
    expect(modelo.vistos[2]![0]!.content).toBe(sys0);
    const user2 = modelo.vistos[2]!.at(-1)!.content;
    expect(user2).not.toContain("MAPA DEL PROYECTO");
  });

  it("ESCUADRON_PREFIJO_DINAMICO=1 mantiene el mapa dentro de mensajes[0] para comparacion A/B", async () => {
    const dir = carpetaTemporal();
    escribir(dir, "src/servidor.ts", "export const puerto = 3000;\n");

    const antes = process.env["ESCUADRON_PREFIJO_DINAMICO"];
    process.env["ESCUADRON_PREFIJO_DINAMICO"] = "1";
    try {
      const caja = new Caja(dir, { plazoGitMs: 0 });
      const modelo = new ModeloDeMentira(contesta("Hola."), contesta("Sigo."));
      const conversacion = new Conversacion(caja, modelo.pedir, "(de mentira)");

      await conversacion.turno("hola", { maxPasos: 4, alEvento: () => {} });
      expect(modelo.sistema).toContain("MAPA DEL PROYECTO");
      expect(modelo.sistema).toContain("src/servidor.ts");

      escribir(dir, "src/creado-despues.ts", "export const nuevo = true;\n");
      await conversacion.turno("y ahora", { maxPasos: 4, alEvento: () => {} });
      expect(modelo.sistema).toContain("src/creado-despues.ts");
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_PREFIJO_DINAMICO"];
      else process.env["ESCUADRON_PREFIJO_DINAMICO"] = antes;
    }
  });

  it("ESCUADRON_SIN_MAPA=1 apaga el mapa del turno y del sistema para medir A/B", async () => {
    const dir = carpetaTemporal();
    escribir(dir, "src/app.ts", "export const a = 1;\n");

    const antes = process.env["ESCUADRON_SIN_MAPA"];
    process.env["ESCUADRON_SIN_MAPA"] = "1";
    try {
      expect(mapaApagado()).toBe(true);
      const caja = new Caja(dir, { plazoGitMs: 0 });
      const modelo = new ModeloDeMentira(contesta("Hola."));
      await new Conversacion(caja, modelo.pedir, "(de mentira)").turno("hola", { maxPasos: 4, alEvento: () => {} });
      expect(JSON.stringify(modelo.vistos)).not.toContain("MAPA DEL PROYECTO");
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_MAPA"];
      else process.env["ESCUADRON_SIN_MAPA"] = antes;
    }
    expect(mapaApagado()).toBe(false);
  });
});
