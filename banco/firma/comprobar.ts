import { emitirFactura, type Documento } from "./src/facturacion.ts";

const doc: Documento = {
  numero: "F-1001",
  fecha: "2026-10-05",
  cliente: { nombre: "Ferreteria El Tornillo", nit: "900123456-7", ciudad: "Bogota" },
  moneda: "COP",
  lineas: [
    { descripcion: "Taladro", cantidad: 2, precio: 150000, iva: 0.19, descuento: 0 },
    { descripcion: "Brocas", cantidad: 10, precio: 5000, iva: 0.19, descuento: 0.1 },
  ],
  pagos: [],
  retencion: 0.025,
};

const salida = emitirFactura(doc);
const esperadas = [
  "FACTURA DE VENTA",
  "Subtotal:  $ 345.000",
  "IVA:       $ 65.550",
  "Retencion: $ 8.625",
  "Total:     $ 401.925",
];

let fallos = 0;
for (const esperada of esperadas) {
  if (!salida.includes(esperada)) {
    console.log(`FALLO: la factura no trae "${esperada}"`);
    fallos++;
  }
}
console.log(fallos ? `${fallos} caso(s) mal` : "Todo bien");
process.exitCode = fallos ? 1 : 0;
