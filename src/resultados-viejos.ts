/**
 * Los hilos guardados antes de que los resultados llevaran sus datos (15-11-2026):
 * que decia cada resultado de si, sacado del TEXTO, como se sacaba entonces.
 *
 * Lo usa SOLO `leerHilo` (`hilos.ts`), y solo con un hilo que no trae
 * `resultados`, para ponerselos: desde ahi todo va por los datos. Ningun otro
 * archivo lo importa (lo vigila `pruebas/resultados.test.ts`). Es el unico sitio
 * donde un resultado se reconoce por su texto, y por eso las herramientas ya pueden
 * cambiar sus frases: las de aqui son las que llevan los hilos de antes, copiadas
 * tal cual estaban en 73404b1 (`src/ventana/salida.ts`, `restoDelResultado` de
 * `src/ventana/filas.ts` y `paraLaPersona` de `src/pantalla.ts`), y NO se tocan
 * nunca. Una frase que una herramienta estrene despues no hace falta anadirla: va
 * con sus datos.
 *
 * Lo que aqui se reconoce lo prueba un hilo guardado por esa version
 * (`pruebas/resultados/hilo-sin-datos.json`) contra lo que entonces pintaban la
 * terminal y la ventana al reabrirlo (`repaso.json`). Copia tambien lo que aquel
 * codigo hacia mal (un `ERROR` enmarcado no contaba como fallo, por ejemplo): el
 * hilo de antes se pinta como se pintaba.
 */

import type { DatosDeResultado } from "./eventos.js";
import { resultado, type Pieza } from "./resultado.js";

// ── De `src/ventana/salida.ts` (73404b1) ─────────────────────────────────────

const AVISO_DEL_MARCO = "AVISO: esto trae texto que intenta darte ordenes";
const INICIO_DEL_MARCO = "\n--- contenido, a partir de aqui ---\n";

/** El resultado sin el marco de `enmarcarSiDaOrdenes`, si lo lleva. */
export function sinMarco(resultado: string): string {
  if (!resultado.startsWith(AVISO_DEL_MARCO)) return resultado;
  const inicio = resultado.indexOf(INICIO_DEL_MARCO);
  return inicio === -1 ? resultado : resultado.slice(inicio + INICIO_DEL_MARCO.length);
}

const NOTAS = /(?:\([^\n]*\)\n){0,2}/.source;
const SITIO = /(?:en [^\n]* -- )?/.source;
const CODIGO = /codigo de salida: /.source;
const AL_FONDO = /no acabo en [\d.]+ s y sigue en segundo plano como \[\d+\] /.source;
const CABECERA = new RegExp(`^(${NOTAS})(${SITIO})${CODIGO}(-?\\d+)([^\\n]*)`);
const SEGUNDO_PLANO = new RegExp(`^${NOTAS}${SITIO}${AL_FONDO}`);

/** Si una linea de `correr` paso a segundo plano por el plazo. */
export function pasoASegundoPlano(resultado: string): boolean {
  return SEGUNDO_PLANO.test(sinMarco(resultado));
}

/** El codigo de salida de un `correr`, o null si no acabo con uno. */
export function codigoDeSalida(resultado: string): number | null {
  const encontrado = CABECERA.exec(sinMarco(resultado));
  return encontrado ? Number(encontrado[3]) : null;
}

/** Si el resultado se pintaba como fallo: un `ERROR`, o un `correr` que no acabo con 0 ni siguio en segundo plano. */
export function esFallo(nombre: string, resultado: string): boolean {
  return resultado.startsWith("ERROR") ||
    (nombre === "correr" && !pasoASegundoPlano(resultado) && codigoDeSalida(resultado) !== 0);
}

const NOTAS_DELANTE = new RegExp(`^(${NOTAS})(?=${SITIO}(?:${CODIGO}|${AL_FONDO}))`);
const NOTA_DEL_ERROR = /^ERROR: (\([^\n]*\)\n)/;

/** Un `correr` por partes: el marco, las notas de delante y lo demas. */
export interface PartesDeCorrer {
  marco: string;
  notas: string[];
  resto: string;
}

/** El resultado de un `correr` con sus notas aparte, como lo partia la terminal. */
export function partesDeCorrer(resultado: string): PartesDeCorrer {
  const cuerpo = sinMarco(resultado);
  const marco = resultado.slice(0, resultado.length - cuerpo.length);
  const deError = NOTA_DEL_ERROR.exec(cuerpo);
  if (deError) {
    return { marco, notas: [deError[1]!.slice(0, -1)], resto: `ERROR: ${cuerpo.slice(deError[0].length)}` };
  }
  const delante = NOTAS_DELANTE.exec(cuerpo)?.[1] ?? "";
  return { marco, notas: delante ? delante.slice(0, -1).split("\n") : [], resto: cuerpo.slice(delante.length) };
}

const RUTA_GUARDADA = /\/\d+-[0-9a-f]+\/\d+\.txt(?!\w|\.\w)/;

/** Donde acaba, en `texto`, la ruta de una salida guardada, o -1 si no nombra ninguna. */
export function finDeLaRutaGuardada(texto: string): number {
  const encontrada = RUTA_GUARDADA.exec(texto);
  return encontrada ? encontrada.index + encontrada[0].length : -1;
}

/** La salida de un `correr` sin la linea de su codigo, si va sola en su linea. */
export function sinLineaDelCodigo(resultado: string): string {
  const cuerpo = sinMarco(resultado);
  const encontrado = CABECERA.exec(cuerpo);
  if (!encontrado || encontrado[2] || encontrado[4]) return resultado;
  const marco = resultado.slice(0, resultado.length - cuerpo.length);
  const desde = (encontrado[1] ?? "").length;
  const hasta = encontrado[0].length;
  return marco + cuerpo.slice(0, desde) + cuerpo.slice(cuerpo[hasta] === "\n" ? hasta + 1 : hasta);
}

// ── De `paraLaPersona`, en `src/pantalla.ts` (73404b1) ───────────────────────

const COLA_DE_LA_NOTA = 120;

/**
 * Donde se cortaba una nota para la persona: hasta el final de la frase que da la
 * ruta de una salida guardada, o null si se ensenaba entera.
 */
function corteDeLaNota(nota: string): number | null {
  const fin = finDeLaRutaGuardada(nota);
  if (fin === -1) return null;
  const cola = nota.slice(fin);
  const cierre = cola.startsWith(":") ? 0 : cola.search(/[.;](?=[\s)]|$)/);
  const hasta = fin + (cierre > 0 && cierre <= COLA_DE_LA_NOTA ? cierre : 0);
  return /^[.:;]?\)?$/.test(nota.slice(hasta)) ? null : hasta;
}

// ── De `restoDelResultado`, en `src/ventana/filas.ts` (73404b1) ─────────────

const ZONA_EDITADA = "Asi queda, con su alrededor (para seguir editando ahi no hace falta releerlo):";
const YA_LO_DICE_EL_DIFF: Record<string, RegExp[]> = {
  escribir_archivo: [/^Escrito .* \(\d+ caracteres\)$/],
  editar_archivo: [/^Editado .*: \d+ sustitucion\(es\)( en \d+ edicion\(es\))?\.$/, /^\(\d+ -> \d+ caracteres, [^)\n]*\)$/],
};

// ── Los datos ────────────────────────────────────────────────────────────────

/** El `tool` que recibia el `terminar` que cerro el turno: `TURNO_CERRADO`, en `bucle.ts`. */
const TURNO_CERRADO = "Turno cerrado.";

/**
 * Los datos de un resultado de un hilo de antes, por su texto y el nombre de su
 * herramienta, como los decidia el codigo de entonces: el bucle y `repasar` (si
 * fallo, si cerro), la ventana (el codigo, el segundo plano, la linea del codigo, lo
 * que el diff ya dice) y la terminal (el marco, las notas y donde se cortaban).
 */
export function datosPorElTexto(nombre: string, texto: string): DatosDeResultado {
  const hecho =
    nombre === "correr"
      ? deCorrer(texto)
      : nombre === "escribir_archivo" || nombre === "editar_archivo"
        ? deEscritura(nombre, texto)
        : conMarco(texto, [{ es: "texto", texto: sinMarco(texto) }], texto.startsWith("ERROR"));
  if (nombre === "terminar" && texto === TURNO_CERRADO) return { ...hecho, cierra: true };
  return hecho;
}

/** Las piezas de un texto, con el marco de delante como `marco`. */
function conMarco(texto: string, cuerpo: Pieza[], fallo: boolean, extra: Omit<DatosDeResultado, "fallo" | "tramos"> = {}): DatosDeResultado {
  const marco = texto.slice(0, texto.length - sinMarco(texto).length);
  return resultado(fallo, [{ es: "marco", texto: marco }, ...cuerpo], extra).datos;
}

function deCorrer(texto: string): DatosDeResultado {
  const segundoPlano = pasoASegundoPlano(texto);
  const codigo = segundoPlano ? null : codigoDeSalida(texto);
  const { notas, resto } = partesDeCorrer(texto);
  const cuerpo = sinMarco(texto);
  const piezasDeLasNotas = notas.flatMap((nota): Pieza[] => {
    const hasta = corteDeLaNota(nota);
    if (hasta === null) return [{ es: "nota", texto: `${nota}\n` }];
    return [{ es: "nota", texto: nota.slice(0, hasta) }, { es: "notaDelModelo", texto: `${nota.slice(hasta)}\n` }];
  });
  const piezas: Pieza[] = [];
  if (NOTA_DEL_ERROR.test(cuerpo)) {
    piezas.push({ es: "texto", texto: "ERROR: " }, ...piezasDeLasNotas, { es: "texto", texto: resto.slice("ERROR: ".length) });
  } else {
    piezas.push(...piezasDeLasNotas);
    // La linea del codigo, si la ventana la quitaba (sola, sin sitio ni explicacion).
    const sinElla = sinLineaDelCodigo(resto);
    const linea = resto.length - sinElla.length;
    piezas.push({ es: "codigo", texto: resto.slice(0, linea) }, { es: "texto", texto: resto.slice(linea) });
  }
  return conMarco(texto, piezas, esFallo("correr", texto), { correr: { codigo, segundoPlano } });
}

/** Lo que el diff ya cuenta, linea a linea, como lo quitaba `restoDelResultado`. */
function deEscritura(nombre: string, texto: string): DatosDeResultado {
  const marco = texto.slice(0, texto.length - sinMarco(texto).length);
  const lineas = texto.split("\n");
  const quitadas = new Set<number>();
  if (nombre === "editar_archivo") {
    const desde = lineas.indexOf(ZONA_EDITADA);
    if (desde !== -1) {
      const vacia = lineas.indexOf("", desde);
      for (let i = desde; i < (vacia === -1 ? lineas.length : vacia); i++) quitadas.add(i);
    }
  }
  for (const patron of YA_LO_DICE_EL_DIFF[nombre] ?? []) {
    const i = lineas.findIndex((linea, j) => !quitadas.has(j) && patron.test(linea));
    if (i !== -1) quitadas.add(i);
  }
  // Cada linea con su salto: las que quedan, juntas, son lo que quedaba.
  const lineasDelMarco = marco ? marco.split("\n").length - 1 : 0;
  const piezas: Pieza[] = lineas.map((linea, i) => ({
    es: i < lineasDelMarco ? "marco" : quitadas.has(i) ? "loDiceElDiff" : "texto",
    texto: i < lineas.length - 1 ? `${linea}\n` : linea,
  }));
  return resultado(texto.startsWith("ERROR"), juntas(piezas)).datos;
}

/** Las piezas seguidas del mismo tipo, en una: una por linea serian cientos de tramos en el hilo. */
function juntas(piezas: Pieza[]): Pieza[] {
  const juntadas: Pieza[] = [];
  for (const pieza of piezas) {
    const ultima = juntadas.at(-1);
    if (ultima?.es === pieza.es) ultima.texto += pieza.texto;
    else juntadas.push({ ...pieza });
  }
  return juntadas;
}
