/**
 * Logica unica de cierre y verificacion del bucle.
 *
 * Reune la clasificacion de comandos de verificacion, la deteccion de llamadas
 * escritas como texto, los frenos de cierre compartidos entre cierre por texto y
 * `terminar` (`evaluarFrenoDeCierre`), los avisos al cerrar y la deduplicacion
 * del resumen respecto al texto ya ensenado.
 */

import path from "node:path";

import { nombreDelPrograma } from "../comando.js";
import type { DatosDeResultado } from "../eventos.js";
import { nombresParaElModelo } from "../herramientas.js";
import type { LlamadaDeHerramienta } from "../historial.js";
import { ErrorDeShell, analizar, literal } from "../shell.js";
import type { Comando } from "../shell.js";
import {
  comandoCumpleVerificacion,
  frenoPorBasuraGit,
  frenoSinVerificarProyecto,
} from "../verificacion.js";
import { pistaDe } from "./sistema.js";

/**
 * Respuestas seguidas cortadas por el tope de tokens, sin nada que ejecutar, tras
 * las que se para el turno.
 *
 * [medido, 24-09-2026, NVIDIA con Nemotron ultra, con el tope en el esquema] El
 * CSS de una landing se corto 19 veces seguidas hasta agotar los 24 pasos, 35
 * minutos; en cada vuelta el modelo razonaba "lo hago por partes" y volvia a
 * gastar los 8.192 tokens enteros. `CORTADA` no lo saca de ahi: entiende la
 * orden, pero no sabe medir lo que va a escribir. Cuatro y no dos porque ese
 * mismo dia el index.html se corto 3 veces y a la cuarta cupo.
 */
export const CORTADAS_SEGUIDAS_MAX = 4;
/**
 * Respuestas seguidas sin texto, sin herramientas y sin cortar, tras las que se
 * para el turno: el `EMPUJE` no tiene tope, y cada vuelta gasta un paso.
 *
 * [12-11-2026, banco `firma` con Nemotron ultra por NVIDIA] Cuatro corridas de 40
 * pasos sin una sola herramienta, de 242.660 a 242.729 tokens cada una y a 1,5 s
 * por paso, y la fila salio como un fallo del agente. [SUPUESTO: que eran vacias
 * se deduce de esas cifras; la tabla no guarda las respuestas.] Minutos despues,
 * la misma tarea con el mismo montaje trabajaba normal. Un modelo que se calla una
 * vez sale con el empujon; cuatro seguidas, como las cortadas, ya no son el modelo.
 */
export const VACIAS_SEGUIDAS_MAX = 4;

/** Lo que se puede ejecutar tal cual con la lista blanca, sin configurar nada. */
const EJECUTABLES_A_MANO = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts", ".py"]);

/**
 * Correr esto no demuestra nada: son comandos de mirar. Sin esta lista, un
 * `echo hola` con codigo 0 valdria como prueba de que el guion recien escrito
 * funciona, y el freno de `terminar` se abriria por la puerta de al lado.
 *
 * `git` y `pip` tampoco ejecutan el codigo del proyecto: un `git status` con
 * codigo 0 no dice nada de si el guion recien escrito corre. Los filtros de una
 * tuberia (`grep`, `head`, `jq`...), los que buscan (`rg`, `fd`) y lo que hace el
 * propio shell (`cd`, `jobs`...), menos. `wait` no esta: lo de `&` no verifica
 * (`verificaAlgo`), y su codigo llega con el `wait` (`node a.js > a.log 2>&1 &
 * wait %1`).
 */
const NO_VERIFICAN = new Set([
  "echo", "ls", "dir", "cat", "type", "where", "which", "git", "pip",
  "grep", "head", "tail", "wc", "sort", "uniq", "jq", "rg", "fd",
  "cd", "pwd", "export", "unset", "true", "false", "sleep", "jobs", "kill",
]);

/**
 * Lo que se le pregunta a un interprete sobre si mismo --su version, su ayuda--:
 * no ejecuta una linea del proyecto. [revision del 10-11, con el modelo de mentira]
 * Tras escribir un `a.js` roto, `node --version` con 0 abria el freno de
 * `terminar`, y cerraba con «Hecho y verificado».
 *
 * Estrecho a proposito: solo cuando TODOS los argumentos son de esta lista. Con un
 * guion delante (`node a.js --version`) la bandera es del guion y si se ejecuta;
 * `-e`/`-p` en Node y `-c`/`-m <modulo>` en Python ejecutan (salvo los chequeos
 * solo-sintaxis filtrados aparte en `esSoloSintaxis`). Solo los interpretes: un
 * programa de fuera aprobado por la persona que sale con 0 abre el freno (usuario, 02-11).
 */
const DE_NODE = new Set(["-v", "--version", "-h", "--help", "--v8-options"]);
const DE_PYTHON = new Set(["-V", "-VV", "--version", "-h", "-?", "--help", "--help-env", "--help-xoptions", "--help-all"]);
const SOBRE_SI_MISMO: Readonly<Record<string, ReadonlySet<string>>> = {
  node: DE_NODE,
  python: DE_PYTHON,
  python3: DE_PYTHON,
  py: DE_PYTHON,
};

/** Opciones de Node que consumen el argumento siguiente (sin `=`) antes del guion. */
const NODE_CON_VALOR = new Set([
  "-r", "--require", "--import", "-C", "--conditions", "--env-file", "--env-file-if-exists",
  "--loader", "--experimental-loader", "--input-type", "--title", "--redirect-warnings",
  "--diagnostic-dir", "--cpu-prof-dir", "--heap-prof-dir",
]);
/** Opciones de Python que consumen el argumento siguiente (sin `=`) antes de `-m` o el guion. */
const PYTHON_CON_VALOR = new Set(["-W", "-X", "--check-hash-based-pycs"]);
/** Modulos de Python que solo compilan/parsean sintaxis sin ejecutar el programa. */
const MODULOS_SOLO_SINTAXIS = new Set(["py_compile", "compileall"]);

export function esCodigo(ruta: string): boolean {
  return EJECUTABLES_A_MANO.has(path.extname(ruta).toLowerCase());
}

/**
 * Si esa linea ejecuta codigo, o solo mira: basta con que UN programa de ella
 * ejecute algo (`cd web && npm test`, `ls | node a.js`).
 *
 * Lo que va en segundo plano no cuenta: `node a.js &` vuelve en el acto con 0,
 * que es el de arrancarlo, y un guion que casca al arrancar pasaba por
 * comprobado [medido, 31-10]. Lo de delante en la misma linea si cuenta
 * (`node servidor.js & node cliente.js`): el codigo es el suyo.
 */
export type ClaseVerificacion = "ejecuta" | "solo_sintaxis" | "no_verifica";

/**
 * Clasifica una linea de `correr` segun demuestre ejecucion real de codigo,
 * compruebe solo la sintaxis (`node -c`/`--check`, `python -m py_compile`/`compileall`),
 * o no verifique nada. Si en una misma linea en primer plano hay un chequeo de
 * sintaxis y luego una ejecucion real (`node -c a.js && node a.js`), gana `"ejecuta"`.
 */
export function clasificarVerificacion(comando: string): ClaseVerificacion {
  try {
    const delante = analizar(comando).filter((cadena) => !cadena.fondo);
    let vioSoloSintaxis = false;
    for (const cadena of delante) {
      for (const tuberia of cadena.tuberias) {
        for (const cmd of tuberia.comandos) {
          if (ejecutaCodigo(cmd)) return "ejecuta";
          if (esSoloSintaxis(cmd)) vioSoloSintaxis = true;
        }
      }
    }
    return vioSoloSintaxis ? "solo_sintaxis" : "no_verifica";
  } catch (error) {
    if (error instanceof ErrorDeShell) return "no_verifica";
    throw error;
  }
}

export function verificaAlgo(comando: string): boolean {
  return clasificarVerificacion(comando) === "ejecuta";
}

/**
 * Si un comando del interprete solo parsea/compila sintaxis sin ejecutar una linea
 * del codigo (`node -c`/`--check`, `python -m py_compile`/`compileall`).
 *
 * Conservador: si aparece un argumento no literal (variable), `--`, `-e`/`-p` en
 * Node, `-c` en Python o el primer argumento posicional (el guion del usuario),
 * se detiene y devuelve `false` para no dar falsos positivos (`node a.js -c` o
 * `python a.py -m py_compile` pasan la bandera al guion y SI verifican).
 */
export function esSoloSintaxis(comando: Comando): boolean {
  const programa = comando.palabras[0];
  if (!programa) return false;
  const nombre = nombreDelPrograma(literal(programa) ?? "");
  const argumentos = comando.palabras.slice(1);

  if (nombre === "node") {
    for (let i = 0; i < argumentos.length; i++) {
      const valor = literal(argumentos[i]!);
      if (valor === null || valor === "--") return false;
      if (valor === "-c" || valor === "--check") return true;
      if (valor === "-e" || valor === "--eval" || valor === "-p" || valor === "--print") return false;
      if (NODE_CON_VALOR.has(valor)) {
        i++;
        continue;
      }
      if (!valor.startsWith("-")) return false;
    }
    return false;
  }

  if (nombre === "python" || nombre === "python3" || nombre === "py") {
    for (let i = 0; i < argumentos.length; i++) {
      const valor = literal(argumentos[i]!);
      if (valor === null || valor === "--") return false;
      if (valor === "-m") {
        const modulo = i + 1 < argumentos.length ? literal(argumentos[i + 1]!) : null;
        return modulo !== null && MODULOS_SOLO_SINTAXIS.has(modulo);
      }
      if (valor.startsWith("-m") && valor.length > 2) {
        return MODULOS_SOLO_SINTAXIS.has(valor.slice(2));
      }
      // En Python `-c` (o un grupo corto como `-Bc`) ejecuta codigo en linea.
      if (valor.startsWith("-") && !valor.startsWith("--") && valor.includes("c")) return false;
      if (PYTHON_CON_VALOR.has(valor)) {
        i++;
        continue;
      }
      if (!valor.startsWith("-")) return false;
    }
    return false;
  }

  return false;
}

/**
 * Si ese comando de la linea ejecuta algo: ni es de mirar (`NO_VERIFICAN`), ni
 * solo comprueba sintaxis (`esSoloSintaxis`), ni le pregunta al interprete por
 * si mismo (`SOBRE_SI_MISMO`). Uno con solo asignaciones no ejecuta nada. Un
 * argumento en una variable no se sabe cual es: cuenta como ejecutar, como antes.
 */
function ejecutaCodigo(comando: Comando): boolean {
  const programa = comando.palabras[0];
  if (!programa) return false;
  const nombre = nombreDelPrograma(literal(programa) ?? "");
  if (NO_VERIFICAN.has(nombre)) return false;
  if (esSoloSintaxis(comando)) return false;
  const banderas = SOBRE_SI_MISMO[nombre];
  const argumentos = comando.palabras.slice(1);
  if (!banderas || !argumentos.length) return true;
  return !argumentos.every((palabra) => {
    const valor = literal(palabra);
    return valor !== null && banderas.has(valor);
  });
}

/**
 * Lo que recibe el `terminar` que cierra el turno. Con esto `repasar` (`sesion.ts`)
 * sabe, al reabrir un hilo, que ese resumen es el del cierre: un `terminar` frenado
 * recibe su `ERROR`, y el de detras de un cierre, «No ejecutado». Fijo: lo llevan
 * los hilos guardados desde el principio.
 */
export const TURNO_CERRADO = "Turno cerrado.";
/** La pista de la fila de un `terminar` frenado, igual en vivo y al reabrir un hilo. */
export const PISTA_DEL_FRENO = "sin ejecutar";

/** Lo que se le dice al modelo que contesta con texto a mitad de un trabajo. */
export const EMPUJE = "Usa las herramientas para hacer el trabajo, o llama a `terminar` si ya esta.";
export const AVISO_DEL_FINAL = "AVISO: te quedan ";

/**
 * Lo que se le dice al modelo cuando el proveedor corto su respuesta por el tope
 * de tokens. El empujon de siempre no vale: sin saber que se corto, repite la
 * misma escritura grande y se vuelve a cortar.
 */
export const CORTADA =
  "ERROR: tu respuesta se corto al llegar al tope de tokens de salida, y lo que estabas escribiendo " +
  "se perdio: no se ha ejecutado nada. Si era un archivo grande, no cabe en una respuesta: escribe " +
  "una primera parte con escribir_archivo y anade el resto por trozos con editar_archivo.";

/** La ultima linea de `correr` que ejecutaba codigo y acabo con un codigo que no es 0. */
export interface CorridaFallida {
  comando: string;
  codigo: number;
}

/** Lo que cabe de un comando dentro de una frase: un `node -e "..."` puede traer un archivo entero. */
const TOPE_COMANDO_EN_FRASE = 120;
function enCorto(comando: string): string {
  const linea = comando.replace(/\s+/g, " ").trim();
  return linea.length > TOPE_COMANDO_EN_FRASE ? `${linea.slice(0, TOPE_COMANDO_EN_FRASE)}...` : linea;
}

/**
 * Lo que se le dice cuando da el turno por acabado --con `terminar` o con un
 * texto-- habiendo escrito codigo que no ha demostrado que corre: que no lo ha
 * ejecutado o, si lo ultimo que corrio fallo, que comando fue y con que codigo.
 *
 * [revision del 10-11, con el modelo de mentira] Con una sola frase, a quien lo
 * habia corrido y le habia salido un 1 se le decia «no lo has ejecutado»: falso,
 * y le mandaba a correr lo que ya habia visto fallar. La primera frase no cambia:
 * es la que se ha medido.
 */
const PREFIJO_SIN_CORRER = "ERROR: todavia no. Escribiste ";
export function frenoSinCorrer(
  archivos: string[],
  fallida: CorridaFallida | null,
  soloSintaxis: string | null = null,
): string {
  const escritos = archivos.slice(0, 5).join(", ");
  if (fallida !== null) {
    return (
      `${PREFIJO_SIN_CORRER}${escritos} y lo ultimo que corriste, \`${enCorto(fallida.comando)}\`, salio con ` +
      `codigo ${fallida.codigo}: eso es un fallo, no una comprobacion. Lee su salida, arregla la causa y vuelve a ` +
      "correrlo; si no lo vas a arreglar, tu resumen tiene que decir que falla y con que codigo."
    );
  }
  if (soloSintaxis !== null) {
    return (
      `${PREFIJO_SIN_CORRER}${escritos}, pero \`${enCorto(soloSintaxis)}\` solo comprueba la sintaxis sin ejecutar el codigo. ` +
      "Ejecutalo con `correr` (probando su salida o sus pruebas) y mira el codigo de salida; " +
      "si el encargo solo pedia revisar sintaxis, vuelve a llamar a `terminar` explicandolo."
    );
  }
  return (
    `${PREFIJO_SIN_CORRER}${escritos} y no lo has ejecutado. Correlo con ` +
    "`correr` y mira el codigo de salida; si falla, arreglalo. Un cambio sin correr no esta terminado."
  );
}

/**
 * Las llamadas de la tanda que fallaron, por lo que dicen sus datos (`fallo`, el
 * mismo que pinta la fila) y dichas como su fila: el nombre y su pista, en una
 * linea. `datos` es lo que dijo cada resultado, por su id; sin `plan` (decidido el
 * 10-11: su error ni se pinta, y no es el trabajo) ni `terminar`.
 */
export function fallidasEn(llamadas: LlamadaDeHerramienta[], datos: ReadonlyMap<string, DatosDeResultado>): string[] {
  const fallidas = llamadas.flatMap((llamada) => {
    const nombre = llamada.function.name;
    const suyos = datos.get(llamada.id);
    if (nombre === "plan" || nombre === "terminar" || suyos === undefined || !suyos.fallo) return [];
    let pista = "";
    try {
      pista = pistaDe(JSON.parse(llamada.function.arguments || "{}") as Record<string, unknown>, nombre);
    } catch {
      // Unos argumentos cortados: va el nombre solo.
    }
    return [enCorto(pista ? `${nombre} ${pista}` : nombre)];
  });
  return [...new Set(fallidas)];
}

/**
 * Lo que se le dice cuando llama a `terminar` en la misma respuesta que una
 * herramienta que falla: su resumen se escribio sin ver ese resultado.
 * [revision del 10-11, con el modelo de mentira] Un `editar_archivo` que no
 * encontro su texto y «Arreglado» en la misma respuesta cerraban el turno.
 */
export function frenoTrasUnFallo(fallidas: string[]): string {
  const cuales =
    fallidas.slice(0, 3).map((f) => `\`${f}\``).join(", ") + (fallidas.length > 3 ? ` y ${fallidas.length - 3} mas` : "");
  return (
    `ERROR: todavia no. En esta misma respuesta ${fallidas.length > 1 ? "fallaron" : "fallo"} ${cuales}, y ` +
    "llamaste a `terminar` sin haber visto ese resultado: tu resumen se escribio a ciegas. Antes de cerrar, lee lo " +
    "que devolvio; si se puede arreglar, arreglalo, y si no, vuelve a llamar a `terminar` diciendo que fallo y por que."
  );
}

/**
 * Lo que se le dice a la PERSONA, justo antes del cierre, cuando el turno acaba
 * sin haber visto funcionar lo que hizo; null si no hay nada que decir.
 *
 * El freno es de una vez (rebotar siempre mataria el turno sin cierre), asi que a
 * la segunda el modelo cierra con su resumen, y de un «funciona» sin respaldo solo
 * quedaba su palabra. Esto lo dice la maquina, con lo que ella vio. Con «» y no con
 * comillas de codigo: la ventana lo pinta como texto, sin marcado.
 */
export function avisoAlCerrar(sinVerificar: string[], fallida: CorridaFallida | null): string | null {
  const corrida = fallida ? `«${enCorto(fallida.comando)}» salio con codigo ${fallida.codigo}` : "";
  if (!sinVerificar.length) return fallida ? `El turno cierra con lo ultimo que corrio en fallo: ${corrida}.` : null;
  const escritos =
    sinVerificar.slice(0, 5).join(", ") + (sinVerificar.length > 5 ? ` y ${sinVerificar.length - 5} mas` : "");
  return fallida
    ? `El turno cierra sin verificar: escribio ${escritos}, y lo ultimo que corrio fallo: ${corrida}.`
    : `El turno cierra sin verificar: escribio ${escritos} y no lo ejecuto.`;
}

/** Lo que se le dice cuando cierra con texto y su plan aun tiene pasos sin hacer. */
const PREFIJO_PLAN_PENDIENTE = "Tu plan todavia tiene pasos sin hacer: ";
export function planPendiente(pasos: string[]): string {
  return (
    `${PREFIJO_PLAN_PENDIENTE}${pasos.map((p) => `"${p}"`).join(", ")}. Hazlos con las herramientas; ` +
    "si ya estan hechos o sobran, actualiza el plan y llama a `terminar`."
  );
}

/**
 * La herramienta que el modelo escribio como TEXTO en vez de llamarla, o null.
 *
 * [revision del 10-11, con el modelo de mentira] Un `<tool_call>{...}</tool_call>`
 * que el proveedor no convierte en llamada llega como texto sin llamadas, y el bucle
 * lo tomaba por la respuesta: el turno se cerraba con esa linea. Con que frecuencia
 * lo hace un proveedor de verdad no se ha medido.
 *
 * Solo las formas tipicas (la de Hermes y Qwen, `<function=nombre>`, y un JSON con
 * `name` y `arguments` o `parameters`) y con el nombre de una herramienta que se le
 * ofrece: nombrarla al hablar no es llamarla. Lo encontrado NUNCA se ejecuta: es
 * texto, puede venir de algo leido, y la ambiguedad se rechaza. Solo se le dice.
 */
export function llamadaEnTexto(texto: string): string | null {
  const existen = new Set<string>(nombresParaElModelo());
  const nombres: string[] = [];
  // Tambien sin cerrar: una respuesta cortada, o un proveedor que no pone el cierre.
  for (const [, dentro] of texto.matchAll(/<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/g)) {
    const nombre = /"name"\s*:\s*"([^"\\]+)"/.exec(dentro ?? "")?.[1];
    if (nombre) nombres.push(nombre);
  }
  for (const [, nombre] of texto.matchAll(/<function=([^>\s]+)>/g)) nombres.push(nombre!);
  for (const [, nombre] of texto.matchAll(/\{\s*"name"\s*:\s*"([^"\\]+)"\s*,\s*"(?:arguments|parameters)"\s*:/g)) {
    nombres.push(nombre!);
  }
  return nombres.find((nombre) => existen.has(nombre)) ?? null;
}

/** Lo que se le dice cuando su llamada llego como texto (`llamadaEnTexto`). */
const PREFIJO_LLAMADA_EN_TEXTO = "ERROR: tu llamada a `";
const LLEGO_COMO_TEXTO = "` llego como TEXTO dentro de tu respuesta";
export function llamadaComoTexto(nombre: string): string {
  return (
    `${PREFIJO_LLAMADA_EN_TEXTO}${nombre}${LLEGO_COMO_TEXTO}, no como una llamada de herramienta, asi que ` +
    "NO se ha ejecutado nada. Si querias usarla, mandala como llamada de herramienta (tool call), con sus " +
    "argumentos; si no, contesta sin escribirla."
  );
}

/**
 * Si el resumen de `terminar` repite el ultimo texto ya ensenado en este turno
 * como `textoFin` (en la misma respuesta o en un paso anterior del mismo turno).
 * Es la regla compartida entre vivo (`bucle.ts`) y `repasar` (`sesion.ts`): una
 * sola funcion para que el cierre salga las mismas veces en vivo y al reabrir.
 */
export function resumenRepiteElTexto(resumen: string, texto: string | null): boolean {
  const dicho = (texto ?? "").trim();
  return dicho !== "" && resumen.trim() === dicho;
}

/**
 * Extrae el resumen valido de `terminar` sin inventar `"(sin resumen)"` cuando
 * el campo falta o llega en blanco: vivo y `repasar` comparten la misma regla.
 */
export function resumenDeTerminar(args: Record<string, unknown>): string {
  const crudo = args["resumen"];
  if (crudo === undefined || crudo === null) return "";
  const texto = String(crudo);
  return texto.trim() ? texto : "";
}

/**
 * Si el resumen de `terminar` no debe pintarse aparte bajo «Hecho» (porque esta
 * vacio o repite el ultimo `textoFin` del turno). Misma regla en vivo y en `repasar`.
 */
export function resumenYaEnsenadoAlCerrar(resumen: string, ultimoTextoDelTurno: string | null): boolean {
  return resumen.trim() === "" || resumenRepiteElTexto(resumen, ultimoTextoDelTurno);
}

/** Estado de verificacion y frenos de un turno en marcha. */
export interface EstadoDeCierre {
  /** Lo escrito que todavia no ha demostrado que corre. */
  sinVerificar: string[];
  verificado: string[];
  /**
   * Lo ultimo que corrio, si ejecutaba codigo y no acabo con 0; un 0 despues lo
   * borra. Sin esto, haberlo corrido y que fallara no dejaba rastro: el freno
   * decia «no lo has ejecutado», y el cierre, nada.
   */
  ultimaFallida: CorridaFallida | null;
  /** Ultimo chequeo solo-sintaxis (`node -c`, `py_compile`) que salio con 0 tras escribir codigo. */
  ultimoSoloSintaxis: string | null;
  frenadoUnaVez: boolean;
  /** Si el proyecto declara `"verificar"` en `escuadron.json` y tras tocar archivos aun no ha pasado con 0. */
  verificarProyecto: string | null;
  pendienteVerificarProyecto: boolean;
  frenadoPorProyecto: boolean;
  frenadoPorBasura: boolean;
  /**
   * El freno de `terminar` junto a una herramienta que falla (`frenoTrasUnFallo`),
   * tambien de una vez. Aparte del de «sin correr» a proposito: con una sola marca,
   * una edicion fallida al principio dejaba sin freno el codigo escrito despues.
   */
  frenadoTrasUnFallo: boolean;
  /** Los pasos del ultimo plan que no estan hechos: frenan el cierre con texto. */
  pendientesDelPlan: string[];
}

export function crearEstadoDeCierre(verificarProyecto: string | null): EstadoDeCierre {
  return {
    sinVerificar: [],
    verificado: [],
    ultimaFallida: null,
    ultimoSoloSintaxis: null,
    frenadoUnaVez: false,
    verificarProyecto,
    pendienteVerificarProyecto: false,
    frenadoPorProyecto: false,
    frenadoPorBasura: false,
    frenadoTrasUnFallo: false,
    pendientesDelPlan: [],
  };
}

export interface ContextoDeFreno {
  via: "texto" | "terminar";
  paso: number;
  maxPasos: number;
  basuraNueva: () => string[];
  llamadas?: LlamadaDeHerramienta[];
  datosDeLaTanda?: ReadonlyMap<string, DatosDeResultado>;
}

/**
 * Evaluacion unica de frenos de cierre compartida entre cierre por texto y `terminar`.
 *
 * Solo frena si le quedan pasos para arreglarlo (`maxPasos - paso >= 2`), salvo
 * pasos pendientes del plan al cerrar por texto (que respeta `gastados >= maxPasos`
 * en el llamador). Cada freno rebota a lo sumo una vez para no matar el turno sin cierre.
 */
export function evaluarFrenoDeCierre(estado: EstadoDeCierre, ctx: ContextoDeFreno): string | null {
  if (ctx.via === "texto" && estado.pendientesDelPlan.length > 0) {
    return planPendiente(estado.pendientesDelPlan);
  }
  if (ctx.maxPasos - ctx.paso < 2) return null;

  if (estado.verificarProyecto !== null && estado.pendienteVerificarProyecto && !estado.frenadoPorProyecto) {
    estado.frenadoPorProyecto = true;
    estado.frenadoUnaVez = true;
    return frenoSinVerificarProyecto(estado.verificarProyecto, estado.ultimaFallida);
  }
  if (estado.sinVerificar.length > 0 && !estado.frenadoUnaVez) {
    estado.frenadoUnaVez = true;
    return frenoSinCorrer(estado.sinVerificar, estado.ultimaFallida, estado.ultimoSoloSintaxis);
  }
  if (ctx.via === "terminar" && !estado.frenadoTrasUnFallo && ctx.llamadas && ctx.datosDeLaTanda) {
    const fallidas = fallidasEn(ctx.llamadas, ctx.datosDeLaTanda);
    if (fallidas.length > 0) {
      estado.frenadoTrasUnFallo = true;
      return frenoTrasUnFallo(fallidas);
    }
  }
  if (!estado.frenadoPorBasura) {
    const basura = ctx.basuraNueva();
    if (basura.length > 0) {
      estado.frenadoPorBasura = true;
      return frenoPorBasuraGit(basura);
    }
  }
  return null;
}

/**
 * Avisos para la persona justo antes de cada `fin`: codigo sin ejecutar, ultima
 * corrida en fallo, comando `"verificar"` del proyecto sin pasar o temporales git.
 */
export function avisosDeCierre(estado: EstadoDeCierre, basuraNueva: () => string[]): string[] {
  const avisos: string[] = [];
  const texto = avisoAlCerrar(estado.sinVerificar, estado.ultimaFallida);
  if (texto !== null) avisos.push(texto);
  if (estado.verificarProyecto !== null && estado.pendienteVerificarProyecto) {
    avisos.push(
      `El turno cierra sin pasar el comando de verificacion del proyecto («${estado.verificarProyecto}»).`,
    );
  }
  const basura = basuraNueva();
  if (basura.length > 0) {
    const lista = basura.slice(0, 8).join(", ") + (basura.length > 8 ? ` y ${basura.length - 8} mas` : "");
    avisos.push(`Al cerrar quedaron archivos temporales sin rastrear en git: ${lista}.`);
  }
  return avisos;
}

/**
 * Actualiza el estado de verificacion tras ejecutar una herramienta del turno.
 * Un comando de mirar (`echo`, `ls`) no verifica nada: darlo por bueno abriria
 * el freno de `terminar` sin ejecutar una linea.
 */
export function registrarEfectoDeVerificacion(
  estado: EstadoDeCierre,
  nombre: string,
  crudos: Record<string, unknown>,
  datos: DatosDeResultado,
): void {
  const enSegundoPlano = datos.correr?.segundoPlano === true;
  const comando = String(crudos["comando"] ?? "");
  const ruta = String(crudos["ruta"] ?? "");
  if (nombre === "correr") {
    const clase = clasificarVerificacion(comando);
    // Sin codigo no se apunta nada: lo que paso a segundo plano sigue corriendo,
    // y un `ERROR` (un rechazo, un corte) o una senal no dicen con cual acabo.
    const codigo = enSegundoPlano ? null : (datos.correr?.codigo ?? null);
    if (clase === "ejecuta") {
      if (codigo === 0) {
        if (!estado.verificado.includes(comando)) estado.verificado.push(comando);
        estado.sinVerificar.length = 0;
        estado.ultimaFallida = null;
        estado.ultimoSoloSintaxis = null;
        if (estado.verificarProyecto !== null && comandoCumpleVerificacion(comando, estado.verificarProyecto)) {
          estado.pendienteVerificarProyecto = false;
        }
      } else if (codigo !== null) {
        estado.ultimaFallida = { comando, codigo };
      }
    } else if (clase === "solo_sintaxis" && codigo === 0) {
      estado.ultimoSoloSintaxis = comando;
    }
  } else if ((nombre === "escribir_archivo" || nombre === "editar_archivo") && !datos.fallo) {
    if (esCodigo(ruta)) {
      if (!estado.sinVerificar.includes(ruta)) estado.sinVerificar.push(ruta);
      estado.ultimoSoloSintaxis = null;
    }
    if (estado.verificarProyecto !== null) estado.pendienteVerificarProyecto = true;
  } else if ((nombre === "mover" || nombre === "borrar") && !datos.fallo && estado.verificarProyecto !== null) {
    estado.pendienteVerificarProyecto = true;
  }
}
