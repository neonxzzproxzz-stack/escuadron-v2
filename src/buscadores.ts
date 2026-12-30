/**
 * `rg` y `fd` en la lista blanca, sin las banderas con las que LANZAN otros
 * programas. Entraron porque el modelo los escribe por reflejo, como `jq`, y le
 * salia "no esta permitido" [usuario, 01-11]. Buscan y no escriben; pero un
 * programa que lanzan ellos no pasa por `Caja.preparar`, y se saltaria la lista
 * blanca por la puerta de al lado: `fd -x rm` es `rm` con otro nombre.
 *
 * **Que lanza cada uno**, sacado de su ayuda y no de memoria:
 *
 * - `rg` [ripgrep 14.1.0, `rg --help`, la del contenedor de la nube]: `--pre CMD`
 *   (un programa por cada archivo; `--pre=` vacio y `--no-pre` lo apagan, y valen),
 *   `-z`/`--search-zip` (`gzip`, `xz`, `bzip2`, `lz4`, `zstd`, `brotli` del PATH) y
 *   `--hostname-bin CMD` (el nombre del equipo para los enlaces; vacio es el de
 *   serie). Lo demas de la ayuda lee archivos (`-f`, `--ignore-file`) o solo da
 *   formato (`--hyperlink-format`): nada mas lanza procesos. Y su archivo de
 *   configuracion (`RIPGREP_CONFIG_PATH`, que el modelo puede poner con
 *   `NOMBRE=x rg`) mete banderas sin que se vean aqui: por eso la caja le pone
 *   SIEMPRE `--no-config` delante, como a `node` sus banderas.
 * - `fd` [10.2.0, su `doc/fd.1` y `src/cli.rs` leidos en GitHub; y 9.0.0, el
 *   `fdfind` de Ubuntu 24.04, con su `--help` y a mano]: `-x`/`--exec`,
 *   `-X`/`--exec-batch` y `-l`/`--list-details` (por dentro, `--exec-batch ls -l`).
 *   [medido, 9.0.0] `fd -Hx echo E` imprime `E ./a.ts`, `-l` lanza `ls`, `-ex`
 *   busca la extension «x» y `-- -x` el patron «-x». No lee banderas de ningun
 *   archivo: su configuracion es solo `fd/ignore`.
 *
 * Ninguno de los dos admite abreviar una bandera larga: `rg --pr=cat` es
 * "unrecognized flag" [medido, 14.1.0], y `fd --exe` "unexpected argument"
 * [medido, 9.0.0; en `cli.rs` de la 10.2.0, clap sin `infer_long_args`].
 *
 * **Las letras juntas se miran una a una**, como las de python (`banderaQueApaga`):
 * `-iz` lleva `-z` y `-Hx` lleva `-x`. Pero la letra que lleva valor se come el
 * resto (`rg -ez` busca el patron «z») o, si es la ultima, el argumento siguiente
 * (`rg -e -z`). Lo de detras de `--` es texto: `rg -- --pre` busca «--pre». Las
 * listas de banderas con valor salen de la misma ayuda; una que falte solo
 * rechaza de mas (su valor se mira como bandera), y una que sobrara dejaria
 * pasar la siguiente: por eso no se escribe ninguna de memoria.
 */

interface Prohibida {
  /** Como se escribe, para el mensaje: `-z` / `--search-zip`. */
  nombre: string;
  /** Que lanza y que hacer en su lugar: un error es un paso perdido. */
  porque: string;
  /** Solo con un valor no vacio: `--pre=` y `--hostname-bin=` apagan, no lanzan. */
  soloConValor?: boolean;
}

interface Reglas {
  cortas: Record<string, Prohibida>;
  largas: Record<string, Prohibida>;
  /** Letras que llevan valor: se comen el resto del grupo o el argumento siguiente. */
  letrasConValor: string;
  /** Largas que, sin `=`, toman el argumento siguiente como valor. */
  largasConValor: Set<string>;
}

const PRE: Prohibida = {
  nombre: "--pre",
  soloConValor: true,
  porque: "lanza ese programa por cada archivo, y se saltaria la lista blanca. Busca sin el; si hay que " +
    "mirar dentro de un archivo que no es texto, diselo al usuario.",
};
const ZIP: Prohibida = {
  nombre: "-z / --search-zip",
  porque: "para mirar dentro de un comprimido lanza `gzip`, `xz` y compania, que no estan en la lista " +
    "blanca. Busca sin el; si de verdad hay que buscar dentro de un comprimido, diselo al usuario.",
};
const HOSTNAME: Prohibida = {
  nombre: "--hostname-bin",
  soloConValor: true,
  porque: "lanza ese programa para sacar el nombre del equipo, y solo sirve para los enlaces: quitala.",
};

const RG: Reglas = {
  cortas: { z: ZIP },
  largas: { "pre": PRE, "search-zip": ZIP, "hostname-bin": HOSTNAME },
  letrasConValor: "efEmjgdtTABCMr",
  largasConValor: new Set([
    "regexp", "file", "pre", "pre-glob", "dfa-size-limit", "encoding", "engine", "max-count",
    "regex-size-limit", "threads", "glob", "iglob", "ignore-file", "max-depth", "max-filesize", "type",
    "type-not", "type-add", "type-clear", "after-context", "before-context", "color", "colors", "context",
    "context-separator", "field-context-separator", "field-match-separator", "hostname-bin",
    "hyperlink-format", "max-columns", "path-separator", "replace", "sort", "sortr", "generate",
  ]),
};

const EXEC: Prohibida = {
  nombre: "-x / --exec",
  porque: "lanza un programa por cada resultado, y se saltaria la lista blanca. Saca la lista con `fd` y " +
    "trabaja cada archivo con su herramienta (leer_archivo, mover, borrar) o busca dentro con `rg`.",
};
const EXEC_BATCH: Prohibida = {
  nombre: "-X / --exec-batch",
  porque: "lanza un programa con todos los resultados, y se saltaria la lista blanca. Saca la lista con " +
    "`fd` y trabaja cada archivo con su herramienta (leer_archivo, mover, borrar) o busca dentro con `rg`.",
};
const DETALLES: Prohibida = {
  nombre: "-l / --list-details",
  porque: "por dentro es `--exec-batch ls -l`, que lanza `ls` con todos los resultados. Usa `fd` sin el, " +
    "y `ls -l <ruta>` con las que te interesen.",
};

const FD: Reglas = {
  cortas: { x: EXEC, X: EXEC_BATCH, l: DETALLES },
  largas: { "exec": EXEC, "exec-batch": EXEC_BATCH, "list-details": DETALLES },
  letrasConValor: "dEteSocj",
  largasConValor: new Set([
    "and", "max-depth", "maxdepth", "min-depth", "exact-depth", "exclude", "type", "extension", "size",
    "changed-within", "change-newer-than", "newer", "changed-after", "changed-before", "change-older-than",
    "older", "owner", "format", "batch-size", "ignore-file", "color", "threads", "max-buffer-time",
    "max-results", "base-directory", "path-separator", "search-path",
  ]),
};

const REGLAS: Record<string, Reglas> = { rg: RG, fd: FD };

/** Lo que se pone delante de lo que escriba el modelo. */
export function banderasFijas(programa: string): string[] {
  if (programa === "rg") return ["--no-config"];
  // [Hallazgo #5, mismo endurecimiento que lectura.ts/mapa.ts/verificacion.ts]
  // Un `.git/config` de un repo ajeno puede ejecutar codigo en `core.fsmonitor`
  // hasta con un simple `git status`.
  if (programa === "git") return ["-c", "core.fsmonitor=false"];
  return [];
}

/**
 * Por que no se puede lanzar `programa` con estos argumentos, o null si se puede.
 * Solo mira `rg` y `fd`; el resto devuelve null.
 */
export function banderaQueLanza(programa: string, args: string[]): string | null {
  const reglas = REGLAS[programa];
  if (!reglas) return null;
  const rechazo = (p: Prohibida, escrito: string): string => {
    const junta = escrito === p.nombre || p.nombre.split(" / ").includes(escrito.split("=")[0]!)
      ? "" : ` (\`${escrito}\` la lleva)`;
    return `${p.nombre} no se puede pasar a ${programa}${junta}: ${p.porque}`;
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--") return null;
    if (arg.startsWith("--")) {
      const igual = arg.indexOf("=");
      const nombre = igual === -1 ? arg.slice(2) : arg.slice(2, igual);
      let valor = igual === -1 ? undefined : arg.slice(igual + 1);
      if (igual === -1 && reglas.largasConValor.has(nombre)) valor = args[++i];
      const prohibida = reglas.largas[nombre];
      if (prohibida && (!prohibida.soloConValor || (valor ?? "") !== "")) return rechazo(prohibida, arg);
      continue;
    }
    if (!arg.startsWith("-") || arg === "-") continue;
    for (let j = 1; j < arg.length; j++) {
      const letra = arg[j]!;
      const prohibida = reglas.cortas[letra];
      if (prohibida) return rechazo(prohibida, arg);
      if (reglas.letrasConValor.includes(letra)) {
        if (j === arg.length - 1) i++;
        break;
      }
    }
  }
  return null;
}
