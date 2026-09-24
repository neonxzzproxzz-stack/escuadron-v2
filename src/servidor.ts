/**
 * La ventana, por el lado de la maquina: HTTP en 127.0.0.1.
 *
 * Sirve la ventana (HTML, CSS y JS de una lista fija) y le pasa los eventos de
 * la sesion como NDJSON, una linea por evento, por una respuesta que no se
 * cierra. Lo que la ventana pide --un mensaje, cortar, contestar la pregunta de
 * borrar, otra conversacion-- llega por POST.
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
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";

import type { EventoDeSesion, EventoDeVentana, Saludo } from "./eventos.js";
import { carpetaDeHilos, hilosDe, leerHilo, mismaCarpeta } from "./hilos.js";
import { repasar } from "./sesion.js";
import type { Sesion } from "./sesion.js";

export interface OpcionesDeServidor {
  /** Donde estan `index.html`, `estilo.css` y los `.js` de la ventana. */
  carpetaVentana: string;
  /** La carpeta de trabajo, resuelta. */
  carpeta: string;
  modelo: string;
  soloPlan: boolean;
  /** Como se llama a la CLI en esta maquina (ver `Saludo.llamada`). */
  llamada?: string;
  /**
   * Una sesion nueva, con su conversacion nueva: al arrancar, con "nueva
   * conversacion" y al retomar un hilo. Tiene que preguntar antes de borrar:
   * en la ventana siempre hay alguien delante.
   */
  crearSesion: (alEvento: (evento: EventoDeSesion) => void) => Sesion;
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
}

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
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/**
 * Un mensaje puede traer un registro pegado entero; 1 MB es de sobra para eso
 * y corta a quien intente llenar la memoria de un equipo de 4 GB.
 */
const TOPE_CUERPO = 1024 * 1024;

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

  const saludo = (): Saludo => ({
    tipo: "hola",
    sesion: numero,
    carpeta: opciones.carpeta,
    modelo: opciones.modelo,
    soloPlan: opciones.soloPlan,
    ocupada: sesion.ocupada,
    llamada: opciones.llamada ?? "escuadron",
  });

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
    });
    const repaso = preparar?.(nueva) ?? [];
    const anterior = numero > 0 ? sesion : null;
    numero = esta;
    registro = [];
    sesion = nueva;
    anterior?.cerrarEntrada();
    for (const ventana of ventanas) enviar(ventana, saludo());
    for (const evento of repaso) anotar(evento);
    sesion.atender().catch((error: unknown) => {
      if (esta === numero) anotar({ tipo: "error", texto: `La sesion se paro: ${(error as Error).message}` });
    });
  };

  empezar();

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
        hilosDe(opciones.carpeta, hilos).map((h) => ({
          id: h.id,
          titulo: h.titulo,
          actualizado: h.actualizado,
          mensajes: h.estado.mensajes.length,
        })),
      );
    }
    if (req.method !== "POST") return json(res, 404, { motivo: "no existe" });

    const cuerpo = await leerJson(req);
    if ("estado" in cuerpo) return json(res, cuerpo.estado, { motivo: cuerpo.motivo });
    const datos = cuerpo.datos;

    switch (ruta) {
      case "/api/mensaje": {
        const mensaje = datos["texto"];
        if (typeof mensaje !== "string") return json(res, 400, { motivo: "falta `texto`, y tiene que ser texto" });
        sesion.mensaje(mensaje);
        return json(res, 202, {});
      }
      case "/api/cortar":
        return json(res, 200, { corte: sesion.cortar() });
      case "/api/permiso": {
        const si = datos["si"];
        if (typeof si !== "boolean") return json(res, 400, { motivo: "falta `si`, y tiene que ser true o false" });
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
        // Un hilo es de su carpeta: el modelo se acuerda de lo que leyo alli.
        if (!mismaCarpeta(leido.hilo.carpeta, opciones.carpeta)) {
          return json(res, 400, { motivo: `ese hilo es de ${leido.hilo.carpeta}, no de ${opciones.carpeta}` });
        }
        const hilo = leido.hilo;
        empezar((nueva) => {
          nueva.retomar(hilo);
          return repasar(hilo.estado.mensajes);
        });
        return json(res, 200, { sesion: numero });
      }
      default:
        return json(res, 404, { motivo: "no existe" });
    }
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
      for (const ventana of ventanas) ventana.end();
      ventanas.clear();
      servidor.closeAllConnections();
      await new Promise<void>((listo) => servidor.close(() => listo()));
    },
  };
}

const OCUPADA = "Hay un turno en marcha: detenlo antes de empezar otra conversacion.";

/** Comparacion en tiempo constante: el token es lo unico que separa una pagina cualquiera del agente. */
function tokenValido(recibido: string | string[] | undefined, token: string): boolean {
  if (typeof recibido !== "string") return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * El cuerpo de un POST, si es JSON y cabe. Se lee entero aunque sobre: cortar
 * a mitad deja al otro lado escribiendo en un socket cerrado, y la respuesta
 * que explica el porque no le llega.
 */
function leerJson(
  req: IncomingMessage,
): Promise<{ datos: Record<string, unknown> } | { estado: number; motivo: string }> {
  const tipo = String(req.headers["content-type"] ?? "");
  const esJson = /^application\/json\b/i.test(tipo);
  return new Promise((listo) => {
    const trozos: Buffer[] = [];
    let largo = 0;
    req.on("data", (trozo: Buffer) => {
      largo += trozo.length;
      if (largo <= TOPE_CUERPO) trozos.push(trozo);
    });
    req.on("end", () => {
      if (!esJson) return listo({ estado: 415, motivo: "se espera application/json" });
      if (largo > TOPE_CUERPO) return listo({ estado: 413, motivo: `el cuerpo pasa de ${TOPE_CUERPO} bytes` });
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
