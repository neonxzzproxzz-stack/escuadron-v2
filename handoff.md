# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (del 25-09 a las 22:28 al
26-09 a las 00:56, hora −05:00 [VERIFICADO: `Get-Date`, `git log --date=iso`
y el registro de la sesión]). El código se cerró con «arregla los 2 y ya
cerramos»; después se habló del piloto hasta las 00:56.

**Último commit con código: `cd49c40`** (26-09 00:31: los dos arreglos, y este
documento en su primera versión). Antes, `4071531` (25-09 23:36, el deshacer
desde la ventana). Los dos, subidos con el sí del usuario [VERIFICADO:
`b62b6af..4071531` y `4071531..cd49c40`]. **El 26-09 por la mañana se releyó
contra la máquina y se corrigió** en un commit aparte (el usuario dijo «si
corrije»): su push va con el sí del usuario, y si `git status -sb` dice
«ahead», no se hizo. Sin stash [VERIFICADO]. Ninguna otra sesión tocó
`master` [VERIFICADO: `git fetch` + `git status -sb` antes de cada commit].

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy se cerró la fase 6 (6.3, deshacer), y el usuario abrió una idea
nueva: que escuadron dirija a Claude Code (§3, §7).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show 4071531`); el handoff anterior,
`git show b62b6af:handoff.md` (y los de antes, desde ahí).

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 538 pasan, 4 saltadas (542), 21 archivos, sin `error TS`, código 0, 288 s [VERIFICADO: `npm run todo` con el código de los arreglos, con la app
  cerrada]. Con `4071531`: 527 pasan, 3 saltadas (530), 21 archivos, código 0,
  183 s [VERIFICADO].
- **El CI, todo en verde** [VERIFICADO, el usuario inició la sesión de GitHub
  en el panel]: #25 (`a62cbdd`), #26 (`e0e0b58`, que lleva `b9ff10f`: se
  subieron juntos), #27 (`b62b6af`), #28 (`4071531`: 530/530 en los dos
  Linux, 527 + 3 saltadas en Windows) y #29 (`cd49c40`: 541 + 1 saltada en
  los dos Linux, 538 + 4 saltadas en Windows). En Linux corrió y pasa la
  prueba que Windows se salta («fuera de Windows esos nombres valen»). macOS
  no corre (solo a mano).
- **Deshacer desde la ventana (fase 6.3, `4071531`)**: el botón «Volver a
  antes de este mensaje» bajo cada mensaje con punto, la caja que enseña qué
  vuelve atrás y pide que sí, «Rehacer» hasta el turno siguiente, y la nota al
  modelo. Reglas en `CLAUDE.md`. [VERIFICADO:
  - 16 pruebas en rojo antes del código (+1 de control) y 19 roturas, 19/19 en
    rojo; una prueba de rehacer no probaba lo que decía hasta moverle la
    aserción (la rotura M7 salió verde);
  - el panel contra un proveedor de mentira: deshace y rehace en el disco,
    teclado (Escape, foco en «Cancelar»), F5 repinta igual, 375 px sin
    salirse; la caja salía cortada por arriba con la vista abajo del todo,
    arreglado y medido con `getBoundingClientRect`;
  - **con el clic del usuario en la ventana de Edge de la app** (una de
    prueba): `demo.txt` se fue del disco y la otra ventana recibió la nota;
  - **tres ventanas a la vez** (Edge y dos pestañas del panel): lo deshecho en
    una sale en las otras; «Rehacer» desde otra funciona y se quita en todas;
    con un turno en marcha en una, en las otras el botón se apaga y el
    servidor da 409 aunque se fuerce;
  - **con GLM 5.3 por NVIDIA** (4 llamadas, ~34 s): recibió la nota, releyó
    el archivo y dijo que ya no existía.]
- **Un hilo retomado trae sus botones** (commit de los arreglos): los puntos y
  lo deshecho sin decir viajan en el hilo, y deshacer guarda el hilo.
  [VERIFICADO: 9 pruebas en rojo antes del código; 13 roturas, 13/13 en rojo;
  en el panel: retomado desde la lista lateral, el botón sale, deshace, y el
  hilo guardado lleva `puntos` y `deshecho`.]
- **Un nombre que Windows no admite se dice** (commit de los arreglos): con
  `< > : " | ? *` o de control, «Windows no admite el caracter `"`…», en vez
  de un ENOENT sobre el temporal. [VERIFICADO: reproducido antes con
  `ejecutarHerramienta` (6 caracteres dan ENOENT, `a:b.txt` da «queda fuera»);
  3 pruebas, 2 en rojo antes del código (la tercera solo corre fuera de
  Windows: la ve el CI); 4 roturas, 4/4 en rojo.]
- **La app arranca con la carpeta y el modelo de la última vez, con uso de
  verdad** [VERIFICADO: lanzada sin `ESCUADRON_MODELO` ni `--dir`, la
  cabecera dijo `escuadron-v2\trabajo · z-ai/glm-5.3`]. Era lo que quedaba sin
  probar de `a62cbdd`. El usuario la usó dos veces: 29,7 min (23:37:38 →
  00:07:22) y 11,7 min (00:40:44 → 00:52:27), las dos con `ExitCode=0`,
  stderr vacío y sin `registro.log` [VERIFICADO: `vigia.txt`].
- **Lo de antes sigue** [MEDIDO el 25-09, ver `git show b62b6af:handoff.md`
  §1.1]: el selector Auto / Plan, los cierres de turno, el nombre, la
  comprobación del modelo de arranque, `registro.log`.

**No funciona, o sin comprobar:**
- **El bug del aviso de cambio de modelo con un turno muerto en medio:
  ARREGLADO el 27-09 por el piloto** (`30b51a2`, `9b27677`, `fadd8ce`,
  fusionados en `master`; lo de `retomar` también fallaba y también está
  arreglado). [VERIFICADO: 5 pruebas en rojo contra el código viejo; prueba
  corta con GLM 5.3 por NVIDIA: tras un turno muerto no hay aviso falso, y en
  a → b → a atribuyó bien cada respuesta.] Queda el aviso de corte (§4).
- **El modo Plan con un modelo de verdad: nunca.**
- **Rehacer no sobrevive a cerrar la app**: los rescates no van en el hilo. A
  propósito.
- [SUPUESTO: Windows quita el punto o el espacio final de un nombre
  (`a.txt.` escribe `a.txt`) sin decir nada; la caja no lo mira. No se ha
  probado aquí.]
- **Del hilo del usuario del 25-09, sin tocar:** «mira los cambios» corrió
  `git diff` del repo entero (la carpeta `trabajo` está dentro de
  `escuadron-v2`).
- **De antes, sin tocar:** Nemotron no termina la landing (se deja), los `?
  Error` de Nemotron, el 127 del 24-09, el menú de la carpeta con un clic
  humano, Ctrl+K, «Ver más», y el reloj «Esperando al modelo» con un modelo de
  verdad.

### 1.2 Lo que cambió en esta sesión

| Commit | Archivos | Qué hace |
|---|---|---|
| `4071531` | `bucle.ts`, `sesion.ts`, `servidor.ts`, `eventos.ts`, `puntos.ts`, `cli.ts`, `ventana/{ventana.ts,estilo.css,espera.ts}`, 3 de pruebas, `CLAUDE.md` | Deshacer desde cada mensaje: `Conversacion.volverA`/`cambiosAlVolver`, `notaDeDeshacer`, `Sesion.volverA`, `/api/deshacer` y `/api/deshacer-previa`, los eventos `deshecho`/`rehecho`, el botón y la caja. Se quitan los «Copiar orden para deshacer» |
| `cd49c40` | `caja.ts`, `bucle.ts`, `sesion.ts`, `servidor.ts`, `hilos.ts`, 5 de pruebas, `CLAUDE.md`, `handoff.md` | `caracterQueWindowsNoAdmite` en `resolver`; `estado.puntos` y `estado.deshecho`, `repasar` con puntos, guardar el hilo al deshacer; dos trampas en `CLAUDE.md` |
| (el siguiente) | `handoff.md`, `CLAUDE.md` | Lo que se daba por cierto y no lo era, releído contra la máquina |

Pruebas: de 513 a 530 con `4071531`, y 11 más con los arreglos (+1 que solo
corre fuera de Windows).

**Fuera del repo:** nada. La skill `agente-herramientas` no se tocó.

---

## 2. Decisiones de esta sesión

Del usuario:
- **La forma del deshacer: «un botón en cada punto de retorno como claude»**, y
  **solo los archivos**; la conversación sigue. *Descartados:* archivos y
  conversación, y un menú con las dos cosas.
- **Arreglar los dos pendientes** (los nombres de Windows y los puntos en el
  hilo) antes de cerrar.
- Commit y push de `4071531`.

Míos:
- A qué punto se vuelve lo decide el motor (`puntosPropios`), no la ventana.
- Rehacer vale hasta el turno siguiente, y la ventana quita el botón, no lo
  apaga.
- Quitar «Copiar orden para deshacer»: el botón nuevo hace lo mismo, y la CLI
  sigue imprimiendo la orden.
- Quitar la comprobación de «turno en marcha» de la sesión: repetía la del
  motor sin que pudieran diferir (no hay `await` entre las dos). Quedan el
  motor y el 409 del servidor.
- `a:b.txt` se trata como un nombre con `:`, no como una ruta de la unidad A.
- Guardar el hilo al deshacer, para que el aviso al modelo no se pierda.

**Siguen en pie** las de `CLAUDE.md` y las de `git show b62b6af:handoff.md` §2.

---

## 3. Qué falta, por prioridad

1. **El piloto del orquestador (idea del usuario, 26-09):** que escuadron le
   pase un encargo a Claude Code (`claude -p`), lea el resultado y lo juzgue
   con la batería. Una sola tarea sin decisiones: el bug del aviso de cambio de
   modelo. Los límites propuestos, en §7. [DESCONOCIDO: la forma; preguntarla
   antes de tocar nada.]
2. ~~**El bug del aviso de cambio de modelo**~~: hecho por el piloto, 27-09 (§1.1).
3. **Un banco que hoy falle** (10–15 tareas): con 15/15 el de ahora ya no mide
   el acierto, y sin eso la automejora no tiene juez.
4. **Lo que el usuario quiere darle a escuadron: shell real y «ojos».**
   - La shell reabre una regla cerrada de `CLAUDE.md` («`correr` NUNCA usa
     shell»): hace falta su decisión explícita. Propuesta: una herramienta
     aparte que pregunte cada comando, obedezca `escuadron.json` y no herede
     claves.
   - Los ojos: [DESCONOCIDO: si GLM 5.3, u otro de NVIDIA, acepta imágenes;
     se comprueba con una petición mínima].
5. **Fase 5** (probar con cosas de verdad), **los pulidos de Auto / Plan** y
   **Electron** (antes, medir la RAM): como estaban.
- **Sin decidir, de antes:** subir las acciones de Node 20 en `pruebas.yml`
  (el CI lo sigue avisando), el primer run tras el 19-10-2026 (Ubuntu 26), las
  ideas de `notas/autocritica-del-agente.md`.

---

## 4. Bugs abiertos

- **El aviso de corte tras un turno muerto de OTRO modelo** (lo vio el
  piloto): le dice al que contesta «Tu turno anterior se cortó… Lo que llegaste
  a hacer sigue en el disco», y ese turno no era suyo. [VERIFICADO con GLM 5.3,
  27-09: tras GLM → un modelo que dio 404 → GLM, dudó de si su propio «uno» lo
  había escrito él.]
- [SUPUESTO, lo vio el piloto sin prueba] **El índice del deshacer tras
  `podar`**: en `turnoEnMarcha`, `mensajeDelTurno` se calcula antes de
  `podar`, que quita mensajes del principio; si poda en ese turno, el punto
  podría colgar del mensaje equivocado.
- [SUPUESTO] **El punto o el espacio final de un nombre** (§1.1).
- **Nemotron no termina la landing**, **los `? Error` de Nemotron** y **el
  127**: sin tocar.

---

## 5. Trampas nuevas y recetas

Las permanentes ya están en `CLAUDE.md` (hoy entraron dos: el `node -e` con
backticks en Git Bash, y los finales de línea mezclados). Aquí, lo de hoy:

- **Parar un guion de roturas a mitad deja un archivo roto** [VERIFICADO,
  hoy: quedó la rotura M11 en `bucle.ts`]. La regla ya estaba («compara con la
  copia al volver»), y funcionó: `cmp` lo vio y se restauró desde la copia.
- **Retomar el hilo en el que ya estás no hace nada** (a propósito). Para
  probar el repintado: «Nueva conversación» y después el hilo en la lista.
  [VERIFICADO: la primera prueba de hoy no retomó, y un `/api/deshacer` con el
  punto «viejo» volvió de verdad, porque seguía siendo de la conversación en
  marcha.]
- **La app que abre su ventana de Edge le quita el sitio al panel**: el panel
  deja de pintar, y los clics fallan con «not on screen». Se sigue con el DOM
  (`.click()`, `requestSubmit()`), que pasa por los mismos manejadores.
- **Una app lanzada con el vigía no se mata aunque parezca abandonada:** el
  vigía apuntaría un asesinato y no un cierre. Se le pide al usuario que cierre
  su ventana. [VERIFICADO: dijo «ya lo cerré» a las 23:42:23, su hilo se
  escribió a las 23:43:21 y la app se cerró a las 00:07:22: seguía usándola.
  La otra vez, cerró y la app se apagó sola, 00:52:27.] [SUPUESTO, no visto:
  que Edge la mantenga viva en segundo plano con la ventana cerrada.]
- **El proveedor de mentira tiene que leer solo el texto de la persona**: las
  notas del bucle citan mensajes de antes («crea nuevo.txt») y lo confundían.
- **Recetas.** Sus guiones están en el scratchpad de esta sesión
  (`%TEMP%\claude\C--Users-samuel--claude\8168dfc1-…\scratchpad`) y se
  perderán:
  - `romper.cjs <roturas.json>`, desde la raíz del repo (el mismo de antes).
  - `ventana/falso-deshacer.cjs <puerto>`: escribe el archivo que se le pida
    con «crea X», tarda 10 s con «lento», y repite la nota de deshacer que le
    llega.
  - `nvidia-deshacer.mjs`: la prueba corta con GLM 5.3 (dos turnos y un
    deshacer), sobre `dist/`.
  - `nombre-raro.mjs`: `escribir_archivo` con nombres que Windows no admite.
  - `app-vigia/vigia.ps1`: el vigía, **sin `ESCUADRON_MODELO` ni `--dir`**
    (usa lo recordado). Se lanza con `-EncodedCommand`, como dice el handoff
    anterior §5.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Lo mismo que en `git show b62b6af:handoff.md` §6, y además:

- **Hilos con deshacer:** desde hoy llevan `estado.puntos` y
  `estado.deshecho`. Los de antes no los traen: se retoman sin botones.
- **Máquina:** entre 336 y 651 MB libres hoy [VERIFICADO].
- **NVIDIA:** mías, 4 llamadas (la prueba corta) y las dos comprobaciones de
  arranque de la app (la abrí dos veces). El usuario, ~41 min con GLM 5.3.
- **GitHub:** el usuario inició la sesión en el panel hoy [VERIFICADO].

---

## 7. Preguntas abiertas e ideas del usuario

- **El orquestador (idea, 26-09).** Que escuadron le dé los encargos a Claude
  Code (y más adelante a Codex y Cursor), con límites. Los que se propusieron,
  sin decidir:
  1. solo tareas de una lista que el usuario aprueba;
  2. cada una en su rama o su worktree, sin push; la fusión la aprueba él;
  3. el mismo listón (prueba en rojo, roturas, `npm run todo`), sin bajarlo;
  4. tope de gasto por tarea, y nada de `medir.js`;
  5. nada fuera del repo, ni claves;
  6. un informe por tarea;
  7. el usuario pidió que **pueda elegir la opción «Recomendado»** cuando
     Claude pregunte. Propuesta: solo si la decisión se puede deshacer y es de
     su rama; en las importantes (push, borrar, gastar, decisiones cerradas,
     la caja, la shell) frena y pregunta al móvil; y cada elección va apuntada
     en el informe.
- **Cómo trabajaría el piloto (propuesta, 26-09, sin decidir):** lee §3 del
  handoff y separa lo que no necesita decisión del usuario; elige una tarea;
  crea su rama o worktree; escribe el encargo con las plantillas de
  `CLAUDE.md` y **elige el esfuerzo por el riesgo** (normal un bug pequeño;
  Extra o máximo si toca la caja, el servidor o archivos del usuario); lanza
  `claude -p` con permisos recortados y un tope de sesiones al día (cada una
  gasta del plan del usuario); lo juzga él mismo (`npm run todo`, y el diff
  sin pruebas saltadas ni supresiones), sin fiarse del informe; y le informa
  al usuario, que aprueba la fusión. **El `/code-review ultra` no lo puede
  lanzar:** lo lanza el usuario y se cobra aparte; el piloto solo puede
  sugerirlo. [DESCONOCIDO: la opción de `claude -p` para elegir el esfuerzo;
  mirarla en la documentación antes de construir.]
- **Automejora (idea, 26-09):** el juez siempre fuera del agente (la batería,
  el banco con N=5, y el usuario al fusionar). Requisito: el banco que hoy
  falle (§3.3).
- **Hermes Agent** (Nous Research): se habló y se dejó por ahora. En Windows
  pide WSL2, y con 4 GB no cabe. Si algún día, en otra máquina y solo en ramas.
- [DESCONOCIDO: si un modelo guardado que da 404 debe borrarse solo.]
- [DESCONOCIDO: si se hace la prueba de Plan con GLM.]
- [DESCONOCIDO: si quiere alguno de los pulidos de Auto / Plan.]
- **De antes:** ver `git show b62b6af:handoff.md` §7.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -3   # al dia con origin; arriba la correccion del handoff, cd49c40 y 4071531
   npm.cmd run todo                                  # 542 pruebas, 21 archivos: 538 passed | 4 skipped
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **Preguntar al usuario por dónde sigue** (§3): el piloto del orquestador
   (con su forma), el bug del aviso, el banco que falle, o la shell y los ojos.

---

*26 de septiembre de 2026, pasada la medianoche; releído y corregido esa
mañana. Último commit con código: **`cd49c40`**; la corrección, en el commit
siguiente.*
