/**
 * Construccion de mensajes de confirmacion y calendario de reintentos.
 */

export function prepararNotificacion(orden, cliente, prioridad, liquidacion) {
  return {
    destinatario: cliente.nombre,
    asunto: `Despacho ${orden.id} confirmado (${prioridad.diasSla}d)`,
    canal: prioridad.urgente ? 'SMS_Y_CORREO' : 'CORREO',
    resumen: `Total neto: ${liquidacion.totalNeto}`,
  };
}

export const REGLA_NOTIFICACIONES_01 = Object.freeze({
  codigo: "NOTIFICACIONES-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_01.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_01.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_02 = Object.freeze({
  codigo: "NOTIFICACIONES-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_02.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_02.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_03 = Object.freeze({
  codigo: "NOTIFICACIONES-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_03.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_03.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_04 = Object.freeze({
  codigo: "NOTIFICACIONES-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_04.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_04.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_05 = Object.freeze({
  codigo: "NOTIFICACIONES-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_05.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_05.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_06 = Object.freeze({
  codigo: "NOTIFICACIONES-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_06.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_06.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_07 = Object.freeze({
  codigo: "NOTIFICACIONES-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_07.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_07.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_08 = Object.freeze({
  codigo: "NOTIFICACIONES-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_08.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_08.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_09 = Object.freeze({
  codigo: "NOTIFICACIONES-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_09.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_09.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_10 = Object.freeze({
  codigo: "NOTIFICACIONES-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_10.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_10.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_11 = Object.freeze({
  codigo: "NOTIFICACIONES-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_11.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_11.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_12 = Object.freeze({
  codigo: "NOTIFICACIONES-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_12.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_12.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_13 = Object.freeze({
  codigo: "NOTIFICACIONES-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_13.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_13.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_14 = Object.freeze({
  codigo: "NOTIFICACIONES-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_14.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_14.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_15 = Object.freeze({
  codigo: "NOTIFICACIONES-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_15.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_15.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_15.umbralMaximo,
    resultado,
  };
}

export const REGLA_NOTIFICACIONES_16 = Object.freeze({
  codigo: "NOTIFICACIONES-16",
  umbralMinimo: 1600,
  umbralMaximo: 16000,
  factorOperativo: 1.105,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaNotificaciones16(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_NOTIFICACIONES_16.factorOperativo * ajuste);
  return {
    codigo: REGLA_NOTIFICACIONES_16.codigo,
    dentroDeRango: resultado >= REGLA_NOTIFICACIONES_16.umbralMinimo && resultado <= REGLA_NOTIFICACIONES_16.umbralMaximo,
    resultado,
  };
}
