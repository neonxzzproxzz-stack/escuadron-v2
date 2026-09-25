# Handoff — escuadron v2 (TypeScript)

**24 de septiembre de 2026, noche (segunda sesión del día).** Último commit con
código: **`4a46e84`** (el reloj de espera de la ventana, el vigilante del
silencio a 300 s y el aviso de respuesta cortada; §1.3). Encima, solo
documentación (este handoff y `CLAUDE.md`). Rama `master`. **Subido** con el sí
del usuario (`361946b..618c48e`, y esta corrección encima): `origin/master` =
`master`. Cada push, con un sí del usuario (`CLAUDE.md`).
**[DESCONOCIDO: qué dio el CI de estos push]**: no se miró (pide la sesión de
GitHub del usuario en el panel).

**No hubo compactación de contexto.**

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** De los tres problemas de la prueba real: el 127 no se reprodujo, pero
ya se sabe qué puede ser y cómo cazarlo; los turnos que parecían colgados eran
NVIDIA guardándose los argumentos de las herramientas, y con Nemotron eso además
impedía escribir archivos grandes (arreglado, **sin comprobar con Nemotron**); la
identidad espera una decisión del usuario.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia:** `git log`; el handoff anterior, `git show 361946b:handoff.md` (tiene
el detalle de la ventana y de la prueba con Nemotron del 24-09 por la tarde).

---

## 1. Estado

### 1.1 Comprobado en esta sesión

| Qué | Comando | Resultado |
|---|---|---|
| Repo al empezar | `git status` · `git log --oneline -5` · `git stash list` | Limpio, sin stash, `master` = `origin/master` = `361946b`. Coincidía con el handoff. Lo único que no decía: `dist/` era de las 18:18 y `src/modelos.ts` de las 20:16 (solo un comentario), así que `medir.js` se habría negado. Hoy se construyó |
| Batería al empezar | `npm run todo` | 425 pasan, 3 saltadas (428), 16 archivos, sin `error TS`, código 0, 204 s |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| **Batería al cerrar** | `npm run todo`, con todo cerrado | **438 pasan, 3 saltadas (441), 17 archivos**, sin `error TS`, código 0, 205 s. `npm run construir`: código 0 |
| Pruebas nuevas, en rojo antes del código | `npx vitest run <suites> --testNamePattern=…` | 13 (438 − 425): `espera` 6 (suite nueva; en rojo porque el módulo no existía), `servidor` 1 (`espera.js: expected 404 to be 200`), `bucle` 3, `modelo` 3. De las 6 del motor, 5 en rojo; «y una que acaba bien, no» es la guarda del caso normal y pasa desde el principio |
| Roturas a propósito | guiones en el scratchpad: una rotura por línea, su suite, `cp` + `cmp` | **17 de 17 en rojo**: `espera.ts` 8, la lista `ARCHIVOS` 1 (quitar `marcado.js`), `bucle.ts` 4, `modelo.ts` 4 |
| Qué da Git Bash con cada código de Windows | `node -e "process.exitCode = X"` y `$?`; también por `sh -c 'exec node …'` | 1→1, 3→3, 127→127, 255→255, `0xC0000005`→139, **`0xC0000409`→127**, `0xC000013A`→130, **`0xFFFFFFFF`→127**, `0xC0000017`→138. Ya está en `CLAUDE.md` |
| La muerte del 24-09 a las 19:19:50 | el registro de aquella sesión (`~/.claude/projects/C--Users-samuel--claude/ac85ee86-….jsonl`) y su scratchpad, que seguía en `%TEMP%\claude\…` | Último evento 19:19:48 (`paso` tras `editar_archivo`); la tarea murió a las 19:19:50. En ese momento Claude solo tenía un bucle de `grep` y `sleep`: **nadie la paró a mano**. Registro de Aplicación: ningún `Application Error` de `node.exe` el 24-09 (tampoco los hay de los abortos de vitest, así que su ausencia no descarta nada) |
| La app con vigía, 21 min usada por el usuario | `vigia.ps1` (§5) + un latido por `--require` | 25 turnos, 7 modelos, RSS 45–70 MB, 207–470 MB libres. **No se cayó.** Cerrada por su camino: «Ventana cerrada. Hasta luego.» y `ExitCode=0`. stderr vacío, sin informes |
| Qué manda NVIDIA y cuándo | `proxy.mjs` (§5) entre la CLI y NVIDIA; la landing de barbería del usuario | **GLM 5.3** (22 peticiones, 649 s, acabó bien): el razonamiento y el texto llegan en trozos, **los argumentos de las herramientas llegan enteros en un trozo al final**: 116,9 s callado y 15.984 c de golpe; 87,0 s y 19.686; 18,8 s y 8.450; `terminar`, 18,1 s y 1.875. Una vez, 32,8 s antes del primer dato. **Nemotron ultra**: igual (`listar` 150 c y `plan` 347 c, de un trozo junto a `fin=tool_calls`) |
| La misma landing con Nemotron | la CLI por el proxy, antes de los arreglos | **Error y carpeta vacía** (767 s): tres veces razonó unos 9–26 s, se calló, y el vigilante (entonces 180 s) cortó y reintentó. Además, varias respuestas de un trozo vacío que la CLI contó como `? Error` |
| Nemotron sin vigilante | una petición directa con `curl --max-time 900`: un index.html entero con `escribir_archivo` | Razonó 26 s, **197,7 s callado**, y el stream cerró con `finish_reason: "length"`, `completion_tokens: 8192` y **ninguna herramienta**: NVIDIA tiró la llamada a medias |
| NVIDIA y un assistant vacío | `assistant` con `content: null` y con `""`, sin `tool_calls` | GLM 5.3 y Nemotron: **HTTP 200** los dos. Nemotron dio antes un 503 «Service temporarily overloaded» |
| El reloj en la ventana | proveedor de mentira (`falso.mjs`) + `--sin-ventana` + panel del navegador | Salió al pasar el umbral tras el último trozo (0:07, 0:15), se fue al llegar la herramienta, **no** salió durante un `correr` de 8 s, cerró en «Hecho». En el DOM: último hijo de la columna y `aria-hidden="true"`. Consola sin errores |
| El usuario, en la ventana con NVIDIA | sus 21 min de uso (arriba) | **Cambiar de modelo con NVIDIA funciona**: GLM 5.3, Muse Glimmer, DeepSeek v4.1 flash, GLM 5.3 flash, Kimi k3. **`meta/codellama-70b` y `moonshotai/kimi-k2.6` dieron `404 Function … Not found for account`**. GLM 5.3 también dijo ser «Claude (modelo Sonnet, de Anthropic)», y eso cuando le preguntaron si era GLM. La pregunta de borrar la contestó el usuario en 5 s |
| **Lo que NO se miró** | — | **La landing con Nemotron después de los arreglos**: nadie ha visto que ahora acabe. El reloj con un modelo de verdad (solo con el de mentira). Las cosas de la ventana que el handoff anterior ya daba por no miradas (menú de la carpeta, Ctrl+K, «Ver más») |

**CI: [DESCONOCIDO: qué dio el CI de lo subido el 24-09 y de `f0b471f`]**: sigue
sin mirarse (pide la sesión de GitHub del usuario en el panel).

### 1.2 Qué hay

Lo del handoff anterior, más:

- **La ventana:** `src/ventana/espera.ts` (nuevo): cuándo se espera al modelo y la
  línea «Esperando al modelo · m:ss». `ventana.ts` la pinta al final del hilo.
- **El motor:** `Respuesta.cortada` (el proveedor cortó por el tope) y `CORTADA`,
  lo que se le dice al modelo entonces. `SILENCIO_MAX` pasa de 180 a 300 s.

### 1.3 Lo que cambió en esta sesión (`4a46e84`)

| Archivo | Qué |
|---|---|
| `src/ventana/espera.ts` (nuevo) | `esperaTras(tipo, ahora, desde)`: el reloj arranca con `paso`, se pone a cero con `pensando`/`trozo`/`textoFin`/`aviso` y se apaga con cualquier otro evento (herramienta, permiso, fin…); un evento nuevo sin decidir no compila. `textoDeEspera`: la línea, a partir de `UMBRAL_ESPERA` (5 s) |
| `src/ventana/ventana.ts` | La línea (`.nota.espera`, `aria-hidden`), siempre la última del hilo; `pintar` actualiza el reloj en cada evento, un `setInterval` de 1 s la repinta, y al perder la conexión se apaga |
| `src/ventana/estilo.css` | `.espera`: la marca `◌` late como la píldora; cifras de ancho fijo |
| `src/servidor.ts` | `/espera.js` en `ARCHIVOS` |
| `src/modelo.ts` | `SILENCIO_MAX` 300 s, con el porqué medido; `Ensamblador.fin` (el `finish_reason`, leído antes del delta: NVIDIA lo manda en un trozo propio) y `cortada` en la respuesta |
| `src/bucle.ts` | `Respuesta.cortada`; `CORTADA`; una respuesta cortada sin herramientas lleva un `aviso` y `CORTADA` en vez del empujón, y nunca cierra como charla; `loEscribioElBucle` la reconoce |
| `pruebas/` | `espera.test.ts` (nueva, 6), `servidor` +1 (cada módulo que importa la ventana está en `ARCHIVOS`), `bucle` +3, `modelo` +3 |
| `CLAUDE.md` | El 127 de Git Bash medido; el silencio de NVIDIA no es un cuelgue; `CORTADA`; los módulos de la ventana y `ARCHIVOS` |

### 1.4 La ventana

Como en el handoff anterior (§1.4 de `361946b`), más la línea del reloj: gris,
con la marca de las notas, debajo de lo último pintado. Solo cuenta mientras se
espera al modelo: no durante un `correr` (su fila ya gira) ni durante la pregunta
de borrar. Una ventana que se conecta a mitad de paso empieza a contar al
conectarse: cuenta de menos, nunca de más. La terminal no tiene reloj.

---

## 2. Decisiones de esta sesión

- **Descartado el contador de KB** que proponía el handoff anterior («Escribiendo
  index.html… 12 KB»): NVIDIA no manda nada mientras se escriben los argumentos
  (medido con GLM y Nemotron), así que no podría moverse. En su lugar, el tiempo
  que se lleva esperando, que es verdad con cualquier proveedor.
- **El reloj va al final del hilo** (el usuario lo eligió entre esto, la píldora o
  los dos, con vista previa). No en la píldora: es `aria-live`, y un reloj ahí se
  leería en voz alta cada segundo.
- **Umbral de 5 s, no 3** (lo que se le enseñó al usuario): [medido] razonando con
  normalidad hubo huecos de 3,0 s entre trozos, y con 3 s la línea parpadearía.
  Se le dijo al usuario.
- **`SILENCIO_MAX` a 300 s** (usuario: sí). El coste: un proveedor colgado de
  verdad tarda 5 min en detectarse en vez de 3; el reloj lo deja ver y cortar.
- **Una respuesta cortada por el tope se le dice al modelo** (usuario: sí), y a la
  persona con un `aviso`. **No** se tocó `max_tokens` (8.192) ni el esquema de
  `escribir_archivo` (§3, propuesta).
- **Usar la API de NVIDIA** para el 127 y para medir (usuario: «usa la api de
  nvidia»; y «sí, mídelo» para Nemotron).
- **El 127: sin causa no se toca código** (regla del handoff anterior). No se tocó.
- **De sesiones anteriores siguen en pie** las que ya son reglas en `CLAUDE.md`,
  y estas, del usuario: las claves de Token Harbor y UnoRouter no se rotan
  (14-09); un texto sin herramientas cierra si solo se miró (`c136a29`); macOS no
  corre en cada push; guardar el hilo sin filtrar secretos por contenido; nada en
  la ventana que no funcione «de momento»; el aspecto es la maqueta del usuario.

---

## 3. Qué falta, por prioridad

1. **El tope en el esquema de `escribir_archivo`** — evaluado al final de la
   sesión y **decidido por el usuario para la siguiente** («anótalo para hacer en
   la otra sesión»). Va antes que medir con Nemotron, porque sin esto `CORTADA`
   pide algo que el esquema prohíbe:
   - **El problema (§4.1):** `contenido` dice «el archivo ENTERO, no un
     fragmento» (`src/herramientas.ts`), y `CORTADA` y el error de argumentos
     cortados le piden «escribe una primera parte con escribir_archivo». El
     esquema se lee justo antes de llamar: manda él (regla de `CLAUDE.md`).
   - **Los números [VERIFICADO, proxy, GLM 5.3]:** en escrituras grandes, 3,1 a
     4,6 caracteres de argumentos por token de salida. 8.192 tokens son como
     mucho ~25.000 caracteres SIN razonar, y el razonamiento sale del mismo
     tope. La petición #5 escribió 19.686 caracteres con 6.561 tokens (80 % del
     tope): GLM ya va rozándolo.
   - **Por partes ya funciona hoy:** tras `escribir_archivo` el archivo cuenta
     como leído entero (`caja.ts`, `leidos.set` en `escribirArchivo`), así que
     `editar_archivo` puede seguir sin leer; cada trozo sustituye un final único
     (`</body>`) por trozo + final. Un paso por trozo.
   - **Qué hacer:** reescribir la descripción de `escribir_archivo` y de
     `contenido` diciendo el tope (tu respuesta entera, razonamiento incluido:
     8.192 tokens, unos 20 KB de código) y cómo partir, **sin perder lo que
     protege «no un fragmento»**: lo que se manda ES el archivo tal como quedará
     (nada de `// ... resto igual ...`); si no cabe, una primera parte válida y
     el resto con `editar_archivo`. La cifra, del `max_tokens` de verdad:
     `crearPedir` ya construye el esquema (`esquemaParaElModelo()`); pasarle
     `opciones.maxTokens ?? 8_192` para que no se desincronicen. Pruebas en rojo
     antes, como la de `leer_archivo` en `modelo.test.ts`: la descripción trae la
     cifra y nombra `editar_archivo`; ya no dice «no un fragmento» a secas; la
     cifra sigue al `max_tokens`. Unas 30 líneas.
   - **Coste:** ~50 tokens más por petición (0,3–1,5 % del prompt, casi todo en
     caché). **Riesgo:** que parta archivos que caben —cada trozo es un paso, y
     con Nemotron un paso son 1,5–3 min—: por eso una cifra y no «archivos
     grandes».
   - **Lo que no arregla:** los cortes por razonar de más (la #2 de GLM: 8.192
     tokens pensando, 233 s, sin actuar). Eso es el razonamiento o el
     `max_tokens`, no la herramienta.
   - **Después, medir si obedece** (punto 2) y corregir la skill
     `agente-herramientas`: dice que caben ~40 KB, y con 8.192 tokens no caben
     nunca.
2. **Comprobar los arreglos con Nemotron de verdad:** la misma landing por el
   proxy (§5) y ver que ahora acaba, contando los cortes (`fin=length`) antes y
   después del punto 1. Si se corta por el tope, mirar que el modelo entienda
   `CORTADA` y lo haga por partes. Hasta entonces, los arreglos solo están
   probados contra servidores de mentira. Gasta API de NVIDIA (gratis): con el
   sí del usuario.
3. **La identidad** (§4.1): decidir antes si decirle al modelo quién es va en el
   prompt, contra la regla de `CLAUDE.md` (§7). Ya no es cosa de Nemotron: GLM
   5.3 dice lo mismo.
4. **El 127** (§4.1): no se reprodujo. Toda prueba de la app, con el vigía (§5):
   si vuelve a morir, deja el código entero sin esfuerzo.
5. **El selector ofrece modelos que la cuenta no puede usar** (§4.1): 404 al
   primer mensaje.
6. **Los `? Error` de Nemotron** (§4.1): el proxy ya guarda en crudo esos trozos;
   la próxima medida lo dirá.
7. **Probar a mano con NVIDIA** (del handoff anterior): elegir otra carpeta con el
   selector de Windows (clic humano) y retomar un hilo con un modelo de verdad.
8. **Mirar el CI** de lo subido el 24-09; «Auto» → modo plan (sin respuesta del
   usuario); **Electron**; deshacer desde la ventana; tareas más difíciles para
   el banco.

---

## 4. Bugs abiertos

### 4.1 Nuevos o cambiados hoy

- **La app murió con 127 el 24-09 a las 19:19:50** (1.ª app contra NVIDIA, por
  Git Bash). **Causa [DESCONOCIDO].** Medido hoy: ese 127 puede ser `0xC0000409`
  (el mismo aborto nativo que tumba a `modelo.test.ts`, §4.2) o `0xFFFFFFFF`
  (matada desde fuera), y nadie la paró a mano. [SUPUESTO: es el aborto nativo;
  los dos pasan mientras Node espera una respuesta HTTP de un modelo.] En 21 min
  de uso con el vigía no se repitió.
- **Nemotron no podía escribir un archivo grande** — arreglado hoy (vigilante a
  300 s y `CORTADA`), **[DESCONOCIDO: si ahora lo consigue]** (§3.2). Con el tope
  de 8.192 tokens, un index.html entero de Nemotron no cabe: acabará en
  `CORTADA` y tendrá que hacerlo por partes.
- **El esquema de `escribir_archivo` contradice a `CORTADA`** (y al error de
  argumentos cortados): uno dice «ENTERO, no un fragmento» y los otros «escribe
  una primera parte». Encontrado al evaluar la propuesta; el arreglo, en §3.1.
- **GLM también se corta por el tope, pero razonando:** la petición #2 gastó los
  8.192 tokens en 233 s de razonamiento y acabó con `fin=length` sin actuar
  (antes de `CORTADA` recibía el empujón; ahora recibe `CORTADA`, cuyo texto
  habla de un archivo y aquí no lo había). [DESCONOCIDO: si pasa a menudo.]
- **Los modelos dicen ser Claude.** Nemotron («Soy Claude 3.5 Sonnet de
  Anthropic», 24-09) y hoy GLM 5.3 («Soy Claude (modelo Sonnet, de Anthropic)»,
  preguntado si era GLM). En el código, «Claude» y «Anthropic» solo salen en
  comentarios (`grep -i -E "claude|anthropic" src/*.ts`).
- **El selector ofrece modelos que dan 404** con esta cuenta: `meta/codellama-70b`
  y `moonshotai/kimi-k2.6` (`404 Function '…': Not found for account`). La lista
  sale de `/models`, que no dice cuáles puede usar la cuenta.
- **Nemotron devuelve respuestas de un solo trozo vacío** que la CLI cuenta como
  `? Error` y reintenta. [SUPUESTO: es «Service temporarily overloaded» dentro
  del stream; hoy se vio ese 503 pidiendo directo.]
- **Cuatro turnos que el usuario cortó a los 6–8 s** no habían recibido nada
  (DeepSeek v4.1 flash, GLM 5.3 flash, Kimi k3, Muse Glimmer). [DESCONOCIDO: si
  habrían contestado.]
- **Una ventana que se conecta tarde dice «Sin contestar: el turno acabó antes»**
  aunque la pregunta de borrar se contestara en otra ventana (de antes).

### 4.2 De antes, siguen abiertos

- **El aborto nativo en `modelo.test.ts`** (`Worker exited unexpectedly with exit
  code 3221226505` = `0xC0000409`): hoy 0 de 3 baterías. Causa [DESCONOCIDO].
- **`medir.js` murió con 127 y sin decir nada** (22-09, Token Harbor): mismo
  síntoma que el de la app; ese 127 tampoco distingue nada.
- **Un turno que revienta con una excepción que no es del proveedor** deja un
  historial con una llamada sin su `tool`.
- **El registro del servidor crece sin tope** en una sesión larga.
- **`app.ts` repite la configuración de `cli.ts`**.
- **`npm pack` no se ha probado** con el HTML, el CSS, el `.webp` y ahora
  `espera.js`.
- **Tras un corte, al modelo se le dice que algo sigue en el disco aunque no se
  hiciera nada** (`TRAS_UN_CORTE.usuario`).
- **`ESCUADRON_PRECIOS` no tiene precio de caché** (`src/uso.ts`).
- **El comentario de `medir.js:16` no dice la verdad sobre «cerró».**
- **No hay muro contra código dirigido**, **un encargo puede cerrarse a medias con
  un texto** (`c136a29`), **una búsqueda sin coincidencias puede lanzar dos más**
  y **un `.env` en subcarpeta ignorada no entra en el punto**.

---

## 5. Trampas y recetas nuevas

Lo permanente ya está en `CLAUDE.md` (el 127 de Git Bash, el silencio de NVIDIA).
Aquí, lo de hoy que no es regla. **Los guiones viven en el scratchpad de esta
sesión y se pierden**; cada uno son 40–150 líneas y se rehacen así:

- **El vigía** (`vigia.ps1`): pone el entorno de NVIDIA (receta de `CLAUDE.md`,
  `LOCALAPPDATA` en el scratchpad), lanza `node --require latido.cjs
  --report-on-fatalerror --report-uncaught-exception --report-directory=…
  dist/app.js --dir …` con `Start-Process -PassThru -RedirectStandardOutput/Error
  -WindowStyle Hidden`, hace `$null = $p.Handle`, `WaitForExit()` y escribe
  `ExitCode` en decimal y en hex. Se lanza como tarea de fondo del PowerShell:
  avisa sola al morir. `latido.cjs` apunta cada segundo la hora, el RSS y los MB
  libres, y el `exit` si Node llega a darlo.
- **El proxy de medida** (`proxy.mjs`): escucha en 127.0.0.1, reenvía todo a
  `https://integrate.api.nvidia.com` y apunta la hora de CADA trozo SSE y qué
  trae (`r+N` razonamiento, `c+N` texto, `a[i:herramienta]+N` argumentos, `fin=`,
  `uso=`, y en crudo lo vacío o un `error`), con un resumen por petición y sus
  tres huecos más largos. Se usa con `OPENAI_BASE_URL=http://127.0.0.1:<puerto>/v1`.
- **El oyente de eventos**, ahora con la hora de cada evento sin juntar los
  trozos (`oyente.mjs`), y un **proveedor de mentira que calla** (`falso.mjs`):
  razona, escribe un texto, 12 s callado y la herramienta de golpe; luego un
  `correr` de 8 s y `terminar`.
- **El registro de una sesión anterior de Claude sobrevive** en
  `~/.claude/projects/<proyecto>/<sesión>.jsonl`, con la hora de cada llamada, y
  su scratchpad en `%TEMP%\claude\<proyecto>\<sesión>\`. Así se supo qué hacía
  Claude a las 19:19:50.
- **El usuario usa la ventana mientras pruebas** (otra vez hoy): cambió de modelo
  y escribió. Antes de mandar encargos tuyos, pregúntale; una conversación nueva
  borraría la suya.
- **La herramienta de edición no casa texto que no copies del archivo tal cual**:
  hoy dos ediciones de `CLAUDE.md` fallaron por los saltos de línea. Léelo antes.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Como en el handoff anterior (§6 de `361946b`). Cambios:

- **La máquina hoy:** 207–560 MB libres según lo abierto.
- **NVIDIA:** la cuenta ve 82 modelos por `/models`, pero no puede usar todos
  (§4.1). Nemotron ultra da 503 «Service temporarily overloaded» a ratos.
  [DESCONOCIDO: el cupo de la cuenta; hoy no se agotó.]

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: si decirle al modelo quién es va en el prompt]**, contra la regla
  de `CLAUDE.md` de ponerlo en el esquema. Lo decide el usuario (§3.3).
- **[DESCONOCIDO: por qué murió la app con 127]** y si es el aborto de vitest.
- **[DESCONOCIDO: si el usuario quiere el «Auto» de Claude como modo plan desde
  la ventana.]** Se le preguntó el 24-09 por la tarde; no contestó.
- **[DESCONOCIDO: si hay que recordar el modelo y la carpeta elegidos al cerrar
  la app.]**
- **[DESCONOCIDO: qué modelos de NVIDIA saben usar herramientas]**, y cuáles puede
  usar la cuenta.
- **[DESCONOCIDO: la licencia de la ilustración de fondo]**, si la app se vende.
- **[DESCONOCIDO: cuánta RAM gasta la ventana nueva]**, y cuánta gastaría Electron.
- **[DESCONOCIDO: qué se quiere traer de Codex.]**
- **[DESCONOCIDO: qué dio el CI]** de lo subido el 24-09 y de `f0b471f`.
- **[DESCONOCIDO: quién reinició el PC a las 19:39 del 24-09.]**

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app y Edge cerrados:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -4   # limpio y al dia con origin; por encima de 4a46e84, solo documentacion
   npm.cmd run todo                        # 438 passed | 3 skipped (441), 17 archivos, sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería
   otra vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa:
   para, el estado ya no es el de este documento.
2. **El tope en el esquema de `escribir_archivo`** (§3.1): decidido por el
   usuario, con prueba en rojo primero. Sin gastar API.
3. **La landing con Nemotron por el proxy** (§3.2), con el sí del usuario para la
   API: ¿acaba?, ¿cuántos cortes?, ¿parte el archivo?
4. **La identidad** (§3.3), cuando el usuario decida lo de la regla.
5. **El selector y los 404**, y los `? Error` de Nemotron con el proxy.
6. **Electron** (§3.8).

---

*24 de septiembre de 2026, noche. Último commit con código: **`4a46e84`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
