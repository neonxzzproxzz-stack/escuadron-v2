# El cierre repite entera la respuesta del agente

**Qué pasa** [visto por el usuario en la ventana, 27-09-2026, con GLM 5.3 por
NVIDIA]: un turno que trabaja (escribe algo) y cierra con un texto, sin llamar
a `terminar`, enseña ese texto DOS veces: una como prosa y otra debajo de
«Hecho», antes de la línea de tokens. En la terminal, por lectura (nadie lo ha
visto): el texto, y después `✓ <el mismo texto>`. No se guarda dos veces: en el
hilo la respuesta sale una vez, y al reabrirlo (`repasar`, `src/sesion.ts`) se
ve una.

**De dónde sale**, leyendo el código (compruébalo): en `src/bucle.ts`, la rama
sin `llamadas`, el cierre con texto tras trabajar (el del 25-09, `CLAUDE.md`):
primero se emite `textoFin` con el texto, y luego `fin` con `resumen` = ese
mismo texto. `src/ventana/ventana.ts` (`case "fin"`) pinta el resumen bajo
«Hecho», y `src/cli.ts` (`case "fin"`) lo pinta tras el `✓`. Con `terminar` no
se nota: su resumen es otro texto que el modelo no enseñó antes.

**Listo cuando:**
- Hay pruebas en `pruebas/bucle.test.ts` y en `pruebas/cli.test.ts` que
  reproducen el caso de arriba (un turno que escribe y cierra con texto): el
  texto sale una sola vez. Vistas en rojo antes del arreglo y rotas a propósito
  después. Y otra con `terminar`: su resumen tiene que seguir saliendo.
- `fin` sigue llevando `resumen`: lo usan la prueba de `bucle.test.ts` que
  espera `fin?.resumen` igual al texto, y el valor que devuelve el turno. El
  arreglo propuesto es una marca en ese `fin` («el resumen es el texto que ya
  se enseñó»), y con ella cada cara enseña lo mismo que ahora MENOS el texto
  repetido: la terminal, el `✓` sin el texto, y lo tocado, el deshacer, el
  gasto y los pasos como hasta ahora; la ventana, «Hecho» y la línea de
  cierre. Si ves uno mejor, es decisión tuya (reversible): apúntala en
  `decisiones`. Mira quién más lee `fin` (`medir.js`, `src/ventana/espera.ts`,
  las pruebas) y que para ellos no cambie nada.
- Por lectura, sin verlo: si el modelo escribe un texto y en la MISMA
  respuesta llama a `terminar` con ese mismo texto de resumen, también sale dos
  veces (`textoFin` se emite antes de mirar las llamadas). Si tu arreglo lo
  cubre sin más, con su prueba; si pide otra cosa, no lo persigas: apúntalo en
  `pendiente_para_el_usuario`.
- `npm run todo` en verde, y `CLAUDE.md` sin ninguna frase que tu cambio deje
  falsa.

**La ventana:** tocar `src/ventana/ventana.ts` es parte del arreglo, pero las
pruebas no la cubren (`npm run tipos` sí la compila) y aquí no puedes abrirla.
Pon en `sin_demostrar` qué hay que mirar en ella: la persona la abrirá contra
un proveedor de mentira después de fusionar.

**No toques** el servidor, la caja ni `repasar` (ya enseña el texto una vez).
Tampoco el cálculo de `mensajeDelTurno` ni `podar`: hay otro bug ahí, y va en
la tarea siguiente.
