# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (25-09, de las 14:09 a
las 18:30 más o menos: el código se cerró a las 15:50, y después vinieron el CI
del cierre, la app abierta para el usuario, la nota de §3 y lo de OpenRouter de
§6; la conversación entera siguió en contexto, que acabó siendo largo: por eso
lo grande que falta va a una sesión nueva, §3).

**Último commit con código: `611e798`** (el registro de errores de la app).
Antes, `ed8146e` (el cierre con texto tras trabajar y el nombre), `ba30713`
(el modelo de arranque) y `b9bbea3` (la pregunta tras `plan`). Rama `master`.
**El push va justo después del commit de este documento**, con el sí del
usuario («si dale haz el push tambien»): si `git status -sb` dice «ahead», no
llegó a hacerse. Sin stash [VERIFICADO: `git stash list` vacío].

**Árbol limpio al cerrar**, salvo lo que haga otra sesión: la nota de §3 y las
correcciones de este documento van en su último commit. Mientras trabajaba,
otra sesión del usuario hizo dos commits de documentación en `master`
(`e870923` y `23b837b`); mis archivos no los tocó nadie [VERIFICADO: `git diff
| cmp - patch` antes de cada commit]. **La copia aparte de la fase 4 ya no
existe** [VERIFICADO: `git worktree list` solo da el repo; `node_modules`, con
sus 35 entradas antes y después].

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy, cuatro arreglos, el CI mirado, la skill al día y un orden de
trabajo acordado con el usuario (§3), del que quedan las fases 5 a 7.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show b9bbea3 ba30713 ed8146e 611e798`); el handoff
anterior, `git show 23b837b:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 475 pasan, 3 saltadas (478), 20 archivos, sin `error TS`,
  código 0, 222 s de pruebas (244 s en total) [VERIFICADO: `npm run todo` con
  todo lo de hoy junto, 788 MB libres al empezar]. Al empezar la sesión, antes
  de tocar nada: 461 pasan, 3 saltadas (464), código 0. `npm run construir`:
  código 0, `dist/` al día [VERIFICADO].
- **El CI, en verde en todos los push del 24 y 25-09** [VERIFICADO: la lista de
  Actions, con la sesión de GitHub que el usuario inició en el panel]: los runs
  14 a 21. El 21 (`ee9c34d`): Linux con Node 22.13 y con 24, 467/467; Windows
  con 24, 464 y 3 saltadas, igual que aquí. El 13 salió «cancelled» porque lo
  canceló el push siguiente (`cancel-in-progress`: «Canceling since a higher
  priority waiting request… exists»), y el 14 pasó. Dos avisos de GitHub, sin
  fallo: `actions/checkout@v4`, `setup-node@v4` y `setup-python@v5` son de Node
  20 y ya se fuerzan a Node 24; y `ubuntu-latest` pasa a Ubuntu 26 desde el
  19-10-2026. **El push del cierre (`97a822f`, run 22), también en verde**
  [VERIFICADO]: Linux con Node 22.13 y con 24, 478/478; Windows con 24, 475 y
  3 saltadas. El commit que corrige esta línea solo toca `handoff.md`.
- **Una pregunta del modelo después de `plan` cierra el turno** (`b9bbea3`)
  [VERIFICADO: la prueba calcada del hilo `20260925-052235-25f0`]. Con GLM 5.3,
  1 pasada: preguntó y el turno cerró, **pero esa vez no llamó a `plan`**: el
  camino exacto del fallo solo está probado con el modelo de mentira.
- **Tras trabajar, un texto de cierre cierra el turno como `terminar`**
  (`ed8146e`), salvo código sin correr o pasos del plan sin hacer, que se le
  dicen [VERIFICADO: 4 pruebas en rojo antes del código, 7/7 roturas]. Con GLM
  5.3, 1 pasada de «crea saludo.html con un hola mundo bonito»: 4 pasos, 99 s,
  código 0, **pero cerró llamando a `terminar`**: el cierre con texto solo está
  probado con el modelo de mentira.
- **El agente se llama escuadron, sin autor** (`ed8146e`) [VERIFICADO: GLM 5.3,
  1 pasada, 16 s: «Me llamo **escuadron** y soy un agente de código. El modelo
  que me mueve es `z-ai/glm-5.3`»].
- **El selector comprueba el modelo de arranque** (`ba30713`) [VERIFICADO: la
  ventana contra un proveedor de mentira]: con `falso/vetado`, la ventana dijo
  que la cuenta no podía usarlo; se cambió a `falso/bueno`, que contestó. Que
  `vetado` sale de la lista después lo prueba `selector.test.ts` por la API;
  **en la ventana no llegué a verlo** (la captura salió con el menú cerrado).
- **Los errores y avisos de la app quedan en `registro.log`** (`611e798`)
  [VERIFICADO: la app compilada contra un proveedor de mentira: el aviso del
  modelo vetado al arrancar y el error 404 de un turno, en el archivo y en
  stderr, con la ruta impresa al arrancar, y la clave de prueba en ningún
  sitio]. Lo hizo un agente en una copia aparte; lo revisé entero antes de
  meterlo, repetí sus pruebas (registro 7/7, servidor 30/30, selector 5/5,
  aislamiento 2/2) y le hice 5 roturas mías, 5/5 en rojo (él había hecho 22,
  22/22).
- **Lo de antes sigue** [MEDIDO el 25-09 de madrugada, ver `git show
  23b837b:handoff.md` §1.1]: la app contra NVIDIA 62 min sin el 127, el aviso
  al cambiar de modelo, el freno de las cortadas y el tope en el esquema.
- **La app con NVIDIA y GLM 5.3, abierta para el usuario con un vigía**
  [VERIFICADO: la salida y el `ExitCode` que apuntó el vigía]: 5 min, de 16:05
  a 16:10, y se cerró al cerrar la ventana («Ventana cerrada. Hasta luego.»),
  `ExitCode=0`, stderr vacío y sin informes de Node. Pasó la comprobación de
  arranque sin avisos. No se sabe quién cerró la ventana; lo normal es que
  fuera el usuario.
- **En su carpeta real solo hay hilos del usuario: 9** [VERIFICADO]. Los 8 de
  antes y `20260925-210534-4974` («holaaaaa», GLM 5.3, de las 16:09), de donde
  salió la nota de §3.

**No funciona, o sin comprobar:**
- **Nemotron no termina la landing de barbería** (el CSS no le cabe). Se deja
  así por decisión del usuario (§2): para archivos grandes, GLM 5.3.
- **Los `? Error` de Nemotron** («Service temporarily overloaded» dentro del
  stream): sin investigar. Desde `611e798`, los avisos de reintento quedan en
  `registro.log`, que sirve de pista.
- **Sin mirar nunca en la ventana:** el menú de la carpeta, elegir carpeta con un
  clic humano en el selector de Windows, Ctrl+K y «Ver más».
- **El reloj «Esperando al modelo» con un modelo de verdad:** preguntado dos
  veces; sin respuesta.
- **El error del hilo «hi»** (`20260925-051538-7ad0`) se perdió y no se puede
  recuperar; los que vengan quedarán en `registro.log`.
- **Los modelos vetados vuelven a la lista al reiniciar la app.** Es a
  propósito (§2).
- **`registro.log` con uso de verdad:** en los 5 min de la app del usuario no
  hubo ni un error ni un aviso, así que el archivo no llegó a crearse
  [VERIFICADO]. Solo está visto con el proveedor de mentira.

### 1.2 Lo que cambió en esta sesión

| Commit | Archivos | Qué hace |
|---|---|---|
| `b9bbea3` | `bucle.ts`, `bucle.test.ts`, `CLAUDE.md` | `trabajando` ya no se enciende con `plan`: solo con una herramienta que no sea de solo lectura |
| `ba30713` | `servidor.ts`, `selector.test.ts`, `CLAUDE.md` | Al arrancar, `comprobarModelo` con el modelo de arranque, sin esperar; con `false` se veta y se anota un `aviso`, que `empezar()` repite mientras siga siendo ese modelo |
| `ed8146e` | `bucle.ts`, `bucle.test.ts`, `CLAUDE.md` | Tras trabajar, un texto sin herramientas cierra con `fin`, salvo `planPendiente` y `frenoSinCorrer` (este, compartido con `terminar`); `loEscribioElBucle` reconoce los dos; el nombre, en `sistemaDelTurno` |
| `611e798` | `registro.ts` (nuevo), `servidor.ts`, `app.ts`, `registro.test.ts` (nueva), `servidor.test.ts`, `aislamiento.test.ts`, `CLAUDE.md` | La opción `registrar` del servidor recibe cada `error` y `aviso` con el modelo y la carpeta de ahora; la app lo escribe en `registro.log` (UTC, tabuladores, clave tapada, rota a 1 MB) y por stderr |

Pruebas: de 464 a 478 (+1 `bucle` en `b9bbea3`, +2 `selector`, +2 `bucle` en
`ed8146e` y dos cambiadas, +7 `registro`, +2 `servidor`).

**Cómo se probó** [VERIFICADO]: cada prueba nueva, en rojo antes del código
(las de `registro.test.ts`, por el módulo que faltaba y después por las
roturas). Roturas a propósito, una por línea, copiando antes y con `cmp` al
restaurar: 2/2 (`b9bbea3`), 4/4 (`ba30713`), 7/7 (`ed8146e`), 5/5 mías y 22/22
del agente (`611e798`). Una batería al final de cada fase con todo junto.

**Fuera del repo:** la skill `agente-herramientas` (no es un repo git):
- `SKILL.md`: la fila «Devolver al trabajo…», al día (ni leer ni `plan`
  cuentan como trabajo).
- `references/prompt-de-sistema.md`, punto 3: lo mismo, con los dos casos
  medidos y el coste aceptado.
- `references/bucle-y-presupuesto.md`: punto 7 de los reintentos (que `/models`
  liste un modelo no quiere decir que la cuenta pueda usarlo) y un párrafo en
  «Eventos, no prints» (los errores, a un archivo con la clave tapada).

---

## 2. Decisiones de esta sesión

Todas del usuario, en dos rondas de preguntas, salvo donde se dice:

- **Después de `plan`: «si no escribió, cierra».** `plan` deja de contar como
  trabajo. Cambia la decisión de `c136a29`, con su sí. *Descartado:* «si acaba
  en ?, cierra» (adivina por el texto, y «Dime qué quieres» seguiría en bucle),
  las dos juntas, y «cualquier texto cierra».
- **Tras escribir: «cierra si ya verificó».** Un texto tras trabajar cierra como
  `terminar`, salvo código sin correr. **El segundo freno, pasos del plan sin
  hacer, lo añadí yo**, para que un «ahora escribo el CSS» que no llama a nada
  no cierre a medias; en el caso medido (hilo `…18a8`) no había plan, así que no
  le estorba. *Descartado:* dejarlo como estaba (una petición de más) y
  «cualquier texto cierra».
- **El nombre: «escuadron», sin autor.**
- **Nemotron y los archivos grandes: se deja así.** *Descartado:* pedirle
  repartir el CSS en varios archivos y subir `max_tokens` (sigue cerrado).
- **La API de NVIDIA, sí** («Sí, NVIDIA»); la de Token Harbor, no. Hoy: 3
  pasadas cortas de GLM 5.3.
- **El selector: comprobar al arrancar, y los vetados en memoria.** Que el aviso
  se repita en cada conversación nueva es mío: sin eso, «Nueva conversación»
  lo borraba y el primer mensaje volvía al 404 en crudo.
- **Recordar el modelo y la carpeta al cerrar: los dos.** Lo que se pase a mano
  (`--dir`, `ESCUADRON_MODELO`) manda; el modelo guardado pasa por la
  comprobación de arranque; una carpeta que ya no existe vuelve a la de `--dir`.
  **Sin hacer: fase 6.**
- **Un selector «Auto / Plan» en la ventana**, junto al del modelo, que se
  cambia entre turnos; «Plan» es lo que hoy es `--plan`. **Sin hacer: fase 6.**
- **El registro de errores, con el diseño que di yo** (el usuario pidió que los
  errores no se perdieran). Del agente: dos funciones en vez de una (la línea
  sale por stderr antes de tocar el disco) y la carpeta colgada de
  `carpetaDeHilos()`.
- **Trabajar de 2, con reglas** (acordado con el usuario, que quiere «no perder
  la calidad de resolución»): una sola cosa pesada a la vez en 4 GB, archivos
  distintos, y una batería al final. Hoy, la fase 4: la A aquí y la B con un
  agente en una copia aparte.
- **Commits y push**, con su sí en cada fase.
- **Siguen en pie** las de `CLAUDE.md` y estas, del usuario: las claves de Token
  Harbor y UnoRouter no se rotan (14-09); macOS no corre en cada push; guardar
  el hilo sin filtrar secretos por contenido; nada en la ventana que no funcione
  «de momento»; el aspecto es la maqueta del usuario; `max_tokens` no se sube.

---

## 3. Qué falta, por prioridad

**Hechas hoy: las fases 1 a 4** (cerrar lo del 25-09, el CI, la ronda de
decisiones y el código pequeño). **Nada quedó a medias dentro de ellas**; lo
que no se pudo demostrar está dicho en §1.1. **Las fases 5 a 7, en una sesión
nueva**: la conversación de hoy acabó larga, y la 6 obliga a leer `ventana.ts`
(1.290 líneas) y `servidor.ts` enteros.

**Cuándo se hace de 2** sin perder calidad: con 4 GB de RAM, (1) una sola cosa
pesada a la vez (la batería, o la app con Edge), (2) archivos distintos, y (3)
una sola batería al final con todo junto. La receta del agente en una copia
aparte, en §5.

5. **Probar con cosas de verdad, de 2** (1 h o más):
   - A: los `? Error` de Nemotron con el proxy. Casi todo es esperar a NVIDIA, y
     puede no salir. Empezar por mirar `registro.log` tras usar la app;
   - B: lo nunca mirado de la ventana. Necesita los clics del usuario en el
     selector de Windows.
   Con el vigía puesto, así se vigila también el 127.
6. **Funciones medianas, una por una** (las dos tocan `servidor.ts`, `app.ts` y
   `ventana.ts`; 1–2 h cada una):
   - recordar el modelo y la carpeta al cerrar (decisión de §2);
   - el selector «Auto / Plan» (decisión de §2);
   - deshacer desde la ventana (sin decidir la forma).
7. **Electron.** Días. Antes, medir la RAM que gasta: si no cabe en 4 GB, no se
   empieza. Instalarlo pide permiso.
- **Ideas del propio agente** (GLM 5.3, 25-09): `notas/autocritica-del-agente.md`.
  Sin decidir ni medir; para cuando se busque qué mejorar.
- **Un banco de verdad (propuesta, sin decidir):** el usuario preguntó qué nota
  le daría a escuadron en un benchmark. Respuesta: el arnés, 7,5–8/10 (opinión,
  no medida); resolver tareas, no se sabe, porque el banco de 3 tareas da 15/15
  y ya no distingue. Propuesta: de 10 a 15 tareas en tres niveles que hoy
  fallen, juez = las pruebas corriendo después, N=5, y el mismo modelo en
  escuadron y en OpenCode para aislar lo que aporta el arnés. Se le preguntó
  si va como fase propia; no contestó (§7).
- **Menor, sin prisa:** subir las versiones de las acciones de Node 20 en
  `pruebas.yml`, y mirar el primer run tras el 19-10-2026 (Ubuntu 26).

---

## 4. Bugs abiertos

- **Nemotron no termina la landing** [MEDIDO el 25-09, proxy]: el CSS se cortó 19
  veces seguidas, con el 96 % de los tokens de salida en respuestas que NVIDIA
  tiró. Detalle en `git show 23b837b:handoff.md` §4. Se deja así (§2); el freno
  de `3b9fcc2` corta ahora a las 4.
- **Los `? Error` de Nemotron** y el **127**: sin tocar. Detalle en `git show
  4deea94:handoff.md`, §4.
- **De antes, sin tocar:** la lista «De antes» de `git show 4deea94:handoff.md`,
  §4.

---

## 5. Trampas nuevas y recetas

Lo permanente ya está en `CLAUDE.md`. Aquí, lo de hoy:

- **Otra sesión puede hacer commits en `master` mientras trabajas**, no solo
  editar archivos: hoy `HEAD` avanzó dos veces bajo esta sesión. Antes de cada
  commit: `git fetch`, `git status -sb`, `git log --oneline -3`, y `git diff |
  cmp - <patch>` para saber que tus archivos siguen siendo tuyos.
- **Un guion que rompe «la línea X» tiene que negarse si X se repite**, o
  romperá la que no es. [VERIFICADO, hoy] `frenadoUnaVez = true;` está dos
  veces en `bucle.ts`; el guion eligió la de `terminar`, y el rojo que salió no
  probaba la línea nueva. Se vio por el número de línea que imprime el guion: el
  guion siguiente se niega si casa más de una vez (`} catch {` casaba 3).
- **Un agente en una copia aparte, para trabajar de 2** [VERIFICADO, hoy]:
  1. `git worktree add --detach <scratchpad>/limpio-b HEAD` y `cmd //c mklink
     //J "<limpio-b>\node_modules" "<repo>\node_modules"`.
  2. El encargo, cerrado: la ruta de la copia; que no toque el repo de verdad,
     ni CLAUDE.md ni handoff.md, ni haga commit; que corra solo suites sueltas
     (la batería, una al final y aquí); el diseño; y un informe con números.
  3. Al acabar: revisar el diff entero, `git diff > b.patch` en la copia, `git
     apply --check` y `git apply` en el repo, copiar los archivos nuevos y
     comparar con `cmp` (sin los CR) que quedaron iguales.
  4. Repetir sus suites, romper tú las líneas clave y correr la batería.
  5. **Primero `cmd //c rmdir "<limpio-b>\node_modules"` y solo después `git
     worktree remove --force`**, y contar las entradas de `node_modules` antes y
     después.
- **Partir un archivo entre dos commits sin `git add -p`** (no hay modo
  interactivo): copia el archivo entero, quita con un guion por líneas lo del
  segundo commit, haz el primero, y restaura la copia para el segundo. Hoy, con
  `CLAUDE.md`.
- **Una captura del panel justo después de Enter puede no traer el mensaje**
  [VERIFICADO]: espera 1–2 s y lee el DOM (`document.body.innerText`) antes de
  sospechar de la ventana. **En el selector de modelo, el primer clic fuera del
  menú solo lo cierra.**
- **`Get-Content` de PowerShell 5.1 lee un UTF-8 sin BOM como ANSI** (`Â·`):
  léelo con `cat` desde Git Bash.
- **Recetas.** Sus guiones están en el scratchpad de esta sesión y se perderán:
  - *La prueba corta con el modelo de verdad*: `real/correr.ps1`. Lee
    `NVIDIA_API_KEY_MUSE` del `.env` de `..\escuadron` sin imprimirla, pone
    `LOCALAPPDATA` en el scratchpad y lanza `dist/cli.js` con `Start-Process`.
    Recibe el encargo, el modelo y los pasos. Para saber cómo cerró el turno,
    mira el último mensaje del hilo que deja en ese `LOCALAPPDATA`.
  - *El proveedor de mentira*: `ventana/falso.cjs <puerto>`, unas 60 líneas.
    `/models` con dos modelos; `falso/vetado` da el 404 de NVIDIA a todo, y
    `falso/bueno` contesta en streaming con `usage`.
  - *El registro de extremo a extremo*: `ventana/e2e-registro.sh`. Lanza el
    proveedor y la app compilada con `falso/vetado` y `--sin-ventana`, manda un
    mensaje con `curl` y la llave de su salida, para los dos procesos y
    enseña stdout, stderr y `registro.log`, y busca la clave.
  - *El vigía de la app del usuario*: `app-vigia/vigia.ps1 -Log <carpeta>`,
    lanzado oculto con `Start-Process powershell … -WindowStyle Hidden`. Lee
    `NVIDIA_API_KEY_MUSE` sin imprimirla, arranca `dist/app.js --dir
    escuadron-v2\trabajo` con `--report-on-fatalerror`, stdout y stderr a
    archivo, y al acabar apunta en `vigia.txt` el `ExitCode`, la hora y los
    minutos. Usa el `LOCALAPPDATA` de verdad. Su salida del 25-09 sigue en ese
    scratchpad, que es el de la sesión `95c7cf94`.
  - Las del handoff anterior (el proxy de medida, los vigías, la sonda), en
    `git show 23b837b:handoff.md` §5.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo del entorno | El `.env` de la carpeta desde la que se lanza (`escuadron-v2\.env`: DeepSeek por Token Harbor). Lo del entorno manda |
| `NVIDIA_API_KEY_MUSE` | `medir.js` sin `OPENAI_API_KEY`; para la app y la CLI, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` (también `_NEMOTRON` y `_GEMMA`, sin uso en el v2) |
| `ESCUADRON_MODELOS` | `src/app.ts` → `src/modelos.ts` | Entorno, opcional: la lista del selector (también se comprueba al elegir y al arrancar) |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |
| `LOCALAPPDATA` | datos de la app (`escuadron\{puntos,comandos,hilos,ventana}` y `escuadron\registro.log`) | Cámbiala al scratchpad al probar; la app del usuario, con la de verdad |

Hoy se usó `NVIDIA_API_KEY_MUSE`, sin imprimirla: el guion la leía del `.env` y
la pasaba por el entorno [VERIFICADO: tres pasadas de la CLI con GLM 5.3]. No se
abrió el `.env` del repo. [DESCONOCIDO: si la cuenta de Token Harbor sigue
sirviendo.] [DESCONOCIDO: si la clave de NVIDIA que el usuario pegó en el chat
el 23-09 es la misma que `NVIDIA_API_KEY_MUSE` y si se regeneró.]

- **Máquina:** de 215 a 788 MB libres hoy [VERIFICADO], con la app de Claude y
  varias sesiones abiertas. Node v24.15.0.
- **NVIDIA:** GLM 5.3, 3 pasadas (116 s, 16 s y 99 s) [VERIFICADO]. Lo demás, en
  `git show 23b837b:handoff.md` §6. [DESCONOCIDO: el cupo de la cuenta; hoy no
  se agotó.]
- **GitHub:** `origin` privado (`neonxzzproxzz-stack/escuadron-v2`), con Git
  Credential Manager; sin `gh`. El 25-09 el usuario inició su sesión en el
  panel del navegador [VERIFICADO ese día]. [SUPUESTO: que siga iniciada en la
  sesión siguiente.]
- **OpenRouter, como otro proveedor gratis** (el usuario preguntó cómo
  conseguirlo; no ha creado cuenta ni clave, o no lo ha dicho):
  - [VERIFICADO, 25-09: su lista pública `/api/v1/models`] 459 modelos, 17
    gratis (`:free`) y 16 de ellos con herramientas. Entre ellos,
    `qwen/qwen3.8-27b:free`, `nvidia/nemotron-3-super-120b-a12b:free`,
    `poolside/laguna-s-2.1:free` y el Nemotron ultra. Ninguno probado con
    escuadron.
  - [Según su documentación, 25-09] 20 peticiones por minuto; al día, 50 sin
    haber comprado créditos, y 1.000 si se compraron 10 alguna vez. Cada paso de
    escuadron es una petición, y elegir modelo en el selector gasta otra.
  - Se conecta con `OPENAI_BASE_URL=https://openrouter.ai/api/v1` y **siempre
    con `ESCUADRON_MODELOS`**: de los 459, pasan el filtro de nombres del
    selector 454, y 438 de ellos son de pago [VERIFICADO].
  - [SUPUESTO: un modelo de pago sin créditos da un error que no es 404; si es
    así, `puedeUsar` no lo veta y el selector cambia igual, y la regla de
    CLAUDE.md sobre «otro error» solo vale para NVIDIA. También es SUPUESTO que
    sin créditos no se pueda gastar dinero.]

---

## 7. Preguntas abiertas

- [DESCONOCIDO: la forma de «deshacer desde la ventana».] Preguntarlo al llegar.
- [DESCONOCIDO: si el banco de verdad de §3 va como fase propia.] Preguntado;
  sin respuesta.
- [DESCONOCIDO: si el usuario creará la clave de OpenRouter (§6).]
- [DESCONOCIDO: si el usuario vio «Esperando al modelo · m:ss» con un modelo de
  verdad.] Preguntado dos veces; sin respuesta.
- [DESCONOCIDO: quién cerró la tercera corrida de la app el 25-09 de
  madrugada.] Preguntado; sin respuesta.
- [DESCONOCIDO: por qué murió la app con 127 el 24-09.]
- **Siguen abiertas de antes:** la licencia de la ilustración, la RAM de
  Electron, qué traer de Codex, qué modelos de NVIDIA saben usar herramientas.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -7   # al dia con origin; arriba, tres de documentacion y luego 611e798 y ed8146e
   npm.cmd run todo                                  # 478 pruebas, 20 archivos: 475 passed | 3 skipped
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **Seguir §3 por la fase 5**, o por la 6 si el usuario prefiere las funciones.

---

*25 de septiembre de 2026, por la tarde. Último commit con código:
**`611e798`**. Este documento va en el commit siguiente y no puede llevar su
propio hash.*
