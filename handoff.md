# Handoff — escuadron v2 (TypeScript)

**No hubo compactación de contexto en esta sesión** (25-09, de las 14:09 a
las 15:00 más o menos; la conversación entera siguió en contexto).

**Último commit con código: `ba30713`** (el selector comprueba el modelo de
arranque). Antes, `b9bbea3` (una pregunta después de `plan` cierra el turno).
Rama `master`. **El push va justo después del commit de este documento**, con
el sí del usuario («si hazlo», a la fase 1 que incluía commit y push): si `git
status -sb` dice «ahead», no llegó a hacerse. Sin stash [VERIFICADO: `git
stash list` vacío al empezar].

**Árbol limpio al cerrar**, salvo lo que haga otra sesión. **Mientras trabajaba,
otra sesión del usuario hizo dos commits en `master`** (solo documentación):
`e870923` (la regla de CLAUDE.md «Prueba corta con el modelo de verdad») y
`23b837b` (los 58 hilos de prueba, a la Papelera). Mis archivos no los tocó
nadie [VERIFICADO: `git diff | cmp - patch` antes del commit].

**Rumbo (usuario, 23-09): una app de escritorio para Windows, como la de
Claude.** Hoy: el bucle tras `plan`, el modelo de arranque en el selector, la
skill al día y un orden de trabajo acordado con el usuario (§3).

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Corrido en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | De una pasada anterior. No se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

**Reglas, comandos, convenciones y trampas permanentes: `CLAUDE.md`.** Aquí no se
repiten. **Historia:** `git log`; el porqué de cada cambio de código, en su
mensaje de commit (`git show b9bbea3 ba30713`); el handoff anterior, `git show
23b837b:handoff.md`.

---

## 1. Estado

### 1.1 Qué funciona y qué no

**Funciona:**
- **La batería:** 464 pasan, 3 saltadas (467), 19 archivos, sin `error TS`,
  código 0, 176 s de pruebas (215 s en total) [VERIFICADO: `npm run todo` con
  los dos cambios juntos, 343 MB libres al empezar]. Al empezar la sesión, antes
  de tocar nada: 461 pasan, 3 saltadas (464), 297 s, código 0, con 357 MB
  libres y sin un solo rojo por plazo. `npm run construir`: código 0 [VERIFICADO].
- **Una pregunta del modelo después de `plan` cierra el turno** (`b9bbea3`)
  [VERIFICADO: la prueba nueva con el modelo de mentira, calcada del hilo
  `20260925-052235-25f0`]. Con GLM 5.3 por NVIDIA, 1 pasada de «puedes crear un
  agentte» (`--pasos 8`): miró la carpeta, preguntó qué agente quería y el turno
  cerró, código 0, 116 s, 12.879 tokens [VERIFICADO]. **Pero esa vez no llamó a
  `plan`**: el camino exacto del fallo solo está probado con el de mentira.
- **El selector comprueba el modelo de arranque** (`ba30713`) [VERIFICADO: la
  ventana contra un proveedor de mentira]. Al arrancar con `falso/vetado`, la
  app le pidió 1 token, recibió el 404 y la ventana dijo «tu cuenta no puede usar
  falso/vetado… elige otro en el selector de modelo». Se cambió a
  `falso/bueno`, que contestó. La app se cerró sola al cerrar la ventana:
  «Ventana cerrada. Hasta luego.», código 0. Que `vetado` sale de la lista
  después lo prueba `selector.test.ts` por la API; **en la ventana no llegué a
  verlo** (la captura salió con el menú ya cerrado).
- **Lo de antes sigue** [MEDIDO el 25-09 de madrugada, ver `git show
  23b837b:handoff.md` §1.1]: la app contra NVIDIA 62 min sin el 127, el modelo
  sabe quién es, el aviso al cambiar de modelo, el selector al elegir, el freno
  de las cortadas y el tope en el esquema.
- **Los 58 hilos de prueba ya no están** (los mandó a la Papelera la otra
  sesión, con el sí del usuario). Quedan los 8 del usuario [VERIFICADO: 8
  archivos, con los nombres que listaba el handoff anterior].

**No funciona, o sin comprobar:**
- **El cierre con texto tras escribir cuesta una petición de más** (§4). El
  arreglo de hoy no lo cubre: el usuario eligió «si no escribió, cierra».
- **Nemotron no termina la landing de barbería** (el CSS no le cabe). Se deja
  así por decisión del usuario (§2): para archivos grandes, GLM 5.3.
- **Los `? Error` de Nemotron** («Service temporarily overloaded» dentro del
  stream): sin investigar.
- **El error del hilo «hi» se perdió:** la app no lo guarda fuera de su registro
  en memoria ni lo escribe en la consola (§4).
- **CI:** [DESCONOCIDO: qué dieron los push del 24 y 25-09, incluido el de hoy].
  El navegador del panel no tiene la sesión de GitHub del usuario.
- **Sin mirar nunca en la ventana:** el menú de la carpeta, elegir carpeta con un
  clic humano en el selector de Windows, Ctrl+K y «Ver más».
- **El reloj «Esperando al modelo» con un modelo de verdad:** se le preguntó
  otra vez al usuario; sin respuesta.
- **Los modelos vetados vuelven a la lista al reiniciar la app.** Es a
  propósito (§2).

### 1.2 Lo que cambió en esta sesión

| Commit | Archivos | Qué hace |
|---|---|---|
| `b9bbea3` | `bucle.ts`, `bucle.test.ts`, `CLAUDE.md` | `trabajando` ya no se enciende con `plan`: solo con una herramienta que no sea de solo lectura. «si se distrae a mitad» escribe antes de distraerse |
| `ba30713` | `servidor.ts`, `selector.test.ts`, `CLAUDE.md` | Al arrancar, `comprobarModelo` con el modelo de arranque, sin esperar; con `false` se veta y se anota un `aviso`, que `empezar()` repite mientras siga siendo ese modelo. `noPuedeUsar` y `avisoDeVetado`, compartidos con `/api/modelo` |

Pruebas: de 464 a 467 (+1 en `bucle.test.ts` y +2 en `selector.test.ts`).

**Cómo se probó** [VERIFICADO]: las 3 pruebas nuevas, en rojo antes del
código. Roturas a propósito, una por línea, copiando antes y con `cmp` al
restaurar: 2/2 en `bucle.ts` y 4/4 en `servidor.ts`. La batería entera, al
final, con los dos cambios juntos.

**Fuera del repo:** la skill `agente-herramientas` (no es un repo git: no hay
historia, solo el disco):
- `SKILL.md`: la fila «Devolver al trabajo…» decía «si YA tocó una
  herramienta», desfasado desde el 14-09. Ahora dice que ni leer ni `plan`
  cuentan, con los dos casos medidos.
- `references/prompt-de-sistema.md`, punto 3: lo mismo, con el coste aceptado.
- `references/bucle-y-presupuesto.md`, punto 7 nuevo: que `/models` liste un
  modelo no quiere decir que la cuenta pueda usarlo, y solo el 404 veta.

---

## 2. Decisiones de esta sesión

Las cuatro, del usuario, en una sola ronda de preguntas:

- **Después de `plan`: «si no escribió, cierra».** `plan` deja de contar como
  trabajo. Cambia la decisión de `c136a29`, con su sí. *Descartado:* «si acaba
  en «?», cierra», la idea del handoff anterior, porque «Dime qué quieres» sin
  «?» seguiría en bucle y es adivinar por el texto; «las dos juntas»; y
  «cualquier texto cierra», como Claude Code, que arreglaría también la
  petición de más tras escribir pero quitaría el empujón a los modelos que se
  paran a medias.
- **Nemotron y los archivos grandes: se deja así.** *Descartado:* pedirle que
  reparta el CSS en varios archivos (el modelo no sabe medir lo que escribe) y
  subir `max_tokens` (sigue cerrado).
- **La API de NVIDIA, sí** («Sí, NVIDIA»), sin la de Token Harbor. Hoy se gastó
  1 pasada de GLM 5.3.
- **El selector: comprobar al arrancar, y los vetados en memoria.** *Descartado:*
  guardarlos en disco. La repetición del aviso en cada conversación nueva es
  mía: sin ella, «Nueva conversación» borraba el aviso y el primer mensaje
  volvía al 404 en crudo.
- **El orden de trabajo de §3**, acordado con el usuario: «no perder la calidad
  de resolución». Pidió que se le avise si se nota que baja, para subir el
  esfuerzo al máximo.
- **Los commits y el push de hoy**, con su «si hazlo» a la fase 1.
- **Siguen en pie** las de `CLAUDE.md` y estas, del usuario: las claves de Token
  Harbor y UnoRouter no se rotan (14-09); macOS no corre en cada push; guardar
  el hilo sin filtrar secretos por contenido; nada en la ventana que no funcione
  «de momento»; el aspecto es la maqueta del usuario; `max_tokens` no se sube.

---

## 3. Qué falta, por prioridad

El orden lo acordó el usuario. **Cuándo se hace de 2** sin perder calidad: con
4 GB de RAM, (1) una sola cosa pesada a la vez (la batería, o la app con Edge),
(2) archivos distintos, y (3) una sola batería al final con todo junto. Nunca
dos baterías a la vez, ni la app abierta con la batería corriendo.

1. **Mirar el CI** de los push del 24 y 25-09, el de hoy incluido. Unos 5 min.
   Necesita que el usuario inicie sesión de GitHub en el panel del navegador.
2. **Una ronda de decisiones** (2 min del usuario):
   (a) que un «Listo, creé X» tras escribir cierre sin la petición de más (§4);
   (b) el nombre del agente y quién lo hace;
   (c) recordar el modelo y la carpeta al cerrar;
   (d) «Auto» como modo plan.
3. **Código pequeño, de 2** (~30 min así, ~45 seguido):
   - A: lo que decida en (a) y (b), en `bucle.ts`;
   - B: que la app guarde sus errores en un archivo (`sesion.ts`/`app.ts`), para
     que un fallo como el del hilo «hi» no se pierda.
   Cada una con su prueba en rojo y su suite sola; la batería, una vez al final.
4. **Probar con cosas de verdad, de 2** (1 h o más):
   - A: los `? Error` de Nemotron con el proxy. Es casi todo esperar a NVIDIA, y
     puede no salir;
   - B: lo nunca mirado de la ventana. Necesita los clics del usuario en el
     selector de Windows.
   Con el vigía puesto, así se vigila también el 127.
5. **Funciones medianas, una por una** (tocan `servidor.ts` y `ventana.ts`):
   lo que decida en (c) y (d), y deshacer desde la ventana. 1–2 h cada una.
6. **Electron.** Días. Antes, medir la RAM que gasta: si no cabe en 4 GB, no se
   empieza. Instalarlo pide permiso.

---

## 4. Bugs abiertos

- **El cierre con texto tras trabajar cuesta una petición de más:** tras
  escribir `index.html`, el modelo contestó «Listo. Creé `index.html`…» sin
  `terminar`, le llegó `EMPUJE` y en el paso siguiente llamó a `terminar`
  [MEDIDO el 25-09: hilo `20260925-045557-18a8`]. [DESCONOCIDO: qué modelo fue.]
  Arreglarlo es cambiar qué cierra el turno tras escribir: decisión del usuario
  (§3.2a).
- **Nemotron no termina la landing** [MEDIDO el 25-09, proxy]: el CSS se cortó 19
  veces seguidas, con el 96 % de los tokens de salida en respuestas que NVIDIA
  tiró. Detalle en `git show 23b837b:handoff.md` §4. Se deja así (§2); el freno
  de `3b9fcc2` corta ahora a las 4.
- **En el hilo «hi», un turno murió por «un fallo al hablar con el modelo»**
  [MEDIDO el 25-09: la nota de `TRAS_UN_CORTE.error` en
  `20260925-051538-7ad0`]. [DESCONOCIDO: qué error. La app no lo guarda fuera de
  su registro en memoria ni lo escribe en la consola.] Lo arregla §3.3B.
- **Los `? Error` de Nemotron** y el **127**: sin tocar. Detalle en `git show
  4deea94:handoff.md`, §4.
- **De antes, sin tocar:** la lista «De antes» de `git show 4deea94:handoff.md`,
  §4.

---

## 5. Trampas nuevas y recetas

Lo permanente ya está en `CLAUDE.md`. Aquí, lo de hoy:

- **Otra sesión puede hacer commits en `master` mientras trabajas**, no solo
  editar archivos: hoy `HEAD` avanzó dos veces bajo esta sesión. Antes de cada
  commit, `git fetch`, `git status -sb` y `git log --oneline -3`; y `git diff |
  cmp - <patch>` para saber que tus archivos siguen siendo tuyos. La copia
  limpia (`git worktree`) sigue en la receta del handoff anterior (`git show
  23b837b:handoff.md` §5).
- **Una captura del panel justo después de Enter puede no traer el mensaje**
  [VERIFICADO: el «hola» salió a las 19:50:06 UTC según el proveedor, y la
  captura de ese momento no lo tenía]. Antes de sospechar de la ventana, espera
  1–2 s y lee el DOM (`javascript_tool` con `document.body.innerText`, o
  `get_page_text`): con eso, el mensaje y la respuesta estaban a los 1,5 s.
- **En el selector de modelo, el primer clic fuera del menú solo lo cierra:**
  lo que se escriba después cae en ningún sitio. Clic en la caja otra vez.
- **`Get-Content` de PowerShell 5.1 lee un UTF-8 sin BOM como ANSI:** en los
  registros de la app sale `Â·` en vez de `·`. Es de la lectura, no del
  archivo: léelo con `cat` desde Git Bash.
- **Un aborto nativo de vitest** (`3221226505`) salió una vez hoy, en
  `servidor.test.ts`, corriendo `selector` y `servidor` juntos. Sola, 28/28. Ya
  apuntado en `CLAUDE.md`.
- **Recetas.** Sus guiones están en el scratchpad de esta sesión y se perderán:
  - *La prueba corta con el modelo de verdad*: `correr.ps1`, que lee
    `NVIDIA_API_KEY_MUSE` del `.env` de `..\escuadron` sin imprimirla, pone
    `LOCALAPPDATA` en el scratchpad (el hilo no cae en la carpeta del usuario) y
    lanza `dist/cli.js` con `Start-Process`, stdout y stderr a archivo, y
    `ExitCode` tras tocar `$p.Handle`. Se le pasan el encargo, el modelo y los
    pasos.
  - *El proveedor de mentira para la ventana*: `falso.cjs`, unas 60 líneas.
    `/models` con dos modelos; `falso/vetado` da el 404 de NVIDIA a todo;
    `falso/bueno` contesta en streaming con `usage`, y a la petición de 1 token
    sin streaming. Apunta cada petición con su hora.
  - Para mirar la ventana: el proveedor de mentira, `node dist/app.js --dir X
    --sin-ventana` con `OPENAI_BASE_URL` en él y `LOCALAPPDATA` en el
    scratchpad, la dirección de su salida en el panel, y al acabar cerrar la
    pestaña: la app se va sola a los 15 s.
  - Las del handoff anterior (el proxy de medida, los vigías, la sonda), en
    `git show 23b837b:handoff.md` §5.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

| Variable | La lee | Dónde vive |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `ESCUADRON_MODELO` | `src/cli.ts`, `src/app.ts`; `medir.js` solo del entorno | El `.env` de la carpeta desde la que se lanza (`escuadron-v2\.env`: DeepSeek por Token Harbor). Lo del entorno manda |
| `NVIDIA_API_KEY_MUSE` | `medir.js` sin `OPENAI_API_KEY`; para la app y la CLI, a mano (receta en `CLAUDE.md`) | `..\escuadron\.env` (también `_NEMOTRON` y `_GEMMA`, sin uso en el v2) |
| `ESCUADRON_MODELOS` | `src/app.ts` → `src/modelos.ts` | Entorno, opcional: la lista del selector (también se comprueba al elegir y al arrancar) |
| `ESCUADRON_PRECIOS` | `src/uso.ts` | Entorno, opcional |
| `ESCUADRON_SIN_INDICE` | `src/caja.ts`, `medir.js` | Solo para el A/B del banco |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |
| `LOCALAPPDATA` | datos de la app (`escuadron\{puntos,comandos,hilos,ventana}`) | Cámbiala al scratchpad al probar; la app del usuario, con la de verdad |

Hoy se usó `NVIDIA_API_KEY_MUSE`, sin imprimirla: el guion la leía del `.env` y
la pasaba por el entorno [VERIFICADO: la CLI con GLM 5.3 contestó]. No se abrió
el `.env` del repo. [DESCONOCIDO: si la cuenta de Token Harbor sigue
sirviendo.] [DESCONOCIDO: si la clave de NVIDIA que el usuario pegó en el chat
el 23-09 es la misma que `NVIDIA_API_KEY_MUSE` y si se regeneró.]

- **Máquina:** de 343 a 585 MB libres hoy [VERIFICADO], con la app de Claude y
  varias sesiones abiertas. Node v24.15.0.
- **NVIDIA:** GLM 5.3, 1 pasada de 116 s [VERIFICADO]. Lo demás, en `git show
  23b837b:handoff.md` §6. [DESCONOCIDO: el cupo de la cuenta; hoy no se agotó.]
- **GitHub:** `origin` privado (`neonxzzproxzz-stack/escuadron-v2`), con Git
  Credential Manager; sin `gh`.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: si un «Listo, creé X» tras escribir debe cerrar el turno.] §3.2a.
- [DESCONOCIDO: cómo se presenta el agente, con qué nombre y quién lo hace.]
- [DESCONOCIDO: si hay que recordar el modelo y la carpeta.]
- [DESCONOCIDO: si el usuario quiere «Auto» como modo plan.]
- [DESCONOCIDO: si el usuario vio «Esperando al modelo · m:ss» con un modelo de
  verdad.] Preguntado dos veces; sin respuesta.
- [DESCONOCIDO: quién cerró la tercera corrida de la app el 25-09.] Preguntado;
  sin respuesta.
- [DESCONOCIDO: por qué murió la app con 127 el 24-09.]
- [DESCONOCIDO: qué dio el CI de los push del 24 y 25-09.]
- **Siguen abiertas de antes:** la licencia de la ilustración, la RAM de
  Electron, qué traer de Codex, qué modelos de NVIDIA saben usar herramientas.

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -7   # al dia con origin; arriba, este handoff, ba30713 y b9bbea3
   npm.cmd run todo                                  # 467 pruebas, 19 archivos: 464 passed | 3 skipped
   node banco/lectura/comprobar.js                   # TIENE que fallar: 2 caso(s) mal, codigo 1
   ```

   Un `Worker exited unexpectedly … 3221226505`: esa suite sola y la batería otra
   vez. Un rojo por plazo: esa suite sola y mira los MB libres. Otra cosa: para,
   el estado ya no es el de este documento.
2. **Seguir §3 en orden:** el CI (pide la sesión de GitHub del usuario) y la
   ronda de decisiones, y luego el código pequeño de 2.

---

*25 de septiembre de 2026, por la tarde. Último commit con código:
**`ba30713`**. Este documento va en el commit siguiente y no puede llevar su
propio hash.*
