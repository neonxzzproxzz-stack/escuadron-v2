# Handoff — escuadron v2 (TypeScript)

**Cierre: 13 de septiembre de 2026.** Último commit con código: **`3613660`**
("uso: contar lo que cuesta un turno, y decirlo cuando no se sabe"), rama
`master`. **No hay remoto**: el repositorio solo está en esta máquina.

**Este documento se reescribió entero el 13-09-2026** para que diga solo la
verdad de hoy. El anterior (1.809 líneas, con secciones apiladas que se
corregían unas a otras) está en `git show 3669ab7:handoff.md`: ahí siguen el
detalle de cada bug arreglado con su error literal (§4.1–4.32, §5.18–5.19), las
sondas, las tablas viejas del banco y la historia de cada decisión. Lo quitado
no era falso en su momento; se quitó porque ya no sirve para decidir nada.

**La reescritura no tocó código.** Lo marcado VERIFICADO se volvió a correr al
reescribir; lo marcado MEDIDO viene de las pasadas anteriores y no se repitió.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido al reescribir este documento. Trae el comando y el número |
| **[MEDIDO en …]** | Medido en una pasada anterior, contra ese commit o en esa pasada. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas permanentes y comandos: `CLAUDE.md`.** Aquí no se repiten.
**Documentos hermanos:** `..\escuadron\handoff-v2-typescript.md` (las reglas del
v1 que este proyecto implementa) y `..\escuadron\handoff.md` (el estado del v1).

---

## 1. Estado actual

### 1.1 Lo que se comprobó al reescribir — VERIFICADO

| Qué | Comando | Resultado |
|---|---|---|
| Tipos + pruebas | `npm run todo` | **272/272 en verde, 10 archivos**, tipos limpios. 90 s de pruebas, 114 s en total, con 436 MB de RAM libres al empezar |
| `dist/` al día | fechas de `dist/*.js` frente a `src/` | **16 módulos**, construidos a las 18:29; el último cambio de `src/` es de las 18:05 |
| Fixture del banco | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 |
| CLI sin API | `node dist/cli.js --ayuda` | Código 0 |
| Dependencias de producción | `npm ls --omit=dev --depth=0` | Dos: `openai@7.15.0`, `zod@4.6.2` |
| Runtime | `node --version` · `npm --version` · `python --version` | v24.15.0 · 11.12.1 · Python 3.12.5. `engines` pide `>=22.13.0` |
| Máquina | | Windows 11 Home, 3,7 GB de RAM |
| Marcas de trabajo a medias | buscar `[pendiente]`, `TODO`, `FIXME` en `src/` y `pruebas/` | Ninguna. Los `TODO` que salen son la palabra española (`puntos.ts:236`, `caja.ts:863`, `caja.test.ts:321` y `:423`) |

Estado del repo antes de escribir este documento, salida literal:

```
$ git status --short          (vacio)
$ git stash list              (vacio)
$ git branch --show-current   master
$ git remote -v               (nada)
$ git log --oneline -12
3669ab7 handoff: el banco con todo lo de hoy dentro, y la primera tabla con tokens
09d6bb0 handoff: la clave de token harbor se volvio a exponer, y por que
7618224 handoff: contar tokens, y lo que no se deja fingir
3613660 uso: contar lo que cuesta un turno, y decirlo cuando no se sabe
d5c0d3b handoff: lo que se le copio a claude code, y donde se fue mas estricto
405da7f comandos: encargos guardados que se invocan con /nombre
a3ca440 permisos: reglas del proyecto que solo pueden restringir
2ed4af8 bucle: modo plan, que mira el proyecto y no toca nada
7f98ac9 handoff: la jaula de python, con lo que para y lo que no
6267bb6 jaula: el python que escribe el modelo corre con media caja
6d00b00 claude.md: que trae un buen encargo y que hacer si falta algo
511a0d6 handoff: cuadrar los numeros y arreglar un rojo falso por carga de la maquina
```

### 1.2 Qué hace hoy el agente

Una línea por capacidad. El porqué está en §2 y la regla, en `CLAUDE.md`.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo duro, `plan` gratis
  con cupo, aviso al acercarse al final, un `terminar` que no cierra si lo
  escrito no se ejecutó, y salida sin trabajo para un saludo.
- **10 herramientas** (`src/herramientas.ts`): `plan`, `leer_archivo` (con
  índice), `escribir_archivo`, `editar_archivo`, `mover`, `borrar`, `buscar`,
  `listar`, `correr`, `terminar`.
- **La caja** (`src/caja.ts`): rutas reales (enlaces y uniones), lista blanca de
  ejecutables sin shell, `correr` asíncrono que corta a los 120 s y se lleva el
  árbol entero, entorno sin claves, secretos tapados.
- **Contención de lo que ejecuta el modelo:** `node` con `--permission` (lo
  sujeta el runtime) y `python`/`py` con media caja (`src/jaula.ts`, solo contra
  accidentes). `npm`, `tsc`, `vitest`, `pip` y `pytest` quedan fuera a propósito;
  `npx` y `pip` descargan y ejecutan código de fuera, y nada los contiene.
- **Punto de retorno** (`src/puntos.ts`): git en la sombra antes del primer
  cambio del turno; `--puntos` y `--deshacer`.
- **Cadena antes de ejecutar** [VERIFICADO en `bucle.ts:571-624`]: modo plan →
  reglas del proyecto → permiso → punto de retorno → herramienta.
- **Modo plan** (`--plan`): rechaza toda herramienta que no sea de solo lectura,
  `correr` incluida.
- **Reglas del proyecto** (`escuadron.json`, `src/permisos.ts`): solo `deny`;
  `allow` y `ask` se ignoran y se avisa en el hilo.
- **Permiso** solo para `borrar`, solo con TTY y con NO por defecto.
- **Comandos guardados** (`/nombre`, `src/comandos.ts`): del usuario, nunca del
  proyecto.
- **Notas del proyecto** (`CLAUDE.md`/`AGENTS.md` de la carpeta de trabajo) en el
  sistema, enmarcadas como información, y aviso de inyección sobre todo
  resultado de herramienta.
- **Tokens** (`src/uso.ts`): se piden al proveedor; un hueco no es un cero; el
  total va PARCIAL si falta algún paso; los precios salen solo de
  `ESCUADRON_PRECIOS`.
- **Banco** (`medir.js`, `banco/`): 3 tareas con jueces probados, copias
  temporales y columna de tokens.

### 1.3 Qué no existe

No está roto: no está construido.

| Falta | Consecuencia hoy |
|---|---|
| Varios turnos en la CLI / hilos guardados | Un turno por ejecución. `Conversacion` aguanta varios en memoria |
| Interfaz web | Solo terminal. El v1 la tiene (`estudio.py`) |
| `revisar` y `medir` de maquetación | Existen en el v1 (`revisor.py`, `pagina.py`) |
| Un muro contra código dirigido | Node aguanta por runtime; Python cae con `ctypes`; `pip`/`npx`, sin nada |
| CI | La batería solo corre a mano |
| Pruebas automáticas de `cli.ts` | Solo comprobada a mano |
| Razonamiento en pantalla | [VERIFICADO: `reasoning_content` no aparece en `src/`] Se tira; solo se cuentan `reasoning_tokens` |
| Respetar `Retry-After` | [VERIFICADO: no aparece en `src/`] |
| Tareas en segundo plano | Un servidor o un `watch` no se pueden dejar vivos más de 120 s |
| Hooks del usuario | No empezado; solo si alguien lo pide |

### 1.4 Archivos

**`src/` (16):**

| Ruta | Qué hace |
|---|---|
| `bucle.ts` | El motor: `Conversacion.turno()`, el prompt `SISTEMA`, presupuesto, plan y la cadena de §1.2. No imprime: emite |
| `caja.ts` | La superficie de seguridad: `resolver`, lista blanca, tramos leídos, leer/escribir/editar/mover/borrar, y `correr` (lanzar, tubería, matar el árbol, entorno sin claves, banderas de caja de Node) |
| `jaula.ts` | La media caja de Python: el guard embebido como texto, `banderaQueApaga`, `entornoDeJaula` |
| `permisos.ts` | Lee `escuadron.json`, casa patrones y decide. Solo restringe |
| `comandos.ts` | Comandos guardados: nombre validado contra lista blanca, `$ARGS` y dónde viven |
| `uso.ts` | Tokens y coste: suma, PARCIAL y precios de `ESCUADRON_PRECIOS` |
| `puntos.ts` | Punto de retorno: `crear`, `cambiosDesde`, `volverA`, `historia` |
| `herramientas.ts` | Las 10 herramientas, una declaración cada una (Zod), y `ejecutarHerramienta` |
| `edicion.ts` | Edición por texto exacto: todo o nada, con CRLF y BOM |
| `lectura.ts` | Topes, carpetas ignoradas, secretos, `recorrer`, `buscar` acotado, `esquema` |
| `comando.ts` | Parte el comando y resuelve el ejecutable (`PATHEXT`, `.cmd` lanzado por su `.js`) |
| `modelo.ts` | Lo único que habla con el API: streaming, reintentos propios, vigilante de silencio, pide `include_usage` |
| `historial.ts` | `historialRoto`, `podar`, `encogerResultadosViejos` |
| `notas.ts` | Notas del proyecto, `pareceInyeccion` y `enmarcarSiDaOrdenes` |
| `eventos.ts` | El contrato tipado de eventos |
| `cli.ts` | La cara de terminal: pinta, pregunta el permiso, `--plan`, `/nombre`, `--puntos`, `--deshacer` |

**`pruebas/`:** 10 archivos de prueba (`bucle`, `caja`, `comandos`, `historial`,
`lectura`, `modelo`, `notas`, `puntos`, `tareas`, `uso`) y el arnés `banco.ts`
(`ModeloDeMentira`, `CajaDePrueba`, `deTipo`). Ninguna prueba sale a la red salvo
a `127.0.0.1` [MEDIDO en `3613660`].

**Raíz:** `medir.js` (el banco: lee `dist/` y se niega si está viejo), `banco/`
(`lectura/`, `edicion/`, `turnos/`, más `tareas.mjs` con los jueces,
`tareas.d.mts` y `generar-tarifas.mjs`), `package.json` (scripts, 2
dependencias, `files`), `tsconfig.json` y `tsconfig.pruebas.json`, `README.md` y
`CLAUDE.md`.

### 1.5 El banco

**La última tabla válida — [MEDIDO en `3613660`], N=5, DeepSeek V4.1 Flash
`:free` por Token Harbor.** 52 min 34 s, `exit=0`.

| Tarea | Acierta | Cierra | Pasos | Mediana | Seg (med) | Lotes | Tokens (med) |
|---|---|---|---|---|---|---|---|
| lectura | 5/5 | 5/5 | 6, 7, 7, 8, 9 | **7** | 122 | 12 | 61.407 |
| edicion | 5/5 | 5/5 | 6, 6, 6, 7, 7 | **6** | 176 | 15 | 75.283 |
| turnos | 5/5 | 5/5 | 12, 14, 15, 18, 19 | **15** | 361 | 13 | 105.511 |
| **total** | **15/15** | **15/15** | | | | 40 | **~1,32 M** |

- **Lo de la tarde no costó pasos.** Con el mismo modelo en `7ebfae7` (antes de
  la jaula, el modo plan, las reglas, los comandos y los tokens), las medianas
  eran 8/6/15 y también 15/15. El 7 frente a 8 de `lectura` es ruido con N=5.
- **Ni un total PARCIAL en 15 corridas:** Token Harbor informa el uso en todos
  los pasos.
- **NVIDIA `nemotron-3-super-120b`** [MEDIDO en `7ebfae7` y `7858d41`]: 14/15,
  medianas 9/9/18, **0 lotes en 15 corridas** (nunca agrupa herramientas), pero
  más rápido en segundos (32/40/130). No se ha vuelto a medir con lo de hoy.
- **El índice** [MEDIDO en `2e1747c`, una tarea, N=5]: mediana 11 con y sin él.
  No baja pasos y ahorra 6× de contexto en archivos grandes. **Se queda puesto.**
- **Los segundos no se atribuyen:** 122/176/361 frente a 67/46/148 en `7ebfae7`,
  con los mismos pasos. Ver §7.

### 1.6 Score: 88/100

Sobre lo que es: un esqueleto de agente, no un producto terminado.

| Eje | Peso | Nota | Por qué no tiene más |
|---|---|---|---|
| Seguridad y contención | 20 | 19 | No hay muro contra código dirigido: Python cae con `ctypes` y `pip`/`npx` no tienen caja |
| Bucle e historial | 15 | 13 | El razonamiento no se enseña; la CLI es de un turno |
| Herramientas | 15 | 13 | El índice no baja pasos; `buscar` bloquea el hilo hasta 5 s; queda la regex exponencial |
| Deshacer | 10 | 9 | Secretos solo de la raíz; Ctrl+C a mitad sin probar |
| Pruebas y verificabilidad | 15 | 13 | Sin CI; `cli.ts` sin pruebas; nada corrido en Linux/macOS |
| Medición con modelos reales | 10 | 9 | N=5 con un fixture por tarea; segundos sin atribuir |
| Operación con proveedores | 10 | 7 | `Retry-After` no se respeta; GLM por UnoRouter no se pudo medir |
| CLI y documentación | 5 | 5 | — |

---

## 2. Decisiones, con su porqué

Las reglas que salen de aquí están en `CLAUDE.md`. Aquí va lo que no cabe allí:
por qué se decidió y qué se descartó.

### 2.1 Base

- **TypeScript sobre Node, sin framework:** el motor es un `while` y un
  `switch`. Se eligió por distribución (`npx`).
- **Dos dependencias de producción, contadas.** `openai@7` porque es el único que
  acepta `zod@4`.
- **`pedir` se inyecta:** el bucle entero se prueba sin API. Vitest para la
  batería; el banco va aparte y contra `dist/`.

### 2.2 `correr`

- **Asíncrono.** Con `spawnSync`, al cortar moría el hijo y el nieto (el servidor
  de `npm start`) quedaba vivo con el puerto ocupado; además la salida tenía
  techo de 1 MB y el hilo no atendía un Ctrl+C. Se mata con `taskkill /T /F` por
  ruta absoluta en Windows y con `detached` + `kill(-pid)` en POSIX (sin
  probar). **Descartado:** un `maxBuffer` más grande, que arreglaba el techo pero
  no el nieto.
- **El entorno se filtra por nombre** (`KEY|TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE`).
  Coste aceptado: un `NPM_TOKEN` de un registro privado no llega.
  [SUPUESTO: es raro en los proyectos a los que se apunta esto]

### 2.3 Contención de lo que escribe el modelo

- **Node:** `--permission --allow-fs-read=* --allow-fs-write=<raíz>`. Se lee de
  todo (los guiones cargan `node_modules`, y el daño medido era escribir). Sin
  procesos hijos, porque un nieto sin permisos escribiría donde quisiera. Se
  rechazan las `--allow-*`/`--permission` del modelo y se quita `NODE_OPTIONS`
  del hijo: las dos cosas abrían la caja [MEDIDO en `f56e2a3`].
  `npm`/`npx`/`tsc`/`vitest` quedan fuera porque necesitan procesos y cachés, y
  meterlos rompe que el agente corra las pruebas del proyecto. Cuesta ~80 ms por
  comando [MEDIDO en `3429ce3`].
- **Python:** un audit hook (PEP 578) inyectado por `PYTHONPATH` +
  `sitecustomize.py`, embebido como texto en `jaula.ts` porque `tsc` no copia un
  `.py` a `dist/`. Para escribir fuera, `os.open` crudo, nietos por `subprocess`
  y el lanzador `py` [MEDIDO en `6267bb6`, Python 3.12.5]. `-S`/`-I`/`-E` se
  rechazan mirando letra a letra, porque Python deja juntar opciones (`-Sc`). El
  guard carga antes que el código del modelo, y el `sitecustomize` del proyecto
  después y dentro de la caja: sin eso, el del usuario dejaba de cargarse en
  silencio [MEDIDO en `6267bb6`]. `python -m pytest` cae en la jaula y falla a
  propósito, con un error que dice que use `pytest`.
- **Descartado por razón de producto (lo decidió el usuario):** un usuario aparte
  del sistema y Sandboxie-Plus, porque piden administrador y eso mata el "npx y
  funciona". Docker, por los 4 GB de RAM (WSL2 se come más de un giga). Ojo:
  Docker **sí** funciona en Windows Home; el que pide Pro es Windows Sandbox.

### 2.4 Lo que viene del proyecto puede quitar permisos, nunca darlos

Es el principio detrás de tres decisiones más estrictas que Claude Code. No
conviene deshacerlas sin leer esto:

- **El modo plan rechaza `correr` entero.** No hay forma fiable de saber qué
  comando solo lee, y `NO_VERIFICAN` responde a otra pregunta (tiene `git` y
  `pip` dentro, que escriben de sobra).
- **`escuadron.json` solo restringe.** Vive en la carpeta de trabajo, que puede
  ser un repo recién descargado: un `allow` de ahí sería la puerta para que un
  tercero se autorice solo. En sus patrones el `*` cruza las barras a propósito
  (en una regla que prohíbe, pasarse es el lado seguro), y `mover` se mira por
  origen y por destino [MEDIDO en `a3ca440`: mirando solo el origen se podían
  meter archivos en la carpeta prohibida].
- **Los comandos guardados son solo del usuario.** Su texto se convierte en el
  encargo del usuario; si viniera de un repo ajeno, sería texto extraño hablando
  con su voz. El nombre se valida contra una lista blanca, no se limpia
  [MEDIDO en `405da7f`: sin eso, `/../secreto` leía un archivo de fuera].

### 2.5 Permiso, punto de retorno y notas

- **El permiso es solo para `borrar`, solo con TTY y NO por defecto.** Escribir
  y editar tienen deshacer, y preguntar por todo enseña a decir que sí sin leer.
  Negar y conceder [MEDIDO por el usuario en su terminal, 13-09].
- **Punto de retorno en diferido** (antes del primer cambio del turno, no al
  empezar) y en un git aparte. Los secretos de la raíz entran con `add -f`
  aunque el usuario los ignore. **Descartado:** forzar todo lo ignorado, porque
  lo ignorado suele ser lo pesado. `historia()` sale del reflog porque
  `volverA` hace `reset --hard`.
- **Las notas del proyecto van en el mensaje de sistema**, no en el de usuario:
  ahí `podar` no se las lleva.
- **`terminar` va el último de su tanda**, y se reordena antes de guardar el
  mensaje, porque hay plantillas que casan resultado y llamada por posición.
  [SUPUESTO: que alguna de NVIDIA NIM lo haga]

### 2.6 Tokens

Un hueco no es un cero, el total va PARCIAL si falta algo, y no hay tabla de
precios por defecto (caducaría mintiendo). Si el proveedor rechaza
`stream_options` con un 400 [MEDIDO contra el servidor de mentira, `3613660`], se
reintenta una vez sin pedirlo y se deja de pedir durante el proceso.
`rechazaElUso` exige que el mensaje nombre el campo: ensancharlo a "cualquier
400" apagaría el contador en silencio.

### 2.7 Descartado, para no volver a discutirlo

- **Subagentes:** meten otra dimensión en el banco y no dejan atribuir el cambio
  de pasos.
- **MCP y plugins:** explosión de superficie en un proyecto de dos dependencias.
- **Preguntar por todo:** ver §2.5, y en el banco no hay nadie delante.

---

## 3. Trabajo en progreso

**Nada quedó a medias.** [VERIFICADO: árbol limpio antes de esta reescritura,
sin stash, sin marcas `[pendiente]` y 272/272 en verde]

### Qué falta, por prioridad

1. **Rotar las claves de Token Harbor y UnoRouter.** Las dos se pegaron en el
   chat de una sesión, y la de Token Harbor se volvió a imprimir por un fallo del
   agente (§5). Lo hace el usuario en la web de cada proveedor, y después
   actualiza el `.env`. [DESCONOCIDO: si ya se rotaron] Si el agente empieza a
   devolver 401, es esto.
2. **Una copia fuera de esta máquina.** Sin remoto, un disco roto se lo lleva
   todo. [DESCONOCIDO: dónde lo quiere alojar el usuario y con qué cuenta]
3. **CI y pruebas de `cli.ts`** (+2 en Pruebas): la batería en cada commit y la
   CLI probada lanzando el proceso de verdad.
4. **Probar lo que está escrito y nunca se ejecutó:** Ctrl+C durante la pregunta
   de permiso (tiene que salir con 130), la rama POSIX de matar el árbol, y
   `--permission` y la jaula en Linux/macOS.
5. **Enseñar el razonamiento** (Bucle): DeepSeek manda `reasoning_content` y hoy
   se tira.
6. **Si vuelve el rojo por carga en `caja.test.ts`:** ponerle el mismo
   `vi.setConfig({ testTimeout: 30_000 })` que ya tiene `puntos.test.ts`. No se
   aplicó por quedar fuera de lo pedido.
7. **Lo grande, solo si se decide:** tareas en segundo plano (la más arriesgada,
   con procesos vivos entre turnos), hooks, hilos en disco e interfaz web.

---

## 4. Bugs abiertos

Los arreglados, con su error literal y su prueba, están en
`git show 3669ab7:handoff.md`.

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Node lo sujeta el runtime, Python lo salta `ctypes` y `pip`/`npx` no tienen nada. No se cierra con listas: pide aislamiento del sistema operativo |
| **Regex exponencial en `buscar`** | `(a+)+b` sobre 26 `a`: 5.337 ms [MEDIDO en la segunda auditoría, 13-09]. Lo cuadrático está acotado desde `212c378`; lo exponencial en una línea corta sigue colgando. Arreglo posible: otro motor (RE2) o un hilo aparte. [SUPUESTO: el modelo casi nunca la escribe] |
| **Varianza entre corridas** | No es un fallo: es información. La misma tarea da de 8 a 14 pasos, y por eso N≥5 |
| **Un `content` de `"\n\n"` deja líneas en blanco** | DeepSeek lo manda [MEDIDO el 12-09]. Cosmético |
| **Un `.env` en una subcarpeta ignorada no entra en el punto** | Solo entran los secretos de la raíz. `borrar` y `mover` sí los protegen. [SUPUESTO: poco común] |
| **Argumentos JSON cortados** | Se detectan y se dice cómo partir el archivo. [SUPUESTO: que pase con estos modelos; el banco no escribe archivos grandes] |
| **Ctrl+C sale con `process.exit(130)`** | [SUPUESTO: ahí también puede salir el 127 de Node 24 en Windows] (ver `CLAUDE.md`) |

---

## 5. Trampas que no están en `CLAUDE.md`

- **Git Bash reescribe rutas y argumentos.** MSYS convirtió `/noexiste` en
  `C:/Program Files/Git/noexiste`: la CLI lo tomó como encargo y **gastó una
  llamada al API**. Y no convierte las rutas dentro de una lista separada por
  `;`, así que un `PYTHONPATH` de sonda salió basura. **Para pruebas a mano de la
  CLI y sondas de rutas, usa PowerShell**, y si pueden llegar al modelo, lánzalas
  desde una carpeta sin `.env`.
- **`${VAR:-x}` en bash imprime la clave** cuando la variable está puesta. Así
  se volvió a exponer la de Token Harbor. Para comprobar que existe sin
  enseñarla, `${VAR:+(puesta)}`; mejor todavía, no tocar la variable.
- **El rojo por carga.** Con el banco corriendo o con poca RAM libre, las pruebas
  que lanzan procesos de verdad (`puntos`, `caja`) pasan del plazo de 5 s. La
  suite sola pasa. Mira la RAM libre antes de tocar código.
- **Elegir mal el ejemplo hace una prueba inútil** (pasó tres veces el 13-09).
  `-Wignore::DeprecationWarning` no tiene ninguna mayúscula y no distinguía;
  la de la travesía plantaba un archivo que no existía. Por eso la regla de
  `CLAUDE.md` de ver cada prueba en rojo.
- **Un servidor de mentira manda lo que le digas.** La prueba del `usage` tiene
  que comprobar que lo *pedimos*, no solo que llega.
- **`stash pop` con `core.autocrlf=true` de sistema devuelve CRLF.** No rompe
  nada, pero vuelve a correr la batería.
- **Vitest no puede cortar una prueba síncrona:** un `spawnSync` bloquea el
  worker y el timeout no llega a dispararse.
- **`path.resolve` no sigue enlaces.** Para contener rutas hace falta `realpath`.
- **`readline` sin oyente de `SIGINT`** [SUPUESTO, documentación de Node]: un
  Ctrl+C en `question()` no resuelve la promesa. Por eso `cli.ts` cierra y sale
  con 130.

---

## 6. Entorno: dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `medir.js` | Entorno, o el `.env` de la carpeta desde la que se lanza la CLI |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional. Sin ella no sale columna de dinero |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

- **`escuadron-v2\.env`** existe y git lo ignora [VERIFICADO]. Tiene esas tres
  variables activas y las mismas tres comentadas debajo [VERIFICADO, solo los
  nombres]. Según la pasada anterior, lo activo es DeepSeek por Token Harbor y lo
  comentado, NVIDIA.
- **`medir.js` no lee ese `.env`.** Sin `OPENAI_API_KEY` en el entorno, copia
  `NVIDIA_API_KEY_MUSE` de **`..\escuadron\.env`**, el del v1 [VERIFICADO en
  `medir.js:70`]. Si el v1 se mueve, el banco se queda sin clave; y si no le
  pasas las variables, mide NVIDIA sin avisar (la cabecera de la tabla dice qué
  modelo midió).
- **Puntos de retorno:** `%LOCALAPPDATA%\escuadron\puntos\` (en POSIX,
  `$XDG_DATA_HOME` o `~/.local/share`). Borrarlos no toca el proyecto.
- **Comandos guardados:** `%LOCALAPPDATA%\escuadron\comandos\`.
- **Proveedores medidos:** NVIDIA NIM (`https://integrate.api.nvidia.com/v1`,
  `nvidia/nemotron-3-super-120b-a12b`) y Token Harbor
  (`https://tokenharbor.ai/v1`, `deepseek-v4.1-flash:free`, plan gratis con
  cuota semanal). GLM por UnoRouter no se pudo medir el 12-09: proveedor
  saturado y 1 petición por minuto en el plan gratis.

Banco con DeepSeek, desde bash y sin escribir la clave en la línea (la clave va
en el entorno, nunca en un archivo del repo):

```bash
OPENAI_BASE_URL=https://tokenharbor.ai/v1 ESCUADRON_MODELO=deepseek-v4.1-flash:free node medir.js 5
```

---

## 7. Preguntas abiertas

- **[DESCONOCIDO: si ya se rotaron las claves de Token Harbor y UnoRouter.]**
- **[DESCONOCIDO: dónde alojar la copia del repositorio y con qué cuenta.]**
- **[DESCONOCIDO: si `--permission`, la jaula de Python y matar el árbol
  funcionan igual en Linux y macOS.]** Solo se han ejecutado en Windows 11.
- **[DESCONOCIDO: a qué se deben los segundos de más del banco.]** El aislamiento
  cuesta ~80 ms por comando, que no explican +100 s por corrida, y el plan
  gratis dio de 26 a 97 s de dispersión en corridas idénticas. Para atribuirlo
  hay que repetirlo con la máquina en reposo.
- **[DESCONOCIDO: si el índice cambia algo con archivos mucho más grandes que
  1.132 líneas o con un modelo de contexto corto.]**
- **[DESCONOCIDO: cuánto acierta en tareas distintas de las tres del banco.]**
  Hay un fixture por tarea.
- **[DESCONOCIDO: cuántos falsos positivos da `pareceInyeccion` en repositorios
  reales.]** Probado con 6 frases que debe pillar y 4 que no.
- **[DESCONOCIDO: si GLM devuelve bien `tool_calls`.]**
- **[SUPUESTO: que un `sitecustomize` del usuario que escriba fuera de la carpeta
  al importarse es raro.]** Si pasa, ahora falla, porque se carga dentro de la
  caja.

---

## 8. Próximos pasos

1. **Verificar el punto de partida sin gastar API**, desde PowerShell y con la
   máquina en reposo:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status --short; git log --oneline -3   # arbol limpio; arriba, el commit de este handoff
   npm run todo                                # Tests 272 passed (272), sin "error TS"
   node banco/lectura/comprobar.js             # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si no da 272, para: el estado ya no es el de este documento. Si sale un rojo
   por plazo, mira la RAM libre antes que el código (§5).
2. **Rotar las claves** (lo hace el usuario) y comprobar con una tarea mínima que
   el `.env` nuevo contesta. Gasta una llamada.
3. **Crear el remoto privado** y subir `master`:
   `git remote add origin <url>` y luego `git push -u origin master`.
4. **CI y pruebas de `cli.ts`.**
5. **Ctrl+C en la pregunta de permiso**, en una terminal de verdad:
   `node dist/cli.js "borra suma.js" --dir trabajo`, pulsar Ctrl+C, y tiene que
   salir con 130 sin quedarse colgado.

---

*Cierre: **13 de septiembre de 2026**. Último commit con código: **`3613660`**,
en `master`, sin remoto. Este documento va en el commit siguiente y no puede
llevar su propio hash. Verificado al reescribir: 272/272 en verde, tipos limpios
y `dist/` con 16 módulos posterior al último cambio de `src/`.*
