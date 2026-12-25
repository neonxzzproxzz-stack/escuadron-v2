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
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { CajaDePrueba } from "./banco.js";
import { Caja } from "../src/caja.js";
import {
  TOPE_ARCHIVOS, TOPE_CARACTERES_ESQUEMA, TOPE_FILAS_ESQUEMA, TOPE_LINEA_ESQUEMA, TOPE_LINEA_REGEX,
  buscar, esquema, formatear, formatearEsquema,
} from "../src/lectura.js";

/*
 * Git, solo donde la prueba trata de git; y alli, sin plazo.
 *
 * `buscar` y `listar` le piden la lista a git (`recorrer`) con un plazo de 3 s, y
 * pasado el plazo recorren el disco sin avisar. Cada orden de git es un proceso,
 * y en un Windows cargado cada uno cuesta: [visto, 14-11, en el equipo del
 * usuario, 340-370 MB libres] 3 de aqui en rojo por el plazo de 5 s de vitest.
 * [medido, 14-11, Linux con un `git` que espera lo que se le diga antes de cada
 * orden] a 0,5 s por orden, 1 en rojo; a 0,7 s, 1 o 2 en cada una de 3 tandas; a
 * 1,6 s, 15 de 29, y 5 de ellos con una ASERCION: los dos `ls-files` pasaban de
 * los 3 s y salia lo ignorado. Solo con CPU (una, con 3 procesos quemandola), ni
 * uno: lo caro en Windows es lanzar el proceso. Dos cerrojos:
 * - donde la prueba no trata de git, git no llega a lanzarse (`SIN_GIT`): es el
 *   recorrido del disco, lo mismo que en una carpeta sin repositorio;
 * - donde si, sin plazo (`GIT_SIN_PLAZO`): lo que sale no depende de lo que tarde
 *   git. Que pasado el plazo se recorre el disco lo dice una prueba aparte, con 0.
 */
const SIN_GIT = 0;
const GIT_SIN_PLAZO = Infinity;

let prueba: CajaDePrueba;
/** Una caja nueva en cada prueba del bloque, con ese plazo para git. */
function cajaPorPrueba(plazoGitMs: number): void {
  beforeEach(() => (prueba = new CajaDePrueba({ plazoGitMs })));
  afterEach(() => prueba.cerrar());
}

const dentro = (nombre: string) => path.join(prueba.caja.raiz, nombre);

describe("buscar con regex no cuelga el agente", () => {
  // Lo que se mide aqui es la busqueda, y nada mas: sin git delante.
  cajaPorPrueba(SIN_GIT);

  it("una linea minificada larguisima no se le pasa a la regex, y se dice", async () => {
    // Que no se le paso, sin cronometro: [medido, 23-09] `expected 3147 to be less
    // than 2000` en una maquina cargada, con git dentro de lo medido. Se ve en lo
    // que dice: la linea se salto, y no hizo falta cortar. 200.000 y no 40.000:
    // [medido, 14-11, Node 22] sobre 40.000 esta regex tarda ya 2 s, menos que el
    // presupuesto de la busqueda; es cuadratica, y sobre 200.000 son unos 50 s. Si
    // se le pasara, el presupuesto la cortaria en cualquier maquina, y lo diria.
    writeFileSync(dentro("vendor.min.js"), "x".repeat(200_000), "utf8");
    const salida = (await prueba.caja.buscar(".*function.*export", { regex: true })).texto;
    expect(salida).toContain(`1 linea(s) de mas de ${TOPE_LINEA_REGEX} caracteres`);
    expect(salida).not.toContain("se paro por tiempo");
    // Un "no aparece" a secas mentiria: esa linea no se miro. Y se ofrece la
    // salida que si funciona.
    expect(salida).toContain("no se miraron");
    expect(salida).toContain("literal");
  });

  it("la busqueda literal SI mira dentro de esa linea: es lineal", async () => {
    writeFileSync(dentro("vendor.min.js"), "x".repeat(40_000) + "AGUJA" + "x".repeat(100), "utf8");
    expect((await prueba.caja.buscar("AGUJA")).texto).toContain("vendor.min.js");
  });

  it("se para por tiempo y lo dice, en vez de devolver un 'no aparece' que miente", async () => {
    for (let i = 0; i < 20; i++) writeFileSync(dentro(`f${i}.txt`), "hola\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "adios", { regex: true, presupuestoMs: -1, plazoGitMs: SIN_GIT });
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
    const resultado = await buscar(prueba.caja.raiz, "(a+)+b", { regex: true, presupuestoMs: 500, plazoGitMs: SIN_GIT });

    expect(Date.now() - arranque).toBeLessThan(3_000);
    expect(resultado.cortadoPorTiempo).toBe(true);
    expect(await formatear(resultado, "(a+)+b", prueba.caja.raiz, {})).toContain("PARCIAL");
  }, 60_000);

  it("con regex sigue encontrando, con su archivo y su linea", async () => {
    // El control de la de arriba: una busqueda que se corta siempre tambien
    // "no cuelga".
    writeFileSync(dentro("app.ts"), "const uno = 1;\nfunction saludar() {}\n", "utf8");
    const resultado = await buscar(prueba.caja.raiz, "func\\w+ sal", { regex: true, plazoGitMs: SIN_GIT });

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
  cajaPorPrueba(GIT_SIN_PLAZO);

  /*
   * Aqui git lo lanzan `buscar` y `listar`, que es lo que se prueba, y la prueba
   * solo lo que necesita para el estado que mira: cada orden es un proceso, y en
   * Windows con la maquina cargada se comian el plazo de vitest (arriba). El
   * repositorio vacio se hace una vez (`plantilla`) y se copia; la configuracion
   * se escribe en su archivo; el conflicto se pone en el indice con una orden, sin
   * commits, checkouts ni merge; y no se hace commit donde basta con el indice,
   * que es lo que lee `ls-files`.
   */
  const git = (donde: string, ...args: string[]): void => gitConEntrada(donde, "", ...args);
  const gitConEntrada = (donde: string, entrada: string, ...args: string[]): void => {
    execFileSync(
      "git",
      ["-c", "user.name=prueba", "-c", "user.email=prueba@local", "-c", "commit.gpgsign=false", ...args],
      { cwd: donde, input: entrada, stdio: ["pipe", "ignore", "ignore"] },
    );
  };
  let plantilla: string;
  beforeAll(() => {
    plantilla = mkdtempSync(path.join(tmpdir(), "escuadron-plantilla-git-"));
    git(plantilla, "init", "-q");
  });
  afterAll(() => rmSync(plantilla, { recursive: true, force: true, maxRetries: 3 }));
  /** Un repositorio recien creado en `donde`: el `.git` de un `git init`, copiado. */
  const repo = (donde: string): void => {
    cpSync(path.join(plantilla, ".git"), path.join(donde, ".git"), { recursive: true });
  };
  /** La misma carpeta sin git: el recorrido del disco, el de una carpeta sin repositorio. */
  const delDisco = (): Caja =>
    new Caja(prueba.caja.raiz, { plazoGitMs: SIN_GIT, salidas: { carpeta: prueba.salidas } });
  const escribir = (ruta: string, texto: string): void => {
    mkdirSync(path.dirname(ruta), { recursive: true });
    writeFileSync(ruta, texto, "utf8");
  };

  /*
   * Donde se mira mas de una herramienta, una prueba por herramienta, con el mismo
   * escenario: cada una le pide la lista a git (dos ordenes), y juntas pasaban del
   * plazo de vitest [medido, 14-11, con git a 0,7 s por orden: 4,3 s de 5 la de tres].
   */
  describe("lo de una carpeta ignorada no sale ni en buscar (texto y regex) ni en listar", () => {
    beforeEach(() => {
      repo(prueba.caja.raiz);
      escribir(dentro(".gitignore"), "logs/\n");
      escribir(dentro("logs/hoy.log"), "AGUJA en el registro\n");
      escribir(dentro("src/app.ts"), "// AGUJA en el codigo\n");
    });

    it("buscar", async () => {
      const texto = (await prueba.caja.buscar("AGUJA")).texto;
      expect(texto).toContain("src/app.ts");
      expect(texto).not.toContain("logs/");
    });

    it("buscar con regex", async () => {
      const regex = (await prueba.caja.buscar("AGU.A", { regex: true })).texto;
      expect(regex).toContain("src/app.ts");
      expect(regex).not.toContain("logs/");
    });

    it("listar", () => {
      const listado = prueba.caja.listar().texto;
      expect(listado).toContain("src/app.ts");
      expect(listado).not.toContain("logs/");
    });
  });

  it("una carpeta ignorada llena ya no tapa el proyecto con el tope de archivos", async () => {
    // Lo medido: `logs` va antes que `src` al ordenar, y el tope se llenaba con logs.
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "logs/\n");
    mkdirSync(dentro("logs"));
    for (let i = 0; i <= TOPE_ARCHIVOS; i++) writeFileSync(dentro(`logs/l${i}.log`), "x\n", "utf8");
    escribir(dentro("src/app.ts"), "// AGUJA\n");

    expect((await prueba.caja.buscar("AGUJA")).texto).toContain("src/app.ts");
    expect(prueba.caja.listar().texto).toMatch(/^2 archivos:/);
  }, 60_000);

  it("sin repositorio, un .gitignore no cambia nada: se recorre como siempre", async () => {
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");

    expect((await prueba.caja.buscar("AGUJA")).texto).toContain("logs/hoy.log");
    expect(prueba.caja.listar().texto).toContain("logs/hoy.log");
  });

  it("si git falla en esa carpeta, se recorre como siempre, sin avisar", async () => {
    // Un `.git` que apunta a un repositorio que no existe: git sale con 128.
    escribir(dentro(".git"), "gitdir: ./no-existe\n");
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");

    // Lo mismo que el recorrido de siempre, sin una linea de mas.
    expect(prueba.caja.listar().texto).toBe("3 archivos:\n.git\n.gitignore\nlogs/hoy.log");
    expect((await prueba.caja.buscar("AGUJA")).texto).toContain("logs/hoy.log");
  });

  it("si git no da la lista a tiempo, se recorre el disco como siempre, sin avisar", async () => {
    // El plazo, sin reloj: con 0 ya se ha pasado antes de lanzar git.
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "logs/\n");
    escribir(dentro("logs/hoy.log"), "AGUJA\n");
    // Con tiempo, git oculta lo ignorado: el repositorio esta bien.
    expect(prueba.caja.listar().texto).toBe("1 archivo:\n.gitignore");

    const tarde = delDisco();
    expect(tarde.listar().texto).toBe("2 archivos:\n.gitignore\nlogs/hoy.log");
    expect((await tarde.buscar("AGUJA")).texto).toContain("logs/hoy.log");
  });

  describe("un node_modules que el proyecto no ignora se salta igual", () => {
    beforeEach(() => {
      repo(prueba.caja.raiz);
      escribir(dentro("node_modules/lib/index.js"), "// AGUJA de la dependencia\n");
      escribir(dentro("app.js"), "// AGUJA propia\n");
    });

    it("buscar", async () => {
      const texto = (await prueba.caja.buscar("AGUJA")).texto;
      expect(texto).toContain("app.js");
      expect(texto).not.toContain("node_modules");
    });

    it("listar", () => {
      expect(prueba.caja.listar().texto).not.toContain("node_modules");
    });
  });

  it("un binario del repositorio se salta igual", () => {
    repo(prueba.caja.raiz);
    escribir(dentro("logo.png"), "no es texto\n");
    escribir(dentro("app.js"), "x\n");
    git(prueba.caja.raiz, "add", "-A");

    const listado = prueba.caja.listar().texto;
    expect(listado).toContain("app.js");
    expect(listado).not.toContain("logo.png");
  });

  describe("un .env ignorado sigue saliendo, tapado: el modelo tiene que saber que existe", () => {
    beforeEach(() => {
      repo(prueba.caja.raiz);
      escribir(dentro(".gitignore"), ".env\n");
      escribir(dentro(".env"), "API_KEY=secreto-de-verdad\n");
      escribir(dentro("config/.env"), "OTRA_KEY=otro-secreto\n");
    });

    it("listar", () => {
      const listado = prueba.caja.listar().texto;
      expect(listado).toContain(".env");
      expect(listado).toContain("config/.env");
    });

    it("buscar", async () => {
      const texto = (await prueba.caja.buscar("KEY")).texto;
      expect(texto).toContain("API_KEY=<oculto");
      expect(texto).toContain("OTRA_KEY=<oculto");
      expect(texto).not.toContain("secreto-de-verdad");
      expect(texto).not.toContain("otro-secreto");
    });
  });

  describe("lo que esta en el indice y ya no esta en el disco no sale", () => {
    beforeEach(() => {
      repo(prueba.caja.raiz);
      escribir(dentro("viejo.ts"), "// AGUJA\n");
      escribir(dentro("sigue.ts"), "// AGUJA\n");
      git(prueba.caja.raiz, "add", "-A");
      rmSync(dentro("viejo.ts"));
    });

    it("listar", () => {
      const listado = prueba.caja.listar().texto;
      expect(listado).toContain("sigue.ts");
      expect(listado).not.toContain("viejo.ts");
    });

    it("buscar", async () => {
      expect((await prueba.caja.buscar("AGUJA")).texto).not.toContain("viejo.ts");
    });
  });

  describe("lo nuevo sin git add si sale", () => {
    beforeEach(() => {
      repo(prueba.caja.raiz);
      escribir(dentro("viejo.ts"), "x\n");
      git(prueba.caja.raiz, "add", "-A");
      escribir(dentro("nuevo/recien.ts"), "// AGUJA\n");
    });

    it("listar", () => {
      expect(prueba.caja.listar().texto).toContain("nuevo/recien.ts");
    });

    it("buscar", async () => {
      expect((await prueba.caja.buscar("AGUJA")).texto).toContain("nuevo/recien.ts");
    });
  });

  describe("con la caja en una subcarpeta del repositorio, no sale nada de fuera de ella", () => {
    beforeEach(() => {
      // `CajaDePrueba` pone la caja en `<base>/trabajo`: el repositorio, en `<base>`.
      repo(prueba.base);
      escribir(path.join(prueba.base, "fuera.ts"), "// AGUJA de fuera\n");
      escribir(path.join(prueba.base, "otra/cosa.ts"), "// AGUJA de fuera\n");
      escribir(path.join(prueba.base, ".gitignore"), "trabajo/logs/\n");
      escribir(dentro("logs/hoy.log"), "AGUJA\n");
      escribir(dentro("dentro.ts"), "// AGUJA de dentro\n");
      git(prueba.base, "add", "-A");
    });

    it("listar", () => {
      const listado = prueba.caja.listar().texto;
      expect(listado).toMatch(/^1 archivo:\ndentro\.ts$/);
    });

    it("buscar", async () => {
      const texto = (await prueba.caja.buscar("AGUJA")).texto;
      expect(texto).toContain("dentro.ts");
      expect(texto).not.toMatch(/fuera|cosa|logs/);
    });
  });

  it("listar una carpeta de dentro respeta el .gitignore y da rutas desde la raiz", () => {
    repo(prueba.caja.raiz);
    escribir(dentro(".gitignore"), "web/cache/\n");
    escribir(dentro("web/index.html"), "x\n");
    escribir(dentro("web/cache/a.txt"), "x\n");

    expect(prueba.caja.listar("web").texto).toMatch(/^1 archivo:\nweb\/index\.html$/);
  });

  it("con git, el mismo orden que el recorrido del disco", () => {
    // Por la ruta entera, `a-b.ts` iria antes que `a/c.ts`; en el arbol, despues.
    for (const r of ["a-b.ts", "a/c.ts", "a/b/d.ts", "B.ts", "a.ts", "a/_x.ts"]) escribir(dentro(r), "x\n");
    const sinGit = delDisco().listar().texto;
    repo(prueba.caja.raiz);
    git(prueba.caja.raiz, "add", "a/c.ts", "B.ts");

    expect(prueba.caja.listar().texto).toBe(sinGit);
  });

  it("un archivo en conflicto sale una vez, aunque el indice lo tenga tres", () => {
    // El indice que deja un merge con conflicto: el archivo en las etapas 1, 2 y 3.
    // Puesto con una orden, no con tres commits, dos checkouts y el merge. El blob
    // vacio no hace falta que exista: `ls-files` lee el indice, no los objetos.
    repo(prueba.caja.raiz);
    escribir(dentro("choque.ts"), "<<<<<<< HEAD\nesta\n=======\notra\n>>>>>>> otra\n");
    const vacio = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391";
    const etapas = [1, 2, 3].map((etapa) => `100644 ${vacio} ${etapa}\tchoque.ts\n`).join("");
    gitConEntrada(prueba.caja.raiz, etapas, "update-index", "--index-info");
    // Lo que comprobaba que el merge choco, sin otro proceso: tres entradas en el indice.
    const indice = readFileSync(dentro(".git/index"));
    expect(indice.subarray(0, 4).toString("latin1")).toBe("DIRC");
    expect(indice.readUInt32BE(8)).toBe(3);

    expect(prueba.caja.listar().texto).toBe("1 archivo:\nchoque.ts");
  });

  it("un repositorio dentro, sin anadir, se recorre del disco", () => {
    repo(prueba.caja.raiz);
    escribir(dentro("app.ts"), "x\n");
    mkdirSync(dentro("otro"));
    repo(dentro("otro"));
    escribir(dentro("otro/suyo.ts"), "x\n");

    expect(prueba.caja.listar().texto).toBe("2 archivos:\napp.ts\notro/suyo.ts");
  });

  it("no ejecuta el core.fsmonitor de la configuracion del repositorio", () => {
    // [medido, 02-11-2026] `git ls-files --others` en un repo con
    // `core.fsmonitor` en `.git/config` CORRE ese programa. La carpeta puede ser
    // un repo recien bajado: listar no puede lanzar lo que diga su configuracion.
    // [medido, 14-11, git 2.43] Lo corre tambien con el indice vacio: sin commit.
    repo(prueba.caja.raiz);
    escribir(dentro("app.js"), "x\n");
    const canario = path.join(prueba.base, "canario.txt");
    const guion = path.join(prueba.base, "monitor.js");
    writeFileSync(guion, `require("node:fs").writeFileSync(${JSON.stringify(canario)}, "corrio");\n`, "utf8");
    const barras = (r: string): string => r.split(path.sep).join("/");
    // Escrito como lo deja `git config core.fsmonitor '"<node>" "<guion>"'`, sin lanzarlo:
    // las comillas y las barras invertidas del valor, escapadas.
    const valor = `"${barras(process.execPath)}" "${barras(guion)}"`.replace(/[\\"]/g, (c) => `\\${c}`);
    appendFileSync(dentro(".git/config"), `[core]\n\tfsmonitor = ${valor}\n`, "utf8");

    expect(prueba.caja.listar().texto).toContain("app.js");
    expect(existsSync(canario)).toBe(false);
  });
});

/**
 * `recorrer` se para en `TOPE_ARCHIVOS`, y `buscar` lo apuntaba
 * (`arbolRecortado`) sin decirlo: "no aparece en 4000 archivos" de una palabra
 * que estaba en el 4.001 [visto, 02-11-2026, al medir el `.gitignore`].
 */
describe("buscar y listar dicen que se pararon en el tope de archivos", () => {
  cajaPorPrueba(SIN_GIT);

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
      const texto = (await prueba.caja.buscar("AGUJA", opciones)).texto;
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
      const texto = (await prueba.caja.buscar("PRIMERO", opciones)).texto;
      expect(texto).toContain("a.txt");
      expect(texto).toContain("PARCIAL");
      expect(texto).toContain(`${TOPE_ARCHIVOS} archivos`);
    }
  }, 60_000);

  it("listar tampoco dice '4000 archivos' como si fueran todos", () => {
    llenar();
    for (const patron of [undefined, "*.txt"]) {
      const texto = prueba.caja.listar(".", patron).texto;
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
    const texto = prueba.caja.listar().texto;
    expect(texto).toMatch(/^300 archivos:\n/);
    expect(texto).toContain("... y 50 mas. Acota con `carpeta`");
    expect(texto).not.toContain("tope");
  });

  it("por debajo del tope no dice nada de el", async () => {
    writeFileSync(dentro("a.txt"), "PRIMERO\n", "utf8");
    writeFileSync(dentro("b.txt"), "x\n", "utf8");
    expect((await prueba.caja.buscar("PRIMERO")).texto).not.toMatch(/PARCIAL|tope/);
    const nada = (await prueba.caja.buscar("AGUJA")).texto;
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
  cajaPorPrueba(SIN_GIT);

  const conUsos = (n: number): string => Array.from({ length: n }, (_, i) => `uso(${i + 1})`).join("\n") + "\n";
  const LAS_DOS = [
    { patron: "uso", regex: false },
    { patron: "us[o]", regex: true },
  ];

  it("acotado a un archivo salen todas sus coincidencias, no solo 6, tambien con regex", async () => {
    writeFileSync(dentro("a.ts"), conUsos(15), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(3), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = (await prueba.caja.buscar(patron, { en: "a.ts", regex })).texto;
      expect(texto, patron).toContain("15 coincidencias en 1 archivo");
      expect(texto, patron).toContain("uso(15)");
      expect(texto, patron).not.toContain("solo las primeras");
    }
  });

  it("un filtro que solo casa con un archivo cuenta igual: lo que importa es cuantos se miran", async () => {
    writeFileSync(dentro("notas.md"), conUsos(10), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(10), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = (await prueba.caja.buscar(patron, { en: "*.md", regex })).texto;
      expect(texto, patron).toContain("10 coincidencias en 1 archivo");
      expect(texto, patron).toContain("uso(10)");
    }
  });

  it("en varios archivos sigue el tope de 6 por archivo, y la linea dice como verlas todas; hacerlo funciona", async () => {
    mkdirSync(dentro("src/[id]"), { recursive: true });
    writeFileSync(dentro("src/[id]/a.ts"), conUsos(15), "utf8");
    writeFileSync(dentro("b.ts"), conUsos(3), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = (await prueba.caja.buscar(patron, { regex })).texto;
      expect(texto, patron).toContain("uso(6)");
      expect(texto, patron).not.toContain("uso(7)");
      // b.ts no llega al tope: sin linea de recorte.
      expect(texto.match(/solo las primeras/g), patron).toHaveLength(1);
      const pista = /solo las primeras 6 de este archivo[^\n]*`en`[^\n]*"([^"\n]+)"/.exec(texto);
      expect(pista, patron).not.toBeNull();
      expect(pista![1]).toBe("src/[id]/a.ts");
      // Lo que dice, tal cual, da las 15.
      const todas = (await prueba.caja.buscar(patron, { en: pista![1], regex })).texto;
      expect(todas, patron).toContain("15 coincidencias en 1 archivo");
    }
  });

  it("en un solo archivo, el tope total sigue: lo cortado dice desde donde seguir, no que acote con `en`", async () => {
    writeFileSync(dentro("a.ts"), conUsos(70), "utf8");
    for (const { patron, regex } of LAS_DOS) {
      const texto = (await prueba.caja.buscar(patron, { en: "a.ts", regex })).texto;
      expect(texto, patron).toContain("60 coincidencias en 1 archivo");
      expect(texto, patron).not.toContain("uso(61)");
      expect(texto, patron).not.toContain("Acota con `en`");
      expect(texto, patron).toMatch(/desde=61/);
    }
  });
});

describe("esquema y formatearEsquema: topes en tres ejes y constantes de nivel superior", () => {
  it("corta en TOPE_FILAS_ESQUEMA e incluye aviso accionable con buscar y desde", () => {
    const filas = Array.from({ length: 200 }, (_, i) => ({
      desde: i * 5 + 1,
      margen: String(i * 5 + 1).padStart(5),
      texto: `export function fn${i + 1}() {}`,
    }));
    const res = formatearEsquema(filas, {
      ruta: "src/tarifas.js",
      totalLineas: 1200,
      etiqueta: "esquema",
      pistaRango: "alrededor de su linea",
    });
    expect(res.vacio).toBe(false);
    expect(res.recortado).toBe(true);
    expect(res.mostradas).toBe(TOPE_FILAS_ESQUEMA);
    expect(res.total).toBe(200);
    expect(res.texto).toContain(`${TOPE_FILAS_ESQUEMA} de 200 definicion(es)`);
    expect(res.texto).toContain(`y ${200 - TOPE_FILAS_ESQUEMA} definicion(es) mas`);
    expect(res.texto).toContain('`buscar` con `en: "src/tarifas.js"`');
    const ultimaEsperada = (TOPE_FILAS_ESQUEMA - 1) * 5 + 1;
    expect(res.texto).toContain(`hasta la linea ${ultimaEsperada} de 1200`);
    expect(res.texto).toContain(`\`desde: ${ultimaEsperada + 1}\``);
  });

  it("corta en TOPE_CARACTERES_ESQUEMA antes de alcanzar TOPE_FILAS_ESQUEMA y mete siempre al menos la primera fila", () => {
    const textoLargo = "export function " + "a".repeat(120) + "() {}";
    const filas = Array.from({ length: 100 }, (_, i) => ({
      desde: i + 1,
      margen: String(i + 1).padStart(5),
      texto: textoLargo,
    }));
    const res = formatearEsquema(filas, {
      ruta: "src/largo.ts",
      totalLineas: 500,
      etiqueta: "esquema",
      pistaRango: "alrededor de su linea",
    });
    expect(res.recortado).toBe(true);
    expect(res.mostradas).toBeLessThan(100);
    expect(res.mostradas).toBeGreaterThan(0);
    // Primera fila entra siempre aunque el tope de caracteres sea diminuto.
    const diminuto = formatearEsquema(filas.slice(0, 3), {
      ruta: "src/largo.ts",
      totalLineas: 10,
      etiqueta: "esquema",
      pistaRango: "alrededor de su linea",
      topeCaracteres: 10,
    });
    expect(diminuto.mostradas).toBe(1);
    expect(diminuto.recortado).toBe(true);
    expect(diminuto.texto).toContain("1|");
    expect(TOPE_CARACTERES_ESQUEMA).toBe(6_000);
  });

  it("recorta lineas que superan TOPE_LINEA_ESQUEMA con puntos suspensivos sin descartar la definicion", () => {
    const firmaLarga = "export function procesar(" + "param: string, ".repeat(20) + "): void {";
    const res = formatearEsquema(
      [{ desde: 10, margen: "   10", texto: firmaLarga }],
      {
        ruta: "src/firma.ts",
        totalLineas: 50,
        etiqueta: "esquema",
        pistaRango: "alrededor de su linea",
      },
    );
    expect(res.mostradas).toBe(1);
    expect(res.recortado).toBe(false);
    const lineaDef = res.texto.split("\n").find((l) => l.startsWith("   10|"))!;
    expect(lineaDef).toBeDefined();
    expect(lineaDef.endsWith(" …")).toBe(true);
    expect(lineaDef.slice("   10|".length).length).toBe(TOPE_LINEA_ESQUEMA + 2);
  });

  it("esquema() incluye constantes de nivel superior en MAYUSCULAS e ignora locales y de una sola letra", () => {
    const codigo = [
      "const IVA = 0.16;",
      "export const MAX_TOKENS = 32_768;",
      "export const MAPA: Record<string, number> = {};",
      "const X = 1;",
      "function calcular() {",
      "  const LOCAL = 1;",
      "  return IVA + LOCAL;",
      "}",
    ];
    const encontradas = esquema(codigo, "src/tarifas.ts").map(([, texto]) => texto);
    expect(encontradas).toContain("const IVA = 0.16;");
    expect(encontradas).toContain("export const MAX_TOKENS = 32_768;");
    expect(encontradas).toContain("export const MAPA: Record<string, number> = {};");
    expect(encontradas).toContain("function calcular() {");
    expect(encontradas).not.toContain("  const LOCAL = 1;");
    expect(encontradas).not.toContain("const X = 1;");
  });

  it("esquema() cubre metodos con receptor en Go, pub/async en Rust, Clase::metodo en C++ y record en Java/C#", () => {
    const go = esquema(
      [
        "package red",
        "type Servidor struct {",
        "  puerto int",
        "}",
        "func (s *Servidor) Iniciar(ctx context.Context) error {",
        "  return nil",
        "}",
        "func (c Config) Validar() bool {",
        "  return true",
        "}",
        "func (m *Mapa[K, V]) Obtener(k K) (V, bool) {",
        "  var cero V",
        "  return cero, false",
        "}",
      ],
      "servidor.go",
    ).map(([, texto]) => texto);
    expect(go).toContain("type Servidor struct {");
    expect(go).toContain("func (s *Servidor) Iniciar(ctx context.Context) error {");
    expect(go).toContain("func (c Config) Validar() bool {");
    expect(go).toContain("func (m *Mapa[K, V]) Obtener(k K) (V, bool) {");

    const rust = esquema(
      [
        "pub struct Cliente<T> {",
        "  datos: T,",
        "}",
        "pub(crate) enum Estado { Listo, Error }",
        "pub trait Almacen {",
        "  fn leer(&self);",
        "}",
        "pub async fn atender(req: Req) -> Res {",
        "  Cliente::nuevo(req)",
        "}",
        "pub(crate) async fn procesar() {}",
        "async fn interno() {}",
      ],
      "cliente.rs",
    ).map(([, texto]) => texto);
    expect(rust).toContain("pub struct Cliente<T> {");
    expect(rust).toContain("pub(crate) enum Estado { Listo, Error }");
    expect(rust).toContain("pub trait Almacen {");
    expect(rust).toContain("pub async fn atender(req: Req) -> Res {");
    expect(rust).toContain("pub(crate) async fn procesar() {}");
    expect(rust).toContain("async fn interno() {}");
    expect(rust).not.toContain("  Cliente::nuevo(req)");

    const cpp = esquema(
      [
        "class Servidor {};",
        "void Servidor::iniciar(int puerto) {",
        "  std::sort(a, b);",
        "  Servidor::auxiliar(puerto);",
        "  return Helper::crear(puerto);",
        "}",
        "const std::string& ns::Cliente::nombre() const {",
        "  return nombre_;",
        "}",
        "Servidor::Servidor(int p) : p_(p) {}",
        "Servidor::~Servidor() {}",
        "int Servidor::puerto() const { return p_; }",
      ],
      "servidor.cpp",
    ).map(([, texto]) => texto);
    expect(cpp).toContain("class Servidor {};");
    expect(cpp).toContain("void Servidor::iniciar(int puerto) {");
    expect(cpp).toContain("const std::string& ns::Cliente::nombre() const {");
    expect(cpp).toContain("Servidor::Servidor(int p) : p_(p) {}");
    expect(cpp).toContain("Servidor::~Servidor() {}");
    expect(cpp).toContain("int Servidor::puerto() const { return p_; }");
    expect(cpp).not.toContain("  std::sort(a, b);");
    expect(cpp).not.toContain("  Servidor::auxiliar(puerto);");
    expect(cpp).not.toContain("  return Helper::crear(puerto);");

    const javaYCs = esquema(
      [
        "record Punto(int x, int y);",
        "public record Persona(String nombre) {",
        "}",
        "public sealed record Resultado(bool Ok) : Base;",
        "internal readonly record struct Par(int A, int B);",
      ],
      "Modelos.cs",
    ).map(([, texto]) => texto);
    expect(javaYCs).toContain("record Punto(int x, int y);");
    expect(javaYCs).toContain("public record Persona(String nombre) {");
    expect(javaYCs).toContain("public sealed record Resultado(bool Ok) : Base;");
    expect(javaYCs).toContain("internal readonly record struct Par(int A, int B);");
  });
});

describe("formatear con sugerirVerCodigo: pista contextual para simbolos de codigo", () => {
  cajaPorPrueba(SIN_GIT);

  it("anade pista de ver_codigo cuando el patron es identificador y hay >= 6 coincidencias en TS/JS/Python", async () => {
    const usos = Array.from({ length: 8 }, (_, i) => `const r${i} = formatearPrecio(${i});`).join("\n") + "\n";
    mkdirSync(dentro("src"), { recursive: true });
    writeFileSync(dentro("src/facturacion.ts"), usos, "utf8");
    const res = await buscar(prueba.caja.raiz, "formatearPrecio", { plazoGitMs: SIN_GIT });
    const texto = await formatear(res, "formatearPrecio", prueba.caja.raiz, {
      plazoGitMs: SIN_GIT,
      sugerirVerCodigo: true,
    });
    expect(texto).toContain("Pista: para ver TODAS las referencias reales de `formatearPrecio`");
    expect(texto).toContain('`ver_codigo` con `que: "referencias", simbolo: "formatearPrecio"`');
  });

  it("NO anade pista si sugerirVerCodigo es false, el patron no es identificador, solo hay .md/.txt o hay < 4 sin recorte", async () => {
    const usos = Array.from({ length: 8 }, (_, i) => `const r${i} = formatearPrecio(${i});`).join("\n") + "\n";
    mkdirSync(dentro("src"), { recursive: true });
    writeFileSync(dentro("src/facturacion.ts"), usos, "utf8");
    writeFileSync(dentro("notas.md"), usos, "utf8");

    const resTs = await buscar(prueba.caja.raiz, "formatearPrecio", { en: "src/*", plazoGitMs: SIN_GIT });
    // 1. sugerirVerCodigo: false (ESCUADRON_SIN_VISION=1)
    expect(await formatear(resTs, "formatearPrecio", prueba.caja.raiz, {
      en: "src/*", plazoGitMs: SIN_GIT, sugerirVerCodigo: false,
    })).not.toContain("ver_codigo");

    // 2. patron no es identificador ("formatearPrecio(" y "hola mundo")
    const resParen = await buscar(prueba.caja.raiz, "formatearPrecio(", { en: "src/*", plazoGitMs: SIN_GIT });
    expect(await formatear(resParen, "formatearPrecio(", prueba.caja.raiz, {
      en: "src/*", plazoGitMs: SIN_GIT, sugerirVerCodigo: true,
    })).not.toContain("ver_codigo");

    writeFileSync(dentro("src/saludo.ts"), Array.from({ length: 6 }, () => "// hola mundo").join("\n") + "\n", "utf8");
    const resEspacio = await buscar(prueba.caja.raiz, "hola mundo", { en: "src/*", plazoGitMs: SIN_GIT });
    expect(await formatear(resEspacio, "hola mundo", prueba.caja.raiz, {
      en: "src/*", plazoGitMs: SIN_GIT, sugerirVerCodigo: true,
    })).not.toContain("ver_codigo");

    // 3. coincidencias solo en .md/.txt
    const resMd = await buscar(prueba.caja.raiz, "formatearPrecio", { en: "*.md", plazoGitMs: SIN_GIT });
    expect(await formatear(resMd, "formatearPrecio", prueba.caja.raiz, {
      en: "*.md", plazoGitMs: SIN_GIT, sugerirVerCodigo: true,
    })).not.toContain("ver_codigo");

    // 4. < 4 coincidencias sin recorte
    writeFileSync(dentro("src/pocos.ts"), "const a = pocoUsado(1);\nconst b = pocoUsado(2);\n", "utf8");
    const resPocos = await buscar(prueba.caja.raiz, "pocoUsado", { plazoGitMs: SIN_GIT });
    expect(await formatear(resPocos, "pocoUsado", prueba.caja.raiz, {
      plazoGitMs: SIN_GIT, sugerirVerCodigo: true,
    })).not.toContain("ver_codigo");
  });
});


