import type { Cotizacion } from "../tipos.ts";

export function resumenPorMoneda(cotizaciones: Cotizacion[]): Record<string, number> {
  const totales: Record<string, number> = {};
  for (const c of cotizaciones) {
    const clave = "COP";
    const previo = totales[clave] ?? 0;
    totales[clave] = Number((previo + c.total).toFixed(2));
  }
  return totales;
}
