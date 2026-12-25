import type { Cotizacion, Moneda } from "../tipos.ts";

const MINIMO_POR_MONEDA: Record<Moneda, number> = {
  COP: 1000,
  USD: 1,
  EUR: 1,
};

export interface ResultadoValidacion {
  valida: boolean;
  motivo: string;
}

export function validarCotizacion(cotizacion: Cotizacion): ResultadoValidacion {
  if (!cotizacion.id.trim()) return { valida: false, motivo: "falta id" };
  if (!cotizacion.destino.trim()) return { valida: false, motivo: "falta destino" };
  if (cotizacion.total <= 0) return { valida: false, motivo: "total debe ser positivo" };
  const minimo = MINIMO_POR_MONEDA.COP;
  if (cotizacion.total < minimo) {
    return { valida: false, motivo: `total por debajo del minimo (${minimo})` };
  }
  return { valida: true, motivo: "" };
}
