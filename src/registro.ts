/**
 * El registro de la app: los `error` y los `aviso` de la ventana, en un
 * archivo que sobrevive a cerrarla.
 *
 * [medido, 25-09-2026] El hilo 20260925-051538-7ad0 murio en la ventana por un
 * fallo al hablar con el modelo, y el texto del proveedor no quedo en ningun
 * sitio: vivia solo en el registro en memoria del servidor (se pierde al
 * cerrar) y no salia ni por stdout ni por stderr. Los avisos de reintento
 * ("Service temporarily overloaded") tampoco quedaban.
 *
 * Solo `error` y `aviso` (lo decide `servidor.ts`): son pocos por turno, y por
 * eso basta escribir sincrono con `appendFileSync`. Los trozos no: serian
 * cientos por paso y no dicen nada que el hilo guardado no diga.
 */

import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";

import { carpetaDeHilos } from "./hilos.js";

/**
 * Pasado esto, el archivo pasa a `registro.1.log` y se empieza otro: nunca hay
 * mas de dos, y el equipo del usuario anda justo de disco. 1 MB son miles de
 * errores, de sobra para ver que paso ayer.
 */
export const TOPE_REGISTRO = 1024 * 1024;

/**
 * Una clave mas corta no se tapa: reemplazar "" o "ab" en todas partes dejaria
 * el texto hecho asteriscos, y ninguna clave de proveedor es tan corta.
 */
const SECRETO_MIN = 8;

/**
 * `<datos>/escuadron/registro.log`, al lado de los hilos, los puntos y los
 * comandos.
 *
 * Sale de `carpetaDeHilos` y no de otra copia de su forma: `hilos.ts` y
 * `comandos.ts` explican por que esas rutas no comparten un helper (moverlas
 * perderia lo que la gente guarda ahi), pero el registro no guarda nada que se
 * pierda si un dia se mueve, y colgado de la de los hilos no puede acabar en
 * otra carpeta de datos que ella (ni en las pruebas, que la cambian).
 */
export function rutaDelRegistro(): string {
  return path.join(path.dirname(carpetaDeHilos()), "registro.log");
}

/**
 * La linea que se apunta: hora ISO (UTC, el mismo reloj que el id de los
 * hilos), tipo, modelo, carpeta y texto, separados por tabuladores.
 *
 * Una linea por evento, para poder leerlo con `grep` o abrirlo como tabla: los
 * saltos de linea y los tabuladores se escriben como `\n`, `\r` y `\t`. Las
 * barras no se escapan, a proposito: una carpeta de Windows con las barras
 * dobladas no se reconoce a simple vista. El precio es que un `\n` que ya
 * viniera escrito en el texto se ve igual que un salto escapado; da igual,
 * porque esto lo lee una persona y ninguna maquina lo vuelve a partir.
 *
 * Los `secretos` (la clave del API) se tapan con `***` ANTES de escapar, en
 * todos los campos: un proveedor puede repetir la clave en su error, y esto
 * acaba en un archivo que se copia para pedir ayuda.
 */
export function lineaDeRegistro(
  evento: { tipo: string; texto: string },
  contexto: { modelo: string; carpeta: string },
  secretos: readonly string[] = [],
  ahora = new Date(),
): string {
  // Las largas primero: si una clave contiene a otra, se tapa entera.
  const tapables = [...new Set(secretos)].filter((s) => s.length >= SECRETO_MIN).sort((a, b) => b.length - a.length);
  const limpiar = (campo: string): string => {
    let texto = campo;
    for (const secreto of tapables) texto = texto.split(secreto).join("***");
    return texto.replace(/\r\n|\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
  };
  return [ahora.toISOString(), evento.tipo, contexto.modelo, contexto.carpeta, evento.texto].map(limpiar).join("\t");
}

/**
 * Anade `linea` al final de `archivo`, creando su carpeta si hace falta. Si con
 * ella el archivo pasaria de `tope`, antes lo renombra a `<nombre>.1.log`
 * (pisando el que hubiera) y empieza otro: asi ninguno pasa del tope, salvo una
 * linea que sola ya lo pase.
 *
 * Lanza si no puede escribir: quien llama decide (la app lo dice una vez por
 * stderr y el servidor se lo traga, ver `registrar` en `servidor.ts`).
 */
export function anadirAlRegistro(archivo: string, linea: string, tope = TOPE_REGISTRO): void {
  const nueva = `${linea}\n`;
  mkdirSync(path.dirname(archivo), { recursive: true });
  const tamano = statSync(archivo, { throwIfNoEntry: false })?.size ?? 0;
  if (tamano > 0 && tamano + Buffer.byteLength(nueva) > tope) {
    const { dir, name, ext } = path.parse(archivo);
    renameSync(archivo, path.join(dir, `${name}.1${ext}`));
  }
  appendFileSync(archivo, nueva);
}
