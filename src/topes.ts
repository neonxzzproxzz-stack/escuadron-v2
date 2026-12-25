/**
 * El tope de tokens de salida de cada modelo: lo que puede escribir en UNA
 * respuesta, y por eso el archivo mas grande que cabe en una llamada a
 * `escribir_archivo`.
 *
 * [usuario, 12-11-2026] «mejor evitar que tolerar y no quiero que un modelo como
 * Nemotron nos haga menos». Antes el defecto era 8.192, pero los modelos que
 * razonan se lo comen pensando (subido a 32.768 el 24-12-2026; ver `MAX_TOKENS`).
 * Un archivo que no cabe se corta y se pierde (`CORTADA`): [medido,
 * 24-09-2026] el CSS de una landing, 19 veces seguidas en 35 minutos. Con un modelo
 * que admite respuestas mas largas, el archivo cabria.
 *
 * De donde sale, de mas a menos:
 *   1. `ESCUADRON_MAX_TOKENS`, para todos los modelos: para probar y para el banco.
 *      Una que no vale se dice y no se usa.
 *   2. `topes.json`, en la carpeta de datos de la persona, junto a `recuerdo.json`:
 *      por proveedor (su URL base, como `claveDeProveedor`) y modelo. Uno roto se
 *      dice y se ignora entero, como `recuerdo.json`: no impide arrancar.
 *   3. `MAX_TOKENS`: 32.768 por defecto (como Claude Code y OpenCode).
 *
 *   {"version":1,"maxTokens":{"https://integrate.api.nvidia.com/v1":{"nvidia/nemotron-3-ultra-550b-a55b":16384}}}
 *
 * Es de la persona y no del proyecto, como los comandos y los permisos: un tope
 * mayor alarga lo que se espera a un proveedor callado (`silencioPara`), y eso no
 * lo decide un repo bajado.
 *
 * Lo que arrastra el tope vive en `crearPedir` (`modelo.ts`), para que nadie
 * pueda subir uno sin lo otro: el esquema de `escribir_archivo` dice la misma
 * cifra, el vigilante del silencio la sigue, y si el proveedor la rechaza el
 * error dice donde bajarla (`comoBajarlo`, de aqui).
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import { z } from "zod";

import type { Pedir } from "./bucle.js";
import { carpetaDeHilos } from "./hilos.js";
import { MAX_TOKENS, crearPedir, silencioPara } from "./modelo.js";
import { claveDeProveedor } from "./recuerdo.js";

/**
 * Por debajo, ni un archivo pequeno cabe con el razonamiento delante, y el
 * esquema diria que caben 0 caracteres. [SUPUESTO] No se ha medido el minimo util.
 */
export const TOPE_MIN = 1_024;

/**
 * 128 Ki. [SUPUESTO] Del orden de lo mas que dejan pedir hoy los modelos grandes;
 * no se ha mirado proveedor a proveedor. El silencio que se aguanta crece con el
 * tope: con este son 79 minutos (`silencioPara`), y mas seria esperar horas a un
 * proveedor colgado.
 */
export const TOPE_MAX = 131_072;

export const VARIABLE = "ESCUADRON_MAX_TOKENS";

/** Unos nombres y unas cifras: pasado esto, alguien lo inflo a mano. */
const TOPE_ARCHIVO = 64 * 1024;

const ENTRE = `un entero entre ${TOPE_MIN.toLocaleString("es")} y ${TOPE_MAX.toLocaleString("es")}`;

const TOPE = z
  .number({ error: `tiene que ser ${ENTRE}` })
  .int({ error: `tiene que ser ${ENTRE}` })
  .min(TOPE_MIN, { error: `tiene que ser ${ENTRE}` })
  .max(TOPE_MAX, { error: `tiene que ser ${ENTRE}` });

/** Como en `recuerdo.json`: el modelo acaba en el sistema del turno, una linea y corta. */
const MODELO = z.string().regex(/^[^\r\n]{1,200}$/);

const TOPES = z.object({
  version: z.literal(1),
  maxTokens: z.record(z.string().regex(/^[^\r\n]{1,500}$/), z.record(MODELO, TOPE)),
});

export type Topes = z.infer<typeof TOPES>;

export interface TopeDeSalida {
  maxTokens: number;
  /** De donde sale, en pocas palabras: para la cabecera del banco. */
  origen: string;
  /** Donde y como se baja: va en el error si el proveedor lo rechaza (`crearPedir`). */
  comoBajarlo: string;
  /** Lo que hay que decirle a la persona: una variable que no vale, un archivo roto. */
  avisos: string[];
}

/** `<datos>/escuadron/topes.json`, al lado de `recuerdo.json` y de los hilos. */
export function rutaDeTopes(): string {
  return path.join(path.dirname(carpetaDeHilos()), "topes.json");
}

/**
 * Lo guardado, o nada. No lanza: un archivo roto no puede impedir abrir nada. Que
 * no exista no es un fallo (lo normal); que no se pueda usar, si, y `motivo` dice
 * cual es la entrada mala, para arreglarla al primer intento.
 */
export function leerTopes(ruta = rutaDeTopes()): { topes: Topes | null; motivo?: string } {
  let crudo: unknown;
  try {
    const tamano = statSync(ruta, { throwIfNoEntry: false })?.size;
    if (tamano === undefined) return { topes: null };
    if (tamano > TOPE_ARCHIVO) return { topes: null, motivo: `${ruta} pasa de ${TOPE_ARCHIVO} bytes` };
    // Sin la marca de orden de bytes: este se edita a mano, y [medido, 13-11-2026,
    // la prueba] con ella delante `JSON.parse` lo rechaza. La ponen
    // `Set-Content -Encoding UTF8` de PowerShell 5.1 y el Bloc de notas de antes.
    const texto = readFileSync(ruta, "utf8");
    crudo = JSON.parse(texto.charCodeAt(0) === 0xfeff ? texto.slice(1) : texto);
  } catch (error) {
    return { topes: null, motivo: `${ruta} no se puede leer: ${(error as Error).message}` };
  }
  const leido = TOPES.safeParse(crudo);
  if (leido.success) return { topes: leido.data };
  const fallo = leido.error.issues[0];
  const donde = fallo?.path.length ? ` (en ${fallo.path.map((p) => JSON.stringify(String(p))).join(" > ")})` : "";
  return { topes: null, motivo: `${ruta} no tiene la forma que se espera${donde}: ${fallo?.message ?? "?"}` };
}

/**
 * El tope de ese modelo de ese proveedor, de donde sale y lo que haya que decir.
 * `entorno` y `ruta` existen para probarlo; fuera de las pruebas, los de verdad.
 *
 * Con la variable puesta y buena, el archivo ni se mira: no cuenta para nada en
 * esta vuelta, y lo que diga de el se vera cuando se quite.
 */
export function topeDeSalida(entrada: {
  modelo: string;
  baseURL?: string | undefined;
  entorno?: NodeJS.ProcessEnv;
  ruta?: string;
}): TopeDeSalida {
  const entorno = entrada.entorno ?? process.env;
  const ruta = entrada.ruta ?? rutaDeTopes();
  const proveedor = claveDeProveedor(entrada.baseURL);
  const avisos: string[] = [];

  // Vacia es no puesta, como `ESCUADRON_MODELO`.
  const crudo = entorno[VARIABLE];
  if (crudo) {
    const valor = deLaVariable(crudo);
    if (valor !== null) {
      return {
        maxTokens: valor,
        origen: VARIABLE,
        comoBajarlo: `Sale de ${VARIABLE}=${crudo}: bajala o quitala (manda sobre ${ruta}).`,
        avisos,
      };
    }
    avisos.push(`${VARIABLE}='${crudo}' no vale: tiene que ser ${ENTRE}. No la uso.`);
  }

  const leido = leerTopes(ruta);
  if (leido.motivo) avisos.push(`No uso los topes guardados: ${leido.motivo}.`);
  const suyo = buscar(leido.topes, proveedor, entrada.modelo);
  if (suyo) {
    return {
      maxTokens: suyo.maxTokens,
      origen: ruta,
      comoBajarlo:
        `Sale de ${ruta}, en "${suyo.proveedor}" > "${entrada.modelo}": bajalo ahi, o quita esa entrada ` +
        `para volver a ${MAX_TOKENS.toLocaleString("es")}. Se lee al abrir cada conversacion.`,
      avisos,
    };
  }

  // El texto exacto, listo para pegar: el archivo no existe la primera vez, y
  // quien lo escriba a mano sin la forma se encontraria con otro aviso.
  const ejemplo = JSON.stringify({ version: 1, maxTokens: { [proveedor]: { [entrada.modelo]: MAX_TOKENS / 2 } } });
  return {
    maxTokens: MAX_TOKENS,
    origen: "por defecto",
    comoBajarlo:
      `Es el de por defecto: ponle uno menor a ese modelo en ${ruta}. Si no existe, con este texto (o con ` +
      `otra cifra): ${ejemplo} (si ya existe, anade solo la entrada de ese modelo).`,
    avisos,
  };
}

/**
 * Solo cifras: `16_384`, `16.384` o `1e4` no son lo mismo en todas partes, y la
 * ambiguedad no se resuelve, se rechaza.
 */
function deLaVariable(crudo: string): number | null {
  if (!/^\d+$/.test(crudo)) return null;
  const valor = Number(crudo);
  return valor >= TOPE_MIN && valor <= TOPE_MAX ? valor : null;
}

/** El proveedor del archivo, comparado como `claveDeProveedor` (sin barras al final). */
function buscar(
  topes: Topes | null,
  proveedor: string,
  modelo: string,
): { proveedor: string; maxTokens: number } | null {
  if (!topes) return null;
  // Con su tipo a la vista, como en `aprobadosEn`: `ver_codigo` no lee zod.
  const porProveedor: Record<string, Record<string, number>> = topes.maxTokens;
  for (const [suyo, modelos] of Object.entries(porProveedor)) {
    if (claveDeProveedor(suyo) !== proveedor) continue;
    const valor = modelos[modelo];
    if (valor !== undefined) return { proveedor: suyo, maxTokens: valor };
  }
  return null;
}

/**
 * Para la cabecera de `medir.js` y `afinar.js`: con otro tope es otra tabla, y el
 * silencio que se aguanta va con el.
 */
export function lineaDelTope(tope: TopeDeSalida): string {
  const cifra = `${tope.maxTokens.toLocaleString("es")} tokens`;
  const deDonde =
    tope.origen === "por defecto"
      ? "por defecto"
      : `de ${tope.origen}; el de por defecto es ${MAX_TOKENS.toLocaleString("es")}`;
  return `tope de salida: ${cifra} (${deDonde})  ·  silencio maximo: ${silencioPara(tope.maxTokens) / 1000} s`;
}

/**
 * Un `pedir` por modelo, cada uno con su tope: el de la app, que deja cambiar de
 * modelo en el selector entre turnos.
 *
 * El tope se mira cada vez que se pide uno (una conversacion nueva, otro modelo),
 * y no solo al arrancar: quien lo baja tras un rechazo no tiene que cerrar la app.
 * Con el mismo tope sale el mismo `pedir`, que guarda lo suyo (si el proveedor
 * acepta `stream_options`). Lo que haya que decir, una vez cada cosa.
 */
export function crearPedirPorModelo(opciones: {
  apiKey: string;
  baseURL?: string | undefined;
  entorno?: NodeJS.ProcessEnv;
  ruta?: string;
  avisar: (texto: string) => void;
}): (modelo: string) => Pedir {
  const hechos = new Map<string, Pedir>();
  const dichos = new Set<string>();
  return (modelo) => {
    const tope = topeDeSalida({
      modelo,
      baseURL: opciones.baseURL,
      ...(opciones.entorno ? { entorno: opciones.entorno } : {}),
      ...(opciones.ruta ? { ruta: opciones.ruta } : {}),
    });
    for (const aviso of tope.avisos) {
      if (dichos.has(aviso)) continue;
      dichos.add(aviso);
      opciones.avisar(aviso);
    }
    const clave = JSON.stringify([modelo, tope.maxTokens, tope.comoBajarlo]);
    let pedir = hechos.get(clave);
    if (!pedir) {
      pedir = crearPedir({
        apiKey: opciones.apiKey,
        modelo,
        ...(opciones.baseURL ? { baseURL: opciones.baseURL } : {}),
        maxTokens: tope.maxTokens,
        comoBajarElTope: tope.comoBajarlo,
      });
      hechos.set(clave, pedir);
    }
    return pedir;
  };
}
