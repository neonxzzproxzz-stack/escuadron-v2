/**
 * Configuracion compartida del banco (`medir.js` y `afinar.js`) y preflight de 1 token.
 * Una sola fuente de verdad para modelo por defecto, URL, clave, comprobacion de `dist/`
 * y deteccion temprana de modelos en 404 antes de lanzar corridas muertas.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

export const URL_BANCO_POR_DEFECTO = "https://integrate.api.nvidia.com/v1";

/**
 * Modelo de referencia por defecto del banco en NVIDIA.
 * [medido, 24-12-2026 y 25-12-2026] `nvidia/nemotron-3-ultra-550b-a55b` devolvio 404
 * (como antes `nemotron-3-super` el 30-10 y 12-11); `nvidia/nemotron-3.5-super-vl-120b-a12b`
 * contesto 200 con tool_calls y cache de prefijos verificados.
 */
export const MODELO_BANCO_POR_DEFECTO = "nvidia/nemotron-3.5-super-vl-120b-a12b";

export function configuracionDelBanco(env = process.env) {
  return {
    modelo: env.ESCUADRON_MODELO ?? MODELO_BANCO_POR_DEFECTO,
    baseURL: env.OPENAI_BASE_URL ?? URL_BANCO_POR_DEFECTO,
  };
}

export function claveDelBanco(env = process.env) {
  if (env.OPENAI_API_KEY) return env.OPENAI_API_KEY;
  const archivoEnv = path.resolve("..", "escuadron", ".env");
  if (!existsSync(archivoEnv)) return null;
  const linea = readFileSync(archivoEnv, "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("NVIDIA_API_KEY_MUSE="));
  return linea ? linea.slice("NVIDIA_API_KEY_MUSE=".length).trim() : null;
}

/**
 * `dist/` tiene que ser mas nuevo que `src/`, y se comprueba.
 * Editar `src/` sin construir hace que el banco mida el codigo viejo en silencio.
 */
export function distAlDia(carpetaSrc = "src", carpetaDist = "dist") {
  const masNuevo = (carpeta) => {
    let cuando = 0;
    for (const entrada of readdirSync(carpeta, { withFileTypes: true })) {
      const completa = path.join(carpeta, entrada.name);
      cuando = Math.max(
        cuando,
        entrada.isDirectory() ? masNuevo(completa) : statSync(completa).mtimeMs,
      );
    }
    return cuando;
  };
  if (!existsSync(carpetaDist)) return "no existe `dist/`";
  return masNuevo(carpetaSrc) > masNuevo(carpetaDist) ? "`src/` es mas nuevo que `dist/`" : null;
}

/**
 * Preflight de 1 token usando `puedeUsar` de `dist/modelos.js`.
 * - `false` (404): devuelve error claro para abortar antes de lanzar corridas muertas.
 * - `true`: ok.
 * - `null` (429/503/red): devuelve aviso no bloqueante, igual que la ventana.
 * - `ESCUADRON_SIN_PREFLIGHT=1`: omite la comprobacion (para proxies/mocks).
 */
export async function comprobarModeloDelBanco({
  apiKey,
  baseURL,
  modelo,
  comprobar,
  env = process.env,
}) {
  if (env.ESCUADRON_SIN_PREFLIGHT === "1") return { ok: true };
  let verificar = comprobar;
  if (!verificar) {
    const mod = await import("../dist/modelos.js");
    verificar = mod.puedeUsar;
  }
  const resultado = await verificar({ apiKey, baseURL, modelo });
  if (resultado === false) {
    return {
      ok: false,
      error:
        `El modelo '${modelo}' contesto 404 en ${baseURL}: no esta disponible para esta cuenta. ` +
        `Elige otro con ESCUADRON_MODELO=... (o revisa OPENAI_BASE_URL).`,
    };
  }
  if (resultado === null) {
    return {
      ok: true,
      aviso:
        `No se pudo comprobar '${modelo}' en ${baseURL} (red, plazo o cupo 429/503); se intenta igual.`,
    };
  }
  return { ok: true };
}
