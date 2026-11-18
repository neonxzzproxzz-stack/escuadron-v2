/**
 * Los mensajes del SDK de Claude Code, dichos como los `Evento` de escuadron: la
 * ventana pinta una conversacion de Claude Code con lo mismo que pinta una suya,
 * sin saber quien habla (plan de la sesion de Claude Code, 16-11, Tarea 1).
 *
 * Es lo UNICO que conoce la forma de esos mensajes. Si una version del SDK la
 * cambia, se cambia aqui, y las grabaciones de `sonda-claude.mjs`
 * (`pruebas/claude/grabaciones/`, 0.3.326) son su prueba: lo que dice cada regla
 * de abajo se vio llegar, no se leyo en la documentacion. Se lee con zod y manga
 * ancha: lo que no se reconoce se cuenta (`desconocidos`) y no rompe, y lo que
 * falta no se pinta como un cero.
 *
 * Puro: no habla con Claude Code ni con nadie. Lo usara el motor (Tarea 3).
 */

import path from "node:path";

import { z } from "zod";

import { TOPE_LARGO_DE_LINEA, TOPE_LINEAS_ENSENADAS, diferencia } from "../diferencia.js";
import { descripcionDeComando } from "../eventos.js";
import type { CambioDeArchivo, Evento, LineaDeCambio, UsoDelTurno } from "../eventos.js";
import { usoDelPlan } from "../piloto/claude.js";
import type { UsoDelPlan } from "../piloto/claude.js";
import { resultado } from "../resultado.js";
import { Contador, describir } from "../uso.js";

/** Las herramientas de Claude Code que tienen nombre en escuadron: la ventana las conjuga como las suyas. */
export const NOMBRES: Readonly<Record<string, string>> = {
  Bash: "correr",
  Read: "leer_archivo",
  Write: "escribir_archivo",
  Edit: "editar_archivo",
  Grep: "buscar",
  Glob: "listar",
};

/** Las que solo miran: un turno que solo uso estas acaba en `charla`, no en `fin`. */
export const SOLO_MIRAN: ReadonlySet<string> = new Set(["Read", "Grep", "Glob", "TodoWrite"]);

/** Lo que se ensena de un resultado, en caracteres: como el de `correr`. Un `Read` de 5.000 lineas no llena la ventana. */
export const TOPE_DE_RESULTADO = 6_000;

/** Desde cuanto uso de cada ventana del plan se avisa, como los topes del piloto (`--tope-5h`, `--tope-semana`). */
export const TOPE_5H = 0.8;
export const TOPE_SEMANA = 0.92;

/** Las que escriben un archivo: lo que tocan va a `tocados`. */
const ESCRIBEN: ReadonlySet<string> = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);

/** Las palabras de cada `result` de error (plan, Tarea 1). Otro subtipo sale tal cual. */
const ERRORES: Readonly<Record<string, string>> = {
  error_max_turns: "Claude Code agotó sus turnos.",
  error_max_budget_usd: "Claude Code llegó a su tope de gasto.",
  error_during_execution: "Claude Code falló a mitad del turno.",
};

// ── la forma de los mensajes, con manga ancha ───────────────────────────────

/** Un campo que, si viene roto, cuenta como que no vino: no tumba el mensaje entero. */
const talVez = <T extends z.ZodType>(esquema: T) => esquema.optional().catch(undefined);

const Init = z.object({
  type: z.literal("system"),
  subtype: z.literal("init"),
  session_id: talVez(z.string()),
  model: talVez(z.string()),
});

const Bloque = z.object({
  type: z.string(),
  text: talVez(z.string()),
  thinking: talVez(z.string()),
  id: talVez(z.string()),
  name: talVez(z.string()),
  input: talVez(z.record(z.string(), z.unknown())),
  tool_use_id: talVez(z.string()),
  content: z.unknown().optional(),
  is_error: talVez(z.boolean()),
});
type Bloque = z.infer<typeof Bloque>;

/**
 * [visto en `env.jsonl`] Cada bloque de una respuesta llega como su propio
 * `assistant`, con el mismo `message.id`: el razonamiento en uno y el texto en otro.
 */
const Asistente = z.object({
  type: z.literal("assistant"),
  parent_tool_use_id: talVez(z.string().nullable()),
  message: z.object({ id: talVez(z.string()), content: z.array(Bloque) }),
});

const Usuario = z.object({
  type: z.literal("user"),
  parent_tool_use_id: talVez(z.string().nullable()),
  message: z.object({ content: z.union([z.string(), z.array(Bloque)]) }),
  tool_use_result: z.unknown().optional(),
});

const Final = z.object({
  type: z.literal("result"),
  subtype: z.string(),
  is_error: talVez(z.boolean()),
  result: talVez(z.string()),
  session_id: talVez(z.string()),
  total_cost_usd: talVez(z.number()),
  num_turns: talVez(z.number()),
  usage: talVez(z.object({
    input_tokens: talVez(z.number()),
    output_tokens: talVez(z.number()),
    cache_read_input_tokens: talVez(z.number()),
    cache_creation_input_tokens: talVez(z.number()),
    output_tokens_details: talVez(z.object({ thinking_tokens: talVez(z.number()) })),
  })),
});
type Final = z.infer<typeof Final>;

/**
 * [visto en `editar.jsonl`] Lo que dice de si un `Edit`: `structuredPatch` con sus
 * trozos (`oldStart`, `oldLines`, `newStart`, `newLines`, `lines` con `-`, `+` o
 * espacio delante). El `Write` que crea trae `type: "create"`, el parche vacio y
 * lo escrito entero en `content`.
 */
const Trozo = z.object({
  oldStart: z.number(),
  newStart: z.number(),
  lines: z.array(z.string()),
});
const LoQueHizo = z.object({
  type: talVez(z.string()),
  content: talVez(z.string()),
  structuredPatch: talVez(z.array(Trozo)),
});

// ── piezas ──────────────────────────────────────────────────────────────────

const texto = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/**
 * La ruta relativa a la carpeta, o la que llego si es de fuera. Como en Windows si
 * lo parece, aunque esto corra en otro sitio: la carpeta y la ruta vienen de alli.
 * Sin distinguir mayusculas en Windows: Claude Code puede devolver `c:\` donde la
 * carpeta dice `C:\`.
 */
function relativa(ruta: string, carpeta: string): string {
  const deWindows = /^[A-Za-z]:[\\/]/.test(carpeta) || /^[A-Za-z]:[\\/]/.test(ruta);
  const p = deWindows ? path.win32 : path.posix;
  const base = p.normalize(carpeta);
  const prefijo = base.endsWith(p.sep) ? base : base + p.sep;
  const dentro = p.normalize(ruta);
  const igual = (s: string): string => (deWindows ? s.toLowerCase() : s);
  return igual(dentro).startsWith(igual(prefijo)) ? dentro.slice(prefijo.length) : ruta;
}

/** Lo que va junto al nombre de la fila: el comando, la ruta o el patron. */
function pistaDe(herramienta: string, entrada: Record<string, unknown>, carpeta: string): string {
  if (herramienta === "Bash") return texto(entrada["command"]) ?? "";
  if (herramienta === "Read" || herramienta === "Write" || herramienta === "Edit") {
    const ruta = texto(entrada["file_path"]);
    if (ruta) return relativa(ruta, carpeta);
  }
  if (herramienta === "Grep" || herramienta === "Glob") return texto(entrada["pattern"]) ?? "";
  return texto(entrada["command"]) ?? texto(entrada["file_path"]) ?? texto(entrada["pattern"]) ?? texto(entrada["path"]) ?? "";
}

/** Lo de la fila de una pendiente: su nombre, su pista y, si la trae, su descripcion. */
function filaDe(p: { nombre: string; pista: string; descripcion: string | undefined }): { nombre: string; pista: string; descripcion?: string } {
  return { nombre: p.nombre, pista: p.pista, ...(p.descripcion ? { descripcion: p.descripcion } : {}) };
}

/** El archivo que escribe una herramienta que escribe, relativo a la carpeta. */
function rutaQueToca(herramienta: string, entrada: Record<string, unknown>, carpeta: string): string | undefined {
  if (!ESCRIBEN.has(herramienta)) return undefined;
  const ruta = texto(entrada["file_path"]) ?? texto(entrada["notebook_path"]);
  return ruta ? relativa(ruta, carpeta) : undefined;
}

/** El texto de un `tool_result`: tal cual, o sus bloques de texto. Lo que no es texto se dice, no se tira. */
function textoDelResultado(contenido: unknown): string {
  if (typeof contenido === "string") return contenido;
  if (!Array.isArray(contenido)) return "";
  return contenido
    .map((b: unknown) => texto((b as { text?: unknown } | null)?.text) ?? "(un bloque que no es texto, sin enseñar)")
    .join("\n");
}

function recortado(entero: string): string {
  if (entero.length <= TOPE_DE_RESULTADO) return entero;
  const resto = entero.length - TOPE_DE_RESULTADO;
  return `${entero.slice(0, TOPE_DE_RESULTADO)}… (${resto.toLocaleString("es")} caracteres más, sin enseñar)`;
}

/**
 * Lo que una escritura le hizo a su archivo, del parche que dice Claude Code: los
 * numeros de linea son los suyos, no se recalculan. Con los mismos topes que el
 * diff de escuadron (`diferencia.ts`).
 */
function cambioDelParche(trozos: Array<z.infer<typeof Trozo>>, creado: boolean): CambioDeArchivo {
  let anadidas = 0;
  let quitadas = 0;
  let ensenadas = 0;
  let sinEnsenar = 0;
  const tramos: LineaDeCambio[][] = [];
  for (const trozo of trozos) {
    let viejo = trozo.oldStart;
    let nuevo = trozo.newStart;
    const tramo: LineaDeCambio[] = [];
    for (const linea of trozo.lines) {
      const crudo = linea.slice(1);
      let cambio: LineaDeCambio;
      if (linea.startsWith("+")) {
        anadidas++;
        cambio = { tipo: "+", n: nuevo++, texto: crudo };
      } else if (linea.startsWith("-")) {
        quitadas++;
        cambio = { tipo: "-", n: viejo++, texto: crudo };
      } else if (linea.startsWith(" ")) {
        cambio = { tipo: "=", n: nuevo++, texto: crudo };
        viejo++;
      } else {
        continue; // «\ No newline at end of file» y lo que no sea una linea
      }
      if (ensenadas >= TOPE_LINEAS_ENSENADAS) {
        sinEnsenar++;
        continue;
      }
      ensenadas++;
      tramo.push(crudo.length > TOPE_LARGO_DE_LINEA ? { ...cambio, texto: `${crudo.slice(0, TOPE_LARGO_DE_LINEA)}…` } : cambio);
    }
    if (tramo.length) tramos.push(tramo);
  }
  return { creado, anadidas, quitadas, tramos, sinEnsenar, aproximado: false };
}

/** El cambio de un resultado, o nada si no trae con que contarlo: no se inventan numeros de linea. */
function cambioDe(loQueHizo: unknown): CambioDeArchivo | undefined {
  const hizo = LoQueHizo.safeParse(loQueHizo);
  if (!hizo.success) return undefined;
  const { type, content, structuredPatch } = hizo.data;
  if (structuredPatch?.length) return cambioDelParche(structuredPatch, type === "create");
  // Lo nuevo no viene como parche, sino entero: se cuenta como cuenta escuadron uno suyo.
  if (type === "create" && content !== undefined) return diferencia(null, content);
  return undefined;
}

/** Lo que costo el turno, del `usage` del `result`. Sin el, nada: un hueco no es un cero. */
function usoDe(final: Final): UsoDelTurno | undefined {
  const u = final.usage;
  if (u?.input_tokens === undefined || u.output_tokens === undefined) return undefined;
  // La entrada servida o escrita en cache tambien es entrada: Claude Code la da aparte.
  const entrada = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  const salida = u.output_tokens;
  const razonamiento = u.output_tokens_details?.thinking_tokens;
  const desglose = {
    ...(razonamiento ? { razonamiento } : {}),
    ...(u.cache_read_input_tokens !== undefined ? { cacheados: u.cache_read_input_tokens } : {}),
  };
  const contador = new Contador();
  contador.anadir({ entrada, salida, total: entrada + salida, ...desglose });
  // El de Claude Code, a precio de lista: con una suscripcion no es lo que se paga.
  const coste = final.total_cost_usd;
  const enDolares = coste === undefined
    ? ""
    : `  ·  ≈ ${coste < 0.005 ? "< 0,01" : coste.toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $ ` +
      "según Claude Code; con suscripción no es tu factura";
  return { entrada, salida, total: entrada + salida, ...desglose, parcial: false, texto: describir(contador) + enDolares };
}

/** «a las 14:30», o «el 20/11 a las 09:00» si no es hoy. En la hora de este equipo. */
function cuando(segundos: number): string {
  const fecha = new Date(segundos * 1000);
  const hora = fecha.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
  if (fecha.toDateString() === new Date().toDateString()) return `a las ${hora}`;
  return `el ${fecha.toLocaleDateString("es", { day: "numeric", month: "numeric" })} a las ${hora}`;
}

function textoDelError(final: Final): string {
  const frase = ERRORES[final.subtype];
  if (frase) return frase;
  const dicho = final.result?.trim();
  // `success` con `is_error`: lo que dice el `result` es el error. [SUPUESTO: no grabado]
  if (final.subtype === "success") return dicho || "Claude Code acabó con un error sin decir cuál.";
  return `Claude Code acabó con «${final.subtype}»${dicho ? `: ${dicho}` : "."}`;
}

// ── el traductor ────────────────────────────────────────────────────────────

/** Una herramienta pedida que aun no tiene su resultado. */
interface Pendiente {
  nombre: string;
  /** El de Claude Code: `ESCRIBEN` y `SOLO_MIRAN` van por el. */
  crudo: string;
  pista: string;
  /** La `description` de un Bash, para el titulo de su fila (`descripcionDeComando`). */
  descripcion: string | undefined;
  ruta: string | undefined;
  /** Su `herramienta` ya salio: es la fila abierta. */
  emitida: boolean;
}

export class Traductor {
  private modeloDicho: string | null = null;
  private sesionDicha: string | null = null;
  private contadosRaros = 0;
  /** Lo que ya se aviso del plan en esta conversacion: cada aviso, una vez. */
  private readonly avisados = new Set<"cincoHoras" | "semana" | "rechazo">();

  // Lo del turno: lo vacia `empezarTurno`.
  private paso = 0;
  private pendientes = new Map<string, Pendiente>();
  /**
   * La herramienta cuya fila salio y aun no tiene resultado. Una sola: un
   * `resultado` va justo detras de SU `herramienta` (`eventosRotos`), y entre los
   * dos no puede salir otra fila.
   */
  private abierta: string | null = null;
  /** Filas con su resultado ya llegado, a la espera de que se cierre la abierta. */
  private enEspera: Evento[] = [];
  private tocados: string[] = [];
  /** Pidio algo que no es solo mirar: acaba en `fin`, y al cortar, pudo tocar. */
  private trabajo = false;
  private ultimoTexto: string | null = null;
  /** Los `message.id` de las respuestas del turno: los pasos, si el `result` no los dice. */
  private respuestas = new Set<string>();
  private usoDelTurno: UsoDelTurno | undefined;

  constructor(private readonly carpeta: string) {}

  /** El modelo que dijo `system/init`, no el que se pidio. */
  get modelo(): string | null {
    return this.modeloDicho;
  }

  /** La sesion de Claude Code: con ella se retoma (`resume`). */
  get sesion(): string | null {
    return this.sesionDicha;
  }

  /** Mensajes que no se reconocieron: se cuentan, no rompen. */
  get desconocidos(): number {
    return this.contadosRaros;
  }

  /** Vacia lo del turno anterior y devuelve el primer `paso`. */
  empezarTurno(): Evento[] {
    this.paso = 1;
    this.pendientes = new Map();
    this.abierta = null;
    this.enEspera = [];
    this.tocados = [];
    this.trabajo = false;
    this.ultimoTexto = null;
    this.respuestas = new Set();
    this.usoDelTurno = undefined;
    return [{ tipo: "paso", n: this.paso }];
  }

  /** Lo que se pinta de un mensaje del SDK. Nunca lanza. */
  leer(mensaje: unknown): Evento[] {
    try {
      return this.traducir(mensaje);
    } catch {
      // Un mensaje con una forma que no se esperaba no puede tumbar el turno.
      this.contadosRaros++;
      return [];
    }
  }

  /** El `cancelado` del turno, con lo contado hasta el corte. */
  cortado(): Evento {
    return {
      tipo: "cancelado",
      tocados: [...this.tocados],
      pudoTocar: this.trabajo,
      pasosUsados: this.respuestas.size,
      gasto: this.usoDelTurno?.texto ?? "tokens: no se sabe; Claude Code no dijo lo gastado antes del corte",
    };
  }

  private traducir(mensaje: unknown): Evento[] {
    const init = Init.safeParse(mensaje);
    if (init.success) {
      if (init.data.model) this.modeloDicho = init.data.model;
      if (init.data.session_id) this.sesionDicha = init.data.session_id;
      return [];
    }
    const asistente = Asistente.safeParse(mensaje);
    if (asistente.success) return this.delAsistente(asistente.data);
    const usuario = Usuario.safeParse(mensaje);
    if (usuario.success) return this.delUsuario(usuario.data);
    const uso = usoDelPlan(mensaje);
    if (uso) return this.avisosDelPlan(uso);
    const final = Final.safeParse(mensaje);
    if (final.success) return this.delFinal(final.data);
    this.contadosRaros++;
    return [];
  }

  private delAsistente(a: z.infer<typeof Asistente>): Evento[] {
    // Lo de un subagente: su fila es la de su herramienta, que ya se pinta.
    if (a.parent_tool_use_id) return [];
    if (a.message.id) this.respuestas.add(a.message.id);
    const eventos: Evento[] = [];
    const pedidas: string[] = [];
    for (const b of a.message.content) {
      if (b.type === "thinking" && b.thinking?.trim()) {
        eventos.push({ tipo: "pensando", paso: this.paso, texto: b.thinking.trim() });
      } else if (b.type === "text" && b.text?.trim()) {
        this.ultimoTexto = b.text.trim();
        eventos.push({ tipo: "textoFin", paso: this.paso, texto: this.ultimoTexto });
      } else if (b.type === "tool_use" && b.id && b.name) {
        this.pedir(b.id, b.name, b.input ?? {});
        pedidas.push(b.id);
      }
      // [visto en `env.jsonl`] Un razonamiento vacio llega solo con su firma: no hay nada que ensenar.
    }
    // La fila sale en cuanto se pide si es la unica: asi se ve que corre. Con
    // otras a medias, espera a su resultado (`delUsuario`).
    const [unica] = pedidas;
    if (unica !== undefined && pedidas.length === 1 && this.abierta === null && this.pendientes.size === 1) {
      const p = this.pendientes.get(unica)!;
      p.emitida = true;
      this.abierta = unica;
      eventos.push({ tipo: "herramienta", paso: this.paso, ...filaDe(p) });
    }
    return eventos;
  }

  private pedir(id: string, nombre: string, entrada: Record<string, unknown>): void {
    this.pendientes.set(id, {
      nombre: NOMBRES[nombre] ?? nombre,
      crudo: nombre,
      pista: pistaDe(nombre, entrada, this.carpeta),
      descripcion: nombre === "Bash" ? descripcionDeComando(entrada["description"]) : undefined,
      ruta: rutaQueToca(nombre, entrada, this.carpeta),
      emitida: false,
    });
    if (!SOLO_MIRAN.has(nombre)) this.trabajo = true;
  }

  private delUsuario(u: z.infer<typeof Usuario>): Evento[] {
    if (u.parent_tool_use_id) return [];
    // Texto suelto (como «[Request interrupted by user for tool use]», visto en `corte.jsonl`): no es un resultado.
    if (typeof u.message.content === "string") return [];
    const resultados = u.message.content.filter((b): b is Bloque & { tool_use_id: string } =>
      b.type === "tool_result" && typeof b.tool_use_id === "string");
    if (!resultados.length) return [];
    const eventos: Evento[] = [];
    for (const b of resultados) {
      const p = this.pendientes.get(b.tool_use_id);
      if (!p) {
        this.contadosRaros++;
        continue;
      }
      this.pendientes.delete(b.tool_use_id);
      const fallo = b.is_error === true;
      const { texto: dicho, datos } = resultado(fallo, [{ es: "texto", texto: recortado(textoDelResultado(b.content)) }]);
      // `tool_use_result` es del mensaje entero: solo se sabe de quien es si trae un resultado.
      const cambio = !fallo && resultados.length === 1 ? cambioDe(u.tool_use_result) : undefined;
      if (!fallo && p.ruta !== undefined && !this.tocados.includes(p.ruta)) this.tocados.push(p.ruta);
      const salida: Evento = {
        tipo: "resultado", paso: this.paso, nombre: p.nombre, texto: dicho, datos, ...(cambio ? { cambio } : {}),
      };
      if (p.emitida) {
        eventos.push(salida, ...this.enEspera);
        this.abierta = null;
        this.enEspera = [];
        continue;
      }
      const fila: Evento = {
        tipo: "herramienta", paso: this.paso, ...filaDe(p), ...(cambio?.creado ? { archivoNuevo: true } : {}),
      };
      // Con otra fila abierta, la suya iria en medio de aquella y su resultado: espera.
      if (this.abierta !== null) this.enEspera.push(fila, salida);
      else eventos.push(fila, salida);
    }
    // Cerrada la tanda, el modelo vuelve a pensar: es otro paso.
    if (this.pendientes.size === 0 && this.abierta === null && this.enEspera.length === 0) {
      this.paso++;
      eventos.push({ tipo: "paso", n: this.paso });
    }
    return eventos;
  }

  private avisosDelPlan(uso: UsoDelPlan): Evento[] {
    if (uso.estado === "rejected") {
      if (this.avisados.has("rechazo")) return [];
      this.avisados.add("rechazo").add("cincoHoras").add("semana");
      // La que se acabo es la mas gastada de las dos.
      const ventanas = [
        { nombre: "de 5 horas", ...uso.cincoHoras },
        { nombre: "de la semana", ...uso.semana },
      ].filter((v): v is { nombre: string; uso: number; reinicio?: number } => v.uso !== undefined);
      const acabada = ventanas.sort((a, b) => b.uso - a.uso)[0];
      const vuelta = acabada?.reinicio !== undefined ? `; vuelve ${cuando(acabada.reinicio)}` : "; no dice cuándo vuelve";
      return [{
        tipo: "aviso",
        texto: `Claude Code no deja seguir: se acabó tu límite${acabada ? ` ${acabada.nombre}` : ""} del plan${vuelta}.`,
      }];
    }
    const eventos: Evento[] = [];
    const topes = [
      { clave: "cincoHoras", tope: TOPE_5H, nombre: "de 5 horas" },
      { clave: "semana", tope: TOPE_SEMANA, nombre: "de la semana" },
    ] as const;
    for (const { clave, tope, nombre } of topes) {
      const ventana = uso[clave];
      if (!ventana || ventana.uso < tope || this.avisados.has(clave)) continue;
      this.avisados.add(clave);
      const reinicio = ventana.reinicio !== undefined ? `; se reinicia ${cuando(ventana.reinicio)}` : "";
      eventos.push({
        tipo: "aviso",
        texto: `Llevas el ${Math.round(ventana.uso * 100)} % de tu límite ${nombre} de Claude Code${reinicio}.`,
      });
    }
    return eventos;
  }

  private delFinal(final: Final): Evento[] {
    if (final.session_id) this.sesionDicha ??= final.session_id;
    const uso = usoDe(final);
    this.usoDelTurno = uso;
    const conUso = uso ? { uso } : {};
    const pasosUsados = final.num_turns ?? this.respuestas.size;
    if (final.subtype !== "success" || final.is_error === true) {
      return [{ tipo: "error", texto: textoDelError(final), tocados: [...this.tocados], pasosUsados, ...conUso }];
    }
    const dicho = (final.result ?? this.ultimoTexto ?? "").trim();
    if (!this.trabajo) return [{ tipo: "charla", paso: this.paso, texto: dicho, ...conUso }];
    return [{
      tipo: "fin",
      resumen: dicho,
      // Acaba de salir como `textoFin`: pintarlo otra vez bajo «Hecho» lo repetiria.
      resumenYaEnsenado: dicho !== "" && dicho === this.ultimoTexto,
      tocados: [...this.tocados],
      pasosUsados,
      ...conUso,
    }];
  }
}
