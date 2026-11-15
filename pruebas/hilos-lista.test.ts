/**
 * Listar los hilos guardados sin releerlos (`hilosDe`, `carpetasRecientes`).
 *
 * La ventana pide la lista al acabar CADA turno y al conectar, y cada listado
 * leia, parseaba y validaba todos los archivos de hilos, de todas las carpetas
 * [medido, 15-11-2026, 200 hilos de 222 KB: una mediana de 142 a 167 ms por
 * listado]. Ahora se relee solo lo que cambio desde el anterior. Lo que no
 * puede pasar es lo contrario: que la lista ensene un hilo viejo, uno borrado o
 * uno que `leerHilo` ya rechaza.
 *
 * Las lecturas se cuentan espiando `node:fs`: aqui y no en `hilos.test.ts`,
 * para que el espia no ande por debajo de las demas. Los hilos se escriben a
 * mano, como los dejaria otro proceso; lo que escribe este, con `guardarHilo`,
 * tiene su prueba.
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { PathLike, StatSyncOptions } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Mensaje } from "../src/historial.js";
import { carpetasRecientes, eliminarHilo, hilosDe, renombrarHilo } from "../src/hilos.js";
import type { Hilo } from "../src/hilos.js";

const espia = vi.hoisted(() => ({
  /** Un sistema de archivos que de cada archivo solo distingue el tamano: fechas gruesas y sin inodos. */
  soloElTamano: false,
  /** Lo que hace "otro proceso" justo despues de que se lea un archivo. */
  trasLeer: undefined as ((archivo: string) => void) | undefined,
}));

vi.mock(import("node:fs"), async (original) => {
  const fs = await original();
  const statSync = ((archivo: PathLike, opciones?: StatSyncOptions) => {
    const real = fs.statSync(archivo, opciones);
    return espia.soloElTamano && real ? { size: real.size, mtimeMs: 0, ino: 0 } : real;
  }) as typeof fs.statSync;
  const readFileSync = vi.fn((...args: Parameters<typeof fs.readFileSync>) => {
    const leido = fs.readFileSync(...args);
    espia.trasLeer?.(String(args[0]));
    return leido;
  });
  // `vi.fn` se queda con una sola de las firmas de `readFileSync`, y el modulo las necesita todas.
  return { ...fs, statSync, readFileSync: readFileSync as unknown as typeof fs.readFileSync };
});

let base: string;
let carpeta: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), "escuadron-lista-"));
  carpeta = path.join(base, "hilos");
  mkdirSync(carpeta);
  vi.mocked(readFileSync).mockClear();
});
afterEach(() => {
  espia.soloElTamano = false;
  espia.trasLeer = undefined;
  rmSync(base, { recursive: true, force: true });
});

const TIENDA = path.resolve("/proyectos/tienda");
const BLOG = path.resolve("/proyectos/blog");

const conversacion = (): Mensaje[] => [
  { role: "user", content: `Carpeta de trabajo: ${TIENDA}\n\nMensaje del usuario: arregla el carrito` },
  {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "call_1", type: "function", function: { name: "listar", arguments: "{}" } }],
  },
  { role: "tool", tool_call_id: "call_1", content: "1 archivo:\ncarrito.js" },
  { role: "assistant", content: "Listo." },
];

/** El `n`-esimo, de 1 a 9: el id y la fecha salen de `n`, asi que el mas reciente es el de `n` mas alto. */
const hilo = (n: number, cambios: Partial<Hilo> = {}): Hilo => ({
  version: 1,
  id: `2026091${n}-100000-000${n}`,
  carpeta: TIENDA,
  creado: `2026-09-1${n}T10:00:00.000Z`,
  actualizado: `2026-09-1${n}T10:00:00.000Z`,
  titulo: `hilo ${n}`,
  estado: { mensajes: conversacion(), corte: null },
  ...cambios,
});

const ruta = (id: string): string => path.join(carpeta, `${id}.json`);

/** Como lo dejaria otro proceso, o alguien a mano: sin pasar por `guardarHilo`. */
const escribir = (id: string, contenido: Hilo | string): void =>
  writeFileSync(ruta(id), typeof contenido === "string" ? contenido : JSON.stringify(contenido), "utf8");

/** Los hilos leidos de disco desde el ultimo `mockClear`, por id y en orden. */
const leidos = (): string[] =>
  vi
    .mocked(readFileSync)
    .mock.calls.map(([archivo]) => String(archivo))
    .filter((archivo) => path.dirname(archivo) === carpeta)
    .map((archivo) => path.basename(archivo, ".json"))
    .sort();

const titulos = (carpetaDeTrabajo: string): string[] => hilosDe(carpetaDeTrabajo, carpeta).map((h) => h.titulo);

describe("listar los hilos no relee lo que no cambio", () => {
  it("el segundo listado sin cambios no vuelve a leer ningun archivo", () => {
    for (const h of [hilo(1), hilo(2), hilo(3, { carpeta: BLOG })]) escribir(h.id, h);

    expect(titulos(TIENDA)).toEqual(["hilo 2", "hilo 1"]);
    // El primero si los lee todos, de todas las carpetas: y asi se ve que el espia cuenta.
    expect(leidos()).toEqual([hilo(1).id, hilo(2).id, hilo(3).id]);
    vi.mocked(readFileSync).mockClear();

    expect(titulos(TIENDA)).toEqual(["hilo 2", "hilo 1"]);
    expect(titulos(BLOG)).toEqual(["hilo 3"]);
    expect(carpetasRecientes(carpeta)).toEqual([BLOG, TIENDA]);
    expect(leidos()).toEqual([]);
  });
});

describe("lo que cambia se ve en el listado siguiente", () => {
  it("lo cambiado fuera de este proceso, y solo eso se relee: uno reescrito, uno roto, uno arreglado, uno nuevo y uno borrado", () => {
    escribir(hilo(1).id, hilo(1)); // se reescribe con otro nombre
    escribir(hilo(2).id, hilo(2)); // se rompe
    escribir(hilo(3).id, "{ roto"); // se arregla
    escribir(hilo(4).id, hilo(4)); // se borra
    escribir(hilo(5).id, hilo(5)); // no se toca
    expect(titulos(TIENDA)).toEqual(["hilo 5", "hilo 4", "hilo 2", "hilo 1"]);
    vi.mocked(readFileSync).mockClear();

    // Cada cambio, con otro tamano: asi no depende de lo fino que sea el reloj del sistema de archivos.
    escribir(hilo(1).id, hilo(1, { titulo: "hilo 1, renombrado por otro" }));
    escribir(hilo(2).id, "{ roto");
    escribir(hilo(3).id, hilo(3));
    rmSync(ruta(hilo(4).id));
    escribir(hilo(6).id, hilo(6, { carpeta: BLOG }));

    expect(titulos(TIENDA)).toEqual(["hilo 5", "hilo 3", "hilo 1, renombrado por otro"]);
    expect(carpetasRecientes(carpeta)).toEqual([BLOG, TIENDA]);
    expect(leidos()).toEqual([1, 2, 3, 6].map((n) => hilo(n).id));
  });

  it("lo que renombra o borra este proceso, aunque el archivo parezca el mismo (fechas gruesas, como en FAT)", () => {
    // Ahi, el mismo tamano es el mismo archivo: cambiar el nombre por otro igual
    // de largo, o borrarlo y que otro lo vuelva a crear igual de largo, no se notaria.
    espia.soloElTamano = true;
    const id = hilo(1).id;
    escribir(id, hilo(1));
    expect(renombrarHilo(id, "nombre A", carpeta)).toHaveProperty("hilo"); // ya en el formato de `guardarHilo`
    expect(titulos(TIENDA)).toEqual(["nombre A"]);
    const tamano = statSync(ruta(id)).size;

    expect(renombrarHilo(id, "nombre B", carpeta)).toHaveProperty("hilo");
    expect(statSync(ruta(id)).size, "la prueba solo vale si el tamano no cambia").toBe(tamano);
    expect(titulos(TIENDA)).toEqual(["nombre B"]);

    // Borrado y vuelto a crear por otro proceso, sin que nadie liste en medio.
    const crudo = readFileSync(ruta(id), "utf8");
    expect(eliminarHilo(id, carpeta)).toBe(null);
    escribir(id, crudo.replace('"titulo":"nombre B"', '"titulo":"nombre C"'));
    expect(statSync(ruta(id)).size, "la prueba solo vale si el tamano no cambia").toBe(tamano);
    expect(titulos(TIENDA)).toEqual(["nombre C"]);
  });

  it("uno que otro proceso reescribe MIENTRAS se lee no se queda viejo en la lista", () => {
    escribir(hilo(1).id, hilo(1));
    let reescrito = false;
    espia.trasLeer = (archivo) => {
      if (reescrito || archivo !== ruta(hilo(1).id)) return;
      reescrito = true;
      escribir(hilo(1).id, hilo(1, { titulo: "hilo 1, reescrito mientras se leia" }));
    };

    expect(titulos(TIENDA)).toEqual(["hilo 1"]);
    expect(reescrito).toBe(true);
    expect(titulos(TIENDA)).toEqual(["hilo 1, reescrito mientras se leia"]);
  });
});
