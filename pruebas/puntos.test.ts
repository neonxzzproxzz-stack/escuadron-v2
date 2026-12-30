/**
 * El punto de retorno: el boton de deshacer de la carpeta de trabajo.
 *
 * Por que es lo primero de la lista: el agente escribe, mueve y borra archivos
 * de otra persona sin supervision paso a paso. Sin red debajo, un error del
 * paso 12 no tiene arreglo.
 *
 * Casi todo lo de aqui es el v1 portado, con sus medidas. Lo que se anadio en
 * el v2, cada cosa por un filo concreto:
 *   - un archivo LF tiene que volver LF aunque git tenga autocrlf a nivel de
 *     sistema (la prueba del v1 solo usaba CRLF, que da la vuelta entera);
 *   - un nombre con acentos tiene que salir tal cual en el resumen;
 *   - deshacer NUNCA se lleva el `.git` del usuario;
 *   - una maquina sin git lo DICE, en vez de quedarse sin deshacer en silencio;
 *   - el almacen tiene que salir igual desde otro proceso, porque la CLI es de
 *     un turno y el `--deshacer` llega en otra ejecucion.
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Estas pruebas lanzan `git` de verdad, y eso no cabe en los 5 s que vitest da
 * por defecto cuando la maquina va cargada.
 *
 * [medido, 13-09-2026] Con la bateria entera corriendo en esta maquina (74% de
 * CPU, 441 MB de RAM libres), tres de aqui se caian por tiempo: 7,8 s, 5,1 s y
 * 9,7 s. La misma suite sola: 35/35 en verde. No se toca ninguna asercion --el
 * plazo nunca fue lo que se estaba probando--, solo se le da el tiempo que
 * necesita git.
 */
vi.setConfig({ testTimeout: 30_000 });

import { Banco, ModeloDeMentira, RedEnMemoria, contesta, deTipo, llamada } from "./banco.js";
import { Conversacion } from "../src/bucle.js";
import type { EstadoDeConversacion, Pedir } from "../src/bucle.js";
import { eventosRotos } from "../src/eventos.js";
import { guardarHilo, leerHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";
import { LIMITE_HISTORIAL, historialRoto } from "../src/historial.js";
import { loQueEscribio } from "../src/marcas.js";
import { Puntos, TOPE_DIFERENCIAS, describirCambios } from "../src/puntos.js";
import type { Cambios, RedDeSeguridad } from "../src/puntos.js";
import { repasar } from "../src/sesion.js";

let base: string;
let trabajo: string;
let almacenes: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-puntos-"));
  trabajo = path.join(base, "proyecto");
  almacenes = path.join(base, "puntos");
  mkdirSync(trabajo);
});
afterEach(() => limpiar(base));

/** Borra un temporal. Git deja archivos de solo lectura; que eso no tumbe la prueba. */
function limpiar(carpeta: string): void {
  try {
    rmSync(carpeta, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    /* es un temporal: si se queda, se queda */
  }
}

function escribir(ruta: string, contenido: string | Buffer): void {
  const destino = path.join(trabajo, ruta);
  mkdirSync(path.dirname(destino), { recursive: true });
  writeFileSync(destino, contenido);
}

const leer = (ruta: string) => readFileSync(path.join(trabajo, ruta));
const nuevos = () => new Puntos(trabajo, { almacenes });

/** Git del repositorio DEL USUARIO, para comprobar que no se toca. */
function gitDelUsuario(...args: string[]): string {
  return gitEn(trabajo, ...args);
}

function gitEn(carpeta: string, ...args: string[]): string {
  return spawnSync("git", args, { cwd: carpeta, encoding: "utf8" }).stdout.trim();
}

/*
 * El repositorio del usuario es preparacion: lo que se prueba es que los puntos no
 * lo tocan. Se hace una vez (`hacerElDelUsuario`: init, add y commit, 3 ordenes de
 * git, y cada una es un proceso) y cada prueba copia su `.git` y su archivo, sin
 * lanzar git. Es el mismo repositorio, con el mismo commit. Lo que se mira antes y
 * despues sigue saliendo de git, en la copia.
 */
let plantillaDelUsuario: string;
function hacerElDelUsuario(): void {
  beforeAll(() => {
    plantillaDelUsuario = mkdtempSync(path.join(tmpdir(), "escuadron-puntos-usuario-"));
    writeFileSync(path.join(plantillaDelUsuario, "suyo.txt"), "del usuario\n");
    gitEn(plantillaDelUsuario, "init", "-q");
    gitEn(plantillaDelUsuario, "add", "-A");
    gitEn(plantillaDelUsuario, "-c", "user.name=Samuel", "-c", "user.email=s@ejemplo.com",
      "commit", "-qm", "el commit del usuario");
  });
  afterAll(() => limpiar(plantillaDelUsuario));
}

function repoDelUsuario(): void {
  cpSync(path.join(plantillaDelUsuario, ".git"), path.join(trabajo, ".git"), { recursive: true });
  escribir("suyo.txt", "del usuario\n");
}

// ─────────────────────────────────────────────────────────────────────────────

describe("crear un punto", () => {
  it("devuelve un identificador, y el repositorio vive FUERA de la carpeta", () => {
    escribir("hola.ts", "console.log('hola')\n");
    const p = nuevos();
    expect(p.disponible).toBe(true);

    const punto = p.crear("antes de la tarea");
    expect(punto).toMatch(/^[0-9a-f]{40}$/);
    // Le hemos metido un repositorio en su carpeta: justo lo que no se hace.
    expect(existsSync(path.join(trabajo, ".git"))).toBe(false);
    expect(existsSync(p.almacen)).toBe(true);
    expect(path.relative(trabajo, p.almacen).startsWith("..")).toBe(true);
  });

  it("un turno sin cambios tambien tiene su punto", () => {
    // Sin `--allow-empty`, el segundo turno seguido se quedaria sin sitio al que
    // volver.
    escribir("a.txt", "a\n");
    const p = nuevos();
    const uno = p.crear("uno");
    const dos = p.crear("dos");
    expect(uno).toBeTruthy();
    expect(dos).toBeTruthy();
    expect(dos).not.toBe(uno);
  });
});

describe("el repositorio del usuario no se toca", () => {
  hacerElDelUsuario();

  it("ni su historia, ni su HEAD, ni su area de preparacion", () => {
    repoDelUsuario();
    const antesLog = gitDelUsuario("log", "--oneline");
    const antesHead = gitDelUsuario("rev-parse", "HEAD");
    // Un cambio suyo a medias, sin confirmar: lo mas facil de estropear.
    escribir("suyo.txt", "a medias\n");
    escribir("borrador.txt", "sin anadir\n");

    nuevos().crear("antes de la tarea");

    expect(gitDelUsuario("log", "--oneline")).toBe(antesLog);
    expect(gitDelUsuario("rev-parse", "HEAD")).toBe(antesHead);
    expect(leer("suyo.txt").toString()).toBe("a medias\n");
    expect(gitDelUsuario("diff", "--cached", "--name-only")).toBe("");
  });

  it("y deshacer no se lleva su .git", () => {
    // El peor fallo posible de todo el modulo: `git clean` sobre el arbol de
    // trabajo borrando el repositorio de verdad del usuario. Lo unico que lo
    // impide es que `.git/` este en las exclusiones del repositorio en la
    // sombra, asi que se prueba explicitamente.
    repoDelUsuario();
    const antesHead = gitDelUsuario("rev-parse", "HEAD");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("invento.ts", "x\n");

    p.volverA(punto);

    expect(existsSync(path.join(trabajo, ".git", "HEAD"))).toBe(true);
    expect(gitDelUsuario("rev-parse", "HEAD")).toBe(antesHead);
    expect(existsSync(path.join(trabajo, "invento.ts"))).toBe(false);
  });
});

describe("que cambio desde un punto", () => {
  it("recien hecho, nada", () => {
    escribir("a.txt", "a\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    expect(p.cambiosDesde(punto).archivos).toBe(0);
    expect(describirCambios(p.cambiosDesde(punto))).toBe("sin cambios");
  });

  it("cuenta archivos y lineas, y dice cuales", () => {
    escribir("base.txt", "x\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("uno.ts", "a\n");
    escribir("dos.ts", "b\n");

    const cambios = p.cambiosDesde(punto);
    expect(cambios.archivos).toBe(2);
    expect(cambios.anadidas).toBe(2);
    expect(new Set(cambios.rutas)).toEqual(new Set(["uno.ts", "dos.ts"]));
    expect(describirCambios(cambios)).toBe("2 archivos, +2 -0");
  });

  it("cada archivo con sus cuentas (un binario, sin lineas), y lo que tenia en el punto", () => {
    // [usuario, 18-11] La tarjeta «Editó 2 archivos» del cierre: cada uno con lo suyo.
    escribir("edita.ts", "uno\ndos\n");
    escribir("borra.txt", "adios\n");
    escribir("con espacio ñ.md", "a\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("edita.ts", "uno\ntres\ncuatro\n");
    rmSync(path.join(trabajo, "borra.txt"));
    escribir("nuevo.md", "# hola\n");
    escribir("con espacio ñ.md", "a\nb\n");
    writeFileSync(path.join(trabajo, "imagen.bin"), Buffer.from([0, 1, 2, 0, 3]));

    const cambios = p.cambiosDesde(punto);
    expect(cambios.porArchivo).toEqual([
      { ruta: "borra.txt", anadidas: 0, quitadas: 1 },
      { ruta: "con espacio ñ.md", anadidas: 1, quitadas: 0 },
      { ruta: "edita.ts", anadidas: 2, quitadas: 1 },
      { ruta: "imagen.bin", anadidas: null, quitadas: null },
      { ruta: "nuevo.md", anadidas: 1, quitadas: 0 },
    ]);
    // Lo que habia: byte a byte, y nada para lo que no existia.
    const antes = p.contenidosEn(punto, ["edita.ts", "borra.txt", "nuevo.md", "con espacio ñ.md"]);
    expect(antes.get("edita.ts")?.toString()).toBe("uno\ndos\n");
    expect(antes.get("borra.txt")?.toString()).toBe("adios\n");
    expect(antes.get("con espacio ñ.md")?.toString()).toBe("a\n");
    expect(antes.get("nuevo.md")).toBe(null);
    // Un punto que no es un hash no llega a git.
    expect(p.contenidosEn("--hard", ["edita.ts"]).size).toBe(0);
  });

  it("un nombre con acentos sale tal cual, no escapado", () => {
    // Sin `core.quotepath=false`, git lo devuelve como "a\303\261o.txt" entre
    // comillas, y la ruta que se le ensena al usuario no existe.
    escribir("base.txt", "x\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("año.txt", "ñ\n");
    expect(p.cambiosDesde(punto).rutas).toEqual(["año.txt"]);
  });

  it("node_modules no entra en los puntos", () => {
    // Sin la lista de basura, el primer punto de un proyecto de Node copia
    // decenas de miles de archivos y el agente parece colgado antes de empezar.
    escribir("node_modules/grande.js", "x".repeat(5000));
    escribir("codigo.ts", "a\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("node_modules/otro.js", "y");
    expect(p.cambiosDesde(punto).archivos).toBe(0);
  });

  it("un punto inventado o vacio no revienta", () => {
    escribir("a.txt", "a\n");
    const p = nuevos();
    p.crear("antes");
    expect(p.cambiosDesde("0".repeat(40)).archivos).toBe(0);
    expect(p.cambiosDesde("").archivos).toBe(0);
  });
});

describe("volver a un punto", () => {
  it("lo editado vuelve, lo borrado vuelve, lo creado desaparece", () => {
    escribir("lo_edita.ts", "original\n");
    escribir("lo_borra.ts", "me van a borrar\n");
    const p = nuevos();
    const punto = p.crear("antes")!;

    escribir("lo_edita.ts", "pisado\n");
    rmSync(path.join(trabajo, "lo_borra.ts"));
    escribir("sub/invento.ts", "x\n");

    expect(p.volverA(punto)).toBeTruthy();
    expect(leer("lo_edita.ts").toString()).toBe("original\n");
    expect(existsSync(path.join(trabajo, "lo_borra.ts"))).toBe(true);
    expect(existsSync(path.join(trabajo, "sub", "invento.ts"))).toBe(false);
  });

  it("deshacer tambien se deshace", () => {
    // Un deshacer que no se puede deshacer da mas miedo que no tener ninguno.
    escribir("a.ts", "antes\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("a.ts", "lo que hizo el agente\n");

    const rescate = p.volverA(punto);
    expect(rescate).toBeTruthy();
    expect(leer("a.ts").toString()).toBe("antes\n");

    p.volverA(rescate!);
    expect(leer("a.ts").toString()).toBe("lo que hizo el agente\n");
  });

  it("un punto que no existe se dice, y la carpeta no se toca", () => {
    // Antes, un hash mal copiado creaba el rescate, fallaba el reset y la CLI
    // decia "no pude" sin decir por que. Y si el rescate fallaba pero el reset
    // no, decia "no pude" habiendo deshecho: las dos cosas mienten.
    escribir("a.ts", "a\n");
    const p = nuevos();
    p.crear("antes");
    escribir("a.ts", "cambiado\n");

    expect(p.volverA("0".repeat(40))).toBeNull();
    expect(p.motivoAlVolver).toContain("no existe");
    expect(leer("a.ts").toString()).toBe("cambiado\n");
    // Un hash mal copiado no apaga la red del resto de la sesion.
    expect(p.apagado).toBe(false);
  });

  it("no duplica secretos (.env, claves) en el repo sombra, pero conserva .env.example y no borra .env al deshacer (Hallazgo #11)", () => {
    // Hallazgo #11: las herramientas ya impiden editar/borrar secretos, y copiarlos
    // con `git add -f` dejaba copias en claro acumuladas en el historial sombra.
    escribir(".gitignore", ".env\n");
    escribir(".env", "CLAVE=de-verdad\n");
    escribir("privada.pem", "-----BEGIN PRIVATE KEY-----\n");
    escribir("config/secrets.json", '{"token":"secreto"}\n');
    escribir(".env.example", "CLAVE=\n");
    escribir("a.ts", "a\n");
    const p = nuevos();
    const punto = p.crear("antes")!;

    // El arbol guardado en el repo sombra NO debe contener ningun archivo secreto.
    const rastreados = spawnSync("git", ["--git-dir", p.almacen, "ls-tree", "-r", "--name-only", punto], {
      encoding: "utf8",
    }).stdout.split(/\r?\n/).filter(Boolean);
    expect(rastreados).not.toContain(".env");
    expect(rastreados).not.toContain("privada.pem");
    expect(rastreados).not.toContain("config/secrets.json");
    expect(rastreados).toContain(".env.example");
    expect(rastreados).toContain("a.ts");

    // Al deshacer, `.env` y `privada.pem` siguen intactos en disco (clean no borra excluidos)
    // y `.env.example` + `a.ts` si se restauran.
    escribir("a.ts", "cambiado\n");
    escribir(".env.example", "ROTO=\n");
    expect(p.volverA(punto)).toBeTruthy();
    expect(leer(".env").toString()).toBe("CLAVE=de-verdad\n");
    expect(leer("privada.pem").toString()).toContain("BEGIN PRIVATE KEY");
    expect(leer(".env.example").toString()).toBe("CLAVE=\n");
    expect(leer("a.ts").toString()).toBe("a\n");
  });

  it("lo de .vscode tambien vuelve: es configuracion del usuario, no basura regenerable", () => {
    escribir(".vscode/settings.json", "{}\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir(".vscode/settings.json", '{"pisado": true}\n');
    p.volverA(punto);
    expect(leer(".vscode/settings.json").toString()).toBe("{}\n");
  });

  it("la historia enumera los puntos, tambien el rescate de un deshacer", () => {
    // Si el hash se pierde --un Ctrl+C, una terminal cerrada-- esta es la unica
    // forma de encontrar a donde volver.
    escribir("a.ts", "a\n");
    const p = nuevos();
    const uno = p.crear("antes de: uno")!;
    escribir("a.ts", "b\n");
    const rescate = p.volverA(uno)!;

    const historia = p.historia();
    expect(historia.map((h) => h.punto)).toEqual(expect.arrayContaining([uno, rescate]));
    expect(historia.find((h) => h.punto === uno)?.etiqueta).toBe("antes de: uno");
    expect(new Set(historia.map((h) => h.punto)).size).toBe(historia.length);
  });

  it("deja node_modules donde estaba", () => {
    // `clean` no toca lo excluido: borrar node_modules seria correcto para git
    // y un desastre para quien tenga que reinstalarlo.
    escribir("codigo.ts", "a\n");
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("node_modules/instalado.js", "no me borres\n");
    p.volverA(punto);
    expect(existsSync(path.join(trabajo, "node_modules", "instalado.js"))).toBe(true);
  });
});

describe("vuelve byte a byte", () => {
  it("con CRLF y acentos", () => {
    const crudo = Buffer.from("año\r\nsegunda línea\r\n", "utf8");
    escribir("raro.txt", crudo);
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("raro.txt", "pisado\n");
    p.volverA(punto);
    expect(leer("raro.txt").equals(crudo)).toBe(true);
  });

  it("y con LF, aunque git tenga autocrlf a nivel de sistema", () => {
    // Git para Windows trae `core.autocrlf=true` a nivel de SISTEMA (visto en
    // esta maquina con `git config --system --list`) y el repositorio en la
    // sombra lo hereda. Un archivo CRLF da la vuelta entera y sale igual, asi
    // que una prueba solo con CRLF --como la del v1-- no ve lo que le pase a un
    // archivo LF.
    //
    // [medido, 12-09-2026] Con un repositorio en la sombra heredando el
    // autocrlf del sistema, "uno\ndos\n" volvio como "uno\r\ndos\r\n". Con
    // `-c core.autocrlf=false` en cada orden, los dos archivos vuelven intactos.
    // Deshacer que cambia los finales de linea de todo lo que toca no es
    // deshacer: es otro diff de mil lineas.
    const crudo = Buffer.from("uno\ndos\n", "utf8");
    escribir("lf.ts", crudo);
    const p = nuevos();
    const punto = p.crear("antes")!;
    escribir("lf.ts", "pisado\n");
    p.volverA(punto);
    expect(leer("lf.ts").equals(crudo)).toBe(true);
  });
});

/**
 * `RedEnMemoria` (banco.ts) hace de red sin git en las pruebas de la conversacion,
 * la sesion y la ventana que miran lo que vuelve al disco y lo que se cuenta. Esto
 * es lo que la sostiene: lo mismo en las dos carpetas, con git de verdad en una y
 * en memoria en la otra, sale igual. Un archivo editado, uno borrado y uno creado
 * en una carpeta nueva: lo que esas pruebas hacen y miran.
 */
describe("la red en memoria de las pruebas", () => {
  /** Las carpetas y los archivos de una carpeta, con su contenido, sin lo que ninguna red guarda. */
  function arbol(carpeta: string, prefijo = ""): string[] {
    const salida: string[] = [];
    for (const entrada of readdirSync(path.join(carpeta, prefijo), { withFileTypes: true })) {
      const relativa = prefijo ? `${prefijo}/${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) salida.push(`${relativa}/`, ...arbol(carpeta, relativa));
      else salida.push(`${relativa} = ${readFileSync(path.join(carpeta, relativa), "utf8")}`);
    }
    return salida.sort();
  }

  it("cuenta y devuelve lo mismo que la de git", () => {
    const enMemoria = path.join(base, "en-memoria");
    mkdirSync(enMemoria);
    const enLasDos = (hacer: (carpeta: string) => void): void => [trabajo, enMemoria].forEach(hacer);
    const escribirEn = (carpeta: string, ruta: string, texto: string): void => {
      mkdirSync(path.dirname(path.join(carpeta, ruta)), { recursive: true });
      writeFileSync(path.join(carpeta, ruta), texto);
    };
    enLasDos((c) => {
      escribirEn(c, "lo_edita.ts", "uno\ndos\n");
      escribirEn(c, "lo_borra.ts", "me van a borrar\n");
      escribirEn(c, "sub/queda.md", "# queda\n");
    });
    const git = nuevos();
    const memoria = new RedEnMemoria(enMemoria);
    const deGit = git.crear("antes")!;
    const deMemoria = memoria.crear();
    expect(deMemoria).toMatch(/^[0-9a-f]{40}$/);
    const antes = arbol(enMemoria);

    enLasDos((c) => {
      escribirEn(c, "lo_edita.ts", "uno\ntres\ncuatro\n");
      rmSync(path.join(c, "lo_borra.ts"));
      escribirEn(c, "sub/nueva/invento.ts", "x\n");
    });
    const despues = arbol(enMemoria);
    expect(arbol(trabajo)).toEqual(despues);
    expect(memoria.cambiosDesde(deMemoria)).toEqual(git.cambiosDesde(deGit));
    const preguntadas = ["lo_edita.ts", "lo_borra.ts", "sub/nueva/invento.ts", "sub/queda.md"];
    expect(memoria.contenidosEn(deMemoria, preguntadas)).toEqual(git.contenidosEn(deGit, preguntadas));

    // Deshacer: lo creado se va con su carpeta, y lo demas vuelve.
    const rescateDeGit = git.volverA(deGit);
    const rescateDeMemoria = memoria.volverA(deMemoria);
    expect(rescateDeGit).toBeTruthy();
    expect(rescateDeMemoria).toMatch(/^[0-9a-f]{40}$/);
    expect(arbol(trabajo)).toEqual(antes);
    expect(arbol(enMemoria)).toEqual(antes);

    // Rehacer, con el rescate.
    expect(git.volverA(rescateDeGit!)).toBeTruthy();
    expect(memoria.volverA(rescateDeMemoria!)).toBeTruthy();
    expect(arbol(trabajo)).toEqual(despues);
    expect(arbol(enMemoria)).toEqual(despues);

    // Un punto que no es suyo no vuelve, lo dice, y no toca nada.
    expect(memoria.volverA(deGit)).toBeNull();
    expect(memoria.motivoAlVolver).toContain("no existe");
    expect(arbol(enMemoria)).toEqual(despues);
  });
});

describe("cada carpeta lo suyo", () => {
  it("dos carpetas de trabajo no comparten puntos", () => {
    const otra = path.join(base, "otro");
    mkdirSync(otra);
    writeFileSync(path.join(trabajo, "a.ts"), "a\n");
    writeFileSync(path.join(otra, "b.ts"), "b\n");

    const a = new Puntos(trabajo, { almacenes });
    const b = new Puntos(otra, { almacenes });
    const pa = a.crear("en a")!;
    const pb = b.crear("en b")!;
    expect(a.almacen).not.toBe(b.almacen);

    writeFileSync(path.join(otra, "b.ts"), "cambiado\n");
    expect(a.cambiosDesde(pa).archivos).toBe(0);
    expect(b.cambiosDesde(pb).archivos).toBe(1);
  });

  it("y la misma carpeta encuentra sus puntos desde otro proceso", () => {
    // La CLI es de un turno: el `--deshacer` llega en OTRA ejecucion. Si el
    // almacen no saliera siempre igual de la ruta, no habria a donde volver.
    escribir("a.ts", "a\n");
    const primero = new Puntos(trabajo, { almacenes });
    const punto = primero.crear("antes")!;
    escribir("a.ts", "pisado\n");

    const segundo = new Puntos(trabajo, { almacenes });
    expect(segundo.almacen).toBe(primero.almacen);
    expect(segundo.volverA(punto)).toBeTruthy();
    expect(leer("a.ts").toString()).toBe("a\n");
  });
});

describe("cuando no se puede", () => {
  it("una carpeta demasiado grande se rinde en vez de hacer esperar", () => {
    // [medido, v1] La carpeta de Descargas de aquella maquina tenia 33.000
    // archivos y 3,4 GB. Si el primer punto la recorre entera, el usuario se
    // come medio minuto de espera antes de cada turno sin saber por que.
    escribir("algo.txt", "x\n");
    const p = new Puntos(trabajo, { almacenes, topePrimerPunto: 1 });
    expect(p.crear("antes")).toBeNull();
    expect(p.motivo).toContain("demasiado grande");
    expect(p.motivo).toContain(path.basename(trabajo));
    expect(p.apagado).toBe(true);
    // Apagado para no reintentarlo en cada turno.
    expect(p.crear("otra vez")).toBeNull();
  });

  it("una maquina sin git lo dice, y nada revienta", () => {
    // En el v1, sin git no habia deshacer y NO se decia: el motivo se quedaba
    // vacio y el aviso no salia. Un usuario sin red y sin saberlo es lo peor
    // de los dos mundos.
    escribir("a.txt", "a\n");
    const p = new Puntos(trabajo, { almacenes, git: "git-que-no-existe" });
    expect(p.disponible).toBe(false);
    expect(p.crear("da igual")).toBeNull();
    expect(p.motivo).toContain("git");
    expect(p.cambiosDesde("loquesea").archivos).toBe(0);
    expect(p.volverA("loquesea")).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Enganchado al bucle
// ─────────────────────────────────────────────────────────────────────────────

/** Los archivos de una carpeta, con ruta relativa y ordenados. */
function listado(carpeta: string, prefijo = ""): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
    const relativa = prefijo ? `${prefijo}/${entrada.name}` : entrada.name;
    if (entrada.isDirectory()) salida.push(...listado(path.join(carpeta, entrada.name), relativa));
    else salida.push(relativa);
  }
  return salida.sort();
}

/**
 * Anota cada peticion de punto y COMO estaba la carpeta en ese momento.
 *
 * Lo segundo es lo que de verdad se prueba: un punto creado despues de escribir
 * devuelve al estado ya cambiado, y entonces el boton de deshacer esta ahi pero
 * no deshace nada. Guardando el listado en cada llamada se ve el ORDEN, que es
 * justo lo que un "se llamo a crear" no demuestra.
 */
class EspiaDePuntos implements RedDeSeguridad {
  readonly vistas: string[][] = [];

  constructor(private readonly carpeta: string, public motivo = "") {}

  crear(): string | null {
    this.vistas.push(listado(this.carpeta));
    return this.motivo ? null : `punto${this.vistas.length}`;
  }

  cambiosDesde(): Cambios {
    return { archivos: 0, anadidas: 0, quitadas: 0, rutas: [], porArchivo: [] };
  }

  readonly motivoAlVolver = "";

  volverA(): string | null {
    return null;
  }

  get veces(): number {
    return this.vistas.length;
  }
}

/**
 * Una red sin git, para las pruebas que miran DONDE cuelga cada punto (de que
 * mensaje, y que se ensena al volver) y no lo que guarda: cada punto, un hash de
 * 40 como los de git (con otro, `leerHilo` rechaza el hilo), y volver siempre
 * puede, sin tocar el disco. Lo que guarda y devuelve git lo prueban las de
 * arriba, y las que miran el disco, con git de verdad.
 */
class RedSinGit implements RedDeSeguridad {
  readonly motivo = "";
  readonly motivoAlVolver = "";

  crear(): string {
    return randomBytes(20).toString("hex");
  }

  cambiosDesde(): Cambios {
    return { archivos: 0, anadidas: 0, quitadas: 0, rutas: [], porArchivo: [] };
  }

  volverA(): string {
    return this.crear();
  }
}

describe("enganchado al bucle", () => {
  let banco: Banco;
  beforeEach(() => (banco = new Banco()));
  afterEach(() => banco.cerrar());

  const escribe = (ruta: string) => contesta("", [llamada("escribir_archivo", { ruta, contenido: "# x\n" })]);
  const termina = (resumen = "Ya.") => contesta("", [llamada("terminar", { resumen })]);

  async function turno(red: RedDeSeguridad, modelo: ModeloDeMentira, maxPasos = 8) {
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)", red);
    const salida = await conversacion.turno("haz algo", {
      maxPasos,
      alEvento: (e) => banco.eventos.push(e),
    });
    return { conversacion, salida };
  }

  it("se crea ANTES del primer cambio del disco, nunca despues", async () => {
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(escribe("notas.md"), termina()));

    expect(espia.veces).toBe(1);
    // Lo que prueba el orden: cuando se tomo el punto, el archivo no existia.
    expect(espia.vistas[0]).not.toContain("notas.md");
    expect(existsSync(path.join(banco.carpeta, "notas.md"))).toBe(true);
  });

  it("el cierre trae cada archivo con su diff desde el punto; un .env y un binario, sin el", async () => {
    // [usuario, 18-11, con una captura de Claude Code] «Editó 2 archivos +215 −111»,
    // que se abre y ensena lo de cada uno. Un `correr` tambien cambia archivos: salen.
    writeFileSync(path.join(banco.carpeta, "existia.md"), "uno\ndos\n");
    writeFileSync(path.join(banco.carpeta, "borra.txt"), "adios\n");
    writeFileSync(path.join(banco.carpeta, ".env"), "A=1\n");
    const guion =
      "const fs = require('fs'); fs.appendFileSync('.env', 'B=2\\n'); fs.writeFileSync('a.bin', Buffer.from([0, 1, 0])); " +
      "fs.writeFileSync('existia.md', 'uno\\ntres\\n'); fs.rmSync('borra.txt')";
    writeFileSync(path.join(banco.carpeta, "cambia.js"), guion);
    const modelo = new ModeloDeMentira(
      escribe("nuevo.md"),
      contesta("", [llamada("correr", { comando: "node cambia.js" })]),
      termina(),
    );
    await turno(new RedEnMemoria(banco.carpeta), modelo);

    const fin = deTipo(banco.eventos, "fin")[0]!;
    const porRuta = new Map((fin.cambios?.porArchivo ?? []).map((a) => [a.ruta, a]));
    expect([...porRuta.keys()]).toEqual([".env", "a.bin", "borra.txt", "existia.md", "nuevo.md"]);
    expect(porRuta.get("existia.md")).toMatchObject({ anadidas: 1, quitadas: 1, cambio: { creado: false, anadidas: 1, quitadas: 1 } });
    expect(porRuta.get("nuevo.md")).toMatchObject({ anadidas: 1, quitadas: 0, cambio: { creado: true, anadidas: 1 } });
    expect(porRuta.get("borra.txt")).toMatchObject({ quitadas: 1, borrado: true, cambio: { quitadas: 1 } });
    // Lo que no se ensena dice por que, y no lleva diff: el de un .env llevaria sus claves a la ventana.
    expect(porRuta.get(".env")?.sinVer).toMatch(/claves/);
    expect(porRuta.get(".env")).not.toHaveProperty("cambio");
    expect(porRuta.get("a.bin")).toMatchObject({ anadidas: null, sinVer: expect.stringMatching(/binario/) });
    expect(porRuta.get("a.bin")).not.toHaveProperty("cambio");
  });

  it("pasado el tope de diffs, los demas archivos salen con sus cuentas y sin diff, diciendolo", async () => {
    const muchos = TOPE_DIFERENCIAS + 2;
    const guion = `const fs = require('fs'); for (let i = 0; i < ${muchos}; i++) fs.writeFileSync('f' + String(i).padStart(2, '0') + '.txt', 'x\\n')`;
    writeFileSync(path.join(banco.carpeta, "muchos.js"), guion);
    await turno(new RedEnMemoria(banco.carpeta), new ModeloDeMentira(contesta("", [llamada("correr", { comando: "node muchos.js" })]), termina()));

    const archivos = deTipo(banco.eventos, "fin")[0]!.cambios!.porArchivo!;
    expect(archivos).toHaveLength(muchos);
    expect(archivos.filter((a) => a.cambio)).toHaveLength(TOPE_DIFERENCIAS);
    const sinDiff = archivos.filter((a) => !a.cambio);
    expect(sinDiff.map((a) => a.anadidas)).toEqual([1, 1]);
    for (const a of sinDiff) expect(a.sinVer).toMatch(/12/);
  });

  it("una sola vez por turno, aunque escriba muchas veces", async () => {
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(escribe("a.md"), escribe("b.md"), termina()));
    expect(espia.veces).toBe(1);
  });

  it("un saludo no paga punto", async () => {
    // [medido, v1] Crearlo al empezar el turno costaba 0,55 s en un proyecto
    // normal y hasta 25 s la primera vez en uno grande -- y se lo cobraba
    // tambien a quien solo decia "hola".
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(contesta("Buenas.")));
    expect(espia.veces).toBe(0);
  });

  it("un turno que solo lee tampoco", async () => {
    writeFileSync(path.join(banco.carpeta, "existe.md"), "# hola\n");
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(
      contesta("", [llamada("listar", {}), llamada("leer_archivo", { ruta: "existe.md" })]),
      termina(),
    ));
    expect(espia.veces).toBe(0);
  });

  it("correr tambien cuenta: un comando escribe", async () => {
    // `node guion.js` crea archivos. La lista de lo inofensivo se declara al
    // reves justo por esto: `correr` no parece escribir, y escribe.
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(
      contesta("", [llamada("correr", { comando: "node -e 1" })]),
      termina(),
    ));
    expect(espia.veces).toBe(1);
  });

  it("cada turno tiene el suyo", async () => {
    const espia = new EspiaDePuntos(banco.carpeta);
    const modelo = new ModeloDeMentira(escribe("a.md"), termina(), escribe("b.md"), termina());
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)", espia);
    await conversacion.turno("uno", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno("dos", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    expect(espia.veces).toBe(2);
  });

  it("sin red, lo avisa UNA vez y el turno sigue", async () => {
    // Un aviso que salta en cada escritura se acaba ignorando. Y un turno que
    // muere porque no hay deshacer es peor que un turno sin deshacer.
    const espia = new EspiaDePuntos(banco.carpeta, "no hay git en esta maquina");
    const { salida } = await turno(espia, new ModeloDeMentira(escribe("a.md"), escribe("b.md"), termina()));

    const avisos = deTipo(banco.eventos, "aviso").filter((a) => a.texto.includes("no hay git"));
    expect(avisos).toHaveLength(1);
    expect(salida).toBe("Ya.");
    expect(existsSync(path.join(banco.carpeta, "b.md"))).toBe(true);
  });

  it("el cierre lleva el punto, y los invariantes aguantan", async () => {
    const espia = new EspiaDePuntos(banco.carpeta);
    const { conversacion } = await turno(espia, new ModeloDeMentira(escribe("a.md"), termina()));

    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin.punto).toBe("punto1");
    expect(fin.cambios).toBeDefined();
    expect(historialRoto(conversacion.mensajes)).toBe("");
    expect(eventosRotos(banco.eventos)).toBe("");
  });

  it("agotarse tambien deja el punto: es cuando mas falta hace", async () => {
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(escribe("a.md"), escribe("b.md")), 2);
    const error = deTipo(banco.eventos, "error")[0]!;
    expect(error.punto).toBe("punto1");
  });

  it("y si el API se cae a mitad, el error tambien lo lleva", async () => {
    // El modelo de mentira revienta cuando se le acaba el guion: es un API que
    // se cae despues de haber escrito.
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(escribe("a.md")));
    const error = deTipo(banco.eventos, "error")[0]!;
    expect(error.punto).toBe("punto1");
  });

  it("el punto se anuncia en cuanto existe: un Ctrl+C a mitad no se lleva el hash", async () => {
    // Si solo viajara en el cierre, un turno interrumpido dejaria la carpeta
    // cambiada, el punto creado, y al usuario sin saber a donde volver.
    const espia = new EspiaDePuntos(banco.carpeta);
    await turno(espia, new ModeloDeMentira(escribe("a.md"), termina()));

    const anuncios = deTipo(banco.eventos, "punto");
    expect(anuncios).toHaveLength(1);
    expect(anuncios[0]!.punto).toBe("punto1");
    const tipos = banco.eventos.map((e) => e.tipo);
    expect(tipos.indexOf("punto")).toBeLessThan(tipos.indexOf("resultado"));
  });

  it("un borrar que el usuario niega no paga punto: no se va a tocar nada", async () => {
    writeFileSync(path.join(banco.carpeta, "queda.md"), "# queda\n");
    const espia = new EspiaDePuntos(banco.carpeta);
    const conversacion = new Conversacion(banco.caja, new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "queda.md" })]),
      termina(),
    ).pedir, "(de mentira)", espia);
    await conversacion.turno("borra", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async () => false,
    });
    expect(espia.veces).toBe(0);
  });

  it("de punta a punta: turno real, git real, y deshace de verdad", async () => {
    writeFileSync(path.join(banco.carpeta, "existia.md"), "# de antes\n");
    const red = new Puntos(banco.carpeta, { almacenes });
    await turno(red, new ModeloDeMentira(escribe("nuevo.md"), termina()));

    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin.punto).toMatch(/^[0-9a-f]{40}$/);
    expect(fin.cambios?.archivos).toBe(1);
    expect(fin.cambios?.rutas).toEqual(["nuevo.md"]);

    expect(red.volverA(fin.punto!)).toBeTruthy();
    expect(existsSync(path.join(banco.carpeta, "nuevo.md"))).toBe(false);
    expect(existsSync(path.join(banco.carpeta, "existia.md"))).toBe(true);
  });
});

/**
 * Deshacer desde la ventana: el boton de cada mensaje con punto (usuario,
 * 25-09-2026: «un boton en cada punto de retorno como claude»; solo los
 * archivos). Vuelve la conversacion, no la CLI: el punto tiene que ser de ESTA
 * conversacion --detras hay un `reset --hard` sobre la carpeta de alguien--, y
 * el modelo tiene que enterarse, porque su historial sigue diciendo que esos
 * archivos existen.
 */
describe("deshacer desde la conversacion, entre turnos", () => {
  let banco: Banco;
  beforeEach(() => (banco = new Banco()));
  afterEach(() => banco.cerrar());

  const escribe = (ruta: string) => contesta("", [llamada("escribir_archivo", { ruta, contenido: "# x\n" })]);
  const termina = (resumen = "Ya.") => contesta("", [llamada("terminar", { resumen })]);
  const existe = (ruta: string) => existsSync(path.join(banco.carpeta, ruta));
  const conRed = (modelo: { pedir: Pedir }, red: RedDeSeguridad) =>
    new Conversacion(banco.caja, modelo.pedir, "(de mentira)", red);
  const conGit = (modelo: { pedir: Pedir }) => conRed(modelo, new Puntos(banco.carpeta, { almacenes }));
  const turnoDe = (c: Conversacion, texto: string) =>
    c.turno(texto, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
  const puntos = () => deTipo(banco.eventos, "punto").map((p) => p.punto);
  /** El mensaje de usuario que vio el modelo en su llamada numero `n` (desde 0). */
  const vioEnLaLlamada = (modelo: ModeloDeMentira, n: number) =>
    modelo.vistos[n]!.filter((m) => m.role === "user").at(-1)!.content;

  it("vuelve a antes del mensaje: lo que escribio ese turno desaparece, y dice que cambio", async () => {
    writeFileSync(path.join(banco.carpeta, "existia.md"), "# de antes\n");
    const c = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(c, "crea\n  nuevo.md");

    const vuelta = c.volverA(puntos()[0]!);

    expect(vuelta).toMatchObject({ tipo: "deshecho", antesDe: "crea nuevo.md" });
    expect("tipo" in vuelta && vuelta.cambios.rutas).toEqual(["nuevo.md"]);
    expect("tipo" in vuelta && vuelta.cambios.texto).toContain("1 archivo");
    expect(existe("nuevo.md")).toBe(false);
    expect(existe("existia.md")).toBe(true);
  });

  it("solo a un punto de ESTA conversacion: uno del mismo almacen pero ajeno no toca nada", async () => {
    // Detras hay un `reset --hard`. Si valiera cualquier hash del almacen, una
    // peticion con uno viejo --de otra sesion, de la CLI-- devolveria la carpeta
    // a donde nadie ha pedido en esta conversacion.
    const ajeno = new Puntos(banco.carpeta, { almacenes }).crear("de otra sesion")!;
    expect(ajeno).toMatch(/^[0-9a-f]{40}$/);
    const c = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(c, "crea nuevo.md");

    for (const punto of [ajeno, ajeno.slice(0, 12), "--hard", ""]) {
      const vuelta = c.volverA(punto);
      expect(vuelta, punto).toEqual({ motivo: expect.stringContaining("no es de esta conversacion") });
      expect(c.cambiosAlVolver(punto), punto).toEqual({ motivo: expect.stringContaining("no es de esta conversacion") });
    }
    expect(existe("nuevo.md")).toBe(true);
  });

  it("con un turno en marcha no se vuelve: ese turno esta escribiendo", async () => {
    const modelo = new ModeloDeMentira(escribe("nuevo.md"));
    let segunda: () => void = () => {};
    const llegoLaSegunda = new Promise<void>((listo) => (segunda = listo));
    // La primera llamada escribe (y crea el punto); la segunda espera hasta el corte.
    const pedir: Pedir = (mensajes, contexto) => {
      if (modelo.llamadas === 0) return modelo.pedir(mensajes, contexto);
      segunda();
      return new Promise((_listo, fallo) =>
        contexto.senal?.addEventListener("abort", () => fallo(new Error("Interrumpido por el usuario.")), { once: true }));
    };
    const c = conGit({ pedir });
    const control = new AbortController();
    const turno = c.turno("crea nuevo.md", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e), senal: control.signal });
    await llegoLaSegunda;

    expect(c.volverA(puntos()[0]!)).toEqual({ motivo: expect.stringContaining("turno en marcha") });
    expect(c.cambiosAlVolver(puntos()[0]!)).toEqual({ motivo: expect.stringContaining("turno en marcha") });
    expect(existe("nuevo.md")).toBe(true);
    control.abort();
    await turno;
    // Acabado el turno, si.
    expect(c.volverA(puntos()[0]!)).toMatchObject({ tipo: "deshecho" });
    expect(existe("nuevo.md")).toBe(false);
  });

  it("el turno siguiente se lo dice al modelo, UNA vez, con lo que volvio atras", async () => {
    // Su historial sigue diciendo que escribio nuevo.md: sin aviso, lo daria por
    // hecho y editaria un archivo que ya no esta.
    const modelo = new ModeloDeMentira(escribe("nuevo.md"), termina(), contesta("Vale."), contesta("Ok."));
    const c = conGit(modelo);
    await turnoDe(c, "crea nuevo.md");
    c.volverA(puntos()[0]!);
    await turnoDe(c, "y ahora?");
    await turnoDe(c, "otra");

    const avisado = vioEnLaLlamada(modelo, 2);
    expect(avisado).toMatch(/^\(Deshacer: [^\n]*\)\n\n/);
    expect(avisado.endsWith("\n\ny ahora?")).toBe(true);
    expect(avisado).toContain("nuevo.md");
    expect(avisado).toContain("crea nuevo.md");
    const siguiente = vioEnLaLlamada(modelo, 3);
    expect(siguiente).not.toContain("(Deshacer:");
    expect(siguiente.endsWith("\n\notra")).toBe(true);
    expect(historialRoto(c.mensajes)).toBe("");
  });

  it("rehacer: el rescate devuelve lo deshecho, y entonces no hay nada que decirle", async () => {
    const modelo = new ModeloDeMentira(escribe("nuevo.md"), termina(), contesta("Vale."));
    // En memoria (`RedEnMemoria`): con git, el turno, deshacer y rehacer eran 24 ordenes.
    const c = conRed(modelo, new RedEnMemoria(banco.carpeta));
    await turnoDe(c, "crea nuevo.md");
    const vuelta = c.volverA(puntos()[0]!);
    if (!("tipo" in vuelta) || vuelta.tipo !== "deshecho") throw new Error(`no volvio: ${JSON.stringify(vuelta)}`);

    expect(c.cambiosAlVolver(vuelta.rescate)).toMatchObject({ cambios: { rutas: ["nuevo.md"] } });
    const rehecho = c.volverA(vuelta.rescate);

    expect(rehecho).toMatchObject({ tipo: "rehecho", cambios: { rutas: ["nuevo.md"] } });
    expect(existe("nuevo.md")).toBe(true);
    // Un rescate se usa una vez. Antes del turno siguiente: ese ya los vacia todos.
    expect(c.volverA(vuelta.rescate)).toHaveProperty("motivo");
    await turnoDe(c, "y ahora?");
    const trasRehacer = vioEnLaLlamada(modelo, 2);
    expect(trasRehacer).not.toContain("(Deshacer:");
    expect(trasRehacer.endsWith("\n\ny ahora?")).toBe(true);
  });

  it("rehacer solo hasta el turno siguiente: despues, el rescate ya no vale", async () => {
    // Con un turno en medio, rehacer se llevaria lo que ese turno escribio, y la
    // nota que ya se le dio al modelo quedaria mintiendo.
    const c = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina(), contesta("Vale.")));
    await turnoDe(c, "crea nuevo.md");
    const vuelta = c.volverA(puntos()[0]!);
    if (!("tipo" in vuelta) || vuelta.tipo !== "deshecho") throw new Error(`no volvio: ${JSON.stringify(vuelta)}`);
    await turnoDe(c, "y ahora?");

    expect(c.volverA(vuelta.rescate)).toEqual({ motivo: expect.stringContaining("no es de esta conversacion") });
    expect(existe("nuevo.md")).toBe(false);
    // El punto del turno, en cambio, sigue valiendo.
    expect(c.cambiosAlVolver(puntos()[0]!)).toHaveProperty("cambios");
  });

  it("antes de confirmar se ve que cambiaria, sin tocar nada", async () => {
    const c = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(c, "crea nuevo.md");

    const previa = c.cambiosAlVolver(puntos()[0]!);

    expect(previa).toMatchObject({ cambios: { archivos: 1, rutas: ["nuevo.md"] } });
    expect(existe("nuevo.md")).toBe(true);
  });

  it("dos veces seguidas: la nota nombra el mensaje mas viejo y los archivos de las dos", async () => {
    const modelo = new ModeloDeMentira(
      escribe("a.md"), termina(), escribe("b.md"), termina(), contesta("Vale."),
    );
    // En memoria (`RedEnMemoria`): con git, dos turnos y dos deshacer eran 27 ordenes.
    const c = conRed(modelo, new RedEnMemoria(banco.carpeta));
    await turnoDe(c, "crea a.md");
    await turnoDe(c, "crea b.md");
    const [pa, pb] = puntos();
    expect(c.volverA(pb!)).toMatchObject({ tipo: "deshecho", antesDe: "crea b.md" });
    expect(c.volverA(pa!)).toMatchObject({ tipo: "deshecho", antesDe: "crea a.md" });
    await turnoDe(c, "y ahora?");

    const avisado = vioEnLaLlamada(modelo, 4);
    expect(avisado).toContain("crea a.md");
    // a.md tambien fuera del nombre del mensaje: en la lista de lo que volvio atras.
    expect(avisado.split("crea a.md").join("")).toContain("a.md");
    expect(avisado).toContain("b.md");
    expect(existe("a.md") || existe("b.md")).toBe(false);
  });

  it("retomar el hilo trae sus puntos: se vuelve a ellos como en la sesion en que se hicieron", async () => {
    // [usuario, 25-09-2026] Un hilo retomado salia sin botones: los puntos solo
    // vivian en la conversacion de esa sesion.
    const antes = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(antes, "crea nuevo.md");
    const ahora = conGit(new ModeloDeMentira());
    ahora.retomar(antes.estado()!);

    expect(ahora.volverA(puntos()[0]!)).toMatchObject({ tipo: "deshecho", antesDe: "crea nuevo.md" });
    expect(existe("nuevo.md")).toBe(false);
  });

  it("lo deshecho y aun sin decir sobrevive a retomar: el modelo se entera igual", async () => {
    const antes = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(antes, "crea nuevo.md");
    antes.volverA(puntos()[0]!);
    const modelo = new ModeloDeMentira(contesta("Vale."));
    const ahora = conGit(modelo);
    ahora.retomar(antes.estado()!);
    await turnoDe(ahora, "y ahora?");

    const retomado = vioEnLaLlamada(modelo, 0);
    expect(retomado).toMatch(/^\(Deshacer: [^\n]*nuevo\.md[^\n]*\)\n\n/);
    expect(retomado.endsWith("\n\ny ahora?")).toBe(true);
  });

  it("un punto guardado que no cuelga de un mensaje del usuario no se toma", async () => {
    // Lo de disco no se da por bueno: el mensaje 1 es del asistente.
    const antes = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()));
    await turnoDe(antes, "crea nuevo.md");
    const estado = antes.estado()!;
    estado.puntos = estado.puntos!.map((p) => ({ ...p, mensaje: 1 }));
    const ahora = conGit(new ModeloDeMentira());
    ahora.retomar(estado);

    expect(ahora.volverA(puntos()[0]!)).toHaveProperty("motivo");
    expect(existe("nuevo.md")).toBe(true);
  });

  it("sin red no hay a donde volver, y se dice", async () => {
    const c = new Conversacion(banco.caja, new ModeloDeMentira(escribe("nuevo.md"), termina()).pedir, "(de mentira)");
    await turnoDe(c, "crea nuevo.md");
    expect(c.volverA("0".repeat(40))).toEqual({ motivo: expect.stringContaining("no tiene puntos de retorno") });
  });

  /**
   * Cuando el historial pasa de `LIMITE_HISTORIAL`, `podar` se lleva al empezar
   * un turno los mas viejos enteros, y todo lo que queda retrocede. Cada punto
   * guarda la POSICION del mensaje del que cuelga, y esa posicion no se movia
   * [medido, prueba en rojo, 28-09-2026; hasta entonces, SUPUESTO por lectura]:
   * en vivo no se nota --la ventana pinta el boton con el evento `punto`--,
   * pero al reabrir el hilo cada boton salia bajo otro mensaje, o se perdia. Y
   * el de un turno ya podado acababa bajo el de uno que sigue: volver a el
   * deshace MAS de lo que dice el mensaje de encima.
   *
   * Con el limite de verdad: el primer turno grande, el segundo corto y el
   * tercero lo bastante grande para que al empezar se pase y se pode SOLO el
   * primero. Con los tres grandes se irian el primero y el segundo, y no
   * quedaria un turno del medio que ver moverse.
   *
   * Las cuatro primeras miran de que mensaje cuelga cada punto, y no lo que
   * guarda: van con `RedSinGit`, y git no llega a lanzarse. Cada turno con su
   * punto son 5 o 6 ordenes de git (crearlo, y lo que cambio al cerrar) y cada
   * volver, 8; cada orden es un proceso, y en un Windows cargado cada uno cuesta
   * [medido, 15-11, Linux con un `git` que espera 0,7 s antes de cada orden: «al
   * reabrirlo» lanzaba 32 ordenes, 22,7 s de los 30 del plazo]. La ultima mira
   * el disco: esa, con `RedEnMemoria`, que lo devuelve sin git.
   */
  describe("cuando podar se lleva los turnos viejos", () => {
    const uno = `uno: crea a.md ${"x".repeat(Math.round(LIMITE_HISTORIAL * 0.62))}`;
    const dos = "dos: crea b.md";
    const tres = `tres: crea c.md ${"z".repeat(Math.round(LIMITE_HISTORIAL * 0.42))}`;

    /** Los tres turnos, cada uno con su punto en esa red, y el hilo antes y despues de podar. */
    async function tresTurnos(red: RedDeSeguridad) {
      const c = conRed(new ModeloDeMentira(
        escribe("a.md"), termina(), escribe("b.md"), termina(), escribe("c.md"), termina(),
      ), red);
      await c.turno(uno, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e), compactar: false });
      await c.turno(dos, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e), compactar: false });
      const antes = c.estado()!;
      await c.turno(tres, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e), compactar: false });
      const despues = c.estado()!;
      const [p1, p2, p3] = puntos();

      // Lo que se podo es lo que se cree, porque `tamano` cuenta tambien el
      // sistema: nada antes del tercero, y con el, el primero entero y nada mas.
      expect(antes.mensajes[0]).toMatchObject({ role: "user", content: expect.stringContaining("Mensaje del usuario: uno: crea a.md") });
      expect(despues.mensajes[0]).toMatchObject({ role: "user", content: expect.stringContaining(dos) });
      expect(despues.mensajes[0]!.content!.endsWith(dos)).toBe(true);
      expect(despues.mensajes.some((m) => m.role === "user" && m.content.includes("uno: crea a.md"))).toBe(false);
      expect(despues.mensajes.some((m) => m.role === "user" && m.content.endsWith(tres))).toBe(true);
      expect(historialRoto(despues.mensajes)).toBe("");
      expect(puntos()).toHaveLength(3);
      return { c, antes, despues, p1: p1!, p2: p2!, p3: p3! };
    }

    // Por posiciones y no por mensajes: un rojo dice "10 en vez de 5", no
    // cien mil zetas.
    /** De que posicion cuelga un punto en un hilo guardado; undefined si no se guardo. */
    const colgadoDe = (estado: EstadoDeConversacion, punto: string) =>
      estado.puntos?.find((p) => p.punto === punto)?.mensaje;
    /** Donde esta en un hilo guardado el mensaje del usuario que acaba en ese texto; -1 si no esta. */
    const posicionDe = (estado: EstadoDeConversacion, texto: string) =>
      estado.mensajes.findIndex((m) => m.role === "user" && m.content.endsWith(texto));

    it("el punto del turno que provoca la poda cuelga del mensaje de ESE turno", async () => {
      const { despues, p3 } = await tresTurnos(new RedSinGit());
      expect(colgadoDe(despues, p3)).toBe(posicionDe(despues, tres));
    });

    it("el de un turno que sigue en el historial cuelga del mismo mensaje que antes de podar", async () => {
      const { antes, despues, p2 } = await tresTurnos(new RedSinGit());
      expect(colgadoDe(antes, p2)).toBe(posicionDe(antes, dos));
      expect(colgadoDe(despues, p2)).toBe(posicionDe(despues, dos));
    });

    it("los de un turno podado no se guardan, ninguno sale negativo, y el hilo se lee de vuelta", async () => {
      // La trampa del arreglo obvio: mover las posiciones deja la del turno
      // podado en negativo, y `leerHilo` exige `nonnegative` y rechaza el hilo
      // ENTERO. La conversacion se perderia por culpa de un boton.
      const { despues, p1, p2, p3 } = await tresTurnos(new RedSinGit());

      // Lo mas grave primero: con ese arreglo, el rojo dice que el hilo no se lee.
      const hilos = path.join(base, "hilos");
      const hilo: Hilo = {
        version: 1,
        id: "20260928-170128-0d0a",
        carpeta: banco.carpeta,
        creado: "2026-09-28T17:01:28.000Z",
        actualizado: "2026-09-28T17:05:00.000Z",
        titulo: "uno: crea a.md",
        estado: despues,
      };
      guardarHilo(hilo, hilos);
      const leido = leerHilo(hilo.id, hilos);
      expect(leido).not.toHaveProperty("motivo");
      expect(leido).toEqual({ hilo });

      expect(despues.puntos?.map((p) => p.punto).sort()).toEqual([p2, p3].sort());
      expect(despues.puntos?.map((p) => p.punto)).not.toContain(p1);
      for (const { mensaje } of despues.puntos ?? []) expect(mensaje).toBeGreaterThanOrEqual(0);
    });

    it("al reabrirlo, cada boton sale bajo SU mensaje, y volver es volver a antes de el", async () => {
      const { despues, p1, p2, p3 } = await tresTurnos(new RedSinGit());
      const deQuien = new Map([[p1, uno], [p2, dos], [p3, tres]]);

      // Lo que pinta la ventana al reabrir el hilo: cada punto detras del
      // mensaje de su turno, y ninguno detras del de otro.
      let ultimo = "";
      const pintados: string[] = [];
      for (const evento of repasar(despues.mensajes, despues.puntos)) {
        if (evento.tipo === "usuario") ultimo = evento.texto;
        if (evento.tipo !== "punto") continue;
        pintados.push(evento.punto);
        expect(ultimo.slice(0, 20), `el boton de ${evento.punto}`).toBe(deQuien.get(evento.punto)!.slice(0, 20));
      }
      expect(pintados.sort()).toEqual([p2, p3].sort());

      // Y otra conversacion que lo retoma vuelve con cada uno a antes de SU
      // mensaje: lo que ensena al volver es el principio del de encima.
      const otra = conRed(new ModeloDeMentira(), new RedSinGit());
      otra.retomar(despues);
      for (const { punto, mensaje } of despues.puntos ?? []) {
        const suyo = despues.mensajes[mensaje];
        expect(suyo?.role, punto).toBe("user");
        const vuelta = otra.volverA(punto);
        if (!("tipo" in vuelta) || vuelta.tipo !== "deshecho") throw new Error(`no volvio a ${punto}: ${JSON.stringify(vuelta)}`);
        const textoPersona = suyo?.role === "user" ? (loQueEscribio(suyo)[0] ?? "") : "";
        expect(textoPersona.startsWith(vuelta.antesDe), `${punto}: "${vuelta.antesDe}"`).toBe(true);
        expect(vuelta.antesDe.slice(0, 20)).toBe(deQuien.get(punto)!.slice(0, 20));
      }
    });

    it("en vivo, el de un turno ya podado sigue valiendo: la ventana aun ensena su boton", async () => {
      // Un guardian, no un rojo: con la posicion mal, `volverA` ya funcionaba,
      // porque no la mira. Lo que no puede hacer el arreglo es quitarlo.
      // Mira lo que vuelve en el disco: en memoria (`RedEnMemoria`), que lo devuelve.
      // Con git eran 26 ordenes.
      const { c, p1 } = await tresTurnos(new RedEnMemoria(banco.carpeta));

      expect(c.cambiosAlVolver(p1)).toMatchObject({ cambios: { archivos: 3 } });
      expect(c.volverA(p1)).toMatchObject({ tipo: "deshecho", antesDe: expect.stringMatching(/^uno: crea a\.md x/) });
      expect(existe("a.md") || existe("b.md") || existe("c.md")).toBe(false);
    });
  });
});
