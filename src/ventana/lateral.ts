/**
 * El lateral de conversaciones: lo que se decide sin DOM.
 *
 * Rehecho con dos capturas de referencia del usuario (16-11, DeepSeek Harness y
 * Kimi Code: «la nuestra es generica y muy mala… es lo que ve el usuario la
 * mayoria del tiempo»). De ellas se toma lo que dice algo de cada conversacion:
 *
 * - **Cuanto hace, en cada fila** (`cuandoCorto`), en vez de los rotulos «Hoy /
 *   Ayer / Ultimos 7 dias / Antes»: con 8 conversaciones salian 4 rotulos, y de
 *   ninguna se sabia si era de hace un minuto o de hace seis horas.
 * - **Buscar por el nombre** (`coincide`), sin tildes ni mayusculas.
 * - **«Mostrar N más» con la cuenta** (`aLaVista`): «Ver más» no decia cuantas.
 *
 * Puro, para probarlo sin navegador (`pruebas/lateral.test.ts`); `ventana.ts`
 * lo monta.
 */

/** Lo que el servidor manda de cada conversacion (`/api/hilos`, `/api/espacios`). */
export interface HiloListado {
  id: string;
  titulo: string;
  actualizado: string;
  mensajes: number;
}

/**
 * Una carpeta del lateral con sus conversaciones, la mas reciente primero
 * (`/api/espacios`; usuario, 16-11: todas las carpetas, como Claude Code).
 * `nombre`, el que le puso la persona en la app, o null.
 */
export interface EspacioListado {
  carpeta: string;
  nombre: string | null;
  hilos: HiloListado[];
}

/** Cuantas se ven antes de «Mostrar N más». Con filas de 32 px caben de sobra en 720 px de alto. */
export const VISIBLES = 10;

/**
 * Las de cada carpeta que no es la de ahora, antes de su «Mostrar N más»: con
 * todas las carpetas a la vista (usuario, 16-11), diez de cada una alargarian
 * el lateral hasta perder la de ahora de vista.
 */
export const VISIBLES_DE_OTRA = 5;

/**
 * Si una carpeta del lateral sale plegada: la que eligio la persona con su
 * flecha y, si no eligio, plegadas todas menos la de ahora, como en Claude Code
 * (usuario, 16-11, con su captura: `.claude >`, `copytrade-ts >`). Asi la de
 * ahora se ve abierta aunque no vaya arriba, y las demas ocupan una fila.
 */
export function salePlegada(elegida: boolean | undefined, esLaDeAhora: boolean): boolean {
  return elegida ?? !esLaDeAhora;
}

/**
 * Las carpetas del lateral, con la de ahora siempre dentro. El servidor ya la
 * pone, pero tras cambiar de carpeta la lista que hay es la de antes hasta que
 * llega la nueva, y en ella puede no estar (sin conversaciones no sale): va
 * delante, como la pondria el servidor, con el nombre del saludo. Se reconoce
 * por la ruta exacta del saludo, que es la que manda el servidor para ella.
 */
export function conLaDeAhora(espacios: readonly EspacioListado[], carpeta: string, nombre: string | null): EspacioListado[] {
  if (espacios.some((e) => e.carpeta === carpeta)) return [...espacios];
  return [{ carpeta, nombre, hilos: [] }, ...espacios];
}

const DIA_Y_MES = new Intl.DateTimeFormat("es", { day: "numeric", month: "short" });
const MES_Y_ANO = new Intl.DateTimeFormat("es", { month: "short", year: "numeric" });

/**
 * Cuanto hace, en corto, para la derecha de una fila: «ahora», «26 min», «5 h»,
 * «3 d», «2 sem» y, desde las cuatro semanas, la fecha («12 oct»; de otro año,
 * «oct 2025»): «4 sem» ya se confunde con un mes. Redondea hacia abajo, como un
 * reloj: a los 59 min y 50 s todavia no ha pasado una hora.
 *
 * Una fecha que no se entiende no dice nada (""), en vez de un «NaN min»; una
 * del futuro (el reloj de otra maquina) es «ahora».
 */
export function cuandoCorto(fecha: Date, ahora: Date): string {
  const minutos = Math.floor((ahora.getTime() - fecha.getTime()) / 60_000);
  if (Number.isNaN(minutos)) return "";
  if (minutos < 1) return "ahora";
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `${horas} h`;
  const dias = Math.floor(horas / 24);
  if (dias < 7) return `${dias} d`;
  if (dias < 28) return `${Math.floor(dias / 7)} sem`;
  return fecha.getFullYear() === ahora.getFullYear() ? DIA_Y_MES.format(fecha) : MES_Y_ANO.format(fecha);
}

/** Sin tildes ni mayusculas: «revision» encuentra «Revisión», y «MEDIR» encuentra «medir». */
function llano(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Si el nombre tiene TODAS las palabras buscadas, en cualquier orden: «podar
 * prueba» encuentra «Por qué falla la prueba de podar». Sin palabras, todas: los
 * trozos vacios que deja `split` en los bordes estan dentro de cualquier nombre.
 */
export function coincide(titulo: string, consulta: string): boolean {
  const donde = llano(titulo);
  return llano(consulta)
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra));
}

export interface ALaVista<T> {
  /** Las filas que se pintan, en el orden de la lista (la mas reciente primero). */
  filas: T[];
  /** Cuantas pasan del tope: «Mostrar N más», o «Mostrar menos» con todas a la vista. 0 buscando. */
  sobran: number;
}

/**
 * Que filas se ven. Buscando, todas las que casan: esconder una que casa
 * detras de «Mostrar más» haria creer que no esta. Si no, las `visibles` mas
 * recientes, o todas con `verTodas`.
 */
export function aLaVista<T extends { titulo: string }>(
  hilos: readonly T[],
  opciones: { consulta: string; verTodas: boolean; visibles?: number },
): ALaVista<T> {
  if (opciones.consulta.trim()) return { filas: hilos.filter((h) => coincide(h.titulo, opciones.consulta)), sobran: 0 };
  const tope = opciones.visibles ?? VISIBLES;
  const sobran = Math.max(0, hilos.length - tope);
  return { filas: opciones.verTodas ? [...hilos] : hilos.slice(0, tope), sobran };
}

/**
 * Lo que dice el cuadro de «Eliminar espacio de trabajo» (usuario, 16-11, el
 * menu de la carpeta como el de DeepSeek): lo que se va (sus conversaciones,
 * con cuantas, y el nombre que se le puso) y lo que NO (la carpeta y sus
 * archivos), dicho antes del si. Sin nada que eliminar, "": la opcion va apagada.
 */
export function textoDeEliminarEspacio(conversaciones: number, nombrePuesto: string | null, carpeta: string): string {
  const cosas: string[] = [];
  if (conversaciones === 1) cosas.push("su conversación");
  else if (conversaciones > 1) cosas.push(`sus ${conversaciones} conversaciones`);
  if (nombrePuesto) cosas.push(`el nombre «${nombrePuesto}»`);
  if (!cosas.length) return "";
  const varias = conversaciones > 1 || cosas.length > 1;
  // «Para siempre» va con las conversaciones: un nombre se vuelve a poner.
  const como = conversaciones > 0 ? " para siempre" : "";
  return `Se eliminará${varias ? "n" : ""}${como} ${cosas.join(" y ")}. La carpeta «${carpeta}» y sus archivos no se tocan.`;
}
