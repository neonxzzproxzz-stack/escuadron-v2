# Handoff — escuadron v2 (TypeScript)

**Hubo compactación de contexto en esta sesión** (una vez, antes de probar la
ventana contra el proveedor de mentira): lo anterior a ella sale del resumen
automático, de git y del registro de la sesión
(`~\.claude\projects\C--Users-samuel--claude\489d62a2-….jsonl`), no de la
conversación entera. Además, a media sesión el usuario pasó el modelo de Sonnet
5.5 a Opus 5.5, y lo que había hecho Sonnet se revisó después (§2). Sesión del
28-09, desde la madrugada (primer commit del piloto, 01:51) hasta las 19:30
(−05:00), con un parón largo [VERIFICADO: `git log --date`, `date`].

**Último commit con código: `9fa2500`** (19:05, la fusión de
`reabrir-repetido`; mismo árbol que `9714e86` [VERIFICADO: `git diff --quiet
9714e86 9fa2500`]). **Subido hasta `46e772f`**, con su CI (#41) en verde.
**Sin subir: `b97788b`, `9714e86`, `9fa2500` y este commit** [VERIFICADO: `git
status -sb`, «ahead 3» antes de este commit]. Sin stash, sin cambios sueltos
(salvo este commit), solo `master` y un único worktree [VERIFICADO: `git stash
list`, `git status`, `git branch`, `git worktree list`].

**Rumbo (usuario, 23-09 y 26-09):** una app de escritorio para Windows, como la
de Claude, y que escuadron dirija a Claude Code (más adelante también a Codex y
Cursor) para que trabaje solo, al final también de noche: el piloto,
`src/piloto/`. Hoy el piloto hizo tres tareas seguidas y las tres están
fusionadas.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Comprobado en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y trampas permanentes: `CLAUDE.md`** (el piloto tiene su
sección, «El piloto», con quién fusiona, cuándo subir y cómo lanzarlo). Aquí no
se repiten. **Historia:** `git log`; el porqué de cada cambio, en su commit; el
handoff anterior, `git show d6ec763:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería sobre el árbol de `HEAD`:** 674 pasan, 4 saltadas (678), 28
  archivos [VERIFICADO: la batería «después» del piloto sobre `9714e86`, en el
  informe de la corrida `20260928-175741-reabrir-repetido`]. No se corrió
  fuera del piloto en esta sesión.
- **El CI**, ya con las acciones en Node 24: la corrida #40 (`a3c3200`) y la
  #41 (`46e772f`, con `podar` dentro) en verde. La #41: Linux con Node 22.13 y
  con 24, 670 pasan + 2 saltadas; Windows con 24, 668 + 4; 3 min 10 s
  [VERIFICADO: el resumen de la corrida en el navegador]. Ni un aviso de Node
  20: solo dos notas de que `ubuntu-latest` pasa a Ubuntu 26 desde el
  19-10-2026.
- **Los tres arreglos de hoy, del piloto** (el porqué, en sus commits):
  - **El cierre con texto ya no repite la respuesta** en vivo (`a578e1a`). En
    la ventana, contra un proveedor de mentira, los tres casos salen una vez:
    cierre con texto, `terminar` con otro resumen, y texto más `terminar` con
    el mismo [VERIFICADO: `document.body.innerText`, una aparición de cada
    texto, y capturas]. El hueco entre «Hecho» y la línea de cierre se ve bien.
  - **Los botones de deshacer se mueven al podar el historial** (`248b090`).
    6 de sus 69 pruebas salen en rojo con el código viejo [VERIFICADO: informe
    de `20260928-170128-podar`]. En la ventana, sin mirar.
  - **Reabrir una conversación ya no repite el cierre** (`9714e86`): la regla
    es una sola función para las dos caras. 2 de 34 pruebas en rojo con el
    código viejo [VERIFICADO: su informe]. En la ventana, sin mirar tras el
    arreglo; antes se vio el fallo (`CIERRE-TRES` dos veces al reabrir)
    [VERIFICADO].
- **El piloto:** tres corridas enteras hoy, cada una tras su `--ensayo`: 37, 48
  y 23 min [VERIFICADO: sus informes]. La primera se lanzó con `Start-Process
  -PassThru` desde PowerShell [VERIFICADO: el registro de la sesión]; las dos
  últimas, como tarea de fondo del Bash, y ninguna se cortó.
- **Lo de antes sigue** [MEDIDO del 25 al 27-09, `git show d6ec763:handoff.md`
  §1.1]: el deshacer desde la ventana, los hilos retomados con sus botones, la
  app con la carpeta y el modelo de la última vez, el selector Auto / Plan, el
  aviso tras un turno cortado.

**No funciona, o sin comprobar:**
- **La ventana con `podar` y con `reabrir-repetido`**: sin mirar (§3, paso 2).
  Y `dist/` está viejo: se construyó antes de esas dos fusiones [VERIFICADO: se
  construyó para la prueba de la ventana, antes de lanzar `podar`].
- **El `✓` solo de la terminal, con colores**: nadie lo ha visto (las pruebas
  de la CLI van por tubería, sin color).
- **Los hilos guardados antes de `248b090` que llegaron a podarse** pueden
  traer botones colgados de otro mensaje, y no se reparan. Hoy no hay ninguno
  [VERIFICADO: un guion de lectura sobre los 13 hilos de
  `%LOCALAPPDATA%\escuadron\hilos`: ninguno pasa de 150 000 caracteres ni
  tiene puntos fuera de sitio].
- **El banco de lectura** no se corrió hoy [DESCONOCIDO: si sigue con 2 casos
  mal y código 1, como en la verificación del 28-09 de madrugada].
- **De antes, sin tocar** [SUPUESTO]: la receta de GLM con dos modelos que
  contestan ya no corre (NVIDIA no lista los Llama); el modo Plan con un modelo
  de verdad, nunca; rehacer no sobrevive a cerrar la app (a propósito); el
  punto o espacio final de un nombre, «mira los cambios» con `git diff` del
  repo entero, Nemotron, el 127 del 24-09, Ctrl+K, «Ver más», el reloj
  «Esperando al modelo» con un modelo de verdad.

### 1.2 Lo que cambió en esta sesión

`git diff --stat d6ec763..HEAD` (sin este commit): 15 archivos, +614 −45
[VERIFICADO].

| Archivo | Qué hace ahora |
|---|---|
| `src/eventos.ts` | `fin` lleva `resumenYaEnsenado: boolean`, obligatorio: si el resumen ya se enseñó como texto |
| `src/bucle.ts` | Pone esa marca; `resumenRepiteElTexto` (la regla de «el resumen repite el texto de su misma respuesta», exportada); `podar` va antes de contar `mensajeDelTurno` y corre `puntosPropios`; `estado()` no guarda los puntos de posición negativa (turnos podados) |
| `src/historial.ts` | `podar` devuelve cuántos mensajes quitó |
| `src/sesion.ts` | `repasar` no repite el resumen de `terminar` si es el texto de su misma respuesta |
| `src/cli.ts` | El `✓` sin el texto, si ya salió |
| `src/ventana/ventana.ts` | «Hecho» sin la prosa repetida; la línea de cierre, siempre |
| `.github/workflows/pruebas.yml` | `checkout`, `setup-node` y `setup-python` en `@v7` (Node 24) |
| `piloto/tareas/` | `podar.md` y `reabrir-repetido.md`, aprobados (commiteados) |
| `pruebas/*` | `bucle`, `cli`, `historial`, `puntos`, `sesion`: las de cada arreglo, en rojo antes |
| `CLAUDE.md` | El piloto: los puntos se mueven al podar; y en este commit, lo que mira el juez (también las remotas: no subir mientras corre), el gasto medido por tarea, cómo lanzarlo y quién fusiona |

**Fuera del repo:** la memoria del usuario (`piloto-v0-escuadron.md`, al día);
las corridas del piloto (§6).

---

## 2. Decisiones de esta sesión

Del usuario:
- **El plan del día:** `cierre-repetido` → fusionar → Node 20 en el CI (lo hace
  Claude, no el piloto: el juez da NO PASA a una rama sin pruebas nuevas
  [VERIFICADO: `src/piloto/informe.ts:184`], y un cambio de CI no las tiene) →
  `podar`; y como cuarto encargo, `reabrir-repetido`. Hecho todo.
- **No esperar al reinicio del miércoles 30**, que el handoff anterior ponía
  como condición: la semana iba al 7 % al lanzar la primera [VERIFICADO: su
  informe] (§7, por qué).
- **`podar` en `max`** (decide a qué punto vuelve la carpeta del usuario) y
  **`reabrir-repetido` en `xhigh`** (solo cómo se pinta un hilo guardado).
- **`podar` antes que `reabrir-repetido`**: el de `podar` es latente (ningún
  hilo real afectado) pero peor cuando pasa (un botón que deshace más de lo
  que dice); el otro, visible pero cosmético.
- **Revisar con Opus 5.5 lo que hizo Sonnet 5.5.** Salió bien salvo el encargo
  de `podar`: con tres mensajes de ~130 000 caracteres se podaban dos turnos y
  no quedaba «turno del medio» que probar; pasó a ~150 000 / corto / ~100 000
  antes de aprobarlo.
- **La fusión la hace la persona y cada push lleva su sí** (sigue en
  `CLAUDE.md`).

Míos (reversibles):
- **Las acciones, a `@v7`**, la última mayor, que corre en Node 24 y conserva
  los parámetros que usa el workflow [VERIFICADO: su `action.yml`: `using:
  node24`, y `node-version`, `cache`, `python-version`]. [SUPUESTO] `@v5` y
  `@v6` también corren en 24; no se miró.
- **No subir mientras corre el piloto** (tras el «NO PASA» falso de `podar`,
  §5), y subir justo antes de lanzar. *Descartado:* que la huella del juez
  ignore `refs/remotes`: vigila que Claude no toque remotos, y la regla es más
  simple que el cambio.
- **Medir los hilos reales antes del encargo de `podar`**: salió que el bug no
  había pasado nunca (13 hilos, §1.1), y se dijo en el encargo.
- **La prueba de la ventana, aislada**: un proveedor de mentira en el
  scratchpad, `LOCALAPPDATA` propio (hilos, puntos y registro aparte), la
  carpeta de trabajo fuera del repo para no cargar su `.env`, y clave falsa.
- Las del piloto (`resumenYaEnsenado` obligatorio, la posición negativa para
  los puntos podados, `resumenRepiteElTexto`, una prueba guardiana para lo que
  no persiguió): en sus informes y commits.

**Siguen en pie** las de `CLAUDE.md` y las de `git show d6ec763:handoff.md` §2.

---

## 3. Qué falta, por prioridad

1. **Subir `b97788b`, `9714e86`, `9fa2500` y este commit**, con el sí del
   usuario, y mirar el CI (#42). Con ella en verde, al retomar no hace falta
   batería (§8).
2. **Mirar la ventana con los dos arreglos que no se han visto**, contra un
   proveedor de mentira (receta en §5), con `npm.cmd run construir` antes:
   - `reabrir-repetido`: una respuesta con texto y `terminar` con ese mismo
     texto; al reabrir el hilo desde la barra lateral, sale una vez.
   - `podar`: tres turnos que escriben, de ~150 000 caracteres, corto y
     ~100 000 (el tercero poda el primero); al reabrir, cada «Volver a antes de
     este mensaje» bajo su mensaje, y el del turno podado, ninguno.
3. **La siguiente tarea del piloto**, entre las de §4 (a, b, c). La (a) es la
   más cercana a lo de hoy. Su encargo, sobre `master`; aprobar = commitear;
   subir ANTES de lanzar. **Sin la frase «`echo` no está permitido»** que
   llevan `podar.md` y `reabrir-repetido.md` (§5): basta «una orden por
   llamada».
4. **La noche.** El criterio acordado era 3 tareas de día bien juzgadas: van 5
   (2 del 27-09 y 3 de hoy), y la única mal juzgada fue por el push (§5). Falta
   que el usuario decida si se pasa, y la orden para programarlo con su tope.
5. **Pequeños:** `git merge-base` no está en `PERMITIDAS` (el piloto lo pidió
   en `podar` y sacó la base de `git log`) [SUPUESTO: que añadirlo ahorre
   algo]; Ubuntu 26 en el CI desde el 19-10 (si ese día sale rojo en Linux,
   mirar eso primero).
6. **De antes, como estaban:** un banco que hoy falle (10–15 tareas), la shell
   y los «ojos», la Fase 5, los pulidos de Auto / Plan, Electron (antes, medir
   la RAM), las ideas de `notas/autocritica-del-agente.md`.

---

## 4. Bugs abiertos

Cerrados hoy: el cierre repetido en vivo, el índice de los puntos tras
`podar`, el cierre repetido al reabrir, y las acciones de Node 20 del CI.

Los tres que dejó apuntados el piloto, por lectura y sin error literal (nadie
los ha visto):
- **(a) Texto en una respuesta y `terminar` con ese mismo texto en la
  SIGUIENTE** [SUPUESTO]: sale dos veces en vivo y al reabrir, porque
  `resumenRepiteElTexto` solo compara con la misma respuesta. Una prueba
  guardiana en `pruebas/sesion.test.ts` exige que las dos caras salgan igual:
  arreglarlo en una sola la pone en rojo.
- **(b) Un `terminar` frenado por código sin correr** [SUPUESTO]: en vivo sale
  «terminar · sin ejecutar» con el aviso del freno; al reabrir, `repasar`
  enseña su resumen como texto y no el freno.
- **(c) Un `terminar` sin `resumen`** (o con argumentos que no son JSON)
  [SUPUESTO]: en vivo, «(sin resumen)» bajo «Hecho»; al reabrir, nada.

De antes, como estaban (`git show d6ec763:handoff.md` §4):
- [SUPUESTO] El aviso de corte del MISMO modelo sin respuesta tiene la
  ambigüedad que confundió a GLM; nadie lo ha probado con un modelo de verdad.
- [SUPUESTO] Los hilos guardados entre el 25 y el 27-09 con un turno muerto
  tras cambiar de modelo guardan en `modelo` el que no contestó.
- [SUPUESTO] El punto o el espacio final de un nombre; Nemotron, los `? Error`
  y el 127.

---

## 5. Trampas nuevas

Las permanentes entraron hoy en `CLAUDE.md` (El piloto): no subir mientras
corre, cómo lanzarlo, quién fusiona, el gasto medido. De hoy, además:

- **El «NO PASA» falso de `podar`:** «fuera de su rama: cambio otra rama o un
  remoto, fuera de la del piloto». Causa [VERIFICADO: `git reflog` de
  `origin/master`, «update by push» a las 17:06; la corrida empezó a las
  17:01]: el push de `master` a mitad de la corrida. La huella del juez
  (`huella`, `src/piloto/git.ts`) lista también `refs/remotes`.
- **«`echo` no está permitido» no está demostrado, y choca con `CLAUDE.md`.**
  Los encargos `podar.md` y `reabrir-repetido.md` lo dicen para explicar la
  orden que se le negó al piloto en `cierre-repetido` (`npx vitest run … >
  .borrador/rojo.log 2>&1; echo "salida=$?"; grep … | head -60`), pero
  `CLAUDE.md` (El piloto) [medido, 27-09] dice que Claude Code da `echo` por
  solo lectura, y que antes de concluir nada se mira `permission_denials`.
  [DESCONOCIDO: qué parte de esa orden causó la negativa; no se miró.] Lo que
  sí funcionó es «una orden por llamada»: 2 negativas en `podar` (`ls
  node_modules/vitest/` y `git merge-base HEAD master`, ninguna compuesta) y 0
  en `reabrir-repetido` [VERIFICADO: informes].
- **El clasificador del modo automático falla a ratos sin dar veredicto**, en
  Bash, PowerShell, Edit y Write (las lecturas no lo necesitan) [VERIFICADO,
  varias veces hoy]: «The server-side auto mode classifier gave no verdict
  (error), so auto mode cannot determine the safety of Write. This is a
  transient failure of the check, not a judgment about the action». Se
  reintenta una vez y, si sigue, más tarde; a los 10 fallos seguidos se para
  el turno. Un `Write` que falla así NO escribe: comprobar el archivo en disco
  antes de darlo por escrito.
- **Receta para mirar la ventana sin gastar API** (el proveedor de hoy,
  `proveedor-falso.mjs`, vive en el scratchpad de la sesión y se perderá):
  un servidor de Node en `127.0.0.1` que responde `GET /models` y `POST
  /chat/completions` en SSE (trozos `chat.completion.chunk`, `tool_calls` por
  índice, un trozo final con `usage`, `[DONE]`), y elige qué contestar según
  el último mensaje del usuario («caso 1», «caso 2»…) y si el último mensaje
  es un `tool` (segundo paso). La app, con la carpeta de trabajo fuera del
  repo: `node <repo>/dist/app.js --dir <carpeta> --modelo falso-1 --base-url
  http://127.0.0.1:<puerto>/v1 --sin-ventana`, con `LOCALAPPDATA`,
  `OPENAI_API_KEY` y `ESCUADRON_PRECIOS` en el entorno (§6). La URL con su
  llave sale en su salida («Abre: …»); se abre en el navegador integrado.
  Contar con `document.body.innerText`. Al acabar, parar los dos procesos
  comprobando antes que son `node` (`Get-NetTCPConnection` por puerto); la
  tarea de fondo sale entonces con 127 (`CLAUDE.md`, «Cosas que dan falsos
  negativos»).

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo de `git show 596a4fe:handoff.md` §6 sigue (el `claude` de la app y su ruta
de verdad, NVIDIA en `..\escuadron\.env` como `NVIDIA_API_KEY_MUSE`, el
`settings.json` del usuario), y además:

- **Ramas y copias:** solo `master` y el repo [VERIFICADO: `git branch`, `git
  worktree list`]. Las ramas del piloto de hoy se borraron al fusionar.
- **Corridas del piloto**, en `%LOCALAPPDATA%\escuadron\piloto\corridas\`: las
  de verdad de hoy, `20260928-013149-cierre-repetido`, `-170128-podar` y
  `-175741-reabrir-repetido`; y tres de ensayo (`-013123`, `-170110`,
  `-175725`) [VERIFICADO: `ls`]. Las del 27-09 siguen.
- **Hilos del usuario:** 13, en `%LOCALAPPDATA%\escuadron\hilos` [VERIFICADO].
- **Para la app contra un proveedor de mentira:** `OPENAI_API_KEY` (cualquier
  valor), `--base-url` u `OPENAI_BASE_URL`, `ESCUADRON_PRECIOS` (JSON por
  modelo, `src/uso.ts`) y `LOCALAPPDATA` apuntando a otra carpeta para no
  pisar los datos reales.
- **El plan del usuario:** Pro. A las 19:10, la ventana de 5 h al 58 % (se
  reinicia a las 21:30) y la semana al 15 %; **el próximo reinicio semanal
  sigue siendo el miércoles 30 a las 04:00** [VERIFICADO: el uso del plan de
  la app].
- **Máquina:** 275 MB libres a las 19:09, con Edge abierto [VERIFICADO]; entre
  275 y 821 MB hoy.
- [SUPUESTO] Hoy no se gastó API de pago: solo el proveedor de mentira local y
  el plan de Claude del piloto.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿por qué la semana bajó del 83–89 % (27-09, `CLAUDE.md` y el
  handoff anterior) al 7 % (28-09 01:31, informe de `cierre-repetido`) ANTES
  del reinicio del miércoles 30? No se sabe si hubo un reinicio fuera de fecha
  o si esas cifras eran de otra ventana. Importa para el freno: si vuelve a
  subir así, las tareas del día dependen de ello.]
- [DESCONOCIDO: ¿se pasa a la noche, ahora que el criterio está cumplido? Y si
  sí: cómo se programa (tarea de Windows, `/schedule` o la app) y con qué tope
  por noche.]
- [DESCONOCIDO: ¿el proveedor de mentira entra al repo, para que mirar la
  ventana tras cada fusión no dependa de rehacerlo?]
- [DESCONOCIDO: cuál de (a), (b) y (c) va primero, o si antes va otra cosa.]
- [DESCONOCIDO: si las sesiones de `claude -p` salen en la lista de sesiones
  de la app de escritorio.]
- **De antes:** si un modelo guardado que da 404 debe borrarse solo, la prueba
  de Plan con GLM, los pulidos de Auto / Plan, si GLM acepta imágenes (`git
  show 596a4fe:handoff.md` §7).

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API ni plan**, con la app
   cerrada. **Sin batería si el código no cambió** desde la última corrida
   verde del CI (usuario, 28-09): si la #42 (con `9fa2500`) salió verde, es
   esa; si no se subió, sube antes (con el sí del usuario) y mírala.

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -5
   git diff --stat 9fa2500..HEAD -- src pruebas package.json package-lock.json   # vacio = sin batería
   npm.cmd run construir; node dist/piloto/cli.js --lista   # 5: aviso-de-corte, aviso-modelo, cierre-repetido, podar, reabrir-repetido
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si hace falta batería: `npm.cmd run todo` (678 pruebas, 28 archivos: 674
   passed | 4 skipped), y cierra Edge antes, que en este equipo va justo. Un
   `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa:
   para, el estado ya no es el de este documento.
2. **Mirar la ventana** con `podar` y `reabrir-repetido` (§3, paso 2).
3. **Preguntar al usuario** qué va ahora: la siguiente tarea del piloto (§4,
   a/b/c) o la orden para la noche (§7).
4. Si es una tarea: su encargo sobre `master` (sin la frase de `echo`),
   aprobarlo (commit), subir, `--ensayo`, lanzar, y no subir nada hasta el
   informe.

---

*28 de septiembre de 2026, 19:30. Último commit con código: **`9fa2500`**
(árbol de `9714e86`); este handoff, en el commit siguiente.*
