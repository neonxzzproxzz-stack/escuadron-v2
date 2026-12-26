/**
 * Lo que un lenguaje le da a `ver_codigo`: DATOS, no texto para el modelo.
 *
 * Cada lenguaje sabe leer su codigo (el compilador de TypeScript en un hilo, el
 * `ast` de Python en su interprete), y nada mas. Lo que se le dice al modelo
 * --los topes, la ambiguedad que se rechaza, los parecidos, que se mira y que
 * no-- vive en `vision.ts`, una sola vez. Asi un lenguaje nuevo es lo que sabe
 * leer, no otra copia de las reglas, y un proyecto con dos lenguajes junta sus
 * datos antes de escribir una linea.
 */

export interface Declaracion {
  /** Absoluta, con `/`. */
  archivo: string;
  nombre: string;
  /** Donde esta: `Clase`, `Clase.metodo`, o "" en lo alto del archivo. */
  contenedor: string;
  /** funcion, clase, metodo, propiedad, variable, interfaz, tipo, enum, modulo. */
  clase: string;
  desde: number;
  hasta: number;
  /** Su primera linea, recortada: lo que el modelo reconoce. */
  cabecera: string;
  /** Por donde la vuelve a encontrar SU lenguaje para buscarle los usos. Nadie mas lo lee. */
  pos: number;
}

export interface Uso {
  archivo: string;
  linea: number;
  texto: string;
  esDefinicion: boolean;
}

export interface Fallo {
  archivo: string;
  linea: number;
  /** `TS2345`, `SyntaxError`...: lo que el modelo puede buscar. */
  codigo: string;
  texto: string;
}

export interface Leidas {
  declaraciones: Declaracion[];
  /**
   * Los archivos que no se pudieron leer, y por que. Python no lee un archivo con
   * un error de sintaxis; sin decirlo, lo que declara pareceria no existir.
   */
  rotos: Fallo[];
}

/**
 * Un fallo que se le dice al modelo tal cual, detras de `ERROR:`: el plazo, la
 * memoria, un Python que no esta. Cortar NO es esto: cortar lanza un `Error`
 * normal y sube, como todo lo que espera (`CLAUDE.md`, la señal).
 */
export class FalloDeVision extends Error {}

export interface ImportResuelto {
  /** Archivo destino absoluto (con `/`) dentro del proyecto donde se define el simbolo importado. */
  archivo: string;
  /** Nombre real del simbolo en el archivo destino (tras resolver alias y re-exports). */
  simbolo: string;
}

export interface ErroresConAlcance {
  fallos: Fallo[];
  /** Archivos realmente revisados (objetivos existentes mas dependientes resueltos). */
  revisados: string[];
}

export interface Lenguaje {
  /** Como se le nombra al modelo: "Python", "TypeScript y JavaScript". */
  readonly nombre: string;
  readonly extensiones: ReadonlySet<string>;
  /**
   * Si `referencias` sale de un compilador que sabe que simbolo es cada uso, o por
   * su nombre. Por nombre, dos cosas que se llaman igual salen juntas, y se avisa.
   */
  readonly referenciasPorNombre: boolean;
  /** Lo que `errores` no ve en este lenguaje. Se dice cuando no hay ninguno: si no, parece una garantia. */
  readonly loQueNoVe: string;
  /** Si tiene algo abierto que gaste memoria. */
  readonly abierta: boolean;

  /** Las de esos archivos; con `parecidoA`, solo las que lo llevan en el nombre (en minusculas). */
  declaraciones(archivos: string[], parecidoA: string | null, corte?: AbortSignal): Promise<Leidas>;
  /** Los usos de UNA declaracion, mirando todo el `proyecto`. */
  usos(declaracion: Declaracion, proyecto: string[], corte?: AbortSignal): Promise<Uso[]>;
  /** Los errores de `aMirar`; `proyecto` es lo que hace falta para entenderlos. Con `conDependientes`, mira tambien lo que importa `aMirar`. */
  errores(aMirar: string[], proyecto: string[], corte?: AbortSignal, conDependientes?: boolean): Promise<Fallo[]>;
  /** Igual que `errores`, devolviendo tambien los archivos efectivamente revisados en la misma pasada. */
  erroresConAlcance?(
    aMirar: string[],
    proyecto: string[],
    corte?: AbortSignal,
    conDependientes?: boolean,
  ): Promise<ErroresConAlcance>;
  /** Si `simbolo` en `ruta` viene de un import local (incluidos alias y re-exports), adonde apunta. */
  resolverImport?(ruta: string, simbolo: string, proyecto: string[], corte?: AbortSignal): Promise<ImportResuelto | null>;
  cerrar(): void;
}
