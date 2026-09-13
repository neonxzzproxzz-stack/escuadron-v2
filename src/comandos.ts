/**
 * Comandos guardados: encargos que se repiten, escritos una vez.
 *
 *   escuadron /fallo "corri npm test y peta en tarifas.js"
 *
 * La idea sale de Claude Code (`/nombre` que expande un archivo), y encaja
 * especialmente bien aqui porque las plantillas YA existen: `CLAUDE.md` lleva
 * escritas a mano `FALLO:`, `NUEVO:`, `REVISAR:`, `MEDIR:` y `CERRAR:`. Esto
 * solo las promueve a algo que el programa conoce.
 *
 * **Solo del usuario, no del proyecto, y a proposito.** Claude Code lee los dos
 * sitios; aqui de momento no. El texto de un comando no es contenido que el
 * agente lee --eso va enmarcado como informacion (`notas.ts`)-- sino que SE
 * CONVIERTE en el encargo del usuario. Si viniera de un repositorio descargado,
 * ningun marco lo arregla: seria texto ajeno hablando con la voz del usuario.
 * Para leerlos del proyecto hace falta antes enseñarlos y que la persona
 * confirme, y eso no esta construido.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

/** Lo que puede llamarse un comando. Sin puntos ni barras: ver `leerComando`. */
const NOMBRE_VALIDO = /^[a-z0-9][a-z0-9_-]*$/i;

/** El hueco que se sustituye por lo que escriba el usuario detras del nombre. */
export const HUECO = "$ARGS";

/** Un archivo de plantilla no es un dataset. */
const TOPE = 32 * 1024;

/**
 * Donde viven los comandos en esta maquina.
 *
 * Misma forma que `carpetaDeAlmacenes` de `puntos.ts`, y NO se comparte con el
 * a proposito: la ruta de los puntos no puede moverse nunca --hay historial de
 * deshacer de gente ahi dentro-- y atarla a un helper comun es invitar a que un
 * refactor futuro se la lleve por delante. Dos usos no pagan una abstraccion
 * cuyo fallo se mide en historial perdido.
 */
export function carpetaDeComandos(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "comandos");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "comandos");
}

/** Los comandos que hay, ordenados. Para poder decir cuales SI existen. */
export function comandosQueHay(carpeta = carpetaDeComandos()): string[] {
  try {
    return readdirSync(carpeta)
      .filter((a) => a.toLowerCase().endsWith(".md"))
      .map((a) => a.slice(0, -3))
      .sort();
  } catch {
    return []; // no esta la carpeta: no es un fallo, es que no hay ninguno
  }
}

export interface Comando {
  nombre: string;
  texto: string;
}

/**
 * El comando guardado, o null si no existe o el nombre no vale.
 *
 * El nombre se valida contra una lista blanca de caracteres y NO se limpia:
 * `/../../.ssh/id_rsa` no es un comando con un nombre raro, es un intento de
 * salir de la carpeta. Lo que no casa, no se busca.
 */
export function leerComando(nombre: string, carpeta = carpetaDeComandos()): Comando | null {
  // [medido, prueba vista en rojo] Sin esta linea, `leerComando("../secreto")`
  // devolvia el CONTENIDO de un archivo de fuera de la carpeta: `path.join` se
  // come el `..` tan tranquilo. Por eso el nombre se valida contra una lista
  // blanca y no se "limpia": lo que no casa, no se busca.
  if (!NOMBRE_VALIDO.test(nombre)) return null;
  const ruta = path.join(carpeta, `${nombre}.md`);
  if (!existsSync(ruta)) return null;
  try {
    const texto = readFileSync(ruta, "utf8").replace(/^﻿/, "").slice(0, TOPE).trim();
    return texto ? { nombre, texto } : null;
  } catch {
    return null;
  }
}

/**
 * La plantilla con lo que escribio el usuario metido dentro.
 *
 * Si la plantilla trae `$ARGS`, ahi va. Si no, se aNade al final en vez de
 * tirarlo: una plantilla sin hueco y un encargo con detalles es el caso normal
 * la primera vez que alguien la escribe, y perder lo que tecleo seria el peor
 * de los comportamientos posibles.
 */
export function expandir(plantilla: string, resto: string): string {
  const limpio = resto.trim();
  if (plantilla.includes(HUECO)) return plantilla.split(HUECO).join(limpio).trim();
  return limpio ? `${plantilla}\n\n${limpio}` : plantilla;
}

/**
 * Si el primer argumento invoca un comando: `/fallo` -> `fallo`.
 *
 * Se pide la barra delante para que no choque con un encargo normal: quien
 * escribe `escuadron "fallo en el login"` no esta invocando nada.
 */
export function nombreInvocado(primero: string | undefined): string | null {
  if (!primero || !primero.startsWith("/")) return null;
  return primero.slice(1);
}

/** Lo que se le dice a la persona cuando pide uno que no esta. */
export function noExiste(nombre: string, carpeta = carpetaDeComandos()): string {
  const hay = comandosQueHay(carpeta);
  return hay.length
    ? `No hay ningun comando '/${nombre}'. Los que tienes: ${hay.map((c) => `/${c}`).join(", ")}.\n` +
      `Viven en ${carpeta}`
    : `No hay ningun comando '/${nombre}', y todavia no tienes ninguno.\n` +
      `Se crean poniendo un archivo .md en ${carpeta} (por ejemplo fallo.md), con ` +
      `${HUECO} donde quieras que entre lo que escribas detras.`;
}
