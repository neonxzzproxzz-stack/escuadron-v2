/**
 * La lista de modelos del selector de la ventana: lo que se ofrece y de donde
 * sale. Sin red: la respuesta del proveedor se inyecta.
 */

import { describe, expect, it } from "vitest";

import { elegibles, listaDelEntorno, listarModelos } from "../src/modelos.js";

describe("que modelos se ofrecen", () => {
  it("fuera los que no conversan: embeddings, guardias, recompensas, parsers", () => {
    // [medido, 24-09-2026] La clave de NVIDIA ve 82 modelos, y entre ellos estos.
    const ids = [
      "nvidia/nemotron-3-ultra-550b-a55b",
      "nvidia/nemotron-3-embed-1b",
      "nvidia/llama-3.1-nemotron-safety-guard-8b-v3",
      "nvidia/nemotron-3.5-content-safety",
      "nvidia/nemotron-4-340b-reward",
      "nvidia/nemotron-parse-2.0",
      "nvidia/llama-nemotron-embed-vl-1b-v2",
      "moonshotai/kimi-k3",
    ];
    expect(elegibles(ids)).toEqual(["moonshotai/kimi-k3", "nvidia/nemotron-3-ultra-550b-a55b"]);
  });

  it("sin repetidos y en orden, para que la lista no baile entre dos aperturas", () => {
    expect(elegibles(["z/b", "a/c", "z/b"])).toEqual(["a/c", "z/b"]);
  });

  it("ESCUADRON_MODELOS manda: esa lista y en ese orden, sin filtro", () => {
    expect(listaDelEntorno(" nvidia/a , ,moonshotai/b,nvidia/a ")).toEqual(["nvidia/a", "moonshotai/b"]);
    expect(listaDelEntorno("")).toBe(null);
    expect(listaDelEntorno(undefined)).toBe(null);
  });
});

describe("de donde sale", () => {
  const respuesta = (cuerpo: unknown, estado = 200): typeof fetch =>
    (async () => new Response(JSON.stringify(cuerpo), { status: estado })) as typeof fetch;

  it("del proveedor, con la clave, en `<base>/models`", async () => {
    let pedido = "";
    let clave = "";
    const conseguir: typeof fetch = async (url, init) => {
      pedido = String(url);
      clave = new Headers(init?.headers).get("authorization") ?? "";
      return new Response(JSON.stringify({ data: [{ id: "x/uno" }, { id: "x/dos-embed" }] }));
    };
    const lista = await listarModelos({ apiKey: "k", baseURL: "https://prov.test/v1/", conseguir });

    expect(pedido).toBe("https://prov.test/v1/models");
    expect(clave).toBe("Bearer k");
    expect(lista).toEqual(["x/uno"]);
  });

  it("si el entorno trae la lista, no se pregunta al proveedor", async () => {
    let preguntado = false;
    const conseguir: typeof fetch = async () => {
      preguntado = true;
      return new Response("{}");
    };
    const lista = await listarModelos({ apiKey: "k", entorno: "a/uno,b/dos", conseguir });

    expect(lista).toEqual(["a/uno", "b/dos"]);
    expect(preguntado).toBe(false);
  });

  it("un proveedor que dice que no, o que contesta otra cosa, es un error que se explica", async () => {
    await expect(listarModelos({ apiKey: "k", conseguir: respuesta({}, 401) })).rejects.toThrow(/401/);
    await expect(listarModelos({ apiKey: "k", conseguir: respuesta({ nada: 1 }) })).rejects.toThrow(/lista/);
  });
});
