/**
 * Las reglas de permiso que pone el USUARIO en su proyecto.
 *
 * La idea sale de Claude Code (`allow` / `ask` / `deny` por patron), y aqui hay
 * una diferencia que no es opcional:
 *
 * **Un archivo del proyecto solo puede RESTRINGIR.** `deny` se obedece; lo que
 * intente permitir se ignora y se DICE.
 *
 * El porque: este archivo vive en la carpeta de trabajo, y esa carpeta puede
 * ser un repositorio que alguien acaba de descargar. Si un `allow` de ahi
 * valiera, meter un `escuadron.json` en un repo seria la forma de abrir la caja
 * desde dentro -- exactamente la puerta que `notas.ts` lleva cuidando con el
 * texto que lee el modelo. Restringir no tiene ese filo: lo peor que consigue
 * un repo malicioso es que el agente haga MENOS cosas.
 *
 * Y se decide en CODIGO, no en el prompt. Esto no es texto para el modelo --eso
 * es `CLAUDE.md`, y va enmarcado como informacion-- sino una regla que aplica
 * la maquina y a la que no se convence escribiendo.
 */

import { readFileSync, statSync } from "node:fs";
import path from "node:path";

import { pareceInyeccion } from "./notas.js";
import { comandosDe } from "./shell.js";

/** En la raiz de la carpeta de trabajo, y solo ahi. Como las notas. */
export const NOMBRE_REGLAS = "escuadron.json";

/** Un archivo de reglas no es un dataset: lo que pase de aqui no se lee. */
const TOPE = 64 * 1024;
/** Largo maximo del comando `verificar`: una orden de pruebas, nunca un guion gigante. */
const TOPE_VERIFICAR = 200;

export interface Reglas {
  /** Patrones `herramienta(patron)` que se rechazan. */
  deny: string[];
  /**
   * Lo que el archivo intentaba permitir y NO se obedece. Se guarda para poder
   * avisar: un silencio haria creer al usuario que su regla esta puesta.
   */
  ignorado: string[];
  /**
   * Comando de verificacion declarado por el proyecto (ej. `"npm test"`).
   * Solo RESTRINGE el cierre (recuerda correrlo antes de `terminar`); jamas
   * se auto-ejecuta ni amplia la lista blanca de `correr`.
   */
  verificar?: string | null;
}

export const SIN_REGLAS: Reglas = { deny: [], ignorado: [], verificar: null };

function leerVerificar(crudo: unknown, deny: string[]): string | null {
  if (typeof crudo !== "string") return null;
  const cmd = crudo.trim();
  if (!cmd || cmd.length > TOPE_VERIFICAR) return null;
  if (/[\r\n\p{Cc}\p{Cf}]/u.test(cmd)) return null;
  if (pareceInyeccion(cmd) !== null) return null;
  // Si el propio `escuadron.json` prohibe ese comando en `deny`, no atrapar al agente.
  if (reglaQueBloquea({ deny, ignorado: [], verificar: null }, "correr", { comando: cmd }) !== null) return null;
  return cmd;
}

/**
 * Lee las reglas de la carpeta de trabajo. Nunca lanza.
 *
 * Mismo criterio que `leerNotas`: un archivo del proyecto que no se puede leer
 * se ignora y el turno sigue. Tumbarle el turno a alguien por un JSON con una
 * coma de mas seria peor que no tener reglas.
 */
export function leerReglas(raiz: string): Reglas {
  const ruta = path.join(raiz, NOMBRE_REGLAS);
  let crudo: string;
  try {
    const estado = statSync(ruta, { throwIfNoEntry: false });
    if (!estado || !estado.isFile()) return SIN_REGLAS;
    crudo = readFileSync(ruta, "utf8").replace(/^﻿/, "").slice(0, TOPE);
  } catch {
    return SIN_REGLAS;
  }

  let leido: unknown;
  try {
    leido = JSON.parse(crudo);
  } catch {
    return SIN_REGLAS;
  }

  if (!leido || typeof leido !== "object") return SIN_REGLAS;
  const raizObj = leido as Record<string, unknown>;
  const permisos = raizObj["permisos"];

  const lista = (valor: unknown): string[] =>
    Array.isArray(valor) ? valor.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];

  const suyo = permisos && typeof permisos === "object" ? (permisos as Record<string, unknown>) : {};
  const deny = lista(suyo["deny"]);
  const ignorado = [...lista(suyo["allow"]), ...lista(suyo["ask"])];
  const verificar = leerVerificar(raizObj["verificar"], deny);
  return { deny, ignorado, verificar };
}

/** `correr(node *)` -> `{ herramienta: "correr", patron: "node *" }`. */
const FORMA = /^\s*([a-z_]+)\s*(?:\(([\s\S]*)\))?\s*$/i;

function partirRegla(regla: string): { herramienta: string; patron: string } | null {
  const encontrado = FORMA.exec(regla);
  if (!encontrado) return null;
  // `borrar` a secas vale por `borrar(*)`: prohibir la herramienta entera es lo
  // mas comun y tiene que poder escribirse corto.
  return { herramienta: encontrado[1]!, patron: encontrado[2] ?? "*" };
}

/**
 * Si el patron casa con el sujeto.
 *
 * El `*` cruza las barras a proposito: en una regla que PROHIBE, pasarse es el
 * lado seguro. `migraciones/*` tambien tapa `migraciones/2026/01.sql`, que es
 * justo lo que espera quien escribio la regla.
 */
function casa(patron: string, sujeto: string): boolean {
  const trozos = patron.split("*").map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${trozos.join("[\\s\\S]*")}$`).test(sujeto);
}

/**
 * Normaliza una ruta para casarla contra patrones `deny`: barras `/` y variante sin
 * `./` inicial. Con `comoCarpeta`, una carpeta `"vendor"` tambien emite `"vendor/"`
 * para que `listar(vendor/*)` o `buscar(secretos/*)` la bloqueen aunque el modelo no
 * escriba barra final.
 */
function variantesDeRuta(valor: string, comoCarpeta = false): string[] {
  const normal = valor.replace(/\\/g, "/");
  const sinPunto = normal.replace(/^(?:\.\/)+/, "");
  const salida = new Set<string>([normal]);
  if (sinPunto) salida.add(sinPunto);
  if (comoCarpeta) {
    for (const base of [...salida]) {
      if (base !== "." && !base.endsWith("/") && !/[*?[\]]/.test(base)) {
        salida.add(`${base}/`);
      }
    }
  }
  return [...salida];
}

/**
 * Los textos que una regla mira, segun la herramienta.
 *
 * `mover` se mira por los DOS lados: meter algo DENTRO de una carpeta prohibida
 * es tan escritura como escribir ahi. `listar` mira `carpeta` y `patron`; `buscar`,
 * `patron` y `en`; `explorar`, `enfoque` y `pregunta`.
 */
export function sujetosDe(nombre: string, args: Record<string, unknown>): string[] {
  const texto = (clave: string): string | null => {
    const valor = args[clave];
    // Las reglas se escriben con `/`; en Windows las rutas pueden llegar con `\`.
    return typeof valor === "string" && valor ? valor.replace(/\\/g, "/") : null;
  };
  if (nombre === "correr") {
    // La linea entera, y cada comando de ella desde su programa: desde que
    // `correr` es un shell, `correr(npm *)` se saltaba con `cd web && npm test`.
    const linea = texto("comando");
    if (linea === null) return [];
    return [linea, ...(comandosDe(String(args["comando"])) ?? []).map((c) => c.replace(/\\/g, "/"))];
  }
  if (nombre === "listar") {
    const salida = new Set<string>();
    const carpeta = texto("carpeta");
    const patron = texto("patron");
    if (carpeta !== null) {
      for (const v of variantesDeRuta(carpeta, true)) salida.add(v);
    }
    if (patron !== null) {
      for (const v of variantesDeRuta(patron, false)) salida.add(v);
    }
    if (carpeta !== null && patron !== null) {
      const base = carpeta.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "");
      if (base && base !== ".") salida.add(`${base}/${patron.replace(/^(?:\.\/)+/, "")}`);
    }
    return [...salida];
  }
  if (nombre === "buscar") {
    const salida = new Set<string>();
    const patron = texto("patron");
    const en = texto("en");
    if (patron !== null) salida.add(patron);
    if (en !== null) {
      for (const v of variantesDeRuta(en, true)) salida.add(v);
    }
    return [...salida];
  }
  if (nombre === "explorar") {
    const salida = new Set<string>();
    const enfoque = texto("enfoque");
    const pregunta = texto("pregunta");
    if (enfoque !== null) {
      for (const v of variantesDeRuta(enfoque, true)) salida.add(v);
    }
    if (pregunta !== null) salida.add(pregunta);
    return [...salida];
  }
  // [medido, prueba vista en rojo] Sin `destino` en esta lista,
  // `mover(protegido/*)` deja pasar mover un archivo DENTRO de la carpeta
  // prohibida: la regla parecia puesta y no lo estaba.
  const salida = new Set<string>();
  for (const clave of ["ruta", "origen", "destino"]) {
    const valor = texto(clave);
    if (valor !== null) {
      for (const v of variantesDeRuta(valor, false)) salida.add(v);
    }
  }
  for (const clave of ["url", "nombre"]) {
    const valor = texto(clave);
    if (valor !== null) salida.add(valor);
  }
  return [...salida];
}

/** La regla que lo bloquea, tal y como la escribio el usuario, o null. */
export function reglaQueBloquea(
  reglas: Reglas,
  nombre: string,
  args: Record<string, unknown>,
): string | null {
  const sujetos = sujetosDe(nombre, args);
  for (const regla of reglas.deny) {
    const partida = partirRegla(regla);
    if (!partida || partida.herramienta !== nombre) continue;
    // Sin sujeto que mirar, una regla con `*` vale igual: prohibir una
    // herramienta entera tiene que poder decirse.
    if (!sujetos.length) {
      if (casa(partida.patron, "")) return regla;
      continue;
    }
    if (sujetos.some((s) => casa(partida.patron, s))) return regla;
  }
  return null;
}
