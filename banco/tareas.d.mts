/** Los tipos de `tareas.mjs`, para que las pruebas lo importen sin `any`. */

export interface Veredicto {
  acerto: boolean;
  /** Por que no acerto, dicho. Vacio si acerto. */
  motivo: string;
}

/** Un turno de una tarea: solo texto, o con modo/pasos propios del turno. */
export type TurnoDeTarea = string | { texto: string; soloPlan?: boolean; maxPasos?: number };

export interface TurnoNormalizado {
  texto: string;
  soloPlan: boolean;
  maxPasos: number;
}

export interface Tarea {
  nombre: string;
  que: string;
  /** La carpeta de partida. El banco trabaja sobre una COPIA, nunca sobre esta. */
  carpeta: string;
  maxPasos: number;
  /** Los mensajes del usuario, uno por turno, sobre la misma conversacion. */
  turnos: TurnoDeTarea[];
  juez(dir: string): Veredicto;
}

export const TAREAS: Tarea[];
export function archivosDe(carpeta: string, base?: string): string[];
export function textoDeTurno(turno: TurnoDeTarea): string;
export function normalizarTurno(turno: TurnoDeTarea, maxPasosPorDefecto: number): TurnoNormalizado;
export function buscarPython(): string | null;
