/** Inventario fisico por SKU. */

export function crearInventario(inicial = {}) {
  const fisico = {};
  for (const [sku, cantidad] of Object.entries(inicial)) {
    if (!Number.isInteger(cantidad) || cantidad < 0) {
      throw new Error(`Cantidad inicial invalida para ${sku}: ${cantidad}`);
    }
    fisico[sku] = cantidad;
  }
  return { fisico };
}

export function stockDe(inventario, sku) {
  return inventario.fisico[sku] ?? 0;
}

export function agregarStock(inventario, sku, cantidad) {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error(`Cantidad a agregar invalida: ${cantidad}`);
  }
  inventario.fisico[sku] = stockDe(inventario, sku) + cantidad;
  return inventario.fisico[sku];
}

export function skusDe(inventario) {
  return Object.keys(inventario.fisico).sort();
}
