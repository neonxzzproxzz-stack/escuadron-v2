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

import type { EventoDeVentana, PasoDelPlan, ResumenDeCambios, Saludo, UsoDelTurno } from "../eventos.js";
import { bloques } from "./marcado.js";
import type { Bloque, Parte } from "./marcado.js";

// ── Lo que hay en la pagina ────────────────────────────────────

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`falta #${id} en index.html`);
  return el as T;
}

const app = $<HTMLDivElement>("app");
const hilo = $<HTMLElement>("hilo");
const columna = $<HTMLDivElement>("columna");
const titulo = $<HTMLHeadingElement>("titulo");
const estado = $<HTMLSpanElement>("estado");
const estadoTexto = $<HTMLSpanElement>("estado-texto");
const chipPlan = $<HTMLSpanElement>("chip-plan");
const avisoConexion = $<HTMLDivElement>("aviso-conexion");
const redactor = $<HTMLFormElement>("redactor");
const texto = $<HTMLTextAreaElement>("texto");
const enviar = $<HTMLButtonElement>("enviar");
const enCola = $<HTMLDivElement>("en-cola");
const nueva = $<HTMLButtonElement>("nueva");
const listaHilos = $<HTMLUListElement>("hilos");
const abrirLateral = $<HTMLButtonElement>("abrir-lateral");
const dondeCarpeta = $<HTMLSpanElement>("donde-carpeta");
const dondeRuta = $<HTMLSpanElement>("donde-ruta");
const dondeModelo = $<HTMLSpanElement>("donde-modelo");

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
const enviados: string[] = [];

interface Turno {
  prosa: { el: HTMLDivElement; texto: string } | null;
  pensando: { el: HTMLDetailsElement; resumen: HTMLElement; cuerpo: HTMLDivElement } | null;
  plan: HTMLDivElement | null;
  herramienta: HTMLDetailsElement | null;
  pregunta: HTMLDivElement | null;
  paso: { n: number; de: number } | null;
  enCurso: string | null;
}

const turnoNuevo = (): Turno => ({
  prosa: null,
  pensando: null,
  plan: null,
  herramienta: null,
  pregunta: null,
  paso: null,
  enCurso: null,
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

function anadir(nodo: HTMLElement): HTMLElement {
  if (!hayMensajes) {
    columna.replaceChildren();
    hayMensajes = true;
  }
  columna.append(nodo);
  return nodo;
}

/**
 * Si la persona esta abajo del todo, se la sigue llevando abajo; si subio a
 * leer, no se la mueve. Se decide por lo que hizo ella (el scroll), no mirando
 * antes de cada cosa que se anade: el plan y la prosa crecen EN SU SITIO, y
 * mirando solo al anadir, la vista se quedaba atras al primer plan largo.
 */
let seguir = true;
hilo.addEventListener("scroll", () => {
  seguir = hilo.scrollHeight - hilo.scrollTop - hilo.clientHeight < 80;
});
new ResizeObserver(() => {
  if (seguir) bajar();
}).observe(columna);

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

function ponerEstado(como: "libre" | "ocupada" | "sin-conexion" | "conectando", frase: string): void {
  app.dataset["estado"] = como;
  estado.dataset["estado"] = como;
  estadoTexto.textContent = frase;
}

function frasePaso(): string {
  const partes = ["Trabajando"];
  if (turno.paso) partes.push(`paso ${turno.paso.n} de ${turno.paso.de}`);
  if (turno.enCurso) partes.push(turno.enCurso);
  return partes.join(" · ");
}

function ponerOcupada(si: boolean): void {
  ocupada = si;
  if (si) ponerEstado("ocupada", frasePaso());
  else ponerEstado("libre", "Listo");
  nueva.disabled = si;
  actualizarRedactor();
}

/** Con un turno en marcha y la caja vacia, el boton para. Con texto, envia (a la cola). */
function actualizarRedactor(): void {
  const hayTexto = texto.value.trim().length > 0;
  const parar = ocupada && !hayTexto;
  redactor.dataset["modo"] = parar ? "parar" : "enviar";
  enviar.disabled = !parar && !hayTexto;
  enviar.setAttribute("aria-label", parar ? "Detener" : "Enviar");
  enviar.title = parar ? "Detener (Esc)" : "Enviar (Enter)";
}

function pintarCola(): void {
  enCola.replaceChildren(...enviados.map((t) => el("span", undefined, `En cola: ${t}`)));
  enCola.hidden = enviados.length === 0;
}

function autoAltura(): void {
  texto.style.height = "auto";
  texto.style.height = `${texto.scrollHeight}px`;
}

// ── Pintar cada evento ─────────────────────────────────────────

function vacio(): void {
  hayMensajes = false;
  const caja = el("div", "vacio");
  const h2 = el("h2");
  const nombre = saludo ? nombreDe(saludo.carpeta) : "esta carpeta";
  h2.append("¿Qué hacemos en ", el("span", undefined, nombre), "?");
  const p = el(
    "p",
    undefined,
    saludo?.soloPlan
      ? "Modo plan: el agente lee y te propone cómo lo haría. No escribe, no borra y no corre nada."
      : "El agente lee, edita y corre programas dentro de esta carpeta, y nada fuera de ella. Antes de borrar algo, te pregunta.",
  );
  const sugerencias = el("div", "sugerencias");
  for (const idea of [
    "Explícame qué hace este proyecto",
    "Corre las pruebas y dime qué falla",
    "Busca fallos en el código",
  ]) {
    const boton = el("button", undefined, idea);
    boton.type = "button";
    boton.addEventListener("click", () => {
      texto.value = idea;
      autoAltura();
      actualizarRedactor();
      texto.focus();
    });
    sugerencias.append(boton);
  }
  caja.append(h2, p, sugerencias);
  columna.replaceChildren(caja);
}

function cerrarPensamiento(): void {
  if (!turno.pensando) return;
  turno.pensando.el.open = false;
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
  if (ocupada) ponerEstado("ocupada", frasePaso());

  if (!turno.plan) {
    const caja = el("div", "plan");
    caja.setAttribute("role", "group");
    caja.setAttribute("aria-label", "Plan");
    const cabeza = el("div", "plan-cabeza");
    cabeza.append(el("span", undefined, "Plan"), el("span", "plan-cuenta"));
    caja.append(cabeza, el("ol"));
    turno.plan = caja;
    anadir(caja);
  }
  const caja = turno.plan;
  caja.querySelector(".plan-cuenta")!.textContent = `${hechos} de ${pasos.length}`;
  const lista = caja.querySelector("ol")!;
  // Se reutilizan las filas que ya estan: asi el tachado se anima al cambiar
  // de estado, en vez de aparecer ya tachado en una fila nueva.
  const filas = [...lista.children] as HTMLLIElement[];
  pasos.forEach((paso, i) => {
    let fila = filas[i];
    if (!fila) {
      fila = el("li", "paso");
      fila.append(el("span", "paso-marca"), el("span", "paso-texto"));
      lista.append(fila);
    }
    fila.dataset["estado"] = paso.estado;
    fila.querySelector(".paso-texto")!.textContent = paso.texto;
    fila.setAttribute("aria-label", `${paso.texto}: ${paso.estado === "hecho" ? "hecho" : paso.estado === "haciendo" ? "en curso" : "pendiente"}`);
  });
  for (const sobra of filas.slice(pasos.length)) sobra.remove();
  // El carril se llena hasta el ultimo paso hecho.
  const ultimoHecho = pasos.map((p) => p.estado).lastIndexOf("hecho");
  const avance = pasos.length > 1 ? Math.max(0, ultimoHecho) / (pasos.length - 1) : ultimoHecho >= 0 ? 1 : 0;
  lista.style.setProperty("--avance", `${Math.round(avance * 100)}%`);
}

function nota(frase: string, signo = "·"): HTMLDivElement {
  const caja = el("div", "nota");
  caja.append(el("span", "nota-signo", signo), el("span", undefined, frase));
  anadir(caja);
  return caja;
}

function lineaDeCierre(datos: {
  tocados?: string[] | undefined;
  cambios?: ResumenDeCambios | undefined;
  uso?: UsoDelTurno | undefined;
  gasto?: string | undefined;
  pasos?: number | undefined;
  punto?: string | undefined;
}): HTMLDivElement {
  const linea = el("div", "cierre-linea");
  if (datos.cambios) linea.append(el("span", undefined, datos.cambios.texto));
  else if (datos.tocados?.length) linea.append(el("span", undefined, `tocados: ${datos.tocados.join(", ")}`));
  if (datos.uso) linea.append(el("span", undefined, datos.uso.texto));
  if (datos.gasto) linea.append(el("span", undefined, datos.gasto));
  if (datos.pasos !== undefined) linea.append(el("span", undefined, `${datos.pasos} pasos`));
  // Sin cambios no hay nada que deshacer, aunque hubiera punto (correr lo crea por si acaso).
  if (datos.punto && datos.cambios?.archivos !== 0) linea.append(botonDeshacer(datos.punto));
  return linea;
}

function botonDeshacer(punto: string): HTMLButtonElement {
  const boton = el("button", undefined, "Copiar orden para deshacer");
  boton.type = "button";
  boton.title = "La orden de la terminal que devuelve la carpeta a como estaba antes de este turno";
  boton.addEventListener("click", () => {
    const orden = `${saludo?.llamada ?? "escuadron"} --deshacer ${punto} --dir "${saludo?.carpeta ?? "."}"`;
    navigator.clipboard.writeText(orden).then(
      () => (boton.textContent = "Orden copiada"),
      () => (boton.textContent = orden),
    );
  });
  return boton;
}

function preguntar(detalle: string): void {
  const caja = el("div", "pregunta");
  caja.setAttribute("role", "alertdialog");
  caja.setAttribute("aria-label", "Pregunta antes de borrar");
  const p = el("p");
  p.append("¿Borrar ", el("code", undefined, detalle), "?");
  const botones = el("div", "pregunta-botones");
  const si = el("button", "boton-peligro", "Borrar");
  const no = el("button", "boton-sobrio", "No borrar");
  si.type = "button";
  no.type = "button";
  const contestar = (valor: boolean): void => {
    si.disabled = true;
    no.disabled = true;
    llamar("/api/permiso", { si: valor }).then(
      () => cerrarPregunta(caja, valor ? "Borrado permitido." : "No se borra."),
      () => {
        si.disabled = false;
        no.disabled = false;
      },
    );
  };
  si.addEventListener("click", () => contestar(true));
  no.addEventListener("click", () => contestar(false));
  botones.append(si, no);
  caja.append(p, botones);
  turno.pregunta = caja;
  anadir(caja);
  // El foco va al boton que no destruye: un Enter distraido no borra nada.
  no.focus();
}

function cerrarPregunta(caja: HTMLDivElement, frase: string): void {
  if (caja.dataset["contestada"] !== undefined) return;
  caja.dataset["contestada"] = "";
  caja.querySelector(".pregunta-botones")?.replaceWith(el("p", undefined, frase));
  if (turno.pregunta === caja) turno.pregunta = null;
}

function cerrarTurno(): void {
  cerrarPensamiento();
  cerrarProsa();
  if (turno.pregunta) cerrarPregunta(turno.pregunta, "Sin contestar: el turno acabó antes.");
  if (turno.herramienta?.dataset["estado"] === "corriendo") turno.herramienta.dataset["estado"] = "falla";
  turno = turnoNuevo();
}

function pintar(evento: EventoDeVentana): void {
  // Como en la terminal: cualquier cosa que no sea seguir pensando cierra el
  // pensamiento, y cualquier cosa que no sea texto cierra el parrafo.
  if (evento.tipo !== "pensando") cerrarPensamiento();
  if (evento.tipo !== "trozo" && evento.tipo !== "textoFin" && evento.tipo !== "pensando") cerrarProsa();

  switch (evento.tipo) {
    case "hola":
      saludo = evento;
      turno = turnoNuevo();
      enviados.length = 0;
      pintarCola();
      titulo.textContent = "Conversación nueva";
      chipPlan.hidden = !evento.soloPlan;
      dondeCarpeta.textContent = nombreDe(evento.carpeta);
      dondeRuta.textContent = evento.carpeta;
      dondeRuta.title = evento.carpeta;
      dondeModelo.textContent = evento.modelo;
      document.title = `${nombreDe(evento.carpeta)} · escuadron`;
      vacio();
      ponerOcupada(evento.ocupada);
      cargarHilos();
      break;
    case "usuario": {
      const i = enviados.indexOf(evento.texto);
      if (i !== -1) {
        enviados.splice(i, 1);
        pintarCola();
      }
      if (!hayMensajes) titulo.textContent = evento.texto.split("\n")[0] ?? "";
      cerrarTurno();
      anadir(el("div", "usuario", evento.texto));
      // Un mensaje nuevo es mirar hacia abajo otra vez.
      seguir = true;
      break;
    }
    case "comando":
      nota(`Usando tu comando /${evento.nombre}`, "/");
      break;
    case "sinComando":
      nota(evento.texto, "!");
      break;
    case "inicio":
      chipPlan.hidden = !evento.soloPlan;
      ponerOcupada(true);
      break;
    case "paso":
      turno.paso = { n: evento.n, de: evento.de };
      if (ocupada) ponerEstado("ocupada", frasePaso());
      break;
    case "plan":
      pintarPlan(evento.pasos);
      break;
    case "pensando": {
      if (!turno.pensando) {
        const caja = el("details", "pensamiento");
        caja.open = true;
        const resumen = el("summary", undefined, "Pensando…");
        const cuerpo = el("div", "pensamiento-texto");
        caja.append(resumen, cuerpo);
        turno.pensando = { el: caja, resumen, cuerpo };
        anadir(caja);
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
      const resumen = el("summary");
      resumen.append(
        el("span", "herramienta-marca"),
        el("span", "herramienta-nombre", evento.nombre),
        el("span", "herramienta-pista", evento.pista),
      );
      resumen.title = evento.pista;
      caja.append(resumen);
      turno.herramienta = caja;
      anadir(caja);
      break;
    }
    case "resultado": {
      const caja = turno.herramienta;
      if (!caja) break; // `eventosRotos` lo impide en el motor; si pasara, no hay donde ponerlo
      caja.dataset["estado"] = evento.fallo ? "falla" : "bien";
      caja.querySelector(".herramienta-marca")!.textContent = evento.fallo ? "✕" : "✓";
      caja.append(el("pre", "herramienta-salida", evento.texto || "(sin salida)"));
      turno.herramienta = null;
      break;
    }
    case "aviso":
      nota(evento.texto, "!");
      break;
    case "punto": {
      const caja = nota(`Punto de retorno guardado · ${evento.punto.slice(0, 12)}`, "↺");
      caja.append(botonDeshacer(evento.punto));
      break;
    }
    case "charla":
      if (evento.uso) {
        const cierre = el("div", "cierre");
        cierre.append(lineaDeCierre({ uso: evento.uso }));
        anadir(cierre);
      }
      break;
    case "fin": {
      const cierre = el("div", "cierre cierre-hecho");
      const cabeza = el("div", "cierre-titulo", "✓ Hecho");
      const resumen = el("div", "prosa");
      pintarMarcado(resumen, evento.resumen);
      cierre.append(cabeza, resumen, lineaDeCierre({ ...evento, pasos: evento.pasosUsados }));
      anadir(cierre);
      break;
    }
    case "error": {
      const cierre = el("div", "cierre cierre-error");
      cierre.append(
        el("div", "cierre-titulo", "✕ No se pudo terminar"),
        el("p", undefined, evento.texto),
        lineaDeCierre({ ...evento, pasos: evento.pasosUsados }),
      );
      anadir(cierre);
      break;
    }
    case "cancelado": {
      const cierre = el("div", "cierre cierre-cortado");
      cierre.append(
        el(
          "div",
          "cierre-titulo",
          `■ Detenido.${evento.pudoTocar ? " Lo hecho hasta el corte sigue en el disco." : ""}`,
        ),
        lineaDeCierre({ ...evento, pasos: evento.pasosUsados }),
      );
      anadir(cierre);
      break;
    }
    case "permiso":
      preguntar(evento.detalle);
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
    default: {
      // Un evento nuevo sin pintar no compila, como en la terminal.
      const sinPintar: never = evento;
      void sinPintar;
    }
  }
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
  ponerEstado("sin-conexion", "Sin conexión");
  avisoConexion.textContent = "Sin conexión con el agente. Reintentando…";
  avisoConexion.hidden = false;
  setTimeout(() => void conectar(), espera);
  espera = Math.min(espera * 2, 5_000);
}

interface HiloListado {
  id: string;
  titulo: string;
  actualizado: string;
  mensajes: number;
}

const FECHA = new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

let cargando: Promise<void> | null = null;
function cargarHilos(): void {
  cargando ??= (async () => {
    try {
      const res = await fetch("/api/hilos", { headers: { "x-escuadron-token": token } });
      if (!res.ok) return;
      pintarHilos((await res.json()) as HiloListado[]);
    } catch {
      // sin lista no pasa nada: se vuelve a pedir al acabar el turno siguiente
    } finally {
      cargando = null;
    }
  })();
}

function pintarHilos(hilos: HiloListado[]): void {
  if (!hilos.length) {
    listaHilos.replaceChildren(el("li", "hilos-vacio", "Aún no hay ninguna. Se guardan solas al acabar cada respuesta."));
    return;
  }
  listaHilos.replaceChildren(
    ...hilos.map((h) => {
      const li = el("li");
      const boton = el("button");
      boton.type = "button";
      boton.append(
        el("span", "hilo-titulo", h.titulo || "(sin título)"),
        el("span", "hilo-fecha", FECHA.format(new Date(h.actualizado))),
      );
      boton.title = h.titulo;
      if (h.id === hiloActual) boton.setAttribute("aria-current", "true");
      boton.addEventListener("click", () => {
        if (h.id === hiloActual) return;
        llamar("/api/retomar", { id: h.id }).then(
          () => {
            hiloActual = h.id;
            cerrarLateral();
          },
          (error: Error) => nota(error.message, "!"),
        );
      });
      li.append(boton);
      return li;
    }),
  );
}

// ── Lo que hace la persona ─────────────────────────────────────

function mandar(): void {
  const mensaje = texto.value.trim();
  if (!mensaje) return;
  texto.value = "";
  autoAltura();
  if (ocupada) {
    enviados.push(mensaje);
    pintarCola();
  }
  actualizarRedactor();
  llamar("/api/mensaje", { texto: mensaje }).catch((error: Error) => {
    const i = enviados.indexOf(mensaje);
    if (i !== -1) enviados.splice(i, 1);
    pintarCola();
    texto.value = mensaje;
    autoAltura();
    actualizarRedactor();
    nota(`No se envió: ${error.message}`, "!");
  });
}

function detener(): void {
  llamar("/api/cortar").catch((error: Error) => nota(`No se pudo detener: ${error.message}`, "!"));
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
});

nueva.addEventListener("click", () => {
  llamar("/api/nueva").then(
    () => {
      hiloActual = null;
      cerrarLateral();
      texto.focus();
    },
    (error: Error) => nota(error.message, "!"),
  );
});

function cerrarLateral(): void {
  app.dataset["lateral"] = "";
  abrirLateral.setAttribute("aria-expanded", "false");
}

abrirLateral.addEventListener("click", () => {
  const abierto = app.dataset["lateral"] === "abierto";
  app.dataset["lateral"] = abierto ? "" : "abierto";
  abrirLateral.setAttribute("aria-expanded", String(!abierto));
});

app.addEventListener("click", (e) => {
  // En pantalla estrecha, tocar fuera del lateral lo cierra.
  if (app.dataset["lateral"] === "abierto" && !(e.target as HTMLElement).closest(".lateral, .boton-lateral")) {
    cerrarLateral();
  }
});

function nombreDe(ruta: string): string {
  return ruta.split(/[\\/]/).filter(Boolean).at(-1) ?? ruta;
}

ponerEstado("conectando", "Conectando…");
actualizarRedactor();
texto.focus();
void conectar();
