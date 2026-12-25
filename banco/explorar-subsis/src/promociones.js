/**
 * Campanas promocionales, cupones y topes de descuento por nivel comercial.
 */

export const TOPE_POR_NIVEL = Object.freeze({
  ESTANDAR: 0.10,
  PREFERENTE: 0.12,
  MAYORISTA: 0.15,
});

export const CAMPANAS = Object.freeze({
  "BIENVENIDA": { codigo: "BIENVENIDA", porcentaje: 0.08, acumulable: false, niveles: ["ESTANDAR", "PREFERENTE", "MAYORISTA"] },
  "MAYOR15": { codigo: "MAYOR15", porcentaje: 0.15, acumulable: false, niveles: ["MAYORISTA"] },
  "TEMP12": { codigo: "TEMP12", porcentaje: 0.12, acumulable: true, niveles: ["PREFERENTE", "MAYORISTA"] },
  "VOLUMEN15": { codigo: "VOLUMEN15", porcentaje: 0.15, acumulable: true, niveles: ["MAYORISTA"] },
});

export function resolverTopeDescuento(cliente, empaque) {
  const topeDelNivel = TOPE_POR_NIVEL[cliente.nivel] ?? TOPE_POR_NIVEL.ESTANDAR;
  if (empaque.requiereFrio) {
    return Math.min(TOPE_POR_NIVEL.ESTANDAR, topeDelNivel);
  }
  return topeDelNivel;
}

export function aplicarPromocion({ orden, subtotalMercancia, cliente, empaque }) {
  if (!orden.cupon) {
    return { codigo: null, porcentajeAplicado: 0, descuento: 0, acumulable: false };
  }
  const campana = CAMPANAS[orden.cupon];
  if (!campana || !campana.niveles.includes(cliente.nivel)) {
    return { codigo: null, porcentajeAplicado: 0, descuento: 0, acumulable: false };
  }
  const tope = resolverTopeDescuento(cliente, empaque);
  const porcentajeAplicado = Math.min(campana.porcentaje, tope);
  const descuento = Math.round(subtotalMercancia * porcentajeAplicado);
  return {
    codigo: campana.codigo,
    porcentajeAplicado,
    descuento,
    acumulable: campana.acumulable,
  };
}

export const REGLA_PROMOCIONES_01 = Object.freeze({
  codigo: "PROMOCIONES-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPromociones01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_01.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_01.umbralMinimo && resultado <= REGLA_PROMOCIONES_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_02 = Object.freeze({
  codigo: "PROMOCIONES-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPromociones02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_02.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_02.umbralMinimo && resultado <= REGLA_PROMOCIONES_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_03 = Object.freeze({
  codigo: "PROMOCIONES-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPromociones03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_03.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_03.umbralMinimo && resultado <= REGLA_PROMOCIONES_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_04 = Object.freeze({
  codigo: "PROMOCIONES-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPromociones04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_04.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_04.umbralMinimo && resultado <= REGLA_PROMOCIONES_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_05 = Object.freeze({
  codigo: "PROMOCIONES-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPromociones05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_05.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_05.umbralMinimo && resultado <= REGLA_PROMOCIONES_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_06 = Object.freeze({
  codigo: "PROMOCIONES-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPromociones06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_06.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_06.umbralMinimo && resultado <= REGLA_PROMOCIONES_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_07 = Object.freeze({
  codigo: "PROMOCIONES-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPromociones07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_07.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_07.umbralMinimo && resultado <= REGLA_PROMOCIONES_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_08 = Object.freeze({
  codigo: "PROMOCIONES-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPromociones08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_08.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_08.umbralMinimo && resultado <= REGLA_PROMOCIONES_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_09 = Object.freeze({
  codigo: "PROMOCIONES-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPromociones09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_09.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_09.umbralMinimo && resultado <= REGLA_PROMOCIONES_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_10 = Object.freeze({
  codigo: "PROMOCIONES-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPromociones10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_10.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_10.umbralMinimo && resultado <= REGLA_PROMOCIONES_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_11 = Object.freeze({
  codigo: "PROMOCIONES-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaPromociones11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_11.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_11.umbralMinimo && resultado <= REGLA_PROMOCIONES_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_12 = Object.freeze({
  codigo: "PROMOCIONES-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaPromociones12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_12.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_12.umbralMinimo && resultado <= REGLA_PROMOCIONES_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_13 = Object.freeze({
  codigo: "PROMOCIONES-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaPromociones13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_13.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_13.umbralMinimo && resultado <= REGLA_PROMOCIONES_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_PROMOCIONES_14 = Object.freeze({
  codigo: "PROMOCIONES-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaPromociones14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_PROMOCIONES_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_PROMOCIONES_14.codigo,
    dentroDeRango: resultado >= REGLA_PROMOCIONES_14.umbralMinimo && resultado <= REGLA_PROMOCIONES_14.umbralMaximo,
    resultado,
  };
}
