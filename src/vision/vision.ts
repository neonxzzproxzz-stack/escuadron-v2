/**
 * `ver_codigo`: ver un proyecto como lo ve su compilador, no como texto.
 *
 * Esto es lo comun a todos los lenguajes: que se pide, que archivos entran, las
 * reglas (la ambiguedad se rechaza, la lista larga se corta diciendo que falta) y
 * el texto que lee el modelo. Lo que sabe leer cada lenguaje vive aparte y solo
 * devuelve datos (`lenguaje.ts`):
 *
 *   - `typescript.ts`: el compilador en un hilo. Referencias y errores de tipos de verdad.
 *   - `python.ts`: el `ast` del interprete. Referencias por nombre y errores de sintaxis.
 *
 * Un proyecto con los dos se mira en los dos y sale en una sola respuesta. Si uno
 * falla (no hay Python, se paso de plazo), lo del otro sale igual y se dice que
 * parte no se miro: medio resultado callado parece entero.
 */

import { statSync } from "node:fs";
import path from "node:path";

import { esSecreto, recorrer, TOPE_ARCHIVOS } from "../lectura.js";
import { bien, conMas, fallido, type Resultado } from "../resultado.js";
import {
  FalloDeVision,
  type Declaracion,
  type ErroresConAlcance,
  type Fallo,
  type Lenguaje,
  type Uso,
} from "./lenguaje.js";
import { VisionPython, type OpcionesPython } from "./python.js";
import { VisionTs, type OpcionesTs } from "./typescript.js";

export const QUE_VER = ["simbolos", "definicion", "referencias", "errores"] as const;
export type QueVer = (typeof QUE_VER)[number];

/** Extensiones soportadas por Vision (TS/JS y Python) para filtrar rapido sin abrir workers. */
const EXTENSIONES_VISION = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".py", ".pyi"]);

/** Si `ruta` corresponde a un archivo TS/JS/Python analizable por Vision (nunca secretos). */
export function esArchivoSoportadoPorVision(ruta: string): boolean {
  return !esSecreto(ruta) && EXTENSIONES_VISION.has(path.extname(ruta).toLowerCase());
}

export interface PeticionDeVision {
  que: QueVer;
  simbolo?: string | undefined;
  /** Absoluta y ya resuelta por la caja. */
  ruta?: string | undefined;
}

export type OpcionesDeVision = OpcionesTs & OpcionesPython;

/** Mas que esto es generado o minificado: parsearlo cuesta y no le dice nada a nadie. */
const TOPE_TAMANO = 512 * 1024;
const TOPE_RESULTADOS = 60;
const TOPE_SIMBOLOS = 200;
const TOPE_MENSAJE = 300;
const TOPE_ROTOS = 5;

const PARA_OTROS = "Para otro lenguaje: `buscar`, y `leer_archivo` con `esquema: true`.";

/**
 * `ESCUADRON_SIN_VISION=1` apaga `ver_codigo` y los errores tras editar: la
 * herramienta, su linea del sistema y lo que se anade a una edicion. Solo existe
 * para medir con y sin (`medir.js`), como `ESCUADRON_SIN_INDICE`: sin esto no habia
 * forma de saber si ayuda. Se lee en cada llamada, no al cargar.
 */
export function visionApagada(): boolean {
  return process.env["ESCUADRON_SIN_VISION"] === "1";
}

/**
 * `ESCUADRON_SIN_AVISO=1` apaga solo los errores tras editar y deja `ver_codigo`:
 * con `ESCUADRON_SIN_VISION` se median los dos juntos, y no se sabia cual ayudaba.
 */
export function avisoApagado(): boolean {
  return visionApagada() || process.env["ESCUADRON_SIN_AVISO"] === "1";
}

const enWindows = process.platform === "win32";
const conBarras = (f: string): string => f.split(path.sep).join("/");

/** Una peticion ya validada: que archivos entran, de que lenguajes, y lo que hay que avisar al final. */
interface Consulta {
  ruta: string | undefined;
  enJuego: Lenguaje[];
  porLenguaje: Map<Lenguaje, string[]>;
  avisos: string[];
  corte: AbortSignal | undefined;
}

export type ResultadoSimboloEnArchivo =
  | { tipo: "encontrado"; desde: number; hasta: number; nombre: string }
  | { tipo: "importado"; archivoRelativo: string; simbolo: string }
  | { tipo: "ambiguo"; variantes: string[] }
  | { tipo: "no_encontrado"; parecidos: string[] }
  | { tipo: "roto"; error: Fallo }
  | { tipo: "no_soportado" }
  | { tipo: "fallo"; motivo: string };

export class Vision {
  private readonly lenguajes: Lenguaje[];
  /** Una cola por lenguaje: TS y Python corren en paralelo sin pisarse entre si ni mezclar IPC dentro de un mismo worker. */
  private readonly colas = new Map<Lenguaje, Promise<unknown>>();
  /** Ultimos archivos revisados por `erroresDe` para cada ruta objetivo (comparte el alcance con Capa A sin repetir IPC). */
  private readonly ultimoAlcance = new Map<string, string[]>();

  constructor(
    private readonly raiz: string,
    opciones: OpcionesDeVision = {},
  ) {
    this.lenguajes = [new VisionTs(raiz, opciones), new VisionPython(raiz, opciones)];
  }

  /** Si algun lenguaje tiene algo abierto: lo que gasta memoria. */
  get abierta(): boolean {
    return this.lenguajes.some((l) => l.abierta);
  }

  cerrar(): void {
    for (const lenguaje of this.lenguajes) lenguaje.cerrar();
  }

  /** Serializa llamadas dentro de un mismo lenguaje para que ningun worker reciba dos peticiones solapadas. */
  private encolar<T>(lenguaje: Lenguaje, hacer: () => Promise<T>): Promise<T> {
    const previa = this.colas.get(lenguaje) ?? Promise.resolve();
    const turno = previa.then(hacer);
    this.colas.set(lenguaje, turno.catch(() => undefined));
    return turno;
  }

  /**
   * Consulta `ver_codigo`. Cada lenguaje corre en su propia cola determinista
   * (`this.colas`), permitiendo que TS y Python trabajen en paralelo con orden
   * fijo en resultados, `avisos` y `rotos`. `corte` lanza siempre.
   */
  pedir(peticion: PeticionDeVision, corte?: AbortSignal): Promise<Resultado> {
    return this.atender(peticion, corte);
  }

  /**
   * Los errores de UN archivo, como datos: para mirar solo lo que cambio una
   * edicion (`herramientas.ts`), sin que el modelo lo pida. `null` es "no se mira":
   * otro lenguaje, nombre de secreto, demasiado grande, o el analizador falla (no hay
   * Python, el plazo). Lo que el modelo no pidio no se le llena de avisos; cuando lo
   * pida con `ver_codigo`, el fallo se le dice. Un archivo que no existe no tiene
   * errores. Cortar lanza, como siempre. Va por la cola de su lenguaje.
   */
  erroresDe(ruta: string, corte?: AbortSignal, conDependientes = true): Promise<Fallo[] | null> {
    const lenguaje = this.lenguajeDe(ruta);
    if (!lenguaje || esSecreto(ruta)) return Promise.resolve(null);
    return this.encolar(lenguaje, () => this.erroresDeUno(ruta, lenguaje, corte, conDependientes));
  }

  /** Archivos revisados en la ultima llamada a `erroresDe(ruta)`, o null si aun no se ha consultado. */
  alcanceDe(ruta: string): string[] | null {
    return this.ultimoAlcance.get(this.claveRuta(ruta)) ?? null;
  }

  /**
   * Comprobacion agrupada de errores sobre un lote de rutas en una sola pasada
   * por lenguaje (TS/JS con dependientes y lote unico en Python), usada por Capa A
   * al cerrar y al capturar baselines antes de `mover`/`borrar`.
   *
   * Devuelve `null` solo si todos los lenguajes en juego fallaron con `FalloDeVision`.
   * Cualquier corte (`AbortSignal`) se propaga siempre.
   */
  erroresDeVarios(
    rutas: string[],
    corte?: AbortSignal,
    conDependientes = true,
  ): Promise<ErroresConAlcance | null> {
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));
    const porLenguajeObjetivo = new Map<Lenguaje, string[]>();
    const vistas = new Set<string>();
    for (const r of rutas) {
      const lenguaje = this.lenguajeDe(r);
      if (!lenguaje || esSecreto(r)) continue;
      const k = this.claveRuta(r);
      if (vistas.has(k)) continue;
      vistas.add(k);
      const datos = statSync(r, { throwIfNoEntry: false });
      if (!datos || !datos.isFile() || datos.size > TOPE_TAMANO) continue;
      const lista = porLenguajeObjetivo.get(lenguaje);
      if (lista) lista.push(conBarras(r));
      else porLenguajeObjetivo.set(lenguaje, [conBarras(r)]);
    }
    const enJuego = this.lenguajes.filter((l) => (porLenguajeObjetivo.get(l)?.length ?? 0) > 0);
    if (!enJuego.length) return Promise.resolve({ fallos: [], revisados: [] });

    const { porLenguaje } = this.archivos(undefined);
    for (const lenguaje of enJuego) {
      const suyos = porLenguaje.get(lenguaje)!;
      for (const r of porLenguajeObjetivo.get(lenguaje)!) {
        if (!suyos.some((f) => this.mismoArchivo(f, r))) suyos.push(r);
      }
    }

    return this.erroresEnLote(enJuego, porLenguajeObjetivo, porLenguaje, corte, conDependientes);
  }

  /**
   * Localiza un simbolo ESTRICTAMENTE dentro de `rutaAbsoluta` para `leer_archivo(ruta, simbolo)`.
   *
   * Seguridad: nunca devuelve declaraciones de otro archivo (sin bypass de `deny` o caja
   * via `resolverImport`). Si el simbolo es un import local definido en otro archivo, devuelve
   * `{ tipo: "importado", archivoRelativo, simbolo }` para que el modelo llame a `leer_archivo`
   * con esa ruta pasando todas las puertas de seguridad.
   *
   * Une sobrecargas con el mismo `(archivo, contenedor, nombre)` a `[min(desde), max(hasta)]`.
   */
  localizarSimboloEnArchivo(
    rutaAbsoluta: string,
    simbolo: string,
    corte?: AbortSignal,
  ): Promise<ResultadoSimboloEnArchivo> {
    const lenguaje = this.lenguajeDe(rutaAbsoluta);
    if (!lenguaje || esSecreto(rutaAbsoluta)) return Promise.resolve({ tipo: "no_soportado" });
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));
    const datos = statSync(rutaAbsoluta, { throwIfNoEntry: false });
    if (!datos || !datos.isFile() || datos.size > TOPE_TAMANO) return Promise.resolve({ tipo: "no_soportado" });

    return this.encolar(lenguaje, async (): Promise<ResultadoSimboloEnArchivo> => {
      if (corte?.aborted) throw new Error("Interrumpido por el usuario.");
      const buscado = simbolo.trim().replace(/\(\)$/, "");
      if (!buscado) return { tipo: "no_encontrado", parecidos: [] };
      const archivo = conBarras(rutaAbsoluta);
      let leidas: { declaraciones: Declaracion[]; rotos: Fallo[] };
      try {
        leidas = await lenguaje.declaraciones([archivo], null, corte);
      } catch (error) {
        if (error instanceof FalloDeVision) return { tipo: "fallo", motivo: error.message };
        throw error;
      }
      if (!leidas.declaraciones.length && leidas.rotos.length) {
        return { tipo: "roto", error: leidas.rotos[0]! };
      }

      const locales = leidas.declaraciones.filter((d) => this.mismoArchivo(d.archivo, rutaAbsoluta));
      const p = buscado.lastIndexOf(".");
      const nom = p < 0 ? buscado : buscado.slice(p + 1);
      const cont = p < 0 ? null : buscado.slice(0, p);
      const exactas = locales.filter(
        (d) =>
          d.nombre === nom &&
          (cont === null ||
            d.contenedor === cont ||
            d.contenedor.endsWith(`.${cont}`) ||
            (d.contenedor === "" && modulosDe(d.archivo, this.raiz).includes(cont))),
      );

      if (exactas.length > 0) {
        // Une sobrecargas del mismo simbolo `(archivo, contenedor, nombre)` a `[min(desde), max(hasta)]`.
        const grupos = new Map<string, { desde: number; hasta: number; decl: Declaracion }>();
        for (const d of exactas) {
          const clave = `${d.contenedor}|${d.nombre}`;
          const previo = grupos.get(clave);
          if (previo === undefined) {
            grupos.set(clave, { desde: d.desde, hasta: d.hasta, decl: d });
          } else {
            previo.desde = Math.min(previo.desde, d.desde);
            previo.hasta = Math.max(previo.hasta, d.hasta);
          }
        }
        if (grupos.size === 1) {
          const unico = [...grupos.values()][0]!;
          return {
            tipo: "encontrado",
            desde: unico.desde,
            hasta: unico.hasta,
            nombre: nombreCompleto(unico.decl),
          };
        }
        const moduloCorto = modulosDe(rutaAbsoluta, this.raiz)[0] ?? "";
        const variantes = [...grupos.values()].map((g) =>
          g.decl.contenedor ? nombreCompleto(g.decl) : moduloCorto ? `${moduloCorto}.${g.decl.nombre}` : g.decl.nombre,
        );
        return { tipo: "ambiguo", variantes };
      }

      // No se declara aqui: si es un import local a otro archivo, NO lo leemos; avisamos donde esta.
      if (lenguaje.resolverImport) {
        try {
          const { porLenguaje } = this.archivos(rutaAbsoluta);
          const resuelto = await lenguaje.resolverImport(archivo, buscado, porLenguaje.get(lenguaje)!, corte);
          if (resuelto !== null && !this.mismoArchivo(resuelto.archivo, rutaAbsoluta)) {
            return {
              tipo: "importado",
              archivoRelativo: this.relativa(resuelto.archivo),
              simbolo: resuelto.simbolo,
            };
          }
        } catch (error) {
          if (!(error instanceof FalloDeVision)) throw error;
        }
      }

      const nomBajo = nom.toLowerCase();
      const parecidos = new Set<string>();
      for (const d of locales) {
        if (d.nombre.toLowerCase().includes(nomBajo)) {
          parecidos.add(nombreCompleto(d));
          if (parecidos.size >= 10) break;
        }
      }
      return { tipo: "no_encontrado", parecidos: [...parecidos] };
    });
  }

  private async erroresDeUno(
    ruta: string,
    lenguaje: Lenguaje,
    corte?: AbortSignal,
    conDependientes = true,
  ): Promise<Fallo[] | null> {
    if (corte?.aborted) throw new Error("Interrumpido por el usuario.");
    const datos = statSync(ruta, { throwIfNoEntry: false });
    if (!datos) {
      this.ultimoAlcance.set(this.claveRuta(ruta), [conBarras(ruta)]);
      return [];
    }
    if (!datos.isFile() || datos.size > TOPE_TAMANO) return null;
    const { porLenguaje } = this.archivos(ruta);
    const conBarra = conBarras(ruta);
    try {
      if (lenguaje.erroresConAlcance) {
        const { fallos, revisados } = await lenguaje.erroresConAlcance(
          [conBarra],
          porLenguaje.get(lenguaje)!,
          corte,
          conDependientes,
        );
        this.ultimoAlcance.set(this.claveRuta(ruta), revisados);
        return fallos;
      }
      const fallos = await lenguaje.errores([conBarra], porLenguaje.get(lenguaje)!, corte, conDependientes);
      this.ultimoAlcance.set(this.claveRuta(ruta), [conBarra]);
      return fallos;
    } catch (error) {
      if (error instanceof FalloDeVision) return null;
      throw error;
    }
  }

  private async erroresEnLote(
    enJuego: Lenguaje[],
    objetivos: Map<Lenguaje, string[]>,
    porLenguaje: Map<Lenguaje, string[]>,
    corte: AbortSignal | undefined,
    conDependientes: boolean,
  ): Promise<ErroresConAlcance | null> {
    const resultados = await Promise.allSettled(
      enJuego.map((lenguaje) =>
        this.encolar(lenguaje, async (): Promise<ErroresConAlcance> => {
          if (corte?.aborted) throw new Error("Interrumpido por el usuario.");
          const aMirar = objetivos.get(lenguaje)!;
          const suyos = porLenguaje.get(lenguaje)!;
          if (lenguaje.erroresConAlcance) {
            return lenguaje.erroresConAlcance(aMirar, suyos, corte, conDependientes);
          }
          const fallos = await lenguaje.errores(aMirar, suyos, corte, conDependientes);
          return { fallos, revisados: aMirar };
        }),
      ),
    );
    const fallos: Fallo[] = [];
    const revisados: string[] = [];
    let fallaronTodos = true;
    for (const res of resultados) {
      if (res.status === "fulfilled") {
        fallaronTodos = false;
        fallos.push(...res.value.fallos);
        revisados.push(...res.value.revisados);
        continue;
      }
      const error: unknown = res.reason;
      if (!(error instanceof FalloDeVision)) throw error;
    }
    return fallaronTodos ? null : { fallos, revisados };
  }

  private lenguajeDe(ruta: string): Lenguaje | undefined {
    const extension = path.extname(ruta).toLowerCase();
    return this.lenguajes.find((l) => l.extensiones.has(extension));
  }

  private relativa(f: string): string {
    return conBarras(path.relative(this.raiz, f));
  }

  private claveRuta(f: string): string {
    const normalizada = conBarras(path.resolve(f));
    return enWindows ? normalizada.toLowerCase() : normalizada;
  }

  private mismoArchivo(a: string, b: string): boolean {
    const [x, y] = [this.relativa(a), this.relativa(b)];
    return enWindows ? x.toLowerCase() === y.toLowerCase() : x === y;
  }

  /** Los archivos de cada lenguaje: los de `recorrer`, con el mismo criterio de que no se mira. */
  private archivos(ruta: string | undefined): { porLenguaje: Map<Lenguaje, string[]>; recortado: boolean } {
    const todos = recorrer(this.raiz);
    const porLenguaje = new Map<Lenguaje, string[]>(this.lenguajes.map((l) => [l, []]));
    for (const f of todos) {
      const lenguaje = this.lenguajeDe(f);
      if (!lenguaje || esSecreto(f)) continue;
      try {
        if (statSync(f).size > TOPE_TAMANO) continue;
      } catch {
        continue;
      }
      porLenguaje.get(lenguaje)!.push(conBarras(f));
    }
    // La ruta pedida entra aunque `recorrer` la salte (una carpeta ignorada, un
    // archivo grande): si la pide, es que la quiere ver.
    if (ruta !== undefined) {
      const suyos = porLenguaje.get(this.lenguajeDe(ruta)!)!;
      if (!suyos.some((f) => this.mismoArchivo(f, ruta))) suyos.push(conBarras(ruta));
    }
    return { porLenguaje, recortado: todos.length >= TOPE_ARCHIVOS };
  }

  private async atender(peticion: PeticionDeVision, corte?: AbortSignal): Promise<Resultado> {
    const { que, simbolo, ruta } = peticion;
    if ((que === "definicion" || que === "referencias") && !simbolo?.trim()) {
      return fallido(`ERROR: \`${que}\` necesita \`simbolo\`: el nombre, o \`Clase.metodo\`.`);
    }
    if (que === "simbolos" && ruta === undefined) {
      return fallido("ERROR: `simbolos` necesita `ruta`: el archivo del que quieres el indice.");
    }
    if (ruta !== undefined) {
      const relativa = this.relativa(ruta);
      if (!this.lenguajeDe(ruta)) {
        return fallido(`ERROR: ${relativa} no es TypeScript, JavaScript ni Python, que es lo unico que esto entiende. ${PARA_OTROS}`);
      }
      if (esSecreto(ruta)) return fallido(`ERROR: ${relativa} lleva nombre de secreto: no se analiza.`);
      if (statSync(ruta, { throwIfNoEntry: false })?.isFile() !== true) return fallido(`ERROR: no existe ${relativa}.`);
    }
    if (corte?.aborted) throw new Error("Interrumpido por el usuario.");

    const { porLenguaje, recortado } = this.archivos(ruta);
    const enJuego = ruta !== undefined ? [this.lenguajeDe(ruta)!] : this.lenguajes.filter((l) => porLenguaje.get(l)!.length);
    if (!enJuego.length) {
      return fallido(`ERROR: aqui no hay archivos TypeScript, JavaScript ni Python. ${PARA_OTROS}`);
    }

    const consulta: Consulta = { ruta, enJuego, porLenguaje, avisos: [], corte };
    let respuesta: Resultado;
    try {
      respuesta = await this.responder(que, simbolo, consulta);
    } catch (error) {
      if (error instanceof FalloDeVision) return fallido(`ERROR: ${error.message}`);
      throw error;
    }
    if (recortado) consulta.avisos.push(`(Proyecto recortado: solo se miraron los primeros ${TOPE_ARCHIVOS} archivos.)`);
    // Los avisos van detras de la respuesta, tambien de un ERROR: lo que no se miro explica por que no esta.
    if (!consulta.avisos.length) return respuesta;
    return conMas(respuesta, [{ es: "texto", texto: `\n${consulta.avisos.join("\n")}` }]);
  }

  /**
   * Lo mismo en cada lenguaje en juego, corriendo cada lenguaje en su cola y
   * esperando todos con `Promise.allSettled` para recomponer resultados y avisos
   * en el orden fijo de `c.enJuego`. Cualquier error distinto de `FalloDeVision`
   * (ej. `AbortSignal`) se propaga siempre.
   */
  private async enCada<T>(c: Consulta, hacer: (l: Lenguaje, suyos: string[]) => Promise<T[]>): Promise<T[]> {
    const resultados = await Promise.allSettled(
      c.enJuego.map((lenguaje) => this.encolar(lenguaje, () => hacer(lenguaje, c.porLenguaje.get(lenguaje)!))),
    );
    const juntos: T[] = [];
    const fallos: FalloDeVision[] = [];
    for (let i = 0; i < resultados.length; i++) {
      const res = resultados[i]!;
      const lenguaje = c.enJuego[i]!;
      if (res.status === "fulfilled") {
        juntos.push(...res.value);
        continue;
      }
      const error: unknown = res.reason;
      if (!(error instanceof FalloDeVision)) throw error;
      if (c.enJuego.length === 1) throw error;
      fallos.push(error);
      c.avisos.push(`(Los archivos de ${lenguaje.nombre} no se miraron: ${error.message})`);
    }
    if (fallos.length === c.enJuego.length) throw fallos[0]!;
    return juntos;
  }

  private async responder(que: QueVer, simbolo: string | undefined, c: Consulta): Promise<Resultado> {
    const { ruta, enJuego, porLenguaje, corte } = c;
    const cuantos = enJuego.reduce((n, l) => n + porLenguaje.get(l)!.length, 0);

    if (que === "simbolos") {
      const lenguaje = enJuego[0]!;
      const { declaraciones, rotos } = await this.encolar(lenguaje, () =>
        lenguaje.declaraciones([conBarras(ruta!)], null, corte),
      );
      return this.simbolos(ruta!, declaraciones, rotos);
    }

    if (que === "errores") {
      const aMirar = (suyos: string[]): string[] => (ruta === undefined ? suyos : [conBarras(ruta)]);
      const fallos = await this.enCada(c, (l, suyos) => l.errores(aMirar(suyos), suyos, corte));
      return bien(this.errores(fallos, ruta === undefined ? `${cuantos} archivo(s)` : this.relativa(ruta), enJuego));
    }

    // definicion y referencias: las declaraciones con ese nombre en todo el
    // proyecto de cada lenguaje (los parecidos y los homonimos salen de ahi), y
    // despues, si hay `ruta`, solo las de ese archivo.
    const buscado = simbolo!.trim().replace(/\(\)$/, "");
    const punto = buscado.lastIndexOf(".");
    const nombre = punto < 0 ? buscado : buscado.slice(punto + 1);
    const lotes = await this.enCada(c, async (l, suyos) => {
      const leidas = await l.declaraciones(suyos, nombre.toLowerCase(), corte);
      return [{ lenguaje: l, leidas }];
    });
    // Se recomponen `parecidas`, `duenos` y `rotos` en el orden determinista de `c.enJuego`.
    const duenos = new Map<Declaracion, Lenguaje>();
    const rotos: Fallo[] = [];
    const parecidas: Declaracion[] = [];
    for (const { lenguaje, leidas } of lotes) {
      for (const d of leidas.declaraciones) {
        duenos.set(d, lenguaje);
        parecidas.push(d);
      }
      rotos.push(...leidas.rotos);
    }
    if (rotos.length) {
      const donde = rotos.slice(0, TOPE_ROTOS).map((r) => `${this.relativa(r.archivo)}:${r.linea}`);
      c.avisos.push(
        `(No se pudieron leer por errores de sintaxis, y lo que declaran no sale: ${donde.join(", ")}` +
          `${rotos.length > TOPE_ROTOS ? ` y ${rotos.length - TOPE_ROTOS} mas` : ""}. Mira \`errores\`.)`,
      );
    }
    // `Clase.metodo` escoge el de esa clase, y `modulo.nombre` (o `pkg.mod.nombre`) la suelta de ese
    // archivo: sin esto, una funcion y un metodo que se llaman igual en el mismo
    // archivo no se podian separar [medido, 31-10: `get_event_loop` en asyncio].
    const coincideModulo = (archivo: string, prefijo: string): boolean => {
      const modulos = modulosDe(archivo, this.raiz);
      return modulos.includes(prefijo);
    };
    const filtrar = (busq: string, archivoFiltro: string | undefined, listaDecl: Declaracion[]): Declaracion[] => {
      const p = busq.lastIndexOf(".");
      const nom = p < 0 ? busq : busq.slice(p + 1);
      const cont = p < 0 ? null : busq.slice(0, p);
      return listaDecl.filter(
        (d) =>
          d.nombre === nom &&
          (cont === null ||
            d.contenedor === cont ||
            d.contenedor.endsWith(`.${cont}`) ||
            (d.contenedor === "" && coincideModulo(d.archivo, cont))) &&
          (archivoFiltro === undefined || this.mismoArchivo(d.archivo, archivoFiltro)),
      );
    };
    let exactas = filtrar(buscado, ruta, parecidas);
    // Si se paso `ruta` y el simbolo no se declara alli, seguir imports locales (ej. `from pkg.mod import fn as aux`).
    if (!exactas.length && ruta !== undefined) {
      const langRuta = this.lenguajeDe(ruta);
      if (langRuta?.resolverImport) {
        const resuelto = await this.encolar(langRuta, () =>
          langRuta.resolverImport!(conBarras(ruta), buscado, porLenguaje.get(langRuta)!, corte),
        );
        if (resuelto !== null) {
          const destino = resuelto.archivo;
          const nomReal = resuelto.simbolo.includes(".") ? resuelto.simbolo.split(".").pop()! : resuelto.simbolo;
          const leidasDest = await this.encolar(langRuta, () =>
            langRuta.declaraciones([destino], nomReal.toLowerCase(), corte),
          );
          for (const d of leidasDest.declaraciones) duenos.set(d, langRuta);
          exactas = filtrar(resuelto.simbolo, destino, leidasDest.declaraciones);
        }
      }
    }
    if (!exactas.length) return this.noEncontrado(simbolo!, ruta, parecidas, cuantos);

    if (que === "definicion") {
      const lineas = exactas.slice(0, TOPE_RESULTADOS).map((d) => this.enUnaLinea(d));
      const resto = exactas.length - lineas.length;
      return bien(
        `${exactas.length} declaracion(es) de \`${simbolo}\` (archivo:desde-hasta):\n${lineas.join("\n")}` +
          (resto > 0 ? `\n...y ${resto} mas: acota con \`ruta\` o con \`Clase.metodo\`.` : "") +
          "\nPara leerla, `leer_archivo` con ese `desde` y `hasta`.",
      );
    }

    // Una declaracion escrita varias veces en el mismo sitio (las firmas de una
    // sobrecarga) es una sola. Dos de verdad no se resuelven: se rechazan.
    const unicas = new Map<string, Declaracion>();
    for (const d of exactas) {
      const clave = `${d.archivo}|${nombreCompleto(d)}`;
      if (!unicas.has(clave)) unicas.set(clave, d);
    }
    const lista = [...unicas.values()];
    if (lista.length > 1) {
      return fallido(
        `ERROR: \`${simbolo}\` esta declarado ${lista.length} veces, y sus referencias no son las mismas. ` +
          "Di cual con `ruta`, con `Clase.metodo` o, la que no esta en una clase, con `modulo.nombre`:\n" +
          `${lista.slice(0, 20).map((d) => this.enUnaLinea(d)).join("\n")}`,
      );
    }
    const elegida = lista[0]!;
    const lenguaje = duenos.get(elegida)!;
    const usos = await this.encolar(lenguaje, () => lenguaje.usos(elegida, porLenguaje.get(lenguaje)!, corte));
    // Por nombre, lo que se llama igual se mezcla en los usos: se dice cual es.
    const homonimas = lenguaje.referenciasPorNombre
      ? parecidas.filter((d) => d.nombre === nombre && duenos.get(d) === lenguaje && !unicas.has(`${d.archivo}|${nombreCompleto(d)}`))
      : [];
    return bien(this.referencias(elegida, usos, lenguaje, homonimas));
  }

  private enUnaLinea(d: Declaracion): string {
    return `${this.relativa(d.archivo)}:${d.desde}-${d.hasta}  ${d.clase} ${nombreCompleto(d)}  |  ${d.cabecera}`;
  }

  private noEncontrado(simbolo: string, ruta: string | undefined, parecidas: Declaracion[], cuantos: number): Resultado {
    const parecidos = new Set<string>();
    for (const d of parecidas) {
      parecidos.add(nombreCompleto(d));
      if (parecidos.size >= 10) break;
    }
    const dondeMire = ruta === undefined ? `los ${cuantos} archivos del proyecto` : this.relativa(ruta);
    return fallido(
      `ERROR: no encuentro ninguna declaracion de \`${simbolo}\` en ${dondeMire}. ` +
        (parecidos.size ? `Se parecen: ${[...parecidos].join(", ")}. ` : "") +
        "Las variables locales y lo de fuera del proyecto (node_modules, paquetes instalados) no cuentan: para eso, `buscar`.",
    );
  }

  private simbolos(ruta: string, lista: Declaracion[], rotos: Fallo[]): Resultado {
    const relativa = this.relativa(ruta);
    if (!lista.length) {
      const roto = rotos[0];
      return roto
        ? fallido(`ERROR: ${relativa} no se puede leer: ${roto.codigo} en la linea ${roto.linea}: ${roto.texto}. Arreglalo antes de pedir su indice.`)
        : bien(`${relativa} no declara nada que se pueda nombrar.`);
    }
    const lineas = lista.slice(0, TOPE_SIMBOLOS).map((d) => {
      const nivel = d.contenedor ? d.contenedor.split(".").length : 0;
      return `${"  ".repeat(nivel)}${d.desde}-${d.hasta}  ${d.clase} ${d.nombre}`;
    });
    const resto = lista.length - lineas.length;
    return bien(
      `${relativa}, desde-hasta de cada declaracion:\n${lineas.join("\n")}` +
        (resto > 0 ? `\n...y ${resto} mas: el archivo declara ${lista.length}.` : ""),
    );
  }

  private referencias(d: Declaracion, usos: Uso[], lenguaje: Lenguaje, homonimas: Declaracion[]): string {
    const lineas = usos
      .map((u) => ({ ...u, archivo: this.relativa(u.archivo) }))
      .sort((a, b) => (a.archivo < b.archivo ? -1 : a.archivo > b.archivo ? 1 : a.linea - b.linea));
    const porArchivo = new Map<string, number>();
    for (const l of lineas) porArchivo.set(l.archivo, (porArchivo.get(l.archivo) ?? 0) + 1);
    const fuera = new Map<string, number>();
    for (const l of lineas.slice(TOPE_RESULTADOS)) fuera.set(l.archivo, (fuera.get(l.archivo) ?? 0) + 1);
    const otras = homonimas.slice(0, 10).map((h) => `\`${nombreCompleto(h)}\` (${this.relativa(h.archivo)}:${h.desde})`);
    return (
      `\`${nombreCompleto(d)}\` (${d.clase}, ${this.relativa(d.archivo)}:${d.desde}): ` +
      `${lineas.length} referencia(s) en ${porArchivo.size} archivo(s)` +
      (lenguaje.referenciasPorNombre
        ? `, por nombre: ${lenguaje.nombre} no tiene tipos que seguir sin correrlo. Sin comentarios ni textos, ` +
          "pero lo que se llame igual sale tambien.\n"
        : ":\n") +
      lineas
        .slice(0, TOPE_RESULTADOS)
        .map((l) => `${l.archivo}:${l.linea}  ${l.esDefinicion ? "[definicion]  " : ""}${l.texto}`)
        .join("\n") +
      (fuera.size ? `\n...y ${lineas.length - TOPE_RESULTADOS} mas: ${[...fuera].map(([a, n]) => `${a} (${n})`).join(", ")}.` : "") +
      (otras.length ? `\nOjo, tambien se llaman asi: ${otras.join(", ")}. Sus usos pueden estar arriba.` : "")
    );
  }

  private errores(fallos: Fallo[], alcance: string, enJuego: Lenguaje[]): string {
    if (!fallos.length) return `Sin errores en ${alcance}. ${enJuego.map((l) => l.loQueNoVe).join(" ")}`;
    const lineas = fallos
      .slice(0, TOPE_RESULTADOS)
      .map((f) => `${this.relativa(f.archivo)}:${f.linea}  ${f.codigo}: ${f.texto.slice(0, TOPE_MENSAJE)}`);
    return (
      `${fallos.length} error(es) en ${alcance}:\n${lineas.join("\n")}` +
      (fallos.length > lineas.length ? `\n...y ${fallos.length - lineas.length} mas.` : "")
    );
  }
}

/**
 * Los nombres de modulo que identifican a `archivo`: corto (`mod`) y punteado
 * desde `raiz` (`pkg.mod`, y sin `src.` si vive bajo `src/`). `pkg/__init__.py`
 * e `index.ts` nombran a su carpeta (`pkg`).
 */
function modulosDe(archivo: string, raiz: string): string[] {
  const base = path.basename(archivo, path.extname(archivo));
  const corto = base === "__init__" || base === "index" ? path.basename(path.dirname(archivo)) : base;
  const rel = conBarras(path.relative(raiz, archivo));
  const resultados = new Set<string>([corto]);
  const agregar = (r: string): void => {
    const sinExt = r.replace(/\.[^/.]+$/, "");
    const partes = sinExt.split("/").filter(Boolean);
    if (!partes.length) return;
    const ultimo = partes.at(-1);
    const limpios = ultimo === "__init__" || ultimo === "index" ? partes.slice(0, -1) : partes;
    if (limpios.length) resultados.add(limpios.join("."));
  };
  if (!rel.startsWith("..")) {
    agregar(rel);
    if (rel.startsWith("src/")) agregar(rel.slice(4));
  }
  return [...resultados];
}

function nombreCompleto(d: Declaracion): string {
  return d.contenedor ? `${d.contenedor}.${d.nombre}` : d.nombre;
}
