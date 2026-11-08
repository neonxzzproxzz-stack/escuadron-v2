/**
 * La jaula de Python: media caja para el codigo que el modelo acaba de escribir.
 *
 * Node trae su propia jaula (`--permission`, ver `banderasDeCaja`). **Python no
 * tiene equivalente**: no existe una bandera del interprete que limite el disco.
 * Lo unico que hay, sin ser administrador y en cualquier sistema, es un audit
 * hook (PEP 578) inyectado por `PYTHONPATH` + `sitecustomize.py`, que `site`
 * importa ANTES del codigo del usuario.
 *
 * [medido, 13-09-2026, sonda contra Python 3.12.5 en Windows]
 *
 *   escribir dentro         -> bien (codigo 0)
 *   escribir fuera          -> PermissionError, y el archivo NO aparece
 *   os.open crudo fuera     -> PermissionError (audita tambien el bajo nivel)
 *   subprocess (el nieto)   -> PermissionError
 *   python -S               -> el hook NO carga: la bandera se rechaza
 *
 * **Y lo que NO es, dicho antes de que nadie se confie: esto para ACCIDENTES,
 * no es un muro.** El hook corre dentro del mismo interprete que el codigo del
 * modelo, asi que codigo dirigido lo salta (`ctypes` llama al sistema por
 * debajo). La jaula de Node la sujeta el runtime y esta no: son distintas, y se
 * dicen distintas. Contener a un adversario sigue pidiendo aislamiento del
 * sistema operativo.
 *
 * Y no tapa el `sitecustomize.py` del proyecto: despues de instalar el hook
 * carga el siguiente que haya en la ruta. [medido] Sin eso el del usuario
 * dejaba de cargarse en silencio, porque `site` solo importa el primero.
 *
 * Por que va embebido como texto y no como un `.py` del paquete: `tsc` solo
 * traduce `.ts`, asi que un archivo suelto no llegaria a `dist/` sin inventar un
 * paso de copia en el build y otra entrada en `files`. Embebido viaja solo.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** La variable por la que el guard sabe cual es la raiz. La pone `correr`. */
export const VARIABLE_RAIZ = "ESCUADRON_CAJA_RAIZ";

/**
 * La marca que el guard pone en sus errores.
 *
 * Existe para que `correr` reconozca "esto lo paro la jaula" sin adivinar por el
 * texto de un `PermissionError` cualquiera, que tambien lo lanza un archivo sin
 * permisos del sistema.
 */
export const MARCA = "ESCUADRON-CAJA:";

/**
 * Banderas del interprete que APAGAN el guard, y por eso no se le dejan pasar al
 * modelo. Es el equivalente exacto de las `--allow-*` de node.
 *
 *   -S  no importa `site`, asi que `sitecustomize` no carga: sin hook
 *   -E  ignora las variables de entorno, y con ellas nuestro PYTHONPATH
 *   -I  aislado: implica las dos anteriores
 *
 * En minuscula NO estan a proposito: `-s` (sin el site del usuario) no apaga
 * nada nuestro y es legitimo.
 */
const LETRAS_QUE_APAGAN = ["S", "E", "I"];

/**
 * La bandera que apaga la jaula, si el modelo metio alguna.
 *
 * Se miran las letras y no la palabra entera porque Python admite juntarlas:
 * `python -Sc "..."` es `-S` y `-c`. Y se deja de mirar en cuanto aparece `-c` o
 * `-m`: a partir de ahi los argumentos son del programa, no del interprete.
 */
export function banderaQueApaga(args: string[]): string | null {
  for (const arg of args) {
    if (!arg.startsWith("-") || arg === "-" || arg === "--") return null;
    if (arg.startsWith("--")) continue;
    for (const letra of arg.slice(1)) {
      if (LETRAS_QUE_APAGAN.includes(letra)) return arg;
      // `-c` y `-m` abren el codigo del programa: lo que viene detras ya no son
      // banderas del interprete. `-W` y `-X` se comen el resto del token como
      // valor suyo, y hay que saltarlo o se rechaza de mas: [medido, prueba en
      // rojo] `-Wignore::ImportWarning` lleva una `I` MAYUSCULA dentro, y la
      // version que miraba el token entero lo tomaba por un `-I`.
      if (letra === "c" || letra === "m") return null;
      if (letra === "W" || letra === "X") break;
    }
  }
  return null;
}

/**
 * El guard, en Python. Se escribe tal cual a un `sitecustomize.py`.
 *
 * Se lee de todo y se escribe solo dentro, igual que en la jaula de Node y por
 * lo mismo: cerrar la lectura rompe lo normal (un guion carga sus modulos, el
 * propio interprete lee de su instalacion) y el dano medido era escribir.
 */
const FUENTE = `"""Media caja de escuadron. Generado: no se edita a mano."""
import os
import sys

RAIZ = os.environ.get("${VARIABLE_RAIZ}")
if RAIZ:
    # La carpeta de trabajo y, detras, las que la persona dejo tocar (separadas
    # como en el PATH): dentro de cualquiera se escribe.
    RAICES = [os.path.realpath(r) for r in RAIZ.split(os.pathsep) if r]
    RAIZ = RAICES[0]
    MARCA = "${MARCA}"

    def _dentro(p):
        if p is None:
            return True
        try:
            rp = os.path.realpath(os.fspath(p))
        except Exception:
            return False
        return any(rp == r or rp.startswith(r + os.sep) for r in RAICES)

    def _hook(event, args):
        if event == "open":
            path, mode, flags = args
            escribe = False
            if flags is not None:
                escribe = bool(flags & (os.O_WRONLY | os.O_RDWR | os.O_APPEND | os.O_CREAT | os.O_TRUNC))
            elif mode is not None:
                escribe = any(c in mode for c in "wax+")
            if escribe and not _dentro(path):
                raise PermissionError("%s escribir fuera de %s no permitido: %r" % (MARCA, RAIZ, path))
        elif event in ("os.rename", "os.replace", "os.link", "os.symlink"):
            for p in args:
                if isinstance(p, (str, bytes, os.PathLike)) and not _dentro(p):
                    raise PermissionError("%s %s fuera de %s no permitido: %r" % (MARCA, event, RAIZ, p))
        elif event in ("os.remove", "os.unlink", "os.mkdir", "os.rmdir",
                       "os.truncate", "os.chmod", "os.chown"):
            if args and isinstance(args[0], (str, bytes, os.PathLike)) and not _dentro(args[0]):
                raise PermissionError("%s %s fuera de %s no permitido: %r" % (MARCA, event, RAIZ, args[0]))
        elif (event.startswith("subprocess.") or event.startswith("os.exec")
              or event.startswith("os.spawn") or event.startswith("os.posix_spawn")
              or event in ("os.system", "os.fork", "os.forkpty", "os.startfile", "pty.spawn")):
            raise PermissionError("%s lanzar otros programas no permitido (%s)" % (MARCA, event))

    sys.addaudithook(_hook)

# Nuestro guard va DELANTE en el PYTHONPATH para que gane, y site solo importa
# el PRIMER sitecustomize que encuentra: sin esto, el del proyecto o el del
# usuario dejaba de cargarse y nadie se enteraba, que es la peor forma de
# romper algo. [medido, 13-09-2026, prueba vista en rojo]
#
# Se carga DESPUES de instalar el hook a proposito: asi lo que traiga queda
# dentro de la caja tambien. Un sitecustomize puede venir de un repo ajeno, y
# para -c la carpeta actual esta en sys.path.
try:
    import importlib.util
    from importlib.machinery import PathFinder

    _mio = os.path.dirname(os.path.realpath(__file__))
    for _entrada in list(sys.path):
        try:
            _dir = _entrada if _entrada else os.getcwd()
            if os.path.realpath(_dir) == _mio:
                continue
            _spec = PathFinder.find_spec("sitecustomize", [_dir])
        except Exception:
            continue
        if _spec is not None and _spec.loader is not None:
            _suyo = importlib.util.module_from_spec(_spec)
            _spec.loader.exec_module(_suyo)
            break
except Exception:
    # Que el suyo falle no puede tumbar el comando ni ensuciar la salida: lo que
    # se imprime aqui viaja al modelo y se leeria como "el comando fallo", que es
    # un paso perdido por una configuracion que no tiene que ver con la tarea.
    # [medido, prueba vista en rojo] Sin esto, site escribe en stderr
    # "Error in sitecustomize; set PYTHONVERBOSE for traceback: RuntimeError...".
    # La caja aguanta igual: el hook se instala ANTES de cargar el suyo.
    pass
`;

/**
 * La carpeta con el `sitecustomize.py`, creada una vez por proceso.
 *
 * En un temporal y no en la carpeta de trabajo: lo que el agente toca es de otra
 * persona, y dejarle un archivo generado dentro lo veria `listar`, ensuciaria
 * `buscar` y acabaria en un commit suyo.
 */
let carpeta: string | null = null;
let fallo = false;

export function carpetaDeJaula(): string | null {
  if (carpeta) return carpeta;
  if (fallo) return null;
  try {
    const nueva = mkdtempSync(path.join(tmpdir(), "escuadron-jaula-"));
    writeFileSync(path.join(nueva, "sitecustomize.py"), FUENTE, "utf8");
    carpeta = nueva;
    return carpeta;
  } catch {
    // Un temporal que no se puede escribir no tumba el comando: se corre sin
    // jaula y `correr` lo DICE, igual que hace Node por debajo de v22.13. Un
    // usuario sin caja y sin saberlo es lo peor de los dos mundos.
    fallo = true;
    return null;
  }
}

process.on("exit", () => {
  if (carpeta) rmSync(carpeta, { recursive: true, force: true });
});

/**
 * El entorno con el que se lanza un `python` del modelo, o null si no hay jaula.
 *
 * El PYTHONPATH nuestro va DELANTE: tiene que ganar. El del usuario se conserva
 * detras, porque un proyecto que lo necesita para importar lo suyo dejaria de
 * funcionar si se lo pisamos.
 */
export function entornoDeJaula(
  raiz: string,
  entorno: NodeJS.ProcessEnv,
  /** Las de fuera que la persona dejo tocar (`Caja.carpetasPermitidas`): tambien se escribe en ellas. */
  otras: string[] = [],
): NodeJS.ProcessEnv | null {
  const guard = carpetaDeJaula();
  if (!guard) return null;
  const suyo = entorno["PYTHONPATH"];
  return {
    ...entorno,
    PYTHONPATH: suyo ? `${guard}${path.delimiter}${suyo}` : guard,
    [VARIABLE_RAIZ]: [raiz, ...otras].join(path.delimiter),
  };
}
