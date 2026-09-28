# Al reabrir una conversación, el cierre sale dos veces

**Qué pasa** [MEDIDO el 28-09-2026 en la ventana, contra un proveedor de
mentira]: si una respuesta del modelo trae un texto Y llama a `terminar` con
ese mismo texto de resumen, en vivo se ve una vez (lo arregló la tarea
`cierre-repetido`, commit `a578e1a`), pero al reabrir la conversación desde la
barra lateral el texto sale dos veces seguidas. Se vio con el texto
«CIERRE-TRES: …»: `document.body.innerText` lo contaba una vez en vivo y dos
al reabrir.

**De dónde sale**, leyendo el código (compruébalo): `repasar`
(`src/sesion.ts` ~315–360) convierte el historial guardado en los eventos que
pinta la ventana. Por cada mensaje `assistant` emite un `textoFin` con su
`content` (~328) y, por su llamada a `terminar`, otro `textoFin` con el
`resumen` (~342), sin mirar si son el mismo texto. En vivo la regla es otra:
`src/bucle.ts` (~1464, la rama de `terminar`) marca el `fin` con
`resumenYaEnsenado` cuando el resumen, recortado, es igual al texto de la
MISMA respuesta, y las caras no lo repiten.

**Listo cuando:**
- Hay pruebas de `repasar` en `pruebas/sesion.test.ts` (ya lo prueba ahí),
  vistas en rojo antes del arreglo y rotas a propósito después:
  1. un `assistant` con texto y `terminar` con ese mismo resumen (también con
     espacios de más alrededor): sale un solo `textoFin`;
  2. texto y `terminar` con un resumen DISTINTO: salen los dos, como ahora;
  3. `terminar` sin texto: su resumen sale, como ahora; y el cierre con texto
     sin `terminar`, una vez, como ahora.
  La 2 y la 3 seguramente ya pasan con el código viejo: son guardianes, dilo.
- La regla de `repasar` es la MISMA que la de vivo: lo que en vivo sale una
  vez, al reabrir también, y al revés. Si conviene sacar la comparación a una
  función que usen los dos, es decisión tuya (reversible): apúntala en
  `decisiones`.
- Por lectura, sin verlo: un texto en una respuesta que también llama a
  herramientas, y `terminar` con ese mismo texto en la SIGUIENTE respuesta,
  sale dos veces en vivo y al reabrir. No lo persigas salvo que tu arreglo lo
  cubra sin más en las DOS caras, con sus pruebas; si no, apúntalo en
  `pendiente_para_el_usuario`. Arreglarlo en una cara y no en la otra no vale.
- `npm run todo` en verde, y `CLAUDE.md` sin ninguna frase que tu cambio deje
  falsa.

**La ventana:** no hace falta tocarla, pinta lo que le da `repasar`. Pon en
`sin_demostrar` lo que hay que mirar: reabrir un hilo con los tres casos de
arriba y ver cada texto una vez. La persona lo mirará contra un proveedor de
mentira después de fusionar.

**Órdenes de Bash:** una por llamada. Si en una orden compuesta (`;`, `&&`,
`|`) alguna parte no está permitida se niega entera, y `echo` no lo está. Guarda
la salida en `.borrador/` y léela con `Read` o `Grep`.

**No toques** el servidor, la caja ni la jaula, ni en `repasar` la parte de
los puntos (`for (const { punto, mensaje: de } of puntos)`), que es de la
tarea `podar`. Que al reabrir no salgan «Hecho» ni la línea de tokens es a
propósito (el historial no guarda lo que costó): no lo cambies.
