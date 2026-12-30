/**
 * Ejecutar una linea de shell ya leida (`src/shell.ts`), sin un sh debajo.
 *
 * Cada programa se lanza por `spawn`, sin shell, y antes pasa por el
 * `Anfitrion` (la `Caja`): la lista blanca, la caja de node, la jaula de python
 * y las rutas de las redirecciones. Aqui solo vive la mecanica, la de un shell:
 * tuberias, `&&` y `||`, el `cd` que se queda, las variables, las
 * redirecciones, el plazo y lo que va en segundo plano.
 *
 * Lo que se aparta de sh, a proposito:
 *   - **En una tuberia manda el que falla, no el ultimo** (como `pipefail`): con
 *     el codigo de `tail`, `npm test | tail -5` salia con 0 y el freno de
 *     `terminar` lo daba por comprobado. Salvo el que se quedo sin lector
 *     (`yes | head -1`), que no ha fallado: le cerraron la tuberia.
 *   - **Las variables no pasan de una llamada a otra**, y `X=1` vale como
 *     `export X=1`: lo que se queda entre llamadas es solo el `cd`, como en el
 *     Bash de Claude Code.
 *   - **`jobs` y `wait` ensenan tambien lo que imprimio** el trabajo desde la
 *     ultima vez: sin terminal, no hay otra forma de verlo.
 *   - **Lo que pasa del plazo no muere: pasa entero a segundo plano** como `[N]`,
 *     como el Bash de Claude Code (paso B, 02-11). Salvo una linea que empieza por
 *     `sleep`, un `wait` que esperaba, o con `EN_FONDO_MAX` ya en segundo plano:
 *     esas se cortan, con su arbol, como antes.
 *   - **Lo que no cabe en el resultado se guarda entero** en un archivo de fuera
 *     del proyecto, y el resultado empieza por su ruta (paso A, 07-11,
 *     `src/salidas.ts`). Lo de segundo plano lo tiene desde que arranca.
 */

import { spawn, spawnSync, type ChildProcess, type StdioOptions } from "node:child_process";
import { closeSync, existsSync, statSync, writeSync } from "node:fs";
import { constants } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

import { recortarPorElMedio } from "./comando.js";
import { resultado, type Pieza, type Resultado } from "./resultado.js";
import { Salidas, enUnidades, rutaParaElModelo, type ArchivoDeSalida, type OpcionesDeSalidas } from "./salidas.js";
import {
  ErrorDeShell, analizar, expandir, expandirEntera, programasDe,
  type Cadena, type Comando, type Linea, type Tuberia as Encadenados, type Valor,
} from "./shell.js";

/** Lo que le llega al modelo de la salida de una linea. */
export const TOPE_SALIDA_COMANDO = 6_000;
/** El `plazo` mas largo que se puede pedir, en segundos. */
export const PLAZO_MAXIMO = 600;
/**
 * Lo que puede ir a la vez en segundo plano. En 4 GB, cinco servidores de
 * desarrollo ya son demasiados; un modelo en bucle arrancando el mismo no
 * deberia poder llenar la maquina.
 */
export const EN_FONDO_MAX = 5;

/**
 * Lo que se GUARDA en memoria de cada salida mientras el programa corre: medio
 * mega de cabeza y medio de cola que rueda. Al modelo le llegan 6.000 caracteres,
 * y la entera va a su archivo (`src/salidas.ts`); esto solo existe para no
 * reventar la memoria. Un bucle infinito con un `console.log` dentro escribe
 * cientos de megas en los 120 s de espera, y lo que tumbaria es el agente, no el
 * programa.
 */
const TOPE_GUARDADO = 1024 * 1024;

/**
 * Que hacer con lo que paso a segundo plano por el plazo, que es el trabajo `numero`.
 * Ya no hace falta pedir mas `plazo` y repetirlo: sigue corriendo, y se espera
 * con `wait` (que tiene el suyo).
 */
export function queHacerTrasElPlazo(numero: number): string {
  const n = `%${numero}`;
  // `wait %1` y no `sleep 30 && jobs`: eso era un paso cada 30 s [usuario, 01-11].
  return `Para esperarlo, \`wait ${n}\`: espera a que acabe y da su codigo y lo que imprimio (con \`plazo\`, ` +
    `hasta ${PLAZO_MAXIMO} s; si se acaba, deja de esperar y el trabajo sigue). Como va, con \`jobs\`; para ` +
    `pararlo, \`kill ${n}\`. Si es un servidor o un modo "watch", no acaba nunca: la proxima vez, con \`&\` al ` +
    "final desde el principio (`npm run dev &`).";
}

/** Que hacer cuando el plazo corta una linea que empieza por `sleep`. */
const SLEEP_SE_CORTA =
  "Una linea que empieza por `sleep` se corta al plazo en vez de pasar a segundo plano: para esperar a lo " +
  `que va en segundo plano, \`wait %1\` (con \`plazo\`, hasta ${PLAZO_MAXIMO} s), que vuelve en cuanto acaba.`;

/**
 * Que hacer con lo que esperaba un `wait` cortado (`%1 %2`): sigue vivo. Con
 * `plazo`, lo corto el plazo, y se puede esperar mas; sin el, la persona.
 */
export function queHacerConLoEsperado(numeros: string, plazo?: number): string {
  const otraVez = plazo === undefined ? ""
    : plazo >= PLAZO_MAXIMO * 1000 ? " otra vez"
    : ` otra vez, con mas \`plazo\` (hasta ${PLAZO_MAXIMO} s)`;
  return `Para esperarlo, \`wait ${numeros}\`${otraVez}; como va, con \`jobs\`; para pararlo, \`kill ${numeros}\`.`;
}

/**
 * Donde va la salida entera de un trabajo, para decirlo junto a el en `jobs`, en
 * `wait` y en su «[N] en segundo plano»; "" si no hay archivo ni fallo. Corta: `jobs`
 * la repite en cada trabajo. Como `dondeEstaEntera` para lo de delante: un archivo
 * parado en su tope o que se quedo a medias no es «entero», o el modelo creeria que
 * el final esta en el. `fallo` antes que `lleno`: si fallo escribiendo el aviso del
 * tope, el archivo no lo trae.
 */
export function dondeVaElTrabajo(
  entera: Pick<ArchivoDeSalida, "ruta" | "lleno" | "fallo">,
  topeDelArchivo: number,
): string {
  const { ruta, lleno, fallo } = entera;
  if (ruta === null) return fallo ? ` (no se pudo guardar entero: ${fallo})` : "";
  const donde = rutaParaElModelo(ruta);
  if (fallo) return ` (se empezo a guardar en ${donde}, pero se quedo a medias: ${fallo})`;
  if (lleno) return ` (sus primeros ${enUnidades(topeDelArchivo)}, en ${donde}: ahi se paro el archivo)`;
  return ` (entero, desde que empezo, en ${donde})`;
}

/**
 * Como se lee y se busca una salida guardada. «o `grep -n` con ella» no bastaba:
 * Nemotron fue a buscar con `buscar`, que solo mira el proyecto [medido, 07-11, la prueba corta].
 */
const LEERLA = "`leer_archivo` con esa ruta (y `desde` para un trozo); para buscar en ella, `grep -n` con " +
  "`correr` (`buscar` solo mira el proyecto)";

/**
 * Lo que dice el recorte del medio sobre donde ver lo quitado, o undefined si no hay
 * archivo. Antes era «Entera, en el archivo de arriba» con solo mirar que hubiera ruta
 * (delante) o que la linea del trabajo dijera algo (`informe`, que con «no se pudo
 * guardar» mandaba a un archivo que no existe) [medido, 08-11]. `fallo` antes que
 * `lleno`, como en la primera linea.
 */
export function dondeVerLoRecortado(entera: Pick<ArchivoDeSalida, "ruta" | "lleno" | "fallo">): string | undefined {
  if (entera.ruta === null) return undefined;
  if (entera.fallo) return "Lo que se alcanzo a guardar, en el archivo de arriba";
  if (entera.lleno) return "Hasta donde se paro, en el archivo de arriba";
  return "Entera, en el archivo de arriba";
}

/** Las lineas que tiene ya el archivo, para pedir un trozo con `desde`. */
const cuantasLineas = (entera: Pick<ArchivoDeSalida, "lineas">): string =>
  `${entera.lineas.toLocaleString("es")} ${entera.lineas === 1 ? "linea" : "lineas"}`;

/**
 * La primera linea de lo que pasa a segundo plano por el plazo, con su salto: donde
 * va lo que imprima. Al pasar, el archivo ya tiene lo de antes, y puede haberse parado
 * en su tope o quedado a medias: entonces lo de despues ya no ira a el, y decir «todo
 * va a» haria creer que el final estara ahi [medido, 08-11]. Como `dondeEstaEntera`
 * para lo de delante, con `fallo` antes que `lleno`. Va sola en su linea, como nota
 * (`notaConRuta`): que paso a segundo plano lo dicen los datos del resultado.
 */
export function dondeVaLoQuePasoAlFondo(
  rutaDelArchivo: string,
  entera: Pick<ArchivoDeSalida, "lleno" | "fallo" | "lineas">,
  topeDelArchivo: number,
): Pieza[] {
  const ruta = rutaParaElModelo(rutaDelArchivo);
  if (entera.fallo) {
    return notaConRuta(
      `(Lo que imprimio se empezo a guardar en ${ruta}, pero se quedo a medias (${entera.fallo}): ${cuantasLineas(entera)}`,
      "; lo de despues ya no va a el.)\n",
    );
  }
  if (entera.lleno) {
    return notaConRuta(
      `(Lo que imprimio paso de ${enUnidades(topeDelArchivo)}: en ${ruta} estan sus primeras ${cuantasLineas(entera)}, ` +
        "y el archivo se paro ahi",
      `; lo de despues ya no va a el. ${LEERLA}.)\n`,
    );
  }
  return notaConRuta(`(Todo lo que imprima, desde que empezo, va a ${ruta}`, `: ${LEERLA}.)\n`);
}

/**
 * Una nota de delante que nombra una salida guardada, partida donde acaba la frase que
 * da la ruta: hasta ahi le sirve a la persona (la terminal lo ensena, con « …)»), y lo
 * de detras --como leerla-- es para el modelo. La parte la escribe quien escribe la
 * frase: antes la terminal la buscaba en el texto, por la forma de la ruta y el primer
 * punto o punto y coma de detras.
 */
function notaConRuta(paraLaPersona: string, paraElModelo: string): Pieza[] {
  return [{ es: "nota", texto: paraLaPersona }, { es: "notaDelModelo", texto: paraElModelo }];
}

/** Una nota de delante sin ruta, entera para la persona. */
const nota = (texto: string): Pieza => ({ es: "nota", texto });
/** Lo demas del texto de `correr`. */
const texto = (de: string): Pieza => ({ es: "texto", texto: de });

/** Lo que hace el propio shell, sin lanzar nada. Lo demas, de la lista blanca. */
export const INTERNOS = new Set([
  "cd", "pwd", "echo", "export", "unset", "true", "false", "sleep", "jobs", "kill", "wait",
]);

/** Lo que el anfitrion no deja hacer: corta la linea entera, con este mensaje. */
export class Rechazo extends Error {}

/** Un programa de la lista, listo para `spawn`. */
export interface Preparado {
  programa: string;
  args: string[];
  entorno: NodeJS.ProcessEnv;
  /** Lo que se anade al resultado, mirado con su codigo y la salida de la linea. */
  nota?: (codigo: number | null, salida: string) => string;
}

/** Lo que el ejecutor le pregunta a la caja. Las rutas y los permisos son de ella. */
export interface Anfitrion {
  readonly raiz: string;
  /**
   * null si ese programa, como va escrito, se puede correr; si no, por que no.
   * `aprobados`: los de fuera de la lista que la persona dejo correr en ESTA linea.
   */
  noPermitido(programa: string, aprobados: ReadonlySet<string>): string | null;
  /**
   * Comprobacion por subcomando antes de correr nada de la linea (ej. `git push`,
   * `npm install`, `pip install`). Los comandos con variables se vuelven a mirar
   * tras expandir en `preparar`.
   */
  noPermitidoComando?(comando: Comando, aprobados: ReadonlySet<string>): string | null;
  /** Lanza `Rechazo` con lo que no se puede. */
  preparar(argv: string[], dir: string, entorno: NodeJS.ProcessEnv, aprobados: ReadonlySet<string>): Preparado;
  /** La carpeta de un `cd`, o null si no existe. Lanza `Rechazo` si sale de la caja. */
  carpeta(ruta: string, desde: string): string | null;
  /** El descriptor de una redireccion, o null para `/dev/null`. Lanza `Rechazo`. */
  abrir(ruta: string, desde: string, modo: "<" | ">" | ">>"): number | null;
  /** El entorno de partida de cada linea, sin claves. */
  entorno(): NodeJS.ProcessEnv;
}

export interface OpcionesDeLinea {
  /** Donde empieza esta linea (el `carpeta` de la herramienta); sin el, donde dejo el ultimo `cd`. */
  desde?: string;
  /** Milisegundos antes de cortar lo que corre delante. */
  plazo: number;
  senal?: AbortSignal | undefined;
  /**
   * Los programas de fuera de la lista que la persona aprobo para ESTA linea (por
   * su nombre, `nombreDelPrograma`). No pasa a la siguiente: lo que se queda entre
   * llamadas es el `cd` y los trabajos, y un trabajo de `&` lo lleva en su copia.
   */
  aprobados?: ReadonlySet<string> | undefined;
}

// ── la salida, sin comerse la memoria ─────────────────────────────────────────

/**
 * La salida de una tuberia, sin dejar que se coma la memoria: la cabeza, y una cola que rueda.
 * Exportada para el piloto (`src/piloto/proceso.ts`), que lanza sus programas por su cuenta.
 */
export class Tuberia {
  private cabeza = "";
  private cola = "";
  private perdidos = 0;

  anadir(trozo: string): void {
    const hueco = TOPE_GUARDADO / 2 - this.cabeza.length;
    const resto = hueco > 0 ? trozo.slice(hueco) : trozo;
    if (hueco > 0) this.cabeza += trozo.slice(0, hueco);
    if (!resto) return;
    this.cola += resto;
    const sobra = this.cola.length - TOPE_GUARDADO / 2;
    if (sobra > 0) {
      this.cola = this.cola.slice(sobra);
      this.perdidos += sobra;
    }
  }

  get texto(): string {
    return this.perdidos
      ? `${this.cabeza}\n... (${this.perdidos} caracteres que ni se guardaron) ...\n${this.cola}`
      : this.cabeza + this.cola;
  }
}

interface Sumidero {
  anadir(texto: string): void;
}

/**
 * La salida de una linea que corre delante: se guarda para el resultado hasta que
 * pasa a segundo plano, y desde entonces va al trabajo. Los programas ya
 * arrancados tienen cogido este objeto, no la `Tuberia` de debajo: por eso se
 * desvia aqui. Apunta cuando llego lo ultimo, que es la pista de si sigue vivo.
 * Todo, antes y despues de pasar, va tambien entero al `ArchivoDeSalida` de la linea.
 */
class Desvio implements Sumidero {
  readonly propio = new Tuberia();
  private destino: Sumidero | null = null;

  constructor(private readonly reloj: { ultimo: number | null }, private readonly entera: Sumidero) {}

  anadir(texto: string): void {
    if (!texto) return;
    this.reloj.ultimo = Date.now();
    this.entera.anadir(texto);
    (this.destino ?? this.propio).anadir(texto);
  }

  desviar(destino: Sumidero): void {
    this.destino = destino;
  }
}

// ── lanzar un programa sin dejar cabos sueltos ────────────────────────────────

/**
 * Mata el programa Y todo lo que arranco.
 *
 * [medido, 12-09-2026] Con el `timeout` de `spawnSync` solo moria el hijo: el
 * nieto --el servidor que arranca `npm start`-- seguia vivo colgando de un
 * padre muerto, con su puerto ocupado.
 *
 * Exportada para el piloto: un `claude -p` cortado deja igual sus nietos (la
 * bateria que lanzo) vivos, y la receta es la misma.
 */
export function matarArbol(hijo: ChildProcess): void {
  if (hijo.pid === undefined) return;
  if (process.platform === "win32") {
    // `/T` es el arbol entero. Por ruta absoluta: que ninguna carpeta del PATH
    // decida que programa se encarga de matar procesos.
    const taskkill = path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/pid", String(hijo.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    return;
  }
  try {
    // Con `detached` tiene su propio grupo de procesos: el signo menos mata el grupo entero.
    process.kill(-hijo.pid, "SIGKILL");
  } catch {
    hijo.kill("SIGKILL");
  }
}

/**
 * Lo que `correr` tiene arrancado ahora mismo, delante o en segundo plano. Si
 * el agente se cierra a mitad --un Ctrl+C, un `process.exit`-- se lleva por
 * delante sus arboles: en POSIX cada uno vive en su propio grupo (`detached`)
 * y el Ctrl+C de la terminal no le llega.
 */
const vivos = new Set<ChildProcess>();
process.on("exit", () => {
  for (const hijo of vivos) matarArbol(hijo);
});

interface Final {
  codigo: number | null;
  senal: string | null;
  error?: Error;
}

interface Proceso {
  hijo: ChildProcess;
  fin: Promise<Final>;
  /** Si ya salio: matar un PID que ya no es suyo podria tocar a otro. */
  salio: boolean;
  matar(): void;
}

function arrancar(preparado: Preparado, cwd: string, stdio: StdioOptions): Proceso | Final {
  let hijo: ChildProcess;
  try {
    hijo = spawn(preparado.programa, preparado.args, {
      cwd,
      shell: false,
      windowsHide: true,
      stdio,
      env: preparado.entorno,
      detached: process.platform !== "win32",
    });
  } catch (error) {
    return { codigo: null, senal: null, error: error as Error };
  }
  vivos.add(hijo);
  let listo!: (final: Final) => void;
  const fin = new Promise<Final>((resolver) => (listo = resolver));
  let acabado = false;
  let gracia: NodeJS.Timeout | undefined;
  const proceso: Proceso = {
    hijo,
    fin,
    salio: false,
    matar: () => {
      if (proceso.salio || acabado) return;
      matarArbol(hijo);
      soltar({ codigo: null, senal: "SIGKILL" }, 5_000);
    },
  };
  const acabar = (final: Final): void => {
    if (acabado) return;
    acabado = true;
    proceso.salio = true;
    clearTimeout(gracia);
    vivos.delete(hijo);
    listo(final);
  };
  /** Si algo que dejo detras sigue sujetando las tuberias, no se espera por el. */
  const soltar = (final: Final, ms: number): void => {
    gracia ??= setTimeout(() => {
      hijo.stdin?.destroy();
      hijo.stdout?.destroy();
      hijo.stderr?.destroy();
      acabar(final);
    }, ms);
  };
  hijo.on("error", (error) => acabar({ codigo: null, senal: null, error }));
  // `close` y no `exit`: `exit` llega antes de vaciar las tuberias, y se
  // perderia el final de la salida -- justo donde esta el error.
  hijo.on("close", (codigo, senal) => acabar({ codigo, senal }));
  // Pero si el programa ya salio y algo que dejo detras sigue con la tuberia
  // abierta, se le dan dos segundos para vaciarla y se cierra.
  hijo.on("exit", (codigo, senal) => {
    proceso.salio = true;
    soltar({ codigo, senal }, 2_000);
  });
  return proceso;
}

/**
 * La entrada de un programa de una tuberia: le escriben uno o dos (`2>&1 |`) y
 * se cierra cuando acaban todos.
 */
class Entrada {
  private readonly fuentes = new Set<Readable>();
  private sellada = false;
  private cerrada = false;

  constructor(private readonly destino: Writable) {
    // Si el programa acaba sin leerlo todo, escribirle da EPIPE: no es un fallo de nadie.
    destino.on("error", () => {});
  }

  fuente(lectura: Readable): void {
    this.fuentes.add(lectura);
    lectura.pipe(this.destino, { end: false });
    lectura.once("close", () => {
      this.fuentes.delete(lectura);
      this.quizaCerrar();
    });
  }

  texto(texto: string): void {
    if (texto && !this.cerrada) this.destino.write(texto);
  }

  /** Ya no llega nadie mas. */
  sellar(): void {
    this.sellada = true;
    this.quizaCerrar();
  }

  /**
   * El que lee se fue: a los que le escriben se les cierra la tuberia, como en
   * sh, y mueren con SIGPIPE (o EPIPE) en vez de quedarse esperando.
   */
  cortar(): void {
    for (const fuente of this.fuentes) {
      fuente.unpipe(this.destino);
      fuente.destroy();
    }
  }

  private quizaCerrar(): void {
    if (!this.sellada || this.fuentes.size || this.cerrada) return;
    this.cerrada = true;
    this.destino.end();
  }
}

// ── el estado de una linea ────────────────────────────────────────────────────

interface Contexto {
  dir: string;
  base: NodeJS.ProcessEnv;
  /** Las variables de la linea; null es un `unset`. */
  vars: Map<string, string | null>;
  /** `$?`. */
  ultimo: number;
  /** Lo que se ensena como codigo: el numero, o la senal que lo termino, y quien. */
  mostrado: string;
  /** El codigo que dice `mostrado`, como dato: null si lo termino una senal. */
  codigo: number | null;
  /** Si `mostrado` es solo el numero, sin la senal ni quien lo dio en una tuberia. */
  soloElCodigo: boolean;
  salida: Sumidero;
  errores: Sumidero;
  procesos: Set<Proceso>;
  /** El plazo, el Ctrl+C o un `kill %N`: no se arranca nada mas. */
  corte: AbortSignal;
  notas: Array<{ nota: NonNullable<Preparado["nota"]>; codigo: number | null }>;
  /** Si un `cd` de verdad (no el de una tuberia ni el de un trabajo) cambio la carpeta. */
  movioDir: boolean;
  /** Lo que un `wait` de esta linea esta esperando: si se corta, eso sigue vivo, y se dice. */
  esperando: Set<Trabajo>;
  /** Si es la linea de un trabajo de segundo plano: ahi un `wait` se esperaria a si mismo. */
  deFondo: boolean;
  /** Lo de fuera de la lista que la persona dejo correr en esta linea. */
  aprobados: ReadonlySet<string>;
}

/** Lo que devuelve un interno. */
interface Hecho {
  codigo: number;
  salida: string;
  errores: string;
}

type Destino = { tipo: "salida" } | { tipo: "errores" } | { tipo: "archivo"; fd: number } | { tipo: "nada" };

interface Etapa {
  comando: Comando;
  argv: string[];
  asignaciones: Array<[string, string]>;
  /** El nombre del interno, o null si es un programa. Un comando sin palabras es el interno "". */
  interno: string | null;
  preparado: Preparado | null;
  entrada: "tuberia" | "nada" | number;
  uno: Destino;
  dos: Destino;
  proceso?: Proceso;
  final?: Final;
  codigoInterno?: number;
  lectorSeFue: boolean;
}

interface Trabajo {
  numero: number;
  texto: string;
  /** Lo que imprimio desde la ultima vez que se miro con `jobs`. */
  nuevo: Tuberia;
  control: AbortController;
  procesos: Set<Proceso>;
  /** Se cumple cuando acaba, ya con `codigo` puesto: lo que espera `wait`. */
  fin: Promise<void>;
  codigo: number | null;
  acabado: boolean;
  parado: boolean;
  avisado: boolean;
  /** Cuando arranco (la linea, si paso a segundo plano por el plazo) y cuando acabo: el aviso dice cuanto tardo. */
  inicio: number;
  finEn: number | null;
  /** Todo lo que imprimio desde que arranco, en su archivo desde el principio (paso A). */
  entera: ArchivoDeSalida;
}

/** Desde la raiz; una carpeta de fuera (un `cd` con permiso), entera: `../../Downloads` no dice donde esta. */
const relativa = (raiz: string, ruta: string): string => {
  const desde = path.relative(raiz, ruta);
  const fuera = path.isAbsolute(desde) || desde === ".." || desde.startsWith(`..${path.sep}`);
  return (fuera ? ruta : desde).split(path.sep).join("/");
};

function codigoDe(final: Final): number {
  if (final.codigo !== null) return final.codigo;
  const numero = final.senal ? (constants.signals as Record<string, number>)[final.senal] : undefined;
  return numero ? 128 + numero : 1;
}

function buscarEnEntorno(entorno: NodeJS.ProcessEnv, nombre: string): string | undefined {
  if (nombre in entorno) return entorno[nombre];
  if (process.platform !== "win32") return undefined;
  // En Windows el entorno no distingue mayusculas: `$Path` y `$PATH` son lo mismo.
  const clave = Object.keys(entorno).find((k) => k.toUpperCase() === nombre.toUpperCase());
  return clave === undefined ? undefined : entorno[clave];
}

// ── el ejecutor ───────────────────────────────────────────────────────────────

export class Ejecutor {
  /** Donde dejo el ultimo `cd`. Es lo unico que pasa de una llamada a otra, con los trabajos. */
  dir: string;
  private readonly trabajos = new Map<number, Trabajo>();
  /** Lo lanzado en la ultima linea: ya se dijo "en segundo plano", y el aviso de que acabo espera una vuelta. */
  private recien = new Set<Trabajo>();
  /** La salida entera de lo que no cabe, fuera del proyecto (paso A). */
  private readonly salidas: Salidas;

  constructor(private readonly anfitrion: Anfitrion, opcionesDeSalidas: OpcionesDeSalidas = {}) {
    this.dir = anfitrion.raiz;
    this.salidas = new Salidas(opcionesDeSalidas, TOPE_SALIDA_COMANDO);
  }

  /** Otra conversacion: sin los trabajos, el `cd` ni las salidas de la anterior, que no sabe que existen. */
  reiniciar(): void {
    for (const trabajo of this.trabajos.values()) trabajo.control.abort();
    this.trabajos.clear();
    this.recien.clear();
    this.dir = this.anfitrion.raiz;
    this.salidas.olvidar();
  }

  /** La ruta de disco si `ruta` es la salida entera de algo de esta conversacion (`leer_archivo`); si no, null. */
  salidaPropia(ruta: string): string | null {
    return this.salidas.propia(ruta);
  }

  /** Si `ruta` cae en la carpeta de las salidas, de esta conversacion o de otra. */
  esDeLasSalidas(ruta: string): boolean {
    return this.salidas.esDeLaCarpeta(ruta);
  }

  /**
   * Para lo de segundo plano y ESPERA a que muera, con un tope. `reiniciar` solo
   * da la orden, y el banco juzga y borra la carpeta en cuanto acaba el turno: el
   * juez veria un archivo que el trabajo sigue cambiando, y en Windows borrar con
   * el proceso dentro da EPERM. Cada trabajo acaba a los 5 s de matarlo aunque algo
   * siga con su tuberia abierta (`soltar`), asi que el tope solo salta si ni eso.
   * Devuelve lo que siguio en marcha pasado el tope.
   */
  async pararSegundoPlano(topeMs = 10_000): Promise<string[]> {
    const trabajos = [...this.trabajos.values()];
    this.reiniciar();
    let reloj: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.all(trabajos.map((t) => t.fin)),
      new Promise((listo) => (reloj = setTimeout(listo, topeMs))),
    ]);
    clearTimeout(reloj);
    return trabajos.filter((t) => !t.acabado).map((t) => `[${t.numero}] ${t.texto}`);
  }

  /**
   * Corre una linea y devuelve su texto para el modelo y, aparte, sus datos: con que
   * codigo acabo, si paso a segundo plano, donde esta su salida entera y de que esta
   * hecho el texto (`resultado.ts`). Los pone aqui quien escribe el texto: el bucle y
   * las caras ya no los buscan en el.
   */
  async correr(linea: string, opciones: OpcionesDeLinea): Promise<Resultado> {
    const { raiz } = this.anfitrion;
    /** Un `ERROR` antes de correr nada: sin codigo, y sin notas. */
    const sinCorrer = (dicho: string): Resultado =>
      resultado(true, [texto(dicho)], { correr: { codigo: null, segundoPlano: false } });
    let analizada;
    try {
      analizada = analizar(linea);
    } catch (error) {
      if (error instanceof ErrorDeShell) return sinCorrer(`ERROR: ${error.message}`);
      throw error;
    }
    if (!analizada.length) return sinCorrer("ERROR: comando vacio");
    const aprobados = opciones.aprobados ?? new Set<string>();
    // Toda la linea, antes de correr nada: `node a.js && rm -rf .` o `node a.js && git push` no corren a medias.
    for (const programa of programasDe(analizada)) {
      if (INTERNOS.has(programa)) continue;
      const porque = this.anfitrion.noPermitido(programa, aprobados);
      if (porque) return sinCorrer(`ERROR: ${porque}`);
    }
    if (this.anfitrion.noPermitidoComando) {
      for (const comando of analizada.flatMap((c) => c.tuberias.flatMap((t) => t.comandos))) {
        const porque = this.anfitrion.noPermitidoComando(comando, aprobados);
        if (porque) return sinCorrer(`ERROR: ${porque}`);
      }
    }
    return this.correrAnalizada(analizada, opciones, aprobados, raiz);
  }

  private async correrAnalizada(
    linea: Linea,
    opciones: OpcionesDeLinea,
    aprobados: ReadonlySet<string>,
    raiz: string,
  ): Promise<Resultado> {
    let aviso: Pieza[] = [];
    if (!opciones.desde && !esCarpeta(this.dir)) {
      aviso = [nota(`(La carpeta donde te dejo el ultimo cd, ${relativa(raiz, this.dir)}/, ya no existe: vuelves a la ` +
        "carpeta de trabajo.)\n")];
      this.dir = raiz;
    }

    const inicio = Date.now();
    const control = new AbortController();
    let cortado = false;
    let interrumpido = false;
    // En un objeto: lo asignan funciones de abajo, y un `let` suelto TS lo daria por null.
    const estado = { rechazo: null as string | null, actual: 0, acabada: false, porSalida: false };
    // Lo que imprime, entero: en memoria y, si no cabe, en su archivo. Pasar del tope
    // para matar corta la linea, o el trabajo si ya paso a segundo plano (es su `control`).
    const entera = this.salidas.escritor(() => {
      estado.porSalida = true;
      control.abort();
    });
    const ultimaSalida: { ultimo: number | null } = { ultimo: null };
    const desvios = [new Desvio(ultimaSalida, entera), new Desvio(ultimaSalida, entera)] as const;
    const ctx: Contexto = {
      dir: opciones.desde ?? this.dir,
      base: this.anfitrion.entorno(),
      vars: new Map(),
      ultimo: 0,
      mostrado: "0",
      codigo: 0,
      soloElCodigo: true,
      salida: desvios[0],
      errores: desvios[1],
      procesos: new Set(),
      corte: control.signal,
      notas: [],
      movioDir: false,
      esperando: new Set(),
      deFondo: false,
      aprobados,
    };
    control.signal.addEventListener("abort", () => {
      for (const proceso of ctx.procesos) proceso.matar();
    });
    const alCortar = (): void => {
      interrumpido = true;
      control.abort();
    };
    // Cortado antes de empezar: no se arranca nada que haya que matar despues.
    if (opciones.senal?.aborted) alCortar();
    else opciones.senal?.addEventListener("abort", alCortar, { once: true });

    const lanzados: Trabajo[] = [];
    const ejecucion = (async () => {
      try {
        for (; estado.actual < linea.length; estado.actual++) {
          const cadena = linea[estado.actual]!;
          if (control.signal.aborted) break;
          if (cadena.fondo) lanzados.push(this.lanzarEnFondo(cadena, ctx));
          else await this.cadena(cadena, ctx);
        }
      } catch (error) {
        if (!(error instanceof Rechazo)) throw error;
        estado.rechazo = error.message;
      }
    })();
    const marcar = (): void => {
      estado.acabada = true;
    };
    ejecucion.then(marcar, marcar);

    let alFondo: Trabajo | null = null;
    let porQueSeCorta = "";
    try {
      const agotado = await new Promise<boolean>((listo) => {
        const reloj = setTimeout(() => listo(true), opciones.plazo);
        const acabo = (): void => {
          clearTimeout(reloj);
          listo(false);
        };
        ejecucion.then(acabo, acabo);
      });
      // Si acabo justo entre el reloj y aqui, no hay nada que pasar a segundo plano.
      const corte = agotado && !estado.acabada ? this.sinSegundoPlano(linea, ctx) : undefined;
      if (corte === null) {
        // Lo que queda de la linea, desde lo que corre ahora, sin lo ya lanzado con `&`.
        const texto = linea.slice(estado.actual).filter((c) => !c.fondo).map((c) => c.texto).join("; ");
        alFondo = this.pasarAlFondo(texto, ctx, control, ejecucion, estado, inicio, desvios, entera);
      } else {
        if (corte !== undefined) {
          cortado = true;
          porQueSeCorta = corte;
          control.abort();
        }
        await ejecucion;
      }
    } catch (error) {
      // Algo que no es un `Rechazo` (lo atrapa `ejecutarHerramienta`): el archivo, soltado.
      if (!alFondo) entera.cerrar();
      throw error;
    } finally {
      // Ya en segundo plano, un Ctrl+C no le llega: es un trabajo como los de `&`.
      opciones.senal?.removeEventListener("abort", alCortar);
    }
    // Un `cd` de una linea que siguio en segundo plano no se queda: el trabajo sigue
    // en su carpeta, y el siguiente comando empieza donde estaba (como en Claude Code).
    if (ctx.movioDir && !alFondo) this.dir = ctx.dir;
    this.recien = new Set(alFondo ? [...lanzados, alFondo] : lanzados);

    const errores = desvios[1].propio.texto;
    const completa = desvios[0].propio.texto + (errores ? `\n--- stderr ---\n${errores}` : "");
    // Con la raya de stderr puede no caber lo que el escritor aun tenia en memoria: tambien va al archivo.
    if (completa.length > TOPE_SALIDA_COMANDO) entera.crear();
    const salida = recortarPorElMedio(completa, TOPE_SALIDA_COMANDO, dondeVerLoRecortado(entera)).trim();
    // Lo de una linea que acabo ya no crece; lo que paso a segundo plano, si: lo cierra su trabajo.
    if (!alFondo) entera.cerrar();
    const { piezas: dondeEsta, ruta: guardada } =
      this.dondeEstaEntera(entera, alFondo !== null, completa.length > TOPE_SALIDA_COMANDO);
    /** Los datos de una linea que no acabo con un codigo: un `ERROR`, o lo que paso a segundo plano. */
    const sinCodigo = (segundoPlano: boolean) =>
      ({ correr: { codigo: null, segundoPlano, ...(guardada !== undefined ? { salida: guardada } : {}) } });
    // Donde corrio va en la salida: un comando en la carpeta equivocada da un
    // error que no se entiende sin ver el sitio.
    const sitio = ctx.dir === raiz ? "" : `en ${relativa(raiz, ctx.dir)}/ -- `;
    // Lo que un `wait` cortado esperaba sigue vivo: el corte de la linea no
    // llega a lo de segundo plano. Decir "con todo lo que habia arrancado" seria falso.
    const esperados = alFondo ? [] : [...ctx.esperando].filter((t) => !t.acabado);
    // Uno ya esperado o parado en esta misma linea no esta "en segundo plano".
    const fondo = lanzados
      .filter((t) => this.trabajos.get(t.numero) === t && !esperados.includes(t))
      .map((t) => `\n[${t.numero}] en segundo plano: ${t.texto}. Lo que imprima, con \`jobs\`${this.dondeVa(t)}; ` +
        `para pararlo, \`kill %${t.numero}\`.`)
      .join("");
    // En un `ERROR`, la ruta va en su primera linea, justo tras `ERROR: `, y la razon en
    // la siguiente: el modelo lee que fallo en la primera palabra. Detras de la razon no:
    // un rechazo largo la dejaba mas alla de los 400 caracteres que quedan al encoger
    // [medido, 07-11, tras fusionar `carpetas-con-permiso`, cuyo «queda fuera…» es mas largo].
    const error: Pieza[] = [texto("ERROR: "), ...dondeEsta];
    const numeros = esperados.map((t) => `%${t.numero}`).join(" ");
    const queSeCorto = esperados.length
      ? `se corto en el \`wait\`, pero lo que esperaba sigue en marcha en segundo plano, que no tiene plazo: ` +
        `${esperados.map((t) => `[${t.numero}] ${t.texto}`).join("; ")}.`
      : "se corto, con todo lo que habia arrancado.";

    if (alFondo) {
      const { numero } = alFondo;
      const queda = this.dir === raiz ? "la carpeta de trabajo" : `${relativa(raiz, this.dir)}/`;
      const cd = programasDe(linea).includes("cd")
        ? ` El \`cd\` de esta linea no se queda: el trabajo sigue en su carpeta, y tu siguiente comando empieza ` +
          `en ${queda}, como antes de ella.`
        : "";
      // Sin el si, ni con el, se mata nada: es una pista para que decida si esperar o
      // parar. Un bucle con un `console.log` no calla nunca, y `tsc` o `npm install`
      // pasan minutos sin imprimir (descartado a proposito, 02-11).
      // La ruta, lo primero: los resultados viejos se encogen a sus primeros 400 caracteres.
      return resultado(false, [
        ...dondeEsta,
        ...aviso,
        texto(`${sitio}no acabo en ${opciones.plazo / 1000} s y sigue en segundo plano como [${numero}] ` +
          `${alFondo.texto}: no se ha cortado nada. ${this.pistaDeSilencio(ultimaSalida.ultimo, opciones.plazo)} ` +
          `${queHacerTrasElPlazo(numero)}${cd}\nLo que alcanzo a imprimir (lo de despues, con \`wait %${numero}\` ` +
          `o \`jobs\`):\n${salida || "(nada)"}${fondo}`),
      ], sinCodigo(true));
    }
    if (interrumpido) {
      // Lo lee el modelo en el turno siguiente: tiene que saber que no fallo el
      // programa, que lo paro la persona, y que lo que arranco delante ya no esta vivo.
      return resultado(true, [
        ...error,
        texto(`${sitio}el usuario interrumpio el turno y el comando ${queSeCorto}` +
          `${esperados.length ? ` ${queHacerConLoEsperado(numeros)}` : ""} Lo que alcanzo a imprimir:\n` +
          `${salida || "(nada)"}${fondo}`),
      ], sinCodigo(false));
    }
    if (estado.porSalida) {
      // Lo corto el escritor, no el plazo: imprimia sin parar (un bucle con un
      // `console.log`), y eso, entero, no lo va a leer nadie.
      return resultado(true, [
        ...error,
        texto(`${sitio}el comando imprimio mas de ${enUnidades(this.salidas.topeParaMatar)} y se corto, con ` +
          "todo lo que habia arrancado: eso no es una salida que se pueda leer. Si hace falta correrlo, que imprima " +
          `menos (su opcion de silencio, o un filtro como \`| tail -50\`). Lo que alcanzo a imprimir:\n` +
          `${salida || "(nada)"}${fondo}`),
      ], sinCodigo(false));
    }
    if (cortado) {
      // Lo que alcanzo a imprimir va detras: "escuchando en el puerto 3000" es
      // justo lo que dice que el servidor SI arrancaba.
      const queHacer = esperados.length ? queHacerConLoEsperado(numeros, opciones.plazo) : porQueSeCorta;
      return resultado(true, [
        ...error,
        texto(`${sitio}el comando paso de ${opciones.plazo / 1000}s y ${queSeCorto} ${queHacer}` +
          ` Lo que alcanzo a imprimir:\n${salida || "(nada)"}${fondo}`),
      ], sinCodigo(false));
    }
    if (estado.rechazo !== null) {
      // Sin la frase del codigo de salida: lo de antes en la linea ya corrio, pero la
      // linea no acabo con un codigo, y el modelo no tiene que leer uno.
      return resultado(true, [
        ...error,
        texto(`${estado.rechazo}` +
          (salida ? `\n(Lo de antes en la linea ya habia corrido. Lo que imprimio:)\n${salida}` : "") + fondo),
      ], sinCodigo(false));
    }
    const notas = [...new Set(ctx.notas.map(({ nota, codigo }) => nota(codigo, salida)).filter(Boolean))].join("");
    // La linea del codigo, sola, la ventana no la repite: ya lo pone junto al comando.
    // Con el sitio delante o quien lo dio en una tuberia detras, dice algo mas, y se queda.
    const lineaDelCodigo = `codigo de salida: ${ctx.mostrado}\n`;
    const codigo: Pieza = sitio === "" && ctx.soloElCodigo
      ? { es: "codigo", texto: lineaDelCodigo }
      : texto(`${sitio}${lineaDelCodigo}`);
    return resultado(ctx.codigo !== 0, [
      ...dondeEsta,
      ...aviso,
      codigo,
      texto(`${salida || "(sin salida)"}${notas}${fondo}`),
    ], { correr: { codigo: ctx.codigo, segundoPlano: false, ...(guardada !== undefined ? { salida: guardada } : {}) } });
  }

  /**
   * La linea que dice donde esta la salida entera, con su salto, o ninguna si no hace
   * falta: va delante del resultado (paso A), como nota. Lo de segundo plano la tiene
   * siempre. `ruta`, la que nombra, para los datos del resultado.
   */
  private dondeEstaEntera(
    entera: ArchivoDeSalida,
    enSegundoPlano: boolean,
    recortada: boolean,
  ): { piezas: Pieza[]; ruta?: string } {
    if (!enSegundoPlano && !recortada) return { piezas: [] };
    if (entera.ruta === null) {
      if (!entera.fallo) return { piezas: [] };
      // «Recortada» solo si lo esta: lo corto que pasa a segundo plano cabe entero
      // [visto al revisar A y B, 07-11].
      return {
        piezas: [nota(`(La salida entera no se pudo guardar: ${entera.fallo}.${recortada ? " Aqui va recortada por el medio." : ""})\n`)],
      };
    }
    const ruta = rutaParaElModelo(entera.ruta);
    if (enSegundoPlano) return { piezas: dondeVaLoQuePasoAlFondo(entera.ruta, entera, this.salidas.topeDelArchivo), ruta };
    const lineas = cuantasLineas(entera);
    if (entera.fallo) {
      return {
        piezas: notaConRuta(
          `(La salida se empezo a guardar en ${ruta}, pero se quedo a medias (${entera.fallo}): ${lineas}`,
          ". Aqui va recortada por el medio; el final, aqui abajo.)\n",
        ),
        ruta,
      };
    }
    if (entera.lleno) {
      return {
        piezas: notaConRuta(
          `(La salida pasaba de ${enUnidades(this.salidas.topeDelArchivo)}: en ${ruta} estan sus primeras ${lineas}, ` +
            "y el archivo se paro ahi",
          `; el final, aqui abajo. ${LEERLA}.)\n`,
        ),
        ruta,
      };
    }
    return { piezas: notaConRuta(`(La salida entera, ${lineas}, esta en ${ruta}`, `: aqui va recortada por el medio. ${LEERLA}.)\n`), ruta };
  }

  /** Donde va la salida entera de un trabajo (`dondeVaElTrabajo`). */
  private dondeVa(trabajo: Trabajo): string {
    return dondeVaElTrabajo(trabajo.entera, this.salidas.topeDelArchivo);
  }

  /**
   * Por que lo que agoto el plazo se corta en vez de pasar a segundo plano, o null
   * si pasa. "" es el `wait` cortado: lo que esperaba sigue vivo, y lo dice el
   * mensaje de siempre (`queHacerConLoEsperado`).
   */
  private sinSegundoPlano(linea: Linea, ctx: Contexto): string | null {
    if ([...ctx.esperando].some((t) => !t.acabado)) return "";
    // Como Claude Code: un `sleep` delante es esperar a ciegas, y para eso esta `wait`.
    const primero = linea.find((c) => !c.fondo)?.tuberias[0]?.comandos[0];
    if (primero && /^sleep(\s|$)/.test(primero.texto)) return SLEEP_SE_CORTA;
    const corriendo = [...this.trabajos.values()].filter((t) => !t.acabado);
    if (corriendo.length >= EN_FONDO_MAX) {
      return `No paso a segundo plano porque ya hay ${corriendo.length} en segundo plano (el tope): ` +
        `${corriendo.map((t) => `[${t.numero}] ${t.texto}`).join("; ")}. Para alguno con \`kill %N\` (o espera ` +
        "a que acabe con `wait %N`) y vuelve a lanzarlo.";
    }
    return null;
  }

  /**
   * La linea que agoto su plazo, convertida en un trabajo como los de `&`: su
   * `control` es el de la linea (`kill %N` y `reiniciar` matan su arbol), y lo que
   * imprima desde ahora va al trabajo.
   */
  private pasarAlFondo(
    texto: string,
    ctx: Contexto,
    control: AbortController,
    ejecucion: Promise<void>,
    estado: { rechazo: string | null; porSalida: boolean },
    inicio: number,
    desvios: readonly Desvio[],
    entera: ArchivoDeSalida,
  ): Trabajo {
    const trabajo: Trabajo = {
      numero: this.siguienteNumero(),
      texto,
      nuevo: new Tuberia(),
      control,
      procesos: ctx.procesos,
      fin: Promise.resolve(),
      codigo: null,
      acabado: false,
      parado: false,
      avisado: false,
      inicio,
      finEn: null,
      entera,
    };
    // Lo de segundo plano tiene su archivo desde que arranca: con lo de antes de pasar, y lo
    // que siga (el `Desvio` lo sigue mandando ahi). Se va a mirar despues, no cuando cabe.
    entera.crear();
    // Las dos salidas juntas, como las de `&`. Lo que imprime ya va a su archivo por el
    // `Desvio`; lo que dice escuadron (un `ERROR`, que se paro por imprimir de mas), por
    // `decir`, que lo manda a los dos: el archivo dice tener todo, y sin eso, leyendolo,
    // el trabajo parecia acabar sin mas [visto al revisar A y B, 07-11].
    const sumidero: Sumidero = { anadir: (t) => trabajo.nuevo.anadir(t) };
    for (const desvio of desvios) desvio.desviar(sumidero);
    const decir = (texto: string): void => {
      entera.anadir(texto);
      sumidero.anadir(texto);
    };
    // Desde aqui es de segundo plano: un `wait` de lo que queda se esperaria a si mismo.
    ctx.deFondo = true;
    this.trabajos.set(trabajo.numero, trabajo);
    const fallo = (mensaje: string): void => {
      decir(`\nERROR: ${mensaje}\n`);
      ctx.ultimo = 1;
    };
    trabajo.fin = ejecucion
      .then(() => {
        if (estado.rechazo !== null) fallo(estado.rechazo);
      })
      .catch((error: unknown) => fallo((error as Error).message))
      .finally(() => {
        // Antes de cerrar el archivo: despues, lo que llega se ignora.
        if (estado.porSalida) decir(this.matadoPorSalida());
        entera.cerrar();
        trabajo.acabado = true;
        trabajo.codigo = ctx.ultimo;
        trabajo.finEn = Date.now();
      });
    return trabajo;
  }

  /** Lo que se le dice de un trabajo que se mato por imprimir de mas. */
  private matadoPorSalida(): string {
    return `\n(escuadron: se paro al pasar de ${enUnidades(this.salidas.topeParaMatar)} de salida: eso no es una ` +
      "salida que se pueda leer)\n";
  }

  /** Si seguia imprimiendo al pasar a segundo plano, o cuanto llevaba callado. */
  private pistaDeSilencio(ultimo: number | null, plazo: number): string {
    const otraParte = "(lo que mande a un archivo con `>` no se ve aqui; y callar no es colgarse: `tsc` o " +
      "`npm install` pasan minutos sin imprimir)";
    if (ultimo === null) return `Hasta ahora no ha impreso nada ${otraParte}.`;
    const callado = Date.now() - ultimo;
    // Callado es una parte buena del plazo, y como mucho 10 s: con 120 s de plazo,
    // 4 s sin imprimir es imprimir; con 1 s (las pruebas), medio segundo ya no.
    if (callado < Math.min(10_000, plazo / 4)) return `Al pasar, seguia imprimiendo (lo ultimo, hace ${Math.round(callado / 1000)} s).`;
    return `Al pasar, llevaba ${Math.round(callado / 1000)} s sin imprimir nada ${otraParte}.`;
  }

  /**
   * Lo que acabo en segundo plano y no se ha dicho, una vez, como avisa un shell al
   * volver al prompt. Lo pone `ejecutarHerramienta` al final del resultado de
   * CUALQUIER herramienta, fuera del marco de `enmarcarSiDaOrdenes`. Lo lanzado en
   * la ultima linea se salta una vez: esa linea ya lo dio por "en segundo plano".
   */
  avisosDeAcabados(): string {
    let texto = "";
    for (const trabajo of this.trabajos.values()) {
      if (!trabajo.acabado || trabajo.avisado || trabajo.parado || this.recien.has(trabajo)) continue;
      trabajo.avisado = true;
      const tardo = Math.round(((trabajo.finEn ?? Date.now()) - trabajo.inicio) / 1000);
      texto += `\n(escuadron: [${trabajo.numero}] ${trabajo.texto} acabo con codigo ${trabajo.codigo} tras ${tardo} s; ` +
        `lo que imprimio, con \`wait %${trabajo.numero}\`)`;
    }
    this.recien.clear();
    return texto;
  }

  // ── encadenar ───────────────────────────────────────────────────────────────

  private async cadena(cadena: Cadena, ctx: Contexto): Promise<void> {
    for (let k = 0; k < cadena.tuberias.length; k++) {
      if (ctx.corte.aborted) return;
      if (k > 0 && (cadena.ops[k - 1] === "&&" ? ctx.ultimo !== 0 : ctx.ultimo === 0)) continue;
      await this.tuberia(cadena.tuberias[k]!, ctx);
    }
  }

  private lanzarEnFondo(cadena: Cadena, ctx: Contexto): Trabajo {
    const corriendo = [...this.trabajos.values()].filter((t) => !t.acabado).length;
    if (corriendo >= EN_FONDO_MAX) {
      throw new Rechazo(
        `ya hay ${corriendo} cosas en segundo plano: para alguna con \`kill %N\` (las ves con \`jobs\`) antes ` +
          "de arrancar otra.",
      );
    }
    const control = new AbortController();
    let porSalida = false;
    const entera = this.salidas.escritor(() => {
      porSalida = true;
      control.abort();
    });
    // Desde que arranca: se va a mirar despues, y hasta entonces no se sabe cuanto imprimira.
    entera.crear();
    const trabajo: Trabajo = {
      numero: this.siguienteNumero(),
      texto: cadena.texto,
      nuevo: new Tuberia(),
      control,
      procesos: new Set(),
      fin: Promise.resolve(),
      codigo: null,
      acabado: false,
      parado: false,
      avisado: false,
      inicio: Date.now(),
      finEn: null,
      entera,
    };
    // Las dos salidas juntas, como se verian en una terminal; y enteras, a su archivo.
    const sumidero: Sumidero = {
      anadir: (t) => {
        entera.anadir(t);
        trabajo.nuevo.anadir(t);
      },
    };
    const suyo: Contexto = {
      ...ctx,
      vars: new Map(ctx.vars),
      salida: sumidero,
      errores: sumidero,
      procesos: trabajo.procesos,
      corte: control.signal,
      notas: [],
      movioDir: false,
      esperando: new Set(),
      deFondo: true,
    };
    control.signal.addEventListener("abort", () => {
      for (const proceso of trabajo.procesos) proceso.matar();
    });
    this.trabajos.set(trabajo.numero, trabajo);
    trabajo.fin = this.cadena(cadena, suyo)
      .catch((error: unknown) => {
        sumidero.anadir(`\nERROR: ${(error as Error).message}\n`);
        suyo.ultimo = 1;
      })
      .finally(() => {
        // Al archivo tambien, como el `ERROR` de arriba, y antes de cerrarlo.
        if (porSalida) sumidero.anadir(this.matadoPorSalida());
        entera.cerrar();
        trabajo.acabado = true;
        trabajo.codigo = suyo.ultimo;
        trabajo.finEn = Date.now();
      });
    return trabajo;
  }

  /**
   * El mayor que haya mas uno, como sh: con la lista vacia vuelve a ser el 1, y
   * `X & wait %1` (lo aconsejado, escrito antes de ver el numero) vale la segunda vez.
   */
  private siguienteNumero(): number {
    return Math.max(0, ...this.trabajos.keys()) + 1;
  }

  // ── una tuberia ─────────────────────────────────────────────────────────────

  private valorEn(ctx: Contexto): Valor {
    return (nombre) => {
      if (nombre === "?") return String(ctx.ultimo);
      if (nombre === "PWD") return ctx.dir;
      if (ctx.vars.has(nombre)) return ctx.vars.get(nombre) ?? undefined;
      return buscarEnEntorno(ctx.base, nombre);
    };
  }

  private entornoPara(ctx: Contexto, asignaciones: Array<[string, string]>): NodeJS.ProcessEnv {
    const entorno: NodeJS.ProcessEnv = { ...ctx.base };
    for (const [nombre, valor] of ctx.vars) {
      if (valor === null) delete entorno[nombre];
      else entorno[nombre] = valor;
    }
    entorno["PWD"] = ctx.dir;
    for (const [nombre, valor] of asignaciones) entorno[nombre] = valor;
    return entorno;
  }

  private async tuberia(encadenados: Encadenados, ctx: Contexto): Promise<void> {
    if (ctx.corte.aborted) return;
    const valor = this.valorEn(ctx);
    const n = encadenados.comandos.length;

    // 1. Expandir y preparar, sin tocar nada: si algo no vale, no se ha abierto ni lanzado nada.
    const etapas: Etapa[] = encadenados.comandos.map((comando, k) => {
      const asignaciones = comando.asignaciones.map(
        (a): [string, string] => [a.nombre, expandirEntera(a.valor, valor)],
      );
      const argv = comando.palabras.flatMap((p) => expandir(p, valor, ctx.dir));
      const interno = !argv.length ? "" : INTERNOS.has(argv[0]!) ? argv[0]! : null;
      return {
        comando, argv, asignaciones, interno,
        preparado: interno === null ? this.anfitrion.preparar(argv, ctx.dir, this.entornoPara(ctx, asignaciones), ctx.aprobados) : null,
        entrada: k === 0 ? "nada" : "tuberia",
        uno: { tipo: "salida" },
        dos: { tipo: "errores" },
        lectorSeFue: false,
      };
    });

    // 2. Las redirecciones, en orden: `> f 2>&1` no es `2>&1 > f`.
    const abiertos: number[] = [];
    try {
      for (const etapa of etapas) this.redirigir(etapa, valor, ctx.dir, abiertos);
    } catch (error) {
      for (const fd of abiertos) closeSync(fd);
      throw error;
    }

    // 3. Arrancar los programas y cablear.
    const stdio = (d: Destino): "pipe" | "ignore" | number =>
      d.tipo === "archivo" ? d.fd : d.tipo === "nada" ? "ignore" : "pipe";
    const entradas: Array<Entrada | null> = etapas.map(() => null);
    for (const etapa of etapas) {
      if (!etapa.preparado) continue;
      const entrada = typeof etapa.entrada === "number" ? etapa.entrada : etapa.entrada === "tuberia" ? "pipe" : "ignore";
      const arrancado = arrancar(etapa.preparado, ctx.dir, [entrada, stdio(etapa.uno), stdio(etapa.dos)]);
      if (!("hijo" in arrancado)) {
        etapa.final = arrancado;
        continue;
      }
      etapa.proceso = arrancado;
      ctx.procesos.add(arrancado);
      void arrancado.fin.then(() => ctx.procesos.delete(arrancado));
    }
    etapas.forEach((etapa, k) => {
      if (etapa.proceso?.hijo.stdin) entradas[k] = new Entrada(etapa.proceso.hijo.stdin);
    });

    /** A donde va lo que la etapa k manda a "salida" o a "errores". */
    const destinoDe = (d: Destino, k: number): Sumidero | Entrada | null => {
      if (d.tipo === "errores") return ctx.errores;
      if (d.tipo !== "salida") return null;
      return k === n - 1 ? ctx.salida : entradas[k + 1] ?? null;
    };

    const esperas: Promise<unknown>[] = [];
    etapas.forEach((etapa, k) => {
      const proceso = etapa.proceso;
      if (proceso) {
        for (const [lectura, d] of [[proceso.hijo.stdout, etapa.uno], [proceso.hijo.stderr, etapa.dos]] as const) {
          if (!lectura) continue;
          const destino = destinoDe(d, k);
          if (destino instanceof Entrada) destino.fuente(lectura);
          else if (destino) lectura.setEncoding("utf8").on("data", (t: string) => destino.anadir(t));
          else lectura.resume(); // nadie la lee: un interno detras, o un `<` que gana a la tuberia
        }
        entradas[k + 1]?.sellar();
        // El que lee se fue antes que el que escribe: a este se le cierra la
        // tuberia y su fallo no cuenta (`yes | head -1`).
        const siguiente = etapas[k + 1]?.proceso;
        if (siguiente && entradas[k + 1]) {
          siguiente.hijo.once("exit", () => {
            if (!proceso.salio) {
              etapa.lectorSeFue = true;
              entradas[k + 1]!.cortar();
            }
          });
        }
        esperas.push(proceso.fin.then((final) => (etapa.final = final)));
        return;
      }
      if (etapa.interno === null) {
        entradas[k + 1]?.sellar(); // no llego a arrancar
        return;
      }
      // Un interno dentro de una tuberia trabaja sobre una copia: su `cd` no se queda, como en sh.
      const suyo = n > 1 ? { ...ctx, vars: new Map(ctx.vars), movioDir: false } : ctx;
      esperas.push(
        this.interno(etapa, suyo).then(({ codigo, salida, errores }) => {
          etapa.codigoInterno = codigo;
          for (const [texto, d] of [[salida, etapa.uno], [errores, etapa.dos]] as const) {
            if (!texto) continue;
            if (d.tipo === "archivo") {
              writeSync(d.fd, texto);
              continue;
            }
            const destino = destinoDe(d, k);
            if (destino instanceof Entrada) destino.texto(texto);
            else destino?.anadir(texto);
          }
          entradas[k + 1]?.sellar();
        }),
      );
    });
    try {
      await Promise.all(esperas);
    } finally {
      for (const fd of abiertos) closeSync(fd);
    }

    const fallido = etapas.find((e) => e.final?.error);
    if (fallido) throw new Rechazo(`al ejecutar \`${fallido.comando.texto}\`: ${fallido.final!.error!.message}`);

    // 4. El codigo: el del ultimo, salvo que antes fallara otro que no se quedo sin lector.
    const codigoDeEtapa = (e: Etapa): number => e.final ? codigoDe(e.final) : e.codigoInterno ?? 0;
    let decide = n - 1;
    for (let k = n - 1; k >= 0; k--) {
      if (codigoDeEtapa(etapas[k]!) !== 0 && !etapas[k]!.lectorSeFue) {
        decide = k;
        break;
      }
    }
    const etapa = etapas[decide]!;
    ctx.ultimo = codigoDeEtapa(etapa);
    const final = etapa.final;
    const porSenal = final !== undefined && final.codigo === null && Boolean(final.senal);
    ctx.mostrado = porSenal ? `ninguno (lo termino la senal ${final!.senal})` : String(ctx.ultimo);
    ctx.codigo = porSenal ? null : ctx.ultimo;
    ctx.soloElCodigo = !porSenal && decide === n - 1;
    if (decide !== n - 1) {
      ctx.mostrado += ` (lo dio \`${etapa.comando.texto}\`: en una tuberia cuenta el que falla, no el ultimo)`;
    }
    for (const e of etapas) {
      if (e.preparado?.nota && e.final) ctx.notas.push({ nota: e.preparado.nota, codigo: e.final.codigo });
    }
  }

  private redirigir(etapa: Etapa, valor: Valor, dir: string, abiertos: number[]): void {
    for (const r of etapa.comando.redirecciones) {
      if (r.fd > 2) throw new Rechazo(`el descriptor ${r.fd} no existe aqui: solo 0, 1 y 2 (\`2>\`, \`2>&1\`).`);
      if (r.op === "dup") {
        if (r.fd === 0 || (r.a !== 1 && r.a !== 2)) throw new Rechazo("`N>&M` solo junta la salida y los errores: `2>&1` o `1>&2`.");
        const copia = r.a === 1 ? etapa.uno : etapa.dos;
        if (r.fd === 1) etapa.uno = copia;
        else etapa.dos = copia;
        continue;
      }
      const ruta = expandirEntera(r.destino, valor);
      if (r.op === "<") {
        if (r.fd !== 0) throw new Rechazo(`\`${r.fd}<\`: solo se lee por la entrada, con \`<\`.`);
        const fd = this.anfitrion.abrir(ruta, dir, "<");
        if (fd !== null) abiertos.push(fd);
        etapa.entrada = fd ?? "nada";
        continue;
      }
      if (r.fd === 0) throw new Rechazo("`0>`: la entrada no se escribe; para leer un archivo, `<`.");
      const fd = this.anfitrion.abrir(ruta, dir, r.op);
      if (fd !== null) abiertos.push(fd);
      const destino: Destino = fd === null ? { tipo: "nada" } : { tipo: "archivo", fd };
      if (r.fd === 1) etapa.uno = destino;
      else etapa.dos = destino;
    }
  }

  // ── lo que hace el propio shell ─────────────────────────────────────────────

  private async interno(
    etapa: Etapa,
    ctx: Contexto,
  ): Promise<Hecho> {
    const bien = (salida = ""): Hecho => ({ codigo: 0, salida, errores: "" });
    const mal = (errores: string): Hecho => ({ codigo: 1, salida: "", errores: `${errores}\n` });
    const args = etapa.argv.slice(1);
    switch (etapa.interno) {
      case "": // solo asignaciones (y quiza redirecciones, ya abiertas)
        for (const [nombre, valor] of etapa.asignaciones) ctx.vars.set(nombre, valor);
        return bien();
      case "cd": {
        if (args.length > 1) return mal("cd: una sola carpeta");
        if (args[0] === "-") return mal("cd -: aqui no hay carpeta anterior; di a cual vas");
        const destino = this.anfitrion.carpeta(args[0] ?? this.anfitrion.raiz, ctx.dir);
        if (destino === null) return mal(`cd: no existe la carpeta ${args[0]}`);
        ctx.dir = destino;
        ctx.movioDir = true;
        return bien();
      }
      case "pwd":
        return bien(`${ctx.dir}\n`);
      case "echo": {
        let resto = args;
        let saltoFinal = true;
        let escapes = false;
        while (resto[0] === "-n" || resto[0] === "-e") {
          if (resto[0] === "-n") saltoFinal = false;
          else escapes = true;
          resto = resto.slice(1);
        }
        let texto = resto.join(" ");
        if (escapes) texto = texto.replace(/\\([ntr\\])/g, (_, c: string) => ({ n: "\n", t: "\t", r: "\r", "\\": "\\" })[c]!);
        return bien(saltoFinal ? `${texto}\n` : texto);
      }
      case "export":
        for (const arg of args) {
          const asignacion = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/.exec(arg);
          if (asignacion) ctx.vars.set(asignacion[1]!, asignacion[2]!);
          else if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(arg)) return mal(`export: \`${arg}\` no es un nombre de variable`);
        }
        return bien();
      case "unset":
        for (const arg of args) ctx.vars.set(arg, null);
        return bien();
      case "true":
        return bien();
      case "false":
        return { codigo: 1, salida: "", errores: "" };
      case "sleep": {
        const segundos = Number(String(args[0] ?? "").replace(/s$/, ""));
        if (args.length !== 1 || !Number.isFinite(segundos) || segundos < 0) {
          return mal("sleep: un numero de segundos (`sleep 2`, `sleep 0.5`)");
        }
        // Arranca en el mismo tick que se miro `corte` (`tuberia`): no puede llegar ya cortado.
        await new Promise<void>((listo) => {
          const reloj = setTimeout(listo, segundos * 1000);
          ctx.corte.addEventListener("abort", () => {
            clearTimeout(reloj);
            listo();
          }, { once: true });
        });
        return bien();
      }
      case "jobs":
        return bien(this.jobs());
      case "kill":
        return this.kill(args);
      case "wait":
        return this.esperar(args, ctx);
      default:
        throw new Error(`interno sin hacer: ${etapa.interno}`);
    }
  }

  private jobs(): string {
    if (!this.trabajos.size) return "(no hay nada en segundo plano)\n";
    const trabajos = [...this.trabajos.values()];
    return trabajos.map((trabajo) => this.informe(trabajo, topePorTrabajo(2_000, trabajos.length))).join("");
  }

  /**
   * Como va un trabajo y lo que imprimio desde la ultima vez, con donde esta entero.
   * Visto acabado, sale de la lista, como en un shell. `wait` lo da como un comando:
   * es su salida, y desde el paso B la de lo que paso a segundo plano por el plazo,
   * con el error en medio. `jobs` es mirar mientras corre: ahi basta con menos.
   */
  private informe(trabajo: Trabajo, tope: number): string {
    const estado = trabajo.acabado ? `acabo con codigo ${trabajo.codigo}` : "corriendo";
    const nuevo = trabajo.nuevo.texto.trimEnd();
    trabajo.nuevo = new Tuberia();
    if (trabajo.acabado) this.trabajos.delete(trabajo.numero);
    const dondeVa = this.dondeVa(trabajo);
    return `[${trabajo.numero}] ${estado}: ${trabajo.texto}${dondeVa}\n` +
      `${nuevo ? recortarPorElMedio(nuevo, tope, dondeVerLoRecortado(trabajo.entera)) : "(no ha impreso nada desde la ultima vez)"}\n`;
  }

  /** `%1`, o `%%`/`%+` para el ultimo. Un PID suelto no: podria ser de cualquiera. */
  private trabajoDe(objetivo: string): Trabajo | undefined {
    const numero = objetivo === "%%" || objetivo === "%+"
      ? Math.max(0, ...this.trabajos.keys())
      : Number(/^%(\d+)$/.exec(objetivo)?.[1]);
    return this.trabajos.get(numero);
  }

  /** Para un error: los que hay, o que no hay ninguno. */
  private cualesHay(): string {
    if (!this.trabajos.size) return "Ahora no hay ninguno.";
    const lista = [...this.trabajos.values()].map(
      (t) => `%${t.numero} (${t.texto}, ${t.acabado ? `acabo con codigo ${t.codigo}` : "corriendo"})`,
    );
    return `Hay: ${lista.join("; ")}.`;
  }

  /**
   * `wait %N` espera al trabajo y da su codigo; `wait` sin nada, a todos, y da 0,
   * como sh. Atiende el corte de la linea (el plazo, el Ctrl+C) pero NO se lo
   * pasa al trabajo: es de segundo plano, y dejar de esperar no es pararlo (eso
   * es `kill`). Lo que diga entonces la linea lo pone `correr`, con `esperando`.
   */
  private async esperar(args: string[], ctx: Contexto): Promise<Hecho> {
    if (ctx.deFondo) {
      return {
        codigo: 1,
        salida: "",
        errores: "wait: dentro de un trabajo de segundo plano se esperaria a si mismo para siempre; `wait` va " +
          "en su propia linea, sin `&`\n",
      };
    }
    const objetivos: Trabajo[] = [];
    // Todos antes de esperar a ninguno: con uno que no existe no se espera a medias.
    for (const arg of args) {
      const trabajo = this.trabajoDe(arg);
      if (!trabajo) {
        return {
          codigo: 127, // el de sh para un trabajo que no hay
          salida: "",
          errores: `wait: ${arg} no es nada que hayas dejado en segundo plano; se espera por su numero, ` +
            `\`wait %1\`. ${this.cualesHay()}\n`,
        };
      }
      objetivos.push(trabajo);
    }
    if (!args.length) objetivos.push(...this.trabajos.values());
    if (!objetivos.length) return { codigo: 0, salida: "(no hay nada en segundo plano)\n", errores: "" };

    const pendientes = objetivos.filter((t) => !t.acabado);
    for (const trabajo of pendientes) ctx.esperando.add(trabajo);
    const acabaron = await new Promise<boolean>((listo) => {
      // Arranca en el mismo tick que se miro `corte` (`tuberia`): no puede llegar ya cortado.
      const alCortar = (): void => listo(false);
      ctx.corte.addEventListener("abort", alCortar, { once: true });
      void Promise.all(pendientes.map((t) => t.fin)).then(() => {
        ctx.corte.removeEventListener("abort", alCortar);
        listo(true);
      });
    });
    // Cortado: lo que se ve es el mensaje del corte, que mira `esperando`.
    if (!acabaron) return { codigo: 130, salida: "", errores: "" };
    const salida = objetivos.map((trabajo) => this.informe(trabajo, topePorTrabajo(TOPE_SALIDA_COMANDO, objetivos.length))).join("");
    const ultimo = objetivos[objetivos.length - 1]!;
    return { codigo: args.length ? ultimo.codigo ?? 1 : 0, salida, errores: "" };
  }

  private kill(args: string[]): Hecho {
    // Las senales no se eligen: siempre se lleva el arbol entero.
    const objetivos = args.filter((a) => !/^-/.test(a));
    if (!objetivos.length) return { codigo: 1, salida: "", errores: "kill: di cual, por su numero: `kill %1`\n" };
    let salida = "";
    let errores = "";
    for (const objetivo of objetivos) {
      const trabajo = this.trabajoDe(objetivo);
      if (!trabajo) {
        // Un PID suelto podria ser de cualquiera: aqui solo se para lo arrancado aqui.
        errores += `kill: ${objetivo} no es nada que hayas dejado en segundo plano; se para por su numero, ` +
          "`kill %1` (los ves con `jobs`)\n";
        continue;
      }
      const { numero } = trabajo;
      this.trabajos.delete(numero);
      if (trabajo.acabado) {
        salida += `[${numero}] ya habia acabado, con codigo ${trabajo.codigo}: ${trabajo.texto}\n`;
        continue;
      }
      trabajo.parado = true;
      trabajo.control.abort();
      salida += `[${numero}] parado: ${trabajo.texto}\n`;
    }
    return { codigo: errores ? 1 : 0, salida, errores };
  }
}

/**
 * Lo que se ensena de cada uno de `cuantos` trabajos en un `jobs` o un `wait`, para
 * que todo junto, con su cabecera y su aviso de recorte, quepa en el resultado: si
 * no, la linea se recortaba otra vez y, desde el paso A, guardaba en otro archivo
 * lo ya recortado. Cada trabajo tiene el suyo entero.
 */
function topePorTrabajo(tope: number, cuantos: number): number {
  return Math.max(500, Math.min(tope, Math.floor(TOPE_SALIDA_COMANDO / cuantos) - 600));
}

function esCarpeta(ruta: string): boolean {
  try {
    return existsSync(ruta) && statSync(ruta).isDirectory();
  } catch {
    return false;
  }
}
