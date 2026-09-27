/**
 * Que Windows no se suspenda mientras el piloto trabaja, y que lo suelte al acabar.
 *
 * [medido el 14-09-2026, `CLAUDE.md`] Una corrida del banco con el equipo
 * suspendiendose duro 57 horas y 10 de 15 murieron con `Connection error.`. Y
 * este equipo se duerme a los 15 minutos sin tocarlo: una tarea de una hora
 * moriria a la cuarta parte.
 *
 * No se cambia la configuracion de energia. Se pide lo mismo que pide un
 * reproductor de video: `SetThreadExecutionState(ES_CONTINUOUS |
 * ES_SYSTEM_REQUIRED)`, que vale MIENTRAS vive el hilo que lo pidio. Por eso
 * va en un PowerShell aparte que se queda leyendo su entrada: cuando el piloto
 * la cierra —o muere, y el sistema la cierra por el— PowerShell acaba, y con el
 * la peticion. No hay forma de dejarla puesta por olvido. La pantalla si se
 * puede apagar: no pide `ES_DISPLAY_REQUIRED`.
 *
 * Nada de fuera entra en el guion: es fijo, y va en `-EncodedCommand`.
 */

import { spawn, type ChildProcess } from "node:child_process";

import { entornoSinClaves, matarArbol } from "../caja.js";

const GUION = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -Namespace Escuadron -Name Energia -MemberDefinition '[DllImport(\"kernel32.dll\")] public static extern uint SetThreadExecutionState(uint esFlags);'",
  // ES_CONTINUOUS (0x80000000) | ES_SYSTEM_REQUIRED (0x1). Devuelve el estado de antes, o 0 si fallo.
  "$antes = [Escuadron.Energia]::SetThreadExecutionState([uint32]2147483649)",
  "if ($antes -eq 0) { [Console]::Out.WriteLine('fallo'); exit 1 }",
  "[Console]::Out.WriteLine('despierto')",
  // Bloquea hasta que el piloto cierre la entrada (o muera).
  "[void][Console]::In.ReadToEnd()",
].join("\n");

export interface Despierto {
  /** Si Windows acepto la peticion. `false` en otro sistema o si fallo: el informe lo dice. */
  puesto: boolean;
  /** Por que no, si no. */
  motivo?: string;
  soltar(): Promise<void>;
}

/** Pide que no se suspenda. Espera a que PowerShell confirme (unos 2 s, por el `Add-Type`). */
export function mantenerDespierto(plazoMs = 30_000): Promise<Despierto> {
  if (process.platform !== "win32") {
    return Promise.resolve({ puesto: false, motivo: "solo esta hecho para Windows", soltar: async () => {} });
  }
  return new Promise((listo) => {
    let hijo: ChildProcess;
    try {
      hijo = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(GUION, "utf16le").toString("base64")],
        { env: entornoSinClaves(), stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
      );
    } catch (error) {
      listo({ puesto: false, motivo: (error as Error).message, soltar: async () => {} });
      return;
    }
    let respondido = false;
    let errores = "";
    const cerrado = new Promise<void>((r) => hijo.once("close", () => r()));
    const soltar = async (): Promise<void> => {
      hijo.stdin?.end();
      const reloj = setTimeout(() => matarArbol(hijo), 5_000);
      await cerrado;
      clearTimeout(reloj);
    };
    const responder = (d: Despierto): void => {
      if (respondido) return;
      respondido = true;
      clearTimeout(reloj);
      listo(d);
    };
    const reloj = setTimeout(() => {
      responder({ puesto: false, motivo: `PowerShell no contesto en ${plazoMs / 1000} s`, soltar });
    }, plazoMs);
    hijo.stdin?.on("error", () => {});
    hijo.stderr?.setEncoding("utf8").on("data", (t: string) => (errores += t));
    hijo.stdout?.setEncoding("utf8").on("data", (t: string) => {
      if (t.includes("despierto")) responder({ puesto: true, soltar });
      else if (t.includes("fallo")) responder({ puesto: false, motivo: "SetThreadExecutionState devolvio 0", soltar });
    });
    hijo.on("error", (error) => responder({ puesto: false, motivo: error.message, soltar: async () => {} }));
    hijo.on("close", (codigo) => {
      responder({ puesto: false, motivo: `PowerShell acabo antes de tiempo (codigo ${codigo}): ${errores.trim().slice(0, 300)}`, soltar: async () => {} });
    });
  });
}
