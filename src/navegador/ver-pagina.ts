/**
 * Orquestador de `ver_pagina`: carga una URL local o un archivo HTML de la caja
 * en una pestana aislada de Chromium headless, aplica defensa de red CDP
 * anti-SSRF, emula `prefers-reduced-motion: reduce`, recorre los viewports en
 * caliente sin recargar y devuelve informe textual compacto + capturas JPEG
 * efimeras adjuntas via `WeakMap`.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import type { Reglas } from "../permisos.js";
import { conImagenes, fallido, type ImagenDePagina, type Resultado } from "../resultado.js";
import { esIpPrivada, type ResolverDns } from "../web.js";
import {
  MAX_ERRORES_CONSOLA,
  MAX_FALLOS_RED,
  formatearInformePagina,
  normalizarAuditoria,
  sanearLineaDePagina,
  scriptAuditoriaDom,
  type AuditoriaDeVista,
  type NombreDeVista,
} from "./auditoria.js";
import { ErrorCdpCancelado } from "./cdp.js";
import type { SesionBrowser } from "./sesion-browser.js";
import { arrancarServidorEstatico, type ServidorEstatico } from "./servidor-estatico.js";

export const PLAZO_VER_PAGINA_MS = 10_000;
export const CALIDAD_JPEG_PAGINA = 75;
export const ALTO_MAX_PAGINA_COMPLETA = 2_400;
const TECHO_FUENTES_MS = 500;

export const VISTAS_PAGINA = ["escritorio", "movil", "tablet"] as const;
export const VISTAS_POR_DEFECTO: readonly NombreDeVista[] = ["escritorio", "movil"];

export const DIMENSIONES_VISTA: Readonly<Record<NombreDeVista, { ancho: number; alto: number; mobile: boolean }>> = {
  escritorio: { ancho: 1280, alto: 800, mobile: false },
  movil: { ancho: 390, alto: 844, mobile: true },
  tablet: { ancho: 768, alto: 1024, mobile: true },
};

const RECURSOS_PASIVOS_EXTERNOS = new Set(["Stylesheet", "Font", "Image", "Media"]);

/** `ESCUADRON_SIN_NAVEGADOR=1` apaga la herramienta `ver_pagina`. */
export function navegadorApagado(): boolean {
  return process.env["ESCUADRON_SIN_NAVEGADOR"] === "1";
}

/**
 * Valida que `urlCruda` sea `http:` hacia loopback (`localhost`, `127.0.0.1` o `[::1]`)
 * sin credenciales embebidas. Cualquier host externo se rechaza indicando `leer_url`.
 */
export function validarUrlLocal(urlCruda: string): { url: URL; origen: string } {
  let url: URL;
  try {
    url = new URL(urlCruda.trim());
  } catch {
    throw new Error(`URL invalida: "${urlCruda.slice(0, 120)}". Usa http://localhost:<puerto>/... o http://127.0.0.1:<puerto>/...`);
  }
  if (url.protocol !== "http:") {
    throw new Error(
      `\`ver_pagina\` solo admite URLs locales http:// (llego "${url.protocol}"). ` +
        `Para consultar paginas publicas externas usa \`leer_url\`, o pasa \`ruta\` para un HTML del proyecto.`,
    );
  }
  if (url.username || url.password) {
    throw new Error("No se admiten credenciales embebidas en la URL.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "::1") {
    throw new Error(
      `\`ver_pagina\` solo inspecciona servidores locales (localhost, 127.0.0.1 o [::1]), no "${url.hostname}". ` +
        `Para paginas publicas de internet usa \`leer_url\`.`,
    );
  }
  return { url, origen: url.origin };
}

export interface DecisionRed {
  permitir: boolean;
  motivo?: string;
}

/**
 * Politica CDP anti-SSRF aplicada a cada peticion interceptada por `Fetch.requestPaused`.
 *  - Permite `data:` y `blob:`.
 *  - Bloquea `file:`, `chrome:`, etc.
 *  - Permite el origen loopback objetivo exacto de esta llamada.
 *  - Bloquea navegaciones `Document` fuera del origen objetivo.
 *  - Bloquea cualquier otra IP/host privado, loopback (p. ej. otros puertos locales como
 *    `src/servidor.ts`) o metadata cloud (`169.254.169.254`).
 *  - Para subrecursos externos publicos: permite solo GET de recursos pasivos (salvo
 *    `bloquearExternos: true`), verificando DNS contra `esIpPrivada`.
 */
export async function evaluarPeticionDeRed(entrada: {
  url: string;
  metodo: string;
  resourceType: string;
  origenObjetivo: string;
  bloquearExternos: boolean;
  resolverDns?: ResolverDns;
}): Promise<DecisionRed> {
  const { url: urlCruda, metodo, resourceType, origenObjetivo, bloquearExternos, resolverDns } = entrada;
  let parsed: URL;
  try {
    parsed = new URL(urlCruda);
  } catch {
    return { permitir: false, motivo: "URL mal formada" };
  }

  if (parsed.protocol === "data:" || parsed.protocol === "blob:") {
    return { permitir: true };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { permitir: false, motivo: `esquema bloqueado (${parsed.protocol})` };
  }
  if (parsed.username || parsed.password) {
    return { permitir: false, motivo: "credenciales embebidas en URL" };
  }

  if (parsed.origin === origenObjetivo) {
    return { permitir: true };
  }

  if (resourceType === "Document") {
    return { permitir: false, motivo: `navegacion bloqueada fuera del origen local (${parsed.origin})` };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    return { permitir: false, motivo: `acceso bloqueado a otro origen local (${parsed.origin})` };
  }
  if (isIP(host) !== 0) {
    if (esIpPrivada(host)) {
      return { permitir: false, motivo: `IP privada/metadata bloqueada (${host})` };
    }
  }

  if (bloquearExternos) {
    return { permitir: false, motivo: `subrecurso externo bloqueado por modo estricto (${parsed.origin})` };
  }
  if (metodo.toUpperCase() !== "GET" || !RECURSOS_PASIVOS_EXTERNOS.has(resourceType)) {
    return { permitir: false, motivo: `peticion externa bloqueada (${metodo} ${resourceType} -> ${parsed.origin})` };
  }

  if (isIP(host) === 0) {
    try {
      const resueltas = resolverDns ? await resolverDns(host) : await lookup(host, { all: true });
      if (!resueltas.length || resueltas.some((e) => esIpPrivada(e.address))) {
        return { permitir: false, motivo: `dominio externo resuelve a IP privada (${host})` };
      }
    } catch {
      return { permitir: false, motivo: `no se pudo resolver DNS de ${host}` };
    }
  }

  return { permitir: true };
}

function esperarMs(ms: number, senal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolver, rechazar) => {
    if (senal?.aborted) {
      rechazar(new ErrorCdpCancelado());
      return;
    }
    const alCortar = (): void => {
      clearTimeout(reloj);
      rechazar(new ErrorCdpCancelado());
    };
    const reloj = setTimeout(() => {
      senal?.removeEventListener("abort", alCortar);
      resolver();
    }, ms);
    reloj.unref();
    senal?.addEventListener("abort", alCortar, { once: true });
  });
}

function formatearArgumentoConsola(arg: unknown): string {
  if (typeof arg !== "object" || arg === null) return "";
  const obj = arg as Record<string, unknown>;
  if (typeof obj["value"] === "string") return obj["value"];
  if (typeof obj["value"] === "number" || typeof obj["value"] === "boolean") return String(obj["value"]);
  if (typeof obj["description"] === "string") return obj["description"];
  if (typeof obj["type"] === "string") return obj["type"];
  return "";
}

export interface ArgumentosVerPagina {
  url?: string;
  ruta?: string;
  vistas?: NombreDeVista[];
  captura?: boolean;
  pagina_completa?: boolean;
  esperar_ms?: number;
}

export interface OpcionesVerPagina {
  raiz: string;
  sesion: SesionBrowser;
  reglas?: () => Reglas;
  corte?: AbortSignal;
  plazoMs?: number;
  bloquearExternos?: boolean;
  resolverDns?: ResolverDns;
}

export interface SalidaVerPagina {
  resultado: Resultado;
  excepcionesJs: number;
}

/**
 * Inspecciona una pagina local (por `url` o sirviendo `ruta` de la carpeta de
 * trabajo), recolecta errores de consola/red + auditoria DOM por vista y
 * adjunta capturas JPEG efimeras via `WeakMap`.
 */
export async function verPagina(
  args: ArgumentosVerPagina,
  opciones: OpcionesVerPagina,
): Promise<SalidaVerPagina> {
  if (opciones.corte?.aborted) throw new ErrorCdpCancelado();

  const vistasCrudas = args.vistas && args.vistas.length > 0 ? args.vistas : [...VISTAS_POR_DEFECTO];
  const vistas: NombreDeVista[] = [...new Set(vistasCrudas)];
  const conCaptura = args.captura !== false;
  const paginaCompleta = args.pagina_completa === true;
  const esperarExtraMs = Math.max(0, Math.min(3_000, Math.floor(args.esperar_ms ?? 0)));
  const plazoMs = opciones.plazoMs ?? PLAZO_VER_PAGINA_MS;
  const bloquearExternos = opciones.bloquearExternos === true || process.env["ESCUADRON_NAVEGADOR_ESTRICTO"] === "1";

  let servidor: ServidorEstatico | null = null;
  let urlObjetivo: string;
  let origenObjetivo: string;
  let destinoMostrado: string;

  try {
    if (args.url?.trim()) {
      const validada = validarUrlLocal(args.url);
      urlObjetivo = validada.url.href;
      origenObjetivo = validada.origen;
      destinoMostrado = validada.url.href;
    } else if (args.ruta?.trim()) {
      servidor = await arrancarServidorEstatico({
        raiz: opciones.raiz,
        rutaInicial: args.ruta,
        ...(opciones.reglas ? { reglas: opciones.reglas } : {}),
      });
      urlObjetivo = servidor.url;
      origenObjetivo = servidor.origen;
      destinoMostrado = servidor.rutaRelativa;
    } else {
      return {
        resultado: fallido("ERROR: pasa exactamente uno de `url` o `ruta` en `ver_pagina`."),
        excepcionesJs: 0,
      };
    }
  } catch (error) {
    return {
      resultado: fallido(`ERROR: ${(error as Error).message}`),
      excepcionesJs: 0,
    };
  }

  const control = new AbortController();
  let vencioPlazo = false;
  let reloj: NodeJS.Timeout | undefined;
  const alCortarExterno = (): void => control.abort();
  if (opciones.corte?.aborted) control.abort();
  else opciones.corte?.addEventListener("abort", alCortarExterno, { once: true });

  const erroresConsola: string[] = [];
  const fallosRed: string[] = [];
  let excepcionesJs = 0;

  try {
    const salida = await opciones.sesion.enContexto(async ({ cdp, sessionId }) => {
      // El plazo de pagina cuenta desde que la pestana esta lista; el arranque en frio
      // de Edge/Chrome tiene su propio tope en `SesionBrowser` y no consume este presupuesto.
      reloj = setTimeout(() => {
        vencioPlazo = true;
        control.abort();
      }, plazoMs);
      reloj.unref();

      const bajas: Array<() => void> = [];
      const peticionesPorId = new Map<string, string>();
      const bloqueadasPorPolitica = new Set<string>();

      const agregarConsola = (linea: string): void => {
        if (erroresConsola.length < MAX_ERRORES_CONSOLA) {
          erroresConsola.push(sanearLineaDePagina(linea));
        }
      };
      const agregarRed = (linea: string): void => {
        if (fallosRed.length < MAX_FALLOS_RED) {
          fallosRed.push(sanearLineaDePagina(linea));
        }
      };

      bajas.push(
        cdp.on("Runtime.consoleAPICalled", (params, sid) => {
          if (sid !== sessionId) return;
          if (params["type"] !== "error") return;
          const argsConsola = Array.isArray(params["args"]) ? params["args"] : [];
          const texto = argsConsola.map(formatearArgumentoConsola).filter(Boolean).join(" ");
          agregarConsola(`console.error: ${texto || "(sin mensaje)"}`);
        }),
      );

      bajas.push(
        cdp.on("Runtime.exceptionThrown", (params, sid) => {
          if (sid !== sessionId) return;
          excepcionesJs++;
          const detalles =
            typeof params["exceptionDetails"] === "object" && params["exceptionDetails"] !== null
              ? (params["exceptionDetails"] as Record<string, unknown>)
              : {};
          const exc =
            typeof detalles["exception"] === "object" && detalles["exception"] !== null
              ? (detalles["exception"] as Record<string, unknown>)
              : {};
          const descripcion =
            typeof exc["description"] === "string"
              ? exc["description"].split("\n")[0] ?? ""
              : typeof detalles["text"] === "string"
                ? detalles["text"]
                : "Excepcion JS no capturada";
          const linea = typeof detalles["lineNumber"] === "number" ? ` (L${detalles["lineNumber"] + 1})` : "";
          agregarConsola(`Exception${linea}: ${descripcion}`);
        }),
      );

      bajas.push(
        cdp.on("Network.requestWillBeSent", (params, sid) => {
          if (sid !== sessionId) return;
          const reqId = typeof params["requestId"] === "string" ? params["requestId"] : "";
          const req =
            typeof params["request"] === "object" && params["request"] !== null
              ? (params["request"] as Record<string, unknown>)
              : {};
          const url = typeof req["url"] === "string" ? req["url"] : "";
          if (reqId && url) peticionesPorId.set(reqId, url);
        }),
      );

      bajas.push(
        cdp.on("Network.responseReceived", (params, sid) => {
          if (sid !== sessionId) return;
          const resp =
            typeof params["response"] === "object" && params["response"] !== null
              ? (params["response"] as Record<string, unknown>)
              : {};
          const status = typeof resp["status"] === "number" ? resp["status"] : 0;
          if (status >= 400) {
            const url = typeof resp["url"] === "string" ? resp["url"] : "(url desconocida)";
            agregarRed(`HTTP ${status} ${url}`);
          }
        }),
      );

      bajas.push(
        cdp.on("Network.loadingFailed", (params, sid) => {
          if (sid !== sessionId) return;
          if (params["canceled"] === true) return;
          const reqId = typeof params["requestId"] === "string" ? params["requestId"] : "";
          const url = peticionesPorId.get(reqId) ?? "(recurso)";
          if (bloqueadasPorPolitica.has(url)) return;
          const errorText = typeof params["errorText"] === "string" ? params["errorText"] : "loadingFailed";
          agregarRed(`${errorText} ${url}`);
        }),
      );

      bajas.push(
        cdp.on("Fetch.requestPaused", (params, sid) => {
          if (sid !== sessionId) return;
          const requestId = typeof params["requestId"] === "string" ? params["requestId"] : "";
          if (!requestId) return;
          const req =
            typeof params["request"] === "object" && params["request"] !== null
              ? (params["request"] as Record<string, unknown>)
              : {};
          const url = typeof req["url"] === "string" ? req["url"] : "";
          const metodo = typeof req["method"] === "string" ? req["method"] : "GET";
          const resourceType = typeof params["resourceType"] === "string" ? params["resourceType"] : "Other";

          void evaluarPeticionDeRed({
            url,
            metodo,
            resourceType,
            origenObjetivo,
            bloquearExternos,
            ...(opciones.resolverDns ? { resolverDns: opciones.resolverDns } : {}),
          })
            .then((decision) => {
              if (cdp.cerrado || control.signal.aborted) return;
              if (decision.permitir) {
                return cdp.enviar("Fetch.continueRequest", { requestId }, sessionId, { plazoMs: 2_000 }).catch(() => {});
              }
              bloqueadasPorPolitica.add(url);
              agregarRed(`Bloqueada (${decision.motivo ?? "politica"}): ${url}`);
              return cdp
                .enviar("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, sessionId, { plazoMs: 2_000 })
                .catch(() => {});
            })
            .catch(() => {});
        }),
      );

      try {
        const opt = { senal: control.signal, plazoMs };
        await cdp.enviar("Page.enable", {}, sessionId, opt);
        await cdp.enviar("Runtime.enable", {}, sessionId, opt);
        await cdp.enviar("Network.enable", {}, sessionId, opt);
        await cdp.enviar("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId, opt);
        await cdp.enviar(
          "Emulation.setEmulatedMedia",
          { features: [{ name: "prefers-reduced-motion", value: "reduce" }] },
          sessionId,
          opt,
        );

        const primeraVista = DIMENSIONES_VISTA[vistas[0]!];
        await cdp.enviar(
          "Emulation.setDeviceMetricsOverride",
          {
            width: primeraVista.ancho,
            height: primeraVista.alto,
            deviceScaleFactor: 1,
            mobile: primeraVista.mobile,
          },
          sessionId,
          opt,
        );

        // Registrar espera de loadEventFired ANTES de `Page.navigate` para no perderlo en paginas instantaneas.
        // Adjuntar `.catch` de inmediato evita un UnhandledPromiseRejection si `Page.navigate` falla o vence
        // el plazo mientras aun no se llego a `await cargaLista` (la promesa original sigue propagando al await).
        const cargaLista = cdp.esperarEvento("Page.loadEventFired", {
          sessionId,
          senal: control.signal,
          plazoMs,
        });
        cargaLista.catch(() => {});
        const nav = await cdp.enviar<{ errorText?: string }>("Page.navigate", { url: urlObjetivo }, sessionId, opt);
        if (typeof nav.errorText === "string" && nav.errorText) {
          throw new Error(`No se pudo cargar ${destinoMostrado}: ${nav.errorText}`);
        }
        await cargaLista;

        // Esperar fuentes con techo de 500 ms (evita colgarse si una fuente externa esta caida).
        await cdp
          .enviar(
            "Runtime.evaluate",
            {
              expression: `Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise(r => setTimeout(r, ${TECHO_FUENTES_MS}))])`,
              awaitPromise: true,
              returnByValue: true,
            },
            sessionId,
            opt,
          )
          .catch(() => {});

        if (esperarExtraMs > 0) {
          await esperarMs(esperarExtraMs, control.signal);
        }

        const auditorias: AuditoriaDeVista[] = [];
        const imagenes: ImagenDePagina[] = [];

        for (let i = 0; i < vistas.length; i++) {
          const nombreVista = vistas[i]!;
          const dim = DIMENSIONES_VISTA[nombreVista];
          if (i > 0) {
            await cdp.enviar(
              "Emulation.setDeviceMetricsOverride",
              {
                width: dim.ancho,
                height: dim.alto,
                deviceScaleFactor: 1,
                mobile: dim.mobile,
              },
              sessionId,
              opt,
            );
          }

          // Reinicio de scroll y doble rAF para layout estable en esta vista.
          await cdp.enviar(
            "Runtime.evaluate",
            {
              expression:
                "window.scrollTo(0, 0); new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))",
              awaitPromise: true,
              returnByValue: true,
            },
            sessionId,
            opt,
          );

          const evalAuditoria = await cdp.enviar<{ result?: { value?: unknown } }>(
            "Runtime.evaluate",
            { expression: scriptAuditoriaDom(dim.ancho, dim.alto), returnByValue: true },
            sessionId,
            opt,
          );
          const auditoria = normalizarAuditoria(nombreVista, evalAuditoria.result?.value, dim);
          auditorias.push(auditoria);

          if (conCaptura) {
            const paramsCaptura: Record<string, unknown> = {
              format: "jpeg",
              quality: CALIDAD_JPEG_PAGINA,
            };
            let altoCapturado = dim.alto;
            if (paginaCompleta) {
              altoCapturado = Math.max(1, Math.min(auditoria.scrollHeight || dim.alto, ALTO_MAX_PAGINA_COMPLETA));
              paramsCaptura["captureBeyondViewport"] = true;
              paramsCaptura["clip"] = { x: 0, y: 0, width: dim.ancho, height: altoCapturado, scale: 1 };
            }
            const captura = await cdp.enviar<{ data?: string }>("Page.captureScreenshot", paramsCaptura, sessionId, opt);
            if (typeof captura.data === "string" && captura.data.length > 0) {
              imagenes.push({
                vista: nombreVista,
                ancho: dim.ancho,
                alto: altoCapturado,
                mimeType: "image/jpeg",
                base64: captura.data,
              });
            }
          }
        }

        const evalUrl = await cdp
          .enviar<{ result?: { value?: unknown } }>(
            "Runtime.evaluate",
            { expression: "window.location.href", returnByValue: true },
            sessionId,
            opt,
          )
          .catch(() => ({ result: { value: urlObjetivo } }));
        const urlFinal =
          typeof evalUrl.result?.value === "string" && evalUrl.result.value ? evalUrl.result.value : urlObjetivo;

        const titulo = auditorias[0]?.titulo ?? "";
        const notaFallbackSubcarpeta =
          servidor !== null && servidor.usoFallbackSubcarpeta() && servidor.subcarpetaFallback !== null
            ? `rutas absolutas '/...' no encontradas en la raiz se resolvieron desde '${servidor.subcarpetaFallback}/'.`
            : undefined;

        const informe = formatearInformePagina({
          destinoMostrado,
          urlFinal: servidor !== null ? `${servidor.rutaRelativa} (${urlFinal})` : urlFinal,
          titulo,
          vistas: auditorias,
          conCapturas: imagenes.length > 0,
          paginaCompleta,
          erroresConsola,
          fallosRed,
          ...(notaFallbackSubcarpeta !== undefined ? { notaFallbackSubcarpeta } : {}),
        });

        return {
          resultado: imagenes.length > 0 ? conImagenes(informe, imagenes) : informe,
          excepcionesJs,
        };
      } finally {
        for (const baja of bajas) baja();
      }
    }, control.signal);

    return salida;
  } catch (error) {
    if (opciones.corte?.aborted) throw new Error("Interrumpido por el usuario.");
    if (vencioPlazo) {
      return {
        resultado: fallido(
          `ERROR: \`ver_pagina\` tardo mas de ${Math.round(plazoMs / 1000)} s cargando ${destinoMostrado} y se corto.`,
        ),
        excepcionesJs,
      };
    }
    if (error instanceof ErrorCdpCancelado) {
      throw new Error("Interrumpido por el usuario.");
    }
    return {
      resultado: fallido(`ERROR en \`ver_pagina\` (${destinoMostrado}): ${(error as Error).message}`),
      excepcionesJs,
    };
  } finally {
    clearTimeout(reloj);
    opciones.corte?.removeEventListener("abort", alCortarExterno);
    if (servidor !== null) await servidor.cerrar();
  }
}
