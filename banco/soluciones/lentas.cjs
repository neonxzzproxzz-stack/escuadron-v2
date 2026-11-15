/**
 * Lo que cuesta mandar un pedido: la tarifa de la transportadora y lo que pone la casa.
 */

const MANEJO_POR_BULTO = 800;
const CARGA_PESADA_KG = 70;
const RECARGO_POR_CARGA_PESADA = 18000;
const RECARGO_URGENTE = 0.35;
const TASA_DE_SEGURO = 0.012;
const SEGURO_MINIMO = 1500;
const DESCUENTO_POR_CLIENTE = { NUEVO: 0, FRECUENTE: 0.04, SOCIO: 0.1 };
const BULTOS_PARA_VOLUMEN = 20;
const DESCUENTO_POR_VOLUMEN = 0.05;

/** El pedido: { id, cliente, zona, peso (kg), bultos, valor (el declarado), urgente }. */
async function cotizar(pedido, transportadora) {
  const descuento = DESCUENTO_POR_CLIENTE[pedido.cliente];
  if (descuento === undefined) throw new Error(`cliente desconocido: ${pedido.cliente}`);

  let flete = await transportadora.tarifa(pedido.zona, pedido.peso);
  flete += pedido.bultos * MANEJO_POR_BULTO;
  if (pedido.peso > CARGA_PESADA_KG) flete += RECARGO_POR_CARGA_PESADA;
  if (pedido.urgente) flete *= 1 + RECARGO_URGENTE;
  flete *= 1 - descuento;

  const seguro = Math.max(SEGURO_MINIMO, pedido.valor * TASA_DE_SEGURO);

  let total = flete + seguro;
  if (pedido.bultos >= BULTOS_PARA_VOLUMEN) total *= 1 - DESCUENTO_POR_VOLUMEN;
  return Math.round(total);
}

module.exports = { cotizar };
