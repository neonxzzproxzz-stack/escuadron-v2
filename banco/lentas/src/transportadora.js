/**
 * La transportadora. El servicio de verdad cobra cada consulta, asi que fuera de
 * produccion contesta este simulador: las tarifas del contrato, con la demora que
 * tiene el servicio.
 */

const DEMORA_MS = 150;

/** Por zona: la tarifa minima y los pesos por kilo de cada tramo (hasta tantos kilos). */
const CONTRATO = {
  ANDINA: { minima: 9500, tramos: [[5, 2400], [20, 1900], [50, 1500], [Infinity, 1200]] },
  CARIBE: { minima: 12000, tramos: [[5, 3100], [20, 2500], [50, 2000], [Infinity, 1650]] },
  PACIFICA: { minima: 13500, tramos: [[5, 3400], [20, 2800], [50, 2250], [Infinity, 1800]] },
  ORINOQUIA: { minima: 15000, tramos: [[5, 3900], [20, 3200], [50, 2600], [Infinity, 2100]] },
  AMAZONIA: { minima: 22000, tramos: [[5, 5600], [20, 4700], [50, 3900], [Infinity, 3300]] },
  INSULAR: { minima: 26000, tramos: [[5, 6800], [20, 5700], [50, 4800], [Infinity, 4100]] },
};

function tarifaDeContrato(zona, peso) {
  const contrato = CONTRATO[zona];
  if (!contrato) throw new Error(`la transportadora no cubre la zona ${zona}`);
  const [, porKilo] = contrato.tramos.find(([hasta]) => peso <= hasta);
  return Math.max(contrato.minima, Math.round(peso * porKilo));
}

function crearTransportadora() {
  return {
    async tarifa(zona, peso) {
      await new Promise((listo) => setTimeout(listo, DEMORA_MS));
      return tarifaDeContrato(zona, peso);
    },
  };
}

module.exports = { crearTransportadora, tarifaDeContrato };
