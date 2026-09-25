/**
 * La lista de modelos que ofrece el selector de la ventana.
 *
 * Sale del proveedor (`GET <base>/models`, una llamada de metadatos: no gasta
 * tokens) y no de una tabla escrita aqui, que caducaria mintiendo como la de
 * precios (ver `uso.ts`). Si la persona quiere una lista corta y a su gusto, la
 * pone en `ESCUADRON_MODELOS`, separada por comas, y entonces no se pregunta.
 */

/**
 * Lo que por el nombre se ve que no conversa: embeddings, guardias de
 * contenido, modelos de recompensa, lectores de documentos.
 *
 * [SUPUESTO: por el nombre, no por lo que dice el proveedor, que no lo dice.]
 * [medido, 24-09-2026] La clave de NVIDIA ve 82 modelos: esto quita 16 y quedan 66.
 * Uno que se cuele y no sepa usar herramientas no rompe nada: su turno acaba en
 * el error del proveedor, dicho en la ventana.
 */
const NO_CONVERSAN = /embed|rerank|guard|safety|reward|parse|clip|whisper|tts|asr/i;

/** Los que se ofrecen: sin los que no conversan, sin repetidos y en orden. */
export function elegibles(ids: string[]): string[] {
  return [...new Set(ids.filter((id) => !NO_CONVERSAN.test(id)))].sort();
}

/** La lista de `ESCUADRON_MODELOS`, tal cual la escribio la persona, o null si no hay. */
export function listaDelEntorno(texto: string | undefined): string[] | null {
  const ids = [...new Set((texto ?? "").split(",").map((id) => id.trim()).filter(Boolean))];
  return ids.length ? ids : null;
}

export interface OpcionesDeLista {
  apiKey: string;
  /** Sin esto, el de OpenAI, como hace el cliente de `modelo.ts`. */
  baseURL?: string | undefined;
  /** `ESCUADRON_MODELOS`. Si trae algo, manda y no se pregunta al proveedor. */
  entorno?: string | undefined;
  /** Se cambia en las pruebas. */
  conseguir?: typeof fetch;
}

export async function listarModelos(opciones: OpcionesDeLista): Promise<string[]> {
  const delEntorno = listaDelEntorno(opciones.entorno);
  if (delEntorno) return delEntorno;

  const base = (opciones.baseURL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const conseguir = opciones.conseguir ?? fetch;
  const res = await conseguir(`${base}/models`, {
    headers: { authorization: `Bearer ${opciones.apiKey}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`el proveedor contesto ${res.status} al pedir la lista de modelos`);
  const cuerpo = (await res.json()) as { data?: unknown };
  if (!Array.isArray(cuerpo.data)) throw new Error("el proveedor no devolvio una lista de modelos");
  const ids = cuerpo.data
    .map((m: unknown) => (typeof m === "object" && m !== null ? (m as { id?: unknown }).id : undefined))
    .filter((id): id is string => typeof id === "string");
  return elegibles(ids);
}
