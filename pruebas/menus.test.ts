/**
 * Hacia donde se abren los menus de la caja (usuario, 06-11, con una captura:
 * en el inicio del tema oscuro el de modelos se salia por arriba de la
 * ventana). Puro, porque la ventana no tiene pruebas de DOM. Las cifras, de lo
 * medido a 1365x717 con la caja en el centro.
 */

import { describe, expect, it } from "vitest";

import { colocar } from "../src/ventana/menus.js";

describe("hacia donde se abre un menu de la caja", () => {
  it("con la caja en el centro, el de modelos va abajo, donde cabe entero", () => {
    // El boton del modelo, de 283 a 312 px; el menu, 359 px; 16 px de margen y hueco.
    expect(colocar({ arriba: 283 - 16, abajo: 717 - 312 - 16 }, 359)).toEqual({ lado: "abajo", maximo: null });
  });

  it("conversando, con la caja abajo del todo, sigue saliendo hacia arriba", () => {
    expect(colocar({ arriba: 640, abajo: 20 }, 359)).toEqual({ lado: "arriba", maximo: null });
  });

  it("los de una misma fila van al mismo lado aunque uno sea corto: el sitio decide, no el alto", () => {
    const espacio = { arriba: 267, abajo: 389 };
    expect(colocar(espacio, 189).lado).toBe(colocar(espacio, 359).lado);
  });

  it("si no cabe en ningun lado, al de mas sitio y acortado a ese sitio", () => {
    // La ventana baja (1067x466): 148 arriba y 286 abajo para 359.
    expect(colocar({ arriba: 148, abajo: 286 }, 359)).toEqual({ lado: "abajo", maximo: 286 });
    expect(colocar({ arriba: 300, abajo: 120 }, 359)).toEqual({ lado: "arriba", maximo: 300 });
  });

  it("a igual sitio, arriba, como estaba; y sin sitio no da un alto negativo", () => {
    expect(colocar({ arriba: 200, abajo: 200 }, 100).lado).toBe("arriba");
    expect(colocar({ arriba: -30, abajo: -40 }, 100)).toEqual({ lado: "arriba", maximo: 0 });
  });
});
