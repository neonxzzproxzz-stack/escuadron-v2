/**
 * La lista de modelos del selector de la ventana: lo que se ofrece y de donde
 * sale. Sin red: la respuesta del proveedor se inyecta.
 */

import { describe, expect, it } from "vitest";

import { elegibles, listaDelEntorno, listarModelos, puedeUsar } from "../src/modelos.js";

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

describe("si la cuenta puede usar un modelo", () => {
  // [medido, 25-09-2026, NVIDIA] `/models` da 82 y no dice cuales puede usar la
  // cuenta. Con un token: `meta/codellama-70b` y `moonshotai/kimi-k2.6`, 404
  // "Function '...': Not found for account '...'" en 0,3-0,9 s; `z-ai/glm-5.3`,
  // Nemotron y `meta/muse-glimmer-30b`, 200 en 0,2-0,8 s.
  const contesta = (estado: number): typeof fetch =>
    (async () => new Response("{}", { status: estado })) as typeof fetch;

  it("pregunta con un solo token, al modelo y con la clave", async () => {
    let pedido: { url: string; init: RequestInit } | null = null;
    const conseguir = (async (url: string, init: RequestInit) => {
      pedido = { url, init };
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    await puedeUsar({ apiKey: "clave", baseURL: "https://integrate.api.nvidia.com/v1/", modelo: "z-ai/glm-5.3", conseguir });

    expect(pedido!.url).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
    expect((pedido!.init.headers as Record<string, string>)["authorization"]).toBe("Bearer clave");
    const cuerpo = JSON.parse(String(pedido!.init.body)) as { model: string; max_tokens: number; stream: boolean };
    expect(cuerpo).toMatchObject({ model: "z-ai/glm-5.3", max_tokens: 1, stream: false });
  });

  it("404 es que no; 2xx, que si", async () => {
    expect(await puedeUsar({ apiKey: "k", modelo: "meta/codellama-70b", conseguir: contesta(404) })).toBe(false);
    expect(await puedeUsar({ apiKey: "k", modelo: "z-ai/glm-5.3", conseguir: contesta(200) })).toBe(true);
  });

  it("lo demas no se sabe, y no se le niega el modelo a nadie por eso", async () => {
    // Un 429 o un 503 dicen algo del proveedor, no de la cuenta.
    expect(await puedeUsar({ apiKey: "k", modelo: "m", conseguir: contesta(429) })).toBe(null);
    expect(await puedeUsar({ apiKey: "k", modelo: "m", conseguir: contesta(503) })).toBe(null);
    const sinRed = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await puedeUsar({ apiKey: "k", modelo: "m", conseguir: sinRed })).toBe(null);
  });
});
