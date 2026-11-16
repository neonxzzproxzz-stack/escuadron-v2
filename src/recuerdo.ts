/**
 * Lo que la app recuerda de la ultima vez: la carpeta de trabajo y el modelo.
 *
 * [usuario, 25-09-2026] «Recordar el modelo y la carpeta al cerrar: los dos.»
 * Lo que se pase a mano manda, el modelo guardado pasa por la comprobacion de
 * arranque (la hace el servidor con el que le llegue, sea de donde sea) y una
 * carpeta que ya no existe vuelve a la de por defecto.
 *
 * **«A mano» es lo de esa vez** (usuario, 25-09-2026, noche): `--dir`, `--modelo` o
 * `ESCUADRON_MODELO` puesta al lanzar. El `ESCUADRON_MODELO` del `.env` va por
 * DEBAJO de lo guardado: el `.env` del repo la trae, y si mandara, lanzando
 * desde alli nunca se usaria el modelo recordado.
 *
 * **Un modelo por proveedor** (usuario, 25-09-2026, noche), por su `OPENAI_BASE_URL`:
 * el `.env` del repo va a un proveedor y la receta de NVIDIA a otro, y un
 * modelo de uno no existe en el otro. La carpeta es una sola.
 *
 * Se guarda al arrancar y en cada cambio, no al cerrar (ver `alCambiar` en
 * `servidor.ts`): la app puede morir sin cerrarse, y lo de ahora solo cambia
 * por alli. Solo la app: la CLI no lo lee ni lo escribe.
 */

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import type { Encuadre, EstadoDelFondo, Fondo, Tema } from "./eventos.js";
import { carpetaDeHilos, tituloPuesto } from "./hilos.js";
import { ENCUADRES, FONDOS, OSCURECER, TEMAS, pasaDelTope, revisarImagen } from "./ventana/aspecto.js";

export interface Recuerdo {
  version: 1;
  /** La ultima carpeta de trabajo, resuelta. */
  carpeta?: string;
  /** El ultimo modelo de cada proveedor, por `claveDeProveedor`. */
  modelos: Record<string, string>;
  /** El aspecto de la ventana (usuario, 03-11-2026). Sin el, el de escuadron. */
  tema?: Tema;
  /** El fondo de cada tema (usuario, 15-11-2026). Sin el de uno, el suyo de siempre (`FONDO_DE_SIEMPRE`). */
  fondos?: Partial<Record<Tema, Fondo>>;
  /** Cuanto se oscurece la imagen de fondo, uno de `OSCURECER`. */
  oscurecer?: number;
  /** Cuanto mas se oscurece al conversar (usuario, 16-11-2026), con los mismos pasos. */
  alConversar?: number;
  /** Si la imagen llena la ventana o se ve completa (usuario, 16-11-2026). */
  encuadre?: Encuadre;
  /**
   * El nombre que la persona le puso a cada carpeta, por su ruta resuelta
   * (usuario, 16-11-2026: «Cambiar nombre» en el menu de la carpeta del
   * lateral, como en DeepSeek). Solo se ve en la app: la carpeta del disco no
   * cambia. Sin el de una, se ve el de la carpeta.
   */
  nombres?: Record<string, string>;
}

/** Los temas que hay. La lista vive en `ventana/aspecto.ts`, porque la ventana tambien la lee. */
export { TEMAS };

/** El fondo guardado de un tema: uno que no es de `FONDOS` se ignora, sin llevarse el de los otros. */
const FONDO_GUARDADO = z.enum(FONDOS).optional().catch(() => undefined);

/** Lo oscurecido, con o sin conversacion: uno fuera de los pasos se ignora, sin llevarse lo demas. */
const PASO_GUARDADO = z
  .number()
  .refine((n) => (OSCURECER as readonly number[]).includes(n))
  .optional()
  .catch(() => undefined);

/** Son una carpeta y unos nombres: pasado esto, alguien lo inflo a mano. */
const TOPE_ARCHIVO = 64 * 1024;

/**
 * Lo que pueden ocupar los nombres de las carpetas, en bytes de su JSON. El
 * archivo entero tiene tope (`TOPE_ARCHIVO`), y pasado ese tope se tiraria
 * TODO lo guardado, la carpeta y los modelos tambien: los nombres no pueden
 * llegar a el. Con rutas de 60 caracteres y nombres de 100 caben unos cien.
 */
export const TOPE_NOMBRES = 16 * 1024;

/** Si unos nombres caben en lo suyo (`TOPE_NOMBRES`): el servidor no deja poner uno que no quepa. */
export function cabenLosNombres(nombres: Record<string, string>): boolean {
  return Buffer.byteLength(JSON.stringify(nombres)) <= TOPE_NOMBRES;
}

/**
 * Una ruta que se puede guardar: absoluta y en una linea. Una relativa se
 * resolveria contra la carpeta desde la que se lanza, y seria otra cada vez.
 */
function rutaGuardable(ruta: string): boolean {
  return /^[^\r\n]{1,1000}$/.test(ruta) && path.isAbsolute(ruta);
}

/**
 * El modelo acaba en el sistema del turno (`sistemaDelTurno`): una sola linea y
 * corta, como en un hilo, o un archivo editado a mano le colaria parrafos.
 */
const MODELO = z.string().regex(/^[^\r\n]{1,200}$/);

const RECUERDO = z.object({
  version: z.literal(1),
  // Absoluta: una relativa se resolveria contra la carpeta desde la que se
  // lanza, y seria otra cada vez.
  carpeta: z
    .string()
    .regex(/^[^\r\n]{1,1000}$/)
    .refine((ruta) => path.isAbsolute(ruta), "no es una ruta absoluta")
    .optional(),
  modelos: z.record(z.string().max(500), MODELO),
  // Uno que no se conoce (el de una version mas nueva, o tocado a mano) se
  // ignora: rechazarlo tiraria tambien la carpeta y los modelos.
  tema: z
    .enum(TEMAS)
    .optional()
    .catch(() => undefined),
  // Igual, cada tema por su lado: uno roto no se lleva el del otro. Un tema que
  // no hay se cae al leer (`z.object` no deja pasar claves que no conoce), y por
  // eso el `satisfies`: sin la clave de uno nuevo, cada arranque perderia su fondo.
  fondos: z
    .object({ escuadron: FONDO_GUARDADO, oscuro: FONDO_GUARDADO, espejo: FONDO_GUARDADO } satisfies Record<Tema, typeof FONDO_GUARDADO>)
    .optional()
    .catch(() => undefined),
  oscurecer: PASO_GUARDADO,
  alConversar: PASO_GUARDADO,
  encuadre: z
    .enum(ENCUADRES)
    .optional()
    .catch(() => undefined),
  // Cada uno se mira al leerlo (`nombresQueValen`): uno roto no se lleva los otros.
  nombres: z
    .record(z.string(), z.unknown())
    .optional()
    .catch(() => undefined),
});

/**
 * Los nombres de carpeta que valen: ruta absoluta y un nombre como los que se
 * guardan (`tituloPuesto`: una linea, sin espacios de sobra, sin caracteres de
 * control ni de direccion, hasta 100). Lo leido de disco se mira igual que al
 * ponerlo: uno distinto lo cambio alguien a mano, y no se usa.
 */
function nombresQueValen(crudo: Record<string, unknown> | undefined): Record<string, string> {
  const validos: Record<string, string> = {};
  for (const [ruta, nombre] of Object.entries(crudo ?? {})) {
    if (rutaGuardable(ruta) && typeof nombre === "string" && tituloPuesto(nombre) === nombre) validos[ruta] = nombre;
  }
  return validos;
}

/** A donde va el cliente de OpenAI sin `baseURL`: guardar sin clave lo mezclaria con los demas. */
const OPENAI = "https://api.openai.com/v1";

/** `<datos>/escuadron/recuerdo.json`, al lado de los hilos, como `registro.log`. */
export function rutaDelRecuerdo(): string {
  return path.join(path.dirname(carpetaDeHilos()), "recuerdo.json");
}

/**
 * El proveedor de un modelo guardado: su base URL, sin las barras del final
 * (`.../v1/` y `.../v1` son el mismo). Sin ella, la de OpenAI.
 */
export function claveDeProveedor(baseURL: string | undefined): string {
  const limpia = (baseURL ?? "").trim().replace(/\/+$/, "");
  return limpia || OPENAI;
}

/**
 * Lo guardado, o nada. No lanza: un archivo roto no puede impedir abrir la app.
 * Que no exista no es un fallo (la primera vez); que no se pueda usar, si, y
 * se dice en `motivo`.
 */
export function leerRecuerdo(ruta = rutaDelRecuerdo()): { recuerdo: Recuerdo | null; motivo?: string } {
  let crudo: unknown;
  try {
    const tamano = statSync(ruta, { throwIfNoEntry: false })?.size;
    if (tamano === undefined) return { recuerdo: null };
    if (tamano > TOPE_ARCHIVO) return { recuerdo: null, motivo: `${ruta} pasa de ${TOPE_ARCHIVO} bytes` };
    crudo = JSON.parse(readFileSync(ruta, "utf8"));
  } catch (error) {
    return { recuerdo: null, motivo: `${ruta} no se puede leer: ${(error as Error).message}` };
  }
  const leido = RECUERDO.safeParse(crudo);
  if (!leido.success) return { recuerdo: null, motivo: `${ruta} no tiene la forma que se espera` };
  // Lo ignorado no se queda como clave vacia: guardar lo de ahora lo copiaria tal cual.
  const { tema, fondos, oscurecer, alConversar, encuadre, nombres, ...resto } = leido.data;
  const fondosQueValen = Object.fromEntries(Object.entries(fondos ?? {}).filter(([, fondo]) => fondo !== undefined));
  const nombresValidos = nombresQueValen(nombres);
  return {
    recuerdo: {
      ...(resto as Recuerdo),
      ...(tema ? { tema } : {}),
      ...(Object.keys(fondosQueValen).length ? { fondos: fondosQueValen } : {}),
      ...(oscurecer !== undefined ? { oscurecer } : {}),
      ...(alConversar !== undefined ? { alConversar } : {}),
      ...(encuadre ? { encuadre } : {}),
      ...(Object.keys(nombresValidos).length ? { nombres: nombresValidos } : {}),
    },
  };
}

/**
 * Guarda la carpeta y el modelo de ahora, sin tocar los modelos de otros
 * proveedores. Uno roto se rehace con lo de ahora. Lanza si no puede escribir:
 * quien llama decide (la app lo dice una vez por stderr).
 *
 * A un temporal y luego `rename`, como un hilo: un cierre a mitad deja el de
 * antes entero, no un JSON cortado.
 */
export function recordar(
  ahora: { carpeta: string; modelo: string; proveedor: string },
  ruta = rutaDelRecuerdo(),
): void {
  const anterior = leerRecuerdo(ruta).recuerdo;
  // Lo de la configuracion de la ventana (el tema y el fondo) cambia por otro
  // lado (`recordarTema`, `recordarFondo`): aqui solo se copia.
  const { carpeta: _carpeta, modelos: _modelos, version: _version, ...aspecto } = anterior ?? { version: 1, modelos: {} };
  escribir(ruta, {
    version: 1,
    carpeta: path.resolve(ahora.carpeta),
    modelos: { ...anterior?.modelos, [ahora.proveedor]: ahora.modelo },
    ...aspecto,
  });
}

/**
 * Guarda el tema, sin tocar lo demas. Va aparte de `recordar`: cambia desde
 * otro sitio (la configuracion de la ventana) y en otros momentos.
 */
export function recordarTema(tema: Tema, ruta = rutaDelRecuerdo()): void {
  const anterior = leerRecuerdo(ruta).recuerdo;
  escribir(ruta, { ...(anterior ?? { version: 1, modelos: {} }), tema });
}

/**
 * Guarda el fondo de cada tema y como va la imagen (lo oscurecida, lo que se
 * oscurece al conversar y su encuadre), sin tocar lo demas, como el tema. La
 * imagen ya esta en su archivo.
 */
export function recordarFondo(fondo: Omit<EstadoDelFondo, "imagen">, ruta = rutaDelRecuerdo()): void {
  const anterior = leerRecuerdo(ruta).recuerdo;
  escribir(ruta, {
    ...(anterior ?? { version: 1, modelos: {} }),
    fondos: { ...fondo.fondos },
    oscurecer: fondo.oscurecer,
    alConversar: fondo.alConversar,
    encuadre: fondo.encuadre,
  });
}

/**
 * Guarda los nombres de las carpetas, todos (los quitados ya no estan), sin
 * tocar lo demas, como el tema. Sin ninguno, sin la clave.
 */
export function recordarNombres(nombres: Record<string, string>, ruta = rutaDelRecuerdo()): void {
  const anterior = leerRecuerdo(ruta).recuerdo;
  const { nombres: _antes, ...resto } = anterior ?? { version: 1 as const, modelos: {} };
  escribir(ruta, { ...resto, ...(Object.keys(nombres).length ? { nombres: { ...nombres } } : {}) });
}

/**
 * `<datos>/escuadron/fondo.webp`: la imagen de fondo de la persona, una sola,
 * al lado de `recuerdo.json`. Ya reducida y en WebP (la convierte la ventana,
 * ver `ventana/aspecto.ts`); la que eligio en su disco no se toca ni se apunta.
 */
export function rutaDeLaImagen(): string {
  return path.join(path.dirname(carpetaDeHilos()), "fondo.webp");
}

/** La huella de una imagen: cambia con ella, y la ventana sabe que tiene que pedirla otra vez. */
function huellaDe(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

/**
 * La imagen guardada y su huella, o null si no hay (no es un fallo: no se ha
 * elegido ninguna). Una que no vale (cambiada a mano por otro formato, o
 * enorme) no se usa, y se dice por que en `motivo`; una enorme, sin leerla.
 */
export function leerImagen(ruta = rutaDeLaImagen()): { bytes: Buffer; huella: string } | { motivo: string } | null {
  let bytes: Buffer;
  try {
    const tamano = statSync(ruta, { throwIfNoEntry: false })?.size;
    if (tamano === undefined) return null;
    const grande = pasaDelTope(tamano);
    if (grande) return { motivo: `${ruta}: ${grande}` };
    bytes = readFileSync(ruta);
  } catch (error) {
    return { motivo: `${ruta} no se puede leer: ${(error as Error).message}` };
  }
  const motivo = revisarImagen(bytes);
  return motivo ? { motivo: `${ruta}: ${motivo}` } : { bytes, huella: huellaDe(bytes) };
}

/**
 * Guarda la imagen de fondo en lugar de la que hubiera, y devuelve su huella.
 * Lanza si no vale (`revisarImagen`) o no se puede escribir: la de antes sigue
 * entera, porque va a un temporal y luego `rename`, como `recuerdo.json`.
 */
export function guardarImagen(bytes: Buffer, ruta = rutaDeLaImagen()): string {
  const motivo = revisarImagen(bytes);
  if (motivo) throw new Error(motivo);
  mkdirSync(path.dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.tmp`;
  writeFileSync(temporal, bytes);
  renameSync(temporal, ruta);
  return huellaDe(bytes);
}

function escribir(ruta: string, nuevo: Recuerdo): void {
  mkdirSync(path.dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.tmp`;
  writeFileSync(temporal, JSON.stringify(nuevo), "utf8");
  renameSync(temporal, ruta);
}

export interface EntradaDeArranque {
  /** `--dir`, si se paso. */
  dir?: string | undefined;
  /** `--modelo`, o `ESCUADRON_MODELO` puesta al lanzar (no la del `.env`). */
  modeloAMano?: string | undefined;
  /** `ESCUADRON_MODELO` del `.env`: por debajo de lo guardado. */
  modeloDelEnv?: string | undefined;
  /** `claveDeProveedor` del de esta vez. */
  proveedor: string;
  recuerdo: Recuerdo | null;
  /** Sin nada de lo anterior: `trabajo` resuelta y `gpt-4o-mini`. */
  porDefecto: { carpeta: string; modelo: string };
}

/**
 * Con que carpeta y que modelo arranca la app, y lo que haya que decirle a la
 * persona (`notas`). La carpeta sale resuelta.
 *
 * Una carpeta guardada tiene que seguir existiendo: si no, la caja la crearia
 * vacia (`mkdirSync`) y el agente trabajaria en una carpeta que la persona
 * borro. Con `--dir` no se mira, como siempre: ahi la pidio ella.
 */
export function decidirArranque(entrada: EntradaDeArranque): { carpeta: string; modelo: string; notas: string[] } {
  const notas: string[] = [];
  const modelo =
    entrada.modeloAMano ??
    entrada.recuerdo?.modelos[entrada.proveedor] ??
    entrada.modeloDelEnv ??
    entrada.porDefecto.modelo;

  let carpeta = path.resolve(entrada.porDefecto.carpeta);
  const guardada = entrada.recuerdo?.carpeta;
  if (entrada.dir !== undefined) {
    carpeta = path.resolve(entrada.dir);
  } else if (guardada !== undefined) {
    if (esCarpeta(guardada)) carpeta = path.resolve(guardada);
    else notas.push(`La carpeta de la ultima vez (${guardada}) ya no existe: trabajo en ${carpeta}.`);
  }
  return { carpeta, modelo, notas };
}

function esCarpeta(ruta: string): boolean {
  try {
    return statSync(ruta).isDirectory();
  } catch {
    return false;
  }
}
