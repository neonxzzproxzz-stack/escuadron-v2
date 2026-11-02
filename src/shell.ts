/**
 * Leer una linea de shell: la sintaxis de sh, sin un sh debajo.
 *
 * El modelo escribe sh porque es lo que ha visto siempre: `grep -r x src | head
 * -20`, `cd web && npm test`, `npm run dev &`. [medido, la descripcion que tenia
 * `correr` hasta el 31-10] Sin shell, `|`, `>` y `&&` le llegaban al programa
 * como texto: `node a.js | head` le pasaba `|` y `head` al guion, que salia con
 * 0 sin hacer lo pedido. Aqui se lee esa sintaxis y la ejecuta `Ejecutor`
 * (`src/ejecutor.ts`), un programa cada vez y por `spawn`.
 *
 * **Por que no `bash -c`:** la lista blanca dejaria de valer (un `$(...)` o un
 * `;` meten cualquier programa), la caja de node se pone POR PROCESO
 * (`banderasDeCaja`) y bash lanzaria `node` sin ella, y en Windows haria falta
 * Git Bash. Y validar la linea y luego darsela a bash no arregla lo primero: lo
 * que se valida y lo que ejecuta bash son dos lecturas, y donde difieran hay un
 * agujero. Aqui lo que se lee es lo que se ejecuta.
 *
 * Lo que no se sabe ejecutar se RECHAZA diciendo que hacer en su lugar
 * (`ErrorDeShell`), nunca se pasa como texto: es justo el fallo que esto quita.
 *
 * Esta parte es pura: leer y expandir. Solo los comodines miran el disco.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/** Lo que no se puede leer o no hay. El mensaje es para el modelo: dice que hacer. */
export class ErrorDeShell extends Error {}

/** Un trozo de una palabra: texto, o una variable que se mira al ejecutar. */
export type Trozo =
  | { tipo: "texto"; valor: string; citado: boolean }
  | { tipo: "variable"; nombre: string; citado: boolean };

export interface Palabra {
  trozos: Trozo[];
  /** Como venia escrita: para los mensajes. */
  crudo: string;
}

export type Redireccion =
  | { fd: number; op: "<" | ">" | ">>"; destino: Palabra }
  /** `2>&1`: el descriptor `fd` pasa a ir donde vaya `a`. */
  | { fd: number; op: "dup"; a: number };

export interface Comando {
  asignaciones: { nombre: string; valor: Palabra }[];
  palabras: Palabra[];
  redirecciones: Redireccion[];
  /** El texto desde el programa, sin las asignaciones de delante: lo que miran las reglas. */
  texto: string;
}

export interface Tuberia {
  comandos: Comando[];
}

/** Tuberias unidas por `&&` y `||`; `fondo` si acaba en `&`. */
export interface Cadena {
  tuberias: Tuberia[];
  ops: Array<"&&" | "||">;
  fondo: boolean;
  texto: string;
}

export type Linea = Cadena[];

// ── los mensajes, que son lo que el modelo lee ─────────────────────────────────

const SUSTITUCION =
  "aqui no hay sustitucion de comandos (`$(...)` ni comillas invertidas): corre el primero, mira su " +
  "salida y usala en la llamada siguiente. Si era codigo de un `-e` entre comillas dobles, ponlo entre " +
  "simples, que no expanden nada: node -e 'console.log(`hola`)'";
const PARENTESIS =
  "un `(` o `)` sin comillas: aqui no hay subshells, grupos ni `<(...)`. Si es codigo de un `-e`, ponlo " +
  "entre comillas: node -e \"console.log('hola')\"";
const HEREDOC =
  "aqui no hay heredoc (`<<`): para darle un texto largo a un programa, escribelo antes con " +
  "escribir_archivo y pasale el archivo (`< entrada.txt` vale).";
const GLOBSTAR =
  "`**` no baja por subcarpetas aqui: valdria como `*`, de un solo nivel, y se saltaria lo de mas abajo " +
  "sin avisar. Para buscar en todas: `grep -rn texto carpeta`, o la herramienta `listar` con `patron` " +
  "(`*.ts`). Entre comillas, `**` es texto.";
const SIN_CONTROL = (palabra: string): string =>
  `\`${palabra}\` no existe aqui: no hay if, for, while, case ni funciones. Para un bucle o una ` +
  "condicion, escribe un guion de node o python con escribir_archivo y corre el guion; para seguir solo " +
  "si va bien, `&&`, y si va mal, `||`.";

const RESERVADAS = new Set([
  "if", "then", "else", "elif", "fi", "for", "while", "until", "do", "done",
  "case", "esac", "function", "select", "{", "}", "!", "[[", "]]",
]);

/** Lo que una barra sin comillas escapa. Delante de otra cosa es una barra: la de `C:\ruta`. */
const ESCAPABLES = new Set([..." \t|&;<>()$`\"'\\*?[]#!{}~="]);

// ── leer ──────────────────────────────────────────────────────────────────────

type Operador = "|" | "|&" | "&&" | "||" | ";" | "&";

type Token =
  | { tipo: "palabra"; palabra: Palabra; inicio: number; fin: number }
  | { tipo: "op"; op: Operador; inicio: number; fin: number }
  | { tipo: "redir"; redir: Redir; inicio: number; fin: number };

/** Una redireccion antes de leer su archivo. `&>` aun no se ha partido en `>` y `2>&1`. */
type Redir = { fd: number; op: "<" | ">" | ">>" | "&>" | "&>>" } | { fd: number; op: "dup"; a: number };

function tokenizar(texto: string): Token[] {
  const tokens: Token[] = [];
  const n = texto.length;
  let i = 0;
  let trozos: Trozo[] = [];
  let empezada = false;
  let inicio = 0;

  const texto_ = (valor: string, citado: boolean): void => {
    const ultimo = trozos.at(-1);
    if (ultimo?.tipo === "texto" && ultimo.citado === citado) ultimo.valor += valor;
    else trozos.push({ tipo: "texto", valor, citado });
  };
  const empezar = (): void => {
    if (!empezada) {
      empezada = true;
      inicio = i;
    }
  };
  const cerrar = (): void => {
    if (!empezada) return;
    tokens.push({ tipo: "palabra", palabra: { trozos, crudo: texto.slice(inicio, i) }, inicio, fin: i });
    trozos = [];
    empezada = false;
  };
  /** Un salto de linea separa como `;`, salvo tras un operador: `a &&\n b` sigue. */
  const salto = (): void => {
    const ultimo = tokens.at(-1);
    if (ultimo && ultimo.tipo !== "op") tokens.push({ tipo: "op", op: ";", inicio: i, fin: i });
  };

  /** `$NOMBRE`, `${NOMBRE}`, `$?`; devuelve donde sigue. */
  const dolar = (k: number, citado: boolean): number => {
    const s = texto[k + 1];
    if (s === "(") throw new ErrorDeShell(SUSTITUCION);
    if (s === "{") {
      const fin = texto.indexOf("}", k + 2);
      const dentro = fin < 0 ? "" : texto.slice(k + 2, fin);
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(dentro)) {
        throw new ErrorDeShell(
          `\`${texto.slice(k, fin < 0 ? k + 12 : fin + 1)}\`: aqui solo se expande \${NOMBRE} o $NOMBRE, sin ` +
            "valores por defecto ni operaciones. Para un valor por defecto, ponlo tu en la linea.",
        );
      }
      trozos.push({ tipo: "variable", nombre: dentro, citado });
      return fin + 1;
    }
    // `$?` es el codigo del anterior; `$1` y compania no tienen valor aqui (vacios).
    if (s !== undefined && /[?0-9]/.test(s)) {
      trozos.push({ tipo: "variable", nombre: s, citado });
      return k + 2;
    }
    const nombre = /^[A-Za-z_][A-Za-z0-9_]*/.exec(texto.slice(k + 1))?.[0];
    if (nombre) {
      trozos.push({ tipo: "variable", nombre, citado });
      return k + 1 + nombre.length;
    }
    texto_("$", citado);
    return k + 1;
  };

  /** Dentro de comillas dobles: la barra solo escapa $ ` " \ y el salto, como en sh. */
  const dobles = (k: number): number => {
    texto_("", true); // `""` es un argumento, aunque vacio
    while (k < n) {
      const c = texto[k]!;
      if (c === '"') return k + 1;
      if (c === "\\") {
        const s = texto[k + 1];
        if (s === "\n") {
          k += 2;
        } else if (s === "$" || s === "`" || s === '"' || s === "\\") {
          texto_(s, true);
          k += 2;
        } else {
          texto_("\\", true);
          k++;
        }
        continue;
      }
      if (c === "`") throw new ErrorDeShell(SUSTITUCION);
      if (c === "$") {
        k = dolar(k, true);
        continue;
      }
      texto_(c, true);
      k++;
    }
    throw new ErrorDeShell("falta cerrar la comilla \"");
  };

  /** Un operador o una redireccion; `fd` si iba un numero pegado delante (`2>`). */
  const operador = (fd: number | null): void => {
    const c = texto[i]!;
    const dos = texto.slice(i, i + 2);
    const empuja = (op: Operador, largo: number): void => {
      tokens.push({ tipo: "op", op, inicio: i, fin: i + largo });
      i += largo;
    };
    const redir = (r: Redir, largo: number): void => {
      tokens.push({ tipo: "redir", redir: r, inicio: i, fin: i + largo });
      i += largo;
    };
    if (c === "|") {
      if (dos === "||") return empuja("||", 2);
      if (dos === "|&") return empuja("|&", 2);
      return empuja("|", 1);
    }
    if (c === "&") {
      if (dos === "&&") return empuja("&&", 2);
      if (texto.slice(i, i + 3) === "&>>") return redir({ fd: 1, op: "&>>" }, 3);
      if (dos === "&>") return redir({ fd: 1, op: "&>" }, 2);
      return empuja("&", 1);
    }
    if (c === ";") {
      if (dos === ";;") throw new ErrorDeShell("`;;`: falta un comando entre los dos `;`.");
      return empuja(";", 1);
    }
    if (c === "<") {
      if (dos === "<<") throw new ErrorDeShell(HEREDOC);
      if (dos === "<(") throw new ErrorDeShell(PARENTESIS);
      if (dos === "<&" || dos === "<>") throw new ErrorDeShell(`\`${dos}\` no existe aqui: solo <, >, >>, 2>, 2>&1, &> y &>>.`);
      return redir({ fd: fd ?? 0, op: "<" }, 1);
    }
    // c === ">"
    if (dos === ">>") return redir({ fd: fd ?? 1, op: ">>" }, 2);
    if (dos === ">(") throw new ErrorDeShell(PARENTESIS);
    if (dos === ">|") return redir({ fd: fd ?? 1, op: ">" }, 2);
    if (dos === ">&") {
      const a = /^\d+/.exec(texto.slice(i + 2))?.[0];
      if (!a) throw new ErrorDeShell("`>&` va con un numero (`2>&1`); para mandar las dos salidas a un archivo, `&> archivo`.");
      return redir({ fd: fd ?? 1, op: "dup", a: Number(a) }, 2 + a.length);
    }
    return redir({ fd: fd ?? 1, op: ">" }, 1);
  };

  while (i < n) {
    const c = texto[i]!;
    if (c === " " || c === "\t" || c === "\r") {
      cerrar();
      i++;
    } else if (c === "\n") {
      cerrar();
      salto();
      i++;
    } else if (c === "#" && !empezada) {
      while (i < n && texto[i] !== "\n") i++;
    } else if (c === "\\" && texto[i + 1] === "\n") {
      i += 2; // la linea sigue abajo
    } else if (c === "\\") {
      empezar();
      const s = texto[i + 1];
      if (s !== undefined && ESCAPABLES.has(s)) {
        texto_(s, true);
        i += 2;
      } else {
        texto_("\\", true);
        i++;
      }
    } else if (c === "'") {
      empezar();
      const fin = texto.indexOf("'", i + 1);
      if (fin < 0) throw new ErrorDeShell("falta cerrar la comilla '");
      texto_(texto.slice(i + 1, fin), true);
      i = fin + 1;
    } else if (c === '"') {
      empezar();
      i = dobles(i + 1);
    } else if (c === "$") {
      empezar();
      i = dolar(i, false);
    } else if (c === "`") {
      throw new ErrorDeShell(SUSTITUCION);
    } else if (c === "(" || c === ")") {
      throw new ErrorDeShell(PARENTESIS);
    } else if (c === "|" || c === "&" || c === ";" || c === "<" || c === ">") {
      // `2>` es un descriptor solo si el numero va pegado: `echo 2 > f` imprime un 2.
      const soloNumero = trozos.length === 1 && trozos[0]!.tipo === "texto" && !trozos[0]!.citado &&
        /^\d+$/.test(trozos[0]!.valor);
      let fd: number | null = null;
      if ((c === "<" || c === ">") && empezada && soloNumero) {
        fd = Number((trozos[0] as { valor: string }).valor);
        trozos = [];
        empezada = false;
      } else {
        cerrar();
      }
      operador(fd);
    } else {
      empezar();
      texto_(c, false);
      i++;
    }
  }
  cerrar();
  return tokens;
}

const ASIGNACION = /^([A-Za-z_][A-Za-z0-9_]*)=/;

/** Si la palabra va escrita tal cual: sin variables ni comodines. Su valor, o null. */
/** El texto de la palabra si no lleva nada que expandir (variables ni comodines); si no, null. */
export function literal(palabra: Palabra): string | null {
  let valor = "";
  for (const t of palabra.trozos) {
    if (t.tipo !== "texto" || (!t.citado && /[*?[]/.test(t.valor))) return null;
    valor += t.valor;
  }
  return valor;
}

/**
 * La linea, leida. Lanza `ErrorDeShell` con lo que no se puede leer o no hay, ANTES
 * de ejecutar nada: una linea a medias de entender no se corre a medias.
 */
export function analizar(texto: string): Linea {
  const tokens = tokenizar(texto);
  const linea: Linea = [];
  let pos = 0;

  const op = (): Operador | null => {
    const t = tokens[pos];
    return t?.tipo === "op" ? t.op : null;
  };

  const comando = (tras: string): Comando => {
    if (pos >= tokens.length || op() !== null) {
      throw new ErrorDeShell(`falta un comando ${tras}.`);
    }
    const c: Comando = { asignaciones: [], palabras: [], redirecciones: [], texto: "" };
    let desde: number | null = null;
    let hasta = 0;
    while (pos < tokens.length && op() === null) {
      const t = tokens[pos]!;
      if (t.tipo === "redir") {
        desde ??= t.inicio;
        const r = t.redir;
        if (r.op === "dup") {
          c.redirecciones.push({ fd: r.fd, op: "dup", a: r.a });
          hasta = t.fin;
          pos++;
        } else {
          const destino = tokens[pos + 1];
          if (destino?.tipo !== "palabra") {
            throw new ErrorDeShell(`falta el archivo detras de \`${texto.slice(t.inicio, t.fin)}\`.`);
          }
          if (r.op === "&>" || r.op === "&>>") {
            c.redirecciones.push({ fd: 1, op: r.op === "&>" ? ">" : ">>", destino: destino.palabra });
            c.redirecciones.push({ fd: 2, op: "dup", a: 1 });
          } else {
            c.redirecciones.push({ fd: r.fd, op: r.op, destino: destino.palabra });
          }
          hasta = destino.fin;
          pos += 2;
        }
        continue;
      }
      if (t.tipo !== "palabra") break;
      const primero = t.palabra.trozos[0];
      const sinComillas = !c.palabras.length && primero?.tipo === "texto" && !primero.citado ? primero.valor : null;
      const asignacion = sinComillas === null ? null : ASIGNACION.exec(sinComillas);
      if (asignacion) {
        const resto: Trozo[] = [
          { tipo: "texto", valor: sinComillas!.slice(asignacion[0].length), citado: false },
          ...t.palabra.trozos.slice(1),
        ];
        c.asignaciones.push({
          nombre: asignacion[1]!,
          valor: { trozos: resto, crudo: t.palabra.crudo.slice(asignacion[0].length) },
        });
      } else {
        // [medido, 01-11] `ls src/**/*.ts` valia como `*`, un nivel, y se saltaba
        // lo de mas abajo sin avisar: un resultado a medias no se nota, un error si.
        if (t.palabra.trozos.some((tr) => tr.tipo === "texto" && !tr.citado && tr.valor.includes("**"))) {
          throw new ErrorDeShell(GLOBSTAR);
        }
        desde ??= t.inicio;
        c.palabras.push(t.palabra);
      }
      hasta = t.fin;
      pos++;
    }
    const programa = c.palabras[0];
    if (programa) {
      const nombre = literal(programa);
      if (nombre === null) {
        throw new ErrorDeShell(
          `el programa tiene que ir escrito tal cual, no en una variable ni con comodines (\`${programa.crudo}\`): ` +
            "si no, la lista de programas permitidos no valdria de nada, y ni con permiso del usuario se puede: " +
            "la pregunta le ensenaria una cosa y correria otra.",
        );
      }
      if (RESERVADAS.has(nombre) && programa.trozos.every((t) => !t.citado)) throw new ErrorDeShell(SIN_CONTROL(nombre));
    }
    c.texto = desde === null ? "" : texto.slice(desde, hasta);
    return c;
  };

  const tuberia = (tras: string): Tuberia => {
    const comandos = [comando(tras)];
    for (let siguiente = op(); siguiente === "|" || siguiente === "|&"; siguiente = op()) {
      // `a |& b` es `a 2>&1 | b`: lo de error tambien entra en la tuberia.
      if (siguiente === "|&") comandos.at(-1)!.redirecciones.push({ fd: 2, op: "dup", a: 1 });
      pos++;
      comandos.push(comando(`detras de \`${siguiente}\``));
    }
    return { comandos };
  };

  while (pos < tokens.length) {
    const desde = tokens[pos]!.inicio;
    const cadena: Cadena = { tuberias: [tuberia(op() ? `antes de \`${op()}\`` : "")], ops: [], fondo: false, texto: "" };
    for (let siguiente = op(); siguiente === "&&" || siguiente === "||"; siguiente = op()) {
      cadena.ops.push(siguiente);
      pos++;
      cadena.tuberias.push(tuberia(`detras de \`${siguiente}\``));
    }
    cadena.texto = texto.slice(desde, tokens[pos - 1]!.fin).trim();
    const fin = op();
    if (fin === ";" || fin === "&") {
      cadena.fondo = fin === "&";
      pos++;
    }
    linea.push(cadena);
  }
  return linea;
}

/**
 * El texto de cada comando de la linea, desde su programa, o null si no se
 * entiende. Para las reglas del proyecto: `correr(npm *)` tiene que casar con
 * `cd web && npm test`, o cualquier prohibicion se salta con un `cd .. &&` delante.
 */
export function comandosDe(texto: string): string[] | null {
  try {
    return analizar(texto)
      .flatMap((c) => c.tuberias.flatMap((t) => t.comandos.map((m) => m.texto)))
      .filter(Boolean);
  } catch (error) {
    if (error instanceof ErrorDeShell) return null;
    throw error;
  }
}

/** El nombre de cada programa de la linea, tal cual va escrito. Lanza si no se entiende. */
export function programasDe(linea: Linea): string[] {
  return linea.flatMap((c) =>
    c.tuberias.flatMap((t) => t.comandos.flatMap((m) => (m.palabras[0] ? [literal(m.palabras[0])!] : []))),
  );
}

// ── expandir ──────────────────────────────────────────────────────────────────

/** El valor de una variable, o undefined si no la hay. */
export type Valor = (nombre: string) => string | undefined;

interface Campo {
  texto: string;
  /** Por caracter: si es un comodin de verdad (sin comillas). */
  activos: boolean[];
  existe: boolean;
}

const esComodin = (c: string): boolean => c === "*" || c === "?" || c === "[";

/**
 * Los argumentos que salen de una palabra, como en sh: las variables sin comillas
 * se parten por los blancos, `""` es un argumento vacio, y los comodines sin
 * comillas se buscan en `dir`.
 */
export function expandir(palabra: Palabra, valor: Valor, dir: string): string[] {
  const campos: Campo[] = [];
  let actual: Campo = { texto: "", activos: [], existe: false };
  const anadir = (s: string, activo: (c: string) => boolean): void => {
    for (const c of s) {
      actual.texto += c;
      actual.activos.push(activo(c));
    }
    actual.existe = true;
  };
  for (const t of palabra.trozos) {
    if (t.tipo === "texto") {
      anadir(t.valor, t.citado ? () => false : esComodin);
      continue;
    }
    const v = valor(t.nombre) ?? "";
    if (t.citado) {
      anadir(v, () => false);
      continue;
    }
    v.split(/[ \t\n]+/).forEach((parte, k) => {
      if (k > 0) {
        if (actual.existe) campos.push(actual);
        actual = { texto: "", activos: [], existe: false };
      }
      if (parte) anadir(parte, esComodin);
    });
  }
  if (actual.existe) campos.push(actual);
  return campos.flatMap((c) => (c.activos.some(Boolean) ? comodines(c, dir) : [c.texto]));
}

/** Una palabra en un solo texto, sin partir ni comodines: el valor de `X=...` y el archivo de `>`. */
export function expandirEntera(palabra: Palabra, valor: Valor): string {
  return palabra.trozos.map((t) => (t.tipo === "texto" ? t.valor : valor(t.nombre) ?? "")).join("");
}

/**
 * Los archivos que casan, como en sh: `*` no casa con los ocultos (salvo que el
 * tramo empiece por `.`), y si nada casa la palabra se queda como estaba.
 * Ordenados, para que dos corridas den lo mismo.
 */
function comodines(campo: Campo, dir: string): string[] {
  const windows = process.platform === "win32";
  const separador = (c: string): boolean => c === "/" || (windows && c === "\\");
  const tramos: { texto: string; activos: boolean[] }[] = [{ texto: "", activos: [] }];
  [...campo.texto].forEach((c, k) => {
    if (separador(c)) tramos.push({ texto: "", activos: [] });
    else {
      tramos.at(-1)!.texto += c;
      tramos.at(-1)!.activos.push(campo.activos[k]!);
    }
  });

  const absoluta = tramos[0]!.texto === "" && tramos.length > 1;
  const carpetaDe = (prefijo: string): string => {
    if (absoluta && prefijo === "") return path.parse(dir).root;
    if (/^[A-Za-z]:$/.test(prefijo)) return `${prefijo}/`;
    return path.resolve(dir, prefijo || ".");
  };

  let hallados = [""];
  tramos.forEach((tramo, k) => {
    const unir = (prefijo: string, nombre: string): string => (k === 0 ? nombre : `${prefijo}/${nombre}`);
    if (!tramo.activos.some(Boolean)) {
      hallados = hallados.map((p) => unir(p, tramo.texto));
      return;
    }
    const patron = regexDe(tramo.texto, tramo.activos, windows);
    const ocultos = tramo.texto.startsWith(".");
    const ultimo = k === tramos.length - 1;
    hallados = hallados.flatMap((prefijo) => {
      const carpeta = carpetaDe(prefijo);
      let nombres: string[];
      try {
        nombres = readdirSync(carpeta);
      } catch {
        return [];
      }
      return nombres
        .filter((nombre) => (ocultos || !nombre.startsWith(".")) && patron.test(nombre))
        .filter((nombre) => ultimo || esCarpeta(path.join(carpeta, nombre)))
        .sort()
        .map((nombre) => unir(prefijo, nombre));
    });
  });
  const existen = hallados.filter((h) => existsSync(path.resolve(dir, h)));
  return existen.length ? existen : [campo.texto];
}

function esCarpeta(ruta: string): boolean {
  try {
    return statSync(ruta).isDirectory();
  } catch {
    return false;
  }
}

function regexDe(texto: string, activos: boolean[], sinMayusculas: boolean): RegExp {
  const escapar = (c: string): string => c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  let fuente = "^";
  for (let j = 0; j < texto.length; j++) {
    const c = texto[j]!;
    if (!activos[j]) {
      fuente += escapar(c);
    } else if (c === "*") {
      fuente += ".*";
    } else if (c === "?") {
      fuente += ".";
    } else {
      // `[abc]`, `[!a]`; un `]` justo detras del `[` es parte de la clase.
      const cierre = texto.indexOf("]", j + 2);
      if (cierre < 0) {
        fuente += "\\[";
        continue;
      }
      let clase = texto.slice(j + 1, cierre);
      if (clase.startsWith("!") || clase.startsWith("^")) clase = `^${clase.slice(1)}`;
      fuente += `[${clase.replace(/\\/g, "\\\\")}]`;
      j = cierre;
    }
  }
  return new RegExp(`${fuente}$`, sinMayusculas ? "i" : "");
}
