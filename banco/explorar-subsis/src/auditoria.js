/**
 * Registro trazable de eventos de despacho y huella de conciliacion.
 */

export function construirRegistroAuditoria(orden, cliente, liquidacion, ruta) {
  const huella = `${orden.id}|${cliente.id}|${ruta.hub}|${liquidacion.totalNeto}`;
  let suma = 0;
  for (let i = 0; i < huella.length; i++) suma = (suma * 31 + huella.charCodeAt(i)) % 9973;
  return {
    codigoAuditoria: `AUD-${orden.id}-${String(suma).padStart(4, '0')}`,
    clienteNivel: cliente.nivel,
    hub: ruta.hub,
    totalAuditado: liquidacion.totalNeto,
  };
}

export const REGLA_AUDITORIA_01 = Object.freeze({
  codigo: "AUDITORIA-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaAuditoria01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_01.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_01.umbralMinimo && resultado <= REGLA_AUDITORIA_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_02 = Object.freeze({
  codigo: "AUDITORIA-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaAuditoria02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_02.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_02.umbralMinimo && resultado <= REGLA_AUDITORIA_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_03 = Object.freeze({
  codigo: "AUDITORIA-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaAuditoria03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_03.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_03.umbralMinimo && resultado <= REGLA_AUDITORIA_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_04 = Object.freeze({
  codigo: "AUDITORIA-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaAuditoria04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_04.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_04.umbralMinimo && resultado <= REGLA_AUDITORIA_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_05 = Object.freeze({
  codigo: "AUDITORIA-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaAuditoria05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_05.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_05.umbralMinimo && resultado <= REGLA_AUDITORIA_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_06 = Object.freeze({
  codigo: "AUDITORIA-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaAuditoria06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_06.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_06.umbralMinimo && resultado <= REGLA_AUDITORIA_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_07 = Object.freeze({
  codigo: "AUDITORIA-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaAuditoria07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_07.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_07.umbralMinimo && resultado <= REGLA_AUDITORIA_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_08 = Object.freeze({
  codigo: "AUDITORIA-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaAuditoria08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_08.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_08.umbralMinimo && resultado <= REGLA_AUDITORIA_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_09 = Object.freeze({
  codigo: "AUDITORIA-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaAuditoria09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_09.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_09.umbralMinimo && resultado <= REGLA_AUDITORIA_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_10 = Object.freeze({
  codigo: "AUDITORIA-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaAuditoria10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_10.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_10.umbralMinimo && resultado <= REGLA_AUDITORIA_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_11 = Object.freeze({
  codigo: "AUDITORIA-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaAuditoria11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_11.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_11.umbralMinimo && resultado <= REGLA_AUDITORIA_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_12 = Object.freeze({
  codigo: "AUDITORIA-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaAuditoria12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_12.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_12.umbralMinimo && resultado <= REGLA_AUDITORIA_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_13 = Object.freeze({
  codigo: "AUDITORIA-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaAuditoria13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_13.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_13.umbralMinimo && resultado <= REGLA_AUDITORIA_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_14 = Object.freeze({
  codigo: "AUDITORIA-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaAuditoria14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_14.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_14.umbralMinimo && resultado <= REGLA_AUDITORIA_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_AUDITORIA_15 = Object.freeze({
  codigo: "AUDITORIA-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaAuditoria15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_AUDITORIA_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_AUDITORIA_15.codigo,
    dentroDeRango: resultado >= REGLA_AUDITORIA_15.umbralMinimo && resultado <= REGLA_AUDITORIA_15.umbralMaximo,
    resultado,
  };
}
