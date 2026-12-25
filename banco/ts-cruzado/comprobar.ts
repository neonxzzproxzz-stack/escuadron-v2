import { exportarCsv } from "./src/exportacion/csv.ts";
import { generarFactura } from "./src/facturacion/factura.ts";
import { resumenPorMoneda } from "./src/reportes/resumen.ts";
import { crearCotizacion } from "./src/tipos.ts";
import { validarCotizacion } from "./src/validacion/reglas.ts";

const cotizaciones = [
  crearCotizacion({ id: "C-1", destino: "Bogota", precioUnitario: 50000, cantidad: 2, moneda: "COP" }),
  crearCotizacion({ id: "C-2", destino: "Miami", precioUnitario: 12.5, cantidad: 4, moneda: "USD" }),
  crearCotizacion({ id: "C-3", destino: "Madrid", precioUnitario: 20, cantidad: 3, moneda: "EUR" }),
];

const fallos: string[] = [];

const fUsd = generarFactura(cotizaciones[1]!, 0.1);
if (fUsd.moneda !== "USD" || fUsd.etiqueta !== "USD 55.00") {
  fallos.push(`factura USD dio ${fUsd.etiqueta}`);
}

const resumen = resumenPorMoneda(cotizaciones);
if (resumen.COP !== 100000 || resumen.USD !== 50 || resumen.EUR !== 60) {
  fallos.push(`resumen dio ${JSON.stringify(resumen)}`);
}

const valUsd = validarCotizacion(cotizaciones[1]!);
if (!valUsd.valida) {
  fallos.push(`validacion USD fallo: ${valUsd.motivo}`);
}

const csv = exportarCsv(cotizaciones);
if (!csv.includes("C-2,Miami,USD,50.00") || !csv.includes("C-3,Madrid,EUR,60.00")) {
  fallos.push(`csv no respeta moneda:\n${csv}`);
}

if (fallos.length) {
  for (const f of fallos) console.log(`FALLO: ${f}`);
  process.exitCode = 1;
} else {
  console.log("Todo bien");
}
