# Al podar el historial, los botones de deshacer se cuelgan del mensaje equivocado

**Qué pasa** [SUPUESTO, por lectura del código el 28-09-2026: nadie lo ha visto
ni hay un error literal. MEDIDO ese día: de los 13 hilos guardados de la
persona, ninguno pasa de 150 000 caracteres y ningún punto está mal colgado;
aún no le ha pasado. Hay que DEMOSTRARLO con pruebas en rojo antes de
arreglar nada]: cuando el historial de una conversación pasa de
`LIMITE_HISTORIAL` (240 000 caracteres), al empezar un turno `podar` tira los
turnos más viejos enteros y todas las posiciones del historial se mueven. La
conversación guarda cada punto de deshacer con la POSICIÓN del mensaje del
usuario del que cuelga (`puntosPropios`, campo `mensaje`), y esa posición no se
mueve con ellas. En vivo no se nota: la ventana pinta el botón con el evento
`punto` en su momento (una ventana que se conecta a mitad recibe esos mismos
eventos: `conectar`, `src/servidor.ts`), y `volverA` no mira la posición. Se nota al REABRIR el hilo
(`estado()` → disco → `retomar` → `repasar`): cada botón «Volver a antes de
este mensaje» sale bajo otro mensaje, o se pierde. Y por lectura hay un caso
peor: el botón de un turno ya podado puede acabar bajo el mensaje de un turno
que SÍ sigue, y volver a él devuelve la carpeta a antes del turno podado, o sea
que deshace MÁS de lo que dice el mensaje de debajo (antes de confirmar se
enseña qué archivos cambiarían, pero el rótulo miente).

**De dónde sale**, leyendo el código (compruébalo; líneas de `master` al
28-09):
- `src/bucle.ts` ~967–968: `const mensajeDelTurno = this.mensajes.length - 2;`
  se calcula ANTES de `podar(this.mensajes)`. `podar` (`src/historial.ts`
  ~95–107) hace `mensajes.splice(1, corte - 1)`: quita los turnos del principio
  y todo lo que queda retrocede `corte - 1` posiciones. Es el único sitio de
  `src/` que llama a `podar`.
- El punto de ESTE turno se anota después (`src/bucle.ts` ~1409,
  `this.puntosPropios.set(punto, { mensaje: mensajeDelTurno, … })`) con la
  posición de antes de la poda: al guardarse (`estado()`, ~775) apunta
  `corte - 1` mensajes más allá del suyo.
- Los puntos de turnos ANTERIORES que siguen en el historial no se mueven, y
  los de turnos podados no se quitan de `puntosPropios`: `estado()` los guarda
  con una posición que ya no es de nadie o que es de otro mensaje.
- `retomar` (~803–805) solo acepta un punto si en esa posición hay un mensaje
  de usuario: un punto mal colgado se pierde (si cae en un assistant o fuera) o
  se cuelga de otro (si cae en un usuario). `repasar` (`src/sesion.ts` ~312–346)
  pinta cada punto tras el mensaje `i` con `mensaje === i`.
- Quién más guarda posiciones de `this.mensajes`: por lectura, nadie, solo
  `puntosPropios`. Compruébalo con una búsqueda antes de darlo por cerrado.

Si al escribir la prueba resulta que no se reproduce, no arregles nada: deja
las pruebas como guardianes, commitéalas y explica en `sin_demostrar` por qué
no pasa.

**Ojo, la trampa del arreglo obvio:** `src/hilos.ts` ~137 exige
`mensaje: z.number().int().nonnegative()`. Si al mover las posiciones un punto
de un turno podado se queda con un número negativo y `estado()` lo guarda,
`leerHilo` rechaza el hilo ENTERO («no es un hilo válido»): la conversación
desaparece por culpa de un botón. Ese esquema no se afloja: es la defensa.

**Listo cuando:**
- Hay pruebas (en `pruebas/puntos.test.ts`, que ya tiene `Banco`, `conGit`,
  `ModeloDeMentira` y el bloque «deshacer desde la conversacion», o donde
  encajen mejor) con un hilo lo bastante grande para que `podar` corte de
  verdad. Una forma sin tocar el límite de producción: tres turnos que escriben,
  el primero con un mensaje de ~150 000 caracteres, el segundo corto y el
  tercero de ~100 000. Al empezar el tercero se pasa del límite y se poda
  SOLO el primero: el segundo sigue, movido (con los tres de ~130 000 se irían
  el primero y el segundo, y no quedaría turno del medio). `tamano` cuenta
  también el mensaje de sistema: comprueba en `estado()` que se podó lo que
  crees. Si prefieres poder pasarle un límite
  pequeño a la conversación, que sea un parámetro opcional y que el valor de
  producción no cambie; apúntalo en `decisiones`. Tienen que demostrar, vistas
  en rojo antes del arreglo y rotas a propósito después:
  1. el punto del turno que provoca la poda cuelga, en `estado()`, del mensaje
     de usuario de ESE turno;
  2. el punto de un turno que sigue en el historial cuelga del mismo mensaje
     que antes de la poda (con tres turnos, el del medio);
  3. los puntos de turnos podados no salen en `estado().puntos`, ningún
     `mensaje` sale negativo, y `guardarHilo` + `leerHilo` devuelven ese estado
     sin rechazarlo;
  4. `repasar(estado().mensajes, estado().puntos)` pone cada botón tras SU
     mensaje y ninguno tras el de otro turno; y tras `retomar(estado())` en
     otra conversación, `volverA` a cada punto guardado devuelve el `antesDe`
     de SU mensaje.
- En vivo nada cambia: tras la poda, `volverA` a un punto de un turno podado
  sigue funcionando (la ventana todavía enseña su botón). Una prueba lo guarda.
  Es probable que ya pase con el código viejo; si es así, dilo (es un
  guardián, no un rojo).
- Lo demás de `podar` sigue igual: misma poda, mismo límite, y
  las pruebas que ya hay en `pruebas/historial.test.ts` pasan sin cambiarlas
  (añadir alguna, sí). El arreglo que propongo: `podar`
  devuelve cuántos mensajes quitó (hoy no devuelve nada, y en `src/` solo lo
  llama el sitio de arriba); `mensajeDelTurno` se calcula DESPUÉS de podar;
  `puntosPropios` se mueve esa cantidad, y los que cuelgan de lo podado se
  quedan en vivo pero `estado()` no los guarda. Si ves uno mejor, es decisión
  tuya (reversible): apúntala en `decisiones`.
- `npm run todo` en verde, y `CLAUDE.md` sin ninguna frase que tu cambio deje
  falsa.

**La ventana:** no debería hacer falta tocarla (pinta lo que le da `repasar`).
Lo que hay que mirar en ella después, reabrir un hilo largo y ver cada botón
bajo su mensaje, ponlo en `sin_demostrar`: la persona lo mirará contra un
proveedor de mentira después de fusionar.

**Órdenes de Bash:** una por llamada. Si en una orden compuesta (`;`, `&&`,
`|`) alguna parte no está permitida se niega entera, y `echo` no lo está. Guarda
la salida en `.borrador/` y léela con `Read` o `Grep`.

**No toques** la caja ni la jaula (`src/caja.ts`, `src/jaula.ts`), el servidor,
`src/puntos.ts` (el almacén de git), `encogerResultadosViejos` (no borra
mensajes, así que no mueve nada) ni el esquema de `src/hilos.ts`. Los hilos que
ya estén guardados con la posición mal no se reparan: no hay forma fiable de
saber cuáles lo están; apúntalo en `pendiente_para_el_usuario`. Tampoco
`repasar`: su otro fallo (un texto y `terminar` con el mismo resumen se pintan
dos veces al reabrir) es de otra tarea.
