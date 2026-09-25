/**
 * El selector de modelo de la ventana y los modelos que la cuenta no puede usar.
 *
 * [medido, 24 y 25-09-2026, NVIDIA] `/models` da 82 modelos y no dice cuales
 * puede usar la cuenta. Elegir uno que no, `meta/codellama-70b` o
 * `moonshotai/kimi-k2.6`, se veia en el PRIMER mensaje: el turno acababa en
 * `Error: 404 {"status":404,"title":"Not Found","detail":"Function '...': Not
 * found for account '...'"}`, y el modelo seguia en la lista.
 *
 * Va aparte de `servidor.test.ts` solo por el arnes, que es el minimo para
 * `/api/modelo` y `/api/modelos`. Sin red y sin gastar API: la comprobacion se
 * inyecta.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Conversacion } from "../src/bucle.js";
import { arrancarServidor } from "../src/servidor.js";
import type { Servidor } from "../src/servidor.js";
import { Sesion } from "../src/sesion.js";
import { Banco, ModeloDeMentira, contesta } from "./banco.js";

const TOKEN = "token-de-prueba-0123456789";

let banco: Banco;
let base: string;
let servidor: Servidor | undefined;
/** Los modelos que se comprobaron, en orden. */
let comprobados: string[];

beforeEach(() => {
  banco = new Banco();
  base = mkdtempSync(path.join(tmpdir(), "escuadron-selector-"));
  mkdirSync(path.join(base, "ventana"));
  writeFileSync(path.join(base, "ventana", "index.html"), "<!doctype html><title>escuadron</title>");
  comprobados = [];
});

afterEach(async () => {
  await servidor?.cerrar();
  servidor = undefined;
  banco.cerrar();
  rmSync(base, { recursive: true, force: true });
});

async function arrancar(puede: (modelo: string) => boolean | null): Promise<void> {
  servidor = await arrancarServidor({
    carpetaVentana: path.join(base, "ventana"),
    carpeta: banco.carpeta,
    modelo: "a",
    soloPlan: false,
    token: TOKEN,
    carpetaDeHilos: path.join(base, "hilos"),
    modelos: async () => ["a", "b", "vetado"],
    pedirPara: () => new ModeloDeMentira(contesta("hola")).pedir,
    comprobarModelo: async (modelo) => {
      comprobados.push(modelo);
      return puede(modelo);
    },
    crearSesion: (alEvento, elegido) =>
      new Sesion(new Conversacion(banco.caja, new ModeloDeMentira().pedir, elegido), {
        carpeta: banco.carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: () => {},
      }),
  });
}

function api(metodo: "GET" | "POST", ruta: string, cuerpo?: unknown): Promise<{ estado: number; datos: Record<string, unknown> }> {
  return new Promise((listo, fallo) => {
    const peticion = request(
      {
        host: "127.0.0.1",
        port: servidor!.puerto,
        method: metodo,
        path: ruta,
        headers: { "x-escuadron-token": TOKEN, "content-type": "application/json" },
      },
      (res) => {
        let texto = "";
        res.setEncoding("utf8");
        res.on("data", (trozo: string) => (texto += trozo));
        res.on("end", () => listo({ estado: res.statusCode ?? 0, datos: JSON.parse(texto) as Record<string, unknown> }));
      },
    );
    peticion.on("error", fallo);
    if (cuerpo !== undefined) peticion.write(JSON.stringify(cuerpo));
    peticion.end();
  });
}

/**
 * Lo que recibe una ventana al conectarse (el saludo y lo pasado), hasta que
 * `basta` diga que ya o pase el plazo. Luego se desconecta.
 */
function eventos(basta: (vistos: Record<string, unknown>[]) => boolean, plazo = 2_000): Promise<Record<string, unknown>[]> {
  return new Promise((listo, fallo) => {
    const vistos: Record<string, unknown>[] = [];
    let resto = "";
    const peticion = request(
      { host: "127.0.0.1", port: servidor!.puerto, method: "GET", path: "/api/eventos", headers: { "x-escuadron-token": TOKEN } },
      (res) => {
        res.setEncoding("utf8");
        res.on("data", (trozo: string) => {
          resto += trozo;
          const lineas = resto.split("\n");
          resto = lineas.pop() ?? "";
          for (const linea of lineas) if (linea.trim()) vistos.push(JSON.parse(linea) as Record<string, unknown>);
          if (basta(vistos)) acabar();
        });
      },
    );
    const reloj = setTimeout(() => acabar(), plazo);
    function acabar(): void {
      clearTimeout(reloj);
      peticion.destroy();
      listo(vistos);
    }
    peticion.on("error", (error) => (peticion.destroyed ? undefined : fallo(error)));
    peticion.end();
  });
}

const hayAviso = (vistos: Record<string, unknown>[]): boolean => vistos.some((e) => e["tipo"] === "aviso");

describe("el modelo con el que arranca la app", () => {
  // [usuario, 25-09-2026] El de arrancar no se comprobaba: si la cuenta no podia
  // usarlo, se veia en el primer mensaje, con el 404 del proveedor en crudo.
  it("se comprueba al abrir: si la cuenta no puede usarlo, se dice y se pide elegir otro", async () => {
    await arrancar((modelo) => modelo !== "a");

    const vistos = await eventos(hayAviso);
    const aviso = vistos.find((e) => e["tipo"] === "aviso");
    expect(comprobados).toEqual(["a"]);
    expect(String(aviso?.["texto"])).toMatch(/no puede usar a\b/);
    expect(String(aviso?.["texto"])).toContain("elige otro");

    // Una conversacion nueva borra lo pintado: sigue siendo ese modelo, y se repite.
    expect((await api("POST", "/api/nueva")).estado).toBe(200);
    expect(hayAviso(await eventos(hayAviso))).toBe(true);

    // Se cambia a otro, y el de arrancar sale de la lista como cualquier vetado.
    expect((await api("POST", "/api/modelo", { modelo: "b" })).estado).toBe(200);
    expect((await api("GET", "/api/modelos")).datos["modelos"]).toEqual(["b", "vetado"]);
  });

  it("si vale, o no se sabe, no se dice nada", async () => {
    await arrancar(() => null);
    const vistos = await eventos(hayAviso, 500);
    expect(comprobados).toEqual(["a"]);
    expect(hayAviso(vistos)).toBe(false);
  });
});

describe("el selector y los modelos que la cuenta no puede usar", () => {
  it("uno que la cuenta no puede usar no se elige: se dice por que y sale de la lista", async () => {
    await arrancar((modelo) => modelo !== "vetado");

    const elegido = await api("POST", "/api/modelo", { modelo: "vetado" });
    expect(elegido.estado).toBe(400);
    expect(String(elegido.datos["motivo"])).toMatch(/no puede usar vetado/);
    expect(String(elegido.datos["motivo"])).toContain("404");

    const lista = await api("GET", "/api/modelos");
    expect(lista.datos["actual"]).toBe("a");
    expect(lista.datos["modelos"]).toEqual(["a", "b"]);

    // Y los demas se siguen eligiendo.
    expect((await api("POST", "/api/modelo", { modelo: "b" })).estado).toBe(200);
  });

  it("si no se sabe (el proveedor no contesta, o da otro error), se cambia igual", async () => {
    await arrancar(() => null);
    const elegido = await api("POST", "/api/modelo", { modelo: "b" });
    expect(elegido.estado).toBe(200);
    expect(elegido.datos["modelo"]).toBe("b");
  });

  it("no se comprueba el de ahora, ni se vuelve a preguntar por uno ya descartado", async () => {
    await arrancar((modelo) => modelo !== "vetado");
    await api("POST", "/api/modelo", { modelo: "a" });
    await api("POST", "/api/modelo", { modelo: "vetado" });
    const otraVez = await api("POST", "/api/modelo", { modelo: "vetado" });

    expect(otraVez.estado).toBe(400);
    // "a" una vez, al arrancar (ver "el modelo con el que arranca la app"); al
    // elegirlo siendo el de ahora, no.
    expect(comprobados).toEqual(["a", "vetado"]);
  });
});
