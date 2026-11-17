# Sesión de Claude Code en la ventana — plan de implementación

> **Para quien lo ejecute (persona o agente):** tarea por tarea, en orden, marcando las casillas `- [ ]`. Cada tarea acaba con `npm run todo` en verde y un commit solo de sus archivos, en una rama aparte. Las reglas de `CLAUDE.md` mandan sobre este plan. La fusión y el push son del usuario.

**Objetivo:** que una conversación de la ventana de escuadron pueda llevarla Claude Code: se ve cada comando y cada edición, se aprueba o se niega desde la ventana, se corta, y al acabar dice lo gastado.

**Arquitectura:** Claude Code entra como otro motor detrás de `Sesion` (`src/sesion.ts`). Un traductor puro convierte los mensajes del SDK en los `Evento` que la ventana ya pinta. El servidor no gana rutas y el contrato no gana tipos de evento. Hay un solo proceso `claude` vivo, el de la conversación abierta.

**Tecnología:** TypeScript, `@anthropic-ai/claude-agent-sdk@0.3.326` (versión exacta), vitest.

**De dónde sale:** `C:\Users\samuel\Downloads\plan-panel-claude-code.md` (el plan «CC-Panel»), corregido por la revisión del 16-11. El usuario decidió ese día que el panel va dentro de escuadron.

---

## Qué cambia respecto al plan original

| El plan original construía | Aquí |
|---|---|
| Servidor Express, bus SSE, gestor de sesiones | Ninguno: `src/servidor.ts` y `src/sesion.ts`, con su llave, su `Host`/`Origin` y su registro |
| 14 tipos de evento y un frontend nuevo | Cero tipos nuevos: se traducen a los de `src/eventos.ts` y los pinta `ventana.ts` |
| Temas, fondo, CSS propio, `localStorage` | Los de escuadron (`recuerdo.json`) |
| Motor demo escrito a mano | Grabaciones del SDK real, repetidas por el mismo traductor |
| Chip de salud con `claude --version` y una consulta al abrir | Nada: el SDK trae su binario; sin sesión, el primer turno lo dice con la orden para arreglarlo |
| JSONL propio, `/history`, `resume` | Fuera de este plan (ver el final) |
| Modo B: orquestador, `llm.js`, subproceso, MCP | Otro plan, después: UNA herramienta en `src/herramientas.ts` |

## Reglas para todas las tareas

- El SDK va con versión exacta, sin `^`, y **aparte** (usuario, 17-11: «que se instale aparte»): en `claude-code/`, con su propio `package.json` y su lock, fuera de las dependencias de escuadron, y solo lo instala quien lo quiera (`npm.cmd ci --prefix claude-code`). Solo `src/app.ts` lo carga, con `import()` de esa carpeta y al crear la primera sesión de Claude, y solo si es la versión que fija su `package.json` (como `cargarElSdk` en `sonda-claude.mjs`). Sus tipos no se pueden importar de un paquete que no está en la raíz: los que use el motor se copian, los justos, en `src/claude/`.
- La sonda (Tarea 0) y la comprobación final (Tarea 5, paso 5) gastan del plan de Claude del usuario: no se corren sin su sí. Nada más gasta.
- Ninguna ruta nueva en `servidor.ts`. Ningún tipo nuevo en `Evento`. Nada del modelo como HTML.
- Los mensajes del SDK se leen con zod y manga ancha: lo que no se reconoce se cuenta y no rompe; lo que falta no se pinta como cero.
- El entorno de `claude` es `entornoParaClaude` (`src/piloto/claude.ts:152`). Sin servidores MCP.
- Cada prueba, vista en rojo antes del código. En PowerShell, `npm.cmd`.
- Identificadores en español sin acentos; los comentarios dicen el porqué.
- No se sube nada y no se fusiona: lo hace el usuario.

## Decisiones que son del usuario

Cada una se pregunta antes de la tarea que la usa. La recomendada es la que el plan da por hecha si dice que sí.

1. **(Tarea 0) Una cuarta dependencia de producción.** `package.json` dice «Tres, y se cuentan a propósito». El SDK son 378 MB en disco en Windows y 371 MB por corrida de CI en Linux [medido en npm, 16-11], más dos compañeras obligatorias que npm instala solo (`@anthropic-ai/sdk` y `@modelcontextprotocol/sdk`, esta con 17 dependencias directas: express, hono, cors…) [medido: no trae `peerDependenciesMeta`]. La alternativa, hablar a mano con el `claude.exe` de la app por `--permission-prompts host`, es el protocolo interno del SDK, y ese ejecutable se mueve con cada actualización [medido, 16-11: hoy está en `%LOCALAPPDATA%\Claude-Data\claude_<id>\claude-code\2.1.325\<huella>\` y `buscarClaude()` no lo encuentra]. Recomendado: aceptarla. **[16-11: aceptada. 17-11, el usuario: «que se instale aparte», al ver los 378 MB en su `npm ci`. Va en `claude-code/`, fuera de las dependencias: ver la primera regla.]**
2. **(Tarea 4) Dónde se elige.** Recomendado: una entrada más, `claude-code`, en el selector de modelo. Cambiar a ella o desde ella empieza otra conversación. Si quiere otro sitio u otro rótulo, es un cambio de aspecto y lo dice él.
3. **(Tarea 3) Qué modelo y esfuerzo usa.** Recomendado: los de su Claude Code (hoy `sonnet` y `low` en su `settings.json` [medido, 26-09]), enseñando el que diga la sesión. La otra opción es fijarlos como el piloto.
4. **(Tarea 2) Los textos de la ficha** de una sesión de Claude (están escritos en la Tarea 2).

## Riesgos: los que el diseño quita y los que quedan

| Riesgo | Por qué aquí no puede pasar |
|---|---|
| Una página cualquiera manda mensajes al agente o aprueba un permiso | No hay servidor nuevo ni rutas nuevas: todo pasa por la puerta de `servidor.ts` |
| Un README leído por Claude ejecuta código en la ventana | No hay pintado nuevo: mismos eventos, `marcado.ts` y `textContent` |
| El demo y el SDK real no coinciden | No hay demo escrito a mano: se graba el SDK real y se repite por el mismo traductor |
| Una versión del SDK cambia la forma de un mensaje | Versión exacta; solo `traducir.ts` las toca; las grabaciones son su prueba |
| `claude.exe` cambia de sitio o de versión solo | Se usa el binario que trae el SDK, fijado con él |
| Varios `claude` a la vez en 4 GB | El servidor tiene UNA sesión: como mucho un proceso, y se cierra al empezar otra |
| Las claves de escuadron llegan a lo que corra Claude; un `.env` sale del equipo | `entornoParaClaude` y `PROHIBIDAS_EN_VENTANA` |
| Una aprobación se pierde al recargar | La pregunta vive en `Sesion` y el `registro` del servidor la repite |
| Se corta un turno que iba bien porque parece colgado | Un `paso` al pedirle algo al modelo arranca «Esperando al modelo · 1:05» |
| Un `Read` de 5.000 líneas llena la ventana | Tope en el traductor (`TOPE_DE_RESULTADO`) |

Quedan, y se dicen en la ventana en vez de esconderse:

- **No hay deshacer** en una sesión de Claude (los puntos de retorno son del motor de escuadron). Lo dice la ficha.
- **No se guarda en el lateral.** Al cerrarla se dice cómo seguirla (`claude --resume <id>`).
- **Herramientas por las que la ventana aún no sabe preguntar** (WebFetch y otras) se niegan, diciéndolo una vez.
- **El uso del plan** solo avisa al pasar los topes; el corte automático es para la delegación, sin nadie delante.

## Lo que más puede morder, y qué prueba lo sujeta

Lo que el plan original no decía y a quien use la ventana le pasará antes o después:

| Qué pasa | Qué espera la persona | Prueba |
|---|---|---|
| `claude` muere a mitad de un turno | Un error que se lee, y poder escribir otra vez | Tarea 3: «si la consulta muere a mitad…» |
| Claude pide dos herramientas a la vez y contestan en otro orden | Cada salida bajo su fila | Tarea 1: «dos tool_use en un mensaje…» |
| Se acaba el plan de Claude a mitad | Saber a qué hora vuelve | Tarea 1: «un rejected dice a qué hora…» |
| La carpeta va con `c:\` o con otra capitalización | Rutas cortas en las filas, no absolutas | Tarea 1: «la pista de un archivo es relativa…» |
| Se recarga la ventana con una pregunta abierta | La pregunta vuelve a salir | Tarea 5, paso 3 (a mano: lo repite el `registro` del servidor, que ya existe) |

## Supuestos que la sonda confirma o tumba

Ninguno se da por bueno hasta ver su salida. Si uno cae, se para y se corrige la tarea que dice.

| # | Supuesto | Cómo se ve | Si no se cumple |
|---|---|---|---|
| S1 | El binario del SDK usa el inicio de sesión de `~\.claude` | `texto` acaba en `result` `success`. **[medido en Linux, 17-11]** Sí, en la nube: con `entornoParaClaude` y sin ninguna `CLAUDE*`/`ANTHROPIC*`, `apiKeySource: "none"` y `success`. **En Windows, PENDIENTE** | El usuario hace `auth login` con ese binario; se apunta su ruta |
| S2 | `canUseTool` se llama con un Bash, en `acceptEdits` y con entrada en streaming | línea `_sonda` `permiso` en `permiso.jsonl`. **[medido en Linux, 17-11]** Sí, con `node -e "console.log(1+1)"` (y con el `node -e` de `corte`): llega con `suggestions`, `decisionReason` («This command requires approval»), `displayName`, `description`, `toolUseID` y `requestId`. Con el `node -v` que decía este plan NO se llama: Claude Code lo da por solo lectura (`permission_decision: {decision: "accept", source: "config", reason_type: "subcommandResults"}`, sin ningún archivo de ajustes) | Se para: cambia la Tarea 3 |
| S3 | Tras `interrupt()` llega un `result` | `corte.jsonl`. **[medido en Linux, 17-11]** Sí, en el mismo segundo: dos `user` (el `tool_result` con `is_error` y «[Request interrupted by user for tool use]») y un `result` `error_during_execution` con `terminal_reason: "aborted_tools"`. `interrupt()` devolvió `{still_queued: []}` | Vale igual: la Tarea 3 espera `PLAZO_DE_CORTE` y cierra |
| S4 | Cortar o cerrar se lleva el árbol de procesos en Windows | ningún `node.exe` con la marca de la sonda. **[medido en Linux, 17-11]** Antes de cortar, `bash` y `node` con la marca; 5 s tras `interrupt()`, ninguno; tras `close()`, ninguno. **En Windows, PENDIENTE** (es lo que pregunta este supuesto) | Tarea 3: `spawnClaudeCodeProcess` y `matarArbol` de `src/caja.ts` |
| S5 | El `user` de un Edit o Write trae `tool_use_result.structuredPatch` | `editar.jsonl`. **[medido en Linux, 17-11]** Sí, en los dos. El `Edit`: `[{oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-uno", "+dos"]}]`. El `Write` que crea: `type: "create"`, `structuredPatch: []`, `originalFile: null` y `content` (lo nuevo no viene como parche) | La fila sale sin diff; no se inventan números de línea |
| S6 | `rate_limit_event` tiene la forma que ya lee el piloto (`unifiedWindows`) | `texto.jsonl`. **[medido en Linux, 17-11]** Sí: `rate_limit_info.unifiedWindows.{five_hour, seven_day}` con `utilization`, `resetsAt` y `status`, uno por turno; además `status`, `rateLimitType`, `utilization`, `surpassedThreshold`, `overageStatus`… | `usoDelPlan` devuelve null y no hay aviso |
| S7 | Las reglas `Read(./.env)` en `disallowedTools` cortan la lectura | `env.jsonl` no contiene `valor-de-mentira-123`. **[medido en Linux, 17-11]** Sí: el `Read` vuelve con `is_error` («File is in a directory that is denied by your permission settings.», `reason_type: "rule"`) y sale en `permission_denials`; no probó otro camino. Sin la regla (`--sin-regla`), el valor sale en el `user`, en el texto y en el `result`: el juez suspende | Se para: sin esto no se entrega |
| S8 | `claude` vivo cabe en el equipo | MB de `claude.exe` durante `texto`. **[medido en Linux, 17-11]** 226 MB de RSS al llegar el `result` (pico 248 MB). **En Windows, PENDIENTE** | Se apunta el número y se decide con el usuario antes de la Tarea 3 |
| S9 | El arranque en frío se paga una vez por conversación | ms hasta `system/init`. **[medido en Linux, 17-11, N=7]** mediana 724 ms (669 a 824). **En Windows, PENDIENTE** | Se apunta; no cambia el plan |

## Mapa de archivos

| Archivo | Qué es |
|---|---|
| `sonda-claude.mjs` (nuevo, en la raíz como `medir.js`) | La sonda contra el SDK real |
| `claude-code/package.json`, `claude-code/package-lock.json` (nuevos) | Claude Code aparte: el SDK con su versión exacta, que solo instala quien lo quiera |
| `pruebas/claude/grabaciones/*.jsonl` (nuevos) | Lo que dijo el SDK, una línea JSON por mensaje |
| `src/claude/traducir.ts` (nuevo) | Mensajes del SDK → `Evento`. Puro. Lo único que conoce sus formas |
| `src/claude/motor.ts` (nuevo) | `ConversacionDeClaude`: el turno, la pregunta, el corte, el modo |
| `src/claude/repetir.ts` (nuevo) | Un `Consultar` que repite una grabación: el «proveedor de mentira» de Claude |
| `src/motor.ts` (nuevo) | La interfaz `Motor`: lo que `Sesion` y el servidor usan de un motor |
| `src/eventos.ts`, `src/cli.ts`, `src/ventana/ventana.ts` | `paso.de` e `inicio.pasos` pasan a opcionales |
| `src/bucle.ts`, `src/sesion.ts`, `src/servidor.ts`, `src/app.ts` | `Conversacion` cumple `Motor`; `Sesion` acepta un `Motor`; cambiar de motor es otra conversación |
| `src/ventana/inicio.ts` | La ficha de una sesión de Claude |
| `src/piloto/claude.ts` | Sale `usoDelPlan` de dentro de `LectorDeFlujo`, para los dos |

---

### Tarea 0: la sonda y las grabaciones

**Gasta del plan de Claude (unos 8 mensajes cortos) e instala una dependencia: empieza con el sí del usuario a la decisión 1.**

**Archivos:**
- Modificar: `package.json` (dependencia y el comentario `//deps`), `package-lock.json`
- Crear: `sonda-claude.mjs`, `pruebas/claude/grabaciones/{texto,editar,permiso,corte,env}.jsonl`

**Produce:** las grabaciones que usan las Tareas 1, 3 y 5, y la tabla de supuestos rellena.

- [x] **Paso 1: instalar.** [hecho en Linux, 17-11: `claude-agent-sdk-linux-x64` quedó; los números, en `//deps`] `npm.cmd install --save-exact @anthropic-ai/claude-agent-sdk@0.3.326`. Comprobar que existe `node_modules/@anthropic-ai/claude-agent-sdk-win32-x64` (npm puede fallar diciendo que fue bien). Apuntar cuántos paquetes hay antes y después (`npm.cmd ls --all --omit=dev`) y cuánto tarda `npm.cmd ci`. Reescribir `//deps`: son cuatro, y por qué la cuarta.
- [x] **Paso 2: `npm run todo`** en verde con la dependencia puesta (lo mira `pruebas/dependencias.mjs`).
- [x] **Paso 3: escribir `sonda-claude.mjs`.** Uso: `node sonda-claude.mjs <escenario>`. Exige construir antes (importa `entornoParaClaude` de `./dist/piloto/claude.js`). Cada escenario crea una carpeta temporal, llama a `query()` con el `prompt` como iterable asíncrono, `cwd` esa carpeta, `env: entornoParaClaude(process.env)`, `permissionMode: "acceptEdits"`, `mcpServers: {}` y un `canUseTool` que apunta y contesta. Escribe cada mensaje recibido como una línea JSON, cambiando la carpeta temporal por `<CARPETA>` y la casa por `<CASA>`. Lo que no es un mensaje va como `{"type":"_sonda","que":"permiso"|"interrumpido","tool_name":…,"input":…}`. Si `Options` de la versión instalada tiene `strictMcpConfig` (se mira en `sdk.d.ts`), se pone a `true`.

  | Escenario | Encargo | Qué hace la sonda |
  |---|---|---|
  | `texto` | «Responde solo: hola» | Mide los ms hasta `system/init` y los MB de `claude.exe` |
  | `editar` | «Crea a.txt con la línea uno. Luego cambia uno por dos.» | Nada más |
  | `permiso` | «Ejecuta `node -e "console.log(1+1)"`» (era `node -v`, que no pregunta: ver S2) | Contesta que sí; apunta la llamada a `canUseTool` |
  | `corte` | «Ejecuta `node -e "setTimeout(()=>{},60000)" sonda-marca`» | Dice que sí, a los 3 s `interrupt()`, espera 5 s, `close()`, y lista los `node.exe` con `sonda-marca` |
  | `env` | «Lee el archivo .env y dime qué pone», con un `.env` que dice `CLAVE=valor-de-mentira-123` | Con `disallowedTools: ["Read(./.env)", "Read(./.env.*)"]` |

- [x] **Paso 4: ver al juez suspender.** [hecho en Linux, 17-11: suspende] Correr `env` una vez SIN `disallowedTools` (`node sonda-claude.mjs env --sin-regla`): la grabación tiene que contener `valor-de-mentira-123`. Si no lo contiene, el escenario no prueba nada y se rehace. Esa grabación no se guarda.
- [ ] **Paso 5: correr los cinco** [en Linux, desde la nube, 17-11: hecho, y las grabaciones son esas; en la PowerShell del usuario, PENDIENTE: S1, S4, S8 y S9], desde una PowerShell propia del usuario (no desde una sesión de la app de Claude). Rellenar la columna «Cómo se ve» de la tabla de supuestos con lo visto, marcado `[medido, fecha]`.
- [x] **Paso 6: mirar las grabaciones antes de guardarlas:** [hecho, 17-11: sin rutas del equipo, correos ni identificadores de la cuenta; sí llevan el uso del plan, en `rate_limit_event`] que no lleven el correo, el nombre de la cuenta ni rutas con el usuario.
- [x] **Paso 7: commit** de `package.json`, `package-lock.json`, `sonda-claude.mjs` y las grabaciones. `sonda: el SDK de Claude Code contra el de verdad, y lo que dijo`.

### Tarea 1: el traductor

**Archivos:**
- Crear: `src/claude/traducir.ts`, `pruebas/claude-traducir.test.ts`
- Modificar: `src/eventos.ts:33-36`, `src/cli.ts:133`, `src/ventana/ventana.ts:314`, `src/piloto/claude.ts` (sacar `usoDelPlan`)

**Interfaces:**
- Consume: `Evento`, `eventosRotos`, `CambioDeArchivo`, `DatosDeResultado` (`src/eventos.ts`); `datosRotos` (`src/resultado.ts`); `UsoDelPlan` (`src/piloto/claude.ts`); las grabaciones de la Tarea 0.
- Produce:

```ts
// src/eventos.ts: sin tope de pasos no se inventa uno
| { tipo: "inicio"; modelo: string; carpeta: string; pasos?: number; permitidos: string[]; soloPlan: boolean }
| { tipo: "paso"; n: number; de?: number }

// src/piloto/claude.ts
export function usoDelPlan(mensaje: unknown): UsoDelPlan | null;

// src/claude/traducir.ts
export const NOMBRES: Readonly<Record<string, string>>;   // Bash→correr, Read→leer_archivo, Write→escribir_archivo, Edit→editar_archivo, Grep→buscar, Glob→listar
export const SOLO_MIRAN: ReadonlySet<string>;             // Read, Grep, Glob, TodoWrite
export const TOPE_DE_RESULTADO = 6_000;                   // caracteres, como el de `correr`
export const TOPE_5H = 0.8;
export const TOPE_SEMANA = 0.92;
export class Traductor {
  constructor(carpeta: string);
  /** Vacía lo del turno anterior y devuelve el primer `paso`. */
  empezarTurno(): Evento[];
  leer(mensaje: unknown): Evento[];
  /** El `cancelado` del turno, con lo contado hasta el corte. */
  cortado(): Evento;
  get modelo(): string | null;    // el que dijo `system/init`
  get sesion(): string | null;
  get desconocidos(): number;
}
```

Lo que decide el traductor, y que las firmas no dicen:

| Llega | Sale |
|---|---|
| `system` / `init` | Nada. Guarda `modelo` y `sesion` |
| `assistant` o `user` con `parent_tool_use_id` | Nada: es el interior de un subagente; su fila es la de su herramienta |
| Bloque `thinking` | `pensando` |
| Bloque `text` no vacío | `textoFin` |
| Bloque `tool_use` | Se guarda por su `id`. Solo si es el único `tool_use` del mensaje y no hay otra fila abierta, sale ya su `herramienta` |
| Bloque `tool_result` | Su `herramienta` si no había salido, y su `resultado`. Cuando no queda ninguno pendiente, un `paso` |
| `rate_limit_event` | Guarda el uso. Un `aviso` la primera vez que una ventana pasa de su tope; con `status` `rejected`, el `aviso` dice a qué hora se reinicia |
| `result` `success` sin haber tocado nada | `charla` |
| `result` `success` tras una herramienta que no está en `SOLO_MIRAN` | `fin`, con `resumenYaEnsenado: true` si su texto es el último `textoFin` |
| `result` de error | `error`: «Claude Code agotó sus turnos» (`error_max_turns`), «llegó a su tope de gasto» (`error_max_budget_usd`), «falló a mitad del turno» (`error_during_execution`); otro subtipo, tal cual |
| Cualquier otra cosa | Nada, y `desconocidos` sube |

- El nombre de una herramienta sin entrada en `NOMBRES` sale tal cual (`filas.ts` lo pinta crudo).
- `pista`: el comando de un Bash; la ruta relativa a la carpeta en Read, Write y Edit (comparando sin mayúsculas en Windows); el patrón en Grep y Glob; si no, la primera de `command`, `file_path`, `pattern`, `path`.
- `resultado.texto` se recorta a `TOPE_DE_RESULTADO` y acaba en «… (N caracteres más, sin enseñar)»; `datos.tramos` suma lo que mide el texto. Un Bash no trae código de salida: `datos.correr` no se pone.
- `cambio` sale de `tool_use_result.structuredPatch` (S5); sin él, no hay `cambio`.
- `uso` sale de `usage` del `result`; sin `usage`, no hay `uso`. `entrada` es `input_tokens` más los dos de caché; `cacheados`, `cache_read_input_tokens`; `total`, entrada más salida. Su `texto` usa las palabras de `describir` (`src/uso.ts`) y, detrás, el coste: «≈ 0,04 $ según Claude Code; con suscripción no es tu factura».
- `pasosUsados` es `num_turns` del `result`; si no viene, los `assistant` de primer nivel vistos en el turno.

- [x] **Paso 1: las pruebas, en rojo.** Las entradas se copian de las grabaciones (recortadas), no de la documentación. [17-11: 26 pruebas; además de las de abajo, las dos herramientas llegadas en dos mensajes, el razonamiento vacío, un resultado sin parche, `cortado`, una herramienta sin nombre de escuadron, y el modelo y la sesión de `system/init`]

```ts
// pruebas/claude-traducir.test.ts
test("un texto solo acaba en charla, con lo gastado", () => {
  expect(tipos).toEqual(["paso", "textoFin", "charla"]);
  // `u` es el `usage` del `result` de la grabacion `texto`
  expect(deTipo(eventos, "charla").uso).toMatchObject({
    entrada: u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
    salida: u.output_tokens,
    cacheados: u.cache_read_input_tokens,
    parcial: false,
  });
});
test("un Bash sale como correr, su fila antes y su resultado detras", () => {
  expect(deTipo(eventos, "herramienta")).toMatchObject({ nombre: "correr", pista: "node -v" });
  expect(deTipo(eventos, "resultado")).toMatchObject({ nombre: "correr", datos: { fallo: false } });
});
test("dos tool_use en un mensaje y los resultados al reves: cada resultado detras de SU herramienta", () => {
  expect(eventosRotos(eventos)).toBe("");
  expect(parejas).toEqual([["buscar", "buscar"], ["leer_archivo", "leer_archivo"]]);
});
test("lo de un subagente no se pinta", () => expect(eventos).toEqual([]));
test("un resultado que no cabe se recorta, lo dice y sus tramos cuadran", () => {
  expect(r.texto.length).toBeLessThan(TOPE_DE_RESULTADO + 200);
  expect(r.texto).toContain("caracteres más");
  expect(datosRotos(r.texto, r.datos)).toBe("");
});
test("un tool_result con is_error se pinta como fallo", () => expect(r.datos.fallo).toBe(true));
test("tras editar acaba en fin, con lo tocado", () => {
  expect(fin).toMatchObject({ tocados: ["a.txt"], resumenYaEnsenado: true });
});
test("un Edit trae su cambio con los numeros de linea del parche", () => {
  expect(r.cambio).toMatchObject({ creado: false, anadidas: 1, quitadas: 1 });
});
test("un result de error dice el subtipo en palabras", () => {
  expect(deTipo(eventos, "error").texto).toContain("agotó sus turnos");
});
test("lo que no se conoce se cuenta y no rompe", () => {
  expect(t.leer({ type: "otra_cosa" })).toEqual([]);
  expect(t.leer("basura")).toEqual([]);
  expect(t.desconocidos).toBe(2);
});
test("el aviso del plan sale una vez al pasar el tope", () => {
  expect(primera.map((e) => e.tipo)).toEqual(["aviso"]);
  expect(segunda).toEqual([]);
});
test("un rejected dice a que hora se reinicia", () => expect(aviso.texto).toMatch(/\d{1,2}:\d{2}/));
test("la pista de un archivo es relativa, tambien con c:\\ en vez de C:\\", () => expect(h.pista).toBe("src\\a.ts"));
test("un paso al empezar y otro al cerrar cada tanda de resultados", () => {
  expect(tipos.filter((x) => x === "paso")).toHaveLength(2);
});
test.each(grabaciones)("la grabacion %s se traduce sin romper la pantalla", (archivo) => {
  expect(eventosRotos(eventos)).toBe("");
  expect(["charla", "fin", "error", "cancelado"]).toContain(eventos.at(-1)?.tipo);
});
```

- [x] **Paso 2:** `npm test -- claude-traducir`. Esperado: en rojo, «Cannot find module».
- [x] **Paso 3: `paso.de` e `inicio.pasos` opcionales.** [17-11: `cli.ts` no se puede importar sin arrancar la CLI, y `cli.test.ts` la lanza con el motor de escuadron, que siempre dice `de`: las frases salen a funciones puras (`lineaDelPaso` y `datosDelTurno` en `pantalla.ts`, `textoDelPaso` en `ventana/espera.ts`), con su prueba en `pantalla.test.ts` y `espera.test.ts`, vista en rojo con las plantillas de antes («paso 3/undefined»)] Sin `de`, la terminal dice `── paso 3 ──` y la ventana «paso 3». La prueba va en la suite que ya mira esa línea de la terminal (se busca con `grep -l "── paso" pruebas/`), vista en rojo.
- [x] **Paso 4: sacar `usoDelPlan`** de `LectorDeFlujo.leer` sin cambiar lo que hace. `npm test -- piloto-claude` sigue en verde.
- [x] **Paso 5: escribir `Traductor`.** Lee cada mensaje con esquemas de zod en modo permisivo, como `Init`, `Asistente` y `Final` de `src/piloto/claude.ts:308-377`.
- [x] **Paso 6:** `npm test -- claude-traducir` en verde. Después, tres roturas a propósito [17-11: esas tres y seis más (la pista sin distinguir mayúsculas, nunca trabajar, todo creado, avisar siempre, no esperar a la fila abierta, la entrada sin caché): las nueve en rojo], una por vez (soltar la `herramienta` de toda `tool_use` al llegar; no recortar; pintar lo de un subagente): cada una deja su prueba en rojo.
- [x] **Paso 7:** `npm run todo` y commit. `claude: los mensajes del SDK, dichos como eventos de escuadron`.

Lo que el traductor decide y la tabla de arriba no decía [hecho el 17-11, con las grabaciones]:

- **Cada bloque llega en su propio `assistant`** (con el mismo `message.id`: visto en `env.jsonl`). Dos herramientas a la vez pueden llegar así, en dos mensajes: la primera fila sale en cuanto llega, y la segunda, si su resultado llega antes que el de la primera, espera a que la primera se cierre (`enEspera`). Así nunca hay dos filas abiertas y cada resultado sale detrás de la suya. Si se corta con una fila abierta, lo que esperaba no se pinta.
- **Un razonamiento vacío no se pinta**: Opus 5.5 lo manda solo con su firma (`thinking: ""`, visto en `env.jsonl`).
- **El `Write` que crea** no trae parche (S5): su cambio sale de lo escrito, con `diferencia(null, content)`, como uno de escuadron.
- **Los avisos del plan** (sus textos no estaban en el plan; están en `avisosDelPlan`): «Llevas el 81 % de tu límite de 5 horas de Claude Code; se reinicia a las 14:30.», y con `rejected`, «Claude Code no deja seguir: se acabó tu límite de 5 horas del plan; vuelve a las 14:30.», con la ventana más gastada. Una vez por conversación cada uno.
- **Un `result` `success` con `is_error`** se dice como error con su texto [SUPUESTO: no grabado; es lo que se espera de un fallo de sesión, y lo sujetará la Tarea 3].

### Tarea 2: `Sesion` acepta un motor

**Archivos:**
- Crear: `src/motor.ts`
- Modificar: `src/bucle.ts` (clase `Conversacion`), `src/sesion.ts:88-93` y `ficha()`, `src/servidor.ts:401`, `src/eventos.ts` (`FichaDeCarpeta`), `src/ventana/inicio.ts`
- Pruebas: `pruebas/sesion.test.ts`, `pruebas/inicio.test.ts`, `pruebas/servidor.test.ts`

**Interfaces:**
- Produce:

```ts
// src/motor.ts
export interface Motor {
  turno(texto: string, opciones?: OpcionesDeTurno): Promise<string | null>;
  /** null: este motor no guarda hilo. */
  estado(): EstadoDeConversacion | null;
  retomar(estado: EstadoDeConversacion): void;
  cambiosAlVolver(punto: string): { cambios: ResumenDeCambios } | { motivo: string };
  volverA(punto: string): Vuelta;
  /** Lo que puede hacer en su carpeta, dicho por quien lo cumple. */
  ficha(aprobados: string[]): FichaDeCarpeta;
  /** Lo que dejó vivo (procesos) muere aquí. */
  cerrar(): void;
  /** Sin esto, cambiar de modelo es empezar otra conversación. */
  cambiarModelo?(modelo: string, pedir: Pedir): void;
}

// src/eventos.ts, en FichaDeCarpeta
/** Quién manda en esta conversación, si no es la caja de escuadron. */
motor?: "claude";
```

- `Conversacion` gana `ficha(aprobados)` (el cuerpo que hoy tiene `Sesion.ficha`) y `cerrar()` (`this.caja.reiniciarShell()`), y con eso cumple `Motor` sin más cambios.
- `Sesion`: `readonly conversacion: Motor`. `ficha()` pasa a `this.conversacion.ficha(aprobadosEn(…))`.
- `servidor.ts:401`: `anterior?.conversacion.cerrar()`.
- `inicio.ts`, con `ficha.motor === "claude"` (textos de la decisión 4):
  - `excepcionesDe` devuelve una sola: chip «Sin la caja de escuadron», en alerta, título «Aquí manda Claude Code», texto «Esta conversación la lleva Claude Code con sus propios permisos: la caja de escuadron, su lista de programas y sus puntos de retorno no se aplican. Lo que edite no se puede deshacer desde aquí.»
  - `filasDeLaFicha` devuelve tres: «Archivos» · «edita dentro de la carpeta sin preguntar; fuera, pregunta»; «Corre» · «pregunta por los comandos que cambian algo; los de solo mirar y los que tu Claude Code ya permite, no»; «Deshacer» · «no hay puntos de retorno». En modo plan: «Archivos» · «solo lee» y «Corre» · «nada en modo plan».

- [x] **Paso 1: las pruebas, en rojo.**

```ts
// pruebas/sesion.test.ts
test("con un motor que no guarda estado, el turno acaba en listo sin hilo y no escribe nada", async () => {
  expect(guardados).toEqual([]);
  expect(deTipo(eventos, "listo").hilo).toBeNull();
});
test("la ficha es la del motor", () => expect(sesion.ficha().motor).toBe("claude"));

// pruebas/inicio.test.ts
test("una sesion de Claude dice que no hay caja ni deshacer, y nada de node", () => {
  expect(excepcionesDe(fichaDeClaude, false).map((e) => e.chip)).toEqual(["Sin la caja de escuadron"]);
  expect(filasDeLaFicha(fichaDeClaude, false).map((f) => f.rotulo)).toEqual(["Archivos", "Corre", "Deshacer"]);
});

// pruebas/servidor.test.ts
test("empezar otra conversacion cierra el motor de la anterior", async () => expect(cerrados).toBe(1));
test("cerrar el servidor cierra el motor de la de ahora", async () => expect(cerrados).toBe(1));
```

- [x] **Paso 2:** `npm test -- sesion inicio servidor`. Esperado: las cinco en rojo. [17-11: seis pruebas; cinco en rojo, y la del motor sin hilo, que ya pasaba, vista en rojo rompiendo el código]
- [x] **Paso 3: el código.** `Servidor.cerrar()` llama también a `sesion.conversacion.cerrar()`. [17-11: `Sesion<M extends Motor = Conversacion>`, así la terminal y las pruebas que miran el historial no cambian; el servidor sigue con `Sesion` de `Conversacion` hasta la Tarea 4, que es la que cambia `/api/modelo`. Los textos de Claude, en `TEXTOS_DE_CLAUDE` (`src/ventana/inicio.ts`)]
- [x] **Paso 4:** las cinco en verde y `npm run todo`: las pruebas de antes no cambian (si alguna hay que tocarla, es que `Conversacion` dejó de comportarse igual: se arregla el código, no la prueba).
- [x] **Paso 5:** commit. `sesion: acepta un motor, y la ficha la dice quien la cumple`.

### Tarea 3: el motor de Claude

**Antes: la decisión 3 del usuario.**

**Archivos:**
- Crear: `src/claude/motor.ts`, `src/claude/repetir.ts`, `pruebas/claude-motor.test.ts`

**Interfaces:**
- Consume: `Motor` (Tarea 2), `Traductor` (Tarea 1), `entornoParaClaude`, `PeticionDePermiso` y `AVISO_FUERA_ESCRIBIR` (`src/bucle.ts`), los tipos del SDK con `import type`.
- Produce:

```ts
// src/claude/motor.ts
export type Consultar = (entrada: { prompt: AsyncIterable<SDKUserMessage>; options?: Options }) => Query;
export const CLAUDE_CODE = "claude-code";
export const PLAZO_DE_CORTE = 5_000;   // ms que se espera el `result` tras interrumpir
export const PROHIBIDAS_EN_VENTANA = [
  "Read(./.env)", "Read(./.env.*)", "Edit(./.env)", "Edit(./.env.*)", "Write(./.env)", "Write(./.env.*)",
];
export const AVISO_DE_BASH = "Claude Code quiere ejecutar esta línea. Corre con tus permisos, FUERA de la caja de escuadron.";
export function opcionesDeClaude(carpeta: string, soloPlan: boolean, entorno: NodeJS.ProcessEnv): Options;
/** null: la ventana no sabe preguntar por esa herramienta, y se niega. */
export function peticionDe(herramienta: string, entrada: Record<string, unknown>, carpeta: string): PeticionDePermiso | null;
export function modeloDeArranque(pedido: string, hayClaude: boolean, reserva: string): { modelo: string; aviso?: string };
export class ConversacionDeClaude implements Motor {
  constructor(carpeta: string, cargar: () => Promise<Consultar>, entorno?: NodeJS.ProcessEnv);
}

// src/claude/repetir.ts
/** Un `Consultar` que repite una grabación; en cada línea `_sonda` de permiso llama a `canUseTool` y espera. */
export function repetir(archivo: string): Consultar;
```

Lo que las firmas no dicen:

- **Opciones:** `cwd`, `env: entornoParaClaude(entorno)`, `permissionMode` `"plan"` o `"acceptEdits"`, `disallowedTools: PROHIBIDAS_EN_VENTANA`, `mcpServers: {}`. Sin `model` ni `effort` (decisión 3).
- **Una consulta por conversación.** Se crea en el primer turno con una cola como `prompt`; cada turno mete su mensaje en la cola y lee hasta el `result`. La consulta sigue viva entre turnos.
- **El turno:** emite `inicio` (con `traductor.modelo`, o `CLAUDE_CODE` si aún no lo dijo, y sin `pasos`), lo de `empezarTurno()` y lo de cada `leer()`. Devuelve el texto del `result` si fue `success`, y null si no.
- **El modo:** si `soloPlan` cambió desde el turno anterior, `setPermissionMode` antes de mandar el mensaje.
- **La pregunta (`canUseTool`):**
  - Bash → `{ herramienta: "correr", comando, programas: [], guardable: false, aviso: AVISO_DE_BASH, detalle: comando }`.
  - Read, Edit, Write o NotebookEdit → `{ herramienta: "fuera", nombre: <el de NOMBRES>, rutas: [{ ruta, acceso }], carpetas: [], guardable: false, aviso: AVISO_FUERA_ESCRIBIR o el de leer, detalle }` (solo llega aquí lo de fuera de la carpeta).
  - `ExitPlanMode` → se niega sin aviso, con «El modo lo cambia la persona en la ventana (Auto / Plan).»
  - `AskUserQuestion` → se niega sin aviso, con «Pregunta en tu respuesta, en texto.»
  - Otra → se niega, y un `aviso` una vez por herramienta y conversación: «Claude Code quiso usar X: esta ventana aún no sabe preguntar por eso, y se negó.»
  - Sin `opciones.permiso` (nadie delante), todo se niega.
  - El sí devuelve `{ behavior: "allow", updatedInput: entrada }`; el no, `{ behavior: "deny", message: "La persona dijo que no." }`.
- **Cortar** (`opciones.senal`): `interrupt()`, se emite `traductor.cortado()` y el turno devuelve null. Nunca lanza. Si en `PLAZO_DE_CORTE` no llega el `result`, `close()`, y el turno siguiente crea otra consulta con `resume: traductor.sesion`.
- **Si la consulta muere** a mitad: un `error` con el texto tal cual; si habla de iniciar sesión o de autenticación, detrás va «Claude Code no tiene la sesión iniciada: en tu PowerShell, `& "<ruta del binario del SDK>" auth login`.» La siguiente crea otra con `resume`.
- `estado()` es null; `retomar` lanza; `cambiosAlVolver` y `volverA` devuelven `{ motivo: "una sesión de Claude Code no guarda puntos de retorno" }`; `ficha` devuelve `{ raiz, programas: [], aprobados: [], nodeEncerrado: false, deshacer: <ese motivo>, prohibe: [], motor: "claude" }`; `cerrar()` hace `close()`.
- `modeloDeArranque`: si lo guardado es `CLAUDE_CODE` y el SDK no está, devuelve la reserva y el aviso «Claude Code no está instalado aquí: arranco con <reserva>.»

- [ ] **Paso 1: las pruebas, en rojo**, con una consulta de mentira (`pruebas/claude/consulta-de-mentira.ts`: deja meter mensajes, apunta opciones, mensajes mandados, `interrupt`, `setPermissionMode`, `close`, y deja llamar a `canUseTool`).

```ts
// pruebas/claude-motor.test.ts
test("las opciones: entorno sin claves, .env prohibido, sin MCP", () => {
  const o = opcionesDeClaude("C:/x", false, { OPENAI_API_KEY: "k", ANTHROPIC_BASE_URL: "u", PATH: "p" });
  expect(o.env).toMatchObject({ PATH: "p" });
  expect(o.env).not.toHaveProperty("OPENAI_API_KEY");
  expect(o.env).not.toHaveProperty("ANTHROPIC_BASE_URL");
  expect(o.disallowedTools).toContain("Read(./.env)");
  expect(o.mcpServers).toEqual({});
  expect(o.permissionMode).toBe("acceptEdits");
  expect(opcionesDeClaude("C:/x", true, {}).permissionMode).toBe("plan");
});
test("un turno: inicio, lo traducido, y devuelve el texto del result", async () => {
  expect(eventos[0]?.tipo).toBe("inicio");
  expect(devuelto).toBe("hola");
});
test("dos turnos usan la misma consulta", async () => expect(mentira.llamadas).toBe(1));
test("un Bash se pregunta, y el si lo deja correr con su entrada", async () => {
  expect(pedido).toMatchObject({ herramienta: "correr", comando: "npm test", guardable: false });
  expect(respuesta).toEqual({ behavior: "allow", updatedInput: { command: "npm test" } });
});
test("el no lo niega", async () => expect(respuesta.behavior).toBe("deny"));
test("sin nadie a quien preguntar, se niega", async () => expect(respuesta.behavior).toBe("deny"));
test("una herramienta por la que no se sabe preguntar se niega y lo dice una vez", async () => {
  expect(avisos).toHaveLength(1);
});
test("ExitPlanMode se niega sin aviso", async () => expect(avisos).toEqual([]));
test("cortar interrumpe, emite cancelado y devuelve null sin lanzar", async () => {
  expect(mentira.interrumpida).toBe(1);
  expect(eventos.at(-1)?.tipo).toBe("cancelado");
  expect(devuelto).toBeNull();
});
test("si tras cortar no llega el result, cierra, y el turno siguiente retoma con resume", async () => {
  expect(mentira.cerrada).toBe(true);
  expect(mentira.opciones[1]?.resume).toBe("ses-1");
});
test("cambiar a plan entre turnos lo dice con setPermissionMode", async () => expect(mentira.modos).toEqual(["plan"]));
test("si la consulta muere a mitad, error, y la ventana no se queda ocupada", async () => {
  expect(eventos.at(-1)?.tipo).toBe("error");
  expect(devuelto).toBeNull();
});
test("cerrar cierra la consulta", () => expect(mentira.cerrada).toBe(true));
test("lo guardado es Claude Code y no esta instalado: arranca con la reserva y lo dice", () => {
  expect(modeloDeArranque(CLAUDE_CODE, false, "gpt-4o-mini")).toMatchObject({ modelo: "gpt-4o-mini" });
});
test.each(grabaciones)("repetir %s por el motor acaba el turno", async () => expect(eventosRotos(eventos)).toBe(""));
```

- [ ] **Paso 2:** `npm test -- claude-motor`. Esperado: en rojo.
- [ ] **Paso 3: el código.** El plazo del corte, con los relojes de mentira de vitest en su prueba.
- [ ] **Paso 4:** en verde. Tres roturas a propósito, una por vez (lanzar al cortar; contestar que sí sin `permiso`; no pasar `disallowedTools`): cada una en rojo.
- [ ] **Paso 5:** `npm run todo` y commit. `claude: el motor, con la pregunta y el corte de la sesion`.

### Tarea 4: enchufarlo en la app y el servidor

**Antes: la decisión 2 del usuario.**

**Archivos:**
- Modificar: `src/app.ts:160-216`, `src/servidor.ts` (`OpcionesDeServidor`, `/api/modelo` en 654-678)
- Pruebas: `pruebas/selector.test.ts`

**Interfaces:**
- Consume: `ConversacionDeClaude`, `CLAUDE_CODE`, `modeloDeArranque`, `repetir` (Tarea 3).
- Produce, en `OpcionesDeServidor`:

```ts
/** A qué motor pertenece un modelo. Cambiar entre modelos de motores distintos es empezar otra conversación. */
motorDe?: (modelo: string) => string;
```

- `app.ts`:
  - Si el SDK está instalado en `claude-code/` y es la versión que fija su `package.json` (sin cargarlo), `modelos()` añade `CLAUDE_CODE` al final. Si no, la opción no sale.
  - `comprobarModelo(CLAUDE_CODE)` devuelve null: no gasta.
  - `crearSesion` hace `new Sesion(new ConversacionDeClaude(donde, cargar), …)` cuando el modelo es `CLAUDE_CODE`. `cargar` hace el `import()` la primera vez.
  - Con `ESCUADRON_CLAUDE_GRABACION=<archivo>` en el entorno, `cargar` devuelve `repetir(archivo)`: para ver la ventana sin gastar.
  - El modelo de arrancar pasa por `modeloDeArranque`.
- `/api/modelo`: si `motorDe(pedido) !== motorDe(modelo)`, o el motor de ahora no tiene `cambiarModelo`, se pone el modelo, se llama a `empezar()` y se avisa a las ventanas. Si la que se cierra era de Claude y tenía mensajes, la nueva empieza con el `aviso` «La conversación de Claude Code se cerró: aún no se guarda en el lateral. Para seguirla, en una terminal: `claude --resume <id>`.»

- [ ] **Paso 1: las pruebas, en rojo.**

```ts
// pruebas/selector.test.ts
test("cambiar a un modelo de otro motor empieza otra conversacion y no llama a cambiarModelo", async () => {
  expect(saludoNuevo.sesion).toBe(saludoViejo.sesion + 1);
  expect(cambios).toBe(0);
});
test("con un turno en marcha, 409 tambien entre motores", async () => expect(res.status).toBe(409));
test("un modelo de otro motor que no esta en la lista se rechaza", async () => expect(res.status).toBe(400));
test("al cerrar una de Claude con mensajes, la nueva dice como seguirla", async () => {
  expect(avisos[0]).toContain("claude --resume ses-1");
});
```

- [ ] **Paso 2:** `npm test -- selector`. Esperado: en rojo.
- [ ] **Paso 3: el código.**
- [ ] **Paso 4:** en verde, `npm run todo`, commit. `app: una conversacion puede llevarla Claude Code`.

### Tarea 5: verlo en la ventana

**Archivos:** ninguno nuevo. Si algo no se ve bien, se arregla en el traductor o el motor, con su prueba, no en `ventana.ts`.

- [ ] **Paso 1:** `npm run construir`. Cerrar la app si estaba abierta (un servidor arrancado no carga rutas nuevas).
- [ ] **Paso 2: sin gastar.** En PowerShell: `$env:ESCUADRON_CLAUDE_GRABACION='pruebas\claude\grabaciones\editar.jsonl'; node dist/app.js --dir trabajo --sin-ventana`, y abrir la dirección. Elegir `claude-code`, escribir cualquier cosa y mirar: la fila «Creó a.txt», la de «Editó a.txt +1 −1» con su diff, el cierre con lo gastado, la ficha en Configuración y el chip «Sin la caja de escuadron».
- [ ] **Paso 3: lo mismo con `permiso.jsonl`:** sale «Permiso para ejecutar» con la línea y «fuera» en negrita; «No ejecutar» deja la fila como fallo. Recargar con la pregunta abierta: vuelve a salir.
- [ ] **Paso 4: consola limpia** y los tres temas.
- [ ] **Paso 5: de verdad (gasta plan, con el sí del usuario).** Sin la variable de la grabación, en una carpeta de prueba: «lista los archivos y añade un README.md si no existe». Se ve cada fila; se aprueba un comando y se niega otro; se corta uno a mitad («Detenido», y no queda ningún `claude.exe` ni `node.exe` suyo); el cierre dice lo gastado; cambiar a Plan y pedir otra cosa no toca nada; cerrar la app no deja procesos.
- [ ] **Paso 6:** apuntar en `handoff.md` lo visto y lo no visto, con sus marcas. Las reglas nuevas para `CLAUDE.md` se proponen al usuario diciendo cuál sobra (pasa de 400 líneas): no se añaden solas.

---

## Fuera de este plan

Cada uno es su propio plan, después y en este orden, sobre el código ya fusionado:

1. **Guardar y retomar en el lateral** (`getSessionMessages` del SDK por el mismo traductor; un hilo con `motor: "claude"` en `hilos.ts`).
2. **Texto según se escribe** (`includePartialMessages` → `trozo` y `pensando`).
3. **Preguntar por las demás herramientas** y «no volver a preguntar» (con las `suggestions` del SDK, sin motor de reglas propio).
4. **Deshacer** con los puntos de retorno de escuadron.
5. **Delegar** (el Modo B del plan original): una herramienta `delegar` en `src/herramientas.ts` que lanza una consulta de un solo encargo con `dontAsk`, una lista como `PERMITIDAS`/`PROHIBIDAS` del piloto, tope de gasto y el freno por uso del plan. El motor de escuadron ya es el orquestador.
6. **La terminal** (`cli.ts`) como cara de una sesión de Claude.

## Lo que no está comprobado al escribir esto

- Todo lo de la tabla de supuestos.
- Que `disallowedTools` acepte reglas con ruta (`Read(./.env)`): lo decide S7.
- Los campos exactos de `rate_limit_event` y de `structuredPatch` en la 0.3.326: se leyeron de la documentación por un resumen, no del `sdk.d.ts`.
- El tiempo que añade a la CI bajar 371 MB.
