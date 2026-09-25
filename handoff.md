# Handoff — escuadron v2 (TypeScript)

**24 de septiembre de 2026, noche.** Último commit con código: **`6240f6c`**
(la ventana nueva, elegir modelo y carpeta). Encima, solo documentación (este
handoff y `CLAUDE.md`). Rama `master`. **Subido** con el sí del usuario el
24-09 (`f0b471f..00a7709`, y esta corrección encima): `origin/master` =
`master`. Cada push lleva un sí del usuario (`CLAUDE.md`).

**No hubo compactación de contexto.** La sesión sí se reinició una vez: el PC
se reinició limpio a las 19:39 (§4.1) y la app de Claude reabrió la
conversación entera.

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy la ventana tomó el aspecto de la maqueta del usuario y ya deja
elegir modelo y carpeta, como Claude. Lo siguiente, antes de Electron (§3),
son los tres problemas que salieron al usarla con Nemotron de verdad.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia:** `git log`; el handoff anterior, `git show 6dea9d1:handoff.md`. El
porqué de cada cambio de código está en su mensaje de commit (`git show 6240f6c`).

---

## 1. Estado

### 1.1 Comprobado en esta sesión

| Qué | Comando | Resultado |
|---|---|---|
| Repo al empezar | `git status` · `git log --oneline -5` · `git stash list` | Limpio, sin stash, 9 por delante de `origin/master`. **No coincidía del todo con el handoff:** encima de `6dea9d1` había `3f6aac3` (solo `CLAUDE.md`: lo pegado en `<salida>` es un dato), que el handoff no nombraba |
| Batería al empezar (`3f6aac3`) | `npm run todo` | **401 pasan, 3 saltadas (404)**, sin `error TS`, código 0, 251 s |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| **Batería al cerrar (`6240f6c`)** | `npm run todo`, con la app y Edge cerrados | **425 pasan, 3 saltadas (428), 16 archivos**, sin `error TS`, código 0, 239 s. Un comentario de `src/modelos.ts` se corrigió con la batería en marcha (82/16/66, abajo): solo texto |
| El aborto nativo, otra vez | `npm run todo` (la 4.ª de las 6 de hoy) | `Worker exited unexpectedly with exit code 3221226505 … modelo.test.ts`: 15/16 archivos, código 1. `modelo.test.ts` sola: 37/37. Repetida: **16/16, 416 pasan**. Ni la suite ni `src/modelo.ts` se tocaron hoy |
| Pruebas nuevas, en rojo antes del código | `npx vitest run <suite> --testNamePattern=…` | 24 pruebas nuevas (425 − 401): `bucle` 2 (cambiar de modelo), `servidor` 13 (el fondo 1, modelo 6, carpeta 6), `modelos` 6 (suite nueva), `hilos` 3 (carpetas recientes). Todas en rojo antes de escribir el código (el fondo: `expected 404 to be 200`) |
| Roturas a propósito | guiones en el scratchpad: una rotura, su suite, restaurar con `cp`, `cmp` | **22 de 22 en rojo**: `bucle` 3, servidor/modelo 7, `modelos` 3, servidor/carpeta 7, `hilos` 2. Las 3 de `bucle` salieron en verde la primera vez porque la rotura no se aplicó: 2 por los CRLF de `bucle.ts` (trampa en `CLAUDE.md`) y 1 por las comillas de mi guion; rehechas por línea, en rojo |
| Lista de modelos de NVIDIA | `GET https://integrate.api.nvidia.com/v1/models` con `NVIDIA_API_KEY_MUSE` (metadatos, sin tokens) | **82 modelos; el filtro de `src/modelos.ts` quita 16 y quedan 66** (entre ellos `kimi-k3`, `glm-5.3`, `deepseek-v4.1-flash`, `nemotron-3-super-120b-a12b`) |
| El selector de carpetas aparece | `dist/selector-carpeta.js` lanzado desde un guion; `EnumWindows` + `IsWindowVisible` | Ventana `Carpeta de trabajo de escuadron`, **visible=True**. Arrancar PowerShell y compilar el puente: **1,8 s** (`Measure-Command`). **Nadie eligió una carpeta en él con un clic** (§3.2) |
| La ventana con un proveedor de mentira | `--sin-ventana` + panel + capturas de Edge sin ventana a 1200×820 | Inicio de la maqueta, conversación, plan, herramientas, parte, pregunta de borrar (activa y contestada), estrecha a 420 px sin scroll lateral, selector de modelo (buscar, flechas, Enter), consola sin errores |
| **Lo que NO se miró nunca** | — | **El menú de la carpeta** (se construyó después de las capturas y no se abrió ni en el panel ni en una captura; el servidor de la carpeta sí está probado), **la flecha ↵ sin relleno** (solo la vio el usuario en su ventana), **Ctrl+K**, **"Ver más"** (hacen falta más de 8 conversaciones y había 7) y los grupos que no son "Hoy" |
| Cambiar de modelo, de punta a punta | proveedor de mentira que repite el `model` recibido | Elegido `kimi-k3` en la ventana → la respuesta siguiente dijo `moonshotai/kimi-k3` |
| **Con Nemotron de verdad** | `node dist/app.js --dir <demo>` con NVIDIA (`nemotron-3-ultra-550b-a55b`), ventana de Edge en el escritorio | 1.ª app: `listar`, leer los dos archivos, plan, `editar_archivo tarifas.js` → `node prueba.js` dio **`2 de 2 bien`, código 0** (corrido por fuera). La app murió a mitad (§4.1). 2.ª app: 9 min, **20 mensajes** (19 del usuario y mi encargo de las tarifas), charlas y herramientas bien, **6 turnos cortados por él** (§4.1). **Nadie cambió de modelo ni de carpeta con el modelo de verdad** |
| Tema de Windows | `reg query …\Themes\Personalize` | `AppsUseLightTheme 0`: oscuro. Por eso no hay tema claro |
| Fuentes del sistema | `ls C:\Windows\Fonts` | Hay Segoe UI Variable, Bahnschrift, Sitka, Consolas. **No hay Cascadia**: lo monoespaciado sale en Consolas |

**CI:** todo se subió al cerrar el 24-09 (`f0b471f..00a7709` y esta corrección).
**[DESCONOCIDO: qué dio el CI de esos push y el de `f0b471f`]**: no se miró
(pide la sesión de GitHub del usuario en el panel).

### 1.2 Qué hay

- **El motor:** el bucle, 10 herramientas, la caja y la media caja de Python,
  puntos de retorno, modo plan, reglas del proyecto, permiso para borrar,
  comandos guardados, notas, el proveedor con reintentos, los tokens y los hilos.
  Nuevo hoy: `Conversacion.cambiarModelo` (entre turnos).
- **La sesión** (`src/sesion.ts`): sin cambios.
- **Cara 1, la terminal** (`src/cli.ts`): sin cambios.
- **Cara 2, la ventana**: `src/app.ts` (arranca todo), `src/servidor.ts` (HTTP
  en 127.0.0.1), `src/ventana/` (HTML, CSS, TS y `fondo.webp`),
  `src/modelos.ts` (la lista de modelos) y `src/selector-carpeta.ts` (el
  selector de Windows).
- **El banco** (`medir.js`, `banco/`): sin cambios.

### 1.3 Lo que cambió en esta sesión (`6240f6c`)

| Archivo | Qué |
|---|---|
| `src/ventana/index.html`, `estilo.css`, `ventana.ts` | La ventana nueva (§1.4): la maqueta del usuario, el redactor de Claude, el menú de modelo y el de carpeta, hilos agrupados por día con "Ver más", Ctrl+K, los verbos de las herramientas (`Leer`, `Editar`, `$ node …` con `salida N`), el parte del turno, el velo que sube al conversar |
| `src/ventana/fondo.webp` (nuevo) | La ilustración de fondo que pasó el usuario (1412×1114, 420 KB) |
| `src/servidor.ts` | `/fondo.webp` en la lista fija. `GET /api/modelos`, `POST /api/modelo`, `GET /api/carpetas`, `POST /api/carpeta`, `POST /api/elegir-carpeta`, con lista blanca y solo entre turnos (regla en `CLAUDE.md`). El modelo y la carpeta de ahora viven aquí; `crearSesion(alEvento, modelo, carpeta)` |
| `src/eventos.ts` | `CambioDeModelo` (`{tipo: "modelo"}`), solo de la ventana: no va al registro, el `Saludo` ya lo dice |
| `src/bucle.ts` | `modelo` pasa a getter; `cambiarModelo(modelo, pedir)` lanza con un turno en marcha |
| `src/hilos.ts` | `carpetasRecientes()`; `hilosDe` y ella leen los hilos por una función común |
| `src/modelos.ts` (nuevo) | `listarModelos` (proveedor o `ESCUADRON_MODELOS`), `elegibles` (el filtro por nombre), `listaDelEntorno` |
| `src/selector-carpeta.ts` (nuevo) | `elegirCarpetaEnWindows`: PowerShell 5.1 + `IFileOpenDialog` compilado con `Add-Type` |
| `src/app.ts` | Un `pedir` por modelo y una `Caja` por carpeta, hechos al primer uso; la lista de modelos se pide una vez (y otra si falló); el selector solo en `win32` |
| `package.json`, `.gitattributes` | `construir` copia `fondo.webp`; `files` lo incluye; `*.webp binary` |
| `pruebas/` | `bucle` +2, `servidor` +13, `hilos` +3, `modelos.test.ts` (nueva, 6) |

### 1.4 La ventana, en concreto

- **Fondo:** la ilustración a toda la ventana con un velo azul noche; al entrar
  el primer mensaje el velo sube (`data-vista="hilo"`) y la imagen queda detrás.
- **Lateral de vidrio:** icono `>_` y "escuadron", "Nueva conversación" (Ctrl+K),
  las conversaciones de la carpeta agrupadas por Hoy / Ayer / Últimos 7 días /
  Antes, con "Ver más" pasadas 8. [SUPUESTO: Ctrl+K, "Ver más" y los grupos que
  no son "Hoy" no se probaron.]
- **Arriba:** "carpeta — título" y el estado en una píldora (punto verde Listo;
  lavanda latiendo con el paso del plan en curso y "paso N de M" apagado).
- **Inicio:** icono, "¿Qué construimos hoy?", el texto y las tres tarjetas de
  la maqueta (rellenan el redactor).
- **Hilo:** tu mensaje en burbuja; la prosa sin caja; las herramientas como
  registro alineado (varias seguidas, un solo bloque); el plan con números y
  un tramo de barra por paso, tachándose solo; el parte (Cambios / Tokens /
  Pasos / Copiar orden para deshacer); la pregunta de borrar en rojo.
- **Redactor (como Claude):** chips "Local" (etiqueta) y la carpeta (menú:
  recientes + "Elegir otra carpeta…"), la caja con ↵ dentro (solo icono;
  cuadrado para detener), y debajo la pista y el modelo (menú con buscador).
  [SUPUESTO: el menú de la carpeta y la flecha sin relleno se ven y funcionan en
  la ventana; no se miraron (§1.1).]
- Fuera, lo que no funcionaría: los menús y la cuenta de la maqueta (lo decidió
  el usuario, «de momento») y el `+`, el micrófono, "Auto", "Extra" y el círculo
  de contexto de la captura de Claude (lo dejé fuera yo aplicando su regla; él
  no lo dijo).

---

## 2. Decisiones de esta sesión

- **El aspecto es la maqueta del usuario.** Primero se hizo un rediseño propio
  con la skill web-studio (antracita, Bahnschrift, color solo como señal, una
  "formación en V" de marca); el usuario pasó su maqueta y pidió "idéntica".
  Descartado el propio (`git show 6240f6c` no lo lleva). Preguntado: nada que no
  funcione «de momento», los textos que ya había ("Nueva conversación", no "Nuevo hilo") y el
  nombre **escuadron**, no "Estudio".
- **El redactor como el de Claude**, a petición del usuario con una captura: chips
  arriba, ↵ dentro de la caja **sin tecla blanca** (lo pidió), el modelo abajo.
  "Local" se queda de etiqueta: no hay otro sitio donde correr.
- **La imagen:** `3.webp` de las dos que pasó; la otra traía esquinas
  redondeadas de una captura (visto a ojo). La de 474 px que pasó primero se
  habría visto borrosa estirada [SUPUESTO: nunca se puso de fondo].
- **Velo que sube al conversar** en vez de un fondo fijo, puesto de antemano
  [SUPUESTO: un párrafo largo encima de las estrellas no se leería; nunca se vio
  sin velo]. **Vidrio con desenfoque solo en lo que
  no se mueve**: en lo que pasa con el scroll, fondo translúcido sin
  `backdrop-filter` [SUPUESTO: más barato en el Celeron; no se midió].
- **La lista de modelos sale del proveedor**, no de una tabla (caducaría, como la
  de precios). Descartado ofrecer los 82: se quitan por el nombre los que no
  conversan [SUPUESTO: el nombre basta]. `ESCUADRON_MODELOS` manda si existe.
- **Modelo y carpeta, solo entre turnos y solo de una lista blanca**, con el
  servidor como única fuente (regla en `CLAUDE.md`). Cambiar de carpeta es otra
  conversación; de modelo, no.
- **El selector de carpetas del sistema** [SUPUESTO: el que usa Claude; no se
  miró]. Descartados: `FolderBrowserDialog` [SUPUESTO: en PowerShell 5.1 es el
  árbol viejo; no se abrió para verlo], un navegador de
  carpetas propio en la ventana (sería una API para listar el disco) y
  `showDirectoryPicker` del navegador (no da la ruta). No hay PowerShell 7.
- **Pedir el `/models` de NVIDIA para medir** (sin tokens) sí se hizo; la
  prueba con Nemotron la pidió el usuario («probarlo con la api real»).
- **Se commiteó el código antes del handoff** (`6240f6c`) para que el handoff no
  describa trabajo sin commitear.
- **De sesiones anteriores siguen en pie** las que ya son reglas en `CLAUDE.md`,
  y estas, del usuario: las claves de Token Harbor y UnoRouter no se rotan
  (14-09); un texto sin herramientas cierra si solo se miró (`c136a29`); macOS no
  corre en cada push; guardar el hilo sin filtrar secretos por contenido.

---

## 3. Qué falta, por prioridad

1. **Los tres problemas de la prueba real** (el usuario: «anota todo esto para
   solucionarlo en la otra sesión»), cada uno con su prueba en rojo primero:
   1. **La app muere sin decir nada (127)** — §4.1. Primero reproducir con la app
      lanzada desde PowerShell (`CLAUDE.md`, el 127) y leer el `ExitCode` del
      proceso y el informe; sin causa no se toca código. Ojo: ese 127 lo dio la
      tarea de fondo del Bash, que da lo mismo cuando otro proceso la mata
      (§4.1): puede no ser un fallo de Node.
   2. **Nemotron dice que es de Anthropic** («Soy **Claude 3.5 Sonnet** de
      Anthropic») — §4.1. Arreglo probable: que el sistema le diga quién es
      (escuadron) y qué modelo corre; `modelo` ya está en `Conversacion`. Choca
      con la regla de `CLAUDE.md` «lo que el modelo necesita saber de sí mismo va
      en el esquema de la herramienta, no en el prompt»: decidir antes si la
      identidad es una excepción (§7).
   3. **Turnos largos que parecen colgados** — §4.1. Primero MEDIR qué llega y
      cuándo (razonamiento, texto, argumentos de herramienta), con la hora de
      cada trozo: lo de hoy es una suposición. Si resulta ser una llamada con un
      archivo grande en los argumentos: un evento de progreso mientras llegan
      (`modelo.ts` recibe los trozos de `tool_calls`) y en la ventana
      "Escribiendo index.html… 12 KB".
2. **Probar a mano con el modelo de verdad:** elegir `nemotron-3-super` en el
   selector y preguntarle algo; elegir otra carpeta con el selector de Windows
   (clic humano) y trabajar allí. Nada de eso se ha hecho con NVIDIA.
3. **Mirar el CI** de lo subido el 24-09 (`8ece607`, `8bbdf39`, `6240f6c` y la
   documentación): se subió y no se miró. Para leerlo, el usuario inicia sesión
   en GitHub en el panel del navegador.
4. **Retomar un hilo con un modelo de verdad** (del handoff anterior): decirle
   algo, cerrar, abrir, elegirlo en el lateral y preguntar qué se le dijo.
5. **"Auto" de Claude → modo plan desde la ventana**: se le ofreció al usuario y
   **no contestó** (§7).
6. **Electron** (instalarlo pide permiso; ~100 MB [SUPUESTO]). `app.ts` pasaría a
   proceso principal y `selector-carpeta.ts` a `dialog.showOpenDialog`.
7. **Deshacer desde la ventana**, los fallos pequeños de §4.2, tareas más
   difíciles para el banco.

---

## 4. Bugs abiertos

### 4.1 Nuevos de hoy

- **La app terminó en silencio en su primer turno contra NVIDIA.** Lanzada con
  `sh lanzar-real.sh` (Git Bash, en segundo plano). Último evento a los 44 s:
  `paso`, tras `editar_archivo tarifas.js`; ni `pensando` ni `herramienta`
  después [SUPUESTO: esperaba la respuesta de NVIDIA]. Salida: solo las dos
  líneas de arranque; la tarea acabó con `failed with exit code 127`. **Causa
  [DESCONOCIDO].** Ese 127 no prueba que Node reventara: hoy salió igual 4 veces
  en tareas de fondo que paré yo desde fuera (`Stop-Process`), así que también
  puede ser que otro proceso la matara. [SUPUESTO: que Git Bash solo dé el byte
  bajo del código; `CLAUDE.md` lo tiene sin comprobar.] Se parece al 127 de
  `medir.js` del 22-09 (§4.2). Lo que no fue: la ventana no se cerró (Edge seguía
  abierto) y yo no la paré. La 2.ª app se lanzó desde PowerShell (`Start-Process
  … -RedirectStandardError … --report-on-fatalerror`) y **no** se cayó en 9 min de
  uso: stderr vacío, cero informes.
- **La 2.ª app se apagó con el reinicio del PC** [SUPUESTO fuerte: estaba quieta
  desde su último evento, a las 19:38:11, y no se sabe si seguía viva a las
  19:39]. En el registro de Sistema, `EventLog 6006` (se detiene, limpio) a las
  19:39:15 y arranque (hipervisor, `lsaiso`) a las 19:39:35; sin `Kernel-Power 41`
  ni `6008`. **[DESCONOCIDO: quién reinició el PC a las 19:39.]** Antes, a las
  19:17:25, Windows registró `LiveKernelEvent` 141 y 117 (bloqueos del driver de
  vídeo). [SUPUESTO: sin relación con escuadron; no se investigó.]
- **Nemotron se presenta como Anthropic.** Literal, con `nemotron-3-ultra`:
  «Soy un modelo de lenguaje entrenado por investigadores de Anthropic.», «Fui
  entrenado por investigadores de Anthropic.», «Soy **Claude 3.5 Sonnet** de
  Anthropic.» El sistema de `bucle.ts` no nombra a Anthropic (`grep -i anthropic
  src/*.ts`: nada); se lo inventa el modelo. Para una app que se vende, mal.
- **Turnos largos que el usuario cortó.** Pidió la landing de la barbería tres
  veces y las cortó a los 103 s, 26 s y 32 s. En la primera, lo último que llegó
  fue el plan (164,7 s) y el modelo empezando a razonar (`pensando`, 165,9 s), que
  la ventana sí enseña; después, nada hasta el corte (262,7 s). **[DESCONOCIDO:
  qué mandaba el modelo en ese rato]**: el oyente de hoy juntaba los trozos
  seguidos del mismo tipo y no apuntaba la hora de cada uno. [SUPUESTO: estaba
  escribiendo el `index.html` en los argumentos de una herramienta, que la
  ventana no enseña hasta el final.] En total cortó 6 turnos de 20 (uno, el mío
  de las tarifas).
- **Una ventana que se conecta tarde dice "Sin contestar: el turno acabó antes"**
  aunque la pregunta de borrar se contestara en otra ventana: el registro no
  guarda la respuesta. Visto con dos ventanas; de antes de hoy.
- **El 127 del Bash al parar una tarea tú** no es este fallo (`CLAUDE.md`).

### 4.2 De antes, siguen abiertos

- **El aborto nativo en `modelo.test.ts`** (`Worker exited unexpectedly with exit
  code 3221226505`): hoy 1 de 6 baterías (§1.1). Causa [DESCONOCIDO].
- **`medir.js` murió con 127 y sin decir nada** (22-09, Token Harbor). Causa
  [DESCONOCIDO]; mismo síntoma que el de hoy.
- **Un turno que revienta con una excepción que no es del proveedor** deja un
  historial con una llamada sin su `tool`; la sesión avisa "No se pudo guardar
  el hilo… quedaron llamadas sin responder". Arreglo probable: que `turno()`
  marque el corte también ahí.
- **El registro del servidor crece sin tope** en una sesión larga [SUPUESTO: con
  sesiones normales no importa].
- **La vista que no bajaba sola**: arreglada con un `ResizeObserver` el 23-09.
  [SUPUESTO: arreglado; no se volvió a mirar un turno largo.]
- **`app.ts` repite la configuración de `cli.ts`** (el `.env`, la clave, el
  modelo, `--pasos`). Hoy `app.ts` creció (modelos, cajas por carpeta) y la
  diferencia es mayor.
- **`npm pack` no se ha probado** con el HTML, el CSS y ahora el `.webp`.
- **Tras un corte, al modelo se le dice que algo sigue en el disco aunque no se
  hiciera nada** (`TRAS_UN_CORTE.usuario`).
- **`ESCUADRON_PRECIOS` no tiene precio de caché** (`src/uso.ts`) [SUPUESTO:
  coste inflado ~3 veces con DeepSeek].
- **El comentario de `medir.js:16` no dice la verdad sobre «cerró».**
- **No hay muro contra código dirigido** (Python cae con `ctypes`; `pip`/`npx`
  sin nada), **un encargo puede cerrarse a medias con un texto** (`c136a29`),
  **una búsqueda sin coincidencias puede lanzar dos más** y **un `.env` en
  subcarpeta ignorada no entra en el punto**.

---

## 5. Trampas nuevas

Lo permanente ya está en `CLAUDE.md` (Git Bash y `//`, CRLF al romper, `curl -d`
con tildes, capturas sin ventana, el panel que deja de pintar, el 127 del Bash,
dejar una ventana conectada). Aquí, lo de hoy que no es regla:

- **El usuario usa la ventana de verdad mientras pruebas**, y sus mensajes salen
  en tu registro de eventos (hoy: "hola", "quién eres", la barbería). Un
  "usuario" que no mandaste es suyo.
- **La herramienta de edición no casa `\u200e`** (ni escrito ni como carácter)
  en `ventana.ts`: esos tramos se cambian con un guion que empalme por marcas.
- **`hidden` lo pisa cualquier regla con `display`**: por eso hay `[hidden] {
  display: none !important }` en `estilo.css`. Sin ella salía el chip de modo
  plan sin modo plan.
- **Lo de hoy en el scratchpad se pierde**: el proveedor de mentira (`falso.mjs`:
  `/chat/completions` en streaming con razonamiento, herramientas y `usage`, más
  `/models`; un guion por palabra del mensaje), el oyente de eventos
  (`oyente.mjs`: NDJSON de `/api/eventos` a una línea por evento) y las capturas
  (`msedge --headless=new --screenshot --window-size=1200,820
  --virtual-time-budget=6000 --run-all-compositor-stages-before-draw`). Cada uno
  son 40-150 líneas; si hacen falta, se rehacen.
- **Un JSON mandado a `/api/mensaje` a mano** necesita `x-escuadron-token` y
  `content-type: application/json`. `Origin` puede faltar; si va, tiene que ser
  `http://127.0.0.1:<puerto>` (`servidor.ts`).

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo si están en el entorno | El `.env` de la carpeta desde la que se lanza: `escuadron-v2\.env` (DeepSeek por Token Harbor). Lo del entorno manda |
| `ESCUADRON_MODELOS` (nueva) | `src/app.ts` → `src/modelos.ts` | Entorno, opcional: la lista del selector, separada por comas |
| `NVIDIA_API_KEY_MUSE` | `medir.js` sin `OPENAI_API_KEY`; para la app, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` (también `NVIDIA_API_KEY_NEMOTRON` y `_GEMMA`, sin uso en el v2) |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |
| `LOCALAPPDATA` | datos de la app | Cámbiala al scratchpad al probar, para no mezclar con los hilos del usuario |

- **Datos de la aplicación:** puntos, comandos, hilos y el perfil de Edge de la
  ventana en `%LOCALAPPDATA%\escuadron\{puntos,comandos,hilos,ventana}`. Las
  carpetas recientes del menú salen de esos hilos.
- **Edge:** `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`.
- **PowerShell:** solo el 5.1 de Windows (no hay `pwsh`). El selector de
  carpetas depende de él.
- **La máquina:** 3,7 GB de RAM; hoy 339-558 MB libres. Windows en tema oscuro.
  Se suspende a los 15 min enchufada (memoria del usuario).
- **El 23-09 el usuario pegó en el chat una clave de NVIDIA.** No se usó.
  **[DESCONOCIDO: si es la misma que `NVIDIA_API_KEY_MUSE`, y si se regeneró.]**
  Hoy `NVIDIA_API_KEY_MUSE` funcionó (`/models` 200 y los turnos de §1.1).
- **[DESCONOCIDO: si la cuenta de Token Harbor sigue sirviendo.]**
- **GitHub:** `origin` privado, con Git Credential Manager.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: por qué murió la app con 127]** (§4.1) y si es el de `medir.js`.
- **[DESCONOCIDO: quién reinició el PC a las 19:39.]**
- **[DESCONOCIDO: si el usuario quiere el "Auto" de Claude como modo plan desde
  la ventana.]** Se le preguntó; no contestó.
- **[DESCONOCIDO: si hay que recordar el modelo y la carpeta elegidos al cerrar
  la app.]** Hoy no se recuerdan.
- **[DESCONOCIDO: qué modelos de NVIDIA saben usar herramientas]** además de
  `nemotron-3-ultra` (el v1 lo verificó para `ultra`; `super` se comportaba bien).
  Uno que no sepa acaba su turno con el error del proveedor.
- **[DESCONOCIDO: la licencia de la ilustración de fondo]**, si la app se vende.
- **[DESCONOCIDO: cuánta RAM gasta la ventana nueva]** (imagen + desenfoque).
  La de ayer: 203 MB privados en Edge. Y cuánta gastaría Electron.
- **[DESCONOCIDO: qué se quiere traer de Codex.]**
- **[DESCONOCIDO: qué dio el CI]** de lo subido el 24-09 y de `f0b471f`, y si los
  hilos, la ventana y el selector pasan en Linux (el selector solo existe en
  Windows).
- **[DESCONOCIDO: si decirle al modelo quién es va en el prompt]**, contra la
  regla de `CLAUDE.md` de ponerlo en el esquema (§3.1).
- **[DESCONOCIDO: si el agente acierta en tareas más difíciles que las del banco.]**

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app y Edge cerrados:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -4   # limpio y al dia con origin; por encima de 6240f6c, solo documentacion
   npm.cmd run todo                        # 425 passed | 3 skipped (428), 16 archivos, sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería
   otra vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa:
   para, el estado ya no es el de este documento.
2. **Los tres problemas de §3.1**, en ese orden: el 127 (reproducir con
   PowerShell y leer el código entero), la identidad (decidir antes lo de la
   regla) y los turnos largos (medir antes de construir nada).
3. **Probar con NVIDIA a mano** (§3.2): la app con la receta de `CLAUDE.md`,
   `LOCALAPPDATA` en otra carpeta, cambiar a `nemotron-3-super` y elegir una
   carpeta con el selector.
4. **Mirar el CI** de lo subido (§3.3).
5. **Electron** (§3.6).

---

*24 de septiembre de 2026. Último commit con código: **`6240f6c`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
