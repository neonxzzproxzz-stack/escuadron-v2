/**
 * El shell de `correr`: lo que se lee de la linea, antes de ejecutar nada.
 *
 * [medido, 31-10, la descripcion de la herramienta] Sin shell, `|`, `>` y `&&`
 * le llegaban al programa como texto: `node a.js | head` le pasaba `|` y `head`
 * como argumentos al guion, que salia con 0 sin hacer lo pedido, y `cd x && npm
 * test` daba «'cd' no esta permitido». La sintaxis es la de sh, que es la que
 * escribe cualquier modelo; lo que no se sabe ejecutar se rechaza diciendo que
 * hacer, nunca se pasa como texto.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ErrorDeShell, analizar, comandosDe, expandir, type Comando } from "../src/shell.js";

/** Los comandos de la linea, en orden, sin mirar como se encadenan. */
function comandos(texto: string): Comando[] {
  return analizar(texto).flatMap((c) => c.tuberias.flatMap((t) => t.comandos));
}

/** Las palabras de cada comando, ya expandidas, con estas variables. */
function palabras(texto: string, variables: Record<string, string> = {}, dir = process.cwd()): string[][] {
  return comandos(texto).map((c) => c.palabras.flatMap((p) => expandir(p, (n) => variables[n], dir)));
}

function falla(texto: string): string {
  try {
    analizar(texto);
  } catch (error) {
    expect(error).toBeInstanceOf(ErrorDeShell);
    return (error as Error).message;
  }
  throw new Error(`se esperaba un ErrorDeShell con: ${texto}`);
}

describe("las comillas, como en sh", () => {
  it("un argumento con espacios llega limpio, sin las comillas pegadas", () => {
    // [medido en el v1] `python ver.py "mi archivo.txt"` llegaba como argv
    // `['"mi archivo.txt"']`, y el programa salia con 0 igual.
    expect(palabras('node ver.js "mi archivo.txt"')).toEqual([["node", "ver.js", "mi archivo.txt"]]);
    expect(palabras("node ver.js 'con simples'")).toEqual([["node", "ver.js", "con simples"]]);
  });

  it("--clave=\"valor\" y --clave='valor' son un solo argumento", () => {
    expect(palabras('node ver.js --msg="hola mundo"')).toEqual([["node", "ver.js", "--msg=hola mundo"]]);
    expect(palabras("git commit -m 'arreglo el bug'")).toEqual([["git", "commit", "-m", "arreglo el bug"]]);
    expect(palabras("node ver.js --msg='hola mundo'")).toEqual([["node", "ver.js", "--msg=hola mundo"]]);
  });

  it("la barra de una ruta de Windows se queda: no se come como en sh", () => {
    // [medido en el v1] al estilo POSIX, `python C:\x\y.py` llegaba como `C:xy.py`.
    expect(palabras(String.raw`node C:\ruta\x.js`)).toEqual([["node", String.raw`C:\ruta\x.js`]]);
    expect(palabras(String.raw`node "C:\ruta\x.js"`)).toEqual([["node", String.raw`C:\ruta\x.js`]]);
    expect(palabras("dir C:\\")).toEqual([["dir", "C:\\"]]);
  });

  it("pero delante de lo que sh trata aparte, si escapa", () => {
    expect(palabras(String.raw`grep foo\|bar`)).toEqual([["grep", "foo|bar"]]);
    expect(palabras(String.raw`cat mi\ archivo.txt`)).toEqual([["cat", "mi archivo.txt"]]);
    expect(palabras(String.raw`echo \$HOME \"x\"`)).toEqual([["echo", "$HOME", '"x"']]);
    // Dentro de comillas dobles, solo delante de $ ` " \ (lo de sh): `\|` llega
    // entero, que es lo que espera `grep "a\|b"`.
    expect(palabras(String.raw`grep "a\|b" "\$X" "c\\d"`)).toEqual([["grep", String.raw`a\|b`, "$X", String.raw`c\d`]]);
  });

  it("una comilla sin cerrar se dice, no se adivina", () => {
    expect(falla('node ver.js "sin cerrar')).toMatch(/comilla/);
    expect(falla("echo 'sin cerrar")).toMatch(/comilla/);
  });

  it("lo que va tras # es un comentario, solo al empezar una palabra", () => {
    expect(palabras("npm test # las pruebas")).toEqual([["npm", "test"]]);
    expect(palabras("echo a#b")).toEqual([["echo", "a#b"]]);
  });
});

describe("como se encadenan", () => {
  it("una tuberia son comandos unidos por |", () => {
    const [cadena] = analizar("grep -r todo src | head -20");
    expect(cadena!.tuberias).toHaveLength(1);
    expect(palabras("grep -r todo src | head -20")).toEqual([["grep", "-r", "todo", "src"], ["head", "-20"]]);
  });

  it("&& y || dentro de una cadena, ; y salto de linea entre cadenas", () => {
    const linea = analizar("cd web && npm test || echo fallo; git status\nnode a.js");
    expect(linea).toHaveLength(3);
    expect(linea[0]!.ops).toEqual(["&&", "||"]);
    expect(linea[0]!.tuberias).toHaveLength(3);
    expect(palabras("cd web && npm test || echo fallo; git status\nnode a.js").map((c) => c[0])).toEqual(
      ["cd", "npm", "echo", "git", "node"],
    );
  });

  it("tras && o | se puede seguir en la linea de abajo", () => {
    expect(palabras("npm install &&\n  npm test |\n  tail -5").map((c) => c[0])).toEqual(["npm", "npm", "tail"]);
  });

  it("& deja la cadena en segundo plano y sigue con la siguiente", () => {
    const linea = analizar("npm run dev & node probar.js");
    expect(linea.map((c) => c.fondo)).toEqual([true, false]);
    expect(analizar("npm run dev &")[0]!.fondo).toBe(true);
    expect(analizar("npm run dev &")[0]!.texto).toBe("npm run dev");
  });

  it("lo que falta alrededor de un operador se dice", () => {
    expect(falla("npm test &&")).toMatch(/falta/);
    expect(falla("| head")).toMatch(/falta/);
    expect(falla("a ;; b")).toMatch(/falta|;;/);
  });
});

describe("las redirecciones", () => {
  it("> >> < y los descriptores 2> y 2>&1", () => {
    const [c] = comandos("node a.js > salida.txt 2>&1");
    expect(c!.palabras).toHaveLength(2);
    expect(c!.redirecciones.map((r) => r.op === "dup" ? `${r.fd}>&${r.a}` : `${r.fd}${r.op}${r.destino.crudo}`))
      .toEqual(["1>salida.txt", "2>&1"]);
    const [d] = comandos("node b.js 2>/dev/null >> log.txt < entrada.txt");
    expect(d!.redirecciones.map((r) => r.op === "dup" ? `${r.fd}>&${r.a}` : `${r.fd}${r.op}${r.destino.crudo}`))
      .toEqual(["2>/dev/null", "1>>log.txt", "0<entrada.txt"]);
  });

  it("&> y |& llevan las dos salidas juntas", () => {
    const [c] = comandos("npm test &> todo.log");
    expect(c!.redirecciones.map((r) => r.op === "dup" ? `${r.fd}>&${r.a}` : `${r.fd}${r.op}${r.destino.crudo}`))
      .toEqual(["1>todo.log", "2>&1"]);
    const [primero] = comandos("npm test |& tail -3");
    expect(primero!.redirecciones.map((r) => r.op === "dup" ? `${r.fd}>&${r.a}` : "otro")).toEqual(["2>&1"]);
  });

  it("un numero separado de > es un argumento, no un descriptor", () => {
    const [c] = comandos("echo 2 > f.txt");
    expect(c!.palabras.map((p) => p.crudo)).toEqual(["echo", "2"]);
    expect(c!.redirecciones).toHaveLength(1);
  });

  it("una redireccion sin archivo detras se dice", () => {
    expect(falla("node a.js >")).toMatch(/falta|archivo/);
  });
});

describe("las variables", () => {
  it("NOMBRE=valor delante del programa es entorno, no un argumento", () => {
    const [c] = comandos("NODE_ENV=test DEBUG=1 node a.js");
    expect(c!.asignaciones.map((a) => a.nombre)).toEqual(["NODE_ENV", "DEBUG"]);
    expect(c!.palabras.map((p) => p.crudo)).toEqual(["node", "a.js"]);
    // Detras del programa, `a=b` es un argumento mas.
    expect(palabras("node a.js X=1")).toEqual([["node", "a.js", "X=1"]]);
  });

  it("$X sin comillas se parte en palabras; entre dobles no; entre simples ni se mira", () => {
    const vars = { X: "a b" };
    expect(palabras("node $X", vars)).toEqual([["node", "a", "b"]]);
    expect(palabras('node "$X"', vars)).toEqual([["node", "a b"]]);
    expect(palabras("node '$X'", vars)).toEqual([["node", "$X"]]);
    expect(palabras("node ${X}y \"${X}y\"", vars)).toEqual([["node", "a", "by", "a by"]]);
  });

  it("una variable vacia sin comillas no deja argumento; \"\" si", () => {
    expect(palabras("node a.js $NADA", {})).toEqual([["node", "a.js"]]);
    expect(palabras('node a.js ""', {})).toEqual([["node", "a.js", ""]]);
  });

  it("$? es el codigo del anterior, y un $ suelto es un $", () => {
    expect(palabras("echo $? a$ $/", { "?": "1" })).toEqual([["echo", "1", "a$", "$/"]]);
  });

  it("el programa tiene que ir escrito: en una variable se saltaria la lista blanca", () => {
    expect(falla("$P -rf .")).toMatch(/programa/);
    expect(falla("X=rm; $X a")).toMatch(/programa/);
  });

  it("lo que no se sabe expandir se rechaza, diciendo que usar", () => {
    expect(falla("echo ${X:-hola}")).toMatch(/\$\{NOMBRE\}/);
  });
});

describe("lo que no hay se rechaza diciendo que hacer, no se pasa como texto", () => {
  it("$( ) y las comillas invertidas", () => {
    expect(falla('node -e "$(cat x)"')).toMatch(/sustitucion/);
    expect(falla("echo `ls`")).toMatch(/sustitucion/);
    expect(falla('node -e "console.log(`hola`)"')).toMatch(/sustitucion/);
  });

  it("un ( sin comillas, que casi siempre es codigo de un -e", () => {
    const mensaje = falla("node -e console.log('hola')");
    expect(mensaje).toContain("comillas");
    expect(mensaje).toContain('node -e "');
    expect(falla("diff <(a) <(b)")).toMatch(/\(/);
  });

  it("el heredoc", () => {
    expect(falla("cat <<EOF")).toMatch(/escribir_archivo/);
  });

  it("if, for y while", () => {
    expect(falla("for f in *.ts; do node $f; done")).toMatch(/guion/);
    expect(falla("if true; then echo si; fi")).toMatch(/guion/);
  });
});

describe("los comandos de una linea, para las reglas del proyecto", () => {
  it("cada comando desde su programa, sin las variables de delante", () => {
    // Una regla `correr(npm *)` tiene que casar con `cd web && npm test`: sin
    // esto, cualquier prohibicion se saltaba con un `cd .. &&` delante.
    expect(comandosDe("cd web && NODE_ENV=x npm test | tail -5 &")).toEqual(["cd web", "npm test", "tail -5"]);
    expect(comandosDe("npm test > log.txt")).toEqual(["npm test > log.txt"]);
  });

  it("y nada si la linea no se entiende", () => {
    expect(comandosDe("echo $(ls)")).toBeNull();
  });
});

describe("los comodines", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "escuadron-glob-"));
    for (const nombre of ["a.ts", "b.ts", ".oculto.ts", "c.js"]) writeFileSync(path.join(dir, nombre), "");
    mkdirSync(path.join(dir, "sub"));
    writeFileSync(path.join(dir, "sub", "d.ts"), "");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const en = (texto: string) => palabras(texto, {}, dir)[0]!.slice(1);

  it("* y ? casan como en sh, sin los ocultos", () => {
    expect(en("ls *.ts")).toEqual(["a.ts", "b.ts"]);
    expect(en("ls ?.js")).toEqual(["c.js"]);
    expect(en("ls .*.ts")).toEqual([".oculto.ts"]);
    expect(en("ls sub/*.ts")).toEqual(["sub/d.ts"]);
    expect(en("ls [ab].ts")).toEqual(["a.ts", "b.ts"]);
  });

  it("entre comillas o escapado, el * es un *", () => {
    expect(en('grep "*.ts"')).toEqual(["*.ts"]);
    expect(en(String.raw`grep \*.ts`)).toEqual(["*.ts"]);
  });

  it("si nada casa, se queda como estaba, igual que en sh", () => {
    expect(en("ls *.nada")).toEqual(["*.nada"]);
  });

  // [medido, 01-11] `ls src/**/*.ts` daba solo `src/a/dos.ts`: `**` valia como
  // `*`, un nivel, y se saltaba `src/uno.ts` y `src/a/b/tres.ts` sin avisar.
  it("`**` sin comillas se rechaza diciendo como buscar en todas las subcarpetas", () => {
    expect(() => analizar("ls src/**/*.ts")).toThrow(ErrorDeShell);
    expect(() => analizar("ls src/**/*.ts")).toThrow(/grep -rn/);
    // Entre comillas es texto: la potencia de JS, o un patron para grep.
    expect(() => analizar('node -e "console.log(2**3)"')).not.toThrow();
    expect(() => analizar("grep 'a**b' x.txt")).not.toThrow();
  });
});
