/**
 * La ventana, por el lado de la maquina: HTTP en 127.0.0.1.
 *
 * Sirve la ventana (HTML, CSS y JS de una lista fija) y le pasa los eventos de
 * la sesion como NDJSON, una linea por evento, por una respuesta que no se
 * cierra. Lo que la ventana pide --un mensaje, cortar, contestar la pregunta de
 * borrar, otra conversacion, deshacer-- llega por POST.
 *
 * Vale igual para la prueba con Edge en modo app y para Electron: los dos
 * cargan `http://127.0.0.1:<puerto>/` y hablan por aqui. La ventana no sabe en
 * que envoltorio vive, y por eso pasar a Electron no le cambia una linea.
 *
 * **Seguridad.** Detras de `/api/mensaje` hay un agente que escribe en el
 * disco y corre programas. Cualquier pagina abierta en el navegador puede
 * mandar peticiones a 127.0.0.1 (CSRF), y un dominio que resuelva a 127.0.0.1
 * puede hacerse pasar por nuestro origen (DNS rebinding). Por eso:
 *
 * - solo se escucha en 127.0.0.1, en un puerto que elige el sistema;
 * - toda la API exige un token aleatorio en una cabecera. La ventana lo recibe
 *   en el fragmento de la URL (`#`), que no viaja en ninguna peticion;
 * - el `Host` tiene que ser `127.0.0.1:<puerto>`, y un `Origin`, si viene, el
 *   nuestro;
 * - los POST son JSON: con cabecera propia y ese tipo, un navegador pide
 *   permiso antes (preflight), y aqui nunca se le da;
 * - los archivos salen de una lista fija: ninguna parte de la URL llega al
 *   disco, asi que no hay `..` que valga.
 */

import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import type { Pedir } from "./bucle.js";
import type { Encuadre, EstadoDelFondo, EventoDeSesion, EventoDeVentana, Fondo, Saludo, Tema } from "./eventos.js";
import { cabenLosNombres, guardarImagen, leerImagen, TEMAS } from "./recuerdo.js";
import {
  AL_CONVERSAR_DE_SIEMPRE,
  ENCUADRE_DE_SIEMPRE,
  ENCUADRES,
  esEncuadre,
  esOscurecer,
  FONDO_DE_SIEMPRE,
  FONDOS,
  fondoQueSeVe,
  OSCURECER,
  OSCURECER_DE_SIEMPRE,
  revisarImagen,
  TOPE_IMAGEN,
} from "./ventana/aspecto.js";
import type { EspacioListado } from "./ventana/lateral.js";
import {
  carpetaDeHilos,
  carpetasRecientes,
  eliminarHilo,
  hilosDe,
  hilosPorCarpeta,
  leerHilo,
  mismaCarpeta,
  renombrarHilo,
  tituloPuesto,
  TOPE_TITULO,
} from "./hilos.js";
import { repasar } from "./sesion.js";
import type { Sesion } from "./sesion.js";
import { revisarAdjuntos } from "./ventana/adjuntos.js";
import type { Adjunto } from "./ventana/adjuntos.js";

export interface OpcionesDeServidor {
  /** Donde estan `index.html`, `estilo.css` y los `.js` de la ventana. */
  carpetaVentana: string;
  /** La carpeta de trabajo al arrancar, resuelta. Desde la ventana se puede cambiar. */
  carpeta: string;
  /** El modelo al arrancar. Desde la ventana se puede cambiar (ver `modelos`). */
  modelo: string;
  /** El modo al arrancar (`--plan`). Desde la ventana se cambia (`/api/modo`). */
  soloPlan: boolean;
  /** El tema al arrancar, el de la ultima vez. Sin el, el de escuadron. Se cambia en `/api/tema`. */
  tema?: Tema;
  /**
   * El fondo de cada tema al arrancar, el de la ultima vez. Sin el de uno, el de
   * siempre (`FONDO_DE_SIEMPRE`). Se cambia en `/api/fondo` y al subir una imagen.
   */
  fondos?: Partial<Record<Tema, Fondo>>;
  /** Cuanto se oscurece la imagen de fondo al arrancar, uno de `OSCURECER`. Se cambia en `/api/oscurecer`. */
  oscurecer?: number;
  /** Cuanto mas se oscurece al conversar, con los mismos pasos. Se cambia en `/api/al-conversar`. */
  alConversar?: number;
  /** Si la imagen llena la ventana o se ve completa, uno de `ENCUADRES`. Se cambia en `/api/encuadre`. */
  encuadre?: Encuadre;
  /**
   * Donde se guarda la imagen de fondo de la persona (`rutaDeLaImagen`). Sin
   * esto no se puede subir una, y un fondo «imagen» guardado vuelve al de siempre.
   */
  archivoDeImagen?: string;
  /** Como se llama a la CLI en esta maquina (ver `Saludo.llamada`). */
  llamada?: string;
  /**
   * Una sesion nueva, con su conversacion nueva: al arrancar, con "nueva
   * conversacion" y al retomar un hilo. Tiene que preguntar antes de borrar:
   * en la ventana siempre hay alguien delante.
   */
  crearSesion: (alEvento: (evento: EventoDeSesion) => void, modelo: string, carpeta: string) => Sesion;
  /**
   * Abre el selector de carpetas del sistema y devuelve la elegida, o null si
   * se cancela. Depende del envoltorio (hoy PowerShell en Windows; en Electron,
   * su dialogo): sin esto, solo se cambia a una de las recientes.
   */
  elegirCarpeta?: (actual: string) => Promise<string | null>;
  /**
   * Los modelos que se pueden elegir en la ventana; el de ahora se anade si no
   * esta. Sin esto, o sin `pedirPara`, solo esta el de arrancar y no se cambia.
   */
  modelos?: () => Promise<string[]>;
  /** Como se le pide a un modelo de la lista. Solo se llama con uno de ella. */
  pedirPara?: (modelo: string) => Pedir;
  /**
   * Si la cuenta puede usar un modelo, antes de cambiar a el: false es que no,
   * null que no se sabe (y se cambia igual). Ver `puedeUsar` en `modelos.ts`.
   */
  comprobarModelo?: (modelo: string) => Promise<boolean | null>;
  /** Se cambia en las pruebas. Por defecto, 32 bytes aleatorios. */
  token?: string;
  /** 0, o nada, deja elegir al sistema. */
  puerto?: number;
  /** Se cambia en las pruebas. */
  carpetaDeHilos?: string;
  /**
   * Se cerro la ultima ventana y no volvio ninguna en `gracia` ms. Sin esto,
   * cerrar la ventana dejaria el servidor vivo y sin nadie que lo vea.
   */
  alQuedarseSolo?: () => void;
  /** Lo que se espera a que vuelva una ventana: una recarga (F5) cierra y abre. */
  gracia?: number;
  /**
   * Cada `error` y cada `aviso`, con el modelo y la carpeta de AHORA, para
   * guardarlos fuera (la app: `registro.ts` y stderr). Lo demas no: los trozos
   * serian cientos por paso. Sin esto, el texto de un turno que murio vive solo
   * en `registro`, en memoria, y se pierde al cerrar la app [medido, 25-09].
   * Si lanza, se traga: ver `anotar`.
   */
  registrar?: (evento: EventoParaRegistrar, contexto: { modelo: string; carpeta: string }) => void;
  /**
   * El modelo y la carpeta de ahora, al arrancar y cada vez que cambian: la app
   * los guarda para la proxima vez (`recuerdo.ts`). Al arrancar y no al
   * cerrar: la app puede morir sin cerrarse (el 127 del 24-09), y lo de ahora
   * solo cambia por aqui. Si lanza, se traga, como `registrar`.
   */
  alCambiar?: (ahora: { modelo: string; carpeta: string }) => void;
  /** El tema, cuando se elige otro: la app lo guarda (`recordarTema`). Si lanza, se traga. */
  alCambiarTema?: (tema: Tema) => void;
  /**
   * El fondo de cada tema y como va la imagen, cuando cambia algo: la app lo
   * guarda (`recordarFondo`). La imagen ya esta en `archivoDeImagen`. Si lanza, se traga.
   */
  alCambiarFondo?: (fondo: Omit<EstadoDelFondo, "imagen">) => void;
  /**
   * El nombre que la persona le puso a cada carpeta, por su ruta, al arrancar:
   * el de la ultima vez (usuario, 16-11-2026, «Cambiar nombre» del lateral). Se
   * cambia en `/api/nombre-carpeta`; solo se ve en la app.
   */
  nombres?: Record<string, string>;
  /** Todos los nombres, cuando cambia uno: la app los guarda (`recordarNombres`). Si lanza, se traga. */
  alCambiarNombres?: (nombres: Record<string, string>) => void;
  /**
   * Abre la carpeta de trabajo en el explorador de archivos del sistema
   * («Mostrar en la carpeta»). Depende del envoltorio, como `elegirCarpeta`
   * (hoy `explorer.exe`; en Electron, `shell.openPath`): sin esto no se ofrece.
   * Solo se llama con la carpeta de AHORA, nunca con una que mande la ventana.
   */
  mostrarCarpeta?: (carpeta: string) => Promise<void>;
}

/** Lo que va a `registrar`: lo que mata un turno y lo que avisa de que algo va mal. */
export type EventoParaRegistrar = Extract<EventoDeSesion, { tipo: "error" | "aviso" }>;

export interface Servidor {
  puerto: number;
  token: string;
  /** La direccion que hay que abrir, con el token en el fragmento. */
  url: string;
  /** La sesion de ahora. Cambia con "nueva conversacion" y al retomar. */
  sesion(): Sesion;
  /** Corta el turno en marcha, cierra las ventanas conectadas y deja de escuchar. */
  cerrar(): Promise<void>;
}

/** Lo unico que se sirve. La URL elige una entrada, nunca una ruta del disco. */
const ARCHIVOS: Record<string, { archivo: string; tipo: string }> = {
  "/": { archivo: "index.html", tipo: "text/html; charset=utf-8" },
  "/index.html": { archivo: "index.html", tipo: "text/html; charset=utf-8" },
  "/estilo.css": { archivo: "estilo.css", tipo: "text/css; charset=utf-8" },
  "/ventana.js": { archivo: "ventana.js", tipo: "text/javascript; charset=utf-8" },
  "/marcado.js": { archivo: "marcado.js", tipo: "text/javascript; charset=utf-8" },
  "/espera.js": { archivo: "espera.js", tipo: "text/javascript; charset=utf-8" },
  "/adjuntos.js": { archivo: "adjuntos.js", tipo: "text/javascript; charset=utf-8" },
  "/filas.js": { archivo: "filas.js", tipo: "text/javascript; charset=utf-8" },
  "/seguir.js": { archivo: "seguir.js", tipo: "text/javascript; charset=utf-8" },
  "/lateral.js": { archivo: "lateral.js", tipo: "text/javascript; charset=utf-8" },
  "/inicio.js": { archivo: "inicio.js", tipo: "text/javascript; charset=utf-8" },
  "/menus.js": { archivo: "menus.js", tipo: "text/javascript; charset=utf-8" },
  "/aspecto.js": { archivo: "aspecto.js", tipo: "text/javascript; charset=utf-8" },
  "/fondo.webp": { archivo: "fondo.webp", tipo: "image/webp" },
};

/**
 * Nada de fuera y nada en linea: si algun dia se colara HTML del modelo en la
 * pagina, no podria cargar ni ejecutar nada. La ventana nunca mete texto del
 * modelo como HTML (ver `marcado.ts`); esto es el segundo cerrojo.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  // `blob:`, por la imagen de fondo de la persona: llega por `/api/imagen` con
  // la llave (un `url()` del CSS no la manda) y se pinta desde un `blob:`, que
  // solo puede crear un script de esta pagina.
  "img-src 'self' data: blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Un mensaje puede traer un registro pegado entero; 1 MB es de sobra para eso
 * y corta a quien intente llenar la memoria de un equipo de 4 GB.
 */
const TOPE_CUERPO = 1024 * 1024;

/**
 * El de `/api/imagen`: la imagen en base64 (4 caracteres por cada 3 bytes)
 * hasta `TOPE_IMAGEN`, y lo que la rodea. Solo esa ruta: las demas siguen en 1 MB.
 */
const TOPE_CUERPO_IMAGEN = Math.ceil(TOPE_IMAGEN / 3) * 4 + 64 * 1024;

const COMUNES = {
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
};

export async function arrancarServidor(opciones: OpcionesDeServidor): Promise<Servidor> {
  const token = opciones.token ?? randomBytes(32).toString("base64url");
  const hilos = opciones.carpetaDeHilos ?? carpetaDeHilos();
  const gracia = opciones.gracia ?? 15_000;
  let puerto = 0;

  /** Las ventanas conectadas a `/api/eventos`. */
  const ventanas = new Set<ServerResponse>();
  let alguna = false;
  let soledad: NodeJS.Timeout | null = null;

  /** Lo que ha pasado en esta sesion, para quien se conecte tarde o recargue. */
  let registro: EventoDeSesion[] = [];
  let numero = 0;
  let sesion: Sesion;
  /** El de ahora: el turno siguiente es suyo, y las conversaciones nuevas nacen con el. */
  let modelo = opciones.modelo;
  /** Donde trabaja la conversacion de ahora. Cambiarla es empezar otra. */
  let carpeta = opciones.carpeta;
  /** El modo de ahora: el turno siguiente es suyo, y las conversaciones nuevas nacen con el. */
  let soloPlan = opciones.soloPlan;
  /** El aspecto de ahora. Va en la pagina al servirla, y en el saludo. */
  let tema: Tema = opciones.tema ?? "escuadron";
  /**
   * La huella de la imagen de fondo de la persona, o null si no hay o no vale.
   * Se mira al arrancar y cambia al subir otra; `/api/imagen` la lee cada vez.
   */
  let imagen: string | null = null;
  if (opciones.archivoDeImagen) {
    const leida = leerImagen(opciones.archivoDeImagen);
    if (leida && "huella" in leida) imagen = leida.huella;
  }
  /** El de cada tema. Uno guardado que no es de `FONDOS`, o una imagen que no hay, deja el de siempre. */
  const fondos: Record<Tema, Fondo> = { ...FONDO_DE_SIEMPRE };
  for (const deTema of TEMAS) {
    const guardado = FONDOS.find((f) => f === opciones.fondos?.[deTema]);
    if (guardado && (guardado !== "imagen" || imagen)) fondos[deTema] = guardado;
  }
  let oscurecer = esOscurecer(opciones.oscurecer) ? opciones.oscurecer : OSCURECER_DE_SIEMPRE;
  let alConversar = esOscurecer(opciones.alConversar) ? opciones.alConversar : AL_CONVERSAR_DE_SIEMPRE;
  let encuadre = esEncuadre(opciones.encuadre) ? opciones.encuadre : ENCUADRE_DE_SIEMPRE;
  const estadoDelFondo = (): EstadoDelFondo => ({ fondos: { ...fondos }, imagen, oscurecer, alConversar, encuadre });
  /** Las que la persona eligio en el selector del sistema: desde entonces valen. */
  const elegidas = new Set<string>();
  /** El nombre puesto a cada carpeta, por su ruta. Ver `nombreDe`. */
  let nombres = new Map<string, string>(Object.entries(opciones.nombres ?? {}));
  /** Los que la cuenta no puede usar: salen de la lista hasta cerrar la app. */
  const vetados = new Set<string>();

  const saludo = (): Saludo => ({
    tipo: "hola",
    sesion: numero,
    carpeta,
    modelo,
    soloPlan,
    tema,
    fondo: estadoDelFondo(),
    ocupada: sesion.ocupada,
    hilo: sesion.hiloAbierto,
    llamada: opciones.llamada ?? "escuadron",
    ficha: sesion.ficha(),
    nombre: nombreDe(carpeta),
    puedeMostrar: Boolean(opciones.mostrarCarpeta),
  });

  /** El nombre puesto a una carpeta, o null. Por `mismaCarpeta`: en Windows, sin mirar mayusculas. */
  function nombreDe(ruta: string): string | null {
    for (const [clave, nombre] of nombres) if (mismaCarpeta(clave, ruta)) return nombre;
    return null;
  }

  /** Los nombres con el de `ruta` cambiado (null lo quita), sin tocar los de ahora. */
  function conNombre(ruta: string, nombre: string | null): Map<string, string> {
    const nuevos = new Map([...nombres].filter(([clave]) => !mismaCarpeta(clave, ruta)));
    if (nombre !== null) nuevos.set(path.resolve(ruta), nombre);
    return nuevos;
  }

  /**
   * Pone los nombres nuevos, lo dice a todas las ventanas y los guarda. Como el
   * tema: si guardarlos lanza, se traga (la app ya lo dice por stderr, y el
   * cambio ya se hizo).
   */
  function cambiarNombres(nuevos: Map<string, string>, ruta: string): void {
    nombres = nuevos;
    const nombre = nombreDe(ruta);
    for (const ventana of ventanas) enviar(ventana, { tipo: "nombre", carpeta: ruta, nombre });
    try {
      opciones.alCambiarNombres?.(Object.fromEntries(nombres));
    } catch {
      // ver arriba
    }
  }

  const enviar = (res: ServerResponse, evento: EventoDeVentana): void => {
    res.write(`${JSON.stringify(evento)}\n`);
  };

  /**
   * Apunta un evento y se lo manda a las ventanas. Los trozos seguidos del
   * mismo paso se juntan al apuntarlos: repetirle a una ventana que recarga
   * cien eventos de una letra no sirve de nada.
   */
  const anotar = (evento: EventoDeSesion): void => {
    const ultimo = registro.at(-1);
    if (
      (evento.tipo === "trozo" || evento.tipo === "pensando") &&
      ultimo?.tipo === evento.tipo &&
      ultimo.paso === evento.paso
    ) {
      registro[registro.length - 1] = { ...ultimo, texto: ultimo.texto + evento.texto };
    } else {
      registro.push(evento);
    }
    for (const ventana of ventanas) enviar(ventana, evento);
    if (opciones.registrar && (evento.tipo === "error" || evento.tipo === "aviso")) {
      try {
        opciones.registrar(evento, { modelo, carpeta });
      } catch {
        // Un disco lleno o un archivo bloqueado no pueden costar el turno.
        // `anotar` corre dentro del bucle (un `error` sale desde su `catch`) y
        // en los `.catch`/`.then` de `empezar` y del modelo de arranque.
        // [medido, prueba en rojo, 25-09] Sin esto, un `registrar` que lanza
        // deja la sesion sin atender el mensaje siguiente, y el `.catch` de
        // `empezar` acaba en un rechazo sin atender, que en Node, por defecto,
        // tumba el proceso. La ventana ya tiene el evento: se envia antes.
      }
    }
  };

  /**
   * Empieza una conversacion: la de antes deja de atender y las ventanas borran
   * lo pintado. Si `preparar` lanza (retomar un hilo que no vale), no cambia
   * nada: la conversacion de antes sigue siendo la de ahora.
   */
  const empezar = (preparar?: (nueva: Sesion) => EventoDeSesion[]): void => {
    const esta = numero + 1;
    // Lo que diga una sesion vieja (el `listo` de su ultimo turno) ya no es de nadie.
    const nueva = opciones.crearSesion((evento) => {
      if (esta === numero) anotar(evento);
    }, modelo, carpeta);
    // Aqui y no en `crearSesion`: el modo plan es un cerrojo, y no puede
    // depender de que quien fabrica la sesion se acuerde de ponerlo.
    nueva.cambiarModo(soloPlan);
    const repaso = preparar?.(nueva) ?? [];
    const anterior = numero > 0 ? sesion : null;
    numero = esta;
    registro = [];
    sesion = nueva;
    anterior?.cerrarEntrada();
    // Lo que la anterior dejo vivo muere con ella, sea de la carpeta que sea:
    // nadie mas lo ve, y un servidor de A seguia con su puerto cogido tras cambiar
    // a B, hasta cerrar la app (`cajaDe`, en `app.ts`, no cierra ninguna caja). Lo
    // cierra su motor, que sabe que dejo (`Motor.cerrar`): el de escuadron, sus
    // trabajos en segundo plano. La nueva, si es de la MISMA carpeta, ya los mato
    // al nacer (`Conversacion`), y aun no ha corrido nada: reiniciar otra vez no
    // le quita nada suyo. `empezar` solo llega entre turnos (409 con uno en marcha).
    anterior?.conversacion.cerrar();
    for (const ventana of ventanas) enviar(ventana, saludo());
    for (const evento of repaso) anotar(evento);
    // Empezar borra lo pintado: si el de ahora es uno que la cuenta no puede
    // usar, se repite, o el primer mensaje acabaria en el 404 sin explicar.
    if (vetados.has(modelo)) anotar({ tipo: "aviso", texto: avisoDeVetado(modelo) });
    sesion.atender().catch((error: unknown) => {
      if (esta === numero) anotar({ tipo: "error", texto: `La sesion se paro: ${(error as Error).message}` });
    });
  };

  /** Para la proxima vez. Un disco lleno no puede costar un cambio que ya se hizo. */
  const recordarAhora = (): void => {
    try {
      opciones.alCambiar?.({ modelo, carpeta });
    } catch {
      // La app ya lo dice por stderr; aqui solo no se deja subir.
    }
  };

  /** Cambio el fondo de un tema, la imagen o un ajuste suyo: lo pintan todas y se guarda. */
  const cambioElFondo = (): void => {
    const fondo = estadoDelFondo();
    for (const ventana of ventanas) enviar(ventana, { tipo: "fondo", fondo });
    try {
      const { imagen: _imagen, ...ajustes } = fondo;
      opciones.alCambiarFondo?.(ajustes);
    } catch {
      // Como `alCambiarTema`: la app ya lo dice por stderr, y el cambio ya se hizo.
    }
  };

  empezar();
  recordarAhora();

  // El de arrancar tambien se comprueba (usuario, 25-09-2026): si no, un 404
  // salia en el primer mensaje. Sin frenar el arranque: la ventana se abre
  // mientras tanto, y si la persona ya cambio de modelo cuando llega la
  // respuesta, solo se apunta el veto.
  const deArranque = modelo;
  if (opciones.pedirPara && opciones.comprobarModelo) {
    opciones.comprobarModelo(deArranque).then(
      (puede) => {
        if (puede !== false) return;
        vetados.add(deArranque);
        if (modelo === deArranque) anotar({ tipo: "aviso", texto: avisoDeVetado(deArranque) });
      },
      () => {},
    );
  }

  /**
   * La lista que se ofrece, con el de ahora delante. Si el proveedor no la da,
   * queda el de ahora y se dice por que: sin lista se sigue trabajando.
   */
  const listaDeModelos = async (): Promise<{ modelos: string[]; aviso?: string }> => {
    if (!opciones.modelos || !opciones.pedirPara) return { modelos: [modelo] };
    try {
      const ofrecidos = (await opciones.modelos()).filter((m) => !vetados.has(m));
      return { modelos: [...new Set([modelo, ...ofrecidos])] };
    } catch (error) {
      return { modelos: [modelo], aviso: `no se pudo pedir la lista de modelos: ${(error as Error).message}` };
    }
  };

  const servidor = createServer((req, res) => {
    atender(req, res).catch((error: unknown) => {
      if (!res.headersSent) json(res, 500, { motivo: (error as Error).message });
      else res.end();
    });
  });

  async function atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // DNS rebinding: un dominio ajeno que resuelve a 127.0.0.1 llega con SU Host.
    if (req.headers.host !== `127.0.0.1:${puerto}`) return json(res, 403, { motivo: "host ajeno" });
    const origen = req.headers.origin;
    if (origen !== undefined && origen !== `http://127.0.0.1:${puerto}`) {
      return json(res, 403, { motivo: "origen ajeno" });
    }
    const ruta = (req.url ?? "/").split("?")[0] ?? "/";

    if (!ruta.startsWith("/api/")) {
      const entrada = req.method === "GET" ? ARCHIVOS[ruta] : undefined;
      if (!entrada) return texto(res, 404, "no existe");
      let contenido: Buffer;
      try {
        contenido = readFileSync(path.join(opciones.carpetaVentana, entrada.archivo));
      } catch {
        return texto(res, 404, "no existe");
      }
      // El tema va en la pagina y no solo en el saludo: con el saludo, una
      // ventana oscura ensenaba la imagen hasta conectarse. Sale de `TEMAS`
      // (`/api/tema` no deja poner otro), asi que no mete nada en el HTML. El
      // fondo del tema, igual (de `FONDOS`): una imagen propia no ensena la
      // ilustracion mientras llega.
      if (entrada.archivo === "index.html") {
        const atributos = `data-tema="${tema}" data-fondo="${fondoQueSeVe({ fondos, imagen }, tema)}"`;
        contenido = Buffer.from(contenido.toString("utf8").replace(/<html(?=[\s>])/, `<html ${atributos}`));
      }
      res.writeHead(200, { ...COMUNES, "content-type": entrada.tipo, "content-security-policy": CSP });
      res.end(contenido);
      return;
    }

    if (!tokenValido(req.headers["x-escuadron-token"], token)) return json(res, 403, { motivo: "sin token" });

    if (req.method === "GET" && ruta === "/api/eventos") return conectar(req, res);
    if (req.method === "GET" && ruta === "/api/hilos") {
      return json(
        res,
        200,
        hilosDe(carpeta, hilos).map((h) => ({
          id: h.id,
          titulo: h.titulo,
          actualizado: h.actualizado,
          mensajes: h.mensajes,
        })),
      );
    }
    // El lateral: todas las carpetas con conversaciones guardadas, cada una con
    // las suyas, como en Claude Code (usuario, 16-11). La de ahora va aunque no
    // tenga ninguna, con su ruta tal como la tiene el saludo: la ventana la
    // reconoce por ella, sin saber si en esta maquina las mayusculas cuentan.
    if (req.method === "GET" && ruta === "/api/espacios") return json(res, 200, espacios());
    if (req.method === "GET" && ruta === "/api/carpetas") {
      const recientes = carpetasRecientes(hilos);
      // El nombre puesto de cada una, por la ruta tal como va en la lista: la
      // ventana no sabe si en esta maquina las mayusculas cuentan.
      const conNombres = [carpeta, ...recientes].flatMap((r) => {
        const nombre = nombreDe(r);
        return nombre === null ? [] : [[r, nombre] as const];
      });
      return json(res, 200, {
        actual: carpeta,
        recientes,
        puedeElegir: Boolean(opciones.elegirCarpeta),
        nombres: Object.fromEntries(conNombres),
      });
    }
    if (req.method === "GET" && ruta === "/api/modelos") {
      return json(res, 200, { actual: modelo, ...(await listaDeModelos()) });
    }
    // La imagen de fondo de la persona, con la llave como lo demas: es suya. Se
    // lee y se mira cada vez, porque entre medias pudo cambiar en el disco; si
    // ya no esta o no vale, deja de ofrecerse y sus temas vuelven al de siempre.
    if (req.method === "GET" && ruta === "/api/imagen") {
      const leida = opciones.archivoDeImagen ? leerImagen(opciones.archivoDeImagen) : null;
      if (!leida || "motivo" in leida) {
        if (imagen !== null) {
          imagen = null;
          // El de siempre de cada tema que la usaba. El de Espejo es la imagen
          // misma (`FONDO_DE_SIEMPRE`): se ve la ilustracion, y con la siguiente
          // que se suba vuelve a ella, como si no la hubiera tenido nunca.
          for (const deTema of TEMAS) if (fondos[deTema] === "imagen") fondos[deTema] = FONDO_DE_SIEMPRE[deTema];
          cambioElFondo();
        }
        return json(res, 404, { motivo: "no hay imagen de fondo" });
      }
      res.writeHead(200, { ...COMUNES, "content-type": "image/webp", "content-length": leida.bytes.length });
      res.end(leida.bytes);
      return;
    }
    if (req.method !== "POST") return json(res, 404, { motivo: "no existe" });

    const cuerpo = await leerJson(req, ruta === "/api/imagen" ? TOPE_CUERPO_IMAGEN : TOPE_CUERPO);
    if ("estado" in cuerpo) return json(res, cuerpo.estado, { motivo: cuerpo.motivo });
    const datos = cuerpo.datos;

    switch (ruta) {
      case "/api/mensaje": {
        const mensaje = datos["texto"];
        if (typeof mensaje !== "string") return json(res, 400, { motivo: "falta `texto`, y tiene que ser texto" });
        // Los archivos del «+» se revisan otra vez aqui: la ventana ya dijo que
        // no a lo que no vale, pero detras de esta ruta hay un agente, y lo que
        // entra al contexto lleva tope.
        let adjuntos: Adjunto[] = [];
        if (datos["adjuntos"] !== undefined) {
          const revisados = revisarAdjuntos(datos["adjuntos"]);
          if ("motivo" in revisados) return json(res, 400, { motivo: revisados.motivo });
          adjuntos = revisados.adjuntos;
        }
        sesion.mensaje(mensaje, adjuntos);
        return json(res, 202, {});
      }
      case "/api/cortar":
        return json(res, 200, { corte: sesion.cortar() });
      case "/api/permiso": {
        // `"siempre"`: «y no vuelvas a preguntar por estos programas aqui», solo en
        // una linea de `correr` que lo admita (si no, `responder` no la contesta).
        const si = datos["si"];
        if (typeof si !== "boolean" && si !== "siempre") {
          return json(res, 400, { motivo: "falta `si`, y tiene que ser true, false o \"siempre\"" });
        }
        return json(res, 200, { contestada: sesion.responder(si) });
      }
      case "/api/nueva":
        if (sesion.ocupada) return json(res, 409, { motivo: OCUPADA });
        empezar();
        return json(res, 200, { sesion: numero });
      case "/api/retomar": {
        if (sesion.ocupada) return json(res, 409, { motivo: OCUPADA });
        const id = datos["id"];
        if (typeof id !== "string") return json(res, 400, { motivo: "falta `id`" });
        const leido = leerHilo(id, hilos);
        if ("motivo" in leido) return json(res, 400, { motivo: leido.motivo });
        const hilo = leido.hilo;
        // Un hilo es de su carpeta: el modelo se acuerda de lo que leyo alli. El
        // lateral las ensena todas (usuario, 16-11), y abrir una de otra es
        // trabajar en la suya, como elegirla en el menu de la carpeta. La ruta
        // sale del hilo guardado, que ya paso por `leerHilo`, como las recientes
        // de `/api/carpeta`. Una que ya no existe se rechaza ANTES: la caja la crearia.
        const otraCarpeta = !mismaCarpeta(hilo.carpeta, carpeta);
        if (otraCarpeta && !esCarpeta(hilo.carpeta)) {
          return json(res, 400, { motivo: `la carpeta de esa conversacion, ${hilo.carpeta}, ya no existe o no es una carpeta` });
        }
        if (otraCarpeta) carpeta = path.resolve(hilo.carpeta);
        empezar((nueva) => {
          nueva.retomar(hilo);
          return repasar(hilo.estado.mensajes, hilo.estado.puntos, hilo.estado.cambios, hilo.estado.horas);
        });
        if (otraCarpeta) recordarAhora();
        return json(res, 200, { sesion: numero });
      }
      // El menu de los tres puntos de cada conversacion (usuario, 28-09-2026), de
      // cualquier carpeta: el lateral las ensena todas (usuario, 16-11). El id,
      // por la lista blanca de `leerHilo` y `eliminarHilo`.
      case "/api/renombrar": {
        const id = datos["id"];
        const pedido = datos["titulo"];
        if (typeof id !== "string") return json(res, 400, { motivo: "falta `id`" });
        if (typeof pedido !== "string") return json(res, 400, { motivo: "falta `titulo`, y tiene que ser texto" });
        const titulo = tituloPuesto(pedido);
        if (titulo === null) {
          return json(res, 400, { motivo: `el nombre no puede ir vacio, pasar de ${TOPE_TITULO} caracteres ni llevar caracteres de control` });
        }
        const hecho = renombrarHilo(id, titulo, hilos);
        if ("motivo" in hecho) return json(res, 400, hecho);
        // Si es la abierta, su sesion lo guarda entero al acabar cada turno.
        sesion.renombrar(id, titulo);
        return json(res, 200, { titulo });
      }
      case "/api/eliminar": {
        const id = datos["id"];
        if (typeof id !== "string") return json(res, 400, { motivo: "falta `id`" });
        // La abierta se cierra: su sesion la volveria a escribir al acabar el
        // turno siguiente. Y con uno en marcha, ni eso.
        const abierta = sesion.hiloAbierto?.id === id;
        if (abierta && sesion.ocupada) return json(res, 409, { motivo: ELIMINAR_EN_MARCHA });
        const fallo = eliminarHilo(id, hilos);
        if (fallo) return json(res, 400, { motivo: fallo });
        if (abierta) empezar();
        return json(res, 200, {});
      }
      case "/api/modelo": {
        const pedido = datos["modelo"];
        if (typeof pedido !== "string") return json(res, 400, { motivo: "falta `modelo`, y tiene que ser texto" });
        if (!opciones.pedirPara) return json(res, 400, { motivo: "esta ventana no puede cambiar de modelo" });
        if (sesion.ocupada) return json(res, 409, { motivo: EN_MARCHA });
        // Lista blanca: a la ventana llega el texto que sea, y aqui solo pasa
        // lo que el proveedor dijo que tiene.
        const { modelos } = await listaDeModelos();
        if (!modelos.includes(pedido)) return json(res, 400, { motivo: `${pedido} no esta en la lista de modelos` });
        // Antes de cambiar, no en el primer mensaje: ahi salia un 404 en crudo
        // y el modelo se quedaba en la lista. El de ahora no se comprueba.
        if (pedido !== modelo && (await opciones.comprobarModelo?.(pedido)) === false) {
          vetados.add(pedido);
          return json(res, 400, { motivo: `${noPuedeUsar(pedido)} Lo quito de la lista; elige otro.` });
        }
        // Mientras se pedia la lista, o se comprobaba el modelo, pudo empezar un turno.
        if (sesion.ocupada) return json(res, 409, { motivo: EN_MARCHA });
        if (pedido !== modelo) {
          sesion.conversacion.cambiarModelo(pedido, opciones.pedirPara(pedido));
          modelo = pedido;
          for (const ventana of ventanas) enviar(ventana, { tipo: "modelo", modelo });
          recordarAhora();
        }
        return json(res, 200, { modelo });
      }
      case "/api/modo": {
        const plan = datos["plan"];
        if (typeof plan !== "boolean") return json(res, 400, { motivo: "falta `plan`, y tiene que ser true o false" });
        if (sesion.ocupada) return json(res, 409, { motivo: MODO_EN_MARCHA });
        if (plan !== soloPlan) {
          sesion.cambiarModo(plan);
          soloPlan = plan;
          for (const ventana of ventanas) enviar(ventana, { tipo: "modo", soloPlan });
        }
        return json(res, 200, { soloPlan });
      }
      // El aspecto (usuario, 03-11-2026). Tambien con un turno en marcha: no
      // toca la conversacion, como cambiar el tamano de la ventana.
      case "/api/tema": {
        const elegido = TEMAS.find((t) => t === datos["tema"]);
        if (!elegido) return json(res, 400, { motivo: `falta \`tema\`, y tiene que ser uno de: ${TEMAS.join(", ")}` });
        if (elegido !== tema) {
          tema = elegido;
          for (const ventana of ventanas) enviar(ventana, { tipo: "tema", tema });
          try {
            opciones.alCambiarTema?.(tema);
          } catch {
            // Como `alCambiar`: la app ya lo dice por stderr, y el cambio ya se hizo.
          }
        }
        return json(res, 200, { tema });
      }
      // El fondo de un tema (usuario, 15-11-2026), aunque no sea el de ahora:
      // cada tema recuerda el suyo. Tambien con un turno en marcha, como el tema.
      case "/api/fondo": {
        const deTema = TEMAS.find((t) => t === datos["tema"]);
        if (!deTema) return json(res, 400, { motivo: `falta \`tema\`, y tiene que ser uno de: ${TEMAS.join(", ")}` });
        const elegido = FONDOS.find((f) => f === datos["fondo"]);
        if (!elegido) return json(res, 400, { motivo: `falta \`fondo\`, y tiene que ser uno de: ${FONDOS.join(", ")}` });
        if (elegido === "imagen" && !imagen) {
          return json(res, 400, { motivo: "no hay imagen de fondo guardada: elige una antes" });
        }
        if (fondos[deTema] !== elegido) {
          fondos[deTema] = elegido;
          cambioElFondo();
        }
        return json(res, 200, { fondo: estadoDelFondo() });
      }
      case "/api/oscurecer": {
        const pedido = datos["oscurecer"];
        if (!esOscurecer(pedido)) {
          return json(res, 400, { motivo: `falta \`oscurecer\`, y tiene que ser uno de: ${OSCURECER.join(", ")}` });
        }
        if (pedido !== oscurecer) {
          oscurecer = pedido;
          cambioElFondo();
        }
        return json(res, 200, { fondo: estadoDelFondo() });
      }
      // Lo que se oscurece de mas al conversar (usuario, 16-11-2026: «sin que se
      // oscurezca o en modo oscuro»), con los pasos del otro deslizador.
      case "/api/al-conversar": {
        const pedido = datos["alConversar"];
        if (!esOscurecer(pedido)) {
          return json(res, 400, { motivo: `falta \`alConversar\`, y tiene que ser uno de: ${OSCURECER.join(", ")}` });
        }
        if (pedido !== alConversar) {
          alConversar = pedido;
          cambioElFondo();
        }
        return json(res, 200, { fondo: estadoDelFondo() });
      }
      // Llenar la ventana o completa (usuario, 16-11-2026: «como que no completa»).
      case "/api/encuadre": {
        const pedido = datos["encuadre"];
        if (!esEncuadre(pedido)) {
          return json(res, 400, { motivo: `falta \`encuadre\`, y tiene que ser uno de: ${ENCUADRES.join(", ")}` });
        }
        if (pedido !== encuadre) {
          encuadre = pedido;
          cambioElFondo();
        }
        return json(res, 200, { fondo: estadoDelFondo() });
      }
      // La imagen que eligio la persona, ya reducida y en WebP (lo hace la
      // ventana, `aspecto.ts`), en base64: los POST, solo JSON. Sustituye a la
      // que hubiera, y el tema que la manda pasa a usarla.
      case "/api/imagen": {
        if (!opciones.archivoDeImagen) return json(res, 400, { motivo: "esta ventana no puede guardar una imagen de fondo" });
        const deTema = TEMAS.find((t) => t === datos["tema"]);
        if (!deTema) return json(res, 400, { motivo: `falta \`tema\`, y tiene que ser uno de: ${TEMAS.join(", ")}` });
        const codificada = datos["imagen"];
        // `Buffer.from(…, "base64")` se salta lo que no entiende sin decir nada:
        // si al volver a codificar no sale lo mismo, no era base64.
        const bytes = typeof codificada === "string" ? Buffer.from(codificada, "base64") : null;
        if (!bytes || bytes.toString("base64") !== codificada) {
          return json(res, 400, { motivo: "falta `imagen`, y tiene que ser la imagen en base64" });
        }
        const motivo = revisarImagen(bytes);
        if (motivo) return json(res, 400, { motivo });
        try {
          imagen = guardarImagen(bytes, opciones.archivoDeImagen);
        } catch (error) {
          return json(res, 500, { motivo: `no se pudo guardar la imagen: ${(error as Error).message}` });
        }
        fondos[deTema] = "imagen";
        cambioElFondo();
        return json(res, 200, { fondo: estadoDelFondo() });
      }
      // Deshacer desde la ventana (usuario, 25-09-2026): el boton de cada mensaje
      // con punto, y el "Rehacer" con su rescate. Detras hay un `reset --hard`
      // sobre la carpeta de la persona: que el punto sea de esta conversacion lo
      // decide el motor (`Conversacion.volverA`), no lo que mande la ventana.
      case "/api/deshacer":
      case "/api/deshacer-previa": {
        const punto = datos["punto"];
        if (typeof punto !== "string") return json(res, 400, { motivo: "falta `punto`, y tiene que ser texto" });
        if (sesion.ocupada) return json(res, 409, { motivo: DESHACER_EN_MARCHA });
        const hecho = ruta === "/api/deshacer" ? sesion.volverA(punto) : sesion.cambiosAlVolver(punto);
        if ("motivo" in hecho) return json(res, 400, { motivo: hecho.motivo });
        return json(res, 200, hecho);
      }
      case "/api/carpeta": {
        const pedida = datos["ruta"];
        if (typeof pedida !== "string") return json(res, 400, { motivo: "falta `ruta`, y tiene que ser texto" });
        if (sesion.ocupada) return json(res, 409, { motivo: CARPETA_EN_MARCHA });
        // Lista blanca: la de arrancar, las elegidas en el selector y las de
        // los hilos guardados. Una ruta escrita a mano no llega a la caja.
        const conocidas = [opciones.carpeta, ...elegidas, ...carpetasRecientes(hilos)];
        if (!conocidas.some((c) => mismaCarpeta(c, pedida))) {
          return json(res, 400, { motivo: "esa carpeta no es una de las recientes: elige otra con el selector" });
        }
        if (!esCarpeta(pedida)) return json(res, 400, { motivo: `${pedida} ya no existe o no es una carpeta` });
        cambiarDeCarpeta(pedida);
        return json(res, 200, { carpeta });
      }
      case "/api/elegir-carpeta": {
        if (!opciones.elegirCarpeta) return json(res, 400, { motivo: "esta ventana no puede abrir el selector de carpetas" });
        if (sesion.ocupada) return json(res, 409, { motivo: CARPETA_EN_MARCHA });
        const elegida = await opciones.elegirCarpeta(carpeta);
        if (elegida === null) return json(res, 200, { cancelada: true });
        // El selector puede quedarse abierto minutos: mientras, pudo empezar un turno.
        if (sesion.ocupada) return json(res, 409, { motivo: CARPETA_EN_MARCHA });
        if (!esCarpeta(elegida)) return json(res, 400, { motivo: `${elegida} no es una carpeta` });
        elegidas.add(path.resolve(elegida));
        cambiarDeCarpeta(elegida);
        return json(res, 200, { carpeta });
      }
      // El menu de cada carpeta del lateral, como el de DeepSeek (usuario,
      // 16-11-2026). Van sobre la carpeta que mande la ventana (`ruta`), si es
      // una de las que ensena el lateral (`carpetaPedida`); sin ella, la de
      // ahora. Ninguna toca lo que hay en la carpeta.
      case "/api/mostrar-carpeta": {
        if (!opciones.mostrarCarpeta) return json(res, 400, { motivo: "esta ventana no puede abrir el explorador de archivos" });
        const pedida = carpetaPedida(datos["ruta"]);
        if ("motivo" in pedida) return json(res, 400, pedida);
        const { ruta: mostrar } = pedida;
        // El explorador, con una que no existe, abriria otra sin decir nada.
        if (!esCarpeta(mostrar)) return json(res, 400, { motivo: `${mostrar} ya no existe o no es una carpeta` });
        try {
          await opciones.mostrarCarpeta(mostrar);
        } catch (error) {
          return json(res, 500, { motivo: `no se pudo abrir ${mostrar}: ${(error as Error).message}` });
        }
        return json(res, 200, {});
      }
      // Solo como se ve en la app (tambien con un turno en marcha, como el tema):
      // la carpeta del disco no cambia. Vacio, o el mismo de la carpeta, lo quita.
      case "/api/nombre-carpeta": {
        const pedido = datos["nombre"];
        if (typeof pedido !== "string") {
          return json(res, 400, { motivo: "falta `nombre`, y tiene que ser texto (vacio quita el que tenga)" });
        }
        const pedida = carpetaPedida(datos["ruta"]);
        if ("motivo" in pedida) return json(res, 400, pedida);
        const { ruta: renombrada } = pedida;
        const limpio = pedido.replace(/\s+/g, " ").trim();
        let nombre: string | null = null;
        if (limpio && limpio !== path.basename(renombrada)) {
          nombre = tituloPuesto(limpio);
          if (nombre === null) {
            return json(res, 400, { motivo: `el nombre no puede pasar de ${TOPE_TITULO} caracteres ni llevar caracteres de control` });
          }
        }
        if (nombre !== nombreDe(renombrada)) {
          const nuevos = conNombre(renombrada, nombre);
          // Pasado su tope, `recuerdo.json` entero dejaria de leerse (ver `TOPE_NOMBRES`).
          // Solo si crece: con unos de antes que ya no caben, quitar uno tiene que poder.
          const bytes = (de: Map<string, string>): number => Buffer.byteLength(JSON.stringify(Object.fromEntries(de)));
          if (bytes(nuevos) > bytes(nombres) && !cabenLosNombres(Object.fromEntries(nuevos))) {
            return json(res, 400, { motivo: "ya hay demasiadas carpetas con nombre: quitale el suyo a alguna" });
          }
          cambiarNombres(nuevos, renombrada);
        }
        return json(res, 200, { nombre });
      }
      // «Eliminar espacio de trabajo»: lo que escuadron guarda de la carpeta, sus
      // conversaciones y su nombre. La carpeta y sus archivos no se tocan.
      case "/api/eliminar-espacio": {
        // La abierta la volveria a escribir su turno al acabar.
        if (sesion.ocupada) return json(res, 409, { motivo: ESPACIO_EN_MARCHA });
        const pedida = carpetaPedida(datos["ruta"]);
        if ("motivo" in pedida) return json(res, 400, pedida);
        const { ruta: eliminada } = pedida;
        const ids = hilosDe(eliminada, hilos).map((h) => h.id);
        const fallos = ids.map((id) => eliminarHilo(id, hilos)).filter((fallo) => fallo !== null);
        // El nombre antes que la conversacion nueva: su saludo ya sale sin el.
        if (nombreDe(eliminada) !== null) cambiarNombres(conNombre(eliminada, null), eliminada);
        // Como al eliminar la abierta: su sesion la volveria a escribir al acabar el turno siguiente.
        const abierta = sesion.hiloAbierto;
        if (abierta && ids.includes(abierta.id)) empezar();
        if (fallos.length) {
          return json(res, 500, { motivo: `se eliminaron ${ids.length - fallos.length} de ${ids.length}: ${fallos[0]}` });
        }
        return json(res, 200, { eliminadas: ids.length });
      }
      default:
        return json(res, 404, { motivo: "no existe" });
    }
  }

  /**
   * Las carpetas del lateral (usuario, 16-11: todas, como Claude Code): las de
   * los hilos guardados, la de su hilo mas reciente primero, y la de ahora con
   * la ruta de `carpeta`; sin hilos, la primera. Con el nombre que se les puso.
   */
  function espacios(): { actual: string; espacios: EspacioListado[] } {
    const grupos = hilosPorCarpeta(hilos);
    const deAhora = grupos.find((g) => mismaCarpeta(g.carpeta, carpeta));
    if (deAhora) deAhora.carpeta = carpeta;
    else grupos.unshift({ carpeta, hilos: [] });
    return {
      actual: carpeta,
      espacios: grupos.map((g) => ({
        carpeta: g.carpeta,
        nombre: nombreDe(g.carpeta),
        hilos: g.hilos.map((h) => ({ id: h.id, titulo: h.titulo, actualizado: h.actualizado, mensajes: h.mensajes })),
      })),
    };
  }

  /**
   * La carpeta de una opcion del menu de carpeta: la que mande la ventana, solo
   * si es una de las que conoce (la de ahora, la de arrancar, las elegidas en el
   * selector y las de los hilos guardados: lo que ensena el lateral). Lista
   * blanca, como `/api/carpeta`: una ruta escrita a mano no llega al
   * explorador. Sin `ruta`, la de ahora. La de ahora sale con su ruta de ahora.
   */
  function carpetaPedida(pedida: unknown): { ruta: string } | { motivo: string } {
    if (pedida === undefined) return { ruta: carpeta };
    if (typeof pedida !== "string") return { motivo: "`ruta` tiene que ser texto" };
    if (mismaCarpeta(pedida, carpeta)) return { ruta: carpeta };
    const conocidas = [opciones.carpeta, ...elegidas, ...hilosPorCarpeta(hilos).map((g) => g.carpeta)];
    const conocida = conocidas.find((c) => mismaCarpeta(c, pedida));
    if (!conocida) return { motivo: "esa carpeta no es una de las del lateral" };
    return { ruta: path.resolve(conocida) };
  }

  /** Otra carpeta es otra conversacion: un hilo es de su carpeta (ver `hilos.ts`). */
  function cambiarDeCarpeta(nueva: string): void {
    carpeta = path.resolve(nueva);
    empezar();
    recordarAhora();
  }

  function conectar(req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { ...COMUNES, "content-type": "application/x-ndjson; charset=utf-8" });
    enviar(res, saludo());
    for (const evento of registro) enviar(res, evento);
    ventanas.add(res);
    alguna = true;
    if (soledad) {
      clearTimeout(soledad);
      soledad = null;
    }
    req.on("close", () => {
      ventanas.delete(res);
      if (ventanas.size || !alguna || !opciones.alQuedarseSolo) return;
      soledad = setTimeout(() => {
        soledad = null;
        if (!ventanas.size) opciones.alQuedarseSolo?.();
      }, gracia);
    });
  }

  await new Promise<void>((listo, fallo) => {
    servidor.once("error", fallo);
    servidor.listen(opciones.puerto ?? 0, "127.0.0.1", () => {
      servidor.off("error", fallo);
      listo();
    });
  });
  puerto = (servidor.address() as AddressInfo).port;

  return {
    puerto,
    token,
    url: `http://127.0.0.1:${puerto}/#t=${token}`,
    sesion: () => sesion,
    cerrar: async () => {
      if (soledad) clearTimeout(soledad);
      sesion.cortar();
      sesion.cerrarEntrada();
      // Lo que dejo vivo la de ahora, como al empezar otra: cerrar la app no
      // puede dejar un proceso suyo (un servidor en segundo plano, un `claude`).
      sesion.conversacion.cerrar();
      for (const ventana of ventanas) ventana.end();
      ventanas.clear();
      servidor.closeAllConnections();
      await new Promise<void>((listo) => servidor.close(() => listo()));
    },
  };
}

const OCUPADA = "Hay un turno en marcha: detenlo antes de empezar otra conversacion.";
const EN_MARCHA = "Hay un turno en marcha: el modelo se cambia entre turnos.";
const MODO_EN_MARCHA = "Hay un turno en marcha: el modo se cambia entre turnos.";
const CARPETA_EN_MARCHA = "Hay un turno en marcha: detenlo antes de cambiar de carpeta.";
const DESHACER_EN_MARCHA = "Hay un turno en marcha: se deshace entre turnos.";
const ELIMINAR_EN_MARCHA = "Hay un turno en marcha en esta conversacion: detenlo antes de eliminarla.";
const ESPACIO_EN_MARCHA = "Hay un turno en marcha: detenlo antes de eliminar el espacio de trabajo.";
const noPuedeUsar = (modelo: string): string =>
  `tu cuenta no puede usar ${modelo}: el proveedor contesta 404 (no lo tiene para esta cuenta).`;
const avisoDeVetado = (modelo: string): string =>
  `${noPuedeUsar(modelo)} Cada mensaje acabaria en ese error: elige otro en el selector de modelo.`;

/** Existe y es una carpeta. Sin esto, la caja la crearia al arrancar (`mkdirSync`). */
function esCarpeta(ruta: string): boolean {
  try {
    return statSync(ruta).isDirectory();
  } catch {
    return false;
  }
}

/** Comparacion en tiempo constante: el token es lo unico que separa una pagina cualquiera del agente. */
function tokenValido(recibido: string | string[] | undefined, token: string): boolean {
  if (typeof recibido !== "string") return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * El cuerpo de un POST, si es JSON y cabe en `tope`. Se lee entero aunque
 * sobre: cortar a mitad deja al otro lado escribiendo en un socket cerrado, y
 * la respuesta que explica el porque no le llega.
 */
function leerJson(
  req: IncomingMessage,
  tope: number,
): Promise<{ datos: Record<string, unknown> } | { estado: number; motivo: string }> {
  const tipo = String(req.headers["content-type"] ?? "");
  const esJson = /^application\/json\b/i.test(tipo);
  return new Promise((listo) => {
    const trozos: Buffer[] = [];
    let largo = 0;
    req.on("data", (trozo: Buffer) => {
      largo += trozo.length;
      if (largo <= tope) trozos.push(trozo);
    });
    req.on("end", () => {
      if (!esJson) return listo({ estado: 415, motivo: "se espera application/json" });
      if (largo > tope) return listo({ estado: 413, motivo: `el cuerpo pasa de ${tope} bytes` });
      try {
        const datos: unknown = largo ? JSON.parse(Buffer.concat(trozos).toString("utf8")) : {};
        if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
          return listo({ estado: 400, motivo: "se espera un objeto JSON" });
        }
        listo({ datos: datos as Record<string, unknown> });
      } catch {
        listo({ estado: 400, motivo: "el cuerpo no es JSON" });
      }
    });
  });
}

function json(res: ServerResponse, estado: number, cuerpo: unknown): void {
  res.writeHead(estado, { ...COMUNES, "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(cuerpo));
}

function texto(res: ServerResponse, estado: number, cuerpo: string): void {
  res.writeHead(estado, { ...COMUNES, "content-type": "text/plain; charset=utf-8" });
  res.end(cuerpo);
}
