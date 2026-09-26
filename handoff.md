# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (25-09 por la noche, de
las 18:36 a las 22:20 más o menos, justo después de la de la tarde; los
commits: `a62cbdd` a las 19:06, `b9ff10f` a las 22:10 y `e0e0b58` a las 22:15,
hora −05:00 [VERIFICADO: `git log --date=iso` y `Get-Date`]). El usuario la
cerró diciendo «tenés 384k de token de contexto» (no se comprobó si eran los
gastados o los que quedaban); lo que falta va a una sesión nueva (§3).

**Último commit con código: `b9ff10f`** (el selector Auto / Plan). Antes,
`a62cbdd` (recordar la carpeta y el modelo). Rama `master`. Este documento
entró en `e0e0b58`, con la corrección de unas fechas (§5) y una línea de
`CLAUDE.md`, y se subió con el sí del usuario [VERIFICADO: `a62cbdd..e0e0b58
master -> master`]. **Luego se releyó contra la máquina y se corrigió** en un
commit aparte (lo que se daba por cierto y no lo era; el usuario dijo «sí,
corrige»): su push va con el sí del usuario, y si `git status -sb` dice
«ahead», no se hizo. Sin stash [VERIFICADO al empezar y al cerrar]. Ninguna
otra sesión tocó `master` mientras tanto [VERIFICADO: `git fetch` + `git
status -sb` antes de cada commit].

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy, dos de las tres funciones de la fase 6 (§3).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show a62cbdd b9ff10f`); el handoff anterior,
`git show afe803d:handoff.md` (y los de antes, desde ahí).

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 510 pasan, 3 saltadas (513), 21 archivos, sin `error TS`,
  código 0, 205 s [VERIFICADO: `npm run todo` con el código de `b9ff10f`, 713
  MB libres al empezar; mientras corría cambié un comentario de
  `src/bucle.ts`, cosa que `CLAUDE.md` prohíbe]. En `e0e0b58` solo cambiaron
  comentarios y textos de prueba (las fechas, §5), y **no se pasó la batería
  entera**: los tipos, `construir` y la suite `recuerdo` (16/16)
  [VERIFICADO]. Los 513 en el último commit se deducen; no se midieron. Al
  empezar la sesión: 475 + 3 (478), código 0, en la segunda batería; la
  primera dio el aborto nativo en `servidor.test.ts` con 512 MB libres (sola,
  30/30) [VERIFICADO].
- **La app arranca con la carpeta y el modelo de la última vez** (`a62cbdd`,
  `src/recuerdo.ts`) [VERIFICADO: 16 pruebas en rojo antes del código, 17
  roturas 17/17, y la app compilada de extremo a extremo en 9 casos con clave
  falsa y un proveedor inexistente: `--dir`/`--modelo`/variable de esa vez
  mandan, el `.env` va por debajo de lo guardado, un modelo por proveedor,
  carpeta borrada → `trabajo` con nota, archivo roto → se dice y se rehace, la
  clave en ningún sitio]. **Con uso de verdad:** tras la app del usuario,
  `%LOCALAPPDATA%\escuadron\recuerdo.json` guarda `escuadron-v2\trabajo` y
  `z-ai/glm-5.3` para NVIDIA [VERIFICADO]. **Que al reabrirla sin nada lo use,
  solo con la app compilada en pruebas**, no con el usuario. **Ojo: con
  `ESCUADRON_MODELO` puesta al lanzar, manda ella y el modelo guardado no se
  usa** (así es la decisión de §2). La receta de NVIDIA de `CLAUDE.md` la
  ponía, y el vigía de §5 también: siguiendo la documentación, parecía que
  recordar el modelo no funcionaba. `CLAUDE.md` ya lo dice.
- **El selector «Auto / Plan»** (`b9ff10f`) [VERIFICADO: 16 pruebas, en rojo
  antes del código salvo 2 de control; 18 roturas 18/18; la ventana en el
  panel contra un proveedor de mentira: en Plan, `escribir_archivo` sale
  «falló» y no se crea; de vuelta en Auto, la nota «Desde aquí, modo Auto» en
  el hilo, el modelo recibe «(Cambio de modo: … ya puedes escribir…)» y
  escribe; con teclado, el foco va a la opción marcada, las flechas mueven,
  Enter elige y el foco vuelve al botón]. En móvil (375 px) el menú se salía
  126 px por la izquierda; arreglado y medido con `getBoundingClientRect`
  (menú de 55 a 359 px) [VERIFICADO].
- **La app con NVIDIA y GLM 5.3, abierta para el usuario con un vigía**
  [VERIFICADO: `vigia.txt`]: de 19:34:45 a 20:10:14, 35,5 min, `ExitCode=0`,
  stderr vacío, y `registro.log` sin crear (ni un error ni un aviso). El
  usuario: «funciona maso», y luego «creo que sí quedó bien de verdad».
- **Lo de antes sigue** [MEDIDO el 25-09 por la tarde, ver `git show
  afe803d:handoff.md` §1.1]: los cierres de turno de `b9bbea3` y `ed8146e`, el
  nombre, la comprobación del modelo de arranque, `registro.log`.

**No funciona, o sin comprobar:**
- **El CI de `a62cbdd`, `b9ff10f` y este commit: sin mirar.** La sesión de
  GitHub del panel ya no estaba iniciada (el repo privado da «Page not
  found») [VERIFICADO]; el usuario eligió mirarlo al final y cerró antes.
- **El modo Plan con un modelo de verdad: nunca.** En el hilo del usuario
  (`20260926-003613-fe10`, que es el 25-09 a las 19:36: el id va en UTC) los
  13 turnos fueron en Auto, casi todos charla [VERIFICADO: 12 mensajes del
  usuario, uno juntado tras el turno cortado de flash, ningún aviso de cambio
  de modo, y `soloPlan: false` en el estado]. **`CLAUDE.md` pide una prueba
  corta con NVIDIA, sin preguntar, cuando se toca lo que se le dice al modelo
  (`b9ff10f` lo toca), y no se hizo:** apliqué a toda la sesión el «sin gastar
  API» que el usuario puso solo para la verificación del principio. Se le
  ofreció al final y no contestó.
- **Bug nuevo, sin arreglar ni prueba: el aviso de cambio de modelo miente si
  el modelo de en medio no llegó a contestar.** En ese hilo: GLM 5.3 →
  `glm-5.3-flash` (su turno se cortó sin respuesta) → GLM 5.3. El mensaje
  siguiente llevó las dos notas, y la segunda dice que «las respuestas
  anteriores del asistente las escribió» flash, que no escribió ninguna
  [VERIFICADO: el mensaje de usuario del hilo]. Sale de `cambioDesde`
  (`cambiarModelo` y la nota de `turnoEnMarcha`). [SUPUESTO, leyendo el
  código: también al `retomar` un hilo cuyo último turno murió con otro
  modelo, porque `estado()` guarda `modeloActual`. No se ha visto.]
- **Retomar en el otro modo un hilo de antes de `b9ff10f` no avisa**: no guarda
  el modo, y no se sabe cuál era. A propósito.
- **Un modelo guardado que da 404 sigue guardado** hasta que se elige otro: el
  aviso de modelo vetado sale en cada arranque. Mío; se le dijo al usuario y
  no contestó (§7).
- **Del hilo del usuario, sin tocar:** «mira los cambios que te hemos hecho»
  hizo que el agente corriera `git diff` del repo entero (la carpeta `trabajo`
  está dentro de `escuadron-v2`) y el usuario lo cortó.
- **De antes, sin tocar** (ver `git show afe803d:handoff.md` §1.1 y §4):
  Nemotron no termina la landing (decisión: se deja), los `? Error` de
  Nemotron, el 127 del 24-09, lo nunca mirado de la ventana (menú de la
  carpeta con un clic humano en el selector de Windows, Ctrl+K, «Ver más») y
  el reloj «Esperando al modelo» con un modelo de verdad.

### 1.2 Lo que cambió en esta sesión

| Commit | Archivos | Qué hace |
|---|---|---|
| `a62cbdd` | `recuerdo.ts` (nuevo), `app.ts`, `servidor.ts`, `recuerdo.test.ts` (nueva), `servidor.test.ts`, `aislamiento.test.ts`, `CLAUDE.md` | La app arranca con la carpeta y el modelo de la última vez; `alCambiar` del servidor los guarda al arrancar y en cada cambio |
| `b9ff10f` | `sesion.ts`, `servidor.ts`, `bucle.ts`, `hilos.ts`, `eventos.ts`, `ventana/{ventana.ts,index.html,estilo.css,espera.ts}`, 4 archivos de pruebas, `CLAUDE.md` | `Sesion.cambiarModo`, `/api/modo` y el evento `modo`; el servidor pone el modo a cada sesión que nace; `notaDeCambioDeModo`; el hilo guarda `soloPlan`; el selector en la ventana |
| `e0e0b58` | `handoff.md`, las fechas en 4 archivos y en `CLAUDE.md`, y una línea más de `CLAUDE.md` | §5 |
| (este) | `handoff.md`, `CLAUDE.md` | Lo que se daba por cierto y no lo era, releído contra la máquina |

Pruebas: de 478 a 513 (+16 `recuerdo`, +3 y +5 `servidor`, +6 `bucle`, +4
`sesion`, +1 `hilos`).

**Fuera del repo:** nada. La skill `agente-herramientas` no se tocó.

---

## 2. Decisiones de esta sesión

Del usuario, salvo donde se dice:

- **Saltar a la fase 6** antes que la 5 («para ir a las fase 6»), y dentro de
  ella, la 1 y la 2. El CI, al final.
- **«A mano» es lo de esa vez:** `--modelo`, `--dir` o `ESCUADRON_MODELO`
  puesta al lanzar. El `ESCUADRON_MODELO` del `.env` va por DEBAJO de lo
  guardado. *Descartado:* que el `.env` mande (desde `escuadron-v2`, que lo
  trae, nunca se usaría lo guardado).
- **Un modelo recordado por proveedor**, por su `OPENAI_BASE_URL`.
  *Descartado:* uno solo, el último.
- **El Auto / Plan quedó bien así** («creo que sí quedó bien de verdad»). Se
  le propusieron cuatro pulidos (§3) y descartó la pregunta sin elegir.
- **Míos:** guardar el recuerdo al arrancar y en cada cambio, no al cerrar (la
  app puede morir sin cerrarse); que el servidor imponga el modo a cada sesión
  nueva (es un cerrojo); avisar al modelo del cambio de modo (con el de modelo
  hubo confusión medida; con el modo, no se ha medido); y los textos del modo
  plan, «fuera del modo plan» en vez de «sin --plan».
- **Siguen en pie** las de `CLAUDE.md` y las de `git show afe803d:handoff.md`
  §2 (Nemotron se deja así, `max_tokens` no se sube, las claves de Token Harbor
  y UnoRouter no se rotan, nada en la ventana que no funcione, el aspecto es la
  maqueta del usuario, commits y push con su sí).

---

## 3. Qué falta, por prioridad

1. **Mirar el CI** de `a62cbdd`, `b9ff10f` y el de este commit. Pide que el
   usuario inicie sesión de GitHub en el panel. Unos 5 min.
2. **Fase 6.3: deshacer desde la ventana.** [DESCONOCIDO: la forma.]
   Preguntarla ANTES de tocar nada; se le ofrecieron dos ejemplos (un botón en
   cada punto de retorno del hilo, o una lista de puntos para elegir). Toca
   `servidor.ts`, `ventana.ts` y `puntos.ts`, y reescribe archivos del
   usuario: esfuerzo Extra, o máximo si se diseña a la vez (así se le dijo).
3. **El bug del aviso de cambio de modelo** (§1.1), con prueba en rojo
   primero. Pequeño.
4. **Fase 5, probar con cosas de verdad** (ver `git show afe803d:handoff.md`
   §3): los `? Error` de Nemotron con el proxy, y lo nunca mirado de la ventana
   con los clics del usuario. Con el vigía (§5).
5. **Pulidos del Auto / Plan propuestos, sin decidir:** un botón «Hacerlo» al
   acabar un turno en Plan (pasa a Auto y le dice que siga su plan, como el
   «¿procedemos?» de Claude Code); Shift+Tab para alternar; y una prueba de
   Plan con GLM (unas pocas llamadas a NVIDIA).
6. **Fase 7, Electron.** Días. Antes, medir la RAM: si no cabe en 4 GB, no se
   empieza. Instalarlo pide permiso.
- **Sin decidir, de antes:** el banco de verdad (10–15 tareas, N=5), las ideas
  de `notas/autocritica-del-agente.md`, y subir las acciones de Node 20 en
  `pruebas.yml` (y mirar el primer run tras el 19-10-2026, Ubuntu 26).

---

## 4. Bugs abiertos

- **El aviso de cambio de modelo con un turno muerto en medio** (§1.1). Nuevo.
- **Nemotron no termina la landing**, **los `? Error` de Nemotron** y **el
  127**: sin tocar. Detalle en `git show afe803d:handoff.md` §4 y los que cita.

---

## 5. Trampas nuevas y recetas

Lo permanente ya está en `CLAUDE.md`. Aquí, lo de hoy:

- **El id de un hilo va en UTC, y aquí son 5 horas menos.** El hilo
  `20260926-003613-fe10` es del 25-09 a las 19:36. Por mirarlo, escribí
  «26-09» en comentarios, una prueba, `CLAUDE.md` y el mensaje de commit de
  `a62cbdd` («Precisado con el (26-09)»); todo era el 25-09. El
  código y las pruebas ya van corregidos en el commit de este documento; los
  mensajes de commit no se reescriben. **La fecha de hoy la dice el sistema
  (`Get-Date` en PowerShell), no un id.** El `date` de Git Bash da la misma
  hora que PowerShell y que git; solo la etiqueta de la zona sale rara
  (`HPS`) [VERIFICADO: 22:18 y 22:19, −05:00]. Primero escribí que daba otra
  hora: era el tiempo que había pasado entre una mirada y otra.
- **Un guion con barras invertidas o `${…}` no se pasa por heredoc ni por
  `node -e`:** [VERIFICADO, hoy] el JSON de las roturas llegó con `\\` hecho
  `\`, y un `String.raw` también sustituye `${…}`. Dos roturas «no casaban» por
  eso, no por el código. Escribe el guion con la herramienta de escribir
  archivos, o saca la cadena del propio fuente (como `arreglar-s4.cjs`).
- **El panel del navegador:** una captura justo después de un
  `javascript_exec` o de cambiar el tamaño puede salir vieja o encogida
  [VERIFICADO, hoy: el menú abierto no salía, y a 375 px la app se veía de
  ~280]. Mide con el DOM (`hidden`, `getBoundingClientRect`, `innerWidth`) y
  saca la captura sola después.
- **Lanzar un `.ps1` propio sin tocar la política de ejecución:**
  `Start-Process powershell -WindowStyle Hidden -ArgumentList
  '-NoProfile','-EncodedCommand',<base64 UTF-16 del guion>`. La política solo
  mira archivos.
- **Recetas.** Sus guiones están en el scratchpad de esta sesión
  (`%TEMP%\claude\C--Users-samuel--claude\178a5830-…\scratchpad`) y se
  perderán:
  - *Roturas a propósito*: `romper.cjs <roturas.json>`, desde la raíz del
    repo. Cada rotura: `{archivo, busca, pon, suite, nombre}`, con `linea`
    opcional para líneas repetidas. Se niega si `busca` casa en más de una,
    corre la suite, restaura y compara los bytes.
  - *La app compilada, de extremo a extremo*: `e2e-recuerdo.cjs`. La lanza
    `--sin-ventana` con `LOCALAPPDATA` de usar y tirar, una clave falsa y
    `127.0.0.1:9`, lee la cabecera y la mata.
  - *El proveedor de mentira para la ventana*: `ventana/falso.cjs <puerto>`.
    `/models` con dos, la comprobación sin stream, y en stream: con «crea»
    intenta escribir `prueba.txt`; tras un `tool`, cierra con texto; si no,
    repite el modo que le dice el sistema y la nota de cambio de modo.
  - *El vigía de la app del usuario*: `app-vigia/vigia.ps1`, lanzado con
    `-EncodedCommand` (arriba). Lee `NVIDIA_API_KEY_MUSE` de `..\escuadron\.env`
    sin imprimirla, pone GLM 5.3 y NVIDIA, arranca `dist/app.js --dir
    escuadron-v2\trabajo` con `--report-on-fatalerror`, y apunta en `vigia.txt`
    la hora, el `ExitCode` y los minutos. Usa el `LOCALAPPDATA` de verdad.
    **Pone `ESCUADRON_MODELO` y pasa `--dir`, así que no prueba el
    recuerdo**: para eso, quita las dos (NVIDIA ya tiene `z-ai/glm-5.3`
    guardado).

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo mismo que en `git show afe803d:handoff.md` §6, y además:

| Qué | Dónde |
|---|---|
| La carpeta y el modelo de la última vez | `%LOCALAPPDATA%\escuadron\recuerdo.json` (hoy: `trabajo`, y `z-ai/glm-5.3` para NVIDIA) |

- **El `.env` de `escuadron-v2` trae `OPENAI_API_KEY`, `OPENAI_BASE_URL` y
  `ESCUADRON_MODELO`** [VERIFICADO: solo los nombres, con `grep -o
  '^[A-Za-z_]*='`; los valores no se abrieron].
- **Máquina:** de 512 a 713 MB libres hoy [VERIFICADO].
- **NVIDIA:** la usó el usuario, 35 min con GLM 5.3 y un rato con
  `glm-5.3-flash`. Mías, una: la comprobación de arranque (1 token) que hizo
  la app al abrírsela. Todas las demás pruebas fueron contra un proveedor de
  mentira o uno inexistente.
- **GitHub:** la sesión del panel ya no está iniciada [VERIFICADO].
- [DESCONOCIDO, de antes: si la cuenta de Token Harbor sigue sirviendo; si la
  clave de NVIDIA pegada en el chat el 23-09 es `NVIDIA_API_KEY_MUSE`; el cupo
  de NVIDIA.]

---

## 7. Preguntas abiertas

- [DESCONOCIDO: la forma de «deshacer desde la ventana».] Preguntarla antes de
  la fase 6.3.
- [DESCONOCIDO: qué fue lo que sintió «más o menos»]; descartó la pregunta y
  dijo que quedó bien.
- [DESCONOCIDO: si quiere alguno de los pulidos del Auto / Plan (§3.5).]
- [DESCONOCIDO: si un modelo guardado que da 404 debe borrarse solo.]
- [DESCONOCIDO: si se hace la prueba de Plan con GLM.]
- **De antes:** si el banco de verdad va como fase propia, la clave de
  OpenRouter, el reloj «Esperando al modelo», el 127 del 24-09, la licencia de
  la ilustración, la RAM de Electron, qué traer de Codex, qué modelos de
  NVIDIA saben usar herramientas.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -5   # al dia con origin; arriba la correccion del handoff, e0e0b58, b9ff10f y a62cbdd
   npm.cmd run todo                                  # 513 pruebas, 21 archivos: 510 passed | 3 skipped
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **Preguntar al usuario por dónde sigue** (§3): el CI (con su sesión de
   GitHub), la forma del deshacer para la fase 6.3, o la fase 5.

---

*25 de septiembre de 2026, por la noche. Último commit con código:
**`b9ff10f`**. Este documento entró en `e0e0b58` y su corrección va en el
commit siguiente, que no puede llevar su propio hash.*
