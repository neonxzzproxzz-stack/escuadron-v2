# Fase 2 — Contexto, Prompt Cache, Recuperación y Anti-Estancamiento (`escuadron-v2`)

> **Fecha:** 18-12-2026. Especificación técnica completa nacida de la investigación SOTA 2025–2026 + auditoría exacta de `escuadron-v2` (`master` en `784dceb`).
> **Restricciones obligatorias (`CLAUDE.md`):** 4 GB RAM, 3 dependencias de producción (`openai`, `typescript`, `zod`; **0 dependencias nuevas**), cero magia oculta, medible A/B (`ESCUADRON_SIN_*`) en `medir.js`, portable entre NVIDIA NIM (Nemotron), DeepSeek, GLM, OpenRouter y OpenAI, y 100 % compatible con `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos`, `puntosPropios`, `horaDe`, `cambioDe`, `repasar`, `hilos.ts`, `Caja.leidos`, `AbortSignal` y `ver_codigo` (`strict: false`).

---

## 1. Auditoría exacta de problemas reales en `escuadron-v2`

1. **Destrucción del KV-cache paso a paso (`src/historial.ts:153-216`, `src/bucle.ts:2376`):**
   - `encogerResultadosViejos(this.mensajes)` corre en cada paso y se detiene justo al bajar de `limite` (`if (queda <= limite) break;` en `src/historial.ts:213`).
   - Al superar `LIMITE_HISTORIAL` (`240_000` chars), en el paso `N` recorta el mensaje viejo `i=3` hasta ~238k; en `N+1` llegan 5k nuevos → muta `i=5` → **invalida el 100 % del prefijo cacheado en cada paso siguiente**.
2. **Bug latente en `rechazaElTope` (`src/modelo.ts:338-341`):**
   - En vLLM / NVIDIA NIM, cuando `prompt_tokens + max_tokens > max_model_len`, el 400 real dice:
     `"'max_tokens' or 'max_completion_tokens' is too large: 8192. This model's maximum context length is 32768 tokens and your request has 28000 input tokens (8192 > 32768 - 28000)."`
   - Hoy `rechazaElTope` solo mira `/max_tokens/i` y lo **clasifica mal** como error de `topes.json` en vez de contexto lleno, matando el turno en lugar de compactar y reintentar.
3. **Presupuesto ciego a tokens reales (`src/historial.ts:30,47-51`, `src/uso.ts:25-71`):**
   - `tamano(mensajes)` solo cuenta caracteres JSON e ignora `usage.entrada` real (que el proveedor ya manda en cada paso) y el peso de `tools` (~2.000–3.500 tokens). Un modelo de 32k–64k revienta mucho antes de `240_000` chars.
4. **Poda destructiva (`src/historial.ts:113-129`, `src/bucle.ts:1548-1553`):**
   - `podar` hace `mensajes.splice(1, corte - 1)`: borra turnos completos sin resumen, elimina botones de deshacer (`puntosPropios` con índice `< 0` no se guardan en `estado()`), y borra el historial visible al reabrir (`repasar`). Dentro de un turno largo (15–24 pasos), `podar` ni siquiera puede actuar.
5. **Sin detector de estancamiento semántico (`src/bucle.ts:68, 80`):**
   - Solo frena 4 respuestas cortadas (`CORTADAS_SEGUIDAS_MAX`) y 4 vacías (`VACIAS_SEGUIDAS_MAX`). No frena repeticiones exactas (`A, A, A`), fallos repetidos sobre el mismo archivo/comando sin progreso ni ciclos ping-pong (`A, B, A, B, A, B`).

---

## 2. Arquitectura elegida (SOTA 2025–2026 adaptada a `escuadron-v2`)

### 2.1 Contexto en 3 niveles + vista desacoplada del transcript
- **Nivel 0 (Prefijo estable):** `tools` y `mensajes[0]` inmutables durante todo el turno; historial *append-only* mientras no cruce el umbral alto.
- **Nivel 1 — Micro-compactación por épocas con histéresis (`src/historial.ts`):**
  - Al superar el umbral alto (`limite`), Pasada 1 encoge en **un solo lote** salidas viejas y argumentos de escritura/edición antiguos (respetando `RECIENTES_INTOCABLES`) hasta bajar a `objetivo = Math.floor(limite * 0.65)` (`FACTOR_OBJETIVO_EPOCA = 0.65`).
  - Pasada 2 solo corre si tras Pasada 1 sigue `queda > limite`, y se detiene al llegar a `limite`.
  - Resultado: 1 cache miss por época en vez de 1 por paso → ~8–15 pasos seguidos con ~100 % de cache hit.
  - Sigue usando **exclusivamente** `recortarResultado()` (`src/resultado.ts:160`) para no romper `resultadosRotos`.
- **Nivel 2 — Auto-compactación iterativa anclada + estado verificado por la máquina (`src/compactar.ts`):**
  - Basada en *Anchored Iterative Summarization* (ganadora en el benchmark de Factory Droid sobre 36.611 mensajes reales) + bloque determinista de la máquina para cubrir el punto débil de todos los LLM (2,45/5 en *Artifact Trail*).
  - **Vista desacoplada (`vistaParaElModelo`):** nunca muta ni borra `this.mensajes`. Guarda un checkpoint `compactacion: { desde, resumen }` (persistido opcionalmente en `hilos.ts`). Así `repasar`, `puntosPropios`, `horaDe` y `cambioDe` permanecen **100 % intactos** al reabrir hilos.
  - **Reutilización de KV-cache al compactar (truco de Claude Code / OpenCode):** llama a `this.pedir` con el **mismo `mensajes[0]`, mismas `tools` y mismo historial activo**, añadiendo solo un mensaje `user` final con la instrucción de compactación (suprimiendo `trozo` en `alEvento`, contabilizando tokens en `Contador`, y pasando `senal: opciones.senal`).
  - **Fallback determinista (`resumenMecanico`):** si la llamada de resumen falla, llega vacía, se corta por `length` o intenta llamar herramientas (sin ejecutarlas), arma un resumen extractivo determinista para que el turno nunca muera al compactar.
  - **Limpieza selectiva de `Caja.leidos` (`src/caja.ts`):** al compactar, `caja.olvidarLeidosSalvo(rutasEnCola)` olvida los archivos que salieron de la cola caliente para que el agente no sobreescriba a ciegas un archivo que solo vio en un resumen.
- **Presupuesto real sin tablas hardcodeadas:**
  - `Conversacion` guarda `ultimoUsoEntrada: { tokens: number; charsVista: number } | null` (actualizado cuando `respuesta.uso?.entrada > 0`; reseteado en `cambiarModelo` y tras compactar).
  - Densidad observada: `charsPorToken = clamp(charsVista / tokens, 2.0, 5.0)` (fallback `3.5`).
  - Techo de ventana: `ESCUADRON_CONTEXTO` (si está puesto) o `contextoDescubierto` (aprendido de un 400 real); umbral alto en tokens = `Math.max(4_096, Math.floor((ventana - maxTokensReserva) * 0.80))`. Si no se conoce la ventana, usa `LIMITE_HISTORIAL` (`240_000` chars).

### 2.2 Plantilla exacta de compactación iterativa anclada

Instrucción añadida al final de la vista actual (`instruccionDeCompactacion(tieneResumenPrevio)`):

```text
COMPACTACIÓN DE CONTEXTO — NO llames a ninguna herramienta en esta respuesta.
Responde ÚNICAMENTE con un estado de trabajo estructurado para continuar la tarea sin perder contexto ni repetir trabajo ya hecho.

Reglas estrictas:
- Incluye TODAS las secciones siguientes con sus títulos exactos. Si una no aplica, escribe "Ninguno".
- Solo cita rutas de archivo, símbolos, comandos y errores que aparezcan en la conversación anterior. No inventes nada.
- Sé concreto y denso (máximo ~1.200 palabras): conserva rutas exactas, números de línea clave, comandos ejecutados y causas raíz; omite código largo que ya está en disco.
[Si tieneResumenPrevio]:
- Ya existe un resumen previo arriba. ACTUALÍZALO integrando los avances nuevos: conserva restricciones del usuario y decisiones aún vigentes, y descarta solo detalles ya superados.

## Objetivo y restricciones del usuario
(Qué pidió la persona exactamente y qué restricciones/reglas puso.)

## Decisiones tomadas y enfoques descartados
(Qué se decidió hacer y qué intentos ya fallaron y por qué, para no repetirlos.)

## Archivos relevantes y cambios realizados
(Rutas exactas leídas, creadas o editadas, y qué cambió en cada una.)

## Errores y resultados de pruebas
(Errores exactos encontrados, códigos de salida y qué está confirmado vs pendiente.)

## Estado actual y siguiente paso concreto
(En qué punto exacto se quedó y cuál es la siguiente acción inmediata.)
```

Bloque final inyectado por `vistaParaElModelo` (`armarResumenCompactado`):

```text
[Resumen de contexto compactado — la conversación anterior se resumió para liberar espacio.]

<resumen estructurado del modelo o fallback mecanico>

## Estado verificado por la máquina (fuente de verdad)
- Plan actual: ...
- Archivos tocados en este turno: ...
- Pendiente de verificar ejecutando: ...
- Último comando fallido: ...
- Archivos leídos antes de compactar (relee si necesitas el texto exacto): ...

Continúa el trabajo desde el último paso pendiente sin repetir lo ya hecho ni pedir confirmación por cosas ya decididas.
```

*Regla de frontera en `vistaParaElModelo`:*
- `mensajes[0]` es siempre `system`.
- Si `mensajes[desde]` es `user`: el bloque de resumen se antepone como prefijo de ese `user` **solo en la copia saliente** (nunca dos `user` seguidos).
- Si `mensajes[desde]` es `assistant`: se inserta un único `user` con el resumen + `Encargo actual del usuario: <encargoActual>`.
- `desde` siempre cumple `esFronteraLimpia(mensajes, desde)` (`esperando.length === 0`), garantizando `historialRoto(vista) === ""`.

### 2.3 Detección robusta de contexto lleno (`src/modelo.ts`)

- **Estados aceptados:** `!(error instanceof APIError)` (mid-stream SSE de OpenRouter/NVIDIA) o `error.status` en `{ 400, 413, 422 }`. Nunca 401/402/403/404/429/5xx.
- **Exclusión de TPM / rate limits:** si coincide `/tokens?\s+per\s+min|rate.?limit|\btpm\b|quota/i` → `false`.
- **Coincidencia positiva:**
  - `error instanceof APIError && (error.code === "context_length_exceeded" || error.code === "context_window_exceeded")`
  - o `error instanceof APIError && error.status === 413`
  - o patrón sobre `error.message`:
    ```ts
    const PATRON_CONTEXTO_LLENO =
      /context_length_exceeded|context_window_exceeded|ContextWindowExceededError|maximum context length|context window.*exceed|exceeds? (?:the )?(?:model'?s |endpoint'?s )?(?:maximum )?(?:context|input|token)|prompt is too long|prompt_too_long|input (?:is too long|token count.*exceeds)|reduce the length of (?:the )?messages|too many tokens.*(?:context|limit|window)|maximum prompt length/i;
    ```
- **Fix de `rechazaElTope(error)`:** añadir `if (esContextoLleno(error)) return false;` al inicio.
- **`techoDeContextoEnError(error): number | null`:** extrae el entero si el mensaje declara la ventana real (`maximum context length is (\d+)`, `Max Input Tokens=(\d+)`, `>\s*(\d+)\s*maximum`, `tokens allowed \((\d+)\)`), acotado a `[4_096, 10_000_000]`.
- **Anti-bucle en recuperación (`src/bucle.ts`):** `MAX_RECUPERACIONES_CONTEXTO = 2` por turno, exigiendo progreso real (`tamano(nuevaVista) < tamano(paraElModelo)`). Si no encoge, falla limpiamente sin reintentar.

### 2.4 Detector de estancamiento en 2 fases (`src/estancamiento.ts`)

- **Normalización de ruido dinámico** antes de hashear (SHA-256 truncado de `node:crypto`): normalizar duraciones (`/\b\d+(?:\.\d+)?\s*(?:ms|s|seg|min)\b/gi` → `<t>`), timestamps ISO (`/\d{4}-\d{2}-\d{2}T[\d:.Z+-]+/g` → `<ts>`), tomar primeros 2.000 + últimos 500 chars.
- **3 patrones precisos:**
  1. **Repetición exacta (`A, A, A`):** misma firma de paso (`nombre + argsCanonicos + fallo + hashSalidaNormalizada`) **3 pasos seguidos** sin mutación exitosa en disco entre medias.
  2. **Fallos repetidos sobre mismo objetivo:** `fallo === true` **3 pasos seguidos** con igual `(nombre, pistaNormalizada, firmaErrorNormalizada)` **sin mutación exitosa en disco entre medias** (así el ciclo legítimo `editar(v1) → correr(error) → editar(v2) → correr(error)` NO da falso positivo).
  3. **Ping-pong alternante (`A, B, A, B, A, B`):** 2 firmas alternando **3 ciclos completos (6 pasos)** sin mutaciones nuevas exitosas que cambien el estado.
- **Escalada:**
  - Fase 1 (máx. 2 avisos/turno): inyectar `delBucle(...)` concreto (oculto en `repasar`) + `{ tipo: "aviso", texto }`.
  - Fase 2 (persiste 2 pasos tras aviso o 3.ª detección): `pararPorEstancamiento` → emite `{ tipo: "error", texto, tocados, pasosUsados, ...gasto(), ...deshacer() }` y `return null` (sin setear `this.corte = { como: "error", ... }` porque `TRAS_UN_CORTE.error` afirma un fallo de red/modelo).
- **Toggle A/B:** `ESCUADRON_SIN_ESTANCAMIENTO=1` (`estancamientoApagado()`).

---

## 3. Mapa de archivos y firmas exactas

| Archivo | Acción | Firmas / Cambios |
|---|---|---|
| `src/modelo.ts` | Modificar | `esContextoLleno(error)`, `techoDeContextoEnError(error)`, blindar `rechazaElTope(error)`. |
| `src/historial.ts` | Modificar | `FACTOR_OBJETIVO_EPOCA = 0.65`, `encogerResultadosViejos(mensajes, limite?, objetivo?): boolean`, `esFronteraLimpia(mensajes, indice)`, `buscarFronteraDeCola(mensajes, presupuestoCola, minimo?)`. |
| `src/estancamiento.ts` | Crear | `estancamientoApagado()`, `DetectorDeEstancamiento` con `registrarPaso(llamadas): DecisionDeEstancamiento`. |
| `src/compactar.ts` | Crear | `TOPE_RESUMEN = 12_000`, `COLA_CALIENTE_CHARS = 32_000`, `MAX_RECUPERACIONES_CONTEXTO = 2`, `compactacionApagada()`, `contextoConfigurado()`, `excedePresupuesto()`, `vistaParaElModelo()`, `instruccionDeCompactacion()`, `armarResumenCompactado()`, `resumenMecanico()`, `rutasEnCola()`. |
| `src/caja.ts` | Modificar | `olvidarLeidosSalvo(rutas: Iterable<string>): void`. |
| `src/bucle.ts` | Modificar | `compactacion` en `EstadoDeConversacion` + `estado()`/`retomar()`/`cambiarModelo()`, `compactar?: boolean` en `OpcionesDeTurno` (para preservar las 3 pruebas de `podar` puro en `pruebas/marcas-escenario.ts` y `pruebas/bucle.test.ts:1400, 3698` sin romper `pruebas/marcas/enviado.json`), `vistaParaElModelo`, `ultimoUsoEntrada`, `contextoDescubierto`, recuperación reactiva ante `esContextoLleno`, Nivel 1+2 proactivo, `DetectorDeEstancamiento`. |
| `src/hilos.ts` | Modificar | Campo opcional `compactacion` en zod `HILO`: `{ desde: z.number().int().min(0), resumen: z.string().max(TOPE_RESUMEN) }` validando rango y frontera limpia; retrocompatible con hilos viejos. |
| `medir.js` | Modificar | Cabecera con `ESCUADRON_SIN_COMPACTAR`, `ESCUADRON_SIN_ESTANCAMIENTO`, `ESCUADRON_CONTEXTO` y columna `%cache` (`cacheados / entrada`, `-` si no lo reporta). |

---

## 4. Plan de implementación en 5 sub-tareas (TDD en rojo + roturas a propósito)

Ejecutar en orden, con **pruebas en rojo antes del código**, **roturas a propósito** restauradas intactas y **1 commit local por sub-tarea** (sin `git push` hasta el sí del usuario):

1. **Sub-tarea 1 (`src/modelo.ts`):**
   - Pruebas (`pruebas/modelo.test.ts`, `pruebas/topes.test.ts`): matriz 400/413/mid-stream de OpenAI, vLLM/NVIDIA (incluyendo `max_tokens + maximum context length`), DeepSeek, OpenRouter, LiteLLM + negativos (429 TPM, `max_tokens` puro, 401/403/404/500) + `techoDeContextoEnError`.
   - 3 roturas a propósito: quitar `if (esContextoLleno(error)) return false` en `rechazaElTope`; quitar filtro TPM/429; romper patrón `prompt is too long`.
2. **Sub-tarea 2 (`src/historial.ts`):**
   - Pruebas (`pruebas/historial.test.ts`): 20 pasos con lecturas de 20k verificando 1 sola mutación de prefijo por época (no en cada paso); Pasada 2 respetando `RECIENTES_INTOCABLES`; `esFronteraLimpia` y `buscarFronteraDeCola` garantizando `historialRoto === ""`.
   - 2 roturas a propósito: fijar `objetivo = limite` en Pasada 1; permitir frontera dentro de tanda `tool_call`/`tool`.
3. **Sub-tarea 3 (`src/estancamiento.ts` + `src/bucle.ts`):**
   - Pruebas (`pruebas/estancamiento.test.ts`, `pruebas/bucle.test.ts`): repetición exacta 3x → aviso → si cambia cierra bien / si insiste 2x para limpio; 3 `editar_archivo` fallidos; 3 `correr` fallidos con distinta duración (`1.12s`/`1.25s`/`1.30s`); ping-pong 3 ciclos; **guardiana anti falsos positivos** (`editar → correr → editar → correr` y paginación `leer_archivo`); `repasar` ocultando `delBucle`; `ESCUADRON_SIN_ESTANCAMIENTO=1`.
   - 3 roturas a propósito: quitar normalización de tiempos; contar `correr` repetidos ignorando edición intermedia; desactivar Fase 2.
4. **Sub-tarea 4 (`src/compactar.ts`, `src/caja.ts`, `src/bucle.ts`, `src/hilos.ts`):**
   - Pruebas (`pruebas/compactar.test.ts`, `pruebas/bucle.test.ts`, `pruebas/hilos.test.ts`): `vistaParaElModelo` (frontera en `user` y en `assistant`, `historialRoto === ""`); reutilización de prefijo cacheado en llamada de compactación (mismo `mensajes[0]`, sin `trozo`, tokens contados, `AbortSignal`); anclaje iterativo + estado de máquina + `olvidarLeidosSalvo`; recuperación reactiva ante 400 de vLLM aprendiendo ventana + parada limpia ante 400 persistente; fallback `resumenMecanico` ante vacío o `tool_call`; persistencia ida y vuelta en `hilos.ts` + `repasar` intacto + rechazo de `compactacion` manipulada + retrocompatibilidad; `ESCUADRON_SIN_COMPACTAR=1`; compatibilidad de las 3 pruebas de `podar` (`marcas-escenario.ts`, `bucle.test.ts:1400, 3698`).
   - 4 roturas a propósito: quitar `olvidarLeidosSalvo`; quitar verificación de progreso `tamano(nuevaVista) < tamano(anterior)`; meter `user` extra delante de `user` en `vistaParaElModelo`; quitar `compactacion` del esquema zod de `hilos.ts`.
5. **Sub-tarea 5 (`medir.js`):**
   - Cabecera A/B + columna `%cache`.
   - Verificación final: `npm run todo` (todas las suites en verde, incluido `ver_codigo` limpio sobre este repo) + `npm run construir` en verde.

---

## 5. Validación posterior con modelo real (`medir.js`, en local)

- Medir `%cache` real con DeepSeek / OpenRouter / NVIDIA y comprobar si regenerar `this.mapa` en `mensajes[0]` entre turnos penaliza el caché en `turnos`.
- Ejercitar compactación en vivo con `ESCUADRON_CONTEXTO=16000` y `ESCUADRON_TRAZAS=./trazas` para confirmar que modelos razonadores (Nemotron/GLM) no cortan el resumen ni caen en fallback innecesariamente.
- A/B en `medir.js 5` (`firma`, `lentas`, `edicion`, `shell`) con y sin `ESCUADRON_SIN_ESTANCAMIENTO=1` y `ESCUADRON_SIN_COMPACTAR=1`.
