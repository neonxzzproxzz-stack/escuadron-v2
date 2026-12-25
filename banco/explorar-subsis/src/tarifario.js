/**
 * Tarifas de transporte base, combustible, distancia y recargos de empaque.
 */

export const TARIFA_BASE_CAJA = 6000;
export const TARIFA_POR_KG = 1000;
export const TARIFA_POR_KM = 25;

export function cotizarFlete(empaque, ruta) {
  const base = empaque.cajas * TARIFA_BASE_CAJA + Math.ceil(empaque.pesoFacturableKg) * TARIFA_POR_KG;
  const distancia = Math.round(ruta.distanciaKm * TARIFA_POR_KM * ruta.factorZona);
  const frio = empaque.recargoFrio;
  const fragil = empaque.recargoFragil;
  const totalFlete = base + distancia + frio + fragil;
  return {
    totalFlete,
    desglose: { base, distancia, frio, fragil },
  };
}

export const REGLA_TARIFARIO_01 = Object.freeze({
  codigo: "TARIFARIO-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaTarifario01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_01.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_01.umbralMinimo && resultado <= REGLA_TARIFARIO_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_02 = Object.freeze({
  codigo: "TARIFARIO-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaTarifario02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_02.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_02.umbralMinimo && resultado <= REGLA_TARIFARIO_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_03 = Object.freeze({
  codigo: "TARIFARIO-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaTarifario03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_03.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_03.umbralMinimo && resultado <= REGLA_TARIFARIO_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_04 = Object.freeze({
  codigo: "TARIFARIO-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaTarifario04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_04.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_04.umbralMinimo && resultado <= REGLA_TARIFARIO_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_05 = Object.freeze({
  codigo: "TARIFARIO-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaTarifario05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_05.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_05.umbralMinimo && resultado <= REGLA_TARIFARIO_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_06 = Object.freeze({
  codigo: "TARIFARIO-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaTarifario06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_06.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_06.umbralMinimo && resultado <= REGLA_TARIFARIO_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_07 = Object.freeze({
  codigo: "TARIFARIO-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaTarifario07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_07.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_07.umbralMinimo && resultado <= REGLA_TARIFARIO_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_08 = Object.freeze({
  codigo: "TARIFARIO-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaTarifario08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_08.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_08.umbralMinimo && resultado <= REGLA_TARIFARIO_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_09 = Object.freeze({
  codigo: "TARIFARIO-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaTarifario09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_09.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_09.umbralMinimo && resultado <= REGLA_TARIFARIO_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_10 = Object.freeze({
  codigo: "TARIFARIO-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaTarifario10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_10.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_10.umbralMinimo && resultado <= REGLA_TARIFARIO_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_11 = Object.freeze({
  codigo: "TARIFARIO-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaTarifario11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_11.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_11.umbralMinimo && resultado <= REGLA_TARIFARIO_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_12 = Object.freeze({
  codigo: "TARIFARIO-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaTarifario12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_12.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_12.umbralMinimo && resultado <= REGLA_TARIFARIO_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_13 = Object.freeze({
  codigo: "TARIFARIO-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaTarifario13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_13.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_13.umbralMinimo && resultado <= REGLA_TARIFARIO_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_14 = Object.freeze({
  codigo: "TARIFARIO-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaTarifario14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_14.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_14.umbralMinimo && resultado <= REGLA_TARIFARIO_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_TARIFARIO_15 = Object.freeze({
  codigo: "TARIFARIO-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaTarifario15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_TARIFARIO_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_TARIFARIO_15.codigo,
    dentroDeRango: resultado >= REGLA_TARIFARIO_15.umbralMinimo && resultado <= REGLA_TARIFARIO_15.umbralMaximo,
    resultado,
  };
}
