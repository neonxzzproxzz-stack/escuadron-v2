/**
 * Hacia donde se abren los menus de la caja (carpeta, «+», modo y modelo).
 *
 * Salian siempre hacia arriba, que era lo bueno con la caja abajo del todo. En
 * el inicio del tema oscuro la caja esta en el centro, y hacia arriba no
 * cabian: el de modelos se salia 146 px por encima de la ventana, con su
 * buscador fuera, y el de carpetas 20 [medido, 06-11, 1365x717, la captura
 * del usuario]. Ahora van hacia donde hay mas sitio: conversando, arriba como
 * siempre; en el inicio, abajo, como en Claude con la caja centrada. Y si ni
 * asi caben (una ventana baja), se acortan y se desplazan por dentro.
 *
 * Por el SITIO y no por el alto del menu: el de modelos crece al llegar la
 * lista, y decidir por su alto lo haria saltar de lado con el menu abierto.
 *
 * Puro, sin DOM: lo prueba `pruebas/menus.test.ts`; `ventana.ts` mide y lo aplica.
 */

export type Lado = "arriba" | "abajo";

export interface Colocacion {
  lado: Lado;
  /** El alto que no puede pasar, en px, o null si cabe entero. */
  maximo: number | null;
}

/**
 * `espacio`: lo que queda libre encima y debajo de lo que lo abre, ya sin los
 * margenes. `alto`: el que tendria el menu sin limite. A igual sitio, arriba,
 * que es como estaba.
 */
export function colocar(espacio: { arriba: number; abajo: number }, alto: number): Colocacion {
  const lado: Lado = espacio.abajo > espacio.arriba ? "abajo" : "arriba";
  const sitio = Math.max(0, Math.floor(espacio[lado]));
  return { lado, maximo: alto > sitio ? sitio : null };
}
