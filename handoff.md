# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (del 24-09 a las 22:55 al
25-09 de madrugada; la conversación entera siguió en contexto).

**Último commit con código: `85b23ee`.** Encima, solo documentación: `d9acd4e`,
`9343115` (este cierre y su repaso) y el commit que lleva este texto, que
corrige lo que se daba por cierto. Rama `master`. `origin/master` = `85b23ee`,
subido con el sí del usuario; los de documentación no se han subido
[VERIFICADO: `git fetch` y `git status` → «ahead of 'origin/master' by 2
commits» antes de este]. Sin stash [VERIFICADO: `git stash list` vacío].

**El árbol NO queda limpio, y lo que hay no es de esta sesión:** 5 archivos de
otra sesión de Claude que el usuario lanzó en paralelo (la tarea «Stop server
tests writing to the real thread folder», §4): `pruebas/servidor.test.ts` y
`tsconfig.pruebas.json` modificados, y `pruebas/aislar.ts`,
`pruebas/aislamiento.test.ts` y `vitest.config.ts` nuevos. No se commitean
aquí: son suyos [VERIFICADO: `git status`]. No cambian desde las 00:13 del
25-09 [VERIFICADO: sus fechas]. [DESCONOCIDO: si esa sesión acabó; al cerrar
esta no había avisado.]

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy: el tope del esquema, la landing con Nemotron medida, el freno de
las respuestas cortadas, la identidad del modelo y el selector.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show c365c40 3b9fcc2 06d2969 85b23ee`); el handoff
anterior, `git show 4deea94:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 459 pasan, 3 saltadas (462), 18 archivos, sin `error TS`,
  código 0, 300 s [VERIFICADO: `npm run todo` en una copia limpia (`git
  worktree`, §5) con el código y las pruebas de `85b23ee`; su `CLAUDE.md` no
  iba en la copia, y no cambia las pruebas]. En la carpeta de trabajo, con los
  5 archivos de la otra sesión, [SUPUESTO: sale un archivo más,
  `aislamiento.test.ts`; así fue antes del selector (455, 18 archivos), y
  después no se corrió]. `npm run construir`: código 0, `dist/` al día
  [VERIFICADO]. Hoy, 6 baterías y ningún aborto nativo de vitest.
- **La app contra NVIDIA, con el vigía (§5), tres veces** [VERIFICADO: sus
  salidas y sus latidos]: 37,6 min, 19,2 min y 4,7 min. Las tres acabaron con
  «Ventana cerrada. Hasta luego.» y `ExitCode=0`, stderr vacío y sin informes de
  Node. Las dos primeras las cerré yo, con `CloseMainWindow`, para reiniciarla
  con código nuevo. [DESCONOCIDO: quién cerró la tercera; se le preguntó al
  usuario y no contestó.] RSS de 13 a 82 MB, y de 98 a 1.039 MB libres en el
  equipo. **El 127 no volvió** en esos 62 minutos.
- **El modelo sabe quién es** (`06d2969`) [VERIFICADO: la API, 1 pasada, y el
  usuario en la ventana]. Nemotron: «Soy Nemotron 3 Ultra, creado por
  investigadores de NVIDIA.» El 24-09 decía «Claude 3.5 Sonnet de Anthropic».
- **Cambiar de modelo a mitad de conversación se le dice al nuevo** (`06d2969`)
  [VERIFICADO: la API, 1 pasada; y el usuario, hilo `20260925-053402-a4be`]. GLM
  5.3: «Soy el modelo **z-ai/glm-5.3**. Hasta el mensaje anterior contestaba otro
  modelo (`nvidia/nemotron-3-ultra-550b-a55b`)». Con la API, insistiéndole, lo
  sostuvo.
- **El selector ya no ofrece lo que da 404** (`85b23ee`) [VERIFICADO: la ventana
  contra un proveedor de mentira]. Al elegir, una petición de 1 token: con 404
  no cambia, lo dice y lo quita de la lista. Con NVIDIA de verdad solo se midió
  la petición (§6), no la ventana entera.
- **El freno de las respuestas cortadas** (`3b9fcc2`) [VERIFICADO: la CLI contra
  un proveedor de mentira que siempre corta: paró en el paso 4, en 2 s, código
  1]. Con un modelo de verdad no se ha visto saltar.
- **El tope en el esquema de `escribir_archivo`** (`c365c40`) le llega al modelo
  [VERIFICADO: proxy, las 26 peticiones de la landing]. Si lo obedece, §4.
- **Archivos pequeños, bien:** en la ventana se escribieron `index.html` (2 KB)
  y `galaxy.html` (9 KB) enteros y sin cortes [VERIFICADO: hilo
  `20260925-045557-18a8`]. `galaxy.html` lo escribió GLM 5.3 (lo dijo el
  usuario). [DESCONOCIDO: qué modelo escribió `index.html`; en esa conversación
  el usuario pasó de Nemotron a GLM, y los hilos de antes de `06d2969` no
  guardan el modelo.]

**No funciona, o sin comprobar:**
- **Una pregunta después de `plan` recibe el empujón en bucle** (§4). Es el
  primer fallo para la próxima sesión.
- **Nemotron no termina la landing de barbería:** el CSS no le cabe, y el tope
  en el esquema no le hace partirlo (§4). El freno cortaría el bucle, pero la
  landing seguiría sin CSS.
- **Las pruebas del servidor escriben hilos en la carpeta real del usuario**
  (§4). La otra sesión tiene un arreglo sin commit que parece funcionar (§4).
- **El nombre del agente:** preguntado «como te llamas como agente y kien te
  desarrolla», GLM dijo «Como agente no tengo un nombre propio en especial». El
  usuario lo aplazó (25-09: «no hagamos eso de momento»).
- **El selector no comprueba el modelo de arranque**, y los vetados vuelven a
  la lista al reiniciar la app (se guardan en memoria).
- **El reloj «Esperando al modelo» con un modelo de verdad:** se le preguntó al
  usuario si lo vio, y no contestó.
- **CI:** [DESCONOCIDO: qué dieron los tres push de hoy (`4deea94..3b9fcc2`,
  `3b9fcc2..06d2969` y `06d2969..85b23ee`)]. Los commits de documentación no se
  han subido. El navegador del panel no tiene la sesión de GitHub del usuario
  [VERIFICADO: el repo privado da «Page not found»].
- **Lo que el handoff anterior daba por no mirado sigue sin mirar:** el menú de
  la carpeta, elegir carpeta con un clic humano en el selector de Windows,
  Ctrl+K y «Ver más».

### 1.2 Lo que cambió en esta sesión

`git diff --stat 4deea94..85b23ee`: 16 archivos, +699 −29 [VERIFICADO]. Pruebas:
de 438 a 459. Por archivo: `modelo.test.ts` +4, `bucle.test.ts` +8,
`hilos.test.ts` +2, `sesion.test.ts` +1, `modelos.test.ts` +3 y
`selector.test.ts` (nuevo) 3.

| Commit | Archivos | Qué hace |
|---|---|---|
| `c365c40` | `herramientas.ts`, `modelo.ts` | `escribir_archivo` dice el tope (8192 tokens, unos 20.000 caracteres) y cómo partir; `contenido` ya no dice «no un fragmento», pero sigue prohibiendo `// ... resto igual ...`. La cifra sale de `MAX_TOKENS`, obligatoria en `esquemaParaElModelo` |
| `3b9fcc2` | `bucle.ts` | `CORTADAS_SEGUIDAS_MAX = 4`: tras 4 respuestas cortadas seguidas sin una llamada entera, se para el turno con el evento `error` del agotamiento |
| `06d2969` | `bucle.ts`, `hilos.ts`, `sesion.ts`, `CLAUDE.md` | El id del modelo en `sistemaDelTurno`; `notaDeCambioDeModelo` en el primer mensaje tras cambiar (y al retomar un hilo con otro modelo); el hilo guarda `estado.modelo`; `repasar` quita el aviso al repintar |
| `85b23ee` | `modelos.ts`, `servidor.ts`, `app.ts`, `ventana.ts`, `CLAUDE.md` | `puedeUsar` (1 token, solo un 404 es «no») antes de cambiar en `/api/modelo`; los vetados salen de la lista; la ventana vuelve a pedirla tras un rechazo |

**Cómo se probó** [VERIFICADO]: cada prueba nueva, en rojo antes del código;
las de guarda («si no se sabe, se cambia igual», «ida y vuelta no avisa»,
«una buena pone la cuenta a cero»…), en verde desde el principio, como deben.
Roturas a propósito, una por línea y con `cmp` al restaurar: 7/7, 6/6, 10/11 y
8/8. La que salió verde, «apuntar el cambio antes del primer turno», no cambiaba
nada (el primer mensaje no lleva avisos) y esa condición se quitó del código.
Las 11 de la identidad se midieron antes de quitarla, y las 3 que rompían esa
línea no se repitieron después; las pruebas que las pillaron siguen igual.

**Fuera del repo, sin commit:** la skill `agente-herramientas`: `SKILL.md` (el
«~40 KB» pasa a unos 25.000 caracteres con 8.192 tokens);
`references/bucle-y-presupuesto.md` (el tope medido y el freno);
`references/herramientas-para-modelos.md` (el tope en el esquema no basta; la
identidad y el cambio de modelo).

---

## 2. Decisiones de esta sesión

- **El tope, con la cifra de verdad:** a 2,5 caracteres por token (GLM dio de
  3,1 a 4,6 y el razonamiento sale del mismo tope) son 20.000 caracteres. Y «si
  cabe, entero», para no partir lo que cabe. Coste: el esquema pasa de 7.822 a
  8.482 caracteres por petición, más que los ~50 tokens que calculaba el handoff
  anterior. *Descartado:* decir «archivos grandes» sin cifra, porque partiría
  archivos que caben y cada trozo es un paso; y una segunda cifra por defecto
  en `herramientas.ts`, que se desincronizaría de la petición.
- **El freno, a 4 y no a 2** (el usuario aceptó «por ejemplo 2»; se le dijo el
  cambio y por qué): ese día el `index.html` se cortó 3 veces y a la cuarta cupo.
  Solo cuentan las respuestas cortadas de las que no se ejecutó nada: una tanda
  que aún hizo algo es un modelo que avanza. *Descartado:* 2 o 3, que habrían
  tirado ese `index.html`; y otro texto en `CORTADA`, porque el modelo ya
  entendía la orden y no la sabía cumplir.
- **`max_tokens` NO se subió.** Sigue la decisión de la sesión anterior (alarga
  los silencios y obligaría a subir otra vez `SILENCIO_MAX`). Se le ofreció al
  usuario como opción frente al freno, y eligió el freno.
- **La identidad va en el mensaje de sistema** (usuario, 25-09: «dale hazlo así
  las 2»). Es una excepción a la regla de «el esquema, no el prompt», y quedó
  escrita en `CLAUDE.md`: no es de ninguna herramienta y cambia de un turno a
  otro, como el presupuesto. Más el aviso al cambiar de modelo, y el hilo
  guarda el modelo para avisar también al retomarlo. *Descartado:* ponerla en
  el esquema de una herramienta (no es de ninguna); y nombrar a Claude o a
  otras empresas en el texto, que podría sugerírselo.
- **El nombre del agente y quién lo desarrolla, aplazado** por el usuario.
- **El selector comprueba al elegir, no al listar.** Solo un 404 rechaza; los
  vetados se guardan en memoria. *Descartado:* comprobar los 66 al abrir la
  lista (66 peticiones contra un cupo que no se sabe); comprobar en segundo
  plano y volver atrás si falla (más estados, y la comprobación tarda menos de
  1 s); guardar los vetados en disco (estado nuevo que caducaría si la cuenta
  gana acceso); y dar el error del turno en crudo, que era lo de antes.
- **La API de NVIDIA, con el sí del usuario** («seguimos con nemotron», «gasta
  la api si es necesario»). **Cada push, con su sí.** Los commits `c365c40`,
  `3b9fcc2` y `9343115` también. **`06d2969`, `85b23ee` y `d9acd4e` los hice sin
  que el usuario dijera «haz commit»;** los dos primeros los aprobó después, al
  pedir que se subieran.
- **Siguen en pie** las decisiones que ya son reglas en `CLAUDE.md` y estas, del
  usuario: las claves de Token Harbor y UnoRouter no se rotan (14-09); un texto
  sin herramientas cierra si solo se miró (`c136a29`); macOS no corre en cada
  push; guardar el hilo sin filtrar secretos por contenido; nada en la ventana
  que no funcione «de momento»; el aspecto es la maqueta del usuario.

---

## 3. Qué falta, por prioridad

1. **Cerrar lo de la sesión paralela** (§4, hilos de prueba): revisar sus 5
   archivos, correr la batería y hacer commit con el sí del usuario. Luego,
   preguntarle si se borran los 58 hilos de prueba de su carpeta real. Los 8
   suyos (§4) no se tocan.
2. **El empujón tras `plan`** (§4). Toca la decisión de `c136a29` («un texto sin
   herramientas cierra si solo se miró»), así que se le pregunta al usuario
   antes. Una idea: que un texto que acaba en pregunta cierre el turno como
   charla aunque haya un `plan`, para que el usuario conteste. Prueba en rojo
   primero, con el hilo `20260925-052235-25f0` como modelo del caso. De paso,
   el cierre con texto tras escribir, que cuesta una petición de más.
3. **Nemotron y los archivos grandes** (§4): subir `max_tokens` (decisión
   cerrada, la reabre el usuario) o pedirle que reparta el CSS en varios
   archivos. Dato para decidir [VERIFICADO: proxy, 25-09]: de sus 22
   respuestas cortadas de 8.192 tokens, 21 tardaron entre 59 y 106 s, y la
   primera 193 s, con 148 s de silencio. El 24-09, una tardó 197,7 s. Con el
   doble de tope, la lenta pasaría de los 300 s de `SILENCIO_MAX`.
4. **Los `? Error` de Nemotron** («Service temporarily overloaded» dentro del
   stream), con el proxy, que guarda en crudo los trozos raros.
5. **El selector:** comprobar también el modelo de arranque. ¿Recordar los
   vetados? Preguntarlo antes: guardar estado tiene coste.
6. **El nombre del agente**, cuando el usuario quiera.
7. **Mirar el CI** con la sesión de GitHub del usuario en el panel.
8. **Lo que sigue del handoff anterior:** Electron (`app.ts` a proceso
   principal, `selector-carpeta.ts` a `dialog.showOpenDialog`; instalarlo pide
   permiso), «Auto» → modo plan, recordar el modelo y la carpeta al cerrar,
   deshacer desde la ventana, tareas más difíciles para el banco, `npm pack`.

---

## 4. Bugs abiertos

- **Una pregunta después de `plan` recibe el empujón en bucle** [VERIFICADO:
  hilo `20260925-052235-25f0`]. El usuario escribió «puedes crear un agentte».
  El modelo hizo `plan`, `listar` y tres `leer_archivo`, y luego preguntó con
  texto qué agente quería. Como `plan` cuenta como trabajo (`trabajando`), el
  bucle le mandó `EMPUJE` («Usa las herramientas para hacer el trabajo, o llama a
  `terminar` si ya esta.») y él volvió a preguntar: 4 veces, hasta que el usuario
  cortó. El usuario lo describió como un «loop infinito de pensamiento solo por
  una pregunta». [SUPUESTO: el modelo era GLM 5.3; el usuario ya había pasado a
  GLM en la conversación anterior, y los hilos de antes de `06d2969` no guardan
  el modelo.]
- **El cierre con texto tras trabajar cuesta una petición de más:** tras
  escribir `index.html`, el modelo contestó «Listo. Creé `index.html`…» sin
  `terminar`, le llegó `EMPUJE` y en el paso siguiente llamó a `terminar`
  [VERIFICADO: hilo `20260925-045557-18a8`]. Con `galaxy.html` (GLM 5.3) cerró
  con `terminar` directamente. [DESCONOCIDO: qué modelo cerró con texto.] Es el
  mismo mecanismo que el de arriba.
- **Nemotron no termina la landing** [VERIFICADO: proxy, la CLI por el vigía,
  después de `c365c40` y antes del freno]. Encargo: «creame una lading page para
  una barberia con un diseno innovador, profesional, no generico y moderno».
  - Salida: código 1 a los 2.085 s, con «Se agotaron los 24 pasos».
  - 26 peticiones: 4 útiles (`listar`, `plan` dos veces y el `index.html`).
  - El `index.html` se cortó 3 veces y a la cuarta lo escribió **entero de una
    vez**: 24.988 caracteres con 7.163 tokens, por encima de la cifra del
    esquema.
  - El CSS se cortó **19 veces seguidas**. Su razonamiento decía «I need to
    write the CSS file in smaller chunks», y volvía a gastar los 8.192 tokens.
  - Silencios de 58 a 148 s, por debajo de `SILENCIO_MAX`.
  - 460.873 tokens, 187.989 de salida, y 180.224 de ellos (el 96 %) en
    respuestas que NVIDIA tiró.
  - Queda un `index.html` que carga `styles.css` y `script.js`, que no existen.

  El modelo entiende la orden, pero no sabe medir lo que va a escribir.
- **Las pruebas del servidor escriben hilos en la carpeta real del usuario**
  (`%LOCALAPPDATA%\escuadron\hilos`) [VERIFICADO]. Dos `crearSesion` de
  `pruebas/servidor.test.ts` (hacia las líneas 492 y 572) no pasan `guardar`.
  Cada batería sin arreglo deja 3 hilos «hola» → «ya» con carpetas `Temp\escuadron-*`, que
  además salen en las carpetas recientes de la ventana. La otra sesión tiene el
  arreglo, sin commit: esos dos `guardar` y un `setupFiles` de vitest
  (`pruebas/aislar.ts`). Parece funcionar [VERIFICADO por las fechas de los
  hilos]: la batería de esta carpeta hacia las 00:21, con sus archivos, no dejó
  ninguno; las dos copias limpias, sin ellos, dejaron 3 cada una (00:30 y
  00:50). Al cerrar hay 66 hilos: 58 de prueba y 8
  del usuario (`20260924-042340-9006`, `-042942-8867`, `-043426-50d6`,
  `20260925-045557-18a8`, `-051538-7ad0`, `-052235-25f0`, `-052743-abfe` y
  `-053402-a4be`).
- **En el hilo «hi», un turno murió por «un fallo al hablar con el modelo»**
  [VERIFICADO: la nota de `TRAS_UN_CORTE.error` en `20260925-051538-7ad0`].
  [DESCONOCIDO: qué error. La app no lo guarda fuera de su registro en memoria
  ni lo escribe en la consola: el vigía guardó stdout y stderr, y el error no
  está en ninguno.]
- **Los `? Error` de Nemotron** y el **127**: sin tocar. Detalle en `git show
  4deea94:handoff.md`, §4.
- **De antes, sin tocar hoy:** la lista «De antes» de `git show
  4deea94:handoff.md`, §4.

---

## 5. Trampas nuevas y recetas

Lo permanente ya está en `CLAUDE.md`. Aquí, lo de hoy:

- **Otra sesión de Claude puede estar escribiendo en tu misma carpeta.** La tarea
  paralela del usuario editó `escuadron-v2` directamente. En ese caso:
  - antes del commit, guarda un patch de tus archivos (`git diff HEAD --
    <tuyos>`);
  - añade al commit solo esos archivos;
  - comprueba con `git diff HEAD -- <tuyos> | cmp - patch` que nadie los tocó.
- **La copia limpia, para probar solo tus cambios:**
  1. `git worktree add --detach <scratchpad>/limpio HEAD`, `git apply patch` y
     copiar los archivos nuevos.
  2. `cmd //c mklink //J node_modules "<repo>\node_modules"`.
  3. `npm run todo`.
  4. **Primero `cmd //c rmdir "<limpio>\node_modules"` y solo después `git
     worktree remove --force`**, para que al borrar la copia no se lleve el
     `node_modules` de verdad.
- **Los ids de los hilos van en hora UTC:** `20260925-045102` son las 23:51 del
  24-09 en el reloj del usuario.
- **`git rev-parse --short HEAD origin/master` falla** con `fatal: Needed a
  single revision`: `--short` quiere una sola referencia. Una llamada por
  referencia.
- **Git Bash no trae `bc`:** `bash: bc: command not found`. Para comparar
  fechas o números, `awk`.
- **Un `git stash push -- src` y su `pop` reescriben las fechas de `src/`**
  aunque el contenido vuelva igual (ya en `CLAUDE.md`, lo de `medir.js`). Se
  hizo una vez hoy sin necesidad; después se construyó y `dist/` quedó al día.
- **Reiniciar la app del usuario:**
  1. `CloseMainWindow()` sobre el proceso de Edge que lleva `escuadron\ventana`
     en la línea de órdenes y no lleva `--type=`.
  2. `WaitForExit` sobre el proceso de node: la app se apaga sola a los 15 s,
     con código 0.
  3. Relanzarla.

  La app corre el código que cargó al arrancar: después de `construir` hay que
  reiniciarla.
- **PowerShell 5.1 lee un `.ps1` sin BOM como ANSI:** nada de eñes ni tildes en
  los guiones. Por eso el encargo de la landing va sin ñ.
- **Que el equipo no se suspenda durante una medida larga:**
  `SetThreadExecutionState(0x80000001)` desde el PowerShell que espera, con
  `Add-Type`. Dura lo que dura ese proceso y no cambia la configuración de
  energía. [SUPUESTO: que sirva. La corrida de 35 min no se cortó, pero el
  usuario estaba usando el equipo, y que se suspende a los 15 min también es
  un supuesto.]
- **Recetas.** Sus guiones están en el scratchpad de esta sesión y se perderán:
  - *El proxy de medida*: unas 130 líneas, como dice `CLAUDE.md` («Medir»).
    Apunta por petición el modelo, `max_tokens`, el último mensaje y si el
    esquema lleva el tope, y al final el resumen (fin, silencio máximo,
    caracteres de razonamiento, texto y argumentos por herramienta, y el uso).
  - *El vigía de la CLI*: `correr.ps1`, igual que el de la app, más lo de no
    suspender.
  - *El vigía de la app*: `app.ps1` con `latido.cjs`. Usa el `LOCALAPPDATA` de
    verdad, porque es la app del usuario.
  - *Los proveedores de mentira*: uno que siempre corta
    (`finish_reason: "length"`, 8.192 tokens y nada más) y otro con tres
    modelos, uno de ellos con el 404 de NVIDIA.
  - *La sonda*: una petición de 1 token por modelo, para ver status y tiempo.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo del entorno | El `.env` de la carpeta desde la que se lanza (`escuadron-v2\.env`: DeepSeek por Token Harbor). Lo del entorno manda |
| `NVIDIA_API_KEY_MUSE` | `medir.js` sin `OPENAI_API_KEY`; para la app y la CLI, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` (también `_NEMOTRON` y `_GEMMA`, sin uso en el v2) |
| `ESCUADRON_MODELOS` | `src/app.ts` → `src/modelos.ts` | Entorno, opcional: la lista del selector (también se comprueba al elegir) |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |
| `LOCALAPPDATA` | datos de la app (`escuadron\{puntos,comandos,hilos,ventana}`) | Cámbiala al scratchpad al probar; la app del usuario, con la de verdad |

Hoy se usó `NVIDIA_API_KEY_MUSE`, sin imprimirla nunca: los guiones la leían
del `.env` y la pasaban por el entorno [VERIFICADO: funcionó en la CLI, la app,
la sonda y la prueba de identidad]. No se abrió el `.env` del repo.
[DESCONOCIDO: si la cuenta de Token Harbor sigue sirviendo.] [DESCONOCIDO: si
la clave de NVIDIA que el usuario pegó en el chat el 23-09 es la misma que
`NVIDIA_API_KEY_MUSE` y si se regeneró.]

- **Máquina:** de 98 a 1.039 MB libres según lo abierto [VERIFICADO: los
  latidos de las tres corridas de la app]; Node v24.15.0.
- **Al empezar había un Edge huérfano de una sesión anterior** (la `158948c7`,
  con el perfil en su scratchpad), vivo desde el 24-09 a las 22:10, sin ventana
  y con unos 75 MB. No lo cerré yo, y al repasar este documento ya no había
  ningún proceso suyo [VERIFICADO: ningún `msedge.exe` con `158948c7` en la
  línea de órdenes].
- **NVIDIA:**
  - Con una petición de 1 token [VERIFICADO, 25-09]: `meta/codellama-70b` y
    `moonshotai/kimi-k2.6` dan **404** «Not found for account» en 0,3–0,9 s;
    `z-ai/glm-5.3`, Nemotron ultra y `meta/muse-glimmer-30b` dan 200 en
    0,2–0,8 s.
  - Nemotron: 21 de 22 respuestas cortadas de 8.192 tokens tardaron entre 59 y
    106 s, y una 193 s [VERIFICADO: proxy]; el 24-09, una tardó 197,7 s.
  - [DESCONOCIDO: el cupo de la cuenta; hoy no se agotó.]
- **GitHub:** `origin` privado (`neonxzzproxzz-stack/escuadron-v2`), con Git
  Credential Manager; sin `gh`.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: cómo se presenta el agente, con qué nombre y quién lo hace.] Lo
  aplazó el usuario.
- [DESCONOCIDO: si una pregunta después de `plan` debe cerrar el turno.] Toca
  `c136a29`.
- [DESCONOCIDO: si se sube `max_tokens` para Nemotron, o se le pide repartir en
  archivos.]
- [DESCONOCIDO: si se borran los 58 hilos de prueba.]
- [DESCONOCIDO: si el usuario vio «Esperando al modelo · m:ss» con un modelo de
  verdad.] Se le preguntó; no contestó.
- [DESCONOCIDO: por qué murió la app con 127 el 24-09.] Hoy, 62 min sin caerse.
- [DESCONOCIDO: qué dio el CI de los push de hoy.]
- **Del handoff anterior, siguen abiertas:**
  - [DESCONOCIDO: si el usuario quiere «Auto» como modo plan.]
  - [DESCONOCIDO: si hay que recordar el modelo y la carpeta.]
  - [DESCONOCIDO: la licencia de la ilustración.]
  - [DESCONOCIDO: la RAM de Electron.]
  - [DESCONOCIDO: qué traer de Codex.]
  - [DESCONOCIDO: qué modelos de NVIDIA saben usar herramientas.]

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -7   # por encima de 85b23ee, solo documentacion (d9acd4e y el siguiente); ojo: 5 archivos de la otra sesion (arriba)
   npm.cmd run todo                        # 459 passed | 3 skipped (462), 18 archivos; con los de la otra sesion sin commit, SUPUESTO: un archivo y unas 2 pruebas mas
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **La sesión paralela y los hilos de prueba** (§3.1).
3. **El empujón tras `plan`** (§3.2), preguntando antes lo de `c136a29`.
4. **Nemotron y los archivos grandes** (§3.3), cuando el usuario decida.
5. **Los `? Error` de Nemotron** y **el selector** (§3.4 y §3.5).

---

*25 de septiembre de 2026. Último commit con código: **`85b23ee`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
