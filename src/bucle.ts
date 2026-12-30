/**
 * El bucle: el modelo pide, la maquina ejecuta.
 *
 * El modelo nunca ejecuta nada por su cuenta: solo dice que quiere hacer. Este
 * archivo lo ejecuta, comprueba que este permitido, y le devuelve el resultado.
 * Ese bucle es lo que convierte un modelo en un agente; el modelo es el mismo.
 *
 * No imprime: emite eventos por `alEvento` (ver `eventos.ts`). La CLI los pinta
 * en la terminal y la interfaz los manda al navegador. Mismo bucle, dos caras.
 *
 * `pedir` se inyecta en el constructor en vez de importarse. Es lo que permite
 * probar el bucle ENTERO sin gastar una sola llamada al API, y es la primera
 * pieza que hay que montar en un proyecto asi -- antes que el bucle mismo.
 */

import { existsSync } from "node:fs";

import type { Caja } from "./caja.js";
import { PERMITIDOS, banderasDeCaja } from "./caja.js";
import {
  MAX_RECUPERACIONES_CONTEXTO,
  TOPE_RESUMEN,
  compactacionApagada,
  excedePresupuesto,
  proyectarImagenes,
  vistaParaElModelo,
} from "./compactar.js";
import type { EstadoDeCompactacion, EstadoEfimeroDelTurno } from "./compactar.js";
import { diferencia } from "./diferencia.js";
import { DetectorDeEstancamiento, estancamientoApagado } from "./estancamiento.js";
import type { LlamadaRegistrada } from "./estancamiento.js";
import { alVacio } from "./eventos.js";
import type {
  AlEvento, CambioDeArchivo, DatosDeResultado, EventoDeSesion, FichaDeCarpeta, ResumenDeCambios, UsoDelTurno,
} from "./eventos.js";
import { HERRAMIENTAS, ejecutarHerramienta, soloLee } from "./herramientas.js";
import type { BaselinesDeTanda } from "./herramientas.js";
import { LIMITE_HISTORIAL, esFronteraLimpia, historialRoto, podar, tamano } from "./historial.js";
import type { Mensaje } from "./historial.js";
import { leerMapa, mapaApagado, mapaParaElSistema } from "./mapa.js";
import type { HuellaDelMapa } from "./mapa.js";
import { anadir, copiaMarcada, delBucle, loEscribioElBucle, marcasRotas, mensajeDe, quitarDelBucle } from "./marcas.js";
import type { MensajeDelHistorial, MensajeMarcado } from "./marcas.js";
import { esComandoRecordable, memoriaApagada } from "./memoria.js";
import type { AlmacenDeMemoria, CategoriaDeMemoria } from "./memoria.js";
import { esContextoLleno, techoDeContextoEnError } from "./modelo.js";
import type { Motor } from "./motor.js";
import { leerNotas, paraElSistema } from "./notas.js";
import type { FuenteDeOficio } from "./oficio/oficio.js";
import { NOMBRE_REGLAS, leerReglas } from "./permisos.js";
import type { Reglas } from "./permisos.js";
import { TOPE_RUTAS, archivosCambiados, describirCambios } from "./puntos.js";
import type { RedDeSeguridad } from "./puntos.js";
import { bien, fallido, mensajeDeResultado, resultado as resultadoDe, resultadosRotos } from "./resultado.js";
import type { Resultado } from "./resultado.js";
import { skillsApagadas } from "./skills.js";
import type { FuenteDeSkills } from "./skills.js";
import { ejecutarExplorar, explorarApagado } from "./subagente.js";
import type { ProfundidadDeExplorar } from "./subagente.js";
import { Contador, describir, describirAlCortar } from "./uso.js";
import {
  comandoCumpleVerificacion,
  detectarBasuraAlCerrar,
  detectarVerificacionDelProyecto,
  sinRastrearEnGit,
} from "./verificacion.js";
import { SesionBrowser } from "./navegador/sesion-browser.js";
import { navegadorApagado, verPagina } from "./navegador/ver-pagina.js";
import type { ArgumentosVerPagina } from "./navegador/ver-pagina.js";
import { analizarUrl, leerUrl, webApagada } from "./web.js";

import {
  AVISO_DEL_FINAL,
  CORTADA,
  CORTADAS_SEGUIDAS_MAX,
  EMPUJE,
  PISTA_DEL_FRENO,
  RastreadorDeVision,
  TURNO_CERRADO,
  VACIAS_SEGUIDAS_MAX,
  avisosDeCierre,
  clasificarVerificacion,
  claveDeRuta,
  crearEstadoDeCierre,
  esCodigo,
  evaluarFrenoDeCierre,
  llamadaComoTexto,
  llamadaEnTexto,
  registrarEfectoDeVerificacion,
  resumenDeTerminar,
  resumenRepiteElTexto,
  resumenYaEnsenadoAlCerrar,
  verificaAlgo,
} from "./bucle/cierre.js";
import type { ClaseVerificacion, PrevioDeMutacion } from "./bucle/cierre.js";
import {
  compactarContexto,
  encogerActivo,
  presupuestoDeContexto,
} from "./bucle/contexto.js";
import type { EstadoDeContexto, Pedir, Respuesta } from "./bucle/contexto.js";
import {
  AVISO_FUERA_DE_LA_CAJA,
  AVISO_FUERA_ESCRIBIR,
  AVISO_FUERA_LEER,
  AVISO_WEB,
  PISTA_ARGS_CORTADOS,
  argumentosEnteros,
  asegurarPuntoDeRetorno,
  comprobarPermisoWeb,
  comprobarPuertasDeCaja,
  comprobarPuertasPrevias,
  errorDeArgumentosCortados,
  lecturaEnParalelo,
} from "./bucle/puertas.js";
import type { EstadoDePunto, LecturaLista, Permiso, PeticionDePermiso, RespuestaDePermiso } from "./bucle/puertas.js";
import {
  AVISO_PASOS,
  INICIO_DEL_CAMBIO,
  INICIO_DEL_DESHACER,
  INICIO_DEL_MODO,
  MAX_PASOS,
  SISTEMA,
  TOPE_PASOS_PLAN,
  TRAS_UN_CORTE,
  construirNotasDelTurno,
  construirSistemaDinamico,
  construirSistemaInmutable,
  descripcionDe,
  estadoDelTurno,
  normalizarPlan,
  notaDeCambioDeModelo,
  notaDeCambioDeModo,
  notaDeDeshacer,
  pistaDe,
  planesGratis,
  prefijoDinamico,
  sistemaBase,
  umbralDeAviso,
} from "./bucle/sistema.js";
import type { ComoSeCorto, Corte, Deshecho, TurnoCortado } from "./bucle/sistema.js";

export {
  AVISO_FUERA_DE_LA_CAJA,
  AVISO_FUERA_ESCRIBIR,
  AVISO_FUERA_LEER,
  AVISO_PASOS,
  AVISO_WEB,
  CORTADA,
  CORTADAS_SEGUIDAS_MAX,
  EMPUJE,
  INICIO_DEL_CAMBIO,
  INICIO_DEL_DESHACER,
  INICIO_DEL_MODO,
  MAX_PASOS,
  PISTA_ARGS_CORTADOS,
  PISTA_DEL_FRENO,
  SISTEMA,
  TOPE_PASOS_PLAN,
  TRAS_UN_CORTE,
  TURNO_CERRADO,
  VACIAS_SEGUIDAS_MAX,
  clasificarVerificacion,
  descripcionDe,
  esCodigo,
  estadoDelTurno,
  llamadaEnTexto,
  normalizarPlan,
  notaDeCambioDeModelo,
  notaDeCambioDeModo,
  notaDeDeshacer,
  pistaDe,
  planesGratis,
  prefijoDinamico,
  resumenDeTerminar,
  resumenRepiteElTexto,
  resumenYaEnsenadoAlCerrar,
  umbralDeAviso,
  verificaAlgo,
};
export type {
  ClaseVerificacion,
  ComoSeCorto,
  Deshecho,
  Pedir,
  Permiso,
  PeticionDePermiso,
  Respuesta,
  RespuestaDePermiso,
  TurnoCortado,
};

export interface OpcionesDeTurno {
  maxPasos?: number;
  alEvento?: AlEvento;
  /**
   * Quien da permiso para borrar. Solo `borrar` pregunta: escribir y editar
   * tienen deshacer y son el trabajo del agente, y mover no pisa nada.
   * Preguntar por todo es la forma mas rapida de que alguien aprenda a decir
   * que si sin leer.
   */
  permiso?: Permiso;
  /**
   * Mira pero no toca: se rechaza TODA herramienta con `soloLee: false`.
   *
   * Para que alguien pueda apuntar esto a su proyecto y ver que haria antes de
   * dejarle escribir. No hace falta otra lista: `soloLee` ya es obligatorio en
   * el tipo de cada herramienta, asi que el modo plan no puede desincronizarse
   * de las herramientas que existan.
   *
   * **`correr` tambien se rechaza**, y es mas estricto que el modo plan de
   * Claude Code, que deja pasar comandos de solo lectura. Aqui no hay forma
   * fiable de decidir cual lo es: `NO_VERIFICAN` responde a otra pregunta --si
   * el comando ejecuta codigo del proyecto-- y dentro tiene `git` y `pip`, que
   * escriben de sobra (`git reset --hard`, `pip install`). Reutilizarla seria
   * un error de categoria con forma de agujero.
   */
  soloPlan?: boolean;
  /**
   * Corta el turno en marcha: el Ctrl+C del chat, que para el turno y no el
   * programa. Se atiende pidiendo al modelo (tambien en sus esperas), entre
   * herramienta y herramienta, durante un `correr` (se lleva el arbol) y con
   * la pregunta de permiso delante. Una escritura a medias no se corta: la
   * escritura atomica existe para que no haya "a medias".
   */
  senal?: AbortSignal;
  /** Por defecto true (salvo ESCUADRON_SIN_ESTANCAMIENTO=1); false para escenarios de referencia fijos. */
  estancamiento?: boolean;
  /** Por defecto true (salvo ESCUADRON_SIN_COMPACTAR=1); false conserva `podar` puro para pruebas historicas. */
  compactar?: boolean;
}

/**
 * Lo que sale de volver a un punto entre turnos (`Conversacion.volverA`): lo
 * que la sesion le dice a las caras, o por que no se pudo.
 */
export type Vuelta = Extract<EventoDeSesion, { tipo: "deshecho" | "rehecho" }> | { motivo: string };

/**
 * Lo que hace falta para seguir una conversacion en otra sesion (`hilos.ts`).
 *
 * Sin el mensaje de sistema: se rehace en cada turno con las notas, las reglas
 * y el modo de AHORA, y guardarlo resucitaria unas instrucciones viejas.
 */
export interface EstadoDeConversacion {
  /**
   * Cada `user` lleva pegada su marca (`marcas.ts`): de quien es cada trozo. No
   * va en el objeto, asi que el JSON del hilo la lleva aparte (`estado.marcas`,
   * en `hilos.ts`), y una copia que no pase por `copiaMarcada` la pierde.
   */
  mensajes: Mensaje[];
  /** Como acabo el ultimo turno si no acabo bien: el siguiente se lo dice al modelo. */
  corte: ComoSeCorto | null;
  /**
   * De quien era ese turno cortado y si llego a tocar algo: sin esto, retomar
   * con el modelo de antes le diria que el turno muerto de otro era suyo. Solo
   * va con `corte`. Los hilos de antes del 27-09 no lo traen, y se les sigue
   * avisando como entonces.
   */
  turnoCortado?: TurnoCortado;
  /**
   * El ultimo turno se quedo sin pasos antes de cerrar: de quien era y si llego a
   * tocar algo. El siguiente se lo dice al modelo (`TRAS_UN_CORTE.pasos...`), tambien
   * al retomar. Aparte de `corte`, y no como un valor mas suyo, para que una version
   * de antes del 11-11 que lea el hilo lo ignore (zod quita lo que no conoce) en vez de
   * rechazarlo entero por un `corte` que no sabe leer. Va sin `corte`.
   */
  sinPasos?: TurnoCortado;
  /**
   * Quien escribio la ultima respuesta del asistente, que no siempre es el que
   * estaba puesto: si el ultimo turno murio sin contestar, es el de antes.
   * Retomar con otro se le dice al nuevo (`notaDeCambioDeModelo`). No va si
   * nadie ha contestado aun; los hilos de antes del 25-09 tampoco lo traen, y
   * los de antes del 27-09 guardaban el que estaba puesto.
   */
  modelo?: string;
  /**
   * Si el ultimo turno fue en modo plan. Retomar en el otro se le dice
   * (`notaDeCambioDeModo`). Los hilos de antes del 25-09 por la noche no lo traen.
   */
  soloPlan?: boolean;
  /**
   * Los puntos de la conversacion, con el mensaje del usuario del que son
   * (su indice en `mensajes`): retomarla trae los botones de deshacer, y
   * `repasar` pinta cada uno detras de su mensaje. Desde el 25-09 a medianoche.
   * Solo los de mensajes que siguen en el historial: los de un turno que
   * `podar` se llevo no van. Un hilo guardado antes del 28-09 que llego a
   * podarse puede traerlos colgados de otro mensaje (el indice no se movia), y
   * no hay forma fiable de saber cual: no se reparan.
   */
  puntos?: Array<{ punto: string; mensaje: number; antesDe: string }>;
  /** Lo deshecho que el modelo aun no sabe: se guarda al deshacer, y el turno siguiente se lo dice. */
  deshecho?: Deshecho;
  /**
   * Lo que cada escritura le hizo a su archivo, con la posicion de su resultado
   * (`tool`) en `mensajes`: el «+10 −13» y el diff de la ventana al retomar. La
   * posicion se rehace en cada guardado, asi que `podar` no la descuadra. Desde
   * el 03-11-2026; sin esto, las filas salen sin cuentas.
   */
  cambios?: Array<{ mensaje: number; cambio: CambioDeArchivo }>;
  /**
   * Cuando escribio la persona cada mensaje suyo (ISO), con su posicion en
   * `mensajes`: el «Hace 26 minutos» de la ventana al reabrir el hilo (usuario,
   * 18-11-2026, con una captura de Claude Code). Como `cambios`, la posicion se
   * rehace en cada guardado. En uno juntado (`juntado`), la del ultimo que
   * escribio. Solo para la ventana: no llega al modelo. Desde el 18-11-2026.
   */
  horas?: Array<{ mensaje: number; cuando: string }>;
  /**
   * Checkpoint de auto-compactacion (indice 0-based sobre `mensajes` y resumen
   * anclado). Opcional: hilos de versiones anteriores no lo traen.
   */
  compactacion?: EstadoDeCompactacion;
}

export class Conversacion implements Motor {
  /**
   * El historial. Cada `user` es `MensajeMarcado`: dice quien escribio cada trozo
   * (`marcas.ts`), y solo entra por `mensajeDe`, `delBucle` o `anadir`.
   */
  readonly mensajes: MensajeDelHistorial[];
  /** El bloque de notas del proyecto, leido UNA vez por conversacion. null = sin leer aun. */
  private notas: string | null = null;
  /**
   * Lo aprendido por el modelo de ahora (`oficio/oficio.ts`), y de que modelo es:
   * lo que le sirve a uno no es de otro, y por eso se vuelve a pedir al cambiar.
   */
  private oficio = "";
  private oficioDe: string | null = null;
  /**
   * Las reglas del proyecto (`escuadron.json`), tambien una vez por
   * conversacion. Solo restringen: ver `permisos.ts`.
   */
  private reglas: Reglas | null = null;
  /**
   * Comando de verificacion propuesto automaticamente (package.json / pyproject.toml)
   * cuando `escuadron.json` no fija `verificar`. Se detecta una vez por conversacion
   * para no mover `mensajes[0]`.
   */
  private verificarDetectado: string | null | undefined = undefined;
  /**
   * El contador del turno en marcha, si hay una peticion al modelo a medias y
   * si ya se ejecuto algo que no solo lee.
   *
   * Existe para `gastoAlCortar` y `pudoTocarAlCortar`: la CLI atiende el Ctrl+C
   * FUERA del turno, y con esto como variables locales de `turno()` no habia
   * forma de decir lo gastado ni lo que quedo en el disco al cortar.
   */
  private enCurso: { contador: Contador; pidiendo: boolean; pudoTocar: boolean } | null = null;
  /** Como acabo el turno anterior, si no acabo bien, y de quien era. Lo lee el siguiente. */
  private corte: Corte | null = null;
  /**
   * Quien escribio la ultima respuesta del asistente: si el turno siguiente va
   * con otro, el aviso lo nombra a el. No es el modelo que estaba puesto al
   * cambiar: un turno puede morir sin que su modelo conteste. null = nadie aun.
   */
  private ultimoQueContesto: string | null = null;
  /**
   * El aviso de cambio de modelo de este turno mientras su modelo no conteste:
   * en que mensaje y en que posicion quedo, para retirarlo si el turno muere
   * antes (`retirarAvisoSinContestar`).
   */
  private avisoSinContestar: { mensaje: MensajeMarcado; desde: number; texto: string } | null = null;
  /** Si el turno anterior fue en modo plan: si el siguiente va en el otro, se le dice. null = ninguno aun. */
  private ultimoModo: boolean | null = null;
  /**
   * Los puntos de ESTA conversacion, con el mensaje del que son: a donde deja
   * volver `volverA`. El almacen tiene mas (otras sesiones, la CLI) y la red
   * vuelve a cualquiera; detras hay un `reset --hard` sobre la carpeta de
   * alguien, y una ventana no puede pedir uno que nadie le ha ensenado. Van
   * con el hilo (`estado`), y retomarlo los trae.
   *
   * `mensaje` es una posicion en el historial (contada como en `estado`), y se
   * mueve cuando `podar` se lleva turnos del principio. Negativa: `podar` ya se
   * llevo ese mensaje. Ese punto sigue valiendo en vivo --la ventana aun ensena
   * su boton, pintado con el evento `punto`--, pero no se guarda: no cuelga de
   * nada que el hilo traiga.
   */
  private readonly puntosPropios = new Map<string, { mensaje: number; antesDe: string }>();
  /**
   * Los rescates de lo deshecho desde el ultimo turno --volver a uno es
   * rehacer--, con lo que habia deshecho cuando se tomo. Se vacia al empezar un
   * turno: rehacer despues se llevaria lo que ese turno escribio, y la nota que
   * ya se le dio al modelo quedaria mintiendo.
   */
  private readonly rescates = new Map<string, Deshecho | null>();
  /** Lo deshecho desde el ultimo turno. Lo lee el siguiente. */
  private deshecho: Deshecho | null = null;
  /**
   * Lo que cada escritura le hizo a su archivo, colgado de su mensaje `tool`:
   * va con el hilo (`estado`), y retomarlo repinta el «+10 −13» y el diff.
   *
   * Del mensaje mismo, no de su id ni de su posicion. [visto, 03-11, con un
   * proveedor de mentira que numeraba cada respuesta desde cero, «c00»] Por id,
   * los repetidos no se sabian de quien eran y el hilo salia sin una cuenta; y la
   * posicion la mueve `podar`. El mensaje no se sustituye nunca (encoger lo
   * recorta en su sitio, `podar` lo quita entero), y lo que se va se va con el.
   */
  private readonly cambioDe = new WeakMap<Mensaje, CambioDeArchivo>();
  /** Cuando escribio la persona cada mensaje suyo (`EstadoDeConversacion.horas`), por el mensaje: `podar` no lo descuadra. */
  private readonly horaDe = new WeakMap<Mensaje, string>();
  /** Bloque de memoria persistente de este proyecto, cargado una vez por conversacion. null = sin cargar aun. */
  private memoriaProyecto: string | null = null;
  /** Indice saneado de skills locales del usuario, cargado una vez por conversacion. null = sin cargar aun. */
  private skillsUsuario: string | null = null;
  /** Dominios aprobados con «siempre» para `leer_url` durante esta conversacion (no se persiste en disco). */
  private readonly dominiosAprobados = new Set<string>();
  /** Foto resumida del proyecto y git al empezar el turno; vacia si no hay archivos ni repo o con ESCUADRON_SIN_MAPA=1. */
  private mapa = "";
  /** Huella del mapa enviada en el turno anterior para emitir solo micro-deltas en turnos 2+. */
  private huellaMapa: HuellaDelMapa | null = null;
  /** Modelo y permiso con los que se sello `mensajes[0]` en modo inmutable. */
  private prefijoSellado: { modelo: string; conPermiso: boolean } | null = null;
  /** Carpetas externas ya anunciadas en el bloque de turno (para no repetirlas ni mutar `mensajes[0]`). */
  private readonly carpetasAnunciadas = new Set<string>();
  /** Si la memoria del proyecto cambio en esta sesion y conviene refrescar `mensajes[0]` al compactar. */
  private memoriaModificadaEnSesion = false;
  /** Estado de ventana de contexto y auto-compactacion. */
  private readonly contexto: EstadoDeContexto = {
    compactacion: null,
    ultimoUsoEntrada: null,
    contextoDescubierto: null,
    rechazosProactivos: 0,
    charsAlRechazarProactivo: null,
  };

  /** Navegador headless caliente bajo demanda para `ver_pagina`, cerrado con la conversacion. */
  private sesionBrowser: SesionBrowser | null;

  constructor(
    readonly caja: Caja,
    private pedir: Pedir,
    private modeloActual = "(sin modelo)",
    /**
     * La red de seguridad: el punto de retorno. Opcional a proposito: las
     * pruebas del bucle no necesitan git, y crear repositorios de verdad en
     * cada una seria lento y ensuciaria la maquina. La CLI si la pasa.
     */
    private readonly red: RedDeSeguridad | null = null,
    /** De donde sale el oficio. Sin esto no se lee nada: las pruebas no miran el disco de nadie. */
    private readonly fuenteDeOficio: FuenteDeOficio | null = null,
    /** De donde sale la memoria persistente de este proyecto. Sin esto no se lee ni escribe disco. */
    private readonly almacenDeMemoria: AlmacenDeMemoria | null = null,
    /** De donde salen los skills locales del usuario. Sin esto no se lee disco (pruebas/banco aislados). */
    private readonly fuenteDeSkills: FuenteDeSkills | null = null,
    /** Sesion de navegador inyectable para pruebas; por defecto se crea perezosamente en la 1.a llamada a `ver_pagina`. */
    sesionBrowser: SesionBrowser | null = null,
  ) {
    this.sesionBrowser = sesionBrowser;
    this.mensajes = [{ role: "system", content: sistemaBase() }];
    // La app tiene una caja por carpeta y una conversacion nueva cada vez: lo que
    // dejo en segundo plano la anterior, y su `cd`, no son de esta. Ni lo que la
    // persona dejo tocar fuera «sin volver a preguntar»: era para aquella.
    caja.reiniciarShell();
    caja.olvidarAprobadas();
  }

  private obtenerSesionBrowser(): SesionBrowser {
    this.sesionBrowser ??= new SesionBrowser();
    return this.sesionBrowser;
  }

  private get empezada(): boolean {
    return this.mensajes.length > 1;
  }

  /** El modelo al que se le pide, y a cuyo nombre van los tokens y el gasto. */
  get modelo(): string {
    return this.modeloActual;
  }

  /**
   * Cambia de modelo para los turnos que vengan, sin cambiar de conversacion:
   * el nuevo recibe el historial entero (es texto de la API, no de un modelo).
   * Solo entre turnos: a mitad, las cuentas de un mismo turno quedarian a
   * nombre de dos modelos, y el precio de `ESCUADRON_PRECIOS`, mal aplicado.
   */
  cambiarModelo(modelo: string, pedir: Pedir): void {
    if (this.enCurso) throw new Error("hay un turno en marcha: el modelo se cambia entre turnos");
    // Que se avisa no se decide aqui sino al empezar el turno, contra quien
    // escribio de verdad la ultima respuesta (`ultimoQueContesto`): a -> b -> c
    // es "de a a c", a -> b -> a no es nada, y un b cuyo turno murio sin
    // contestar tampoco cuenta. Antes de que nadie conteste no hay nada que avisar.
    this.modeloActual = modelo;
    this.pedir = pedir;
    this.contexto.ultimoUsoEntrada = null;
    this.contexto.contextoDescubierto = null;
  }

  /**
   * Por que esta conversacion no dejara puntos de retorno, o null si los dejara
   * (hasta que algo falle: un `motivo` de la red la apaga para el resto del
   * proceso). Lo ensena la ficha de la carpeta: deshacer no se promete en falso.
   */
  get sinPuntos(): string | null {
    if (!this.red) return "esta conversación no guarda puntos de retorno";
    if (this.red.motivo) return this.red.motivo;
    if (this.red.disponible === false) return "no hay git en este equipo, y los puntos de retorno lo necesitan";
    return null;
  }

  /**
   * Lo que el agente puede hacer en esta carpeta, para el inicio de la ventana.
   * Se lee cada vez (el `escuadron.json` puede cambiar entre conversaciones) y de
   * la caja de verdad, no de la carpeta que se pidio: es la raiz la que manda en
   * `resolver`. Lo aprobado para siempre llega de la sesion, que es quien lo
   * guarda y lo lee (`aprobados.ts`). Vivia en `Sesion.ficha`: ahora la dice el
   * motor, porque otro (el de Claude Code) no cumple nada de esto.
   */
  ficha(aprobados: string[]): FichaDeCarpeta {
    const { raiz } = this.caja;
    const reglas = leerReglas(raiz);
    return {
      raiz,
      programas: [...PERMITIDOS],
      aprobados,
      nodeEncerrado: banderasDeCaja(raiz).length > 0,
      deshacer: this.sinPuntos,
      prohibe: reglas.deny,
      ...(reglas.verificar ? { verificar: reglas.verificar } : {}),
    };
  }

  /**
   * Al dejar esta conversacion (otra nueva, cambiar de carpeta, cerrar la app):
   * lo que dejo en segundo plano muere con ella, y el `cd` vuelve a la raiz. La
   * caja es de la carpeta y la usara la siguiente: sin esto, un servidor que
   * lanzo seguia con su puerto cogido hasta cerrar la app.
   */
  cerrar(): void {
    this.caja.reiniciarShell();
    this.caja.cerrarVision();
    this.sesionBrowser?.cerrar();
    this.sesionBrowser = null;
  }

  /** Por que no se puede volver a ese punto ahora, o "" si se puede. */
  private motivoParaNoVolver(punto: string): string {
    if (this.enCurso) return "hay un turno en marcha: se deshace entre turnos";
    if (!this.red) return "esta conversacion no tiene puntos de retorno (sin red no hay deshacer)";
    if (!this.puntosPropios.has(punto) && !this.rescates.has(punto)) {
      return "ese punto no es de esta conversacion, o ya no se puede volver a el";
    }
    return "";
  }

  /**
   * Lo que cambiaria volver a ese punto, para ensenarlo antes de confirmar. No
   * toca la carpeta: compara en el indice del repositorio en la sombra.
   */
  cambiosAlVolver(punto: string): { cambios: ResumenDeCambios } | { motivo: string } {
    const motivo = this.motivoParaNoVolver(punto);
    if (motivo) return { motivo };
    const cambios = this.red!.cambiosDesde(punto);
    return { cambios: { ...cambios, texto: describirCambios(cambios) } };
  }

  /**
   * Devuelve la carpeta a un punto de esta conversacion (deshacer), o a un
   * rescate de lo deshecho desde el ultimo turno (rehacer). Solo entre turnos:
   * el de ahora estaria escribiendo en ella. La conversacion no cambia; el
   * turno siguiente se lo dice al modelo (`notaDeDeshacer`).
   */
  volverA(punto: string): Vuelta {
    const motivo = this.motivoParaNoVolver(punto);
    if (motivo) return { motivo };
    const red = this.red!;
    // Antes de volver: despues la carpeta ya es la del punto, y no queda diferencia que contar.
    const cambios = red.cambiosDesde(punto);
    const rescate = red.volverA(punto);
    if (!rescate) return { motivo: red.motivoAlVolver || "git no pudo volver (sin detalle)" };
    const resumen = { ...cambios, texto: describirCambios(cambios) };

    if (this.rescates.has(punto)) {
      // Rehacer deja la carpeta como cuando se tomo ese rescate: lo que habia
      // que decirle al modelo es lo de entonces. El rescate que acaba de
      // guardar `red.volverA` no se ofrece: para eso esta otra vez el boton.
      this.deshecho = this.rescates.get(punto) ?? null;
      this.rescates.delete(punto);
      return { tipo: "rehecho", rescate: punto, cambios: resumen };
    }
    const antes = this.deshecho;
    this.rescates.set(rescate, antes);
    const rutas = [...new Set([...(antes?.rutas ?? []), ...cambios.rutas])];
    this.deshecho = {
      antesDe: this.puntosPropios.get(punto)!.antesDe,
      rutas: rutas.slice(0, TOPE_RUTAS),
      hayMas: Boolean(antes?.hayMas) || cambios.archivos > cambios.rutas.length || rutas.length > TOPE_RUTAS,
    };
    return { tipo: "deshecho", rescate, antesDe: this.deshecho.antesDe, cambios: resumen };
  }

  /**
   * Lo gastado hasta ahora, para ensenarlo si se corta a mitad de turno. null si
   * no ha empezado ninguno.
   *
   * [medido por el usuario, 14-09-2026] Los dos Ctrl+C de la CLI salian sin la
   * linea de tokens, y cortar es justo cuando uno quiere saber lo que costo.
   */
  gastoAlCortar(): string | null {
    if (!this.enCurso) return null;
    return describirAlCortar(this.enCurso.contador, this.enCurso.pidiendo, this.modelo);
  }

  /**
   * Si el turno en marcha llego a ejecutar algo que no solo lee: lo que decide
   * si al cortar se puede decir que lo hecho sigue en el disco. false si no hay
   * turno en marcha --el que acabo ya lo dijo en su cierre--.
   */
  pudoTocarAlCortar(): boolean {
    return this.enCurso?.pudoTocar ?? false;
  }

  /**
   * La conversacion para guardarla, o null si no hay nada que guardar: antes
   * del primer turno, o DURANTE uno, que es cuando puede haber llamadas sin su
   * `tool` y retomarla seria un 400. Una copia: guardar a disco no puede
   * llevarse una lista que el turno siguiente siga escribiendo.
   */
  estado(): EstadoDeConversacion | null {
    if (!this.empezada || this.enCurso) return null;
    // Sin los de un turno que `podar` ya se llevo: su posicion es negativa, y en
    // disco `leerHilo` rechazaria el hilo ENTERO por un boton que no tiene
    // debajo de que mensaje salir.
    const puntos = [...this.puntosPropios]
      .filter(([, de]) => de.mensaje >= 0)
      .map(([punto, de]) => ({ punto, ...de }));
    const mensajes = this.mensajes.slice(1);
    // Por la posicion de AHORA, que es la que tendra en el hilo: se rehace en cada guardado.
    const cambios = mensajes.flatMap((mensaje, i) => {
      const cambio = this.cambioDe.get(mensaje);
      return cambio ? [{ mensaje: i, cambio }] : [];
    });
    const horas = mensajes.flatMap((mensaje, i) => {
      const cuando = this.horaDe.get(mensaje);
      return cuando ? [{ mensaje: i, cuando }] : [];
    });
    const compactacion =
      this.contexto.compactacion !== null &&
      this.contexto.compactacion.desde >= 1 &&
      this.contexto.compactacion.desde <= this.mensajes.length
        ? { desde: this.contexto.compactacion.desde - 1, resumen: this.contexto.compactacion.resumen }
        : undefined;
    // Agotar los pasos va aparte de `corte` (ver `sinPasos`).
    const como = this.corte?.como ?? null;
    const corte = como === "usuario" || como === "error" ? como : null;
    const turno = this.corte?.turno ?? null;
    return {
      // Cada copia con la marca de su original (`marcas.ts`): `structuredClone` la perderia.
      mensajes: copiaMarcada(mensajes),
      ...structuredClone({
        corte,
        ...(corte !== null && turno ? { turnoCortado: turno } : {}),
        ...(como === "pasos" && turno ? { sinPasos: turno } : {}),
        ...(this.ultimoQueContesto !== null ? { modelo: this.ultimoQueContesto } : {}),
        ...(this.ultimoModo !== null ? { soloPlan: this.ultimoModo } : {}),
        ...(puntos.length ? { puntos } : {}),
        ...(this.deshecho ? { deshecho: this.deshecho } : {}),
        ...(cambios.length ? { cambios } : {}),
        ...(horas.length ? { horas } : {}),
        ...(compactacion ? { compactacion } : {}),
      }),
    };
  }

  /**
   * Mete una conversacion guardada, para que el turno siguiente la continue.
   * Solo antes del primer turno, y solo si el historial es valido para la API
   * y cada mensaje del usuario dice quien lo escribio: lo que viene de disco no
   * se da por bueno. Las marcas las pone `leerHilo` (`hilos.ts`), tambien a un
   * hilo de antes de que las hubiera; aqui no se adivinan.
   */
  retomar(estado: EstadoDeConversacion): void {
    if (this.empezada) throw new Error("retomar solo vale antes del primer turno");
    if (estado.mensajes[0]?.role !== "user") throw new Error("el hilo no empieza por un mensaje del usuario");
    const roto = historialRoto(estado.mensajes) || marcasRotas(estado.mensajes) || resultadosRotos(estado.mensajes);
    if (roto) throw new Error(`el hilo no se puede retomar: ${roto}`);
    const copia = copiaMarcada(estado.mensajes);
    this.mensajes.push(...copia);
    if (estado.compactacion) {
      const { desde, resumen } = estado.compactacion;
      if (
        !Number.isInteger(desde) ||
        desde < 0 ||
        desde > copia.length ||
        !resumen.trim() ||
        resumen.length > TOPE_RESUMEN ||
        !esFronteraLimpia(this.mensajes, desde + 1)
      ) {
        this.mensajes.splice(1);
        throw new Error(`el hilo no se puede retomar: compactacion invalida (${desde})`);
      }
      this.contexto.compactacion = { desde: desde + 1, resumen };
    }
    // Cada cambio, a su resultado; uno que no apunte a un `tool` no se toma (lo de disco no se da por bueno).
    for (const { mensaje, cambio } of estado.cambios ?? []) {
      const respuesta = copia[mensaje];
      if (respuesta?.role === "tool") this.cambioDe.set(respuesta, structuredClone(cambio));
    }
    // Cada hora, a un mensaje de la persona; la que apunte a otro no se toma.
    for (const { mensaje, cuando } of estado.horas ?? []) {
      const escrito = copia[mensaje];
      if (escrito?.role === "user" && !loEscribioElBucle(escrito)) this.horaDe.set(escrito, cuando);
    }
    // Sin `turnoCortado` (un hilo de antes del 27-09), el aviso de siempre.
    this.corte = estado.corte
      ? { como: estado.corte, turno: estado.turnoCortado ? { ...estado.turnoCortado } : null }
      : estado.sinPasos
        ? { como: "pasos", turno: { ...estado.sinPasos } }
        : null;
    // Si es otro que el de ahora, el turno siguiente se lo dice.
    this.ultimoQueContesto = estado.modelo ?? null;
    if (estado.soloPlan !== undefined) this.ultimoModo = estado.soloPlan;
    // Los puntos vuelven con el hilo, pero solo los que cuelgan de un mensaje
    // del usuario: lo de disco no se da por bueno. Que existan en el almacen lo
    // mira la red al volver.
    for (const { punto, mensaje, antesDe } of estado.puntos ?? []) {
      if (estado.mensajes[mensaje]?.role === "user") this.puntosPropios.set(punto, { mensaje, antesDe });
    }
    this.deshecho = estado.deshecho ? structuredClone(estado.deshecho) : null;
    // Sin huella persistida del proceso anterior: el primer turno retomado reinicia
    // la huella del mapa limpiamente y sella su prefijo con el modelo vigente.
    this.huellaMapa = null;
    this.prefijoSellado = null;
    this.verificarDetectado = undefined;
    this.carpetasAnunciadas.clear();
    this.memoriaModificadaEnSesion = false;
  }

  private datosDeSistema(conPermiso: boolean) {
    return {
      modelo: this.modelo,
      conPermiso,
      raiz: this.caja.raiz,
      carpetasPermitidas: this.caja.carpetasPermitidas,
      reglas: this.reglas,
      verificarDetectado: this.verificarDetectado ?? null,
      oficio: this.oficio,
      memoriaProyecto: this.memoriaProyecto,
      skillsUsuario: this.skillsUsuario,
      notas: this.notas,
    };
  }

  /**
   * Refresca `memoriaProyecto` en `mensajes[0]` SOLO tras aceptar una compactacion
   * cuando hubo cambios de memoria en esta sesion: asi una nota borrada no resucita
   * cuando la compactacion recorta las llamadas `memoria`.
   */
  private refrescarSistemaTrasCompactar(conPermiso: boolean): void {
    if (!this.memoriaModificadaEnSesion || !this.almacenDeMemoria) return;
    const cargada = this.almacenDeMemoria.cargar(this.caja.raiz);
    this.memoriaProyecto = cargada?.texto ?? "";
    this.memoriaModificadaEnSesion = false;
    this.mensajes[0] = { role: "system", content: construirSistemaInmutable(this.datosDeSistema(conPermiso)) };
    this.prefijoSellado = { modelo: this.modelo, conPermiso };
  }

  private sistemaDelTurno(maxPasos: number, soloPlan: boolean, conPermiso = false): void {
    if (!prefijoDinamico()) {
      if (
        this.prefijoSellado !== null &&
        this.prefijoSellado.modelo === this.modelo &&
        this.prefijoSellado.conPermiso === conPermiso
      ) {
        return;
      }
      this.mensajes[0] = { role: "system", content: construirSistemaInmutable(this.datosDeSistema(conPermiso)) };
      this.prefijoSellado = { modelo: this.modelo, conPermiso };
      return;
    }

    this.prefijoSellado = null;
    this.mensajes[0] = {
      role: "system",
      content: construirSistemaDinamico({
        ...this.datosDeSistema(conPermiso),
        maxPasos,
        soloPlan,
        mapa: this.mapa,
      }),
    };
  }

  /** Un turno del usuario. Devuelve el resumen final, o null si no cerro. */
  async turno(texto: string, opciones: OpcionesDeTurno = {}): Promise<string | null> {
    try {
      return await this.turnoEnMarcha(texto, opciones);
    } finally {
      // Terminado el turno no queda nada "en marcha", salga por donde salga.
      // [auditoria, 14-09-2026] Sin esto, un Ctrl+C entre dos turnos ensenaria
      // el gasto del anterior como si fuera el de ahora.
      this.enCurso = null;
      this.retirarAvisoSinContestar();
      // `Vision` se queda tibia entre turnos para evitar el cold start (~3,9 s) en el
      // siguiente mensaje. Se cierra por inactividad (`reposoMs = 60_000`), al cerrar la
      // conversacion (`Conversacion.cerrar()`), en `app.ts`/`cli.ts`/`medir.js`, en
      // `pruebas/banco.ts` y en `process.on("exit")` del worker Python.
    }
  }

  /**
   * Quita el aviso de cambio de modelo de un turno que acabo sin que su modelo
   * contestara (un corte, un fallo del proveedor). Se queda el mensaje de la
   * persona; se va solo el texto que puso el bucle, en la posicion en que lo
   * puso. Si el turno siguiente va con otro modelo, el aviso se rehace contra
   * quien contesto de verdad (`ultimoQueContesto`); y si va con el de antes, no
   * hay nada que avisar.
   *
   * [visto en un hilo del usuario, 25-09-2026] Sin esto, el mensaje del turno
   * muerto se quedaba el ultimo con su aviso dentro, el siguiente se juntaba
   * con el, y GLM 5.3 leia "desde este mensaje contestas tu, glm-5.3-flash".
   */
  private retirarAvisoSinContestar(): void {
    const aviso = this.avisoSinContestar;
    this.avisoSinContestar = null;
    if (!aviso) return;
    const { mensaje, desde, texto } = aviso;
    // Nada toca el contenido de un mensaje del usuario a mitad de turno (`podar`
    // quita turnos enteros y `encogerResultadosViejos` solo recorta `tool` y los
    // argumentos de las escrituras), asi que sigue donde se puso. Si no, no se
    // toca: lo que se quita es el trozo del bucle que se puso, y solo ese.
    quitarDelBucle(mensaje, desde, texto);
  }

  /** Ejecuta la herramienta integrada `memoria` respetando modo plan y refresco de prefijo. */
  private ejecutarMemoria(args: unknown, soloPlan: boolean, dinamico: boolean): Resultado {
    if (memoriaApagada() || this.almacenDeMemoria === null) {
      return fallido("ERROR: la memoria persistente de proyecto no esta activa en esta sesion.");
    }
    const revisado = HERRAMIENTAS.memoria.args.safeParse(args);
    if (!revisado.success) {
      const fallos = revisado.error.issues
        .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
        .join("; ");
      return fallido(`ERROR: los argumentos de 'memoria' no valen -- ${fallos}.`);
    }
    const mArgs = revisado.data as {
      accion: "listar" | "guardar" | "borrar";
      id?: string;
      categoria?: CategoriaDeMemoria;
      texto?: string;
      ancla?: string;
    };
    if (soloPlan && mArgs.accion !== "listar") {
      return fallido(
        "ERROR: estas en MODO PLAN: solo puedes listar la memoria del proyecto (`accion: \"listar\"`), " +
          "no guardar ni borrar notas.",
      );
    }
    if (mArgs.accion === "listar") {
      return bien(this.almacenDeMemoria.listar(this.caja.raiz));
    }
    if (mArgs.accion === "borrar") {
      const id = mArgs.id!;
      const borro = this.almacenDeMemoria.borrar(this.caja.raiz, id);
      if (borro) {
        if (dinamico) this.memoriaProyecto = null;
        else this.memoriaModificadaEnSesion = true;
      }
      return borro
        ? bien(`Nota '${id}' borrada de la memoria del proyecto.`)
        : fallido(`ERROR: no existe ninguna nota con id '${id}' en la memoria de este proyecto.`);
    }
    const guardado = this.almacenDeMemoria.guardar(this.caja.raiz, {
      id: mArgs.id!,
      categoria: mArgs.categoria!,
      texto: mArgs.texto!,
      ...(mArgs.ancla !== undefined ? { ancla: mArgs.ancla } : {}),
      origen: "agente",
    });
    if ("error" in guardado) return fallido(`ERROR: ${guardado.error}`);
    if (dinamico) this.memoriaProyecto = null;
    else this.memoriaModificadaEnSesion = true;
    return bien(
      `Nota '${mArgs.id!}' ${guardado.accion} en la memoria del proyecto (${guardado.total} nota(s) guardadas).`,
    );
  }

  /** Ejecuta la herramienta integrada `leer_skill` sobre los skills locales del usuario. */
  private ejecutarLeerSkill(args: unknown): Resultado {
    if (skillsApagadas()) {
      return fallido("ERROR: los skills del usuario (`leer_skill`) estan desactivados en esta sesion.");
    }
    const revisado = HERRAMIENTAS.leer_skill.args.safeParse(args);
    if (!revisado.success) {
      const fallos = revisado.error.issues
        .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
        .join("; ");
      return fallido(`ERROR: los argumentos de 'leer_skill' no valen -- ${fallos}.`);
    }
    const sArgs = revisado.data as { nombre: string };
    if (this.fuenteDeSkills === null) {
      return fallido("ERROR: no hay skills del usuario disponibles en esta sesion.");
    }
    return this.fuenteDeSkills.leer(sArgs.nombre);
  }

  /**
   * Relee `escuadron.json` desde disco (rapido si no existe) para que cambios
   * hechos por el usuario a mitad de sesion o turno se obedezcan en el acto.
   */
  private reglasActuales(): Reglas {
    const reglas = leerReglas(this.caja.raiz);
    this.reglas = reglas;
    return reglas;
  }

  /** Ejecuta el subagente de investigacion aislado `explorar` con control de corte y validacion. */
  private async correrExplorar(
    crudos: Record<string, unknown>,
    contador: Contador,
    senal?: AbortSignal,
  ): Promise<Resultado | null> {
    if (explorarApagado()) {
      return fallido("ERROR: el subagente `explorar` esta desactivado en esta sesion.");
    }
    const revisado = HERRAMIENTAS.explorar.args.safeParse(crudos);
    if (!revisado.success) {
      const fallos = revisado.error.issues
        .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
        .join("; ");
      return fallido(`ERROR: los argumentos de 'explorar' no valen -- ${fallos}.`);
    }
    const eArgs = revisado.data as {
      pregunta: string;
      enfoque?: string;
      profundidad?: ProfundidadDeExplorar;
    };
    try {
      return await ejecutarExplorar({
        caja: this.caja,
        pedir: this.pedir,
        pregunta: eArgs.pregunta,
        ...(eArgs.enfoque !== undefined ? { enfoque: eArgs.enfoque } : {}),
        ...(eArgs.profundidad !== undefined ? { profundidad: eArgs.profundidad } : {}),
        reglas: () => this.reglasActuales(),
        mapa: this.mapa,
        ...(senal ? { senal } : {}),
        contador,
      });
    } catch (error) {
      if (senal?.aborted === true) return null;
      return fallido(`ERROR en 'explorar': ${(error as Error).message}`);
    }
  }

  private async turnoEnMarcha(texto: string, opciones: OpcionesDeTurno): Promise<string | null> {
    const maxPasos = opciones.maxPasos ?? MAX_PASOS;
    const alEvento = opciones.alEvento ?? alVacio;

    // Las costumbres de la casa, antes de la primera palabra. Una vez por
    // conversacion: releerlas en cada turno es pagar disco por nada, y avisar
    // en cada turno es un aviso que se acaba ignorando.
    let notasNuevas: ReturnType<typeof leerNotas> | null = null;
    if (this.notas === null) {
      notasNuevas = leerNotas(this.caja.raiz);
      this.notas = paraElSistema(notasNuevas);
    }
    // Las reglas de `escuadron.json` se releen al empezar cada turno y antes de
    // cada herramienta: si el usuario edita el archivo en disco, se obedece al acto.
    const reglas = this.reglasActuales();
    if (this.verificarDetectado === undefined) {
      this.verificarDetectado = detectarVerificacionDelProyecto(this.caja.raiz, reglas.deny);
    }

    // Como las notas: una vez por conversacion y al cambiar de modelo, y se dice.
    if (this.fuenteDeOficio && this.oficioDe !== this.modelo) {
      this.oficioDe = this.modelo;
      const cargado = this.fuenteDeOficio(this.modelo);
      this.oficio = cargado?.texto ?? "";
      if (cargado?.aviso) alEvento({ tipo: "aviso", texto: cargado.aviso });
    }

    // Memoria persistente de este proyecto (separada del oficio): una vez por
    // conversacion (o refrescada entre turnos si se actualizo con `memoria`).
    if (this.almacenDeMemoria && this.memoriaProyecto === null) {
      const cargada = this.almacenDeMemoria.cargar(this.caja.raiz);
      this.memoriaProyecto = cargada?.texto ?? "";
      if (cargada?.aviso) alEvento({ tipo: "aviso", texto: cargada.aviso });
    }

    // Indice de skills locales del usuario: una vez por conversacion para
    // mantener `mensajes[0]` 100 % inmutable (0 lineas si no hay skills).
    if (this.fuenteDeSkills && this.skillsUsuario === null) {
      const cargados = this.fuenteDeSkills.cargar();
      this.skillsUsuario = cargados?.texto ?? "";
      if (cargados?.aviso) alEvento({ tipo: "aviso", texto: cargados.aviso });
    }

    // Foto al empezar el turno: en memoria siempre esta al dia (para `explorar`),
    // y en modo inmutable solo el turno 1 lleva el mapa completo y turnos 2+
    // reciben un micro-delta si cambio la huella respecto al turno anterior.
    const dinamico = prefijoDinamico();
    const conPermiso = Boolean(opciones.permiso);
    const mapaLeido = mapaApagado() ? null : leerMapa(this.caja.raiz, this.caja.plazoGitMs);
    this.mapa = mapaLeido !== null ? mapaParaElSistema(mapaLeido) : "";

    const enModoPlan = Boolean(opciones.soloPlan);
    this.sistemaDelTurno(maxPasos, enModoPlan, conPermiso);

    const carpetasDelTurno = this.caja.carpetasPermitidas;
    const estadoEfimero: EstadoEfimeroDelTurno | null = dinamico
      ? null
      : {
          soloPlan: enModoPlan,
          maxPasos,
          ...(carpetasDelTurno.length > 0 ? { carpetasPermitidas: carpetasDelTurno } : {}),
        };

    const primero = !this.empezada;
    const ultimo = this.mensajes.at(-1);
    // El turno anterior murio sin que el modelo contestara: su mensaje se
    // quedo el ultimo, y este se junta con el (abajo).
    const juntado = !primero && ultimo?.role === "user";
    const { cambio, notas, apertura, nuevaHuellaMapa } = construirNotasDelTurno({
      dinamico,
      raiz: this.caja.raiz,
      maxPasos,
      enModoPlan,
      carpetasDelTurno,
      carpetasAnunciadas: this.carpetasAnunciadas,
      mapaLeido,
      huellaMapa: this.huellaMapa,
      modelo: this.modelo,
      ultimoQueContesto: this.ultimoQueContesto,
      ultimoModo: this.ultimoModo,
      deshecho: this.deshecho,
      corte: this.corte,
      juntado,
    });
    this.huellaMapa = nuevaHuellaMapa;
    this.corte = null;
    this.ultimoModo = enModoPlan;
    this.deshecho = null;
    this.rescates.clear();

    if (primero) {
      this.mensajes.push(mensajeDe({ de: "bucle", texto: apertura }, { de: "persona", texto }));
    } else if (juntado) {
      // El turno anterior murio antes de que el modelo contestara (un corte, un
      // fallo del proveedor): su mensaje se quedo el ultimo. Otro detras serian
      // dos de usuario seguidos [SUPUESTO: hay plantillas de chat que exigen
      // alternar usuario y assistant y los rechazan; no se ha comprobado con el
      // proveedor de aqui]. Se junta en ese mismo, sin borrar lo que dijo.
      if (cambio) this.avisoSinContestar = { mensaje: ultimo, desde: ultimo.content.length + 2, texto: cambio };
      anadir(
        ultimo,
        { de: "bucle", texto: "\n\n" },
        ...notas,
        { de: "bucle", texto: "Mensaje nuevo del usuario: " },
        { de: "persona", texto },
      );
    } else {
      const mensaje = mensajeDe(...notas, { de: "persona", texto });
      this.mensajes.push(mensaje);
      if (cambio) this.avisoSinContestar = { mensaje, desde: 0, texto: cambio };
    }
    // `podar` se lleva turnos enteros del principio, y lo que queda retrocede
    // lo que quito: los puntos se mueven con sus mensajes. [medido, prueba en
    // rojo, 28-09-2026] Sin esto, al retomar el hilo cada boton salia bajo otro
    // mensaje o se perdia, y el de un turno ya podado, bajo el de uno que sigue.
    // Su hora va con el mensaje (nuevo o juntado, que es el ultimo): asi `podar` no la mueve.
    this.horaDe.set(this.mensajes.at(-1)!, new Date().toISOString());
    const compactacionActiva = opciones.compactar !== false && !compactacionApagada();
    if (!compactacionActiva) {
      const quitados = podar(this.mensajes, LIMITE_HISTORIAL);
      for (const de of this.puntosPropios.values()) de.mensaje -= quitados;
      if (quitados > 0) this.huellaMapa = null;
      if (this.contexto.compactacion !== null && quitados > 0) {
        const ajustado = this.contexto.compactacion.desde - quitados;
        this.contexto.compactacion = ajustado > 1 ? { ...this.contexto.compactacion, desde: ajustado } : null;
      }
    }
    // El mensaje del usuario de este turno, contado como en `estado` (sin el
    // sistema): de el colgara el punto. Siempre el ultimo, nuevo o juntado, y
    // `podar` no se lo lleva nunca; contado DESPUES de podar, que lo mueve.
    const mensajeDelTurno = this.mensajes.length - 2;

    alEvento({
      tipo: "inicio",
      modelo: this.modelo,
      carpeta: this.caja.raiz,
      pasos: maxPasos,
      permitidos: [...PERMITIDOS].sort(),
      soloPlan: enModoPlan,
    });

    // Lo que el archivo intentaba PERMITIR no se obedece, y se VE: callarlo
    // haria creer al usuario que su regla esta puesta, que es peor que no
    // tenerla. Mismo principio que el aviso de las notas.
    if (reglas.ignorado.length) {
      alEvento({
        tipo: "aviso",
        texto:
          `${NOMBRE_REGLAS} trae ${reglas.ignorado.length} regla(s) que intentan PERMITIR ` +
          `(${reglas.ignorado.slice(0, 3).join(", ")}): no se obedecen. Un archivo del ` +
          `proyecto solo puede restringir, nunca ampliar lo que el agente puede hacer.`,
      });
    }
    // Lo que se ve no se cuela: si el proyecto le mete instrucciones al
    // agente, la persona tiene que saber que entraron y de donde.
    if (notasNuevas?.archivos.length) {
      alEvento({
        tipo: "aviso",
        texto:
          `Leidas las notas del proyecto: ${notasNuevas.archivos.join(" y ")} ` +
          `(${notasNuevas.texto.length} caracteres${notasNuevas.recortado ? ", recortadas" : ""}).`,
      });
    }

    // Mientras esto sea false, en el turno solo se ha MIRADO (y quiza hecho un
    // `plan`): nada que toque el disco o ejecute. El texto que llegue asi es una
    // respuesta --a un saludo, a una pregunta que pedia leer antes, o una
    // pregunta suya antes de empezar--, no un agente que se distrae.
    let trabajando = false;
    let avisadoDelFinal = false;
    /** Ultimo `textoFin` emitido en este turno, para no repetirlo si `terminar` cierra con el mismo texto. */
    let ultimoTextoDelTurno: string | null = null;
    const estadoCierre = crearEstadoDeCierre(reglas.verificar ?? null);
    const rastreadorVision = new RastreadorDeVision(this.caja.raiz);
    const sinRastrearAlInicio = sinRastrearEnGit(this.caja.raiz, this.caja.plazoGitMs);
    /** Si ya se le dijo en este turno que una llamada suya llego como texto (`llamadaEnTexto`). */
    let dichoQueLlegoComoTexto = false;

    // `gastados` es el presupuesto de verdad y `regalados` el cupo de planes de
    // balde. El bucle va sobre la SUMA: aunque la contabilidad de abajo se
    // rompiera algun dia, sigue habiendo techo. Un bucle agentico sin techo es
    // una factura abierta, y eso no se negocia.
    const gratis = planesGratis(maxPasos);
    // Lo que cuesta el turno. Cuenta aparte los pasos que el proveedor no
    // informo: un total al que le faltan pasos no es un total.
    const contador = new Contador();
    // `pudoTocar` va aparte del punto: sin git no hay punto y se escribe igual.
    const enCurso = { contador, pidiendo: false, pudoTocar: false };
    this.enCurso = enCurso;
    let gastados = 0;
    let regalados = 0;
    let ultimoPlan = "";
    /** Version legible del plan actual para el bloque verificado al compactar. */
    let planActualLineas: string[] = [];
    /** Cuantas veces se recupero de un error de contexto lleno en este turno. */
    let recuperacionesDeContexto = 0;
    this.contexto.rechazosProactivos = 0;
    this.contexto.charsAlRechazarProactivo = null;
    /** Ver `CORTADAS_SEGUIDAS_MAX`. */
    let cortadasSeguidas = 0;
    /** Ver `VACIAS_SEGUIDAS_MAX`. */
    let vaciasSeguidas = 0;
    const estancamiento = new DetectorDeEstancamiento();

    // El punto de retorno de ESTE turno. Se crea en diferido --justo antes del
    // primer cambio del disco-- y una sola vez. [medido, v1] Crearlo al empezar
    // el turno costaba 0,55 s en un proyecto normal y hasta 25 s la primera vez
    // en uno grande, y se lo cobraba tambien a quien solo decia "hola".
    const estadoPunto: EstadoDePunto = { punto: null, puntoIntentado: false };
    // Lo tocado es de ESTE turno, como el punto y los cambios que viajan con el.
    // La caja vive toda la sesion del chat: sin esto, cortar el segundo mensaje
    // listaba lo escrito en el primero.
    this.caja.tocados.clear();
    const etiquetaDelPunto = `antes de: ${texto.slice(0, 70)}`;

    const gasto = (): { uso?: UsoDelTurno } => {
      const total = contador.total;
      if (!total) return {};
      return {
        uso: { ...total, parcial: contador.parcial, texto: describir(contador, this.modelo) },
      };
    };

    const deshacer = (): { punto?: string; cambios?: ResumenDeCambios } => {
      if (!estadoPunto.punto || !this.red) return {};
      const cambios = this.red.cambiosDesde(estadoPunto.punto);
      const { porArchivo, ...cuentas } = cambios;
      const archivos = porArchivo.length ? archivosCambiados(this.red, estadoPunto.punto, cambios, this.caja.raiz) : [];
      return {
        punto: estadoPunto.punto,
        cambios: { ...cuentas, texto: describirCambios(cambios), ...(archivos.length ? { porArchivo: archivos } : {}) },
      };
    };

    const basuraNueva = (): string[] => {
      if (sinRastrearAlInicio === null) return [];
      const ahora = sinRastrearEnGit(this.caja.raiz, this.caja.plazoGitMs);
      return detectarBasuraAlCerrar(sinRastrearAlInicio, ahora, this.caja.listaTocados()).basura;
    };

    const erroresDeVision = () => rastreadorVision.revisarAlCerrar(this.caja, opciones.senal);

    const avisarDelCierre = (): void => {
      for (const textoAviso of avisosDeCierre(estadoCierre, basuraNueva)) {
        alEvento({ tipo: "aviso", texto: textoAviso });
      }
    };

    /**
     * Aprendizaje pasivo al cerrar bien: si en este turno paso con salida 0 un
     * comando estandar de verificacion/build del proyecto, lo apunta como origen
     * `"automatico"` (sin pisar nunca una nota curada por el agente o el usuario).
     */
    const recordarVerificacion = (): void => {
      if (!this.almacenDeMemoria || memoriaApagada() || !estadoCierre.verificado.length) return;
      const verificarProyecto = estadoCierre.verificarProyecto;
      const candidato =
        (verificarProyecto !== null && estadoCierre.verificado.some((c) => comandoCumpleVerificacion(c, verificarProyecto))
          ? verificarProyecto
          : null) ?? estadoCierre.verificado.find(esComandoRecordable) ?? null;
      if (candidato === null) return;
      this.almacenDeMemoria.guardar(this.caja.raiz, {
        id: "cmd-verificacion",
        categoria: "comando",
        texto: `Comando de verificacion comprobado: \`${candidato}\`.`,
        origen: "automatico",
      });
      if (dinamico) this.memoriaProyecto = null;
      else this.memoriaModificadaEnSesion = true;
    };

    const cortado = (): boolean => opciones.senal?.aborted === true;

    const cancelar = (pidiendo: boolean): null => {
      this.corte = { como: "usuario", turno: { modelo: this.modelo, pudoTocar: enCurso.pudoTocar } };
      alEvento({
        tipo: "cancelado",
        tocados: this.caja.listaTocados(),
        pudoTocar: enCurso.pudoTocar,
        pasosUsados: gastados,
        gasto: describirAlCortar(contador, pidiendo, this.modelo),
        ...deshacer(),
      });
      return null;
    };

    const pararConError = (textoError: string): null => {
      alEvento({
        tipo: "error",
        texto: textoError + (enCurso.pudoTocar ? " Lo que escribio antes sigue en el disco." : ""),
        tocados: this.caja.listaTocados(),
        pasosUsados: gastados,
        ...gasto(),
        ...deshacer(),
      });
      return null;
    };

    const frenar = (): null =>
      pararConError(
        `Turno parado: ${CORTADAS_SEGUIDAS_MAX} respuestas seguidas se cortaron al llegar al tope de ` +
          `tokens de salida sin que llegara nada que ejecutar. El modelo intenta escribir de una vez ` +
          `algo que no le cabe: pidele que lo haga en archivos mas pequenos o por partes, o prueba ` +
          `con otro modelo.`,
      );

    const pararPorVacias = (): null =>
      pararConError(
        `Turno parado: ${VACIAS_SEGUIDAS_MAX} respuestas seguidas llegaron vacias, sin texto ni herramientas, ` +
          `aun pidiendole al modelo que siguiera. Eso suele ser el proveedor (saturado, o cortando sin ` +
          `decirlo), no el encargo: prueba otra vez en un rato, o con otro modelo.`,
      );

    const pararPorEstancamiento = (motivo: string): null =>
      pararConError(`Turno parado por estancamiento: ${motivo}`);

    const intentarCompactar = (pasoActual: number, vistaActual: Mensaje[], forzado: boolean): Promise<boolean> =>
      compactarContexto({
        mensajes: this.mensajes,
        caja: this.caja,
        pedir: this.pedir,
        contador,
        estado: this.contexto,
        estadoEfimero,
        textoUsuario: texto,
        pasoActual,
        vistaActual,
        forzado,
        conPermiso,
        ...(opciones.senal ? { senal: opciones.senal } : {}),
        planActualLineas,
        sinVerificar: estadoCierre.sinVerificar,
        ultimaFallida: estadoCierre.ultimaFallida,
        alEvento,
        onPidiendo: (pidiendo) => {
          enCurso.pidiendo = pidiendo;
        },
        onAceptada: () => {
          if (!dinamico) this.refrescarSistemaTrasCompactar(conPermiso);
        },
      });

    for (let vuelta = 0; vuelta < maxPasos + gratis; vuelta++) {
      if (cortado()) return cancelar(false);
      const paso = gastados + 1;
      alEvento({ tipo: "paso", n: paso, de: maxPasos });

      let respuesta: Respuesta;
      /**
       * El modelo no sabe si el archivo que escribe existe; la carpeta si: «Creando»
       * o «Escribiendo», como la fila al correr. Una ruta que la caja no deja pasar
       * no se mira: no se sabe, y no se dice.
       */
      const conArchivoNuevo: AlEvento = (evento) => {
        if (evento.tipo !== "preparando" || evento.nombre !== "escribir_archivo" || !evento.ruta) return alEvento(evento);
        let real: string;
        try {
          real = this.caja.resolver(evento.ruta);
        } catch {
          return alEvento(evento);
        }
        return alEvento(existsSync(real) ? evento : { ...evento, archivoNuevo: true });
      };

      // Nivel 1 + Nivel 2 proactivo antes de pedir al modelo.
      let paraElModelo: Mensaje[] = compactacionActiva
        ? vistaParaElModelo(this.mensajes, this.contexto.compactacion, texto, estadoEfimero)
        : this.mensajes;
      if (compactacionActiva && excedePresupuesto(paraElModelo, presupuestoDeContexto(this.contexto))) {
        encogerActivo(this.mensajes, this.contexto);
        paraElModelo = vistaParaElModelo(this.mensajes, this.contexto.compactacion, texto, estadoEfimero);
        if (excedePresupuesto(paraElModelo, presupuestoDeContexto(this.contexto))) {
          await intentarCompactar(paso, paraElModelo, false);
          if (cortado()) return cancelar(false);
          paraElModelo = vistaParaElModelo(this.mensajes, this.contexto.compactacion, texto, estadoEfimero);
        }
      }

      // Mientras esto es true, lo que se lleve un Ctrl+C no entra en la cuenta:
      // el proveedor puede cobrar esta peticion y aun no ha dicho cuanto.
      for (;;) {
        enCurso.pidiendo = true;
        try {
          const proyectada = proyectarImagenes(paraElModelo);
          respuesta = await this.pedir(proyectada.mensajes, {
            paso,
            alEvento: conArchivoNuevo,
            conPermiso,
            ...(opciones.senal ? { senal: opciones.senal } : {}),
          });
          // `null` no es cero: es "el proveedor no lo dijo", y el contador lo
          // apunta como hueco en vez de sumarle un 0 que parece un dato.
          contador.anadir(respuesta.uso ?? null);
          // No contaminar `ultimoUsoEntrada` con el pico puntual de tokens visuales:
          // en el paso siguiente las capturas ya no viajan.
          if (
            !proyectada.conImagenes &&
            respuesta.uso !== null &&
            respuesta.uso !== undefined &&
            respuesta.uso.entrada > 0
          ) {
            this.contexto.ultimoUsoEntrada = { tokens: respuesta.uso.entrada, charsVista: tamano(paraElModelo) };
          }
          break;
        } catch (error) {
          // Cortar no es fallar: nada se rompio, la persona pidio parar.
          if (cortado()) return cancelar(true);
          // Recuperacion reactiva ante contexto lleno: aprende la ventana real si
          // el error la declara, compacta exigiendo progreso y reintenta (max. 2/turno).
          if (
            compactacionActiva &&
            esContextoLleno(error) &&
            recuperacionesDeContexto < MAX_RECUPERACIONES_CONTEXTO
          ) {
            const techo = techoDeContextoEnError(error);
            if (techo !== null) {
              this.contexto.contextoDescubierto =
                this.contexto.contextoDescubierto === null
                  ? techo
                  : Math.min(this.contexto.contextoDescubierto, techo);
            }
            recuperacionesDeContexto++;
            enCurso.pidiendo = false;
            const antesChars = tamano(paraElModelo);
            const compacto = await intentarCompactar(paso, paraElModelo, true);
            if (cortado()) return cancelar(false);
            const nuevaVista = vistaParaElModelo(this.mensajes, this.contexto.compactacion, texto, estadoEfimero);
            if (compacto && tamano(nuevaVista) < antesChars) {
              paraElModelo = nuevaVista;
              continue;
            }
          }
          this.corte = { como: "error", turno: { modelo: this.modelo, pudoTocar: enCurso.pudoTocar } };
          // Lo escrito SIGUE en el disco aunque el API se caiga, asi que el punto
          // viaja tambien aqui: es cuando mas falta hace el boton de deshacer.
          alEvento({
            tipo: "error",
            texto: `${(error as Error).name}: ${(error as Error).message}`,
            tocados: this.caja.listaTocados(),
            ...deshacer(),
          });
          return null;
        } finally {
          enCurso.pidiendo = false;
        }
      }
      // La respuesta llego, pero la persona ya habia cortado: no se guarda ni se
      // ejecuta nada de ella. Lo que costo, si ya esta contado.
      if (cortado()) return cancelar(false);

      // Cortada y sin una sola llamada entera: de esta vuelta no se ejecuta nada.
      // Una tanda que aun hizo algo es un modelo que avanza, y pone la cuenta a 0.
      const perdida = respuesta.cortada === true && respuesta.llamadas.every((ll) => !argumentosEnteros(ll));
      cortadasSeguidas = perdida ? cortadasSeguidas + 1 : 0;
      // Una cortada no cuenta: tiene su freno y su texto, y es otro fallo (no cabe).
      const vacia = !respuesta.cortada && !respuesta.llamadas.length && !respuesta.texto.trim();
      vaciasSeguidas = vacia ? vaciasSeguidas + 1 : 0;

      // Las llamadas de una misma respuesta son una tanda, sin orden entre
      // ellas, y `terminar` va la ULTIMA. Delante cerraba el turno con lo de
      // detras sin ejecutar y sin su `tool` -- un 400 seguro en el turno
      // siguiente -- aunque el resumen lo diera por hecho. Se reordena ANTES de
      // guardar el mensaje del assistant: hay plantillas de chat que casan cada
      // resultado con su llamada por posicion, no por id.
      const llamadas = [
        ...respuesta.llamadas.filter((ll) => ll.function.name !== "terminar"),
        ...respuesta.llamadas.filter((ll) => ll.function.name === "terminar"),
      ];

      this.mensajes.push({
        role: "assistant",
        content: respuesta.texto || null,
        ...(llamadas.length ? { tool_calls: llamadas } : {}),
      });
      // Desde aqui este modelo ha contestado: su aviso ya dice la verdad, y el
      // siguiente cambio lo nombrara a el.
      this.ultimoQueContesto = this.modelo;
      this.avisoSinContestar = null;

      const textoLimpio = respuesta.texto.trim();
      if (textoLimpio) {
        ultimoTextoDelTurno = textoLimpio;
        alEvento({ tipo: "textoFin", paso, texto: textoLimpio });
      }

      if (!llamadas.length) {
        // Contestar con texto no adelanta trabajo, pero ha costado una llamada:
        // si no gastara, un modelo callado daria vueltas gratis.
        gastados++;
        // Cortada por el tope no es ni una contestacion ni un despiste: se le
        // dice que se corto, antes de la charla y en vez del empujon.
        if (respuesta.cortada) {
          if (cortadasSeguidas >= CORTADAS_SEGUIDAS_MAX) return frenar();
          alEvento({
            tipo: "aviso",
            texto: "la respuesta se corto al llegar al tope de tokens de salida; se le pide que lo haga por partes",
          });
          if (gastados >= maxPasos) break;
          this.mensajes.push(delBucle(CORTADA));
          continue;
        }
        // Una llamada escrita como texto no es la respuesta ni el cierre: se le dice,
        // una vez por turno y si le quedan pasos (si no, cierra como siempre), y no
        // se ejecuta nunca (`llamadaEnTexto`).
        const enTexto = !dichoQueLlegoComoTexto && gastados < maxPasos ? llamadaEnTexto(respuesta.texto) : null;
        if (enTexto !== null) {
          dichoQueLlegoComoTexto = true;
          alEvento({
            tipo: "aviso",
            texto: `El modelo escribio una llamada a «${enTexto}» como texto: no se ha ejecutado, y se le pide que la mande como herramienta.`,
          });
          this.mensajes.push(delBucle(llamadaComoTexto(enTexto)));
          continue;
        }
        // Si en todo el turno solo ha mirado, esto no es un agente distraido: es
        // la contestacion a un saludo o a una pregunta, y ya salio por pantalla.
        if (!trabajando && respuesta.texto.trim()) {
          alEvento({ tipo: "charla", paso, texto: respuesta.texto.trim(), ...gasto() });
          return respuesta.texto.trim();
        }
        // Tras trabajar, un texto que da el trabajo por hecho cierra el turno como `terminar`,
        // pasando por la evaluacion unica de frenos (`evaluarFrenoDeCierre`).
        if (respuesta.texto.trim()) {
          const freno = await evaluarFrenoDeCierre(estadoCierre, {
            via: "texto",
            paso,
            maxPasos,
            basuraNueva,
            erroresDeVision,
          });
          if (cortado()) return cancelar(false);
          if (freno === null) {
            const resumen = respuesta.texto.trim();
            avisarDelCierre();
            recordarVerificacion();
            alEvento({
              tipo: "fin",
              resumen,
              // Acaba de salir como `textoFin`: pintarlo otra vez bajo «Hecho» lo repetia.
              resumenYaEnsenado: true,
              tocados: this.caja.listaTocados(),
              pasosUsados: paso,
              ...gasto(),
              ...deshacer(),
            });
            return resumen;
          }
          if (gastados >= maxPasos) break;
          this.mensajes.push(delBucle(freno));
          continue;
        }
        // Antes que el tope de pasos: si coinciden, esto dice mas que «se agotaron».
        if (vaciasSeguidas >= VACIAS_SEGUIDAS_MAX) return pararPorVacias();
        if (gastados >= maxPasos) break;
        this.mensajes.push(delBucle(EMPUJE));
        continue;
      }

      // `plan` NO cuenta como trabajo (usuario, 25-09-2026). Una herramienta
      // desconocida si cuenta (`soloLee` la da por escritura).
      trabajando ||= llamadas.some((ll) => !soloLee(ll.function.name));
      // Gratis solo si en toda la vuelta no hizo mas que planificar.
      const soloPlan = llamadas.every((ll) => ll.function.name === "plan");
      let planUtil = false;
      let cerro: string | null = null;
      const respondidas = new Set<string>();
      /** Lo que dijo el resultado de cada llamada de la tanda: `terminar` mira si algo fallo (`fallidasEn`). */
      const datosDeLaTanda = new Map<string, DatosDeResultado>();
      /** Baseline `antes` de `conErroresNuevos` capturado una sola vez por archivo en esta tanda. */
      const baselinesDeTanda: BaselinesDeTanda = new Map();
      /** Llamadas ejecutadas en este paso para el detector de estancamiento. */
      const llamadasDelPaso: LlamadaRegistrada[] = [];
      /** Su mensaje `tool`, con los datos pegados (`resultado.ts`): un texto suelto no entra en el historial. */
      const responder = (id: string, de: Resultado): Mensaje => {
        respondidas.add(id);
        datosDeLaTanda.set(id, de.datos);
        const mensajeTool = mensajeDeResultado(id, de);
        this.mensajes.push(mensajeTool);
        return mensajeTool;
      };

      for (let indice = 0; indice < llamadas.length; indice++) {
        // Entre herramienta y herramienta: lo de detras del corte no se ejecuta.
        if (cortado()) break;

        // Tanda contigua de 2+ herramientas de solo lectura: arrancan a la vez y sus
        // eventos y respuestas salen en el orden original, siempre `herramienta` -> `resultado`.
        const reglasVigentes = this.reglasActuales();
        const tanda: LecturaLista[] = [];
        for (let fin = indice; fin < llamadas.length; fin++) {
          const lista = lecturaEnParalelo(llamadas[fin]!, this.caja, reglasVigentes);
          if (lista === null) break;
          tanda.push(lista);
        }
        if (tanda.length >= 2) {
          alEvento({ tipo: "herramienta", paso, ...tanda[0]!.fila });
          const promesas: Array<Promise<Resultado | null>> = tanda.map((item) =>
            item.nombre === "explorar"
              ? this.correrExplorar(item.args, contador, opciones.senal)
              : ejecutarHerramienta(this.caja, item.nombre, item.args, opciones.senal),
          );
          let interrumpida = false;
          for (let k = 0; k < tanda.length; k++) {
            const item = tanda[k]!;
            if (k > 0) {
              if (cortado()) {
                interrumpida = true;
                break;
              }
              alEvento({ tipo: "herramienta", paso, ...item.fila });
            }
            const resultado = await promesas[k]!;
            if (resultado === null || cortado()) {
              interrumpida = true;
              break;
            }
            alEvento({
              tipo: "resultado",
              paso,
              nombre: item.nombre,
              texto: resultado.texto,
              datos: resultado.datos,
            });
            responder(item.llamada.id, resultado);
            llamadasDelPaso.push({
              nombre: item.nombre,
              args: item.llamada.function.arguments,
              pista: item.fila.pista,
              fallo: resultado.datos.fallo,
              salida: resultado.texto,
              mutacionExitosa: false,
            });
          }
          // Si se corto a mitad, esperar a que las lanzadas en paralelo suelten sus hilos/procesos.
          if (interrumpida) {
            await Promise.allSettled(promesas);
            break;
          }
          indice += tanda.length - 1;
          continue;
        }

        const llamada = llamadas[indice]!;
        const nombre = llamada.function.name;
        let args: unknown = {};
        let argsRotos = "";
        try {
          args = JSON.parse(llamada.function.arguments || "{}");
        } catch (error) {
          argsRotos = (error as Error).message;
        }
        const pistaNegada =
          !argsRotos && typeof args === "object" && args !== null && !Array.isArray(args)
            ? pistaDe(args as Record<string, unknown>, nombre)
            : "";
        /** Lo que el bucle no deja ejecutar: un ERROR, con su fila (la `herramienta` va delante). */
        const negar = (textoError: string): void => {
          const negado = fallido(textoError);
          alEvento({ tipo: "resultado", paso, nombre, texto: negado.texto, datos: negado.datos });
          responder(llamada.id, negado);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista: pistaNegada,
            fallo: true,
            salida: negado.texto,
            mutacionExitosa: false,
          });
        };

        if (nombre === "plan") {
          const pasos = normalizarPlan((args as { pasos?: unknown }).pasos);
          let resultado: Resultado;
          if (pasos) {
            // Repetir el plan tal cual no es informar: es la forma que tendria
            // el turno de no avanzar nunca sin que el presupuesto se entere.
            const huella = JSON.stringify(pasos);
            planUtil ||= huella !== ultimoPlan;
            ultimoPlan = huella;
            estadoCierre.pendientesDelPlan = pasos.filter((p) => p.estado !== "hecho").map((p) => p.texto);
            planActualLineas = pasos.map((p) => `[${p.estado}] ${p.texto}`);
            alEvento({ tipo: "plan", paso, pasos });
            const hechos = pasos.filter((p) => p.estado === "hecho").length;
            resultado = bien(`Plan actualizado: ${hechos}/${pasos.length} pasos hechos.`);
          } else {
            resultado = fallido(
              "ERROR: `pasos` tiene que ser una lista de objetos con `texto` y `estado`. " +
                "Vuelve a llamar a plan con ese formato.",
            );
          }
          responder(llamada.id, resultado);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista: "",
            fallo: resultado.datos.fallo,
            salida: resultado.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        // Validar JSON cortado ANTES de `terminar` (bug (c)): evita cerrar con
        // "(sin resumen)" cuando la llamada a `terminar` llego truncada.
        if (argsRotos) {
          alEvento({ tipo: "herramienta", paso, nombre, pista: PISTA_ARGS_CORTADOS });
          negar(errorDeArgumentosCortados(nombre, argsRotos));
          continue;
        }

        if (nombre === "terminar") {
          const resumen = resumenDeTerminar(
            typeof args === "object" && args !== null && !Array.isArray(args) ? (args as Record<string, unknown>) : {},
          );
          const freno = await evaluarFrenoDeCierre(estadoCierre, {
            via: "terminar",
            paso,
            maxPasos,
            basuraNueva,
            erroresDeVision,
            llamadas,
            datosDeLaTanda,
          });
          if (cortado()) break;
          if (freno !== null) {
            // Los dos eventos, y en este orden: la interfaz tira el `resultado`
            // que no traiga su `herramienta` delante, y un agente que se frena
            // sin que se vea es un agente que parece colgado.
            alEvento({ tipo: "herramienta", paso, nombre: "terminar", pista: PISTA_DEL_FRENO });
            negar(freno);
            continue;
          }
          // Su `tool` se anade aunque el turno acabe aqui: el historial se
          // manda entero en el turno siguiente, y un `tool_call` sin respuesta
          // detras es justo lo que hace que la API devuelva 400. Dice que cerro:
          // al reabrir el hilo, su resumen se ensena (`repasar`).
          responder(llamada.id, resultadoDe(false, [{ es: "texto", texto: TURNO_CERRADO }], { cierra: true }));
          cerro = resumen;
          break;
        }

        const crudos = (typeof args === "object" && args !== null && !Array.isArray(args) ? args : {}) as Record<
          string,
          unknown
        >;
        const pista = pistaDe(crudos, nombre);
        // Lo que va en la fila de la ventana, sea cual sea la puerta que la niegue.
        const fila = { nombre, pista, ...descripcionDe(nombre, crudos) };

        // Puertas previas en orden inmutable: argsRotos -> modo plan -> reglas del proyecto (`deny`).
        const previa = comprobarPuertasPrevias({ nombre, argsRotos, soloPlan: enModoPlan, reglas: this.reglasActuales(), crudos });
        if (previa.accion === "negar") {
          alEvento(
            previa.pistaEspecial !== undefined
              ? { tipo: "herramienta", paso, nombre, pista: previa.pistaEspecial }
              : { tipo: "herramienta", paso, ...fila },
          );
          negar(previa.motivo);
          continue;
        }

        if (nombre === "memoria") {
          alEvento({ tipo: "herramienta", paso, ...fila });
          const resMemoria = this.ejecutarMemoria(args, enModoPlan, dinamico);
          alEvento({
            tipo: "resultado",
            paso,
            nombre,
            texto: resMemoria.texto,
            datos: resMemoria.datos,
          });
          responder(llamada.id, resMemoria);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista,
            fallo: resMemoria.datos.fallo,
            salida: resMemoria.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        if (nombre === "leer_skill") {
          alEvento({ tipo: "herramienta", paso, ...fila });
          const resSkill = this.ejecutarLeerSkill(args);
          alEvento({
            tipo: "resultado",
            paso,
            nombre,
            texto: resSkill.texto,
            datos: resSkill.datos,
          });
          responder(llamada.id, resSkill);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista,
            fallo: resSkill.datos.fallo,
            salida: resSkill.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        if (nombre === "leer_url") {
          if (webApagada()) {
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar("ERROR: la lectura web (`leer_url`) esta desactivada en esta sesion.");
            continue;
          }
          const revisado = HERRAMIENTAS.leer_url.args.safeParse(args);
          if (!revisado.success) {
            const fallos = revisado.error.issues
              .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
              .join("; ");
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar(`ERROR: los argumentos de 'leer_url' no valen -- ${fallos}.`);
            continue;
          }
          const wArgs = revisado.data as { url: string; buscar?: string; desde?: number; maxCaracteres?: number };
          let analizada: { url: URL; dominio: string };
          try {
            analizada = analizarUrl(wArgs.url);
          } catch (error) {
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar(`ERROR: ${(error as Error).message}`);
            continue;
          }
          const permisoWeb = await comprobarPermisoWeb({
            urlHref: analizada.url.href,
            dominio: analizada.dominio,
            ...(opciones.permiso ? { permiso: opciones.permiso } : {}),
            ...(opciones.senal ? { senal: opciones.senal } : {}),
            dominiosAprobados: this.dominiosAprobados,
          });
          if (permisoWeb.accion === "cortado") break;
          if (permisoWeb.accion === "negar") {
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar(permisoWeb.motivo);
            continue;
          }
          alEvento({ tipo: "herramienta", paso, ...fila });
          let resWeb: Resultado;
          try {
            resWeb = await leerUrl(analizada.url.href, {
              ...(wArgs.buscar !== undefined ? { buscar: wArgs.buscar } : {}),
              ...(wArgs.desde !== undefined ? { desde: wArgs.desde } : {}),
              ...(wArgs.maxCaracteres !== undefined ? { maxCaracteres: wArgs.maxCaracteres } : {}),
              ...(opciones.senal ? { corte: opciones.senal } : {}),
            });
          } catch (error) {
            if (cortado()) break;
            resWeb = fallido(`ERROR al consultar ${analizada.url.href}: ${(error as Error).message}`);
          }
          alEvento({
            tipo: "resultado",
            paso,
            nombre,
            texto: resWeb.texto,
            datos: resWeb.datos,
          });
          responder(llamada.id, resWeb);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista,
            fallo: resWeb.datos.fallo,
            salida: resWeb.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        if (nombre === "ver_pagina") {
          if (navegadorApagado()) {
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar("ERROR: la inspeccion visual (`ver_pagina`) esta desactivada en esta sesion.");
            continue;
          }
          const revisado = HERRAMIENTAS.ver_pagina.args.safeParse(args);
          if (!revisado.success) {
            const fallos = revisado.error.issues
              .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
              .join("; ");
            alEvento({ tipo: "herramienta", paso, ...fila });
            negar(`ERROR: los argumentos de 'ver_pagina' no valen -- ${fallos}.`);
            continue;
          }
          const vArgs = revisado.data as ArgumentosVerPagina;
          alEvento({ tipo: "herramienta", paso, ...fila });
          let resPagina: Resultado;
          let excepcionesJs = 0;
          try {
            const salidaPagina = await verPagina(vArgs, {
              raiz: this.caja.raiz,
              sesion: this.obtenerSesionBrowser(),
              reglas: () => this.reglasActuales(),
              ...(opciones.senal ? { corte: opciones.senal } : {}),
            });
            resPagina = salidaPagina.resultado;
            excepcionesJs = salidaPagina.excepcionesJs;
          } catch (error) {
            if (cortado()) break;
            resPagina = fallido(`ERROR en 'ver_pagina': ${(error as Error).message}`);
          }
          alEvento({
            tipo: "resultado",
            paso,
            nombre,
            texto: resPagina.texto,
            datos: resPagina.datos,
          });
          registrarEfectoDeVerificacion(estadoCierre, nombre, crudos, resPagina.datos, {
            verificoPagina: !resPagina.datos.fallo && excepcionesJs === 0,
          });
          responder(llamada.id, resPagina);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista,
            fallo: resPagina.datos.fallo,
            salida: resPagina.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        if (nombre === "explorar") {
          alEvento({ tipo: "herramienta", paso, ...fila });
          const resExplorar = await this.correrExplorar(crudos, contador, opciones.senal);
          if (resExplorar === null || cortado()) break;
          alEvento({
            tipo: "resultado",
            paso,
            nombre,
            texto: resExplorar.texto,
            datos: resExplorar.datos,
          });
          responder(llamada.id, resExplorar);
          llamadasDelPaso.push({
            nombre,
            args: llamada.function.arguments,
            pista,
            fallo: resExplorar.datos.fallo,
            salida: resExplorar.texto,
            mutacionExitosa: false,
          });
          continue;
        }

        // Puertas de permiso de caja: fuera -> correr -> borrar.
        const puertasCaja = await comprobarPuertasDeCaja({
          caja: this.caja,
          nombre,
          crudos,
          ...(opciones.permiso ? { permiso: opciones.permiso } : {}),
          ...(opciones.senal ? { senal: opciones.senal } : {}),
        });
        if (puertasCaja.accion === "cortado") break;
        if (puertasCaja.accion === "negar") {
          alEvento({ tipo: "herramienta", paso, ...fila });
          negar(puertasCaja.motivo);
          continue;
        }
        const { estaVez, aprobados } = puertasCaja;
        /** Lo de la caja con el si de esta vez puesto, si lo hay: lo de dentro de la llamada lo ve. */
        const conEstaVez = <T>(hacer: () => Promise<T>): Promise<T> =>
          estaVez ? this.caja.conPermisoEstaVez(estaVez, hacer) : hacer();

        // Capa A: antes de `mover` o `borrar`, captura el baseline de errores y
        // los dependientes de archivos TS/JS/Python antes de que desaparezcan o cambien de ruta.
        let previoMutacion: PrevioDeMutacion | null = null;
        if (nombre === "mover" || nombre === "borrar") {
          previoMutacion = await conEstaVez(() =>
            rastreadorVision.prepararMutacion(this.caja, nombre, crudos, opciones.senal),
          );
          if (cortado()) break;
        }

        // Punto de retorno justo antes de la primera herramienta `!soloLee`.
        asegurarPuntoDeRetorno({
          red: this.red,
          estado: estadoPunto,
          nombre,
          etiqueta: etiquetaDelPunto,
          textoUsuario: texto,
          mensajeDelTurno,
          puntosPropios: this.puntosPropios,
          alEvento,
        });

        // «Creando» y no «Escribiendo» mientras corre: hay que mirarlo ANTES, despues ya existe.
        const escribe = nombre === "escribir_archivo" || nombre === "editar_archivo";
        const archivoNuevo =
          nombre === "escribir_archivo" && typeof crudos["ruta"] === "string" && !this.caja.existe(crudos["ruta"]);
        alEvento({ tipo: "herramienta", paso, ...fila, ...(archivoNuevo ? { archivoNuevo } : {}) });

        enCurso.pudoTocar ||= !soloLee(nombre);
        // Uno de otra llamada no puede salir con esta (un `correr` no deja ninguno).
        if (escribe) this.caja.tomarCambio();
        let rutaEscrituraResuelta: string | null = null;
        const resultado = await conEstaVez(() => {
          if (escribe && typeof crudos["ruta"] === "string") {
            try {
              rutaEscrituraResuelta = this.caja.resolver(crudos["ruta"]);
            } catch {
              rutaEscrituraResuelta = null;
            }
          }
          return ejecutarHerramienta(this.caja, nombre, args, opciones.senal, aprobados, baselinesDeTanda);
        });
        // Lo que dice el resultado de si, por sus datos: el texto es para el modelo.
        const { datos } = resultado;
        if (escribe && !datos.fallo && rutaEscrituraResuelta !== null) {
          rastreadorVision.registrarEscritura(
            rutaEscrituraResuelta,
            baselinesDeTanda.get(claveDeRuta(rutaEscrituraResuelta)),
          );
          estadoCierre.erroresDeVisionPendientes = [];
        } else if ((nombre === "mover" || nombre === "borrar") && !datos.fallo) {
          if (previoMutacion !== null) rastreadorVision.confirmarMutacion(previoMutacion);
          estadoCierre.erroresDeVisionPendientes = [];
        } else if (nombre === "correr") {
          rastreadorVision.invalidarCache();
          estadoCierre.erroresDeVisionPendientes = [];
        }
        // Un comando arbitrario, mover o borrar puede cambiar otros archivos: invalida baselines de la tanda.
        if (nombre === "correr" || nombre === "mover" || nombre === "borrar") baselinesDeTanda.clear();
        const tocado = escribe ? this.caja.tomarCambio() : null;
        const cambioArchivo = tocado ? diferencia(tocado.antes, tocado.despues) : null;
        alEvento({
          tipo: "resultado",
          paso,
          nombre,
          texto: resultado.texto,
          datos,
          ...(cambioArchivo ? { cambio: cambioArchivo } : {}),
        });

        registrarEfectoDeVerificacion(estadoCierre, nombre, crudos, datos);

        const mensajeTool = responder(llamada.id, resultado);
        if (cambioArchivo) this.cambioDe.set(mensajeTool, cambioArchivo);
        const mutacionExitosa =
          !datos.fallo &&
          ((escribe && tocado !== null && tocado.antes !== tocado.despues) ||
            nombre === "mover" ||
            nombre === "borrar");
        llamadasDelPaso.push({
          nombre,
          args: llamada.function.arguments,
          pista,
          fallo: datos.fallo,
          salida: resultado.texto,
          mutacionExitosa,
          ...(datos.correr
            ? { codigoCorrer: datos.correr.codigo, enSegundoPlano: datos.correr.segundoPlano }
            : {}),
        });
      }

      if (cerro !== null) {
        // Un segundo `terminar` en la misma tanda se queda detras del `break`:
        // tambien necesita su `tool`, o el turno siguiente es un 400.
        for (const llamada of llamadas) {
          if (!respondidas.has(llamada.id)) responder(llamada.id, bien("No ejecutado: el turno ya estaba cerrado."));
        }
        avisarDelCierre();
        recordarVerificacion();
        alEvento({
          tipo: "fin",
          resumen: cerro,
          // Si el resumen esta vacio o repite el ultimo `textoFin` del turno
          // (en esta respuesta o en un paso anterior del mismo turno), no se
          // repite bajo «Hecho». Misma regla que `repasar` (`sesion.ts`).
          resumenYaEnsenado: resumenYaEnsenadoAlCerrar(cerro, ultimoTextoDelTurno),
          tocados: this.caja.listaTocados(),
          pasosUsados: paso,
          ...gasto(),
          ...deshacer(),
        });
        return cerro;
      }

      if (cortado()) {
        // Lo que quedo detras del corte tambien necesita su `tool`: el turno
        // siguiente manda el historial entero, y una llamada sin respuesta es un
        // 400. Dicho para el modelo, que lo leera al volver.
        for (const llamada of llamadas) {
          if (!respondidas.has(llamada.id)) {
            responder(llamada.id, bien("No ejecutado: el usuario interrumpio el turno antes de llegar aqui."));
          }
        }
        // Tambien cobrado: la vuelta se pidio y se hizo en parte.
        gastados++;
        return cancelar(false);
      }

      // El cobro, con la vuelta ya entera: hasta aqui no se sabe si ademas del
      // plan hizo algo.
      if (soloPlan && planUtil && regalados < gratis) regalados++;
      else gastados++;

      // Aqui, con todos los `tool` de la tanda puestos: son argumentos partidos,
      // y cada uno ya tiene su "llegaron cortados".
      if (cortadasSeguidas >= CORTADAS_SEGUIDAS_MAX) return frenar();

      // Detector de estancamiento en 2 fases (con la tanda ya cerrada y todos
      // sus `tool` puestos). Las notas del bucle de este paso se juntan en un
      // solo mensaje `delBucle` para no meter nunca dos `user` seguidos.
      let avisoDeEstancamiento: string | null = null;
      if (opciones.estancamiento !== false && !estancamientoApagado() && llamadasDelPaso.length > 0) {
        const decision = estancamiento.registrarPaso(llamadasDelPaso);
        if (decision.accion === "parar") return pararPorEstancamiento(decision.motivo);
        if (decision.accion === "avisar" && gastados < maxPasos) {
          alEvento({ tipo: "aviso", texto: decision.aviso });
          avisoDeEstancamiento = decision.paraElModelo;
        }
      }

      // Con la vuelta cerrada y todos los `tool` puestos, que es el unico
      // momento en el que tocar el historial es seguro.
      encogerActivo(this.mensajes, this.contexto);

      // El aviso va AQUI por lo mismo: un mensaje de usuario metido entre un
      // `tool_call` y su respuesta deja el historial invalido -> 400.
      const notasDelPaso: string[] = [];
      const quedan = maxPasos - gastados;
      if (quedan > 0 && quedan <= umbralDeAviso(maxPasos) && !avisadoDelFinal) {
        avisadoDelFinal = true;
        notasDelPaso.push(
          `${AVISO_DEL_FINAL}${quedan} pasos de ${maxPasos}. Cierra ya con \`terminar\`, ` +
            `diciendo honestamente que hiciste y que queda pendiente. No empieces nada nuevo.`,
        );
        alEvento({
          tipo: "aviso",
          texto: `Quedan ${quedan} pasos de ${maxPasos}: se le ha pedido que cierre.`,
        });
      }
      if (avisoDeEstancamiento !== null) notasDelPaso.push(avisoDeEstancamiento);

      if (notasDelPaso.length > 0) {
        this.mensajes.push(delBucle(notasDelPaso.join("\n\n")));
      }

      if (gastados >= maxPasos) break;
    }

    // Se agoto el presupuesto. Lo que escribio SIGUE EN EL DISCO, asi que este
    // evento lleva lo mismo que el de cierre normal. Y el turno siguiente se lo
    // dice al modelo (`TRAS_UN_CORTE.pasos`): sin esto veia su «Cierra ya» delante
    // del mensaje nuevo, sin saber que era de este turno.
    this.corte = { como: "pasos", turno: { modelo: this.modelo, pudoTocar: enCurso.pudoTocar } };
    alEvento({
      tipo: "error",
      texto:
        `Se agotaron los ${maxPasos} pasos sin que el agente cerrara con \`terminar\`. ` +
        `Lo que escribio sigue en el disco.`,
      tocados: this.caja.listaTocados(),
      pasosUsados: gastados,
      ...gasto(),
      ...deshacer(),
    });
    return null;
  }
}
