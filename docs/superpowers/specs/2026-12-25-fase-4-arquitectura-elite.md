# Fase 4 — Arquitectura de Agente de Élite (`escuadron-v2`)

> **Fecha:** 25-12-2026  
> **Base analizada:** `master` en `9b91644` (Fases 1, 2 y 3 completas; 61 suites, 1.776 pruebas en verde).  
> **Prerrequisito recomendado:** ejecutar antes los 5 arreglos tácticos de [2026-12-25-plan-prioridad-alta.md](../plans/2026-12-25-plan-prioridad-alta.md).  
> **Principio rector:** evolucionar `escuadron-v2` de «muy buen agente con bucle monolítico» a una **arquitectura de agente de primer nivel (nivel Claude Code / Codex / OpenCode)** conservando sus garantías diferenciales: **0 dependencias de producción nuevas** (mantener solo `openai`, `typescript`, `zod`), seguridad estricta (`escuadron.json` solo restringe, sin `bash -c`, sin confiar en archivos de un repo bajado), `ver_codigo` limpio sobre este repo (`strict: false`), paridad vivo/reabierto (`historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos`) y medición A/B real con `medir.js`.

---

## 1. Diagnóstico estructural: por qué Fases 1–3 no bastan todavía

Hoy `escuadron-v2` tiene piezas muy sólidas (caja + shell sin `bash -c`, diagnósticos de compilador tras editar, puntos de retorno git, micro-compactación por épocas, `explorar`, `leer_url` con SSRF/caché, `memoria` por proyecto). Sin embargo, al auditar el código real aparecen **7 techos arquitectónicos** que limitan su calidad, velocidad y mantenibilidad:

| # | Cuello de botella actual (evidencia en el repo) | Impacto en el agente |
|---|---|---|
| 1 | **`src/bucle.ts` mide 3.180 líneas** (`src/caja.ts` 1.672, `src/ejecutor.ts` 1.520). Un único archivo mezcla kernel del bucle, construcción de prompts, permisos, frenos de cierre, compactación, estancamiento y despacho de herramientas. | Cada nueva capacidad aumenta acoplamiento y riesgo de regresiones en paridad vivo/reabierto. |
| 2 | **Prefijo KV-Cache inestable (`src/bucle.ts:1491-1532`):** `sistemaDelTurno()` sobrescribe `mensajes[0]` al cambiar `soloPlan`, al aprobar carpetas externas (`carpetasPermitidas`), al cambiar `maxPasos` o al actualizar `memoriaProyecto`. | Rompe el KV-cache del proveedor en mitad de una sesión (`40–71 %` medido vs `85–95 %` alcanzable), multiplicando latencia y tokens facturados. |
| 3 | **Lectura por líneas en vez de lectura por símbolo (`src/caja.ts`, `src/lectura.ts`):** `ver_codigo(definicion)` ya calcula archivo + `desde-hasta`, pero el modelo igual gasta 2–3 pasos (`buscar` → `esquema` → `leer_archivo(desde, hasta)`). | Pasos extra y sobre-lectura de contexto en archivos >300 líneas. |
| 4 | **Analizadores fríos y serializados por el viejo límite de 4 GB:** `src/bucle.ts:1564` cierra TS y Python al acabar *cada* turno, y `src/vision/vision.ts:98` serializa lenguajes en una sola cola. Además, fuera de TS/JS/Python solo hay regex (`DEF_LLAVES`). | Latencia innecesaria entre turnos y ceguera semántica en Go, Rust, C++, Java, C#. |
| 5 | **Edición frágil ante 1 espacio de sangría (`src/edicion.ts`):** coincidencia solo literal exacta. Fallar por indentación o espacios al final de línea quema un paso completo (y en modelos razonadores cuesta 15–60 s). | Desperdicio de pasos y mayor tasa de reintentos en refactors grandes como `firma`. |
| 6 | **Un solo rol de subagente (`explorar`):** no existe verificación independiente con contexto limpio antes de cerrar cambios grandes, ni delegación paralela de implementación en worktrees aislados. | El mismo modelo que escribió el bug revisa su propio trabajo con sesgo de confirmación. |
| 7 | **Banco de evaluación saturado + herramientas hardcodeadas:** `banco/tareas.mjs` tiene 6 tareas pequeñas locales (0 usos de `explorar`/`memoria`/`leer_url` en `lectura`); no hay carga bajo demanda de skills ni extensión MCP del usuario. | No se puede medir si una mejora arquitectónica realmente ayuda en proyectos complejos. |

---

## 2. Arquitectura objetivo (Vista de alto nivel)

```
┌───────────────────────────────────────────────────────────────────────────┐
│                    Caras (CLI / Ventana Web / Electron)                   │
│                         ↑ EventoDeSesion ↓ Sesion                         │
└───────────────────────────────────┬───────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼───────────────────────────────────────┐
│                Kernel del Motor (`src/bucle/` — ~450 líneas)              │
│   Ciclo puro: construirVista → pedir(prefijo inmutable) → despachar       │
│                                                                           │
│   ┌─────────────────┐ ┌──────────────────┐ ┌───────────────────────────┐  │
│   │ Middleware de   │ │ Middleware de    │ │ Middleware de             │  │
│   │ Contexto & KV   │ │ Seguridad & Plan │ │ Verificación & Revisión   │  │
│   │ (compactar,     │ │ (soloPlan, deny, │ │ (frenos, git, verificar,  │  │
│   │  prefijo fijo)  │ │  permisos, punto)│ │  subagente revisor)       │  │
│   └─────────────────┘ └──────────────────┘ └───────────────────────────┘  │
└──────────────┬────────────────────────────────────────┬───────────────────┘
               │                                        │
┌──────────────▼────────────────────┐    ┌──────────────▼───────────────────┐
│   Capacidades de Código           │    │   Orquestación de Subagentes     │
│ • leer_archivo(simbolo) [1 paso]  │    │ • explorar (solo lectura)        │
│ • edicion.ts (exacto + único Δ)   │    │ • revisor (ojos frescos, diff)   │
│ • Vision (TS + Py + LSP stdio)    │    │ • implementador (worktree git)   │
│ • Skills locales + MCP usuario    │    │   (reutiliza src/piloto/git.ts)  │
└───────────────────────────────────┘    └──────────────────────────────────┘
```

---

## 3. Los 7 Pilares de Fase 4 (Diseño detallado)

### Pilar 1 — Prefijo 100 % inmutable para maximizar KV-Cache (Objetivo: 85–95 %)

**Por qué va primero:** es el cambio con mayor relación impacto/riesgo. Un mismo modelo con 90 % de caché frente a 50 % es significativamente más rápido y barato en cada paso, sin cambiar nada de su razonamiento.

#### Diseño técnico
1. **Congelar `mensajes[0]` (system prompt) tras inicializar la conversación:**
   - En `mensajes[0]` SOLO entra lo que **nunca cambia** durante la sesión:
     - `sistemaBase()` (reglas invariantes del agente),
     - identidad fija (`escuadron`),
     - reglas estáticas del proyecto (`CLAUDE.md` / `this.notas`),
     - mapa inicial del proyecto (`this.mapa`),
     - oficio del modelo (`this.oficio`),
     - snapshot inicial de memoria del proyecto (`this.memoriaProyecto` cargada al abrir la sesión).
2. **Sacar TODO lo mutable de `mensajes[0]` hacia el borde del turno actual (mensaje de usuario o bloque dinámico efímero al final del historial):**
   - Estado de modo (`Auto` / `Plan`),
   - presupuesto de pasos del turno (`maxPasos`),
   - carpetas externas recién aprobadas (`this.caja.carpetasPermitidas`),
   - cambios de memoria guardados durante la misma conversación (delta corto en el siguiente turno en vez de reescribir el bloque del sistema),
   - modelo activo si cambia entre turnos (ya se inyecta con `notaDeCambioDeModelo`, así que quitar `this.modelo` de `mensajes[0]` o mover la línea de modelo activo a la nota de apertura mantiene el prefijo 100 % estable salvo al cambiar de modelo).
3. **Estabilidad del esquema de herramientas (`esquemaParaElModelo`):**
   - El arreglo `tools` enviado a la API debe mantener el **mismo orden y definiciones byte a byte** en toda la conversación (las herramientas de modo Plan ya se rechazan en código; no se quitan/añaden del arreglo `tools`, lo que ya protege la caché).
4. **Cuidados de paridad y compatibilidad:**
   - Todo bloque efímero o nota inyectada en el turno sigue pasando por `src/marcas.ts` (`delBucle` / `loEscribioElBucle`) para que `repasar` en `src/sesion.ts` lo oculte al reabrir el hilo y `historialRoto()` siga en verde.
   - Toggle A/B: `ESCUADRON_PREFIJO_DINAMICO=1` (opcional durante medición) para medir la ganancia real de `%cache` en `medir.js`.

---

### Pilar 2 — Lectura directa por símbolo (`leer_archivo` con `simbolo`) y analizadores tibios

**Por qué:** hoy el agente ya tiene AST real de TypeScript/JavaScript y Python en `src/vision/`, pero el modelo sigue obligado a hacer `ver_codigo(definicion)` (o `buscar` + `esquema`) y luego un segundo paso de `leer_archivo(desde, hasta)` para poder editar.

#### Diseño técnico
1. **Nuevo parámetro opcional `simbolo?: string` en `leer_archivo` (`src/herramientas.ts`, `src/caja.ts`):**
   - Ejemplos:
     - `leer_archivo({ ruta: "src/bucle.ts", simbolo: "Conversacion.turno" })`
     - `leer_archivo({ ruta: "src/modelo.ts", simbolo: "silencioPara" })`
     - `leer_archivo({ simbolo: "formatearPrecio" })` (si `ruta` se omite y el símbolo es **único** en el proyecto; si es ambiguo, **se rechaza listando las rutas y firmas exactas**, fiel a `CLAUDE.md:411`).
   - **Resolución:** reutiliza `Vision.resolverDeclaracion(simbolo, ruta)` (nuevo método puro de datos en `src/vision/vision.ts` que devuelve `{ ruta, desde, hasta, cabecera } | Ambiguo | NoEncontrado`, compartiendo el 100 % del código con `ver_codigo(que: "definicion")`).
   - **Lectura y registro en `Caja.leidos`:**
     - Lee `desde - 2` a `hasta + 2` (2 líneas de contexto útil arriba/abajo, acotado por los tres ejes de `lectura.ts`).
     - **SÍ apunta el tramo en `this.leidos`** (salvo `sinApuntar: true` en subagentes o archivos secretos): el modelo puede llamar a `editar_archivo` en el paso inmediatamente siguiente sin releer.
     - Devuelve `datos.lectura = { desde, hasta, total }` igual que una lectura por rango.
   - Si el lenguaje no está soportado por `Vision` (ej. `.go`, `.rs`, `.md` sin LSP), cae a buscar el encabezado en `lectura.esquema()` o indica usar `buscar` + `desde`/`hasta`.
2. **Mantener `Vision` tibia entre turnos (sin matar en `finally`):**
   - Hoy `src/bucle.ts:1564` llama `this.caja.cerrarVision()` al final de **cada turno** por la antigua restricción de 4 GB de RAM.
   - Ahora que Fase 3 eliminó esa restricción artificial (`CLAUDE.md:19-20`), tanto `VisionTs` como `VisionPython` ya tienen su propio temporizador de inactividad (`reposoMs = 60_000` ms) y cierre al destruir la conversación/sesión.
   - Dejar que vivan entre turnos consecutivos (cerrándose automáticamente tras 60–120 s de reposo o al cerrar la sesión) elimina el coste de re-parsear el proyecto en cada mensaje de chat.
   - **Paralelismo entre lenguajes en `src/vision/vision.ts`:** sustituir la cola única global (`this.cola`) por **una cola por lenguaje** (`Map<Lenguaje, Promise<unknown>>`), permitiendo analizar TS y Python en paralelo sin race conditions internas dentro de cada worker.

---

### Pilar 3 — Desacoplar `src/bucle.ts` en Kernel + Políticas enchufables

**Por qué:** `src/bucle.ts` alcanzó 3.180 líneas. Antes de añadir subagentes nuevos, verificación avanzada o MCP, dividirlo en módulos cohesivos con fronteras limpias multiplica la velocidad de desarrollo y hace cada regla unitariamente testeable.

#### Mapa de descomposición (preservando 100 % de la API pública de `src/bucle.ts`)

```
src/bucle.ts                   (~200 líneas: fachada pública que re-exporta Conversacion, SISTEMA, helpers y tipos)
src/bucle/
  kernel.ts                    (~450 líneas: ciclo pedir → despachar → responder, AbortSignal, contabilización)
  sistema.ts                   (~220 líneas: SISTEMA estático, contexto efímero del turno, notas de cambio)
  despacho.ts                  (~380 líneas: ejecución de tandas, paralelismo soloLee, subagentes, enmarcado)
  politicas.ts                 (~250 líneas: cadena pre-ejecución: soloPlan → deny → permiso → punto de retorno)
  cierre.ts                    (~350 líneas: verificaAlgo, clasificarVerificacion, frenos de terminar, avisos de cierre)
  contexto.ts                  (~300 líneas: integración compactar.ts + recuperación 400 + poda entre turnos)
```

#### Contrato interno limpio (`PoliticaDeBucle`)
```ts
export interface PoliticaDeBucle {
  nombre: string;
  antesDePedir?(estado: EstadoDeTurno): Promise<void> | void;
  antesDeHerramienta?(llamada: LlamadaPreparada, estado: EstadoDeTurno): Promise<Resultado | null>;
  despuesDeHerramienta?(llamada: LlamadaPreparada, resultado: Resultado, estado: EstadoDeTurno): Promise<void> | void;
  antesDeCerrar?(intento: IntentoDeCierre, estado: EstadoDeTurno): Promise<string | null>;
}
```
- **Regla de migración segura:** refactorización 100 % estructural por etapas pequeñas, **sin cambiar comportamiento** en el commit del refactor, validada con las 1.776 pruebas existentes intactas (cero re-escritura de tests).

---

### Pilar 4 — Edición resiliente y determinista (`src/edicion.ts`)

**Por qué:** el principio de `escuadron-v2` («jamás por número de línea, jamás adivinar si es ambiguo») es excelente y **no se debe relajar**. Pero hoy un fallo por 2 espacios de sangría o un espacio invisible al final de una línea quema un paso completo del modelo.

#### Escalera de coincidencia en 3 niveles (estrictamente determinista y única)
En `aplicar()` (`src/edicion.ts`), sin cambiar la firma plana de `editar_archivo` (evitando el bug medido el 12-11 donde los modelos rompían arreglos JSON anidados):

1. **Nivel 1 — Exacto literal (actual):** `texto.indexOf(viejo)`. Si hay 1 coincidencia (o `todas: true`), se aplica tal cual. Si hay `>= 2` y `!todas`, se **rechaza** inmediatamente (nunca baja de nivel si ya hubo ambigüedad exacta).
2. **Nivel 2 — Sin espacios sobrantes al final de línea (`trimEnd`)** *(solo si Nivel 1 dio 0 coincidencias)*:
   - Compara ventana de líneas de igual longitud normalizando `linea.trimEnd()`.
   - Solo se aplica si existe **EXACTAMENTE 1** coincidencia en todo el archivo.
3. **Nivel 3 — Desplazamiento uniforme de sangría** *(solo si Niveles 1 y 2 dieron 0 coincidencias y `viejo` tiene ≥ 2 líneas no vacías)*:
   - Calcula la sangría mínima de `viejo` y busca una ventana de líneas en el archivo donde cada línea no vacía coincida con el **mismo prefijo constante `Δ`** (ej. el archivo tiene `+2 espacios` o `+\t` respecto a `viejo`).
   - Solo se aplica si existe **EXACTAMENTE 1** coincidencia en todo el archivo.
   - Re-indenta `nuevo` aplicando exactamente el mismo desplazamiento `Δ` en cada línea no vacía.
4. **Transparencia total:**
   - Si aplicó Nivel 2 o Nivel 3, devuelve un campo `ajuste?: string` en el resultado (ej. `" (ajustando sangria uniforme +2 espacios)"`) y sigue mostrando `zona` real del archivo para que el modelo vea la indentación verdadera en pasos siguientes.
   - Si hay 0 o `>= 2` coincidencias, lanza `EdicionImposible` con la misma pista cercana de hoy.
   - Toggle A/B: `ESCUADRON_EDICION_ESTRICTA=1` (solo Nivel 1) para medir reducción de fallos de edición en `medir.js`.

---

### Pilar 5 — Orquestación multi-rol de subagentes (`revisor` + `implementador`)

Generalizar el motor de mini-bucle que ya funciona en `src/subagente.ts` hacia un **ejecutor de roles de subagente** (`src/subagentes/`), manteniendo todas las garantías (presupuesto acotado, `AbortSignal`, suma de tokens al `Contador` padre, respeto a `escuadron.json` `deny`, sin recursión):

#### Rol A: `explorar` (ya existe en Fase 3 — pulido en prioridad alta)
- Solo lectura, contexto descartable, devuelve mapa denso de hallazgos.
- Mejora UX opcional: evento ligero `progreso` para la barra de espera (`Explorando · paso 3/8 (4 archivos)`).

#### Rol B: `revisor` — Auditor independiente con ojos frescos *(prioridad alta dentro de Fase 4)*
- **Problema que resuelve:** cuando el agente principal lleva 12 pasos editando 5 archivos, sufre *tunnel vision* y sesgo de confirmación al llamar a `terminar`.
- **Cuándo actúa:**
  - Disponible como herramienta explícita `revisar_cambios` (`soloLee: true`) **y/o** invocable automáticamente como política `antesDeCerrar` cuando el diff supera un umbral (ej. `>= 3` archivos de código tocados o `>= 80` líneas modificadas, configurable / desactivable con `ESCUADRON_SIN_REVISOR=1`).
- **Qué recibe (contexto 100 % limpio, SIN el historial ni razonamiento del padre):**
  1. Encargo original del usuario (verbatim).
  2. `git diff` (o diffs de `this.cambioDe`) acotado en los 3 ejes.
  3. Lista de errores actuales de `ver_codigo(errores)` sobre los archivos tocados y sus dependientes.
  4. Resumen de qué comandos de verificación pasaron y con qué código.
- **Herramientas del `revisor`:** solo lectura (`leer_archivo`, `buscar`, `ver_codigo`), máx. 4 pasos.
- **Salida estructurada (validada con `zod`):**
  ```ts
  {
    veredicto: "aprobado" | "con_hallazgos",
    bloqueantes: Array<{ ruta: string; linea?: number; problema: string; sugerencia: string }>,
    advertencias: string[],
  }
  ```
- Si devuelve `bloqueantes.length > 0`, el freno de cierre rebota **una vez** con esos hallazgos concretos para que el agente principal los corrija antes de cerrar.

#### Rol C: `implementador` aislado en worktree *(fase avanzada, tras consolidar `revisor`)*
- Reutiliza `crearCopia` / `quitarCopia` / `excluirDeLasCopias` ya probados en `src/piloto/git.ts` (worktree temporal + unión segura de `node_modules` excluida en `.git/info/exclude`).
- Permite que el agente principal delegue sub-tareas ortogonales (ej. "implementa módulo A y sus tests" + "implementa módulo B y sus tests") en paralelo, verifique cada worktree por separado y aplique el diff limpio al árbol principal — con **cero riesgo** de dejar cambios a medio hacer si un subagente falla o se corta con Ctrl+C.

---

### Pilar 6 — Visión multi-lenguaje vía cliente LSP ligero sin dependencias (`src/vision/lsp.ts`)

**Por qué:** `src/vision/lenguaje.ts` ya define la interfaz limpia `Lenguaje` (`declaraciones`, `usos`, `errores`, `cerrar`). Hoy solo hay dos implementaciones (`VisionTs`, `VisionPython`).

#### Diseño técnico
1. **Cliente JSON-RPC 2.0 sobre `stdio` en Node puro (~350 líneas, 0 dependencias):**
   - Framming estándar `Content-Length: N\r\n\r\n<json>`.
   - Mensajes mínimos necesarios para implementar `Lenguaje`:
     - `initialize` / `initialized` / `shutdown` / `exit`,
     - `textDocument/didOpen`, `textDocument/didChange`, `textDocument/didClose`,
     - `textDocument/documentSymbol` → `declaraciones()` y `leer_archivo(esquema: true)` / `leer_archivo(simbolo)`,
     - `textDocument/definition` + `textDocument/references` → `usos()`,
     - `textDocument/publishDiagnostics` (o `textDocument/diagnostic`) → `errores()` y diagnósticos automáticos post-edición (`conErroresNuevos`).
2. **Detección oportunista y segura de servidores del sistema (nunca del repo bajado):**
   - Tabla de servidores conocidos buscados **solo en PATH del sistema** vía `resolverEjecutable` (igual que `buscarPython`):
     - Go: `gopls` (`.go`)
     - Rust: `rust-analyzer` (`.rs`)
     - C/C++: `clangd` (`.c`, `.h`, `.cpp`, `.hpp`)
     - C#: `csharp-ls` / `omnisharp` (`.cs`)
   - Si el servidor no está instalado en la máquina, degrada limpiamente al comportamiento actual (`buscar` + `esquema` regex) sin errores.
   - Aislamiento: `entornoSinClaves()`, plazo por petición (`PLAZO_MS`), cierre por inactividad (`reposoMs`) y `SIGKILL` al cortar con `AbortSignal`.
   - Toggle: `ESCUADRON_SIN_LSP=1`.

---

### Pilar 7 — Extensibilidad segura (Skills bajo demanda + MCP del usuario) y Banco v2

#### A. Skills bajo demanda (sin inflar el prompt base ni romper KV-cache)
- **Ubicación (confianza diferenciada):**
  - Skills del usuario: `%LOCALAPPDATA%\escuadron\skills\<nombre>\SKILL.md` (o `$XDG_DATA_HOME/escuadron/skills/`). Confianza plena (como `/fallo` en `src/comandos.ts`).
  - Skills del proyecto (`.escuadron/skills/`): tratadas como **datos del proyecto** (pasan por `avisoSiDaOrdenes` y **nunca** amplían permisos ni saltan `deny`).
- **Carga en 2 niveles:**
  - Al iniciar sesión se inyecta solo un índice compacto (1 línea por skill: `nombre — descripción corta`) en `mensajes[0]` (estático → cacheable).
  - Nueva herramienta ligera `leer_skill({ nombre })` (`soloLee: true`, nombre validado contra lista blanca) carga las instrucciones completas **solo cuando el encargo lo requiere**.

#### B. Cliente MCP del usuario (`src/mcp.ts`)
- **Regla de seguridad no negociable (`CLAUDE.md:175-186`):** la configuración vive **exclusivamente** en `%LOCALAPPDATA%\escuadron\mcp.json` (propiedad de la persona, **jamás** leída de un repo bajado).
- Transporte `stdio` (reutilizando el framing JSON-RPC del Pilar 6) + Streamable HTTP con validación SSRF de `src/web.ts`.
- **Protección del KV-cache y del presupuesto de contexto:**
  - Las herramientas MCP se exponen con **carga diferida (`buscar_herramientas` / `usar_mcp`)** si superan un umbral (ej. >8 tools MCP), evitando inyectar 50 esquemas JSON en cada petición al modelo.
  - Toda invocación MCP marcada como no-`soloLee` (o sin anotación `readOnlyHint: true`) pasa por la misma puerta de permiso del usuario (`Sesion`) y `soloPlan` la bloquea.
  - Toda salida MCP se acota en los 3 ejes y pasa por `avisoSiDaOrdenes`.

#### C. Banco de evaluación v2 (`banco/tareas.mjs`)
Un agente no mejora más allá de lo que mide su banco. Añadir **5 tareas reales** con jueces deterministas (verificados en `pruebas/tareas.test.ts` aprobando solución buena y suspendiendo malas típicas):

| Nueva tarea | Qué mide realmente | Toggle A/B asociado |
|---|---|---|
| `explorar-subsis` | Bug distribuido en 14 archivos (~4.500 líneas) con pista indirecta | `ESCUADRON_SIN_EXPLORAR=1` |
| `python-ast` | Refactor de firma + alias (`from pkg import fn as f`) + `@dataclass` en 6 archivos `.py` | `ESCUADRON_SIN_VISION=1` |
| `ts-cruzado` | Cambio de tipo/interfaz en `tipos.ts` que rompe 4 consumidores en carpetas distintas | `ESCUADRON_SIN_AVISO=1`, `ESCUADRON_SIN_REVISOR=1` |
| `edicion-sangria` | Ediciones en archivo con indentación anidada + verificación lógica obligatoria | `ESCUADRON_EDICION_ESTRICTA=1` |
| `cache-multiturno` | 3 turnos seguidos (Plan → Auto → ampliación) midiendo `%cache` y consistencia | `ESCUADRON_PREFIJO_DINAMICO=1` |

---

## 4. Hoja de ruta recomendada (secuencia por retorno de inversión)

No implementar todo de golpe. Cada oleada se valida con `npm run todo` y se mide A/B en `medir.js` (cuando el usuario apruebe gasto de API) antes de pasar a la siguiente:

### Oleada 1 — Máximo retorno, mínimo riesgo *(hacer justo después del plan de prioridad alta)*
1. **Pilar 1 (Prefijo 100 % inmutable para KV-Cache)** → sube `%cache` hacia 85–95 %, acelera y abarata todo el resto.
2. **Pilar 2 (`leer_archivo` con `simbolo` + `Vision` tibia y paralela por lenguaje)** → reduce pasos y tokens en archivos grandes usando código que ya existe en `src/vision/`.
3. **Pilar 7C (Banco v2: primeras 3 tareas — `explorar-subsis`, `python-ast`, `ts-cruzado`)** → establece la línea base real antes de tocar el kernel.

### Oleada 2 — Calidad de ingeniería y tasa de acierto en tareas complejas
4. **Pilar 3 (Desacoplar `src/bucle.ts` en `src/bucle/*`)** → refactorización estructural con 0 cambios de comportamiento y todas las pruebas verdes.
5. **Pilar 4 (`edicion.ts` con escalera determinista única de sangría/espacios)**.
6. **Pilar 5B (Subagente `revisor` independiente con ojos frescos)**.

### Oleada 3 — Escala de plataforma y multi-lenguaje
7. **Pilar 6 (Cliente LSP stdio sin dependencias para Go/Rust/C++)**.
8. **Pilar 7A–B (Skills bajo demanda + cliente MCP del usuario)**.
9. **Pilar 5C (Subagente `implementador` en worktree paralelo)**.

---

## 5. Invariantes de verificación para cualquier PR de Fase 4

Ningún pilar de Fase 4 se considera terminado sin cumplir las 6 puertas:

1. **Dependencias:** `package.json` mantiene exactamente 3 dependencias de producción (`openai`, `typescript`, `zod`).
2. **Pruebas y tipos:** `npm run todo && npm run construir` en verde (Windows y Linux), con pruebas nuevas vistas en rojo antes de la implementación.
3. **Visión limpia:** `ver_codigo(que: "errores")` sobre todo `src/` devuelve 0 errores bajo `strict: false`.
4. **Paridad y contratos intactos:** `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos` y pruebas de reabrir hilos (`pruebas/sesion.test.ts`, `pruebas/hilos.test.ts`) en verde.
5. **Seguridad intacta:** ningún archivo del repositorio objetivo puede conceder permisos, habilitar comandos, registrar servidores MCP ni inyectar instrucciones sin marco `avisoSiDaOrdenes`.
6. **Medición A/B con `N >= 5`:** toda afirmación de mejora en acierto, pasos, tokens o `%cache` se demuestra con `medir.js` (mismo modelo/proveedor, medianas) antes de fijarla como arquitectura permanente.
