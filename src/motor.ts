/**
 * Lo que `Sesion` y el servidor usan de un motor: quien lleva los turnos de una
 * conversacion y responde de lo que hace en su carpeta.
 *
 * Hoy hay uno, el bucle de escuadron (`Conversacion`, `bucle.ts`). El plan de la
 * sesion de Claude Code (`docs/superpowers/plans/2026-11-16-sesion-de-claude-code.md`)
 * pone otro detras de la misma `Sesion`: Claude Code, con sus mensajes dichos con
 * los mismos `Evento`, para que la ventana pinte lo mismo sin saber quien habla.
 * Por eso aqui solo esta lo que una sesion necesita de cualquiera de los dos; lo
 * que es de uno (la caja, el oficio, los pasos) se queda en el.
 *
 * Solo tipos: nada de aqui se ejecuta.
 */

import type { EstadoDeConversacion, OpcionesDeTurno, Pedir, Vuelta } from "./bucle.js";
import type { FichaDeCarpeta, ResumenDeCambios } from "./eventos.js";

export interface Motor {
  /** Un turno entero, con sus eventos por `opciones.alEvento`. El texto final, o null si no acabo bien. */
  turno(texto: string, opciones?: OpcionesDeTurno): Promise<string | null>;
  /**
   * Lo que guarda el hilo al acabar un turno. null: ahora no hay nada que
   * guardar, o este motor no guarda hilo (la sesion entonces no escribe nada).
   */
  estado(): EstadoDeConversacion | null;
  retomar(estado: EstadoDeConversacion): void;
  cambiosAlVolver(punto: string): { cambios: ResumenDeCambios } | { motivo: string };
  volverA(punto: string): Vuelta;
  /**
   * Lo que puede hacer en su carpeta, dicho por quien lo cumple: una ficha que
   * dijera lo que el motor no hace le mentiria a la persona. `aprobados` es lo
   * aprobado para siempre en esta carpeta (`aprobados.ts`), que lee la sesion.
   */
  ficha(aprobados: string[]): FichaDeCarpeta;
  /** Lo que dejo vivo (procesos) muere aqui: al empezar otra conversacion y al cerrar la app. */
  cerrar(): void;
  /** Sin esto, cambiar de modelo es empezar otra conversacion. */
  cambiarModelo?(modelo: string, pedir: Pedir): void;
}
