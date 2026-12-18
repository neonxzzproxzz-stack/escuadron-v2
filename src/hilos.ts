/**
 * Hilos guardados: la conversacion del chat sobrevive a cerrar el programa.
 *
 *   escuadron --seguir --dir trabajo        retoma el ultimo hilo de esa carpeta
 *   escuadron --hilo <id> --dir trabajo     retoma uno concreto
 *   escuadron --hilos --dir trabajo         los que hay
 *
 * **Se guarda solo al ACABAR un turno**, salga como salga (cierre, charla,
 * error o corte): es el unico momento en que toda llamada de la tanda tiene su
 * `tool`. Un hilo guardado a mitad de turno se retomaria con una llamada sin
 * respuesta, y eso es un 400 en el primer mensaje. Por lo mismo, lo que se lee
 * de disco pasa por `historialRoto` antes de volver al modelo.
 *
 * **Un hilo es de UNA carpeta.** Su primer mensaje dice cual, y el modelo se
 * acuerda de lo que leyo alli: retomarlo en otra seria hablarle de archivos que
 * no estan. Cambiar de carpeta es empezar hilo nuevo.
 *
 * **Lo que guarda:** lo que el agente leyo de tus archivos y lo que tu
 * escribiste, en claro. Los secretos que se deciden por nombre (`.env`, claves)
 * ya llegan tapados al historial (`lectura.ts`); lo que pegues tu en el chat,
 * no. Es una copia de contenido del proyecto FUERA del proyecto, junto a los
 * puntos de retorno.
 *
 * **Quien escribio cada mensaje del usuario** va en `estado.marcas` (`marcas.ts`):
 * en memoria la marca va pegada al mensaje y no sale en su JSON, asi que al
 * guardar se escribe aparte y al leer se vuelve a pegar. Un hilo de antes del
 * 14-11-2026 no la trae: se le pone al leerlo, por el texto, como se decidia
 * entonces (`hilos-viejos.ts`), y es el UNICO sitio que lo mira.
 *
 * **Lo que dice cada resultado de si** (si fallo, su codigo, de que esta hecho su
 * texto: `resultado.ts`) va igual, en `estado.resultados`. Un hilo de antes del
 * 15-11-2026 no lo trae: se saca de su texto al leerlo, una vez, como se sacaba
 * entonces (`resultados-viejos.ts`), el UNICO sitio que lo mira.
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import type { EstadoDeConversacion } from "./bucle.js";
import { TOPE_RESUMEN } from "./compactar.js";
import { esFronteraLimpia, historialRoto } from "./historial.js";
import { marcaPorElTexto } from "./hilos-viejos.js";
import { marcar, marcasParaGuardar, ponerMarcasGuardadas, marcasRotas } from "./marcas.js";
import { datosParaGuardar, ponerDatos, ponerDatosGuardados, resultadosRotos } from "./resultado.js";
import { datosPorElTexto } from "./resultados-viejos.js";
import { TOPE_RUTAS } from "./puntos.js";
import { TOPE_LARGO_DE_LINEA, TOPE_LINEAS_ENSENADAS } from "./diferencia.js";

export interface Hilo {
  version: 1;
  id: string;
  /** La carpeta de trabajo, resuelta. Ver `mismaCarpeta`. */
  carpeta: string;
  creado: string;
  actualizado: string;
  /** El primer encargo, recortado: lo que sale en `--hilos`. */
  titulo: string;
  estado: EstadoDeConversacion;
}

/**
 * Lo que la lista ensena de un hilo (`--hilos`, el lateral de la ventana, las
 * carpetas recientes), sin la conversacion, que es lo que pesa. Para retomarlo,
 * `leerHilo` con su id, que lo valida entero.
 *
 * De solo lectura: es el mismo objeto que se guarda en `leidos`, y cambiarlo en
 * una lista lo cambiaria en las siguientes.
 */
export interface ResumenDeHilo {
  readonly id: string;
  readonly carpeta: string;
  readonly titulo: string;
  readonly actualizado: string;
  /** Cuantos mensajes tiene la conversacion. */
  readonly mensajes: number;
}

/** `AAAAMMDD-HHMMSS-xxxx`, en UTC. Sin puntos ni barras: ver `leerHilo`. */
const ID_VALIDO = /^\d{8}-\d{6}-[0-9a-f]{4}$/;

/**
 * Un hilo no es un dataset. El historial se poda por debajo de 240.000
 * caracteres entre turnos (`historial.ts`); esto es solo el techo contra un
 * archivo que alguien haya inflado a mano.
 */
const TOPE_ARCHIVO = 16 * 1024 * 1024;

/**
 * Donde viven los hilos en esta maquina: al lado de los puntos y los comandos.
 *
 * Misma forma que `carpetaDeComandos` y `carpetaDeAlmacenes`, y por lo mismo
 * que ellas NO se comparte: cada una es una ruta que no puede moverse sin
 * perder lo que la gente tiene guardado ahi.
 */
export function carpetaDeHilos(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "hilos");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "hilos");
}

/** Con la fecha delante: ordenar los archivos es ordenarlos por cuando se crearon. */
export function idNuevo(ahora = new Date()): string {
  const fecha = ahora.toISOString().replace(/[-:]/g, "").slice(0, 15).replace("T", "-");
  return `${fecha}-${randomBytes(2).toString("hex")}`;
}

/**
 * Si dos rutas son la misma carpeta de trabajo.
 *
 * En Windows sin distinguir mayusculas: `C:\Users\x\trabajo` y
 * `c:\users\x\Trabajo` son la misma, y tratarlas como dos haria que `--seguir`
 * no encontrara el hilo segun como se escribio `--dir`.
 */
export function mismaCarpeta(a: string, b: string): boolean {
  const x = path.resolve(a);
  const y = path.resolve(b);
  return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * Lo que tiene que tener un hilo leido de disco. Solo los roles que se
 * guardan: un `system` ahi dentro seria alguien metiendole instrucciones al
 * modelo por la puerta de atras.
 */
const LLAMADA = z.object({
  id: z.string(),
  type: z.literal("function"),
  function: z.object({ name: z.string(), arguments: z.string() }),
});
const MENSAJE = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), content: z.string() }),
  z.object({ role: z.literal("assistant"), content: z.string().nullable(), tool_calls: z.array(LLAMADA).optional() }),
  z.object({ role: z.literal("tool"), tool_call_id: z.string(), content: z.string() }),
]);
/** Un texto que acaba dentro de un aviso al modelo: una linea y corta. */
const UNA_LINEA = /^[^\r\n]{0,500}$/;
/**
 * Lo que una escritura le hizo a su archivo (`diferencia.ts`). No vuelve al
 * modelo: solo lo pinta la ventana, con `textContent`. Pero va entero a ella, y
 * los topes son los de `diferencia`: uno editado a mano con un millon de lineas
 * la colgaria al retomar.
 */
const CUENTA = z.number().int().nonnegative();
const CAMBIO = z.object({
  creado: z.boolean(),
  anadidas: CUENTA,
  quitadas: CUENTA,
  tramos: z
    .array(
      z.array(
        z.object({
          tipo: z.enum(["+", "-", "="]),
          n: z.number().int().positive(),
          // +1: los puntos suspensivos de una linea cortada.
          texto: z.string().max(TOPE_LARGO_DE_LINEA + 1),
        }),
      ),
    )
    .refine((tramos) => tramos.flat().length <= TOPE_LINEAS_ENSENADAS, "demasiadas lineas"),
  sinEnsenar: CUENTA,
  aproximado: z.boolean(),
});
/**
 * La marca de un mensaje del usuario (`marcas.ts`): de quien es cada trozo, por su
 * largo. Aqui la forma; que case con su mensaje lo mira `ponerMarcasGuardadas`.
 */
const MARCA = z.object({
  mensaje: z.number().int().nonnegative(),
  trozos: z.array(z.object({ de: z.enum(["persona", "bucle"]), largo: z.number().int().nonnegative() })).min(1),
});
/** El nombre de un modelo: una linea, corta y no vacia. */
const NOMBRE_DE_MODELO = /^[^\r\n]{1,200}$/;
/**
 * Lo que dice un resultado de si (`DatosDeResultado`). No vuelve al modelo: lo leen
 * el bucle al retomar y las caras, que lo pintan con `textContent`. Aqui la forma y
 * los topes; que casen con su texto lo mira `ponerDatosGuardados`. La ruta de una
 * salida guardada, en una linea: la ventana la ensena.
 */
const DATOS = z.object({
  fallo: z.boolean(),
  cierra: z.literal(true).optional(),
  correr: z
    .object({
      codigo: z.number().int().nullable(),
      segundoPlano: z.boolean(),
      salida: z.string().regex(/^[^\r\n]{1,4096}$/).optional(),
    })
    .optional(),
  // Sin esto zod lo quitaria al leer, y la fila de una lectura reabierta no diria el trozo.
  lectura: z
    .object({ desde: z.number().int().positive(), hasta: z.number().int().positive(), total: z.number().int().nonnegative() })
    .optional(),
  tramos: z
    .array(
      z.object({
        es: z.enum(["texto", "marco", "nota", "notaDelModelo", "codigo", "loDiceElDiff"]),
        largo: z.number().int().positive(),
      }),
    )
    .max(10_000),
});

const HILO = z.object({
  version: z.literal(1),
  id: z.string().regex(ID_VALIDO),
  carpeta: z.string(),
  creado: z.string(),
  actualizado: z.string(),
  titulo: z.string(),
  estado: z.object({
    mensajes: z.array(MENSAJE).min(1),
    corte: z.enum(["usuario", "error"]).nullable(),
    // De quien era el turno cortado y si toco algo. Sin esto en el esquema, zod
    // lo quitaria al leer y retomar volveria a decirle al modelo que el turno
    // muerto de otro era suyo. Los hilos de antes del 27-09 no lo traen.
    turnoCortado: z.object({ modelo: z.string().regex(NOMBRE_DE_MODELO), pudoTocar: z.boolean() }).optional(),
    // El ultimo turno se quedo sin pasos: lo mismo que `turnoCortado`, y por lo mismo.
    // Desde el 11-11; los de antes no lo traen y se retoman como siempre.
    sinPasos: z.object({ modelo: z.string().regex(NOMBRE_DE_MODELO), pudoTocar: z.boolean() }).optional(),
    // Acaba dentro de un aviso al modelo (`notaDeCambioDeModelo`): una sola
    // linea y corta, o un hilo editado a mano le colaria parrafos enteros.
    modelo: z.string().regex(NOMBRE_DE_MODELO).optional(),
    // Sin esto zod lo quitaria al leer, y retomar en el otro modo no se diria.
    soloPlan: z.boolean().optional(),
    // Los puntos de la conversacion: retomarla trae los botones de deshacer. El
    // hash acaba en una orden de git, asi que 40 hexadecimales y nada mas.
    puntos: z
      .array(
        z.object({
          punto: z.string().regex(/^[0-9a-f]{40}$/),
          mensaje: z.number().int().nonnegative(),
          antesDe: z.string().regex(UNA_LINEA),
        }),
      )
      .optional(),
    // Lo deshecho que el modelo aun no sabe. Acaba dentro de un aviso para el:
    // en una linea, como el modelo de arriba.
    deshecho: z
      .object({
        antesDe: z.string().regex(UNA_LINEA),
        rutas: z.array(z.string().regex(UNA_LINEA)).max(TOPE_RUTAS),
        hayMas: z.boolean(),
      })
      .optional(),
    // Sin esto zod lo quitaria al leer, y las filas de un hilo retomado salian sin «+10 −13».
    cambios: z.array(z.object({ mensaje: z.number().int().nonnegative(), cambio: CAMBIO })).optional(),
    // Cuando escribio la persona cada mensaje: solo se ensena («Hace 26 minutos») y
    // no llega al modelo, asi que unas rotas se quitan sin tirar el hilo entero.
    horas: z
      .array(z.object({ mensaje: z.number().int().nonnegative(), cuando: z.iso.datetime() }))
      .optional()
      .catch(undefined),
    // Quien escribio cada mensaje del usuario. Desde el 14-11-2026; un hilo sin
    // esto es de antes, y se le pone al leerlo. Una version de antes lo ignora.
    marcas: z.array(MARCA).optional(),
    // Lo que dice cada resultado de si. Desde el 15-11-2026; como `marcas`.
    resultados: z.array(z.object({ mensaje: z.number().int().nonnegative(), datos: DATOS })).optional(),
    // Checkpoint de auto-compactacion (indice 0-based sobre `mensajes`). Opcional: hilos viejos no lo traen.
    compactacion: z
      .object({
        desde: z.number().int().min(0),
        resumen: z.string().min(1).max(TOPE_RESUMEN),
      })
      .optional(),
  }),
});

/** El problema de un estado para volver al modelo, o "" si vale. */
function estadoRoto(estado: EstadoDeConversacion): string {
  if (estado.mensajes[0]?.role !== "user") return "no empieza por un mensaje del usuario";
  const base = historialRoto(estado.mensajes) || marcasRotas(estado.mensajes) || resultadosRotos(estado.mensajes);
  if (base) return base;
  if (estado.compactacion) {
    const { desde, resumen } = estado.compactacion;
    if (!Number.isInteger(desde) || desde < 0 || desde > estado.mensajes.length) {
      return `la compactacion apunta fuera del historial (${desde})`;
    }
    if (!resumen.trim() || resumen.length > TOPE_RESUMEN) {
      return "el resumen de compactacion esta vacio o pasa del tope";
    }
    if (!esFronteraLimpia([{ role: "system", content: "" }, ...estado.mensajes], desde + 1)) {
      return `la compactacion apunta a una frontera rota (${desde})`;
    }
  }
  return "";
}

/**
 * Escribe el hilo, sustituyendo al que tenga su id. Lanza si no se puede.
 *
 * Primero a un temporal y luego `rename`: un cierre a mitad de escritura deja
 * el hilo anterior entero, no un JSON cortado que ya no se podria retomar.
 */
export function guardarHilo(hilo: Hilo, carpeta = carpetaDeHilos()): void {
  if (!ID_VALIDO.test(hilo.id)) throw new Error(`'${hilo.id}' no es un id de hilo`);
  const roto = estadoRoto(hilo.estado);
  if (roto) throw new Error(`no se guarda un hilo que no se podria retomar: ${roto}`);
  mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, `${hilo.id}.json`);
  const temporal = `${destino}.${process.pid}.tmp`;
  // Las marcas y los datos de los resultados, aparte: pegados al mensaje, `JSON.stringify` no los ve.
  const enDisco = {
    ...hilo,
    estado: {
      ...hilo.estado,
      marcas: marcasParaGuardar(hilo.estado.mensajes),
      resultados: datosParaGuardar(hilo.estado.mensajes),
    },
  };
  writeFileSync(temporal, JSON.stringify(enDisco), "utf8");
  renameSync(temporal, destino);
  olvidar(carpeta, hilo.id);
}

/**
 * El hilo, o por que no se puede retomar. No lanza: lo que se lee de disco
 * puede venir roto, y eso se le dice a la persona, no se le tira un stack.
 *
 * El id se valida contra una lista blanca y NO se limpia, como el nombre de un
 * comando guardado: `../secreto` no es un id raro, es salir de la carpeta.
 */
export function leerHilo(id: string, carpeta = carpetaDeHilos()): { hilo: Hilo } | { motivo: string } {
  if (!ID_VALIDO.test(id)) {
    return { motivo: `'${id}' no es un id de hilo (son como 20260922-211507-a1b2; los tienes con --hilos)` };
  }
  const ruta = path.join(carpeta, `${id}.json`);
  if (!existsSync(ruta)) return { motivo: `no hay ningun hilo '${id}' en ${carpeta}` };
  let crudo: unknown;
  try {
    if (statSync(ruta).size > TOPE_ARCHIVO) return { motivo: `el hilo '${id}' pasa de ${TOPE_ARCHIVO} bytes` };
    crudo = JSON.parse(readFileSync(ruta, "utf8"));
  } catch (error) {
    return { motivo: `el hilo '${id}' no se puede leer: ${(error as Error).message}` };
  }
  const leido = HILO.safeParse(crudo);
  if (!leido.success || leido.data.id !== id) {
    return { motivo: `el archivo de '${id}' no es un hilo valido` };
  }
  const { marcas, resultados, ...estado } = leido.data.estado;
  const hilo = { ...leido.data, estado } as Hilo;
  // Las guardadas, si las trae, o las de su texto si es de antes de que las hubiera.
  // Unas que no casan no se cambian por las del texto: el hilo se escribio con
  // ellas, y adivinar seria peor que rechazarlo.
  if (marcas) {
    const problema = ponerMarcasGuardadas(hilo.estado.mensajes, marcas);
    if (problema) return { motivo: `el hilo '${id}' no se puede retomar: ${problema}` };
  } else {
    for (const mensaje of hilo.estado.mensajes) if (mensaje.role === "user") marcar(mensaje, marcaPorElTexto(mensaje.content));
  }
  // Lo mismo con los datos de los resultados (`resultado.ts`).
  if (resultados) {
    const problema = ponerDatosGuardados(hilo.estado.mensajes, resultados);
    if (problema) return { motivo: `el hilo '${id}' no se puede retomar: ${problema}` };
  } else {
    // El nombre de cada uno, de su llamada: la herramienta dice como se leia su texto.
    const nombres = new Map<string, string>();
    for (const mensaje of hilo.estado.mensajes) {
      if (mensaje.role === "assistant") for (const llamada of mensaje.tool_calls ?? []) nombres.set(llamada.id, llamada.function.name);
      if (mensaje.role === "tool") ponerDatos(mensaje, datosPorElTexto(nombres.get(mensaje.tool_call_id) ?? "", mensaje.content));
    }
  }
  const roto = estadoRoto(hilo.estado);
  if (roto) return { motivo: `el hilo '${id}' no se puede retomar: ${roto}` };
  return { hilo };
}

/** Lo mas largo que puede ser un nombre puesto a mano: la lista lo corta con puntos suspensivos mucho antes. */
export const TOPE_TITULO = 100;

/**
 * El nombre que la persona le pone a una conversacion (el menu de la ventana),
 * en una linea y sin espacios de sobra, o null si no vale: vacio, mas largo
 * que `TOPE_TITULO`, o con un caracter de control o de direccion del texto
 * (con uno de estos, la lista ensenaria el nombre al reves de como es).
 */
export function tituloPuesto(texto: string): string | null {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (!limpio || limpio.length > TOPE_TITULO) return null;
  if (/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(limpio)) return null;
  return limpio;
}

/**
 * Le pone otro nombre a un hilo guardado. Lo demas se queda como estaba: la
 * conversacion y la fecha, para que renombrar no la suba en la lista.
 */
export function renombrarHilo(id: string, titulo: string, carpeta = carpetaDeHilos()): { hilo: Hilo } | { motivo: string } {
  const leido = leerHilo(id, carpeta);
  if ("motivo" in leido) return leido;
  const hilo = { ...leido.hilo, titulo };
  guardarHilo(hilo, carpeta);
  return { hilo };
}

/**
 * Borra un hilo guardado, para siempre (la ventana pide que si antes). Por que
 * no se pudo, o null si se borro. El id, como al leer: lista blanca y sin
 * limpiar, que aqui un `../` borraria fuera de la carpeta.
 */
export function eliminarHilo(id: string, carpeta = carpetaDeHilos()): string | null {
  if (!ID_VALIDO.test(id)) return `'${id}' no es un id de hilo`;
  const ruta = path.join(carpeta, `${id}.json`);
  if (!existsSync(ruta)) return `no hay ningun hilo '${id}' en ${carpeta}`;
  rmSync(ruta);
  olvidar(carpeta, id);
  return null;
}

/**
 * Los hilos de una carpeta de trabajo, el mas reciente primero: su resumen.
 * Uno que no se puede leer no tumba la lista: se salta.
 */
export function hilosDe(carpetaDeTrabajo: string, carpeta = carpetaDeHilos()): ResumenDeHilo[] {
  return todos(carpeta).filter((hilo) => mismaCarpeta(hilo.carpeta, carpetaDeTrabajo));
}

/**
 * Las carpetas de trabajo de los hilos guardados, una vez cada una y la del
 * mas reciente primero: el menu de la carpeta en la ventana. Salen de lo que
 * ya hay en disco, sin lista aparte que mantener.
 */
export function carpetasRecientes(carpeta = carpetaDeHilos(), tope = 8): string[] {
  const vistas: string[] = [];
  for (const hilo of todos(carpeta)) {
    if (vistas.length >= tope) break;
    if (!vistas.some((vista) => mismaCarpeta(vista, hilo.carpeta))) vistas.push(hilo.carpeta);
  }
  return vistas;
}

/**
 * Los hilos guardados, por su carpeta de trabajo: cada carpeta una vez (por
 * `mismaCarpeta`), la de su hilo mas reciente primero, y dentro de cada una el
 * mas reciente primero. El lateral de la ventana, que ensena todas (usuario,
 * 16-11: «varias carpetas, como Claude Code»). Una pasada por la lista, no una
 * por carpeta.
 */
export function hilosPorCarpeta(carpeta = carpetaDeHilos()): Array<{ carpeta: string; hilos: ResumenDeHilo[] }> {
  const grupos: Array<{ carpeta: string; hilos: ResumenDeHilo[] }> = [];
  for (const hilo of todos(carpeta)) {
    const grupo = grupos.find((g) => mismaCarpeta(g.carpeta, hilo.carpeta));
    if (grupo) grupo.hilos.push(hilo);
    else grupos.push({ carpeta: hilo.carpeta, hilos: [hilo] });
  }
  return grupos;
}

/** Lo que dio `leerHilo` con un archivo, resumido, y la firma que tenia antes de leerlo. */
type Leido = { firma: string } & ({ resumen: ResumenDeHilo } | { motivo: string });

/**
 * Lo leido de cada carpeta de hilos, por nombre de archivo.
 *
 * La ventana pide la lista al acabar CADA turno y al conectar, y leerlos todos
 * cada vez era releer, parsear y validar decenas de MB, sincrono, en el bucle
 * de eventos del servidor. Asi un listado cuesta un `stat` por archivo y relee
 * solo lo que cambio [medido, 15-11-2026, 200 hilos de 222 KB: una mediana de
 * 142 a 167 ms por listado sin esto, y de 1,2 a 1,3 ms con esto]. En memoria y
 * no en un indice en disco: lo caro es el servidor, que vive lo que la app, y
 * un indice seria otro archivo de disco que validar y tener al dia entre la CLI
 * y la app, y aun asi haria falta el `stat` para saber si sigue valiendo.
 */
const leidos = new Map<string, Map<string, Leido>>();

/**
 * Lo que `stat` cambia cuando alguien escribe o sustituye el archivo: tamano,
 * fecha de modificacion e inodo (`guardarHilo` sustituye con `rename`). Un
 * cambio de mas solo cuesta releer uno; uno de menos dejaria en la lista un
 * hilo viejo.
 *
 * Sin `ctime`: en Windows es la ChangeTime de NTFS, y si la moviera quien solo
 * lee (un antivirus que deja la fecha de acceso como estaba), aqui no se
 * acertaria nunca [SUPUESTO: no se ha visto, y no se ha mirado en Windows].
 */
function firma(ruta: string): string {
  const { size, mtimeMs, ino } = statSync(ruta);
  return `${size}:${mtimeMs}:${ino}`;
}

/**
 * Lo que escribe o borra este proceso se relee aunque la firma no lo note: con
 * fechas gruesas (FAT) y sin inodos, un nombre cambiado por otro igual de largo
 * deja el archivo con el mismo tamano y la misma fecha.
 */
function olvidar(carpeta: string, id: string): void {
  leidos.get(path.resolve(carpeta))?.delete(`${id}.json`);
}

/** Lo que la lista necesita de lo que dio `leerHilo`: el resumen, o por que no vale. */
function resumir(leido: { hilo: Hilo } | { motivo: string }): { resumen: ResumenDeHilo } | { motivo: string } {
  if ("motivo" in leido) return leido;
  const { id, carpeta, titulo, actualizado, estado } = leido.hilo;
  return { resumen: { id, carpeta, titulo, actualizado, mensajes: estado.mensajes.length } };
}

/** Todos los hilos que se pueden leer, resumidos y el mas reciente primero. */
function todos(carpeta: string): ResumenDeHilo[] {
  const clave = path.resolve(carpeta);
  let archivos: string[];
  try {
    archivos = readdirSync(carpeta).filter((a) => a.endsWith(".json"));
  } catch {
    leidos.delete(clave);
    return []; // no esta la carpeta: no es un fallo, es que no hay ninguno
  }
  const antes = leidos.get(clave);
  // Se rehace entero: lo que ya no esta en la carpeta sale tambien de aqui.
  const ahora = new Map<string, Leido>();
  for (const archivo of archivos) {
    const id = archivo.slice(0, -".json".length);
    if (!ID_VALIDO.test(id)) continue; // `leerHilo` lo rechazaria sin abrirlo
    let deAhora: string;
    try {
      deAhora = firma(path.join(carpeta, archivo));
    } catch {
      continue; // se borro entre `readdirSync` y `statSync`
    }
    const visto = antes?.get(archivo);
    // La firma, ANTES de leer: si otro lo reescribe mientras se lee, la del
    // listado siguiente ya no casa y se relee. Tomada despues, se quedaria lo viejo.
    ahora.set(archivo, visto?.firma === deAhora ? visto : { firma: deAhora, ...resumir(leerHilo(id, carpeta)) });
  }
  leidos.set(clave, ahora);
  const resumenes: ResumenDeHilo[] = [];
  for (const leido of ahora.values()) if ("resumen" in leido) resumenes.push(leido.resumen);
  return resumenes.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
}
