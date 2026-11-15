// Proxy de medida: se pone entre escuadron y el proveedor, en 127.0.0.1, y apunta
// la hora de CADA trozo del streaming (razonamiento, texto, argumentos de que
// herramienta, `finish_reason`, `usage`, y los comentarios `:` que el SDK se traga
// y los eventos no ven). Es lo que pide «Medir» en `CLAUDE.md`, ya hecho.
//
// Sirve para dos cosas:
//   1. MEDIR que manda el proveedor y cuando: cuanto calla de verdad, si manda
//      comentarios `:` y cada cuanto. [14-11-2026] Desde el contenedor de Claude,
//      NVIDIA mandaba un `:` cada 15 s, pero ese contenedor descifra el trafico
//      con su propio proxy: solo una corrida directa dice si los pone NVIDIA.
//   2. CORTAR la conexion a proposito (`--corte`), para ver los reintentos de
//      `modelo.ts` con el proveedor de verdad, sin esperar a que se caiga la red.
//
// La clave NO la toca: reenvia la cabecera `authorization` que manda escuadron,
// y no la imprime ni la apunta.
//
// Uso (PowerShell, dos ventanas):
//   node proxy-medida.mjs                      (en 127.0.0.1:18765, hacia NVIDIA)
//   $env:OPENAI_BASE_URL = 'http://127.0.0.1:18765/v1'; node dist\cli.js "..." --dir X
// Opciones:
//   --puerto N        18765 por defecto
//   --destino URL     la OPENAI_BASE_URL de verdad (https://integrate.api.nvidia.com/v1)
//   --registro RUTA   el detalle, un JSON por linea (por defecto, en la carpeta temporal)
//   --corte MODO      ninguno (por defecto) | primera: cierra la 1.a peticion sin
//                     contestar | mitad: corta la 1.a a mitad del cuerpo, tras su
//                     primer trozo | tras-larga: tras una respuesta de mas de 60 s,
//                     corta las 2 siguientes (la 1.a con RST, la 2.a cerrando) |
//                     muda: en la 1.a respuesta con latidos `:`, le pasa los 2
//                     primeros a escuadron y al 3.o deja de pasarle nada SIN cerrar,
//                     como una conexion que muere al irse la red (lo que vigila
//                     `LATIDO_MIN`, en modelo.ts, que solo se arma tras ver uno)
//
// Reenvia con el `fetch` de Node SIN plazos (el de siempre corta a los 300 s, que
// es justo lo que se mide). Dentro del contenedor de Claude, con NODE_USE_ENV_PROXY=1.

import { appendFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: opciones } = parseArgs({
  options: {
    puerto: { type: "string", default: "18765" },
    destino: { type: "string", default: "https://integrate.api.nvidia.com/v1" },
    registro: { type: "string" },
    corte: { type: "string", default: "ninguno" },
  },
});
const MODOS = ["ninguno", "primera", "mitad", "tras-larga", "muda"];
if (!MODOS.includes(opciones.corte)) {
  console.error(`--corte tiene que ser uno de: ${MODOS.join(", ")}`);
  process.exit(2);
}
const puerto = Number(opciones.puerto);
const destino = new URL(opciones.destino.endsWith("/") ? opciones.destino : `${opciones.destino}/`);
const registro =
  opciones.registro ?? path.join(tmpdir(), `escuadron-medida-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`);
writeFileSync(registro, "");
const apuntar = (o) => appendFileSync(registro, JSON.stringify({ t: Date.now(), ...o }) + "\n");

// La clase del despachador global de Node (como `despachadorConPlazo` en
// `src/modelo.ts`), sin plazos: con NODE_USE_ENV_PROXY es la que pasa por el proxy.
await fetch("data:,");
const Clase = globalThis[Symbol.for("undici.globalDispatcher.1")]?.constructor;
if (typeof Clase !== "function") {
  console.error("Este Node no deja quitarle el plazo a su fetch: cortaria a los 300 s y la medida mentiria.");
  process.exit(1);
}
const sinPlazo = new Clase({ headersTimeout: 0, bodyTimeout: 0 });

const s = (ms) => (ms / 1000).toLocaleString("es", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
let cortesPendientes = opciones.corte === "primera" ? 1 : 0;
let cortados = 0;
let yaCorteAMitad = false;
let yaMudo = false;
/** Los latidos que se dejan pasar antes de enmudecer: sin ver uno, escuadron no vigila. */
const LATIDOS_ANTES_DE_ENMUDECER = 2;
let n = 0;

createServer(async (req, res) => {
  const id = ++n;
  const trozos = [];
  for await (const t of req) trozos.push(t);
  const cuerpo = Buffer.concat(trozos);
  const esChat = req.url.includes("chat/completions");
  apuntar({ id, tipo: "peticion", metodo: req.method, url: req.url, bytes: cuerpo.length });

  if (esChat && cortesPendientes > 0) {
    cortesPendientes--;
    cortados++;
    const conRst = opciones.corte === "tras-larga" && cortados % 2 === 1;
    const como = conRst ? "RST" : "cierre sin contestar";
    apuntar({ id, tipo: "CORTE", como });
    console.log(`#${id} CORTADA a proposito (${como})`);
    if (conRst) req.socket.resetAndDestroy();
    else req.socket.destroy();
    return;
  }
  const aMitad = opciones.corte === "mitad" && esChat && !yaCorteAMitad;
  if (aMitad) yaCorteAMitad = true;

  const empieza = Date.now();
  const resumen = { comentarios: [], ultimoContenido: empieza, mayorHueco: 0, fin: "", tokens: null, otros: 0 };
  let resp;
  try {
    resp = await fetch(new URL(req.url.replace(/^\/v1\//, ""), destino), {
      method: req.method,
      headers: {
        "content-type": req.headers["content-type"] ?? "application/json",
        ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}),
      },
      body: req.method === "GET" || req.method === "HEAD" ? undefined : cuerpo,
      dispatcher: sinPlazo,
    });
  } catch (e) {
    apuntar({ id, tipo: "fallo-al-pedir", error: String(e), code: e.cause?.code });
    console.log(`#${id} NO LLEGO al proveedor: ${e.message} (${e.cause?.code ?? "sin codigo"})`);
    res.writeHead(502).end();
    return;
  }
  apuntar({ id, tipo: "cabeceras", estado: resp.status, segundos: (Date.now() - empieza) / 1000 });
  res.writeHead(resp.status, { "content-type": resp.headers.get("content-type") ?? "text/plain" });
  res.flushHeaders();

  const contenido = (que) => {
    const ahora = Date.now();
    resumen.mayorHueco = Math.max(resumen.mayorHueco, ahora - resumen.ultimoContenido);
    resumen.ultimoContenido = ahora;
    apuntar({ id, tipo: "trozo", que });
  };
  let resto = "";
  let cortadaAMitad = false;
  let enmudecida = false;
  const mudaAqui = opciones.corte === "muda" && esChat && !yaMudo;
  let latidosPasados = 0;
  try {
    for await (const crudo of resp.body) {
      const conLatido = /(^|\n):/.test(Buffer.from(crudo).toString("utf8"));
      if (mudaAqui && conLatido && latidosPasados++ >= LATIDOS_ANTES_DE_ENMUDECER) {
        yaMudo = true;
        enmudecida = true;
        apuntar({ id, tipo: "CORTE", como: "muda: sin pasar nada mas y sin cerrar" });
        console.log(`#${id} ENMUDECIDA a proposito a los ${s(Date.now() - empieza)} s (la conexion sigue abierta)`);
        break;
      }
      res.write(crudo);
      if (aMitad) {
        // Que las cabeceras y el trozo salgan de verdad antes de cortar.
        await new Promise((listo) => setTimeout(listo, 500));
        apuntar({ id, tipo: "CORTE", como: "a mitad del cuerpo" });
        req.socket.destroy();
        cortadaAMitad = true;
        break;
      }
      resto += Buffer.from(crudo).toString("utf8");
      let i;
      while ((i = resto.indexOf("\n\n")) >= 0) {
        const evento = resto.slice(0, i);
        resto = resto.slice(i + 2);
        for (const linea of evento.split("\n")) {
          if (linea.startsWith(":")) {
            resumen.comentarios.push(Date.now());
            apuntar({ id, tipo: "comentario", crudo: linea.slice(0, 200) });
            continue;
          }
          if (!linea.startsWith("data:")) {
            if (linea.trim()) {
              resumen.otros++;
              apuntar({ id, tipo: "otra-linea", crudo: linea.slice(0, 200) });
            }
            continue;
          }
          const dato = linea.slice(5).trim();
          if (dato === "[DONE]") {
            apuntar({ id, tipo: "DONE" });
            continue;
          }
          let j;
          try {
            j = JSON.parse(dato);
          } catch {
            contenido(`crudo:${dato.slice(0, 200)}`);
            continue;
          }
          const c = j.choices?.[0];
          const d = c?.delta ?? {};
          const tipos = [];
          const pensado = d.reasoning_content ?? d.reasoning;
          if (pensado) tipos.push(`razonamiento:${pensado.length}`);
          if (d.content) tipos.push(`texto:${d.content.length}`);
          for (const tc of d.tool_calls ?? []) {
            tipos.push(`args[${tc.index}${tc.function?.name ? ":" + tc.function.name : ""}]:${tc.function?.arguments?.length ?? 0}`);
          }
          if (c?.finish_reason) {
            tipos.push(`fin:${c.finish_reason}`);
            resumen.fin = c.finish_reason;
          }
          if (j.usage) {
            tipos.push(`usage:${JSON.stringify(j.usage)}`);
            resumen.tokens = j.usage.completion_tokens ?? null;
          }
          if (tipos.length) contenido(tipos.join(" "));
          else apuntar({ id, tipo: "trozo-vacio", crudo: dato.slice(0, 200) });
        }
      }
    }
    if (!cortadaAMitad && !enmudecida) apuntar({ id, tipo: "fin-del-cuerpo", segundos: (Date.now() - empieza) / 1000 });
  } catch (e) {
    // El proveedor (o la red) corto a mitad: se le pasa el corte a escuadron tal
    // cual, cerrando su conexion, en vez de acabarle la respuesta como si nada.
    apuntar({ id, tipo: "fallo-en-el-cuerpo", error: String(e), code: e.cause?.code ?? e.code });
    console.log(`#${id} SE CORTO a mitad, a los ${s(Date.now() - empieza)} s: ${e.message} (${e.cause?.code ?? e.code ?? "sin codigo"})`);
    req.socket.destroy();
    return;
  }
  if (cortadaAMitad) {
    console.log(`#${id} CORTADA a proposito a mitad del cuerpo`);
    return;
  }
  if (enmudecida) {
    // Ni `end` ni `destroy`: que escuadron se de cuenta solo. Se apunta cuando suelta.
    req.socket.once("close", () => {
      apuntar({ id, tipo: "escuadron-solto", segundos: (Date.now() - empieza) / 1000 });
      console.log(`#${id} escuadron solto la conexion muda a los ${s(Date.now() - empieza)} s`);
    });
    return;
  }
  res.end();

  const dur = Date.now() - empieza;
  resumen.mayorHueco = Math.max(resumen.mayorHueco, Date.now() - resumen.ultimoContenido);
  const com = resumen.comentarios;
  const intervalos = com.slice(1).map((t, k) => t - com[k]);
  const partes = [
    `#${id} ${req.method} ${req.url} ${resp.status}`,
    `${s(dur)} s`,
    `mayor hueco sin contenido ${s(resumen.mayorHueco)} s`,
    com.length
      ? `${com.length} comentarios ':'` +
        (intervalos.length ? ` cada ${s(Math.min(...intervalos))}–${s(Math.max(...intervalos))} s` : "")
      : "NINGUN comentario ':'",
  ];
  if (resumen.fin) partes.push(`fin ${resumen.fin}`);
  if (resumen.tokens !== null) partes.push(`${resumen.tokens.toLocaleString("es")} tokens de salida`);
  if (resumen.otros) partes.push(`${resumen.otros} lineas desconocidas (mira el registro)`);
  console.log(partes.join(" · "));
  if (opciones.corte === "tras-larga" && dur > 60_000 && cortados === 0) cortesPendientes = 2;
}).listen(puerto, "127.0.0.1", () => {
  console.log(`Escuchando en http://127.0.0.1:${puerto}/v1 -> ${destino.href} · corte: ${opciones.corte}`);
  console.log(`Detalle: ${registro}`);
  console.log(`En la otra ventana: $env:OPENAI_BASE_URL = 'http://127.0.0.1:${puerto}/v1'`);
});
