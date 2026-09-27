# El aviso de cambio de modelo miente si un turno murió en medio

**Qué pasa** [visto en un hilo de verdad del usuario, 25-09-2026]: GLM 5.3 →
`glm-5.3-flash` (su turno se cortó sin que el modelo contestara) → otra vez
GLM 5.3. El mensaje siguiente llevó las dos notas de cambio de modelo, y la
segunda dice que «las respuestas anteriores del asistente las escribió»
`glm-5.3-flash`, que no escribió ninguna. Al modelo que contesta se le
atribuyen respuestas de otro, que es justo lo que la nota existe para evitar.

**De dónde sale**, leyendo el código (no es un diagnóstico cerrado: compruébalo):
`cambioDesde` en `src/bucle.ts` guarda el modelo que estaba puesto al cambiar
(`cambiarModelo`), no el último que de verdad contestó; `turnoEnMarcha` lo
convierte en la nota (`notaDeCambioDeModelo`) y lo pone a null aunque el turno
muera sin respuesta; y el mensaje del turno muerto se queda el último, así que
el siguiente se junta con él y arrastra también la primera nota.

[SUPUESTO, sin ver: pasa lo mismo al `retomar` un hilo cuyo último turno murió
con otro modelo, porque `estado()` guarda `modeloActual` y `retomar` pone
`cambioDesde` con él.] Compruébalo con una prueba; si pasa, arréglalo también.

**Listo cuando:**
- Hay pruebas en `pruebas/bucle.test.ts` (o la suite que toque) que reproducen
  los dos casos —el cambio con un turno muerto en medio y, si se confirma, el
  de `retomar`—, vistas en rojo antes del arreglo y rotas a propósito después.
- La nota nunca le atribuye a un modelo respuestas que no escribió. Qué dice
  exactamente la nota en el caso del turno muerto es decisión tuya
  (reversible): apúntala en `decisiones`.
- `npm run todo` en verde, y la línea «Bug abierto (handoff §4)» de `CLAUDE.md`
  ya no dice algo falso.

**No toques** la ventana (`src/ventana/`) ni el servidor: el bug es del motor.
