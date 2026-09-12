#!/usr/bin/env node
/**
 * La cara de terminal. Traduce eventos a lineas; no decide nada.
 *
 *   npx escuadron "arregla el bug de bot.js, falla al leer un JSON vacio"
 *   npx escuadron "escribe un script que renombre fotos por fecha" --dir trabajo
 *
 * Que esto sea tan corto es la prueba de que el motor esta bien: toda la
 * logica vive en `bucle.ts` y aqui solo se pinta. La interfaz web sera otro
 * archivo igual de corto, escuchando los mismos eventos.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

import { Caja } from "./caja.js";
import { Conversacion, MAX_PASOS } from "./bucle.js";
import { crearPedir } from "./modelo.js";
import type { Evento } from "./eventos.js";

const COLOR = process.stdout.isTTY && !process.env["NO_COLOR"];
const gris = (t: string) => (COLOR ? `\x1b[90m${t}\x1b[0m` : t);
const verde = (t: string) => (COLOR ? `\x1b[32m${t}\x1b[0m` : t);
const rojo = (t: string) => (COLOR ? `\x1b[31m${t}\x1b[0m` : t);
const negrita = (t: string) => (COLOR ? `\x1b[1m${t}\x1b[0m` : t);

const MARCAS = { pendiente: "○", haciendo: "◐", hecho: "●" } as const;

/** Cuanto de un resultado se ensena en la terminal. El modelo ve mas. */
const TOPE_EN_PANTALLA = 400;

let enTexto = false;

export function pintarEnTerminal(evento: Evento): void {
  // El texto sale por `trozo` segun se genera; cualquier otro evento cierra el
  // parrafo para que no se peguen dos cosas en la misma linea.
  if (evento.tipo !== "trozo" && enTexto) {
    process.stdout.write("\n");
    enTexto = false;
  }

  switch (evento.tipo) {
    case "inicio":
      console.log(negrita(`\n  ${evento.modelo}`) + gris(`  ·  ${evento.carpeta}  ·  ${evento.pasos} pasos`));
      console.log(gris(`  puede correr: ${evento.permitidos.join(", ")}\n`));
      break;
    case "paso":
      console.log(gris(`\n  ── paso ${evento.n}/${evento.de} ──`));
      break;
    case "plan":
      for (const p of evento.pasos) console.log(`   ${MARCAS[p.estado]} ${p.texto}`);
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
      const recortado =
        evento.texto.length > TOPE_EN_PANTALLA
          ? evento.texto.slice(0, TOPE_EN_PANTALLA) + gris(" …")
          : evento.texto;
      const sangrado = recortado.split("\n").map((l) => `     ${l}`).join("\n");
      console.log(evento.fallo ? rojo(sangrado) : gris(sangrado));
      break;
    }
    case "aviso":
      console.log(gris(`   ! ${evento.texto}`));
      break;
    case "charla":
      break; // el texto ya salio
    case "fin":
      console.log(verde(`\n  ✓ ${evento.resumen}`));
      if (evento.tocados.length) console.log(gris(`    tocados: ${evento.tocados.join(", ")}`));
      console.log(gris(`    ${evento.pasosUsados} pasos\n`));
      break;
    case "error":
      console.log(rojo(`\n  ✗ ${evento.texto}`));
      if (evento.tocados?.length) console.log(gris(`    tocados: ${evento.tocados.join(", ")}`));
      console.log("");
      break;
  }
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      dir: { type: "string", default: "trabajo" },
      pasos: { type: "string" },
      modelo: { type: "string" },
      "base-url": { type: "string" },
      ayuda: { type: "boolean", short: "h" },
    },
  });

  const tarea = positionals.join(" ").trim();
  if (values.ayuda || !tarea) {
    console.log(
      `\n  escuadron "lo que quieres que haga" [--dir carpeta] [--pasos 24] [--modelo id]\n\n` +
      `  El modelo pide herramientas y esta maquina las ejecuta, dentro de --dir\n` +
      `  y solo ahi. La clave sale de OPENAI_API_KEY (o de un .env al lado).\n`,
    );
    return values.ayuda ? 0 : 2;
  }

  // Node trae lector de .env desde la 20.6: una dependencia menos, y en un
  // agente que ejecuta codigo ajeno cada dependencia cuenta.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const apiKey = process.env["OPENAI_API_KEY"];
  if (!apiKey) {
    console.error(rojo("\n  Falta OPENAI_API_KEY. Ponla en el entorno o en un .env al lado.\n"));
    return 1;
  }

  const caja = new Caja(path.resolve(values.dir ?? "trabajo"));
  const modelo = values.modelo ?? process.env["ESCUADRON_MODELO"] ?? "gpt-4o-mini";
  const pedir = crearPedir({
    apiKey,
    modelo,
    ...(values["base-url"] ?? process.env["OPENAI_BASE_URL"]
      ? { baseURL: values["base-url"] ?? process.env["OPENAI_BASE_URL"]! }
      : {}),
  });

  const conversacion = new Conversacion(caja, pedir, modelo);
  const resumen = await conversacion.turno(tarea, {
    maxPasos: values.pasos ? Number(values.pasos) : MAX_PASOS,
    alEvento: pintarEnTerminal,
  });

  // El codigo de salida dice si cerro, no si "fue bien": un turno que se agota
  // sin `terminar` dejo trabajo a medias y quien lo llame tiene que saberlo.
  return resumen === null ? 1 : 0;
}

main().then(
  (codigo) => process.exit(codigo),
  (error: unknown) => {
    console.error(rojo(`\n  ✗ ${(error as Error).stack ?? String(error)}\n`));
    process.exit(1);
  },
);
