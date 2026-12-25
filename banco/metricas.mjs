/**
 * Agregacion pura de metricas para una corrida de `medir.js`.
 *
 * Separada de `medir.js` para probarla directamente en Vitest sin importar `dist/`
 * ni gastar API.
 *
 * Reglas de honestidad:
 * 1. `cierres` incluye `fin`, `error` y `charla`: un turno con `soloPlan: true`
 *    suele cerrar hablando (`charla`, sin `terminar`) y sus pasos, tokens y
 *    `%cache` no se pueden descartar.
 * 2. El denominador de `%cache` es la `entrada` de `conCache` (los cierres que
 *    reportaron `cacheados`), nunca la de `conUso`: mezclar subconjuntos sesga
 *    el porcentaje.
 * 3. `cacheados === 0` cuenta como `0%` real (`0`), nunca como `-` (`null`).
 * 4. `%cache(2+)` mide solo los turnos 2+ (`turno >= 1`) para aislar la salud
 *    del KV-cache entre turnos respecto al turno 1 en frio.
 */

function calcularPctCache(lista) {
  const conCache = lista.filter((e) => typeof e.uso?.cacheados === "number");
  const entradaConCache = conCache.reduce((suma, e) => suma + e.uso.entrada, 0);
  const cacheadosTotal = conCache.reduce((suma, e) => suma + e.uso.cacheados, 0);
  return conCache.length > 0 && entradaConCache > 0 ? Math.round((cacheadosTotal / entradaConCache) * 100) : null;
}

export function metricasDeCorrida(eventos, maxPasosPorTurno) {
  const cierres = eventos.filter((e) => e.tipo === "fin" || e.tipo === "error" || e.tipo === "charla");
  const herramientas = eventos.filter((e) => e.tipo === "herramienta");
  const porRespuesta = new Map();
  for (const h of herramientas) {
    const clave = `${h.turno}:${h.paso}`;
    porRespuesta.set(clave, (porRespuesta.get(clave) ?? 0) + 1);
  }
  // El motivo va en la fila. Sin el, un 403 del proveedor salia como un
  // agente que no sabe, y no habia llegado a hablar con ningun modelo.
  const falloDelApi = cierres.find((e) => e.tipo === "error" && !e.texto.startsWith("Se agotaron")) ?? null;

  // Lo que costo en tokens. `null` no es cero: es que el proveedor no lo
  // dijo, y eso sale como `-` en la tabla en vez de como un 0 que parece
  // medido. Si algun cierre lo trae y otro no, queda marcado como parcial.
  const conUso = cierres.filter((e) => e.uso);
  const tokens = conUso.length ? conUso.reduce((suma, e) => suma + e.uso.total, 0) : null;
  const parcialUso = conUso.length > 0 && (conUso.length < cierres.length || conUso.some((e) => e.uso.parcial));

  // %cache solo si el proveedor reporta `cacheados`; un hueco sigue siendo `-`, un 0 es `0%`.
  const pctCache = calcularPctCache(conUso);
  const pctCacheT2 = calcularPctCache(conUso.filter((e) => typeof e.turno === "number" && e.turno >= 1));

  const pasosDe = (e) => {
    if (e.tipo === "charla") return e.paso;
    if (typeof e.pasosUsados === "number") return e.pasosUsados;
    if (typeof e.turno === "number" && typeof maxPasosPorTurno[e.turno] === "number") {
      return maxPasosPorTurno[e.turno];
    }
    return maxPasosPorTurno[0] ?? 0;
  };

  return {
    tokens,
    parcialUso,
    pctCache,
    pctCacheT2,
    pasos: cierres.reduce((suma, e) => suma + pasosDe(e), 0),
    toco: new Set(cierres.flatMap((e) => e.tocados ?? [])).size,
    lotes: [...porRespuesta.values()].filter((n) => n >= 2).length,
    herramientas: herramientas.map((h) => h.nombre),
    falloDelApi,
  };
}
