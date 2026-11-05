/**
 * Seguir abajo en el hilo de la ventana (`src/ventana/seguir.ts`). Puro, porque
 * la ventana no tiene pruebas de DOM. Las cifras salen de la app con un
 * proveedor de mentira y Chromium (05-11-2026), apuntando cada `scroll` del hilo:
 * con ellas se ve que es la persona y que es el navegador.
 */

import { describe, expect, it } from "vitest";

import { CERCA, Seguimiento } from "../src/ventana/seguir.js";

/** El hilo de 593 px de alto de las trazas (1.100 × 760 y 375 × 760). */
const medidas = (arriba: number, alto: number): { arriba: number; alto: number; visible: number } => ({ arriba, alto, visible: 593 });

describe("seguir abajo", () => {
  it("un scroll del navegador al llegar algo alto no suelta: baja 3 px y deja 159 por debajo", () => {
    // [medido, 05-11, 375 px, 2 de 2] Tras `bajar()`, al final; llega el plan
    // (161 px) y el anclaje mueve el hilo 3 px ANTES de que el ResizeObserver
    // baje. Con «a menos de 80 px del final», ese scroll apagaba seguir y el
    // resto del turno crecia debajo sin verse.
    const s = new Seguimiento();
    s.alDesplazar(medidas(2336, 2929));
    s.alDesplazar(medidas(2339, 3091));
    expect(s.seguir).toBe(true);
  });

  it("subir menos de 80 px suelta: si no, el trozo siguiente la devuelve abajo", () => {
    // [medido, 05-11, 1.100 px] Al final con top=67; la rueda sube hasta 0 y
    // quedan 67 por debajo. Antes seguia, y el siguiente trozo la bajaba.
    const s = new Seguimiento();
    s.alDesplazar(medidas(67, 660));
    s.alDesplazar(medidas(0, 660));
    expect(s.seguir).toBe(false);
    // Lo mismo con el primer `scroll` de un dedo en el panel: unos pocos px.
    const t = new Seguimiento();
    t.alDesplazar(medidas(1477, 2070));
    t.alDesplazar(medidas(1471, 2070));
    expect(t.seguir).toBe(false);
  });

  it("subir lejos suelta, y bajar un poco mientras el hilo crece no es volver", () => {
    const s = new Seguimiento();
    s.alDesplazar(medidas(1477, 2070));
    s.alDesplazar(medidas(1177, 2070));
    expect(s.seguir).toBe(false);
    // Lo de debajo crecio (sin scroll) y la persona baja un poco, lejos del final.
    s.alDesplazar(medidas(1250, 2400));
    expect(s.seguir).toBe(false);
  });

  it("el hilo encoge y el navegador lo recorta al final: sube, pero sigue abajo", () => {
    // [medido, 05-11, 375 px] Se cierra el pensamiento: 52 px menos y el scroll
    // baja de 2339 a 2287, al final todavia.
    const s = new Seguimiento();
    s.alDesplazar(medidas(2339, 2932));
    s.alDesplazar(medidas(2287, 2880));
    expect(s.seguir).toBe(true);
  });

  it("bajando, volver cerca del final retoma; quedarse lejos, no", () => {
    const s = new Seguimiento();
    s.alDesplazar(medidas(1477, 2070));
    s.alDesplazar(medidas(1000, 2070));
    expect(s.seguir).toBe(false);
    s.alDesplazar(medidas(1200, 2070));
    expect(s.seguir).toBe(false);
    s.alDesplazar(medidas(2070 - 593 - (CERCA - 10), 2070));
    expect(s.seguir).toBe(true);
  });

  it("al final con los decimales del zoom cuenta como al final", () => {
    const s = new Seguimiento();
    s.alDesplazar(medidas(1477, 2070));
    s.alDesplazar(medidas(1476.6, 2070));
    expect(s.seguir).toBe(true);
  });

  it("soltar y retomar mandan sobre lo medido hasta el scroll siguiente", () => {
    const s = new Seguimiento();
    s.alDesplazar(medidas(1477, 2070));
    // La pregunta de volver atras: se mira ese mensaje, no el final.
    s.soltar();
    expect(s.seguir).toBe(false);
    // Lo que la deja a la vista baja algo sin llegar al final: no retoma.
    s.alDesplazar(medidas(1600, 2400));
    expect(s.seguir).toBe(false);
    // Un mensaje nuevo es mirar abajo otra vez.
    s.retomar();
    expect(s.seguir).toBe(true);
  });
});
