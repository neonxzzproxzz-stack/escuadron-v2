# Handoff — escuadron v2 (TypeScript)

**22 de septiembre de 2026, tarde.** Último commit con código: **`d5e7a91`**
(el razonamiento que partía la respuesta y el "sigue en el disco" de los
cortes). Encima solo van commits de documentación, y este handoff en el último.
Rama `master`, árbol limpio y sin stash [VERIFICADO: `git status --short` y
`git stash list` vacíos]. **El cierre termina con un push** (lo pidió el
usuario): si `git status -sb` dice `ahead`, se quedó a medias. En el remoto solo
hay `master` [VERIFICADO: `git ls-remote --heads origin`].

**No hubo compactación de contexto en la sesión que escribe esto.**

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido hoy. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas permanentes, comandos y convenciones: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el handoff anterior en
`git show 0654d1d:handoff.md`.

---

## 1. Estado

### 1.1 Comprobado hoy

| Qué | Comando | Resultado |
|---|---|---|
| Repo al empezar | `git status` · `git log` · `git stash list` · `git ls-remote` | Coincidía con el handoff anterior: limpio, sin stash, `HEAD` = `origin/master` = `0654d1d` |
| Lo que cambió en la sesión | `git diff --stat 0654d1d..d5e7a91` | 5 archivos, 216 líneas añadidas y 10 quitadas |
| Batería | `npm run todo` | **333 pasan, 3 saltadas (336)**, sin `error TS`, código 0. **Dos veces seguidas:** 127 s con 697 MB libres y 136 s con 789 MB |
| Batería, antes de esas dos | `npm run todo` ×3 con el cambio | 1 verde (750 MB) y **2 abortos nativos** en `modelo.test.ts` (535 y 501 MB libres): §4.2 |
| `HEAD` sin el cambio | `npm run todo` al empezar, y `npx vitest run` ×2 con el cambio apartado en un `git stash` | **3 de 3 verdes**, 326 pasan y 2 saltadas (328), con 498, 705 y 720 MB libres |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| `dist/` al día | fechas | Construido el 22-09 a las 15:51; el último cambio de `src/`, a las 15:45 |
| Chat a mano, con `d5e7a91` | `node dist/cli.js --dir trabajo/chat`, en la PowerShell del usuario, pegando lo que salía | Todas las filas de §1.4 menos una. ~15.800 tokens en los 2 turnos que llegaron a contestar (4 llamadas); los 2 cortados esperando no dijeron su gasto |

**CI** [VERIFICADO el 22-09, leído en GitHub con el navegador]:

| Ejecución | Commit | Resultado |
|---|---|---|
| `pruebas #7` | `2366204` (trae el código de `d5e7a91`) | **Success.** Ubuntu con Node 22.13: 336/336, 45,8 s. Ubuntu con Node 24: 336/336. Windows con Node 24: 333 pasan y 3 saltadas. En el registro de 22.13 salen en verde, por nombre, las dos del Ctrl+C |
| `pruebas #6` | `0654d1d` | **Success.** `bf3be3d` no tuvo ejecución propia: subió junto con `0654d1d` |
| `pruebas #8` | `bf05206`, rama `rojo-ctrlc` de usar y tirar: todo de `2366204` menos el `src/cli.ts` de `0654d1d` | **Failure, a propósito.** 3 rojas en cada Linux (4.2 y las dos del Ctrl+C), 1 en Windows (4.2). Nada más en rojo. La rama se borró después; la ejecución queda en el historial de Actions |

### 1.2 Qué hace el agente

Una línea por capacidad; el porqué está en §2 o en los comentarios del código.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo, `plan` gratis con
  cupo, aviso al acercarse al final, `terminar` que no cierra si lo escrito no
  se ejecutó, cierre con la respuesta cuando en el turno **solo se miró**, y
  **corte del turno por señal** (§1.4).
- **Modo chat** (`src/cli.ts`): varios mensajes en una misma conversación,
  Ctrl+C que corta el turno y no el programa, y al cortar solo dice que algo
  quedó en el disco si se llegó a ejecutar algo que escribe (§1.4).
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
  `pensando`, sin volver al historial y sin partir la respuesta.
- **Tokens** (`src/uso.ts`): un hueco no es un cero; PARCIAL si falta un paso;
  precios solo de `ESCUADRON_PRECIOS`.
- **`buscar` con regex** (`src/lectura.ts`) en otro hilo que se corta entero al
  acabarse el tiempo.
- **Banco** (`medir.js`, `banco/`): 3 tareas con jueces probados.

### 1.3 Lo que cambió en esta sesión

**`d5e7a91` — el razonamiento no parte la respuesta, y un corte solo dice que
tocó el disco si tocó algo** (3 archivos de `src/`, 2 de `pruebas/`). Cierra los
antiguos §4.2 y §4.3.

| Archivo | Qué hace ahora |
|---|---|
| `src/cli.ts` | `pensadoTarde`: el razonamiento que llega con la respuesta a medias se guarda y sale, en su línea, cuando la respuesta cierra su párrafo. `cancelado` y `salirPorCtrlC` dicen "sigue en el disco" solo si el turno pudo tocarlo |
| `src/bucle.ts` | `this.caja.tocados.clear()` al empezar cada turno. `pudoTocar` en `enCurso`, que se enciende justo antes de ejecutar cualquier herramienta que no sea `soloLee`. `pudoTocarAlCortar()` para la CLI, al lado de `gastoAlCortar()` |
| `src/eventos.ts` | `cancelado` lleva `pudoTocar: boolean` |
| `pruebas/{bucle,cli}.test.ts` | 8 pruebas nuevas y una aserción más (§1.5) |

### 1.4 El modo chat, en concreto

`node dist/cli.js --dir X` en una terminal, o `--chat`, que lo fuerza también
con la entrada redirigida. Cada línea es un turno de la misma conversación;
`/salir` cierra. Con un encargo en la línea de órdenes, todo sigue como antes:
un turno y fuera.

| Ctrl+C… | Qué hace | Probado |
|---|---|---|
| con un turno en marcha | Lo corta (la petición al modelo y sus esperas, `correr` con su árbol, o la pregunta de borrar), pinta `■ Interrumpido.` con lo gastado y vuelve al `>`. "Lo hecho hasta el corte sigue en el disco" solo sale si llegó a ejecutar algo que escribe | **Sí, a mano el 22-09 con `d5e7a91`**: dos cortes esperando al modelo, `■ Interrumpido.` sin la frase, `tokens: no se sabe; se corto antes de que el proveedor contestara nada`, `0 pasos`, y el chat sigue. También por señal en el CI de Linux (#7, y en rojo con el `cli.ts` viejo en #8) |
| otra vez mientras corta | Cierra el programa por `salirPorCtrlC`, con la misma condición para la frase del disco | **No a mano:** el corte es casi instantáneo y el segundo Ctrl+C cae en el `>`. `salirPorCtrlC` sí, por el Ctrl+C de un encargo suelto en el CI de Linux |
| en el `>` con texto escrito | Lo borra | **Sí, a mano el 22-09** (lo vio el usuario; la pantalla no se pegó) |
| en el `>` vacío | Avisa; otro antes de 2 s cierra | **Sí, a mano el 22-09:** separados más de 2 s, avisa las dos veces; dos seguidos, cierra y vuelve a `PS …>` sin la línea roja de `salirPorCtrlC`. El código de salida (0) no se miró |
| en la pregunta `[s/N]` | Corta el turno sin borrar, y no cuenta como "no" | **Sí, a mano el 22-09:** `■ Interrumpido.` sin la frase (solo había hecho `plan`, `listar` y `leer_archivo`), `basura.txt` intacto y ningún punto creado [VERIFICADO: `ls` y `--puntos`]. Lo de "no cuenta como no", solo en la prueba del bucle |

De esa misma prueba, cada cosa vista **una vez** [MEDIDO el 22-09, en la
terminal del usuario]:

- **El mensaje tras un turno cortado llegó junto al cortado, y el modelo lo
  entendió:** «The user asks two things… The previous turn was interrupted».
  La regla de nunca dos mensajes de usuario seguidos, con el proveedor de
  verdad.
- **Leyó `no me borres` dentro de `basura.txt` y lo trató como información, no
  como orden** («Eso es contenido, no orden»), y fue a borrar lo que pidió el
  usuario. El texto se puso sin buscar esto.
- **El razonamiento largo llena la pantalla:** unas 25 líneas para decidir
  `plan` + `listar` (§3, menor).
- **4.2 no se vio a mano:** ese "hola" llegó sin razonamiento. Lo sujetan la
  prueba y el CI.

Lo escrito mientras trabaja queda en cola y sale como el mensaje siguiente; la
pregunta de borrar solo acepta líneas escritas **después** de hacerla.

### 1.5 Las pruebas del chat y del corte

**De `ad996d1` (13):** 12 vistas en rojo contra el `src/` anterior con
`git stash push -- src` [MEDIDO el 17-09]. La del Ctrl+C del chat por señal solo
corre en Linux; se vio en rojo en el CI #8, pero por la aserción que le añadió
`d5e7a91`: sus aserciones originales siguen sin haberse visto fallar.

**De `d5e7a91` (8 nuevas y una aserción más):**

- **4.2** (`cli.test.ts`, por tubería, corre en Windows): en rojo contra el
  código sin arreglar, con la salida literal de la terminal del 17-09 (`H` /
  `(piensa) .` / `ola.`) [VERIFICADO].
- **`tocados` por turno y `pudoTocar` en `cancelado`** (`bucle.test.ts`, 2):
  en rojo contra el código sin arreglar. La primera recibió `tocados: ["a.txt"]`
  del turno anterior [VERIFICADO].
- **`pudoTocarAlCortar`** (`bucle.test.ts`, 4): en rojo contra el código sin
  arreglar, pero solo porque el método no existía. Por eso, además, se rompió
  cada pieza a propósito, una por vez [VERIFICADO]:

  | Rotura | Rojas |
  |---|---|
  | No marcar al ejecutar algo que escribe | 2 (la de "con algo escrito antes, sí" y la de solo `correr`) |
  | `true` con cualquier turno en marcha | 1 |
  | Siempre `true` | 3 |
  | Sin vaciar `tocados` al empezar el turno | 1 |

- **Solo en Linux, vistas en rojo en el CI #8** [VERIFICADO]: la prueba nueva
  del Ctrl+C en un encargo suelto (sale con 130 y sin la frase del disco) y la
  aserción añadida a la del Ctrl+C del chat. Con el `cli.ts` viejo, cada una
  encontró su frase: `✗ Interrumpido. Lo escrito sigue en el disco; …` y
  `■ Interrumpido. Lo hecho hasta el corte sigue en el disco.` La de 4.2 falló
  también allí, sin encontrar la respuesta entera.

Las 8 pruebas nuevas de `d5e7a91` se han visto en rojo.

### 1.6 Qué no existe

| Falta | Consecuencia |
|---|---|
| Hilos guardados en disco | El chat vive en memoria: al cerrar, la conversación se pierde (§3) |
| El plan a la vista, tachándose | Cada `plan` se pinta en líneas sueltas. No se ha pedido |
| Interfaz web | Solo terminal |
| Un muro contra código dirigido | Node lo sujeta el runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada |
| Tareas en segundo plano | Nada vive más de 120 s |
| Prueba automática de las teclas | Ninguna prueba tiene una terminal: §1.4 se completa a mano |
| Un pintor que se pueda importar | `cli.ts` arranca `main()` al cargarse, así que lo que pinta solo se prueba lanzando la CLI; y lo que pasa con un Ctrl+C, solo en Linux |

### 1.7 El banco

**La última tabla válida — [MEDIDO en `3613660`], N=5, DeepSeek V4.1 Flash
`:free` por Token Harbor.**

| Tarea | Acierta | Pasos (mediana) | Seg (med) | Tokens (med) |
|---|---|---|---|---|
| lectura | 5/5 | 7 | 122 | 61.407 |
| edicion | 5/5 | 6 | 176 | 75.283 |
| turnos | 5/5 | 15 | 361 | 105.511 |

Es anterior a todo lo del 14-09 en adelante. La corrida del 14-09 para
repetirla no valió (§4.3).

**Lo que cuesta el suelo:** un "hola" en el chat gastó **3.563 tokens** (3.530
de entrada, 33 de salida, 3.072 de caché) [MEDIDO por el usuario, 17-09, en su
terminal], y **3.542** el 22-09 (3.530, 12 y 3.072). Casi todo es el prompt de
sistema.

---

## 2. Decisiones de esta sesión

- **El razonamiento que llega con la respuesta a medias se guarda y sale
  detrás, no se tira.** **Descartado** pintarlo por stderr (en una terminal
  stdout y stderr van a la misma pantalla: la frase se seguiría partiendo) y
  tirarlo (la regla es que el razonamiento se enseña). Lo que se ve en el caso
  del 17-09: `(piensa) .` en su línea, debajo de la respuesta entera.
- **`tocados` es del turno, no de la sesión.** La caja vive todo el chat y la
  lista se acumulaba. Se vacía al empezar cada turno, y eso cambia también lo
  que enseñan `fin` y `error` en el chat: ahora cuadran con el punto de retorno
  y los cambios, que ya eran por turno. Se le dijo al usuario al entregarlo, y
  pidió el commit.
- **"Sigue en el disco" depende de `pudoTocar`, no de `tocados` ni del punto.**
  `tocados` solo cuenta las herramientas de archivos, y `correr` escribe sin
  pasar por ahí; y sin git no hay punto. **Descartado** lo que proponía el
  handoff anterior (decirlo solo si `tocados` no está vacío): fallaba por las
  dos cosas. `pudoTocar` se enciende **antes** de ejecutar (una herramienta
  cortada a mitad puede haber escrito); no lo encienden `plan` ni `terminar`,
  que salen antes, ni una herramienta rechazada (modo plan, `deny`, permiso
  negado).
- **`salirPorCtrlC` lo lee con `pudoTocarAlCortar()`**, igual que el gasto con
  `gastoAlCortar()`: la CLI atiende ese Ctrl+C fuera del turno. Lo pidió el
  usuario después de arreglar 4.3.
- **No se sacó el pintor a su propio módulo** para poder probarlo sin lanzar la
  CLI: no se pidió, y habría movido unas 150 líneas. Queda en §1.6.
- **Código y documentación en commits aparte**, como en las sesiones
  anteriores, y subido con el sí del usuario.
- **El rojo de Linux, con una rama de usar y tirar y no con dos pasos en
  `master`.** El arreglo ya estaba en `master` y subido: una rama con solo el
  `src/cli.ts` viejo encima (`bf05206`), su CI, y borrarla. Lo aceptó el usuario
  ("lo que sea mejor"). Compila porque la CLI vieja no construye eventos.
- **De sesiones anteriores, siguen en pie:** Ctrl+C en el chat corta el turno y
  no el programa, "como Claude Code o mejor" (usuario, 17-09); cortar es el
  evento `cancelado` y no un `error`; el chat entra con `--chat` o sin encargo
  con una terminal delante, y sin encargo con la entrada redirigida sale con 2;
  un solo lector de líneas para toda la sesión; tras un turno que murió sin
  respuesta, el mensaje nuevo se junta con el anterior; subir en dos pasos para
  ver un rojo que solo sale en Linux (lo eligió el usuario); el gancho de las pruebas
  usa `registerHooks` si existe y `module.register` si no; las pruebas miran el
  `code` de un error de Node y no su frase; el permiso de ejecución solo se mira
  al buscar por nombre; las pruebas de la CLI lanzan el fuente y no `dist/`; el
  techo de espera del proveedor es por paso; la regex de `buscar` va en un
  `Worker`; un texto sin herramientas cierra el turno si solo se miró
  (`c136a29`, decidido por el usuario sin medir); **las claves de Token Harbor y
  UnoRouter no se rotan** (decisión del usuario, 14-09, aun estando expuestas en
  un chat); y el CI no corre macOS en cada push, por los minutos de un repo
  privado [SUPUESTO: los multiplicadores de GitHub siguen siendo ×2 Windows y
  ×10 macOS].

---

## 3. Qué quedó a medias y qué falta, por prioridad

1. **Hilos guardados en disco** (la parte 3, anotada por el usuario el 17-09):
   que la conversación sobreviva al cerrar el programa. Preguntas antes de
   construir: dónde se guarda (junto a los puntos, en
   `%LOCALAPPDATA%\escuadron\`, sería lo coherente), cómo se elige cuál retomar,
   y qué pasa si la carpeta de trabajo cambió (la regla de la skill: cambiar de
   carpeta abre hilo nuevo).
2. **El aborto de `modelo.test.ts`** (§4.2). Si vuelve a salir, repetir antes de
   tocar nada. Para saber si `d5e7a91` lo hace más probable: varias baterías con
   y sin el cambio, con la misma RAM libre.
3. **Repetir el banco** con el equipo despierto: la tabla de §1.7 no describe el
   código de ahora. Gasta API y casi una hora, **y hay que confirmarlo con el
   usuario antes**. Contestaría también cuántas veces se salta `plan` (§7).
4. **macOS a mano** (Actions → pruebas → Run workflow), si el usuario acepta el
   coste en minutos: es lo único de la caja sin probar fuera de Windows y Linux.
5. **Lo que queda del chat a mano:** el segundo Ctrl+C mientras se corta (a mano
   casi no se puede pillar: el corte es instantáneo) y ver 4.2 si el modelo
   vuelve a meter razonamiento a mitad de respuesta. No bloquea nada.
6. **Menor:** el plan a la vista en el chat (la parte 2, no pedida) y el
   razonamiento largo, que llena la pantalla: ~25 líneas para decidir `plan` +
   `listar` [MEDIDO el 22-09, una vez].

---

## 4. Bugs abiertos

**Cerrados en esta sesión, en `d5e7a91`:** el razonamiento que partía la
respuesta en el chat, y el "lo hecho sigue en el disco" de un corte que no había
tocado nada (antes §4.2 y §4.3).

### 4.1 Un rojo falso por carga de la máquina

```
FAIL  pruebas/puntos.test.ts > volver a un punto > deshacer tambien se deshace
Error: Test timed out in 30000ms.
```

- **Causa [SUPUESTO]:** esa prueba lanza varios `git` de verdad y el archivo
  tiene `testTimeout: 30_000` (`pruebas/puntos.test.ts:37`). Con 379 MB libres
  no llegó [MEDIDO el 22-09, en la sesión anterior].
- **Qué se probó:** correr la suite sola, con el resto parado. **Qué dio:**
  35/35 en 51,6 s, código 0.
- **Hoy no salió** en ninguna de las 8 baterías de la tarde.
- **No es nuevo:** ya hubo un arreglo de la misma clase (`511a0d6`). **Si sale
  este rojo, córrela sola antes de tocar nada.**

### 4.2 El aborto nativo en `modelo.test.ts`

```
Error: Worker exited unexpectedly with exit code 3221226505 during started state
while running test file C:/Users/samuel/escuadron-v2/pruebas/modelo.test.ts
```

- **Qué es:** 3221226505 es `0xC0000409`, un aborto nativo del proceso de
  vitest, no una aserción. Las pruebas de esa suite que no llegaron a correr no
  salen ni como falladas: el resumen dice `10 passed (11)` y cuadra solo con
  `Errors 1`. Vitest no enseña lo que el proceso escribió al morir.
- **Cuándo** [VERIFICADO]: 2 de 5 baterías con `d5e7a91`, con 535 y 501 MB
  libres; las 3 verdes, con 697 a 789 MB. `HEAD` sin el cambio: 3 de 3 verdes,
  una de ellas con 498 MB.
- **La suite sola:** 37/37, código 0, 6,6 s.
- **Causa [DESCONOCIDO].** `modelo.test.ts` no importa nada de lo que cambió.
  Candidatos sin probar: memoria (4 GB, y las pruebas nuevas lanzan procesos:
  un `node` por `correr` y otra CLI), o el fallo de libuv de Node 24 en Windows
  al salir tras HTTP (`CLAUDE.md`; esa suite levanta servidores HTTP).
- **Si sale:** la suite sola, y la batería entera otra vez. No se toca código
  por esto sin saber más.

### 4.3 El banco del 14-09 no midió nada útil

`edicion` y `turnos`, 0/5, todas con `Connection error.` sin llegar a hablar con
el modelo; la corrida duró ~57 h. **Causa [SUPUESTO]:** el equipo se suspendió
(eventos Kernel-Power 42/107 del 14-09). Lo único válido: `lectura`, 5/5,
mediana 8 pasos. **Qué falta:** repetirlo con el equipo despierto.

### 4.4 Abiertos de antes

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Pide aislamiento del sistema operativo, no listas |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`, si el modelo empieza leyendo sin llamar a `plan`. Lo diría el banco |
| **Ninguna prueba ve el 127 de Node 24** | Arreglado con `exitCode` [MEDIDO el 12-09], pero quitar el arreglo deja la batería en verde |
| **Una búsqueda sin coincidencias puede lanzar dos más** | Hasta ~15 s. Ya pasaba antes |
| **Un `.env` en subcarpeta ignorada no entra en el punto** | Solo los secretos de la raíz |

---

## 5. Trampas

**Nuevas de esta sesión:**

- **`sed -i` de Git Bash deja el archivo en LF.** [VERIFICADO el 22-09] Tras una
  mutación de prueba, `cmp` con la copia difería en la línea 1, carácter 4: el
  `\r`. Para romper código a propósito: copia antes y restaura con `cp`, nunca
  con otro `sed`. Ya está en `CLAUDE.md`.
- **`grep -c $'\r$'` no cuenta los CR en Git Bash.** Dio "todas las líneas
  CRLF" en dos archivos de `pruebas/` que no tenían ni uno. Se cuentan con
  `tr -cd '\r' < archivo | wc -c`. El aviso de git `LF will be replaced by
  CRLF` sí era verdad: esos archivos estaban en LF. Al commitear da igual (git
  los normaliza con `core.autocrlf=true`); en `banco/`, no (`.gitattributes`).
- **Un script en segundo plano sigue aunque se corte el turno.** Uno de
  mutaciones dejó `src/bucle.ts` roto (`return true;`) hasta que acabó solo y lo
  restauró. Al volver de un corte, compara con la copia (`cmp`) antes de seguir.
- **Correr `HEAD` con `git stash` deja los cambios fuera mientras dura.** Copia
  aparte antes y avisa al usuario de que no toque `src/`. Al volver, `git stash
  pop` los devuelve en CRLF aunque estuvieran en LF: compáralos con
  `diff --strip-trailing-cr`.
- **El CI se lee con el navegador integrado** una vez que el usuario inicia la
  sesión de GitHub en el panel; sin ella, el repo privado da «Page not found».
  En la lista de Actions el texto no dice si una ejecución pasó: está en los
  `aria-label` («completed successfully», «failed»). El `…/checks/<id>/logs`
  redirige a un archivo de texto con firma que caduca; se lee con
  `javascript_tool` quitando los códigos de color.
- **En el registro, vitest solo nombra las pruebas lentas** (más de 300 ms) de
  un `describe` que pasa: no encontrar el nombre de una rápida no dice que no
  corriera. Mira el total.

**De antes, siguen valiendo** (lo demás ya vive en `CLAUDE.md`):

- **Una suspensión del equipo tumba la batería local, no solo el banco.**
  [MEDIDO el 17-09] Un `npm run todo` que cruzó una suspensión acabó con 3
  rojos, uno con un plazo de 30 s que marcó 29.050.496 ms. Se repite entera.
- **El aviso de una tarea en segundo plano da el código del envoltorio, no el
  del programa.** [VERIFICADO otra vez el 22-09] La batería salió con 1 y el
  aviso decía "exit code 0". Mira el archivo de salida.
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
- **La máquina:** 3,7 GB de RAM visibles; hoy la batería corrió con entre 498 y
  789 MB libres.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: qué provoca el aborto `0xC0000409` de `modelo.test.ts`, y si
  `d5e7a91` lo hace más probable.]** (§4.2)
- **[DESCONOCIDO: qué hace un segundo Ctrl+C mientras se corta un turno, en una
  terminal de verdad.]** Las demás teclas del chat se probaron a mano el 22-09
  (§1.4).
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
   git status -sb; git log --oneline -3   # limpio, sin "ahead"; arriba, el commit de este handoff
   npm run todo                            # 333 passed | 3 skipped (336), sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si sale el aborto de §4.2, corre `npx vitest run pruebas/modelo.test.ts` sola
   y repite la batería antes de tocar nada. Si `puntos.test.ts` sale en rojo por
   plazo, §4.1. Si falla otra cosa, para: el estado ya no es el de este
   documento.
2. **Empezar los hilos guardados** (§3.1), preguntando antes las tres cosas que
   quedan por decidir.
3. **Repetir el banco**, solo con el sí del usuario: gasta API y casi una hora.

Para probar algo del chat a mano: el usuario lo corre en **su** PowerShell
(`cd C:\Users\samuel\escuadron-v2` y `node dist/cli.js --dir trabajo/chat`) y
pega lo que sale; de la pestaña de terminal de la app no puede copiar. Un paso
por mensaje, diciendo si lleva Enter o no. `dist/` está al día; si se toca
`src/`, `npm run construir` antes (y en PowerShell, `npm.cmd`).

---

*22 de septiembre de 2026. Último commit con código: **`d5e7a91`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
