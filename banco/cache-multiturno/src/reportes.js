/** Reportes consolidados de existencias. */

import { skusDe, stockDe } from "./inventario.js";

export function totalUnidadesFisicas(inventario) {
  return skusDe(inventario).reduce((suma, sku) => suma + stockDe(inventario, sku), 0);
}
