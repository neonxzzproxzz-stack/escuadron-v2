#!/usr/bin/env node
/**
 * La orden del piloto, para la terminal:
 *
 *   node dist/piloto/cli.js <tarea>            corre la tarea (gasta del plan de Claude de la persona)
 *   node dist/piloto/cli.js <tarea> --ensayo   prepara el encargo y la orden, y no lanza nada
 *   node dist/piloto/cli.js --lista            las tareas aprobadas (commiteadas en la base)
 *
 * Los valores por defecto son los que decidio el usuario (26-09-2026): Opus 5.5
 * fijo y esfuerzo Extra. Se pueden cambiar, pero el informe dice siempre con
 * que modelo y esfuerzo trabajo.
 *
 * Sale con `process.exitCode`, nunca con `process.exit()`: en Windows, tras una
 * llamada de red, revienta con 127 (`CLAUDE.md`).
 */

import { commitDe, raizDelRepo } from "./git.js";
import { AYUDA, carpetaDelPiloto, leerArgumentos } from "./opciones.js";
import { describirUso, leerInformeDeClaude } from "./informe.js";
import { ErrorDelPiloto, correrPiloto, sondear } from "./piloto.js";
import { listarTareas } from "./tareas.js";

function hora(): string {
  return new Date().toLocaleTimeString("es", { hour12: false });
}

async function principal(): Promise<number> {
  const pedido = leerArgumentos(process.argv.slice(2));
  if ("error" in pedido) {
    console.error(`${pedido.error}\n\n${AYUDA}`);
    return 2;
  }
  if (pedido.ayuda) {
    console.log(AYUDA);
    return 0;
  }
  if (pedido.sonda) {
    console.log(`[${hora()}] sonda: una peticion minima a ${pedido.modelo} con esfuerzo ${pedido.esfuerzo}...`);
    const s = await sondear({ carpetaDatos: carpetaDelPiloto(), modelo: pedido.modelo, esfuerzo: pedido.esfuerzo });
    const r = s.dicho.resultado;
    const informe = leerInformeDeClaude(s.dicho);
    const lineas = [
      `acabo: ${s.como}`,
      `sesion: ${s.dicho.sesion ?? "no la dijo"}; modelo segun la sesion: ${s.dicho.modelo ?? "no lo dijo"}`,
      `resultado: ${r ? `${r.subtipo}${r.esError ? " (ERROR)" : ""}; gasto estimado: ${r.costeUsd ?? "no lo dijo"} USD` : "NINGUNO"}`,
      `informe estructurado: ${"error" in informe ? informe.error : "bien"}`,
      `lineas que el lector no entendio: ${s.dicho.lineasRaras}`,
      `uso del plan: ${describirUso(s.dicho.uso)}`,
    ];
    if (r?.esError && r.texto) lineas.push(`lo que dijo: ${r.texto.slice(0, 600)}`);
    if (s.stderr) lineas.push(`stderr: ${s.stderr}`);
    lineas.push(`el flujo tal cual: ${s.carpeta}`);
    for (const l of lineas) console.log(`  ${l}`);
    const bien = r && !r.esError && !("error" in informe) && s.dicho.modelo !== undefined;
    console.log(bien ? "La sonda funciona: la orden y el flujo son los que espera el piloto." : "La sonda NO funciona: mira arriba antes de lanzar una tarea.");
    return bien ? 0 : 1;
  }
  const repo = await raizDelRepo(pedido.repo ?? process.cwd());
  if (pedido.lista) {
    const tareas = await listarTareas(repo, await commitDe(repo, pedido.base));
    console.log(tareas.length ? tareas.join("\n") : `(ninguna commiteada en ${pedido.base})`);
    return 0;
  }

  // El Ctrl+C corta la corrida entera (se lleva el arbol de Claude y el de la
  // bateria) y aun asi se escribe el informe. Un segundo Ctrl+C no espera a nadie.
  const corte = new AbortController();
  let cortes = 0;
  process.on("SIGINT", () => {
    cortes++;
    if (cortes === 1) {
      console.error(`\n[${hora()}] cortando: se para lo que corre y se escribe el informe (otro Ctrl+C sale ya)`);
      corte.abort();
    } else {
      process.exitCode = 130;
      process.kill(process.pid, "SIGTERM");
    }
  });

  const salida = await correrPiloto({
    repo,
    base: pedido.base,
    tarea: pedido.tarea ?? "",
    carpetaDatos: carpetaDelPiloto(),
    modelo: pedido.modelo,
    esfuerzo: pedido.esfuerzo,
    presupuestoUsd: pedido.presupuesto,
    topeSemana: pedido.topeSemana / 100,
    topeCincoHoras: pedido.topeCincoHoras / 100,
    plazoMin: pedido.minutos,
    ensayo: pedido.ensayo,
    senal: corte.signal,
    aviso: (linea) => console.log(`[${hora()}] ${linea}`),
  });
  if (!salida.juicio) return 0;
  for (const m of salida.juicio.motivos) console.log(`  no pasa: ${m}`);
  for (const r of salida.juicio.revisar) console.log(`  mirar:   ${r}`);
  return salida.juicio.veredicto === "PASA" || salida.juicio.veredicto === "REVISAR" ? 0 : 1;
}

principal().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (error: unknown) => {
    console.error(error instanceof ErrorDelPiloto ? error.message : error);
    process.exitCode = error instanceof ErrorDelPiloto ? 2 : 1;
  },
);
