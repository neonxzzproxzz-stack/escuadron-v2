/**
 * La sesion: lo que no es pintar y toda cara necesita.
 *
 * Una conversacion con alguien delante: la cola de lo que escribe, la pregunta
 * antes de borrar, el turno en marcha y como cortarlo, y guardar el hilo al
 * acabar cada turno. Vivia dentro de `chatear` (`cli.ts`); la ventana de la app
 * es otra cara y habria tenido que copiarlo, trampa por trampa.
 *
 * Aqui no se pinta nada: se emiten `EventoDeSesion` y cada cara los pinta. Lo
 * que es de UNA cara se queda en ella: las teclas, readline, el `>` y el
 * doble Ctrl+C para salir son de la terminal; los botones, de la ventana.
 */

import {
  PISTA_ARGS_CORTADOS,
  PISTA_DEL_FRENO,
  descripcionDe,
  normalizarPlan,
  pistaDe,
  resumenDeTerminar,
  resumenYaEnsenadoAlCerrar,
} from "./bucle.js";
import type {
  Conversacion, EstadoDeConversacion, OpcionesDeTurno, Permiso, PeticionDePermiso, RespuestaDePermiso, Vuelta,
} from "./bucle.js";
import { aprobadosEn, aprobarParaSiempre, estanAprobados, leerAprobados, rutaDeAprobados } from "./aprobados.js";
import { carpetaDeComandos, expandir, leerComando, noExiste, nombreInvocado } from "./comandos.js";
import type { DatosDeResultado, EventoDeSesion, FichaDeCarpeta, ResumenDeCambios } from "./eventos.js";
import { guardarHilo, idNuevo } from "./hilos.js";
import type { Hilo } from "./hilos.js";
import type { Mensaje } from "./historial.js";
import { loEscribioElBucle, loQueEscribio, partesDe } from "./marcas.js";
import type { Motor } from "./motor.js";
import { datosDe } from "./resultado.js";
import { conAdjuntos, separarAdjuntos } from "./ventana/adjuntos.js";
import type { Adjunto } from "./ventana/adjuntos.js";

/** Lo unico que cuenta como "si" al preguntar en una linea. Lo demas, un Enter incluido, es no. */
export const SI = /^s[ií]?$/i;
/**
 * «Si, y no vuelvas a preguntar», escrito en la terminal: por estos programas en esta
 * carpeta (`correr`), o por esta carpeta de fuera en esta conversacion (`fuera`).
 */
export const SIEMPRE = /^siempre$/i;

/** Lo que contesta la persona: `"siempre"` solo vale en `correr` y `fuera`, si la pregunta lo admite. */
export type Contestacion = RespuestaDePermiso;

/** Quien le pregunta a la persona. La sesion lo envuelve en el `Permiso` del bucle. */
export type Pregunta = (peticion: PeticionDePermiso) => Promise<Contestacion>;

export interface OpcionesDeSesion {
  /** La carpeta de trabajo, resuelta: el hilo es de ella. */
  carpeta: string;
  base?: Pick<OpcionesDeTurno, "maxPasos" | "soloPlan">;
  alEvento: (evento: EventoDeSesion) => void;
  /**
   * Si hay alguien delante para contestar antes de borrar. Sin nadie --una
   * tuberia, un guion-- no se pregunta: esperar a un teclado que no existe es
   * colgarse.
   */
  preguntar: boolean;
  /** Donde se guarda el hilo. Se cambia en las pruebas. */
  guardar?: (hilo: Hilo) => void;
  /** De donde salen los `/comandos`. Se cambia en las pruebas. */
  carpetaDeComandos?: string;
  /** El archivo de lo aprobado para siempre (`aprobados.ts`). Se cambia en las pruebas. */
  permisosGuardados?: string;
}

/**
 * El motor es quien lleva los turnos (`Motor`, `motor.ts`): la sesion no sabe cual
 * es. Por defecto el de escuadron, `Conversacion`: la terminal y las pruebas que
 * miran su historial lo siguen teniendo con su tipo, sin conversiones.
 */
export class Sesion<M extends Motor = Conversacion> {
  /** Lo escrito que todavia no se ha atendido. Sale en el orden en que llego. */
  private readonly cola: string[] = [];
  private cerrada = false;
  /** Quien espera el mensaje siguiente. */
  private esperaMensaje: ((texto: string | null) => void) | null = null;
  /** Quien espera la respuesta a la pregunta de ahora, y si admite «no volver a preguntar». */
  private esperaRespuesta: { listo: (respuesta: Contestacion) => void; guardable: boolean } | null = null;
  /** El archivo de lo aprobado para siempre estaba roto, y ya se dijo. */
  private avisadoAprobados = false;
  private control: AbortController | null = null;

  /**
   * El hilo de esta sesion: el retomado, o uno nuevo que nace al guardar el
   * primer turno. Ver `hilos.ts`.
   */
  private hilo: Pick<Hilo, "id" | "creado" | "titulo" | "carpeta"> | null = null;
  private guardado = false;
  /** El hilo se retomo de disco: ya esta alli aunque esta sesion aun no lo haya guardado. */
  private retomado = false;
  private avisadoSinGuardar = false;
  /** El modo de los turnos que vengan: el de `base` al nacer, y el que se elija despues. */
  private modoPlan: boolean;

  constructor(
    readonly conversacion: M,
    private readonly opciones: OpcionesDeSesion,
  ) {
    this.modoPlan = Boolean(opciones.base?.soloPlan);
  }

  /** Hay un turno en marcha. */
  get ocupada(): boolean {
    return this.control !== null;
  }

  /** Si el turno siguiente va en modo plan. */
  get soloPlan(): boolean {
    return this.modoPlan;
  }

  /**
   * Cambia de modo (el selector «Auto / Plan» de la ventana) para los turnos que
   * vengan. Solo entre turnos, como el modelo: un turno es de un modo, y el
   * sistema que lo dice ya se le mando al empezar.
   */
  cambiarModo(soloPlan: boolean): void {
    if (this.ocupada) throw new Error("hay un turno en marcha: el modo se cambia entre turnos");
    this.modoPlan = soloPlan;
  }

  /**
   * Lo que cambiaria volver a un punto, para ensenarlo antes de confirmar (el
   * boton de cada mensaje en la ventana). Solo entre turnos, como volver.
   *
   * Lo de "entre turnos" lo decide la conversacion y no se repite aqui: entre
   * que empieza un turno de la sesion y el `enCurso` del motor no hay ningun
   * `await`, asi que las dos cosas no pueden diferir [leido en `turnoEnMarcha`,
   * 25-09-2026].
   */
  cambiosAlVolver(punto: string): { cambios: ResumenDeCambios } | { motivo: string } {
    return this.conversacion.cambiosAlVolver(punto);
  }

  /**
   * Devuelve la carpeta a un punto de esta conversacion, o a un rescate para
   * rehacer (`Conversacion.volverA`), y se lo dice a todas las caras: otra
   * ventana abierta, o una que recarga, tiene que ver que la carpeta cambio.
   * Solo entre turnos: el de ahora estaria escribiendo en ella.
   */
  volverA(punto: string): Vuelta {
    const vuelta = this.conversacion.volverA(punto);
    if (!("tipo" in vuelta)) return vuelta;
    this.opciones.alEvento(vuelta);
    // Lo deshecho viaja con el hilo hasta que el turno siguiente se lo diga al
    // modelo: si la app se cierra antes, retomarlo no puede perder el aviso.
    this.guardarElHilo();
    return vuelta;
  }

  /** El hilo, si ya se guardo alguna vez: sin esto no hay orden para seguirlo. */
  get hiloGuardado(): { id: string; carpeta: string } | null {
    return this.hilo && this.guardado ? { id: this.hilo.id, carpeta: this.hilo.carpeta } : null;
  }

  /**
   * El hilo de esta sesion si ya esta en disco, retomado o guardado tras un
   * turno: el que la ventana marca en la lista, y el que no se puede eliminar
   * sin cerrar antes la conversacion (la sesion lo volveria a escribir).
   */
  get hiloAbierto(): { id: string; titulo: string } | null {
    return this.hilo && (this.guardado || this.retomado) ? { id: this.hilo.id, titulo: this.hilo.titulo } : null;
  }

  /** Sigue una conversacion guardada. Solo antes del primer turno (lo exige `Conversacion`). */
  retomar(hilo: Hilo): void {
    this.conversacion.retomar(hilo.estado);
    this.hilo = { id: hilo.id, creado: hilo.creado, titulo: hilo.titulo, carpeta: hilo.carpeta };
    this.retomado = true;
  }

  /**
   * El nombre nuevo del hilo, si es el de esta sesion. Solo en memoria: el
   * archivo ya lo cambio quien llama (`renombrarHilo`). Sin esto, el guardado
   * del turno siguiente escribia el nombre viejo encima.
   */
  renombrar(id: string, titulo: string): void {
    if (this.hilo?.id === id) this.hilo = { ...this.hilo, titulo };
  }

  /**
   * Un mensaje de la persona. NUNCA contesta la pregunta de borrar: en la
   * ventana eso son botones, y un mensaje escrito en la caja de texto mientras
   * pregunta es el mensaje siguiente, no un "si".
   *
   * Los archivos adjuntos (el «+» de la ventana) viajan dentro del mensaje,
   * detras de lo escrito (`conAdjuntos`): para la cola, el modelo y el hilo es
   * un mensaje como otro. Llegan ya revisados (`revisarAdjuntos`, en el servidor).
   */
  mensaje(texto: string, adjuntos: Adjunto[] = []): void {
    const entero = conAdjuntos(texto, adjuntos);
    if (this.esperaMensaje) {
      const espera = this.esperaMensaje;
      this.esperaMensaje = null;
      espera(entero);
      return;
    }
    this.cola.push(entero);
  }

  /**
   * Una linea de la terminal: contesta la pregunta si la hay, y si no es un
   * mensaje. Solo contesta si se escribio DESPUES de preguntar: lo que ya
   * estaba en la cola no cuenta (la trampa del 14-09: una tecla suelta
   * adelantada contestaba el permiso).
   */
  recibir(linea: string): void {
    const texto = linea.trim();
    const siempre = this.esperaRespuesta?.guardable === true && SIEMPRE.test(texto);
    if (this.responder(siempre ? "siempre" : SI.test(texto))) return;
    this.mensaje(linea);
  }

  /**
   * Contesta la pregunta de ahora. false si no habia ninguna delante, o si es
   * `"siempre"` y la pregunta no lo admite (borrar, o un programa escrito con su
   * ruta): entonces sigue abierta.
   */
  responder(respuesta: Contestacion): boolean {
    const espera = this.esperaRespuesta;
    if (!espera) return false;
    if (respuesta === "siempre" && !espera.guardable) return false;
    this.esperaRespuesta = null;
    espera.listo(respuesta);
    return true;
  }

  /** No va a llegar nada mas: lo que quede en la cola se atiende y se acaba. */
  cerrarEntrada(): void {
    this.cerrada = true;
    this.responder(false);
    const espera = this.esperaMensaje;
    this.esperaMensaje = null;
    espera?.(null);
  }

  /**
   * Corta el turno en marcha. "yaCortaba" si ya se estaba cortando: la cara
   * decide que hacer con eso (la terminal cierra el programa, para que nada que
   * no suelte deje a la persona atrapada).
   */
  cortar(): "cortado" | "yaCortaba" | "nada" {
    if (!this.control) return "nada";
    if (this.control.signal.aborted) return "yaCortaba";
    this.control.abort();
    // El turno ya no espera la respuesta (la rechaza `hastaElCorte`), pero la
    // pregunta seguiria abierta y se tragaria la linea siguiente.
    this.responder(false);
    return "cortado";
  }

  /**
   * Un turno, y al acabar, salga como salga, se guarda el hilo. `permiso`
   * cambia a quien se pregunta antes de borrar: la terminal, con un encargo
   * suelto, abre su propio lector solo para eso.
   */
  async turno(encargo: string, permiso?: Pregunta): Promise<string | null> {
    const control = new AbortController();
    this.control = control;
    const pregunta = permiso ?? (this.opciones.preguntar ? this.preguntar : undefined);
    const quien = pregunta ? this.conLoGuardado(pregunta) : undefined;
    try {
      return await this.conversacion.turno(encargo, {
        ...this.opciones.base,
        soloPlan: this.modoPlan,
        alEvento: this.opciones.alEvento,
        senal: control.signal,
        ...(quien ? { permiso: quien } : {}),
      });
    } finally {
      this.control = null;
      this.guardarElHilo();
      this.opciones.alEvento({ tipo: "listo", hilo: this.hiloGuardado?.id ?? null });
    }
  }

  /**
   * Atiende mensajes hasta `/salir` o hasta que se cierre la entrada y se
   * vacie la cola. `primero` llega ya resuelto (un `/comando` expandido en la
   * linea de ordenes): no se vuelve a interpretar ni se repite en pantalla.
   */
  async atender(primero?: string): Promise<void> {
    let pendiente: string | null = primero?.trim() || null;
    for (;;) {
      let encargo: string;
      if (pendiente !== null) {
        encargo = pendiente;
        pendiente = null;
      } else {
        const crudo = await this.siguiente();
        if (crudo === null) return;
        const texto = crudo.trim();
        if (!texto) continue;
        this.opciones.alEvento(loDeLaPersona(texto, new Date().toISOString()));
        if (texto === "/salir") return;
        const resuelto = this.resolver(texto);
        if (resuelto === null) continue;
        encargo = resuelto;
      }
      await this.turno(encargo);
    }
  }

  /** El encargo que sale de un mensaje: el mismo, o el `/comando` expandido. null si el comando no existe. */
  private resolver(texto: string): string | null {
    const primera = texto.split(/\s+/, 1)[0];
    const invocado = nombreInvocado(primera);
    if (invocado === null) return texto;
    const carpeta = this.opciones.carpetaDeComandos ?? carpetaDeComandos();
    const guardado = leerComando(invocado, carpeta);
    if (!guardado) {
      // No se gasta una llamada con un comando que no hay.
      this.opciones.alEvento({ tipo: "sinComando", texto: noExiste(invocado, carpeta) });
      return null;
    }
    this.opciones.alEvento({ tipo: "comando", nombre: guardado.nombre });
    return expandir(guardado.texto, texto.slice(primera!.length));
  }

  private siguiente(): Promise<string | null> {
    if (this.cola.length) return Promise.resolve(this.cola.shift()!);
    if (this.cerrada) return Promise.resolve(null);
    this.opciones.alEvento({ tipo: "esperando" });
    return new Promise((listo) => (this.esperaMensaje = listo));
  }

  /**
   * Pregunta antes de borrar y espera a `responder`. Sin entrada no hay a quien
   * preguntar, y es un no.
   */
  private readonly preguntar: Pregunta = (peticion) => {
    if (this.cerrada) return Promise.resolve(false);
    const guardable =
      (peticion.herramienta === "correr" || peticion.herramienta === "fuera" || peticion.herramienta === "web") &&
      peticion.guardable;
    if (peticion.herramienta === "correr") {
      this.opciones.alEvento({
        tipo: "permiso", detalle: peticion.comando, correr: { programas: peticion.programas, guardable, aviso: peticion.aviso },
      });
    } else if (peticion.herramienta === "fuera") {
      this.opciones.alEvento({
        tipo: "permiso",
        detalle: peticion.detalle,
        fuera: {
          herramienta: peticion.nombre, rutas: peticion.rutas, carpetas: peticion.carpetas, guardable, aviso: peticion.aviso,
          ...(peticion.comando !== undefined ? { comando: peticion.comando } : {}),
        },
      });
    } else if (peticion.herramienta === "web") {
      this.opciones.alEvento({
        tipo: "permiso",
        detalle: peticion.detalle,
        web: { url: peticion.url, dominio: peticion.dominio, guardable, aviso: peticion.aviso },
      });
    } else {
      this.opciones.alEvento({ tipo: "permiso", detalle: peticion.detalle });
    }
    return new Promise((listo) => (this.esperaRespuesta = { listo, guardable }));
  };

  /**
   * La pregunta, con lo aprobado para siempre delante (`aprobados.ts`): si todos los
   * programas de la linea lo estan en esta carpeta, no se pregunta; y un «siempre» se
   * guarda. Solo hay esto con alguien que conteste: sin nadie no hay `Permiso`, y la
   * caja rechaza lo de fuera de la lista como siempre (el banco y el piloto no cambian).
   */
  private conLoGuardado(pregunta: Pregunta): Permiso {
    return async (peticion) => {
      // Fuera y web: «siempre» lo aprueba el bucle solo para esta conversacion, sin guardar en disco.
      if (peticion.herramienta === "fuera" || peticion.herramienta === "web") return await pregunta(peticion);
      if (peticion.herramienta !== "correr") return (await pregunta(peticion)) === true;
      const archivo = this.opciones.permisosGuardados ?? rutaDeAprobados();
      if (peticion.guardable) {
        const { aprobados, motivo } = leerAprobados(archivo);
        if (motivo && !this.avisadoAprobados) {
          this.avisadoAprobados = true;
          this.opciones.alEvento({
            tipo: "aviso",
            texto: `${motivo}: no lo uso, asi que pregunto por todo. Si eliges no volver a preguntar, lo rehago.`,
          });
        }
        if (estanAprobados(aprobados, this.opciones.carpeta, peticion.programas)) return true;
      }
      const respuesta = await pregunta(peticion);
      if (respuesta === "siempre" && peticion.guardable) {
        try {
          aprobarParaSiempre(this.opciones.carpeta, peticion.programas, archivo);
        } catch (error) {
          this.opciones.alEvento({
            tipo: "aviso",
            texto: `No pude guardar que no vuelva a preguntar (${(error as Error).message}): esta vez corre, y la proxima te pregunto.`,
          });
        }
      }
      return respuesta !== false;
    };
  }

  /**
   * Lo que el agente puede hacer en esta carpeta, para el inicio de la ventana.
   * La dice el motor, que es quien lo cumple (`Conversacion.ficha`, con su caja;
   * el de Claude Code no tiene caja). Aqui solo lo aprobado para siempre en ESTA
   * carpeta, que es de la sesion: se lee cada vez, y un `permisos.json` roto
   * cuenta como nada aprobado, como en la pregunta, que es quien avisa de el.
   */
  ficha(): FichaDeCarpeta {
    const { aprobados } = leerAprobados(this.opciones.permisosGuardados ?? rutaDeAprobados());
    return this.conversacion.ficha(aprobadosEn(aprobados, this.opciones.carpeta));
  }

  /**
   * Guarda el hilo al ACABAR un turno: es el unico momento en que el historial
   * es valido para la API. Si no se puede, se dice UNA vez y se sigue: perder
   * el hilo es malo, tumbar la conversacion en marcha por eso es peor.
   *
   * Todo dentro del `try`, tambien `estado()` y el titulo: leen la marca de quien
   * escribio cada mensaje (`marcas.ts`), y una que no casa con su texto lanza. Se
   * llama desde el `finally` de `turno`, y fuera del `try` ese fallo salia por ahi
   * sin `listo` --la ventana esperando para siempre-- y con `atender` muerto
   * [medido, auditoria del 15-11-2026, con un mensaje cambiado a mano].
   */
  private guardarElHilo(): void {
    try {
      const estado = this.conversacion.estado();
      if (!estado) return;
      const ahora = new Date();
      this.hilo ??= {
        id: idNuevo(ahora),
        creado: ahora.toISOString(),
        titulo: tituloDe(estado.mensajes),
        carpeta: this.opciones.carpeta,
      };
      (this.opciones.guardar ?? guardarHilo)({ version: 1, ...this.hilo, actualizado: ahora.toISOString(), estado });
      this.guardado = true;
    } catch (error) {
      if (this.avisadoSinGuardar) return;
      this.avisadoSinGuardar = true;
      this.opciones.alEvento({
        tipo: "aviso",
        texto: `No se pudo guardar el hilo (${(error as Error).message}): esta conversacion no se podra retomar.`,
      });
    }
  }
}

/**
 * Una conversacion guardada, dicha como los eventos que la pintaron: para que
 * una ventana que retoma un hilo ensene lo que se dijo.
 *
 * Aproximado a proposito: el historial no guarda cuanto costo, y los
 * resultados viejos pueden estar encogidos. Lo que si respeta es el contrato de
 * la pantalla: cada `resultado` detras de su `herramienta` (`eventosRotos`), y
 * ninguna frase del bucle ensenada como si la hubiera escrito la persona. Eso lo
 * dice la marca de cada mensaje (`marcas.ts`), no su texto, y uno sin marca
 * LANZA. Los de un hilo guardado la traen de `leerHilo`, tambien los de antes de
 * que las hubiera.
 *
 * Los puntos (`EstadoDeConversacion.puntos`) salen detras de su mensaje, como
 * en vivo: la ventana cuelga de ahi el boton de volver. Y cada escritura, con su
 * cambio (`cambios`): el «+10 −13» y el diff, y la de un archivo nuevo, como nueva.
 *
 * Un `terminar` sale segun lo que recibio, como en vivo (`loQuePintaUnTerminar`):
 * el que cerro, su resumen; el frenado, su fila con el freno. [bug (b) del handoff,
 * arreglado el 11-11] Antes salia el resumen de todos, y el de uno frenado era un
 * «Arreglado.» escrito a ciegas que en vivo nunca se vio.
 *
 * Cada resultado, por sus datos (`resultado.ts`), como en vivo: si fallo, su codigo,
 * de que esta hecho. Los de un hilo guardado los trae `leerHilo`, tambien los de uno
 * de antes de que los hubiera; aqui no se mira el texto, y uno sin datos LANZA.
 */
export function repasar(
  mensajes: Mensaje[],
  puntos: EstadoDeConversacion["puntos"] = [],
  cambios: EstadoDeConversacion["cambios"] = [],
  horas: EstadoDeConversacion["horas"] = [],
): EventoDeSesion[] {
  const cambioEn = new Map(cambios.map(({ mensaje, cambio }) => [mensaje, cambio]));
  const horaEn = new Map(horas.map(({ mensaje, cuando }) => [mensaje, cuando]));
  const eventos: EventoDeSesion[] = [];
  /** Las llamadas que esperan su respuesta, para pintar cada una justo delante de ella. */
  const pendientes = new Map<string, { nombre: string; pista: string; descripcion?: string }>();
  /** Los `terminar` que esperan la suya: lo que recibieron dice si cerraron o se frenaron. */
  const cierres = new Map<string, { resumen: string; texto: string | null; argsRotos: boolean }>();
  /** Ultimo `textoFin` emitido en el turno actual, para la misma deduplicacion que en vivo (bug (a)). */
  let ultimoTextoDelTurno: string | null = null;
  let abierto = false;
  for (const [i, mensaje] of mensajes.entries()) {
    if (mensaje.role === "user") {
      if (loEscribioElBucle(mensaje)) continue;
      if (abierto) eventos.push({ tipo: "listo", hilo: null });
      ultimoTextoDelTurno = null;
      // La hora es la del ultimo que escribio (en uno juntado, el de despues).
      const escritos = loQueEscribio(mensaje);
      escritos.forEach((texto, j) => eventos.push(loDeLaPersona(texto, j === escritos.length - 1 ? horaEn.get(i) : undefined)));
      for (const { punto, mensaje: de } of puntos) if (de === i) eventos.push({ tipo: "punto", punto });
      abierto = true;
    } else if (mensaje.role === "assistant") {
      const textoLimpio = mensaje.content?.trim() ?? "";
      if (textoLimpio) {
        ultimoTextoDelTurno = textoLimpio;
        eventos.push({ tipo: "textoFin", paso: 0, texto: textoLimpio });
      }
      for (const llamada of mensaje.tool_calls ?? []) {
        let args: Record<string, unknown> = {};
        let argsRotos = false;
        try {
          const parsed: unknown = JSON.parse(llamada.function.arguments || "{}");
          if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
            args = parsed as Record<string, unknown>;
          }
        } catch {
          argsRotos = true;
        }
        const nombre = llamada.function.name;
        if (nombre === "plan") {
          const pasos = normalizarPlan(args["pasos"]);
          if (pasos) eventos.push({ tipo: "plan", paso: 0, pasos });
        } else if (nombre === "terminar") {
          cierres.set(llamada.id, {
            resumen: argsRotos ? "" : resumenDeTerminar(args).trim(),
            texto: ultimoTextoDelTurno,
            argsRotos,
          });
        } else {
          pendientes.set(llamada.id, {
            nombre,
            pista: argsRotos ? PISTA_ARGS_CORTADOS : pistaDe(args, nombre),
            ...descripcionDe(nombre, args),
          });
        }
      }
    } else if (mensaje.role === "tool") {
      const datos = datosDe(mensaje);
      const cierre = cierres.get(mensaje.tool_call_id);
      if (cierre) {
        cierres.delete(mensaje.tool_call_id);
        eventos.push(...loQuePintaUnTerminar(cierre.resumen, cierre.texto, cierre.argsRotos, mensaje.content, datos));
        continue;
      }
      const llamada = pendientes.get(mensaje.tool_call_id);
      if (!llamada) continue; // la de `plan`: en vivo tampoco se pinta
      pendientes.delete(mensaje.tool_call_id);
      const cambio = cambioEn.get(i);
      eventos.push({ tipo: "herramienta", paso: 0, ...llamada, ...(cambio?.creado ? { archivoNuevo: true } : {}) });
      eventos.push({
        tipo: "resultado",
        paso: 0,
        nombre: llamada.nombre,
        texto: mensaje.content,
        // Los mismos datos que en vivo: los puso quien escribio el texto.
        datos,
        ...(cambio ? { cambio } : {}),
      });
    }
  }
  if (abierto) eventos.push({ tipo: "listo", hilo: null });
  return eventos;
}

/**
 * Lo que se pinta de un `terminar` al reabrir, segun lo que dicen los datos de lo que
 * recibio, como en vivo:
 * - el que cerro el turno (`cierra`): su resumen, salvo que este vacio o repita el
 *   ultimo `textoFin` del turno (`resumenYaEnsenadoAlCerrar`, misma funcion que en vivo);
 * - uno frenado o con JSON cortado (`fallo`): su fila con el freno o `argumentos cortados`,
 *   como la pinta el bucle;
 * - el de detras de un cierre o de un corte («No ejecutado»): nada, en vivo tampoco.
 * Sale donde su respuesta, detras de lo demas de la tanda: en vivo, el cierre va el ultimo.
 */
function loQuePintaUnTerminar(
  resumen: string,
  texto: string | null,
  argsRotos: boolean,
  recibido: string,
  datos: DatosDeResultado,
): EventoDeSesion[] {
  if (datos.cierra) {
    return !resumenYaEnsenadoAlCerrar(resumen, texto) ? [{ tipo: "textoFin", paso: 0, texto: resumen }] : [];
  }
  if (!datos.fallo) return [];
  return [
    { tipo: "herramienta", paso: 0, nombre: "terminar", pista: argsRotos ? PISTA_ARGS_CORTADOS : PISTA_DEL_FRENO },
    { tipo: "resultado", paso: 0, nombre: "terminar", texto: recibido, datos },
  ];
}

/**
 * El evento de lo que escribio la persona, con los archivos adjuntos aparte:
 * igual en vivo que al repintar, que es lo que la ventana compara.
 */
function loDeLaPersona(mensaje: string, cuando?: string): EventoDeSesion {
  const { texto, adjuntos } = separarAdjuntos(mensaje);
  return { tipo: "usuario", texto, ...(adjuntos.length ? { adjuntos } : {}), ...(cuando ? { cuando } : {}) };
}

/**
 * El encargo del primer mensaje, sin el encuadre del bucle y en una linea: lo
 * que sale en `--hilos`. Sin los archivos adjuntos, que no son un titulo; si solo
 * hay archivos, sus nombres. Lo primero que escribio la persona, por la marca: si
 * ese mensaje se junto con el siguiente, sin la nota del bucle que va en medio.
 */
export function tituloDe(mensajes: Mensaje[]): string {
  const primero = mensajes[0];
  const suyo = primero?.role === "user" ? (partesDe(primero).find((parte) => parte.de === "persona")?.texto ?? "") : "";
  const { texto, adjuntos } = separarAdjuntos(suyo);
  const encargo = texto.trim() || adjuntos.map((a) => a.nombre).join(", ");
  return encargo.replace(/\s+/g, " ").trim().slice(0, 70);
}
