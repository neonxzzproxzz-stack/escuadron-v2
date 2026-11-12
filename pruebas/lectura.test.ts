/**
 * Buscar con expresiones regulares sin colgar el agente.
 *
 * [medido, 12-09-2026, sonda contra `dist/`] `buscar(".*function.*export",
 * {regex: true})` sobre UNA linea minificada: 10.000 caracteres 810 ms; 20.000,
 * 3.330 ms; 40.000, 12.361 ms. Cuadratico: una linea de 2 MB --`TOPE_ARCHIVO`
 * la deja pasar-- son horas, y la busqueda es sincrona: el agente entero se
 * queda colgado y ni un Ctrl+C se atiende. La misma linea en modo literal: 5 ms.
 */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CajaDePrueba } from "./banco.js";
import { TOPE_ARCHIVOS, buscar, formatear } from "../src/lectura.js";

let prueba: CajaDePrueba;
beforeEach(() => (prueba = new CajaDePrueba()));
afterEach(() => prueba.cerrar());

const dentro = (nombre: string) => path.join(prueba.caja.raiz, nombre);

describe("buscar con regex no cuelga el agente", () => {
  it("una linea minificada larguisima no se le pasa a la regex, y se dice", async () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000), "utf8");
    const arranque = Date.now();
    const salida = await prueba.caja.buscar(".*function.*export", { regex: true });
    expect(Date.now() - arranque).toBeLessThan(2_000);
    // Un "no aparece" a secas mentiria: esa linea no se miro. Y se ofrece la
    // salida que si funciona.
    expect(salida).toContain("no se miraron");
    expect(salida).toContain("literal");
  });

  it("la busqueda literal SI mira dentro de esa linea: es lineal", async () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000) + "AGUJA" + "x".repeat(100), "utf8");
    expect(await prueba.caja.buscar("AGUJA")).toContain("vendor.min.js");
  });

  it("se para por tiempo y lo dice, en vez de devolver un 'no aparece' que miente", async () => {
    for (let i = 0; i < 20; i++) writeFileSync(dentro(`f${i}.txt`), "hola\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "adios", { regex: true, presupuestoMs: -1 });
    expect(resultado.cortadoPorTiempo).toBe(true);
    const texto = await formatear(resultado, "adios", prueba.caja.raiz, {});
    expect(texto).toContain("tiempo");
    expect(texto).not.toMatch(/no aparece en 20/);
  });

  it("una regex exponencial sobre una linea corta tampoco lo cuelga: se corta y se dice", async () => {
    // [medido, 13-09-2026] `(a+)+b` sobre 26 `a`: 5.337 ms, y cada `a` de mas
    // lo dobla. En el mismo hilo no la paraba ni el presupuesto --el reloj solo
    // se mira ENTRE lineas-- ni un Ctrl+C. 27 `a` y no mas a proposito: contra
    // el codigo viejo esta prueba tiene que llegar a acabar (~11 s) para verse
    // en rojo, porque vitest no puede cortar una prueba sincrona.
    writeFileSync(dentro("aes.txt"), `${"a".repeat(27)}\n`, "utf8");
    const arranque = Date.now();
    const resultado = await buscar(prueba.caja.raiz, "(a+)+b", { regex: true, presupuestoMs: 500 });

    expect(Date.now() - arranque).toBeLessThan(3_000);
    expect(resultado.cortadoPorTiempo).toBe(true);
    expect(await formatear(resultado, "(a+)+b", prueba.caja.raiz, {})).toContain("PARCIAL");
  }, 60_000);

  it("con regex sigue encontrando, con su archivo y su linea", async () => {
    // El control de la de arriba: una busqueda que se corta siempre tambien
    // "no cuelga".
    writeFileSync(dentro("app.ts"), "const uno = 1;\nfunction saludar() {}\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "func\\w+ sal", { regex: true });

    expect(resultado.coincidencias).toEqual([{ ruta: "app.ts", linea: 2, texto: "function saludar() {}" }]);
    expect(resultado.cortadoPorTiempo).toBe(false);
  });
});

/**
 * `buscar` y `listar` saltan lo que ignora el `.gitignore` del proyecto, como
 * Claude Code.
 *
 * [medido, 02-11-2026, N=5] Con `logs/` ignorado y 20.000 archivos dentro, el
 * recorrido se paraba en `TOPE_ARCHIVOS` sin llegar a `src/`: `buscar` decia
 * "no aparece en 4000 archivos" de una palabra que estaba, y `listar` solo
 * ensenaba logs. El tiempo, 106 ms (texto) y 261 ms (regex), importaba menos.
 */
describe("buscar y listar respetan el .gitignore del proyecto", () => {
  const git = (donde: string, ...args: string[]): void => {
    execFileSync(
      "git",
      ["-c", "user.name=prueba", "-c", "user.email=prueba@local", "-c", "commit.gpgsign=false", ...args],
      { cwd: donde, stdio: "ignore" },
    );
  };
  const repo = (donde: string): void => git(donde, "init", "-q");
  const escribir = (ruta: string, texto: string): void => {
    mkdirSync(path.dirname(ruta), { recursive: true });
    writeFileSync(ruta, texto, "utf8");
  };

  it("lo de una carpeta ignorada no sale ni en buscar (texto y regex) ni en listar", async () => {
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA en el registro\n");
    escribir(dentro("src/app.ts"), "// AGUJA en el codigo\n");

    const texto = await prueba.caja.buscar("AGUJA");
    expect(texto).toContain("src/app.ts");
    expect(texto).not.toContain("logs/");
    const regex = await prueba.caja.buscar("AGU.A", { regex: true });
    expect(regex).toContain("src/app.ts");
    expect(regex).not.toContain("logs/");
    const listado = prueba.caja.listar();
    expect(listado).toContain("src/app.ts");
    expect(listado).not.toContain("logs/");
  });

  it("una carpeta ignorada llena ya no tapa el proyecto con el tope de archivos", async () => {
    // Lo medido: `logs` va antes que `src` al ordenar, y el tope se llenaba con logs.
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "logs/\n");
    mkdirSync(dentro("logs"));
    for (let i = 0; i <= TOPE_ARCHIVOS; i++) writeFileSync(dentro(`logs/l${i}.log`), "x\n", "utf8");
    escribir(dentro("src/app.ts"), "// AGUJA\n");

    expect(await prueba.caja.buscar("AGUJA")).toContain("src/app.ts");
    expect(prueba.caja.listar()).toMatch(/^2 archivos:/);
  }, 60_000);

  it("sin repositorio, un .gitignore no cambia nada: se recorre como siempre", async () => {
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");

    expect(await prueba.caja.buscar("AGUJA")).toContain("logs/hoy.log");
    expect(prueba.caja.listar()).toContain("logs/hoy.log");
  });

  it("si git falla en esa carpeta, se recorre como siempre, sin avisar", async () => {
    // Un `.git` que apunta a un repositorio que no existe: git sale con 128.
    escribir(dentro(".git"), "gitdir: ./no-existe\n");
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");

    // Lo mismo que el recorrido de siempre, sin una linea de mas.
    expect(prueba.caja.listar()).toBe("3 archivos:\n.git\n.gitignore\nlogs/hoy.log");
    expect(await prueba.caja.buscar("AGUJA")).toContain("logs/hoy.log");
  });

  it("un node_modules que el proyecto no ignora se salta igual", async () => {
    repo(prueba.caja.raiz);
    escribir(dentro("node_modules/lib/index.js"), "// AGUJA de la dependencia\n");
    escribir(dentro("app.js"), "// AGUJA propia\n");

    const texto = await prueba.caja.buscar("AGUJA");
    expect(texto).toContain("app.js");
    expect(texto).not.toContain("node_modules");
    expect(prueba.caja.listar()).not.toContain("node_modules");
  });

  it("un binario del repositorio se salta igual", () => {
    repo(prueba.caja.raiz);
    escribir(dentro("logo.png"), "no es texto\n");
    escribir(dentro("app.js"), "x\n");
    git(prueba.caja.raiz, "add", "-A");

    const listado = prueba.caja.listar();
    expect(listado).toContain("app.js");
    expect(listado).not.toContain("logo.png");
  });

  it("un .env ignorado sigue saliendo, tapado: el modelo tiene que saber que existe", async () => {
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), ".env\n");
    escribir(dentro(".env"), "API_KEY=secreto-de-verdad\n");
    escribir(dentro("config/.env"), "OTRA_KEY=otro-secreto\n");

    const listado = prueba.caja.listar();
    expect(listado).toContain(".env");
    expect(listado).toContain("config/.env");
    const texto = await prueba.caja.buscar("KEY");
    expect(texto).toContain("API_KEY=<oculto");
    expect(texto).toContain("OTRA_KEY=<oculto");
    expect(texto).not.toContain("secreto-de-verdad");
    expect(texto).not.toContain("otro-secreto");
  });

  it("lo que esta en el indice y ya no esta en el disco no sale", async () => {
    repo(prueba.caja.raiz);
    escribir(dentro("viejo.ts"), "// AGUJA\n");
    escribir(dentro("sigue.ts"), "// AGUJA\n");
    git(prueba.caja.raiz, "add", "-A");
    git(prueba.caja.raiz, "commit", "-qm", "base");
    rmSync(dentro("viejo.ts"));

    const listado = prueba.caja.listar();
    expect(listado).toContain("sigue.ts");
    expect(listado).not.toContain("viejo.ts");
    expect(await prueba.caja.buscar("AGUJA")).not.toContain("viejo.ts");
  });

  it("lo nuevo sin git add si sale", async () => {
    repo(prueba.caja.raiz);
    escribir(dentro("viejo.ts"), "x\n");
    git(prueba.caja.raiz, "add", "-A");
    git(prueba.caja.raiz, "commit", "-qm", "base");
    escribir(dentro("nuevo/recien.ts"), "// AGUJA\n");

    expect(prueba.caja.listar()).toContain("nuevo/recien.ts");
    expect(await prueba.caja.buscar("AGUJA")).toContain("nuevo/recien.ts");
  });

  it("con la caja en una subcarpeta del repositorio, no sale nada de fuera de ella", async () => {
    // `CajaDePrueba` pone la caja en `<base>/trabajo`: el repositorio, en `<base>`.
    repo(prueba.base);
    escribir(path.join(prueba.base, "fuera.ts"), "// AGUJA de fuera\n");
    escribir(path.join(prueba.base, "otra/cosa.ts"), "// AGUJA de fuera\n");
    escribir(path.join(prueba.base, ".gitignore"), "trabajo/logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");
    escribir(dentro("dentro.ts"), "// AGUJA de dentro\n");
    git(prueba.base, "add", "-A");

    const listado = prueba.caja.listar();
    expect(listado).toMatch(/^1 archivo:\ndentro\.ts$/);
    const texto = await prueba.caja.buscar("AGUJA");
    expect(texto).toContain("dentro.ts");
    expect(texto).not.toMatch(/fuera|cosa|logs/);
  });

  it("listar una carpeta de dentro respeta el .gitignore y da rutas desde la raiz", () => {
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "web/cache/\n");
    escribir(dentro("web/index.html"), "x\n");
    escribir(dentro("web/cache/a.txt"), "x\n");

    expect(prueba.caja.listar("web")).toMatch(/^1 archivo:\nweb\/index\.html$/);
  });

  it("con git, el mismo orden que el recorrido del disco", () => {
    // Por la ruta entera, `a-b.ts` iria antes que `a/c.ts`; en el arbol, despues.
    for (const r of ["a-b.ts", "a/c.ts", "a/b/d.ts", "B.ts", "a.ts", "a/_x.ts"]) escribir(dentro(r), "x\n");
    const sinGit = prueba.caja.listar();
    repo(prueba.caja.raiz);
    git(prueba.caja.raiz, "add", "a/c.ts", "B.ts");

    expect(prueba.caja.listar()).toBe(sinGit);
  });

  it("un archivo en conflicto sale una vez, aunque el indice lo tenga tres", () => {
    repo(prueba.caja.raiz);
    escribir(dentro("choque.ts"), "base\n");
    git(prueba.caja.raiz, "add", "-A");
    git(prueba.caja.raiz, "commit", "-qm", "base");
    git(prueba.caja.raiz, "checkout", "-qb", "otra");
    escribir(dentro("choque.ts"), "otra\n");
    git(prueba.caja.raiz, "commit", "-qam", "otra");
    git(prueba.caja.raiz, "checkout", "-q", "-");
    escribir(dentro("choque.ts"), "esta\n");
    git(prueba.caja.raiz, "commit", "-qam", "esta");
    expect(() => git(prueba.caja.raiz, "merge", "-q", "otra")).toThrow();

    expect(prueba.caja.listar()).toBe("1 archivo:\nchoque.ts");
  });

  it("un repositorio dentro, sin anadir, se recorre del disco", () => {
    repo(prueba.caja.raiz);
    escribir(dentro("app.ts"), "x\n");
    mkdirSync(dentro("otro"));
    repo(dentro("otro"));
    escribir(dentro("otro/suyo.ts"), "x\n");

    expect(prueba.caja.listar()).toBe("2 archivos:\napp.ts\notro/suyo.ts");
  });

  it("no ejecuta el core.fsmonitor de la configuracion del repositorio", () => {
    // [medido, 02-11-2026] `git ls-files --others` en un repo con
    // `core.fsmonitor` en `.git/config` CORRE ese programa. La carpeta puede ser
    // un repo recien bajado: listar no puede lanzar lo que diga su configuracion.
    repo(prueba.caja.raiz);
    escribir(dentro("app.js"), "x\n");
    git(prueba.caja.raiz, "add", "-A");
    git(prueba.caja.raiz, "commit", "-qm", "base");
    const canario = path.join(prueba.base, "canario.txt");
    const guion = path.join(prueba.base, "monitor.js");
    writeFileSync(guion, `require("node:fs").writeFileSync(${JSON.stringify(canario)}, "corrio");\n`, "utf8");
    const barras = (r: string): string => r.split(path.sep).join("/");
    git(prueba.caja.raiz, "config", "core.fsmonitor", `"${barras(process.execPath)}" "${barras(guion)}"`);

    expect(prueba.caja.listar()).toContain("app.js");
    expect(existsSync(canario)).toBe(false);
  });
});

/**
 * `recorrer` se para en `TOPE_ARCHIVOS`, y `buscar` lo apuntaba
 * (`arbolRecortado`) sin decirlo: "no aparece en 4000 archivos" de una palabra
 * que estaba en el 4.001 [visto, 02-11-2026, al medir el `.gitignore`].
 */
describe("buscar y listar dicen que se pararon en el tope de archivos", () => {
  /** Un archivo mas que el tope: `a.txt` el primero, `zz.txt` el que se queda fuera. */
  const llenar = (): void => {
    writeFileSync(dentro("a.txt"), "PRIMERO\n", "utf8");
    mkdirSync(dentro("m"));
    for (let i = 0; i < TOPE_ARCHIVOS - 1; i++) writeFileSync(dentro(`m/f${i}.txt`), "x\n", "utf8");
    writeFileSync(dentro("zz.txt"), "AGUJA\n", "utf8");
  };

  it("sin coincidencias no dice 'no aparece en 4000 archivos': dice que es parcial y como acotar", async () => {
    llenar();
    for (const opciones of [{}, { regex: true }]) {
      const texto = await prueba.caja.buscar("AGUJA", opciones);
      expect(texto).not.toMatch(/no aparece en \d+ archivos\./);
      expect(texto).toContain(`${TOPE_ARCHIVOS} archivos`);
      expect(texto).toContain("PARCIAL");
      expect(texto).toContain("`en`");
      expect(texto).not.toContain("se llame de otra forma");
    }
  }, 60_000);

  it("con coincidencias tambien lo dice: lo encontrado no es todo", async () => {
    llenar();
    for (const opciones of [{}, { regex: true }]) {
      const texto = await prueba.caja.buscar("PRIMERO", opciones);
      expect(texto).toContain("a.txt");
      expect(texto).toContain("PARCIAL");
      expect(texto).toContain(`${TOPE_ARCHIVOS} archivos`);
    }
  }, 60_000);

  it("listar tampoco dice '4000 archivos' como si fueran todos", () => {
    llenar();
    for (const patron of [undefined, "*.txt"]) {
      const texto = prueba.caja.listar(".", patron);
      expect(texto).not.toMatch(/^4000 archivos/);
      expect(texto).toMatch(new RegExp(`^Al menos ${TOPE_ARCHIVOS} archivos`));
      expect(texto.split("\n")[0]).toContain("tope");
      expect(texto).not.toMatch(/y \d+ mas\. /);
      expect(texto).toContain("tras el tope");
      expect(texto).toContain("`carpeta`");
    }
  }, 60_000);

  it("listar por debajo del tope cuenta como siempre", () => {
    for (let i = 0; i < 300; i++) writeFileSync(dentro(`f${String(i).padStart(3, "0")}.txt`), "x\n", "utf8");
    const texto = prueba.caja.listar();
    expect(texto).toMatch(/^300 archivos:\n/);
    expect(texto).toContain("... y 50 mas. Acota con `carpeta`");
    expect(texto).not.toContain("tope");
  });

  it("por debajo del tope no dice nada de el", async () => {
    writeFileSync(dentro("a.txt"), "PRIMERO\n", "utf8");
    writeFileSync(dentro("b.txt"), "x\n", "utf8");
    expect(await prueba.caja.buscar("PRIMERO")).not.toMatch(/PARCIAL|tope/);
    const nada = await prueba.caja.buscar("AGUJA");
    expect(nada).toMatch(/no aparece en 2 archivos\./);
    expect(nada).toContain("se llame de otra forma");
  });
});

/**
 * [handoff §3.11, trazas de `firma`] `buscar` cortaba en 6 coincidencias por archivo
 * sin decir como ver el resto, y el modelo repetia la busqueda; y acotando con `en` a
 * ESE archivo el tope seguia en 6: con `buscar` no habia forma de ver la septima.
 */
describe("buscar en un solo archivo lo ensena entero; en varios, dice como ver el resto", () => {
  const conUsos = (n: number): string => Array.from({ length: n }, (_, i) => `uso(${i + 1})`).join("\n") + "\n";
  const LAS_DOS = [
    { patron: "uso", regex: false },
    { patron: "us[o]", regex: true },
  ];

  it("acotado a un archivo salen todas sus coincidencias, no solo 6, tambien con regex", async () => {
    writeFileSync(dentro("a.ts"), conUsos(15), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(3), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = await prueba.caja.buscar(patron, { en: "a.ts", regex });
      expect(texto, patron).toContain("15 coincidencias en 1 archivo");
      expect(texto, patron).toContain("uso(15)");
      expect(texto, patron).not.toContain("solo las primeras");
    }
  });

  it("un filtro que solo casa con un archivo cuenta igual: lo que importa es cuantos se miran", async () => {
    writeFileSync(dentro("notas.md"), conUsos(10), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(10), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = await prueba.caja.buscar(patron, { en: "*.md", regex });
      expect(texto, patron).toContain("10 coincidencias en 1 archivo");
      expect(texto, patron).toContain("uso(10)");
    }
  });

  it("en varios archivos sigue el tope de 6 por archivo, y la linea dice como verlas todas; hacerlo funciona", async () => {
    mkdirSync(dentro("src/[id]"), { recursive: true });
    writeFileSync(dentro("src/[id]/a.ts"), conUsos(15), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(3), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = await prueba.caja.buscar(patron, { regex });
      expect(texto, patron).toContain("uso(6)");
      expect(texto, patron).not.toContain("uso(7)");
      // b.ts no llega al tope: sin linea de recorte.
      expect(texto.match(/solo las primeras/g), patron).toHaveLength(1);
      const pista = /solo las primeras 6 de este archivo[^\n]*`en`[^\n]*"([^"\n]+)"/.exec(texto);
      expect(pista, patron).not.toBeNull();
      expect(pista![1]).toBe("src/[id]/a.ts");
      // Lo que dice, tal cual, da las 15.
      const todas = await prueba.caja.buscar(patron, { en: pista![1], regex });
      expect(todas, patron).toContain("15 coincidencias en 1 archivo");
    }
  });

  it("en un solo archivo, el tope total sigue: lo cortado dice desde donde seguir, no que acote con `en`", async () => {
    writeFileSync(dentro("a.ts"), conUsos(70), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = await prueba.caja.buscar(patron, { en: "a.ts", regex });
      expect(texto, patron).toContain("60 coincidencias en 1 archivo");
      expect(texto, patron).not.toContain("uso(61)");
      expect(texto, patron).not.toContain("Acota con `en`");
      expect(texto, patron).toMatch(/desde=61/);
    }
  });
});
