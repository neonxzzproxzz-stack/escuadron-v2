/**
 * Navegador Chromium/Edge caliente por `Conversacion`: arranca bajo demanda en
 * la primera llamada a `ver_pagina`, mantiene 1 sola conexion CDP al proceso y
 * aisla cada llamada en un `BrowserContext` efimero (incognito).
 *
 * Cero fugas de procesos:
 *  - Temporizador de inactividad de 90 s con `.unref()` para no retener Node.
 *  - Cierre determinista desde `Conversacion.cerrar()`.
 *  - Red de seguridad `process.on("exit")` con `matarArbol()`.
 *  - Limpieza del perfil temporal `--user-data-dir` tolerante a `EBUSY` en Windows
 *    y barrido best-effort de perfiles huerfanos antiguos al arrancar.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { entornoSinClaves, matarArbol } from "../caja.js";
import { buscarNavegador } from "./buscar.js";
import { ClienteCdp, ErrorCdpCancelado } from "./cdp.js";

export const REPOSO_NAVEGADOR_MS = 90_000;
const PLAZO_ARRANQUE_MS = 15_000;
const PLAZO_DISPOSE_MS = 2_000;
const PREFIJO_PERFIL = "escuadron-browser-";
const EDAD_HUERFANO_MS = 60 * 60 * 1000;

/** Red de seguridad global: si el proceso sale abruptamente, no queda ningun Edge/Chrome vivo. */
const navegadoresVivos = new Set<ChildProcess>();
process.on("exit", () => {
  for (const hijo of navegadoresVivos) matarArbol(hijo);
});

let barridoHecho = false;

/** Barrido best-effort de perfiles `escuadron-browser-*` viejos (> 1 h) dejados por caidas previas. */
function barrerPerfilesHuerfanos(): void {
  if (barridoHecho) return;
  barridoHecho = true;
  const base = tmpdir();
  let entradas: string[];
  try {
    entradas = readdirSync(base);
  } catch {
    return;
  }
  const ahora = Date.now();
  for (const nombre of entradas) {
    if (!nombre.startsWith(PREFIJO_PERFIL)) continue;
    const ruta = path.join(base, nombre);
    try {
      const info = statSync(ruta);
      if (info.isDirectory() && ahora - info.mtimeMs > EDAD_HUERFANO_MS) {
        rmSync(ruta, { recursive: true, force: true });
      }
    } catch {
      // Otro proceso puede tenerlo bloqueado: ignorar.
    }
  }
}

/** Limpieza tolerante a `EBUSY` en Windows tras matar Chromium. */
function limpiarPerfil(perfil: string): void {
  try {
    rmSync(perfil, { recursive: true, force: true });
    return;
  } catch {
    // En Windows el ejecutable tarda unos ms en soltar los handles del perfil.
  }
  void rm(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {});
}

export interface ContextoPagina {
  cdp: ClienteCdp;
  sessionId: string;
  targetId: string;
  browserContextId: string;
}

export interface OpcionesSesionBrowser {
  rutaNavegador?: string;
  reposoMs?: number;
  plazoArranqueMs?: number;
  /** Solo para pruebas sin navegador real: fabrica o devuelve un `ClienteCdp` ya conectado. */
  conectarMock?: (senal?: AbortSignal) => Promise<ClienteCdp>;
}

const REGEX_DEVTOOLS = /DevTools listening on (ws:\/\/[^\s]+)/;

function arrancarChromium(
  ejecutable: string,
  perfil: string,
  plazoMs: number,
  senal?: AbortSignal,
): Promise<{ hijo: ChildProcess; wsUrl: string }> {
  if (senal?.aborted) return Promise.reject(new ErrorCdpCancelado());

  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-sync",
    "--mute-audio",
    "--hide-scrollbars",
    `--user-data-dir=${perfil}`,
    "about:blank",
  ];

  return new Promise((resolver, rechazar) => {
    let hijo: ChildProcess;
    try {
      hijo = spawn(ejecutable, args, {
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "ignore", "pipe"],
        env: entornoSinClaves(),
        detached: process.platform !== "win32",
      });
    } catch (error) {
      rechazar(new Error(`No se pudo lanzar el navegador (${ejecutable}): ${(error as Error).message}`));
      return;
    }

    navegadoresVivos.add(hijo);
    hijo.once("exit", () => navegadoresVivos.delete(hijo));

    let terminado = false;
    let stderr = "";

    const limpiar = (): void => {
      clearTimeout(reloj);
      senal?.removeEventListener("abort", alCortar);
      hijo.stderr?.off("data", alDato);
      hijo.off("error", alError);
      hijo.off("exit", alSalir);
    };

    const fallar = (error: Error): void => {
      if (terminado) return;
      terminado = true;
      limpiar();
      matarArbol(hijo);
      navegadoresVivos.delete(hijo);
      rechazar(error);
    };

    const alCortar = (): void => fallar(new ErrorCdpCancelado());

    const alDato = (trozo: Buffer | string): void => {
      if (terminado) return;
      const texto = typeof trozo === "string" ? trozo : trozo.toString("utf8");
      stderr = (stderr + texto).slice(-8_192);
      const hallado = REGEX_DEVTOOLS.exec(stderr);
      if (hallado && hallado[1]) {
        terminado = true;
        limpiar();
        // Drenar stderr para que el pipe no bloquee al proceso en ejecuciones largas.
        hijo.stderr?.resume();
        resolver({ hijo, wsUrl: hallado[1] });
      }
    };

    const alError = (error: Error): void => {
      fallar(new Error(`Error lanzando el navegador (${ejecutable}): ${error.message}`));
    };

    const alSalir = (codigo: number | null, senalSalida: string | null): void => {
      const detalle = stderr.trim().split("\n").slice(-3).join(" | ").slice(0, 300);
      fallar(
        new Error(
          `El navegador cerro antes de exponer DevTools (codigo=${codigo ?? "?"}, senal=${senalSalida ?? "ninguna"})` +
            (detalle ? `: ${detalle}` : "."),
        ),
      );
    };

    const reloj = setTimeout(() => {
      fallar(new Error(`El navegador no respondio con DevTools tras ${plazoMs} ms.`));
    }, plazoMs);
    reloj.unref();

    senal?.addEventListener("abort", alCortar, { once: true });
    hijo.stderr?.on("data", alDato);
    hijo.on("error", alError);
    hijo.on("exit", alSalir);
  });
}

export class SesionBrowser {
  private hijo: ChildProcess | null = null;
  private cliente: ClienteCdp | null = null;
  private perfil: string | null = null;
  private arrancando: Promise<ClienteCdp> | null = null;
  private activos = 0;
  private relojReposo: NodeJS.Timeout | undefined;
  private readonly reposoMs: number;
  private readonly plazoArranqueMs: number;

  constructor(private readonly opciones: OpcionesSesionBrowser = {}) {
    this.reposoMs = opciones.reposoMs ?? REPOSO_NAVEGADOR_MS;
    this.plazoArranqueMs = opciones.plazoArranqueMs ?? PLAZO_ARRANQUE_MS;
  }

  /** Si actualmente hay un proceso o conexion CDP caliente viva. */
  get activo(): boolean {
    return this.cliente !== null && !this.cliente.cerrado;
  }

  /** Ejecuta `hacer` dentro de un `BrowserContext` incognito aislado y lo destruye en `finally`. */
  async enContexto<T>(hacer: (ctx: ContextoPagina) => Promise<T>, senal?: AbortSignal): Promise<T> {
    if (senal?.aborted) throw new ErrorCdpCancelado();
    clearTimeout(this.relojReposo);
    this.relojReposo = undefined;
    this.activos++;

    let cdp: ClienteCdp | null = null;
    let browserContextId: string | null = null;
    try {
      cdp = await this.obtenerCliente(senal);
      const creado = await cdp.enviar<{ browserContextId?: string }>(
        "Target.createBrowserContext",
        {},
        undefined,
        { ...(senal ? { senal } : {}) },
      );
      if (typeof creado.browserContextId !== "string" || !creado.browserContextId) {
        throw new Error("Chromium no devolvio un browserContextId valido.");
      }
      browserContextId = creado.browserContextId;

      const target = await cdp.enviar<{ targetId?: string }>(
        "Target.createTarget",
        { url: "about:blank", browserContextId },
        undefined,
        { ...(senal ? { senal } : {}) },
      );
      if (typeof target.targetId !== "string" || !target.targetId) {
        throw new Error("Chromium no devolvio un targetId valido.");
      }
      const targetId = target.targetId;

      const adjunto = await cdp.enviar<{ sessionId?: string }>(
        "Target.attachToTarget",
        { targetId, flatten: true },
        undefined,
        { ...(senal ? { senal } : {}) },
      );
      if (typeof adjunto.sessionId !== "string" || !adjunto.sessionId) {
        throw new Error("Chromium no devolvio un sessionId al adjuntar la pestana.");
      }

      return await hacer({ cdp, sessionId: adjunto.sessionId, targetId, browserContextId });
    } finally {
      if (cdp !== null && browserContextId !== null && !cdp.cerrado) {
        await cdp
          .enviar("Target.disposeBrowserContext", { browserContextId }, undefined, { plazoMs: PLAZO_DISPOSE_MS })
          .catch(() => {});
      }
      this.activos = Math.max(0, this.activos - 1);
      this.programarReposo();
    }
  }

  /** Cierra deterministamente el WebSocket, mata el arbol de procesos y limpia el perfil temporal. */
  cerrar(): void {
    clearTimeout(this.relojReposo);
    this.relojReposo = undefined;
    this.arrancando = null;

    const cliente = this.cliente;
    this.cliente = null;
    if (cliente !== null) cliente.cerrar();

    const hijo = this.hijo;
    this.hijo = null;
    if (hijo !== null) {
      matarArbol(hijo);
      navegadoresVivos.delete(hijo);
    }

    const perfil = this.perfil;
    this.perfil = null;
    if (perfil !== null) limpiarPerfil(perfil);
  }

  private programarReposo(): void {
    if (this.activos > 0 || !this.activo) return;
    clearTimeout(this.relojReposo);
    this.relojReposo = setTimeout(() => {
      if (this.activos === 0) this.cerrar();
    }, this.reposoMs);
    this.relojReposo.unref();
  }

  private async obtenerCliente(senal?: AbortSignal): Promise<ClienteCdp> {
    if (this.cliente !== null && !this.cliente.cerrado) {
      return this.cliente;
    }
    // Si el proceso previo murio, limpiar restos antes de re-arrancar.
    if (this.hijo !== null || this.perfil !== null || this.cliente !== null) {
      this.cerrar();
    }
    if (this.arrancando !== null) {
      return this.arrancando;
    }

    const inicio = this.arrancarInterno(senal);
    this.arrancando = inicio;
    try {
      return await inicio;
    } finally {
      if (this.arrancando === inicio) this.arrancando = null;
    }
  }

  private async arrancarInterno(senal?: AbortSignal): Promise<ClienteCdp> {
    if (this.opciones.conectarMock) {
      const mock = await this.opciones.conectarMock(senal);
      this.cliente = mock;
      return mock;
    }

    const ejecutable = buscarNavegador(this.opciones.rutaNavegador);
    if (ejecutable === null) {
      throw new Error(
        "No se encontro Edge, Chrome, Brave ni Chromium instalado en el equipo. " +
          "Puedes indicar su ruta en la variable de entorno ESCUADRON_NAVEGADOR.",
      );
    }

    barrerPerfilesHuerfanos();
    const perfil = mkdtempSync(path.join(tmpdir(), PREFIJO_PERFIL));
    try {
      const { hijo, wsUrl } = await arrancarChromium(ejecutable, perfil, this.plazoArranqueMs, senal);
      this.hijo = hijo;
      this.perfil = perfil;
      hijo.once("exit", () => {
        if (this.hijo === hijo) {
          this.hijo = null;
          if (this.cliente !== null) {
            this.cliente.cerrar();
            this.cliente = null;
          }
          if (this.perfil === perfil) {
            this.perfil = null;
            limpiarPerfil(perfil);
          }
        }
      });

      const cliente = await ClienteCdp.conectar(wsUrl, {
        ...(senal ? { senal } : {}),
        plazoMs: this.plazoArranqueMs,
      });
      this.cliente = cliente;
      return cliente;
    } catch (error) {
      this.cerrar();
      limpiarPerfil(perfil);
      throw error;
    }
  }
}
