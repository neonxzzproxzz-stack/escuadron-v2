/**
 * El piloto v0: escuadron le pasa UNA tarea aprobada a Claude Code (`claude -p`)
 * en una rama aparte, y la juzga el mismo.
 *
 * Decidido por el usuario (26-09-2026): Opus 5.5 fijo, esfuerzo Extra
 * (`xhigh`), en la terminal, commits pequenos en su rama, y si Claude iba a
 * preguntar elige la opcion que recomendaria —solo si es reversible y cabe en
 * su rama— y lo apunta. Nunca fusiona ni sube nada: eso lo decide la persona
 * leyendo el informe.
 *
 * El orden importa, y cada paso tiene su porque:
 *
 *   1. Leer la tarea y el encargo DEL COMMIT de la base (`tareas.ts`).
 *   2. Un solo piloto a la vez (el candado): dos Claude en un equipo de 4 GB
 *      se estorban, y la bateria de uno mide la carga del otro.
 *   3. Pedir a Windows que no se suspenda (`despierto.ts`).
 *   4. La copia aparte con su rama (`git.ts`).
 *   5. **La bateria ANTES de Claude.** Si ya falla sin tocar nada, lo que falla
 *      es el entorno (la RAM, un proceso colgado), y la tarea fallaria igual:
 *      se para ANTES de gastar el uso del plan de la persona.
 *   6. `claude -p`, con plazo, tope de gasto y su flujo a un archivo linea a
 *      linea (si se corta, lo hecho hasta ahi se puede leer).
 *   7. El juez: nada fuera de la rama se movio, la bateria despues, el diff, y
 *      las pruebas que cambio corridas contra el codigo VIEJO (tienen que salir
 *      en rojo: si pasan, no prueban el arreglo).
 *   8. El informe, con el veredicto primero (`informe.ts`).
 *
 * Todo lo que es caro o de fuera (Claude, la bateria, Windows) se inyecta, como
 * `pedir` en el bucle: asi el piloto entero se prueba sin gastar una llamada.
 */

import { closeSync, createWriteStream, mkdirSync, openSync, readFileSync, rmSync, writeFileSync, type WriteStream } from "node:fs";
import { freemem } from "node:os";
import path from "node:path";

import { enUnaLinea, leerResumen, merecenRepetirse, veredicto } from "./bateria.js";
import { argumentosDeClaude, buscarClaude, configSinPush, entornoParaClaude, LectorDeFlujo, PERMITIDAS, PROHIBIDAS, type Configuracion, type LoQueDijo } from "./claude.js";
import { mantenerDespierto, type Despierto } from "./despierto.js";
import { commitDe, crearCopia, diferenciasDeHuella, git, huella, quitarCopia, type Copia } from "./git.js";
import { ESQUEMA_DEL_INFORME, escribirInforme, juzgar, leerInformeDeClaude, type Corrida, type IntentoDeBateria, type Juicio, type Rojo } from "./informe.js";
import { comoAcabo, lanzar, programa } from "./proceso.js";
import { revisar } from "./revision.js";
import { leerEncargo, leerTarea, rellenarEncargo } from "./tareas.js";

export interface Lanzable {
  programa: string;
  previos: string[];
}

export interface OpcionesDelPiloto {
  repo: string;
  base: string;
  tarea: string;
  /** Donde van las corridas y sus copias (fuera del repo). */
  carpetaDatos: string;
  modelo: string;
  esfuerzo: Configuracion["esfuerzo"];
  presupuestoUsd: number;
  plazoMin: number;
  /** De 0 a 1: si el uso semanal del plan llega aqui, se corta a Claude. Sin esto, no hay freno. */
  topeSemana?: number;
  /** De 0 a 1: lo mismo con la ventana de 5 h. Sin esto, no se mira. */
  topeCincoHoras?: number;
  /** Prepara todo y ensena la orden, sin crear la copia ni lanzar nada. */
  ensayo?: boolean;
  senal?: AbortSignal;
  aviso?: (linea: string) => void;
  entorno?: NodeJS.ProcessEnv;
  /** Lo de abajo solo lo cambian las pruebas. */
  claude?: Lanzable;
  /** La bateria: por defecto, `npm run todo` en la copia. */
  bateria?: (copia: string) => { programa: string; argumentos: string[] };
  /** Unas pruebas sueltas: por defecto, el vitest de la copia. */
  pruebasSueltas?: (copia: string, archivos: string[]) => { programa: string; argumentos: string[] };
  despierto?: () => Promise<Despierto>;
  plazoBateriaMs?: number;
  ahora?: () => Date;
}

export interface Salida {
  corrida: Corrida;
  juicio: Juicio | null;
  /** El informe en disco, si se escribio. */
  informe?: string;
}

/** Un piloto que no puede ni empezar: el mensaje es para la persona, tal cual. */
export class ErrorDelPiloto extends Error {}

const PLAZO_BATERIA_MS = 20 * 60_000;
const ARCHIVO_SIN_PUSH = "gitconfig-sin-push";

function sello(fecha: Date): string {
  const d = (n: number): string => String(n).padStart(2, "0");
  // Hora LOCAL, a proposito: el id de un hilo va en UTC y ya confundio (handoff del 25-09).
  return `${fecha.getFullYear()}${d(fecha.getMonth() + 1)}${d(fecha.getDate())}-${d(fecha.getHours())}${d(fecha.getMinutes())}${d(fecha.getSeconds())}`;
}

function mbLibres(): number {
  return Math.round(freemem() / 1024 / 1024);
}

// ── el candado ──────────────────────────────────────────────────────────────

function estaVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: existe, pero es de otro usuario. Vivo igual.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Un solo piloto a la vez. Un candado de un proceso que ya murio no cuenta. */
function tomarCandado(carpetaDatos: string): () => void {
  mkdirSync(carpetaDatos, { recursive: true });
  const archivo = path.join(carpetaDatos, "piloto.lock");
  for (let intento = 0; intento < 2; intento++) {
    try {
      const fd = openSync(archivo, "wx");
      writeFileSync(fd, String(process.pid));
      closeSync(fd);
      return () => rmSync(archivo, { force: true });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const pid = Number(readFileSync(archivo, "utf8").trim());
      if (Number.isInteger(pid) && pid > 0 && estaVivo(pid)) {
        throw new ErrorDelPiloto(`Ya hay un piloto corriendo (proceso ${pid}). Si no es asi, borra ${archivo}.`);
      }
      rmSync(archivo, { force: true });
    }
  }
  throw new ErrorDelPiloto(`No pude tomar el candado ${archivo}.`);
}

// ── la corrida ──────────────────────────────────────────────────────────────

export async function correrPiloto(o: OpcionesDelPiloto): Promise<Salida> {
  const ahora = o.ahora ?? (() => new Date());
  const aviso = o.aviso ?? (() => {});
  const entorno = o.entorno ?? process.env;
  const inicio = ahora();

  // 1. Lo aprobado, del commit de la base.
  const baseCommit = await commitDe(o.repo, o.base).catch(() => {
    throw new ErrorDelPiloto(`No existe la rama base «${o.base}» en ${o.repo}.`);
  });
  const tarea = await leerTarea(o.repo, baseCommit, o.tarea);
  if ("error" in tarea) throw new ErrorDelPiloto(tarea.error);
  const plantilla = await leerEncargo(o.repo, baseCommit);
  if (typeof plantilla !== "string") throw new ErrorDelPiloto(plantilla.error);

  const id = `${sello(inicio)}-${tarea.id}`;
  const rama = `piloto/${tarea.id}-${sello(inicio)}`;
  const encargo = rellenarEncargo(plantilla, { rama, base: o.base, tarea: tarea.texto });
  if (typeof encargo !== "string") throw new ErrorDelPiloto(encargo.error);

  const claude = o.claude ?? (() => {
    const hallado = buscarClaude(entorno);
    if ("error" in hallado) throw new ErrorDelPiloto(hallado.error);
    return { programa: hallado.ruta, previos: [], origen: hallado.origen };
  })();
  const configuracion: Configuracion = {
    modelo: o.modelo, esfuerzo: o.esfuerzo, presupuestoUsd: o.presupuestoUsd,
    permitidas: PERMITIDAS, prohibidas: PROHIBIDAS, esquema: ESQUEMA_DEL_INFORME,
  };
  const argumentos = [...claude.previos, ...argumentosDeClaude(configuracion, encargo)];

  const carpeta = path.join(o.carpetaDatos, "corridas", id);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(path.join(carpeta, "encargo.md"), encargo + "\n");
  writeFileSync(path.join(carpeta, "orden.json"), JSON.stringify({ programa: claude.programa, argumentos }, null, 2) + "\n");

  const c: Corrida = {
    id, tarea: { id: tarea.id, titulo: tarea.titulo }, rama,
    base: { nombre: o.base, commit: baseCommit },
    inicio: inicio.toISOString(), carpeta,
    claude: { ruta: claude.programa, origen: "origen" in claude ? String(claude.origen) : "inyectado" },
    pedido: {
      modelo: o.modelo, esfuerzo: o.esfuerzo, presupuestoUsd: o.presupuestoUsd, plazoMin: o.plazoMin,
      ...(o.topeSemana !== undefined ? { topeSemana: o.topeSemana } : {}),
      ...(o.topeCincoHoras !== undefined ? { topeCincoHoras: o.topeCincoHoras } : {}),
    },
    memoriaLibreMb: { inicio: mbLibres() },
    bateriaAntes: [], bateriaDespues: [], commits: [], fueraDeLaRama: [],
  };
  const guardar = (): void => writeFileSync(path.join(carpeta, "corrida.json"), JSON.stringify(c, null, 2) + "\n");
  guardar();

  if (o.ensayo) {
    aviso(`ensayo: nada lanzado. El encargo y la orden estan en ${carpeta}`);
    return { corrida: c, juicio: null };
  }

  const soltarCandado = tomarCandado(o.carpetaDatos);
  let despierto: Despierto | undefined;
  let copia: Copia | undefined;
  try {
    despierto = await (o.despierto ?? mantenerDespierto)();
    c.despierto = { puesto: despierto.puesto, ...(despierto.motivo ? { motivo: despierto.motivo } : {}) };
    if (!despierto.puesto) aviso(`OJO: no pude pedir que Windows no se suspenda (${despierto.motivo}). Si se duerme, la tarea muere.`);

    // 4. La copia aparte.
    aviso(`copia aparte en la rama ${rama}`);
    const laCopia = await crearCopia(o.repo, baseCommit, path.join(carpeta, "copia"), rama);
    copia = laCopia;
    c.copia = laCopia.carpeta;
    const antes = await huella(o.repo, o.base, rama);
    guardar();

    // La configuracion de git de la corrida, con el push bloqueado (ver `configSinPush`).
    const sinPush = path.join(carpeta, ARCHIVO_SIN_PUSH);
    writeFileSync(sinPush, configSinPush(entorno));
    const entornoDeLaCopia = entornoParaClaude(entorno, sinPush);
    const correrBateria = async (fase: "antes" | "despues"): Promise<IntentoDeBateria[]> => {
      const intentos: IntentoDeBateria[] = [];
      for (let i = 1; i <= 2; i++) {
        aviso(`bateria ${fase}${i > 1 ? `, otra vez (${intentos[0]?.veredicto})` : ""}...`);
        const orden = (o.bateria ?? bateriaPorDefecto)(laCopia.carpeta);
        const hecho = await lanzar({
          ...orden, carpeta: laCopia.carpeta, entorno: entornoDeLaCopia,
          plazoMs: o.plazoBateriaMs ?? PLAZO_BATERIA_MS, ...(o.senal ? { senal: o.senal } : {}),
        });
        const registro = path.join(carpeta, `bateria-${fase}-${i}.log`);
        const texto = `${hecho.stdout}\n${hecho.stderr}`;
        writeFileSync(registro, texto);
        const resumen = leerResumen(texto);
        const v = hecho.cortadoPorPlazo || hecho.interrumpido || hecho.errorAlLanzar ? "sin-resumen" : veredicto(resumen, hecho.codigo);
        intentos.push({ veredicto: v, linea: enUnaLinea(resumen), como: comoAcabo(hecho), ms: hecho.ms, registro });
        aviso(`bateria ${fase}: ${v} (${enUnaLinea(resumen)})`);
        if (!merecenRepetirse(v) || hecho.interrumpido) break;
      }
      return intentos;
    };

    // 5. El entorno, antes de gastar nada.
    c.bateriaAntes = await correrBateria("antes");
    guardar();
    const deAntes = c.bateriaAntes[c.bateriaAntes.length - 1];
    if (deAntes?.veredicto !== "verde") {
      c.parada = {
        fase: "entorno",
        motivo: `la bateria ya falla ANTES de tocar nada (${deAntes?.veredicto}: ${deAntes?.linea}; ${deAntes?.como}). ` +
          "Lo que falla es el entorno; no se lanzo Claude.",
      };
      return await cerrar(c, o, copia, rama, baseCommit, aviso);
    }
    if (o.senal?.aborted) {
      c.parada = { fase: "entorno", motivo: "cortado por el usuario antes de lanzar a Claude" };
      return await cerrar(c, o, copia, rama, baseCommit, aviso);
    }

    // 6. Claude.
    aviso(`claude -p con ${o.modelo} y esfuerzo ${o.esfuerzo} (tope ${o.plazoMin} min, ${o.presupuestoUsd} USD estimados)`);
    const lector = new LectorDeFlujo();
    const flujo = createWriteStream(path.join(carpeta, "claude.jsonl"));
    const errores = createWriteStream(path.join(carpeta, "claude-stderr.txt"));
    // El freno de uso (usuario, 27-09-2026): la semana del plan iba al 83% y una
    // tarea larga podia dejarle sin Claude hasta el reinicio. El uso llega en
    // cada respuesta (`rate_limit_event`), asi que se mira en vivo, no se
    // adivina antes. Lo commiteado hasta el corte se juzga igual. Y la ventana
    // de 5 h tambien (usuario, 27-09-2026): una tarea gasta ~18 puntos de ella y
    // ~1 de la semana [medido, dos tareas], asi que es la que aprieta.
    const freno = new AbortController();
    let frenado: string | undefined;
    const senal = o.senal ? AbortSignal.any([o.senal, freno.signal]) : freno.signal;
    const hecho = await lanzar({
      programa: claude.programa, argumentos, carpeta: laCopia.carpeta, entorno: entornoDeLaCopia,
      plazoMs: o.plazoMin * 60_000, senal,
      alLinea: (linea, canal) => {
        if (canal === "stderr") {
          errores.write(linea + "\n");
          return;
        }
        flujo.write(linea + "\n");
        const corto = lector.leer(linea);
        if (corto) for (const l of corto.split("\n")) aviso(`  claude · ${l.slice(0, 160)}`);
        if (frenado) return;
        const pct = (v: number): number => Math.round(v * 100);
        const semana = lector.dicho.uso?.ultimo.semana?.uso;
        const cinco = lector.dicho.uso?.ultimo.cincoHoras?.uso;
        if (o.topeSemana !== undefined && semana !== undefined && semana >= o.topeSemana) {
          frenado = `la semana del plan llego al ${pct(semana)}% (el freno esta en el ${pct(o.topeSemana)}%)`;
        } else if (o.topeCincoHoras !== undefined && cinco !== undefined && cinco >= o.topeCincoHoras) {
          frenado = `la ventana de 5 h del plan llego al ${pct(cinco)}% (el freno esta en el ${pct(o.topeCincoHoras)}%)`;
        }
        if (frenado) {
          aviso(`FRENO: ${frenado}. Corto a Claude; lo commiteado se juzga igual.`);
          freno.abort();
        }
      },
    });
    await Promise.all([cerrarFlujo(flujo), cerrarFlujo(errores)]);
    // Con el freno, `lanzar` lo ve como un corte de la senal: no fue la persona.
    c.claudeAcabo = { como: frenado ? "cortado por el freno de uso" : comoAcabo(hecho), ms: hecho.ms };
    c.dicho = lector.dicho;
    c.informeDeClaude = leerInformeDeClaude(lector.dicho);
    guardar();
    if (frenado) c.parada = { fase: "freno", motivo: frenado };
    else if (hecho.interrumpido) c.parada = { fase: "claude", motivo: "cortado por el usuario" };
    else if (hecho.errorAlLanzar) c.parada = { fase: "claude", motivo: `claude no arranco: ${hecho.errorAlLanzar}` };

    // 7. El juez. Aunque Claude acabara mal: lo que dejo en la rama se juzga igual.
    aviso("juez: lo que cambio...");
    c.fueraDeLaRama = diferenciasDeHuella(antes, await huella(o.repo, o.base, rama));
    c.commits = (await git(o.repo, ["log", "--format=%h %s", `${baseCommit}..${rama}`])).split(/\r?\n/).filter(Boolean);
    c.diffCorto = (await git(o.repo, ["diff", "--shortstat", baseCommit, rama])).trim() || "sin cambios";
    c.revision = revisar(await git(o.repo, ["diff", "--no-color", "--no-ext-diff", "-M", baseCommit, rama]));
    guardar();

    // Sin un solo cambio no hay nada que juzgar, y la bateria son 4 minutos:
    // pasa cuando Claude ni arranco (sin sesion iniciada, sin uso) [SUPUESTO].
    const nadaQueJuzgar = c.commits.length === 0 && c.revision.archivos.length === 0;
    if (nadaQueJuzgar) aviso("juez: la rama no tiene ningun cambio; no corro la bateria");
    // Tras el freno si se juzga: la bateria es local y no gasta el plan.
    if (!o.senal?.aborted && (!c.parada || c.parada.fase === "freno") && !nadaQueJuzgar) {
      c.bateriaDespues = await correrBateria("despues");
      guardar();
      c.rojo = await contraElViejo(c, o, baseCommit, rama, aviso);
      guardar();
    }
    return await cerrar(c, o, copia, rama, baseCommit, aviso);
  } catch (error) {
    c.parada ??= { fase: copia ? "juez" : "preparar", motivo: error instanceof Error ? error.message : String(error) };
    return await cerrar(c, o, copia, rama, baseCommit, aviso);
  } finally {
    await despierto?.soltar();
    soltarCandado();
  }
}

// ── la sonda ────────────────────────────────────────────────────────────────

export interface OpcionesDeLaSonda {
  carpetaDatos: string;
  modelo: string;
  esfuerzo: Configuracion["esfuerzo"];
  entorno?: NodeJS.ProcessEnv;
  claude?: Lanzable;
  plazoMs?: number;
  ahora?: () => Date;
}

export interface Sonda {
  carpeta: string;
  como: string;
  dicho: LoQueDijo;
  /** El inicio de su stderr, si dijo algo por ahi (un error de opciones sale ahi). */
  stderr: string;
}

const ENCARGO_DE_LA_SONDA =
  "Esto es una sonda del piloto de escuadron: comprueba que la orden funciona. No uses ninguna " +
  "herramienta ni leas nada. Contesta directamente con el informe: terminado false, resumen «sonda», " +
  "y las listas vacias.";

/**
 * UNA peticion minima con la MISMA orden que una tarea (modelo, esfuerzo,
 * permisos, esquema), en una carpeta vacia: para ver, antes de gastar una hora,
 * que la sesion esta iniciada, que las opciones se aceptan y que el flujo tiene
 * la forma que el lector espera [los SUPUESTO de `claude.ts` e `informe.ts`].
 * Gasta del plan, poco: un mensaje. Guarda el flujo tal cual en su carpeta, para
 * cambiar las muestras de las pruebas por las de verdad.
 */
export async function sondear(o: OpcionesDeLaSonda): Promise<Sonda> {
  const entorno = o.entorno ?? process.env;
  const claude = o.claude ?? (() => {
    const hallado = buscarClaude(entorno);
    if ("error" in hallado) throw new ErrorDelPiloto(hallado.error);
    return { programa: hallado.ruta, previos: [] };
  })();
  const carpeta = path.join(o.carpetaDatos, "sondas", sello((o.ahora ?? (() => new Date()))()));
  const vacia = path.join(carpeta, "vacia");
  mkdirSync(vacia, { recursive: true });
  const configuracion: Configuracion = {
    modelo: o.modelo, esfuerzo: o.esfuerzo, presupuestoUsd: 1,
    permitidas: PERMITIDAS, prohibidas: PROHIBIDAS, esquema: ESQUEMA_DEL_INFORME,
  };
  const lector = new LectorDeFlujo();
  const flujo = createWriteStream(path.join(carpeta, "claude.jsonl"));
  const hecho = await lanzar({
    programa: claude.programa,
    argumentos: [...claude.previos, ...argumentosDeClaude(configuracion, ENCARGO_DE_LA_SONDA)],
    carpeta: vacia, entorno: entornoParaClaude(entorno), plazoMs: o.plazoMs ?? 5 * 60_000,
    alLinea: (linea, canal) => {
      if (canal !== "stdout") return;
      flujo.write(linea + "\n");
      lector.leer(linea);
    },
  });
  await cerrarFlujo(flujo);
  writeFileSync(path.join(carpeta, "claude-stderr.txt"), hecho.stderr);
  return { carpeta, como: comoAcabo(hecho), dicho: lector.dicho, stderr: hecho.stderr.trim().slice(0, 1500) };
}

function cerrarFlujo(flujo: WriteStream): Promise<void> {
  return new Promise((listo) => flujo.end(() => listo()));
}

function bateriaPorDefecto(): { programa: string; argumentos: string[] } {
  const npm = programa("npm");
  if (!npm) throw new ErrorDelPiloto("npm no esta en el PATH");
  return { programa: npm.programa, argumentos: [...npm.previos, "run", "todo"] };
}

function pruebasSueltasPorDefecto(copia: string, archivos: string[]): { programa: string; argumentos: string[] } {
  // El vitest del proyecto, por su `.mjs` y con este mismo node: sin shims ni shell.
  return { programa: process.execPath, argumentos: [path.join(copia, "node_modules", "vitest", "vitest.mjs"), "run", ...archivos] };
}

/**
 * Las pruebas que la rama anade o cambia, corridas contra el codigo de ANTES.
 *
 * Es la regla de `CLAUDE.md` —«una prueba que pasa a la primera no ha probado
 * nada»— hecha por el juez en vez de creerla del informe: una copia suelta en
 * la base, con los archivos de `pruebas/` de la rama encima (tambien los
 * auxiliares, que las pruebas nuevas pueden necesitar), y se corren solo los
 * `.test.`. Tienen que FALLAR.
 */
async function contraElViejo(c: Corrida, o: OpcionesDelPiloto, base: string, rama: string, aviso: (l: string) => void): Promise<Rojo> {
  const tocadas = c.revision?.deLasPruebas ?? [];
  const deVerdad = tocadas.filter((r) => /\.test\.[cm]?[jt]s$/.test(r));
  if (!deVerdad.length) return { estado: "sin-pruebas", detalle: "la rama no anade ni cambia ningun archivo .test." };
  aviso(`juez: ${deVerdad.length} archivo(s) de prueba contra el codigo viejo...`);
  let viejo: Copia | undefined;
  try {
    viejo = await crearCopia(o.repo, base, path.join(c.carpeta, "viejo"), null);
    await git(viejo.carpeta, ["checkout", rama, "--", ...tocadas]);
    const orden = (o.pruebasSueltas ?? pruebasSueltasPorDefecto)(viejo.carpeta, deVerdad);
    const hecho = await lanzar({
      ...orden, carpeta: viejo.carpeta, entorno: entornoParaClaude(o.entorno ?? process.env, path.join(c.carpeta, ARCHIVO_SIN_PUSH)),
      plazoMs: o.plazoBateriaMs ?? PLAZO_BATERIA_MS, ...(o.senal ? { senal: o.senal } : {}),
    });
    const registro = path.join(c.carpeta, "contra-el-viejo.log");
    const texto = `${hecho.stdout}\n${hecho.stderr}`;
    writeFileSync(registro, texto);
    const resumen = leerResumen(texto);
    const v = veredicto(resumen, hecho.codigo);
    if (hecho.cortadoPorPlazo || hecho.interrumpido || hecho.errorAlLanzar || v === "aborto-nativo") {
      return { estado: "no-se-pudo", detalle: `${comoAcabo(hecho)}; ${enUnaLinea(resumen)}`, registro };
    }
    if (v === "verde") return { estado: "verde", detalle: enUnaLinea(resumen), registro };
    const archivosRotos = resumen.archivos?.falladas ?? 0;
    const falladas = resumen.pruebas?.falladas ?? 0;
    // Un archivo que falla ENTERO (no llega a correr ninguna) suele ser un import
    // de algo que aun no existe: es rojo, pero del flojo (ver `CLAUDE.md`).
    const detalle = falladas
      ? `${falladas} de ${resumen.pruebas?.total ?? "?"} fallan con el codigo viejo`
      : `${archivosRotos} archivo(s) fallan enteros con el codigo viejo (¿importan algo que aun no existia?)`;
    return { estado: "rojo", detalle, registro };
  } catch (error) {
    return { estado: "no-se-pudo", detalle: error instanceof Error ? error.message : String(error) };
  } finally {
    if (viejo) await quitarCopia(o.repo, viejo, true).catch(() => {});
  }
}

/** Quita la copia si esta limpia, borra la rama si quedo vacia, y escribe el informe. */
async function cerrar(
  c: Corrida, o: OpcionesDelPiloto, copia: Copia | undefined, rama: string, base: string, aviso: (l: string) => void,
): Promise<Salida> {
  if (copia) {
    try {
      const queda = await quitarCopia(o.repo, copia);
      if (queda) c.copiaQueda = queda;
      // Una rama sin un solo commit no es trabajo: se borra, pero solo si
      // sigue exactamente en la base (si no, algo paso y se deja para mirarlo).
      else if ((await commitDe(o.repo, rama)) === base) await git(o.repo, ["branch", "-D", rama]);
    } catch (error) {
      c.copiaQueda = `no pude quitar la copia: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  c.fin = (o.ahora ?? (() => new Date()))().toISOString();
  c.memoriaLibreMb.fin = mbLibres();
  const juicio = juzgar(c);
  const texto = escribirInforme(c, juicio);
  const informe = path.join(c.carpeta, "informe.md");
  writeFileSync(path.join(c.carpeta, "corrida.json"), JSON.stringify({ ...c, juicio }, null, 2) + "\n");
  writeFileSync(informe, texto);
  aviso(`${juicio.veredicto}. Informe: ${informe}`);
  return { corrida: c, juicio, informe };
}
