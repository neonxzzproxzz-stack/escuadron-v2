# Pendientes, pulidos y bugs — post-pruebas reales (24-12-2026)

Fecha: 2026-12-24  
Estado base: `master` en `c420641` (ya subido a `origin/master` y compilado en Windows).  
Batería local: `npm run todo && npm run construir` en verde — **61 archivos, 1.776 pasan, 7 saltadas**, `ver_codigo` limpio sobre el repo.

Este documento junta **todo lo observado en las pruebas reales** con NVIDIA (`nvidia/nemotron-3.5-super-vl-120b-a12b`), más lo pendiente heredado de `handoff.md`, listo para arrancar una nueva sesión sin tener que re-investigar.

---

## 1. Qué ya quedó hecho y verificado (NO repetir)

- **Pulido post-Fase 3 (`4a9e92a`, sobre `0256261`):**
  - `leer_url` con búsqueda interna (`buscar`) + caché LRU (TTL 5 min, máx. 10 URLs sin `#fragmento`, manteniendo SSRF y permisos por dominio).
  - `explorar` con prompt reforzado (archivos >300 líneas: `esquema: true`/`buscar` + ventanas cortas ~80–120 líneas) y corte limpio por `\n` (`recortarInforme`).
  - Ventana (`src/ventana/filas.ts`, `src/ventana/ventana.ts`): frases naturales para `explorar`, `leer_url` y `memoria` (sin duplicar verbo), `marcar` usando `partesDeLinea`, y sin espacio/`span` vacío en `memoria listar`.
  - Deduplicación de avisos consecutivos idénticos en `nota()` (`signo === "aviso" && !trabajo`).
  - Criterio de RAM actualizado en cabecera y regla de `ver_codigo` de `CLAUDE.md` (sin límite artificial de 4 GB desde Fase 3).
- **Ajustes basados en mediciones reales (`c420641`):**
  - `plan` siempre agrupado con la primera/siguiente herramienta o con `terminar` (`src/bucle.ts`, `src/herramientas.ts`).
  - `MAX_TOKENS` por defecto subido de `8_192` a `32_768` (`src/modelo.ts`, `src/topes.ts`, `README.md`, `pruebas/topes.test.ts`, `pruebas/topes-caras.test.ts`).
  - Fix en `umbralDeTokens` (`src/compactar.ts`): reserva de salida acotada a `Math.min(maxTokensSalida, Math.floor(ventanaTokens * 0.5))` para no colapsar ventanas pequeñas (ej. `ESCUADRON_CONTEXTO=16000`) a `VENTANA_MIN` (`4_000`).

---

## 2. Resumen de mediciones reales (24-12-2026)

Proveedor: `https://integrate.api.nvidia.com/v1` (`ESCUADRON_SIN_OFICIO=1`).

### Disponibilidad de modelos en la cuenta probada
- **`nvidia/nemotron-3-ultra-550b-a55b`:** **404** (`Function ... Not found`).
- **`google/gemma-3-12b-it`:** **404**.
- **`nvidia/nemotron-3.5-super-vl-120b-a12b`:** **200** (~0,5 s ping, `tool_calls` verificados en 1,77 s, caché real `40–71 %`). Usado para las pruebas.
- **Otros 200 (no probados en banco):** `nvidia/nemotron-3.5-lightning-30b-a3b` (350 ms), `poolside/laguna-xs-2.1` (383 ms), `qwen/qwen4-35b-a3b` (576 ms), `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` (1,4 s), `thinkingmachines/inkling-2-small` (11,7 s).
- **Timeout (>25 s):** `moonshotai/kimi-k3.1-pro`, `minimaxai/minimax-m3.1-flash`, `z-ai/glm-5.3-flash`, `stepfun-ai/step-5-preview`.

### Resultados de `medir.js` con `nvidia/nemotron-3.5-super-vl-120b-a12b`

| Tarea | Estado / Variante | Acierta | Pasos (med) | Tokens (med / corridas) | `%cache` | Tiempo | Observación clave |
|---|---|---|---|---|---|---|---|
| `lectura` | A: todo encendido (`N=2`) | 2/2 | 6 | 92.322 *(52.898, 92.322)* | 62 % | 22 s | 0 usos de `explorar`/`leer_url`/`memoria` |
| `lectura` | B1: `SIN_EXPLORAR=1` (`N=2`) | 2/2 | 5 | 74.172 *(52.918, 74.172)* | 60 % | 39 s | Diferencia dentro del ruido con `N=2` |
| `lectura` | B2: `SIN_WEB=1` (`N=2`) | 2/2 | 5 | 73.156 *(73.156, 50.440)* | 61 % | 29 s | Igual |
| `lectura` | B3: `SIN_MEMORIA=1` (`N=2`) | 2/2 | 5 | 72.709 *(51.414, 72.709)* | 61 % | 25 s | Igual |
| `edicion` | Todo encendido (`N=2`) | 2/2 | 6 | 74.559 / 74.609 | 70–71 % | 16–17 s | Índice de `tarifas.js` pesó **13.635 chars**; run 2 cerró con `node -c` sin ejecutar lógica |
| `turnos` | **Antes** de agrupar `plan` (`N=2`) | 2/2 | 9 | 94.741 *(73.144, 94.741)* | 43–57 % | 61 s | Run 2 hizo **4/4 `plan` sueltos** (`4/10` total) |
| `turnos` | **Después** de agrupar `plan` (`N=3`) | 3/3 | **8** | **64.151** *(56.954, 73.910, 64.151)* | 42 % | **39 s** | **`0/19` `plan` sueltos** (−32 % tokens, −36 % tiempo) |
| `firma` | Con `MAX_TOKENS=8_192` (`N=1` diag) | abortada | — | — | — | >7 min | Pasos 1–4 en 11,8 s; **paso 5 cortado por `max_tokens` a los 96,6 s (0 ediciones)** |
| `firma` | Con `MAX_TOKENS=32_768` (`N=1` diag) | timeout 150 s | — | — | — | >150 s | **Paso 5 NO se cortó:** `plan` + **5 `editar_archivo` en paralelo** (5/5 ok en 129,7–130,1 s); `medir.js` cortado por `timeout 300 s` debido al ritmo lento de razonamiento (~250 chars/s) |
| `shell` | Antes de agrupar `plan` (`N=1` diag) | timeout 180 s | — | — | — | >180 s | 3 `plan` sueltos (primero tardó **53,7 s**) + `proceso_lote.js` espera **90 s** |
| `lentas` | No completada | — | — | — | — | — | Cancelada al cortar `shell` |

---

## 3. Prioridad Alta — Pulidos y arreglos con evidencia directa *(100 % RESUELTO el 25-12-2026)*

1. ~~**Modelo por defecto caído (404) en `medir.js` y `afinar.js`**~~ — **RESUELTO (`2f0d95c`)**
   - Confirmado el 25-12-2026 con sonda de 1 token: `nvidia/nemotron-3-ultra-550b-a55b` devolvió `404` y `nvidia/nemotron-3.5-super-vl-120b-a12b` devolvió `200`.
   - Extraída fuente única en `banco/entorno.mjs` (`banco/entorno.d.mts`) con preflight 404 (`comprobarModeloDelBanco`, desactivable con `ESCUADRON_SIN_PREFLIGHT=1`), usada por `medir.js` y `afinar.js` (manteniendo `--ver`/`--olvidar` 100 % offline), y default actualizado a `nvidia/nemotron-3.5-super-vl-120b-a12b` + ejemplos en `CLAUDE.md`.

2. ~~**`esqueleto()` sin tope en los tres ejes (índice demasiado pesado)**~~ — **RESUELTO (`d91ea09`)**
   - Añadidos `TOPE_FILAS_ESQUEMA = 120`, `TOPE_CARACTERES_ESQUEMA = 6_000`, `TOPE_LINEA_ESQUEMA = 140` y `formatearEsquema` en `src/lectura.ts`, compartidos entre la rama regex y la rama Python AST de `Caja.esqueleto()` (`src/caja.ts`), eliminando el chequeo frágil por subcadena (`indice.vacio`).
   - Añadida detección de constantes de nivel superior en `MAYUSCULAS` (`CONST_NIVEL_SUPERIOR`) en `esquema()` para lenguajes de llaves.

3. ~~**`node -c` engaña al freno de verificación de `terminar`**~~ — **RESUELTO (`fe95417`)**
   - Añadidos `esSoloSintaxis` y `clasificarVerificacion` en `src/bucle.ts` (`node -c`/`--check`, `python -m py_compile`/`compileall`, sin falsos positivos tras el script ni en `python -c` o `tsc`).
   - `frenoSinCorrer` explica el comando concreto que solo comprobó sintaxis y permite cerrar en el segundo `terminar` si el encargo solo pedía revisar sintaxis.

4. ~~**Subutilización de `ver_codigo` en `firma` + errores menores de args**~~ — **RESUELTO (`cc52646`)**
   - `formatear()` (`src/lectura.ts`) + `Caja.buscar()` añaden una línea de pista contextual hacia `ver_codigo(que: "referencias", simbolo: ...)` para identificadores en TS/JS/Python con recorte o `>= 4` coincidencias (respetando `ESCUADRON_SIN_VISION=1` y `regex: true`).
   - Descripción de `buscar` en `src/herramientas.ts` ahora sugiere `ver_codigo` dinámicamente solo cuando `!visionApagada()`.
   - Añadido `sugerirRutaCercana` en `src/caja.ts` para `leerArchivo`, `editarArchivo`, `verCodigo` y `resolver` (Windows): rechaza siempre sin auto-corregir y solo sugiere rutas existentes dentro de la caja.

5. ~~**Revisar `silencioPara(32_768) = 1.187 s` (~20 min)**~~ — **RESUELTO (Fase 5A `d14d4d2` + Fase 5B `9a541ef`)**
   - **Fase 5A:** separado `CABECERA_MAX = 300_000 ms` (TTFB/cabeceras) de `silencioMax` (cuerpo) en `despachadorConPlazo`, `timeout` de OpenAI y `vigilar()`, y reiniciado `ultimoByte` en `alAbrir` (`fetchConLatidos`) para que un prefill lento jamás infle `mayorHueco` del vigilante de latidos.
   - **Fase 5B (`[medido, 25-12-2026, directo desde Windows contra NVIDIA]`):** `proxy-medida.mjs` confirmó **Caso B** — 4 respuestas reales (`43,7 s` / 3.754 tokens de salida, `11,5 s`, `2,6 s`, `5,1 s`), **NINGÚN comentario `:`** y `mayorHueco` máximo de **11,5 s** (los `:` de noviembre los ponía el proxy del contenedor). Introducido `SILENCIO_TECHO = 600_000 ms` (10 min para `32_768+`, evitando esperas de 20–79 min) y escape hatch `ESCUADRON_SILENCIO_MAX` (en segundos, 1–7200).

### Validación en vivo post-Prioridad Alta (25-12-2026, `medir.js 2 edicion firma`, `ESCUADRON_SIN_OFICIO=1`, `nvidia/nemotron-3.5-super-vl-120b-a12b`)
- **`edicion`: 2/2 aciertan y cierran** (`6` y `9` pasos, `13–27 s`, `55.814–90.250` tokens, `63–69 %` caché). Índice de `src/tarifas.js`: **`5.104` chars** (antes `13.635`, −63 %). En run 1 el freno `solo_sintaxis` rebotó `node -c src/tarifas.js && echo "Sintaxis OK"` y forzó la ejecución real de `precioConIva(100) === 121`.
- **`firma`: 2/2 aciertan y cierran** (`10` y `11` pasos, `243–244 s`, `7–8` lotes paralelos, `230.561–286.050` tokens, `77–78 %` caché, `ver_codigo×3`). Pista de `ver_codigo` disparada en `buscar("formatearPrecio")` en ambas corridas.
- **Total: 4/4 aciertan (100 %).**

---

## 4. Prioridad Media — Pruebas reales y mejoras del banco

1. **Correr `firma`, `shell` y `lentas` con `c420641` sin timeout corto**
   - `firma` con `nemotron-3.5-super-vl-120b-a12b` necesita >5 min (su razonamiento es largo pero correcto); `shell` necesita >120 s porque `banco/shell/proceso_lote.js` espera **90 s**.
   - Probar también un modelo más rápido disponible en la cuenta (ej. `qwen/qwen4-35b-a3b` o `nvidia/nemotron-3.5-lightning-30b-a3b`) para comparar velocidad vs acierto.

2. **Añadir tareas al banco (`banco/tareas.mjs`) que ejerciten Fase 2 y Fase 3**
   - Hoy las 6 tareas son locales, cortas y JS/TS: `lectura`, `edicion`, `turnos`, `firma`, `shell`, `lentas`. Por eso en `lectura` hubo `0` usos de `explorar`, `leer_url` y `memoria`.
   - Faltan:
     - **Tarea multi-archivo grande** → para medir `explorar` (A/B con `ESCUADRON_SIN_EXPLORAR=1`).
     - **Tarea Python** → para medir `ver_codigo` con AST, `esquema: true` e imports locales.
     - **Tarea TS con error cruzado entre archivos** → hoy `firma` vive en un solo archivo (`src/facturacion.ts`).

3. **Probar en Windows + Edge los cambios de hoy (`4a9e92a` y `c420641`)**
   - Verificar visualmente en Edge: `explorar`, `leer_url` (`consultó <dominio>`), `memoria` (`Guardado en memoria <id>`, `Consultada memoria` sin espacio sobrante) y deduplicación de avisos en `nota()`.
   - Re-probar `leer_url` con `buscar` + caché LRU contra `https://nodejs.org/api/fs.html` buscando `fs.writeFileSync` (referencia anterior: 10 pasos / 447.833 tokens; objetivo: ~1–2 pasos / ~20k tokens).
   - Re-probar `explorar` sobre un subsistema grande de `escuadron-v2` (referencia anterior: 390.463 tokens y recorte en `TOPE_RESUMEN_EXPLORAR`).

4. **Opcional UX:** evento ligero de progreso vivo mientras corre `explorar` (ej. `Explorando · paso 3/8 (4 archivos)` en `src/ventana/espera.ts`), omitido en `4a9e92a` para no tocar contratos ni snapshots.

5. **Medir `afinar.js`** (solo si el usuario lo pide; gasta API; `N=5` o `--n 10` con `--control edicion`).

---

## 5. Prioridad Baja — Bugs abiertos heredados y deuda técnica

### Bugs abiertos documentados en `handoff.md` (§4 y línea 41)
- **(a) Texto + `terminar` repetido en la siguiente respuesta:** `resumenRepiteElTexto` (`src/bucle.ts`) solo compara dentro de la misma respuesta; si el modelo manda texto y llama `terminar` con el mismo texto en el paso siguiente, sale dos veces (vivo y al reabrir; requiere mantener paridad con la prueba guardiana en `pruebas/sesion.test.ts`).
- **(c) `terminar` sin `resumen` (o JSON roto):** en vivo muestra `(sin resumen)` bajo «Hecho», al reabrir no sale nada.
- **Aviso de corte del mismo modelo sin respuesta:** redacción ambigua (`handoff.md:1359`).
- **Notas propias de la ventana (`nota()` fuera de `pintar`):** si falla un renombrado con un turno en marcha, la nota no cierra el pensamiento/prosa abiertos (`handoff.md:41`).
- **Hilos antiguos del 25–27-09** con turno muerto tras cambiar de modelo guardan en `modelo` el que no contestó.

### Deuda documental y de repo
- **`CLAUDE.md` supera 900 líneas** (su propia regla pide ~400): mover historia/justificaciones largas a `docs/porque.md`.
- **`handoff.md` tiene §1–§8 congeladas al 02-11** (mientras la cabecera llega al 24-12) y falta una entrada propia de **Fase 2** en la cabecera.
- **Ramas remotas antiguas:** quedan 34 ramas históricas (`claude/*` y `lateral-colores`) en `origin` además de `master`.
- **Panel de Claude Code en la ventana:** Tareas 3–5 de `docs/superpowers/plans/2026-11-16-sesion-de-claude-code.md`, pendientes de decisión del usuario.
- **Aislamiento de `correr` contra código dirigido:** hoy `node` va por `--permission` y `python` lleva media caja (audit hook); `npm`/`npx`/`tsc`/`vitest` van fuera a propósito.

### Limpieza y seguridad en el equipo del usuario
- **Rotar la API key de NVIDIA** pegada en el chat el 24-12-2026.
- **Archivos `Untracked` en Windows** (cuando ya no se necesiten): `gatito.html`, `tope.txt`, `tope3.txt`, `docs/superpowers/plans/2026-11-16-herramientas-y-motor.md`.
- **Reconciliar `master` local en Windows:** hubo un merge commit local (`49a2390`) antes de traer `c420641`; revisar con `git log --oneline -5` si conviene mantenerlo normal o limpiar en el futuro.

---

## 6. Orden sugerido para la próxima sesión

1. **Corregir `esqueleto()`** (tope en tres ejes + constantes de nivel superior) con pruebas en `pruebas/caja.test.ts` / `pruebas/lectura.test.ts`.
2. **Evaluar y arreglar `node -c` / `--check` en `ejecutaCodigo`** (`src/bucle.ts`) con prueba TDD.
3. **Actualizar modelo por defecto** en `medir.js` / `afinar.js` (si `nemotron-3-ultra-550b-a55b` sigue en 404).
4. **Añadir 1–2 tareas nuevas al banco** (multi-archivo para `explorar` + Python AST) y correr comparativa real (`firma`, `shell`, `lentas`, `explorar`, `python`) usando `ESCUADRON_TRAZAS`.
5. **Validar en vivo en Edge (Windows)** `leer_url` con `buscar`/caché, `explorar` reforzado y textos naturales de `filas.ts`.
6. **Pasada de limpieza documental:** compactar `CLAUDE.md` y sincronizar §1–§8 de `handoff.md`.

---

## Recordatorios útiles para la siguiente sesión
- **Terminal del usuario:** PowerShell (`npm.cmd`, nunca `npm`; `git pull --no-edit origin master` para evitar `vim`).
- **Push:** siempre con un sí explícito del usuario.
- **`ver_codigo` sobre este repo:** lee con `strict: false` (usar `x === null` en vez de `!x || "e" in x`).
- **Dependencias de producción:** mantenerlas en **3** (`openai`, `typescript`, `zod`).
- **Trazas de esta sesión:** quedaron fuera del repo en `scratch/` de la conversación (`trazas-base/` y `trazas-plan/`).
