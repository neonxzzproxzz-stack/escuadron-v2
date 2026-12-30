/**
 * Las herramientas: UNA declaracion por cada una, no dos.
 *
 * En el v1 cada herramienta se declaraba dos veces --el JSON que ve el modelo
 * y el `if nombre == "..."` del despachador-- y eran dos sitios para
 * desincronizarse. Aqui el esquema que ve el modelo, el tipo de los argumentos
 * y el codigo que los ejecuta salen del mismo objeto.
 *
 * El cliente de estas descripciones es un MODELO, no una persona. De ahi:
 *
 *  - Lo que el modelo necesita saber de si mismo va en el ESQUEMA, no en el
 *    prompt: el esquema lo lee justo antes de llamar, el prompt lo leyo hace
 *    veinte mensajes. Y lo que se le oculte de sus limites se lo inventa,
 *    siempre hacia arriba.
 *  - Ningun parametro "por completitud". Cada mando es una superficie mas
 *    donde equivocarse. Si compone con otra herramienta, no se anade: `buscar`
 *    no tiene lineas de contexto porque `buscar` da `app.ts:45` y
 *    `leer_archivo(desde:40, hasta:55)` ensena los alrededores.
 */

import path from "node:path";

import { z } from "zod";

import { Caja, ESPERA_COMANDO, PERMITIDOS, PLAZO_MAXIMO, TOPE_SALIDA_COMANDO } from "./caja.js";
import { zonaApagada } from "./edicion.js";
import { EN_FONDO_MAX, INTERNOS } from "./ejecutor.js";
import { TOPE_CARACTERES_LECTURA, TOPE_LINEAS_LECTURA } from "./lectura.js";
import { CATEGORIAS_MEMORIA, MAX_NOTAS_MEMORIA, TOPE_TEXTO_NOTA, memoriaApagada } from "./memoria.js";
import { FIN_DEL_CONTENIDO, avisoSiDaOrdenes } from "./notas.js";
import { conDelante, conMas, fallido, type Resultado } from "./resultado.js";
import type { Fallo } from "./vision/lenguaje.js";
import { avisoApagado, QUE_VER, visionApagada, type QueVer } from "./vision/vision.js";
import { PROFUNDIDADES_EXPLORAR, explorarApagado } from "./subagente.js";
import { skillsApagadas } from "./skills.js";
import { VISTAS_PAGINA, navegadorApagado } from "./navegador/ver-pagina.js";
import { TOPE_CARACTERES_WEB, webApagada } from "./web.js";

export interface Herramienta {
  /**
   * Una funcion cuando dice un limite que no se decide aqui: lo que cabe en
   * `escribir_archivo` depende del `max_tokens` de la peticion (`modelo.ts`).
   */
  descripcion: string | ((maxTokens: number) => string);
  /**
   * La descripcion cuando nadie puede contestar a una peticion de permiso, si cambia:
   * lo que no se puede dar no se promete (ver `CORRER_SIN_NADIE`).
   */
  sinPermiso?: string;
  args: z.ZodType;
  /**
   * Si NO toca el disco. Es obligatorio a proposito: en el v1 esta lista se
   * declaraba "al reves" (enumerando las inofensivas) para que el olvido
   * costara una proteccion de mas y nunca una de menos. Aqui el compilador
   * hace algo mejor: no te deja anadir una herramienta sin decidirlo.
   *
   * Ojo con la que no lo parece: **ejecutar un comando escribe**.
   * `node guion.js` crea archivos.
   */
  soloLee: boolean;
  /**
   * Una forma de los argumentos que esta herramienta YA NO tiene: si llegan asi, no se
   * ejecuta nada y se devuelve el ERROR que da esta funcion, con la forma de ahora; null si
   * no es esa. Pasa al retomar un hilo guardado antes del cambio: el modelo ve sus llamadas
   * viejas y las copia. Sin esto, zod quita lo que no conoce y solo diria que falta lo nuevo.
   */
  formaVieja?: (crudos: Record<string, unknown>) => string | null;
  /**
   * Las que maneja el bucle (`plan`, `terminar`) no traen esto. Puede devolver
   * una promesa: `correr` espera a un programa que puede tardar dos minutos, y
   * con el hilo bloqueado ni se pinta nada ni se puede cortar lo que arranco.
   *
   * Devuelve un `Resultado` (`resultado.ts`): el texto para el modelo y sus datos,
   * puestos por quien los sabe. Un texto suelto no compila.
   */
  ejecutar?: (
    caja: Caja,
    args: never,
    corte?: AbortSignal,
    aprobados?: ReadonlySet<string>,
    baselines?: BaselinesDeTanda,
  ) => Resultado | Promise<Resultado>;
}

/** Baseline `antes` capturado una sola vez por archivo durante una misma tanda de ediciones. */
export interface BaselineDeArchivo {
  antes: Fallo[] | null;
  existia: boolean;
  /** Archivos efectivamente revisados al capturar `antes` (para compartir el baseline con Capa A). */
  revisados: string[];
}

export type BaselinesDeTanda = Map<string, BaselineDeArchivo>;

/**
 * `corte` es el Ctrl+C del chat. Lo usan `correr`, `ver_codigo` y la mirada de
 * errores de alrededor de una edicion: la escritura en si acaba en milisegundos, y
 * cortarla a medias es justo lo que la escritura atomica esta para impedir.
 */
const cualquiera = (
  f: (
    caja: Caja,
    args: never,
    corte?: AbortSignal,
    aprobados?: ReadonlySet<string>,
    baselines?: BaselinesDeTanda,
  ) => Resultado | Promise<Resultado>,
) => f;

/** Lo que el modelo sabe de esto lo lee en el esquema de las dos que editan. */
export const NOTA_TRAS_EDITAR =
  "\nEn TypeScript, JavaScript y Python, si el cambio deja errores que antes no tenia " +
  "(de sintaxis, y en TS y JS tambien de tipos en ese archivo y en los que lo importan), " +
  "te los dice al final del resultado, sin correr nada. No sustituye a correrlo.";

/**
 * Lo que trae el resultado de `editar_archivo` (`zona`, en `edicion.ts`), dicho en el
 * esquema, que lee justo antes de llamar: si no lo sabe, relee igual.
 */
const NOTA_ZONA =
  "\nSi sale bien, el resultado trae como queda cada zona cambiada, con sus numeros de linea y unas lineas de " +
  "alrededor, como `leer_archivo`: para la edicion siguiente ahi no hace falta releerla.";

/** Lo que dice un `plazo` que no vale: que no hay infinito, y donde va lo largo. */
const PLAZO_FUERA =
  `entre 1 y ${PLAZO_MAXIMO} s; no hay 0 ni infinito. Es lo que se espera antes de pasarlo a segundo plano, ` +
  "que no tiene plazo: alli sigue, y se espera con `wait %1` (o desde el principio con `&`: " +
  "`npm install &`, y luego `wait %1`)";

const TOPE_ERRORES_TRAS_EDITAR = 10;
const TOPE_MENSAJE_TRAS_EDITAR = 300;
const enWindows = process.platform === "win32";

function claveArchivo(ruta: string): string {
  const normalizada = path.resolve(ruta).split(path.sep).join("/");
  return enWindows ? normalizada.toLowerCase() : normalizada;
}

/**
 * Los de `despues` que no estaban en `antes`. En el archivo editado se compara por
 * archivo, codigo y texto (sus lineas se mueven al editar); en otros archivos que lo
 * importan, tambien por linea porque esos archivos no se tocaron.
 */
function nuevos(despues: Fallo[], antes: Fallo[], claveEditado: string | null): Fallo[] {
  const clave = (f: Fallo): string => {
    const archivo = claveArchivo(f.archivo);
    return claveEditado !== null && archivo === claveEditado
      ? `${archivo}|${f.codigo}|${f.texto}`
      : `${archivo}|${f.linea}|${f.codigo}|${f.texto}`;
  };
  const quedan = new Map<string, number>();
  for (const f of antes) quedan.set(clave(f), (quedan.get(clave(f)) ?? 0) + 1);
  return despues.filter((f) => {
    const veces = quedan.get(clave(f)) ?? 0;
    if (veces === 0) return true;
    quedan.set(clave(f), veces - 1);
    return false;
  });
}

/**
 * Una edicion de TS, JS o Python, y despues los errores que no estaban antes, como
 * hace un editor con su servidor de lenguaje (Claude Code los mete en el contexto
 * tras cada edicion). Un modelo flojo se olvida de pedir `ver_codigo` -- es su fallo
 * tipico --, y asi se entera en el resultado del paso que lo rompio, no tres pasos
 * despues al correrlo. En TS y JS mira tambien los archivos que importan el editado
 * (directos y re-exports), y solo reporta los NUEVOS: los que ya estaban lo mandarian
 * a arreglar lo que nadie le pidio.
 *
 * En una misma tanda con 2+ ediciones sobre el mismo archivo, `baselines` captura
 * `antes` UNA sola vez antes de la primera edicion y lo reutiliza sin diferir
 * `despues` (asi ninguna edicion fallida o cortada posterior hace perder diagnosticos).
 *
 * Cortar ANTES de editar lanza y no se toca nada. Cortar DESPUES no lanza: el cambio
 * ya esta en el disco, y un "ERROR" lo mandaria a repetirlo. Si la edicion fallo lo
 * dicen sus datos, no su texto.
 */
async function conErroresNuevos(
  caja: Caja,
  ruta: string,
  corte: AbortSignal | undefined,
  editar: () => Resultado,
  baselines?: BaselinesDeTanda,
): Promise<Resultado> {
  if (avisoApagado()) return editar();
  // Un archivo recien creado no tenia dependientes con baseline `antes`: solo se mira el mismo.
  let existia = false;
  let rutaResuelta: string | null = null;
  let claveEditado: string | null = null;
  try {
    existia = caja.existe(ruta);
    rutaResuelta = caja.resolver(ruta);
    claveEditado = claveArchivo(rutaResuelta);
  } catch {
    existia = false;
  }
  const guardado = claveEditado !== null && baselines !== undefined ? baselines.get(claveEditado) : undefined;
  let antes: Fallo[] | null;
  if (guardado !== undefined) {
    existia = guardado.existia;
    antes = guardado.antes;
  } else {
    let revisados: string[] = rutaResuelta !== null ? [rutaResuelta] : [];
    try {
      antes = await caja.erroresDe(ruta, corte, existia);
      if (antes !== null && rutaResuelta !== null) {
        revisados = caja.alcanceDe(ruta) ?? [rutaResuelta];
      }
    } catch (error) {
      if (corte?.aborted) throw error;
      // Una ruta que no vale: lo dice la propia edicion, con su texto de siempre.
      antes = null;
    }
    if (claveEditado !== null && baselines !== undefined) {
      baselines.set(claveEditado, { antes, existia, revisados });
    }
  }
  const resultado = editar();
  if (antes === null || resultado.datos.fallo) return resultado;
  const detras = (texto: string): Resultado => conMas(resultado, [{ es: "texto", texto }]);
  let despues: Fallo[] | null;
  try {
    despues = await caja.erroresDe(ruta, corte, existia);
  } catch (error) {
    if (corte?.aborted) return detras("\n(El cambio esta hecho; se corto antes de mirar sus errores.)");
    return detras(`\n(El cambio esta hecho; sus errores no se pudieron mirar: ${(error as Error).message})`);
  }
  const lista = despues === null ? [] : nuevos(despues, antes, claveEditado);
  if (!lista.length) return resultado;

  const esEditado = (f: Fallo): boolean => claveEditado !== null && claveArchivo(f.archivo) === claveEditado;
  const etiqueta = (f: Fallo): string => {
    if (esEditado(f)) return ruta;
    const relativa = path.relative(caja.raiz, f.archivo).split(path.sep).join("/");
    return relativa.startsWith("..") ? f.archivo.split(path.sep).join("/") : relativa;
  };
  // Primero los del archivo editado, luego los dependientes ordenados por ruta y linea.
  const ordenados = [...lista].sort((a, b) => {
    const da = esEditado(a) ? 0 : 1;
    const db = esEditado(b) ? 0 : 1;
    if (da !== db) return da - db;
    const ra = etiqueta(a);
    const rb = etiqueta(b);
    return ra < rb ? -1 : ra > rb ? 1 : a.linea - b.linea;
  });
  const hayOtros = ordenados.some((f) => !esEditado(f));
  const lineas = ordenados
    .slice(0, TOPE_ERRORES_TRAS_EDITAR)
    .map((f) => `${etiqueta(f)}:${f.linea}  ${f.codigo}: ${f.texto.slice(0, TOPE_MENSAJE_TRAS_EDITAR)}`);
  const resto = ordenados.length - lineas.length;
  const cabecera = hayOtros
    ? `\n\nTras este cambio, hay ${ordenados.length} error(es) que antes no tenia (incluye archivos que importan ${ruta}), vistos sin correr nada:`
    : `\n\nTras este cambio, ${ruta} tiene ${ordenados.length} error(es) que antes no tenia, vistos sin correr nada:`;
  const mas = resto > 0
    ? `\n...y ${resto} mas: \`ver_codigo\` con \`errores\`${hayOtros ? "." : " y esta `ruta`."}`
    : "";
  return detras(`${cabecera}\n${lineas.join("\n")}${mas}`);
}

/**
 * Cuantos caracteres de archivo caben en una respuesta de `maxTokens` tokens,
 * redondeado a miles.
 *
 * [medido, 24-09-2026, proxy contra NVIDIA con GLM 5.3] En escrituras grandes
 * salieron de 3,1 a 4,6 caracteres por token de salida (19.686 caracteres con
 * 6.561 tokens). Pero lo que el modelo razona sale del MISMO tope, asi que se
 * cuenta a 2,5: partir un archivo que cabia cuesta un paso, y no partir uno que
 * no cabia pierde la respuesta entera. [SUPUESTO: que Nemotron y los demas
 * cuentan parecido; solo se midio GLM.]
 */
function caracteresQueCaben(maxTokens: number): number {
  return Math.round((maxTokens * 2.5) / 1000) * 1000;
}

/** La linea del `>`: sin nadie, que no sale; con alguien, lo de fuera lo dice `FUERA_EN_CORRER`. */
const REDIRECCION_SIN_NADIE = "`>` no escribe fuera de la carpeta de trabajo ni pisa un archivo que no hayas leido entero (`>>` ";
const REDIRECCION_CON_PERMISO = "`>` no pisa un archivo que no hayas leido entero (`>>` ";

const CORRER_ANTES =
  "Ejecuta una linea de shell, como en sh o bash, y devuelve su salida y su codigo de salida. Usalo " +
  "para probar el codigo que escribes.\n" +
  "Vale: tuberias (`grep -rn TODO src | head -20`), `&&`, `||`, `;`, `NOMBRE=valor programa`, `export`, " +
  "`$NOMBRE`, comodines (`*.ts`), comillas, y `>`, `>>`, `<`, `2>&1`, `2>/dev/null`, `&>`. En una tuberia " +
  "el codigo de salida es el del que falla, no el del ultimo. `cd` se queda para la llamada siguiente (la " +
  "salida dice donde estas); las variables, no. No hay `$(...)`, comillas invertidas, if, for ni while: " +
  "para eso, un guion; pero un guion de node o python no puede lanzar otros programas: eso, desde esta " +
  "linea.\n" +
  // Paso A (07-11): antes aconsejaba `npm run build > build.log 2>&1 &`, que deja logs
  // en el proyecto de la persona. La salida entera ya va sola a un archivo de fuera.
  `De la salida te llegan ${TOPE_SALIDA_COMANDO.toLocaleString("es")} caracteres. Si no cabe, va recortada por el ` +
  "medio y el resultado empieza con la ruta de un archivo, fuera del proyecto, donde esta entera: leela con " +
  "`leer_archivo` y esa ruta (con `desde` para un trozo) o busca en ella con `grep -n`. Lo de segundo plano la " +
  "tiene desde que arranca. No hace falta mandarla a un archivo con `>`.\n" +
  `Si no acaba en ${ESPERA_COMANDO / 1000} s (o los de \`plazo\`, hasta ${PLAZO_MAXIMO}), no se corta: pasa entera ` +
  "a segundo plano como `[1]`, sigue corriendo, y el resultado dice lo que imprimio hasta entonces; no la " +
  "vuelvas a lanzar, esperala con `wait %1`. Lo que va en segundo plano, por el plazo o con `&` al final, no " +
  "tiene plazo: un servidor o un modo watch va con `&` desde el principio (`npm run dev &`), y lo largo (un " +
  "`npm install` lento, un build) tambien puede ir asi; luego, `wait %1` (espera a que acabe y da su codigo y " +
  "lo que imprimio; si se acaba su `plazo`, deja de esperar y el trabajo sigue). `jobs` dice como va y lo que " +
  "imprimio, y `kill %1` lo para. Cuando acaba, te lo dice el resultado de la herramienta que llames despues, " +
  "sea cual sea. Como " +
  `mucho ${EN_FONDO_MAX} a la vez: con ${EN_FONDO_MAX}, lo que pase del plazo se corta con todo lo que ` +
  "arranco; y tambien una linea que empieza por `sleep` (para esperar esta `wait`).\n" +
  REDIRECCION_SIN_NADIE +
  "anade). Las variables de entorno con claves (*KEY*, *TOKEN*, *SECRET*, *PASSW*) no le llegan al programa.\n";

const CORRER_CON_PERMISO =
  `Sin preguntar, y dentro de la caja: ${[...PERMITIDOS].sort().join(", ")}; del propio shell: ` +
  `${[...INTERNOS].join(", ")}. Cualquier otro programa instalado (docker, psql, curl...), con permiso del ` +
  "usuario y fuera de la caja: escuadron se lo pregunta al usuario por ti antes de correr la linea, asi que " +
  "llamalo directamente, sin pedir permiso en texto; si dice que no, no insistas.";

/**
 * Sin nadie que conteste (el banco, una tuberia, la CLI sin terminal) lo de fuera de la
 * lista se rechaza. Decirle que lo llame directamente era un paso perdido por llamada.
 */
const CORRER_SIN_NADIE =
  `Programas: ${[...PERMITIDOS].sort().join(", ")}; del propio shell: ${[...INTERNOS].join(", ")}. Ningun ` +
  "otro programa corre: aqui nadie puede dar permiso, asi que no lo intentes; si lo necesitas, diselo al " +
  "usuario en tu resumen.";

const CORRER_DESPUES =
  " El programa va escrito tal cual, no en una variable. Para mover y borrar usa `mover` y `borrar`, no `mv` " +
  "ni `rm`: esas respetan la caja.";

/**
 * Fuera de la carpeta de trabajo, con alguien que conteste (usuario, 02-11: «como
 * Claude Code»). En el esquema y no en el prompt (`CLAUDE.md`): lo lee justo antes de
 * llamar. Es la frase que funciono con `correr`: escuadron pregunta por ti, asi que
 * llamala directamente. Y donde esta Descargas, que es lo que le falto al usuario.
 */
const FUERA_CON_PERMISO =
  "\nFuera de la carpeta de trabajo tambien: una ruta absoluta, o con `~` para la carpeta personal (en Windows, " +
  "Descargas es `~/Downloads`, Documentos `~/Documents` y el Escritorio `~/Desktop`). Antes de tocar nada de fuera, " +
  "escuadron le pregunta a la persona por ti, asi que llamala directamente, sin pedir permiso en texto; si dice que " +
  "no, no insistas. Fuera no hay deshacer: el punto de retorno solo cubre la carpeta de trabajo.";
const FUERA_EN_BUSCAR = " Para buscar fuera, la carpeta va en `en` (`~/Downloads`, o `~/Downloads/*.md`).";
const FUERA_EN_CORRER =
  "\nFuera de la carpeta de trabajo (una ruta absoluta, o con `~` para la carpeta personal): un `cd`, un `<` o un `>` " +
  "escrito tal cual (sin variables) escuadron le pregunta a la persona por ti antes de correr la linea, asi que " +
  "llamalo directamente, sin pedir permiso en texto; si dice que no, no insistas. Fuera no hay deshacer. Lo que corras " +
  "con node o python escribe solo en la carpeta de trabajo y en las de fuera ya aprobadas.";

/** Las herramientas que reciben rutas: con alguien que conteste, pueden salir. */
const CON_RUTAS = new Set(["leer_archivo", "escribir_archivo", "editar_archivo", "mover", "borrar", "buscar", "ver_codigo", "listar"]);

/**
 * `editar_archivo` con `ediciones`, la lista que tenia hasta el 12-11. [medido, 12-11, en las
 * trazas del banco] Nemotron la mandaba como TEXTO: 8 veces en 3 de 41 corridas de `firma`, de
 * 3 a 4 seguidas en la misma. Desde entonces es UNA edicion por llamada, con los campos
 * sueltos, como la de Claude Code (usuario, 12-11: «mejor evitar que tolerar»): sin lista no
 * hay lista que mandar mal. Lo de antes no se tolera, ni con los campos de ahora al lado (no
 * se sabe cual de las dos queria): se dice la forma, con su ruta, para salir en un paso.
 */
function edicionesDeAntes(crudos: Record<string, unknown>): string | null {
  if (!("ediciones" in crudos)) return null;
  const ruta = typeof crudos["ruta"] === "string" && crudos["ruta"] ? crudos["ruta"] : "src/app.js";
  const ejemplo = JSON.stringify({ ruta, viejo: "el texto exacto", nuevo: "lo que va en su lugar" });
  return (
    "ERROR: `editar_archivo` ya no lleva `ediciones`: es UNA edicion por llamada, con `viejo` y `nuevo` " +
    `sueltos, asi que NO se ha tocado nada. Asi: ${ejemplo}. Para varios cambios, varias llamadas a ` +
    "editar_archivo en la MISMA respuesta: cuestan un solo paso y se hacen en orden."
  );
}

export const HERRAMIENTAS = {
  plan: {
    descripcion:
      "Declara o actualiza la lista de pasos del trabajo. Enviala SIEMPRE junto con la " +
      "siguiente herramienta (o con `terminar` al cerrar) en la MISMA respuesta, nunca sola: " +
      "aunque no gasta paso del presupuesto, una respuesta con solo `plan` cuesta una peticion " +
      "entera de tiempo y tokens. Manda siempre la lista ENTERA, no solo el paso que cambio.",
    args: z.object({
      pasos: z
        .array(
          z.object({
            texto: z.string().describe("la accion, en una linea corta"),
            estado: z.enum(["pendiente", "haciendo", "hecho"]),
          }),
        )
        .describe("los pasos en orden"),
    }),
    soloLee: true,
  },

  leer_archivo: {
    descripcion:
      `Lee un archivo de texto con numeros de linea. Devuelve como mucho ` +
      `${TOPE_LINEAS_LECTURA} lineas y ${TOPE_CARACTERES_LECTURA.toLocaleString("es")} ` +
      `caracteres de golpe; si queda mas te dice cuanto y desde donde seguir.\n` +
      "Si el archivo es grande pide primero `esquema: true` (el indice de lo que declara) " +
      "o pasa `simbolo` (ej: `simbolo: \"miFuncion\"` o `\"Clase.metodo\"`) para leer directo " +
      "esa declaracion con 2 lineas de contexto alrededor sin gastar un paso previo.\n" +
      "Puedes pedir VARIOS archivos en la misma respuesta: todas las herramientas que " +
      "llames a la vez cuestan UN solo paso.",
    args: z.object({
      ruta: z.string().describe("ruta relativa a la carpeta de trabajo"),
      desde: z.number().int().optional().describe("primera linea a leer (por defecto 1)"),
      hasta: z.number().int().optional().describe("ultima linea a leer (opcional)"),
      esquema: z
        .boolean()
        .optional()
        .describe(
          "true para ver solo el indice (clases, funciones, titulos) con su numero de " +
          "linea, en vez del contenido. NO cuenta como haber leido el archivo: para " +
          "editarlo hay que leerlo de verdad. Por defecto false",
        ),
      simbolo: z
        .string()
        .optional()
        .describe(
          'lee directamente la declaracion de ese simbolo dentro de `ruta` (ej: "sumar" o "Clase.metodo"). ' +
          "No combinar con `desde`, `hasta` ni `esquema`.",
        ),
    }),
    soloLee: true,
    ejecutar: cualquiera(
      (
        caja,
        a: { ruta: string; desde?: number; hasta?: number; esquema?: boolean; simbolo?: string },
        corte,
      ) => {
        if (a.simbolo !== undefined) {
          if (a.esquema || a.desde !== undefined || a.hasta !== undefined) {
            return fallido(
              "ERROR: no combines `simbolo` con `esquema`, `desde` ni `hasta`. " +
                "Usa solo `ruta` + `simbolo` para leer una declaracion concreta, o `desde`/`hasta` para un rango de lineas.",
            );
          }
          return caja.leerSimbolo(a.ruta, a.simbolo, { corte });
        }
        return caja.leerArchivo(a.ruta, { desde: a.desde, hasta: a.hasta, esquema: a.esquema });
      },
    ),
  },

  escribir_archivo: {
    // El tope va AQUI y no en el prompt: el esquema se lee justo antes de
    // llamar. Y "si cabe, entero" frena el riesgo contrario, partir archivos
    // que caben: con Nemotron cada trozo es un paso de 1,5 a 3 minutos.
    descripcion: (maxTokens: number) =>
      "Crea un archivo con el contenido dado. Crea por el camino las carpetas que no " +
      "existan. Si el archivo YA existe, esto no lo pisa a menos que lo hayas leido " +
      "ENTERO antes: para cambiar uno que ya esta, usa editar_archivo.\n" +
      `Tu respuesta entera --lo que razonas y lo que escribes-- tiene un tope de ` +
      `${maxTokens.toLocaleString("es")} tokens: un archivo de mas de unos ` +
      `${caracteresQueCaben(maxTokens).toLocaleString("es")} caracteres no cabe, se corta y se ` +
      "pierde sin escribirse. Si cabe, mandalo entero de una vez. Si no, escribe aqui una " +
      "primera parte que ya valga sola (con sus etiquetas y llaves cerradas) y anade el resto " +
      "en los pasos siguientes con editar_archivo: sustituye el final del archivo (por ejemplo " +
      "`</body>`) por el trozo nuevo seguido de ese mismo final. Lo que acabas de escribir no " +
      "hace falta leerlo para editarlo.",
    args: z.object({
      ruta: z.string(),
      contenido: z
        .string()
        .describe(
          "el archivo tal como va a quedar: se escribe tal cual, asi que nada de " +
          "`// ... resto igual ...`, que acabaria dentro. Si no cabe en tu respuesta, " +
          "su primera parte",
        ),
    }),
    soloLee: false,
    ejecutar: cualquiera((caja, a: { ruta: string; contenido: string }, corte, _aprobados, baselines) =>
      conErroresNuevos(caja, a.ruta, corte, () => caja.escribirArchivo(a.ruta, a.contenido), baselines),
    ),
  },

  editar_archivo: {
    descripcion:
      "Cambia un trozo concreto de un archivo que YA existe, sin reescribirlo entero. Es " +
      "la forma normal de modificar codigo: reescribir el archivo completo es lento y en " +
      "archivos grandes no cabe en tu respuesta. `viejo` debe ser el texto EXACTO del " +
      "archivo, con su indentacion. Si aparece mas de una vez no se cambia nada y te lo " +
      "dice: anade lineas de alrededor hasta que sea unico. Si algo falla, no se toca el " +
      "archivo.\n" +
      "Varios cambios son varias llamadas en la MISMA respuesta: cuestan un solo paso y se hacen " +
      "en orden, cada una sobre lo que dejo la anterior.",
    args: z.object({
      ruta: z.string().describe("ruta relativa a la carpeta de trabajo"),
      viejo: z.string().describe(
        "el texto exacto a sustituir. En la salida de leer_archivo es todo lo " +
        "que va DESPUES del `|`, con sus espacios: el `|` separa el numero de " +
        "linea del contenido, y el numero NO forma parte del archivo",
      ),
      nuevo: z.string().describe("lo que va en su lugar"),
      todas: z.boolean().optional().describe("true para cambiar TODAS las apariciones"),
    }),
    soloLee: false,
    formaVieja: edicionesDeAntes,
    ejecutar: cualquiera(
      (caja, a: { ruta: string; viejo: string; nuevo: string; todas?: boolean }, corte, _aprobados, baselines) =>
        conErroresNuevos(
          caja,
          a.ruta,
          corte,
          () => caja.editarArchivo(a.ruta, { viejo: a.viejo, nuevo: a.nuevo, todas: a.todas }),
          baselines,
        ),
    ),
  },

  mover: {
    descripcion:
      "Renombra o mueve un archivo o una carpeta dentro del proyecto. Crea las carpetas " +
      "del destino si no existen. Si el destino YA existe no se toca nada y te lo dice: " +
      "es para que no pises un archivo sin querer. Para renombrar usa esto, no copiar y " +
      "borrar.",
    args: z.object({
      origen: z.string().describe("lo que se mueve, ruta relativa"),
      destino: z.string().describe("donde queda, ruta relativa"),
    }),
    soloLee: false,
    ejecutar: cualquiera((caja, a: { origen: string; destino: string }) =>
      caja.mover(a.origen, a.destino),
    ),
  },

  borrar: {
    descripcion:
      "Borra un archivo, o una carpeta vacia. Una carpeta con cosas dentro solo se borra " +
      "si pasas recursivo=true, y entonces se va todo lo que hay: mira antes con listar " +
      "que hay dentro. Esto no se deshace.",
    args: z.object({
      ruta: z.string().describe("lo que se borra, ruta relativa"),
      recursivo: z
        .boolean()
        .optional()
        .describe("true para borrar una carpeta CON todo su contenido (por defecto false)"),
    }),
    soloLee: false,
    ejecutar: cualquiera((caja, a: { ruta: string; recursivo?: boolean }) =>
      caja.borrar(a.ruta, a.recursivo ?? false),
    ),
  },

  buscar: {
    descripcion: () =>
      "Busca un texto dentro de los archivos del proyecto y te dice en que archivo y en " +
      "que linea esta. Es la forma de orientarte: no abras archivos uno a uno a ver si " +
      "aciertas. El texto se busca TAL CUAL, asi que `saludar(` funciona sin escapar " +
      "nada. Salta node_modules, .venv, .git, dist y los binarios." +
      (visionApagada()
        ? ""
        : " Para rastrear donde se define o quien usa un simbolo en TS/JS/Python " +
          "(especialmente antes de cambiar una firma), usa `ver_codigo` en vez de `buscar`."),
    args: z.object({
      patron: z.string().describe("el texto a encontrar"),
      en: z
        .string()
        .optional()
        .describe('solo en los archivos que casen con esto, ej: "*.ts", "src/*"'),
      regex: z
        .boolean()
        .optional()
        .describe("true si `patron` es una expresion regular (por defecto false: literal)"),
      ignorarMayusculas: z.boolean().optional().describe("por defecto false"),
    }),
    soloLee: true,
    ejecutar: cualquiera(
      (caja, a: { patron: string; en?: string; regex?: boolean; ignorarMayusculas?: boolean }) =>
        caja.buscar(a.patron, { en: a.en, regex: a.regex, ignorarMayusculas: a.ignorarMayusculas }),
    ),
  },

  ver_codigo: {
    descripcion:
      "Ve un proyecto TypeScript, JavaScript o Python como lo ve su compilador, no como texto. " +
      "Sirve para lo que `buscar` no distingue: ESE simbolo y no otro que se escriba igual, y sin comentarios ni textos.\n" +
      "- `definicion` con `simbolo`: donde se declara, de que linea a que linea.\n" +
      "- `referencias` con `simbolo`: quien lo usa. Miralo antes de cambiar su firma. En TS y JS son las del " +
      "compilador; en Python van por nombre (no hay tipos sin correrlo), y si otra cosa se llama igual te lo dice.\n" +
      "- `simbolos` con `ruta`: el indice de un archivo, con lo que hay dentro de cada clase.\n" +
      "- `errores`, con `ruta` o sin ella para todo el proyecto, sin correr nada. En TS y JS, de sintaxis y de " +
      "tipos (node_modules no se mira: cuenta como any). En Python, solo de sintaxis y sangria: un nombre mal " +
      "escrito sale al correrlo. NO sustituye a correr el codigo.\n" +
      "Nada de esto cuenta como haber leido el archivo. La primera `referencias` o `errores` tarda unos segundos.\n" +
      "Para otros lenguajes no sirve: usa `buscar` y `leer_archivo` con `esquema: true`.",
    args: z.object({
      que: z.enum(QUE_VER).describe("que quieres ver"),
      simbolo: z
        .string()
        .optional()
        .describe('el nombre exacto: "crearPedir"; "Conversacion.turno" para el de esa clase; "modulo.nombre" para la suelta de ese archivo'),
      ruta: z.string().optional().describe("el archivo: obligatorio en `simbolos`, y en los demas acota la busqueda"),
    }),
    soloLee: true,
    ejecutar: cualquiera((caja, a: { que: QueVer; simbolo?: string; ruta?: string }, corte) =>
      caja.verCodigo(a, corte),
    ),
  },

  listar: {
    descripcion:
      "El mapa del proyecto: las rutas de todos los archivos, tambien los de las " +
      "subcarpetas. Salta node_modules, .venv, .git y demas. Las rutas que devuelve se " +
      "pueden pasar tal cual a leer_archivo.",
    args: z.object({
      carpeta: z.string().optional().describe("por defecto la raiz del trabajo"),
      patron: z.string().optional().describe('solo los archivos que casen, ej: "*.ts"'),
    }),
    soloLee: true,
    ejecutar: cualquiera((caja, a: { carpeta?: string; patron?: string }) =>
      caja.listar(a.carpeta ?? ".", a.patron),
    ),
  },

  correr: {
    descripcion: CORRER_ANTES + CORRER_CON_PERMISO + CORRER_DESPUES,
    sinPermiso: CORRER_ANTES + CORRER_SIN_NADIE + CORRER_DESPUES,
    args: z.object({
      comando: z.string().describe("ej: npm test 2>&1 | tail -20"),
      // Para la persona, no para la caja: el titulo de la fila de la ventana, y el
      // comando al abrirla, como el Bash de Claude Code (usuario, 18-11). Con `catch`,
      // uno que no sea texto (un `null`) se ignora: un campo para ensenar no puede
      // costar un paso. El esquema sigue diciendo `string`.
      descripcion: z
        .string()
        .optional()
        .catch(undefined)
        .describe("que hace, en 3 a 8 palabras y en el idioma de la persona; se le ensena mientras corre (ej: Corre las pruebas de la caja)"),
      carpeta: z
        .string()
        .optional()
        .describe(
          "donde empieza ESTE comando, relativa a la carpeta de trabajo; sin ella, donde te dejo el ultimo `cd`",
        ),
      // El error de zod a secas ("Too small: expected number to be >=1") no dice
      // que hacer, y el modelo pedia 0 creyendo que era infinito.
      plazo: z
        .number()
        .int()
        .min(1, { error: PLAZO_FUERA })
        .max(PLAZO_MAXIMO, { error: PLAZO_FUERA })
        .optional()
        .describe(
          `segundos que se espera antes de pasarlo a segundo plano (no se corta: sigue alli); por defecto ` +
            `${ESPERA_COMANDO / 1000}, como mucho ${PLAZO_MAXIMO}. En \`wait\`, lo que espera al trabajo. Lo que ` +
            "sabes que tarda, en segundo plano desde el principio, que no tiene plazo (`npm install &`)",
        ),
    }),
    soloLee: false,
    ejecutar: cualquiera((caja, a: { comando: string; carpeta?: string; plazo?: number }, corte, aprobados) =>
      caja.correr(a.comando, a.carpeta, corte, a.plazo, aprobados),
    ),
  },

  memoria: {
    descripcion:
      "Guarda, actualiza, borra o lista notas persistentes sobre ESTE proyecto (fuera del repositorio, " +
      `hasta ${MAX_NOTAS_MEMORIA} notas de ${TOPE_TEXTO_NOTA} caracteres). Usala cuando descubras comandos ` +
      "verificados de build/test/tipos, trampas no obvias del proyecto o peculiaridades del entorno que " +
      "ahorren tiempo en futuras sesiones. Actualiza o borra notas obsoletas si el codigo cambio. " +
      "Nunca guardes claves ni secretos.",
    args: z
      .object({
        accion: z.enum(["listar", "guardar", "borrar"]).describe("que hacer con la memoria del proyecto"),
        id: z
          .string()
          .optional()
          .describe('slug corto en minusculas (ej: "test-cmd", "trampa-windows"); obligatorio en guardar y borrar'),
        categoria: z
          .enum(CATEGORIAS_MEMORIA)
          .optional()
          .describe("obligatorio en guardar: comando, trampa, arquitectura o entorno"),
        texto: z
          .string()
          .optional()
          .describe(`obligatorio en guardar: hecho concreto en una linea (max. ${TOPE_TEXTO_NOTA} caracteres)`),
        ancla: z
          .string()
          .optional()
          .describe("opcional en guardar: ruta relativa de un archivo clave para detectar si la nota caduca"),
      })
      .superRefine((a, ctx) => {
        if (a.accion === "borrar" && !a.id) {
          ctx.addIssue({ code: "custom", path: ["id"], message: "`borrar` necesita `id`: el slug de la nota a eliminar" });
        }
        if (a.accion === "guardar") {
          if (!a.id) ctx.addIssue({ code: "custom", path: ["id"], message: "`guardar` necesita `id`" });
          if (!a.categoria) ctx.addIssue({ code: "custom", path: ["categoria"], message: "`guardar` necesita `categoria`" });
          if (!a.texto) ctx.addIssue({ code: "custom", path: ["texto"], message: "`guardar` necesita `texto`" });
        }
      }),
    soloLee: true,
  },

  leer_url: {
    descripcion:
      "Lee una pagina publica de internet por HTTP(S) GET (documentacion oficial, issues, especificaciones) " +
      `y convierte el HTML en texto limpio (hasta ${TOPE_CARACTERES_WEB.toLocaleString("es")} caracteres por llamada, ` +
      "paginable con `desde`). En paginas largas usa `buscar` para saltar directo a los fragmentos relevantes " +
      "sin recorrer toda la pagina (la descarga se cachea brevemente por URL). " +
      "Solo sitios publicos (bloquea localhost e IPs privadas) y solo lectura. " +
      "Antes de consultar un dominio nuevo, escuadron pide permiso al usuario por ti: llamala directamente sin pedir permiso en texto; " +
      "si dice que no, no insistas.",
    sinPermiso:
      "Lee una pagina publica de internet por HTTP(S) GET. Requiere permiso del usuario; aqui nadie puede dar " +
      "permiso web, asi que no la llames.",
    args: z.object({
      url: z.string().describe("URL completa http:// o https:// a consultar"),
      buscar: z
        .string()
        .optional()
        .describe(
          "texto a buscar dentro de la pagina (insensible a mayusculas); devuelve hasta 5 coincidencias con contexto y su offset `desde`",
        ),
      desde: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("desplazamiento en caracteres para seguir leyendo una pagina larga (por defecto 0)"),
      maxCaracteres: z
        .number()
        .int()
        .min(100)
        .max(TOPE_CARACTERES_WEB)
        .optional()
        .describe(`maximo de caracteres a devolver (por defecto y tope ${TOPE_CARACTERES_WEB})`),
    }),
    soloLee: true,
  },

  explorar: {
    descripcion:
      "Lanza un subagente de investigacion SOLO LECTURA con presupuesto propio y contexto descartable " +
      "(usa `listar`, `buscar`, `leer_archivo` y `ver_codigo` en paralelo). Usala cuando necesites rastrear " +
      "un bug o entender un subsistema a traves de muchos archivos sin llenar tu contexto principal: " +
      "te devuelve solo un informe compacto con rutas, lineas exactas y simbolos. " +
      "No la uses para leer 1-2 archivos concretos que ya conoces (para eso llama directo a `leer_archivo`). " +
      "No cuenta como haber leido los archivos en tu sesion: antes de editar uno, leelo tu con `leer_archivo`.",
    args: z.object({
      pregunta: z.string().describe("pregunta concreta o bug a investigar en el proyecto"),
      enfoque: z
        .string()
        .optional()
        .describe("carpeta, archivos o simbolos sugeridos para empezar la investigacion"),
      profundidad: z
        .enum(PROFUNDIDADES_EXPLORAR)
        .optional()
        .describe('presupuesto de pasos del subagente: "rapida" (5), "normal" (8, por defecto), "profunda" (12)'),
    }),
    soloLee: true,
  },

  leer_skill: {
    descripcion:
      "Lee el contenido completo (`SKILL.md`) de un skill local del usuario listado en la seccion " +
      "`SKILLS DEL USUARIO` del prompt de sistema. Usala bajo demanda cuando la tarea encaje con uno de " +
      "esos skills (nunca inventes nombres que no esten listados). Solo lectura.",
    args: z.object({
      nombre: z
        .string()
        .describe("nombre exacto del skill del usuario a cargar (slug en minusculas de la lista de skills)"),
    }),
    soloLee: true,
  },

  ver_pagina: {
    descripcion:
      "Abre una pagina local en un navegador headless real (Chromium/Edge) para inspeccionar su aspecto visual " +
      "(capturas JPEG), errores de consola/excepciones JS, fallos de red y auditoria de layout (overflow horizontal, " +
      "imagenes rotas, meta viewport, controles sin etiqueta y textos truncados).\n" +
      "Pasa EXACTAMENTE uno de `ruta` (archivo HTML relativo dentro del proyecto, servido al vuelo sin levantar " +
      "servidor con `correr`) o `url` (servidor local http://localhost:<puerto>/..., http://127.0.0.1:<puerto>/... " +
      "o http://[::1]:<puerto>/...). Para sitios publicos de internet usa `leer_url`.\n" +
      "Por defecto revisa `[\"escritorio\", \"movil\"]` above-the-fold con `prefers-reduced-motion: reduce`. " +
      "Usa `captura: false` para comprobar solo consola/red/DOM sin gastar tokens de vision, y `pagina_completa: true` " +
      "para capturar hasta 2400 px de alto sin deformar bloques `100vh`.",
    args: z
      .object({
        url: z
          .string()
          .optional()
          .describe("URL local http://localhost:<puerto>/..., http://127.0.0.1:<puerto>/... o http://[::1]:<puerto>/..."),
        ruta: z
          .string()
          .optional()
          .describe('ruta relativa dentro de la carpeta de trabajo (ej. "index.html" o "dist/index.html")'),
        vistas: z
          .array(z.enum(VISTAS_PAGINA))
          .min(1)
          .max(3)
          .optional()
          .describe('por defecto ["escritorio", "movil"]'),
        captura: z
          .boolean()
          .optional()
          .describe("true para adjuntar capturas JPEG (por defecto true); false corre solo consola/red/DOM sin gastar vision"),
        pagina_completa: z
          .boolean()
          .optional()
          .describe("true para capturar hasta 2400 px de alto sin alterar 100vh (por defecto false: solo above-the-fold)"),
        esperar_ms: z
          .number()
          .int()
          .min(0)
          .max(3000)
          .optional()
          .describe("espera adicional tras load+fonts en ms (0-3000, por defecto 0)"),
      })
      .superRefine((a, ctx) => {
        const tieneUrl = Boolean(a.url?.trim());
        const tieneRuta = Boolean(a.ruta?.trim());
        if (tieneUrl === tieneRuta) {
          ctx.addIssue({
            code: "custom",
            path: [],
            message:
              "Pasa exactamente uno de `url` (servidor local) o `ruta` (archivo HTML dentro del proyecto), nunca ambos ni ninguno.",
          });
        }
      }),
    soloLee: true,
  },

  terminar: {
    descripcion:
      "Llama a esto cuando el trabajo este hecho y VERIFICADO corriendo. Si escribiste " +
      "codigo y no lo has ejecutado, esto te lo devuelve en vez de cerrar: correlo antes.",
    args: z.object({
      resumen: z
        .string()
        .describe(
          "que hiciste, que comando corriste y con que codigo de salida, y que quedo pendiente",
        ),
    }),
    soloLee: true,
  },
} as const satisfies Record<string, Herramienta>;

export type NombreDeHerramienta = keyof typeof HERRAMIENTAS;

/**
 * Los nombres tal y como los ve el modelo. Se sacan del objeto para que no se
 * puedan desincronizar: el error de "esa herramienta no existe" enumera esto, y
 * una lista escrita a mano acabaria mintiendo el dia que se anada una.
 */
export const NOMBRES = Object.keys(HERRAMIENTAS) as NombreDeHerramienta[];

/** Las que se le ofrecen ahora, aplicando los toggles `ESCUADRON_SIN_*`. */
export function nombresParaElModelo(): NombreDeHerramienta[] {
  return NOMBRES.filter((n) => {
    if (n === "ver_codigo" && visionApagada()) return false;
    if (n === "memoria" && memoriaApagada()) return false;
    if (n === "leer_url" && webApagada()) return false;
    if (n === "explorar" && explorarApagado()) return false;
    if (n === "leer_skill" && skillsApagadas()) return false;
    if (n === "ver_pagina" && navegadorApagado()) return false;
    return true;
  });
}

export function soloLee(nombre: string): boolean {
  const herramienta = HERRAMIENTAS[nombre as NombreDeHerramienta] as Herramienta | undefined;
  // Lo que no se conoce se trata como si escribiera. Equivocarse hacia este
  // lado cuesta un punto de retorno de mas, que es gratis.
  return herramienta?.soloLee ?? false;
}

/**
 * El array de `tools` que se le manda a la API, generado del objeto de arriba.
 * `maxTokens` es obligatorio a proposito: tiene que ser el mismo que va en la
 * peticion, y un valor por defecto aqui seria una segunda cifra que mantener.
 * `conPermiso`, en cambio, sin decirlo es que no: lo que no se ha dicho que se puede
 * dar no se promete. `soloNombres` permite acotar las herramientas (ej. subagente).
 */
export function esquemaParaElModelo(
  maxTokens: number,
  conPermiso = false,
  soloNombres?: readonly NombreDeHerramienta[],
): Array<{
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}> {
  const conAviso = !avisoApagado();
  const activos = nombresParaElModelo();
  const lista = soloNombres !== undefined ? soloNombres.filter((n) => activos.includes(n)) : activos;
  return lista.map((nombre) => {
    const herramienta = HERRAMIENTAS[nombre] as Herramienta;
    const parametros = z.toJSONSchema(herramienta.args) as Record<string, unknown>;
    delete parametros["$schema"]; // la API no lo quiere y ocupa en cada llamada
    const propia =
      !conPermiso && herramienta.sinPermiso
        ? herramienta.sinPermiso
        : typeof herramienta.descripcion === "function"
          ? herramienta.descripcion(maxTokens)
          : herramienta.descripcion;
    let descripcion = propia;
    if (nombre === "editar_archivo" && !zonaApagada()) descripcion += NOTA_ZONA;
    if (conAviso && (nombre === "editar_archivo" || nombre === "escribir_archivo")) descripcion += NOTA_TRAS_EDITAR;
    if (conPermiso && CON_RUTAS.has(nombre)) {
      descripcion += FUERA_CON_PERMISO + (nombre === "buscar" ? FUERA_EN_BUSCAR : "");
    }
    if (conPermiso && nombre === "correr") {
      // Antes de lo de fuera de la lista, que acaba en «no insistas»: el final de
      // `correr` (`CORRER_DESPUES`) sigue siendo el ultimo.
      descripcion = descripcion.replace(REDIRECCION_SIN_NADIE, REDIRECCION_CON_PERMISO)
        .replace(CORRER_DESPUES, FUERA_EN_CORRER + CORRER_DESPUES);
    }
    return {
      type: "function" as const,
      function: { name: nombre, description: descripcion, parameters: parametros },
    };
  });
}

/**
 * Ejecuta la herramienta, validando los argumentos primero.
 *
 * Un error de validacion NO es una excepcion: es un resultado que el modelo
 * lee y con el que corrige. Contra un modelo a minutos por paso, "argumentos
 * invalidos" a secas quema un paso entero; hay que decirle QUE campo y COMO.
 *
 * Devuelve el texto para el modelo y sus datos (`resultado.ts`): los de la
 * herramienta, con el marco y los avisos de segundo plano como sus tramos.
 */
export async function ejecutarHerramienta(
  caja: Caja,
  nombre: string,
  argsCrudos: unknown,
  corte?: AbortSignal,
  /** Para `correr`: lo de fuera de la lista que la persona dejo correr en esta linea (ver el bucle). */
  aprobados?: ReadonlySet<string>,
  /** Para tandas con 2+ ediciones al mismo archivo: baseline `antes` capturado una sola vez. */
  baselines?: BaselinesDeTanda,
): Promise<Resultado> {
  const apagada =
    (nombre === "ver_codigo" && visionApagada()) || (nombre === "ver_pagina" && navegadorApagado());
  const herramienta = apagada ? undefined : (HERRAMIENTAS[nombre as NombreDeHerramienta] as Herramienta | undefined);
  if (!herramienta) {
    // Inventarse un nombre plausible (`crear_carpeta`, `renombrar`) es de los
    // errores mas baratos de corregir si el error trae la lista, y de los mas
    // caros si solo dice que no existe.
    return fallido(`ERROR: no existe la herramienta '${nombre}'. Las que tienes: ${nombresParaElModelo().join(", ")}.`);
  }
  if (!herramienta.ejecutar) {
    return fallido(`ERROR: '${nombre}' la maneja el bucle, no deberia llegar aqui.`);
  }

  // Una forma que ya no es la suya (la de un hilo de antes del cambio): ni se valida ni se ejecuta.
  if (herramienta.formaVieja && typeof argsCrudos === "object" && argsCrudos !== null && !Array.isArray(argsCrudos)) {
    const vieja = herramienta.formaVieja(argsCrudos as Record<string, unknown>);
    if (vieja !== null) return fallido(vieja);
  }

  const revisado = herramienta.args.safeParse(argsCrudos);
  if (!revisado.success) {
    const fallos = revisado.error.issues
      .map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`)
      .join("; ");
    return fallido(`ERROR: los argumentos de '${nombre}' no valen -- ${fallos}. Vuelve a llamarla ` +
      `con el formato que dice su descripcion.`);
  }

  let resultado: Resultado;
  try {
    // Todo lo que vuelve pasa por el marco: un README, la salida de un guion
    // que se descargo algo, un resultado de `buscar`. Es la misma puerta.
    const crudo = await herramienta.ejecutar(caja, revisado.data as never, corte, aprobados, baselines);
    const aviso = avisoSiDaOrdenes(crudo.texto);
    resultado = aviso
      ? conDelante([{ es: "marco", texto: aviso }], conMas(crudo, [{ es: "marco", texto: `\n${FIN_DEL_CONTENIDO}` }]))
      : crudo;
  } catch (error) {
    // Una herramienta que revienta no puede tumbar el turno: se le devuelve
    // como resultado y el agente decide.
    resultado = fallido(`ERROR del sistema: ${(error as Error).message}`);
  }
  // Lo que acabo en segundo plano, en el resultado de CUALQUIER herramienta (paso B,
  // 02-11): con un `npm test` de 400 s detras, el modelo sigue leyendo y editando, y
  // solo en `correr` no se enteraba hasta volver a correr algo. FUERA del marco: es
  // de escuadron, no del proyecto.
  return conMas(resultado, [{ es: "texto", texto: caja.avisosDeSegundoPlano() }]);
}
