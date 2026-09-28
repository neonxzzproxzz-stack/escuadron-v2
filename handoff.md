# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión**: la conversación entera,
desde el primer mensaje, siguió en contexto. Sesión del 27-09, de 15:31 a 18:35
(hora −05:00) [VERIFICADO: `date` y `git log --date`]. Hacia las 18:16 cambió
la carpeta de scratchpad de la sesión (de `6cc37431-…` a `d0d9769a-…`)
[VERIFICADO]; [SUPUESTO] la app reanudó la sesión.

**Último commit con código: `554c2a9`** (27-09 18:31, el informe del piloto
sugiere `--no-ff`). Después, solo texto. **Todo subido hasta `e378b78`**, y su
CI (corrida 37, con `554c2a9` dentro) en verde en los tres trabajos
[VERIFICADO]. El apunte del cierre repetido (§4) va en el último commit. Sin
stash [VERIFICADO: `git stash list` vacío].

**Añadido el 28-09 (00:13–00:45), sesión corta sin código ni API:**
- **Verificación al retomar** [VERIFICADO]: el repo coincide con este
  documento, salvo que también están subidos los 4 commits de handoff de
  después de `e378b78` (`origin/master` = `cc8613e`). `npm run todo`, dos
  veces, con 347–554 MB libres: las dos, el aborto nativo en `modelo.test.ts`
  (645 + 4 en 363 s; luego 639 + 4, y 2 rojos por tiempo en `caja.test.ts`, en
  690 s). Solas: `modelo` 53/53 y `caja` 92 + 2, código 0. `construir` 0,
  `--lista` con las dos tareas, y el banco de lectura con 2 casos mal y código
  1. Es la máquina: 2 de 2 baterías con aborto, cuando el 27-09 fue 1 de 2.
- **Decisiones del usuario** (para que las sesiones le quiten menos tiempo):
  1. **Al retomar, sin batería si el código no cambió** desde la última
     corrida verde del CI (§8, paso 1). La batería entera, antes de cada commit
     con código; y el piloto la corre él antes de lanzar.
  2. **El cierre repetido (§4) pasa a ser la tarea 2 del piloto**
     (`piloto/tareas/cierre-repetido.md`, `xhigh`: no toca la caja, el
     servidor ni archivos del usuario), y **el índice tras `podar` la 3**
     (`max`). Las dos después del reinicio del miércoles 30, y el mismo día
     si la ventana de 5 h da para las dos. Con ellas, las 3 tareas de día que
     pide la noche. *Descartado:* meter los dos bugs en una sola tarea (los
     dos tocan `bucle.ts`, un veredicto se llevaría los dos, y va contra «una
     tarea cada vez»).

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Y desde el 26-09, que escuadron dirija a Claude Code (y más adelante
a Codex y Cursor) para que trabaje por él, al final también de noche (el piloto
v0, `src/piloto/`). Hoy no se lanzó el piloto: se cerró lo que dejó abierto la
sesión anterior y se arregló lo que salió al revisarlo.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y trampas permanentes: `CLAUDE.md`** (el piloto tiene su
sección, «El piloto»). Aquí no se repiten. **Historia:** `git log`; el porqué
de cada cambio, en su mensaje de commit; el handoff anterior, `git show
596a4fe:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería en `554c2a9`:** 655 pasan, 4 saltadas (659), 28 archivos,
  código 0, 338 s [VERIFICADO: `npm run todo`]. Al empezar, en `596a4fe`, la
  primera salió con el aborto nativo en `modelo.test.ts` (615 pasan, 27 de 28
  archivos, 590 MB libres); esa suite sola, 53/53, y la repetida, 635 + 4
  (639), código 0 [VERIFICADO].
- **El CI de GitHub con el piloto dentro:** corrida 37 (`e378b78`, con
  `554c2a9`), Linux con Node 22.13 y 24: 657 pasan + 2 saltadas; Windows con
  24: 655 + 4 [VERIFICADO: el resumen de cada trabajo]. La corrida 30 salió
  roja en Linux (§5); arreglado en `9c3d90e`, corridas 31 a 37 verdes.
- **El banco de lectura sigue fallando como debe:** 2 casos mal, código 1
  [VERIFICADO al empezar: `node banco/lectura/comprobar.js`].
- **El aviso tras un turno cortado dice de quién era y si tocó algo, y ya no
  confunde al que vuelve** (`459c2b7` + `57ceccd`). [VERIFICADO con GLM 5.3
  por NVIDIA, 1 corrida de la receta: GLM → un modelo inventado que da 404 →
  GLM, y la pregunta «¿escribiste tú las respuestas anteriores?»] Con el texto
  de la rama del piloto, GLM contestó que su «uno» lo había escrito otro
  modelo; con el de `57ceccd`: «las escribí yo, ya que el otro modelo se cortó
  antes de contestar».
- **La caja quita en grupo la configuración de git por entorno**
  (`GIT_CONFIG_COUNT`/`_KEY_n`/`_VALUE_n` y `GIT_CONFIG_PARAMETERS`): git ya no
  se rompe dentro de `correr`, y un token en el valor no llega al modelo
  [VERIFICADO: `git config --get` por `correr` con el grupo en el entorno sale
  con 1, antes con 128].
- **El piloto** (sus 7 archivos de pruebas pasan [VERIFICADO: `npx vitest run
  piloto`]):
  - Git no ve el enlace de `node_modules` de la copia, y si entra en la rama el
    juez lo da por grave [VERIFICADO: CI 31-34 en Linux].
  - **Freno de uso en las dos ventanas:** semana al 92% y 5 h al 80%
    (`--tope-5h`) [VERIFICADO: prueba con un Claude de mentira al 85%; un
    `--ensayo` con la orden de verdad lleva `topeCincoHoras: 0.8`].
  - Cada copia trae `.borrador/` (excluido de git, se va con la copia), y el
    encargo dice qué se niega y por qué [VERIFICADO: sus pruebas; el `--ensayo`
    lee el encargo nuevo del commit].
  - El informe sugiere fusionar con `git merge --no-ff` [VERIFICADO: su prueba,
    en rojo antes].
- **Lo de antes sigue** [MEDIDO el 25 al 27-09, ver `git show
  596a4fe:handoff.md` §1.1]: las dos tareas del piloto (ya fusionadas), el
  deshacer desde la ventana, los hilos retomados con sus botones, la app con la
  carpeta y el modelo de la última vez, el selector Auto / Plan.

**No funciona, o sin comprobar:**
- **Si Claude hace caso al párrafo nuevo del encargo** (sin `cd`, salidas a
  `.borrador/`): se verá en la próxima tarea, contando las negativas del
  informe (fueron 2 por corrida) [SUPUESTO que bajen].
- **Que una tarea acabe entera si empieza por debajo del ~62% de la ventana de
  5 h** [SUPUESTO: sale de los ~18 puntos medidos en `xhigh`; la próxima va con
  `max` y gastará más].
- **El índice de los puntos de deshacer tras `podar`** (§4): SUPUESTO por
  lectura.
- **La receta de GLM con dos modelos que contestan (a → b → a) ya no corre**:
  NVIDIA no lista los Llama que usaba [VERIFICADO: «el otro: NINGUNO»].
- **El modo Plan con un modelo de verdad: nunca.**
- **Rehacer no sobrevive a cerrar la app**: a propósito.
- **De antes, sin tocar** [SUPUESTO]: el punto o espacio final de un nombre,
  «mira los cambios» corrió `git diff` del repo entero, Nemotron no termina la
  landing, los `? Error` de Nemotron, el 127 del 24-09, el menú de la carpeta
  con un clic humano, Ctrl+K, «Ver más», el reloj «Esperando al modelo» con un
  modelo de verdad.

### 1.2 Lo que cambió en esta sesión

`git diff --stat 596a4fe..HEAD` (sin este commit): 23 archivos, +934 −322
[VERIFICADO]. El porqué de cada cambio, en su commit (`git log 596a4fe..`).

| Archivo | Qué hace ahora |
|---|---|
| `src/bucle.ts` | `notaTrasUnCorte` elige el aviso por cómo acabó, de quién era, si tocó algo y si el otro dejó respuesta; los textos nuevos, en `TRAS_UN_CORTE` (`40c34e2`, `57ceccd`) |
| `src/hilos.ts` | El hilo guarda `turnoCortado` (opcional, validado con zod) |
| `src/caja.ts` | `CONFIG_DE_GIT`: `entornoSinClaves` quita el grupo `GIT_CONFIG_*` y `GIT_CONFIG_PARAMETERS` |
| `src/piloto/git.ts` | `excluirDeLasCopias` (`/node_modules` y `/.borrador/` en `info/exclude`) y `BORRADOR`; `quitarCopia` sin filtro propio |
| `src/piloto/revision.ts` | `node_modules` en la rama es grave, en una línea |
| `src/piloto/piloto.ts`, `opciones.ts`, `cli.ts` | `topeCincoHoras` / `--tope-5h` (80) y el freno en vivo de las dos ventanas |
| `src/piloto/informe.ts` | Los dos topes en el informe (`describirFreno`); `--no-ff` en «Para seguir» |
| `src/piloto/claude.ts` | `entornoParaClaude` usa el filtro de la caja para `GIT_CONFIG_*` |
| `piloto/encargo.md` | Un párrafo: sin `cd`, salidas a `.borrador/`, qué se niega |
| `pruebas/*` | Una prueba (o más) por cada cambio, todas vistas en rojo antes (`bucle`, `hilos`, `sesion`, `caja`, `piloto*`) |
| `CLAUDE.md` | Las reglas nuevas de cada cambio, y fuera lo que ya no era cierto |

**Fuera del repo:** la memoria del usuario (`piloto-v0-escuadron.md`, al
día). El `.git/info/exclude` del repo recibirá las dos líneas del piloto en la
próxima copia; hoy no las tiene [VERIFICADO: `tail`].

---

## 2. Decisiones de esta sesión

Del usuario:
- **El orden:** 1) fusionar el aviso de corte, 2) subir y mirar el CI, 3) el
  freno de 5 h, 4) `GIT_CONFIG_*`; la segunda tarea del piloto, después del
  reinicio del plan del miércoles 30. Hecho todo menos la tarea.
- **Fusionar él mismo**, en su PowerShell, en vez de darle a Claude permiso
  para `git merge` (§5): un permiso general quitaría ese freno para siempre.
- **Corregir el texto del aviso tras verlo fallar con GLM**, sin deshacer la
  fusión (mejora los casos del mismo modelo, y nada estaba subido).
- **Arreglar en el acto el rojo del CI de Linux.**
- **El tope de la ventana de 5 h: 80%**, para que le quede Claude mientras el
  piloto corre. *Descartados:* 70 (una tarea solo acabaría empezando por
  debajo del ~52%), 90 y 95 (le dejarían casi sin Claude de día).
- **Las órdenes negadas, «sin cuellos de botella»:** la versión recortada (un
  borrador y un párrafo), sin tocar `PERMITIDAS`/`PROHIBIDAS`.
- **`GIT_CONFIG_PARAMETERS`: revisarlo y arreglarlo** si hacía falta.
- **Borrar** las dos ramas del piloto (ya fusionadas) y las cuatro corridas de
  ensayo.
- Cada push, con su sí.

Míos (reversibles, con su porqué en el código o en el commit):
- La fusión con `--no-ff`: `--ff-only` no cabía (§5).
- Los textos nuevos del aviso van como claves NUEVAS de `TRAS_UN_CORTE`; los
  de antes no se tocan, porque los llevan hilos guardados y `repasar` los
  reconoce por esa lista.
- La exclusión, en `info/exclude` del repo (común a los worktrees, no se
  versiona). *Descartados:* el enlace fuera del worktree (un `npx` no lo
  encontraría y podría descargar el paquete), `core.excludesFile` (pisaría el
  de la persona), `--add-dir` de la carpeta de la corrida (ahí está
  `gitconfig-sin-push`: Claude podría quitarse el bloqueo del push) o de
  `/tmp` (no se sabe cómo lo traduce Claude Code en Windows).
- `git config` sigue prohibido también para leer: escribir podría tocar
  `gitconfig-sin-push`, que es su `GIT_CONFIG_GLOBAL`.
- El filtro de `GIT_CONFIG_*`, en un solo sitio (`entornoSinClaves`).
- Las corridas de ensayo, a la papelera de Windows, no borradas del todo.

**Siguen en pie** las de `CLAUDE.md` y las de `git show 596a4fe:handoff.md` §2.

---

## 3. Qué falta, por prioridad

1. **Subir `554c2a9` y este commit**, con el sí del usuario, y mirar el CI.
   (Hecho a las 18:40: corrida 37 verde en los tres trabajos [VERIFICADO].)
2. **Tarea 2 del piloto: el cierre que repite la respuesta del agente** (§4),
   con el encargo `piloto/tareas/cierre-repetido.md`, escrito el 28-09 sobre
   `cc8613e`. Se aprueba al commitearlo. Después del reinicio del miércoles 30
   a las 04:00, en `xhigh`. Tras fusionarla, mirar la ventana contra un
   proveedor de mentira (las pruebas no la cubren).
3. **Tarea 3 del piloto: el índice del deshacer tras `podar`** (§4). Su
   encargo se escribe sobre el `master` con la tarea 2 ya fusionada y se
   commitea en `piloto/tareas/`; esfuerzo `max` (toca qué archivos del usuario
   vuelven atrás). [SUPUESTO: las dos caben en una ventana de 5 h si empieza
   casi vacía: ~18 puntos cada una en `xhigh`, más con `max`, y el tope en 80.] [DESCONOCIDO: el uso
   del plan ahora; hoy no se midió. El 27-09 a las 02:14 la semana iba al 89%,
   y esta sesión también gastó.] Al revisarla, contar las negativas.
4. **La noche:** el criterio acordado son 3 tareas de día bien juzgadas (van
   2). Falta la orden para programarlo de noche y su tope.
5. **De antes, como estaban:** un banco que hoy falle (10–15 tareas), la shell
   y los «ojos», la Fase 5, los pulidos de Auto / Plan, Electron (antes, medir
   la RAM), las ideas de `notas/autocritica-del-agente.md`, y las acciones de
   Node 20 en `pruebas.yml`: el CI avisa de que las fuerza a Node 24
   [VERIFICADO: anotaciones de las corridas 30 a 34].

---

## 4. Bugs abiertos

Cerrados hoy: el aviso de corte tras un turno muerto de otro modelo, las
pruebas del piloto en Linux, git roto en la caja con `GIT_CONFIG_*`, y el
`--ff-only` del informe.

- **El cierre repite entera la respuesta del agente** (visto por el usuario
  en la ventana, 27-09 18:50, con GLM 5.3: el texto sale una vez como prosa y
  otra debajo de «Hecho», antes de la línea de tokens). No es que el modelo lo
  mandara dos veces, ni que se guardara dos veces [VERIFICADO: en su hilo,
  79 mensajes, la respuesta sale 1 vez; y al reabrir un hilo, `repasar`
  (`sesion.ts`) solo emite `textoFin`, no `fin`, así que tras refrescar se ve
  una vez]. Causa [VERIFICADO leyendo el código]: cuando el turno
  cierra con texto DESPUÉS de trabajar (`src/bucle.ts`, la rama sin
  `llamadas`, el cierre del 25-09), se emite `textoFin` con el texto y luego
  `fin` con `resumen` = ese mismo texto; la ventana pinta los dos
  (`ventana.ts`, `case "fin"`), y la terminal también (`cli.ts`: el `✓` del
  cierre). Con `terminar` no se nota: su resumen es otro. Arreglo propuesto
  (el usuario lo dejó para la próxima sesión): una marca en ese `fin` («el
  resumen es el texto ya enseñado»), sin quitar `resumen` (lo usan
  `bucle.test.ts:652` y el valor que devuelve el turno); con ella, las dos
  caras enseñan solo «Hecho» / `✓` y la línea de cierre. Pruebas en rojo en
  `bucle.test.ts` y `cli.test.ts`; la ventana, abierta contra un proveedor de
  mentira (`CLAUDE.md`). Sin gastar API.
- [SUPUESTO, por lectura; lo vio el piloto] **El índice de los puntos de
  deshacer tras `podar`.** Sin error literal: nadie lo ha reproducido. En
  `turnoEnMarcha` (`src/bucle.ts`), `mensajeDelTurno` se calcula ANTES de
  `podar(this.mensajes)`, que quita mensajes del principio en una conversación
  larga; y los puntos de turnos anteriores (`puntosPropios`) tampoco se
  corren. Al reabrir un hilo largo, el botón puede salir bajo otro mensaje o
  perderse. Es la segunda tarea del piloto.
- [SUPUESTO] **El aviso de corte del MISMO modelo sin respuesta** («Tu turno
  anterior se corto…») tiene la ambigüedad que hoy confundió a GLM: el turno
  anterior que ve el modelo es el último que acabó. No atribuye nada a otro;
  nadie lo ha probado con un modelo de verdad.
- [SUPUESTO] **Hilos guardados entre el 25 y el 27-09 con un turno muerto tras
  cambiar de modelo** guardan en `modelo` el que no contestó.
- [SUPUESTO] **El punto o el espacio final de un nombre**, y **Nemotron, los `?
  Error` y el 127**: como estaban (`git show 4deea94:handoff.md` §4).

---

## 5. Trampas nuevas

Las permanentes ya están en `CLAUDE.md` (hoy entraron: por qué se negaban las
órdenes del piloto, el borrador, el enlace que git no tiene que ver, el freno
de 5 h, `GIT_CONFIG_*` en grupo). De hoy solo:

- **El modo automático de permisos bloquea `git merge` desde Claude:**
  «Permission for this action was denied by the Claude Code auto mode
  classifier. Reason: [Modify Shared Resources]», y justo después bloqueó
  también una lectura [VERIFICADO]. La fusión la hace la persona en su
  PowerShell: `cd C:\Users\samuel\escuadron-v2; git merge --no-ff <rama> -m
  "…"`. `git push` sí pasó, con el sí del usuario.
- **`--ff-only` de una rama del piloto falla si `master` avanzó**, aunque sea
  con texto: la rama sale del `master` de su corrida. Antes de fusionar:
  `git merge-base --is-ancestor master <rama>` y `git merge-tree --write-tree
  master <rama>` (conflictos, sin tocar nada) [VERIFICADO].
- **El rojo de Linux (corrida 30):** «AssertionError: expected 'NO PASA' to be
  'PASA'», con el motivo «no pude quitar la copia: git worktree remove … fatal:
  '…/copia' contains modified or untracked files, use --force to delete it».
  Causa y arreglo, en `9c3d90e` y en `CLAUDE.md` (El piloto).
- **Leer el CI en el navegador integrado** (el usuario inicia sesión en GitHub
  en el panel; sin sesión, «Page not found»): el estado de cada corrida está
  en los `aria-label` («completed successfully:», «failed:», «currently
  running:»); el resumen de cada trabajo, en el texto de la corrida («Test
  Files: … / Test Results: … / Other: …»); los fallos, en «Annotations». La
  página trae un «Oh hello! Nice to see you… humans.txt» de GitHub: no es del
  CI. Una corrida tarda ~2,5 min.
- **Recetas de esta sesión**, en el scratchpad
  `%TEMP%\claude\C--Users-samuel--claude\6cc37431-…\scratchpad` (se perderá):
  `nvidia-aviso-modelo.mjs` (la prueba corta del aviso con GLM 5.3, desde la
  raíz del repo y sobre `dist/`; la original está en el scratchpad
  `355e5862-…`) y `romper.cjs`, `romper2.cjs`, `romper3.cjs` (roturas de una
  en una, con restauración). Escritos con la herramienta de archivos: con
  `node -e` en Git Bash, las `\\d` se perdían («no casa (?:COUNT|KEY_d+|…)»).

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo de `git show 596a4fe:handoff.md` §6 sigue (`claude` de la app y su ruta de
verdad, la carpeta de datos del piloto, NVIDIA en `..\escuadron\.env` como
`NVIDIA_API_KEY_MUSE`, el `settings.json` del usuario), y además:

- **Ramas:** solo `master` [VERIFICADO: `git branch -a`]. Las dos del piloto se
  borraron con `git branch -d` (estaban en `master`).
- **Corridas del piloto** en `%LOCALAPPDATA%\escuadron\piloto\corridas\`: las
  tres de verdad (`20260927-004209`, `-010304`, `-015041`); las cuatro de
  ensayo, en la papelera de Windows [VERIFICADO: `Get-ChildItem`].
- **NVIDIA:** hoy, 2 corridas de la receta (3 peticiones de chat cada una, una
  da 404 a propósito, y un listado de `/models`).
- **El plan del usuario:** Pro; la semana se reinicia el miércoles 30 a las
  04:00 [MEDIDO el 27-09]. [DESCONOCIDO: el uso ahora.]
- **Máquina:** entre 590 y 820 MB libres hoy [VERIFICADO].

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿qué día va la segunda tarea, ya pasado el miércoles 30?]
- [DESCONOCIDO: cómo se programa el piloto de noche (tarea de Windows,
  `/schedule` o la app) y con qué tope por noche.]
- [DESCONOCIDO: si las sesiones de `claude -p` salen en la lista de sesiones de
  la app de escritorio.]
- **De antes:** si un modelo guardado que da 404 debe borrarse solo, la prueba
  de Plan con GLM, los pulidos de Auto / Plan, si GLM acepta imágenes (ver `git
  show 596a4fe:handoff.md` §7).

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API ni plan**, con la app
   cerrada. **Sin batería si el código no cambió** desde la última corrida
   verde del CI (usuario, 28-09): hoy es la 37, con `554c2a9`.

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -5
   git diff --stat 554c2a9..HEAD -- src pruebas package.json package-lock.json   # vacio = sin batería
   npm.cmd run construir; node dist/piloto/cli.js --lista   # aviso-de-corte, aviso-modelo (y cierre-repetido si ya se aprobo)
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si el `diff` no sale vacío: `npm.cmd run todo` (659 pruebas, 28 archivos:
   655 passed | 4 skipped), y cierra Edge antes, que en este equipo va justo.
   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería
   otra vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra
   cosa: para, el estado ya no es el de este documento.
2. **Pasado el miércoles 30 a las 04:00**, con el día que diga el usuario:
   lanzar la **tarea 2**
   (`cierre-repetido`, `xhigh`, como proceso aparte: `CLAUDE.md`, El piloto).
   Al revisarla, contar las negativas. El usuario fusiona, y se mira la ventana
   contra un proveedor de mentira.
3. **La tarea 3** (`podar`, `max`): su encargo, sobre el `master` con la 2
   fusionada; el mismo día si la ventana de 5 h da.
4. Con esas 3, la orden para la noche.

---

*27 de septiembre de 2026, 18:35. Último commit con código: **`554c2a9`**;
este handoff, en el commit siguiente.*
