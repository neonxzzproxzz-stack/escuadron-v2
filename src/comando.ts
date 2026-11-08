/**
 * Resolver un programa sin shell, y recortar su salida. La linea la lee
 * `src/shell.ts`, que heredo de aqui lo que costo el v1: las comillas no viajan
 * pegadas al argumento y la barra de una ruta de Windows no se come.
 */

import { accessSync, constants, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** `"C:/x/Python.exe"` -> `python`. La cuenta se hace en un solo sitio. */
export function nombreDelPrograma(primeraParte: string): string {
  return path
    .basename(primeraParte.replace(/^"|"$/g, ""))
    .toLowerCase()
    .replace(/\.(exe|cmd|bat)$/, "");
}

/**
 * Deja la CABEZA y la COLA, nunca solo la cabeza.
 *
 * Un traceback esta al final de la salida, y cortar con `salida.slice(0, tope)`
 * se lo lleva entero. [medido en el v1] un guion que imprime 400 lineas y luego
 * revienta devolvia 6.043 caracteres de log y ni la palabra `Traceback`. Para
 * un agente de codigo eso es tirar justo la pieza por la que se ejecuta el
 * programa.
 *
 * Dos tercios para la cola porque ahi esta la causa; el tercio de cabeza se
 * queda porque cuando el fallo es al arrancar (un import que no va) el error
 * sale al principio y no hay cola que valga.
 */
export function recortarPorElMedio(salida: string, tope: number, dondeVerLoQuitado?: string): string {
  if (salida.length <= tope) return salida;
  const cola = Math.floor((tope * 2) / 3);
  const cabeza = tope - cola;
  const quitados = salida.length - tope;
  // Antes decia «mandala a un archivo (`> salida.txt 2>&1`)», que dejaba logs en el
  // proyecto de la persona. Desde el paso A (07-11) la entera ya esta en un archivo
  // de fuera, y se dice cual (`src/salidas.ts`). La frase entera la da quien recorta
  // (`dondeVerLoRecortado`): si el archivo se paro o quedo a medias, no esta «entera».
  return (
    salida.slice(0, cabeza) +
    `\n... (${quitados} caracteres recortados del medio; se conservan el ` +
    `principio y el final, que es donde cae el error` +
    `${dondeVerLoQuitado ? `. ${dondeVerLoQuitado}` : ""}) ...\n` +
    salida.slice(-cola)
  );
}

/**
 * Donde esta ese ejecutable de verdad, o null.
 *
 * Hace falta porque `correr` NUNCA usa un shell de verdad (ver `Caja.correr`),
 * y sin el hay que resolver el PATH a mano. En Windows ademas hay que probar las
 * extensiones de PATHEXT: `python` en disco es `python.exe`.
 */
export function resolverEjecutable(
  nombre: string,
  carpetasExtra: string[] = [],
  base = process.cwd(),
): string | null {
  const extensiones =
    process.platform === "win32"
      ? (process.env["PATHEXT"] ?? ".COM;.EXE;.BAT;.CMD").split(";").filter(Boolean)
      : [""];
  const esArchivo = (candidato: string): boolean => {
    try {
      return existsSync(candidato) && statSync(candidato).isFile();
    } catch {
      return false; /* una carpeta del PATH que ya no esta: se sigue */
    }
  };

  if (nombre.includes("/") || nombre.includes("\\")) {
    // Una ruta se busca desde donde se EJECUTA el comando, no desde donde se
    // lanzo este proceso. [medido, 12-09-2026] Se miraba con `existsSync(nombre)`
    // a secas, relativo a la carpeta de la CLI: `.venv/Scripts/python guion.py`
    // --LA forma de usar el entorno virtual en Windows-- contestaba "no esta
    // instalado". Y sin extension se prueban las de PATHEXT, como en el PATH.
    const directo = path.resolve(base, nombre);
    const conExtension = extensiones.filter(Boolean).map((e) => directo + e.toLowerCase());
    return [directo, ...conExtension].find(esArchivo) ?? null;
  }
  // Las carpetas que llegan van PRIMERO: son los `node_modules/.bin` del
  // proyecto donde se trabaja, y la herramienta del proyecto gana a la global.
  // Es lo que hace cualquier `npm run`, y sin ello el agente corria la version
  // equivocada -- o ninguna. [medido] Antes de esto, `tsc` y `vitest` estaban
  // instalados en `node_modules/.bin` y `correr` contestaba "no esta instalado
  // en esta maquina": de los 17 nombres permitidos, en un proyecto de Node
  // solo funcionaban `node` y `git`.
  const carpetas = [
    ...carpetasExtra,
    ...(process.env["PATH"] ?? "").split(path.delimiter).filter(Boolean),
  ];

  // Al buscar por nombre, un archivo sin permiso de ejecucion no es un
  // programa: el shell lo salta y sigue por el PATH, y aqui igual. [medido, CI
  // del 17-09-2026, Linux con Node 22.13 y 24] sin esto se elegia, y `spawn`
  // fallaria con EACCES aunque el bueno estuviera mas adelante. En
  // Windows `X_OK` se porta como `F_OK`, asi que ahi no cambia nada. Una RUTA
  // (arriba) no pasa por esto: ahi no hay otro que buscar, y un EACCES es la
  // respuesta verdadera.
  const ejecutable = (candidato: string): boolean => {
    try {
      accessSync(candidato, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  };

  for (const carpeta of carpetas) {
    for (const extension of extensiones) {
      const candidato = path.join(carpeta, nombre + extension.toLowerCase());
      if (esArchivo(candidato) && ejecutable(candidato)) return candidato;
    }
  }
  return null;
}

/** Los de `PERMITIDOS` (`caja.ts`) que en Windows no trae el sistema sino Git, en `usr\bin`. */
const PROGRAMAS_DE_UNIX = new Set(["ls", "dir", "cat", "which", "grep", "head", "tail", "wc", "sort", "uniq"]);

/**
 * Donde buscar ese programa antes que en el PATH, para `resolverEjecutable`.
 *
 * El instalador de Git pone en el PATH `cmd`, no `usr\bin`. [medido, 01-11, en el
 * equipo del usuario] Con la app lanzada desde PowerShell, `grep`, `wc` y `ls` salian
 * "no esta instalado" y el modelo daba la vuelta con Python, mientras el esquema se
 * los prometia. Desde Git Bash y en el CI de Windows `usr\bin` si esta en el PATH: por
 * eso ninguna prueba lo vio. Va DELANTE del PATH por `sort`: el de `System32` gana si
 * no, y no entiende `-n`. El `git` sale del PATH y de nada del proyecto.
 */
export function carpetasDeProgramasDeUnix(nombre: string): string[] {
  if (process.platform !== "win32" || !PROGRAMAS_DE_UNIX.has(nombre)) return [];
  const git = resolverEjecutable("git");
  if (!git) return [];
  // `Git\cmd\git.exe`, `Git\bin\git.exe` o `Git\mingw64\bin\git.exe`.
  let carpeta = path.dirname(git);
  for (let subidas = 0; subidas < 3; subidas++) {
    const usr = path.join(carpeta, "usr", "bin");
    if (existsSync(path.join(usr, `${nombre}.exe`))) return [usr];
    carpeta = path.dirname(carpeta);
  }
  return [];
}

/**
 * Los argumentos de un programa de Windows con `/dev/null` cambiado por `NUL`, como
 * los pasa Git Bash. [visto, 02-11, la prueba corta en el Windows del usuario] El
 * modelo escribe `curl -o /dev/null` por costumbre, y `curl.exe` lo tomaba por el
 * archivo `\dev\null`: exit 23. La redireccion (`> /dev/null`) ya la entiende el
 * shell (`src/ejecutor.ts`); esto es el ARGUMENTO.
 *
 * Solo el argumento entero: `--output=/dev/null` o `/dev/nullx` no se tocan (Git
 * Bash si convierte el primero; aqui, lo justo para el caso visto). Y no a un
 * programa de MSYS (los de `Git\usr\bin`, con `msys-2.0.dll` al lado): ese
 * entiende `/dev/null`, y Git Bash tampoco se lo cambia.
 */
export function nuloDeWindows(args: string[], ejecutable: string, windows = process.platform === "win32"): string[] {
  if (!windows || existsSync(path.join(path.dirname(ejecutable), "msys-2.0.dll"))) return args;
  return args.map((a) => (a === "/dev/null" ? "NUL" : a));
}

/** Como se lanza un ejecutable: el programa, y lo que va antes de sus argumentos. */
export interface Lanzamiento {
  programa: string;
  previos: string[];
}

/**
 * Traduce lo que hay en disco a algo que `spawn` puede lanzar SIN shell.
 *
 * Un `.exe` se lanza tal cual. Un `.cmd`/`.bat` no se puede lanzar sin shell en
 * Windows, y meter un shell aqui abriria la puerta que `shell: false` cierra
 * (`node x.js && rm -rf ..`). Pero esos `.cmd` son SHIMS: detras hay un `.js`
 * que `node` puede lanzar directamente. Esta funcion lo encuentra.
 *
 * Devuelve null si no lo encuentra. Quien llama dice por que, en vez de
 * adivinar una ruta.
 */
export function comoLanzar(resuelto: string): Lanzamiento | null {
  if (!/\.(cmd|bat)$/i.test(resuelto)) return { programa: resuelto, previos: [] };
  const guion = guionDelShim(resuelto);
  return guion ? { programa: process.execPath, previos: [guion] } : null;
}

/**
 * El `.js` que hay detras de un shim, segun el `bin` del paquete que lo declara.
 *
 * Se lee del `package.json` y NO se parsea el `.cmd`, aunque la ruta tambien
 * este ahi dentro: el `.cmd` lo genera una plantilla que puede cambiar, y el
 * `bin` del manifiesto es el sitio donde npm dice oficialmente que esta.
 *
 * Dos disposiciones, y las dos hacen falta:
 *   node_modules/.bin/vitest.cmd  -> el paquete esta en `../vitest`
 *   C:\...\nodejs\npm.cmd         -> el paquete esta en `./node_modules/npm`
 */
function guionDelShim(shim: string): string | null {
  const nombre = path.basename(shim).replace(/\.(cmd|bat)$/i, "");
  const carpeta = path.dirname(shim);

  for (const paquetes of [path.dirname(carpeta), path.join(carpeta, "node_modules")]) {
    if (!existsSync(paquetes)) continue;
    // El atajo del caso normal: el paquete se llama como su ejecutable.
    const directo = declaradoEn(path.join(paquetes, nombre), nombre);
    if (directo) return directo;

    let entradas: string[];
    try {
      entradas = readdirSync(paquetes);
    } catch {
      continue;
    }
    for (const entrada of entradas) {
      if (entrada === ".bin") continue;
      // Un paquete con ambito (`@scope/x`) mete una carpeta mas por el medio.
      const candidatos = entrada.startsWith("@")
        ? (() => {
            try {
              return readdirSync(path.join(paquetes, entrada)).map((s) => path.join(entrada, s));
            } catch {
              return [];
            }
          })()
        : [entrada];
      for (const candidato of candidatos) {
        const encontrado = declaradoEn(path.join(paquetes, candidato), nombre);
        if (encontrado) return encontrado;
      }
    }
  }
  return null;
}

/** Si ese paquete declara `nombre` en su `bin`, la ruta absoluta del guion. */
function declaradoEn(paquete: string, nombre: string): string | null {
  const manifiesto = path.join(paquete, "package.json");
  if (!existsSync(manifiesto)) return null;
  let leido: { bin?: unknown; name?: unknown };
  try {
    leido = JSON.parse(readFileSync(manifiesto, "utf8")) as { bin?: unknown; name?: unknown };
  } catch {
    return null;               // un package.json roto no tumba el comando
  }

  let relativa: string | undefined;
  if (typeof leido.bin === "string") {
    // `"bin": "./cli.js"` es la forma corta, y significa "se llama como el
    // paquete". Hay que COMPROBARLO: sin esta condicion, la cadena valia para
    // cualquier nombre pedido. [medido] `tsc` se resolvia al ejecutable de
    // `nanoid`, que usa esta forma, y devolvia `Unknown argument --version`.
    const suyo = String(leido.name ?? "").split("/").pop();   // `@scope/x` -> `x`
    if (suyo === nombre) relativa = leido.bin;
  } else if (leido.bin && typeof leido.bin === "object") {
    relativa = (leido.bin as Record<string, string>)[nombre];
  }
  if (!relativa) return null;

  const guion = path.join(paquete, relativa);
  return existsSync(guion) ? guion : null;
}
