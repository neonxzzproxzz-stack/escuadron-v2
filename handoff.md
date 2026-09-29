# Handoff — escuadron v2 (TypeScript)

**Sin compactación de contexto en esta sesión.** Sesión del 28-09 (desde las
22:20) al 29-09 (hasta pasadas las 01:38 [VERIFICADO: `date`]), −05:00, con
Opus 5.5. Empezó verificando el handoff anterior (`effd0a1`); después fue solo
la ventana, a petición del usuario y con capturas de la app de Claude como
modelo. El piloto no se tocó.

**Último commit con código: `94cedd3`** (29-09 01:10 [VERIFICADO: `git log
--format=%cd`]). **Subido hasta `bfcd3d5`**. Sin subir: `94cedd3`, `6201dcd`
(un primer handoff de esta sesión, de las 01:11) y el commit que lleva este
documento [VERIFICADO: `git status -sb`, «ahead 2» antes de ese commit]. Este
handoff no llegó a commitearse al primer intento: el clasificador del modo
automático cortó el turno antes (§5). Sin stash y solo `master` [VERIFICADO:
ni `refs/stash` ni otras ramas en `.git/refs` ni en `packed-refs`].

**Rumbo (usuario, 23-09 y 26-09):** una app de escritorio para Windows, como la
de Claude, y que escuadron dirija a Claude Code (más adelante Codex y Cursor)
para que trabaje solo, al final también de noche: el piloto, `src/piloto/`.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Comprobado en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | Comprobado en una sesión anterior; no se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

Reglas, comandos y trampas permanentes: **`CLAUDE.md`**. La historia: `git
log`; el porqué de cada cambio, en su commit y en los comentarios del código.

---

## 1. Estado

### 1.1 Qué funciona

- **La batería sobre `94cedd3`:** 687 pasan, 4 saltadas (691), 28 archivos,
  385 s [VERIFICADO: `npm run todo`, justo antes del commit `94cedd3`; la app,
  cerrada al empezar]. La corrida anterior dio 2 rojos por plazo en
  `pruebas/cli.test.ts` (§5); esa suite sola pasó (27 + 2 saltadas) y la
  batería repetida salió limpia [VERIFICADO].
- **El CI de lo subido:** la #42 (`effd0a1`) y la #43 (`bfcd3d5`) en verde. La
  #42: Linux con Node 22.13 y 24, 676 pasan + 2 saltadas; Windows con 24, 674
  + 4; 3 min 11 s [VERIFICADO: el resumen de la corrida en el navegador, al
  empezar la sesión]. Solo avisa de que `ubuntu-latest` pasa a Ubuntu 26 desde
  el 19-10.
- **El punto de partida del piloto:** `node dist/piloto/cli.js --lista` da las
  5 tareas (aviso-de-corte, aviso-modelo, cierre-repetido, podar,
  reabrir-repetido), y `node banco/lectura/comprobar.js` falla como debe: 2
  casos mal (descuento 50 % y 100 %), código 1 [VERIFICADO, 28-09 22:23].
- **`dist/` tiene el código de `HEAD`** [VERIFICADO: `npm run construir`, salida
  0, tras el último cambio de `src/` (quitar lo de asomar el lateral); después
  solo cambiaron `handoff.md` y `CLAUDE.md`].
- **Lo nuevo de la ventana (esta sesión)**, mirado contra un proveedor de
  mentira y con datos aparte (§6, las recetas) [VERIFICADO]:
  - **El botón del lateral (◫), como el de Claude**, siempre a la vista. En
    ancho pliega y despliega con animación (la columna pasa de 272 px a 0; a
    los ~100 ms iba por 84 px); en estrecho abre el cajón de antes, con su
    estado aparte (plegar en ancho, estrechar, abrir y cerrar el cajón y
    ensanchar lo deja plegado). El icono lleva el panel relleno si el lateral
    se ve, y va 2 px más abajo para quedar a la altura del título: filas 23–37
    frente a 23–35 de las letras
    [VERIFICADO: captura a escala 1 y píxeles contados].
  - **«Local» y la carpeta (los chips de encima de la caja), solo antes del
    primer mensaje.** Conversando se esconden y el chat gana 38 px; el aviso del
    modo Plan se queda; retomar una conversación también los esconde.
  - **El menú ⋯ de cada conversación, con «Cambiar nombre» y «Eliminar».** Los
    tres puntos salen al pasar el ratón por la fila y en la abierta; el clic
    derecho abre el mismo menú donde está el puntero; Escape lo cierra y el
    foco vuelve a los tres puntos. El nombre se cambia en la misma fila con
    Enter y, si es la abierta, cambia el título de arriba. Eliminar pregunta
    en un `<dialog>` centrado, con el foco en «Cancelar»; Escape y un clic
    fuera cancelan, un clic dentro no, y su Escape no llega a la ventana (allí
    detendría el turno). Eliminar la abierta empieza otra conversación; con un
    turno en marcha, el servidor no deja (409, su prueba). Tras F5, la abierta
    sigue marcada y con su nombre (antes, una retomada perdía la marca al
    recargar).
  - **Escrito pero sin probar** [SUPUESTO: funciona como el código dice]:
    moverse por el menú con las flechas; Escape (deja el nombre de antes) y
    salir del campo (guarda) al cambiar el nombre; los tres puntos a la vista
    con el foco dentro de la fila; «Eliminar» apagado en la ventana con un
    turno en marcha en la abierta.
  - **13 pruebas nuevas** (8 en `servidor.test.ts`, 5 en `hilos.test.ts`), en
    rojo antes del código; y con cada arreglo roto a propósito, uno por vez, su
    prueba otra vez en rojo [VERIFICADO: 6 roturas, 6 rojos, fuente restaurado
    igual con `cmp`].
- **Los tres arreglos del piloto del 28-09** [MEDIDO el 28-09]: el cierre con
  texto sale una vez en vivo (`a578e1a`, visto en la ventana); los botones de
  deshacer se mueven al podar (`248b090`); reabrir no repite el cierre
  (`9714e86`). Los dos últimos, sin mirar en la ventana (§3).
- **El piloto:** tres corridas enteras el 28-09 (37, 48 y 23 min), cada una
  tras su `--ensayo` [MEDIDO el 28-09]. Cómo lanzarlo y quién fusiona:
  `CLAUDE.md` (El piloto).
- **Lo de antes** [MEDIDO del 25 al 27-09]: deshacer desde la ventana, los
  hilos retomados con sus botones, la app con la carpeta y el modelo de la
  última vez, el selector Auto / Plan, el aviso tras un turno cortado.

### 1.2 Qué no funciona, o está sin comprobar

- **El menú en la app de verdad:** el usuario la tuvo abierta con la versión
  de hoy. Sus conversaciones pasaron de 13 (28-09) a 10, con dos nuevas (por
  su id: una del 28-09 a las 22:01 y otra del 29-09 a las 00:13): faltan 5 de
  las de antes [VERIFICADO: listado de `%LOCALAPPDATA%\escuadron\hilos`]. Esta
  sesión no borró ninguna suya, y en el código solo `eliminarHilo` borra un
  hilo [VERIFICADO: `rmSync`/`unlinkSync` en `src/`; los demás son la
  herramienta `borrar` dentro de la carpeta de trabajo, el piloto y
  temporales] [SUPUESTO: las eliminó él con el menú; pudo ser a mano].
  [DESCONOCIDO: ¿fue él? ¿le funcionó también «Cambiar nombre»?]
- **El menú ⋯ en el cajón estrecho y con el dedo:** sin probar [SUPUESTO:
  funciona; el clic fuera ya cuenta el menú y el cuadro como del lateral].
- **Otra ventana abierta a la vez no se entera** de un renombrar o un eliminar
  hasta que pide la lista otra vez (al acabar un turno): no hay evento para eso.
- **La ventana con `podar` y con `reabrir-repetido`:** sin mirar (§3, paso 3).
- **El `✓` solo de la terminal, con colores:** nadie lo ha visto (las pruebas
  de la CLI van por tubería).
- **Los hilos guardados antes de `248b090` que llegaron a podarse** pueden
  traer botones colgados de otro mensaje, y no se reparan. El 28-09 no había
  ninguno [MEDIDO el 28-09: 13 hilos, ninguno pasa de 150 000 caracteres]; hoy
  no se miró.
- **Nunca probados con un modelo de verdad** [SUPUESTO]: el modo Plan y el
  reloj «Esperando al modelo»; y la receta de GLM con dos modelos que contestan
  ya no corre (NVIDIA no lista los Llama). Rehacer no sobrevive a cerrar la
  app, a propósito.

### 1.3 Lo que cambió en esta sesión (`bfcd3d5..HEAD`)

El código, `git diff --stat bfcd3d5 94cedd3`: 9 archivos, +1001 −33
[VERIFICADO]; lo demás son `CLAUDE.md` y `handoff.md`. `bfcd3d5` (CLAUDE.md
más corto y `docs/porque.md`) es de la sesión anterior, de después de su
handoff (28-09 20:39 [VERIFICADO: `git log`]): no salía en `effd0a1`.

| Archivo | Qué hace ahora |
|---|---|
| `src/hilos.ts` | `tituloPuesto` (nombre puesto a mano: una línea, hasta `TOPE_TITULO` = 100, sin caracteres de control ni de dirección), `renombrarHilo` (no toca `actualizado`: no sube en la lista), `eliminarHilo` (id contra lista blanca; para siempre) |
| `src/sesion.ts` | `hiloAbierto` (su hilo si está en disco: retomado o guardado) y `renombrar` (solo en memoria) |
| `src/eventos.ts` | `Saludo.hilo`: la conversación abierta, con su nombre, o null |
| `src/servidor.ts` | `/api/renombrar` y `/api/eliminar` (solo hilos de la carpeta de ahora, `hiloDeEstaCarpeta`), y el saludo con `hilo` |
| `src/ventana/index.html` | el botón ◫ con su icono de dos estados, el menú de cada conversación y el `<dialog>` de eliminar (los dos fuera del lateral) |
| `src/ventana/estilo.css` | el lateral plegado, el icono, los chips al conversar, los tres puntos, su menú, el campo de renombrar y el cuadro |
| `src/ventana/ventana.ts` | plegar y el cajón, el menú, renombrar, eliminar, el foco que vuelve a su fila al repintar la lista, y el título y la marca desde `Saludo.hilo` |
| `pruebas/servidor.test.ts`, `pruebas/hilos.test.ts` | las 13 nuevas |
| `CLAUDE.md` | los chips; la trampa de los escapes de dirección; el servidor de una app ya abierta (SUPUESTO); lo que se cambia de un hilo desde fuera; DevTools sin panel |
| `handoff.md` | este documento |

---

## 2. Decisiones de esta sesión

Del usuario (lo descartado aquí se le planteó a él):
- **El botón ◫ como el de Claude** (su captura).
- **Los chips, fuera al conversar** (preguntó «¿qué opinas?»; le dije que sí y
  por qué, y dijo «dale hazlo»): la carpeta ya sale en el título, «Local» no
  cambia nunca, y elegir otra carpeta a mitad saca de la conversación.
  *Descartado:* quitarlos también del inicio, donde se elige la carpeta y donde
  los puso su maqueta.
- **El icono, bajado a la altura del texto y con la raya quieta** (le ofrecí
  bajarlo «1 o 2 px»; los 2, míos, abajo).
- **El menú ⋯: «no todo, lo menos costoso y fácil»,** tras cortar él un diseño
  con todas las opciones de Claude. Qué entraba lo elegí yo (abajo).
- **Eliminar, en un cuadro centrado como el de Claude** (su captura; preguntó
  si así o como estaba). Antes preguntaba dentro del mismo menú.
- **Asomar el lateral al pasar el ratón por ◫: hecho y deshecho** («deshacer
  esto»), sin decir por qué. Era una tarjeta bajo la barra, con esperas de 180
  ms al entrar y 350 ms al salir, abierta mientras hubiera ratón, menú, nombre
  a medias o cuadro, y el clic la fijaba sin salto. No está en ningún commit.

Mías (reversibles; lo descartado aquí no se le planteó al usuario):
- **Plegar mueve la columna, y el lateral, de ancho fijo, sale entero por la
  izquierda:** sin recolocar su texto en cada fotograma. *Descartado:* mover
  solo el lateral y encoger la columna de golpe al final (un salto).
- **2 px y no 1:** con 2, el icono queda a ras de la «t» y centrado entre las
  mayúsculas y las minúsculas [VERIFICADO: filas contadas]. La raya quieta: se
  movía hacia el borde al plegar, y a 19 px y escala 1, en la pantalla del
  usuario, se juntaba con él [VERIFICADO: su captura, ampliada].
- **Del menú, solo cambiar el nombre y eliminar.** *Descartados:* Fijar y
  Archivar (piden un campo en el hilo que la sesión guarde en memoria, y una
  sección en la lista), Bifurcar, y Marcar como no leído, Mover al grupo y
  Abrir en (escuadron no tiene «no leído» ni grupos, y abrir la carpeta no es
  de cada conversación: serían botones muertos).
- **Eliminar es para siempre, y el cuadro lo dice.** *Descartado:* un aviso
  con «Deshacer» y papelera (más caro).
- **«conversación» y no «sesión»**, y **el foco en «Cancelar»** (Claude lo
  pone en «Eliminar»): la regla de escuadron para lo que borra.
- **Eliminar la abierta la cierra:** si no, su sesión la vuelve a escribir al
  acabar el turno siguiente. **Renombrar la abierta avisa a su sesión:** si no,
  ese guardado escribía el nombre viejo encima [VERIFICADO: prueba en rojo sin
  el aviso]. La regla, en `CLAUDE.md` (Un hilo).
- **Cambiar el nombre, en la misma fila** (como el Explorador): más barato que
  otro cuadro.
- **El menú y el cuadro, fuera del lateral:** su `backdrop-filter` hace de
  marco a lo `fixed`, y el menú saldría cortado (comentario en `index.html`)
  [SUPUESTO: es lo que dice la especificación de CSS; dentro no se probó].
- **Mirar la ventana con Edge sin ventana por DevTools** cuando el panel no se
  dejó abrir (§5). *Descartado:* esperar a que el usuario lo reabriera.

---

## 3. Qué falta, por prioridad

1. **Subir `94cedd3`, `6201dcd` y el commit de este handoff**, con el sí del
   usuario, y mirar el CI (#44). Con él en verde, al retomar no hace falta
   batería.
2. **Preguntar al usuario por el menú** (§7): si eliminó él esas 5
   conversaciones y si le funcionó cambiar el nombre. Si no lo ha usado,
   mirarlo con él en su app.
3. **Mirar la ventana con los dos arreglos del 28-09 que no se han visto**,
   contra el proveedor de mentira (§6), con `npm.cmd run construir` antes:
   - `reabrir-repetido`: una respuesta con texto y `terminar` con ese mismo
     texto; al reabrir el hilo desde la barra lateral, sale una vez.
   - `podar`: tres turnos que escriben, de ~150 000 caracteres, corto y
     ~100 000 (el tercero poda el primero); al reabrir, cada «Volver a antes de
     este mensaje» bajo su mensaje, y el del turno podado, ninguno.
4. **La siguiente tarea del piloto:** una de (a), (b) o (c) (§4). Su encargo,
   sobre `master`; aprobar = commitear; subir ANTES de lanzar; `--ensayo`,
   lanzar, y no subir nada hasta el informe (`CLAUDE.md`, El piloto). **Sin la
   frase «`echo` no está permitido»** que llevan `podar.md` y
   `reabrir-repetido.md`: no está demostrada (§7); basta «una orden por
   llamada».
5. **La noche:** el criterio acordado eran 3 tareas de día bien juzgadas, y van
   5 (2 del 27-09 y 3 del 28-09) [MEDIDO el 28-09]; la única mal juzgada fue
   por un push a mitad de corrida. Falta que el usuario decida (§7).
6. **Pequeños:** `git merge-base` no está en `PERMITIDAS` (el piloto lo pidió
   en `podar` y sacó la base de `git log`) [SUPUESTO: añadirlo ahorra una
   negativa]; Ubuntu 26 en el CI desde el 19-10 (si ese día sale rojo en Linux,
   mirar eso primero).
7. **De antes, como estaban:** un banco que hoy falle (10–15 tareas), la shell
   y los «ojos», la Fase 5, los pulidos de Auto / Plan, Electron (antes, medir
   la RAM), las ideas de `notas/autocritica-del-agente.md`; y más opciones del
   menú ⋯ si las pide.

---

## 4. Bugs abiertos

Ninguno con error literal: nadie los ha visto pasar. Los tres primeros los
apuntó el piloto el 28-09 leyendo el código [SUPUESTO]:
- **(a) Texto en una respuesta y `terminar` con ese mismo texto en la
  SIGUIENTE:** sale dos veces, en vivo y al reabrir, porque
  `resumenRepiteElTexto` (`src/bucle.ts:273`) solo compara con la misma
  respuesta. Una prueba guardiana (`pruebas/sesion.test.ts:444`) exige que las
  dos caras salgan igual: arreglarlo en una sola la pone en rojo [VERIFICADO:
  las dos existen, 29-09].
- **(b) Un `terminar` frenado por código sin correr:** en vivo sale «terminar ·
  sin ejecutar» con el aviso del freno; al reabrir, `repasar` enseña su
  resumen como texto, y no el freno.
- **(c) Un `terminar` sin `resumen`** (o con argumentos que no son JSON): en
  vivo, «(sin resumen)» bajo «Hecho»; al reabrir, nada.
- **El aviso de corte del mismo modelo, cuando no respondió:** tiene la
  ambigüedad que confundió a GLM [SUPUESTO: nadie lo ha probado con un modelo
  de verdad].
- **Los hilos del 25 al 27-09 con un turno muerto tras cambiar de modelo**
  guardan en `modelo` el que no contestó [SUPUESTO]. Sin tocar: el punto o
  espacio final de un nombre, Nemotron y sus `? Error`, el 127 del 24-09.

---

## 5. Trampas nuevas

- **El clasificador del modo automático se queda sin veredicto:** «The
  server-side auto mode classifier gave no verdict (error)…». Hoy, al cerrar,
  Bash y PowerShell fallaron 10 veces seguidas y cortó el turno antes del
  commit de este handoff: «Auto mode is unavailable: the server returned no
  safety verdict for 10 responses in a row…» [VERIFICADO]. Edit y Write
  pasaron entre medias; el 28-09 fallaron también, y un Write así no escribe
  [MEDIDO el 28-09]. Leer sigue funcionando (el estado de git salió de
  `.git/logs/HEAD` y `.git/refs`): no gastes los 10 intentos en la terminal.
- **La herramienta de edición escribe el carácter invisible de dirección en vez
  de su escape** [VERIFICADO: `cat -A`, `M-bM-^@M-.`]: en `CLAUDE.md` (Git Bash).
- **El panel del navegador no se dejó abrir otra vez:** «navigation to
  http://127.0.0.1:55988 was denied or failed», y `tabs_context` daba
  `"browserOpen": false`. Se miró con Edge sin ventana (§6; `CLAUDE.md`).
- **Con DevTools, la dirección no va en `/json/new?`:** así, la lista salió
  vacía y el guion falló con «TypeError: Cannot read properties of null
  (reading 'getBoundingClientRect')»; en blanco y luego `Page.navigate`,
  funcionó [VERIFICADO] [SUPUESTO: la llave del `#t=` se quedaba en la
  petición a DevTools; los 403 no se vieron].
- **La batería dio 2 rojos por plazo en `cli.test.ts`:** «Error: la CLI no
  termino en 25000 ms» (`--ayuda` tardó 69 s) y, detrás, «EPERM, Permission
  denied: \\?\C:\Users\samuel\AppData\Local\Temp\escuadron-cli-twTjRf» al
  borrar su carpeta [VERIFICADO]. Esa suite sola pasó y la batería repetida
  también [VERIFICADO] [SUPUESTO: carga, la regla del plazo agotado de
  `CLAUDE.md`]. [DESCONOCIDO: si la app estaba abierta durante esa corrida y
  cuánta RAM había; al acabarla, estaba cerrada y había 467 MB libres.]
- **Una app ya abierta sigue con el servidor con el que arrancó** [SUPUESTO:
  no se vio fallar, se reinició antes de probarlo]: en `CLAUDE.md` (Lo que
  corre sale de `dist/`), con cómo mirar antes que no tenga un turno en marcha.
- **Al pedir «ábreme el agente», la app ya estaba cerrada tres veces seguidas**
  [VERIFICADO: su proceso ya no existía]; una de ellas, su salida decía
  «Ventana cerrada. Hasta luego.» [VERIFICADO]. Se apaga 15 s después de
  cerrar su ventana (`CLAUDE.md`). Cómo abrirla, en §6.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

- **Variables** [VERIFICADO: los nombres, con `grep` sin los valores]:
  `escuadron-v2\.env` trae `OPENAI_API_KEY`, `OPENAI_BASE_URL` y
  `ESCUADRON_MODELO` (Token Harbor); `..\escuadron\.env`, `NVIDIA_API_KEY_MUSE`,
  `NVIDIA_API_KEY_NEMOTRON` y `NVIDIA_API_KEY_GEMMA`. Cómo se usan (NVIDIA
  gratis, qué manda sobre qué): `CLAUDE.md`. **Token Harbor está sin saldo:**
  los modelos de pago dan «402 Your Token Harbor balance is at $0»
  [VERIFICADO: `registro.log`, 28-09 22:04 a 22:06, `claude-opus-5` y
  `claude-fable-5.1`]; los `:free` contestan.
- **El `claude` de la app, su sesión y el `settings.json` del usuario:**
  `CLAUDE.md` (El piloto).
- **Datos de la app**, en `%LOCALAPPDATA%\escuadron\`: `hilos\` (10 del usuario
  [VERIFICADO: su listado]), `registro.log`, `recuerdo.json` (la última vez:
  `qwen3.8-flash:free` en `escuadron-v2\trabajo` [VERIFICADO: su línea de
  arranque]), `ventana\` (el perfil de Edge) y `piloto\corridas\` (las del 27 y
  28-09 [MEDIDO el 28-09]).
- **La app, al cerrar la sesión:** cerrada [VERIFICADO, 01:38: ningún `node
  dist/app.js` en `Win32_Process`]. Para abrirla desde una sesión, sin que
  dependa de ella: `Start-Process node dist/app.js -WorkingDirectory C:\Users\samuel\escuadron-v2
  -WindowStyle Hidden`, con la salida a un archivo (imprime la dirección con la
  llave). Si sigue viva, una ventana más: `msedge --app=<dirección>
  --user-data-dir=%LOCALAPPDATA%\escuadron\ventana`.
- **Otra sesión de Claude (`4dd3482d`)** hizo una web de barbería en
  `trabajo\index.html` (fuera del repo por `.gitignore`). Su
  `servir-maqueta.mjs` escuchaba en `127.0.0.1:49231` al empezar esta sesión
  [VERIFICADO: `Get-NetTCPConnection`], y su proceso (3824) seguía vivo a las
  01:38 [VERIFICADO: `Win32_Process`; el puerto no se volvió a mirar]. No es de
  esta sesión: no se tocó.
- **El plan del usuario:** Pro; el 28-09 a las 19:10, la ventana de 5 h al 58 %
  y la semana al 15 %, con el reinicio semanal el miércoles 30 a las 04:00
  [MEDIDO el 28-09]. [DESCONOCIDO: cómo va hoy; no se miró.]
- **Máquina:** 4 GB; entre 366 y 475 MB libres con la app y Edge abiertos
  [VERIFICADO].
- **Recetas para mirar la ventana sin gastar API** (los guiones de hoy viven en
  el scratchpad de la sesión y se perderán):
  - *Proveedor de mentira:* un servidor de Node en `127.0.0.1` que contesta
    `GET /models` (`{ object: "list", data: [{ id }] }`) y `POST
    /chat/completions`: sin `stream`, un JSON normal (la comprobación de
    `puedeUsar` pide `max_tokens: 1` y `stream: false` [VERIFICADO:
    `src/modelos.ts:73`]); con `stream`, SSE con trozos
    `chat.completion.chunk` (el texto en `delta`; `tool_calls` por índice
    [MEDIDO el 28-09; el de hoy solo mandaba texto]), un trozo final con
    `usage` y `choices` vacío, y `data: [DONE]`. Elige qué
    contestar por el último mensaje del usuario. La app, desde una carpeta de
    trabajo fuera del repo (para no cargar su `.env`): `node
    <repo>/dist/app.js --dir <carpeta> --modelo falso-1 --base-url
    http://127.0.0.1:<puerto>/v1 --sin-ventana`, con `LOCALAPPDATA` a otra
    carpeta, `OPENAI_API_KEY` cualquiera y `ESCUADRON_PRECIOS`. Al acabar, se
    paran por puerto mirando antes que son `node`; la tarea de fondo sale
    entonces con 127 (`CLAUDE.md`).
  - *Edge sin ventana por DevTools:* `msedge --headless=new
    --remote-debugging-port=9333 --user-data-dir=<suyo>`; `PUT
    /json/new?about:blank`, `Page.navigate`, `Runtime.evaluate`,
    `Input.dispatchMouseEvent` / `dispatchKeyEvent` / `insertText` y
    `Page.captureScreenshot`: unas 100 líneas con el `WebSocket` de Node 24.
    A escala 1, `--force-device-scale-factor=1` y `System.Drawing` para contar
    píxeles. Al cerrar su pestaña, la app se apaga a los 15 s.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿eliminó el usuario esas 5 conversaciones con el menú? ¿Le
  funcionó cambiar el nombre?]
- [DESCONOCIDO: ¿vuelve lo de asomar el lateral al pasar el ratón? Se deshizo
  sin decir por qué.]
- [DESCONOCIDO: ¿más opciones en el menú ⋯ (Fijar, Archivar, Bifurcar)?]
- [DESCONOCIDO: ¿se pasa a la noche? Y si sí: cómo se programa (tarea de
  Windows, `/schedule` o la app) y con qué tope por noche.]
- [DESCONOCIDO: ¿el proveedor de mentira y el guion de DevTools entran al
  repo? Hoy se rehicieron desde cero.]
- [DESCONOCIDO: cuál de (a), (b) y (c) va primero, o si antes va otra cosa.]
- [DESCONOCIDO: ¿por qué la semana del plan bajó del 83–89 % (27-09) al 7 %
  (28-09 01:31) antes del reinicio del miércoles 30? Importa para el freno del
  piloto.]
- [DESCONOCIDO: qué parte de la orden que se le negó al piloto en
  `cierre-repetido` causó la negativa. «`echo` no está permitido» no está
  demostrado, y choca con `CLAUDE.md`, que dice que Claude Code da `echo` por
  solo lectura; se mira en `permission_denials` de su flujo.]
- [DESCONOCIDO: si las sesiones de `claude -p` salen en la lista de sesiones de
  la app de escritorio.]
- [DESCONOCIDO: ¿un modelo guardado que da 404 se borra solo? ¿GLM acepta
  imágenes? Y la prueba del modo Plan con GLM y los pulidos de Auto / Plan.]

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -5
   git diff --stat 94cedd3..HEAD -- src pruebas package.json package-lock.json   # vacio = sin bateria
   npm.cmd run construir; node dist/piloto/cli.js --lista   # 5 tareas
   node banco/lectura/comprobar.js                          # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si los tres commits de hoy ya están subidos y su CI salió verde, no hace
   falta batería. Si no, pedir el sí, subir y mirar el CI. Si hace falta
   batería: `npm.cmd run todo` (691: 687 pasan y 4 saltadas), con la app y Edge
   cerrados. Otra cifra: para, el estado ya no es este.
2. **Preguntar al usuario por el menú** (§7) y, si quiere, mirarlo con él.
3. **Mirar la ventana con `podar` y `reabrir-repetido`** (§3, paso 3).
4. **Preguntarle qué va ahora:** la siguiente tarea del piloto (§4, a/b/c) o la
   noche (§7).

---

*29 de septiembre de 2026. Último commit con código: **`94cedd3`** (01:10);
este handoff, en el commit siguiente (tras `6201dcd`, el primero de hoy).*
