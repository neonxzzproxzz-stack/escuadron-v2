/**
 * Planificacion de cajas, cadena de frio, manejo fragil y peso facturable.
 */

export const RECARGO_CADENA_FRIO = 12000;
export const RECARGO_MANEJO_FRAGIL = 8000;
export const PESO_MAX_CAJA_KG = 15;

export function planificarEmpaque(lineas) {
  const pesoRealKg = Number(lineas.reduce((s, l) => s + l.pesoKg, 0).toFixed(2));
  const pesoVolumetricoKg = Number(
    lineas.reduce((s, l) => {
      const [la, an, al] = l.dimensionesCm;
      return s + ((la * an * al) / 5000) * l.cantidad;
    }, 0).toFixed(2),
  );
  const pesoFacturableKg = Math.max(pesoRealKg, pesoVolumetricoKg);
  const cajas = Math.max(1, Math.ceil(pesoFacturableKg / PESO_MAX_CAJA_KG));
  const requiereFrio = lineas.some((l) => l.categoria === "PERECEDERO");
  const requiereAcolchado = lineas.some((l) => l.categoria === "FRAGIL");
  return {
    cajas,
    pesoRealKg,
    pesoVolumetricoKg,
    pesoFacturableKg,
    requiereFrio,
    requiereAcolchado,
    recargoFrio: requiereFrio ? RECARGO_CADENA_FRIO : 0,
    recargoFragil: requiereAcolchado ? RECARGO_MANEJO_FRAGIL : 0,
  };
}

export const REGLA_EMPAQUE_01 = Object.freeze({
  codigo: "EMPAQUE-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaEmpaque01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_01.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_01.umbralMinimo && resultado <= REGLA_EMPAQUE_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_02 = Object.freeze({
  codigo: "EMPAQUE-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaEmpaque02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_02.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_02.umbralMinimo && resultado <= REGLA_EMPAQUE_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_03 = Object.freeze({
  codigo: "EMPAQUE-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaEmpaque03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_03.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_03.umbralMinimo && resultado <= REGLA_EMPAQUE_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_04 = Object.freeze({
  codigo: "EMPAQUE-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaEmpaque04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_04.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_04.umbralMinimo && resultado <= REGLA_EMPAQUE_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_05 = Object.freeze({
  codigo: "EMPAQUE-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaEmpaque05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_05.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_05.umbralMinimo && resultado <= REGLA_EMPAQUE_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_06 = Object.freeze({
  codigo: "EMPAQUE-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaEmpaque06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_06.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_06.umbralMinimo && resultado <= REGLA_EMPAQUE_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_07 = Object.freeze({
  codigo: "EMPAQUE-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaEmpaque07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_07.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_07.umbralMinimo && resultado <= REGLA_EMPAQUE_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_08 = Object.freeze({
  codigo: "EMPAQUE-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaEmpaque08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_08.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_08.umbralMinimo && resultado <= REGLA_EMPAQUE_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_09 = Object.freeze({
  codigo: "EMPAQUE-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaEmpaque09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_09.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_09.umbralMinimo && resultado <= REGLA_EMPAQUE_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_10 = Object.freeze({
  codigo: "EMPAQUE-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaEmpaque10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_10.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_10.umbralMinimo && resultado <= REGLA_EMPAQUE_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_11 = Object.freeze({
  codigo: "EMPAQUE-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaEmpaque11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_11.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_11.umbralMinimo && resultado <= REGLA_EMPAQUE_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_12 = Object.freeze({
  codigo: "EMPAQUE-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaEmpaque12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_12.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_12.umbralMinimo && resultado <= REGLA_EMPAQUE_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_13 = Object.freeze({
  codigo: "EMPAQUE-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaEmpaque13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_13.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_13.umbralMinimo && resultado <= REGLA_EMPAQUE_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_14 = Object.freeze({
  codigo: "EMPAQUE-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaEmpaque14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_14.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_14.umbralMinimo && resultado <= REGLA_EMPAQUE_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_EMPAQUE_15 = Object.freeze({
  codigo: "EMPAQUE-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaEmpaque15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_EMPAQUE_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_EMPAQUE_15.codigo,
    dentroDeRango: resultado >= REGLA_EMPAQUE_15.umbralMinimo && resultado <= REGLA_EMPAQUE_15.umbralMaximo,
    resultado,
  };
}
