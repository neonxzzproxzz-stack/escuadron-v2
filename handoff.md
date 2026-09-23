# Handoff — escuadron v2 (TypeScript)

**23 de septiembre de 2026, madrugada.** Último commit con código:
**`8ece607`** (los hilos guardados). Encima solo van commits de documentación.
Rama `master`, árbol limpio y sin stash antes de ese commit [VERIFICADO:
`git status --short` y `git stash list` vacíos]. **Sin subir:** `origin/master`
está en `f0b471f`; `8ece607` y este handoff solo existen en local. El cierre no
pidió push, y cada push lleva un sí del usuario (`CLAUDE.md`).

**No hubo compactación de contexto en la sesión que escribe esto** (22-09 de
~15:00 a 00:10; la conversación entera siguió en contexto).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia:** `git log`; el handoff anterior, `git show f0b471f:handoff.md`. El
porqué de cada cambio de código está en su mensaje de commit.

---

## 1. Estado

### 1.1 Comprobado en esta sesión

| Qué | Comando | Resultado |
|---|---|---|
| Repo al cerrar | `git status --short` · `git stash list` · `git log` | Limpio y sin stash. `8ece607` es el último commit con código; encima, solo documentación |
| Lo que cambió en la sesión | `git diff --stat 0654d1d..8ece607` | 9 archivos, 1.198 líneas añadidas y 178 quitadas. Código en `d5e7a91` y `8ece607`; lo demás, documentación |
| Batería, con el código de `8ece607` | `npm run todo` | **359 pasan, 3 saltadas (362)**, 12 archivos, sin `error TS`, código 0, 208 s, 409 MB libres |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| `dist/` al día | fechas | Construido el 23-09 a las 00:05; el último cambio de `src/`, a las 00:00 |
| Banco | `ESCUADRON_MODELO=nvidia/nemotron-3-ultra-550b-a55b node medir.js 5`, en Git Bash | **15/15 aciertan**, con el código de `f0b471f` (§1.7) |
| Chat a mano | `node dist/cli.js --dir trabajo/chat`, en la PowerShell del usuario | Cuatro de las cinco filas de Ctrl+C (§1.4) |

**CI** [VERIFICADO, leído en GitHub con el navegador integrado]: `pruebas #7`
(`2366204`, con el código de `d5e7a91`) y `#9` (`8c8edbd`) en verde en los tres
trabajos: Ubuntu 22.13 y 24, 336/336; Windows 24, 333 pasan y 3 saltadas.
`#8`, una rama de usar y tirar con el `cli.ts` viejo, en rojo a propósito (§1.5).
**[DESCONOCIDO: qué dio el CI de `f0b471f`]**, que sí se subió; no se miró.
**`8ece607` no ha pasado por el CI.**

### 1.2 Qué hace el agente

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo, `plan` gratis con
  cupo, aviso al acercarse al final, `terminar` que no cierra si lo escrito no
  se ejecutó, cierre con la respuesta cuando en el turno solo se miró, y corte
  del turno por señal.
- **Modo chat** (`src/cli.ts`): varios mensajes en una conversación; Ctrl+C
  corta el turno y no el programa; al cortar solo dice que algo quedó en el
  disco si se ejecutó algo que escribe (`pudoTocar`).
- **Hilos guardados** (`src/hilos.ts`, nuevo): la conversación se guarda al
  acabar cada turno y `--seguir` la retoma en otro proceso (§1.4).
- **10 herramientas** (`src/herramientas.ts`), **caja** (`src/caja.ts`),
  **media caja de Python** (`src/jaula.ts`), **resolver ejecutables**
  (`src/comando.ts`).
- **Punto de retorno** (`src/puntos.ts`), **modo plan**, **reglas del proyecto**
  (`src/permisos.ts`, solo `deny`), **permiso solo para `borrar`**, **comandos
  guardados** (`src/comandos.ts`), **notas del proyecto** (`src/notas.ts`).
- **Proveedor** (`src/modelo.ts`): streaming, reintentos, `Retry-After` con
  techo por paso, y el razonamiento como evento `pensando`, sin volver al
  historial. Lo que evita que parta la respuesta en pantalla es `pensadoTarde`,
  en `src/cli.ts`.
- **Tokens** (`src/uso.ts`): un hueco no es un cero; PARCIAL si falta un paso;
  precios solo de `ESCUADRON_PRECIOS` (sin precio de caché: §4.4).
- **Banco** (`medir.js`, `banco/`): 3 tareas con jueces probados.

### 1.3 Lo que cambió en esta sesión

**`d5e7a91`** — `src/cli.ts` (`pensadoTarde`; la frase del disco con
`pudoTocar`), `src/bucle.ts` (`tocados` por turno, `pudoTocar`,
`pudoTocarAlCortar()`) y `src/eventos.ts` (`cancelado` lleva `pudoTocar`). El
detalle, en su mensaje de commit y en las reglas de `CLAUDE.md`.

**`8ece607`** — los hilos:

| Archivo | Qué hace ahora |
|---|---|
| `src/hilos.ts` (nuevo) | `carpetaDeHilos`, `idNuevo`, `guardarHilo` (valida y escribe por temporal + `rename`), `leerHilo` (id por lista blanca, forma con zod, `historialRoto`; no lanza, devuelve el motivo), `hilosDe` (los de una carpeta, el más reciente primero), `mismaCarpeta` (sin mayúsculas en Windows) |
| `src/bucle.ts` | `EstadoDeConversacion` (mensajes sin el de sistema + `corte`), `estado()` (null antes del primer turno y a mitad de uno) y `retomar()` (solo antes del primer turno y con historial válido) |
| `src/cli.ts` | `--seguir`, `--hilo <id>`, `--hilos`; guarda al acabar cada turno del chat y del encargo suelto; al cerrar dice la orden para seguir; valida el hilo antes de pedir la clave |

Pruebas nuevas en `pruebas/{hilos,bucle,cli}.test.ts` (§1.5).

### 1.4 El chat y los hilos, en concreto

`node dist/cli.js --dir X` en una terminal, o `--chat`. Cada línea es un turno;
`/salir` cierra. Con encargo en la línea de órdenes, un turno y fuera.

| Ctrl+C… | Qué hace | Probado |
|---|---|---|
| con un turno en marcha | Lo corta, pinta `■ Interrumpido.` con lo gastado y vuelve al `>`. "Lo hecho hasta el corte sigue en el disco" solo si ejecutó algo que escribe | **Sí**: a mano el 22-09 con `d5e7a91` (dos cortes esperando al modelo: sin la frase, `tokens: no se sabe…`, `0 pasos`) y por señal en el CI de Linux |
| otra vez mientras corta | Cierra por `salirPorCtrlC`, con la misma condición para la frase | **No a mano**: el corte es casi instantáneo y el segundo cae en el `>`. `salirPorCtrlC` sí, por el Ctrl+C de un encargo suelto en el CI de Linux |
| en el `>` con texto escrito | Lo borra | **Sí**, a mano el 22-09 (lo vio el usuario) |
| en el `>` vacío | Avisa; otro antes de 2 s cierra | **Sí**, a mano el 22-09: separados, avisa dos veces; seguidos, cierra sin la línea roja. El código de salida (0) no se miró |
| en la pregunta `[s/N]` | Corta sin borrar y no cuenta como "no" | **Sí**, a mano el 22-09: sin la frase, `basura.txt` intacto y sin punto creado [VERIFICADO: `ls` y `--puntos`] |

**Hilos:** `--seguir --dir X` retoma el último de esa carpeta; `--hilo <id>` uno
concreto; `--hilos` los lista. Se guardan en `%LOCALAPPDATA%\escuadron\hilos\`
al acabar cada turno. **Solo probados contra el proveedor de mentira de las
pruebas; con un modelo de verdad, no.**

Visto una vez en la prueba a mano [MEDIDO el 22-09, en la terminal del usuario]:
el mensaje tras un corte llegó junto al cortado y el modelo lo entendió; leyó
`no me borres` dentro de un archivo y lo trató como información, no como orden;
y el razonamiento para decidir `plan` + `listar` ocupó ~25 líneas en pantalla.
4.2 (la respuesta partida) no se vio a mano: ese "hola" llegó sin razonamiento.

### 1.5 Las pruebas de esta sesión

- **`d5e7a91`, 8 nuevas y una aserción más:** las 7 que corren en Windows,
  vistas en rojo contra el código sin arreglar; las de `pudoTocar` y `tocados`,
  además, rompiendo cada pieza (4 roturas). Las 2 del Ctrl+C por señal, en rojo
  en el CI #8, cada una por su frase.
- **`8ece607`, 26 nuevas** (15 del almacén, 6 del bucle, 5 de la CLI). **24 se
  vieron en rojo antes del código**; las 15 del almacén, solo porque el módulo
  no existía. **Dos se escribieron después y solo se vieron en rojo rompiendo el
  código:** la de `estado()` a mitad de turno (rotura B4) y la de `--seguir` con
  `--hilo` a la vez, reescrita (C3). **13 roturas a propósito, una por vez, las
  13 en rojo** [VERIFICADO]. La C1 (el chat no guarda), repetida sola, tumba
  solo su prueba; en el lote tumbó dos más. **[DESCONOCIDO: por qué.]** El
  registro de aquel lote se sobrescribió, y los 339 MB libres se midieron
  después, no durante.
- **Lo que ninguna prueba mira:** que un hilo se escriba de verdad de golpe (la
  prueba solo comprueba que no quede el temporal), y los permisos del archivo.

### 1.6 Qué no existe

| Falta | Consecuencia |
|---|---|
| Borrar hilos viejos | Se acumulan en `%LOCALAPPDATA%\escuadron\hilos\` sin límite |
| Permisos propios de los hilos | En Linux quedan con los permisos por defecto; guardan lo que el agente leyó y lo que escribiste |
| Dos terminales con el mismo hilo | Gana el último que guarda |
| Un pintor que se pueda importar | `cli.ts` arranca `main()` al cargarse: lo que pinta solo se prueba lanzando la CLI, y un Ctrl+C solo en Linux |
| Interfaz web, tareas en segundo plano, plan a la vista | Solo terminal; nada vive más de 120 s; cada `plan` en líneas sueltas |

### 1.7 El banco

**La tabla de referencia — [VERIFICADO el 22-09, 22:33-22:55], N=5,
`nvidia/nemotron-3-ultra-550b-a55b` gratis por NVIDIA NIM, código de
`f0b471f`, 23 minutos:**

| Tarea | Acierta | Cierra | Pasos (mediana) | Seg (med) | Tokens (med) | Lotes |
|---|---|---|---|---|---|---|
| lectura | 5/5 | 5/5 | 8 (6, 6, 8, 8, 8) | 77 | 66.071 | 4 |
| edicion | 5/5 | 5/5 | 11 (7, 9, 11, 12, 13) | 69 | 114.195 | 0 |
| turnos | 5/5 | 5/5 | 6 (6, 6, 6, 8, 11) | 78 | 55.283 | 0 |

- **«Cierra» es la columna de `medir.js`: que el turno no se agotó.** Un cierre
  por texto también cuenta (`CLAUDE.md`, «Medir»). Lo que dice que el encargo se
  hizo es «acierta».
- **Solo se compara con el mismo modelo y proveedor.** La tabla vieja
  (`3613660`, DeepSeek V4.1 Flash por Token Harbor: 7, 6 y 15 pasos) es de otro
  modelo, y el 22-09 por la noche no se pudo repetir porque ese proveedor estaba
  saturado (§5). **[DESCONOCIDO: si a otra hora contesta.]**
- **En `edicion` el freno de `terminar` saltó 5 de 5**: el modelo quiso cerrar
  sin ejecutar lo que editó (`terminar×5` en la lista de herramientas de esa
  tarea; `terminar` solo sale ahí cuando se frena, `src/bucle.ts`). El esquema de
  `terminar` ya lo avisa.
- **Casi no agrupa herramientas:** 0 lotes en `edicion` y `turnos`. Cada lectura
  es un paso.
- **15/15 deja al banco sin margen**: ya no puede decir si un cambio mejora el
  acierto, solo si ahorra pasos o tokens.

**Lo que cuesta el suelo:** un "hola" en el chat, **3.542 tokens** (3.530 de
entrada, 12 de salida, 3.072 de caché) [MEDIDO el 22-09 por el usuario, con
DeepSeek por Token Harbor]. Casi todo es el prompt de sistema.

---

## 2. Decisiones de esta sesión

- **El razonamiento que llega con la respuesta a medias se guarda y sale
  detrás.** Descartado pintarlo por stderr (en una terminal va a la misma
  pantalla) y tirarlo (la regla es que se enseña).
- **`tocados` es del turno; "sigue en el disco" depende de `pudoTocar`**, no de
  `tocados` (no ve lo que escribe `correr`) ni del punto (sin git no hay).
  Descartado lo que proponía el handoff de la mañana: mirar solo `tocados`.
- **El rojo de Linux, con una rama de usar y tirar** (`bf05206`, borrada) y no
  con dos pasos en `master`, porque el arreglo ya estaba subido. Lo aceptó el
  usuario ("lo que sea mejor").
- **Banco antes que hilos** (reevaluado a petición del usuario): no se sabía si
  el agente funcionaba con el código de hoy, y construir encima de eso era
  construir sobre un DESCONOCIDO.
- **Medir con NVIDIA gratis y otro modelo** en vez de DeepSeek. Token Harbor
  tardaba 65-105 s por respuesta y el DeepSeek de NVIDIA no contestaba. Pagar
  la API (~0,08-0,16 $ el banco, estimado) quedó fuera: el usuario dijo que se
  había quedado sin dinero («token harbor me kede sin money») y pidió
  alternativas gratis. El precio de esto: la tabla nueva no se compara con la
  vieja.
- **Los hilos:**
  - **Se guarda solo al acabar el turno**, salga como salga; `estado()` es null
    a mitad de turno. Descartado guardar a mitad: una llamada sin su `tool` es
    un 400 al retomar.
  - **Lo leído de disco se valida entero** (id por lista blanca, forma con zod,
    `historialRoto`). Un `system` en el archivo se rechaza: serían instrucciones
    colándose por la puerta de atrás.
  - **Un hilo es de su carpeta**; en otra se rechaza diciendo de cuál es.
    Comparación sin mayúsculas en Windows.
  - **Sin el mensaje de sistema**: se rehace en cada turno con las notas y el
    modo de ahora.
  - **Sin filtrar secretos por contenido al guardar**: el proyecto decide qué es
    secreto por el nombre del archivo (`src/lectura.ts`), y los `.env` ya llegan
    tapados. Lo que el usuario pegue en el chat se guarda en claro; se aceptó a
    sabiendas.
  - **También se guarda el encargo suelto**, para que `--seguir` lo continúe.
  - **`--seguir` y `--hilo` a la vez se rechazan**; todo se valida antes de
    pedir la clave, como `--pasos`.
  - **El motor solo exporta y retoma; guardar es cosa de la CLI** (`hilos.ts`
    aparte). `carpetaDeHilos` no se comparte con puntos ni comandos, por lo mismo
    que ellos (el porqué está en `src/comandos.ts`).
- **Código y documentación en commits aparte.** `8ece607` se commiteó en el
  cierre para que este handoff pudiera citar su hash.
- **De sesiones anteriores siguen en pie** las que ya son reglas en `CLAUDE.md`,
  y estas, que son del usuario: **las claves de Token Harbor y UnoRouter no se
  rotan** (14-09); un texto sin herramientas cierra si solo se miró (`c136a29`,
  sin medir); y macOS no corre en cada push.

---

## 3. Qué falta, por prioridad

1. **Subir `8ece607` y mirar el CI**, con el sí del usuario: los hilos no han
   pasado por Linux.
2. **Probar los hilos con un modelo de verdad**: decirle algo en el chat,
   cerrar, `--seguir`, y preguntarle qué se le dijo. 2 llamadas. Con Token
   Harbor tardan; con NVIDIA la CLI necesita la clave en el `.env`, y la pone el
   usuario.
3. **Los fallos pequeños de §4.3 y §4.4**, cada uno con su prueba en rojo, y
   el comentario de `medir.js:16` (§4.5).
4. **Tareas más difíciles para el banco**: con 15/15 no hay margen. Una tarea
   en la que hoy falle es lo que dirá si un cambio hace mejor al agente.
5. **Eficiencia**, medible con el banco gratis: el freno de `terminar` 5/5 en
   `edicion` y los 0 lotes (§1.7).
6. **Los hilos, lo que falta** (§1.6): permisos solo para el dueño, borrar
   viejos, dos terminales.
7. **Menor:** el segundo Ctrl+C mientras corta, a mano; el plan a la vista; el
   razonamiento largo (~25 líneas); macOS a mano (Actions → Run workflow), si el
   usuario acepta los minutos.

---

## 4. Bugs abiertos

### 4.1 El aborto nativo en `modelo.test.ts`

```
Error: Worker exited unexpectedly with exit code 3221226505 during started state
while running test file C:/Users/samuel/escuadron-v2/pruebas/modelo.test.ts
```

- **Qué es:** `0xC0000409`, un aborto nativo del proceso de vitest. Las
  pruebas de esa suite que no llegaron a correr entran en el total, pero ni como
  pasadas ni como falladas (`Tests 316 passed | 2 skipped (331)`); el resumen
  dice `Test Files 10 passed (11)` y `Errors 1`.
- **Cuándo** [VERIFICADO]: 2 de 6 baterías con `d5e7a91` o posterior (con 535 y
  501 MB libres); las otras 4, verdes con 409 a 789 MB. El código de antes de
  `d5e7a91` (`0654d1d`): 3 de 3 verdes (498, 705 y 720 MB). La suite sola: 37/37
  en 6,6 s.
- **Causa [DESCONOCIDO].** [SUPUESTO] no es solo la RAM: hubo una verde con
  409 MB, pero la RAM se midió una vez antes de cada batería, no durante. Sin
  probar: si lo favorecen las pruebas que lanzan procesos, o el fallo de libuv
  de Node 24 en Windows (esa suite levanta servidores HTTP).
- **Si sale:** la suite sola y la batería otra vez; sin tocar código.

### 4.2 `medir.js` murió con 127 y sin decir nada

```
  #   acerto  cerro   pasos  toco   lotes  seg    tokens
  ──────────────────────────────────────────────────────
EXIT=127
```

- **Cuándo** [VERIFICADO]: 22-09, `node --env-file=.env medir.js 5` contra Token
  Harbor, a los 170 s de empezar (21:38:02 → 21:40:52), en la primera corrida de
  `lectura`. Tras la cabecera de la tabla, nada: ni una fila ni un error, con
  stdout y stderr al mismo archivo.
- **Qué se probó:** la misma corrida con un guion que apunta cada evento según
  pasa: acabó bien (acertó, 9 pasos, 842 s). A los 170 s, esa corrida estaba
  esperando al modelo. `medir.js` sale con `exitCode`, no con `process.exit()`.
- **No se repitió** en el banco de NVIDIA (15 corridas, código 0).
- **El 127 es el `$?` de Git Bash.** **[DESCONOCIDO: si es el código real o
  solo el byte bajo de un código de Windows más largo.]** El 127 del 12-09
  (`process.exit()` tras HTTP) se midió en PowerShell, así que no se puede dar
  por el mismo fallo.
- **Causa [DESCONOCIDO].** [SUPUESTO] un fallo nativo durante una petición HTTP.
- **Qué falta:** que `medir.js` apunte cada evento según pasa, para que otra
  muerte así diga dónde. No está hecho.

### 4.3 Tras un corte, al modelo se le dice que algo sigue en el disco aunque no se hiciera nada

`TRAS_UN_CORTE.usuario` (`src/bucle.ts:276`) dice siempre "Lo que llegaste a
hacer sigue en el disco". Es el pariente de lo arreglado en `d5e7a91`, pero
dicho al modelo. Se vio en la prueba a mano: tras un corte que solo esperaba al
modelo, el turno siguiente lo llevó. Ese modelo no se confundió (una vez).
Arreglo probable: la condición de `pudoTocar` del turno cortado.

### 4.4 `ESCUADRON_PRECIOS` no tiene precio de caché

`Precio` (`src/uso.ts:121`) solo tiene `entrada` y `salida`. Con un proveedor
que cobra la caché aparte (DeepSeek: 0,003 $ frente a 0,15 $ el millón fuera de
hora punta), el coste que se enseña sale inflado, unas 3 veces con el reparto
de hoy [SUPUESTO: calculado, no medido con una factura].

### 4.5 Abiertos de antes

| Qué | Estado |
|---|---|
| **Rojo falso por carga en `puntos.test.ts`** | `Test timed out in 30000ms` con poca RAM; sola pasa (35/35). No salió en esta sesión |
| **No hay muro contra código dirigido** | Node lo sujeta el runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada. Pide aislamiento del sistema operativo |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`. En el banco del 22-09 no dejó ninguno a medias: 15/15 **aciertan**. Que «cierren» 15/15 no lo dice: un cierre por texto también cuenta |
| **El comentario de `medir.js:16` no dice la verdad sobre «cerro»** | Dice que es haber llamado a `terminar`; el código solo mira que el turno no devuelva `null`, y una `charla` devuelve su texto (`src/bucle.ts:656`). Pendiente de código |
| **Una búsqueda sin coincidencias puede lanzar dos más** | Hasta ~15 s |
| **Un `.env` en subcarpeta ignorada no entra en el punto** | Solo los secretos de la raíz |

---

## 5. Trampas nuevas

Lo permanente ya está en `CLAUDE.md` (`sed -i` y los CR, leer el CI con el
navegador, el aborto de vitest, `medir.js` y las fechas tras un checkout, la
rama de usar y tirar). Aquí, lo de esta sesión que no es una regla:

- **Token Harbor saturado** [VERIFICADO el 22-09, ~22:10]: 64,6 s y 105,0 s
  para contestar "hola" (88 tokens). Una corrida de `lectura` duró 842 s, casi
  todo esperando. Con un proveedor así el banco mide la cola, no el agente.
- **NVIDIA NIM gratis, una petición por modelo con una herramienta** [VERIFICADO
  el 22-09, ~22:25]: `nemotron-3-super-120b-a12b` 1,9 s, `nemotron-3-ultra-550b-a55b`
  2,8 s, `nemotron-3.5-lightning-30b-a3b` 6,9 s, `gpt-oss-20b` 8,6 s y
  `z-ai/glm-5.3` 10,5 s, todos llamando a la herramienta.
  `deepseek-ai/deepseek-v4.1-flash`, `z-ai/glm-5.3-flash` y `moonshotai/kimi-k3`,
  sin respuesta en 45-180 s. `moonshotai/kimi-k2.6`: `HTTP 404 … Not found for
  account`. Una clave inventada da `403 Authorization failed` en 0,4 s, y con
  `NVIDIA_API_KEY_MUSE` el banco de nemotron corrió, así que la clave vale.
  [SUPUESTO] que lo que se cuelga es cola: también puede ser que ese modelo no
  esté disponible para la cuenta.
- **Si una corrida del banco muere, no se ve nada**: `medir.js` imprime la fila
  al acabar cada corrida.
- **El usuario suele mandar a segundo plano los comandos largos.** Para esperar,
  un `until grep -q … archivo; do sleep 2; done` en segundo plano, no un
  `sleep N; cat` (el entorno lo bloquea).
- **De antes, siguen valiendo:** una suspensión tumba la batería y el banco; el
  aviso de una tarea en segundo plano da el código del envoltorio, no el del
  programa; `import` de ruta absoluta en Windows necesita `file:///C:/…`.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`; `medir.js` solo si están en el entorno | El `.env` de la carpeta desde la que se lanza la CLI: `escuadron-v2\.env`, con DeepSeek V4.1 Flash `:free` por Token Harbor |
| `NVIDIA_API_KEY_MUSE` | `medir.js`, cuando no hay `OPENAI_API_KEY` en el entorno | `..\escuadron\.env`. Con ella, `medir.js` va a NVIDIA con `nemotron-3-super-120b-a12b` salvo que se pase `ESCUADRON_MODELO` |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional (§4.4) |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

- **Datos de la aplicación:** puntos, comandos e hilos en
  `%LOCALAPPDATA%\escuadron\{puntos,comandos,hilos}`.
- **[DESCONOCIDO: si la cuenta de Token Harbor sigue sirviendo.]** El usuario
  dijo que se quedó sin dinero ahí; aun así contestó a las sondas del 22-09.
- **El 22-09 el usuario pegó en el chat una clave de NVIDIA** (`nvapi-…`). Se le
  recomendó regenerarla. No se copió a ningún archivo. **[DESCONOCIDO: si es de
  la misma cuenta que `NVIDIA_API_KEY_MUSE`, y si se regeneró.]**
- **GitHub:** `origin` privado, con Git Credential Manager. Para leer el CI, el
  usuario inicia la sesión de GitHub en el panel del navegador de la app.
- **La máquina:** 3,7 GB de RAM; en la sesión, 339-789 MB libres.

---

## 7. Preguntas abiertas

Las de los bugs (el aborto, el 127) están en §4.

- **[DESCONOCIDO: si los hilos funcionan con un modelo de verdad]** y en Linux.
- **[DESCONOCIDO: si el agente acierta en tareas más difíciles que las del
  banco.]** Con estas, 15/15.
- **[DESCONOCIDO: si con otro modelo el freno de `terminar` salta igual en
  `edicion`.]** Con nemotron-ultra, 5/5.
- **[DESCONOCIDO: qué hace un segundo Ctrl+C mientras se corta un turno, en una
  terminal de verdad.]**
- **[DESCONOCIDO: si el proveedor acepta dos mensajes de usuario seguidos]**; el
  código los evita igual.
- **[DESCONOCIDO: si la caja, la jaula de Python y cortar el árbol aguantan en
  macOS.]** En Linux, sí.
- **[DESCONOCIDO: qué cabeceras de espera mandan de verdad los proveedores.]**
- **[DESCONOCIDO: qué dio el CI de `f0b471f`.]**

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la máquina en reposo:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -4   # limpio; por encima de 8ece607, solo documentacion; "ahead" si no se subio
   npm run todo                            # 359 passed | 3 skipped (362), sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si sale el aborto de §4.1, la suite sola y la batería otra vez. Si falla otra
   cosa, para: el estado ya no es el de este documento.
2. **Subir, con el sí del usuario, y mirar el CI de `8ece607`** (§3.1).
3. **Probar los hilos con un modelo de verdad** (§3.2). Si falla, pedir la
   salida literal y reproducirlo con una prueba antes de tocar nada.
4. **§4.3 y §4.4**, cada uno con su prueba en rojo primero.
5. **Tareas más difíciles para el banco** (§3.4), y medirlas con
   `ESCUADRON_MODELO=nvidia/nemotron-3-ultra-550b-a55b node medir.js 5` en Git
   Bash (en PowerShell, `$env:ESCUADRON_MODELO='…'; node medir.js 5`), sin
   `OPENAI_API_KEY` en el entorno. No cobra y tardó 23 minutos la única vez;
   **[DESCONOCIDO: cuánto cupo tiene la cuenta de NVIDIA.]**

---

*23 de septiembre de 2026. Último commit con código: **`8ece607`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
