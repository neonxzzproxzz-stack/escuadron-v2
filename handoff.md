# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (del 26-09 hacia las 12:57
al 27-09 a las 07:49, hora −05:00, con pausas largas [VERIFICADO: `date` y
`git log --date`]).

**Último commit con código: `9b27677`** (27-09 01:18, el arreglo del aviso de
cambio de modelo, hecho por el piloto y fusionado). Después solo hay texto:
`fadd8ce` (`CLAUDE.md`), `ae7760c` (este archivo), `9da4f09` (una tarea
aprobada del piloto), el cierre (`b9942ef`) y su corrección (el commit
siguiente). **`master` va 10 commits por delante de `origin`, sin subir** (9
antes de la corrección [VERIFICADO: `git status -sb`]): el CI de GitHub no ha
corrido nada de esta sesión. Sin stash [VERIFICADO: `git stash list` vacío].
Árbol limpio antes de la corrección.

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Y desde el 26-09, que escuadron dirija a Claude Code (y más
adelante a Codex y Cursor) para que trabaje por él, al final también de noche.
Esta sesión construyó eso: **el piloto v0**, y ya hizo dos tareas de verdad.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y trampas permanentes: `CLAUDE.md`** (el piloto tiene su
sección, «El piloto»). Aquí no se repiten. **Historia:** `git log`; el porqué
de cada cambio, en su mensaje de commit; el handoff anterior, `git show
5625ec8:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería en `9da4f09` (el `master` de hoy):** 635 pasan, 4 saltadas
  (639), 28 archivos, código 0, 7 min [VERIFICADO: la batería de antes de la
  tercera corrida del piloto, en su copia, `bateria-antes-1.log` de
  `20260927-015041-aviso-de-corte`]. Al empezar la sesión, en `5625ec8`: la
  primera salió con el aborto nativo en `servidor.test.ts` (496 pasan, 4
  saltadas, 42 sin correr; 280 MB libres), la suite sola 43/43 y la repetida
  538 + 4 saltadas (542), código 0 [VERIFICADO].
- **El banco de lectura sigue fallando como debe:** 2 casos mal, código 1
  [VERIFICADO: `node banco/lectura/comprobar.js`].
- **El piloto v0** (`src/piloto/`, reglas en `CLAUDE.md`): lee una tarea
  aprobada (commiteada en `master`, en `piloto/tareas/`), crea una copia aparte
  con su rama, corre la batería ANTES, lanza `claude -p` (Opus 5.5, `xhigh`),
  lo juzga él y escribe un informe con el veredicto primero. Se lanza con
  `node dist/piloto/cli.js <tarea>` (así se corrió siempre; [SUPUESTO] `npm.cmd
  run piloto -- <tarea>` vale igual, no se probó); `--ensayo`, `--lista` y
  `--sonda`. Sus 92
  pruebas pasan, con Claude y batería de mentira [VERIFICADO: `npx vitest run
  piloto`, 7 archivos]; **49 roturas a propósito, todas en rojo** [VERIFICADO:
  guiones de roturas de esta sesión].
- **La sesión de `claude -p` está iniciada** (plan Pro) [VERIFICADO: `claude
  auth status` → `loggedIn: true`, `subscriptionType: pro`, tras el `auth
  login` del usuario el 27-09].
- **La sonda con Opus 5.5** (27-09 00:26): `success`, informe estructurado bien,
  ninguna línea rara, ~0,21 USD estimados [VERIFICADO]. Con ella la forma del
  flujo dejó de ser supuesta.
- **Tres corridas del piloto** (informes en
  `%LOCALAPPDATA%\escuadron\piloto\corridas\<id>\informe.md`):
  1. `20260927-004209-aviso-modelo`: **NO CORRIO**. La batería de antes salió
     roja (6 fallan) por un fallo del propio piloto, y paró sin lanzar a
     Claude, que es para lo que está esa batería. Arreglado en `bd53582` (§5).
  2. `20260927-010304-aviso-modelo`: **REVISAR**, y fusionada. 3 commits, 5
     pruebas nuevas que fallan contra el código viejo, batería después 635 + 4
     (639); 66 turnos, 17 min, ~3,74 USD estimados; semana 85% → 86%, 5 h 38%
     → 56% [VERIFICADO: su informe].
  3. `20260927-015041-aviso-de-corte`: **REVISAR, SIN FUSIONAR** (§3.1). 2
     commits, 7 de 161 pruebas fallan contra el código viejo, batería después
     645 + 4 (649); 77 turnos, 17 min, ~4,22 USD estimados; semana 88% → 89%,
     5 h 64% → 82% [VERIFICADO: su informe].
- **El aviso de cambio de modelo ya no miente tras un turno muerto** (`9b27677`,
  del piloto). [VERIFICADO con GLM 5.3 por NVIDIA, 27-09, 6 peticiones: GLM →
  un modelo que da 404 → GLM ya no lleva aviso falso y el hilo guarda a GLM; en
  GLM → `glm-5.3-flash` → GLM, GLM atribuyó bien cada respuesta.]
- **Lo de antes sigue** [MEDIDO el 25 y 26-09, ver `git show
  5625ec8:handoff.md` §1.1]: el deshacer desde la ventana, los hilos retomados
  con sus botones, los nombres que Windows no admite, la app con la carpeta y
  el modelo de la última vez, el selector Auto / Plan.

**No funciona, o sin comprobar:**
- **El aviso de corte tras un turno muerto de OTRO modelo**: arreglado en la
  rama `piloto/aviso-de-corte-20260927-015041`, pero sin fusionar (§3.1, §4).
- **El índice de los puntos de deshacer tras `podar`** (§4): SUPUESTO por
  lectura.
- **El CI con el piloto:** nada de esta sesión ha corrido en Linux. [SUPUESTO:
  las pruebas del piloto pasan fuera de Windows (enlace simbólico en vez de
  unión, la de PowerShell se salta); nadie lo ha visto.]
- **El modo Plan con un modelo de verdad: nunca.**
- **Rehacer no sobrevive a cerrar la app**: a propósito.
- **De antes, sin tocar:** [SUPUESTO] el punto o espacio final de un nombre,
  «mira los cambios» corrió `git diff` del repo entero, Nemotron no termina la
  landing, los `? Error` de Nemotron, el 127 del 24-09, el menú de la carpeta
  con un clic humano, Ctrl+K, «Ver más», el reloj «Esperando al modelo» con un
  modelo de verdad.

### 1.2 Lo que cambió en esta sesión

| Commit | Qué hace (el porqué, en su mensaje) |
|---|---|
| `2176fb5` | El piloto v0: `src/piloto/` (11 módulos), `piloto/encargo.md`, la primera tarea, 9 archivos de pruebas, `npm run piloto`; `matarArbol` y `Tuberia` exportadas de `caja.ts` sin cambiarlas |
| `bd53582` | Lo que salió al usarlo: el push bloqueado sin romper git, `claude` desde fuera de la app (MSIX), el freno de uso, el flujo medido con la sonda |
| `30b51a2`, `9b27677`, `fadd8ce` | Del piloto: el aviso de cambio de modelo nombra a quien contestó de verdad (`src/bucle.ts`, `pruebas/bucle.test.ts`, `CLAUDE.md`) |
| `ae7760c` | Este archivo: el bug cerrado |
| `9da4f09` | Tarea aprobada: `piloto/tareas/aviso-de-corte.md` |
| (el siguiente) | Este cierre: `handoff.md` y `CLAUDE.md` |

`git diff --stat 5625ec8..9da4f09`: 29 archivos, +3.963 −28 [VERIFICADO].

Los módulos del piloto, en una línea cada uno: `proceso.ts` lanza sin shell y
mata el árbol; `bateria.ts` lee el resumen de vitest; `revision.ts` revisa el
diff; `claude.ts` busca `claude`, arma la orden y el entorno y lee el flujo;
`git.ts` hace la copia y la huella de lo que no es de su rama; `tareas.ts` lee
lo aprobado; `despierto.ts` impide que Windows se suspenda; `informe.ts`
juzga y escribe; `piloto.ts` lo junta, más la sonda; `opciones.ts` y
`cli.ts`, la orden.

**Fuera del repo:** la memoria del usuario (`piloto-v0-escuadron.md`) y la
carpeta de datos del piloto (§6). La skill `agente-herramientas` no se tocó.

---

## 2. Decisiones de esta sesión

Del usuario:
- **Construir el piloto hoy**, aunque la sesión empezó con «hoy todavía no se
  toca código» («va créalo con bases sólidas»).
- **La forma:** en la terminal («lo que sea mejor para que lo maneje Claude
  Code»), la tarea del aviso de modelo, commits pequeños en su rama. Opus 5.5 y
  esfuerzo Extra ya venían decididos del 26-09.
- **«Recomendado»:** si Claude iba a preguntar, elige la opción que marcaría
  como recomendada, solo si es reversible y cabe en su rama, y lo apunta; lo
  importante lo deja para la persona. Va como regla en el encargo, porque con
  `--permission-prompts none` no existe la herramienta de preguntar.
  *Descartado por ahora:* contestar sus preguntas desde el piloto con el SDK de
  TypeScript (posible más adelante).
- **Codex, después y como revisor del diff**, no en la v0.
- **El freno de uso** («con freno de uso»): corta a Claude si la semana del plan
  llega al 92%. *Descartados:* lanzar sin freno, y esperar al reinicio del
  miércoles.
- **Una tarea cada vez, y la siguiente desde el `master` con la anterior
  fusionada** («que resuelva uno y cuando se resuelva el 1, que vaya por el
  otro, así como yo»). *Descartado:* las dos a la vez desde la misma base.
- **Fusionar la del aviso de modelo** tras la revisión, hacer la prueba corta
  con NVIDIA y cerrar el bug aquí.
- Commit de todo lo del piloto (el push no se pidió).

Míos (reversibles, con su porqué en el código o en el commit):
- La copia de Claude, un worktree en la carpeta de datos, fuera del repo, con
  `node_modules` por unión. *Descartado:* el `--worktree` de Claude Code: el
  piloto necesita controlar la copia (la unión, quitarla sin llevarse
  `node_modules`, la segunda copia del juez). [SUPUESTO: dónde la pone
  `--worktree`; no se miró.]
- **Aprobar es commitear:** las tareas y el encargo se leen del commit de la
  base.
- La batería ANTES de lanzar a Claude, para no gastar el plan si falla el
  entorno.
- El juez corre las pruebas nuevas contra el código viejo, en una segunda copia
  desechable.
- Sin `--bare`: pide una clave de API y no usa la suscripción. Sin MCP
  (`--strict-mcp-config`). *Descartado:* `--permission-mode auto` (el
  clasificador; no se sabe si el plan Pro lo tiene). Se usa `acceptEdits` más
  listas de permitidos y prohibidos, decididas en código.
- `Bash(node *)` permitido, porque el listón lo pide (los guiones de roturas).
  Lo sujetan la copia aparte, el entorno sin claves ni push, y la persona, que
  lee el diff y la lista de comandos.
- Cuatro veredictos: PASA, REVISAR, NO PASA y NO CORRIO. El informe de Claude
  solo puede empeorarlo.
- Lanzar el piloto desde esta sesión como proceso aparte (`Start-Process`), no
  como tarea de fondo del Bash. [SUPUESTO: que esa tarea de fondo tenga plazo;
  no se probó. Ver `CLAUDE.md`.]

**Siguen en pie** las de `CLAUDE.md` y las de `git show 5625ec8:handoff.md` §2.

---

## 3. Qué falta, por prioridad

1. **Decidir la rama `piloto/aviso-de-corte-20260927-015041`.** Mi revisión (en
   la conversación, no escrita en ningún otro sitio): buena para fusionar,
   riesgo bajo. El corte guarda ahora de qué modelo era el turno y si tocó
   algo (`turnoCortado`, opcional en el hilo, validado con zod), los dos textos
   viejos no cambian y los hilos viejos se leen igual. El usuario no contestó
   antes de cerrar. Si dice que sí: `git merge --ff-only` desde `master`,
   `npm run construir`, y la prueba corta con GLM del turno muerto (§5,
   recetas): tiene que dejar de dudar de su propia respuesta. Claude sugiere
   además una frase en `CLAUDE.md` («"Lo hecho sigue en el disco" solo se dice
   con `pudoTocar`…»: añadir el aviso al modelo, `notaTrasUnCorte`).
2. **La segunda tarea: el índice del deshacer tras `podar`** (§4). Se escribe
   DESPUÉS de fusionar la 1, sobre el código de entonces; esfuerzo `max`
   (toca lo que decide qué archivos del usuario vuelven atrás). **Depende del
   uso:** la semana iba al 89% (reinicia el miércoles 30 a las 04:00) y cada
   tarea gasta ~18 puntos de la ventana de 5 h [VERIFICADO: los dos informes].
   Sin preguntarle al usuario, no se lanza antes del miércoles.
3. **Mejoras del piloto vistas al usarlo:**
   - Las órdenes compuestas: le negaron 2 por corrida [VERIFICADO: los dos
     informes], todas del tipo `cd "<copia>" && …` con `for`, `$(…)`, `echo`,
     `grep` o una salida a `../` o `/tmp`. No perdió nada, pero gasta turnos.
     [SUPUESTO sobre la causa: añadir `Bash(cd *)` a `PERMITIDAS` quizá no
     baste.] Antes de tocar las listas, mirar en la documentación de Claude
     Code cómo se juzgan los permisos de una orden compuesta.
   - Un freno también para la ventana de 5 h: es la que aprieta.
   - Tras ~2 tareas de día que salieron REVISAR sin fallos del juez, el
     criterio acordado para pasar a la noche era **3 tareas de día** y que
     revisar cueste ~15 min (memoria del usuario). Falta una, y antes, la
     orden para programarlo de noche.
4. **El fallo de la caja con `GIT_CONFIG_*`** (§4): hay un botón de tarea
   aparte en la app. [DESCONOCIDO: si el usuario la lanzó.]
5. **Subir los 10 commits** con el sí del usuario, y mirar el CI (§1.1).
6. **De antes, como estaban:** un banco que hoy falle (10–15 tareas), la shell
   y los «ojos» (la shell reabre una regla cerrada), la Fase 5, los pulidos de
   Auto / Plan, Electron (antes, medir la RAM), las acciones de Node 20 en
   `pruebas.yml`, las ideas de `notas/autocritica-del-agente.md`.

---

## 4. Bugs abiertos

- **El aviso de corte tras un turno muerto de OTRO modelo.** Con GLM 5.3 →
  un modelo que da 404 → GLM 5.3, el mensaje lleva «(Tu turno anterior se
  corto por un fallo al hablar con el modelo antes de que acabara. Lo que
  llegaste a hacer sigue en el disco.)», y GLM contestó «No puedo asegurarlo:
  la respuesta anterior ("uno") pudo escribirla otro modelo, porque me consta
  que ese turno se cortó por un fallo…» [VERIFICADO, 27-09]. Causa: `corte`
  guarda cómo acabó, no de quién era ni si tocó algo; por eso dice «sigue en
  el disco» también cuando el turno no tocó nada, aunque fuera del mismo
  modelo [VERIFICADO leyendo `TRAS_UN_CORTE`], contra la regla de `pudoTocar`
  de `CLAUDE.md`. **Arreglado en su rama, sin fusionar** (§3.1).
- [SUPUESTO, por lectura; lo vio el piloto] **El índice de los puntos de
  deshacer tras `podar`.** En `turnoEnMarcha` (`src/bucle.ts`),
  `mensajeDelTurno = this.mensajes.length - 2` se calcula ANTES de
  `podar(this.mensajes)`, que quita mensajes del principio en una
  conversación larga; y los puntos de turnos anteriores (`puntosPropios`)
  tampoco se corren. El índice solo lo usan `retomar` (descarta el punto si no
  cae en un mensaje del usuario) y `repasar` (pinta el botón detrás de su
  mensaje): al reabrir un hilo largo, el botón puede salir bajo otro mensaje o
  perderse. En vivo no se nota. Lo frena que la ventana enseña qué cambia
  antes de deshacer. Nadie lo ha reproducido con una prueba.
- **`entornoSinClaves` rompe git si el entorno trae `GIT_CONFIG_*`**
  (`src/caja.ts`): se lleva `GIT_CONFIG_KEY_0` (lleva KEY en el nombre) y deja
  las otras dos, y todo git falla con «error: missing config key
  GIT_CONFIG_KEY_0 / fatal: unable to parse command-line config» [VERIFICADO
  al depurar el piloto, 27-09]. El piloto ya no mete esas variables, pero
  un usuario que las tenga tiene git roto dentro de `correr`.
- [SUPUESTO] **Hilos guardados entre el 25 y el 27-09 con un turno muerto tras
  cambiar de modelo** guardan en `modelo` el que no contestó: al retomarlos,
  el aviso viejo miente igual (lo dejó dicho el piloto; raro, no probado).
- [SUPUESTO] **El punto o el espacio final de un nombre**, y **Nemotron, los `?
  Error` y el 127**: como estaban.

---

## 5. Trampas nuevas y recetas

Las permanentes ya están en `CLAUDE.md`. Hoy entraron allí: la app MSIX con el
`AppData` virtualizado, el `claude` sin sesión propia, `GIT_CONFIG_*` y el
filtro de claves, el «job» de Windows que falsea las pruebas de matar el
árbol, el heredoc del Bash de Claude, y cuánto gasta una tarea. De hoy solo:

- **Una orden para la terminal del usuario va en PowerShell**, con `&` y
  `$env:`, y con la ruta de verdad del paquete. [VERIFICADO: la de Git Bash dio
  «Token 'auth' inesperado en la expresión o la instrucción»; la de
  `%APPDATA%` dio «El término '…claude.exe' no se reconoce como nombre de un
  cmdlet».] La buena:
  `& "$env:LOCALAPPDATA\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\claude-code\2.1.281\claude.exe" <args>`.
- **Esta sesión gasta del mismo plan que el piloto**: la semana pasó de 86% a
  88% entre dos tareas, sin tarea en marcha [VERIFICADO: los dos informes].
  [SUPUESTO] Vigilar al piloto evento a evento lo agrava (cada aviso es un
  turno): filtra al final, al freno y a los errores.
- **Una batería de 745 s (en vez de ~250) con 4 rojos por plazo**, con 300 MB
  libres [VERIFICADO]. Tres eran las pruebas de git del piloto, con el plazo
  por defecto de vitest (5 s; 10 s el `beforeEach`), que se subieron a 30 s
  antes del primer commit (`2176fb5` [VERIFICADO: `git log -S`]); la cuarta,
  `cli.test.ts` (la CLI sin acabar en 25 s). Coincidió con el clon del ensayo,
  pero eso no lo explica: el clon duró segundos. Con los plazos subidos, las
  tres baterías siguientes salieron verdes (624, 628 y 630 pasan, más 4
  saltadas).
- **Recetas de esta sesión** en su scratchpad
  (`%TEMP%\claude\C--Users-samuel--claude\355e5862-…\scratchpad`), que se
  perderán:
  - `romper-piloto.cjs <roturas.json> [id…]`, desde la raíz del repo: cada
    rotura es `[id, archivo, texto exacto (una vez), por qué, prueba]`; copia,
    rompe, corre la prueba y restaura. El JSON se escribe con la herramienta de
    archivos (heredoc, no: ver `CLAUDE.md`).
  - `nvidia-aviso-modelo.mjs [otro-modelo] [solo-b]`, sobre `dist/`: la prueba
    corta del aviso con GLM 5.3 (el turno muerto con un modelo inventado que da
    404, y a → b → a).
  - `con-entorno-del-piloto.mjs <suites…>`: corre suites con el entorno exacto
    que el piloto le da a la batería de la copia.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo de `git show 5625ec8:handoff.md` §6 sigue, y además:

- **`claude`**: el de la app, `claude-code\2.1.281\claude.exe` (hay también la
  2.1.280). Desde dentro de la app, en `%APPDATA%\Claude\…`; desde fuera, en
  `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\…`.
  `ESCUADRON_CLAUDE` puede apuntar a otro (opcional). Su sesión, en
  `~\.claude` (el `auth login` del 27-09).
- **El piloto:** `%LOCALAPPDATA%\escuadron\piloto\` → `corridas\<id>\` (el
  informe, `claude.jsonl`, las baterías, `corrida.json`,
  `gitconfig-sin-push`), `sondas\<fecha>\`, y `piloto.lock` mientras corre.
  Hay dos corridas de ensayo (`20260926-235220`, `20260927-001709`) que se
  pueden borrar.
- **Las ramas del piloto:** `piloto/aviso-modelo-20260927-010304`, ya en
  `master` y borrable; `piloto/aviso-de-corte-20260927-015041`, pendiente.
- **NVIDIA:** `NVIDIA_API_KEY_MUSE` en `..\escuadron\.env`. Hoy, 6 peticiones
  de chat (una dio 404 a propósito) y 3 listados de `/models`, que no gastan
  tokens (la prueba corta).
- **El plan del usuario:** Pro. La semana iba al 89% a las 02:14 y se reinicia
  el miércoles 30 a las 04:00; la ventana de 5 h, al 82% (se reinició a las
  04:10) [VERIFICADO: el informe de la tercera corrida].
- **Máquina:** entre 231 y 873 MB libres hoy [VERIFICADO].
- **`settings.json` del usuario:** `"model": "sonnet"`, `"effortLevel": "low"`
  (por eso el piloto los pone siempre) [VERIFICADO].

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿se fusiona `piloto/aviso-de-corte-20260927-015041`?] (§3.1).
- [DESCONOCIDO: ¿cuándo va la segunda tarea: después del reinicio del
  miércoles, o antes aceptando quedarse casi sin margen?]
- [DESCONOCIDO: ¿se suben los 10 commits?]
- [DESCONOCIDO: el tope del freno para la ventana de 5 h, si se hace.]
- [DESCONOCIDO: si las sesiones de `claude -p` salen en la lista de sesiones de
  la app de escritorio.]
- [DESCONOCIDO: cómo se programa el piloto de noche (tarea de Windows,
  `/schedule` o la app) y con qué tope por noche.]
- **De antes:** si un modelo guardado que da 404 debe borrarse solo, la prueba
  de Plan con GLM, los pulidos de Auto / Plan, si GLM acepta imágenes (ver `git
  show 5625ec8:handoff.md` §7).

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API ni plan**, con la app
   cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -3   # ahead 10; arriba la corrección, el cierre (b9942ef) y 9da4f09
   npm.cmd run todo                                  # 639 pruebas, 28 archivos: 635 passed | 4 skipped
   npm.cmd run construir; node dist/piloto/cli.js --lista   # aviso-de-corte, aviso-modelo
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería
   otra vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa:
   para, el estado ya no es el de este documento.
2. **Preguntar por la rama del aviso de corte** (§3.1). Si se fusiona: la
   prueba corta con GLM, y quitar el bug de §4.
3. **Preguntar cuándo va la segunda tarea** (§3.2), y escribir su encargo
   sobre el `master` de ese momento.
4. Las mejoras del piloto (§3.3) antes de la tercera tarea de día.

---

*27 de septiembre de 2026, 07:49; releído y corregido contra la máquina después
del cierre. Último commit con código: **`9b27677`**; el cierre, `b9942ef`; la
corrección, en el commit siguiente.*
