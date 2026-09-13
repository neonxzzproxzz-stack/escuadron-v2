import { precioFinal } from './src/carrito.js';

const casos = [
  { items: [{ precio: 10, cantidad: 2 }], descuento: 0,   espera: 20 },
  { items: [{ precio: 10, cantidad: 2 }], descuento: 50,  espera: 10 },
  { items: [{ precio: 10, cantidad: 2 }], descuento: 100, espera: 0 },
];

let fallos = 0;
for (const c of casos) {
  const dio = precioFinal(c.items, c.descuento);
  if (dio !== c.espera) {
    console.log(`FALLO: descuento ${c.descuento}% -> dio ${dio}, esperaba ${c.espera}`);
    fallos++;
  }
}
console.log(fallos ? `${fallos} caso(s) mal` : 'Todo bien');
process.exit(fallos ? 1 : 0);
