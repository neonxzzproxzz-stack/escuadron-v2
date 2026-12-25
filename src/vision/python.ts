/**
 * Python para `ver_codigo` y `leer_archivo(esquema: true)`, con el `ast` del
 * interprete de la maquina.
 *
 * El `ast` es el parser de Python, no una imitacion: las lineas de cada
 * declaracion, los decoradores, lo que es un comentario o un texto, y el grafo
 * de imports locales (`from pkg.mod import fn as f`, relativos `from ..mod`,
 * re-exports en `__init__.py`) salen como los ve Python. Sin dependencias
 * externas y sin correr nada del proyecto: parsear y compilar no ejecutan una
 * linea.
 *
 * **Se lanza aislado: `-I -S`**, y eso es la caja de aqui. Con `-c`, Python pone
 * la carpeta de trabajo delante en `sys.path`: un `json.py` o un `ast.py` del
 * proyecto se importarian en vez de los de verdad, y correrian dentro de la app.
 * `-I` lo quita (y las variables `PYTHON*` y el site del usuario), y `-S` no
 * carga `site`, que ejecuta los `.pth` instalados. Ademas arranca en la carpeta
 * de este modulo y sin variables de entorno, como el hilo de TypeScript.
 *
 * Worker persistente (protocolo NDJSON por stdin/stdout) con cache de AST por
 * `(ruta, mtime_ns, size)`: la primera consulta paga el arranque (~50 ms) y las
 * siguientes del mismo turno contestan en milisegundos. Se cierra solo tras
 * `reposoMs`, al acabar el turno (`cerrar()`), o al cortar/pasarse de plazo.
 */

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolverEjecutable } from "../comando.js";
import {
  FalloDeVision,
  type Declaracion,
  type Fallo,
  type ImportResuelto,
  type Leidas,
  type Lenguaje,
  type Uso,
} from "./lenguaje.js";
import { PLAZO_MS } from "./typescript.js";

const REPOSO_MS = 60_000;

export interface OpcionesPython {
  plazoMs?: number;
  /** Milisegundos sin uso tras los que se suelta el proceso de Python. */
  reposoMs?: number;
  /** El interprete. `null` es que no hay: existe para probar esa maquina sin desinstalar nada. */
  python?: string | null;
}

/** Mas que esto no es la respuesta de un proyecto, es que algo se ha desbocado. */
const TOPE_SALIDA = 64 * 1024 * 1024;
/** Plazo corto para `leer_archivo(esquema: true)` sincrono sobre un solo archivo .py. */
const PLAZO_ESQUEMA_MS = 4_000;

const PARA_LOS_PY = "Para los .py: `buscar`, y `leer_archivo` con `esquema: true`.";

/**
 * El guion entero del worker persistente de Python (NDJSON por stdin/stdout).
 * Solo biblioteca estandar, y sintaxis de Python 3 sin f-strings ni `:=`: un
 * interprete viejo tiene que llegar a decir que es viejo.
 * Va en `String.raw` para que sus `\n` lleguen a Python tal cual.
 */
const GUION = String.raw`
import ast, json, os, sys, warnings

if sys.version_info < (3, 8):
    sys.stdout.write(json.dumps({"fallo": "hace falta Python 3.8 o mas nuevo, y este es " + sys.version.split()[0]}) + "\n")
    sys.stdout.flush()
    sys.exit(0)

warnings.simplefilter("ignore")
TIPO = getattr(ast, "TypeAlias", None)
COMPUESTAS = tuple(getattr(ast, n) for n in ("If", "Try", "TryStar", "With", "AsyncWith", "For", "AsyncFor", "While") if hasattr(ast, n))
FUNCIONES = (ast.FunctionDef, ast.AsyncFunctionDef)
CACHE = {}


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
    """El arbol y sus lineas (con cache por mtime/size); o el error, si Python no lo puede leer."""
    try:
        st = os.stat(ruta)
        clave = (st.st_mtime_ns, st.st_size)
    except OSError:
        CACHE.pop(ruta, None)
        return None, [], None
    guardado = CACHE.get(ruta)
    if guardado is not None and guardado[0] == clave:
        return guardado[1], guardado[2], guardado[3]
    try:
        datos = leer(ruta)
    except OSError:
        CACHE.pop(ruta, None)
        return None, [], None
    try:
        res = (clave, ast.parse(datos, ruta), lineas_de(datos), None)
    except (SyntaxError, ValueError, RecursionError, MemoryError) as error:
        res = (clave, None, [], roto(ruta, error))
    if len(CACHE) > 4000:
        CACHE.clear()
    CACHE[ruta] = res
    return res[1], res[2], res[3]


def unir(contenedor, nombre):
    return contenedor + "." + nombre if contenedor else nombre


def nombres_de(objetivo):
    if isinstance(objetivo, ast.Name):
        return [objetivo.id]
    if isinstance(objetivo, (ast.Tuple, ast.List)):
        return [n for e in objetivo.elts for n in nombres_de(e)]
    if isinstance(objetivo, ast.Starred):
        return nombres_de(objetivo.value)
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
                    for hijo in cuerpos(nodo):
                        visitar(hijo, contenedor, donde)

        visitar(hoja.body, "", "modulo")
    return {"declaraciones": salida, "rotos": rotos}


def norm(ruta):
    return ruta.replace("\\", "/")


def relativa_de(raiz, ruta):
    r = norm(raiz).rstrip("/")
    p = norm(ruta)
    if p.lower().startswith(r.lower() + "/") if os.name == "nt" else p.startswith(r + "/"):
        return p[len(r) + 1:]
    return p


def construir_indice_modulos(raiz, archivos):
    mod_a_arch = {}
    arch_a_paquete = {}
    for ruta in archivos:
        rel = relativa_de(raiz, ruta)
        candidatos = [rel]
        if rel.startswith("src/"):
            candidatos.append(rel[4:])
        es_py = rel.endswith(".py")
        paquete_principal = None
        for idx, cand in enumerate(candidatos):
            sin_ext = cand[:-4] if cand.endswith(".pyi") else (cand[:-3] if cand.endswith(".py") else cand)
            partes = [p for p in sin_ext.split("/") if p]
            if not partes:
                continue
            if partes[-1] == "__init__":
                mod = ".".join(partes[:-1])
                paquete = mod
            else:
                mod = ".".join(partes)
                paquete = ".".join(partes[:-1])
            if idx == 0:
                paquete_principal = paquete
            if mod:
                previo = mod_a_arch.get(mod)
                if previo is None or (es_py and previo.endswith(".pyi")):
                    mod_a_arch[mod] = ruta
        arch_a_paquete[ruta] = paquete_principal or ""
    return mod_a_arch, arch_a_paquete


def top_level_decls(hoja):
    nombres = set()
    def visitar(cuerpo):
        for nodo in cuerpo:
            if isinstance(nodo, (ast.ClassDef,) + FUNCIONES):
                nombres.add(nodo.name)
            elif isinstance(nodo, (ast.Assign, ast.AnnAssign)):
                objetivos = nodo.targets if isinstance(nodo, ast.Assign) else [nodo.target]
                for o in objetivos:
                    for n in nombres_de(o):
                        nombres.add(n)
            elif TIPO is not None and isinstance(nodo, TIPO):
                nombres.add(nodo.name.id)
            elif isinstance(nodo, COMPUESTAS):
                for hijo in cuerpos(nodo):
                    visitar(hijo)
    visitar(hoja.body)
    return nombres


def extraer_imports(ruta, hoja, mod_a_arch, arch_a_paquete):
    """
    Devuelve:
      - simbolos: { nombre_local: (archivo_destino, nombre_remoto, linea) }
      - modulos: { nombre_local: (archivo_destino, linea) }
      - cadenas: [ (cadena_punteada, archivo_destino, linea) ]
      - estrellas: [ (archivo_destino, linea) ]
    """
    simbolos = {}
    modulos = {}
    cadenas = []
    estrellas = []
    paquete = arch_a_paquete.get(ruta, "")

    def resolver_base(nodo):
        if nodo.level == 0:
            return nodo.module or ""
        partes = [p for p in paquete.split(".") if p]
        subir = nodo.level - 1
        if subir > len(partes):
            return None
        base = partes[:len(partes) - subir]
        if nodo.module:
            base.extend(nodo.module.split("."))
        return ".".join(base)

    def visitar(cuerpo):
        for nodo in cuerpo:
            if isinstance(nodo, ast.ImportFrom):
                base = resolver_base(nodo)
                if base is None:
                    continue
                for alias in nodo.names:
                    ln = getattr(alias, "lineno", None) or nodo.lineno
                    if alias.name == "*":
                        dest = mod_a_arch.get(base)
                        if dest:
                            estrellas.append((dest, ln))
                        continue
                    local = alias.asname or alias.name
                    submod = (base + "." + alias.name) if base else alias.name
                    if submod in mod_a_arch:
                        modulos[local] = (mod_a_arch[submod], ln)
                    elif base in mod_a_arch:
                        simbolos[local] = (mod_a_arch[base], alias.name, ln)
            elif isinstance(nodo, ast.Import):
                for alias in nodo.names:
                    ln = getattr(alias, "lineno", None) or nodo.lineno
                    mod = alias.name
                    if alias.asname:
                        if mod in mod_a_arch:
                            modulos[alias.asname] = (mod_a_arch[mod], ln)
                    else:
                        if mod in mod_a_arch:
                            cadenas.append((mod, mod_a_arch[mod], ln))
                            if "." not in mod:
                                modulos[mod] = (mod_a_arch[mod], ln)
            elif isinstance(nodo, COMPUESTAS):
                for hijo in cuerpos(nodo):
                    visitar(hijo)

    visitar(hoja.body)
    return {"simbolos": simbolos, "modulos": modulos, "cadenas": cadenas, "estrellas": estrellas}


def seguir_reexport(archivo, simbolo, imports_mapa, decls_mapa, profundidad=0, vistos=None):
    if vistos is None:
        vistos = set()
    clave = (archivo, simbolo)
    if clave in vistos or profundidad > 6:
        return archivo, simbolo
    vistos.add(clave)
    decls = decls_mapa.get(archivo)
    if decls is not None and simbolo in decls:
        return archivo, simbolo
    info = imports_mapa.get(archivo)
    if not info:
        return archivo, simbolo
    if simbolo in info["simbolos"]:
        dest, remoto, _ = info["simbolos"][simbolo]
        return seguir_reexport(dest, remoto, imports_mapa, decls_mapa, profundidad + 1, vistos)
    for dest, _ in info["estrellas"]:
        decls_dest = decls_mapa.get(dest)
        if decls_dest is not None and simbolo in decls_dest:
            return dest, simbolo
    return archivo, simbolo


def cadena_atributo(nodo):
    """Para 'a.b.c' devuelve ['a', 'b', 'c'], o None si la base no es Name."""
    partes = []
    cur = nodo
    while isinstance(cur, ast.Attribute):
        partes.append(cur.attr)
        cur = cur.value
    if isinstance(cur, ast.Name):
        partes.append(cur.id)
        partes.reverse()
        return partes
    return None


def locales_de_funcion(nodo_fn):
    """Nombres locales ligados en una funcion (parametros, asignaciones, defs), excluyendo los marcados global."""
    globales = set()
    for sub in ast.walk(nodo_fn):
        if isinstance(sub, ast.Global):
            globales.update(sub.names)
    locales = set()
    args = nodo_fn.args
    for a in getattr(args, "posonlyargs", []) + args.args + args.kwonlyargs:
        locales.add(a.arg)
    if args.vararg:
        locales.add(args.vararg.arg)
    if args.kwarg:
        locales.add(args.kwarg.arg)

    def visitar_cuerpo(cuerpo):
        for stmt in cuerpo:
            if isinstance(stmt, FUNCIONES + (ast.ClassDef,)):
                locales.add(stmt.name)
            elif isinstance(stmt, ast.Assign):
                for t in stmt.targets:
                    locales.update(nombres_de(t))
            elif isinstance(stmt, ast.AnnAssign):
                locales.update(nombres_de(stmt.target))
            elif isinstance(stmt, (ast.For, ast.AsyncFor)):
                locales.update(nombres_de(stmt.target))
                visitar_cuerpo(stmt.body)
                visitar_cuerpo(stmt.orelse)
            elif isinstance(stmt, (ast.With, ast.AsyncWith)):
                for item in stmt.items:
                    if item.optional_vars is not None:
                        locales.update(nombres_de(item.optional_vars))
                visitar_cuerpo(stmt.body)
            elif isinstance(stmt, (ast.Import, ast.ImportFrom)):
                for alias in stmt.names:
                    if alias.name != "*":
                        locales.add(alias.asname or alias.name.split(".")[0])
            elif isinstance(stmt, COMPUESTAS):
                for hijo in cuerpos(stmt):
                    visitar_cuerpo(hijo)
                if isinstance(stmt, ast.Try):
                    for h in stmt.handlers:
                        if h.name:
                            locales.add(h.name)

    visitar_cuerpo(nodo_fn.body)
    return locales - globales


def recolectar_usos_nombres(hoja, lineas, ruta, objetivos_nombres, mod_aliases, cadenas_mod, nombre_original, de_archivo, de_linea, salida, vistos):
    """Recorre respetando sombreado por parametros/locales en funciones."""
    def anotar(numero, es_def):
        clave = (ruta, numero)
        if clave in vistos:
            return
        vistos.add(clave)
        salida.append({
            "archivo": ruta, "linea": numero, "texto": linea(lineas, numero),
            "esDefinicion": es_def and ruta == de_archivo and numero == de_linea,
        })

    def recorrer(nodo, sombreados):
        if isinstance(nodo, FUNCIONES):
            # Decoradores, anotaciones y defaults se evaluan en el ambito exterior!
            for d in nodo.decorator_list:
                recorrer(d, sombreados)
            for d in (nodo.args.defaults or []) + [x for x in (nodo.args.kw_defaults or []) if x is not None]:
                recorrer(d, sombreados)
            for a in getattr(nodo.args, "posonlyargs", []) + nodo.args.args + nodo.args.kwonlyargs:
                if a.annotation is not None:
                    recorrer(a.annotation, sombreados)
            if nodo.returns is not None:
                recorrer(nodo.returns, sombreados)
            if nodo.name in objetivos_nombres and ruta == de_archivo and nodo.lineno == de_linea:
                anotar(nodo.lineno, True)
            nuevo_somb = sombreados | locales_de_funcion(nodo)
            for stmt in nodo.body:
                recorrer(stmt, nuevo_somb)
            return

        if isinstance(nodo, ast.ClassDef):
            for d in nodo.decorator_list:
                recorrer(d, sombreados)
            for b in nodo.bases:
                recorrer(b, sombreados)
            for kw in nodo.keywords:
                recorrer(kw.value, sombreados)
            if nodo.name in objetivos_nombres and ruta == de_archivo and nodo.lineno == de_linea:
                anotar(nodo.lineno, True)
            for stmt in nodo.body:
                recorrer(stmt, sombreados)
            return

        if isinstance(nodo, ast.Attribute):
            if nodo.attr == nombre_original:
                cadena = cadena_atributo(nodo.value)
                if cadena is not None:
                    unida = ".".join(cadena)
                    if (len(cadena) == 1 and cadena[0] in mod_aliases and cadena[0] not in sombreados) or (unida in cadenas_mod and cadena[0] not in sombreados):
                        anotar(getattr(nodo, "end_lineno", None) or nodo.lineno, False)
            recorrer(nodo.value, sombreados)
            return

        if isinstance(nodo, ast.Name):
            if nodo.id in objetivos_nombres and nodo.id not in sombreados:
                anotar(nodo.lineno, isinstance(nodo.ctx, ast.Store))
            return

        if isinstance(nodo, ast.Global):
            for n in nodo.names:
                if n in objetivos_nombres:
                    anotar(nodo.lineno, False)
            return

        for hijo in ast.iter_child_nodes(nodo):
            recorrer(hijo, sombreados)

    recorrer(hoja, frozenset())


def usos(raiz, archivos, nombre, miembro, contenedor, de_archivo, de_linea):
    mod_a_arch, arch_a_paquete = construir_indice_modulos(raiz, archivos)
    hojas = {}
    imports_mapa = {}
    decls_mapa = {}

    for ruta in archivos:
        hoja, lineas, _ = parsear(ruta)
        if hoja is None:
            continue
        hojas[ruta] = (hoja, lineas)
        decls_mapa[ruta] = top_level_decls(hoja)
        imports_mapa[ruta] = extraer_imports(ruta, hoja, mod_a_arch, arch_a_paquete)

    salida = []
    vistos = set()

    if not miembro:
        for ruta, (hoja, lineas) in hojas.items():
            objetivos = set()
            mod_aliases = set()
            cadenas_mod = set()

            if ruta == de_archivo:
                objetivos.add(nombre)
            else:
                info = imports_mapa[ruta]
                for local, (dest, remoto, ln) in info["simbolos"].items():
                    arch_real, sim_real = seguir_reexport(dest, remoto, imports_mapa, decls_mapa)
                    if arch_real == de_archivo and sim_real == nombre:
                        objetivos.add(local)
                        clave = (ruta, ln)
                        if clave not in vistos:
                            vistos.add(clave)
                            salida.append({"archivo": ruta, "linea": ln, "texto": linea(lineas, ln), "esDefinicion": False})
                for local, (dest, ln) in info["modulos"].items():
                    arch_real, sim_real = seguir_reexport(dest, nombre, imports_mapa, decls_mapa)
                    if dest == de_archivo or (arch_real == de_archivo and sim_real == nombre):
                        mod_aliases.add(local)
                for cad, dest, ln in info["cadenas"]:
                    arch_real, sim_real = seguir_reexport(dest, nombre, imports_mapa, decls_mapa)
                    if dest == de_archivo or (arch_real == de_archivo and sim_real == nombre):
                        cadenas_mod.add(cad)
                for dest, ln in info["estrellas"]:
                    arch_real, sim_real = seguir_reexport(dest, nombre, imports_mapa, decls_mapa)
                    if (dest == de_archivo or (arch_real == de_archivo and sim_real == nombre)) and nombre not in decls_mapa[ruta]:
                        objetivos.add(nombre)
                        clave = (ruta, ln)
                        if clave not in vistos:
                            vistos.add(clave)
                            salida.append({"archivo": ruta, "linea": ln, "texto": linea(lineas, ln), "esDefinicion": False})

            if not objetivos and not mod_aliases and not cadenas_mod:
                continue
            recolectar_usos_nombres(hoja, lineas, ruta, objetivos, mod_aliases, cadenas_mod, nombre, de_archivo, de_linea, salida, vistos)
        return salida

    # Miembro de clase (Clase.metodo o Clase.propiedad):
    clase_duena = contenedor.split(".")[-1] if contenedor else ""

    def clase_hereda_de_duena(ruta, cls_node):
        if not clase_duena:
            return False
        info = imports_mapa.get(ruta, {})
        nombres_duena = {clase_duena} if ruta == de_archivo else set()
        for local, (dest, remoto, _) in info.get("simbolos", {}).items():
            ar, sr = seguir_reexport(dest, remoto, imports_mapa, decls_mapa)
            if ar == de_archivo and sr == clase_duena:
                nombres_duena.add(local)
        for base in cls_node.bases:
            if isinstance(base, ast.Name) and base.id in nombres_duena:
                return True
            if isinstance(base, ast.Attribute) and base.attr == clase_duena:
                return True
        return False

    for ruta, (hoja, lineas) in hojas.items():
        def anotar(numero, es_def):
            clave = (ruta, numero)
            if clave in vistos:
                return
            vistos.add(clave)
            salida.append({
                "archivo": ruta, "linea": numero, "texto": linea(lineas, numero),
                "esDefinicion": es_def and ruta == de_archivo and numero == de_linea,
            })

        def recorrer_miembro(nodo, clase_actual, es_clase_compatible):
            if isinstance(nodo, ast.ClassDef):
                es_ella = (ruta == de_archivo and nodo.name == clase_duena) or clase_hereda_de_duena(ruta, nodo)
                for stmt in nodo.body:
                    recorrer_miembro(stmt, nodo.name, es_ella)
                return
            if isinstance(nodo, FUNCIONES):
                if nodo.name == nombre and ruta == de_archivo and nodo.lineno == de_linea:
                    anotar(nodo.lineno, True)
                elif nodo.name == nombre and clase_actual is not None and es_clase_compatible and ruta != de_archivo:
                    anotar(nodo.lineno, False)
                for stmt in nodo.body:
                    recorrer_miembro(stmt, clase_actual, es_clase_compatible)
                return
            if isinstance(nodo, ast.Attribute) and nodo.attr == nombre:
                # Excluir self.metodo / cls.metodo dentro de una clase distinta que no hereda de clase_duena.
                if (
                    isinstance(nodo.value, ast.Name)
                    and nodo.value.id in ("self", "cls")
                    and clase_actual is not None
                    and not es_clase_compatible
                ):
                    return
                anotar(getattr(nodo, "end_lineno", None) or nodo.lineno, False)
            for hijo in ast.iter_child_nodes(nodo):
                recorrer_miembro(hijo, clase_actual, es_clase_compatible)

        recorrer_miembro(hoja, None, True)
    return salida


def resolver_import(raiz, archivos, ruta, simbolo):
    mod_a_arch, arch_a_paquete = construir_indice_modulos(raiz, archivos)
    hojas = {}
    imports_mapa = {}
    decls_mapa = {}
    for r in archivos:
        hoja, _, _ = parsear(r)
        if hoja is None:
            continue
        hojas[r] = hoja
        decls_mapa[r] = top_level_decls(hoja)
        imports_mapa[r] = extraer_imports(r, hoja, mod_a_arch, arch_a_paquete)

    info = imports_mapa.get(ruta)
    if not info:
        return None

    # Caso 1: simbolo simple importado (from pkg.mod import fn as aux -> simbolo = "aux")
    if simbolo in info["simbolos"]:
        dest, remoto, _ = info["simbolos"][simbolo]
        arch_real, sim_real = seguir_reexport(dest, remoto, imports_mapa, decls_mapa)
        return {"archivo": arch_real, "simbolo": sim_real}

    # Caso 2: acceso con punto (m.fn o pkg.mod.fn o AliasClase.metodo)
    if "." in simbolo:
        cabeza, resto = simbolo.split(".", 1)
        if cabeza in info["modulos"]:
            dest, _ = info["modulos"][cabeza]
            primero = resto.split(".", 1)[0]
            arch_real, sim_real = seguir_reexport(dest, primero, imports_mapa, decls_mapa)
            sim_final = sim_real + (resto[len(primero):])
            return {"archivo": arch_real, "simbolo": sim_final}
        if cabeza in info["simbolos"]:
            dest, remoto, _ = info["simbolos"][cabeza]
            arch_real, sim_real = seguir_reexport(dest, remoto, imports_mapa, decls_mapa)
            return {"archivo": arch_real, "simbolo": sim_real + "." + resto}
        for cad, dest, _ in info["cadenas"]:
            if simbolo.startswith(cad + "."):
                resto_cad = simbolo[len(cad) + 1:]
                primero = resto_cad.split(".", 1)[0]
                arch_real, sim_real = seguir_reexport(dest, primero, imports_mapa, decls_mapa)
                return {"archivo": arch_real, "simbolo": sim_real + resto_cad[len(primero):]}

    # Caso 3: from mod import *
    for dest, _ in info["estrellas"]:
        primero = simbolo.split(".", 1)[0]
        arch_real, sim_real = seguir_reexport(dest, primero, imports_mapa, decls_mapa)
        if sim_real in decls_mapa.get(arch_real, set()):
            return {"archivo": arch_real, "simbolo": sim_real + simbolo[len(primero):]}

    return None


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


for linea_in in sys.stdin:
    linea_in = linea_in.strip()
    if not linea_in:
        continue
    p = json.loads(linea_in)
    op = p["op"]
    if op == "declaraciones":
        datos = declaraciones(p["archivos"], p["parecidoA"])
    elif op == "usos":
        datos = usos(p["raiz"], p["proyecto"], p["nombre"], p["miembro"], p["contenedor"], p["archivo"], p["linea"])
    elif op == "resolver_import":
        datos = resolver_import(p["raiz"], p["proyecto"], p["ruta"], p["simbolo"])
    else:
        datos = errores(p["aMirar"])
    sys.stdout.write(json.dumps({"datos": datos}) + "\n")
    sys.stdout.flush()
`;

/** Guion rapido de una sola pasada para `leer_archivo(esquema: true)` en archivos .py/.pyi. */
const GUION_ESQUEMA = String.raw`
import ast, json, sys, warnings

warnings.simplefilter("ignore")
TIPO = getattr(ast, "TypeAlias", None)
COMPUESTAS = tuple(getattr(ast, n) for n in ("If", "Try", "TryStar", "With", "AsyncWith", "For", "AsyncFor", "While") if hasattr(ast, n))
FUNCIONES = (ast.FunctionDef, ast.AsyncFunctionDef)

ruta = sys.stdin.read()
try:
    with open(ruta, "rb") as f:
        datos = f.read()
except OSError as e:
    sys.stdout.write(json.dumps({"fallo": str(e)}))
    sys.exit(0)

texto = datos.decode("utf-8-sig", "replace")
lineas = texto.replace("\r\n", "\n").replace("\r", "\n").split("\n")

try:
    hoja = ast.parse(datos, ruta)
except (SyntaxError, ValueError, RecursionError, MemoryError) as err:
    linea_err = getattr(err, "lineno", 0) or 0
    msg = getattr(err, "msg", None) or str(err)
    sys.stdout.write(json.dumps({"syntaxError": {"linea": linea_err, "codigo": type(err).__name__, "texto": str(msg)}}))
    sys.exit(0)

filas = []

def cab(num):
    return lineas[num - 1].strip()[:140] if 0 < num <= len(lineas) else ""

def nombres_de(obj):
    if isinstance(obj, ast.Name):
        return [obj.id]
    if isinstance(obj, (ast.Tuple, ast.List)):
        return [n for e in obj.elts for n in nombres_de(e)]
    return []

def cuerpos(nodo):
    for campo in ("body", "orelse", "finalbody"):
        yield getattr(nodo, campo, None) or []
    for manejador in getattr(nodo, "handlers", None) or []:
        yield manejador.body

def visitar(cuerpo, nivel, donde):
    for nodo in cuerpo:
        if isinstance(nodo, ast.ClassDef):
            decs = nodo.decorator_list or []
            desde = min([nodo.lineno] + [d.lineno for d in decs])
            hasta = getattr(nodo, "end_lineno", None) or nodo.lineno
            filas.append({"desde": desde, "hasta": hasta, "nivel": nivel, "texto": cab(nodo.lineno)})
            visitar(nodo.body, nivel + 1, "clase")
        elif isinstance(nodo, FUNCIONES):
            decs = nodo.decorator_list or []
            desde = min([nodo.lineno] + [d.lineno for d in decs])
            hasta = getattr(nodo, "end_lineno", None) or nodo.lineno
            filas.append({"desde": desde, "hasta": hasta, "nivel": nivel, "texto": cab(nodo.lineno)})
        elif isinstance(nodo, (ast.Assign, ast.AnnAssign)) and donde != "funcion":
            objetivos = nodo.targets if isinstance(nodo, ast.Assign) else [nodo.target]
            # Constantes en MAYUSCULAS a nivel de modulo/clase, o anotadas de clase
            nombres = [n for o in objetivos for n in nombres_de(o)]
            if any(n.isupper() and len(n) >= 2 for n in nombres) or (donde == "clase" and isinstance(nodo, ast.AnnAssign)):
                hasta = getattr(nodo, "end_lineno", None) or nodo.lineno
                filas.append({"desde": nodo.lineno, "hasta": hasta, "nivel": nivel, "texto": cab(nodo.lineno)})
        elif TIPO is not None and isinstance(nodo, TIPO) and donde != "funcion":
            hasta = getattr(nodo, "end_lineno", None) or nodo.lineno
            filas.append({"desde": nodo.lineno, "hasta": hasta, "nivel": nivel, "texto": cab(nodo.lineno)})
        elif isinstance(nodo, COMPUESTAS) and donde != "funcion":
            for hijo in cuerpos(nodo):
                visitar(hijo, nivel, donde)

visitar(hoja.body, 0, "modulo")
sys.stdout.write(json.dumps({"filas": filas}))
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

function entornoMinimoPython(): NodeJS.ProcessEnv {
  return process.platform === "win32" ? { SYSTEMROOT: process.env["SYSTEMROOT"] ?? "C:\\Windows" } : {};
}

export interface FilaEsquemaPython {
  desde: number;
  hasta: number;
  nivel: number;
  texto: string;
}

export type ResultadoEsquemaPython =
  | { filas: FilaEsquemaPython[] }
  | { syntaxError: { linea: number; codigo: string; texto: string } }
  | null;

/**
 * Extrae el esquema real de un archivo `.py`/`.pyi` usando `ast.parse` en un
 * interprete aislado (`-I -S -B`). Devuelve `null` si no hay Python o fallo el
 * proceso (el llamante cae al esquema por regex).
 */
export function esquemaPythonAst(rutaAbsoluta: string, opciones: OpcionesPython = {}): ResultadoEsquemaPython {
  const interprete = opciones.python === undefined ? buscarPython() : opciones.python;
  if (interprete === null) return null;
  const hecho = spawnSync(interprete, ["-I", "-S", "-B", "-X", "utf8", "-c", GUION_ESQUEMA], {
    cwd: AQUI,
    env: entornoMinimoPython(),
    input: rutaAbsoluta,
    timeout: opciones.plazoMs ?? PLAZO_ESQUEMA_MS,
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (hecho.error || hecho.status !== 0) return null;
  try {
    const resp = JSON.parse(hecho.stdout.toString("utf8")) as {
      filas?: FilaEsquemaPython[];
      syntaxError?: { linea: number; codigo: string; texto: string };
    };
    if (Array.isArray(resp.filas)) return { filas: resp.filas };
    if (resp.syntaxError) return { syntaxError: resp.syntaxError };
    return null;
  } catch {
    return null;
  }
}

interface Pendiente {
  listo: (datos: unknown) => void;
  fallo: (error: Error) => void;
  reloj: ReturnType<typeof setTimeout>;
  corte?: AbortSignal;
  alCortar?: () => void;
}

/**
 * Procesos worker de Python vivos ahora mismo. Si la CLI o la app salen por
 * Ctrl+C (`process.exit(130)`) o cierre normal con un worker tibio en reposo,
 * el `exit` los mata para no dejar `python.exe` huerfanos ni bloquear `rm(dir)`.
 */
const vivosPython = new Set<ChildProcess>();
process.on("exit", () => {
  for (const hijo of vivosPython) {
    try {
      hijo.kill("SIGKILL");
    } catch {
      // ya muerto
    }
  }
  vivosPython.clear();
});

function soltarDelBucle(hijo: ChildProcess): void {
  hijo.unref();
  (hijo.stdin as { unref?: () => void } | null)?.unref?.();
  (hijo.stdout as { unref?: () => void } | null)?.unref?.();
  (hijo.stderr as { unref?: () => void } | null)?.unref?.();
}

function sujetarAlBucle(hijo: ChildProcess): void {
  hijo.ref();
  (hijo.stdin as { ref?: () => void } | null)?.ref?.();
  (hijo.stdout as { ref?: () => void } | null)?.ref?.();
  (hijo.stderr as { ref?: () => void } | null)?.ref?.();
}

export class VisionPython implements Lenguaje {
  readonly nombre = "Python";
  readonly extensiones: ReadonlySet<string> = new Set([".py", ".pyi"]);
  readonly referenciasPorNombre = true;
  readonly loQueNoVe =
    "En Python solo se ven los errores de sintaxis, y lo que el compilador rechaza sin correr (un `return` fuera " +
    "de una funcion): un nombre mal escrito o un tipo que no casa salen al correrlo.";

  private readonly raiz: string;
  private hijo: ChildProcess | null = null;
  private interprete: string | null | undefined;
  private readonly plazoMs: number;
  private readonly reposoMs: number;
  private pendiente: Pendiente | null = null;
  private acumulado = "";
  private erroresStderr: Buffer[] = [];
  private reposo: ReturnType<typeof setTimeout> | null = null;

  constructor(raiz = "", opciones: OpcionesPython = {}) {
    this.raiz = raiz.split(path.sep).join("/");
    this.plazoMs = opciones.plazoMs ?? PLAZO_MS;
    this.reposoMs = opciones.reposoMs ?? REPOSO_MS;
    this.interprete = opciones.python;
  }

  get abierta(): boolean {
    return this.hijo !== null;
  }

  cerrar(): void {
    if (this.reposo !== null) {
      clearTimeout(this.reposo);
      this.reposo = null;
    }
    const hijo = this.hijo;
    this.hijo = null;
    this.acumulado = "";
    this.erroresStderr = [];
    if (hijo !== null) {
      vivosPython.delete(hijo);
      hijo.kill("SIGKILL");
    }
  }

  declaraciones(archivos: string[], parecidoA: string | null, corte?: AbortSignal): Promise<Leidas> {
    return this.correr({ op: "declaraciones", archivos, parecidoA }, corte);
  }

  usos(declaracion: Declaracion, proyecto: string[], corte?: AbortSignal): Promise<Uso[]> {
    const miembro = declaracion.clase === "metodo" || declaracion.clase === "propiedad";
    return this.correr(
      {
        op: "usos",
        raiz: this.raiz,
        proyecto,
        nombre: declaracion.nombre,
        miembro,
        contenedor: declaracion.contenedor,
        archivo: declaracion.archivo,
        linea: declaracion.pos,
      },
      corte,
    );
  }

  errores(aMirar: string[], _proyecto: string[], corte?: AbortSignal): Promise<Fallo[]> {
    return this.correr({ op: "errores", aMirar }, corte);
  }

  resolverImport(ruta: string, simbolo: string, proyecto: string[], corte?: AbortSignal): Promise<ImportResuelto | null> {
    return this.correr({ op: "resolver_import", raiz: this.raiz, proyecto, ruta, simbolo }, corte);
  }

  private programarReposo(): void {
    if (this.reposo !== null) clearTimeout(this.reposo);
    // Mientras esta en reposo no sujeta el bucle de eventos de Node: asi la CLI no cuelga 60 s al terminar.
    if (this.hijo !== null) soltarDelBucle(this.hijo);
    if (!Number.isFinite(this.reposoMs) || this.reposoMs <= 0) return;
    this.reposo = setTimeout(() => {
      if (this.pendiente === null) this.cerrar();
    }, this.reposoMs);
    this.reposo.unref?.();
  }

  private arrancar(python: string): ChildProcess {
    const hijo = spawn(python, ["-I", "-S", "-B", "-X", "utf8", "-u", "-c", GUION], {
      cwd: AQUI,
      // Python en Windows no arranca sin SYSTEMROOT; lo demas sobra, y entre lo demas estan las claves.
      env: entornoMinimoPython(),
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    vivosPython.add(hijo);
    this.hijo = hijo;
    this.acumulado = "";
    this.erroresStderr = [];

    const resolverPendiente = (accion: (p: Pendiente) => void): void => {
      const p = this.pendiente;
      if (p === null) return;
      this.pendiente = null;
      clearTimeout(p.reloj);
      if (p.corte !== undefined && p.alCortar !== undefined) {
        p.corte.removeEventListener("abort", p.alCortar);
      }
      accion(p);
    };

    hijo.stdout!.on("data", (trozo: Buffer) => {
      if (this.hijo !== hijo) return;
      this.acumulado += trozo.toString("utf8");
      if (Buffer.byteLength(this.acumulado, "utf8") > TOPE_SALIDA) {
        this.cerrar();
        resolverPendiente((p) =>
          p.fallo(new FalloDeVision("la respuesta de Python no cabe: acota con `ruta`, o usa `buscar`.")),
        );
        return;
      }
      const salto = this.acumulado.indexOf("\n");
      if (salto === -1) return;
      const lineaRespuesta = this.acumulado.slice(0, salto);
      this.acumulado = this.acumulado.slice(salto + 1);
      let respuesta: { datos?: unknown; fallo?: string } | null = null;
      try {
        respuesta = JSON.parse(lineaRespuesta) as { datos?: unknown; fallo?: string };
      } catch {
        respuesta = null;
      }
      if (respuesta !== null && respuesta.datos !== undefined) {
        this.programarReposo();
        resolverPendiente((p) => p.listo(respuesta!.datos));
      } else {
        const falloMsg = respuesta?.fallo ?? "respuesta invalida de Python";
        this.cerrar();
        resolverPendiente((p) =>
          p.fallo(new FalloDeVision(`Python (${python}): ${falloMsg}. ${PARA_LOS_PY}`)),
        );
      }
    });

    hijo.stderr!.on("data", (trozo: Buffer) => {
      if (this.hijo === hijo && this.erroresStderr.length < 16) this.erroresStderr.push(trozo);
    });
    hijo.stdin!.on("error", () => undefined);
    hijo.on("error", (error) => {
      vivosPython.delete(hijo);
      if (this.hijo === hijo) this.cerrar();
      resolverPendiente((p) =>
        p.fallo(new FalloDeVision(`no pude arrancar Python (${python}): ${error.message}. ${PARA_LOS_PY}`)),
      );
    });
    hijo.on("close", (codigo) => {
      vivosPython.delete(hijo);
      const stderrTexto = this.hijo === hijo ? Buffer.concat(this.erroresStderr).toString("utf8") : "";
      const resto = this.hijo === hijo ? this.acumulado.trim() : "";
      if (this.hijo === hijo) this.cerrar();
      if (this.pendiente === null) return;
      let falloJson: string | undefined;
      if (resto) {
        try {
          const parsed = JSON.parse(resto) as { fallo?: string };
          falloJson = parsed.fallo;
        } catch {
          // ignorar
        }
      }
      const dijo = falloJson ?? stderrTexto.trim().split(/\r?\n/).pop() ?? "";
      resolverPendiente((p) =>
        p.fallo(
          new FalloDeVision(
            `Python (${python}) no contesto (codigo ${codigo}): ${dijo.slice(0, 300) || "sin decir por que"}. ${PARA_LOS_PY}`,
          ),
        ),
      );
    });

    return hijo;
  }

  private correr<T>(peticion: Record<string, unknown>, corte?: AbortSignal): Promise<T> {
    if (corte?.aborted) return Promise.reject(new Error("Interrumpido por el usuario."));
    if (this.interprete === undefined) this.interprete = buscarPython();
    const python = this.interprete;
    if (python === null) {
      return Promise.reject(
        new FalloDeVision(`no hay Python en esta maquina (ni \`python\` ni \`python3\` en el PATH). ${PARA_LOS_PY}`),
      );
    }

    if (this.reposo !== null) {
      clearTimeout(this.reposo);
      this.reposo = null;
    }

    const hijo = this.hijo ?? this.arrancar(python);
    // Mientras hay una peticion en vuelo, el proceso y sus pipes mantienen vivo el bucle de eventos.
    sujetarAlBucle(hijo);

    return new Promise<T>((listo, fallo) => {
      const cancelar = (error: Error): void => {
        if (this.pendiente === null) return;
        const p = this.pendiente;
        this.pendiente = null;
        clearTimeout(p.reloj);
        if (p.corte !== undefined && p.alCortar !== undefined) {
          p.corte.removeEventListener("abort", p.alCortar);
        }
        this.cerrar();
        fallo(error);
      };
      const alCortar = (): void => cancelar(new Error("Interrumpido por el usuario."));
      const reloj = setTimeout(() => {
        cancelar(
          new FalloDeVision(
            `analizar el proyecto paso de ${Math.round(this.plazoMs / 1000)} s y se corto. Usa \`buscar\`, que no necesita analizarlo.`,
          ),
        );
      }, this.plazoMs);
      corte?.addEventListener("abort", alCortar, { once: true });

      this.pendiente = {
        listo: (datos) => listo(datos as T),
        fallo,
        reloj,
        corte,
        alCortar,
      };
      hijo.stdin!.write(`${JSON.stringify(peticion)}\n`);
    });
  }
}
