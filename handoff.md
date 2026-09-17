# Handoff — escuadron v2 (TypeScript)

**Cierre: 17 de septiembre de 2026.** El último que tocó `src/`: **`ad996d1`**,
el modo chat (§1.7). Detrás va el commit de este handoff, que no puede llevar
su propio hash. Rama `master`, sin stash.

**Subido con un sí del usuario:** `origin` es
`https://github.com/neonxzzproxzz-stack/escuadron-v2.git`, **privado**. El push
lleva `4eca903`, `ad996d1` y el de este handoff. **El CI de ese push NO se había
visto al escribir esto**: es lo primero que hay que mirar (§8). El último CI
verde visto es `pruebas #4`, sobre `746fdc9`, **Success** en los tres trabajos
(§1.6).

**No hubo compactación de contexto en la sesión que escribe esto.**

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO en …]** | De una pasada anterior, contra ese commit. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas permanentes, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia anterior:** `git log`; el handoff del 16-09 en
`git show c22c4c1:handoff.md` y el largo del 13-09 en `git show 3669ab7:handoff.md`.

---

## 1. Estado

### 1.1 Lo comprobado hoy — VERIFICADO

| Qué | Comando | Resultado |
|---|---|---|
| Repo | `git status --short` · `git stash list` | Los dos vacíos |
| Subido | `git ls-remote origin refs/heads/master` | `746fdc9` |
| Punto de partida, antes de tocar nada | `npm run todo` sobre `c22c4c1` | 314/314, sin `error TS`, código 0, 264 s, con 225 MB libres |
| Batería con los arreglos | `npm run todo` | **314 passed, 1 skipped (315)**, sin `error TS`, código 0, 142 s (115 s de pruebas). La saltada es la del permiso de ejecución, que en Windows no aplica. Corrida con el código de `746fdc9`; después solo cambiaron comentarios |
| CI | `pruebas #4` sobre `746fdc9` | Ubuntu 22.13: 315/315 · Ubuntu 24: 315/315 · Windows 24: 314/314 |
| **Batería con el modo chat (`ad996d1`)** | `npm run todo` | **326 passed, 2 skipped (328)**, sin `error TS`, código 0, 157 s, con 874 MB libres. Saltadas: el permiso de ejecución y el Ctrl+C por señal, las dos solo de Linux |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| **`dist/` DESFASADO** | fechas | `dist/comando.js` del 14-09 13:50; `src/comando.ts` del 17-09 00:41. **Construir antes de medir** |
| Máquina | | 225 MB de RAM libres al empezar, 481 MB al cerrar |

### 1.2 Qué hace el agente

Una línea por capacidad; el porqué está en §2 o en los comentarios del código.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo, `plan` gratis con
  cupo, aviso al acercarse al final, `terminar` que no cierra si lo escrito no
  se ejecutó, y cierre con la respuesta cuando el turno fue un saludo o una
  pregunta en la que **solo se miró**.
- **10 herramientas** (`src/herramientas.ts`), **caja** (`src/caja.ts`) y
  **media caja de Python** (`src/jaula.ts`).
- **Resolver ejecutables** (`src/comando.ts`): carpetas del proyecto antes que
  el PATH, `PATHEXT` en Windows, y **fuera de Windows se salta lo que no tiene
  permiso de ejecución** al buscar por nombre (nuevo hoy).
- **Modo chat** (`src/cli.ts`, `ad996d1`): varios mensajes en una misma
  conversación, y Ctrl+C que corta el turno en marcha sin cerrar el programa
  (§1.7).
- **Punto de retorno** (`src/puntos.ts`), **modo plan**, **reglas del proyecto**
  (`src/permisos.ts`, solo `deny`), **permiso solo para `borrar`**, **comandos
  guardados** (`src/comandos.ts`), **notas del proyecto** (`src/notas.ts`).
- **Proveedor** (`src/modelo.ts`): streaming, reintentos propios, `Retry-After`
  obedecido con techo de 5 min de espera **por paso**, y el razonamiento
  (`reasoning_content`) en pantalla con el evento `pensando`, sin volver al
  historial.
- **Tokens** (`src/uso.ts`): un hueco no es un cero; PARCIAL si falta un paso;
  precios solo de `ESCUADRON_PRECIOS`; y se dicen también al cortar con Ctrl+C
  y en la respuesta de texto.
- **`buscar` con regex** (`src/lectura.ts`) corre en otro hilo que se corta
  entero al acabarse el tiempo; la literal, en el mismo hilo.
- **Banco** (`medir.js`, `banco/`): 3 tareas con jueces probados.

### 1.3 Lo que cambió en esta sesión

| Archivo | Qué hace ahora | Commit |
|---|---|---|
| `handoff.md` del 16-09 | Subido: estaba solo en local | `c22c4c1` |
| `pruebas/desde-fuente.mjs` | Usa `registerHooks` si existe y, si no, `module.register` | `c523370` |
| `pruebas/desde-fuente-hilo.mjs` (nuevo) | La regla `.js` → `.ts` (`aTs`), compartida por las dos vías, y el `resolve` asíncrono que pide `module.register` | `c523370` |
| `pruebas/caja.test.ts` | "no puede lanzar otro programa" mira `ERR_ACCESS_DENIED` y `permission: 'ChildProcess'`; "ganan al PATH" crea `node.cmd` en Windows y `node` fuera; prueba nueva del permiso de ejecución, que se salta en Windows | `c523370` |
| `src/comando.ts` | `resolverEjecutable` salta, al buscar por nombre, lo que no pasa `accessSync(…, X_OK)` | `746fdc9` |
| `pruebas/caja.test.ts`, `pruebas/desde-fuente.mjs` | Solo comentarios: la fecha de las marcas `[medido]` pasa a "CI #1 del 14-09-2026" (decía 16-09, mal) | `4eca903` |
| 6 de `src/` y 4 de `pruebas/` | El modo chat y el corte del turno (§1.7) | `ad996d1` |

### 1.4 Qué no existe

| Falta | Consecuencia |
|---|---|
| Hilos guardados en disco | El chat vive en memoria: al cerrar el programa, la conversación se pierde (§3) |
| El plan a la vista en el chat | Se pinta cada `plan` como hasta ahora, en líneas sueltas; no hay una lista fija que se vaya tachando. No se pidió |
| Interfaz web | Solo terminal |
| Un muro contra código dirigido | Node lo sujeta el runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada |
| Tareas en segundo plano | Nada vive más de 120 s |
| Prueba automática de Ctrl+C | En Windows no se le puede mandar a un proceso de prueba. Probado a mano en una sesión anterior |
| Prueba en macOS | El trabajo de macOS es a mano y nunca se ha lanzado |

### 1.5 El banco

**La última tabla válida — [MEDIDO en `3613660`], N=5, DeepSeek V4.1 Flash
`:free` por Token Harbor.**

| Tarea | Acierta | Pasos (mediana) | Seg (med) | Tokens (med) |
|---|---|---|---|---|
| lectura | 5/5 | 7 | 122 | 61.407 |
| edicion | 5/5 | 6 | 176 | 75.283 |
| turnos | 5/5 | 15 | 361 | 105.511 |

**Es anterior a todo lo del 14-09 en adelante**, y hoy cambió además
`src/comando.ts`. La corrida del 14-09 para repetirla **no vale** (§4.1).

### 1.6 CI — [VERIFICADO: las cuatro ejecuciones leídas en GitHub]

`.github/workflows/pruebas.yml`. En cada push: Linux con Node 22.13.0 y con 24,
y Windows con 24. macOS solo a mano (Actions → pruebas → Run workflow).

| Ejecución | Commit | Ubuntu · 22.13 | Ubuntu · 24 | Windows · 24 |
|---|---|---|---|---|
| `#1` (14-09) | `df43579` | ❌ 17 fallan, 297 pasan | ❌ 1 falla, 313 pasan | ✅ 314 |
| `#2` | `c22c4c1` | ❌ 17 | ❌ 1 | ✅ 314 |
| `#3` | `c523370` | ❌ 1: la prueba nueva, en rojo **a propósito** | ❌ 1: la misma | ✅ 314 |
| `#4` | `746fdc9` | ✅ **315** | ✅ **315** | ✅ 314 (+1 saltada) |

**Los 17 de `#1` y `#2`, ninguno del agente** (leídos en el registro en bruto):

- **15, todo `cli.test.ts`, solo en 22.13.** `SyntaxError: The requested module
  'node:module' does not provide an export named 'registerHooks'`, desde
  `pruebas/desde-fuente.mjs:17`. Esa API existe desde **v22.15.0** [VERIFICADO
  en la documentación de Node, 16-09]: el hijo moría al cargar.
- **1 en 22.13, "no puede lanzar otro programa"** (`caja.test.ts`). La caja
  cortaba bien (`code: 'ERR_ACCESS_DENIED'`, `permission: 'ChildProcess'`, y el
  aviso "Esto lo paró la caja"), pero la prueba buscaba "--allow-child-process",
  que solo trae el mensaje de Node 24 [VERIFICADO en local con v24.15.0].
- **1 en las dos de Linux, "ganan al PATH".** La prueba creaba `node.cmd`, y
  fuera de Windows no se prueban extensiones: ganaba
  `/opt/hostedtoolcache/node/…/bin/node`. **El handoff del 16-09 suponía que era
  el permiso de ejecución, y era falso:** `resolverEjecutable` ni lo miraba.

**Lo que esto contesta de fuera de Windows:** en Linux, con Node 22.13 y 24,
pasa la batería entera. Eso incluye cortar el árbol de procesos por la rama
POSIX, `--permission` y la jaula de Python. [VERIFICADO: 315 pasan de 315, y el
resumen de GitHub no cuenta las saltadas, así que en Linux no se saltó ninguna.]

### 1.7 Modo chat — `ad996d1` [VERIFICADO en local; su CI no se había visto al cerrar]

**Qué es.** `node dist/cli.js --dir X` en una terminal (o `--chat`, que lo
fuerza también con la entrada redirigida): cada línea es un turno de la MISMA
conversación. `/salir` cierra; los `/comandos` guardados valen igual que en la
línea de órdenes; la cabecera sale una vez. Con un encargo en la línea de
órdenes todo sigue como antes: un turno y fuera.

| Ctrl+C… | Qué hace |
|---|---|
| con un turno en marcha | Lo corta: la petición al modelo (también en su espera de reintento), el `correr` con su árbol, o la pregunta de borrar. Pinta `■ Interrumpido` con lo gastado y la orden de deshacer, y vuelve al `>` |
| otra vez mientras se corta | Cierra el programa por `salirPorCtrlC` |
| en el `>` con texto escrito | Lo borra |
| en el `>` vacío | Avisa; un segundo Ctrl+C antes de 2 s cierra |

Lo escrito mientras trabaja se queda en cola y sale como el mensaje siguiente;
la pregunta de borrar solo acepta lo escrito después de hacerla. Al siguiente
mensaje, el modelo recibe una nota: le interrumpieron y lo hecho no está
verificado.

**Archivos:** `src/cli.ts` (el chat), `src/bucle.ts` (`senal`, `cancelado`, la
nota y no dejar dos mensajes de usuario seguidos), `src/modelo.ts` (la señal en
el stream y en las esperas), `src/caja.ts` y `src/herramientas.ts` (la señal
hasta `correr`), `src/eventos.ts` (el evento `cancelado`) y sus pruebas en
`pruebas/{caja,modelo,bucle,cli}.test.ts`.

**13 pruebas nuevas:**
- **9 del corte** (caja 2, modelo 2, bucle 5): **las 9 en rojo** contra el `src/`
  anterior con `git stash push -- src`, y en verde con el nuevo. En ese rojo,
  la de `npm start` dejó vivos el `npm` y su nieto al vencer el plazo con el
  código viejo; se cerraron a mano (`Stop-Process`, 2 procesos).
- **3 del chat por tubería** (turnos seguidos con memoria y cabecera única;
  `/salir` y `/comando` inexistente sin llamar al modelo; `/comando` guardado):
  **las 3 en rojo** contra el código anterior.
- **1, Ctrl+C por señal con el chat siguiendo después:** solo en Linux (en
  Windows `kill` no pasa por el manejador). **Nadie la ha visto correr, ni en
  rojo ni en verde**: la contestará el CI al subir.

**Sin demostrar:** las teclas en una terminal de verdad (todo el cuadro de
arriba salvo el corte por señal, §7); si el proveedor de aquí acepta dos
mensajes de usuario seguidos (§7); el banco con este código (gasta API).
`dist/` sin reconstruir.

---

## 2. Decisiones

### 2.1 De esta sesión

- **El gancho de las pruebas tiene dos vías en vez de subir el suelo.**
  `registerHooks` si existe (v22.15+), `module.register` si no (v20.6+), con la
  regla en un solo sitio. Probadas las dos en local: 15/15 cada una, forzando la
  segunda; y sin gancho, rojo con `ERR_MODULE_NOT_FOUND`. **Descartado:** subir
  `engines` a 22.15 (lo necesitan las pruebas, no el agente), subir el CI a 22.15
  (dejaría de probar el suelo, que es para lo que está ese trabajo) y usar solo
  `module.register` (obsoleto desde v25.9.0 y con aviso en tiempo de ejecución
  desde v26.0.0 [VERIFICADO en la documentación de Node, 16-09]).
- **Las pruebas miran el `code` y los campos de un error de Node, no su frase.**
- **Una prueba que crea un ejecutable usa el nombre de cada sistema**, con modo
  `0o755` fuera de Windows (lo pide el arreglo de abajo).
- **El permiso de ejecución solo se mira al buscar por nombre.** Una ruta
  directa sin permiso no se salta: ahí no hay otro que buscar, y un `EACCES` es
  la respuesta verdadera en vez de un "no está instalado".
- **El rojo antes que el arreglo, también cuando solo se ve en Linux:** la
  prueba se subió sola (`c523370`, rojo en `#3`) y el arreglo después
  (`746fdc9`). **Lo eligió el usuario** frente a subirlo todo junto.
- **Cada push se pidió al usuario en el chat.** Los dos arreglos de pruebas que
  ya existían se vieron en rojo en local rompiendo `src/` a propósito: sin
  `--permission`, y con el PATH antes que las carpetas del proyecto.
- **El mensaje de `c523370` dice "el ci del 16-09" y es el del 14-09.** No se
  reescribió (ya estaba subido); los comentarios del código sí se corrigieron.
- **Ctrl+C en el chat corta el turno, no el programa, "como Claude Code o
  mejor"** (decisión del usuario, 17-09). Lo que se añadió sobre Claude Code:
  el corte dice lo gastado y la orden de deshacer, y en el turno siguiente se
  le avisa al modelo de que le cortaron y de que lo hecho no está verificado.
  **Un Ctrl+C más mientras se corta sale del programa**, para que nada que no
  suelte deje a la persona atrapada.
- **Cortar no es un error:** evento propio (`cancelado`), en amarillo y sin la
  ✗ de los fallos. Un Ctrl+C con la pregunta de borrar delante tampoco cuenta
  como "no": contárselo así al modelo le mandaría a buscar otra vía.
- **El chat entra con `--chat`, o sin encargo con una terminal delante.** Sin
  encargo y con la entrada redirigida sigue saliendo con 2: la prueba de ese
  contrato no se tocó.
- **Un solo lector de líneas para toda la sesión.** Lo escrito mientras trabaja
  queda en cola y sale como el mensaje siguiente; la pregunta de borrar solo
  acepta líneas escritas DESPUÉS de hacerla.
- **Tras un turno que murió sin respuesta del modelo** (corte o fallo del
  proveedor), el mensaje nuevo se junta con el anterior en vez de dejar dos de
  usuario seguidos [SUPUESTO: hay plantillas que los rechazan; no se comprobó
  con Token Harbor, y la documentación actual de DeepSeek no dice nada].
- **La parte 2 del chat (el plan a la vista, tachándose) no se hizo:** el
  usuario pidió la 1 y anotar la 3.

### 2.2 De sesiones anteriores, siguen en pie

- **Las pruebas de la CLI lanzan el fuente, no `dist/`**, con
  `--experimental-transform-types` y `pruebas/desde-fuente.mjs`.
- **El techo de espera del proveedor es por PASO y sumando** (5 min).
- **La regex de `buscar`, en un `Worker`; la literal, no.** RE2 y el motor
  lineal de V8, descartados sin probar.
- **El razonamiento se enseña y no vuelve al modelo**, y no marca `emitido`.
- **Un texto sin herramientas cierra el turno si en el turno solo se miró**
  (`c136a29`). **Lo decidió el usuario sin medir antes**; coste en §4.2.
- **Las claves de Token Harbor y UnoRouter NO se rotan**, decisión del usuario
  el 14-09, aun estando expuestas en el chat de una sesión.
- **CI sin macOS en cada push**, por los minutos de un repo privado [SUPUESTO:
  los multiplicadores de GitHub siguen siendo ×2 Windows y ×10 macOS].

---

## 3. Qué falta, por prioridad

0. **Mirar el CI del push del chat y probarlo a mano en una terminal** (§1.7):
   lo que se hace con teclas no lo prueba ninguna prueba automática, y la
   prueba del Ctrl+C por señal solo la corre el CI de Linux.
1. **Repetir el banco** con el equipo despierto y **construyendo antes**:
   `dist/` está desfasado (§1.1) y `medir.js` se negaría. La tabla de §1.5 no
   describe el código actual. Gasta API y casi una hora: confirmar con el
   usuario.
2. **macOS, a mano**, si el usuario quiere gastar esos minutos: es lo único de
   la caja sin probar fuera de Windows y Linux.
3. **Hilos guardados en disco** (la parte 3 del chat, anotada por el usuario el
   17-09): que la conversación sobreviva al cerrar el programa y se pueda
   retomar. Hoy vive en memoria. Preguntas antes de construir: dónde se guarda
   (junto a los puntos, en `%LOCALAPPDATA%\escuadron\`, sería lo coherente),
   cómo se elige cuál retomar, y qué pasa si la carpeta cambió desde entonces
   (la skill: "cambiar la carpeta de trabajo abre hilo nuevo").
4. **El plan a la vista en el chat** (la parte 2): no pedida todavía.
5. **Menor:** el razonamiento se pinta entero (uno largo llenó la pantalla con
   ~20 líneas para borrar un archivo de 2), y a partir de la segunda línea sale
   pegado al margen en vez de alineado con `(piensa)`.

---

## 4. Bugs abiertos

### 4.1 El banco del 14-09 no midió nada útil

```
edicion  1   NO  NO  14  0  1  10878  -   (Error: Connection error.)
turnos   1-5 NO  NO  14  0  0  0      -   (Error: Connection error.)
total: 5/15 aciertan          exit=1 en 205315 s
```

- **Lo único válido:** `lectura`, 5/5, mediana **8 pasos** (antes 7: ruido con
  N=5), 72.516 tokens de mediana.
- **`edicion` y `turnos`:** 0/5, todas con `Connection error.` sin llegar a
  hablar con el modelo.
- **Causa [SUPUESTO]:** el equipo se suspendió durante la corrida (~57 h; eventos
  Kernel-Power 42/107 del 14-09 [MEDIDO el 16-09]).
- **Qué falta:** repetirlo con el equipo despierto y el resto de la máquina en
  reposo.

### 4.2 Abiertos de antes

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Pide aislamiento del sistema operativo, no listas |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`, si el modelo empieza leyendo sin llamar a `plan` y suelta un texto sin herramientas. [DESCONOCIDO: cuántas veces se salta DeepSeek el `plan`]. Lo diría el banco |
| **Ninguna prueba ve el 127 de Node 24** | Arreglado con `exitCode` [MEDIDO el 12-09], pero quitar el arreglo deja la batería en verde |
| **Una búsqueda sin coincidencias puede lanzar dos más** | Hasta ~15 s. Ya pasaba antes |
| **Una pregunta de permiso se contestó "no" sin Ctrl+C** | Una vez, el 14-09. No se repitió. [SUPUESTO: una tecla pulsada mientras trabajaba] |
| **Un `.env` en subcarpeta ignorada no entra en el punto** | Solo los secretos de la raíz |

---

## 5. Trampas

### 5.1 Nuevas de esta sesión

- **La suspensión del equipo también tumba la batería local, no solo el banco.**
  [VERIFICADO, 17-09] Un `npm run todo` lanzado a la 01:44 acabó a las 09:53
  con código 1: 3 rojos en `caja.test.ts`, uno con plazo de 30 s que marcó
  29.050.496 ms. Con el equipo despierto, esa suite pasó entera (88 + 1
  saltada) y la batería también (§1.1). Una batería que cruza una suspensión
  no vale: se repite entera.
- **Una interrupción del chat de Claude Code no mata lo lanzado en segundo
  plano:** esa batería siguió viva después.
- **En esta máquina no hay `gh` ni Claude in Chrome** [VERIFICADO: `gh: command
  not found`; `list_connected_browsers` devuelve `[]`]. El CI se lee en el
  navegador integrado de la app, con la sesión de GitHub iniciada **por el
  usuario** (entra con Google).
- **El registro en bruto de un trabajo** está en
  `github.com/neonxzzproxzz-stack/escuadron-v2/commit/<sha>/checks/<id del trabajo>/logs`
  y redirige a un blob de Azure en texto plano. Con la pestaña ahí, un `fetch`
  a github.com da `Failed to fetch`: vuelve antes a una página de github.com.
- **El resumen de GitHub no cuenta las pruebas saltadas:** Windows dice "314
  total" con 315 pruebas.
- **`javascript_tool` del navegador integrado corta a los 45 s.** Una espera
  larga se parte en varias llamadas.
- **El modo automático bloqueó `git push`** sin un sí del usuario en el chat.
  Con el sí, pasó.
- **En Windows, `import` de una ruta absoluta necesita `file:///C:/…`**; con
  `C:/…` da `ERR_UNSUPPORTED_ESM_URL_SCHEME`.
- **Simular Linux con `Object.defineProperty(process, "platform", …)`** sirve para
  la rama de extensiones de `resolverEjecutable`, no para el permiso de
  ejecución: en Windows `X_OK` se porta como `F_OK`.

### 5.2 De la sesión anterior

- **El aviso de una tarea en segundo plano dice el código del comando que la
  envuelve, no el del programa.** Guarda el código en el archivo de salida.
- **Un `.zip` de registros de GitHub de 22 bytes está vacío.** Pasa si se
  descarga con una re-ejecución en marcha.
- **Subir workflows pide permiso aparte** (`workflow` scope). Se arregló borrando
  la credencial `git:https://github.com` del Administrador de credenciales y
  entrando por el navegador.
- **Node no arranca `src/` solo borrando tipos:** `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`
  en `bucle.ts:242`. De ahí `pruebas/desde-fuente.mjs`.
- **El primer mensaje de usuario no es el encargo tal cual:** el bucle lo
  encuadra como `Carpeta de trabajo: …\n\nMensaje del usuario: …`.
- **En la consola de Windows, Ctrl+C con texto seleccionado copia** en vez de
  cortar, y una tecla pulsada mientras el agente trabaja puede contestar la
  pregunta de permiso.
- Las de antes siguen en `CLAUDE.md`.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `medir.js` | El `.env` de la carpeta desde la que se lanza la CLI. Al banco se le pasan con `node --env-file=.env` |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional. Sin ella no hay columna de dinero |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

- **`escuadron-v2\.env`** existe, git lo ignora y nunca entró en un commit
  [MEDIDO el 16-09: `git check-ignore`, `git log --all -- .env` vacío]. Lo
  activo es DeepSeek por Token Harbor.
- **En el historial no había ninguna clave real** [MEDIDO el 16-09, sobre los 42
  commits de entonces; la única coincidencia es una de mentira en
  `pruebas/caja.test.ts`]. Los 2 commits de hoy solo tocan pruebas y
  `src/comando.ts`.
- **`medir.js` no lee el `.env` por su cuenta:** sin `OPENAI_API_KEY` en el
  entorno copia `NVIDIA_API_KEY_MUSE` de `..\escuadron\.env` y mide NVIDIA sin
  avisar. La cabecera de la tabla dice qué modelo midió: míralo.
- **Puntos de retorno y comandos guardados:** `%LOCALAPPDATA%\escuadron\`.
- **GitHub:** `origin` privado; git guarda la sesión con Git Credential Manager.
  La sesión web está en el navegador integrado de la app, no en Chrome.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: cuánto acierta el agente con el código de hoy.]** El banco del
  14-09 no vale.
- **[DESCONOCIDO: cuántas veces empieza DeepSeek un encargo sin llamar a
  `plan`.]** De eso depende que el cierre por texto corte encargos a medias.
- **[DESCONOCIDO: si la caja, la jaula de Python y cortar el árbol aguantan en
  macOS.]** En Linux, sí (§1.6).
- **[DESCONOCIDO: qué cabeceras de espera mandan de verdad los proveedores.]**
  `Retry-After` solo se ha visto contra un servidor de mentira.
- **[DESCONOCIDO: si DeepSeek manda el razonamiento en `reasoning_content` o en
  `reasoning`.]** Que lo manda, sí [MEDIDO por el usuario, 14-09].
- **[DESCONOCIDO: a qué se deben los segundos de más del banco]** y **[si el
  hilo de `buscar` los cambia]**.
- **[DESCONOCIDO: si el 127 de Node 24 se puede provocar sin un proveedor de
  verdad.]** Contra `127.0.0.1` no sale.
- **[DESCONOCIDO: si el chat se porta bien con las teclas en una terminal de
  verdad]:** Ctrl+C a mitad de turno, en el `>` con y sin texto, con la
  pregunta de borrar delante, las flechas y lo escrito mientras trabaja.
  Ninguna prueba automática tiene una terminal; hay que probarlo a mano.
- **[DESCONOCIDO: si el proveedor de aquí acepta dos mensajes de usuario
  seguidos.]** El código los evita igual (§2.1).

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la máquina en reposo
   y **sin que se suspenda** (§5.1):

   ```
   cd C:\Users\samuel\escuadron-v2
   git status --short; git log --oneline -3     # limpio; arriba, el commit de este handoff y ad996d1
   npm run todo                                  # Tests 326 passed | 2 skipped (328), sin "error TS"
   node banco/lectura/comprobar.js               # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si no da eso, para: el estado ya no es el de este documento.
2. **El CI del push del chat** (Actions → la ejecución sobre el commit de este
   handoff): tiene que dar Ubuntu 22.13 y 24 con 328/328, y Windows 326 + 2
   saltadas (el resumen de GitHub no las cuenta). Si la del Ctrl+C por señal
   falla en Linux, es la única que nadie había visto correr.
3. **Probar el chat a mano en una terminal** (§7): `npm run construir` y luego
   `node dist/cli.js --dir <una carpeta de prueba>`.
4. **Construir y repetir el banco** con el equipo despierto:
   `node --env-file=.env medir.js 5`. Comparar con §1.5. Gasta API y casi una
   hora: confirmar antes con el usuario.
5. **macOS a mano** (Actions → pruebas → Run workflow), si el usuario acepta el
   coste en minutos.
6. **Hilos guardados** (§3.3), con sus preguntas antes.

---

*Cierre: **17 de septiembre de 2026**. El último que tocó `src/`: **`ad996d1`**,
el modo chat, subido junto con este handoff. El último CI verde visto es el de
`746fdc9`; **el de este push, pendiente de mirar** (§8.2).*
