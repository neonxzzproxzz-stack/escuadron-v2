/**
 * Normalizacion y verificacion estructural de ordenes entrantes.
 */

export function validarOrden(orden) {
  if (!orden || typeof orden !== 'object') throw new Error('Orden vacia o invalida');
  if (!orden.id || typeof orden.id !== 'string') throw new Error('Falta id de orden');
  if (!orden.clienteId) throw new Error(`Orden ${orden.id}: falta clienteId`);
  if (!orden.bodega) throw new Error(`Orden ${orden.id}: falta bodega`);
  if (!orden.zona) throw new Error(`Orden ${orden.id}: falta zona`);
  if (!Array.isArray(orden.items) || !orden.items.length) {
    throw new Error(`Orden ${orden.id}: debe incluir al menos un articulo`);
  }
  for (const item of orden.items) {
    if (!item.sku || !Number.isInteger(item.cantidad) || item.cantidad <= 0) {
      throw new Error(`Orden ${orden.id}: linea invalida para ${item.sku ?? 'desconocido'}`);
    }
  }
  return { ...orden, urgente: Boolean(orden.urgente), cupon: orden.cupon ?? null };
}

export const REGLA_VALIDACION_01 = Object.freeze({
  codigo: "VALIDACION-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaValidacion01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_01.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_01.umbralMinimo && resultado <= REGLA_VALIDACION_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_02 = Object.freeze({
  codigo: "VALIDACION-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaValidacion02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_02.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_02.umbralMinimo && resultado <= REGLA_VALIDACION_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_03 = Object.freeze({
  codigo: "VALIDACION-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaValidacion03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_03.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_03.umbralMinimo && resultado <= REGLA_VALIDACION_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_04 = Object.freeze({
  codigo: "VALIDACION-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaValidacion04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_04.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_04.umbralMinimo && resultado <= REGLA_VALIDACION_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_05 = Object.freeze({
  codigo: "VALIDACION-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaValidacion05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_05.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_05.umbralMinimo && resultado <= REGLA_VALIDACION_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_06 = Object.freeze({
  codigo: "VALIDACION-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaValidacion06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_06.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_06.umbralMinimo && resultado <= REGLA_VALIDACION_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_07 = Object.freeze({
  codigo: "VALIDACION-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaValidacion07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_07.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_07.umbralMinimo && resultado <= REGLA_VALIDACION_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_08 = Object.freeze({
  codigo: "VALIDACION-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaValidacion08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_08.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_08.umbralMinimo && resultado <= REGLA_VALIDACION_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_09 = Object.freeze({
  codigo: "VALIDACION-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaValidacion09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_09.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_09.umbralMinimo && resultado <= REGLA_VALIDACION_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_10 = Object.freeze({
  codigo: "VALIDACION-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaValidacion10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_10.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_10.umbralMinimo && resultado <= REGLA_VALIDACION_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_11 = Object.freeze({
  codigo: "VALIDACION-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaValidacion11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_11.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_11.umbralMinimo && resultado <= REGLA_VALIDACION_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_12 = Object.freeze({
  codigo: "VALIDACION-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaValidacion12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_12.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_12.umbralMinimo && resultado <= REGLA_VALIDACION_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_13 = Object.freeze({
  codigo: "VALIDACION-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaValidacion13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_13.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_13.umbralMinimo && resultado <= REGLA_VALIDACION_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_14 = Object.freeze({
  codigo: "VALIDACION-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaValidacion14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_14.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_14.umbralMinimo && resultado <= REGLA_VALIDACION_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_VALIDACION_15 = Object.freeze({
  codigo: "VALIDACION-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaValidacion15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_VALIDACION_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_VALIDACION_15.codigo,
    dentroDeRango: resultado >= REGLA_VALIDACION_15.umbralMinimo && resultado <= REGLA_VALIDACION_15.umbralMaximo,
    resultado,
  };
}
