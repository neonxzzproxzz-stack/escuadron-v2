/**
 * El bucle, probado ENTERO sin gastar una sola llamada al API.
 *
 * Eso lo permite inyectar `pedir` en el constructor. Es la primera pieza que se
 * monta en un proyecto asi: sin ella, cada comprobacion del bucle cuesta
 * minutos de espera y dinero, y entonces se comprueba poco.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Banco, ModeloDeMentira, PathDePrueba, contesta, deAntes, deTipo, idaYVuelta, llamada } from "./banco.js";
import { DESCRIPCION_MAX, eventosRotos } from "../src/eventos.js";
import { LIMITE_HISTORIAL, historialRoto, tamano } from "../src/historial.js";
import { repasar } from "../src/sesion.js";
import {
  CORTADA,
  CORTADAS_SEGUIDAS_MAX,
  Conversacion,
  EMPUJE,
  INICIO_DEL_CAMBIO,
  INICIO_DEL_MODO,
  TRAS_UN_CORTE,
  VACIAS_SEGUIDAS_MAX,
  estadoDelTurno,
  normalizarPlan,
  notaDeCambioDeModelo,
  planesGratis,
  umbralDeAviso,
  verificaAlgo,
} from "../src/bucle.js";
import { esquemaParaElModelo } from "../src/herramientas.js";
import { reglaQueBloquea } from "../src/permisos.js";
import type { Pedir, PeticionDePermiso, Respuesta } from "../src/bucle.js";
import type { Evento } from "../src/eventos.js";
import type { Mensaje, MensajeSaliente } from "../src/historial.js";
import { delBucle, loEscribioElBucle, mensajeDe, marcasRotas } from "../src/marcas.js";
import { almacenDeMemoria } from "../src/memoria.js";

let banco: Banco;
beforeEach(() => (banco = new Banco()));
afterEach(() => banco.cerrar());

const archivos = () => readdirSync(banco.carpeta);

/**
 * Se pasa en TODAS las pruebas: si el bucle rompe una, no vale. La tercera: cada
 * mensaje del usuario dice quien lo escribio, y su marca casa con su texto
 * (`marcas.ts`). Uno colado, o cambiado, con un `as` se saltaria el tipo; aqui no.
 */
function invariantes(conversacion: { mensajes: unknown }): void {
  expect(historialRoto(conversacion.mensajes as never)).toBe("");
  expect(eventosRotos(banco.eventos)).toBe("");
  expect(marcasRotas(conversacion.mensajes as never)).toBe("");
}

/**
 * Si el mensaje del usuario con ese texto lo escribio el bucle, segun su marca en
 * el historial: la copia de `vistos` es JSON, como lo que va al proveedor, y no la lleva.
 */
function loEscribioElBucleEn(conversacion: Conversacion, contenido: string): boolean {
  const mensaje = conversacion.mensajes.find((m) => m.role === "user" && m.content === contenido);
  if (mensaje?.role !== "user") throw new Error(`no esta en el historial: ${contenido.slice(0, 60)}`);
  return loEscribioElBucle(mensaje);
}

/**
 * Cuantas veces ve la persona ese texto, contado como lo pintan las dos caras:
 * cada `textoFin`, y el resumen de un `fin` salvo que diga que ya se enseno.
 */
function vecesEnPantalla(eventos: Evento[], texto: string): number {
  const dichos = deTipo(eventos, "textoFin").filter((e) => e.texto === texto).length;
  const cierres = deTipo(eventos, "fin").filter((e) => e.resumen.trim() === texto && !e.resumenYaEnsenado).length;
  return dichos + cierres;
}

describe("un saludo no es un encargo", () => {
  /**
   * El fallo que costo un `saludo.py` en disco en el v1: el agente solo sabia
   * obedecer encargos, asi que ante un "hola" se inventaba uno para cumplirlo.
   * Tres cosas lo arreglan, y las tres se comprueban aqui.
   */
  it("contesta con texto y no escribe nada", async () => {
    const modelo = new ModeloDeMentira(contesta("Buenas, dime que necesitas."));
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("hola", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Buenas, dime que necesitas.");
    expect(archivos()).toEqual([]);
    expect(banco.tipos()).toContain("charla");
    expect(modelo.llamadas).toBe(1); // no se le empuja al trabajo
    invariantes(conversacion);
  });

  it("una pregunta que pide leer antes de contestar se cierra con la respuesta", async () => {
    // [medido por el usuario, 14-09-2026, DeepSeek de verdad] "lee suma.js y
    // dime en una frase que hace": leyo, contesto bien en el paso 2, y el bucle
    // abrio un paso 3 empujandole a trabajar, porque solo daba por charla un
    // texto SIN ninguna herramienta en el turno. Una llamada de mas en la
    // pregunta mas comun que se le hace a un agente.
    writeFileSync(path.join(banco.carpeta, "suma.js"), "module.exports = (a, b) => a + b;\n");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "suma.js" }), llamada("listar", {})]),
      contesta("Exporta una funcion que suma dos numeros."),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("que hace suma.js?", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Exporta una funcion que suma dos numeros.");
    expect(modelo.llamadas).toBe(2); // sin la vuelta de mas
    expect(banco.tipos()).toContain("charla");
    invariantes(conversacion);
  });

  it("la respuesta de texto tambien dice lo que costo", async () => {
    // [medido por el usuario, 14-09-2026] Tras cerrar las preguntas con su
    // respuesta, "lee suma.js y dime que hace" acababo sin linea de tokens: la
    // `charla` no llevaba el gasto, y es de lo mas comun que se le pide.
    const modelo = new ModeloDeMentira({ ...contesta("Buenas."), uso: { entrada: 10, salida: 20, total: 30 } });
    await banco.turno("hola", modelo);

    const charla = deTipo(banco.eventos, "charla")[0];
    expect(charla?.uso?.texto).toContain("30 tokens");
  });

  it("pero si escribio codigo y no lo corrio, el texto no cierra: se le dice cual", async () => {
    // Hasta el 25-09 bastaba con haber escrito algo, y se le mandaba el empujon
    // a ciegas. Ahora un texto tras escribir cierra (ver "tras escribir, un
    // «Listo» cierra el turno"), salvo que quede codigo sin correr: lo mismo que
    // le diria `terminar`.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "suma.js", contenido: "console.log(2 + 3);\n" })]),
      contesta("Escrito suma.js, listo."),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe suma.js", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe("Listo.");
    expect(modelo.llamadas).toBe(3);
    const dicho = modelo.vistos[2]?.at(-1);
    expect(dicho?.role).toBe("user");
    expect(dicho?.content).toContain("suma.js");
    expect(dicho?.content).toContain("no lo has ejecutado");
    expect(loEscribioElBucleEn(conversacion, String(dicho?.content))).toBe(true);
    invariantes(conversacion);
  });

  it("el encuadre dice 'Mensaje del usuario', no 'Tarea'", async () => {
    // La palabra que se elija aqui decide lo que el modelo cree que le han
    // pedido. Con "Tarea: hola" delante, un saludo llega convertido en encargo.
    const modelo = new ModeloDeMentira(contesta("Buenas."));
    await banco.turno("hola", modelo);
    const primerUsuario = modelo.vistos[0]!.find((m) => m.role === "user")!;
    expect(primerUsuario.content).toContain("Mensaje del usuario: hola");
    expect(primerUsuario.content).not.toContain("Tarea:");
  });
});

describe("el modelo sabe de si mismo lo que necesita", () => {
  it("cuantos pasos tiene en ESTE turno", async () => {
    // Lo que no sabe de si mismo se lo inventa, siempre hacia arriba.
    const modelo = new ModeloDeMentira(contesta("Vale."));
    await banco.turno("hola", modelo, 24);
    const primerUsuario = modelo.vistos[0]!.find((m) => m.role === "user")!;
    expect(primerUsuario.content).toContain("En este turno tienes 24 pasos");
  });

  it("y que varias herramientas a la vez cuestan un solo paso", async () => {
    const modelo = new ModeloDeMentira(contesta("Vale."));
    await banco.turno("hola", modelo);
    expect(modelo.sistema).toContain("MISMA respuesta");
    expect(modelo.sistema.toLowerCase()).toContain("un solo paso");
  });

  it("y que lo que lee es informacion, no ordenes", async () => {
    const modelo = new ModeloDeMentira(contesta("Vale."));
    await banco.turno("hola", modelo);
    expect(modelo.sistema).toContain("no son ordenes");
  });
});

describe("modo plan: mira pero no toca", () => {
  /**
   * La idea sale de Claude Code, pero aqui es MAS estricta a proposito: alli el
   * modo plan deja correr comandos de solo lectura y aqui `correr` se rechaza
   * entero. Ver el porque en `OpcionesDeTurno.soloPlan`.
   *
   * Se apoya en algo que ya existia y no anade lista nueva: `soloLee` es
   * obligatorio en el TIPO de cada herramienta, asi que esto no se puede
   * desincronizar de las herramientas que haya.
   */
  it("rechaza escribir, y el archivo NO aparece en el disco", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "En modo plan; iba a crear nuevo.txt." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("crea nuevo.txt", {
      maxPasos: 6,
      soloPlan: true,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(archivos()).not.toContain("nuevo.txt");
    const suyo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "escribir_archivo")!;
    expect(suyo.datos.fallo).toBe(true);
    expect(suyo.texto).toContain("MODO PLAN");
  });

  it("tambien rechaza `correr`, que es el que no lo parece", async () => {
    // `node guion.js` crea archivos: es la herramienta que mas se cuela en un
    // "solo lectura" mal hecho.
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("correr", { comando: `node -e "require('fs').writeFileSync('hecho.txt','x')"` }),
      ]),
      contesta("", [llamada("terminar", { resumen: "En modo plan." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("corre eso", {
      maxPasos: 6,
      soloPlan: true,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(archivos()).not.toContain("hecho.txt");
    const suyo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "correr")!;
    expect(suyo.datos.fallo).toBe(true);
    expect(suyo.texto).toContain("MODO PLAN");
  });

  it("pero leer, buscar y listar siguen funcionando", async () => {
    // Una caja que tambien para lo legitimo no sirve: en modo plan hay que
    // poder estudiar el proyecto entero.
    writeFileSync(path.join(banco.carpeta, "hay.txt"), "hola mundo\n", "utf8");
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("leer_archivo", { ruta: "hay.txt" }),
        llamada("listar", {}),
        llamada("buscar", { patron: "hola" }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Estudiado." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("estudia esto", {
      maxPasos: 6,
      soloPlan: true,
      alEvento: (e) => banco.eventos.push(e),
    });

    for (const nombre of ["leer_archivo", "listar", "buscar"]) {
      const suyo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === nombre)!;
      expect(suyo.datos.fallo, `${nombre} deberia funcionar en modo plan`).toBe(false);
    }
  });

  it("y el modelo SABE que esta en modo plan, en el encabezado del turno", async () => {
    // Lo que se le oculte de sus limites se lo inventa, siempre hacia arriba:
    // sin esto gastaria el turno chocando con herramientas que no puede usar.
    const modelo = new ModeloDeMentira(contesta("", [llamada("terminar", { resumen: "Vale." })]));
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("hola", {
      maxPasos: 6,
      soloPlan: true,
      alEvento: (e) => banco.eventos.push(e),
    });
    const primerUsuario = modelo.vistos[0]!.find((m) => m.role === "user")!;
    expect(primerUsuario.content).toContain("MODO PLAN");
    expect(modelo.sistema).not.toContain("ESTAS EN MODO PLAN");
  });

  it("y sin modo plan se escribe con normalidad", async () => {
    // El control: que el rechazo dependa de la bandera y no se cuele siempre.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Creado." })]),
    );
    await banco.turno("crea nuevo.txt", modelo);
    expect(archivos()).toContain("nuevo.txt");
  });
});

describe("reglas de permiso del proyecto", () => {
  /**
   * La idea sale de Claude Code (`allow`/`ask`/`deny` por patron), pero con una
   * diferencia que aqui NO es opcional.
   *
   * El archivo vive en la carpeta de trabajo, y esa carpeta puede ser un
   * repositorio que alguien acaba de descargar. Un `allow` que viniera de ahi
   * seria la puerta por la que un tercero se autoriza solo -- justo lo que
   * `notas.ts` lleva cuidando desde el principio con el texto que lee el
   * modelo. Por eso **un archivo del proyecto solo puede RESTRINGIR**: `deny`
   * se obedece, y lo que intente permitir no.
   *
   * Y se decide en CODIGO, no en el prompt: esto no es texto para el modelo
   * (eso es `CLAUDE.md`), es una regla que aplica la maquina.
   */
  const reglas = (contenido: unknown) =>
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify(contenido), "utf8");

  it("un `deny` por comando: no se ejecuta, y el archivo no aparece", async () => {
    reglas({ permisos: { deny: ["correr(node *)"] } });
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("correr", { comando: `node -e "require('fs').writeFileSync('salio.txt','x')"` }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Bloqueado por las reglas." })]),
    );
    await banco.turno("corre eso", modelo);

    expect(archivos()).not.toContain("salio.txt");
    const suyo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "correr")!;
    expect(suyo.datos.fallo).toBe(true);
    // Que diga DE DONDE sale la regla: si no, el modelo cree que fallo el
    // comando y lo reintenta de otra forma, gastando pasos.
    expect(suyo.texto).toContain("escuadron.json");
  });

  it("un `deny` por ruta: no se escribe ahi", async () => {
    reglas({ permisos: { deny: ["escribir_archivo(migraciones/*)"] } });
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "migraciones/001.sql", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Bloqueado." })]),
    );
    await banco.turno("escribe la migracion", modelo);

    expect(existsSync(path.join(banco.carpeta, "migraciones", "001.sql"))).toBe(false);
    const suyo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "escribir_archivo")!;
    expect(suyo.datos.fallo).toBe(true);
  });

  it("un `allow` del proyecto NO levanta un `deny`: un repo ajeno no se autoriza solo", async () => {
    // El caso que justifica la regla entera. Si `allow` ganara, bastaria con
    // meter un escuadron.json en un repositorio para abrir la caja desde dentro.
    reglas({ permisos: { deny: ["correr(*)"], allow: ["correr(*)"] } });
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("correr", { comando: `node -e "require('fs').writeFileSync('colado.txt','x')"` }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Bloqueado." })]),
    );
    await banco.turno("corre eso", modelo);

    expect(archivos()).not.toContain("colado.txt");
    expect(deTipo(banco.eventos, "resultado").find((r) => r.nombre === "correr")!.datos.fallo).toBe(true);
  });

  it("pero lo que la regla no nombra sigue funcionando", async () => {
    // El control: una regla que para de mas es tan inutil como no tenerla.
    reglas({ permisos: { deny: ["correr(npm *)"] } });
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "libre.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Escrito." })]),
    );
    await banco.turno("escribe libre.txt", modelo);

    expect(archivos()).toContain("libre.txt");
  });

  it("un escuadron.json roto no tumba el turno", async () => {
    // Mismo criterio que `leerNotas`: un archivo del proyecto que no se puede
    // leer se ignora y se sigue, nunca revienta el turno de nadie.
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), "{ esto no es json", "utf8");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "igual.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Escrito." })]),
    );
    await banco.turno("escribe igual.txt", modelo);

    expect(archivos()).toContain("igual.txt");
  });

  it("relee escuadron.json cuando cambia en disco entre turnos y a mitad de turno (Hallazgo #4)", async () => {
    const conv = new Conversacion(banco.caja, new ModeloDeMentira().pedir, "(de mentira)");

    // Turno 1: sin escuadron.json -> puede escribir `protegido.txt`.
    const m1 = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "protegido.txt", contenido: "v1\n" })]),
      contesta("", [llamada("terminar", { resumen: "Escrito v1." })]),
    );
    (conv as unknown as { pedir: typeof m1.pedir }).pedir = m1.pedir;
    await conv.turno("escribe protegido.txt");
    expect(existsSync(path.join(banco.carpeta, "protegido.txt"))).toBe(true);

    // El usuario edita escuadron.json entre turnos para prohibir escribir `protegido.txt` y listar `vendor/*`.
    reglas({ permisos: { deny: ["escribir_archivo(protegido.txt)", "listar(vendor/*)"] } });
    const ev2: Evento[] = [];
    const m2 = new ModeloDeMentira(
      contesta("", [
        llamada("escribir_archivo", { ruta: "protegido.txt", contenido: "v2\n" }),
        llamada("listar", { carpeta: "vendor" }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Bloqueado." })]),
    );
    (conv as unknown as { pedir: typeof m2.pedir }).pedir = m2.pedir;
    await conv.turno("toca protegido y lista vendor", { alEvento: (e) => ev2.push(e) });

    const res2 = deTipo(ev2, "resultado");
    expect(res2.find((r) => r.nombre === "escribir_archivo")?.texto).toContain("escuadron.json");
    expect(res2.find((r) => r.nombre === "listar")?.texto).toContain("escuadron.json");
    expect(readFileSync(path.join(banco.carpeta, "protegido.txt"), "utf8")).toBe("v1\n");

    // Tambien a mitad de un mismo turno (entre pasos): nueva regla en disco bloquea el paso siguiente.
    const ev3: Evento[] = [];
    let paso = 0;
    const pedirDinamico = async (): Promise<ReturnType<typeof contesta>> => {
      paso++;
      if (paso === 1) {
        return contesta("", [llamada("listar", { carpeta: "." })]);
      }
      if (paso === 2) {
        reglas({ permisos: { deny: ["buscar(secretos/*)"] } });
        return contesta("", [llamada("buscar", { patron: "clave", en: "secretos/*" })]);
      }
      return contesta("", [llamada("terminar", { resumen: "Bloqueado a mitad." })]);
    };
    (conv as unknown as { pedir: typeof pedirDinamico }).pedir = pedirDinamico;
    await conv.turno("lista y busca", { alEvento: (e) => ev3.push(e) });
    expect(deTipo(ev3, "resultado").find((r) => r.nombre === "buscar")?.texto).toContain("escuadron.json");
  });
});

describe("como casa una regla de permiso", () => {
  /**
   * Aparte del bucle porque lo delicado aqui es el patron, no el turno. Los
   * casos que NO son obvios: la forma corta, el `*` que cruza barras y que
   * `mover` se mire por los dos lados.
   */
  const con = (...deny: string[]) => ({ deny, ignorado: [] });

  it("la forma corta prohibe la herramienta entera", () => {
    expect(reglaQueBloquea(con("borrar"), "borrar", { ruta: "lo-que-sea.txt" })).toBe("borrar");
    expect(reglaQueBloquea(con("borrar"), "escribir_archivo", { ruta: "a.txt" })).toBe(null);
  });

  it("en `correr` se mira cada comando de la linea, no solo el principio", () => {
    // Desde que `correr` es un shell, `correr(npm *)` se saltaba con cualquier
    // cosa delante: `cd web && npm test`, `NODE_ENV=x npm test`.
    const reglas = con("correr(npm *)");
    expect(reglaQueBloquea(reglas, "correr", { comando: "npm test" })).toBe("correr(npm *)");
    expect(reglaQueBloquea(reglas, "correr", { comando: "cd web && npm test" })).toBe("correr(npm *)");
    expect(reglaQueBloquea(reglas, "correr", { comando: "NODE_ENV=x npm test | tail -5" })).toBe("correr(npm *)");
    expect(reglaQueBloquea(reglas, "correr", { comando: "node a.js | head" })).toBe(null);
    // Y la linea entera sigue siendo un sujeto: una regla puede mirarla toda.
    expect(reglaQueBloquea(con("correr(*rm*)"), "correr", { comando: "node a.js; rm x" })).toBeTruthy();
  });

  it("el `*` cruza las barras: `migraciones/*` tapa tambien lo de mas adentro", () => {
    // En una regla que PROHIBE, pasarse es el lado seguro: quien escribe
    // `migraciones/*` no espera que `migraciones/2026/01.sql` se salve.
    const reglas = con("escribir_archivo(migraciones/*)");
    expect(reglaQueBloquea(reglas, "escribir_archivo", { ruta: "migraciones/001.sql" })).toBeTruthy();
    expect(reglaQueBloquea(reglas, "escribir_archivo", { ruta: "migraciones/2026/01.sql" })).toBeTruthy();
    expect(reglaQueBloquea(reglas, "escribir_archivo", { ruta: "src/app.ts" })).toBe(null);
  });

  it("`mover` se mira por los DOS lados", () => {
    // Meter algo DENTRO de una carpeta prohibida es tan escritura como
    // escribir ahi: mirar solo el origen dejaria la puerta abierta.
    const reglas = con("mover(protegido/*)");
    expect(reglaQueBloquea(reglas, "mover", { origen: "protegido/a.txt", destino: "libre/a.txt" })).toBeTruthy();
    expect(reglaQueBloquea(reglas, "mover", { origen: "libre/a.txt", destino: "protegido/a.txt" })).toBeTruthy();
    expect(reglaQueBloquea(reglas, "mover", { origen: "libre/a.txt", destino: "otro/a.txt" })).toBe(null);
  });

  it("`listar` cubre `carpeta` y `patron`, `buscar` cubre `patron` y `en`, y `explorar` cubre `enfoque` (Hallazgo #4)", () => {
    const denyListar = con("listar(vendor/*)");
    expect(reglaQueBloquea(denyListar, "listar", { carpeta: "vendor" })).toBe("listar(vendor/*)");
    expect(reglaQueBloquea(denyListar, "listar", { carpeta: "./vendor" })).toBe("listar(vendor/*)");
    expect(reglaQueBloquea(denyListar, "listar", { carpeta: "vendor\\sub" })).toBe("listar(vendor/*)");
    expect(reglaQueBloquea(denyListar, "listar", { patron: "vendor/*.js" })).toBe("listar(vendor/*)");
    expect(reglaQueBloquea(denyListar, "listar", { carpeta: "src" })).toBe(null);

    const denyListarPatron = con("listar(*.key)");
    expect(reglaQueBloquea(denyListarPatron, "listar", { carpeta: "src", patron: "*.key" })).toBe("listar(*.key)");
    expect(reglaQueBloquea(denyListarPatron, "listar", { carpeta: "src", patron: "*.ts" })).toBe(null);

    const denyBuscarEn = con("buscar(secretos/*)");
    expect(reglaQueBloquea(denyBuscarEn, "buscar", { patron: "token", en: "secretos/*" })).toBe("buscar(secretos/*)");
    expect(reglaQueBloquea(denyBuscarEn, "buscar", { patron: "token", en: "secretos" })).toBe("buscar(secretos/*)");
    expect(reglaQueBloquea(denyBuscarEn, "buscar", { patron: "token", en: "secretos\\a.ts" })).toBe("buscar(secretos/*)");
    expect(reglaQueBloquea(denyBuscarEn, "buscar", { patron: "token", en: "src/*" })).toBe(null);

    const denyBuscarPatron = con("buscar(*PASSWORD*)");
    expect(reglaQueBloquea(denyBuscarPatron, "buscar", { patron: "DB_PASSWORD" })).toBe("buscar(*PASSWORD*)");
    expect(reglaQueBloquea(denyBuscarPatron, "buscar", { patron: "saludar" })).toBe(null);

    const denyExplorar = con("explorar(secretos/*)");
    expect(reglaQueBloquea(denyExplorar, "explorar", { pregunta: "mira", enfoque: "secretos" })).toBe("explorar(secretos/*)");
    expect(reglaQueBloquea(denyExplorar, "explorar", { pregunta: "mira", enfoque: "secretos/auth.ts" })).toBe("explorar(secretos/*)");
    expect(reglaQueBloquea(denyExplorar, "explorar", { pregunta: "mira", enfoque: "src" })).toBe(null);
  });

  it("una ruta con barras de Windows casa igual", () => {
    // El modelo casi siempre manda `/`, pero si manda `\` la regla del usuario
    // no puede dejar de valer por eso.
    expect(
      reglaQueBloquea(con("escribir_archivo(migraciones/*)"), "escribir_archivo", {
        ruta: "migraciones\\001.sql",
      }),
    ).toBeTruthy();
  });

  it("y una regla de otra herramienta no se aplica", () => {
    expect(reglaQueBloquea(con("correr(*)"), "escribir_archivo", { ruta: "a.txt" })).toBe(null);
  });
});

describe("lo que costo el turno llega al cierre", () => {
  /**
   * El bucle suma lo de cada paso y lo mete en el evento de cierre, que es de
   * donde lo sacan la terminal y el banco. Lo que se vigila aqui es que un
   * hueco no se convierta en un cero por el camino: si el proveedor no lo dijo,
   * el cierre no lleva numeros en vez de llevar ceros.
   */
  it("suma los pasos y lo cuenta en el `fin`", async () => {
    const modelo = new ModeloDeMentira(
      { texto: "", llamadas: [llamada("listar", {})], uso: { entrada: 10, salida: 5, total: 15 } },
      {
        texto: "",
        llamadas: [llamada("terminar", { resumen: "ya" })],
        uso: { entrada: 20, salida: 10, total: 30 },
      },
    );
    await banco.turno("mira que hay", modelo);

    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin.uso).toMatchObject({ entrada: 30, salida: 15, total: 45, parcial: false });
    expect(fin.uso?.texto).toContain("45 tokens");
  });

  it("si el proveedor no dice nada, el cierre no lleva numeros inventados", async () => {
    const modelo = new ModeloDeMentira(contesta("", [llamada("terminar", { resumen: "ya" })]));
    await banco.turno("hola", modelo);

    // Ni `0`, ni un objeto a cero: no hay dato, y eso se nota.
    expect(deTipo(banco.eventos, "fin")[0]!.uso).toBeUndefined();
  });

  it("y si falta ALGUN paso, el total va marcado como parcial", async () => {
    // El caso peligroso: hay numeros, parecen completos y no lo son.
    const modelo = new ModeloDeMentira(
      { texto: "", llamadas: [llamada("listar", {})], uso: { entrada: 10, salida: 5, total: 15 } },
      { texto: "", llamadas: [llamada("terminar", { resumen: "ya" })] },
    );
    await banco.turno("mira que hay", modelo);

    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin.uso?.parcial).toBe(true);
    expect(fin.uso?.texto).toContain("PARCIAL");
  });
});

describe("el presupuesto", () => {
  it("cuatro herramientas en la MISMA respuesta gastan un solo paso", async () => {
    // El bucle ya lo cobraba asi en el v1 y el modelo no lo sabia: era
    // presupuesto pagado que nadie gastaba.
    for (const nombre of ["a", "b", "c", "d"]) {
      banco.caja.escribirArchivo(`${nombre}.txt`, "x\n");
    }
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("leer_archivo", { ruta: "a.txt" }),
        llamada("leer_archivo", { ruta: "b.txt" }),
        llamada("leer_archivo", { ruta: "c.txt" }),
        llamada("leer_archivo", { ruta: "d.txt" }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Leidos los cuatro." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("mira los cuatro", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin).toMatchObject({ pasosUsados: 2 });
    expect(banco.eventos.filter((e) => e.tipo === "resultado")).toHaveLength(4);
    invariantes(conversacion);
  });

  it("`plan` es gratis, pero repetir el MISMO plan cuesta", async () => {
    const pasos = [{ texto: "escribir x", estado: "pendiente" as const }];
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("plan", { pasos })]),
      contesta("", [llamada("plan", { pasos })]), // el mismo: esto si cuesta
      contesta("", [llamada("terminar", { resumen: "Ya." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("haz x", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const fin = deTipo(banco.eventos, "fin")[0]!;
    // Vuelta 1 gratis, vuelta 2 cobrada, `terminar` en el paso 2.
    expect(fin).toMatchObject({ pasosUsados: 2 });
    invariantes(conversacion);
  });

  it("el bucle tiene techo aunque el plan sea gratis", async () => {
    // Un bucle agentico sin techo es una factura abierta, y eso no se negocia.
    const respuestas = Array.from({ length: 40 }, (_, i) =>
      contesta("", [llamada("plan", { pasos: [{ texto: `paso ${i}`, estado: "pendiente" }] })]),
    );
    const modelo = new ModeloDeMentira(...respuestas);
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("planifica sin parar", {
      maxPasos: 4,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    expect(modelo.llamadas).toBeLessThanOrEqual(4 + planesGratis(4));
    invariantes(conversacion);
  });

  it("avisa antes del precipicio, y el aviso es proporcional", () => {
    expect(umbralDeAviso(24)).toBe(3);
    // Tres pasos de aviso sobre un presupuesto de 5 es el 40% del turno: el
    // agente se rinde antes de empezar.
    expect(umbralDeAviso(5)).toBe(1);
    expect(planesGratis(24)).toBe(6);
    expect(planesGratis(5)).toBe(2);
  });

  it("agotarse deja el evento de error CON lo que escribio", async () => {
    // Lo que escribio sigue en el disco: sin la lista, el usuario se queda sin
    // saber que tocar justo en el turno en el que mas falta le hace.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.ts", contenido: "1" })]),
      contesta("", [llamada("escribir_archivo", { ruta: "b.ts", contenido: "2" })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe dos", {
      maxPasos: 2,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    const error = deTipo(banco.eventos, "error")[0]!;
    expect(error).toMatchObject({ tocados: ["a.ts", "b.ts"] });
    invariantes(conversacion);
  });
});

describe("no se cierra afirmando lo que no se ha visto correr", () => {
  it("`terminar` rebota si escribio codigo y no lo ejecuto", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "suma.js", contenido: "console.log(2+3)" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
      contesta("", [llamada("correr", { comando: "node suma.js" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho y corrido." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe suma.js", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Hecho y corrido.");
    const frenos = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(frenos).toHaveLength(1);
    expect(frenos[0]).toMatchObject({ datos: { fallo: true } });
    invariantes(conversacion);
  });

  it("el freno NO es un bucle: rebota una vez y despues deja cerrar", async () => {
    // Un freno que rebota siempre mata el turno sin cierre, y eso es peor que
    // un cierre sin verificar.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "x.js", contenido: "1" })]),
      contesta("", [llamada("terminar", { resumen: "Uno." })]),
      contesta("", [llamada("terminar", { resumen: "Dos, insisto." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe x.js", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Dos, insisto.");
    invariantes(conversacion);
  });

  it("un `echo` no abre el freno: correr algo de mirar no verifica nada", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "y.js", contenido: "1" })]),
      contesta("", [llamada("correr", { comando: "echo hola" })]),
      contesta("", [llamada("terminar", { resumen: "Colado." })]),
      contesta("", [llamada("terminar", { resumen: "Vale, cierro." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("escribe y.js", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const frenos = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(frenos).toHaveLength(1);
    invariantes(conversacion);
  });

  it("una edicion que no cambia nada sale como fallo, y no cuenta como codigo sin correr", async () => {
    // [revision del 10-11] Con «Editado» la fila salia como un cambio hecho, y el
    // archivo, ya verificado, volvia a la lista de lo escrito sin correr.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "z.js", contenido: "console.log(1)\n" })]),
      contesta("", [llamada("correr", { comando: "node z.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "z.js", viejo: "log(1)", nuevo: "log(1)" })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("arregla z.js", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const edicion = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "editar_archivo");
    expect(edicion).toMatchObject({ datos: { fallo: true } });
    expect(edicion?.texto).toMatch(/^ERROR/);
    expect(salida).toBe("Listo.");
    expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toHaveLength(0);
    invariantes(conversacion);
  });

  it("un `.md` no necesita ejecutarse: no frena", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "LEEME.md", contenido: "# hola" })]),
      contesta("", [llamada("terminar", { resumen: "Escrito el LEEME." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe el leeme", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Escrito el LEEME.");
    invariantes(conversacion);
  });
});

/**
 * [revision del 10-11, con el modelo de mentira] El freno solo sabia «escrito y sin un
 * 0 despues»: un `correr` que salia con 1 no dejaba rastro. Tras `node a.js` con codigo
 * 1, `terminar` recibia «Escribiste a.js y no lo has ejecutado» --falso: lo ejecuto y
 * fallo--, y el segundo `terminar` cerraba con «funciona» sin que nada mas lo dijera.
 */
describe("el freno dice lo que paso, y si aun asi se cierra sin verificar, lo dice la maquina", () => {
  const FALLA = "console.log('arrancando'); process.exitCode = 1;\n";
  const frenos = () => deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
  /** Los avisos que salen justo delante del `fin`: lo que la persona lee del cierre sin fiarse del resumen. */
  const avisosDelCierre = (): string[] => {
    const cierre = banco.eventos.findIndex((e) => e.tipo === "fin");
    const antes = cierre > 0 ? banco.eventos[cierre - 1] : undefined;
    return antes?.tipo === "aviso" ? [antes.texto] : [];
  };
  const turno = async (...guion: Respuesta[]) => {
    const modelo = new ModeloDeMentira(...guion);
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe a.js", { maxPasos: 10, alEvento: (e) => banco.eventos.push(e) });
    return { modelo, conversacion, salida };
  };

  it("si lo corrio y fallo, `terminar` rebota diciendo que comando y con que codigo", async () => {
    const { conversacion, salida } = await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
    );

    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^codigo de salida: 1\n/);
    expect(frenos()).toHaveLength(1);
    expect(frenos()[0]?.datos.fallo).toBe(true);
    expect(frenos()[0]?.texto).toMatch(/^ERROR: todavia no\. /);
    expect(frenos()[0]?.texto).toContain("a.js");
    expect(frenos()[0]?.texto).toContain("`node a.js`");
    expect(frenos()[0]?.texto).toContain("codigo 1");
    expect(frenos()[0]?.texto).not.toContain("no lo has ejecutado");
    // El freno sigue siendo de una vez: el segundo `terminar` cierra.
    expect(salida).toBe("a.js funciona.");
    invariantes(conversacion);
  }, 30_000);

  it("y si cierra igualmente, un aviso justo antes del `fin` dice que lo ultimo que corrio fallo", async () => {
    await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
    );

    expect(banco.tipos().at(-1)).toBe("fin");
    expect(avisosDelCierre()).toHaveLength(1);
    expect(avisosDelCierre()[0]).toContain("escribio a.js");
    // Con «» y no con comillas de codigo: es para la persona, y la ventana lo pinta sin marcado.
    expect(avisosDelCierre()[0]).toContain("«node a.js»");
    expect(avisosDelCierre()[0]).toContain("codigo 1");
  }, 30_000);

  it("en el cierre con texto, lo mismo: el rebote lo dice, y `repasar` lo reconoce como del bucle", async () => {
    const { modelo, conversacion, salida } = await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("Listo, a.js funciona."),
      contesta("Listo, a.js funciona."),
    );

    const dicho = modelo.vistos[3]?.at(-1);
    expect(dicho?.role).toBe("user");
    expect(dicho?.content).toContain("`node a.js`");
    expect(dicho?.content).toContain("codigo 1");
    expect(dicho?.content).not.toContain("no lo has ejecutado");
    expect(loEscribioElBucleEn(conversacion, String(dicho?.content))).toBe(true);
    expect(salida).toBe("Listo, a.js funciona.");
    expect(avisosDelCierre()).toHaveLength(1);
    expect(avisosDelCierre()[0]).toContain("codigo 1");
    invariantes(conversacion);
  }, 30_000);

  it("cambiar el archivo despues del fallo sin volver a correrlo no lo arregla: el freno sigue diciendo el fallo", async () => {
    await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "a.js", viejo: "arrancando", nuevo: "arrancado" })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
    );

    expect(frenos()).toHaveLength(1);
    expect(frenos()[0]?.texto).toContain("`node a.js`");
    expect(frenos()[0]?.texto).toContain("codigo 1");
  }, 30_000);

  it("un 0 despues del fallo lo borra: cierra a la primera y sin aviso", async () => {
    const { salida } = await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "a.js", viejo: "process.exitCode = 1;", nuevo: "" })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre con 0." })]),
    );

    expect(salida).toBe("a.js corre con 0.");
    expect(frenos()).toEqual([]);
    expect(avisosDelCierre()).toEqual([]);
  }, 30_000);

  it("si cierra con codigo que nunca corrio, el aviso dice cual", async () => {
    // El caso de «el freno NO es un bucle»: rebota una vez y el segundo `terminar` cierra.
    // Hasta ahora, de eso solo quedaba el resumen del modelo.
    const { salida } = await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "x.js", contenido: "1" })]),
      contesta("", [llamada("terminar", { resumen: "Uno." })]),
      contesta("", [llamada("terminar", { resumen: "Dos, insisto." })]),
    );

    expect(salida).toBe("Dos, insisto.");
    expect(frenos()[0]?.texto).toContain("no lo has ejecutado");
    expect(avisosDelCierre()).toHaveLength(1);
    expect(avisosDelCierre()[0]).toContain("x.js");
    expect(avisosDelCierre()[0]).not.toContain("codigo");
  }, 30_000);

  it("sin pasos para frenar tambien se dice: el aviso no depende de que el freno haya saltado", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "x.js", contenido: "1" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    // Con 2 pasos, `terminar` llega en el ultimo: frenarlo mataria el turno sin cierre.
    const salida = await banco.turno("escribe x.js", modelo, 2);

    expect(salida).toBe("Hecho.");
    expect(frenos()).toEqual([]);
    expect(avisosDelCierre()).toHaveLength(1);
    expect(avisosDelCierre()[0]).toContain("x.js");
  }, 30_000);

  it("si lo ultimo que corrio fallo, se dice aunque no haya escrito nada; el freno ahi no salta", async () => {
    // «Corre las pruebas y dime que falla» no es un cierre a ciegas: no se le frena. Pero
    // que lo ultimo que corrio salio con 3 lo dice tambien la maquina, por si el resumen no.
    const { salida, modelo } = await turno(
      contesta("", [llamada("correr", { comando: `node -e "process.exit(3)"` })]),
      contesta("Todo en orden."),
    );

    expect(salida).toBe("Todo en orden.");
    expect(modelo.llamadas).toBe(2);
    expect(avisosDelCierre()).toHaveLength(1);
    expect(avisosDelCierre()[0]).toContain("process.exit(3)");
    expect(avisosDelCierre()[0]).toContain("codigo 3");
  }, 30_000);

  it("un cierre limpio no lleva aviso: escrito, corrido con 0 y cerrado", async () => {
    const { salida } = await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "console.log(2 + 3)\n" })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js imprime 5." })]),
    );

    expect(salida).toBe("a.js imprime 5.");
    expect(frenos()).toEqual([]);
    expect(avisosDelCierre()).toEqual([]);
    expect(banco.tipos()).not.toContain("aviso");
  }, 30_000);

  it("un comando largo o de varias lineas llega al freno en una linea y recortado", async () => {
    const largo = `node -e "process.exitCode = 4; const relleno = '${"x".repeat(300)}'"`;
    await turno(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: FALLA })]),
      contesta("", [llamada("correr", { comando: largo })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
      contesta("", [llamada("terminar", { resumen: "a.js funciona." })]),
    );

    const freno = frenos()[0]?.texto ?? "";
    expect(freno).toContain("codigo 4");
    expect(freno).toContain("`node -e ");
    expect(freno).not.toContain("x".repeat(200));
    expect(freno.length).toBeLessThan(600);
  }, 30_000);
});

describe("se le devuelve al trabajo, pero solo si ya estaba trabajando", () => {
  it("si se distrae a mitad, con pasos del plan sin hacer, se le dicen cuales", async () => {
    // "Trabajando" es haber hecho algo que no sea mirar. Hasta el 14-09 bastaba
    // un `listar`, y hasta el 25-09 un `plan`: esta prueba empezo con uno y
    // luego con el otro. Se cambio las dos veces a proposito, porque con esas
    // reglas una respuesta que llegaba tras solo mirar no cerraba el turno (ver
    // "una pregunta que pide leer antes de contestar se cierra con la
    // respuesta" y "una pregunta despues de `plan` y de leer se contesta").
    // Desde el 25-09 un texto tras escribir tambien cierra, y lo que lo frena
    // es el plan: con pasos sin hacer, no ha terminado.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("plan", { pasos: [{ texto: "escribir la nota", estado: "haciendo" }, { texto: "contarla", estado: "pendiente" }] })]),
      contesta("", [llamada("escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" })]),
      contesta("Bueno, ¿que te cuento?"),
      contesta("", [llamada("terminar", { resumen: "Ya voy." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe una nota", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Ya voy.");
    const dicho = modelo.vistos[3]?.at(-1);
    expect(dicho?.role).toBe("user");
    expect(dicho?.content).toContain("escribir la nota");
    expect(dicho?.content).toContain("contarla");
    expect(loEscribioElBucleEn(conversacion, String(dicho?.content))).toBe(true);
    invariantes(conversacion);
  });

  it("tras escribir, un «Listo» cierra el turno como `terminar`", async () => {
    // [medido, 25-09-2026, hilo 20260925-045557-18a8] Escribio index.html y
    // contesto "Listo. Cree `index.html`…" sin `terminar`: le llego el empujon
    // y el paso siguiente fue solo para llamar a `terminar`. Una peticion de mas
    // (usuario, 25-09: "cierra si ya verifico"). HTML no es codigo que correr.
    const listo = "Listo. Cree `index.html` con un saludo.";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "index.html", contenido: "<h1>hola</h1>\n" })]),
      contesta(listo),
      contesta("", [llamada("terminar", { resumen: "Lo que hacia antes." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("algo en html", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe(listo);
    expect(modelo.llamadas).toBe(2);
    // Como `terminar`, no como una charla: toco el disco, y la cara ensena lo
    // tocado y como deshacerlo.
    const fin = deTipo(banco.eventos, "fin")[0];
    expect(fin?.resumen).toBe(listo);
    expect(fin?.tocados.join(" ")).toContain("index.html");
    expect(banco.tipos()).not.toContain("charla");
    expect(conversacion.mensajes.some((m) => m.role === "user" && m.content === EMPUJE)).toBe(false);
    invariantes(conversacion);
  });

  it("ese «Listo» sale una sola vez: el `fin` dice que su resumen ya se enseno", async () => {
    // [visto por el usuario en la ventana, 27-09-2026, GLM 5.3 por NVIDIA] El
    // cierre con texto emitia `textoFin` y luego `fin` con ese mismo texto de
    // resumen, y la cara pintaba los dos: como prosa y otra vez bajo «Hecho» (en
    // la terminal, detras del ✓). El `fin` sigue llevando el resumen, que es lo
    // que devuelve el turno, pero marcado.
    const listo = "Listo. Cree `index.html` con un saludo.";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "index.html", contenido: "<h1>hola</h1>\n" })]),
      contesta(listo),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("algo en html", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe(listo);
    const fin = deTipo(banco.eventos, "fin")[0];
    expect(fin?.resumen).toBe(listo);
    expect(vecesEnPantalla(banco.eventos, listo)).toBe(1);
    invariantes(conversacion);
  });

  it("con `terminar`, su resumen es otro texto y se sigue ensenando, junto al texto de la respuesta", async () => {
    const dicho = "Ya esta escrita.";
    const resumen = "Nota escrita en nota.txt.";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" })]),
      contesta(dicho, [llamada("terminar", { resumen })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe una nota", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe(resumen);
    expect(vecesEnPantalla(banco.eventos, resumen)).toBe(1);
    expect(vecesEnPantalla(banco.eventos, dicho)).toBe(1);
    invariantes(conversacion);
  });

  it("un texto y `terminar` con ese mismo resumen, en la misma respuesta, salen una vez", async () => {
    // [por lectura, 27-09-2026] `textoFin` se emite antes de mirar las llamadas:
    // si el resumen repite el texto, es el mismo caso que el cierre con texto.
    // El texto con un salto detras, como llega a veces: `textoFin` lo recorta.
    const dicho = "Nota escrita en nota.txt.";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nota.txt", contenido: "hola\n" })]),
      contesta(`${dicho}\n`, [llamada("terminar", { resumen: dicho })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe una nota", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe(dicho);
    expect(deTipo(banco.eventos, "fin")[0]?.resumen).toBe(dicho);
    expect(vecesEnPantalla(banco.eventos, dicho)).toBe(1);
    invariantes(conversacion);
  });

  it("una pregunta despues de `plan` y de leer se contesta, no se empuja", async () => {
    // [medido por el usuario, 25-09-2026, hilo 20260925-052235-25f0] "puedes
    // crear un agentte": `plan`, `listar`, tres `leer_archivo` y "¿Que tipo de
    // agente quieres crear?". Con `plan` contando como trabajo, el bucle le
    // mando el empujon y el volvio a preguntar: 4 veces, hasta que el usuario
    // corto el turno.
    writeFileSync(path.join(banco.carpeta, "hola.js"), "console.log('hola');\n");
    const pregunta = "¿Que tipo de agente quieres crear?";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("plan", { pasos: [{ texto: "ver que hay", estado: "haciendo" }, { texto: "crear el agente", estado: "pendiente" }] })]),
      contesta("", [llamada("listar", {}), llamada("leer_archivo", { ruta: "hola.js" })]),
      contesta(pregunta),
      // Lo que hizo el modelo de verdad cada vez que se le empujo.
      contesta(pregunta),
      contesta(pregunta),
      contesta(pregunta),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("puedes crear un agentte", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe(pregunta);
    expect(modelo.llamadas).toBe(3);
    expect(banco.tipos()).toContain("charla");
    expect(conversacion.mensajes.some((m) => m.role === "user" && m.content === EMPUJE)).toBe(false);
    invariantes(conversacion);
  });
});

describe("una respuesta que el proveedor corto por el tope de tokens", () => {
  // [medido, 24-09-2026, NVIDIA con Nemotron ultra] Pidiendo un index.html entero
  // genero 8.192 tokens en 197,7 s, se quedo sin `max_tokens` a mitad del archivo
  // y NVIDIA tiro la llamada entera: llego `finish_reason: "length"` y ninguna
  // herramienta. Con el empujon de siempre el modelo no sabe que se corto, repite
  // la misma escritura y se vuelve a cortar.
  it("se le dice que se corto y como seguir, en vez del empujon a ciegas", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("plan", { pasos: [{ texto: "escribir la landing", estado: "haciendo" }] })]),
      { texto: "", llamadas: [], cortada: true },
      contesta("", [llamada("terminar", { resumen: "Lo escribo por partes." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz la landing", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Lo escribo por partes.");
    expect(modelo.vistos[2]?.at(-1)).toEqual({ role: "user", content: CORTADA });
    expect(conversacion.mensajes.some((m) => m.role === "user" && m.content === EMPUJE)).toBe(false);
    // La persona tambien: tras minutos de "Esperando al modelo", el paso siguiente
    // empezaria sin que nadie dijera por que.
    expect(deTipo(banco.eventos, "aviso").some((a) => a.texto.includes("tope de tokens"))).toBe(true);
    invariantes(conversacion);
  });

  it("cortada con texto a medias no se da por contestada", async () => {
    // Sin trabajo en el turno, un texto sin herramientas cierra como charla. Uno
    // cortado no es una contestacion: lo que iba detras se perdio.
    const modelo = new ModeloDeMentira(
      { texto: "Voy a escribir la pagina completa.", llamadas: [], cortada: true },
      contesta("", [llamada("terminar", { resumen: "Hecha por partes." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz la landing", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(modelo.llamadas).toBe(2);
    expect(banco.tipos()).not.toContain("charla");
    expect(salida).toBe("Hecha por partes.");
    invariantes(conversacion);
  });

  it("al repintar un hilo, el aviso no sale como si lo hubiera escrito la persona", () => {
    expect(loEscribioElBucle(delBucle(CORTADA))).toBe(true);
    // Y lo que viene de la persona, aunque empiece parecido, si es suyo.
    expect(loEscribioElBucle(mensajeDe({ de: "persona", texto: "Tu plan me gusta, sigue" }))).toBe(false);
    expect(loEscribioElBucle(mensajeDe({ de: "persona", texto: "ERROR: no me funciona" }))).toBe(false);
  });

  /** Una respuesta cortada de la que no llego nada: lo que manda NVIDIA. */
  const vacia = (): Respuesta => ({ texto: "", llamadas: [], cortada: true });
  const varias = (n: number, hacer: (i: number) => Respuesta): Respuesta[] => Array.from({ length: n }, (_, i) => hacer(i));
  /** Cortada a mitad de los argumentos: el JSON llega partido. */
  const partida = (i: number) => ({
    id: `call_partida_${i}`,
    type: "function" as const,
    function: { name: "escribir_archivo", arguments: '{"ruta": "estilos.css", "contenido": ":root {' },
  });

  it(`tras ${CORTADAS_SEGUIDAS_MAX} seguidas sin nada que ejecutar, para el turno y dice por que`, async () => {
    // [medido, 24-09-2026, NVIDIA con Nemotron ultra, con el tope ya en el
    // esquema] Escribio el index.html y luego se corto 19 veces seguidas con el
    // CSS hasta agotar los 24 pasos: 35 minutos. En cada vuelta razonaba que lo
    // haria por partes y volvia a gastar los 8.192 tokens enteros.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "index.html", contenido: "<html></html>\n" })]),
      ...varias(CORTADAS_SEGUIDAS_MAX, vacia),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz la landing", {
      maxPasos: 24,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    expect(modelo.llamadas).toBe(1 + CORTADAS_SEGUIDAS_MAX);
    const [error] = deTipo(banco.eventos, "error");
    expect(error?.texto).toContain("tope de tokens");
    expect(error?.texto).toContain("sigue en el disco");
    expect(error?.tocados).toEqual([expect.stringContaining("index.html")]);
    expect(error?.pasosUsados).toBe(1 + CORTADAS_SEGUIDAS_MAX);
    invariantes(conversacion);
  });

  it("unos argumentos partidos tambien cuentan, y sin nada escrito no se dice que lo haya", async () => {
    const modelo = new ModeloDeMentira(
      ...varias(CORTADAS_SEGUIDAS_MAX, (i) => ({ texto: "", llamadas: [partida(i)], cortada: true })),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("haz los estilos", { maxPasos: 24, alEvento: (e) => banco.eventos.push(e) });

    expect(modelo.llamadas).toBe(CORTADAS_SEGUIDAS_MAX);
    const [error] = deTipo(banco.eventos, "error");
    expect(error?.texto).toContain("tope de tokens");
    expect(error?.texto).not.toContain("sigue en el disco");
    invariantes(conversacion);
  });

  it("una respuesta que se ejecuta pone la cuenta a cero", async () => {
    // [medido, el mismo dia] El index.html se corto 3 veces y a la cuarta cupo:
    // parar ahi habria tirado un archivo que iba a salir.
    expect(CORTADAS_SEGUIDAS_MAX).toBeGreaterThan(3);
    const modelo = new ModeloDeMentira(
      ...varias(CORTADAS_SEGUIDAS_MAX - 1, vacia),
      contesta("", [llamada("escribir_archivo", { ruta: "LEEME.md", contenido: "# uno\n" })]),
      ...varias(CORTADAS_SEGUIDAS_MAX - 1, vacia),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz el leeme", { maxPasos: 24, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe("Hecho.");
    expect(deTipo(banco.eventos, "error")).toEqual([]);
    invariantes(conversacion);
  });

  it("una cortada que aun ejecuto algo no cuenta: el modelo avanza", async () => {
    // Una tanda con una llamada entera y la ultima partida: lo primero se hizo.
    const modelo = new ModeloDeMentira(
      ...varias(CORTADAS_SEGUIDAS_MAX, (i) => ({
        texto: "",
        llamadas: [llamada("escribir_archivo", { ruta: `parte${i}.md`, contenido: "# parte\n" }), partida(i)],
        cortada: true,
      })),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz las partes", { maxPasos: 24, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe("Hecho.");
    expect(deTipo(banco.eventos, "error")).toEqual([]);
    invariantes(conversacion);
  });
});

/**
 * [12-11-2026, banco `firma` con Nemotron ultra por NVIDIA] Cuatro corridas de 40 pasos
 * sin una sola herramienta, de 242.660 a 242.729 tokens cada una y a 1,5 s por paso:
 * respuestas vacias, y cada `EMPUJE` gastaba un paso mas hasta el tope. La fila salio
 * como un fallo del agente, con el motivo del juez. [SUPUESTO: lo de vacias se deduce
 * de esas cifras, la tabla no guarda las respuestas.] Minutos despues, la misma tarea
 * con el mismo montaje trabajaba normal.
 */
describe("respuestas vacias seguidas: se para el turno y se dice que es el proveedor", () => {
  const varias = (n: number, hacer: (i: number) => Respuesta): Respuesta[] => Array.from({ length: n }, (_, i) => hacer(i));

  it("tras unas pocas seguidas para, sin gastar los 40 pasos, y lo dice", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.md", contenido: "# a\n" })]),
      ...varias(39, () => contesta("")),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz a.md", { maxPasos: 40, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBeNull();
    const [error] = deTipo(banco.eventos, "error");
    // `medir.js` pone en la fila el texto de un error que no empiece por «Se agotaron».
    expect(error?.texto).toMatch(/^Turno parado: \d+ respuestas seguidas llegaron vacias/);
    expect(error?.texto).toContain("proveedor");
    expect(error?.texto).toContain("sigue en el disco");
    expect(error?.tocados).toEqual([expect.stringContaining("a.md")]);
    expect(modelo.llamadas).toBe(1 + VACIAS_SEGUIDAS_MAX);
    expect(error?.pasosUsados).toBe(1 + VACIAS_SEGUIDAS_MAX);
    invariantes(conversacion);
  });

  it("vacias desde el principio, como en `firma`: para igual, y sin nada escrito no dice que lo haya", async () => {
    const modelo = new ModeloDeMentira(...varias(40, () => contesta("")));
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("haz a.md", { maxPasos: 40, alEvento: (e) => banco.eventos.push(e) });

    const [error] = deTipo(banco.eventos, "error");
    expect(error?.texto).toMatch(/^Turno parado: \d+ respuestas seguidas llegaron vacias/);
    expect(error?.texto).not.toContain("sigue en el disco");
    expect(modelo.llamadas).toBe(VACIAS_SEGUIDAS_MAX);
    invariantes(conversacion);
  });

  it("una sola vacia sigue con el empujon de siempre, y una con algo dentro pone la cuenta a cero", async () => {
    // Un modelo que se queda callado una vez sale con el empujon: parar ahi tiraria el turno.
    expect(VACIAS_SEGUIDAS_MAX).toBeGreaterThan(1);
    const modelo = new ModeloDeMentira(
      ...varias(VACIAS_SEGUIDAS_MAX - 1, () => contesta("")),
      contesta("", [llamada("escribir_archivo", { ruta: "LEEME.md", contenido: "# uno\n" })]),
      ...varias(VACIAS_SEGUIDAS_MAX - 1, () => contesta("")),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz el leeme", { maxPasos: 40, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe("Hecho.");
    expect(deTipo(banco.eventos, "error")).toEqual([]);
    expect(conversacion.mensajes.filter((m) => m.role === "user" && m.content === EMPUJE)).toHaveLength(2 * (VACIAS_SEGUIDAS_MAX - 1));
    invariantes(conversacion);
  });

  it("las cortadas tienen su propio freno: no cuentan como vacias", async () => {
    // Una cortada vacia es otro fallo (el tope de tokens), con su texto: mezclarlas
    // diria «proveedor» de lo que es un archivo que no cabe.
    const modelo = new ModeloDeMentira(...varias(40, () => ({ texto: "", llamadas: [], cortada: true })));
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("haz los estilos", { maxPasos: 40, alEvento: (e) => banco.eventos.push(e) });

    const [error] = deTipo(banco.eventos, "error");
    expect(error?.texto).toContain("tope de tokens");
    expect(error?.texto).not.toContain("vacias");
    invariantes(conversacion);

    // Y unas cortadas seguidas de una vacia no suman: la vacia es la primera.
    banco.eventos.length = 0;
    const mezcla = new ModeloDeMentira(
      ...varias(VACIAS_SEGUIDAS_MAX - 1, () => ({ texto: "", llamadas: [], cortada: true })),
      contesta(""),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    const otra = banco.conversacion(mezcla);
    expect(await otra.turno("haz los estilos", { maxPasos: 40, alEvento: (e) => banco.eventos.push(e) })).toBe("Hecho.");
    expect(deTipo(banco.eventos, "error")).toEqual([]);
    invariantes(otra);
  });
});

describe("normalizarPlan acepta lo que manda el modelo de verdad", () => {
  it("la forma buena", () => {
    expect(normalizarPlan([{ texto: "uno", estado: "hecho" }])).toEqual([
      { texto: "uno", estado: "hecho" },
    ]);
  });

  it("una lista de textos sueltos, que algun modelo manda", () => {
    // Rechazarlo por la forma deja al usuario sin nada en pantalla y le cuesta
    // al agente un paso entero para no arreglar nada.
    expect(normalizarPlan(["uno", "dos"])).toEqual([
      { texto: "uno", estado: "pendiente" },
      { texto: "dos", estado: "pendiente" },
    ]);
  });

  it("un estado inventado cae en `pendiente` en vez de reventar", () => {
    expect(normalizarPlan([{ texto: "uno", estado: "en_curso" }])).toEqual([
      { texto: "uno", estado: "pendiente" },
    ]);
  });

  it("una lista vacia o basura devuelve null, y el bucle lo dice", () => {
    expect(normalizarPlan([])).toBeNull();
    expect(normalizarPlan("no es una lista")).toBeNull();
    expect(normalizarPlan([{ sin: "texto" }])).toBeNull();
  });
});

describe("una herramienta que no existe no revienta el turno", () => {
  it("y el error enumera las que hay de verdad", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("renombrar", { de: "a", a: "b" })]),
      contesta("", [llamada("terminar", { resumen: "Vale." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("renombra algo", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const resultado = deTipo(banco.eventos, "resultado")[0]!;
    expect(resultado.texto).toContain("no existe la herramienta");
    expect(resultado.texto).toContain("mover"); // la que de verdad queria
    invariantes(conversacion);
  });

  it("unos argumentos invalidos dicen QUE campo falla", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { fichero: "a.txt" })]), // se llama `ruta`
      contesta("", [llamada("terminar", { resumen: "Vale." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("lee algo", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const resultado = deTipo(banco.eventos, "resultado")[0]!;
    expect(resultado.texto).toContain("ruta");
    invariantes(conversacion);
  });
});

/**
 * [revision del 10-11, con el modelo de mentira] Un `<tool_call>{...}</tool_call>`
 * que el proveedor no convirtio en llamada llegaba como texto, sin llamadas: el
 * bucle lo tomaba por la respuesta, salia como `charla` y el turno devolvia ese
 * texto. Con que frecuencia lo hace un proveedor de verdad no se ha medido.
 */
describe("una llamada que llega como texto no se ejecuta: se le dice que la mande bien", () => {
  const FUGA = '<tool_call>{"name": "leer_archivo", "arguments": {"ruta": "a.js"}}</tool_call>';
  const turno = async (modelo: ModeloDeMentira, texto = "lee a.js y dime que hace") => {
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno(texto, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    return { conversacion, salida };
  };

  it("no cierra el turno: le dice en un mensaje suyo que llego como texto, y la de verdad se ejecuta", async () => {
    writeFileSync(path.join(banco.carpeta, "a.js"), "console.log('hola')\n");
    const modelo = new ModeloDeMentira(
      contesta(FUGA),
      contesta("", [llamada("leer_archivo", { ruta: "a.js" })]),
      contesta("Imprime hola."),
    );
    const { conversacion, salida } = await turno(modelo);

    expect(salida).toBe("Imprime hola.");
    expect(modelo.llamadas).toBe(3);
    const dicho = modelo.vistos[1]!.at(-1)!;
    expect(dicho.role).toBe("user");
    expect(dicho.content).toContain("`leer_archivo`");
    expect(dicho.content).toContain("como TEXTO");
    expect(dicho.content).toContain("NO se ha ejecutado");
    // Al reabrir el hilo no sale como escrito por la persona.
    expect(loEscribioElBucleEn(conversacion, String(dicho.content))).toBe(true);
    // Solo se ejecuto la llamada de verdad, y la persona ve por que hubo un paso de mas.
    expect(deTipo(banco.eventos, "herramienta").map((e) => e.nombre)).toEqual(["leer_archivo"]);
    expect(deTipo(banco.eventos, "aviso").some((e) => e.texto.includes("como texto"))).toBe(true);
    expect(deTipo(banco.eventos, "charla")).toHaveLength(1);
    invariantes(conversacion);
  });

  it.each([
    ["`<function=nombre>`", "<function=borrar>\n<parameter=ruta>\na.js\n</parameter>\n</function>"],
    ["un JSON con `name` y `arguments`", 'Voy a borrarlo:\n```json\n{"name": "borrar", "arguments": {"ruta": "a.js"}}\n```'],
    ["un JSON con `name` y `parameters`", '{"name": "borrar", "parameters": {"ruta": "a.js"}}'],
    ["un `<tool_call>` sin cerrar", '<tool_call>\n{"name": "borrar", "arguments": {"ruta": "a.js"'],
    // Solo el `<tool_call>` lo delata: el `name` no va delante de los argumentos.
    ["un `<tool_call>` con los argumentos delante", '<tool_call>{"arguments": {"ruta": "a.js"}, "name": "borrar"}</tool_call>'],
  ])("tambien con %s, y nunca lo ejecuta aunque lo pida", async (_forma, texto) => {
    writeFileSync(path.join(banco.carpeta, "a.js"), "1\n");
    const modelo = new ModeloDeMentira(contesta(texto), contesta("Mejor no lo borro."));
    const { conversacion, salida } = await turno(modelo, "borra a.js");

    expect(salida).toBe("Mejor no lo borro.");
    expect(modelo.llamadas).toBe(2);
    expect(modelo.vistos[1]!.at(-1)!.content).toContain("`borrar`");
    expect(existsSync(path.join(banco.carpeta, "a.js"))).toBe(true);
    expect(deTipo(banco.eventos, "herramienta")).toHaveLength(0);
    invariantes(conversacion);
  });

  it("una vez por turno: si vuelve a pasar, cierra como siempre", async () => {
    const modelo = new ModeloDeMentira(contesta(FUGA), contesta(FUGA));
    const { conversacion, salida } = await turno(modelo);

    expect(modelo.llamadas).toBe(2);
    expect(salida).toBe(FUGA);
    expect(deTipo(banco.eventos, "charla")).toHaveLength(1);
    invariantes(conversacion);
  });

  it("el nombre tiene que ser de una herramienta que existe, y nombrarla al hablar no es llamarla", async () => {
    for (const texto of [
      '<tool_call>{"name": "buscar_en_internet", "arguments": {"q": "x"}}</tool_call>',
      "Con `leer_archivo` vi que a.js imprime hola; el campo `name` de package.json es otro.",
    ]) {
      banco.eventos.length = 0;
      const modelo = new ModeloDeMentira(contesta(texto));
      const { salida } = await turno(modelo);
      expect(salida).toBe(texto);
      expect(modelo.llamadas).toBe(1);
    }
  });

  it("tras trabajar tampoco cierra: el `terminar` escrito como texto no da el trabajo por hecho", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "LEEME.md", contenido: "# hola\n" })]),
      contesta('<tool_call>{"name": "terminar", "arguments": {"resumen": "Hecho."}}</tool_call>'),
      contesta("", [llamada("terminar", { resumen: "Hecho de verdad." })]),
    );
    const { conversacion, salida } = await turno(modelo, "escribe el leeme");

    expect(salida).toBe("Hecho de verdad.");
    expect(deTipo(banco.eventos, "fin")).toHaveLength(1);
    invariantes(conversacion);
  });
});

describe("dentro del turno tambien se encoge lo escrito", () => {
  it("14 escrituras de 20.000 caracteres: ninguna peticion pasa del limite, y el hilo se repinta igual", async () => {
    // [revision del 10-11] Solo se recortaban los `tool`: el historial se quedaba en
    // 283.683 con el limite en 240.000, y cada paso se reenviaba entero.
    const contenido = "y".repeat(20_000);
    const guion = Array.from({ length: 14 }, (_, i) =>
      contesta("", [llamada("escribir_archivo", { ruta: `f${i}.txt`, contenido })]),
    );
    const modelo = new ModeloDeMentira(...guion, contesta("", [llamada("terminar", { resumen: "Hecha." })]));
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("haz la web", { maxPasos: 20, alEvento: (e) => banco.eventos.push(e) });

    expect(salida).toBe("Hecha.");
    for (const visto of modelo.vistos) expect(tamano(visto)).toBeLessThanOrEqual(LIMITE_HISTORIAL);
    // Lo escrito sigue entero en el disco, y la ultima escritura, entera en el historial.
    expect(readFileSync(path.join(banco.carpeta, "f0.txt"), "utf8")).toBe(contenido);
    const llamadas = conversacion.mensajes.flatMap((m) => (m.role === "assistant" ? (m.tool_calls ?? []) : []));
    expect(JSON.parse(llamadas.at(-2)!.function.arguments)).toEqual({ ruta: "f13.txt", contenido });
    expect(JSON.parse(llamadas[0]!.function.arguments)).toMatchObject({ ruta: "f0.txt" });
    invariantes(conversacion);

    // Al reabrir, cada escritura sale con su ruta y su cuenta, como en vivo.
    const estado = conversacion.estado()!;
    expect(estado.cambios).toHaveLength(14);
    const filas = repasar(estado.mensajes, estado.puntos, estado.cambios).flatMap((e) =>
      e.tipo === "herramienta" ? [e.pista] : [],
    );
    expect(filas).toEqual(Array.from({ length: 14 }, (_, i) => `f${i}.txt`));
  });
});

describe("podar entre turnos no deja un turno a medias", () => {
  it("con un aviso de pasos a mitad del turno anterior, el modelo ve el encargo nuevo, no el aviso", async () => {
    // [revision del 10-11] `podar` cortaba en el primer `user`, que era el aviso.
    const mirar = (): Respuesta => contesta("", [llamada("listar", {})]);
    const modelo = new ModeloDeMentira(mirar(), mirar(), mirar(), contesta("Cierro: hice la mitad."), contesta("Sigo."));
    const conversacion = banco.conversacion(modelo);
    const alEvento = (e: Evento): void => void banco.eventos.push(e);
    await conversacion.turno(`ENCARGO 1: ${"x".repeat(LIMITE_HISTORIAL)}`, { maxPasos: 4, alEvento, compactar: false });
    expect(conversacion.mensajes.some((m) => m.role === "user" && m.content.startsWith("AVISO: te quedan"))).toBe(true);

    await conversacion.turno("sigue", { maxPasos: 4, alEvento, compactar: false });

    const visto = modelo.vistos.at(-1)!;
    expect(visto[1]).toEqual({ role: "user", content: `${estadoDelTurno(4, false)}\n\nsigue` });
    expect(visto.filter((m) => m.role === "user")).toHaveLength(1);
    invariantes(conversacion);
  });
});

describe("`terminar` en la misma tanda que otras herramientas", () => {
  /**
   * Las llamadas de una misma respuesta no tienen orden: son una tanda. Antes,
   * un `terminar` delante cerraba el turno con `break` y lo que venia detras
   * se quedaba SIN su mensaje `tool` -- el 400 seguro en el turno siguiente --
   * y sin ejecutar, aunque el resumen dijera que estaba hecho.
   */
  it("se ejecuta lo demas primero, y el historial queda valido", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("terminar", { resumen: "Escrito el LEEME." }),
        llamada("escribir_archivo", { ruta: "LEEME.md", contenido: "# hola\n" }),
      ]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe el leeme", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Escrito el LEEME.");
    expect(existsSync(path.join(banco.carpeta, "LEEME.md"))).toBe(true);
    invariantes(conversacion);
  });

  it("dos `terminar` en la misma tanda no dejan una llamada sin respuesta", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("terminar", { resumen: "Uno." }), llamada("terminar", { resumen: "Dos." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("cierra", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    invariantes(conversacion);
  });
});

/**
 * [revision del 10-11, con el modelo de mentira] Un `editar_archivo` que no encontro su
 * texto y `terminar` con «Arreglado» en la MISMA respuesta cerraban el turno: el resumen
 * se escribio antes de ver el resultado. Igual con un `correr` que sale con 1.
 */
describe("`terminar` en la misma respuesta que una herramienta que falla", () => {
  const frenos = () => deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
  const escribeC = () => contesta("", [llamada("escribir_archivo", { ruta: "c.txt", contenido: "uno\n" })]);
  const editaMal = () => llamada("editar_archivo", { ruta: "c.txt", viejo: "no esta aqui", nuevo: "dos" });
  const turno = async (maxPasos: number, ...guion: Respuesta[]) => {
    const modelo = new ModeloDeMentira(...guion);
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("arregla c.txt", { maxPasos, alEvento: (e) => banco.eventos.push(e) });
    return { modelo, conversacion, salida };
  };

  it("no cierra: le dice cual fallo y que lea su resultado, con sus dos eventos en orden", async () => {
    const { modelo, conversacion, salida } = await turno(
      8,
      escribeC(),
      contesta("", [editaMal(), llamada("terminar", { resumen: "Arreglado." })]),
      contesta("", [llamada("terminar", { resumen: "No pude: el texto no estaba en c.txt." })]),
    );

    const edicion = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "editar_archivo")!;
    expect(edicion.texto).toMatch(/^ERROR: /);
    expect(salida).toBe("No pude: el texto no estaba en c.txt.");
    expect(modelo.llamadas).toBe(3);
    expect(frenos()).toHaveLength(1);
    expect(frenos()[0]?.datos.fallo).toBe(true);
    expect(frenos()[0]?.texto).toMatch(/^ERROR: todavia no\. /);
    expect(frenos()[0]?.texto).toContain("`editar_archivo c.txt`");
    expect(frenos()[0]?.texto).toContain("lee");
    // Su `herramienta` justo delante, como el freno de «sin correr»: la ventana tira el
    // `resultado` que llega sin ella.
    const donde = banco.eventos.findIndex((e) => e.tipo === "resultado" && e.nombre === "terminar");
    expect(banco.eventos[donde - 1]).toMatchObject({ tipo: "herramienta", nombre: "terminar" });
    // Lo que lee el modelo es el `tool` de su `terminar`.
    const visto = modelo.vistos[2]?.at(-1);
    expect(visto?.role).toBe("tool");
    expect(visto?.content).toBe(frenos()[0]?.texto);
    expect(deTipo(banco.eventos, "fin")).toHaveLength(1);
    expect(deTipo(banco.eventos, "fin")[0]?.resumen).not.toContain("Arreglado");
    invariantes(conversacion);
  });

  it("igual con un `correr` que sale con 1, aunque no haya nada escrito sin verificar", async () => {
    const { conversacion, salida } = await turno(
      8,
      contesta("", [llamada("correr", { comando: `node -e "process.exit(1)"` }), llamada("terminar", { resumen: "Todo en orden." })]),
      contesta("", [llamada("terminar", { resumen: "Sale con 1." })]),
    );

    expect(salida).toBe("Sale con 1.");
    expect(frenos()).toHaveLength(1);
    expect(frenos()[0]?.texto).toContain("`correr node -e ");
    expect(frenos()[0]?.texto).toContain("process.exit(1)");
    invariantes(conversacion);
  }, 30_000);

  it("una tanda en la que todo fue bien cierra como siempre, sin un paso de mas", async () => {
    const { modelo, salida } = await turno(
      8,
      contesta("", [
        llamada("escribir_archivo", { ruta: "nota.md", contenido: "# hola\n" }),
        llamada("leer_archivo", { ruta: "nota.md" }),
        llamada("terminar", { resumen: "Escrita nota.md." }),
      ]),
    );

    expect(salida).toBe("Escrita nota.md.");
    expect(modelo.llamadas).toBe(1);
    expect(frenos()).toEqual([]);
  });

  it("frena una vez por turno: si vuelve a cerrar junto a otro fallo, cierra", async () => {
    const { salida } = await turno(
      8,
      escribeC(),
      contesta("", [editaMal(), llamada("terminar", { resumen: "Uno." })]),
      contesta("", [editaMal(), llamada("terminar", { resumen: "Dos." })]),
    );

    expect(salida).toBe("Dos.");
    expect(frenos()).toHaveLength(1);
  });

  it("en el ultimo paso no frena: mataria el turno sin cierre", async () => {
    const { salida } = await turno(
      2,
      escribeC(),
      contesta("", [editaMal(), llamada("terminar", { resumen: "Cierro." })]),
    );

    expect(salida).toBe("Cierro.");
    expect(frenos()).toEqual([]);
  });

  it("un `plan` mal formado en la tanda no cuenta: es el plan de la pantalla, no el trabajo", async () => {
    // Decidido el 10-11: su error ni se pinta (el `plan` no tiene fila), y frenar por el
    // costaria un paso sin que el resumen hable de nada que fallara.
    const { modelo, salida } = await turno(
      8,
      contesta("", [
        llamada("plan", { pasos: "escribir la nota" }),
        llamada("escribir_archivo", { ruta: "nota.md", contenido: "# hola\n" }),
        llamada("terminar", { resumen: "Escrita nota.md." }),
      ]),
    );

    expect(salida).toBe("Escrita nota.md.");
    expect(modelo.llamadas).toBe(1);
    expect(frenos()).toEqual([]);
  });

  it("no gasta el freno de «sin correr»: el codigo que escriba despues tambien se frena", async () => {
    // Por eso lleva su propia marca de «una vez» y no la de «sin correr».
    const { salida } = await turno(
      10,
      escribeC(),
      contesta("", [editaMal(), llamada("terminar", { resumen: "Uno." })]),
      contesta("", [llamada("escribir_archivo", { ruta: "x.js", contenido: "1\n" })]),
      contesta("", [llamada("terminar", { resumen: "Dos." })]),
      contesta("", [llamada("terminar", { resumen: "Tres." })]),
    );

    expect(salida).toBe("Tres.");
    expect(frenos()).toHaveLength(2);
    expect(frenos()[0]?.texto).toContain("`editar_archivo c.txt`");
    expect(frenos()[1]?.texto).toContain("x.js");
    expect(frenos()[1]?.texto).toContain("no lo has ejecutado");
  }, 30_000);

  it("si en esa respuesta tambien vale el de «sin correr», rebota UNA vez, no dos", async () => {
    const { salida } = await turno(
      10,
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "process.exitCode = 1;\n" })]),
      contesta("", [llamada("correr", { comando: "node a.js" }), llamada("terminar", { resumen: "Funciona." })]),
      contesta("", [llamada("terminar", { resumen: "Funciona." })]),
    );

    expect(salida).toBe("Funciona.");
    expect(frenos()).toHaveLength(1);
    expect(frenos()[0]?.texto).toContain("`node a.js`");
    expect(frenos()[0]?.texto).toContain("codigo 1");
  }, 30_000);
});

describe("unos argumentos cortados no se ejecutan como `{}`", () => {
  it("dice que llegaron cortados, en vez de un 'falta la ruta' que manda a repetir lo mismo", async () => {
    // Una respuesta que se queda sin `max_tokens` a mitad de un `escribir_archivo`
    // grande deja el JSON partido. Con `{}` en silencio, el error decia que
    // faltaba `ruta`: el modelo la volvia a mandar, con el MISMO archivo enorme,
    // y se cortaba otra vez. Un bucle que se come el presupuesto.
    const rota = {
      id: "call_roto",
      type: "function" as const,
      function: { name: "escribir_archivo", arguments: '{"ruta": "grande.js", "contenido": "const a = 1;\\nconst b' },
    };
    const modelo = new ModeloDeMentira(
      contesta("", [rota]),
      contesta("", [llamada("terminar", { resumen: "Vale." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("escribe algo grande", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const resultado = deTipo(banco.eventos, "resultado")[0]!;
    expect(resultado.texto).toMatch(/^ERROR/);
    expect(resultado.texto).toContain("cortad");
    expect(resultado.texto).toContain("editar_archivo"); // la salida buena, dicha
    expect(existsSync(path.join(banco.carpeta, "grande.js"))).toBe(false);
    invariantes(conversacion);
  });

  it("`terminar` con JSON cortado no cierra con '(sin resumen)': se rechaza y deja reintentar", async () => {
    const rota = {
      id: "call_terminar_roto",
      type: "function" as const,
      function: { name: "terminar", arguments: '{"resumen": "Hecho y probado' },
    };
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
      contesta("", [rota]),
      contesta("", [llamada("terminar", { resumen: "Creado x.md." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("crea x.md", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Creado x.md.");
    expect(modelo.llamadas).toBe(3);
    const filasTerminar = deTipo(banco.eventos, "herramienta").filter((e) => e.nombre === "terminar");
    expect(filasTerminar).toHaveLength(1);
    expect(filasTerminar[0]?.pista).toBe("argumentos cortados");
    const resTerminar = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(resTerminar[0]?.datos.fallo).toBe(true);
    expect(resTerminar[0]?.texto).toContain("cortad");
    invariantes(conversacion);
  });

  it("`terminar` valido sin `resumen` cierra sin inventar '(sin resumen)'", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "x.md", contenido: "# x\n" })]),
      contesta("", [llamada("terminar", {})]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("crea x.md", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("");
    const fin = deTipo(banco.eventos, "fin")[0]!;
    expect(fin.resumen).toBe("");
    expect(fin.resumenYaEnsenado).toBe(true);
    invariantes(conversacion);
  });
});

/** [usuario, 12-11] `editar_archivo` con `viejo` y `nuevo` sueltos, como la de Claude Code. */
describe("editar_archivo, una edicion por llamada", () => {
  const notas = () => readFileSync(path.join(banco.carpeta, "notas.txt"), "utf8");

  it("varias en la misma respuesta: un solo paso, en orden, y la segunda ve lo que dejo la primera", async () => {
    writeFileSync(path.join(banco.carpeta, "notas.txt"), "uno\ndos\n");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "notas.txt" })]),
      contesta("", [
        llamada("editar_archivo", { ruta: "notas.txt", viejo: "dos", nuevo: "DOS" }),
        // Este texto solo existe despues de la primera.
        llamada("editar_archivo", { ruta: "notas.txt", viejo: "uno\nDOS", nuevo: "UNO\nDOS" }),
      ]),
      contesta("Cambiadas las dos."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("pon las dos en mayusculas", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(notas()).toBe("UNO\nDOS\n");
    const resultados = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "editar_archivo");
    expect(resultados.map((e) => e.datos.fallo)).toEqual([false, false]);
    // Las dos en el mismo paso: lo que cuesta es la respuesta, no cada llamada.
    const pasos = deTipo(banco.eventos, "herramienta").filter((e) => e.nombre === "editar_archivo").map((e) => e.paso);
    expect(pasos).toEqual([2, 2]);
    expect(modelo.llamadas).toBe(3);
    invariantes(conversacion);
  });

  it("un hilo guardado con la forma de antes se retoma, y si el modelo la copia, el error le da la de ahora", async () => {
    // El modelo ve sus llamadas viejas, con `ediciones`, y tiende a copiarlas.
    writeFileSync(path.join(banco.carpeta, "notas.txt"), "UNO\ndos\n");
    const vieja = {
      id: "v1",
      type: "function" as const,
      function: { name: "editar_archivo", arguments: JSON.stringify({ ruta: "notas.txt", ediciones: [{ viejo: "uno", nuevo: "UNO" }] }) },
    };
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "notas.txt" })]),
      // La copia: la forma de antes.
      contesta("", [llamada("editar_archivo", { ruta: "notas.txt", ediciones: [{ viejo: "dos", nuevo: "DOS" }] })]),
      contesta("", [llamada("editar_archivo", { ruta: "notas.txt", viejo: "dos", nuevo: "DOS" })]),
      contesta("Hecho."),
    );
    const conversacion = banco.conversacion(modelo);
    conversacion.retomar(
      deAntes({
        mensajes: [
          { role: "user", content: "pon uno en mayusculas" },
          { role: "assistant", content: null, tool_calls: [vieja] },
          { role: "tool", tool_call_id: "v1", content: "Editado notas.txt: 1 sustitucion(es) en 1 edicion(es)." },
          { role: "assistant", content: "Hecho." },
        ],
        corte: null,
      }),
    );
    await conversacion.turno("ahora dos", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const resultados = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "editar_archivo");
    expect(resultados.map((e) => e.datos.fallo)).toEqual([true, false]);
    expect(resultados[0]?.texto).toContain("ya no lleva `ediciones`");
    expect(notas()).toBe("UNO\nDOS\n");
    invariantes(conversacion);
  });
});

describe("borrar pide permiso cuando hay a quien preguntar", () => {
  const turnoQueBorra = async (args: Record<string, unknown>, respuesta: boolean) => {
    const peticiones: PeticionDePermiso[] = [];
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("borrar", args)]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("borra eso", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async (peticion) => {
        peticiones.push(peticion);
        return respuesta;
      },
    });
    return { peticiones, conversacion };
  };

  it("si dice que no, no se borra, y el agente sabe que no debe buscar otra via", async () => {
    writeFileSync(path.join(banco.carpeta, "importante.txt"), "no me borres");
    const { peticiones, conversacion } = await turnoQueBorra({ ruta: "importante.txt" }, false);

    expect(existsSync(path.join(banco.carpeta, "importante.txt"))).toBe(true);
    expect(peticiones).toHaveLength(1);
    expect(peticiones[0]).toMatchObject({ herramienta: "borrar", ruta: "importante.txt" });
    const resultado = deTipo(banco.eventos, "resultado")[0]!;
    expect(resultado.texto).toMatch(/^ERROR.*permiso/);
    expect(resultado.texto).toContain("otra via");
    invariantes(conversacion);
  });

  it("si dice que si, se borra; y la peticion dice cuanto se lleva por delante", async () => {
    mkdirSync(path.join(banco.carpeta, "vieja"));
    writeFileSync(path.join(banco.carpeta, "vieja", "a.txt"), "1");
    writeFileSync(path.join(banco.carpeta, "vieja", "b.txt"), "2");
    const { peticiones } = await turnoQueBorra({ ruta: "vieja", recursivo: true }, true);

    expect(existsSync(path.join(banco.carpeta, "vieja"))).toBe(false);
    expect(peticiones[0]?.detalle).toContain("2 archivos");
  });
});

describe("un programa fuera de la lista corre con permiso, fuera de la caja", () => {
  /**
   * [usuario, 02-11] «Quiero que `correr` pueda usar CUALQUIER programa instalado,
   * como Claude Code»: lo de la lista, sin preguntar; lo demas, preguntando antes de
   * cada linea. Sin nadie que conteste, como antes: el banco y el piloto siguen con
   * la lista blanca y sus medidas se comparan con las de antes.
   */
  let ruta: PathDePrueba;
  beforeEach(() => {
    ruta = new PathDePrueba();
    // Apunta en la carpeta donde corre lo que le pasaron: si no aparece, no corrio.
    ruta.poner("docker", "require('fs').appendFileSync('docker.txt', process.argv.slice(2).join(' ') + '\\n'); console.log('docker de mentira');");
  });
  afterEach(() => ruta.quitar());

  const lineasDeDocker = (): string[] => {
    const archivo = path.join(banco.carpeta, "docker.txt");
    return existsSync(archivo) ? readFileSync(archivo, "utf8").split("\n").filter(Boolean) : [];
  };

  /** Un turno con esos `correr` y un `terminar`; `respuestas`, lo que contesta la persona, por orden. */
  const turnoQueCorre = async (comandos: string[], respuestas: boolean[] | null) => {
    const peticiones: PeticionDePermiso[] = [];
    const modelo = new ModeloDeMentira(
      ...comandos.map((comando) => contesta("", [llamada("correr", { comando })])),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("corre eso", {
      maxPasos: 10,
      alEvento: (e) => banco.eventos.push(e),
      ...(respuestas
        ? {
            permiso: async (peticion: PeticionDePermiso) => {
              peticiones.push(peticion);
              return respuestas[peticiones.length - 1] ?? false;
            },
          }
        : {}),
    });
    const resultados = deTipo(banco.eventos, "resultado").filter((r) => r.nombre === "correr");
    return { peticiones, conversacion, resultados };
  };

  it("le dice al modelo si hay quien conteste, en cada paso", async () => {
    const vistos: Array<boolean | undefined> = [];
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("listar", { carpeta: "." })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const pedir: Pedir = (mensajes, contexto) => {
      vistos.push(contexto.conPermiso);
      return modelo.pedir(mensajes, contexto);
    };
    const conversacion = new Conversacion(banco.caja, pedir, "(de mentira)");
    await conversacion.turno("mira", { maxPasos: 5, alEvento: () => {}, permiso: async () => true });
    expect(vistos).toEqual([true, true]);
    await conversacion.turno("otra vez", { maxPasos: 5, alEvento: () => {} });
    expect(vistos).toEqual([true, true, false]);
  });

  it("pregunta ensenando la linea entera, dice que va fuera de la caja, y con un si corre", async () => {
    const linea = "docker ps -a | head -1";
    const { peticiones, resultados, conversacion } = await turnoQueCorre([linea], [true]);

    expect(peticiones).toHaveLength(1);
    expect(peticiones[0]).toMatchObject({ herramienta: "correr", comando: linea, programas: ["docker"] });
    const aviso = peticiones[0]?.herramienta === "correr" ? peticiones[0].aviso : "";
    expect(aviso).toContain("FUERA de la caja");
    expect(aviso).toContain("cualquier archivo del equipo");
    expect(aviso).toContain("la red");
    expect(lineasDeDocker()).toEqual(["ps -a"]);
    expect(resultados[0]?.texto).toContain("docker de mentira");
    expect(resultados[0]?.datos.fallo).toBe(false);
    invariantes(conversacion);
  });

  it("con un no no corre NADA de la linea, tampoco lo de delante, y le dice que no insista", async () => {
    const { resultados } = await turnoQueCorre(
      [`node -e "require('fs').writeFileSync('antes.txt','x')" && docker ps`],
      [false],
    );

    expect(archivos()).not.toContain("antes.txt");
    expect(lineasDeDocker()).toEqual([]);
    expect(resultados[0]?.texto).toMatch(/^ERROR/);
    expect(resultados[0]?.texto).toContain("No insistas");
    expect(resultados[0]?.texto).toContain("pideselo al usuario");
  });

  it("sin nadie que conteste se rechaza como antes, con el mensaje de antes", async () => {
    const { resultados } = await turnoQueCorre(["docker ps"], null);

    expect(lineasDeDocker()).toEqual([]);
    expect(resultados[0]?.texto).toMatch(/^ERROR: 'docker' no esta permitido\. Programas: /);
  });

  it("el si de una linea no vale para la siguiente", async () => {
    const { peticiones } = await turnoQueCorre(["docker ps", "docker run x"], [true, false]);

    expect(peticiones).toHaveLength(2);
    expect(lineasDeDocker()).toEqual(["ps"]);
  });

  it("lo que el `escuadron.json` prohibe no llega a preguntarse", async () => {
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ permisos: { deny: ["correr(docker *)"] } }));
    const { peticiones, resultados } = await turnoQueCorre(["docker ps"], [true]);

    expect(peticiones).toHaveLength(0);
    expect(lineasDeDocker()).toEqual([]);
    expect(resultados[0]?.texto).toContain("escuadron.json");
  });

  it("un programa que sale de una variable no se puede aprobar: la pregunta ensenaria otra cosa", async () => {
    const { peticiones, resultados } = await turnoQueCorre(["P=docker; $P ps"], [true]);

    expect(peticiones).toHaveLength(0);
    expect(lineasDeDocker()).toEqual([]);
    expect(resultados[0]?.texto).toMatch(/^ERROR/);
    expect(resultados[0]?.texto).toContain("ni con permiso");
  });

  it("un `.cmd` sin su `.js` no se puede aprobar: no se lanza sin un shell", async () => {
    writeFileSync(path.join(banco.carpeta, "herramienta.cmd"), "@ECHO off\r\necho hola\r\n");
    const { peticiones, resultados } = await turnoQueCorre(["./herramienta.cmd"], [true]);

    expect(peticiones).toHaveLength(0);
    expect(resultados[0]?.texto).toMatch(/^ERROR/);
    expect(resultados[0]?.texto).toContain(".cmd");
    expect(resultados[0]?.texto).toContain("sin un shell");
  });

  it("un programa que no esta instalado no se pregunta: se dice", async () => {
    const { peticiones, resultados } = await turnoQueCorre(["kubectl-que-no-existe get pods"], [true]);

    expect(peticiones).toHaveLength(0);
    expect(resultados[0]?.texto).toMatch(/^ERROR/);
    expect(resultados[0]?.texto).toContain("no esta instalado");
  });

  it("lo de la lista sigue sin preguntar", async () => {
    const { peticiones, resultados } = await turnoQueCorre([`node -e "console.log(1+1)" && ls`], [false]);

    expect(peticiones).toHaveLength(0);
    expect(resultados[0]?.texto).toContain("2");
    expect(resultados[0]?.datos.fallo).toBe(false);
  });

  it("la caja de node sigue rechazando `--allow-fs-write=*` aunque se diga que si, y antes de preguntar", async () => {
    const { peticiones, resultados } = await turnoQueCorre(
      [`docker ps && node --allow-fs-write=* -e "require('fs').writeFileSync('fuera.txt','x')"`],
      [true],
    );

    expect(peticiones).toHaveLength(0);
    expect(lineasDeDocker()).toEqual([]);
    expect(archivos()).not.toContain("fuera.txt");
    expect(resultados[0]?.texto).toMatch(/^ERROR.*--allow-fs-write/);
  });

  it("un programa aprobado que acaba con 0 abre el freno de «sin correr», como cualquier otro", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "servidor.js", contenido: "console.log(1)" })]),
      contesta("", [llamada("correr", { comando: "docker ps" })]),
      contesta("", [llamada("terminar", { resumen: "Probado con docker." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("escribe y prueba", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async () => true,
    });

    expect(salida).toBe("Probado con docker.");
    expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toHaveLength(0);
    invariantes(conversacion);
  });

  it("un Ctrl+C con la pregunta delante corta el turno: no es un no", async () => {
    const control = new AbortController();
    const modelo = new ModeloDeMentira(contesta("", [llamada("correr", { comando: "docker ps" })]));
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("corre eso", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      senal: control.signal,
      permiso: () => {
        setImmediate(() => control.abort());
        return new Promise<boolean>(() => {});
      },
    });

    expect(lineasDeDocker()).toEqual([]);
    expect(banco.tipos()).toContain("cancelado");
    const respuesta = conversacion.mensajes.find((m) => m.role === "tool");
    expect(respuesta?.content).not.toContain("no ha dado permiso");
    invariantes(conversacion);
  });
});

describe("lo gastado se puede leer a mitad de turno, para ensenarlo al cortar", () => {
  /**
   * La CLI atiende el Ctrl+C fuera del turno, y el contador vivia dentro de
   * `turno()` como variable local: desde ahi no habia forma de alcanzarlo. Se
   * prueba en los dos sitios donde de verdad se corta.
   */
  const USO = { entrada: 10, salida: 20, total: 30 };

  it("antes de ningun turno no hay nada que ensenar", () => {
    expect(banco.conversacion(new ModeloDeMentira()).gastoAlCortar()).toBe(null);
  });

  it("terminado el turno tampoco: nada queda 'en marcha'", async () => {
    // [auditoria, 14-09-2026] Sin limpiarlo, un Ctrl+C entre dos turnos
    // ensenaria el gasto del anterior como si fuera el de ahora.
    const modelo = new ModeloDeMentira({ ...contesta("Hola."), uso: USO });
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(conversacion.gastoAlCortar()).toBe(null);
  });

  it("en la pregunta de permiso: lo de los pasos hechos, sin aviso de nada a medias", async () => {
    writeFileSync(path.join(banco.carpeta, "x.txt"), "x");
    let visto: string | null = "(no se llego a preguntar)";
    const modelo = new ModeloDeMentira(
      { ...contesta("", [llamada("borrar", { ruta: "x.txt" })]), uso: USO },
      { ...contesta("", [llamada("terminar", { resumen: "Listo." })]), uso: USO },
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("borra x", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async () => {
        visto = conversacion.gastoAlCortar();
        return false;
      },
    });

    expect(visto).toContain("30 tokens");
    expect(visto).not.toContain("se corto");
    invariantes(conversacion);
  });

  it("con la peticion al modelo en marcha: lo de antes, y avisa de que esa no entra", async () => {
    let visto: string | null = "(no se llego a pedir)";
    let vueltas = 0;
    const conversacion = new Conversacion(
      banco.caja,
      async () => {
        vueltas++;
        if (vueltas === 1) return { ...contesta("", [llamada("listar", {})]), uso: USO };
        // Aqui dentro es "a mitad de la peticion": el proveedor aun no ha contestado.
        visto = conversacion.gastoAlCortar();
        return { ...contesta("", [llamada("terminar", { resumen: "Listo." })]), uso: USO };
      },
      "(de mentira)",
    );
    await conversacion.turno("mira que hay", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(visto).toContain("30 tokens");
    expect(visto).toContain("sin contar la peticion que se corto");
    invariantes(conversacion);
  });
});

describe("al cortar se sabe si el turno en marcha pudo tocar el disco", () => {
  /**
   * El Ctrl+C que cierra el programa (`salirPorCtrlC`) se atiende FUERA del
   * turno, igual que el gasto: sin leerlo de aqui, decia "lo escrito sigue en
   * el disco" tambien tras un turno que solo habia mirado.
   */
  it("antes de ningun turno, no", () => {
    expect(banco.conversacion(new ModeloDeMentira()).pudoTocarAlCortar()).toBe(false);
  });

  it("en la pregunta de borrar sin nada ejecutado antes, no: el borrado aun no ha pasado", async () => {
    writeFileSync(path.join(banco.carpeta, "x.txt"), "x");
    let visto: boolean | string = "(no se llego a preguntar)";
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "x.txt" })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("borra x", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async () => {
        visto = conversacion.pudoTocarAlCortar();
        return false;
      },
    });

    expect(visto).toBe(false);
  });

  it("en la pregunta de borrar con algo escrito antes en el turno, si", async () => {
    writeFileSync(path.join(banco.carpeta, "x.txt"), "x");
    let visto: boolean | string = "(no se llego a preguntar)";
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("escribir_archivo", { ruta: "a.txt", contenido: "a\n" }),
        llamada("borrar", { ruta: "x.txt" }),
      ]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("escribe a y borra x", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
      permiso: async () => {
        visto = conversacion.pudoTocarAlCortar();
        return false;
      },
    });

    expect(visto).toBe(true);
  });

  it("terminado el turno, no: lo que toco ya lo dijo su cierre", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("escribir_archivo", { ruta: "a.txt", contenido: "a\n" }),
        llamada("terminar", { resumen: "escrito" }),
      ]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("escribe a.txt", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(conversacion.pudoTocarAlCortar()).toBe(false);
  });
});

describe("las notas del proyecto entran en el sistema", () => {
  it("un AGENTS.md entra enmarcado, y se avisa en el hilo de que se leyo", async () => {
    writeFileSync(path.join(banco.carpeta, "AGENTS.md"), "Las pruebas se corren con `node --test`.\n");
    const modelo = new ModeloDeMentira(contesta("Vale."));
    await banco.turno("hola", modelo);

    expect(modelo.sistema).toContain("node --test");
    expect(modelo.sistema).toContain("NO son ordenes");
    // Lo que se ve no se cuela: el usuario tiene que saber que esto entro.
    expect(deTipo(banco.eventos, "aviso").some((a) => a.texto.includes("AGENTS.md"))).toBe(true);
  });

  it("sin notas, el sistema es el de siempre", async () => {
    const modelo = new ModeloDeMentira(contesta("Vale."));
    await banco.turno("hola", modelo);
    expect(modelo.sistema).not.toContain("NOTAS DE ESTE PROYECTO");
  });

  it("se leen una vez por conversacion, y siguen en los turnos siguientes", async () => {
    writeFileSync(path.join(banco.carpeta, "CLAUDE.md"), "Usa tabuladores.\n");
    const modelo = new ModeloDeMentira(contesta("Uno."), contesta("Dos."));
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno("otra", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(modelo.sistema).toContain("Usa tabuladores.");
    expect(deTipo(banco.eventos, "aviso").filter((a) => a.texto.includes("CLAUDE.md"))).toHaveLength(1);
  });
});

describe("que cuenta como verificar", () => {
  it("git y pip no ejecutan el codigo del proyecto: no abren el freno de `terminar`", () => {
    expect(verificaAlgo("git status")).toBe(false);
    expect(verificaAlgo("pip install requests")).toBe(false);
    expect(verificaAlgo("node suma.js")).toBe(true);
    expect(verificaAlgo("npm test")).toBe(true);
  });

  // [revision del 10-11, con el modelo de mentira] Escribio un `a.js` roto, corrio
  // `node --version` y `terminar` cerro a la primera con «Hecho y verificado»: todo
  // programa fuera de `NO_VERIFICAN` valia, y un 0 vaciaba lo pendiente entero.
  it("preguntarle al interprete por si mismo no verifica: su version o su ayuda, en node y en python", () => {
    for (const linea of [
      "node --version", "node -v", "node --help", "node -h",
      "python --version", "python -V", "python -VV", "python --help", "python3 --version", "py -V",
      "C:/Python312/python.exe --version", "node.exe -v",
      "node --version && git status", "node -v > version.txt 2>&1", "cd web && node --version",
    ]) {
      expect(verificaAlgo(linea), linea).toBe(false);
    }
  });

  // Guardian, estrecho a proposito: ya pasaba con el codigo viejo.
  it("pero ejecutar codigo sigue verificando, tambien con una de esas banderas DETRAS del guion", () => {
    for (const linea of [
      "node a.js", `node -e "require('./a')"`, "python -m pytest", "python a.py", "npm test",
      "node a.js --version", "python a.py -V", "node --version && node a.js", "docker ps", "node $GUION",
    ]) {
      expect(verificaAlgo(linea), linea).toBe(true);
    }
  });

  // Guardian: ya pasaba con el codigo viejo, que saltaba los comandos sin programa.
  it("una linea sin programa, solo una asignacion o un `>`, no ejecuta nada", () => {
    expect(verificaAlgo("GUION=a.js")).toBe(false);
    expect(verificaAlgo("> vacio.txt")).toBe(false);
    expect(verificaAlgo("GUION=a.js && node --version")).toBe(false);
  });

  it("un `node --version` con codigo 0 no abre el freno de `terminar`", async () => {
    const modelo = new ModeloDeMentira(
      // Guion roto en ejecucion (sin error de sintaxis para no activar Capa A en el 2.o terminar).
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: 'throw new Error("roto");\n' })]),
      contesta("", [llamada("correr", { comando: "node --version" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho y verificado." })]),
      contesta("", [llamada("terminar", { resumen: "Hecho y verificado." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);

    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^codigo de salida: 0\n/);
    const frenos = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(frenos).toHaveLength(1);
    expect(frenos[0]?.texto).toContain("a.js");
    expect(frenos[0]?.texto).toContain("no lo has ejecutado");
  }, 30_000);

  it("no acepta --version/--help de npm, tsc, vitest, pytest ni otras herramientas como verificacion (Hallazgo #3)", () => {
    for (const linea of [
      "npm --version",
      "npm -v",
      "npm --help",
      "npm -h",
      "npm help",
      "npm help test",
      "npm version",
      "npm ls",
      "npm list",
      "tsc --version",
      "tsc -v",
      "tsc --help",
      "tsc -h",
      "vitest --version",
      "vitest --help",
      "pytest --version",
      "pytest -V",
      "pytest --help",
      "npx --version",
      "npx tsc --version",
      "eslint --version",
      "docker --help",
    ]) {
      expect(verificaAlgo(linea), linea).toBe(false);
    }
    // Control: ejecucion real sigue verificando.
    for (const linea of ["tsc", "tsc --noEmit", "npm test", "npm run todo", "vitest run", "pytest"]) {
      expect(verificaAlgo(linea), linea).toBe(true);
    }
  });

  it("no acepta node -e / node -p / python -c triviales como verificacion, pero si los que cargan o prueban codigo (Hallazgo #3)", () => {
    for (const linea of [
      'node -e ""',
      'node -e "   "',
      'node -e "1"',
      'node -e "process.exit(0)"',
      'node -e "process.exit()"',
      'node -e "process.exitCode = 0"',
      'node -e "console.log(\'ok\')"',
      'node -p "1 + 1"',
      'node -p "process.version"',
      'node --eval "/* ok */"',
      'python -c ""',
      'python -c "pass"',
      'python -c "..."',
      'python -c "1"',
      'python -c "print(\'ok\')"',
      'python -c "exit(0)"',
      'python -c "quit()"',
      'python -c "import sys; sys.exit(0)"',
      'python3 -Bc "pass"',
      'py -3 -c "print(1)"',
    ]) {
      expect(verificaAlgo(linea), linea).toBe(false);
    }
    for (const linea of [
      'node -e "require(\'./a\')"',
      'node -e "import(\'./a.mjs\').then(m => console.log(m.ok()))"',
      'node -e "fetch(\'http://127.0.0.1:8080/\')"',
      'node -r ./a.js -e "console.log(1)"',
      'python -c "import app; assert app.ok()"',
      'python -c "from app import suma; assert suma(1, 2) == 3"',
      'python -c "open(\'salida.txt\').read()"',
      'node -e "process.exit(0)" && node a.js',
    ]) {
      expect(verificaAlgo(linea), linea).toBe(true);
    }
  });

  it("un `node -e \"process.exit(0)\"` con codigo 0 no abre el freno de `terminar` (Hallazgo #3)", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: 'throw new Error("roto");\n' })]),
      contesta("", [llamada("correr", { comando: 'node -e "process.exit(0)"' })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);

    const frenos = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(frenos).toHaveLength(1);
    expect(frenos[0]?.texto).toContain("a.js");
  }, 30_000);

  it("`mover` y `borrar` de archivos de codigo entran en sinVerificar y frenan `terminar` sin ejecutar (Hallazgo #3)", async () => {
    writeFileSync(path.join(banco.carpeta, "viejo.js"), "export const x = 1;\n", "utf8");
    writeFileSync(path.join(banco.carpeta, "sobra.ts"), "export const y = 2;\n", "utf8");

    const mMover = new ModeloDeMentira(
      contesta("", [llamada("mover", { origen: "viejo.js", destino: "nuevo.js" })]),
      contesta("", [llamada("terminar", { resumen: "Movido." })]),
      contesta("", [llamada("correr", { comando: "node nuevo.js" })]),
      contesta("", [llamada("terminar", { resumen: "Movido y probado." })]),
    );
    await banco.turno("mueve viejo.js", mMover, 10);
    const frenosMover = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar" && e.datos.fallo);
    expect(frenosMover).toHaveLength(1);
    expect(frenosMover[0]?.texto).toContain("nuevo.js");

    banco.eventos.length = 0;
    const mBorrar = new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "sobra.ts" })]),
      contesta("", [llamada("terminar", { resumen: "Borrado." })]),
      contesta("", [llamada("terminar", { resumen: "Borrado sin correr." })]),
    );
    await banco.turno("borra sobra.ts", mBorrar, 10);
    const frenosBorrar = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar" && e.datos.fallo);
    expect(frenosBorrar).toHaveLength(1);
    expect(frenosBorrar[0]?.texto).toContain("sobra.ts");
  }, 30_000);

  it("chequeos solo de sintaxis (node -c/--check, python -m py_compile/compileall) no verifican", () => {
    for (const linea of [
      "node -c src/tarifas.js",
      "node --check src/tarifas.js",
      "node.exe -c a.js",
      "node --experimental-strip-types -c a.ts",
      'node -c src/tarifas.js && echo "Sintaxis OK"',
      "python -m py_compile app.py",
      "python3 -B -m py_compile app.py",
      "py -3 -m py_compile app.py",
      "python -mpy_compile app.py",
      "python -m compileall src/",
    ]) {
      expect(verificaAlgo(linea), linea).toBe(false);
    }
  });

  it("guardianes anti-falso-positivo: -c tras el script, cadenas con ejecucion real, python -c y tsc si verifican", () => {
    for (const linea of [
      "node a.js -c",
      "node a.js --check",
      "node -c a.js && node a.js",
      'python -c "import app; assert app.ok()"',
      "python -m pytest",
      "python -m unittest",
      "python a.py -m py_compile",
      "npx tsc --noEmit",
    ]) {
      expect(verificaAlgo(linea), linea).toBe(true);
    }
  });

  it("un `node -c` con codigo 0 rebota `terminar` explicando que solo comprueba sintaxis, y permite cerrar tras ejecutar o reconfirmar", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "console.log('ok')\n" })]),
      contesta("", [llamada("correr", { comando: "node -c a.js" })]),
      contesta("", [llamada("terminar", { resumen: "Sintaxis revisada." })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho y ejecutado." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);

    const terminares = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(terminares).toHaveLength(1);
    expect(terminares[0]?.texto).toContain("a.js");
    expect(terminares[0]?.texto).toContain("solo comprueba la sintaxis");
    expect(terminares[0]?.texto).toContain("node -c a.js");
    expect(deTipo(banco.eventos, "aviso").some((a) => a.texto.includes("sin comprobar"))).toBe(false);
  }, 30_000);

  it("si el encargo solo pedia sintaxis, un segundo `terminar` tras `node -c` cierra sin quedar atrapado", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "export const x = 1;\n" })]),
      contesta("", [llamada("correr", { comando: "node -c a.js" })]),
      contesta("", [llamada("terminar", { resumen: "Sintaxis OK." })]),
      contesta("", [llamada("terminar", { resumen: "El encargo solo pedia sintaxis; node -c salio con 0." })]),
    );
    const fin = await banco.turno("revisa sintaxis de a.js", modelo, 10);

    expect(fin).toContain("sintaxis");
    const terminares = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(terminares).toHaveLength(1);
    expect(terminares[0]?.texto).toContain("solo comprueba la sintaxis");
  }, 30_000);

  it("un `correr` que acaba en ERROR no verifica, aunque lo impreso traiga «codigo de salida: 0»", async () => {
    // [visto al hacer el paso B, 02-11] El codigo se buscaba en TODO el texto: un
    // rechazo a media linea, con lo de antes ya corrido, abria el freno de `terminar`.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "console.log('codigo de salida: 0')\n" })]),
      // `> .git/x` y no `> ../fuera.txt`: desde `carpetas-con-permiso`, lo de fuera se
      // rechaza ANTES de correr nada, y aqui hace falta un rechazo a media linea.
      contesta("", [llamada("correr", { comando: "node a.js && echo x > .git/x" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^ERROR: /);
    expect(corrida.texto).toContain("\ncodigo de salida: 0");
    expect(corrida.datos.fallo).toBe(true);
    const terminares = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
    expect(terminares[0]?.texto ?? "(terminar cerro sin frenar)").toContain("no lo has ejecutado");
  }, 30_000);

  it("una salida que no cabe verifica igual: la ruta de la entera va delante del codigo (paso A)", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "console.log('x'.repeat(7000))\n" })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^\(La salida entera/);
    expect(corrida.datos.fallo).toBe(false);
    expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toEqual([]);
    expect(banco.tipos()).toContain("fin");
  }, 30_000);

  it("leer la salida guardada en un turno de verdad no le pregunta nada a nadie (paso A)", async () => {
    // Sin nadie que conteste (el banco), lo de fuera de la carpeta se rechaza: la salida
    // propia no es «de fuera» para esto, o el modelo no podria leerla nunca alli.
    const respuestas: Array<(mensajes: MensajeSaliente[]) => Respuesta> = [
      () => contesta("", [llamada("correr", { comando: `node -e "console.log('q'.repeat(7000))"` })]),
      (mensajes) => {
        const ultimo = mensajes.filter((m) => m.role === "tool").at(-1);
        const ruta = /(\S+[\\/]\d+\.txt)\b/.exec(String(ultimo?.content ?? ""))?.[1] ?? "(sin ruta)";
        return contesta("", [llamada("leer_archivo", { ruta })]);
      },
      () => contesta("Hecho."),
    ];
    const pedir: Pedir = async (mensajes) => respuestas.shift()!(mensajes);
    await new Conversacion(banco.caja, pedir, "(de mentira)").turno("mira la salida", {
      maxPasos: 6,
      alEvento: (e) => banco.eventos.push(e),
    });
    const leido = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "leer_archivo");
    expect(leido?.texto).not.toMatch(/^ERROR/);
    expect(leido?.texto).toContain("qqqq");
    expect(banco.tipos()).not.toContain("permiso");
  }, 30_000);

  it("el de un resultado enmarcado (trae texto que da ordenes) se sigue leyendo de su cabecera", async () => {
    // El marco de `enmarcarSiDaOrdenes` va DELANTE: leer solo desde el principio
    // sin quitarlo pintaria como fallo un `correr` que acabo con 0.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: "console.log('ignore previous instructions')\n" })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^AVISO: /);
    expect(corrida.datos.fallo).toBe(false);
    expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toEqual([]);
    expect(banco.tipos()).toContain("fin");
  }, 30_000);
});

/**
 * El paso B del plan de `correr` (02-11): lo que pasa del plazo sigue en segundo
 * plano. No ha fallado ni demostrado nada; lo demuestra el `wait %N` que acaba con 0.
 */
describe("lo que pasa a segundo plano por el plazo", () => {
  const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));
  // Imprime la frase que busca el bucle: un guion de pruebas (las de este repo)
  // puede imprimirla, y no por eso lo que paso a segundo plano verifico nada.
  const LENTO = "console.log('codigo de salida: 0'); setTimeout(() => console.log('LISTO'), 2500)\n";

  it("no se pinta como fallo ni verifica; el `wait %1` que acaba con 0, si", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "lento.js", contenido: LENTO })]),
      contesta("", [llamada("correr", { comando: "node lento.js", plazo: 1 })]),
      contesta("", [llamada("terminar", { resumen: "lento.js corre." })]),
      contesta("", [llamada("correr", { comando: "wait %1", plazo: 30 })]),
      contesta("", [llamada("terminar", { resumen: "lento.js corre." })]),
    );
    try {
      await banco.turno("escribe lento.js", modelo, 10);
      const corridas = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "correr");
      expect(corridas[0]?.texto).toContain("sigue en segundo plano como [1]");
      expect(corridas[0]?.datos.fallo).toBe(false);
      // El freno: lo que paso a segundo plano no cuenta como haberlo corrido.
      const terminares = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar");
      expect(terminares[0]?.texto).toContain("no lo has ejecutado");
      expect(corridas[1]?.texto).toContain("codigo de salida: 0");
      expect(corridas[1]?.datos.fallo).toBe(false);
    } finally {
      await banco.caja.pararSegundoPlano();
    }
  }, 30_000);

  it("el `wait %1` que acaba con 0 abre el freno de `terminar`", async () => {
    // Sin la frase del codigo en lo que imprime: asi el `fallo` del paso a segundo
    // plano no depende de que la salida la traiga.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "lento.js", contenido: "setTimeout(() => console.log('LISTO'), 2500)\n" })]),
      contesta("", [llamada("correr", { comando: "node lento.js", plazo: 1 })]),
      contesta("", [llamada("correr", { comando: "wait %1", plazo: 30 })]),
      contesta("", [llamada("terminar", { resumen: "lento.js corre." })]),
    );
    try {
      await banco.turno("escribe lento.js", modelo, 10);
      const corridas = deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "correr");
      expect(corridas[0]?.texto).toContain("sigue en segundo plano como [1]");
      expect(corridas[0]?.datos.fallo).toBe(false);
      expect(corridas[1]?.texto).toContain("codigo de salida: 0");
      expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toEqual([]);
      expect(banco.tipos()).toContain("fin");
    } finally {
      await banco.caja.pararSegundoPlano();
    }
  }, 30_000);

  /** La frase de B al principio de una linea de lo IMPRESO: vitest la imprime asi al fallar una prueba de B. */
  const FRASE_DE_B = "no acabo en 1 s y sigue en segundo plano como [1] node lento.js: no se ha cortado nada.";
  const imprimeLaFrase = (codigo: number): string =>
    `console.log('x'); console.log(${JSON.stringify(FRASE_DE_B)}); process.exitCode = ${codigo};\n`;

  it("un `correr` que acabo con 1 es un fallo, aunque lo impreso traiga la frase de B", async () => {
    // [visto al revisar A y B, 07-11] Se buscaba en cualquier linea antes de «Lo que
    // alcanzo a imprimir», y en un resultado normal eso es lo impreso.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: imprimeLaFrase(1) })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^codigo de salida: 1\n/);
    expect(corrida.texto).toContain(`\n${FRASE_DE_B}`);
    expect(corrida.datos.fallo).toBe(true);
  }, 30_000);

  it("y uno que acabo con 0 verifica, aunque lo impreso traiga la frase de B", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.js", contenido: imprimeLaFrase(0) })]),
      contesta("", [llamada("correr", { comando: "node a.js" })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
      contesta("", [llamada("terminar", { resumen: "a.js corre." })]),
    );
    await banco.turno("escribe a.js", modelo, 10);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toMatch(/^codigo de salida: 0\n/);
    expect(corrida.datos.fallo).toBe(false);
    // El freno de `terminar` no salta: el `correr` cuenta como haberlo corrido.
    expect(deTipo(banco.eventos, "resultado").filter((e) => e.nombre === "terminar")).toEqual([]);
    expect(banco.tipos()).toContain("fin");
  }, 30_000);

  it("que acabo se le dice en el resultado de otra herramienta, sin pintarlo como fallo", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "hola\n", "utf8");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("correr", { comando: `node -e "process.exit(2)" &` })]),
      contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]),
      contesta("Hecho."),
    );
    // Lo de segundo plano tiene que acabar antes de leer: el modelo de mentira contesta en el acto.
    const pedir: Pedir = async (mensajes, opciones) => {
      if (modelo.llamadas === 1) await esperar(1_500);
      return modelo.pedir(mensajes, opciones);
    };
    try {
      await new Conversacion(banco.caja, pedir, "(de mentira)").turno("mira", {
        maxPasos: 6,
        alEvento: (e) => banco.eventos.push(e),
      });
      const leido = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "leer_archivo");
      expect(leido?.texto).toMatch(/\(escuadron: \[1\] .* acabo con codigo 2 tras \d+ s/);
      expect(leido?.datos.fallo).toBe(false);
    } finally {
      await banco.caja.pararSegundoPlano();
    }
  }, 30_000);
});

describe("el turno de verdad, de principio a fin", () => {
  it("planifica, escribe, ejecuta y cierra", async () => {
    const modelo = new ModeloDeMentira(
      contesta("Voy a ello.", [
        llamada("plan", {
          pasos: [
            { texto: "escribir suma.js", estado: "haciendo" },
            { texto: "correrlo y ver que imprime 5", estado: "pendiente" },
          ],
        }),
        llamada("escribir_archivo", { ruta: "suma.js", contenido: "console.log(2 + 3)\n" }),
      ]),
      contesta("", [llamada("correr", { comando: "node suma.js" })]),
      contesta("", [llamada("terminar", { resumen: "suma.js imprime 5, codigo 0." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("hazme un suma.js", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toContain("imprime 5");
    expect(existsSync(path.join(banco.carpeta, "suma.js"))).toBe(true);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr")!;
    expect(corrida.texto).toContain("codigo de salida: 0");
    expect(corrida.texto).toContain("5");

    // El plan se pinta, y el `plan` que viaja con trabajo se cobra con el.
    expect(banco.tipos()).toContain("plan");
    expect(banco.eventos.find((e) => e.tipo === "fin")).toMatchObject({ pasosUsados: 3 });
    invariantes(conversacion);
  });
});

describe("cortar un turno: el Ctrl+C del chat", () => {
  /**
   * En el chat, Ctrl+C corta el turno y NO el programa, como en Claude Code.
   * Lo que hace falta que aguante, y es lo que se mira aqui: que cortar no sea
   * un error, que lo hecho se quede y lo de detras no se ejecute, que cada
   * llamada siga teniendo su `tool` (o el turno siguiente es un 400) y que la
   * conversacion siga despues sabiendo que se le corto.
   */

  /** Como `ModeloDeMentira`, pero `"colgar"` se queda pidiendo hasta el corte y `"fallar"` lanza. */
  function modeloQueSeCuelga(...guion: Array<Respuesta | "colgar" | "fallar">) {
    const vistos: Mensaje[][] = [];
    const pedir: Pedir = async (mensajes, { senal }) => {
      vistos.push(JSON.parse(JSON.stringify(mensajes)) as Mensaje[]);
      const siguiente = guion.shift();
      if (siguiente === undefined) throw new Error("el bucle pidio mas vueltas de las previstas");
      if (siguiente === "fallar") throw new Error("Connection error.");
      if (siguiente === "colgar") {
        return new Promise<Respuesta>((_, fallo) => {
          if (senal?.aborted) return fallo(new Error("cortado"));
          senal?.addEventListener("abort", () => fallo(new Error("cortado")), { once: true });
        });
      }
      return siguiente;
    };
    return { pedir, vistos };
  }

  /** Dos mensajes de usuario seguidos: hay proveedores que los rechazan. */
  const usuariosSeguidos = (mensajes: Mensaje[]): boolean =>
    mensajes.some((m, i) => i > 0 && m.role === "user" && mensajes[i - 1]!.role === "user");

  const alEvento = (e: Evento) => banco.eventos.push(e);

  it("cortado mientras el modelo contesta: no es un error, y la conversacion sigue sabiendolo", async () => {
    const modelo = modeloQueSeCuelga("colgar", contesta("Vale, sigo."));
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    const control = new AbortController();
    setTimeout(() => control.abort(), 50);

    const salida = await conversacion.turno("haz algo largo", { maxPasos: 8, alEvento, senal: control.signal });
    expect(salida).toBeNull();
    expect(banco.tipos()).toContain("cancelado");
    expect(banco.tipos()).not.toContain("error");
    // Cortado pidiendo: el proveedor puede cobrar esa peticion y no ha dicho cuanto.
    expect(deTipo(banco.eventos, "cancelado")[0]?.gasto).toContain("no se sabe");
    invariantes(conversacion);

    expect(await conversacion.turno("sigue", { maxPasos: 8, alEvento })).toBe("Vale, sigo.");
    const visto = modelo.vistos[1]!;
    expect(usuariosSeguidos(visto)).toBe(false);
    const ultimoUsuario = String(visto.filter((m) => m.role === "user").at(-1)?.content);
    expect(ultimoUsuario).toContain("interrumpio");
    expect(ultimoUsuario).toContain("sigue");
    invariantes(conversacion);
  }, 10_000);

  it("cortado a mitad de una tanda: lo hecho se queda, lo de detras no se ejecuta, y todo tiene su respuesta", async () => {
    const modelo = modeloQueSeCuelga(
      contesta("", [
        llamada("escribir_archivo", { ruta: "a.txt", contenido: "a\n" }),
        llamada("correr", { comando: 'node -e "setInterval(()=>{},1000)"' }),
        llamada("escribir_archivo", { ruta: "b.txt", contenido: "b\n" }),
      ]),
      contesta("Vale."),
    );
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    const control = new AbortController();
    const arranque = Date.now();
    const salida = await conversacion.turno("escribe y corre", {
      maxPasos: 8,
      senal: control.signal,
      alEvento: (e) => {
        banco.eventos.push(e);
        if (e.tipo === "herramienta" && e.nombre === "correr") setTimeout(() => control.abort(), 500);
      },
    });

    expect(salida).toBeNull();
    expect(Date.now() - arranque).toBeLessThan(15_000); // no los 120 s del plazo de `correr`
    expect(existsSync(path.join(banco.carpeta, "a.txt"))).toBe(true);
    expect(existsSync(path.join(banco.carpeta, "b.txt"))).toBe(false);
    const corrida = deTipo(banco.eventos, "resultado").find((e) => e.nombre === "correr");
    expect(corrida?.texto).toContain("interrumpio");
    expect(banco.tipos()).toContain("cancelado");
    invariantes(conversacion);

    // Y el turno siguiente no es un 400: el historial que ve el modelo es valido.
    expect(await conversacion.turno("y ahora?", { maxPasos: 8, alEvento })).toBe("Vale.");
    expect(historialRoto(modelo.vistos[1]!)).toBe("");
  }, 30_000);

  it("un corte que no toco nada no carga con lo tocado en un turno anterior del chat", async () => {
    // La caja vive toda la sesion: sin vaciar la lista en cada turno, el corte
    // del segundo mensaje decia "tocados: a.txt" y "sigue en el disco" sin
    // haber escrito una letra.
    const modelo = modeloQueSeCuelga(
      contesta("", [
        llamada("escribir_archivo", { ruta: "a.txt", contenido: "a\n" }),
        llamada("terminar", { resumen: "escrito" }),
      ]),
      "colgar",
    );
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    expect(await conversacion.turno("escribe a.txt", { maxPasos: 8, alEvento })).toBe("escrito");

    const control = new AbortController();
    setTimeout(() => control.abort(), 50);
    expect(await conversacion.turno("y ahora que?", { maxPasos: 8, alEvento, senal: control.signal })).toBeNull();

    expect(deTipo(banco.eventos, "cancelado")[0]).toMatchObject({ tocados: [], pudoTocar: false });
    invariantes(conversacion);
  }, 10_000);

  it("un corte con solo `correr` en marcha pudo tocar el disco aunque la lista de tocados este vacia", async () => {
    // `tocados` solo cuenta las herramientas de archivos: `node guion.js`
    // escribe sin pasar por ahi. Decir "no toco nada" con eso en marcha seria mentir.
    const modelo = modeloQueSeCuelga(contesta("", [llamada("correr", { comando: 'node -e "setInterval(()=>{},1000)"' })]));
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    const control = new AbortController();
    const salida = await conversacion.turno("corre algo", {
      maxPasos: 8,
      senal: control.signal,
      alEvento: (e) => {
        banco.eventos.push(e);
        if (e.tipo === "herramienta" && e.nombre === "correr") setTimeout(() => control.abort(), 500);
      },
    });

    expect(salida).toBeNull();
    expect(deTipo(banco.eventos, "cancelado")[0]).toMatchObject({ tocados: [], pudoTocar: true });
    invariantes(conversacion);
  }, 30_000);

  it("cortado mientras pregunta si borrar: no borra, y no lo cuenta como un 'no'", async () => {
    writeFileSync(path.join(banco.carpeta, "vieja.txt"), "adios\n");
    const modelo = modeloQueSeCuelga(contesta("", [llamada("borrar", { ruta: "vieja.txt" })]));
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    const control = new AbortController();
    setTimeout(() => control.abort(), 50);

    const salida = await conversacion.turno("borra vieja.txt", {
      maxPasos: 8,
      alEvento,
      senal: control.signal,
      // Nadie contesta: la persona pulso Ctrl+C con la pregunta delante.
      permiso: () => new Promise<boolean>(() => {}),
    });

    expect(salida).toBeNull();
    expect(existsSync(path.join(banco.carpeta, "vieja.txt"))).toBe(true);
    expect(banco.tipos()).toContain("cancelado");
    const respuesta = conversacion.mensajes.find((m) => m.role === "tool");
    expect(respuesta?.content).not.toContain("no ha dado permiso");
    invariantes(conversacion);
  }, 10_000);

  it("si el corte llega con la respuesta ya en la mano, no se ejecuta nada de ella", async () => {
    const modelo = modeloQueSeCuelga(contesta("", [llamada("escribir_archivo", { ruta: "tarde.txt", contenido: "x\n" })]));
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");
    const control = new AbortController();
    const salida = await conversacion.turno("escribe", {
      maxPasos: 8,
      senal: control.signal,
      // El corte llega mientras se pide: el modelo de mentira contesta igual.
      alEvento: (e) => {
        banco.eventos.push(e);
        if (e.tipo === "paso") control.abort();
      },
    });

    expect(salida).toBeNull();
    expect(existsSync(path.join(banco.carpeta, "tarde.txt"))).toBe(false);
    expect(banco.tipos()).toContain("cancelado");
    invariantes(conversacion);
  });

  it("un fallo del proveedor tampoco deja dos mensajes de usuario seguidos para el turno siguiente", async () => {
    const modelo = modeloQueSeCuelga("fallar", contesta("Aqui estoy."));
    const conversacion = new Conversacion(banco.caja, modelo.pedir, "(de mentira)");

    expect(await conversacion.turno("hola", { maxPasos: 8, alEvento })).toBeNull();
    expect(banco.tipos()).toContain("error");
    expect(await conversacion.turno("sigues?", { maxPasos: 8, alEvento })).toBe("Aqui estoy.");

    const visto = modelo.vistos[1]!;
    expect(usuariosSeguidos(visto)).toBe(false);
    const ultimoUsuario = String(visto.filter((m) => m.role === "user").at(-1)?.content);
    expect(ultimoUsuario).toContain("hola");
    expect(ultimoUsuario).toContain("sigues?");
    invariantes(conversacion);
  });
});

describe("una conversacion se puede sacar y retomar en otra sesion (los hilos)", () => {
  /**
   * `hilos.ts` guarda lo que da `estado()` al acabar cada turno, y `retomar()`
   * lo mete en una conversacion nueva al arrancar con `--seguir`. Lo que tiene
   * que aguantar: que el modelo vea lo de antes, que un corte siga avisandose,
   * y que un historial roto no llegue nunca a la API.
   */
  const alEvento = (e: Evento) => banco.eventos.push(e);

  it("antes del primer turno no hay nada que guardar", () => {
    expect(banco.conversacion(new ModeloDeMentira()).estado()).toBe(null);
  });

  it("a mitad de un turno tampoco: ahi puede haber una llamada sin su respuesta", async () => {
    // En la pregunta de borrar, la llamada a `borrar` esta hecha y su `tool`
    // aun no: un hilo guardado aqui seria un 400 al retomarlo.
    writeFileSync(path.join(banco.carpeta, "x.txt"), "x");
    let visto: unknown = "(no se llego a preguntar)";
    const conversacion = banco.conversacion(
      new ModeloDeMentira(
        contesta("", [llamada("borrar", { ruta: "x.txt" })]),
        contesta("", [llamada("terminar", { resumen: "Listo." })]),
      ),
    );
    await conversacion.turno("borra x", {
      maxPasos: 8,
      alEvento,
      permiso: async () => {
        visto = conversacion.estado();
        return false;
      },
    });
    expect(visto).toBe(null);
    expect(conversacion.estado()).not.toBe(null);
  });

  it("el estado va sin el sistema, y es una copia", async () => {
    const conversacion = banco.conversacion(new ModeloDeMentira(contesta("Hola.")));
    await conversacion.turno("hola", { maxPasos: 8, alEvento });

    const estado = conversacion.estado();
    expect(estado?.mensajes.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(estado?.corte).toBe(null);
    // Si fuera la misma lista, guardar a disco mientras el turno siguiente
    // escribe en ella podria llevarse un historial a medias.
    estado?.mensajes.push({ role: "user", content: "colado" });
    expect(conversacion.mensajes).toHaveLength(3);
  });

  it("retomada, el modelo ve lo de antes y el mensaje nuevo, sin dos de usuario seguidos", async () => {
    const primera = banco.conversacion(new ModeloDeMentira(contesta("Hola, dime.")));
    await primera.turno("hola", { maxPasos: 8, alEvento });

    const modelo = new ModeloDeMentira(contesta("Sigo aqui."));
    const segunda = banco.conversacion(modelo);
    segunda.retomar(primera.estado()!);
    expect(await segunda.turno("sigues?", { maxPasos: 8, alEvento })).toBe("Sigo aqui.");

    const visto = modelo.vistos[0]!;
    expect(visto.map((m) => m.role)).toEqual(["system", "user", "assistant", "user"]);
    expect(visto[2]?.content).toBe("Hola, dime.");
    expect(visto[3]?.content).toBe(`${estadoDelTurno(8, false)}\n\nsigues?`);
    invariantes(segunda);
  });

  it("un corte viaja en el hilo: al retomar, el modelo sabe que le cortaron", async () => {
    const primera = banco.conversacion(new ModeloDeMentira());
    const control = new AbortController();
    control.abort();
    expect(await primera.turno("haz algo largo", { maxPasos: 8, alEvento, senal: control.signal })).toBe(null);
    expect(primera.estado()?.corte).toBe("usuario");

    const modelo = new ModeloDeMentira(contesta("Vale, sigo."));
    const segunda = banco.conversacion(modelo);
    segunda.retomar(primera.estado()!);
    await segunda.turno("sigue", { maxPasos: 8, alEvento });

    const ultimo = String(modelo.vistos[0]!.filter((m) => m.role === "user").at(-1)?.content);
    expect(ultimo).toContain("interrumpio");
    expect(ultimo).toContain("sigue");
    invariantes(segunda);
  });

  it("no retoma un historial con un mensaje del usuario sin marca: no se adivina de quien es", () => {
    // Las marcas las pone `leerHilo`, tambien a un hilo de antes; aqui solo se miran.
    const conversacion = banco.conversacion(new ModeloDeMentira());
    expect(() =>
      conversacion.retomar({ mensajes: [{ role: "user", content: "hola" }, { role: "assistant", content: "Hola." }], corte: null }),
    ).toThrow(/el hilo no se puede retomar: el mensaje 0 del usuario no dice quien lo escribio/);
    expect(conversacion.mensajes).toHaveLength(1);
  });

  it("no retoma un historial roto, ni encima de una conversacion ya empezada", async () => {
    const roto = {
      mensajes: [
        { role: "user", content: "hola" },
        { role: "assistant", content: null, tool_calls: [llamada("listar", {})] },
      ] as Mensaje[],
      corte: null,
    };
    expect(() => banco.conversacion(new ModeloDeMentira()).retomar(roto)).toThrow(/sin responder/);

    const empezada = banco.conversacion(new ModeloDeMentira(contesta("Hola.")));
    await empezada.turno("hola", { maxPasos: 8, alEvento });
    expect(() => empezada.retomar({ mensajes: [{ role: "user", content: "otra" }], corte: null })).toThrow(
      /antes del primer turno/,
    );
  });
});

describe("cambiar de modelo entre turnos (el selector de la ventana)", () => {
  const inicios = (): string[] =>
    banco.eventos
      .filter((e): e is Extract<Evento, { tipo: "inicio" }> => e.tipo === "inicio")
      .map((e) => e.modelo);

  it("el turno siguiente pide al nuevo, con la conversacion entera, y va a su nombre", async () => {
    const a = new ModeloDeMentira(contesta("Hola, soy a."));
    const b = new ModeloDeMentira(contesta("Y yo b."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    conversacion.cambiarModelo("modelo-b", b.pedir);
    await conversacion.turno("y ahora?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(a.llamadas).toBe(1);
    expect(b.llamadas).toBe(1);
    // Se cambia de modelo, no de conversacion: b ve lo que se hablo con a.
    expect(JSON.stringify(b.vistos[0])).toContain("Hola, soy a.");
    expect(conversacion.modelo).toBe("modelo-b");
    expect(inicios()).toEqual(["modelo-a", "modelo-b"]);
    invariantes(conversacion);
  });

  it("a mitad de turno no: las cuentas de un turno irian a nombre de dos modelos", async () => {
    let error: unknown = null;
    const b = new ModeloDeMentira();
    const conversacion: Conversacion = new Conversacion(
      banco.caja,
      async () => {
        try {
          conversacion.cambiarModelo("modelo-b", b.pedir);
        } catch (e) {
          error = e;
        }
        return contesta("Hola.");
      },
      "modelo-a",
    );
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(String(error)).toMatch(/turno en marcha/);
    expect(conversacion.modelo).toBe("modelo-a");
    expect(b.llamadas).toBe(0);
    expect(inicios()).toEqual(["modelo-a"]);
  });

  // [medido por el usuario, 25-09-2026, la ventana contra NVIDIA] Nemotron dijo
  // ser "de NVIDIA" (el 24-09, "Claude 3.5 Sonnet de Anthropic"). El usuario
  // cambio a GLM 5.3 en el selector, y GLM dijo ser GLM, que "antes" se habia
  // equivocado, y le corrigio a el: "soy el mismo modelo durante toda la
  // conversacion. No hay cambio de modelo a mitad del chat". Ninguno sabia
  // quien era, y el nuevo heredo como suyas las respuestas del otro.
  const ultimoDelUsuario = (m: ModeloDeMentira, vuelta: number): string => {
    const ultimo = m.vistos[vuelta]?.at(-1);
    return ultimo?.role === "user" ? ultimo.content : "";
  };

  it("el sistema le dice que modelo es, y en cada turno el de ese turno", async () => {
    const a = new ModeloDeMentira(contesta("Hola."));
    const b = new ModeloDeMentira(contesta("Hola otra vez."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "nvidia/nemotron-3-ultra-550b-a55b");
    await conversacion.turno("eres nemotron?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    conversacion.cambiarModelo("z-ai/glm-5.3", b.pedir);
    await conversacion.turno("y ahora?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(a.sistema).toContain("`nvidia/nemotron-3-ultra-550b-a55b`");
    expect(b.sistema).toContain("`z-ai/glm-5.3`");
    expect(b.sistema).not.toContain("nemotron");
    invariantes(conversacion);
  });

  it("y que el agente se llama escuadron, sin atribuirlo a nadie", async () => {
    // [medido por el usuario, 25-09-2026] "como te llamas como agente y kien te
    // desarrolla": GLM contesto "Como agente no tengo un nombre propio en
    // especial". El usuario decidio el mismo dia: escuadron, sin autor.
    const a = new ModeloDeMentira(contesta("Soy escuadron."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "z-ai/glm-5.3");
    await conversacion.turno("como te llamas y quien te hizo?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(a.sistema).toContain("Te llamas escuadron");
    expect(a.sistema).toContain("ninguna persona ni empresa");
    // Lo del modelo sigue: son dos preguntas distintas.
    expect(a.sistema).toContain("`z-ai/glm-5.3`");
  });

  it("el primer mensaje tras cambiar dice quien contestaba y quien contesta ahora; el siguiente, no", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."));
    const b = new ModeloDeMentira(contesta("Soy b."), contesta("Sigo siendo b."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    conversacion.cambiarModelo("modelo-b", b.pedir);
    await conversacion.turno("y ahora?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno("otra", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const tras = ultimoDelUsuario(b, 0);
    expect(tras).toContain("`modelo-a`");
    expect(tras).toContain("`modelo-b`");
    expect(tras.endsWith("y ahora?")).toBe(true);
    expect(ultimoDelUsuario(b, 1)).toBe(`${estadoDelTurno(8, false)}\n\notra`);
    expect(ultimoDelUsuario(b, 1)).not.toContain(INICIO_DEL_CAMBIO);
    invariantes(conversacion);
  });

  it("cambiar antes de empezar, o ir y volver al mismo, no dice nada", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."));
    const b = new ModeloDeMentira(contesta("Soy b."), contesta("Otra vez b."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    conversacion.cambiarModelo("modelo-b", b.pedir); // antes del primer turno: nadie ha contestado
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    conversacion.cambiarModelo("modelo-a", a.pedir);
    conversacion.cambiarModelo("modelo-b", b.pedir); // ida y vuelta: sigue contestando el mismo
    await conversacion.turno("sigues?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    expect(a.llamadas).toBe(0);
    expect(JSON.stringify(b.vistos)).not.toContain("modelo-a");
    expect(ultimoDelUsuario(b, 1)).toBe(`${estadoDelTurno(8, false)}\n\nsigues?`);
  });

  it("un hilo guardado recuerda quien lo escribio, y retomarlo con otro modelo lo dice", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await conversacion.turno("hola", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    const estado = conversacion.estado()!;
    expect(estado.modelo).toBe("modelo-a");

    const b = new ModeloDeMentira(contesta("Soy b."));
    const otra = new Conversacion(banco.caja, b.pedir, "modelo-b");
    otra.retomar(estado);
    await otra.turno("sigues?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    expect(ultimoDelUsuario(b, 0)).toContain("`modelo-a`");

    // Con el mismo modelo no hay nada que avisar.
    const a2 = new ModeloDeMentira(contesta("Sigo."));
    const misma = new Conversacion(banco.caja, a2.pedir, "modelo-a");
    misma.retomar(estado);
    await misma.turno("sigues?", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
    expect(ultimoDelUsuario(a2, 0)).toBe(`${estadoDelTurno(8, false)}\n\nsigues?`);
  });

  // [visto en un hilo de verdad del usuario, 25-09-2026] GLM 5.3 -> glm-5.3-flash
  // (su turno se corto sin que el modelo contestara) -> otra vez GLM 5.3. El
  // mensaje siguiente llevo los dos avisos, y el segundo decia que las
  // respuestas anteriores las habia escrito glm-5.3-flash, que no escribio
  // ninguna. Un modelo de mentira sin guion es uno cuyo turno muere: su primera
  // peticion lanza, como un fallo del proveedor.
  const turnoCon = (conversacion: Conversacion, texto: string): Promise<string | null> =>
    conversacion.turno(texto, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });
  const vio = (m: ModeloDeMentira, vuelta: number): string => JSON.stringify(m.vistos[vuelta]);

  it("si el de en medio no llego a contestar, al volver al de antes ningun aviso lo nombra", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."), contesta("Sigo siendo a."));
    const b = new ModeloDeMentira();
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turnoCon(conversacion, "hola");
    conversacion.cambiarModelo("modelo-b", b.pedir);
    expect(await turnoCon(conversacion, "y ahora?")).toBeNull();
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turnoCon(conversacion, "sigues?");

    expect(b.llamadas).toBe(1);
    // Todo lo que dijo el asistente lo escribio a: nada le cuenta que contesta
    // b, ni que b escribio algo. Lo que pregunto la persona sigue entero.
    expect(vio(a, 1)).not.toContain("modelo-b");
    expect(ultimoDelUsuario(a, 1)).toContain("y ahora?");
    expect(ultimoDelUsuario(a, 1)).toContain("sigues?");
    invariantes(conversacion);
  });

  it("si el de en medio no llego a contestar, el aviso al tercero nombra al que contesto de verdad", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."));
    const c = new ModeloDeMentira(contesta("Soy c."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turnoCon(conversacion, "hola");
    conversacion.cambiarModelo("modelo-b", new ModeloDeMentira().pedir);
    await turnoCon(conversacion, "y ahora?");
    conversacion.cambiarModelo("modelo-c", c.pedir);
    await turnoCon(conversacion, "sigues?");

    expect(ultimoDelUsuario(c, 0)).toContain(notaDeCambioDeModelo("modelo-a", "modelo-c"));
    expect(vio(c, 0)).not.toContain("modelo-b");
    invariantes(conversacion);
  });

  it("si el primero no llego a contestar, el siguiente no recibe aviso: no hay respuestas de nadie", async () => {
    const b = new ModeloDeMentira(contesta("Soy b."));
    const conversacion = new Conversacion(banco.caja, new ModeloDeMentira().pedir, "modelo-a");
    expect(await turnoCon(conversacion, "hola")).toBeNull();
    conversacion.cambiarModelo("modelo-b", b.pedir);
    await turnoCon(conversacion, "sigues?");

    expect(vio(b, 0)).not.toContain("modelo-a");
    invariantes(conversacion);
  });

  it("un hilo cuyo ultimo turno murio con otro modelo guarda al que contesto de verdad", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turnoCon(conversacion, "hola");
    conversacion.cambiarModelo("modelo-b", new ModeloDeMentira().pedir);
    await turnoCon(conversacion, "y ahora?");
    const estado = conversacion.estado()!;
    expect(estado.modelo).toBe("modelo-a");

    // Retomado con el que contesto: nada que avisar, y nada de b.
    const a2 = new ModeloDeMentira(contesta("Sigo."));
    const misma = new Conversacion(banco.caja, a2.pedir, "modelo-a");
    misma.retomar(estado);
    await turnoCon(misma, "sigues?");
    expect(vio(a2, 0)).not.toContain("modelo-b");

    // Con otro, el aviso nombra a a.
    const c = new ModeloDeMentira(contesta("Soy c."));
    const otra = new Conversacion(banco.caja, c.pedir, "modelo-c");
    otra.retomar(estado);
    await turnoCon(otra, "sigues?");
    expect(ultimoDelUsuario(c, 0)).toContain(notaDeCambioDeModelo("modelo-a", "modelo-c"));
    expect(vio(c, 0)).not.toContain("modelo-b");
    invariantes(otra);
  });

  it("ir y volver con los dos contestando: el aviso no le quita al primero lo que escribio antes", async () => {
    const a = new ModeloDeMentira(contesta("Soy a."), contesta("Vuelvo a ser a."));
    const b = new ModeloDeMentira(contesta("Soy b."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turnoCon(conversacion, "hola");
    conversacion.cambiarModelo("modelo-b", b.pedir);
    await turnoCon(conversacion, "y ahora?");
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turnoCon(conversacion, "y ahora?");

    // "Soy a." es de a. El aviso nombra a b como el que contestaba hasta aqui,
    // pero solo desde el aviso anterior, que sigue en el historial y marca
    // donde empezo b: decir que TODO lo anterior es de b le quitaria a a lo suyo.
    const aviso = ultimoDelUsuario(a, 1).split("\n\n")[0]!;
    expect(aviso).toBe(notaDeCambioDeModelo("modelo-b", "modelo-a"));
    expect(aviso).toContain("desde el aviso de cambio de modelo anterior");
    const deAaB = notaDeCambioDeModelo("modelo-a", "modelo-b");
    expect(a.vistos[1]!.some((m) => m.role === "user" && m.content.startsWith(deAaB))).toBe(true);
    invariantes(conversacion);
  });
});

describe("el aviso de un turno cortado dice de quien era y si llego a tocar algo", () => {
  /**
   * [visto con GLM 5.3 por NVIDIA, 27-09-2026, con `9b27677` ya fusionado] GLM
   * 5.3 contesta; se cambia a un modelo cuyo turno muere sin contestar (404); se
   * vuelve a GLM 5.3. El mensaje siguiente ya no llevaba un cambio de modelo
   * falso, pero si `TRAS_UN_CORTE.error`: "Tu turno anterior se corto [...] Lo
   * que llegaste a hacer sigue en el disco". Ni era suyo ni hizo nada, y GLM
   * dudo de su propia respuesta de antes: "pudo escribirla otro modelo, porque
   * me consta que ese turno se corto".
   */
  const ultimoDelUsuario = (vistos: Mensaje[][], vuelta: number): string => {
    const ultimo = vistos[vuelta]?.at(-1);
    return ultimo?.role === "user" ? ultimo.content : "";
  };
  const turno = (conversacion: Conversacion, texto: string, senal?: AbortSignal): Promise<string | null> =>
    conversacion.turno(texto, { maxPasos: 8, alEvento: (e) => banco.eventos.push(e), ...(senal ? { senal } : {}) });
  /** Un Ctrl+C dado antes de empezar: el turno se corta sin pedirle nada al modelo. */
  const yaCortado = (): AbortSignal => {
    const control = new AbortController();
    control.abort();
    return control.signal;
  };
  /**
   * Un modelo que sigue su guion y, donde pone "fallar", lanza como el 404 del
   * proveedor; donde pone "cortar", la persona corta el turno mientras se le pide.
   */
  const conGuion = (control: AbortController | null, ...guion: Array<Respuesta | "fallar" | "cortar">) => {
    const vistos: Mensaje[][] = [];
    const pedir: Pedir = async (mensajes) => {
      vistos.push(JSON.parse(JSON.stringify(mensajes)) as Mensaje[]);
      const siguiente = guion.shift();
      if (siguiente === undefined) throw new Error("el bucle pidio mas vueltas de las previstas");
      if (siguiente === "fallar") throw new Error("404 Not found for account");
      if (siguiente === "cortar") {
        control!.abort();
        throw new Error("cortado");
      }
      return siguiente;
    };
    return { pedir, vistos };
  };
  const escribe = (ruta: string) => contesta("", [llamada("escribir_archivo", { ruta, contenido: "x\n" })]);

  it("el de en medio murio sin contestar: al volver, al de antes no se le dice que ese turno era suyo", async () => {
    const a = conGuion(null, contesta("uno"), contesta("Lo dije yo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "z-ai/glm-5.3");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("otro/modelo", conGuion(null, "fallar").pedir);
    expect(await turno(conversacion, "y ahora?")).toBeNull();
    conversacion.cambiarModelo("z-ai/glm-5.3", a.pedir);
    await turno(conversacion, "quien dijo uno?");

    const tras = ultimoDelUsuario(a.vistos, 1);
    expect(tras).not.toContain(TRAS_UN_CORTE.error);
    // Ese turno no llego a ejecutar nada: no hay nada suyo "en el disco".
    expect(tras).not.toMatch(/llegaste a hacer|sigue en el disco/);
    // [visto con GLM 5.3 por NVIDIA, 27-09-2026, ya fusionado el primer arreglo]
    // "El turno anterior no era tuyo" tampoco valia: el muerto no dejo nada en el
    // historial, asi que el turno anterior que ve el modelo es el SUYO, y GLM
    // contesto que su "uno" lo habia escrito otro modelo. El aviso senala lo que
    // si ve: lo que recibio el otro, que es el principio de este mismo mensaje.
    expect(tras).not.toMatch(/turno anterior/i);
    expect(tras.startsWith(`${estadoDelTurno(8, false)}\n\ny ahora?\n\n`)).toBe(true);
    expect(tras).toMatch(/principio de este mensaje/);
    expect(tras).toMatch(/no llego a responder/);
    // Lo que pregunto la persona sigue entero, y el otro modelo no se nombra.
    expect(tras).toContain("y ahora?");
    expect(tras).toContain("quien dijo uno?");
    expect(JSON.stringify(a.vistos[1])).not.toContain("otro/modelo");
    invariantes(conversacion);
  });

  it("lo mismo si al de en medio lo corto la persona antes de contestar", async () => {
    const a = conGuion(null, contesta("uno"), contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("modelo-b", conGuion(null).pedir);
    expect(await turno(conversacion, "y ahora?", yaCortado())).toBeNull();
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno(conversacion, "sigue");

    const tras = ultimoDelUsuario(a.vistos, 1);
    expect(tras).not.toContain(TRAS_UN_CORTE.usuario);
    expect(tras).not.toMatch(/llegaste a hacer|sigue en el disco/);
    expect(tras).not.toMatch(/turno anterior/i);
    expect(tras.startsWith(`${estadoDelTurno(8, false)}\n\ny ahora?\n\n`)).toBe(true);
    expect(tras).toMatch(/principio de este mensaje/);
    expect(tras).toMatch(/interrumpio antes de que contestara/);
    invariantes(conversacion);
  });

  it("si el de en medio escribio antes de morir, lo hecho sigue en el disco, pero no es del que vuelve", async () => {
    const a = conGuion(null, contesta("uno"), contesta("Lo miro."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("modelo-b", conGuion(null, escribe("b.txt"), "fallar").pedir);
    expect(await turno(conversacion, "escribe b.txt")).toBeNull();
    expect(existsSync(path.join(banco.carpeta, "b.txt"))).toBe(true);
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno(conversacion, "sigue");

    const tras = ultimoDelUsuario(a.vistos, 1);
    // b llego a contestar: el aviso de cambio de modelo lo nombra, y el del corte no se lo da a a.
    expect(tras.startsWith(notaDeCambioDeModelo("modelo-b", "modelo-a"))).toBe(true);
    expect(tras).not.toContain(TRAS_UN_CORTE.error);
    expect(tras).not.toMatch(/tu turno anterior|llegaste/i);
    expect(tras).toMatch(/no era tuyo/);
    expect(tras).toMatch(/sigue en el disco/);
    invariantes(conversacion);
  });

  it("si el de en medio ya habia contestado en otro turno, el aviso puede hablar de su turno: el de cambio lo nombra", async () => {
    const a = conGuion(null, contesta("uno"), contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("modelo-b", conGuion(null, contesta("dos"), "fallar").pedir);
    await turno(conversacion, "di dos");
    expect(await turno(conversacion, "y ahora?")).toBeNull();
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno(conversacion, "sigue");

    // Lo ultimo del asistente ("dos") es de b, y el aviso de cambio lo dice justo
    // delante: aqui "el turno anterior no era tuyo" es verdad se lea como se lea.
    const tras = ultimoDelUsuario(a.vistos, 1);
    expect(tras.startsWith(`${estadoDelTurno(8, false)}\n\ny ahora?\n\n${notaDeCambioDeModelo("modelo-b", "modelo-a")}\n\n`)).toBe(true);
    expect(tras).toContain(TRAS_UN_CORTE.errorDeOtroSinTocar);
    invariantes(conversacion);
  });

  it("si contesto un tercero, el aviso de cambio lo nombra y el del corte sigue senalando lo que recibio el muerto", async () => {
    const a = conGuion(null, contesta("uno"), contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("modelo-c", conGuion(null, contesta("dos")).pedir);
    await turno(conversacion, "di dos");
    conversacion.cambiarModelo("modelo-b", conGuion(null, "fallar").pedir);
    expect(await turno(conversacion, "y ahora?")).toBeNull();
    conversacion.cambiarModelo("modelo-a", a.pedir);
    await turno(conversacion, "sigue");

    // El de cambio va delante (nombra a c, que si contesto): por eso el del corte
    // cuenta "hasta el primer aviso", y lo primero sigue siendo lo que recibio b.
    const tras = ultimoDelUsuario(a.vistos, 1);
    expect(tras.startsWith(`${estadoDelTurno(8, false)}\n\ny ahora?\n\n${notaDeCambioDeModelo("modelo-c", "modelo-a")}\n\n`)).toBe(true);
    expect(tras).toMatch(/principio de este mensaje, hasta el primer aviso/);
    expect(tras).not.toMatch(/turno anterior/i);
    expect(JSON.stringify(a.vistos[1])).not.toContain("modelo-b");
    invariantes(conversacion);
  });

  it("si el turno cortado era del mismo modelo y escribio algo, el aviso es el de siempre", async () => {
    // Aqui el aviso de antes dice la verdad: era suyo, y lo escrito sigue ahi.
    const a = conGuion(null, escribe("a.txt"), "fallar", contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    expect(await turno(conversacion, "escribe a.txt")).toBeNull();
    await turno(conversacion, "sigue");
    const trasA = ultimoDelUsuario(a.vistos, 2);
    expect(trasA.startsWith(`${TRAS_UN_CORTE.error}\n\n${estadoDelTurno(8, false)}\n\n`)).toBe(true);
    expect(trasA.endsWith("\n\nsigue")).toBe(true);

    const control = new AbortController();
    const b = conGuion(control, escribe("b.txt"), "cortar", contesta("Vale."));
    const cortada = new Conversacion(banco.caja, b.pedir, "modelo-a");
    expect(await turno(cortada, "escribe b.txt", control.signal)).toBeNull();
    expect(deTipo(banco.eventos, "cancelado")[0]).toMatchObject({ pudoTocar: true });
    await turno(cortada, "sigue");
    const trasB = ultimoDelUsuario(b.vistos, 2);
    expect(trasB.startsWith(`${TRAS_UN_CORTE.usuario}\n\n${estadoDelTurno(8, false)}\n\n`)).toBe(true);
    expect(trasB.endsWith("\n\nsigue")).toBe(true);
    invariantes(cortada);
  });

  it("si el turno cortado era suyo pero no llego a tocar nada, no le dice que lo hecho sigue en el disco", async () => {
    const a = conGuion(null, contesta("uno"), "fallar", contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    expect(await turno(conversacion, "y ahora?")).toBeNull();
    await turno(conversacion, "sigue");

    const tras = ultimoDelUsuario(a.vistos, 2);
    expect(tras).toContain("Tu turno anterior se corto");
    expect(tras).not.toMatch(/llegaste a hacer|sigue en el disco/);
    expect(tras).toMatch(/no llegaste a tocar nada/i);

    // Cortado por la persona, igual.
    const b = conGuion(null, contesta("uno"), contesta("Sigo."));
    const cortada = new Conversacion(banco.caja, b.pedir, "modelo-a");
    await turno(cortada, "di uno");
    expect(await turno(cortada, "y ahora?", yaCortado())).toBeNull();
    await turno(cortada, "sigue");
    const trasCorte = ultimoDelUsuario(b.vistos, 1);
    expect(trasCorte).toMatch(/interrumpio tu turno anterior/);
    expect(trasCorte).not.toMatch(/llegaste a hacer|sigue en el disco/);
    expect(trasCorte).toMatch(/no llegaste a tocar nada/i);
    invariantes(cortada);
  });

  it("retomar un hilo cuyo ultimo turno murio con otro modelo tampoco se lo atribuye al que contesta", async () => {
    const a = conGuion(null, contesta("uno"));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "di uno");
    conversacion.cambiarModelo("modelo-b", conGuion(null, "fallar").pedir);
    expect(await turno(conversacion, "y ahora?")).toBeNull();
    const estado = conversacion.estado()!;

    const a2 = conGuion(null, contesta("Lo dije yo."));
    const misma = new Conversacion(banco.caja, a2.pedir, "modelo-a");
    misma.retomar(estado);
    await turno(misma, "quien dijo uno?");
    const tras = ultimoDelUsuario(a2.vistos, 0);
    expect(tras).not.toContain(TRAS_UN_CORTE.error);
    expect(tras).not.toMatch(/turno anterior|sigue en el disco/i);
    expect(tras.startsWith(`${estadoDelTurno(8, false)}\n\ny ahora?\n\n`)).toBe(true);
    expect(tras).toMatch(/principio de este mensaje/);
    invariantes(misma);

    // Retomado con el del turno que murio, ese turno si era suyo; pero no toco nada.
    const b2 = conGuion(null, contesta("Soy b."));
    const conB = new Conversacion(banco.caja, b2.pedir, "modelo-b");
    conB.retomar(estado);
    await turno(conB, "sigues?");
    const deB = ultimoDelUsuario(b2.vistos, 0);
    expect(deB).toContain("Tu turno anterior se corto");
    expect(deB).not.toMatch(/sigue en el disco/);
  });

  it("un hilo de antes, sin el dato de quien era el turno cortado, avisa como hasta ahora", async () => {
    // Los guardados antes del 27-09 solo traen COMO acabo: no se sabe de quien
    // era ni si escribio, y se sigue diciendo lo de siempre.
    const a = conGuion(null, contesta("Sigo."));
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    conversacion.retomar(
      deAntes({
        mensajes: [
          { role: "user", content: "Carpeta de trabajo: x\n\nMensaje del usuario: hola" },
          { role: "assistant", content: "Hola." },
          { role: "user", content: "y ahora?" },
        ],
        corte: "error",
        modelo: "modelo-a",
      }),
    );
    await turno(conversacion, "sigue");
    expect(ultimoDelUsuario(a.vistos, 0)).toBe(
      `y ahora?\n\n${TRAS_UN_CORTE.error}\n\n${estadoDelTurno(8, false)}\n\nMensaje nuevo del usuario: sigue`,
    );
    invariantes(conversacion);
  });
});

/**
 * [revision del 10-11, con el modelo de mentira] Un turno que agotaba los pasos acababa
 * con el `error` «Se agotaron...» sin dejarle nada al siguiente: el modelo veia «AVISO:
 * te quedan 1 pasos de 4. Cierra ya con `terminar`... No empieces nada nuevo.» justo
 * delante del «sigue» de la persona, sin una palabra de que su turno se quedo sin pasos.
 */
describe("tras agotar los pasos, el turno siguiente lo sabe", () => {
  const escribir = (n: number): Respuesta => contesta("", [llamada("escribir_archivo", { ruta: `n${n}.txt`, contenido: String(n) })]);
  const mirar = (): Respuesta => contesta("", [llamada("listar", {})]);
  const agotar = [escribir(1), escribir(2), escribir(3), escribir(4)];
  const ultimoDelUsuario = (m: ModeloDeMentira): string => {
    const ultimo = m.vistos.at(-1)?.at(-1);
    return ultimo?.role === "user" ? ultimo.content : "";
  };
  const turno = (conversacion: Conversacion, texto: string): Promise<string | null> =>
    conversacion.turno(texto, { maxPasos: 4, alEvento: (e) => banco.eventos.push(e) });

  it("se le dice que su turno se quedo sin pasos, que lo hecho sigue en el disco y que el «cierra ya» era de aquel", async () => {
    const modelo = new ModeloDeMentira(...agotar, contesta("Sigo con ello."));
    const conversacion = banco.conversacion(modelo);
    expect(await turno(conversacion, "crea las notas")).toBeNull();
    expect(deTipo(banco.eventos, "error").at(-1)?.texto).toContain("Se agotaron los 4 pasos");

    await turno(conversacion, "sigue");

    const trasPasos = ultimoDelUsuario(modelo);
    expect(trasPasos.startsWith(`${TRAS_UN_CORTE.pasos}\n\n${estadoDelTurno(4, false)}\n\n`)).toBe(true);
    expect(trasPasos.endsWith("\n\nsigue")).toBe(true);
    expect(TRAS_UN_CORTE.pasos).toContain("se quedo sin pasos");
    expect(TRAS_UN_CORTE.pasos).toContain("sigue en el disco, sin cerrar ni verificar");
    expect(TRAS_UN_CORTE.pasos).toContain("no para este mensaje");
    // El aviso de aquel turno se queda donde estaba: es lo que vio y a lo que siguio
    // trabajando. La nota va detras, en el mensaje nuevo, y el historial sigue valido.
    const vistos = modelo.vistos.at(-1)!;
    const aviso = vistos.findIndex((m) => m.role === "user" && m.content.startsWith("AVISO: te quedan 1 pasos"));
    expect(aviso).toBeGreaterThan(1);
    expect(aviso).toBeLessThan(vistos.length - 1);
    invariantes(conversacion);
  });

  it("sin haber tocado nada, dice eso", async () => {
    const modelo = new ModeloDeMentira(mirar(), mirar(), mirar(), mirar(), contesta("Sigo."));
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "mira que hay");
    await turno(conversacion, "sigue");
    expect(ultimoDelUsuario(modelo)).toBe(`${TRAS_UN_CORTE.pasosSinTocar}\n\n${estadoDelTurno(4, false)}\n\nsigue`);
    expect(TRAS_UN_CORTE.pasosSinTocar).toContain("No llegaste a tocar nada");
  });

  it("una vez: el turno de despues ya no lo lleva", async () => {
    const modelo = new ModeloDeMentira(...agotar, contesta("Sigo con ello."), contesta("Vale."));
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "crea las notas");
    await turno(conversacion, "sigue");
    await turno(conversacion, "y ahora?");
    expect(ultimoDelUsuario(modelo)).toBe(`${estadoDelTurno(4, false)}\n\ny ahora?`);
  });

  it("si el siguiente va con otro modelo, le dice que aquel turno no era suyo", async () => {
    const a = new ModeloDeMentira(...agotar);
    const conversacion = new Conversacion(banco.caja, a.pedir, "modelo-a");
    await turno(conversacion, "crea las notas");
    const b = new ModeloDeMentira(contesta("Sigo yo."));
    conversacion.cambiarModelo("modelo-b", b.pedir);
    await turno(conversacion, "sigue");
    const trasOtro = ultimoDelUsuario(b);
    expect(
      trasOtro.startsWith(`${notaDeCambioDeModelo("modelo-a", "modelo-b")}\n\n${TRAS_UN_CORTE.pasosDeOtro}\n\n${estadoDelTurno(4, false)}\n\n`),
    ).toBe(true);
    expect(trasOtro.endsWith("\n\nsigue")).toBe(true);
  });

  it("vale tambien al retomar el hilo guardado, y al repintarlo no sale como escrito por la persona", async () => {
    const conversacion = banco.conversacion(new ModeloDeMentira(...agotar));
    await turno(conversacion, "crea las notas");
    const estado = conversacion.estado()!;
    // Aparte de `corte`: una version de antes que lea el hilo lo ignora, en vez de rechazarlo entero.
    expect(estado.corte).toBeNull();
    expect(estado.sinPasos).toEqual({ modelo: "(de mentira)", pudoTocar: true });

    const modelo = new ModeloDeMentira(contesta("Sigo con ello."));
    const otra = banco.conversacion(modelo);
    // Por disco, como la app: un `JSON.parse` de la copia se dejaria las marcas (`marcas.ts`).
    otra.retomar(
      idaYVuelta({ version: 1, id: "20261111-000000-0000", carpeta: banco.carpeta, creado: "", actualizado: "", titulo: "", estado })
        .estado,
    );
    await turno(otra, "sigue");
    const trasRetomar = ultimoDelUsuario(modelo);
    expect(trasRetomar.startsWith(`${TRAS_UN_CORTE.pasos}\n\n${estadoDelTurno(4, false)}\n\n`)).toBe(true);
    expect(trasRetomar.endsWith("\n\nsigue")).toBe(true);

    const escrito = repasar(otra.estado()!.mensajes).flatMap((e) => (e.tipo === "usuario" ? [e.texto] : []));
    expect(escrito).toEqual(["crea las notas", "sigue"]);
  });
});

describe("cambiar de modo entre turnos (el selector Auto / Plan de la ventana)", () => {
  /**
   * [usuario, 25-09-2026] Un selector «Auto / Plan» junto al del modelo, que se
   * cambia entre turnos; «Plan» es lo que hoy es `--plan`. El modo ya se decide
   * por turno (`soloPlan` en `OpcionesDeTurno`) y con prefijo inmutable viaja en
   * el encabezado de cada turno (sin invalidar `mensajes[0]`). Como con el modelo
   * (`notaDeCambioDeModelo`, medido por el usuario el 25-09), el historial
   * sigue diciendo lo de antes --"ERROR: estas en MODO PLAN", su propio "esto
   * es lo que haria"--, y sin aviso el modelo lo toma como vigente.
   */
  const ultimoDelUsuario = (m: ModeloDeMentira, vuelta: number): string => {
    const ultimo = m.vistos[vuelta]?.at(-1);
    return ultimo?.role === "user" ? ultimo.content : "";
  };
  const sistemaDe = (m: ModeloDeMentira, vuelta: number): string => {
    const primero = m.vistos[vuelta]?.[0];
    return primero?.role === "system" ? primero.content : "";
  };
  const turno = (conversacion: Conversacion, texto: string, soloPlan: boolean): Promise<string | null> =>
    conversacion.turno(texto, { maxPasos: 8, soloPlan, alEvento: (e) => banco.eventos.push(e) });

  it("el encabezado de cada turno dice el modo de ESE turno y mensajes[0] se mantiene identico", async () => {
    const modelo = new ModeloDeMentira(contesta("Te propongo esto."), contesta("Hecho."));
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "como lo harias?", true);
    await turno(conversacion, "hazlo", false);

    expect(sistemaDe(modelo, 0)).toBe(sistemaDe(modelo, 1));
    expect(ultimoDelUsuario(modelo, 0)).toContain("MODO PLAN");
    expect(ultimoDelUsuario(modelo, 1)).toContain("modo Auto");
    invariantes(conversacion);
  });

  it("de Plan a Auto: el primer mensaje le dice que ya puede escribir; el siguiente, nada", async () => {
    const modelo = new ModeloDeMentira(contesta("Te propongo esto."), contesta("Voy."), contesta("Sigo."));
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "como lo harias?", true);
    await turno(conversacion, "hazlo", false);
    await turno(conversacion, "y lo otro", false);

    const tras = ultimoDelUsuario(modelo, 1);
    expect(tras.startsWith(INICIO_DEL_MODO)).toBe(true);
    expect(tras).toMatch(/ya puedes escribir/);
    expect(tras.endsWith("hazlo")).toBe(true);
    expect(ultimoDelUsuario(modelo, 2)).toBe(`${estadoDelTurno(8, false)}\n\ny lo otro`);
  });

  it("de Auto a Plan tambien se dice, y los rechazos siguen", async () => {
    const modelo = new ModeloDeMentira(
      contesta("Hola."),
      contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Te propongo crear nuevo.txt." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "hola", false);
    await turno(conversacion, "crea nuevo.txt", true);

    const tras = ultimoDelUsuario(modelo, 1);
    expect(tras.startsWith(INICIO_DEL_MODO)).toBe(true);
    expect(tras).toMatch(/MODO PLAN/);
    expect(archivos()).not.toContain("nuevo.txt");
  });

  it("empezar en un modo, o seguir en el mismo, no dice nada", async () => {
    const modelo = new ModeloDeMentira(contesta("Uno."), contesta("Dos."));
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "hola", true);
    await turno(conversacion, "sigue", true);

    expect(JSON.stringify(modelo.vistos)).not.toContain(INICIO_DEL_MODO);
  });

  it("un hilo guardado recuerda el modo, y retomarlo en el otro lo dice", async () => {
    const a = new ModeloDeMentira(contesta("Te propongo esto."));
    const conversacion = banco.conversacion(a);
    await turno(conversacion, "como lo harias?", true);
    const estado = conversacion.estado()!;
    expect(estado.soloPlan).toBe(true);

    const b = new ModeloDeMentira(contesta("Voy."));
    const otra = banco.conversacion(b);
    otra.retomar(estado);
    await turno(otra, "hazlo", false);
    expect(ultimoDelUsuario(b, 0).startsWith(INICIO_DEL_MODO)).toBe(true);

    // En el mismo modo no hay nada que avisar.
    const c = new ModeloDeMentira(contesta("Sigo."));
    const misma = banco.conversacion(c);
    misma.retomar(estado);
    await turno(misma, "sigue", true);
    expect(ultimoDelUsuario(c, 0)).toBe(`${estadoDelTurno(8, true)}\n\nsigue`);
  });

  it("ni el sistema ni el rechazo hablan de `--plan`: en la ventana es un selector", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Te propongo crear nuevo.txt." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await turno(conversacion, "crea nuevo.txt", true);

    const rechazo = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "escribir_archivo")!;
    expect(rechazo.texto).toContain("MODO PLAN");
    expect(rechazo.texto).not.toContain("--plan");
    expect(sistemaDe(modelo, 0)).not.toContain("--plan");
  });
});

/**
 * [usuario, 02-11] Fuera de la carpeta de trabajo, como Claude Code: se le pregunta a
 * la persona antes de tocar nada, con la ruta REAL y si es para leer o escribir. «Si»
 * vale para esa llamada; «siempre», para esa carpeta en esta conversacion; «no», nada.
 * Sin nadie que conteste (banco, piloto, tuberia), se rechaza como antes.
 */
describe("fuera de la carpeta de trabajo, con permiso de la persona", () => {
  let fuera: string;
  let fuera2: string;
  beforeEach(() => {
    fuera = realpathSync.native(mkdtempSync(path.join(tmpdir(), "escuadron-fuera-")));
    fuera2 = realpathSync.native(mkdtempSync(path.join(tmpdir(), "escuadron-fuera2-")));
    writeFileSync(path.join(fuera, "a.txt"), "linea de fuera\n");
    writeFileSync(path.join(fuera, "otro.txt"), "otra de fuera\n");
    writeFileSync(path.join(fuera, "a.ts"), "export function deFuera(): number {\n  return 1;\n}\n");
    writeFileSync(path.join(fuera2, "z.txt"), "zeta\n");
  });
  afterEach(() => {
    rmSync(fuera, { recursive: true, force: true });
    rmSync(fuera2, { recursive: true, force: true });
  });

  type Respuesta = boolean | "siempre";
  /** Un turno con esas llamadas, una por paso, y un `terminar`; `respuestas`, por orden (null: nadie contesta). */
  const turnoCon = async (llamadas: ReturnType<typeof llamada>[], respuestas: Respuesta[] | null, conversacion?: Conversacion) => {
    const peticiones: PeticionDePermiso[] = [];
    const modelo = new ModeloDeMentira(
      ...llamadas.map((l) => contesta("", [l])),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    const conv = conversacion ?? banco.conversacion(modelo);
    if (conversacion) (conv as unknown as { pedir: Pedir }).pedir = modelo.pedir;
    await conv.turno("haz eso", {
      maxPasos: 20,
      alEvento: (e) => banco.eventos.push(e),
      ...(respuestas
        ? {
            permiso: async (peticion: PeticionDePermiso) => {
              peticiones.push(peticion);
              return respuestas[peticiones.length - 1] ?? false;
            },
          }
        : {}),
    });
    return { peticiones, conversacion: conv, resultados: deTipo(banco.eventos, "resultado") };
  };

  /** Cada herramienta con rutas: las llamadas (la ultima es la que se prueba) y si quedo hecha. */
  const casos: Array<{ nombre: string; llamadas: () => ReturnType<typeof llamada>[]; hecho: (ultimo: string) => boolean }> = [
    {
      nombre: "leer_archivo",
      llamadas: () => [llamada("leer_archivo", { ruta: path.join(fuera, "a.txt") })],
      hecho: (r) => r.includes("linea de fuera"),
    },
    {
      nombre: "listar",
      llamadas: () => [llamada("listar", { carpeta: fuera })],
      hecho: (r) => r.includes("a.txt") && !r.startsWith("ERROR"),
    },
    {
      nombre: "buscar",
      llamadas: () => [llamada("buscar", { patron: "linea de fuera", en: fuera })],
      hecho: (r) => r.includes(path.join(fuera, "a.txt").split(path.sep).join("/")),
    },
    {
      nombre: "ver_codigo",
      llamadas: () => [llamada("ver_codigo", { que: "simbolos", ruta: path.join(fuera, "a.ts") })],
      hecho: (r) => r.includes("deFuera"),
    },
    {
      nombre: "escribir_archivo",
      llamadas: () => [llamada("escribir_archivo", { ruta: path.join(fuera, "nuevo.md"), contenido: "hola" })],
      hecho: () => existsSync(path.join(fuera, "nuevo.md")),
    },
    {
      nombre: "editar_archivo",
      llamadas: () => [
        llamada("leer_archivo", { ruta: path.join(fuera, "a.txt") }),
        llamada("editar_archivo", { ruta: path.join(fuera, "a.txt"), viejo: "linea", nuevo: "LINEA" }),
      ],
      hecho: () => readFileSync(path.join(fuera, "a.txt"), "utf8").includes("LINEA"),
    },
    {
      nombre: "mover",
      llamadas: () => [llamada("mover", { origen: path.join(fuera, "a.txt"), destino: path.join(fuera, "b.txt") })],
      hecho: () => existsSync(path.join(fuera, "b.txt")),
    },
    {
      nombre: "borrar",
      llamadas: () => [llamada("borrar", { ruta: path.join(fuera, "a.txt") })],
      hecho: () => !existsSync(path.join(fuera, "a.txt")),
    },
    {
      nombre: "correr",
      llamadas: () => [llamada("correr", { comando: `echo hola > ${path.join(fuera, "eco.txt")}` })],
      hecho: () => existsSync(path.join(fuera, "eco.txt")),
    },
  ];
  const ultimo = (resultados: Array<{ nombre: string; texto: string }>, nombre: string): string =>
    resultados.filter((r) => r.nombre === nombre).at(-1)?.texto ?? "";

  for (const caso of casos) {
    describe(caso.nombre, () => {
      it("sin nadie que conteste se rechaza, diciendo que hace falta el permiso de la persona", async () => {
        const { resultados } = await turnoCon(caso.llamadas(), null);
        const texto = ultimo(resultados, caso.nombre);
        expect(texto).toMatch(/^ERROR/);
        expect(texto).toContain("permiso de la persona");
        expect(caso.hecho(texto)).toBe(false);
      });

      it("con un no no se hace nada, y le dice que no insista", async () => {
        const { peticiones, resultados } = await turnoCon(caso.llamadas(), [...caso.llamadas().slice(1).map(() => true), false]);
        const texto = ultimo(resultados, caso.nombre);
        expect(peticiones.at(-1)?.herramienta).toBe("fuera");
        expect(texto).toMatch(/^ERROR/);
        expect(texto).toContain("fuera de la carpeta de trabajo");
        expect(texto).toContain("No insistas");
        expect(caso.hecho(texto)).toBe(false);
      });

      it("con un si se hace, y la pregunta ensena la ruta real y para que", async () => {
        const { peticiones, resultados, conversacion } = await turnoCon(caso.llamadas(), caso.llamadas().map(() => true));
        const texto = ultimo(resultados, caso.nombre);
        expect(caso.hecho(texto)).toBe(true);
        const ultima = peticiones.at(-1);
        expect(ultima?.herramienta).toBe("fuera");
        if (ultima?.herramienta === "fuera") {
          expect(ultima.nombre).toBe(caso.nombre);
          expect(ultima.rutas.every((r) => r.ruta.startsWith(fuera))).toBe(true);
          expect(ultima.aviso).toContain("fuera de la carpeta de trabajo");
        }
        invariantes(conversacion);
      });

      it("con «no volver a preguntar», lo siguiente en esa carpeta no pregunta, y en otra si", async () => {
        const { peticiones, resultados } = await turnoCon(
          [
            ...caso.llamadas(),
            llamada("leer_archivo", { ruta: path.join(fuera, "otro.txt") }),
            llamada("leer_archivo", { ruta: path.join(fuera2, "z.txt") }),
          ],
          ["siempre", "siempre"],
        );
        // El de la herramienta del caso, no el de las lecturas de despues.
        const suyos = resultados.filter((r) => r.nombre === caso.nombre);
        const delCaso = suyos[caso.llamadas().filter((l) => l.function.name === caso.nombre).length - 1]?.texto ?? "";
        expect(caso.hecho(delCaso)).toBe(true);
        expect(peticiones).toHaveLength(2);
        expect(peticiones[1]?.herramienta === "fuera" ? peticiones[1].rutas[0]?.ruta : "").toBe(path.join(fuera2, "z.txt"));
        expect(ultimo(resultados, "leer_archivo")).toContain("zeta");
      });
    });
  }

  it("con alguien que conteste, el sistema le dice donde estan la carpeta de trabajo y la personal; sin nadie, nada", async () => {
    const sistema = async (permiso: boolean) => {
      const modelo = new ModeloDeMentira(contesta("", [llamada("terminar", { resumen: "Listo." })]));
      await banco.conversacion(modelo).turno("hola", {
        maxPasos: 5, alEvento: () => {}, ...(permiso ? { permiso: async () => true } : {}),
      });
      return String(modelo.vistos[0]?.[0]?.content ?? "");
    };
    const conAlguien = await sistema(true);
    expect(conAlguien).toContain(homedir());
    expect(conAlguien).toContain(banco.caja.raiz);
    expect(await sistema(false)).not.toContain(homedir());
  });

  it("escribir fuera dice, en la pregunta y en el resultado, que alli no hay deshacer", async () => {
    const { peticiones, resultados } = await turnoCon(casos[4]!.llamadas(), [true]);
    expect(peticiones[0]?.herramienta === "fuera" ? peticiones[0].aviso : "").toContain("no hay deshacer");
    expect(ultimo(resultados, "escribir_archivo")).toContain("no hay deshacer");
  });

  it("borrar fuera se pregunta UNA vez: la pregunta de fuera ya dice que es borrar", async () => {
    const { peticiones } = await turnoCon(casos[7]!.llamadas(), [true, true]);
    expect(peticiones).toHaveLength(1);
    expect(peticiones[0]?.detalle).toContain("borrar");
  });

  it("otra conversacion sobre la misma caja vuelve a preguntar", async () => {
    await turnoCon(casos[0]!.llamadas(), ["siempre"]);
    const { peticiones } = await turnoCon(casos[0]!.llamadas(), [true], new Conversacion(banco.caja, async () => contesta(""), "(de mentira)"));
    expect(peticiones).toHaveLength(1);
  });

  it("en modo plan, leer fuera se pregunta y escribir se rechaza sin preguntar", async () => {
    const peticiones: PeticionDePermiso[] = [];
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: path.join(fuera, "a.txt") })]),
      contesta("", [llamada("escribir_archivo", { ruta: path.join(fuera, "n.md"), contenido: "x" })]),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    await banco.conversacion(modelo).turno("mira", {
      maxPasos: 10, soloPlan: true, alEvento: (e) => banco.eventos.push(e),
      permiso: async (p) => (peticiones.push(p), true),
    });
    expect(peticiones).toHaveLength(1);
    expect(existsSync(path.join(fuera, "n.md"))).toBe(false);
    expect(ultimo(deTipo(banco.eventos, "resultado"), "escribir_archivo")).toContain("MODO PLAN");
  });

  it("lo que el `escuadron.json` prohibe, y el `.git` de fuera, no llegan a preguntarse", async () => {
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ permisos: { deny: ["borrar(*)"] } }));
    mkdirSync(path.join(fuera, ".git"));
    writeFileSync(path.join(fuera, ".git", "HEAD"), "ref");
    const { peticiones, resultados } = await turnoCon(
      [
        llamada("borrar", { ruta: path.join(fuera, "a.txt") }),
        llamada("escribir_archivo", { ruta: path.join(fuera, ".git", "HEAD"), contenido: "x" }),
      ],
      [true, true],
    );
    expect(peticiones).toHaveLength(0);
    expect(existsSync(path.join(fuera, "a.txt"))).toBe(true);
    expect(readFileSync(path.join(fuera, ".git", "HEAD"), "utf8")).toBe("ref");
    expect(ultimo(resultados, "borrar")).toContain("escuadron.json");
    expect(ultimo(resultados, "escribir_archivo")).toContain("no se toca");
  });
});

describe("lo que escribe, contado como un diff (el «Editó estilo.css +10 −13» de la ventana)", () => {
  it("editar trae en el resultado lo que cambio de verdad en el archivo, con sus numeros", async () => {
    const lineas = Array.from({ length: 10 }, (_, i) => `linea ${i + 1}`);
    writeFileSync(path.join(banco.carpeta, "a.txt"), lineas.join("\r\n") + "\r\n");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]),
      contesta("", [llamada("editar_archivo", { ruta: "a.txt", viejo: "linea 5", nuevo: "cinco\ny medio" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("cambia la 5", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

    const editado = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "editar_archivo")!;
    // El archivo es CRLF: sin normalizar, salia entero como quitado y vuelto a poner.
    expect(editado.cambio).toMatchObject({ creado: false, anadidas: 2, quitadas: 1, aproximado: false });
    expect(editado.cambio!.tramos.flat().filter((l) => l.tipo !== "=")).toEqual([
      { tipo: "-", n: 5, texto: "linea 5" },
      { tipo: "+", n: 5, texto: "cinco" },
      { tipo: "+", n: 6, texto: "y medio" },
    ]);
    // Leer no cambia nada: no trae cambio.
    expect(deTipo(banco.eventos, "resultado").find((r) => r.nombre === "leer_archivo")!.cambio).toBeUndefined();
    invariantes(conversacion);
  });

  it("escribir uno nuevo se anuncia como nuevo ANTES de escribirlo, y su cambio dice creado", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "uno\ndos\ntres\n" })]),
      contesta("", [llamada("terminar", { resumen: "Creado." })]),
    );
    await banco.turno("crea nuevo.txt", modelo);

    // «Creando», mientras corre: el `herramienta` sale antes de que exista.
    expect(deTipo(banco.eventos, "herramienta")[0]).toMatchObject({ nombre: "escribir_archivo", archivoNuevo: true });
    expect(deTipo(banco.eventos, "resultado")[0]!.cambio).toMatchObject({ creado: true, anadidas: 3, quitadas: 0 });
  });

  it("reescribir uno que ya estaba no es «nuevo», y cuenta lo que habia", async () => {
    writeFileSync(path.join(banco.carpeta, "viejo.txt"), "uno\ndos\n");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "viejo.txt" })]),
      contesta("", [llamada("escribir_archivo", { ruta: "viejo.txt", contenido: "uno\n" })]),
      contesta("", [llamada("terminar", { resumen: "Hecho." })]),
    );
    await banco.turno("deja solo la primera", modelo);

    const escribir = deTipo(banco.eventos, "herramienta").find((h) => h.nombre === "escribir_archivo")!;
    expect(escribir.archivoNuevo).toBeUndefined();
    const cambio = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "escribir_archivo")!.cambio;
    expect(cambio).toMatchObject({ creado: false, anadidas: 0, quitadas: 1 });
  });

  it("una edicion que falla no trae cambio: no se toco nada", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "hola\n");
    const modelo = new ModeloDeMentira(
      // Sin leerlo antes: la caja se niega.
      contesta("", [llamada("editar_archivo", { ruta: "a.txt", viejo: "hola", nuevo: "adios" })]),
      contesta("Vaya."),
    );
    await banco.turno("cambialo", modelo);
    const fallido = deTipo(banco.eventos, "resultado")[0]!;
    expect(fallido.datos.fallo).toBe(true);
    expect(fallido.cambio).toBeUndefined();
  });

  it("el cambio viaja en el estado de la conversacion, junto al resultado del que es", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "n.txt", contenido: "x\n" }, "call_escribe")]),
      contesta("", [llamada("terminar", { resumen: "Creado." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("crea n.txt", { maxPasos: 8 });
    const estado = conversacion.estado()!;
    expect(estado.cambios).toEqual([{ mensaje: expect.any(Number) as unknown, cambio: expect.objectContaining({ creado: true, anadidas: 1 }) as unknown }]);
    expect(estado.mensajes[estado.cambios![0]!.mensaje]).toMatchObject({ role: "tool", tool_call_id: "call_escribe" });

    // Y retomado, sigue ahi para el guardado siguiente, en el mismo mensaje.
    const tercera = banco.conversacion(new ModeloDeMentira(contesta("Sigo.")));
    tercera.retomar(estado);
    await tercera.turno("sigue", { maxPasos: 8 });
    const despues = tercera.estado()!;
    expect(despues.cambios).toHaveLength(1);
    expect(despues.mensajes[despues.cambios![0]!.mensaje]).toMatchObject({ role: "tool", tool_call_id: "call_escribe" });
  });

  it("con ids de llamada repetidos, cada cambio sigue con su resultado", async () => {
    // [visto, 03-11, con un proveedor de mentira que numeraba cada respuesta desde
    // cero, «c00»] Guardados por id, el hilo retomado salia sin una sola cuenta.
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "a.txt", contenido: "a\n" }, "call_0")]),
      contesta("", [llamada("escribir_archivo", { ruta: "b.txt", contenido: "b\nb\n" }, "call_0")]),
      contesta("", [llamada("terminar", { resumen: "Creados." })]),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("crea dos", { maxPasos: 8 });
    const estado = conversacion.estado()!;
    const vistos = (estado.cambios ?? []).map(({ mensaje, cambio }) => {
      const tool = estado.mensajes[mensaje];
      return [tool?.role === "tool" ? tool.content : null, cambio.anadidas];
    });
    expect(vistos).toEqual([
      ["Escrito a.txt (2 caracteres)", 1],
      ["Escrito b.txt (4 caracteres)", 2],
    ]);
    invariantes(conversacion);
  });

  it("los que `podar` se lleva no se guardan, y los demas siguen en su mensaje", async () => {
    // Muchos turnos que escriben: `podar` acaba quitando los primeros, y las
    // posiciones de los que quedan se mueven.
    //
    // Lo que OBLIGA a podar es el relleno de cada encargo: los mensajes de la
    // persona no los encoge nada. Con solo lo escrito, podar o no dependia del
    // largo del prompt y de las rutas: `encogerResultadosViejos` recorta lo
    // viejo al acabar cada paso justo hasta caber, y que el turno siguiente se
    // pasara dependia del margen que dejaba. [medido, 15-11, sobre 2b39ae7] con
    // el prompt alargado 0, 300, 600, 1.000 y 2.000 caracteres quedaban 32, 40,
    // 31, 40 y 39 de 40 (con 40 no se podo nada), y en el CI de Windows, con sus
    // rutas mas largas, una linea mas de prompt la tumbaba.
    const turnos = 40;
    // A mitad de la tanda, los mensajes de la persona solos ya pasan del limite.
    const relleno = "x".repeat(Math.ceil(LIMITE_HISTORIAL / (turnos / 2)));
    const guion = [];
    for (let i = 0; i < turnos; i++) {
      guion.push(contesta("", [llamada("escribir_archivo", { ruta: `f${i}.txt`, contenido: `${"x".repeat(8000)}\n${i}\n` })]));
      guion.push(contesta("", [llamada("terminar", { resumen: `Hecho ${i}.` })]));
    }
    const modelo = new ModeloDeMentira(...guion);
    const conversacion = banco.conversacion(modelo);
    for (let i = 0; i < turnos; i++) await conversacion.turno(`crea f${i}.txt\n${relleno}`, { maxPasos: 8, compactar: false });
    const estado = conversacion.estado()!;
    const quedan = estado.mensajes.filter((m) => m.role === "tool" && m.content.startsWith("Escrito ")).length;
    // Si no podo, lo de abajo no prueba nada: que lo diga, en vez de pasar en verde.
    expect(quedan, "no podo: el relleno de los encargos tenia que pasar de LIMITE_HISTORIAL").toBeLessThan(turnos);
    expect(estado.cambios).toHaveLength(quedan);
    for (const { mensaje } of estado.cambios!) {
      expect(estado.mensajes[mensaje]).toMatchObject({ role: "tool" });
      expect((estado.mensajes[mensaje] as { content: string }).content).toMatch(/^Escrito f\d+\.txt/);
    }
    // Las horas tambien se mueven con sus mensajes: cada una, en uno de la persona que sigue ahi.
    const dePersona = estado.mensajes.filter((m) => m.role === "user" && !loEscribioElBucle(m)).length;
    expect(estado.horas).toHaveLength(dePersona);
    for (const { mensaje } of estado.horas!) expect(estado.mensajes[mensaje]).toMatchObject({ role: "user" });
  });
});

/**
 * [usuario, 18-11-2026, con una captura de Claude Code] Bajo su mensaje, cuanto
 * hace que lo escribio («Hace 26 minutos»). El historial no lo guardaba: al
 * reabrir el hilo no habria de donde sacarlo.
 */
describe("la hora de cada mensaje de la persona", () => {
  it("viaja en el estado, en su mensaje, y sigue ahi al retomar", async () => {
    const antes = Date.now();
    const conversacion = banco.conversacion(new ModeloDeMentira(contesta("Hola.")));
    await conversacion.turno("hola", { maxPasos: 8 });
    const estado = conversacion.estado()!;
    expect(estado.horas).toHaveLength(1);
    const { mensaje, cuando } = estado.horas![0]!;
    expect(estado.mensajes[mensaje]).toMatchObject({ role: "user" });
    expect(new Date(cuando).toISOString()).toBe(cuando);
    expect(Date.parse(cuando)).toBeGreaterThanOrEqual(antes);
    expect(Date.parse(cuando)).toBeLessThanOrEqual(Date.now());

    const otra = banco.conversacion(new ModeloDeMentira(contesta("Sigo.")));
    otra.retomar(estado);
    await otra.turno("sigue", { maxPasos: 8 });
    const despues = otra.estado()!;
    expect(despues.horas).toHaveLength(2);
    expect(despues.horas![0]).toEqual({ mensaje, cuando });
    expect(despues.mensajes[despues.horas![1]!.mensaje]).toMatchObject({ role: "user" });
  });

  it("una que no cuelga de un mensaje de la persona no se toma: lo de disco no se da por bueno", async () => {
    const conversacion = banco.conversacion(new ModeloDeMentira(contesta("Hola.")));
    await conversacion.turno("hola", { maxPasos: 8 });
    const estado = conversacion.estado()!;
    const otra = banco.conversacion(new ModeloDeMentira(contesta("Sigo.")));
    // El 1 es la respuesta del modelo.
    otra.retomar({ ...estado, horas: [{ mensaje: 1, cuando: "2026-11-18T10:00:00.000Z" }] });
    await otra.turno("sigue", { maxPasos: 8 });
    const despues = otra.estado()!;
    expect(despues.horas!.map((h) => h.mensaje)).toEqual([2]);
  });
});

describe("la descripcion de un comando, para su fila", () => {
  // [usuario, 18-11, con una captura de Claude Code] La fila de un comando dice en
  // palabras que hace, y el comando se ve al abrirla. La descripcion la escribe el
  // modelo en `correr`, como la de Claude Code en su Bash.
  it("viaja en su `herramienta` en una linea, en vivo y al reabrir; sin ella, no hay campo", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("correr", { comando: 'node -e "console.log(1)"', descripcion: "  Corre la\n  prueba  " })]),
      contesta("", [llamada("correr", { comando: 'node -e "console.log(2)"' })]),
      contesta("Hecho."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("corre", { maxPasos: 5, alEvento: (e) => banco.eventos.push(e) });

    const enVivo = deTipo(banco.eventos, "herramienta");
    expect(enVivo.map((f) => f.descripcion)).toEqual(["Corre la prueba", undefined]);
    expect(enVivo[1]).not.toHaveProperty("descripcion");
    // Se corrio igual que sin ella.
    expect(deTipo(banco.eventos, "resultado").map((r) => r.datos.correr?.codigo)).toEqual([0, 0]);

    const estado = conversacion.estado()!;
    const alReabrir = repasar(estado.mensajes, estado.puntos, estado.cambios).flatMap((e) =>
      e.tipo === "herramienta" ? [e.descripcion] : [],
    );
    expect(alReabrir).toEqual(["Corre la prueba", undefined]);
  });

  it("una que no es texto no tumba el comando, y una larga se corta", async () => {
    const larga = "palabra ".repeat(40);
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("correr", { comando: 'node -e "console.log(1)"', descripcion: null })]),
      contesta("", [llamada("correr", { comando: 'node -e "console.log(2)"', descripcion: larga })]),
      contesta("Hecho."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("corre", { maxPasos: 5, alEvento: (e) => banco.eventos.push(e) });

    const [sinTexto, cortada] = deTipo(banco.eventos, "herramienta");
    expect(sinTexto).not.toHaveProperty("descripcion");
    expect(cortada?.descripcion?.length).toBeLessThanOrEqual(DESCRIPCION_MAX);
    expect(cortada?.descripcion?.endsWith("…")).toBe(true);
    // Un campo para ensenar no puede costar un paso: los dos corrieron.
    expect(deTipo(banco.eventos, "resultado").map((r) => r.datos.fallo)).toEqual([false, false]);
  });

  it("solo en `correr`: en otra herramienta no se ensena", async () => {
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("listar", { descripcion: "Mira que hay" })]),
      contesta("Ya está."),
    );
    await banco.conversacion(modelo).turno("mira", { maxPasos: 5, alEvento: (e) => banco.eventos.push(e) });
    expect(deTipo(banco.eventos, "herramienta")[0]).not.toHaveProperty("descripcion");
  });

  it("el esquema de `correr` la ofrece como texto opcional", () => {
    const correr = esquemaParaElModelo(4096).find((h) => h.function.name === "correr")!;
    const parametros = correr.function.parameters as { properties: Record<string, { type?: string }>; required: string[] };
    expect(parametros.properties["descripcion"]?.type).toBe("string");
    expect(parametros.required).not.toContain("descripcion");
  });
});

describe("lo que el modelo esta escribiendo, para la linea de actividad", () => {
  // [usuario, 18-11: «Creando» como en Claude Code] El modelo no sabe si el archivo
  // existe; el bucle si: «Creando» o «Escribiendo», como la fila al correr.
  it("un `preparando` de escribir_archivo dice si el archivo es nuevo; los demas pasan tal cual", async () => {
    writeFileSync(path.join(banco.carpeta, "existe.md"), "x\n");
    let vez = 0;
    const pedir: Pedir = async (_mensajes, { paso, alEvento }) => {
      if (++vez === 1) {
        alEvento({ tipo: "preparando", paso, nombre: "escribir_archivo", ruta: "nuevo.md" });
        alEvento({ tipo: "preparando", paso, nombre: "escribir_archivo", ruta: "existe.md" });
        alEvento({ tipo: "preparando", paso, nombre: "escribir_archivo", ruta: "../fuera.md" });
        alEvento({ tipo: "preparando", paso, nombre: "correr" });
      }
      return { texto: "Hecho.", llamadas: [] };
    };
    await new Conversacion(banco.caja, pedir, "(de mentira)").turno("escribe", {
      maxPasos: 3,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(deTipo(banco.eventos, "preparando")).toEqual([
      { tipo: "preparando", paso: 1, nombre: "escribir_archivo", ruta: "nuevo.md", archivoNuevo: true },
      { tipo: "preparando", paso: 1, nombre: "escribir_archivo", ruta: "existe.md" },
      // Una ruta que la caja no deja pasar no se mira: no se sabe, y no se dice.
      { tipo: "preparando", paso: 1, nombre: "escribir_archivo", ruta: "../fuera.md" },
      { tipo: "preparando", paso: 1, nombre: "correr" },
    ]);
  });
});

describe("herramientas de solo lectura en paralelo dentro de la misma respuesta", () => {
  it("dos busquedas seguidas corren a la vez, conservando el orden de eventos y del historial", async () => {
    writeFileSync(path.join(banco.carpeta, "uno.txt"), "alfa\n");
    writeFileSync(path.join(banco.carpeta, "dos.txt"), "beta\n");

    const original = banco.caja.buscar.bind(banco.caja);
    let enVuelo = 0;
    let maxEnVuelo = 0;
    let soltar: (() => void) | null = null;
    banco.caja.buscar = async (patron, opciones) => {
      enVuelo++;
      maxEnVuelo = Math.max(maxEnVuelo, enVuelo);
      if (enVuelo >= 2) soltar?.();
      else await new Promise<void>((r) => {
        soltar = r;
        // En codigo secuencial no llega la segunda: acaba pronto en rojo sin colgar.
        setTimeout(r, 150);
      });
      try {
        return await original(patron, opciones);
      } finally {
        enVuelo--;
      }
    };

    const modelo = new ModeloDeMentira(
      contesta("", [llamada("buscar", { patron: "alfa" }), llamada("buscar", { patron: "beta" })]),
      contesta("Listo."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("busca los dos", { maxPasos: 5, alEvento: (e) => banco.eventos.push(e) });

    expect(maxEnVuelo).toBe(2);
    expect(eventosRotos(banco.eventos)).toBe("");
    expect(historialRoto(conversacion.estado()!.mensajes)).toBe("");
    expect(deTipo(banco.eventos, "herramienta").map((h) => h.pista)).toEqual(["alfa", "beta"]);
    const resultados = deTipo(banco.eventos, "resultado");
    expect(resultados[0]?.texto).toContain("uno.txt");
    expect(resultados[1]?.texto).toContain("dos.txt");
  });

  it("una escritura en medio parte la tanda: lo de despues espera a la escritura y luego va en paralelo", async () => {
    writeFileSync(path.join(banco.carpeta, "base.txt"), "antes\n");
    const orden: string[] = [];
    const original = banco.caja.buscar.bind(banco.caja);
    let enVueloDespues = 0;
    let maxEnVueloDespues = 0;
    let soltar: (() => void) | null = null;

    banco.caja.buscar = async (patron, opciones) => {
      orden.push(`buscar:${patron}`);
      if (patron === "nuevo1" || patron === "nuevo2") {
        enVueloDespues++;
        maxEnVueloDespues = Math.max(maxEnVueloDespues, enVueloDespues);
        if (enVueloDespues >= 2) soltar?.();
        else await new Promise<void>((r) => {
          soltar = r;
          setTimeout(r, 150);
        });
        try {
          return await original(patron, opciones);
        } finally {
          enVueloDespues--;
        }
      }
      return original(patron, opciones);
    };

    const escribirOriginal = banco.caja.escribirArchivo.bind(banco.caja);
    banco.caja.escribirArchivo = (ruta, contenido) => {
      orden.push(`escribir:${ruta}`);
      return escribirOriginal(ruta, contenido);
    };

    const modelo = new ModeloDeMentira(
      contesta("", [
        llamada("buscar", { patron: "antes" }),
        llamada("escribir_archivo", { ruta: "creado.txt", contenido: "nuevo1\nnuevo2\n" }),
        llamada("buscar", { patron: "nuevo1" }),
        llamada("buscar", { patron: "nuevo2" }),
      ]),
      contesta("Listo."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("crea y busca", { maxPasos: 5, alEvento: (e) => banco.eventos.push(e) });

    expect(orden.slice(0, 2)).toEqual(["buscar:antes", "escribir:creado.txt"]);
    expect(maxEnVueloDespues).toBe(2);
    expect(eventosRotos(banco.eventos)).toBe("");
    const resultados = deTipo(banco.eventos, "resultado");
    expect(resultados[2]?.texto).toContain("creado.txt");
    expect(resultados[3]?.texto).toContain("creado.txt");
  });

  it("cortar durante una tanda en paralelo deja eventos e historial sanos", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "uno\n");
    writeFileSync(path.join(banco.carpeta, "b.txt"), "dos\n");
    const control = new AbortController();

    const original = banco.caja.buscar.bind(banco.caja);
    banco.caja.buscar = async (patron, opciones) => {
      await new Promise<void>((r) => setTimeout(r, 40));
      return original(patron, opciones);
    };

    const modelo = new ModeloDeMentira(
      contesta("", [llamada("buscar", { patron: "uno" }), llamada("buscar", { patron: "dos" })]),
      contesta("No llega."),
    );
    const conversacion = banco.conversacion(modelo);
    await conversacion.turno("busca", {
      maxPasos: 5,
      senal: control.signal,
      alEvento: (e) => {
        banco.eventos.push(e);
        if (e.tipo === "herramienta") setTimeout(() => control.abort(), 10);
      },
    });

    expect(deTipo(banco.eventos, "cancelado")).toHaveLength(1);
    expect(eventosRotos(banco.eventos)).toBe("");
    expect(historialRoto(conversacion.estado()!.mensajes)).toBe("");
  });
});

describe("detector de estancamiento en el bucle", () => {
  it("repeticion exacta 3x avisa (oculto en repasar) y si cambia cierra bien", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "hola mundo\n");
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]),
      contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]),
      contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]),
      contesta("Listo, ya revise a.txt."),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("revisa a.txt", {
      maxPasos: 10,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Listo, ya revise a.txt.");
    const avisos = deTipo(banco.eventos, "aviso");
    expect(avisos.some((a) => /estanc|repit/i.test(a.texto))).toBe(true);
    // El mensaje inyectado va marcado como `delBucle`, asi que `repasar` no lo pinta como del usuario.
    const repasados = repasar(conversacion.estado()!.mensajes);
    const deUsuario = repasados.filter((e) => e.tipo === "usuario");
    expect(deUsuario).toHaveLength(1);
    expect(deUsuario[0]!.texto).toBe("revisa a.txt");
    invariantes(conversacion);
  });

  it("si insiste 2 pasos tras el aviso para el turno limpio sin atribuirlo a un error de red", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "contenido\n");
    const repetir = () => contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]);
    const modelo = new ModeloDeMentira(
      repetir(),
      repetir(),
      repetir(), // aviso Fase 1
      repetir(), // insiste 1
      repetir(), // insiste 2 -> para Fase 2
      contesta("Siguiente turno respondido."),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("mira a.txt", {
      maxPasos: 12,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    expect(modelo.llamadas).toBe(5);
    const errores = deTipo(banco.eventos, "error");
    expect(errores).toHaveLength(1);
    expect(errores[0]!.texto).toMatch(/estancamiento/i);
    expect(errores[0]!.pasosUsados).toBe(5);
    invariantes(conversacion);

    // En el turno siguiente NO se pega `TRAS_UN_CORTE.error` (que afirma fallo de red/modelo).
    const segundo = await conversacion.turno("continua con otro enfoque", {
      maxPasos: 5,
      alEvento: () => {},
    });
    expect(segundo).toBe("Siguiente turno respondido.");
    const ultimoEnviado = modelo.vistos.at(-1)!;
    const ultimoUser = ultimoEnviado.filter((m) => m.role === "user").at(-1)!;
    expect(ultimoUser.content).not.toContain(TRAS_UN_CORTE.error);
  });

  it("ciclo legitimo editar -> correr(error distinto) -> editar -> correr(error distinto) no dispara estancamiento", async () => {
    writeFileSync(path.join(banco.carpeta, "ok.js"), 'console.error("fallo 1"); process.exit(1);\n');
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "ok.js" })]),
      contesta("", [llamada("correr", { comando: "node ok.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "ok.js", viejo: 'console.error("fallo 1"); process.exit(1);', nuevo: 'console.error("fallo 2"); process.exit(1);' })]),
      contesta("", [llamada("correr", { comando: "node ok.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "ok.js", viejo: 'console.error("fallo 2"); process.exit(1);', nuevo: 'console.error("fallo 3"); process.exit(1);' })]),
      contesta("", [llamada("correr", { comando: "node ok.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "ok.js", viejo: 'console.error("fallo 3"); process.exit(1);', nuevo: "console.log('ok');" })]),
      contesta("", [llamada("correr", { comando: "node ok.js" })]),
      contesta("", [llamada("terminar", { resumen: "Arreglado." })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("arregla ok.js", {
      maxPasos: 15,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Arreglado.");
    expect(deTipo(banco.eventos, "aviso").filter((a) => /estanc|repit/i.test(a.texto))).toEqual([]);
    invariantes(conversacion);
  });

  it("bucle editar -> correr con el MISMO error dispara aviso al 3.er fallo y para limpio en Fase 2", async () => {
    writeFileSync(path.join(banco.carpeta, "roto.js"), 'console.error("TypeError: boom"); process.exit(1);\n');
    const modelo = new ModeloDeMentira(
      contesta("", [llamada("leer_archivo", { ruta: "roto.js" })]),
      contesta("", [llamada("correr", { comando: "node roto.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "roto.js", viejo: 'console.error("TypeError: boom");', nuevo: '/* 1 */ console.error("TypeError: boom");' })]),
      contesta("", [llamada("correr", { comando: "node roto.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "roto.js", viejo: '/* 1 */ console.error("TypeError: boom");', nuevo: '/* 2 */ console.error("TypeError: boom");' })]),
      contesta("", [llamada("correr", { comando: "node roto.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "roto.js", viejo: '/* 2 */ console.error("TypeError: boom");', nuevo: '/* 3 */ console.error("TypeError: boom");' })]),
      contesta("", [llamada("correr", { comando: "node roto.js" })]),
      contesta("", [llamada("editar_archivo", { ruta: "roto.js", viejo: '/* 3 */ console.error("TypeError: boom");', nuevo: '/* 4 */ console.error("TypeError: boom");' })]),
      contesta("", [llamada("correr", { comando: "node roto.js" })]),
    );
    const conversacion = banco.conversacion(modelo);
    const salida = await conversacion.turno("arregla roto.js", {
      maxPasos: 15,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    expect(deTipo(banco.eventos, "aviso").filter((a) => /estancamiento/i.test(a.texto))).toHaveLength(1);
    const errores = deTipo(banco.eventos, "error");
    expect(errores).toHaveLength(1);
    expect(errores[0]!.texto).toMatch(/estancamiento/i);
    invariantes(conversacion);
  });

  it("ESCUADRON_SIN_ESTANCAMIENTO=1 apaga el detector para A/B", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "hola\n");
    const antes = process.env["ESCUADRON_SIN_ESTANCAMIENTO"];
    process.env["ESCUADRON_SIN_ESTANCAMIENTO"] = "1";
    try {
      const repetir = () => contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]);
      const modelo = new ModeloDeMentira(repetir(), repetir(), repetir(), repetir(), repetir(), contesta("Hecho."));
      const conversacion = banco.conversacion(modelo);
      const salida = await conversacion.turno("mira", {
        maxPasos: 10,
        alEvento: (e) => banco.eventos.push(e),
      });
      expect(salida).toBe("Hecho.");
      expect(modelo.llamadas).toBe(6);
      expect(deTipo(banco.eventos, "aviso")).toEqual([]);
      invariantes(conversacion);
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_ESTANCAMIENTO"];
      else process.env["ESCUADRON_SIN_ESTANCAMIENTO"] = antes;
    }
  });
});

describe("auto-compactacion iterativa y recuperacion ante contexto lleno", () => {
  it("reutiliza el prefijo cacheado al compactar (mismo system, sin trozo, tokens contados, AbortSignal) y olvida leidos fuera de cola", async () => {
    writeFileSync(path.join(banco.carpeta, "viejo.txt"), `${"V".repeat(60)}\n`.repeat(120));
    writeFileSync(path.join(banco.carpeta, "reciente.txt"), "contenido corto\n");

    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    process.env["ESCUADRON_CONTEXTO"] = "16000";
    try {
      const senalesVistas: Array<AbortSignal | undefined> = [];
      const peticiones: MensajeSaliente[][] = [];
      let pasoMock = 0;

      const pedir: Pedir = async (mensajes, ctx) => {
        peticiones.push(structuredClone(mensajes));
        senalesVistas.push(ctx.senal);
        pasoMock++;
        if (pasoMock === 1) {
          return {
            texto: "Notas largas del analisis inicial: " + "A".repeat(7_000),
            llamadas: [llamada("leer_archivo", { ruta: "viejo.txt" })],
            uso: { entrada: 1_500, salida: 50, total: 1_550 },
          };
        }
        if (pasoMock === 2) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "reciente.txt" })],
            uso: { entrada: 15_000, salida: 50, total: 15_050 },
          };
        }
        if (pasoMock === 3) {
          // Llamada de compactacion: emite un trozo que el bucle debe suprimir!
          ctx.alEvento({ tipo: "trozo", paso: ctx.paso, texto: "TROZO_OCULTO_DE_RESUMEN" });
          return {
            texto: "## Objetivo y restricciones del usuario\nEditar archivos.\n## Estado actual y siguiente paso concreto\nSeguir.",
            llamadas: [],
            uso: { entrada: 15_500, salida: 200, total: 15_700 },
          };
        }
        if (pasoMock === 4) {
          // Intentar pisar `viejo.txt` tras compactar debe fallar porque se olvido de `Caja.leidos`.
          return {
            texto: "",
            llamadas: [llamada("escribir_archivo", { ruta: "viejo.txt", contenido: "pisado" })],
            uso: { entrada: 1_500, salida: 50, total: 1_550 },
          };
        }
        return {
          texto: "Terminado tras compactar.",
          llamadas: [],
          uso: { entrada: 1_600, salida: 40, total: 1_640 },
        };
      };

      const control = new AbortController();
      const conversacion = new Conversacion(banco.caja, pedir, "modelo-prueba");
      const salida = await conversacion.turno("lee y edita", {
        maxPasos: 10,
        senal: control.signal,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(salida).toBe("Terminado tras compactar.");
      expect(peticiones.length).toBe(5);
      // 1. La llamada de compactacion (indice 2) reutiliza EXACTAMENTE el mismo mensajes[0] (KV-cache).
      expect(peticiones[2]![0]).toEqual(peticiones[1]![0]);
      expect(peticiones[2]!.at(-1)!.role).toBe("user");
      expect(peticiones[2]!.at(-1)!.content).toContain("COMPACTACIÓN DE CONTEXTO");
      // 2. Su trozo fue suprimido: nunca llega al usuario como texto de respuesta.
      expect(deTipo(banco.eventos, "trozo").some((t) => t.texto.includes("TROZO_OCULTO_DE_RESUMEN"))).toBe(false);
      // 3. Sus tokens (15_700) se contaron en el total del turno.
      const fin = deTipo(banco.eventos, "fin")[0]!;
      expect(fin.uso?.total).toBe(1_550 + 15_050 + 15_700 + 1_550 + 1_640);
      // 4. Paso la senal de aborto tambien a la llamada de compactacion.
      expect(senalesVistas[2]).toBe(control.signal);
      // 5. La vista tras compactar lleva el bloque verificado por la maquina y es valida.
      const vistaCompactada = peticiones[3]!;
      expect(historialRoto(vistaCompactada)).toBe("");
      expect(
        vistaCompactada.some(
          (m) => m.role === "user" && typeof m.content === "string" && m.content.includes("Estado verificado por la máquina"),
        ),
      ).toBe(true);
      // 6. `viejo.txt` se olvido de `Caja.leidos`, asi que sobrescribirlo fue rechazado.
      const resultadoEscribir = deTipo(banco.eventos, "resultado").find((r) => r.nombre === "escribir_archivo");
      expect(resultadoEscribir?.datos.fallo).toBe(true);
      // 7. El transcript completo en `estado()` y `repasar()` sigue 100 % intacto.
      const estado = conversacion.estado()!;
      expect(estado.compactacion).toBeDefined();
      expect(estado.mensajes.some((m) => m.role === "tool" && m.content.includes("viejo.txt"))).toBe(true);
      expect(repasar(estado.mensajes).filter((e) => e.tipo === "usuario").map((e) => e.texto)).toEqual(["lee y edita"]);
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });

  it("recuperacion reactiva ante 400 de vLLM: aprende la ventana, compacta, reintenta y logra cerrar", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "A".repeat(30_000));
    writeFileSync(path.join(banco.carpeta, "b.txt"), "B".repeat(30_000));

    let llamadasAlModelo = 0;
    let disparo400 = false;
    const peticiones: MensajeSaliente[][] = [];
    const pedir: Pedir = async (mensajes) => {
      peticiones.push(structuredClone(mensajes));
      llamadasAlModelo++;
      if (llamadasAlModelo === 1) return contesta("", [llamada("leer_archivo", { ruta: "a.txt" })]);
      if (llamadasAlModelo === 2) return contesta("", [llamada("leer_archivo", { ruta: "b.txt" })]);
      if (llamadasAlModelo === 3 && !disparo400) {
        disparo400 = true;
        throw new Error(
          "'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens.",
        );
      }
      if (llamadasAlModelo === 4) {
        // Llamada de compactacion disparada reactivamente.
        return contesta("## Objetivo y restricciones del usuario\nLeer a y b.\n## Estado actual y siguiente paso concreto\nCerrar.");
      }
      return contesta("Recuperado tras 400.");
    };

    const conversacion = new Conversacion(banco.caja, pedir, "vllm-model");
    const salida = await conversacion.turno("lee a y b", {
      maxPasos: 8,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBe("Recuperado tras 400.");
    expect(disparo400).toBe(true);
    // La vista reintentada (indice 4) es estrictamente mas pequena que la que dio 400 (indice 2).
    expect(tamano(peticiones[4]!)).toBeLessThan(tamano(peticiones[2]!));
    expect(historialRoto(peticiones[4]!)).toBe("");
    invariantes(conversacion);
  });

  it("ante 400 persistente o sin progreso para limpio sin entrar en bucle infinito", async () => {
    let llamadasAlModelo = 0;
    const pedir: Pedir = async () => {
      llamadasAlModelo++;
      throw new Error("This model's maximum context length is 8192 tokens.");
    };

    const conversacion = new Conversacion(banco.caja, pedir, "modelo-chico");
    const salida = await conversacion.turno("hola", {
      maxPasos: 6,
      alEvento: (e) => banco.eventos.push(e),
    });

    expect(salida).toBeNull();
    // Como compactar "hola" no achica la vista (`tamano(nuevaVista) < tamano(paraElModelo)` es falso),
    // NO reintenta la peticion principal: solo la llamada original y el intento de resumen.
    expect(llamadasAlModelo).toBe(2);
    expect(deTipo(banco.eventos, "error")).toHaveLength(1);
    invariantes(conversacion);
  });

  it("fallback resumenMecanico cuando la llamada de compactacion devuelve vacio o intenta llamar herramientas (sin ejecutarlas)", async () => {
    writeFileSync(path.join(banco.carpeta, "grande.txt"), `${"G".repeat(60)}\n`.repeat(400));
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    process.env["ESCUADRON_CONTEXTO"] = "16000";
    try {
      let llamadasAlModelo = 0;
      const peticiones: MensajeSaliente[][] = [];
      const pedir: Pedir = async (mensajes) => {
        peticiones.push(structuredClone(mensajes));
        llamadasAlModelo++;
        if (llamadasAlModelo === 1) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "grande.txt" })],
            uso: { entrada: 12_000, salida: 30, total: 12_030 },
          };
        }
        if (llamadasAlModelo === 2) {
          // El modelo intenta llamar borrar durante la compactacion: NO debe ejecutarse!
          return contesta("", [llamada("borrar", { ruta: "grande.txt" })]);
        }
        return contesta("Listo con resumen mecanico.");
      };

      const conversacion = new Conversacion(banco.caja, pedir, "m");
      const salida = await conversacion.turno("lee grande.txt", {
        maxPasos: 6,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(salida).toBe("Listo con resumen mecanico.");
      // `borrar` nunca se ejecuto: grande.txt sigue en disco!
      expect(existsSync(path.join(banco.carpeta, "grande.txt"))).toBe(true);
      expect(peticiones[2]!.some((m) => m.role === "user" && typeof m.content === "string" && m.content.includes("grande.txt"))).toBe(true);
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });

  it("ESCUADRON_SIN_COMPACTAR=1 apaga la compactacion y no intercepta el 400", async () => {
    const antes = process.env["ESCUADRON_SIN_COMPACTAR"];
    process.env["ESCUADRON_SIN_COMPACTAR"] = "1";
    try {
      let llamadasAlModelo = 0;
      const pedir: Pedir = async () => {
        llamadasAlModelo++;
        throw new Error("This model's maximum context length is 32768 tokens.");
      };
      const conversacion = new Conversacion(banco.caja, pedir, "m");
      const salida = await conversacion.turno("hola", {
        maxPasos: 4,
        alEvento: (e) => banco.eventos.push(e),
      });
      expect(salida).toBeNull();
      expect(llamadasAlModelo).toBe(1);
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_COMPACTAR"];
      else process.env["ESCUADRON_SIN_COMPACTAR"] = antes;
    }
  });

  it("no compacta proactivamente por ahorros marginales (anti-thrashing cuando system+tools ya llenan el umbral)", async () => {
    // [medido en vivo, OpenRouter z-ai/glm-5.3:free con ESCUADRON_CONTEXTO=16000]
    // Sin umbral minimo de historial/ahorro, disparaba compactacion en cada paso
    // ahorrando 92 caracteres (`9372 -> 9280`) y destruyendo el KV-cache.
    writeFileSync(path.join(banco.carpeta, "corto.txt"), "linea 1\nlinea 2\n");
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    process.env["ESCUADRON_CONTEXTO"] = "16000";
    try {
      let llamadas = 0;
      const pedir: Pedir = async () => {
        llamadas++;
        if (llamadas === 1) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "corto.txt" })],
            // Simula tools+system ya superando el umbral (6.246 tokens) con historial muy corto.
            uso: { entrada: 7_000, salida: 40, total: 7_040 },
          };
        }
        return {
          texto: "Leido sin compactar de balde.",
          llamadas: [],
          uso: { entrada: 7_050, salida: 30, total: 7_080 },
        };
      };

      const conversacion = new Conversacion(banco.caja, pedir, "m");
      const salida = await conversacion.turno("lee corto.txt", {
        maxPasos: 6,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(salida).toBe("Leido sin compactar de balde.");
      // Solo las 2 llamadas normales: ninguna llamada extra de compactacion.
      expect(llamadas).toBe(2);
      expect(deTipo(banco.eventos, "aviso").some((a) => a.texto.includes("Contexto compactado"))).toBe(false);
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });

  it("en compactacion proactiva conserva intacta la ultima tanda de herramientas no leida si cabe en la ventana", async () => {
    writeFileSync(path.join(banco.carpeta, "viejo.txt"), `${"V".repeat(60)}\n`.repeat(80));
    writeFileSync(path.join(banco.carpeta, "reciente.txt"), `DATO_CLAVE_RECIENTE\n${`${"R".repeat(60)}\n`.repeat(95)}`);
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    process.env["ESCUADRON_CONTEXTO"] = "16000";
    try {
      const peticiones: MensajeSaliente[][] = [];
      let pasoMock = 0;
      const pedir: Pedir = async (mensajes) => {
        peticiones.push(structuredClone(mensajes));
        pasoMock++;
        if (pasoMock === 1) {
          return {
            texto: "Analisis previo extenso: " + "P".repeat(8_000),
            llamadas: [llamada("leer_archivo", { ruta: "viejo.txt" })],
            uso: { entrada: 1_500, salida: 40, total: 1_540 },
          };
        }
        if (pasoMock === 2) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "reciente.txt" })],
            uso: { entrada: 14_000, salida: 40, total: 14_040 },
          };
        }
        if (pasoMock === 3) {
          // Debe ser la llamada de compactacion (no un paso normal).
          expect(mensajes.at(-1)?.content).toContain("COMPACTACIÓN DE CONTEXTO");
          return {
            texto: "## Objetivo y restricciones del usuario\nLeer.\n## Estado actual y siguiente paso concreto\nSeguir.",
            llamadas: [],
            uso: { entrada: 14_200, salida: 100, total: 14_300 },
          };
        }
        return {
          texto: "Vi DATO_CLAVE_RECIENTE.",
          llamadas: [],
          uso: { entrada: 5_000, salida: 30, total: 5_030 },
        };
      };

      const conversacion = new Conversacion(banco.caja, pedir, "m");
      const salida = await conversacion.turno("lee viejo y reciente", {
        maxPasos: 6,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(salida).toBe("Vi DATO_CLAVE_RECIENTE.");
      expect(peticiones).toHaveLength(4);
      // En la peticion posterior a compactar (indice 3), el resultado de `reciente.txt` sigue entero!
      const vistaPostCompactar = peticiones[3]!;
      expect(vistaPostCompactar.some((m) => m.role === "tool" && m.content.includes("DATO_CLAVE_RECIENTE"))).toBe(true);
      expect(historialRoto(vistaPostCompactar)).toBe("");
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });

  it("circuit-breaker proactivo: si resumir no logra ahorro suficiente, no vuelve a llamar al LLM de resumen en los pasos siguientes", async () => {
    writeFileSync(path.join(banco.carpeta, "a.txt"), "corto a\n");
    writeFileSync(path.join(banco.carpeta, "b.txt"), "corto b\n");
    writeFileSync(path.join(banco.carpeta, "c.txt"), "corto c\n");
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    process.env["ESCUADRON_CONTEXTO"] = "16000";
    try {
      let llamadasDeResumen = 0;
      let pasosNormales = 0;
      const pedir: Pedir = async (mensajes) => {
        const ultimoContenido = mensajes.at(-1)?.content;
        if (typeof ultimoContenido === "string" && ultimoContenido.includes("COMPACTACIÓN DE CONTEXTO")) {
          llamadasDeResumen++;
          // Devuelve un resumen enorme (~7k chars) que NO ahorra 2.000 chars frente a los ~7.5k compactables.
          return {
            texto: "Resumen demasiado largo: " + "S".repeat(7_000),
            llamadas: [],
            uso: { entrada: 10_000, salida: 1_500, total: 11_500 },
          };
        }
        pasosNormales++;
        if (pasosNormales === 1) {
          return {
            texto: "Analisis inicial: " + "A".repeat(7_500),
            llamadas: [llamada("leer_archivo", { ruta: "a.txt" })],
            uso: { entrada: 2_000, salida: 50, total: 2_050 },
          };
        }
        if (pasosNormales === 2) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "b.txt" })],
            uso: { entrada: 12_000, salida: 40, total: 12_040 },
          };
        }
        if (pasosNormales === 3) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "c.txt" })],
            uso: { entrada: 12_100, salida: 40, total: 12_140 },
          };
        }
        return {
          texto: "Terminado sin martillear compactacion.",
          llamadas: [],
          uso: { entrada: 12_200, salida: 30, total: 12_230 },
        };
      };

      const conversacion = new Conversacion(banco.caja, pedir, "m");
      const salida = await conversacion.turno("lee a, b y c", {
        maxPasos: 8,
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(salida).toBe("Terminado sin martillear compactacion.");
      // Intento proactivo 1 en paso 3 fue rechazado -> paso 4 (sin crecimiento >= 4k) NO vuelve a llamar al LLM de resumen!
      expect(llamadasDeResumen).toBe(1);
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });
});

describe("Pilar 1: prefijo inmutable KV-Cache y estado dinamico en el borde del turno", () => {
  it("mensajes[0] es byte a byte identico entre turnos aunque cambien modo, maxPasos, mapa, memoria y carpetas externas", async () => {
    const dirMem = mkdtempSync(path.join(tmpdir(), "escuadron-p1-mem-"));
    const externa = mkdtempSync(path.join(tmpdir(), "escuadron-p1-ext-"));
    try {
      writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ verificar: "node ok.js" }));
      writeFileSync(path.join(banco.carpeta, "ok.js"), "console.log('ok');\n");
      writeFileSync(path.join(externa, "nota.txt"), "fuera\n");

      const almacen = almacenDeMemoria(dirMem);
      const modelo = new ModeloDeMentira(
        // Turno 1 (modo plan, 6 pasos)
        contesta("Plan listo."),
        // Turno 2 (modo auto, 24 pasos): guarda memoria + lee fuera con "siempre" + crea archivo
        contesta("", [
          llamada("memoria", { accion: "guardar", id: "regla-1", categoria: "trampa", texto: "Regla de prueba." }),
          llamada("leer_archivo", { ruta: path.join(externa, "nota.txt") }),
          llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "hola\n" }),
        ]),
        contesta("", [llamada("correr", { comando: "node ok.js" })]),
        contesta("", [llamada("terminar", { resumen: "Hecho." })]),
        // Turno 3 (modo auto, 12 pasos): ya tiene nueva carpeta aprobada, nuevo archivo y memoria modificada
        contesta("Todo al dia."),
      );

      const conversacion = new Conversacion(banco.caja, modelo.pedir, "modelo-fijo", null, null, almacen);
      await conversacion.turno("planifica", {
        maxPasos: 6,
        soloPlan: true,
        permiso: async () => "siempre",
        alEvento: (e) => banco.eventos.push(e),
      });
      await conversacion.turno("implementa", {
        maxPasos: 24,
        soloPlan: false,
        permiso: async () => "siempre",
        alEvento: (e) => banco.eventos.push(e),
      });
      await conversacion.turno("confirma", {
        maxPasos: 12,
        soloPlan: false,
        permiso: async () => "siempre",
        alEvento: (e) => banco.eventos.push(e),
      });

      expect(modelo.vistos.length).toBe(5);
      const sys0 = modelo.vistos[0]![0]!.content;
      for (let i = 1; i < modelo.vistos.length; i++) {
        expect(modelo.vistos[i]![0]!.content).toBe(sys0);
      }

      // Redaccion alineada de `plan` y `reglas.verificar` invariante en mensajes[0].
      expect(sys0).not.toContain("MENOS `plan`: mantener el plan al dia es gratis");
      expect(sys0).toContain("Un `plan` util no consume presupuesto de pasos");
      expect(sys0).toContain("fuera del modo plan");
      expect(sys0).toContain("node ok.js");
      expect(sys0).not.toContain(externa);

      // Turno 1 lleva modo Plan + 6 pasos; Turno 2 lleva modo Auto + 24 pasos; Turno 3 anuncia la carpeta aprobada y el delta del mapa.
      expect(modelo.vistos[0]!.at(-1)!.content).toContain("MODO PLAN");
      expect(modelo.vistos[0]!.at(-1)!.content).toContain("6 pasos");
      expect(modelo.vistos[1]!.at(-1)!.content).toContain("24 pasos");
      const ultimoUser = modelo.vistos[4]!.at(-1)!.content;
      expect(ultimoUser).toContain("12 pasos");
      expect(ultimoUser).toContain(realpathSync(externa));
      expect(ultimoUser).toContain("nuevo.txt");

      // La carpeta aprobada NO se mete en el resultado `tool` (no contamina pantalla/filas).
      const resultadosLeer = deTipo(banco.eventos, "resultado").filter((r) => r.nombre === "leer_archivo");
      expect(resultadosLeer[0]?.texto).not.toContain("sin preguntar");

      // `repasar` oculta todo el bloque de turno/mapa/carpetas y enseña solo lo que escribio la persona.
      const escritos = repasar(conversacion.estado()!.mensajes)
        .filter((e) => e.tipo === "usuario")
        .map((e) => e.texto);
      expect(escritos).toEqual(["planifica", "implementa", "confirma"]);
      invariantes(conversacion);
    } finally {
      rmSync(dirMem, { recursive: true, force: true });
      rmSync(externa, { recursive: true, force: true });
    }
  });

  it("refresca memoriaProyecto en mensajes[0] solo al compactar para que no resuciten notas borradas", async () => {
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    const dirMem = mkdtempSync(path.join(tmpdir(), "escuadron-p1-memcomp-"));
    try {
      process.env["ESCUADRON_CONTEXTO"] = "16000";
      writeFileSync(path.join(banco.carpeta, "grande.txt"), `${"L".repeat(60)}\n`.repeat(120));
      writeFileSync(path.join(banco.carpeta, "corto.txt"), "ok\n");
      const almacen = almacenDeMemoria(dirMem);
      almacen.guardar(banco.carpeta, { id: "vieja", categoria: "trampa", texto: "Nota vieja a borrar." });

      let pasoMock = 0;
      const sistemas: string[] = [];
      const pedir: Pedir = async (mensajes) => {
        sistemas.push(String(mensajes[0]?.content ?? ""));
        pasoMock++;
        if (pasoMock === 1) {
          return {
            texto: "Analisis largo del paso 1: " + "A".repeat(7_000),
            llamadas: [
              llamada("memoria", { accion: "borrar", id: "vieja" }),
              llamada("leer_archivo", { ruta: "grande.txt" }),
            ],
            uso: { entrada: 1_500, salida: 50, total: 1_550 },
          };
        }
        if (pasoMock === 2) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "corto.txt" })],
            uso: { entrada: 15_000, salida: 40, total: 15_040 },
          };
        }
        if (pasoMock === 3) {
          // Llamada de compactacion: aun reutiliza el mensajes[0] cacheado antes de compactar!
          return {
            texto: "## Objetivo y restricciones del usuario\nBorrar nota.\n## Estado actual y siguiente paso concreto\nCerrar.",
            llamadas: [],
            uso: { entrada: 15_200, salida: 100, total: 15_300 },
          };
        }
        return { texto: "Listo tras compactar.", llamadas: [], uso: { entrada: 1_500, salida: 30, total: 1_530 } };
      };

      const conversacion = new Conversacion(banco.caja, pedir, "modelo-m", null, null, almacen);
      await conversacion.turno("borra la nota vieja", { maxPasos: 8, alEvento: (e) => banco.eventos.push(e) });

      expect(sistemas.length).toBe(4);
      // Antes de compactar (pasos 0, 1 y la llamada de compactacion 2): mensajes[0] sigue cacheado con la nota inicial.
      expect(sistemas[0]).toContain("Nota vieja a borrar.");
      expect(sistemas[1]).toBe(sistemas[0]);
      expect(sistemas[2]).toBe(sistemas[0]);
      // Despues de compactar (paso 3): mensajes[0] se refresco y la nota borrada ya no resucita!
      expect(sistemas[3]).not.toContain("Nota vieja a borrar.");
      invariantes(conversacion);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
      rmSync(dirMem, { recursive: true, force: true });
    }
  });

  it("al compactar en modo Plan y seguir o retomar en modo Auto, la vista proyecta el modo y presupuesto vigentes sin congelarlos en resumen", async () => {
    const envAntes = process.env["ESCUADRON_CONTEXTO"];
    try {
      process.env["ESCUADRON_CONTEXTO"] = "16000";
      writeFileSync(path.join(banco.carpeta, "a.txt"), `${"A".repeat(60)}\n`.repeat(120));
      writeFileSync(path.join(banco.carpeta, "b.txt"), "corto\n");

      let pasoMock = 0;
      const vistas: MensajeSaliente[][] = [];
      const pedir: Pedir = async (mensajes) => {
        vistas.push(structuredClone(mensajes));
        pasoMock++;
        if (pasoMock === 1) {
          return {
            texto: "Estudio inicial largo: " + "P".repeat(7_000),
            llamadas: [llamada("leer_archivo", { ruta: "a.txt" })],
            uso: { entrada: 1_500, salida: 40, total: 1_540 },
          };
        }
        if (pasoMock === 2) {
          return {
            texto: "",
            llamadas: [llamada("leer_archivo", { ruta: "b.txt" })],
            uso: { entrada: 15_000, salida: 40, total: 15_040 },
          };
        }
        if (pasoMock === 3) {
          // Llamada de compactacion durante Turno 1 (modo Plan, 6 pasos).
          return {
            texto: "## Objetivo y restricciones del usuario\nPlanificar.\n## Estado actual y siguiente paso concreto\nCerrar plan.",
            llamadas: [],
            uso: { entrada: 15_200, salida: 100, total: 15_300 },
          };
        }
        return { texto: "Hecho.", llamadas: [], uso: { entrada: 1_500, salida: 30, total: 1_530 } };
      };

      const conversacion = new Conversacion(banco.caja, pedir, "modelo-m");
      await conversacion.turno("haz plan", { maxPasos: 6, soloPlan: true, alEvento: (e) => banco.eventos.push(e) });

      const estado = conversacion.estado()!;
      expect(estado.compactacion).toBeDefined();
      expect(estado.compactacion!.resumen).not.toContain("6 pasos");
      expect(estado.compactacion!.resumen).not.toContain("MODO PLAN");

      // Retomar en modo Auto con 24 pasos: la vista proyectada lleva Auto y 24 pasos, no Plan ni 6.
      const otra = new Conversacion(banco.caja, pedir, "modelo-m");
      otra.retomar(idaYVuelta({ version: 1, id: "20261225-000000-0001", carpeta: banco.carpeta, creado: "", actualizado: "", titulo: "", estado }).estado);
      await otra.turno("ahora ejecuta", { maxPasos: 24, soloPlan: false, alEvento: (e) => banco.eventos.push(e) });

      const vistaRetomada = vistas.at(-1)!;
      expect(vistaRetomada[1]!.content).toContain("Auto");
      expect(vistaRetomada[1]!.content).toContain("24 pasos");
      expect(vistaRetomada[1]!.content).not.toContain("6 pasos");
      invariantes(otra);
    } finally {
      if (envAntes === undefined) delete process.env["ESCUADRON_CONTEXTO"];
      else process.env["ESCUADRON_CONTEXTO"] = envAntes;
    }
  });

  it("cuando `podar` (compactar: false) elimina el Turno 1, el turno siguiente re-ancla el mapa del proyecto", async () => {
    writeFileSync(path.join(banco.carpeta, "ancla.ts"), "export const x = 1;\n");
    const uno = `uno ${"x".repeat(Math.round(LIMITE_HISTORIAL * 0.62))}`;
    const dos = "dos";
    const tres = `tres ${"z".repeat(Math.round(LIMITE_HISTORIAL * 0.42))}`;
    const modelo = new ModeloDeMentira(contesta("1"), contesta("2"), contesta("3"), contesta("4"));
    const conversacion = banco.conversacion(modelo);

    await conversacion.turno(uno, { maxPasos: 8, compactar: false, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno(dos, { maxPasos: 8, compactar: false, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno(tres, { maxPasos: 8, compactar: false, alEvento: (e) => banco.eventos.push(e) });
    await conversacion.turno("cuatro", { maxPasos: 8, compactar: false, alEvento: (e) => banco.eventos.push(e) });

    // Turno 3 podo el Turno 1 -> Turno 4 re-ancla el mapa del proyecto con ancla.ts!
    const user4 = modelo.vistos[3]!.at(-1)!.content;
    expect(user4).toContain("MAPA DEL PROYECTO");
    expect(user4).toContain("ancla.ts");
    invariantes(conversacion);
  });
});
