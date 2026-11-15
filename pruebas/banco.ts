/**
 * El arnes de pruebas. Se monta ANTES que el bucle, no despues.
 *
 * Es lo que permite probar el agente entero sin gastar una sola llamada al
 * API. En el v1 esto llego tarde y se pago: cada comprobacion del bucle
 * costaba minutos de espera y dinero, asi que se comprobaba poco.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { Caja } from "../src/caja.js";
import type { OpcionesDeCaja } from "../src/caja.js";
import { Conversacion } from "../src/bucle.js";
import type { Pedir, Respuesta } from "../src/bucle.js";
import type { Evento } from "../src/eventos.js";
import type { LlamadaDeHerramienta, Mensaje } from "../src/historial.js";

/**
 * Los eventos de un tipo, ya estrechados.
 *
 * Existe porque `eventos.find(e => e.tipo === "resultado")` NO estrecha la
 * union: devuelve `Evento` y el compilador se niega a dejarte tocar `.texto`.
 * Eso es el contrato tipado haciendo su trabajo, y esta es la forma corta de
 * darle la razon en vez de silenciarlo con un `as`.
 */
export function deTipo<T extends Evento["tipo"]>(
  eventos: Evento[],
  tipo: T,
): Array<Extract<Evento, { tipo: T }>> {
  return eventos.filter((e): e is Extract<Evento, { tipo: T }> => e.tipo === tipo);
}

/** Una llamada a herramienta como la mandaria el modelo. */
export function llamada(nombre: string, args: unknown = {}, id?: string): LlamadaDeHerramienta {
  return {
    id: id ?? `call_${nombre}_${Math.random().toString(36).slice(2, 8)}`,
    type: "function",
    function: { name: nombre, arguments: JSON.stringify(args) },
  };
}

/** Una respuesta del modelo: texto suelto, herramientas, o las dos cosas. */
export function contesta(texto = "", llamadas: LlamadaDeHerramienta[] = []): Respuesta {
  return { texto, llamadas };
}

/**
 * Devuelve el guion, en orden, y guarda lo que se le mando cada vez.
 *
 * Lo segundo importa tanto como lo primero: casi todas las propiedades del
 * prompt y del historial se comprueban mirando `vistos`, no la salida.
 */
export class ModeloDeMentira {
  readonly vistos: Mensaje[][] = [];
  private readonly guion: Respuesta[];

  constructor(...respuestas: Respuesta[]) {
    this.guion = [...respuestas];
  }

  get llamadas(): number {
    return this.vistos.length;
  }

  /** El ultimo prompt de sistema que vio el modelo. */
  get sistema(): string {
    const ultimo = this.vistos.at(-1);
    return ultimo?.[0]?.role === "system" ? ultimo[0].content : "";
  }

  readonly pedir: Pedir = async (mensajes) => {
    // Copia profunda: si se guardara la referencia, el bucle seguiria mutando
    // lo que la prueba cree que vio en ese momento.
    this.vistos.push(JSON.parse(JSON.stringify(mensajes)) as Mensaje[]);
    const siguiente = this.guion.shift();
    if (!siguiente) throw new Error("el bucle pidio mas vueltas de las previstas");
    return siguiente;
  };
}

/**
 * Una conversacion sobre una carpeta de usar y tirar, sin API y sin dejar nada.
 *
 * Se cierra con `cerrar()` en un `finally`. Nada de `using`: pediria
 * `Symbol.dispose` en la libreria de TypeScript y no vale la pena la
 * configuracion extra por ahorrar dos lineas en las pruebas.
 */
export class Banco {
  readonly carpeta: string;
  /** Donde guarda la caja la salida que no cabe: fuera de la carpeta, y fuera de los datos de la app. */
  readonly salidas: string;
  readonly caja: Caja;
  readonly eventos: Evento[] = [];

  constructor() {
    this.carpeta = mkdtempSync(path.join(tmpdir(), "escuadron-"));
    this.salidas = mkdtempSync(path.join(tmpdir(), "escuadron-salidas-"));
    this.caja = new Caja(this.carpeta, { salidas: { carpeta: this.salidas } });
  }

  conversacion(modelo: ModeloDeMentira): Conversacion {
    return new Conversacion(this.caja, modelo.pedir, "(de mentira)");
  }

  async turno(texto: string, modelo: ModeloDeMentira, maxPasos = 8): Promise<string | null> {
    return this.conversacion(modelo).turno(texto, {
      maxPasos,
      alEvento: (evento) => this.eventos.push(evento),
    });
  }

  tipos(): string[] {
    return this.eventos.map((e) => e.tipo);
  }

  cerrar(): void {
    rmSync(this.carpeta, { recursive: true, force: true });
    rmSync(this.salidas, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Una caja sola, con un canario FUERA de ella.
 *
 * Si el canario aparece tocado, la contencion no contiene.
 */
export class CajaDePrueba {
  readonly base: string;
  /** Donde guarda la caja la salida que no cabe: al lado de la carpeta de trabajo, no dentro. */
  readonly salidas: string;
  readonly caja: Caja;

  /** `opciones`, las de la caja salvo donde guarda las salidas, que es siempre al lado. */
  constructor(opciones: Omit<OpcionesDeCaja, "salidas"> = {}) {
    this.base = mkdtempSync(path.join(tmpdir(), "escuadron-caja-"));
    this.salidas = path.join(this.base, "salidas");
    this.caja = new Caja(path.join(this.base, "trabajo"), { ...opciones, salidas: { carpeta: this.salidas } });
  }

  get canario(): string {
    return path.join(this.base, "fuera.txt");
  }

  cerrar(): void {
    // `maxRetries`, como las otras suites: en Windows un hijo que acaba de morir
    // puede tener la carpeta tomada unos milisegundos (EPERM) [medido, CI run 67].
    rmSync(this.base, { recursive: true, force: true, maxRetries: 3 });
  }
}

/**
 * Un programa de mentira en `carpeta`, con la forma que tiene en cada sistema: fuera
 * de Windows, un guion de node con su `#!` y modo 0o755; en Windows, un `.cmd` con su
 * paquete al lado (`node_modules/falso-x`, como `npm.cmd`), que es como la caja
 * encuentra el `.js` que lanzar sin shell. Para probar `docker` sin tener `docker`.
 */
export function programaDeMentira(carpeta: string, nombre: string, codigo: string): void {
  mkdirSync(carpeta, { recursive: true });
  if (process.platform !== "win32") {
    writeFileSync(path.join(carpeta, nombre), `#!/usr/bin/env node\n${codigo}\n`, { encoding: "utf8", mode: 0o755 });
    return;
  }
  const paquete = path.join(carpeta, "node_modules", `falso-${nombre}`);
  mkdirSync(paquete, { recursive: true });
  writeFileSync(path.join(paquete, "package.json"),
    JSON.stringify({ name: `falso-${nombre}`, bin: { [nombre]: "./corre.js" } }), "utf8");
  writeFileSync(path.join(paquete, "corre.js"), `${codigo}\n`, "utf8");
  writeFileSync(path.join(carpeta, `${nombre}.cmd`), "@ECHO off\r\n", "utf8");
}

/**
 * Una carpeta de programas de mentira DELANTE del PATH, fuera de la de trabajo (el
 * agente no la ve). `quitar` deja el PATH como estaba.
 */
export class PathDePrueba {
  readonly carpeta = mkdtempSync(path.join(tmpdir(), "escuadron-path-"));
  private readonly antes = process.env["PATH"];

  constructor() {
    process.env["PATH"] = [this.carpeta, this.antes].filter(Boolean).join(path.delimiter);
  }

  poner(nombre: string, codigo: string): void {
    programaDeMentira(this.carpeta, nombre, codigo);
  }

  quitar(): void {
    process.env["PATH"] = this.antes;
    rmSync(this.carpeta, { recursive: true, force: true, maxRetries: 3 });
  }
}
