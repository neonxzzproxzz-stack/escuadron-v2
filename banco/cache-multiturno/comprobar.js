import assert from "node:assert/strict";

import { agregarStock, crearInventario, stockDe } from "./src/inventario.js";
import { procesarPedido } from "./src/pedidos.js";
import { totalUnidadesFisicas } from "./src/reportes.js";

const inv = crearInventario({ "A-100": 10, "B-200": 5 });
assert.equal(stockDe(inv, "A-100"), 10);
assert.equal(agregarStock(inv, "B-200", 3), 8);
assert.equal(totalUnidadesFisicas(inv), 18);

const res = procesarPedido(inv, [
  { sku: "A-100", cantidad: 4 },
  { sku: "B-200", cantidad: 2 },
]);
assert.deepEqual(res, { aceptado: true, totalUnidades: 6 });

console.log("Todo bien");
