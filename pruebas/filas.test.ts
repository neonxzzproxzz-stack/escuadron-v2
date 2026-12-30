/**
 * Como dice la ventana lo que hace cada herramienta: «Editando» mientras corre,
 * «Editó estilo.css +10 −13» al acabar, como Claude Code (usuario, 03-11-2026).
 * Puro, porque la ventana no tiene pruebas de DOM.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Caja } from "../src/caja.js";
import { diferencia } from "../src/diferencia.js";
import { HERRAMIENTAS } from "../src/herramientas.js";
import type { CambioDeArchivo } from "../src/eventos.js";
import { conMas, type Resultado } from "../src/resultado.js";
import { datosPorElTexto } from "../src/resultados-viejos.js";
import { VERBOS, carpetaDicha, cuentas, filaAcabada, lineasLeidas, partesDeLinea, queCierra, resumenDeRacha, verbo } from "../src/ventana/filas.js";
import type { PiezaDeRacha } from "../src/ventana/filas.js";

describe("el verbo de cada fila", () => {
  it("se conjuga con lo que pasa: haciendo, hecho, o el infinitivo si fallo", () => {
    // [usuario, 18-11, mirando Claude Code: «dice leyendo, después de leer, leído»]
    // La fila de un paso, en participio; la linea del grupo sigue contando («Leyó 3 archivos»).
    expect(verbo("editar_archivo", "corriendo", false)).toBe("Editando");
    expect(verbo("editar_archivo", "bien", false)).toBe("Editado");
    // «Editado … falló» se contradice: lo que fallo no se hizo.
    expect(verbo("editar_archivo", "falla", false)).toBe("Editar");
    expect(verbo("leer_archivo", "bien", false)).toBe("Leído");
    expect(verbo("listar", "bien", false)).toBe("Listado");
    expect(verbo("buscar", "bien", false)).toBe("Buscado");
  });

  it("escribir un archivo que no existia es crearlo, mientras corre y al acabar", () => {
    expect(verbo("escribir_archivo", "corriendo", true)).toBe("Creando");
    expect(verbo("escribir_archivo", "bien", true)).toBe("Creado");
    expect(verbo("escribir_archivo", "falla", true)).toBe("Crear");
    // Sobre uno que ya estaba, no.
    expect(verbo("escribir_archivo", "corriendo", false)).toBe("Escribiendo");
    expect(verbo("escribir_archivo", "bien", false)).toBe("Escrito");
  });

  it("todas las herramientas de la lista tienen el suyo, menos `correr` (va con su `$`) y `plan`", () => {
    // Una que falte sale con su nombre crudo (`ver_codigo`): no rompe, pero se ve a medias.
    const sinVerbo = Object.keys(HERRAMIENTAS).filter((n) => n !== "correr" && n !== "plan" && !(n in VERBOS));
    expect(sinVerbo).toEqual([]);
  });

  it("una que no conoce sale con su nombre, sin inventarse nada", () => {
    expect(verbo("otra_herramienta", "bien", false)).toBe("otra_herramienta");
  });

});

/**
 * [usuario, 18-11-2026, con una captura de Claude Code] Cada herramienta, una linea
 * gris que se despliega («Leyó styles.css ›»), sin tarjeta. La ventana la monta con
 * estas partes: el verbo, lo que toca y si va en la letra del codigo.
 */
describe("la linea de cada herramienta", () => {
  it("el verbo conjugado y lo que toca, en la letra de la ventana", () => {
    const leer = { nombre: "leer_archivo", pista: "src/styles.css" };
    expect(partesDeLinea(leer, "corriendo", false)).toEqual({ verbo: "Leyendo", objeto: "src/styles.css", codigo: false });
    expect(partesDeLinea(leer, "bien", false)).toEqual({ verbo: "Leído", objeto: "src/styles.css", codigo: false });
    expect(partesDeLinea(leer, "falla", false)).toEqual({ verbo: "Leer", objeto: "src/styles.css", codigo: false });
    expect(partesDeLinea({ nombre: "escribir_archivo", pista: "web/index.html" }, "bien", true).verbo).toBe("Creado");
  });

  it("un comando con su descripcion dice lo que hace; sin ella, el comando en la letra del codigo", () => {
    const conDescripcion = { nombre: "correr", pista: "node saludo.js", descripcion: "Ejecutar saludo.js con node" };
    expect(partesDeLinea(conDescripcion, "bien", false)).toEqual({ verbo: null, objeto: "Ejecutar saludo.js con node", codigo: false });
    expect(partesDeLinea({ nombre: "correr", pista: "node saludo.js" }, "corriendo", false))
      .toEqual({ verbo: null, objeto: "node saludo.js", codigo: true });
    // Una descripcion vacia es como no tenerla: la linea no puede quedarse en blanco.
    expect(partesDeLinea({ nombre: "correr", pista: "ls", descripcion: "" }, "bien", false)).toEqual({ verbo: null, objeto: "ls", codigo: true });
  });

  it("listar la carpeta de trabajo dice «la carpeta», no «.»", () => {
    // [su captura, 18-11] «Listó . y leyó 4 archivos»: el punto es la carpeta.
    expect(partesDeLinea({ nombre: "listar", pista: "." }, "bien", false)).toEqual({ verbo: "Listado", objeto: "la carpeta", codigo: false });
    expect(partesDeLinea({ nombre: "listar", pista: "src" }, "bien", false).objeto).toBe("src");
  });

  it("memoria formatea guardar, borrar y listar sin duplicar el verbo", () => {
    expect(partesDeLinea({ nombre: "memoria", pista: "guardar npm-cmd-windows" }, "corriendo", false))
      .toEqual({ verbo: "Guardando en memoria", objeto: "npm-cmd-windows", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "guardar npm-cmd-windows" }, "bien", false))
      .toEqual({ verbo: "Guardado en memoria", objeto: "npm-cmd-windows", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "guardar npm-cmd-windows" }, "falla", false))
      .toEqual({ verbo: "Guardar en memoria", objeto: "npm-cmd-windows", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "borrar viejo-dato" }, "bien", false))
      .toEqual({ verbo: "Borrado de memoria", objeto: "viejo-dato", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "listar" }, "bien", false))
      .toEqual({ verbo: "Consultada memoria", objeto: "", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "listar" }, "falla", false))
      .toEqual({ verbo: "Consultar memoria", objeto: "", codigo: false });
    expect(partesDeLinea({ nombre: "memoria", pista: "otra" }, "bien", false))
      .toEqual({ verbo: "Actualizada memoria", objeto: "otra", codigo: false });
  });
});

/**
 * [usuario, 19-11-2026, con una captura de Claude Code: la lectura abierta, con los
 * numeros en una columna gris y el codigo pegado a ellos] El texto que lee el modelo
 * lleva el numero relleno hasta 5 y un `|` (`caja.ts`: asi sabe donde empieza la
 * sangria); la ventana lo parte en numero y linea para pintarlo en columnas.
 */
describe("lineasLeidas: lo leido, en numero y linea", () => {
  it("cada linea con su numero, sin el relleno ni el `|`, y la sangria intacta", () => {
    const leido = lineasLeidas("a.ts: lineas 1-3 de 3\n    1|uno\n    2|  dos|tres\n    3|");
    expect(leido).toEqual({
      antes: "",
      lineas: [
        { n: 1, texto: "uno" },
        { n: 2, texto: "  dos|tres" },
        { n: 3, texto: "" },
      ],
      despues: "",
    });
  });

  it("la cabecera se va (el trozo ya va en la fila); los avisos de antes y de despues se quedan", () => {
    const leido = lineasLeidas(
      "(Este archivo guarda claves: los valores van TAPADOS.)\n.env: lineas 1-1 de 9\n    1|CLAVE=***\n" +
        "... quedan 8 lineas. Pidelas con desde=2.",
    );
    expect(leido?.antes).toBe("(Este archivo guarda claves: los valores van TAPADOS.)");
    expect(leido?.lineas).toEqual([{ n: 1, texto: "CLAVE=***" }]);
    expect(leido?.despues).toBe("... quedan 8 lineas. Pidelas con desde=2.");
  });

  it("los numeros de cinco cifras tambien; lo que no es una lectura numerada, null", () => {
    expect(lineasLeidas("x: lineas 12345-12345 de 12345\n12345|fin")?.lineas).toEqual([{ n: 12345, texto: "fin" }]);
    expect(lineasLeidas("ERROR: no existe a.ts")).toBeNull();
    expect(lineasLeidas("")).toBeNull();
  });
});

describe("la carpeta, dicha", () => {
  it("la de trabajo, en palabras; otra, tal cual", () => {
    for (const misma of [".", "./", ".\\", "", "  ", " . "]) expect(carpetaDicha(misma), JSON.stringify(misma)).toBe("la carpeta");
    for (const otra of ["src", "./src", "..", ".git", "src/."]) expect(carpetaDicha(otra), otra).toBe(otra);
  });
});

describe("las cuentas junto a la ruta", () => {
  it("lo anadido y lo quitado, con el menos de verdad (−), y sin el lado que es cero", () => {
    expect(cuentas(diferencia("a\nb\n", "a\nc\nd\n"))).toEqual({ texto: ["+2", "−1"], aproximado: false });
    expect(cuentas(diferencia(null, "a\n"))).toEqual({ texto: ["+1", null], aproximado: false });
    expect(cuentas(diferencia("a\nb\n", "a\n"))).toEqual({ texto: [null, "−1"], aproximado: false });
  });

  it("si no cambio nada, se dice; un 0 no es una cuenta", () => {
    expect(cuentas(diferencia("a\n", "a\n"))).toEqual({ texto: null, aproximado: false });
  });

  it("las grandes con su punto de miles, y las aproximadas se marcan", () => {
    const viejo = Array.from({ length: 12000 }, (_, i) => `v${i}`).join("\n");
    const nuevo = Array.from({ length: 12000 }, (_, i) => `n${i}`).join("\n");
    expect(cuentas(diferencia(viejo, nuevo))).toEqual({ texto: ["+12.000", "−12.000"], aproximado: true });
  });
});

describe("lo que queda del resultado bajo el diff", () => {
  let carpeta: string;
  let caja: Caja;
  beforeEach(() => {
    carpeta = mkdtempSync(path.join(tmpdir(), "escuadron-filas-"));
    caja = new Caja(carpeta);
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  /** Un cambio cualquiera: con el, la fila ensena el diff y debajo lo que el diff no dice. */
  const CAMBIO: CambioDeArchivo = { creado: false, anadidas: 1, quitadas: 1, tramos: [], sinEnsenar: 0, aproximado: false };
  /** Lo que sale bajo el diff, por los datos del resultado; "" si nada. */
  const debajo = ({ texto, datos }: Resultado): string => filaAcabada({ texto, datos, cambio: CAMBIO }).cuerpo ?? "";
  /** Lo mismo con un texto de un hilo de antes, con los datos que le pone `leerHilo`. */
  const debajoDeAntes = (nombre: string, texto: string): string => debajo({ texto, datos: datosPorElTexto(nombre, texto) });
  /** Los errores nuevos, como los anade `conErroresNuevos` (`herramientas.ts`). */
  const conErrores = (r: Resultado, ruta: string): Resultado =>
    conMas(r, [{ es: "texto", texto: `\n\nTras este cambio, ${ruta} tiene 1 error(es) que antes no tenia` }]);

  // Con los datos de la caja de verdad: si un dia cambian, esto sale en rojo y
  // no una ventana que repite «Editado a.txt: 1 sustitucion(es)…» debajo del diff.
  it("sin la linea que ya dice el diff, al escribir y al editar", () => {
    expect(debajo(caja.escribirArchivo("a.txt", "uno\ndos\n"))).toBe("");
    caja.leerArchivo("a.txt");
    const editado = caja.editarArchivo("a.txt", { viejo: "dos", nuevo: "tres" });
    expect(editado.texto).toContain("Editado"); // que de verdad es el texto de una edicion que salio bien
    expect(debajo(editado)).toBe("");
  });

  it("lo que el diff no dice se queda: el aviso de los saltos y los errores nuevos", () => {
    writeFileSync(path.join(carpeta, "b.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("b.txt");
    const conAviso = caja.editarArchivo("b.txt", { viejo: "dos", nuevo: "DOS" });
    expect(debajo(conAviso)).toMatch(/^Aviso: el archivo mezclaba finales de linea/);
    expect(debajo(conErrores(caja.escribirArchivo("c.ts", "x\n"), "c.ts"))).toBe(
      "Tras este cambio, c.ts tiene 1 error(es) que antes no tenia",
    );
  });

  it("la zona editada tampoco: el diff ya la ensena; lo de alrededor se queda", () => {
    writeFileSync(path.join(carpeta, "d.txt"), "uno\r\ndos\nTres\r\n");
    caja.leerArchivo("d.txt");
    const editado = caja.editarArchivo("d.txt", { viejo: "dos", nuevo: "DOS" });
    expect(editado.texto).toContain("Asi queda"); // que de verdad trae la zona
    expect(debajo(conErrores(editado, "d.txt"))).toBe(
      "Aviso: el archivo mezclaba finales de linea; ahora son todos CRLF.\n\n" +
      "Tras este cambio, d.txt tiene 1 error(es) que antes no tenia",
    );
  });

  it("en un hilo de antes, la linea de editar de entonces y la de antes del 12-11, las dos", () => {
    // [usuario, 12-11] Una edicion por llamada: la linea ya no dice «en N edicion(es)». Un
    // hilo guardado antes trae la de antes, y al reabrirlo tampoco se repite bajo el diff.
    const resumen = "\n(8 -> 8 caracteres, mismas lineas)";
    expect(debajoDeAntes("editar_archivo", `Editado a.txt: 1 sustitucion(es).${resumen}`)).toBe("");
    expect(debajoDeAntes("editar_archivo", `Editado a.txt: 2 sustitucion(es) en 2 edicion(es).${resumen}`)).toBe("");
  });

  it("un texto de antes que no conoce se ensena entero: mejor de mas que comerse algo", () => {
    expect(debajoDeAntes("editar_archivo", "otra cosa")).toBe("otra cosa");
  });
});

describe("resumenDeRacha: las herramientas seguidas, en una frase", () => {
  // [usuario, 18-11, con una captura de Claude Code: «Ejecutó 2 comandos, editó
  // espera.test.ts +101 −52»] Lo seguido se pliega en una linea que se abre.
  const pieza = (nombre: string, pista: string, extra: Partial<PiezaDeRacha> = {}): PiezaDeRacha =>
    ({ nombre, pista, estado: "bien", nuevo: false, ...extra });
  const dicho = (piezas: PiezaDeRacha[]): string => resumenDeRacha(piezas).tramos.map((t) => t.texto).join("");

  it("el caso de la captura: dos comandos y una edicion, con sus cuentas", () => {
    const piezas = [
      pieza("correr", "npm test"),
      pieza("editar_archivo", "pruebas/espera.test.ts", { anadidas: 101, quitadas: 52 }),
      pieza("correr", "npx tsc"),
    ];
    expect(dicho(piezas)).toBe("Ejecutó 2 comandos y editó espera.test.ts +101 −52");
    const { tramos, fallaron } = resumenDeRacha(piezas);
    // La ruta y las cuentas van aparte: la ventana las pinta en su letra y su color.
    expect(tramos.filter((t) => t.es !== "texto")).toEqual([
      { es: "ruta", texto: "espera.test.ts", completa: "pruebas/espera.test.ts" },
      { es: "mas", texto: "+101" },
      { es: "menos", texto: "−52" },
    ]);
    expect(fallaron).toBe(0);
  });

  it("cada cosa en el orden en que paso, con «y» antes de la ultima", () => {
    expect(dicho([pieza("leer_archivo", "a.md"), pieza("correr", "ls"), pieza("editar_archivo", "b.ts", { anadidas: 1, quitadas: 0 })]))
      .toBe("Leyó a.md, ejecutó un comando y editó b.ts +1");
  });

  it("un archivo leido dos veces es uno; dos distintos, «2 archivos»", () => {
    expect(dicho([pieza("leer_archivo", "src/a.ts"), pieza("leer_archivo", "src/a.ts")])).toBe("Leyó a.ts");
    expect(dicho([pieza("leer_archivo", "src/a.ts"), pieza("leer_archivo", "src/b.ts")])).toBe("Leyó 2 archivos");
  });

  it("varios editados suman sus cuentas; uno creado y luego editado cuenta como creado", () => {
    expect(dicho([
      pieza("editar_archivo", "a.ts", { anadidas: 3, quitadas: 1 }),
      pieza("escribir_archivo", "b.ts", { anadidas: 2, quitadas: 0 }),
    ])).toBe("Editó 2 archivos +5 −1");
    expect(dicho([
      pieza("escribir_archivo", "web/index.html", { nuevo: true, anadidas: 40, quitadas: 0 }),
      pieza("editar_archivo", "web/index.html", { anadidas: 2, quitadas: 1 }),
      pieza("correr", "node prueba.js"),
    ])).toBe("Creó index.html +42 −1 y ejecutó un comando");
  });

  it("una edicion que no cambio nada no lleva cuentas", () => {
    expect(dicho([pieza("editar_archivo", "a.ts", { anadidas: 0, quitadas: 0 }), pieza("correr", "ls")]))
      .toBe("Editó a.ts y ejecutó un comando");
  });

  it("lo que fallo se cuenta aparte; un comando que fallo se ejecuto igual, una edicion que fallo no edito", () => {
    const { fallaron } = resumenDeRacha([
      pieza("correr", "npm test", { estado: "falla" }),
      pieza("editar_archivo", "a.ts", { estado: "falla" }),
      pieza("correr", "npm test"),
    ]);
    expect(fallaron).toBe(2);
    expect(dicho([
      pieza("correr", "npm test", { estado: "falla" }),
      pieza("editar_archivo", "a.ts", { estado: "falla" }),
      pieza("correr", "npm test"),
    ])).toBe("Ejecutó 2 comandos");
  });

  it("lo que aun corre no entra en la frase: aun no lo hizo", () => {
    expect(dicho([pieza("leer_archivo", "a.md"), pieza("correr", "npm test", { estado: "corriendo" })])).toBe("Leyó a.md");
  });

  it("buscar, listar, analizar, mover, borrar y las de Claude Code que no son de escuadron", () => {
    expect(dicho([
      pieza("buscar", "dos"),
      pieza("buscar", "tres"),
      pieza("listar", "src"),
      pieza("ver_codigo", "errores"),
      pieza("mover", "viejo/a.txt"),
      pieza("borrar", "basura.txt"),
      pieza("WebFetch", "https://example.com"),
    ])).toBe("Hizo 2 búsquedas, listó src, analizó el código, movió a.txt, borró basura.txt y usó WebFetch");
    expect(dicho([pieza("buscar", "x".repeat(60)), pieza("listar", "")])).toBe(`Buscó «${"x".repeat(29)}…» y listó la carpeta`);
    expect(dicho([pieza("listar", "."), pieza("leer_archivo", "a.md"), pieza("leer_archivo", "b.md")])).toBe("Listó la carpeta y leyó 2 archivos");
  });

  it("explorar, leer_url y memoria producen frases naturales", () => {
    expect(dicho([pieza("explorar", "como se cierra el turno")])).toBe("Exploró el proyecto");
    expect(dicho([
      pieza("explorar", "parte A"),
      pieza("explorar", "parte B"),
    ])).toBe("Hizo 2 exploraciones");
    expect(dicho([pieza("leer_url", "https://nodejs.org/api/fs.html")])).toBe("Consultó nodejs.org");
    // Misma URL paginada dos veces cuenta como una pagina.
    expect(dicho([
      pieza("leer_url", "https://nodejs.org/api/fs.html"),
      pieza("leer_url", "https://nodejs.org/api/fs.html"),
    ])).toBe("Consultó nodejs.org");
    expect(dicho([
      pieza("leer_url", "https://nodejs.org/api/fs.html"),
      pieza("leer_url", "https://nodejs.org/api/path.html"),
    ])).toBe("Consultó 2 páginas");
    expect(dicho([pieza("leer_url", "no-es-url")])).toBe("Consultó no-es-url");
    expect(dicho([pieza("memoria", "listar")])).toBe("Consultó la memoria");
    expect(dicho([pieza("memoria", "listar"), pieza("memoria", "guardar npm-cmd-windows")])).toBe("Actualizó la memoria");
    expect(dicho([pieza("memoria", "borrar viejo-dato")])).toBe("Actualizó la memoria");
    expect(dicho([
      pieza("explorar", "flujo"),
      pieza("leer_url", "https://nodejs.org/api/fs.html"),
      pieza("memoria", "guardar hallazgo"),
    ])).toBe("Exploró el proyecto, consultó nodejs.org y actualizó la memoria");
    expect(dicho([pieza("memoria", "listar", { estado: "falla" })])).toBe("Consultar memoria");
    expect(partesDeLinea({ nombre: "leer_skill", pista: "depurar" }, "corriendo", false))
      .toEqual({ verbo: "Cargando skill", objeto: "depurar", codigo: false });
    expect(partesDeLinea({ nombre: "leer_skill", pista: "depurar" }, "bien", false))
      .toEqual({ verbo: "Cargado skill", objeto: "depurar", codigo: false });
    expect(partesDeLinea({ nombre: "leer_skill", pista: "depurar" }, "falla", false))
      .toEqual({ verbo: "Cargar skill", objeto: "depurar", codigo: false });
    expect(dicho([pieza("leer_skill", "depurar")])).toBe("Cargó el skill depurar");
    expect(dicho([pieza("leer_skill", "depurar"), pieza("leer_skill", "depurar")])).toBe("Cargó el skill depurar");
    expect(dicho([pieza("leer_skill", "depurar"), pieza("leer_skill", "despliegue")])).toBe("Cargó 2 skills");
  });

  it("un `terminar` frenado no es trabajo: ni en la frase ni entre lo que fallo", () => {
    const piezas = [pieza("correr", "node a.js"), pieza("terminar", "sin ejecutar", { estado: "falla" })];
    expect(dicho(piezas)).toBe("Ejecutó un comando");
    expect(resumenDeRacha(piezas).fallaron).toBe(0);
  });

  it("un grupo de una sola que fallo dice cual: «1 herramienta» no dice nada", () => {
    // [usuario, 18-11, «el grupo como Claude Code»] Desde la primera herramienta hay
    // grupo: uno de una sola que fallo es lo normal, no un caso raro.
    const leer = [pieza("leer_archivo", "estilos/no-existe.css", { estado: "falla" })];
    expect(dicho(leer)).toBe("Leer no-existe.css");
    expect(resumenDeRacha(leer).fallaron).toBe(1);
    expect(dicho([pieza("listar", ".", { estado: "falla" })])).toBe("Listar la carpeta");
    // Un `terminar` frenado solo: su linea, sin contarlo entre lo que fallo.
    const frenado = [pieza("terminar", "sin ejecutar", { estado: "falla" })];
    expect(dicho(frenado)).toBe("Terminar sin ejecutar");
    expect(resumenDeRacha(frenado).fallaron).toBe(0);
  });

  it("si no queda nada que contar, cuantas herramientas fueron", () => {
    const piezas = [pieza("leer_archivo", "a.md", { estado: "falla" }), pieza("editar_archivo", "a.md", { estado: "falla" })];
    expect(dicho(piezas)).toBe("2 herramientas");
    expect(resumenDeRacha(piezas).fallaron).toBe(2);
  });
});

describe("lo que cierra cada evento de lo que el turno tiene abierto", () => {
  it("el tema, el fondo y el nombre de una carpeta no parten lo pensado ni el parrafo", () => {
    // [visto, 19-11, con el proveedor de mentira y Chromium] Se cambian con un turno en
    // marcha. El tema a mitad del razonamiento dejaba «Pensó» y abria otro «Pensando…»;
    // el fondo y el nombre a mitad del texto, tres bloques: «…tres c», «uatro cinco
    // seis s» y el texto entero otra vez (`textoFin` lo pone en el ultimo abierto).
    for (const tipo of ["tema", "fondo", "nombre"] as const) {
      expect(queCierra(tipo), tipo).toEqual({ pensamiento: false, prosa: false });
    }
  });

  it("como en la terminal: pensar mas no cierra nada, el texto cierra lo pensado y lo demas, los dos", () => {
    expect(queCierra("pensando")).toEqual({ pensamiento: false, prosa: false });
    // Solo es para la linea de actividad.
    expect(queCierra("preparando")).toEqual({ pensamiento: false, prosa: false });
    // `textoFin` cierra su parrafo el mismo, despues de poner el texto entero.
    expect(queCierra("trozo")).toEqual({ pensamiento: true, prosa: false });
    expect(queCierra("textoFin")).toEqual({ pensamiento: true, prosa: false });
    // Un paso nuevo razona en su fila; un reintento (`aviso`) empieza el texto otra vez;
    // lo demas pone algo en el hilo, que va debajo de lo que habia.
    for (const tipo of ["paso", "herramienta", "aviso", "permiso", "charla", "fin", "error", "cancelado", "listo", "modelo", "modo", "deshecho"] as const) {
      expect(queCierra(tipo), tipo).toEqual({ pensamiento: true, prosa: true });
    }
  });
});
