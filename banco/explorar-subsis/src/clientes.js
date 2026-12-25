/**
 * Maestro de clientes, niveles comerciales, cupos de credito y regimenes.
 */

export const CLIENTES = {
  "CLI-100": { id: "CLI-100", nombre: "Taller La Esquina", nivel: "ESTANDAR", regimen: "COMUN", creditoMaximo: 2000000, activo: true },
  "CLI-200": { id: "CLI-200", nombre: "Clinica Horizonte", nivel: "PREFERENTE", regimen: "COMUN", creditoMaximo: 8000000, activo: true },
  "CLI-300": { id: "CLI-300", nombre: "Distribuidora Andina", nivel: "MAYORISTA", regimen: "GRAN_CONTRIBUYENTE", creditoMaximo: 25000000, activo: true },
  "CLI-301": { id: "CLI-301", nombre: "Red Biomedica del Sur", nivel: "MAYORISTA", regimen: "GRAN_CONTRIBUYENTE", creditoMaximo: 30000000, activo: true },
  "CLI-201": { id: "CLI-201", nombre: "Laboratorios Delta", nivel: "PREFERENTE", regimen: "COMUN", creditoMaximo: 12000000, activo: true },
};

export function obtenerCliente(clienteId) {
  const cliente = CLIENTES[clienteId];
  if (!cliente) throw new Error(`Cliente no registrado: ${clienteId}`);
  if (!cliente.activo) throw new Error(`Cliente inactivo: ${clienteId}`);
  return cliente;
}

export function esMayorista(cliente) {
  return cliente.nivel === "MAYORISTA";
}

export function tieneCupoSuficiente(cliente, monto) {
  return monto <= cliente.creditoMaximo;
}

export const REGLA_CLIENTES_01 = Object.freeze({
  codigo: "CLIENTES-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaClientes01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_01.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_01.umbralMinimo && resultado <= REGLA_CLIENTES_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_02 = Object.freeze({
  codigo: "CLIENTES-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaClientes02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_02.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_02.umbralMinimo && resultado <= REGLA_CLIENTES_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_03 = Object.freeze({
  codigo: "CLIENTES-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaClientes03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_03.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_03.umbralMinimo && resultado <= REGLA_CLIENTES_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_04 = Object.freeze({
  codigo: "CLIENTES-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaClientes04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_04.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_04.umbralMinimo && resultado <= REGLA_CLIENTES_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_05 = Object.freeze({
  codigo: "CLIENTES-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaClientes05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_05.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_05.umbralMinimo && resultado <= REGLA_CLIENTES_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_06 = Object.freeze({
  codigo: "CLIENTES-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaClientes06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_06.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_06.umbralMinimo && resultado <= REGLA_CLIENTES_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_07 = Object.freeze({
  codigo: "CLIENTES-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaClientes07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_07.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_07.umbralMinimo && resultado <= REGLA_CLIENTES_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_08 = Object.freeze({
  codigo: "CLIENTES-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaClientes08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_08.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_08.umbralMinimo && resultado <= REGLA_CLIENTES_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_09 = Object.freeze({
  codigo: "CLIENTES-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaClientes09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_09.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_09.umbralMinimo && resultado <= REGLA_CLIENTES_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_10 = Object.freeze({
  codigo: "CLIENTES-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaClientes10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_10.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_10.umbralMinimo && resultado <= REGLA_CLIENTES_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_11 = Object.freeze({
  codigo: "CLIENTES-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaClientes11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_11.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_11.umbralMinimo && resultado <= REGLA_CLIENTES_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_12 = Object.freeze({
  codigo: "CLIENTES-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaClientes12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_12.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_12.umbralMinimo && resultado <= REGLA_CLIENTES_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_13 = Object.freeze({
  codigo: "CLIENTES-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaClientes13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_13.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_13.umbralMinimo && resultado <= REGLA_CLIENTES_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_14 = Object.freeze({
  codigo: "CLIENTES-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaClientes14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_14.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_14.umbralMinimo && resultado <= REGLA_CLIENTES_14.umbralMaximo,
    resultado,
  };
}

export const REGLA_CLIENTES_15 = Object.freeze({
  codigo: "CLIENTES-15",
  umbralMinimo: 1500,
  umbralMaximo: 15000,
  factorOperativo: 1.09,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaClientes15(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_CLIENTES_15.factorOperativo * ajuste);
  return {
    codigo: REGLA_CLIENTES_15.codigo,
    dentroDeRango: resultado >= REGLA_CLIENTES_15.umbralMinimo && resultado <= REGLA_CLIENTES_15.umbralMaximo,
    resultado,
  };
}
