/**
 * Puertas de seguridad del bucle: orden explicito e inmutable antes de ejecutar.
 *
 * Orden: argumentos cortados -> modo plan -> reglas del proyecto (`deny`) ->
 * permiso de la persona (`web`, `fuera`, `correr`, `borrar`) -> punto de retorno.
 * Sin frameworks de middlewares ni hooks magicos: cada comprobacion se lee de arriba abajo.
 */

import { readdirSync, statSync } from "node:fs";

import type { Caja, RutaDeFuera } from "../caja.js";
import type { AlEvento } from "../eventos.js";
import { soloLee } from "../herramientas.js";
import type { LlamadaDeHerramienta } from "../historial.js";
import { NOMBRE_REGLAS, reglaQueBloquea } from "../permisos.js";
import type { Reglas } from "../permisos.js";
import type { RedDeSeguridad } from "../puntos.js";
import { descripcionDe, enUnaLinea, pistaDe } from "./sistema.js";

/**
 * Lo que se le pregunta a la persona: antes de algo que no tiene vuelta atras
 * (`borrar`), de una linea de `correr` con programas de fuera de la lista, que
 * corren fuera de la caja, o de una herramienta que sale de la carpeta de trabajo
 * (`fuera`, usuario 02-11: «mas libre, como Claude Code»).
 */
export type PeticionDePermiso =
  | {
      herramienta: "fuera";
      /** La herramienta que sale: `leer_archivo`, `correr`... */
      nombre: string;
      /** Las rutas REALES de fuera, y si es para leer o escribir. */
      rutas: RutaDeFuera[];
      /** Lo que se aprueba con «no volver a preguntar por esta carpeta» (en esta conversacion). */
      carpetas: string[];
      /** Si se puede contestar eso (no, si es una raiz de disco). */
      guardable: boolean;
      /** Lo que tiene que saber quien aprueba: que alli no hay deshacer, o que lo leido va al modelo. */
      aviso: string;
      /** La linea, si es `correr`. */
      comando?: string;
      /** Dicho en una linea: "escribir C:\Users\x\Downloads\notas.md". */
      detalle: string;
    }
  | {
      herramienta: "borrar";
      ruta: string;
      recursivo: boolean;
      /** Dicho para una persona: "vieja y los 12 archivos que tiene dentro". */
      detalle: string;
    }
  | {
      herramienta: "correr";
      /** La linea entera, tal cual: lo que se aprueba es ESO. */
      comando: string;
      /** Los de fuera de la lista, por su nombre: lo unico que el si deja pasar. */
      programas: string[];
      /** Si se puede contestar "no vuelvas a preguntar" (no, si alguno va escrito con su ruta). */
      guardable: boolean;
      /** Lo que se le dice a la persona de lo que eso puede hacer. */
      aviso: string;
      /** La linea, para quien pinta como en `borrar`. */
      detalle: string;
    }
  | {
      herramienta: "web";
      /** URL exacta solicitada por `leer_url`. */
      url: string;
      /** Dominio normalizado que se puede aprobar durante la conversacion. */
      dominio: string;
      guardable: boolean;
      aviso: string;
      detalle: string;
    };

/**
 * Quien contesta a una peticion de permiso. Si no hay nadie --las pruebas, el
 * banco, una tuberia--: `borrar` se hace sin preguntar, y lo de fuera de la lista
 * de `correr` se rechaza, como antes de que se pudiera pedir.
 */
export type Permiso = (peticion: PeticionDePermiso) => Promise<RespuestaDePermiso>;

/**
 * Lo que contesta la persona. `"siempre"`: en `correr`, no volver a preguntar por esos
 * programas en esta carpeta (lo guarda la sesion); en `fuera`, por esas carpetas en
 * esta conversacion (lo aprueba el bucle en la caja); en `web`, por ese dominio en esta
 * conversacion. En `borrar` es un si.
 */
export type RespuestaDePermiso = boolean | "siempre";

/** [usuario, 02-11] Lo que tiene que saber quien deja escribir fuera de la carpeta de trabajo. */
export const AVISO_FUERA_ESCRIBIR =
  "Esto es fuera de la carpeta de trabajo, y ahí no hay deshacer: el punto de retorno solo cubre la carpeta de trabajo.";
/** Y quien deja leer: lo leido viaja al proveedor del modelo. */
export const AVISO_FUERA_LEER = "Esto es fuera de la carpeta de trabajo: lo que lea se le manda al modelo.";

/** [usuario, 02-11] Lo que tiene que saber quien aprueba una linea de fuera de la lista. */
export const AVISO_FUERA_DE_LA_CAJA =
  "Esto corre FUERA de la caja: puede tocar cualquier archivo del equipo y la red.";

/** Lo que tiene que saber quien aprueba consultar una URL externa con `leer_url`. */
export const AVISO_WEB =
  "Esto consulta una pagina externa por GET (solo lectura): su texto limpio llega al modelo como dato externo.";

/** Pista de la fila cuando una llamada llego con JSON cortado o mal formado. */
export const PISTA_ARGS_CORTADOS = "argumentos cortados";

/** Si los argumentos de una llamada son JSON entero, con el mismo criterio que al ejecutarla. */
export function argumentosEnteros(llamada: LlamadaDeHerramienta): boolean {
  try {
    JSON.parse(llamada.function.arguments || "{}");
    return true;
  } catch {
    return false;
  }
}

/**
 * La promesa, o un rechazo en cuanto se corte.
 *
 * Para lo que espera a una persona (la pregunta de permiso): quien pregunta
 * puede no enterarse del corte, y el turno no puede quedarse colgado de una
 * respuesta que ya no va a llegar.
 */
export function hastaElCorte<T>(promesa: Promise<T>, senal?: AbortSignal): Promise<T> {
  if (!senal) return promesa;
  return new Promise<T>((listo, fallo) => {
    const alCortar = (): void => fallo(new Error("Interrumpido por el usuario."));
    if (senal.aborted) return alCortar();
    senal.addEventListener("abort", alCortar, { once: true });
    promesa.then(
      (valor) => {
        senal.removeEventListener("abort", alCortar);
        listo(valor);
      },
      (error: unknown) => {
        senal.removeEventListener("abort", alCortar);
        fallo(error);
      },
    );
  });
}

/** Lo que se le ensena a la persona antes de borrar: que y cuanto. */
export function peticionDeBorrar(
  caja: Caja,
  args: Record<string, unknown>,
): Extract<PeticionDePermiso, { herramienta: "borrar" }> {
  const ruta = String(args["ruta"] ?? "");
  const recursivo = args["recursivo"] === true;
  let detalle = ruta;
  if (recursivo) {
    try {
      const destino = caja.resolver(ruta);
      if (statSync(destino).isDirectory()) {
        const cuantos = readdirSync(destino, { recursive: true, withFileTypes: true })
          .filter((e) => e.isFile()).length;
        detalle = `${ruta} y los ${cuantos} archivos que tiene dentro`;
      }
    } catch {
      detalle = `${ruta} y todo lo que tenga dentro`;
    }
  }
  return { herramienta: "borrar", ruta, recursivo, detalle };
}

/**
 * La pregunta de una linea de `correr` con programas de fuera de la lista, el
 * error que la hace innecesaria (`{ error }`), o null si no hay nada que preguntar.
 */
export function peticionDeCorrer(
  caja: Caja,
  args: Record<string, unknown>,
): { pedir: PeticionDePermiso } | { error: string } | null {
  const comando = typeof args["comando"] === "string" ? args["comando"] : "";
  const carpeta = typeof args["carpeta"] === "string" ? args["carpeta"] : undefined;
  // Con `=== null` y `in`, que estrechan tambien sin `strictNullChecks`: asi lo
  // lee `ver_codigo`, y este repo tiene que salirle limpio.
  const pedido = caja.queHayQuePedir(comando, carpeta);
  if (pedido === null) return null;
  if ("error" in pedido) return { error: pedido.error };
  return {
    pedir: {
      herramienta: "correr",
      comando,
      programas: pedido.programas,
      guardable: pedido.guardable,
      aviso: AVISO_FUERA_DE_LA_CAJA,
      detalle: comando,
    },
  };
}

/** El verbo de cada ruta, dicho para una persona. */
function verboDe(nombre: string, ruta: RutaDeFuera): string {
  if (ruta.acceso === "leer") return nombre === "listar" || nombre === "correr" ? "entrar en" : "leer";
  if (nombre === "borrar") return "borrar";
  if (nombre === "mover") return "mover";
  return "escribir en";
}

/**
 * La pregunta de una herramienta que sale de la carpeta de trabajo, el error que la
 * hace innecesaria, o null si no sale. Lo mira la caja (`queHayQuePedirFuera`).
 */
export function peticionDeFuera(
  caja: Caja,
  nombre: string,
  args: Record<string, unknown>,
): { pedir: Extract<PeticionDePermiso, { herramienta: "fuera" }> } | { error: string } | null {
  const pedido = caja.queHayQuePedirFuera(nombre, args);
  if (pedido === null) return null;
  if ("error" in pedido) return { error: pedido.error };
  const comando = nombre === "correr" && typeof args["comando"] === "string" ? args["comando"] : undefined;
  return {
    pedir: {
      herramienta: "fuera",
      nombre,
      rutas: pedido.rutas,
      carpetas: pedido.carpetas,
      guardable: pedido.guardable,
      aviso: pedido.rutas.some((r) => r.acceso === "escribir") ? AVISO_FUERA_ESCRIBIR : AVISO_FUERA_LEER,
      ...(comando !== undefined ? { comando } : {}),
      detalle: pedido.rutas.map((r) => `${verboDe(nombre, r)} ${r.ruta}`).join("; "),
    },
  };
}

/**
 * Una llamada elegible para correr en paralelo con sus vecinas: solo lectura,
 * argumentos JSON validos, no prohibida por `escuadron.json` y dentro de la
 * carpeta (sin permiso temporal `estaVez`, que comparte estado en `Caja`).
 */
export interface LecturaLista {
  llamada: LlamadaDeHerramienta;
  nombre: string;
  args: Record<string, unknown>;
  fila: { nombre: string; pista: string; descripcion?: string };
}

export function lecturaEnParalelo(llamada: LlamadaDeHerramienta, caja: Caja, reglas: Reglas): LecturaLista | null {
  const nombre = llamada.function.name;
  if (
    nombre === "plan" ||
    nombre === "terminar" ||
    nombre === "memoria" ||
    nombre === "leer_url" ||
    nombre === "leer_skill" ||
    nombre === "ver_pagina" ||
    !soloLee(nombre)
  ) {
    return null;
  }
  let args: unknown = {};
  try {
    args = JSON.parse(llamada.function.arguments || "{}");
  } catch {
    return null;
  }
  if (typeof args !== "object" || args === null || Array.isArray(args)) return null;
  const crudos = args as Record<string, unknown>;
  if (reglaQueBloquea(reglas, nombre, crudos) !== null) return null;
  if (peticionDeFuera(caja, nombre, crudos) !== null) return null;
  return {
    llamada,
    nombre,
    args: crudos,
    fila: { nombre, pista: pistaDe(crudos, nombre), ...descripcionDe(nombre, crudos) },
  };
}

/** Error cuando los argumentos JSON llegaron cortados o mal formados. */
export function errorDeArgumentosCortados(nombre: string, argsRotos: string): string {
  return (
    `ERROR: los argumentos de '${nombre}' llegaron cortados o mal formados (JSON ` +
    `invalido: ${argsRotos}), asi que NO se ha ejecutado nada. Si mandabas un archivo ` +
    `grande entero, no cabe en una respuesta: escribe una primera parte con ` +
    `escribir_archivo y anade el resto por trozos con editar_archivo.`
  );
}

export type ResultadoPuertaPrevia =
  | { accion: "pasa" }
  | { accion: "negar"; motivo: string; pistaEspecial?: string };

/**
 * Puertas previas a toda herramienta (orden explicito e inmutable):
 * 1. Argumentos JSON cortados o mal formados (no se ejecutan como `{}` en silencio).
 * 2. Modo plan (`!soloLee(nombre)`): va antes del permiso y de la red.
 * 3. Reglas del proyecto (`escuadron.json` `deny`): detras del modo plan y delante del permiso.
 */
export function comprobarPuertasPrevias(entrada: {
  nombre: string;
  argsRotos: string;
  soloPlan: boolean;
  reglas: Reglas;
  crudos: Record<string, unknown>;
}): ResultadoPuertaPrevia {
  if (entrada.argsRotos) {
    return {
      accion: "negar",
      pistaEspecial: PISTA_ARGS_CORTADOS,
      motivo: errorDeArgumentosCortados(entrada.nombre, entrada.argsRotos),
    };
  }
  if (entrada.soloPlan && !soloLee(entrada.nombre)) {
    return {
      accion: "negar",
      motivo:
        `ERROR: estas en MODO PLAN y '${entrada.nombre}' toca el disco, asi que NO se ha ` +
        `ejecutado. Aqui solo puedes leer, buscar y listar. Estudia lo que haga falta y ` +
        `cierra con \`terminar\` explicando el plan que seguirias: los pasos en orden y ` +
        `que archivos tocarias. El usuario lo ejecutara despues, fuera del modo plan.`,
    };
  }
  const prohibida = reglaQueBloquea(entrada.reglas, entrada.nombre, entrada.crudos);
  if (prohibida !== null) {
    return {
      accion: "negar",
      motivo:
        `ERROR: '${entrada.nombre}' esta prohibido por una regla de ${NOMBRE_REGLAS} en este ` +
        `proyecto: \`${prohibida}\`. No es un fallo tuyo ni del comando: no lo reintentes ` +
        `de otra forma ni busques un rodeo. Sigue con el resto del trabajo y dilo en tu ` +
        `resumen.`,
    };
  }
  return { accion: "pasa" };
}

export type ResultadoPermisoWeb =
  | { accion: "pasa" }
  | { accion: "negar"; motivo: string }
  | { accion: "cortado" };

/** Puerta de permiso explicito por URL / dominio para `leer_url`. */
export async function comprobarPermisoWeb(entrada: {
  urlHref: string;
  dominio: string;
  permiso?: Permiso;
  senal?: AbortSignal;
  dominiosAprobados: Set<string>;
}): Promise<ResultadoPermisoWeb> {
  if (!entrada.permiso) {
    return {
      accion: "negar",
      motivo:
        `ERROR: consultar ${entrada.urlHref} requiere permiso del usuario, y aqui no hay nadie que lo de. ` +
        `No insistas: trabaja con lo que hay en el proyecto o pideselo al usuario en tu resumen.`,
    };
  }
  if (entrada.dominiosAprobados.has(entrada.dominio)) return { accion: "pasa" };

  let respuestaWeb: RespuestaDePermiso = false;
  try {
    respuestaWeb = await hastaElCorte(
      entrada.permiso({
        herramienta: "web",
        url: entrada.urlHref,
        dominio: entrada.dominio,
        guardable: true,
        aviso: AVISO_WEB,
        detalle: entrada.urlHref,
      }),
      entrada.senal,
    );
  } catch (error) {
    if (entrada.senal?.aborted !== true) throw error;
  }
  if (entrada.senal?.aborted === true) return { accion: "cortado" };
  if (respuestaWeb === false) {
    return {
      accion: "negar",
      motivo:
        `ERROR: el usuario no ha dado permiso para consultar ${entrada.urlHref}. ` +
        `No insistas ni lo intentes por otra via (tampoco con \`correr\`): sigue con lo que tienes.`,
    };
  }
  if (respuestaWeb === "siempre") entrada.dominiosAprobados.add(entrada.dominio);
  return { accion: "pasa" };
}

export type ResultadoPuertasDeCaja =
  | { accion: "pasa"; estaVez: string[] | null; aprobados?: ReadonlySet<string> }
  | { accion: "negar"; motivo: string }
  | { accion: "cortado" };

/**
 * Puertas de permiso interactivas para herramientas de caja (orden explicito e inmutable):
 * 1. Fuera de la carpeta de trabajo (`peticionDeFuera`).
 * 2. Programas de fuera de la lista blanca en `correr` (`peticionDeCorrer`).
 * 3. Borrado irreversible (`peticionDeBorrar`, salvo si ya se pregunto por `fuera`).
 */
export async function comprobarPuertasDeCaja(entrada: {
  caja: Caja;
  nombre: string;
  crudos: Record<string, unknown>;
  permiso?: Permiso;
  senal?: AbortSignal;
}): Promise<ResultadoPuertasDeCaja> {
  const { caja, nombre, crudos, permiso, senal } = entrada;
  const cortado = (): boolean => senal?.aborted === true;

  // Fuera de la carpeta de trabajo (usuario, 02-11): detras de las reglas del
  // proyecto, y delante de lo demas, porque sin este si no se toca nada. Sin
  // nadie que conteste se rechaza, como siempre se rechazo: el banco y el piloto
  // no cambian. Lo que no se haria aunque dijera que si --el `.git` de fuera, un
  // archivo de claves, lo que no existe-- se dice sin preguntar.
  let estaVez: string[] | null = null;
  let fueraPreguntado = false;
  const fuera = peticionDeFuera(caja, nombre, crudos);
  if (fuera !== null) {
    if (!permiso) {
      const rutas = "pedir" in fuera ? fuera.pedir.rutas.map((r) => r.ruta).join(", ") : "esa ruta";
      return {
        accion: "negar",
        motivo:
          `ERROR: ${rutas} queda fuera de la carpeta de trabajo (${caja.raiz}), y fuera de ella hace falta el ` +
          "permiso de la persona; aqui no hay nadie que lo de, asi que no se ha tocado nada. Trabaja dentro de la " +
          "carpeta, y si de verdad hace falta salir, diselo al usuario en tu resumen.",
      };
    }
    if ("error" in fuera) {
      return { accion: "negar", motivo: `ERROR: ${fuera.error}` };
    }
    let respuesta: RespuestaDePermiso = false;
    try {
      respuesta = await hastaElCorte(permiso(fuera.pedir), senal);
    } catch (error) {
      if (!cortado()) throw error;
    }
    if (cortado()) return { accion: "cortado" };
    if (respuesta === false) {
      return {
        accion: "negar",
        motivo:
          `ERROR: el usuario no ha dado permiso para ${fuera.pedir.detalle}, fuera de la carpeta de trabajo, ` +
          "asi que no se ha tocado nada. No insistas ni lo intentes por otra via (tampoco con `correr`): sigue con " +
          "el resto del trabajo y dilo en tu resumen.",
      };
    }
    if (respuesta === "siempre" && fuera.pedir.guardable) {
      caja.aprobarCarpetas(fuera.pedir.carpetas);
    } else {
      estaVez = fuera.pedir.carpetas;
    }
    fueraPreguntado = true;
  }

  /** Lo de la caja con el si de esta vez puesto, si lo hay: lo de dentro de la llamada lo ve. */
  const conEstaVez = <T>(hacer: () => Promise<T>): Promise<T> =>
    estaVez ? caja.conPermisoEstaVez(estaVez, hacer) : hacer();

  // Lo de fuera de la lista de `correr`, ANTES de la red como `borrar`, y
  // solo con alguien que conteste: sin nadie, la caja lo rechaza como
  // siempre, y el banco y el piloto miden lo mismo que antes. Lo que no se
  // podria aprobar --una bandera que abre la caja, un programa que no esta--
  // se dice sin preguntar: un si que despues no vale es una pregunta de mas.
  let aprobados: ReadonlySet<string> | undefined;
  if (nombre === "correr" && permiso) {
    const pedido = await conEstaVez(async () => peticionDeCorrer(caja, crudos));
    if (pedido !== null && "error" in pedido) {
      return { accion: "negar", motivo: `ERROR: ${pedido.error}` };
    }
    if (pedido !== null && "pedir" in pedido && pedido.pedir.herramienta === "correr") {
      const peticion = pedido.pedir;
      let permitido = false;
      try {
        permitido = (await hastaElCorte(permiso(peticion), senal)) !== false;
      } catch (error) {
        if (!cortado()) throw error;
      }
      if (cortado()) return { accion: "cortado" };
      if (!permitido) {
        return {
          accion: "negar",
          motivo:
            `ERROR: el usuario no ha dado permiso para correr esta linea (${peticion.programas.join(", ")}, ` +
            `fuera de la caja), asi que no se ha ejecutado nada de ella. No insistas ni lo intentes por otra ` +
            `via: si de verdad lo necesitas, pideselo al usuario en tu resumen y sigue con el resto del trabajo.`,
        };
      }
      // Solo estos, y solo para esta linea: la caja no se lo guarda.
      aprobados = new Set(peticion.programas);
    }
  }

  // Lo que no tiene vuelta atras se pregunta ANTES de la red: si la
  // persona dice que no, no se va a tocar nada y el punto sobraria.
  // Fuera ya se pregunto, y esa pregunta dice que es borrar: dos seguidas por lo
  // mismo ensenan a contestar sin leer.
  if (nombre === "borrar" && permiso && crudos["ruta"] && !fueraPreguntado) {
    const peticion = peticionDeBorrar(caja, crudos);
    let permitido = false;
    try {
      permitido = (await hastaElCorte(permiso(peticion), senal)) !== false;
    } catch (error) {
      if (!cortado()) throw error;
    }
    // Un Ctrl+C con la pregunta delante corta el turno: no es un "no", y
    // contarlo como tal le diria al modelo que busque otra forma de seguir.
    if (cortado()) return { accion: "cortado" };
    if (!permitido) {
      // Un ERROR, y no un "vale": para el modelo es lo mismo que una
      // herramienta que se niega, y ya sabe seguir sin ella.
      return {
        accion: "negar",
        motivo:
          `ERROR: el usuario no ha dado permiso para borrar ${peticion.ruta}. No insistas ni ` +
          `lo intentes por otra via (tampoco con \`correr\`): sigue con el resto del trabajo ` +
          `y dilo en tu resumen.`,
      };
    }
  }

  return { accion: "pasa", estaVez, ...(aprobados !== undefined ? { aprobados } : {}) };
}

export interface EstadoDePunto {
  punto: string | null;
  puntoIntentado: boolean;
}

/**
 * Crea el punto de retorno de este turno justo antes de la primera herramienta
 * que no solo lee (`!soloLee(nombre)`), una sola vez por turno.
 */
export function asegurarPuntoDeRetorno(entrada: {
  red: RedDeSeguridad | null;
  estado: EstadoDePunto;
  nombre: string;
  etiqueta: string;
  textoUsuario: string;
  mensajeDelTurno: number;
  puntosPropios: Map<string, { mensaje: number; antesDe: string }>;
  alEvento: AlEvento;
}): void {
  const { red, estado, nombre, etiqueta, textoUsuario, mensajeDelTurno, puntosPropios, alEvento } = entrada;
  // La red, justo debajo y justo a tiempo: ANTES de ejecutar, nunca
  // despues. Un punto tomado tras escribir devuelve al estado ya roto: el
  // boton de deshacer estaria ahi, y no desharia nada. La condicion va al
  // reves --lo que NO solo lee-- porque `correr` no parece escribir y
  // escribe: `node guion.js` crea archivos.
  if (!red || estado.puntoIntentado || soloLee(nombre)) return;
  estado.puntoIntentado = true;
  estado.punto = red.crear(etiqueta);
  // En cuanto existe, no al cerrar: un Ctrl+C a mitad del turno dejaria
  // la carpeta cambiada y a la persona sin saber a donde volver.
  if (estado.punto) {
    // Desde aqui se puede volver a el desde la ventana (`volverA`).
    puntosPropios.set(estado.punto, { mensaje: mensajeDelTurno, antesDe: enUnaLinea(textoUsuario) });
    alEvento({ tipo: "punto", punto: estado.punto });
  }
  // Dicho, porque un usuario sin red Y sin saberlo es lo peor de los
  // dos mundos. Y una sola vez: un aviso en cada escritura se ignora.
  if (!estado.punto && red.motivo) {
    alEvento({ tipo: "aviso", texto: `Sin deshacer en este turno: ${red.motivo}` });
  }
}

export type ResultadoDePuertas =
  | { accion: "pasa"; estaVez: string[] | null; aprobados?: ReadonlySet<string> }
  | { accion: "negar"; motivo: string; pistaEspecial?: string }
  | { accion: "cortado" };

/**
 * Pipeline completo de puertas para herramientas estandar de caja:
 * `argsRotos -> soloPlan -> deny -> permisos (fuera/correr/borrar) -> punto de retorno`.
 */
export async function comprobarPuertas(entrada: {
  caja: Caja;
  nombre: string;
  argsRotos: string;
  soloPlan: boolean;
  reglas: Reglas;
  crudos: Record<string, unknown>;
  permiso?: Permiso;
  senal?: AbortSignal;
  red: RedDeSeguridad | null;
  estadoPunto: EstadoDePunto;
  etiquetaPunto: string;
  textoUsuario: string;
  mensajeDelTurno: number;
  puntosPropios: Map<string, { mensaje: number; antesDe: string }>;
  alEvento: AlEvento;
}): Promise<ResultadoDePuertas> {
  const previa = comprobarPuertasPrevias(entrada);
  if (previa.accion !== "pasa") return previa;

  const cajaRes = await comprobarPuertasDeCaja(entrada);
  if (cajaRes.accion !== "pasa") return cajaRes;

  asegurarPuntoDeRetorno({
    red: entrada.red,
    estado: entrada.estadoPunto,
    nombre: entrada.nombre,
    etiqueta: entrada.etiquetaPunto,
    textoUsuario: entrada.textoUsuario,
    mensajeDelTurno: entrada.mensajeDelTurno,
    puntosPropios: entrada.puntosPropios,
    alEvento: entrada.alEvento,
  });

  return cajaRes;
}
