/**
 * La caja: las RUTAS que el agente toca viven aqui dentro. Fuera, solo lo que la
 * persona apruebe (usuario, 02-11: «mas libre, como Claude Code»): la caja dice que
 * hay que pedir (`queHayQuePedirFuera`) y el bucle lo pregunta antes de tocar nada.
 *
 * El limite hay que decirlo entero, porque una promesa de seguridad que no se
 * cumple es peor que no hacerla: **esto contiene rutas, no ejecucion**. Cada
 * herramienta que abre un archivo pasa por `resolver` y no puede salir --
 * `rm ../../importante.txt` no llega a ninguna parte-- pero `correr` arranca
 * programas de verdad, y un programa hace lo que quiera: [medido en el v1]
 * `python -c open('C:/.../fuera.txt','w').write('x')` escribio fuera de la
 * caja y devolvio codigo 0.
 *
 * Eso era todo hasta el 13-09-2026. Desde entonces hay una pieza mas, y esta
 * es la linea exacta de lo que contiene y lo que no:
 *
 *   - **`node` SI esta contenido.** Lo que el modelo escribe y ejecuta corre
 *     con el modelo de permisos de Node: escribe solo dentro de la caja y no
 *     puede lanzar otros procesos (`banderasDeCaja`). Lo sujeta el runtime.
 *   - **`python` tiene MEDIA caja.** No existe un `--permission` de Python: lo
 *     que hay es un audit hook inyectado por el entorno (`src/jaula.ts`). Para
 *     accidentes, pero NO a un adversario: corre dentro del mismo interprete
 *     que el codigo del modelo y un `ctypes` lo salta. Son garantias distintas
 *     y se dicen distintas.
 *   - **`pip` y `npx` NO.** Descargan y ejecutan codigo de fuera, y `pip`
 *     escribe en sus caches por diseno.
 *   - **`npm`, `tsc` y `vitest` quedan fuera a proposito**, aunque se lancen
 *     con node: necesitan lanzar procesos y escribir en sus caches, y sin eso
 *     el agente no puede correr las pruebas del proyecto en el que trabaja.
 *
 * Asi que contra un agente DIRIGIDO la lista blanca sigue siendo una barandilla
 * y no un muro. Contener eso pide aislamiento del sistema operativo (un
 * contenedor, un usuario aparte), y eso sigue sin estar.
 */

import {
  existsSync, mkdirSync, openSync, readFileSync, writeFileSync, renameSync,
  rmSync, statSync, readdirSync, realpathSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import * as edicion from "./edicion.js";
import * as lectura from "./lectura.js";
import type { ErroresConAlcance, Fallo } from "./vision/lenguaje.js";
import { esquemaPythonAst } from "./vision/python.js";
import { Vision, visionApagada, type OpcionesDeVision, type QueVer } from "./vision/vision.js";
import { carpetasDeProgramasDeUnix, comoLanzar, nombreDelPrograma, nuloDeWindows, resolverEjecutable } from "./comando.js";
import { Ejecutor, INTERNOS, PLAZO_MAXIMO, Rechazo, type Preparado } from "./ejecutor.js";
import { bien, conMas, fallido, resultado, type Resultado } from "./resultado.js";
import { rutaParaElModelo, type OpcionesDeSalidas } from "./salidas.js";
import { analizar, expandir, literal, type Comando, type Linea } from "./shell.js";
import { MARCA, banderaQueApaga, entornoDeJaula } from "./jaula.js";
import { banderaQueLanza, banderasFijas } from "./buscadores.js";
import {
  estaAprobadoPorSubcomando,
  subcomandoDinamicoConVariable,
  subcomandoQuePidePermiso,
  tieneSubcomandoControlado,
} from "./subcomandos.js";

export { TOPE_SALIDA_COMANDO, PLAZO_MAXIMO, Tuberia, matarArbol } from "./ejecutor.js";
export const ESPERA_COMANDO = 120_000; // ms

/**
 * Variables del entorno que NO llegan a los programas que corre el agente.
 *
 * [medido, 12-09-2026] `node -e "console.log(process.env.OPENAI_API_KEY)"`
 * imprimia la clave del propio agente, y esa salida viaja al proveedor en la
 * llamada siguiente. No hace falta un ataque para eso: basta un test que
 * vuelque el entorno al fallar. Se decide por el NOMBRE, como los archivos de
 * claves de `lectura.ts`, y por lo mismo: adivinar por el valor falla en los
 * dos sentidos.
 */
const VARIABLES_CON_CLAVES = /KEY|TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE|_PWD$/i;
// `_PWD$`: [visto, 02-11] `MYSQL_PWD` es la contrasena de `mysql` y no lleva PASSW. Con
// la barra baja delante, para que `PWD` y `OLDPWD` (la carpeta) sigan llegando.
/** Las que con mas seguridad son una contrasena: van primero cuando se nombran. */
const CONTRASENAS = /PASSW|_PWD$|SECRET|CREDENTIAL|PRIVATE/i;
/**
 * La configuracion de git por entorno va en grupo, y se va entera. [medido,
 * 27-09-2026] El filtro de arriba se llevaba `GIT_CONFIG_KEY_0` (lleva KEY) y
 * dejaba `GIT_CONFIG_COUNT` y `GIT_CONFIG_VALUE_0`: todo git fallaba con
 * "missing config key GIT_CONFIG_KEY_0". Y entera no se puede dejar: un
 * `http.extraHeader` lleva el token en el VALUE, que el nombre no delata. Por
 * lo mismo se va `GIT_CONFIG_PARAMETERS`: [medido, 27-09-2026] un `git -c
 * http.extraHeader="Authorization: Bearer x"` se lo deja a sus hijos (un hook,
 * un alias `!`) con el token en claro. `GIT_CONFIG_GLOBAL` y compania son rutas
 * a archivos: se quedan.
 */
const CONFIG_DE_GIT = /^GIT_CONFIG_(?:COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)$/i;

export function entornoSinClaves(entorno: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(entorno).filter(([nombre]) => !VARIABLES_CON_CLAVES.test(nombre) && !CONFIG_DE_GIT.test(nombre)),
  );
}

/**
 * Los NOMBRES de las variables con claves que `entornoSinClaves` quita de este
 * entorno, nunca sus valores: las contrasenas primero, que es lo que suele faltarle
 * a un programa que falla. La configuracion de git no: no es lo que se busca.
 */
export function clavesQuitadas(entorno: NodeJS.ProcessEnv = process.env): string[] {
  const quitadas = Object.keys(entorno).filter((n) => VARIABLES_CON_CLAVES.test(n) && !CONFIG_DE_GIT.test(n)).sort();
  return [...quitadas.filter((n) => CONTRASENAS.test(n)), ...quitadas.filter((n) => !CONTRASENAS.test(n))];
}

/**
 * Solo estos programas. Lista blanca, no lista negra: lo que no esta, no corre.
 * Una lista negra es una lista de lo que se te ocurrio. Lo que hace el propio
 * shell (`cd`, `echo`, `jobs`...) va aparte, en `INTERNOS` (`src/ejecutor.ts`).
 *
 * `mkdir`, `mv`, `rm` y `del` NO estan a proposito, aunque el agente necesite
 * mover y borrar: un comando recibe sus rutas ya montadas y se salta
 * `resolver`, asi que `rm ..\..\importante.txt` saldria de la caja por la
 * puerta de al lado. Mover y borrar son herramientas. Por lo mismo no estan
 * `sed` (`-i`), `find` (`-delete`, `-exec`), `xargs` ni `tee`: escriben o lanzan
 * otros programas por sus argumentos.
 *
 * `grep`, `head`, `tail`, `wc`, `sort` y `uniq` entraron con las tuberias: son
 * lo que va detras de un `|`. En Windows vienen con Git (`usr\bin`), igual que
 * `cat` y `ls`, aunque esa carpeta no este en el PATH (`carpetasDeProgramasDeUnix`).
 * `jq`, porque el modelo escribe `| jq` por reflejo y le salia
 * "no esta permitido" [usuario, 01-11]: no lanza programas ni escribe archivos
 * (lo que redirija con `>` pasa por la caja). En Windows no viene con nada, ni con
 * Git [medido, 01-11]: sale "no esta instalado". `rg` y `fd`, por lo mismo
 * [usuario, 01-11], sin las banderas con las que lanzan otros programas
 * (`src/buscadores.ts`); tampoco vienen con Windows ni con Git [SUPUESTO]. Sin
 * `fd`, corre `fdfind`, su nombre en Debian y Ubuntu (ver `preparar`).
 */
export const PERMITIDOS = new Set([
  "node", "npm", "tsc", "vitest",
  "python", "python3", "py", "pytest", "pip",
  "git", "ls", "dir", "cat", "where", "which",
  "grep", "head", "tail", "wc", "sort", "uniq", "jq", "rg", "fd",
]);
// `npx` salio de la lista blanca silenciosa (Hallazgo #1): descarga y ejecuta paquetes
// arbitrarios; ahora pide confirmacion explicita como cualquier programa externo.
// `git`, `npm` y `pip` siguen aqui solo para sus subcomandos seguros (`src/subcomandos.ts`).
// `type` estuvo aqui y se quito. [medido] Al probar los 17 nombres uno a uno
// era el unico que fallaba por NO EXISTIR en disco, no por no estar instalado:
// es un builtin de `cmd.exe`, asi que solo correria con shell -- y aqui no hay
// shell a proposito. Un nombre en la lista blanca que nunca puede funcionar
// solo sirve para que el modelo gaste un paso intentandolo. `cat` hace lo
// mismo y si funciona. Sigue en `NO_VERIFICAN` (bucle.ts) a proposito: esa
// lista se declara al reves y quitarlo de ahi solo ganaria un agujero el dia
// que alguien lo readmita aqui.

/**
 * Los interpretes cuyo codigo SI se mete en la jaula de Python (`src/jaula.ts`).
 *
 * `pip` y `pytest` NO estan, por lo mismo que `npm` y `vitest` se quedan fuera
 * de la caja de node: son herramientas del proyecto, necesitan escribir en sus
 * caches y lanzar procesos. Lo que se contiene es el codigo que el modelo acaba
 * de escribir.
 */
const PYTHON = new Set(["python", "python3", "py"]);

/**
 * Lo que el agente no borra ni mueve pase lo que pase. `.git` es el boton de
 * deshacer de la carpeta de trabajo: si se lo puede llevar, no queda red de
 * seguridad debajo de nada de lo demas.
 */
export const INTOCABLES = new Set([".git"]);

/** Un tramo de lineas visto: [desde, hasta], ambos inclusive. */
type Tramo = [number, number];

export interface OpcionesDeCaja {
  /** Milisegundos antes de cortar un comando. Existe para probar el corte sin esperar dos minutos. */
  esperaComando?: number;
  /**
   * Lo que puede tardar git en dar la lista de `buscar` y `listar` (`PLAZO_GIT_MS`). Existe
   * para las pruebas: con `Infinity` lo que sale no depende de lo rapida que sea la maquina,
   * y con 0 git no llega a lanzarse.
   */
  plazoGitMs?: number;
  /**
   * Carpetas anadidas al arrancar (`--add-dir`, como en Claude Code): dentro de ellas
   * se lee y se escribe como en la de trabajo, sin preguntar. Tienen que existir.
   */
  anadidas?: string[];
  /** Lo mismo para el analizador de `ver_codigo`. */
  vision?: OpcionesDeVision;
  /**
   * Donde guardar la salida que no cabe (`src/salidas.ts`), y sus topes. Por defecto,
   * la carpeta de datos de escuadron; las pruebas dicen la suya (`pruebas/aislar.ts`).
   */
  salidas?: OpcionesDeSalidas;
}

/**
 * Si `destino` esta dentro de `raiz`, o es ella.
 *
 * Se mira si el PRIMER TRAMO es `..`, no si la ruta empieza por `..`:
 * [medido, 12-09-2026] `..foo.txt` es un archivo de dentro y se rechazaba como
 * "fuera de la caja".
 */
function dentroDe(raiz: string, destino: string): boolean {
  const relativa = path.relative(raiz, destino);
  return !path.isAbsolute(relativa) && relativa !== ".." && !relativa.startsWith(`..${path.sep}`);
}

/**
 * La ruta REAL de la parte que ya existe, con lo que aun no existe pegado
 * detras. Lo que no existe no puede ser un enlace; lo que existe, si.
 */
function rutaReal(destino: string): string {
  let existe = destino;
  const resto: string[] = [];
  while (!existsSync(existe)) {
    const arriba = path.dirname(existe);
    if (arriba === existe) return destino;
    resto.unshift(path.basename(existe));
    existe = arriba;
  }
  try {
    return path.join(realpathSync.native(existe), ...resto);
  } catch {
    return destino;
  }
}

/** `~` y `~/...` son la carpeta personal, como en un shell: el modelo la escribe asi. */
export function expandirCasa(ruta: string): string {
  if (ruta === "~") return homedir();
  if (/^~[\\/]/.test(ruta)) return path.join(homedir(), ruta.slice(2));
  return ruta;
}

/** Si la ruta es una raiz de disco (`/`, `C:\`): aprobarla para siempre seria aprobar el equipo entero. */
const esRaizDeDisco = (carpeta: string): boolean => path.parse(carpeta).root === carpeta;

/**
 * En Windows las carpetas personales se llaman en ingles aunque el Explorador las
 * ensene en espanol [usuario, 02-11: quiso un `.md` en Descargas y no pudo]. Sin esto,
 * `~/Descargas/notas.md` CREABA una carpeta Descargas nueva al lado de Downloads.
 */
const CARPETAS_PERSONALES: Record<string, string> = {
  descargas: "Downloads", documentos: "Documents", escritorio: "Desktop",
  imagenes: "Pictures", "imágenes": "Pictures", musica: "Music", "música": "Music",
  videos: "Videos", "vídeos": "Videos",
};

/** Si el primer tramo que no existe es una carpeta personal en espanol y la de ingles si esta, cual. */
function pistaDeCarpetaPersonal(destino: string): string | null {
  let existe = destino;
  let primera = "";
  while (!existsSync(existe)) {
    const arriba = path.dirname(existe);
    if (arriba === existe) return null;
    primera = path.basename(existe);
    existe = arriba;
  }
  const ingles = CARPETAS_PERSONALES[primera.toLowerCase()];
  if (!ingles || !existsSync(path.join(existe, ingles))) return null;
  return `no existe ${path.join(existe, primera)}: la de verdad es ${path.join(existe, ingles)} ` +
    `(las carpetas personales se llaman en ingles aunque el Explorador las ensene en espanol). Usa esa.`;
}

/** Lo que se le dice al modelo tras tocar algo de fuera: alli no llega el punto de retorno. */
export const SIN_DESHACER =
  "\n(Esto es fuera de la carpeta de trabajo, y ahi no hay deshacer: el punto de retorno solo la cubre a ella.)";

const noSeTocaUnSecreto = (ruta: string): Resultado => fallido(
  `ERROR: ${ruta} guarda claves que no has visto (te llegan tapadas), asi que no lo borras ni ` +
  `lo mueves: si hay que hacerlo, diselo al usuario en tu resumen.`,
);

/**
 * El primer caracter de la ruta que Windows no admite en un nombre, o null.
 * Los dos puntos de una letra de unidad (`C:\`) no cuentan; sin barra detras
 * (`a:b.txt`) si: en Windows eso seria "b.txt en la carpeta actual de la unidad
 * A", y nadie que lo escriba quiere decir eso. Pura, para probarla en cualquier
 * sistema; la caja solo la aplica en Windows.
 */
export function caracterQueWindowsNoAdmite(ruta: string): string | null {
  const sinUnidad = /^[A-Za-z]:[\\/]/.test(ruta) ? ruta.slice(2) : ruta;
  return /[<>:"|?*\u0000-\u001f]/.exec(sinUnidad)?.[0] ?? null;
}

/**
 * Lo que hay que preguntar antes de correr una linea con programas de fuera de la
 * lista (`Caja.queHayQuePedir`): cuales, y si el si se puede guardar para siempre;
 * o, si la pregunta enganaria o no serviria de nada, por que no se pregunta.
 */
export type Pedido = { programas: string[]; guardable: boolean } | { error: string };

export type Acceso = "leer" | "escribir";

/** Una ruta de fuera de la carpeta de trabajo, REAL (enlaces resueltos), y para que. */
export interface RutaDeFuera {
  ruta: string;
  acceso: Acceso;
}

/**
 * Lo que hay que preguntar antes de una herramienta que sale de la carpeta de trabajo
 * (`Caja.queHayQuePedirFuera`): sus rutas, las carpetas que se aprobarian con «no
 * volver a preguntar», y si se puede (no una raiz de disco); o, si no se haria aunque
 * dijera que si, por que.
 */
export type PedidoDeFuera = { rutas: RutaDeFuera[]; carpetas: string[]; guardable: boolean } | { error: string };

/** Tramos leidos de un archivo junto con su firma (`size:mtimeMs:ino`) para detectar cambios externos (stale read). */
export interface RegistroDeLectura {
  tramos: Tramo[];
  firma: string;
}

export class Caja {
  readonly raiz: string;
  /** La raiz con los enlaces resueltos, para compararla con rutas reales. */
  private readonly raizReal: string;
  readonly tocados = new Set<string>();
  /** Se crea al primer uso: quien no mire el codigo no paga el analizador. */
  private vision: Vision | null = null;
  private readonly opcionesDeVision: OpcionesDeVision;
  private readonly esperaComando: number;
  readonly plazoGitMs: number;

  /**
   * Lo que el agente ha visto en esta sesion, QUE PARTE y con QUE FIRMA en disco.
   *
   * Guarda tramos y no un simple "visto" porque antes guardaba lo segundo y se
   * colaba el caso peor: [medido en el v1] leidas 1 de 5.000 lineas,
   * `escribirArchivo` se llevo el archivo entero --de 163.892 caracteres a
   * 10-- sin protestar. Ver una linea no es haber visto el archivo.
   * La firma (`size:mtimeMs:ino`) detecta modificaciones externas entre la lectura
   * y la edicion/escritura (stale read).
   */
  readonly leidos = new Map<string, RegistroDeLectura>();

  /** Lo que creo o piso un `>` en esta sesion: lo puede volver a pisar sin leerlo. */
  private readonly escritosPorElShell = new Set<string>();
  /** El shell de `correr`: el `cd` que se queda y lo que va en segundo plano. */
  private readonly shell: Ejecutor;

  /** Las de `--add-dir`, reales: valen para toda conversacion sobre esta caja. */
  private readonly anadidas: string[];
  /** Las que la persona dejo tocar «sin volver a preguntar» en ESTA conversacion. */
  private readonly aprobadas: string[] = [];
  /** Las del «si» de esta vez: solo mientras corre la herramienta que se pregunto. */
  private estaVez: string[] = [];
  /** Un `>` de la linea de ahora escribio fuera: el resultado lo dice. */
  private escribioFuera = false;
  /**
   * Como se escribio cada carpeta de fuera (sin resolver enlaces), por su ruta real. El
   * permiso de node compara la ruta TAL CUAL: [CI run 123, Windows, 02-11] con solo la
   * real (`C:\Users\runneradmin\...`), un guion que escribia por la que se pregunto
   * (`C:\Users\RUNNER~1\...`, el nombre corto) se quedaba sin permiso; con un enlace,
   * igual en Linux [medido, 02-11, Node v22.23].
   */
  private readonly formasEscritas = new Map<string, Set<string>>();
  /** Un analizador por carpeta de fuera, para `ver_codigo` alli. */
  private readonly visionesDeFuera = new Map<string, Vision>();

  constructor(raiz: string, opciones: OpcionesDeCaja = {}) {
    this.raiz = path.resolve(raiz);
    mkdirSync(this.raiz, { recursive: true });
    this.raizReal = realpathSync.native(this.raiz);
    this.anadidas = (opciones.anadidas ?? []).map((c) => {
      const escrita = path.resolve(expandirCasa(c));
      const real = realpathSync.native(escrita);
      this.apuntarForma(real, escrita);
      return real;
    });
    this.esperaComando = opciones.esperaComando ?? ESPERA_COMANDO;
    this.plazoGitMs = opciones.plazoGitMs ?? lectura.PLAZO_GIT_MS;
    this.opcionesDeVision = opciones.vision ?? {};
    this.shell = new Ejecutor({
      raiz: this.raiz,
      noPermitido: (programa, aprobados) => this.noPermitido(programa, aprobados),
      noPermitidoComando: (comando, aprobados) => this.noPermitidoComando(comando, aprobados),
      preparar: (argv, dir, entorno, aprobados) => this.preparar(argv, dir, entorno, aprobados),
      carpeta: (ruta, desde) => this.carpetaDeCd(ruta, desde),
      abrir: (ruta, desde, modo) => this.abrirRedireccion(ruta, desde, modo),
      entorno: () => entornoSinClaves(),
    }, opciones.salidas);
  }

  /**
   * Si `ruta` lleva puntuacion suelta al principio o al final que suele colarse del
   * formato del modelo (`src/a.ts>`, `` `src/a.ts` ``, `src/a.ts,`), devuelve la ruta
   * limpia SOLO si existe dentro de la carpeta de trabajo (o aprobadas) y es distinta.
   * Nunca se usa para ejecutar en silencio: solo para sugerirla en el mensaje de ERROR.
   */
  private sugerirRutaCercana(ruta: string): string | null {
    const limpia = ruta.trim().replace(/^[\s`'"]+/, "").replace(/[\s`'",;>)\]]+$/, "");
    if (!limpia || limpia === ruta) return null;
    try {
      const destino = this.resolver(limpia);
      if (!existsSync(destino)) return null;
      return limpia;
    } catch {
      return null;
    }
  }

  /**
   * Sin esto, una ruta con `..` escribe donde quiera del disco.
   *
   * Son dos comprobaciones y hacen falta las dos. La segunda sigue los enlaces,
   * que `path.resolve` no sigue: una union de Windows dentro de la caja --se
   * crea sin ser administrador-- llevaria a leer y escribir donde apunte.
   */
  resolver(ruta: string): string {
    // Antes que nada: [medido, 25-09-2026] con un `"` el error salia como un
    // ENOENT sobre el temporal (`a"b.txt.escribiendo`), y con `a:b.txt` como
    // "queda fuera", y ninguno de los dos dice que cambiar. Solo en Windows:
    // fuera de el esos nombres valen.
    const malo = process.platform === "win32" ? caracterQueWindowsNoAdmite(ruta) : null;
    if (malo !== null) {
      const visto = malo < " " ? `U+${malo.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()}` : malo;
      const sug = this.sugerirRutaCercana(ruta);
      const pista = sug !== null ? ` ¿Quisiste decir \`${sug}\`?` : "";
      throw new Error(
        `Windows no admite el caracter \`${visto}\` en un nombre de archivo (\`${ruta}\`): usa otro nombre.${pista} ` +
          `Tampoco valen < > : " | ? * ni los caracteres de control.`,
      );
    }
    const destino = path.resolve(this.raiz, expandirCasa(ruta));
    // Las salidas guardadas (`src/salidas.ts`) solo se leen, y solo con `leer_archivo`
    // (que no pasa por aqui): ni aunque la carpeta de trabajo, o una aprobada, las tenga dentro.
    if (this.shell.esDeLasSalidas(destino)) {
      throw new Error(`'${ruta}' es una salida guardada de un comando: solo se lee, con \`leer_archivo\``);
    }
    if (this.dentroDeLaDeTrabajo(destino)) return destino;
    // Fuera, solo lo aprobado, y por la ruta REAL: un enlace de una carpeta aprobada
    // que apunta a otra no la abre.
    const real = rutaReal(destino);
    if (this.permitidas().some((c) => dentroDe(c, real))) return destino;
    throw new Error(
      `'${ruta}' queda fuera de ${this.raiz} (la carpeta de trabajo), y fuera de ella hace falta el permiso de la persona`,
    );
  }

  private dentroDeLaDeTrabajo(destino: string): boolean {
    return dentroDe(this.raiz, destino) && dentroDe(this.raizReal, rutaReal(destino));
  }

  /** Las carpetas de fuera donde se puede entrar ahora: las anadidas, las aprobadas y las de esta vez. */
  private permitidas(): string[] {
    return [...this.anadidas, ...this.aprobadas, ...this.estaVez];
  }

  private apuntarForma(real: string, escrita: string): void {
    if (real === escrita) return;
    const formas = this.formasEscritas.get(real) ?? new Set<string>();
    formas.add(escrita);
    this.formasEscritas.set(real, formas);
  }

  /** Las de fuera donde escribe el codigo del modelo: cada una por su ruta real y como se escribio. */
  private permitidasParaEscribir(): string[] {
    return this.permitidas().flatMap((c) => [c, ...(this.formasEscritas.get(c) ?? [])]);
  }

  /** Las de fuera que valen sin preguntar en esta conversacion (para decirselo al modelo). */
  get carpetasPermitidas(): string[] {
    return [...this.anadidas, ...this.aprobadas];
  }

  /** «Si, y no volver a preguntar por esta carpeta», hasta que acabe la conversacion. */
  aprobarCarpetas(carpetas: string[]): void {
    for (const carpeta of carpetas) {
      const real = rutaReal(path.resolve(carpeta));
      if (!this.carpetasPermitidas.some((c) => dentroDe(c, real))) this.aprobadas.push(real);
    }
  }

  /** Otra conversacion empieza sin lo aprobado en la anterior (las de `--add-dir` siguen). */
  olvidarAprobadas(): void {
    this.aprobadas.length = 0;
  }

  /** El «si» de esta vez: esas carpetas valen solo mientras corre `hacer`. */
  async conPermisoEstaVez<T>(carpetas: string[], hacer: () => Promise<T>): Promise<T> {
    this.estaVez = carpetas.map((c) => rutaReal(path.resolve(c)));
    try {
      return await hacer();
    } finally {
      this.estaVez = [];
    }
  }

  /** Si es la de trabajo o una de fuera aprobada entera: esas no se borran ni se mueven. */
  private esCarpetaRaiz(destino: string): boolean {
    if (destino === this.raiz) return true;
    const real = rutaReal(destino);
    return real === this.raizReal || this.permitidas().includes(real);
  }

  /** Si cae fuera de la carpeta de trabajo (aprobada, si ha llegado hasta aqui). */
  private deFuera(destino: string): boolean {
    return !this.dentroDeLaDeTrabajo(destino);
  }

  /**
   * Que hay que preguntarle a la persona antes de esta herramienta porque sale de la
   * carpeta de trabajo, o null si nada sale (o ya esta aprobado). Lo mira el bucle
   * ANTES de preguntar, y lo que no se haria aunque dijera que si se dice sin
   * preguntar (`{ error }`), como en `queHayQuePedir`: escribir en un `.git`, tocar un
   * archivo de claves, leer lo que no existe. Las rutas, REALES: la pregunta ensena
   * adonde va de verdad, tambien si se llega por un enlace de dentro.
   */
  queHayQuePedirFuera(nombre: string, args: Record<string, unknown>): PedidoDeFuera | null {
    const texto = (clave: string): string | undefined =>
      typeof args[clave] === "string" ? (args[clave] as string) : undefined;
    const pedidas: Array<{ escrita: string; destino: string; acceso: Acceso; debeExistir: boolean }> = [];
    const pedir = (escrita: string | undefined, acceso: Acceso, debeExistir: boolean, desde = this.raiz): void => {
      if (escrita === undefined || escrita === "") return;
      pedidas.push({ escrita, destino: path.resolve(desde, expandirCasa(escrita)), acceso, debeExistir });
    };
    switch (nombre) {
      case "leer_archivo":
      case "ver_codigo":
        pedir(texto("ruta"), "leer", true);
        break;
      case "listar":
        pedir(texto("carpeta"), "leer", true);
        break;
      case "buscar":
        pedir(partirFiltro(texto("en"))?.base, "leer", true);
        break;
      case "escribir_archivo":
        pedir(texto("ruta"), "escribir", false);
        break;
      case "editar_archivo":
      case "borrar":
        pedir(texto("ruta"), "escribir", true);
        break;
      case "mover":
        pedir(texto("origen"), "escribir", true);
        pedir(texto("destino"), "escribir", false);
        break;
      case "correr":
        this.rutasDeLaLinea(texto("comando") ?? "", texto("carpeta"), pedir);
        break;
    }

    const rutas: RutaDeFuera[] = [];
    const carpetas: string[] = [];
    for (const { escrita, destino, acceso, debeExistir } of pedidas) {
      // Un nombre que Windows no admite lo explica la herramienta, con su mensaje.
      if (process.platform === "win32" && caracterQueWindowsNoAdmite(escrita) !== null) continue;
      // Las salidas guardadas (`src/salidas.ts`) no se piden: las de esta conversacion
      // se leen sin preguntar (lo decide `leer_archivo`; `buscar` dice como, con `grep`),
      // y escribir en ellas no se haria aunque dijera que si.
      if (this.shell.esDeLasSalidas(destino)) {
        if (acceso === "leer") continue;
        return { error: `${escrita} es una salida guardada de un comando: solo se lee, con \`leer_archivo\`.` };
      }
      const real = rutaReal(destino);
      if (this.dentroDeLaDeTrabajo(destino) || this.permitidas().some((c) => dentroDe(c, real))) continue;

      const personal = pistaDeCarpetaPersonal(real);
      if (personal) return { error: personal };
      if (debeExistir && !existsSync(real)) {
        return { error: `no existe ${real}, asi que no hay nada que pedirle a la persona. Mira antes con \`listar\` que hay.` };
      }
      if (acceso === "escribir") {
        // Toda la ruta, no solo desde la carpeta aprobada: aprobar `otro-repo/.git`
        // al listarlo no puede abrir la puerta a escribir en el.
        if (real.split(path.sep).includes(".git")) {
          return { error: `'.git' no se toca (${escrita}): es el control de versiones, el unico deshacer que hay si algo sale mal.` };
        }
        if (lectura.esSecreto(real) && (nombre !== "escribir_archivo" || existsSync(real))) {
          return {
            error: `${escrita} guarda claves que no has visto (te llegan tapadas), asi que no lo escribes, mueves ni ` +
              "borras: si hay que hacerlo, diselo al usuario en tu resumen.",
          };
        }
      }
      if (!rutas.some((r) => r.ruta === real && r.acceso === acceso)) rutas.push({ ruta: real, acceso });
      // Lo que se lista o se busca es una carpeta, y es ELLA la que se aprueba; de un
      // archivo, la suya.
      const esCarpeta = acceso === "leer" && existsSync(real) && statSync(real).isDirectory();
      const carpeta = esCarpeta ? real : path.dirname(real);
      // Si la persona la aprueba, el codigo del modelo escribira por la ruta que el ve.
      this.apuntarForma(carpeta, esCarpeta ? destino : path.dirname(destino));
      if (!carpetas.includes(carpeta)) carpetas.push(carpeta);
    }
    if (!rutas.length) return null;
    return { rutas, carpetas, guardable: !carpetas.some(esRaizDeDisco) };
  }

  /**
   * Las rutas que toca una linea de `correr` por si misma: su `carpeta`, cada `cd`, y
   * cada `<`, `>` y `>>`, siguiendo los `cd` como al correr. Solo lo escrito tal cual:
   * lo que lleve una variable no se sabe hasta correr, y alli `resolver` lo rechaza.
   * Lo que corran los programas no se mira (no se puede): por eso lo de la caja de node
   * y la jaula de python solo escribe en lo ya aprobado.
   */
  private rutasDeLaLinea(
    comando: string,
    carpeta: string | undefined,
    pedir: (escrita: string, acceso: Acceso, debeExistir: boolean, desde?: string) => void,
  ): void {
    let linea: Linea;
    try {
      linea = analizar(comando);
    } catch {
      return;
    }
    let dir = this.shell.dir;
    if (carpeta !== undefined) {
      pedir(carpeta, "leer", true);
      dir = path.resolve(this.raiz, expandirCasa(carpeta));
    }
    for (const comandoDeLinea of linea.flatMap((c) => c.tuberias.flatMap((t) => t.comandos))) {
      for (const r of comandoDeLinea.redirecciones) {
        if (r.op === "dup") continue;
        const ruta = literal(r.destino);
        if (ruta === null || ruta === "/dev/null" || (process.platform === "win32" && /^nul$/i.test(ruta))) continue;
        pedir(ruta, r.op === "<" ? "leer" : "escribir", r.op === "<", dir);
      }
      const [programa, primero] = comandoDeLinea.palabras;
      if (!programa || literal(programa) !== "cd") continue;
      if (comandoDeLinea.palabras.length === 1) {
        dir = this.raiz;
        continue;
      }
      const destino = primero ? literal(primero) : null;
      if (destino === null || destino === "-") continue;
      pedir(destino, "leer", true, dir);
      dir = path.resolve(dir, expandirCasa(destino));
    }
  }

  /**
   * El nombre intocable que hay en la ruta, si lo hay.
   *
   * Se mira la ruta ENTERA, no solo el ultimo tramo: borrar `.git/HEAD` rompe
   * el repositorio igual de bien que borrar `.git`.
   */
  private protegido(destino: string): string | null {
    if (destino === this.raiz) return null;
    // Fuera, la ruta real entera: el `.git` de otro proyecto tampoco se toca.
    const partes = this.deFuera(destino)
      ? rutaReal(destino).split(path.sep)
      : path.relative(this.raiz, destino).split(path.sep);
    for (const parte of partes) {
      if (INTOCABLES.has(parte)) return parte;
    }
    return null;
  }

  listaTocados(): string[] {
    return [...this.tocados]
      .sort()
      .map((p) => (dentroDe(this.raiz, p) ? path.relative(this.raiz, p) : p).split(path.sep).join("/"));
  }

  private apuntarLeido(destino: string, desde: number, hasta: number, firmaActual: string): void {
    const previo = this.leidos.get(destino);
    // Si la firma en disco cambio respecto a la guardada, se vacian los tramos anteriores
    // para que `vistoEntero` nunca apruebe sobrescribir combinando mitades de versiones distintas.
    const tramos: Tramo[] = previo !== undefined && previo.firma === firmaActual ? previo.tramos : [];
    tramos.push([desde, hasta]);
    this.leidos.set(destino, { tramos, firma: firmaActual });
  }

  /**
   * Si los tramos vistos cubren el archivo de la primera linea a la ultima
   * y su firma en disco coincide con la ultima vista.
   */
  private vistoEntero(destino: string): boolean {
    const registro = this.leidos.get(destino);
    if (!registro) return false;
    const firmaActual = firmaDeArchivo(destino);
    if (firmaActual === null || registro.firma !== firmaActual) return false;
    let total: number;
    try {
      total = readFileSync(destino, "utf8").split(/\r?\n/).length;
    } catch {
      return false;
    }
    return tramosCubrenTotal(registro.tramos, total);
  }

  private olvidar(ido: string): void {
    for (const guardado of [...this.leidos.keys()]) {
      if (guardado === ido || guardado.startsWith(ido + path.sep)) this.leidos.delete(guardado);
    }
  }

  /**
   * Olvida de `leidos` todos los archivos que ya no estan en la cola activa tras
   * una compactacion: asi el modelo no sobreescribe a ciegas un archivo que solo
   * conserva como resumen.
   */
  olvidarLeidosSalvo(rutas: Iterable<string>): void {
    const clave = (p: string): string => (process.platform === "win32" ? p.toLowerCase() : p);
    const conservar = new Set<string>();
    for (const ruta of rutas) {
      try {
        conservar.add(clave(this.resolver(ruta)));
      } catch {
        // Una ruta invalida o de fuera no se conserva.
      }
    }
    for (const guardado of [...this.leidos.keys()]) {
      if (!conservar.has(clave(guardado))) this.leidos.delete(guardado);
    }
  }

  // ── leer ───────────────────────────────────────────────────────────────────

  leerArchivo(
    ruta: string,
    opciones: { desde?: number; hasta?: number; esquema?: boolean; sinApuntar?: boolean } = {},
  ): Resultado {
    // La salida entera de un comando de ESTA conversacion (paso A, 07-11): esta fuera
    // de la caja y es la unica excepcion, solo para leer. Escribir, editar, mover,
    // borrar y `>` siguen pasando por `resolver`, que la deja fuera.
    const salida = this.shell.salidaPropia(ruta);
    if (salida === null && this.shell.esDeLasSalidas(ruta)) {
      return fallido(`ERROR: ${ruta} no es de esta conversacion (o ya se borro): de las salidas guardadas solo se leen ` +
        "las de los comandos de esta conversacion. Si te hace falta, vuelve a correr el comando.");
    }
    const destino = salida ?? this.resolver(ruta);
    const estado = statSync(destino, { throwIfNoEntry: false });
    if (!estado || !estado.isFile()) {
      const sug = this.sugerirRutaCercana(ruta);
      return fallido(
        sug !== null
          ? `ERROR: no existe ${ruta} (¿quisiste decir \`${sug}\`? Revisa los caracteres sobrantes en la ruta).`
          : `ERROR: no existe ${ruta}`,
      );
    }
    const firmaActual = firmaDeEstado(estado);

    // Se pregunta ANTES de leer, y por eso solo mira los primeros 8 KB: cargar
    // 3 MB de binario en memoria para luego decidir que no servian es el gasto
    // que se esta evitando.
    const motivo = lectura.motivoNoTexto(destino);
    if (motivo) {
      return fallido(`ERROR: no puedo leer ${ruta}: ${motivo}. Si buscas algo dentro, usa ` +
        `\`buscar\`; para ver que hay al lado, \`listar\`.`);
    }

    let lineas = readFileSync(destino, "utf8").split(/\r?\n/);
    const total = lineas.length;

    // Un `.env` en la carpeta de trabajo no es un archivo mas: lo que salga de
    // aqui viaja en la siguiente llamada al API, y una clave que sale no se
    // recoge, se rota. Se tapa el valor y se deja el nombre.
    const secreto = lectura.esSecreto(ruta);
    if (secreto) lineas = lineas.map(lectura.ocultar);

    if (opciones.esquema) return bien(this.esqueleto(ruta, destino, lineas, secreto).texto);

    // Pedir un archivo que no has visto y que NO CABE en una llamada es pedir
    // su indice, lo supieras o no.
    //
    // [medido, corriendo de verdad] Ante 1.132 lineas, el modelo pidio el
    // archivo sin rango, se trago 800 lineas de relleno, pidio las 333 que
    // faltaban, y SOLO entonces uso `buscar`: 4 pasos y 47.172 caracteres para
    // localizar una funcion. Con el indice son 2 pasos y 8.702.
    //
    // `esquema: true` ya existia y estaba declarado en la herramienta, y aun
    // asi no lo alcanzo. Repetirlo en el prompt no lo arregla: el prompt se
    // lee veinte mensajes antes de esta decision, y la herramienta se lee
    // justo al tomarla. Por eso la regla vive aqui.
    //
    // No cierra ninguna puerta: con `desde` o `hasta` se devuelve el contenido
    // como siempre, y `desde=1` lo lee entero a trozos.
    //
    // `ESCUADRON_SIN_INDICE=1` lo apaga, y solo existe para el A/B del banco:
    // sin poder medir el agente con y sin esto, que baje los pasos es opinion.
    const sinRango = opciones.desde === undefined && opciones.hasta === undefined;
    const cabe =
      total <= lectura.TOPE_LINEAS_LECTURA &&
      lineas.reduce((suma, l) => suma + l.length + 6, 0) <= lectura.TOPE_CARACTERES_LECTURA;

    if (sinRango && !cabe && process.env["ESCUADRON_SIN_INDICE"] !== "1") {
      const indice = this.esqueleto(ruta, destino, lineas, secreto);
      // Si no tiene estructura --un log, un CSV-- el indice no sirve de nada y
      // devolverlo seria cambiar un gasto por una llamada inutil. Se cae al
      // contenido, que es lo que habia antes.
      if (!indice.vacio) {
        return bien(
          `${ruta} son ${total} lineas: no cabe en una llamada, asi que esto es su ` +
          `INDICE, no su contenido. Ve directo a lo que te interese con \`desde\` y ` +
          `\`hasta\` alrededor de su linea; si de verdad lo quieres entero, empieza ` +
          `por \`desde: 1\`.\n\n${indice.texto}`,
        );
      }
    }

    const arranque = Math.max(1, opciones.desde ?? 1);
    if (arranque > total) return fallido(`ERROR: ${ruta} tiene ${total} lineas; pediste desde la ${arranque}.`);

    const pedido = opciones.hasta && opciones.hasta >= arranque ? opciones.hasta : total;
    const final = Math.min(total, pedido, arranque + lectura.TOPE_LINEAS_LECTURA - 1);

    // El presupuesto se gasta LINEA A LINEA y se corta en una linea entera.
    // Cortar a saco por caracteres dejaria la ultima a la mitad, y una linea
    // partida es peor que no tenerla: el modelo la copia tal cual como `viejo`
    // y la edicion no la encuentra.
    const cuerpo: string[] = [];
    let gastado = 0;
    let recortadas = 0;
    let ultima = arranque - 1;

    for (let numero = arranque; numero <= final; numero++) {
      let texto = lineas[numero - 1]!;
      if (texto.length > lectura.TOPE_LINEA_LECTURA) {
        recortadas++;
        texto = texto.slice(0, lectura.TOPE_LINEA_LECTURA) +
          ` … (linea recortada; tenia ${lineas[numero - 1]!.length} caracteres)`;
      }
      // La primera entra siempre: una lectura vacia no informa de nada.
      if (gastado && gastado + texto.length > lectura.TOPE_CARACTERES_LECTURA) break;
      // El `|` no es decoracion: separa el margen del contenido. Con un
      // espacio, `  570   const x` no deja saber cuantos de esos espacios son
      // el numero de linea y cuantos la sangria del codigo -- y `editar_archivo`
      // exige el texto EXACTO. [medido, corriendo de verdad] el agente fallo
      // tres ediciones seguidas por eso y agoto el turno.
      cuerpo.push(`${String(numero).padStart(5)}|${texto}`);
      gastado += texto.length + 6;
      ultima = numero;
    }

    // Un secreto NO se apunta como leido, y eso no es un olvido: lo que se le
    // ensena va tapado, asi que no lo ha visto. Si contara, `escribirArchivo`
    // le dejaria reescribirlo y escribiria los valores TAPADOS encima de las
    // claves de verdad -- una fuga no: algo peor, perderlas.
    // Una salida guardada tampoco: no hay nada que se pueda escribir encima de ella.
    // `sinApuntar` (subagente `explorar`): no contamina `leidos` del agente principal.
    if (!secreto && salida === null && !opciones.sinApuntar) this.apuntarLeido(destino, arranque, ultima, firmaActual);

    const avisoSecreto = secreto
      ? `(Este archivo guarda claves: los valores van TAPADOS, asi que no los has ` +
        `visto y no lo puedes reescribir. Si hay que cambiar alguno, diselo al usuario.)\n`
      : "";
    let cola = ultima < total
      ? `\n... quedan ${total - ultima} lineas. Pidelas con desde=${ultima + 1}.`
      : "";
    if (recortadas) {
      cola += `\n(${recortadas} linea(s) pasaban de ${lectura.TOPE_LINEA_LECTURA} caracteres ` +
        `y se cortaron: esto parece generado o minificado. \`editar_archivo\` necesita el ` +
        `texto EXACTO, asi que esas lineas no se pueden cambiar asi.)`;
    }

    return resultado(false, [{ es: "texto", texto: `${avisoSecreto}${ruta}: lineas ${arranque}-${ultima} de ${total}\n` +
      cuerpo.join("\n") + cola }], { lectura: { desde: arranque, hasta: ultima, total } });
  }

  /**
   * Lee directamente una declaracion concreta (`simbolo`) ESTRICTAMENTE dentro de `ruta`,
   * ahorrando el paso `ver_codigo(definicion)` + `leer_archivo(desde, hasta)`.
   *
   * Seguridad: `ruta` es obligatoria y nunca sigue imports a otros archivos (0 bypass de
   * `deny` o fuera de caja). Delega la lectura final `[desde - 2, hasta + 2]` a `leerArchivo`
   * para heredar topes en 3 ejes, ocultacion de secretos, `datos.lectura` y `Caja.leidos`.
   */
  async leerSimbolo(
    ruta: string,
    simbolo: string,
    opciones: { sinApuntar?: boolean; corte?: AbortSignal } = {},
  ): Promise<Resultado> {
    const limpio = simbolo.trim();
    if (!limpio) {
      return fallido(
        "ERROR: `simbolo` no puede estar vacio. Indica el nombre del simbolo (o `Clase.metodo`) o quita `simbolo`.",
      );
    }
    const salida = this.shell.salidaPropia(ruta);
    if (salida === null && this.shell.esDeLasSalidas(ruta)) {
      return fallido(
        `ERROR: ${ruta} no es de esta conversacion (o ya se borro): de las salidas guardadas solo se leen ` +
          "las de los comandos de esta conversacion. Si te hace falta, vuelve a correr el comando.",
      );
    }
    const destino = salida ?? this.resolver(ruta);
    const estado = statSync(destino, { throwIfNoEntry: false });
    if (!estado || !estado.isFile()) {
      const sug = this.sugerirRutaCercana(ruta);
      return fallido(
        sug !== null
          ? `ERROR: no existe ${ruta} (¿quisiste decir \`${sug}\`? Revisa los caracteres sobrantes en la ruta).`
          : `ERROR: no existe ${ruta}`,
      );
    }
    const motivo = lectura.motivoNoTexto(destino);
    if (motivo) {
      return fallido(
        `ERROR: no puedo leer ${ruta}: ${motivo}. Si buscas algo dentro, usa \`buscar\`; para ver que hay al lado, \`listar\`.`,
      );
    }
    if (opciones.corte?.aborted) throw new Error("Interrumpido por el usuario.");

    const secreto = lectura.esSecreto(ruta);
    if (!secreto && !visionApagada() && salida === null) {
      const hallazgo = await this.visionPara(destino).localizarSimboloEnArchivo(destino, limpio, opciones.corte);
      if (hallazgo.tipo === "encontrado") {
        return this.leerArchivo(ruta, {
          desde: Math.max(1, hallazgo.desde - 2),
          hasta: hallazgo.hasta + 2,
          sinApuntar: opciones.sinApuntar,
        });
      }
      if (hallazgo.tipo === "importado") {
        return fallido(
          `ERROR: \`${limpio}\` no se declara en ${ruta}, sino que se importa desde \`${hallazgo.archivoRelativo}\` ` +
            `(como \`${hallazgo.simbolo}\`). Para leerlo, llama a \`leer_archivo\` con ` +
            `\`ruta: "${hallazgo.archivoRelativo}"\` y \`simbolo: "${hallazgo.simbolo}"\`.`,
        );
      }
      if (hallazgo.tipo === "ambiguo") {
        return fallido(
          `ERROR: \`${limpio}\` es ambiguo en ${ruta} (hay ${hallazgo.variantes.length} declaraciones distintas). ` +
            `Especifica cual con \`simbolo\`: ${hallazgo.variantes.join(", ")}.`,
        );
      }
      if (hallazgo.tipo === "roto") {
        return fallido(
          `ERROR: ${ruta} no se pudo analizar por un error de sintaxis (${hallazgo.error.codigo} en la linea ` +
            `${hallazgo.error.linea}: ${hallazgo.error.texto}). Lee el trozo con \`desde\`/\`hasta\` o usa \`buscar\`.`,
        );
      }
      if (hallazgo.tipo === "no_encontrado") {
        const parecidos = hallazgo.parecidos.length ? ` Se parecen: ${hallazgo.parecidos.join(", ")}.` : "";
        return fallido(
          `ERROR: no encuentro ninguna declaracion de \`${limpio}\` en ${ruta}.${parecidos} ` +
            "Usa `esquema: true` o `buscar` para localizarlo.",
        );
      }
      // `no_soportado` o `fallo` de Vision: cae al fallback unificado de `lectura.esquema()`.
    }

    let lineas = readFileSync(destino, "utf8").split(/\r?\n/);
    if (secreto) lineas = lineas.map(lectura.ocultar);
    const encontrado = localizarSimboloPorEsquema(lineas, ruta, limpio);
    if (encontrado.tipo === "encontrado") {
      return this.leerArchivo(ruta, {
        desde: Math.max(1, encontrado.desde - 2),
        hasta: Math.min(lineas.length, encontrado.hasta + 2),
        sinApuntar: opciones.sinApuntar,
      });
    }
    if (encontrado.tipo === "ambiguo") {
      return fallido(
        `ERROR: \`${limpio}\` es ambiguo en ${ruta} (coincide en ${encontrado.variantes.join(", ")}). ` +
          "Acota con `Clase.metodo`, `esquema: true` o `buscar`.",
      );
    }
    return fallido(
      `ERROR: no encuentro ninguna declaracion de \`${limpio}\` en ${ruta}. ` +
        "Usa `esquema: true` o `buscar` para localizarlo.",
    );
  }

  /**
   * El indice del archivo: que declara y en que linea.
   *
   * En Python (`.py`/`.pyi`) usa `ast.parse` del interprete aislado en vez de
   * regex: inmune a docstrings/cadenas multilinea, incluye decoradores y rangos
   * `desde-hasta`. Si Python no esta o el archivo tiene error de sintaxis, cae
   * al esquema por patrones avisando de la linea rota.
   *
   * NO marca el archivo como leido, y eso no es un descuido. Ver los nombres
   * de las funciones no es haber visto el codigo: si esto abriera la puerta de
   * `editarArchivo`, el agente editaria de memoria un archivo del que solo
   * conoce el indice, que es justo lo que `leidos` impide.
   */
  private esqueleto(
    ruta: string,
    destino: string,
    lineas: string[],
    secreto: boolean,
  ): lectura.ResultadoEsquemaFormateado {
    const extension = path.extname(ruta).toLowerCase();
    let notaSintaxis = "";
    if (!secreto && (extension === ".py" || extension === ".pyi")) {
      const astRes = esquemaPythonAst(destino, this.opcionesDeVision);
      if (astRes !== null && "filas" in astRes) {
        const filasAst: lectura.FilaDeEsquema[] = astRes.filas.map((f) => {
          const rango = f.desde === f.hasta ? `${f.desde}` : `${f.desde}-${f.hasta}`;
          return {
            desde: f.desde,
            margen: rango.padStart(9),
            sangria: "  ".repeat(f.nivel),
            texto: f.texto,
          };
        });
        return lectura.formatearEsquema(filasAst, {
          ruta,
          totalLineas: lineas.length,
          etiqueta: "esquema AST",
          pistaRango: "alrededor de su rango",
        });
      }
      if (astRes !== null && "syntaxError" in astRes) {
        const err = astRes.syntaxError;
        notaSintaxis = `\n(Aviso: error de sintaxis Python en la linea ${err.linea} [${err.codigo}: ${err.texto}]; indice aproximado por patrones.)`;
      }
    }
    const filasRegex: lectura.FilaDeEsquema[] = lectura.esquema(lineas, ruta).map(([numero, texto]) => ({
      desde: numero,
      margen: String(numero).padStart(5),
      texto,
    }));
    return lectura.formatearEsquema(filasRegex, {
      ruta,
      totalLineas: lineas.length,
      etiqueta: "esquema",
      pistaRango: "alrededor de su linea",
      nota: notaSintaxis,
    });
  }

  // ── escribir y editar ──────────────────────────────────────────────────────

  /**
   * Si en `ruta` ya hay algo, sin lanzar: la ventana dice «Creando» antes de
   * escribir uno que no existe. Una ruta que no vale lo dira la herramienta, con
   * su texto de siempre.
   */
  existe(ruta: string): boolean {
    try {
      return existsSync(this.resolver(ruta));
    } catch {
      return false;
    }
  }

  /**
   * Lo ultimo que escribio o edito, antes y despues (`antes` null si no
   * existia), y lo olvida: el bucle lo cuenta como un diff para la ventana
   * (`diferencia.ts`). Solo lo que llego al disco: un ERROR no deja nada.
   */
  tomarCambio(): { antes: string | null; despues: string } | null {
    const cambio = this.ultimoCambio;
    this.ultimoCambio = null;
    return cambio;
  }

  private ultimoCambio: { antes: string | null; despues: string } | null = null;

  escribirArchivo(ruta: string, contenido: string): Resultado {
    this.ultimoCambio = null;
    const destino = this.resolver(ruta);
    if (existsSync(destino)) {
      const registro = this.leidos.get(destino);
      const firmaActual = firmaDeArchivo(destino);
      if (registro !== undefined && firmaActual !== null && registro.firma !== firmaActual) {
        return fallido(
          `ERROR: ${ruta} cambio en disco desde la ultima vez que lo leiste. ` +
            `Vuelve a leerlo con \`leer_archivo\` antes de sobrescribirlo para no pisar cambios externos.`,
        );
      }
      if (!this.vistoEntero(destino)) {
        const cuantas = readFileSync(destino, "utf8").split(/\r?\n/).length;
        const visto = this.leidos.has(destino) ? "solo has visto una parte" : "no lo has leido";
        return fallido(`ERROR: ${ruta} ya existe (${cuantas} lineas) y ${visto} en esta sesion. ` +
          `Para cambiar un trozo usa editar_archivo, que es lo normal y no necesita esto; ` +
          `si de verdad quieres reemplazarlo entero, leelo entero antes con leer_archivo ` +
          `(por tramos vale: desde=1, luego desde=801, y asi).`);
      }
    }
    // Lo que habia, para contar el cambio. Si no se deja leer, no se cuenta: un
    // null diria que lo creo, y no es verdad.
    let antes: string | null | undefined = null;
    if (existsSync(destino)) {
      try {
        antes = readFileSync(destino, "utf8");
      } catch {
        antes = undefined;
      }
    }
    mkdirSync(path.dirname(destino), { recursive: true });
    // Se escribe a un temporal y se reemplaza: un corte a mitad deja el
    // original entero en vez de truncado.
    const temporal = `${destino}.escribiendo`;
    writeFileSync(temporal, contenido, "utf8");
    renameSync(temporal, destino);

    if (antes !== undefined) this.ultimoCambio = { antes, despues: contenido };
    this.tocados.add(destino);
    // Lo acaba de escribir: sabe que hay dentro, entero y sin huecos, con la nueva firma en disco.
    this.leidos.set(destino, {
      tramos: [[1, Math.max(1, contenido.split(/\r?\n/).length)]],
      firma: firmaDeArchivo(destino) ?? "",
    });
    // La primera linea ya la cuenta el diff de la ventana; lo de fuera de la carpeta, no.
    return resultado(false, [
      { es: "loDiceElDiff", texto: `Escrito ${ruta} (${contenido.length} caracteres)` },
      { es: "texto", texto: this.deFuera(destino) ? SIN_DESHACER : "" },
    ]);
  }

  /** UNA edicion (usuario, 12-11): varios cambios son varias llamadas, cada una sobre lo que dejo la anterior. */
  editarArchivo(ruta: string, cambio: edicion.Edicion): Resultado {
    this.ultimoCambio = null;
    const destino = this.resolver(ruta);
    const estado = statSync(destino, { throwIfNoEntry: false });
    if (!estado || !estado.isFile()) {
      const sug = this.sugerirRutaCercana(ruta);
      const pista = sug !== null ? ` ¿Quisiste decir \`${sug}\`? Revisa los caracteres sobrantes en la ruta.` : "";
      return fallido(`ERROR: no existe ${ruta}.${pista} Para crearlo desde cero usa escribir_archivo.`);
    }
    const registro = this.leidos.get(destino);
    if (!registro) {
      return fallido(`ERROR: no has leido ${ruta} en esta sesion. Leelo primero con leer_archivo: ` +
        `editar de memoria cambia lo que no era.`);
    }
    const firmaActual = firmaDeEstado(estado);
    if (registro.firma !== firmaActual) {
      return fallido(
        `ERROR: ${ruta} cambio en disco desde la ultima vez que lo leiste. ` +
          `Vuelve a leerlo con \`leer_archivo\` antes de editarlo para no pisar cambios externos.`,
      );
    }

    const tapar = lectura.esSecreto(ruta) ? lectura.ocultar : undefined;
    let archivo: edicion.Archivo;
    let hecho: ReturnType<typeof edicion.aplicar>;
    try {
      archivo = edicion.cargar(destino);
      hecho = edicion.aplicar(archivo, cambio, tapar, ruta);
      edicion.guardar(destino, archivo, hecho.contenido);
    } catch (error) {
      if (error instanceof edicion.EdicionImposible) return fallido(`ERROR: ${error.message}`);
      throw error;
    }

    // Actualiza la firma tras guardar para no disparar falso stale read en la 2.a edicion
    // consecutiva; conserva la condicion de visto entero o lectura parcial sin inflarla.
    const lineasAntes = archivo.contenido.split("\n").length;
    const lineasDespues = hecho.contenido.split("\n").length;
    const vistoAntesEntero = tramosCubrenTotal(registro.tramos, lineasAntes);
    const tramosNuevos: Tramo[] = vistoAntesEntero
      ? [[1, Math.max(1, lineasDespues)]]
      : registro.tramos.map(([d, h]) => [
          d,
          lineasDespues < lineasAntes ? Math.min(h, Math.max(d, lineasDespues - 1)) : h,
        ]);
    this.leidos.set(destino, {
      tramos: tramosNuevos,
      firma: firmaDeArchivo(destino) ?? firmaActual,
    });

    // Los dos en LF y sin BOM (`edicion.cargar`): el diff ve lo que ve un editor.
    this.ultimoCambio = { antes: archivo.contenido, despues: hecho.contenido };
    this.tocados.add(destino);
    const aviso = archivo.mezclabaSaltos
      ? `\nAviso: el archivo mezclaba finales de linea; ahora son todos ` +
        `${archivo.eol === "\r\n" ? "CRLF" : "LF"}.`
      : "";
    // La nota de ajuste Nivel 2 va en tramo `texto` (nunca `loDiceElDiff`), para que
    // `ventana/filas.ts` no la descarte debajo del diff.
    const ajuste = hecho.ajuste === "trimEnd"
      ? `\nNota: coincidio al ignorar espacios al final de linea (trimEnd).`
      : "";
    // La zona va la ultima: lo de antes no se mueve, y los errores nuevos que anade
    // `conErroresNuevos` quedan detras, que es lo que tiene que arreglar.
    const zona = edicion.zonaApagada()
      ? ""
      : `\n${edicion.zona(ruta, hecho.contenido, hecho.tramos, tapar)}`;
    // Sin «en N edicion(es)»: es siempre una. La primera linea, el recuento y la zona ya
    // los cuenta el diff de la ventana: no los repite debajo. El aviso y lo de fuera, si.
    return resultado(false, [
      { es: "loDiceElDiff", texto: `Editado ${ruta}: ${hecho.veces} sustitucion(es).` },
      { es: "texto", texto: `${aviso}${ajuste}${this.deFuera(destino) ? SIN_DESHACER : ""}` },
      { es: "loDiceElDiff", texto: `\n${edicion.resumen(archivo.contenido, hecho.contenido)}${zona}` },
    ]);
  }

  // ── mover y borrar ─────────────────────────────────────────────────────────

  /**
   * Renombra o mueve. NUNCA sobrescribe: si el destino existe, no hace nada.
   *
   * Sobrescribir en silencio es la version de "reemplazar la primera
   * coincidencia" para archivos enteros: nadie se entera hasta mucho despues,
   * cuando ya no se puede atribuir el dano a este paso.
   */
  mover(origen: string, destino: string): Resultado {
    const fuente = this.resolver(origen);
    const meta = this.resolver(destino);

    if (this.esCarpetaRaiz(fuente) || this.esCarpetaRaiz(meta)) {
      return fallido("ERROR: la carpeta de trabajo, y una de fuera aprobada entera, no se mueve ni se reemplaza.");
    }
    for (const [ruta, nombre] of [[origen, this.protegido(fuente)], [destino, this.protegido(meta)]] as const) {
      if (nombre) {
        return fallido(`ERROR: '${nombre}' no se toca (${ruta}): es el control de versiones, ` +
          `el unico deshacer que hay si algo sale mal.`);
      }
    }
    if (!existsSync(fuente)) {
      return fallido(`ERROR: no existe ${origen}. Mira que hay con listar antes de moverlo.`);
    }
    // Un archivo de claves no lo ha visto (le llega tapado), y lo que mas suele
    // ignorar el `.gitignore` es justo eso: moverlo es perderlo de vista.
    const estadoFuente = statSync(fuente);
    if (estadoFuente.isFile() && lectura.esSecreto(origen)) return noSeTocaUnSecreto(origen);
    if (existsSync(meta)) {
      return fallido(`ERROR: ${destino} ya existe y no lo piso. Elige otro nombre, o borralo ` +
        `antes con borrar si de verdad quieres reemplazarlo.`);
    }
    if (estadoFuente.isDirectory() && dentroDe(fuente, meta)) {
      return fallido(`ERROR: ${destino} esta dentro de ${origen}; una carpeta no se puede mover ` +
        `dentro de si misma.`);
    }
    const firmaFuenteAntes = estadoFuente.isFile() ? firmaDeEstado(estadoFuente) : null;

    mkdirSync(path.dirname(meta), { recursive: true });
    renameSync(fuente, meta);

    // La marca de leido (tramos y firma) viaja con el archivo: si no viajara, el agente
    // que acaba de leer y mover se comeria un "no lo has leido" en la edicion siguiente.
    // Si la firma ya estaba obsoleta antes de mover, no se refresca al destino.
    for (const [guardado, registro] of [...this.leidos]) {
      if (guardado === fuente) {
        this.leidos.delete(guardado);
        const firmaMeta =
          firmaFuenteAntes !== null && registro.firma === firmaFuenteAntes
            ? (firmaDeArchivo(meta) ?? registro.firma)
            : registro.firma;
        this.leidos.set(meta, { tramos: registro.tramos, firma: firmaMeta });
      } else if (guardado.startsWith(fuente + path.sep)) {
        this.leidos.delete(guardado);
        this.leidos.set(path.join(meta, path.relative(fuente, guardado)), registro);
      }
    }
    this.tocados.add(fuente);
    this.tocados.add(meta);
    return bien(`Movido ${origen} -> ${destino}.${this.deFuera(fuente) || this.deFuera(meta) ? SIN_DESHACER : ""}`);
  }

  /** Borra un archivo, o una carpeta si esta vacia. No hay papelera. */
  borrar(ruta: string, recursivo = false): Resultado {
    const destino = this.resolver(ruta);

    if (this.esCarpetaRaiz(destino)) {
      return fallido("ERROR: la carpeta de trabajo entera, y una de fuera aprobada entera, no se borra. Borra lo de dentro, uno a uno.");
    }
    const nota = this.deFuera(destino) ? SIN_DESHACER : "";
    const nombre = this.protegido(destino);
    if (nombre) {
      return fallido(`ERROR: '${nombre}' no se toca: es el control de versiones, el unico ` +
        `deshacer que hay si algo sale mal.`);
    }
    if (!existsSync(destino)) {
      return fallido(`ERROR: no existe ${ruta}. Mira que hay con listar antes de borrar.`);
    }

    if (statSync(destino).isDirectory()) {
      const dentro = this.archivosDe(destino);
      if (dentro.length && !recursivo) {
        // Se dicen los nombres: con ellos puede ver que se llevaria por delante
        // y decidir, en vez de reintentar a ciegas con el flag.
        const muestra = dentro.slice(0, 5).map((p) => path.relative(destino, p).split(path.sep).join("/"));
        return fallido(`ERROR: ${ruta} no esta vacia: ${dentro.length} archivo(s) dentro ` +
          `(${muestra.join(", ")}${dentro.length > 5 ? ", ..." : ""}). Si de verdad quieres ` +
          `borrarla con todo lo que hay, vuelve a llamar con recursivo=true.`);
      }
      rmSync(destino, { recursive: true, force: true });
      this.olvidar(destino);
      this.tocados.add(destino);
      return bien(`Borrada la carpeta ${ruta} con ${dentro.length} archivo(s) dentro.${nota}`);
    }

    // Lo que no ha visto no lo borra: le llega tapado, y un `.env` perdido son
    // claves que hay que volver a pedir.
    if (lectura.esSecreto(ruta)) return noSeTocaUnSecreto(ruta);

    rmSync(destino);
    this.olvidar(destino);
    this.tocados.add(destino);
    return bien(`Borrado ${ruta}.${nota}`);
  }

  private archivosDe(carpeta: string): string[] {
    const encontrados: string[] = [];
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const completa = path.join(carpeta, entrada.name);
      if (entrada.isDirectory()) encontrados.push(...this.archivosDe(completa));
      else encontrados.push(completa);
    }
    return encontrados.sort();
  }

  // ── buscar y listar ────────────────────────────────────────────────────────

  async buscar(
    patron: string,
    opciones: { en?: string; regex?: boolean; ignorarMayusculas?: boolean } = {},
  ): Promise<Resultado> {
    // `buscar` recorre el proyecto: una salida guardada (`src/salidas.ts`) no esta en
    // el. [medido, 07-11, la prueba corta con Nemotron] Vio la ruta y fue a buscar ahi
    // con `en`; «Ningun archivo casa con en» no le dijo como, y se quedo sin pasos.
    if (opciones.en !== undefined && this.shell.esDeLasSalidas(opciones.en)) {
      const ruta = rutaParaElModelo(opciones.en);
      const texto = patron.replace(/["\\$`]/g, (c) => `\\${c}`);
      // La ruta entre comillas simples, que el shell de `correr` respeta: con un espacio
      // (un usuario «Juan Perez» en Windows), `grep` la tomaba por dos y salia con 2
      // [visto al revisar A y B, 07-11]. Una `'` dentro, como en sh: `'\''`.
      const citada = `'${ruta.replace(/'/g, "'\\''")}'`;
      return fallido(`ERROR: \`buscar\` solo mira los archivos del proyecto, y ${ruta} es la salida guardada de un ` +
        `comando. Para buscar en ella, \`correr\` con \`grep -n "${texto}" ${citada}\`; para leer un trozo, ` +
        "`leer_archivo` con esa ruta y `desde`.");
    }
    try {
      // `en` con una ruta de fuera (`~/Downloads`, `C:/x/*.md`): se busca ALLI, y las
      // rutas salen absolutas para pasarlas tal cual a `leer_archivo`.
      const filtro = partirFiltro(opciones.en);
      const sugerirVerCodigo = !visionApagada() && !opciones.regex;
      if (filtro) {
        // La real, como `listar`: [CI run 123] en Windows salia con el nombre corto.
        let base = rutaReal(this.resolver(filtro.base));
        let resto = filtro.resto;
        if (existsSync(base) && statSync(base).isFile()) {
          resto = path.basename(base);
          base = path.dirname(base);
        }
        const donde = { ...opciones, en: resto || undefined, plazoGitMs: this.plazoGitMs, sugerirVerCodigo };
        const resultado = await lectura.buscar(base, patron, donde);
        for (const c of resultado.coincidencias) c.ruta = path.join(base, c.ruta).split(path.sep).join("/");
        return bien(await lectura.formatear(resultado, patron, base, donde));
      }
      const conPlazo = { ...opciones, plazoGitMs: this.plazoGitMs, sugerirVerCodigo };
      const resultado = await lectura.buscar(this.raiz, patron, conPlazo);
      return bien(await lectura.formatear(resultado, patron, this.raiz, conPlazo));
    } catch (error) {
      return fallido(`ERROR: ${(error as Error).message}`);
    }
  }

  /**
   * La vision de codigo. Como `esquema`, NO cuenta como haber leido: para editar
   * hay que leer. La ruta pasa por `resolver` aqui, y lo que el compilador siga
   * por su cuenta, por `permitido` dentro del hilo.
   */
  verCodigo(
    peticion: { que: QueVer; simbolo?: string | undefined; ruta?: string | undefined },
    corte?: AbortSignal,
  ): Promise<Resultado> {
    const ruta = peticion.ruta === undefined ? undefined : this.resolver(peticion.ruta);
    if (ruta !== undefined && !existsSync(ruta)) {
      const sug = this.sugerirRutaCercana(peticion.ruta!);
      if (sug !== null) {
        return Promise.resolve(fallido(
          `ERROR: no existe ${peticion.ruta} (¿quisiste decir \`${sug}\`? Revisa los caracteres sobrantes en la ruta).`,
        ));
      }
    }
    return this.visionPara(ruta).pedir({ que: peticion.que, simbolo: peticion.simbolo, ruta }, corte);
  }

  /**
   * Los errores de un archivo, como datos, para mirarlos tras editarlo
   * (`Vision.erroresDe`). La ruta pasa por `resolver`, como en `verCodigo`.
   */
  erroresDe(ruta: string, corte?: AbortSignal, conDependientes = true): Promise<Fallo[] | null> {
    const destino = this.resolver(ruta);
    return this.visionPara(destino).erroresDe(destino, corte, conDependientes);
  }

  /** Archivos revisados en la ultima llamada a `erroresDe(ruta)`, o null si no aplica. */
  alcanceDe(ruta: string): string[] | null {
    const destino = this.resolver(ruta);
    return this.visionPara(destino).alcanceDe(destino);
  }

  /**
   * Comprobacion agrupada de errores sobre un lote de rutas (Capa A al cerrar y
   * baselines previos a `mover`/`borrar`). Agrupa por instancia de `Vision` para
   * que cada carpeta analizada corra una sola pasada por lenguaje.
   */
  async erroresDeVarios(
    rutas: string[],
    corte?: AbortSignal,
    conDependientes = true,
  ): Promise<ErroresConAlcance | null> {
    if (corte?.aborted) throw new Error("Interrumpido por el usuario.");
    const porVision = new Map<Vision, string[]>();
    for (const r of rutas) {
      let destino: string;
      try {
        destino = this.resolver(r);
      } catch {
        continue;
      }
      const vision = this.visionPara(destino);
      const lista = porVision.get(vision);
      if (lista) lista.push(destino);
      else porVision.set(vision, [destino]);
    }
    if (porVision.size === 0) return { fallos: [], revisados: [] };

    const fallos: Fallo[] = [];
    const revisados: string[] = [];
    let algunoOk = false;
    for (const [vision, grupo] of porVision) {
      const res = await vision.erroresDeVarios(grupo, corte, conDependientes);
      if (res === null) continue;
      algunoOk = true;
      fallos.push(...res.fallos);
      revisados.push(...res.revisados);
    }
    return algunoOk ? { fallos, revisados } : null;
  }

  /**
   * El analizador de la carpeta de trabajo o, para un archivo de fuera, uno con raiz
   * en la carpeta aprobada que lo contiene: el de la de trabajo no mira fuera de ella.
   */
  private visionPara(destino: string | undefined): Vision {
    if (destino === undefined || !this.deFuera(destino)) {
      this.vision ??= new Vision(this.raiz, this.opcionesDeVision);
      return this.vision;
    }
    const real = rutaReal(destino);
    const raiz = this.permitidas().find((c) => dentroDe(c, real)) ?? path.dirname(real);
    let vision = this.visionesDeFuera.get(raiz);
    if (!vision) {
      vision = new Vision(raiz, this.opcionesDeVision);
      this.visionesDeFuera.set(raiz, vision);
    }
    return vision;
  }

  /** Suelta el analizador ya, sin esperar a que se cierre solo. */
  cerrarVision(): void {
    this.vision?.cerrar();
    for (const vision of this.visionesDeFuera.values()) vision.cerrar();
    this.visionesDeFuera.clear();
  }

  /** Si el analizador esta abierto: lo que gasta memoria. */
  get visionAbierta(): boolean {
    return this.vision?.abierta === true || [...this.visionesDeFuera.values()].some((v) => v.abierta);
  }

  listar(carpeta = ".", patron?: string): Resultado {
    const destino = this.resolver(carpeta);
    if (!existsSync(destino) || !statSync(destino).isDirectory()) {
      return fallido(`ERROR: no es una carpeta: ${carpeta}`);
    }
    // Fuera, rutas absolutas: relativas a la de trabajo serian `../../Downloads/x`.
    if (this.deFuera(destino)) return bien(lectura.arbol(this.raiz, rutaReal(destino), patron, true, this.plazoGitMs));
    return bien(lectura.arbol(this.raiz, destino, patron, false, this.plazoGitMs));
  }

  // ── correr ─────────────────────────────────────────────────────────────────

  /**
   * Los `node_modules/.bin` que valen desde esa carpeta, del mas cercano al
   * mas lejano, sin salir de la caja.
   *
   * Se sube hasta la raiz porque un monorepo tiene sus dependencias arriba y
   * el agente puede estar trabajando en un paquete de dentro -- es la misma
   * busqueda que hace `npm run`. Y se para en la raiz de la caja: fuera de ahi
   * no se mira nada que no sea el PATH.
   */
  private binesDelProyecto(donde: string): string[] {
    const carpetas: string[] = [];
    let actual = donde;
    for (;;) {
      const bin = path.join(actual, "node_modules", ".bin");
      if (existsSync(bin)) carpetas.push(bin);
      if (actual === this.raiz || this.permitidas().includes(actual)) break;
      const arriba = path.dirname(actual);
      if (arriba === actual) break;      // llego a la raiz del disco: se para
      actual = arriba;
    }
    return carpetas;
  }

  /**
   * Ejecuta una linea de shell: tuberias, `&&`, `cd`, variables, redirecciones
   * y `&` (`src/shell.ts` la lee, `src/ejecutor.ts` la ejecuta). SIN un shell
   * debajo, y no es negociable: con `exec()` o `bash -c`, la lista blanca se
   * salta con un `;` o un `$(...)` -- `python x.js && rm -rf ..`. Aqui cada
   * programa se lanza por `spawn` y pasa antes por `preparar`.
   *
   * `carpeta` es donde empieza ESTA linea, desde la raiz; sin ella, donde dejo
   * el ultimo `cd`. Pasa por `resolver` como cualquier otra ruta.
   *
   * Es asincrona, y no por gusto: con `spawnSync` el hilo se quedaba parado
   * hasta dos minutos --ni un trozo de texto en pantalla, ni un Ctrl+C
   * atendido-- y, al cortar, solo moria el hijo.
   */
  async correr(
    comando: string,
    carpeta?: string,
    senal?: AbortSignal,
    plazo?: number,
    aprobados?: ReadonlySet<string>,
  ): Promise<Resultado> {
    const desde = carpeta ? this.resolver(carpeta) : undefined;
    if (desde !== undefined && (!existsSync(desde) || !statSync(desde).isDirectory())) {
      return resultado(
        true,
        [{ es: "texto", texto: `ERROR: '${carpeta}' no es una carpeta de la caja. Usa \`listar\` para ver las que hay.` }],
        { correr: { codigo: null, segundoPlano: false } },
      );
    }
    this.escribioFuera = false;
    const salida = await this.shell.correr(comando, {
      ...(desde !== undefined ? { desde } : {}),
      plazo: plazo === undefined ? this.esperaComando : Math.min(plazo, PLAZO_MAXIMO) * 1000,
      senal,
      aprobados,
    });
    return this.escribioFuera ? conMas(salida, [{ es: "texto", texto: SIN_DESHACER }]) : salida;
  }

  /**
   * Que hay que preguntarle a la persona antes de correr esta linea: los programas
   * de fuera de la lista, por su nombre y sin repetir, o null si no hay ninguno (o
   * si la linea no se entiende: eso lo dice `correr`). Lo mira el bucle ANTES de
   * preguntar, para no preguntar lo que despues no correria:
   *
   * - una bandera de las que se rechazan (`node --allow-*`, `python -S`, `rg --pre`,
   *   `fd -x`): se rechazaria igual tras un si, y con lo de delante ya corrido;
   * - un programa que no esta instalado: no hay nada que aprobar;
   * - un `.cmd`/`.bat` sin su `.js`: no se lanza sin un shell, y el shell es lo que
   *   esta caja no tiene. Que el nombre salga de una variable (`$P`) ya lo rechaza
   *   `analizar`: la pregunta ensenaria una cosa y correria otra.
   *
   * Lo escrito con una ruta (`./arranca`) se pregunta, pero no es `guardable`: un
   * "no vuelvas a preguntar por arranca" valdria para cualquier `arranca` de
   * cualquier subcarpeta. Y si no esta, se pregunta igual: puede ir tras un `cd`.
   */
  queHayQuePedir(comando: string, carpeta?: string): Pedido | null {
    let linea;
    let desde: string;
    try {
      linea = analizar(comando);
      desde = carpeta ? this.resolver(carpeta) : this.shell.dir;
    } catch {
      return null;
    }
    const comandosDeLinea = linea.flatMap((c) => c.tuberias.flatMap((t) => t.comandos));
    const fuera = new Map<string, { escrito: string; nombreBase: string }>();
    let guardable = true;
    for (const cmd of comandosDeLinea) {
      const primera = cmd.palabras[0];
      if (!primera) continue;
      const escrito = literal(primera);
      if (escrito === null || INTERNOS.has(escrito)) continue;
      const nombre = nombreDelPrograma(escrito);
      if (!PERMITIDOS.has(nombre)) {
        if (/[\\/]/.test(escrito)) guardable = false;
        if (!fuera.has(nombre)) fuera.set(nombre, { escrito, nombreBase: nombre });
        continue;
      }
      if (!tieneSubcomandoControlado(nombre)) continue;
      const palabrasArgs = cmd.palabras.slice(1).map((p) => ({
        literal: literal(p),
        tieneVariable: p.trozos.some((t) => t.tipo === "variable"),
      }));
      const dinamico = subcomandoDinamicoConVariable(nombre, palabrasArgs);
      if (dinamico !== null) {
        guardable = false;
        if (!fuera.has(dinamico)) fuera.set(dinamico, { escrito, nombreBase: nombre });
        continue;
      }
      const argumentos = cmd.palabras.slice(1).flatMap((p) =>
        p.trozos.some((t) => t.tipo === "variable") ? [] : expandir(p, () => undefined, desde),
      );
      const clave = subcomandoQuePidePermiso(nombre, argumentos);
      if (clave !== null) {
        // Un subcomando restringido (`git push`, `npm install`, `pip install`...) nunca es
        // guardable en permisos.json: exige confirmacion explicita cada vez.
        guardable = false;
        if (!fuera.has(clave)) fuera.set(clave, { escrito, nombreBase: nombre });
      }
    }
    if (!fuera.size) return null;

    // Con los comodines expandidos, como al correr (`--allow-fs-write=*` no casa
    // con nada y se queda como esta); lo que lleve una variable no se sabe hasta
    // entonces, y alli lo mira `preparar`.
    for (const comandoDeLinea of comandosDeLinea) {
      const nombre = comandoDeLinea.palabras[0] ? nombreDelPrograma(literal(comandoDeLinea.palabras[0]) ?? "") : "";
      if (!PERMITIDOS.has(nombre)) continue;
      if (comandoDeLinea.palabras.some((p) => p.trozos.some((t) => t.tipo === "variable"))) continue;
      const argumentos = comandoDeLinea.palabras.slice(1).flatMap((p) => expandir(p, () => undefined, desde));
      const malo = banderaQueLanza(nombre, argumentos) ?? this.banderaQueAbreLaCaja(nombre, argumentos);
      if (malo) return { error: malo };
    }

    const bines = this.binesDelProyecto(desde);
    for (const [, { escrito, nombreBase }] of fuera) {
      const extra = PERMITIDOS.has(nombreBase) ? carpetasDeProgramasDeUnix(nombreBase) : [];
      const resuelto = resolverEjecutable(escrito, [...bines, ...extra], desde);
      if (!resuelto) {
        if (/[\\/]/.test(escrito)) continue;
        return { error: `'${nombreBase}' no esta instalado en esta maquina (no esta en el PATH), asi que no hay nada ` +
          "que pedirle al usuario. Si el trabajo lo necesita, diselo en tu resumen." };
      }
      if (!comoLanzar(resuelto)) return { error: sinShell(nombreBase, resuelto) };
    }
    return { programas: [...fuera.keys()], guardable };
  }

  /**
   * Otra conversacion sobre esta caja (la app tiene una por carpeta): mata lo que
   * dejo en segundo plano la anterior y vuelve a la raiz. El modelo nuevo no sabe
   * que existen, y un servidor de otra conversacion con el puerto cogido es un
   * EADDRINUSE que nadie entiende.
   */
  reiniciarShell(): void {
    this.shell.reiniciar();
  }

  /**
   * Lo de segundo plano, parado y muerto antes de juzgar una corrida del banco o de
   * `afinar` y de borrar su copia (`Ejecutor.pararSegundoPlano`). Devuelve lo que
   * siguio vivo pasado el tope.
   */
  pararSegundoPlano(topeMs?: number): Promise<string[]> {
    return this.shell.pararSegundoPlano(topeMs);
  }

  /** Lo que acabo en segundo plano y no se ha dicho (`Ejecutor.avisosDeAcabados`). */
  avisosDeSegundoPlano(): string {
    return this.shell.avisosDeAcabados();
  }

  private noPermitido(programa: string, aprobados: ReadonlySet<string>): string | null {
    const nombre = nombreDelPrograma(programa);
    if (PERMITIDOS.has(nombre) || aprobados.has(nombre)) return null;
    return `'${nombre}' no esta permitido. Programas: ${[...PERMITIDOS].sort().join(", ")}; y del propio ` +
      `shell: ${[...INTERNOS].join(", ")}.`;
  }

  /** Comprueba antes de arrancar la linea si un subcomando literal requiere permiso explicito. */
  private noPermitidoComando(comando: Comando, aprobados: ReadonlySet<string>): string | null {
    const primera = comando.palabras[0];
    if (!primera) return null;
    const escrito = literal(primera);
    if (escrito === null || INTERNOS.has(escrito)) return null;
    const nombre = nombreDelPrograma(escrito);
    if (!PERMITIDOS.has(nombre) || !tieneSubcomandoControlado(nombre)) return null;
    if (comando.palabras.some((p) => p.trozos.some((t) => t.tipo === "variable"))) return null;
    const argumentos = comando.palabras.slice(1).flatMap((p) => expandir(p, () => undefined, this.shell.dir));
    const clave = subcomandoQuePidePermiso(nombre, argumentos);
    if (clave === null || estaAprobadoPorSubcomando(nombre, clave, aprobados)) return null;
    return `'${clave}' requiere permiso explicito del usuario (no corre sin preguntar).`;
  }

  /** La carpeta de un `cd`, o null si no existe. Fuera de la caja no se va. */
  private carpetaDeCd(ruta: string, desde: string): string | null {
    let destino: string;
    try {
      destino = this.resolver(path.resolve(desde, expandirCasa(ruta)));
    } catch (error) {
      throw new Rechazo(`cd ${ruta}: ${(error as Error).message}. ${SE_PIDE_SI_VA_ESCRITA}`);
    }
    return existsSync(destino) && statSync(destino).isDirectory() ? destino : null;
  }

  /**
   * El archivo de una redireccion, abierto. Un `>` es escribir por la puerta de
   * al lado, asi que lleva las reglas de escribir: dentro de la caja, ni `.git`
   * ni un archivo de claves, y no pisa lo que no ha visto entero.
   */
  private abrirRedireccion(ruta: string, desde: string, modo: "<" | ">" | ">>"): number | null {
    if (ruta === "/dev/null" || (process.platform === "win32" && /^nul$/i.test(ruta))) return null;
    let destino: string;
    try {
      destino = this.resolver(path.resolve(desde, expandirCasa(ruta)));
    } catch (error) {
      throw new Rechazo(`\`${modo} ${ruta}\`: ${(error as Error).message}. ${SE_PIDE_SI_VA_ESCRITA}`);
    }
    if (modo === "<") {
      if (!existsSync(destino) || !statSync(destino).isFile()) throw new Rechazo(`\`< ${ruta}\`: no existe ese archivo.`);
      return openSync(destino, "r");
    }
    const intocable = this.protegido(destino);
    if (intocable) {
      throw new Rechazo(`'${intocable}' no se toca (${ruta}): es el control de versiones, el unico deshacer que hay si algo sale mal.`);
    }
    if (lectura.esSecreto(ruta)) {
      throw new Rechazo(`${ruta} guarda claves que no has visto (te llegan tapadas), asi que no escribes en el: ` +
        "si hay que cambiarlo, diselo al usuario en tu resumen.");
    }
    if (existsSync(destino) && statSync(destino).isDirectory()) throw new Rechazo(`\`${modo} ${ruta}\`: es una carpeta.`);
    if (!existsSync(path.dirname(destino))) {
      throw new Rechazo(`\`${modo} ${ruta}\`: no existe su carpeta. escribir_archivo crea las que falten.`);
    }
    // [medido en el v1, con escribir] leidas 1 de 5.000 lineas, se llevo el
    // archivo entero. `>` es esa misma escritura; `>>` no pisa nada.
    if (modo === ">" && existsSync(destino) && !this.vistoEntero(destino) && !this.escritosPorElShell.has(destino)) {
      throw new Rechazo(`\`> ${ruta}\` lo pisaria entero, y no lo has visto entero en esta sesion. Para anadir al ` +
        "final, `>>`; para no pisarlo, otro nombre; para reemplazarlo, leelo antes con leer_archivo.");
    }
    const fd = openSync(destino, modo === ">" ? "w" : "a");
    if (this.deFuera(destino)) this.escribioFuera = true;
    this.tocados.add(destino);
    this.escritosPorElShell.add(destino);
    // Lo que habia visto ya no es lo que hay.
    this.olvidar(destino);
    return fd;
  }

  /**
   * Un programa de la lista blanca, listo para lanzar SIN shell: resuelto,
   * metido en su caja si es codigo del modelo, y con lo que hay que decirle al
   * acabar. Lanza `Rechazo` con lo que no se puede. Se mira con la linea YA
   * expandida: `F=--allow-fs-write=*; node $F` no abre la caja.
   */
  private preparar(
    argv: string[],
    donde: string,
    entornoDeLinea: NodeJS.ProcessEnv,
    aprobados: ReadonlySet<string>,
  ): Preparado {
    const ejecutable = nombreDelPrograma(argv[0]!);
    const porque = this.noPermitido(argv[0]!, aprobados);
    if (porque) throw new Rechazo(porque);
    if (!PERMITIDOS.has(ejecutable)) return this.prepararDeFuera(argv, donde, entornoDeLinea);
    // Subcomandos restringidos (tambien tras expandir variables como `SUB=push && git $SUB`).
    const claveSub = subcomandoQuePidePermiso(ejecutable, argv.slice(1));
    if (claveSub !== null && !estaAprobadoPorSubcomando(ejecutable, claveSub, aprobados)) {
      throw new Rechazo(`'${claveSub}' requiere permiso explicito del usuario (no corre sin preguntar).`);
    }
    // Antes de buscarlo: la bandera es el error aunque no este instalado.
    const lanza = banderaQueLanza(ejecutable, argv.slice(1));
    if (lanza) throw new Rechazo(lanza);

    const bines = this.binesDelProyecto(donde);
    // En Debian y Ubuntu `fd` se instala como `fdfind` (el nombre ya lo tenia otro
    // paquete), y el modelo escribe `fd` [VERIFICADO, 01-11, Ubuntu 24.04: `fd-find`
    // 9.0.0 deja solo `/usr/bin/fdfind`]. Mismas reglas, que se miraron arriba por `fd`.
    // Una ruta escrita a mano es ESE archivo, y no se cambia por otro.
    const resuelto = resolverEjecutable(argv[0]!, [...bines, ...carpetasDeProgramasDeUnix(ejecutable)], donde) ??
      (ejecutable === "fd" && !/[\\/]/.test(argv[0]!) ? resolverEjecutable("fdfind", bines, donde) : null);
    if (!resuelto) {
      const pista = ejecutable === "tsc" ? pistaDelCompilador() : "";
      throw new Rechazo(`'${ejecutable}' esta permitido pero no esta instalado en esta maquina.${pista}`);
    }
    // Un `.cmd`/`.bat` no se lanza sin shell en Windows, y meter un shell aqui
    // abriria la puerta que `shell: false` cierra. Pero detras de esos shims
    // hay un `.js` que `node` lanza directamente: eso es lo que se hace.
    const lanzamiento = comoLanzar(resuelto);
    if (!lanzamiento) throw new Rechazo(sinShell(ejecutable, resuelto));
    const argumentos = argv.slice(1);

    // El codigo que el modelo acaba de escribir se corre METIDO en la caja; las
    // herramientas del proyecto (`npm`, `tsc`, `vitest`... que llegan aqui como
    // un `.js` en `previos`) no. Ver `banderasDeCaja`.
    const enCaja = ejecutable === "node" && !lanzamiento.previos.length;
    // Python no trae jaula del runtime, asi que la suya se inyecta por el
    // entorno (`src/jaula.ts`). Misma linea que con node: se contiene el codigo
    // que el modelo acaba de escribir, no las herramientas (`pip`, `pytest`).
    const enJaula = PYTHON.has(ejecutable) && !lanzamiento.previos.length;
    if (enCaja || enJaula) {
      const abre = this.banderaQueAbreLaCaja(ejecutable, argumentos);
      if (abre) throw new Rechazo(abre);
    }

    // Lo aprobado fuera tambien se escribe desde el codigo del modelo: si no, `node
    // escribe.js` no podria dejar nada en la carpeta que la persona acaba de abrir.
    const banderas = enCaja ? banderasDeCaja(this.raiz, process.versions.node, this.permitidasParaEscribir()) : [];
    let entorno = { ...entornoDeLinea };
    if (enCaja) {
      // [medido, 13-09-2026] Con `NODE_OPTIONS=--allow-fs-write=*` en el entorno
      // del usuario, el hijo lo heredaba y escribia fuera con codigo 0: la caja
      // quedaba apagada y nadie se enteraba. Y ahora el modelo tambien puede
      // ponerla (`NODE_OPTIONS=... node x.js`): se quita igual.
      delete entorno["NODE_OPTIONS"];
    }
    // Si el temporal del guard no se puede escribir se corre SIN jaula, y se
    // dice al acabar en vez de fingirla. La jaula va DESPUES de las variables
    // de la linea: su `PYTHONPATH` y su raiz ganan a las que ponga el modelo.
    let sinJaula = false;
    if (enJaula) {
      const conJaula = entornoDeJaula(this.raiz, entorno, this.permitidas());
      if (conJaula) entorno = conJaula;
      else sinJaula = true;
    }

    return {
      programa: lanzamiento.programa,
      args: enCaja ? [...banderas, ...argumentos] : [...lanzamiento.previos, ...banderasFijas(ejecutable), ...argumentos],
      entorno,
      // Un error es un paso perdido: Node dice "use --allow-fs-write" y el guard
      // de python lanza un PermissionError, pero el modelo no puede pasar
      // banderas ni sabe que hay un hook. Se le traduce a lo que si puede hacer.
      nota: (codigo, salida) => {
        let porLaCaja = "";
        if (enCaja && salida.includes("Access to this API has been restricted")) {
          porLaCaja =
            `\n(Esto lo paro la caja: lo que corres con \`node\` solo puede escribir dentro de ` +
            `${this.raiz} y no puede lanzar otros programas. Trabaja dentro de la carpeta; si el ` +
            `encargo de verdad necesita salir de ahi, no busques otra via: diselo al usuario.)`;
        } else if (enJaula && salida.includes(MARCA)) {
          porLaCaja =
            `\n(Esto lo paro la caja: lo que corres con \`python\` solo puede escribir dentro de ` +
            `${this.raiz} y no puede lanzar otros programas. Trabaja dentro de la carpeta; si el ` +
            `encargo de verdad necesita salir de ahi, no busques otra via: diselo al usuario.)`;
        } else if (enCaja && !banderas.length) {
          // Un usuario sin caja Y sin saberlo es lo peor de los dos mundos, igual
          // que con el punto de retorno: si este Node no trae los permisos, se dice.
          porLaCaja =
            `\n(Aviso: este Node (v${process.versions.node}) no trae el modelo de permisos estable ` +
            `--hace falta v22.13 o mas--, asi que esto ha corrido SIN caja: podia escribir fuera de ` +
            `${this.raiz}. Diselo al usuario.)`;
        } else if (enJaula && sinJaula) {
          porLaCaja =
            `\n(Aviso: no pude preparar la caja de python, asi que esto ha corrido SIN ella: podia ` +
            `escribir fuera de ${this.raiz}. Diselo al usuario.)`;
        }
        return porLaCaja;
      },
    };
  }

  /**
   * Las banderas con las que el codigo del modelo saldria de su caja, o null. Las
   * mira `preparar` y, antes de preguntar nada, `queHayQuePedir`.
   */
  private banderaQueAbreLaCaja(ejecutable: string, argumentos: string[]): string | null {
    if (ejecutable === "node") {
      // Si no, `node --allow-fs-write=* -e ...` abre la caja desde dentro: las
      // banderas se suman a las nuestras.
      const suyas = argumentos.filter((a) => a === "--permission" || a.startsWith("--allow-"));
      if (suyas.length) {
        return `${suyas.join(", ")} no se puede pasar: los permisos de node los pone la ` +
          `caja, y escribir fuera de ${this.raiz} no esta en tu mano. Si el trabajo lo necesita, ` +
          `diselo al usuario.`;
      }
    }
    if (PYTHON.has(ejecutable)) {
      // El equivalente de las `--allow-*` de node: estas banderas apagan el
      // guard antes de que llegue a instalarse.
      const apaga = banderaQueApaga(argumentos);
      if (apaga) {
        return `${apaga} no se puede pasar: apaga la caja de python --sin \`site\` no se ` +
          `carga el guard--, y escribir fuera de ${this.raiz} no esta en tu mano. Si el trabajo ` +
          `lo necesita, diselo al usuario.`;
      }
    }
    return null;
  }

  /**
   * Uno de fuera de la lista que la persona aprobo para esta linea. Corre FUERA de
   * la caja --sin `--permission`, sin jaula y sin las banderas de `rg`/`fd`--, que es
   * lo que se le dijo al preguntar. Lo que sigue igual: se resuelve sin shell (un
   * `.cmd` por su `.js`) y sin las variables con claves.
   */
  private prepararDeFuera(argv: string[], donde: string, entorno: NodeJS.ProcessEnv): Preparado {
    const ejecutable = nombreDelPrograma(argv[0]!);
    const bines = this.binesDelProyecto(donde);
    const resuelto = resolverEjecutable(argv[0]!, bines, donde);
    if (!resuelto) throw new Rechazo(`'${ejecutable}' no esta instalado en esta maquina.`);
    const lanzamiento = comoLanzar(resuelto);
    if (!lanzamiento) throw new Rechazo(sinShell(ejecutable, resuelto));
    const argumentos = argv.slice(1);
    return {
      programa: lanzamiento.programa,
      // Solo aqui, en lo aprobado de fuera de la lista: lo de la lista sigue igual.
      args: [...lanzamiento.previos, ...nuloDeWindows(argumentos, resuelto)],
      entorno,
      // [usuario, 02-11] `PGPASSWORD`, `MYSQL_PWD` o `AWS_SECRET_ACCESS_KEY` no le
      // llegan, y el error del programa ("password authentication failed") no dice
      // por que. Solo al fallar: en cada llamada seria ruido. Los nombres, no los valores.
      nota: (codigo) => {
        const quitadas = clavesQuitadas();
        const porClaves =
          codigo === 0 || !quitadas.length
            ? ""
            : `\n(A '${ejecutable}' no le llegan las variables del entorno con claves: ` +
              `${quitadas.slice(0, 10).join(", ") + (quitadas.length > 10 ? ` y ${quitadas.length - 10} mas` : "")}. Si ha fallado ` +
              "por eso --una contrasena, un token--, no la escribas en la linea ni busques otra via: diselo al usuario.)";
        // Lo que baja `npx` cuando no hay compilador no es el compilador, y su error no
        // dice que hacer. Con el compilador en el proyecto, un fallo son sus errores.
        const sinCompilador = ejecutable === "npx" && codigo !== 0 && pideElCompilador(argumentos) &&
          !resolverEjecutable("tsc", bines, donde);
        return porClaves + (sinCompilador ? pistaDelCompilador() : "");
      },
    };
  }
}

/**
 * Lo que falla en las carpetas de `--add-dir` (la CLI y la app), o null. Cada una tiene
 * que existir y ser una carpeta: la caja no crea lo que se le anade, y una ruta mal
 * escrita abriria a medias lo que la persona queria abrir.
 */
export function faltaEnAnadidas(rutas: string[]): string | null {
  for (const ruta of rutas) {
    const resuelta = path.resolve(expandirCasa(ruta));
    if (!existsSync(resuelta) || !statSync(resuelta).isDirectory()) return `--add-dir ${ruta}: no existe esa carpeta (${resuelta}).`;
  }
  return null;
}

/** Por que un `cd`, `<` o `>` de fuera no se pregunto. */
const SE_PIDE_SI_VA_ESCRITA =
  "Fuera de la carpeta de trabajo hace falta el permiso de la persona, y escuadron solo puede pedirlo si la ruta va " +
  "escrita tal cual en la linea (sin variables ni comodines) y hay alguien que conteste.";

/**
 * El `en` de `buscar` cuando es una ruta (absoluta, con `~` o con `..` delante): la
 * carpeta donde buscar y, si lleva comodines, el filtro de lo de dentro. null si es un
 * filtro de los de siempre (`*.ts`, `src/*`), que va sobre la carpeta de trabajo.
 */
export function partirFiltro(en: string | undefined): { base: string; resto: string } | null {
  if (!en || !(path.isAbsolute(en) || /^~($|[\\/])/.test(en) || /^\.\.($|[\\/])/.test(en))) return null;
  const tramos = en.split(/[\\/]/);
  const primero = tramos.findIndex((t) => /[*?[]/.test(t));
  if (primero === -1) return { base: en, resto: "" };
  const base = tramos.slice(0, primero).join("/") || "/";
  return { base, resto: tramos.slice(primero).join("/") };
}

/** Por que un `.cmd`/`.bat` sin su `.js` no se lanza. */
function sinShell(ejecutable: string, resuelto: string): string {
  return `'${ejecutable}' en esta maquina es un ${path.extname(resuelto)} y no ` +
    `encuentro el .js que hay detras, asi que no puedo lanzarlo sin un shell -- y con ` +
    `shell la lista blanca se saltaria con un \`&&\`. Tampoco con permiso del usuario. Prueba con \`node\` directamente.`;
}

/**
 * Lo que se le dice al que busca el compilador y no lo hay. [medido, 31-10, `firma`,
 * N=10, sin los errores tras editar] 8 de 10 corridas probaron `npx tsc`, que bajaba
 * un paquete que no es el compilador, y siguieron sin mirar los tipos teniendo
 * `ver_codigo` delante: ninguna lo pidio. Con esta linea [medido, 31-10, N=10], las 4
 * que la vieron lo pidieron en el paso siguiente, pero solo 4 la vieron: 6/10 aciertan
 * frente a 5/10 (p = 0,50). No sustituye a los errores tras editar (10/10).
 */
function pistaDelCompilador(): string {
  if (visionApagada()) return "";
  return "\n(Para mirar los tipos no hace falta instalar nada: `ver_codigo` con `errores`, " +
    "con `ruta` o sin ella para todo el proyecto.)";
}

/** Si lo que se le pide a `npx` es el compilador: `npx -y tsc`, `npx typescript@latest`. */
function pideElCompilador(argumentos: string[]): boolean {
  const programa = argumentos.find((a) => !a.startsWith("-"));
  return programa !== undefined && /^(tsc|typescript)(@.*)?$/.test(programa);
}

/**
 * Con que banderas se lanza el codigo que el modelo acaba de escribir.
 *
 * Es el aislamiento de verdad, el que no da una lista blanca: lo sujeta el
 * runtime. [medido, 13-09-2026, sonda contra Node v24.15.0]
 *
 *   escribir dentro de la caja        -> bien
 *   escribir fuera                    -> Error: Access to this API has been
 *                                        restricted. Y el archivo NO aparece
 *   leer fuera (--allow-fs-read=*)    -> bien
 *   lanzar otro proceso               -> Error: ... --allow-child-process
 *
 * **Se lee de todo y se escribe solo dentro.** Cerrar tambien la lectura
 * sonaba mejor y rompia lo normal: un guion carga sus modulos de
 * `node_modules`, y el propio Node lee de su instalacion. Y lo que hace dano
 * es escribir: el agujero medido en el v1 era
 * `python -c open('C:/.../fuera.txt','w')`.
 *
 * **Sin lanzar procesos**, que es la puerta de al lado: un nieto sin permisos
 * escribe donde quiera. Cuesta que un guion del modelo no pueda arrancar otro
 * programa; a cambio, la caja se sostiene.
 *
 * Lo que esto NO cubre, y hay que decirlo: `pip` y `npx` no pasan por aqui
 * --Node solo puede sujetar a Node--, `python` tiene su propia media caja
 * (`src/jaula.ts`, mas floja: para accidentes, no contra un adversario), y
 * `npm`/`tsc`/`vitest` se dejan fuera a proposito (necesitan lanzar procesos y
 * escribir en sus caches; sin eso el agente no puede correr las pruebas del
 * proyecto). Contener ESO sigue pidiendo un contenedor o un usuario aparte.
 */
export function banderasDeCaja(raiz: string, versionNode = process.versions.node, otras: string[] = []): string[] {
  // [VERIFICADO en la documentacion de Node, 13-09-2026] `--permission` es
  // estable desde **v23.5.0 y v22.13.0**; antes se llamaba
  // `--experimental-permission`. Pasarselo a un Node mas viejo no deja la caja
  // floja: hace que TODO comando `node` del agente falle con "bad option", que
  // es peor. Por debajo de ese suelo no hay caja, y `correr` lo dice en el
  // resultado en vez de fingirla.
  const [mayor = 0, menor = 0] = versionNode.split(".").map(Number);
  const hayPermisos = mayor > 22 || (mayor === 22 && menor >= 13);
  if (!hayPermisos) return [];
  // Una bandera por carpeta: [medido, 02-11, Node v22.23] repetida, suma.
  return ["--permission", "--allow-fs-read=*", ...[raiz, ...otras].map((c) => `--allow-fs-write=${c}`)];
}

/** Firma de archivo para detectar cambios externos (stale read), mismo criterio que `src/hilos.ts`. */
function firmaDeEstado(estado: { size: number; mtimeMs: number; ino: number }): string {
  return `${estado.size}:${estado.mtimeMs}:${estado.ino}`;
}

function firmaDeArchivo(ruta: string): string | null {
  const estado = statSync(ruta, { throwIfNoEntry: false });
  return estado ? firmaDeEstado(estado) : null;
}

function tramosCubrenTotal(tramos: readonly Tramo[], total: number): boolean {
  let alcance = 0;
  for (const [desde, hasta] of [...tramos].sort((a, b) => a[0] - b[0])) {
    if (desde > alcance + 1) return false; // hay un hueco sin ver
    alcance = Math.max(alcance, hasta);
  }
  return alcance >= total;
}

const TOPE_LINEAS_SIMBOLO_FALLBACK = 120;

function sangriaDe(linea: string): number {
  let ancho = 0;
  for (const ch of linea) {
    if (ch === " ") ancho += 1;
    else if (ch === "\t") ancho += 4;
    else break;
  }
  return ancho;
}

/** Extrae el nombre declarado de una entrada devuelta por `lectura.esquema()` (codigo o Markdown). */
function extraerNombreDeEsquema(texto: string, esMarkdown: boolean): { nombre: string; esContenedor: boolean } | null {
  if (esMarkdown) {
    const m = /^#{1,6}\s+(.+?)\s*#*$/.exec(texto);
    return m ? { nombre: m[1]!.trim(), esContenedor: true } : null;
  }
  const contenedor = /\b(?:class|interface|type|enum|struct|trait|namespace|module|record)\s+([A-Za-z_$][\w$]*)/.exec(texto);
  if (contenedor) return { nombre: contenedor[1]!, esContenedor: true };
  const impl = /\bimpl(?:\s*<[^>]*>)?\s+(?:[A-Za-z_][\w:<>]*\s+for\s+)?([A-Za-z_][\w$]*)/.exec(texto);
  if (impl) return { nombre: impl[1]!, esContenedor: true };
  const goFunc = /\bfunc\s+(?:\([^)]*\)\s+)?([A-Za-z_][\w$]*)/.exec(texto);
  if (goFunc) return { nombre: goFunc[1]!, esContenedor: false };
  const fn = /\b(?:async\s+)?(?:function\s*\*?|def|fn)\s+([A-Za-z_$][\w$]*)/.exec(texto);
  if (fn) return { nombre: fn[1]!, esContenedor: false };
  const variable = /\b(?:const|let|var|readonly)\s+([A-Za-z_$][\w$]*)/.exec(texto);
  if (variable) return { nombre: variable[1]!, esContenedor: false };
  const constantePy = /^([A-Z][A-Z0-9_]*)\s*[:=]/.exec(texto);
  if (constantePy) return { nombre: constantePy[1]!, esContenedor: false };
  const metodo = /\b([A-Za-z_$][\w$]*)\s*\(/.exec(texto);
  if (metodo) return { nombre: metodo[1]!, esContenedor: false };
  return null;
}

type HallazgoEsquema =
  | { tipo: "encontrado"; desde: number; hasta: number }
  | { tipo: "ambiguo"; variantes: string[] }
  | { tipo: "no_encontrado" };

/**
 * Fallback unificado sin `Vision` (Go, Rust, Markdown o `ESCUADRON_SIN_VISION=1`):
 * busca coincidencia unica en `lectura.esquema()` y toma como `hasta` la linea
 * anterior a la siguiente entrada de sangria menor o igual (con tope de 120 lineas).
 */
function localizarSimboloPorEsquema(lineas: string[], ruta: string, simbolo: string): HallazgoEsquema {
  const entradas = lectura.esquema(lineas, ruta);
  if (!entradas.length) return { tipo: "no_encontrado" };
  const esMarkdown = /\.(md|markdown|mdx)$/i.test(ruta);
  const buscado = esMarkdown ? simbolo.trim() : simbolo.trim().replace(/\(\)$/, "");
  if (!buscado) return { tipo: "no_encontrado" };

  interface EntradaAnalizada {
    indice: number;
    linea: number;
    sangria: number;
    nombre: string;
    contenedor: string;
  }

  const pila: Array<{ sangria: number; nombre: string }> = [];
  const analizadas: EntradaAnalizada[] = [];
  for (let i = 0; i < entradas.length; i++) {
    const [numLinea, texto] = entradas[i]!;
    const sangria = sangriaDe(lineas[numLinea - 1] ?? "");
    while (pila.length > 0 && pila[pila.length - 1]!.sangria >= sangria) pila.pop();
    const extraido = extraerNombreDeEsquema(texto, esMarkdown);
    if (extraido !== null) {
      const contenedor = pila.map((p) => p.nombre).join(".");
      analizadas.push({ indice: i, linea: numLinea, sangria, nombre: extraido.nombre, contenedor });
      if (extraido.esContenedor) pila.push({ sangria, nombre: extraido.nombre });
    }
  }

  const punto = esMarkdown ? -1 : buscado.lastIndexOf(".");
  const nom = punto < 0 ? buscado : buscado.slice(punto + 1);
  const cont = punto < 0 ? null : buscado.slice(0, punto);

  let coincidencias = analizadas.filter((e) => {
    if (esMarkdown) return e.nombre.toLowerCase() === nom.toLowerCase();
    return (
      e.nombre === nom &&
      (cont === null || e.contenedor === cont || e.contenedor.endsWith(`.${cont}`))
    );
  });

  if (!coincidencias.length && esMarkdown) {
    coincidencias = analizadas.filter((e) => e.nombre.toLowerCase().includes(nom.toLowerCase()));
  }
  if (!coincidencias.length) return { tipo: "no_encontrado" };

  // Agrupa sobrecargas consecutivas del mismo `(contenedor, nombre)`.
  const grupos = new Map<string, EntradaAnalizada[]>();
  for (const c of coincidencias) {
    const clave = `${c.contenedor}|${c.nombre}`;
    const lista = grupos.get(clave) ?? [];
    lista.push(c);
    grupos.set(clave, lista);
  }
  if (grupos.size > 1) {
    const variantes = [...grupos.values()].map((g) => {
      const primero = g[0]!;
      const etiqueta = primero.contenedor ? `${primero.contenedor}.${primero.nombre}` : primero.nombre;
      return `${etiqueta} (linea ${primero.linea})`;
    });
    return { tipo: "ambiguo", variantes };
  }

  const grupo = [...grupos.values()][0]!;
  const primero = grupo[0]!;
  const ultimo = grupo[grupo.length - 1]!;
  const desde = primero.linea;
  let hasta = lineas.length;
  for (let j = ultimo.indice + 1; j < entradas.length; j++) {
    const sigLinea = entradas[j]![0];
    const sigSangria = sangriaDe(lineas[sigLinea - 1] ?? "");
    if (sigSangria <= ultimo.sangria) {
      hasta = sigLinea - 1;
      break;
    }
  }
  while (hasta > desde && !(lineas[hasta - 1] ?? "").trim()) hasta--;
  const hastaTope = Math.min(hasta, desde + TOPE_LINEAS_SIMBOLO_FALLBACK - 1);
  return { tipo: "encontrado", desde, hasta: Math.max(desde, hastaTope) };
}

