# Handoff — escuadron v2 (TypeScript)

**23 de septiembre de 2026, noche.** Último commit con código: **`8bbdf39`**
(la sesión compartida, el servidor y la ventana). Encima, solo este handoff.
Rama `master`. **Sin subir:** `origin/master` sigue en `f0b471f`; `8ece607` (los
hilos), lo de hoy y este handoff solo existen en local. Cada push lleva un sí del
usuario (`CLAUDE.md`).

**No hubo compactación de contexto en la sesión que escribe esto** (23-09 por la
noche; la conversación entera siguió en contexto).

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Desde hoy existe la primera versión: `node dist/app.js --dir X` abre
una ventana negra de chat con Edge en modo app. Lo siguiente grande es Electron
(§3).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia:** `git log`; el handoff anterior, `git show 8db7f90:handoff.md`. El
porqué de cada cambio de código está en su mensaje de commit.

---

## 1. Estado

### 1.1 Comprobado en esta sesión

| Qué | Comando | Resultado |
|---|---|---|
| Repo al empezar | `git status -sb` · `git log` · `git stash list` | Coincidía con el handoff: limpio, sin stash, 6 por delante de `origin/master` (`f0b471f`); encima de `8ece607`, solo `CLAUDE.md` y `handoff.md` |
| Batería al empezar, con `8ece607` | `npm run todo` | 357 pasan, **2 rojos por plazo** (`cli` 25 s, `tareas` 5 s), 3 saltadas; 385 s con 260 MB libres. Solas: `tareas` 18/18 y `cli` 24 + 2 saltadas |
| Fixture de `lectura` | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| **Batería al cerrar**, con `8bbdf39` | `npm run todo`, con la app y Edge cerrados | **401 pasan, 3 saltadas (404)**, 15 archivos, sin `error TS`, código 0, 213 s, 696 MB libres. De una vez. (Con la demo abierta, antes, salieron 3 rojos por tiempo que solos pasaban: `CLAUDE.md`) |
| Cerrar la ventana apaga la app | el registro de `node dist/app.js` tras cerrar la ventana el usuario | `Ventana cerrada. Hasta luego.` y código 0 |
| La red de la CLI, sin tocarla | `git diff --quiet -- pruebas/cli.test.ts` · `npx vitest run pruebas/cli.test.ts` | Sin tocar; **24 pasan, 2 saltadas (26)**, igual que antes de mover nada |
| Roturas a propósito | guion en el scratchpad: una rotura, la suite, restaurar con `cp`, `cmp` | **29 de 29 en rojo**: 10 de `sesion.ts`, 16 de `servidor.ts` y el repaso, 3 de `marcado.ts`. Una salió en verde a la primera (§1.5) |
| La ventana, a mano, con un modelo de mentira | `--sin-ventana` + el panel del navegador | Chat, plan tachándose, herramientas plegadas, Markdown, pregunta de borrar (el archivo sigue), recarga con la pregunta abierta, lateral estrecho |
| **La ventana con un modelo de verdad** | `node dist/app.js --dir trabajo` con NVIDIA (`nemotron-3-ultra`) | La usó el usuario: hilo `20260924-042340-9006` ("holawn"), 3 turnos, `corte: null`, roles alternados |
| RAM de la ventana | `Get-Process` de los `msedge` con `escuadron\ventana` | Estable: **7 procesos, 203 MB privados** (427 MB sumando lo compartido). Al abrir con perfil nuevo: 15 procesos, 374 MB privados. El servidor Node: ~40 MB |
| La app de Claude es HTML y CSS | la cabecera de su `app.asar` | 6 `.html`, 13 `.css`, 284 `.js`, `node-pty` |
| El v1 se empaquetaba como `.exe` | `ls ..\escuadron` | Sí: `dist/Estudio.exe` y `Estudio.spec`. Era [SUPUESTO] en el handoff anterior |
| El entorno manda sobre el `.env` | `FOO=entorno node -e "process.loadEnvFile('.env')…"` | Gana el entorno |

**CI:** nada de hoy ha pasado por él. **[DESCONOCIDO: qué dio el CI de
`f0b471f`]**, que sí se subió; no se miró.

### 1.2 Qué hay

- **El motor**, sin cambios de comportamiento: el bucle, 10 herramientas, la
  caja y la media caja de Python, puntos de retorno, modo plan, reglas del
  proyecto, permiso para borrar, comandos guardados, notas, el proveedor con
  reintentos, los tokens y los hilos.
- **La sesión** (`src/sesion.ts`, nueva): lo que no es pintar. La usan las dos caras.
- **Cara 1, la terminal** (`src/cli.ts`, 612 líneas; antes 695): igual que ayer
  para quien la usa.
- **Cara 2, la ventana**: `src/app.ts` (arranca todo), `src/servidor.ts` (HTTP
  en 127.0.0.1) y `src/ventana/` (HTML, CSS y TypeScript del navegador).
- **El banco** (`medir.js`, `banco/`): sin cambios.

### 1.3 Lo que cambió en esta sesión

| Archivo | Qué |
|---|---|
| `src/sesion.ts` (nuevo) | `Sesion`: `mensaje` (nunca contesta la pregunta), `recibir` (una línea de terminal: la contesta si llegó después), `responder`, `cortar` (`cortado` / `yaCortaba` / `nada`), `turno` (guarda el hilo al acabar, salga como salga) y `atender` (la cola, `/salir` y los `/comandos`). `repasar()`: un historial guardado dicho como eventos, para repintarlo en la ventana. `tituloDe` se mudó aquí desde `cli.ts` |
| `src/eventos.ts` | `EventoDeSesion` (los del motor + `usuario`, `comando`, `sinComando`, `permiso`, `listo`, `esperando`), `Saludo` y `EventoDeVentana` |
| `src/cli.ts` | Usa la sesión. `pintarSesion` pinta los eventos nuevos; `chatear` solo lleva readline, el `>` y las teclas |
| `src/bucle.ts` | Solo exporta lo que el repaso necesita: `pistaDe` (sacada de dentro del bucle), `EMPUJE`, `loEscribioElBucle` y `TRAS_UN_CORTE`. Nada cambia de comportamiento |
| `src/servidor.ts` (nuevo) | La API (`/api/eventos` en NDJSON, `mensaje`, `cortar`, `permiso`, `nueva`, `hilos`, `retomar`), el registro para quien se conecta tarde (los trozos se juntan), la seguridad (§2) y apagarse cuando se cierra la última ventana (15 s de gracia) |
| `src/app.ts` (nuevo) | Busca Edge, lo abre con `--app` y un perfil propio, `--sin-ventana`, `--navegador`, `--plan`, `--pasos`, `--modelo` |
| `src/ventana/` (nuevo) | `index.html`, `estilo.css`, `ventana.ts`, `marcado.ts` (Markdown → árbol de texto, puro) y su `tsconfig.json` (DOM, sin Node) |
| `tsconfig.json`, `package.json` | `src/ventana` fuera del tsconfig principal; `tipos` comprueba también la ventana; `construir` la compila y copia HTML y CSS; `npm run app`; `files` con el HTML y el CSS |
| `pruebas/` | `sesion.test.ts` (16), `servidor.test.ts` (14), `marcado.test.ts` (12) |

### 1.4 La ventana, en concreto

Negro puro, texto tiza, **un solo acento latón** para lo que pasa AHORA (el paso
del plan en curso, el foco, enviar). Fuentes del sistema (Segoe UI Variable,
Cascadia): la CSP no deja salir a internet.

- **Chat**: tus mensajes a la derecha en burbuja, las respuestas como prosa con
  Markdown (párrafos, listas, títulos, código, citas, negrita, cursiva).
- **El plan**: una tarjeta que se actualiza en su sitio; cada paso hecho se
  **tacha solo** con una línea de latón que se dibuja, y un carril se va
  llenando. El paso en curso late y sale también en la barra de arriba
  ("Trabajando · paso 3 de 24 · Leer saludo.js").
- **Herramientas**: una línea cada una (nombre + ruta o comando, girando / ✓ /
  ✕) que se abre para ver la salida.
- **Razonamiento**: "Pensando…" abierto mientras llega; "Pensó", plegado, después.
- **Cierres**: "✓ Hecho" con el resumen, los cambios, los tokens y los pasos;
  "✕ No se pudo terminar"; "■ Detenido". "Copiar orden para deshacer" copia la
  orden de la terminal (no hay botón que deshaga desde la ventana).
- **Pregunta de borrar**: tarjeta con "Borrar" / "No borrar", foco en "No
  borrar". Sobrevive a una recarga.
- **Lateral**: "Nueva conversación" y las conversaciones de la carpeta; clic
  para retomarla (repinta lo que se dijo: probado en `servidor.test.ts`, **a
  mano en la ventana no**). En ventana estrecha se pliega (☰).
- **Teclas**: Enter envía, Mayús+Enter salto, Esc detiene. Lo que se envía con
  un turno en marcha se ve "En cola" y sale después. [SUPUESTO: Esc, el botón
  de detener y "En cola" no se probaron a mano; cortar y la cola sí, en las
  pruebas de la sesión y del servidor.]
- **Se cae la conexión**: aviso rojo y reintento; al volver, el saludo repinta
  todo desde el registro del servidor. [SUPUESTO: no se probó tirando el
  servidor; lo que sí se vio es la recarga (F5), que repinta desde el registro.]

### 1.5 Las pruebas de esta sesión

- **42 nuevas** (16 + 14 + 12). Las de la sesión, en rojo antes del código solo
  porque el módulo no existía; las del servidor se escribieron antes que el
  código pero no se corrieron contra nada, y las del Markdown a la vez que él.
  Por eso se rompió el código a propósito, una cosa cada vez: **29 roturas,
  las 29 en rojo**.
- **La que salió en verde a la primera:** aceptar cualquier trozo del principio
  de la llave. Las pruebas de "sin llave" y "llave equivocada" no lo veían. Se
  añadieron la llave menos su último carácter y la llave vacía, y entonces sí
  salió en rojo (S4 y S4b).
- **La ventana no tiene pruebas automáticas** salvo `marcado.ts`. Lo que pinta
  se comprobó a mano (§1.1).
- **Ninguna prueba mira** que la app se cierre al cerrar la ventana, ni lo que
  hace `app.ts` con Edge.

### 1.6 Qué no existe

| Falta | Consecuencia |
|---|---|
| **Electron** (la app final) | Hoy es Edge en modo app: hace falta Edge y una terminal que lance `node dist/app.js` |
| Deshacer desde la ventana | Se copia la orden y se pega en la terminal |
| Cambiar a modo plan desde la ventana | Solo con `--plan` al arrancar, para toda la sesión |
| Borrar hilos viejos, permisos propios, dos ventanas con el mismo hilo | Como ayer (se acumulan; gana el último que guarda) |
| Tareas en segundo plano | Nada vive más de 120 s |

### 1.7 El banco

Sin cambios desde el 22-09: **15/15 con `nemotron-3-ultra` por NVIDIA**, N=5,
medianas 8 / 11 / 6 pasos (tabla en `git show 8db7f90:handoff.md`, §1.7). Hoy no
se midió: ningún cambio tocó el bucle.

---

## 2. Decisiones de esta sesión

- **La forma de la sesión** (era [SUPUESTO] en el handoff anterior): una clase
  `Sesion` con `mensaje` / `recibir` / `responder` / `cortar` / `turno` /
  `atender`, que emite `EventoDeSesion`. Lo que es de UNA cara se queda en ella:
  el `>`, el eco por una tubería y el doble Ctrl+C son de la terminal.
- **Dos entradas distintas a propósito**: `recibir` (terminal: una línea
  posterior contesta la pregunta) y `mensaje` (ventana: nunca la contesta).
  Con una sola, escribir "sí" en la caja de texto de la ventana borraría.
- **El canal**: HTTP en 127.0.0.1 con NDJSON por `fetch` y POST JSON. No
  `EventSource` (no deja poner cabeceras y la llave iría en la URL), no
  WebSocket (Node no trae servidor; sería una dependencia). Vale igual dentro de
  Electron.
- **La seguridad del servidor** (reglas en `CLAUDE.md`): llave por arranque en
  el fragmento de la URL, `Host` y `Origin` propios, solo JSON, lista fija de
  archivos, CSP, cero `innerHTML`.
- **Edge con un perfil propio** (`LOCALAPPDATA\escuadron\ventana`): sin él la
  ventana compartiría cookies y extensiones con el navegador de siempre, y
  cerrar Edge cerraría la app. Cuesta RAM: es otro Edge entero.
- **Cerrar la ventana apaga la app**, con 15 s de gracia para que F5 no la tumbe.
- **El diseño**: negro puro y latón. El plan que se tacha es la pieza de la casa
  (lo pidió el usuario para cualquier interfaz de agente).
- **Retomar repinta el hilo con `repasar()`**, aproximado: sin costes ni puntos
  (el historial no los guarda), con los resultados como quedaron (encogidos si
  eran viejos) y sin las frases del bucle (`EMPUJE`, el aviso de pasos).
- **Sin usar la clave NVIDIA que el usuario pegó en el chat** (23-09): la app se
  lanzó con la `NVIDIA_API_KEY_MUSE` del `.env` del v1. Se le recomendó
  regenerar la pegada.
- **De sesiones anteriores siguen en pie** las que ya son reglas en `CLAUDE.md`,
  y estas, del usuario: las claves de Token Harbor y UnoRouter no se rotan
  (14-09); un texto sin herramientas cierra si solo se miró (`c136a29`); macOS
  no corre en cada push; guardar el hilo sin filtrar secretos por contenido.

---

## 3. Qué falta, por prioridad

1. **Subir y mirar el CI**, con el sí del usuario: `8ece607` (hilos) y
   `8bbdf39` (hoy). Nada de eso ha pasado por Linux. Para leerlo, el usuario
   inicia sesión en GitHub en el panel del navegador.
2. **Retomar un hilo con un modelo de verdad**: en la ventana, decirle algo,
   cerrar, abrir otra vez, elegir la conversación en el lateral y preguntarle
   qué se le dijo. 2 mensajes con NVIDIA. Guardar ya está probado con un modelo
   de verdad (§1.1); retomar, no.
3. **Electron.** Instalarlo es una descarga de unos 100 MB [SUPUESTO: no se
   miró el tamaño] y pide el permiso del usuario. `app.ts` pasaría a ser el
   proceso principal: `arrancarServidor` y una `BrowserWindow` que cargue
   `servidor.url`. La ventana no cambia. Medir la RAM con la misma cuenta (§1.1)
   y compararla con los 203 MB de Edge. Después, empaquetar un `.exe`.
4. **Deshacer desde la ventana**: un botón con confirmación que llame a
   `Puntos.volverA` por la API, con su prueba del servidor.
5. **Modo plan por mensaje** desde la ventana (hoy es de toda la sesión).
6. **Traer cosas de Codex**: **[DESCONOCIDO: qué]**, solo lo sabe el usuario.
7. **Los fallos pequeños** de §4, cada uno con su prueba en rojo.
8. **Tareas más difíciles para el banco** (con 15/15 no hay margen) y la
   eficiencia (el freno de `terminar` 5/5 en `edicion`, 0 lotes).

---

## 4. Bugs abiertos

### 4.1 Nuevos de hoy

- **Un turno que revienta con una excepción que no es del proveedor** deja un
  historial con una llamada sin su `tool`, y `estado()` no es null (el turno ya
  no está "en marcha"). La sesión intenta guardarlo, `guardarHilo` lo rechaza y
  sale el aviso "No se pudo guardar el hilo… quedaron llamadas sin responder".
  Visto una vez, con `bucle.ts` a medio editar (`ReferenceError`). La red
  funcionó (no se guardó nada roto), pero el aviso confunde. Arreglo probable:
  que `turno()` marque el corte también en ese caso.
- **El registro del servidor crece sin tope** en una sesión larga: se guarda
  cada evento (los trozos juntos) para quien recargue. [SUPUESTO: con sesiones
  normales no importa; no se midió cuánto ocupa una larga.]
- **La vista que no bajaba sola** (el plan crece en su sitio y la cuenta de
  "estaba abajo" se desfasaba) se arregló con un `ResizeObserver` y el scroll
  de la persona. **[SUPUESTO: arreglado.]** Compila y se construyó, pero no se
  volvió a mirar un turno largo después del arreglo.
- **Un clic en "No borrar" justo tras recargar no contestó** y apareció el aviso
  de "turno en marcha" (el de retomar con un turno abierto). **[DESCONOCIDO: si
  fue el clic de la prueba cayendo mientras se repintaba o el usuario tocando
  el lateral a la vez.]** El segundo clic funcionó.
- **`app.ts` repite la configuración de `cli.ts`** (el `.env`, la clave, el
  modelo, `--pasos`): unas 20 líneas. Si una cambia, la otra no se entera.
- **`npm pack` no se ha probado** con el HTML y el CSS de la ventana en `files`.

### 4.2 De antes, siguen abiertos

- **El aborto nativo en `modelo.test.ts`** (`Worker exited unexpectedly with exit
  code 3221226505`): no salió hoy. Causa [DESCONOCIDO]; si sale, la suite sola y
  la batería otra vez, sin tocar código.
- **`medir.js` murió con 127 y sin decir nada** (22-09, Token Harbor). Causa
  [DESCONOCIDO]; falta que apunte cada evento según pasa.
- **Tras un corte, al modelo se le dice que algo sigue en el disco aunque no se
  hiciera nada** (`TRAS_UN_CORTE.usuario`). Arreglo probable: la condición de
  `pudoTocar` del turno cortado.
- **`ESCUADRON_PRECIOS` no tiene precio de caché** (`src/uso.ts`): coste inflado
  unas 3 veces con DeepSeek [SUPUESTO: calculado, no facturado].
- **El comentario de `medir.js:16` no dice la verdad sobre «cerró».**
- **Rojo falso por carga** en las suites que lanzan procesos, y ahora también
  aserciones de tiempo (`lectura.test.ts`, 2 s): ver `CLAUDE.md`.
- **No hay muro contra código dirigido** (Python cae con `ctypes`; `pip`/`npx`
  sin nada), **un encargo puede cerrarse a medias con un texto** (`c136a29`),
  **una búsqueda sin coincidencias puede lanzar dos más** (~15 s) y **un `.env`
  en subcarpeta ignorada no entra en el punto**.

---

## 5. Trampas nuevas

Lo permanente ya está en `CLAUDE.md` (las pruebas leen el fuente en vivo, las
aserciones de tiempo con carga, la ventana se sirve de `dist/ventana/`, el
entorno manda sobre el `.env`). Aquí, lo de hoy que no es una regla:

- **El panel del navegador lo usa también el usuario.** Mientras se probaba la
  ventana, escribió y mandó mensajes en ella. Antes de hacer clic por
  coordenadas, captura otra vez: la página pudo cambiar por él.
- **El ancho del panel cambia solo** (lo mueve el usuario) y con él la vista
  pasa a estrecha (<820 px): el lateral se pliega y un clic por coordenadas de
  la vista ancha cae en otro sitio.
- **Dos apps sobre la misma carpeta de datos comparten los hilos.** La demo
  usó `LOCALAPPDATA` apuntando al scratchpad para no ensuciar los del usuario:
  hágase igual en cualquier prueba de la app.
- **Un proveedor de mentira compatible con `/chat/completions` en streaming**
  (razonamiento en `reasoning_content`, herramientas por `tool_calls` con
  `index`, `usage` en el último trozo) basta para ver la ventana entera sin
  gastar nada. El de hoy vivía en el scratchpad y se pierde: si hace falta otra
  vez, ~60 líneas.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo si están en el entorno | El `.env` de la carpeta desde la que se lanza: `escuadron-v2\.env`, con DeepSeek V4.1 Flash `:free` por Token Harbor. Lo que haya en el entorno manda |
| `NVIDIA_API_KEY_MUSE` | `medir.js` cuando no hay `OPENAI_API_KEY`; para la app, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional (§4.2) |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

- **Datos de la aplicación:** puntos, comandos, hilos y el perfil de Edge de la
  ventana en `%LOCALAPPDATA%\escuadron\{puntos,comandos,hilos,ventana}`.
- **Edge:** `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`.
- **La app de Claude:** `C:\Program Files\WindowsApps\Claude_2.7032.0.0_x64__pzs8sxrjxfjjc\app\`.
- **El 23-09 el usuario pegó en el chat una clave de NVIDIA** (`nvapi-…`) dentro
  de un ejemplo en Python. No se usó ni se copió a ningún archivo; se le
  recomendó regenerarla. **[DESCONOCIDO: si es la misma que
  `NVIDIA_API_KEY_MUSE`, y si la del 22-09 se regeneró.]** Si es la misma y la
  regenera, hay que cambiar `..\escuadron\.env`.
- **[DESCONOCIDO: si la cuenta de Token Harbor sigue sirviendo.]**
- **GitHub:** `origin` privado, con Git Credential Manager.
- **La máquina:** 3,7 GB de RAM; hoy, 204-558 MB libres.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: cuánta RAM gasta una app Electron pequeña]** en su equipo (Edge: 203 MB).
- **[DESCONOCIDO: qué se quiere traer de Codex.]**
- **[DESCONOCIDO: si retomar un hilo funciona con un modelo de verdad]**, y si
  los hilos y la ventana pasan en Linux.
- **[DESCONOCIDO: qué dio el CI de `f0b471f`.]**
- **[DESCONOCIDO: si el agente acierta en tareas más difíciles que las del banco.]**
- **[DESCONOCIDO: qué hace un segundo Ctrl+C mientras se corta un turno, en una
  terminal de verdad.]**
- **[DESCONOCIDO: si la caja, la jaula de Python y cortar el árbol aguantan en macOS.]**

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app y Edge de la
   ventana cerrados:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status -sb; git log --oneline -4   # limpio; por encima de 8bbdf39, solo documentacion
   npm.cmd run todo                        # 401 passed | 3 skipped (404), sin "error TS"
   node banco/lectura/comprobar.js         # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un rojo por plazo o por una aserción de tiempo: esa suite sola, y mira los MB
   libres. Si falla otra cosa, para: el estado ya no es el de este documento.
2. **Subir, con el sí del usuario, y mirar el CI** (§3.1).
3. **Retomar un hilo con NVIDIA en la ventana** (§3.2).
4. **Electron** (§3.3): pedir permiso para instalarlo, medir la RAM, y solo
   entonces empaquetar.

---

*23 de septiembre de 2026. Último commit con código: **`8bbdf39`**. Este
documento va en el commit siguiente y no puede llevar su propio hash.*
