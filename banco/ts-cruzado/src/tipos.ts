/** Tipos centrales compartidos por todos los modulos de cotizacion. */

export type Moneda = "COP" | "USD" | "EUR";

export interface Dinero {
  monto: number;
  moneda: Moneda;
}

export interface PedidoEntrada {
  id: string;
  destino: string;
  precioUnitario: number;
  cantidad: number;
  moneda: Moneda;
}

export interface Cotizacion {
  id: string;
  destino: string;
  total: number;
}

export function crearCotizacion(pedido: PedidoEntrada): Cotizacion {
  return {
    id: pedido.id,
    destino: pedido.destino,
    total: Number((pedido.precioUnitario * pedido.cantidad).toFixed(2)),
  };
}
