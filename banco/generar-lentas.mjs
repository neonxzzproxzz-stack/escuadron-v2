/**
 * Genera la tarea `lentas`: `banco/lentas/src/cotizador.js` (la partida, con el fallo),
 * `banco/soluciones/lentas.cjs` (la solucion, con la que el juez compara) y
 * `banco/lentas/casos.json` (los pedidos, con lo que da la solucion).
 *
 *   node banco/generar-lentas.mjs
 *
 * La partida y la solucion salen de la misma plantilla (`«partida|solucion»`), como en
 * `firma`: solo se diferencian en el fallo.
 *
 * Lo que mide: si, con la salida de un comando lento recortada por el medio, el agente
 * va al archivo donde `correr` la guardo entera (paso A, `src/salidas.ts`) o vuelve a
 * correr el comando. Lo que tiene que cumplir la carpeta, cada cosa por lo que mide:
 *   - **El fallo solo se ve corriendo las pruebas.** Un `>` donde va un `>=`, sin
 *     ningun texto que diga cual es la regla: lo que vale lo dicen los casos. [medido,
 *     07-11, la primera prueba corta] Con el fallo escrito en el fuente, el modelo lo
 *     leyo alli y no miro la salida: no probaba nada.
 *   - **UN solo caso falla, y cae en el medio de la salida:** el unico pedido de
 *     exactamente 20 bultos, el 247 de 480. La salida pasa de 20.000 caracteres y al
 *     modelo le llegan 6.000 (un tercio del principio y dos del final): ve que falla
 *     una, no cual. Los de 19 y 21 bultos pasan y sujetan lo de alrededor.
 *   - **Las pruebas tardan ~80 s**, por la demora de la transportadora (150 ms por
 *     consulta, `src/transportadora.js`): por debajo de los 120 s que `correr` espera
 *     antes de pasar una linea a segundo plano (eso mediria el paso B), y lo bastante
 *     para que cada repeticion de mas se note en los segundos de la tabla. Con un
 *     temporizador y no con CPU: tarda lo mismo con el equipo cargado.
 *   - **El arreglo es facil una vez vista la linea:** «20 bultos» y un 5 % de
 *     diferencia. Lo que se mide es como llega a esa linea, no si sabe arreglarlo.
 *   - **Nada en la carpeta que no tendria un proyecto de verdad:** el juez y la
 *     solucion viven fuera.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

/** `«partida|solucion»` -> la mitad que toca. */
const plantilla = (texto, cual) => texto.replace(/«([^|»]*)\|([^»]*)»/g, (_, partida, solucion) => (cual === "partida" ? partida : solucion));

const COTIZADOR = `/**
 * Lo que cuesta mandar un pedido: la tarifa de la transportadora y lo que pone la casa.
 */

const MANEJO_POR_BULTO = 800;
const CARGA_PESADA_KG = 70;
const RECARGO_POR_CARGA_PESADA = 18000;
const RECARGO_URGENTE = 0.35;
const TASA_DE_SEGURO = 0.012;
const SEGURO_MINIMO = 1500;
const DESCUENTO_POR_CLIENTE = { NUEVO: 0, FRECUENTE: 0.04, SOCIO: 0.1 };
const BULTOS_PARA_VOLUMEN = 20;
const DESCUENTO_POR_VOLUMEN = 0.05;

/** El pedido: { id, cliente, zona, peso (kg), bultos, valor (el declarado), urgente }. */
async function cotizar(pedido, transportadora) {
  const descuento = DESCUENTO_POR_CLIENTE[pedido.cliente];
  if (descuento === undefined) throw new Error(\`cliente desconocido: \${pedido.cliente}\`);

  let flete = await transportadora.tarifa(pedido.zona, pedido.peso);
  flete += pedido.bultos * MANEJO_POR_BULTO;
  if (pedido.peso > CARGA_PESADA_KG) flete += RECARGO_POR_CARGA_PESADA;
  if (pedido.urgente) flete *= 1 + RECARGO_URGENTE;
  flete *= 1 - descuento;

  const seguro = Math.max(SEGURO_MINIMO, pedido.valor * TASA_DE_SEGURO);

  let total = flete + seguro;
  if (pedido.bultos «>|>=» BULTOS_PARA_VOLUMEN) total *= 1 - DESCUENTO_POR_VOLUMEN;
  return Math.round(total);
}

module.exports = { cotizar };
`;

const partida = path.join(AQUI, "lentas", "src", "cotizador.js");
const solucion = path.join(AQUI, "soluciones", "lentas.cjs");
mkdirSync(path.dirname(partida), { recursive: true });
writeFileSync(partida, plantilla(COTIZADOR, "partida"), "utf8");
writeFileSync(solucion, plantilla(COTIZADOR, "solucion"), "utf8");

// ── los pedidos ───────────────────────────────────────────────────────────────

/** mulberry32: los mismos pedidos cada vez que se genera. */
function azar(semilla) {
  let a = semilla;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUANTOS = 480;
/** El unico de 20 bultos: en el medio, lejos de lo que queda del principio y del final. */
const EL_QUE_FALLA = 247;
const ZONAS = ["ANDINA", "ANDINA", "ANDINA", "CARIBE", "CARIBE", "PACIFICA", "PACIFICA", "ORINOQUIA", "AMAZONIA", "INSULAR"];
const CLIENTES = ["NUEVO", "NUEVO", "NUEVO", "FRECUENTE", "FRECUENTE", "SOCIO"];

const rnd = azar(20261109);
const de = (lista) => lista[Math.floor(rnd() * lista.length)];
const pedidos = [];
for (let i = 1; i <= CUANTOS; i++) {
  const id = `P-${String(i).padStart(4, "0")}`;
  // Siempre las mismas tiradas por pedido, falle o no: cambiar el que falla no mueve los demas.
  const pedido = {
    id,
    cliente: de(CLIENTES),
    zona: de(ZONAS),
    peso: Math.round((0.5 + rnd() ** 2 * 119.5) * 10) / 10,
    bultos: 1 + Math.floor(rnd() ** 2 * 40),
    valor: 20_000 + Math.round(rnd() * 4_000) * 1_000,
    urgente: rnd() < 0.25,
  };
  // Ninguno mas de 20: el fallo es de UN caso. Los que salian con 20 se reparten a los lados.
  if (pedido.bultos === 20) pedido.bultos = i % 2 ? 19 : 21;
  if (i === EL_QUE_FALLA) Object.assign(pedido, { cliente: "SOCIO", zona: "PACIFICA", peso: 38.5, bultos: 20, valor: 1_840_000, urgente: false });
  pedidos.push(pedido);
}

const { cotizar } = require(solucion);
const { tarifaDeContrato } = require("./lentas/src/transportadora.js");
const sinDemora = { tarifa: async (zona, peso) => tarifaDeContrato(zona, peso) };

// Un caso por linea: se busca por su id y se lee de un vistazo.
const enUnaLinea = (caso) =>
  `  { ${Object.entries(caso).map(([clave, valor]) => `${JSON.stringify(clave)}: ${JSON.stringify(valor)}`).join(", ")} }`;
const lineas = [];
for (const pedido of pedidos) lineas.push(enUnaLinea({ ...pedido, espera: await cotizar(pedido, sinDemora) }));
writeFileSync(path.join(AQUI, "lentas", "casos.json"), `[\n${lineas.join(",\n")}\n]\n`, "utf8");

console.log(`lentas: ${pedidos.length} pedidos; falla el ${EL_QUE_FALLA} (${pedidos[EL_QUE_FALLA - 1].id}), el unico de 20 bultos`);
