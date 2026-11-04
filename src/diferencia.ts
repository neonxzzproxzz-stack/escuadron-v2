/**
 * El diff de lo que una herramienta le hizo a un archivo: el «+10 −13» que la
 * ventana pone junto a «Editó estilo.css», y las lineas que ensena al abrir la
 * fila, como Claude Code (usuario, 03-11-2026).
 *
 * Se cuenta sobre el archivo de verdad, antes y despues, y no sobre los `viejo`
 * y `nuevo` que mando el modelo: con `todas` no se sabe cuantas veces cambio
 * cada uno, un `viejo` de media linea no da la linea entera, y un
 * `escribir_archivo` sobre uno que ya estaba no trae lo que habia.
 *
 * Myers (O((N+M)·D)): lo comun de los extremos se recorta, y lo de en medio se
 * compara con un techo de D. Una LCS por tabla no vale aqui: un cambio arriba y
 * otro abajo de un archivo de 5.000 lineas es una tabla de 25 millones de
 * celdas, y el equipo de la persona tiene 4 GB.
 */

import type { CambioDeArchivo, LineaDeCambio } from "./eventos.js";

/** Lineas iguales que se ensenan alrededor de cada cambio, como `git diff`. */
export const CONTEXTO = 3;
/**
 * Lineas que se ensenan como mucho de un cambio, sumando todos sus tramos. Van
 * en cada evento y en el hilo guardado: un archivo nuevo de 5.000 lineas no
 * puede viajar entero dos veces (ya va entero en los argumentos).
 */
export const TOPE_LINEAS_ENSENADAS = 200;
/** Caracteres de una linea ensenada; lo de detras, con puntos suspensivos. */
export const TOPE_LARGO_DE_LINEA = 300;
/**
 * Hasta donde se compara linea a linea. Pasado esto lo de en medio cuenta entero
 * como cambiado (`aproximado`). La traza de Myers ocupa (D+1)² enteros: con
 * 1.000, unos 4 MB.
 */
const TOPE_D = 1000;

type Paso = { tipo: "+" | "-" | "="; viejo: number; nuevo: number };

/** `antes` es null si el archivo no existia. */
export function diferencia(antes: string | null, despues: string): CambioDeArchivo {
  const a = lineasDe(antes ?? "");
  const b = lineasDe(despues);

  // Lo comun de los extremos fuera: casi toda edicion cambia un trozo pequeno de
  // un archivo grande, y asi Myers solo ve ese trozo.
  let inicio = 0;
  while (inicio < a.length && inicio < b.length && a[inicio] === b[inicio]) inicio++;
  let fin = 0;
  while (fin < a.length - inicio && fin < b.length - inicio && a[a.length - 1 - fin] === b[b.length - 1 - fin]) fin++;

  const medioA = a.slice(inicio, a.length - fin);
  const medioB = b.slice(inicio, b.length - fin);
  let medio = myers(medioA, medioB);
  const aproximado = medio === null;
  medio ??= [
    ...medioA.map((_, i): Paso => ({ tipo: "-", viejo: i, nuevo: 0 })),
    ...medioB.map((_, j): Paso => ({ tipo: "+", viejo: medioA.length, nuevo: j })),
  ];

  // Los pasos de todo el archivo, pero sin materializar las miles de lineas
  // iguales de los extremos: solo las de contexto que pueden salir.
  const pasos: Paso[] = [];
  for (let i = Math.max(0, inicio - CONTEXTO); i < inicio; i++) pasos.push({ tipo: "=", viejo: i, nuevo: i });
  for (const paso of medio) pasos.push({ tipo: paso.tipo, viejo: paso.viejo + inicio, nuevo: paso.nuevo + inicio });
  for (let k = 0; k < Math.min(fin, CONTEXTO); k++) {
    pasos.push({ tipo: "=", viejo: a.length - fin + k, nuevo: b.length - fin + k });
  }

  let anadidas = 0;
  let quitadas = 0;
  for (const paso of medio) {
    if (paso.tipo === "+") anadidas++;
    else if (paso.tipo === "-") quitadas++;
  }

  const { tramos, sinEnsenar } = enTramos(pasos, a, b);
  return { creado: antes === null, anadidas, quitadas, tramos, sinEnsenar, aproximado };
}

/**
 * Las lineas de un texto como las ve un editor: sin BOM, con CRLF o LF da igual,
 * y el salto del final no hace una linea vacia de mas.
 */
function lineasDe(texto: string): string[] {
  const limpio = texto.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (limpio === "") return [];
  return (limpio.endsWith("\n") ? limpio.slice(0, -1) : limpio).split("\n");
}

/**
 * El camino mas corto de `a` a `b` (Myers, 1986), o null si pasa de `TOPE_D`.
 * Lo trivial (uno de los dos vacio) no cuenta contra el techo: un archivo nuevo
 * de 3.000 lineas es exacto, no aproximado.
 */
function myers(a: string[], b: string[]): Paso[] | null {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((_, j) => ({ tipo: "+", viejo: 0, nuevo: j }));
  if (m === 0) return a.map((_, i) => ({ tipo: "-", viejo: i, nuevo: 0 }));

  // traza[d][k + d] = la x mas lejana en la diagonal k tras d cambios. Solo la
  // franja [-d, d] de cada d: guardar la V entera por paso costaria (N+M)·D.
  const traza: Int32Array[] = [];
  const x = (d: number, k: number): number => traza[d]![k + d]!;
  for (let d = 0; d <= Math.min(n + m, TOPE_D); d++) {
    const v = new Int32Array(2 * d + 1);
    traza.push(v);
    for (let k = -d; k <= d; k += 2) {
      let xx: number;
      if (d === 0) xx = 0;
      // Bajar (anadir de `b`) o ir a la derecha (quitar de `a`), desde la diagonal vecina que llego mas lejos.
      else if (k === -d || (k !== d && x(d - 1, k - 1) < x(d - 1, k + 1))) xx = x(d - 1, k + 1);
      else xx = x(d - 1, k - 1) + 1;
      let yy = xx - k;
      while (xx < n && yy < m && a[xx] === b[yy]) {
        xx++;
        yy++;
      }
      v[k + d] = xx;
      if (xx >= n && yy >= m) return camino(traza, n, m);
    }
  }
  return null;
}

/** Desanda la traza de `myers` desde el final hasta (0, 0). */
function camino(traza: Int32Array[], n: number, m: number): Paso[] {
  const x = (d: number, k: number): number => traza[d]![k + d]!;
  const pasos: Paso[] = [];
  let i = n;
  let j = m;
  for (let d = traza.length - 1; d > 0; d--) {
    const k = i - j;
    const bajo = k === -d || (k !== d && x(d - 1, k - 1) < x(d - 1, k + 1));
    const kAntes = bajo ? k + 1 : k - 1;
    const iAntes = x(d - 1, kAntes);
    const jAntes = iAntes - kAntes;
    // Lo igual del final de este tramo, hasta donde cayo el cambio.
    const iTrasElCambio = bajo ? iAntes : iAntes + 1;
    while (i > iTrasElCambio) {
      i--;
      j--;
      pasos.push({ tipo: "=", viejo: i, nuevo: j });
    }
    pasos.push(bajo ? { tipo: "+", viejo: iAntes, nuevo: jAntes } : { tipo: "-", viejo: iAntes, nuevo: jAntes });
    i = iAntes;
    j = jAntes;
  }
  while (i > 0) {
    i--;
    j--;
    pasos.push({ tipo: "=", viejo: i, nuevo: j });
  }
  return pasos.reverse();
}

/**
 * Los pasos en tramos con `CONTEXTO` lineas iguales alrededor; dos cambios cuyo
 * contexto se toca van en el mismo, como en git. Y el tope, por lineas.
 */
function enTramos(pasos: Paso[], a: string[], b: string[]): { tramos: LineaDeCambio[][]; sinEnsenar: number } {
  const rangos: Array<[number, number]> = [];
  for (const [i, paso] of pasos.entries()) {
    if (paso.tipo === "=") continue;
    const desde = Math.max(0, i - CONTEXTO);
    const hasta = Math.min(pasos.length - 1, i + CONTEXTO);
    const ultimo = rangos.at(-1);
    if (ultimo && desde <= ultimo[1] + 1) ultimo[1] = hasta;
    else rangos.push([desde, hasta]);
  }

  const tramos: LineaDeCambio[][] = [];
  let ensenadas = 0;
  let sinEnsenar = 0;
  for (const [desde, hasta] of rangos) {
    const tramo: LineaDeCambio[] = [];
    for (let i = desde; i <= hasta; i++) {
      if (ensenadas >= TOPE_LINEAS_ENSENADAS) {
        sinEnsenar++;
        continue;
      }
      const paso = pasos[i]!;
      const quitada = paso.tipo === "-";
      const crudo = quitada ? a[paso.viejo]! : b[paso.nuevo]!;
      tramo.push({
        tipo: paso.tipo,
        n: (quitada ? paso.viejo : paso.nuevo) + 1,
        texto: crudo.length > TOPE_LARGO_DE_LINEA ? `${crudo.slice(0, TOPE_LARGO_DE_LINEA)}…` : crudo,
      });
      ensenadas++;
    }
    if (tramo.length) tramos.push(tramo);
  }
  return { tramos, sinEnsenar };
}
