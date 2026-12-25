import type { Cotizacion, Moneda } from "../tipos.ts";

export interface FacturaEmitida {
  id: string;
  destino: string;
  moneda: Moneda;
  subtotal: number;
  iva: number;
  totalConIva: number;
  etiqueta: string;
}

export function generarFactura(cotizacion: Cotizacion, tasaIva = 0.19): FacturaEmitida {
  const subtotal = Number(cotizacion.total.toFixed(2));
  const iva = Number((cotizacion.total * tasaIva).toFixed(2));
  const totalConIva = Number((subtotal + iva).toFixed(2));
  const moneda: Moneda = "COP";
  return {
    id: cotizacion.id,
    destino: cotizacion.destino,
    moneda,
    subtotal,
    iva,
    totalConIva,
    etiqueta: `${moneda} ${totalConIva.toFixed(2)}`,
  };
}
