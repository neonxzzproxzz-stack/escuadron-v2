/**
 * Calculo de prioridad de despacho, recargos express y ventana SLA.
 */

export const RECARGO_EXPRESS = 15000;

export function calcularPrioridad(orden, empaque, ruta) {
  const urgente = Boolean(orden.urgente);
  const puntaje = (urgente ? 50 : 10) + (empaque.requiereFrio ? 30 : 0) + Math.max(0, 4 - ruta.diasEstimados) * 5;
  const diasSla = urgente ? Math.max(1, ruta.diasEstimados - 1) : ruta.diasEstimados;
  return {
    urgente,
    puntaje,
    diasSla,
    recargoExpress: urgente ? RECARGO_EXPRESS : 0,
  };
}

export const REGLA_PRIORIDAD_01 = Object.freeze({
  codigo: "PRIORIDAD-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPrioridad01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_01.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_01.umbralMinimo && resultado <= REGLA_PRIORIDAD_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_02 = Object.freeze({
  codigo: "PRIORIDAD-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPrioridad02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_02.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_02.umbralMinimo && resultado <= REGLA_PRIORIDAD_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_03 = Object.freeze({
  codigo: "PRIORIDAD-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPrioridad03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_03.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_03.umbralMinimo && resultado <= REGLA_PRIORIDAD_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_04 = Object.freeze({
  codigo: "PRIORIDAD-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPrioridad04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_04.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_04.umbralMinimo && resultado <= REGLA_PRIORIDAD_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_05 = Object.freeze({
  codigo: "PRIORIDAD-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPrioridad05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_05.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_05.umbralMinimo && resultado <= REGLA_PRIORIDAD_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_06 = Object.freeze({
  codigo: "PRIORIDAD-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPrioridad06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_06.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_06.umbralMinimo && resultado <= REGLA_PRIORIDAD_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_07 = Object.freeze({
  codigo: "PRIORIDAD-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPrioridad07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_07.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_07.umbralMinimo && resultado <= REGLA_PRIORIDAD_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_08 = Object.freeze({
  codigo: "PRIORIDAD-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPrioridad08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_08.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_08.umbralMinimo && resultado <= REGLA_PRIORIDAD_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_09 = Object.freeze({
  codigo: "PRIORIDAD-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPrioridad09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_09.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_09.umbralMinimo && resultado <= REGLA_PRIORIDAD_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_10 = Object.freeze({
  codigo: "PRIORIDAD-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPrioridad10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_10.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_10.umbralMinimo && resultado <= REGLA_PRIORIDAD_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_11 = Object.freeze({
  codigo: "PRIORIDAD-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPrioridad11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_11.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_11.umbralMinimo && resultado <= REGLA_PRIORIDAD_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_12 = Object.freeze({
  codigo: "PRIORIDAD-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPrioridad12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_12.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_12.umbralMinimo && resultado <= REGLA_PRIORIDAD_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_13 = Object.freeze({
  codigo: "PRIORIDAD-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPrioridad13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_13.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_13.umbralMinimo && resultado <= REGLA_PRIORIDAD_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_14 = Object.freeze({
  codigo: "PRIORIDAD-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPrioridad14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_14.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_14.umbralMinimo && resultado <= REGLA_PRIORIDAD_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_PRIORIDAD_15 = Object.freeze({
  codigo: "PRIORIDAD-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPrioridad15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PRIORIDAD_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_PRIORIDAD_15.codigo,
    dentroDeRango: resultado >= REGLA_PRIORIDAD_15.umbralMinimo && resultado <= REGLA_PRIORIDAD_15.umbralMaximo,
    resultado,
  };
}
