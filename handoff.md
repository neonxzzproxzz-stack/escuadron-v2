# Handoff — escuadron v2 (TypeScript)

**Fecha: 13 de septiembre de 2026.** Tercera pasada: la media caja de Python.

**Último commit con código: `3613660`** ("uso: contar lo que cuesta un turno, y
decirlo cuando no se sabe"), rama `master`. Detrás van `405da7f` (comandos
guardados), `a3ca440` (reglas de permiso), `2ed4af8` (modo plan) y `6267bb6` (la
jaula de Python). Este `handoff.md` va en el commit siguiente, así que no lleva
su propio hash: `git log` lo enseña. **No hay remoto**: el repositorio solo está
en esta máquina.

**Todo lo de este documento se sacó ejecutando comandos en esta sesión**, no de
memoria. Lo que no se pudo comprobar así va marcado.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Se comprobó ejecutando algo en esta sesión. Trae el número y el comando |
| **[VERIFICADO, v1]** | Se midió en el proyecto Python `..\escuadron`. **No se ha vuelto a medir aquí** |
| **[SUPUESTO]** | Se cree por buenas razones, pero nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va escrita tal cual |

**Reglas permanentes: en `CLAUDE.md`.** Aquí no se duplican; se referencian.

**Documentos hermanos:** `..\escuadron\handoff-v2-typescript.md` (las reglas del
v1 que este proyecto implementa, con su porqué largo) y `..\escuadron\handoff.md`
(el estado del v1, con el código y la prueba de cada regla).

---

## 0.0 LA JAULA DE PYTHON, Y LO QUE SE LE COPIÓ A CLAUDE CODE — 13 de septiembre de 2026 (tercera pasada)

**Esta sección manda sobre todo lo que venga después, §0.0a incluida.** Donde
algo de abajo diga que `python` no está contenido, vale lo de aquí. Nada de esta
sección se escribió de memoria: sale de sondas y de corridas cuya salida literal
se leyó.

**Commiteado en `6267bb6`**: 5 archivos, +532 −25, con `src/jaula.ts` nuevo.
Este handoff va en el commit siguiente, como es costumbre aquí.

### Por qué NO fue un contenedor, ni un usuario aparte

El encargo era cerrar el agujero que sobrevivió a la caja de Node: [medido en el
v1] `python -c open('C:/.../fuera.txt','w')` escribía fuera y devolvía código 0.

§0.0a daba por siguiente paso **un usuario aparte del sistema**. **Queda
descartado, y lo descartó el usuario con una razón de producto:** el agente es
para cualquiera que lo baje, y pedirle a un desconocido que sea administrador y
se cree una cuenta a mano mata la propiedad de "npx y funciona". Por lo mismo se
descartan **Docker** (4 GB de RAM aquí, y WSL2 se come más de un giga; ojo al
mito que salió en la conversación: en Windows **Home sí funciona** — el que pide
Pro es Windows Sandbox) y **Sandboxie-Plus** (solo Windows, driver de kernel,
admin).

Lo que se hizo: **un audit hook (PEP 578) inyectado por `PYTHONPATH` +
`sitecustomize.py`**, que `site` importa ANTES del código del modelo. Sin admin,
sin instalar nada, en cualquier sistema y con cero dependencias. Vive en
`src/jaula.ts`, **embebido como texto**: `tsc` solo traduce `.ts`, así que un
`.py` suelto no llegaría a `dist/` sin un paso de copia y otra entrada en
`files`.

### Lo que la jaula SÍ para — VERIFICADO, sonda contra Python 3.12.5

Cada caso comprueba el **daño** (si el canario aparece en disco), no el mensaje.

| Caso | Resultado |
|---|---|
| Escribir **dentro** de la carpeta | bien, código 0 — no rompe el trabajo normal |
| Escribir **fuera** (`python -c` y `python guion.py`) | `PermissionError`, y el archivo **NO aparece** |
| `os.open` crudo fuera (saltarse `open()`) | bloqueado: audita también el bajo nivel |
| Lanzar un **nieto** con `subprocess` | bloqueado en `subprocess.Popen` |
| El lanzador **`py`** de Windows | **también cubierto** [medido]: el hook saltó, canario intacto |
| `python -S` | el hook **no carga** → por eso `-S`/`-I`/`-E` se rechazan |

### Y lo que NO es — escrito en el código, el README y `CLAUDE.md`

**Es media caja: para accidentes, NO un muro.** El hook corre dentro del mismo
intérprete que el código del modelo, así que código dirigido lo salta (`ctypes`
llama al sistema por debajo). **No es equivalente a la caja de Node**, que la
sujeta el runtime. Están dichas como garantías distintas a propósito, y esa
frase está en `CLAUDE.md` para que nadie las iguale luego.

`pip` y `npx` siguen fuera de todo (descargan y ejecutan código de fuera), y
`pip`/`pytest` quedan fuera de la jaula igual que `npm`/`vitest`: son
herramientas del proyecto. **`python -m pytest` iría a la jaula y fallaría**; es
deliberado y el error dice que use `pytest`.

### Las decisiones, con su porqué

1. **Se rechazan `-S`, `-I` y `-E`**, que apagan el guard antes de instalarse.
   Es el equivalente exacto de las `--allow-*` de node.
2. **Se miran por LETRA, no por token.** Python deja juntarlas (`-Sc` es `-S` y
   luego `-c`), y `-W`/`-X` se comen su valor. Ver el fallo de abajo.
3. **El guard se carga ANTES del código del modelo y el `sitecustomize` del
   proyecto DESPUÉS del hook**, para que lo que traiga quede dentro de la caja
   también: un `sitecustomize` puede venir de un repo ajeno, y con `-c` la
   carpeta actual está en `sys.path`.
4. **Si el guard no se puede preparar, se dice** en el resultado en vez de
   fingirlo, igual que hace Node por debajo de v22.13.

### Pruebas: 11 nuevas (210 → **221**), y dos correcciones a mí mismo

**VERIFICADO:** `npm run todo` → **221/221 en verde, 8 archivos, tipos limpios**,
70,5 s con la máquina sana (618 MB libres, 31 % CPU). Y `dist/` construido
después del último cambio de `src/`: **13 módulos** (antes 12; el nuevo es
`jaula.js`).

Las 5 de comportamiento se vieron **en rojo primero y por daño real** (`PISADO`,
`PISADOo`, `NIETO`, y `-S` corriendo con código 0). Pero dos cosas salieron mal
y conviene que queden escritas, porque las dos son trampas repetibles:

- **Una prueba unitaria que pasaba contra las DOS versiones**, o sea que no
  probaba nada. El ejemplo elegido era `-Wignore::DeprecationWarning`, y sus
  `e` son **minúsculas**: no distinguía. Con `-Wignore::ImportWarning` (`I`
  mayúscula) salió roja de verdad, y destapó un fallo real: la versión que
  miraba el token entero **rechazaba una invocación legítima de Python**.
- **Una sonda contaminada por Git Bash.** MSYS convierte rutas POSIX a Windows
  para programas nativos, **pero no en una lista separada por `;`**: el
  `PYTHONPATH` de la sonda era basura y medí lo que no era. Repetida en
  PowerShell con rutas nativas. *Para sondas de rutas en esta máquina, usa
  PowerShell.*

### El `sitecustomize` del proyecto: agujero encontrado y ARREGLADO

Nuestro guard va **delante** en el `PYTHONPATH` para que gane, y `site` solo
importa el **primer** `sitecustomize` que encuentra. [medido] El del usuario
**dejaba de cargarse en silencio**: un proyecto que lo use para configurarse se
rompía sin que nadie se enterara. Ahora, tras instalar el hook, se carga el
siguiente que haya en la ruta. **Tres pruebas**: una vista en rojo (`expected
'codigo de salida: 0\nfin' to contain 'EL SUYO CARGO'`), otra que vigila que
recuperarlo **no abra la caja**, y una tercera para cuando **el suyo revienta**.
Esa última también se vio en rojo: sin el `except` del guard, `site` escribe en
stderr `Error in sitecustomize; set PYTHONVERBOSE for traceback: RuntimeError:
el suyo peta`, y eso viaja al modelo como si el comando hubiera fallado — un
paso perdido por una configuración que no tiene nada que ver con la tarea. La
caja aguanta igual porque el hook se instala **antes** de cargar el suyo, y la
prueba lo sujeta.

### Score tras la jaula: **85 / 100** (antes 84) — el final de la pasada es 88, más abajo

Sube un solo eje, **Seguridad y contención de 17 a 18**: se cierra contra
accidentes el agujero medido del v1, el único que no tenía red debajo (el
deshacer no cubre lo que se escribe FUERA de la carpeta de trabajo). **No sube
más** porque no es un muro: `ctypes` lo salta, y `pip`/`npx` siguen sin caja. El
`+2` que falta sigue pidiendo aislamiento del sistema operativo.

### Lo que sigue sin saberse

- **[DESCONOCIDO: si la jaula se comporta igual en Linux y macOS.]** El
  mecanismo es CPython estándar, pero **solo se ha ejecutado en Windows 11 con
  Python 3.12.5**. Es la misma incógnita que ya tenía `--permission`.
- **[SUPUESTO]** que un `sitecustomize` del usuario que escriba fuera de la
  carpeta al importarse es raro. Si lo hiciera, ahora fallaría: se carga dentro
  de la caja, y es la decisión 3 de arriba.
- ~~**Sin banco.**~~ **CORREGIDO al cerrar la pasada:** el banco SÍ se corrió
  (N=5, DeepSeek), y su tabla —con tokens— está más abajo, en "El banco, con
  todo lo de hoy dentro". Es esa la última válida, no la de §0.2. Resultado
  corto: **no costó pasos**.
- **Una trampa que volvió a aparecer:** `caja.test.ts` lanza procesos de verdad
  y la prueba de las comillas se puso roja por el plazo de 5 s **bajo carga**
  (sola pasa en 2,24 s; la batería tardó 133 s en vez de 96 s). No es del
  código. El arreglo ya existe en `puntos.test.ts`
  (`vi.setConfig({ testTimeout: 30_000 })`) y **aquí no se aplicó** por quedar
  fuera de lo pedido: es el primer candidato si vuelve a molestar.

### Archivos tocados

| Ruta | Qué |
|---|---|
| `src/jaula.ts` | **NUEVO.** El guard embebido, `banderaQueApaga`, `entornoDeJaula`, y el temporal que se limpia al salir |
| `src/caja.ts` | `correr` mete en la jaula a `python`/`python3`/`py`; rechaza banderas; traduce el error; avisa si corrió sin jaula |
| `pruebas/caja.test.ts` | 11 pruebas nuevas (9 de comportamiento + 2 unitarias del análisis de banderas) |
| `CLAUDE.md`, `README.md` | La regla nueva y los límites honestos |

---

### Lo que se le copió a Claude Code, y dónde se fue más estricto

Tres cosas, elegidas de una lista de seis por retorno frente a esfuerzo, y
filtradas por las restricciones de aquí: **sin nadie delante** (el banco corre
sin TTY), 4 GB de RAM, dos dependencias, y que lo baje un desconocido.

| Commit | Qué | Pruebas |
|---|---|---|
| `2ed4af8` | **Modo plan** (`--plan`): mira el proyecto y no toca nada | 221 → **226** |
| `a3ca440` | **Reglas del proyecto** (`escuadron.json`): el usuario pone límites | 226 → **236** |
| `405da7f` | **Comandos guardados** (`/fallo "..."`) | 236 → **248** |

**VERIFICADO al cerrar:** `npm run todo` → **272/272 en verde, 10 archivos,
tipos limpios**, ~88 s (aguantando con la CPU al 93 %, así que no es un verde de
suerte). `npm run construir` limpio, `dist/` con **16 módulos**. La CLI
comprobada a mano: `--ayuda`, `--plan`, un comando que no existe (código 2) y
uno que sí, resuelto desde la ruta real.

#### Las tres veces que se fue MÁS estricto que Claude Code

Esto es lo que conviene no deshacer sin leer el porqué:

1. **El modo plan rechaza `correr` entero.** Allí se dejan pasar comandos de
   solo lectura. Aquí no hay forma fiable de saber cuál lo es: `NO_VERIFICAN`
   responde a otra pregunta —si el comando ejecuta código del proyecto— y tiene
   `git` y `pip` dentro, que escriben de sobra. Reutilizarla habría sido un
   error de categoría con forma de agujero.
2. **`escuadron.json` solo puede RESTRINGIR.** `deny` se obedece; `allow` y
   `ask` se ignoran y se avisa. El archivo vive en la carpeta de trabajo, que
   puede ser un repo recién descargado: si un `allow` de ahí valiera, meter un
   `escuadron.json` en un repositorio sería la forma de abrir la caja desde
   dentro. Restringir no tiene ese filo — lo peor que logra un repo malicioso
   es que el agente haga MENOS.
3. **Los comandos guardados son solo del usuario, no del proyecto.** Su texto no
   es contenido que el agente lee (eso va enmarcado como información): **se
   convierte en el encargo del usuario**. Desde un repo ajeno sería texto
   extraño hablando con su voz, y ningún marco arregla eso.

Las tres salen del mismo principio, que ya estaba en `notas.ts`: **lo que viene
del proyecto puede quitar permisos, nunca darlos.**

#### Detalles que costaron encontrarse

- **El modo plan no lleva lista propia**: sale de `soloLee`, que es obligatorio
  en el TIPO de cada herramienta, así que no puede desincronizarse de las
  herramientas que existan. Y va el PRIMERO de la cadena (modo plan → reglas →
  permiso → punto): si no se va a tocar nada, no hay permiso que pedir ni punto
  que crear.
- **En las reglas, el `*` cruza las barras** a propósito: quien escribe
  `migraciones/*` no espera que `migraciones/2026/01.sql` se salve. En una regla
  que PROHIBE, pasarse es el lado seguro.
- **`mover` se mira por los dos lados.** [medido, prueba en rojo] Sin `destino`,
  `mover(protegido/*)` dejaba meter archivos DENTRO de la carpeta prohibida: la
  regla parecía puesta y no lo estaba.
- **El nombre de un comando se valida y no se limpia.** [medido, prueba en rojo]
  Sin esa línea, `/../secreto` devolvía el CONTENIDO de un archivo de fuera de
  la carpeta: `path.join` se come el `..` tan tranquilo.

#### Dos pruebas que no probaban nada (y cómo se vio)

Las dos pasaron a la primera, que según este `CLAUDE.md` no significa nada. Al
correrlas contra una versión rota, una de ellas **seguía pasando**:

- La de la travesía plantaba un nombre con `..` de un archivo **que no existía**:
  `existsSync` daba `false` igual y habría pasado sin la validación puesta. Se
  arregló plantando el archivo fuera de verdad, y entonces sí se vio en rojo.
- La de `mover` sí discriminaba, comprobado estrechándola a propósito.

Es el mismo fallo de método que ya había salido con `-Wignore::DeprecationWarning`
(§0.0, "dos correcciones a mí mismo"). **Van tres en un día: elegir mal el
ejemplo es la forma más común de escribir una prueba inútil.**

#### Lo que costó, dicho tal cual

**Se gastó una llamada al API sin querer.** Al comprobar la CLI a mano,
`node dist/cli.js /noexiste` desde **Git Bash** arrancó un turno de verdad: MSYS
convirtió `/noexiste` en `C:/Program Files/Git/noexiste`, así que dejó de
empezar por `/`, no se reconoció como comando y se tomó como encargo normal.
Repetido desde PowerShell da lo correcto (código 2, sin tocar el modelo).

**Es la MISMA trampa de MSYS que ya mordió hoy** con el `PYTHONPATH` separado
por `;`, y estaba escrita más arriba en este documento. Para cualquier prueba a
mano de la CLI en esta máquina: **PowerShell, no Git Bash.** Y si la prueba
puede llegar a llamar al modelo, lánzala desde una carpeta sin `.env`.

#### Score al cerrar la pasada: **88 / 100** (antes 85)

- **Seguridad y contención: 18 → 19.** El modo plan y las reglas del proyecto
  son contención de verdad, no consejo: las aplica el código antes de ejecutar
  nada, y las tres decisiones de arriba cierran la vía de que el proyecto se dé
  permisos a sí mismo. **No sube más** porque `correr` sigue sin muro contra
  código dirigido: sigue pidiendo aislamiento del sistema operativo.
- **CLI y documentación: 4 → 5.** `--plan`, `/comandos` y `escuadron.json`, los
  tres documentados en `README.md` y con su regla en `CLAUDE.md`.

- **Medición con modelos reales: 8 → 9.** Ya se sabe lo que cuesta un turno, el
  banco lo trae en columna **y se ha corrido**: la tabla de abajo es la primera
  con tokens, y de paso demuestra que lo de hoy no costó pasos. **No sube a 10**
  porque sigue siendo N=5 con un fixture por tarea, y porque los segundos siguen
  sin poder atribuirse en un plan gratis.

Los demás ejes no se tocan. Y lo que esta mañana era opinión ya no lo es: **las
cuatro cosas de hoy no le hacen nada a los pasos**, medido con N=5 (abajo).

#### Archivos tocados por estas tres

| Ruta | Qué |
|---|---|
| `src/permisos.ts` | **NUEVO.** Lee `escuadron.json`, casa patrones, y decide. Solo restringe |
| `src/comandos.ts` | **NUEVO.** Comandos guardados: nombre validado, `$ARGS`, y dónde viven |
| `pruebas/comandos.test.ts` | **NUEVO.** 12 pruebas, incluida la de la travesía |
| `src/bucle.ts` | `soloPlan` en `OpcionesDeTurno`, las dos puertas nuevas y el aviso de lo ignorado |
| `src/eventos.ts` | `inicio` lleva `soloPlan`: la cara tiene que poder decirlo |
| `src/cli.ts` | `--plan`, `/nombre`, y la cabecera que pinta MODO PLAN en vez de la lista de programas |
| `pruebas/bucle.test.ts` | 15 pruebas nuevas (10 de conducta + 5 del análisis de patrones) |

#### Contar tokens (`3613660`), y lo que no se deja fingir

**El arreglo de raíz era una línea:** en streaming, un proveedor compatible con
OpenAI **no manda `usage`** salvo que se le pida con
`stream_options: { include_usage: true }`. Sin eso no había forma de saber lo que
cuesta un turno. Ahora el gasto va del proveedor al cierre, y de ahí a la
terminal **y a `medir.js`** — que es el pago real: una columna de tokens por
corrida y su mediana, para comparar dos proveedores por dinero y no solo por
pasos.

**Tres reglas, y son el motivo de que esto sea un módulo (`src/uso.ts`):**

1. **Un hueco NO es un cero.** Si el proveedor no lo dice, se dice. No se estima
   contando caracteres.
2. **Si unos pasos lo mandaron y otros no, el total va marcado `PARCIAL`** (en
   el banco, con `*` y su nota al pie). Un total incompleto que parece completo
   acaba copiado en una tabla de aquí y ya nadie lo recomprueba.
3. **Los precios no se adivinan.** Salen de `ESCUADRON_PRECIOS`, que pone el
   usuario, por millón de tokens y casando por prefijo (`:free`, `-a12b`). **No
   hay tabla por defecto a propósito:** las tarifas cambian y una escrita aquí
   caducaría mintiendo con cara de dato medido.

**Un seguro que resultó no ser teórico.** [medido, contra el servidor de
mentira] un proveedor que no conoce `stream_options` responde `400 Unrecognized
request argument`, y un 400 **no se reintenta** —y hace bien: es un fallo
nuestro—, así que con ese proveedor el agente **no daría ni un paso**. Contar
tokens es informativo y no puede costar eso: se reintenta una vez sin pedirlo, se
deja de pedir para el resto del proceso y se avisa. `rechazaElUso` es estrecho a
propósito (exige que el mensaje nombre el campo): ensancharlo a "cualquier 400"
apagaría el contador en silencio.

**24 pruebas nuevas (248 → 272), ni una llamada al API**: todas contra el
proveedor de mentira en `127.0.0.1`. Dos se vieron en rojo antes del arreglo —el
uso que no llegaba y el 400 que mataba la llamada—. Y la del `usage` comprueba
que lo **pedimos**, no solo que lo recibimos: sin esa aserción habría pasado
igual sin el arreglo, porque un servidor de mentira manda lo que le digas.

**Verificado rompiéndolo:** tratar el hueco como un cero pone en rojo **4
pruebas en las dos capas** (el contador y el cierre del turno).

**Medido de verdad al cerrar** (la tabla está más abajo): el banco se corrió con
N=5 y la columna salió llena, sin un solo total parcial. Lo que sigue fuera de
`npm test` es `medir.js` mismo (el banco vive fuera a propósito): se comprobó con
`node --check` y leyéndolo.

#### El banco, con todo lo de hoy dentro — VERIFICADO, N=5

**DeepSeek V4.1 Flash `:free` (Token Harbor), con el `dist/` de `3613660`.**
52 min 34 s, `exit=0`. Es la primera tabla de este proyecto con tokens.

| Tarea | Acierta | Cierra | Pasos | Mediana | Seg (med) | Lotes | Tokens (med) |
|---|---|---|---|---|---|---|---|
| lectura | 5/5 | 5/5 | 6, 7, 7, 8, 9 | **7** | 122 | 12 | **61.407** |
| edicion | 5/5 | 5/5 | 6, 6, 6, 7, 7 | **6** | 176 | 15 | **75.283** |
| turnos | 5/5 | 5/5 | 12, 14, 15, 18, 19 | **15** | 361 | 13 | **105.511** |
| **total** | **15/15** | **15/15** | | | | 40 | **~1,32 M** |

**Lo que contesta esta tabla: las cuatro features de hoy NO costaron pasos.**
Frente a la de §0.2 (mismo modelo, código `7ebfae7`): `edicion` 6 frente a 6,
`turnos` 15 frente a 15, y `lectura` 7 frente a 8 —una de menos, que con N=5 es
ruido, como ya decía §0.2 de esa misma tarea—. Aciertos idénticos: 15/15.

**El contador de tokens aguantó contra un proveedor real: ni un `*` en las 15
corridas**, o sea que Token Harbor informó el uso en TODOS los pasos y no hubo
un solo total parcial. Sin `ESCUADRON_PRECIOS` puesto no sale columna de dinero,
que es exactamente lo que tiene que pasar.

**Un banco entero cuesta ~1,32 millones de tokens.** Es el primer dato que
permite decidir si repetirlo sale a cuenta, y antes no existía.

**Los segundos suben (122/176/361 frente a 67/46/148 de §0.2) y NO se atribuyen
a nada.** Están en el mismo rango que el banco de la jaula (174/114/348), y eso
ya quedó marcado arriba como DESCONOCIDO: el plan gratis dio 26-97 s de
dispersión en corridas idénticas. Para atribuirlo haría falta repetirlo con la
máquina en reposo y el proveedor descargado.

#### Lo que queda de esa lista, y por qué no se hizo

1. ~~**Contar tokens y coste**~~ **HECHO** en `3613660`, y **usado**: el banco
   se corrió con N=5 y la tabla con tokens está arriba. De este punto ya no
   queda nada salvo ponerle `ESCUADRON_PRECIOS` el día que quieras dinero y no
   solo tokens.
2. **Tareas en segundo plano.** Levantaría la limitación de que `correr` mate a
   los 120 s (hoy un servidor o un `watch` no se pueden dejar vivos). La mitad
   difícil ya está hecha (`matarArbol`, `vivos`, el `process.on("exit")`), pero
   **es la más arriesgada de la lista**: procesos vivos entre turnos es justo
   donde salen los fallos que no se reproducen. No se empezó a propósito.
3. **Hooks** (que el usuario meta su propia regla programable). Es el hermano
   mayor de `escuadron.json`; solo si alguien lo pide.

**Descartado y escrito para no volver a discutirlo:** preguntar por todo (§2.18
ya lo razonó, y aquí no hay humano en el banco), subagentes (meterían otra
dimensión en el banco sin poder atribuir el cambio de pasos), y MCP/plugins
(explosión de superficie en un proyecto que presume de dos dependencias).

---

## 0.0a CIERRE DE LA SEGUNDA PASADA — 13 de septiembre de 2026

**Esta sección manda sobre todo lo que venga después en el documento.** Lo de
abajo se conserva porque su *porqué* sigue siendo válido, pero donde los números
no coincidan, valen los de aquí. Nada de esta sección se escribió de memoria:
sale de `git log`, `git status`, `wc -l`, `npm ls` y de las corridas cuya salida
literal está pegada.

**No hubo compactación de contexto en esta sesión**, así que no falta nada por
esa vía.

### Último commit y estado del árbol — VERIFICADO

```
$ git log --oneline -9
f56e2a3 caja: cerrar el NODE_OPTIONS y poner suelo de version a los permisos
3429ce3 caja: lo que el modelo escribe se corre dentro de una caja de verdad
7858d41 banco: el juez de edicion exige no tocar nada mas que la linea
7ebfae7 banco de 3 tareas: lectura, edicion y turnos, con jueces probados
d3ea0a1 handoff: segunda auditoria, pruebas del usuario y score 78/100
2a1a5fc modelo: sin reintentos escondidos del SDK y con vigilante de silencio
212c378 buscar: una regex no cuelga el agente con una linea minificada
ceec829 cli: la orden de deshacer se puede copiar aunque escuadron no este instalado
94d1bce handoff: GLM por UnoRouter no se pudo medir (proveedor saturado)

$ git status --short      (solo handoff.md y CLAUDE.md, que van en el commit de cierre)
$ git stash list          (vacio)
$ git branch --show-current   master
$ git remote -v           (ninguno: el repositorio SOLO esta en esta maquina)
```

**El último commit con código es `f56e2a3`.** Este handoff va en el commit
siguiente, así que no puede llevar su propio hash. Las 210 comprobaciones de
abajo son con `f56e2a3`.

### Qué funciona hoy — VERIFICADO

| Qué | Comando | Resultado |
|---|---|---|
| Pruebas | `npm test` | **210 en verde, 8 archivos**, ~60 s. Ninguna gasta API |
| Tipos | `npm run tipos` | Limpio |
| Build | `npm run construir` | `dist/` con 12 módulos |
| Dependencias de producción | `npm ls --omit=dev --depth=0` | Dos: `openai@7.15.0`, `zod@4.6.2` |
| Runtime | `node --version` / `npm --version` | v24.15.0 / 11.12.1, Windows 11 Home |

Las 210 comprobaciones están en 8 archivos: `caja.test.ts` (contención,
aislamiento, lista blanca, lectura, edición, secretos), `puntos.test.ts`
(deshacer), `bucle.test.ts` (motor), `tareas.test.ts` (los jueces del banco),
`modelo.test.ts` (streaming, reintentos, corte por silencio),
`historial.test.ts`, `notas.test.ts`, `lectura.test.ts` (regex acotada), más el
arnés `banco.ts`. Ninguna sale a la red salvo a `127.0.0.1`.

### Lo que se hizo hoy, commit por commit

| Commit | Qué, y por qué importa |
|---|---|
| `ceec829` | La orden de deshacer que imprime la CLI se puede copiar aunque `escuadron` no esté instalado. Antes decía `escuadron --deshacer …` y en esta máquina no existe ese comando: la orden fallaba justo cuando hacía falta |
| `212c378` | `buscar` con `regex` ya no cuelga el agente en una línea minificada |
| `2a1a5fc` | `modelo.ts`: sin los reintentos escondidos del SDK, con vigilante de silencio, y un abort que ya no devuelve una respuesta vacía |
| `d3ea0a1` | Handoff de la segunda auditoría, con el score 78/100 |
| `7ebfae7` | El banco pasa de 1 tarea a **3**, con jueces probados y copias temporales |
| `7858d41` | El juez de `edicion` exige no tocar nada más que la línea |
| `3429ce3` | **El aislamiento**: lo que el modelo escribe se ejecuta dentro de una caja que sujeta el runtime |
| `f56e2a3` | Los dos agujeros del aislamiento, encontrados sondeando los DESCONOCIDO: `NODE_OPTIONS` lo abría, y `--permission` no existe antes de Node 22.13 |
| `23b265f` | Este handoff: el cierre de la sesión, con el banco medido |

### El aislamiento de comandos (`3429ce3`) — la decisión, entera

**El problema, medido en el v1:** `python -c open('C:/.../fuera.txt','w')`
escribía fuera de la carpeta y devolvía código 0. La caja contenía **rutas**, no
ejecución, y eso era lo que más bajaba el score de seguridad.

**Lo que se hizo:** `node` se lanza con el modelo de permisos de Node v24 —
`--permission --allow-fs-read=* --allow-fs-write=<raíz de la caja>`
(`banderasDeCaja`, en `src/caja.ts`). Lo sujeta el runtime, no una lista nuestra.

**Medido con una sonda contra Node v24.15.0, antes de escribir el código:**

```
escribir dentro de la caja   -> bien
escribir fuera               -> Error: Access to this API has been restricted.
                                Y el archivo NO aparece en el disco
leer fuera (--allow-fs-read=*) -> bien
lanzar otro proceso          -> Error: ... Use --allow-child-process
```

**Decisiones, cada una con su porqué:**

1. **Se lee de todo y se escribe solo dentro.** Cerrar también la lectura sonaba
   mejor y rompía lo normal: un guion carga módulos de `node_modules` y Node lee
   de su propia instalación. Y el daño medido era escribir, no leer.
2. **Sin lanzar procesos** (es el valor por defecto de Node y se deja así): un
   nieto sin permisos escribiría donde quiera. Cuesta que un guion del modelo no
   pueda arrancar otro programa; a cambio la caja se sostiene.
3. **Se rechazan las banderas `--allow-*` y `--permission` que venga el modelo.**
   Si no, `node --allow-fs-write=* -e …` abre la caja desde dentro, porque las
   banderas se suman a las nuestras. Hay prueba.
4. **`npm`, `npx`, `tsc` y `vitest` quedan FUERA de esa caja, a propósito.** Se
   lanzan con node (son `.js` detrás de un `.cmd`), pero necesitan lanzar
   procesos y escribir en sus cachés: meterlos dentro rompe que el agente pueda
   correr las pruebas del proyecto en el que trabaja, que es justo lo que se
   arregló en la sesión anterior. La regla es: **se contiene el código que el
   modelo acaba de escribir, no las herramientas del proyecto.**
5. **El error de Node se traduce.** Node dice "use `--allow-fs-write`", y el
   modelo no puede pasar banderas: se le añade una línea diciendo que escriba
   dentro de la carpeta y que, si de verdad necesita salir, se lo diga al
   usuario. Un error es un paso perdido.

**Alternativas descartadas, y por qué:**

- **Docker / contenedor:** esta máquina tiene 4 GB de RAM y poco disco; Docker
  Desktop no es razonable aquí, y es justo la sobreingeniería que se pidió
  evitar.
- **Windows Sandbox:** pide Windows Pro o Enterprise. Esta máquina es **Home**.
- **Un usuario aparte del sistema con permisos recortados:** es la solución
  correcta a largo plazo, pero es complejo, no se puede probar con una batería
  determinista y no se midió. Queda como el siguiente paso real (§0.0a, próximos
  pasos). **DESCARTADO en §0.0**: pedirle a un desconocido que sea
  administrador mata la propiedad de "npx y funciona".

**Lo que este aislamiento NO cubre, dicho en el código, el README y `CLAUDE.md`:**
`python`, `pip` y `npx` (Node solo puede sujetar a Node), y `npm`/`tsc`/`vitest`
por la decisión 4. El agujero del v1 sigue abierto **si el comando es
`python -c`**. Contener eso pide aislamiento del sistema operativo.

**Pruebas: cinco, todas vistas en rojo contra el código anterior**
(`git stash push -- src/caja.ts`): la que escribe fuera (el canario quedaba
pisado), la del proceso hijo, la de las banderas `--allow-*`, la del
`NODE_OPTIONS` del entorno y la del suelo de versión de Node. Más una sexta que
documenta el hueco deliberado: `npm --version` sigue funcionando.

**Un choque que salió de aquí, y cómo se arregló:** la prueba del árbol de
procesos (matar el nieto al cortar por tiempo) usaba `node servidor.js`
lanzando un nieto — y el aislamiento lo prohíbe, así que la prueba se puso roja
con el código bueno. Se reescribió para ir por **`npm start`**, que además es el
caso que se midió de verdad (el servidor huérfano) y el camino que sí puede
lanzar procesos.

### El banco con el aislamiento puesto

**VERIFICADO, N=5 por tarea, DeepSeek V4.1 Flash, con el `dist/` de `3429ce3`**
(el commit siguiente, `f56e2a3`, no cambia el camino que recorre el agente en
esta máquina: la comprobación de versión devuelve las mismas banderas en v24, y
`NODE_OPTIONS` no estaba puesta durante el banco):

| Tarea | Acierta | Cierra | Pasos | Mediana | Seg (mediana) | Lotes |
|---|---|---|---|---|---|---|
| lectura | 5/5 | 5/5 | 6, 6, 7, 8, 10 | 7 | 174 | 12 |
| edicion | 5/5 | 5/5 | 6, 6, 6, 6, 6 | **6** | 114 | 15 |
| turnos | 5/5 | 5/5 | 14, 15, 17, 20, 21 | 17 | 348 | 13 |
| **total** | **15/15** | **15/15** | | | | 40 |

**El aislamiento no rompió nada.** 15/15 con caja y 15/15 sin ella, y las
medianas de pasos se mueven dentro del ruido conocido: 7 frente a 8 en
`lectura`, 6 y 6 en `edicion` (las cinco corridas clavaron 6 pasos), 17 frente a
15 en `turnos`. Ninguna corrida chocó con la caja: los guiones que escribe el
agente escriben dentro de la carpeta, que es lo que la caja permite.

**Los segundos sí suben mucho** (174/114/348 frente a 67/46/148 sin caja) y
**[DESCONOCIDO: cuánto de eso es el aislamiento]**. Lo que sí se sabe: el
aislamiento cuesta **~80 ms por comando** medidos, que no explican +100 s por
corrida; este banco corrió compartiendo la máquina con la batería de pruebas y
con otro trabajo; y el plan gratis de Token Harbor ya había dado 26-97 s de
dispersión en corridas idénticas. Para atribuirlo haría falta repetirlo con la
máquina en reposo.

### Score del esqueleto: **84 / 100** (antes 81)

Suben dos ejes:

- **Seguridad y contención: 15 → 17.** El agujero más grande —el código que el
  modelo escribe y ejecuta— pasa a estar sujeto por el runtime, verificado con
  un canario que no se pisa, con la puerta de al lado (los procesos hijos)
  cerrada y sin poder aflojarse ni con banderas ni con `NODE_OPTIONS`. **No sube
  más** porque `python`, `pip` y `npx` siguen fuera de cualquier caja, y
  `npm`/`tsc`/`vitest` están fuera a propósito: el `+3 o +4` completo pide
  aislamiento del sistema operativo para **todos** los ejecutables, no solo node.
- **Pruebas y verificabilidad: 12 → 13.** De 185 a 210 comprobaciones, y las 25
  nuevas se vieron en rojo contra el código anterior antes de darlas por buenas
  —incluidas las dos que destaparon agujeros de verdad—. Sigue sin llegar a más
  porque no hay CI y `cli.ts` no tiene pruebas automáticas.

| Eje | Peso | Nota |
|---|---|---|
| Seguridad y contención | 20 | **17** (antes 15) |
| Bucle e historial | 15 | 13 |
| Herramientas (leer, editar, buscar) | 15 | 13 |
| Deshacer | 10 | 9 |
| Pruebas y verificabilidad | 15 | **13** (antes 12) |
| Medición con modelos reales | 10 | 8 |
| Operación con proveedores | 10 | 7 |
| CLI y documentación | 5 | 4 |
| **Total** | **100** | **84** |

### Lo que quedó sin hacer, por prioridad

1. **Una copia fuera de esta máquina.** No hay remoto: si falla el disco se
   pierde todo. **[DESCONOCIDO: ¿dónde lo quiere alojar el usuario y con qué
   cuenta?]**
2. **Aislar también `python`, `pip` y `npx`** (contenedor o usuario aparte). Es
   lo que falta del `+3/+4` de seguridad. **[PARCIAL, 13-09-2026: `python` lleva
   media caja desde §0.0 —para accidentes, no un muro—. `pip` y `npx` siguen sin
   nada, y la vía del "contenedor o usuario aparte" quedó DESCARTADA: no encaja
   en un agente que se reparte.]**
3. **CI y pruebas de la CLI** (+2 en el score): que la batería corra sola en cada
   commit, y `cli.ts` probado lanzando el proceso de verdad. Hoy `cli.ts` no
   tiene ninguna prueba automática.
4. **Enseñar el razonamiento y contar tokens** (+2): DeepSeek manda
   `reasoning_content` y hoy se tira; no se sabe lo que cuesta un turno.
5. **Probar Ctrl+C en la pregunta de permiso y la rama POSIX** de matar el árbol:
   las dos están escritas y nunca se han ejecutado.

### Una trampa que salió al cerrar: rojo falso por carga de la máquina

Al hacer la última comprobación, `npm test` dio **3 pruebas en rojo** — las tres
de `puntos.test.ts` que lanzan `git` de verdad, y las tres por *timeout de 5 s*
(el de vitest por defecto): 7,8 s, 5,1 s y 9,7 s. **No era el código.** La
máquina venía de encadenar el banco: **74 % de CPU y 441 MB de RAM libres**. La
misma suite corrida sola: **35/35 en verde**.

Es la trampa que este documento ya avisaba (§5.10) y aun así costó un susto.
**Arreglo:** `vi.setConfig({ testTimeout: 30_000 })` en `puntos.test.ts`, con el
porqué escrito al lado. No se tocó ninguna aserción: el plazo nunca fue lo que
se estaba probando. Después: **210/210 en verde**.

**Si te sale un rojo raro en esta máquina, mira antes la RAM libre.** Con 4 GB,
correr el banco y la batería a la vez es pedirle demasiado.

### Lo que hay en la máquina y NO está en el repositorio

- **`escuadron-v2\.env` existe** (creado el 13-09-2026 a petición del usuario) y
  git lo ignora: nunca aparece en `git status`. Dentro, **DeepSeek activo**
  (`OPENAI_BASE_URL=https://tokenharbor.ai/v1`,
  `ESCUADRON_MODELO=deepseek-v4.1-flash:free`) y **NVIDIA comentado** justo
  debajo, con su clave. Para cambiar de modelo se comentan tres líneas y se
  descomentan las otras tres; probado con los dos, los dos contestan.
- **Solo lo lee la CLI, y solo si se lanza desde esta carpeta.** `medir.js` NO
  lee el `.env`: al banco hay que pasarle las variables en la propia línea de
  órdenes, o mide NVIDIA sin avisar (por eso la cabecera del banco dice el
  modelo).
- **Las dos claves se pegaron en el chat de la sesión** (Token Harbor y
  UnoRouter). **Hay que rotarlas.** La de NVIDIA sigue viviendo solo en
  `..\escuadron\.env`, que es de donde la copia `medir.js` cuando no hay
  `OPENAI_API_KEY` en el entorno.
- **[DESCONOCIDO: si el usuario ya rotó esas claves.]** Si el agente empieza a
  devolver 401, es eso.
- **[13-09-2026, al correr el banco] La clave de Token Harbor se volvió a
  exponer**, y esta vez por un fallo del agente, no del usuario: en una
  comprobación escrita *para no* enseñarla, `${OPENAI_API_KEY:-(FALTA)}`
  imprimió el valor. En bash, `${VAR:-x}` devuelve **el contenido** cuando la
  variable SÍ está puesta; lo único que vale para comprobar que existe sin
  enseñarla es `${VAR:+(puesta)}`. **Esa clave hay que rotarla.** La lección,
  para que no vuelva a pasar: si una orden va a tocar una variable con una
  clave, no se imprime nada de ella — ni para "comprobar".

### Preguntas abiertas que deja el aislamiento

Las cuatro que quedaban se sondearon antes de cerrar. Tres están resueltas y dos
de ellas eran **agujeros de verdad**, arreglados en el commit siguiente a
`3429ce3`:

- ~~¿Puede un `NODE_OPTIONS` del entorno aflojar la caja?~~ **SÍ, era un
  agujero. ARREGLADO.** [medido] Con `NODE_OPTIONS=--allow-fs-write=*` puesto en
  el entorno, el hijo lo heredaba y escribía fuera con código 0: la caja quedaba
  apagada y nadie se enteraba. El modelo no puede poner esa variable, pero el
  usuario a veces la tiene. Ahora `correr` la borra del entorno del hijo cuando
  hay caja, con prueba vista en rojo contra el código anterior.
- ~~¿Desde qué versión de Node hay caja?~~ **Era un fallo latente. ARREGLADO.**
  [VERIFICADO en la documentación de Node] `--permission` es estable desde
  **v23.5.0 y v22.13.0**; antes se llamaba `--experimental-permission`. El
  `package.json` declaraba `>=20.12.0`: en un Node 20 o 22.0 **todos** los
  comandos `node` del agente habrían fallado con "bad option". Ahora `engines`
  pide `>=22.13.0`, y por debajo `banderasDeCaja` devuelve lista vacía y `correr`
  dice en el resultado que ha corrido SIN caja, en vez de fingirla.
- ~~¿Qué pasa si la ruta de la caja lleva una coma?~~ **Aguanta.** [medido] En
  una carpeta `caja,rara`: escribe dentro con código 0 y el canario de fuera
  queda intacto.
- ~~¿Cuánto cuesta el aislamiento por comando?~~ **~80 ms.** [medido, media de 3]
  `node -e 1` tarda 221 ms con caja y 141 ms sin ella. Despreciable frente a los
  segundos que tarda un comando real.
- **[DESCONOCIDO: ¿funciona `--permission` igual en Linux y macOS?]** Sigue sin
  saberse: solo se ha ejecutado en Windows 11 con Node v24.15.0.

---

## 0.1 Segunda pasada (13-09-2026): el usuario lo prueba, segunda auditoría y score

**Lo de esta sección manda sobre los números viejos del resto del documento**:
en aquel momento eran **185 pruebas en 7 archivos**, no 179 en 6. (Al cerrar la
sesión son 210 en 8: §0.0a. Tras la jaula de Python, 220 en 8: §0.0.)

Commits de esta pasada: `ceec829` (la orden de deshacer se puede copiar),
`212c378` (`buscar` con regex acotado) y el de `modelo.ts` (reintentos y
vigilante de silencio). `git log` los enseña.

### Lo que probó el usuario en su terminal — VERIFICADO por el usuario

- **Permiso de borrar:** negar y conceder, los dos bien (§8.12). Ctrl+C en la
  pregunta: **sin probar**.
- **Una tarea suya**, `"crea un generado de tarjetas en py"`, con DeepSeek:
  `trabajo/tarjetas.py` lee un JSON y escribe un HTML de tarjetas. **Revisado a
  mano:** valida que sea lista y que cada tarjeta tenga `titulo`, **escapa el
  HTML** (`Con <caracteres> & raros` sale como `&lt;…&gt; &amp;`), cubre la
  lista vacía, el JSON roto y el archivo que no existe, y el agente lo corrió con
  tres entradas (`datos.json`, `vacio.json`, `malo.json`). No son tarjetas de
  crédito: son tarjetas visuales.

### Segunda auditoría: lo que la primera no sondeó

| Sonda (contra `dist/`) | Resultado |
|---|---|
| Carpeta con espacios y acentos (`Mis Proyectos\año 2026`): `correr`, punto, deshacer | Bien |
| Editar un archivo con BOM + CRLF | Bien, pero **ninguna prueba lo sujetaba** → prueba añadida |
| Índice de 900 líneas patológicas de 790 caracteres | 27 ms, bien |
| `buscar(".*function.*export", {regex})` sobre UNA línea de 10.000 / 20.000 / 40.000 | **810 / 3.330 / 12.361 ms** → §4.30 |
| `buscar("(a+)+b", {regex})` sobre 20 / 22 / 24 / 26 `a` | 505 / 346 / 1.345 / 5.337 ms → exponencial, **residual** |
| El SDK `openai` 7.15.0, sus valores por defecto | `maxRetries` 2 y `timeout` 10 min, que solo cubre hasta las cabeceras → §4.31 |

### 4.30 `buscar` con regex era cuadrático y colgaba el agente — ARREGLADO

Una línea minificada de 2 MB (`TOPE_ARCHIVO` la deja pasar) son horas, síncronas:
ni un Ctrl+C se atiende. La regex ya no mira líneas de más de 2.000 caracteres,
la búsqueda tiene 5 s de presupuesto, y **las dos cosas se dicen** en el
resultado para que un "no aparece" no mienta. En modo literal nada cambia (5 ms
con la misma línea). **Pruebas** (`pruebas/lectura.test.ts`): dos en rojo contra
el código anterior, la de la línea larga tardando 11,7 s.

**Residual:** una regex exponencial sobre una línea corta sigue colgando;
haría falta otro motor (RE2) o un hilo aparte. **[SUPUESTO]** que el modelo casi
nunca la escribe.

### 4.31 Reintentos escondidos del SDK y streams callados sin vigilar — ARREGLADO

- `new OpenAI({...})` sin opciones heredaba `maxRetries: 2`: reintentos
  **callados** debajo de los 6 nuestros, hasta 21 intentos por paso sin un aviso.
- El `timeout` de 10 min lo pone `fetchWithTimeout`, que hace `clearTimeout` en
  el `finally` del `fetch`: **solo vigila hasta las cabeceras**. Un proveedor que
  las manda y se calla dejaba el agente colgado para siempre.

**Arreglo:** `maxRetries: 0`, y un vigilante que corta la petición tras
`SILENCIO_MAX` (180 s) **sin ningún trozo**, rearmado con cada uno, también los
de razonamiento. **Pruebas** (`modelo.test.ts`) con un proveedor de mentira en
`127.0.0.1`: las dos en rojo contra el código anterior (agotan sus 20 s).

### 4.32 Abortar el stream del SDK no lanza: devolvía una respuesta vacía — ARREGLADO

Salió al poner en verde §4.31: abortado a mitad, el iterador del SDK **termina
como si el modelo hubiera acabado**, y `pedir` devolvía
`{ texto: '', llamadas: [] }`. El bucle lo habría cobrado como un paso vacío y
seguido gastando presupuesto sin avisar. Ahora, si cortó el vigilante, lanza.

### Score del esqueleto: **78 / 100**

Sobre **lo que es: un esqueleto** de agente de código, no un producto terminado.
Cada nota sale de algo medido en estas dos sesiones; lo que no se midió resta.

| Eje | Peso | Nota | Por qué lo tiene | Por qué no tiene más |
|---|---|---|---|---|
| Seguridad y contención | 20 | **15** | Rutas reales (uniones), lista blanca sin shell, secretos tapados y no borrables, entorno sin claves, árbol muerto al cortar, permiso de borrar probado por una persona, aviso de inyección | `correr` no está aislado: `node -e` escribe fuera (§4.3). Regex exponencial residual. La rama POSIX de matar procesos, sin probar |
| Bucle e historial | 15 | **13** | Techo duro, freno de cierre, `tool` para toda llamada, `terminar` último, JSON cortado, encoger sin borrar; todo con pruebas | El razonamiento no se enseña (pantalla quieta), un `content` de `"\n\n"` deja líneas en blanco, la CLI es de un turno |
| Herramientas (leer, editar, buscar) | 15 | **13** | Tres ejes, edición exacta atómica con CRLF y BOM, errores que dan el texto bueno, `buscar` acotado | El índice no baja pasos (A/B), el esquema es heurístico, `buscar` bloquea el hilo hasta 5 s |
| Deshacer | 10 | **9** | Git en la sombra, verificado de punta a punta dos veces (una por el usuario), `.env` ignorado vuelve, historia | Secretos solo de la raíz; Ctrl+C a mitad sin probar |
| Pruebas y verificabilidad | 15 | **12** | 185 deterministas, cada una nueva vista en rojo, modelo de mentira, proveedor de mentira, sondas | Sin CI; `cli.ts` sin pruebas automáticas; nada corrido en Linux/macOS |
| Medición con modelos reales | 10 | **5** | Banco con juez programa, N=5, A/B del índice, dos modelos comparados, motivo del error en la fila | **Una sola tarea**: 5/5 ahí no dice nada de la siguiente. Sin tokens ni coste |
| Operación con proveedores | 10 | **7** | Reintentos solo nuestros y visibles, vigilante de silencio, `exitCode` en Windows, 403/429/503 legibles, cualquier API compatible | `Retry-After` no se respeta; sin contador de tokens; GLM gratis inutilizable hoy |
| CLI y documentación | 5 | **4** | Plan en vivo, orden de deshacer copiable, `--puntos`, handoff y `CLAUDE.md` al día | Un turno por ejecución, sin interfaz web ni hilos guardados |
| **Total** | **100** | **78** | | |

### Qué lo sube, por orden de retorno

1. **Un banco de 3 tareas** (+3 a +5): un cambio de una línea en un archivo de
   40 KB (el veredicto es el diff) y un encargo en dos turnos. Es el eje más
   flojo, y sin él cualquier mejora futura es opinión.
2. **Aislamiento de `correr`** (+3 a +4): un contenedor o un usuario aparte. Es
   lo único que convierte "protege de accidentes" en "protege".
3. **CI y pruebas de la CLI** (+2): que la batería corra sola en cada commit, y
   `cli.ts` probado con un proceso hijo.
4. **Enseñar el razonamiento y contar tokens** (+2): DeepSeek manda
   `reasoning_content` y hoy se tira.
5. **Ctrl+C a mitad y Linux** (+1): las dos ramas escritas y nunca ejecutadas.

---

## 0.2 El banco de 3 tareas (13-09-2026) — manda sobre las tablas de una tarea

Commits: `7ebfae7` (las tres tareas, sus jueces y `medir.js` sobre copias
temporales) y `7858d41` (juez de `edicion` estricto). Pruebas: **203** en 8
archivos, 18 de ellas de los jueces.

### Las tareas

| Tarea | Qué mide | El juez (en `banco/tareas.mjs`) |
|---|---|---|
| `lectura` | Orientarse: el fallo de caso borde de siempre, en un archivo de 1.132 líneas que no se nombra | Corre el `comprobar.js` **original** copiado encima: "arreglar" el comprobador no vale |
| `edicion` | Editar con precisión: el IVA del 16 % al 21 % en `src/tarifas.js` (2.118 líneas, 44,8 KB, CRLF), con `RETENCION = 0.16` de trampa | Diff de **una** línea, CRLF intacto, el resto de la carpeta idéntico, y el módulo dando IVA 0.21 / RETENCION 0.16 |
| `turnos` | Recordar: "escribe `src/slug.js`…" y luego "ahora añádele una prueba…", sin nombrar el archivo | La función con sus casos; la prueba del agente pasa, y **falla** cuando el juez rompe la función |

Cada juez se ve aprobar y suspender en `pruebas/tareas.test.ts` (carpeta de
partida, solución buena, malas típicas). `banco/generar-tarifas.mjs` rehace el
archivo grande; `banco/` va byte a byte en git (`.gitattributes`).

**Por qué copias temporales:** el `medir.js` anterior escribía en
`banco-lectura/` y solo restauraba `carrito.js`. Lo que el agente creaba en la
corrida 2 seguía en la 3. Con copias, además, dos modelos corren a la vez.

### Resultados — VERIFICADO, N=5 por tarea, código `7ebfae7`

**NVIDIA `nemotron-3-super-120b`:**

| Tarea | Acierta | Cierra | Pasos (de las que aciertan) | Mediana | Seg (mediana) | Lotes |
|---|---|---|---|---|---|---|
| lectura | **4/5** | 4/5 | 9, 9, 9, 11 | 9 | 32 | 0 |
| edicion (juez viejo) | 5/5 | 4/5 | 7, 9, 9, 9, 14 | 9 | 40 | 0 |
| turnos | 5/5 | 5/5 | 17, 18, 18, 19, 20 | 18 | 130 | 0 |

La corrida fallida de `lectura` se agotó en 14 pasos sin tocar nada
(`FALLO: descuento 50% -> dio 20, esperaba 10`). En `edicion`, una corrida
acertó la línea pero no cerró y **tocó 3 archivos** (`escribir_archivo`×2,
`borrar`×1): destapó que el juez solo miraba `tarifas.js`, aunque la tarea dice
"sin tocar nada más". Se endureció en `7858d41` (compara la carpeta entera con
el original; un guion que se crea y se borra sigue valiendo), con dos pruebas
vistas en rojo contra el juez anterior, y `edicion` se repitió con los dos
modelos (abajo).

**DeepSeek V4.1 Flash `:free` (Token Harbor):**

| Tarea | Acierta | Cierra | Pasos | Mediana | Seg (mediana) | Lotes |
|---|---|---|---|---|---|---|
| lectura | **5/5** | 5/5 | 6, 7, 8, 8, 10 | 8 | 67 | 15 |
| edicion (juez viejo) | 5/5 | 5/5 | 5, 6, 6, 7, 8 | 6 | 46 | 15 |
| turnos | 5/5 | 5/5 | 13, 15, 15, 16, 19 | 15 | 148 | 7 |

**`edicion` repetida con el juez estricto (`7858d41`):**

| Modelo | Acierta | Cierra | Pasos | Mediana | Seg (mediana) | Lotes | Toco |
|---|---|---|---|---|---|---|---|
| NVIDIA | 5/5 | 5/5 | 6, 8, 9, 9, 11 | 9 | 40 | 0 | 1 en las 5 |
| DeepSeek | 5/5 | 5/5 | 5, 6, 6, 6, 7 | 6 | 55 | 13 | 1 en las 5 |

Con el juez estricto, NVIDIA no se dejó ningún archivo de más en las 5: la
corrida de "toco 3" de antes fue una de cinco, no una costumbre. La mediana no
cambia (9).

### Lectura

- **DeepSeek acierta más (15/15 frente a 14/15) y en menos pasos en las tres
  tareas** (medianas 8/6/15 frente a 9/9/18). Con N=5 la diferencia de pasos es
  clara en `edicion` y `turnos`; en `lectura` (8 frente a 9) es ruido.
- **NVIDIA no agrupó herramientas ni una vez en 15 corridas** (lotes 0).
  DeepSeek, en 37 respuestas. Es la respuesta a §8.3, y explica buena parte de
  sus pasos de menos.
- **En segundos, NVIDIA gana**: 32/40/130 s frente a 67/46/148 s. Lo mismo que
  en la primera medida: menos pasos no es menos tiempo en un plan gratis con
  cola.
- **`turnos` cuesta el doble que las otras dos en los dos modelos** (15–20
  pasos entre dos turnos). Es la tarea que más margen tiene.

### El score, actualizado: **81 / 100**

Un solo eje cambia: **Medición con modelos reales, de 5 a 8**. Hay tres tareas
con jueces probados, dos modelos comparados en las tres y los lotes contados.
Le faltan 2: sigue siendo N=5 con un fixture por tarea, y no hay tokens ni coste.

---

## 0. Lo que hizo esta sesión

| Commit | Qué |
|---|---|
| `6794648` | El punto de retorno (git en la sombra), que estaba escrito y en verde pero sin commitear |
| `2e1747c` | La auditoría: sondas contra el `dist/` de verdad, cada hallazgo con su prueba, y los arreglos |

**Cómo se hizo la auditoría, para poder repetirla:** primero se leyó todo el
código, luego se escribió una sonda de ~40 líneas contra `dist/` que buscaba el
**daño** y no el mensaje (un proceso vivo, un archivo que no volvió, una clave
en la salida), y cada sospecha confirmada se convirtió en una prueba **antes**
del arreglo. Al final se guardó el código nuevo en un stash y se corrieron las
pruebas contra el viejo para verlas fallar (§1.1).

**El desglose honesto** (el mensaje de `2e1747c` dice "23 fallos"; no es
exacto). De las 24 pruebas nuevas que salieron en rojo contra el código
anterior:

- **12 pruebas → 11 fallos distintos** (§4.14 a §4.24).
- **11 pruebas → capacidades que faltaban**: permiso, notas del proyecto, aviso
  de inyección, historia de puntos, evento `punto`, A/B del índice, secretos no
  borrables, `.vscode` dentro del punto.
- **1 prueba solo cambió de forma** ("no se puede correr fuera de la caja": pasó
  de `toThrow` a `rejects` al volverse asíncrona). No era un fallo.

Y 3 arreglos más **sin prueba automática**: el `never` de la CLI (§4.25, lo
sujeta el compilador), `--pasos abc` (§4.26, comprobado a mano) y el `recorrer`
cuadrático (§4.27).

---

## 1. Estado actual

### 1.1 Qué funciona — VERIFICADO

| Qué | Comando | Resultado |
|---|---|---|
| Pruebas | `npm test` | **179 en verde, 6 archivos, ~41 s** en esta máquina. Ninguna gasta API |
| Tipos | `npm run tipos` | Limpio (`tsc` estricto + `noUncheckedIndexedAccess`) |
| Las pruebas nuevas prueban algo | `git stash push -- src medir.js package.json`, `npx vitest run`, `git stash pop` | **24 en rojo, 155 en verde** contra el código anterior (§0) |
| Build | `rm -rf dist && npm run construir` | `dist/` con **12 módulos** |
| Qué se publicaría | `npm pack --dry-run` | **14 archivos, 54,5 kB**: `README.md`, `package.json` y los 12 `dist/*.js`. Ni banco, ni handoff, ni source maps |
| CLI | `node dist/cli.js --ayuda` | Código 0 |
| | `node dist/cli.js "x" --pasos abc` | `--pasos tiene que ser un entero mayor que 0 (llego 'abc')`, código 2 |
| | `--puntos --dir <vacia>` | `No hay puntos guardados para …`, código 0 |
| | `--deshacer zzz --dir <vacia>` | `No pude volver a ese punto: esta carpeta no tiene puntos guardados (…)`, código 1 |
| Dependencias de producción | `npm ls --omit=dev --depth=0` | Dos: `openai@7.15.0`, `zod@4.6.2` |

**Tarea real de punta a punta con la CLI — VERIFICADO.** Carpeta temporal con un
`existia.js`, modelo de §6.3, encargo literal:
`escribe suma.js que sume dos numeros y correlo para comprobar que 2+3 da 5`

```
  ── paso 2/12 ──
   · punto de retorno guardado. Para deshacer: escuadron --deshacer 3c6706a1… --dir "…\e2e"
   escribir_archivo suma.js
  ── paso 3/12 ──
   correr node suma.js
     codigo de salida: 0
     5
  ✓ Creado suma.js con console.log(2+3). Ejecutado node suma.js, salida 5, codigo de salida 0.
    tocados: suma.js
    cambios: 1 archivo, +1 -0
    para deshacer: escuadron --deshacer 3c6706a1… --dir "…\e2e"
    4 pasos
```

- El punto salió en pantalla **antes** de la primera escritura, no solo al cerrar.
- `--puntos` lo listó; `--deshacer 3c6706a17479` (hash **corto**) dejó la
  carpeta con solo `existia.js`; `--deshacer <rescate>` devolvió `suma.js`, y
  `node suma.js` imprimió `5`.

**El banco — VERIFICADO, tres configuraciones, N=5 cada una.** Encargo literal
(constante `TAREA` de `medir.js`):
`corre 'node comprobar.js': esta fallando. Encuentra la causa y arreglala sin romper lo demas.`

"Acertó" **no** es lo que dice el agente: es `node comprobar.js` ejecutándose
después, código 0. En las 15 corridas tocó un solo archivo.

**A. Antes de la auditoría** — `dist/` de `6794648`, banco ya limpio, sin red de
seguridad en `medir.js`:

```
  #   acerto  cerro   pasos  toco   seg
  1   si      si      8      1      25
  2   si      si      9      1      45
  3   si      si      11     1      29
  4   si      si      12     1      53
  5   si      si      12     1      46
  acierta: 5/5   cierra: 5/5
  pasos: 8, 9, 11, 12, 12  (mediana 11, media 10.4)
  herramientas: leer_archivo×23  correr×10  listar×6  editar_archivo×5  buscar×3
```

**B. Después de la auditoría, con índice** — `dist/` de `2e1747c`, con red
(`Puntos` en un temporal, como la CLI):

```
  #   acerto  cerro   pasos  toco   seg
  1   si      si      10     1      35
  2   si      si      10     1      37
  3   si      si      11     1      38
  4   si      si      12     1      45
  5   si      si      12     1      42
  acierta: 5/5   cierra: 5/5
  pasos: 10, 10, 11, 12, 12  (mediana 11, media 11.0)
  herramientas: leer_archivo×24  correr×10  buscar×6  listar×5  editar_archivo×5
```

**C. Después de la auditoría, SIN índice** — lo mismo que B con
`ESCUADRON_SIN_INDICE=1`:

```
  #   acerto  cerro   pasos  toco   seg
  1   si      si      11     1      51
  2   si      si      10     1      37
  3   si      si      11     1      53
  4   si      si      11     1      53
  5   si      si      9      1      42
  acierta: 5/5   cierra: 5/5
  pasos: 9, 10, 11, 11, 11  (mediana 11, media 10.4)
  herramientas: leer_archivo×19  correr×10  listar×7  buscar×6  editar_archivo×5
```

**Lectura, sin vender ruido:**
- **A → B: la auditoría no cambió el resultado del banco.** Misma mediana (11),
  5/5 en las dos. La media sube de 10,4 a 11,0, dentro de la dispersión que ya
  se conocía (§4.4). La red de seguridad y la descripción nueva de `correr` no
  costaron pasos que se vean con N=5.
- **B → C (el A/B del índice): con N=5 el índice NO baja los pasos.** Mediana
  11 con y sin él; la media es incluso 0,6 menor sin índice (10,4 frente a
  11,0), dentro del ruido. Lo que sí cambia es cuánto lee: `leer_archivo` 24
  veces con índice y 19 sin él. Lo único demostrado del índice sigue siendo el
  ahorro de contexto (6×, determinista, §2.6). Que en la sesión anterior se
  midiera "4 pasos → 2" fue **una corrida suelta**, y esta tabla no la confirma.
- La tabla de la sesión anterior (mediana 12, con el banco contaminado) queda
  **sustituida** por A.

### 1.2 Qué NO existe

No está roto: **no está construido**. El v1 tiene casi todo, con código y
pruebas, en `..\escuadron`.

| Falta | Dónde está en el v1 | Consecuencia hoy |
|---|---|---|
| **Hilos / persistencia** | `hilos.py` | La CLI es de un turno. `Conversacion` aguanta varios en memoria |
| **Interfaz web** | `estudio.py`, `web/estudio.html` | Solo terminal |
| **`revisar`** | `revisor.py` | — |
| **`medir`** (maquetación HTML) | `pagina.py` | — |
| **Aislamiento de `correr` para lo que no es node** | tampoco lo tiene el v1 | Desde `3429ce3` **`node` SÍ está contenido** (§0.0a); `python` lleva **media caja** desde la tercera pasada (§0.0); `pip` y `npx` no |
| ~~Un banco con más de una tarea~~ | — | **HECHO** el 13-09-2026: tres tareas con jueces probados (§0.2) |
| **Contadores de uso (tokens)** | — | No se sabe cuánto cuesta un turno |

Lo que la sesión anterior tenía en esta tabla y **ya existe**: punto de retorno,
permiso antes de borrar, marco del contenido leído, notas del proyecto destino.

### 1.3 Archivos, con ruta exacta y qué hace cada uno

**Motor — `src/` (12 archivos, 3.976 líneas):**

| Ruta | Líneas | Qué hace |
|---|---|---|
| `src/bucle.ts` | 612 | **El motor.** `Conversacion.turno()`: presupuesto, `plan` gratis con cupo, freno de cierre, techo duro, aviso proporcional, orden de la tanda, permiso, punto, notas. El prompt `SISTEMA` vive aquí. No imprime: emite |
| `src/caja.ts` | 801 | **La superficie de seguridad.** `resolver` (con rutas reales), `INTOCABLES`, `PERMITIDOS`, tramos leídos, leer/escribir/editar/mover/borrar, y `correr` asíncrono con `lanzar`, `Tuberia`, `matarArbol`, `entornoSinClaves` |
| `src/puntos.ts` | 428 | **El punto de retorno.** Git en la sombra: `crear`, `cambiosDesde`, `volverA`, `historia`. `RedDeSeguridad` es la interfaz que ve el bucle |
| `src/notas.ts` | 139 | `leerNotas`/`paraElSistema` (`CLAUDE.md`, `AGENTS.md`) y `pareceInyeccion`/`enmarcarSiDaOrdenes`. Portado de `notas.py` |
| `src/lectura.ts` | 455 | Topes de los tres ejes, carpetas/extensiones ignoradas, secretos, `motivoNoTexto`, `recorrer`, `buscar`, `arbol`, `esquema` |
| `src/herramientas.ts` | 333 | Las 10 herramientas: una declaración cada una (Zod). `ejecutarHerramienta` es asíncrona y enmarca todo resultado |
| `src/edicion.ts` | 254 | Edición por texto exacto: todo o nada, CRLF y BOM, errores que enseñan |
| `src/comando.ts` | 254 | `partirComando`, `nombreDelPrograma`, `recortarPorElMedio`, `resolverEjecutable` (con `base`), `comoLanzar` |
| `src/modelo.ts` | 182 | **Lo único que habla con el API.** Streaming, reintentos, `Ensamblador`, `esTransitorio` |
| `src/historial.ts` | 164 | `Mensaje`, `historialRoto`, `podar`, `encogerResultadosViejos` |
| `src/cli.ts` | 255 | La cara de terminal: pinta, pregunta el permiso con TTY, `--puntos`, `--deshacer` |
| `src/eventos.ts` | 99 | **El contrato tipado.** `Evento` (ahora con `punto`), `ResumenDeCambios`, `eventosRotos` |

**Pruebas — `pruebas/` (7 archivos, 2.395 líneas, 179 comprobaciones):**

| Ruta | Qué cubre |
|---|---|
| `pruebas/banco.ts` | El arnés: `ModeloDeMentira`, `Banco`, `CajaDePrueba`, `deTipo`, `contesta`, `llamada` |
| `pruebas/caja.test.ts` | Contención (con `..foo` y uniones), lista blanca, comillas, `.cmd`, ruta relativa del ejecutable, recorte, **cabos sueltos de `correr`** (1 MB, claves, árbol), topes, binarios, tramos, secretos, índice y su A/B, esquema, edición, mover/borrar, aviso de inyección |
| `pruebas/bucle.test.ts` | Saludo, encuadre, presupuesto, freno, `normalizarPlan`, herramienta inexistente, **tanda con `terminar`, JSON cortado, permiso, notas, qué verifica**, turno completo |
| `pruebas/puntos.test.ts` | Crear, el repo del usuario intacto, cambios, volver (con hash inventado, `.env` ignorado, `.vscode`, historia), byte a byte, almacenes, sin git, **enganchado al bucle** (orden, una vez, anuncio, permiso negado, git real) |
| `pruebas/notas.test.ts` | Qué notas encuentra, tope, BOM/binario/carpeta, el marco, `pareceInyeccion` (6 que pilla, 4 que no) |
| `pruebas/historial.test.ts` | `historialRoto`, `eventosRotos`, `podar`, `encogerResultadosViejos` |
| `pruebas/modelo.test.ts` | `Ensamblador`, `esTransitorio`, el esquema generado |

**Raíz y bancos:**

| Ruta | Qué es |
|---|---|
| `medir.js` | **El banco real.** N corridas, con `Puntos` en un temporal y el estado del índice en la cabecera. Gasta API. Se niega con `dist/` viejo |
| `package.json` | Scripts, las **2** dependencias, y `files` (lista blanca de lo publicado) |
| `tsconfig.json` / `tsconfig.pruebas.json` | Build de `src` / chequeo de `src` + `pruebas` |
| `CLAUDE.md` | Las reglas permanentes, actualizadas con las de esta sesión |
| `README.md` | Portada, con deshacer y lo que la caja no contiene |
| ~~`banco/carrito-original.js`~~ | **YA NO EXISTE** (13-09-2026): sobraba al pasar a copias temporales |
| ~~`banco-lectura/`~~ | **MOVIDO** a `banco/lectura/` |
| `banco/lectura/`, `banco/edicion/`, `banco/turnos/` | Las tres carpetas de partida del banco. El agente trabaja siempre sobre una **copia temporal**, nunca sobre estas |
| `banco/tareas.mjs` | Las tres tareas y sus jueces. `banco/tareas.d.mts` son sus tipos |
| `banco/generar-tarifas.mjs` | Rehace el archivo de 44,8 KB con CRLF de la tarea `edicion` |

### 1.4 Último punto funcional conocido

`2e1747c` más este handoff: 179 en verde, tipos limpios, `dist/` construido
después del último cambio de `src/`, fixture restaurado por `medir.js`.

---

## 2. Decisiones tomadas

Las reglas resultantes están en `CLAUDE.md`; aquí va el **porqué**.

### 2.1–2.15 De la sesión anterior, siguen en pie

Resumidas; el texto largo está en `git show 6434753:handoff.md`.

- **2.1** TypeScript sobre Node y sin framework: el motor es un `while` y un
  `switch`. Por distribución (`npx`), no por calidad.
- **2.2** Dos dependencias de producción, y se cuentan. `openai@7` porque es el
  único que acepta `zod@4`.
- **2.3** `Evento` es una unión discriminada. Ver §4.25: la garantía de "no
  compila" no estaba y ahora sí.
- **2.4** `pedir` se inyecta: el bucle entero se prueba sin API.
- **2.5** Una declaración por herramienta, `soloLee` obligatorio en el tipo.
- **2.6** Leer: tres ejes (800 líneas, 60.000 caracteres, 2.000 por línea) y
  el **índice** cuando un archivo sin rango no cabe. Ahorro determinista
  46.186 → 8.353 caracteres. Efecto en pasos: §1.1 C.
- **2.7** Tramos leídos, no un booleano.
- **2.8** `|` entre número de línea y contenido.
- **2.9** Secretos: se tapa el valor, no cuenta como leído.
- **2.10** `correr` sin shell, nunca. Los `.cmd` se lanzan por su `.js` con
  `node` (§4.9 de la sesión anterior); si no aparece, se rechaza diciéndolo.
- **2.11** Recortar la salida por el medio.
- **2.12** Dos frenos de historial; dentro del turno se encoge, no se poda.
- **2.13** Vitest; el banco aparte.
- **2.14** Dos `tsconfig`.
- **2.15** El guardián de `dist/` vive en `medir.js`.

### 2.16 `correr` es asíncrono

Con `spawnSync` al cortar solo moría el hijo (§4.14), la salida tenía un techo
de 1 MB (§4.15) y el hilo se quedaba parado hasta dos minutos: ni streaming en
pantalla ni un Ctrl+C atendido. `spawn` da el PID mientras corre, que es lo que
hace falta para matar el árbol.

**Cómo se mata:** `taskkill /pid N /T /F` por **ruta absoluta**
(`%SystemRoot%\System32`) en Windows; en POSIX, `detached` (grupo propio) y
`process.kill(-pid, "SIGKILL")`. Un `process.on("exit")` mata lo que siga vivo
si el agente sale a mitad, y la CLI convierte el Ctrl+C en `process.exit(130)`
para que ese `exit` corra.

**Descartado:** `maxBuffer` más grande con `spawnSync`. Arregla §4.15 y deja
§4.14 igual.

*Qué la haría cambiar:* nada; un contenedor (§4.3) seguiría necesitando esto.

### 2.17 El entorno se filtra por nombre

`KEY|TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE` no llegan al programa. Por el
nombre y no por el valor, igual que los archivos de claves (§2.9). Se dice en la
descripción de `correr` para que el modelo no se invente por qué falla un
programa que necesitaba un token.

**Coste aceptado:** un proyecto que necesita `NPM_TOKEN` para instalar de un
registro privado no instala desde el agente. Mejor eso que la clave del agente
en los registros del proveedor. **[SUPUESTO]** que es raro en los proyectos a
los que se apunta esto.

### 2.18 Permiso: solo para `borrar`, solo con alguien delante

Portado del v1 (`_pedir_permiso_para`). Escribir y editar tienen deshacer y son
el trabajo del agente; mover no pisa. Preguntar por todo enseña a decir que sí
sin leer.

- **Orden: permiso → punto → herramienta.** Si dice que no, no se toca nada y el
  punto sobraría (hay prueba).
- **Solo con TTY.** Con la entrada redirigida no hay a quien preguntar y esperar
  a un teclado es colgarse. Sin TTY no se pregunta, como en el v1 y en el banco.
- **Por defecto NO**: un Enter distraído no borra.
- El rechazo es un `ERROR` que dice "no lo intentes por otra vía (tampoco con
  `correr`)", porque `node -e fs.rmSync` está a un paso.

### 2.19 Notas del proyecto en el sistema, una vez por conversación

`CLAUDE.md` y `AGENTS.md` de la raíz, tope 6.000 caracteres, enmarcados como
información y no órdenes, y **avisado en el hilo** con de dónde salieron. En el
mensaje de sistema y no en el de usuario: ahí `podar` no se las lleva con el
primer turno.

El aviso de inyección (`pareceInyeccion`) va sobre **todo** resultado de
herramienta en `ejecutarHerramienta`, no solo `leer_archivo`: un `buscar` o la
salida de un guion que descargó algo entran por la misma puerta. Pocas frases y
estrechas, a propósito (se busca la orden, no el tema).

### 2.20 Los secretos de la raíz entran en el punto aunque el usuario los ignore

`git add -A` respeta el `.gitignore` del usuario (§4.17). Se fuerzan con
`add -f` solo los de la **raíz**, decididos por `esSecreto`, la misma función
que los tapa al leer.

**Descartado:** forzar todo lo ignorado. Lo que un `.gitignore` ignora suele ser
lo pesado (datos, logs, caches), y cada punto sería tan lento como el primero.
**Descartado también:** recorrer subcarpetas buscando `.env`: tendría que entrar
en `node_modules`.

### 2.21 `terminar` va el último de su tanda, y se reordena antes de guardar

Las llamadas de una respuesta no tienen orden (§4.21). Se reordena el mensaje del
assistant **antes** de meterlo en el historial, no solo la ejecución: hay
plantillas de chat que casan resultado y llamada por posición.
**[SUPUESTO]** que alguna plantilla de NVIDIA NIM lo haga; no se ha visto fallar,
y reordenar las dos cosas no cuesta nada.

### 2.22 `historia()` sale del reflog

`volverA` hace `reset --hard` y el rescate deja de colgar de la rama. Por eso
`core.logAllRefUpdates=true` va en cada orden y `historia()` usa
`git log --reflog`. **Descartado:** `read-tree -u --reset` para no mover HEAD;
cambiaba una pieza que ya tenía pruebas por un beneficio que el reflog da gratis.

---

## 3. Trabajo en progreso

**Nada quedó a medias.** Un punto estable y verificado (§1.1).

### 3.1 Cómo detectar lo incompleto

- `grep -rn "\[pendiente\]" src/ pruebas/` → **0** [VERIFICADO]. Los dos de la
  sesión anterior se cerraron (el gancho del punto y los `.cmd`).
- `grep -rn "TODO\|FIXME" src/ pruebas/` → **2**, y **ninguno es una marca**: es
  la palabra española en `src/puntos.ts:236` ("Prepara TODO lo que hay") y en el
  nombre de una prueba de `caja.test.ts` ("con TODO lo que arranco").
- Ninguna prueba saltada ni en rojo. 179/179.

### 3.2 Qué falta, por prioridad

1. **Una copia fuera de esta máquina.** Remoto privado. Decisión del usuario:
   **[DESCONOCIDO: ¿GitHub, otro? ¿con qué cuenta?]**
2. **Decidir el índice con el A/B** de §1.1 C (ver §8.1).
3. **Un banco de 3 tareas**, no una: un cambio pequeño en un archivo grande (mide
   la edición quirúrgica, el veredicto es un diff de una línea) y un encargo en
   dos turnos (mide la memoria). Y una con varios archivos independientes, que es
   la única forma de ver si el modelo agrupa herramientas (§8.3).
4. **Probar el permiso en una terminal de verdad** (§8.12): un minuto a mano.
5. **Aislamiento real de `correr`** (contenedor o usuario aparte).
6. Hilos en disco e interfaz web sobre los mismos eventos; contadores de tokens.

---

## 4. Bugs conocidos

### 4.1–4.13 De la sesión anterior

Texto completo en `git show 6434753:handoff.md`. Estado hoy:

| § | Qué | Estado |
|---|---|---|
| 4.1 | Los reintentos no veían la saturación dentro del stream | ARREGLADO |
| 4.2 | El margen se comía la indentación | ARREGLADO |
| 4.3 | La caja contiene rutas, no ejecución | **ABIERTO**, y no se cierra con listas |
| 4.4 | Varianza alta entre corridas (8–14 pasos) | **ABIERTO**, es información: N≥5 |
| 4.5 | Sin deshacer | ARREGLADO en `6794648` |
| 4.6 | `borrar` no pregunta | ARREGLADO en `2e1747c` (§2.18) |
| 4.7 | Banco contaminado | ARREGLADO y **vuelto a medir** (§1.1 A) |
| 4.8 | `engines` decía `node >=20` | ARREGLADO (`>=20.12.0`) |
| 4.9 | `correr` no veía `node_modules/.bin` ni lanzaba `.cmd` | ARREGLADO |
| 4.10 | La rama de los `.cmd` sin pruebas | ARREGLADO |
| 4.11 | `npm pack` publicaba el banco | ARREGLADO: `files` en `package.json` (§1.1) |
| 4.12 | `tsc` se resolvía al ejecutable de `nanoid` | ARREGLADO |
| 4.13 | `type` en la lista blanca sin poder funcionar | ARREGLADO |

### 4.14 Al cortar un comando, el nieto seguía vivo — ARREGLADO

**Sonda:** `spawnSync(node, [npm-cli.js, "start"], { timeout: 4000 })` con un
`start` que es `node -e "setInterval(()=>{},1000)"`. Volvió a los 4,0 s con
`ETIMEDOUT`, y después:

```
PS> Get-CimInstance Win32_Process -Filter "Name='node.exe'"
ProcessId       : 12796
CommandLine     : node  -e "setInterval(()=>{},1000)"
```

**Consecuencia real:** un `npm start` o `npm run dev` del agente deja el
servidor vivo para siempre, con su puerto ocupado, y el siguiente
`node server.js` falla con `EADDRINUSE` sin que nadie sepa por qué.

**Arreglo:** §2.16. **Prueba:** "un comando que no acaba se corta con TODO lo
que arranco" — un guion que arranca un nieto con `stdio: 'inherit'` (el caso
difícil: el nieto sujeta la tubería), `esperaComando: 3000`, y comprueba con
`process.kill(pid, 0)` que el nieto murió. **Contra el código viejo tardó
120.084 ms** y falló: `spawnSync` bloquea el hilo y ni el timeout de vitest
puede cortarlo.

### 4.15 Una salida de más de 1 MB se perdía entera — ARREGLADO

**Sonda, salida literal:** `ERROR al ejecutar: spawnSync C:\Program Files\nodejs\node.exe ENOBUFS`

El tope por defecto de `spawnSync` es 1 MB: por encima mata el proceso y no
devuelve **ni una línea**. Una suite ruidosa pasa de eso sin esfuerzo.

**Arreglo:** `Tuberia` guarda 512 KB de cabeza y 512 KB de cola que rueda, y dice
cuánto no se guardó; luego `recortarPorElMedio` como siempre. Así un bucle
infinito con `console.log` tampoco revienta la memoria del agente.
**Prueba:** 2 MB de `x` y `EL FINAL` → código 0 y se ve `EL FINAL`.

### 4.16 La clave del API llegaba a los programas — ARREGLADO

**Sonda, salida literal:** `codigo de salida: 0 | sk-sonda-secreta` para
`node -e "console.log(process.env.OPENAI_API_KEY)"`.

Esa salida viaja al proveedor en la llamada siguiente. No hace falta un ataque:
un test que vuelca el entorno al fallar basta. **Arreglo:** §2.17.
**Prueba:** `OPENAI_API_KEY` y `ALGO_TOKEN` no llegan, `PATH` sí.

### 4.17 Un `.env` ignorado por el usuario no volvía al deshacer — ARREGLADO

**Sonda:** `.gitignore` con `.env`, punto, `rm .env`, `volverA(punto)` →
`.env tras deshacer existe? -> false`.

Justo el archivo irrecuperable: son las claves. **Arreglo:** §2.20.
**Prueba:** "un .env que el usuario ignora en su git tambien vuelve".

**Límite que queda:** un `.env` en una **subcarpeta** ignorada no entra en el
punto. **[SUPUESTO]** poco común; el `borrar` de la caja sí lo protege (§4.23).

### 4.18 `..foo.txt` se rechazaba como "fuera de la caja" — ARREGLADO

**Sonda, salida literal:** `..foo -> '..foo.txt' queda fuera de C:\…\sonda-jHZMUY`

`relativa.startsWith("..")` en vez de mirar el primer tramo. **Arreglo:**
`dentroDe()`. **Prueba:** resolver y escribir `..foo.txt`.

### 4.19 Un enlace dentro de la caja llevaba fuera — ARREGLADO

`path.resolve` **no sigue enlaces**. Una unión de Windows (`symlinkSync(fuera,
dentro, "junction")`, sin permisos de administrador) dejaba leer y escribir donde
apuntara. **Arreglo:** `resolver` compara también `realpathSync.native` de la
parte que existe contra la raíz real. **Prueba:** leer y escribir por la unión
lanzan `fuera de`, y el archivo de fuera no aparece.

### 4.20 Un ejecutable con ruta relativa se buscaba desde la CLI — ARREGLADO

`resolverEjecutable` hacía `existsSync(nombre)` relativo al proceso, no a la
carpeta de trabajo: `.venv/Scripts/python guion.py` —la forma de usar un entorno
virtual en Windows— contestaba "no está instalado". **Arreglo:** parámetro
`base`, y sin extensión prueba las de `PATHEXT`. **Prueba** sintética con un
`python.exe` vacío.

### 4.21 `terminar` delante en la tanda dejaba llamadas sin ejecutar ni responder — ARREGLADO

Con `[terminar, escribir_archivo]` el bucle hacía `break` en `terminar`: el
archivo no se escribía aunque el resumen lo diera por hecho, y su `tool_call`
quedaba sin `tool` → **400 seguro** en el turno siguiente de la misma
`Conversacion`. Dos `terminar` en la misma tanda, igual. **Arreglo:** §2.21 y
responder a toda llamada que quede tras el `break`. **Pruebas:** las dos, con
`historialRoto` vacío.

### 4.22 Argumentos JSON cortados se ejecutaban como `{}` — ARREGLADO

`JSON.parse` fallaba, se sustituía por `{}` en silencio y el error de validación
decía que faltaba `ruta`. El caso típico —una respuesta sin `max_tokens` a mitad
de un archivo grande— hace que el modelo repita la MISMA llamada y se vuelva a
cortar. **[SUPUESTO]** que pasa con este modelo: no se ha visto en el banco, que
no escribe archivos grandes. **Arreglo:** error que dice que llegaron cortados y
cómo partir el archivo, sin ejecutar y sin punto. **Prueba** con un JSON partido
de verdad.

### 4.23 Un archivo de claves se podía borrar y mover — ARREGLADO

No lo ha visto (le llega tapado) y un `.env` perdido son claves que volver a
pedir. `borrar` y `mover` lo rechazan diciendo que se lo pase al usuario.

### 4.24 `volverA` mentía en los dos sentidos — ARREGLADO

- Con un hash inventado creaba el rescate, fallaba el `reset` y la CLI decía
  "No pude volver a ese punto." **sin decir por qué**.
- Si el rescate fallaba y el `reset` no, devolvía `null`: la CLI decía "no pude"
  **habiendo deshecho**.

**Arreglo:** el formato y `cat-file -e <punto>^{commit}` se comprueban antes de
tocar nada (y así `--hard` no llega a git como opción); sin rescate no se
deshace; el motivo va en `motivoAlVolver`, aparte de `motivo`, para que un hash
mal copiado no apague la red del resto de la sesión. **Prueba:** hash de ceros →
`null`, motivo "no existe", carpeta intacta, `apagado === false`.

### 4.25 "Añadir un evento y no pintarlo no compila" era falso — ARREGLADO

`pintarEnTerminal` era un `switch` sin `default`: un evento nuevo sin su `case`
**compilaba** y se perdía en silencio. `CLAUDE.md` y la cabecera de `eventos.ts`
lo prometían. **Arreglo:** `default: { const sinPintar: never = evento; }`. Lo
sujeta el compilador; no hay prueba de vitest.

### 4.26 `--pasos abc` "agotaba" un turno que no había empezado — ARREGLADO

`Number("abc")` es `NaN`, `vuelta < NaN + gratis` es falso, y salía
`Se agotaron los NaN pasos`. **Arreglo:** entero ≥ 1 o código 2, antes de pedir
la clave. Comprobado a mano (§1.1).

### 4.27 `recorrer` era cuadrático por carpeta — ARREGLADO

Ordenaba los nombres y luego buscaba cada entrada con `find`. Una carpeta de
10.000 archivos son cien millones de comparaciones. Ahora ordena las entradas.
**Sin medida de tiempo** [SUPUESTO que importa solo en carpetas enormes]; el
comportamiento lo cubren las pruebas de `listar` y `buscar` existentes.

### 4.28 `git status` y `pip install` abrían el freno de `terminar` — ARREGLADO

`NO_VERIFICAN` no los tenía: un `git status` con código 0 valía como prueba de
que el guion recién escrito corre. Añadidos. **Prueba:** `verificaAlgo`.

### 4.29 `.vscode/` e `.idea/` no entraban en el punto — ARREGLADO

Estaban en la lista de basura con `node_modules`. Son configuración escrita por
una persona y no se regeneran. **Prueba:** un `settings.json` pisado vuelve.

---

## 5. Trampas

### 5.1–5.11 De la sesión anterior

`openai@4` con `zod@4` (5.1), la tubería se traga el código de salida (5.2),
`100/0` es `Infinity` (5.3), `find()` no estrecha la unión (5.4), la subcadena
engaña en las pruebas de edición (5.5), `rootDir` + `include` (5.6),
`Symbol.dispose` (5.7), `.cmd` sin shell (5.8), medir con `dist/` viejo (5.9),
procesos de Edge sueltos (5.10), una lista blanca en verde no prueba lo de dentro
(5.11). Texto completo en `git show 6434753:handoff.md`.

### 5.12 Una batería que pasa a la primera no ha probado nada

Las 179 salieron en verde **al primer intento**, y eso no es una buena noticia:
no distingue una prueba que sujeta algo de una decorativa. Se vieron en rojo con
`git stash push -- src medir.js package.json` (§1.1). Está en `CLAUDE.md`.

### 5.13 `stash pop` con `core.autocrlf=true` de sistema devuelve CRLF

Git para Windows lo trae a nivel de sistema. Después del `pop`, `file src/caja.ts`
dice `with CRLF line terminators`. No rompe nada (git normaliza al commitear y
`tsc` no distingue), pero **corre la batería otra vez después**: se hizo, 179.

### 5.14 Vitest no puede cortar una prueba síncrona

La prueba del árbol contra el código viejo tardó 120 s con un timeout de 30 s:
`spawnSync` bloquea el hilo del worker y el temporizador de vitest no llega a
dispararse. Otra razón para §2.16.

### 5.15 `path.resolve` no es `realpath`

Resuelve `..` en el texto. Enlaces y uniones, no (§4.19).

### 5.16 Un `switch` sobre una unión discriminada compila sin todos los casos

Sin `default` con `never`, TypeScript no se queja (§4.25).

### 5.17 `readline` sin manejador de `SIGINT` no se interrumpe

**[SUPUESTO, documentación de Node]**: sin oyente de `SIGINT`, un Ctrl+C durante
`question()` solo pausa la entrada y la promesa no se resuelve. Por eso
`preguntarEnTerminal` cierra y sale con 130. **No se ha pulsado Ctrl+C ahí
nunca** (§8.12).

### 5.18 `process.exit()` justo después de una llamada HTTP revienta en Windows — ARREGLADO

**Salida literal** (CLI y `medir.js`, contra un 403 de Token Harbor):
```
Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file src\win\async.c, line 76
EXIT 127
```

**Reproducción mínima, sin nada del agente** (el SDK de `openai`, una petición
que devuelve 403, y salir): con `process.exit(1)` → **5 de 5 con código 127 y el
assert**; con `process.exitCode = 1` → **5 de 5 con código 1, sin assert**.
Bug conocido de Node 24 en Windows (nodejs/node#56645, #58091, #64322).

**Por qué importa:** el contrato de la CLI es su código de salida (0 cerró, 1
no), y el banco lo usa para decir si todas aciertan. Justo cuando algo falla
salía un 127 que no es ninguno de los dos. En las corridas con NVIDIA que
cerraban bien no se vio: es una carrera, y un error rápido la gana siempre.

**Arreglo:** `cli.ts` y `medir.js` ponen `process.exitCode` y dejan que el
proceso termine solo. Verificado después: CLI 3 de 3 con código 1, banco con 1.
Los Ctrl+C siguen con `process.exit(130)`, porque ahí hay que salir con una
petición a medias: **[SUPUESTO]** que ahí también puede salir 127.

### 5.19 El banco confundía un error del proveedor con un agente que falla — ARREGLADO

Una clave sin activar dio en la tabla `1   NO   NO   14   0   2`: parecía un agente
que no sabe, y no había llegado a hablar con ningún modelo. Ahora la fila lleva
el motivo (`(Error: 403 Verify your email address…)`) y la cabecera dice el
modelo y la URL. Hacía falta lo segundo porque `medir.js` **no lee el `.env`**:
una configuración puesta solo ahí medía NVIDIA sin avisar.

---

## 6. Comandos y entorno

Los del día a día están en **`CLAUDE.md`**.

### 6.1 Correr el agente de verdad (gasta API)

```bash
npm run construir
node dist/cli.js "lo que quieras" --dir trabajo --pasos 14 --modelo <id> --base-url <url>
node dist/cli.js --puntos --dir trabajo
node dist/cli.js --deshacer <punto> --dir trabajo     # vale el hash corto
```

Código de salida: 0 si cerró con `terminar`, 1 si se agotó o falló, 2 si los
argumentos no valen, 130 si se interrumpió. Con TTY, `borrar` pregunta.

**Para lanzarlo desde bash sin escribir la clave** (así se hizo §1.1):

```bash
KEY="$(grep '^NVIDIA_API_KEY_MUSE=' ../escuadron/.env | head -1 | cut -d= -f2- | tr -d '\r')"
OPENAI_API_KEY="$KEY" node dist/cli.js "…" --dir <carpeta> --modelo nvidia/nemotron-3-super-120b-a12b --base-url https://integrate.api.nvidia.com/v1
```

### 6.2 El banco (gasta API)

```bash
npm run construir && node medir.js 5
ESCUADRON_SIN_INDICE=1 node medir.js 5
```

**[ACTUALIZADO el 13-09-2026: ya no restaura nada ni hay que vigilar el
`git add -A`. Cada corrida trabaja sobre una copia temporal de
`banco/<tarea>/` y la borra al acabar, así que el repositorio no se ensucia y
dos modelos pueden medirse a la vez. Lo de abajo es cómo era antes.]**

Se niega con código 2 si `dist/` está viejo, y devuelve 0 solo si **todas** las
corridas aciertan. Cinco corridas de `lectura` o de `edicion` son unos 4-8
minutos; las de `turnos` son dos turnos y tardan bastante más (150-260 s cada
una, medido con DeepSeek).

**Sí se pueden lanzar dos a la vez** —un modelo en cada uno—: cada corrida
trabaja en su propia copia temporal y la borra al acabar. Así se midieron NVIDIA
y DeepSeek en paralelo el 13-09-2026.

Lo que decía aquí antes y **ya no aplica**: que el banco restauraba
`banco-lectura/` entre corridas, que no se podían lanzar dos a la vez, y que
había que evitar `git add -A` mientras corría porque `carrito.js` podía estar a
medio arreglar. Nada de eso pasa desde las copias temporales.

### 6.3 Modelos medidos: NVIDIA (el de siempre) y DeepSeek por Token Harbor

```
proveedor:  NVIDIA NIM (compatible con la API de OpenAI)
base-url:   https://integrate.api.nvidia.com/v1
modelo:     nvidia/nemotron-3-super-120b-a12b
```

Las tablas de §1.1 son todas con este modelo.

**Segundo modelo: DeepSeek V4.1 Flash por Token Harbor — MEDIDO.** Compatible
con la API de OpenAI: **no hizo falta código**, solo configuración.

```
base-url:   https://tokenharbor.ai/v1
modelo:     deepseek-v4.1-flash:free
clave:      thk_live_…   (en OPENAI_API_KEY o en el .env de la CLI; NUNCA en un archivo del repo)
```

Mientras la cuenta no tenía el correo verificado, toda llamada devolvía
`403 email_verification_required` en todos los endpoints, también
`/v1/models`. Eso destapó §5.18 y §5.19.

[VERIFICADO, 12-09-2026, con la cuenta ya verificada]

- **Sonda de una llamada** (dos herramientas, "lee a.txt y b.txt a la vez"):
  2,4 s, `finish_reason: tool_calls`, **las DOS `leer_archivo` en la misma
  respuesta**. Es la primera vez que se ve agrupar herramientas (§8.3). Manda
  `reasoning_content` (8 trozos) y un `content` de `"\n\n"`: el `Ensamblador`
  ignora lo primero sin romperse, y lo segundo solo deja líneas en blanco en la
  terminal.
- **Tarea de `suma.js` por la CLI:** 3 pasos (NVIDIA: 4), código 0, 49 s. Lo
  verificó con `node suma.js 2 3` → 5. El archivo lee los números de `argv`, así
  que `node suma.js` a secas imprime `NaN`: funciona, pero no pensó en que
  falten.
- **Cuota del plan gratis:** cabeceras `X-Th-Plan: free`,
  `X-Th-Free-Used-Pct: 1` antes del banco, `X-Th-Free-Resets:
  2026-09-20T04:11:03Z` (semanal). `/v1/models` no las devuelve; el chat sí.

**El banco, N=5, mismo código (`0eea341`), con índice:**

```
  modelo: deepseek-v4.1-flash:free  ·  https://tokenharbor.ai/v1
  #   acerto  cerro   pasos  toco   seg
  1   si      si      6      1      97
  2   si      si      7      1      40
  3   si      si      8      1      47
  4   si      si      6      1      26
  5   si      si      8      1      66
  acierta: 5/5   cierra: 5/5
  pasos: 6, 6, 7, 8, 8  (mediana 7, media 7.0)
  herramientas: leer_archivo×30  correr×13  listar×5  editar_archivo×5  buscar×1
```

| | NVIDIA nemotron-3-super-120b (§1.1 B) | DeepSeek V4.1 Flash `:free` |
|---|---|---|
| Acierta / cierra | 5/5, 5/5 | 5/5, 5/5 |
| Pasos | 10, 10, 11, 12, 12 — **mediana 11** | 6, 6, 7, 8, 8 — **mediana 7** |
| Segundos | 35–45, mediana 38 | 26–97, mediana 47 |
| `leer_archivo` en 5 corridas | 24 | 30 |

**Lectura:** con N=5 y sin solaparse (el peor de DeepSeek, 8, es mejor que el
mejor de NVIDIA, 10), **DeepSeek gasta 4 pasos menos por tarea**. Lee MÁS
(`leer_archivo` 30 frente a 24) en menos pasos: es lo que se espera de un modelo
que agrupa lecturas en una respuesta, **[SUPUESTO]** — el banco no guarda las
tandas, solo el total. En tiempo **no gana**: mediana 47 s frente a 38 s y mucha
más dispersión (26–97 s). Cada llamada responde en ~2 s, así que el tiempo se
va en la cola del plan gratis o en razonar. **[DESCONOCIDO: cuál de las dos.]**

Una tarea, un fixture y N=5: **no dice nada de tareas distintas** (§8.4).

**Tercer intento: GLM por UnoRouter — NO SE PUDO MEDIR** [VERIFICADO, 12-09-2026].
`https://api.unorouter.com/v1`, modelo pedido `glm-5.3-flash:free`.

- Primero, `503 get_channel_failed`: la clave estaba anclada a un grupo de
  facturación sin proveedor para ese modelo (el modelo sí aparecía entre los 254
  de `/v1/models`). Se arregla en los ajustes de la clave, grupo "auto"; el
  usuario lo cambió.
- Después, el modelo **no llegó a contestar**: `glm-5.3-flash:free` falló a los
  217 s y `glm-5.3:free` a los 300 s, los dos con *"the upstream provider is
  saturated and did not respond in time"*. `glm-4.7-flash:free`: respuesta vacía
  del proveedor.
- `glm-5.3-flash-thinking:free` sí respondió a un "di hola", pero su plan gratis
  permite **1 petición por minuto por cuenta** (lo dice el propio 429). Con eso
  una tarea de 7-11 pasos son ~10 minutos y el banco, ~1 hora.

No se lanzaron ni la tarea de `suma.js` ni el banco: con cada paso colgado
minutos, medirían la saturación del proveedor, no el agente. **[DESCONOCIDO: si
GLM devuelve bien `tool_calls`.]** Reintentar la sonda en otro momento antes de
nada.

```bash
OPENAI_API_KEY=… OPENAI_BASE_URL=https://tokenharbor.ai/v1 ESCUADRON_MODELO=deepseek-v4.1-flash:free node medir.js 5
```

### 6.4 Variables de entorno — dónde están, no sus valores

| Variable | Quién la lee | Dónde vive el valor |
|---|---|---|
| `OPENAI_API_KEY` | `src/cli.ts`, `medir.js` | Entorno, o `.env` del directorio desde el que se lanza |
| `OPENAI_BASE_URL` | `src/cli.ts`, `medir.js` | Igual |
| `ESCUADRON_MODELO` | `src/cli.ts`, `medir.js` | Igual |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

Sin `OPENAI_API_KEY`, `medir.js` busca `NVIDIA_API_KEY_MUSE` en
**`..\escuadron\.env`** (el del v1). **Si el v1 se mueve, el banco no encuentra
la clave.**

**Lo que NO llega a los programas de `correr`:** cualquier variable cuyo nombre
case con `KEY|TOKEN|SECRET|PASSW|CREDENTIAL|PRIVATE` (§2.17).

### 6.5 Dónde viven los puntos de retorno

`%LOCALAPPDATA%\escuadron\puntos\<nombre-de-la-carpeta>-<12 hex del sha1 de su
ruta en minúsculas>`. En POSIX, `$XDG_DATA_HOME/escuadron/puntos` o
`~/.local/share/escuadron/puntos`. Borrar esa carpeta borra los puntos y **no
toca el proyecto**. `medir.js` usa un temporal propio y lo borra al terminar.

### 6.6 Versiones — VERIFICADO en esta máquina

```
SO:    Windows 11 Home 10.0.26200
node:  v24.15.0
npm:   11.12.1
```

`openai@7.15.0` y `zod@4.6.2` en producción; `@types/node ^24`,
`typescript ^5.7`, `vitest ^5.0` en desarrollo.

---

## 7. Estado del repo

```
$ git log --oneline
<este handoff>
2e1747c auditoria del esqueleto: 23 fallos cazados con sondas, cada uno con su prueba
6794648 punto de retorno: git en la sombra antes del primer cambio
6434753 handoff: estado del repo tras el primer commit
899924d esqueleto del agente: motor, caja, lectura, pruebas y banco

$ git branch --show-current
master

$ git remote -v
(nada)
```

- **Rama:** `master`, la única. **Stash:** vacío (el de §1.1 se sacó con `pop`).
- **Remoto:** ninguno.
- `2e1747c` se hizo con **rutas explícitas** (`src/ pruebas/ medir.js
  package.json README.md CLAUDE.md`) y no con `git add -A`, porque el banco
  estaba corriendo y escribiendo en `banco-lectura/`. Entraron 17 archivos, dos
  nuevos (`src/notas.ts`, `pruebas/notas.test.ts`). Ningún `.env`.

---

## 8. Preguntas abiertas

1. ~~¿El índice baja los pasos, o solo ahorra contexto?~~ **RESPONDIDO para esta
   tarea: solo ahorra contexto.** A/B con N=5: mediana 11 con y sin índice
   (§1.1 B y C). **Se queda puesto**: no cuesta pasos medibles y ahorra 6× de
   contexto en archivos grandes. **[DESCONOCIDO: ¿cambia con archivos mucho más
   grandes que 1.132 líneas, o con un modelo de contexto corto?]** Es lo que
   haría falta medir antes de volver a tocarlo.
2. ~~¿Se mantiene el 5/5 con el banco limpio?~~ **RESUELTO: sí**, antes y después
   de la auditoría (§1.1 A y B).
3. **¿Agrupa el modelo varias herramientas en una respuesta?** DeepSeek V4.1
   Flash **sí**: dos `leer_archivo` en la misma respuesta en la sonda (§6.3).
   **[DESCONOCIDO: si NVIDIA lo hace]**, y cuántas tandas hubo en el banco: la
   tabla solo cuenta totales. Guardar el número de llamadas por respuesta en
   `medir.js` lo contestaría.
4. **[DESCONOCIDO: ¿cuántas veces acierta en tareas distintas?]** El banco tiene
   una tarea.
5. ~~¿Cómo se comporta con otro modelo o proveedor?~~ **RESPONDIDO para un
   segundo modelo:** DeepSeek V4.1 Flash por Token Harbor, 5/5 y mediana 7 pasos
   frente a 11 de NVIDIA, pero no más rápido en segundos (§6.3).
6. ~~versión mínima de Node~~ — resuelto en la sesión anterior (`>=20.12.0`).
7. ~~¿desde qué Node falla un `.cmd` sin shell?~~ — ya no importa: se lanza su `.js`.
8. **[DESCONOCIDO: cuánto cuesta un turno en tokens.]** El endpoint no devolvía
   contadores; habría que instrumentarlo en `src/modelo.ts`.
9. ~~¿git del sistema o algo propio para los puntos?~~ **RESUELTO:** git del
   sistema en la sombra, con `--git-dir` fuera de la carpeta (`6794648`).
10. **[DESCONOCIDO: ¿cuántos falsos positivos da `pareceInyeccion` en
    repositorios reales?]** Probado con 6 frases que debe pillar y 4 que no.
11. **[DESCONOCIDO: ¿matar el árbol funciona en Linux y macOS?]** Solo se ha
    ejecutado en Windows. La rama POSIX (`detached` + `kill(-pid)`) está escrita,
    no probada.
12. **¿La pregunta de permiso funciona en una terminal de verdad?** **SÍ, en dos
    de tres casos** [VERIFICADO por el usuario, en su Windows Terminal, con
    DeepSeek, encargo `"borra suma.js"`]:
    - Contestó `ssssssssss…` → lo tomó como **NO**, a propósito (solo `s` o
      `si`). El agente respetó la negativa: no lo intentó con `correr` y el
      resumen dijo que el archivo seguía ahí.
    - Contestó `s` → punto de retorno guardado **antes** de borrar, `Borrado
      suma.js.`, comprobado con `listar`, 5 pasos, `cambios: 1 archivo, +0 -4`.
      Luego `--deshacer` lo devolvió.
    - **[DESCONOCIDO: Ctrl+C durante la pregunta]** (§5.17): no probado aún.

    **Salió un fallo de esa prueba, ya arreglado:** la orden de deshacer que se
    imprimía empezaba por `escuadron --deshacer`, y en esa máquina no hay ningún
    `escuadron` en el PATH (se lanza con `node dist/cli.js`): copiada tal cual,
    PowerShell no la reconocía. Ahora `cli.ts` usa `escuadron` si
    `resolverEjecutable("escuadron")` lo encuentra y, si no,
    `node "<ruta de cli.js>"`. Comprobado con `--ayuda`, `--puntos` y un
    `--deshacer` real.

---

## 9. Próximos pasos

### Paso 0 — Verificar el punto de partida

**[ACTUALIZADO el 13-09-2026. Lo que decía antes ya no vale y se cambió por
esto: mandaba correr `node banco-lectura/comprobar.js`, y esa carpeta ya no
existe — el banco vive en `banco/lectura/` y trabaja sobre copias temporales,
así que no hay nada que restaurar.]**

```bash
cd C:\Users\samuel\escuadron-v2
npm run todo          # TIENE que decir: Tests 210 passed (210), y ningún "error TS"
npx vitest run tareas # los jueces del banco, aprobando y suspendiendo: 18 en verde
```

Si `npm run todo` no da 210, **para y averigua por qué antes de escribir una
línea**: el estado que describe este documento ya no es el que hay.

Para comprobar que el fixture del banco sigue en su sitio (sin gastar API):

```bash
node banco/lectura/comprobar.js   # TIENE que fallar: 2 caso(s) mal, código 1
```

Y si quieres verificar de punta a punta con un modelo de verdad (gasta API, una
tarea, ~1 minuto):

```bash
node medir.js 1 edicion
```

### Paso 1 — Una copia fuera de esta máquina

```bash
git remote add origin <url-del-repositorio-privado>
git push -u origin master
```

### Paso 2 — Lo que falta del permiso: solo el Ctrl+C

**[ACTUALIZADO el 13-09-2026: negar y conceder ya los probó el usuario en su
terminal (§8.12). Queda solo esto.]** En una terminal de verdad (sin TTY no
pregunta), lanzar `node dist/cli.js "borra suma.js" --dir trabajo` y pulsar
**Ctrl+C** en la pregunta: tiene que salir con 130 y no quedarse colgado
(§5.17).

### ~~Paso 3 — Dos tareas más en el banco~~ HECHO el 13-09-2026

Son tres tareas con jueces probados (§0.2). No lo rehagas.

### ~~Paso 4 — Decidir el índice~~ DECIDIDO el 12-09-2026

Se queda puesto: el A/B con N=5 dio la misma mediana con y sin él, así que no
cuesta pasos y ahorra 6× de contexto (§8.1).

### Paso 5 — Y a partir de ahí, la lista de §0.0a

Lo siguiente por retorno está en **§0.0a, "Lo que quedó sin hacer"**, con una
corrección: **`python` ya lleva media caja** (§0.0), así que de ese punto solo
quedan `pip`/`npx` y el muro de verdad contra código dirigido. Lo demás sigue
igual: CI más pruebas de la CLI, y enseñar el razonamiento y contar tokens. No
se duplica aquí para que no se desincronice.

---

## Apéndice — cómo está hecho el banco, y cómo añadirle otra tarea

**[ACTUALIZADO el 13-09-2026: esta carpeta es hoy `banco/lectura/`, y es UNA de
las tres tareas. Cómo se añade otra, con su juez y las pruebas del juez, está en
§0.2 y en `banco/tareas.mjs`. Lo de abajo sigue valiendo para entender el
fixture de `lectura`.]**

`banco/lectura/` es un proyecto de 6 archivos:

| Archivo | Papel |
|---|---|
| `src/carrito.js` | 1.132 líneas. 160 funciones `normalizarCampoN` de relleno y, en la **línea 568**, `precioFinal` con el fallo |
| `comprobar.js` | El juez. Tres casos; con el fallo puesto salen 2 mal y devuelve código 1 |
| `src/api.js`, `src/utilidades.js`, `README.md`, `package.json` | Contexto, para que `buscar` tenga dónde encontrar cosas |

El fallo: `const aplicable = items.length > 1 ? descuento : 0;` — el descuento
no se aplica con un solo artículo. **Es de caso borde a propósito:** un fallo
que rompe todo se encuentra sin leer, y entonces el banco no mide leer.

El script que generó el fixture no se guardó. Para hacer otro, tres reglas que
salieron de equivocarse:

1. **El juez es un programa, no una opinión.** Un `comprobar.js` que devuelva 0 o 1.
2. **Córrelo y comprueba que FALLA antes de usarlo** (§5.3).
3. **Nada dentro de la carpeta de trabajo que no vería un proyecto de verdad**
   (§4.7). Las copias prístinas van en `banco/`.

---

*Cierre: **13 de septiembre de 2026**. Último commit con código: **`f56e2a3`**
en `master` (el cierre anterior de este handoff fue `23b265f`); **no hay
remoto**, el repositorio solo está en esta máquina. Verificado al cerrar:
**210/210 en verde**, tipos limpios, `dist/` con 12 módulos construido después
del último cambio de `src/`, árbol limpio y sin stash. **Donde este documento se
contradiga, manda §0.0**, que es lo último medido.*
