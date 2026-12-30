/**
 * Las pruebas no tocan los datos de la app de esta maquina.
 *
 * Hilos, puntos y comandos viven en `LOCALAPPDATA` (o `XDG_DATA_HOME`), y lo
 * que no dice donde escribir escribe ahi. [medido, 24-09-2026] Dos sesiones de
 * `servidor.test.ts` sin `guardar` dejaban 3 hilos "hola" por bateria en la
 * carpeta de hilos del usuario: 51 de sus 56 archivos, y sus carpetas
 * temporales, ya borradas, en el menu de carpetas recientes de la ventana. Lo
 * sujeta `pruebas/aislar.ts`; esto comprueba que esta puesto.
 */

import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { carpetaDeComandos } from "../src/comandos.js";
import { carpetaDeHilos } from "../src/hilos.js";
import { carpetaDeMemoria } from "../src/memoria.js";
import { carpetaDeAlmacenes } from "../src/puntos.js";
import { carpetaDeSalidas } from "../src/salidas.js";
import { rutaDelRecuerdo } from "../src/recuerdo.js";
import { rutaDelRegistro } from "../src/registro.js";
import { carpetaDeSkills } from "../src/skills.js";

describe("las pruebas no tocan los datos de la app", () => {
  const deUsarYTirar = path.join(tmpdir(), "escuadron-datos-");

  it("hilos, puntos, comandos, memoria, skills, salidas, el registro y el recuerdo caen en una carpeta de usar y tirar", () => {
    for (const carpeta of [
      carpetaDeHilos(),
      carpetaDeAlmacenes(),
      carpetaDeComandos(),
      carpetaDeMemoria(),
      carpetaDeSkills(),
      carpetaDeSalidas(),
      rutaDelRegistro(),
      rutaDelRecuerdo(),
    ]) {
      expect(carpeta.startsWith(deUsarYTirar), carpeta).toBe(true);
    }
  });

  it("tambien la variable del otro sistema", () => {
    // En Windows solo se lee `LOCALAPPDATA`: sin esto, olvidar `XDG_DATA_HOME`
    // solo se veria en rojo en el CI de Linux.
    for (const variable of ["LOCALAPPDATA", "XDG_DATA_HOME"]) {
      expect(process.env[variable]?.startsWith(deUsarYTirar), variable).toBe(true);
    }
  });
});
