#!/usr/bin/env node
/**
 * La cara de terminal. Traduce eventos a lineas; no decide nada.
 *
 *   npx escuadron "arregla el bug de bot.js, falla al leer un JSON vacio"
 *   npx escuadron "escribe un script que renombre fotos por fecha" --dir trabajo
 *   npx escuadron --dir trabajo              (en una terminal: modo chat)
 *   npx escuadron --chat --dir trabajo
 *   npx escuadron --puntos --dir trabajo
 *   npx escuadron --deshacer <punto> --dir trabajo
 *   npx escuadron --seguir --dir trabajo     (retoma la ultima conversacion)
 *   npx escuadron --hilos --dir trabajo
 *
 * Que esto sea tan corto es la prueba de que el motor esta bien: toda la
 * logica vive en `bucle.ts` y aqui solo se pinta. La interfaz web sera otro
 * archivo igual de corto, escuchando los mismos eventos.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { Caja, faltaEnAnadidas } from "./caja.js";
import { resolverEjecutable } from "./comando.js";
import { expandir, leerComando, noExiste, nombreInvocado } from "./comandos.js";
import { Conversacion, MAX_PASOS } from "./bucle.js";
import type { PeticionDePermiso } from "./bucle.js";
import { crearPedir } from "./modelo.js";
import { almacenDeMemoria, carpetaDeMemoria, olvidarMemoria } from "./memoria.js";
import { fuenteDeOficio } from "./oficio/oficio.js";
import { datosDelTurno, lineaDelPaso, resultadoEnPantalla } from "./pantalla.js";
import { Puntos } from "./puntos.js";
import type { Evento, EventoDeSesion } from "./eventos.js";
import { carpetaDeHilos, hilosDe, leerHilo, mismaCarpeta } from "./hilos.js";
import type { Hilo } from "./hilos.js";
import { SI, SIEMPRE, Sesion } from "./sesion.js";
import type { Contestacion } from "./sesion.js";
import { fuenteDeSkills } from "./skills.js";
import { topeDeSalida } from "./topes.js";

const COLOR = process.stdout.isTTY && !process.env["NO_COLOR"];
const gris = (t: string) => (COLOR ? `\x1b[90m${t}\x1b[0m` : t);
const verde = (t: string) => (COLOR ? `\x1b[32m${t}\x1b[0m` : t);
const rojo = (t: string) => (COLOR ? `\x1b[31m${t}\x1b[0m` : t);
const amarillo = (t: string) => (COLOR ? `\x1b[33m${t}\x1b[0m` : t);
const negrita = (t: string) => (COLOR ? `\x1b[1m${t}\x1b[0m` : t);

const MARCAS = { pendiente: "○", haciendo: "◐", hecho: "●" } as const;

/** El resultado de una herramienta va sangrado bajo su nombre, linea a linea. */
const sangrar = (texto: string): string => texto.split("\n").map((l) => `     ${l}`).join("\n");

let enTexto = false;
/** Lo mismo para el razonamiento, que va en su propio parrafo. */
let enPensamiento = false;
/**
 * Razonamiento que llego con la respuesta ya empezada. Sale cuando la respuesta
 * cierra su parrafo: [medido por el usuario, 17-09-2026] pintado en el acto,
 * un "." de razonamiento partia "Hola." en "H" y "ola." con una linea en medio.
 */
let pensadoTarde = "";
/** La carpeta del turno, para poder escribir la orden de deshacer entera. */
let carpetaDelTurno = "trabajo";
/**
 * En el chat la cabecera sale una vez: modelo, carpeta y programas no cambian
 * de un mensaje a otro, y repetirlos en cada uno es ruido entre respuestas.
 */
let modoChat = false;
let cabeceraPintada = false;

/**
 * La orden exacta para deshacer, lista para copiar.
 *
 * Entera y con la carpeta: un "puedes deshacer" sin la orden deja al usuario
 * buscando como, justo en el momento en que algo acaba de salir mal.
 */
const ordenDeshacer = (punto: string) => `${LLAMADA} --deshacer ${punto} --dir "${carpetaDelTurno}"`;

/**
 * Como se llama a esta CLI en ESTA maquina, para que la orden se pueda copiar.
 *
 * [medido, 12-09-2026, en la terminal del usuario] Imprimia `escuadron
 * --deshacer …`, y en esa maquina no hay ningun `escuadron` en el PATH: se lanza
 * con `node dist/cli.js`. La orden copiada tal cual daba "no se reconoce como
 * nombre de un cmdlet" justo en el momento de querer deshacer. Si esta instalada
 * (`npm link`, `npm i -g`), se usa el nombre corto.
 */
const LLAMADA = resolverEjecutable("escuadron") ? "escuadron" : `node "${process.argv[1]}"`;

function pintarDeshacer(punto: string | undefined, cambios: string | undefined): void {
  if (!punto) return;
  if (cambios) console.log(gris(`    cambios: ${cambios}`));
  console.log(gris(`    para deshacer: ${ordenDeshacer(punto)}`));
}

export function pintarEnTerminal(evento: Evento): void {
  // En la terminal no hay linea de actividad: lo que escribe sale al ejecutarse. Y
  // antes de lo de abajo, que cerraria el parrafo o el pensamiento a medias.
  if (evento.tipo === "preparando") return;
  // El texto sale por `trozo` segun se genera; cualquier otro evento cierra el
  // parrafo para que no se peguen dos cosas en la misma linea. Menos el
  // razonamiento: con la respuesta a medias, espera a que acabe.
  if (evento.tipo === "pensando" && enTexto) {
    pensadoTarde += evento.texto;
    return;
  }
  if (evento.tipo !== "pensando" && enPensamiento) {
    process.stdout.write("\n");
    enPensamiento = false;
  }
  if (evento.tipo !== "trozo" && enTexto) {
    process.stdout.write("\n");
    enTexto = false;
    if (pensadoTarde) {
      process.stdout.write(gris(`   (piensa) ${pensadoTarde}`) + "\n");
      pensadoTarde = "";
    }
  }

  switch (evento.tipo) {
    case "inicio":
      carpetaDelTurno = evento.carpeta;
      if (modoChat && cabeceraPintada) break;
      cabeceraPintada = true;
      console.log(negrita(`\n  ${evento.modelo}`) + gris(datosDelTurno(evento.carpeta, evento.pasos)));
      // En modo plan NO se ensena la lista de programas: no puede correr
      // ninguno, y ensenarla invitaria a creer que si.
      console.log(
        evento.soloPlan
          ? negrita("  MODO PLAN") + gris(": solo mira. No escribe, no borra y no ejecuta nada.\n")
          : gris(`  puede correr: ${evento.permitidos.join(", ")}` +
              // Con alguien delante, lo demas se pregunta (`bucle.ts`); sin nadie, no corre.
              `${process.stdin.isTTY ? "; lo demas, preguntandote antes" : ""}\n`),
      );
      break;
    case "paso":
      console.log(gris(`\n  ${lineaDelPaso(evento.n, evento.de)}`));
      break;
    case "plan":
      for (const p of evento.pasos) console.log(`   ${MARCAS[p.estado]} ${p.texto}`);
      break;
    case "pensando":
      // En gris y con marca al empezar: sin color (una tuberia, NO_COLOR) la
      // marca es lo unico que separa lo que piensa de lo que contesta.
      if (!enPensamiento) {
        process.stdout.write(gris("   (piensa) "));
        enPensamiento = true;
      }
      process.stdout.write(gris(evento.texto));
      break;
    case "trozo":
      process.stdout.write(evento.texto);
      enTexto = true;
      break;
    case "textoFin":
      break; // ya salio en trozos
    case "herramienta":
      console.log(`   ${negrita(evento.nombre)} ${gris(evento.pista)}`);
      break;
    case "resultado": {
      // Cuanto se ensena y en que orden lo decide `pantalla.ts`; aqui solo se pinta.
      const { texto, notas } = resultadoEnPantalla(evento.nombre, evento.texto, evento.datos);
      console.log(evento.datos.fallo ? rojo(sangrar(texto)) : gris(sangrar(texto)));
      // Donde esta la salida entera, en gris aunque el comando fallara: no es el fallo.
      for (const nota of notas) console.log(gris(sangrar(nota)));
      break;
    }
    case "aviso":
      console.log(gris(`   ! ${evento.texto}`));
      break;
    case "punto":
      // Nada mas existir, y con la orden entera: si el turno se corta a mitad,
      // lo que hay que teclear para volver ya esta en pantalla.
      console.log(gris(`   · punto de retorno guardado. Para deshacer: ${ordenDeshacer(evento.punto)}`));
      break;
    case "charla":
      // El texto ya salio en trozos; lo gastado, no. [medido por el usuario,
      // 14-09-2026] "lee suma.js y dime que hace" acababa sin decir lo que
      // costo, y una pregunta asi es de lo mas comun que se le hace.
      if (evento.uso) console.log(gris(`    ${evento.uso.texto}\n`));
      break;
    case "fin":
      // Un resumen que ya salio en trozos no se repite detras del ✓; lo que
      // sigue (lo tocado, el deshacer, el gasto) si es nuevo.
      console.log(verde(evento.resumenYaEnsenado ? "\n  ✓" : `\n  ✓ ${evento.resumen}`));
      if (evento.tocados.length) console.log(gris(`    tocados: ${evento.tocados.join(", ")}`));
      pintarDeshacer(evento.punto, evento.cambios?.texto);
      if (evento.uso) console.log(gris(`    ${evento.uso.texto}`));
      console.log(gris(`    ${evento.pasosUsados} pasos\n`));
      break;
    case "error":
      console.log(rojo(`\n  ✗ ${evento.texto}`));
      if (evento.tocados?.length) console.log(gris(`    tocados: ${evento.tocados.join(", ")}`));
      pintarDeshacer(evento.punto, evento.cambios?.texto);
      // Tambien aqui: un turno que se agota es justo cuando mas importa saber
      // lo que se gasto, y es el caso en el que se olvida ensenarlo.
      if (evento.uso) console.log(gris(`    ${evento.uso.texto}`));
      console.log("");
      break;
    case "cancelado":
      // En amarillo y sin la ✗ de los fallos: nada fallo, la persona pidio
      // parar. Con lo mismo que un cierre, porque lo escrito sigue en el disco.
      // Y eso solo si se llego a ejecutar algo que escribe: tras un corte que
      // solo miro o pensaba, la frase es falsa.
      console.log(
        amarillo(`\n  ■ Interrumpido.${evento.pudoTocar ? " Lo hecho hasta el corte sigue en el disco." : ""}`),
      );
      if (evento.tocados.length) console.log(gris(`    tocados: ${evento.tocados.join(", ")}`));
      pintarDeshacer(evento.punto, evento.cambios?.texto);
      console.log(gris(`    ${evento.gasto}`));
      console.log(gris(`    ${evento.pasosUsados} pasos\n`));
      break;
    default: {
      // Lo que hace verdad que "anadir un evento y no pintarlo no compila": sin
      // esto, un `switch` sin el caso nuevo compila igual y el evento se pierde
      // en silencio.
      const sinPintar: never = evento;
      void sinPintar;
    }
  }
}

/**
 * Lo que dice la sesion ademas del motor. Lo que es solo del chat (el `>`, el
 * eco por una tuberia) lo pone `chatear` por encima, porque necesita su lector.
 */
function pintarSesion(evento: EventoDeSesion): void {
  switch (evento.tipo) {
    case "usuario":
    case "esperando":
    case "listo":
      break;
    case "comando":
      // Se ensena cual se uso: si no, un encargo que el usuario no escribio
      // aparece en pantalla sin que se sepa de donde salio.
      console.log(gris(`\n  /${evento.nombre}`));
      break;
    case "sinComando":
      console.log(rojo(`\n  ✗ ${evento.texto}\n`));
      break;
    case "permiso":
      process.stdout.write(
        evento.correr
          ? preguntaDeCorrer(evento.detalle, evento.correr.programas, evento.correr.guardable, evento.correr.aviso)
          : evento.fuera
            ? preguntaDeFuera(evento.detalle, evento.fuera.carpetas, evento.fuera.guardable, evento.fuera.aviso, evento.fuera.comando)
            : evento.web
              ? preguntaDeWeb(evento.web.url, evento.web.dominio, evento.web.guardable, evento.web.aviso)
              : `\n   ? ¿Borrar ${evento.detalle}? [s/N] `,
      );
      break;
    // La terminal no deshace asi (lo hace `--deshacer`, en otra ejecucion), pero
    // si algun dia le llega, que lo diga.
    case "deshecho":
      console.log(gris(`\n  ↺ Archivos devueltos a antes de «${evento.antesDe}» (${evento.cambios.texto}).`));
      break;
    case "rehecho":
      console.log(gris(`\n  ↺ Rehecho: los archivos vuelven a como estaban antes de deshacer (${evento.cambios.texto}).`));
      break;
    default:
      // Sin caso aqui para un evento nuevo de la sesion, esto no compila: solo
      // los del motor caben en `pintarEnTerminal`.
      pintarEnTerminal(evento);
  }
}

/** Quien pinta lo que dice la sesion. El chat lo cambia por uno que tiene su lector. */
let pintar: (evento: EventoDeSesion) => void = pintarSesion;

/** La conversacion del turno en marcha, para poder decir lo gastado si se corta. */
let enMarcha: Conversacion | null = null;

/** `22-09 23:15`, en la hora de esta maquina. */
function fechaCorta(iso: string): string {
  const f = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(f.getDate())}-${dos(f.getMonth() + 1)} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

/** La orden entera para seguir, como la de deshacer: sin ella, el hilo guardado no lo encuentra nadie. */
function pintarComoSeguir(sesion: Sesion): void {
  const hilo = sesion.hiloGuardado;
  if (!hilo) return;
  console.log(gris(`    para seguir esta conversacion: ${LLAMADA} --seguir --dir "${hilo.carpeta}"\n`));
}

/**
 * La unica salida por Ctrl+C, este donde este el turno.
 *
 * Dice lo gastado: [medido por el usuario, 14-09-2026] los dos Ctrl+C salian
 * con 130 y sin la linea de tokens, y el de la pregunta de permiso ni siquiera
 * decia que se habia interrumpido. Cortar es justo cuando uno quiere saber lo
 * que le costo.
 */
function salirPorCtrlC(): never {
  // Lo del disco, solo si el turno llego a ejecutar algo que escribe: como en
  // `cancelado`, tras un turno que solo miro la frase es falsa.
  const tocado = enMarcha?.pudoTocarAlCortar() ?? false;
  console.log(
    rojo(`\n\n  ✗ Interrumpido.${tocado ? " Lo escrito sigue en el disco; si hubo punto, su orden esta arriba." : ""}`),
  );
  const gasto = enMarcha?.gastoAlCortar();
  if (gasto) console.log(gris(`    ${gasto}`));
  console.log("");
  process.exit(130);
}

/**
 * La pregunta de una linea de `correr` con programas de fuera de la lista: la linea
 * entera, tal cual, y que va fuera de la caja. `siempre` solo si se puede guardar.
 */
/**
 * La pregunta antes de salir de la carpeta de trabajo (usuario, 02-11): que se hace y
 * con que ruta real, el aviso, y «siempre» para no volver a preguntar por esa carpeta
 * en esta conversacion.
 */
function preguntaDeFuera(detalle: string, carpetas: string[], guardable: boolean, aviso: string, comando?: string): string {
  const linea = comando === undefined ? "" : `\n     $ ${comando}`;
  const siempre = guardable ? `, siempre = y no volver a preguntar por ${carpetas.join(", ")} en esta conversacion` : "";
  return `\n   ? ${aviso}${linea}\n     ¿Dejarle ${detalle}? [s/N${siempre}] `;
}

function preguntaDeCorrer(linea: string, programas: string[], guardable: boolean, aviso: string): string {
  const siempre = guardable ? `, siempre = y no volver a preguntar por ${programas.join(", ")} aqui` : "";
  return `\n   ? ${aviso}\n     $ ${linea}\n     ¿Ejecutar? [s/N${siempre}] `;
}

function preguntaDeWeb(url: string, dominio: string, guardable: boolean, aviso: string): string {
  const siempre = guardable ? `, siempre = y no volver a preguntar por ${dominio} en esta conversacion` : "";
  return `\n   ? ${aviso}\n     GET ${url}\n     ¿Consultar? [s/N${siempre}] `;
}

/**
 * Pregunta en la terminal antes de borrar, o antes de una linea con programas de
 * fuera de la lista.
 *
 * Solo se usa con alguien delante: con la entrada redirigida --un guion, una
 * tuberia-- no hay a quien preguntar, y esperar a un teclado que no existe es
 * colgarse. Por defecto NO: un Enter distraido no borra nada.
 */
async function preguntarEnTerminal(peticion: PeticionDePermiso): Promise<Contestacion> {
  const lector = createInterface({ input: process.stdin, output: process.stdout });
  // Sin esto, un Ctrl+C durante la pregunta solo pausa la entrada y el agente
  // se queda esperando para siempre.
  lector.on("SIGINT", () => {
    lector.close();
    salirPorCtrlC();
  });
  try {
    if (peticion.herramienta === "correr") {
      const respuesta = (await lector.question(
        preguntaDeCorrer(peticion.comando, peticion.programas, peticion.guardable, peticion.aviso),
      )).trim();
      return peticion.guardable && SIEMPRE.test(respuesta) ? "siempre" : SI.test(respuesta);
    }
    if (peticion.herramienta === "fuera") {
      const respuesta = (await lector.question(
        preguntaDeFuera(peticion.detalle, peticion.carpetas, peticion.guardable, peticion.aviso, peticion.comando),
      )).trim();
      return peticion.guardable && SIEMPRE.test(respuesta) ? "siempre" : SI.test(respuesta);
    }
    if (peticion.herramienta === "web") {
      const respuesta = (await lector.question(
        preguntaDeWeb(peticion.url, peticion.dominio, peticion.guardable, peticion.aviso),
      )).trim();
      return peticion.guardable && SIEMPRE.test(respuesta) ? "siempre" : SI.test(respuesta);
    }
    const respuesta = await lector.question(`\n   ? ¿Borrar ${peticion.detalle}? [s/N] `);
    return SI.test(respuesta.trim());
  } finally {
    lector.close();
  }
}

/**
 * El modo chat: varios mensajes, una conversacion. Cada linea es un turno, con
 * la memoria de los anteriores.
 *
 * **Ctrl+C, como en Claude Code:** con un turno en marcha lo corta y vuelve al
 * `>` (el motor emite `cancelado` con lo gastado y la orden de deshacer); en el
 * `>` borra lo escrito, y con la linea vacia avisa y un segundo antes de 2 s
 * sale. **Un Ctrl+C mas mientras se corta sale del programa**: si algo no
 * suelta, la persona no se queda atrapada.
 *
 * **Un solo lector para toda la sesion**, y no uno por mensaje: por una tuberia
 * un lector se traga varias lineas de golpe y, al cerrarlo, las que no leyo se
 * pierden. Lo que se escribe mientras trabaja se queda en la cola de la sesion
 * y sale como el mensaje siguiente; la pregunta de borrar solo la contesta una
 * linea escrita DESPUES de hacerla (ver `Sesion.recibir`).
 */
async function chatear(sesion: Sesion, primero: string): Promise<number> {
  const terminal = process.stdin.isTTY === true;
  const lector = createInterface({ input: process.stdin, output: process.stdout, terminal, historySize: 200 });
  const PROMPT = negrita("> ");

  lector.on("line", (linea) => sesion.recibir(linea));
  lector.on("close", () => sesion.cerrarEntrada());

  pintar = (evento) => {
    if (evento.tipo === "esperando") {
      lector.setPrompt(PROMPT);
      if (terminal) lector.prompt();
      return;
    }
    if (evento.tipo === "usuario") {
      // Por una tuberia no hay eco: sin esto no se sabe a que contesta cada cosa.
      if (!terminal) console.log(gris(`\n> ${evento.texto}`));
      return;
    }
    // Sin prompt mientras trabaja: lo que se escriba se pintaria detras de "> ".
    if (evento.tipo === "inicio") lector.setPrompt("");
    pintarSesion(evento);
  };

  let ultimoCtrlC = 0;
  const alCtrlC = (): void => {
    const corte = sesion.cortar();
    if (corte === "yaCortaba") salirPorCtrlC();
    if (corte === "cortado") return;
    if (lector.line) {
      // Con algo escrito, se borra: al final de la linea y todo hacia atras.
      lector.write(null, { ctrl: true, name: "e" });
      lector.write(null, { ctrl: true, name: "u" });
      return;
    }
    const ahora = Date.now();
    if (ahora - ultimoCtrlC < 2_000) {
      lector.close();
      return;
    }
    ultimoCtrlC = ahora;
    process.stdout.write(gris("\n  (Ctrl+C otra vez para salir, o escribe /salir)\n"));
    lector.prompt();
  };
  // Con terminal, readline recibe el Ctrl+C como tecla; sin ella (una tuberia,
  // otro programa que manda la senal), llega al proceso.
  lector.on("SIGINT", alCtrlC);
  process.on("SIGINT", alCtrlC);

  console.log(
    gris(
      "\n  Modo chat: escribe y pulsa Enter. Ctrl+C corta lo que este haciendo;" +
      " /salir, o Ctrl+C dos veces en el >, para salir.",
    ),
  );

  // El primero llega ya resuelto desde la linea de ordenes (un /comando ya
  // expandido): la sesion no lo vuelve a interpretar.
  await sesion.atender(primero);

  process.off("SIGINT", alCtrlC);
  lector.close();
  pintarComoSeguir(sesion);
  return 0;
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      dir: { type: "string", default: "trabajo" },
      "add-dir": { type: "string", multiple: true },
      pasos: { type: "string" },
      modelo: { type: "string" },
      "base-url": { type: "string" },
      deshacer: { type: "string" },
      puntos: { type: "boolean" },
      plan: { type: "boolean" },
      chat: { type: "boolean" },
      seguir: { type: "boolean" },
      hilo: { type: "string" },
      hilos: { type: "boolean" },
      memoria: { type: "boolean" },
      "olvidar-memoria": { type: "boolean" },
      ayuda: { type: "boolean", short: "h" },
    },
  });
  const carpeta = path.resolve(values.dir ?? "trabajo");

  if (values.memoria) {
    console.log(`\n  ${almacenDeMemoria().listar(carpeta).replace(/\n/g, "\n  ")}`);
    console.log(gris(`\n  guardada en ${carpetaDeMemoria()}\n`));
    return 0;
  }

  if (values["olvidar-memoria"]) {
    const borro = olvidarMemoria(carpeta);
    console.log(
      borro
        ? verde(`\n  ✓ Memoria del proyecto borrada para ${carpeta}.\n`)
        : gris(`\n  No habia memoria guardada para ${carpeta}.\n`),
    );
    return 0;
  }

  // Deshacer y ver los puntos van en su propia ejecucion: la CLI es de un
  // turno, asi que el punto llega en OTRA llamada. Por eso el almacen sale de
  // la ruta de la carpeta y no de nada que viva en memoria. Y van antes de
  // pedir la clave: para esto no hace falta hablar con ningun modelo.
  if (values.puntos) {
    const historia = new Puntos(carpeta).historia();
    if (!historia.length) {
      console.log(gris(`\n  No hay puntos guardados para ${carpeta}.\n`));
      return 0;
    }
    console.log(negrita(`\n  Puntos de ${carpeta}`) + gris("  (el mas nuevo arriba)\n"));
    for (const h of historia) console.log(`   ${h.punto.slice(0, 12)}  ${gris(h.cuando.padEnd(16))}  ${h.etiqueta}`);
    console.log(gris(`\n  para volver a uno: ${LLAMADA} --deshacer <punto> --dir "${carpeta}"\n`));
    return 0;
  }

  if (values.deshacer) {
    const puntos = new Puntos(carpeta);
    const rescate = puntos.volverA(values.deshacer);
    if (!rescate) {
      console.error(rojo(`\n  ✗ No pude volver a ese punto: ${puntos.motivoAlVolver || "sin detalle"}.\n`));
      return 1;
    }
    console.log(verde(`\n  ✓ Carpeta devuelta a como estaba en ${values.deshacer.slice(0, 12)}.`));
    console.log(gris(`    para rehacer: ${LLAMADA} --deshacer ${rescate} --dir "${carpeta}"\n`));
    return 0;
  }

  // Los hilos se listan como los puntos: sin clave y sin modelo.
  if (values.hilos) {
    const hilos = hilosDe(carpeta);
    if (!hilos.length) {
      console.log(gris(`\n  No hay hilos guardados para ${carpeta}.\n`));
      return 0;
    }
    console.log(negrita(`\n  Hilos de ${carpeta}`) + gris("  (el mas reciente arriba)\n"));
    for (const h of hilos) {
      const cuantos = `${h.mensajes} mensajes`;
      console.log(`   ${h.id}  ${gris(fechaCorta(h.actualizado))}  ${gris(cuantos.padEnd(12))}  ${h.titulo}`);
    }
    console.log(gris(`\n  para seguir el ultimo: ${LLAMADA} --seguir --dir "${carpeta}"`));
    console.log(gris(`  para seguir otro:      ${LLAMADA} --hilo <id> --dir "${carpeta}"\n`));
    return 0;
  }

  // Un comando guardado (`/fallo "..."`) se resuelve ANTES que nada: su texto
  // no acompana al encargo, ES el encargo. Y si no existe se para aqui, sin
  // gastar una llamada al modelo con una plantilla vacia.
  let tarea = positionals.join(" ").trim();
  const invocado = nombreInvocado(positionals[0]);
  if (invocado !== null) {
    const guardado = leerComando(invocado);
    if (!guardado) {
      console.error(rojo(`\n  ✗ ${noExiste(invocado)}\n`));
      return 2;
    }
    tarea = expandir(guardado.texto, positionals.slice(1).join(" "));
    // Se ensena cual se uso: si no, un encargo que el usuario no escribio
    // aparece en pantalla sin que se sepa de donde salio.
    console.log(gris(`\n  /${guardado.nombre}`));
  }

  // Sin encargo y con una terminal delante, se conversa. Sin terminal (un
  // guion, una tuberia) sigue siendo una llamada mal hecha y sale con 2: quedarse
  // esperando lineas que nadie va a escribir es colgarse. `--chat` lo fuerza.
  const chat =
    values.chat === true ||
    (!tarea && !values.ayuda && process.stdin.isTTY === true && process.stdout.isTTY === true);

  if (values.ayuda || (!tarea && !chat)) {
    console.log(
      `\n  ${LLAMADA} "lo que quieres que haga" [--dir carpeta] [--pasos 24] [--modelo id]\n` +
      `  ${LLAMADA} [--dir carpeta]                       en una terminal: modo chat (tambien --chat)\n` +
      `  ${LLAMADA} "lo que quieres que haga" --plan    mira y dice que haria, SIN tocar nada\n` +
      `  ${LLAMADA} /fallo "lo que paso"                 usa un comando guardado tuyo\n` +
      `  ${LLAMADA} --puntos [--dir carpeta]\n` +
      `  ${LLAMADA} --deshacer <punto> [--dir carpeta]\n` +
      `  ${LLAMADA} --seguir [--dir carpeta]              retoma la ultima conversacion de esa carpeta\n` +
      `  ${LLAMADA} --hilos [--dir carpeta]               las guardadas; --hilo <id> retoma una\n\n` +
      `  El modelo pide herramientas y esta maquina las ejecuta, dentro de --dir.\n` +
      `  Fuera de ella, te pregunta antes; --add-dir <carpeta> (las veces que quieras)\n` +
      `  la deja como la de trabajo. La clave sale de OPENAI_API_KEY (o de un .env al lado).\n\n` +
      `  Con --plan solo puede leer, buscar y listar: no escribe, no borra y no\n` +
      `  ejecuta programas. Para ver que haria antes de dejarle tocar el proyecto.\n\n` +
      `  En el chat, Ctrl+C corta lo que este haciendo y vuelves a escribir; /salir,\n` +
      `  o Ctrl+C dos veces seguidas en el >, cierra.\n\n` +
      `  Cada conversacion se guarda al acabar cada turno, con lo que el agente leyo\n` +
      `  y lo que escribiste, en ${carpetaDeHilos()}.\n`,
    );
    return values.ayuda ? 0 : 2;
  }

  // Antes de pedir nada: `Number("abc")` es NaN, y un bucle con tope NaN no da
  // ni una vuelta y se "agota" sin haber empezado.
  const maxPasos = values.pasos === undefined ? MAX_PASOS : Number(values.pasos);
  if (!Number.isInteger(maxPasos) || maxPasos < 1) {
    console.error(rojo(`\n  --pasos tiene que ser un entero mayor que 0 (llego '${values.pasos}').\n`));
    return 2;
  }

  // El hilo a retomar, antes de la clave: si no se puede retomar, no hay nada
  // que preguntarle al modelo. Y la ambiguedad no se resuelve, se rechaza.
  if (values.seguir && values.hilo !== undefined) {
    console.error(rojo("\n  --seguir retoma el ultimo hilo y --hilo uno concreto: elige uno de los dos.\n"));
    return 2;
  }
  let retomado: Hilo | null = null;
  if (values.hilo !== undefined) {
    const leido = leerHilo(values.hilo);
    if ("motivo" in leido) {
      console.error(rojo(`\n  ✗ No se puede retomar: ${leido.motivo}.\n`));
      return 2;
    }
    // Un hilo es de su carpeta: el modelo se acuerda de lo que leyo alli.
    if (!mismaCarpeta(leido.hilo.carpeta, carpeta)) {
      console.error(
        rojo(`\n  ✗ Ese hilo es de ${leido.hilo.carpeta}, no de ${carpeta}. Para seguirlo:\n`) +
          gris(`    ${LLAMADA} --hilo ${leido.hilo.id} --dir "${leido.hilo.carpeta}"\n`),
      );
      return 2;
    }
    retomado = leido.hilo;
  } else if (values.seguir) {
    const ultimo = hilosDe(carpeta)[0];
    if (!ultimo) {
      console.error(
        rojo(`\n  ✗ No hay ningun hilo guardado para ${carpeta}.`) +
          gris(" Se guardan al acabar cada turno; los que hay salen con --hilos.\n"),
      );
      return 2;
    }
    // La lista trae solo el resumen: retomarlo es leerlo entero, y validarlo.
    const leido = leerHilo(ultimo.id);
    if ("motivo" in leido) {
      console.error(rojo(`\n  ✗ No se puede retomar: ${leido.motivo}.\n`));
      return 2;
    }
    retomado = leido.hilo;
  }

  // Node trae lector de .env desde la 20.12: una dependencia menos, y en un
  // agente que ejecuta codigo ajeno cada dependencia cuenta.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    console.error(rojo("\n  Falta OPENAI_API_KEY. Ponla en el entorno o en un .env al lado.\n"));
    return 1;
  }

  // Como el `--add-dir` de Claude Code: dentro de ellas, como en la de trabajo.
  const anadidas = values["add-dir"] ?? [];
  const falta = faltaEnAnadidas(anadidas);
  if (falta) {
    console.error(rojo(`\n  ${falta}\n`));
    return 2;
  }
  const caja = new Caja(carpeta, { anadidas });
  const modelo = values.modelo ?? process.env["ESCUADRON_MODELO"] ?? "gpt-4o-mini";
  const baseURL = values["base-url"] ?? process.env["OPENAI_BASE_URL"];
  // El de ese modelo, de `ESCUADRON_MAX_TOKENS` (tambien la del `.env`) o de
  // `topes.json`; sin nada, el de siempre. Lo que no vale se dice y no se usa.
  const tope = topeDeSalida({ modelo, baseURL });
  for (const aviso of tope.avisos) console.error(amarillo(`\n  ! ${aviso}`));
  const pedir = crearPedir({
    apiKey,
    modelo,
    ...(baseURL ? { baseURL } : {}),
    maxTokens: tope.maxTokens,
    comoBajarElTope: tope.comoBajarlo,
  });

  // La red va aqui y no por defecto en `Conversacion`: las pruebas del bucle
  // no necesitan git, y crear repositorios de verdad en cada una seria lento y
  // ensuciaria la maquina.
  const conversacion = new Conversacion(
    caja,
    pedir,
    modelo,
    new Puntos(caja.raiz),
    fuenteDeOficio(),
    almacenDeMemoria(),
    fuenteDeSkills(),
  );
  enMarcha = conversacion;
  const base = { maxPasos, ...(values.plan ? { soloPlan: true } : {}) };
  // En el chat se pregunta en la misma entrada, y solo con alguien delante. Un
  // encargo suelto abre su propio lector para preguntar (abajo).
  const sesion = new Sesion(conversacion, {
    carpeta,
    base,
    preguntar: chat && process.stdin.isTTY === true,
    alEvento: (evento) => pintar(evento),
  });

  if (retomado) {
    sesion.retomar(retomado);
    console.log(
      gris(
        `\n  retomando el hilo ${retomado.id}: ${retomado.estado.mensajes.length} mensajes, ` +
          `del ${fechaCorta(retomado.actualizado)} ("${retomado.titulo}")`,
      ),
    );
  }

  try {
    if (chat) {
      modoChat = true;
      return await chatear(sesion, tarea);
    }

    // Un turno suelto: Ctrl+C sale por `process.exit`, y no a pelo: asi corren
    // los `exit` que matan lo que `correr` hubiera dejado arrancado. En el chat,
    // en cambio, corta el turno y no el programa (ver `chatear`).
    process.on("SIGINT", () => salirPorCtrlC());
    const resumen = await sesion.turno(tarea, process.stdin.isTTY ? preguntarEnTerminal : undefined);
    pintarComoSeguir(sesion);

    // El codigo de salida dice si cerro, no si "fue bien": un turno que se agota
    // sin `terminar` dejo trabajo a medias y quien lo llame tiene que saberlo.
    return resumen === null ? 1 : 0;
  } finally {
    conversacion.cerrar();
  }
}

// `exitCode` y no `process.exit()`: se deja que el proceso termine solo.
// [medido, 12-09-2026] En Node 24 sobre Windows, `process.exit(1)` justo despues
// de una llamada HTTP del SDK revienta en libuv (`Assertion failed:
// !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c`) y el proceso sale
// con 127: 5 de 5 veces tras un 403 del proveedor. Con `exitCode`, 5 de 5 salen
// con 1. El codigo de salida es el contrato de esta CLI (0 cerro, 1 no) y
// justo cuando algo falla es cuando quien la llama lo necesita.
// Ver nodejs/node#56645. Los Ctrl+C siguen usando `process.exit(130)`: ahi hay
// que salir aunque haya una peticion a medias.
main().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error(rojo(`\n  ✗ ${(error as Error).stack ?? String(error)}\n`));
    process.exitCode = 1;
  },
);
