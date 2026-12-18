/**
 * La invariante del historial. Es lo primero que se escribe en un proyecto asi.
 *
 * Un `tool_call` sin su mensaje `tool` detras hace que la API devuelva 400 y se
 * pierda el turno entero. En el v1 esta comprobacion cazo un fallo que jamas se
 * vio en produccion, y esa es exactamente su utilidad.
 */

import { describe, expect, it } from "vitest";

import {
  FACTOR_OBJETIVO_EPOCA,
  LIMITE_HISTORIAL,
  RECIENTES_INTOCABLES,
  RESTO_DE_RESULTADO,
  buscarFronteraDeCola,
  encogerResultadosViejos,
  esFronteraLimpia,
  historialRoto,
  podar,
  tamano,
} from "../src/historial.js";
import type { Mensaje } from "../src/historial.js";
import { delBucle, loEscribioElBucle, mensajeDe } from "../src/marcas.js";
import type { MensajeDelHistorial } from "../src/marcas.js";
import { bien, mensajeDeResultado } from "../src/resultado.js";
import { CORTADA, EMPUJE, TRAS_UN_CORTE, notaDeCambioDeModelo } from "../src/bucle.js";
import { eventosRotos } from "../src/eventos.js";
import type { Evento } from "../src/eventos.js";

const sistema: MensajeDelHistorial = { role: "system", content: "eres un agente" };
const usuario = (t: string): Mensaje => ({ role: "user", content: t });
/** Uno de la persona, con su marca: los que `podar` mira. */
const persona = (t: string): MensajeDelHistorial => mensajeDe({ de: "persona", texto: t });
const pide = (...ids: string[]): MensajeDelHistorial => ({
  role: "assistant",
  content: null,
  tool_calls: ids.map((id) => ({ id, type: "function", function: { name: "leer", arguments: "{}" } })),
});
/** El resultado de una llamada, con sus datos pegados (`resultado.ts`): sin ellos no entra en el historial. */
const responde = (id: string, contenido = "ok"): MensajeDelHistorial => mensajeDeResultado(id, bien(contenido));

describe("historialRoto", () => {
  it("acepta un turno bien formado", () => {
    expect(historialRoto([sistema, usuario("hola"), pide("a"), responde("a")])).toBe("");
  });

  it("acepta varias herramientas en la misma respuesta", () => {
    expect(
      historialRoto([sistema, usuario("x"), pide("a", "b", "c"), responde("a"), responde("b"), responde("c")]),
    ).toBe("");
  });

  it("caza un tool_call sin respuesta", () => {
    expect(historialRoto([sistema, usuario("x"), pide("a")])).toContain("sin responder");
  });

  it("caza un mensaje colado en medio: es el 400 de la API", () => {
    const roto = historialRoto([sistema, usuario("x"), pide("a"), usuario("AVISO"), responde("a")]);
    expect(roto).toContain("se colo");
  });

  it("caza un tool huerfano", () => {
    expect(historialRoto([sistema, usuario("x"), responde("fantasma")])).toContain("sin su llamada");
  });

  it("caza una tanda abierta sobre otra sin cerrar", () => {
    expect(historialRoto([sistema, usuario("x"), pide("a"), pide("b"), responde("b")])).toContain(
      "sin responder",
    );
  });
});

describe("eventosRotos", () => {
  it("un resultado sin su herramienta delante deja a la interfaz sin donde pintarlo", () => {
    const eventos: Evento[] = [
      { tipo: "paso", n: 1, de: 8 },
      { tipo: "resultado", paso: 1, nombre: "correr", ...bien("ok") },
    ];
    expect(eventosRotos(eventos)).toContain("sin su `herramienta`");
  });

  it("con su herramienta delante, la traza es pintable", () => {
    const eventos: Evento[] = [
      { tipo: "herramienta", paso: 1, nombre: "correr", pista: "node x.js" },
      { tipo: "resultado", paso: 1, nombre: "correr", ...bien("ok") },
    ];
    expect(eventosRotos(eventos)).toBe("");
  });
});

describe("podar", () => {
  it("tira turnos viejos enteros y corta siempre en un mensaje de usuario", () => {
    const mensajes: MensajeDelHistorial[] = [
      sistema,
      persona("turno viejo " + "x".repeat(5_000)),
      pide("a"),
      responde("a", "y".repeat(5_000)),
      persona("turno nuevo"),
      pide("b"),
      responde("b"),
    ];
    podar(mensajes, 2_000);
    expect(mensajes[0]!.role).toBe("system");
    expect(mensajes[1]).toEqual(persona("turno nuevo"));
    expect(historialRoto(mensajes)).toBe("");
  });

  it("no se lleva el unico turno que queda, aunque se pase", () => {
    const mensajes: MensajeDelHistorial[] = [sistema, persona("z".repeat(9_000))];
    podar(mensajes, 100);
    expect(mensajes).toHaveLength(2);
  });

  it("dice cuantos mensajes quito, sumando cada vuelta: todo lo que queda retrocede eso", () => {
    // Quien guarda la posicion de un mensaje la tiene que mover con el: los
    // puntos de deshacer (`bucle.ts`) se quedaban donde estaban, y al retomar
    // el hilo el boton de un turno salia bajo el mensaje de otro.
    const tres = persona("tres");
    const mensajes: MensajeDelHistorial[] = [
      sistema,
      persona("uno " + "x".repeat(5_000)), pide("a"), responde("a"),
      persona("dos " + "y".repeat(5_000)), pide("b"), responde("b"),
      tres, pide("c"), responde("c"),
    ];
    expect(podar(mensajes, 2_000)).toBe(6);
    expect(mensajes.indexOf(tres)).toBe(7 - 6);
  });

  it("y cero si no quita nada", () => {
    expect(podar([sistema, persona("hola"), pide("a"), responde("a")], LIMITE_HISTORIAL)).toBe(0);
    expect(podar([sistema, persona("z".repeat(9_000))], 100)).toBe(0);
  });

  /**
   * [revision del 10-11, con el modelo de mentira] `podar` cortaba en el PRIMER
   * `user`, y el bucle mete mensajes `user` a mitad de turno (el aviso de pasos, el
   * empujon, los frenos). Con encargo, lectura, aviso, respuesta y un encargo
   * nuevo, el historial podado empezaba por «AVISO: te quedan 3 pasos», sin el
   * encargo, y `historialRoto` no lo veia.
   */
  describe("solo corta en mensajes de la persona", () => {
    const AVISO =
      "AVISO: te quedan 3 pasos de 24. Cierra ya con `terminar`, diciendo honestamente que hiciste y que " +
      "queda pendiente. No empieces nada nuevo.";
    const grande = "x".repeat(5_000);

    it("un aviso del bucle a mitad del turno no es donde empieza un turno", () => {
      const nuevo = persona("ENCARGO 2: sigue");
      const aviso = delBucle(AVISO);
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona(`ENCARGO 1: ${grande}`), pide("a"), responde("a", grande),
        aviso, { role: "assistant", content: "Cierro: hice la mitad." },
        nuevo,
      ];
      expect(loEscribioElBucle(aviso)).toBe(true);

      expect(podar(mensajes, 2_000)).toBe(5);
      expect(mensajes).toEqual([sistema, nuevo]);
      expect(historialRoto(mensajes)).toBe("");
    });

    it("tampoco el empujon ni los frenos: si detras solo hay del bucle, el turno es uno y no se toca", () => {
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona(`ENCARGO 1: ${grande}`),
        { role: "assistant", content: "Pienso." }, delBucle(EMPUJE),
        pide("a"), responde("a", grande),
        delBucle(AVISO), { role: "assistant", content: "Cierro." },
      ];
      expect(podar(mensajes, 2_000)).toBe(0);
      expect(mensajes[1]!.content).toContain("ENCARGO 1");
    });

    it("pero el de la persona con notas delante (cambio de modelo, un corte) sigue siendo suyo", () => {
      const conNotas = mensajeDe(
        { de: "bucle", texto: `${notaDeCambioDeModelo("a", "b")}\n\n` },
        { de: "bucle", texto: `${TRAS_UN_CORTE.usuario}\n\n` },
        { de: "persona", texto: "sigue" },
      );
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona(`ENCARGO 1: ${grande}`), pide("a"), responde("a", grande),
        conNotas, { role: "assistant", content: "Sigo." },
      ];
      expect(podar(mensajes, 2_000)).toBe(3);
      expect(mensajes[1]).toBe(conNotas);
    });

    /**
     * Por la marca, no por el texto (14-11-2026). Hasta entonces, `podar` comparaba
     * principios de frase: lo que la persona escribiera igual que un aviso no era
     * suyo, y un mensaje nuevo del bucle que nadie anadiera a la lista si.
     */
    it("lo que escribe la persona es suyo aunque diga lo mismo que un aviso del bucle", () => {
      const comoUnAviso = persona(AVISO);
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona(`ENCARGO 1: ${grande}`), pide("a"), responde("a", grande),
        comoUnAviso, { role: "assistant", content: "Vale." },
      ];
      expect(podar(mensajes, 2_000)).toBe(3);
      expect(mensajes[1]).toBe(comoUnAviso);
    });

    it("y lo que escribe el bucle es suyo aunque su texto no lo haya visto nunca nadie", () => {
      const nuevo = delBucle("NOTA NUEVA DEL BUCLE: un texto que no esta en ninguna lista.");
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona(`ENCARGO 1: ${grande}`), pide("a"), responde("a", grande),
        nuevo, { role: "assistant", content: "Cierro." },
      ];
      expect(podar(mensajes, 2_000)).toBe(0);
      expect(mensajes[1]!.content).toContain("ENCARGO 1");
    });

    it("y CORTADA, tambien entera: ni el texto exacto de la persona es del bucle, ni al reves", () => {
      expect(loEscribioElBucle(delBucle(CORTADA))).toBe(true);
      expect(loEscribioElBucle(mensajeDe({ de: "persona", texto: CORTADA }))).toBe(false);
    });
  });
});

describe("encogerResultadosViejos", () => {
  /**
   * Hace falta porque `podar` solo corre entre turnos. Dentro de uno, leer un
   * archivo de 2.000 lineas son ~116.000 caracteres --casi la mitad del
   * presupuesto-- en tres llamadas: dos asi y la peticion se pasa del contexto,
   * el error no es transitorio, y el turno muere con lo escrito a medias.
   */
  const conCuatroLecturas = (): MensajeDelHistorial[] => [
    sistema,
    persona("mira ese archivo"),
    pide("a"), responde("a", "L".repeat(24_000)),
    pide("b"), responde("b", "L".repeat(24_000)),
    pide("c"), responde("c", "L".repeat(24_000)),
    pide("d"), responde("d", "L".repeat(24_000)),
  ];

  it("baja del presupuesto sin borrar ningun mensaje", () => {
    const mensajes = conCuatroLecturas();
    expect(tamano(mensajes)).toBeGreaterThan(40_000);

    encogerResultadosViejos(mensajes, 40_000);

    expect(tamano(mensajes)).toBeLessThanOrEqual(40_000 * 1.1);
    expect(mensajes.filter((m) => m.role === "tool")).toHaveLength(4);
    expect(historialRoto(mensajes)).toBe("");
  });

  it("no se lleva el encargo del usuario", () => {
    const mensajes = conCuatroLecturas();
    encogerResultadosViejos(mensajes, 40_000);
    expect(mensajes.some((m) => m.role === "user" && m.content.includes("mira ese archivo"))).toBe(true);
  });

  it("deja entera la ultima lectura, que es la que el modelo esta usando", () => {
    const mensajes = conCuatroLecturas();
    encogerResultadosViejos(mensajes, 40_000);
    const ultimo = mensajes.filter((m) => m.role === "tool").at(-1)!;
    expect(ultimo.content).not.toContain("recortado para hacer sitio");
  });

  it("dice que recorto, y cuanto", () => {
    const mensajes = conCuatroLecturas();
    encogerResultadosViejos(mensajes, 40_000);
    const encogido = mensajes.find((m) => m.role === "tool" && m.content.includes("recortado"));
    expect(encogido?.content).toContain("eran 24000 caracteres");
  });

  it("un historial que cabe no se toca", () => {
    const mensajes: MensajeDelHistorial[] = [sistema, persona("hola"), pide("a"), responde("a", "una linea")];
    const antes = JSON.stringify(mensajes);
    encogerResultadosViejos(mensajes, LIMITE_HISTORIAL);
    expect(JSON.stringify(mensajes)).toBe(antes);
  });

  /**
   * [revision del 10-11, con el modelo de mentira] Solo se recortaban los `tool`, y
   * lo grande de un turno que escribe va en los ARGUMENTOS de sus llamadas: 14
   * escrituras de 20.000 caracteres dejaban el historial en 283.683, con el limite
   * en 240.000, igual antes y despues de encoger. Cada paso se reenviaba entero
   * hasta que el proveedor rechazara la peticion por contexto, y eso no se reintenta.
   */
  describe("tambien lo escrito: los argumentos de escrituras y ediciones viejas", () => {
    const ARCHIVO = "y".repeat(20_000);
    const llama = (id: string, name: string, args: unknown): MensajeDelHistorial => ({
      role: "assistant",
      content: null,
      tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }],
    });
    const conEscrituras = (n: number): MensajeDelHistorial[] => [
      sistema,
      persona("haz la web"),
      ...Array.from({ length: n }, (_, i) => [
        llama(`w${i}`, "escribir_archivo", { ruta: `f${i}.html`, contenido: ARCHIVO }),
        responde(`w${i}`, `Escrito f${i}.html (20000 caracteres)`),
      ]).flat(),
    ];
    const argumentos = (m: Mensaje): Record<string, unknown> =>
      m.role === "assistant" ? (JSON.parse(m.tool_calls![0]!.function.arguments) as Record<string, unknown>) : {};

    it("14 escrituras de 20.000 caracteres bajan del presupuesto, sin borrar nada", () => {
      const mensajes = conEscrituras(14);
      expect(tamano(mensajes)).toBeGreaterThan(LIMITE_HISTORIAL);

      encogerResultadosViejos(mensajes);

      expect(tamano(mensajes)).toBeLessThanOrEqual(LIMITE_HISTORIAL);
      expect(mensajes).toHaveLength(2 + 2 * 14);
      expect(historialRoto(mensajes)).toBe("");
    });

    it("siguen siendo JSON con su forma: la ruta entera, y el contenido, una nota de que esta en el disco", () => {
      const mensajes = conEscrituras(14);
      encogerResultadosViejos(mensajes);

      const primera = argumentos(mensajes[2]!);
      expect(Object.keys(primera)).toEqual(["ruta", "contenido"]);
      expect(primera["ruta"]).toBe("f0.html");
      expect(primera["contenido"]).toContain("eran 20000 caracteres");
      expect(primera["contenido"]).toContain("en el disco");
      expect(String(primera["contenido"]).length).toBeLessThan(RESTO_DE_RESULTADO);
      // Lo reciente, entero: es lo que el modelo acaba de escribir.
      for (const m of mensajes.slice(-RECIENTES_INTOCABLES)) {
        if (m.role === "assistant") expect(argumentos(m)["contenido"]).toBe(ARCHIVO);
      }
    });

    it("una edicion de ahora encoge `viejo` y `nuevo` sueltos, con la ruta y `todas` intactas", () => {
      // [usuario, 12-11] Una edicion por llamada, con los campos sueltos.
      const grande = "z".repeat(5_000);
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("cambialo"),
        llama("e", "editar_archivo", { ruta: "src/app.ts", viejo: grande, nuevo: `${grande}!`, todas: true }),
        responde("e", "Editado src/app.ts: 2 sustitucion(es)."),
        pide("l1"), responde("l1", "L".repeat(4_000)),
        pide("l2"), responde("l2", "L".repeat(4_000)),
        pide("l3"), responde("l3", "L".repeat(4_000)),
      ];

      encogerResultadosViejos(mensajes, 12_000);

      const editada = argumentos(mensajes[2]!);
      expect(Object.keys(editada)).toEqual(["ruta", "viejo", "nuevo", "todas"]);
      expect(editada["ruta"]).toBe("src/app.ts");
      expect(editada["todas"]).toBe(true);
      expect(editada["viejo"]).toContain("eran 5000 caracteres");
      expect(editada["nuevo"]).toContain("eran 5001 caracteres");
      expect(historialRoto(mensajes)).toBe("");
    });

    it("una edicion de antes (`ediciones`, en un hilo guardado) conserva su forma: cuantas son, `todas`, y los textos cortos tal cual", () => {
      const grande = "z".repeat(5_000);
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("cambialo"),
        llama("e", "editar_archivo", {
          ruta: "src/app.ts",
          ediciones: [{ viejo: grande, nuevo: `${grande}!`, todas: true }, { viejo: "a", nuevo: "b" }],
        }),
        responde("e", "Editado src/app.ts: 2 sustitucion(es) en 2 edicion(es)."),
        pide("l1"), responde("l1", "L".repeat(4_000)),
        pide("l2"), responde("l2", "L".repeat(4_000)),
        pide("l3"), responde("l3", "L".repeat(4_000)),
      ];

      encogerResultadosViejos(mensajes, 12_000);

      const editada = argumentos(mensajes[2]!);
      expect(editada["ruta"]).toBe("src/app.ts");
      const ediciones = editada["ediciones"] as Array<Record<string, unknown>>;
      expect(ediciones).toHaveLength(2);
      expect(ediciones[0]!["todas"]).toBe(true);
      expect(ediciones[0]!["viejo"]).toContain("eran 5000 caracteres");
      expect(ediciones[0]!["nuevo"]).toContain("eran 5001 caracteres");
      expect(ediciones[1]).toEqual({ viejo: "a", nuevo: "b" });
      expect(historialRoto(mensajes)).toBe("");
    });

    it("si no basta, tambien lo reciente, MENOS la ultima escritura: el modelo la tiene que ver", () => {
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("haz la web"),
        llama("a", "escribir_archivo", { ruta: "a.html", contenido: ARCHIVO }),
        responde("a", "Escrito a.html"),
        llama("b", "escribir_archivo", { ruta: "b.html", contenido: ARCHIVO }),
        responde("b", "Escrito b.html"),
      ];

      // Ni con la primera recortada cabe: aun asi, la ultima no se toca.
      encogerResultadosViejos(mensajes, 15_000);

      expect(argumentos(mensajes[2]!)["contenido"]).toContain("recortado");
      expect(argumentos(mensajes[4]!)["contenido"]).toBe(ARCHIVO);
    });

    it("con el mismo criterio que los resultados: lo reciente espera a que no baste con lo viejo", () => {
      // Una escritura reciente (no la ultima) y una lectura reciente delante de ella:
      // en la segunda pasada va primero lo mas viejo, la lectura, y con eso basta.
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("haz la web"),
        pide("viejo"), responde("viejo", "V".repeat(10_000)),
        pide("r"), responde("r", "R".repeat(10_000)),
        llama("w", "escribir_archivo", { ruta: "w.html", contenido: "W".repeat(10_000) }),
        responde("w", "Escrito w.html"),
        pide("x"), responde("x"),
      ];
      expect(mensajes.length - RECIENTES_INTOCABLES).toBe(4); // la lectura y la escritura, recientes

      encogerResultadosViejos(mensajes, tamano(mensajes) - 15_000);

      expect(mensajes[3]!.content).toContain("recortado");
      expect(mensajes[5]!.content).toContain("recortado");
      expect(argumentos(mensajes[6]!)["contenido"]).toBe("W".repeat(10_000));
    });

    it("unos argumentos que no son JSON (llegaron cortados) no se tocan: no tienen forma que conservar", () => {
      const cortados = '{"ruta": "a.html", "contenido": "' + "c".repeat(20_000);
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("haz la web"),
        { role: "assistant", content: null, tool_calls: [{ id: "x", type: "function", function: { name: "escribir_archivo", arguments: cortados } }] },
        responde("x", "ERROR: los argumentos llegaron cortados"),
        ...conEscrituras(1).slice(2),
        pide("l1"), responde("l1"), pide("l2"), responde("l2"),
      ];

      encogerResultadosViejos(mensajes, 25_000);

      expect(mensajes[2]!.role === "assistant" && mensajes[2]!.tool_calls![0]!.function.arguments).toBe(cortados);
    });
  });

  describe("micro-compactacion por epocas con histeresis (KV-cache)", () => {
    it("20 pasos con lecturas de 20k: muta el prefijo UNA sola vez por epoca y no en cada paso", () => {
      // Con el recorte paso a paso de antes, al pasar el limite mutaba el prefijo
      // en CADA paso siguiente, invalidando el 100 % del KV-cache del proveedor.
      const mensajes: MensajeDelHistorial[] = [sistema, persona("analiza el repo")];
      const limite = 120_000;
      let mutaciones = 0;

      for (let paso = 0; paso < 20; paso++) {
        const id = `r${paso}`;
        mensajes.push(pide(id), responde(id, "A".repeat(20_000)));
        const antes = mensajes.map((m) => JSON.stringify(m));
        const cambio = encogerResultadosViejos(mensajes, limite);
        const prefijoCambio = antes.some((texto, idx) => texto !== JSON.stringify(mensajes[idx]));
        expect(cambio).toBe(prefijoCambio);
        if (prefijoCambio) {
          mutaciones++;
          // Al dispararse una epoca, baja hasta el objetivo (~65% del limite),
          // dejando hueco para varios pasos seguidos sin volver a tocar el prefijo.
          expect(tamano(mensajes)).toBeLessThanOrEqual(Math.floor(limite * FACTOR_OBJETIVO_EPOCA) + 25_000);
        }
        expect(historialRoto(mensajes)).toBe("");
      }

      // 20 lecturas de 20k = 400k totales. Sin histeresis serian ~15 mutaciones (una por paso);
      // con epocas al 65% de 120k (salto de ~42k por epoca), deben ser muchas menos (<= 6).
      expect(FACTOR_OBJETIVO_EPOCA).toBe(0.65);
      expect(mutaciones).toBeGreaterThanOrEqual(2);
      expect(mutaciones).toBeLessThanOrEqual(6);
    });

    it("Pasada 1 baja hasta objetivo respetando RECIENTES_INTOCABLES; Pasada 2 solo actua si sigue > limite", () => {
      // 3 lecturas viejas + 3 recientes (6 mensajes recientes intocables) de 10k cada una = ~60k.
      // Con limite = 50k y objetivo = 32.5k: Pasada 1 encoge las 3 viejas (~30k -> baja a ~31k <= objetivo)
      // y deja las 3 recientes intactas sin entrar en Pasada 2.
      const mensajes: MensajeDelHistorial[] = [
        sistema,
        persona("revisa"),
        pide("v1"), responde("v1", "V".repeat(10_000)),
        pide("v2"), responde("v2", "V".repeat(10_000)),
        pide("v3"), responde("v3", "V".repeat(10_000)),
        pide("r1"), responde("r1", "R".repeat(10_000)),
        pide("r2"), responde("r2", "R".repeat(10_000)),
        pide("r3"), responde("r3", "R".repeat(10_000)),
      ];
      const cambio = encogerResultadosViejos(mensajes, 50_000);
      expect(cambio).toBe(true);
      // Las 3 viejas se encogen en el mismo lote para alcanzar el objetivo (32.5k),
      // no solo la primera (que habria bastado para bajar de 50k).
      expect(mensajes[3]!.content).toContain("recortado");
      expect(mensajes[5]!.content).toContain("recortado");
      expect(mensajes[7]!.content).toContain("recortado");
      // Las 3 recientes (ultimos 6 mensajes) permanecen intactas.
      for (const idx of [9, 11, 13]) {
        expect(mensajes[idx]!.content).not.toContain("recortado");
      }
      expect(historialRoto(mensajes)).toBe("");
    });

    it("devuelve false cuando ya cabe en el limite", () => {
      const mensajes: MensajeDelHistorial[] = [sistema, persona("hola"), pide("a"), responde("a", "ok")];
      expect(encogerResultadosViejos(mensajes, LIMITE_HISTORIAL)).toBe(false);
    });
  });
});

describe("esFronteraLimpia y buscarFronteraDeCola", () => {
  const turnoConBatch = (): MensajeDelHistorial[] => [
    sistema,
    persona("encargo 1"),
    pide("a", "b"),
    responde("a", "X".repeat(10_000)),
    responde("b", "Y".repeat(10_000)),
    { role: "assistant", content: "listo 1" },
    persona("encargo 2"),
    pide("c"),
    responde("c", "Z".repeat(8_000)),
    { role: "assistant", content: "listo 2" },
  ];

  it("esFronteraLimpia acepta solo indices donde no queda ninguna llamada abierta ni empieza en tool", () => {
    const m = turnoConBatch();
    // 0: system -> false
    expect(esFronteraLimpia(m, 0)).toBe(false);
    // 1: user("encargo 1") -> true
    expect(esFronteraLimpia(m, 1)).toBe(true);
    // 2: assistant(tool_calls a,b) -> true
    expect(esFronteraLimpia(m, 2)).toBe(true);
    // 3: tool(a) -> false (dentro de la tanda)
    expect(esFronteraLimpia(m, 3)).toBe(false);
    // 4: tool(b) -> false (dentro de la tanda)
    expect(esFronteraLimpia(m, 4)).toBe(false);
    // 5: assistant("listo 1") -> true (tanda cerrada)
    expect(esFronteraLimpia(m, 5)).toBe(true);
    // 6: user("encargo 2") -> true
    expect(esFronteraLimpia(m, 6)).toBe(true);
    // 7: assistant(tool_call c) -> true
    expect(esFronteraLimpia(m, 7)).toBe(true);
    // 8: tool(c) -> false (dentro de la tanda)
    expect(esFronteraLimpia(m, 8)).toBe(false);
    // 9: assistant("listo 2") -> true
    expect(esFronteraLimpia(m, 9)).toBe(true);
    // 10: fin (cola vacia) -> true
    expect(esFronteraLimpia(m, 10)).toBe(true);
    // Fuera de rango o no entero -> false
    expect(esFronteraLimpia(m, -1)).toBe(false);
    expect(esFronteraLimpia(m, 11)).toBe(false);
    expect(esFronteraLimpia(m, 2.5)).toBe(false);
  });

  it("buscarFronteraDeCola nunca parte una tanda tool_call/tool y siempre garantiza historialRoto === ''", () => {
    const m = turnoConBatch();
    for (const presupuesto of [0, 100, 5_000, 10_000, 15_000, 25_000, 100_000]) {
      const desde = buscarFronteraDeCola(m, presupuesto);
      expect(esFronteraLimpia(m, desde), `presupuesto=${presupuesto} desde=${desde}`).toBe(true);
      const cola = m.slice(desde);
      expect(tamano(cola), `presupuesto=${presupuesto}`).toBeLessThanOrEqual(presupuesto);
      expect(historialRoto([m[0]!, ...cola]), `presupuesto=${presupuesto}`).toBe("");
    }
    // Con 15k caben encargo 2 + pide(c) + responde(c, 8k) + listo 2 (desde=5 o 6),
    // pero NO responde(b, 10k) suelto porque partiria la tanda [2,3,4].
    const desde15k = buscarFronteraDeCola(m, 15_000);
    expect(desde15k).toBe(5);
  });

  it("buscarFronteraDeCola respeta el minimo y salta a la siguiente frontera limpia si minimo cae en medio de una tanda", () => {
    const m = turnoConBatch();
    expect(buscarFronteraDeCola(m, 100_000, 3)).toBe(5);
    expect(buscarFronteraDeCola(m, 100_000, 6)).toBe(6);
  });
});
