/**
 * Seguir abajo: si la persona esta al final del hilo, lo que llega la lleva
 * abajo; si subio a leer, no se la mueve.
 *
 * Se decide por lo que hizo ELLA, pero un `scroll` solo no lo dice: tambien lo
 * lanza el navegador cuando mueve el hilo por su cuenta. [medido, 05-11-2026, la
 * app con un proveedor de mentira y Chromium a 375 px, 2 de 2] Llegaba el plan
 * (161 px de golpe), el anclaje de desplazamiento bajaba el hilo 3 px, y ese
 * `scroll` llegaba ANTES que el ResizeObserver: veia 159 px por debajo y, con la
 * regla de antes («a menos de 80 px del final»), dejaba de seguir. El resto del
 * turno crecia debajo sin verse y el plan quedaba cortado contra la caja
 * (usuario: «pone plan, pum, de la nada se bugea… se monto algo sobre otra
 * cosa»). Y al reves: subir menos de 80 px no soltaba, y el trozo siguiente la
 * devolvia abajo [medido, mismo dia: subir de 67 a 0 volvia abajo; un gesto de
 * panel tactil de 300 px subia 143–263 mientras llegaba texto, y ahora 275–300,
 * 5 gestos]. [SUPUESTO] La rueda de Edge, que anima cada muesca, es lo mismo:
 * su primer `scroll` sube unos pocos px. Sin medir: la de Playwright salta de golpe.
 *
 * Por eso cuenta hacia DONDE se movio: subir sin quedar al final es la persona,
 * que se va a leer; bajar hasta cerca del final es que vuelve. Para que subir
 * sea siempre la persona, el anclaje va apagado en `.hilo` (`overflow-anchor:
 * none`): mueve el hilo en los dos sentidos, y si algo por encima encoge
 * mientras llega algo debajo (el cursor de escritura que al irse acorta la
 * linea, cuando aqui la alargaba [SUPUESTO]), lo subiria y soltaria. Lo que
 * queda que el navegador mueva solo es
 * recortar al encoger el hilo, que lo deja al final y no suelta. Puro, para
 * probarlo sin navegador, como `espera.ts`.
 */

/** Las medidas del hilo en un `scroll`: `scrollTop`, `scrollHeight` y `clientHeight`. */
export interface Medidas {
  arriba: number;
  alto: number;
  visible: number;
}

/** Bajando, a menos de esto del final cuenta como haber vuelto (lo de antes). */
export const CERCA = 80;

/** Al final, con margen para los decimales del `scrollTop` con zoom. */
export const AL_FINAL = 2;

export class Seguimiento {
  private sigue = true;
  /** El `scrollTop` del ultimo `scroll`: el hilo arranca arriba del todo. */
  private ultimo = 0;

  /** Si lo que llega tiene que llevar el hilo abajo. */
  get seguir(): boolean {
    return this.sigue;
  }

  /** Cada `scroll` del hilo, lo haga la persona, `bajar()` o el navegador. */
  alDesplazar(m: Medidas): void {
    const falta = m.alto - m.arriba - m.visible;
    const antes = this.ultimo;
    this.ultimo = m.arriba;
    if (falta <= AL_FINAL) this.sigue = true;
    else if (m.arriba < antes) this.sigue = false;
    // Bajo (un `scroll` sin moverse no se da): cerca del final, ha vuelto.
    else if (falta < CERCA) this.sigue = true;
  }

  /** Se mira otra cosa que el final (la pregunta de volver atras). */
  soltar(): void {
    this.sigue = false;
  }

  /** Un mensaje nuevo es mirar abajo otra vez. */
  retomar(): void {
    this.sigue = true;
  }
}
