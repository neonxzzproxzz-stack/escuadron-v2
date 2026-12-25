/**
 * El servidor de la ventana: HTTP en 127.0.0.1, sin gastar API.
 *
 * Lo que se sujeta es lo que lo hace seguro de dejar abierto. Detras de
 * `/api/mensaje` hay un agente que escribe en el disco y corre programas: una
 * pagina cualquiera abierta en el navegador puede mandarle peticiones a
 * 127.0.0.1, y un dominio que resuelva a 127.0.0.1 (DNS rebinding) tambien.
 * Por eso cada peticion a la API trae un token que solo conoce la ventana, el
 * `Host` tiene que ser el nuestro y un `Origin` ajeno se rechaza.
 *
 * Y lo que la ventana necesita para pintar: el saludo, lo que ya paso para
 * quien se conecta tarde, y las mismas reglas que la sesion (un mensaje nunca
 * contesta la pregunta de borrar).
 */

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Conversacion } from "../src/bucle.js";
import { Caja } from "../src/caja.js";
import type { Pedir } from "../src/bucle.js";
import { eventosRotos } from "../src/eventos.js";
import type { Encuadre, EstadoDelFondo, Evento, EventoDeSesion } from "../src/eventos.js";
import { guardarHilo } from "../src/hilos.js";
import { mensajeDe } from "../src/marcas.js";
import { arrancarServidor } from "../src/servidor.js";
import type { OpcionesDeServidor, Servidor } from "../src/servidor.js";
import { Puntos } from "../src/puntos.js";
import { cabenLosNombres } from "../src/recuerdo.js";
import type { RedDeSeguridad } from "../src/puntos.js";
import { Sesion } from "../src/sesion.js";
import { TOPE_IMAGEN } from "../src/ventana/aspecto.js";
import { Banco, ModeloDeMentira, PathDePrueba, RedEnMemoria, contesta, llamada } from "./banco.js";

const TOKEN = "token-de-prueba-0123456789";

const esperar = (ms: number) => new Promise((listo) => setTimeout(listo, ms));

/** Vivo y no zombi: donde el PID 1 no recoge a nadie, el matado seguia contando (ver `caja.test.ts`). */
function sigueVivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  if (process.platform !== "linux") return true;
  try {
    return readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1]?.[0] !== "Z";
  } catch {
    return false;
  }
}

let banco: Banco;
let base: string;
let ventana: string;
let hilos: string;
let servidor: Servidor;
let pedir: Pedir;
let modelo: ModeloDeMentira;

beforeEach(() => {
  banco = new Banco();
  base = mkdtempSync(path.join(tmpdir(), "escuadron-servidor-"));
  ventana = path.join(base, "ventana");
  hilos = path.join(base, "hilos");
  mkdirSync(ventana);
  writeFileSync(path.join(ventana, "index.html"), "<!doctype html><title>escuadron</title>");
  writeFileSync(path.join(ventana, "estilo.css"), "body{}");
  writeFileSync(path.join(ventana, "ventana.js"), "export {};");
  // Esta en la carpeta pero no en la lista: no se sirve.
  writeFileSync(path.join(ventana, "secreto.txt"), "SECRETO de la ventana");
  writeFileSync(path.join(base, "fuera.txt"), "SECRETO de fuera");
  modelo = new ModeloDeMentira();
  pedir = (mensajes, contexto) => modelo.pedir(mensajes, contexto);
});

afterEach(async () => {
  await servidor?.cerrar();
  banco.cerrar();
  rmSync(base, { recursive: true, force: true });
});

async function arrancar(extra: Partial<OpcionesDeServidor> = {}): Promise<Servidor> {
  servidor = await arrancarServidor({
    carpetaVentana: ventana,
    carpeta: banco.carpeta,
    modelo: "(de mentira)",
    soloPlan: false,
    token: TOKEN,
    carpetaDeHilos: hilos,
    crearSesion: (alEvento) =>
      new Sesion(new Conversacion(banco.caja, pedir, "(de mentira)"), {
        carpeta: banco.carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: (hilo) => guardarHilo(hilo, hilos),
        // Nunca el de la persona: un «siempre» de una prueba se quedaria alli.
        permisosGuardados: path.join(hilos, "permisos.json"),
      }),
    ...extra,
  });
  return servidor;
}

interface Contestado {
  estado: number;
  cabeceras: IncomingMessage["headers"];
  cuerpo: string;
}

/** Una peticion a mano: `fetch` no deja poner el `Host`, y hay que poder mentir en el. */
function http(
  metodo: string,
  ruta: string,
  { cabeceras = {}, cuerpo }: { cabeceras?: Record<string, string>; cuerpo?: string } = {},
): Promise<Contestado> {
  return new Promise((listo, fallo) => {
    const peticion = request(
      { host: "127.0.0.1", port: servidor.puerto, method: metodo, path: ruta, headers: cabeceras },
      (res) => {
        let texto = "";
        res.setEncoding("utf8");
        res.on("data", (trozo: string) => (texto += trozo));
        res.on("end", () => listo({ estado: res.statusCode ?? 0, cabeceras: res.headers, cuerpo: texto }));
      },
    );
    peticion.on("error", fallo);
    if (cuerpo !== undefined) peticion.write(cuerpo);
    peticion.end();
  });
}

const conToken = (extra: Record<string, string> = {}): Record<string, string> => ({
  "x-escuadron-token": TOKEN,
  "content-type": "application/json",
  ...extra,
});

const api = (ruta: string, cuerpo: unknown = {}): Promise<Contestado> =>
  http("POST", ruta, { cabeceras: conToken(), cuerpo: JSON.stringify(cuerpo) });

/**
 * Escucha `/api/eventos` hasta que `basta` diga que ya, y devuelve lo leido.
 * Con plazo: un evento que no llega tiene que verse como fallo, no colgarse.
 */
interface Escucha {
  eventos: Array<
    | EventoDeSesion
    | {
        tipo: "hola";
        sesion: number;
        carpeta: string;
        modelo: string;
        soloPlan: boolean;
        hilo?: { id: string; titulo: string } | null;
        ficha?: { raiz: string; programas: string[]; aprobados: string[]; deshacer: string | null; prohibe: string[] };
        fondo?: EstadoDelFondo;
        nombre?: string | null;
        puedeMostrar?: boolean;
      }
    | { tipo: "modelo"; modelo: string }
    | { tipo: "modo"; soloPlan: boolean }
    | { tipo: "tema"; tema: string }
    | { tipo: "fondo"; fondo: EstadoDelFondo }
    | { tipo: "nombre"; carpeta: string; nombre: string | null }
  >;
  hasta: (basta: (e: Escucha["eventos"][number]) => boolean, plazo?: number) => Promise<void>;
  cerrar: () => void;
}

function escuchar(): Promise<Escucha> {
  return new Promise((listo, fallo) => {
    const eventos: Escucha["eventos"] = [];
    let avisar: (() => void) | null = null;
    const peticion = request(
      {
        host: "127.0.0.1",
        port: servidor.puerto,
        method: "GET",
        path: "/api/eventos",
        headers: { "x-escuadron-token": TOKEN },
      },
      (res) => {
        if (res.statusCode !== 200) return fallo(new Error(`eventos: ${res.statusCode}`));
        let resto = "";
        res.setEncoding("utf8");
        res.on("data", (trozo: string) => {
          resto += trozo;
          const lineas = resto.split("\n");
          resto = lineas.pop() ?? "";
          for (const linea of lineas) if (linea.trim()) eventos.push(JSON.parse(linea));
          avisar?.();
        });
        listo({
          eventos,
          hasta: (basta, plazo = 10_000) =>
            new Promise((ya, no) => {
              const mirar = (): boolean => {
                if (!eventos.some(basta)) return false;
                clearTimeout(reloj);
                avisar = null;
                ya();
                return true;
              };
              const reloj = setTimeout(
                () => no(new Error(`no llego; llegaron: ${eventos.map((e) => e.tipo).join(", ")}`)),
                plazo,
              );
              avisar = () => void mirar();
              mirar();
            }),
          cerrar: () => peticion.destroy(),
        });
      },
    );
    peticion.on("error", () => {});
    peticion.end();
  });
}

const soloDelMotor = (eventos: Escucha["eventos"]): Evento[] =>
  eventos.filter((e): e is Evento => !["hola", "modelo", "modo", "usuario", "comando", "sinComando", "permiso", "listo", "esperando", "deshecho", "rehecho"].includes(e.tipo));

describe("lo que se sirve", () => {
  it("la ventana, sin token, y con una CSP que no deja correr scripts de fuera", async () => {
    await arrancar();
    const r = await http("GET", "/");

    expect(r.estado).toBe(200);
    expect(r.cabeceras["content-type"]).toMatch(/^text\/html/);
    expect(r.cuerpo).toContain("escuadron");
    const csp = String(r.cabeceras["content-security-policy"]);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    // La imagen de fondo de la persona llega por la API, con la llave, y se pinta
    // desde un `blob:` que solo puede hacer esta pagina. Nada de otro sitio.
    expect(csp).toContain("img-src 'self' data: blob:;");
    expect(csp).not.toMatch(/https?:/);
    expect(r.cabeceras["x-content-type-options"]).toBe("nosniff");
  });

  it("solo lo de la lista: ni lo que hay al lado ni rutas que salen de la carpeta", async () => {
    await arrancar();
    for (const ruta of ["/secreto.txt", "/../fuera.txt", "/%2e%2e/fuera.txt", "/..%2ffuera.txt", "/ventana.js/../secreto.txt"]) {
      const r = await http("GET", ruta);
      expect(r.estado, ruta).toBe(404);
      expect(r.cuerpo, ruta).not.toContain("SECRETO");
    }
    expect((await http("GET", "/ventana.js")).estado).toBe(200);
  });

  it("el fondo de la ventana, como imagen: tambien sale de la lista", async () => {
    writeFileSync(path.join(ventana, "fondo.webp"), Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1"));
    await arrancar();
    const r = await http("GET", "/fondo.webp");

    expect(r.estado).toBe(200);
    expect(r.cabeceras["content-type"]).toBe("image/webp");
    expect(r.cabeceras["x-content-type-options"]).toBe("nosniff");
    expect(r.cuerpo).toContain("WEBP");
  });

  it("cada modulo que importa la ventana esta en la lista: uno que falte la deja en blanco", async () => {
    // En el navegador, un `import` de un archivo que no se sirve es un 404: el
    // modulo no carga y la ventana sale vacia sin decir por que. Se leen los
    // `import` de verdad de `src/ventana/` (los de solo tipos se borran al compilar).
    const carpeta = fileURLToPath(new URL("../src/ventana/", import.meta.url));
    const modulos = new Set<string>();
    for (const archivo of readdirSync(carpeta).filter((a) => a.endsWith(".ts"))) {
      const fuente = readFileSync(path.join(carpeta, archivo), "utf8");
      for (const m of fuente.matchAll(/^import (?!type )[^;]*? from "\.\/([\w-]+\.js)";/gm)) modulos.add(m[1]!);
    }
    expect(modulos.size).toBeGreaterThan(0);
    for (const m of modulos) writeFileSync(path.join(ventana, m), "export {};");
    await arrancar();

    for (const m of modulos) {
      const r = await http("GET", `/${m}`);
      expect(r.estado, m).toBe(200);
      expect(r.cabeceras["content-type"], m).toMatch(/^text\/javascript/);
    }
  });
});

describe("la API solo contesta a la ventana", () => {
  it("sin token, o con uno que no es, no contesta y no llega nada al modelo", async () => {
    await arrancar();
    const sin = await http("POST", "/api/mensaje", {
      cabeceras: { "content-type": "application/json" },
      cuerpo: JSON.stringify({ texto: "borra todo" }),
    });
    const otro = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ "x-escuadron-token": "otro" }),
      cuerpo: JSON.stringify({ texto: "borra todo" }),
    });
    // Un trozo del bueno tampoco: comparar por prefijo dejaria adivinarlo letra a letra.
    const casi = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ "x-escuadron-token": TOKEN.slice(0, -1) }),
      cuerpo: JSON.stringify({ texto: "borra todo" }),
    });
    const vacio = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ "x-escuadron-token": "" }),
      cuerpo: JSON.stringify({ texto: "borra todo" }),
    });
    const eventos = await http("GET", "/api/eventos");

    expect(sin.estado).toBe(403);
    expect(otro.estado).toBe(403);
    expect(casi.estado).toBe(403);
    expect(vacio.estado).toBe(403);
    expect(eventos.estado).toBe(403);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(modelo.llamadas).toBe(0);
  });

  it("con otro Host (DNS rebinding) no contesta aunque traiga el token", async () => {
    await arrancar();
    const r = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ host: `malo.ejemplo:${servidor.puerto}` }),
      cuerpo: JSON.stringify({ texto: "hola" }),
    });
    const pagina = await http("GET", "/", { cabeceras: { host: "malo.ejemplo" } });

    expect(r.estado).toBe(403);
    expect(pagina.estado).toBe(403);
    expect(modelo.llamadas).toBe(0);
  });

  it("con un Origin ajeno no contesta", async () => {
    await arrancar();
    const r = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ origin: "https://malo.ejemplo" }),
      cuerpo: JSON.stringify({ texto: "hola" }),
    });
    expect(r.estado).toBe(403);
    expect(modelo.llamadas).toBe(0);
  });

  it("un POST que no es JSON, o que no es lo que se espera, se rechaza diciendo por que", async () => {
    await arrancar();
    const texto = await http("POST", "/api/mensaje", {
      cabeceras: conToken({ "content-type": "text/plain" }),
      cuerpo: "hola",
    });
    const malo = await api("/api/mensaje", { texto: 42 });
    const roto = await http("POST", "/api/mensaje", { cabeceras: conToken(), cuerpo: "{no es json" });

    expect(texto.estado).toBe(415);
    expect(malo.estado).toBe(400);
    expect(malo.cuerpo).toContain("texto");
    expect(roto.estado).toBe(400);
  });

  it("un cuerpo enorme se corta", async () => {
    await arrancar();
    const r = await api("/api/mensaje", { texto: "x".repeat(2 * 1024 * 1024) });
    expect(r.estado).toBe(413);
  });
});

describe("la conversacion por la ventana", () => {
  it("un mensaje es un turno, y sus eventos llegan detras del saludo, bien ordenados", async () => {
    modelo = new ModeloDeMentira(contesta("Hola, que hacemos?"));
    await arrancar();
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    expect((await api("/api/mensaje", { texto: "hola" })).estado).toBe(202);
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    const [hola] = escucha.eventos;
    expect(hola).toMatchObject({ tipo: "hola", carpeta: banco.carpeta, modelo: "(de mentira)" });
    const tipos = escucha.eventos.map((e) => e.tipo);
    expect(tipos.indexOf("usuario")).toBeLessThan(tipos.indexOf("inicio"));
    expect(tipos).toContain("charla");
    expect(eventosRotos(soloDelMotor(escucha.eventos))).toBe("");
  });

  it("un mensaje con archivos: el modelo ve su contenido, y la ventana, su ficha", async () => {
    modelo = new ModeloDeMentira(contesta("Visto."));
    await arrancar();
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    const adjuntos = [{ nombre: "notas.txt", contenido: "linea uno\r\nlinea dos\r\n" }];
    expect((await api("/api/mensaje", { texto: "resume esto", adjuntos })).estado).toBe(202);
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(escucha.eventos.filter((e) => e.tipo === "usuario")).toEqual([
      { tipo: "usuario", texto: "resume esto", adjuntos: [{ nombre: "notas.txt", lineas: 2 }], cuando: expect.any(String) as unknown },
    ]);
    const visto = (modelo.vistos[0] ?? []).flatMap((m) => (m.role === "user" ? [m.content] : [])).join("\n");
    expect(visto).toContain("resume esto");
    // Normalizado en el servidor: no se fia de que la ventana lo hiciera.
    expect(visto).toContain("linea uno\nlinea dos");
    expect(visto).not.toContain("\r");
  });

  it("unos adjuntos que no valen se rechazan diciendo por que, y no llega nada al modelo", async () => {
    await arrancar();
    const binario = await api("/api/mensaje", { texto: "mira", adjuntos: [{ nombre: "foto.png", contenido: "PNG\u0000\u0001" }] });
    const noLista = await api("/api/mensaje", { texto: "mira", adjuntos: "foto.png" });
    const muchos = await api("/api/mensaje", {
      texto: "mira",
      adjuntos: Array.from({ length: 11 }, (_, i) => ({ nombre: `${i}.txt`, contenido: "x" })),
    });

    expect(binario.estado).toBe(400);
    expect(binario.cuerpo).toContain("no es texto");
    expect(noLista.estado).toBe(400);
    expect(muchos.estado).toBe(400);
    await new Promise((listo) => setTimeout(listo, 50));
    expect(modelo.llamadas).toBe(0);
  });

  it("quien se conecta tarde recibe lo que ya paso", async () => {
    modelo = new ModeloDeMentira(contesta("", [llamada("listar")]), contesta("Hay poca cosa."));
    await arrancar();
    const primera = await escuchar();
    await api("/api/mensaje", { texto: "que hay aqui?" });
    await primera.hasta((e) => e.tipo === "listo");
    primera.cerrar();

    const tarde = await escuchar();
    await tarde.hasta((e) => e.tipo === "listo");
    tarde.cerrar();

    expect(tarde.eventos[0]?.tipo).toBe("hola");
    // Con la hora en que se escribio: el «Hace 26 minutos» no cambia por conectarse tarde.
    expect(tarde.eventos).toContainEqual({ tipo: "usuario", texto: "que hay aqui?", cuando: expect.any(String) as unknown });
    expect(tarde.eventos.some((e) => e.tipo === "resultado" && e.nombre === "listar")).toBe(true);
    // Los trozos se juntan al guardarlos: repetir cien eventos de una letra no sirve de nada.
    const trozos = tarde.eventos.filter((e) => e.tipo === "trozo");
    expect(trozos.length).toBeLessThanOrEqual(1);
  });

  it("la pregunta de borrar se contesta con /api/permiso; un mensaje no la contesta", async () => {
    writeFileSync(path.join(banco.carpeta, "basura.txt"), "x");
    modelo = new ModeloDeMentira(
      contesta("", [llamada("borrar", { ruta: "basura.txt" })]),
      contesta("", [llamada("terminar", { resumen: "No lo borre." })]),
      contesta("vale"),
    );
    await arrancar();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "borra basura.txt" });
    await escucha.hasta((e) => e.tipo === "permiso");
    await api("/api/mensaje", { texto: "s" });
    const sin = await api("/api/permiso", { si: false });
    await escucha.hasta((e) => e.tipo === "fin");
    const otra = await api("/api/permiso", { si: true });
    await escucha.hasta((e) => e.tipo === "usuario" && e.texto === "s");
    escucha.cerrar();

    expect(JSON.parse(sin.cuerpo)).toEqual({ contestada: true });
    expect(JSON.parse(otra.cuerpo)).toEqual({ contestada: false });
    expect(existsSync(path.join(banco.carpeta, "basura.txt"))).toBe(true);
  });

  it("la pregunta de fuera llega con su ruta real y su carpeta, y «siempre» vale hasta otra conversacion", async () => {
    // [usuario, 02-11] «Si, y no volver a preguntar por esta carpeta», como Claude Code:
    // dura la conversacion. `/api/nueva` empieza otra, que vuelve a preguntar.
    const fuera = realpathSync.native(base);
    const escribe = (nombre: string) => contesta("", [llamada("escribir_archivo", { ruta: path.join(fuera, nombre), contenido: "x" })]);
    modelo = new ModeloDeMentira(
      escribe("uno.md"),
      escribe("dos.md"),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
      escribe("tres.md"),
      contesta("", [llamada("terminar", { resumen: "Listo." })]),
    );
    await arrancar();
    let escucha = await escuchar();
    await api("/api/mensaje", { texto: "escribe en la carpeta de al lado" });
    await escucha.hasta((e) => e.tipo === "permiso");
    const pregunta = escucha.eventos.find((e) => e.tipo === "permiso");
    const siempre = await api("/api/permiso", { si: "siempre" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(pregunta).toMatchObject({
      fuera: {
        herramienta: "escribir_archivo",
        rutas: [{ ruta: path.join(fuera, "uno.md"), acceso: "escribir" }],
        carpetas: [fuera],
        guardable: true,
      },
    });
    expect(JSON.parse(siempre.cuerpo)).toEqual({ contestada: true });
    expect(escucha.eventos.filter((e) => e.tipo === "permiso")).toHaveLength(1);
    expect(existsSync(path.join(fuera, "dos.md"))).toBe(true);

    await api("/api/nueva", {});
    escucha = await escuchar();
    await api("/api/mensaje", { texto: "y otro" });
    await escucha.hasta((e) => e.tipo === "permiso");
    await api("/api/permiso", { si: false });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();
    expect(existsSync(path.join(fuera, "tres.md"))).toBe(false);
  });

  it("la pregunta de correr admite «siempre» por /api/permiso, y nada que no sea si, no o eso", async () => {
    const ruta = new PathDePrueba();
    try {
      ruta.poner("docker", "require('fs').appendFileSync('corridos.txt', 'docker\\n');");
      modelo = new ModeloDeMentira(
        contesta("", [llamada("correr", { comando: "docker ps" })]),
        contesta("", [llamada("terminar", { resumen: "Listo." })]),
      );
      await arrancar();
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "corre docker" });
      await escucha.hasta((e) => e.tipo === "permiso");
      const pregunta = escucha.eventos.find((e) => e.tipo === "permiso");
      const raro = await api("/api/permiso", { si: "quizas" });
      const siempre = await api("/api/permiso", { si: "siempre" });
      // Si no la contesto, que el turno no se quede colgado de ella.
      if (siempre.estado !== 200) await api("/api/permiso", { si: false });
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();

      expect(pregunta).toMatchObject({ detalle: "docker ps", correr: { programas: ["docker"], guardable: true } });
      expect(raro.estado).toBe(400);
      expect(JSON.parse(siempre.cuerpo)).toEqual({ contestada: true });
      expect(readFileSync(path.join(banco.carpeta, "corridos.txt"), "utf8")).toBe("docker\n");
      expect(JSON.parse(readFileSync(path.join(hilos, "permisos.json"), "utf8"))).toMatchObject({
        carpetas: { [banco.carpeta]: ["docker"] },
      });
    } finally {
      ruta.quitar();
    }
  });

  it("cortar corta el turno en marcha, y sin turno lo dice", async () => {
    pedir = (_m, { senal }) =>
      new Promise((_listo, fallo) => senal?.addEventListener("abort", () => fallo(new Error("cortado")), { once: true }));
    await arrancar();
    expect(JSON.parse((await api("/api/cortar")).cuerpo)).toEqual({ corte: "nada" });
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "piensa" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const r = await api("/api/cortar");
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(JSON.parse(r.cuerpo)).toEqual({ corte: "cortado" });
    expect(escucha.eventos.some((e) => e.tipo === "cancelado")).toBe(true);
  });

  it("no se empieza otra conversacion con un turno en marcha; sin turno, si, y la ventana se entera", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await arrancar();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const ocupada = await api("/api/nueva");
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    const libre = await api("/api/nueva");
    await escucha.hasta((e) => e.tipo === "hola" && e.sesion === 2);
    escucha.cerrar();

    expect(ocupada.estado).toBe(409);
    expect(ocupada.cuerpo).toContain("detenlo");
    expect(libre.estado).toBe(200);
  });

  /**
   * El motor de cada conversacion (`Motor`, `src/motor.ts`) responde de lo que
   * dejo vivo: el bucle de escuadron, sus trabajos en segundo plano; el de Claude
   * Code (plan del 16-11), su proceso `claude`. Por eso el servidor cierra el
   * motor al dejar la conversacion, y no solo la caja.
   */
  describe("el motor de la conversacion se cierra al dejarla", () => {
    let cerrados: number[];
    const contandoCierres = async (): Promise<void> => {
      cerrados = [];
      let creadas = 0;
      await arrancar({
        crearSesion: (alEvento) => {
          const esta = ++creadas;
          const conversacion = new Conversacion(banco.caja, pedir, "(de mentira)");
          const cerrar = conversacion.cerrar?.bind(conversacion);
          conversacion.cerrar = () => {
            cerrados.push(esta);
            cerrar?.();
          };
          return new Sesion(conversacion, {
            carpeta: banco.carpeta,
            base: { maxPasos: 8 },
            preguntar: true,
            alEvento,
            guardar: (hilo) => guardarHilo(hilo, hilos),
            permisosGuardados: path.join(hilos, "permisos.json"),
          });
        },
      });
    };

    it("empezar otra conversacion cierra el motor de la anterior, y solo ese", async () => {
      await contandoCierres();
      const escucha = await escuchar();
      const nueva = await api("/api/nueva");
      await escucha.hasta((e) => e.tipo === "hola" && e.sesion === 2);
      escucha.cerrar();

      expect(nueva.estado).toBe(200);
      expect(cerrados).toEqual([1]);
    });

    it("cerrar el servidor cierra el motor de la de ahora", async () => {
      await contandoCierres();
      await servidor.cerrar();

      expect(cerrados).toEqual([1]);
    });
  });
});

describe("los hilos desde la ventana", () => {
  it("se listan los de esta carpeta, y retomar uno repinta lo que se dijo", async () => {
    modelo = new ModeloDeMentira(contesta("", [llamada("listar")]), contesta("Dos archivos."), contesta("Te llamas Ana."));
    await arrancar();
    const primera = await escuchar();
    await api("/api/mensaje", { texto: "me llamo Ana, que hay aqui?" });
    await primera.hasta((e) => e.tipo === "listo");
    primera.cerrar();
    await api("/api/nueva");

    const lista = JSON.parse((await http("GET", "/api/hilos", { cabeceras: conToken() })).cuerpo) as Array<{
      id: string;
      titulo: string;
    }>;
    expect(lista).toHaveLength(1);
    expect(lista[0]!.titulo).toBe("me llamo Ana, que hay aqui?");

    expect((await api("/api/retomar", { id: lista[0]!.id })).estado).toBe(200);
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    await api("/api/mensaje", { texto: "como me llamo?" });
    await escucha.hasta((e) => e.tipo === "charla");
    escucha.cerrar();

    // Lo de antes, repintado: el mensaje sin el encuadre del bucle, la herramienta y su resultado.
    // Y con la hora que guardo el hilo (`horas`): reabierto, sigue diciendo cuanto hace.
    expect(escucha.eventos).toContainEqual({ tipo: "usuario", texto: "me llamo Ana, que hay aqui?", cuando: expect.any(String) as unknown });
    expect(escucha.eventos.some((e) => e.tipo === "herramienta" && e.nombre === "listar")).toBe(true);
    expect(eventosRotos(soloDelMotor(escucha.eventos))).toBe("");
    // Y el modelo lo recuerda: es la misma conversacion.
    expect(JSON.stringify(modelo.vistos.at(-1))).toContain("me llamo Ana");
  });

  it("retomar uno repinta cada escritura con su cambio: el «+N −M» no se pierde al cerrar", async () => {
    modelo = new ModeloDeMentira(
      contesta("", [llamada("escribir_archivo", { ruta: "n.txt", contenido: "a\nb\n" })]),
      contesta("", [llamada("terminar", { resumen: "Creado." })]),
    );
    await arrancar();
    const primera = await escuchar();
    await api("/api/mensaje", { texto: "crea n.txt" });
    await primera.hasta((e) => e.tipo === "listo");
    primera.cerrar();
    await api("/api/nueva");

    const lista = JSON.parse((await http("GET", "/api/hilos", { cabeceras: conToken() })).cuerpo) as Array<{ id: string }>;
    expect((await api("/api/retomar", { id: lista[0]!.id })).estado).toBe(200);
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    const repintado = escucha.eventos.find((e) => e.tipo === "resultado" && e.nombre === "escribir_archivo");
    expect(repintado).toMatchObject({ cambio: { creado: true, anadidas: 2, quitadas: 0 } });
  });

  it("un id que no es un id no se retoma, ni uno cuya carpeta ya no existe; y se dice por que", async () => {
    await arrancar();
    const raro = await api("/api/retomar", { id: "../../fuera" });
    guardarHilo(
      {
        version: 1,
        id: "20260923-101010-abcd",
        carpeta: path.join(base, "otra"),
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
        titulo: "de otra",
        estado: { mensajes: [mensajeDe({ de: "persona", texto: "hola" }), { role: "assistant", content: "hola" }], corte: null },
      },
      hilos,
    );
    const otra = await api("/api/retomar", { id: "20260923-101010-abcd" });

    expect(raro.estado).toBe(400);
    expect(raro.cuerpo).toContain("no es un id");
    // `otra` no se creo: abrir su conversacion seria trabajar en una carpeta que no hay.
    expect(otra.estado).toBe(400);
    expect(otra.cuerpo).toContain("otra");
    expect(otra.cuerpo).toContain("ya no existe");
    expect(existsSync(path.join(base, "otra"))).toBe(false);
  });
});

// El menu de los tres puntos de cada conversacion (usuario, 28-09-2026): solo
// cambiar el nombre y eliminar, lo menos costoso.
describe("cambiar el nombre y eliminar una conversacion desde la ventana", () => {
  type Listado = Array<{ id: string; titulo: string }>;
  const listar = async (): Promise<Listado> =>
    JSON.parse((await http("GET", "/api/hilos", { cabeceras: conToken() })).cuerpo) as Listado;

  /** Una conversacion nueva con un turno acabado: queda guardada y es la de ahora. */
  async function unaConversacion(texto: string): Promise<string> {
    await api("/api/nueva");
    const escucha = await escuchar();
    await api("/api/mensaje", { texto });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();
    return (await listar()).find((h) => h.titulo === texto)!.id;
  }

  /** Otro turno en la conversacion de ahora, y a esperar su `listo` (el anterior ya esta en lo repetido). */
  async function otroTurno(texto: string): Promise<void> {
    const escucha = await escuchar();
    const antes = escucha.eventos.filter((e) => e.tipo === "listo").length;
    await api("/api/mensaje", { texto });
    await escucha.hasta(() => escucha.eventos.filter((e) => e.tipo === "listo").length > antes);
    escucha.cerrar();
  }

  it("cambiar el nombre: la lista lo dice, y el turno siguiente de esa conversacion no lo pisa", async () => {
    modelo = new ModeloDeMentira(contesta("uno"), contesta("dos"));
    await arrancar();
    const id = await unaConversacion("arregla el carrito");

    const r = await api("/api/renombrar", { id, titulo: "  Carrito \n  roto " });
    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toEqual({ titulo: "Carrito roto" });
    expect((await listar()).find((h) => h.id === id)?.titulo).toBe("Carrito roto");

    // La sesion guarda el hilo entero al acabar cada turno: sin saber el nombre
    // nuevo, volvia a escribir el de antes encima.
    await otroTurno("y ahora que?");
    expect((await listar()).find((h) => h.id === id)?.titulo).toBe("Carrito roto");
  });

  it("un nombre vacio, largo o con caracteres de control no vale, ni un id raro; una de otra carpeta, si", async () => {
    modelo = new ModeloDeMentira(contesta("uno"));
    await arrancar();
    const id = await unaConversacion("arregla el carrito");
    guardarHilo(
      {
        version: 1,
        id: "20260923-101010-abcd",
        carpeta: path.join(base, "otra"),
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
        titulo: "de otra",
        estado: { mensajes: [mensajeDe({ de: "persona", texto: "hola" }), { role: "assistant", content: "hola" }], corte: null },
      },
      hilos,
    );

    for (const titulo of ["", "   \n ", "x".repeat(101), "carrito\u0000", "carrito \u202e roto", 7]) {
      const r = await api("/api/renombrar", { id, titulo });
      expect(r.estado, JSON.stringify(titulo)).toBe(400);
    }
    expect((await api("/api/renombrar", { id: "../../fuera", titulo: "x" })).estado).toBe(400);
    // El lateral ensena las de todas las carpetas (usuario, 16-11).
    const otra = await api("/api/renombrar", { id: "20260923-101010-abcd", titulo: "mia" });
    expect(otra.estado).toBe(200);

    expect((await listar()).find((h) => h.id === id)?.titulo).toBe("arregla el carrito");
    expect(JSON.parse(readFileSync(path.join(hilos, "20260923-101010-abcd.json"), "utf8")).titulo).toBe("mia");
  });

  it("eliminar una que no es la de ahora: sale de la lista y del disco, y la de ahora sigue", async () => {
    modelo = new ModeloDeMentira(contesta("uno"), contesta("dos"));
    await arrancar();
    const vieja = await unaConversacion("la vieja");
    const actual = await unaConversacion("la de ahora");
    const antes = servidor.sesion();

    const r = await api("/api/eliminar", { id: vieja });

    expect(r.estado).toBe(200);
    expect((await listar()).map((h) => h.id)).toEqual([actual]);
    expect(existsSync(path.join(hilos, `${vieja}.json`))).toBe(false);
    expect(servidor.sesion()).toBe(antes);
  });

  it("eliminar la de ahora empieza otra, y su turno siguiente no la resucita", async () => {
    modelo = new ModeloDeMentira(contesta("uno"), contesta("otra cosa"));
    await arrancar();
    const id = await unaConversacion("la de ahora");
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    const sesion = (escucha.eventos[0] as { sesion: number }).sesion;

    expect((await api("/api/eliminar", { id })).estado).toBe(200);
    await escucha.hasta((e) => e.tipo === "hola" && e.sesion === sesion + 1);
    escucha.cerrar();
    await otroTurno("otra cosa");

    expect((await listar()).map((h) => h.titulo)).toEqual(["otra cosa"]);
    expect(existsSync(path.join(hilos, `${id}.json`))).toBe(false);
  });

  it("eliminar la retomada, antes de escribirle nada, tambien empieza otra", async () => {
    modelo = new ModeloDeMentira(contesta("uno"), contesta("nueva"));
    await arrancar();
    const id = await unaConversacion("la retomada");
    await api("/api/nueva");
    expect((await api("/api/retomar", { id })).estado).toBe(200);

    expect((await api("/api/eliminar", { id })).estado).toBe(200);
    await otroTurno("nueva");

    expect((await listar()).map((h) => h.titulo)).toEqual(["nueva"]);
    expect(existsSync(path.join(hilos, `${id}.json`))).toBe(false);
  });

  it("con un turno en marcha, la de ahora no se elimina (409) y sigue en el disco", async () => {
    let colgar = false;
    let soltar: () => void = () => {};
    pedir = (mensajes, contexto) =>
      colgar ? new Promise((listo) => (soltar = () => listo(contesta("ya")))) : modelo.pedir(mensajes, contexto);
    modelo = new ModeloDeMentira(contesta("uno"));
    await arrancar();
    const id = await unaConversacion("la de ahora");
    colgar = true;
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "sigue" });
    await escucha.hasta((e) => e.tipo === "inicio");

    const r = await api("/api/eliminar", { id });
    soltar();
    escucha.cerrar();

    expect(r.estado).toBe(409);
    expect(r.cuerpo).toContain("detenlo");
    expect(existsSync(path.join(hilos, `${id}.json`))).toBe(true);
  });

  it("un id raro no se elimina, y no se toca nada; una de otra carpeta, si", async () => {
    await arrancar();
    writeFileSync(path.join(base, "fuera.json"), "{}");
    guardarHilo(
      {
        version: 1,
        id: "20260923-101010-abcd",
        carpeta: path.join(base, "otra"),
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
        titulo: "de otra",
        estado: { mensajes: [mensajeDe({ de: "persona", texto: "hola" }), { role: "assistant", content: "hola" }], corte: null },
      },
      hilos,
    );

    const antes = servidor.sesion();
    expect((await api("/api/eliminar", { id: "../fuera" })).estado).toBe(400);
    expect((await api("/api/eliminar", {})).estado).toBe(400);
    expect(existsSync(path.join(base, "fuera.json"))).toBe(true);
    // El lateral ensena las de todas las carpetas (usuario, 16-11); la de ahora sigue.
    expect((await api("/api/eliminar", { id: "20260923-101010-abcd" })).estado).toBe(200);
    expect(existsSync(path.join(hilos, "20260923-101010-abcd.json"))).toBe(false);
    expect(servidor.sesion()).toBe(antes);
  });

  it("el saludo dice que conversacion esta abierta y con que nombre: ninguna en una nueva", async () => {
    modelo = new ModeloDeMentira(contesta("uno"));
    await arrancar();
    const id = await unaConversacion("arregla el carrito");
    await api("/api/renombrar", { id, titulo: "Carrito" });
    await api("/api/nueva");
    await api("/api/retomar", { id });

    const retomada = await escuchar();
    await retomada.hasta((e) => e.tipo === "hola");
    retomada.cerrar();
    await api("/api/nueva");
    const nueva = await escuchar();
    await nueva.hasta((e) => e.tipo === "hola");
    nueva.cerrar();

    expect(retomada.eventos[0]).toMatchObject({ tipo: "hola", hilo: { id, titulo: "Carrito" } });
    expect(nueva.eventos[0]).toMatchObject({ tipo: "hola", hilo: null });
  });
});

describe("elegir el modelo desde la ventana", () => {
  /**
   * Un modelo de mentira por nombre, y un servidor que sabe listarlos y dar el
   * `pedir` de cada uno: lo mismo que hace `app.ts` con el proveedor de verdad.
   */
  let pedidos: Record<string, ModeloDeMentira>;
  let pedidosPara: string[];

  const conModelos = (): Partial<OpcionesDeServidor> => ({
    modelo: "a",
    modelos: async () => ["a", "b"],
    pedirPara: (m) => {
      pedidosPara.push(m);
      const falso = pedidos[m];
      if (!falso) throw new Error(`sin modelo de mentira para ${m}`);
      return falso.pedir;
    },
    crearSesion: (alEvento, m) =>
      new Sesion(new Conversacion(banco.caja, pedidos[m]!.pedir, m), {
        carpeta: banco.carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: (hilo) => guardarHilo(hilo, hilos),
      }),
  });

  beforeEach(() => {
    pedidos = { a: new ModeloDeMentira(contesta("soy a")), b: new ModeloDeMentira(contesta("soy b"), contesta("otra vez b")) };
    pedidosPara = [];
  });

  it("se listan con el de ahora, y sin token no", async () => {
    await arrancar(conModelos());
    const lista = await http("GET", "/api/modelos", { cabeceras: conToken() });
    const sin = await http("GET", "/api/modelos");

    expect(lista.estado).toBe(200);
    expect(JSON.parse(lista.cuerpo)).toEqual({ actual: "a", modelos: ["a", "b"] });
    expect(sin.estado).toBe(403);
  });

  it("elegir uno de la lista: el turno siguiente es suyo, las ventanas se enteran y el saludo lo dice", async () => {
    await arrancar(conModelos());
    const escucha = await escuchar();
    const r = await api("/api/modelo", { modelo: "b" });
    await escucha.hasta((e) => e.tipo === "modelo" && e.modelo === "b");
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();
    const otra = await escuchar();
    await otra.hasta((e) => e.tipo === "hola");
    otra.cerrar();

    expect(r.estado).toBe(200);
    expect(pedidos["a"]!.llamadas).toBe(0);
    expect(pedidos["b"]!.llamadas).toBe(1);
    expect(otra.eventos[0]).toMatchObject({ tipo: "hola", modelo: "b" });
  });

  it("una conversacion nueva nace con el elegido", async () => {
    await arrancar(conModelos());
    await api("/api/modelo", { modelo: "b" });
    await api("/api/nueva");
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(pedidos["a"]!.llamadas).toBe(0);
    expect(pedidos["b"]!.llamadas).toBe(1);
  });

  it("lo que no esta en la lista no se elige, y no llega a pedir nada", async () => {
    await arrancar(conModelos());
    const raro = await api("/api/modelo", { modelo: "c" });
    const sinTexto = await api("/api/modelo", { modelo: 7 });

    expect(raro.estado).toBe(400);
    expect(raro.cuerpo).toContain("no esta en la lista");
    expect(sinTexto.estado).toBe(400);
    expect(pedidosPara).toEqual([]);
  });

  it("sin lista de modelos solo esta el de arrancar, y no se cambia", async () => {
    await arrancar();
    const lista = await http("GET", "/api/modelos", { cabeceras: conToken() });
    const cambio = await api("/api/modelo", { modelo: "otro" });

    expect(JSON.parse(lista.cuerpo)).toEqual({ actual: "(de mentira)", modelos: ["(de mentira)"] });
    expect(cambio.estado).toBe(400);
  });

  it("con un turno en marcha no se cambia", async () => {
    let soltar: () => void = () => {};
    const lento: Pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await arrancar({
      ...conModelos(),
      crearSesion: (alEvento, m) =>
        new Sesion(new Conversacion(banco.caja, lento, m), {
          carpeta: banco.carpeta,
          base: { maxPasos: 8 },
          preguntar: true,
          alEvento,
          guardar: (hilo) => guardarHilo(hilo, hilos),
        }),
    });
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const ocupada = await api("/api/modelo", { modelo: "b" });
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(ocupada.estado).toBe(409);
    expect(ocupada.cuerpo).toContain("entre turnos");
    expect(pedidosPara).toEqual([]);
  });
});

describe("elegir la carpeta desde la ventana", () => {
  let otra: string;
  let creadas: string[];

  /** Una sesion que apunta en que carpeta nacio: la ventana no ve la caja, el servidor si. */
  const conCarpetas = (elegir?: OpcionesDeServidor["elegirCarpeta"]): Partial<OpcionesDeServidor> => ({
    ...(elegir ? { elegirCarpeta: elegir } : {}),
    crearSesion: (alEvento, m, carpeta) => {
      creadas.push(carpeta);
      return new Sesion(new Conversacion(banco.caja, pedir, m), {
        carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: (hilo) => guardarHilo(hilo, hilos),
      });
    },
  });

  const hiloDe = (carpeta: string, id: string): void =>
    guardarHilo(
      {
        version: 1,
        id,
        carpeta,
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
        titulo: `en ${path.basename(carpeta)}`,
        estado: { mensajes: [mensajeDe({ de: "persona", texto: "hola" }), { role: "assistant", content: "hola" }], corte: null },
      },
      hilos,
    );

  beforeEach(() => {
    otra = path.join(base, "otra");
    mkdirSync(otra);
    creadas = [];
  });

  it("se ve la de ahora, las recientes de los hilos y si se puede elegir otra", async () => {
    hiloDe(otra, "20260923-101010-abcd");
    await arrancar(conCarpetas(async () => null));
    const r = JSON.parse((await http("GET", "/api/carpetas", { cabeceras: conToken() })).cuerpo) as {
      actual: string;
      recientes: string[];
      puedeElegir: boolean;
    };

    expect(r.actual).toBe(banco.carpeta);
    expect(r.recientes).toContain(otra);
    expect(r.puedeElegir).toBe(true);
  });

  it("cambiar a una reciente empieza una conversacion alli: el saludo lo dice y los hilos son los suyos", async () => {
    hiloDe(otra, "20260923-101010-abcd");
    await arrancar(conCarpetas());
    const escucha = await escuchar();
    const r = await api("/api/carpeta", { ruta: otra });
    await escucha.hasta((e) => e.tipo === "hola" && e.carpeta === otra);
    escucha.cerrar();
    const lista = JSON.parse((await http("GET", "/api/hilos", { cabeceras: conToken() })).cuerpo) as Array<{ id: string }>;

    expect(r.estado).toBe(200);
    expect(creadas.at(-1)).toBe(otra);
    expect(lista.map((h) => h.id)).toEqual(["20260923-101010-abcd"]);
  });

  it("una carpeta que no es reciente ni elegida no se acepta, y una reciente que ya no existe tampoco", async () => {
    const desaparecida = path.join(base, "borrada");
    hiloDe(desaparecida, "20260923-101010-abcd");
    await arrancar(conCarpetas());
    const ajena = await api("/api/carpeta", { ruta: base });
    const borrada = await api("/api/carpeta", { ruta: desaparecida });

    expect(ajena.estado).toBe(400);
    expect(borrada.estado).toBe(400);
    expect(creadas).toHaveLength(1); // solo la del arranque
    expect(existsSync(desaparecida)).toBe(false); // y nadie la creo al intentarlo
  });

  it("con el selector del sistema: la elegida se usa, y cancelar no cambia nada", async () => {
    let respuesta: string | null = null;
    await arrancar(conCarpetas(async () => respuesta));
    const cancelada = await api("/api/elegir-carpeta");
    respuesta = otra;
    const elegida = await api("/api/elegir-carpeta");
    const r = JSON.parse((await http("GET", "/api/carpetas", { cabeceras: conToken() })).cuerpo) as { actual: string };
    // Una vez elegida, se puede volver a ella sin abrir el selector (no tiene hilos: no es por reciente).
    const vuelta = await api("/api/carpeta", { ruta: banco.carpeta });
    const otraVez = await api("/api/carpeta", { ruta: otra });

    expect(cancelada.estado).toBe(200);
    expect(JSON.parse(cancelada.cuerpo)).toEqual({ cancelada: true });
    expect(elegida.estado).toBe(200);
    expect(r.actual).toBe(otra);
    expect(vuelta.estado).toBe(200);
    expect(otraVez.estado).toBe(200);
    expect(creadas).toEqual([banco.carpeta, otra, banco.carpeta, otra]);
  });

  it("sin selector del sistema no se puede elegir otra", async () => {
    await arrancar(conCarpetas());
    const r = await api("/api/elegir-carpeta");
    const carpetas = JSON.parse((await http("GET", "/api/carpetas", { cabeceras: conToken() })).cuerpo) as {
      puedeElegir: boolean;
    };

    expect(r.estado).toBe(400);
    expect(carpetas.puedeElegir).toBe(false);
  });

  it("con un turno en marcha ni se cambia ni se abre el selector", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    let abierto = false;
    hiloDe(otra, "20260923-101010-abcd");
    await arrancar(
      conCarpetas(async () => {
        abierto = true;
        return otra;
      }),
    );
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const reciente = await api("/api/carpeta", { ruta: otra });
    const selector = await api("/api/elegir-carpeta");
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(reciente.estado).toBe(409);
    expect(selector.estado).toBe(409);
    expect(abierto).toBe(false);
    expect(creadas).toHaveLength(1);
  });

  it("lo que la conversacion de antes dejo en segundo plano muere al cambiar de carpeta, no solo en la misma", async () => {
    // Una caja por carpeta, como `cajaDe` en `app.ts`: el arnes de arriba usa
    // una sola, y ahi la conversacion nueva ya lo mataba al nacer.
    hiloDe(otra, "20260923-101010-abcd");
    const cajas = new Map([[banco.carpeta, banco.caja], [otra, new Caja(otra)]]);
    await arrancar({
      crearSesion: (alEvento, m, carpeta) =>
        new Sesion(new Conversacion(cajas.get(carpeta)!, pedir, m), { carpeta, base: { maxPasos: 8 }, preguntar: true, alEvento }),
    });
    banco.caja.escribirArchivo("servidor.js", "require('fs').writeFileSync('pid.txt', String(process.pid)); setInterval(() => {}, 1000)");
    expect((await banco.caja.correr("node servidor.js &")).texto).toContain("[1]");
    const archivo = path.join(banco.carpeta, "pid.txt");
    for (let i = 0; i < 100 && !existsSync(archivo); i++) await esperar(100);
    const pid = Number(readFileSync(archivo, "utf8"));
    try {
      expect(sigueVivo(pid)).toBe(true);
      expect((await api("/api/carpeta", { ruta: otra })).estado).toBe(200);
      for (let i = 0; i < 50 && sigueVivo(pid); i++) await esperar(100);
      expect(sigueVivo(pid)).toBe(false);
      // Y la caja de A vuelve sin trabajos: si se vuelve a ella, `jobs` no los ve.
      expect((await banco.caja.correr("jobs")).texto).not.toContain("[1]");
    } finally {
      for (const c of cajas.values()) c.cerrarVision();
      // Lo mata y espera: en Windows, mientras muere tiene tomada la carpeta y el `rmSync` daba EPERM.
      if (sigueVivo(pid)) process.kill(pid);
      for (let i = 0; i < 50 && sigueVivo(pid); i++) await esperar(100);
    }
  }, 30_000);
});

/**
 * [usuario, 16-11-2026] El lateral con todas las carpetas, como Claude Code, y
 * el menu de cada una, como el de DeepSeek («Cambiar nombre», «Mostrar en la
 * carpeta», «Eliminar espacio de trabajo»). Las tres van sobre la carpeta que
 * mande la ventana, si es una de las del lateral; sin ella, la de ahora. Ninguna
 * toca el disco de la persona, salvo abrirla en el explorador.
 */
describe("el espacio de trabajo desde el lateral", () => {
  let otra: string;

  /** Como las de `elegir la carpeta`: el selector lleva a `otra`, y cada sesion nace en la suya. */
  const conSelector = (extra: Partial<OpcionesDeServidor> = {}): Partial<OpcionesDeServidor> => ({
    elegirCarpeta: async () => otra,
    crearSesion: (alEvento, m, carpeta) =>
      new Sesion(new Conversacion(banco.caja, pedir, m), {
        carpeta,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: (hilo) => guardarHilo(hilo, hilos),
      }),
    ...extra,
  });

  const hiloDe = (carpeta: string, id: string, titulo = `en ${path.basename(carpeta)}`): void =>
    guardarHilo(
      {
        version: 1,
        id,
        carpeta,
        creado: new Date().toISOString(),
        actualizado: new Date().toISOString(),
        titulo,
        estado: { mensajes: [mensajeDe({ de: "persona", texto: "hola" }), { role: "assistant", content: "hola" }], corte: null },
      },
      hilos,
    );

  const saludoDeAhora = async (): Promise<Escucha["eventos"][number]> => {
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    escucha.cerrar();
    return escucha.eventos[0]!;
  };

  const listar = async (): Promise<Array<{ id: string; titulo: string }>> =>
    JSON.parse((await http("GET", "/api/hilos", { cabeceras: conToken() })).cuerpo) as Array<{ id: string; titulo: string }>;

  beforeEach(() => {
    otra = path.join(base, "otra");
    mkdirSync(otra);
  });

  describe("todas las carpetas en el lateral (usuario, 16-11: como Claude Code)", () => {
    type Espacios = { actual: string; espacios: Array<{ carpeta: string; nombre: string | null; hilos: Array<{ id: string; titulo: string }> }> };
    const espacios = async (): Promise<Espacios> =>
      JSON.parse((await http("GET", "/api/espacios", { cabeceras: conToken() })).cuerpo) as Espacios;
    /** Un hilo con su hora: el orden de la lista sale de ella. */
    const hiloA = (carpeta: string, id: string, titulo: string, actualizado: string): void =>
      guardarHilo(
        {
          version: 1,
          id,
          carpeta,
          creado: actualizado,
          actualizado,
          titulo,
          estado: { mensajes: [mensajeDe({ de: "persona", texto: titulo }), { role: "assistant", content: "hola" }], corte: null },
        },
        hilos,
      );

    it("cada carpeta con las suyas, la de la mas reciente primero; la de ahora sin ninguna, delante, y con su nombre", async () => {
      const tercera = path.join(base, "tercera");
      hiloA(otra, "20260923-101010-aaaa", "vieja de otra", "2026-09-23T10:10:10.000Z");
      hiloA(tercera, "20260923-111111-bbbb", "de tercera", "2026-09-23T11:11:11.000Z");
      hiloA(otra, "20260923-121212-cccc", "nueva de otra", "2026-09-23T12:12:12.000Z");
      await arrancar(conSelector({ nombres: { [otra]: "La otra" } }));

      const r = await espacios();

      expect(r.actual).toBe(banco.carpeta);
      expect(r.espacios.map((e) => [e.carpeta, e.nombre, e.hilos.map((h) => h.titulo)])).toEqual([
        [banco.carpeta, null, []],
        [otra, "La otra", ["nueva de otra", "vieja de otra"]],
        [tercera, null, ["de tercera"]],
      ]);
    });

    it("la de ahora con conversaciones va en su sitio, con la ruta del saludo, y una vez", async () => {
      hiloA(otra, "20260923-121212-cccc", "de otra", "2026-09-23T12:12:12.000Z");
      // Guardada con otra forma de escribir la misma ruta: la barra del final.
      hiloA(`${banco.carpeta}${path.sep}`, "20260923-101010-aaaa", "de aqui", "2026-09-23T10:10:10.000Z");
      await arrancar(conSelector());

      const r = await espacios();

      expect(r.espacios.map((e) => [e.carpeta, e.hilos.map((h) => h.titulo)])).toEqual([
        [otra, ["de otra"]],
        [banco.carpeta, ["de aqui"]],
      ]);
    });

    it("abrir una de otra carpeta trabaja alli: el saludo y la sesion son de la suya, y se recuerda", async () => {
      hiloA(otra, "20260923-121212-cccc", "de otra", "2026-09-23T12:12:12.000Z");
      const recordadas: string[] = [];
      const creadas: string[] = [];
      const conSuya = conSelector();
      await arrancar({
        ...conSuya,
        crearSesion: (alEvento, m, carpeta) => {
          creadas.push(carpeta);
          return conSuya.crearSesion!(alEvento, m, carpeta);
        },
        alCambiar: ({ carpeta }) => void recordadas.push(carpeta),
      });
      const escucha = await escuchar();

      const r = await api("/api/retomar", { id: "20260923-121212-cccc" });
      await escucha.hasta((e) => e.tipo === "hola" && e.carpeta === otra);
      escucha.cerrar();

      expect(r.estado).toBe(200);
      expect(escucha.eventos.filter((e) => e.tipo === "hola").at(-1)).toMatchObject({
        carpeta: otra,
        hilo: { id: "20260923-121212-cccc", titulo: "de otra" },
      });
      expect(creadas.at(-1)).toBe(otra);
      expect(recordadas.at(-1)).toBe(otra);
      expect((await espacios()).actual).toBe(otra);
    });

    it("con un turno en marcha no se abre una de otra carpeta (409), y no se cambia de carpeta", async () => {
      hiloA(otra, "20260923-121212-cccc", "de otra", "2026-09-23T12:12:12.000Z");
      let soltar: () => void = () => {};
      pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
      await arrancar(conSelector());
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "hola" });
      await escucha.hasta((e) => e.tipo === "inicio");

      const r = await api("/api/retomar", { id: "20260923-121212-cccc" });
      soltar();
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();

      expect(r.estado).toBe(409);
      expect((await espacios()).actual).toBe(banco.carpeta);
    });

    it("sin la llave, nada", async () => {
      await arrancar();
      expect((await http("GET", "/api/espacios")).estado).toBe(403);
    });
  });

  describe("Mostrar en la carpeta", () => {
    it("sin ruta, la de ahora; con la de otra carpeta del lateral, esa; una que no es del lateral, ninguna", async () => {
      const abiertas: string[] = [];
      hiloDe(otra, "20260923-101010-abcd");
      await arrancar(conSelector({ mostrarCarpeta: async (carpeta) => void abiertas.push(carpeta) }));

      const deAhora = await api("/api/mostrar-carpeta");
      const deOtra = await api("/api/mostrar-carpeta", { ruta: otra });
      // Escrita a mano, o la de encima: no es de ninguna conversacion ni se eligio.
      const ajena = await api("/api/mostrar-carpeta", { ruta: base });
      const rara = await api("/api/mostrar-carpeta", { ruta: 7 });

      expect(deAhora.estado).toBe(200);
      expect(deOtra.estado).toBe(200);
      expect(ajena.estado).toBe(400);
      expect(ajena.cuerpo).toContain("no es una de las del lateral");
      expect(rara.estado).toBe(400);
      expect(abiertas).toEqual([banco.carpeta, otra]);
    });

    it("tras cambiar de carpeta, sin ruta, la nueva; y la de antes sigue valiendo por su ruta", async () => {
      const abiertas: string[] = [];
      await arrancar(conSelector({ mostrarCarpeta: async (carpeta) => void abiertas.push(carpeta) }));

      expect((await api("/api/elegir-carpeta")).estado).toBe(200);
      const despues = await api("/api/mostrar-carpeta");
      // La de arrancar, aunque no tenga conversaciones: tambien la ensena el lateral.
      const laDeAntes = await api("/api/mostrar-carpeta", { ruta: banco.carpeta });

      expect(despues.estado).toBe(200);
      expect(laDeAntes.estado).toBe(200);
      expect(abiertas).toEqual([otra, banco.carpeta]);
    });

    it("el saludo dice si se puede; sin quien la abra no se ofrece, y la ruta lo rechaza", async () => {
      await arrancar();
      const sin = await saludoDeAhora();
      const r = await api("/api/mostrar-carpeta");
      await servidor.cerrar();
      await arrancar({ mostrarCarpeta: async () => {} });
      const con = await saludoDeAhora();

      expect(sin).toMatchObject({ tipo: "hola", puedeMostrar: false });
      expect(r.estado).toBe(400);
      expect(con).toMatchObject({ tipo: "hola", puedeMostrar: true });
    });

    it("si la carpeta ya no existe no se abre, y se dice cual", async () => {
      const abiertas: string[] = [];
      await arrancar(conSelector({ mostrarCarpeta: async (carpeta) => void abiertas.push(carpeta) }));
      await api("/api/elegir-carpeta");
      rmSync(otra, { recursive: true });

      const r = await api("/api/mostrar-carpeta");

      expect(r.estado).toBe(400);
      expect(r.cuerpo).toContain("otra");
      expect(abiertas).toEqual([]);
    });

    it("un fallo al abrirla se dice, y el servidor sigue; con un turno en marcha tambien se abre", async () => {
      let fallar = true;
      let soltar: () => void = () => {};
      pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
      await arrancar({
        mostrarCarpeta: async () => {
          if (fallar) throw new Error("explorer.exe no esta");
        },
      });

      const fallida = await api("/api/mostrar-carpeta");
      fallar = false;
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "hola" });
      await escucha.hasta((e) => e.tipo === "inicio");
      const enMarcha = await api("/api/mostrar-carpeta");
      soltar();
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();

      expect(fallida.estado).toBe(500);
      expect(fallida.cuerpo).toContain("explorer.exe no esta");
      expect(enMarcha.estado).toBe(200);
    });

    it("sin la llave, nada", async () => {
      let abierta = false;
      await arrancar({ mostrarCarpeta: async () => void (abierta = true) });
      const r = await http("POST", "/api/mostrar-carpeta", { cabeceras: { "content-type": "application/json" }, cuerpo: "{}" });

      expect(r.estado).toBe(403);
      expect(abierta).toBe(false);
    });
  });

  describe("Cambiar nombre", () => {
    let guardados: Array<Record<string, string>>;

    beforeEach(() => {
      guardados = [];
    });

    const nombrar = (nombre: unknown): Promise<Contestado> => api("/api/nombre-carpeta", { nombre });

    it("todas las ventanas se enteran, el saludo lo trae y se guarda; la carpeta del disco no cambia", async () => {
      await arrancar({ alCambiarNombres: (nombres) => guardados.push(nombres) });
      const escucha = await escuchar();

      const r = await nombrar("  Mi \n agente ");
      await escucha.hasta((e) => e.tipo === "nombre");
      escucha.cerrar();

      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ nombre: "Mi agente" });
      expect(escucha.eventos).toContainEqual({ tipo: "nombre", carpeta: banco.carpeta, nombre: "Mi agente" });
      expect(guardados).toEqual([{ [banco.carpeta]: "Mi agente" }]);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", carpeta: banco.carpeta, nombre: "Mi agente" });
      expect(existsSync(banco.carpeta)).toBe(true);
    });

    it("vacio, o el mismo de la carpeta, lo quita; el mismo otra vez no es un cambio", async () => {
      await arrancar({ alCambiarNombres: (nombres) => guardados.push(nombres) });
      const escucha = await escuchar();

      await nombrar("Mi agente");
      await nombrar("Mi agente");
      const vacio = await nombrar("   ");
      await nombrar("Otro");
      const elDeLaCarpeta = await nombrar(path.basename(banco.carpeta));
      await escucha.hasta(() => escucha.eventos.filter((e) => e.tipo === "nombre").length === 4);
      escucha.cerrar();

      expect(JSON.parse(vacio.cuerpo)).toEqual({ nombre: null });
      expect(JSON.parse(elDeLaCarpeta.cuerpo)).toEqual({ nombre: null });
      expect(guardados).toEqual([{ [banco.carpeta]: "Mi agente" }, {}, { [banco.carpeta]: "Otro" }, {}]);
      expect(escucha.eventos.filter((e) => e.tipo === "nombre")).toEqual([
        { tipo: "nombre", carpeta: banco.carpeta, nombre: "Mi agente" },
        { tipo: "nombre", carpeta: banco.carpeta, nombre: null },
        { tipo: "nombre", carpeta: banco.carpeta, nombre: "Otro" },
        { tipo: "nombre", carpeta: banco.carpeta, nombre: null },
      ]);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", nombre: null });
    });

    it("lo que no vale no se pone ni se guarda: largo, con caracteres de control o de direccion, o sin texto", async () => {
      await arrancar({ alCambiarNombres: (nombres) => guardados.push(nombres) });
      for (const nombre of ["x".repeat(101), "mi\u0000agente", "al ‮ reves", 7, null, undefined]) {
        const r = await nombrar(nombre);
        expect(r.estado, JSON.stringify(nombre)).toBe(400);
      }

      expect(guardados).toEqual([]);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", nombre: null });
    });

    it("es de su carpeta: arranca con los guardados, otra carpeta lleva el suyo, y la lista de recientes los dice", async () => {
      hiloDe(otra, "20260923-101010-abcd");
      await arrancar(conSelector({ nombres: { [otra]: "La otra" }, alCambiarNombres: (nombres) => guardados.push(nombres) }));
      const antes = await saludoDeAhora();
      const carpetas = JSON.parse((await http("GET", "/api/carpetas", { cabeceras: conToken() })).cuerpo) as {
        nombres: Record<string, string>;
      };
      await nombrar("Esta");
      expect((await api("/api/carpeta", { ruta: otra })).estado).toBe(200);
      const alli = await saludoDeAhora();
      await nombrar("La otra, ya no");

      expect(antes).toMatchObject({ tipo: "hola", carpeta: banco.carpeta, nombre: null });
      expect(carpetas.nombres).toEqual({ [otra]: "La otra" });
      expect(alli).toMatchObject({ tipo: "hola", carpeta: otra, nombre: "La otra" });
      expect(guardados.at(-1)).toEqual({ [otra]: "La otra, ya no", [banco.carpeta]: "Esta" });
    });

    it("con `ruta`, el de otra carpeta del lateral: el evento lleva su ruta y la de ahora no cambia; una ajena, no", async () => {
      hiloDe(otra, "20260923-101010-abcd");
      await arrancar(conSelector({ alCambiarNombres: (nombres) => guardados.push(nombres) }));
      const escucha = await escuchar();

      const r = await api("/api/nombre-carpeta", { nombre: "La otra", ruta: otra });
      await escucha.hasta((e) => e.tipo === "nombre");
      const ajena = await api("/api/nombre-carpeta", { nombre: "Fuera", ruta: base });
      // El de la propia carpeta lo quita, tambien en otra.
      const quitado = await api("/api/nombre-carpeta", { nombre: path.basename(otra), ruta: otra });
      await escucha.hasta(() => escucha.eventos.filter((e) => e.tipo === "nombre").length === 2);
      escucha.cerrar();

      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ nombre: "La otra" });
      expect(escucha.eventos.filter((e) => e.tipo === "nombre")).toEqual([
        { tipo: "nombre", carpeta: otra, nombre: "La otra" },
        { tipo: "nombre", carpeta: otra, nombre: null },
      ]);
      expect(ajena.estado).toBe(400);
      expect(JSON.parse(quitado.cuerpo)).toEqual({ nombre: null });
      expect(guardados).toEqual([{ [otra]: "La otra" }, {}]);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", carpeta: banco.carpeta, nombre: null });
    });

    it("no caben infinitos: pasado el tope se dice, y los de antes siguen", async () => {
      const llenos = Object.fromEntries(
        Array.from({ length: 400 }, (_, i) => [path.join(base, `carpeta-${i}`), "n".repeat(100)]).filter((_, i, todos) =>
          cabenLosNombres(Object.fromEntries(todos.slice(0, i + 1))),
        ),
      );
      await arrancar({ nombres: llenos, alCambiarNombres: (nombres) => guardados.push(nombres) });

      const r = await nombrar("n".repeat(100));

      expect(r.estado).toBe(400);
      expect(guardados).toEqual([]);
      // Quitar el de una carpeta que no lo tiene no es un cambio, y renombrar una que ya lo tiene cabe si no crece.
      expect((await nombrar("")).estado).toBe(200);
      expect(guardados).toEqual([]);
    });

    it("pasado el tope (un archivo de antes, o tocado a mano), quitar uno se puede: no crece", async () => {
      const llenos = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [path.join(base, `carpeta-${i}`), "n".repeat(100)]));
      expect(cabenLosNombres(llenos)).toBe(false);
      await arrancar({ nombres: { ...llenos, [banco.carpeta]: "Mi agente" }, alCambiarNombres: (nombres) => guardados.push(nombres) });

      const quitar = await nombrar("");
      const crecer = await nombrar("Mi agente, y mas largo");

      expect(quitar.estado).toBe(200);
      expect(guardados).toHaveLength(1);
      expect(guardados[0]).not.toHaveProperty(banco.carpeta);
      expect(crecer.estado).toBe(400);
    });

    it("con un turno en marcha tambien: es solo como se ve; y un `alCambiarNombres` que lanza no tumba el cambio", async () => {
      let soltar: () => void = () => {};
      pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
      await arrancar({
        alCambiarNombres: () => {
          throw new Error("disco lleno");
        },
      });
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "hola" });
      await escucha.hasta((e) => e.tipo === "inicio");
      const r = await nombrar("Mi agente");
      soltar();
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();

      expect(r.estado).toBe(200);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", nombre: "Mi agente" });
    });
  });

  describe("Eliminar espacio de trabajo", () => {
    it("elimina todas las conversaciones de la carpeta de ahora y ninguna de otra; la carpeta y sus archivos se quedan", async () => {
      hiloDe(banco.carpeta, "20260923-101010-aaaa", "una");
      hiloDe(banco.carpeta, "20260923-101011-bbbb", "dos");
      hiloDe(otra, "20260923-101012-cccc", "de otra");
      writeFileSync(path.join(banco.carpeta, "mio.txt"), "de la persona");
      await arrancar();

      const r = await api("/api/eliminar-espacio", { carpeta: otra });

      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ eliminadas: 2 });
      expect(await listar()).toEqual([]);
      expect(existsSync(path.join(hilos, "20260923-101010-aaaa.json"))).toBe(false);
      expect(existsSync(path.join(hilos, "20260923-101012-cccc.json"))).toBe(true);
      expect(readFileSync(path.join(banco.carpeta, "mio.txt"), "utf8")).toBe("de la persona");
    });

    it("con `ruta`, las de otra carpeta del lateral y ninguna de la de ahora, que sigue abierta; una ajena, nada", async () => {
      modelo = new ModeloDeMentira(contesta("uno"));
      hiloDe(otra, "20260923-101010-aaaa", "una de otra");
      hiloDe(otra, "20260923-101011-bbbb", "otra de otra");
      const guardados: Array<Record<string, string>> = [];
      await arrancar(conSelector({ nombres: { [otra]: "La otra" }, alCambiarNombres: (nombres) => guardados.push(nombres) }));
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "la de ahora" });
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();
      const antes = servidor.sesion();

      const ajena = await api("/api/eliminar-espacio", { ruta: base });
      const r = await api("/api/eliminar-espacio", { ruta: otra });

      expect(ajena.estado).toBe(400);
      expect(r.estado).toBe(200);
      expect(JSON.parse(r.cuerpo)).toEqual({ eliminadas: 2 });
      expect(existsSync(path.join(hilos, "20260923-101010-aaaa.json"))).toBe(false);
      expect(existsSync(path.join(hilos, "20260923-101011-bbbb.json"))).toBe(false);
      expect((await listar()).map((h) => h.titulo)).toEqual(["la de ahora"]);
      expect(servidor.sesion()).toBe(antes);
      expect(guardados).toEqual([{}]);
      expect(existsSync(otra)).toBe(true);
    });

    it("si la abierta era una de ellas, empieza otra, y su turno siguiente no la resucita", async () => {
      modelo = new ModeloDeMentira(contesta("uno"), contesta("otra cosa"));
      await arrancar();
      const escucha = await escuchar();
      await escucha.hasta((e) => e.tipo === "hola");
      const numero = (escucha.eventos[0] as { sesion: number }).sesion;
      await api("/api/mensaje", { texto: "la de ahora" });
      await escucha.hasta((e) => e.tipo === "listo");

      expect((await api("/api/eliminar-espacio")).estado).toBe(200);
      await escucha.hasta((e) => e.tipo === "hola" && e.sesion === numero + 1);
      const despues = escucha.eventos.filter((e) => e.tipo === "hola").at(-1);
      const listos = escucha.eventos.filter((e) => e.tipo === "listo").length;
      await api("/api/mensaje", { texto: "otra cosa" });
      await escucha.hasta(() => escucha.eventos.filter((e) => e.tipo === "listo").length > listos);
      escucha.cerrar();

      expect(despues).toMatchObject({ tipo: "hola", hilo: null });
      expect((await listar()).map((h) => h.titulo)).toEqual(["otra cosa"]);
    });

    it("si la abierta es nueva y no se ha guardado, sigue la misma", async () => {
      hiloDe(banco.carpeta, "20260923-101010-aaaa");
      await arrancar();
      const antes = servidor.sesion();

      expect((await api("/api/eliminar-espacio")).estado).toBe(200);
      expect(servidor.sesion()).toBe(antes);
    });

    it("quita tambien su nombre: las ventanas se enteran y se guarda; el de otra carpeta se queda", async () => {
      const guardados: Array<Record<string, string>> = [];
      await arrancar({
        nombres: { [banco.carpeta]: "Mi agente", [otra]: "La otra" },
        alCambiarNombres: (nombres) => guardados.push(nombres),
      });
      const escucha = await escuchar();

      const r = await api("/api/eliminar-espacio");
      await escucha.hasta((e) => e.tipo === "nombre");
      escucha.cerrar();

      expect(JSON.parse(r.cuerpo)).toEqual({ eliminadas: 0 });
      expect(escucha.eventos).toContainEqual({ tipo: "nombre", carpeta: banco.carpeta, nombre: null });
      expect(guardados).toEqual([{ [otra]: "La otra" }]);
      expect(await saludoDeAhora()).toMatchObject({ tipo: "hola", nombre: null });
    });

    it("con un turno en marcha no (409), y no se toca nada", async () => {
      let soltar: () => void = () => {};
      pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
      hiloDe(banco.carpeta, "20260923-101010-aaaa");
      const guardados: Array<Record<string, string>> = [];
      await arrancar({ nombres: { [banco.carpeta]: "Mi agente" }, alCambiarNombres: (nombres) => guardados.push(nombres) });
      const escucha = await escuchar();
      await api("/api/mensaje", { texto: "hola" });
      await escucha.hasta((e) => e.tipo === "inicio");

      const r = await api("/api/eliminar-espacio");
      soltar();
      await escucha.hasta((e) => e.tipo === "listo");
      escucha.cerrar();

      expect(r.estado).toBe(409);
      expect(r.cuerpo).toContain("detenlo");
      expect(existsSync(path.join(hilos, "20260923-101010-aaaa.json"))).toBe(true);
      expect(guardados).toEqual([]);
      expect(escucha.eventos.some((e) => e.tipo === "nombre")).toBe(false);
    });
  });
});

describe("lo que va al registro de la app", () => {
  /**
   * [medido, 25-09-2026] El hilo 20260925-051538-7ad0 murio en la ventana por
   * un fallo al hablar con el modelo, y el texto del proveedor solo vivia en el
   * registro en memoria del servidor: al cerrar la app se perdio.
   */
  let registrados: Array<{ evento: EventoDeSesion; contexto: { modelo: string; carpeta: string } }>;

  beforeEach(() => {
    registrados = [];
  });

  /** Como el proveedor saturado: empieza a escribir, avisa del reintento y el turno muere. */
  const saturado: Pedir = async (_mensajes, { paso, alEvento }) => {
    alEvento({ tipo: "trozo", paso, texto: "Voy" });
    alEvento({ tipo: "aviso", texto: "503 Service temporarily overloaded; reintento 1/3 en 1s" });
    throw new Error("503 Service temporarily overloaded");
  };

  it("un `error` y un `aviso` van a `registrar` con el modelo y la carpeta de ahora; un trozo o un mensaje no", async () => {
    const otra = path.join(base, "otra");
    mkdirSync(otra);
    const deModelo: Record<string, Pedir> = { a: new ModeloDeMentira().pedir, b: saturado };
    await arrancar({
      modelo: "a",
      modelos: async () => ["a", "b"],
      pedirPara: (m) => deModelo[m]!,
      elegirCarpeta: async () => otra,
      crearSesion: (alEvento, m, donde) =>
        new Sesion(new Conversacion(banco.caja, deModelo[m]!, m), {
          carpeta: donde,
          base: { maxPasos: 8 },
          preguntar: true,
          alEvento,
          guardar: (hilo) => guardarHilo(hilo, hilos),
        }),
      registrar: (evento, contexto) => registrados.push({ evento, contexto }),
    });
    // Ni el modelo ni la carpeta de arrancar: los de ahora.
    expect((await api("/api/modelo", { modelo: "b" })).estado).toBe(200);
    expect((await api("/api/elegir-carpeta")).estado).toBe(200);
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    // El trozo y el mensaje pasaron por la ventana: si no llegan a `registrar` es porque no van.
    const pintados = escucha.eventos.map((e) => e.tipo);
    expect(pintados).toContain("trozo");
    expect(pintados).toContain("usuario");
    const tipos = registrados.map((r) => r.evento.tipo);
    expect(tipos.filter((t) => t !== "error" && t !== "aviso")).toEqual([]);
    expect(registrados).toContainEqual({
      evento: { tipo: "aviso", texto: "503 Service temporarily overloaded; reintento 1/3 en 1s" },
      contexto: { modelo: "b", carpeta: otra },
    });
    expect(registrados).toContainEqual({
      evento: expect.objectContaining({ tipo: "error", texto: expect.stringContaining("503 Service temporarily overloaded") }),
      contexto: { modelo: "b", carpeta: otra },
    });
  });

  it("un `registrar` que lanza no tumba nada: el error llega a la ventana y la conversacion sigue", async () => {
    let intentos = 0;
    let vez = 0;
    pedir = async () => {
      if (vez++ === 0) throw new Error("503 Service temporarily overloaded");
      return contesta("sigo aqui");
    };
    await arrancar({
      registrar: () => {
        intentos++;
        throw new Error("disco lleno");
      },
    });
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "error");
    await api("/api/mensaje", { texto: "otra vez" });
    // Por debajo de los 5 s de vitest: en rojo, que diga lo que no llego.
    await escucha.hasta((e) => e.tipo === "charla", 3_000);
    escucha.cerrar();

    expect(intentos).toBeGreaterThan(0);
    expect(escucha.eventos).toContainEqual(
      expect.objectContaining({ tipo: "error", texto: expect.stringContaining("503 Service temporarily overloaded") }),
    );
  });
});

describe("lo que se recuerda para la proxima vez", () => {
  /**
   * [usuario, 25-09-2026] La app recuerda el modelo y la carpeta al cerrar. Se
   * guardan al arrancar y en cada cambio, no al cerrar: la app puede morir sin
   * cerrarse (el 127 del 24-09), y lo de ahora solo cambia por aqui.
   */
  let recordados: Array<{ modelo: string; carpeta: string }>;
  let otra: string;

  beforeEach(() => {
    recordados = [];
    otra = path.join(base, "otra");
    mkdirSync(otra);
  });

  const conTodo = (alCambiar: OpcionesDeServidor["alCambiar"]): Partial<OpcionesDeServidor> => ({
    modelo: "a",
    modelos: async () => ["a", "b"],
    pedirPara: () => new ModeloDeMentira().pedir,
    elegirCarpeta: async () => otra,
    crearSesion: (alEvento, m, donde) =>
      new Sesion(new Conversacion(banco.caja, new ModeloDeMentira().pedir, m), {
        carpeta: donde,
        base: { maxPasos: 8 },
        preguntar: true,
        alEvento,
        guardar: (hilo) => guardarHilo(hilo, hilos),
      }),
    ...(alCambiar ? { alCambiar } : {}),
  });

  it("al arrancar y en cada cambio de modelo o de carpeta; un cambio rechazado no", async () => {
    await arrancar(conTodo((ahora) => recordados.push(ahora)));
    expect(recordados).toEqual([{ modelo: "a", carpeta: banco.carpeta }]);

    expect((await api("/api/modelo", { modelo: "b" })).estado).toBe(200);
    expect((await api("/api/modelo", { modelo: "c" })).estado).toBe(400);
    expect((await api("/api/elegir-carpeta")).estado).toBe(200);
    expect((await api("/api/carpeta", { ruta: base })).estado).toBe(400);
    expect((await api("/api/carpeta", { ruta: banco.carpeta })).estado).toBe(200);

    expect(recordados).toEqual([
      { modelo: "a", carpeta: banco.carpeta },
      { modelo: "b", carpeta: banco.carpeta },
      { modelo: "b", carpeta: otra },
      { modelo: "b", carpeta: banco.carpeta },
    ]);
  });

  it("elegir el modelo que ya es el de ahora no es un cambio", async () => {
    await arrancar(conTodo((ahora) => recordados.push(ahora)));
    expect((await api("/api/modelo", { modelo: "a" })).estado).toBe(200);
    expect(recordados).toHaveLength(1);
  });

  it("un `alCambiar` que lanza no tumba ni el arranque ni el cambio", async () => {
    await arrancar(
      conTodo(() => {
        throw new Error("disco lleno");
      }),
    );
    const cambio = await api("/api/modelo", { modelo: "b" });
    const carpeta = await api("/api/elegir-carpeta");
    const lista = JSON.parse((await http("GET", "/api/modelos", { cabeceras: conToken() })).cuerpo) as { actual: string };

    expect(cambio.estado).toBe(200);
    expect(carpeta.estado).toBe(200);
    expect(lista.actual).toBe("b");
  });
});

describe("elegir el modo desde la ventana (Auto / Plan)", () => {
  /**
   * [usuario, 25-09-2026] Un selector «Auto / Plan» junto al del modelo, que se
   * cambia entre turnos; «Plan» es lo que hoy es `--plan`. El servidor es la
   * unica fuente del modo de ahora, como del modelo y la carpeta: se lo pone a
   * cada sesion que nace, sin fiarse de que `crearSesion` lo traiga.
   */
  const escribe = (): ReturnType<typeof contesta>[] => [
    contesta("", [llamada("escribir_archivo", { ruta: "nuevo.txt", contenido: "x" })]),
    contesta("", [llamada("terminar", { resumen: "Listo, o lo que haria." })]),
  ];
  const creado = (): boolean => existsSync(path.join(banco.carpeta, "nuevo.txt"));
  const modo = (plan: unknown): Promise<Contestado> => api("/api/modo", { plan });

  it("a Plan: las ventanas se enteran, el saludo lo dice y el turno siguiente no escribe", async () => {
    modelo = new ModeloDeMentira(...escribe());
    await arrancar();
    const escucha = await escuchar();
    const r = await modo(true);
    await escucha.hasta((e) => e.tipo === "modo");
    await api("/api/mensaje", { texto: "crea nuevo.txt" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();
    const otra = await escuchar();
    await otra.hasta((e) => e.tipo === "hola");
    otra.cerrar();

    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toEqual({ soloPlan: true });
    expect(escucha.eventos).toContainEqual({ tipo: "modo", soloPlan: true });
    expect(escucha.eventos).toContainEqual(expect.objectContaining({ tipo: "inicio", soloPlan: true }));
    expect(creado()).toBe(false);
    expect(otra.eventos[0]).toMatchObject({ tipo: "hola", soloPlan: true });
  });

  it("una conversacion nueva nace con el modo de ahora, aunque `crearSesion` no lo traiga", async () => {
    modelo = new ModeloDeMentira(...escribe());
    await arrancar();
    expect((await modo(true)).estado).toBe(200);
    expect((await api("/api/nueva")).estado).toBe(200);
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "crea nuevo.txt" });
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(escucha.eventos[0]).toMatchObject({ tipo: "hola", soloPlan: true });
    expect(escucha.eventos).toContainEqual(expect.objectContaining({ tipo: "inicio", soloPlan: true }));
    expect(creado()).toBe(false);
  });

  it("con --plan arranca en Plan; de vuelta a Auto, el turno siguiente escribe", async () => {
    modelo = new ModeloDeMentira(...escribe(), ...escribe());
    await arrancar({ soloPlan: true });
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "crea nuevo.txt" });
    await escucha.hasta((e) => e.tipo === "listo");
    const antes = creado();
    expect((await modo(false)).estado).toBe(200);
    await escucha.hasta((e) => e.tipo === "modo");
    await api("/api/mensaje", { texto: "ahora si, crealo" });
    await escucha.hasta(() => escucha.eventos.filter((e) => e.tipo === "listo").length === 2);
    escucha.cerrar();

    expect(escucha.eventos[0]).toMatchObject({ tipo: "hola", soloPlan: true });
    expect(antes).toBe(false);
    expect(escucha.eventos.flatMap((e) => (e.tipo === "inicio" ? [e.soloPlan] : []))).toEqual([true, false]);
    expect(creado()).toBe(true);
  });

  it("con un turno en marcha no se cambia", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await arrancar();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const ocupada = await modo(true);
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(ocupada.estado).toBe(409);
    expect(ocupada.cuerpo).toContain("entre turnos");
    expect(escucha.eventos.some((e) => e.tipo === "modo")).toBe(false);
    expect(servidor.sesion().soloPlan).toBe(false);
  });

  it("lo que no es true o false no se acepta, y no cambia nada", async () => {
    await arrancar();
    const texto = await modo("si");
    const nada = await api("/api/modo", {});

    expect(texto.estado).toBe(400);
    expect(nada.estado).toBe(400);
    expect(servidor.sesion().soloPlan).toBe(false);
  });
});

describe("el tema de la ventana (con la imagen u oscuro)", () => {
  /**
   * [usuario, 03-11-2026] Una configuracion para elegir el diseno: el de
   * escuadron, con la imagen, u otro oscuro. Se recuerda como la carpeta y el
   * modelo, y no en la ventana: su origen lleva el puerto, que cambia en cada
   * arranque, y el `localStorage` de un arranque no lo ve el siguiente.
   */
  let recordados: string[];

  beforeEach(() => {
    recordados = [];
    // El de verdad empieza asi: el servidor le pone el tema ahi.
    writeFileSync(path.join(ventana, "index.html"), '<!doctype html>\n<html lang="es">\n<title>escuadron</title>');
  });

  const tema = (valor: unknown): Promise<Contestado> => api("/api/tema", { tema: valor });
  const pagina = async (): Promise<string> => (await http("GET", "/", { cabeceras: { "x-escuadron-token": TOKEN } })).cuerpo;

  it("arranca con el guardado: la pagina ya lo trae, sin esperar al saludo, y el saludo tambien", async () => {
    await arrancar({ tema: "oscuro" });
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    escucha.cerrar();

    expect(await pagina()).toMatch(/<html [^>]*data-tema="oscuro"[^>]*lang="es">/);
    expect(escucha.eventos[0]).toMatchObject({ tipo: "hola", tema: "oscuro" });
  });

  it("sin nada guardado, el de escuadron", async () => {
    await arrancar();
    expect(await pagina()).toMatch(/<html [^>]*data-tema="escuadron"[^>]*lang="es">/);
  });

  it("elegido en una ventana: todas se enteran, se guarda, y la recarga ya lo trae", async () => {
    await arrancar({ alCambiarTema: (t) => recordados.push(t) });
    const escucha = await escuchar();
    const r = await tema("oscuro");
    await escucha.hasta((e) => e.tipo === "tema");
    const mismo = await tema("oscuro");
    escucha.cerrar();
    const otra = await escuchar();
    await otra.hasta((e) => e.tipo === "hola");
    otra.cerrar();

    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toEqual({ tema: "oscuro" });
    expect(escucha.eventos).toContainEqual({ tipo: "tema", tema: "oscuro" });
    expect(mismo.estado).toBe(200);
    expect(recordados).toEqual(["oscuro"]);
    expect(await pagina()).toContain('data-tema="oscuro"');
    expect(otra.eventos[0]).toMatchObject({ tipo: "hola", tema: "oscuro" });
  });

  it("con un turno en marcha tambien se cambia: es solo el aspecto", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await arrancar();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const enMarcha = await tema("oscuro");
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(enMarcha.estado).toBe(200);
  });

  it("lo que no es de la lista no se acepta, no se guarda y no llega a la pagina", async () => {
    await arrancar({ alCambiarTema: (t) => recordados.push(t) });
    const respuestas = await Promise.all([tema("rosa"), tema('"><script>alert(1)</script>'), tema(1), api("/api/tema", {})]);

    expect(respuestas.map((r) => r.estado)).toEqual([400, 400, 400, 400]);
    expect(respuestas[0]!.cuerpo).toContain("escuadron");
    expect(recordados).toEqual([]);
    expect(await pagina()).toContain('data-tema="escuadron"');
    expect(await pagina()).not.toContain("script");
  });

  it("un `alCambiarTema` que lanza no tumba el cambio", async () => {
    await arrancar({
      alCambiarTema: () => {
        throw new Error("disco lleno");
      },
    });
    expect((await tema("oscuro")).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="oscuro"');
  });

  // [usuario, 16-11-2026] El tercero: el oscuro con el vidrio de los selectores en el hilo.
  it("Espejo se elige como los otros, se guarda, y la pagina llega con el; guardado, arranca con el", async () => {
    await arrancar({ alCambiarTema: (t) => recordados.push(t) });
    const r = await tema("espejo");

    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toEqual({ tema: "espejo" });
    expect(recordados).toEqual(["espejo"]);
    expect(await pagina()).toMatch(/<html [^>]*data-tema="espejo"[^>]*lang="es">/);

    await servidor.cerrar();
    await arrancar({ tema: "espejo" });
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    escucha.cerrar();
    expect(await pagina()).toMatch(/<html [^>]*data-tema="espejo"[^>]*lang="es">/);
    expect(escucha.eventos[0]).toMatchObject({ tipo: "hola", tema: "espejo" });
  });
});

describe("el fondo de la ventana: el de cada tema y la imagen de la persona", () => {
  /**
   * [usuario, 15-11-2026] «Que se pueda elegir la imagen de fondo que se quiera,
   * y que al estilo oscuro tambien se le pueda poner una imagen.» Cada tema
   * recuerda su fondo, y la pagina llega con el del tema de ahora, como con el
   * tema: sin esperar al saludo. La imagen viaja en base64 dentro de un JSON
   * (los POST, solo JSON) y sale por la API, con la llave: es de la persona.
   */
  let recordados: Array<Omit<EstadoDelFondo, "imagen">>;
  let imagen: string;
  /** Lo de la imagen sin tocar (16-11): lo que se oscurece al conversar y el encuadre, como se veian. */
  const deSiempre = { alConversar: 50, encuadre: "llenar" } as const;

  beforeEach(() => {
    recordados = [];
    imagen = path.join(base, "datos", "fondo.webp");
    writeFileSync(path.join(ventana, "index.html"), '<!doctype html>\n<html lang="es">\n<title>escuadron</title>');
  });

  /** Lo que reconoce el servidor como WebP: `RIFF`, el tamano y `WEBP`. Lo de detras distingue una de otra. */
  const webp = (contenido = "una foto"): Buffer =>
    Buffer.concat([Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ", "latin1"), Buffer.from(contenido)]);
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const subir = (bytes: Buffer, deTema: unknown = "oscuro"): Promise<Contestado> =>
    api("/api/imagen", { tema: deTema, imagen: bytes.toString("base64") });
  const pagina = async (): Promise<string> => (await http("GET", "/")).cuerpo;
  const conImagen = (extra: Partial<OpcionesDeServidor> = {}): Promise<Servidor> =>
    arrancar({ archivoDeImagen: imagen, alCambiarFondo: (f) => recordados.push(f), ...extra });
  const saludoDe = async (): Promise<EstadoDelFondo | undefined> => {
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    escucha.cerrar();
    const hola = escucha.eventos[0];
    return hola?.tipo === "hola" ? hola.fondo : undefined;
  };

  /** La imagen tal cual: `http` lee el cuerpo como texto y estropearia los bytes. */
  function bajar(cabeceras: Record<string, string>): Promise<{ estado: number; cabeceras: IncomingMessage["headers"]; bytes: Buffer }> {
    return new Promise((listo, fallo) => {
      const peticion = request(
        { host: "127.0.0.1", port: servidor.puerto, method: "GET", path: "/api/imagen", headers: cabeceras },
        (res) => {
          const trozos: Buffer[] = [];
          res.on("data", (trozo: Buffer) => trozos.push(trozo));
          res.on("end", () => listo({ estado: res.statusCode ?? 0, cabeceras: res.headers, bytes: Buffer.concat(trozos) }));
        },
      );
      peticion.on("error", fallo);
      peticion.end();
    });
  }

  it("sin nada guardado, cada tema con el suyo de siempre: la pagina y el saludo lo traen", async () => {
    await arrancar();

    expect(await pagina()).toMatch(/<html [^>]*data-fondo="ilustracion"[^>]*lang="es">/);
    expect(await saludoDe()).toEqual({
      fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" },
      imagen: null,
      oscurecer: 30,
      ...deSiempre,
    });
  });

  it("en el tema oscuro, la pagina llega con el suyo", async () => {
    await arrancar({ tema: "oscuro" });
    expect(await pagina()).toMatch(/<html data-tema="oscuro" data-fondo="liso" lang="es">/);
  });

  it("arranca con lo guardado; si el de un tema es una imagen que ya no esta, el de siempre de ese tema", async () => {
    await arrancar({
      tema: "oscuro",
      fondos: { escuadron: "imagen", oscuro: "ilustracion" },
      oscurecer: 50,
      alConversar: 0,
      encuadre: "completa",
      archivoDeImagen: imagen,
    });

    expect(await pagina()).toContain('data-tema="oscuro" data-fondo="ilustracion"');
    expect(await saludoDe()).toEqual({
      fondos: { escuadron: "ilustracion", oscuro: "ilustracion", espejo: "imagen" },
      imagen: null,
      oscurecer: 50,
      alConversar: 0,
      encuadre: "completa",
    });
  });

  it("lo guardado de la imagen que no es de la lista deja lo de siempre, sin llevarse lo demas", async () => {
    await arrancar({ oscurecer: 60, alConversar: 45, encuadre: "rosa" as string as Encuadre });
    expect(await saludoDe()).toMatchObject({ oscurecer: 60, ...deSiempre });
  });

  it("con la imagen guardada, el tema que la tiene la ensena desde que se abre la pagina", async () => {
    mkdirSync(path.dirname(imagen), { recursive: true });
    writeFileSync(imagen, webp());
    await arrancar({ tema: "oscuro", fondos: { oscuro: "imagen" }, archivoDeImagen: imagen });

    expect(await pagina()).toContain('data-fondo="imagen"');
    expect((await saludoDe())?.imagen).toMatch(/^[0-9a-f]{16}$/);
  });

  it("una guardada que no vale (otro formato) no se ofrece ni se sirve", async () => {
    mkdirSync(path.dirname(imagen), { recursive: true });
    writeFileSync(imagen, PNG);
    await arrancar({ fondos: { escuadron: "imagen" }, archivoDeImagen: imagen });

    expect(await saludoDe()).toMatchObject({ fondos: { escuadron: "ilustracion" }, imagen: null });
    expect((await bajar({ "x-escuadron-token": TOKEN })).estado).toBe(404);
  });

  it("elegido en una ventana: todas se enteran, se guarda, y la pagina trae el del tema de ahora", async () => {
    await conImagen();
    const escucha = await escuchar();
    const r = await api("/api/fondo", { tema: "escuadron", fondo: "liso" });
    await escucha.hasta((e) => e.tipo === "fondo");
    const mismo = await api("/api/fondo", { tema: "escuadron", fondo: "liso" });
    escucha.cerrar();
    const ahora = { fondos: { escuadron: "liso", oscuro: "liso", espejo: "imagen" }, imagen: null, oscurecer: 30, ...deSiempre };

    expect(r.estado).toBe(200);
    expect(JSON.parse(r.cuerpo)).toEqual({ fondo: ahora });
    expect(escucha.eventos).toContainEqual({ tipo: "fondo", fondo: ahora });
    expect(mismo.estado).toBe(200);
    expect(recordados).toEqual([{ fondos: { escuadron: "liso", oscuro: "liso", espejo: "imagen" }, oscurecer: 30, ...deSiempre }]);
    expect(await pagina()).toContain('data-tema="escuadron" data-fondo="liso"');

    // El de otro tema se elige sin cambiar de tema, y se ve al cambiar.
    expect((await api("/api/fondo", { tema: "oscuro", fondo: "ilustracion" })).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="escuadron" data-fondo="liso"');
    expect((await api("/api/tema", { tema: "oscuro" })).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="oscuro" data-fondo="ilustracion"');
  });

  it("subir una imagen: se guarda entera, el tema que la pidio la usa, y se sirve solo con la llave", async () => {
    await conImagen();
    const escucha = await escuchar();
    const foto = webp("una foto de la playa");
    const r = await subir(foto, "oscuro");
    await escucha.hasta((e) => e.tipo === "fondo");
    escucha.cerrar();
    const { fondo } = JSON.parse(r.cuerpo) as { fondo: EstadoDelFondo };

    expect(r.estado).toBe(200);
    expect(fondo).toEqual({
      fondos: { escuadron: "ilustracion", oscuro: "imagen", espejo: "imagen" },
      imagen: expect.stringMatching(/^[0-9a-f]{16}$/),
      oscurecer: 30,
      ...deSiempre,
    });
    expect(escucha.eventos).toContainEqual({ tipo: "fondo", fondo });
    expect(readFileSync(imagen)).toEqual(foto);
    expect(recordados).toEqual([{ fondos: { escuadron: "ilustracion", oscuro: "imagen", espejo: "imagen" }, oscurecer: 30, ...deSiempre }]);

    const conLlave = await bajar({ "x-escuadron-token": TOKEN });
    expect(conLlave.estado).toBe(200);
    expect(conLlave.cabeceras["content-type"]).toBe("image/webp");
    expect(conLlave.cabeceras["x-content-type-options"]).toBe("nosniff");
    expect(conLlave.bytes).toEqual(foto);
    expect((await bajar({})).estado).toBe(403);
    expect((await bajar({ "x-escuadron-token": `${TOKEN}x` })).estado).toBe(403);

    // Otra la sustituye, con otra huella, y la usa el tema que la pide.
    const otra = await subir(webp("otra foto"), "escuadron");
    const despues = (JSON.parse(otra.cuerpo) as { fondo: EstadoDelFondo }).fondo;
    expect(despues.imagen).not.toBe(fondo.imagen);
    expect(despues.fondos).toEqual({ escuadron: "imagen", oscuro: "imagen", espejo: "imagen" });
    expect((await bajar({ "x-escuadron-token": TOKEN })).bytes).toEqual(webp("otra foto"));
    expect(await pagina()).toContain('data-fondo="imagen"');
  });

  it("lo que no vale no se guarda ni se avisa: otro formato, enorme, sin base64, sin imagen o sin tema", async () => {
    await conImagen();
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    const respuestas = await Promise.all([
      subir(PNG),
      subir(Buffer.concat([webp(), Buffer.alloc(TOPE_IMAGEN)])),
      // Un WebP bueno con un caracter de mas: `Buffer.from` se lo saltaria callado.
      api("/api/imagen", { tema: "oscuro", imagen: webp().toString("base64").replace(/^(.{8})/, "$1!") }),
      api("/api/imagen", { tema: "oscuro", imagen: "" }),
      api("/api/imagen", { tema: "oscuro" }),
      subir(webp(), "rosa"),
      api("/api/imagen", { imagen: webp().toString("base64") }),
    ]);
    escucha.cerrar();

    expect(respuestas.map((r) => r.estado)).toEqual([400, 400, 400, 400, 400, 400, 400]);
    expect(respuestas[0]!.cuerpo).toMatch(/WebP/);
    expect(respuestas[1]!.cuerpo).toMatch(/MB/);
    expect(existsSync(imagen)).toBe(false);
    expect(recordados).toEqual([]);
    expect(escucha.eventos.filter((e) => e.tipo === "fondo")).toEqual([]);
  });

  it("el cuerpo de la imagen tiene su tope, y el de las demas rutas sigue siendo 1 MB", async () => {
    await conImagen();
    const enorme = await api("/api/imagen", { tema: "oscuro", imagen: "A".repeat(10 * 1024 * 1024) });
    const otra = await api("/api/fondo", { tema: "oscuro", fondo: "ilustracion", relleno: "x".repeat(1.5 * 1024 * 1024) });

    expect(enorme.estado).toBe(413);
    expect(otra.estado).toBe(413);
    expect(recordados).toEqual([]);
  });

  it("elegir «imagen» sin una guardada se rechaza; lo que no es de la lista tampoco, y no llega a la pagina", async () => {
    await conImagen();
    const respuestas = await Promise.all([
      api("/api/fondo", { tema: "oscuro", fondo: "imagen" }),
      api("/api/fondo", { tema: "oscuro", fondo: "rosa" }),
      api("/api/fondo", { tema: "claro", fondo: "liso" }),
      api("/api/fondo", { tema: "escuadron", fondo: '"><script>alert(1)</script>' }),
      api("/api/fondo", {}),
    ]);

    expect(respuestas.map((r) => r.estado)).toEqual([400, 400, 400, 400, 400]);
    expect(respuestas[0]!.cuerpo).toMatch(/imagen/);
    expect(respuestas[1]!.cuerpo).toContain("ilustracion");
    expect(recordados).toEqual([]);
    const html = await pagina();
    expect(html).toContain('data-fondo="ilustracion"');
    expect(html).not.toContain("script");
  });

  it("oscurecer: solo los pasos del deslizador, y se avisa y se guarda como el fondo", async () => {
    await conImagen();
    const escucha = await escuchar();
    const r = await api("/api/oscurecer", { oscurecer: 60 });
    await escucha.hasta((e) => e.tipo === "fondo");
    escucha.cerrar();
    const malos = await Promise.all([45, 90, -10, "60", null].map((valor) => api("/api/oscurecer", { oscurecer: valor })));

    expect(r.estado).toBe(200);
    expect((JSON.parse(r.cuerpo) as { fondo: EstadoDelFondo }).fondo.oscurecer).toBe(60);
    expect(malos.map((m) => m.estado)).toEqual([400, 400, 400, 400, 400]);
    expect(recordados).toEqual([{ fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" }, oscurecer: 60, ...deSiempre }]);
    expect((await saludoDe())?.oscurecer).toBe(60);
  });

  /**
   * [usuario, 16-11-2026] «Cuando uno crea una sesion se ve mas claro, y cuando
   * escribe la IA el fondo se pone mas oscuro: ponlo para que se pueda
   * personalizar, sin que se oscurezca o en modo oscuro.» Lo que se oscurece de
   * mas al conversar, con los pasos del otro deslizador: el 0 es que no cambia.
   */
  it("al conversar: los pasos del deslizador, el 0 incluido, y se avisa y se guarda como el fondo", async () => {
    await conImagen();
    const escucha = await escuchar();
    const r = await api("/api/al-conversar", { alConversar: 0 });
    await escucha.hasta((e) => e.tipo === "fondo");
    escucha.cerrar();
    const malos = await Promise.all([45, 90, -10, "0", null, undefined].map((valor) => api("/api/al-conversar", { alConversar: valor })));
    const mismo = await api("/api/al-conversar", { alConversar: 0 });

    expect(r.estado).toBe(200);
    expect((JSON.parse(r.cuerpo) as { fondo: EstadoDelFondo }).fondo).toMatchObject({ oscurecer: 30, alConversar: 0 });
    expect(escucha.eventos.filter((e) => e.tipo === "fondo")).toHaveLength(1);
    expect(malos.map((m) => m.estado)).toEqual([400, 400, 400, 400, 400, 400]);
    expect(malos[0]!.cuerpo).toContain("0, 10, 20, 30, 40, 50, 60, 70, 80");
    expect(mismo.estado).toBe(200);
    expect(recordados).toEqual([
      { fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" }, oscurecer: 30, alConversar: 0, encuadre: "llenar" },
    ]);
    expect((await saludoDe())?.alConversar).toBe(0);
  });

  /**
   * [usuario, 16-11-2026] «Para que la imagen se pueda ver bien… como que no
   * completa.» Llenar la ventana recorta lo que no cabe; completa, no.
   */
  it("el encuadre: llenar o completa, y se avisa y se guarda como el fondo", async () => {
    await conImagen();
    const escucha = await escuchar();
    const r = await api("/api/encuadre", { encuadre: "completa" });
    await escucha.hasta((e) => e.tipo === "fondo");
    escucha.cerrar();
    const malos = await Promise.all(["Completa", "contain", "", null, 1].map((valor) => api("/api/encuadre", { encuadre: valor })));
    const mismo = await api("/api/encuadre", { encuadre: "completa" });

    expect(r.estado).toBe(200);
    expect((JSON.parse(r.cuerpo) as { fondo: EstadoDelFondo }).fondo.encuadre).toBe("completa");
    expect(escucha.eventos.filter((e) => e.tipo === "fondo")).toHaveLength(1);
    expect(malos.map((m) => m.estado)).toEqual([400, 400, 400, 400, 400]);
    expect(malos[0]!.cuerpo).toContain("llenar, completa");
    expect(mismo.estado).toBe(200);
    expect(recordados).toEqual([
      { fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" }, oscurecer: 30, alConversar: 50, encuadre: "completa" },
    ]);
    expect((await saludoDe())?.encuadre).toBe("completa");
  });

  it("con un turno en marcha tambien se cambia: es solo el aspecto", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await conImagen();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const cambios = [
      await subir(webp()),
      await api("/api/fondo", { tema: "escuadron", fondo: "imagen" }),
      await api("/api/oscurecer", { oscurecer: 40 }),
      await api("/api/al-conversar", { alConversar: 0 }),
      await api("/api/encuadre", { encuadre: "completa" }),
    ];
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(cambios.map((c) => c.estado)).toEqual([200, 200, 200, 200, 200]);
  });

  it("un `alCambiarFondo` que lanza no tumba el cambio", async () => {
    await arrancar({
      archivoDeImagen: imagen,
      alCambiarFondo: () => {
        throw new Error("disco lleno");
      },
    });
    expect((await subir(webp())).estado).toBe(200);
    expect((await api("/api/fondo", { tema: "escuadron", fondo: "liso" })).estado).toBe(200);
    expect((await api("/api/al-conversar", { alConversar: 0 })).estado).toBe(200);
    expect((await api("/api/encuadre", { encuadre: "completa" })).estado).toBe(200);
    expect(await pagina()).toContain('data-fondo="liso"');
  });

  it("si la imagen desaparece del disco con la app abierta, se deja de ofrecer y su tema vuelve al de siempre", async () => {
    await conImagen();
    expect((await subir(webp(), "oscuro")).estado).toBe(200);
    recordados.length = 0;
    rmSync(imagen);
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");

    expect((await bajar({ "x-escuadron-token": TOKEN })).estado).toBe(404);
    await escucha.hasta((e) => e.tipo === "fondo");
    escucha.cerrar();
    const ahora = { fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" }, imagen: null, oscurecer: 30, ...deSiempre };
    expect(escucha.eventos).toContainEqual({ tipo: "fondo", fondo: ahora });
    expect(recordados).toEqual([{ fondos: ahora.fondos, oscurecer: 30, ...deSiempre }]);
    expect((await api("/api/fondo", { tema: "oscuro", fondo: "imagen" })).estado).toBe(400);

    // Espejo, que no tenia otro elegido, se queda con la ilustracion mientras
    // no haya imagen, y con la siguiente vuelve a ella, la suba quien la suba.
    expect((await api("/api/tema", { tema: "espejo" })).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="ilustracion"');
    expect((await subir(webp("otra foto"), "escuadron")).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="imagen"');
  });

  /**
   * [usuario, 16-11-2026] Espejo: el oscuro con su imagen, y el vidrio de los
   * selectores en el plan y las filas. El vidrio desenfoca lo de detras, y
   * encima del liso no se veria: sin elegirle otro, lleva la imagen de la
   * persona, y la ilustracion mientras no hay ninguna.
   */
  it("Espejo sin fondo elegido: la ilustracion mientras no hay imagen, y la imagen en cuanto la hay, la suba el tema que la suba", async () => {
    await conImagen({ tema: "espejo" });
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="ilustracion"');

    expect((await subir(webp(), "oscuro")).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="imagen"');
  });

  it("con la imagen ya guardada, Espejo la ensena desde que se abre la pagina", async () => {
    mkdirSync(path.dirname(imagen), { recursive: true });
    writeFileSync(imagen, webp());
    await arrancar({ tema: "espejo", archivoDeImagen: imagen });

    expect(await pagina()).toContain('data-tema="espejo" data-fondo="imagen"');
  });

  it("el fondo de Espejo se elige y se guarda como el de los otros, el liso incluido", async () => {
    await conImagen();
    const r = await api("/api/fondo", { tema: "espejo", fondo: "liso" });

    expect(r.estado).toBe(200);
    expect(recordados).toEqual([{ fondos: { escuadron: "ilustracion", oscuro: "liso", espejo: "liso" }, oscurecer: 30, ...deSiempre }]);
    expect((await api("/api/tema", { tema: "espejo" })).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="liso"');
    // Elegido a mano, una imagen nueva no se lo cambia.
    expect((await subir(webp(), "oscuro")).estado).toBe(200);
    expect(await pagina()).toContain('data-tema="espejo" data-fondo="liso"');
  });

  it("sin donde guardarla, subir una se rechaza y no hay ninguna que bajar", async () => {
    await arrancar();
    const r = await subir(webp());

    expect(r.estado).toBe(400);
    expect((await bajar({ "x-escuadron-token": TOKEN })).estado).toBe(404);
  });
});

/**
 * Deshacer desde la ventana (usuario, 25-09-2026: «un boton en cada punto de
 * retorno como claude»; solo los archivos). Detras hay un `reset --hard` sobre
 * la carpeta de la persona: solo entre turnos, y solo a un punto de ESTA
 * conversacion (eso lo sujeta el motor; aqui, que la puerta lo respeta).
 */
describe("deshacer desde la ventana", { timeout: 30_000 }, () => {
  const escribe = (ruta: string) => contesta("", [llamada("escribir_archivo", { ruta, contenido: "# x\n" })]);
  const termina = () => contesta("", [llamada("terminar", { resumen: "Ya." })]);
  const existe = (ruta: string) => existsSync(path.join(banco.carpeta, ruta));

  const conGit = () => conRed(() => new Puntos(banco.carpeta, { almacenes: path.join(base, "puntos") }));
  /** El servidor con una red nueva para cada sesion que nace. */
  const conRed = (red: () => RedDeSeguridad) =>
    arrancar({
      crearSesion: (alEvento, m) =>
        new Sesion(new Conversacion(banco.caja, pedir, m, red()), {
          carpeta: banco.carpeta,
          base: { maxPasos: 8 },
          preguntar: true,
          alEvento,
          guardar: (hilo) => guardarHilo(hilo, hilos),
        }),
    });

  /** Un turno que crea `nuevo.md`, y su punto. */
  async function unTurno(escucha: Escucha): Promise<string> {
    await api("/api/mensaje", { texto: "crea nuevo.md" });
    await escucha.hasta((e) => e.tipo === "listo");
    return escucha.eventos.flatMap((e) => (e.tipo === "punto" ? [e.punto] : []))[0]!;
  }

  it("antes ensena que cambiaria sin tocar nada; luego vuelve, rehace, y todas las ventanas lo ven", async () => {
    modelo = new ModeloDeMentira(escribe("nuevo.md"), termina());
    // Lo que se prueba es la puerta: con la red en memoria (`RedEnMemoria`), que
    // devuelve el disco sin git. Con git, el turno, la previa, deshacer y rehacer
    // eran 24 ordenes.
    await conRed(() => new RedEnMemoria(banco.carpeta));
    const escucha = await escuchar();
    const punto = await unTurno(escucha);

    const previa = await api("/api/deshacer-previa", { punto });
    expect(previa.estado).toBe(200);
    expect(JSON.parse(previa.cuerpo)).toMatchObject({ cambios: { archivos: 1, rutas: ["nuevo.md"] } });
    expect(existe("nuevo.md")).toBe(true);

    const vuelta = await api("/api/deshacer", { punto });
    await escucha.hasta((e) => e.tipo === "deshecho");
    expect(vuelta.estado).toBe(200);
    const { rescate } = JSON.parse(vuelta.cuerpo) as { rescate: string };
    expect(rescate).toMatch(/^[0-9a-f]{40}$/);
    expect(existe("nuevo.md")).toBe(false);

    // Rehacer entra por la misma puerta, con el rescate.
    const rehecho = await api("/api/deshacer", { punto: rescate });
    await escucha.hasta((e) => e.tipo === "rehecho");
    escucha.cerrar();
    expect(rehecho.estado).toBe(200);
    expect(existe("nuevo.md")).toBe(true);

    // Quien se conecta tarde (una recarga) ve las dos cosas.
    const tarde = await escuchar();
    await tarde.hasta((e) => e.tipo === "rehecho");
    tarde.cerrar();
    expect(tarde.eventos.map((e) => e.tipo)).toContain("deshecho");
  });

  it("un hilo retomado trae sus puntos al repintarse, y se puede volver a ellos", async () => {
    // [usuario, 25-09-2026] Antes salia sin botones, y su punto daba 400.
    modelo = new ModeloDeMentira(escribe("nuevo.md"), termina());
    await conGit();
    const escucha = await escuchar();
    const punto = await unTurno(escucha);
    const id = escucha.eventos.flatMap((e) => (e.tipo === "listo" && e.hilo ? [e.hilo] : []))[0]!;
    await api("/api/nueva");
    const retomado = await api("/api/retomar", { id });
    const repintado = () => {
      const desde = escucha.eventos.findIndex((e) => e.tipo === "hola" && e.sesion === 3);
      return desde === -1 ? [] : escucha.eventos.slice(desde);
    };
    await escucha.hasta(() => repintado().some((e) => e.tipo === "punto"));

    expect(retomado.estado).toBe(200);
    const tipos = repintado().map((e) => e.tipo);
    expect(tipos.indexOf("punto")).toBe(tipos.indexOf("usuario") + 1);
    const vuelta = await api("/api/deshacer", { punto });
    escucha.cerrar();
    expect(vuelta.estado).toBe(200);
    expect(existe("nuevo.md")).toBe(false);
  });

  it("sin `punto`, o con uno que no es de esta conversacion: 400 con el motivo, y nada cambia", async () => {
    modelo = new ModeloDeMentira(escribe("nuevo.md"), termina());
    await conGit();
    const escucha = await escuchar();
    await unTurno(escucha);

    for (const ruta of ["/api/deshacer", "/api/deshacer-previa"]) {
      const sin = await api(ruta, {});
      const numero = await api(ruta, { punto: 12 });
      const ajeno = await api(ruta, { punto: "0".repeat(40) });
      expect([sin.estado, numero.estado, ajeno.estado], ruta).toEqual([400, 400, 400]);
      // Lo dice la puerta, no el motor: el motor diria "no es de esta conversacion".
      expect(sin.cuerpo, ruta).toContain("falta `punto`");
      expect(numero.cuerpo, ruta).toContain("falta `punto`");
      expect(ajeno.cuerpo, ruta).toContain("no es de esta conversacion");
    }
    escucha.cerrar();
    expect(existe("nuevo.md")).toBe(true);
    expect(escucha.eventos.some((e) => e.tipo === "deshecho")).toBe(false);
  });

  it("con un turno en marcha: 409, y no se toca el disco", async () => {
    let soltar: () => void = () => {};
    pedir = () => new Promise((listo) => (soltar = () => listo(contesta("ya"))));
    await conGit();
    const escucha = await escuchar();
    await api("/api/mensaje", { texto: "hola" });
    await escucha.hasta((e) => e.tipo === "inicio");
    const ocupada = await api("/api/deshacer", { punto: "a".repeat(40) });
    const previa = await api("/api/deshacer-previa", { punto: "a".repeat(40) });
    soltar();
    await escucha.hasta((e) => e.tipo === "listo");
    escucha.cerrar();

    expect(ocupada.estado).toBe(409);
    expect(ocupada.cuerpo).toContain("entre turnos");
    expect(previa.estado).toBe(409);
  });

  it("sin token, no", async () => {
    await conGit();
    const r = await http("POST", "/api/deshacer", {
      cabeceras: { "content-type": "application/json" },
      cuerpo: JSON.stringify({ punto: "a".repeat(40) }),
    });
    expect(r.estado).toBe(403);
  });
});

describe("el inicio de la ventana: la ficha de la carpeta", () => {
  it("el saludo trae lo que el agente puede hacer en la carpeta de ahora", async () => {
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ permisos: { deny: ["correr(npm publish *)"] } }));
    await arrancar();
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    escucha.cerrar();

    const hola = escucha.eventos.find((e) => e.tipo === "hola");
    expect(hola).toMatchObject({
      ficha: { raiz: banco.caja.raiz, aprobados: [], prohibe: ["correr(npm publish *)"] },
    });
    // Sin red de seguridad en esta sesion de prueba: no promete deshacer.
    expect(hola && "ficha" in hola && hola.ficha?.deshacer).toEqual(expect.any(String));
    expect(hola && "ficha" in hola && hola.ficha?.programas).toContain("node");
  });

  it("la de una conversacion nueva se lee otra vez: un escuadron.json puesto entre medias se ve", async () => {
    await arrancar();
    const escucha = await escuchar();
    await escucha.hasta((e) => e.tipo === "hola");
    writeFileSync(path.join(banco.carpeta, "escuadron.json"), JSON.stringify({ permisos: { deny: ["borrar"] } }));
    expect((await api("/api/nueva")).estado).toBe(200);
    await escucha.hasta((e) => e.tipo === "hola" && e.sesion === 2);
    escucha.cerrar();

    const fichas = escucha.eventos.flatMap((e) => (e.tipo === "hola" && "ficha" in e ? [e.ficha?.prohibe] : []));
    expect(fichas).toEqual([[], ["borrar"]]);
  });
});
