/**
 * Puntos de retorno: el boton de deshacer de la carpeta de trabajo.
 *
 * Antes de que el agente toque el disco se guarda como esta la carpeta. Si se
 * equivoca --pisa un archivo, borra lo que no era, deja el proyecto a medias--
 * se vuelve a como estaba antes de hablarle.
 *
 * Por que es lo primero: el agente escribe, mueve y borra archivos de otra
 * persona sin supervision paso a paso. Sin red debajo, un error del paso 12 no
 * tiene arreglo. Es la proteccion con mejor relacion coste/beneficio del
 * proyecto y la mas facil de no poner nunca.
 *
 * **El repositorio del usuario no se toca.** Se usa un git aparte: el
 * directorio de git vive FUERA (en los datos de la aplicacion) y solo el arbol
 * de trabajo apunta a su carpeta. Asi funciona igual tenga o no su propio
 * repositorio, no le mete commits en su historia, no le ensucia el area de
 * preparacion, y borrar los puntos no le rompe nada.
 *
 * Portado del v1 (`..\escuadron\puntos.py`). Lo que el v1 no tiene, cada cosa
 * por un fallo concreto, esta en `OPCIONES`, en `preparar` y en `volverA`.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { resolverEjecutable } from "./comando.js";
import { diferencia } from "./diferencia.js";
import type { ArchivoCambiado } from "./eventos.js";
import { esSecreto } from "./lectura.js";

/** Milisegundos por orden de git. Un proyecto grande tarda. */
export const ESPERA = 120_000;

/**
 * El primer punto de una carpeta la recorre entera, y hay carpetas que no son
 * un proyecto. [medido, v1] La carpeta de Descargas de aquella maquina tenia
 * 33.000 archivos y 3,4 GB. Si tarda mas que esto, se deja de intentar y se
 * dice por que, en vez de meter medio minuto de espera antes de CADA turno.
 */
export const TOPE_PRIMER_PUNTO = 25_000;

/** Rutas que se enumeran. Cuarenta nombres ya son mas de los que nadie lee. */
export const TOPE_RUTAS = 40;

/**
 * Lo que nunca entra en un punto. Sin esto, el primer punto de un proyecto con
 * `node_modules` copia decenas de miles de archivos y el agente parece colgado
 * antes de empezar. Es lo REGENERABLE: dependencias y salidas de compilar.
 *
 * `.vscode/` e `.idea/` estuvieron aqui y se quitaron: son configuracion que
 * escribio una persona, pesan poco, y un `settings.json` pisado por el agente
 * no se regenera con un `npm install`.
 *
 * `.git` va sin barra, a proposito: con barra solo casa con una CARPETA, y en
 * un worktree de git el `.git` es un archivo. Esta exclusion es tambien lo
 * unico que impide que `git clean` se lleve el repositorio del usuario.
 */
const BASURA = [
  "node_modules/", ".venv/", "venv/", "__pycache__/", ".git", ".hg/", ".svn/",
  "dist/", "build/", ".next/", ".nuxt/", "target/", "vendor/", ".gradle/",
  ".pytest_cache/", ".mypy_cache/", ".ruff_cache/",
  "*.pyc", "*.pyo", "*.class", "*.o", "*.obj", "*.exe", "*.dll", "*.so",
];

/**
 * Patrones de secretos excluidos del repo sombra (Hallazgo #11): las herramientas
 * ya bloquean editar/borrar secretos, y copiarlos al almacen en `%LOCALAPPDATA%`
 * acumulaba copias en claro fuera del proyecto. Las plantillas (`.env.example`,
 * `.sample`, `.template`, `.dist`, `.md`) siguen rastreadas como en `esSecreto`.
 */
const SECRETOS_EXCLUIDOS = [
  ".env", ".env.*", "*.env",
  "*.pem", "*.key", "*.p12", "*.pfx", "*.keystore", "*.jks", "*.ppk",
  "id_rsa", "id_dsa", "id_ecdsa", "id_ed25519",
  ".npmrc", ".pypirc", ".netrc", "_netrc", ".htpasswd",
  "credentials", "credentials.json", "secrets.json", "*.secrets",
  "service-account*.json",
  "!*.example", "!*.sample", "!*.template", "!*.dist", "!*.md",
];

const EXCLUSIONES = [...BASURA, ...SECRETOS_EXCLUIDOS].join("\n") + "\n";

/**
 * Lo que el repositorio en la sombra lleva en CADA orden. Se pasa por la linea
 * de ordenes y no se configura en el repositorio, para que nada de la maquina
 * del usuario lo pueda cambiar.
 *
 * - **Identidad fija.** Si el usuario no tiene `user.name` puesto, git se niega
 *   a confirmar, y eso no puede tumbar el deshacer.
 * - **`core.fsmonitor=false`.** Evita lanzar monitores de configuracion global/repo.
 * - **`core.autocrlf=false`.** [medido, 12-09-2026] Git para Windows trae
 *   `autocrlf=true` a nivel de SISTEMA y el repositorio en la sombra lo
 *   heredaba: un archivo LF volvia de deshacer convertido a CRLF. El v1 tiene
 *   este fallo -- verificado con su propio codigo -- y no lo veia porque su
 *   prueba solo usaba un archivo CRLF, que da la vuelta entera y sale igual.
 * - **`core.safecrlf=false`.** Sin conversion no hay nada que vigilar, y el
 *   aviso solo ensucia.
 * - **`core.quotepath=false`.** Si no, `año.txt` sale del resumen como
 *   `"a\303\261o.txt"` entre comillas, y la ruta que se le ensena al usuario
 *   no existe.
 * - **`commit.gpgsign=false`.** Un usuario que firma sus commits no puede
 *   quedarse sin deshacer porque no hay nadie delante para teclear la clave.
 * - **`core.logAllRefUpdates=true`.** Deshacer mueve HEAD hacia atras, y el
 *   rescate que se acaba de guardar deja de colgar de la rama: sin el reflog,
 *   `historia()` no lo encontraria, y un deshacer sin rehacer a la vista da
 *   mas miedo que no tener ninguno.
 */
const OPCIONES = [
  "-c", "user.name=escuadron",
  "-c", "user.email=escuadron@local",
  "-c", "commit.gpgsign=false",
  "-c", "core.fsmonitor=false",
  "-c", "core.autocrlf=false",
  "-c", "core.safecrlf=false",
  "-c", "core.quotepath=false",
  "-c", "core.logAllRefUpdates=true",
];

export interface Cambios {
  archivos: number;
  anadidas: number;
  quitadas: number;
  rutas: string[];
  /** Cada archivo con sus cuentas, con el mismo tope que `rutas`; null en un binario. */
  porArchivo: Array<{ ruta: string; anadidas: number | null; quitadas: number | null }>;
}

export function sinCambios(): Cambios {
  return { archivos: 0, anadidas: 0, quitadas: 0, rutas: [], porArchivo: [] };
}

export function describirCambios(cambios: Cambios): string {
  if (!cambios.archivos) return "sin cambios";
  const nombre = cambios.archivos === 1 ? "archivo" : "archivos";
  return `${cambios.archivos} ${nombre}, +${cambios.anadidas} -${cambios.quitadas}`;
}

/** Un punto guardado, tal y como se le ensena a quien busca a donde volver. */
export interface EntradaDeHistoria {
  punto: string;
  /** "hace 3 minutos", dicho por git. */
  cuando: string;
  etiqueta: string;
}

/**
 * Lo que el bucle necesita de la red, y nada mas.
 *
 * Es una interfaz para poder espiarla en las pruebas: lo que se prueba del
 * bucle es CUANDO se crea el punto, y para eso hace falta ver como estaba la
 * carpeta en ese momento, no un repositorio de verdad.
 *
 * `volverA` esta para deshacer desde la ventana (`Conversacion.volverA`), que
 * es quien decide A QUE punto se puede volver: la red vuelve a cualquiera del
 * almacen.
 */
export interface RedDeSeguridad {
  crear(etiqueta: string): string | null;
  cambiosDesde(punto: string): Cambios;
  /**
   * Lo que tenia cada ruta en ese punto, byte a byte; null si no existia. Las que no
   * pudo leer no estan. Opcional: sin el, el cierre lleva las cuentas sin los diffs.
   */
  contenidosEn?(punto: string, rutas: string[]): Map<string, Buffer | null>;
  volverA(punto: string): string | null;
  readonly motivo: string;
  readonly motivoAlVolver: string;
  /** Si hay git en esta maquina. Opcional: sin el, se supone que si (las redes de mentira de las pruebas). */
  readonly disponible?: boolean;
}

/** Donde viven los almacenes de puntos en esta maquina. Fuera de cualquier proyecto. */
export function carpetaDeAlmacenes(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "puntos");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "puntos");
}

export interface OpcionesDePuntos {
  /** Donde guardar los almacenes. Por defecto, `carpetaDeAlmacenes()`. */
  almacenes?: string;
  /** El ejecutable de git. Existe para poder probar una maquina sin git. */
  git?: string;
  /** Milisegundos para el primer punto. Existe para probar una carpeta enorme. */
  topePrimerPunto?: number;
}

/** Una orden que se paso de tiempo. */
class Tardo extends Error {}

const primeraLinea = (texto: string): string =>
  texto.split(/\r?\n/).find((l) => l.trim())?.trim() ?? "sin detalle";

export class Puntos implements RedDeSeguridad {
  readonly raiz: string;
  readonly almacen: string;
  /**
   * Por que no hay red, si no la hay. Una vez puesto, se apaga para el resto
   * del proceso: reintentar en cada turno una carpeta que tarda medio minuto
   * es cobrar medio minuto por turno.
   */
  motivo = "";
  /**
   * Por que fallo el ultimo `volverA`. Va aparte de `motivo` a proposito: un
   * hash mal copiado no puede apagar la red del resto de la sesion.
   */
  motivoAlVolver = "";

  private readonly git: string;
  private readonly topePrimerPunto: number;

  constructor(raiz: string, opciones: OpcionesDePuntos = {}) {
    this.raiz = path.resolve(raiz);
    this.git = opciones.git ?? "git";
    this.topePrimerPunto = opciones.topePrimerPunto ?? TOPE_PRIMER_PUNTO;
    // Una carpeta por proyecto, con el nombre delante para reconocerla a ojo y
    // un resumen de la ruta detras para que dos carpetas que se llamen igual no
    // compartan puntos. Sale SIEMPRE igual de la ruta, y eso importa: la CLI es
    // de un turno, y el `--deshacer` llega en otra ejecucion que tiene que
    // encontrar el mismo almacen. En Windows las rutas no distinguen mayusculas.
    const clave = process.platform === "win32" ? this.raiz.toLowerCase() : this.raiz;
    const firma = createHash("sha1").update(clave).digest("hex").slice(0, 12);
    this.almacen = path.join(
      opciones.almacenes ?? carpetaDeAlmacenes(),
      `${path.basename(this.raiz)}-${firma}`,
    );
  }

  get apagado(): boolean {
    return Boolean(this.motivo);
  }

  /** Si hay git en esta maquina. */
  get disponible(): boolean {
    return resolverEjecutable(this.git) !== null;
  }

  private get estrenado(): boolean {
    return existsSync(path.join(this.almacen, "HEAD"));
  }

  /** Una orden contra el repositorio en la sombra. Lanza `Tardo` si se pasa de tiempo. */
  private orden(args: string[], espera = ESPERA): { codigo: number; salida: string; error: string } {
    const ejecutable = resolverEjecutable(this.git);
    if (!ejecutable) return { codigo: 1, salida: "", error: `no se encuentra '${this.git}'` };

    const hecho = spawnSync(
      ejecutable,
      [...OPCIONES, "--git-dir", this.almacen, "--work-tree", this.raiz, ...args],
      {
        cwd: this.raiz,
        encoding: "utf8",
        timeout: espera,
        windowsHide: true,
        // El resumen de un turno que genero miles de archivos no cabe en el
        // megabyte por defecto, y un ENOBUFS dejaria el cierre sin cambios.
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    if (hecho.error) {
      if ((hecho.error as NodeJS.ErrnoException).code === "ETIMEDOUT") throw new Tardo();
      return { codigo: 1, salida: "", error: hecho.error.message };
    }
    return { codigo: hecho.status ?? 1, salida: hecho.stdout ?? "", error: hecho.stderr ?? "" };
  }

  /**
   * Prepara la carpeta excluyendo secretos (`esSecreto`): las herramientas ya
   * prohiben editar, mover o borrar secretos, y duplicarlos en el almacen sombra
   * dejaba copias en claro fuera del proyecto (Hallazgo #11). Como estan en
   * `info/exclude`, `git clean -qfd` al deshacer tampoco los toca.
   */
  private preparar(espera = ESPERA): { codigo: number; error: string } {
    const todo = this.orden(["add", "-A"], espera);
    if (todo.codigo !== 0) return todo;
    // Salvaguarda adicional por si un secreto entro por mayusculas (`.ENV` en Linux)
    // o venia rastreado de un almacen sombra anterior.
    const rastreados = this.orden(["ls-files", "--cached", "-z"], espera);
    if (rastreados.codigo !== 0) return todo;
    const secretos = rastreados.salida
      .split("\0")
      .filter((r) => r !== "" && esSecreto(r));
    if (!secretos.length) return todo;
    return this.orden(["rm", "--cached", "--quiet", "--ignore-unmatch", "--", ...secretos], espera);
  }

  /**
   * Git dijo que no. Se apunta por que, y eso apaga la red.
   *
   * El v1 devolvia `None` en silencio en estos casos, asi que el usuario se
   * quedaba sin deshacer y sin saberlo. Un usuario sin red Y sin saberlo es lo
   * peor de los dos mundos.
   */
  private fallo(que: string, detalle: string): null {
    this.motivo = `git no pudo ${que} el punto (${primeraLinea(detalle)})`;
    return null;
  }

  /** Guarda como esta la carpeta ahora. Devuelve el punto, o null. */
  crear(etiqueta = "punto"): string | null {
    if (this.apagado) return null;
    if (!this.disponible) {
      this.motivo = `no hay git en esta maquina (se busco '${this.git}'): sin git no hay deshacer`;
      return null;
    }

    // El primero recorre la carpeta entera; los siguientes solo lo que cambio.
    const espera = this.estrenado ? ESPERA : this.topePrimerPunto;
    try {
      if (!this.estrenado) {
        mkdirSync(this.almacen, { recursive: true, mode: 0o700 });
        const iniciado = this.orden(["init", "-q"]);
        if (iniciado.codigo !== 0) return this.fallo("preparar", iniciado.error);
        // La lista va en `info/exclude` y no en un `.gitignore`: el `.gitignore`
        // seria un archivo nuevo en la carpeta del usuario, y no venimos a
        // dejarle cosas.
        mkdirSync(path.join(this.almacen, "info"), { recursive: true, mode: 0o700 });
        writeFileSync(path.join(this.almacen, "info", "exclude"), EXCLUSIONES, "utf8");
      }

      const preparado = this.preparar(espera);
      if (preparado.codigo !== 0) return this.fallo("guardar", preparado.error);

      // `--allow-empty`: un turno que no cambia nada tambien tiene su punto; sin
      // eso, el segundo turno seguido se quedaria sin sitio al que volver.
      // `--no-verify`: un `core.hooksPath` global del usuario correria SUS
      // hooks sobre NUESTROS commits, y un hook lento o que falla dejaria sin
      // deshacer a alguien que no sabe ni que existe este repositorio.
      const confirmado = this.orden(
        ["commit", "--allow-empty", "--no-verify", "-q", "-m", etiqueta || "punto"],
      );
      if (confirmado.codigo !== 0) return this.fallo("confirmar", confirmado.error);

      return this.orden(["rev-parse", "HEAD"]).salida.trim() || null;
    } catch (error) {
      if (error instanceof Tardo) {
        this.motivo =
          `'${path.basename(this.raiz)}' es demasiado grande para guardar puntos (mas de ` +
          `${espera / 1000} s en recorrerla). Apunta el agente a la carpeta del proyecto y ` +
          `no a una carpeta general como Descargas.`;
        return null;
      }
      return this.fallo("crear", (error as Error).message);
    }
  }

  /** Que ha cambiado en la carpeta desde ese punto. */
  cambiosDesde(punto: string): Cambios {
    if (!punto || !this.disponible || !this.estrenado) return sinCambios();
    try {
      // Hay que preparar antes de comparar: si no, lo que el agente acaba de
      // crear esta "sin rastrear" y el diff no lo ve. Es el indice NUESTRO,
      // no el del usuario.
      this.preparar();
      // `--no-renames`: con la deteccion de renombrados, un `mover` sale como
      // `src/{a.ts => b.ts}`, que no es una ruta. Aqui cada ruta tiene que
      // existir, porque se le ensena a alguien.
      const resumen = this.orden(["diff", "--numstat", "--no-renames", punto]);
      if (resumen.codigo !== 0) return sinCambios();

      const cambios = sinCambios();
      for (const linea of resumen.salida.split(/\r?\n/)) {
        const [mas, menos, ruta, ...sobra] = linea.split("\t");
        if (mas === undefined || menos === undefined || ruta === undefined || sobra.length) continue;
        cambios.archivos++;
        // Un binario sale como "-\t-\t": cuenta como archivo, no como lineas.
        const anadidas = /^\d+$/.test(mas) ? Number(mas) : null;
        const quitadas = /^\d+$/.test(menos) ? Number(menos) : null;
        cambios.anadidas += anadidas ?? 0;
        cambios.quitadas += quitadas ?? 0;
        if (cambios.rutas.length < TOPE_RUTAS) {
          const limpia = ruta.trim().replace(/\\/g, "/");
          cambios.rutas.push(limpia);
          cambios.porArchivo.push({ ruta: limpia, anadidas, quitadas });
        }
      }
      return cambios;
    } catch {
      return sinCambios();
    }
  }

  /**
   * Lo que tenia cada ruta en ese punto, en UNA orden (`cat-file --batch`): una por
   * archivo eran doce procesos mas al cerrar cada turno, y en Windows cada uno cuesta.
   * Byte a byte (un `Buffer`: el tamano que dice git es en bytes), null si no existia.
   */
  contenidosEn(punto: string, rutas: string[]): Map<string, Buffer | null> {
    const contenidos = new Map<string, Buffer | null>();
    // El formato primero: un "punto" como `--batch-all-objects` no llega a git.
    if (!rutas.length || !this.disponible || !this.estrenado || !/^[0-9a-f]{40}$/i.test(punto)) return contenidos;
    // Una ruta con un salto de linea partiria la entrada: esa, sin leer.
    const pedidas = rutas.filter((r) => !/[\r\n]/.test(r));
    const ejecutable = resolverEjecutable(this.git);
    if (!ejecutable || !pedidas.length) return contenidos;
    const hecho = spawnSync(ejecutable, [...OPCIONES, "--git-dir", this.almacen, "cat-file", "--batch"], {
      cwd: this.raiz,
      input: pedidas.map((r) => `${punto}:${r}\n`).join(""),
      timeout: ESPERA,
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
    });
    if (hecho.error || hecho.status !== 0) return contenidos;
    const salida = hecho.stdout;
    let i = 0;
    for (const ruta of pedidas) {
      const fin = salida.indexOf(0x0a, i);
      if (fin === -1) break;
      const cabecera = salida.subarray(i, fin).toString("utf8");
      i = fin + 1;
      // «<punto>:<ruta> missing»: en el punto no estaba.
      if (cabecera.endsWith(" missing")) {
        contenidos.set(ruta, null);
        continue;
      }
      // «<hash> blob <bytes>», el contenido y un salto de linea. Otra cosa (una
      // carpeta, un «ambiguous») deja el resto sin leer: mejor sin diff que torcido.
      const [, tipo, bytes] = cabecera.split(" ");
      const largo = Number(bytes);
      if (tipo !== "blob" || !Number.isInteger(largo) || i + largo > salida.length) break;
      contenidos.set(ruta, Buffer.from(salida.subarray(i, i + largo)));
      i += largo + 1;
    }
    return contenidos;
  }

  /** No se pudo volver: se dice por que, sin apagar la red. */
  private noVuelvo(por: string): null {
    this.motivoAlVolver = por;
    return null;
  }

  /**
   * Devuelve la carpeta a como estaba en ese punto.
   *
   * Antes de deshacer se guarda otro punto con el estado de AHORA, para que
   * deshacer no sea un callejon sin salida: si el usuario se arrepiente, vuelve
   * al que devuelve esta funcion. Un deshacer que no se puede deshacer da mas
   * miedo que no tener ninguno -- asi que si el rescate no se puede guardar,
   * no se deshace.
   */
  volverA(punto: string): string | null {
    this.motivoAlVolver = "";
    if (!this.disponible) return this.noVuelvo(`no hay git en esta maquina (se busco '${this.git}')`);
    if (!this.estrenado) return this.noVuelvo(`esta carpeta no tiene puntos guardados (${this.raiz})`);
    // Se comprueba ANTES de guardar el rescate y de tocar nada. El formato
    // primero, ademas, para que un "punto" como `--hard` no llegue a git como
    // una opcion.
    if (!/^[0-9a-f]{4,40}$/i.test(punto) || this.orden(["cat-file", "-e", `${punto}^{commit}`]).codigo !== 0) {
      return this.noVuelvo(
        `el punto '${punto.slice(0, 40)}' no existe en los puntos de '${path.basename(this.raiz)}'. ` +
        `Los que hay salen con --puntos.`,
      );
    }

    const rescate = this.crear("antes de deshacer");
    if (!rescate) {
      return this.noVuelvo(
        `no pude guardar como esta ahora antes de deshacer (${this.motivo || "sin detalle"}), ` +
        `y sin eso deshacer no tendria vuelta atras`,
      );
    }
    try {
      const vuelto = this.orden(["reset", "--hard", "-q", punto]);
      if (vuelto.codigo !== 0) return this.noVuelvo(`git no pudo volver (${primeraLinea(vuelto.error)})`);
      // `clean` se lleva lo que el agente creo y no existia en el punto. No
      // toca lo excluido, asi que `node_modules` se queda donde esta -- borrarlo
      // seria correcto para git y un desastre para quien tenga que
      // reinstalarlo -- y el `.git` del usuario tampoco.
      this.orden(["clean", "-qfd"]);
    } catch {
      return this.noVuelvo("git tardo demasiado en volver");
    }
    return rescate;
  }

  /**
   * Los puntos guardados, del mas nuevo al mas viejo.
   *
   * Si el hash se pierde --un Ctrl+C, una terminal cerrada-- esta es la unica
   * forma de encontrar a donde volver. Sale del reflog y no de la rama: deshacer
   * mueve HEAD atras y el rescate deja de colgar de ella.
   */
  historia(tope = 20): EntradaDeHistoria[] {
    if (!this.disponible || !this.estrenado) return [];
    try {
      const log = this.orden(["log", "--reflog", "--format=%H%x09%ct%x09%cr%x09%s"]);
      if (log.codigo !== 0) return [];
      const vistos = new Set<string>();
      const entradas: Array<EntradaDeHistoria & { segundos: number }> = [];
      for (const linea of log.salida.split(/\r?\n/)) {
        const [punto, segundos, cuando, ...etiqueta] = linea.split("\t");
        if (!punto || !segundos || cuando === undefined || vistos.has(punto)) continue;
        vistos.add(punto);
        entradas.push({ punto, segundos: Number(segundos), cuando, etiqueta: etiqueta.join("\t") });
      }
      return entradas
        .sort((a, b) => b.segundos - a.segundos)
        .slice(0, tope)
        .map(({ punto, cuando, etiqueta }) => ({ punto, cuando, etiqueta }));
    } catch {
      return [];
    }
  }
}


/**
 * Cuantos archivos llevan su diff en el cierre. Cada uno se lee dos veces y se
 * compara, y el evento viaja entero a la ventana: con doce y el tope de lineas de
 * `diferencia`, como mucho unos cientos de KB.
 */
export const TOPE_DIFERENCIAS = 12;
/** Por lado: un archivo mas grande no se compara (ni se ensena en una tarjeta). */
export const TOPE_BYTES_DIFERENCIA = 512 * 1024;

/**
 * Cada archivo que cambio desde el punto, para la tarjeta del cierre: sus cuentas
 * (las de git, las del total) y su diff neto desde el punto, con `diferencia`, como el
 * de una escritura. Sin diff, dicho por que: un archivo de claves (su diff llevaria las
 * claves a la ventana, con `esSecreto`, el mismo que las tapa al leer), un binario,
 * un enlace, uno enorme, o pasado `TOPE_DIFERENCIAS`. Lo de ahora se lee del disco;
 * lo de antes, de la red. Nunca lanza: sin diffs, el cierre sigue.
 */
export function archivosCambiados(red: RedDeSeguridad, punto: string, cambios: Cambios, raiz: string): ArchivoCambiado[] {
  const comparables = cambios.porArchivo.filter((a) => a.anadidas !== null && !esSecreto(a.ruta));
  const conDiff = new Set(comparables.slice(0, TOPE_DIFERENCIAS).map((a) => a.ruta));
  let antes = new Map<string, Buffer | null>();
  try {
    antes = red.contenidosEn?.(punto, [...conDiff]) ?? antes;
  } catch {
    // sin lo de antes no hay diff; las cuentas siguen
  }
  return cambios.porArchivo.map((a): ArchivoCambiado => {
    const base: ArchivoCambiado = { ruta: a.ruta, anadidas: a.anadidas, quitadas: a.quitadas };
    if (esSecreto(a.ruta)) return { ...base, sinVer: "Puede llevar claves: su diff no se enseña." };
    if (a.anadidas === null) return { ...base, sinVer: "Es binario: no tiene líneas que enseñar." };
    if (!conDiff.has(a.ruta)) return { ...base, sinVer: `Solo se enseñan los diffs de los ${TOPE_DIFERENCIAS} primeros archivos.` };
    if (!antes.has(a.ruta)) return base;
    const viejo = antes.get(a.ruta) ?? null;
    let nuevo: Buffer | null = null;
    try {
      const donde = path.join(raiz, a.ruta);
      if (lstatSync(donde).isSymbolicLink()) return { ...base, sinVer: "Es un enlace: no se sigue." };
      nuevo = readFileSync(donde);
    } catch {
      nuevo = null; // ya no esta: lo borro
    }
    if ((viejo?.length ?? 0) > TOPE_BYTES_DIFERENCIA || (nuevo?.length ?? 0) > TOPE_BYTES_DIFERENCIA) {
      return { ...base, sinVer: "Es demasiado grande para enseñarlo aquí." };
    }
    if (viejo?.includes(0) || nuevo?.includes(0)) return { ...base, sinVer: "Es binario: no tiene líneas que enseñar." };
    const cambio = diferencia(viejo === null ? null : viejo.toString("utf8"), nuevo?.toString("utf8") ?? "");
    return { ...base, cambio, ...(nuevo === null ? { borrado: true as const } : {}) };
  });
}
