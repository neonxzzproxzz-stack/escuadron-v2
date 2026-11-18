# Lo que hace el agente, en líneas como Claude Code (diseño corto)

18-11-2026. Aprobado por el usuario en el chat («lo que propones está súper… hazlo»).

## Para qué

El usuario, con una captura de Claude Code al lado de una de escuadron: en Claude
Code lo que hace el agente es una línea gris que se despliega («Leído
real-ventana.png ›»); aquí, cada herramienta es una tarjeta con borde, chulito y
el verbo en una columna fija. Quiere lo de Claude Code «para que se vea más
limpio». Y la letra «no se ve tan bien, un poco pequeña». Añadió el brillo que
recorre el texto mientras algo corre (como en Claude Code) y «un muy buen diseño,
que no quede genérico».

## Lo medido en sus capturas (18-11)

- Claude Code: la prosa, ~15 px (la tinta de una línea ocupa 14 filas de píxeles)
  con 21 px entre líneas; las líneas grises, **del mismo tamaño que la prosa**,
  el verbo en gris 156 sobre 25 y el archivo en 239, en la letra normal.
- escuadron: la prosa, 14 px (13 filas) con 24,5 px entre líneas; las líneas
  grises, 13 px, gris 152 sobre 21 (casi el mismo gris); la ruta, en la letra del
  código y en negrita. Lo que la hacía ver pequeña es el tamaño, no el gris.

## Objetivos

1. Cada herramienta, **una línea sin caja ni chulito**: el verbo en gris, lo que
   toca en gris claro y en la letra de la ventana, las cuentas (+45 −3) en su
   color, y la flecha justo detrás del texto, que gira al abrir. Un comando con
   su descripción dice lo que hace; sin ella, `$ comando` en la letra del código.
2. **Mientras corre, el brillo recorre el texto** («Leyendo styles.css»), el
   mismo de la línea de actividad (cálido en escuadron, blanco en el oscuro). Al
   acabar, el verbo pasa a «Leyó» y las cuentas entran.
3. **Un fallo se dice en rojo** («falló», «salida 2»), sin icono; en segundo
   plano, en lavanda.
4. Abierta, lo de siempre (el recuadro del comando y su salida, el diff, la
   salida) debajo, alineado con el texto.
5. **Los grupos** («Ejecutó 2 comandos, leyó 4 archivos ›») y «Pensó ›», con la
   misma línea; abierto, un grupo enseña sus líneas con una raya fina a la
   izquierda, como una línea de tiempo. «Pensando» brilla mientras piensa.
6. **La letra**: la prosa de 14 a 15 px con el mismo paso entre líneas (de 1,75
   a 1,65: ~24,75 px); las líneas grises, al tamaño de la prosa, como en Claude;
   los tamaños menores suben un punto (13 → 14, 12 → 13) en toda la ventana.
7. «Listó .» dice «Listó la carpeta».

## No se toca

- La tarjeta del cierre («Editó 2 archivos +8») y la pregunta de permiso: en
  Claude Code también son tarjetas.
- La línea de actividad de abajo, con su estrella.
- Lo que la línea dice (verbos, cuentas, frases de grupo): solo cómo se ve.

## Anti-objetivos

- Que parezca una copia genérica: los colores y el brillo son los de escuadron
  (la chispa), no un gris plano.
- Que algo salte al acabar una herramienta (la línea no cambia de alto ni de
  sitio) o que el brillo cueste en su equipo de 4 GB: solo `background-position`
  en el texto de las líneas que corren, y quieto con `prefers-reduced-motion`.

## Caminos considerados

- **Líneas como Claude Code (el elegido)**: lo que pidió, con su captura.
- Tarjetas más finas (sin chulito, menos borde): sigue siendo una caja por
  herramienta, que es lo que no le gusta.
- Solo el grupo en línea y las de dentro en tarjeta: dentro de un grupo
  seguirían las cajas, y su captura no las tiene.

## Decisiones mías (para que las revise)

- **Espejo**: el usuario pidió el 16-11 vidrio en «lo de creó, lo que corre
  python». Las líneas ya no tienen caja, así que el vidrio pasa a lo que se ve al
  abrirlas (el recuadro del comando, el diff, la salida). Si lo quiere en la
  línea, se vuelve a poner.
- Las líneas de las herramientas van al tamaño de la prosa (15 px) y no a 14
  como dije en el chat: así lo tiene Claude Code en su captura.
- Sin icono de estado: mientras corre lo dice el brillo; al acabar bien, nada
  (como Claude); al fallar, el texto en rojo.
