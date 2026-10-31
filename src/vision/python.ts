/**
 * Python para `ver_codigo`, con el `ast` del interprete de la maquina.
 *
 * El `ast` es el parser de Python, no una imitacion: las lineas de cada
 * declaracion, los decoradores, lo que es un comentario o un texto, salen como
 * los ve Python. Sin dependencias (viene con el interprete) y sin correr nada del
 * proyecto: parsear y compilar no ejecutan una linea.
 *
 * Lo que NO hay, y se le dice al modelo: Python no tiene tipos que seguir sin
 * correrlo. Asi que `referencias` va por nombre (sin comentarios ni textos, que es
 * lo que `buscar` no distingue) y avisa de lo que se llama igual, y `errores` es
 * lo que el compilador rechaza sin correr: sintaxis, sangria, un `return` fuera
 * de una funcion. Un nombre mal escrito sale al correrlo. Un analizador de tipos
 * (pyright, mypy) seria otra dependencia, y otro proceso, en un equipo de 4 GB.
 *
 * **Se lanza aislado: `-I -S`**, y eso es la caja de aqui. Con `-c`, Python pone
 * la carpeta de trabajo delante en `sys.path`: un `json.py` o un `ast.py` del
 * proyecto se importarian en vez de los de verdad, y correrian dentro de la app.
 * `-I` lo quita (y las variables `PYTHON*` y el site del usuario), y `-S` no
 * carga `site`, que ejecuta los `.pth` instalados. Ademas arranca en la carpeta
 * de este modulo y sin variables de entorno, como el hilo de TypeScript. Es lo
 * contrario de la jaula (`jaula.ts`), que necesita `site`: alli corre el codigo
 * del modelo; aqui, solo el nuestro.
 *
 * Un proceso por llamada, sin quedarse abierto: arranca en decimas de segundo y
 * suelta toda su memoria al acabar.
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolverEjecutable } from "../comando.js";
import { FalloDeVision, type Declaracion, type Fallo, type Leidas, type Lenguaje, type Uso } from "./lenguaje.js";
import { PLAZO_MS } from "./typescript.js";

export interface OpcionesPython {
  plazoMs?: number;
  /** El interprete. `null` es que no hay: existe para probar esa maquina sin desinstalar nada. */
  python?: string | null;
}

/** Mas que esto no es la respuesta de un proyecto, es que algo se ha desbocado. */
const TOPE_SALIDA = 64 * 1024 * 1024;

const PARA_LOS_PY = "Para los .py: `buscar`, y `leer_archivo` con `esquema: true`.";

/**
 * El guion entero. Solo biblioteca estandar, y sintaxis de Python 3 sin
 * f-strings ni `:=`: un interprete viejo tiene que llegar a decir que es viejo.
 * Va en `String.raw` para que sus `\n` lleguen a Python tal cual.
 */
const GUION = String.raw`
import ast, json, sys, warnings

if sys.version_info < (3, 8):
    sys.stdout.write(json.dumps({"fallo": "hace falta Python 3.8 o mas nuevo, y este es " + sys.version.split()[0]}))
    sys.exit(0)

warnings.simplefilter("ignore")
TIPO = getattr(ast, "TypeAlias", None)
COMPUESTAS = tuple(getattr(ast, n) for n in ("If", "Try", "TryStar", "With", "AsyncWith", "For", "AsyncFor", "While") if hasattr(ast, n))
FUNCIONES = (ast.FunctionDef, ast.AsyncFunctionDef)


def leer(ruta):
    with open(ruta, "rb") as f:
        return f.read()


def lineas_de(datos):
    texto = datos.decode("utf-8-sig", "replace")
    return texto.replace("\r\n", "\n").replace("\r", "\n").split("\n")


def linea(lineas, numero):
    return lineas[numero - 1].strip()[:140] if 0 < numero <= len(lineas) else ""


def roto(ruta, error):
    if isinstance(error, SyntaxError):
        return {"archivo": ruta, "linea": error.lineno or 0, "codigo": type(error).__name__, "texto": str(error.msg)}
    return {"archivo": ruta, "linea": 0, "codigo": type(error).__name__, "texto": str(error) or "demasiado anidado"}


def parsear(ruta):
    """El arbol y sus lineas; o el error, si Python no lo puede leer."""
    try:
        datos = leer(ruta)
    except OSError:
        return None, [], None
    try:
        return ast.parse(datos, ruta), lineas_de(datos), None
    except (SyntaxError, ValueError, RecursionError, MemoryError) as error:
        return None, [], roto(ruta, error)


def unir(contenedor, nombre):
    return contenedor + "." + nombre if contenedor else nombre


def nombres_de(objetivo):
    if isinstance(objetivo, ast.Name):
        return [objetivo.id]
    if isinstance(objetivo, (ast.Tuple, ast.List)):
        return [n for e in objetivo.elts for n in nombres_de(e)]
    return []


def cuerpos(nodo):
    for campo in ("body", "orelse", "finalbody"):
        yield getattr(nodo, campo, None) or []
    for manejador in getattr(nodo, "handlers", None) or []:
        yield manejador.body


def declaraciones(archivos, parecido):
    salida, rotos = [], []
    for ruta in archivos:
        hoja, lineas, error = parsear(ruta)
        if error is not None:
            rotos.append(error)
        if hoja is None:
            continue

        def anotar(nodo, nombre, contenedor, clase):
            if parecido is not None and parecido not in nombre.lower():
                return
            decoradores = getattr(nodo, "decorator_list", None) or []
            salida.append({
                "archivo": ruta, "nombre": nombre, "contenedor": contenedor, "clase": clase,
                "desde": min([nodo.lineno] + [d.lineno for d in decoradores]),
                "hasta": getattr(nodo, "end_lineno", None) or nodo.lineno,
                "cabecera": linea(lineas, nodo.lineno), "pos": nodo.lineno,
            })

        # donde: "modulo", "clase" o "funcion". Dentro de una funcion, las
        # asignaciones son variables locales: en una funcion larga serian ruido.
        def visitar(cuerpo, contenedor, donde):
            for nodo in cuerpo:
                if isinstance(nodo, ast.ClassDef):
                    anotar(nodo, nodo.name, contenedor, "clase")
                    visitar(nodo.body, unir(contenedor, nodo.name), "clase")
                elif isinstance(nodo, FUNCIONES):
                    anotar(nodo, nodo.name, contenedor, "metodo" if donde == "clase" else "funcion")
                    visitar(nodo.body, unir(contenedor, nodo.name), "funcion")
                elif isinstance(nodo, (ast.Assign, ast.AnnAssign)) and donde != "funcion":
                    objetivos = nodo.targets if isinstance(nodo, ast.Assign) else [nodo.target]
                    for objetivo in objetivos:
                        for nombre in nombres_de(objetivo):
                            anotar(nodo, nombre, contenedor, "propiedad" if donde == "clase" else "variable")
                elif TIPO is not None and isinstance(nodo, TIPO) and donde != "funcion":
                    anotar(nodo, nodo.name.id, contenedor, "tipo")
                elif isinstance(nodo, COMPUESTAS):
                    # Un if TYPE_CHECKING:, un try: import... siguen en el mismo sitio.
                    for hijo in cuerpos(nodo):
                        visitar(hijo, contenedor, donde)

        visitar(hoja.body, "", "modulo")
    return {"declaraciones": salida, "rotos": rotos}


def usos(archivos, nombre, miembro, de_archivo, de_linea):
    """
    Por nombre. A un miembro de una clase solo se llega por un punto (obj.total),
    asi que con miembro se cuentan los atributos y no los nombres sueltos.
    """
    salida = []
    for ruta in archivos:
        hoja, lineas, _ = parsear(ruta)
        if hoja is None:
            continue

        def anotar(numero, puede_ser_ella):
            salida.append({
                "archivo": ruta, "linea": numero, "texto": linea(lineas, numero),
                "esDefinicion": puede_ser_ella and ruta == de_archivo and numero == de_linea,
            })

        for nodo in ast.walk(hoja):
            if isinstance(nodo, FUNCIONES + (ast.ClassDef,)):
                if nodo.name == nombre:
                    anotar(nodo.lineno, True)
            elif isinstance(nodo, ast.Attribute):
                if nodo.attr == nombre:
                    anotar(getattr(nodo, "end_lineno", None) or nodo.lineno, False)
            elif miembro:
                continue
            elif isinstance(nodo, ast.Name):
                if nodo.id == nombre:
                    anotar(nodo.lineno, isinstance(nodo.ctx, ast.Store))
            elif isinstance(nodo, (ast.Import, ast.ImportFrom)):
                for alias in nodo.names:
                    if alias.asname == nombre or (isinstance(nodo, ast.ImportFrom) and alias.name == nombre):
                        anotar(getattr(alias, "lineno", None) or nodo.lineno, False)
            elif isinstance(nodo, ast.Global):
                if nombre in nodo.names:
                    anotar(nodo.lineno, False)
    return salida


def errores(archivos):
    """Lo que el compilador rechaza sin correr nada: compilar no ejecuta."""
    salida = []
    for ruta in archivos:
        try:
            compile(leer(ruta), ruta, "exec", dont_inherit=True)
        except OSError:
            continue
        except (SyntaxError, ValueError, RecursionError, MemoryError) as error:
            salida.append(roto(ruta, error))
    return salida


p = json.loads(sys.stdin.read())
if p["op"] == "declaraciones":
    datos = declaraciones(p["archivos"], p["parecidoA"])
elif p["op"] == "usos":
    datos = usos(p["proyecto"], p["nombre"], p["miembro"], p["archivo"], p["linea"])
else:
    datos = errores(p["aMirar"])
sys.stdout.write(json.dumps({"datos": datos}))
`;

/**
 * El Python de la maquina, por el PATH y nunca de la carpeta de trabajo: el
 * `.venv/bin/python` de un proyecto bajado es un ejecutable de un tercero. En
 * Windows `python3` suele ser el atajo de la tienda, que no es Python.
 */
function buscarPython(): string | null {
  const nombres = process.platform === "win32" ? ["python", "python3"] : ["python3", "python"];
  for (const nombre of nombres) {
    const ruta = resolverEjecutable(nombre);
    if (ruta) return ruta;
  }
  return null;
}

/** Donde arranca: esta carpeta es nuestra, la de trabajo no (ver la cabecera). */
const AQUI = path.dirname(fileURLToPath(import.meta.url));

export class VisionPython implements Lenguaje {
  readonly nombre = "Python";
  readonly extensiones: ReadonlySet<string> = new Set([".py", ".pyi"]);
  readonly referenciasPorNombre = true;
  readonly loQueNoVe =
    "En Python solo se ven los errores de sintaxis, y lo que el compilador rechaza sin correr (un `return` fuera " +
    "de una funcion): un nombre mal escrito o un tipo que no casa salen al correrlo.";

  private hijo: ReturnType<typeof spawn> | null = null;
  private interprete: string | null | undefined;
  private readonly plazoMs: number;

  constructor(opciones: OpcionesPython = {}) {
    this.plazoMs = opciones.plazoMs ?? PLAZO_MS;
    this.interprete = opciones.python;
  }

  get abierta(): boolean {
    return this.hijo !== null;
  }

  cerrar(): void {
    this.hijo?.kill("SIGKILL");
    this.hijo = null;
  }

  declaraciones(archivos: string[], parecidoA: string | null, corte?: AbortSignal): Promise<Leidas> {
    return this.correr({ op: "declaraciones", archivos, parecidoA }, corte);
  }

  usos(declaracion: Declaracion, proyecto: string[], corte?: AbortSignal): Promise<Uso[]> {
    const miembro = declaracion.clase === "metodo" || declaracion.clase === "propiedad";
    return this.correr(
      { op: "usos", proyecto, nombre: declaracion.nombre, miembro, archivo: declaracion.archivo, linea: declaracion.pos },
      corte,
    );
  }

  errores(aMirar: string[], _proyecto: string[], corte?: AbortSignal): Promise<Fallo[]> {
    return this.correr({ op: "errores", aMirar }, corte);
  }

  private correr<T>(peticion: Record<string, unknown>, corte?: AbortSignal): Promise<T> {
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));
    if (this.interprete === undefined) this.interprete = buscarPython();
    const python = this.interprete;
    if (python === null) {
      return Promise.reject(new FalloDeVision(`no hay Python en esta maquina (ni \`python\` ni \`python3\` en el PATH). ${PARA_LOS_PY}`));
    }

    return new Promise<T>((listo, fallo) => {
      const hijo = spawn(python, ["-I", "-S", "-B", "-X", "utf8", "-c", GUION], {
        cwd: AQUI,
        // Python en Windows no arranca sin SYSTEMROOT; lo demas sobra, y entre lo demas estan las claves.
        env: process.platform === "win32" ? { SYSTEMROOT: process.env["SYSTEMROOT"] ?? "C:\\Windows" } : {},
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      this.hijo = hijo;
      const salida: Buffer[] = [];
      const errores: Buffer[] = [];
      let tamano = 0;
      let acabado = false;

      const acabar = (resultado: () => void): void => {
        if (acabado) return;
        acabado = true;
        clearTimeout(reloj);
        corte?.removeEventListener("abort", alCortar);
        if (this.hijo === hijo) this.cerrar();
        resultado();
      };
      const alCortar = (): void => acabar(() => fallo(new Error("Interrumpido por el usuario.")));
      const reloj = setTimeout(() => {
        acabar(() =>
          fallo(
            new FalloDeVision(
              `analizar el proyecto paso de ${Math.round(this.plazoMs / 1000)} s y se corto. Usa \`buscar\`, que no necesita analizarlo.`,
            ),
          ),
        );
      }, this.plazoMs);
      corte?.addEventListener("abort", alCortar, { once: true });

      hijo.stdout!.on("data", (trozo: Buffer) => {
        tamano += trozo.length;
        if (tamano > TOPE_SALIDA) {
          acabar(() => fallo(new FalloDeVision("la respuesta de Python no cabe: acota con `ruta`, o usa `buscar`.")));
          return;
        }
        salida.push(trozo);
      });
      hijo.stderr!.on("data", (trozo: Buffer) => {
        if (errores.length < 16) errores.push(trozo);
      });
      // Si muere antes de leer, la escritura falla: lo que cuenta es como salio, abajo.
      hijo.stdin!.on("error", () => undefined);
      hijo.on("error", (error) => {
        acabar(() => fallo(new FalloDeVision(`no pude arrancar Python (${python}): ${error.message}. ${PARA_LOS_PY}`)));
      });
      hijo.on("close", (codigo) => {
        acabar(() => {
          let respuesta: { datos?: T; fallo?: string } | null = null;
          try {
            respuesta = JSON.parse(Buffer.concat(salida).toString("utf8")) as { datos?: T; fallo?: string };
          } catch {
            respuesta = null;
          }
          if (respuesta?.datos !== undefined) return listo(respuesta.datos);
          // El atajo de la tienda de Windows sale con 9009 y dice como instalarlo: eso es lo util.
          const dijo = respuesta?.fallo ?? Buffer.concat(errores).toString("utf8").trim().split(/\r?\n/).pop() ?? "";
          fallo(new FalloDeVision(`Python (${python}) no contesto (codigo ${codigo}): ${dijo.slice(0, 300) || "sin decir por que"}. ${PARA_LOS_PY}`));
        });
      });
      hijo.stdin!.end(JSON.stringify(peticion));
    });
  }
}
