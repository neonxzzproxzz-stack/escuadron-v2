# Handoff — escuadron v2 (TypeScript)

**Sesión del 27-09, de 15:31 a 18:16 (hora −05:00)** [VERIFICADO: `date` y
`git log --date`]. [DESCONOCIDO: si hubo compactación de contexto; al final
cambió la carpeta de scratchpad de la sesión, ver §5.]

**Último commit con código: `102f709`** (27-09 18:03, `GIT_CONFIG_PARAMETERS`
en la caja). Después, solo este archivo. **Todo subido**: `master` =
`origin/master` antes de este commit [VERIFICADO: `git status -sb`], y el CI
de `102f709` en verde en los tres trabajos (corrida 34) [VERIFICADO]. Sin stash
[VERIFICADO: `git stash list` vacío]. Árbol limpio.

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Y desde el 26-09, que escuadron dirija a Claude Code (y más adelante
a Codex y Cursor) para que trabaje por él, al final también de noche. Hoy no
se lanzó el piloto: se cerró lo que dejó abierto la sesión anterior y se
arreglaron cuatro cosas que salieron al revisarlo.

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
- **La batería en `102f709`:** 654 pasan, 4 saltadas (658), 28 archivos,
  código 0, 342 s [VERIFICADO: `npm run todo`]. Al empezar, en `596a4fe`: la
  primera salió con el aborto nativo en `modelo.test.ts` (615 pasan, 27 de 28
  archivos, 590 MB libres), esa suite sola 53/53 y la repetida 635 + 4 (639),
  código 0 [VERIFICADO].
- **El CI de GitHub, con el piloto dentro:** corrida 34 (`102f709`): Linux con
  Node 22.13 y 24, 656 pasan + 2 saltadas; Windows con 24, 654 + 4
  [VERIFICADO: los resúmenes de cada trabajo]. La primera corrida con el
  piloto (la 30) salió **roja en Linux**: el enlace de `node_modules` de la
  copia es un symlink allí y el `git add -A` lo commiteaba; arreglado en
  `9c3d90e` (corrida 31 verde).
- **El banco de lectura sigue fallando como debe:** 2 casos mal, código 1
  [VERIFICADO al empezar].
- **El aviso tras un turno cortado dice de quién era y si tocó algo**
  (`459c2b7`, la rama del piloto, fusionada) **y ya no confunde al que
  vuelve** (`57ceccd`). [VERIFICADO con GLM 5.3 por NVIDIA, 1 corrida de la
  receta, GLM → un modelo inventado que da 404 → GLM, a «¿escribiste tú las
  respuestas anteriores?»] Con el texto de la rama contestó que su «uno» lo
  había escrito otro modelo; con el de `57ceccd`, «las escribí yo, ya que el
  otro modelo se cortó antes de contestar».
- **La caja quita en grupo la configuración de git por entorno**
  (`GIT_CONFIG_COUNT`/`_KEY_n`/`_VALUE_n` y `GIT_CONFIG_PARAMETERS`; `54a15a3`,
  `102f709`): git ya no se rompe dentro de `correr` y un token en el valor no
  llega al modelo [VERIFICADO: `git config --get` por `correr` con el grupo en
  el entorno sale con 1, no con el 128 de antes].
- **El piloto:**
  - Sus pruebas pasan en Linux: git ya no ve el enlace de `node_modules`, y si
    entra en la rama el juez lo da por grave (`9c3d90e`) [VERIFICADO: CI 31-34].
  - **El freno mira también la ventana de 5 h**: `--tope-5h`, 80 por defecto
    (`b2525b0`) [VERIFICADO: prueba con un Claude de mentira al 85%; un
    `--ensayo` con la orden de verdad lleva `topeCincoHoras: 0.8`].
  - Cada copia trae `.borrador/` (excluido de git, se va con la copia) y el
    encargo dice qué se niega y por qué (`ce9de5f`) [VERIFICADO: sus pruebas;
    el `--ensayo` lee el encargo nuevo del commit].
- **Lo de antes sigue** [MEDIDO el 25 al 27-09, ver `git show
  596a4fe:handoff.md` §1.1]: el piloto v0 y sus dos tareas, el deshacer desde
  la ventana, los hilos retomados con sus botones, la app con la carpeta y el
  modelo de la última vez, el selector Auto / Plan.

**No funciona, o sin comprobar:**
- **Si Claude hace caso al párrafo nuevo del encargo** (sin `cd`, salidas a
  `.borrador/`): solo se verá en la próxima tarea, contando las negativas de su
  informe [SUPUESTO que bajen de 2 por corrida].
- **Que una tarea acabe entera si empieza por debajo del ~62% de la ventana de
  5 h** [SUPUESTO: sale de los ~18 puntos medidos en `xhigh`; la segunda tarea
  va con `max` y gastará más].
- **El índice de los puntos de deshacer tras `podar`** (§4): SUPUESTO por
  lectura.
- **La receta de GLM con dos modelos que contestan (a → b → a) ya no corre**:
  NVIDIA no lista los Llama que usaba [VERIFICADO: «el otro: NINGUNO»].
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
| `a1c5208`, `40c34e2` | De la rama del piloto (27-09 02:03): el aviso de corte guarda de quién era el turno y si tocó algo |
| `459c2b7` | La fusión de esa rama (`--no-ff`; la hizo el usuario, ver §5) |
| `57ceccd` | El aviso de otro modelo que no contestó señala el principio del mensaje, no «el turno anterior» |
| `9c3d90e` | Piloto: `/node_modules` en `info/exclude`; el juez da por grave `node_modules` en la rama |
| `b2525b0` | Piloto: `--tope-5h`, 80 por defecto |
| `ce9de5f` | Piloto: `.borrador/` en cada copia y un párrafo en `piloto/encargo.md` |
| `54a15a3` | Caja: `GIT_CONFIG_COUNT`/`_KEY_n`/`_VALUE_n` en grupo |
| `102f709` | Caja: también `GIT_CONFIG_PARAMETERS`; el piloto usa ese filtro, el suyo sobraba |
| `da63e6d`, `0a019e4`, `b4acf79`, `b54aedc`, `3eccdc9` | `CLAUDE.md`, uno detrás de cada cambio |
| (el siguiente) | Este archivo |

`git diff --stat 596a4fe..102f709`: 21 archivos, +730 −53 [VERIFICADO].

**Fuera del repo:** la memoria del usuario (`piloto-v0-escuadron.md`), y en la
carpeta de datos del piloto dos corridas de ensayo nuevas (§6). El
`.git/info/exclude` del repo aún no tiene las líneas del piloto: las pone la
próxima copia [VERIFICADO: `tail`]. La skill `agente-herramientas` no se tocó.

---

## 2. Decisiones de esta sesión

Del usuario:
- **El orden de la sesión:** 1) fusionar el aviso de corte, 2) subir y mirar el
  CI, 3) el freno de 5 h, 4) `GIT_CONFIG_*`; la segunda tarea del piloto,
  después del reinicio del miércoles. Hecho todo menos la tarea.
- **Fusionar él mismo**, en su PowerShell, en vez de dar a Claude permiso para
  `git merge` (§5).
- **Corregir el texto del aviso tras verlo con GLM**, sin deshacer la fusión.
- **Arreglar el rojo del CI de Linux en el acto.**
- **El tope de la ventana de 5 h: 80%.** *Descartados:* 70, 90 y 95.
- **Las órdenes negadas, «sin cuellos de botella»**: la versión recortada (un
  borrador y un párrafo), sin tocar `PERMITIDAS`/`PROHIBIDAS`.
- **`GIT_CONFIG_PARAMETERS`**: revisarlo y, si hacía falta, arreglarlo.
- Cada push, con su sí (se subió cinco veces).

Míos (reversibles, con su porqué en el código o en el commit):
- La fusión con `--no-ff`: `--ff-only` no cabía (§5).
- El aviso nuevo va como textos NUEVOS en `TRAS_UN_CORTE`; los de antes no se
  tocan, porque los llevan hilos guardados y `repasar` los reconoce por esa
  lista. Se usa solo si el turno era de otro, ese otro no es el último que
  contestó (no dejó respuesta), su mensaje es el principio de este y no tocó
  nada.
- La exclusión, en `info/exclude` del repo (común a los worktrees, no se
  versiona). *Descartados:* el enlace fuera del worktree (un `npx` no lo
  encontraría y podría descargar el paquete), `core.excludesFile` (pisaría el
  de la persona), `--add-dir` de la carpeta de la corrida (ahí está
  `gitconfig-sin-push`: Claude podría quitarse el bloqueo del push) o de
  `/tmp` (no se sabe cómo lo traduce Claude Code en Windows).
- `git config` sigue prohibido también para leer: escribir podría tocar
  `gitconfig-sin-push`, que es su `GIT_CONFIG_GLOBAL`.
- El filtro de `GIT_CONFIG_*`, en un solo sitio (`entornoSinClaves`).

**Siguen en pie** las de `CLAUDE.md` y las de `git show 596a4fe:handoff.md` §2.

---

## 3. Qué falta, por prioridad

1. **La segunda tarea del piloto: el índice del deshacer tras `podar`** (§4).
   Después del reinicio del miércoles 30 a las 04:00. Su encargo se escribe
   sobre el `master` de ese día y se commitea en `piloto/tareas/`; esfuerzo
   `max` (toca qué archivos del usuario vuelven atrás). [DESCONOCIDO: el uso
   del plan ahora; hoy no se midió. A las 02:14 la semana iba al 89%, y esta
   sesión también gastó.] Al revisarla, contar las negativas: dicen si el
   párrafo del encargo sirvió.
2. **Una línea del informe del piloto**: «Para seguir» sugiere `git merge
   --ff-only <rama>`, que falla en cuanto `master` tiene algo encima de la
   base de la rama (hoy pasó con los commits del cierre). Cambiarlo por
   `--no-ff`, con su prueba (`src/piloto/informe.ts`).
3. **La noche:** el criterio acordado son 3 tareas de día bien juzgadas (van
   2). Falta la orden para programarlo de noche y su tope.
4. **De antes, como estaban:** un banco que hoy falle (10–15 tareas), la shell
   y los «ojos», la Fase 5, los pulidos de Auto / Plan, Electron (antes,
   medir la RAM), las ideas de `notas/autocritica-del-agente.md`, y las
   acciones de Node 20 en `pruebas.yml`: el CI ya avisa de que las fuerza a
   Node 24 [VERIFICADO: anotaciones de las corridas 30-34].

---

## 4. Bugs abiertos

Cerrados hoy: el aviso de corte tras un turno muerto de otro modelo, las
pruebas del piloto en Linux y git roto en la caja con `GIT_CONFIG_*`.

- [SUPUESTO, por lectura; lo vio el piloto] **El índice de los puntos de
  deshacer tras `podar`.** En `turnoEnMarcha` (`src/bucle.ts`),
  `mensajeDelTurno` se calcula ANTES de `podar(this.mensajes)`, que quita
  mensajes del principio en una conversación larga; y los puntos de turnos
  anteriores (`puntosPropios`) tampoco se corren. Al reabrir un hilo largo, el
  botón puede salir bajo otro mensaje o perderse. Nadie lo ha reproducido con
  una prueba. Es la segunda tarea del piloto.
- [SUPUESTO] **El aviso de corte del MISMO modelo sin respuesta** («Tu turno
  anterior se cortó…») tiene la ambigüedad que hoy confundió a GLM: el turno
  anterior que ve el modelo es el último que acabó. No atribuye nada a otro, y
  nadie lo ha probado con un modelo de verdad.
- [SUPUESTO] **Hilos guardados entre el 25 y el 27-09 con un turno muerto tras
  cambiar de modelo** guardan en `modelo` el que no contestó.
- [SUPUESTO] **El punto o el espacio final de un nombre**, y **Nemotron, los `?
  Error` y el 127**: como estaban.

---

## 5. Trampas nuevas y recetas

Las permanentes ya están en `CLAUDE.md` (hoy entraron: por qué se negaban las
órdenes del piloto, el borrador, el enlace que git no tiene que ver, el freno
de 5 h, `GIT_CONFIG_*` en grupo). De hoy solo:

- **El modo automático de permisos bloquea `git merge` desde Claude**
  («Modify Shared Resources»), y justo después bloqueó también una lectura
  [VERIFICADO]. La fusión la hace la persona en su PowerShell:
  `cd C:\Users\samuel\escuadron-v2; git merge --no-ff <rama> -m "…"`.
  `git push` sí pasó, con el sí del usuario.
- **`git merge --ff-only` de una rama del piloto no vale si `master` avanzó**
  (aunque sea con texto): la rama sale del `master` de su corrida. Mira
  `git merge-base --is-ancestor master <rama>` y `git merge-tree
  --write-tree master <rama>` (conflictos, sin tocar nada) [VERIFICADO].
- **Leer el CI en el navegador integrado** (el usuario inicia sesión en
  GitHub en el panel): el estado de cada corrida está en los `aria-label`
  («completed successfully:», «failed:», «currently running:»); el resumen de
  cada trabajo, en el texto de la corrida («Test Files: … / Test Results: … /
  Other: …»); los fallos, en «Annotations». La página trae un «Oh hello! Nice
  to see you… humans.txt» de GitHub: no es del CI. Una corrida tarda ~2,5 min.
- **Recetas de esta sesión** en su scratchpad
  (`%TEMP%\claude\C--Users-samuel--claude\6cc37431-…\scratchpad`), que se
  perderán:
  - `nvidia-aviso-modelo.mjs`, desde la raíz del repo y sobre `dist/`: la
    prueba corta del aviso con GLM 5.3 (T1 GLM, T2 un modelo inventado que da
    404, T3 de vuelta a GLM con la pregunta de control). La copia original está
    en el scratchpad `355e5862-…`.
  - `romper.cjs`, `romper2.cjs`, `romper3.cjs`: roturas de una en una con
    restauración (el aviso, la exclusión, el patrón de la caja). Hechos con la
    herramienta de archivos: con `node -e` en Git Bash, las `\\d` se perdían.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo de `git show 596a4fe:handoff.md` §6 sigue, y además:

- **Las ramas del piloto, las dos ya en `master`** y borrables:
  `piloto/aviso-modelo-20260927-010304` y
  `piloto/aviso-de-corte-20260927-015041` [VERIFICADO: `merge-base
  --is-ancestor`].
- **Corridas de ensayo** en `%LOCALAPPDATA%\escuadron\piloto\corridas\`,
  borrables: `20260926-235220`, `20260927-001709`, y las dos de hoy,
  `20260927-165928-aviso-de-corte` y `20260927-172731-aviso-de-corte`.
- **NVIDIA:** hoy, 2 corridas de la receta (3 peticiones de chat cada una,
  una da 404 a propósito, y un listado de `/models`).
- **El CI:** corridas 30 (roja, Linux) y 31 a 34 (verdes).
- **Máquina:** entre 590 y 820 MB libres hoy [VERIFICADO].

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿qué día va la segunda tarea, ya pasado el miércoles 30?]
- [DESCONOCIDO: ¿se borran las dos ramas del piloto ya fusionadas y las
  corridas de ensayo?]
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
   cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -3   # al dia con origin; arriba este handoff, 102f709 y 3eccdc9
   npm.cmd run todo                                  # 658 pruebas, 28 archivos: 654 passed | 4 skipped
   npm.cmd run construir; node dist/piloto/cli.js --lista   # aviso-de-corte, aviso-modelo
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería
   otra vez (hoy pasó una vez, en `modelo.test.ts`). Un rojo por plazo: esa
   suite sola y mira los MB libres. Otra cosa: para, el estado ya no es el de
   este documento.
2. **La línea del `--ff-only` del informe** (§3.2): corta, no gasta plan.
3. **Pasado el miércoles 30 a las 04:00:** preguntar el día de la segunda
   tarea, escribir su encargo sobre el `master` de entonces, commitearlo en
   `piloto/tareas/` y lanzarla con `--esfuerzo max`. Al revisarla, contar las
   negativas.
4. La tercera tarea de día, y con ella la orden para la noche.

---

*27 de septiembre de 2026, 18:16. Último commit con código: **`102f709`**;
este handoff, en el commit siguiente.*
