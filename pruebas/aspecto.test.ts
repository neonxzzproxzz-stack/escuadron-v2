/**
 * El aspecto de la ventana: el fondo de cada tema y la imagen de la persona.
 *
 * [usuario, 15-11-2026] «Que se pueda elegir la imagen de fondo que se quiera,
 * y que al estilo oscuro tambien se le pueda poner una imagen.» Lo puro, que
 * usan la ventana (antes de mandar la imagen) y el servidor (para no fiarse
 * de ella). Lo que pasa en el disco, en `recuerdo.test.ts`; la puerta, en
 * `servidor.test.ts`.
 */

import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";

import {
  AL_CONVERSAR_DE_SIEMPRE,
  ENCUADRES,
  ENCUADRE_DE_SIEMPRE,
  FONDO_DE_SIEMPRE,
  OSCURECER,
  OSCURECER_DE_SIEMPRE,
  TEMAS,
  TOPE_ARCHIVO_IMAGEN,
  TOPE_IMAGEN,
  detalleDelFondo,
  esEncuadre,
  esOscurecer,
  esTema,
  esWebp,
  fondoQueSeVe,
  medidaDelFondo,
  revisarArchivoDeImagen,
  revisarImagen,
} from "../src/ventana/aspecto.js";

/** La cabecera de un WebP: `RIFF`, el tamano y `WEBP`. Lo demas da igual para reconocerlo. */
const webp = (relleno = 16): Uint8Array =>
  new Uint8Array([...Buffer.from("RIFF\x00\x00\x00\x00WEBPVP8 ", "latin1"), ...new Uint8Array(relleno)]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);

describe("la imagen que se guarda y se sirve", () => {
  it("es un WebP: por su cabecera, no por lo que diga quien la manda", () => {
    expect(esWebp(webp())).toBe(true);
    expect(esWebp(png)).toBe(false);
    // RIFF de otra cosa (un WAV), y uno cortado antes de decir que es.
    expect(esWebp(new Uint8Array([...Buffer.from("RIFF\x00\x00\x00\x00WAVEfmt ", "latin1")]))).toBe(false);
    expect(esWebp(new Uint8Array([...Buffer.from("RIFF\x00\x00\x00\x00WEB", "latin1")]))).toBe(false);
    expect(esWebp(new Uint8Array())).toBe(false);
  });

  it("una que no es WebP o que pasa del tope no vale, y se dice por que", () => {
    expect(revisarImagen(webp())).toBeNull();
    expect(revisarImagen(png)).toMatch(/WebP/);
    const enorme = new Uint8Array(TOPE_IMAGEN + 1);
    enorme.set(webp());
    expect(revisarImagen(enorme)).toMatch(/MB/);
    expect(revisarImagen(enorme.subarray(0, TOPE_IMAGEN))).toBeNull();
  });
});

describe("la que elige la persona, antes de abrirla", () => {
  const archivo = (nombre: string, tipo: string, bytes = 1000) => ({ nombre, tipo, bytes });

  it("las que el navegador sabe abrir; sin tipo, por la extension", () => {
    for (const [nombre, tipo] of [
      ["playa.png", "image/png"],
      ["playa.jpg", "image/jpeg"],
      ["playa.webp", "image/webp"],
      ["playa.gif", "image/gif"],
      ["playa.bmp", "image/bmp"],
      ["playa.avif", "image/avif"],
      ["PLAYA.JPEG", ""],
      // Otro nombre para el mismo formato (Linux da este a un BMP): manda la extension.
      ["playa.bmp", "image/x-ms-bmp"],
      ["playa.jpg", "image/pjpeg"],
    ] as const) {
      expect(revisarArchivoDeImagen(archivo(nombre, tipo)), nombre).toBeNull();
    }
  });

  it("las demas no, diciendo cual y que elegir: un SVG, un HEIC, un texto", () => {
    for (const [nombre, tipo] of [
      ["logo.svg", "image/svg+xml"],
      ["foto.heic", "image/heic"],
      ["foto.heic", ""],
      ["notas.txt", "text/plain"],
      ["sin-extension", ""],
    ] as const) {
      const motivo = revisarArchivoDeImagen(archivo(nombre, tipo));
      expect(motivo, nombre).toContain(`«${nombre}»`);
      expect(motivo, nombre).toMatch(/PNG, JPG/);
    }
  });

  it("una enorme no se abre: se dice lo que pesa y el tope", () => {
    const motivo = revisarArchivoDeImagen(archivo("panorama.png", "image/png", TOPE_ARCHIVO_IMAGEN + 1));
    expect(motivo).toContain("«panorama.png»");
    expect(motivo).toMatch(/MB/);
    expect(revisarArchivoDeImagen(archivo("panorama.png", "image/png", TOPE_ARCHIVO_IMAGEN))).toBeNull();
  });
});

describe("a que tamano se guarda", () => {
  it("una pequena se queda como esta: agrandarla no le da detalle", () => {
    expect(medidaDelFondo(1366, 768)).toEqual({ ancho: 1366, alto: 768 });
  });

  it("una grande baja hasta cubrir una pantalla de 2560 x 1440, sin deformarse", () => {
    expect(medidaDelFondo(6000, 4000)).toEqual({ ancho: 2560, alto: 1707 });
    expect(medidaDelFondo(3840, 2160)).toEqual({ ancho: 2560, alto: 1440 });
    // Alta y estrecha: en una pantalla ancha manda el ancho, que es lo que tiene que cubrir.
    expect(medidaDelFondo(3000, 4500)).toEqual({ ancho: 2560, alto: 3840 });
    expect(medidaDelFondo(2000, 3000)).toEqual({ ancho: 2000, alto: 3000 });
  });

  it("ningun lado pasa de 4096, aunque para cubrir hiciera falta mas", () => {
    expect(medidaDelFondo(12000, 1500)).toEqual({ ancho: 4096, alto: 512 });
    expect(medidaDelFondo(1000, 9000)).toEqual({ ancho: 455, alto: 4096 });
  });

  it("nunca a cero", () => {
    expect(medidaDelFondo(40000, 1)).toEqual({ ancho: 4096, alto: 1 });
  });
});

describe("que fondo se ve", () => {
  const fondos = { escuadron: "imagen", oscuro: "ilustracion", espejo: "liso" } as const;

  it("el del tema de ahora: cada tema recuerda el suyo", () => {
    expect(fondoQueSeVe({ fondos, imagen: "abc" }, "escuadron")).toBe("imagen");
    expect(fondoQueSeVe({ fondos, imagen: "abc" }, "oscuro")).toBe("ilustracion");
    expect(fondoQueSeVe({ fondos, imagen: "abc" }, "espejo")).toBe("liso");
  });

  it("si el suyo es una imagen que no hay, el de siempre de ese tema", () => {
    expect(fondoQueSeVe({ fondos, imagen: null }, "escuadron")).toBe(FONDO_DE_SIEMPRE.escuadron);
    expect(fondoQueSeVe({ fondos: { escuadron: "liso", oscuro: "imagen", espejo: "liso" }, imagen: null }, "oscuro")).toBe(
      FONDO_DE_SIEMPRE.oscuro,
    );
  });

  it("los de siempre: los de antes de poder elegir (la ilustracion y el oscuro liso) y, en Espejo, tu imagen", () => {
    expect(FONDO_DE_SIEMPRE).toEqual({ escuadron: "ilustracion", oscuro: "liso", espejo: "imagen" });
  });

  /**
   * [usuario, 16-11-2026] El oscuro con su imagen, y el vidrio de los
   * selectores en el plan y las filas. El vidrio desenfoca lo de detras: sin
   * imagen se queda en el liso de siempre, asi que mientras no haya ninguna,
   * Espejo lleva la ilustracion, y en cuanto la hay, la suya.
   */
  it("Espejo sin elegir: tu imagen si la hay; si no, la ilustracion, nunca el liso", () => {
    const sinElegir = { ...FONDO_DE_SIEMPRE };
    expect(fondoQueSeVe({ fondos: sinElegir, imagen: "abc" }, "espejo")).toBe("imagen");
    expect(fondoQueSeVe({ fondos: sinElegir, imagen: null }, "espejo")).toBe("ilustracion");
    // Uno elegido a mano se respeta, liso incluido.
    expect(fondoQueSeVe({ fondos: { ...sinElegir, espejo: "liso" }, imagen: "abc" }, "espejo")).toBe("liso");
  });

  it("lo que dice la muestra de cada tema", () => {
    expect(detalleDelFondo("ilustracion")).toBe("Con la ilustración");
    expect(detalleDelFondo("imagen")).toBe("Con tu imagen");
    expect(detalleDelFondo("liso")).toBe("Fondo liso");
  });
});

describe("cuanto se oscurece la imagen", () => {
  const ventana = (archivo: string): string => readFileSync(new URL(`../src/ventana/${archivo}`, import.meta.url), "utf8");

  it("solo los pasos del deslizador, de 0 a 80 de 10 en 10", () => {
    expect(OSCURECER).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80]);
    for (const bueno of OSCURECER) expect(esOscurecer(bueno), String(bueno)).toBe(true);
    for (const malo of [5, 85, 90, -10, 100, 30.5, "30", null, undefined, Number.NaN]) {
      expect(esOscurecer(malo), String(malo)).toBe(false);
    }
  });

  /**
   * [usuario, 16-11-2026] «Cuando uno crea una sesion se ve mas claro, y cuando
   * escribe la IA el fondo se pone mas oscuro: ponlo para que se pueda
   * personalizar, sin que se oscurezca o en modo oscuro.» Lo que se oscurece
   * de mas al conversar va en otro deslizador, con los mismos pasos, y el 0 es
   * que no cambia. Sin tocarlo, el 50 de antes.
   */
  it("al conversar, los mismos pasos, y sin tocarlo, como se veia: 50 encima de los 30 de siempre", () => {
    expect(AL_CONVERSAR_DE_SIEMPRE).toBe(50);
    expect(OSCURECER_DE_SIEMPRE).toBe(30);
    expect(esOscurecer(AL_CONVERSAR_DE_SIEMPRE)).toBe(true);
    expect(esOscurecer(0)).toBe(true);
  });

  it("los deslizadores de la ventana dan justo esos pasos, y empiezan en los de siempre", () => {
    // Un paso que el deslizador da y el servidor no admite seria un 400 al soltarlo.
    const html = ventana("index.html");
    for (const [id, deSiempre] of [
      ["oscurecer", OSCURECER_DE_SIEMPRE],
      ["al-conversar", AL_CONVERSAR_DE_SIEMPRE],
    ] as const) {
      const entrada = html.match(new RegExp(`<input id="${id}" [^>]*>`))?.[0] ?? "";
      expect(entrada, id).toContain('type="range" min="0" max="80" step="10"');
      expect(entrada, id).toContain(`value="${deSiempre}"`);
    }
  });

  it("la ventana pinta lo de conversar y lo completo: estilo.css usa los dos", () => {
    // Las pruebas no ven la ventana: sin esto, quitar la regla dejaria el ajuste sin hacer nada.
    const css = ventana("estilo.css");
    expect(css).toMatch(/:root\[data-fondo="imagen"\] \.app::after \{\s*background: rgba\(0, 0, 0, var\(--al-conversar, 0\.5\)\);/);
    // La capa de la completa: se enciende solo con la imagen y completa, y esta en la pagina.
    expect(css).toMatch(/:root\[data-fondo="imagen"\]\[data-encuadre="completa"\] \.fondo-completo \{\s*display: block;/);
    expect(ventana("index.html")).toContain('<div class="fondo-completo" aria-hidden="true"></div>');
  });
});

/**
 * [usuario, 16-11-2026] «Para que la imagen se pueda ver bien… no digo de
 * calidad, sino como se ve, como que no completa.» Llenar la ventana recorta
 * lo que no cabe en ella (una foto vertical pierde casi todo); completa la
 * ensena entera, con lo que sobra hecho de ella misma, desenfocado.
 */
describe("el encuadre de la imagen", () => {
  it("llenar o completa, y sin elegir, llenar: como se veia", () => {
    expect(ENCUADRES).toEqual(["llenar", "completa"]);
    expect(ENCUADRE_DE_SIEMPRE).toBe("llenar");
    for (const bueno of ENCUADRES) expect(esEncuadre(bueno), bueno).toBe(true);
    for (const malo of ["Completa", "cover", "contain", " llenar", "", null, undefined, 1, ["llenar"]]) {
      expect(esEncuadre(malo), String(malo)).toBe(false);
    }
  });

  it("cada uno tiene su boton en Configuracion, y no hay botones de otros", () => {
    const html = readFileSync(new URL("../src/ventana/index.html", import.meta.url), "utf8");
    const botones = [...html.matchAll(/<button class="segmento"[^>]*\sdata-encuadre="([^"]+)"/g)].map((m) => m[1]);
    expect(botones).toEqual([...ENCUADRES]);
  });
});

/**
 * Los temas (usuario, 03-11 y 16-11-2026): Escuadron, Oscuro y Espejo. La
 * lista vive aqui y no en `recuerdo.ts` porque la ventana tambien la necesita
 * (lee el tema de `data-tema`), y `recuerdo.ts` usa `node:fs`.
 */
describe("los temas", () => {
  const ventana = (archivo: string): string => readFileSync(new URL(`../src/ventana/${archivo}`, import.meta.url), "utf8");

  it("son tres, y lo que no es uno de ellos no lo es", () => {
    expect(TEMAS).toEqual(["escuadron", "oscuro", "espejo"]);
    for (const tema of TEMAS) expect(esTema(tema), tema).toBe(true);
    for (const malo of ["rosa", "Espejo", "ESPEJO", " oscuro", "", null, undefined, 1, ["oscuro"]]) {
      expect(esTema(malo), String(malo)).toBe(false);
    }
  });

  it("cada uno tiene su muestra en Configuracion, con sus colores, y no hay muestras de otros", () => {
    // Uno sin boton no se puede elegir; un boton de uno que no hay da un 400 al pulsarlo.
    const muestras = [...ventana("index.html").matchAll(/<button class="tema-opcion"[^>]*\sdata-tema="([^"]+)"/g)].map((m) => m[1]);
    expect(muestras).toEqual([...TEMAS]);
    const css = ventana("estilo.css");
    for (const tema of TEMAS) expect(css, tema).toContain(`.tema-opcion[data-tema="${tema}"] {`);
  });

  it("Espejo lleva todo lo del oscuro: ninguna regla del oscuro se queda solo para el", () => {
    // Es el oscuro que le gusto, con el vidrio encima (usuario, 16-11): una regla
    // nueva del oscuro que no nombre a Espejo lo dejaria a medias sin que nada
    // lo dijera, porque las pruebas no ven la ventana.
    const css = ventana("estilo.css");
    expect(css).not.toMatch(/:root\[data-tema="oscuro"\]/);
    expect(css).toMatch(/:root:is\(\[data-tema="oscuro"\], \[data-tema="espejo"\]\)/);
  });
});
