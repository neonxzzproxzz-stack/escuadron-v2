/**
 * La ventana: pinta los eventos de la sesion y manda lo que la persona hace.
 *
 * Es una cara, como `cli.ts`: aqui no se decide nada que no sea pintar, leer
 * teclas y preguntar. La cola, la pregunta de borrar, el corte y el hilo viven
 * en `sesion.ts`, detras del servidor. Por eso esta ventana puede ir dentro de
 * Edge en modo app o de Electron sin cambiar: solo habla HTTP con 127.0.0.1.
 *
 * **Nada del modelo entra como HTML.** Todo se monta con `textContent` y
 * `createElement`; el Markdown sale de `marcado.ts` como arbol de texto. En
 * esta pagina, un HTML ajeno que se ejecutara podria mandarle ordenes al
 * agente.
 */

import type {
  ArchivoCambiado, CambioDeArchivo, Encuadre, EstadoDelFondo, EventoDeVentana, Fondo, PasoDelPlan, ResumenDeCambios, Saludo, Tema, UsoDelTurno,
} from "../eventos.js";
import {
  TOPE_ADJUNTOS, TOPE_BYTES_ADJUNTO, TOPE_CARACTERES_ADJUNTOS, contarLineas, esImagen, miles, normalizarAdjunto,
  revisarAdjunto,
} from "./adjuntos.js";
import type { AdjuntoVisto } from "./adjuntos.js";
import {
  AL_CONVERSAR_DE_SIEMPRE, ENCUADRE_DE_SIEMPRE, FONDO_DE_SIEMPRE, OSCURECER_DE_SIEMPRE, TOPE_IMAGEN, detalleDelFondo,
  esEncuadre, esTema, fondoQueSeVe, medidaDelFondo, pasaDelTope, revisarArchivoDeImagen,
} from "./aspecto.js";
import { actividadTras, textoDelTiempo, textoDelPaso } from "./espera.js";
import type { Actividad } from "./espera.js";
import { cuentas, filaAcabada, lineasLeidas, partesDeLinea, queCierra, resumenDeRacha } from "./filas.js";
import type { PiezaDeRacha } from "./filas.js";
import { excepcionesDe, filasDeLaFicha, haceCuanto } from "./inicio.js";
import type { Excepcion, FilaDeFicha } from "./inicio.js";
import { aLaVista, conLaDeAhora, cuandoCorto, salePlegada, textoDeEliminarEspacio, VISIBLES, VISIBLES_DE_OTRA } from "./lateral.js";
import type { EspacioListado, HiloListado } from "./lateral.js";
import { colocar } from "./menus.js";
import { bloques } from "./marcado.js";
import type { Bloque, Parte } from "./marcado.js";
import { Seguimiento } from "./seguir.js";

// ── Lo que hay en la pagina ────────────────────────────────────

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`falta #${id} en index.html`);
  return el as T;
}

const app = $<HTMLDivElement>("app");
const hilo = $<HTMLElement>("hilo");
const columna = $<HTMLDivElement>("columna");
const titulo = $<HTMLSpanElement>("titulo");
const barraCarpeta = $<HTMLSpanElement>("barra-carpeta");
const estado = $<HTMLSpanElement>("estado");
const estadoTexto = $<HTMLSpanElement>("estado-texto");
const chipPlan = $<HTMLSpanElement>("chip-plan");
const progreso = $<HTMLElement>("progreso");
const progresoCabeza = $<HTMLButtonElement>("progreso-cabeza");
const progresoLista = $<HTMLOListElement>("progreso-lista");
const botonProgreso = $<HTMLButtonElement>("boton-progreso");
const avisoConexion = $<HTMLDivElement>("aviso-conexion");
const redactor = $<HTMLFormElement>("redactor");
const texto = $<HTMLTextAreaElement>("texto");
const enviar = $<HTMLButtonElement>("enviar");
const enCola = $<HTMLDivElement>("en-cola");
const caja = $<HTMLDivElement>("caja");
const listaAdjuntos = $<HTMLUListElement>("adjuntos");
const avisoAdjuntos = $<HTMLParagraphElement>("aviso-adjuntos");
const mas = $<HTMLButtonElement>("mas");
const menuMas = $<HTMLDivElement>("menu-mas");
const adjuntarBoton = $<HTMLButtonElement>("adjuntar");
const masCarpeta = $<HTMLButtonElement>("mas-carpeta");
const selectorArchivos = $<HTMLInputElement>("archivo");
const nueva = $<HTMLButtonElement>("nueva");
const buscar = $<HTMLButtonElement>("buscar");
const buscarCampo = $<HTMLDivElement>("buscar-campo");
const buscarHilos = $<HTMLInputElement>("buscar-hilos");
const buscarCerrar = $<HTMLButtonElement>("buscar-cerrar");
const listaHilos = $<HTMLElement>("hilos");
const menuHilo = $<HTMLDivElement>("menu-hilo");
const dialogoEliminar = $<HTMLDialogElement>("dialogo-eliminar");
const tituloEliminar = $<HTMLHeadingElement>("dialogo-eliminar-titulo");
const textoEliminar = $<HTMLParagraphElement>("dialogo-eliminar-texto");
const noEliminar = $<HTMLButtonElement>("dialogo-eliminar-no");
const siEliminar = $<HTMLButtonElement>("dialogo-eliminar-si");
const abrirLateral = $<HTMLButtonElement>("abrir-lateral");
const donde = $<HTMLButtonElement>("donde");
const menuCarpetas = $<HTMLDivElement>("menu-carpetas");
const listaCarpetas = $<HTMLUListElement>("lista-carpetas");
const elegirCarpeta = $<HTMLButtonElement>("elegir-carpeta");
const dondeCarpeta = $<HTMLSpanElement>("donde-carpeta");
const dondeRuta = $<HTMLSpanElement>("donde-ruta");
const dondeModelo = $<HTMLSpanElement>("donde-modelo");
const modeloBoton = $<HTMLButtonElement>("modelo-boton");
const menuModelos = $<HTMLDivElement>("menu-modelos");
const buscarModelo = $<HTMLInputElement>("buscar-modelo");
const listaModelos = $<HTMLUListElement>("lista-modelos");
const notaModelos = $<HTMLParagraphElement>("nota-modelos");
const modoBoton = $<HTMLButtonElement>("modo-boton");
const modoNombre = $<HTMLSpanElement>("modo-nombre");
const menuModos = $<HTMLDivElement>("menu-modos");
const opcionesDeModo = [...menuModos.querySelectorAll<HTMLButtonElement>(".modo-opcion")];
const ajustesBoton = $<HTMLButtonElement>("ajustes-boton");
const ajustes = $<HTMLDialogElement>("ajustes");
const ajustesCerrar = $<HTMLButtonElement>("ajustes-cerrar");
const seccionesDeAjustes = [...ajustes.querySelectorAll<HTMLButtonElement>(".ajustes-seccion")];
const opcionesDeTema = [...ajustes.querySelectorAll<HTMLButtonElement>(".tema-opcion")];
const opcionesDeFondo = [...ajustes.querySelectorAll<HTMLButtonElement>(".fondo-opcion")];
const ajusteFondo = $<HTMLDivElement>("ajuste-fondo");
const fondoExplicacion = $<HTMLParagraphElement>("fondo-explicacion");
const elegirImagen = $<HTMLButtonElement>("elegir-imagen");
const elegirImagenTexto = $<HTMLSpanElement>("elegir-imagen-texto");
const archivoFondo = $<HTMLInputElement>("archivo-fondo");
const avisoFondo = $<HTMLParagraphElement>("aviso-fondo");
const ajusteOscurecer = $<HTMLDivElement>("ajuste-oscurecer");
const oscurecerEntrada = $<HTMLInputElement>("oscurecer");
const oscurecerValor = $<HTMLOutputElement>("oscurecer-valor");
const ajusteAlConversar = $<HTMLDivElement>("ajuste-al-conversar");
const alConversarEntrada = $<HTMLInputElement>("al-conversar");
const alConversarValor = $<HTMLOutputElement>("al-conversar-valor");
const ajusteEncuadre = $<HTMLDivElement>("ajuste-encuadre");
const opcionesDeEncuadre = [...ajusteEncuadre.querySelectorAll<HTMLButtonElement>(".segmento")];
const ficha = $<HTMLDListElement>("ficha");
const carpetaNombre = $<HTMLSpanElement>("carpeta-nombre");
const seguir = $<HTMLButtonElement>("seguir");
const seguirTitulo = $<HTMLSpanElement>("seguir-titulo");
const seguirCuando = $<HTMLSpanElement>("seguir-cuando");
const excepcionesChips = $<HTMLSpanElement>("excepciones-chips");
const menuExcepcion = $<HTMLDivElement>("menu-excepcion");
const excepcionTitulo = $<HTMLParagraphElement>("excepcion-titulo");
const excepcionTexto = $<HTMLParagraphElement>("excepcion-texto");
const excepcionCodigos = $<HTMLParagraphElement>("excepcion-codigos");

/**
 * El token llega en el fragmento de la URL, que no viaja en ninguna peticion.
 * Se guarda para la pestana (sobrevive a F5, muere al cerrar) y se quita de la
 * barra: no hace falta que se vea.
 */
const token = ((): string => {
  const delFragmento = new URLSearchParams(location.hash.slice(1)).get("t");
  try {
    if (delFragmento) sessionStorage.setItem("escuadron-token", delFragmento);
    return delFragmento ?? sessionStorage.getItem("escuadron-token") ?? "";
  } catch {
    return delFragmento ?? "";
  }
})();
if (location.hash) history.replaceState(null, "", location.pathname);

// ── Estado de lo pintado ───────────────────────────────────────

let saludo: Saludo | null = null;
let ocupada = false;
let hiloActual: string | null = null;
let hayMensajes = false;
/** Lo enviado con un turno en marcha: espera su `usuario` para salir de aqui. */
const enviados: { texto: string; archivos: number }[] = [];
/** Los archivos adjuntos que esperan en la caja a que se envie el mensaje. */
const pendientes: { nombre: string; contenido: string; lineas: number }[] = [];
/** El ultimo mensaje de la persona: el `punto` de su turno le cuelga el boton de volver. */
let ultimoMensaje: HTMLElement | null = null;
/** Los "Rehacer" que siguen valiendo, por su rescate: hasta que empieza otro turno. */
const rehaceres = new Map<string, HTMLButtonElement>();

/**
 * Las herramientas seguidas de un turno, con lo que piensa entre ellas: una
 * «racha». Desde la primera herramienta van en un grupo, como en Claude Code
 * (usuario, 18-11, con sus capturas): mientras trabaja, su linea dice que hace
 * ahora y cuanto lleva, con el loto (la linea de actividad se muda ahi:
 * `pintarActividad`); al acabar, lo hecho, «Ejecutó 2 comandos y editó notas.md
 * +2». Abierto, un recuadro con una fila por paso. Abierto mientras trabaja, para
 * ver lo que corre; plegado en cuanto llega otra cosa (su texto, una pregunta, el
 * cierre), salvo que la persona lo haya abierto o cerrado a mano mientras tanto.
 */
interface Racha {
  /** Lo de la racha, en orden: filas, pensamientos y la nota del punto. */
  elementos: HTMLElement[];
  /** Cada fila de herramienta, con lo que la frase necesita saber de ella. */
  piezas: Map<HTMLDetailsElement, PiezaDeRacha>;
  grupo: {
    caja: HTMLDetailsElement;
    /** Donde va la linea de actividad mientras el grupo trabaja. */
    vivo: HTMLSpanElement;
    texto: HTMLSpanElement;
    meta: HTMLSpanElement;
    cuerpo: HTMLDivElement;
  } | null;
  /** La persona la abrio o la cerro con la racha en marcha: al acabar se respeta. */
  tocado: boolean;
  /**
   * Lo que penso desde el ultimo paso: entra en el paso siguiente (`meterLoPensado`),
   * como en Claude Code (usuario, 18-11: «junta lo pensó con el paso que viene»). Si
   * no llega otro paso (contesta con texto), se queda como su fila «Pensó».
   */
  pensados: HTMLDetailsElement[];
}

interface Turno {
  prosa: { el: HTMLDivElement; texto: string } | null;
  pensando: { el: HTMLDetailsElement; resumen: HTMLElement; cuerpo: HTMLDivElement } | null;
  plan: HTMLDivElement | null;
  herramienta: HTMLDetailsElement | null;
  pregunta: HTMLDivElement | null;
  paso: { n: number; de?: number } | null;
  enCurso: string | null;
  racha: Racha | null;
}

const turnoNuevo = (): Turno => ({
  prosa: null,
  pensando: null,
  plan: null,
  herramienta: null,
  pregunta: null,
  paso: null,
  enCurso: null,
  racha: null,
});

let turno = turnoNuevo();

// ── Utilidades del DOM ─────────────────────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  clase?: string,
  contenido?: string,
): HTMLElementTagNameMap[K] {
  const nodo = document.createElement(etiqueta);
  if (clase) nodo.className = clase;
  if (contenido !== undefined) nodo.textContent = contenido;
  return nodo;
}

/**
 * `trabajo`: una fila de herramienta, un pensamiento o la nota del punto, que van
 * a la racha (`Racha`); cualquier otra cosa la cierra.
 */
function anadir(nodo: HTMLElement, trabajo = false): HTMLElement {
  if (!hayMensajes) {
    columna.replaceChildren();
    hayMensajes = true;
    // Conversando, el velo sube y la imagen queda detras: encima de las
    // estrellas un parrafo largo no se lee.
    app.dataset["vista"] = "hilo";
  }
  if (!trabajo) {
    cerrarRacha();
    columna.append(nodo);
    return nodo;
  }
  turno.racha ??= { elementos: [], piezas: new Map(), grupo: null, tocado: false, pensados: [] };
  (turno.racha.grupo?.cuerpo ?? columna).append(nodo);
  turno.racha.elementos.push(nodo);
  return nodo;
}

// ── Las rachas: lo seguido, plegado en una linea ───────────────

/** Una fila de herramienta entra en la racha; con la primera, nace su grupo. */
function contarPieza(caja: HTMLDetailsElement, pieza: PiezaDeRacha): void {
  const racha = turno.racha;
  if (!racha) return;
  racha.piezas.set(caja, pieza);
  if (!racha.grupo) agrupar(racha);
  pintarGrupo();
}

function agrupar(racha: Racha): void {
  const caja = el("details", "racha");
  caja.open = true;
  // Mientras trabaja se ve `vivo` (el loto, que hace y cuanto lleva); al
  // acabar, `texto` y `meta` (lo hecho y lo que fallo): el CSS esconde estos
  // mientras en `vivo` este la linea de actividad.
  const resumen = el("summary", "racha-resumen");
  const vivo = el("span", "racha-vivo");
  const texto = el("span", "racha-texto");
  const meta = el("span", "racha-meta");
  resumen.append(vivo, texto, meta);
  // Solo lo que hace la persona: abrirla o cerrarla por codigo tambien dispara `toggle`.
  resumen.addEventListener("click", () => {
    if (turno.racha === racha) racha.tocado = true;
  });
  const cuerpo = el("div", "racha-cuerpo");
  caja.append(resumen, cuerpo);
  racha.elementos[0]!.before(caja);
  // Ya se veian: al moverlos, su animacion de entrada volveria a empezar.
  for (const elemento of racha.elementos) elemento.dataset["movido"] = "";
  cuerpo.append(...racha.elementos);
  racha.grupo = { caja, vivo, texto, meta, cuerpo };
  pintarActividad();
}

/** La linea del grupo, con lo que ya acabo: la frase la decide `resumenDeRacha` (`filas.ts`). */
function pintarGrupo(racha = turno.racha): void {
  if (!racha?.grupo) return;
  const { tramos, fallaron } = resumenDeRacha([...racha.piezas.values()]);
  racha.grupo.texto.replaceChildren(
    ...tramos.map((t) => {
      if (t.es === "texto") return document.createTextNode(t.texto);
      const span = el("span", `racha-${t.es}`, t.texto);
      if (t.completa) span.title = t.completa;
      return span;
    }),
  );
  racha.grupo.meta.textContent = fallaron ? (fallaron === 1 ? "1 falló" : `${fallaron} fallaron`) : "";
}

/** Acaba la racha: su grupo se pliega, salvo que la persona lo tocara mientras trabajaba. */
function cerrarRacha(): void {
  const racha = turno.racha;
  if (!racha) return;
  turno.racha = null;
  pintarGrupo(racha);
  if (racha.grupo && !racha.tocado) racha.grupo.caja.open = false;
  // La linea de actividad vuelve abajo del hilo, si el turno sigue.
  pintarActividad();
}

/**
 * Si la persona esta abajo del todo, se la sigue llevando abajo; si subio a
 * leer, no se la mueve. Se decide por lo que hizo ella (el scroll, ver
 * `seguir.ts`), no mirando antes de cada cosa que se anade: el plan y la prosa
 * crecen EN SU SITIO, y mirando solo al anadir, la vista se quedaba atras al
 * primer plan largo. Se mira tambien el hilo: si encoge (la caja crece con lo
 * escrito, o con lo que espera en la cola), lo ultimo quedaba tapado hasta que
 * llegara algo mas [medido, 05-11: 89 px con cinco lineas en la caja].
 */
const seguimiento = new Seguimiento();
hilo.addEventListener("scroll", () => {
  seguimiento.alDesplazar({ arriba: hilo.scrollTop, alto: hilo.scrollHeight, visible: hilo.clientHeight });
});
const alCrecer = new ResizeObserver(() => {
  if (seguimiento.seguir) bajar();
});
alCrecer.observe(columna);
alCrecer.observe(hilo);

function bajar(): void {
  hilo.scrollTop = hilo.scrollHeight;
}

function pintarPartes(destino: HTMLElement, partes: Parte[]): void {
  for (const parte of partes) {
    if (parte.tipo === "texto") destino.append(document.createTextNode(parte.texto));
    else if (parte.tipo === "codigo") destino.append(el("code", undefined, parte.texto));
    else if (parte.tipo === "negrita") destino.append(el("strong", undefined, parte.texto));
    else destino.append(el("em", undefined, parte.texto));
  }
}

/** Con saltos de linea: un parrafo del modelo puede traer lineas sueltas a proposito. */
function pintarConSaltos(destino: HTMLElement, partes: Parte[]): void {
  const conSaltos: Parte[] = [];
  for (const parte of partes) {
    if (parte.tipo !== "texto" || !parte.texto.includes("\n")) {
      conSaltos.push(parte);
      continue;
    }
    parte.texto.split("\n").forEach((trozo, i) => {
      if (i) conSaltos.push({ tipo: "texto", texto: "\n" });
      if (trozo) conSaltos.push({ tipo: "texto", texto: trozo });
    });
  }
  for (const parte of conSaltos) {
    if (parte.tipo === "texto" && parte.texto === "\n") destino.append(el("br"));
    else pintarPartes(destino, [parte]);
  }
}

function pintarMarcado(destino: HTMLElement, fuente: string): void {
  const nodos: HTMLElement[] = bloques(fuente).map((bloque: Bloque) => {
    switch (bloque.tipo) {
      case "parrafo": {
        const p = el("p");
        pintarConSaltos(p, bloque.partes);
        return p;
      }
      case "titulo": {
        const h = el(bloque.nivel === 1 ? "h3" : bloque.nivel === 2 ? "h4" : "h5");
        pintarPartes(h, bloque.partes);
        return h;
      }
      case "lista": {
        const lista = el(bloque.ordenada ? "ol" : "ul");
        if (bloque.ordenada && bloque.inicio !== 1) (lista as HTMLOListElement).start = bloque.inicio;
        for (const elemento of bloque.elementos) {
          const li = el("li");
          pintarPartes(li, elemento);
          lista.append(li);
        }
        return lista;
      }
      case "codigo": {
        const pre = el("pre");
        const code = el("code", undefined, bloque.texto);
        if (bloque.lengua) code.dataset["lengua"] = bloque.lengua;
        pre.append(code);
        return pre;
      }
      case "cita": {
        const cita = el("blockquote");
        pintarConSaltos(cita, bloque.partes);
        return cita;
      }
    }
  });
  destino.replaceChildren(...nodos);
}

// ── El estado de arriba y el redactor ──────────────────────────

function ponerEstado(
  como: "libre" | "ocupada" | "sin-conexion" | "conectando",
  frase: string,
  detalle?: string,
): void {
  app.dataset["estado"] = como;
  estado.dataset["estado"] = como;
  estadoTexto.replaceChildren(frase);
  if (detalle) estadoTexto.append(el("span", "estado-detalle", detalle));
}

/**
 * Arriba, lo que hace ahora (el paso del plan en curso) y, apagado, por que
 * paso del presupuesto va. Son dos cuentas distintas: "paso 3 de 24" son
 * llamadas al modelo, y el plan cuenta sus propios pasos en su tarjeta.
 */
function ponerTrabajando(): void {
  ponerEstado("ocupada", turno.enCurso ?? "Trabajando", turno.paso ? textoDelPaso(turno.paso.n, turno.paso.de) : undefined);
}

function ponerOcupada(si: boolean): void {
  ocupada = si;
  if (si) ponerTrabajando();
  else ponerEstado("libre", "Listo");
  // En el lateral, el punto que late va con la conversacion que trabaja.
  pintarHilos();
  nueva.disabled = si;
  // El modelo y la carpeta se cambian entre turnos: con uno en marcha, ni se abren.
  modeloBoton.disabled = si;
  modoBoton.disabled = si;
  donde.disabled = si;
  // El «+» sigue: lo adjunto va con el mensaje siguiente, que espera en la cola.
  masCarpeta.disabled = si;
  masCarpeta.title = si ? "Espera a que acabe el turno para cambiar de carpeta" : "";
  // Deshacer, igual: entre turnos. Una confirmacion abierta se va con el turno.
  for (const boton of columna.querySelectorAll<HTMLButtonElement>(".boton-volver")) ponerVolverDisponible(boton);
  if (si) {
    cerrarMenu();
    cerrarMenuModos();
    cerrarMenuCarpetas();
    cerrarMenuHilo();
    columna.querySelector(".pregunta-volver")?.remove();
  }
  if (saludo) {
    ponerModelo(saludo.modelo);
    ponerModo(saludo.soloPlan);
  }
  actualizarRedactor();
}

/** Con un turno en marcha y la caja vacia, el boton para. Con texto o archivos, envia (a la cola). */
function actualizarRedactor(): void {
  const hayTexto = texto.value.trim().length > 0 || pendientes.length > 0;
  const parar = ocupada && !hayTexto;
  redactor.dataset["modo"] = parar ? "parar" : "enviar";
  enviar.disabled = !parar && !hayTexto;
  enviar.setAttribute("aria-label", parar ? "Detener" : "Enviar");
  enviar.title = parar ? "Detener (Esc)" : "Enviar (Enter)";
}

function pintarCola(): void {
  enCola.replaceChildren(
    ...enviados.map(({ texto: t, archivos }) =>
      el("span", undefined, `En cola: ${[t, archivos ? archivosEnCifra(archivos) : ""].filter(Boolean).join(" · ")}`),
    ),
  );
  enCola.hidden = enviados.length === 0;
}

const archivosEnCifra = (n: number): string => `${n} ${n === 1 ? "archivo" : "archivos"}`;
const lineasEnCifra = (n: number): string => `${miles(n)} ${n === 1 ? "línea" : "líneas"}`;

/**
 * La ficha de un archivo: el tipo (su extension) en una baldosa, el nombre y
 * cuantas lineas. Con `quitar`, lleva su aspa: la de la caja, antes de enviar.
 */
function fichaDeAdjunto({ nombre, lineas }: AdjuntoVisto, quitar?: () => void): HTMLLIElement {
  const ficha = el("li", "adjunto");
  ficha.title = nombre;
  const extension = /\.([a-z0-9]{1,4})$/i.exec(nombre)?.[1];
  const tipo = el("span", "adjunto-tipo", extension?.toUpperCase());
  tipo.setAttribute("aria-hidden", "true");
  if (!extension) tipo.append(icono(...ICONOS.archivo));
  const textos = el("span", "adjunto-textos");
  textos.append(el("span", "adjunto-nombre", nombre), el("span", "adjunto-meta", lineasEnCifra(lineas)));
  ficha.append(tipo, textos);
  if (quitar) {
    const boton = el("button", "adjunto-quitar");
    boton.type = "button";
    boton.title = "Quitar";
    boton.setAttribute("aria-label", `Quitar ${nombre}`);
    boton.append(icono(...ICONOS.cerrar));
    boton.addEventListener("click", quitar);
    ficha.append(boton);
  }
  return ficha;
}

function pintarAdjuntos(): void {
  listaAdjuntos.replaceChildren(
    ...pendientes.map((adjunto, i) =>
      fichaDeAdjunto(adjunto, () => {
        pendientes.splice(i, 1);
        pintarAdjuntos();
        actualizarRedactor();
        texto.focus();
      }),
    ),
  );
  listaAdjuntos.hidden = pendientes.length === 0;
}

function autoAltura(): void {
  texto.style.height = "auto";
  texto.style.height = `${texto.scrollHeight}px`;
}

// ── Pintar cada evento ─────────────────────────────────────────

/**
 * Un icono de trazo. Se monta con `createElementNS` y trazos nuestros, fijos:
 * tampoco aqui entra HTML.
 */
function icono(...trazos: string[]): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of trazos) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

const ICONOS = {
  terminal: ["m6 8 4 4-4 4", "M12.5 17H18"],
  puntos: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  lapiz: ["M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16Z", "m13.5 6.5 4 4"],
  /** La carpeta de `ICONOS_16`, en esta rejilla: en un menu, con el trazo de los demas iconos del menu. */
  carpeta: [
    "M2.625 6.75A2.25 2.25 0 0 1 4.875 4.5H8.85C10.5 4.5 10.8 6.75 12.6 6.75H19.125A2.25 2.25 0 0 1 21.375 9V17.25A2.25 2.25 0 0 1 19.125 19.5H4.875A2.25 2.25 0 0 1 2.625 17.25ZM2.625 10.125H10.8C13.05 10.125 13.35 6.75 15.6 6.75",
  ],
  papelera: ["M4 7h16", "M9.5 7V4.5h5V7", "M6 7l1 13h10l1-13", "M10 11v5.5M14 11v5.5"],
  ejecutar: ["M8 5.5v13l10.5-6.5Z"],
  copiar: [
    "M9.5 8.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z",
    "M15.5 8.5v-3a1 1 0 0 0-1-1h-9a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h3",
  ],
  hecho: ["m5 12.5 4.5 4.5L19 7.5"],
  cerrar: ["M6 6l12 12", "M18 6 6 18"],
  archivo: ["M14 3.5H7A1.5 1.5 0 0 0 5.5 5v14A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5V8Z", "M14 3.5V8h4.5"],
  // Una flecha que vuelve hacia atras, como la de Claude Code bajo cada mensaje.
  volver: ["M4.75 12a7.25 7.25 0 1 0 2.12-5.13L4.75 9", "M4.75 4.75V9H9"],
  aviso: ["M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z", "M12 7.5v5", "M12 16.25h.01"],
  prohibido: ["M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z", "m5.65 5.65 12.7 12.7"],
};

/**
 * En la rejilla de 16 de la lupa y de los iconos de `index.html`, y con su grosor.
 *
 * La carpeta (usuario, 16-11: «mejorar el icono de carpeta»), para las recientes
 * del menu de la carpeta. La de antes, de 24 y dibujada a 16 px, salia con un
 * trazo de 1 px junto al de 1,6 de la lupa. Lleva el borde del frente subiendo
 * hasta la pestana, en UN trazo: el color lleva transparencia (`--tinta-2`), y
 * dos trazos que se cruzan pintan el cruce mas claro [visto, 16-11]. La misma en
 * `index.html`, en el chip de la carpeta; y alli, la abierta (el frente
 * inclinado) en «Elegir otra carpeta…» y en «Cambiar de carpeta…» del «+», que
 * abren otra. En el lateral ya no va (19-11: la fila de la carpeta, sin icono).
 */
const ICONOS_16 = {
  carpeta:
    "M1.75 4.5A1.5 1.5 0 0 1 3.25 3H5.9C7 3 7.2 4.5 8.4 4.5H12.75A1.5 1.5 0 0 1 14.25 6V11.5A1.5 1.5 0 0 1 12.75 13H3.25A1.5 1.5 0 0 1 1.75 11.5ZM1.75 6.75H7.2C8.7 6.75 8.9 4.5 10.4 4.5",
  /** Apunta a la derecha; con la carpeta abierta gira hacia abajo (estilo.css). */
  flecha: "M6.25 4 10.25 8l-4 4",
  /** La de los selectores (carpeta, modo, modelo y excepciones): centrada en y=8 para girar sin salto. */
  flechaAbajo: "M4.25 6.25 8 9.75l3.75-3.5",
};

function icono16(trazo: string): SVGSVGElement {
  const svg = icono(trazo);
  svg.setAttribute("viewBox", "0 0 16 16");
  return svg;
}

/**
 * Un boton que copia `texto` y lo confirma con el chulito durante 1,5 s. Hace
 * `preventDefault`: dentro del `<summary>` de una fila, el clic la abriria o la
 * cerraria ademas de copiar.
 */
function botonCopiar(texto: string, rotulo: string, hecho: string, clase: string): HTMLButtonElement {
  const boton = el("button", clase);
  boton.type = "button";
  const poner = (dibujo: string[], titulo: string): void => {
    boton.replaceChildren(icono(...dibujo));
    boton.title = titulo;
    boton.setAttribute("aria-label", titulo);
  };
  poner(ICONOS.copiar, rotulo);
  let vuelta: ReturnType<typeof setTimeout> | undefined;
  boton.addEventListener("click", (evento) => {
    evento.preventDefault();
    navigator.clipboard.writeText(texto).then(
      () => {
        poner(ICONOS.hecho, hecho);
        boton.dataset["copiado"] = "";
        // Dos clics seguidos: sin esto, la vuelta del primero quitaba el chulito del segundo antes de tiempo.
        clearTimeout(vuelta);
        vuelta = setTimeout(() => {
          poner(ICONOS.copiar, rotulo);
          delete boton.dataset["copiado"];
        }, 1500);
      },
      () => (boton.title = "No se pudo copiar"),
    );
  });
  return boton;
}

/**
 * Sin mensajes: el inicio de la maqueta, con el fondo a la vista. Sin los tres
 * encargos de ejemplo que traia la maqueta: parecian de un agente cualquiera
 * (usuario, 03-11).
 */
function vacio(): void {
  hayMensajes = false;
  app.dataset["vista"] = "inicio";
  const caja = el("div", "vacio");
  const marca = el("div", "vacio-icono");
  marca.append(icono(...ICONOS.terminal));
  const explicacion = saludo?.soloPlan
    ? "Modo plan: el agente lee y te propone cómo lo haría. No escribe, no borra y no corre nada."
    : "Dime qué quieres. Verás el plan que se hace y cada comando que ejecuta en tu máquina, con lo que devolvió.";
  caja.append(marca, el("h2", undefined, "¿Qué construimos hoy?"), el("p", "vacio-texto", explicacion));
  columna.replaceChildren(caja);
  pintarExcepciones();
  pintarSeguir();
}

/**
 * La lista entera de lo que puede hacer el agente en esta carpeta, en
 * Configuracion: se pinta al abrirla, con el modo y la carpeta de ese momento.
 * Las filas las decide `inicio.ts` con lo que dice el servidor; aqui solo se
 * montan, con `textContent` como todo lo demas.
 */
function pintarFicha(): void {
  carpetaNombre.textContent = saludo ? nombreDeAhora() : "esta carpeta";
  carpetaNombre.title = saludo?.carpeta ?? "";
  ficha.replaceChildren(...(saludo ? filasDeLaFicha(saludo.ficha, saludo.soloPlan).map(filaDeFicha) : []));
}

function filaDeFicha(fila: FilaDeFicha): HTMLDivElement {
  const caja = el("div", "ficha-fila");
  const dd = el("dd");
  if (fila.texto) dd.append(el("span", undefined, fila.texto));
  for (const codigo of fila.codigos ?? []) dd.append(el("code", undefined, codigo));
  if (fila.resto?.length) {
    // Los que no caben, a un clic: la lista entera es larga (25) y casi nadie la lee.
    const resto = el("span", "ficha-resto");
    resto.id = "ficha-resto";
    resto.hidden = true;
    resto.append(...fila.resto.map((r) => el("code", undefined, r)));
    const mas = el("button", "ficha-mas", `y ${fila.resto.length} más`);
    mas.type = "button";
    mas.setAttribute("aria-expanded", "false");
    mas.setAttribute("aria-controls", resto.id);
    mas.addEventListener("click", () => {
      const abrir = resto.hidden;
      resto.hidden = !abrir;
      mas.setAttribute("aria-expanded", String(abrir));
      mas.textContent = abrir ? "menos" : `y ${fila.resto!.length} más`;
    });
    dd.append(mas, resto);
  }
  if (fila.nota) dd.append(el("span", "ficha-nota", fila.nota));
  caja.append(el("dt", undefined, fila.rotulo), dd);
  return caja;
}

/**
 * «Seguir con…»: la ultima conversacion de esta carpeta, a un clic. Sale de la
 * misma lista que el lateral (la mas reciente primero), sin la abierta.
 */
function pintarSeguir(): void {
  const ultima = hilosDeAhora().find((h) => h.id !== hiloActual);
  seguir.hidden = !ultima;
  if (!ultima) return;
  seguir.dataset["hilo"] = ultima.id;
  seguirTitulo.textContent = ultima.titulo || "(sin título)";
  seguirCuando.textContent = haceCuanto(new Date(ultima.actualizado), new Date());
  seguir.title = `${ultima.titulo}\n${FECHA.format(new Date(ultima.actualizado))}`;
}

seguir.addEventListener("click", () => {
  const id = seguir.dataset["hilo"];
  if (id) retomar(id);
});

/**
 * Junto a la carpeta, un chip por cada cosa que en ESTA carpeta no es como
 * siempre (`excepcionesDe`); en una normal, ninguno. Al pulsarlo, el detalle en
 * un menu pequeno, como los demas de la caja.
 */
const ICONO_DE: Record<Excepcion["tipo"], string[]> = {
  deshacer: ICONOS.aviso,
  caja: ICONOS.aviso,
  reglas: ICONOS.prohibido,
  aprobados: ICONOS.hecho,
};
let excepcionAbierta: HTMLButtonElement | null = null;

function pintarExcepciones(): void {
  cerrarMenuExcepcion();
  const lista = saludo ? excepcionesDe(saludo.ficha, saludo.soloPlan) : [];
  excepcionesChips.replaceChildren(
    ...lista.map((x) => {
      const chip = el("button", `chip chip-boton chip-excepcion${x.alerta ? " chip-alerta" : ""}`);
      chip.type = "button";
      chip.setAttribute("aria-haspopup", "dialog");
      chip.setAttribute("aria-expanded", "false");
      chip.setAttribute("aria-controls", menuExcepcion.id);
      const flecha = icono16(ICONOS_16.flechaAbajo);
      flecha.classList.add("chip-flecha", "selector-flecha");
      chip.append(icono(...ICONO_DE[x.tipo]), el("span", undefined, x.chip), flecha);
      chip.addEventListener("click", () => (excepcionAbierta === chip ? cerrarMenuExcepcion() : abrirMenuExcepcion(chip, x)));
      return chip;
    }),
  );
}

function abrirMenuExcepcion(chip: HTMLButtonElement, x: Excepcion): void {
  cerrarMenuExcepcion();
  cerrarMenu();
  cerrarMenuModos();
  cerrarMenuCarpetas();
  cerrarMenuMas();
  excepcionAbierta = chip;
  excepcionTitulo.textContent = x.titulo;
  excepcionTexto.textContent = x.texto;
  excepcionCodigos.replaceChildren(...(x.codigos ?? []).map((c) => el("code", undefined, c)));
  excepcionCodigos.hidden = !x.codigos?.length;
  menuExcepcion.hidden = false;
  chip.setAttribute("aria-expanded", "true");
  colocarMenu(menuExcepcion);
  menuExcepcion.focus();
}

function cerrarMenuExcepcion(devolverFoco = false): void {
  if (!excepcionAbierta) return;
  const chip = excepcionAbierta;
  excepcionAbierta = null;
  menuExcepcion.hidden = true;
  chip.setAttribute("aria-expanded", "false");
  if (devolverFoco) chip.focus();
}

menuExcepcion.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cerrarMenuExcepcion(true);
  }
});

document.addEventListener("click", (e) => {
  if (excepcionAbierta && !(e.target as HTMLElement).closest("#excepciones")) cerrarMenuExcepcion();
});

function cerrarPensamiento(): void {
  if (!turno.pensando) return;
  turno.pensando.el.open = false;
  delete turno.pensando.el.dataset["vivo"];
  turno.pensando.resumen.textContent = "Pensó";
  turno.pensando = null;
}

function cerrarProsa(): void {
  if (!turno.prosa) return;
  turno.prosa.el.classList.remove("escribiendo");
  turno.prosa = null;
}

let pintadoPendiente = false;
/** Los trozos llegan de letra en letra: se repinta una vez por fotograma, no por trozo. */
function repintarProsa(): void {
  if (pintadoPendiente) return;
  pintadoPendiente = true;
  requestAnimationFrame(() => {
    pintadoPendiente = false;
    const prosa = turno.prosa;
    if (prosa) pintarMarcado(prosa.el, prosa.texto);
  });
}

function pintarPlan(pasos: PasoDelPlan[]): void {
  const hechos = pasos.filter((p) => p.estado === "hecho").length;
  const enCurso = pasos.find((p) => p.estado === "haciendo");
  turno.enCurso = enCurso?.texto ?? null;
  if (ocupada) ponerTrabajando();

  if (!turno.plan) {
    const caja = el("div", "plan");
    caja.setAttribute("role", "group");
    caja.setAttribute("aria-label", "Plan");
    const cabeza = el("div", "plan-cabeza");
    cabeza.append(el("span", undefined, "Plan"), el("span", "plan-cuenta"));
    const barra = el("div", "plan-barra");
    barra.setAttribute("aria-hidden", "true");
    caja.append(cabeza, barra, el("ol"));
    turno.plan = caja;
    anadir(caja);
  }
  const caja = turno.plan;
  caja.querySelector(".plan-cuenta")!.textContent = `${hechos} de ${pasos.length}`;
  // Un tramo por paso, del color de su estado. Se reutilizan, como las filas.
  const barra = caja.querySelector<HTMLDivElement>(".plan-barra")!;
  while (barra.children.length < pasos.length) barra.append(el("span"));
  while (barra.children.length > pasos.length) barra.lastElementChild!.remove();
  pasos.forEach((paso, i) => ((barra.children[i] as HTMLElement).dataset["estado"] = paso.estado));
  const lista = caja.querySelector("ol")!;
  // Se reutilizan las filas que ya estan: asi el tachado se anima al cambiar
  // de estado, en vez de aparecer ya tachado en una fila nueva.
  const filas = [...lista.children] as HTMLLIElement[];
  pasos.forEach((paso, i) => {
    let fila = filas[i];
    if (!fila) {
      // El numero lo pone el CSS (un contador); el texto va en linea para que
      // el tachado recorra todas sus lineas.
      fila = el("li", "paso");
      fila.append(el("span", "paso-texto"));
      lista.append(fila);
    }
    fila.dataset["estado"] = paso.estado;
    fila.querySelector(".paso-texto")!.textContent = paso.texto;
    fila.setAttribute("aria-label", pasoDicho(paso));
  });
  for (const sobra of filas.slice(pasos.length)) sobra.remove();
  pintarProgreso(pasos);
}

/** Lo que oye quien usa un lector de pantalla, en la tarjeta y en Progreso. */
function pasoDicho(paso: PasoDelPlan): string {
  return `${paso.texto}: ${paso.estado === "hecho" ? "hecho" : paso.estado === "haciendo" ? "en curso" : "pendiente"}`;
}

// ── Progreso: el plan de ahora, a la derecha ───────────────────

/**
 * El ultimo plan de esta conversacion, de este turno o de uno anterior, a la
 * derecha, como «Progress» de Claude Code (usuario, 19-11, con su captura): hasta
 * que llegue otro o se cambie de conversacion (`null`). La tarjeta del hilo se
 * queda: es lo que paso en cada turno, y en una ventana estrecha esto no cabe y
 * el CSS lo quita. Sin pasos no hay nada que ensenar.
 */
function pintarProgreso(pasos: PasoDelPlan[] | null): void {
  const hay = !!pasos?.length;
  progreso.hidden = !hay;
  // Sin plan, el boton de la barra no tendria nada que ensenar: fuera, no apagado.
  botonProgreso.hidden = !hay;
  // Con el, el hilo y la caja se apartan para dejarle su columna (estilo.css).
  if (hay) app.dataset["progreso"] = "si";
  else delete app.dataset["progreso"];
  if (!pasos) {
    progresoLista.replaceChildren();
    return;
  }
  // Las filas se reutilizan, como en la tarjeta: asi el chulito y el tachado se
  // animan al acabar un paso, en vez de salir ya hechos en una fila nueva.
  const filas = [...progresoLista.children] as HTMLLIElement[];
  pasos.forEach((paso, i) => {
    let fila = filas[i];
    if (!fila) {
      fila = el("li", "progreso-paso");
      fila.append(circuloDePaso(), el("span", "progreso-texto"));
      progresoLista.append(fila);
    }
    fila.dataset["estado"] = paso.estado;
    const texto = fila.querySelector<HTMLSpanElement>(".progreso-texto")!;
    texto.textContent = paso.texto;
    // Va en una linea, con «…» si no cabe: entero, al pasar por encima.
    texto.title = paso.texto;
    fila.setAttribute("aria-label", pasoDicho(paso));
  });
  for (const sobra of filas.slice(pasos.length)) sobra.remove();
}

/**
 * El circulo de un paso, con las tres piezas que el CSS enciende segun su estado:
 * el aro (pendiente), el arco que gira (en curso) y el relleno con su chulito
 * (hecho). Fijas y nuestras, como los iconos: aqui tampoco entra HTML.
 */
function circuloDePaso(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 18 18");
  svg.setAttribute("class", "progreso-icono");
  svg.setAttribute("aria-hidden", "true");
  const circulo = (clase: string): SVGCircleElement => {
    const c = document.createElementNS(ns, "circle");
    c.setAttribute("class", clase);
    c.setAttribute("cx", "9");
    c.setAttribute("cy", "9");
    c.setAttribute("r", "7.25");
    return c;
  };
  const giro = circulo("progreso-giro");
  // En centesimas de la vuelta: el arco mide lo mismo sea cual sea el radio.
  giro.setAttribute("pathLength", "100");
  const marca = document.createElementNS(ns, "path");
  marca.setAttribute("class", "progreso-marca");
  marca.setAttribute("d", "M5.6 9.3 7.85 11.5 12.4 6.9");
  // De 0 a 1: el CSS lo dibuja de una punta a la otra al acabar el paso.
  marca.setAttribute("pathLength", "1");
  svg.append(circulo("progreso-aro"), giro, marca);
  return svg;
}

/**
 * El boton de la barra lo quita y lo trae, como el del lateral (`data-plegado`):
 * oculto, el hilo vuelve a usar todo el ancho. Vale para toda la ventana, tambien
 * para el plan que llegue despues: lo decidio la persona. No se guarda al cerrar,
 * como el lateral plegado.
 */
botonProgreso.addEventListener("click", () => {
  const ocultar = app.dataset["progresoOculto"] !== "si";
  app.dataset["progresoOculto"] = ocultar ? "si" : "";
  const rotulo = ocultar ? "Ver el progreso" : "Ocultar el progreso";
  botonProgreso.setAttribute("aria-expanded", String(!ocultar));
  botonProgreso.setAttribute("aria-label", rotulo);
  botonProgreso.title = rotulo;
});

/** La flecha lo pliega a su cabecera, como el de Claude Code; vale para toda la ventana. */
progresoCabeza.addEventListener("click", () => {
  const abrir = progresoCabeza.getAttribute("aria-expanded") !== "true";
  progresoCabeza.setAttribute("aria-expanded", String(abrir));
  progreso.toggleAttribute("data-plegado", !abrir);
});

type Signo = "aviso" | "punto" | "comando" | "modelo" | "modo";
const SIGNOS: Record<Signo, string> = { aviso: "!", punto: "↺", comando: "/", modelo: "⇄", modo: "◐" };

/**
 * Una nota del registro. Devuelve su cuerpo, por si hay que colgarle un boton.
 * `trabajo`: va con lo que hace el turno y se pliega con sus herramientas (el punto).
 */
function nota(frase: string, signo: Signo = "aviso", trabajo = false): HTMLSpanElement {
  if (signo === "aviso" && !trabajo) {
    let ultima = columna.lastElementChild;
    if (ultima === lineaActividad) ultima = ultima.previousElementSibling;
    if (ultima instanceof HTMLElement && ultima.dataset["notaAviso"] === frase) {
      return ultima.querySelector<HTMLSpanElement>(".nota-cuerpo")!;
    }
  }
  const caja = el("div", "nota");
  if (signo === "aviso" && !trabajo) caja.dataset["notaAviso"] = frase;
  const marca = el("span", "nota-signo", SIGNOS[signo]);
  marca.dataset["signo"] = signo;
  marca.setAttribute("aria-hidden", "true");
  const cuerpo = el("span", "nota-cuerpo");
  cuerpo.append(el("span", undefined, frase));
  caja.append(marca, cuerpo);
  anadir(caja, trabajo);
  return cuerpo;
}

// ── La linea de actividad ──────────────────────────────────────

/**
 * Que hace el turno y desde cuando («Ejecutando un comando · 1 min 17 s»), la
 * ultima linea del hilo mientras hay turno (que dice y por que, en `espera.ts`).
 * Fuera de lo que lee el lector de pantalla: cambia cada segundo y el hilo es
 * `aria-live`; que hay un turno en marcha ya lo dice la pildora de arriba.
 *
 * El dibujo es nuestro: un loto (usuario, 19-11: «que no sea una estrella muy
 * generica, que sea un loto, e igual que Claude se pone en puntos y se
 * reconstruye»; antes, una estrella de cuatro puntas). Mientras trabaja se
 * deshace en una corona de puntos y vuelve a abrirse desde un capullo; mientras
 * te espera a ti, entero, solo respira. Todo el movimiento es del CSS (`.loto`).
 */
const lineaActividad = el("div", "actividad");
lineaActividad.setAttribute("aria-hidden", "true");
const textoActividad = el("span", "actividad-texto");
const tiempoActividad = el("span", "actividad-tiempo");
lineaActividad.append(loto(), textoActividad, tiempoActividad);

/**
 * Cinco petalos: los dos de fuera, los dos de dentro y el del centro, en ese
 * orden, que es el de atras hacia delante (cada uno tapa al anterior).
 */
function loto(): HTMLSpanElement {
  const flor = el("span", "loto");
  const petalos: [string, string?][] = [["afuera", "izq"], ["afuera", "der"], ["adentro", "izq"], ["adentro", "der"], ["centro"]];
  for (const [anillo, lado] of petalos) {
    const petalo = el("span", "petalo");
    petalo.dataset["anillo"] = anillo;
    if (lado) petalo.dataset["lado"] = lado;
    flor.append(petalo);
  }
  return flor;
}
let actividad: Actividad | null = null;

function pintarActividad(): void {
  if (!actividad || !ocupada || !hayMensajes) {
    lineaActividad.remove();
    return;
  }
  lineaActividad.dataset["quien"] = actividad.quien;
  // Solo si cambia: reescribirlo cada segundo reiniciaria el brillo que lo recorre.
  if (textoActividad.textContent !== actividad.texto) textoActividad.textContent = actividad.texto;
  tiempoActividad.textContent = textoDelTiempo(actividad.desde, Date.now()) ?? "";
  // Con un grupo trabajando, en su linea, como en Claude Code: lo que hace ahora
  // es lo de ese grupo. Si no, la ultima del hilo: lo que se anadio despues la
  // dejaria en medio.
  const grupo = turno.racha?.grupo;
  if (grupo) {
    if (lineaActividad.parentElement !== grupo.vivo) grupo.vivo.append(lineaActividad);
  } else if (columna.lastElementChild !== lineaActividad) {
    columna.append(lineaActividad);
  }
}

setInterval(pintarActividad, 1000);

function lineaDeCierre(datos: {
  tocados?: string[] | undefined;
  cambios?: ResumenDeCambios | undefined;
  uso?: UsoDelTurno | undefined;
  gasto?: string | undefined;
  pasos?: number | undefined;
}): HTMLDivElement {
  // El parte: cada dato con su rotulo. Los valores son los textos del motor tal
  // cual, para que la ventana y la terminal cuenten lo mismo con las mismas palabras.
  const parte = el("div", "parte");
  const dato = (rotulo: string, valor: string): void => {
    const span = el("span", undefined, valor);
    span.dataset["rotulo"] = rotulo;
    parte.append(span);
  };
  if (datos.cambios) dato("Cambios", datos.cambios.texto);
  else if (datos.tocados?.length) dato("Tocados", datos.tocados.join(", "));
  if (datos.uso) dato("Tokens", datos.uso.texto);
  if (datos.gasto) dato("Gasto", datos.gasto);
  if (datos.pasos !== undefined) dato("Pasos", String(datos.pasos));
  return parte;
}

/**
 * La tarjeta de los archivos, si los hay, y el parte. Con tarjeta, el parte ya no
 * dice «Cambios» ni «Tocados»: lo dice ella, con las mismas cuentas.
 */
function conTarjeta(
  evento: Parameters<typeof lineaDeCierre>[0] & { cambios?: ResumenDeCambios | undefined },
  pasos: number | undefined,
): HTMLElement[] {
  const tarjeta = evento.cambios ? tarjetaDeArchivos(evento.cambios) : null;
  const parte = lineaDeCierre({ ...evento, pasos, ...(tarjeta ? { cambios: undefined, tocados: undefined } : {}) });
  return tarjeta ? [tarjeta, parte] : [parte];
}

// ── Deshacer: volver a antes de un mensaje ─────────────────────

/**
 * El boton de deshacer de un mensaje (usuario, 25-09-2026: «un boton en cada
 * punto de retorno como claude»). Va debajo del mensaje cuyo turno guardo el
 * punto: volver ahi deja la carpeta como estaba antes de mandarlo. Solo los
 * archivos: la conversacion sigue, y el modelo se entera en el mensaje
 * siguiente. Antes de tocar nada se ensena que cambia y se pide que si.
 */
function ponerVolver(mensaje: HTMLElement, punto: string): void {
  const pie = mensaje.nextElementSibling;
  if (!(pie instanceof HTMLElement) || !pie.classList.contains("usuario-pie")) return;
  if (pie.querySelector(".boton-volver")) return; // uno por mensaje
  const boton = el("button", "usuario-accion boton-volver");
  boton.type = "button";
  boton.dataset["punto"] = punto;
  boton.setAttribute("aria-label", "Volver a antes de este mensaje");
  boton.append(icono(...ICONOS.volver));
  boton.addEventListener("click", () => void confirmarVolver(pie, boton, punto));
  // Entre la hora y copiar, como en Claude Code.
  const copiar = pie.querySelector(".usuario-copiar");
  if (copiar) copiar.before(boton);
  else pie.append(boton);
  ponerVolverDisponible(boton);
}

/** Con un turno en marcha no se deshace: ese turno esta escribiendo en la carpeta. */
function ponerVolverDisponible(boton: HTMLButtonElement): void {
  boton.disabled = ocupada;
  boton.title = ocupada
    ? "Espera a que acabe el turno para deshacer"
    : "Volver a antes de este mensaje: deja los archivos de la carpeta como estaban";
}

/**
 * El pie de un mensaje de la persona, como en Claude Code (usuario, 18-11-2026, con
 * su captura): cuanto hace que lo escribio, volver a antes de el (`ponerVolver`, al
 * llegar su punto) y copiarlo. Sale al pasar por el mensaje (`estilo.css`): siempre
 * a la vista, «estorbaba». Un hilo de antes del 18-11 no trae la hora: sin ella, no
 * se inventa.
 */
function pieDelMensaje(texto: string, cuando: string | undefined): { pie: HTMLDivElement; refrescar: () => void } {
  const pie = el("div", "usuario-pie");
  let refrescar = (): void => {};
  const fecha = cuando ? new Date(cuando) : null;
  if (fecha && !Number.isNaN(fecha.getTime())) {
    const hora = el("span", "usuario-hora");
    hora.title = fecha.toLocaleString("es", { dateStyle: "long", timeStyle: "short" });
    // «Hace 26 minutos» envejece: se rehace cada vez que se va a ver.
    refrescar = () => {
      const dicho = haceCuanto(fecha, new Date());
      hora.textContent = dicho.charAt(0).toUpperCase() + dicho.slice(1);
    };
    refrescar();
    pie.addEventListener("mouseenter", refrescar);
    pie.addEventListener("focusin", refrescar);
    pie.append(hora);
  }
  if (texto) pie.append(botonCopiar(texto, "Copiar el mensaje", "Copiado", "usuario-accion usuario-copiar"));
  return { pie, refrescar };
}

/** "nuevo.md", o "3 archivos": lo que vuelve atras, en corto. */
function archivosEnPalabras(cambios: ResumenDeCambios): string {
  if (cambios.archivos === 1 && cambios.rutas[0]) return cambios.rutas[0];
  return `${cambios.archivos} ${cambios.archivos === 1 ? "archivo" : "archivos"}`;
}

/** La caja de confirmar, debajo del boton. Una sola abierta a la vez. */
async function confirmarVolver(fila: HTMLElement, boton: HTMLButtonElement, punto: string): Promise<void> {
  columna.querySelector(".pregunta-volver")?.remove();
  // Es un icono: mientras se mira que cambia, gira hacia atras (`estilo.css`).
  boton.disabled = true;
  boton.setAttribute("aria-busy", "true");
  let cambios: ResumenDeCambios | null = null;
  let fallo = "";
  try {
    ({ cambios } = (await llamar("/api/deshacer-previa", { punto })) as { cambios: ResumenDeCambios });
  } catch (error) {
    fallo = (error as Error).message;
  }
  boton.removeAttribute("aria-busy");
  ponerVolverDisponible(boton);
  // Mientras se miraba pudo empezar un turno: entonces no se ofrece nada.
  if (ocupada) return;

  const caja = el("div", "pregunta pregunta-volver");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Volver a antes de este mensaje");
  caja.append(el("p", "pregunta-rotulo", "Volver a antes de este mensaje"));
  const botones = el("div", "pregunta-botones");
  const cerrar = (): void => {
    caja.remove();
    boton.focus();
  };
  const cancelar = el("button", "boton-sobrio", cambios?.archivos ? "Cancelar" : "Cerrar");
  cancelar.type = "button";
  cancelar.addEventListener("click", cerrar);
  caja.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    cerrar();
  });

  if (!cambios) {
    caja.append(el("p", undefined, `No se puede: ${fallo}.`));
    botones.append(cancelar);
  } else if (!cambios.archivos) {
    caja.append(el("p", undefined, "La carpeta ya está como antes de este mensaje: no hay nada que deshacer."));
    botones.append(cancelar);
  } else {
    const lista = el("p");
    lista.append(`Vuelven atrás ${cambios.archivos} ${cambios.archivos === 1 ? "archivo" : "archivos"}: `);
    cambios.rutas.forEach((ruta, i) => lista.append(i ? ", " : "", el("code", undefined, ruta)));
    const resto = cambios.archivos - cambios.rutas.length;
    lista.append(resto > 0 ? ` y ${resto} más.` : ".");
    caja.append(
      lista,
      el(
        "p",
        "pregunta-nota",
        "También vuelve atrás lo que hayas cambiado tú a mano en esta carpeta desde entonces. " +
          "Antes se guarda cómo está ahora, para poder rehacerlo. La conversación no cambia.",
      ),
    );
    const si = el("button", "boton-primario", "Volver atrás");
    si.type = "button";
    si.addEventListener("click", () => {
      si.disabled = true;
      cancelar.disabled = true;
      // Lo que cambio lo pinta el evento `deshecho`, en todas las ventanas.
      llamar("/api/deshacer", { punto }).then(cerrar, (error: unknown) => {
        botones.replaceChildren(cancelar);
        cancelar.disabled = false;
        cancelar.textContent = "Cerrar";
        botones.before(el("p", undefined, `No se pudo: ${(error as Error).message}.`));
        cancelar.focus();
      });
    });
    botones.append(si, cancelar);
  }
  caja.append(botones);
  fila.after(caja);
  // Se esta mirando ese mensaje, no el final. [visto en el panel, 25-09-2026]
  // Sin esto, con la vista abajo del todo, el hilo bajaba al crecer con la caja
  // y la dejaba cortada por arriba.
  seguimiento.soltar();
  caja.scrollIntoView({ block: "nearest" });
  // El foco va al boton que no destruye, como en la pregunta de borrar.
  cancelar.focus({ preventScroll: true });
}

/** Rehacer vale hasta el turno siguiente (ver `Conversacion.volverA`): despues se quita, no se apaga. */
function quitarRehaceres(): void {
  for (const boton of rehaceres.values()) boton.remove();
  rehaceres.clear();
}

/**
 * La pregunta de borrar, con la forma de la de ejecutar (cabecera con su X, lo
 * que se toca en su linea, la accion a la izquierda y el «no» a la derecha) y
 * los colores de la ventana. Sin rojo (usuario, 03-11: «Claude Code no hace
 * esto»): rojo es lo que salio mal, y esto aun no ha pasado. Lo que borra lo
 * dice el icono de la papelera y la palabra.
 */
function preguntar(detalle: string): void {
  const caja = el("div", "pregunta pregunta-borrar");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Pregunta antes de borrar");
  const cabecera = el("div", "pregunta-cabecera");
  const rotulo = el("p", "pregunta-rotulo", "Permiso para borrar");
  const cerrar = el("button", "pregunta-icono pregunta-cerrar");
  cerrar.setAttribute("aria-label", "No borrar");
  cerrar.title = "No borrar";
  cerrar.append(icono(...ICONOS.cerrar));
  cabecera.append(rotulo, cerrar);
  const linea = el("div", "pregunta-linea");
  linea.append(el("code", undefined, detalle));
  const botones = el("div", "pregunta-botones");
  const si = el("button", "boton-primario");
  si.append(icono(...ICONOS.papelera), el("span", undefined, "Borrar"));
  const no = el("button", "boton-sobrio boton-no", "No borrar");
  for (const boton of [si, no, cerrar]) boton.type = "button";
  const contestar = (valor: boolean): void => {
    si.disabled = true;
    no.disabled = true;
    cerrar.disabled = true;
    const frase = valor ? "Borrado permitido." : "No se borra.";
    caja.dataset["frase"] = frase;
    llamar("/api/permiso", { si: valor }).then(
      () => cerrarPregunta(caja, frase),
      () => {
        delete caja.dataset["frase"];
        si.disabled = false;
        no.disabled = false;
        cerrar.disabled = false;
      },
    );
  };
  si.addEventListener("click", () => contestar(true));
  no.addEventListener("click", () => contestar(false));
  cerrar.addEventListener("click", () => contestar(false));
  botones.append(si, no);
  caja.append(cabecera, linea, botones);
  turno.pregunta = caja;
  anadir(caja);
  // El foco va al boton que no destruye: un Enter distraido no borra nada.
  no.focus();
}

/**
 * La pregunta de una linea de `correr` con programas de fuera de la lista
 * [usuario, 02-11]: la linea entera, tal cual, y que va fuera de la caja. Tres
 * botones, o dos si alguno va escrito con su ruta (no se puede guardar), y el foco
 * en «No ejecutar», como en la de borrar.
 *
 * El diseno es el del usuario (02-11), sin el escudo que traia: un panel como el
 * resto, sin rojo (rojo es lo que salio mal). La X contesta «No ejecutar», y el
 * boton de la linea la copia: los dos hacen algo, si no no estarian.
 */
function preguntarCorrer(linea: string, correr: { programas: string[]; guardable: boolean; aviso: string }): void {
  const caja = el("div", "pregunta pregunta-correr");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Pregunta antes de correr fuera de la caja");
  const cabecera = el("div", "pregunta-cabecera");
  const rotulo = el("p", "pregunta-rotulo", "Permiso para ejecutar");
  const cerrar = el("button", "pregunta-icono pregunta-cerrar");
  cerrar.setAttribute("aria-label", "No ejecutar");
  cerrar.title = "No ejecutar";
  cerrar.append(icono(...ICONOS.cerrar));
  cabecera.append(rotulo, cerrar);

  // «fuera», resaltado como en el diseno; el texto lo manda el motor (la terminal
  // lo pone en mayusculas, que alli no hay negrita). Si cambia, sale tal cual.
  const aviso = el("p", "pregunta-aviso");
  const [antes, despues] = correr.aviso.split("FUERA", 2);
  if (despues === undefined) aviso.textContent = correr.aviso;
  else aviso.append(antes ?? "", el("strong", undefined, "fuera"), despues);

  const comando = lineaCopiable(linea, "Copiar la línea", "Copiada");

  const botones = el("div", "pregunta-botones");
  const si = el("button", "boton-ejecutar");
  si.append(icono(...ICONOS.ejecutar), el("span", undefined, "Ejecutar"));
  const nombres = correr.programas.join(", ");
  const siempre = correr.guardable
    ? el("button", "boton-sobrio boton-siempre", `Ejecutar y no volver a preguntar por ${nombres} aquí`)
    : null;
  const no = el("button", "boton-sobrio boton-no", "No ejecutar");
  const todos = [si, ...(siempre ? [siempre] : []), no, cerrar];
  for (const boton of todos) boton.type = "button";
  const contestar = (valor: boolean | "siempre"): void => {
    for (const boton of todos) boton.disabled = true;
    const frase =
      valor === "siempre" ? `Ejecutado; no vuelvo a preguntar por ${nombres} en esta carpeta.` : valor ? "Ejecución permitida." : "No se ejecuta.";
    caja.dataset["frase"] = frase;
    llamar("/api/permiso", { si: valor }).then(
      () => cerrarPregunta(caja, frase),
      () => {
        delete caja.dataset["frase"];
        for (const boton of todos) boton.disabled = false;
      },
    );
  };
  si.addEventListener("click", () => contestar(true));
  siempre?.addEventListener("click", () => contestar("siempre"));
  no.addEventListener("click", () => contestar(false));
  cerrar.addEventListener("click", () => contestar(false));
  botones.append(si, ...(siempre ? [siempre] : []), no);
  caja.append(cabecera, aviso, comando, botones);
  turno.pregunta = caja;
  anadir(caja);
  // El foco va al boton que no ejecuta: un Enter distraido no corre nada.
  no.focus();
}

/**
 * Un texto que se aprueba tal cual (la linea de `correr`, una ruta de fuera), en su
 * caja y con su boton de copiar: puede ser largo, y copiarlo es la forma de mirarlo
 * con calma en otra parte.
 */
function lineaCopiable(texto: string, rotulo: string, hecho: string): HTMLDivElement {
  const linea = el("div", "pregunta-linea");
  linea.append(el("code", undefined, texto), botonCopiar(texto, rotulo, hecho, "pregunta-icono"));
  return linea;
}

/**
 * La pregunta antes de salir de la carpeta de trabajo (usuario, 02-11): que se hace,
 * con la ruta REAL, el aviso (alli no hay deshacer, o lo leido va al modelo) y tres
 * botones: «Si», «Si, y no volver a preguntar por esa carpeta» (en esta conversacion;
 * no si es una raiz de disco) y «No», con el foco en «No».
 *
 * Con el diseno de la de `correr` (usuario, 02-11: «que vaya igual que correr»): su
 * clase y sus piezas. La X contesta «No», como alli.
 */
function preguntarFuera(fuera: {
  herramienta: string;
  rutas: Array<{ ruta: string; acceso: "leer" | "escribir" }>;
  carpetas: string[];
  guardable: boolean;
  aviso: string;
  comando?: string;
}): void {
  const caja = el("div", "pregunta pregunta-correr pregunta-fuera");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Pregunta antes de salir de la carpeta de trabajo");
  const cabecera = el("div", "pregunta-cabecera");
  const rotulo = el("p", "pregunta-rotulo", "Permiso fuera de la carpeta de trabajo");
  const cerrar = el("button", "pregunta-icono pregunta-cerrar");
  cerrar.setAttribute("aria-label", "No");
  cerrar.title = "No";
  cerrar.append(icono(...ICONOS.cerrar));
  cabecera.append(rotulo, cerrar);

  // «fuera», resaltado como en la de `correr`; si el motor cambia el texto, sale tal cual.
  const aviso = el("p", "pregunta-aviso");
  const [antes, despues] = fuera.aviso.split("fuera", 2);
  if (despues === undefined) aviso.textContent = fuera.aviso;
  else aviso.append(antes ?? "", el("strong", undefined, "fuera"), despues);

  const verbo = (acceso: "leer" | "escribir"): string => {
    if (acceso === "leer") return fuera.herramienta === "listar" || fuera.herramienta === "correr" ? "Entrar en" : "Leer";
    if (fuera.herramienta === "borrar") return "Borrar";
    if (fuera.herramienta === "mover") return "Mover";
    return "Escribir en";
  };
  const rutas = fuera.rutas.flatMap((r) => [
    el("p", "pregunta-aviso", verbo(r.acceso)),
    lineaCopiable(r.ruta, "Copiar la ruta", "Copiada"),
  ]);
  const linea = fuera.comando === undefined ? [] : [lineaCopiable(fuera.comando, "Copiar la línea", "Copiada")];

  const botones = el("div", "pregunta-botones");
  const si = el("button", "boton-ejecutar");
  si.append(icono(...ICONOS.hecho), el("span", undefined, "Sí"));
  const carpetas = fuera.carpetas.join(", ");
  const siempre = fuera.guardable
    ? el("button", "boton-sobrio boton-siempre", `Sí, y no volver a preguntar por ${carpetas} en esta conversación`)
    : null;
  const no = el("button", "boton-sobrio boton-no", "No");
  const todos = [si, ...(siempre ? [siempre] : []), no, cerrar];
  for (const boton of todos) boton.type = "button";
  const contestar = (valor: boolean | "siempre"): void => {
    for (const boton of todos) boton.disabled = true;
    const frase =
      valor === "siempre" ? `Permitido; no vuelvo a preguntar por ${carpetas} en esta conversación.` : valor ? "Permitido." : "No se toca.";
    caja.dataset["frase"] = frase;
    llamar("/api/permiso", { si: valor }).then(
      () => cerrarPregunta(caja, frase),
      () => {
        delete caja.dataset["frase"];
        for (const boton of todos) boton.disabled = false;
      },
    );
  };
  si.addEventListener("click", () => contestar(true));
  siempre?.addEventListener("click", () => contestar("siempre"));
  no.addEventListener("click", () => contestar(false));
  cerrar.addEventListener("click", () => contestar(false));
  botones.append(si, ...(siempre ? [siempre] : []), no);
  caja.append(cabecera, aviso, ...linea, ...rutas, botones);
  turno.pregunta = caja;
  anadir(caja);
  // El foco va al que no toca nada: un Enter distraido no sale de la carpeta.
  no.focus();
}

function preguntarWeb(web: { url: string; dominio: string; guardable: boolean; aviso: string }): void {
  const caja = el("div", "pregunta pregunta-correr");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Pregunta antes de consultar una página web");
  const cabecera = el("div", "pregunta-cabecera");
  const rotulo = el("p", "pregunta-rotulo", "Permiso para consultar web");
  const cerrar = el("button", "pregunta-icono pregunta-cerrar");
  cerrar.setAttribute("aria-label", "No consultar");
  cerrar.title = "No consultar";
  cerrar.append(icono(...ICONOS.cerrar));
  cabecera.append(rotulo, cerrar);

  const aviso = el("p", "pregunta-aviso", web.aviso);
  const linea = lineaCopiable(web.url, "Copiar la URL", "Copiada");

  const botones = el("div", "pregunta-botones");
  const si = el("button", "boton-ejecutar", "Consultar");
  const siempre = web.guardable
    ? el("button", "boton-sobrio boton-siempre", `Sí, y no volver a preguntar por ${web.dominio} en esta conversación`)
    : null;
  const no = el("button", "boton-sobrio boton-no", "No consultar");
  const todos = [si, ...(siempre ? [siempre] : []), no, cerrar];
  for (const boton of todos) boton.type = "button";
  const contestar = (valor: boolean | "siempre"): void => {
    for (const boton of todos) boton.disabled = true;
    const frase =
      valor === "siempre"
        ? `Permitido; no vuelvo a preguntar por ${web.dominio} en esta conversación.`
        : valor
          ? "Consulta permitida."
          : "No se consulta.";
    caja.dataset["frase"] = frase;
    llamar("/api/permiso", { si: valor }).then(
      () => cerrarPregunta(caja, frase),
      () => {
        delete caja.dataset["frase"];
        for (const boton of todos) boton.disabled = false;
      },
    );
  };
  si.addEventListener("click", () => contestar(true));
  siempre?.addEventListener("click", () => contestar("siempre"));
  no.addEventListener("click", () => contestar(false));
  cerrar.addEventListener("click", () => contestar(false));
  botones.append(si, ...(siempre ? [siempre] : []), no);
  caja.append(cabecera, aviso, linea, botones);
  turno.pregunta = caja;
  anadir(caja);
  no.focus();
}

function cerrarPregunta(caja: HTMLDivElement, frase: string): void {
  if (caja.dataset["contestada"] !== undefined) return;
  caja.dataset["contestada"] = "";
  caja.querySelector(".pregunta-botones")?.replaceWith(el("p", undefined, frase));
  // La X ya no tiene nada que contestar.
  caja.querySelector(".pregunta-cerrar")?.remove();
  if (turno.pregunta === caja) turno.pregunta = null;
}

function cerrarTurno(): void {
  cerrarPensamiento();
  cerrarProsa();
  // [visto, 02-11, con el proveedor de mentira] Con un «no», el turno acaba antes de
  // que vuelva la respuesta de `/api/permiso`, y salia «Sin contestar» habiendola
  // contestado: lo contestado ya tiene su frase.
  if (turno.pregunta) cerrarPregunta(turno.pregunta, turno.pregunta.dataset["frase"] ?? "Sin contestar: el turno acabó antes.");
  // Con el dibujo tambien: solo con el estado, la fila salia roja y sin marca.
  if (turno.herramienta?.dataset["estado"] === "corriendo") marcar(turno.herramienta, "falla");
  cerrarRacha();
  turno = turnoNuevo();
}

/**
 * Una linea al acabar. Sin chulito, como en Claude Code (usuario, 18-11): que acabo
 * lo dicen el verbo («Leyendo» pasa a «Leyó») y que deja de brillar; que fallo, el
 * infinitivo («Leer») y «falló» en rojo. `sigue` es una linea que paso a segundo
 * plano por el plazo: no ha acabado, y lo dice su `meta`.
 */
function marcar(caja: HTMLDetailsElement, estado: "bien" | "falla" | "sigue"): void {
  caja.dataset["estado"] = estado;
  const pieza = turno.racha?.piezas.get(caja);
  if (pieza) {
    pieza.estado = estado;
    pieza.nuevo = caja.dataset["nuevo"] !== undefined;
    pintarGrupo();
  }
  // Un comando no lleva verbo: dice lo que hace o es el comando.
  const rotulo = caja.querySelector(".herramienta-nombre");
  if (rotulo) {
    rotulo.textContent =
      partesDeLinea(
        { nombre: caja.dataset["nombre"] ?? "", pista: caja.dataset["ruta"] ?? "" },
        estado,
        caja.dataset["nuevo"] !== undefined,
      ).verbo ?? "";
  }
  // El resultado dice por que fallo («salida 2»); sin el (el turno se corto con ella
  // en marcha), al menos que fallo: antes lo decia la X roja.
  const meta = caja.querySelector<HTMLSpanElement>(".herramienta-meta")!;
  if (estado === "falla" && !meta.textContent) {
    meta.textContent = "falló";
    meta.dataset["salida"] = "falla";
  }
}

/**
 * «+10 −13» junto a la ruta, como en Claude Code: verde lo anadido, rojo lo
 * quitado. Sin el lado que es cero; si no cambio nada, en palabras.
 */
function ponerCuentas(caja: HTMLDetailsElement, cambio: CambioDeArchivo): void {
  const { texto, aproximado } = cuentas(cambio);
  const lugar = el("span", "herramienta-cuentas");
  if (!texto) {
    lugar.append(el("span", "cuenta-igual", "sin cambios"));
  } else {
    const [mas, menos] = texto;
    // Leido en voz alta, «+10 −13» no se entiende: se dice entero.
    const dicho = [mas && `${cambio.anadidas} añadidas`, menos && `${cambio.quitadas} quitadas`].filter(Boolean).join(", ");
    lugar.setAttribute("aria-label", `${aproximado ? "Más o menos " : ""}${dicho}`);
    // Pasaba de mil lineas por los dos lados y no se comparo una a una (`diferencia.ts`).
    if (aproximado) lugar.append(el("span", "cuenta-igual", "≈"));
    if (mas) lugar.append(el("span", "cuenta-mas", mas));
    if (menos) lugar.append(el("span", "cuenta-menos", menos));
    if (aproximado) lugar.title = "Aproximado: los dos eran tan distintos que no se compararon línea a línea";
  }
  // Pegadas al texto, como en Claude Code: «Editó estilo.css +10 −13 ›».
  caja.querySelector(".herramienta-linea")!.after(lugar);
}

/**
 * Lo que penso desde el paso anterior, dentro de este paso: arriba de lo que se ve
 * al abrirlo. Su fila «Pensó» se va (usuario, 18-11: once filas para cuatro lecturas
 * y una escritura eran «muchas cosas»; la mitad eran «Pensó»). Uno vacio (Opus a
 * veces solo manda la firma) no deja nada.
 */
function meterLoPensado(cuerpo: HTMLDivElement): void {
  const racha = turno.racha;
  if (!racha) return;
  const textos: HTMLElement[] = [];
  for (const pensado of racha.pensados.splice(0)) {
    const texto = pensado.querySelector<HTMLElement>(".pensamiento-texto");
    if (texto?.textContent?.trim()) textos.push(texto);
    pensado.remove();
    racha.elementos = racha.elementos.filter((e) => e !== pensado);
  }
  cuerpo.prepend(...textos);
}

/**
 * Las lineas que leyo, detras del archivo y en gris, como Claude Code (usuario,
 * 18-11, con su captura: «Leído estilo.css (1–30, 31–60)»). Leido entero no lleva
 * nada. La misma lectura que la fila de antes (el mismo archivo, sin nada entre
 * medias) va en esa fila, con su trozo detras: si entre las dos lo hubiera
 * editado, habria otra fila en medio y no se juntan.
 */
function ponerLectura(caja: HTMLDetailsElement, lectura: { desde: number; hasta: number; total: number }): void {
  const anterior = caja.previousElementSibling;
  const junta =
    anterior instanceof HTMLDetailsElement &&
    anterior.dataset["nombre"] === "leer_archivo" &&
    anterior.dataset["estado"] === "bien" &&
    anterior.dataset["ruta"] === caja.dataset["ruta"] &&
    anterior.dataset["lecturas"] !== undefined;
  const fila = junta ? anterior : caja;
  const lecturas = [...JSON.parse(fila.dataset["lecturas"] ?? "[]"), lectura] as (typeof lectura)[];
  fila.dataset["lecturas"] = JSON.stringify(lecturas);
  if (junta) {
    // Lo de esta (lo que penso antes y lo que leyo) pasa detras de lo de la otra.
    // Su ruta no: es la misma, y ya esta arriba.
    const suyo = [...caja.querySelector(".herramienta-cuerpo")!.children].filter((e) => !e.classList.contains("lectura-ruta"));
    fila.querySelector(".herramienta-cuerpo")!.append(...suyo);
    caja.remove();
    const racha = turno.racha;
    if (racha) {
      racha.elementos = racha.elementos.filter((e) => e !== caja);
      racha.piezas.delete(caja);
      pintarGrupo();
    }
  }
  const trozos = lecturas.some((l) => l.desde > 1 || l.hasta < l.total)
    ? `(${lecturas.map((l) => `${l.desde.toLocaleString("es")}–${l.hasta.toLocaleString("es")}`).join(", ")})`
    : "";
  let lugar = fila.querySelector<HTMLSpanElement>(".herramienta-tramo");
  if (!lugar) {
    lugar = el("span", "herramienta-tramo");
    fila.querySelector(".herramienta-linea")!.after(lugar);
  }
  lugar.textContent = trozos;
  lugar.title = lecturas.length === 1 ? `De ${lecturas[0]!.total.toLocaleString("es")} líneas` : `${lecturas.length} lecturas`;
}

/**
 * Lo que leyo, como lo ensena Claude Code al abrir su lectura (usuario, 19-11, con
 * su captura): la ruta arriba, una vez, y un recuadro con el numero de cada linea
 * en una columna gris y el codigo pegado a el (`lineasLeidas`, `filas.ts`); una
 * linea larga sigue debajo del codigo, no del numero. Sin lineas numeradas (algo
 * que no se esperaba), el texto tal cual.
 */
function ponerLoLeido(caja: HTMLDetailsElement, cuerpo: HTMLDivElement, texto: string): void {
  if (!cuerpo.querySelector(".lectura-ruta")) cuerpo.prepend(el("div", "lectura-ruta", caja.dataset["ruta"] ?? ""));
  const leido = lineasLeidas(texto);
  if (!leido) {
    cuerpo.append(el("pre", "herramienta-salida", texto));
    return;
  }
  if (leido.antes) cuerpo.append(el("p", "lectura-nota", leido.antes));
  const vista = el("div", "lectura");
  for (const linea of leido.lineas) {
    const n = el("span", "lectura-n", String(linea.n));
    n.setAttribute("aria-hidden", "true");
    vista.append(n, el("span", "lectura-texto", linea.texto));
  }
  cuerpo.append(vista);
  if (leido.despues) cuerpo.append(el("p", "lectura-nota", leido.despues));
}

// ── Los archivos del turno ─────────────────────────────────────

/**
 * Lo que cambio el turno en el disco, como la tarjeta de Claude Code (usuario, 18-11,
 * con su captura: «que diga editó 2 archivos, el total de lineas mas y menos, y que se
 * pueda desplegar y ver», sin copiarle todo): «Editó 2 archivos +215 −111», que se abre
 * en la lista, y cada archivo en su diff. Con uno solo, abrirla es ver su diff. Las
 * cuentas son las de git, las que decia «Cambios» en el parte; los diffs, desde el
 * punto de retorno (`archivosCambiados`, en `puntos.ts`).
 */
function tarjetaDeArchivos(cambios: ResumenDeCambios): HTMLDetailsElement | null {
  const archivos = cambios.porArchivo;
  if (!archivos?.length) return null;
  const tarjeta = el("details", "archivos");
  const resumen = el("summary", "archivos-resumen");
  const titulo = el("span", "archivos-titulo");
  const verbo = archivos.every((a) => a.cambio?.creado) ? "Creó" : archivos.every((a) => a.borrado) ? "Borró" : "Editó";
  const solo = cambios.archivos === 1 ? archivos[0] : undefined;
  titulo.append(`${verbo} `);
  if (solo) titulo.append(el("span", "archivos-ruta", solo.ruta));
  else titulo.append(`${cambios.archivos.toLocaleString("es")} archivos`);
  resumen.append(icono(...ICONOS.archivo), titulo, cuentasDeArchivos(cambios.anadidas, cambios.quitadas));
  tarjeta.append(resumen);
  if (solo) {
    tarjeta.append(cuerpoDeArchivo(solo));
    return tarjeta;
  }
  const lista = el("ul", "archivos-lista");
  for (const archivo of archivos) lista.append(filaDeArchivo(archivo));
  const sobran = cambios.archivos - archivos.length;
  if (sobran > 0) lista.append(el("li", "archivos-mas", `y ${sobran.toLocaleString("es")} más`));
  tarjeta.append(lista);
  return tarjeta;
}

/** Una fila de la lista: la ruta, si es nuevo o se borro, sus cuentas, y al abrirla su diff. */
function filaDeArchivo(archivo: ArchivoCambiado): HTMLLIElement {
  const fila = el("li");
  const caja = el("details", "archivo");
  const resumen = el("summary");
  const ruta = el("span", "archivo-ruta", archivo.ruta);
  ruta.title = archivo.ruta;
  const etiqueta = archivo.cambio?.creado ? "nuevo" : archivo.borrado ? "borrado" : "";
  resumen.append(ruta, el("span", "archivo-etiqueta", etiqueta), cuentasDeArchivos(archivo.anadidas, archivo.quitadas));
  caja.append(resumen, cuerpoDeArchivo(archivo));
  fila.append(caja);
  return fila;
}

/** El diff de un archivo, o por que no lo hay (un binario, uno con claves…). */
function cuerpoDeArchivo(archivo: ArchivoCambiado): HTMLElement {
  if (archivo.cambio) return vistaDelCambio(archivo.cambio);
  return el("p", "archivo-sin-ver", archivo.sinVer ?? "Su diff no está disponible.");
}

/** «+215 −111» como en la fila de una herramienta (`cuentas`); sin lineas, un binario. */
function cuentasDeArchivos(anadidas: number | null, quitadas: number | null): HTMLSpanElement {
  const lugar = el("span", "herramienta-cuentas archivos-cuentas");
  if (anadidas === null || quitadas === null) {
    lugar.append(el("span", "cuenta-igual", "binario"));
    return lugar;
  }
  const { texto } = cuentas({ creado: false, anadidas, quitadas, tramos: [], sinEnsenar: 0, aproximado: false });
  if (!texto) return lugar;
  const [mas, menos] = texto;
  lugar.setAttribute("aria-label", [mas && `${anadidas} añadidas`, menos && `${quitadas} quitadas`].filter(Boolean).join(", "));
  if (mas) lugar.append(el("span", "cuenta-mas", mas));
  if (menos) lugar.append(el("span", "cuenta-menos", menos));
  return lugar;
}

/**
 * Lo que se ejecuto, como en Claude Code (usuario, 18-11, con sus capturas): el
 * comando entero en su recuadro, en la letra del codigo y con su `$`, y copiar
 * arriba a la derecha. Al acabar, `ponerSalida` pone la salida DEBAJO, suelta.
 */
function recuadroDelComando(comando: string): HTMLDivElement {
  const recuadro = el("div", "terminal");
  const linea = el("pre", "terminal-comando");
  const signo = el("span", "terminal-signo", "$ ");
  signo.setAttribute("aria-hidden", "true");
  linea.append(signo, comando);
  recuadro.append(linea);
  if (comando) recuadro.append(botonCopiar(comando, "Copiar el comando", "Copiado", "terminal-copiar"));
  return recuadro;
}

/** La salida de un comando, debajo de su recuadro y fuera de el. Como acabo («salida 0») ya va en la fila. */
function ponerSalida(recuadro: HTMLDivElement, salida: string): void {
  recuadro.after(el("pre", "terminal-salida", salida));
}

/**
 * El cambio abierto, como en un editor: el numero de linea, el signo y la linea,
 * verde con su barra lo anadido y rojo lo quitado, y «⋯» entre trozos. Una sola
 * rejilla para todo el diff: los numeros de todos los trozos caen en la misma
 * columna. Un archivo creado va sin signo (`data-creado`: todo seria `+`). Con
 * `textContent`, como todo: es texto del modelo y de los archivos.
 */
function vistaDelCambio(cambio: CambioDeArchivo): HTMLDivElement {
  const vista = el("div", "cambio");
  if (cambio.creado) vista.dataset["creado"] = "";
  const fila = (clase: string, tipo: string, n: string, signo: string, texto: string): HTMLDivElement => {
    const linea = el("div", clase);
    linea.dataset["tipo"] = tipo;
    linea.append(el("span", "cambio-n", n), el("span", "cambio-signo", signo), el("span", "cambio-texto", texto));
    return linea;
  };
  for (const [i, tramo] of cambio.tramos.entries()) {
    if (i > 0) vista.append(fila("cambio-linea cambio-corte", "corte", "⋯", "", ""));
    for (const linea of tramo) {
      const signo = linea.tipo === "=" ? "" : linea.tipo;
      vista.append(fila("cambio-linea", linea.tipo, String(linea.n), signo, linea.texto));
    }
  }
  if (cambio.sinEnsenar) {
    const cuantas = cambio.sinEnsenar.toLocaleString("es");
    vista.append(fila("cambio-linea cambio-mas", "mas", "", "", `… y ${cuantas} ${cambio.sinEnsenar === 1 ? "línea más" : "líneas más"} que no se enseñan aquí`));
  }
  if (!cambio.tramos.length && !cambio.sinEnsenar) {
    vista.append(fila("cambio-linea cambio-mas", "mas", "", "", "El archivo quedó igual que estaba."));
  }
  return vista;
}

function pintar(evento: EventoDeVentana): void {
  actividad = actividadTras(evento, Date.now(), actividad);
  // Como en la terminal: lo que no es seguir pensando cierra el pensamiento, y lo
  // que no es texto, el parrafo; lo que no es del turno (el tema, el fondo, el
  // nombre de una carpeta), nada. Evento a evento, en `queCierra` (`filas.ts`).
  const cierra = queCierra(evento.tipo);
  if (cierra.pensamiento) cerrarPensamiento();
  if (cierra.prosa) cerrarProsa();

  switch (evento.tipo) {
    // Solo es para la linea de actividad, que se pinta al final.
    case "preparando":
      break;
    case "hola": {
      // Otra carpeta no cierra la busqueda ni pliega «Mostrar más»: el lateral
      // ensena todas, y abrir una de otra carpeta es lo mismo que abrir otra.
      saludo = evento;
      fondoAhora = evento.fondo;
      nuevaSinGuardar = null;
      ponerTema(evento.tema);
      void cargarImagen();
      turno = turnoNuevo();
      enviados.length = 0;
      ultimoMensaje = null;
      rehaceres.clear();
      pintarCola();
      // La retomada lleva su nombre, que puede ser uno puesto a mano: el de su
      // primer mensaje, que repinta el repaso, no manda.
      titulo.textContent = evento.hilo?.titulo || "Conversación nueva";
      hiloActual = evento.hilo?.id ?? null;
      cerrarMenuHilo();
      ponerModo(evento.soloPlan);
      pintarNombreDeCarpeta();
      dondeRuta.textContent = evento.carpeta;
      donde.title = evento.carpeta;
      ponerModelo(evento.modelo);
      vacio();
      // Otra conversacion: su plan, si lo tiene, llega con su repaso.
      pintarProgreso(null);
      ponerOcupada(evento.ocupada);
      cargarHilos();
      break;
    }
    case "usuario": {
      const adjuntos = evento.adjuntos ?? [];
      const i = enviados.findIndex((e) => e.texto === evento.texto && e.archivos === adjuntos.length);
      if (i !== -1) {
        enviados.splice(i, 1);
        pintarCola();
      }
      if (!hayMensajes && !saludo?.hilo) {
        titulo.textContent = evento.texto.split("\n")[0] || adjuntos.map((a) => a.nombre).join(", ");
        if (hiloActual === null) {
          nuevaSinGuardar = { titulo: titulo.textContent, desde: new Date().toISOString() };
          pintarHilos();
        }
      }
      cerrarTurno();
      // Las fichas encima de la burbuja; sin texto, el mensaje son ellas (y de
      // ellas cuelga el boton de volver).
      if (adjuntos.length) {
        const fichas = el("ul", "adjuntos usuario-adjuntos");
        fichas.setAttribute("aria-label", "Archivos adjuntos");
        fichas.append(...adjuntos.map((a) => fichaDeAdjunto(a)));
        ultimoMensaje = anadir(fichas);
      }
      if (evento.texto || !adjuntos.length) ultimoMensaje = anadir(el("div", "usuario", evento.texto));
      // Pegado debajo, su pie: la hora, volver (con su punto) y copiar.
      const { pie, refrescar } = pieDelMensaje(evento.texto, evento.cuando);
      anadir(pie);
      // Sale al pasar por el mensaje: la hora, al dia en ese momento.
      ultimoMensaje?.addEventListener("mouseenter", refrescar);
      // Un mensaje nuevo es mirar hacia abajo otra vez.
      seguimiento.retomar();
      break;
    }
    case "comando":
      nota(`Usando tu comando /${evento.nombre}`, "comando");
      break;
    case "sinComando":
      nota(evento.texto);
      break;
    case "inicio":
      if (saludo) saludo.soloPlan = evento.soloPlan;
      quitarRehaceres();
      ponerOcupada(true);
      break;
    case "paso":
      turno.paso = { n: evento.n, de: evento.de };
      if (ocupada) ponerTrabajando();
      break;
    case "plan":
      pintarPlan(evento.pasos);
      break;
    case "pensando": {
      if (!turno.pensando) {
        const caja = el("details", "pensamiento");
        caja.open = true;
        // Mientras piensa, «Pensando…» brilla como lo que corre (`estilo.css`).
        caja.dataset["vivo"] = "";
        const resumen = el("summary", undefined, "Pensando…");
        const cuerpo = el("div", "pensamiento-texto");
        caja.append(resumen, cuerpo);
        turno.pensando = { el: caja, resumen, cuerpo };
        // Lo que piensa entre herramientas va con ellas: si no, un modelo que razona
        // en cada paso (Nemotron) partiria cada racha en filas sueltas. Mientras
        // piensa es su fila «Pensando…»; al llegar el paso, entra en el.
        anadir(caja, true);
        turno.racha?.pensados.push(caja);
      }
      turno.pensando.cuerpo.textContent += evento.texto;
      turno.pensando.cuerpo.scrollTop = turno.pensando.cuerpo.scrollHeight;
      break;
    }
    case "trozo":
      if (!turno.prosa) {
        const caja = el("div", "prosa escribiendo");
        turno.prosa = { el: caja, texto: "" };
        anadir(caja);
      }
      turno.prosa.texto += evento.texto;
      repintarProsa();
      break;
    case "textoFin": {
      // El texto entero manda sobre los trozos: es lo que quedo en el historial.
      const prosa = turno.prosa ?? { el: anadir(el("div", "prosa")) as HTMLDivElement, texto: "" };
      prosa.texto = evento.texto;
      pintarMarcado(prosa.el, prosa.texto);
      turno.prosa = prosa;
      cerrarProsa();
      break;
    }
    case "herramienta": {
      const caja = el("details", "herramienta");
      caja.dataset["estado"] = "corriendo";
      caja.dataset["nombre"] = evento.nombre;
      if (evento.archivoNuevo) caja.dataset["nuevo"] = "";
      const esComando = evento.nombre === "correr";
      // Una linea gris que se abre, como en Claude Code (usuario, 18-11, con su
      // captura): «Leyendo styles.css» mientras corre (brilla, `estilo.css`) y
      // «Leyó styles.css» al acabar (`marcar`). Un comando dice lo que hace, o es el
      // comando con su `$` si no trae descripcion (`partesDeLinea`, `filas.ts`).
      const partes = partesDeLinea(evento, "corriendo", evento.archivoNuevo === true);
      const resumen = el("summary");
      const linea = el("span", "herramienta-linea");
      if (partes.verbo) linea.append(el("span", "herramienta-nombre", partes.verbo));
      if (partes.objeto || partes.codigo) {
        if (partes.verbo) linea.append(" ");
        const objeto = el("span", partes.codigo ? "herramienta-ruta es-comando" : "herramienta-ruta");
        if (partes.codigo) {
          const signo = el("span", "herramienta-signo", "$ ");
          signo.setAttribute("aria-hidden", "true");
          objeto.append(signo);
        }
        objeto.append(partes.objeto);
        linea.append(objeto);
      }
      // Detras del texto, al acabar: las cuentas (`ponerCuentas`) y como acabo.
      resumen.append(linea, el("span", "herramienta-meta"));
      // Como en Claude: el comando se copia desde su linea, con un boton que sale al
      // pasar por encima. Va detras de la flecha (`order`, en el CSS), para que la
      // flecha quede pegada al texto aunque el boton ocupe su sitio.
      if (esComando && evento.pista) resumen.append(botonCopiar(evento.pista, "Copiar el comando", "Copiado", "herramienta-copiar"));
      resumen.title = `${evento.nombre} ${evento.pista}`;
      // Lo que se ve al abrirla: el recuadro del comando desde que empieza (no hace
      // falta esperar a que acabe para ver que corre), y al acabar el diff o la salida.
      const cuerpo = el("div", "herramienta-cuerpo");
      if (esComando) cuerpo.append(recuadroDelComando(evento.pista));
      caja.append(resumen, cuerpo);
      caja.dataset["ruta"] = evento.pista;
      meterLoPensado(cuerpo);
      turno.herramienta = caja;
      anadir(caja, true);
      contarPieza(caja, { nombre: evento.nombre, pista: evento.pista, estado: "corriendo", nuevo: evento.archivoNuevo === true });
      break;
    }
    case "resultado": {
      const caja = turno.herramienta;
      if (!caja) break; // `eventosRotos` lo impide en el motor; si pasara, no hay donde ponerlo
      const meta = caja.querySelector<HTMLSpanElement>(".herramienta-meta")!;
      // Que se ensena lo decide `filaAcabada` (`filas.ts`, puro y con sus pruebas); aqui solo se monta.
      const fila = filaAcabada(evento);
      // Al acabar manda lo que paso de verdad: si lo creo o no lo dice el cambio.
      if (evento.cambio) {
        if (evento.cambio.creado) caja.dataset["nuevo"] = "";
        else delete caja.dataset["nuevo"];
        ponerCuentas(caja, evento.cambio);
        const pieza = turno.racha?.piezas.get(caja);
        if (pieza) {
          pieza.anadidas = evento.cambio.anadidas;
          pieza.quitadas = evento.cambio.quitadas;
        }
      }
      marcar(caja, fila.estado);
      if (fila.meta) {
        meta.textContent = fila.meta.texto;
        if (fila.meta.salida) meta.dataset["salida"] = fila.meta.salida;
      }
      // Con un cambio, abierta, el cambio como lo ensena un editor; debajo, solo lo
      // que el diff no dice (los errores nuevos, el aviso de los saltos de linea).
      const cuerpo = caja.querySelector<HTMLDivElement>(".herramienta-cuerpo")!;
      if (evento.cambio) cuerpo.append(vistaDelCambio(evento.cambio));
      // La salida de un comando, en su recuadro, debajo de lo que se ejecuto.
      const recuadro = cuerpo.querySelector<HTMLDivElement>(".terminal");
      if (fila.cuerpo !== null && recuadro) ponerSalida(recuadro, fila.cuerpo);
      else if (fila.cuerpo !== null && evento.datos.lectura) ponerLoLeido(caja, cuerpo, fila.cuerpo);
      else if (fila.cuerpo !== null) cuerpo.append(el("pre", "herramienta-salida", fila.cuerpo));
      if (evento.datos.lectura && fila.estado === "bien") ponerLectura(caja, evento.datos.lectura);
      turno.herramienta = null;
      break;
    }
    case "aviso":
      nota(evento.texto);
      break;
    case "punto": {
      // Solo en el mensaje, como en Claude Code (usuario, 18-11: «para que no
      // estorbe, ponlo en el mensaje»): su boton de volver. La linea «Punto de
      // retorno» que salia en el hilo ya no; deshacer y rehacer, que son de entre
      // turnos, siguen diciendose en el hilo.
      if (ultimoMensaje) ponerVolver(ultimoMensaje, evento.punto);
      break;
    }
    case "deshecho": {
      const cuerpo = nota(`Archivos devueltos a antes de «${evento.antesDe}»`, "punto");
      cuerpo.append(el("span", undefined, archivosEnPalabras(evento.cambios)));
      const rehacer = el("button", "boton-texto", "Rehacer");
      rehacer.type = "button";
      rehacer.title = "Deja los archivos como estaban justo antes de deshacer";
      rehacer.addEventListener("click", () => {
        rehacer.disabled = true;
        // Si sale bien, el evento `rehecho` lo quita en todas las ventanas.
        llamar("/api/deshacer", { punto: evento.rescate }).catch((error: unknown) => {
          rehacer.replaceWith(el("span", undefined, `No se pudo rehacer: ${(error as Error).message}`));
          rehaceres.delete(evento.rescate);
        });
      });
      cuerpo.append(rehacer);
      rehaceres.set(evento.rescate, rehacer);
      break;
    }
    case "rehecho": {
      rehaceres.get(evento.rescate)?.remove();
      rehaceres.delete(evento.rescate);
      const cuerpo = nota("Rehecho: los archivos vuelven a como estaban antes de deshacer", "punto");
      cuerpo.append(el("span", undefined, archivosEnPalabras(evento.cambios)));
      break;
    }
    case "charla":
      if (evento.uso) {
        const cierre = el("div", "cierre cierre-charla");
        cierre.append(lineaDeCierre({ uso: evento.uso }));
        anadir(cierre);
      }
      break;
    case "fin": {
      const cierre = el("div", "cierre cierre-hecho");
      cierre.append(el("div", "cierre-titulo", "Hecho"));
      // Un resumen que ya esta arriba como prosa no se repite bajo «Hecho».
      if (!evento.resumenYaEnsenado) {
        const resumen = el("div", "prosa");
        pintarMarcado(resumen, evento.resumen);
        cierre.append(resumen);
      }
      cierre.append(...conTarjeta(evento, evento.pasosUsados));
      anadir(cierre);
      break;
    }
    case "error": {
      const cierre = el("div", "cierre cierre-error");
      cierre.append(el("div", "cierre-titulo", "No se pudo terminar"), el("p", undefined, evento.texto));
      cierre.append(...conTarjeta(evento, evento.pasosUsados));
      anadir(cierre);
      break;
    }
    case "cancelado": {
      const cierre = el("div", "cierre cierre-cortado");
      cierre.append(el("div", "cierre-titulo", "Detenido"));
      if (evento.pudoTocar) cierre.append(el("p", undefined, "Lo hecho hasta el corte sigue en el disco."));
      cierre.append(...conTarjeta(evento, evento.pasosUsados));
      anadir(cierre);
      break;
    }
    case "permiso":
      if (evento.correr) preguntarCorrer(evento.detalle, evento.correr);
      else if (evento.fuera) preguntarFuera(evento.fuera);
      else if (evento.web) preguntarWeb(evento.web);
      else preguntar(evento.detalle);
      break;
    case "listo":
      cerrarTurno();
      if (evento.hilo) hiloActual = evento.hilo;
      ponerOcupada(false);
      cargarHilos();
      break;
    case "esperando":
      ponerOcupada(false);
      break;
    case "modelo":
      if (saludo) saludo.modelo = evento.modelo;
      ponerModelo(evento.modelo);
      // En el hilo queda dicho desde donde contesta otro, para leerlo despues.
      if (hayMensajes) nota(`Desde aquí responde ${evento.modelo}`, "modelo");
      pintarModelos();
      break;
    case "modo":
      if (saludo) saludo.soloPlan = evento.soloPlan;
      ponerModo(evento.soloPlan);
      // Como con el modelo: en el hilo queda dicho desde donde cambio.
      if (hayMensajes) {
        nota(
          evento.soloPlan ? "Desde aquí, modo Plan: solo lee y propone" : "Desde aquí, modo Auto: puede escribir y correr",
          "modo",
        );
      } else {
        vacio(); // la explicacion del inicio depende del modo
      }
      break;
    case "tema":
      // Sin nota en el hilo: es el aspecto, no cambia nada de la conversacion.
      if (saludo) saludo.tema = evento.tema;
      ponerTema(evento.tema);
      break;
    case "fondo":
      // Tampoco: el fondo de un tema, la imagen o como va, de esta ventana o de otra.
      fondoAhora = evento.fondo;
      if (saludo) saludo.fondo = evento.fondo;
      pintarAspecto();
      void cargarImagen();
      break;
    case "nombre":
      // Como el tema, sin nota en el hilo: es como se ve la carpeta. La de ahora
      // en la caja, la barra y la pestana; cualquiera, en el lateral.
      for (const espacio of ultimosEspacios) if (mismaRuta(evento.carpeta, espacio.carpeta)) espacio.nombre = evento.nombre;
      if (saludo && mismaRuta(evento.carpeta, saludo.carpeta)) {
        saludo.nombre = evento.nombre;
        pintarNombreDeCarpeta();
      }
      pintarHilos();
      break;
    default: {
      // Un evento nuevo sin pintar no compila, como en la terminal.
      const sinPintar: never = evento;
      void sinPintar;
    }
  }
  pintarActividad();
}

// ── Hablar con el servidor ─────────────────────────────────────

class RespuestaMala extends Error {
  constructor(
    readonly estado: number,
    motivo: string,
  ) {
    super(motivo);
  }
}

async function llamar(ruta: string, cuerpo: unknown = {}): Promise<unknown> {
  const res = await fetch(ruta, {
    method: "POST",
    headers: { "content-type": "application/json", "x-escuadron-token": token },
    body: JSON.stringify(cuerpo),
  });
  const datos: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const motivo = (datos as { motivo?: string }).motivo ?? `el servidor contestó ${res.status}`;
    throw new RespuestaMala(res.status, motivo);
  }
  return datos;
}

let espera = 500;

/** Escucha los eventos. Si se corta, reintenta: al volver, el saludo repinta todo. */
async function conectar(): Promise<void> {
  let res: Response;
  try {
    res = await fetch("/api/eventos", { headers: { "x-escuadron-token": token } });
  } catch {
    return reintentar();
  }
  if (res.status === 403) {
    ponerEstado("sin-conexion", "Sin permiso");
    avisoConexion.textContent =
      "Esta ventana no tiene la llave del agente. Ábrela desde escuadron (node dist/app.js), no copiando la dirección.";
    avisoConexion.hidden = false;
    return;
  }
  if (!res.ok || !res.body) return reintentar();

  avisoConexion.hidden = true;
  espera = 500;
  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  try {
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      resto += value;
      const lineas = resto.split("\n");
      resto = lineas.pop() ?? "";
      for (const linea of lineas) {
        if (!linea.trim()) continue;
        try {
          pintar(JSON.parse(linea) as EventoDeVentana);
        } catch (error) {
          console.error("no se pudo pintar", linea, error);
        }
      }
    }
  } catch {
    // se corto la conexion: abajo se reintenta
  }
  reintentar();
}

function reintentar(): void {
  // Sin conexion no se sabe que hace el turno: el reloj no puede seguir contando.
  actividad = null;
  pintarActividad();
  ponerEstado("sin-conexion", "Sin conexión");
  avisoConexion.textContent = "Sin conexión con el agente. Reintentando…";
  avisoConexion.hidden = false;
  setTimeout(() => void conectar(), espera);
  espera = Math.min(espera * 2, 5_000);
}

const FECHA = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

let cargando: Promise<void> | null = null;
/** Se pidio la lista mientras llegaba otra: al acabar, otra vez (la que llegaba pudo salir antes del cambio). */
let pedirOtraVez = false;
function cargarHilos(): void {
  if (cargando) {
    pedirOtraVez = true;
    return;
  }
  cargando = (async () => {
    try {
      const res = await fetch("/api/espacios", { headers: { "x-escuadron-token": token } });
      if (!res.ok) return;
      const lista = (await res.json()) as { actual: string; espacios: EspacioListado[] };
      // El servidor dice de que carpeta de ahora la hizo: si ya es otra (se
      // cambio mientras llegaba), la buena la pide el saludo de la nueva.
      if (lista.actual !== saludo?.carpeta) return;
      listaDe = lista.actual;
      pintarHilos(lista.espacios);
    } catch {
      // sin lista no pasa nada: se vuelve a pedir al acabar el turno siguiente
    } finally {
      cargando = null;
      if (pedirOtraVez) {
        pedirOtraVez = false;
        cargarHilos();
      }
    }
  })();
}

/**
 * Abre una conversacion guardada: desde el lateral y desde «Seguir con…». Una
 * de otra carpeta la abre el servidor en la suya (usuario, 16-11: todas las
 * carpetas en el lateral), y el saludo trae la carpeta nueva.
 */
function retomar(id: string): void {
  llamar("/api/retomar", { id }).then(
    () => {
      hiloActual = id;
      cerrarLateral();
    },
    (error: Error) => nota(error.message),
  );
}

/** Las carpetas con «Mostrar N más» pulsado, por su ruta: todas las suyas a la vista. */
const verTodas = new Set<string>();
/** Las carpetas del lateral, cada una con sus conversaciones (`/api/espacios`). */
let ultimosEspacios: EspacioListado[] = [];
/**
 * De que carpeta de ahora es `ultimosEspacios`. Tras cambiar de carpeta, las
 * conversaciones de la nueva no se saben hasta que llega su lista: las demas
 * carpetas siguen valiendo, cada una con las suyas.
 */
let listaDe: string | null = null;
/** Lo escrito en Buscar; vacio, no se busca. */
let consulta = "";
/**
 * La conversacion nueva mientras no esta guardada: un hilo se guarda al acabar
 * su primer turno y hasta entonces no esta en la lista. Sin esto, la que
 * trabajaba no salia en la lista hasta acabar (en las dos referencias del
 * usuario, 16-11, sale en cuanto se escribe).
 */
let nuevaSinGuardar: { titulo: string; desde: string } | null = null;
/**
 * Lo que eligio la persona con la flecha de cada carpeta, por su ruta: `true`,
 * plegada (usuario, 16-11, con una captura de Claude: la flecha junto al nombre
 * esconde y ensena sus conversaciones). Sin elegir, `salePlegada`: todas menos la
 * de ahora. Solo en memoria: al recargar o cerrar la app vuelve a esa regla.
 */
const plegadaElegida = new Map<string, boolean>();

/** Las de la carpeta de ahora, si su lista ya llego; si no, ninguna (la buena la pide el saludo). */
function hilosDeAhora(): HiloListado[] {
  if (saludo === null || listaDe !== saludo.carpeta) return [];
  const carpeta = saludo.carpeta;
  return ultimosEspacios.find((e) => e.carpeta === carpeta)?.hilos ?? [];
}

/** Si es la carpeta de ahora: por la ruta exacta del saludo, que es la que el servidor le pone en la lista. */
function esLaDeAhora(espacio: EspacioListado): boolean {
  return espacio.carpeta === saludo?.carpeta;
}

/** Como se ve una carpeta del lateral: la de ahora, por el saludo, que llega antes que la lista. */
function nombreDelEspacio(espacio: EspacioListado): string {
  return esLaDeAhora(espacio) ? nombreDeAhora() : espacio.nombre || nombreDe(espacio.carpeta);
}

/** El grupo pintado de una carpeta, por su ruta (con barras y comillas: sin selector). */
function grupoDe(carpeta: string): HTMLElement | undefined {
  return [...listaHilos.querySelectorAll<HTMLElement>(".grupo")].find((g) => g.dataset["carpeta"] === carpeta);
}

/** Una fila del lateral: una conversacion guardada, o la nueva sin guardar (`hilo` null). */
interface FilaDeHilo {
  hilo: HiloListado | null;
  titulo: string;
  actualizado: string;
}

/**
 * La carpeta plegada o desplegada, en el sitio y sin repintar la lista: el foco
 * se queda en el boton y la flecha gira (estilo.css, por `aria-expanded`).
 */
function ponerPlegada(boton: HTMLButtonElement, contenido: HTMLElement, plegada: boolean): void {
  boton.setAttribute("aria-expanded", String(!plegada));
  contenido.hidden = plegada;
}

/**
 * Como se ve la carpeta de ahora: el nombre que le puso la persona (usuario,
 * 16-11, «Cambiar nombre» del menu de la carpeta), o el suyo del disco.
 */
function nombreDeAhora(): string {
  return saludo ? saludo.nombre || nombreDe(saludo.carpeta) : "";
}

/** El nombre de la carpeta en el chip de la caja, la barra, la pestana y Configuracion. El lateral lo pone al repintarse. */
function pintarNombreDeCarpeta(): void {
  if (!saludo) return;
  const nombre = nombreDeAhora();
  dondeCarpeta.textContent = nombre;
  barraCarpeta.textContent = nombre;
  document.title = `${nombre} · escuadron`;
  if (ajustes.open) pintarFicha();
}

/**
 * El lateral, como en las referencias del usuario (16-11): cada carpeta
 * encabeza sus conversaciones, todas las carpetas con alguna guardada y la de
 * ahora aunque no tenga, como en Claude Code; cada conversacion dice cuanto
 * hace (`lateral.ts`). Sin icono por fila: el mismo `>_` en todas no decia nada.
 */
function pintarHilos(espacios: EspacioListado[] = ultimosEspacios): void {
  ultimosEspacios = espacios;
  pintarSeguir();
  // Con el menu abierto o un nombre a medio escribir, repintar se los llevaria
  // (acaba un turno y se pide la lista): se repinta cuando acaben.
  if (menuDe || renombrando || renombrandoCarpeta) {
    repintarAlAcabar = true;
    return;
  }
  repintarAlAcabar = false;
  if (!saludo) return;

  if (hiloActual !== null && hilosDeAhora().some((h) => h.id === hiloActual)) nuevaSinGuardar = null;
  const grupos = conLaDeAhora(espacios, saludo.carpeta, saludo.nombre)
    .map((espacio, i) => grupoDeCarpeta(espacio, i))
    .filter((grupo): grupo is HTMLElement => grupo !== null);
  // Buscando, solo salen las carpetas con alguna que case: si no casa ninguna, se dice una vez.
  if (!grupos.length) grupos.push(el("p", "hilos-vacio", `Ninguna conversación lleva «${consulta.trim()}» en el nombre.`));

  // Repintar se lleva el boton con el foco (al acabar un turno se pide la
  // lista): con el teclado, el foco se quedaba en la nada. Vuelve a su fila,
  // o a la fila de su carpeta.
  const enfocado = document.activeElement;
  const deSuGrupo = enfocado?.closest<HTMLElement>("#hilos .grupo")?.dataset["carpeta"];
  const idEnfocado = enfocado?.closest("#hilos li")?.querySelector<HTMLButtonElement>(".hilo-abrir")?.dataset["hilo"];
  const enLosPuntos = enfocado?.classList.contains("hilo-mas") ?? false;
  const enLaCarpeta = enfocado?.classList.contains("grupo-boton") ?? false;
  const enSusOpciones = enfocado?.classList.contains("grupo-mas") ?? false;
  listaHilos.replaceChildren(...grupos);
  if (deSuGrupo !== undefined && (enLaCarpeta || enSusOpciones)) {
    grupoDe(deSuGrupo)?.querySelector<HTMLButtonElement>(enLaCarpeta ? ".grupo-boton" : ".grupo-mas")?.focus();
  }
  if (idEnfocado) {
    const abrir = listaHilos.querySelector<HTMLButtonElement>(`.hilo-abrir[data-hilo="${idEnfocado}"]`);
    (enLosPuntos ? (abrir?.nextElementSibling as HTMLButtonElement | null) : abrir)?.focus();
  }
}

/**
 * Una carpeta del lateral con sus conversaciones, o null si buscando no casa
 * ninguna. La fila de la carpeta, como la de Claude Code (usuario, 19-11): el
 * nombre y a su lado la flecha, sin icono de carpeta; al pasar, a la derecha,
 * «…», como en DeepSeek (estilo.css). Sin «+» para empezar otra en esa carpeta: la caja de arriba lo
 * hace en la de ahora y, como en Claude Code, la carpeta se cambia en el chip
 * de la caja (usuario, 16-11). El boton que pliega va DENTRO del titulo, como
 * en un acordeon: se sigue oyendo como el titulo de la lista, y ademas como
 * algo que se despliega. «…» va al lado, no dentro: un boton no lleva botones.
 */
function grupoDeCarpeta(espacio: EspacioListado, i: number): HTMLElement | null {
  const deAhora = esLaDeAhora(espacio);
  // La de ahora, con lo que diga su lista; mientras no llega tras cambiar de
  // carpeta, ninguna, sin decir que no hay. Las demas, las suyas.
  const sabida = !deAhora || listaDe === saludo?.carpeta;
  const filas: FilaDeHilo[] = (deAhora ? hilosDeAhora() : espacio.hilos).map((h) => ({
    hilo: h,
    titulo: h.titulo,
    actualizado: h.actualizado,
  }));
  if (deAhora && nuevaSinGuardar) filas.unshift({ hilo: null, titulo: nuevaSinGuardar.titulo, actualizado: nuevaSinGuardar.desde });
  const buscando = consulta.trim() !== "";
  const vista = aLaVista(filas, {
    consulta,
    verTodas: verTodas.has(espacio.carpeta),
    visibles: deAhora ? VISIBLES : VISIBLES_DE_OTRA,
  });
  if (buscando && !vista.filas.length) return null;
  // Buscar despliega las carpetas donde casa alguna: con su lista escondida,
  // pareceria que no hay ninguna. Se quedan desplegadas al acabar, como tras
  // abrirlas a mano.
  if (buscando) plegadaElegida.set(espacio.carpeta, false);

  const nombre = nombreDelEspacio(espacio);
  const grupo = el("section", "grupo");
  grupo.dataset["carpeta"] = espacio.carpeta;
  const fila = el("div", "grupo-carpeta");
  const cabecera = el("h2", "grupo-titulo");
  const plegar = el("button", "grupo-boton");
  plegar.type = "button";
  plegar.title = espacio.carpeta;
  plegar.setAttribute("aria-controls", `grupo-hilos-${i}`);
  const flecha = icono16(ICONOS_16.flecha);
  flecha.classList.add("grupo-flecha");
  plegar.append(el("span", "grupo-nombre", nombre), flecha);
  cabecera.append(plegar);

  const opciones = el("button", "grupo-mas");
  opciones.type = "button";
  opciones.title = "Más opciones";
  opciones.setAttribute("aria-label", `Más opciones de la carpeta «${nombre}»`);
  opciones.setAttribute("aria-haspopup", "menu");
  opciones.setAttribute("aria-expanded", "false");
  opciones.append(icono(...ICONOS.puntos));
  opciones.addEventListener("click", () =>
    menuDe?.boton === opciones ? cerrarMenuHilo() : abrirMenuLateral({ espacio }, opciones),
  );

  fila.append(cabecera, opciones);
  // El boton derecho abre el mismo menu, como en las conversaciones: donde esta
  // el puntero, o junto a los tres puntos con la tecla de menu (llega en 0,0).
  fila.addEventListener("contextmenu", (e) => {
    if (renombrandoCarpeta) return;
    e.preventDefault();
    abrirMenuLateral({ espacio }, opciones, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined);
  });
  // Lo que se pliega: la lista, «Mostrar N más» y el aviso de que no hay ninguna.
  const contenido = el("div", "grupo-hilos");
  contenido.id = `grupo-hilos-${i}`;
  ponerPlegada(plegar, contenido, salePlegada(plegadaElegida.get(espacio.carpeta), deAhora));
  plegar.addEventListener("click", () => {
    // Lo de ahora, del boton: entre el repintado y el clic pudo cambiar la carpeta de ahora.
    const plegada = plegar.getAttribute("aria-expanded") === "true";
    plegadaElegida.set(espacio.carpeta, plegada);
    ponerPlegada(plegar, contenido, plegada);
  });
  grupo.append(fila, contenido);

  if (!sabida && !filas.length) {
    // La de esta carpeta aun no ha llegado: solo la carpeta, sin decir que no hay ninguna.
  } else if (!filas.length) {
    contenido.append(el("p", "hilos-vacio", "Aún no hay ninguna. Se guardan solas al acabar cada respuesta."));
  } else {
    const lista = el("ul");
    lista.append(...vista.filas.map(filaDeHilo));
    contenido.append(lista);
  }

  if (vista.sobran > 0) {
    const todas = verTodas.has(espacio.carpeta);
    const mas = el("button", "ver-mas");
    mas.type = "button";
    mas.setAttribute("aria-expanded", String(todas));
    mas.append(el("span", undefined, todas ? "Mostrar menos" : `Mostrar ${vista.sobran} más`));
    mas.addEventListener("click", () => {
      if (todas) verTodas.delete(espacio.carpeta);
      else verTodas.add(espacio.carpeta);
      pintarHilos();
      grupoDe(espacio.carpeta)?.querySelector<HTMLButtonElement>(".ver-mas")?.focus();
    });
    contenido.append(mas);
  }
  return grupo;
}

function filaDeHilo(fila: FilaDeHilo): HTMLLIElement {
  const h = fila.hilo;
  const li = el("li");
  const esLaAbierta = h === null || h.id === hiloActual;
  const trabaja = ocupada && esLaAbierta;
  if (trabaja) li.dataset["trabajando"] = "";
  const boton = el("button", "hilo-abrir");
  boton.type = "button";
  if (esLaAbierta) boton.setAttribute("aria-current", "true");
  boton.append(el("span", "hilo-titulo", fila.titulo || "(sin título)"));
  // Mientras trabaja, en el sitio de la hora, el punto que late: la hora seria «ahora».
  if (trabaja) {
    const marca = el("span", "hilo-marca");
    marca.setAttribute("aria-hidden", "true");
    boton.append(marca, el("span", "solo-lector", ", trabajando"));
  } else {
    const cuando = el("span", "hilo-cuando", cuandoCorto(new Date(fila.actualizado), new Date()));
    cuando.dataset["fecha"] = fila.actualizado;
    boton.append(cuando);
  }
  li.append(boton);
  if (!h) {
    boton.title = `${fila.titulo}\nSe guarda al acabar su primera respuesta.`;
    return li;
  }
  boton.dataset["hilo"] = h.id;
  boton.title = `${h.titulo}\n${FECHA.format(new Date(h.actualizado))}`;
  boton.addEventListener("click", () => {
    if (h.id !== hiloActual) retomar(h.id);
  });
  const mas = el("button", "hilo-mas");
  mas.type = "button";
  mas.title = "Más opciones";
  mas.setAttribute("aria-label", `Más opciones de «${h.titulo || "(sin título)"}»`);
  mas.setAttribute("aria-haspopup", "menu");
  mas.setAttribute("aria-expanded", "false");
  mas.append(icono(...ICONOS.puntos));
  mas.addEventListener("click", () => (menuDe?.boton === mas ? cerrarMenuHilo() : abrirMenuLateral({ hilo: h }, mas)));
  // El boton derecho abre el mismo menu, donde esta el puntero; la tecla de
  // menu (sin puntero: llega en 0,0), junto a los tres puntos.
  li.addEventListener("contextmenu", (e) => {
    if (renombrando) return;
    e.preventDefault();
    abrirMenuLateral({ hilo: h }, mas, e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined);
  });
  li.append(mas);
  return li;
}

/** Cuanto hace se queda viejo con la ventana abierta: cada minuto se rehace, sin repintar la lista. */
setInterval(() => {
  const ahora = new Date();
  for (const celda of listaHilos.querySelectorAll<HTMLElement>("li:not([data-trabajando]) .hilo-cuando")) {
    celda.textContent = cuandoCorto(new Date(celda.dataset["fecha"] ?? ""), ahora);
  }
}, 60_000);

// ── Buscar ─────────────────────────────────────────────────────

/**
 * La lupa de la cabecera despliega el campo de filtro justo debajo y filtra la
 * lista por el nombre mientras se escribe (`coincide`, en `lateral.ts`). Escape,
 * la «×» o pulsar de nuevo la lupa lo borran y lo cierran; salir de el vacio,
 * tambien. Lo escrito se queda al abrir una conversacion: se ve arriba, y se
 * borra con Escape o la «×».
 */
function abrirBusqueda(): void {
  buscarCampo.hidden = false;
  buscar.setAttribute("aria-expanded", "true");
  buscarHilos.focus();
}

function cerrarBusqueda(devolverFoco: boolean): void {
  buscarHilos.value = "";
  buscarCampo.hidden = true;
  buscar.setAttribute("aria-expanded", "false");
  if (consulta) {
    consulta = "";
    pintarHilos();
  }
  if (devolverFoco) buscar.focus();
}

// Evita que `blur` cierre el campo justo antes de que `click` lo alterne.
buscar.addEventListener("mousedown", (e) => {
  if (!buscarCampo.hidden) e.preventDefault();
});
buscar.addEventListener("click", () => {
  if (buscarCampo.hidden) abrirBusqueda();
  else cerrarBusqueda(true);
});
buscarCerrar.addEventListener("mousedown", (e) => e.preventDefault());
buscarCerrar.addEventListener("click", (e) => {
  e.stopPropagation();
  cerrarBusqueda(e.detail === 0);
});
// El marco entero es el campo: un clic en la lupa tambien escribe.
buscarCampo.addEventListener("click", () => buscarHilos.focus());
buscarHilos.addEventListener("input", () => {
  consulta = buscarHilos.value;
  // Tambien despliega las carpetas donde casa alguna (`grupoDeCarpeta`).
  pintarHilos();
});
buscarHilos.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    // Que no llegue al Escape de la ventana, que detiene el turno en marcha.
    e.preventDefault();
    e.stopPropagation();
    cerrarBusqueda(true);
  } else if (e.key === "ArrowDown") {
    e.preventDefault();
    listaHilos.querySelector<HTMLButtonElement>(".hilo-abrir")?.focus();
  } else if (e.key === "Enter") {
    // La primera que casa, como en un buscador.
    e.preventDefault();
    listaHilos.querySelector<HTMLButtonElement>(".hilo-abrir[data-hilo]")?.click();
  }
});
buscarHilos.addEventListener("blur", (e) => {
  if (e.relatedTarget instanceof Node && (buscarCampo.contains(e.relatedTarget) || e.relatedTarget === buscar)) return;
  if (!buscarHilos.value.trim()) cerrarBusqueda(false);
});

// ── El menu de cada conversacion (los tres puntos) ─────────────

/**
 * Como el de Claude, con lo que aqui funciona y cuesta menos (usuario,
 * 28-09-2026): cambiar el nombre y eliminar. Uno solo para todo el lateral; se
 * abre con los tres puntos de la fila o con el boton derecho. Tambien el de cada
 * carpeta (usuario, 16-11: el de DeepSeek).
 */
let menuDe: { boton: HTMLButtonElement; punto?: { x: number; y: number } } | null = null;
/** El id de la que se esta renombrando: mientras, la lista no se repinta (se perderia lo escrito). */
let renombrando: string | null = null;
/** Lo mismo con el nombre de la carpeta. */
let renombrandoCarpeta = false;
/** Llego una lista nueva mientras habia menu o nombre a medias: se pinta al acabar. */
let repintarAlAcabar = false;

function abrirMenuLateral(
  de: { hilo: HiloListado } | { espacio: EspacioListado },
  boton: HTMLButtonElement,
  punto?: { x: number; y: number },
): void {
  // Sin repintar: se llevaria el boton de esta fila, y el menu saldria colgado de la nada.
  cerrarMenuHilo(false, false);
  menuDe = punto ? { boton, punto } : { boton };
  boton.setAttribute("aria-expanded", "true");
  menuHilo.setAttribute("aria-label", "hilo" in de ? "Opciones de la conversación" : "Opciones de la carpeta");
  menuHilo.replaceChildren(...("hilo" in de ? opcionesDeHilo(de.hilo) : opcionesDeCarpeta(de.espacio)));
  menuHilo.hidden = false;
  colocarMenuHilo();
  menuHilo.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
}

function opcionesDeHilo(hilo: HiloListado): HTMLElement[] {
  const renombrar = opcionDeHilo(ICONOS.lapiz, "Cambiar nombre", () => {
    // Antes de cerrar: cerrar repinta la lista si esperaba, y la fila seria otra.
    renombrando = hilo.id;
    cerrarMenuHilo();
    empezarARenombrar(hilo);
  });
  const eliminar = opcionDeHilo(ICONOS.papelera, "Eliminar", () => confirmarEliminar(hilo));
  eliminar.classList.add("peligro");
  // La abierta, con un turno en marcha, no se elimina: el servidor diria 409.
  if (hilo.id === hiloActual && ocupada) {
    eliminar.disabled = true;
    eliminar.title = "Detén el turno antes de eliminarla";
  }
  return [renombrar, eliminar];
}

/**
 * El de cada carpeta, como el de DeepSeek (usuario, 16-11, con su captura):
 * cambiarle el nombre (solo en la app), abrirla en el explorador y eliminar el
 * espacio de trabajo (sus conversaciones y su nombre; la carpeta y sus archivos
 * no). Van sobre ESA carpeta, por su ruta, que el servidor comprueba que sea
 * una del lateral. Lo que no puede hacer en esta maquina no sale (`puedeMostrar`).
 */
function opcionesDeCarpeta(espacio: EspacioListado): HTMLElement[] {
  const opciones: HTMLElement[] = [
    opcionDeHilo(ICONOS.lapiz, "Cambiar nombre", () => {
      // Antes de cerrar: cerrar repinta la lista si esperaba, y la fila seria otra.
      renombrandoCarpeta = true;
      cerrarMenuHilo();
      empezarARenombrarCarpeta(espacio);
    }),
  ];
  if (saludo?.puedeMostrar) {
    opciones.push(
      opcionDeHilo(ICONOS.carpeta, "Mostrar en la carpeta", () => {
        cerrarMenuHilo(true);
        mostrarEnLaCarpeta(espacio.carpeta);
      }),
    );
  }
  const separador = el("div", "menu-separador");
  separador.setAttribute("role", "separator");
  const eliminar = opcionDeHilo(ICONOS.papelera, "Eliminar espacio de trabajo", () => confirmarEliminarEspacio(espacio));
  eliminar.classList.add("peligro");
  const { conversaciones, nombrePuesto, sabida } = loDelEspacio(espacio);
  // Con un turno en marcha, el servidor diria 409; sin nada que eliminar, no haria nada.
  if (ocupada) {
    eliminar.disabled = true;
    eliminar.title = "Detén el turno antes de eliminarlo";
  } else if (sabida && !conversaciones && !nombrePuesto) {
    // Solo con su lista ya llegada: antes, vacia no quiere decir sin conversaciones.
    eliminar.disabled = true;
    eliminar.title = "No tiene conversaciones guardadas ni nombre puesto";
  }
  opciones.push(separador, eliminar);
  return opciones;
}

/**
 * Lo que «Eliminar espacio de trabajo» se llevaria de una carpeta: cuantas
 * conversaciones y que nombre. La de ahora, por su lista y su saludo; `sabida`
 * es falso mientras su lista no ha llegado.
 */
function loDelEspacio(espacio: EspacioListado): { conversaciones: number; nombrePuesto: string | null; sabida: boolean } {
  if (!esLaDeAhora(espacio)) return { conversaciones: espacio.hilos.length, nombrePuesto: espacio.nombre, sabida: true };
  return { conversaciones: hilosDeAhora().length, nombrePuesto: saludo?.nombre ?? null, sabida: listaDe === saludo?.carpeta };
}

/** «Mostrar en la carpeta»: la abre el servidor, con el explorador de esta maquina. */
function mostrarEnLaCarpeta(ruta: string): void {
  llamar("/api/mostrar-carpeta", { ruta }).catch((error: Error) => nota(`No se abrió la carpeta: ${error.message}`));
}

function opcionDeHilo(trazos: string[], texto: string, accion: () => void): HTMLButtonElement {
  const boton = el("button", "menu-hilo-opcion");
  boton.type = "button";
  boton.setAttribute("role", "menuitem");
  boton.append(icono(...trazos), el("span", undefined, texto));
  boton.addEventListener("click", accion);
  return boton;
}

/**
 * Junto a los tres puntos, con el borde derecho alineado y debajo (encima si
 * no cabe), o donde se hizo clic derecho. Siempre dentro de la ventana.
 */
function colocarMenuHilo(): void {
  if (!menuDe) return;
  const margen = 8;
  const ancho = menuHilo.offsetWidth;
  const alto = menuHilo.offsetHeight;
  let x: number;
  let y: number;
  if (menuDe.punto) {
    ({ x, y } = menuDe.punto);
  } else {
    const caja = menuDe.boton.getBoundingClientRect();
    x = caja.right - ancho;
    y = caja.bottom + 4;
    if (y + alto > innerHeight - margen) y = caja.top - alto - 4;
  }
  menuHilo.style.left = `${Math.max(margen, Math.min(x, innerWidth - ancho - margen))}px`;
  menuHilo.style.top = `${Math.max(margen, Math.min(y, innerHeight - alto - margen))}px`;
}

function cerrarMenuHilo(devolverFoco = false, repintar = true): void {
  if (!menuDe) return;
  const { boton } = menuDe;
  menuDe = null;
  menuHilo.hidden = true;
  menuHilo.replaceChildren();
  boton.setAttribute("aria-expanded", "false");
  if (devolverFoco && boton.isConnected) boton.focus();
  if (repintar && repintarAlAcabar && !renombrando && !renombrandoCarpeta) pintarHilos();
}

/** Lo que se pregunta si eliminar, mientras el cuadro esta abierto: una conversacion, o el espacio de trabajo de una carpeta. */
let porEliminar: HiloListado | { espacio: EspacioListado } | null = null;

/**
 * Eliminar pregunta en un cuadro en el centro, como Claude (usuario,
 * 29-09-2026): es para siempre, y pegado al menu se veia apretado. El foco, en
 * «Cancelar», como en la pregunta de borrar: un Enter distraido no se lleva una
 * conversacion. El `<dialog>` del navegador oscurece el fondo, no deja salir
 * el foco y se cierra con Escape.
 */
function confirmarEliminar(hilo: HiloListado): void {
  cerrarMenuHilo();
  porEliminar = hilo;
  tituloEliminar.textContent = "¿Eliminar conversación?";
  textoEliminar.textContent = `«${hilo.titulo || "(sin título)"}» se eliminará para siempre. No se puede deshacer.`;
  noEliminar.disabled = false;
  siEliminar.disabled = false;
  dialogoEliminar.showModal();
  noEliminar.focus();
}

/**
 * El mismo cuadro, para «Eliminar espacio de trabajo» (usuario, 16-11): dice
 * cuantas conversaciones se van y que la carpeta se queda (`lateral.ts`).
 */
function confirmarEliminarEspacio(espacio: EspacioListado): void {
  cerrarMenuHilo();
  porEliminar = { espacio };
  const { conversaciones, nombrePuesto } = loDelEspacio(espacio);
  tituloEliminar.textContent = "¿Eliminar el espacio de trabajo?";
  textoEliminar.textContent = textoDeEliminarEspacio(conversaciones, nombrePuesto, nombreDe(espacio.carpeta));
  noEliminar.disabled = false;
  siEliminar.disabled = false;
  dialogoEliminar.showModal();
  noEliminar.focus();
}

noEliminar.addEventListener("click", () => dialogoEliminar.close());

siEliminar.addEventListener("click", () => {
  const hilo = porEliminar;
  if (!hilo) return;
  noEliminar.disabled = true;
  siEliminar.disabled = true;
  if ("espacio" in hilo) {
    // Si la abierta era de ellas, el servidor empieza otra y la ventana lo ve por el saludo.
    const { carpeta } = hilo.espacio;
    llamar("/api/eliminar-espacio", { ruta: carpeta }).then(
      () => {
        dialogoEliminar.close();
        // Fuera del lateral ya, sin esperar a pedirlo otra vez; la de ahora se queda, sin ninguna.
        pintarHilos(ultimosEspacios.filter((e) => e.carpeta !== carpeta));
        cargarHilos();
      },
      (error: Error) => {
        dialogoEliminar.close();
        nota(`No se eliminó: ${error.message}`);
        // Pudo eliminar parte antes de fallar: la lista, la que quede.
        cargarHilos();
      },
    );
    return;
  }
  // Si era la abierta, el servidor empieza otra y la ventana lo ve por el saludo.
  llamar("/api/eliminar", { id: hilo.id }).then(
    () => {
      porEliminar = null; // ya no hay fila a la que devolver el foco
      dialogoEliminar.close();
      // Fuera de la lista ya, sin esperar a pedirla otra vez.
      pintarHilos(ultimosEspacios.map((e) => ({ ...e, hilos: e.hilos.filter((h) => h.id !== hilo.id) })));
      cargarHilos();
    },
    (error: Error) => {
      dialogoEliminar.close();
      nota(`No se eliminó: ${error.message}`);
    },
  );
});

// Sin eliminar (Cancelar, Escape o clic fuera), el foco vuelve a los tres puntos de su fila;
// tras el espacio de trabajo, a los de su carpeta, si sigue (la de ahora sigue), o a la primera.
dialogoEliminar.addEventListener("close", () => {
  const hilo = porEliminar;
  porEliminar = null;
  // Con `=== null` y no `hilo &&`: sin `strict`, como lee `errores`, `&&` no estrecha el `else`.
  if (hilo === null) return;
  if ("espacio" in hilo) {
    (grupoDe(hilo.espacio.carpeta) ?? listaHilos).querySelector<HTMLButtonElement>(".grupo-mas")?.focus();
  } else {
    listaHilos.querySelector<HTMLButtonElement>(`.hilo-abrir[data-hilo="${hilo.id}"] + .hilo-mas`)?.focus();
  }
});

// Un clic en lo oscuro de fuera cancela, como en Claude. Dentro del cuadro el
// objetivo tambien es el `<dialog>` (su relleno): se mira si cae fuera de su caja.
dialogoEliminar.addEventListener("click", (e) => {
  if (e.target !== dialogoEliminar) return;
  const caja = dialogoEliminar.getBoundingClientRect();
  if (e.clientX < caja.left || e.clientX > caja.right || e.clientY < caja.top || e.clientY > caja.bottom) {
    dialogoEliminar.close();
  }
});

// Las teclas de la ventana no son para aqui: su Escape detendria el turno en
// marcha y Ctrl+K abriria otra conversacion debajo. Lo del navegador sigue
// (Escape cierra, Tab da la vuelta dentro, Enter pulsa el boton con el foco).
dialogoEliminar.addEventListener("keydown", (e) => e.stopPropagation());

/**
 * El nombre se cambia en la misma fila: Enter guarda, Escape deja el de antes,
 * y salir del campo guarda (como en el Explorador). Vacio o igual, no se pide nada.
 */
function empezarARenombrar(hilo: HiloListado): void {
  const abrir = listaHilos.querySelector<HTMLButtonElement>(`.hilo-abrir[data-hilo="${hilo.id}"]`);
  const fila = abrir?.closest("li");
  if (!abrir || !fila) {
    renombrando = null;
    return;
  }
  const campo = el("input", "hilo-nombre");
  campo.type = "text";
  campo.value = hilo.titulo;
  campo.maxLength = 100;
  campo.spellcheck = false;
  campo.setAttribute("aria-label", "Nuevo nombre de la conversación");
  abrir.hidden = true;
  fila.classList.add("renombrando");
  abrir.after(campo);
  campo.focus();
  campo.select();

  let hecho = false;
  const acabar = (guardar: boolean, conTeclado: boolean): void => {
    if (hecho) return;
    hecho = true;
    const nuevo = campo.value.replace(/\s+/g, " ").trim();
    const volver = (): void => {
      renombrando = null;
      pintarHilos();
      // Con el teclado, el foco vuelve a su fila; con un clic fuera, se queda donde se hizo.
      if (conTeclado) listaHilos.querySelector<HTMLButtonElement>(`.hilo-abrir[data-hilo="${hilo.id}"]`)?.focus();
    };
    if (!guardar || !nuevo || nuevo === hilo.titulo) return volver();
    campo.disabled = true;
    llamar("/api/renombrar", { id: hilo.id, titulo: nuevo }).then(
      (respuesta) => {
        const { titulo: puesto } = respuesta as { titulo: string };
        hilo.titulo = puesto;
        if (hilo.id === hiloActual) titulo.textContent = puesto;
        volver();
        cargarHilos();
      },
      (error: Error) => {
        volver();
        nota(`No se cambió el nombre: ${error.message}`);
      },
    );
  };
  campo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      acabar(true, true);
    } else if (e.key === "Escape") {
      // Que no llegue al Escape de la ventana, que detiene el turno en marcha.
      e.preventDefault();
      e.stopPropagation();
      acabar(false, true);
    }
  });
  campo.addEventListener("blur", () => acabar(true, false));
}

/**
 * El nombre de la carpeta se cambia en su misma fila, como el de una
 * conversacion: Enter guarda, Escape deja el de antes y salir del campo guarda.
 * Vacio vuelve al de la carpeta, que el campo ensena de fondo. Solo se ve en la
 * app: la carpeta del disco no cambia.
 */
function empezarARenombrarCarpeta(espacio: EspacioListado): void {
  const fila = grupoDe(espacio.carpeta)?.querySelector<HTMLElement>(".grupo-carpeta");
  if (!fila || !saludo) {
    renombrandoCarpeta = false;
    return;
  }
  const delDisco = nombreDe(espacio.carpeta);
  const antes = nombreDelEspacio(espacio);
  const campo = el("input", "hilo-nombre");
  campo.type = "text";
  campo.value = antes;
  campo.placeholder = delDisco;
  campo.maxLength = 100;
  campo.spellcheck = false;
  campo.setAttribute("aria-label", `Nombre de la carpeta en escuadron; vacío, ${delDisco}`);
  fila.classList.add("renombrando");
  fila.append(campo);
  campo.focus();
  campo.select();

  let hecho = false;
  const acabar = (guardar: boolean, conTeclado: boolean): void => {
    if (hecho) return;
    hecho = true;
    const nuevo = campo.value.replace(/\s+/g, " ").trim();
    const volver = (): void => {
      renombrandoCarpeta = false;
      pintarHilos();
      // Con el teclado, el foco vuelve a la carpeta; con un clic fuera, se queda donde se hizo.
      if (conTeclado) grupoDe(espacio.carpeta)?.querySelector<HTMLButtonElement>(".grupo-boton")?.focus();
    };
    if (!guardar || nuevo === antes) return volver();
    campo.disabled = true;
    llamar("/api/nombre-carpeta", { nombre: nuevo, ruta: espacio.carpeta }).then(
      (respuesta) => {
        // Sin esperar al evento `nombre`, que llega tambien: las dos cosas dicen lo mismo.
        const { nombre: puesto } = respuesta as { nombre: string | null };
        for (const otro of ultimosEspacios) if (otro.carpeta === espacio.carpeta) otro.nombre = puesto;
        if (esLaDeAhora(espacio) && saludo) saludo.nombre = puesto;
        pintarNombreDeCarpeta();
        volver();
      },
      (error: Error) => {
        volver();
        nota(`No se cambió el nombre: ${error.message}`);
      },
    );
  };
  campo.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      acabar(true, true);
    } else if (e.key === "Escape") {
      // Que no llegue al Escape de la ventana, que detiene el turno en marcha.
      e.preventDefault();
      e.stopPropagation();
      acabar(false, true);
    }
  });
  campo.addEventListener("blur", () => acabar(true, false));
}

menuHilo.addEventListener("keydown", (e) => {
  if (e.key === "Escape" || e.key === "Tab") {
    // Que no llegue al Escape de la ventana, que detiene el turno en marcha.
    e.preventDefault();
    e.stopPropagation();
    cerrarMenuHilo(true);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const botones = [...menuHilo.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    botones[(i + (e.key === "ArrowDown" ? 1 : -1) + botones.length) % botones.length]?.focus();
  }
});

/**
 * Si un clic fue dentro de algo, por el camino que llevaba al hacerlo y no por
 * `closest`: «Eliminar» se cambia por la pregunta en su propio clic, y al subir
 * hasta aqui ya no esta en el menu (ni en ningun sitio).
 */
function clicDentro(e: Event, selector: string): boolean {
  return e.composedPath().some((nodo) => nodo instanceof Element && nodo.matches(selector));
}

document.addEventListener("click", (e) => {
  if (menuDe && !clicDentro(e, "#menu-hilo, .hilo-mas, .grupo-mas")) cerrarMenuHilo();
});
document.addEventListener("contextmenu", (e) => {
  if (menuDe && !(e.target as HTMLElement).closest("#menu-hilo, #hilos li, #hilos .grupo-carpeta")) cerrarMenuHilo();
});
// Colocado a mano: si la lista se mueve debajo o cambia la ventana, se quedaria suelto.
listaHilos.addEventListener("scroll", () => cerrarMenuHilo());
addEventListener("resize", () => cerrarMenuHilo());

// ── El selector de modelo ──────────────────────────────────────

/**
 * La lista viene del servidor la primera vez que se abre (y el servidor la
 * pide al proveedor). Se elige entre turnos: con uno en marcha el boton esta
 * apagado, y el servidor lo rechazaria igual.
 */
let modelosCargados: string[] | null = null;
/** El resaltado con las flechas, dentro de lo filtrado. */
let activo = 0;

/** `nvidia/nemotron-3-ultra-550b-a55b` → `nemotron-3-ultra-550b-a55b`: la casa va aparte. */
function nombreCorto(modelo: string): string {
  return modelo.split("/").at(-1) ?? modelo;
}

function casaDe(modelo: string): string {
  const barra = modelo.lastIndexOf("/");
  return barra > 0 ? modelo.slice(0, barra) : "";
}

function ponerModelo(modelo: string): void {
  dondeModelo.textContent = nombreCorto(modelo);
  modeloBoton.setAttribute("aria-label", `Modelo: ${modelo}. Cambiar de modelo`);
  modeloBoton.title = ocupada ? "Espera a que acabe el turno para cambiar de modelo" : modelo;
}

async function pedirJson(ruta: string): Promise<unknown> {
  const res = await fetch(ruta, { headers: { "x-escuadron-token": token } });
  const datos: unknown = await res.json().catch(() => ({}));
  if (!res.ok) throw new RespuestaMala(res.status, (datos as { motivo?: string }).motivo ?? `el servidor contestó ${res.status}`);
  return datos;
}

function filtrados(): string[] {
  const buscado = buscarModelo.value.trim().toLowerCase();
  return (modelosCargados ?? []).filter((m) => m.toLowerCase().includes(buscado));
}

function pintarModelos(): void {
  if (!modelosCargados) return;
  const lista = filtrados();
  if (!lista.length) {
    listaModelos.replaceChildren(el("li", "sin-modelos", "Ningún modelo con ese nombre."));
    buscarModelo.removeAttribute("aria-activedescendant");
    return;
  }
  activo = Math.max(0, Math.min(activo, lista.length - 1));
  listaModelos.replaceChildren(
    ...lista.map((modelo, i) => {
      const opcion = el("li");
      opcion.id = `modelo-${i}`;
      opcion.setAttribute("role", "option");
      opcion.setAttribute("aria-selected", String(modelo === saludo?.modelo));
      if (i === activo) opcion.dataset["activo"] = "";
      opcion.title = modelo;
      opcion.append(el("span", "modelo-nombre", nombreCorto(modelo)), el("span", "modelo-casa", casaDe(modelo)));
      opcion.addEventListener("click", () => elegirModelo(modelo));
      opcion.addEventListener("mousemove", () => {
        if (activo !== i) moverActivo(i);
      });
      return opcion;
    }),
  );
  buscarModelo.setAttribute("aria-activedescendant", `modelo-${activo}`);
}

function moverActivo(nuevo: number): void {
  const opciones = [...listaModelos.querySelectorAll<HTMLLIElement>("li[role=option]")];
  if (!opciones.length) return;
  activo = (nuevo + opciones.length) % opciones.length;
  opciones.forEach((opcion, i) => {
    if (i === activo) opcion.dataset["activo"] = "";
    else delete opcion.dataset["activo"];
  });
  opciones[activo]?.scrollIntoView({ block: "nearest" });
  buscarModelo.setAttribute("aria-activedescendant", `modelo-${activo}`);
}

/**
 * Un menu de la caja, hacia
 * donde haya sitio (`menus.ts`): conversando, arriba; en el inicio del tema
 * oscuro, con la caja en el centro, abajo. Se mide desde
 * lo que lo contiene (`offsetParent`), que es de donde cuelgan su `top` y su
 * `bottom`, y su alto sin el tope de la vez anterior. El tope va por el CSSOM,
 * que la CSP no bloquea (un `style` escrito en el HTML, si).
 */
const HUECO_MENU = 8; // el 0,5rem entre el menu y lo que lo abre
const MARGEN_MENU = 8; // lo que se deja hasta el borde de la ventana
const MENUS_COLOCADOS = [menuModelos, menuModos, menuCarpetas, menuMas, menuExcepcion];

function colocarMenu(menu: HTMLElement): void {
  const ancla = menu.offsetParent;
  if (menu.hidden || !ancla) return;
  menu.style.maxHeight = "";
  const caja = ancla.getBoundingClientRect();
  const { lado, maximo } = colocar(
    {
      arriba: caja.top - HUECO_MENU - MARGEN_MENU,
      abajo: innerHeight - caja.bottom - HUECO_MENU - MARGEN_MENU,
    },
    menu.offsetHeight,
  );
  menu.dataset["lado"] = lado;
  if (maximo === null) {
    delete menu.dataset["apretado"];
  } else {
    menu.dataset["apretado"] = "";
    menu.style.maxHeight = `${maximo}px`;
  }
}

// Una ventana que cambia de alto con un menu abierto: que no se quede fuera.
addEventListener("resize", () => {
  for (const menu of MENUS_COLOCADOS) colocarMenu(menu);
});

async function abrirMenu(): Promise<void> {
  cerrarMenuCarpetas();
  cerrarMenuModos();
  cerrarMenuMas();
  cerrarMenuExcepcion();
  menuModelos.hidden = false;
  modeloBoton.setAttribute("aria-expanded", "true");
  colocarMenu(menuModelos);
  buscarModelo.value = "";
  buscarModelo.focus();
  if (!modelosCargados) {
    listaModelos.replaceChildren(el("li", "sin-modelos", "Pidiendo la lista al proveedor…"));
    try {
      const datos = (await pedirJson("/api/modelos")) as { modelos: string[]; aviso?: string };
      modelosCargados = datos.modelos;
      if (datos.aviso) notaModelos.textContent = datos.aviso;
    } catch (error) {
      listaModelos.replaceChildren(el("li", "sin-modelos", `No se pudo pedir la lista: ${(error as Error).message}`));
      return;
    }
  }
  activo = Math.max(0, modelosCargados.indexOf(saludo?.modelo ?? ""));
  pintarModelos();
  // Con la lista crece: el lado no cambia (va por el sitio), el tope si.
  colocarMenu(menuModelos);
  listaModelos.querySelector("[data-activo]")?.scrollIntoView({ block: "nearest" });
}

function cerrarMenu(devolverFoco = false): void {
  if (menuModelos.hidden) return;
  menuModelos.hidden = true;
  modeloBoton.setAttribute("aria-expanded", "false");
  if (devolverFoco) modeloBoton.focus();
}

function elegirModelo(modelo: string): void {
  cerrarMenu(true);
  if (modelo === saludo?.modelo) return;
  // El cambio lo pinta el evento `modelo`, que llega a todas las ventanas.
  llamar("/api/modelo", { modelo }).catch((error: Error) => {
    nota(`No se cambió el modelo: ${error.message}`);
    // Uno que la cuenta no puede usar sale de la lista del servidor: la
    // proxima vez que se abra, se vuelve a pedir.
    modelosCargados = null;
  });
}

modeloBoton.addEventListener("click", () => {
  if (menuModelos.hidden) void abrirMenu();
  else cerrarMenu();
});

buscarModelo.addEventListener("input", () => {
  activo = 0;
  pintarModelos();
});

buscarModelo.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    moverActivo(activo + (e.key === "ArrowDown" ? 1 : -1));
  } else if (e.key === "Enter") {
    e.preventDefault();
    const elegido = filtrados()[activo];
    if (elegido) elegirModelo(elegido);
  } else if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cerrarMenu(true);
  }
});

document.addEventListener("click", (e) => {
  if (!menuModelos.hidden && !(e.target as HTMLElement).closest("#selector")) cerrarMenu();
});

// ── El selector de modo (Auto / Plan) ──────────────────────────

/**
 * Junto al modelo, y como el: se elige entre turnos, y el cambio lo pinta el
 * evento `modo`, que llega a todas las ventanas. «Plan» es el `--plan` de
 * antes: el servidor se lo pone a cada turno, y la ventana solo lo ensena.
 */
function ponerModo(soloPlan: boolean): void {
  const nombre = soloPlan ? "Plan" : "Auto";
  modoNombre.textContent = nombre;
  modoBoton.dataset["plan"] = String(soloPlan);
  caja.dataset["plan"] = String(soloPlan);
  modoBoton.setAttribute("aria-label", `Modo: ${nombre}. Cambiar de modo`);
  modoBoton.title = ocupada
    ? "Espera a que acabe el turno para cambiar de modo"
    : soloPlan
      ? "Plan: solo lee y te propone cómo lo haría"
      : "Auto: lee, escribe y corre";
  for (const opcion of opcionesDeModo) {
    opcion.setAttribute("aria-checked", String(opcion.dataset["plan"] === String(soloPlan)));
  }
  chipPlan.hidden = !soloPlan;
}

function abrirMenuModos(): void {
  cerrarMenu();
  cerrarMenuCarpetas();
  cerrarMenuMas();
  cerrarMenuExcepcion();
  menuModos.hidden = false;
  modoBoton.setAttribute("aria-expanded", "true");
  colocarMenu(menuModos);
  (opcionesDeModo.find((o) => o.getAttribute("aria-checked") === "true") ?? opcionesDeModo[0])?.focus();
}

function cerrarMenuModos(devolverFoco = false): void {
  if (menuModos.hidden) return;
  menuModos.hidden = true;
  modoBoton.setAttribute("aria-expanded", "false");
  if (devolverFoco) modoBoton.focus();
}

function elegirModo(soloPlan: boolean): void {
  cerrarMenuModos(true);
  if (soloPlan === saludo?.soloPlan) return;
  llamar("/api/modo", { plan: soloPlan }).catch((error: Error) => nota(`No se cambió el modo: ${error.message}`));
}

modoBoton.addEventListener("click", () => {
  if (menuModos.hidden) abrirMenuModos();
  else cerrarMenuModos();
});

for (const opcion of opcionesDeModo) {
  opcion.addEventListener("click", () => elegirModo(opcion.dataset["plan"] === "true"));
}

menuModos.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cerrarMenuModos(true);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const i = opcionesDeModo.indexOf(document.activeElement as HTMLButtonElement);
    const n = opcionesDeModo.length;
    opcionesDeModo[(i + (e.key === "ArrowDown" ? 1 : -1) + n) % n]?.focus();
  }
});

document.addEventListener("click", (e) => {
  if (!menuModos.hidden && !(e.target as HTMLElement).closest("#selector-modo")) cerrarMenuModos();
});

// ── La configuracion ───────────────────────────────────────────

/**
 * Abajo del lateral, como en Claude (usuario, 03-11), y desde el 15-11 una
 * ventana con sus secciones (usuario: «mas estructurado y no asi tan tosco»):
 * Apariencia (el tema y el fondo de cada tema) y Esta carpeta (lo que puede
 * hacer el agente aqui). Es un `<dialog>`: oscurece lo de detras, no deja
 * salir el foco y se cierra con Escape. Lo que se elige se ve al momento,
 * detras, sin esperar al servidor.
 */
const NOMBRE_DEL_TEMA: Record<Tema, string> = { escuadron: "Escuadron", oscuro: "Oscuro", espejo: "Espejo" };

/** El fondo de cada tema, la imagen y como va, segun el servidor (el saludo y el evento `fondo`). */
let fondoAhora: EstadoDelFondo = {
  fondos: { ...FONDO_DE_SIEMPRE },
  imagen: null,
  oscurecer: OSCURECER_DE_SIEMPRE,
  alConversar: AL_CONVERSAR_DE_SIEMPRE,
  encuadre: ENCUADRE_DE_SIEMPRE,
};
/**
 * La imagen de la persona ya cargada en esta ventana: su huella, el `blob:` con
 * que se pinta y el de su copia desenfocada (`difuminar`), o null si no se pudo.
 */
let imagenCargada: { huella: string; url: string; difusa: string | null } | null = null;
/** Mientras se prepara y se guarda una: el boton dice en que va, y no se empieza otra. */
let subiendoImagen = false;

/** El que se ve: el de la pagina (lo pone el servidor al servirla), no el del saludo, que llega despues. */
function temaQueSeVe(): Tema {
  const tema = document.documentElement.dataset["tema"];
  return esTema(tema) ? tema : "escuadron";
}

/** El tema de una muestra de Configuracion: su `data-tema`, que tiene que ser uno de los que hay. */
function temaDe(opcion: HTMLElement): Tema | null {
  const tema = opcion.dataset["tema"];
  return esTema(tema) ? tema : null;
}

function ponerTema(tema: Tema): void {
  document.documentElement.dataset["tema"] = tema;
  pintarAspecto();
}

/**
 * El tema y el fondo, en la pagina y en Configuracion, con lo de `fondoAhora`:
 * `data-fondo`, `data-encuadre` y lo oscurecido (`--oscurecer`, y al conversar
 * `--al-conversar`) los lee estilo.css. Cada muestra de tema ensena el fondo de
 * ESE tema, y las de fondo, el del tema de ahora. Lo oscurecido va por el
 * CSSOM, que la CSP no bloquea (un `style` escrito en el HTML, si).
 */
function pintarAspecto(): void {
  const raiz = document.documentElement;
  const tema = temaQueSeVe();
  const elegido = fondoQueSeVe(fondoAhora, tema);
  const hayImagen = fondoAhora.imagen !== null;
  raiz.dataset["fondo"] = elegido;
  raiz.dataset["encuadre"] = fondoAhora.encuadre;
  raiz.style.setProperty("--oscurecer", String(fondoAhora.oscurecer / 100));
  raiz.style.setProperty("--al-conversar", String(fondoAhora.alConversar / 100));

  for (const opcion of opcionesDeTema) {
    const suyo = temaDe(opcion);
    if (!suyo) continue;
    const fondo = fondoQueSeVe(fondoAhora, suyo);
    opcion.dataset["fondo"] = fondo;
    opcion.setAttribute("aria-checked", String(suyo === tema));
    opcion.tabIndex = suyo === tema ? 0 : -1;
    const detalle = opcion.querySelector(".tema-detalle");
    if (detalle) detalle.textContent = detalleDelFondo(fondo);
  }
  for (const opcion of opcionesDeFondo) {
    const este = opcion.dataset["fondo"];
    opcion.setAttribute("aria-checked", String(este === elegido));
    opcion.tabIndex = este === elegido ? 0 : -1;
    if (este !== "imagen") continue;
    // Sin imagen, la muestra es el «+» que la pide: elegirla abre el selector.
    if (hayImagen) delete opcion.dataset["vacia"];
    else opcion.dataset["vacia"] = "";
    opcion.setAttribute("aria-label", hayImagen ? "Tu imagen" : "Tu imagen: todavía no hay ninguna, elige una");
  }
  fondoExplicacion.textContent = `Lo que va detrás en el tema ${NOMBRE_DEL_TEMA[tema]}.`;
  // Un `fondo` de otra ventana a mitad de una subida no le quita al boton lo que esta haciendo.
  if (!subiendoImagen) elegirImagenTexto.textContent = hayImagen ? "Cambiar imagen…" : "Elegir imagen…";
  // Lo de la imagen, solo con ella: la ilustracion trae su velo hecho.
  for (const ajuste of [ajusteEncuadre, ajusteOscurecer, ajusteAlConversar]) ajuste.hidden = elegido !== "imagen";
  for (const opcion of opcionesDeEncuadre) {
    const esta = opcion.dataset["encuadre"] === fondoAhora.encuadre;
    opcion.setAttribute("aria-checked", String(esta));
    opcion.tabIndex = esta ? 0 : -1;
  }
  // Con el deslizador cogido, lo que llegue de otra ventana no se lo mueve debajo.
  if (!oscurecerEntrada.matches(":active")) ponerDeslizador(oscurecerEntrada, oscurecerValor, fondoAhora.oscurecer);
  if (!alConversarEntrada.matches(":active")) ponerDeslizador(alConversarEntrada, alConversarValor, fondoAhora.alConversar);
}

/** Un deslizador, su cifra y lo que dice el lector de pantalla. */
function ponerDeslizador(entrada: HTMLInputElement, cifra: HTMLOutputElement, valor: number): void {
  entrada.value = String(valor);
  cifra.textContent = `${valor} %`;
  entrada.setAttribute("aria-valuetext", `${valor} %`);
}

/**
 * La imagen de la persona llega por la API, con la llave, y se pinta desde un
 * `blob:`: un `url()` del CSS no puede mandar la llave. Se pide cuando cambia
 * su huella (otra ventana pudo subir otra), se decodifica antes de ponerla
 * (sin parpadeo) y se suelta la de antes.
 */
async function cargarImagen(): Promise<void> {
  const raiz = document.documentElement;
  const huella = fondoAhora.imagen;
  if (huella === (imagenCargada?.huella ?? null)) return;
  if (huella === null) {
    raiz.style.removeProperty("--imagen-propia");
    raiz.style.removeProperty("--imagen-difusa");
    if (imagenCargada) soltarImagen(imagenCargada);
    imagenCargada = null;
    return;
  }
  let url: string | null = null;
  let difusa: string | null = null;
  try {
    const res = await fetch("/api/imagen", { headers: { "x-escuadron-token": token } });
    if (!res.ok) throw new Error(`el servidor contestó ${res.status}`);
    url = URL.createObjectURL(await res.blob());
    const prueba = new Image();
    prueba.src = url;
    await prueba.decode();
    // Lo de alrededor de la completa, de una vez. Si no sale, alrededor queda
    // el color del tema: no es motivo para quedarse sin la imagen.
    difusa = await difuminar(prueba).catch(() => null);
  } catch (error) {
    if (url) URL.revokeObjectURL(url);
    if (fondoAhora.imagen === huella) avisarFondo(`No se pudo cargar tu imagen de fondo: ${(error as Error).message}.`);
    return;
  }
  // Mientras llegaba, pudo subirse otra: esa se pide aparte.
  if (fondoAhora.imagen !== huella || imagenCargada?.huella === huella) {
    soltarImagen({ url, difusa });
    return;
  }
  const anterior = imagenCargada;
  imagenCargada = { huella, url, difusa };
  raiz.style.setProperty("--imagen-propia", `url("${url}")`);
  if (difusa) raiz.style.setProperty("--imagen-difusa", `url("${difusa}")`);
  else raiz.style.removeProperty("--imagen-difusa");
  if (anterior) soltarImagen(anterior);
}

/** Suelta los `blob:` de una imagen que ya no se pinta. */
function soltarImagen(imagen: { url: string; difusa: string | null }): void {
  URL.revokeObjectURL(imagen.url);
  if (imagen.difusa) URL.revokeObjectURL(imagen.difusa);
}

/**
 * Tu imagen en pequeno y desenfocada, para lo que sobra alrededor de la
 * completa (usuario, 16-11). Se hace una vez, al cargarla: con un `filter` en
 * el CSS, el navegador la desenfocaria otra vez en cada fotograma en que algo
 * se mueve encima, y eso es lo que mas le cuesta a un Celeron. Pequena, el
 * desenfoque es barato, y al agrandarla el navegador la suaviza. null si no
 * hay lienzo 2D.
 */
async function difuminar(imagen: HTMLImageElement): Promise<string | null> {
  const LADO = 96;
  const escala = LADO / Math.max(imagen.naturalWidth, imagen.naturalHeight, 1);
  const ancho = Math.max(1, Math.round(imagen.naturalWidth * escala));
  const alto = Math.max(1, Math.round(imagen.naturalHeight * escala));
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const pincel = lienzo.getContext("2d");
  if (!pincel) return null;
  pincel.filter = "blur(4px)";
  // Algo mas grande que el lienzo: en el borde, el desenfoque mezclaria lo de
  // fuera, que es transparente, y la orilla saldria oscura.
  const MAS = 1.3;
  pincel.drawImage(imagen, (ancho * (1 - MAS)) / 2, (alto * (1 - MAS)) / 2, ancho * MAS, alto * MAS);
  const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/png"));
  return blob ? URL.createObjectURL(blob) : null;
}

/** Lo que salio mal con el fondo, en su sitio de Configuracion, o nada. */
function avisarFondo(texto: string | null): void {
  avisoFondo.textContent = texto ?? "";
  avisoFondo.hidden = texto === null;
}

function elegirTema(tema: Tema): void {
  // El que se ve, no el del saludo: el evento `tema` llega despues, y elegir
  // otro y volver antes de que llegue no haria nada.
  const antes = temaQueSeVe();
  if (tema === antes) return;
  ponerTema(tema);
  llamar("/api/tema", { tema }).catch((error: Error) => {
    ponerTema(antes);
    avisarFondo(`No se cambió el tema: ${error.message}`);
  });
}

function elegirFondo(fondo: Fondo): void {
  const tema = temaQueSeVe();
  // Sin imagen guardada, elegir «Tu imagen» es pedir una.
  if (fondo === "imagen" && fondoAhora.imagen === null) {
    archivoFondo.click();
    return;
  }
  if (fondoQueSeVe(fondoAhora, tema) === fondo) return;
  avisarFondo(null);
  const antes = fondoAhora;
  const pedido: EstadoDelFondo = { ...fondoAhora, fondos: { ...fondoAhora.fondos, [tema]: fondo } };
  fondoAhora = pedido;
  pintarAspecto();
  llamar("/api/fondo", { tema, fondo }).catch((error: Error) => {
    // Si entre medias llego otro estado del servidor, ese manda.
    if (fondoAhora === pedido) fondoAhora = antes;
    pintarAspecto();
    avisarFondo(`No se cambió el fondo: ${error.message}`);
  });
}

/**
 * La imagen que elige la persona, reducida (`medidaDelFondo`) y en WebP, en
 * base64: una foto del movil de 12 MB se queda en unos cientos de KB, que es
 * lo que se guarda y lo que se pinta en un equipo de 4 GB. Si no cabe en el
 * tope, se baja la calidad; si aun asi no, se dice.
 */
async function prepararImagen(archivo: File): Promise<string> {
  let mapa: ImageBitmap;
  let ancho: number;
  let alto: number;
  try {
    // Primero la medida, que sale de la cabecera, y despues la imagen ya
    // reducida: abierta entera, una panoramica de 12.000 x 9.000 son 430 MB
    // de pixeles en un equipo de 4 GB.
    ({ ancho, alto } = medidaDelFondo(...(await medidaDe(archivo))));
    mapa = await createImageBitmap(archivo, { resizeWidth: ancho, resizeHeight: alto, resizeQuality: "high" });
  } catch {
    throw new Error(`No se pudo abrir «${archivo.name}»: puede que esté dañada o que no sea una imagen.`);
  }
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const pincel = lienzo.getContext("2d");
  if (!pincel) {
    mapa.close();
    throw new Error("Esta ventana no puede preparar la imagen (sin lienzo 2D).");
  }
  pincel.imageSmoothingQuality = "high";
  pincel.drawImage(mapa, 0, 0, ancho, alto);
  mapa.close();
  try {
    for (const calidad of [0.86, 0.72, 0.55]) {
      const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/webp", calidad));
      if (!blob || blob.type !== "image/webp") throw new Error("Esta ventana no sabe guardar la imagen en WebP.");
      if (blob.size <= TOPE_IMAGEN) return await enBase64(blob);
    }
    throw new Error(`«${archivo.name}»: ${pasaDelTope(TOPE_IMAGEN + 1) ?? "pesa demasiado"}, aun reducida. Prueba con otra.`);
  } finally {
    // El lienzo de una foto grande son decenas de MB: se suelta ya.
    lienzo.width = 0;
    lienzo.height = 0;
  }
}

/** Ancho y alto de una imagen sin decodificarla entera: un `<img>` los sabe por la cabecera. */
async function medidaDe(archivo: File): Promise<[number, number]> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    await new Promise<void>((listo, fallo) => {
      img.onload = () => listo();
      img.onerror = () => fallo(new Error("no es una imagen"));
      img.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("no es una imagen");
    return [img.naturalWidth, img.naturalHeight];
  } finally {
    URL.revokeObjectURL(url);
  }
}

function enBase64(blob: Blob): Promise<string> {
  return new Promise((listo, fallo) => {
    const lector = new FileReader();
    lector.onload = () => listo(String(lector.result).replace(/^data:[^,]*,/, ""));
    lector.onerror = () => fallo(lector.error ?? new Error("no se pudo leer la imagen"));
    lector.readAsDataURL(blob);
  });
}

/** Usa `archivo` de fondo en el tema de ahora: se dice que no antes de abrirlo si no vale. */
async function usarImagen(archivo: File): Promise<void> {
  if (subiendoImagen) return;
  const motivo = revisarArchivoDeImagen({ nombre: archivo.name, tipo: archivo.type, bytes: archivo.size });
  if (motivo) return avisarFondo(motivo);
  avisarFondo(null);
  subiendoImagen = true;
  ajusteFondo.dataset["subiendo"] = "";
  elegirImagen.disabled = true;
  elegirImagenTexto.textContent = "Preparando…";
  try {
    const imagen = await prepararImagen(archivo);
    elegirImagenTexto.textContent = "Guardando…";
    // Lo demas llega con el evento `fondo`, a esta ventana y a las otras.
    await llamar("/api/imagen", { tema: temaQueSeVe(), imagen });
  } catch (error) {
    avisarFondo(error instanceof RespuestaMala ? `No se guardó la imagen: ${error.message}` : (error as Error).message);
  } finally {
    subiendoImagen = false;
    delete ajusteFondo.dataset["subiendo"];
    elegirImagen.disabled = false;
    pintarAspecto();
  }
}

/** La seccion que se ve. Las pestanas, como en el sistema: la elegida en el Tab, las demas con las flechas. */
function abrirSeccion(boton: HTMLButtonElement, foco = false): void {
  for (const seccion of seccionesDeAjustes) {
    const esta = seccion === boton;
    seccion.setAttribute("aria-selected", String(esta));
    seccion.tabIndex = esta ? 0 : -1;
    const panel = document.getElementById(seccion.getAttribute("aria-controls") ?? "");
    if (panel) panel.hidden = !esta;
  }
  if (boton.id === "seccion-carpeta") pintarFicha();
  if (foco) boton.focus();
}

function abrirAjustes(): void {
  if (ajustes.open) return;
  // Lo que estuviera abierto se queda debajo, sin poder cerrarse: se cierra antes.
  cerrarMenu();
  cerrarMenuModos();
  cerrarMenuCarpetas();
  cerrarMenuMas();
  cerrarMenuExcepcion();
  cerrarMenuHilo();
  cerrarLateral();
  avisarFondo(null);
  pintarAspecto();
  pintarFicha();
  const primera = seccionesDeAjustes[0];
  if (primera) abrirSeccion(primera);
  ajustes.showModal();
  ajustesBoton.setAttribute("aria-expanded", "true");
  primera?.focus();
}

ajustesBoton.addEventListener("click", abrirAjustes);
ajustesCerrar.addEventListener("click", () => ajustes.close());

ajustes.addEventListener("close", () => {
  ajustesBoton.setAttribute("aria-expanded", "false");
  delete ajusteFondo.dataset["arrastrando"];
});

// Un clic en lo de fuera cierra, como la pregunta de eliminar.
ajustes.addEventListener("click", (e) => {
  if (e.target !== ajustes) return;
  const caja = ajustes.getBoundingClientRect();
  if (e.clientX < caja.left || e.clientX > caja.right || e.clientY < caja.top || e.clientY > caja.bottom) ajustes.close();
});

// Las teclas de la ventana no son para aqui: su Escape detendria el turno en
// marcha y Ctrl+K abriria otra conversacion debajo. Lo del navegador sigue.
ajustes.addEventListener("keydown", (e) => e.stopPropagation());

// En estrecho las secciones van en fila (estilo.css): el lector de pantalla lo sabe.
const ajustesEstrechos = matchMedia("(max-width: 640px)");
function orientarSecciones(): void {
  ajustes.querySelector(".ajustes-secciones")?.setAttribute("aria-orientation", ajustesEstrechos.matches ? "horizontal" : "vertical");
}
ajustesEstrechos.addEventListener("change", orientarSecciones);
orientarSecciones();

for (const seccion of seccionesDeAjustes) {
  seccion.addEventListener("click", () => abrirSeccion(seccion));
  seccion.addEventListener("keydown", (e) => {
    const i = seccionesDeAjustes.indexOf(seccion);
    const n = seccionesDeAjustes.length;
    const destino =
      e.key === "ArrowDown" || e.key === "ArrowRight" ? seccionesDeAjustes[(i + 1) % n]
      : e.key === "ArrowUp" || e.key === "ArrowLeft" ? seccionesDeAjustes[(i - 1 + n) % n]
      : e.key === "Home" ? seccionesDeAjustes[0]
      : e.key === "End" ? seccionesDeAjustes[n - 1]
      : undefined;
    if (!destino) return;
    e.preventDefault();
    abrirSeccion(destino, true);
  });
}

/**
 * Un grupo de radios: las flechas mueven el foco y eligen, como en el sistema.
 * `saltar` dice cual no se elige con las flechas: «Tu imagen» sin imagen
 * abriria el selector de archivos al pasar por encima.
 */
function flechasDeRadios(opciones: HTMLButtonElement[], elegir: (o: HTMLButtonElement) => void, saltar = (_o: HTMLButtonElement) => false): void {
  for (const opcion of opciones) {
    opcion.addEventListener("click", () => elegir(opcion));
    opcion.addEventListener("keydown", (e) => {
      const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
      if (!paso) return;
      e.preventDefault();
      const n = opciones.length;
      let i = opciones.indexOf(opcion);
      for (let vueltas = 0; vueltas < n; vueltas++) {
        i = (i + paso + n) % n;
        const siguiente = opciones[i];
        if (!siguiente || saltar(siguiente)) continue;
        siguiente.focus();
        elegir(siguiente);
        return;
      }
    });
  }
}

flechasDeRadios(opcionesDeTema, (o) => {
  const tema = temaDe(o);
  if (tema) elegirTema(tema);
});
flechasDeRadios(
  opcionesDeFondo,
  (o) => elegirFondo((o.dataset["fondo"] ?? "liso") as Fondo),
  (o) => o.dataset["fondo"] === "imagen" && fondoAhora.imagen === null,
);

elegirImagen.addEventListener("click", () => archivoFondo.click());
archivoFondo.addEventListener("change", () => {
  const archivo = archivoFondo.files?.[0];
  archivoFondo.value = ""; // elegir la misma otra vez tambien avisa
  if (archivo) void usarImagen(archivo);
});

/**
 * Los dos deslizadores de la imagen: mientras se arrastra, se ve detras al
 * momento (su variable del CSS); al soltarlo (`change`), se guarda.
 */
function deslizadorDelFondo(
  entrada: HTMLInputElement,
  cifra: HTMLOutputElement,
  campo: "oscurecer" | "alConversar",
  variable: string,
  ruta: string,
  siFalla: string,
): void {
  entrada.addEventListener("input", () => {
    const valor = Number(entrada.value);
    document.documentElement.style.setProperty(variable, String(valor / 100));
    ponerDeslizador(entrada, cifra, valor);
  });
  entrada.addEventListener("change", () => {
    const valor = Number(entrada.value);
    if (valor === fondoAhora[campo]) return;
    avisarFondo(null);
    const antes = fondoAhora;
    const pedido: EstadoDelFondo = { ...fondoAhora, [campo]: valor };
    fondoAhora = pedido;
    llamar(ruta, { [campo]: valor }).catch((error: Error) => {
      if (fondoAhora === pedido) fondoAhora = antes;
      pintarAspecto();
      avisarFondo(`${siFalla}: ${error.message}`);
    });
  });
}

deslizadorDelFondo(oscurecerEntrada, oscurecerValor, "oscurecer", "--oscurecer", "/api/oscurecer", "No se guardó cuánto oscurecer");
deslizadorDelFondo(
  alConversarEntrada,
  alConversarValor,
  "alConversar",
  "--al-conversar",
  "/api/al-conversar",
  "No se guardó cuánto oscurecer al conversar",
);

/** Llenar o completa (usuario, 16-11): se ve detras al momento, y se guarda. */
function elegirEncuadre(encuadre: Encuadre): void {
  if (fondoAhora.encuadre === encuadre) return;
  avisarFondo(null);
  const antes = fondoAhora;
  const pedido: EstadoDelFondo = { ...fondoAhora, encuadre };
  fondoAhora = pedido;
  pintarAspecto();
  llamar("/api/encuadre", { encuadre }).catch((error: Error) => {
    if (fondoAhora === pedido) fondoAhora = antes;
    pintarAspecto();
    avisarFondo(`No se cambió el encuadre: ${error.message}`);
  });
}

flechasDeRadios(opcionesDeEncuadre, (o) => {
  const encuadre = o.dataset["encuadre"];
  if (esEncuadre(encuadre)) elegirEncuadre(encuadre);
});

// ── El menu de la carpeta ──────────────────────────────────────

/**
 * Como en Claude: la carpeta de arriba de la caja se cambia ahi mismo, antes
 * del primer mensaje (conversando, el chip no se ve). Las recientes salen de
 * los hilos guardados; "Elegir otra" abre el selector del
 * sistema, que lo abre el servidor (la ventana no ve rutas del disco). Cambiar
 * de carpeta empieza una conversacion nueva: llega un saludo y se repinta.
 */
interface Carpetas {
  actual: string;
  recientes: string[];
  puedeElegir: boolean;
}

/** Windows no distingue mayusculas en las rutas; aqui basta para no repetir la de ahora. */
const mismaRuta = (a: string, b: string): boolean =>
  a.replace(/[\\/]+$/, "").toLowerCase() === b.replace(/[\\/]+$/, "").toLowerCase();

async function abrirMenuCarpetas(): Promise<void> {
  cerrarMenu();
  cerrarMenuModos();
  cerrarMenuMas();
  cerrarMenuExcepcion();
  menuCarpetas.hidden = false;
  donde.setAttribute("aria-expanded", "true");
  colocarMenu(menuCarpetas);
  listaCarpetas.replaceChildren(el("li", "sin-modelos", "Buscando las recientes…"));
  let datos: Carpetas;
  try {
    datos = (await pedirJson("/api/carpetas")) as Carpetas;
  } catch (error) {
    listaCarpetas.replaceChildren(el("li", "sin-modelos", `No se pudo pedir la lista: ${(error as Error).message}`));
    return;
  }
  elegirCarpeta.hidden = !datos.puedeElegir;
  const lista = [datos.actual, ...datos.recientes.filter((r) => !mismaRuta(r, datos.actual))];
  listaCarpetas.replaceChildren(
    ...lista.map((ruta) => {
      const li = el("li");
      const boton = el("button");
      boton.type = "button";
      boton.title = ruta;
      if (mismaRuta(ruta, datos.actual)) boton.setAttribute("aria-current", "true");
      const textos = el("span", "carpeta-textos");
      textos.append(el("span", "carpeta-nombre", nombreDe(ruta)), el("span", "carpeta-ruta", `‎${ruta}‎`));
      boton.append(icono16(ICONOS_16.carpeta), textos);
      boton.addEventListener("click", () => cambiarCarpeta(ruta, datos.actual));
      li.append(boton);
      return li;
    }),
  );
  colocarMenu(menuCarpetas);
  listaCarpetas.querySelector("button")?.focus();
}

function cerrarMenuCarpetas(devolverFoco = false): void {
  if (menuCarpetas.hidden) return;
  menuCarpetas.hidden = true;
  donde.setAttribute("aria-expanded", "false");
  if (devolverFoco) donde.focus();
}

function cambiarCarpeta(ruta: string, actual: string): void {
  cerrarMenuCarpetas(true);
  if (mismaRuta(ruta, actual)) return;
  llamar("/api/carpeta", { ruta }).catch((error: Error) => nota(`No se cambió de carpeta: ${error.message}`));
}

donde.addEventListener("click", () => {
  if (menuCarpetas.hidden) void abrirMenuCarpetas();
  else cerrarMenuCarpetas();
});

/** El selector de carpetas del sistema: desde el chip de arriba y desde el «+». */
function elegirOtraCarpeta(): void {
  // El selector de Windows sale en su propia ventana; mientras, el chip lo dice.
  const antes = dondeCarpeta.textContent;
  donde.dataset["esperando"] = "";
  dondeCarpeta.textContent = "Elige la carpeta en la ventana de Windows…";
  llamar("/api/elegir-carpeta")
    .catch((error: Error) => nota(`No se cambió de carpeta: ${error.message}`))
    .finally(() => {
      delete donde.dataset["esperando"];
      // Si cambio, el saludo ya puso la nueva; si se cancelo, vuelve la de antes.
      if (dondeCarpeta.textContent?.startsWith("Elige la carpeta")) dondeCarpeta.textContent = antes;
    });
}

elegirCarpeta.addEventListener("click", () => {
  cerrarMenuCarpetas();
  elegirOtraCarpeta();
});

menuCarpetas.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cerrarMenuCarpetas(true);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    // Arriba y abajo entre las carpetas y "Elegir otra", como en una lista.
    e.preventDefault();
    const botones = [...menuCarpetas.querySelectorAll<HTMLButtonElement>("button:not([hidden])")];
    const i = botones.indexOf(document.activeElement as HTMLButtonElement);
    botones[(i + (e.key === "ArrowDown" ? 1 : -1) + botones.length) % botones.length]?.focus();
  }
});

document.addEventListener("click", (e) => {
  if (!menuCarpetas.hidden && !(e.target as HTMLElement).closest("#selector-carpeta")) cerrarMenuCarpetas();
});

// ── El «+» de la caja ──────────────────────────────────────────

/**
 * Como el de Claude (usuario, 03-11-2026): adjuntar archivos y cambiar de
 * carpeta. Imagenes, todavia no: el motor solo manda texto, y no se ofrece una
 * opcion que no funcione (si llega una, se dice por que no entra).
 *
 * Los archivos se leen aqui, con el `<input type="file">` de cualquier
 * navegador: la ventana no ve rutas del disco, y no le hacen falta. Viajan en
 * `/api/mensaje` con el texto, y el servidor los vuelve a revisar
 * (`revisarAdjuntos`). Cambiar de carpeta sale solo si el envoltorio sabe abrir
 * el selector del sistema (`puedeElegir`), lo mismo que en el chip de arriba.
 */
let puedeElegirCarpeta: boolean | null = null;

function abrirMenuMas(): void {
  cerrarMenu();
  cerrarMenuModos();
  cerrarMenuCarpetas();
  cerrarMenuExcepcion();
  menuMas.hidden = false;
  mas.setAttribute("aria-expanded", "true");
  masCarpeta.hidden = puedeElegirCarpeta !== true;
  colocarMenu(menuMas);
  adjuntarBoton.focus();
  if (puedeElegirCarpeta === null) {
    pedirJson("/api/carpetas").then(
      (datos) => {
        puedeElegirCarpeta = (datos as Carpetas).puedeElegir;
        masCarpeta.hidden = !puedeElegirCarpeta;
      },
      () => undefined, // sin la respuesta no se ofrece: mejor que una opcion que falle
    );
  }
}

function cerrarMenuMas(devolverFoco = false): void {
  if (menuMas.hidden) return;
  menuMas.hidden = true;
  mas.setAttribute("aria-expanded", "false");
  if (devolverFoco) mas.focus();
}

mas.addEventListener("click", () => {
  if (menuMas.hidden) abrirMenuMas();
  else cerrarMenuMas();
});

adjuntarBoton.addEventListener("click", () => {
  cerrarMenuMas();
  selectorArchivos.click();
});

masCarpeta.addEventListener("click", () => {
  cerrarMenuMas();
  elegirOtraCarpeta();
});

menuMas.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cerrarMenuMas(true);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const opciones = [...menuMas.querySelectorAll<HTMLButtonElement>("button:not([hidden]):not(:disabled)")];
    const i = opciones.indexOf(document.activeElement as HTMLButtonElement);
    opciones[(i + (e.key === "ArrowDown" ? 1 : -1) + opciones.length) % opciones.length]?.focus();
  }
});

document.addEventListener("click", (e) => {
  if (!menuMas.hidden && !clicDentro(e, "#mas, #menu-mas")) cerrarMenuMas();
});

selectorArchivos.addEventListener("change", () => {
  // Se copian antes de vaciarlo: vaciarlo deja elegir el mismo archivo otra vez.
  const elegidos = [...(selectorArchivos.files ?? [])];
  selectorArchivos.value = "";
  void adjuntar(elegidos);
});

/** "340 KB", "1,2 MB": el peso de un archivo que no cabe, como lo dice Windows. */
function pesoEnPalabras(bytes: number): string {
  if (bytes < 1024 * 1024) return `${miles(Math.ceil(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("es-ES", { maximumFractionDigits: 1 })} MB`;
}

/** Lee un archivo y lo deja en la caja. Devuelve por que no entra, o null si entro. */
async function adjuntarUno(archivo: File): Promise<string | null> {
  const nombre = archivo.name;
  if (esImagen(nombre, archivo.type)) return `${nombre}: escuadron todavía no lee imágenes. Adjunta texto o código.`;
  if (pendientes.length >= TOPE_ADJUNTOS) return `${nombre}: ya hay ${TOPE_ADJUNTOS} archivos, el tope de un mensaje.`;
  if (archivo.size > TOPE_BYTES_ADJUNTO) {
    return (
      `${nombre} pesa ${pesoEnPalabras(archivo.size)} y no cabe (hasta ${miles(TOPE_CARACTERES_ADJUNTOS)} caracteres). ` +
      "Si está en la carpeta de trabajo, pídele al agente que lo lea."
    );
  }
  let bytes: ArrayBuffer;
  try {
    bytes = await archivo.arrayBuffer();
  } catch {
    return `${nombre}: no se pudo leer (¿es una carpeta?). Arrastra los archivos de dentro.`;
  }
  let contenido: string;
  try {
    contenido = normalizarAdjunto(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return `${nombre} no es texto en UTF-8 (¿un binario?): solo se adjunta texto o código.`;
  }
  const motivo = revisarAdjunto(nombre, contenido);
  if (motivo) return motivo;
  if (pendientes.some((p) => p.nombre === nombre && p.contenido === contenido)) return null; // ya estaba
  const total = pendientes.reduce((suma, p) => suma + p.contenido.length, contenido.length);
  if (total > TOPE_CARACTERES_ADJUNTOS) {
    return `${nombre}: con él, entre todos pasarían de ${miles(TOPE_CARACTERES_ADJUNTOS)} caracteres. Mándalo en otro mensaje.`;
  }
  pendientes.push({ nombre, contenido, lineas: contarLineas(contenido) });
  return null;
}

let callarAvisoAdjuntos = 0;

/** Por que no entraron, encima de la caja; se va con lo siguiente que se haga, o a los 10 s. */
function avisarAdjuntos(motivos: string[]): void {
  clearTimeout(callarAvisoAdjuntos);
  avisoAdjuntos.textContent = motivos.join("\n");
  avisoAdjuntos.hidden = motivos.length === 0;
  if (motivos.length) callarAvisoAdjuntos = window.setTimeout(() => avisarAdjuntos([]), 10_000);
}

async function adjuntar(archivos: File[]): Promise<void> {
  if (!archivos.length) return;
  const motivos: string[] = [];
  for (const archivo of archivos) {
    const motivo = await adjuntarUno(archivo);
    if (motivo) motivos.push(motivo);
  }
  avisarAdjuntos(motivos);
  pintarAdjuntos();
  actualizarRedactor();
  texto.focus();
}

/**
 * Arrastrar archivos a cualquier sitio de la ventana los adjunta, como en
 * Claude. Sin esto, Edge abria el archivo soltado EN LUGAR de la ventana: la
 * persona se quedaba sin escuadron. Arrastrar texto no se toca. Con
 * Configuracion abierta en Apariencia, la imagen soltada es el fondo; en otra
 * seccion, soltar no hace nada (la caja esta debajo, y no se ve).
 */
const llevaArchivos = (e: DragEvent): boolean => Boolean(e.dataTransfer?.types.includes("Files"));
/** `dragenter` y `dragleave` llegan por cada elemento que se cruza: se cuentan. */
let arrastres = 0;

/** A donde va lo que se suelte: la caja, el fondo de Configuracion, o nada. */
function destinoDelArrastre(): HTMLElement | null {
  if (!ajustes.open) return caja;
  return ajusteFondo.closest<HTMLElement>("[hidden]") ? null : ajusteFondo;
}

document.addEventListener("dragenter", (e) => {
  if (!llevaArchivos(e)) return;
  e.preventDefault();
  arrastres++;
  const destino = destinoDelArrastre();
  if (destino) destino.dataset["arrastrando"] = "";
});

document.addEventListener("dragover", (e) => {
  if (!llevaArchivos(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = destinoDelArrastre() ? "copy" : "none";
});

document.addEventListener("dragleave", (e) => {
  if (!llevaArchivos(e)) return;
  arrastres = Math.max(0, arrastres - 1);
  if (arrastres > 0) return;
  delete caja.dataset["arrastrando"];
  delete ajusteFondo.dataset["arrastrando"];
});

document.addEventListener("drop", (e) => {
  if (!llevaArchivos(e)) return;
  e.preventDefault();
  arrastres = 0;
  const destino = destinoDelArrastre();
  delete caja.dataset["arrastrando"];
  delete ajusteFondo.dataset["arrastrando"];
  const archivos = [...(e.dataTransfer?.files ?? [])];
  if (destino === caja) void adjuntar(archivos);
  else if (destino === ajusteFondo && archivos[0]) void usarImagen(archivos[0]);
});

// Pegar un archivo copiado en el Explorador lo adjunta. Si el portapapeles trae
// texto, se pega el texto: copiar celdas de Excel trae tambien una imagen, y se
// rechazaba lo que la persona queria pegar.
texto.addEventListener("paste", (e) => {
  const archivos = [...(e.clipboardData?.files ?? [])];
  if (!archivos.length || e.clipboardData?.types.includes("text/plain")) return;
  e.preventDefault();
  void adjuntar(archivos);
});

// ── Lo que hace la persona ─────────────────────────────────────

function mandar(): void {
  const mensaje = texto.value.trim();
  if (!mensaje && !pendientes.length) return;
  const estos = pendientes.splice(0);
  texto.value = "";
  autoAltura();
  pintarAdjuntos();
  avisarAdjuntos([]);
  const enviado = { texto: mensaje, archivos: estos.length };
  if (ocupada) {
    enviados.push(enviado);
    pintarCola();
  }
  actualizarRedactor();
  const cuerpo = estos.length
    ? { texto: mensaje, adjuntos: estos.map(({ nombre, contenido }) => ({ nombre, contenido })) }
    : { texto: mensaje };
  llamar("/api/mensaje", cuerpo).catch((error: Error) => {
    const i = enviados.indexOf(enviado);
    if (i !== -1) enviados.splice(i, 1);
    pintarCola();
    texto.value = mensaje;
    pendientes.unshift(...estos);
    pintarAdjuntos();
    autoAltura();
    actualizarRedactor();
    nota(`No se envió: ${error.message}`);
  });
}

function detener(): void {
  llamar("/api/cortar").catch((error: Error) => nota(`No se pudo detener: ${error.message}`));
}

redactor.addEventListener("submit", (e) => {
  e.preventDefault();
  if (redactor.dataset["modo"] === "parar") detener();
  else mandar();
});

texto.addEventListener("input", () => {
  autoAltura();
  actualizarRedactor();
});

texto.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    mandar();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && ocupada) {
    e.preventDefault();
    detener();
  }
  // Ctrl+K: conversacion nueva, como el boton (que esta apagado con un turno en marcha).
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!nueva.disabled) nueva.click();
  }
  // Ctrl+,: Configuracion, como en Claude y en tantos programas.
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === ",") {
    e.preventDefault();
    abrirAjustes();
  }
});

/** Otra conversacion, en la carpeta de ahora: el boton de arriba y Ctrl+K. */
function empezarNueva(): void {
  llamar("/api/nueva").then(
    () => {
      hiloActual = null;
      cerrarLateral();
      texto.focus();
    },
    (error: Error) => nota(error.message),
  );
}

nueva.addEventListener("click", empezarNueva);

/**
 * El boton del lateral hace dos cosas segun el ancho: en la ventana ancha
 * pliega y despliega el lateral, como en Claude (`data-plegado`), y en la
 * estrecha abre y cierra el cajon por encima (`data-lateral`). Son dos estados
 * aparte para que plegarlo en ancho no lo deje escondido al estrechar, ni el
 * cajon abierto al ensanchar. El mismo corte que el `@media` de estilo.css.
 */
const estrecha = matchMedia("(max-width: 820px)");

function lateralAlaVista(): boolean {
  return estrecha.matches ? app.dataset["lateral"] === "abierto" : app.dataset["plegado"] !== "si";
}

function pintarBotonLateral(): void {
  const aLaVista = lateralAlaVista();
  const rotulo = aLaVista ? "Ocultar conversaciones" : "Ver conversaciones";
  abrirLateral.setAttribute("aria-expanded", String(aLaVista));
  abrirLateral.setAttribute("aria-label", rotulo);
  abrirLateral.title = rotulo;
}

/** Cierra el cajon de la ventana estrecha. El lateral plegado de la ancha no lo toca. */
function cerrarLateral(): void {
  app.dataset["lateral"] = "";
  pintarBotonLateral();
}

abrirLateral.addEventListener("click", () => {
  if (estrecha.matches) app.dataset["lateral"] = app.dataset["lateral"] === "abierto" ? "" : "abierto";
  else app.dataset["plegado"] = app.dataset["plegado"] === "si" ? "" : "si";
  pintarBotonLateral();
});

estrecha.addEventListener("change", pintarBotonLateral);
pintarBotonLateral();

app.addEventListener("click", (e) => {
  // En pantalla estrecha, tocar fuera del lateral lo cierra.
  // El menu de una conversacion y su pregunta de eliminar cuentan como del
  // lateral: viven fuera de el (ver index.html).
  if (app.dataset["lateral"] === "abierto" && !clicDentro(e, ".lateral, .boton-lateral, #menu-hilo, #dialogo-eliminar")) {
    cerrarLateral();
  }
});

function nombreDe(ruta: string): string {
  return ruta.split(/[\\/]/).filter(Boolean).at(-1) ?? ruta;
}

/**
 * Barra de desplazamiento corta y fija (~40 px), como en Codex (usuario,
 * 25-12). La nativa se esconde con CSS en `.deslizable > *`; aqui se pinta y
 * arrastra un pulgar flotante y se marcan `data-arriba`/`data-abajo` para el
 * degradado suave de la lista.
 */
function iniciarDeslizador(envoltorio: HTMLElement, contenido: HTMLElement): void {
  const ALTO_PULGAR = 40;
  const carril = document.createElement("div");
  carril.className = "deslizador";
  carril.setAttribute("aria-hidden", "true");
  const pulgar = document.createElement("div");
  pulgar.className = "deslizador-pulgar";
  carril.appendChild(pulgar);
  envoltorio.appendChild(carril);

  let cuadro = 0;
  let altoPulgar = ALTO_PULGAR;
  let recorrido = 0;
  let maxScroll = 0;

  const actualizar = (): void => {
    cuadro = 0;
    const altoCarril = carril.clientHeight;
    maxScroll = contenido.scrollHeight - contenido.clientHeight;
    if (maxScroll <= 1 || altoCarril <= 0) {
      delete envoltorio.dataset["deslizable"];
      delete envoltorio.dataset["arriba"];
      delete envoltorio.dataset["abajo"];
      return;
    }
    envoltorio.dataset["deslizable"] = "si";
    if (contenido.scrollTop > 1) envoltorio.dataset["arriba"] = "si";
    else delete envoltorio.dataset["arriba"];
    if (contenido.scrollTop < maxScroll - 1) envoltorio.dataset["abajo"] = "si";
    else delete envoltorio.dataset["abajo"];

    altoPulgar = Math.min(ALTO_PULGAR, Math.max(20, altoCarril * 0.4));
    recorrido = Math.max(0, altoCarril - altoPulgar);
    const progreso = Math.min(1, Math.max(0, contenido.scrollTop / maxScroll));
    pulgar.style.height = `${altoPulgar}px`;
    pulgar.style.transform = `translateY(${progreso * recorrido}px)`;
  };

  const agendar = (): void => {
    if (cuadro === 0) cuadro = requestAnimationFrame(actualizar);
  };

  let arrastrando: { id: number; yInicio: number; scrollInicio: number } | null = null;

  carril.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || maxScroll <= 1 || recorrido <= 0) return;
    e.preventDefault();
    if (e.target !== pulgar) {
      const rect = carril.getBoundingClientRect();
      const pos = Math.min(recorrido, Math.max(0, e.clientY - rect.top - altoPulgar / 2));
      contenido.scrollTop = (pos / recorrido) * maxScroll;
    }
    arrastrando = { id: e.pointerId, yInicio: e.clientY, scrollInicio: contenido.scrollTop };
    envoltorio.dataset["arrastrando"] = "si";
    carril.setPointerCapture(e.pointerId);
    actualizar();
  });

  carril.addEventListener("pointermove", (e) => {
    if (!arrastrando || e.pointerId !== arrastrando.id || recorrido <= 0) return;
    const actualMax = contenido.scrollHeight - contenido.clientHeight;
    if (actualMax <= 0) return;
    const delta = e.clientY - arrastrando.yInicio;
    contenido.scrollTop = arrastrando.scrollInicio + (delta / recorrido) * actualMax;
    agendar();
  });

  const soltar = (e: PointerEvent): void => {
    if (!arrastrando || e.pointerId !== arrastrando.id) return;
    arrastrando = null;
    delete envoltorio.dataset["arrastrando"];
    if (carril.hasPointerCapture(e.pointerId)) carril.releasePointerCapture(e.pointerId);
  };

  carril.addEventListener("pointerup", soltar);
  carril.addEventListener("pointercancel", soltar);
  contenido.addEventListener("scroll", agendar, { passive: true });

  const observadorTamano = new ResizeObserver(agendar);
  observadorTamano.observe(contenido);
  const observarHijos = (): void => {
    for (const hijo of contenido.children) observadorTamano.observe(hijo);
  };
  observarHijos();

  const observadorDom = new MutationObserver((cambios) => {
    if (cambios.some((c) => c.target === contenido && c.type === "childList")) observarHijos();
    agendar();
  });
  observadorDom.observe(contenido, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["hidden", "open"],
  });

  agendar();
}

for (const envoltorio of document.querySelectorAll<HTMLElement>(".deslizable")) {
  const contenido = envoltorio.firstElementChild;
  if (contenido instanceof HTMLElement) iniciarDeslizador(envoltorio, contenido);
}

ponerEstado("conectando", "Conectando…");
actualizarRedactor();
texto.focus();
void conectar();
