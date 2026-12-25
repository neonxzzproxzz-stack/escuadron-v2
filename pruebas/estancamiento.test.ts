/**
 * El detector de estancamiento en 2 fases (`src/estancamiento.ts`):
 * - Fase 1 (max. 2 avisos/turno): avisa y da una instruccion concreta al modelo.
 * - Fase 2 (persiste 2 pasos tras el aviso o 3.a deteccion): para el turno limpio.
 *
 * Se prueban los 3 patrones (repeticion exacta, fallos repetidos sobre el mismo
 * objetivo con ruido de tiempos/fechas, ping-pong alternante) y las guardianas
 * contra falsos positivos (ciclo editar -> correr y paginacion de leer_archivo).
 */

import { describe, expect, it } from "vitest";

import { DetectorDeEstancamiento, estancamientoApagado } from "../src/estancamiento.js";
import type { LlamadaRegistrada } from "../src/estancamiento.js";

const llamada = (parcial: Partial<LlamadaRegistrada> & Pick<LlamadaRegistrada, "nombre">): LlamadaRegistrada => ({
  args: "{}",
  pista: "",
  fallo: false,
  salida: "ok",
  mutacionExitosa: false,
  ...parcial,
});

describe("DetectorDeEstancamiento", () => {
  it("repeticion exacta 3x -> aviso -> si cambia sigue bien", () => {
    const det = new DetectorDeEstancamiento();
    const leer = llamada({
      nombre: "leer_archivo",
      args: '{"ruta":"src/app.ts","desde":1,"hasta":100}',
      pista: "src/app.ts",
      salida: "    1|const x = 1;",
    });

    expect(det.registrarPaso([leer]).accion).toBe("seguir");
    expect(det.registrarPaso([leer]).accion).toBe("seguir");
    const tercera = det.registrarPaso([leer]);
    expect(tercera.accion).toBe("avisar");
    if (tercera.accion === "avisar") {
      expect(tercera.patron).toBe("repeticion_exacta");
      expect(tercera.paraElModelo).toMatch(/repit/i);
    }

    // Cambia de enfoque -> no para.
    const otro = llamada({
      nombre: "editar_archivo",
      args: '{"ruta":"src/app.ts","viejo":"const x = 1;","nuevo":"const x = 2;"}',
      pista: "src/app.ts",
      salida: "Editado src/app.ts",
      mutacionExitosa: true,
    });
    expect(det.registrarPaso([otro]).accion).toBe("seguir");
  });

  it("repeticion exacta 3x -> aviso -> si insiste 2x para limpio (Fase 2)", () => {
    const det = new DetectorDeEstancamiento();
    const paso = llamada({
      nombre: "buscar",
      args: '{"patron":"foo","en":"src"}',
      pista: "foo",
      salida: "Sin coincidencias.",
    });

    expect(det.registrarPaso([paso]).accion).toBe("seguir");
    expect(det.registrarPaso([paso]).accion).toBe("seguir");
    expect(det.registrarPaso([paso]).accion).toBe("avisar");
    // Insiste 1 vez tras el aviso: le da una ultima oportunidad.
    expect(det.registrarPaso([paso]).accion).toBe("seguir");
    // Insiste 2 veces tras el aviso: Fase 2 para limpio.
    const quinta = det.registrarPaso([paso]);
    expect(quinta.accion).toBe("parar");
    if (quinta.accion === "parar") {
      expect(quinta.patron).toBe("repeticion_exacta");
    }
  });

  it("3 editar_archivo fallidos sobre el mismo archivo disparan aviso y al insistir 2x paran", () => {
    const det = new DetectorDeEstancamiento();
    const errorDeEdicion = "ERROR: No se encontro `viejo` en src/app.ts. NO se ha tocado nada.";
    const fallo = (nuevo: string) =>
      llamada({
        nombre: "editar_archivo",
        args: JSON.stringify({ ruta: "src/app.ts", viejo: "no existe", nuevo }),
        pista: "src/app.ts",
        fallo: true,
        salida: errorDeEdicion,
      });

    expect(det.registrarPaso([fallo("a")]).accion).toBe("seguir");
    expect(det.registrarPaso([fallo("b")]).accion).toBe("seguir");
    const tercera = det.registrarPaso([fallo("c")]);
    expect(tercera.accion).toBe("avisar");
    if (tercera.accion === "avisar") {
      expect(tercera.patron).toBe("fallos_repetidos");
    }
    expect(det.registrarPaso([fallo("d")]).accion).toBe("seguir");
    expect(det.registrarPaso([fallo("e")]).accion).toBe("parar");
  });

  it("3 correr fallidos con distinta duracion (1.12s/1.25s/1.30s) y timestamp se detectan como mismo fallo", () => {
    const det = new DetectorDeEstancamiento();
    const correrFallido = (duracion: string, ts: string) =>
      llamada({
        nombre: "correr",
        args: '{"comando":"npm test"}',
        pista: "npm test",
        fallo: true,
        salida: `[${ts}] FAIL src/app.test.ts\nAssertionError: expected 1 to be 2\nDuration ${duracion}`,
      });

    expect(det.registrarPaso([correrFallido("1.12s", "2026-12-18T10:00:01.100Z")]).accion).toBe("seguir");
    expect(det.registrarPaso([correrFallido("1.25s", "2026-12-18T10:00:04.250Z")]).accion).toBe("seguir");
    const tercera = det.registrarPaso([correrFallido("1.30s", "2026-12-18T10:00:07.800Z")]);
    expect(tercera.accion).toBe("avisar");
    if (tercera.accion === "avisar") {
      expect(["repeticion_exacta", "fallos_repetidos"]).toContain(tercera.patron);
    }
  });

  it("ping-pong alternante A, B, A, B, A, B (3 ciclos = 6 pasos) dispara aviso y al insistir 2 pasos para", () => {
    const det = new DetectorDeEstancamiento();
    const a = llamada({ nombre: "leer_archivo", args: '{"ruta":"a.ts"}', pista: "a.ts", salida: "contenido A" });
    const b = llamada({ nombre: "leer_archivo", args: '{"ruta":"b.ts"}', pista: "b.ts", salida: "contenido B" });

    expect(det.registrarPaso([a]).accion).toBe("seguir");
    expect(det.registrarPaso([b]).accion).toBe("seguir");
    expect(det.registrarPaso([a]).accion).toBe("seguir");
    expect(det.registrarPaso([b]).accion).toBe("seguir");
    expect(det.registrarPaso([a]).accion).toBe("seguir");
    const sexto = det.registrarPaso([b]);
    expect(sexto.accion).toBe("avisar");
    if (sexto.accion === "avisar") {
      expect(sexto.patron).toBe("ping_pong");
    }
    expect(det.registrarPaso([a]).accion).toBe("seguir");
    const octavo = det.registrarPaso([b]);
    expect(octavo.accion).toBe("parar");
    if (octavo.accion === "parar") {
      expect(octavo.patron).toBe("ping_pong");
    }
  });

  it("maximo 2 avisos por turno: la 3.a deteccion independiente para directo (Fase 2)", () => {
    const det = new DetectorDeEstancamiento();
    const paso = (id: string) =>
      llamada({ nombre: "buscar", args: JSON.stringify({ patron: id }), pista: id, salida: `nada ${id}` });

    // 1.a deteccion -> aviso 1
    det.registrarPaso([paso("uno")]);
    det.registrarPaso([paso("uno")]);
    expect(det.registrarPaso([paso("uno")]).accion).toBe("avisar");
    // Cambia y cae en 2.a deteccion -> aviso 2
    det.registrarPaso([paso("dos")]);
    det.registrarPaso([paso("dos")]);
    expect(det.registrarPaso([paso("dos")]).accion).toBe("avisar");
    // Cambia y cae en 3.a deteccion -> para directo sin 3.er aviso
    det.registrarPaso([paso("tres")]);
    det.registrarPaso([paso("tres")]);
    expect(det.registrarPaso([paso("tres")]).accion).toBe("parar");
  });

  describe("bucles de parches fallidos (editar -> mismo error en correr)", () => {
    it("editar -> correr(mismo error X) x3 dispara Fase 1 y al persistir con editar entre medias dispara Fase 2", () => {
      const det = new DetectorDeEstancamiento();
      const editar = (i: number) =>
        llamada({
          nombre: "editar_archivo",
          args: JSON.stringify({ ruta: "app.js", viejo: `v${i - 1}`, nuevo: `v${i}` }),
          pista: "app.js",
          fallo: false,
          salida: `Editado app.js: v${i}`,
          mutacionExitosa: true,
        });
      const correrMismoError = (ms: string) =>
        llamada({
          nombre: "correr",
          args: '{"comando":"node test.js"}',
          pista: "node test.js",
          fallo: true,
          codigoCorrer: 1,
          enSegundoPlano: false,
          salida: `AssertionError: expected 1 to be 2 (${ms})`,
        });

      // Intentos 1 y 2: sigue dando margen.
      expect(det.registrarPaso([editar(1)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrMismoError("110ms")]).accion).toBe("seguir");
      expect(det.registrarPaso([editar(2)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrMismoError("210ms")]).accion).toBe("seguir");
      // 3.er error identico pese a editar entre medias -> Fase 1 (avisar).
      expect(det.registrarPaso([editar(3)]).accion).toBe("seguir");
      const tercera = det.registrarPaso([correrMismoError("310ms")]);
      expect(tercera.accion).toBe("avisar");
      if (tercera.accion === "avisar") {
        expect(tercera.patron).toBe("fallos_repetidos");
      }
      // 4.o intento con editar intermedio: no limpia alertaActiva; da 1 ultima oportunidad.
      expect(det.registrarPaso([editar(4)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrMismoError("410ms")]).accion).toBe("seguir");
      // 5.o intento con editar intermedio: persiste -> Fase 2 (parar).
      expect(det.registrarPaso([editar(5)]).accion).toBe("seguir");
      const quinta = det.registrarPaso([correrMismoError("510ms")]);
      expect(quinta.accion).toBe("parar");
      if (quinta.accion === "parar") {
        expect(quinta.patron).toBe("fallos_repetidos");
      }
    });

    it("un correr con codigo 0 resetea el contador, pero pasar a segundo plano (sin codigo) NO lo resetea", () => {
      const det = new DetectorDeEstancamiento();
      const editar = (i: number) =>
        llamada({
          nombre: "editar_archivo",
          args: JSON.stringify({ ruta: "app.js", viejo: `a${i}`, nuevo: `b${i}` }),
          pista: "app.js",
          salida: `Editado ${i}`,
          mutacionExitosa: true,
        });
      const correrFallo = () =>
        llamada({
          nombre: "correr",
          args: '{"comando":"node test.js"}',
          pista: "node test.js",
          fallo: true,
          codigoCorrer: 1,
          enSegundoPlano: false,
          salida: "TypeError: x is not a function",
        });

      // Dos fallos + paso a segundo plano (fallo: false, codigoCorrer: null, enSegundoPlano: true): NO resetea.
      expect(det.registrarPaso([editar(1)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrFallo()]).accion).toBe("seguir");
      expect(det.registrarPaso([editar(2)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrFallo()]).accion).toBe("seguir");
      expect(
        det.registrarPaso([
          llamada({
            nombre: "correr",
            args: '{"comando":"node test.js"}',
            pista: "node test.js",
            fallo: false,
            codigoCorrer: null,
            enSegundoPlano: true,
            salida: "en segundo plano [1]",
          }),
        ]).accion,
      ).toBe("seguir");
      // El 3.er fallo dispara aviso porque el segundo plano no limpio la cuenta.
      expect(det.registrarPaso([editar(3)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrFallo()]).accion).toBe("avisar");

      // Ahora un correr terminado con codigo 0 SI limpia la cuenta y la alerta activa.
      expect(
        det.registrarPaso([
          llamada({
            nombre: "correr",
            args: '{"comando":"node test.js"}',
            pista: "node test.js",
            fallo: false,
            codigoCorrer: 0,
            enSegundoPlano: false,
            salida: "codigo de salida: 0\nOK",
          }),
        ]).accion,
      ).toBe("seguir");
      expect(det.registrarPaso([editar(4)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrFallo()]).accion).toBe("seguir");
      expect(det.registrarPaso([editar(5)]).accion).toBe("seguir");
      expect(det.registrarPaso([correrFallo()]).accion).toBe("seguir");
    });
  });

  describe("guardianas anti falsos positivos", () => {
    it("ciclo legitimo editar -> correr(error distinto) -> editar -> correr(error distinto) NUNCA dispara", () => {
      const det = new DetectorDeEstancamiento();
      const correrFallido = (caso: number, ms: string) =>
        llamada({
          nombre: "correr",
          args: '{"comando":"node test.js"}',
          pista: "node test.js",
          fallo: true,
          codigoCorrer: 1,
          enSegundoPlano: false,
          salida: `Error: fallo en caso ${caso} (${ms})`,
        });

      for (let i = 1; i <= 5; i++) {
        const editar = llamada({
          nombre: "editar_archivo",
          args: JSON.stringify({ ruta: "app.js", viejo: `v${i - 1}`, nuevo: `v${i}` }),
          pista: "app.js",
          fallo: false,
          salida: `Editado app.js: v${i}`,
          mutacionExitosa: true,
        });
        expect(det.registrarPaso([editar]).accion, `editar ${i}`).toBe("seguir");
        expect(det.registrarPaso([correrFallido(i, `${i}10ms`)]).accion, `correr ${i}`).toBe("seguir");
      }
    });

    it("paginacion de leer_archivo (desde/hasta distintos) NUNCA dispara", () => {
      const det = new DetectorDeEstancamiento();
      for (let pagina = 0; pagina < 8; pagina++) {
        const desde = pagina * 800 + 1;
        const hasta = (pagina + 1) * 800;
        const leer = llamada({
          nombre: "leer_archivo",
          args: JSON.stringify({ ruta: "grande.ts", desde, hasta }),
          pista: "grande.ts",
          salida: `lineas ${desde}-${hasta}`,
        });
        expect(det.registrarPaso([leer]).accion, `pagina ${pagina}`).toBe("seguir");
      }
    });
  });

  it("ESCUADRON_SIN_ESTANCAMIENTO=1 enciende el toggle de apagado", () => {
    const antes = process.env["ESCUADRON_SIN_ESTANCAMIENTO"];
    try {
      delete process.env["ESCUADRON_SIN_ESTANCAMIENTO"];
      expect(estancamientoApagado()).toBe(false);
      process.env["ESCUADRON_SIN_ESTANCAMIENTO"] = "1";
      expect(estancamientoApagado()).toBe(true);
    } finally {
      if (antes === undefined) delete process.env["ESCUADRON_SIN_ESTANCAMIENTO"];
      else process.env["ESCUADRON_SIN_ESTANCAMIENTO"] = antes;
    }
  });
});
