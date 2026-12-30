/**
 * Una conversacion que pasa por TODOS los mensajes que el bucle mete como `user`,
 * para comparar lo que se le manda al proveedor antes y despues de marcarlos
 * (`marcas.test.ts`), y de la que sale el hilo guardado sin marcas de esa prueba.
 *
 * Pasa por: el encuadre del primer mensaje, el plan pendiente, la llamada escrita
 * como texto, `CORTADA`, el empujon, el aviso del final, el freno sin correr, las
 * notas de cambio de modelo y de modo, la de un deshacer (al retomar), las de los
 * tres cortes (un error, la persona y sin pasos), un aviso de modelo retirado de
 * un turno que murio sin contestar, un mensaje juntado con el de ese turno y un
 * `podar` que tiene que saltarse los mensajes del bucle.
 *
 * Determinista y sin `correr`: lo que sale de un comando cambia de un sistema a
 * otro, y esto se compara byte a byte en Linux y en Windows.
 */

import type { Caja } from "../src/caja.js";
import { Conversacion } from "../src/bucle.js";
import type { EstadoDeConversacion, Pedir, Respuesta } from "../src/bucle.js";
import { LIMITE_HISTORIAL, tamano } from "../src/historial.js";
import type { LlamadaDeHerramienta, MensajeSaliente } from "../src/historial.js";

/** Una llamada con id fijo: con el aleatorio de `banco.ts`, lo enviado cambiaria en cada corrida. */
function llamadaFija(id: string, nombre: string, args: unknown): LlamadaDeHerramienta {
  return { id, type: "function", function: { name: nombre, arguments: JSON.stringify(args) } };
}

/** Lo que hace el guion en una vuelta: contestar, o algo que lanza (un fallo, un corte). */
type Vuelta = Respuesta | ((mensajes: MensajeSaliente[]) => Respuesta);

/** Lo que vio el proveedor en cada peticion, como JSON: es lo que va en `messages`. */
export interface Recorrido {
  enviados: string[];
  /** El hilo como se guardaba antes de la ultima vuelta, la de `podar`: pequeno y con todo. */
  antesDePodar: EstadoDeConversacion;
  /** El hilo al acabar, ya podado. */
  alFinal: EstadoDeConversacion;
  /** Lo que escribio la persona en cada turno, en orden: lo unico que `repasar` puede ensenar como suyo. */
  dichos: string[];
}

export async function recorrer(caja: Caja): Promise<Recorrido> {
  const enviados: string[] = [];
  const guion: Vuelta[] = [];
  const pedir: Pedir = async (mensajes) => {
    enviados.push(JSON.stringify(mensajes));
    const siguiente = guion.shift();
    if (!siguiente) throw new Error("el escenario pidio mas vueltas de las previstas");
    return typeof siguiente === "function" ? siguiente(mensajes) : siguiente;
  };
  const dichos: string[] = [];
  let conversacion = new Conversacion(caja, pedir, "a");
  const turno = async (texto: string, opciones: Parameters<Conversacion["turno"]>[1] = {}): Promise<void> => {
    dichos.push(texto);
    await conversacion.turno(texto, { maxPasos: 12, estancamiento: false, compactar: false, ...opciones });
  };

  // 1. El encuadre, el plan pendiente, la llamada como texto, CORTADA, el empujon,
  // el aviso del final y el freno sin correr, en un mismo turno.
  guion.push(
    {
      texto: "",
      llamadas: [
        llamadaFija("c1", "plan", { pasos: [{ texto: "escribir suma.js", estado: "hecho" }, { texto: "probarlo", estado: "pendiente" }] }),
        llamadaFija("c2", "escribir_archivo", { ruta: "suma.js", contenido: "console.log(2 + 3);\n" }),
      ],
    },
    { texto: "Listo.", llamadas: [] },
    { texto: "", llamadas: [llamadaFija("c3", "plan", { pasos: [{ texto: "escribir suma.js", estado: "hecho" }] })] },
    { texto: '<tool_call>{"name": "leer_archivo", "arguments": {"ruta": "suma.js"}}</tool_call>', llamadas: [] },
    { texto: "", llamadas: [], cortada: true },
    { texto: "", llamadas: [] },
    { texto: "", llamadas: [llamadaFija("c4", "leer_archivo", { ruta: "suma.js" })] },
    { texto: "", llamadas: [llamadaFija("c5", "leer_archivo", { ruta: "suma.js" })] },
    { texto: "", llamadas: [llamadaFija("c6", "leer_archivo", { ruta: "suma.js" })] },
    { texto: "", llamadas: [llamadaFija("c7", "leer_archivo", { ruta: "suma.js" })] },
    { texto: "Ya esta.", llamadas: [] },
    { texto: "Hecho, sin correrlo.", llamadas: [] },
  );
  await turno("escribe suma.js");

  // 2. Cambio de modelo y de modo: las dos notas delante del mensaje.
  conversacion.cambiarModelo("b", pedir);
  guion.push({ texto: "Lo haria asi.", llamadas: [] });
  await turno("como lo harias?", { soloPlan: true });

  // 3. Otro modelo que muere sin contestar: su aviso se retira y su mensaje queda el ultimo.
  conversacion.cambiarModelo("c", pedir);
  guion.push(() => {
    throw new Error("el proveedor se cayo");
  });
  await turno("y con c?");

  // 4. De vuelta al de antes: se junta con el mensaje del turno muerto, con la nota del corte.
  conversacion.cambiarModelo("b", pedir);
  guion.push({ texto: "Sigo yo.", llamadas: [] });
  await turno("sigue");

  // 5. Sin pasos, y 6. la nota de despues.
  guion.push({ texto: "", llamadas: [llamadaFija("c9", "escribir_archivo", { ruta: "notas.md", contenido: "hola\n" })] });
  await turno("anota algo", { maxPasos: 1 });
  guion.push({ texto: "Visto.", llamadas: [] });
  await turno("y bien?");

  // 7. La persona corta, y 8. la nota de despues.
  const control = new AbortController();
  guion.push(() => {
    control.abort();
    throw new Error("Interrumpido por el usuario.");
  });
  await turno("espera", { senal: control.signal });
  guion.push({ texto: "Vale.", llamadas: [] });
  await turno("nada, sigue");

  // 9. Retomar con algo deshecho: la nota de deshacer va en el mensaje siguiente.
  const estado = conversacion.estado()!;
  estado.deshecho = { antesDe: "anota algo", rutas: ["notas.md"], hayMas: false };
  conversacion = new Conversacion(caja, pedir, "b");
  conversacion.retomar(estado);
  guion.push({ texto: "Lo vuelvo a mirar.", llamadas: [] });
  await turno("deshice lo de las notas");
  const antesDePodar = conversacion.estado()!;

  // 10. Un mensaje tan grande que `podar` tiene que hacer sitio, y medido para que
  // le baste con llevarse lo de antes del primer mensaje del bucle (el plan
  // pendiente): uno que cortara en el se pararia ahi, con el historial empezando
  // por ese mensaje. Bien hecho, se lleva el primer turno entero. Se mide aqui y no
  // con un numero fijo: la carpeta de trabajo, que va en el primer mensaje, no mide
  // lo mismo en cada maquina.
  const delBucle = conversacion.mensajes.findIndex((m) => m.role === "user" && m.content.startsWith("Tu plan todavia"));
  const hastaElBucle = tamano(conversacion.mensajes.slice(1, delBucle));
  const sobra = LIMITE_HISTORIAL + Math.floor(hastaElBucle / 2) - tamano(conversacion.mensajes);
  const grande = `ahora esto: ${"x".repeat(sobra - tamano([{ role: "user", content: "ahora esto: " }]))}`;
  guion.push({ texto: "Visto lo grande.", llamadas: [] });
  await turno(grande);

  if (guion.length) throw new Error(`al escenario le sobraron ${guion.length} vueltas`);
  return { enviados, antesDePodar, alFinal: conversacion.estado()!, dichos };
}

/**
 * Lo enviado, sin lo que cambia de una maquina a otra: la carpeta de trabajo (va
 * en el primer mensaje) y la tirada de equis del mensaje de `podar`, que se mide
 * en cada corrida. Y sin el texto del sistema, que este cambio no toca: con el
 * dentro, la referencia se romperia con cada ajuste del prompt.
 *
 * Cada mensaje distinto una vez, y cada peticion como la lista de los suyos: con
 * cada peticion entera serian unos 170 KB, casi todo repetido. Un mensaje que
 * cambia sale como uno nuevo en `mensajes`, y el rojo ensena su texto.
 */
export function referencia(enviados: string[], raiz: string): string {
  const mensajes: string[] = [];
  const peticiones = enviados.map((enviado) =>
    (JSON.parse(enviado) as Array<Record<string, unknown>>).map((mensaje) => {
      const limpio = Object.fromEntries(
        Object.entries(mensaje).map(([clave, valor]) => [
          clave,
          mensaje["role"] === "system" && clave === "content"
            ? "<sistema>"
            : typeof valor === "string"
              ? valor.split(raiz).join("<carpeta>").replace(/(.)\1{99,}/g, (_, c: string) => `<tirada de ${c}>`)
              : valor,
        ]),
      );
      const texto = JSON.stringify(limpio);
      if (!mensajes.includes(texto)) mensajes.push(texto);
      return mensajes.indexOf(texto);
    }),
  );
  return `{\n"mensajes": [\n${mensajes.join(",\n")}\n],\n"peticiones": [\n${peticiones.map((p) => JSON.stringify(p)).join(",\n")}\n]\n}\n`;
}
