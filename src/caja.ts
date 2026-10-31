/**
 * La caja: las RUTAS que el agente toca viven aqui dentro. Nada fuera.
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

import { spawn, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import {
  existsSync, mkdirSync, readFileSync, writeFileSync, renameSync,
  rmSync, statSync, readdirSync, realpathSync,
} from "node:fs";
import path from "node:path";

import * as edicion from "./edicion.js";
import * as lectura from "./lectura.js";
import type { Fallo } from "./vision/lenguaje.js";
import { Vision, visionApagada, type OpcionesDeVision, type QueVer } from "./vision/vision.js";
import {
  comoLanzar, nombreDelPrograma, partirComando, recortarPorElMedio, resolverEjecutable,
} from "./comando.js";
import { MARCA, banderaQueApaga, entornoDeJaula } from "./jaula.js";

export const TOPE_SALIDA_COMANDO = 6_000;
export const ESPERA_COMANDO = 120_000; // ms

/**
 * Lo que se GUARDA de cada tuberia mientras el programa corre: medio mega de
 * cabeza y medio de cola que rueda. Al modelo le llegan 6.000 caracteres; lo
 * demas solo existe para no reventar la memoria. Un bucle infinito con un
 * `console.log` dentro escribe cientos de megas en los 120 s de espera, y lo
 * que tumbaria es el agente, no el programa.
 */
const TOPE_GUARDADO = 1024 * 1024;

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
const VARIABLES_CON_CLAVES = /KEY|TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE/i;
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
 * Solo estos programas. Lista blanca, no lista negra: lo que no esta, no corre.
 * Una lista negra es una lista de lo que se te ocurrio.
 *
 * `mkdir`, `mv`, `rm` y `del` NO estan a proposito, aunque el agente necesite
 * mover y borrar: un comando recibe sus rutas ya montadas y se salta
 * `resolver`, asi que `rm ..\..\importante.txt` saldria de la caja por la
 * puerta de al lado. Mover y borrar son herramientas.
 */
export const PERMITIDOS = new Set([
  "node", "npm", "npx", "tsc", "vitest",
  "python", "python3", "py", "pytest", "pip",
  "git", "ls", "dir", "cat", "echo", "where", "which",
]);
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
  /** Lo mismo para el analizador de `ver_codigo`. */
  vision?: OpcionesDeVision;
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

const noSeTocaUnSecreto = (ruta: string): string =>
  `ERROR: ${ruta} guarda claves que no has visto (te llegan tapadas), asi que no lo borras ni ` +
  `lo mueves: si hay que hacerlo, diselo al usuario en tu resumen.`;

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

export class Caja {
  readonly raiz: string;
  /** La raiz con los enlaces resueltos, para compararla con rutas reales. */
  private readonly raizReal: string;
  readonly tocados = new Set<string>();
  /** Se crea al primer uso: quien no mire el codigo no paga el analizador. */
  private vision: Vision | null = null;
  private readonly opcionesDeVision: OpcionesDeVision;
  private readonly esperaComando: number;

  /**
   * Lo que el agente ha visto en esta sesion, y QUE PARTE.
   *
   * Guarda tramos y no un simple "visto" porque antes guardaba lo segundo y se
   * colaba el caso peor: [medido en el v1] leidas 1 de 5.000 lineas,
   * `escribirArchivo` se llevo el archivo entero --de 163.892 caracteres a
   * 10-- sin protestar. Ver una linea no es haber visto el archivo.
   */
  readonly leidos = new Map<string, Tramo[]>();

  constructor(raiz: string, opciones: OpcionesDeCaja = {}) {
    this.raiz = path.resolve(raiz);
    mkdirSync(this.raiz, { recursive: true });
    this.raizReal = realpathSync.native(this.raiz);
    this.esperaComando = opciones.esperaComando ?? ESPERA_COMANDO;
    this.opcionesDeVision = opciones.vision ?? {};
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
      throw new Error(
        `Windows no admite el caracter \`${visto}\` en un nombre de archivo (\`${ruta}\`): usa otro nombre. ` +
          `Tampoco valen < > : " | ? * ni los caracteres de control.`,
      );
    }
    const destino = path.resolve(this.raiz, ruta);
    if (!dentroDe(this.raiz, destino) || !dentroDe(this.raizReal, rutaReal(destino))) {
      throw new Error(`'${ruta}' queda fuera de ${this.raiz}`);
    }
    return destino;
  }

  /**
   * El nombre intocable que hay en la ruta, si lo hay.
   *
   * Se mira la ruta ENTERA, no solo el ultimo tramo: borrar `.git/HEAD` rompe
   * el repositorio igual de bien que borrar `.git`.
   */
  private protegido(destino: string): string | null {
    if (destino === this.raiz) return null;
    for (const parte of path.relative(this.raiz, destino).split(path.sep)) {
      if (INTOCABLES.has(parte)) return parte;
    }
    return null;
  }

  listaTocados(): string[] {
    return [...this.tocados]
      .sort()
      .map((p) => path.relative(this.raiz, p).split(path.sep).join("/"));
  }

  private apuntarLeido(destino: string, desde: number, hasta: number): void {
    const tramos = this.leidos.get(destino) ?? [];
    tramos.push([desde, hasta]);
    this.leidos.set(destino, tramos);
  }

  /**
   * Si los tramos vistos cubren el archivo de la primera linea a la ultima.
   *
   * Se cuenta contra el archivo COMO ESTA AHORA, no como estaba al leerlo.
   * Sale gratis una propiedad que no se busco: si algo lo hizo crecer por
   * fuera --un `correr` suyo, el usuario-- deja de estar visto entero, que es
   * exactamente lo que hay que hacer con un archivo que ya no es el que se
   * miro.
   */
  private vistoEntero(destino: string): boolean {
    const tramos = this.leidos.get(destino);
    if (!tramos) return false;
    let total: number;
    try {
      total = readFileSync(destino, "utf8").split(/\r?\n/).length;
    } catch {
      return false;
    }
    let alcance = 0;
    for (const [desde, hasta] of [...tramos].sort((a, b) => a[0] - b[0])) {
      if (desde > alcance + 1) return false; // hay un hueco sin ver
      alcance = Math.max(alcance, hasta);
    }
    return alcance >= total;
  }

  private olvidar(ido: string): void {
    for (const guardado of [...this.leidos.keys()]) {
      if (guardado === ido || guardado.startsWith(ido + path.sep)) this.leidos.delete(guardado);
    }
  }

  // ── leer ───────────────────────────────────────────────────────────────────

  leerArchivo(
    ruta: string,
    opciones: { desde?: number; hasta?: number; esquema?: boolean } = {},
  ): string {
    const destino = this.resolver(ruta);
    if (!existsSync(destino) || !statSync(destino).isFile()) return `ERROR: no existe ${ruta}`;

    // Se pregunta ANTES de leer, y por eso solo mira los primeros 8 KB: cargar
    // 3 MB de binario en memoria para luego decidir que no servian es el gasto
    // que se esta evitando.
    const motivo = lectura.motivoNoTexto(destino);
    if (motivo) {
      return `ERROR: no puedo leer ${ruta}: ${motivo}. Si buscas algo dentro, usa ` +
        `\`buscar\`; para ver que hay al lado, \`listar\`.`;
    }

    let lineas = readFileSync(destino, "utf8").split(/\r?\n/);
    const total = lineas.length;

    // Un `.env` en la carpeta de trabajo no es un archivo mas: lo que salga de
    // aqui viaja en la siguiente llamada al API, y una clave que sale no se
    // recoge, se rota. Se tapa el valor y se deja el nombre.
    const secreto = lectura.esSecreto(ruta);
    if (secreto) lineas = lineas.map(lectura.ocultar);

    if (opciones.esquema) return this.esqueleto(ruta, lineas);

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
      const indice = this.esqueleto(ruta, lineas);
      // Si no tiene estructura --un log, un CSV-- el indice no sirve de nada y
      // devolverlo seria cambiar un gasto por una llamada inutil. Se cae al
      // contenido, que es lo que habia antes.
      if (!indice.includes("no se le ve estructura")) {
        return (
          `${ruta} son ${total} lineas: no cabe en una llamada, asi que esto es su ` +
          `INDICE, no su contenido. Ve directo a lo que te interese con \`desde\` y ` +
          `\`hasta\` alrededor de su linea; si de verdad lo quieres entero, empieza ` +
          `por \`desde: 1\`.\n\n${indice}`
        );
      }
    }

    const arranque = Math.max(1, opciones.desde ?? 1);
    if (arranque > total) return `ERROR: ${ruta} tiene ${total} lineas; pediste desde la ${arranque}.`;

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
    if (!secreto) this.apuntarLeido(destino, arranque, ultima);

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

    return `${avisoSecreto}${ruta}: lineas ${arranque}-${ultima} de ${total}\n` +
      cuerpo.join("\n") + cola;
  }

  /**
   * El indice del archivo: que declara y en que linea.
   *
   * NO marca el archivo como leido, y eso no es un descuido. Ver los nombres
   * de las funciones no es haber visto el codigo: si esto abriera la puerta de
   * `editarArchivo`, el agente editaria de memoria un archivo del que solo
   * conoce el indice, que es justo lo que `leidos` impide.
   */
  private esqueleto(ruta: string, lineas: string[]): string {
    const filas = lectura.esquema(lineas, ruta);
    if (!filas.length) {
      return `${ruta}: ${lineas.length} lineas, y no se le ve estructura que resumir ` +
        `(no hay clases ni funciones reconocibles). Leelo con \`leer_archivo\` normal, ` +
        `o busca dentro con \`buscar\`.`;
    }
    const cuerpo = filas.map(([numero, texto]) => `${String(numero).padStart(5)}|${texto}`);
    return `${ruta}: esquema, ${filas.length} definicion(es) de ${lineas.length} lineas.\n` +
      `${cuerpo.join("\n")}\n\nEsto es el indice, no el codigo. Para ver una parte, ` +
      `\`leer_archivo\` con \`desde\` y \`hasta\` alrededor de su linea.`;
  }

  // ── escribir y editar ──────────────────────────────────────────────────────

  escribirArchivo(ruta: string, contenido: string): string {
    const destino = this.resolver(ruta);
    if (existsSync(destino) && !this.vistoEntero(destino)) {
      const cuantas = readFileSync(destino, "utf8").split(/\r?\n/).length;
      const visto = this.leidos.has(destino) ? "solo has visto una parte" : "no lo has leido";
      return `ERROR: ${ruta} ya existe (${cuantas} lineas) y ${visto} en esta sesion. ` +
        `Para cambiar un trozo usa editar_archivo, que es lo normal y no necesita esto; ` +
        `si de verdad quieres reemplazarlo entero, leelo entero antes con leer_archivo ` +
        `(por tramos vale: desde=1, luego desde=801, y asi).`;
    }
    mkdirSync(path.dirname(destino), { recursive: true });
    // Se escribe a un temporal y se reemplaza: un corte a mitad deja el
    // original entero en vez de truncado.
    const temporal = `${destino}.escribiendo`;
    writeFileSync(temporal, contenido, "utf8");
    renameSync(temporal, destino);

    this.tocados.add(destino);
    // Lo acaba de escribir: sabe que hay dentro, entero y sin huecos.
    this.leidos.set(destino, [[1, Math.max(1, contenido.split("\n").length)]]);
    return `Escrito ${ruta} (${contenido.length} caracteres)`;
  }

  editarArchivo(ruta: string, ediciones: edicion.Edicion[]): string {
    const destino = this.resolver(ruta);
    if (!existsSync(destino) || !statSync(destino).isFile()) {
      return `ERROR: no existe ${ruta}. Para crearlo desde cero usa escribir_archivo.`;
    }
    if (!this.leidos.has(destino)) {
      return `ERROR: no has leido ${ruta} en esta sesion. Leelo primero con leer_archivo: ` +
        `editar de memoria cambia lo que no era.`;
    }

    let archivo: edicion.Archivo;
    let cambio: { contenido: string; veces: number[] };
    try {
      archivo = edicion.cargar(destino);
      cambio = edicion.aplicar(archivo, ediciones);
      edicion.guardar(destino, archivo, cambio.contenido);
    } catch (error) {
      if (error instanceof edicion.EdicionImposible) return `ERROR: ${error.message}`;
      throw error;
    }

    this.tocados.add(destino);
    const total = cambio.veces.reduce((a, b) => a + b, 0);
    const aviso = archivo.mezclabaSaltos
      ? `\nAviso: el archivo mezclaba finales de linea; ahora son todos ` +
        `${archivo.eol === "\r\n" ? "CRLF" : "LF"}.`
      : "";
    return `Editado ${ruta}: ${total} sustitucion(es) en ${cambio.veces.length} ` +
      `edicion(es).${aviso}\n${edicion.resumen(archivo.contenido, cambio.contenido)}`;
  }

  // ── mover y borrar ─────────────────────────────────────────────────────────

  /**
   * Renombra o mueve. NUNCA sobrescribe: si el destino existe, no hace nada.
   *
   * Sobrescribir en silencio es la version de "reemplazar la primera
   * coincidencia" para archivos enteros: nadie se entera hasta mucho despues,
   * cuando ya no se puede atribuir el dano a este paso.
   */
  mover(origen: string, destino: string): string {
    const fuente = this.resolver(origen);
    const meta = this.resolver(destino);

    if (fuente === this.raiz || meta === this.raiz) {
      return "ERROR: la carpeta de trabajo no se mueve ni se reemplaza.";
    }
    for (const [ruta, nombre] of [[origen, this.protegido(fuente)], [destino, this.protegido(meta)]] as const) {
      if (nombre) {
        return `ERROR: '${nombre}' no se toca (${ruta}): es el control de versiones, ` +
          `el unico deshacer que hay si algo sale mal.`;
      }
    }
    if (!existsSync(fuente)) {
      return `ERROR: no existe ${origen}. Mira que hay con listar antes de moverlo.`;
    }
    // Un archivo de claves no lo ha visto (le llega tapado), y lo que mas suele
    // ignorar el `.gitignore` es justo eso: moverlo es perderlo de vista.
    if (statSync(fuente).isFile() && lectura.esSecreto(origen)) return noSeTocaUnSecreto(origen);
    if (existsSync(meta)) {
      return `ERROR: ${destino} ya existe y no lo piso. Elige otro nombre, o borralo ` +
        `antes con borrar si de verdad quieres reemplazarlo.`;
    }
    if (statSync(fuente).isDirectory() && dentroDe(fuente, meta)) {
      return `ERROR: ${destino} esta dentro de ${origen}; una carpeta no se puede mover ` +
        `dentro de si misma.`;
    }

    mkdirSync(path.dirname(meta), { recursive: true });
    renameSync(fuente, meta);

    // La marca de leido viaja con el archivo: si no viajara, el agente que
    // acaba de leer y mover se comeria un "no lo has leido" en la edicion
    // siguiente -- un paso perdido por contabilidad nuestra, no por error suyo.
    for (const [guardado, tramos] of [...this.leidos]) {
      if (guardado === fuente) {
        this.leidos.delete(guardado);
        this.leidos.set(meta, tramos);
      } else if (guardado.startsWith(fuente + path.sep)) {
        this.leidos.delete(guardado);
        this.leidos.set(path.join(meta, path.relative(fuente, guardado)), tramos);
      }
    }
    this.tocados.add(fuente);
    this.tocados.add(meta);
    return `Movido ${origen} -> ${destino}.`;
  }

  /** Borra un archivo, o una carpeta si esta vacia. No hay papelera. */
  borrar(ruta: string, recursivo = false): string {
    const destino = this.resolver(ruta);

    if (destino === this.raiz) {
      return "ERROR: la carpeta de trabajo entera no se borra. Borra lo de dentro, uno a uno.";
    }
    const nombre = this.protegido(destino);
    if (nombre) {
      return `ERROR: '${nombre}' no se toca: es el control de versiones, el unico ` +
        `deshacer que hay si algo sale mal.`;
    }
    if (!existsSync(destino)) {
      return `ERROR: no existe ${ruta}. Mira que hay con listar antes de borrar.`;
    }

    if (statSync(destino).isDirectory()) {
      const dentro = this.archivosDe(destino);
      if (dentro.length && !recursivo) {
        // Se dicen los nombres: con ellos puede ver que se llevaria por delante
        // y decidir, en vez de reintentar a ciegas con el flag.
        const muestra = dentro.slice(0, 5).map((p) => path.relative(destino, p).split(path.sep).join("/"));
        return `ERROR: ${ruta} no esta vacia: ${dentro.length} archivo(s) dentro ` +
          `(${muestra.join(", ")}${dentro.length > 5 ? ", ..." : ""}). Si de verdad quieres ` +
          `borrarla con todo lo que hay, vuelve a llamar con recursivo=true.`;
      }
      rmSync(destino, { recursive: true, force: true });
      this.olvidar(destino);
      this.tocados.add(destino);
      return `Borrada la carpeta ${ruta} con ${dentro.length} archivo(s) dentro.`;
    }

    // Lo que no ha visto no lo borra: le llega tapado, y un `.env` perdido son
    // claves que hay que volver a pedir.
    if (lectura.esSecreto(ruta)) return noSeTocaUnSecreto(ruta);

    rmSync(destino);
    this.olvidar(destino);
    this.tocados.add(destino);
    return `Borrado ${ruta}.`;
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
  ): Promise<string> {
    try {
      const resultado = await lectura.buscar(this.raiz, patron, opciones);
      return await lectura.formatear(resultado, patron, this.raiz, opciones);
    } catch (error) {
      return `ERROR: ${(error as Error).message}`;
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
  ): Promise<string> {
    const ruta = peticion.ruta === undefined ? undefined : this.resolver(peticion.ruta);
    this.vision ??= new Vision(this.raiz, this.opcionesDeVision);
    return this.vision.pedir({ que: peticion.que, simbolo: peticion.simbolo, ruta }, corte);
  }

  /**
   * Los errores de un archivo, como datos, para mirarlos tras editarlo
   * (`Vision.erroresDe`). La ruta pasa por `resolver`, como en `verCodigo`.
   */
  erroresDe(ruta: string, corte?: AbortSignal): Promise<Fallo[] | null> {
    const destino = this.resolver(ruta);
    this.vision ??= new Vision(this.raiz, this.opcionesDeVision);
    return this.vision.erroresDe(destino, corte);
  }

  /** Suelta el analizador ya, sin esperar a que se cierre solo. */
  cerrarVision(): void {
    this.vision?.cerrar();
  }

  /** Si el analizador esta abierto: lo que gasta memoria. */
  get visionAbierta(): boolean {
    return this.vision?.abierta === true;
  }

  listar(carpeta = ".", patron?: string): string {
    const destino = this.resolver(carpeta);
    if (!existsSync(destino) || !statSync(destino).isDirectory()) {
      return `ERROR: no es una carpeta: ${carpeta}`;
    }
    return lectura.arbol(this.raiz, destino, patron);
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
      if (actual === this.raiz) break;
      const arriba = path.dirname(actual);
      if (arriba === actual) break;      // llego a la raiz del disco: se para
      actual = arriba;
    }
    return carpetas;
  }

  /**
   * Ejecuta UN programa de la lista blanca, SIN shell y dentro de la caja.
   *
   * `shell: false` no es negociable y es la trampa numero uno de Node: con
   * `exec("python x.js")` la orden pasa por un shell, y entonces la lista
   * blanca se salta con un `;` o un `&&` -- `python x.js && rm -rf ..`. Con
   * `spawn` y un array de argumentos, eso no existe.
   *
   * `carpeta` existe porque NO hay `cd`: sin esto, un proyecto con su
   * `frontend/` aparte no se puede ni instalar. Pasa por `resolver` como
   * cualquier otra ruta.
   *
   * Es asincrona, y no por gusto: con `spawnSync` el hilo se quedaba parado
   * hasta dos minutos --ni un trozo de texto en pantalla, ni un Ctrl+C
   * atendido-- y, al cortar, solo moria el hijo. Ver `lanzar`.
   */
  async correr(comando: string, carpeta?: string, senal?: AbortSignal): Promise<string> {
    const donde = carpeta ? this.resolver(carpeta) : this.raiz;
    if (!existsSync(donde) || !statSync(donde).isDirectory()) {
      return `ERROR: '${carpeta}' no es una carpeta de la caja. Usa \`listar\` para ver las que hay.`;
    }

    let partes: string[];
    try {
      partes = partirComando(comando);
    } catch (error) {
      return `ERROR: no pude interpretar el comando: ${(error as Error).message}`;
    }
    if (!partes.length) return "ERROR: comando vacio";

    const ejecutable = nombreDelPrograma(partes[0]!);
    if (!PERMITIDOS.has(ejecutable)) {
      return `ERROR: '${ejecutable}' no esta permitido. Solo: ${[...PERMITIDOS].sort().join(", ")}`;
    }

    const resuelto = resolverEjecutable(partes[0]!, this.binesDelProyecto(donde), donde);
    if (!resuelto) {
      const pista = ejecutable === "tsc" ? pistaDelCompilador() : "";
      return `ERROR: '${ejecutable}' esta permitido pero no esta instalado en esta maquina.${pista}`;
    }
    // Un `.cmd`/`.bat` no se lanza sin shell en Windows, y meter un shell aqui
    // abriria la puerta que `shell: false` cierra. Pero detras de esos shims
    // hay un `.js` que `node` lanza directamente: eso es lo que se hace.
    const lanzamiento = comoLanzar(resuelto);
    if (!lanzamiento) {
      return `ERROR: '${ejecutable}' en esta maquina es un ${path.extname(resuelto)} y no ` +
        `encuentro el .js que hay detras, asi que no puedo lanzarlo sin un shell -- y con ` +
        `shell la lista blanca se saltaria con un \`&&\`. Prueba con \`node\` directamente.`;
    }

    // El codigo que el modelo acaba de escribir se corre METIDO en la caja; las
    // herramientas del proyecto (`npm`, `tsc`, `vitest`... que llegan aqui como
    // un `.js` en `previos`) no. Ver `banderasDeCaja`.
    const enCaja = ejecutable === "node" && !lanzamiento.previos.length;
    if (enCaja) {
      // Si no, `node --allow-fs-write=* -e ...` abre la caja desde dentro: las
      // banderas se suman a las nuestras.
      const suyas = partes.slice(1).filter((a) => a === "--permission" || a.startsWith("--allow-"));
      if (suyas.length) {
        return `ERROR: ${suyas.join(", ")} no se puede pasar: los permisos de node los pone la ` +
          `caja, y escribir fuera de ${this.raiz} no esta en tu mano. Si el trabajo lo necesita, ` +
          `diselo al usuario.`;
      }
    }

    // Python no trae jaula del runtime, asi que la suya se inyecta por el
    // entorno (`src/jaula.ts`). Misma linea que con node: se contiene el codigo
    // que el modelo acaba de escribir, no las herramientas (`pip`, `pytest`).
    const enJaula = PYTHON.has(ejecutable) && !lanzamiento.previos.length;
    if (enJaula) {
      // El equivalente de las `--allow-*` de node: estas banderas apagan el
      // guard antes de que llegue a instalarse.
      const apaga = banderaQueApaga(partes.slice(1));
      if (apaga) {
        return `ERROR: ${apaga} no se puede pasar: apaga la caja de python --sin \`site\` no se ` +
          `carga el guard--, y escribir fuera de ${this.raiz} no esta en tu mano. Si el trabajo ` +
          `lo necesita, diselo al usuario.`;
      }
    }

    const banderas = enCaja ? banderasDeCaja(this.raiz) : [];
    let entorno = entornoSinClaves();
    if (enCaja) {
      // [medido, 13-09-2026] Con `NODE_OPTIONS=--allow-fs-write=*` en el entorno
      // del usuario, el hijo lo heredaba y escribia fuera con codigo 0: la caja
      // quedaba apagada y nadie se enteraba. El modelo no puede poner esa
      // variable, pero el usuario a veces la tiene puesta.
      delete entorno["NODE_OPTIONS"];
    }
    // Si el temporal del guard no se puede escribir se corre SIN jaula, y se
    // dice abajo en vez de fingirla.
    let sinJaula = false;
    if (enJaula) {
      const conJaula = entornoDeJaula(this.raiz, entorno);
      if (conJaula) entorno = conJaula;
      else sinJaula = true;
    }

    const hecho = await lanzar(
      lanzamiento.programa,
      enCaja
        ? [...banderas, ...partes.slice(1)]
        : [...lanzamiento.previos, ...partes.slice(1)],
      donde,
      this.esperaComando,
      entorno,
      senal,
    );
    if (hecho.error) return `ERROR al ejecutar: ${hecho.error.message}`;

    const salida = recortarPorElMedio(
      hecho.stdout + (hecho.stderr ? `\n--- stderr ---\n${hecho.stderr}` : ""),
      TOPE_SALIDA_COMANDO,
    ).trim();
    // Donde corrio va en la salida y no solo en la peticion: un comando que se
    // ejecuta en la carpeta equivocada da un error que no se entiende sin ver
    // el sitio.
    const sitio = donde === this.raiz ? "" : `en ${carpeta}/ -- `;
    if (hecho.interrumpido) {
      // Lo lee el modelo en el turno siguiente: tiene que saber que no fallo el
      // programa, que lo paro la persona, y que lo que arranco ya no esta vivo.
      return `ERROR: ${sitio}el usuario interrumpio el turno y el comando se corto, con todo lo ` +
        `que habia arrancado. Lo que alcanzo a imprimir:\n${salida || "(nada)"}`;
    }
    if (hecho.cortado) {
      // Lo que alcanzo a imprimir va detras: "escuchando en el puerto 3000" es
      // justo lo que dice que el servidor SI arrancaba.
      return `ERROR: ${sitio}el comando paso de ${this.esperaComando / 1000}s y se corto, con ` +
        `todo lo que habia arrancado. Si es un servidor o un modo "watch", no acaba nunca y ` +
        `aqui no se puede dejar corriendo: para comprobarlo, escribe un guion que lo arranque, ` +
        `lo pruebe y termine. Lo que alcanzo a imprimir:\n${salida || "(nada)"}`;
    }
    const codigo = hecho.codigo ?? `ninguno (lo termino la senal ${hecho.senal ?? "?"})`;
    // Un error es un paso perdido: Node dice "use --allow-fs-write" y el guard
    // de python lanza un PermissionError, pero el modelo no puede pasar banderas
    // ni sabe que hay un hook. Se le traduce a lo que si puede hacer.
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
    // Lo que baja `npx` cuando no hay compilador no es el compilador, y su error no
    // dice que hacer. Con el compilador en el proyecto, un fallo son sus errores.
    const sinCompilador = ejecutable === "npx" && hecho.codigo !== 0 && pideElCompilador(partes.slice(1)) &&
      !resolverEjecutable("tsc", this.binesDelProyecto(donde), donde);
    return `${sitio}codigo de salida: ${codigo}\n${salida || "(sin salida)"}${porLaCaja}` +
      (sinCompilador ? pistaDelCompilador() : "");
  }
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

// ── lanzar un programa sin dejar cabos sueltos ────────────────────────────────

interface Terminado {
  codigo: number | null;
  senal: string | null;
  stdout: string;
  stderr: string;
  /** Se paso del plazo. */
  cortado: boolean;
  /** Lo corto la persona (la senal), no el plazo. */
  interrumpido: boolean;
  error?: Error;
}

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
export function banderasDeCaja(raiz: string, versionNode = process.versions.node): string[] {
  // [VERIFICADO en la documentacion de Node, 13-09-2026] `--permission` es
  // estable desde **v23.5.0 y v22.13.0**; antes se llamaba
  // `--experimental-permission`. Pasarselo a un Node mas viejo no deja la caja
  // floja: hace que TODO comando `node` del agente falle con "bad option", que
  // es peor. Por debajo de ese suelo no hay caja, y `correr` lo dice en el
  // resultado en vez de fingirla.
  const [mayor = 0, menor = 0] = versionNode.split(".").map(Number);
  const hayPermisos = mayor > 22 || (mayor === 22 && menor >= 13);
  if (!hayPermisos) return [];
  return ["--permission", "--allow-fs-read=*", `--allow-fs-write=${raiz}`];
}

/**
 * Lo que `correr` tiene arrancado ahora mismo. Si el agente se cierra a mitad
 * --un Ctrl+C, un `process.exit`-- se lleva por delante sus arboles: en POSIX
 * cada uno vive en su propio grupo (`detached`) y el Ctrl+C de la terminal no
 * le llega.
 */
const vivos = new Set<ChildProcess>();
process.on("exit", () => {
  for (const hijo of vivos) matarArbol(hijo);
});

function lanzar(
  programa: string,
  args: string[],
  cwd: string,
  espera: number,
  entorno: NodeJS.ProcessEnv,
  corte?: AbortSignal,
): Promise<Terminado> {
  return new Promise((listo) => {
    const stdout = new Tuberia();
    const stderr = new Tuberia();
    let cortado = false;
    let interrumpido = false;
    let acabado = false;
    let reloj: NodeJS.Timeout | undefined;
    let gracia: NodeJS.Timeout | undefined;
    let alCortar: (() => void) | undefined;

    const acabar = (codigo: number | null, senal: string | null, error?: Error): void => {
      if (acabado) return;
      acabado = true;
      clearTimeout(reloj);
      clearTimeout(gracia);
      if (alCortar) corte?.removeEventListener("abort", alCortar);
      listo({
        codigo, senal, stdout: stdout.texto, stderr: stderr.texto, cortado, interrumpido,
        ...(error ? { error } : {}),
      });
    };

    // Cortado antes de empezar: no se arranca nada que haya que matar despues.
    if (corte?.aborted) {
      interrumpido = true;
      acabar(null, null);
      return;
    }

    let hijo: ChildProcess;
    try {
      hijo = spawn(programa, args, {
        cwd,
        shell: false,
        windowsHide: true,
        // Sin entrada: un `input()` recibe fin de archivo y falla en el acto,
        // en vez de quedarse esperando a un teclado que no hay.
        stdio: ["ignore", "pipe", "pipe"],
        env: entorno,
        detached: process.platform !== "win32",
      });
    } catch (error) {
      acabar(null, null, error as Error);
      return;
    }

    vivos.add(hijo);
    hijo.once("close", () => vivos.delete(hijo));

    /** Si algo sigue sujetando las tuberias, no se espera por el. */
    const soltar = (codigo: number | null, senal: string | null, ms: number): void => {
      gracia ??= setTimeout(() => {
        hijo.stdout?.destroy();
        hijo.stderr?.destroy();
        vivos.delete(hijo);
        acabar(codigo, senal);
      }, ms);
    };

    hijo.stdout?.setEncoding("utf8").on("data", (t: string) => stdout.anadir(t));
    hijo.stderr?.setEncoding("utf8").on("data", (t: string) => stderr.anadir(t));
    hijo.on("error", (error) => acabar(null, null, error));
    // `close` y no `exit`: `exit` llega antes de vaciar las tuberias, y se
    // perderia el final de la salida -- justo donde esta el error.
    hijo.on("close", (codigo, senal) => acabar(codigo, senal));
    // Pero si el programa ya salio y algo que dejo detras sigue con la tuberia
    // abierta, se le dan dos segundos para vaciarla y se cierra.
    hijo.on("exit", (codigo, senal) => soltar(codigo, senal, 2_000));

    reloj = setTimeout(() => {
      cortado = true;
      matarArbol(hijo);
      soltar(null, "SIGKILL", 5_000);
    }, espera);

    // El Ctrl+C del chat: lo mismo que el plazo, pero ya. Sin esto el turno se
    // quedaba hasta dos minutos esperando a un programa que nadie queria.
    alCortar = () => {
      interrumpido = true;
      matarArbol(hijo);
      soltar(null, "SIGKILL", 5_000);
    };
    corte?.addEventListener("abort", alCortar, { once: true });
  });
}
