/**
 * TypeScript y JavaScript para `ver_codigo`: lo que ve el compilador, en otro hilo.
 *
 * `buscar` encuentra letras: `turno` sale en comentarios, en otras clases y en
 * `turnoEnMarcha`. El compilador sabe donde se define ESE simbolo, quien lo usa
 * de verdad y que errores de tipos hay, sin correr nada. Aqui solo se lee; lo
 * que se le dice al modelo lo escribe `vision.ts`.
 *
 * **Tiene que caber en 4 GB, y eso decide la forma** [medido, 30-10-2026, este
 * repo, 82 archivos, proceso entero]:
 *
 *     con node_modules y las librerias del navegador    427 MB   13,5 s
 *     sin node_modules, con la libreria del lenguaje    172 MB    3,9 s
 *     sin servicio de lenguaje, solo parsear            80 MB    1,9 s
 *
 * El 60 % de la memoria eran los tipos de las dependencias y de `lib.dom`, y al
 * cerrar el hilo vuelve: de 169 MB a 44 MB en unos 20 s. De ahi:
 *
 *  - `node_modules` no se lee: lo de fuera cuenta como `any`. Ademas es lo que
 *    pide la caja, porque un paquete es texto de un tercero.
 *  - Las declaraciones solo parsean: el servicio de lenguaje, que es lo caro, no
 *    se abre hasta que alguien pide usos o errores.
 *  - Corre en otro hilo con tope de memoria, y el hilo se cierra si nadie lo usa.
 *    Un proyecto que no cabe mata al hilo, no a la app.
 *
 * **Se lanza como texto** (`String(cuerpoDelHilo)`), por lo mismo que `BUSCADOR`
 * en `lectura.ts`: asi corre igual desde `dist/` que desde las pruebas, que leen
 * el fuente. A diferencia de aquel, el compilador lo sigue comprobando, pero por
 * eso NO puede usar nada de fuera de la funcion: ni un `import` ni una constante
 * de este modulo (los tipos si: no existen al correr).
 */

import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";

import {
  FalloDeVision,
  type Declaracion,
  type ErroresConAlcance,
  type Fallo,
  type Leidas,
  type Lenguaje,
  type Uso,
} from "./lenguaje.js";

export interface OpcionesTs {
  /** Existen para probar el corte y el cierre sin esperar minutos. */
  plazoMs?: number;
  reposoMs?: number;
}

/** Un proyecto grande en un equipo justo puede tardar, pero nunca dejar el turno colgado. */
export const PLAZO_MS = 90_000;

/**
 * Un paso del modelo puede tardar minutos, y volver a analizar cuesta segundos:
 * entre los dos, manda la memoria.
 */
const REPOSO_MS = 60_000;

const MEMORIA_DEL_HILO_MB = 400;

interface DatosDelHilo {
  raiz: string;
  rutaTs: string;
}

type PeticionAlHilo =
  | { id: number; op: "declaraciones"; archivos: string[]; parecidoA: string | null }
  | { id: number; op: "usos"; proyecto: string[]; archivo: string; pos: number }
  | {
      id: number;
      op: "errores";
      aMirar: string[];
      proyecto: string[];
      conDependientes?: boolean;
      conAlcance?: boolean;
    };

/** Lo que se pide, sin el `id`: eso lo pone quien lo manda. */
type Pedido =
  | Omit<Extract<PeticionAlHilo, { op: "declaraciones" }>, "id">
  | Omit<Extract<PeticionAlHilo, { op: "usos" }>, "id">
  | Omit<Extract<PeticionAlHilo, { op: "errores" }>, "id">;

type RespuestaDelHilo = { id: number; datos: unknown } | { id: number; fallo: string };

type Ts = typeof import("typescript");
type NodoTs = import("typescript").Node;
type DiagnosticoTs = import("typescript").Diagnostic;
type ServicioTs = import("typescript").LanguageService;
type Disco = typeof import("node:fs");
type Rutas = typeof import("node:path");
type Puerto = import("node:worker_threads").MessagePort;

/** El hilo entero. Ver la cabecera: no puede usar nada de fuera de esta funcion. */
function cuerpoDelHilo(ts: Ts, disco: Disco, rutas: Rutas, puerto: Puerto, datos: DatosDelHilo): void {
  /**
   * Lo que cuenta como error por no leer `node_modules` ni la libreria del
   * navegador, y que por tanto no le diria nada al modelo: un modulo de fuera sin
   * tipos, `process` sin `@types/node`, un JSX sin su libreria.
   */
  const POR_FALTAR_TIPOS = new Set([
    7016, 2503, 2534, 2550, 2580, 2581, 2582, 2583, 2584, 2585, 2591, 2592, 2593, 2688, 2867, 2868, 2874, 2875, 7026,
  ]);
  /**
   * Sale por lo mismo aunque el codigo no lo diga: `import.meta.url` lo declara
   * `@types/node`, y tras un `instanceof` de una clase de fuera (`any`) el `unknown`
   * no se estrecha [medido, 30-10-2026: 12 de los 19 falsos de este repo].
   */
  const TIPO_QUE_NO_SE_CARGO = /on type '(?:ImportMeta|unknown)'/;
  const MODULO_NO_ENCONTRADO = new Set([2307, 2792]);
  const NOMBRE_NO_ENCONTRADO = new Set([2304, 2552]);
  const GLOBALES = new Set([
    "console", "process", "global", "require", "module", "exports", "__dirname", "__filename", "setTimeout",
    "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "fetch",
    "structuredClone", "performance", "crypto", "atob", "btoa", "window", "document", "navigator", "location",
    "localStorage", "sessionStorage", "history", "alert", "confirm", "prompt", "getComputedStyle",
    "requestAnimationFrame", "cancelAnimationFrame", "innerWidth", "innerHeight", "outerWidth", "outerHeight",
    "scrollX", "scrollY", "scrollTo", "devicePixelRatio", "addEventListener", "removeEventListener", "dispatchEvent",
    "matchMedia", "getSelection", "open", "close", "print", "screen", "self", "top", "parent", "origin", "indexedDB",
    "caches", "createImageBitmap",
  ]);

  const enWindows = process.platform === "win32";
  const clave = (f: string): string => {
    const n = rutas.resolve(f).split(rutas.sep).join("/");
    return enWindows ? n.toLowerCase() : n;
  };
  const debajo = (f: string, carpeta: string): boolean => f === carpeta || f.startsWith(`${carpeta}/`);
  const raiz = clave(datos.raiz);
  const raizReal = clave(disco.realpathSync.native(datos.raiz));
  const libreria = clave(rutas.dirname(datos.rutaTs));

  /**
   * La caja, dentro del hilo: el compilador sigue los `import` por su cuenta, y
   * sin esto uno a una union de fuera leeria lo que hay al otro lado.
   */
  const permitido = (f: string): boolean => {
    const n = clave(f);
    if (debajo(n, libreria)) return true;
    const base = debajo(n, raiz) ? raiz : debajo(n, raizReal) ? raizReal : null;
    if (base === null || n.slice(base.length).split("/").includes("node_modules")) return false;
    try {
      return debajo(clave(disco.realpathSync.native(f)), raizReal);
    } catch {
      return false;
    }
  };
  const leer = (f: string): string | undefined => {
    if (!permitido(f)) return undefined;
    try {
      return disco.readFileSync(f, "utf8");
    } catch {
      return undefined;
    }
  };
  const version = (f: string): string => {
    try {
      const estado = disco.statSync(f);
      return `${estado.mtimeMs}:${estado.size}`;
    } catch {
      return "0";
    }
  };

  // ── parsear: lo barato ────────────────────────────────────────────────────

  const esFuncion = (n: NodoTs | undefined): boolean =>
    n !== undefined && (ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isClassExpression(n));

  /** Guardadas por version del archivo: lo unico que queda en memoria son estas listas, no los arboles. */
  const yaParseadas = new Map<string, { version: string; lista: Declaracion[] }>();

  const declaracionesDe = (f: string): Declaracion[] => {
    const actual = version(f);
    const guardada = yaParseadas.get(f);
    if (guardada?.version === actual) return guardada.lista;
    const lista: Declaracion[] = [];
    const texto = leer(f);
    if (texto !== undefined) {
      const hoja = ts.createSourceFile(f, texto, ts.ScriptTarget.Latest, false);
      const inicios = hoja.getLineStarts();
      const anotar = (nodo: NodoTs, nombreNodo: NodoTs, nombre: string, contenedor: string, clase: string): void => {
        const desde = hoja.getLineAndCharacterOfPosition(nodo.getStart(hoja)).line;
        const hasta = hoja.getLineAndCharacterOfPosition(nodo.end).line;
        const cabecera = texto.slice(inicios[desde] ?? 0, inicios[desde + 1] ?? texto.length).trim().slice(0, 140);
        lista.push({ archivo: f, nombre, contenedor, clase, desde: desde + 1, hasta: hasta + 1, pos: nombreNodo.getStart(hoja), cabecera });
      };
      const visitar = (nodo: NodoTs, contenedor: string, alto: boolean): void => {
        let clase = "";
        let nombreNodo: NodoTs | undefined;
        let dentroDe = contenedor;
        if (ts.isFunctionDeclaration(nodo)) [clase, nombreNodo] = ["funcion", nodo.name];
        else if (ts.isClassDeclaration(nodo)) [clase, nombreNodo] = ["clase", nodo.name];
        else if (ts.isInterfaceDeclaration(nodo)) [clase, nombreNodo] = ["interfaz", nodo.name];
        else if (ts.isTypeAliasDeclaration(nodo)) [clase, nombreNodo] = ["tipo", nodo.name];
        else if (ts.isEnumDeclaration(nodo)) [clase, nombreNodo] = ["enum", nodo.name];
        else if (ts.isModuleDeclaration(nodo)) [clase, nombreNodo] = ["modulo", nodo.name];
        else if (ts.isMethodDeclaration(nodo) || ts.isMethodSignature(nodo)) [clase, nombreNodo] = ["metodo", nodo.name];
        else if (ts.isGetAccessorDeclaration(nodo) || ts.isSetAccessorDeclaration(nodo)) [clase, nombreNodo] = ["propiedad", nodo.name];
        else if (ts.isPropertySignature(nodo)) [clase, nombreNodo] = ["propiedad", nodo.name];
        else if (ts.isPropertyDeclaration(nodo)) {
          [clase, nombreNodo] = [esFuncion(nodo.initializer) ? "metodo" : "propiedad", nodo.name];
        } else if (ts.isVariableDeclaration(nodo)) {
          // Las locales no: en una funcion larga serian todo ruido.
          if (alto || esFuncion(nodo.initializer)) {
            [clase, nombreNodo] = [esFuncion(nodo.initializer) ? "funcion" : "variable", nodo.name];
          }
        } else if (ts.isPropertyAssignment(nodo)) {
          if (esFuncion(nodo.initializer)) [clase, nombreNodo] = ["funcion", nodo.name];
        } else if (
          // `exports.total = function` y `Carrito.prototype.total = function`: el
          // JavaScript de antes declara asi, y sin esto no se encontraria nada.
          ts.isBinaryExpression(nodo) &&
          nodo.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
          ts.isPropertyAccessExpression(nodo.left) &&
          esFuncion(nodo.right)
        ) {
          const de = nodo.left.expression.getText(hoja).replace(/\.prototype$/, "");
          contenedor = de === "exports" || de === "module.exports" ? contenedor : de;
          [clase, nombreNodo] = ["funcion", nodo.left.name];
        }
        if (clase && nombreNodo && (ts.isIdentifier(nombreNodo) || ts.isStringLiteral(nombreNodo) || ts.isPrivateIdentifier(nombreNodo))) {
          anotar(nodo, nombreNodo, nombreNodo.text, contenedor, clase);
          dentroDe = contenedor ? `${contenedor}.${nombreNodo.text}` : nombreNodo.text;
        }
        const sigueAlto =
          ts.isSourceFile(nodo) || ts.isModuleBlock(nodo) || ts.isVariableStatement(nodo) || ts.isVariableDeclarationList(nodo);
        ts.forEachChild(nodo, (hijo) => {
          visitar(hijo, dentroDe, sigueAlto);
        });
      };
      visitar(hoja, "", true);
    }
    yaParseadas.set(f, { version: actual, lista });
    return lista;
  };

  // ── el servicio de lenguaje: lo caro, y solo si alguien lo pide ───────────

  let archivosActuales: string[] = [];
  let servicioAbierto: ServicioTs | null = null;

  /** Los alias de importacion (`@/x`) si el proyecto los declara: sin ellos no se resuelve nada de lo suyo. */
  const alias = (): { baseUrl?: string; paths?: Record<string, string[]> } => {
    for (const nombre of ["tsconfig.json", "jsconfig.json"]) {
      const texto = leer(rutas.join(datos.raiz, nombre));
      if (texto === undefined) continue;
      const opciones = (ts.parseConfigFileTextToJson(nombre, texto).config ?? {})["compilerOptions"] ?? {};
      const { baseUrl, paths } = opciones as { baseUrl?: unknown; paths?: unknown };
      if (paths === null || typeof paths !== "object") {
        return typeof baseUrl === "string" ? { baseUrl: rutas.resolve(datos.raiz, baseUrl) } : {};
      }
      return {
        baseUrl: rutas.resolve(datos.raiz, typeof baseUrl === "string" ? baseUrl : "."),
        paths: paths as Record<string, string[]>,
      };
    }
    return {};
  };

  let opcionesGuardadas: import("typescript").CompilerOptions | null = null;
  const opcionesDeCompilacion = (): import("typescript").CompilerOptions => {
    if (opcionesGuardadas !== null) return opcionesGuardadas;
    opcionesGuardadas = {
      allowJs: true,
      checkJs: false,
      noEmit: true,
      skipLibCheck: true,
      // Sin los tipos de fuera, "implicitamente any" saldria en casi cada linea.
      strict: false,
      noImplicitAny: false,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      // La mas permisiva: acepta `./x`, `./x.js` y `./x.ts`. No se juzga como
      // importa el proyecto, solo se quiere saber a que archivo apunta.
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowImportingTsExtensions: true,
      jsx: ts.JsxEmit.Preserve,
      types: [],
      // Sin `lib.dom`: 118 MB de los 290 con la de por defecto [medido, 30-10-2026].
      lib: ["lib.esnext.d.ts"],
      ...alias(),
    };
    return opcionesGuardadas;
  };

  const hostDeResolucion: import("typescript").ModuleResolutionHost = {
    fileExists: (f) => permitido(f) && disco.statSync(f, { throwIfNoEntry: false })?.isFile() === true,
    readFile: leer,
    directoryExists: (d) => permitido(d) && disco.statSync(d, { throwIfNoEntry: false })?.isDirectory() === true,
    getCurrentDirectory: () => datos.raiz,
    getDirectories: (d) => {
      if (!permitido(d)) return [];
      try {
        return disco.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
      } catch {
        return [];
      }
    },
    useCaseSensitiveFileNames: () => !enWindows,
  };

  const servicio = (): ServicioTs => {
    if (servicioAbierto) return servicioAbierto;
    const opciones = opcionesDeCompilacion();
    servicioAbierto = ts.createLanguageService({
      getCompilationSettings: () => opciones,
      getScriptFileNames: () => archivosActuales,
      getScriptVersion: version,
      getScriptSnapshot: (f) => {
        const texto = leer(f);
        return texto === undefined ? undefined : ts.ScriptSnapshot.fromString(texto);
      },
      getCurrentDirectory: () => datos.raiz,
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      useCaseSensitiveFileNames: () => !enWindows,
      fileExists: hostDeResolucion.fileExists,
      readFile: leer,
      directoryExists: hostDeResolucion.directoryExists,
      getDirectories: hostDeResolucion.getDirectories,
    });
    return servicioAbierto;
  };

  /**
   * Los archivos del proyecto que importa `f`, cacheados por su version: asi tras
   * una edicion solo se vuelve a mirar el que cambio y se encuentran en milisegundos
   * quienes dependen de el (directos y a traves de re-exports) para avisar de errores
   * cruzados sin analizar un proyecto enorme entero.
   */
  const TOPE_DEPENDIENTES = 20;
  const yaImportados = new Map<string, { version: string; destinos: string[] }>();

  const importadosDe = (f: string): string[] => {
    const actual = version(f);
    const guardada = yaImportados.get(f);
    if (guardada?.version === actual) return guardada.destinos;
    const destinos: string[] = [];
    const texto = leer(f);
    if (texto !== undefined) {
      const opciones = opcionesDeCompilacion();
      const vistos = new Set<string>();
      for (const imp of ts.preProcessFile(texto, true, true).importedFiles) {
        const resuelto = ts.resolveModuleName(imp.fileName, f, opciones, hostDeResolucion).resolvedModule?.resolvedFileName;
        if (!resuelto || !permitido(resuelto)) continue;
        const k = clave(resuelto);
        if (debajo(k, libreria) || vistos.has(k)) continue;
        vistos.add(k);
        destinos.push(k);
      }
    }
    yaImportados.set(f, { version: actual, destinos });
    return destinos;
  };

  const dependientesDe = (objetivos: string[], proyecto: string[]): string[] => {
    const importadores = new Map<string, string[]>();
    for (const f of proyecto) {
      for (const destino of importadosDe(f)) {
        const lista = importadores.get(destino);
        if (lista) lista.push(f);
        else importadores.set(destino, [f]);
      }
    }
    const vistos = new Set<string>(objetivos.map(clave));
    const cola: string[] = [...vistos];
    const encontrados: string[] = [];
    while (cola.length > 0 && encontrados.length < TOPE_DEPENDIENTES) {
      const actual = cola.shift()!;
      const quienes = importadores.get(actual);
      if (!quienes) continue;
      for (const candidato of quienes) {
        const k = clave(candidato);
        if (vistos.has(k)) continue;
        vistos.add(k);
        encontrados.push(candidato);
        cola.push(k);
        if (encontrados.length >= TOPE_DEPENDIENTES) break;
      }
    }
    return encontrados;
  };

  const lineaDe = (f: string, pos: number): { numero: number; texto: string } => {
    const hoja = servicio().getProgram()?.getSourceFile(f);
    if (!hoja) return { numero: 0, texto: "" };
    const numero = hoja.getLineAndCharacterOfPosition(pos).line;
    const inicios = hoja.getLineStarts();
    const texto = hoja.text.slice(inicios[numero] ?? 0, inicios[numero + 1] ?? hoja.text.length).trim().slice(0, 140);
    return { numero: numero + 1, texto };
  };

  const usos = (archivo: string, pos: number): Uso[] =>
    (servicio().findReferences(archivo, pos) ?? [])
      .flatMap((r) => r.references)
      .filter((r) => !debajo(clave(r.fileName), libreria))
      .map((r) => {
        const { numero, texto } = lineaDe(r.fileName, r.textSpan.start);
        return { archivo: r.fileName, linea: numero, texto, esDefinicion: r.isDefinition === true };
      });

  const esDeVerdad = (d: DiagnosticoTs): boolean => {
    if (POR_FALTAR_TIPOS.has(d.code)) return false;
    const texto = ts.flattenDiagnosticMessageText(d.messageText, " ");
    if (d.code === 2339 && TIPO_QUE_NO_SE_CARGO.test(texto)) return false;
    const entrecomillado = /'([^']+)'/.exec(texto)?.[1] ?? "";
    // Un modulo de fuera no se ha mirado; un `./x` que no existe es un fallo de verdad.
    if (MODULO_NO_ENCONTRADO.has(d.code)) return entrecomillado.startsWith(".");
    if (NOMBRE_NO_ENCONTRADO.has(d.code)) {
      if (GLOBALES.has(entrecomillado)) return false;
      // Sin sugerencia y en mayusculas es un tipo global que no se cargo
      // (`AbortSignal`, `HTMLElement`). Con sugerencia, 2552, es una errata.
      return !(d.code === 2304 && /^[A-Z]/.test(entrecomillado));
    }
    return true;
  };

  const errores = (aMirar: string[]): Fallo[] =>
    aMirar
      .filter((f) => !f.endsWith(".d.ts"))
      .flatMap((f) =>
        [...servicio().getSyntacticDiagnostics(f), ...servicio().getSemanticDiagnostics(f)]
          .filter(esDeVerdad)
          .map((d) => ({
            archivo: f,
            linea: lineaDe(f, d.start ?? 0).numero,
            codigo: `TS${d.code}`,
            texto: ts.flattenDiagnosticMessageText(d.messageText, " "),
          })),
      );

  const atender = (p: PeticionAlHilo): unknown => {
    switch (p.op) {
      case "declaraciones": {
        const filtro = p.parecidoA;
        return p.archivos.flatMap(declaracionesDe).filter((d) => filtro === null || d.nombre.toLowerCase().includes(filtro));
      }
      case "usos":
        archivosActuales = p.proyecto;
        return usos(p.archivo, p.pos);
      case "errores": {
        archivosActuales = p.proyecto;
        const enProyecto = new Set(p.proyecto.map(clave));
        const vistos = new Set<string>();
        const aMirar: string[] = [];
        const agregar = (f: string): void => {
          const k = clave(f);
          if (vistos.has(k) || !enProyecto.has(k)) return;
          vistos.add(k);
          aMirar.push(f);
        };
        for (const f of p.aMirar) agregar(f);
        if (p.conDependientes) {
          for (const dep of dependientesDe(p.aMirar, p.proyecto)) agregar(dep);
        }
        const fallos = errores(aMirar);
        return p.conAlcance ? { fallos, revisados: aMirar } : fallos;
      }
    }
  };

  puerto.on("message", (p: PeticionAlHilo) => {
    try {
      puerto.postMessage({ id: p.id, datos: atender(p) } satisfies RespuestaDelHilo);
    } catch (error) {
      puerto.postMessage({ id: p.id, fallo: String((error as Error).message ?? error) } satisfies RespuestaDelHilo);
    }
  });
}

const CODIGO_DEL_HILO = `
const { parentPort, workerData } = require("node:worker_threads");
(${String(cuerpoDelHilo)})(require(workerData.rutaTs), require("node:fs"), require("node:path"), parentPort, workerData);
`;

export class VisionTs implements Lenguaje {
  readonly nombre = "TypeScript y JavaScript";
  readonly extensiones: ReadonlySet<string> = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);
  readonly referenciasPorNombre = false;
  readonly loQueNoVe = "Lo de node_modules no se mira y cuenta como `any`: esto no sustituye a correr el codigo.";

  private hilo: Worker | null = null;
  private reposo: NodeJS.Timeout | undefined;
  private siguiente = 0;
  private readonly plazoMs: number;
  private readonly reposoMs: number;

  constructor(
    private readonly raiz: string,
    opciones: OpcionesTs = {},
  ) {
    this.plazoMs = opciones.plazoMs ?? PLAZO_MS;
    this.reposoMs = opciones.reposoMs ?? REPOSO_MS;
  }

  get abierta(): boolean {
    return this.hilo !== null;
  }

  cerrar(): void {
    clearTimeout(this.reposo);
    const hilo = this.hilo;
    this.hilo = null;
    if (hilo) void hilo.terminate();
  }

  async declaraciones(archivos: string[], parecidoA: string | null, corte?: AbortSignal): Promise<Leidas> {
    // El parser de TypeScript no se rinde ante un error de sintaxis: nunca hay rotos.
    const declaraciones = await this.enviar<Declaracion[]>({ op: "declaraciones", archivos, parecidoA }, corte);
    return { declaraciones, rotos: [] };
  }

  usos(declaracion: Declaracion, proyecto: string[], corte?: AbortSignal): Promise<Uso[]> {
    return this.enviar({ op: "usos", proyecto, archivo: declaracion.archivo, pos: declaracion.pos }, corte);
  }

  errores(aMirar: string[], proyecto: string[], corte?: AbortSignal, conDependientes?: boolean): Promise<Fallo[]> {
    return this.enviar({ op: "errores", aMirar, proyecto, ...(conDependientes ? { conDependientes } : {}) }, corte);
  }

  erroresConAlcance(
    aMirar: string[],
    proyecto: string[],
    corte?: AbortSignal,
    conDependientes?: boolean,
  ): Promise<ErroresConAlcance> {
    return this.enviar(
      { op: "errores", aMirar, proyecto, ...(conDependientes ? { conDependientes } : {}), conAlcance: true },
      corte,
    );
  }

  private abrir(): Worker {
    if (this.hilo) return this.hilo;
    // La ruta se resuelve desde AQUI y va absoluta: dentro del hilo, un
    // `require("typescript")` se buscaria desde la carpeta de trabajo, y un
    // proyecto descargado podria traer el suyo y correr dentro de la app.
    const rutaTs = createRequire(import.meta.url).resolve("typescript");
    const hilo = new Worker(CODIGO_DEL_HILO, {
      eval: true,
      workerData: { raiz: this.raiz, rutaTs } satisfies DatosDelHilo,
      // Analizar no necesita ninguna variable de entorno, y entre ellas estan las claves.
      env: {},
      resourceLimits: { maxOldGenerationSizeMb: MEMORIA_DEL_HILO_MB, maxYoungGenerationSizeMb: 32 },
    });
    // No sujeta el programa: mientras se espera una respuesta ya lo sujeta el plazo.
    hilo.unref();
    this.hilo = hilo;
    return hilo;
  }

  /** Una peticion al hilo. `corte` lanza, como todo lo que espera; lo demas sale como `FalloDeVision`. */
  private enviar<T>(pedido: Pedido, corte?: AbortSignal): Promise<T> {
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));
    clearTimeout(this.reposo);
    const id = ++this.siguiente;
    const hilo = this.abrir();

    return new Promise<T>((listo, fallo) => {
      const soltar = (): void => {
        clearTimeout(reloj);
        hilo.off("message", alMensaje);
        hilo.off("error", alError);
        hilo.off("exit", alSalir);
        corte?.removeEventListener("abort", alCortar);
      };
      const alCortar = (): void => {
        soltar();
        this.cerrar();
        fallo(new Error("Interrumpido por el usuario."));
      };
      const alMensaje = (respuesta: RespuestaDelHilo): void => {
        if (respuesta.id !== id) return;
        soltar();
        this.reposo = setTimeout(() => this.cerrar(), this.reposoMs);
        this.reposo.unref();
        if ("datos" in respuesta) listo(respuesta.datos as T);
        else fallo(new FalloDeVision(`el analizador fallo: ${respuesta.fallo}`));
      };
      const alError = (error: Error & { code?: string }): void => {
        soltar();
        this.cerrar();
        fallo(
          new FalloDeVision(
            error.code === "ERR_WORKER_OUT_OF_MEMORY"
              ? `este proyecto no cabe en la memoria del analizador (${MEMORIA_DEL_HILO_MB} MB). Usa \`buscar\`, que no necesita analizarlo.`
              : `el analizador fallo: ${error.message}`,
          ),
        );
      };
      const alSalir = (): void => {
        soltar();
        if (this.hilo === hilo) this.hilo = null;
        fallo(new FalloDeVision("el analizador se cerro antes de contestar. Repite la llamada, o usa `buscar`."));
      };
      const reloj = setTimeout(() => {
        soltar();
        this.cerrar();
        fallo(
          new FalloDeVision(
            `analizar el proyecto paso de ${Math.round(this.plazoMs / 1000)} s y se corto. Usa \`buscar\`, que no necesita analizarlo.`,
          ),
        );
      }, this.plazoMs);

      hilo.on("message", alMensaje);
      hilo.on("error", alError);
      hilo.on("exit", alSalir);
      corte?.addEventListener("abort", alCortar, { once: true });
      hilo.postMessage({ id, ...pedido } satisfies PeticionAlHilo);
    });
  }
}
