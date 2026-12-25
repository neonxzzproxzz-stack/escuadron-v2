/**
 * La contabilidad de tokens.
 *
 * Lo que se vigila aqui no es sumar: es que un hueco NUNCA se convierta en un
 * cero. Un total al que le faltan pasos, ensenado como si estuviera completo,
 * acaba copiado en una tabla del handoff y ya nadie lo vuelve a comprobar.
 */

import { describe, expect, it } from "vitest";

import { Contador, cuestaEnDolares, deLaRespuesta, describir, describirAlCortar, precioDe } from "../src/uso.js";

describe("al cortar con Ctrl+C, lo gastado se dice, y el hueco tambien", () => {
  /**
   * [medido por el usuario, 14-09-2026] Los dos Ctrl+C salian sin la linea de
   * tokens: de las corridas a mano, solo la que cerro dijo lo que gasto. Y
   * cortar es justo cuando se quiere saber.
   *
   * Lo delicado es la peticion que estaba en marcha: el proveedor puede haberla
   * cobrado y no ha dicho cuanto. Callarlo haria pasar un total incompleto por
   * uno completo.
   */
  const conUnPaso = (): Contador => {
    const contador = new Contador();
    contador.anadir({ entrada: 10, salida: 20, total: 30 });
    return contador;
  };

  it("sin peticion en marcha (la pregunta de permiso), es la misma linea del cierre", () => {
    expect(describirAlCortar(conUnPaso(), false)).toBe(describir(conUnPaso()));
  });

  it("con una peticion en marcha, dice que esa no entra en la cuenta", () => {
    const linea = describirAlCortar(conUnPaso(), true);
    expect(linea).toContain("30 tokens");
    expect(linea).toContain("sin contar la peticion que se corto");
  });

  it("cortado antes de que llegara ninguna respuesta: no se sabe, y no es un cero", () => {
    const linea = describirAlCortar(new Contador(), true);
    expect(linea).not.toMatch(/\b0 tokens/);
    expect(linea).toContain("no se sabe");
  });

  it("sin nada contado y sin nada en marcha, lo mismo que diria el cierre", () => {
    expect(describirAlCortar(new Contador(), false)).toBe("tokens: el proveedor no los dijo");
  });
});

describe("leer el `usage` que manda el proveedor", () => {
  it("la forma normal de la API", () => {
    expect(deLaRespuesta({ prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 })).toEqual({
      entrada: 10,
      salida: 20,
      total: 30,
    });
  });

  it("si no manda el total, se suma", () => {
    expect(deLaRespuesta({ prompt_tokens: 10, completion_tokens: 20 })?.total).toBe(30);
  });

  it("el razonamiento y la cache, cuando se desglosan", () => {
    // DeepSeek manda razonamiento, y la cache la mandan de dos formas distintas.
    const conDetalle = deLaRespuesta({
      prompt_tokens: 100,
      completion_tokens: 50,
      completion_tokens_details: { reasoning_tokens: 40 },
      prompt_tokens_details: { cached_tokens: 64 },
    });
    expect(conDetalle).toMatchObject({ razonamiento: 40, cacheados: 64 });

    const suelto = deLaRespuesta({ prompt_tokens: 100, completion_tokens: 50, prompt_cache_hit_tokens: 64 });
    expect(suelto?.cacheados).toBe(64);
  });

  it("y lo que no se entiende es null, no un cero", () => {
    // La regla entera de este modulo: un hueco no es un cero.
    expect(deLaRespuesta(undefined)).toBe(null);
    expect(deLaRespuesta(null)).toBe(null);
    expect(deLaRespuesta({})).toBe(null);
    expect(deLaRespuesta("15 tokens")).toBe(null);
    expect(deLaRespuesta({ prompt_tokens: "muchos" })).toBe(null);
    expect(deLaRespuesta({ prompt_tokens: -5 })).toBe(null);
  });
});

describe("sumar los pasos de un turno", () => {
  it("suma, y desglosa solo lo que hay", () => {
    const c = new Contador();
    c.anadir({ entrada: 10, salida: 5, total: 15 });
    c.anadir({ entrada: 20, salida: 10, total: 30, razonamiento: 7 });
    expect(c.total).toEqual({ entrada: 30, salida: 15, total: 45, razonamiento: 7 });
    expect(c.parcial).toBe(false);
  });

  it("si NINGUN paso lo dijo, el total es null y no cero", () => {
    const c = new Contador();
    c.anadir(null);
    c.anadir(null);
    expect(c.total).toBe(null);
    expect(c.sinDatos).toBe(2);
    // Sin datos no es "parcial": es que no hay nada.
    expect(c.parcial).toBe(false);
  });

  it("y si falta ALGUNO, lo sumado queda marcado como parcial", () => {
    // El caso peligroso: hay numeros, parecen completos, y no lo son.
    const c = new Contador();
    c.anadir({ entrada: 10, salida: 5, total: 15 });
    c.anadir(null);
    expect(c.total).toEqual({ entrada: 10, salida: 5, total: 15 });
    expect(c.parcial).toBe(true);
    expect(describir(c)).toContain("PARCIAL");
  });

  it("preserva cacheados: 0 cuando el proveedor lo reporta, y lo deja undefined si no lo dijo", () => {
    // Un 0% de acierto de cache es un dato real, no un hueco ("-").
    const conCero = new Contador();
    conCero.anadir({ entrada: 100, salida: 20, total: 120, cacheados: 0 });
    conCero.anadir({ entrada: 150, salida: 30, total: 180, cacheados: 0 });
    expect(conCero.total?.cacheados).toBe(0);

    const mixto = new Contador();
    mixto.anadir({ entrada: 100, salida: 20, total: 120 });
    mixto.anadir({ entrada: 150, salida: 30, total: 180, cacheados: 0 });
    expect(mixto.total?.cacheados).toBe(0);

    const sinCache = new Contador();
    sinCache.anadir({ entrada: 100, salida: 20, total: 120 });
    sinCache.anadir({ entrada: 150, salida: 30, total: 180 });
    expect(sinCache.total?.cacheados).toBeUndefined();

    expect(deLaRespuesta({ prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 0 } })?.cacheados).toBe(0);
    expect(deLaRespuesta({ prompt_tokens: 100, completion_tokens: 10, prompt_cache_hit_tokens: 0 })?.cacheados).toBe(0);
  });
});

describe("el precio no se adivina", () => {
  it("sin ESCUADRON_PRECIOS no hay precio", () => {
    expect(precioDe("lo-que-sea", {})).toBe(null);
  });

  it("un JSON roto tampoco tumba nada: se queda sin precio", () => {
    expect(precioDe("m", { ESCUADRON_PRECIOS: "{ esto no es json" })).toBe(null);
  });

  it("lo que pone el usuario, por millon de tokens", () => {
    const entorno = { ESCUADRON_PRECIOS: '{"gpt-x":{"entrada":0.15,"salida":0.6}}' };
    expect(precioDe("gpt-x", entorno)).toEqual({ entrada: 0.15, salida: 0.6 });
  });

  it("y casa por prefijo, porque los proveedores anaden sufijos", () => {
    // `deepseek-v4.1-flash:free` y `-a12b`: obligar a clavar el nombre exacto
    // es garantizar que nadie llegue a poner precios nunca.
    const entorno = { ESCUADRON_PRECIOS: '{"deepseek-v4.1-flash":{"entrada":0.14,"salida":0.28}}' };
    expect(precioDe("deepseek-v4.1-flash:free", entorno)).toEqual({ entrada: 0.14, salida: 0.28 });
    expect(precioDe("otro-modelo", entorno)).toBe(null);
  });

  it("la cuenta, por millon", () => {
    const dolares = cuestaEnDolares({ entrada: 1_000_000, salida: 1_000_000, total: 2_000_000 }, { entrada: 0.15, salida: 0.6 });
    expect(dolares).toBeCloseTo(0.75, 6);
  });
});

describe("lo que se le ensena a la persona", () => {
  it("cuando no hay datos, se DICE, no se ensena un cero", () => {
    expect(describir(new Contador())).toContain("no los dijo");
  });

  it("y cuando los hay, con su precio si el usuario lo puso", () => {
    const c = new Contador();
    c.anadir({ entrada: 1_000_000, salida: 1_000_000, total: 2_000_000 });
    const entorno = { ESCUADRON_PRECIOS: '{"m":{"entrada":1,"salida":1}}' };
    const dicho = describir(c, "m", entorno);
    expect(dicho).toContain("tokens");
    expect(dicho).toContain("$2.0000");
  });

  it("sin precio puesto, se ensenan los tokens y ya", () => {
    const c = new Contador();
    c.anadir({ entrada: 10, salida: 5, total: 15 });
    const dicho = describir(c, "m", {});
    expect(dicho).toContain("15 tokens");
    expect(dicho).not.toContain("$");
  });
});
