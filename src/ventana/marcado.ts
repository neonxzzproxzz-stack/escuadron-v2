/**
 * El Markdown de las respuestas, convertido en bloques. Sin HTML.
 *
 * Lo que el modelo escribe puede traer cualquier cosa: un README que leyo, un
 * `<img onerror=…>` copiado de un archivo. Y esta ventana tiene detras un agente
 * que corre programas: un HTML del modelo que se ejecutara en ella seria una
 * puerta para mandarle ordenes. Por eso aqui no se produce HTML ni se usa
 * `innerHTML` en ningun sitio: esto devuelve un arbol de texto y la ventana lo
 * monta con `textContent`. La CSP del servidor es el segundo cerrojo.
 *
 * Pequeno a proposito: lo que usan los modelos al contestar (parrafos, listas,
 * titulos, codigo, citas, negrita, cursiva, codigo en linea). Tolera el texto a
 * medias mientras llega: un bloque de codigo sin cerrar es codigo hasta el final.
 *
 * Puro, sin DOM: se prueba en Node (`pruebas/marcado.test.ts`).
 */

export type Parte =
  | { tipo: "texto"; texto: string }
  | { tipo: "codigo"; texto: string }
  | { tipo: "negrita"; texto: string }
  | { tipo: "cursiva"; texto: string };

export type Bloque =
  | { tipo: "parrafo"; partes: Parte[] }
  /** 1, 2 o 3: dentro de un chat no hay sitio para seis tamanos de titulo. */
  | { tipo: "titulo"; nivel: 1 | 2 | 3; partes: Parte[] }
  | { tipo: "lista"; ordenada: boolean; inicio: number; elementos: Parte[][] }
  | { tipo: "codigo"; lengua: string; texto: string }
  | { tipo: "cita"; partes: Parte[] };

const VALLA = /^\s*(`{3,}|~{3,})\s*([\w+#.-]*)\s*$/;
const TITULO = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const VINETA = /^\s*[-*+]\s+(.*)$/;
const NUMERO = /^\s*(\d{1,9})[.)]\s+(.*)$/;
const CITA = /^\s{0,3}>\s?(.*)$/;

export function bloques(texto: string): Bloque[] {
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  const salida: Bloque[] = [];
  let parrafo: string[] = [];

  const cerrarParrafo = (): void => {
    if (parrafo.length) salida.push({ tipo: "parrafo", partes: partes(parrafo.join("\n")) });
    parrafo = [];
  };

  for (let i = 0; i < lineas.length; i++) {
    const linea = lineas[i]!;

    const valla = VALLA.exec(linea);
    if (valla) {
      cerrarParrafo();
      const cierre = valla[1]!;
      const dentro: string[] = [];
      i++;
      while (i < lineas.length && !esCierre(lineas[i]!, cierre)) dentro.push(lineas[i++]!);
      salida.push({ tipo: "codigo", lengua: valla[2] ?? "", texto: dentro.join("\n") });
      continue;
    }

    if (!linea.trim()) {
      cerrarParrafo();
      continue;
    }

    const titulo = TITULO.exec(linea);
    if (titulo) {
      cerrarParrafo();
      const nivel = Math.min(titulo[1]!.length, 3) as 1 | 2 | 3;
      salida.push({ tipo: "titulo", nivel, partes: partes(titulo[2] ?? "") });
      continue;
    }

    const vineta = VINETA.exec(linea);
    const numero = vineta ? null : NUMERO.exec(linea);
    if (vineta || numero) {
      cerrarParrafo();
      const ordenada = numero !== null;
      const elementos: string[] = [(vineta ?? numero)![ordenada ? 2 : 1] ?? ""];
      // Los elementos siguientes del mismo tipo, y las lineas sangradas que
      // siguen a uno (su continuacion). Una sublista se aplana: mejor plana que
      // perdida.
      while (i + 1 < lineas.length) {
        const siguiente = lineas[i + 1]!;
        const otraVineta = VINETA.exec(siguiente);
        const otroNumero = otraVineta ? null : NUMERO.exec(siguiente);
        if (ordenada ? otroNumero : otraVineta) {
          elementos.push((ordenada ? otroNumero![2] : otraVineta![1]) ?? "");
        } else if (otraVineta || otroNumero) {
          elementos.push(((otraVineta ?? otroNumero)![otraVineta ? 1 : 2] ?? "").trim());
        } else if (/^\s{2,}\S/.test(siguiente)) {
          elementos[elementos.length - 1] += ` ${siguiente.trim()}`;
        } else {
          break;
        }
        i++;
      }
      salida.push({
        tipo: "lista",
        ordenada,
        inicio: ordenada ? Number(numero![1]) : 1,
        elementos: elementos.map((e) => partes(e.trim())),
      });
      continue;
    }

    const cita = CITA.exec(linea);
    if (cita) {
      cerrarParrafo();
      const dentro = [cita[1] ?? ""];
      while (i + 1 < lineas.length) {
        const otra = CITA.exec(lineas[i + 1]!);
        if (!otra) break;
        dentro.push(otra[1] ?? "");
        i++;
      }
      salida.push({ tipo: "cita", partes: partes(dentro.join("\n")) });
      continue;
    }

    parrafo.push(linea);
  }
  cerrarParrafo();
  return salida;
}

function esCierre(linea: string, apertura: string): boolean {
  const recortada = linea.trim();
  return recortada.length >= apertura.length && recortada === apertura[0]!.repeat(recortada.length);
}

/**
 * Lo de dentro de una linea. El codigo en linea va primero: lo que haya entre
 * comillas invertidas es literal, con sus asteriscos. Un marcador sin pareja se
 * queda como texto: mejor un asterisco de mas que una frase que desaparece.
 */
const EN_LINEA = /(`+)([\s\S]*?[^`])\1(?!`)|\*\*(?=\S)([\s\S]*?\S)\*\*|__(?=\S)([\s\S]*?\S)__|(?<![\w*])\*(?=\S)([^*\n]*?\S)\*(?![\w*])|(?<![\w_])_(?=\S)([^_\n]*?\S)_(?![\w_])/g;

export function partes(texto: string): Parte[] {
  const salida: Parte[] = [];
  let desde = 0;
  const texto_ = (hasta: number): void => {
    if (hasta > desde) salida.push({ tipo: "texto", texto: texto.slice(desde, hasta) });
  };
  for (const m of texto.matchAll(EN_LINEA)) {
    texto_(m.index);
    if (m[2] !== undefined) {
      // Como en CommonMark: un espacio a cada lado se quita, para poder escribir `` ` ``.
      const dentro = m[2];
      const recorte = dentro.length > 2 && dentro.startsWith(" ") && dentro.endsWith(" ") ? dentro.slice(1, -1) : dentro;
      salida.push({ tipo: "codigo", texto: recorte });
    } else if (m[3] !== undefined || m[4] !== undefined) {
      salida.push({ tipo: "negrita", texto: (m[3] ?? m[4])! });
    } else {
      salida.push({ tipo: "cursiva", texto: (m[5] ?? m[6])! });
    }
    desde = m.index + m[0].length;
  }
  texto_(texto.length);
  return salida;
}
