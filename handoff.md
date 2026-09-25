# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (24-09-2026, noche, la
segunda del día; la conversación entera siguió en contexto).

**Último commit con código: `4a46e84`.** Encima, solo documentación (`618c48e`,
`679f6a7`, `898d4c7` y la corrección que lleva este texto). Rama `master`,
subida con el sí del usuario hasta `679f6a7` [VERIFICADO: `git rev-parse --short
HEAD` y `origin/master` → `679f6a7` los dos], y lo de encima se sube en el mismo
encargo que esta corrección. Árbol limpio, sin stash [VERIFICADO: `git status`,
`git stash list`].

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** De los tres problemas de la prueba real con Nemotron, hoy se
trabajaron dos: el 127 (medido, sin causa) y los turnos que parecían colgados
(medido y arreglado). La identidad no se tocó: solo sumó un dato (GLM también).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show 4a46e84`); el handoff anterior, `git show
361946b:handoff.md` (el detalle de la ventana de la maqueta y de la prueba con
Nemotron del 24-09 por la tarde).

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 438 pasan, 3 saltadas (441), 17 archivos, sin `error TS`,
  código 0, 205 s [VERIFICADO: `npm run todo` sobre `4a46e84`; después solo
  cambió documentación]. `npm run construir`, código 0 [VERIFICADO]: `dist/` está
  al día.
- **La app contra NVIDIA, 21 min de uso del usuario sin caerse** [VERIFICADO: la
  app lanzada con el vigía (§5)]: 19 mensajes suyos, 7 modelos elegidos en el
  selector, RSS de Node 44–72 MB, 142–596 MB libres en el equipo. Cerrada por su
  camino: «Ventana cerrada. Hasta luego.» y `ExitCode=0`; stderr vacío, sin
  informes de Node.
- **Cambiar de modelo con NVIDIA desde la ventana** [VERIFICADO, en ese uso]: el
  turno empieza con el elegido (evento `inicio`). Contestaron `z-ai/glm-5.3` y
  `meta/muse-glimmer-30b` (10 y 4 turnos; el usuario cortó uno de cada). Con
  `deepseek-ai/deepseek-v4.1-flash`,
  `z-ai/glm-5.3-flash` y `moonshotai/kimi-k3` el usuario cortó a los 6–8 s sin
  que llegara nada. Dos dieron 404 (§4).
- **La pregunta de borrar en la ventana**, contestada por el usuario en 5 s
  [VERIFICADO, mismo uso].
- **GLM 5.3 hace la landing de barbería entera por la CLI** [VERIFICADO: `node
  dist/cli.js "creame una lading page…" --dir <vacía>` por el proxy]: código 0 en
  649 s, 20 pasos, 4 archivos (+1467), 356.626 tokens (309.248 de caché).
- **El reloj «Esperando al modelo · m:ss»** [VERIFICADO contra un proveedor de
  mentira, §1.3]: sale pasado el umbral tras el último trozo (0:07, 0:15), se va
  al llegar la herramienta, no sale durante un `correr` de 8 s, y cierra en
  «Hecho». En el DOM, último hijo del hilo con `aria-hidden="true"`; consola sin
  errores.

**No funciona, o sin comprobar:**
- **Nemotron no pudo escribir la landing** [VERIFICADO antes de `4a46e84`]:
  error y carpeta vacía (§4). Los arreglos de `4a46e84` **no se han probado con
  Nemotron** [DESCONOCIDO: si ahora acaba]. Y sin §3.1 el modelo recibe una
  orden que su propia herramienta contradice.
- **Los modelos dicen ser Claude** (§4): sin tocar, espera una decisión.
- **El 127** (§4): no se reprodujo; causa [DESCONOCIDO].
- **El selector ofrece modelos que la cuenta no puede usar** (§4).
- **El reloj con un modelo de verdad**: no se miró. La terminal no tiene reloj.
- **Lo que el handoff anterior ya daba por no mirado sigue sin mirar:** el menú
  de la carpeta, elegir carpeta con un clic humano en el selector de Windows,
  Ctrl+K, «Ver más», retomar un hilo con un modelo de verdad.
- **CI:** [DESCONOCIDO: qué dieron los push del 24-09 (`f0b471f`…`00a7709`,
  `361946b..618c48e`, `679f6a7` y el último, con `898d4c7` y esta corrección)];
  mirarlo pide la sesión de GitHub del usuario en el panel del navegador.

### 1.2 Lo que cambió en esta sesión

`git diff --stat 361946b..679f6a7`: 12 archivos, +644 −303 [VERIFICADO; después
solo cambiaron `handoff.md` y `CLAUDE.md`]. El código
es `4a46e84`; el porqué de cada pieza, en su mensaje y en los comentarios.

| Archivo | Qué hace |
|---|---|
| `src/ventana/espera.ts` (nuevo) | Cuándo se espera al modelo (`esperaTras`) y la línea (`textoDeEspera`), a partir de `UMBRAL_ESPERA` = 5 s. Puro, como `marcado.ts` |
| `src/ventana/ventana.ts` | Pinta la línea al final del hilo, la repinta cada segundo y la apaga al perder la conexión |
| `src/ventana/estilo.css` | `.espera`: la marca late como la píldora; cifras de ancho fijo |
| `src/servidor.ts` | `/espera.js` en `ARCHIVOS` |
| `src/modelo.ts` | `SILENCIO_MAX` de 180 a 300 s; el ensamblador guarda el `finish_reason` y marca `cortada` si es `"length"` |
| `src/bucle.ts` | `Respuesta.cortada` y `CORTADA`: una respuesta cortada sin herramientas lleva un `aviso` y ese mensaje en vez del empujón, y nunca cierra como charla |
| `pruebas/espera.test.ts` (nueva, 6) · `servidor` +1 · `bucle` +3 · `modelo` +3 | Las 13 pruebas nuevas (425 → 438). La del servidor exige en `ARCHIVOS` cada módulo que importa la ventana |
| `CLAUDE.md` | El 127 de Git Bash medido; un silencio de NVIDIA no es un cuelgue; `CORTADA`; los módulos y `ARCHIVOS`; el proxy de medida y leer sesiones anteriores |

Fuera del repo, sin commit: tres entradas medidas en la skill
`~/.claude/skills/agente-herramientas/references/bucle-y-presupuesto.md` (las
`tool_calls` pueden llegar enteras al final; el vigilante tiene que durar más que
generar `max_tokens`; mirar el `finish_reason`).

**Cómo se probó** [VERIFICADO]: 12 de las 13 en rojo antes del código; la 13.ª,
«y una que acaba bien, no», es la guarda del caso normal y pasa desde el
principio. Roturas a propósito, una por vez con `cp` y `cmp`: **17 de 17 en
rojo** (`espera.ts` 8, `ARCHIVOS` 1, `bucle.ts` 4, `modelo.ts` 4).

---

## 2. Decisiones de esta sesión

- **Un reloj de espera, no un contador de KB.** El handoff anterior proponía
  «Escribiendo index.html… 12 KB». Descartado por la medida: NVIDIA no manda los
  argumentos mientras se escriben (§4), así que no se movería. Lo que es verdad
  con cualquier proveedor es cuánto se lleva esperando.
- **Al final del hilo** (lo eligió el usuario con vista previa, entre eso, la
  píldora de arriba o los dos): es donde mira cuando parece colgado. No en la
  píldora: es `aria-live` y un reloj ahí se leería en voz alta cada segundo.
- **Umbral de 5 s, no 3** (se le enseñaron 3 y se le dijo el cambio): razonando
  con normalidad hubo huecos de 3,0 s entre trozos [VERIFICADO, proxy], y con 3 s
  la línea parpadearía.
- **Solo cuenta mientras se espera al modelo:** un `correr` puede tardar minutos y
  la pregunta de borrar espera a la persona; decir ahí «esperando al modelo»
  sería mentir.
- **`SILENCIO_MAX` a 300 s** (usuario: sí). Alternativa: dejar 180 s, que mata la
  escritura de un archivo grande de Nemotron (197,7 s para 8.192 tokens). Coste:
  un proveedor colgado de verdad tarda 5 min en detectarse; el reloj deja verlo
  y cortarlo antes.
- **`finish_reason: "length"` se le dice al modelo** (usuario: sí), con `CORTADA`
  y un `aviso` a la persona, en vez del empujón genérico, con el que repetía la
  misma escritura. **No** se subió `max_tokens`: alargaría los silencios y
  obligaría a subir otra vez el vigilante.
- **El tope en el esquema de `escribir_archivo`: evaluado y aplazado** a la
  sesión siguiente por decisión del usuario («tenemos 400k de contexto, anótalo
  para hacer en la otra sesión»). Detalle en §3.1.
- **El 127: sin causa no se toca código** (regla del handoff anterior). No se tocó.
- **Medir antes de construir:** el proxy (§5) en vez de suponer qué llega; la
  API de NVIDIA la autorizó el usuario («usa la api de nvidia», «sí, mídelo»).
- **Siguen en pie** las decisiones que ya son reglas en `CLAUDE.md` y estas, del
  usuario: las claves de Token Harbor y UnoRouter no se rotan (14-09); un texto
  sin herramientas cierra si solo se miró (`c136a29`); macOS no corre en cada
  push; guardar el hilo sin filtrar secretos por contenido; nada en la ventana
  que no funcione «de momento»; el aspecto es la maqueta del usuario.

---

## 3. Qué falta, por prioridad

1. **El tope en el esquema de `escribir_archivo`** (decidido por el usuario; sin
   gastar API). Va antes que todo porque hoy `CORTADA` pide lo que el esquema
   prohíbe:
   - **El problema:** `contenido` dice «el archivo ENTERO, no un fragmento»
     (`src/herramientas.ts`), y `CORTADA` y el error de argumentos cortados
     (`src/bucle.ts`) piden «escribe una primera parte con escribir_archivo».
     El esquema se lee justo antes de llamar: manda él (regla de `CLAUDE.md`).
   - **Números [VERIFICADO, proxy, GLM 5.3]:** en escrituras grandes, 3,1–4,6
     caracteres emitidos por token de salida (casi todo argumentos: en las
     peticiones #4–#6, más del 95 %). 8.192 tokens son como mucho
     unos 25.000 caracteres sin razonar nada, y el razonamiento sale del mismo
     tope. La petición #5 escribió 19.686 caracteres con 6.561 tokens (80 %).
   - **Por partes ya se puede:** tras `escribir_archivo` el archivo cuenta como
     leído entero (`Caja.escribirArchivo`), así que `editar_archivo` sigue sin
     leer; cada trozo sustituye un final único (`</body>`) por trozo + final. Un
     paso por trozo.
   - **Qué hacer:** reescribir la descripción de `escribir_archivo` y de
     `contenido` con el tope (la respuesta entera, razonamiento incluido: 8.192
     tokens, unos 20 KB de código) y cómo partir, **sin perder lo que protege «no
     un fragmento»**: lo que se manda ES el archivo tal como quedará, nada de
     `// ... resto igual ...`; si no cabe, una primera parte válida y el resto con
     `editar_archivo`. La cifra, del `max_tokens` de verdad: `crearPedir` ya
     llama a `esquemaParaElModelo()`; pasarle `opciones.maxTokens ?? 8_192`.
     Pruebas en rojo antes, como la de `leer_archivo` en `modelo.test.ts`: la
     descripción trae la cifra y nombra `editar_archivo`; ya no dice «no un
     fragmento» a secas; la cifra sigue al `max_tokens`. Unas 30 líneas.
   - **Coste:** unos 50 tokens más por petición, casi todo en caché. **Riesgo:**
     que parta archivos que sí caben (cada trozo es un paso; con Nemotron, 1,5–3
     min): por eso una cifra y no «archivos grandes».
   - **No arregla** los cortes por razonar de más (§4, GLM #2).
   - **Después:** corregir la skill `agente-herramientas`: su `SKILL.md` pone el
     límite «por encima de ~40 KB», y con 8.192 tokens está en unos 25.000
     caracteres como mucho.
2. **La landing con Nemotron por el proxy** (§5), con el sí del usuario para la
   API: ¿acaba?, ¿cuántos `fin=length`?, ¿parte el archivo? Antes y después de
   §3.1. Hasta entonces los arreglos de `4a46e84` solo están probados contra
   servidores de mentira.
3. **La identidad:** que el usuario decida si decirle al modelo quién es va en el
   prompt, contra la regla de `CLAUDE.md` de ponerlo en el esquema (§7).
4. **El selector y los 404** (§4) y **los `? Error` de Nemotron** (§4), este con
   el proxy, que ya guarda en crudo los trozos vacíos.
5. **El 127:** toda prueba de la app, con el vigía (§5). Si vuelve a morir, deja
   el código entero.
6. **Lo que sigue del handoff anterior:** probar a mano con NVIDIA (elegir
   carpeta con el selector, retomar un hilo), mirar el CI, «Auto» → modo plan
   (§7), **Electron** (`app.ts` a proceso principal, `selector-carpeta.ts` a
   `dialog.showOpenDialog`; instalarlo pide permiso), deshacer desde la ventana,
   tareas más difíciles para el banco.

---

## 4. Bugs abiertos

- **La app murió con 127 el 24-09 a las 19:19:50** (1.ª app contra NVIDIA,
  lanzada por Git Bash). Literal: la tarea acabó `[exited with code 127]`; en su
  salida, solo las dos líneas de arranque. Qué se sabe [VERIFICADO]: Git Bash
  pone 127 a todo NTSTATUS que no conoce (`CLAUDE.md`), así que puede ser
  `0xC0000409` (el aborto de vitest, abajo) o `0xFFFFFFFF` (matada desde fuera);
  el registro de aquella sesión muestra que nadie la paró (solo corría un bucle
  de `grep`/`sleep`); el último evento fue a las 19:19:48, un `paso` tras
  `editar_archivo`; no hay `Application Error` de `node.exe` el 24-09 (tampoco de
  los abortos de vitest). Qué se probó: 21 min con el vigía, sin caída. Causa
  [DESCONOCIDO]. [SUPUESTO: es el aborto nativo; los dos pasan con Node
  esperando una respuesta HTTP de un modelo.]
- **Nemotron no podía escribir un archivo grande** (arreglado en `4a46e84`, sin
  comprobar). Literal de la CLI antes del arreglo: `! ? Error; reintento 1/6 en
  2s` (varias) y al final `✗ Error: El proveedor lleva 180 s sin mandar nada
  (timeout).`, con la carpeta vacía (767 s, 13 peticiones). Causa [VERIFICADO,
  proxy]: NVIDIA guarda los argumentos de la herramienta; Nemotron razonó
  4,5–26 s y se calló hasta que el vigilante (180 s) cortó, 3 veces (#30, #33,
  #35). Pedido directo sin
  vigilante (`curl --max-time 900`): 197,7 s callado y el stream cerró con
  `finish_reason: "length"`, `completion_tokens: 8192` y **ninguna** herramienta.
- **El esquema de `escribir_archivo` contradice a `CORTADA`** — §3.1.
- **GLM también se corta por el tope, pero pensando:** la petición #2 gastó los
  8.192 tokens en 233 s de razonamiento (28.201 caracteres) y acabó con
  `fin=length` sin actuar [VERIFICADO, proxy]. Con `4a46e84` recibiría
  `CORTADA`, que habla de un archivo que aquí no había. [DESCONOCIDO: si pasa a
  menudo.]
- **Los modelos dicen ser Claude.** Nemotron (24-09): «Soy **Claude 3.5 Sonnet**
  de Anthropic.» GLM 5.3 (hoy, preguntado «eres glm 5.3 o ke»): «Nop, no soy GLM
  😄. Soy **Claude** (modelo Sonnet, de Anthropic)». En el código, Claude y
  Anthropic solo salen en comentarios [VERIFICADO: `grep -n -i -E
  "claude|anthropic|sonnet" src/*.ts`], y en las carpetas de prueba no había un
  `CLAUDE.md` que `notas.ts` pudiera meter en el prompt.
- **El selector ofrece modelos que la cuenta no puede usar.** Literal, en el
  evento `error` del turno: `Error: 404 {"status":404,"title":"Not
  Found","detail":"Function '<id>': Not found for account '<cuenta>'"}` con
  `meta/codellama-70b` y
  `moonshotai/kimi-k2.6` [VERIFICADO, uso del usuario]. La lista sale de
  `/models`, que no dice cuáles puede usar la cuenta.
- **Los `? Error` de Nemotron:** 8 de sus 13 peticiones fueron un solo trozo que
  el proxy vio vacío y la CLI contó como `? Error`. [SUPUESTO: «Service
  temporarily overloaded» dentro del stream; pidiendo directo se vio ese 503:
  `{"error":{"message":"Service temporarily overloaded","type":"Service
  Unavailable","code":503}}`.] El proxy ya los guarda en crudo.
- **El aborto nativo en `modelo.test.ts`**: `Worker exited unexpectedly with exit
  code 3221226505` (= `0xC0000409`). Hoy 0 de 3 baterías [VERIFICADO]. Causa
  [DESCONOCIDO]; qué hacer si sale, en `CLAUDE.md`.
- **De antes, sin tocar hoy** [MEDIDO o visto en sesiones anteriores; detalle en
  `git show 361946b:handoff.md`, §4]: `medir.js` murió con 127 y sin decir nada
  (22-09); un turno que revienta con una excepción que no es del proveedor deja
  una llamada sin su `tool`; una ventana que se conecta tarde dice «Sin
  contestar: el turno acabó antes» aunque se contestara en otra; el registro del
  servidor crece sin tope; `app.ts` repite la configuración de `cli.ts`; `npm
  pack` sin probar (ahora también con `espera.js`); `TRAS_UN_CORTE.usuario` dice
  que algo sigue en el disco aunque no se hiciera nada; `ESCUADRON_PRECIOS` sin
  precio de caché; el comentario de `medir.js:16` sobre «cerró»; y lo de siempre
  de la caja (no hay muro contra código dirigido).

---

## 5. Trampas nuevas y recetas

Lo permanente ya está en `CLAUDE.md`. Aquí, lo de hoy:

- **El usuario manda a segundo plano los comandos largos:** sale `Command was
  manually backgrounded by user with ID: …`. No se relanza: el resultado llega
  como aviso de tarea terminada.
- **El usuario usa la ventana mientras pruebas** (hoy cambió de modelo y
  escribió 19 mensajes). Pregúntale antes de mandar encargos tuyos: una
  conversación nueva le borraría la suya.
- **`Edit` falla si el texto no se copia del archivo tal cual:** `String to
  replace not found in file.` Tres veces en `CLAUDE.md` por los saltos de línea;
  léelo antes.
- **Panel del navegador:** `preview_stop` con el id de `preview_start` da
  `preview_stop takes a process id from preview_list, not the session
  previewId.` (para cerrar, `tabs_close` de la pestaña), y `zoom` da `region
  crop not yet supported in the Browser pane; full screenshot returned`.
- **Recetas (sus guiones vivían en el scratchpad y se perdieron):**
  - *Vigía:* PowerShell con el entorno de NVIDIA (receta de `CLAUDE.md`,
    `LOCALAPPDATA` en el scratchpad) que lanza `node --require latido.cjs
    --report-on-fatalerror --report-uncaught-exception --report-directory=…
    dist/app.js --dir …` con `Start-Process -PassThru`, toca `$p.Handle`,
    espera y escribe el `ExitCode` en decimal y hex. Como tarea de fondo del
    PowerShell avisa sola al morir. `latido.cjs`: cada segundo, hora, RSS y MB
    libres; el `exit` si Node lo da.
  - *Proxy de medida:* en `CLAUDE.md` («Medir»).
  - *Oyente:* `GET /api/eventos` con `x-escuadron-token`, una línea con hora por
    evento, sin juntar los trozos; cuenta como ventana conectada.
  - *Proveedor de mentira que calla:* razona, escribe un texto, 12 s callado y la
    herramienta de golpe; luego un `correr` de 8 s y `terminar`. Con
    `--sin-ventana` y el panel del navegador se ve el reloj.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

[MEDIDO el 24-09 por la tarde, del handoff anterior; hoy solo se usó
`NVIDIA_API_KEY_MUSE`, que funcionó, y no se abrió el `.env` del repo.]

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo del entorno | El `.env` de la carpeta desde la que se lanza (`escuadron-v2\.env`: DeepSeek por Token Harbor). Lo del entorno manda |
| `NVIDIA_API_KEY_MUSE` | `medir.js` sin `OPENAI_API_KEY`; para la app y la CLI, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` (también `_NEMOTRON` y `_GEMMA`, sin uso en el v2) |
| `ESCUADRON_MODELOS` | `src/app.ts` → `src/modelos.ts` | Entorno, opcional: la lista del selector |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |
| `LOCALAPPDATA` | datos de la app (`escuadron\{puntos,comandos,hilos,ventana}`) | Cámbiala al scratchpad al probar, para no mezclar con los hilos del usuario |

- **Máquina:** hoy 142–596 MB libres según lo abierto [VERIFICADO, latido];
  Node v24.15.0 [VERIFICADO: `node -v`]; Edge en `C:\Program Files
  (x86)\Microsoft\Edge\Application\msedge.exe` [VERIFICADO: sus procesos].
  3,7 GB de RAM, tema oscuro y PowerShell 5.1 sin `pwsh` [MEDIDO el 24-09 por
  la tarde]. Se suspende a los 15 min enchufada [SUPUESTO: dicho por el usuario
  en otra sesión].
- **NVIDIA:** `/models` da 82 modelos, no todos usables por la cuenta (§4).
  Nemotron ultra da 503 a ratos [VERIFICADO]. [DESCONOCIDO: el cupo de la
  cuenta; hoy no se agotó.]
- **GitHub:** `origin` privado (`neonxzzproxzz-stack/escuadron-v2`), con Git
  Credential Manager; sin `gh`.
- [DESCONOCIDO: si la cuenta de Token Harbor sigue sirviendo.] [DESCONOCIDO: si la
  clave de NVIDIA que el usuario pegó en el chat el 23-09 es la misma que
  `NVIDIA_API_KEY_MUSE` y si se regeneró.]

---

## 7. Preguntas abiertas

- [DESCONOCIDO: si decirle al modelo quién es va en el prompt, contra la regla de
  ponerlo en el esquema.] La decide el usuario.
- [DESCONOCIDO: por qué murió la app con 127, y si es el aborto de vitest.]
- [DESCONOCIDO: si el usuario quiere el «Auto» de Claude como modo plan desde la
  ventana.] Se le preguntó el 24-09 por la tarde; no contestó.
- [DESCONOCIDO: si hay que recordar el modelo y la carpeta elegidos al cerrar la
  app.]
- [DESCONOCIDO: qué modelos de NVIDIA saben usar herramientas y cuáles puede usar
  la cuenta.]
- [DESCONOCIDO: si los modelos obedecerán un tope en el esquema] (§3.1–3.2).
- [DESCONOCIDO: la licencia de la ilustración de fondo], si la app se vende.
- [DESCONOCIDO: cuánta RAM gasta la ventana nueva, y cuánta gastaría Electron.]
- [DESCONOCIDO: qué se quiere traer de Codex.]
- [DESCONOCIDO: qué dio el CI de los push del 24-09.]

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app y Edge de la
   app cerrados:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -4   # limpio y al dia con origin; por encima de 4a46e84, solo documentacion
   npm.cmd run todo                        # 438 passed | 3 skipped (441), 17 archivos, sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **El tope en el esquema de `escribir_archivo`** (§3.1), con prueba en rojo
   primero. Sin gastar API.
3. **La landing con Nemotron por el proxy** (§3.2), con el sí del usuario para la
   API: ¿acaba, cuántos cortes, parte el archivo?
4. **La identidad** (§3.3), cuando el usuario decida lo de la regla.
5. **El selector y los 404, y los `? Error` de Nemotron** (§3.4).

---

*24 de septiembre de 2026. Último commit con código: **`4a46e84`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
