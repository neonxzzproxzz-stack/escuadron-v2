# Handoff — escuadron v2 (TypeScript)

**Cierre: 14 de septiembre de 2026, tarde.** Último commit con código:
**`be42a68`** ("charla: la respuesta de texto tambien dice lo que costo"), rama
`master`. **No hay remoto**: el repositorio solo está en esta máquina.

**Este documento se reescribió entero el 13-09-2026** para que diga solo la
verdad de hoy. El anterior (1.809 líneas, con secciones apiladas que se
corregían unas a otras) está en `git show 3669ab7:handoff.md`: ahí siguen el
detalle de cada bug arreglado con su error literal (§4.1–4.32, §5.18–5.19), las
sondas, las tablas viejas del banco y la historia de cada decisión. Lo quitado
no era falso en su momento; se quitó porque ya no sirve para decidir nada.

**La reescritura no tocó código.** Lo marcado VERIFICADO se volvió a correr al
reescribir; lo marcado MEDIDO viene de las pasadas anteriores y no se repitió.

**Pasada del 14-09-2026, mañana: las pruebas de `cli.ts`** (§1.7). Solo se
añadió en `pruebas/`.

**Pasada del 14-09-2026, tarde: cuatro cambios en `src/` y una auditoría
propia** (§1.8): `Retry-After`, lo gastado al cortar con Ctrl+C, la regex de
`buscar` en otro hilo y el razonamiento en pantalla. Después, una prueba real
del usuario con DeepSeek (§1.9) confirmó el razonamiento y la línea de tokens
al cortar, y destapó un paso de más al contestar preguntas, arreglado en
`c136a29`; repetida, ya cerró sola en el paso 2. Y la respuesta de texto pasó
a decir lo que costó (`be42a68`). Todo eso se vio después con DeepSeek, en la
terminal del usuario. El banco de §1.5 es anterior a todo esto.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido al reescribir este documento (13-09) o en la pasada del 14-09. Trae el comando y el número |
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
| Tipos + pruebas | `npm run todo` | **314/314 en verde, 11 archivos**, tipos limpios (14-09 tarde, el mismo código que `be42a68`). 215 s de pruebas y 242 s en total con 445 MB de RAM libres; con 310 pruebas y 585 MB, 151 s. Por la mañana, con 285 pruebas, 107 s con 1.060 MB libres y 237 s con 324 MB: el tiempo lo manda la RAM libre |
| `dist/` al día | fechas de `dist/*.js` frente a `src/` | **16 módulos**, construidos el 14-09 a las 13:50; el último cambio de `src/` es de las 13:45 |
| Fixture del banco | `node banco/lectura/comprobar.js` | Falla como debe: `2 caso(s) mal`, código 1 (también el 14-09) |
| Las pruebas de la CLI se ven en rojo | 14 fallos metidos a mano en `cli.ts`, uno por vez (14-09) | 13 las tumban por su aserción; uno sobrevive (§1.7) |
| CLI sin API | `node dist/cli.js --ayuda` | Código 0 |
| Dependencias de producción | `npm ls --omit=dev --depth=0` | Dos: `openai@7.15.0`, `zod@4.6.2` |
| Runtime | `node --version` · `npm --version` · `python --version` | v24.15.0 · 11.12.1 · Python 3.12.5. `engines` pide `>=22.13.0` |
| Máquina | | Windows 11 Home, 3,7 GB de RAM |
| Marcas de trabajo a medias | buscar `[pendiente]`, `TODO`, `FIXME` en `src/` y `pruebas/` | Ninguna. Los `TODO` que salen son la palabra española (`puntos.ts:236`, `caja.ts:863`, `caja.test.ts:321` y `:423`) |

Estado del repo antes de escribir la pasada de la tarde del 14-09, salida literal:

```
$ git status --short          (vacio)
$ git stash list              (vacio)
$ git branch --show-current   master
$ git remote -v               (nada)
$ git log --oneline -5
01e241a handoff y claude.md: la prueba a repetida y los tokens en la respuesta de texto
be42a68 charla: la respuesta de texto tambien dice lo que costo
05da24e handoff y claude.md: la prueba real con deepseek y el cierre tras solo mirar
c136a29 bucle: contestar despues de solo mirar cierra el turno
0e810aa handoff y claude.md: la tarde del 14-09, la auditoria y las claves sin rotar
```

La historia anterior sale con `git log --oneline`.

### 1.2 Qué hace hoy el agente

Una línea por capacidad. El porqué está en §2 y la regla, en `CLAUDE.md`.

- **Bucle** (`src/bucle.ts`): presupuesto de pasos con techo duro, `plan` gratis
  con cupo, aviso al acercarse al final, un `terminar` que no cierra si lo
  escrito no se ejecutó, y cierre con la respuesta cuando es un saludo o una
  pregunta que solo pidió mirar (leer, buscar, listar), sin `plan`.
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
  `ESCUADRON_PRECIOS`. Al cortar con Ctrl+C también se dice lo gastado, avisando
  si una petición quedó a medias (`gastoAlCortar`), y lo dice la respuesta de
  texto a un saludo o a una pregunta.
- **Proveedor** (`src/modelo.ts`): streaming, reintentos propios con retroceso,
  `Retry-After` obedecido con un techo de 5 min de espera por paso, y el
  razonamiento (`reasoning_content`) en pantalla con el evento `pensando`, sin
  volver al historial.
- **`buscar` con regex** (`src/lectura.ts`) corre en otro hilo que se corta
  entero al acabarse el tiempo; la literal, en el mismo.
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
| Prueba automática de Ctrl+C (en la pregunta de permiso y a mitad de turno) | En Windows no se le puede mandar un Ctrl+C a un proceso de prueba, y la pregunta pide una terminal de verdad. Probado solo a mano: 130 en los dos (§2.5), y la línea de tokens vista en los dos (§1.9) |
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
| `uso.ts` | Tokens y coste: suma, PARCIAL, precios de `ESCUADRON_PRECIOS` y la línea al cortar (`describirAlCortar`) |
| `puntos.ts` | Punto de retorno: `crear`, `cambiosDesde`, `volverA`, `historia` |
| `herramientas.ts` | Las 10 herramientas, una declaración cada una (Zod), y `ejecutarHerramienta` |
| `edicion.ts` | Edición por texto exacto: todo o nada, con CRLF y BOM |
| `lectura.ts` | Topes, carpetas ignoradas, secretos, `recorrer`, `buscar` acotado (la regex, en otro hilo con el código como texto en `BUSCADOR`), `esquema` |
| `comando.ts` | Parte el comando y resuelve el ejecutable (`PATHEXT`, `.cmd` lanzado por su `.js`) |
| `modelo.ts` | Lo único que habla con el API: streaming, reintentos propios con `Retry-After` y techo por paso, vigilante de silencio, pide `include_usage`, junta el razonamiento aparte |
| `historial.ts` | `historialRoto`, `podar`, `encogerResultadosViejos` |
| `notas.ts` | Notas del proyecto, `pareceInyeccion` y `enmarcarSiDaOrdenes` |
| `eventos.ts` | El contrato tipado de eventos |
| `cli.ts` | La cara de terminal: pinta (el razonamiento en gris), pregunta el permiso, `--plan`, `/nombre`, `--puntos`, `--deshacer`, y todo Ctrl+C por `salirPorCtrlC` |

**`pruebas/`:** 11 archivos de prueba (`bucle`, `caja`, `cli`, `comandos`,
`historial`, `lectura`, `modelo`, `notas`, `puntos`, `tareas`, `uso`), el arnés
`banco.ts` (`ModeloDeMentira`, `CajaDePrueba`, `deTipo`) y `desde-fuente.mjs`,
el gancho que deja lanzar `src/cli.ts` sin `dist/`. Ninguna prueba sale a la red
salvo a `127.0.0.1` [MEDIDO en `3613660`; en `cli`, porque `OPENAI_BASE_URL`
apunta siempre ahí y cada proceso arranca en una carpeta sin `.env`].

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

**Ojo: esta tabla es anterior a `60a848d`.** Desde entonces cambian las esperas
entre reintentos, `buscar` con regex paga 90-170 ms por arrancar su hilo y el
razonamiento sale por pantalla. [SUPUESTO: los pasos no cambian, porque el
modelo ve lo mismo] Hay que repetirla (§3).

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

### 1.6 Score: 91/100

Sobre lo que es: un esqueleto de agente, no un producto terminado.

| Eje | Peso | Nota | Por qué no tiene más |
|---|---|---|---|
| Seguridad y contención | 20 | 19 | No hay muro contra código dirigido: Python cae con `ctypes` y `pip`/`npx` no tienen caja |
| Bucle e historial | 15 | 14 | La CLI es de un turno; el razonamiento se pinta entero, sin forma de ocultarlo; un encargo que empiece leyendo sin `plan` puede cerrarse con un texto a medias (§4) |
| Herramientas | 15 | 14 | El índice no baja pasos; la búsqueda literal bloquea el hilo hasta 5 s |
| Deshacer | 10 | 9 | Secretos solo de la raíz |
| Pruebas y verificabilidad | 15 | 14 | Sin CI; nada corrido en Linux/macOS; Ctrl+C en el permiso y el 127 de Node sin prueba que los vea |
| Medición con modelos reales | 10 | 8 | N=5 con un fixture por tarea; segundos sin atribuir; la tabla es anterior a `60a848d` |
| Operación con proveedores | 10 | 8 | `Retry-After` solo visto contra un servidor de mentira; GLM por UnoRouter no se pudo medir |
| CLI y documentación | 5 | 5 | — |

### 1.7 Las pruebas de la CLI — [MEDIDO en `ab78a46`; la del razonamiento, en `60a848d`]

`pruebas/cli.test.ts`: 14 pruebas, ~40 s sola. Cada una lanza `src/cli.ts` como
proceso aparte (`node --experimental-transform-types --import
pruebas/desde-fuente.mjs`) contra un proveedor de mentira en `127.0.0.1`, desde
una carpeta temporal sin `.env` y con `LOCALAPPDATA`/`XDG_DATA_HOME` de usar y
tirar. Lee el fuente, no `dist/`, como el resto de `npm test`.

**Lo que sujetan:**

- Los códigos de salida. 0: cerró. 1: turno agotado, error del proveedor, sin
  clave o `--deshacer` fallido. 2: mal llamada (sin encargo, `--pasos`
  inválido, `/comando` que no existe).
- Que la ayuda, los errores de llamada, `--puntos` y `--deshacer` no hacen ni una
  petición, y que `--pasos` se mira antes que la clave.
- La clave del `.env` de la carpeta desde la que se lanza, `--base-url` por
  encima del entorno, `--modelo` y `--dir`.
- La orden de deshacer impresa: lleva `--dir`, su punto sale en `--puntos` y
  `--deshacer` con él quita lo escrito.
- `--plan` (lo dice, no enseña programas, no escribe), `/fallo` con `$ARGS`,
  nada de color en una tubería, y que sin terminal `borrar` no pregunte ni se
  cuelgue.
- El razonamiento: sale antes de la herramienta que decide, y no se le reenvía
  al modelo.

**Cómo se vieron en rojo.** El código ya existía, así que no había versión vieja
contra la que correrlas. Se metieron 14 fallos a mano en `cli.ts`, uno por vez,
cada uno contra su prueba, y se restauró el archivo: `exit()` en vez de
`exitCode`, sin encargo con 0, la clave antes que `--pasos`, preguntar sin
terminal, `--plan` sin pasar al bucle, sin leer `.env`, sin `--base-url`, color
siempre, `/comando` sin lo de detrás, turno agotado con 0, la orden sin `--dir`,
`--deshacer` fallido con 0, sin `--dir` y `/comando` inexistente que sigue.
**13 tumbaron su prueba por la aserción.** El guion era de usar y tirar y no
está en el repo.

**Lo que NO sujetan:**

- **El 127 de Node 24 en Windows.** Con `process.exit()` en lugar de `exitCode`,
  contra `127.0.0.1` sale con 1 igual: ese fallo sobrevive. El arreglo solo está
  medido contra un proveedor de verdad (§4).
- **Ctrl+C en la pregunta de permiso:** necesita una terminal de verdad. Se
  probó a mano (§2.5).
- **Pegar la orden de deshacer tal cual.** La llamada impresa es
  `node ".../cli.ts"`, que sin las banderas de la prueba no arranca; la prueba
  saca de ella el punto y la carpeta.
- **Node 22.13 y Linux/macOS:** solo corrido en Windows con v24.15.0 (§7).
- **La línea de tokens al cortar con Ctrl+C:** en Windows no se le puede mandar
  un Ctrl+C a un proceso de prueba (§1.8).

### 1.8 Lo de la tarde del 14-09 — [MEDIDO en `60a848d`]

Cuatro cambios en `src/`. Cada uno lleva su prueba vista en rojo antes del
arreglo: 23 de las 25 pruebas nuevas; las otras 2 son seguros que ya pasaban.
Todo sin gastar API.

| Qué | Cómo quedó | Lo medido |
|---|---|---|
| **`Retry-After`** (`modelo.ts`) | Se obedece en segundos, en ms (`retry-after-ms`) o como fecha. Las esperas de un paso se **suman** y no pasan de 5 min (`ESPERA_MAX_POR_PASO`); si no caben, para y dice cuánto pidió el proveedor. Al agotarse los reintentos, el error también lo dice | Contra el servidor de mentira: con `Retry-After: 1` y un retroceso de 1 ms, el reintento sale a los ≥900 ms (sin el arreglo, a los 25 ms). Con `3600`, para a la primera sin reintentar |
| **Lo gastado al cortar con Ctrl+C** (`bucle.ts`, `uso.ts`, `cli.ts`) | Los dos Ctrl+C salen por `salirPorCtrlC`: `✗ Interrumpido…` y la línea de tokens. Con una petición a medias añade `(sin contar la peticion que se corto)`; si no llegó ninguna respuesta, "no se sabe", nunca un 0 | La línea, probada desde `Conversacion` en la pregunta de permiso y a mitad de petición. En una terminal real, vista a mitad de turno (§1.9) |
| **La regex de `buscar` en otro hilo** (`lectura.ts`) | Con `regex: true` busca un `Worker` con el código como texto (`BUSCADOR`), que se corta entero al acabarse el presupuesto; lo encontrado hasta ahí sale como PARCIAL. Tapar secretos y recortar se hace al volver (`anotar`). `buscar`, `formatear` y `caja.buscar` pasan a async | Sonda con Node v24.15.0: `worker.terminate()` corta `(a+)+b` en 8-18 ms, y arrancar el hilo cuesta 90-170 ms. `(a+)+b` sobre 27 `a` tardó **28 s** en el mismo hilo, con la batería corriendo; ahora se corta con el presupuesto de la prueba, 500 ms |
| **El razonamiento en pantalla** (`modelo.ts`, `eventos.ts`, `cli.ts`) | `reasoning_content` (o `reasoning`) se junta aparte en `Ensamblador.pensado`, sale con el evento `pensando` y la CLI lo pinta en gris tras `(piensa)`. No entra en la respuesta ni en el historial | Contra el servidor de mentira, con la CLI lanzada de verdad y con DeepSeek real (§1.9) |

**Auditoría propia antes de cerrar**, sobre el primer diff de la tarde: 5
hallazgos de código y 1 de documentación. Se arreglaron cuatro, cada uno con su
prueba en rojo:
- el techo de espera era por reintento, y podía llegar a 6 × 5 min = 30 min;
- el último reintento no decía la espera pedida;
- `gastoAlCortar` seguía dando el gasto de un turno ya terminado;
- 300,4 s se redondeaba a "300 s".

El quinto no se podía probar aquí, que la línea de tokens se viera de verdad al
cortar: lo vio el usuario después (§1.9).

### 1.9 La prueba real del usuario — [MEDIDO por el usuario, 14-09]

Una corrida en su PowerShell, con `dist/` de `60a848d` y DeepSeek V4.1 Flash
`:free` por Token Harbor: `node dist/cli.js "lee suma.js y dime en una frase que
hace" --dir <carpeta con suma.js>`.

- **El razonamiento se ve.** Salió `(piensa) The user asks to read suma.js…` en
  gris, antes de `leer_archivo`. Token Harbor lo manda; no se sabe con cuál de
  los dos nombres de campo.
- **La línea de tokens al cortar se ve.** Ctrl+C con una petición en marcha:
  `✗ Interrumpido…` y `7287 tokens, 7141 de entrada, 146 de salida, 3456 de
  cache  (sin contar la peticion que se corto)`, código 130.
- **Destapó un paso de más.** Contestó bien en el paso 2 ("`suma.js` exporta una
  función…") y el bucle abrió un paso 3: solo contaba como charla un texto sin
  NINGUNA herramienta en el turno, y leer ya contaba como trabajo. La marca "sin
  contar la petición que se cortó" prueba que ya estaba pidiendo otra vuelta.
  Arreglado en `c136a29` (§2.8), con la prueba vista en rojo. **Repetida tras
  el arreglo:** cerró sola en el paso 2, con código 0.
- **Esa respuesta no decía lo que costó.** La `charla` no llevaba el gasto, y
  desde `c136a29` es como acaba cualquier pregunta sobre el proyecto. Desde
  `be42a68` lo lleva y la CLI lo pinta, con dos pruebas vistas en rojo. **Visto
  con DeepSeek** (`dist/` de `be42a68`): debajo de la respuesta salió `7263
  tokens, 7141 de entrada, 122 de salida, 3456 de cache`, cerró en el paso 2 y
  salió con código 0.
- **Ctrl+C en la pregunta de borrar, también con la línea de tokens** (`dist/`
  de `be42a68`): `✗ Interrumpido…` y `11.540 tokens, 10.728 de entrada, 812 de
  salida, 10.368 de cache`, sin la marca de petición a medias (en la pregunta no
  hay ninguna), código 130 y `suma.js` intacto. La pregunta esperó sin que la
  contestara ninguna tecla. **Con esto, todo lo del 14-09 está visto en una
  terminal real.**
- **Dos detalles de aspecto del razonamiento**, sin fallo: a partir de la
  segunda línea sale pegado al margen en vez de alineado con `(piensa)`, y uno
  largo llena la pantalla (unas 20 líneas en un paso, para decidir borrar un
  archivo de 2). Pendiente menor en §3.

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
  Negar y conceder [MEDIDO por el usuario en su terminal, 13-09]. **Ctrl+C
  durante la pregunta** corta en el acto, sale con **130**, no da un paso más y
  deja el archivo intacto, sin punto de retorno (el permiso va antes)
  [MEDIDO por el usuario, 14-09, una corrida: Windows PowerShell, Node v24.15.0,
  `dist/`, DeepSeek por Token Harbor]. No sale el 127 que se temía. **El Ctrl+C
  a mitad de turno también se probó:** pulsado en el paso 1, con la petición al
  modelo en marcha, sale `✗ Interrumpido…`, **130** y el archivo intacto
  [MEDIDO por el usuario, 14-09, una corrida, mismo entorno]. Tampoco sale el
  127. Las dos corridas son de antes de `60a848d`: desde entonces los dos salen
  por `salirPorCtrlC`, con `✗ Interrumpido…` y la línea de tokens, y así se vio
  en los dos (§1.9).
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

### 2.8 Proveedor, búsqueda y razonamiento (14-09)

- **El techo de espera es por paso, sumando.** 5 min, porque un límite por
  minuto pide ~60 s y esperarlo es lo correcto, y lo que pase de minutos es una
  cuota, no un atasco. Con el techo por reintento eran hasta 30 min. Y nunca se
  espera menos que el primer escalón del retroceso, aunque el proveedor diga 0:
  no se le martillea. **Descartado:** reintentar antes de lo que pide el
  proveedor, que es gastar para oír lo mismo.
- **La regex, en un `Worker`; la literal, no.** La literal va escapada, así que
  es lineal, y un hilo cuesta 90-170 ms por búsqueda. **Descartado sin probar:**
  RE2, por ser otra dependencia de producción en un proyecto que las cuenta, y
  el motor lineal experimental de V8 por bandera, por experimental y porque no
  admite retrorreferencias.
- **El código del hilo va como texto**, igual que el guard de Python: corre igual
  desde `dist/` que desde las pruebas, que leen el fuente.
- **El razonamiento no marca `emitido`.** Si el proveedor se cae mientras el
  modelo piensa, se reintenta aunque el texto gris salga dos veces: perder el
  paso sería peor.
- **El razonamiento no vuelve al modelo:** reenviarlo pagaría sus tokens en cada
  paso.
- **Un texto sin herramientas cierra el turno si en el turno solo se miró**
  (`c136a29`). Leer, buscar y listar no cuentan como trabajo; `plan` sí, porque
  el prompt obliga a llamarlo en cuanto hay trabajo, y una herramienta
  desconocida también. Coste aceptado: un encargo que empiece leyendo sin `plan`
  y suelte un texto a mitad se cierra a medias (§4). Lo decidió el usuario sin
  medirlo antes; la recomendación era pasar primero el banco.

---

## 3. Trabajo en progreso

**Nada quedó a medias.** [VERIFICADO el 14-09 por la tarde: árbol limpio tras
`be42a68`, sin stash y 314/314 en verde]

### Qué falta, por prioridad

1. **Las claves de Token Harbor y UnoRouter NO se rotan: lo decidió el usuario
   el 14-09.** Las dos se pegaron en el chat de una sesión, y la de Token Harbor
   se volvió a imprimir por un fallo del agente (§5). Riesgo aceptado. Si algún
   día el agente devuelve 401, puede ser esto.
2. **Una copia fuera de esta máquina.** Sin remoto, un disco roto se lo lleva
   todo. [DESCONOCIDO: dónde lo quiere alojar el usuario y con qué cuenta]
3. **CI** (+1 en Pruebas): la batería en cada commit, en Windows, Linux y macOS,
   con Node 22.13 y 24. De paso contestaría casi todo §7: la rama POSIX,
   `--permission` y la jaula fuera de Windows, y si las pruebas de la CLI
   arrancan en 22.13. Pide el remoto antes.
4. **Probar lo que está escrito y nunca se ejecutó:** la rama POSIX de matar el
   árbol, y `--permission` y la jaula en Linux/macOS. Pide el CI del punto 3.
5. **Cómo se ve el razonamiento** (menor, CLI): a partir de la segunda línea sale
   pegado al margen en vez de alineado con `(piensa)`, y uno largo llena la
   pantalla sin forma de ocultarlo ni acortarlo [visto por el usuario el 14-09:
   unas 20 líneas en un paso].
6. **Repetir el banco, N=5** (casi una hora de API): la tabla de §1.5 es
   anterior a `60a848d`, y además dirá si el cierre de `c136a29` corta encargos
   a medias (§4).
7. **Si vuelve el rojo por carga en `caja.test.ts`:** ponerle el mismo
   `vi.setConfig({ testTimeout: 30_000 })` que ya tiene `puntos.test.ts`. No se
   aplicó por quedar fuera de lo pedido.
8. **Lo grande, solo si se decide:** tareas en segundo plano (la más arriesgada,
   con procesos vivos entre turnos), hooks, hilos en disco e interfaz web.

---

## 4. Bugs abiertos

Los arreglados, con su error literal y su prueba, están en
`git show 3669ab7:handoff.md`.

| Qué | Estado |
|---|---|
| **No hay muro contra código dirigido** | Node lo sujeta el runtime, Python lo salta `ctypes` y `pip`/`npx` no tienen nada. No se cierra con listas: pide aislamiento del sistema operativo |
| **Una búsqueda sin coincidencias puede lanzar dos búsquedas más** | Para dar pistas (ignorando mayúsculas y quitando `en`), cada una con su presupuesto de 5 s: hasta ~15 s. Ya pasaba antes de `60a848d`. La de sin `en` busca el patrón como literal aunque se pidiera regex |
| **Varianza entre corridas** | No es un fallo: es información. La misma tarea da de 8 a 14 pasos, y por eso N≥5 |
| **Un `content` de `"\n\n"` deja líneas en blanco** | DeepSeek lo manda [MEDIDO el 12-09]. Cosmético |
| **Un `.env` en una subcarpeta ignorada no entra en el punto** | Solo entran los secretos de la raíz. `borrar` y `mover` sí los protegen. [SUPUESTO: poco común] |
| **Argumentos JSON cortados** | Se detectan y se dice cómo partir el archivo. [SUPUESTO: que pase con estos modelos; el banco no escribe archivos grandes] |
| **Una pregunta de permiso se contestó "no" sin Ctrl+C** | [DESCONOCIDO: por qué] Primera corrida a mano del 14-09: nada más salir `¿Borrar suma.js? [s/N]`, se negó y el turno siguió hasta cerrar. En la segunda, sin tocar el teclado, esperó como debe. [SUPUESTO: una tecla pulsada o texto seleccionado mientras el agente trabajaba] Si fue eso, lo tecleado de antemano contesta la pregunta, y una `s` autorizaría borrar sin llegar a verla. Si vuelve a pasar sin tocar nada, es un fallo |
| **Ninguna prueba ve el 127 de Node 24** | Arreglado con `exitCode` [MEDIDO el 12-09 contra un proveedor de verdad], pero quitar el arreglo deja la batería en verde (§1.7). No lo quites fiándote de las pruebas |
| **Un encargo puede cerrarse a medias con un texto** | Desde `c136a29`: si el modelo empieza leyendo sin llamar a `plan` y suelta un texto sin herramientas, el turno se da por respuesta y se cierra. [DESCONOCIDO: cuántas veces se salta DeepSeek el `plan`] Lo dirá el banco (§3) |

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
- **Node no arranca `src/` solo borrando tipos.** [MEDIDO el 14-09, v24.15.0]
  `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` en `bucle.ts:242`, por las propiedades en
  el constructor; y el fuente importa `./x.js`, que solo existe tras `tsc`. Por
  eso `--experimental-transform-types` más `pruebas/desde-fuente.mjs`. Un grep de
  `constructor(private` no las encuentra: el constructor está partido en líneas.
- **El primer mensaje de usuario no es el encargo tal cual.** El bucle lo
  encuadra como `Carpeta de trabajo: …\n\nMensaje del usuario: …`. Una prueba
  que compare el `content` entero sale en rojo sin que la CLI falle.
- **Probar la CLI a mano en la consola de Windows.** Con texto seleccionado,
  Ctrl+C copia en vez de cortar. No toques el teclado mientras el agente trabaja:
  puede contestar la pregunta de permiso (§4). Y lánzala desde la carpeta del
  repo: desde `System32` sale `MODULE_NOT_FOUND` por `dist\cli.js`, y el `.env`
  se lee de la carpeta desde la que se lanza.
- **Buscar pruebas desactivadas con grep da falsos positivos:** `xit(` casa
  dentro de `process.exit(`. Salieron dos en la auditoría del 14-09.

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

- **[DESCONOCIDO: qué cabeceras de espera mandan de verdad Token Harbor, NVIDIA y
  UnoRouter.]** `Retry-After` solo se ha visto contra un servidor de mentira.
- **[DESCONOCIDO: si DeepSeek por Token Harbor manda el razonamiento en
  `reasoning_content` o en `reasoning`.]** Que lo manda, sí [MEDIDO por el
  usuario, 14-09]; el agente acepta los dos nombres y no dice cuál llegó.
- **[DESCONOCIDO: cuántas veces empieza DeepSeek un encargo sin llamar a
  `plan`.]** Desde `c136a29` es lo que decide si un texto a mitad cierra el turno
  (§4).
- **[DESCONOCIDO: cuánto cambia el hilo de `buscar` los segundos del banco.]**
  Cuesta 90-170 ms por búsqueda con regex.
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
- **[DESCONOCIDO: si `--experimental-transform-types` existe y se porta igual en
  Node 22.13, el suelo de `engines`.]** Las pruebas de la CLI solo se han corrido
  en v24.15.0. Si falta, salen en rojo, no en falso verde.
- **[DESCONOCIDO: si el 127 de Node 24 se puede provocar sin un proveedor de
  verdad.]** Contra un servidor HTTP en `127.0.0.1` no sale.

---

## 8. Próximos pasos

1. **Verificar el punto de partida sin gastar API**, desde PowerShell y con la
   máquina en reposo:

   ```
   cd C:\Users\samuel\escuadron-v2
   git status --short; git log --oneline -3   # arbol limpio; arriba, el commit de este handoff
   npm run todo                                # Tests 314 passed (314), sin "error TS"
   node banco/lectura/comprobar.js             # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Si no da 314, para: el estado ya no es el de este documento. Si sale un rojo
   por plazo, mira la RAM libre antes que el código (§5).
2. **Repetir el banco** (§3, punto 6), con `dist/` construido después del último
   cambio de `src/`.
3. **Crear el remoto privado** y subir `master`:
   `git remote add origin <url>` y luego `git push -u origin master`.
4. **CI** en Windows, Linux y macOS, con Node 22.13 y 24 (§3).
5. **Si se quiere, el aspecto del razonamiento** (§3, punto 5).

---

*Cierre: **14 de septiembre de 2026, tarde**. Último commit con código:
**`be42a68`**, en `master`, sin remoto. Este documento va en el commit siguiente
y no puede llevar su propio hash. Verificado el 14-09: 314/314 en verde, tipos
limpios y `dist/` construido después del último cambio de `src/`. Ctrl+C: 130 en
la pregunta de permiso y a mitad de turno, probado a mano por el usuario. Con
DeepSeek de verdad: razonamiento visible, línea de tokens en la respuesta de
texto y al cortar (a mitad de turno y en la pregunta de borrar), y una pregunta
que pide leer cierra en el paso 2. Las claves no se rotan, por decisión del usuario.*
