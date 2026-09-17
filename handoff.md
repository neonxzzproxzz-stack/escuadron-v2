# Handoff — escuadron v2 (TypeScript)

**Cierre: 16 de septiembre de 2026.** Último commit: **`df43579`** (el CI). El
último que tocó `src/`: **`be42a68`**. Rama `master`, árbol limpio y sin stash
[VERIFICADO: `git status --short` vacío, `git stash list` vacío].

**Ya hay copia fuera de esta máquina:** `origin` es
`https://github.com/neonxzzproxzz-stack/escuadron-v2.git`, **privado**
[VERIFICADO: sin sesión, la página del repo da 404], y `master` está subido
[VERIFICADO: local y `origin/master` en `df43579`].

**No hubo compactación de contexto en la sesión que escribe esto.**

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO en …]** | De una pasada anterior, contra ese commit. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas permanentes, comandos y convenciones: `CLAUDE.md`.** Aquí no se repiten.
**Historia anterior:** `git log`, y el handoff largo del 13-09 en
`git show 3669ab7:handoff.md`.

---

## 1. Estado

### 1.1 Lo comprobado hoy — VERIFICADO

| Qué | Comando | Resultado |
|---|---|---|
| Repo | `git status --short` · `git stash list` | Los dos vacíos |
| Subido | `git rev-parse HEAD` vs `origin/master` | Los dos `df43579` |
| Lo que cambió desde el handoff anterior | `git diff --stat c560bfb..HEAD` | Solo `.github/workflows/pruebas.yml`, 71 líneas |
| `dist/` al día | fechas | Construido el 14-09 a las 13:50; el último cambio de `src/`, 13:45 |
| El proveedor vive | `curl` a `tokenharbor.ai/v1/models` sin clave | **401** en 1,7 s (responde, solo faltaba la clave) |
| Red | `curl` a github.com | 200 |
| Máquina | | **143 MB de RAM libres** ahora mismo |

**La batería: 314/314 en verde, 11 archivos, tipos limpios** [VERIFICADO el
14-09 con el código de `be42a68`, que es el de ahora; 215 s de pruebas y 242 s
en total con 463 MB libres]. **Hoy no se repitió**, con 143 MB libres no es
representativo (ver `CLAUDE.md`, el rojo por carga).

### 1.2 Qué hace el agente

Una línea por capacidad; el porqué está en §2 o en los comentarios del código.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo, `plan` gratis con
  cupo, aviso al acercarse al final, `terminar` que no cierra si lo escrito no
  se ejecutó, y cierre con la respuesta cuando el turno fue un saludo o una
  pregunta en la que **solo se miró**.
- **10 herramientas** (`src/herramientas.ts`), **caja** (`src/caja.ts`) y
  **media caja de Python** (`src/jaula.ts`).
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
| `pruebas/cli.test.ts` (nuevo) | 14 pruebas que lanzan `src/cli.ts` como proceso aparte contra un proveedor de mentira en `127.0.0.1` | `ab78a46`, `60a848d`, `be42a68` |
| `pruebas/desde-fuente.mjs` (nuevo) | El gancho que deja lanzar el fuente sin `dist/` (`.js` → `.ts`) | `ab78a46` |
| `src/modelo.ts` | `esperaPedida` (lee `Retry-After`), techo de espera por paso, y `Ensamblador.pensado` con el razonamiento aparte | `60a848d` |
| `src/lectura.ts` | `buscar` con regex en un `Worker` (`BUSCADOR`, código como texto) que se corta; `buscar` y `formatear` pasan a async | `60a848d` |
| `src/bucle.ts` | `gastoAlCortar()`, y `trabajando` en vez de "tocó alguna herramienta" para decidir si un texto cierra el turno | `60a848d`, `c136a29` |
| `src/uso.ts` | `describirAlCortar` | `60a848d` |
| `src/eventos.ts` | Evento `pensando`; `charla` lleva `uso` | `60a848d`, `be42a68` |
| `src/cli.ts` | `salirPorCtrlC` (los dos Ctrl+C dicen lo gastado), razonamiento en gris, tokens tras la respuesta de texto | `60a848d`, `be42a68` |
| `src/caja.ts` | `buscar` pasa a async | `60a848d` |
| `.github/workflows/pruebas.yml` (nuevo) | El CI: Linux (Node 22.13 y 24) y Windows (24) en cada push; macOS a mano | `df43579` |

### 1.4 Qué no existe

| Falta | Consecuencia |
|---|---|
| Varios turnos en la CLI / hilos guardados | Un turno por ejecución. `Conversacion` aguanta varios en memoria |
| Interfaz web | Solo terminal |
| Un muro contra código dirigido | Node lo sujeta el runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada |
| Tareas en segundo plano | Nada vive más de 120 s |
| Prueba automática de Ctrl+C | En Windows no se le puede mandar a un proceso de prueba. Probado a mano (§2) |

### 1.5 El banco

**La última tabla válida — [MEDIDO en `3613660`], N=5, DeepSeek V4.1 Flash
`:free` por Token Harbor.**

| Tarea | Acierta | Pasos (mediana) | Seg (med) | Tokens (med) |
|---|---|---|---|---|
| lectura | 5/5 | 7 | 122 | 61.407 |
| edicion | 5/5 | 6 | 176 | 75.283 |
| turnos | 5/5 | 15 | 361 | 105.511 |

**Es anterior a todo lo de esta sesión.** La corrida de hoy para repetirla
**no vale** (§4).

### 1.6 CI — [VERIFICADO: ejecución #1 en GitHub]

`.github/workflows/pruebas.yml`. En cada push: Linux con Node 22.13.0 y con 24,
y Windows con 24. macOS solo a mano (Actions → pruebas → Run workflow), por los
minutos de un repo privado.

| Trabajo | Resultado |
|---|---|
| windows-latest · node 24 | ✅ |
| ubuntu-latest · node 22.13.0 | ❌ **17 fallan, 297 pasan** (de 314), en 21 s |
| ubuntu-latest · node 24 | ❌ [DESCONOCIDO: cuántas y cuáles] |
| macos-latest · node 24 | No corrió: es a mano, como está previsto |

Que Windows pase y Linux falle en las dos versiones de Node apunta a algo de
Linux, no a la versión [SUPUESTO]. Detalle en §4.

---

## 2. Decisiones de esta sesión

- **Las pruebas de la CLI lanzan el fuente, no `dist/`**, con
  `--experimental-transform-types` y `pruebas/desde-fuente.mjs`. Así no mienten
  si alguien edita `src/` y no construye. **Descartado:** leer `dist/` (mide
  código viejo) y tocar `src/` para quitar las propiedades del constructor.
- **El techo de espera del proveedor es por PASO y sumando** (5 min). Con techo
  por reintento eran hasta 6 × 5 min = 30 min parado. **Descartado:** reintentar
  antes de lo que pide el proveedor.
- **La regex de `buscar`, en un `Worker`; la literal, no.** La literal va
  escapada y es lineal. **Descartado sin probar:** RE2 (otra dependencia de
  producción) y el motor lineal experimental de V8 (experimental y sin
  retrorreferencias).
- **El razonamiento se enseña y no vuelve al modelo** (pagaría sus tokens en
  cada paso), y **no marca `emitido`**: si el proveedor se cae mientras piensa,
  se reintenta aunque ese texto gris salga dos veces.
- **Un texto sin herramientas cierra el turno si en el turno solo se miró**
  (`c136a29`). `plan` cuenta como trabajo. **Lo decidió el usuario sin medir
  antes**; la recomendación era pasar el banco primero. Coste aceptado en §4.
- **Las claves de Token Harbor y UnoRouter NO se rotan**, decisión del usuario
  el 14-09, aun estando expuestas en el chat de una sesión.
- **CI sin macOS en cada push**, por los minutos de un repo privado [SUPUESTO:
  los multiplicadores de GitHub siguen siendo ×2 Windows y ×10 macOS].
- **Ver en rojo pruebas de código que ya existía:** se rompe el código a
  propósito, un fallo por vez (ver `CLAUDE.md`). Se hicieron 14 fallos así en
  `cli.ts`: 13 tumbaron su prueba.

---

## 3. Qué falta, por prioridad

1. **Los 17 fallos de Linux** (§4). Sin esto, el CI queda en rojo permanente y
   deja de servir para avisar.
2. **Repetir el banco** con la máquina despierta (§4). La tabla de §1.5 no
   describe el código actual.
3. **Lo que sigue sin probarse fuera de Windows:** la rama POSIX de matar el
   árbol, `--permission` y la jaula en Linux y macOS. El CI lo contestará en
   cuanto los 17 dejen de tapar el resultado.
4. **Modo chat en la CLI** (varios turnos, plan a la vista) y luego hilos
   guardados en disco. Es el salto grande de uso. Antes hay que decidir qué
   hace Ctrl+C: ¿cancela el turno o cierra el programa?
5. **Menor:** el razonamiento se pinta entero (uno largo llenó la pantalla con
   ~20 líneas para borrar un archivo de 2), y a partir de la segunda línea sale
   pegado al margen en vez de alineado con `(piensa)`.

---

## 4. Bugs abiertos

### 4.1 El CI falla en Linux: 17 pruebas

Error literal de dos de ellas, leídas en pantalla (el registro completo no se
pudo bajar):

```
pruebas/cli.test.ts:424  expect(r.codigo, r.salida + r.errores).toBe(0)
  - Expected: 0    + Received: 1
Error: AssertionError: expected '/opt/hostedtoolcache/node/22.13.0/x64…'
  to be '/tmp/escuadron-caja-3EGssj/bin-propio…'
```

- **La primera** es "con la entrada redirigida no pregunta antes de borrar": en
  Linux la CLI sale con 1 en vez de 0. Causa no investigada.
- **La segunda** es de resolución de ejecutables: se esperaba el programa de la
  carpeta del proyecto y se usó el `node` del sistema. [SUPUESTO: en POSIX un
  archivo necesita permiso de ejecución para contar como programa, y las
  pruebas lo crean sin él.]
- **Qué se probó:** bajar el archivo de registros de GitHub, dos veces. **Qué
  dio:** los dos `.zip` pesaban 22 bytes, un zip vacío, porque había una
  re-ejecución en marcha cuando se descargaron.
- **[DESCONOCIDO: cuáles son las 17, y si son fallos del agente en Linux o
  pruebas escritas pensando solo en Windows.]**

### 4.2 El banco de hoy no midió nada útil

```
edicion  1   NO  NO  14  0  1  10878  -   (Error: Connection error.)
turnos   1-5 NO  NO  14  0  0  0      -   (Error: Connection error.)
total: 5/15 aciertan          exit=1 en 205315 s
```

- **Lo único válido:** `lectura`, 5/5, mediana **8 pasos** (antes 7: ruido con
  N=5), 72.516 tokens de mediana.
- **`edicion` y `turnos`:** 0/5, todas con `Connection error.` sin llegar a
  hablar con el modelo. La primera tardó 3 horas; las otras cuatro, 0 s.
- **Causa [SUPUESTO]:** el equipo se suspendió durante la corrida. El banco duró
  205.315 s (~57 h) y la fecha saltó del 14 al 16 [VERIFICADO: eventos
  Kernel-Power 42/107 del 14-09 a las 12:24, 14:10, 17:37]. El proveedor
  responde ahora (§1.1), así que no estaba caído.
- **Qué falta:** repetirlo con el equipo despierto, sin suspensión, y con el
  resto de la máquina en reposo.

### 4.3 Abiertos de antes

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Pide aislamiento del sistema operativo, no listas |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`, si el modelo empieza leyendo sin llamar a `plan` y suelta un texto sin herramientas. [DESCONOCIDO: cuántas veces se salta DeepSeek el `plan`]. Lo diría el banco |
| **Ninguna prueba ve el 127 de Node 24** | Arreglado con `exitCode` [MEDIDO el 12-09], pero quitar el arreglo deja la batería en verde |
| **Una búsqueda sin coincidencias puede lanzar dos más** | Hasta ~15 s. Ya pasaba antes |
| **Una pregunta de permiso se contestó "no" sin Ctrl+C** | Una vez, el 14-09. No se repitió. [SUPUESTO: una tecla pulsada mientras trabajaba] |
| **Un `.env` en subcarpeta ignorada no entra en el punto** | Solo los secretos de la raíz |

---

## 5. Trampas nuevas de esta sesión

- **El aviso de una tarea en segundo plano dice el código del comando que la
  envuelve, no el del programa.** El banco salió con `exit=1` y el aviso decía
  "exit code 0". Mira el archivo de salida, no el aviso.
- **Un `.zip` de registros de GitHub de 22 bytes está vacío.** Pasa si se
  descarga con una re-ejecución en marcha.
- **Subir workflows pide permiso aparte.** `git push` con un token sin el
  permiso `workflow` da: `refusing to allow a Personal Access Token to create
  or update workflow .github/workflows/pruebas.yml without workflow scope`. Se
  arregló borrando la credencial `git:https://github.com` del Administrador de
  credenciales de Windows y entrando por el navegador.
- **Node no arranca `src/` solo borrando tipos:** `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`
  en `bucle.ts:242` por las propiedades del constructor. De ahí
  `pruebas/desde-fuente.mjs`.
- **`vitest -t "--plan…"`** toma el nombre por una opción: sale con 1 y parece
  un rojo. Va `--testNamePattern=…` pegado.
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

- **`escuadron-v2\.env`** existe, git lo ignora [VERIFICADO: `git check-ignore`],
  y nunca entró en un commit [VERIFICADO: `git log --all -- .env` vacío]. Lo
  activo es DeepSeek por Token Harbor.
- **En el historial no hay ninguna clave real** [VERIFICADO: se buscaron patrones
  de NVIDIA, `sk-…`, tokens de GitHub y asignaciones de clave en los 42 commits;
  la única coincidencia es una de mentira en `pruebas/caja.test.ts:303`].
- **`medir.js` no lee el `.env` por su cuenta:** sin `OPENAI_API_KEY` en el
  entorno copia `NVIDIA_API_KEY_MUSE` de `..\escuadron\.env` y mide NVIDIA sin
  avisar. La cabecera de la tabla dice qué modelo midió: míralo.
- **Puntos de retorno y comandos guardados:** `%LOCALAPPDATA%\escuadron\`.
- **GitHub:** `origin` privado; git guarda la sesión con Git Credential Manager.

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: cuáles son los 17 fallos de Linux del CI.]** Es lo primero.
- **[DESCONOCIDO: cuánto acierta el agente con el código de hoy.]** El banco de
  esta sesión no vale.
- **[DESCONOCIDO: cuántas veces empieza DeepSeek un encargo sin llamar a
  `plan`.]** De eso depende que el cierre por texto corte encargos a medias.
- **[DESCONOCIDO: qué cabeceras de espera mandan de verdad los proveedores.]**
  `Retry-After` solo se ha visto contra un servidor de mentira.
- **[DESCONOCIDO: si DeepSeek manda el razonamiento en `reasoning_content` o en
  `reasoning`.]** Que lo manda, sí [MEDIDO por el usuario, 14-09].
- **[DESCONOCIDO: a qué se deben los segundos de más del banco]** y **[si el
  hilo de `buscar` los cambia]**.
- **[DESCONOCIDO: si el 127 de Node 24 se puede provocar sin un proveedor de
  verdad.]** Contra `127.0.0.1` no sale.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la máquina en reposo:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status --short; git log --oneline -3     # limpio; arriba, el commit de este handoff
   npm run todo                                  # Tests 314 passed (314), sin "error TS"
   node banco/lectura/comprobar.js               # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si no da 314, para: el estado ya no es el de este documento.
2. **Sacar los 17 fallos de Linux** (§4.1): en GitHub, Actions → la ejecución →
   esperar a que NO haya trabajos en marcha → ⚙ → Download log archive. Si el
   `.zip` pesa 22 bytes, está vacío: usar "View raw logs" y guardarlo a mano.
   Luego decidir, uno a uno, si es fallo del agente en Linux o prueba de Windows.
3. **Repetir el banco** con el equipo despierto:
   `node --env-file=.env medir.js 5`. Comparar con §1.5. Gasta API y casi una
   hora, y hay que confirmar antes con el usuario.
4. **Con el CI en verde**, cerrar §3.3: POSIX, `--permission` y la jaula fuera
   de Windows.
5. **Empezar el modo chat de la CLI** (§3.4), preguntando antes lo de Ctrl+C.

---

*Cierre: **16 de septiembre de 2026**. Último commit: **`df43579`**; el último
que tocó `src/`, **`be42a68`**. En `master`, subido a un GitHub privado. Este
documento va en el commit siguiente y no puede llevar su propio hash. Lo último
verificado en verde: 314/314 el 14-09, con el mismo código de hoy.*
