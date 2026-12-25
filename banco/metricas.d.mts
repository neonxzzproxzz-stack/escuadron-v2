/** Los tipos de `metricas.mjs`, para que las pruebas lo importen sin `any`. */

import type { Evento } from "../src/eventos.js";

export type EventoDeCorrida = Evento & { turno: number };

export interface MetricasDeCorrida {
  tokens: number | null;
  parcialUso: boolean;
  pctCache: number | null;
  pctCacheT2: number | null;
  pasos: number;
  toco: number;
  lotes: number;
  herramientas: string[];
  falloDelApi: (Extract<Evento, { tipo: "error" }> & { turno: number }) | null;
}

export function metricasDeCorrida(
  eventos: EventoDeCorrida[],
  maxPasosPorTurno: number[],
): MetricasDeCorrida;
