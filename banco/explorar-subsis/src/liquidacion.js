/**
 * Consolidacion financiera de la orden y verificacion contra cupo comercial.
 */

export function liquidarOrden({ subtotalMercancia, promocion, impuestos, flete, prioridad }) {
  const subtotalConDescuento = subtotalMercancia - promocion.descuento;
  const totalNeto = subtotalConDescuento + impuestos.totalIva + flete.totalFlete + prioridad.recargoExpress;
  return {
    subtotalMercancia,
    descuento: promocion.descuento,
    subtotalConDescuento,
    totalIva: impuestos.totalIva,
    totalFlete: flete.totalFlete,
    recargoExpress: prioridad.recargoExpress,
    totalNeto,
  };
}

export const REGLA_LIQUIDACION_01 = Object.freeze({
  codigo: "LIQUIDACION-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_01.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_01.umbralMinimo && resultado <= REGLA_LIQUIDACION_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_02 = Object.freeze({
  codigo: "LIQUIDACION-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_02.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_02.umbralMinimo && resultado <= REGLA_LIQUIDACION_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_03 = Object.freeze({
  codigo: "LIQUIDACION-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_03.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_03.umbralMinimo && resultado <= REGLA_LIQUIDACION_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_04 = Object.freeze({
  codigo: "LIQUIDACION-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_04.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_04.umbralMinimo && resultado <= REGLA_LIQUIDACION_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_05 = Object.freeze({
  codigo: "LIQUIDACION-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_05.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_05.umbralMinimo && resultado <= REGLA_LIQUIDACION_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_06 = Object.freeze({
  codigo: "LIQUIDACION-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_06.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_06.umbralMinimo && resultado <= REGLA_LIQUIDACION_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_07 = Object.freeze({
  codigo: "LIQUIDACION-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_07.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_07.umbralMinimo && resultado <= REGLA_LIQUIDACION_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_08 = Object.freeze({
  codigo: "LIQUIDACION-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_08.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_08.umbralMinimo && resultado <= REGLA_LIQUIDACION_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_09 = Object.freeze({
  codigo: "LIQUIDACION-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_09.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_09.umbralMinimo && resultado <= REGLA_LIQUIDACION_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_10 = Object.freeze({
  codigo: "LIQUIDACION-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_10.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_10.umbralMinimo && resultado <= REGLA_LIQUIDACION_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_11 = Object.freeze({
  codigo: "LIQUIDACION-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_11.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_11.umbralMinimo && resultado <= REGLA_LIQUIDACION_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_12 = Object.freeze({
  codigo: "LIQUIDACION-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_12.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_12.umbralMinimo && resultado <= REGLA_LIQUIDACION_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_13 = Object.freeze({
  codigo: "LIQUIDACION-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_13.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_13.umbralMinimo && resultado <= REGLA_LIQUIDACION_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_14 = Object.freeze({
  codigo: "LIQUIDACION-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_14.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_14.umbralMinimo && resultado <= REGLA_LIQUIDACION_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_LIQUIDACION_15 = Object.freeze({
  codigo: "LIQUIDACION-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaLiquidacion15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_LIQUIDACION_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_LIQUIDACION_15.codigo,
    dentroDeRango: resultado >= REGLA_LIQUIDACION_15.umbralMinimo && resultado <= REGLA_LIQUIDACION_15.umbralMaximo,
    resultado,
  };
}
