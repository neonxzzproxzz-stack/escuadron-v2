/**
 * Detector de estancamiento en 2 fases para el bucle del agente.
 *
 * Corta bucles donde el modelo repite llamadas identicas, choca una y otra vez
 * contra el mismo fallo sin editar nada, o alterna en ping-pong sin avanzar.
 *
 * - Fase 1 (max. 2 avisos/turno): inyecta un aviso concreto (`delBucle`) para
 *   sacar al modelo del bucle sin tirar el trabajo hecho.
 * - Fase 2 (persiste 2 pasos tras un aviso o 3.a deteccion): para el turno
 *   limpiamente, sin atribuirlo a un fallo de red ni quemar todos los pasos.
 */

import { createHash } from "node:crypto";

export type PatronDeEstancamiento = "repeticion_exacta" | "fallos_repetidos" | "ping_pong";

export interface LlamadaRegistrada {
  nombre: string;
  args: string;
  pista: string;
  fallo: boolean;
  salida: string;
  /** True si la llamada cambio archivos en disco con exito (escribir, editar, mover, borrar). */
  mutacionExitosa: boolean;
  /** Para `correr`: codigo de salida (`0` = exito real; `null` si senal, ERROR o segundo plano). */
  codigoCorrer?: number | null;
  /** Para `correr`: true si el comando paso a segundo plano (`fallo: false`, sin codigo). */
  enSegundoPlano?: boolean;
}

export type DecisionDeEstancamiento =
  | { accion: "seguir" }
  | { accion: "avisar"; patron: PatronDeEstancamiento; aviso: string; paraElModelo: string }
  | { accion: "parar"; patron: PatronDeEstancamiento; motivo: string };

const UMBRAL_REPETICION = 3;
const CICLOS_PING_PONG = 3;
const AVISOS_MAX_POR_TURNO = 2;
const PASOS_PERSISTENCIA_MAX = 2;
const HISTORIAL_MAX = 24;

/**
 * `ESCUADRON_SIN_ESTANCAMIENTO=1` apaga el detector: solo existe para medir
 * A/B en `medir.js`, igual que `ESCUADRON_SIN_ZONA` y `ESCUADRON_SIN_MAPA`.
 */
export function estancamientoApagado(): boolean {
  return process.env["ESCUADRON_SIN_ESTANCAMIENTO"] === "1";
}

/**
 * Normaliza ruido dinamico (timestamps ISO y duraciones como `1.12s` o `340ms`)
 * y acota el texto a los primeros 2.000 + ultimos 500 caracteres antes de hashear.
 * Asi dos ejecuciones fallidas con el mismo error pero distinto tiempo casan igual.
 */
function normalizarSalida(texto: string): string {
  const sinRuido = texto
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.Z+-]+/g, "<ts>")
    .replace(/\b\d+(?:\.\d+)?\s*(?:ms|s|seg|min)\b/gi, "<t>");
  return sinRuido.length > 2_500 ? `${sinRuido.slice(0, 2_000)}\n...\n${sinRuido.slice(-500)}` : sinRuido;
}

function hashCorto(texto: string): string {
  return createHash("sha256").update(texto).digest("hex").slice(0, 16);
}

function ordenarClaves(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenarClaves);
  if (typeof valor !== "object" || valor === null) return valor;
  const entrada = valor as Record<string, unknown>;
  const ordenado: Record<string, unknown> = {};
  for (const clave of Object.keys(entrada).sort()) {
    ordenado[clave] = ordenarClaves(entrada[clave]);
  }
  return ordenado;
}

function canonizarArgs(crudo: string): string {
  const limpio = crudo.trim();
  if (!limpio) return "{}";
  try {
    return JSON.stringify(ordenarClaves(JSON.parse(limpio)));
  } catch {
    return limpio;
  }
}

function normalizarPista(pista: string): string {
  return pista.trim().replace(/\\/g, "/").replace(/\s+/g, " ");
}

interface PasoRegistrado {
  firma: string;
  mutoDisco: boolean;
  resumen: string;
}

interface Deteccion {
  patron: PatronDeEstancamiento;
  aviso: string;
  paraElModelo: string;
  motivo: string;
  /** Identificador `(pistaNorm|hash)` cuando la deteccion viene de `erroresDeCorrerRepetidos`. */
  claveCorrer?: string;
}

export class DetectorDeEstancamiento {
  private readonly pasos: PasoRegistrado[] = [];
  /** Fallos acumulados por `(nombre, pista, hashSalida)` desde la ultima mutacion exitosa en disco. */
  private readonly fallosSinMutacion = new Map<string, number>();
  /**
   * Fallos consecutivos de `correr` por `pistaNormalizada` con el MISMO `hashSalida`,
   * incluso si hubo ediciones entre medias. Solo se limpia con codigo `0` o un error distinto.
   */
  private readonly erroresDeCorrerRepetidos = new Map<string, { hash: string; veces: number }>();
  private avisosEmitidos = 0;
  private alertaActiva: { patron: PatronDeEstancamiento; pasosPersistiendo: number; claveCorrer?: string } | null = null;

  registrarPaso(llamadas: LlamadaRegistrada[]): DecisionDeEstancamiento {
    if (llamadas.length === 0) return { accion: "seguir" };

    const mutoDisco = llamadas.some((l) => l.mutacionExitosa);
    // Una mutacion real en disco reinicia `fallosSinMutacion`, pero NO
    // `erroresDeCorrerRepetidos`: editar en bucle chocando contra el MISMO error si es estancamiento.
    if (mutoDisco) this.fallosSinMutacion.clear();

    const firmas: string[] = [];
    const clavesDeFallo = new Set<string>();
    const correrFallidosEnPaso = new Set<string>();
    const nombres: string[] = [];

    for (const l of llamadas) {
      const hash = hashCorto(normalizarSalida(l.salida));
      const argsCan = canonizarArgs(l.args);
      firmas.push(`${l.nombre}|${argsCan}|${l.fallo ? "1" : "0"}|${hash}`);
      const pistaNorm = normalizarPista(l.pista);
      nombres.push(pistaNorm ? `${l.nombre}(${pistaNorm})` : l.nombre);
      if (l.fallo && !mutoDisco) {
        clavesDeFallo.add(`${l.nombre}|${pistaNorm}|${hash}`);
      }
      if (l.nombre === "correr") {
        if (l.fallo) {
          const previo = this.erroresDeCorrerRepetidos.get(pistaNorm);
          if (previo && previo.hash === hash) {
            previo.veces++;
          } else {
            this.erroresDeCorrerRepetidos.set(pistaNorm, { hash, veces: 1 });
          }
          correrFallidosEnPaso.add(pistaNorm);
        } else {
          // Solo un comando terminado con codigo 0 (nunca uno pasado a segundo plano) limpia el error.
          const exitoReal = !l.enSegundoPlano && (l.codigoCorrer === undefined || l.codigoCorrer === 0);
          if (exitoReal) {
            this.erroresDeCorrerRepetidos.delete(pistaNorm);
            correrFallidosEnPaso.delete(pistaNorm);
          }
        }
      }
    }

    for (const clave of clavesDeFallo) {
      this.fallosSinMutacion.set(clave, (this.fallosSinMutacion.get(clave) ?? 0) + 1);
    }

    const paso: PasoRegistrado = {
      firma: firmas.join("\n"),
      mutoDisco,
      resumen: nombres.slice(0, 3).join(", "),
    };
    this.pasos.push(paso);
    if (this.pasos.length > HISTORIAL_MAX) this.pasos.shift();

    const deteccion = this.detectar(clavesDeFallo, correrFallidosEnPaso, paso.resumen);
    if (deteccion === null) {
      // No limpiar la alerta activa de `erroresDeCorrerRepetidos` cuando un paso
      // intermedio (p. ej. `editar_archivo`) no dispara deteccion; solo limpiarla
      // si ese comando ya salio con 0 o produjo un error distinto.
      if (this.alertaActiva?.claveCorrer !== undefined) {
        const sep = this.alertaActiva.claveCorrer.lastIndexOf("|");
        const pistaAlerta = this.alertaActiva.claveCorrer.slice(0, sep);
        const hashAlerta = this.alertaActiva.claveCorrer.slice(sep + 1);
        const vigente = this.erroresDeCorrerRepetidos.get(pistaAlerta);
        if (!vigente || vigente.hash !== hashAlerta) this.alertaActiva = null;
      } else {
        this.alertaActiva = null;
      }
      return { accion: "seguir" };
    }

    const persisteAlerta =
      this.alertaActiva !== null &&
      (this.alertaActiva.claveCorrer === undefined ||
        this.alertaActiva.claveCorrer === deteccion.claveCorrer ||
        correrFallidosEnPaso.has(
          this.alertaActiva.claveCorrer.slice(0, this.alertaActiva.claveCorrer.lastIndexOf("|")),
        ));

    if (persisteAlerta && this.alertaActiva !== null) {
      this.alertaActiva.pasosPersistiendo++;
      if (this.alertaActiva.pasosPersistiendo >= PASOS_PERSISTENCIA_MAX) {
        return { accion: "parar", patron: deteccion.patron, motivo: deteccion.motivo };
      }
      return { accion: "seguir" };
    }

    if (this.avisosEmitidos >= AVISOS_MAX_POR_TURNO) {
      return { accion: "parar", patron: deteccion.patron, motivo: deteccion.motivo };
    }

    this.avisosEmitidos++;
    this.alertaActiva = {
      patron: deteccion.patron,
      pasosPersistiendo: 0,
      ...(deteccion.claveCorrer !== undefined ? { claveCorrer: deteccion.claveCorrer } : {}),
    };
    return {
      accion: "avisar",
      patron: deteccion.patron,
      aviso: deteccion.aviso,
      paraElModelo: deteccion.paraElModelo,
    };
  }

  private detectar(
    clavesDeFalloActuales: Set<string>,
    correrFallidosEnPaso: Set<string>,
    resumenActual: string,
  ): Deteccion | null {
    // 1. Repeticion exacta (A, A, A) sin mutacion exitosa en disco entre medias.
    if (this.pasos.length >= UMBRAL_REPETICION) {
      const ultimos = this.pasos.slice(-UMBRAL_REPETICION);
      const base = ultimos[0]!;
      if (!ultimos.some((p) => p.mutoDisco) && ultimos.every((p) => p.firma === base.firma)) {
        return {
          patron: "repeticion_exacta",
          aviso: `Posible estancamiento: el modelo repitio ${UMBRAL_REPETICION} veces lo mismo (${resumenActual}); se le pide cambiar de enfoque.`,
          paraElModelo:
            `AVISO DE ESTANCAMIENTO: acabas de repetir ${UMBRAL_REPETICION} veces seguidas exactamente la misma llamada ` +
            `(${resumenActual}) con el mismo resultado, sin avanzar. No repitas esa llamada otra vez: cambia de enfoque, ` +
            `edita lo necesario, o cierra con \`terminar\` explicando el bloqueo.`,
          motivo: `el modelo repitio la misma llamada (${resumenActual}) sin avanzar aun tras avisarle.`,
        };
      }
    }

    // 2. Fallos repetidos sobre el mismo objetivo sin mutacion exitosa entre medias.
    for (const clave of clavesDeFalloActuales) {
      const veces = this.fallosSinMutacion.get(clave) ?? 0;
      if (veces >= UMBRAL_REPETICION) {
        return {
          patron: "fallos_repetidos",
          aviso: `Posible estancamiento: ${veces} fallos repetidos en ${resumenActual} sin cambios en disco; se le pide cambiar de enfoque.`,
          paraElModelo:
            `AVISO DE ESTANCAMIENTO: ${resumenActual} ha fallado ${veces} veces con el mismo error sin cambios ` +
            `en los archivos entre intentos. No insistas con lo mismo: relee el error o el archivo, prueba otra ` +
            `solucion, o cierra con \`terminar\` explicando el problema.`,
          motivo: `${resumenActual} fallo repetidamente con el mismo error sin cambios en disco.`,
        };
      }
    }

    // 3. Bucle de parches fallidos: `correr` choca >= 3 veces contra el MISMO error pese a editar entre medias.
    for (const pistaNorm of correrFallidosEnPaso) {
      const registro = this.erroresDeCorrerRepetidos.get(pistaNorm);
      if (registro && registro.veces >= UMBRAL_REPETICION) {
        return {
          patron: "fallos_repetidos",
          claveCorrer: `${pistaNorm}|${registro.hash}`,
          aviso: `Posible estancamiento: ${resumenActual} fallo ${registro.veces} veces con el mismo error pese a editar entre medias; se le pide replantear el enfoque.`,
          paraElModelo:
            `AVISO DE ESTANCAMIENTO: ${resumenActual} ha fallado ${registro.veces} veces seguidas con el MISMO error ` +
            `pese a tus ediciones entre medias. Los parches no estan atacando la causa raiz: relee el error y el codigo ` +
            `implicado, cambia de diagnostico, o cierra con \`terminar\` explicando el bloqueo.`,
          motivo: `${resumenActual} fallo repetidamente con el mismo error pese a editar entre intentos.`,
        };
      }
    }

    // 4. Ping-pong alternante (A, B, A, B, A, B): 3 ciclos completos (6 pasos) sin mutar el disco.
    const ventana = CICLOS_PING_PONG * 2;
    if (this.pasos.length >= ventana) {
      const ultimos = this.pasos.slice(-ventana);
      const a = ultimos[0]!;
      const b = ultimos[1]!;
      if (
        a.firma !== b.firma &&
        !ultimos.some((p) => p.mutoDisco) &&
        ultimos.every((p, idx) => p.firma === (idx % 2 === 0 ? a.firma : b.firma))
      ) {
        return {
          patron: "ping_pong",
          aviso: `Posible estancamiento: bucle alternante entre ${a.resumen} y ${b.resumen}; se le pide cambiar de enfoque.`,
          paraElModelo:
            `AVISO DE ESTANCAMIENTO: llevas ${CICLOS_PING_PONG} ciclos alternando entre (${a.resumen}) y (${b.resumen}) ` +
            `con los mismos resultados y sin modificar ningun archivo. Rompe el ciclo: toma una decision con lo que ya ` +
            `sabes, cambia de estrategia, o cierra con \`terminar\`.`,
          motivo: `bucle alternante repetido entre (${a.resumen}) y (${b.resumen}) sin progreso.`,
        };
      }
    }

    return null;
  }
}
