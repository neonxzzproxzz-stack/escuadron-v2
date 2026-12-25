# Fase 4 — Arquitectura de Agente de Élite v2 (`escuadron-v2`)

> **Fecha:** 25-12-2026 (revisión v2 tras auditoría sobre el código real)  
> **Base analizada:** `master` en `34f2e12` (Fases 1, 2, 3 y Plan de Prioridad Alta 100 % completos; 62 suites, 1.800 pruebas en verde, validación en vivo 4/4).  
> **Principio rector:** llevar `escuadron-v2` al nivel de arquitectura de los mejores agentes de código (Claude Code / Codex / OpenCode) **sin sobreingenierizar**, preservando sus 5 garantías no negociables:
> 1. **0 dependencias de producción nuevas** (`openai`, `typescript`, `zod`).
> 2. **Seguridad estricta en código:** ningún repo bajado puede ampliar permisos, inyectar instrucciones sin marco ni ejecutar código al solo leer (`escuadron.json` solo restringe, sin `bash -c`, sin `build.rs`/MSBuild silenciosos).
> 3. **Paridad vivo / reabierto / compactado:** `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos` y `repasar` siempre en verde.
> 4. **`ver_codigo` limpio sobre este repo** (`strict: false`) y **0 fugas de procesos** en Windows y Linux.
> 5. **Decisiones medidas, no supuestas:** cada mejora que cambia comportamiento o coste se valida A/B con `medir.js` (`N >= 5`).

---

## 1. Diagnóstico estructural real (evidencia en `34f2e12`)

Al auditar el código línea por línea, los cuellos de botella reales de `escuadron-v2` —y lo que la v1 de este documento había mal diagnosticado u omitido— son **8**:

| # | Cuello de botella real (archivo y línea) | Impacto medido / real |
|---|---|---|
| 1 | **Invalidación silenciosa del KV-Cache entre turnos (`src/bucle.ts:1735`, `1621`, `1992`, `2812`, `2831`):** `this.mapa` se recalcula en **cada turno** con `git status` + árbol de archivos dentro de `mensajes[0]`; además `reglas.verificar` cambia con `soloPlan` y guardar `memoria` invalida `this.memoriaProyecto`. *(Nota: en tareas de 1 solo turno `mensajes[0]` ya era fijo; el desplome real al `42 %` ocurre en multi-turno como `turnos` y el chat de escritorio.)* | Destruye el KV-cache al empezar el turno 2, 3, 4… cada vez que se edita un archivo o se cambia de modo. |
| 2 | **Contradicción viva en el prompt del turno (`src/bucle.ts:1604-1605`):** `sistemaDelTurno` sigue diciendo *"MENOS `plan`: mantener el plan al dia es gratis"*, contradiciendo `SISTEMA` (`307`) y `HERRAMIENTAS.plan` (`327`). | Riesgo de volver a provocar llamadas `plan` sueltas que queman tiempo y tokens. |
| 3 | **Doble chequeo de compilador y ruido transitorio en lotes de edición (`src/herramientas.ts:150-214`, `src/bucle.ts:3115`):** en una tanda con 5 `editar_archivo` en paralelo sobre el mismo archivo (como `firma`), `conErroresNuevos` corre `2 × 5 = 10` chequeos completos de TS y reporta errores temporales de la edición #1 que la #3 ya arregla en esa misma tanda. | Latencia multiplicada y contexto contaminado con falsos errores intermedios. |
| 4 | **`Vision` fría entre turnos (`src/bucle.ts:1671`) y lectura por símbolo en 2 pasos (`src/caja.ts`, `src/vision/vision.ts`):** `cerrarVision()` mata TS/Python al terminar cada turno por el viejo límite de 4 GB; y leer una función concreta exige `ver_codigo(definicion)` + `leer_archivo(desde, hasta)`. | Cold start de ~3,9 s en cada turno y 1 paso extra por símbolo buscado. |
| 5 | **Sin detección de lecturas obsoletas (`stale read`) en `Caja.leidos` (`src/caja.ts:316, 972`):** `editarArchivo` solo mira `leidos.has(destino)`, no si un comando `correr`, un formateador o la persona modificó el archivo en disco después de leerlo. | Ediciones contra contenido viejo o sobreescrituras silenciosas. |
| 6 | **Monolito `src/bucle.ts` (3.292 líneas) con lógica de cierre duplicada (`2418-2433` y `2687-2707`):** kernel, prompts, permisos, cierres y compactación viven juntos; además `explorar` (`src/subagente.ts`) no recorta resultados viejos (se midió una corrida de `390.463` tokens) y `estancamiento.ts:113` resetea fallos ante cualquier mutación (no corta bucles `editar → mismo error → editar → mismo error`). | Alto acoplamiento, explosiones de contexto en `explorar` y bucles con parches repetidos. |
| 7 | **Cierre sin freno determinista de tipos/sintaxis:** `conErroresNuevos` solo corre tras cada edición individual; si el modelo edita A (rompiendo B), edita C, pasa un test parcial y cierra, no hay ningún chequeo final de `ver_codigo(errores)` sobre tocados + dependientes. | Regresiones de tipos/sintaxis que se cuelan al cerrar pudiendo evitarse con 0 tokens. |
| 8 | **Banco saturado en 1 turno JS/TS (`banco/tareas.mjs`):** 6 tareas cortas donde `explorar`, Python AST, errores TS entre archivos y caché multi-turno Plan→Auto no se miden. | Sin banco v2 no se puede demostrar empíricamente ninguna mejora de Fase 4. |

---

## 2. Disciplina anti-sobreingeniería: qué entra vs. qué se simplifica o poda

Para que la arquitectura sea **lo mejor de lo mejor** y no un sistema pesado lleno de capas frágiles:

| Pieza (propuesta v1) | Decisión en v2 | Por qué (evidencia técnica) |
|---|---|---|
| **Pilar 1: Prefijo inmutable KV-Cache** | **ENTRA (corregido)** | Incluye los verdaderos culpables (`this.mapa`, `reglas.verificar`, `memoriaProyecto`, `bucle.ts:1605`) + anclaje en `compactar.ts` para no perder `soloPlan`/`maxPasos` al compactar. |
| **Pilar 2: `leer_archivo(simbolo)` + `Vision` tibia** | **ENTRA (blindado)** | `ruta` sigue obligatoria (evita bypass de `escuadron.json` `deny` y protege `pistaDe`/`rutasEnCola`); `Caja.leerSimbolo` async aparte (no rompe ~40 pruebas síncronas); ciclo de vida cerrado con `unref()` en Python + cierre en `Conversacion.cerrar`/`app.ts`/`cli.ts`/`medir.js` + **batching de `conErroresNuevos` por tanda** + **stale-read en `Caja.leidos`**. |
| **Pilar 3: `PoliticaDeBucle` (middleware chain)** | **SIMPLIFICADO** | **Sin framework de middlewares.** El pipeline de seguridad tiene orden estricto y estado cruzado (`estaVez`, `fueraPreguntado`, `aprobados`, `tomarCambio`, `AbortSignal`). Se divide `src/bucle.ts` en **4 módulos funcionales explícitos** (`sistema`, `cierre`, `puertas`, `contexto`) manteniendo el orden de seguridad 100 % legible. |
| **Pilar 4: `edicion.ts` 3 niveles** | **ENTRA (acotado)** | Nivel 2 (`trimEnd` preservando sangría inicial, sin `.md` ni `todas`) + Nivel 3 (`Δ` uniforme) **solo con guardias estrictos** (mismo prefijo en todas las líneas, sin multilínea ni sangría negativa en `nuevo`, sin romper indentación relativa en Python/YAML, nunca con `todas: true`). |
| **Pilar 5B: Subagente `revisor`** | **REDISEÑADO en 2 capas** | **Capa A (siempre, 0 tokens, <1 s):** freno determinista de `ver_codigo(errores)` al cerrar. **Capa B (opt-in / A/B):** `revisor` LLM con diff neto desde `Puntos`, herramienta `emitir_veredicto` (no `response_format`), `avisoSiDaOrdenes` y chequeo previo de presupuesto (`maxPasos - paso >= 3`). |
| **Pilar 5C: `implementador` en worktrees** | **PODADO → Fase 5** | `git worktree add` parte de `HEAD` (ignora cambios sin commit del usuario), introduce conflictos de merge, choca con `Sesion.esperaRespuesta` (permiso único) y bloquea `worktree remove` en Windows. Complejidad 3x para <5 % de casos. |
| **Pilar 6: Cliente LSP oportunista** | **PODADO → Fase 5 (opt-in)** | **Riesgo de seguridad:** `rust-analyzer` (`build.rs`/proc-macros) y `csharp-ls` (MSBuild) ejecutan código del repo bajado al abrirlo; además LSP real (push diagnostics, `$/progress`, server→client requests, `clangd` sin `compile_commands.json`, URIs Windows) son >1.200 líneas frágiles. **Reemplazo en Fase 4:** mejorar `esquema()` en `src/lectura.ts` (~40 líneas puras) para Go/Rust/Java/C#/C++. |
| **Pilar 7A: Skills bajo demanda** | **SIMPLIFICADO** | **Solo skills del usuario** (`%LOCALAPPDATA%\escuadron\skills\`, misma confianza que `src/comandos.ts`). Sin `.escuadron/skills/` del repo (evita superficie de inyección y shadowing cuando ya existe `CLAUDE.md`/`AGENTS.md`). |
| **Pilar 7B: Cliente MCP completo** | **PODADO → Fase 5** | SSRF de `src/web.ts` bloquea `localhost` (donde corren los MCP locales), falta gestión de auth headers y con 0 deps serían ~2.000 líneas tocando `Sesion`/`filas.ts`/`hilos.ts`. Cuando entre en Fase 5: `stdio`-only + herramienta única `usar_mcp` para proteger KV-cache y `VERBOS`. |
| **Pilar 7C: Banco v2** | **ENTRA (mejorado)** | 4 tareas de alto valor (`explorar-subsis`, `python-ast`, `ts-cruzado`, `cache-multiturno`) + soporte multi-turno con `soloPlan` y métrica `%cache` de turnos 2+ en `medir.js`. |

---

## 3. Arquitectura objetivo (Vista de alto nivel)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Caras (CLI / Ventana Web / Electron)                    │
│                          ↑ EventoDeSesion ↓ Sesion                          │
└────────────────────────────────────┬────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼────────────────────────────────────────┐
│              Motor (`src/bucle.ts` + 4 módulos funcionales puros)           │
│                                                                             │
│  bucle/sistema.ts   → prefijo 100 % inmutable (mensajes[0]) + bloque turno  │
│  bucle/puertas.ts   → pipeline explícito: soloPlan → deny → permiso → punto │
│  bucle/cierre.ts    → lógica única de cierre (texto y terminar) + frenos    │
│  bucle/contexto.ts  → encogerActivo + compactarContexto (con anclas modo)   │
└──────────────┬───────────────────────────────────────┬──────────────────────┘
               │                                       │
┌──────────────▼────────────────────┐   ┌──────────────▼──────────────────────┐
│  Capacidades de Código (Caja)     │   │  Verificación, Estancamiento y      │
│ • leer_archivo(ruta, simbolo)     │   │  Subagentes                         │
│ • Caja.leidos con firma mtime/sz  │   │ • explorar (con poda interna 80 KB) │
│ • Vision tibia (unref + cierre)   │   │ • estancamiento (+mismoErrorCorrer) │
│ • conErroresNuevos por tanda (2x) │   │ • Capa A: ver_codigo(errores) final │
│ • edicion.ts (N1 + N2 + N3 seguro)│   │ • Capa B: revisar_cambios (Puntos)  │
│ • esquema() mejorado (Go/Rs/C++/…)│   │ • leer_skill (solo usuario)         │
└───────────────────────────────────┘   └─────────────────────────────────────┘
```

---

## 4. Los 5 Pilares de Fase 4 v2 (Diseño detallado)

### Pilar 1 — Prefijo 100 % inmutable para KV-Cache + Anti-amnesia al compactar

**Objetivo:** que `mensajes[0]` y el array `tools` sean **byte a byte idénticos** en todos los turnos y pasos de una conversación (mientras no cambie el modelo activo), elevando `%cache` en sesiones multi-turno de ~42 % hacia **80–92 %**.

#### Diseño técnico
1. **Qué vive congelado en `mensajes[0]` (se construye UNA vez al abrir el primer turno de la sesión o al cambiar de modelo):**
   - `sistemaBase()` (reglas invariantes del agente).
   - Identidad fija (`escuadron`, modelo activo).
   - Regla incondicional de `reglas.verificar` (si existe en `escuadron.json`): redactada de forma invariante (*"Cuando modifiques archivos fuera del modo plan, corre `<cmd>` con `correr` antes de cerrar"*) → **ya no depende de `soloPlan`**.
   - Rutas base estáticas si `conPermiso` (carpeta de trabajo, `~`, Descargas — **sin** la lista dinámica `carpetasPermitidas`).
   - `this.oficio`, snapshot inicial de `this.memoriaProyecto`, índice de skills del usuario (cuando exista Pilar 5C) y `this.notas` (`CLAUDE.md`/`AGENTS.md`).
   - **Fix inmediato:** corregir `src/bucle.ts:1604-1605` para eliminar *"MENOS `plan`: mantener el plan al dia es gratis"*, alineándolo con `SISTEMA` y `HERRAMIENTAS.plan`.
2. **Qué SALE de `mensajes[0]` hacia el borde append-only del turno actual (como trozo `{ de: "bucle", texto }` en el mensaje `user` del turno, nunca como segundo mensaje `user` consecutivo):**
   - **Estado del turno:** modo activo (`Auto` / `Plan`) y presupuesto (`maxPasos`). Así `repasar` (`src/sesion.ts`) lo oculta limpiamente al reabrir el hilo gracias a `marcas.ts`, y `historialRoto()`/`marcasRotas()` siguen 100 % en verde.
   - **Mapa del proyecto (`this.mapa`):**
     - En el **turno 1** se incluye en el bloque de apertura `{ de: "bucle" }` del primer mensaje del turno (junto a `Carpeta de trabajo: ...`, donde ya existe el prefijo del bucle en `bucle.ts:1770`), o se guarda la huella del estado git del turno anterior.
     - En **turnos 2+** solo se añade un micro-delta de git/archivos si cambió desde el turno anterior (ej. `(Estado git actualizado: rama master, 2 cambios sin commit: M src/a.ts, ?? src/b.ts)`), sin volver a enviar 1.500 chars ni mutar `mensajes[0]`.
   - **Carpetas externas aprobadas con «siempre» (`carpetasPermitidas`):** al aprobarse durante un turno, se añade una nota corta en el tramo `nota` del resultado `tool` o en el encabezado del turno siguiente — **nunca** reescribiendo `mensajes[0]`.
   - **Actualizaciones de `memoria` en la misma sesión:** eliminar `this.memoriaProyecto = null` en `src/bucle.ts:1992, 2812, 2831`. El resultado de la herramienta `memoria` ya queda en el historial de la conversación (el modelo ya sabe qué guardó o borró); las sesiones futuras leerán el JSON actualizado de disco.
3. **Anclaje anti-amnesia en compactación (`src/compactar.ts`):**
   - Como `soloPlan` y `maxPasos` pasan al mensaje de inicio de turno, una compactación a mitad de turno (`vistaParaElModelo`) podría recortar ese mensaje.
   - Añadir `soloPlan: boolean` y `maxPasos: number` a `EstadoVerificadoPorLaMaquina` (`src/compactar.ts:65`) para que el bloque determinista post-compactación siempre recuerde el modo y el presupuesto activos.
4. **Toggle A/B:** `ESCUADRON_PREFIJO_DINAMICO=1` para comparar `%cache` de turnos 2+ en `medir.js` contra la nueva arquitectura.

---

### Pilar 2 — Lectura quirúrgica por símbolo, `Vision` tibia sin fugas, batching de diagnósticos y detección de *stale read*

**Objetivo:** ahorrar pasos en archivos grandes, eliminar el cold start de ~3,9 s entre turnos, recortar `5x` las llamadas a TypeScript en lotes de edición y eliminar ediciones sobre archivos modificados externamente.

#### Diseño técnico
1. **Lectura directa por símbolo (`leer_archivo` con `ruta` obligatoria + `simbolo?: string`):**
   - **Por qué `ruta` sigue siendo obligatoria:**
     - **Seguridad:** `sujetosDe` (`src/permisos.ts:148`) y `queHayQuePedirFuera` (`src/caja.ts:499`) validan `args["ruta"]`. Omitir `ruta` permitiría burlar `deny: ["leer_archivo(secretos/*)"]` o leer archivos fuera de la caja.
     - **Paridad:** `pistaDe` (`src/bucle.ts:517`) y `rutasEnCola` (`src/compactar.ts:324`) dependen de `ruta`. Además, se corrige `pistaDe` para que en `leer_archivo` siempre priorice `ruta` (manteniendo intacta la agrupación «una fila por archivo» en `ventana.ts`/`filas.ts`).
     - **Simplicidad:** si el modelo no sabe en qué archivo está un símbolo, ya dispone de `ver_codigo(que: "definicion", simbolo)` o `buscar`.
   - **Reglas de validación:**
     - Rechazar explícitamente combinaciones contradictorias (`simbolo` junto a `esquema: true`, `desde` o `hasta`) con mensaje accionable.
     - Si `ESCUADRON_SIN_VISION=1`, ocultar `simbolo` del esquema (o rechazarlo diciendo usar `esquema: true` / `buscar`).
   - **Implementación limpia sin romper pruebas síncronas:**
     - `Caja.leerArchivo(...)` permanece **síncrono** (0 pruebas rotas).
     - Nuevo método **`async Caja.leerSimbolo(ruta, simbolo, opciones)`** (usado desde `HERRAMIENTAS.leer_archivo.ejecutar` y `subagente.ts` cuando viene `simbolo`, pasando siempre `corte?: AbortSignal`!).
     - Resuelve el símbolo dentro de `ruta` mediante `Vision.resolverDeclaracion(ruta, simbolo, corte)` (método puro de datos compartido con `ver_codigo(definicion)`). Si es ambiguo dentro del archivo (ej. mismo método en dos clases), **rechaza listando las variantes (`Clase.metodo`)**.
     - Delega la lectura del rango `[desde - 2, hasta + 2]` al propio `this.leerArchivo(ruta, { desde, hasta, sinApuntar })` → hereda automáticamente topes en 3 ejes, ocultación de secretos, `datos.lectura` y apuntado en `Caja.leidos`.
     - En lenguajes sin `Vision` (Go, Rust, Markdown, etc.), cae a buscar coincidencia única en `lectura.esquema()` del archivo o indica usar `esquema: true` / `buscar`.
2. **`Vision` tibia entre turnos SIN fugas de procesos ni cuelgues en CLI/Windows:**
   - Eliminar `this.caja.cerrarVision()` del `finally` de `Conversacion.turno()` (`src/bucle.ts:1671`) y dejar que los temporizadores propios (`reposoMs = 60_000`) cierren por inactividad.
   - **4 cierres obligatorios de ciclo de vida (todos juntos en el mismo commit):**
     1. **`src/vision/python.ts:904`:** llamar `hijo.unref()` (y desreferenciar pipes mientras no haya petición en vuelo, o re-ref al enviar y unref al resolver) para que un comando CLI puntual nunca se cuelgue 60 s esperando al worker de Python.
     2. **`src/bucle.ts:1378` (`Conversacion.cerrar()`):** añadir `this.caja.cerrarVision()`.
     3. **`src/app.ts:256` (`cerrar()`):** iterar `for (const caja of cajas.values()) caja.cerrarVision()` al cerrar la app.
     4. **`src/cli.ts` y `medir.js` (`finally`):** llamar `caja.cerrarVision()` antes de terminar (evita `EBUSY` al borrar carpetas temporales en Windows).
   - Actualizar `pruebas/vision.test.ts:759` para probar el nuevo contrato explícito (permanece tibia tras `turno()`, se cierra en `conversacion.cerrar()` y por `reposoMs`).
   - **Cola por lenguaje en `src/vision/vision.ts`:** reemplazar `this.cola` única por `Map<Lenguaje, Promise<unknown>>` + `Promise.all` en `enCada()`, manteniendo serializadas las llamadas dentro del mismo worker.
3. **Batching de `conErroresNuevos` por tanda (`src/bucle.ts` + `src/herramientas.ts`):**
   - Cuando una misma tanda del modelo contiene **2+ llamadas `editar_archivo`/`escribir_archivo`** sobre archivos con `Vision` activa:
     - Antes de ejecutar la primera edición de cada archivo en la tanda, se captura **una sola vez** su baseline `antes` (`erroresDe`).
     - Durante las ediciones intermedias de ese archivo en esa tanda se omite `conErroresNuevos` (sin gastar llamadas ni generar falsos errores transitorios).
     - Al terminar la última escritura exitosa de ese archivo en la tanda, se ejecuta **una sola vez** `despues` y se adjuntan los errores nuevos netos al resultado de esa última llamada.
   - Para 1 sola edición aislada, comportamiento 100 % idéntico al actual.
4. **Detección de *stale read* en `Caja.leidos` (`src/caja.ts`):**
   - Guardar `{ tramos: Tramo[]; firma: string }` (con `firma = "${mtimeMs}:${size}"` de `statSync`, igual que `src/hilos.ts:482`) al leer, escribir o editar un archivo.
   - Si en `editarArchivo` o `escribirArchivo` (sobre archivo existente) la `firma` en disco cambió respecto a la última vista por la caja (modificado por `correr`, formateador o el usuario), rechazar con error accionable: *"ERROR: `ruta` cambió en disco desde la última vez que lo leíste; reléelo con `leer_archivo` antes de editarlo."*

---

### Pilar 3 — Descomposición funcional limpia de `src/bucle.ts` (sin framework de middlewares)

**Objetivo:** bajar `src/bucle.ts` de 3.292 líneas a un núcleo claro (~800 líneas) con módulos cohesivos y unitariamente testeables, **eliminando la duplicación real de frenos de cierre** y **sin crear abstracciones de plugins (`PoliticaDeBucle`)** que oculten el orden de seguridad.

#### Mapa de módulos (preservando 100 % de los exports públicos de `src/bucle.ts`)

```
src/bucle.ts               (~850 líneas: clase Conversacion y ciclo principal del turno, re-exports)
src/bucle/
  sistema.ts               (~280 líneas: SISTEMA, sistemaBase, prefijo inmutable, bloque de turno,
                            TRAS_UN_CORTE, notaDeCambioDeModelo/Modo/Deshacer, pistaDe, descripcionDe)
  cierre.ts                (~360 líneas: clasificarVerificacion, esSoloSintaxis, verificaAlgo,
                            llamadaEnTexto, resumenRepiteElTexto, todos los frenos, avisoAlCerrar y
                            evaluarFrenoDeCierre() compartida entre cierre por texto y `terminar`)
  puertas.ts               (~260 líneas: hastaElCorte, peticionDeBorrar/Correr/Fuera,
                            comprobarPuertas() con el orden explícito e inmutable de seguridad)
  contexto.ts              (~220 líneas: encogerActivo y compactarContexto extraídos de turnoEnMarcha,
                            unitariamente testeables sin montar una Conversacion completa)
```

#### Reglas de ejecución del refactor
- **Paso 1 (refactor puro):** extraer los 4 módulos con **0 cambios de comportamiento**, verificado con las 1.800 pruebas existentes sin modificar un solo test.
- **Paso 2 (limpieza puntual en `cierre.ts`):** aprovechar la unificación de cierre para arreglar los 2 bugs menores de paridad vivo/reabierto anotados en `pendientes-y-pulidos.md §5`: `(a)` texto + `terminar` repetido en pasos consecutivos y `(c)` `terminar` sin `resumen`.

---

### Pilar 4 — Edición resiliente acotada + Blindaje del motor (`explorar`, `estancamiento`, `esquema`)

Mejoras quirúrgicas de alta relación valor/código (~150–220 líneas totales en 4 archivos existentes):

1. **Escalera segura en `src/edicion.ts` (`aplicar()`):**
   - **Nivel 1 (actual):** coincidencia exacta literal. Si hay `>= 2` coincidencias y `!todas`, **rechaza inmediatamente** (jamás baja de nivel si ya hay ambigüedad exacta).
   - **Nivel 2 (`trimEnd`, solo si Nivel 1 dio 0 y `!todas`):** compara ventanas de líneas completas normalizando solo espacios al final de línea (`trimEnd()`, conservando sangría inicial intacta). Excluido en `.md`/`.markdown` (donde 2 espacios finales son `<br>`). Solo aplica si existe **exactamente 1** coincidencia.
   - **Nivel 3 (desplazamiento uniforme `Δ`, solo si N1 y N2 dieron 0, `!todas` y `viejo` tiene ≥ 2 líneas no vacías):**
     - Exige que **todas** las líneas no vacías de `viejo` difieran de la ventana candidata por el **mismo prefijo exacto `Δ`** de un solo tipo de espacio (sin mezclar tabs y espacios).
     - Solo aplica si existe **exactamente 1** coincidencia en todo el archivo.
     - **Guardias anti-corrupción obligatorios:**
       - Si `Δ` es negativo (quitar sangría) y alguna línea no vacía de `nuevo` no empieza por ese prefijo → **rechaza** y muestra la pista exacta de siempre.
       - Si `nuevo` contiene delimitadores de cadena multilínea (`"""`, `'''`, `` ` ``) → **rechaza** (evita re-indentar el interior de un literal).
       - En lenguajes sensibles a sangría (`.py`, `.pyi`, `.yaml`, `.yml`, `Makefile`): solo permite Nivel 3 si el desplazamiento de la primera línea no vacía de `nuevo` respecto a la primera de `viejo` es `0` (es decir, no intenta re-anidar bloques); si cambia de nivel, rechaza y da la pista exacta.
     - Si aplica N2 o N3, añade `ajuste` visible en el resultado (ej. `" (ajustando sangría uniforme +2 espacios)"`) y sigue mostrando `zona` real.
     - Toggle A/B: `ESCUADRON_EDICION_ESTRICTA=1`.
2. **Poda interna en `explorar` (`src/subagente.ts`, ~10 líneas):**
   - Aplicar `encogerResultadosViejos(mensajes, LIMITE_SUBAGENTE)` (p. ej. `80_000` chars) dentro del mini-bucle de `explorar` tras cada paso, evitando corridas desbocadas de >300k tokens y errores 400 en modo `profunda`.
   - Añadir un contador simple de repetición exacta dentro de `explorar` (si repite la misma llamada 2 veces sin novedad, inyectar aviso de sintetizar).
3. **Estancamiento ante bucles de parches fallidos (`src/estancamiento.ts`, ~25 líneas):**
   - Hoy `mutoDisco` borra `fallosSinMutacion`, permitiendo bucles `editar → correr(error X) → editar → correr(error X) × 5`.
   - Mantener un mapa separado `erroresDeCorrerRepetidos` por `(pistaNormalizada, hashSalida)` que se resetea solo cuando `correr` devuelve código `0` o un error **distinto** (nuevo `hashSalida`). Si el **mismo error exacto de `correr`** ocurre 3 veces seguidas aun con ediciones intermedias, dispara Fase 1 (aviso de cambiar de diagnóstico en vez de parchear el síntoma) y luego Fase 2 si persiste.
4. **Mejor cobertura multi-lenguaje sin LSP (`src/lectura.ts`, ~40 líneas):**
   - Enriquecer `esquema()` con patrones precisos y acotados para **Go** (`func`, `type ... struct/interface`), **Rust** (`fn`, `struct`, `enum`, `trait`, `impl`), **Java/C#/C++** (clases, structs, métodos con modificadores) — 0 procesos, 0 riesgo de seguridad, útil de inmediato en `leer_archivo(esquema: true)` y `leer_archivo(ruta, simbolo)`.

---

### Pilar 5 — Verificación de cierre en 2 capas + Skills del usuario + Banco v2

#### A. Verificación de cierre en 2 capas
1. **Capa A — Freno determinista de compilador al cerrar (0 tokens, <1 s, siempre activo salvo `ESCUADRON_SIN_VISION=1` o `ESCUADRON_SIN_AVISO=1`):**
   - Al empezar un turno que modifica archivos soportados por `Vision`, guardar el baseline de errores preexistentes (ya capturado en el primer `conErroresNuevos` de cada archivo tocado).
   - Al intentar cerrar (`terminar` o texto tras trabajar), si hay archivos TS/JS/Python tocados y `maxPasos - paso >= 2`, ejecutar **1 chequeo determinista** `erroresDe` sobre los tocados (+ dependientes en TS/JS) comparado contra el baseline del inicio del turno.
   - Si persisten errores **nuevos** (introducidos en este turno y no arreglados), rebotar **una sola vez** con la lista exacta `archivo:linea codigo: mensaje` (y si cierra a la segunda, emitir `aviso` a la persona igual que `avisoAlCerrar`).
2. **Capa B — Subagente `revisor` independiente con ojos frescos (introducción prudente y medida A/B):**
   - **Paso 1:** exponer primero como herramienta explícita `revisar_cambios` (`soloLee: true`, máx. 4 pasos, reutilizando el ejecutor de subagente de `src/subagente.ts`) y desactivable con `ESCUADRON_SIN_REVISOR=1`.
   - **Paso 2 (solo si A/B con `N >= 5` demuestra mejora neta en acierto sin degradar latencia/falsos bloqueos):** habilitar disparo automático en `cierre.ts` únicamente cuando se cumplan **todas** las condiciones:
     - `>= 3` archivos de código tocados **O** `>= 100` líneas netas cambiadas,
     - Capa A (`ver_codigo(errores)`) salió limpia (0 errores nuevos),
     - quedan `>= 3` pasos en el presupuesto (`maxPasos - paso >= 3`),
     - todavía no se revisó en este turno (máximo 1 rebote).
   - **Contratos blindados del `revisor`:**
     - **Diff neto real sin depender de `.git` en la carpeta:** sale de `Puntos` (`archivosCambiados(this.red, punto, cambios, this.caja.raiz)`), con fallback a `this.cambioDe` solo si no hay red.
     - **Contexto del encargo:** encargo del turno actual + lista compacta de los encargos de usuario previos del hilo (`loQueEscribio`, últimos 3) para no inventar falsos bloqueantes por ignorar decisiones de turnos anteriores.
     - **Salida estructurada compatible con cualquier proveedor OpenAI:** herramienta final única `emitir_veredicto({ veredicto, bloqueantes, advertencias })` validada con `zod` (idéntico al patrón de `terminar`, **sin** depender de `response_format`), con criterio explícito de reportar **solo bugs demostrables con archivo y línea exacta, nunca estilo ni mejoras opcionales**.
     - **Seguridad:** el veredicto pasa por `avisoSiDaOrdenes` antes de volver al padre, respeta `escuadron.json` `deny`, `sinApuntar: true`, `AbortSignal` y suma sus tokens al `Contador` del padre.

#### B. Skills bajo demanda del usuario (`src/skills.ts`)
- **Ubicación exclusiva de la persona:** `%LOCALAPPDATA%\escuadron\skills\<nombre>\SKILL.md` (o `$XDG_DATA_HOME/escuadron/skills/`), misma garantía de confianza que `src/comandos.ts` (`/fallo`).
- **Carga en 2 niveles compatible con KV-Cache:**
  - Al iniciar sesión se inyecta en `mensajes[0]` (estático → 100 % cacheable) solo el índice compacto (1 línea por skill: `nombre — descripción corta`, tope 30 skills / 2.400 chars).
  - Herramienta ligera `leer_skill({ nombre })` (`soloLee: true`, nombre validado contra lista blanca estricta `^[a-z0-9][a-z0-9_-]{0,47}$`, sin `..`) que lee el `SKILL.md` completo acotado en los 3 ejes **solo cuando el encargo lo requiere**.
  - Si no hay skills instalados en la máquina, la herramienta no infla el prompt ni añade líneas a `mensajes[0]`.

#### C. Banco de evaluación v2 (`banco/tareas.mjs` + `medir.js`)
- **Mejora pequeña en `medir.js` (~20 líneas):**
  - Soportar en `tarea.turnos` tanto `string` como `{ texto: string; soloPlan?: boolean; maxPasos?: number }`.
  - Reportar en la tabla `%cache` **global** y `%cache` de **turnos 2+** (en tareas multi-turno) para medir con precisión el impacto de Pilar 1.
- **4 nuevas tareas con jueces deterministas** (verificados en `pruebas/tareas.test.ts` aprobando solución buena y suspendiendo partida + malas típicas):

| Nueva tarea | Qué mide realmente | Toggle A/B asociado |
|---|---|---|
| `explorar-subsis` | Bug distribuido en 14 archivos (~4.500 líneas) con pista indirecta | `ESCUADRON_SIN_EXPLORAR=1` |
| `python-ast` | Refactor de firma + alias (`from pkg import fn as f`) + `@dataclass` en 6 archivos `.py` | `ESCUADRON_SIN_VISION=1` |
| `ts-cruzado` | Cambio de interfaz/tipo en `tipos.ts` que rompe 4 consumidores en subcarpetas distintas | `ESCUADRON_SIN_AVISO=1`, `ESCUADRON_SIN_REVISOR=1` |
| `cache-multiturno` | 3 turnos seguidos (Plan → Auto implementando → ampliación de otro módulo) midiendo `%cache` turnos 2+ y consistencia | `ESCUADRON_PREFIJO_DINAMICO=1` |

---

## 5. Fuera de Fase 4 a propósito (Candidatos para Fase 5 solo bajo demanda real)

Se dejan explícitamente fuera para no meter complejidad ni deuda antes de demostrar su necesidad:

1. **`PoliticaDeBucle` (framework de middlewares):** descartado permanentemente; el motor es cerrado y los módulos explícitos (`puertas.ts`, `cierre.ts`) son más seguros y legibles.
2. **Subagente `implementador` en worktrees paralelos:** solo abordar en Fase 5 si se diseña primero soporte para árboles con cambios sin commit, cola multi-permiso en `Sesion` y resolución de conflictos sin romper `Puntos`.
3. **Cliente LSP (`gopls`/`rust-analyzer`/`clangd`/`csharp-ls`):** solo en Fase 5 como capacidad **opt-in explícita por proyecto confiable** (nunca auto-arrancado sobre repos descargados, con `procMacro`/`buildScripts` apagados por defecto).
4. **Cliente MCP del usuario (`src/mcp.ts`):** en Fase 5, empezando por transporte `stdio`-only desde `%LOCALAPPDATA%\escuadron\mcp.json` y una única herramienta meta `usar_mcp` (para no inflar `tools`, ni romper `VERBOS` en `filas.ts`, ni degradar el KV-cache). Si se añade HTTP en el futuro, usar validación dedicada con opt-in explícito de `localhost` (no la de `src/web.ts`) y manejo seguro de cabeceras de autenticación.
5. **Skills del proyecto (`.escuadron/skills/`):** pospuestos hasta que `CLAUDE.md`/`AGENTS.md` se queden cortos; si algún día entran, requerirán namespace separado (`proyecto:*`), aviso visible en el hilo, saneamiento de descripciones y prohibición de hacer *shadowing* a skills del usuario.

---

## 6. Hoja de ruta recomendada (3 oleadas por retorno de inversión)

Cada oleada se cierra con `npm run todo && npm run construir` en verde y medición A/B con `medir.js` (cuando el usuario apruebe gasto de API) antes de avanzar:

### Oleada 1 — Máximo retorno, mínimo riesgo (KV-Cache + Banco v2 + Limpieza base)
1. **Pilar 1 (Prefijo 100 % inmutable + `this.mapa` por delta + anclas en `compactar.ts` + fix `bucle.ts:1605`).**
2. **Pilar 5C (Extensión multi-turno en `medir.js` + `cache-multiturno`, `explorar-subsis`, `python-ast`, `ts-cruzado`).**
3. **Higiene paralela recomendada:** compactar `CLAUDE.md` (908 → ≤400 líneas) moviendo histórico a `docs/porque.md`.

### Oleada 2 — Velocidad de código y precisión quirúrgica
4. **Pilar 2 (`leer_archivo(ruta, simbolo)` con `Caja.leerSimbolo` async + `Vision` tibia con `unref()` y cierres de ciclo de vida + batching de `conErroresNuevos` por tanda + *stale read* en `Caja.leidos`).**
5. **Pilar 4 (`edicion.ts` N2 + N3 con guardias + poda en `explorar` + `erroresDeCorrerRepetidos` en `estancamiento.ts` + `esquema()` multi-lenguaje).**

### Oleada 3 — Mantenibilidad del núcleo, cierre en 2 capas y Skills del usuario
6. **Pilar 3 (Descomponer `src/bucle.ts` en `sistema.ts`, `cierre.ts`, `puertas.ts`, `contexto.ts` + arreglar bugs `(a)` y `(c)` de paridad).**
7. **Pilar 5A (Capa A: freno determinista de `ver_codigo(errores)` al cerrar; Capa B: herramienta `revisar_cambios` medida A/B antes de hacerla automática).**
8. **Pilar 5B (Skills del usuario en `%LOCALAPPDATA%\escuadron\skills\` + `leer_skill`).**

---

## 7. Invariantes de verificación para cualquier PR de Fase 4

Ningún pilar de Fase 4 se da por cerrado sin pasar las **7 puertas**:

1. **Dependencias:** `package.json` mantiene exactamente 3 dependencias de producción (`openai`, `typescript`, `zod`).
2. **Pruebas y tipos:** `npm run todo && npm run construir` en verde (Windows y Linux), con cada prueba nueva vista en rojo antes de implementarla.
3. **Visión limpia:** `ver_codigo(que: "errores")` sobre todo `src/` devuelve 0 errores bajo `strict: false`.
4. **Paridad intacta (vivo, reabierto y compactado):** `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos`, `pruebas/sesion.test.ts`, `pruebas/hilos.test.ts` y `pruebas/compactar.test.ts` en verde.
5. **Seguridad intacta:** ningún archivo del repositorio objetivo puede conceder permisos, eludir `escuadron.json` `deny` (tampoco vía `simbolo`), ejecutar código al leer ni inyectar instrucciones sin `avisoSiDaOrdenes`.
6. **Cero fugas de procesos:** tras cerrar `Conversacion`, `cli.js`, `app.js` o `medir.js`, ningún worker de TS ni proceso hijo de Python queda vivo ni bloqueando `rm(dir)` en Windows.
7. **Medición A/B con `N >= 5`:** toda afirmación de mejora en acierto, pasos, tokens o `%cache` (turnos 2+) se demuestra con `medir.js` antes de consolidarla como comportamiento por defecto.
