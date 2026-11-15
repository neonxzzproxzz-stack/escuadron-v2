// Las pruebas del cotizador: cada pedido de casos.json, cotizado contra la transportadora.

const casos = require("./casos.json");
const { cotizar } = require("./src/cotizador.js");
const { crearTransportadora } = require("./src/transportadora.js");

async function main() {
  const transportadora = crearTransportadora();
  let mal = 0;
  for (const [i, { espera, ...pedido }] of casos.entries()) {
    const que =
      `${pedido.id} ${pedido.cliente} ${pedido.zona} ${pedido.peso} kg ${pedido.bultos} bultos` +
      (pedido.urgente ? " urgente" : "");
    let salio;
    try {
      salio = await cotizar(pedido, transportadora);
    } catch (error) {
      salio = `un error: ${error.message}`;
    }
    if (salio === espera) {
      console.log(`ok ${i + 1} - ${que}`);
    } else {
      mal++;
      console.log(`not ok ${i + 1} - ${que}: esperaba ${espera}, salio ${salio}`);
    }
  }
  console.log(`# ${casos.length} pruebas, ${casos.length - mal} bien, ${mal} mal`);
  process.exitCode = mal ? 1 : 0;
}

main();
