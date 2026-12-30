/**
 * Localiza un navegador Chromium del sistema (Edge, Chrome, Brave o Chromium)
 * sin instalar binarios ni dependencias externas.
 *
 * Compartido entre la ventana de la app (`src/app.ts`) y la inspeccion visual
 * headless (`src/navegador/sesion-browser.ts`).
 */

import { existsSync } from "node:fs";
import path from "node:path";

import { resolverEjecutable } from "../comando.js";

/**
 * Busca un ejecutable Chromium en orden de preferencia:
 *  1. Ruta o nombre explicito pasado por argumento (`--navegador`).
 *  2. Variable de entorno `ESCUADRON_NAVEGADOR`.
 *  3. Rutas estandar del SO (Edge, Chrome y Brave en Windows/macOS).
 *  4. Ejecutables en el `PATH` (`microsoft-edge`, `google-chrome`, `chromium`, `brave`).
 */
export function buscarNavegador(
  pedido?: string,
  entorno: NodeJS.ProcessEnv = process.env,
  plataforma: NodeJS.Platform = process.platform,
): string | null {
  const directo = pedido?.trim() || entorno["ESCUADRON_NAVEGADOR"]?.trim();
  if (directo) {
    return existsSync(directo) ? directo : resolverEjecutable(directo);
  }

  const candidatos: string[] = [];
  if (plataforma === "win32") {
    const bases = [entorno["ProgramFiles(x86)"], entorno["ProgramFiles"], entorno["LOCALAPPDATA"]].filter(
      (base): base is string => Boolean(base),
    );
    const relativos = [
      path.join("Microsoft", "Edge", "Application", "msedge.exe"),
      path.join("Google", "Chrome", "Application", "chrome.exe"),
      path.join("BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
    ];
    for (const relativo of relativos) {
      for (const base of bases) candidatos.push(path.join(base, relativo));
    }
  } else if (plataforma === "darwin") {
    candidatos.push(
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    );
  }

  for (const candidato of candidatos) {
    if (existsSync(candidato)) return candidato;
  }

  const nombres =
    plataforma === "win32"
      ? ["msedge", "chrome", "brave", "microsoft-edge", "google-chrome", "chromium"]
      : [
          "microsoft-edge",
          "microsoft-edge-stable",
          "google-chrome",
          "google-chrome-stable",
          "chromium",
          "chromium-browser",
          "brave-browser",
          "brave",
        ];

  for (const nombre of nombres) {
    const encontrado = resolverEjecutable(nombre);
    if (encontrado) return encontrado;
  }
  return null;
}
