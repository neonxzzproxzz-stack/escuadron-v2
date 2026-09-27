/**
 * Los argumentos del piloto y donde guarda sus corridas. Aparte de `cli.ts`
 * para poder probarlos: importar `cli.ts` arranca el piloto.
 */

import { homedir } from "node:os";
import path from "node:path";

import type { Configuracion } from "./claude.js";

export const ESFUERZOS = ["low", "medium", "high", "xhigh", "max"] as const;

export const AYUDA = `piloto: le pasa una tarea aprobada a Claude Code en una rama aparte, y la juzga.

  node dist/piloto/cli.js <tarea> [opciones]
  node dist/piloto/cli.js --lista
  node dist/piloto/cli.js --sonda     una peticion minima con la misma orden: comprueba la sesion y
                                      la forma del flujo antes de gastar una hora (gasta un mensaje)

  --ensayo            prepara el encargo y la orden en su carpeta, y no lanza nada
  --modelo <m>        por defecto claude-opus-5-5
  --esfuerzo <e>      low | medium | high | xhigh | max (por defecto xhigh, «Extra»)
  --minutos <n>       plazo de Claude (por defecto 90)
  --presupuesto <usd> tope de gasto estimado de la corrida (por defecto 20)
  --tope-semana <pct> corta a Claude si el uso semanal del plan llega aqui (por defecto 92)
  --tope-5h <pct>     lo mismo con la ventana de 5 h, la que aprieta (por defecto 80)
  --base <rama>       de donde sale la rama, y de donde se leen las tareas (por defecto master)
  --repo <carpeta>    el repo (por defecto, el de la carpeta actual)

Nunca fusiona ni sube nada. El informe queda en la carpeta de datos del piloto.`;

/** Donde viven las corridas: al lado de los hilos y los puntos, fuera del repo. */
export function carpetaDelPiloto(): string {
  if (process.platform === "win32" && process.env["LOCALAPPDATA"]) {
    return path.join(process.env["LOCALAPPDATA"], "escuadron", "piloto");
  }
  const datos = process.env["XDG_DATA_HOME"] || path.join(homedir(), ".local", "share");
  return path.join(datos, "escuadron", "piloto");
}

export interface Pedido {
  tarea?: string;
  lista: boolean;
  sonda: boolean;
  ensayo: boolean;
  ayuda: boolean;
  modelo: string;
  esfuerzo: Configuracion["esfuerzo"];
  minutos: number;
  presupuesto: number;
  /** Porcentaje, de 1 a 100. */
  topeSemana: number;
  /**
   * Porcentaje, de 1 a 100. Al 80 por defecto (usuario, 27-09-2026): una tarea
   * gasta ~18 puntos de esta ventana [medido, 27-09, dos tareas], y lo que
   * queda es lo que la persona tiene para usar Claude hasta que se reinicie.
   */
  topeCincoHoras: number;
  base: string;
  repo?: string;
}

/** Estricto: una opcion que no existe es un error, no se ignora (podia ser una errata de `--ensayo`). */
export function leerArgumentos(args: string[]): Pedido | { error: string } {
  const p: Pedido = {
    lista: false, sonda: false, ensayo: false, ayuda: false,
    modelo: "claude-opus-5-5", esfuerzo: "xhigh", minutos: 90, presupuesto: 20, topeSemana: 92, topeCincoHoras: 80,
    base: "master",
  };
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    const valor = (): string | undefined => {
      const v = args[i + 1];
      if (v === undefined || v.startsWith("--")) return undefined;
      i++;
      return v;
    };
    const numero = (nombre: string, min: number, max: number): number | { error: string } => {
      const v = Number(valor());
      return Number.isFinite(v) && v >= min && v <= max ? v : { error: `${nombre} va de ${min} a ${max}` };
    };
    switch (a) {
      case "--lista": p.lista = true; break;
      case "--sonda": p.sonda = true; break;
      case "--ensayo": p.ensayo = true; break;
      case "--ayuda": case "-h": case "--help": p.ayuda = true; break;
      case "--modelo": {
        const v = valor();
        if (!v) return { error: "--modelo necesita un nombre" };
        p.modelo = v;
        break;
      }
      case "--esfuerzo": {
        const v = valor();
        if (!ESFUERZOS.includes(v as Configuracion["esfuerzo"])) return { error: `--esfuerzo es uno de: ${ESFUERZOS.join(", ")}` };
        p.esfuerzo = v as Configuracion["esfuerzo"];
        break;
      }
      case "--minutos": {
        const v = numero("--minutos", 1, 600);
        if (typeof v !== "number") return v;
        p.minutos = v;
        break;
      }
      case "--tope-semana": {
        const v = numero("--tope-semana", 1, 100);
        if (typeof v !== "number") return v;
        p.topeSemana = v;
        break;
      }
      case "--tope-5h": {
        const v = numero("--tope-5h", 1, 100);
        if (typeof v !== "number") return v;
        p.topeCincoHoras = v;
        break;
      }
      case "--presupuesto": {
        const v = numero("--presupuesto", 0.01, 500);
        if (typeof v !== "number") return v;
        p.presupuesto = v;
        break;
      }
      case "--base": {
        const v = valor();
        if (!v) return { error: "--base necesita una rama" };
        p.base = v;
        break;
      }
      case "--repo": {
        const v = valor();
        if (!v) return { error: "--repo necesita una carpeta" };
        p.repo = v;
        break;
      }
      default:
        if (a.startsWith("-")) return { error: `no conozco la opcion ${a}` };
        if (p.tarea) return { error: `una tarea por corrida: sobra «${a}»` };
        p.tarea = a;
    }
  }
  if (p.sonda && p.tarea) return { error: "la sonda no lleva tarea" };
  if (!p.ayuda && !p.lista && !p.sonda && !p.tarea) return { error: "falta la tarea (mira las que hay con --lista)" };
  return p;
}
