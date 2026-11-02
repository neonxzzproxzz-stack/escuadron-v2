# El porqué largo de CLAUDE.md

`CLAUDE.md` se lee entero en cada sesión y en cada tarea del piloto, así que
solo lleva cada regla con su porqué en una línea. Aquí queda lo que salió de él
el 28-09-2026: cómo se descubrió cada regla, los incidentes y los números de
cada `[medido]`. Mismos títulos que en `CLAUDE.md`. Esto no se lee en cada
sesión: se consulta cuando una regla no se entiende o se va a cambiar.

Casi todo es el texto que tenía `CLAUDE.md`, tal cual. Cuando el mismo relato
está en un commit, va citado: `git show <hash>` lo trae entero.

## Cabecera

- **La ventana, en HTML y CSS como la de Claude**: su `app.asar` lleva 6
  `.html`, 13 `.css` y 284 `.js` [medido, 23-09] (`8bbdf39`). Lo de probarla
  con un servidor local y Edge en modo app quedó hecho el 23-09.

## Comandos

- **`npm test`**: ~95-350 s en esta máquina según la RAM libre; sola, el
  26/27-09: 229, 259, 264 y 348 s.
- **El banco de referencia por NVIDIA** «no cobra; tardó 23 min la única vez»
  (los 23 min siguen en la tabla de «Encargos»).
- **Corrección del 28-09 a esa línea.** Decía: «Solo va allí si NO hay
  `OPENAI_API_KEY` en el entorno: entonces usa `NVIDIA_API_KEY_MUSE` de
  `..\escuadron\.env`». En `medir.js`, la URL es `OPENAI_BASE_URL ??
  https://integrate.api.nvidia.com/v1` y la clave, `OPENAI_API_KEY` si está y si
  no la de `..\escuadron\.env` (`clave()` y `main`): lo que decide si va a
  NVIDIA es `OPENAI_BASE_URL`, no la clave.
- **Git Bash o PowerShell**: el bloqueo de `npm` en PowerShell se midió el
  17-09-2026 en la terminal del usuario.

## Reglas del código

### La caja y lo que llega de fuera

- **`ver_codigo`, con el compilador de TypeScript y no con `web-tree-sitter`**
  (30-10): tree-sitter da más lenguajes, pero ni referencias ni tipos de verdad
  [SUPUESTO: sin medir]. Python llegó después con el `ast` del intérprete (31-10).
  Rescatado del handoff de `claude/proyecto-harness-2-evaluacion-0ff899` (`0970ded`)
  al borrar esa rama (02-11).
- **`resolver` y los nombres que Windows no admite** [medido, 25-09]: con `"`
  salía un ENOENT sobre el temporal `….escribiendo`, y con `a:b.txt`, «queda
  fuera» (`cd49c40`).
- **Fuera de la carpeta de trabajo, con permiso (02-11)**: el usuario quiso que el
  agente le escribiera un `.md` en Descargas y no pudo; pidió «más libre, como Claude
  Code», y que elegir otra carpeta y abrir otra conversación «en trabajo real no es
  bueno». Como Claude Code [VERIFICADO el 02-11, code.claude.com/docs/en/permissions]:
  leer y escribir fuera se pregunta, «Yes, and don't ask again» dura hasta que acaba la
  sesión, y `--add-dir` añade carpetas. **Por qué el «siempre» no se guarda en disco**
  (como `additionalDirectories`): para eso está `--add-dir` al arrancar, y una carpeta
  de fuera aprobada para siempre es una puerta que nadie recuerda haber abierto; se
  decide si el uso lo pide. **Por qué lo que no existe se dice sin preguntar**: una
  pregunta cuyo «sí» acaba en «no existe» es una pregunta de más, y `~/Descargas` en
  Windows CREABA una carpeta nueva al lado de `Downloads` (`pistaDeCarpetaPersonal`).
  **Por qué el banco no cambia**: sin nadie que conteste, el esquema y el sistema son
  los de antes (la nota de fuera y la carpeta personal solo van con `conPermiso`).
- **`correr` como shell (31-10)**: la descripción de la herramienta decía «NO hay
  shell: `|`, `>` y `&&` NO funcionan -- se le pasan al programa como texto y el
  comando parece ir bien sin hacer nada», y así era: `node a.js | head` le daba
  `|` y `head` al guion, que salía con 0; `cd web && npm test` daba «'cd' no está
  permitido»; un servidor no se podía dejar corriendo. El usuario lo pidió «como
  Claude Code, sin sobreingeniería». **Por qué no `bash -c`**: la lista blanca se
  saltaría con un `;` o un `$(...)`; la caja de node se pone por proceso y bash
  lanzaría `node` sin ella; en Windows haría falta Git Bash; y validar la línea y
  dársela a bash son dos lecturas, con un agujero donde difieran. **Lo que se
  aparta de sh, a propósito**: en una tubería manda el que falla (`npm test | tail
  -5` salía con el 0 de `tail` y el freno de `terminar` lo daba por comprobado),
  salvo el que se quedó sin lector; las variables no pasan de una llamada a otra
  (el `cd` sí, como en el Bash de Claude Code); `jobs` enseña lo que imprimió; la
  barra invertida solo escapa delante de lo que sh trata aparte, para que
  `C:\ruta\x.js` siga entero (el fallo del v1). **Lo que cambió para quien lo
  escribía sin shell**: un `(` sin comillas (`node -e console.log('hola')`), que el
  partidor viejo dejaba pasar, ahora se rechaza diciendo `node -e "..."`; en sh es
  un error de sintaxis, y pasarlo con las comillas quitadas daba otro programa. Un
  `>` no pisa lo que no se ha visto entero (la regla de `escribir_archivo`, por la
  puerta de al lado). Pruebas: `pruebas/shell.test.ts` y «correr es un shell» en
  `pruebas/caja.test.ts`.
- **Lo de fuera de la lista, con permiso (02-11)**: el usuario lo pidió «como Claude
  Code» para levantar contenedores, operar bases de datos, probar endpoints y
  descargar (`docker`, `psql`, `sqlite3`, `curl`) sin ir ampliando la lista. **Por qué
  por LÍNEA y no por programa**: lo que la persona ve y aprueba es la línea entera, y
  un sí por programa dejaría pasar después `docker run -v /:/host` sin enseñarlo.
  **Por qué se mira antes de preguntar** (`queHayQuePedir`): una bandera que la caja
  rechaza (`node --allow-*`, `python -S`, `rg --pre`, `fd -x`) se rechazaría igual
  tras el sí, con lo de delante ya corrido; un programa que no está no tiene nada
  que aprobar; un `.cmd` sin su `.js` no se lanza sin un shell. Un `$P` como programa
  ya lo rechazaba `analizar`: la pregunta enseñaría una cosa y correría otra. **Por
  qué sin nadie se rechaza**: el banco y el piloto miden con la lista blanca, y sus
  tablas se comparan con las de antes; por lo mismo, lo guardado para siempre solo
  se mira si hay a quien preguntar. **Por qué lo guardado no vale escrito con ruta**:
  «no preguntes más por `docker`» no es «por cualquier `./docker` de la carpeta».
  **Por qué en un archivo de la persona**: en el proyecto sería el `allow` que
  `escuadron.json` no admite. **Lo que no cambió**: `NO_VERIFICAN` (un `curl` al
  servidor recién arrancado o un `psql -f migracion.sql` sí prueban lo escrito), y
  las claves siguen sin llegar a nadie. Al hacerlo salió que `MYSQL_PWD` sí llegaba
  (no lleva PASSW): ahora `_PWD$`, con la barra baja para que `PWD` y `OLDPWD` sigan.
  Un programa aprobado que falla nombra las variables quitadas, contraseñas primero,
  sin sus valores. Pruebas: «fuera de la caja» en `bucle.test.ts`, «ESOS y nada más»
  en `caja.test.ts`, «no preguntes más» en `sesion.test.ts`.
- **Los nombres de un comando guardado no se limpian** [medido, prueba en rojo]:
  sin la lista blanca, `/../secreto` devolvía un archivo de fuera de la carpeta,
  porque `path.join` se come el `..` (`405da7f`).

### El motor

- **`notaDeDeshacer`** [medido con GLM 5.3, 25-09]: releyó el archivo y dijo que
  ya no existía (`4071531`).
- **`notaDeCambioDeModelo`** [medido por el usuario, 25-09]: sin aviso, GLM le
  corrigió que «no hay cambio de modelo» (`06d2969`).
- **`ultimoQueContesto` y `retirarAvisoSinContestar`** [visto en un hilo del
  usuario, 25-09]: GLM 5.3 → flash, muerto sin contestar → GLM 5.3, y la nota le
  atribuía a flash respuestas que no escribió (`9b27677`).
- **El silencio de NVIDIA** [medido, 24-09, proxy]: no manda los argumentos de
  una herramienta según se escriben; los guarda y los manda enteros al final
  (116,9 s callado y 15.984 caracteres de golpe). `SILENCIO_MAX` estaba en 180 s
  y cortaba a Nemotron, que tardó 197,7 s en 8.192 tokens (`4a46e84`).
- **`CORTADAS_SEGUIDAS_MAX`** [medido, 25-09 en `CLAUDE.md`; el commit lo fecha
  el 24-09]: Nemotron se cortó 19 veces seguidas con el CSS de una landing, 26
  min de los 35 que duró la corrida hasta agotar los 24 pasos; en los 10 pasos
  cuyo razonamiento se vio, decía que lo haría por partes (`3b9fcc2`, que explica
  también por qué 4 y no 2).
- **El razonamiento no parte la respuesta** [medido por el usuario, 17-09]:
  pintado en el acto, un "." partía "Hola." en `H` / `(piensa) .` / `ola.`
  (`d5e7a91`).
- **La nota de un corte de otro modelo** [medido con GLM 5.3, 27-09]: con «El
  turno anterior no era tuyo», dijo que su propio «uno» lo escribió otro modelo
  (`57ceccd`).
- **`plan` no cuenta como trabajo** [medido por el usuario, 25-09]: 4 empujones,
  la misma pregunta (`b9bbea3`).
- **El cierre con texto tras trabajar** [medido, 25-09]: tras escribir
  `index.html`, «Listo…» sin `terminar` costaba una petición solo para llamarlo
  (`ed8146e`, hilo `20260925-045557-18a8`).
- **`recorrer` con `git ls-files`** [medido, 02-11, N=5, Linux de la nube]: con
  `logs/` ignorado y 20.000 archivos dentro, el recorrido llenaba `TOPE_ARCHIVOS`
  (4.000) con logs antes de llegar a `src/`, y `buscar` decía «no aparece en 4000
  archivos» de una palabra que estaba. Medianas antes → después: `buscar` texto
  106 → 8 ms, regex 261 → 32 ms, `listar` 21 → 7 ms. Sin nada ignorado, +3 a 9 ms
  por llamada (dos `git` lanzados). Lo que no se toma de git: un `.env` ignorado
  (sale de una segunda llamada con `--ignored --directory`; dentro de una carpeta
  ignorada entera, no), `CARPETAS_IGNORADAS`, los binarios y lo borrado del disco
  (`lstat` de cada uno). `core.fsmonitor=false`: con uno en `.git/config`,
  `ls-files --others` ejecutó ese programa [medido, 02-11, git 2.43].

### La ventana y la app

- **El selector de modelo**: comprobar uno tarda 0,2–0,9 s; la lista de NVIDIA
  tenía 66 que pasan el filtro, y por eso no se comprueban de golpe; el 404
  «Not found for account» se midió el 24 y 25-09 (`85b23ee`). OpenRouter lista
  438 de pago entre los 454 que pasan el filtro [medido, 25-09, su `/models`].
- **Estado del 25-09**: desde ese día, NVIDIA tiene `z-ai/glm-5.3` guardado en
  `recuerdo.json`. Es un dato de la máquina, no una regla: puede haber cambiado.
- **Los puntos se mueven al podar** [medido, prueba en rojo, 28-09]: sin eso, al
  retomar un hilo podado cada botón salía bajo otro mensaje o se perdía, y el de
  un turno ya podado, bajo el de uno que sigue (`248b090`).
- **`registro.log`** [medido, 25-09]: sin él, el texto de un turno muerto solo
  vivía en la memoria del servidor y se perdía al cerrar (hilo
  `20260925-051538-7ad0`; `611e798` y la cabecera de `src/registro.ts`). Y
  [medido, prueba en rojo, 25-09] si `registrar` lanzaba, la sesión no atendía
  el mensaje siguiente y quedaba un rechazo sin atender.
- **Nada que no funcione en la ventana**: el usuario, el 24-09, «no agregues eso
  de momento».

## El piloto

- **La sesión de `claude` en `~\.claude`** [VERIFICADO, 27-09]: el usuario
  inició sesión desde su terminal y la sesión de dentro de la app la ve.
- **`GIT_CONFIG_*` en grupo** [medido, 27-09]: antes el filtro de claves se
  llevaba solo `GIT_CONFIG_KEY_0` (lleva KEY en el nombre), y TODO git fallaba
  con «missing config key GIT_CONFIG_KEY_0»: así salió roja la batería de la
  primera corrida del piloto (6 pruebas, todas las que lanzan git).
- **El freno de uso**: la sonda costó ~0,21 USD estimados, casi todo los
  ~26.000 tokens del arranque de la sesión. La tarea de 28 puntos en `max` fue
  `podar`, 33 min de Claude.
- **Lanzarlo como tarea de fondo del Bash** [medido, 28-09]: dos corridas de 48
  y 23 min, enteras.
- **La forma del flujo `stream-json`** [medido, 27-09, la sonda con Opus 5.5]:
  `system/init` (modelo, modo de permisos, `mcp_servers: []`), el informe como
  una llamada a la herramienta `StructuredOutput` (no cuenta como algo que
  hizo), `rate_limit_event` y el `result` con `structured_output`.
- **Lo que gasta una tarea** [medido, 27 y 28-09, cinco tareas con Opus 5.5, plan
  Pro; cotas que incluyen la sesión que vigila]: 1–2 puntos de la semana y, de la
  ventana de 5 h, 7–18 en `xhigh` y 28 en `max`. La que aprieta es la de 5 h.
- **Una sesión interactiva gasta del mismo plan** [medido, 27-09: la semana pasó
  de 86 % a 88 % entre dos tareas, sin tarea en marcha]. [SUPUESTO] Vigilar al
  piloto evento a evento lo agrava: cada aviso es un turno de la sesión.
- **[SUPUESTO, sin probar]** `claude install` («Install Claude Code native build»)
  dejaría `claude` en el PATH.

## El oficio

- **De dónde salió la idea.** Del artículo *Harness²: Recursive Agent Harnessing
  for an Open World* (Xu y otros, Google Research, arXiv:2610.14224, 2026), con
  código en `github.com/google-research/harness2` (Apache 2.0). Se tomó la idea
  —proponer cambios, probarlos en la misma tarea, componer comparando corridas y
  guardar lecciones entre tareas—, no el código ni los textos. Es el único sitio
  del proyecto que lo nombra, a propósito: el agente es escuadron (usuario, 30-10).
- **Por qué no su código** [medido, 30-10]: es Python para Linux, sus ejecutores son
  OpenCode y Codex y espera Google Cloud; en este equipo no hay WSL, Docker ni
  `gcloud`. Y escuadron es todo TypeScript, por el destino en Electron.
- **Dónde se aparta.** Ellos no tienen con qué comprobar una tarea nueva, y deciden
  con otro modelo; aquí hay un juez que es un programa. Ellos dejan editar guiones y
  extensiones; aquí solo texto, porque un guion del modelo se saltaría la caja. Y
  su improver es un agente con hasta 120 pasos; aquí una petición por propuesta,
  que es lo que cabe en un cupo gratis que no se sabe cuál es. Por lo mismo, solo
  afina cuando se lanza (`node afinar.js`), nunca en segundo plano (30-10).
- **Sobreajuste.** Una mejora medida solo en su tarea puede ser memorizar. Por eso
  `prohibidasDe` y las tareas de control.
- **La suerte** [medido, 31-10, sin API: corridas sorteadas con el reparto de 8, 10,
  12, 12 y 14 pasos de `CLAUDE.md` (Medir) y los tokens proporcionales, con un 10 %
  de ruido (SUPUESTO); 2.000 juicios por fila; control con el mismo reparto]. Qué
  parte se adopta:

  | | nada cambia | 2 pasos menos | 4 menos | 6 menos |
  |---|---|---|---|---|
  | antes («cualquier bajada»), N=5 | 28 % | 59 % | | 73 % |
  | antes, N=10 | 28 % | 75 % | | |
  | con `probabilidadDeSuerte`, N=5 | 2 % | 18 % | 57 % | 73 % |
  | con `probabilidadDeSuerte`, N=10 | 3 % | 51 % | 83 % | 83 % |

  El techo del 73–83 % es el control: con 1 paso de holgura, su propio ruido tumba
  una de cada cuatro mejoras de verdad (sin control, la de 6 pasos sale el 99,5 %).
  Se dejó así: aflojarlo es cambiar la regla de que los controles no empeoren.
  *Descartado:* confirmar con otra medida de N=5 (8 % de falsas, y la mejora de 2
  pasos baja al 35 %, por el doble de corridas) y un margen fijo de 2 pasos (20 %
  de falsas).

## Cosas que dan falsos negativos

- **El banco y la suspensión** [medido, 14-09]: una corrida de 3 tareas × 5 duró 57
  horas y 10 de las 15 murieron con `Connection error.`. [medido, 31-10] Con la
  suspensión por inactividad en 0, cerrar la tapa o pulsar el botón cortó otra
  (evento 42 de Kernel-Power, «Button or Lid»). Sacado de `CLAUDE.md` el 02-11 para
  hacer sitio a la regla de fuera de la carpeta.

- **El resumen de GitHub** [medido, 22-09, releyendo el CI #5]: la nota de que
  "no cuenta las saltadas" venía de mirar solo la primera línea.
- **Los rojos por plazo** [medido, 23-09]: con la app y una demo abiertas
  salieron 3 rojos —la CLI sin arrancar en 25 s, `tareas` pasado de 5 s y
  `expected 3147 to be less than 2000` en `lectura.test.ts`— y las tres suites
  pasaron solas.
- **El aborto nativo `3221226505`**: [medido, 22-09] salió en `modelo.test.ts` 2
  de 6 veces con 535 y 501 MB libres (hubo una verde con 409), y la suite sola
  pasa. [medido, 24-09] 1 de 6 baterías: sola, 37/37 (entonces la suite tenía
  40); repetida, 16/16. Por la noche, 0 de 3. [medido, 25-09] 0 de 6 baterías;
  por la tarde, 2 en `servidor.test.ts`: uno corriendo `selector` y `servidor`
  juntos (sola, 28/28), y otro al agente de la fase 4 con `servidor` sola y unos
  723 MB libres, según su informe (repetida, 30/30). Las baterías de después,
  sin ninguno. Por la noche, 1 de 7 baterías, otra vez en `servidor.test.ts`,
  con 512 MB libres (sola, 30/30; repetida, verde); las 3 de la sesión de las
  22:28, sin ninguno, con 336 a 651 MB libres.
- **Las pruebas leen el fuente en vivo** [medido, 23-09]: una edición a medias
  de `bucle.ts` (la llamada ya cambiada, la función aún sin escribir) tumbó dos
  pruebas de la CLI con `ReferenceError: pistaDe is not defined`.
- **Los 127, el detalle** [medido, 24-09]: `process.exit()` tras una llamada HTTP da
  `Assertion failed ... src\win\async.c`. El aborto de vitest es `0xC0000409` y un
  proceso matado desde fuera, `0xFFFFFFFF`; `0xC0000005` sale 139, `0xC000013A` 130 y
  `0xC0000017` 138. Para el código de verdad: `Start-Process -PassThru
  -RedirectStandardError` y `--report-on-fatalerror`; sin tocar `$p.Handle`, PowerShell
  5.1 puede dejar `ExitCode` vacío (fallo conocido de .NET, no visto aquí).
- **Los 127**: [medido, 22-09] `medir.js`, que sale con `exitCode`, murió con 127
  y sin decir nada. La app contra NVIDIA murió así el 24-09 (`git show
  4deea94:handoff.md` §4). [medido, 24-09] Lanzada con `Start-Process -PassThru`
  y `$p.Handle`, dio `ExitCode=0` al cerrarse bien. Una tarea de fondo del Bash
  parada con `Stop-Process` salió "failed with exit code 127" 4 veces el 24-09:
  es el `0xFFFFFFFF` de `TerminateProcess` pasado por Git Bash.
- **Git Bash y `//`** [medido, 24-09]: `node guion.cjs archivo "// ── Marca"` le
  llegó al guion como `/ ── Marca`, que casó a mitad de línea y dejó dos
  comentarios de `ventana.ts` con `///` y `/`.
- **Git Bash y los backticks** [medido, 25-09]: un `node -e "…"` se comió
  `` `puntos.test.ts` `` de un comentario, sin error. El heredoc [medido, 27-09]
  fue en el Bash de Claude.
- **CRLF** [medido, 25-09]: `bucle.ts`, `servidor.ts` y `cli.ts` salían en CRLF;
  `sesion.ts` y `ventana.ts`, en LF. Un `cat >>` que mezcla finales lo arregla
  git al hacer commit, pero el archivo queda raro. Romper buscando `\n` no rompió
  nada en `src/bucle.ts` [medido, 24-09].
- **Matar el árbol** [medido, 27-09]: cambiando `matarArbol` por un `kill()`, la
  prueba del piloto salía verde.

## Medir

- **Un proveedor saturado** [medido, 22-09]: Token Harbor tardaba 65-105 s en
  contestar "hola", y una corrida de `lectura` duró 842 s.
- **El proxy**: así se midió el 24-09 que NVIDIA guarda los argumentos (`4a46e84`).
- **El registro de una sesión anterior**: así se supo el 24-09 que nadie paró
  la app a las 19:19:50.
- **«Cierra»**: el cierre con texto tras trabajar cuenta desde el 25-09.
- **Los errores tras editar** [medido, 31-10, `nemotron-3-ultra` por NVIDIA, `firma`,
  N=10 válidas por brazo, intercaladas A B B A; `probabilidadDeSuerte`, una cola].
  Lo decidido de antemano era el acierto:

  | | Con aviso | Sin aviso | p |
  |---|---|---|---|
  | Aciertan | 10/10 | 5/10 | 0,016 |
  | Aciertan y cierran | 9/10 | 4/10 | 0,029 |
  | Pasos, mediana | 34,5 | 32 | 0,77 (no mejora) |
  | Tokens, mediana | 855.588 | 932.499 | 0,16 (sin demostrar) |
  | Caracteres leídos, mediana | 33.539 | 55.852 | no se calculó |
  | Pidió `ver_codigo` con `errores` | 7/10 | 0/10 | no se calculó |
  | Comprobó los tipos con algo que funcionó | 8/10 | 0/10 | no se calculó |

  Se perdieron dos corridas, ninguna por el agente: una con aviso por la tapa o el
  botón del equipo y una sin aviso por un aborto nativo. Si la primera contara como
  fallo del aviso, 10/11 frente a 5/10, p = 0,056. Las 5 que fallaron sin aviso dejaron
  usos que el compilador veía. 8 de esas 10 corridas probaron `npx tsc`, que
  fallaba porque el proyecto no tiene TypeScript. Es una tarea y un modelo, y el mejor
  caso del aviso (todo en un archivo). La tarea se achicó y su tope subió a 40 pasos
  porque en el primer ensayo las dos ramas agotaban los 24: medía el presupuesto.
- **La línea del error de `tsc`** [medido, 31-10, el mismo banco, sin aviso, N=10 sin
  perder ninguna, una hora después y sin intercalar]: 6/10 aciertan frente a 5/10 sin
  ella (p = 0,50), y frente a 10/10 con el aviso (p = 0,043). Mediana de 38 pasos y
  891.140 tokens. Las 4 corridas que la vieron pidieron `errores` en el paso siguiente:
  2 arreglaron los 6 errores que les quedaban y acertaron, 1 la vio en la llamada 35 con
  10 errores y agotó los 40 pasos, y 1 ya estaba bien. Las otras 6 no probaron `tsc`
  (antes, 8 de 10 lo probaron: varía mucho), y 3 de ellas fallaron cerrando tras pasar
  un `comprobar.ts` que no ve lo que falta. Lo que se da sin pedirlo llega a todas las
  corridas; lo que va en un error, solo a las que cometen ese error.
