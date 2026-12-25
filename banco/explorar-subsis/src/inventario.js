/**
 * Control de existencias por bodega, lotes activos y reserva preventiva.
 */

export const EXISTENCIAS_INICIALES = {
  "BOD-NORTE": { "SKU-EST-01": 500, "SKU-EST-02": 300, "SKU-PER-01": 200, "SKU-PER-02": 150, "SKU-FRA-01": 120, "SKU-FRA-02": 80 },
  "BOD-CENTRO": { "SKU-EST-01": 400, "SKU-EST-02": 250, "SKU-PER-01": 180, "SKU-PER-02": 140, "SKU-FRA-01": 100, "SKU-FRA-02": 90 },
  "BOD-SUR": { "SKU-EST-01": 350, "SKU-EST-02": 200, "SKU-PER-01": 160, "SKU-PER-02": 120, "SKU-FRA-01": 90, "SKU-FRA-02": 70 },
};

export function verificarDisponibilidad(lineas, bodega) {
  const stock = EXISTENCIAS_INICIALES[bodega];
  if (!stock) throw new Error(`Bodega desconocida: ${bodega}`);
  const faltantes = [];
  for (const linea of lineas) {
    const disponible = stock[linea.sku] ?? 0;
    if (disponible < linea.cantidad) faltantes.push({ sku: linea.sku, pedido: linea.cantidad, disponible });
  }
  if (faltantes.length) {
    throw new Error(`Sin stock suficiente en ${bodega}: ${faltantes.map((f) => f.sku).join(', ')}`);
  }
  return {
    bodega,
    aprobado: true,
    unidadesTotales: lineas.reduce((s, l) => s + l.cantidad, 0),
    lotesAsignados: lineas.map((l, i) => `${bodega}-${l.sku}-L${i + 1}`),
  };
}

export function resumenStockBodega(bodega) {
  const stock = EXISTENCIAS_INICIALES[bodega] ?? {};
  const entradas = Object.entries(stock);
  return {
    bodega,
    referencias: entradas.length,
    unidades: entradas.reduce((s, [, n]) => s + n, 0),
  };
}

export const REGLA_INVENTARIO_01 = Object.freeze({
  codigo: "INVENTARIO-01",
  umbralMinimo: 100,
  umbralMaximo: 1000,
  factorOperativo: 1.015,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaInventario01(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_01.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_01.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_01.umbralMinimo && resultado <= REGLA_INVENTARIO_01.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_02 = Object.freeze({
  codigo: "INVENTARIO-02",
  umbralMinimo: 200,
  umbralMaximo: 2000,
  factorOperativo: 1.03,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaInventario02(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_02.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_02.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_02.umbralMinimo && resultado <= REGLA_INVENTARIO_02.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_03 = Object.freeze({
  codigo: "INVENTARIO-03",
  umbralMinimo: 300,
  umbralMaximo: 3000,
  factorOperativo: 1.045,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaInventario03(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_03.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_03.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_03.umbralMinimo && resultado <= REGLA_INVENTARIO_03.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_04 = Object.freeze({
  codigo: "INVENTARIO-04",
  umbralMinimo: 400,
  umbralMaximo: 4000,
  factorOperativo: 1.06,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaInventario04(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_04.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_04.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_04.umbralMinimo && resultado <= REGLA_INVENTARIO_04.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_05 = Object.freeze({
  codigo: "INVENTARIO-05",
  umbralMinimo: 500,
  umbralMaximo: 5000,
  factorOperativo: 1.075,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaInventario05(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_05.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_05.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_05.umbralMinimo && resultado <= REGLA_INVENTARIO_05.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_06 = Object.freeze({
  codigo: "INVENTARIO-06",
  umbralMinimo: 600,
  umbralMaximo: 6000,
  factorOperativo: 1.09,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaInventario06(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_06.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_06.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_06.umbralMinimo && resultado <= REGLA_INVENTARIO_06.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_07 = Object.freeze({
  codigo: "INVENTARIO-07",
  umbralMinimo: 700,
  umbralMaximo: 7000,
  factorOperativo: 1.105,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaInventario07(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_07.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_07.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_07.umbralMinimo && resultado <= REGLA_INVENTARIO_07.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_08 = Object.freeze({
  codigo: "INVENTARIO-08",
  umbralMinimo: 800,
  umbralMaximo: 8000,
  factorOperativo: 1.12,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaInventario08(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_08.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_08.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_08.umbralMinimo && resultado <= REGLA_INVENTARIO_08.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_09 = Object.freeze({
  codigo: "INVENTARIO-09",
  umbralMinimo: 900,
  umbralMaximo: 9000,
  factorOperativo: 1,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaInventario09(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_09.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_09.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_09.umbralMinimo && resultado <= REGLA_INVENTARIO_09.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_10 = Object.freeze({
  codigo: "INVENTARIO-10",
  umbralMinimo: 1000,
  umbralMaximo: 10000,
  factorOperativo: 1.015,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaInventario10(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_10.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_10.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_10.umbralMinimo && resultado <= REGLA_INVENTARIO_10.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_11 = Object.freeze({
  codigo: "INVENTARIO-11",
  umbralMinimo: 1100,
  umbralMaximo: 11000,
  factorOperativo: 1.03,
  prioridadRevision: 4,
  habilitada: true,
});

export function evaluarPoliticaInventario11(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_11.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_11.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_11.umbralMinimo && resultado <= REGLA_INVENTARIO_11.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_12 = Object.freeze({
  codigo: "INVENTARIO-12",
  umbralMinimo: 1200,
  umbralMaximo: 12000,
  factorOperativo: 1.045,
  prioridadRevision: 1,
  habilitada: true,
});

export function evaluarPoliticaInventario12(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_12.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_12.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_12.umbralMinimo && resultado <= REGLA_INVENTARIO_12.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_13 = Object.freeze({
  codigo: "INVENTARIO-13",
  umbralMinimo: 1300,
  umbralMaximo: 13000,
  factorOperativo: 1.06,
  prioridadRevision: 2,
  habilitada: true,
});

export function evaluarPoliticaInventario13(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_13.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_13.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_13.umbralMinimo && resultado <= REGLA_INVENTARIO_13.umbralMaximo,
    resultado,
  };
}

export const REGLA_INVENTARIO_14 = Object.freeze({
  codigo: "INVENTARIO-14",
  umbralMinimo: 1400,
  umbralMaximo: 14000,
  factorOperativo: 1.075,
  prioridadRevision: 3,
  habilitada: true,
});

export function evaluarPoliticaInventario14(valor, contexto = {}) {
  const base = Number(valor) || 0;
  const ajuste = contexto.urgente ? 1.05 : 1;
  const resultado = Math.round(base * REGLA_INVENTARIO_14.factorOperativo * ajuste);
  return {
    codigo: REGLA_INVENTARIO_14.codigo,
    dentroDeRango: resultado >= REGLA_INVENTARIO_14.umbralMinimo && resultado <= REGLA_INVENTARIO_14.umbralMaximo,
    resultado,
  };
}
