/**
 * Matriz de distancias entre bodegas y zonas de entrega, hubs y factores de ruta.
 */

export const MATRIZ_RUTAS = {
  "BOD-NORTE": {
    NORTE: { distanciaKm: 40, hub: "HUB-N1", factorZona: 1.0, diasEstimados: 1 },
    CENTRO: { distanciaKm: 180, hub: "HUB-C1", factorZona: 1.1, diasEstimados: 2 },
    SUR: { distanciaKm: 340, hub: "HUB-S1", factorZona: 1.25, diasEstimados: 3 },
  },
  "BOD-CENTRO": {
    NORTE: { distanciaKm: 190, hub: "HUB-N1", factorZona: 1.1, diasEstimados: 2 },
    CENTRO: { distanciaKm: 30, hub: "HUB-C1", factorZona: 1.0, diasEstimados: 1 },
    SUR: { distanciaKm: 210, hub: "HUB-S1", factorZona: 1.15, diasEstimados: 2 },
  },
  "BOD-SUR": {
    NORTE: { distanciaKm: 360, hub: "HUB-N1", factorZona: 1.25, diasEstimados: 3 },
    CENTRO: { distanciaKm: 200, hub: "HUB-C1", factorZona: 1.15, diasEstimados: 2 },
    SUR: { distanciaKm: 35, hub: "HUB-S1", factorZona: 1.0, diasEstimados: 1 },
  },
};

export function calcularRuta(bodega, zona) {
  const porBodega = MATRIZ_RUTAS[bodega];
  if (!porBodega) throw new Error(`Sin rutas configuradas para ${bodega}`);
  const ruta = porBodega[zona];
  if (!ruta) throw new Error(`Zona de destino invalida: ${zona}`);
  return { bodega, zona, ...ruta };
}

export const REGLA_RUTAS_01 = Object.freeze({
  codigo: "RUTAS-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaRutas01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_01.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_01.umbralMinimo && resultado <= REGLA_RUTAS_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_02 = Object.freeze({
  codigo: "RUTAS-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaRutas02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_02.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_02.umbralMinimo && resultado <= REGLA_RUTAS_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_03 = Object.freeze({
  codigo: "RUTAS-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaRutas03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_03.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_03.umbralMinimo && resultado <= REGLA_RUTAS_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_04 = Object.freeze({
  codigo: "RUTAS-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaRutas04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_04.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_04.umbralMinimo && resultado <= REGLA_RUTAS_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_05 = Object.freeze({
  codigo: "RUTAS-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaRutas05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_05.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_05.umbralMinimo && resultado <= REGLA_RUTAS_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_06 = Object.freeze({
  codigo: "RUTAS-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaRutas06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_06.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_06.umbralMinimo && resultado <= REGLA_RUTAS_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_07 = Object.freeze({
  codigo: "RUTAS-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaRutas07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_07.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_07.umbralMinimo && resultado <= REGLA_RUTAS_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_08 = Object.freeze({
  codigo: "RUTAS-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaRutas08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_08.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_08.umbralMinimo && resultado <= REGLA_RUTAS_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_09 = Object.freeze({
  codigo: "RUTAS-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaRutas09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_09.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_09.umbralMinimo && resultado <= REGLA_RUTAS_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_10 = Object.freeze({
  codigo: "RUTAS-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaRutas10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_10.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_10.umbralMinimo && resultado <= REGLA_RUTAS_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_11 = Object.freeze({
  codigo: "RUTAS-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaRutas11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_11.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_11.umbralMinimo && resultado <= REGLA_RUTAS_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_12 = Object.freeze({
  codigo: "RUTAS-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaRutas12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_12.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_12.umbralMinimo && resultado <= REGLA_RUTAS_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_13 = Object.freeze({
  codigo: "RUTAS-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaRutas13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_13.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_13.umbralMinimo && resultado <= REGLA_RUTAS_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_14 = Object.freeze({
  codigo: "RUTAS-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaRutas14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_14.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_14.umbralMinimo && resultado <= REGLA_RUTAS_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_RUTAS_15 = Object.freeze({
  codigo: "RUTAS-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaRutas15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_RUTAS_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_RUTAS_15.codigo,
    dentroDeRango: resultado >= REGLA_RUTAS_15.umbralMinimo && resultado <= REGLA_RUTAS_15.umbralMaximo,
    resultado,
  };
}
