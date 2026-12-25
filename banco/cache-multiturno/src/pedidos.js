/** Procesamiento de pedidos contra el inventario. */

import { stockDe } from "./inventario.js";

export function procesarPedido(inventario, items) {
  if (!Array.isArray(items) || !items.length) {
    throw new Error("El pedido debe tener al menos un item");
  }
  let totalUnidades = 0;
  for (const item of items) {
    if (!item?.sku || !Number.isInteger(item.cantidad) || item.cantidad <= 0) {
      throw new Error(`Item invalido en pedido: ${JSON.stringify(item)}`);
    }
    if (stockDe(inventario, item.sku) < item.cantidad) {
      throw new Error(`Stock insuficiente para ${item.sku}`);
    }
    totalUnidades += item.cantidad;
  }
  return { aceptado: true, totalUnidades };
}
