/**
 * Como dice la ventana lo que hace cada herramienta, conjugado como en Claude
 * Code (usuario, 03-11-2026): «Editando estilo.css» mientras corre, «Editado
 * estilo.css +10 −13» al acabar (en participio desde el 18-11, como alli: «dice
 * leyendo, después de leer, leído»). Si fallo, el infinitivo: «Editado … falló»
 * se contradice, y lo que fallo no se hizo. La linea del grupo cuenta en
 * preterito («Leyó 3 archivos»: `resumenDeRacha`).
 *
 * Y que cierra cada evento de lo que el turno tiene abierto en el hilo, la fila
 * «Pensando…» y el parrafo que llega (`queCierra`).
 *
 * Aparte de `ventana.ts` y sin DOM, para probarlo (`pruebas/filas.test.ts`).
 */

import type { CambioDeArchivo, DatosDeResultado, EventoDeVentana, QueEsElTramo } from "../eventos.js";

export interface Conjugacion {
  haciendo: string;
  hecho: string;
  fallido: string;
}

/**
 * Los nombres son los de `HERRAMIENTAS` (`src/herramientas.ts`), que la ventana
 * no puede importar: no es Node. Que no falte ninguna lo mira la prueba; una
 * que faltara saldria con su nombre crudo. `correr` no esta: su linea dice lo
 * que hace (su descripcion) o el comando (`partesDeLinea`).
 */
export const VERBOS: Record<string, Conjugacion> = {
  leer_archivo: { haciendo: "Leyendo", hecho: "Leído", fallido: "Leer" },
  escribir_archivo: { haciendo: "Escribiendo", hecho: "Escrito", fallido: "Escribir" },
  editar_archivo: { haciendo: "Editando", hecho: "Editado", fallido: "Editar" },
  mover: { haciendo: "Moviendo", hecho: "Movido", fallido: "Mover" },
  borrar: { haciendo: "Borrando", hecho: "Borrado", fallido: "Borrar" },
  buscar: { haciendo: "Buscando", hecho: "Buscado", fallido: "Buscar" },
  ver_codigo: { haciendo: "Analizando", hecho: "Analizado", fallido: "Analizar" },
  listar: { haciendo: "Listando", hecho: "Listado", fallido: "Listar" },
  memoria: { haciendo: "Actualizando memoria", hecho: "Actualizada memoria", fallido: "Actualizar memoria" },
  leer_url: { haciendo: "Consultando", hecho: "Consultado", fallido: "Consultar" },
  explorar: { haciendo: "Explorando", hecho: "Explorado", fallido: "Explorar" },
  leer_skill: { haciendo: "Cargando skill", hecho: "Cargado skill", fallido: "Cargar skill" },
  ver_pagina: { haciendo: "Viendo", hecho: "Visto", fallido: "Ver" },
  // Solo sale cuando el bucle lo frena (`frenoSinCorrer`): siempre fallido.
  terminar: { haciendo: "Terminando", hecho: "Terminado", fallido: "Terminar" },
};

/** `escribir_archivo` donde no habia nada: crear, no escribir. */
const CREAR: Conjugacion = { haciendo: "Creando", hecho: "Creado", fallido: "Crear" };

/** Las tres acciones de `memoria`, para no repetir «Actualizada memoria guardar …». */
const MEMORIA: Record<"guardar" | "borrar" | "listar", Conjugacion> = {
  guardar: { haciendo: "Guardando en memoria", hecho: "Guardado en memoria", fallido: "Guardar en memoria" },
  borrar: { haciendo: "Borrando de memoria", hecho: "Borrado de memoria", fallido: "Borrar de memoria" },
  listar: { haciendo: "Consultando memoria", hecho: "Consultada memoria", fallido: "Consultar memoria" },
};

function accionDeMemoria(pista: string): { accion: "guardar" | "borrar" | "listar" | null; id: string } {
  const limpia = pista.trim();
  const espacio = limpia.indexOf(" ");
  const cabeza = (espacio === -1 ? limpia : limpia.slice(0, espacio)).toLowerCase();
  const resto = espacio === -1 ? "" : limpia.slice(espacio + 1).trim();
  if (cabeza === "guardar" || cabeza === "borrar" || cabeza === "listar") {
    return { accion: cabeza, id: resto };
  }
  return { accion: null, id: limpia };
}

/** El hostname de una URL para la frase del grupo; si no parsea, la pista tal cual. */
function dominioDe(pista: string): string {
  const limpia = pista.trim();
  try {
    return new URL(limpia).hostname || limpia;
  } catch {
    return limpia;
  }
}

export type EstadoDeFila = "corriendo" | "bien" | "falla" | "sigue";

/** `archivoNuevo`: lo que dijo el `herramienta`, o el `creado` del cambio al acabar. */
export function verbo(nombre: string, estado: EstadoDeFila, archivoNuevo: boolean): string {
  const conjugacion = nombre === "escribir_archivo" && archivoNuevo ? CREAR : VERBOS[nombre];
  if (!conjugacion) return nombre;
  if (estado === "corriendo") return conjugacion.haciendo;
  return estado === "falla" ? conjugacion.fallido : conjugacion.hecho;
}

/**
 * La carpeta de trabajo en palabras: `listar` sin carpeta, o con `.`, es ella, y
 * «Listó .» no se entiende [su captura, 18-11]. Otra cualquiera, tal cual.
 */
export function carpetaDicha(pista: string): string {
  return /^\s*(\.[\\/]?)?\s*$/.test(pista) ? "la carpeta" : pista;
}

/** Las partes de la linea de una herramienta, como la monta la ventana. */
export interface PartesDeLinea {
  /** «Leyó», «Editando»…; null en un comando, que no se conjuga. */
  verbo: string | null;
  /** La ruta, el patron, lo que hace un comando o el comando. */
  objeto: string;
  /** El objeto es un comando tal cual: va en la letra del codigo, con su `$`. */
  codigo: boolean;
}

/**
 * La linea gris de una herramienta, como en Claude Code (usuario, 18-11-2026, con
 * su captura: «Leído real-ventana.png ›»): el verbo conjugado y lo que toca. Un
 * comando con su descripcion dice lo que hace, en la letra de la ventana; sin ella
 * (un hilo de antes, un modelo que no la pone), el comando, en la del codigo.
 */
export function partesDeLinea(
  herramienta: { nombre: string; pista: string; descripcion?: string },
  estado: EstadoDeFila,
  nuevo: boolean,
): PartesDeLinea {
  const { nombre, pista, descripcion } = herramienta;
  if (nombre === "correr") {
    return descripcion ? { verbo: null, objeto: descripcion, codigo: false } : { verbo: null, objeto: pista, codigo: true };
  }
  if (nombre === "memoria") {
    const { accion, id } = accionDeMemoria(pista);
    const conj = accion ? MEMORIA[accion] : VERBOS["memoria"]!;
    const dicho = estado === "corriendo" ? conj.haciendo : estado === "falla" ? conj.fallido : conj.hecho;
    return { verbo: dicho, objeto: accion === "listar" ? "" : id, codigo: false };
  }
  const objeto = nombre === "listar" ? carpetaDicha(pista) : pista;
  return { verbo: verbo(nombre, estado, nuevo), objeto, codigo: false };
}

/**
 * Lo que va junto a la ruta: «+10» y «−13» (el menos de verdad, U+2212, como en
 * Claude), sin el lado que es cero. `texto` null si no cambio nada: «+0 −0» es
 * ruido, y la fila lo dice en palabras.
 */
export function cuentas(cambio: CambioDeArchivo): { texto: [string | null, string | null] | null; aproximado: boolean } {
  const { anadidas, quitadas, aproximado } = cambio;
  if (anadidas === 0 && quitadas === 0) return { texto: null, aproximado };
  return {
    texto: [
      anadidas ? `+${anadidas.toLocaleString("es")}` : null,
      quitadas ? `−${quitadas.toLocaleString("es")}` : null,
    ],
    aproximado,
  };
}

/** El texto de un resultado sin los tramos de un tipo, por sus datos (`DatosDeResultado.tramos`). */
function sinTramos(texto: string, datos: DatosDeResultado, quitar: QueEsElTramo): string {
  let queda = "";
  let desde = 0;
  for (const { es, largo } of datos.tramos) {
    if (es !== quitar) queda += texto.slice(desde, desde + largo);
    desde += largo;
  }
  return queda + texto.slice(desde);
}

/** Lo que la fila de una herramienta ensena al acabar (`ventana.ts` lo monta en el DOM). */
export interface FilaAcabada {
  estado: Exclude<EstadoDeFila, "corriendo">;
  /** Lo que va junto a la ruta: «salida 0», «en segundo plano», «falló»; `salida` lo colorea. */
  meta: { texto: string; salida?: "bien" | "falla" } | null;
  /**
   * Lo que se ensena al abrirla: con un cambio, lo que el diff no dice (los errores
   * nuevos, el aviso de los saltos de linea), o null si no queda nada; sin el, la
   * salida, sin la linea del codigo, que ya va junto al comando.
   */
  cuerpo: string | null;
}

/**
 * Como acaba la fila de un `resultado`, por sus datos y nunca por su texto: si fallo,
 * con que codigo acabo, si sigue en segundo plano y que tramos no se repiten. Hasta el
 * 15-11-2026 todo eso se buscaba en el texto (`src/ventana/salida.ts`, y aqui
 * `restoDelResultado`).
 */
export function filaAcabada(evento: {
  texto: string;
  datos: DatosDeResultado;
  cambio?: CambioDeArchivo;
}): FilaAcabada {
  const { datos } = evento;
  const codigo = datos.correr?.codigo ?? null;
  const sigue = datos.correr?.segundoPlano === true && !datos.fallo;
  const estado = sigue ? "sigue" : datos.fallo ? "falla" : "bien";
  const meta: FilaAcabada["meta"] = sigue
    ? { texto: "en segundo plano" }
    : codigo !== null
      ? { texto: `salida ${codigo}`, salida: codigo === 0 ? "bien" : "falla" }
      : datos.fallo
        ? { texto: "falló", salida: "falla" }
        : null;
  if (evento.cambio) return { estado, meta, cuerpo: sinTramos(evento.texto, datos, "loDiceElDiff").trim() || null };
  return { estado, meta, cuerpo: sinTramos(evento.texto, datos, "codigo") || "(sin salida)" };
}

// ── Lo leido, en columnas ───────────────────────────────────────

/** Una linea leida: su numero y su texto tal cual, con su sangria. */
export interface LineaLeida {
  n: number;
  texto: string;
}

/** Como numera `leerArchivo` (`caja.ts`): el numero relleno hasta 5 y un `|`. */
const NUMERADA = /^ *(\d{1,7})\|(.*)$/;
/** Su primera linea, «a.ts: lineas 1-25 de 140»: el trozo ya lo dice la fila. */
const CABECERA = /^.+: lineas \d+-\d+ de \d+$/;

/**
 * Lo que devolvio una lectura, partido en numero y linea para pintarlo en dos
 * columnas, como Claude Code (usuario, 19-11-2026, con su captura): el relleno
 * del numero es para el modelo, que asi distingue el margen de la sangria, y en
 * la ventana empujaba el codigo a la derecha. Lo de antes (el aviso de un archivo
 * con claves, el de un texto que da ordenes) y lo de despues («quedan 8 lineas»)
 * se quedan como texto. null si no hay ninguna linea numerada: se ensena tal cual.
 */
export function lineasLeidas(texto: string): { antes: string; lineas: LineaLeida[]; despues: string } | null {
  const filas = texto.split("\n");
  const primera = filas.findIndex((f) => NUMERADA.test(f));
  if (primera === -1) return null;
  let ultima = primera;
  while (ultima + 1 < filas.length && NUMERADA.test(filas[ultima + 1]!)) ultima++;
  const lineas = filas.slice(primera, ultima + 1).map((f) => {
    const [, n, linea] = NUMERADA.exec(f)!;
    return { n: Number(n), texto: linea! };
  });
  return {
    antes: filas.slice(0, primera).filter((f) => !CABECERA.test(f)).join("\n").trim(),
    lineas,
    despues: filas.slice(ultima + 1).join("\n").trim(),
  };
}

// ── Lo seguido, en una frase ────────────────────────────────────

/** El nombre del archivo, sin su carpeta: una frase corta, y la fila ya lleva la ruta entera. */
export function nombreDe(ruta: string): string {
  return ruta.split(/[\\/]/).filter(Boolean).at(-1) ?? ruta;
}

/** Lo mas largo de un patron de `buscar` que sale en una frase. */
export const BUSQUEDA_MAX = 30;

export function patronCorto(patron: string): string {
  return patron.length > BUSQUEDA_MAX ? `${patron.slice(0, BUSQUEDA_MAX - 1)}…` : patron;
}

/** Una fila de herramienta, para la frase de su grupo. */
export interface PiezaDeRacha {
  nombre: string;
  pista: string;
  estado: EstadoDeFila;
  /** `escribir_archivo` donde no habia nada. */
  nuevo: boolean;
  /** Lo que cambio, si escribio de verdad (el `cambio` de su resultado). */
  anadidas?: number;
  quitadas?: number;
}

/** Un trozo de la frase: la ruta y las cuentas van aparte para pintarlas con su letra y su color. */
export interface TramoDeResumen {
  es: "texto" | "ruta" | "mas" | "menos";
  texto: string;
  /** La ruta entera, para el `title` de una `ruta`. */
  completa?: string;
}

/** Cada cosa que se hizo, en el orden en que paso por primera vez. */
type Hecho =
  | { es: "comandos"; n: number }
  | { es: "leidos"; rutas: string[] }
  | { es: "listados"; rutas: string[] }
  | { es: "movidos"; rutas: string[] }
  | { es: "borrados"; rutas: string[] }
  | { es: "busquedas"; patrones: string[] }
  | { es: "analisis"; n: number }
  | { es: "exploraciones"; n: number }
  | { es: "paginas"; urls: string[] }
  | { es: "vistasPagina"; destinos: string[] }
  | { es: "memoria"; modificada: boolean }
  | { es: "skills"; nombres: string[] }
  | { es: "escritos"; archivos: Map<string, { nuevo: boolean; anadidas: number; quitadas: number }> }
  | { es: "otras"; nombres: string[] };

/**
 * Las herramientas seguidas de un turno, en una frase: «Ejecutó 2 comandos y editó
 * espera.test.ts +101 −52», como la linea plegable de Claude Code (usuario, 18-11).
 *
 * Solo lo que ya acabo: lo que corre aun no lo hizo, y ya lo dice la linea de
 * actividad. Un comando que fallo se ejecuto igual; una edicion que fallo no edito
 * nada: no se cuenta como hecha, va en `fallaron`. Un `terminar` frenado no es
 * trabajo (es el bucle diciendole que verifique): ni una cosa ni otra.
 */
export function resumenDeRacha(piezas: PiezaDeRacha[]): { tramos: TramoDeResumen[]; fallaron: number } {
  const trabajo = piezas.filter((p) => p.nombre !== "terminar");
  const fallaron = trabajo.filter((p) => p.estado === "falla").length;
  const hechos: Hecho[] = [];
  const de = <E extends Hecho["es"]>(es: E, nuevo: () => Extract<Hecho, { es: E }>): Extract<Hecho, { es: E }> => {
    const ya = hechos.find((h): h is Extract<Hecho, { es: E }> => h.es === es);
    if (ya) return ya;
    const hecho = nuevo();
    hechos.push(hecho);
    return hecho;
  };
  const sinRepetir = (lista: string[], valor: string): void => {
    if (!lista.includes(valor)) lista.push(valor);
  };

  for (const p of trabajo) {
    if (p.estado === "corriendo") continue;
    if (p.nombre === "correr") {
      de("comandos", () => ({ es: "comandos", n: 0 })).n++;
      continue;
    }
    if (p.estado === "falla") continue;
    switch (p.nombre) {
      case "leer_archivo":
        sinRepetir(de("leidos", () => ({ es: "leidos", rutas: [] })).rutas, p.pista);
        break;
      case "listar":
        sinRepetir(de("listados", () => ({ es: "listados", rutas: [] })).rutas, p.pista);
        break;
      case "mover":
        sinRepetir(de("movidos", () => ({ es: "movidos", rutas: [] })).rutas, p.pista);
        break;
      case "borrar":
        sinRepetir(de("borrados", () => ({ es: "borrados", rutas: [] })).rutas, p.pista);
        break;
      case "buscar":
        de("busquedas", () => ({ es: "busquedas", patrones: [] })).patrones.push(p.pista);
        break;
      case "ver_codigo":
        de("analisis", () => ({ es: "analisis", n: 0 })).n++;
        break;
      case "explorar":
        de("exploraciones", () => ({ es: "exploraciones", n: 0 })).n++;
        break;
      case "leer_url":
        sinRepetir(de("paginas", () => ({ es: "paginas", urls: [] })).urls, p.pista);
        break;
      case "ver_pagina":
        sinRepetir(de("vistasPagina", () => ({ es: "vistasPagina", destinos: [] })).destinos, p.pista.replace(/\s*\([^)]*\)$/, "").trim() || p.pista);
        break;
      case "memoria": {
        const mem = de("memoria", () => ({ es: "memoria", modificada: false }));
        if (accionDeMemoria(p.pista).accion !== "listar") mem.modificada = true;
        break;
      }
      case "leer_skill":
        sinRepetir(de("skills", () => ({ es: "skills", nombres: [] })).nombres, p.pista);
        break;
      case "escribir_archivo":
      case "editar_archivo": {
        // Por archivo: el que se creo en esta racha sigue siendo «creado» aunque luego se edite.
        const archivos = de("escritos", () => ({ es: "escritos", archivos: new Map() })).archivos;
        const ya = archivos.get(p.pista) ?? { nuevo: p.nombre === "escribir_archivo" && p.nuevo, anadidas: 0, quitadas: 0 };
        ya.anadidas += p.anadidas ?? 0;
        ya.quitadas += p.quitadas ?? 0;
        archivos.set(p.pista, ya);
        break;
      }
      default:
        sinRepetir(de("otras", () => ({ es: "otras", nombres: [] })).nombres, p.nombre);
    }
  }

  const frases = hechos.flatMap((h) => fraseDe(h));
  if (!frases.length && piezas.length === 1) return { tramos: lineaSola(piezas[0]!), fallaron };
  if (!frases.length) {
    const n = trabajo.length;
    return { tramos: [{ es: "texto", texto: `${n} ${n === 1 ? "herramienta" : "herramientas"}` }], fallaron };
  }
  const tramos: TramoDeResumen[] = [];
  frases.forEach((frase, i) => {
    if (i > 0) tramos.push({ es: "texto", texto: i === frases.length - 1 ? " y " : ", " });
    tramos.push(...frase);
  });
  const primero = tramos[0]!;
  tramos[0] = { ...primero, texto: primero.texto.charAt(0).toUpperCase() + primero.texto.slice(1) };
  return { tramos, fallaron };
}

const texto = (t: string): TramoDeResumen => ({ es: "texto", texto: t });
const ruta = (completa: string): TramoDeResumen => ({ es: "ruta", texto: nombreDe(completa), completa });

/** Las que toman la ruta de un archivo: su nombre va como ruta, con la entera en el `title`. */
const CON_ARCHIVO = new Set(["leer_archivo", "escribir_archivo", "editar_archivo", "mover", "borrar"]);

/**
 * Un grupo de una sola herramienta que no hizo nada contable (fallo, o un `terminar`
 * frenado): su linea, «Leer no-existe.css», como la dice su fila. Desde el 18-11 hay
 * grupo desde la primera herramienta (como en Claude Code), y esto es lo normal.
 */
function lineaSola(pieza: PiezaDeRacha): TramoDeResumen[] {
  const { verbo: conjugado, objeto } = partesDeLinea(pieza, pieza.estado, pieza.nuevo);
  if (!conjugado) return [texto(objeto)];
  if (!objeto) return [texto(conjugado)];
  const lugar = CON_ARCHIVO.has(pieza.nombre)
    ? ruta(objeto)
    : texto(pieza.nombre === "buscar" ? `«${patronCorto(objeto)}»` : objeto);
  return [texto(`${conjugado} `), lugar];
}

/** «verbo nombre» con uno, «verbo N cosas» con varios. */
function unoOVarios(verbo: string, rutas: string[], cosas: string): TramoDeResumen[] {
  return rutas.length === 1 ? [texto(`${verbo} `), ruta(rutas[0]!)] : [texto(`${verbo} ${rutas.length} ${cosas}`)];
}

/** Las cuentas detras de lo escrito, sin el lado que es cero (`cuentas`). */
function conCuentas(anadidas: number, quitadas: number): TramoDeResumen[] {
  const { texto: dichas } = cuentas({ creado: false, anadidas, quitadas, tramos: [], sinEnsenar: 0, aproximado: false });
  if (!dichas) return [];
  const [mas, menos] = dichas;
  return [
    ...(mas ? [texto(" "), { es: "mas" as const, texto: mas }] : []),
    ...(menos ? [texto(" "), { es: "menos" as const, texto: menos }] : []),
  ];
}

/** Lo escrito, separado en creado y editado, cada uno con sus cuentas. */
function escritos(archivos: Map<string, { nuevo: boolean; anadidas: number; quitadas: number }>): TramoDeResumen[][] {
  const frases: TramoDeResumen[][] = [];
  for (const nuevo of [true, false]) {
    const estos = [...archivos].filter(([, a]) => a.nuevo === nuevo);
    if (!estos.length) continue;
    const verbo = nuevo ? "creó" : "editó";
    const anadidas = estos.reduce((suma, [, a]) => suma + a.anadidas, 0);
    const quitadas = estos.reduce((suma, [, a]) => suma + a.quitadas, 0);
    frases.push([...unoOVarios(verbo, estos.map(([r]) => r), "archivos"), ...conCuentas(anadidas, quitadas)]);
  }
  return frases;
}

function fraseDe(hecho: Hecho): TramoDeResumen[][] {
  switch (hecho.es) {
    case "comandos":
      return [[texto(hecho.n === 1 ? "ejecutó un comando" : `ejecutó ${hecho.n} comandos`)]];
    case "leidos":
      return [unoOVarios("leyó", hecho.rutas, "archivos")];
    case "listados":
      return [
        hecho.rutas.length === 1
          ? [texto(`listó ${carpetaDicha(hecho.rutas[0]!)}`)]
          : [texto(`listó ${hecho.rutas.length} carpetas`)],
      ];
    case "movidos":
      return [unoOVarios("movió", hecho.rutas, "archivos")];
    case "borrados":
      return [unoOVarios("borró", hecho.rutas, "archivos")];
    case "busquedas":
      return [
        hecho.patrones.length === 1
          ? [texto(`buscó «${patronCorto(hecho.patrones[0]!)}»`)]
          : [texto(`hizo ${hecho.patrones.length} búsquedas`)],
      ];
    case "analisis":
      return [[texto(hecho.n === 1 ? "analizó el código" : `analizó el código ${hecho.n} veces`)]];
    case "exploraciones":
      return [[texto(hecho.n === 1 ? "exploró el proyecto" : `hizo ${hecho.n} exploraciones`)]];
    case "paginas":
      return [
        hecho.urls.length === 1
          ? [texto(`consultó ${dominioDe(hecho.urls[0]!)}`)]
          : [texto(`consultó ${hecho.urls.length} páginas`)],
      ];
    case "vistasPagina":
      return [
        hecho.destinos.length === 1
          ? [texto(`inspeccionó ${hecho.destinos[0]!}`)]
          : [texto(`inspeccionó ${hecho.destinos.length} páginas`)],
      ];
    case "memoria":
      return [[texto(hecho.modificada ? "actualizó la memoria" : "consultó la memoria")]];
    case "skills":
      return [
        hecho.nombres.length === 1
          ? [texto(`cargó el skill ${hecho.nombres[0]!}`)]
          : [texto(`cargó ${hecho.nombres.length} skills`)],
      ];
    case "escritos":
      return escritos(hecho.archivos);
    case "otras":
      return [[texto(`usó ${hecho.nombres.join(", ")}`)]];
    default: {
      const sinDecir: never = hecho;
      void sinDecir;
      return [];
    }
  }
}

/** Lo que un evento cierra de lo que el turno tiene abierto en el hilo (`queCierra`). */
export interface Cierre {
  /** La fila «Pensando…»: cerrada dice «Pensó», y lo que piense despues va en otra. */
  pensamiento: boolean;
  /** El parrafo que va llegando: cerrado, el texto que siga va en otro bloque. */
  prosa: boolean;
}

const NADA: Readonly<Cierre> = { pensamiento: false, prosa: false };
const SOLO_LO_PENSADO: Readonly<Cierre> = { pensamiento: true, prosa: false };
const LOS_DOS: Readonly<Cierre> = { pensamiento: true, prosa: true };

/**
 * Que cierra cada evento de lo que el turno tiene abierto (`pintar`, `ventana.ts`).
 * Como en la terminal: lo que no es seguir pensando cierra lo pensado, y lo que no
 * es texto, el parrafo; lo que no es del turno ni escribe en el hilo, nada. Lo
 * cerrado no se reabre: lo que siga va en otra fila u otro bloque. Un evento nuevo
 * obliga a decidirlo aqui (el `never` del final), como su linea de actividad en
 * `espera.ts`.
 */
export function queCierra(tipo: EventoDeVentana["tipo"]): Readonly<Cierre> {
  switch (tipo) {
    // Siguen en lo suyo: pensar mas no parte lo pensado, ni el parrafo (lo que
    // razona a medias no parte la respuesta), y `preparando` solo es para la linea
    // de actividad: el modelo esta escribiendo una llamada.
    case "pensando":
    case "preparando":
      return NADA;
    // No son el turno ni escriben en el hilo, y se cambian con uno en marcha: es el
    // aspecto, y como se llama una carpeta. Cerraban, y partian lo que llegaba: el
    // tema a mitad del razonamiento dejaba «Pensó» y otro «Pensando…»; el fondo y el
    // nombre a mitad del texto, tres bloques, «…tres c», «uatro cinco seis s» y el
    // texto entero otra vez, que `textoFin` pone en el ultimo abierto [visto, 19-11,
    // con el proveedor de mentira y Chromium].
    case "tema":
    case "fondo":
    case "nombre":
      return NADA;
    // El texto cierra lo pensado; su parrafo sigue, y `textoFin` lo cierra el mismo
    // despues de poner el texto entero.
    case "trozo":
    case "textoFin":
      return SOLO_LO_PENSADO;
    // Lo demas es del turno (un paso nuevo, una herramienta y el punto que la
    // precede, el final) o escribe en el hilo (una nota, una pregunta, el mensaje de
    // la persona, otra conversacion): lo que siga va debajo, en lo suyo. El modelo,
    // el modo y deshacer o rehacer escriben su nota, y solo llegan entre turnos (409
    // con uno en marcha).
    case "hola":
    case "usuario":
    case "comando":
    case "sinComando":
    case "inicio":
    case "paso":
    case "plan":
    case "herramienta":
    case "resultado":
    case "aviso":
    case "punto":
    case "permiso":
    case "charla":
    case "fin":
    case "error":
    case "cancelado":
    case "listo":
    case "esperando":
    case "modelo":
    case "modo":
    case "deshecho":
    case "rehecho":
      return LOS_DOS;
    default: {
      const sinDecidir: never = tipo;
      void sinDecidir;
      return LOS_DOS;
    }
  }
}
