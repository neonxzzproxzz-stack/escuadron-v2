// Facturacion de la empresa: documentos, lotes y reportes.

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
  const agrupado = entero.replace(/\B(?=(\d{3})+(?!\d))/g, formato.miles);
  const signo = valor < 0 ? "-" : "";
  return `${signo}${formato.simbolo} ${agrupado}${fraccion ? formato.decimal + fraccion : ""}`;
}

export function formatearPrecio(valor: number, moneda: Moneda): string {
  return pintarMonto(valor, FORMATOS_DE_MONEDA[moneda]);
}

export function formatearEntero(valor: number): string {
  return String(Math.round(valor)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function formatearPorcentaje(valor: number): string {
  return `${(valor * 100).toFixed(1)} %`;
}

export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${anio}`;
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

export const CIUDADES: Ciudad[] = [
  { codigo: "05001", nombre: "Medellin", departamento: "Antioquia" },
  { codigo: "05088", nombre: "Bello", departamento: "Antioquia" },
  { codigo: "05266", nombre: "Envigado", departamento: "Antioquia" },
  { codigo: "05360", nombre: "Itagui", departamento: "Antioquia" },
  { codigo: "05615", nombre: "Rionegro", departamento: "Antioquia" },
  { codigo: "08001", nombre: "Barranquilla", departamento: "Atlantico" },
  { codigo: "08758", nombre: "Soledad", departamento: "Atlantico" },
  { codigo: "11001", nombre: "Bogota", departamento: "Cundinamarca" },
  { codigo: "13001", nombre: "Cartagena", departamento: "Bolivar" },
  { codigo: "15001", nombre: "Tunja", departamento: "Boyaca" },
  { codigo: "15238", nombre: "Duitama", departamento: "Boyaca" },
  { codigo: "15759", nombre: "Sogamoso", departamento: "Boyaca" },
  { codigo: "17001", nombre: "Manizales", departamento: "Caldas" },
  { codigo: "18001", nombre: "Florencia", departamento: "Caqueta" },
  { codigo: "19001", nombre: "Popayan", departamento: "Cauca" },
  { codigo: "20001", nombre: "Valledupar", departamento: "Cesar" },
  { codigo: "23001", nombre: "Monteria", departamento: "Cordoba" },
  { codigo: "25175", nombre: "Chia", departamento: "Cundinamarca" },
  { codigo: "25269", nombre: "Facatativa", departamento: "Cundinamarca" },
  { codigo: "25307", nombre: "Girardot", departamento: "Cundinamarca" },
  { codigo: "25754", nombre: "Soacha", departamento: "Cundinamarca" },
  { codigo: "25899", nombre: "Zipaquira", departamento: "Cundinamarca" },
  { codigo: "27001", nombre: "Quibdo", departamento: "Choco" },
  { codigo: "41001", nombre: "Neiva", departamento: "Huila" },
  { codigo: "44001", nombre: "Riohacha", departamento: "La Guajira" },
  { codigo: "47001", nombre: "Santa Marta", departamento: "Magdalena" },
  { codigo: "50001", nombre: "Villavicencio", departamento: "Meta" },
  { codigo: "52001", nombre: "Pasto", departamento: "Narino" },
  { codigo: "54001", nombre: "Cucuta", departamento: "Norte de Santander" },
  { codigo: "63001", nombre: "Armenia", departamento: "Quindio" },
  { codigo: "66001", nombre: "Pereira", departamento: "Risaralda" },
  { codigo: "66170", nombre: "Dosquebradas", departamento: "Risaralda" },
  { codigo: "68001", nombre: "Bucaramanga", departamento: "Santander" },
  { codigo: "68276", nombre: "Floridablanca", departamento: "Santander" },
  { codigo: "68307", nombre: "Giron", departamento: "Santander" },
  { codigo: "70001", nombre: "Sincelejo", departamento: "Sucre" },
  { codigo: "73001", nombre: "Ibague", departamento: "Tolima" },
  { codigo: "76001", nombre: "Cali", departamento: "Valle del Cauca" },
  { codigo: "76109", nombre: "Buenaventura", departamento: "Valle del Cauca" },
  { codigo: "76520", nombre: "Palmira", departamento: "Valle del Cauca" },
  { codigo: "76834", nombre: "Tulua", departamento: "Valle del Cauca" },
  { codigo: "85001", nombre: "Yopal", departamento: "Casanare" },
];

export function ciudadPorCodigo(codigo: string): Ciudad | undefined {
  return CIUDADES.find((ciudad) => ciudad.codigo === codigo);
}

export function ciudadesDe(departamento: string): Ciudad[] {
  return CIUDADES.filter((ciudad) => ciudad.departamento === departamento);
}

// ── validaciones ────────────────────────────────────────────────────────────

const PESOS_DEL_NIT = [71, 67, 59, 53, 47, 43, 41, 37, 29, 23, 19, 17, 13, 7, 3];

export function digitoDeVerificacion(nit: string): number {
  const digitos = nit.replace(/\D/g, "").padStart(15, "0").split("").map(Number);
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
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo);
}

export function telefonoValido(telefono: string): boolean {
  return /^3\d{9}$/.test(telefono.replace(/\D/g, ""));
}

export function avisoDeVencimiento(doc: Documento, dias: number): string {
  const estado = dias > 30 ? "en mora" : "al dia";
  return `${doc.cliente.nombre}: la factura ${doc.numero} va ${estado} y debe ${PRESENTAR.monto(saldoDe(doc), doc.moneda)}`;
}

// ── la factura ──────────────────────────────────────────────────────────────

function encabezado(titulo: string, doc: Documento): string[] {
  return [
    titulo,
    `No. ${doc.numero}  Fecha: ${fechaCorta(doc.fecha)}`,
    `Cliente: ${doc.cliente.nombre} (NIT ${doc.cliente.nit}), ${doc.cliente.ciudad}`,
    "-".repeat(68),
  ];
}

function filaDeDetalle(linea: Linea, moneda: Moneda): string {
  const nombre = linea.descripcion.padEnd(28).slice(0, 28);
  const cantidad = formatearEntero(linea.cantidad).padStart(5);
  const precio = formatearPrecio(linea.precio, moneda).padStart(16);
  const neto = formatearPrecio(netoDeLinea(linea), moneda).padStart(16);
  return `${nombre} ${cantidad} ${precio} ${neto}`;
}

function pieDeFactura(doc: Documento): string[] {
  return [
    "-".repeat(68),
    `Subtotal:  ${formatearPrecio(subtotalDe(doc), doc.moneda)}`,
    `IVA:       ${formatearPrecio(ivaDe(doc), doc.moneda)}`,
    `Retencion: ${formatearPrecio(retencionDe(doc), doc.moneda)}`,
    `Total:     ${formatearPrecio(totalDe(doc), doc.moneda)}`,
  ];
}

export function emitirFactura(doc: Documento): string {
  return [
    ...encabezado("FACTURA DE VENTA", doc),
    ...doc.lineas.map((linea) => filaDeDetalle(linea, doc.moneda)),
    ...pieDeFactura(doc),
  ].join("\n");
}

// ── retencion por actividad ─────────────────────────────────────────────────

// CIIU 1011: procesamiento de carne
function retencionCiiu1011(base: number): number {
  const tarifa = 0.01;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 1051: productos lacteos
function retencionCiiu1051(base: number): number {
  const tarifa = 0.015;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 1081: productos de panaderia
function retencionCiiu1081(base: number): number {
  const tarifa = 0.025;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 1311: preparacion de fibras textiles
function retencionCiiu1311(base: number): number {
  const tarifa = 0.035;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 1410: confeccion de prendas de vestir
function retencionCiiu1410(base: number): number {
  const tarifa = 0.04;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 1521: calzado de cuero
function retencionCiiu1521(base: number): number {
  const tarifa = 0.06;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 1610: aserrado de madera
function retencionCiiu1610(base: number): number {
  const tarifa = 0.1;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 1811: actividades de impresion
function retencionCiiu1811(base: number): number {
  const tarifa = 0.11;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2011: sustancias quimicas basicas
function retencionCiiu2011(base: number): number {
  const tarifa = 0.01;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2100: productos farmaceuticos
function retencionCiiu2100(base: number): number {
  const tarifa = 0.015;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2229: articulos de plastico
function retencionCiiu2229(base: number): number {
  const tarifa = 0.025;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 2310: vidrio
function retencionCiiu2310(base: number): number {
  const tarifa = 0.035;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2511: estructuras metalicas
function retencionCiiu2511(base: number): number {
  const tarifa = 0.04;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2610: componentes electronicos
function retencionCiiu2610(base: number): number {
  const tarifa = 0.06;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2750: aparatos domesticos
function retencionCiiu2750(base: number): number {
  const tarifa = 0.1;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 2811: motores y turbinas
function retencionCiiu2811(base: number): number {
  const tarifa = 0.11;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 3110: muebles
function retencionCiiu3110(base: number): number {
  const tarifa = 0.01;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 3250: instrumentos medicos
function retencionCiiu3250(base: number): number {
  const tarifa = 0.015;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 3511: generacion de energia
function retencionCiiu3511(base: number): number {
  const tarifa = 0.025;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 3600: captacion de agua
function retencionCiiu3600(base: number): number {
  const tarifa = 0.035;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 3811: recoleccion de desechos
function retencionCiiu3811(base: number): number {
  const tarifa = 0.04;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 4111: construccion de edificios residenciales
function retencionCiiu4111(base: number): number {
  const tarifa = 0.06;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4210: construccion de carreteras
function retencionCiiu4210(base: number): number {
  const tarifa = 0.1;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4321: instalaciones electricas
function retencionCiiu4321(base: number): number {
  const tarifa = 0.11;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4390: acabados de construccion
function retencionCiiu4390(base: number): number {
  const tarifa = 0.01;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4511: comercio de vehiculos nuevos
function retencionCiiu4511(base: number): number {
  const tarifa = 0.015;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 4530: partes para vehiculos
function retencionCiiu4530(base: number): number {
  const tarifa = 0.025;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4631: comercio al por mayor de alimentos
function retencionCiiu4631(base: number): number {
  const tarifa = 0.035;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4645: productos farmaceuticos al por mayor
function retencionCiiu4645(base: number): number {
  const tarifa = 0.04;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4711: comercio no especializado
function retencionCiiu4711(base: number): number {
  const tarifa = 0.06;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4719: comercio de articulos varios
function retencionCiiu4719(base: number): number {
  const tarifa = 0.1;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 4731: combustibles
function retencionCiiu4731(base: number): number {
  const tarifa = 0.11;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4741: equipos de computo
function retencionCiiu4741(base: number): number {
  const tarifa = 0.01;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4752: articulos de ferreteria
function retencionCiiu4752(base: number): number {
  const tarifa = 0.015;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4771: prendas de vestir al detal
function retencionCiiu4771(base: number): number {
  const tarifa = 0.025;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 4923: transporte de carga
function retencionCiiu4923(base: number): number {
  const tarifa = 0.035;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 5210: almacenamiento
function retencionCiiu5210(base: number): number {
  const tarifa = 0.04;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 5320: mensajeria
function retencionCiiu5320(base: number): number {
  const tarifa = 0.06;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 5511: hoteles
function retencionCiiu5511(base: number): number {
  const tarifa = 0.1;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 5611: restaurantes
function retencionCiiu5611(base: number): number {
  const tarifa = 0.11;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 5811: edicion de libros
function retencionCiiu5811(base: number): number {
  const tarifa = 0.01;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 6010: radiodifusion
function retencionCiiu6010(base: number): number {
  const tarifa = 0.015;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 6110: telecomunicaciones
function retencionCiiu6110(base: number): number {
  const tarifa = 0.025;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 6201: desarrollo de software
function retencionCiiu6201(base: number): number {
  const tarifa = 0.035;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 6311: procesamiento de datos
function retencionCiiu6311(base: number): number {
  const tarifa = 0.04;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 6810: actividades inmobiliarias
function retencionCiiu6810(base: number): number {
  const tarifa = 0.06;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 6910: actividades juridicas
function retencionCiiu6910(base: number): number {
  const tarifa = 0.1;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 6920: contabilidad y auditoria
function retencionCiiu6920(base: number): number {
  const tarifa = 0.11;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 7020: consultoria de gestion
function retencionCiiu7020(base: number): number {
  const tarifa = 0.01;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 7110: arquitectura e ingenieria
function retencionCiiu7110(base: number): number {
  const tarifa = 0.015;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 7310: publicidad
function retencionCiiu7310(base: number): number {
  const tarifa = 0.025;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 7490: actividades profesionales varias
function retencionCiiu7490(base: number): number {
  const tarifa = 0.035;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 7710: alquiler de vehiculos
function retencionCiiu7710(base: number): number {
  const tarifa = 0.04;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 7911: agencias de viajes
function retencionCiiu7911(base: number): number {
  const tarifa = 0.06;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 8010: seguridad privada
function retencionCiiu8010(base: number): number {
  const tarifa = 0.1;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 8121: limpieza de edificios
function retencionCiiu8121(base: number): number {
  const tarifa = 0.11;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 8299: servicios de apoyo a empresas
function retencionCiiu8299(base: number): number {
  const tarifa = 0.01;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 8559: educacion no formal
function retencionCiiu8559(base: number): number {
  const tarifa = 0.015;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 8621: practica medica
function retencionCiiu8621(base: number): number {
  const tarifa = 0.025;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

// CIIU 8690: otras actividades de salud
function retencionCiiu8690(base: number): number {
  const tarifa = 0.035;
  return base >= 2710000 ? Math.round(base * tarifa) : 0;
}

// CIIU 9311: gestion de instalaciones deportivas
function retencionCiiu9311(base: number): number {
  const tarifa = 0.04;
  return base >= 0 ? Math.round(base * tarifa) : 0;
}

// CIIU 9511: reparacion de computadores
function retencionCiiu9511(base: number): number {
  const tarifa = 0.06;
  return base >= 271000 ? Math.round(base * tarifa) : 0;
}

// CIIU 9602: peluqueria
function retencionCiiu9602(base: number): number {
  const tarifa = 0.1;
  return base >= 677000 ? Math.round(base * tarifa) : 0;
}

// CIIU 9609: otros servicios personales
function retencionCiiu9609(base: number): number {
  const tarifa = 0.11;
  return base >= 1145000 ? Math.round(base * tarifa) : 0;
}

const REGLAS_DE_RETENCION: Record<number, (base: number) => number> = {
  1011: retencionCiiu1011,
  1051: retencionCiiu1051,
  1081: retencionCiiu1081,
  1311: retencionCiiu1311,
  1410: retencionCiiu1410,
  1521: retencionCiiu1521,
  1610: retencionCiiu1610,
  1811: retencionCiiu1811,
  2011: retencionCiiu2011,
  2100: retencionCiiu2100,
  2229: retencionCiiu2229,
  2310: retencionCiiu2310,
  2511: retencionCiiu2511,
  2610: retencionCiiu2610,
  2750: retencionCiiu2750,
  2811: retencionCiiu2811,
  3110: retencionCiiu3110,
  3250: retencionCiiu3250,
  3511: retencionCiiu3511,
  3600: retencionCiiu3600,
  3811: retencionCiiu3811,
  4111: retencionCiiu4111,
  4210: retencionCiiu4210,
  4321: retencionCiiu4321,
  4390: retencionCiiu4390,
  4511: retencionCiiu4511,
  4530: retencionCiiu4530,
  4631: retencionCiiu4631,
  4645: retencionCiiu4645,
  4711: retencionCiiu4711,
  4719: retencionCiiu4719,
  4731: retencionCiiu4731,
  4741: retencionCiiu4741,
  4752: retencionCiiu4752,
  4771: retencionCiiu4771,
  4923: retencionCiiu4923,
  5210: retencionCiiu5210,
  5320: retencionCiiu5320,
  5511: retencionCiiu5511,
  5611: retencionCiiu5611,
  5811: retencionCiiu5811,
  6010: retencionCiiu6010,
  6110: retencionCiiu6110,
  6201: retencionCiiu6201,
  6311: retencionCiiu6311,
  6810: retencionCiiu6810,
  6910: retencionCiiu6910,
  6920: retencionCiiu6920,
  7020: retencionCiiu7020,
  7110: retencionCiiu7110,
  7310: retencionCiiu7310,
  7490: retencionCiiu7490,
  7710: retencionCiiu7710,
  7911: retencionCiiu7911,
  8010: retencionCiiu8010,
  8121: retencionCiiu8121,
  8299: retencionCiiu8299,
  8559: retencionCiiu8559,
  8621: retencionCiiu8621,
  8690: retencionCiiu8690,
  9311: retencionCiiu9311,
  9511: retencionCiiu9511,
  9602: retencionCiiu9602,
  9609: retencionCiiu9609,
};

export function retencionPorActividad(ciiu: number, base: number): number {
  const regla = REGLAS_DE_RETENCION[ciiu];
  if (!regla) throw new Error(`No hay regla de retencion para el CIIU ${ciiu}`);
  return regla(base);
}

export function actividadesConRetencion(): number[] {
  return Object.keys(REGLAS_DE_RETENCION).map(Number).sort((a, b) => a - b);
}

export function certificadoDeRetencion(doc: Documento, anio: number): string {
  const pintar = (valor: number) => formatearPrecio(valor, doc.moneda);
  return [
    `Certificado ${anio} para ${doc.cliente.nombre}`,
    `Base: ${pintar(subtotalDe(doc))}`,
    `Retenido: ${pintar(retencionDe(doc))}`,
  ].join("\n");
}

// ── notas y cuentas de cobro ────────────────────────────────────────────────

export function notaCredito(doc: Documento, motivo: string): string {
  const pintar = (valor: number) => formatearPrecio(valor, doc.moneda);
  const salida = [...encabezado("NOTA CREDITO", doc), `Motivo: ${motivo}`];
  for (const linea of doc.lineas) {
    salida.push(`  Devuelve ${linea.descripcion}: ${pintar(-netoDeLinea(linea))}`);
  }
  salida.push(`IVA devuelto: ${pintar(-ivaDe(doc))}`);
  salida.push(`Total a favor: ${pintar(-totalDe(doc))}`);
  salida.push(`Saldo tras la nota: ${pintar(saldoDe(doc) - totalDe(doc))}`);
  return salida.join("\n");
}

export function cuentaDeCobro(doc: Documento): string {
  const netos = doc.lineas.map(netoDeLinea).map((neto) => formatearPrecio(neto, doc.moneda));
  return [
    ...encabezado("CUENTA DE COBRO", doc),
    `Por concepto de: ${doc.lineas.map((linea) => linea.descripcion).join(", ")}`,
    `Valores: ${netos.join(" + ")}`,
    `Items: ${PRESENTAR.entero(doc.lineas.length)}`,
    `Total: ${PRESENTAR.monto(totalDe(doc), doc.moneda)}`,
    `Pagado: ${PRESENTAR.porcentaje(porcentajePagado(doc))}`,
    `Saldo: ${PRESENTAR.monto(saldoDe(doc), doc.moneda)}`,
  ].join("\n");
}

// ── impuesto de industria y comercio ────────────────────────────────────────

// ICA de Medellin, por mil
function icaDe05001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 3.0, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Bello, por mil
function icaDe05088(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 3.6, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Envigado, por mil
function icaDe05266(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 4.2, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Itagui, por mil
function icaDe05360(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 4.8, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Rionegro, por mil
function icaDe05615(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 5.4, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Barranquilla, por mil
function icaDe08001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 6.0, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Soledad, por mil
function icaDe08758(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 6.6, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Bogota, por mil
function icaDe11001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 7.2, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Cartagena, por mil
function icaDe13001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 7.8, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Tunja, por mil
function icaDe15001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 3.0, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Duitama, por mil
function icaDe15238(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 3.6, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Sogamoso, por mil
function icaDe15759(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 4.2, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Manizales, por mil
function icaDe17001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 4.8, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Florencia, por mil
function icaDe18001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 5.4, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Popayan, por mil
function icaDe19001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 6.0, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Valledupar, por mil
function icaDe20001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 6.6, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Monteria, por mil
function icaDe23001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 7.2, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Chia, por mil
function icaDe25175(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 7.8, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Facatativa, por mil
function icaDe25269(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 3.0, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Girardot, por mil
function icaDe25307(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 3.6, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Soacha, por mil
function icaDe25754(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 4.2, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Zipaquira, por mil
function icaDe25899(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 4.8, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Quibdo, por mil
function icaDe27001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 5.4, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Neiva, por mil
function icaDe41001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 6.0, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Riohacha, por mil
function icaDe44001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 6.6, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Santa Marta, por mil
function icaDe47001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 7.2, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Villavicencio, por mil
function icaDe50001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 7.8, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Pasto, por mil
function icaDe52001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 3.0, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Cucuta, por mil
function icaDe54001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 3.6, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Armenia, por mil
function icaDe63001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 4.2, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Pereira, por mil
function icaDe66001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 4.8, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Dosquebradas, por mil
function icaDe66170(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 5.4, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Bucaramanga, por mil
function icaDe68001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 6.0, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Floridablanca, por mil
function icaDe68276(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 6.6, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Giron, por mil
function icaDe68307(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 7.2, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Sincelejo, por mil
function icaDe70001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.0, comercio: 7.8, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Ibague, por mil
function icaDe73001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 2.7, comercio: 3.0, servicios: 4.0 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Cali, por mil
function icaDe76001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 3.4, comercio: 3.6, servicios: 4.9 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Buenaventura, por mil
function icaDe76109(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.1, comercio: 4.2, servicios: 5.8 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Palmira, por mil
function icaDe76520(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 4.8, comercio: 4.8, servicios: 6.7 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Tulua, por mil
function icaDe76834(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 5.5, comercio: 5.4, servicios: 7.6 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

// ICA de Yopal, por mil
function icaDe85001(actividad: Actividad, base: number): number {
  const tarifas: Record<Actividad, number> = { industria: 6.2, comercio: 6.0, servicios: 8.5 };
  return Math.round((base * tarifas[actividad]) / 1000);
}

const REGLAS_DE_ICA: Record<string, (actividad: Actividad, base: number) => number> = {
  "05001": icaDe05001,
  "05088": icaDe05088,
  "05266": icaDe05266,
  "05360": icaDe05360,
  "05615": icaDe05615,
  "08001": icaDe08001,
  "08758": icaDe08758,
  "11001": icaDe11001,
  "13001": icaDe13001,
  "15001": icaDe15001,
  "15238": icaDe15238,
  "15759": icaDe15759,
  "17001": icaDe17001,
  "18001": icaDe18001,
  "19001": icaDe19001,
  "20001": icaDe20001,
  "23001": icaDe23001,
  "25175": icaDe25175,
  "25269": icaDe25269,
  "25307": icaDe25307,
  "25754": icaDe25754,
  "25899": icaDe25899,
  "27001": icaDe27001,
  "41001": icaDe41001,
  "44001": icaDe44001,
  "47001": icaDe47001,
  "50001": icaDe50001,
  "52001": icaDe52001,
  "54001": icaDe54001,
  "63001": icaDe63001,
  "66001": icaDe66001,
  "66170": icaDe66170,
  "68001": icaDe68001,
  "68276": icaDe68276,
  "68307": icaDe68307,
  "70001": icaDe70001,
  "73001": icaDe73001,
  "76001": icaDe76001,
  "76109": icaDe76109,
  "76520": icaDe76520,
  "76834": icaDe76834,
  "85001": icaDe85001,
};

export function icaDe(codigoCiudad: string, actividad: Actividad, base: number): number {
  const regla = REGLAS_DE_ICA[codigoCiudad];
  if (!regla) throw new Error(`No hay ICA para la ciudad ${codigoCiudad}`);
  return regla(actividad, base);
}

export function constanciaDeIca(doc: Documento, codigoCiudad: string): string {
  const ica = icaDe(codigoCiudad, "comercio", subtotalDe(doc));
  return `Constancia de ${doc.cliente.nombre}: ICA de ${PRESENTAR.monto(ica, doc.moneda)} en ${codigoCiudad}`;
}

// ── recibos ─────────────────────────────────────────────────────────────────

function filaDePago(pago: Pago, moneda: Moneda): string {
  return `${PRESENTAR.fecha(pago.fecha)}  ${pago.medio.padEnd(14)} ${PRESENTAR.monto(pago.valor, moneda).padStart(16)}`;
}

function bloqueDePagos(pagos: Pago[], moneda: Moneda): string[] {
  if (!pagos.length) return ["  (sin pagos)"];
  return pagos.map((pago) => `  ${filaDePago(pago, moneda)}`);
}

export function reciboDeCaja(doc: Documento, pago: Pago): string {
  return [
    ...encabezado("RECIBO DE CAJA", doc),
    `Recibimos: ${PRESENTAR.monto(pago.valor, doc.moneda)} en ${pago.medio}`,
    "Pagos de este documento:",
    ...bloqueDePagos(doc.pagos, doc.moneda),
    `Saldo: ${PRESENTAR.monto(saldoDe(doc) - pago.valor, doc.moneda)}`,
  ].join("\n");
}

// ── cartera ─────────────────────────────────────────────────────────────────

interface Columna {
  titulo: string;
  ancho: number;
  valor: (doc: Documento) => number;
  pinta: (valor: number, moneda: Moneda) => string;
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
  const celdas = COLUMNAS_DE_CARTERA.map((c) => c.pinta(c.valor(doc), doc.moneda).padStart(c.ancho));
  return `${doc.numero.padEnd(10)} ${celdas.join(" ")}`;
}

export function reporteCartera(lote: Lote): string {
  const titulos = COLUMNAS_DE_CARTERA.map((c) => c.titulo.padStart(c.ancho)).join(" ");
  const total = lote.documentos.reduce((suma, doc) => suma + saldoDe(doc), 0);
  return [
    `CARTERA ${lote.nombre}`,
    `${"Numero".padEnd(10)} ${titulos}`,
    ...lote.documentos.map(filaDeCartera),
    `Total por cobrar: ${formatearPrecio(total, lote.moneda)}`,
  ].join("\n");
}

// ── exportar ────────────────────────────────────────────────────────────────

function celdaCsv(valor: number, moneda: Moneda): string {
  return `"${formatearPrecio(valor, moneda)}"`;
}

function filaCsv(doc: Documento): string {
  return [
    doc.numero,
    doc.cliente.nit,
    celdaCsv(subtotalDe(doc), doc.moneda),
    celdaCsv(ivaDe(doc), doc.moneda),
    celdaCsv(totalDe(doc), doc.moneda),
  ].join(";");
}

export function exportarCsv(lote: Lote): string {
  const total = lote.documentos.reduce((suma, doc) => suma + totalDe(doc), 0);
  return ["numero;nit;subtotal;iva;total", ...lote.documentos.map(filaCsv), `TOTAL;;;;${celdaCsv(total, lote.moneda)}`].join("\n");
}
