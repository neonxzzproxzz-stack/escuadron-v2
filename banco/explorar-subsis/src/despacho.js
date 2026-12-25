/**
 * Orquestador principal del ciclo de despacho desde la orden hasta la liquidacion.
 */

import { construirRegistroAuditoria } from "./auditoria.js";
import { resolverArticulos } from "./catalogo.js";
import { obtenerCliente, tieneCupoSuficiente } from "./clientes.js";
import { planificarEmpaque } from "./empaque.js";
import { calcularImpuestosOrden } from "./impuestos.js";
import { verificarDisponibilidad } from "./inventario.js";
import { liquidarOrden } from "./liquidacion.js";
import { prepararNotificacion } from "./notificaciones.js";
import { calcularPrioridad } from "./prioridad.js";
import { aplicarPromocion } from "./promociones.js";
import { calcularRuta } from "./rutas.js";
import { cotizarFlete } from "./tarifario.js";
import { validarOrden } from "./validacion.js";

export function procesarDespacho(ordenCruda) {
  const orden = validarOrden(ordenCruda);
  const cliente = obtenerCliente(orden.clienteId);
  const lineas = resolverArticulos(orden.items);
  const reserva = verificarDisponibilidad(lineas, orden.bodega);
  const empaque = planificarEmpaque(lineas);
  const ruta = calcularRuta(orden.bodega, orden.zona);
  const flete = cotizarFlete(empaque, ruta);
  const subtotalMercancia = lineas.reduce((s, l) => s + l.subtotal, 0);
  const promocion = aplicarPromocion({ orden, subtotalMercancia, cliente, empaque });
  const impuestos = calcularImpuestosOrden(lineas, promocion);
  const prioridad = calcularPrioridad(orden, empaque, ruta);
  const liquidacion = liquidarOrden({ subtotalMercancia, promocion, impuestos, flete, prioridad });
  if (!tieneCupoSuficiente(cliente, liquidacion.totalNeto)) {
    throw new Error(`Orden ${orden.id}: supera el cupo de credito de ${cliente.id}`);
  }
  const auditoria = construirRegistroAuditoria(orden, cliente, liquidacion, ruta);
  const notificacion = prepararNotificacion(orden, cliente, prioridad, liquidacion);
  return {
    id: orden.id,
    estado: "LIQUIDADO",
    totalNeto: liquidacion.totalNeto,
    liquidacion,
    reserva,
    empaque,
    ruta,
    prioridad,
    auditoria,
    notificacion,
  };
}

export const REGLA_DESPACHO_01 = Object.freeze({
  codigo: "DESPACHO-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaDespacho01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_01.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_01.umbralMinimo && resultado <= REGLA_DESPACHO_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_02 = Object.freeze({
  codigo: "DESPACHO-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaDespacho02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_02.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_02.umbralMinimo && resultado <= REGLA_DESPACHO_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_03 = Object.freeze({
  codigo: "DESPACHO-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaDespacho03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_03.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_03.umbralMinimo && resultado <= REGLA_DESPACHO_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_04 = Object.freeze({
  codigo: "DESPACHO-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaDespacho04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_04.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_04.umbralMinimo && resultado <= REGLA_DESPACHO_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_05 = Object.freeze({
  codigo: "DESPACHO-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaDespacho05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_05.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_05.umbralMinimo && resultado <= REGLA_DESPACHO_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_06 = Object.freeze({
  codigo: "DESPACHO-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaDespacho06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_06.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_06.umbralMinimo && resultado <= REGLA_DESPACHO_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_07 = Object.freeze({
  codigo: "DESPACHO-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaDespacho07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_07.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_07.umbralMinimo && resultado <= REGLA_DESPACHO_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_08 = Object.freeze({
  codigo: "DESPACHO-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaDespacho08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_08.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_08.umbralMinimo && resultado <= REGLA_DESPACHO_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_09 = Object.freeze({
  codigo: "DESPACHO-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaDespacho09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_09.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_09.umbralMinimo && resultado <= REGLA_DESPACHO_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_10 = Object.freeze({
  codigo: "DESPACHO-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaDespacho10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_10.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_10.umbralMinimo && resultado <= REGLA_DESPACHO_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_11 = Object.freeze({
  codigo: "DESPACHO-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaDespacho11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_11.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_11.umbralMinimo && resultado <= REGLA_DESPACHO_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_12 = Object.freeze({
  codigo: "DESPACHO-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaDespacho12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_12.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_12.umbralMinimo && resultado <= REGLA_DESPACHO_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_13 = Object.freeze({
  codigo: "DESPACHO-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaDespacho13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_13.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_13.umbralMinimo && resultado <= REGLA_DESPACHO_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_DESPACHO_14 = Object.freeze({
  codigo: "DESPACHO-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaDespacho14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_DESPACHO_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_DESPACHO_14.codigo,
    dentroDeRango: resultado >= REGLA_DESPACHO_14.umbralMinimo && resultado <= REGLA_DESPACHO_14.umbralMaximo,
    resultado,
  };
}
