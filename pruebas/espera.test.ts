/**
 * La linea de actividad de la ventana: que hace el turno ahora y desde cuando.
 *
 * Nacio como "Esperando al modelo · 1:05": [medido, 24-09-2026, proxy contra
 * NVIDIA con GLM 5.3] el proveedor manda los argumentos de una herramienta
 * ENTEROS al final (116,9 s sin un byte y despues 15.984 caracteres de golpe), la
 * ventana parecia colgada y el usuario corto turnos que iban bien. El 18-11 el
 * usuario, con una captura de Claude Code («Ejecutando un comando 1min 17s»):
 * «solo dice esperando al modelo, no dice que es lo que hace». Ahora dice que
 * hace (pensar, escribir, cada herramienta, esperar a la persona) y cuanto lleva.
 */

import { describe, expect, it } from "vitest";

import type { EventoDeVentana } from "../src/eventos.js";
import { actividadTras, queHace, textoDelPaso, textoDelTiempo } from "../src/ventana/espera.js";
import type { Actividad } from "../src/ventana/espera.js";

/** Lo que dice la linea tras una tanda de eventos, cada uno a su hora. */
function tras(eventos: Array<[EventoDeVentana, number]>, antes: Actividad | null = null): Actividad | null {
  return eventos.reduce<Actividad | null>((a, [evento, ahora]) => actividadTras(evento, ahora, a), antes);
}

const paso = (n = 1): EventoDeVentana => ({ tipo: "paso", n, de: 24 });
const herramienta = (nombre: string, pista: string, extra: { archivoNuevo?: boolean; descripcion?: string } = {}): EventoDeVentana =>
  ({ tipo: "herramienta", paso: 1, nombre, pista, ...extra });
const resultado = (nombre: string): EventoDeVentana =>
  ({ tipo: "resultado", paso: 1, nombre, texto: "ok", datos: { fallo: false, tramos: [] } });

describe("actividadTras: que hace el turno", () => {
  it("al pedirle un paso, piensa; mientras razona, sigue pensando, sin volver a empezar el reloj", () => {
    expect(tras([[{ tipo: "inicio", modelo: "m", carpeta: "c", permitidos: [], soloPlan: false }, 500], [paso(), 1_000]]))
      .toEqual({ texto: "Pensando", quien: "modelo", desde: 500 });
    expect(tras([[paso(), 1_000], [{ tipo: "pensando", paso: 1, texto: "a ver" }, 4_000]]))
      .toEqual({ texto: "Pensando", quien: "modelo", desde: 1_000 });
  });

  it("escribiendo la respuesta lo dice, y al cerrar el parrafo vuelve a pensar desde ahi", () => {
    const escribiendo = tras([[paso(), 1_000], [{ tipo: "trozo", paso: 1, texto: "Ho" }, 2_000], [{ tipo: "trozo", paso: 1, texto: "la" }, 3_000]]);
    expect(escribiendo).toEqual({ texto: "Escribiendo", quien: "modelo", desde: 2_000 });
    expect(actividadTras({ tipo: "textoFin", paso: 1, texto: "Hola" }, 5_000, escribiendo))
      .toEqual({ texto: "Pensando", quien: "modelo", desde: 5_000 });
  });

  it("con una herramienta en marcha dice cual, desde que empezo; al acabar, vuelve a pensar", () => {
    const corriendo = tras([[paso(), 1_000], [herramienta("correr", "npm test"), 9_000]]);
    expect(corriendo).toEqual({ texto: "Ejecutando un comando", quien: "herramienta", desde: 9_000 });
    const despues = actividadTras(resultado("correr"), 86_000, corriendo);
    expect(despues).toEqual({ texto: "Pensando", quien: "modelo", desde: 86_000 });
    // El paso siguiente sigue el mismo pensar: el reloj no salta a cero otra vez.
    expect(actividadTras(paso(2), 86_400, despues)).toEqual(despues);
  });

  it("mientras escribe un archivo lo dice, «Creando index.html»; un comando, «Preparando un comando»", () => {
    // [usuario, 18-11, con su captura de Claude Code: «Creando 10min 16s»] Solo con un
    // proveedor que manda la llamada a trozos: NVIDIA la manda entera al final.
    const pensando = tras([[paso(), 1_000]]);
    const preparando = (nombre: string, extra: { ruta?: string; archivoNuevo?: boolean } = {}): EventoDeVentana =>
      ({ tipo: "preparando", paso: 1, nombre, ...extra });
    expect(actividadTras(preparando("escribir_archivo", { ruta: "web/index.html", archivoNuevo: true }), 2_000, pensando))
      .toEqual({ texto: "Creando index.html", quien: "modelo", desde: 2_000 });
    expect(actividadTras(preparando("editar_archivo", { ruta: "src/a.ts" }), 2_000, pensando))
      .toEqual({ texto: "Editando a.ts", quien: "modelo", desde: 2_000 });
    expect(actividadTras(preparando("correr"), 2_000, pensando))
      .toEqual({ texto: "Preparando un comando", quien: "modelo", desde: 2_000 });
    // Sin la ruta aun, el verbo solo. Lo que tiene argumentos cortos (leer, buscar) no se anuncia.
    expect(actividadTras(preparando("escribir_archivo"), 2_000, pensando)?.texto).toBe("Escribiendo");
    expect(actividadTras(preparando("leer_archivo", { ruta: "a.md" }), 2_000, pensando)).toEqual(pensando);
    // Y cuando se ejecuta, ya es la herramienta, desde entonces.
    const creando = actividadTras(preparando("escribir_archivo", { ruta: "web/index.html", archivoNuevo: true }), 2_000, pensando);
    expect(actividadTras(herramienta("escribir_archivo", "web/index.html", { archivoNuevo: true }), 61_000, creando))
      .toEqual({ texto: "Creando index.html", quien: "herramienta", desde: 61_000 });
  });

  it("una pregunta a la persona es esperarla a ella, no al modelo", () => {
    const permiso: EventoDeVentana = { tipo: "permiso", detalle: "borrar a.txt" };
    expect(tras([[paso(), 1_000], [permiso, 2_000]])).toEqual({ texto: "Esperando tu permiso", quien: "persona", desde: 2_000 });
  });

  it("el turno acabado, cortado o fallido no tiene actividad", () => {
    const acaban: EventoDeVentana[] = [
      { tipo: "fin", resumen: "", resumenYaEnsenado: false, tocados: [], pasosUsados: 1 },
      { tipo: "error", texto: "se cayo" },
      { tipo: "cancelado", tocados: [], pudoTocar: false, pasosUsados: 1, gasto: "" },
      { tipo: "charla", paso: 1, texto: "hola" },
      { tipo: "listo", hilo: null },
      { tipo: "esperando" },
    ];
    const pensando = tras([[paso(), 1_000]]);
    for (const evento of acaban) expect(actividadTras(evento, 2_000, pensando), evento.tipo).toBe(null);
  });

  it("lo que no dice nada del turno (el tema, el fondo, un aviso, el punto) no lo cambia ni reinicia el reloj", () => {
    const corriendo = tras([[paso(), 1_000], [herramienta("correr", "npm test"), 2_000]]);
    const quietos: EventoDeVentana[] = [
      { tipo: "aviso", texto: "Reintento en 5 s" },
      { tipo: "punto", punto: "a".repeat(40) },
      { tipo: "plan", paso: 1, pasos: [] },
      { tipo: "nombre", carpeta: "c", nombre: "trabajo" },
    ];
    for (const evento of quietos) expect(actividadTras(evento, 9_000, corriendo), evento.tipo).toEqual(corriendo);
    // Y sin turno, tampoco lo arrancan: un aviso al empezar no es el modelo pensando.
    for (const evento of quietos) expect(actividadTras(evento, 9_000, null), evento.tipo).toBe(null);
  });

  it("el caso medido: 116,9 s callado tras el ultimo trozo se ve pensando, con su tiempo, hasta que llega la herramienta", () => {
    let a = tras([[paso(), 0], [{ tipo: "pensando", paso: 1, texto: "…" }, 800], [{ tipo: "trozo", paso: 1, texto: "Voy" }, 7_431]]);
    a = actividadTras({ tipo: "textoFin", paso: 1, texto: "Voy" }, 7_500, a);
    expect(a?.texto).toBe("Pensando");
    expect(textoDelTiempo(a!.desde, 7_500 + 116_900)).toBe("1 min 56 s");
    a = actividadTras(herramienta("escribir_archivo", "web/index.html", { archivoNuevo: true }), 124_354, a);
    expect(a).toEqual({ texto: "Creando index.html", quien: "herramienta", desde: 124_354 });
  });
});

describe("queHace: cada herramienta en palabras", () => {
  it("las de archivos, con el verbo de su fila y el nombre del archivo, sin la carpeta", () => {
    expect(queHace("leer_archivo", "src/ventana/estilo.css")).toBe("Leyendo estilo.css");
    expect(queHace("editar_archivo", "src\\caja.ts")).toBe("Editando caja.ts");
    expect(queHace("escribir_archivo", "notas.md")).toBe("Escribiendo notas.md");
    expect(queHace("escribir_archivo", "notas.md", true)).toBe("Creando notas.md");
    expect(queHace("borrar", "viejo.txt")).toBe("Borrando viejo.txt");
  });

  it("un comando no se repite: la fila ya lo ensena", () => {
    expect(queHace("correr", "node -e \"setTimeout(() => {}, 9000)\"")).toBe("Ejecutando un comando");
  });

  it("un comando con su descripcion dice lo que hace, como la linea del grupo de Claude Code", () => {
    // [usuario, 18-11, con su captura: «Running the full suite again 13min 6s»]
    expect(queHace("correr", "npm test", false, "Correr las pruebas")).toBe("Correr las pruebas");
    expect(queHace("correr", "npm test", false, "")).toBe("Ejecutando un comando");
    expect(actividadTras(herramienta("correr", "npm test", { descripcion: "Correr las pruebas" }), 1_000, null))
      .toEqual({ texto: "Correr las pruebas", quien: "herramienta", desde: 1_000 });
    // Solo la de un comando: la de otra herramienta (no deberia traerla) no cambia nada.
    expect(actividadTras(herramienta("leer_archivo", "a.md", { descripcion: "x" }), 1_000, null)?.texto).toBe("Leyendo a.md");
  });

  it("buscar dice que, corto; listar, donde; y lo que no es de escuadron, su nombre", () => {
    expect(queHace("buscar", "dos")).toBe("Buscando «dos»");
    expect(queHace("buscar", "x".repeat(60))).toBe(`Buscando «${"x".repeat(29)}…»`);
    expect(queHace("listar", "src")).toBe("Listando src");
    expect(queHace("listar", "")).toBe("Listando archivos");
    expect(queHace("ver_codigo", "errores src/a.ts")).toBe("Analizando el código");
    expect(queHace("leer_skill", "depurar")).toBe("Cargando skill depurar");
    expect(queHace("leer_skill", "")).toBe("Cargando skill");
    expect(queHace("WebFetch", "https://example.com")).toBe("Usando WebFetch");
  });
});

describe("textoDelTiempo", () => {
  it("nada en el primer segundo; despues, segundos, minutos y horas, sin redondear hacia arriba", () => {
    expect(textoDelTiempo(10_000, 10_999)).toBe(null);
    expect(textoDelTiempo(0, 1_000)).toBe("1 s");
    expect(textoDelTiempo(0, 59_999)).toBe("59 s");
    expect(textoDelTiempo(0, 60_000)).toBe("1 min");
    expect(textoDelTiempo(0, 77_900)).toBe("1 min 17 s");
    expect(textoDelTiempo(0, 3_723_000)).toBe("1 h 2 min");
  });
});

describe("textoDelPaso: el paso en la linea de estado", () => {
  it("«paso 3 de 24» con tope, y «paso 3» sin el (Claude Code no lo dice)", () => {
    expect(textoDelPaso(3, 24)).toBe("paso 3 de 24");
    expect(textoDelPaso(3)).toBe("paso 3");
  });
});
