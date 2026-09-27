/**
 * Lo que dijo la bateria (`npm run todo`): de su salida en texto, no de lo que
 * diga el agente que la corrio.
 *
 * Se lee el resumen de vitest y los `error TS` de `tsc`. [medido, 26-09-2026]
 * Sin terminal, vitest no pinta colores ni una linea por prueba: solo las
 * falladas (`FAIL  archivo > nombre`) y el resumen del final. Y el resumen
 * engana en un caso que ya ha pasado aqui: con el aborto nativo del proceso de
 * vitest (`Worker exited unexpectedly ... 3221226505`), las pruebas que no
 * llegaron a correr no cuentan como falladas. «496 passed | 4 skipped (542)»
 * tiene 42 que no corrieron, y nada en esa linea lo dice: se saca restando.
 */

export interface Cuenta {
  falladas: number;
  pasadas: number;
  saltadas: number;
  /** Lo que vitest pone entre parentesis. */
  total: number;
  /** `total` menos lo contado: las que no llegaron a correr (un aborto las deja fuera). */
  sinCorrer: number;
}

export interface ResumenDeBateria {
  /** Null si la salida no trae la linea (no llego a correr vitest, o murio antes de resumir). */
  archivos: Cuenta | null;
  pruebas: Cuenta | null;
  /** La linea `Errors  N error(s)` de vitest: errores fuera de una prueba. */
  errores: number;
  erroresDeTipos: number;
  /** Los archivos de prueba cuyo proceso murio con un aborto nativo. */
  abortos: string[];
  /** `archivo > nombre` de cada prueba fallada. */
  falladas: string[];
  /** Cuantas de las falladas fueron por plazo (`Test timed out`), no por una asercion. */
  porPlazo: number;
}

/**
 * Como salio, en una palabra, que es lo que decide que hace el piloto despues.
 *
 * - `verde`: codigo 0 y nada fallado, sin errores ni pruebas sin correr.
 * - `aborto-nativo` y `plazo`: los rojos que `CLAUDE.md` manda repetir antes de
 *   creerlos (carga de la maquina, no codigo). Solo si es LO UNICO que fallo.
 * - `tipos`: `tsc` fallo, y vitest ni llego a correr.
 * - `rojo`: una asercion, un error, o cualquier otra cosa que no es de las de arriba.
 * - `sin-resumen`: no hay resumen que leer (no arranco, o se corto antes).
 */
export type Veredicto = "verde" | "rojo" | "tipos" | "aborto-nativo" | "plazo" | "sin-resumen";

export function leerResumen(salida: string): ResumenDeBateria {
  const lineas = salida.split(/\r?\n/);
  const cuenta = (etiqueta: string): Cuenta | null => {
    // La ULTIMA: una bateria repetida en la misma salida resume dos veces.
    const linea = [...lineas].reverse().find((l) => new RegExp(`^\\s*${etiqueta}\\s{2,}\\d`).test(l));
    return linea ? leerCuenta(linea) : null;
  };
  const errores = [...lineas].reverse().find((l) => /^\s*Errors\s{2,}\d+\s+errors?\b/.test(l));
  const falladas = lineas
    .map((l) => /^\s*FAIL\s+(.+?)\s*$/.exec(l)?.[1])
    .filter((f): f is string => Boolean(f && f.includes(" > ")));
  const abortos = [...new Set(
    lineas
      .map((l) => /Worker exited unexpectedly with exit code \d+.*?while running test file (.+?)\s*$/.exec(l)?.[1])
      .filter((f): f is string => Boolean(f)),
  )];
  return {
    archivos: cuenta("Test Files"),
    pruebas: cuenta("Tests"),
    errores: errores ? Number(/(\d+)/.exec(errores)?.[1] ?? 0) : 0,
    erroresDeTipos: lineas.filter((l) => /\berror TS\d+:/.test(l)).length,
    abortos,
    falladas: [...new Set(falladas)],
    porPlazo: lineas.filter((l) => /^\s*Error: Test timed out in \d+ms/.test(l)).length,
  };
}

/** `Tests  2 failed | 536 passed | 4 skipped (542)`, en numeros. */
function leerCuenta(linea: string): Cuenta {
  const numero = (palabra: string): number => Number(new RegExp(`(\\d+) ${palabra}\\b`).exec(linea)?.[1] ?? 0);
  const falladas = numero("failed");
  const pasadas = numero("passed");
  const saltadas = numero("skipped") + numero("todo");
  const total = Number(/\((\d+)\)\s*$/.exec(linea)?.[1] ?? falladas + pasadas + saltadas);
  return { falladas, pasadas, saltadas, total, sinCorrer: Math.max(0, total - falladas - pasadas - saltadas) };
}

export function veredicto(resumen: ResumenDeBateria, codigo: number | null): Veredicto {
  if (resumen.erroresDeTipos > 0) return "tipos";
  const { pruebas } = resumen;
  if (!pruebas) return "sin-resumen";
  const nadaFallado = pruebas.falladas === 0 && resumen.falladas.length === 0;
  if (codigo === 0 && nadaFallado && resumen.errores === 0 && pruebas.sinCorrer === 0 && resumen.abortos.length === 0) {
    return "verde";
  }
  // Un aborto deja un `Errors  1 error` y pruebas sin correr, pero ninguna fallada.
  if (resumen.abortos.length > 0 && nadaFallado) return "aborto-nativo";
  // Todas las falladas, por plazo, y ningun error aparte.
  if (!nadaFallado && resumen.porPlazo >= resumen.falladas.length && resumen.errores === 0 && resumen.abortos.length === 0) {
    return "plazo";
  }
  return "rojo";
}

/** Los rojos que se repiten antes de creerlos (ver `veredicto`). */
export function merecenRepetirse(v: Veredicto): boolean {
  return v === "aborto-nativo" || v === "plazo";
}

/** Una linea para el informe: «538 pasan, 4 saltadas (542), 21 archivos». */
export function enUnaLinea(resumen: ResumenDeBateria): string {
  const { pruebas, archivos } = resumen;
  if (!pruebas) {
    return resumen.erroresDeTipos > 0 ? `${resumen.erroresDeTipos} error(es) de tipos; vitest no corrio` : "sin resumen de vitest";
  }
  const partes = [
    pruebas.falladas ? `${pruebas.falladas} fallan` : "",
    `${pruebas.pasadas} pasan`,
    pruebas.saltadas ? `${pruebas.saltadas} saltadas` : "",
  ].filter(Boolean);
  let texto = `${partes.join(", ")} (${pruebas.total})`;
  if (archivos) texto += `, ${archivos.total} archivos`;
  if (pruebas.sinCorrer) texto += `, ${pruebas.sinCorrer} SIN CORRER`;
  if (resumen.abortos.length) texto += `, aborto nativo en ${resumen.abortos.map(nombreCorto).join(", ")}`;
  if (resumen.errores) texto += `, ${resumen.errores} error(es) fuera de una prueba`;
  return texto;
}

function nombreCorto(ruta: string): string {
  return ruta.replace(/\\/g, "/").split("/").pop() ?? ruta;
}
