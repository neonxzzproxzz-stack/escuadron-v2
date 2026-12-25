/**
 * Leer y buscar dentro de un proyecto. Es donde un agente de codigo gana o
 * pierde: con un presupuesto de pasos, quien lee mal se los gasta buscando en
 * vez de trabajando.
 *
 * Las decisiones que separan esto de un `for` sobre `readdir`, todas con la
 * medida que las justifica (salen del v1 en Python y de su auditoria):
 *
 * 1. **Topes en TRES ejes, no en uno.** Total, por archivo y largo de linea.
 *    Un `.min.js` de 480 KB en UNA linea devolvia 480.037 caracteres --unos
 *    120.000 tokens-- de una sentada. Un tope de lineas no es un tope.
 *
 * 2. **Se ignora la basura, y no es configurable.** Sin la lista, la primera
 *    busqueda en un proyecto de verdad devuelve miles de coincidencias de
 *    dependencias ajenas. Es la diferencia entre una herramienta y un juguete.
 *
 * 3. **Literal por defecto, regex si se pide.** El modelo va a buscar
 *    `saludar(` muchisimas veces, y eso es una regex invalida.
 *
 * 4. **Rutas con barra normal, tambien en Windows.** `web\pagina.html` viaja
 *    por JSON escapado y el modelo lo mangla.
 *
 * 5. **Sin parametro de contexto.** Componer sale mejor: la busqueda da
 *    `app.ts:45` y `leer(desde:40, hasta:55)` ensena los alrededores. Un mando
 *    menos donde equivocarse.
 */

import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, lstatSync, openSync, readSync, closeSync } from "node:fs";
import path from "node:path";
import { Worker } from "node:worker_threads";

import { entornoSinClaves } from "./caja.js";
import { resolverEjecutable } from "./comando.js";

// ── Topes ────────────────────────────────────────────────────────────────────

export const TOPE_LINEAS_LECTURA = 800;
/** Un `.min.js` de 480 KB en 1 linea devolvia 480.037 caracteres de golpe. */
export const TOPE_CARACTERES_LECTURA = 60_000;
/**
 * 2.000 y no menos: en un proyecto real de 24.521 lineas, la mas larga tenia
 * 650 caracteres y solo 3 pasaban de 400. Asi este tope JAMAS toca codigo
 * escrito por una persona -- que importa, porque editar necesita el texto
 * EXACTO y una linea recortada quedaria ineditable.
 */
export const TOPE_LINEA_LECTURA = 2_000;

export const TOPE_ARCHIVO = 2 * 1024 * 1024; // mas que esto es un bundle
export const TOPE_COINCIDENCIAS = 60;
export const TOPE_POR_ARCHIVO = 6;
export const TOPE_LINEA_BUSQUEDA = 200;
export const TOPE_ARCHIVOS = 4_000;
export const TOPE_LISTADO = 250;
export const TOPE_FILAS_ESQUEMA = 120;
export const TOPE_CARACTERES_ESQUEMA = 6_000;
export const TOPE_LINEA_ESQUEMA = 140;

// ── Que no se mira ───────────────────────────────────────────────────────────

export const CARPETAS_IGNORADAS = new Set([
  ".git", ".svn", ".hg",
  "node_modules", "bower_components", "vendor",
  ".venv", "venv", "env", "__pycache__",
  ".mypy_cache", ".pytest_cache", ".ruff_cache", ".tox",
  "dist", "build", "out", "target", ".next", ".nuxt", ".output",
  ".idea", ".vscode", ".gradle",
  "coverage", ".nyc_output",
  // La configuracion de Claude Code y las copias enteras del repo que deja su app
  // en `.claude/worktrees/`. [medido, 31-10, con un `git worktree` de verdad]
  // `buscar` ensenaba primero el archivo de la copia y `ver_codigo` encontraba
  // cada funcion dos veces: el agente podia editar la copia en vez del archivo.
  // Como `.vscode`, solo no se recorre: por su ruta se lee y se edita. Los puntos
  // de retorno no la necesitan: git ve cada copia como otro repositorio y no la
  // toca [medido, el mismo dia: volver a un punto la dejo intacta].
  ".claude",
]);

export const EXTENSIONES_BINARIAS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff",
  ".pdf", ".zip", ".gz", ".bz2", ".xz", ".tar", ".7z", ".rar",
  ".exe", ".dll", ".so", ".dylib", ".bin", ".dat",
  ".pyc", ".pyo", ".class", ".jar", ".wasm",
  ".woff", ".woff2", ".ttf", ".eot", ".otf",
  ".mp3", ".mp4", ".avi", ".mov", ".mkv", ".wav", ".ogg", ".webm",
  ".db", ".sqlite", ".sqlite3", ".mdb",
]);

// ── Secretos ─────────────────────────────────────────────────────────────────

/**
 * Archivos que suelen guardar claves. Lo que salga de aqui va con el VALOR
 * tapado: el nombre de la variable es informacion legitima --el agente tiene
 * que poder ver que hay que configurar-- y el valor viaja en la siguiente
 * llamada al API, donde ya no se recoge.
 *
 * [medido en el v1] Con la carpeta de trabajo en un proyecto con `.env`, leer
 * devolvia las tres claves enteras y buscar las encontraba. Una clave que sale
 * hay que rotarla; no hay otra reparacion.
 *
 * Se decide por el NOMBRE y no por el contenido: adivinar por contenido falla
 * en los dos sentidos --se come un `token = "x"` de un test y se salta una
 * clave sin formato reconocible-- y aqui equivocarse hacia el lado malo cuesta
 * una clave rotada.
 */
const ARCHIVOS_SECRETOS = [
  /^\.env$/i, /^\.env\..+$/i, /\.env$/i,
  /\.(pem|key|p12|pfx|keystore|jks|ppk)$/i,
  /^id_(rsa|dsa|ecdsa|ed25519)$/i,
  /^\.(npmrc|pypirc|netrc|htpasswd)$/i, /^_netrc$/i,
  /^credentials(\.json)?$/i, /^secrets\.json$/i, /\.secrets$/i,
  /^service-account.*\.json$/i,
];

/** Lleva nombre de secreto pero es la plantilla vacia: taparlo no protege nada. */
const SECRETOS_DE_MENTIRA = [/\.(example|sample|template|dist|md)$/i];

export function esSecreto(ruta: string): boolean {
  const nombre = ruta.replace(/\\/g, "/").split("/").pop() ?? "";
  if (SECRETOS_DE_MENTIRA.some((p) => p.test(nombre))) return false;
  return ARCHIVOS_SECRETOS.some((p) => p.test(nombre));
}

/**
 * Deja el nombre de la variable y tapa su valor.
 * `API_KEY=nvapi-abc` -> `API_KEY=<oculto: 10 caracteres>`.
 *
 * Se dice cuantos caracteres tenia porque a veces eso es justo lo que hay que
 * saber: si la variable esta puesta, o esta vacia.
 */
export function ocultar(linea: string): string {
  if (!linea.trim() || linea.trimStart().startsWith("#")) return linea;
  for (const separador of ["=", ":"]) {
    const donde = linea.indexOf(separador);
    if (donde !== -1) {
      const valor = linea.slice(donde + 1).trim();
      if (valor) {
        return `${linea.slice(0, donde)}${separador}<oculto: ${valor.length} caracteres>`;
      }
    }
  }
  return `<oculto: ${linea.trim().length} caracteres>`;
}

// ── Es texto, o no ───────────────────────────────────────────────────────────

/**
 * Por que ese archivo no se puede leer como texto, dicho, o null si si se puede.
 *
 * Devuelve el motivo en texto y no un booleano porque quien pregunta se lo esta
 * devolviendo a un modelo: "no puedo leerlo" le cuesta un paso entero
 * adivinando, y "es un binario" le hace cambiar de herramienta a la primera.
 *
 * Se pregunta ANTES de leer, y por eso solo mira los primeros 8 KB: cargar
 * 3 MB de binario en memoria para luego decidir que no servian es el gasto que
 * se esta evitando. [medido en el v1] un `.png` de 102 KB devolvia 34.074
 * caracteres de mojibake sin ninguna marca.
 */
export function motivoNoTexto(destino: string): string | null {
  if (EXTENSIONES_BINARIAS.has(path.extname(destino).toLowerCase())) {
    return `es un binario por su extension (${path.extname(destino)})`;
  }
  let descriptor: number | undefined;
  try {
    const tamanoArchivo = statSync(destino).size;
    if (tamanoArchivo > TOPE_ARCHIVO) {
      return `es demasiado grande (${(tamanoArchivo / 1024 / 1024).toFixed(1)} MB; ` +
        `el tope son ${Math.floor(TOPE_ARCHIVO / 1024 / 1024)} MB)`;
    }
    descriptor = openSync(destino, "r");
    const cabeza = Buffer.alloc(8192);
    const leidos = readSync(descriptor, cabeza, 0, 8192, 0);
    // Un byte nulo en la cabecera es la senal barata de que no es texto.
    if (cabeza.subarray(0, leidos).includes(0)) return "es binario (tiene bytes nulos dentro)";
  } catch (error) {
    return `no se puede abrir (${(error as Error).message})`;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
  return null;
}

// ── Recorrer ─────────────────────────────────────────────────────────────────

function casa(rutaRelativa: string, patron: string): boolean {
  const nombre = rutaRelativa.split("/").pop() ?? rutaRelativa;
  return glob(patron).test(rutaRelativa) || glob(patron).test(nombre);
}

/** Un glob de andar por casa: `*` y `?`. Suficiente para `*.ts` y `web/*`. */
function glob(patron: string): RegExp {
  const escapado = patron
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^/]*")
    .replace(/\?/g, ".");
  return new RegExp(`^${escapado}$`);
}

/**
 * Los archivos de texto del arbol, saltando la basura. Ordenados.
 *
 * Se ordena a proposito: dos busquedas iguales tienen que devolver lo mismo en
 * el mismo orden, o el modelo cree que el proyecto cambio entre pasos.
 *
 * En un repositorio de git, la lista sale de git, y asi se salta lo que ignora
 * el proyecto, como Claude Code. [medido, 02-11-2026, N=5] Con `logs/` ignorado
 * y 20.000 archivos dentro, el recorrido llenaba `TOPE_ARCHIVOS` con logs sin
 * llegar a `src/`: `buscar` decia "no aparece en 4000 archivos" de una palabra
 * que estaba, y `listar` no ensenaba nada del proyecto. Encima de git siguen
 * valiendo `CARPETAS_IGNORADAS` y los binarios. Sin git, sin repositorio, o si
 * git falla o tarda, el recorrido del disco, sin avisar: es lo de antes.
 *
 * `plazoGitMs` existe para las pruebas: con `Infinity` lo que sale no depende de
 * lo que tarde git en esa maquina, y con 0 git no llega a lanzarse.
 */
export function recorrer(raiz: string, patronArchivo?: string, plazoGitMs = PLAZO_GIT_MS): string[] {
  const encontrados: string[] = [];
  const deGit = listaDeGit(raiz, plazoGitMs);
  if (deGit) desdeLaLista(raiz, deGit, encontrados, patronArchivo);
  else bajar(raiz, raiz, encontrados, patronArchivo);
  return encontrados;
}

function esCarpetaIgnorada(nombre: string): boolean {
  return CARPETAS_IGNORADAS.has(nombre) || nombre.endsWith(".egg-info");
}

/** Apunta un archivo si pasa los filtros. Devuelve false al llegar al tope. */
function apuntar(raiz: string, completa: string, encontrados: string[], patronArchivo?: string): boolean {
  if (EXTENSIONES_BINARIAS.has(path.extname(completa).toLowerCase())) return true;
  const relativa = path.relative(raiz, completa).split(path.sep).join("/");
  if (patronArchivo && !casa(relativa, patronArchivo)) return true;
  encontrados.push(completa);
  return encontrados.length < TOPE_ARCHIVOS;
}

/** El recorrido del disco. Devuelve false al llegar al tope. */
function bajar(raiz: string, carpeta: string, encontrados: string[], patronArchivo?: string): boolean {
  let entradas;
  try {
    entradas = readdirSync(carpeta, { withFileTypes: true });
  } catch {
    return true;
  }
  // Se ordenan las ENTRADAS y no sus nombres: buscar despues cada entrada por
  // su nombre era cuadratico, y una carpeta de 10.000 archivos son cien
  // millones de comparaciones antes de leer una linea.
  entradas.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entrada of entradas) {
    const completa = path.join(carpeta, entrada.name);
    if (entrada.isDirectory()) {
      if (esCarpetaIgnorada(entrada.name)) continue;
      if (!bajar(raiz, completa, encontrados, patronArchivo)) return false;
      continue;
    }
    if (!entrada.isFile()) continue;
    if (!apuntar(raiz, completa, encontrados, patronArchivo)) return false;
  }
  return true;
}

/** Lo que puede tardar git en dar la lista. Pasado, se recorre el disco. */
export const PLAZO_GIT_MS = 3_000;

/**
 * Lo que git ve bajo `carpeta`, relativo a ella: lo del indice, lo nuevo sin
 * anadir y los secretos ignorados. null si no hay git, no es un repositorio, o
 * git falla o tarda.
 *
 * Desde `carpeta` y sin rutas, `ls-files` solo da lo de debajo: una caja en una
 * subcarpeta del repositorio no ve lo de fuera. Sin shell, con plazo y sin
 * claves en el entorno. `core.fsmonitor=false` porque [medido, 02-11-2026] un
 * `core.fsmonitor` en el `.git/config` del proyecto, que puede ser un repo
 * recien bajado, hace que `ls-files --others` CORRA ese programa.
 */
function listaDeGit(carpeta: string, plazoMs: number): string[] | null {
  const git = resolverEjecutable("git");
  if (!git) return null;
  const limite = Date.now() + plazoMs;
  const pedir = (...args: string[]): string[] | null => {
    const quedan = limite - Date.now();
    if (quedan <= 0) return null;
    const hecho = spawnSync(git, ["-c", "core.fsmonitor=false", "ls-files", "-z", ...args], {
      cwd: carpeta,
      env: entornoSinClaves(),
      // Sin plazo (`Infinity`), sin `timeout`: `spawnSync` no lo acepta infinito.
      timeout: Number.isFinite(quedan) ? quedan : undefined,
      windowsHide: true,
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    if (hecho.error || hecho.status !== 0) return null;
    return hecho.stdout.toString("utf8").split("\0").filter(Boolean);
  };
  const vistos = pedir("--cached", "--others", "--exclude-standard");
  if (!vistos) return null;
  // Un `.env` ignorado sale igual, tapado como siempre: el modelo tiene que
  // saber que existe. `--directory` da una carpeta ignorada en una linea, sin
  // abrirla: un secreto dentro de una carpeta ignorada entera no sale.
  const ignorados = pedir("--others", "--ignored", "--exclude-standard", "--directory");
  if (!ignorados) return null;
  return [...vistos, ...ignorados.filter((r) => !r.endsWith("/") && esSecreto(r))];
}

/**
 * Los archivos de la lista de git, en el mismo orden que el recorrido del disco
 * (por tramos, no por la ruta entera: `a-b` va antes que `a/c` en la ruta y
 * despues en el arbol).
 *
 * Lo que ya no esta en el disco no sale: se mira cada uno con `lstat`, que
 * ademas salta los enlaces como el recorrido. Una carpeta en la lista (un
 * submodulo, o un repositorio dentro sin anadir) se recorre del disco. Un
 * archivo del indice puede salir dos veces (un conflicto): se dejan en uno.
 */
function desdeLaLista(raiz: string, lista: string[], encontrados: string[], patronArchivo?: string): void {
  const tramos = [...new Set(lista.map((r) => r.replace(/\/$/, "")))].map((r) => r.split("/"));
  tramos.sort((a, b) => {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] !== b[i]) return a[i]! < b[i]! ? -1 : 1;
    }
    return a.length - b.length;
  });
  for (const partes of tramos) {
    if (partes.slice(0, -1).some(esCarpetaIgnorada)) continue;
    const completa = path.join(raiz, ...partes);
    let datos;
    try {
      datos = lstatSync(completa);
    } catch {
      continue;
    }
    if (datos.isDirectory()) {
      if (esCarpetaIgnorada(partes.at(-1)!)) continue;
      if (!bajar(raiz, completa, encontrados, patronArchivo)) return;
      continue;
    }
    if (!datos.isFile()) continue;
    if (!apuntar(raiz, completa, encontrados, patronArchivo)) return;
  }
}

// ── Buscar ───────────────────────────────────────────────────────────────────

export interface Coincidencia {
  ruta: string;
  linea: number;
  texto: string;
}

export interface Resultado {
  coincidencias: Coincidencia[];
  archivosMirados: number;
  cortado: boolean;
  filtroSinArchivos: boolean;
  arbolRecortado: boolean;
  /** Lineas que la expresion regular no miro por largas. */
  lineasSaltadas: number;
  /** Se paro por tiempo: lo que hay es parcial. */
  cortadoPorTiempo: boolean;
  /** El tope por archivo que se aplico: con un solo archivo mirado, el total. */
  topePorArchivo: number;
}

/**
 * Lo mas largo que se le pasa a una expresion regular, y cuanto puede durar una
 * busqueda.
 *
 * [medido, 12-09-2026] `".*function.*export"` con `regex: true` sobre UNA linea
 * minificada: 10.000 caracteres, 810 ms; 20.000, 3.330 ms; 40.000, 12.361 ms.
 * Cuadratico: una linea de 2 MB, que `TOPE_ARCHIVO` deja pasar, son horas. Y
 * esto es sincrono: el agente entero se queda colgado y ni un Ctrl+C se
 * atiende. En modo literal la misma linea tarda 5 ms, asi que el tope solo
 * aplica a la regex. Una linea de mas de 2.000 caracteres no la escribio una
 * persona (ver `TOPE_LINEA_LECTURA`).
 *
 * Con la linea topada, lo que queda es acumulado --muchas lineas medianas-- y
 * eso lo para el presupuesto. Una regex exponencial como `(a+)+b` sobre una
 * linea corta [medido: 26 caracteres, 5.337 ms] no la para ningun reloj mirado
 * entre lineas: por eso la regex se busca en otro hilo, que se corta entero
 * (ver `buscarEnOtroHilo`).
 */
export const TOPE_LINEA_REGEX = TOPE_LINEA_LECTURA;
export const PRESUPUESTO_BUSQUEDA_MS = 5_000;

function lineasDe(destino: string): string[] | null {
  if (motivoNoTexto(destino) !== null) return null;
  try {
    return readFileSync(destino, "utf8").split(/\r?\n/);
  } catch {
    return null;
  }
}

export async function buscar(
  raiz: string,
  patron: string,
  opciones: {
    en?: string;
    regex?: boolean;
    ignorarMayusculas?: boolean;
    /** Milisegundos antes de parar. Existe para probar el corte; el modelo no lo ve. */
    presupuestoMs?: number;
    /** Lo que puede tardar git en dar la lista (`recorrer`). Para las pruebas; el modelo no lo ve. */
    plazoGitMs?: number;
  } = {},
): Promise<Resultado> {
  if (!patron) throw new Error("El patron esta vacio.");

  const banderas = opciones.ignorarMayusculas ? "gi" : "g";
  const cuerpo = opciones.regex ? patron : patron.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let aguja: RegExp;
  try {
    aguja = new RegExp(cuerpo, banderas);
  } catch (error) {
    throw new Error(
      `Esa expresion regular no es valida: ${(error as Error).message}. ` +
      `Si querias buscar el texto tal cual, quita \`regex\`.`,
    );
  }

  const archivos = recorrer(raiz, opciones.en, opciones.plazoGitMs);
  const resultado: Resultado = {
    coincidencias: [],
    archivosMirados: archivos.length,
    cortado: false,
    filtroSinArchivos: Boolean(opciones.en) && archivos.length === 0,
    arbolRecortado: archivos.length >= TOPE_ARCHIVOS,
    lineasSaltadas: 0,
    cortadoPorTiempo: false,
    // [handoff §3.11, trazas de `firma`] El tope por archivo es para que un archivo no
    // tape a los demas. Con uno solo no hay a quien tapar, y quien acota con `en` a ese
    // archivo quiere ver lo que hay: con 6, no habia forma de ver la septima con `buscar`.
    topePorArchivo: archivos.length === 1 ? TOPE_COINCIDENCIAS : TOPE_POR_ARCHIVO,
  };
  const limite = Date.now() + (opciones.presupuestoMs ?? PRESUPUESTO_BUSQUEDA_MS);

  // La literal se queda en este hilo: escapada, es lineal aunque la linea mida
  // un mega, y un hilo nuevo por busqueda costaria ~0,1 s para nada.
  if (opciones.regex) return buscarEnOtroHilo(raiz, archivos, cuerpo, banderas, limite, resultado);

  for (const destino of archivos) {
    if (Date.now() > limite) {
      resultado.cortadoPorTiempo = true;
      return resultado;
    }
    const lineas = lineasDe(destino);
    if (lineas === null) continue;
    const relativa = path.relative(raiz, destino).split(path.sep).join("/");
    let enEste = 0;

    for (let numero = 1; numero <= lineas.length; numero++) {
      // Cada 256 lineas y no en cada una: mirar el reloj tambien cuesta.
      if ((numero & 255) === 0 && Date.now() > limite) {
        resultado.cortadoPorTiempo = true;
        return resultado;
      }
      aguja.lastIndex = 0;
      if (!aguja.test(lineas[numero - 1]!)) continue;
      anotar(resultado, relativa, numero, lineas[numero - 1]!);

      enEste++;
      // El tope total se mira ANTES que el del archivo: si caen los dos a la
      // vez, mirar primero el del archivo salia del bucle sin marcar `cortado`
      // y el modelo se creia que eso era todo lo que habia.
      if (resultado.coincidencias.length >= TOPE_COINCIDENCIAS) {
        resultado.cortado = true;
        return resultado;
      }
      if (enEste >= resultado.topePorArchivo) break;
    }
  }

  return resultado;
}

/** Una coincidencia, lista para el modelo: tapada si sale de un secreto, y recortada. */
function anotar(resultado: Resultado, ruta: string, linea: number, cruda: string): void {
  // Se tapa ANTES de recortar: recortar primero podria dejar media clave a la
  // vista, que es media clave de mas.
  let texto = cruda.trim();
  if (esSecreto(ruta)) texto = ocultar(texto);
  if (texto.length > TOPE_LINEA_BUSQUEDA) texto = texto.slice(0, TOPE_LINEA_BUSQUEDA) + " …";
  resultado.coincidencias.push({ ruta, linea, texto });
}

type MensajeDelBuscador =
  | { tipo: "archivo"; relativa: string; coincidencias: Array<{ linea: number; texto: string }>; saltadas: number }
  | { tipo: "fin" };

/**
 * El hilo que busca con regex. Va como TEXTO por lo mismo que el guard de
 * Python en `jaula.ts`: asi no depende de donde este el archivo compilado, y
 * corre igual desde `dist/` que desde las pruebas, que leen el fuente.
 *
 * Solo busca y cuenta. Tapar secretos y recortar se hace al volver, en
 * `anotar`, con el mismo codigo que la busqueda literal: dos sitios que tapan
 * son dos sitios donde olvidarse de tapar.
 */
const BUSCADOR = `
const { parentPort, workerData } = require("node:worker_threads");
const { readFileSync } = require("node:fs");
const { archivos, cuerpo, banderas, topeLinea, topeTotal, topePorArchivo } = workerData;
const aguja = new RegExp(cuerpo, banderas);
let total = 0;
for (const { destino, relativa } of archivos) {
  let lineas;
  try {
    lineas = readFileSync(destino, "utf8").split(/\\r?\\n/);
  } catch {
    parentPort.postMessage({ tipo: "archivo", relativa, coincidencias: [], saltadas: 0 });
    continue;
  }
  const coincidencias = [];
  let saltadas = 0;
  for (let numero = 1; numero <= lineas.length; numero++) {
    const linea = lineas[numero - 1];
    if (linea.length > topeLinea) {
      saltadas++;
      continue;
    }
    aguja.lastIndex = 0;
    if (!aguja.test(linea)) continue;
    coincidencias.push({ linea: numero, texto: linea });
    total++;
    if (total >= topeTotal || coincidencias.length >= topePorArchivo) break;
  }
  parentPort.postMessage({ tipo: "archivo", relativa, coincidencias, saltadas });
  if (total >= topeTotal) break;
}
parentPort.postMessage({ tipo: "fin" });
`;

/**
 * La busqueda con regex, en otro hilo que se corta ENTERO al acabarse el tiempo.
 *
 * [medido, 14-09-2026, Node v24.15.0] `worker.terminate()` corta `(a+)+b` a
 * mitad de su vuelta atras en 8-18 ms, y arrancar el hilo cuesta 90-170 ms. En
 * el mismo hilo no habia forma: el reloj solo se puede mirar entre lineas, y
 * una sola linea de 40 caracteres no acaba nunca. Lo que llego antes del corte
 * se devuelve, marcado como parcial.
 */
function buscarEnOtroHilo(
  raiz: string,
  archivos: string[],
  cuerpo: string,
  banderas: string,
  limite: number,
  resultado: Resultado,
): Promise<Resultado> {
  const deTexto = archivos
    .filter((destino) => motivoNoTexto(destino) === null)
    .map((destino) => ({ destino, relativa: path.relative(raiz, destino).split(path.sep).join("/") }));
  if (Date.now() > limite) {
    resultado.cortadoPorTiempo = true;
    return Promise.resolve(resultado);
  }

  return new Promise((listo, fallo) => {
    const hilo = new Worker(BUSCADOR, {
      eval: true,
      workerData: {
        archivos: deTexto,
        cuerpo,
        banderas,
        topeLinea: TOPE_LINEA_REGEX,
        topeTotal: TOPE_COINCIDENCIAS,
        topePorArchivo: resultado.topePorArchivo,
      },
    });
    let cerrado = false;
    const cerrar = (): void => {
      cerrado = true;
      clearTimeout(reloj);
      void hilo.terminate();
      listo(resultado);
    };
    const reloj = setTimeout(() => {
      if (cerrado) return;
      resultado.cortadoPorTiempo = true;
      cerrar();
    }, Math.max(0, limite - Date.now()));

    hilo.on("message", (mensaje: MensajeDelBuscador) => {
      if (cerrado) return;
      if (mensaje.tipo === "fin") return cerrar();
      resultado.lineasSaltadas += mensaje.saltadas;
      for (const c of mensaje.coincidencias) {
        anotar(resultado, mensaje.relativa, c.linea, c.texto);
        if (resultado.coincidencias.length >= TOPE_COINCIDENCIAS) {
          resultado.cortado = true;
          return cerrar();
        }
      }
    });
    hilo.on("error", (error) => {
      if (cerrado) return;
      cerrado = true;
      clearTimeout(reloj);
      fallo(error);
    });
    // Un hilo que se va sin decir "fin" ni fallar dejaria un resultado a medias
    // que parece completo. Se dice.
    hilo.on("exit", () => {
      if (cerrado) return;
      cerrado = true;
      clearTimeout(reloj);
      fallo(new Error("La busqueda con regex se paro sin terminar. Prueba a buscar el texto literal, sin `regex`."));
    });
  });
}

function plural(cuantos: number, singular: string, muchos: string): string {
  return `${cuantos} ${cuantos === 1 ? singular : muchos}`;
}

const EXTENSIONES_CON_VISION = new Set([
  ".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".py", ".pyi",
]);
const IDENTIFICADOR_SIMBOLO = /^[A-Za-z_$][A-Za-z0-9_$]{1,}$/;

/** El texto que se le devuelve al modelo, con diagnostico si no hay nada. */
export async function formatear(
  resultado: Resultado,
  patron: string,
  raiz: string,
  // `plazoGitMs`, el de la busqueda: sin nada, repite la busqueda para dar pistas.
  opciones: { en?: string; ignorarMayusculas?: boolean; plazoGitMs?: number; sugerirVerCodigo?: boolean } = {},
): Promise<string> {
  if (!resultado.coincidencias.length) return await porQueNoHayNada(resultado, patron, raiz, opciones);

  const porArchivo = new Map<string, Coincidencia[]>();
  for (const c of resultado.coincidencias) {
    if (!porArchivo.has(c.ruta)) porArchivo.set(c.ruta, []);
    porArchivo.get(c.ruta)!.push(c);
  }

  const partes = [
    `"${patron}": ${plural(resultado.coincidencias.length, "coincidencia", "coincidencias")}` +
    ` en ${plural(porArchivo.size, "archivo", "archivos")}`,
  ];
  const unSolo = resultado.topePorArchivo >= TOPE_COINCIDENCIAS;
  let coincidenciasConVision = 0;
  let archivoRecortado = false;
  for (const [ruta, lineas] of porArchivo) {
    if (EXTENSIONES_CON_VISION.has(path.extname(ruta).toLowerCase())) {
      coincidenciasConVision += lineas.length;
    }
    partes.push(`\n${ruta}`);
    for (const c of lineas) partes.push(`${String(c.linea).padStart(6)}  ${c.texto}`);
    // Con la ruta tal cual: es lo que hay que poner en `en` (relativa, o absoluta si es de
    // fuera), y `en` toma los corchetes como texto. Sin decirlo, repetia la busqueda.
    if (!unSolo && lineas.length >= TOPE_POR_ARCHIVO) {
      archivoRecortado = true;
      partes.push(`       (solo las primeras ${TOPE_POR_ARCHIVO} de este archivo; para verlas todas, \`buscar\` con \`en\`: "${ruta}")`);
    }
  }
  if (resultado.cortado && unSolo) {
    // Ya esta acotado a un archivo: «acota con `en`» seria un paso para nada.
    const ultima = resultado.coincidencias.at(-1)!.linea;
    partes.push(
      `\nCortado en ${TOPE_COINCIDENCIAS} coincidencias; la ultima, en la linea ${ultima}. Lo que sigue: ` +
      `\`leer_archivo\` con desde=${ultima + 1}, o busca algo mas concreto.`,
    );
  } else if (resultado.cortado) {
    partes.push(
      `\nCortado en ${TOPE_COINCIDENCIAS} coincidencias. Acota con \`en\` ` +
      `(ej: "*.ts") o busca algo mas concreto.`,
    );
  }
  const noMirado = loQueNoSeMiro(resultado);
  if (noMirado) partes.push(`\n${noMirado}`);
  if (
    opciones.sugerirVerCodigo === true &&
    IDENTIFICADOR_SIMBOLO.test(patron) &&
    coincidenciasConVision > 0 &&
    (resultado.cortado || archivoRecortado || coincidenciasConVision >= 4)
  ) {
    partes.push(
      `\nPista: para ver TODAS las referencias reales de \`${patron}\` (incluidos alias y llamadas indirectas, sin comentarios), ` +
      `usa \`ver_codigo\` con \`que: "referencias", simbolo: "${patron}"\`.`,
    );
  }
  return partes.join("\n");
}

/**
 * Lo que la busqueda NO miro, dicho. Sin esto, un "no aparece" despues de
 * saltarse justo la linea donde estaba es una mentira que el modelo se cree.
 */
function loQueNoSeMiro(resultado: Resultado): string {
  const avisos: string[] = [];
  if (resultado.arbolRecortado) {
    avisos.push(
      `Se miraron solo los primeros ${TOPE_ARCHIVOS} archivos (el tope): esto es PARCIAL, ` +
      `lo que hubiera en los demas no se miro. Acota con \`en\` (ej: "src/*").`,
    );
  }
  if (resultado.cortadoPorTiempo) {
    avisos.push(
      `La busqueda se paro por tiempo (${PRESUPUESTO_BUSQUEDA_MS / 1000} s) antes de mirarlo todo: ` +
      `esto es PARCIAL. Acota con \`en\` (ej: "src/*") o busca el texto literal, sin \`regex\`.`,
    );
  }
  if (resultado.lineasSaltadas) {
    avisos.push(
      `${resultado.lineasSaltadas} linea(s) de mas de ${TOPE_LINEA_REGEX} caracteres (minificadas o ` +
      `generadas) no se miraron con la regex: con lineas asi una regex puede tardar horas. Si lo ` +
      `que buscas puede estar ahi, buscalo literal, sin \`regex\`.`,
    );
  }
  return avisos.join("\n");
}

/** Sin esto, un cero le cuesta al modelo un paso entero adivinando. */
async function porQueNoHayNada(
  resultado: Resultado,
  patron: string,
  raiz: string,
  opciones: { en?: string; ignorarMayusculas?: boolean; plazoGitMs?: number },
): Promise<string> {
  if (resultado.filtroSinArchivos) {
    return `Ningun archivo casa con \`en: "${opciones.en}"\`, asi que no se miro nada. ` +
      `Prueba con \`listar\` para ver que hay.`;
  }
  if (resultado.archivosMirados === 0) return "No hay archivos de texto donde buscar.";
  // Parada por tiempo, un "no aparece" mentiria: no se sabe. Y repetir la
  // busqueda para buscar pistas costaria otro presupuesto entero.
  if (resultado.cortadoPorTiempo) {
    return `"${patron}": ninguna coincidencia en lo que dio tiempo a mirar.\n${loQueNoSeMiro(resultado)}`;
  }

  const donde = opciones.en ? ` (en ${opciones.en})` : "";
  // En el tope, "no aparece en 4000 archivos" se lee como que no esta.
  const cuantos = resultado.arbolRecortado
    ? `los primeros ${resultado.archivosMirados} archivos`
    : plural(resultado.archivosMirados, "archivo", "archivos");
  const noMirado = loQueNoSeMiro(resultado);
  const base = `"${patron}" no aparece en ${cuantos}${donde}.` + (noMirado ? `\n${noMirado}` : "");

  // El fallo mas comun despues de escribirlo mal: la caja de las mayusculas.
  if (!opciones.ignorarMayusculas) {
    const otra = await buscar(raiz, patron, { ...opciones, ignorarMayusculas: true });
    if (otra.coincidencias.length) {
      const ejemplos = [...new Set(otra.coincidencias.slice(0, 3).map((c) => c.ruta))].join(", ");
      return `${base}\nPero SI aparece ${otra.coincidencias.length} veces ignorando ` +
        `mayusculas y minusculas (${ejemplos}). Repite con \`ignorarMayusculas: true\`.`;
    }
  }
  if (opciones.en) {
    const sinFiltro = await buscar(raiz, patron, {
      ignorarMayusculas: opciones.ignorarMayusculas,
      plazoGitMs: opciones.plazoGitMs,
    });
    if (sinFiltro.coincidencias.length) {
      const ejemplos = [...new Set(sinFiltro.coincidencias.slice(0, 3).map((c) => c.ruta))].join(", ");
      return `${base}\nFuera de ese filtro si aparece: ${ejemplos}. Quita \`en\` o amplialo.`;
    }
  }
  // Tras el tope, sugerir que se llama de otra forma lo da por buscado: falta acotar.
  if (resultado.arbolRecortado) return base;
  return base + "\nPuede que se llame de otra forma; prueba con un trozo mas corto.";
}

/**
 * Las rutas de los archivos bajo `carpeta`, relativas a `raiz`.
 *
 * Lista plana y no arbol dibujado a proposito: el modelo tiene que poder
 * copiar una ruta tal cual y pasarsela a `leer`. Un arbol con sangrias le
 * obliga a reconstruir la ruta juntando trozos, y ahi se equivoca.
 */
export function arbol(
  raiz: string,
  carpeta: string,
  patron?: string,
  absolutas = false,
  plazoGitMs = PLAZO_GIT_MS,
): string {
  const archivos = recorrer(carpeta, patron, plazoGitMs);
  if (!archivos.length) {
    return patron ? `Ningun archivo casa con "${patron}".` : "(vacia, o solo tiene carpetas ignoradas)";
  }
  // `absolutas`, para una carpeta de fuera de la de trabajo: relativas saldrian con `../..`.
  const rutas = archivos.map((a) => (absolutas ? a : path.relative(raiz, a)).split(path.sep).join("/"));
  // En el tope, "4000 archivos" se lee como que son todos: puede haber mas.
  const recortado = archivos.length >= TOPE_ARCHIVOS;
  let cabecera = recortado ? `Al menos ${TOPE_ARCHIVOS} archivos` : plural(rutas.length, "archivo", "archivos");
  if (patron) cabecera += ` que ${rutas.length === 1 ? "casa" : "casan"} con "${patron}"`;
  if (recortado) cabecera += ` (se paro en el tope: los demas no se miraron)`;

  if (rutas.length > TOPE_LISTADO) {
    const cuantos = recortado
      ? `${rutas.length - TOPE_LISTADO} mas, sin contar los que quedaron tras el tope`
      : `${rutas.length - TOPE_LISTADO} mas`;
    const cola = `\n... y ${cuantos}. Acota con \`carpeta\` ` +
      `o con \`patron\` (ej: "*.ts").`;
    return `${cabecera}:\n${rutas.slice(0, TOPE_LISTADO).join("\n")}${cola}`;
  }
  return `${cabecera}:\n${rutas.join("\n")}`;
}

// ── Esquema: el esqueleto de un archivo ──────────────────────────────────────

/**
 * Lo que cuenta como "definicion". No es un parser --eso costaria una
 * dependencia por lenguaje-- sino patrones que aciertan en lo que hay en un
 * proyecto de verdad.
 *
 * Por que existe: [medido en el v1] el esquema de un archivo de 2.028 lineas
 * son 4.396 caracteres frente a los 115.914 de leerlo entero. 26 veces menos
 * para saber donde esta todo, y sin gastar tres pasos en llegar al final.
 *
 * Acertar lo suficiente basta porque el esquema NO se usa para editar: se usa
 * para saber a que linea ir, y ahi vuelve a mandar `leer` con su rango.
 *
 * *Que lo haria cambiar:* `web-tree-sitter` es UNA dependencia wasm que parsea
 * 40+ lenguajes de verdad. Cuando entre, esto se sustituye y ademas se abre
 * `leer(ruta, {simbolo})` -- la funcion entera sin leer el archivo, que es lo
 * que separa leer bien de leer mucho.
 */
const DEF_PYTHON = /^(\s*)(class\s+\w+|(async\s+)?def\s+\w+|[A-Z][A-Z0-9_]*\s*[:=])/;
const DEF_MARKDOWN = /^#{1,6}\s+\S/;
const DEF_LLAVES = new RegExp(
  "^\\s*(?:export\\s+)?(?:default\\s+)?(" +
  "(?:async\\s+)?function\\s*\\*?\\s*\\w*" +
  "|(?:(?:public|private|protected|internal|static|final|abstract|sealed|readonly)\\s+)*(?:class|interface|enum|struct|record(?:\\s+(?:struct|class))?)\\s+\\w+" +
  "|(?:type|trait|impl|namespace|module)\\s+\\w+" +
  "|pub(?:\\([^)]+\\))?\\s+(?:struct|enum|trait|type)\\s+\\w+" +
  "|(?:pub(?:\\([^)]+\\))?\\s+)?(?:(?:async|unsafe)\\s+)?fn\\s+\\w+" +
  "|func\\s+(?:\\([^)]+\\)\\s+)?\\w+" +
  "|(?:const|let|var)\\s+\\w+\\s*[:=]\\s*(?:async\\s*)?(?:\\(|function|<|[\\w$]+\\s*=>)" +
  "|(?:public|private|protected|internal|static|final|abstract)[\\w\\s<>,\\[\\]]*\\s\\w+\\s*\\(" +
  ")",
);
/** Constantes de modulo en MAYUSCULAS (sin sangria, para no recoger locales dentro de funciones). */
const CONST_NIVEL_SUPERIOR = /^(?:export\s+)?(?:const|readonly)\s+[A-Z][A-Z0-9_]+\s*(?::[^=]+)?=/;
/** Definiciones C++ fuera de clase (`Clase::metodo(`), solo en extensiones C/C++ para no capturar llamadas `Foo::new()` de Rust. */
const EXT_CPP = new Set([".cpp", ".cc", ".cxx", ".hpp", ".hh", ".hxx", ".h", ".c", ".ipp", ".tpp"]);
const DEF_CPP_METODO =
  /^\s*(?!(?:return|if|else|while|for|switch|throw|delete|case|co_return|co_yield)\b)(?:[\w:<>,*&]+\s+)*[*&]*(?:[A-Za-z_]\w*(?:<[^>]+>)?::)+~?[A-Za-z_]\w*\s*\(/;

export interface FilaDeEsquema {
  /** Linea de inicio (para saber hasta que linea llego el indice al recortar). */
  desde: number;
  /** Etiqueta izquierda ya construida: "   42" o "    11-13". */
  margen: string;
  /** Sangria estructural (ej. "  " para metodos en AST Python; "" en regex). */
  sangria?: string;
  /** Texto de la declaracion (sin recortar; `formatearEsquema` aplica `TOPE_LINEA_ESQUEMA`). */
  texto: string;
}

export interface ResultadoEsquemaFormateado {
  texto: string;
  vacio: boolean;
  recortado: boolean;
  mostradas: number;
  total: number;
}

/**
 * Formatea y acota el esquema de un archivo en los tres ejes (filas, caracteres
 * totales y largo de linea). Una sola fuente de verdad compartida entre el esquema
 * por patrones y el esquema AST de Python.
 */
export function formatearEsquema(
  filas: readonly FilaDeEsquema[],
  opciones: {
    ruta: string;
    totalLineas: number;
    etiqueta: "esquema" | "esquema AST";
    pistaRango: string;
    nota?: string;
    topeFilas?: number;
    topeCaracteres?: number;
    topeLinea?: number;
  },
): ResultadoEsquemaFormateado {
  const nota = opciones.nota ?? "";
  if (filas.length === 0) {
    return {
      texto:
        `${opciones.ruta}: ${opciones.totalLineas} lineas, y no se le ve estructura que resumir ` +
        `(no hay clases ni funciones reconocibles). Leelo con \`leer_archivo\` normal, ` +
        `o busca dentro con \`buscar\`.${nota}`,
      vacio: true,
      recortado: false,
      mostradas: 0,
      total: 0,
    };
  }

  const topeFilas = opciones.topeFilas ?? TOPE_FILAS_ESQUEMA;
  const topeCaracteres = opciones.topeCaracteres ?? TOPE_CARACTERES_ESQUEMA;
  const topeLinea = opciones.topeLinea ?? TOPE_LINEA_ESQUEMA;
  const cuerpo: string[] = [];
  let gastado = 0;

  for (const fila of filas) {
    const texto = fila.texto.length > topeLinea
      ? `${fila.texto.slice(0, topeLinea)} …`
      : fila.texto;
    const sangria = fila.sangria ?? "";
    const linea = `${fila.margen}|${sangria}${texto}`;
    if (cuerpo.length > 0 && (cuerpo.length >= topeFilas || gastado + linea.length + 1 > topeCaracteres)) {
      break;
    }
    cuerpo.push(linea);
    gastado += linea.length + 1;
  }

  const mostradas = cuerpo.length;
  const recortado = mostradas < filas.length;
  const sufijoAst = opciones.etiqueta === "esquema AST" ? " (desde-hasta)" : "";
  const cabecera = recortado
    ? `${opciones.ruta}: ${opciones.etiqueta}, ${mostradas} de ${filas.length} definicion(es) (archivo de ${opciones.totalLineas} lineas)${sufijoAst}.`
    : `${opciones.ruta}: ${opciones.etiqueta}, ${filas.length} definicion(es) de ${opciones.totalLineas} lineas${sufijoAst}.`;

  let colaRecorte = "";
  if (recortado) {
    const ultimaLinea = filas[mostradas - 1]!.desde;
    const faltan = filas.length - mostradas;
    colaRecorte =
      `\n... y ${faltan} definicion(es) mas (mostradas ${mostradas} de ${filas.length}, hasta la linea ${ultimaLinea} de ${opciones.totalLineas}).\n` +
      `Para localizar un simbolo concreto usa \`buscar\` con \`en: "${opciones.ruta}"\`, o \`leer_archivo\` con \`desde: ${ultimaLinea + 1}\`.`;
  }

  return {
    texto:
      `${cabecera}\n${cuerpo.join("\n")}${colaRecorte}${nota}\n\n` +
      `Esto es el indice, no el codigo. Para ver una parte, ` +
      `\`leer_archivo\` con \`desde\` y \`hasta\` ${opciones.pistaRango}.`,
    vacio: false,
    recortado,
    mostradas,
    total: filas.length,
  };
}

export function esquema(lineas: string[], ruta: string): Array<[number, string]> {
  const extension = path.extname(ruta).toLowerCase();
  const patron =
    extension === ".py" || extension === ".pyi" ? DEF_PYTHON
    : extension === ".md" || extension === ".markdown" ? DEF_MARKDOWN
    : DEF_LLAVES;

  const encontradas: Array<[number, string]> = [];
  for (let numero = 1; numero <= lineas.length; numero++) {
    const linea = lineas[numero - 1]!;
    if (linea.length > TOPE_LINEA_BUSQUEDA * 4) continue; // minificada: no declara nada legible
    const coincide = patron === DEF_LLAVES
      ? patron.test(linea) ||
        CONST_NIVEL_SUPERIOR.test(linea) ||
        (EXT_CPP.has(extension) && DEF_CPP_METODO.test(linea) && !/;\s*(?:\/\/.*)?$/.test(linea))
      : patron.test(linea);
    if (coincide) encontradas.push([numero, linea.trimEnd()]);
  }
  return encontradas;
}
