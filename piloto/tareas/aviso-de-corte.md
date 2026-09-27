# El aviso de corte le atribuye al modelo un turno muerto de otro

**Qué pasa** [visto con GLM 5.3 por NVIDIA, 27-09-2026, sobre `dist/` con el
arreglo del aviso de cambio de modelo ya fusionado]: GLM 5.3 contesta; se cambia
a un modelo cuyo turno muere sin contestar (dio 404); se vuelve a GLM 5.3. El
mensaje siguiente ya no lleva un aviso de cambio de modelo falso (eso se arregló
en `9b27677`), pero sí `TRAS_UN_CORTE.error`: «(Tu turno anterior se corto por
un fallo al hablar con el modelo antes de que acabara. Lo que llegaste a hacer
sigue en el disco.)». Ese turno no era de GLM 5.3, y no hizo nada. GLM dudó de
su propia respuesta de antes: «No puedo asegurarlo: la respuesta anterior
("uno") pudo escribirla otro modelo, porque me consta que ese turno se cortó
por un fallo…».

**De dónde sale**, leyendo el código (compruébalo): `corte` en `src/bucle.ts`
guarda CÓMO acabó el turno (`"usuario"` o `"error"`), no con qué modelo ni si
llegó a tocar algo; `turnoEnMarcha` antepone `TRAS_UN_CORTE[this.corte]` sin
mirar si el modelo que contesta ahora es el del turno cortado. Lo mismo con
`TRAS_UN_CORTE.usuario` («El usuario interrumpió tu turno anterior…»). El corte
viaja en el hilo guardado (`estado.corte`), así que retomar un hilo lo arrastra
igual.

**Listo cuando:**
- Hay pruebas en `pruebas/bucle.test.ts` que reproducen el caso de arriba (un
  turno de otro modelo que muere, y se vuelve al de antes), vistas en rojo antes
  del arreglo y rotas a propósito después. Y otra con el corte hecho por el
  MISMO modelo que contesta: ahí el aviso de ahora es verdad y tiene que seguir
  saliendo.
- El aviso no le dice al modelo que un turno era suyo si era de otro, ni que
  «lo que llegaste a hacer sigue en el disco» si ese turno no llegó a tocar nada
  (mira cómo sabe el bucle si un turno pudo tocar algo: `pudoTocar`). Qué dice
  exactamente en cada caso es decisión tuya (reversible): apúntala en
  `decisiones`.
- Retomar un hilo cuyo último turno se cortó con otro modelo tampoco miente.
  Los hilos ya guardados no llevan el dato nuevo: que sigan funcionando como
  hasta ahora, sin romperse al leerlos.
- `npm run todo` en verde, y `CLAUDE.md` sin ninguna frase que tu cambio deje
  falsa.

**No toques** la ventana (`src/ventana/`) ni el servidor: el bug es del motor.
Tampoco el cálculo de `mensajeDelTurno` ni `podar`: hay otro bug ahí, y va en
otra tarea después de esta.
