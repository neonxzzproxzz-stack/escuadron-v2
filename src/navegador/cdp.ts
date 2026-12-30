/**
 * Cliente liviano de Chrome DevTools Protocol (CDP) sobre el `WebSocket`
 * nativo de Node (>= 22.13, cero dependencias).
 *
 * Habla JSON-RPC con el punto `/devtools/browser/...` de Chromium y enruta
 * tanto llamadas globales como llamadas acotadas a una pestana (`sessionId`)
 * con cancelacion por `AbortSignal` y limpieza de promesas al cerrar.
 */

export interface OpcionesCdp {
  senal?: AbortSignal;
  plazoMs?: number;
}

export interface OpcionesEsperaEvento extends OpcionesCdp {
  sessionId?: string;
  filtro?: (params: Record<string, unknown>) => boolean;
}

interface Pendiente {
  resolver: (valor: Record<string, unknown>) => void;
  rechazar: (error: Error) => void;
  limpiar: () => void;
}

type ListenerEvento = (params: Record<string, unknown>, sessionId?: string) => void;

const PLAZO_CONEXION_MS = 5_000;
const PLAZO_LLAMADA_MS = 8_000;

/** Error de cancelacion reconocible por el bucle y por `ver_pagina`. */
export class ErrorCdpCancelado extends Error {
  constructor(mensaje = "Interrumpido por el usuario.") {
    super(mensaje);
    this.name = "ErrorCdpCancelado";
  }
}

export class ClienteCdp {
  private siguienteId = 1;
  private readonly pendientes = new Map<number, Pendiente>();
  private readonly listeners = new Map<string, Set<ListenerEvento>>();
  private estaCerrado = false;
  private motivoCierre = "Conexion CDP cerrada.";

  private constructor(private readonly socket: WebSocket) {
    socket.addEventListener("message", (evento) => this.alMensaje(evento.data));
    socket.addEventListener("close", () => this.finalizarTodo("La conexion con el navegador se cerro."));
    socket.addEventListener("error", () => this.finalizarTodo("Error de WebSocket en la conexion con el navegador."));
  }

  /** Abre una conexion WebSocket contra un endpoint CDP (`ws://127.0.0.1:...`). */
  static conectar(wsUrl: string, opciones: OpcionesCdp = {}): Promise<ClienteCdp> {
    const { senal, plazoMs = PLAZO_CONEXION_MS } = opciones;
    if (senal?.aborted) return Promise.reject(new ErrorCdpCancelado());

    return new Promise<ClienteCdp>((resolver, rechazar) => {
      let terminado = false;
      let socket: WebSocket;
      try {
        socket = new WebSocket(wsUrl);
      } catch (error) {
        rechazar(error instanceof Error ? error : new Error(String(error)));
        return;
      }

      const limpiar = (): void => {
        clearTimeout(reloj);
        senal?.removeEventListener("abort", alCortar);
        socket.removeEventListener("open", alAbrir);
        socket.removeEventListener("error", alError);
        socket.removeEventListener("close", alCerrarAntes);
      };

      const cerrarSilencioso = (): void => {
        try {
          socket.close();
        } catch {
          // Nada que cerrar si nunca llego a abrir.
        }
      };

      const alCortar = (): void => {
        if (terminado) return;
        terminado = true;
        limpiar();
        cerrarSilencioso();
        rechazar(new ErrorCdpCancelado());
      };

      const alAbrir = (): void => {
        if (terminado) return;
        terminado = true;
        limpiar();
        resolver(new ClienteCdp(socket));
      };

      const alError = (): void => {
        if (terminado) return;
        terminado = true;
        limpiar();
        cerrarSilencioso();
        rechazar(new Error(`No se pudo conectar al navegador por CDP (${wsUrl}).`));
      };

      const alCerrarAntes = (): void => {
        if (terminado) return;
        terminado = true;
        limpiar();
        rechazar(new Error(`El navegador cerro la conexion CDP antes de abrir (${wsUrl}).`));
      };

      const reloj = setTimeout(() => {
        if (terminado) return;
        terminado = true;
        limpiar();
        cerrarSilencioso();
        rechazar(new Error(`Tiempo agotado (${plazoMs} ms) conectando al navegador por CDP.`));
      }, plazoMs);
      reloj.unref();

      senal?.addEventListener("abort", alCortar, { once: true });
      socket.addEventListener("open", alAbrir, { once: true });
      socket.addEventListener("error", alError, { once: true });
      socket.addEventListener("close", alCerrarAntes, { once: true });
    });
  }

  get cerrado(): boolean {
    return this.estaCerrado || this.socket.readyState >= WebSocket.CLOSING;
  }

  /** Suscribe un oyente a un evento CDP (`Network.loadingFailed`, etc.). Devuelve funcion de baja. */
  on(metodo: string, listener: ListenerEvento): () => void {
    let conjunto = this.listeners.get(metodo);
    if (!conjunto) {
      conjunto = new Set();
      this.listeners.set(metodo, conjunto);
    }
    conjunto.add(listener);
    return () => {
      conjunto?.delete(listener);
      if (conjunto && conjunto.size === 0) this.listeners.delete(metodo);
    };
  }

  /** Envia un comando CDP y espera su respuesta JSON-RPC. */
  enviar<T extends Record<string, unknown> = Record<string, unknown>>(
    metodo: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
    opciones: OpcionesCdp = {},
  ): Promise<T> {
    if (opciones.senal?.aborted) return Promise.reject(new ErrorCdpCancelado());
    if (this.cerrado) return Promise.reject(new Error(this.motivoCierre));

    const id = this.siguienteId++;
    const plazoMs = opciones.plazoMs ?? PLAZO_LLAMADA_MS;

    return new Promise<T>((resolver, rechazar) => {
      const alCortar = (): void => {
        const entrada = this.pendientes.get(id);
        if (!entrada) return;
        this.pendientes.delete(id);
        entrada.limpiar();
        rechazar(new ErrorCdpCancelado());
      };

      const reloj = setTimeout(() => {
        const entrada = this.pendientes.get(id);
        if (!entrada) return;
        this.pendientes.delete(id);
        entrada.limpiar();
        rechazar(new Error(`Tiempo agotado (${plazoMs} ms) esperando respuesta CDP de ${metodo}.`));
      }, plazoMs);
      reloj.unref();

      const limpiar = (): void => {
        clearTimeout(reloj);
        opciones.senal?.removeEventListener("abort", alCortar);
      };

      this.pendientes.set(id, {
        resolver: (valor) => resolver(valor as T),
        rechazar,
        limpiar,
      });
      opciones.senal?.addEventListener("abort", alCortar, { once: true });

      const carga: Record<string, unknown> = { id, method: metodo, params };
      if (sessionId !== undefined) carga["sessionId"] = sessionId;

      try {
        this.socket.send(JSON.stringify(carga));
      } catch (error) {
        this.pendientes.delete(id);
        limpiar();
        rechazar(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /** Espera una sola ocurrencia de un evento CDP con filtro opcional, timeout y `AbortSignal`. */
  esperarEvento(metodo: string, opciones: OpcionesEsperaEvento = {}): Promise<Record<string, unknown>> {
    const { sessionId, filtro, senal, plazoMs = PLAZO_LLAMADA_MS } = opciones;
    if (senal?.aborted) return Promise.reject(new ErrorCdpCancelado());
    if (this.cerrado) return Promise.reject(new Error(this.motivoCierre));

    return new Promise<Record<string, unknown>>((resolver, rechazar) => {
      let terminado = false;
      const limpiar = (): void => {
        clearTimeout(reloj);
        senal?.removeEventListener("abort", alCortar);
        quitarEvento();
        quitarCierre();
      };

      const alCortar = (): void => {
        if (terminado) return;
        terminado = true;
        limpiar();
        rechazar(new ErrorCdpCancelado());
      };

      const reloj = setTimeout(() => {
        if (terminado) return;
        terminado = true;
        limpiar();
        rechazar(new Error(`Tiempo agotado (${plazoMs} ms) esperando evento CDP ${metodo}.`));
      }, plazoMs);
      reloj.unref();

      const quitarEvento = this.on(metodo, (params, sesionEvento) => {
        if (terminado) return;
        if (sessionId !== undefined && sesionEvento !== sessionId) return;
        if (filtro && !filtro(params)) return;
        terminado = true;
        limpiar();
        resolver(params);
      });

      const quitarCierre = this.on("__cerrado__", (params) => {
        if (terminado) return;
        terminado = true;
        limpiar();
        const motivo = typeof params["motivo"] === "string" ? params["motivo"] : this.motivoCierre;
        rechazar(new Error(motivo));
      });

      senal?.addEventListener("abort", alCortar, { once: true });
    });
  }

  /** Cierra el WebSocket y rechaza toda llamada o espera pendiente. */
  cerrar(): void {
    this.finalizarTodo("Conexion CDP cerrada.");
    try {
      if (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING) {
        this.socket.close();
      }
    } catch {
      // Ya cerrado.
    }
  }

  private alMensaje(datos: unknown): void {
    let texto: string;
    if (typeof datos === "string") {
      texto = datos;
    } else if (datos instanceof ArrayBuffer) {
      texto = Buffer.from(datos).toString("utf8");
    } else if (ArrayBuffer.isView(datos)) {
      texto = Buffer.from(datos.buffer, datos.byteOffset, datos.byteLength).toString("utf8");
    } else {
      return;
    }

    let crudo: unknown;
    try {
      crudo = JSON.parse(texto);
    } catch {
      return;
    }
    if (typeof crudo !== "object" || crudo === null || Array.isArray(crudo)) return;
    const msg = crudo as Record<string, unknown>;

    if (typeof msg["id"] === "number") {
      const pendiente = this.pendientes.get(msg["id"]);
      if (!pendiente) return;
      this.pendientes.delete(msg["id"]);
      pendiente.limpiar();
      const err = msg["error"];
      if (typeof err === "object" && err !== null) {
        const obj = err as Record<string, unknown>;
        const detalle = typeof obj["message"] === "string" ? obj["message"] : JSON.stringify(err);
        const codigo = typeof obj["code"] === "number" ? ` (${obj["code"]})` : "";
        pendiente.rechazar(new Error(`Error CDP${codigo}: ${detalle}`));
      } else {
        const res = msg["result"];
        pendiente.resolver(typeof res === "object" && res !== null && !Array.isArray(res) ? (res as Record<string, unknown>) : {});
      }
      return;
    }

    if (typeof msg["method"] === "string") {
      const metodo = msg["method"];
      const paramsCrudos = msg["params"];
      const params =
        typeof paramsCrudos === "object" && paramsCrudos !== null && !Array.isArray(paramsCrudos)
          ? (paramsCrudos as Record<string, unknown>)
          : {};
      const sessionId = typeof msg["sessionId"] === "string" ? msg["sessionId"] : undefined;
      const conjunto = this.listeners.get(metodo);
      if (!conjunto) return;
      for (const listener of [...conjunto]) {
        try {
          listener(params, sessionId);
        } catch {
          // Un oyente que falla no debe romper el despacho de los demas eventos CDP.
        }
      }
    }
  }

  private finalizarTodo(motivo: string): void {
    if (this.estaCerrado) return;
    this.estaCerrado = true;
    this.motivoCierre = motivo;
    for (const [id, pendiente] of this.pendientes) {
      this.pendientes.delete(id);
      pendiente.limpiar();
      pendiente.rechazar(new Error(motivo));
    }
    const cierreListeners = this.listeners.get("__cerrado__");
    if (cierreListeners) {
      for (const listener of [...cierreListeners]) {
        try {
          listener({ motivo });
        } catch {
          // Ignorar errores en notificacion de cierre.
        }
      }
    }
    this.listeners.clear();
  }
}
