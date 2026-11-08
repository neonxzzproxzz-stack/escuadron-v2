/**
 * La salida entera de lo que corre `correr`, en un archivo de la carpeta de datos
 * de escuadron, nunca del proyecto (paso A del plan de `correr`, 07-11).
 *
 * Al modelo le llegan 6.000 caracteres de cada linea (`TOPE_SALIDA_COMANDO`),
 * recortados por el medio. Lo de en medio se perdia, y el esquema le aconsejaba
 * `npm install > log.txt 2>&1 &`, que deja logs en el proyecto de la persona. Como
 * el Bash de Claude Code («Timeout and output limits»), ahora lo que no cabe se
 * guarda entero y el resultado empieza por la ruta:
 *
 *   - **El archivo se crea solo al pasar de 6.000**: hasta ahi se guarda en
 *     memoria. Lo de segundo plano (con `&`, o por el plazo desde el paso B) lo
 *     tiene desde que arranca: se va a mirar despues, y hasta entonces no se sabe
 *     cuanto imprimira.
 *   - **Un mismo escritor para todo**, con dos topes (los de Claude Code): el
 *     archivo deja de crecer a 64 MiB, y lo que pase de 5 GB de salida se mata. Sin
 *     ellos, un bucle con un `console.log` en segundo plano llenaba el disco de un
 *     equipo de 4 GB; la memoria ya la sujetaba `Tuberia`.
 *   - **Solo se leen las de ESTA conversacion** (`propia`), con `leer_archivo` y
 *     nada mas: escribir, editar, mover, borrar y `>` siguen pasando por `resolver`,
 *     que las deja fuera. Una lista de rutas exactas y no la carpeta: la de otra
 *     conversacion abierta a la vez (la app y la CLI, el banco) es de otra.
 *   - **Se borran** al empezar otra conversacion (`olvidar`) y al cerrar el
 *     proceso; las de un proceso que murio sin cerrar, la proxima vez que se crea
 *     una (`barrerHuerfanas`). Sin eso se acumulaban.
 */

import { randomBytes } from "node:crypto";
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, rmSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Hasta donde crece el archivo. Lo de despues se pierde, salvo el final, que sigue en el resultado. */
export const TOPE_ARCHIVO_DE_SALIDA = 64 * 1024 * 1024;
/** Lo que se deja imprimir a una linea o a un trabajo antes de matarlo: eso ya no es una salida que leer. */
export const TOPE_SALIDA_PARA_MATAR = 5 * 1024 * 1024 * 1024;

/** Donde viven las salidas en esta maquina: con los hilos y los puntos, fuera de cualquier proyecto. */
export function carpetaDeSalidas(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "salidas");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "salidas");
}

export interface OpcionesDeSalidas {
  /** Donde crear la carpeta de esta sesion. Por defecto, `carpetaDeSalidas()`; las pruebas, una suya. */
  carpeta?: string;
  /** Bytes a los que el archivo deja de crecer. Existe para probarlo sin escribir 64 MiB. */
  archivo?: number;
  /** Bytes de salida tras los que se mata lo que la imprime. Lo mismo, sin 5 GB. */
  matar?: number;
}

/** Un tamano para decirselo a alguien: «64 MiB», «5 GiB». */
export function enUnidades(bytes: number): string {
  const unidades: Array<[number, string]> = [[1024 ** 3, "GiB"], [1024 ** 2, "MiB"], [1024, "KiB"]];
  for (const [tamano, nombre] of unidades) {
    if (bytes >= tamano) return `${Number((bytes / tamano).toFixed(1)).toLocaleString("es")} ${nombre}`;
  }
  return `${bytes} bytes`;
}

/** Windows no distingue mayusculas en las rutas: el modelo puede copiarla con otras. */
const clave = (ruta: string): string => (process.platform === "win32" ? ruta.toLowerCase() : ruta);

/** Como se le ensena una ruta al modelo: con `/` tambien en Windows, que el shell de `correr` no se come. */
export function rutaParaElModelo(ruta: string): string {
  return ruta.split(path.sep).join("/");
}

function sigueVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: existe, pero es de otro usuario.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Las carpetas de procesos que ya no existen: murieron sin pasar por su `exit` (un
 * aborto nativo, un corte de luz). Por el pid de su nombre: una de otro proceso vivo
 * (la app y la CLI a la vez) no se toca. Lo que no se deje borrar, se queda.
 */
function barrerHuerfanas(base: string): void {
  let nombres: string[];
  try {
    nombres = readdirSync(base);
  } catch {
    return;
  }
  for (const nombre of nombres) {
    const pid = Number(/^(\d+)-[0-9a-f]+$/.exec(nombre)?.[1]);
    if (!pid || pid === process.pid || sigueVivo(pid)) continue;
    try {
      rmSync(path.join(base, nombre), { recursive: true, force: true });
    } catch {
      // tomada por algo: otra vez sera
    }
  }
}

/** Las que tienen carpeta abierta en este proceso: se borran al salir. */
const abiertas = new Set<Salidas>();
process.on("exit", () => {
  for (const salidas of abiertas) salidas.borrarTodo();
});

/** Los saltos de linea de unos bytes, sin pasarlos otra vez a texto: un `\n` en UTF-8 es siempre el byte 10. */
function saltosEn(bytes: Buffer): number {
  let saltos = 0;
  for (let i = bytes.indexOf(10); i !== -1; i = bytes.indexOf(10, i + 1)) saltos++;
  return saltos;
}

/**
 * Lo que imprime una linea o un trabajo, entero: en memoria hasta `enMemoria`
 * caracteres y, desde ahi, en su archivo. Recibe las dos salidas juntas, en el
 * orden en que llegan, como se verian en una terminal.
 */
export class ArchivoDeSalida {
  /** Donde esta, cuando ya existe. */
  ruta: string | null = null;
  /** Si se paro en el tope del archivo: lo de despues no esta en el. */
  lleno = false;
  /** Si no se pudo crear o escribir, por que. La linea sigue: guardarla no puede tumbar el comando. */
  fallo: string | null = null;
  /** Si paso del tope de matar: ya se llamo a `alPasarse`. */
  pasado = false;
  private bytes = 0;
  private escritos = 0;
  private pendiente = "";
  private fd: number | null = null;
  private cerrado = false;
  private saltos = 0;

  constructor(
    private readonly dueno: Salidas,
    private readonly topes: { enMemoria: number; archivo: number; matar: number },
    private readonly alPasarse: () => void,
  ) {}

  /**
   * Lineas que hay en el archivo, contadas como `leer_archivo` (los saltos mas uno: el
   * salto final abre otra, vacia), para pedir un trozo con `desde`. Contaba como un
   * editor, y la ruta decia «2000 lineas» de un archivo del que `leer_archivo` decia
   * «de 2001» [visto al revisar A y B, 07-11]. El aviso del tope tambien cuenta: esta en
   * el archivo.
   */
  get lineas(): number {
    return this.saltos + 1;
  }

  anadir(texto: string): void {
    if (!texto || this.cerrado) return;
    this.bytes += Buffer.byteLength(texto);
    if (!this.pasado && this.bytes > this.topes.matar) {
      this.pasado = true;
      this.alPasarse();
    }
    if (this.ruta === null) {
      if (this.fallo) return;
      this.pendiente += texto;
      if (this.pendiente.length > this.topes.enMemoria) this.crear();
      return;
    }
    this.escribir(texto);
  }

  /** El archivo, ya, con lo que haya hasta ahora. Lo llaman lo de segundo plano y una linea que no cupo. */
  crear(): void {
    if (this.ruta !== null || this.fallo || this.cerrado) return;
    try {
      const ruta = this.dueno.nueva(this);
      // `wx`: si ya hubiera algo con ese nombre, no se escribe encima.
      this.fd = openSync(ruta, "wx");
      this.ruta = ruta;
    } catch (error) {
      this.fallo = (error as Error).message;
      this.pendiente = "";
      return;
    }
    const pendiente = this.pendiente;
    this.pendiente = "";
    this.escribir(pendiente);
  }

  /** Ya no llega nada: se suelta el archivo. Lo que llegue despues se ignora. */
  cerrar(): void {
    this.cerrado = true;
    this.pendiente = "";
    if (this.fd === null) return;
    try {
      closeSync(this.fd);
    } catch {
      // ya cerrado
    }
    this.fd = null;
  }

  private escribir(texto: string): void {
    if (this.fd === null || this.lleno || !texto) return;
    let trozo = Buffer.from(texto, "utf8");
    const cabe = this.topes.archivo - this.escritos;
    if (trozo.length > cabe) {
      // Sin partir un caracter: se retrocede hasta el principio de uno.
      let corte = Math.max(0, cabe);
      while (corte > 0 && (trozo[corte]! & 0xc0) === 0x80) corte--;
      trozo = trozo.subarray(0, corte);
      this.lleno = true;
    }
    try {
      if (trozo.length) writeSync(this.fd, trozo);
      this.escritos += trozo.length;
      this.saltos += saltosEn(trozo);
      if (this.lleno) {
        const aviso = Buffer.from(`\n[escuadron: el archivo se paro aqui, en ${enUnidades(this.topes.archivo)}; ` +
          "el programa siguio imprimiendo]\n", "utf8");
        writeSync(this.fd, aviso);
        this.saltos += saltosEn(aviso);
        closeSync(this.fd);
        this.fd = null;
      }
    } catch (error) {
      this.fallo = (error as Error).message;
      try {
        closeSync(this.fd!);
      } catch {
        // ya cerrado
      }
      this.fd = null;
    }
  }
}

/**
 * Las salidas de una conversacion: su carpeta (`<pid>-<azar>`, creada al hacer
 * falta), los archivos que se le dieron y nada mas.
 */
export class Salidas {
  private carpeta: string | null = null;
  private numero = 0;
  private readonly propias = new Map<string, ArchivoDeSalida>();
  private readonly base: string;
  private readonly archivo: number;
  private readonly matar: number;

  constructor(opciones: OpcionesDeSalidas = {}, private readonly enMemoria: number) {
    this.base = path.resolve(opciones.carpeta ?? carpetaDeSalidas());
    this.archivo = opciones.archivo ?? TOPE_ARCHIVO_DE_SALIDA;
    this.matar = opciones.matar ?? TOPE_SALIDA_PARA_MATAR;
  }

  /** Lo que pasa de esto, en un archivo: se dice en el resultado. */
  get topeDelArchivo(): number {
    return this.archivo;
  }

  get topeParaMatar(): number {
    return this.matar;
  }

  /** Un escritor nuevo. `alPasarse` se llama una vez, si pasa del tope de matar. */
  escritor(alPasarse: () => void): ArchivoDeSalida {
    return new ArchivoDeSalida(this, { enMemoria: this.enMemoria, archivo: this.archivo, matar: this.matar }, alPasarse);
  }

  /** Una ruta nueva para `escritor`, ya apuntada como suya. Crea la carpeta la primera vez. */
  nueva(escritor: ArchivoDeSalida): string {
    if (this.carpeta === null || !existsSync(this.carpeta)) {
      mkdirSync(this.base, { recursive: true });
      barrerHuerfanas(this.base);
      const carpeta = path.join(this.base, `${process.pid}-${randomBytes(4).toString("hex")}`);
      mkdirSync(carpeta);
      this.carpeta = carpeta;
      abiertas.add(this);
    }
    const ruta = path.join(this.carpeta, `${++this.numero}.txt`);
    this.propias.set(clave(ruta), escritor);
    return ruta;
  }

  /**
   * La ruta de disco si `ruta` es una salida de esta conversacion; si no, null. Solo
   * absoluta (es como se le da) y un archivo de verdad, no un enlace puesto en su sitio.
   */
  propia(ruta: string): string | null {
    if (!path.isAbsolute(ruta)) return null;
    const destino = path.resolve(ruta);
    if (!this.propias.has(clave(destino))) return null;
    try {
      return lstatSync(destino).isFile() ? destino : null;
    } catch {
      return null;
    }
  }

  /** Si `ruta` cae en la carpeta de salidas, sea de quien sea: para decir por que no se lee. */
  esDeLaCarpeta(ruta: string): boolean {
    if (!path.isAbsolute(ruta)) return false;
    const relativa = path.relative(clave(this.base), clave(path.resolve(ruta)));
    return relativa !== "" && !relativa.startsWith("..") && !path.isAbsolute(relativa);
  }

  /** Otra conversacion: se sueltan y se borran las de esta, que la nueva no conoce. */
  olvidar(): void {
    for (const [, escritor] of this.propias) {
      escritor.cerrar();
      if (escritor.ruta) {
        try {
          rmSync(escritor.ruta, { force: true });
        } catch {
          // tomada: se ira con la carpeta al salir
        }
      }
    }
    this.propias.clear();
  }

  /** Al salir del proceso: todo, carpeta incluida. */
  borrarTodo(): void {
    this.olvidar();
    if (this.carpeta) {
      try {
        rmSync(this.carpeta, { recursive: true, force: true });
      } catch {
        // la barrera la quitara otro dia
      }
    }
    abiertas.delete(this);
  }
}
