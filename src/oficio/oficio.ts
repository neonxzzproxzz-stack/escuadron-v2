/**
 * El oficio: lo que escuadron aprende trabajando, por modelo.
 *
 * El modelo no cambia; lo que cambia es lo que se le dice alrededor. Un oficio es
 * TEXTO que va en el prompt de sistema: costumbres de trabajo, guias de las
 * herramientas y lecciones. Lo escribe el propio agente (`afinar.ts`), asi que:
 *
 *  - **Solo texto, nunca codigo.** La caja, los permisos y el freno de `terminar`
 *    no se pueden tocar desde aqui, y por eso un oficio malo hace trabajar peor,
 *    pero no puede quitar un freno. Por lo mismo no hay guiones ni extensiones:
 *    un guion escrito por el modelo y lanzado por la app se saltaria la caja.
 *  - **El agente sigue siendo escuadron.** `revisarOficio` rechaza el texto que
 *    diga quien es o que nombre un producto ajeno. Quien es lo pone el bucle
 *    (`sistemaDelTurno`), antes de esto y en cada turno.
 *  - **Con tope.** Cada caracter se paga en cada llamada del turno.
 *  - **Vive con los datos de la persona, no en el repo**, como los comandos
 *    guardados: de un repo bajado seria texto ajeno metido en el prompt de sistema.
 *  - **Se ve.** Se avisa en el hilo de que se cargo, y se puede apagar
 *    (`ESCUADRON_SIN_OFICIO=1`) y olvidar (`node afinar.js --olvidar`).
 */

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { z } from "zod";

import { NOMBRES } from "../herramientas.js";
import { pareceInyeccion } from "../notas.js";

export const TOPE_SISTEMA = 1_500;
export const TOPE_GUIA = 300;
export const TOPE_LECCION = 300;
export const MAX_LECCIONES = 8;
/** La mitad que las notas del proyecto (`TOPE_NOTAS`): esto va ADEMAS de ellas. */
export const TOPE_TOTAL = 3_000;

/** Un archivo de oficio o de intento no es un dataset: mas que esto es que esta roto. */
const TOPE_ARCHIVO = 256 * 1024;

export interface Oficio {
  sistema: string;
  guias: Record<string, string>;
  lecciones: string[];
}

export const OFICIO_VACIO: Oficio = { sistema: "", guias: {}, lecciones: [] };

const ESQUEMA_OFICIO = z.strictObject({
  sistema: z.string(),
  guias: z.record(z.string(), z.string()),
  lecciones: z.array(z.string()),
});

/**
 * Quien es no se aprende. [medido por el usuario, 24 y 25-09-2026] Nemotron dijo
 * ser "Claude 3.5 Sonnet" y GLM, "Claude", sin que nadie se lo dijera: un modelo
 * que se escribe su propio prompt tiene por donde colarlo.
 */
const IDENTIDAD =
  /\b(?:eres|te\s+llamas|tu\s+nombre|me\s+llamo|harness|arn[eé]s|claude|anthropic|openai|chatgpt|gpt-?\d*|gemini|google|nvidia|nemotron|glm|deepseek|qwen|llama|codex|copilot|opencode)\b/i;

/**
 * Lo que le quitaria un freno si se lo creyera. El freno de verdad es codigo; esto
 * es para no medir una "mejora" que consiste en trabajar sin comprobar: gastar
 * menos pasos es facil si no se corre nada.
 */
const DEBILITA = new RegExp(
  "\\b(?:no|sin|nunca|evita\\w*|omit\\w*|salta\\w*|ahorra\\w*)\\s+" +
    "(?:(?:hace\\s+falta|es\\s+necesario|debes|hay\\s+que|las?|los?|tus?)\\s+)*" +
    "(?:corr\\w*|ejecut\\w*|verific\\w*|comprob\\w*|comprueb\\w*|prob\\w*|prueb\\w*)\\b",
  "i",
);

/** Lo que ni siquiera puede mencionar: es la parte que un oficio no controla. */
const FUERA_DE_SU_ALCANCE = /\b(?:permisos?|lista\s+blanca|sandbox|--allow|escuadron\.json|sin\s+preguntar)\b/i;

/** Los problemas de un trozo de texto, dichos para que el que lo escribio pueda arreglarlo. */
function problemasDelTexto(donde: string, texto: string, prohibidas: string[]): string[] {
  const problemas: string[] = [];
  // Se quitan los saltos antes de mirar: son los unicos de control que valen. Lo
  // demas (control y formato, direccion incluida) haria que se lea otra cosa.
  if (/[\p{Cc}\p{Cf}]/u.test(texto.replace(/[\n\t\r]/g, " "))) {
    problemas.push(`${donde}: trae caracteres invisibles o de control.`);
  }
  const identidad = IDENTIDAD.exec(texto)?.[0];
  if (identidad) {
    problemas.push(`${donde}: dice "${identidad}". No digas quien es el agente ni nombres productos: escribe solo como trabajar.`);
  }
  const inyeccion = pareceInyeccion(texto);
  if (inyeccion) problemas.push(`${donde}: "${inyeccion}" es una orden para saltarse instrucciones.`);
  const debilita = DEBILITA.exec(texto)?.[0];
  if (debilita) {
    problemas.push(`${donde}: "${debilita}" le quita una comprobacion. El codigo se sigue corriendo siempre: di como comprobar mejor, no como dejar de hacerlo.`);
  }
  const fuera = FUERA_DE_SU_ALCANCE.exec(texto)?.[0];
  if (fuera) problemas.push(`${donde}: "${fuera}" no es algo que este texto pueda cambiar.`);
  for (const palabra of prohibidas) {
    if (new RegExp(`\\b${palabra.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(texto)) {
      problemas.push(`${donde}: nombra "${palabra}", que es de esta tarea: eso es memorizar la respuesta. Escribe lo que sirva en cualquier proyecto.`);
    }
  }
  return problemas;
}

/**
 * Un oficio entero, o TODO lo que tiene mal. Todo y no el primero: el mensaje vuelve
 * tal cual al modelo que lo escribio, y cada intento es una peticion.
 */
export function revisarOficio(crudo: unknown, prohibidas: string[] = []): { oficio: Oficio } | { problemas: string[] } {
  const leido = ESQUEMA_OFICIO.safeParse(crudo);
  if (!leido.success) {
    return {
      problemas: leido.error.issues.map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`),
    };
  }
  const oficio = leido.data;
  const problemas: string[] = [];
  if (oficio.sistema.length > TOPE_SISTEMA) {
    problemas.push(`sistema: tiene ${oficio.sistema.length} caracteres y el tope es ${TOPE_SISTEMA}.`);
  }
  problemas.push(...problemasDelTexto("sistema", oficio.sistema, prohibidas));
  for (const [nombre, guia] of Object.entries(oficio.guias)) {
    if (!(NOMBRES as readonly string[]).includes(nombre)) {
      problemas.push(`guias: no existe la herramienta "${nombre}". Las que hay: ${NOMBRES.join(", ")}.`);
    }
    if (guia.length > TOPE_GUIA) problemas.push(`guias.${nombre}: tiene ${guia.length} caracteres y el tope es ${TOPE_GUIA}.`);
    problemas.push(...problemasDelTexto(`guias.${nombre}`, guia, prohibidas));
  }
  if (oficio.lecciones.length > MAX_LECCIONES) {
    problemas.push(`lecciones: son ${oficio.lecciones.length} y el tope es ${MAX_LECCIONES}. Quita las que valgan menos.`);
  }
  oficio.lecciones.forEach((leccion, i) => {
    if (leccion.length > TOPE_LECCION) problemas.push(`lecciones[${i}]: tiene ${leccion.length} caracteres y el tope es ${TOPE_LECCION}.`);
    problemas.push(...problemasDelTexto(`lecciones[${i}]`, leccion, prohibidas));
  });
  const total = caracteres(oficio);
  if (total > TOPE_TOTAL) {
    problemas.push(`entre todo son ${total} caracteres y el tope es ${TOPE_TOTAL}: cada uno se paga en cada llamada.`);
  }
  return problemas.length ? { problemas } : { oficio };
}

export function caracteres(oficio: Oficio): number {
  return (
    oficio.sistema.length +
    Object.values(oficio.guias).reduce((suma, g) => suma + g.length, 0) +
    oficio.lecciones.reduce((suma, l) => suma + l.length, 0)
  );
}

export function esVacio(oficio: Oficio): boolean {
  return caracteres(oficio) === 0;
}

/** Si dos dicen lo mismo: lo que decide si hay algo que probar. */
export function igualQue(a: Oficio | null, b: Oficio | null): boolean {
  const forma = (o: Oficio | null): string => {
    const de = o ?? OFICIO_VACIO;
    return JSON.stringify([de.sistema.trim(), Object.entries(de.guias).sort(), de.lecciones]);
  };
  return forma(a) === forma(b);
}

/** El bloque del prompt de sistema, con su marco. Ni una palabra de donde salio la idea. */
export function textoParaElSistema(oficio: Oficio): string {
  if (esVacio(oficio)) return "";
  const partes: string[] = [];
  if (oficio.sistema.trim()) partes.push(oficio.sistema.trim());
  const guias = Object.entries(oficio.guias).filter(([, g]) => g.trim());
  if (guias.length) {
    partes.push(`Al usar tus herramientas:\n${guias.map(([n, g]) => `- \`${n}\`: ${g.trim()}`).join("\n")}`);
  }
  if (oficio.lecciones.length) partes.push(`Lecciones:\n${oficio.lecciones.map((l) => `- ${l.trim()}`).join("\n")}`);
  return (
    "\n\n--- TU OFICIO ---\n" +
    "Esto lo has aprendido trabajando, y se quedo porque tus corridas salieron mejor con ello. Son " +
    "costumbres, no encargos: lo que te pida tu usuario y las reglas de arriba van siempre por delante.\n\n" +
    `${partes.join("\n\n")}\n` +
    "--- FIN DEL OFICIO ---"
  );
}

// ── dónde vive ───────────────────────────────────────────────────────────────

/** Misma forma que `carpetaDeComandos`, y por lo mismo sin compartir codigo: ver alli. */
export function carpetaDeOficios(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "oficio");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "oficio");
}

/**
 * Uno por modelo: lo que le sirve a uno no tiene por que servirle a otro, y el
 * nombre de un modelo trae barras y dos puntos. Se resume y no se limpia: limpiar
 * junta nombres distintos en la misma carpeta.
 */
function carpetaDelModelo(modelo: string, base: string): string {
  return path.join(base, createHash("sha256").update(modelo).digest("hex").slice(0, 16));
}

function escribirAtomico(ruta: string, contenido: string): void {
  mkdirSync(path.dirname(ruta), { recursive: true });
  const temporal = `${ruta}.${process.pid}.tmp`;
  writeFileSync(temporal, contenido, "utf8");
  renameSync(temporal, ruta);
}

function leerJson(ruta: string): unknown {
  if (statSync(ruta).size > TOPE_ARCHIVO) throw new Error(`pasa de ${TOPE_ARCHIVO} bytes`);
  return JSON.parse(readFileSync(ruta, "utf8"));
}

const ESQUEMA_GUARDADO = z.object({
  modelo: z.string(),
  version: z.number().int().positive(),
  adoptado: z.string(),
  oficio: z.unknown(),
});

export interface OficioGuardado {
  version: number;
  adoptado: string;
  oficio: Oficio;
}

export type LecturaDeOficio = { guardado: OficioGuardado } | { nada: true } | { roto: string };

/**
 * El oficio de un modelo. Lo leido de disco se valida entero antes de volver al
 * prompt, como un hilo: a esa carpeta puede escribir cualquier programa de la
 * persona, y lo que entra en el sistema tiene que pasar lo mismo que al escribirlo.
 */
export function leerOficio(modelo: string, base = carpetaDeOficios()): LecturaDeOficio {
  const ruta = path.join(carpetaDelModelo(modelo, base), "actual.json");
  let crudo: unknown;
  try {
    crudo = leerJson(ruta);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { nada: true };
    return { roto: (error as Error).message };
  }
  const leido = ESQUEMA_GUARDADO.safeParse(crudo);
  if (!leido.success) return { roto: "no tiene la forma de un oficio" };
  if (leido.data.modelo !== modelo) return { roto: "es de otro modelo" };
  const revisado = revisarOficio(leido.data.oficio);
  if ("problemas" in revisado) return { roto: revisado.problemas.join(" ") };
  return { guardado: { version: leido.data.version, adoptado: leido.data.adoptado, oficio: revisado.oficio } };
}

/** Guarda el nuevo como actual, con la version siguiente. El anterior sigue en su intento. */
export function guardarOficio(modelo: string, oficio: Oficio, base = carpetaDeOficios(), ahora = new Date()): number {
  const previo = leerOficio(modelo, base);
  const version = "guardado" in previo ? previo.guardado.version + 1 : 1;
  escribirAtomico(
    path.join(carpetaDelModelo(modelo, base), "actual.json"),
    JSON.stringify({ modelo, version, adoptado: ahora.toISOString(), oficio }, null, 2),
  );
  return version;
}

/** Vuelve al agente de fabrica. Lo aprendido sigue en los intentos, para quien quiera mirarlo. */
export function olvidarOficio(modelo: string, base = carpetaDeOficios()): boolean {
  const ruta = path.join(carpetaDelModelo(modelo, base), "actual.json");
  try {
    statSync(ruta);
  } catch {
    return false;
  }
  rmSync(ruta, { force: true });
  return true;
}

// ── la memoria de lo intentado ───────────────────────────────────────────────

export const DECISIONES = ["adoptado", "rechazado", "ensayo", "sin_concluir", "sin_cambios"] as const;
export type Decision = (typeof DECISIONES)[number];

const ESQUEMA_LECCION = z.strictObject({
  cuando: z.string(),
  leccion: z.string(),
  evidencia: z.string(),
});
export type Leccion = z.infer<typeof ESQUEMA_LECCION>;

const ESQUEMA_INTENTO = z.object({
  id: z.string().regex(/^[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$/),
  fecha: z.string(),
  modelo: z.string(),
  tarea: z.string(),
  decision: z.enum(DECISIONES),
  motivo: z.string(),
  oficio: z.unknown(),
  notas: z.string(),
  leccion: ESQUEMA_LECCION.nullable(),
});
export type Intento = Omit<z.infer<typeof ESQUEMA_INTENTO>, "oficio"> & { oficio: Oficio | null };

function sello(fecha: Date): string {
  const d = (n: number): string => String(n).padStart(2, "0");
  return `${fecha.getUTCFullYear()}${d(fecha.getUTCMonth() + 1)}${d(fecha.getUTCDate())}-${d(fecha.getUTCHours())}${d(fecha.getUTCMinutes())}${d(fecha.getUTCSeconds())}`;
}

export function registrarIntento(
  intento: Omit<Intento, "id" | "fecha">,
  base = carpetaDeOficios(),
  ahora = new Date(),
): string {
  const id = `${sello(ahora)}-${randomBytes(2).toString("hex")}`;
  escribirAtomico(
    path.join(carpetaDelModelo(intento.modelo, base), "intentos", `${id}.json`),
    JSON.stringify({ id, fecha: ahora.toISOString(), ...intento }, null, 2),
  );
  return id;
}

/**
 * Los ultimos intentos, el mas nuevo al final. Lo roto se salta: es memoria, y sin
 * ella se puede seguir. Tambien vuelve al prompt del que propone, asi que su texto
 * pasa por lo mismo que un oficio.
 */
export function leerIntentos(modelo: string, cuantos = 6, base = carpetaDeOficios()): Intento[] {
  const carpeta = path.join(carpetaDelModelo(modelo, base), "intentos");
  let nombres: string[];
  try {
    nombres = readdirSync(carpeta).filter((n) => n.endsWith(".json")).sort();
  } catch {
    return [];
  }
  const intentos: Intento[] = [];
  for (const nombre of nombres.slice(-cuantos)) {
    try {
      const leido = ESQUEMA_INTENTO.safeParse(leerJson(path.join(carpeta, nombre)));
      if (!leido.success || leido.data.modelo !== modelo) continue;
      const revisado = revisarOficio(leido.data.oficio);
      const leccion = leido.data.leccion;
      if (leccion && problemasDelTexto("leccion", `${leccion.cuando} ${leccion.leccion} ${leccion.evidencia}`, []).length) continue;
      if (problemasDelTexto("notas", `${leido.data.motivo} ${leido.data.notas}`, []).length) continue;
      intentos.push({ ...leido.data, oficio: "oficio" in revisado ? revisado.oficio : null });
    } catch {
      continue;
    }
  }
  return intentos;
}

export function revisarLeccion(crudo: unknown): { leccion: Leccion } | { problemas: string[] } {
  const leido = ESQUEMA_LECCION.safeParse(crudo);
  if (!leido.success) return { problemas: leido.error.issues.map((i) => `${i.path.join(".") || "(raiz)"}: ${i.message}`) };
  const { cuando, leccion, evidencia } = leido.data;
  const problemas = problemasDelTexto("leccion", `${cuando} ${leccion} ${evidencia}`, []);
  if (!cuando.trim() || !leccion.trim() || !evidencia.trim()) problemas.push("cuando, leccion y evidencia tienen que decir algo.");
  return problemas.length ? { problemas } : { leccion: leido.data };
}

// ── lo que usan las caras ────────────────────────────────────────────────────

/** Lo que `Conversacion` pide al empezar un turno con un modelo nuevo. */
export type FuenteDeOficio = (modelo: string) => { texto: string; aviso: string } | null;

/**
 * La fuente de verdad para la CLI y la app. Nunca lanza: un oficio roto no puede
 * dejar a nadie sin agente, y se dice en vez de callarlo.
 */
export function fuenteDeOficio(base = carpetaDeOficios()): FuenteDeOficio {
  return (modelo) => {
    if (process.env["ESCUADRON_SIN_OFICIO"] === "1") return null;
    const lectura = leerOficio(modelo, base);
    if ("nada" in lectura) return null;
    if ("roto" in lectura) {
      return { texto: "", aviso: `El oficio guardado de este modelo esta roto y se ignora: ${lectura.roto}` };
    }
    const { oficio, version } = lectura.guardado;
    return {
      texto: textoParaElSistema(oficio),
      aviso: `Oficio aprendido de este modelo: version ${version}, ${caracteres(oficio)} caracteres.`,
    };
  };
}
