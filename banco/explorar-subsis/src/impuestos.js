/**
 * Liquidacion de IVA por categoria de articulo y ajustes sobre base gravable.
 */

export function factorBaseGravable(subtotalMercancia, promocion) {
  if (subtotalMercancia <= 0) return 1;
  if (promocion.acumulable) return 1;
  return (subtotalMercancia - promocion.descuento) / subtotalMercancia;
}

export function calcularImpuestosOrden(lineas, promocion) {
  const subtotalMercancia = lineas.reduce((s, l) => s + l.subtotal, 0);
  const factor = factorBaseGravable(subtotalMercancia, promocion);
  let totalIva = 0;
  const porLinea = lineas.map((linea) => {
    const baseGravable = linea.subtotal * factor;
    const iva = Math.round(baseGravable * linea.tasaIva);
    totalIva += iva;
    return { sku: linea.sku, baseGravable: Math.round(baseGravable), tasaIva: linea.tasaIva, iva };
  });
  return { totalIva, porLinea };
}

export const REGLA_IMPUESTOS_01 = Object.freeze({
  codigo: "IMPUESTOS-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaImpuestos01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_01.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_01.umbralMinimo && resultado <= REGLA_IMPUESTOS_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_02 = Object.freeze({
  codigo: "IMPUESTOS-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaImpuestos02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_02.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_02.umbralMinimo && resultado <= REGLA_IMPUESTOS_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_03 = Object.freeze({
  codigo: "IMPUESTOS-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaImpuestos03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_03.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_03.umbralMinimo && resultado <= REGLA_IMPUESTOS_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_04 = Object.freeze({
  codigo: "IMPUESTOS-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaImpuestos04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_04.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_04.umbralMinimo && resultado <= REGLA_IMPUESTOS_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_05 = Object.freeze({
  codigo: "IMPUESTOS-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaImpuestos05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_05.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_05.umbralMinimo && resultado <= REGLA_IMPUESTOS_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_06 = Object.freeze({
  codigo: "IMPUESTOS-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaImpuestos06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_06.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_06.umbralMinimo && resultado <= REGLA_IMPUESTOS_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_07 = Object.freeze({
  codigo: "IMPUESTOS-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaImpuestos07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_07.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_07.umbralMinimo && resultado <= REGLA_IMPUESTOS_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_08 = Object.freeze({
  codigo: "IMPUESTOS-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaImpuestos08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_08.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_08.umbralMinimo && resultado <= REGLA_IMPUESTOS_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_09 = Object.freeze({
  codigo: "IMPUESTOS-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaImpuestos09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_09.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_09.umbralMinimo && resultado <= REGLA_IMPUESTOS_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_10 = Object.freeze({
  codigo: "IMPUESTOS-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaImpuestos10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_10.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_10.umbralMinimo && resultado <= REGLA_IMPUESTOS_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_11 = Object.freeze({
  codigo: "IMPUESTOS-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaImpuestos11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_11.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_11.umbralMinimo && resultado <= REGLA_IMPUESTOS_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_12 = Object.freeze({
  codigo: "IMPUESTOS-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaImpuestos12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_12.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_12.umbralMinimo && resultado <= REGLA_IMPUESTOS_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_13 = Object.freeze({
  codigo: "IMPUESTOS-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaImpuestos13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_13.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_13.umbralMinimo && resultado <= REGLA_IMPUESTOS_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_14 = Object.freeze({
  codigo: "IMPUESTOS-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaImpuestos14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_14.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_14.umbralMinimo && resultado <= REGLA_IMPUESTOS_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_IMPUESTOS_15 = Object.freeze({
  codigo: "IMPUESTOS-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaImpuestos15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_IMPUESTOS_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_IMPUESTOS_15.codigo,
    dentroDeRango: resultado >= REGLA_IMPUESTOS_15.umbralMinimo && resultado <= REGLA_IMPUESTOS_15.umbralMaximo,
    resultado,
  };
}
