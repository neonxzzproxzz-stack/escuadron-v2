# Handoff — escuadron v2 (TypeScript)

**22 de septiembre de 2026.** Último commit con código: **`ad996d1`** (el modo
chat). Encima solo hay commits de documentación, y este handoff va en el
último. Rama `master`, árbol limpio y sin stash [VERIFICADO: `git status
--short` y `git stash list` vacíos], y **subido al cerrar** [VERIFICADO tras el
push: `git ls-remote origin refs/heads/master` = `HEAD`].

**No hubo compactación de contexto en la sesión que escribe esto.**

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido hoy. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas permanentes, comandos y convenciones: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el handoff anterior en
`git show 0e89508:handoff.md`.

---

## 1. Estado

### 1.1 Comprobado hoy

| Qué | Comando | Resultado |
|---|---|---|
| Repo | `git status --short` · `git stash list` | Los dos vacíos |
| Subido | `git ls-remote origin refs/heads/master` | Igual que `HEAD` tras el push de cierre. Si `git status -sb` dice `ahead`, es que el cierre se quedó a medias |
| Lo que cambió desde el handoff anterior | `git diff --stat 4eca903..HEAD` | 12 archivos, 903 líneas añadidas y 65 quitadas |
| Batería | `npm run todo` | **325 pasan, 1 falla, 2 saltadas (328)**, sin `error TS`, código 1, 290 s, con 379 MB libres. **El rojo es un plazo agotado por carga, no una regresión** (§4.1) |
| La suite del rojo, sola | `npx vitest run pruebas/puntos.test.ts` | **35/35**, código 0, 51,6 s |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| `dist/` al día | fechas | Construido el 17-09 a las 10:05; el último cambio de `src/`, a la 01:44 |

**CI:** la ejecución `pruebas #5` sobre `0e89508` dio **Success** en los tres
trabajos: Ubuntu con Node 22.13 y con 24, **328/328**; Windows con 24,
**326/326** (el resumen de GitHub no cuenta las 2 saltadas) [MEDIDO el 17-09,
leído en GitHub; hoy no se volvió a mirar, y nadie ha subido nada desde
entonces].

### 1.2 Qué hace el agente

Una línea por capacidad; el porqué está en §2 o en los comentarios del código.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo, `plan` gratis con
  cupo, aviso al acercarse al final, `terminar` que no cierra si lo escrito no
  se ejecutó, cierre con la respuesta cuando en el turno **solo se miró**, y
  **corte del turno por señal** (§1.4).
- **Modo chat** (`src/cli.ts`): varios mensajes en una misma conversación,
  Ctrl+C que corta el turno y no el programa (§1.4).
- **10 herramientas** (`src/herramientas.ts`), **caja** (`src/caja.ts`) y
  **media caja de Python** (`src/jaula.ts`).
- **Resolver ejecutables** (`src/comando.ts`): las carpetas del proyecto antes
  que el PATH, `PATHEXT` en Windows, y fuera de Windows se salta lo que no
  tiene permiso de ejecución.
- **Punto de retorno** (`src/puntos.ts`), **modo plan**, **reglas del proyecto**
  (`src/permisos.ts`, solo `deny`), **permiso solo para `borrar`**, **comandos
  guardados** (`src/comandos.ts`), **notas del proyecto** (`src/notas.ts`).
- **Proveedor** (`src/modelo.ts`): streaming, reintentos propios, `Retry-After`
  con techo de 5 min por paso, y el razonamiento en pantalla con el evento
  `pensando`, sin volver al historial (lo pinta mal: §4.2).
- **Tokens** (`src/uso.ts`): un hueco no es un cero; PARCIAL si falta un paso;
  precios solo de `ESCUADRON_PRECIOS`.
- **`buscar` con regex** (`src/lectura.ts`) en otro hilo que se corta entero al
  acabarse el tiempo.
- **Banco** (`medir.js`, `banco/`): 3 tareas con jueces probados.

### 1.3 Lo que cambió en esta sesión

**`ad996d1` — el modo chat y el corte del turno** (6 archivos de `src/`, 4 de
`pruebas/`):

| Archivo | Qué hace ahora |
|---|---|
| `src/cli.ts` | `chatear()`: un solo lector de líneas para toda la sesión, cola de lo que se escribe mientras trabaja, `/salir`, `/comandos` guardados, cabecera una vez, y el reparto de Ctrl+C (§1.4). Pinta el evento `cancelado` |
| `src/bucle.ts` | `senal` en `OpcionesDeTurno`; corta antes de cada vuelta, tras pedir, entre herramientas y en la pregunta de permiso (`hastaElCorte`); responde con su `tool` a lo que quedó detrás; nota al modelo en el turno siguiente; nunca dos mensajes de usuario seguidos |
| `src/modelo.ts` | La señal corta el stream y la espera entre reintentos (`esperar(ms, corte)`), y un corte **no** se reintenta |
| `src/caja.ts` | `correr(comando, carpeta, senal)`: al cortar mata el árbol en el acto, en vez de esperar sus 120 s |
| `src/herramientas.ts` | La señal llega hasta `correr`; las demás herramientas no la usan |
| `src/eventos.ts` | Evento `cancelado` (con lo gastado, lo tocado y el punto de retorno) |
| `pruebas/{bucle,caja,modelo,cli}.test.ts` | 13 pruebas nuevas (§1.5) |

**`0e89508`** actualizó `handoff.md` y `CLAUDE.md`. Antes, en la misma sesión:
`c523370` (la batería arranca en Node 22.13 y en Linux), `746fdc9` (sin permiso
de ejecución no se elige) y `4eca903` (documentación). El CI pasó de 17 rojos en
Linux a verde en los tres trabajos.

### 1.4 El modo chat, en concreto

`node dist/cli.js --dir X` en una terminal, o `--chat`, que lo fuerza también
con la entrada redirigida. Cada línea es un turno de la misma conversación;
`/salir` cierra. Con un encargo en la línea de órdenes, todo sigue como antes:
un turno y fuera.

| Ctrl+C… | Qué hace | Probado |
|---|---|---|
| con un turno en marcha | Lo corta (la petición al modelo y sus esperas, `correr` con su árbol, o la pregunta de borrar), pinta `■ Interrumpido` con lo gastado y vuelve al `>` | **Sí**: por señal en el CI de Linux, y a mano por el usuario el 17-09 |
| otra vez mientras corta | Cierra el programa por `salirPorCtrlC` | No |
| en el `>` con texto escrito | Lo borra | No |
| en el `>` vacío | Avisa; otro antes de 2 s cierra | No |
| en la pregunta `[s/N]` | Corta el turno sin borrar, y no cuenta como "no" | Solo en la prueba del bucle, con la señal; con el teclado, no |

Lo escrito mientras trabaja queda en cola y sale como el mensaje siguiente; la
pregunta de borrar solo acepta líneas escritas **después** de hacerla.

### 1.5 Las 13 pruebas del chat y del corte

- **9 del corte** (caja 2, modelo 2, bucle 5): **las 9 vistas en rojo** contra
  el `src/` anterior con `git stash push -- src` [MEDIDO el 17-09].
- **3 del chat por tubería** (turnos con memoria y cabecera única; `/salir` y
  `/comando` inexistente sin llamar al modelo; `/comando` guardado): **las 3 en
  rojo** contra el código anterior [MEDIDO el 17-09].
- **1 del Ctrl+C por señal**, solo en Linux (en Windows `kill` no pasa por el
  manejador): **nunca se vio en rojo**; pasó en el CI a la primera
  (`✓ … 956ms` en el registro de Node 22.13) [MEDIDO el 17-09].

### 1.6 Qué no existe

| Falta | Consecuencia |
|---|---|
| Hilos guardados en disco | El chat vive en memoria: al cerrar, la conversación se pierde (§3) |
| El plan a la vista, tachándose | Cada `plan` se pinta en líneas sueltas. No se ha pedido |
| Interfaz web | Solo terminal |
| Un muro contra código dirigido | Node lo sujeta el runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada |
| Tareas en segundo plano | Nada vive más de 120 s |
| Prueba automática de las teclas | Ninguna prueba tiene una terminal: §1.4 se completa a mano |

### 1.7 El banco

**La última tabla válida — [MEDIDO en `3613660`], N=5, DeepSeek V4.1 Flash
`:free` por Token Harbor.**

| Tarea | Acierta | Pasos (mediana) | Seg (med) | Tokens (med) |
|---|---|---|---|---|
| lectura | 5/5 | 7 | 122 | 61.407 |
| edicion | 5/5 | 6 | 176 | 75.283 |
| turnos | 5/5 | 15 | 361 | 105.511 |

Es anterior a todo lo del 14-09 en adelante. La corrida del 14-09 para
repetirla no valió (§4.4).

**Lo que cuesta el suelo:** un "hola" en el chat gastó **3.563 tokens** (3.530
de entrada, 33 de salida, 3.072 de caché) [MEDIDO por el usuario, 17-09, en su
terminal]. Casi todo es el prompt de sistema.

---

## 2. Decisiones de esta sesión

- **El gancho de las pruebas usa `registerHooks` si existe y `module.register`
  si no** (`pruebas/desde-fuente.mjs`). **Descartado:** subir `engines` a 22.15
  (lo necesitan las pruebas, no el agente), subir el CI a 22.15 (dejaría de
  probar el suelo de `engines`, que es para lo que está ese trabajo) y usar
  solo `module.register` (obsoleto desde v25.9.0, con aviso en tiempo de
  ejecución desde v26.0.0 [VERIFICADO en la documentación de Node, 16-09]).
- **Las pruebas miran el `code` y los campos de un error de Node, no su frase**,
  y una prueba que crea un ejecutable usa el nombre de cada sistema. Las dos
  salen de fallos reales del CI en Linux, ya cerrados.
- **El permiso de ejecución solo se mira al buscar por nombre** (`src/comando.ts`).
  Una ruta directa no se salta: ahí no hay otro que buscar, y un `EACCES` es la
  respuesta verdadera en vez de un "no está instalado".
- **Ctrl+C en el chat corta el turno, no el programa, "como Claude Code o
  mejor"** (decisión del usuario, 17-09). Lo añadido sobre Claude Code: el corte
  dice lo gastado y la orden de deshacer, en el turno siguiente se le avisa al
  modelo de que le cortaron y de que lo hecho no está verificado, y **un Ctrl+C
  más mientras corta sale del programa**, para que nada que no suelte deje a la
  persona atrapada.
- **Cortar no es un error:** evento propio (`cancelado`), en amarillo y sin la
  ✗ de los fallos. **Descartado** reutilizar `error`: pintar como fallo lo que
  hizo la persona hace dudar de un agente que obedeció.
- **El chat entra con `--chat` o sin encargo con una terminal delante.** Sin
  encargo y con la entrada redirigida **sigue saliendo con 2**: quedarse
  esperando líneas que nadie va a escribir es colgarse, y esa prueba no se tocó.
- **Un solo lector de líneas para toda la sesión.** **Descartado** uno por
  mensaje: por una tubería un lector se traga varias líneas de golpe y, al
  cerrarlo, las que no leyó se pierden — y con eso no habría forma de probar el
  chat sin una terminal.
- **Tras un turno que murió sin respuesta del modelo** (corte o fallo del
  proveedor), el mensaje nuevo se junta con el anterior en vez de dejar dos de
  usuario seguidos.
- **Subir en dos pasos para ver el rojo:** la prueba del permiso de ejecución se
  subió sola (`c523370`, roja en el CI) y su arreglo después (`746fdc9`). **Lo
  eligió el usuario** frente a subirlo todo junto.
- **De sesiones anteriores, siguen en pie:** las pruebas de la CLI lanzan el
  fuente y no `dist/`; el techo de espera del proveedor es por paso; la regex de
  `buscar` va en un `Worker`; el razonamiento se enseña y no vuelve al modelo;
  un texto sin herramientas cierra el turno si solo se miró (`c136a29`, decidido
  por el usuario sin medir); **las claves de Token Harbor y UnoRouter no se
  rotan** (decisión del usuario, 14-09, aun estando expuestas en un chat); y el
  CI no corre macOS en cada push, por los minutos de un repo privado [SUPUESTO:
  los multiplicadores de GitHub siguen siendo ×2 Windows y ×10 macOS].

---

## 3. Qué quedó a medias y qué falta, por prioridad

1. **Terminar de probar el chat a mano**, que es lo único que cierra §1.4:
   quedan las tres filas sin probar y la pregunta de borrar con el teclado.
2. **Arreglar el razonamiento que parte la respuesta** (§4.2). Es lo primero
   que se ve al usar el chat.
3. **Hilos guardados en disco** (la parte 3, anotada por el usuario el 17-09):
   que la conversación sobreviva al cerrar el programa. Preguntas antes de
   construir: dónde se guarda (junto a los puntos, en
   `%LOCALAPPDATA%\escuadron\`, sería lo coherente), cómo se elige cuál retomar,
   y qué pasa si la carpeta de trabajo cambió (la regla de la skill: cambiar de
   carpeta abre hilo nuevo).
4. **Repetir el banco** con el equipo despierto: la tabla de §1.7 no describe el
   código de ahora. Gasta API y casi una hora, **y hay que confirmarlo con el
   usuario antes**. Contestaría también cuántas veces se salta `plan` (§7).
5. **macOS a mano** (Actions → pruebas → Run workflow), si el usuario acepta el
   coste en minutos: es lo único de la caja sin probar fuera de Windows y Linux.
6. **Menor:** el plan a la vista en el chat (la parte 2, no pedida) y el
   razonamiento largo, que llena la pantalla.

---

## 4. Bugs abiertos

### 4.1 Un rojo falso por carga de la máquina

```
FAIL  pruebas/puntos.test.ts > volver a un punto > deshacer tambien se deshace
Error: Test timed out in 30000ms.
```

- **Causa [SUPUESTO]:** esa prueba lanza varios `git` de verdad y el archivo
  tiene `testTimeout: 30_000` (`pruebas/puntos.test.ts:37`). Con 379 MB libres
  no llegó.
- **Qué se probó:** correr la suite sola, con el resto parado. **Qué dio:**
  35/35 en 51,6 s, código 0.
- **No es nuevo:** ya hubo un arreglo de la misma clase (`511a0d6`, "arreglar un
  rojo falso por carga de la maquina"). **Si sale este rojo, córrela sola antes
  de tocar nada.**

### 4.2 El razonamiento parte la respuesta en el chat

Literal, de la terminal del usuario [MEDIDO el 17-09]:

```
(piensa) El usuario solo saluda. No hay encargo. Respondo con texto, sin herramientas
H
   (piensa) .
ola. ¿En qué quieres que te ayude?
```

- **Causa** [leída en el código, `src/cli.ts:80-124`: `pintarEnTerminal`, con
  los casos `pensando` y `trozo`]: el pintor alterna
  párrafos. Si llega un trozo de razonamiento **después** de que empiece la
  respuesta, cierra el párrafo del texto con un salto de línea, pinta
  `(piensa) .` y el trozo siguiente de la respuesta vuelve a empezar línea. La
  frase queda partida en tres.
- **Sin arreglar.** Ideas sin probar: retener el razonamiento en cuanto empieza
  la respuesta, o pintarlo por stderr.

### 4.3 Al cortar dice "lo hecho sigue en el disco" aunque no haya tocado nada

`src/cli.ts`, evento `cancelado`. Cosmético: el evento ya trae `tocados`, así
que basta con decirlo solo si la lista no está vacía.

### 4.4 El banco del 14-09 no midió nada útil

`edicion` y `turnos`, 0/5, todas con `Connection error.` sin llegar a hablar con
el modelo; la corrida duró ~57 h. **Causa [SUPUESTO]:** el equipo se suspendió
(eventos Kernel-Power 42/107 del 14-09). Lo único válido: `lectura`, 5/5,
mediana 8 pasos. **Qué falta:** repetirlo con el equipo despierto.

### 4.5 Abiertos de antes

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Pide aislamiento del sistema operativo, no listas |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`, si el modelo empieza leyendo sin llamar a `plan`. Lo diría el banco |
| **Ninguna prueba ve el 127 de Node 24** | Arreglado con `exitCode` [MEDIDO el 12-09], pero quitar el arreglo deja la batería en verde |
| **Una búsqueda sin coincidencias puede lanzar dos más** | Hasta ~15 s. Ya pasaba antes |
| **Un `.env` en subcarpeta ignorada no entra en el punto** | Solo los secretos de la raíz |

---

## 5. Trampas nuevas

- **En PowerShell, `npm` está bloqueado:** `No se puede cargar el archivo
  C:\Program Files\nodejs\npm.ps1 ... SecurityError`. Se usa `npm.cmd`. Ya está
  en `CLAUDE.md`, que es donde vive.
- **Una suspensión del equipo tumba la batería local, no solo el banco.**
  [VERIFICADO el 17-09] Un `npm run todo` lanzado a la 01:44 acabó a las 09:53
  con 3 rojos, uno con plazo de 30 s que marcó **29.050.496 ms**. Despierto,
  todo pasó. Una batería que cruza una suspensión no vale: se repite entera.
- **Los registros del CI se leen en el navegador**, con la sesión de GitHub
  iniciada por el usuario: aquí no hay `gh` ni extensión de Chrome conectada. El
  registro en bruto de un trabajo está en
  `github.com/<dueño>/escuadron-v2/commit/<sha>/checks/<id del trabajo>/logs`.
- **El resumen de GitHub no cuenta las saltadas:** Windows dice "326 total" con
  328 pruebas.
- **El aviso de una tarea en segundo plano da el código del envoltorio, no el
  del programa:** la batería salió con 1 y el aviso decía "exit code 0". Mira el
  archivo de salida.
- **En Windows, `import` de una ruta absoluta necesita `file:///C:/…`**; con
  `C:/…` da `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- **Simular Linux con `Object.defineProperty(process, "platform", …)`** sirve
  para la rama de extensiones de `resolverEjecutable`, no para el permiso de
  ejecución: en Windows `X_OK` se porta como `F_OK`.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `medir.js` | El `.env` de la carpeta desde la que se lanza la CLI. Al banco se le pasan con `node --env-file=.env` |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional. Sin ella no hay columna de dinero |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

- **`escuadron-v2\.env`** existe, git lo ignora y nunca entró en un commit
  [MEDIDO el 16-09]. Lo activo es **DeepSeek V4.1 Flash `:free` por Token
  Harbor** (lo dice la cabecera del chat).
- **En el historial no había ninguna clave real** [MEDIDO el 16-09, sobre los 42
  commits de entonces]. Los commits posteriores solo tocan `src/`, `pruebas/` y
  documentación.
- **`medir.js` no lee el `.env` por su cuenta:** sin `OPENAI_API_KEY` en el
  entorno copia `NVIDIA_API_KEY_MUSE` de `..\escuadron\.env` y mide NVIDIA sin
  avisar. La cabecera de la tabla dice qué modelo midió: míralo.
- **Puntos de retorno y comandos guardados:** `%LOCALAPPDATA%\escuadron\`.
- **GitHub:** `origin` privado; git guarda la sesión con Git Credential Manager.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: si las teclas del chat se portan bien en una terminal de
  verdad]**, salvo el corte a mitad de turno, que sí se probó (§1.4).
- **[DESCONOCIDO: cuánto acierta el agente con el código de hoy.]** El banco del
  14-09 no vale.
- **[DESCONOCIDO: cuántas veces empieza el modelo un encargo sin llamar a
  `plan`.]** De eso depende que el cierre por texto corte encargos a medias.
- **[DESCONOCIDO: si el proveedor de aquí acepta dos mensajes de usuario
  seguidos.]** El código los evita igual.
- **[DESCONOCIDO: si la caja, la jaula de Python y cortar el árbol aguantan en
  macOS.]** En Linux, sí.
- **[DESCONOCIDO: qué cabeceras de espera mandan de verdad los proveedores.]**
  `Retry-After` solo se ha visto contra un servidor de mentira.
- **[DESCONOCIDO: si el modelo manda el razonamiento en `reasoning_content` o en
  `reasoning`.]** Que lo manda, sí.
- **[DESCONOCIDO: si el 127 de Node 24 se puede provocar sin un proveedor de
  verdad.]** Contra `127.0.0.1` no sale.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la máquina en reposo y
   sin que se suspenda:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status --short; git log --oneline -3   # limpio; arriba, el commit de este handoff
   npm run todo                                # 326 passed | 2 skipped (328), sin "error TS"
   node banco/lectura/comprobar.js             # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si `puntos.test.ts` sale en rojo por plazo, córrela sola antes de tocar nada
   (§4.1). Si falla otra cosa, para: el estado ya no es el de este documento.
2. **Terminar de probar el chat a mano** (§1.4), con `node dist/cli.js --dir
   trabajo/chat`. `dist/` está al día; si se toca `src/`, `npm run construir`
   antes (y en PowerShell, `npm.cmd`).
3. **Arreglar el razonamiento que parte la respuesta** (§4.2), con su prueba
   vista en rojo antes del arreglo, y de paso §4.3.
4. **Empezar los hilos guardados** (§3.3), preguntando antes las tres cosas que
   quedan por decidir.
5. **Repetir el banco**, solo con el sí del usuario: gasta API y casi una hora.

---

*22 de septiembre de 2026. Último commit con código: **`ad996d1`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
