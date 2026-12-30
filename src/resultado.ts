/**
 * El resultado de una herramienta: su texto, que es lo que lee el modelo, y aparte
 * sus datos (`DatosDeResultado`, en `eventos.ts`): si fallo, el codigo de un
 * `correr`, si paso a segundo plano, su salida guardada y de que esta hecho el texto.
 *
 * Imposible en vez de tolerado, como las marcas de los mensajes del usuario
 * (`marcas.ts`): hasta el 15-11-2026 el bucle, la sesion y las caras sacaban todo eso
 * del texto, y cada frase nueva de una herramienta era un sitio mas donde
 * equivocarse. Ahora:
 *
 * - Cada herramienta devuelve un `Resultado`, y uno solo sale de aqui (`resultado`,
 *   `bien`, `fallido`): quien escribe el texto dice a la vez si fallo y de que esta
 *   hecho. Un `return "ERROR: ..."` en la caja no compila.
 * - En el historial, cada mensaje `tool` lleva sus datos pegados (`ResultadoEnHistorial`,
 *   por el objeto: como la marca), asi que NO viajan en el JSON que se le manda al
 *   proveedor ni cambian lo que mide `tamano`. Uno sin datos no compila
 *   (`mensajeDeResultado`), y leerlos de uno que no los tiene LANZA. En disco van
 *   aparte, en `estado.resultados` (`hilos.ts`), y se vuelven a pegar al leer.
 * - Su texto es de solo lectura: lo unico que lo cambia es `recortarResultado` (lo
 *   que hace sitio en el historial, `encogerResultadosViejos`), que mueve sus tramos
 *   con el.
 *
 * El texto de un resultado solo se mira al leer un hilo guardado antes de que hubiera
 * datos (`resultados-viejos.ts`), una vez, para ponerselos.
 */

import type { DatosDeResultado, QueEsElTramo, TramoDeResultado } from "./eventos.js";
import type { Mensaje } from "./historial.js";

/** Lo que devuelve una herramienta. De solo lectura: cambiar el texto sin sus tramos los descuadra. */
export interface Resultado {
  readonly texto: string;
  readonly datos: DatosDeResultado;
}

/** Un trozo del texto con lo que es: como se construye un resultado, y como lo lee una cara. */
export interface Pieza {
  es: QueEsElTramo;
  texto: string;
}

/** Lo de los datos que no sale de las piezas. */
type Extra = Omit<DatosDeResultado, "fallo" | "tramos">;

/**
 * Un resultado hecho de sus piezas, en orden. Las vacias no cuentan. No se juntan las
 * seguidas del mismo tipo: dos notas seguidas son dos notas.
 */
export function resultado(fallo: boolean, piezas: readonly Pieza[], extra: Extra = {}): Resultado {
  const validas = piezas.filter((p) => p.texto !== "");
  return {
    texto: validas.map((p) => p.texto).join(""),
    datos: { fallo, ...extra, tramos: validas.map((p) => ({ es: p.es, largo: p.texto.length })) },
  };
}

/** Un resultado de un solo texto, sin fallo. */
export const bien = (texto: string): Resultado => resultado(false, [{ es: "texto", texto }]);

/** Un resultado de un solo texto, que fallo: los `ERROR` de cada herramienta. */
export const fallido = (texto: string): Resultado => resultado(true, [{ es: "texto", texto }]);

/** Una captura visual efimera adjunta en memoria a un resultado de `ver_pagina`. */
export interface ImagenDePagina {
  readonly vista: string;
  readonly ancho: number;
  readonly alto: number;
  readonly mimeType: "image/jpeg";
  readonly base64: string;
}

/**
 * Capturas efimeras pegadas en memoria por identidad de objeto (`Resultado` o
 * mensaje `tool`): nunca entran en `content`, `tamano()`, `hilos.json` ni `repasar()`.
 */
const imagenesDeResultado = new WeakMap<object, readonly ImagenDePagina[]>();

/** Adjunta capturas efimeras a un `Resultado` sin alterar su texto ni sus tramos. */
export function conImagenes(base: Resultado, imagenes: readonly ImagenDePagina[]): Resultado {
  const copia: Resultado = { texto: base.texto, datos: base.datos };
  if (imagenes.length > 0) {
    imagenesDeResultado.set(
      copia,
      imagenes.map((img) => ({ ...img })),
    );
  }
  return copia;
}

/** Las capturas efimeras adjuntas a un `Resultado` o a su mensaje `tool`, o `[]` si no lleva. */
export function imagenesDe(objeto: Resultado | Extract<Mensaje, { role: "tool" }>): readonly ImagenDePagina[] {
  return imagenesDeResultado.get(objeto) ?? [];
}

/** El mismo resultado con mas piezas al final, y sus datos con `extra` encima. */
export function conMas(base: Resultado, piezas: readonly Pieza[], extra: Extra = {}): Resultado {
  const nuevo = resultado(base.datos.fallo, [...piezasDe(base.texto, base.datos.tramos), ...piezas], {
    ...sinTramos(base.datos),
    ...extra,
  });
  const imgs = imagenesDeResultado.get(base);
  if (imgs && imgs.length > 0) imagenesDeResultado.set(nuevo, imgs);
  return nuevo;
}

/** El mismo resultado con piezas delante. */
export function conDelante(piezas: readonly Pieza[], base: Resultado): Resultado {
  const nuevo = resultado(base.datos.fallo, [...piezas, ...piezasDe(base.texto, base.datos.tramos)], sinTramos(base.datos));
  const imgs = imagenesDeResultado.get(base);
  if (imgs && imgs.length > 0) imagenesDeResultado.set(nuevo, imgs);
  return nuevo;
}

function sinTramos(datos: DatosDeResultado): Extra {
  const { fallo: _fallo, tramos: _tramos, ...extra } = datos;
  return extra;
}

/** Las piezas de un texto segun sus tramos. Lo que pase de ellos, si algo, como `texto`. */
export function piezasDe(texto: string, tramos: readonly TramoDeResultado[]): Pieza[] {
  const piezas: Pieza[] = [];
  let desde = 0;
  for (const { es, largo } of tramos) {
    piezas.push({ es, texto: texto.slice(desde, desde + largo) });
    desde += largo;
  }
  if (desde < texto.length) piezas.push({ es: "texto", texto: texto.slice(desde) });
  return piezas;
}

const TIPOS: ReadonlySet<string> = new Set<QueEsElTramo>(["texto", "marco", "nota", "notaDelModelo", "codigo", "loDiceElDiff"]);

/** Por que `datos` no valen para un resultado con ese texto, o "" si valen. */
export function datosRotos(texto: string, datos: DatosDeResultado): string {
  if (typeof datos.fallo !== "boolean") return "no dice si fallo";
  let suma = 0;
  for (const tramo of datos.tramos) {
    if (!TIPOS.has(tramo.es)) return `un tramo de '${String(tramo.es)}', que no es nada`;
    if (!Number.isSafeInteger(tramo.largo) || tramo.largo <= 0) return `un tramo de largo ${tramo.largo}`;
    suma += tramo.largo;
  }
  if (suma !== texto.length) return `sus tramos suman ${suma} caracteres y el texto tiene ${texto.length}`;
  const { correr } = datos;
  if (correr !== undefined) {
    if (correr.codigo !== null && !Number.isSafeInteger(correr.codigo)) return `un codigo de salida ${correr.codigo}`;
    if (correr.segundoPlano && correr.codigo !== null) return "paso a segundo plano y dice un codigo";
  }
  return "";
}

// ── En el historial ──────────────────────────────────────────────────────────

type DeHerramienta = Extract<Mensaje, { role: "tool" }>;

declare const conDatos: unique symbol;
/**
 * Un mensaje `tool` que lleva sus datos. Solo existe en el tipo, como `MensajeMarcado`:
 * ningun literal lo cumple, y el historial de una conversacion solo los admite asi.
 */
export type ResultadoEnHistorial = Readonly<DeHerramienta> & { readonly [conDatos]: true };

/** Por el objeto, no por la posicion ni por el id: `podar` mueve las posiciones, y un proveedor puede repetir ids. */
const datosPegados = new WeakMap<object, DatosDeResultado>();

const copiar = (datos: DatosDeResultado): DatosDeResultado => structuredClone(datos);

/**
 * Le pega sus datos a un mensaje que ya existe: uno leido de disco, o la copia de
 * otro. Lanza si no casan con su texto: ponerlos mal seria peor que no tenerlos.
 */
export function ponerDatos(mensaje: DeHerramienta, datos: DatosDeResultado): ResultadoEnHistorial {
  const roto = datosRotos(mensaje.content, datos);
  if (roto) throw new Error(`unos datos que no casan con su resultado: ${roto}`);
  datosPegados.set(mensaje, copiar(datos));
  return mensaje as ResultadoEnHistorial;
}

/** El mensaje `tool` de una llamada, con su resultado: el texto para el modelo y sus datos pegados. */
export function mensajeDeResultado(id: string, de: Resultado): ResultadoEnHistorial {
  const mensaje = ponerDatos({ role: "tool", tool_call_id: id, content: de.texto }, de.datos);
  const imgs = imagenesDeResultado.get(de);
  if (imgs && imgs.length > 0) imagenesDeResultado.set(mensaje, imgs);
  return mensaje;
}

/** Los datos de un mensaje `tool`, o lanza: leerlos de uno que no los tiene es un fallo del codigo. */
export function datosDe(mensaje: DeHerramienta): DatosDeResultado {
  const datos = datosPegados.get(mensaje);
  if (!datos) {
    throw new Error(`un resultado sin sus datos: ${JSON.stringify(mensaje.content.slice(0, 60))}`);
  }
  return copiar(datos);
}

/**
 * Le cambia el texto a un resultado del historial por sus primeros `tope` caracteres
 * y `cola` detras, moviendo sus tramos: los que caen dentro, recortados; detras, la
 * cola como `texto`. Lo que dice de si (fallo, codigo, segundo plano) no cambia: se
 * sabia con el texto entero. Es lo unico que cambia el texto de un resultado.
 */
export function recortarResultado(mensaje: ResultadoEnHistorial, tope: number, cola: string): void {
  const datos = datosDe(mensaje);
  const piezas: Pieza[] = [];
  let llevo = 0;
  for (const pieza of piezasDe(mensaje.content, datos.tramos)) {
    if (llevo >= tope) break;
    const texto = pieza.texto.slice(0, tope - llevo);
    piezas.push({ es: pieza.es, texto });
    llevo += texto.length;
  }
  piezas.push({ es: "texto", texto: cola });
  const nuevo = resultado(datos.fallo, piezas, sinTramos(datos));
  (mensaje as DeHerramienta).content = nuevo.texto;
  datosPegados.set(mensaje, nuevo.datos);
}

/**
 * Por que los datos de un historial no valen, dicho para un error, o "" si valen: el
 * primer resultado sin ellos, o con unos que ya no casan con su texto. Para guardar y
 * retomar un hilo, y para las pruebas del bucle.
 */
export function resultadosRotos(mensajes: readonly Mensaje[]): string {
  for (const [i, mensaje] of mensajes.entries()) {
    if (mensaje.role !== "tool") continue;
    const datos = datosPegados.get(mensaje);
    if (!datos) return `el resultado ${i} no trae sus datos: ${JSON.stringify(mensaje.content.slice(0, 60))}`;
    const roto = datosRotos(mensaje.content, datos);
    if (roto) return `los datos del resultado ${i} no casan con su texto: ${roto}`;
  }
  return "";
}

/** Los datos de un historial para guardarlo en disco, uno por resultado. Lanza si a uno le faltan. */
export function datosParaGuardar(mensajes: readonly Mensaje[]): Array<{ mensaje: number; datos: DatosDeResultado }> {
  return mensajes.flatMap((mensaje, i) => (mensaje.role === "tool" ? [{ mensaje: i, datos: datosDe(mensaje) }] : []));
}

/**
 * Pega los datos de un hilo guardado a sus resultados, o dice por que no casan. Todos o
 * ninguno: uno por cada `tool`, en su sitio y con los largos de su texto. Lo leido de
 * disco no se da por bueno.
 */
export function ponerDatosGuardados(
  mensajes: readonly Mensaje[],
  guardados: ReadonlyArray<{ mensaje: number; datos: DatosDeResultado }>,
): string {
  const deHerramienta = mensajes.flatMap((mensaje, i) => (mensaje.role === "tool" ? [i] : []));
  if (guardados.length !== deHerramienta.length) {
    return `trae datos de ${guardados.length} resultados para ${deHerramienta.length}`;
  }
  for (const [n, { mensaje, datos }] of guardados.entries()) {
    if (mensaje !== deHerramienta[n]) return `los datos ${n} son del mensaje ${mensaje}, que no es el ${n + 1}.º resultado`;
    const roto = datosRotos((mensajes[mensaje] as DeHerramienta).content, datos);
    if (roto) return `los datos del mensaje ${mensaje} no casan: ${roto}`;
  }
  for (const { mensaje, datos } of guardados) ponerDatos(mensajes[mensaje] as DeHerramienta, datos);
  return "";
}
