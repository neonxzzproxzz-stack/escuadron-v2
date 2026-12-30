/**
 * Gestion del contexto activo del turno: micro-compactacion (`encogerActivo`) y
 * auto-compactacion iterativa anclada (`compactarContexto`).
 *
 * Extraido de `Conversacion.turnoEnMarcha` para poder probar la gestion de
 * presupuesto, el circuit-breaker proactivo y el resumen anclado de forma
 * unitaria sin montar una `Conversacion` completa.
 */

import path from "node:path";

import type { Caja } from "../caja.js";
import {
  AHORRO_MIN_PROACTIVO,
  COLA_CALIENTE_CHARS,
  CRECIMIENTO_TRAS_RECHAZO_PROACTIVO,
  FACTOR_AHORRO_PROACTIVO,
  MAX_RECHAZOS_PROACTIVOS,
  MIN_HISTORIAL_PARA_COMPACTAR,
  armarResumenCompactado,
  capacidadDeVentana,
  contextoConfigurado,
  inicioDeUltimaTanda,
  instruccionDeCompactacion,
  limiteDeCaracteres,
  resumenMecanico,
  rutasEnCola,
  vistaParaElModelo,
} from "../compactar.js";
import type {
  EstadoDeCompactacion,
  EstadoEfimeroDelTurno,
  MensajeSaliente,
  PresupuestoDeContexto,
  UsoEntradaObservado,
} from "../compactar.js";
import type { AlEvento } from "../eventos.js";
import type { NombreDeHerramienta } from "../herramientas.js";
import { buscarFronteraDeCola, encogerResultadosViejos, tamano } from "../historial.js";
import type { LlamadaDeHerramienta, Mensaje } from "../historial.js";
import type { MensajeDelHistorial } from "../marcas.js";
import { MAX_TOKENS } from "../modelo.js";
import type { Contador, Uso } from "../uso.js";
import type { CorridaFallida } from "./cierre.js";

export interface Respuesta {
  texto: string;
  llamadas: LlamadaDeHerramienta[];
  /**
   * Lo que costo esta llamada, si el proveedor lo dijo. `null`/ausente NO es
   * cero: es "no lo dijo", y se cuenta aparte (ver `Contador` en `uso.ts`).
   */
  uso?: Uso | null;
  /**
   * El proveedor la corto por el tope de tokens de salida (`finish_reason:
   * "length"`). Lo que iba escribiendo puede no estar: [medido, 24-09-2026]
   * NVIDIA tira entera la llamada a medias, y llega una respuesta vacia.
   */
  cortada?: boolean;
}

/**
 * Una vuelta contra el modelo. Se inyecta para poder probar el bucle sin API.
 *
 * `senal` es el Ctrl+C del chat: quien la reciba tiene que LANZAR al cortarse,
 * tambien durante sus esperas. Devolver una respuesta vacia se cobraria como un
 * paso sin nada.
 *
 * `conPermiso` dice si hay quien conteste a una peticion de permiso: lo que `correr`
 * le promete al modelo depende de eso (`esquemaParaElModelo`).
 */
export type Pedir = (
  mensajes: MensajeSaliente[],
  contexto: {
    paso: number;
    alEvento: AlEvento;
    senal?: AbortSignal;
    conPermiso?: boolean;
    /** Subconjunto de herramientas a ofrecer en esta llamada (ej. subagente solo lectura o `[]` para sintesis). */
    herramientas?: readonly NombreDeHerramienta[];
  },
) => Promise<Respuesta>;

/** Estado persistente y de turno relevante para calcular presupuesto y compactar. */
export interface EstadoDeContexto {
  /** Checkpoint de auto-compactacion en memoria (`desde` es indice 1-based en `mensajes`). */
  compactacion: EstadoDeCompactacion | null;
  /** Ultimo uso real de entrada reportado por el proveedor para esta vista. */
  ultimoUsoEntrada: UsoEntradaObservado | null;
  /** Ventana real de tokens aprendida de un error de contexto lleno del proveedor. */
  contextoDescubierto: number | null;
  /** Circuit-breaker proactivo: evita llamar al LLM de resumen en cada paso tras un rechazo. */
  rechazosProactivos: number;
  charsAlRechazarProactivo: number | null;
}

export function presupuestoDeContexto(estado: Pick<EstadoDeContexto, "contextoDescubierto" | "ultimoUsoEntrada">): PresupuestoDeContexto {
  return {
    ventanaTokens: contextoConfigurado() ?? estado.contextoDescubierto,
    maxTokensSalida: MAX_TOKENS,
    ultimoUso: estado.ultimoUsoEntrada,
  };
}

/**
 * Nivel 1 (micro-compactacion por epocas) solo sobre la cola activa:
 * evita encoger mensajes de la cola por culpa de turnos ya resumidos y
 * mantiene intacto el transcript anterior para `repasar`.
 */
export function encogerActivo(
  mensajes: MensajeDelHistorial[],
  estado: Pick<EstadoDeContexto, "compactacion" | "contextoDescubierto" | "ultimoUsoEntrada">,
): boolean {
  const inicio = estado.compactacion !== null ? estado.compactacion.desde : 1;
  const limiteTotal = limiteDeCaracteres(presupuestoDeContexto(estado));
  const limiteActivo = Math.max(4_000, limiteTotal - (estado.compactacion?.resumen.length ?? 0));
  if (inicio <= 1) {
    return encogerResultadosViejos(mensajes, limiteActivo);
  }
  const vistaMutable: MensajeDelHistorial[] = [mensajes[0]!, ...mensajes.slice(inicio)];
  return encogerResultadosViejos(vistaMutable, limiteActivo);
}

export interface EntradaDeCompactacion {
  mensajes: MensajeDelHistorial[];
  caja: Pick<Caja, "raiz" | "leidos" | "listaTocados" | "olvidarLeidosSalvo">;
  pedir: Pedir;
  contador: Contador;
  estado: EstadoDeContexto;
  estadoEfimero: EstadoEfimeroDelTurno | null;
  textoUsuario: string;
  pasoActual: number;
  vistaActual: Mensaje[];
  forzado: boolean;
  conPermiso: boolean;
  senal?: AbortSignal;
  planActualLineas: string[];
  sinVerificar: string[];
  ultimaFallida: CorridaFallida | null;
  alEvento: AlEvento;
  onPidiendo?: (pidiendo: boolean) => void;
  /** Hook al aceptar una compactacion (p. ej. refrescar `mensajes[0]` si cambio la memoria). */
  onAceptada?: () => void;
}

/**
 * Nivel 2 (auto-compactacion iterativa anclada): reutiliza el prefijo
 * cacheado al pedir el resumen, cae a `resumenMecanico` si falla o intenta
 * llamar herramientas, verifica progreso real y limpia `Caja.leidos`.
 */
export async function compactarContexto(entrada: EntradaDeCompactacion): Promise<boolean> {
  const {
    mensajes,
    caja,
    pedir,
    contador,
    estado,
    estadoEfimero,
    textoUsuario,
    pasoActual,
    vistaActual,
    forzado,
    conPermiso,
    senal,
    planActualLineas,
    sinVerificar,
    ultimaFallida,
    alEvento,
    onPidiendo,
    onAceptada,
  } = entrada;
  const cortado = (): boolean => senal?.aborted === true;

  const minimo = estado.compactacion !== null ? estado.compactacion.desde : 1;
  const presupuesto = presupuestoDeContexto(estado);
  const capacidad = capacidadDeVentana(presupuesto);
  const tamanoActual = tamano(vistaActual);
  const tamanoSinSistema = tamano(vistaActual.slice(1));
  if (!forzado) {
    if (tamanoSinSistema < MIN_HISTORIAL_PARA_COMPACTAR) return false;
    if (estado.rechazosProactivos >= MAX_RECHAZOS_PROACTIVOS) return false;
    if (
      estado.charsAlRechazarProactivo !== null &&
      tamanoActual < estado.charsAlRechazarProactivo + CRECIMIENTO_TRAS_RECHAZO_PROACTIVO
    ) {
      return false;
    }
  }

  // En modo proactivo (`!forzado`), conservar la ultima tanda de herramientas
  // aun no leida por el modelo si cabe por si sola en la ventana: borrarla
  // obligaba al modelo a releer el mismo archivo en bucle.
  let maxFrontera = mensajes.length;
  if (!forzado) {
    const ultimaTanda = inicioDeUltimaTanda(mensajes, minimo);
    if (ultimaTanda < mensajes.length && tamano(mensajes.slice(ultimaTanda)) <= capacidad) {
      maxFrontera = ultimaTanda;
    }
  }

  const presupuestoCola = Math.min(COLA_CALIENTE_CHARS, Math.floor(capacidad * 0.35));
  let nuevaFrontera = Math.min(buscarFronteraDeCola(mensajes, presupuestoCola, minimo), maxFrontera);
  if (nuevaFrontera <= minimo && forzado) {
    nuevaFrontera = Math.min(buscarFronteraDeCola(mensajes, Math.floor(presupuestoCola / 2), minimo), maxFrontera);
  }
  if (nuevaFrontera <= minimo) {
    nuevaFrontera = maxFrontera;
  }
  if (nuevaFrontera <= minimo) {
    return false;
  }
  if (!forzado && tamano(mensajes.slice(minimo, nuevaFrontera)) < AHORRO_MIN_PROACTIVO) {
    return false;
  }

  const instruccion = instruccionDeCompactacion(estado.compactacion !== null);
  const ultimoDeVista = vistaActual.at(-1);
  const mensajesDeResumen: Mensaje[] =
    ultimoDeVista !== undefined && ultimoDeVista.role === "user"
      ? [...vistaActual.slice(0, -1), { role: "user", content: `${ultimoDeVista.content}\n\n${instruccion}` }]
      : [...vistaActual, { role: "user", content: instruccion }];

  // Suprime `trozo` y `preparando`: el resumen es interno y no sale como respuesta del asistente.
  const alEventoSinTrozo: AlEvento = (evento) => {
    if (evento.tipo === "trozo" || evento.tipo === "preparando") return;
    alEvento(evento);
  };

  let resumenCrudo: string | null = null;
  onPidiendo?.(true);
  try {
    const respResumen = await pedir(mensajesDeResumen, {
      paso: pasoActual,
      alEvento: alEventoSinTrozo,
      conPermiso,
      ...(senal ? { senal } : {}),
    });
    contador.anadir(respResumen.uso ?? null);
    if (!respResumen.cortada && respResumen.llamadas.length === 0 && respResumen.texto.trim()) {
      resumenCrudo = respResumen.texto.trim();
    }
  } catch {
    if (cortado()) return false;
  } finally {
    onPidiendo?.(false);
  }
  if (cortado()) return false;

  const leidosAntes = [...caja.leidos.keys()].map((abs) => {
    const rel = path.relative(caja.raiz, abs);
    return rel && !rel.startsWith("..") ? rel.replace(/\\/g, "/") : abs;
  });
  const estadoMaquina = {
    planActual: planActualLineas,
    tocadosEnTurno: caja.listaTocados(),
    sinVerificar: [...sinVerificar],
    ultimaFallida,
    leidosAntes,
  };

  const construir = (frontera: number, cuerpo: string): EstadoDeCompactacion => ({
    desde: frontera,
    resumen: armarResumenCompactado(cuerpo, estadoMaquina),
  });

  const cuerpoInicial =
    resumenCrudo ?? resumenMecanico(mensajes.slice(minimo, nuevaFrontera), textoUsuario, estado.compactacion?.resumen);
  let candidato = construir(nuevaFrontera, cuerpoInicial);
  let nuevaVista = vistaParaElModelo(mensajes, candidato, textoUsuario, estadoEfimero);

  if (tamano(nuevaVista) >= tamanoActual && nuevaFrontera < maxFrontera) {
    nuevaFrontera = maxFrontera;
    const cuerpoTotal =
      resumenCrudo ?? resumenMecanico(mensajes.slice(minimo, nuevaFrontera), textoUsuario, estado.compactacion?.resumen);
    candidato = construir(nuevaFrontera, cuerpoTotal);
    nuevaVista = vistaParaElModelo(mensajes, candidato, textoUsuario, estadoEfimero);
  }

  const ahorro = tamanoActual - tamano(nuevaVista);
  const ahorroMinimo = forzado
    ? 1
    : Math.max(AHORRO_MIN_PROACTIVO, Math.floor(tamanoSinSistema * FACTOR_AHORRO_PROACTIVO));
  if (ahorro < ahorroMinimo) {
    if (!forzado) {
      estado.rechazosProactivos++;
      estado.charsAlRechazarProactivo = tamanoActual;
    }
    return false;
  }

  estado.compactacion = candidato;
  onAceptada?.();
  nuevaVista = vistaParaElModelo(mensajes, estado.compactacion, textoUsuario, estadoEfimero);
  estado.ultimoUsoEntrada = null;
  estado.rechazosProactivos = 0;
  estado.charsAlRechazarProactivo = null;
  caja.olvidarLeidosSalvo(rutasEnCola(mensajes.slice(nuevaFrontera)));
  alEvento({
    tipo: "aviso",
    texto: `Contexto compactado (${tamanoActual.toLocaleString("es")} → ${tamano(nuevaVista).toLocaleString("es")} caracteres).`,
  });
  return true;
}
