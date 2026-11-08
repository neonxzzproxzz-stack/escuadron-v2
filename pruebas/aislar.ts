/**
 * Antes de cada archivo de pruebas: los datos de la app, a una carpeta de usar
 * y tirar. El porque, en `pruebas/aislamiento.test.ts`, que comprueba que esto
 * esta puesto.
 *
 * Se cambia la variable y no cada llamada: `carpetaDeHilos` y sus hermanas la
 * leen al llamarlas, asi que esto cubre tambien lo que una prueba arranca sin
 * saberlo (el servidor, la sesion, un `correr` que hereda el entorno). Las dos
 * variables, porque en Windows manda `LOCALAPPDATA` y fuera, `XDG_DATA_HOME`.
 *
 * Caer aqui tampoco vale: cada prueba dice donde escribe, y la que no lo dice
 * se pone en rojo aunque ya no ensucie nada. Asi el olvido se ve en la prueba
 * que lo tiene, no en la carpeta de nadie. Solo se mira `escuadron`: npm
 * tambien escribe aqui su cache cuando la caja lo lanza.
 */

import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach } from "vitest";

const datos = mkdtempSync(path.join(tmpdir(), "escuadron-datos-"));
process.env["LOCALAPPDATA"] = datos;
process.env["XDG_DATA_HOME"] = datos;
const deLaApp = path.join(datos, "escuadron");

// Registrado antes que los del archivo: con los ganchos en pila, corre despues
// de ellos, cuando el servidor ya cerro y el hilo del ultimo turno ya se guardo.
afterEach(() => {
  if (!existsSync(deLaApp)) return;
  const dejado = readdirSync(deLaApp, { recursive: true });
  rmSync(deLaApp, { recursive: true, force: true });
  throw new Error(
    `Esta prueba escribio en la carpeta de datos de la app, que fuera de las pruebas es la del usuario: ${dejado.join(", ")}. ` +
      "Dile donde escribir: `guardar` o `carpetaDeHilos` los hilos, `almacenes` los puntos, `carpetaDeComandos` los comandos, " +
      "`salidas` de la caja (`new Caja(raiz, { salidas: { carpeta } })`) lo que imprime un comando que no cabe.",
  );
});

afterAll(() => rmSync(datos, { recursive: true, force: true }));
