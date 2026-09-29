# Handoff — escuadron v2 (TypeScript)

Sesión del 28-09 por la noche (desde las 22:20) al 29-09 (01:15, −05:00), con
Opus 5.5 y sin compactación. Hoy no se tocó el piloto: fue la ventana, a
petición del usuario y con capturas de la app de Claude como modelo.

**Último commit con código: `94cedd3`**; este handoff, en el commit
siguiente. **Subido hasta `bfcd3d5`** (CI #43 en verde). **Sin subir: esos dos
commits** (el push, con el sí del usuario). Sin stash, sin cambios sueltos,
solo `master` y un único worktree.

**Rumbo (usuario, 23-09 y 26-09), sin cambios:** una app de escritorio para
Windows, como la de Claude, y que escuadron dirija a Claude Code (luego Codex y
Cursor) para que trabaje solo, al final también de noche: el piloto.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Comprobado en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y trampas permanentes: `CLAUDE.md`.** **Historia:** `git
log`; el porqué de cada cambio, en su commit y en los comentarios del código.
**Lo que este handoff no toca sigue como en el anterior:** `git show
effd0a1:handoff.md` (el piloto, sus corridas, los bugs (a)(b)(c), la noche).

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería sobre el árbol de `94cedd3`:** 687 pasan, 4 saltadas (691), 28
  archivos, 385 s [VERIFICADO: `npm run todo`, 29-09 01:05, con la app
  cerrada]. La corrida de antes, con la app abierta y unos 400 MB libres, dio
  2 rojos por plazo en `cli.test.ts` («la CLI no termino en 25000 ms»:
  `--ayuda` tardó 69 s) y un `EPERM` al borrar su carpeta temporal; esa suite
  sola, 27 pasan + 2 saltadas, y la batería otra vez, limpia [VERIFICADO]. Es
  la trampa de `CLAUDE.md`: un plazo agotado con poca RAM es carga.
- **El CI de lo subido:** la #42 (`effd0a1`) y la #43 (`bfcd3d5`) en verde. La
  #42: Linux con 22.13 y con 24, 676 pasan + 2 saltadas; Windows con 24, 674 +
  4; 3 min 11 s [VERIFICADO: el resumen de la corrida en el navegador, 28-09
  22:25]. Solo las dos notas de Ubuntu 26 desde el 19-10.
- **El banco de lectura falla como debe:** 2 casos mal (descuento 50 % y
  100 %), código 1 [VERIFICADO, 28-09 22:23]. Era un DESCONOCIDO del handoff
  anterior.
- **Lo nuevo de la ventana**, mirado contra un proveedor de mentira con datos
  aparte (`LOCALAPPDATA` propio) [VERIFICADO, §5 la receta]:
  - **El botón del lateral (◫), el de Claude:** siempre a la vista. En ancho
    pliega y despliega con animación (la columna pasa de 272 px a 0 en 320
    ms); en estrecho abre el cajón de antes. Los dos estados van aparte:
    plegar en ancho, estrechar, abrir y cerrar el cajón y volver a ensanchar lo
    deja plegado. El icono lleva el panel relleno si el lateral se ve.
    Alineado con el título: bajado 2 px, filas 23–37 frente a 23–35 de las
    letras, a escala 1 [VERIFICADO: captura sin ventana y píxeles contados].
  - **«Local» y la carpeta (los chips de encima de la caja), solo antes del
    primer mensaje.** Conversando se esconden (el chat gana 38 px); el aviso
    del modo Plan se queda; retomar una conversación también los esconde.
  - **El menú ⋯ de cada conversación, solo con «Cambiar nombre» y
    «Eliminar».** Los tres puntos salen al pasar por la fila, con el foco
    dentro y en la abierta; el clic derecho abre el mismo menú donde está el
    puntero; flechas y Escape. Cambiar el nombre, en la misma fila (Enter
    guarda, Escape no, salir del campo guarda); si es la abierta, cambia
    también el título de arriba. Eliminar pregunta en un cuadro en el centro
    (`<dialog>`), como el de Claude, con el foco en «Cancelar»; Escape o un
    clic fuera cancelan, y su Escape no llega a la ventana (detendría el
    turno). Eliminar la abierta empieza otra; con un turno en marcha no se
    puede (409). Tras F5, la abierta sigue marcada y con su nombre: antes, una
    retomada perdía la marca al recargar.
- **Las pruebas nuevas, 13** (8 en `servidor.test.ts`, 5 en `hilos.test.ts`):
  en rojo antes del código, y con cada arreglo roto a propósito, uno por vez,
  su prueba en rojo otra vez [VERIFICADO: 6 roturas, 6 rojos, y el fuente
  restaurado igual con `cmp`].

**No funciona, o sin comprobar:**
- **Lo nuevo en la app de verdad, con sus conversaciones:** el usuario la abrió
  con la versión de hoy, pero no dijo si usó el menú [DESCONOCIDO: si cambiar
  nombre y eliminar le funcionaron con sus hilos]. Yo no renombré ni eliminé
  ninguno de los suyos.
- **El menú ⋯ dentro del cajón estrecho y con el dedo**, sin probar
  [SUPUESTO: funciona; el clic fuera ya cuenta el menú y la pregunta como del
  lateral].
- **Otra ventana abierta a la vez no se entera** de un renombrar o un eliminar
  hasta que vuelve a pedir la lista (al acabar un turno). Por diseño: no hay
  evento para eso.
- **Lo de antes, igual:** la ventana con `podar` y `reabrir-repetido` sin
  mirar, el `✓` de la terminal con colores, y el resto de §1.1 del handoff
  anterior.

### 1.2 Lo que cambió en esta sesión

| Archivo | Qué hace ahora |
|---|---|
| `src/hilos.ts` | `tituloPuesto` (el nombre puesto a mano: una línea, hasta `TOPE_TITULO` = 100, sin caracteres de control ni de dirección), `renombrarHilo` (no toca `actualizado`: no sube en la lista), `eliminarHilo` (id contra lista blanca, para siempre) |
| `src/sesion.ts` | `hiloAbierto` (el hilo en disco, retomado o guardado) y `renombrar` (solo en memoria) |
| `src/eventos.ts` | `Saludo.hilo`: la abierta, con su nombre, o null |
| `src/servidor.ts` | `/api/renombrar`, `/api/eliminar` (solo hilos de la carpeta de ahora; la abierta, con turno, 409; sin turno se cierra) y el saludo con `hilo` |
| `src/ventana/index.html` | el botón ◫, el menú de cada conversación y el `<dialog>` de eliminar (los dos fuera del lateral) |
| `src/ventana/estilo.css` | lateral plegado, el icono, los chips al conversar, los tres puntos, su menú, el campo de renombrar y el cuadro |
| `src/ventana/ventana.ts` | plegar y el cajón, el menú, renombrar, eliminar, el foco que vuelve a su fila al repintar la lista, y el título y la marca desde `Saludo.hilo` |
| `pruebas/servidor.test.ts`, `pruebas/hilos.test.ts` | las 13 nuevas |
| `CLAUDE.md` | los chips, solo antes del primer mensaje; y la trampa de los escapes de dirección (§5) |

---

## 2. Decisiones de esta sesión

Del usuario:
- **El botón ◫ como el de Claude** (su captura), y que se vea bien.
- **Los chips, fuera al conversar** («dale hazlo», tras decirle yo que sí y
  por qué: la carpeta ya sale en el título y cambiarla a mitad saca de la
  conversación).
- **El icono, bajado a la altura del texto y con la raya quieta.**
- **El menú ⋯: «no todo, lo menos costoso y fácil».** Solo cambiar el nombre y
  eliminar. Fuera, de momento: Fijar, Archivar, Bifurcar, Marcar como no
  leído, Mover al grupo y Abrir en (sin grupos ni «no leído» en escuadron no
  harían nada).
- **Eliminar, en un cuadro en el centro como Claude** (su captura).
- **Asomar el lateral al pasar el ratón por ◫: hecho y deshecho** («deshacer
  esto», 29-09 00:35). Se asomaba como tarjeta bajo la barra, con espera al
  entrar (180 ms) y al salir (350 ms), y el clic lo fijaba sin salto. No está
  en el commit. Si vuelve a pedirlo, eso era todo el diseño.

Mías (reversibles):
- **«conversación» y no «sesión»** en el cuadro, y **el foco en «Cancelar»**
  (Claude lo pone en «Eliminar»): la regla de escuadron para lo que borra.
- **Eliminar es para siempre, sin papelera ni deshacer**, y el cuadro lo dice.
- **Eliminar la abierta la cierra** (empieza otra): su sesión la volvería a
  escribir al acabar el turno siguiente. **Renombrar la abierta avisa a su
  sesión**: si no, ese mismo guardado escribía el nombre viejo encima
  [VERIFICADO: prueba en rojo sin el aviso].
- **El menú y el cuadro viven fuera del lateral:** su `backdrop-filter` hace de
  marco a lo `fixed`, y el menú saldría cortado.
- **Solo hilos de la carpeta de ahora**, como retomar: el mismo `hiloDeEstaCarpeta`.

---

## 3. Qué falta, por prioridad

1. **Subir los dos commits de hoy**, con el sí del usuario, y mirar el CI
   (#44). Con él en verde, al retomar no hace falta batería.
2. **Mirar el menú en la app de verdad**, con el usuario: renombrar una de sus
   conversaciones y eliminar una que él elija. Y el cajón estrecho con el menú.
3. **Lo que estaba** (`git show effd0a1:handoff.md` §3): mirar la ventana con
   `podar` y `reabrir-repetido`, la siguiente tarea del piloto (bugs (a), (b)
   o (c)), la noche, `git merge-base` en `PERMITIDAS`, Ubuntu 26 en el CI.
4. **Si quiere más del menú:** Fijar y Archivar piden un campo en el hilo que
   la sesión guarde en memoria, como el nombre (si no, su guardado lo borra);
   Archivar y Bifurcar la abierta, cerrarla o abrir la copia.

---

## 4. Bugs abiertos

Ninguno nuevo conocido. Los de antes, como estaban (`git show
effd0a1:handoff.md` §4): (a), (b) y (c) del cierre, el aviso de corte del
mismo modelo, los hilos del 25 al 27-09 con el modelo que no contestó, el punto
o espacio final de un nombre.

---

## 5. Trampas nuevas

- **La herramienta de edición convierte los escapes de dirección en el
  carácter invisible.** Un `\u` seguido de `202e` escrito en el código llegó
  como el carácter U+202E, y los de U+200E a U+2069 igual; hasta en `CLAUDE.md`
  al escribir la nota [VERIFICADO: `cat -A`, tres líneas de hoy y la nota].
  Se arregló con un guion que saca los caracteres de sus números
  (`escapar-bidi.mjs`, en el scratchpad). Va en `CLAUDE.md` (Git Bash cambia
  lo que le pasas).
- **El panel del navegador se cerró y no dejó volver a abrirlo** («was denied
  or failed», también sin `tabId`). Se miró la ventana con **Edge sin ventana
  por el protocolo de DevTools**: `msedge --headless=new
  --remote-debugging-port=9333 --user-data-dir=<suyo>`, una pestaña en blanco
  con `PUT /json/new?about:blank` y luego `Page.navigate` con la dirección (si
  va en `/json/new?`, la llave del `#t=` se queda en esa petición),
  `Runtime.evaluate`, `Input.dispatchMouseEvent` / `dispatchKeyEvent` /
  `insertText` (pasar por encima, clic derecho, Enter, Escape) y
  `Page.captureScreenshot`. Unas 100 líneas sin dependencias (`WebSocket` de
  Node 24), en el scratchpad (`cdp.mjs`): se perderán. Para alinear a escala
  1, `--force-device-scale-factor=1`, la captura y `System.Drawing` contando
  píxeles.
- **La app se apaga 15 s después de cerrar su ventana**, y «ábreme el agente»
  la encuentra cerrada muchas veces. Se abre desde PowerShell para que no
  dependa de la sesión: `Start-Process node dist/app.js -WorkingDirectory
  <repo> -WindowStyle Hidden` (con la salida a un archivo). Si sigue viva, una
  ventana más: `msedge --app=<dirección con la llave>
  --user-data-dir=%LOCALAPPDATA%\escuadron\ventana`.
- **Reiniciarla hace falta si cambia el servidor**, no si solo cambia la
  ventana (basta F5: se sirve de `dist/ventana/` sin caché). Antes de cerrarla,
  mirar que no tenga un turno en marcha: la primera línea de `/api/eventos`
  (el saludo) trae `ocupada`.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo de `git show effd0a1:handoff.md` §6 sigue, y además:

- **La app del usuario:** la última vez se abrió con la versión de hoy, con
  `qwen3.8-flash:free` (Token Harbor, gratis) en `escuadron-v2\trabajo`; al
  cerrar la sesión estaba cerrada [VERIFICADO, 01:00]. Token
  Harbor está sin saldo: los modelos de pago dan 402 [VERIFICADO:
  `registro.log`, 28-09 22:04 a 22:06, `claude-opus-5` y `claude-fable-5.1`].
- **Otra sesión de Claude (`4dd3482d`)** abrió la app a las 22:01 y hizo una
  web de barbería en `trabajo/index.html` (carpeta fuera del repo por
  `.gitignore`); su `servir-maqueta.mjs` seguía escuchando en `127.0.0.1:49231`
  a las 00:10 [VERIFICADO]. No es de esta sesión: no se tocó.
- **Máquina:** entre 366 y 475 MB libres con la app y Edge abiertos.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿vuelve lo de asomar el lateral? Se deshizo al probarlo; no
  dijo por qué.]
- [DESCONOCIDO: ¿más opciones en el menú (Fijar, Archivar, Bifurcar)?]
- **Las de antes** (`git show effd0a1:handoff.md` §7): la noche y su tope, el
  proveedor de mentira en el repo, cuál de (a)/(b)/(c) va primero, la bajada de
  la semana del 83 % al 7 %.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -5
   ```

   Si los dos commits de hoy ya se subieron y su CI salió verde, no hace falta
   batería. Si no se subieron, pedir el sí, subir y mirar el CI. Si hace falta
   batería: `npm.cmd run todo` (la cifra, arriba en §1.1).
2. **Mirar el menú con el usuario en su app** (§3, paso 2).
3. **Preguntarle qué va ahora:** lo pendiente de la ventana, la siguiente
   tarea del piloto o la noche.

---

*29 de septiembre de 2026, 01:15. Último commit con código: **`94cedd3`**;
este handoff, en el commit siguiente.*
