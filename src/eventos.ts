/**
 * El contrato entre el motor y sus caras.
 *
 * El bucle NO imprime: emite. En cuanto el agente tiene dos caras --terminal y
 * navegador-- imprimir dentro del motor obliga a duplicarlo, y esa es la
 * diferencia entre un motor y un guion.
 *
 * Que sea una union discriminada y no un objeto suelto es el unico beneficio
 * de TypeScript que se traduce directamente en menos fallos. En el v1 (Python)
 * eran trece formas de dict y la interfaz adivinaba cual le llegaba; costo un
 * bug real: un `resultado` sin su `herramienta` delante y la interfaz no
 * pintaba nada -- el agente parecia colgado, y solo se veia en el navegador,
 * que es donde trabaja todo el mundo. Aqui, anadir un evento y no pintarlo no
 * compila.
 */

export type EstadoDePaso = "pendiente" | "haciendo" | "hecho";

export interface PasoDelPlan {
  texto: string;
  estado: EstadoDePaso;
}

export type Evento =
  /** Empieza el turno. Lleva lo que la cara necesita para pintar la cabecera. */
  | { tipo: "inicio"; modelo: string; carpeta: string; pasos: number; permitidos: string[] }
  /** Arranca una vuelta del bucle. `n` es el paso COBRADO, no la vuelta. */
  | { tipo: "paso"; n: number; de: number }
  | { tipo: "plan"; paso: number; pasos: PasoDelPlan[] }
  /** Un trozo de texto segun se genera. Sale antes de que la respuesta acabe. */
  | { tipo: "trozo"; paso: number; texto: string }
  /** El parrafo cerrado. La cara sabe que ya no crece. */
  | { tipo: "textoFin"; paso: number; texto: string }
  /** Va SIEMPRE antes de su `resultado`. Ver `eventosRotos`. */
  | { tipo: "herramienta"; paso: number; nombre: string; pista: string }
  | { tipo: "resultado"; paso: number; nombre: string; texto: string; fallo: boolean }
  | { tipo: "aviso"; texto: string }
  /** Contesto con texto sin tocar nada: no es un agente distraido, es una charla. */
  | { tipo: "charla"; paso: number; texto: string }
  | { tipo: "fin"; resumen: string; tocados: string[]; pasosUsados: number }
  | { tipo: "error"; texto: string; tocados?: string[]; pasosUsados?: number };

export type AlEvento = (evento: Evento) => void;

/** Receptor por defecto: si nadie escucha, los eventos se tiran. */
export const alVacio: AlEvento = () => {};

/**
 * Devuelve el problema, o "" si la interfaz puede pintar esta traza.
 *
 * Es la hermana de `historialRoto`: una vigila lo que se le manda a la API y
 * esta lo que se le manda a la pantalla. Un `resultado` que llega sin su
 * `herramienta` delante deja a la interfaz sin donde pintarlo, y el usuario ve
 * al agente pararse sin motivo.
 */
export function eventosRotos(eventos: Evento[]): string {
  let abierta: string | null = null;
  for (const evento of eventos) {
    if (evento.tipo === "herramienta") {
      abierta = evento.nombre;
      continue;
    }
    if (evento.tipo === "resultado") {
      if (abierta === null) {
        return `un \`resultado\` de ${evento.nombre} sin su \`herramienta\` delante`;
      }
      abierta = null;
    }
  }
  return "";
}
