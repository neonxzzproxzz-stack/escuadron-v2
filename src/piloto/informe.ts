/**
 * El juicio de una corrida y su informe.
 *
 * **La revision de la manana ES el sistema** (usuario, 26-09-2026): si leer el
 * informe cuesta horas, deja de hacerse y el piloto muere sin ruido. Por eso el
 * informe empieza por el veredicto y sus motivos, y el diff va despues. Y el
 * veredicto lo decide el JUEZ —la bateria, el diff, las pruebas contra el
 * codigo viejo, que nada fuera de la rama se movio—, nunca lo que Claude diga
 * de si mismo: su informe se ensena, marcado como suyo, y solo puede empeorar
 * el veredicto (si dice que no termino), no mejorarlo.
 */

import { z } from "zod";

import type { LoQueDijo } from "./claude.js";
import type { Veredicto as VeredictoDeBateria } from "./bateria.js";
import type { Revision } from "./revision.js";

// ── lo que Claude devuelve al acabar ────────────────────────────────────────

/** Va en `--json-schema`: la respuesta final de Claude tiene que tener esta forma. */
export const ESQUEMA_DEL_INFORME = {
  type: "object",
  additionalProperties: false,
  required: ["terminado", "resumen", "decisiones", "sin_demostrar", "pendiente_para_el_usuario"],
  properties: {
    terminado: { type: "boolean", description: "true solo si la tarea quedo hecha y npm run todo en verde en tu rama" },
    resumen: { type: "string", description: "Que cambiaste y por que, en 3-6 frases, en espanol" },
    decisiones: {
      type: "array",
      description: "Cada decision que tomaste tu donde habrias preguntado al usuario",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["pregunta", "elegida", "otras", "reversible"],
        properties: {
          pregunta: { type: "string" },
          elegida: { type: "string", description: "La que elegiste (la que habrias marcado como Recomendado)" },
          otras: { type: "array", items: { type: "string" } },
          reversible: { type: "boolean" },
        },
      },
    },
    sin_demostrar: { type: "array", items: { type: "string" }, description: "Lo que no probaste corriendo algo" },
    pendiente_para_el_usuario: {
      type: "array",
      items: { type: "string" },
      description: "Decisiones importantes que NO tomaste y dejas para el usuario, y permisos que te negaron",
    },
  },
} as const;

const InformeDeClaude = z.object({
  terminado: z.boolean(),
  resumen: z.string(),
  decisiones: z.array(z.object({
    pregunta: z.string(),
    elegida: z.string(),
    otras: z.array(z.string()),
    reversible: z.boolean(),
  })),
  sin_demostrar: z.array(z.string()),
  pendiente_para_el_usuario: z.array(z.string()),
});
export type InformeDeClaude = z.infer<typeof InformeDeClaude>;

/**
 * El informe de Claude, del `structured_output` o, si no vino, de un JSON en su
 * texto final. [SUPUESTO: que con `stream-json` el resultado traiga
 * `structured_output`; la documentacion lo dice de `--output-format json`.]
 */
export function leerInformeDeClaude(dicho: LoQueDijo): InformeDeClaude | { error: string } {
  const candidatos: unknown[] = [];
  if (dicho.resultado?.estructurado !== undefined) candidatos.push(dicho.resultado.estructurado);
  for (const texto of [dicho.resultado?.texto, dicho.ultimoTexto]) {
    if (!texto) continue;
    const inicio = texto.indexOf("{");
    const fin = texto.lastIndexOf("}");
    if (inicio >= 0 && fin > inicio) {
      try {
        candidatos.push(JSON.parse(texto.slice(inicio, fin + 1)));
      } catch {
        /* no era JSON: se sigue */
      }
    }
  }
  for (const c of candidatos) {
    const leido = InformeDeClaude.safeParse(c);
    if (leido.success) return leido.data;
  }
  return { error: candidatos.length ? "Claude devolvio un informe sin la forma pedida" : "Claude no devolvio su informe" };
}

// ── la corrida ──────────────────────────────────────────────────────────────

export interface IntentoDeBateria {
  veredicto: VeredictoDeBateria;
  /** «538 pasan, 4 saltadas (542), 21 archivos». */
  linea: string;
  /** «codigo 0», «cortado por el plazo a los 900 s»... */
  como: string;
  ms: number;
  registro: string;
}

export interface Rojo {
  estado: "rojo" | "verde" | "sin-pruebas" | "no-se-pudo";
  detalle: string;
  registro?: string;
}

export interface Corrida {
  id: string;
  tarea: { id: string; titulo: string };
  rama: string;
  base: { nombre: string; commit: string };
  inicio: string;
  fin?: string;
  carpeta: string;
  copia?: string;
  claude?: { ruta: string; origen: string; version?: string };
  pedido: { modelo: string; esfuerzo: string; presupuestoUsd: number; plazoMin: number; topeSemana?: number; topeCincoHoras?: number };
  despierto?: { puesto: boolean; motivo?: string };
  memoriaLibreMb: { inicio?: number; fin?: number };
  bateriaAntes: IntentoDeBateria[];
  bateriaDespues: IntentoDeBateria[];
  claudeAcabo?: { como: string; ms: number };
  dicho?: LoQueDijo;
  informeDeClaude?: InformeDeClaude | { error: string };
  commits: string[];
  diffCorto?: string;
  revision?: Revision;
  rojo?: Rojo;
  fueraDeLaRama: string[];
  /** Por que la copia no se quito, si no se quito. */
  copiaQueda?: string;
  /** Si se paro antes de juzgar: en que fase y por que. */
  /** `freno`: se corto a Claude por el uso del plan; lo que dejo se juzga igual. */
  parada?: { fase: "preparar" | "entorno" | "claude" | "freno" | "juez"; motivo: string };
}

export type Veredicto = "PASA" | "REVISAR" | "NO PASA" | "NO CORRIO";

export interface Juicio {
  veredicto: Veredicto;
  /** Por que no pasa. Vacio si pasa o solo hay que revisar. */
  motivos: string[];
  /** Lo que una persona tiene que mirar aunque pase. */
  revisar: string[];
}

function ultimo<T>(lista: T[]): T | undefined {
  return lista[lista.length - 1];
}

export function juzgar(c: Corrida): Juicio {
  const revisar: string[] = [];
  if (c.parada && (c.parada.fase === "preparar" || c.parada.fase === "entorno")) {
    return { veredicto: "NO CORRIO", motivos: [c.parada.motivo], revisar };
  }
  const motivos: string[] = [];
  if (c.parada) motivos.push(`se paro en la fase «${c.parada.fase}»: ${c.parada.motivo}`);

  const resultado = c.dicho?.resultado;
  if (!resultado) motivos.push(`Claude no llego a dar su resultado (${c.claudeAcabo?.como ?? "no se sabe como acabo"})`);
  else if (resultado.esError) motivos.push(`Claude acabo con «${resultado.subtipo}», no con «success»`);

  const informe = c.informeDeClaude;
  if (informe && "terminado" in informe && !informe.terminado) motivos.push("Claude dice que NO termino la tarea");

  const despues = ultimo(c.bateriaDespues);
  if (!despues) motivos.push("la bateria no se corrio despues");
  else if (despues.veredicto !== "verde") motivos.push(`bateria despues: ${despues.veredicto} (${despues.linea}; ${despues.como})`);

  if (c.commits.length === 0) motivos.push("no hay commits en la rama");
  if (c.copiaQueda) motivos.push(c.copiaQueda);
  for (const f of c.fueraDeLaRama) motivos.push(`fuera de su rama: ${f}`);
  for (const g of c.revision?.graves ?? []) motivos.push(g);

  if (!c.rojo) motivos.push("no se comprobo si las pruebas nuevas salen en rojo contra el codigo viejo");
  else if (c.rojo.estado === "verde") {
    motivos.push(`las pruebas que cambio PASAN con el codigo viejo: no prueban el arreglo (${c.rojo.detalle})`);
  } else if (c.rojo.estado === "sin-pruebas") {
    motivos.push("no anadio ni cambio pruebas: el liston pide una prueba vista en rojo");
  } else if (c.rojo.estado === "no-se-pudo") {
    revisar.push(`no se pudo correr las pruebas nuevas contra el codigo viejo: ${c.rojo.detalle}`);
  }

  for (const a of c.revision?.avisos ?? []) revisar.push(a);
  if (resultado?.negados.length) revisar.push(`le negaron ${resultado.negados.length} permiso(s): mira si le hacian falta`);
  if (informe && "error" in informe) revisar.push(informe.error);
  if (informe && "pendiente_para_el_usuario" in informe) {
    for (const p of informe.pendiente_para_el_usuario) revisar.push(`pendiente para ti: ${p}`);
    const irreversibles = informe.decisiones.filter((d) => !d.reversible);
    if (irreversibles.length) revisar.push(`tomo ${irreversibles.length} decision(es) que el mismo dice NO reversibles`);
  }
  if (c.bateriaAntes.length > 1) revisar.push("la bateria de antes hubo que repetirla (aborto nativo o plazo): la maquina va justa");
  if ((c.dicho?.lineasRaras ?? 0) > 0) revisar.push(`${c.dicho?.lineasRaras} linea(s) del flujo de Claude no se entendieron`);

  if (motivos.length) return { veredicto: "NO PASA", motivos, revisar };
  return { veredicto: revisar.length ? "REVISAR" : "PASA", motivos, revisar };
}

// ── el texto ────────────────────────────────────────────────────────────────

function minutos(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`;
}

function lista(items: string[], vacio = "(nada)"): string {
  return items.length ? items.map((i) => `- ${i}`).join("\n") : vacio;
}

/** Un valor que no se sabe se dice, no se pone a cero (la regla de `src/uso.ts`). */
function oNoSeSabe<T>(v: T | undefined, formato: (v: T) => string, que: string): string {
  return v === undefined ? `${que}: no lo dijo` : formato(v);
}

/**
 * Cuanto uso del plan se fue en la corrida: del primer `rate_limit_event` al
 * ultimo. Es una cota: incluye lo que la persona gastara a la vez en otra
 * sesion, y el primero ya lleva la primera respuesta.
 */
export function describirUso(uso: LoQueDijo["uso"]): string {
  if (!uso) return "no lo dijo";
  const pct = (v: number | undefined): string => (v === undefined ? "?" : `${Math.round(v * 100)}%`);
  const reinicio = (s: number | undefined): string =>
    s === undefined ? "" : ` (se reinicia ${new Date(s * 1000).toLocaleString("es", { weekday: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })})`;
  const { primero, ultimo } = uso;
  return `semana ${pct(primero.semana?.uso)} → ${pct(ultimo.semana?.uso)}${reinicio(ultimo.semana?.reinicio)}; ` +
    `5 h ${pct(primero.cincoHoras?.uso)} → ${pct(ultimo.cincoHoras?.uso)}`;
}

/** A cuanto se corta a Claude, en cada ventana del plan que se mire. */
function describirFreno(pedido: Corrida["pedido"]): string {
  const topes = [
    ...(pedido.topeSemana !== undefined ? [`al ${Math.round(pedido.topeSemana * 100)}% de la semana`] : []),
    ...(pedido.topeCincoHoras !== undefined ? [`al ${Math.round(pedido.topeCincoHoras * 100)}% de la ventana de 5 h`] : []),
  ];
  return topes.length ? `${topes.join(" y ")} del plan` : "ninguno";
}

export function escribirInforme(c: Corrida, j: Juicio): string {
  const r = c.dicho?.resultado;
  const informe = c.informeDeClaude;
  const partes: string[] = [];

  partes.push(`# ${j.veredicto} · ${c.tarea.titulo}`);
  partes.push(`Corrida \`${c.id}\` del piloto. Rama \`${c.rama}\` desde \`${c.base.nombre}\` (\`${c.base.commit.slice(0, 8)}\`).`);
  if (j.motivos.length) partes.push(`## Por que no pasa\n\n${lista(j.motivos)}`);
  if (j.revisar.length) partes.push(`## Que mirar\n\n${lista(j.revisar)}`);

  const despues = c.bateriaDespues[c.bateriaDespues.length - 1];
  const filas: [string, string][] = [
    ["Rama", `${c.commits.length} commit(s)${c.diffCorto ? `; ${c.diffCorto}` : ""}`],
    ["Bateria despues", despues ? `${despues.veredicto}: ${despues.linea}` : "no se corrio"],
    ["Pruebas nuevas contra el codigo viejo", c.rojo ? `${c.rojo.estado}: ${c.rojo.detalle}` : "no se comprobo"],
    ["Claude", r
      ? `${r.subtipo}; ${oNoSeSabe(r.turnos, (t) => `${t} turnos`, "turnos")}; ${oNoSeSabe(r.ms, minutos, "duracion")}; ` +
        `${oNoSeSabe(r.costeUsd, (u) => `~${u.toFixed(2)} USD estimados por Claude Code (no es la factura)`, "gasto")}`
      : `sin resultado (${c.claudeAcabo?.como ?? "no llego a lanzarse"})`],
    ["Modelo y esfuerzo", `pedido \`${c.pedido.modelo}\` con esfuerzo \`${c.pedido.esfuerzo}\`; ` +
      `la sesion dijo \`${c.dicho?.modelo ?? "no lo dijo"}\``],
    ["Uso del plan", describirUso(c.dicho?.uso)],
  ];
  partes.push(["| | |", "|---|---|", ...filas.map(([a, b]) => `| ${a} | ${b.replace(/\|/g, "\\|")} |`)].join("\n"));

  if (informe && "resumen" in informe) {
    const decisiones = informe.decisiones.map((d) =>
      `${d.pregunta} → **${d.elegida}**${d.otras.length ? ` (otras: ${d.otras.join("; ")})` : ""}${d.reversible ? "" : " — NO reversible, segun el"}`);
    partes.push(
      "## Lo que dice Claude\n\n_Su informe. No decide el veredicto: eso lo hace el juez de arriba._\n\n" +
        `${informe.resumen}\n\n` +
        `**Decisiones que tomo el solo (lo que habria marcado «Recomendado»):**\n\n${lista(decisiones)}\n\n` +
        `**Lo que no demostro:**\n\n${lista(informe.sin_demostrar)}\n\n` +
        `**Lo que deja para ti:**\n\n${lista(informe.pendiente_para_el_usuario)}`,
    );
  } else {
    // Con un fallo de dentro de la corrida (sin sesion iniciada, por ejemplo)
    // Claude Code lo deja como texto del resultado: es lo mas util que hay.
    const suyo = (r?.esError ? r.texto : undefined) ?? c.dicho?.ultimoTexto;
    partes.push(`## Lo que dice Claude\n\n${informe && "error" in informe ? informe.error : "No llego a decir nada."}` +
      (suyo ? `\n\nSu ultimo texto:\n\n> ${suyo.slice(0, 1500).replace(/\n/g, "\n> ")}` : ""));
  }

  if (r?.negados.length) partes.push(`## Permisos que le negaron\n\n${lista(r.negados)}`);
  if (c.revision?.archivos.length) {
    partes.push(`## Archivos\n\n${lista(c.revision.archivos.map((a) => `\`${a.ruta}\` ${a.estado}, +${a.mas} −${a.menos}`))}`);
  }
  if (c.commits.length) partes.push(`## Commits\n\n${lista(c.commits.map((l) => `\`${l}\``))}`);
  const herramientas = c.dicho?.herramientas ?? [];
  if (herramientas.length) {
    partes.push(`## Lo que pidio hacer (${herramientas.length})\n\n<details><summary>Ver todo</summary>\n\n${lista(herramientas.map((h) => `\`${h.replace(/`/g, "'")}\``))}\n\n</details>`);
  }

  // `--no-ff` y no `--ff-only`: [medido, 27-09-2026] en cuanto la base tiene algo
  // encima de donde salio la rama (un cierre, otra tarea), `--ff-only` se niega.
  const seguir = [
    `ver el diff: \`git diff ${c.base.commit.slice(0, 8)}..${c.rama}\``,
    `fusionar, si lo apruebas: \`git merge --no-ff ${c.rama}\` desde \`${c.base.nombre}\``,
    `descartarla: \`git branch -D ${c.rama}\``,
  ];
  if (c.dicho?.sesion) seguir.push(`retomar la sesion de Claude: \`claude --resume ${c.dicho.sesion}\``);
  partes.push(`## Para seguir\n\n${lista(seguir)}`);

  const antes = c.bateriaAntes.map((b, i) => `antes, intento ${i + 1}: ${b.veredicto} (${b.linea}; ${b.como}; ${minutos(b.ms)})`);
  const despuesTodas = c.bateriaDespues.map((b, i) => `despues, intento ${i + 1}: ${b.veredicto} (${b.linea}; ${b.como}; ${minutos(b.ms)})`);
  const detalles = [
    `inicio ${c.inicio}${c.fin ? `, fin ${c.fin}` : ""}`,
    `claude: ${c.claude ? `\`${c.claude.ruta}\` (${c.claude.origen}${c.claude.version ? `, ${c.claude.version}` : ""})` : "no se busco"}`,
    `tope pedido: ${c.pedido.presupuestoUsd} USD estimados y ${c.pedido.plazoMin} min`,
    `freno de uso: ${describirFreno(c.pedido)}`,
    `sin suspenderse: ${c.despierto ? (c.despierto.puesto ? "si" : `NO (${c.despierto.motivo ?? "?"})`) : "no se pidio"}`,
    `memoria libre: ${oNoSeSabe(c.memoriaLibreMb.inicio, (m) => `${m} MB`, "al empezar")} al empezar, ${oNoSeSabe(c.memoriaLibreMb.fin, (m) => `${m} MB`, "al acabar")} al acabar`,
    ...antes,
    ...despuesTodas,
    `reintentos del API: ${c.dicho?.reintentos.length ? c.dicho.reintentos.join(", ") : "ninguno"}`,
    `registros: \`${c.carpeta}\``,
  ];
  if (c.copiaQueda) detalles.push(`la copia sigue en \`${c.copia}\``);
  partes.push(`## Detalles\n\n${lista(detalles)}`);

  return partes.join("\n\n") + "\n";
}
