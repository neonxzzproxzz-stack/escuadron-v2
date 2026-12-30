/**
 * Pruebas unitarias directas de los 4 modulos extraidos de `src/bucle.ts`:
 * `sistema.ts`, `cierre.ts`, `puertas.ts` y `contexto.ts`.
 *
 * Prueban sus invariantes sin tener que montar una `Conversacion` completa:
 * orden estricto de `cambio` en el turno, frenos compartidos de cierre, orden
 * inmutable `argsRotos -> soloPlan -> deny -> permiso -> punto` y compactacion
 * de contexto aislada.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  avisosDeCierre,
  crearEstadoDeCierre,
  evaluarFrenoDeCierre,
  registrarEfectoDeVerificacion,
  resumenDeTerminar,
  resumenYaEnsenadoAlCerrar,
} from "../src/bucle/cierre.js";
import { compactarContexto, encogerActivo } from "../src/bucle/contexto.js";
import type { EstadoDeContexto, Pedir } from "../src/bucle/contexto.js";
import {
  PISTA_ARGS_CORTADOS,
  comprobarPuertas,
  comprobarPuertasPrevias,
} from "../src/bucle/puertas.js";
import {
  INICIO_DEL_CAMBIO,
  construirNotasDelTurno,
  construirSistemaDinamico,
  construirSistemaInmutable,
} from "../src/bucle/sistema.js";
import { Caja } from "../src/caja.js";
import type { Evento } from "../src/eventos.js";
import type { Mensaje } from "../src/historial.js";
import { mensajeDe } from "../src/marcas.js";
import type { MensajeDelHistorial } from "../src/marcas.js";
import { leerReglas } from "../src/permisos.js";
import type { RedDeSeguridad } from "../src/puntos.js";
import { bien, fallido, mensajeDeResultado } from "../src/resultado.js";
import { Contador } from "../src/uso.js";

const temporales: string[] = [];
function carpetaTemp(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "escuadron-bucle-mod-"));
  temporales.push(dir);
  return dir;
}

afterEach(() => {
  while (temporales.length) {
    const dir = temporales.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("bucle/sistema.ts", () => {
  it("construirNotasDelTurno mantiene `cambio` primero y anuncia carpetas externas una sola vez", () => {
    const anunciadas = new Set<string>();
    const base = {
      dinamico: false,
      raiz: "/proyecto",
      maxPasos: 12,
      enModoPlan: true,
      carpetasDelTurno: ["/externa"],
      carpetasAnunciadas: anunciadas,
      mapaLeido: null,
      huellaMapa: null,
      modelo: "modelo-b",
      ultimoQueContesto: "modelo-a",
      ultimoModo: false,
      deshecho: { antesDe: "hola", rutas: ["a.ts"], hayMas: false },
      corte: { como: "usuario" as const, turno: { modelo: "modelo-a", pudoTocar: false } },
      juntado: false,
    };

    const primera = construirNotasDelTurno(base);
    expect(primera.cambio.startsWith(INICIO_DEL_CAMBIO)).toBe(true);
    expect(primera.notas[0]?.texto).toBe(primera.cambio);
    expect(primera.notas.map((n) => n.texto).join("")).toContain("/externa");

    const segunda = construirNotasDelTurno({ ...base, ultimoQueContesto: "modelo-b", ultimoModo: true, deshecho: null, corte: null });
    expect(segunda.cambio).toBe("");
    expect(segunda.notas.map((n) => n.texto).join("")).not.toContain("/externa");
  });

  it("construirSistemaInmutable omite estado dinamico (maxPasos, soloPlan, mapa y carpetas permitidas)", () => {
    const comun = {
      modelo: "m1",
      conPermiso: true,
      raiz: "/proyecto",
      carpetasPermitidas: ["/extra"],
      reglas: { deny: [], ignorado: [], verificar: "npm test" },
      oficio: "",
      memoriaProyecto: "",
      notas: "",
    };
    const inmutable = construirSistemaInmutable(comun);
    const dinamico = construirSistemaDinamico({ ...comun, maxPasos: 17, soloPlan: true, mapa: "\n\nMAPA-DEMO" });

    expect(inmutable).not.toContain("17 pasos");
    expect(inmutable).not.toContain("ESTAS EN MODO PLAN");
    expect(inmutable).not.toContain("/extra");
    expect(inmutable).not.toContain("MAPA-DEMO");

    expect(dinamico).toContain("17 pasos");
    expect(dinamico).toContain("ESTAS EN MODO PLAN");
    expect(dinamico).toContain("/extra");
    expect(dinamico).toContain("MAPA-DEMO");
  });
});

describe("bucle/cierre.ts", () => {
  it("evaluarFrenoDeCierre comparte prioridad de frenos y solo rebota una vez por motivo", async () => {
    const estado = crearEstadoDeCierre("npm test");
    estado.pendientesDelPlan = ["correr pruebas"];
    registrarEfectoDeVerificacion(estado, "escribir_archivo", { ruta: "app.ts" }, bien("ok").datos);

    // En cierre por texto, el plan pendiente va primero.
    const porPlan = await evaluarFrenoDeCierre(estado, {
      via: "texto",
      paso: 1,
      maxPasos: 10,
      basuraNueva: () => ["debug.log"],
    });
    expect(porPlan).toContain("correr pruebas");

    // En `terminar`, el plan pendiente no frena; frena `verificarProyecto` una sola vez.
    const porProyecto = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 1,
      maxPasos: 10,
      basuraNueva: () => ["debug.log"],
    });
    expect(porProyecto).toContain("npm test");

    // A la segunda llamada, `verificarProyecto` y `sinVerificar` ya se gastaron; cae en basura git.
    const porBasura = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 2,
      maxPasos: 10,
      basuraNueva: () => ["debug.log"],
    });
    expect(porBasura).toContain("debug.log");

    // A la tercera, todos los frenos ya rebotaron una vez: deja cerrar y emite avisos.
    const libre = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 3,
      maxPasos: 10,
      basuraNueva: () => ["debug.log"],
    });
    expect(libre).toBeNull();

    const avisos = avisosDeCierre(estado, () => ["debug.log"]);
    expect(avisos).toHaveLength(3);
  });

  it("evaluarFrenoDeCierre no frena por verificacion cuando queda menos de 2 pasos", async () => {
    const estado = crearEstadoDeCierre(null);
    registrarEfectoDeVerificacion(estado, "escribir_archivo", { ruta: "app.js" }, bien("ok").datos);
    let llamoVision = false;
    const freno = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 9,
      maxPasos: 10,
      basuraNueva: () => ["tmp.log"],
      erroresDeVision: async () => {
        llamoVision = true;
        return [{ archivo: "app.js", linea: 1, codigo: "TS1005", texto: "falta" }];
      },
    });
    expect(freno).toBeNull();
    expect(llamoVision).toBe(false);
  });

  it("evaluarFrenoDeCierre rebota una vez con errores nuevos de Vision (Capa A), emite aviso si persisten y limpia aviso si se arreglan", async () => {
    const estado = crearEstadoDeCierre(null);
    const errorEjemplo = { archivo: "src/b.ts", linea: 12, codigo: "TS2345", texto: "Argument of type 'string'" };

    // 1. Rebota una vez con formato `archivo:linea codigo: mensaje`.
    const rebote = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 2,
      maxPasos: 10,
      basuraNueva: () => [],
      erroresDeVision: async () => [errorEjemplo],
    });
    expect(rebote).toContain("src/b.ts:12 TS2345: Argument of type 'string'");

    // 2. Si persisten en el segundo intento, deja cerrar y `avisosDeCierre` avisa a la persona.
    const segundo = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 3,
      maxPasos: 10,
      basuraNueva: () => [],
      erroresDeVision: async () => [errorEjemplo],
    });
    expect(segundo).toBeNull();
    expect(avisosDeCierre(estado, () => []).some((a) => a.includes("src/b.ts:12 TS2345"))).toBe(true);

    // 3. Si se arreglaron antes de cerrar, no emite aviso.
    const arreglado = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 4,
      maxPasos: 10,
      basuraNueva: () => [],
      erroresDeVision: async () => [],
    });
    expect(arreglado).toBeNull();
    expect(avisosDeCierre(estado, () => [])).toEqual([]);
  });

  it("evaluarFrenoDeCierre corta limpio si erroresDeVision devuelve null (AbortSignal) sin gastar el freno ni correr basuraNueva", async () => {
    const estado = crearEstadoDeCierre(null);
    let llamoBasura = false;
    const res = await evaluarFrenoDeCierre(estado, {
      via: "terminar",
      paso: 2,
      maxPasos: 10,
      basuraNueva: () => {
        llamoBasura = true;
        return ["debug.tmp"];
      },
      erroresDeVision: async () => null,
    });
    expect(res).toBeNull();
    expect(llamoBasura).toBe(false);
    expect(estado.frenadoPorVision).toBe(false);
  });

  it("resumenDeTerminar y resumenYaEnsenadoAlCerrar manejan vacio, espacios y duplicado", () => {
    expect(resumenDeTerminar({})).toBe("");
    expect(resumenDeTerminar({ resumen: "   " })).toBe("");
    expect(resumenDeTerminar({ resumen: "Hecho." })).toBe("Hecho.");
    expect(resumenYaEnsenadoAlCerrar("", null)).toBe(true);
    expect(resumenYaEnsenadoAlCerrar("  ", "Otra cosa")).toBe(true);
    expect(resumenYaEnsenadoAlCerrar("Hecho.", "  Hecho.  ")).toBe(true);
    expect(resumenYaEnsenadoAlCerrar("Hecho.", "Paso previo.")).toBe(false);
  });

  it("reutiliza la lectura de basuraNueva entre evaluarFrenoDeCierre y avisosDeCierre sin doble git status (Hallazgo #12)", async () => {
    const estado = crearEstadoDeCierre(null);
    let llamadas = 0;
    let archivosBasura: string[] = [];
    const basuraNueva = (): string[] => {
      llamadas++;
      return archivosBasura;
    };

    // 1. Cierre limpio: evaluarFrenoDeCierre consulta una vez y avisosDeCierre reutiliza el resultado.
    expect(await evaluarFrenoDeCierre(estado, { via: "terminar", paso: 1, maxPasos: 10, basuraNueva })).toBeNull();
    expect(avisosDeCierre(estado, basuraNueva)).toEqual([]);
    expect(llamadas).toBe(1);

    // 2. Con basura: frena una vez (1 llamada), borra la basura (invalida cache) y al cerrar vuelve a leer una sola vez.
    const estado2 = crearEstadoDeCierre(null);
    llamadas = 0;
    archivosBasura = ["debug.tmp"];
    const freno = await evaluarFrenoDeCierre(estado2, { via: "terminar", paso: 1, maxPasos: 10, basuraNueva });
    expect(freno).toContain("debug.tmp");
    expect(llamadas).toBe(1);

    // Sin mutaciones entre medias, cerrar a la segunda reutiliza la misma lectura (0 llamadas extra).
    expect(await evaluarFrenoDeCierre(estado2, { via: "terminar", paso: 2, maxPasos: 10, basuraNueva })).toBeNull();
    expect(avisosDeCierre(estado2, basuraNueva)).toHaveLength(1);
    expect(llamadas).toBe(1);

    // Si borra el temporal tras el freno, registrarEfectoDeVerificacion invalida la foto y avisosDeCierre ve limpio.
    archivosBasura = [];
    registrarEfectoDeVerificacion(estado2, "borrar", { ruta: "debug.tmp" }, bien("ok").datos);
    expect(avisosDeCierre(estado2, basuraNueva)).toEqual([]);
    expect(llamadas).toBe(2);
  });
});

describe("bucle/puertas.ts", () => {
  it("comprobarPuertasPrevias impone el orden estricto argsRotos -> soloPlan -> deny", () => {
    const dir = carpetaTemp();
    writeFileSync(path.join(dir, "escuadron.json"), JSON.stringify({ permisos: { deny: ["escribir_archivo(secreto.txt)"] } }));
    const reglas = leerReglas(dir);

    // 1. JSON roto gana a modo plan y a deny.
    const rota = comprobarPuertasPrevias({
      nombre: "escribir_archivo",
      argsRotos: "Unexpected end of JSON",
      soloPlan: true,
      reglas,
      crudos: { ruta: "secreto.txt" },
    });
    expect(rota.accion).toBe("negar");
    if (rota.accion === "negar") expect(rota.pistaEspecial).toBe(PISTA_ARGS_CORTADOS);

    // 2. Modo plan gana a deny.
    const plan = comprobarPuertasPrevias({
      nombre: "escribir_archivo",
      argsRotos: "",
      soloPlan: true,
      reglas,
      crudos: { ruta: "secreto.txt" },
    });
    expect(plan.accion).toBe("negar");
    if (plan.accion === "negar") expect(plan.motivo).toContain("MODO PLAN");

    // 3. Fuera de modo plan, deny bloquea.
    const deny = comprobarPuertasPrevias({
      nombre: "escribir_archivo",
      argsRotos: "",
      soloPlan: false,
      reglas,
      crudos: { ruta: "secreto.txt" },
    });
    expect(deny.accion).toBe("negar");
    if (deny.accion === "negar") expect(deny.motivo).toContain("prohibido");
  });

  it("comprobarPuertas no crea punto de retorno si deny o permiso niegan, y si lo crea al aprobar", async () => {
    const dir = carpetaTemp();
    writeFileSync(path.join(dir, "a.txt"), "hola\n");
    writeFileSync(path.join(dir, "escuadron.json"), JSON.stringify({ permisos: { deny: ["borrar(prohibido.txt)"] } }));
    const caja = new Caja(dir);
    const reglas = leerReglas(dir);

    let puntosCreados = 0;
    const red = {
      disponible: true,
      motivo: null,
      motivoAlVolver: null,
      crear: () => {
        puntosCreados++;
        return "0123456789abcdef0123456789abcdef01234567";
      },
      cambiosDesde: () => ({ archivos: 0, anadidas: 0, quitadas: 0, rutas: [], porArchivo: [] }),
      volverA: () => null,
    } as unknown as RedDeSeguridad;

    const eventos: Evento[] = [];
    const puntosPropios = new Map<string, { mensaje: number; antesDe: string }>();
    const estadoPunto = { punto: null as string | null, puntoIntentado: false };

    // Deny: no pregunta permiso ni crea punto.
    let pregunto = 0;
    const resDeny = await comprobarPuertas({
      caja,
      nombre: "borrar",
      argsRotos: "",
      soloPlan: false,
      reglas,
      crudos: { ruta: "prohibido.txt" },
      permiso: async () => {
        pregunto++;
        return true;
      },
      red,
      estadoPunto,
      etiquetaPunto: "antes de: borrar",
      textoUsuario: "borra",
      mensajeDelTurno: 0,
      puntosPropios,
      alEvento: (e) => eventos.push(e),
    });
    expect(resDeny.accion).toBe("negar");
    expect(pregunto).toBe(0);
    expect(puntosCreados).toBe(0);

    // Permiso denegado: no crea punto.
    const resNo = await comprobarPuertas({
      caja,
      nombre: "borrar",
      argsRotos: "",
      soloPlan: false,
      reglas,
      crudos: { ruta: "a.txt" },
      permiso: async () => false,
      red,
      estadoPunto,
      etiquetaPunto: "antes de: borrar",
      textoUsuario: "borra",
      mensajeDelTurno: 0,
      puntosPropios,
      alEvento: (e) => eventos.push(e),
    });
    expect(resNo.accion).toBe("negar");
    expect(puntosCreados).toBe(0);

    // Permiso aprobado: pasa y crea punto una vez.
    const resSi = await comprobarPuertas({
      caja,
      nombre: "borrar",
      argsRotos: "",
      soloPlan: false,
      reglas,
      crudos: { ruta: "a.txt" },
      permiso: async () => true,
      red,
      estadoPunto,
      etiquetaPunto: "antes de: borrar",
      textoUsuario: "borra",
      mensajeDelTurno: 0,
      puntosPropios,
      alEvento: (e) => eventos.push(e),
    });
    expect(resSi.accion).toBe("pasa");
    expect(puntosCreados).toBe(1);
    expect(eventos.some((e) => e.tipo === "punto")).toBe(true);
    caja.cerrarVision();
  });
});

describe("bucle/contexto.ts", () => {
  it("encogerActivo solo encoge desde `compactacion.desde` y deja intacto el historial anterior", () => {
    const grande = "x".repeat(25_000);
    const herramientaVieja = mensajeDeResultado("c1", bien(grande));
    const herramientaActiva = mensajeDeResultado("c2", bien(grande));
    const mensajes: MensajeDelHistorial[] = [
      { role: "system", content: "sistema" },
      mensajeDe({ de: "persona", texto: "turno 1" }),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"a.txt"}' } }],
      },
      herramientaVieja,
      mensajeDe({ de: "persona", texto: "turno 2" }),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c2", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"b.txt"}' } }],
      },
      herramientaActiva,
      { role: "assistant", content: "paso 1" },
      mensajeDe({ de: "persona", texto: "sigue 1" }),
      { role: "assistant", content: "paso 2" },
      mensajeDe({ de: "persona", texto: "sigue 2" }),
      { role: "assistant", content: "paso 3" },
      mensajeDe({ de: "persona", texto: "sigue 3" }),
      { role: "assistant", content: "paso 4" },
    ];
    const estado: Pick<EstadoDeContexto, "compactacion" | "contextoDescubierto" | "ultimoUsoEntrada"> = {
      compactacion: { desde: 4, resumen: "resumen breve" },
      contextoDescubierto: 8_000,
      ultimoUsoEntrada: null,
    };

    encogerActivo(mensajes, estado);
    // El mensaje previo a `compactacion.desde` permanece intacto para `repasar`.
    expect(herramientaVieja.content).toBe(grande);
    expect(herramientaActiva.content.length).toBeLessThan(grande.length);
  });

  it("compactarContexto funciona sin Conversacion, cae a resumenMecanico si el resumen falla y limpia leidos fuera de cola", async () => {
    const dir = carpetaTemp();
    writeFileSync(path.join(dir, "viejo.ts"), "export const a = 1;\n");
    writeFileSync(path.join(dir, "nuevo.ts"), "export const b = 2;\n");
    const caja = new Caja(dir);
    caja.leerArchivo("viejo.ts");
    caja.leerArchivo("nuevo.ts");

    const cuerpo = "linea de salida muy larga ".repeat(800);
    const mensajes: MensajeDelHistorial[] = [
      { role: "system", content: "sistema" },
      mensajeDe({ de: "persona", texto: "analiza todo" }),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"viejo.ts"}' } }],
      },
      mensajeDeResultado("c1", bien(cuerpo)),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c2", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"nuevo.ts"}' } }],
      },
      mensajeDeResultado("c2", bien("corto")),
    ];

    const estado: EstadoDeContexto = {
      compactacion: null,
      ultimoUsoEntrada: null,
      contextoDescubierto: 16_000,
      rechazosProactivos: 0,
      charsAlRechazarProactivo: null,
    };
    const pedirFallaResumen: Pedir = async () => ({
      texto: "",
      llamadas: [{ id: "x", type: "function", function: { name: "listar", arguments: "{}" } }],
    });
    const eventos: Evento[] = [];
    let aceptada = 0;

    const ok = await compactarContexto({
      mensajes,
      caja,
      pedir: pedirFallaResumen,
      contador: new Contador(),
      estado,
      estadoEfimero: { soloPlan: false, maxPasos: 12 },
      textoUsuario: "analiza todo",
      pasoActual: 3,
      vistaActual: mensajes as Mensaje[],
      forzado: true,
      conPermiso: false,
      planActualLineas: ["[hecho] leer viejo.ts"],
      sinVerificar: [],
      ultimaFallida: null,
      alEvento: (e) => eventos.push(e),
      onAceptada: () => {
        aceptada++;
      },
    });

    expect(ok).toBe(true);
    expect(aceptada).toBe(1);
    expect(estado.compactacion).not.toBeNull();
    expect(estado.compactacion?.resumen).toContain("leer viejo.ts");
    expect(eventos.some((e) => e.tipo === "aviso" && e.texto.includes("Contexto compactado"))).toBe(true);
    // `viejo.ts` quedo fuera de la cola y se olvida de `caja.leidos`.
    expect([...caja.leidos.keys()].some((k) => k.endsWith("viejo.ts"))).toBe(false);
    caja.cerrarVision();
  });

  it("compactarContexto activa el circuit-breaker proactivo cuando el resumen no ahorra lo suficiente", async () => {
    const dir = carpetaTemp();
    const caja = new Caja(dir);
    const mensajes: MensajeDelHistorial[] = [
      { role: "system", content: "sistema" },
      mensajeDe({ de: "persona", texto: "hola" }),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"a.ts"}' } }],
      },
      mensajeDeResultado("c1", fallido("e".repeat(9_000))),
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c2", type: "function", function: { name: "leer_archivo", arguments: '{"ruta":"b.ts"}' } }],
      },
      mensajeDeResultado("c2", bien("ok")),
    ];

    const estado: EstadoDeContexto = {
      compactacion: null,
      ultimoUsoEntrada: null,
      contextoDescubierto: 20_000,
      rechazosProactivos: 0,
      charsAlRechazarProactivo: null,
    };
    let llamadasResumen = 0;
    const pedirResumenEnorme: Pedir = async () => {
      llamadasResumen++;
      return { texto: "R".repeat(12_000), llamadas: [] };
    };

    const entrada = {
      mensajes,
      caja,
      pedir: pedirResumenEnorme,
      contador: new Contador(),
      estado,
      estadoEfimero: { soloPlan: false, maxPasos: 12 },
      textoUsuario: "hola",
      pasoActual: 3,
      vistaActual: mensajes as Mensaje[],
      forzado: false,
      conPermiso: false,
      planActualLineas: [],
      sinVerificar: [],
      ultimaFallida: null,
      alEvento: () => {},
    };

    expect(await compactarContexto(entrada)).toBe(false);
    expect(llamadasResumen).toBe(1);
    expect(estado.rechazosProactivos).toBe(1);
    // Segunda llamada sin crecimiento suficiente: el circuit-breaker corta sin volver a llamar a `pedir`.
    expect(await compactarContexto(entrada)).toBe(false);
    expect(llamadasResumen).toBe(1);
    caja.cerrarVision();
  });
});
