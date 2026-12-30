/**
 * Micro-servidor HTTP estatico efimero en `127.0.0.1:0` para `ver_pagina(ruta)`.
 *
 * Evita levantar y matar servidores manuales con `correr` cuando el agente crea
 * una landing o sitio estatico (`index.html`, `dist/index.html`).
 *
 * Reglas de seguridad inmutables:
 *  - Confinado estrictamente a `caja.raiz` (sin `--add-dir` ni symlinks/junctions
 *    que apunten fuera de `raizReal`).
 *  - Bloquea `.git/`, `esSecreto()` y reglas `deny` de `escuadron.json` consultando
 *    tanto `ver_pagina(<rel>)` como `leer_archivo(<rel>)`.
 *  - Sin listado de directorios (`403`).
 *  - `Cache-Control: no-store` en todas las respuestas para que ediciones seguidas
 *    nunca sirvan CSS/JS cacheado.
 */

import { readFileSync, realpathSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";

import { esSecreto } from "../lectura.js";
import { leerReglas, reglaQueBloquea } from "../permisos.js";
import type { Reglas } from "../permisos.js";

const MIME: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const TOPE_ARCHIVO_ESTATICO = 20 * 1024 * 1024;

function dentroDe(raiz: string, destino: string): boolean {
  const rel = path.relative(raiz, destino);
  return !path.isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${path.sep}`);
}

function tipoMime(ruta: string): string {
  return MIME[path.extname(ruta).toLowerCase()] ?? "application/octet-stream";
}

function tieneSegmentoProhibido(segmentos: readonly string[]): boolean {
  return segmentos.some((s) => s === ".." || s.toLowerCase() === ".git");
}

function normalizarRelativa(raiz: string, rutaAbsoluta: string): string {
  return path.relative(raiz, rutaAbsoluta).split(path.sep).join("/");
}

type ResolucionArchivo =
  | { ok: true; rutaAbsoluta: string; rutaRelativa: string }
  | { ok: false; estado: 400 | 403 | 404; motivo: string };

function validarArchivoEnRaiz(
  raiz: string,
  raizReal: string,
  base: string,
  segmentos: readonly string[],
  reglas: Reglas,
): ResolucionArchivo {
  if (segmentos.length === 0) {
    return { ok: false, estado: 403, motivo: "Listado de directorios prohibido." };
  }
  if (tieneSegmentoProhibido(segmentos)) {
    return { ok: false, estado: 403, motivo: "Acceso denegado a ruta prohibida." };
  }

  const candidata = path.resolve(base, ...segmentos);
  if (!dentroDe(raiz, candidata)) {
    return { ok: false, estado: 403, motivo: "Ruta fuera de la carpeta de trabajo." };
  }

  const info = statSync(candidata, { throwIfNoEntry: false });
  if (!info) {
    return { ok: false, estado: 404, motivo: "Archivo no encontrado." };
  }

  let real: string;
  try {
    real = realpathSync.native(candidata);
  } catch {
    return { ok: false, estado: 403, motivo: "No se pudo verificar la ruta real del archivo." };
  }
  if (!dentroDe(raizReal, real)) {
    return { ok: false, estado: 403, motivo: "Enlace simbolico fuera de la carpeta de trabajo." };
  }

  const rel = normalizarRelativa(raiz, candidata);
  const relReal = normalizarRelativa(raizReal, real);
  for (const r of [rel, relReal]) {
    const partes = r.split("/").filter(Boolean);
    if (tieneSegmentoProhibido(partes)) {
      return { ok: false, estado: 403, motivo: "Acceso denegado a .git." };
    }
    if (esSecreto(r)) {
      return { ok: false, estado: 403, motivo: "Acceso denegado a archivo secreto." };
    }
    const bloqueoVer = reglaQueBloquea(reglas, "ver_pagina", { ruta: r });
    if (bloqueoVer !== null) {
      return { ok: false, estado: 403, motivo: `Bloqueado por regla ${bloqueoVer}.` };
    }
    const bloqueoLeer = reglaQueBloquea(reglas, "leer_archivo", { ruta: r });
    if (bloqueoLeer !== null) {
      return { ok: false, estado: 403, motivo: `Bloqueado por regla ${bloqueoLeer}.` };
    }
  }

  if (info.isDirectory()) {
    return { ok: false, estado: 403, motivo: "Listado de directorios prohibido." };
  }
  if (!info.isFile()) {
    return { ok: false, estado: 403, motivo: "Solo se sirven archivos regulares." };
  }
  if (info.size > TOPE_ARCHIVO_ESTATICO) {
    return { ok: false, estado: 403, motivo: "El archivo supera el tamano maximo permitido." };
  }

  return { ok: true, rutaAbsoluta: real, rutaRelativa: rel };
}

export interface ServidorEstatico {
  /** URL exacta del archivo inicial servido en `127.0.0.1:<puerto>/...`. */
  readonly url: string;
  /** Origen `http://127.0.0.1:<puerto>` permitido por la politica de red. */
  readonly origen: string;
  /** Ruta relativa normalizada del archivo inicial. */
  readonly rutaRelativa: string;
  /** Subcarpeta de fallback (ej. `"dist"`), o `null` si `ruta` esta en la raiz. */
  readonly subcarpetaFallback: string | null;
  /** Si alguna peticion absoluta `/...` se resolvio usando la subcarpeta de build. */
  usoFallbackSubcarpeta(): boolean;
  /** Cierra el servidor y toda conexion keep-alive abierta. */
  cerrar(): Promise<void>;
}

export interface OpcionesServidorEstatico {
  raiz: string;
  rutaInicial: string;
  /** Lectura viva de `escuadron.json`; por defecto lee desde `raiz`. */
  reglas?: () => Reglas;
}

/**
 * Valida `rutaInicial` dentro de `raiz` y levanta un servidor HTTP efimero en
 * `127.0.0.1:0` confinado estrictamente a esa carpeta de trabajo.
 */
export async function arrancarServidorEstatico(opciones: OpcionesServidorEstatico): Promise<ServidorEstatico> {
  const raiz = path.resolve(opciones.raiz);
  const raizReal = realpathSync.native(raiz);
  const obtenerReglas = opciones.reglas ?? (() => leerReglas(raiz));

  const cruda = opciones.rutaInicial.trim();
  if (!cruda || cruda.includes("\0")) {
    throw new Error(`Ruta invalida para ver_pagina: "${opciones.rutaInicial}".`);
  }
  if (path.isAbsolute(cruda) || /^[a-zA-Z]:[\\/]/.test(cruda) || cruda.startsWith("~")) {
    throw new Error(
      `\`ver_pagina\` solo sirve rutas relativas dentro de la carpeta de trabajo (${raiz}), no "${opciones.rutaInicial}".`,
    );
  }

  const segmentosInicial = cruda.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").split("/").filter(Boolean);
  const validacionInicial = validarArchivoEnRaiz(raiz, raizReal, raiz, segmentosInicial, obtenerReglas());
  if ("motivo" in validacionInicial) {
    throw new Error(`No se puede servir "${opciones.rutaInicial}": ${validacionInicial.motivo}`);
  }

  const rutaRelativa = validacionInicial.rutaRelativa;
  const dirRelativo = path.posix.dirname(rutaRelativa);
  const subcarpetaFallback = dirRelativo !== "." && dirRelativo !== "" ? dirRelativo : null;
  const dirFallbackAbs = subcarpetaFallback !== null ? path.resolve(raiz, subcarpetaFallback) : null;
  let huboFallback = false;

  const servidor = http.createServer((req, res) => {
    const responderError = (estado: number, mensaje: string): void => {
      res.writeHead(estado, {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : mensaje);
    };

    if (req.method !== "GET" && req.method !== "HEAD") {
      responderError(405, "Metodo no permitido.");
      return;
    }

    const crudaUrl = req.url ?? "/";
    if (!crudaUrl.startsWith("/")) {
      responderError(400, "URL invalida.");
      return;
    }
    const sinQuery = crudaUrl.split(/[?#]/, 1)[0] ?? "/";
    const pathnameCrudo = sinQuery;

    // Decodificar segmento a segmento para detectar `%2e%2e`, `%2f`, `%5c` o `\0` sin normalizarlos antes.
    const segmentosCrudos = pathnameCrudo.split("/").filter((s) => s.length > 0);
    const segmentos: string[] = [];
    for (const seg of segmentosCrudos) {
      let decodificado: string;
      try {
        decodificado = decodeURIComponent(seg);
      } catch {
        responderError(400, "Ruta mal codificada.");
        return;
      }
      if (decodificado.includes("\0") || decodificado.includes("/") || decodificado.includes("\\")) {
        responderError(403, "Segmento de ruta invalido.");
        return;
      }
      if (decodificado === ".") continue;
      segmentos.push(decodificado);
    }

    const reglasActuales = obtenerReglas();
    let resuelto = validarArchivoEnRaiz(raiz, raizReal, raiz, segmentos, reglasActuales);

    // Fallback seguro a la subcarpeta de build (ej. `dist/index.html` pidiendo `/assets/app.js`).
    if ("motivo" in resuelto && resuelto.estado === 404 && dirFallbackAbs !== null && segmentos.length > 0) {
      const enSubcarpeta = validarArchivoEnRaiz(raiz, raizReal, dirFallbackAbs, segmentos, reglasActuales);
      if (!("motivo" in enSubcarpeta)) {
        huboFallback = true;
        resuelto = enSubcarpeta;
      } else if (enSubcarpeta.estado === 403) {
        resuelto = enSubcarpeta;
      }
    }

    if ("motivo" in resuelto) {
      responderError(resuelto.estado, resuelto.motivo);
      return;
    }

    let contenido: Buffer;
    try {
      contenido = readFileSync(resuelto.rutaAbsoluta);
    } catch {
      responderError(500, "No se pudo leer el archivo.");
      return;
    }

    res.writeHead(200, {
      "content-type": tipoMime(resuelto.rutaAbsoluta),
      "content-length": String(contenido.byteLength),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : contenido);
  });

  await new Promise<void>((resolver, rechazar) => {
    servidor.once("error", rechazar);
    servidor.listen(0, "127.0.0.1", () => {
      servidor.off("error", rechazar);
      resolver();
    });
  });

  const direccion = servidor.address();
  if (direccion === null || typeof direccion === "string") {
    servidor.close();
    throw new Error("El servidor estatico no obtuvo un puerto TCP valido.");
  }

  const origen = `http://127.0.0.1:${direccion.port}`;
  const rutaCodificada = rutaRelativa.split("/").map(encodeURIComponent).join("/");
  const url = `${origen}/${rutaCodificada}`;

  return {
    url,
    origen,
    rutaRelativa,
    subcarpetaFallback,
    usoFallbackSubcarpeta: () => huboFallback,
    cerrar: () =>
      new Promise<void>((resolver) => {
        servidor.closeAllConnections?.();
        servidor.close(() => resolver());
      }),
  };
}
