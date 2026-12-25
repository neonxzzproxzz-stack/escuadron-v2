/**
 * La sesion: lo que no es pintar y toda cara necesita.
 *
 * Hasta aqui vivia dentro de `chatear` (`cli.ts`) y solo se probaba lanzando
 * la CLI. La ventana de la app es otra cara, y sin esto tendria que copiar la
 * cola, la pregunta de borrar, el corte y el guardado del hilo. Cada una de
 * esas cosas tiene una trampa ya pagada, y se sujetan aqui sin gastar API:
 *
 * - una linea adelantada nunca contesta una pregunta destructiva (14-09);
 * - un segundo corte mientras se corta se distingue del primero, para que la
 *   cara pueda cerrar (nada que no suelte deja a la persona atrapada);
 * - el hilo se guarda al ACABAR el turno, y si no se puede se dice una vez.
 */

import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { aprobarParaSiempre } from "../src/aprobados.js";
import { Conversacion, TRAS_UN_CORTE, notaDeCambioDeModelo, notaDeCambioDeModo } from "../src/bucle.js";
import type { Pedir } from "../src/bucle.js";
import { PERMITIDOS, banderasDeCaja } from "../src/caja.js";
import type { EventoDeSesion } from "../src/eventos.js";
import type { Hilo } from "../src/hilos.js";
import type { Mensaje } from "../src/historial.js";
import type { Motor } from "../src/motor.js";
import { Puntos } from "../src/puntos.js";
import type { RedDeSeguridad } from "../src/puntos.js";
import { Sesion, repasar } from "../src/sesion.js";
import type { OpcionesDeSesion } from "../src/sesion.js";
import { Banco, ModeloDeMentira, PathDePrueba, RedEnMemoria, contesta, deAntes, idaYVuelta, llamada } from "./banco.js";

/**
 * Unos mensajes escritos a mano como los de un hilo guardado antes de las marcas,
 * leidos como los lee la app: `leerHilo` les pone la marca de quien escribio cada
 * trozo (`deAntes`, en `banco.ts`). Sin ella, `repasar` lanza.
 */
const deUnHiloDeAntes = (mensajes: Mensaje[]): Mensaje[] => deAntes({ mensajes, corte: null }).mensajes;

let banco: Banco;
let comandos: string;
let eventos: EventoDeSesion[];
let guardados: Hilo[];

beforeEach(() => {
  banco = new Banco();
  comandos = mkdtempSync(path.join(tmpdir(), "escuadron-comandos-"));
  eventos = [];
  guardados = [];
});
afterEach(() => {
  banco.cerrar();
  rmSync(comandos, { recursive: true, force: true });
});

function sesion(pedir: Pedir, opciones: Partial<OpcionesDeSesion> = {}): Sesion {
  return new Sesion(banco.conversacion({ pedir } as ModeloDeMentira), {
    carpeta: banco.carpeta,
    base: { maxPasos: 8 },
    preguntar: true,
    alEvento: (e) => eventos.push(e),
    guardar: (hilo) => guardados.push(idaYVuelta(hilo)),
    carpetaDeComandos: comandos,
    ...opciones,
  });
}

const tipos = (): string[] => eventos.map((e) => e.tipo);
const textos = (tipo: "usuario" | "sinComando" | "aviso"): string[] =>
  eventos.flatMap((e) => (e.tipo === tipo ? [e.texto] : []));

/** Lo que el modelo vio como mensajes de usuario, en la ultima llamada. */
const delUsuario = (modelo: ModeloDeMentira): string[] =>
  (modelo.vistos.at(-1) ?? []).flatMap((m) => (m.role === "user" ? [m.content] : []));

/** Un `pedir` que no contesta hasta que se corta: un modelo lento. */
const pedirQueEspera: Pedir = (_mensajes, { senal }) =>
  new Promise((_listo, fallo) => {
    const cortar = (): void => fallo(new Error("Interrumpido por el usuario."));
    if (senal?.aborted) return cortar();
    senal?.addEventListener("abort", cortar, { once: true });
  });

describe("la cola: lo que llega con un turno en marcha sale despues, en orden", () => {
  it("cada mensaje es un turno de la MISMA conversacion", async () => {
    const modelo = new ModeloDeMentira(contesta("uno"), contesta("dos"), contesta("tres"));
    const s = sesion(modelo.pedir);
    s.recibir("primero");
    s.recibir("segundo");
    s.recibir("tercero");
    s.cerrarEntrada();
    await s.atender();

    expect(modelo.llamadas).toBe(3);
    const vistos = delUsuario(modelo).join("\n");
    expect(vistos).toContain("primero");
    expect(vistos).toContain("segundo");
    expect(vistos).toContain("tercero");
    expect(textos("usuario")).toEqual(["primero", "segundo", "tercero"]);
    expect(tipos().filter((t) => t === "listo")).toHaveLength(3);
  });

  it("una linea en blanco no es un turno", async () => {
    const modelo = new ModeloDeMentira();
    const s = sesion(modelo.pedir);
    s.recibir("   ");
    s.recibir("");
    s.cerrarEntrada();
    await s.atender();

    expect(modelo.llamadas).toBe(0);
    expect(textos("usuario")).toEqual([]);
  });

  it("dice cuando espera a la persona, y solo entonces", async () => {
    const modelo = new ModeloDeMentira(contesta("hola"), contesta("adios"));
    const s = sesion(modelo.pedir);
    const atendiendo = s.atender();
    // Nada en la cola: espera, y lo dice para que la cara pinte el `>`.
    await new Promise((listo) => setImmediate(listo));
    expect(tipos()).toEqual(["esperando"]);
    s.recibir("hola");
    s.recibir("adios"); // ya hay algo en la cola: no se espera, no se dice
    s.cerrarEntrada();
    await atendiendo;

    expect(tipos().filter((t) => t === "esperando")).toHaveLength(1);
    expect(textos("usuario")).toEqual(["hola", "adios"]);
  });

  it("el primero llega ya resuelto: no se reinterpreta ni se repite en pantalla", async () => {
    const modelo = new ModeloDeMentira(contesta("vale"));
    const s = sesion(modelo.pedir);
    s.cerrarEntrada();
    await s.atender("/esto-no-es-un-comando");

    expect(modelo.llamadas).toBe(1);
    expect(delUsuario(modelo)[0]).toContain("/esto-no-es-un-comando");
    expect(textos("usuario")).toEqual([]);
    expect(tipos()).not.toContain("sinComando");
  });
});

describe("/salir y los /comandos", () => {
  it("/salir cierra la sesion, y lo que venga detras no llega al modelo", async () => {
    const modelo = new ModeloDeMentira();
    const s = sesion(modelo.pedir);
    s.recibir("/salir");
    s.recibir("esto ya no");
    await s.atender();

    expect(modelo.llamadas).toBe(0);
    expect(textos("usuario")).toEqual(["/salir"]);
  });

  it("un /comando que no existe no gasta una llamada, y se dice cuales hay", async () => {
    writeFileSync(path.join(comandos, "fallo.md"), "Corri esto y fallo: $ARGS");
    const modelo = new ModeloDeMentira();
    const s = sesion(modelo.pedir);
    s.recibir("/nada algo");
    s.cerrarEntrada();
    await s.atender();

    expect(modelo.llamadas).toBe(0);
    expect(textos("sinComando")[0]).toContain("/fallo");
  });

  it("un /comando guardado ES el encargo, con lo de detras en su hueco, y se dice cual se uso", async () => {
    writeFileSync(path.join(comandos, "fallo.md"), "Corri esto y fallo: $ARGS. Arreglalo.");
    const modelo = new ModeloDeMentira(contesta("mirando"));
    const s = sesion(modelo.pedir);
    s.recibir("/fallo npm test");
    s.cerrarEntrada();
    await s.atender();

    expect(delUsuario(modelo)[0]).toContain("Corri esto y fallo: npm test. Arreglalo.");
    expect(eventos).toContainEqual({ tipo: "comando", nombre: "fallo" });
  });
});

describe("la pregunta de borrar", () => {
  const borrarYTerminar = (): ModeloDeMentira =>
    new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "basura.txt" })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
      contesta("siguiente"),
    );

  it("una linea escrita ANTES de preguntar no la contesta: sale despues como mensaje", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    const modelo = borrarYTerminar();
    const s = sesion(modelo.pedir, {
      alEvento: (e) => {
        eventos.push(e);
        // La contesta alguien DESPUES de verla: que no. Y ya no escribe mas.
        if (e.tipo === "permiso") {
          setImmediate(() => {
            s.recibir("n");
            s.cerrarEntrada();
          });
        }
      },
    });
    s.recibir("borra basura.txt");
    s.recibir("s"); // adelantada: se escribio antes de que existiera la pregunta
    await s.atender();

    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(true);
    expect(eventos).toContainEqual({ tipo: "permiso", detalle: "basura.txt" });
    // La "s" adelantada fue el mensaje siguiente, no un si.
    expect(textos("usuario")).toEqual(["borra basura.txt", "s"]);
    expect(modelo.llamadas).toBe(3);
  });

  it("con la entrada cerrada no hay a quien preguntar: no se pregunta y no se borra", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    const modelo = borrarYTerminar();
    const s = sesion(modelo.pedir);
    s.cerrarEntrada();
    await s.atender("borra basura.txt");

    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(true);
    expect(tipos()).not.toContain("permiso");
  });

  it("un mensaje de la ventana nunca contesta: solo `responder`", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    const modelo = borrarYTerminar();
    const s = sesion(modelo.pedir, {
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") {
          setImmediate(() => {
            s.mensaje("s"); // escrito en la caja de mensajes, no en la pregunta
            expect(s.responder(true)).toBe(true);
          });
        }
      },
    });
    s.recibir("borra basura.txt");
    const atendiendo = s.atender();
    await new Promise((listo) => setTimeout(listo, 50));
    s.cerrarEntrada();
    await atendiendo;

    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(false);
    expect(textos("usuario")).toEqual(["borra basura.txt", "s"]);
  });

  it("`responder` sin pregunta delante no hace nada", () => {
    const s = sesion(new ModeloDeMentira().pedir);
    expect(s.responder(true)).toBe(false);
  });

  it("cortar con la pregunta delante no la deja abierta: lo que se escriba despues es un mensaje", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "basura.txt" })]),
      contesta("siguiente"),
    );
    const s = sesion(modelo.pedir, {
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") {
          setImmediate(() => {
            expect(s.cortar()).toBe("cortado");
            s.recibir("s");
            s.cerrarEntrada();
          });
        }
      },
    });
    await s.atender("borra basura.txt");

    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(true);
    expect(tipos()).toContain("cancelado");
    expect(textos("usuario")).toEqual(["s"]);
  });
});

describe("«si, y no preguntes mas por docker en esta carpeta»", () => {
  /**
   * [usuario, 02-11] Por programa y carpeta de trabajo, en un archivo de la persona
   * (junto a los comandos guardados), nunca en el proyecto: un repo bajado no se
   * autoriza nada. Lo leido se valida como un hilo; uno roto se dice y se ignora.
   */
  let ruta: PathDePrueba;
  let archivo: string;
  beforeEach(() => {
    ruta = new PathDePrueba();
    ruta.poner("docker", "require('fs').appendFileSync('corridos.txt', 'docker\\n');");
    ruta.poner("psql", "require('fs').appendFileSync('corridos.txt', 'psql\\n');");
    archivo = path.join(comandos, "permisos.json");
  });
  afterEach(() => ruta.quitar());

  const corridos = (carpeta = banco.carpeta): string[] => {
    const f = path.join(carpeta, "corridos.txt");
    return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean) : [];
  };
  /** Un turno por comando: `correr` y `terminar`. */
  const queCorre = (...lineas: string[]): ModeloDeMentira =>
    new ModeloDeMentira(
      ...lineas.flatMap((comando) => [
        contesta("", [llamada("correr", { comando })]),
        contesta("", [llamada("terminar", { resumen: "Listo." })]),
      ]),
    );
  const preguntas = (lista = eventos) => lista.filter((e) => e.tipo === "permiso");
  /** Contesta cada pregunta con lo que diga `que`, en cuanto sale. */
  const contestando = (s: () => Sesion, que: (e: EventoDeSesion) => boolean | "siempre", lista = eventos) =>
    (e: EventoDeSesion): void => {
      lista.push(e);
      if (e.tipo === "permiso") setImmediate(() => s().responder(que(e)));
    };

  it("la pregunta de correr lleva la linea, los programas y el aviso de que va fuera de la caja", async () => {
    let s!: Sesion;
    s = sesion(queCorre("docker ps -a").pedir, { permisosGuardados: archivo, alEvento: contestando(() => s, () => true) });
    await s.turno("corre docker");

    expect(preguntas()).toHaveLength(1);
    expect(preguntas()[0]).toMatchObject({
      tipo: "permiso",
      detalle: "docker ps -a",
      correr: { programas: ["docker"], guardable: true, aviso: expect.stringContaining("FUERA de la caja") },
    });
    expect(corridos()).toEqual(["docker"]);
    // Un si a secas no se guarda.
    expect(existsSync(archivo)).toBe(false);
  });

  it("vale para ese programa y esa carpeta, y sobrevive a cerrar y abrir", async () => {
    let s1!: Sesion;
    s1 = sesion(queCorre("docker ps", "docker ps", "psql -c 1").pedir, {
      permisosGuardados: archivo,
      alEvento: contestando(() => s1, (e) => (e.tipo === "permiso" && e.detalle.startsWith("docker") ? "siempre" : false)),
    });
    await s1.turno("uno");
    await s1.turno("dos: ya no pregunta");
    await s1.turno("tres: psql es otro programa");

    expect(preguntas().map((e) => e.tipo === "permiso" && e.detalle)).toEqual(["docker ps", "psql -c 1"]);
    expect(corridos()).toEqual(["docker", "docker"]);

    // Cerrar y abrir: otra sesion, el mismo archivo.
    eventos.length = 0;
    const s2 = sesion(queCorre("docker ps").pedir, { permisosGuardados: archivo });
    await s2.turno("cuatro");
    expect(preguntas()).toHaveLength(0);
    expect(corridos()).toEqual(["docker", "docker", "docker"]);

    // Otra carpeta de trabajo: se pregunta.
    const otro = new Banco();
    try {
      const deOtra: EventoDeSesion[] = [];
      let s3!: Sesion;
      s3 = new Sesion(otro.conversacion(queCorre("docker ps")), {
        carpeta: otro.carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento: contestando(() => s3, () => false, deOtra),
        guardar: () => {},
        carpetaDeComandos: comandos,
        permisosGuardados: archivo,
      });
      await s3.turno("en otra carpeta");
      expect(preguntas(deOtra)).toHaveLength(1);
      expect(corridos(otro.carpeta)).toEqual([]);
    } finally {
      otro.cerrar();
    }
  });

  it("en la terminal se contesta escribiendo `siempre`", async () => {
    let s!: Sesion;
    s = sesion(queCorre("docker ps", "docker ps").pedir, {
      permisosGuardados: archivo,
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") setImmediate(() => s.recibir("siempre"));
      },
    });
    await s.turno("uno");
    await s.turno("dos");

    expect(preguntas()).toHaveLength(1);
    expect(corridos()).toEqual(["docker", "docker"]);
  });

  it("uno roto en disco se ignora diciendolo, y se pregunta", async () => {
    for (const roto of [
      "{ esto no es json",
      JSON.stringify({ version: 1, carpetas: { [banco.carpeta]: ["../docker"] } }),
      JSON.stringify({ version: 1, carpetas: { "relativa/sin/raiz": ["docker"] } }),
      JSON.stringify({ version: 1, carpetas: { [banco.carpeta]: ["docker"] }, sobra: "x".repeat(300_000) }),
    ]) {
      writeFileSync(archivo, roto, "utf8");
      eventos.length = 0;
      let s!: Sesion;
      s = sesion(queCorre("docker ps").pedir, { permisosGuardados: archivo, alEvento: contestando(() => s, () => false) });
      await s.turno("corre docker");

      expect(preguntas(), roto.slice(0, 40)).toHaveLength(1);
      expect(textos("aviso").join("\n"), roto.slice(0, 40)).toContain(archivo);
    }
    expect(corridos()).toEqual([]);
  });

  it("sin nadie que conteste, lo guardado no se usa: el banco y el piloto siguen con la lista", async () => {
    writeFileSync(archivo, JSON.stringify({ version: 1, carpetas: { [banco.carpeta]: ["docker"] } }), "utf8");
    const s = sesion(queCorre("docker ps").pedir, { permisosGuardados: archivo, preguntar: false });
    await s.turno("corre docker");

    expect(corridos()).toEqual([]);
  });

  it("lo guardado para `docker` no vale para un `docker` escrito con su ruta: ese se pregunta", async () => {
    writeFileSync(archivo, JSON.stringify({ version: 1, carpetas: { [banco.carpeta]: ["docker"] } }), "utf8");
    let s!: Sesion;
    s = sesion(queCorre(`'${path.join(ruta.carpeta, "docker")}' ps`).pedir, {
      permisosGuardados: archivo,
      alEvento: contestando(() => s, () => false),
    });
    await s.turno("corre ese docker");

    expect(preguntas()).toHaveLength(1);
    expect(corridos()).toEqual([]);
  });

  it("`siempre` no contesta la pregunta de borrar, ni la de un programa escrito con su ruta", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "basura.txt" })]),
      contesta("", [llamada("correr", { comando: `'${path.join(ruta.carpeta, "docker")}' ps` })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const sinContestar: boolean[] = [];
    let s!: Sesion;
    s = sesion(modelo.pedir, {
      permisosGuardados: archivo,
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") {
          setImmediate(() => {
            sinContestar.push(s.responder("siempre"));
            s.responder(false);
          });
        }
      },
    });
    await s.turno("borra y corre");

    expect(sinContestar).toEqual([false, false]);
    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(true);
    expect(existsSync(archivo)).toBe(false);
  });
});

describe("fuera de la carpeta de trabajo: «si, y no volver a preguntar por esta carpeta»", () => {
  /**
   * [usuario, 02-11] Como el «Yes, and don't ask again» de Claude Code para archivos:
   * dura lo que la conversacion, no se guarda en disco. La pregunta dice la ruta real,
   * para que, y que alli no hay deshacer.
   */
  let fuera: string;
  beforeEach(() => {
    fuera = realpathSync.native(mkdtempSync(path.join(tmpdir(), "escuadron-fuera-")));
    writeFileSync(path.join(fuera, "a.txt"), "de fuera\n");
  });
  afterEach(() => rmSync(fuera, { recursive: true, force: true }));

  const escribeFuera = (...nombres: string[]): ModeloDeMentira =>
    new ModeloDeMentira(
      ...nombres.flatMap((nombre) => [
        contesta("", [llamada("escribir_archivo", { ruta: path.join(fuera, nombre), contenido: "hola" })]),
        contesta("", [llamada("terminar", { resumen: "Listo." })]),
      ]),
    );
  const preguntas = () => eventos.filter((e) => e.tipo === "permiso");

  it("la pregunta lleva la ruta real, si es para escribir, la carpeta y que no hay deshacer", async () => {
    let s!: Sesion;
    s = sesion(escribeFuera("n.md").pedir, {
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") setImmediate(() => s.responder(true));
      },
    });
    await s.turno("escribe fuera");

    expect(preguntas()).toHaveLength(1);
    expect(preguntas()[0]).toMatchObject({
      tipo: "permiso",
      detalle: expect.stringContaining(path.join(fuera, "n.md")),
      fuera: {
        herramienta: "escribir_archivo",
        rutas: [{ ruta: path.join(fuera, "n.md"), acceso: "escribir" }],
        carpetas: [fuera],
        guardable: true,
        aviso: expect.stringContaining("no hay deshacer"),
      },
    });
    expect(existsSync(path.join(fuera, "n.md"))).toBe(true);
  });

  for (const como of ["la ventana", "la terminal"] as const) {
    it(`desde ${como}: «siempre» vale para esa carpeta en esta conversacion, y no se guarda en disco`, async () => {
      const archivo = path.join(comandos, "permisos.json");
      let s!: Sesion;
      s = sesion(escribeFuera("uno.md", "dos.md").pedir, {
        permisosGuardados: archivo,
        alEvento: (e) => {
          eventos.push(e);
          if (e.tipo === "permiso") setImmediate(() => (como === "la ventana" ? s.responder("siempre") : s.recibir("siempre")));
        },
      });
      await s.turno("uno");
      await s.turno("dos: ya no pregunta");

      expect(preguntas()).toHaveLength(1);
      expect(existsSync(path.join(fuera, "uno.md"))).toBe(true);
      expect(existsSync(path.join(fuera, "dos.md"))).toBe(true);
      expect(existsSync(archivo)).toBe(false);
    });
  }

  it("sin nadie que conteste no se pregunta y no se toca nada", async () => {
    const s = sesion(escribeFuera("n.md").pedir, { preguntar: false });
    await s.turno("escribe fuera");

    expect(preguntas()).toHaveLength(0);
    expect(existsSync(path.join(fuera, "n.md"))).toBe(false);
  });

  it("una raiz de disco no se aprueba para siempre: `siempre` no la contesta", async () => {
    const raiz = path.parse(fuera).root;
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("listar", { carpeta: raiz })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const contestadas: boolean[] = [];
    let s!: Sesion;
    s = sesion(modelo.pedir, {
      alEvento: (e) => {
        eventos.push(e);
        if (e.tipo === "permiso") {
          setImmediate(() => {
            contestadas.push(s.responder("siempre"));
            s.responder(false);
          });
        }
      },
    });
    await s.turno("lista el disco");

    expect(preguntas()[0]).toMatchObject({ fuera: { guardable: false } });
    expect(contestadas).toEqual([false]);
  });
});

describe("cortar", () => {
  it("sin turno no hay nada que cortar; con turno, la primera vez corta y la segunda lo dice", async () => {
    const s = sesion(pedirQueEspera);
    expect(s.cortar()).toBe("nada");
    expect(s.ocupada).toBe(false);

    const respuestas: string[] = [];
    const turno = s.turno("piensa mucho");
    await new Promise((listo) => setImmediate(listo));
    expect(s.ocupada).toBe(true);
    respuestas.push(s.cortar(), s.cortar());
    await turno;

    expect(respuestas).toEqual(["cortado", "yaCortaba"]);
    expect(s.ocupada).toBe(false);
    expect(tipos()).toContain("cancelado");
    expect(tipos().at(-1)).toBe("listo");
  });
});

describe("el hilo se guarda al acabar cada turno", () => {
  it("con el mismo id en todos los turnos, y el titulo del primer encargo", async () => {
    const modelo = new ModeloDeMentira(contesta("uno"), contesta("dos"));
    const s = sesion(modelo.pedir);
    s.recibir("arregla   el\ncarrito");
    s.recibir("y ahora el pago");
    s.cerrarEntrada();
    await s.atender();

    expect(guardados).toHaveLength(2);
    expect(guardados[0]!.id).toBe(guardados[1]!.id);
    expect(guardados[0]!.titulo).toBe("arregla el carrito");
    expect(guardados[1]!.estado.mensajes.length).toBeGreaterThan(guardados[0]!.estado.mensajes.length);
    expect(s.hiloGuardado).toEqual({ id: guardados[0]!.id, carpeta: banco.carpeta });
    expect(eventos).toContainEqual({ tipo: "listo", hilo: guardados[0]!.id });
  });

  it("si no se puede guardar se dice UNA vez y la conversacion sigue", async () => {
    const modelo = new ModeloDeMentira(contesta("uno"), contesta("dos"));
    const s = sesion(modelo.pedir, {
      guardar: () => {
        throw new Error("disco lleno");
      },
    });
    s.recibir("uno");
    s.recibir("dos");
    s.cerrarEntrada();
    await s.atender();

    expect(modelo.llamadas).toBe(2);
    const avisos = textos("aviso").filter((t) => t.includes("No se pudo guardar el hilo"));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("disco lleno");
    expect(s.hiloGuardado).toBe(null);
    expect(eventos.filter((e) => e.tipo === "listo")).toEqual([
      { tipo: "listo", hilo: null },
      { tipo: "listo", hilo: null },
    ]);
  });

  it("un hilo retomado sigue guardandose con SU id, y el modelo ve lo de antes", async () => {
    const modelo = new ModeloDeMentira(contesta("antes"), contesta("despues"));
    const primera = sesion(modelo.pedir);
    await primera.turno("me llamo Ana");
    const hilo = guardados[0]!;

    const segunda = sesion(modelo.pedir);
    segunda.retomar(hilo);
    await segunda.turno("como me llamo?");

    expect(guardados[1]!.id).toBe(hilo.id);
    expect(guardados[1]!.creado).toBe(hilo.creado);
    expect(delUsuario(modelo).join("\n")).toContain("me llamo Ana");
  });

  /**
   * [auditoria, 15-11-2026] `estado()` y el titulo leen la marca de quien escribio
   * cada mensaje (`marcas.ts`), y una que no casa con su texto lanza. Se leian
   * fuera del `try` de `guardarElHilo`, y el fallo salia por el `finally` de
   * `turno`: sin `listo` (la ventana esperando para siempre) y `atender` muerto.
   */
  it("una marca que ya no casa con su mensaje se dice como aviso, y la conversacion sigue", async () => {
    const modelo = new ModeloDeMentira(contesta("Uno."), contesta("Dos."));
    const s = sesion(modelo.pedir);
    await s.turno("hola");
    // Un fallo del codigo que se salta el tipo: el texto de un mensaje marcado, cambiado a mano.
    (s.conversacion.mensajes[1] as { content: string }).content += " (cambiado)";

    expect(await s.turno("sigue")).toBe("Dos.");
    expect(eventos.filter((e) => e.tipo === "listo")).toHaveLength(2);
    const avisos = textos("aviso").filter((t) => t.includes("No se pudo guardar el hilo"));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain("no casa con su mensaje");
  });
});

describe("repintar un hilo guardado", () => {
  it("cada escritura sale con su cambio, y la de un archivo nuevo como nueva, igual que en vivo", () => {
    const cambio = (creado: boolean) => ({
      creado,
      anadidas: 2,
      quitadas: creado ? 0 : 1,
      tramos: [],
      sinEnsenar: 0,
      aproximado: false,
    });
    const escribe = { id: "c1", type: "function" as const, function: { name: "escribir_archivo", arguments: JSON.stringify({ ruta: "n.txt", contenido: "a\nb\n" }) } };
    // Con la forma y la linea de antes del 12-11 (`ediciones`, «en 1 edicion(es)»), a proposito:
    // un hilo guardado entonces se sigue repintando igual.
    const edita = { id: "c2", type: "function" as const, function: { name: "editar_archivo", arguments: JSON.stringify({ ruta: "v.txt", ediciones: [] }) } };
    const eventos = repasar(
      deUnHiloDeAntes([
        { role: "user", content: "Carpeta de trabajo: C:\\trabajo\n\nMensaje del usuario: hazlo" },
        { role: "assistant", content: null, tool_calls: [escribe, edita] },
        { role: "tool", tool_call_id: "c1", content: "Escrito n.txt (4 caracteres)" },
        { role: "tool", tool_call_id: "c2", content: "Editado v.txt: 1 sustitucion(es) en 1 edicion(es)." },
        { role: "assistant", content: "Listo." },
      ]),
      [],
      // Por la posicion del resultado; una que no es de un resultado no se pinta en ningun sitio.
      [
        { mensaje: 2, cambio: cambio(true) },
        { mensaje: 3, cambio: cambio(false) },
        { mensaje: 4, cambio: cambio(false) },
      ],
    );
    const herramientas = eventos.flatMap((e) => (e.tipo === "herramienta" ? [e] : []));
    const resultados = eventos.flatMap((e) => (e.tipo === "resultado" ? [e] : []));
    expect(herramientas.map((h) => h.archivoNuevo)).toEqual([true, undefined]);
    expect(resultados.map((r) => r.cambio?.creado)).toEqual([true, false]);
  });

  it("un hilo sin cambios guardados (de antes del 03-11) sale como siempre", () => {
    const eventos = repasar(deUnHiloDeAntes([
      { role: "user", content: "hazlo" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "escribir_archivo", arguments: '{"ruta":"n.txt","contenido":"a"}' } }],
      },
      { role: "tool", tool_call_id: "c1", content: "Escrito n.txt (1 caracteres)" },
    ]));
    const resultado = eventos.find((e) => e.tipo === "resultado");
    expect(resultado && "cambio" in resultado).toBe(false);
  });

  it("el aviso de cambio de modelo no sale como si lo hubiera escrito la persona", () => {
    const cambio = notaDeCambioDeModelo("nvidia/nemotron-3-ultra-550b-a55b", "z-ai/glm-5.3");
    const eventos = repasar(deUnHiloDeAntes([
      { role: "user", content: "Carpeta de trabajo: C:\\trabajo\n\nMensaje del usuario: hola" },
      { role: "assistant", content: "Hola." },
      { role: "user", content: `${cambio}\n\neres nemotron?` },
      { role: "assistant", content: "Soy GLM." },
      // Con el turno anterior muerto sin respuesta, los avisos van en el mismo mensaje.
      { role: "user", content: `y ahora\n\n${cambio}\n\n${TRAS_UN_CORTE.error}\n\nMensaje nuevo del usuario: sigue` },
      { role: "assistant", content: "Sigo." },
    ]));
    const escrito = eventos.flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    expect(escrito).toEqual(["hola", "eres nemotron?", "y ahora", "sigue"]);
  });

  it("lo que se le dice cuando su llamada llega como texto tampoco", async () => {
    const modelo = new ModeloDeMentira(
      contesta('<tool_call>{"name": "listar", "arguments": {}}</tool_call>'),
      contesta("No hay nada."),
    );
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "modelo-a");
    await conversacion.turno("que hay aqui?", { maxPasos: 8 });

    const eventos = repasar(conversacion.estado()!.mensajes);
    expect(eventos.flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []))).toEqual(["que hay aqui?"]);
  });

  it("el aviso de un turno cortado tampoco, sea de quien sea el turno y haya tocado o no", async () => {
    // El aviso lo escribe el bucle, no esta prueba: si un dia se arma con otro
    // texto, `repasar` tiene que seguir reconociendolo.
    const escribe = contesta("", [llamada("escribir_archivo", { ruta: "x.txt", contenido: "x\n" })]);
    const a = new ModeloDeMentira(contesta("uno"), contesta("dos"), contesta("tres"), contesta("cuatro"));
    const falla = (...antes: ReturnType<typeof contesta>[]): Pedir => new ModeloDeMentira(...antes).pedir;
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    const turno = (texto: string, senal?: AbortSignal) =>
      conversacion.turno(texto, { maxPasos: 8, ...(senal ? { senal } : {}) });
    const cortado = new AbortController();
    cortado.abort();

    await turno("t1");
    conversacion.cambiarModelo("modelo-b", falla()); // de otro, sin tocar
    await turno("t2");
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno("t3");
    await turno("t4", cortado.signal); // suyo, sin tocar
    await turno("t5");
    conversacion.cambiarModelo("modelo-b", falla(escribe)); // de otro, tocando
    await turno("t6");
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno("t7");

    const escrito = repasar(conversacion.estado()!.mensajes).flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    expect(escrito).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7"]);
  });
});

describe("repintar un hilo guardado: cada resultado falla o no como en vivo", () => {
  // [visto al revisar A y B, 07-11] `repasar` decidia `fallo` solo con
  // `startsWith("ERROR")`; en vivo tambien cuenta el codigo de un `correr` (sin lo que
  // paso a segundo plano). Al reabrir, un `correr` que acabo con 1 salia pintado como bien.
  it("un `correr` que acabo con 1 sale como fallo; con 0, o en segundo plano, no; y un `ERROR`, si", async () => {
    const correr = (comando: string, plazo?: number) =>
      contesta("", [llamada("correr", { comando, ...(plazo ? { plazo } : {}) })]);
    const modelo = new ModeloDeMentira(
      correr(`node -e "process.exitCode = 1"`),
      correr(`node -e "console.log('ok')"`),
      correr(`node -e "setTimeout(() => {}, 2500)"`, 1),
      contesta("", [llamada("leer_archivo", { ruta: "no-esta.txt" })]),
      contesta("Hecho."),
    );
    try {
      await sesion(modelo.pedir).turno("corre eso");
    } finally {
      await banco.caja.pararSegundoPlano();
    }
    const fallos = (de: EventoDeSesion[]) => de.flatMap((e) => (e.tipo === "resultado" ? [[e.nombre, e.datos.fallo]] : []));
    const enVivo = fallos(eventos);
    expect(enVivo).toEqual([["correr", true], ["correr", false], ["correr", false], ["leer_archivo", true]]);
    expect(fallos(repasar(guardados.at(-1)!.estado.mensajes))).toEqual(enVivo);
  }, 30_000);
});

describe("repintar un hilo guardado: el cierre sale las mismas veces que en vivo", () => {
  // [medido, 28-09-2026, en la ventana con un proveedor de mentira] Un texto y
  // un `terminar` con ese mismo resumen salian una vez en vivo (`a578e1a`) y
  // dos al reabrir el hilo: `repasar` pintaba el texto y el resumen sin
  // compararlos. Cada caso corre el turno de verdad y repinta lo que se guardo,
  // para que las dos caras no puedan seguir reglas distintas.

  /** Lo que el modelo dijo y la ventana ensena en vivo: su prosa y, si no la repite, el resumen de «Hecho». */
  const enVivo = (): string[] =>
    eventos.flatMap((e) =>
      e.tipo === "textoFin" ? [e.texto] : e.tipo === "fin" && !e.resumenYaEnsenado ? [e.resumen.trim()] : [],
    );
  /** Lo mismo al reabrir: sin «Hecho» (el historial no guarda lo que costo), todo sale como prosa. */
  const alReabrir = (): string[] =>
    repasar(guardados.at(-1)!.estado.mensajes).flatMap((e) => (e.tipo === "textoFin" ? [e.texto] : []));
  const cierra = async (...guion: ReturnType<typeof contesta>[]): Promise<void> => {
    await sesion(new ModeloDeMentira(...guion).pedir).turno("crea x.md");
  };
  const escribe = () => contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]);

  it.each([
    ["tal cual", "CIERRE-TRES: creado x.md", "CIERRE-TRES: creado x.md"],
    ["con espacios de mas alrededor", "\n  CIERRE-TRES: creado x.md  \n", "  CIERRE-TRES: creado x.md\n"],
  ])("texto y `terminar` con ese mismo resumen (%s): una sola vez", async (_, texto, resumen) => {
    await cierra(contesta(texto, [llamada("terminar", { resumen })]));
    expect(alReabrir()).toEqual(["CIERRE-TRES: creado x.md"]);
    expect(enVivo()).toEqual(alReabrir());
  });

  // Guardian: ya pasaba con el codigo viejo. Un resumen que EMPIEZA por el
  // texto no es el mismo: una comparacion floja se lo comeria.
  it("texto y `terminar` con un resumen distinto: salen los dos", async () => {
    await cierra(contesta("CIERRE-TRES: creado x.md", [llamada("terminar", { resumen: "CIERRE-TRES: creado x.md y visto." })]));
    expect(alReabrir()).toEqual(["CIERRE-TRES: creado x.md", "CIERRE-TRES: creado x.md y visto."]);
    expect(enVivo()).toEqual(alReabrir());
  });

  // Guardianes: ya pasaban con el codigo viejo.
  it("`terminar` sin texto: su resumen sale", async () => {
    await cierra(contesta("", [llamada("terminar", { resumen: "CIERRE-TRES: creado x.md" })]));
    expect(alReabrir()).toEqual(["CIERRE-TRES: creado x.md"]);
    expect(enVivo()).toEqual(alReabrir());
  });

  it("el cierre con texto, sin `terminar`, tras trabajar: una vez", async () => {
    await cierra(escribe(), contesta("CIERRE-TRES: creado x.md"));
    expect(alReabrir()).toEqual(["CIERRE-TRES: creado x.md"]);
    expect(enVivo()).toEqual(alReabrir());
  });

  // [bug (a) del handoff] Texto con herramientas seguido de `terminar` con ese mismo
  // texto en el paso siguiente: sale UNA sola vez, en vivo y al reabrir.
  it("texto con herramientas y `terminar` con ese texto en la respuesta siguiente: una sola vez, igual en vivo y al reabrir", async () => {
    await cierra(
      contesta("CIERRE-TRES: creado x.md", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
      contesta("", [llamada("terminar", { resumen: "CIERRE-TRES: creado x.md" })]),
    );
    expect(alReabrir()).toEqual(["CIERRE-TRES: creado x.md"]);
    expect(enVivo()).toEqual(alReabrir());
  });

  it("si hubo otro texto en medio antes de `terminar`, el resumen distinto al ultimo texto si sale", async () => {
    await cierra(
      contesta("Paso uno.", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
      contesta("Paso dos.", [llamada("leer_archivo", { ruta: "x.md" })]),
      contesta("", [llamada("terminar", { resumen: "Paso uno." })]),
    );
    expect(alReabrir()).toEqual(["Paso uno.", "Paso dos.", "Paso uno."]);
    expect(enVivo()).toEqual(alReabrir());
  });

  it("en un turno nuevo, un `terminar` con el mismo texto del turno anterior si sale", async () => {
    const modelo = new ModeloDeMentira(
      contesta("Listo.", [llamada("terminar", { resumen: "Listo." })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const s = sesion(modelo.pedir);
    await s.turno("uno");
    await s.turno("dos");
    expect(alReabrir()).toEqual(["Listo.", "Listo."]);
    expect(enVivo()).toEqual(alReabrir());
  });

  // [bug (c) del handoff] `terminar` sin `resumen` (o en blanco) no ensena `(sin resumen)` en vivo.
  it.each([
    ["sin campo resumen", {}],
    ["resumen en blanco", { resumen: "   " }],
  ])("`terminar` valido (%s): sin `(sin resumen)` en vivo e igual al reabrir", async (_, args) => {
    await cierra(escribe(), contesta("", [llamada("terminar", args)]));
    expect(enVivo()).toEqual([]);
    expect(alReabrir()).toEqual(enVivo());
  });
});

describe("repintar un hilo guardado: un `terminar` que no cerro sale como en vivo", () => {
  // [bug (b) del handoff, desde el 28-09; arreglado el 11-11] En vivo, un `terminar`
  // frenado pinta su fila con el freno, y su resumen no sale; al reabrir, `repasar`
  // ensenaba ese resumen como prosa --«Arreglado.», escrito a ciegas-- y no el freno.

  /** Lo que se ve, en orden: la prosa, el resumen de «Hecho» si no esta ya arriba, y cada fila con lo que dijo. */
  const pintado = (de: EventoDeSesion[]): string[] =>
    de.flatMap((e) => {
      if (e.tipo === "textoFin") return [`texto: ${e.texto}`];
      if (e.tipo === "fin" && !e.resumenYaEnsenado) return [`texto: ${e.resumen.trim()}`];
      if (e.tipo === "herramienta") return [`fila: ${e.nombre} ${e.pista}`];
      if (e.tipo === "resultado") return [`${e.datos.fallo ? "falla" : "bien"}: ${e.texto}`];
      return [];
    });
  const alReabrir = (): string[] => pintado(repasar(guardados.at(-1)!.estado.mensajes));

  it.each([
    [
      "el de «sin correr»",
      [
        contesta("", [llamada("escribir_archivo", { ruta: "x.js", contenido: "1\n" })]),
        contesta("", [llamada("terminar", { resumen: "Hecho y probado." })]),
        contesta("", [llamada("terminar", { resumen: "Lo dejo sin correr." })]),
      ],
      "Hecho y probado.",
    ],
    [
      "el de una herramienta que fallo en la misma respuesta",
      [
        contesta("", [llamada("escribir_archivo", { ruta: "c.txt", contenido: "uno\n" })]),
        contesta("", [
          llamada("editar_archivo", { ruta: "c.txt", viejo: "no esta aqui", nuevo: "dos" }),
          llamada("terminar", { resumen: "Arreglado." }),
        ]),
        contesta("", [llamada("terminar", { resumen: "No pude: el texto no estaba." })]),
      ],
      "Arreglado.",
    ],
  ])("frenado (%s): la fila del freno, y su resumen no sale", async (_, guion, aCiegas) => {
    await sesion(new ModeloDeMentira(...guion).pedir).turno("hazlo");

    // Que la prueba no sea vacia: en vivo hay freno, y su resumen no se ve.
    expect(pintado(eventos)).toContain("fila: terminar sin ejecutar");
    expect(pintado(eventos)).not.toContain(`texto: ${aCiegas}`);
    expect(alReabrir()).toEqual(pintado(eventos));
  }, 30_000);

  it("dos `terminar` en la misma respuesta: al reabrir sale solo el resumen del que cerro", async () => {
    await sesion(
      new ModeloDeMentira(
        contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
        contesta("", [llamada("terminar", { resumen: "Uno." }), llamada("terminar", { resumen: "Dos." })]),
      ).pedir,
    ).turno("hazlo");

    expect(pintado(eventos)).toContain("texto: Uno.");
    expect(alReabrir()).toEqual(pintado(eventos));
  });

  // Guardian: ya pasaba con el codigo viejo. El cierre de siempre sigue saliendo.
  it("el `terminar` que cierra sigue ensenando su resumen", async () => {
    await sesion(
      new ModeloDeMentira(
        contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
        contesta("", [llamada("terminar", { resumen: "Creado x.md." })]),
      ).pedir,
    ).turno("hazlo");

    expect(alReabrir()).toContain("texto: Creado x.md.");
    expect(alReabrir()).toEqual(pintado(eventos));
  });

  // Guardian de los hilos ya guardados: llevan «Turno cerrado.» escrito tal cual, y si
  // la frase del bucle cambiara, su cierre dejaria de salir.
  it("un hilo de antes, escrito a mano, sigue ensenando su cierre", () => {
    const repintado = repasar(deUnHiloDeAntes([
      { role: "user", content: "Carpeta de trabajo: C:\\trabajo\n\nMensaje del usuario: hazlo" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "terminar", arguments: JSON.stringify({ resumen: "Hecho." }) } }],
      },
      { role: "tool", tool_call_id: "c1", content: "Turno cerrado." },
    ]));
    expect(repintado.flatMap((e) => (e.tipo === "textoFin" ? [e.texto] : []))).toEqual(["Hecho."]);
  });

  // [bug (c) del handoff] Un `terminar` con JSON cortado no cierra con `(sin resumen)`:
  // se rechaza por argumentos cortados y al reabrir se pinta igual que en vivo.
  it("`terminar` con JSON cortado no cierra y al reabrir sale la misma fila que en vivo", async () => {
    const rota = {
      id: "call_terminar_roto",
      type: "function" as const,
      function: { name: "terminar", arguments: '{"resumen": "Se corto antes de cerrar' },
    };
    await sesion(
      new ModeloDeMentira(
        contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
        contesta("", [rota]),
        contesta("", [llamada("terminar", { resumen: "Creado x.md." })]),
      ).pedir,
    ).turno("hazlo");

    expect(pintado(eventos)).toContain("fila: terminar argumentos cortados");
    expect(pintado(eventos)).not.toContain("texto: (sin resumen)");
    expect(pintado(eventos)).toContain("texto: Creado x.md.");
    expect(alReabrir()).toEqual(pintado(eventos));
  });

  it("`leer_archivo` con `simbolo` usa `ruta` como pista tanto en vivo como al reabrir", async () => {
    writeFileSync(path.join(banco.carpeta, "a.ts"), "export function saludar() {\n  return 'hola';\n}\n", "utf8");
    await sesion(
      new ModeloDeMentira(
        contesta("", [llamada("leer_archivo", { ruta: "a.ts", simbolo: "saludar" })]),
        contesta("Ya lo vi."),
      ).pedir,
    ).turno("mira saludar");

    expect(pintado(eventos)).toContain("fila: leer_archivo a.ts");
    expect(pintado(eventos)).not.toContain("fila: leer_archivo saludar");
    expect(alReabrir()).toEqual(pintado(eventos));
  });
});

describe("el modo (Auto / Plan) se cambia entre turnos", () => {
  // [usuario, 25-09-2026] El selector «Auto / Plan» de la ventana. La sesion es
  // quien lleva el turno: el modo es suyo, como la cola y el corte.
  it("el turno siguiente va en el modo nuevo: en Plan no escribe; de vuelta en Auto, si", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "plan.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Te propongo crear plan.txt." })]),
      contesta("", [llamada("escribir_archivo", { ruta: "auto.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Creado." })]),
    );
    const s = sesion(modelo.pedir);
    expect(s.soloPlan).toBe(false);
    s.cambiarModo(true);
    expect(s.soloPlan).toBe(true);
    await s.turno("crea plan.txt");
    s.cambiarModo(false);
    await s.turno("crea auto.txt");

    expect(eventos.flatMap((e) => (e.tipo === "inicio" ? [e.soloPlan] : []))).toEqual([true, false]);
    expect(existsSync(path.join(banco.carpeta, "plan.txt"))).toBe(false);
    expect(existsSync(path.join(banco.carpeta, "auto.txt"))).toBe(true);
  });

  it("arranca en el de `base` (el `--plan` de la app y de la CLI)", () => {
    const s = sesion(new ModeloDeMentira().pedir, { base: { maxPasos: 8, soloPlan: true } });
    expect(s.soloPlan).toBe(true);
  });

  it("con un turno en marcha no se cambia: ese turno es de un modo", async () => {
    const s = sesion(pedirQueEspera);
    const turno = s.turno("piensa mucho");
    await new Promise((listo) => setImmediate(listo));
    expect(() => s.cambiarModo(true)).toThrow(/turno en marcha/);
    expect(s.soloPlan).toBe(false);
    s.cortar();
    await turno;
    // Acabado el turno, si.
    s.cambiarModo(true);
    expect(s.soloPlan).toBe(true);
  });
});

describe("repintar un hilo guardado, con cambios de modo", () => {
  it("el aviso de cambio de modo no sale como si lo hubiera escrito la persona", () => {
    const aPlan = notaDeCambioDeModo(true);
    const aAuto = notaDeCambioDeModo(false);
    const cambio = notaDeCambioDeModelo("modelo-a", "modelo-b");
    const eventos = repasar(deUnHiloDeAntes([
      { role: "user", content: "Carpeta de trabajo: C:\trabajo\n\nMensaje del usuario: hola" },
      { role: "assistant", content: "Hola." },
      { role: "user", content: `${aPlan}\n\ncomo lo harias?` },
      { role: "assistant", content: "Asi." },
      // Con los dos cambios y el turno anterior muerto, los avisos van juntos.
      { role: "user", content: `hazlo\n\n${cambio}\n\n${aAuto}\n\n${TRAS_UN_CORTE.error}\n\nMensaje nuevo del usuario: ya` },
      { role: "assistant", content: "Hecho." },
    ]));
    const escrito = eventos.flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    expect(escrito).toEqual(["hola", "como lo harias?", "hazlo", "ya"]);
  });
});

// Con git de verdad: con la maquina cargada no cabe en los 5 s de siempre (ver `puntos.test.ts`).
describe("volver a un punto (el boton de cada mensaje en la ventana)", { timeout: 30_000 }, () => {
  // [usuario, 25-09-2026] Fase 6.3. La sesion es quien sabe si hay un turno en
  // marcha, y quien se lo dice a todas las caras: una ventana que recarga, u
  // otra abierta, tienen que ver que la carpeta volvio atras.
  let almacenes: string;
  beforeEach(() => (almacenes = mkdtempSync(path.join(tmpdir(), "escuadron-almacenes-"))));
  afterEach(() => rmSync(almacenes, { recursive: true, force: true, maxRetries: 3 }));

  const escribe = (ruta: string) => contesta("", [llamada("escribir_archivo", { ruta, contenido: "# x\n" })]);
  const termina = () => contesta("", [llamada("terminar", { resumen: "Ya." })]);
  const existe = (ruta: string) => existsSync(path.join(banco.carpeta, ruta));
  const conGit = (pedir: Pedir): Sesion => conRed(pedir, new Puntos(banco.carpeta, { almacenes }));
  const conRed = (pedir: Pedir, red: RedDeSeguridad): Sesion =>
    new Sesion(new Conversacion(banco.caja, pedir, "(de mentira)", red), {
      carpeta: banco.carpeta,
      base: { maxPasos: 8 },
      preguntar: true,
      alEvento: (e) => eventos.push(e),
      guardar: (hilo) => guardados.push(idaYVuelta(hilo)),
      carpetaDeComandos: comandos,
    });
  const elPunto = (): string => eventos.flatMap((e) => (e.tipo === "punto" ? [e.punto] : []))[0]!;

  it("se dice a todas las caras: `deshecho` al volver y `rehecho` al rehacer", async () => {
    // Lo que se prueba es la sesion: con la red en memoria (`RedEnMemoria`), que
    // devuelve el disco sin git. Con git, el turno, deshacer y rehacer eran 24 ordenes.
    const s = conRed(new ModeloDeMentira(escribe("nuevo.md"), termina()).pedir, new RedEnMemoria(banco.carpeta));
    await s.turno("crea nuevo.md");

    expect(s.cambiosAlVolver(elPunto())).toMatchObject({ cambios: { rutas: ["nuevo.md"] } });
    const vuelta = s.volverA(elPunto());
    const deshecho = eventos.at(-1);

    expect(vuelta).toMatchObject({ tipo: "deshecho" });
    expect(deshecho).toMatchObject({ tipo: "deshecho", antesDe: "crea nuevo.md", cambios: { rutas: ["nuevo.md"] } });
    expect(existe("nuevo.md")).toBe(false);
    if (deshecho?.tipo !== "deshecho") throw new Error("no llego `deshecho`");

    s.volverA(deshecho.rescate);
    expect(eventos.at(-1)).toMatchObject({ tipo: "rehecho", rescate: deshecho.rescate, cambios: { rutas: ["nuevo.md"] } });
    expect(existe("nuevo.md")).toBe(true);
  });

  it("lo que no se puede no emite nada: la cara recibe el motivo", async () => {
    const s = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()).pedir);
    await s.turno("crea nuevo.md");
    const antes = eventos.length;

    expect(s.volverA("0".repeat(40))).toHaveProperty("motivo");
    expect(eventos.length).toBe(antes);
    expect(existe("nuevo.md")).toBe(true);
  });

  it("con un turno en marcha, no: aunque el punto valga", async () => {
    const modelo = new ModeloDeMentira(escribe("nuevo.md"), termina());
    let lento = false;
    const s = conGit((mensajes, contexto) => (lento ? pedirQueEspera(mensajes, contexto) : modelo.pedir(mensajes, contexto)));
    await s.turno("crea nuevo.md");
    lento = true;
    const turno = s.turno("piensa mucho");
    await new Promise((listo) => setImmediate(listo));

    expect(s.ocupada).toBe(true);
    expect(s.volverA(elPunto())).toEqual({ motivo: expect.stringContaining("turno en marcha") });
    expect(s.cambiosAlVolver(elPunto())).toEqual({ motivo: expect.stringContaining("turno en marcha") });
    s.cortar();
    await turno;
    expect(existe("nuevo.md")).toBe(true);
  });

  it("volver guarda el hilo: cerrar la app antes del mensaje siguiente no pierde el aviso", async () => {
    const s = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina()).pedir);
    await s.turno("crea nuevo.md");
    const antes = guardados.length;
    s.volverA(elPunto());

    expect(guardados.length).toBe(antes + 1);
    expect(guardados.at(-1)!.estado.deshecho).toMatchObject({ antesDe: "crea nuevo.md", rutas: ["nuevo.md"] });
    expect(guardados.at(-1)!.estado.puntos).toEqual([{ punto: elPunto(), mensaje: 0, antesDe: "crea nuevo.md" }]);
  });

  it("repintar un hilo con puntos pone cada uno detras de su mensaje: ahi cuelga la ventana el boton", () => {
    const punto = "a".repeat(40);
    const eventos = repasar(
      deUnHiloDeAntes([
        { role: "user", content: "Carpeta de trabajo: C:\\trabajo\n\nMensaje del usuario: hola" },
        { role: "assistant", content: "Hola." },
        { role: "user", content: "crea x" },
        { role: "assistant", content: "Hecho." },
      ]),
      [{ punto, mensaje: 2, antesDe: "crea x" }],
    );
    expect(eventos.map((e) => (e.tipo === "usuario" ? `usuario:${e.texto}` : e.tipo))).toEqual([
      "usuario:hola", "textoFin", "listo", "usuario:crea x", "punto", "textoFin", "listo",
    ]);
    expect(eventos.find((e) => e.tipo === "punto")).toEqual({ tipo: "punto", punto });
  });

  it("repintar un hilo con horas pone la de cada mensaje en su `usuario`: de ahi el «Hace 26 minutos»", () => {
    const cuando = "2026-11-18T10:00:00.000Z";
    const eventos = repasar(
      deUnHiloDeAntes([
        { role: "user", content: "Carpeta de trabajo: C:\\trabajo\n\nMensaje del usuario: hola" },
        { role: "assistant", content: "Hola." },
        { role: "user", content: "crea x" },
        { role: "assistant", content: "Hecho." },
      ]),
      [],
      [],
      [{ mensaje: 2, cuando }],
    );
    // El primero no tiene: un hilo de antes del 18-11, o uno de antes de guardarlas.
    expect(eventos.filter((e) => e.tipo === "usuario")).toEqual([
      { tipo: "usuario", texto: "hola" },
      { tipo: "usuario", texto: "crea x", cuando },
    ]);
  });

  it("en vivo, el mensaje lleva la hora en que se escribio, y el hilo la guarda", async () => {
    const antes = Date.now();
    const s = sesion(new ModeloDeMentira(contesta("Hola.")).pedir);
    s.mensaje("hola");
    s.cerrarEntrada();
    await s.atender();
    const usuario = eventos.find((e) => e.tipo === "usuario");
    const cuando = usuario?.tipo === "usuario" ? usuario.cuando : undefined;
    expect(cuando && new Date(cuando).toISOString()).toBe(cuando);
    expect(Date.parse(cuando!)).toBeGreaterThanOrEqual(antes);
    expect(guardados.at(-1)!.estado.horas).toHaveLength(1);
  });

  it("repintar el hilo no le ensena a la persona la nota de deshacer como suya", async () => {
    const s = conGit(new ModeloDeMentira(escribe("nuevo.md"), termina(), contesta("Vale.")).pedir);
    await s.turno("crea nuevo.md");
    s.volverA(elPunto());
    await s.turno("y ahora?");

    const escrito = repasar(s.conversacion.mensajes.slice(1)).flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    expect(escrito).toEqual(["crea nuevo.md", "y ahora?"]);
  });
});

describe("los archivos adjuntos (el «+» de la ventana)", () => {
  const adjuntos = [
    { nombre: "notas.txt", contenido: "linea uno\nlinea dos\n" },
    { nombre: "datos.csv", contenido: "a,b\n1,2\n3,4\n" },
  ];

  it("el modelo ve su contenido; la persona, lo que escribio y una ficha por archivo, en vivo y al repintar", async () => {
    const modelo = new ModeloDeMentira(contesta("Visto."));
    const s = sesion(modelo.pedir);
    s.mensaje("resume esto", adjuntos);
    s.cerrarEntrada();
    await s.atender();

    const visto = delUsuario(modelo).join("\n");
    expect(visto).toContain("resume esto");
    expect(visto).toContain("linea uno\nlinea dos");
    expect(visto).toContain("1,2\n3,4");
    const ficha = { tipo: "usuario", texto: "resume esto", adjuntos: [{ nombre: "notas.txt", lineas: 2 }, { nombre: "datos.csv", lineas: 3 }] };
    // En vivo, con su hora; repintado sin `horas`, sin ella.
    expect(eventos.filter((e) => e.tipo === "usuario")).toEqual([{ ...ficha, cuando: expect.any(String) as unknown }]);
    expect(repasar(s.conversacion.mensajes.slice(1)).filter((e) => e.tipo === "usuario")).toEqual([ficha]);
  });

  it("solo archivos, sin texto: es un turno, y el hilo se titula con sus nombres", async () => {
    const modelo = new ModeloDeMentira(contesta("Visto."));
    const s = sesion(modelo.pedir);
    s.mensaje("", adjuntos);
    s.cerrarEntrada();
    await s.atender();

    expect(modelo.llamadas).toBe(1);
    expect(eventos.filter((e) => e.tipo === "usuario")).toEqual([
      { tipo: "usuario", texto: "", adjuntos: [{ nombre: "notas.txt", lineas: 2 }, { nombre: "datos.csv", lineas: 3 }], cuando: expect.any(String) as unknown },
    ]);
    expect(guardados[0]!.titulo).toBe("notas.txt, datos.csv");
  });
});

describe("la ficha de la carpeta (el inicio de la ventana en el tema oscuro)", () => {
  // Lo que la ventana ensena antes del primer mensaje: que puede hacer el agente
  // AQUI. Cada linea sale de lo que la maquina hace de verdad, no de un texto
  // fijo: si la ficha dijera algo que la caja no cumple, mentiria a la persona.
  let datos: string;
  let archivo: string;
  beforeEach(() => {
    datos = mkdtempSync(path.join(tmpdir(), "escuadron-ficha-"));
    archivo = path.join(datos, "permisos.json");
  });
  afterEach(() => rmSync(datos, { recursive: true, force: true }));

  it("la lista blanca, lo aprobado en ESTA carpeta y lo que prohibe su escuadron.json (un allow no cuenta)", () => {
    writeFileSync(
      path.join(banco.carpeta, "escuadron.json"),
      JSON.stringify({ permisos: { deny: ["correr(npm publish *)"], allow: ["correr(*)"] } }),
    );
    aprobarParaSiempre(banco.carpeta, ["docker"], archivo);
    aprobarParaSiempre(datos, ["cargo"], archivo);
    const ficha = sesion(new ModeloDeMentira().pedir, { permisosGuardados: archivo }).ficha();

    expect(ficha.raiz).toBe(banco.caja.raiz);
    expect(ficha.programas).toEqual([...PERMITIDOS]);
    expect(ficha.aprobados).toEqual(["docker"]);
    expect(ficha.prohibe).toEqual(["correr(npm publish *)"]);
    expect(ficha.nodeEncerrado).toBe(banderasDeCaja(banco.caja.raiz).length > 0);
  });

  it("se lee otra vez cada vez: un escuadron.json cambiado entre conversaciones se ve", () => {
    const s = sesion(new ModeloDeMentira().pedir, { permisosGuardados: archivo });
    expect(s.ficha().prohibe).toEqual([]);
    expect(s.ficha().aprobados).toEqual([]);
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ permisos: { deny: ["borrar"] } }));
    aprobarParaSiempre(banco.carpeta, ["make"], archivo);

    expect(s.ficha().prohibe).toEqual(["borrar"]);
    expect(s.ficha().aprobados).toEqual(["make"]);
  });

  it("deshacer solo se promete con puntos de retorno y git en el equipo; si no, dice por que", () => {
    const conRed = (git: string): Sesion =>
      new Sesion(new Conversacion(banco.caja, new ModeloDeMentira().pedir, "(de mentira)", new Puntos(banco.carpeta, { almacenes: datos, git })), {
        carpeta: banco.carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento: (e) => eventos.push(e),
        permisosGuardados: archivo,
      });

    expect(sesion(new ModeloDeMentira().pedir, { permisosGuardados: archivo }).ficha().deshacer).toMatch(/punto/);
    expect(conRed("git-que-no-existe-en-ningun-equipo").ficha().deshacer).toMatch(/git/);
    expect(conRed("git").ficha().deshacer).toBeNull();
  });
});

/**
 * Otro motor detras de la misma sesion (plan de la sesion de Claude Code, 16-11):
 * la sesion no sabe cual lleva la conversacion. Uno de mentira, con lo justo de
 * `Motor`, como sera el de Claude Code: no guarda hilo y su ficha la dice el.
 */
describe("una sesion con otro motor (Motor, src/motor.ts)", () => {
  const motor = (texto: string): Motor => ({
    turno: async (_encargo, opciones) => {
      opciones?.alEvento?.({ tipo: "textoFin", paso: 1, texto });
      return texto;
    },
    estado: () => null,
    retomar: () => {
      throw new Error("este motor no guarda hilo");
    },
    cambiosAlVolver: () => ({ motivo: "sin puntos de retorno" }),
    volverA: () => ({ motivo: "sin puntos de retorno" }),
    ficha: (aprobados) => ({
      raiz: banco.carpeta, programas: [], aprobados, nodeEncerrado: false, deshacer: "sin puntos de retorno", prohibe: [], motor: "claude",
    }),
    cerrar: () => {},
  });
  const conMotor = (m: Motor, opciones: Partial<OpcionesDeSesion> = {}): Sesion<Motor> =>
    new Sesion(m, {
      carpeta: banco.carpeta,
      preguntar: true,
      alEvento: (e) => eventos.push(e),
      guardar: (hilo) => guardados.push(idaYVuelta(hilo)),
      carpetaDeComandos: comandos,
      ...opciones,
    });

  it("con un motor que no guarda estado, el turno acaba en listo sin hilo, no escribe nada y no avisa de que no pudo", async () => {
    const s = conMotor(motor("hecho"));

    expect(await s.turno("hola")).toBe("hecho");
    expect(guardados).toEqual([]);
    expect(eventos.at(-1)).toEqual({ tipo: "listo", hilo: null });
    // Que no guarde es lo esperado de este motor, no un fallo que contarle a la persona.
    expect(textos("aviso")).toEqual([]);
    expect(s.hiloAbierto).toBeNull();
  });

  it("la ficha es la del motor, con lo aprobado en ESTA carpeta", () => {
    const datos = mkdtempSync(path.join(tmpdir(), "escuadron-ficha-motor-"));
    try {
      const archivo = path.join(datos, "permisos.json");
      aprobarParaSiempre(banco.carpeta, ["docker"], archivo);
      aprobarParaSiempre(datos, ["cargo"], archivo);
      const ficha = conMotor(motor("x"), { permisosGuardados: archivo }).ficha();

      expect(ficha.motor).toBe("claude");
      expect(ficha.aprobados).toEqual(["docker"]);
    } finally {
      rmSync(datos, { recursive: true, force: true });
    }
  });
});
