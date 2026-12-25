/**
 * Lo que cuesta un turno, en tokens.
 *
 * Por que hacia falta: este proyecto decide midiendo, y el banco daba pasos y
 * segundos pero no dinero. Sin esto no se pueden comparar dos proveedores por
 * lo unico que al final decide cual se usa.
 *
 * Dos reglas de honestidad, y las dos son el motivo de que esto sea un modulo
 * y no cuatro lineas sueltas:
 *
 * 1. **Si el proveedor no manda el uso, se DICE.** No se estima contando
 *    caracteres ni se ensena un 0. Un numero inventado en una tabla que luego
 *    se copia al handoff es peor que una casilla vacia, porque nadie vuelve a
 *    comprobarlo.
 * 2. **Si un paso no lo mando y otros si, el total va marcado como PARCIAL.**
 *    Sumar lo que hay y callarse el hueco convierte un total incompleto en uno
 *    que parece completo.
 *
 * Y el precio no se adivina: sale de `ESCUADRON_PRECIOS`, que pone el usuario.
 * Las tarifas cambian y son distintas en cada proveedor; una tabla escrita aqui
 * caduca sin avisar y miente con cara de dato.
 */

/** Los tokens de una llamada. Los desgloses solo si el proveedor los manda. */
export interface Uso {
  entrada: number;
  salida: number;
  total: number;
  /** Los de razonamiento, si se desglosan. DeepSeek los manda. */
  razonamiento?: number;
  /** Entrada servida de cache: cuesta menos, o nada. */
  cacheados?: number;
}

const entero = (valor: unknown): number | null =>
  typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? Math.round(valor) : null;

/**
 * El `usage` que manda el proveedor, o null si no vino o no se entiende.
 *
 * Defensivo a proposito: los nombres cambian entre proveedores y un campo raro
 * no puede tumbar un turno. Lo que no se entiende se trata como "no lo dijo",
 * que es la verdad.
 */
export function deLaRespuesta(crudo: unknown): Uso | null {
  if (!crudo || typeof crudo !== "object") return null;
  const u = crudo as Record<string, unknown>;

  const entrada = entero(u["prompt_tokens"]) ?? entero(u["input_tokens"]);
  const salida = entero(u["completion_tokens"]) ?? entero(u["output_tokens"]);
  if (entrada === null && salida === null) return null;

  const suma = (entrada ?? 0) + (salida ?? 0);
  const uso: Uso = {
    entrada: entrada ?? 0,
    salida: salida ?? 0,
    total: entero(u["total_tokens"]) ?? suma,
  };

  const detalleSalida = u["completion_tokens_details"] as Record<string, unknown> | undefined;
  const razonamiento = entero(detalleSalida?.["reasoning_tokens"]);
  if (razonamiento !== null) uso.razonamiento = razonamiento;

  // Dos formas de decir lo mismo: OpenAI lo mete en un detalle y DeepSeek lo
  // manda suelto. Se aceptan las dos porque los dos se han usado aqui.
  const detalleEntrada = u["prompt_tokens_details"] as Record<string, unknown> | undefined;
  const cacheados = entero(detalleEntrada?.["cached_tokens"]) ?? entero(u["prompt_cache_hit_tokens"]);
  if (cacheados !== null) uso.cacheados = cacheados;

  return uso;
}

/**
 * Suma lo de todos los pasos de un turno, contando los que no dijeron nada.
 *
 * El hueco se cuenta a proposito: un total al que le faltan tres pasos no es un
 * total, y quien lo lea tiene derecho a saberlo.
 */
export class Contador {
  private suma: Uso | null = null;
  /** Pasos que no trajeron uso. Si hay alguno, el total es parcial. */
  sinDatos = 0;

  anadir(uso: Uso | null): void {
    // [medido, 4 pruebas vistas en rojo] Tratar el hueco como un cero rompe las
    // dos capas a la vez: el total deja de ser `null` cuando nadie informo, y
    // un turno al que le falta un paso deja de salir como PARCIAL. O sea, la
    // tabla parece completa y no lo esta.
    if (!uso) {
      this.sinDatos++;
      return;
    }
    if (!this.suma) {
      this.suma = { ...uso };
      return;
    }
    const juntos: Uso = {
      entrada: this.suma.entrada + uso.entrada,
      salida: this.suma.salida + uso.salida,
      total: this.suma.total + uso.total,
    };
    const razonamiento = (this.suma.razonamiento ?? 0) + (uso.razonamiento ?? 0);
    if (razonamiento) juntos.razonamiento = razonamiento;
    if (this.suma.cacheados !== undefined || uso.cacheados !== undefined) {
      juntos.cacheados = (this.suma.cacheados ?? 0) + (uso.cacheados ?? 0);
    }
    this.suma = juntos;
  }

  /** Lo sumado, o null si NINGUN paso lo dijo. */
  get total(): Uso | null {
    return this.suma;
  }

  /** Hay numeros, pero les falta algun paso. */
  get parcial(): boolean {
    return this.suma !== null && this.sinDatos > 0;
  }
}

/** Precio por MILLON de tokens, tal y como lo pone el usuario. */
export interface Precio {
  entrada: number;
  salida: number;
}

/**
 * El precio de ese modelo, si el usuario lo ha puesto. Si no, null.
 *
 * En `ESCUADRON_PRECIOS`, por modelo y por millon de tokens:
 *
 *   ESCUADRON_PRECIOS={"deepseek-v4.1-flash":{"entrada":0.14,"salida":0.28}}
 *
 * No hay tabla por defecto y no la va a haber: las tarifas cambian, cada
 * proveedor cobra lo suyo, y un precio caducado escrito aqui saldria en una
 * tabla del handoff como si fuera un dato medido.
 */
export function precioDe(modelo: string, entorno: NodeJS.ProcessEnv = process.env): Precio | null {
  const crudo = entorno["ESCUADRON_PRECIOS"];
  if (!crudo) return null;
  let tabla: unknown;
  try {
    tabla = JSON.parse(crudo);
  } catch {
    return null; // un JSON roto no tumba el turno: se queda sin precio y ya
  }
  if (!tabla || typeof tabla !== "object") return null;

  // Se acepta la coincidencia exacta y, si no, la entrada cuyo nombre sea
  // prefijo del modelo: los proveedores le anaden sufijos (`:free`, `-a12b`) y
  // obligar a clavarlos es garantizar que nadie ponga precios.
  const entradas = Object.entries(tabla as Record<string, unknown>);
  const suyo =
    entradas.find(([nombre]) => nombre === modelo) ??
    entradas.find(([nombre]) => modelo.startsWith(nombre));
  if (!suyo) return null;

  const valor = suyo[1] as Record<string, unknown> | null;
  const entrada = entero(valor?.["entrada"] ?? valor?.["input"]);
  const salida = entero(valor?.["salida"] ?? valor?.["output"]);
  if (entrada === null && salida === null) {
    // Puede ser decimal: `entero` redondea, asi que se reintenta en crudo.
    const e = Number(valor?.["entrada"] ?? valor?.["input"]);
    const s = Number(valor?.["salida"] ?? valor?.["output"]);
    if (!Number.isFinite(e) || !Number.isFinite(s)) return null;
    return { entrada: e, salida: s };
  }
  const e = Number(valor?.["entrada"] ?? valor?.["input"] ?? 0);
  const s = Number(valor?.["salida"] ?? valor?.["output"] ?? 0);
  return { entrada: Number.isFinite(e) ? e : 0, salida: Number.isFinite(s) ? s : 0 };
}

/** Lo que cuesta ese uso con ese precio, en dolares. */
export function cuestaEnDolares(uso: Uso, precio: Precio): number {
  return (uso.entrada * precio.entrada + uso.salida * precio.salida) / 1_000_000;
}

/**
 * La linea para una persona. Nunca finge: si no hay datos, lo dice.
 *
 * Se separa del pintado de la CLI porque el banco tiene que contarlo IGUAL: dos
 * sitios que describen lo mismo con palabras distintas acaban en dos tablas que
 * no se pueden comparar.
 */
export function describir(contador: Contador, modelo = "", entorno: NodeJS.ProcessEnv = process.env): string {
  const uso = contador.total;
  if (!uso) return "tokens: el proveedor no los dijo";

  const trozos = [`${uso.total.toLocaleString("es")} tokens`, `${uso.entrada.toLocaleString("es")} de entrada`, `${uso.salida.toLocaleString("es")} de salida`];
  if (uso.razonamiento) trozos.push(`${uso.razonamiento.toLocaleString("es")} de razonamiento`);
  if (uso.cacheados) trozos.push(`${uso.cacheados.toLocaleString("es")} de cache`);

  let linea = trozos.join(", ");
  const precio = modelo ? precioDe(modelo, entorno) : null;
  if (precio) linea += `  ·  $${cuestaEnDolares(uso, precio).toFixed(4)}`;
  if (contador.parcial) {
    linea += `  (PARCIAL: ${contador.sinDatos} paso(s) sin datos del proveedor)`;
  }
  return linea;
}

/**
 * La linea para cuando se corta con Ctrl+C a mitad de turno.
 *
 * La de `describir`, con una diferencia que no es cosmetica: si habia una
 * peticion al modelo en marcha, el proveedor puede haberla cobrado y no ha
 * dicho cuanto. Se dice que esa no entra, porque si no un total incompleto
 * pasa por completo. Y si no llego a contestar nada, "no se sabe": nunca un 0.
 */
export function describirAlCortar(
  contador: Contador,
  pidiendo: boolean,
  modelo = "",
  entorno: NodeJS.ProcessEnv = process.env,
): string {
  if (!pidiendo) return describir(contador, modelo, entorno);
  if (!contador.total && contador.sinDatos === 0) {
    return "tokens: no se sabe; se corto antes de que el proveedor contestara nada";
  }
  return `${describir(contador, modelo, entorno)}  (sin contar la peticion que se corto)`;
}
