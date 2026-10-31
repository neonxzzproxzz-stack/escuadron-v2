/**
 * Genera la tarea `firma`: `banco/firma/src/facturacion.ts`, el archivo de partida,
 * y `banco/soluciones/firma.ts`, la solucion con la que lo compara el juez.
 *
 *   node banco/generar-firma.mjs
 *
 * Salen los dos de la misma plantilla (`«partida|solucion»`), para que solo se
 * diferencien en la moneda: sin eso, el juez compararia tambien lo que se desvio al
 * escribir la solucion a mano.
 *
 * Lo que mide: cambiar la firma de una funcion cuando sus usos no estan todos a la
 * vista. Lo que tiene que cumplir el archivo, cada cosa por lo que mide:
 *   - **Todo en UN archivo.** Los errores tras editar solo miran el archivo editado:
 *     aqui se les da su mejor caso. Si aqui no ayudan, no ayudan.
 *   - **Usos que buscar el nombre no enseña:** `pintar` (un alias), `PRESENTAR.monto`
 *     (un objeto), `c.pinta` (una tabla de columnas), `.map(filaDeDetalle)` y una
 *     cadena de funciones sin la moneda a mano. El compilador los ve todos; `buscar`,
 *     un salto cada vez, y solo las primeras 6 coincidencias de cada archivo.
 *   - **Tres usos sueltos entre el relleno, en funciones sin cara de dinero**
 *     (`avisoDeVencimiento`, `certificadoDeRetencion`, `constanciaDeIca`). Cuestan
 *     una edicion si se sabe de ellos, y son lo que se pasa por alto.
 *   - **Tiene que caber en el presupuesto.** [medido, 31-10, una corrida por brazo] Con
 *     tres cadenas largas mas, Nemotron agoto los 24 pasos con y sin aviso (va a una
 *     edicion por paso, leyendo antes cada trozo) y la tarea solo media eso.
 *   - **Un fallo callado para lo visible:** `comprobar.ts` solo pasa por
 *     `emitirFactura` y en pesos, como un proyecto con pocas pruebas. Los demas
 *     caminos los mira el juez, que el agente no ve.
 *   - **Mas de 800 lineas:** `leer_archivo` no lo da de una vez, y el relleno separa
 *     los usos entre si.
 *   - **Una sola moneda posible en cada sitio y sin mas trampas:** lo que falle tiene
 *     que ser no ver un uso, no otra cosa.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));

// ── el relleno: lo que tendria un archivo asi, sin un solo monto pintado ──────

const CIUDADES = [
  ["05001", "Medellin", "Antioquia"], ["05088", "Bello", "Antioquia"], ["05266", "Envigado", "Antioquia"],
  ["05360", "Itagui", "Antioquia"], ["05615", "Rionegro", "Antioquia"], ["08001", "Barranquilla", "Atlantico"],
  ["08758", "Soledad", "Atlantico"], ["11001", "Bogota", "Cundinamarca"], ["13001", "Cartagena", "Bolivar"],
  ["15001", "Tunja", "Boyaca"], ["15238", "Duitama", "Boyaca"], ["15759", "Sogamoso", "Boyaca"],
  ["17001", "Manizales", "Caldas"], ["18001", "Florencia", "Caqueta"], ["19001", "Popayan", "Cauca"],
  ["20001", "Valledupar", "Cesar"], ["23001", "Monteria", "Cordoba"], ["25175", "Chia", "Cundinamarca"],
  ["25269", "Facatativa", "Cundinamarca"], ["25307", "Girardot", "Cundinamarca"], ["25754", "Soacha", "Cundinamarca"],
  ["25899", "Zipaquira", "Cundinamarca"], ["27001", "Quibdo", "Choco"], ["41001", "Neiva", "Huila"],
  ["44001", "Riohacha", "La Guajira"], ["47001", "Santa Marta", "Magdalena"], ["50001", "Villavicencio", "Meta"],
  ["52001", "Pasto", "Narino"], ["54001", "Cucuta", "Norte de Santander"], ["63001", "Armenia", "Quindio"],
  ["66001", "Pereira", "Risaralda"], ["66170", "Dosquebradas", "Risaralda"], ["68001", "Bucaramanga", "Santander"],
  ["68276", "Floridablanca", "Santander"], ["68307", "Giron", "Santander"], ["70001", "Sincelejo", "Sucre"],
  ["73001", "Ibague", "Tolima"], ["76001", "Cali", "Valle del Cauca"], ["76109", "Buenaventura", "Valle del Cauca"],
  ["76520", "Palmira", "Valle del Cauca"], ["76834", "Tulua", "Valle del Cauca"], ["85001", "Yopal", "Casanare"],
];

const ACTIVIDADES = [
  [1011, "procesamiento de carne"], [1051, "productos lacteos"], [1081, "productos de panaderia"],
  [1311, "preparacion de fibras textiles"], [1410, "confeccion de prendas de vestir"], [1521, "calzado de cuero"],
  [1610, "aserrado de madera"], [1811, "actividades de impresion"], [2011, "sustancias quimicas basicas"],
  [2100, "productos farmaceuticos"], [2229, "articulos de plastico"], [2310, "vidrio"],
  [2511, "estructuras metalicas"], [2610, "componentes electronicos"], [2750, "aparatos domesticos"],
  [2811, "motores y turbinas"], [3110, "muebles"], [3250, "instrumentos medicos"],
  [3511, "generacion de energia"], [3600, "captacion de agua"], [3811, "recoleccion de desechos"],
  [4111, "construccion de edificios residenciales"], [4210, "construccion de carreteras"], [4321, "instalaciones electricas"],
  [4390, "acabados de construccion"], [4511, "comercio de vehiculos nuevos"], [4530, "partes para vehiculos"],
  [4631, "comercio al por mayor de alimentos"], [4645, "productos farmaceuticos al por mayor"], [4711, "comercio no especializado"],
  [4719, "comercio de articulos varios"], [4731, "combustibles"], [4741, "equipos de computo"],
  [4752, "articulos de ferreteria"], [4771, "prendas de vestir al detal"], [4923, "transporte de carga"],
  [5210, "almacenamiento"], [5320, "mensajeria"], [5511, "hoteles"], [5611, "restaurantes"],
  [5811, "edicion de libros"], [6010, "radiodifusion"], [6110, "telecomunicaciones"], [6201, "desarrollo de software"],
  [6311, "procesamiento de datos"], [6810, "actividades inmobiliarias"], [6910, "actividades juridicas"],
  [6920, "contabilidad y auditoria"], [7020, "consultoria de gestion"], [7110, "arquitectura e ingenieria"],
  [7310, "publicidad"], [7490, "actividades profesionales varias"], [7710, "alquiler de vehiculos"],
  [7911, "agencias de viajes"], [8010, "seguridad privada"], [8121, "limpieza de edificios"],
  [8299, "servicios de apoyo a empresas"], [8559, "educacion no formal"], [8621, "practica medica"],
  [8690, "otras actividades de salud"], [9311, "gestion de instalaciones deportivas"], [9511, "reparacion de computadores"],
  [9602, "peluqueria"], [9609, "otros servicios personales"],
];

const reglasDeRetencion = ACTIVIDADES.flatMap(([ciiu, nombre], i) => {
  const tarifa = [0.01, 0.015, 0.025, 0.035, 0.04, 0.06, 0.1, 0.11][i % 8];
  const minimo = [0, 271_000, 677_000, 1_145_000, 2_710_000][i % 5];
  return [
    `// CIIU ${ciiu}: ${nombre}`,
    `function retencionCiiu${ciiu}(base: number): number {`,
    `  const tarifa = ${tarifa};`,
    `  return base >= ${minimo} ? Math.round(base * tarifa) : 0;`,
    "}",
    "",
  ];
});

const tablaDeRetencion = [
  "const REGLAS_DE_RETENCION: Record<number, (base: number) => number> = {",
  ...ACTIVIDADES.map(([ciiu]) => `  ${ciiu}: retencionCiiu${ciiu},`),
  "};",
];

const tablaDeCiudades = [
  "export const CIUDADES: Ciudad[] = [",
  ...CIUDADES.map(([codigo, nombre, departamento]) =>
    `  { codigo: "${codigo}", nombre: "${nombre}", departamento: "${departamento}" },`),
  "];",
];

const reglasDeIca = CIUDADES.flatMap(([codigo, nombre], i) => {
  const industria = (2 + (i % 7) * 0.7).toFixed(1);
  const comercio = (3 + (i % 9) * 0.6).toFixed(1);
  const servicios = (4 + (i % 6) * 0.9).toFixed(1);
  return [
    `// ICA de ${nombre}, por mil`,
    `function icaDe${codigo}(actividad: Actividad, base: number): number {`,
    `  const tarifas: Record<Actividad, number> = { industria: ${industria}, comercio: ${comercio}, servicios: ${servicios} };`,
    "  return Math.round((base * tarifas[actividad]) / 1000);",
    "}",
    "",
  ];
});

const tablaDeIca = [
  "const REGLAS_DE_ICA: Record<string, (actividad: Actividad, base: number) => number> = {",
  ...CIUDADES.map(([codigo]) => `  "${codigo}": icaDe${codigo},`),
  "};",
];

// ── la plantilla: «lo de la partida|lo de la solucion» ───────────────────────

const PLANTILLA = `// Facturacion de la empresa: documentos, lotes y reportes.

export type Moneda = "COP" | "USD" | "EUR";

export interface FormatoDeMoneda {
  simbolo: string;
  decimales: number;
  miles: string;
  decimal: string;
}

export const FORMATOS_DE_MONEDA: Record<Moneda, FormatoDeMoneda> = {
  COP: { simbolo: "$", decimales: 0, miles: ".", decimal: "," },
  USD: { simbolo: "US$", decimales: 2, miles: ",", decimal: "." },
  EUR: { simbolo: "EUR", decimales: 2, miles: ".", decimal: "," },
};

export interface Linea {
  descripcion: string;
  cantidad: number;
  precio: number;
  /** 0.19 es el 19 %. */
  iva: number;
  /** 0.1 es el 10 %. */
  descuento: number;
}

export interface Cliente {
  nombre: string;
  nit: string;
  ciudad: string;
}

export interface Pago {
  fecha: string;
  medio: string;
  valor: number;
}

export interface Documento {
  numero: string;
  fecha: string;
  cliente: Cliente;
  moneda: Moneda;
  lineas: Linea[];
  pagos: Pago[];
  /** Sobre el subtotal: 0.025 es el 2,5 %. */
  retencion: number;
}

export interface Lote {
  nombre: string;
  mes: string;
  moneda: Moneda;
  documentos: Documento[];
}

export interface Ciudad {
  codigo: string;
  nombre: string;
  departamento: string;
}

export type Actividad = "industria" | "comercio" | "servicios";

// ── formatos ────────────────────────────────────────────────────────────────

function pintarMonto(valor: number, formato: FormatoDeMoneda): string {
  const [entero, fraccion] = Math.abs(valor).toFixed(formato.decimales).split(".");
  const agrupado = entero.replace(/\\B(?=(\\d{3})+(?!\\d))/g, formato.miles);
  const signo = valor < 0 ? "-" : "";
  return \`\${signo}\${formato.simbolo} \${agrupado}\${fraccion ? formato.decimal + fraccion : ""}\`;
}

export function formatearPrecio(valor: number«|, moneda: Moneda»): string {
  return pintarMonto(valor, FORMATOS_DE_MONEDA«.COP|[moneda]»);
}

export function formatearEntero(valor: number): string {
  return String(Math.round(valor)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ".");
}

export function formatearPorcentaje(valor: number): string {
  return \`\${(valor * 100).toFixed(1)} %\`;
}

export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split("-");
  return \`\${dia}/\${mes}/\${anio}\`;
}

const PRESENTAR = {
  monto: formatearPrecio,
  entero: formatearEntero,
  porcentaje: formatearPorcentaje,
  fecha: fechaCorta,
};

// ── cuentas ─────────────────────────────────────────────────────────────────

export function netoDeLinea(linea: Linea): number {
  return linea.cantidad * linea.precio * (1 - linea.descuento);
}

export function subtotalDe(doc: Documento): number {
  return doc.lineas.reduce((suma, linea) => suma + netoDeLinea(linea), 0);
}

export function ivaDe(doc: Documento): number {
  return doc.lineas.reduce((suma, linea) => suma + netoDeLinea(linea) * linea.iva, 0);
}

export function retencionDe(doc: Documento): number {
  return subtotalDe(doc) * doc.retencion;
}

export function totalDe(doc: Documento): number {
  return subtotalDe(doc) + ivaDe(doc) - retencionDe(doc);
}

export function pagadoDe(doc: Documento): number {
  return doc.pagos.reduce((suma, pago) => suma + pago.valor, 0);
}

export function saldoDe(doc: Documento): number {
  return totalDe(doc) - pagadoDe(doc);
}

export function porcentajePagado(doc: Documento): number {
  const total = totalDe(doc);
  return total === 0 ? 0 : pagadoDe(doc) / total;
}

// ── ciudades ────────────────────────────────────────────────────────────────

@@CIUDADES@@

export function ciudadPorCodigo(codigo: string): Ciudad | undefined {
  return CIUDADES.find((ciudad) => ciudad.codigo === codigo);
}

export function ciudadesDe(departamento: string): Ciudad[] {
  return CIUDADES.filter((ciudad) => ciudad.departamento === departamento);
}

// ── validaciones ────────────────────────────────────────────────────────────

const PESOS_DEL_NIT = [71, 67, 59, 53, 47, 43, 41, 37, 29, 23, 19, 17, 13, 7, 3];

export function digitoDeVerificacion(nit: string): number {
  const digitos = nit.replace(/\\D/g, "").padStart(15, "0").split("").map(Number);
  const suma = digitos.reduce((total, digito, i) => total + digito * PESOS_DEL_NIT[i], 0);
  const resto = suma % 11;
  return resto < 2 ? resto : 11 - resto;
}

export function nitValido(nit: string): boolean {
  const partes = nit.split("-");
  if (partes.length !== 2) return false;
  return digitoDeVerificacion(partes[0]) === Number(partes[1]);
}

export function correoValido(correo: string): boolean {
  return /^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(correo);
}

export function telefonoValido(telefono: string): boolean {
  return /^3\\d{9}$/.test(telefono.replace(/\\D/g, ""));
}

export function avisoDeVencimiento(doc: Documento, dias: number): string {
  const estado = dias > 30 ? "en mora" : "al dia";
  return \`\${doc.cliente.nombre}: la factura \${doc.numero} va \${estado} y debe \${PRESENTAR.monto(saldoDe(doc)«|, doc.moneda»)}\`;
}

// ── la factura ──────────────────────────────────────────────────────────────

function encabezado(titulo: string, doc: Documento): string[] {
  return [
    titulo,
    \`No. \${doc.numero}  Fecha: \${fechaCorta(doc.fecha)}\`,
    \`Cliente: \${doc.cliente.nombre} (NIT \${doc.cliente.nit}), \${doc.cliente.ciudad}\`,
    "-".repeat(68),
  ];
}

function filaDeDetalle(linea: Linea«|, moneda: Moneda»): string {
  const nombre = linea.descripcion.padEnd(28).slice(0, 28);
  const cantidad = formatearEntero(linea.cantidad).padStart(5);
  const precio = formatearPrecio(linea.precio«|, moneda»).padStart(16);
  const neto = formatearPrecio(netoDeLinea(linea)«|, moneda»).padStart(16);
  return \`\${nombre} \${cantidad} \${precio} \${neto}\`;
}

function pieDeFactura(doc: Documento): string[] {
  return [
    "-".repeat(68),
    \`Subtotal:  \${formatearPrecio(subtotalDe(doc)«|, doc.moneda»)}\`,
    \`IVA:       \${formatearPrecio(ivaDe(doc)«|, doc.moneda»)}\`,
    \`Retencion: \${formatearPrecio(retencionDe(doc)«|, doc.moneda»)}\`,
    \`Total:     \${formatearPrecio(totalDe(doc)«|, doc.moneda»)}\`,
  ];
}

export function emitirFactura(doc: Documento): string {
  return [
    ...encabezado("FACTURA DE VENTA", doc),
    ...doc.lineas.map(«filaDeDetalle|(linea) => filaDeDetalle(linea, doc.moneda)»),
    ...pieDeFactura(doc),
  ].join("\\n");
}

// ── retencion por actividad ─────────────────────────────────────────────────

@@RETENCION@@
@@TABLA_RETENCION@@

export function retencionPorActividad(ciiu: number, base: number): number {
  const regla = REGLAS_DE_RETENCION[ciiu];
  if (!regla) throw new Error(\`No hay regla de retencion para el CIIU \${ciiu}\`);
  return regla(base);
}

export function actividadesConRetencion(): number[] {
  return Object.keys(REGLAS_DE_RETENCION).map(Number).sort((a, b) => a - b);
}

export function certificadoDeRetencion(doc: Documento, anio: number): string {
  const pintar = «formatearPrecio|(valor: number) => formatearPrecio(valor, doc.moneda)»;
  return [
    \`Certificado \${anio} para \${doc.cliente.nombre}\`,
    \`Base: \${pintar(subtotalDe(doc))}\`,
    \`Retenido: \${pintar(retencionDe(doc))}\`,
  ].join("\\n");
}

// ── notas y cuentas de cobro ────────────────────────────────────────────────

export function notaCredito(doc: Documento, motivo: string): string {
  const pintar = «formatearPrecio|(valor: number) => formatearPrecio(valor, doc.moneda)»;
  const salida = [...encabezado("NOTA CREDITO", doc), \`Motivo: \${motivo}\`];
  for (const linea of doc.lineas) {
    salida.push(\`  Devuelve \${linea.descripcion}: \${pintar(-netoDeLinea(linea))}\`);
  }
  salida.push(\`IVA devuelto: \${pintar(-ivaDe(doc))}\`);
  salida.push(\`Total a favor: \${pintar(-totalDe(doc))}\`);
  salida.push(\`Saldo tras la nota: \${pintar(saldoDe(doc) - totalDe(doc))}\`);
  return salida.join("\\n");
}

export function cuentaDeCobro(doc: Documento): string {
  const netos = doc.lineas.map(netoDeLinea).map(«formatearPrecio|(neto) => formatearPrecio(neto, doc.moneda)»);
  return [
    ...encabezado("CUENTA DE COBRO", doc),
    \`Por concepto de: \${doc.lineas.map((linea) => linea.descripcion).join(", ")}\`,
    \`Valores: \${netos.join(" + ")}\`,
    \`Items: \${PRESENTAR.entero(doc.lineas.length)}\`,
    \`Total: \${PRESENTAR.monto(totalDe(doc)«|, doc.moneda»)}\`,
    \`Pagado: \${PRESENTAR.porcentaje(porcentajePagado(doc))}\`,
    \`Saldo: \${PRESENTAR.monto(saldoDe(doc)«|, doc.moneda»)}\`,
  ].join("\\n");
}

// ── impuesto de industria y comercio ────────────────────────────────────────

@@ICA@@
@@TABLA_ICA@@

export function icaDe(codigoCiudad: string, actividad: Actividad, base: number): number {
  const regla = REGLAS_DE_ICA[codigoCiudad];
  if (!regla) throw new Error(\`No hay ICA para la ciudad \${codigoCiudad}\`);
  return regla(actividad, base);
}

export function constanciaDeIca(doc: Documento, codigoCiudad: string): string {
  const ica = icaDe(codigoCiudad, "comercio", subtotalDe(doc));
  return \`Constancia de \${doc.cliente.nombre}: ICA de \${PRESENTAR.monto(ica«|, doc.moneda»)} en \${codigoCiudad}\`;
}

// ── recibos ─────────────────────────────────────────────────────────────────

function filaDePago(pago: Pago«|, moneda: Moneda»): string {
  return \`\${PRESENTAR.fecha(pago.fecha)}  \${pago.medio.padEnd(14)} \${PRESENTAR.monto(pago.valor«|, moneda»).padStart(16)}\`;
}

function bloqueDePagos(pagos: Pago[]«|, moneda: Moneda»): string[] {
  if (!pagos.length) return ["  (sin pagos)"];
  return pagos.map((pago) => \`  \${filaDePago(pago«|, moneda»)}\`);
}

export function reciboDeCaja(doc: Documento, pago: Pago): string {
  return [
    ...encabezado("RECIBO DE CAJA", doc),
    \`Recibimos: \${PRESENTAR.monto(pago.valor«|, doc.moneda»)} en \${pago.medio}\`,
    "Pagos de este documento:",
    ...bloqueDePagos(doc.pagos«|, doc.moneda»),
    \`Saldo: \${PRESENTAR.monto(saldoDe(doc) - pago.valor«|, doc.moneda»)}\`,
  ].join("\\n");
}

// ── cartera ─────────────────────────────────────────────────────────────────

interface Columna {
  titulo: string;
  ancho: number;
  valor: (doc: Documento) => number;
  pinta: (valor: number«|, moneda: Moneda») => string;
}

const COLUMNAS_DE_CARTERA: Columna[] = [
  { titulo: "Items", ancho: 6, valor: (doc) => doc.lineas.length, pinta: formatearEntero },
  { titulo: "Subtotal", ancho: 18, valor: subtotalDe, pinta: formatearPrecio },
  { titulo: "IVA", ancho: 18, valor: ivaDe, pinta: formatearPrecio },
  { titulo: "Total", ancho: 18, valor: totalDe, pinta: formatearPrecio },
  { titulo: "Pagado", ancho: 9, valor: porcentajePagado, pinta: formatearPorcentaje },
  { titulo: "Saldo", ancho: 18, valor: saldoDe, pinta: formatearPrecio },
];

function filaDeCartera(doc: Documento): string {
  const celdas = COLUMNAS_DE_CARTERA.map((c) => c.pinta(c.valor(doc)«|, doc.moneda»).padStart(c.ancho));
  return \`\${doc.numero.padEnd(10)} \${celdas.join(" ")}\`;
}

export function reporteCartera(lote: Lote): string {
  const titulos = COLUMNAS_DE_CARTERA.map((c) => c.titulo.padStart(c.ancho)).join(" ");
  const total = lote.documentos.reduce((suma, doc) => suma + saldoDe(doc), 0);
  return [
    \`CARTERA \${lote.nombre}\`,
    \`\${"Numero".padEnd(10)} \${titulos}\`,
    ...lote.documentos.map(filaDeCartera),
    \`Total por cobrar: \${formatearPrecio(total«|, lote.moneda»)}\`,
  ].join("\\n");
}

// ── exportar ────────────────────────────────────────────────────────────────

function celdaCsv(valor: number«|, moneda: Moneda»): string {
  return \`"\${formatearPrecio(valor«|, moneda»)}"\`;
}

function filaCsv(doc: Documento): string {
  return [
    doc.numero,
    doc.cliente.nit,
    celdaCsv(subtotalDe(doc)«|, doc.moneda»),
    celdaCsv(ivaDe(doc)«|, doc.moneda»),
    celdaCsv(totalDe(doc)«|, doc.moneda»),
  ].join(";");
}

export function exportarCsv(lote: Lote): string {
  const total = lote.documentos.reduce((suma, doc) => suma + totalDe(doc), 0);
  return ["numero;nit;subtotal;iva;total", ...lote.documentos.map(filaCsv), \`TOTAL;;;;\${celdaCsv(total«|, lote.moneda»)}\`].join("\\n");
}
`;

const conRelleno = PLANTILLA
  .replace("@@CIUDADES@@", tablaDeCiudades.join("\n"))
  .replace("@@RETENCION@@", reglasDeRetencion.join("\n"))
  .replace("@@TABLA_RETENCION@@", tablaDeRetencion.join("\n"))
  .replace("@@ICA@@", reglasDeIca.join("\n"))
  .replace("@@TABLA_ICA@@", tablaDeIca.join("\n"));

const version = (cual) => conRelleno.replace(/«([^|»]*)\|([^»]*)»/g, (_, partida, solucion) => (cual === "partida" ? partida : solucion));

function escribir(destino, texto) {
  mkdirSync(path.dirname(destino), { recursive: true });
  writeFileSync(destino, texto, "utf8");
  console.log(`${destino}: ${texto.split("\n").length} lineas, ${(Buffer.byteLength(texto) / 1024).toFixed(1)} KB`);
}

escribir(path.join(AQUI, "firma", "src", "facturacion.ts"), version("partida"));
escribir(path.join(AQUI, "soluciones", "firma.ts"), version("solucion"));
