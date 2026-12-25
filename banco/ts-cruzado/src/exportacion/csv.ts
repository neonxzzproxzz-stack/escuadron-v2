import type { Cotizacion } from "../tipos.ts";

export function exportarCsv(cotizaciones: Cotizacion[]): string {
  const filas = ["id,destino,moneda,monto"];
  for (const c of cotizaciones) {
    filas.push(`${c.id},${c.destino},COP,${c.total.toFixed(2)}`);
  }
  return filas.join("\n");
}
