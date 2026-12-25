# El porqué largo de CLAUDE.md

`CLAUDE.md` se lee entero en cada sesión y en cada tarea del piloto, así que
solo lleva cada regla con su porqué en una línea. Aquí queda lo que salió de él
el 28-09-2026 y en la compactación del 25-12-2026 (Fase 4, Oleada 1 Paso 3):
cómo se descubrió cada regla, los incidentes y los números de cada `[medido]`.
Mismos títulos que en `CLAUDE.md`. Esto no se lee en cada sesión: se consulta
cuando una regla no se entiende o se va a cambiar.

Casi todo es el texto que tenía `CLAUDE.md`, tal cual. Cuando el mismo relato
está en un commit, va citado: `git show <hash>` lo trae entero.

## Cabecera

- **La ventana, en HTML y CSS como la de Claude**: su `app.asar` lleva 6
  `.html`, 13 `.css` y 284 `.js` [medido, 23-09] (`8bbdf39`). Lo de probarla
  con un servidor local y Edge en modo app quedó hecho el 23-09.
- **Referencias visuales del usuario**:
  - Maqueta del 24-09: ilustración de fondo, paneles de vidrio y redactor como
    el de Claude (dónde trabaja en chips arriba, solo antes del primer mensaje
    [usuario, 28-09], `↵` dentro de la caja sin tecla rellena, el modelo abajo).
  - Tema oscuro (06-11): inicio con la caja en el centro sin explicar lo de
    siempre; chips solo para lo que en esa carpeta no es lo normal, y la lista
    entera en Configuración.
  - Lateral (16-11): todas las carpetas a la vez como Claude Code, encabezando
    sus conversaciones con la fila de DeepSeek (al pasar, flecha en el sitio de
    la carpeta y «…», sin su «+»), plegadas menos la de ahora y en gris hasta
    pasar por encima; «Nueva conversación» con caja como «Nueva sesión», y cada
    conversación dice cuánto hace.
  - Un diseño suyo de UNA pieza es solo para esa pieza (usuario, 02-11).
- **Límite de RAM**: desde Fase 3 (18-12-2026) dejó de aplicarse el límite
  artificial de 4 GB de RAM que existía en el arranque, manteniendo la app
  ligera y con 0 dependencias de producción nuevas.

## Comandos

- **`npm test`**: ~95-460 s en esta máquina según la RAM libre; sola, el
  26/27-09: 229, 259, 264 y 348 s.
- **El banco de referencia por NVIDIA** «no cobra; tardó 23 min la única vez»
  (los 23 min siguen en la tabla de «Encargos»).
- **Corrección del 28-09 a esa línea.** Decía: «Solo va allí si NO hay
  `OPENAI_API_KEY` en el entorno: entonces usa `NVIDIA_API_KEY_MUSE` de
  `..\escuadron\.env`». En `medir.js`, la URL es `OPENAI_BASE_URL ??
  https://integrate.api.nvidia.com/v1` y la clave, `OPENAI_API_KEY` si está y si
  no la de `..\escuadron\.env` (`clave()` y `main`): lo que decide si va a
  NVIDIA es `OPENAI_BASE_URL`, no la clave. Desde `2f0d95c` (25-12) la
  configuración del banco está unificada en `banco/entorno.mjs` con preflight
  404 y modelo por defecto `nvidia/nemotron-3.5-super-vl-120b-a12b`.
- **Git Bash o PowerShell**: el bloqueo de `npm` en PowerShell
  (`No se puede cargar el archivo C:\Program Files\nodejs\npm.ps1 ... SecurityError`)
  se midió el 17-09-2026 en la terminal del usuario.
- **`dist/` y recarga de la app**: tras construir, F5 trae la ventana nueva,
  pero una ruta nueva del servidor no está hasta cerrarla y abrirla (antes mira
  `ocupada` en el saludo de `/api/eventos`) [SUPUESTO, 29-09: no se vio fallar,
  se reinició antes; es como Node carga `dist/servidor.js`]. `medir.js` compara
  fechas y rechaza código viejo, también tras cambiar de rama o un `git checkout`
  de `src/` que reescriben fechas aunque el contenido sea el mismo [medido, 22-09].
- **CI de GitHub y cuota mensual**: son 2.000 minutos al mes, Windows cuenta
  doble, y el 15-11 se acabaron [medido: ~2.305, la run 194 no arrancó]. El
  plugin de GitHub conecta con `GITHUB_PERSONAL_ACCESS_TOKEN` pero no trae
  herramientas de Actions [medido, 01-11]; por eso se lee por la API REST
  (`actions/runs`, `actions/runs/<id>/jobs` y el final de `actions/jobs/<id>/logs`)
  parseando JSON con `node` (no hay `jq` en el equipo del usuario).
- **Capturas con Edge sin ventana**: una captura (`--headless --screenshot`) y
  dejar la ventana de Claude detrás de otra (el panel deja de pintar) cuentan
  como cerrar la última ventana para el apagado de 15 s. Con `--virtual-time-budget`
  las capturas pueden salir con una transición a medias (con
  `--run-all-compositor-stages-before-draw`, no) y no bajan de ~500 px de ancho:
  lo estrecho se mira en el panel.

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
- **Hilos reescritos enteros por la sesión** [medido, prueba en rojo, 29-09]:
  cambiar el nombre del hilo desde la ventana sin pasarlo por `Sesion.renombrar`
  se pisaba al siguiente guardado; eliminar el hilo abierto obligó a cerrarlo en
  `/api/eliminar`.
- **Ejecutables fuera de Windows**: `resolverEjecutable` salta archivos no
  ejecutables (`X_OK` en Linux; en Windows `X_OK` equivale a `F_OK`); `grep` y
  compañía en Windows salen de `Git\usr\bin` (`carpetasDeProgramasDeUnix`).
- **`ver_codigo` — memoria, `strict: false` y Python**:
  - TS/JS [medido, 30-10]: 427 MB con `node_modules` y `lib.dom`, 172 MB sin
    ellos, 80 MB solo parseando; por eso `node_modules` no se lee (cuenta como
    `any`). El hilo se serializa como texto (`String(cuerpoDelHilo)`): nada de
    fuera de esa función salvo tipos, y `typescript` se resuelve desde
    `import.meta.url`, no desde la carpeta de trabajo. En `strict: false`,
    `!x || "e" in x` no estrecha: usa `x === null` [medido, 02-11].
  - Python [medido, 31-10]: 76 MB y 7–9 s con los 3.315 archivos de la
    biblioteca estándar, <1 s con 146. Sin `-I -S` (usando `-c`), Python ponía
    la carpeta actual delante en `sys.path` y un `json.py` del proyecto se
    importaba en vez del estándar [medido, 31-10]. Desde Fase 3 (`dc8684f`,
    18-12) corre como worker persistente NDJSON (`-I -S -B -X utf8 -u`) con
    caché por `(ruta, mtime_ns, size)`, `esquema: true` sobre AST e imports
    locales.
- **Envoltorios del sistema operativo**: `src/selector-carpeta.ts` usa
  PowerShell 5.1 con `IFileOpenDialog` por `Add-Type` (el código C# y la
  carpeta inicial van en variables de entorno sin claves; en Electron será
  `dialog.showOpenDialog`); `src/mostrar-carpeta.ts` llama a `explorer.exe` sin
  shell y con la ruta entre comillas porque la coma separa sus opciones (en
  Electron será `shell.openPath`).

### El motor

- **`notaDeDeshacer`** [medido con GLM 5.3, 25-09]: releyó el archivo y dijo que
  ya no existía (`4071531`).
- **`notaDeCambioDeModelo`** [medido por el usuario, 25-09]: sin aviso, GLM le
  corrigió que «no hay cambio de modelo» (`06d2969`).
- **`ultimoQueContesto` y `retirarAvisoSinContestar`** [visto en un hilo del
  usuario, 25-09]: GLM 5.3 → flash, muerto sin contestar → GLM 5.3, y la nota le
  atribuía a flash respuestas que no escribió (`9b27677`).
- **El silencio de NVIDIA y `SILENCIO_TECHO`**: [medido, 24-09, proxy] no manda
  los argumentos de una herramienta según se escriben; los guarda y los manda
  enteros al final (116,9 s callado y 15.984 caracteres de golpe). `SILENCIO_MAX`
  estaba en 180 s y cortaba a Nemotron, que tardó 197,7 s en 8.192 tokens
  (`4a46e84`). El 25-12 (`d14d4d2`, `9a541ef`), medido directo desde Windows con
  `proxy-medida.mjs` (4 peticiones hasta 43,7 s / 3.754 tokens, sin latidos `:`,
  `mayorHueco = 11,5 s`), se separó `CABECERA_MAX` (300 s) de `silencioMax` y se
  acotó este último a `SILENCIO_TECHO` (600 s) con `ESCUADRON_SILENCIO_MAX`.
- **`MAX_TOKENS = 32_768` y `plan` agrupado** [medido, 24-12, NVIDIA
  `nemotron-3.5-super-vl-120b-a12b`]: los modelos que razonan comparten
  `max_tokens` entre `reasoning_content` y `tool_calls`; en `firma`, con 8.192
  se cortaba a los 96,6 s y con 32.768 aplicó `plan` + 5 `editar_archivo` en
  paralelo sin cortarse. En `turnos`, agrupar `plan` bajó llamadas sueltas de
  4/10 a 0/19 y tokens de 94.741 a 64.151 (−32 %).
- **`CORTADAS_SEGUIDAS_MAX` y `VACIAS_SEGUIDAS_MAX`**: [medido, 25-09 en
  `CLAUDE.md`; commit del 24-09] Nemotron se cortó 19 veces seguidas con el CSS
  de una landing, 26 min de los 35 que duró la corrida hasta agotar los 24 pasos;
  en los 10 pasos cuyo razonamiento se vio, decía que lo haría por partes
  (`3b9fcc2`, que explica también por qué 4 y no 2). Tras 4 respuestas vacías
  seguidas también se para el turno (`VACIAS_SEGUIDAS_MAX`, `1f5899e`).
- **El razonamiento no parte la respuesta** [medido por el usuario, 17-09]:
  pintado en el acto, un "." partía "Hola." en `H` / `(piensa) .` / `ola.`
  (`d5e7a91`, `pensadoTarde` en `cli.ts`).
- **La nota de un corte de otro modelo** [medido con GLM 5.3, 27-09]: con «El
  turno anterior no era tuyo», dijo que su propio «uno» lo escribió otro modelo
  (`57ceccd`).
- **`tocados` por turno** [medido, prueba en rojo, 22-09]: como `Caja` vive toda
  la sesión, sin vaciar `tocados` al empezar cada turno, cortar el segundo
  mensaje listaba los archivos del primero.
- **La `zona` al editar** [medido, 12-11, `edicion`, N=5]: sin devolver las
  líneas modificadas con sus números (`ESCUADRON_SIN_ZONA=1`), el modelo releía
  justo tras editar en 5 de 5 corridas frente a 0 de 5 con zona (ahorro de pasos
  sin demostrar).
- **Prefijo inmutable para KV-Cache (Pilar 1)** (`3664fd2`, 25-12): antes
  `sistemaDelTurno` rehacía `mensajes[0]` en cada turno con `this.mapa`,
  `soloPlan`, `maxPasos` y `carpetasPermitidas`, invalidando el caché en turnos
  2+. Ahora `mensajes[0]` queda congelado al abrir o cambiar de modelo; el estado
  dinámico y el delta del mapa van en el bloque `{ de: "bucle" }` del turno
  (detrás de `cambio` para `retirarAvisoSinContestar`) y `soloPlan`/`maxPasos`
  se inyectan en caliente en `vistaParaElModelo` al compactar.
- **`plan` no cuenta como trabajo** [medido por el usuario, 25-09]: 4 empujones,
  la misma pregunta (`b9bbea3`).
- **El cierre con texto tras trabajar** [medido, 25-09]: tras escribir
  `index.html`, «Listo…» sin `terminar` costaba una petición solo para llamarlo
  (`ed8146e`, hilo `20260925-045557-18a8`). El 10-11 (revisión con modelo de
  mentira) se añadieron `ultimaFallida`, `SOBRE_SI_MISMO`, `frenoTrasUnFallo` y
  `avisoAlCerrar`; el 25-12 (`fe95417`), `clasificarVerificacion`/`esSoloSintaxis`
  contra `node -c` y `py_compile`.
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
  [SUPUESTO] Uno de pago sin créditos no da 404, así que `puedeUsar` no lo veta:
  en esos proveedores conviene fijar `ESCUADRON_MODELOS`.
- **NVIDIA gratis en PowerShell** (desde `escuadron-v2`): `OPENAI_API_KEY` =
  `NVIDIA_API_KEY_MUSE` de `..\escuadron\.env`,
  `OPENAI_BASE_URL='https://integrate.api.nvidia.com/v1'`,
  `ESCUADRON_MODELO='nvidia/nemotron-3.5-super-vl-120b-a12b'`. Lo puesto en el
  entorno manda sobre `.env` porque `process.loadEnvFile` no pisa variables
  existentes [medido, 23-09].
- **Estado del 25-09**: desde ese día, NVIDIA tiene `z-ai/glm-5.3` guardado en
  `recuerdo.json`. Es un dato de la máquina, no una regla: puede haber cambiado.
- **Tema Espejo y fondo con imagen** (usuario, 03-11, 15-11 y 16-11): Espejo es
  el tema oscuro con vidrio en las piezas del hilo y desenfoque sobre lo que se
  desplaza [SIN MEDIR en su equipo]. Con imagen propia (`fondo.webp`), el velo
  es negro y no azul noche porque el azul la teñía [visto, 16-11]. En «Encuadre:
  completa», la imagen desenfocada alrededor se dibuja UNA vez en un lienzo
  porque un `filter` de CSS se rehace en cada fotograma; además tiene controles
  de «Oscurecer la imagen» y «Oscurecer al conversar» (`alConversar`). Los
  nombres personalizados de carpetas van en `nombres` de `recuerdo.json` con
  `TOPE_NOMBRES` (a los 64 KB el archivo entero deja de leerse).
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

- **Symlink `/node_modules` en Linux** [medido, CI run 30, 27-09]: fuera de
  Windows `node_modules` en la copia es un symlink, que para git es un archivo
  y el `node_modules/` del `.gitignore` (con barra) no lo ignora: `git add -A`
  lo commiteaba y la copia no se podía quitar. Por eso `excluirDeLasCopias`
  añade `/node_modules` (sin barra) a `.git/info/exclude`.
- **`.borrador/` y permisos negados en Claude Code** [medido, 27-09, dos tareas]:
  las órdenes negadas no eran por `cd` ni `echo` (Claude Code los da por solo
  lectura), sino por escribir fuera de la copia (`> /tmp/…`, `> ../…`), leer
  con `<` tras un `cd` o con variable, y `git config` (también para leer). Antes
  de tocar `PERMITIDAS`/`PROHIBIDAS`, revisar `permission_denials` del flujo.
- **Push o `fetch` durante una corrida** [medido, 28-09]: un push a mitad movió
  `origin/master` y una tarea bien hecha salió «NO PASA: cambio otra rama o un
  remoto, fuera de la del piloto».
- **La sesión de `claude` en `~\.claude` y MSIX** [VERIFICADO, 27-09]: `claude`
  no está en el PATH del equipo; la app es un paquete MSIX con `AppData`
  virtualizado: desde dentro de la app se ve en
  `%APPDATA%\Claude\claude-code\<versión>\`, pero desde la terminal del usuario
  esa ruta no existe y la real es
  `%LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\Roaming\Claude\claude-code\`.
  El usuario hace `auth login` desde su terminal (`loggedIn: false` por defecto)
  y la sesión queda en `~\.claude`, que no se virtualiza.
- **Fusión manual por el usuario** (usuario, 27-09): el modo automático de
  permisos bloquea `git merge` a Claude (`Modify Shared Resources`). Claude le
  pasa las órdenes una por bloque (`cd C:\Users\samuel\escuadron-v2`,
  `git merge --no-ff <rama> -m "…"`, `git branch -d <rama>`) y comprueba luego
  con `git log`.
- **Entorno heredado de la app de Claude** [medido, 26-09]: lanzado desde una
  sesión de la app de escritorio trae ~25 variables (`ANTHROPIC_BASE_URL` a su
  proxy, `CLAUDE_CODE_SESSION_ID`…); además `settings.json` del usuario tenía
  `"model": "sonnet"` y `"effortLevel": "low"`, por eso modelo y esfuerzo van
  siempre explícitos en la orden.
- **`GIT_CONFIG_*` en grupo** [medido, 27-09]: antes el filtro de claves se
  llevaba solo `GIT_CONFIG_KEY_0` (lleva KEY en el nombre), y TODO git fallaba
  con «missing config key GIT_CONFIG_KEY_0»: así salió roja la batería de la
  primera corrida del piloto (6 pruebas, todas las que lanzan git).
- **El freno de uso**: la sonda costó ~0,21 USD estimados, casi todo los
  ~26.000 tokens del arranque de la sesión. La tarea de 28 puntos en `max` fue
  `podar`, 33 min de Claude. El 27-09 el plan Pro iba al 83 % de la semana. Con
  el tope al 80 %, una tarea en `xhigh` acaba entera si empieza por debajo del
  ~62 % de la ventana de 5 h, y una en `max`, del ~50 % [medido, 27 y 28-09].
- **Lanzarlo como tarea de fondo del Bash** [medido, 28-09]: dos corridas de 48
  y 23 min, enteras (`run_in_background` o `Start-Process -PassThru`). Si muere
  a mitad, su candado de proceso muerto se ignora (`piloto.test.ts`), pero la
  copia y su rama quedan en su carpeta de datos.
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
- **Sobreajuste y `motivo`** [medido, prueba en rojo, 31-10]: una mejora medida
  solo en su tarea puede ser memorizar (`prohibidasDe` y tareas de control);
  tampoco se le enseña el `motivo` de intentos anteriores porque filtraba los
  aciertos y medianas del juez (`memoria`).
- **`LOCALAPPDATA` virtualizado** [medido, 31-10]: lanzado desde una sesión de
  la app de Claude, `%LOCALAPPDATA%` apunta al paquete MSIX virtualizado (ya le
  pasó a un hilo); por eso `afinar.js` se corre desde una PowerShell propia.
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
  "no cuenta las saltadas" venía de mirar solo la primera línea («Other: 2 skips»
  sale debajo de «Test Results: 326 passes · 326 total»).
- **Node 24 vs 22.13 en CI** [medido, CI #1, 14-09]: Node 24 añade
  `"Use --allow-child-process to manage permissions"` y 22.13 no, por lo que una
  prueba que comparaba la frase fallaba con la caja cortando bien; `registerHooks`
  (v22.15.0) tumbó las 15 pruebas de la CLI en Node 22.13 (por eso
  `pruebas/desde-fuente.mjs` cae a `pruebas/desde-fuente-hilo.mjs`).
- **Lo que solo pasa fuera de Windows**: se vio en rojo en el CI subiendo la
  prueba sin el arreglo (`c523370` → `746fdc9`), o con una rama de usar y tirar
  con solo el archivo viejo encima (`bf05206`).
- **Los rojos por plazo y `GIT_LENTO`** [medido, 23-09 y 15-11]: con la app y
  una demo abiertas salieron 3 rojos —la CLI sin arrancar en 25 s, `tareas`
  pasado de 5 s y `expected 3147 to be less than 2000` en `lectura.test.ts`— y
  las tres suites pasaron solas. Con un `git` delante del PATH que espera 0,7 s
  (`sleep "$GIT_LENTO"; exec /usr/bin/git "$@"`), las pruebas de deshacer
  gastaban hasta 24 s de 30 [medido, 15-11]: se evita usando `RedEnMemoria` y
  `repoDePlantilla`, no subiendo plazos.
- **El aborto nativo `3221226505`**: [medido, 22-09] salió en `modelo.test.ts` 2
  de 6 veces con 535 y 501 MB libres (hubo una verde con 409), y la suite sola
  pasa. [medido, 24-09] 1 de 6 baterías: sola, 37/37 (entonces la suite tenía
  40); repetida, 16/16. Por la noche, 0 de 3. [medido, 25-09] 0 de 6 baterías;
  por la tarde, 2 en `servidor.test.ts`: uno corriendo `selector` y `servidor`
  juntos (sola, 28/28), y otro al agente de la fase 4 con `servidor` sola y unos
  723 MB libres, según su informe (repetida, 30/30). Las baterías de después,
  sin ninguno. Por la noche, 1 de 7 baterías, otra vez en `servidor.test.ts`,
  con 512 MB libres (sola, 30/30; repetida, verde); las 3 de la sesión de las
  22:28, sin ninguno, con 336 a 651 MB libres. [medido, 31-10] También le pasó a
  `medir.js`, sin salida ni traza, en 1 de 22 corridas.
- **Las pruebas leen el fuente en vivo** [medido, 23-09]: una edición a medias
  de `bucle.ts` (la llamada ya cambiada, la función aún sin escribir) tumbó dos
  pruebas de la CLI con `ReferenceError: pistaDe is not defined`.
- **Dependencias desincronizadas tras fusionar** [medido, 31-10]: sin
  `npm.cmd ci`, las pruebas corrían con el `vitest` viejo; ahora
  `pruebas/dependencias.mjs` (pretest/pretodo) se niega si no coincide el lock.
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
- **Git Bash, PATH y `//`** [medido, 24-09 y 01-11]: Git Bash añade `usr\bin`
  al PATH (por eso lo que corre el agente se prueba desde PowerShell);
  `node guion.cjs archivo "// ── Marca"` le llegó al guion como `/ ── Marca`,
  que casó a mitad de línea y dejó dos comentarios de `ventana.ts` con `///` y
  `/`. Además su `/tmp` no coincide con el de `node -e`, y `curl -d` rompe UTF-8
  con tildes (`qu`; usar `--data-binary @archivo`).
- **Git Bash, backticks y caracteres bidi** [medido, 25 a 29-09]: un
  `node -e "…"` con comillas dobles se comió `` `puntos.test.ts` `` de un
  comentario sin error; un heredoc (`<<'EOF'`) en el Bash de Claude convirtió
  `\\n` en `\n` [27-09]; y la herramienta de edición llegó a escribir `\u202e`
  (y U+200E..U+2069) como carácter invisible de dirección en el fuente [medido,
  29-09, `cat -A`].
- **CRLF** [medido, 25-09]: `bucle.ts`, `servidor.ts` y `cli.ts` salían en CRLF;
  `sesion.ts` y `ventana.ts`, en LF. Un `cat >>` que mezcla finales lo arregla
  git al hacer commit, pero el archivo queda raro. Romper buscando `\n` no rompió
  nada en `src/bucle.ts` [medido, 24-09]. Los CR se cuentan con
  `tr -cd '\r' < x | wc -c` (`grep -c $'\r$'` miente). `banco/` va binario en
  `.gitattributes` para que git no cambie CRLF de `tarifas.js`.
- **Sesiones paralelas y `.claude/worktrees/`** [medido, 25-09 y 31-10]: las
  copias de la app de Claude viven en `.claude/worktrees/`; `vitest` solo busca
  en `pruebas/` y el agente ignora `.claude` (`CARPETAS_IGNORADAS`). En una copia
  limpia manual (`git worktree add` + `mklink /J` para `node_modules`), hay que
  hacer `rmdir` del enlace ANTES de `git worktree remove` o se lleva el
  `node_modules` de verdad.
- **Matar el árbol** [medido, 27-09]: en Windows, Node mete a sus hijos en un
  «job» que muere con el padre; cambiando `matarArbol` por un `kill()`, la
  prueba del piloto salía verde. Por eso el nieto va `detached` en Windows
  (`pruebas/piloto-proceso.test.ts`).

## Medir

- **Un proveedor saturado** [medido, 22-09]: Token Harbor tardaba 65-105 s en
  contestar "hola", y una corrida de `lectura` duró 842 s.
- **Marca por corrida (`conMarca`)** [SUPUESTO, 12-11]: sin una marca única al
  principio del sistema en `medir.js`, las corridas de una tanda caían juntas
  con basura del caché del proveedor (4 de 4 alternando); tablas anteriores no
  tienen corridas independientes.
- **Saturación del banco**: con 15/15 el banco solo medía pasos y tokens;
  `firma` solo fallaba sin aviso (10/10 con él) [medido, 31-10]. En Fase 4
  (`637c0fe`, 25-12) se añadieron 4 tareas multi-archivo/multi-turno
  (`explorar-subsis`, `python-ast`, `ts-cruzado`, `cache-multiturno`).
- **El proxy**: así se midió el 24-09 que NVIDIA guarda los argumentos (`4a46e84`),
  y el 25-12 (`proxy-medida.mjs`) que en directo desde Windows no inyecta `:`.
- **El registro de una sesión anterior**: en `~/.claude/projects/<proyecto>/<sesión>.jsonl`
  y `%TEMP%\claude\<proyecto>\<sesión>\`; así se supo el 24-09 que nadie paró
  la app a las 19:19:50.
- **«Cierra» y métricas de caché**: el cierre con texto tras trabajar cuenta
  desde el 25-09. En Paso 0 de Fase 4 (`397ddd9`, 25-12) se corrigieron 3 sesgos:
  `Contador.anadir` preserva `cacheados: 0`, `cierres` incluye eventos `charla`
  (para turnos `soloPlan`), y `%cache` (global y turnos 2+) divide sobre `conCache`.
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

## Encargos

- **Alcance de «sin gastar API»** [25-09]: «al retomar» es la verificación del
  principio, no la sesión entera; un «sin gastar API» vale para lo que lo dijo.
  Por leerlo para toda la sesión, la prueba corta con el modelo de verdad de
  `b9ff10f` no se hizo.
