/**
 * La vision de codigo: ver un proyecto TypeScript o JavaScript como lo ve el
 * compilador, no como texto.
 *
 * `buscar` encuentra letras: `turno` sale en comentarios, en otras clases y en
 * `turnoEnMarcha`. Esto contesta lo que un texto no puede: donde se define ESE
 * simbolo, quien lo usa de verdad y que errores de tipos hay, sin correr nada.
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
 *  - `simbolos` y `definicion` solo parsean: el servicio de lenguaje, que es lo
 *    caro, no se abre hasta que alguien pide `referencias` o `errores`.
 *  - Corre en otro hilo con tope de memoria, y el hilo se cierra si nadie lo usa.
 *    Un proyecto que no cabe mata al hilo, no a la app.
 *
 * **Se lanza como texto** (`String(cuerpoDelHilo)`), por lo mismo que `BUSCADOR`
 * en `lectura.ts`: asi corre igual desde `dist/` que desde las pruebas, que leen
 * el fuente. A diferencia de aquel, el compilador lo sigue comprobando, pero por
 * eso NO puede usar nada de fuera de la funcion: ni un `import` ni una constante
 * de este modulo.
 */

import { statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Worker } from "node:worker_threads";

import { esSecreto, recorrer, TOPE_ARCHIVOS } from "./lectura.js";

export const QUE_VER = ["simbolos", "definicion", "referencias", "errores"] as const;
export type QueVer = (typeof QUE_VER)[number];

export interface PeticionDeVision {
  que: QueVer;
  simbolo?: string | undefined;
  /** Absoluta y ya resuelta por la caja. */
  ruta?: string | undefined;
}

export interface OpcionesDeVision {
  /** Existen para probar el corte y el cierre sin esperar minutos. */
  plazoMs?: number;
  reposoMs?: number;
}

const EXTENSIONES = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]);

/** Mas que esto es generado o minificado: parsearlo cuesta y no le dice nada a nadie. */
const TOPE_TAMANO = 512 * 1024;

/** Un proyecto grande en un equipo justo puede tardar, pero nunca dejar el turno colgado. */
const PLAZO_MS = 90_000;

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

interface PeticionAlHilo extends PeticionDeVision {
  id: number;
  archivos: string[];
}

type RespuestaDelHilo = { id: number; texto: string } | { id: number; fallo: string };

type Ts = typeof import("typescript");
type NodoTs = import("typescript").Node;
type DiagnosticoTs = import("typescript").Diagnostic;
type ServicioTs = import("typescript").LanguageService;
type Disco = typeof import("node:fs");
type Rutas = typeof import("node:path");
type Puerto = import("node:worker_threads").MessagePort;

/** El hilo entero. Ver la cabecera: no puede usar nada de fuera de esta funcion. */
function cuerpoDelHilo(ts: Ts, disco: Disco, rutas: Rutas, puerto: Puerto, datos: DatosDelHilo): void {
  const TOPE_RESULTADOS = 60;
  const TOPE_SIMBOLOS = 200;
  const TOPE_MENSAJE = 300;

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
    "caches",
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
  const relativa = (f: string): string => rutas.relative(datos.raiz, f).split(rutas.sep).join("/");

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

  interface Declaracion {
    archivo: string;
    nombre: string;
    contenedor: string;
    clase: string;
    desde: number;
    hasta: number;
    pos: number;
    cabecera: string;
  }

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

  const nombreCompleto = (d: Declaracion): string => (d.contenedor ? `${d.contenedor}.${d.nombre}` : d.nombre);
  const enUnaLinea = (d: Declaracion): string =>
    `${relativa(d.archivo)}:${d.desde}-${d.hasta}  ${d.clase} ${nombreCompleto(d)}  |  ${d.cabecera}`;

  /** Por nombre exacto. `Clase.metodo` escoge el de esa clase; el `()` de quien lo escribe como llamada se ignora. */
  const buscarDeclaraciones = (simbolo: string, ruta: string | undefined, archivos: string[]): Declaracion[] => {
    const limpio = simbolo.trim().replace(/\(\)$/, "");
    const punto = limpio.lastIndexOf(".");
    const nombre = punto < 0 ? limpio : limpio.slice(punto + 1);
    const de = punto < 0 ? null : limpio.slice(0, punto);
    const donde = ruta === undefined ? archivos : [ruta];
    return donde
      .flatMap(declaracionesDe)
      .filter((d) => d.nombre === nombre && (de === null || d.contenedor === de || d.contenedor.endsWith(`.${de}`)));
  };

  const noEncontrado = (simbolo: string, ruta: string | undefined, archivos: string[]): string => {
    const buscado = simbolo.trim().replace(/\(\)$/, "").split(".").pop()!.toLowerCase();
    const parecidos = new Set<string>();
    for (const d of archivos.flatMap(declaracionesDe)) {
      if (d.nombre.toLowerCase().includes(buscado)) parecidos.add(nombreCompleto(d));
      if (parecidos.size >= 10) break;
    }
    const dondeMire = ruta === undefined ? `los ${archivos.length} archivos del proyecto` : relativa(ruta);
    return (
      `ERROR: no encuentro ninguna declaracion de \`${simbolo}\` en ${dondeMire}. ` +
      (parecidos.size ? `Se parecen: ${[...parecidos].join(", ")}. ` : "") +
      "Las variables locales y lo de node_modules no cuentan: para eso, `buscar`."
    );
  };

  const simbolos = (ruta: string): string => {
    const lista = declaracionesDe(ruta);
    if (!lista.length) return `${relativa(ruta)} no declara nada que se pueda nombrar.`;
    const lineas = lista.slice(0, TOPE_SIMBOLOS).map((d) => {
      const nivel = d.contenedor ? d.contenedor.split(".").length : 0;
      return `${"  ".repeat(nivel)}${d.desde}-${d.hasta}  ${d.clase} ${d.nombre}`;
    });
    const resto = lista.length - lineas.length;
    return (
      `${relativa(ruta)}, desde-hasta de cada declaracion:\n${lineas.join("\n")}` +
      (resto > 0 ? `\n...y ${resto} mas: el archivo declara ${lista.length}.` : "")
    );
  };

  const definicion = (simbolo: string, ruta: string | undefined, archivos: string[]): string => {
    const lista = buscarDeclaraciones(simbolo, ruta, archivos);
    if (!lista.length) return noEncontrado(simbolo, ruta, archivos);
    const lineas = lista.slice(0, TOPE_RESULTADOS).map(enUnaLinea);
    const resto = lista.length - lineas.length;
    return (
      `${lista.length} declaracion(es) de \`${simbolo}\` (archivo:desde-hasta):\n${lineas.join("\n")}` +
      (resto > 0 ? `\n...y ${resto} mas: acota con \`ruta\` o con \`Clase.metodo\`.` : "") +
      "\nPara leerla, `leer_archivo` con ese `desde` y `hasta`."
    );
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

  const servicio = (): ServicioTs => {
    if (servicioAbierto) return servicioAbierto;
    const opciones: import("typescript").CompilerOptions = {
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
      fileExists: (f) => permitido(f) && disco.statSync(f, { throwIfNoEntry: false })?.isFile() === true,
      readFile: leer,
      directoryExists: (d) => permitido(d) && disco.statSync(d, { throwIfNoEntry: false })?.isDirectory() === true,
      getDirectories: (d) => {
        if (!permitido(d)) return [];
        try {
          return disco.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
        } catch {
          return [];
        }
      },
    });
    return servicioAbierto;
  };

  const lineaDe = (f: string, pos: number): { numero: number; texto: string } => {
    const hoja = servicio().getProgram()?.getSourceFile(f);
    if (!hoja) return { numero: 0, texto: "" };
    const numero = hoja.getLineAndCharacterOfPosition(pos).line;
    const inicios = hoja.getLineStarts();
    const texto = hoja.text.slice(inicios[numero] ?? 0, inicios[numero + 1] ?? hoja.text.length).trim().slice(0, 140);
    return { numero: numero + 1, texto };
  };

  const referencias = (simbolo: string, ruta: string | undefined, archivos: string[]): string => {
    // Una declaracion escrita varias veces en el mismo sitio (las firmas de una
    // sobrecarga) es una sola. Dos de verdad no se resuelven: se rechazan.
    const unicas = new Map<string, Declaracion>();
    for (const d of buscarDeclaraciones(simbolo, ruta, archivos)) {
      const clavePropia = `${d.archivo}|${nombreCompleto(d)}`;
      if (!unicas.has(clavePropia)) unicas.set(clavePropia, d);
    }
    const lista = [...unicas.values()];
    if (!lista.length) return noEncontrado(simbolo, ruta, archivos);
    if (lista.length > 1) {
      return (
        `ERROR: \`${simbolo}\` esta declarado ${lista.length} veces, y sus referencias no son las mismas. ` +
        `Di cual con \`ruta\` o con \`Clase.metodo\`:\n${lista.slice(0, 20).map(enUnaLinea).join("\n")}`
      );
    }
    const d = lista[0]!;
    const halladas = (servicio().findReferences(d.archivo, d.pos) ?? [])
      .flatMap((r) => r.references)
      .filter((r) => !debajo(clave(r.fileName), libreria));
    const lineas = halladas
      .map((r) => {
        const { numero, texto } = lineaDe(r.fileName, r.textSpan.start);
        return { archivo: relativa(r.fileName), numero, texto, esDefinicion: r.isDefinition === true };
      })
      .sort((a, b) => (a.archivo < b.archivo ? -1 : a.archivo > b.archivo ? 1 : a.numero - b.numero));
    const porArchivo = new Map<string, number>();
    for (const l of lineas) porArchivo.set(l.archivo, (porArchivo.get(l.archivo) ?? 0) + 1);
    const vistas = lineas.slice(0, TOPE_RESULTADOS);
    const fuera = lineas.slice(TOPE_RESULTADOS);
    const cuentaFuera = new Map<string, number>();
    for (const l of fuera) cuentaFuera.set(l.archivo, (cuentaFuera.get(l.archivo) ?? 0) + 1);
    return (
      `\`${nombreCompleto(d)}\` (${d.clase}, ${relativa(d.archivo)}:${d.desde}): ` +
      `${lineas.length} referencia(s) en ${porArchivo.size} archivo(s):\n` +
      vistas.map((l) => `${l.archivo}:${l.numero}  ${l.esDefinicion ? "[definicion]  " : ""}${l.texto}`).join("\n") +
      (fuera.length
        ? `\n...y ${fuera.length} mas: ${[...cuentaFuera].map(([a, n]) => `${a} (${n})`).join(", ")}.`
        : "")
    );
  };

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

  const errores = (ruta: string | undefined, archivos: string[]): string => {
    const donde = ruta === undefined ? archivos : [ruta];
    const hallados: string[] = [];
    let total = 0;
    for (const f of donde) {
      if (f.endsWith(".d.ts")) continue;
      const lista = [...servicio().getSyntacticDiagnostics(f), ...servicio().getSemanticDiagnostics(f)];
      for (const d of lista) {
        if (!esDeVerdad(d)) continue;
        total++;
        if (hallados.length >= TOPE_RESULTADOS) continue;
        const { numero } = lineaDe(f, d.start ?? 0);
        const texto = ts.flattenDiagnosticMessageText(d.messageText, " ").slice(0, TOPE_MENSAJE);
        hallados.push(`${relativa(f)}:${numero}  TS${d.code}: ${texto}`);
      }
    }
    const alcance = ruta === undefined ? `${donde.length} archivo(s)` : relativa(ruta);
    if (!total) {
      return (
        `Sin errores en ${alcance}. Lo de node_modules no se mira y cuenta como \`any\`: ` +
        "esto no sustituye a correr el codigo."
      );
    }
    return (
      `${total} error(es) en ${alcance}:\n${hallados.join("\n")}` +
      (total > hallados.length ? `\n...y ${total - hallados.length} mas.` : "")
    );
  };

  const atender = (p: PeticionAlHilo): string => {
    archivosActuales = p.archivos;
    switch (p.que) {
      case "simbolos":
        return simbolos(p.ruta!);
      case "definicion":
        return definicion(p.simbolo!, p.ruta, p.archivos);
      case "referencias":
        return referencias(p.simbolo!, p.ruta, p.archivos);
      case "errores":
        return errores(p.ruta, p.archivos);
    }
  };

  puerto.on("message", (p: PeticionAlHilo) => {
    try {
      puerto.postMessage({ id: p.id, texto: atender(p) } satisfies RespuestaDelHilo);
    } catch (error) {
      puerto.postMessage({ id: p.id, fallo: String((error as Error).message ?? error) } satisfies RespuestaDelHilo);
    }
  });
}

const CODIGO_DEL_HILO = `
const { parentPort, workerData } = require("node:worker_threads");
(${String(cuerpoDelHilo)})(require(workerData.rutaTs), require("node:fs"), require("node:path"), parentPort, workerData);
`;

const esDeCodigo = (ruta: string): boolean => EXTENSIONES.has(path.extname(ruta).toLowerCase());

/** Los archivos que se analizan: los de `recorrer`, con el mismo criterio de que no se mira. */
function archivosDeCodigo(raiz: string): { archivos: string[]; recortado: boolean } {
  const todos = recorrer(raiz);
  const archivos = todos
    .filter((f) => esDeCodigo(f) && !esSecreto(f))
    .filter((f) => {
      try {
        return statSync(f).size <= TOPE_TAMANO;
      } catch {
        return false;
      }
    })
    .map((f) => f.split(path.sep).join("/"));
  return { archivos, recortado: todos.length >= TOPE_ARCHIVOS };
}

export class Vision {
  private hilo: Worker | null = null;
  private reposo: NodeJS.Timeout | undefined;
  private cola: Promise<unknown> = Promise.resolve();
  private siguiente = 0;
  private readonly plazoMs: number;
  private readonly reposoMs: number;

  constructor(
    private readonly raiz: string,
    opciones: OpcionesDeVision = {},
  ) {
    this.plazoMs = opciones.plazoMs ?? PLAZO_MS;
    this.reposoMs = opciones.reposoMs ?? REPOSO_MS;
  }

  /** Si hay un hilo abierto: lo que gasta memoria. */
  get abierta(): boolean {
    return this.hilo !== null;
  }

  /**
   * Una a la vez y en orden. `corte` lanza, como todo lo que espera: la respuesta
   * que no llega no se puede cobrar como si hubiera llegado.
   */
  pedir(peticion: PeticionDeVision, corte?: AbortSignal): Promise<string> {
    const turno = this.cola.then(() => this.atender(peticion, corte));
    this.cola = turno.catch(() => undefined);
    return turno;
  }

  cerrar(): void {
    clearTimeout(this.reposo);
    const hilo = this.hilo;
    this.hilo = null;
    if (hilo) void hilo.terminate();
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

  private atender(peticion: PeticionDeVision, corte?: AbortSignal): Promise<string> {
    const { que, simbolo, ruta } = peticion;
    if ((que === "definicion" || que === "referencias") && !simbolo?.trim()) {
      return Promise.resolve(`ERROR: \`${que}\` necesita \`simbolo\`: el nombre, o \`Clase.metodo\`.`);
    }
    if (que === "simbolos" && ruta === undefined) {
      return Promise.resolve("ERROR: `simbolos` necesita `ruta`: el archivo del que quieres el indice.");
    }
    if (ruta !== undefined) {
      const relativa = path.relative(this.raiz, ruta).split(path.sep).join("/");
      if (!esDeCodigo(ruta)) {
        return Promise.resolve(
          `ERROR: ${relativa} no es TypeScript ni JavaScript, y es lo unico que esto entiende. ` +
            "Para otro lenguaje: `buscar`, y `leer_archivo` con `esquema: true`.",
        );
      }
      if (esSecreto(ruta)) return Promise.resolve(`ERROR: ${relativa} lleva nombre de secreto: no se analiza.`);
      if (statSync(ruta, { throwIfNoEntry: false })?.isFile() !== true) {
        return Promise.resolve(`ERROR: no existe ${relativa}.`);
      }
    }
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));

    const { archivos, recortado } = archivosDeCodigo(this.raiz);
    if (!archivos.length && ruta === undefined) {
      return Promise.resolve(
        "ERROR: aqui no hay archivos TypeScript ni JavaScript. Para otro lenguaje: `buscar`, y `leer_archivo` con `esquema: true`.",
      );
    }
    clearTimeout(this.reposo);
    const id = ++this.siguiente;
    const hilo = this.abrir();
    const aviso = recortado ? `\n(Proyecto recortado: solo se miraron los primeros ${TOPE_ARCHIVOS} archivos.)` : "";

    return new Promise<string>((listo, fallo) => {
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
        listo("texto" in respuesta ? respuesta.texto + aviso : `ERROR: el analizador fallo: ${respuesta.fallo}`);
      };
      const alError = (error: Error & { code?: string }): void => {
        soltar();
        this.cerrar();
        listo(
          error.code === "ERR_WORKER_OUT_OF_MEMORY"
            ? `ERROR: este proyecto no cabe en la memoria del analizador (${MEMORIA_DEL_HILO_MB} MB). Usa \`buscar\`, que no necesita analizarlo.`
            : `ERROR: el analizador fallo: ${error.message}`,
        );
      };
      const alSalir = (): void => {
        soltar();
        if (this.hilo === hilo) this.hilo = null;
        listo("ERROR: el analizador se cerro antes de contestar. Repite la llamada, o usa `buscar`.");
      };
      const reloj = setTimeout(() => {
        soltar();
        this.cerrar();
        listo(`ERROR: analizar el proyecto paso de ${Math.round(this.plazoMs / 1000)} s y se corto. Usa \`buscar\`, que no necesita analizarlo.`);
      }, this.plazoMs);

      hilo.on("message", alMensaje);
      hilo.on("error", alError);
      hilo.on("exit", alSalir);
      corte?.addEventListener("abort", alCortar, { once: true });
      hilo.postMessage({ id, que, simbolo, ruta: ruta?.split(path.sep).join("/"), archivos } satisfies PeticionAlHilo);
    });
  }
}
