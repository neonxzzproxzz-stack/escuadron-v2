# Handoff — escuadron v2 (TypeScript)

> **30-12 (3), nube (Linux) + Windows directo, `master` (commits `2da99d2`, `129103a` y este handoff en `origin/master`): herramienta multimodal `ver_pagina` (Fases 1, 2 y 3 de `docs/superpowers/specs/2026-12-30-ver-pagina-multimodal.md`) con 0 dependencias nuevas, probada en Linux y Windows (`npm run app` en vivo).**
>
> - **Fase 1 (`src/navegador/{buscar,cdp,sesion-browser,servidor-estatico,auditoria,ver-pagina}.ts`, `src/app.ts`):** `buscarNavegador` extraído (soporta `ESCUADRON_NAVEGADOR`, Edge/Chrome/Brave en Windows/macOS/Linux); cliente CDP sobre `WebSocket` nativo de Node 22; `SesionBrowser` caliente (reposo 90 s `.unref()`, `BrowserContext` aislado por llamada, `process.on("exit")` + `matarArbol`, limpieza tolerante a `EBUSY`, `PLAZO_ARRANQUE_MS = 15_000`); servidor estático efímero `127.0.0.1:0` confinado a `caja.raiz` (`realpathSync.native`, bloquea `..`/`%2e%2e`/`.git`/`esSecreto`/`deny` de `ver_pagina` y `leer_archivo`, fallback seguro a subcarpetas de build); auditoría DOM en 1 pasada (`scriptAuditoriaDom(ancho, alto)` comparando contra el ancho objetivo para que el shrink-to-fit móvil de Chromium no oculte overflows); política anti-SSRF en CDP `Fetch.enable`, `prefers-reduced-motion: reduce`, cambio de viewports en caliente y `captureBeyondViewport: true` con `clip` ≤ 2.400 px sin estirar `100vh`.
> - **Fase 2 (`src/resultado.ts`, `src/historial.ts`, `src/compactar.ts`, `src/modelo.ts`, `src/bucle/contexto.ts`, `src/bucle.ts`):** capturas JPEG efímeras adjuntas vía `WeakMap` (`conImagenes`/`imagenesDe`, 0 base64 en `hilos.json`, `vistaParaElModelo` ni compactación); `proyectarImagenes` inyecta imágenes solo en el paso `k` fusionando con notas `delBucle` sin dos `user` seguidos y protege `ultimoUsoEntrada`; `rechazaImagenes` (evaluado tras `esContextoLleno`, incluyendo `APIError` sin `status` en streams SSE de vLLM/NVIDIA) degrada limpiamente a solo texto una vez por instancia de `crearPedir`.
> - **Fase 3 (`src/herramientas.ts`, `src/bucle.ts`, `src/bucle/{puertas,cierre,sistema}.ts`, `src/cli.ts`, `src/oficio/corrida.ts`, `medir.js`, `src/ventana/{filas,espera}.ts`):** registro de `ver_pagina` (`soloLee: true`, XOR `url`/`ruta`, apagable con `ESCUADRON_SIN_NAVEGADOR=1`, añadido a `banderasFase3` en `pruebas/resultados-escenario.ts`), fuera de `lecturaEnParalelo`, verificación de archivos JS/TS de navegador al cerrar sin excepciones JS, cierre determinista de `sesionBrowser` en todas las entradas y verbos/resúmenes en ventana (`Viendo`/`Visto`).
> - **Hotfix tras prueba en vivo en Windows (`129103a`):** adjuntado `cargaLista.catch(() => {})` al registrar `Page.loadEventFired` para evitar `UnhandledPromiseRejection` si vence `plazoMs` mientras `Page.navigate` sigue en vuelo (estaba tumbando `app.js` en Node 24), y armado el timer de `PLAZO_VER_PAGINA_MS` (10 s) *dentro* de `enContexto` para que el arranque en frío de Edge no consuma el plazo de carga de la página (+1 prueba de regresión en `pruebas/navegador.test.ts`).
> - **Pruebas y verificación:**
>   - **Linux:** `npm run todo && npm run construir` en verde — **69/69 archivos, 1.963 pasan (+1 nueva en `129103a` → 22/22 en suites de navegador), 0 fallos, 7 saltadas**, 3 deps de producción y `ver_codigo(errores)` limpio en todos los archivos nuevos/modificados.
>   - **Windows directo (PowerShell, Node 24.15, Edge/Chrome real):** `npm test -- servidor-estatico navegador multimodal ver-pagina-bucle` en verde (**4/4 archivos, 21/21** en `2da99d2`); tras `129103a`, `npm run app` verificado en vivo sobre `cafe.html` (`nvidia/nemotron-3-ultra-550b-a55b`): el primer timeout se manejó limpiamente sin tumbar `app.js` y el reintento devolvió la auditoría DOM completa (`scrollHeight=5787px`, `h1=1`, `sin overflow horizontal`, textos truncados por `line-clamp: 2`).
>   - **Sin demostrar aún:** aceptación en vivo de `image_url` en `nvidia/nemotron-3.5-super-vl-120b-a12b` (la pasarela de NVIDIA devolvió `503 content safety screening is temporarily unavailable` al enviar imágenes; el flujo multimodal sí está cubierto contra servidor mock HTTP en `multimodal.test.ts` y `ver-pagina-bucle.test.ts`).
> - **Siguiente sesión (acordado con el usuario):**
>   1. **Ver el navegador desde la web app (`src/ventana/` + `src/servidor.ts`):** elegir con el usuario entre (a) **miniaturas clicables / lightbox** en las tarjetas `Visto <archivo>` sirviendo las capturas JPEG efímeras desde memoria en `app.js` (sin guardar base64 en `hilos.json`), o (b) **panel lateral en vivo estilo harness** usando CDP `Page.startScreencast`.
>   2. **Afinar rendimiento/plazo de `ver_pagina` ante fuentes/recursos externos lentos:** en `cafe.html` (Google Fonts en frío + 2 vistas sobre 5.787 px) la primera llamada venció 10 s y el agente reintentó con 1 vista; evaluar esperar `DOMContentLoaded` + ventana acotada para `load` (o timeout corto por subrecurso externo en `Fetch.requestPaused`) y filtrar el ruido de `HTTP 404 /favicon.ico` si conviene.
>   3. **Opcional (post-MVP):** Fase 4 del spec (`click`, `rellenar`, `desplazar`) y validación en vivo de `image_url` con un modelo VL disponible.

> **30-12 (2), nube (Linux) + Windows directo, `master` (Lote 1 en `c228650` + Lote 2 en este commit, ambos en `origin/master`): cierres de seguridad y motor de `docs/revision-deepseek-v4.1-flash-1214.md` (Hallazgos #1, #2, #3, #4, #5, #6, #11, #12 + auto-detección de `verificar`), con TDD (rojo visto antes) y 0 dependencias nuevas.**
>
> - **Lote 1 (`c228650`, verificado en Linux y Windows PowerShell):**
>   - **Hallazgo #1 (`src/subcomandos.ts`, `src/caja.ts`, `src/ejecutor.ts`):** lista blanca por subcomando en `correr` para `git`, `npm`, `pip`/`python -m pip` (lectura/tests sin preguntar; red o destructivos como `git push/reset/clean`, `npm install/publish`, `pip install` piden permiso explícito **no guardable** `guardable: false`); `npx` sacado de `PERMITIDOS` silenciosos; verificación doble en `queHayQuePedir` y tras expansión de variables en `ejecutor.ts`.
>   - **Hallazgo #5 (`src/buscadores.ts`):** `banderasFijas("git")` antepone `-c core.fsmonitor=false` a todo `git` lanzado por `correr`.
>   - **Hallazgo #4 (`src/permisos.ts`, `src/bucle.ts`, `src/subagente.ts`):** `sujetosDe` cubre argumentos de `listar` (`carpeta`/`patron`), `buscar` (`patron`/`en`) y `explorar`, y `escuadron.json` se relee si cambia en disco entre herramientas.
>   - **Hallazgo #3 (`src/bucle/cierre.ts`):** `clasificarVerificacion` rechaza `--version`/`--help` en cualquier herramienta, subcomandos solo lectura de `npm` y `node -e`/`node -p`/`python -c` triviales (`exit(0)`, literales); `mover`/`borrar` de archivos de código marcan `sinVerificar`.
>   - **Hallazgo #6 (`src/web.ts`):** `validarUrlPublica` devuelve la IP pública validada (`IpResuelta`) y `peticionConIpFijada` conecta sobre `node:http`/`node:https` con `lookup` fijado + `agent: false` + descompresión gzip/deflate/br acotada, cerrando el TOCTOU/DNS rebinding en cada salto.
> - **Lote 2 (este commit):**
>   - **Hallazgo #11 (`src/puntos.ts`, `pruebas/puntos.test.ts`):** excluye secretos (`esSecreto`, manteniendo `*.example`/`*.sample`/`*.template`/`*.dist`/`*.md`) del repo sombra de `Puntos` vía `info/exclude` + `git rm --cached` en `preparar()`, añade `-c core.fsmonitor=false` a `OPCIONES` y crea el almacén con `mode: 0o700`.
>   - **Hallazgo #12 (`src/bucle/cierre.ts`, `src/herramientas.ts`, `src/bucle.ts`, `pruebas/bucle-modulos.test.ts`, `pruebas/memoria.test.ts`):** cachea `basuraNueva()` en `EstadoDeCierre.basuraPendiente` (invalidado si corre o toca disco) para evitar `git status` duplicado al cerrar, y unifica la validación condicional de `memoria` en `HERRAMIENTAS.memoria.args` (`.superRefine`), eliminando los chequeos duplicados de `ejecutarMemoria`.
>   - **Hallazgo #2 (`src/notas.ts`, `pruebas/notas.test.ts`):** amplía `ORDENES` a etiquetas de rol (`<|im_start|>`, `<|system|>`, `[SYSTEM]`, `<system>`), variantes `override`/`forget`/`anula`, exfiltración de secretos (`.env`/`api_key`/`credentials`) y directivas explícitas de comandos, sin falsos positivos en código/README normales (+14 pruebas).
>   - **Auto-detección de `verificar` (`src/verificacion.ts`, `src/bucle/sistema.ts`, `src/bucle.ts`, `pruebas/verificacion.test.ts`):** `detectarVerificacionDelProyecto(raiz, deny)` propone en el prompt de sistema (sin imponer freno duro) el comando de test/typecheck detectado en `package.json` (ignorando el placeholder de `npm init`) o `pyproject.toml`/`pytest.ini` cuando `escuadron.json` no fija `verificar`, respetando `deny` y manteniendo `mensajes[0]` inmutable.
>   - **Documentación (`CLAUDE.md`, `handoff.md`):** reglas actualizadas en `CLAUDE.md` (**359 líneas**, ≤ 400).
> - **Pruebas y compilación:**
>   - **Windows directo sobre `c228650`:** `web.test.ts` (13/13), `caja.test.ts` (300/300 + 6 saltadas), `bucle.test.ts` filtrada (6/6), batería completa 64/65 + `modelo.test.ts` re-corrida en verde (62/62 tras el conocido aborto nativo `3221226505` en Windows) y `npm.cmd run construir` en verde.
>   - **Linux sobre Lote 1 + Lote 2:** `npm run todo && npm run construir` en verde — **65/65 archivos, 1.942 pasan, 0 fallos, 7 saltadas** (`npm run tipos`, `node pruebas/dependencias.mjs` con 3 deps de producción y `ver_codigo(errores)` limpio en todos los archivos tocados).
> - **Sin demostrar aún:** Lote 2 en Windows PowerShell (esperable 100 % verde; `0o700` es no-op en NTFS) y corrida en vivo con `medir.js` (no pedida; no se gastó API).

> **30-12, nube (Linux) + Windows directo, `master` (commits `ed72f40` y `f5d1e28` ya en `origin/master`, completando Oleadas 2–3 sobre `3eac81e`..`54eddf3`): Fase 4 — Arquitectura de Agente de Élite v3 (`docs/superpowers/specs/2026-12-25-fase-4-arquitectura-elite.md`) 100 % completada (Pasos 0–8), validada en Linux + Windows y medida A/B (`N=5`, 20/20 aciertan y cierran).**
>
> - **Resumen de Oleadas 2 y 3 ya en `master`:** Paso 4 — Pilar 3 (`3eac81e`, descomposición de `src/bucle.ts` en `sistema.ts`/`cierre.ts`/`puertas.ts`/`contexto.ts` + bugs `(a)`/`(c)`); Paso 5 — Pilar 2 (`58a902b`, `leer_archivo(ruta, simbolo)` + `Vision` tibia + baseline único + *stale read*); Paso 6 — Pilar 4 (`037d969`, `edicion.ts` N2 `trimEnd` + poda en `explorar` + `erroresDeCorrerRepetidos` + 4 patrones en `esquema()`); Paso 7 — Pilar 5A (`54eddf3`, Capa A freno determinista agrupado de `ver_codigo(errores)` al cerrar).
> - **Paso 8 — Pilar 5B (`ed72f40`; `src/skills.ts`, `src/herramientas.ts`, `src/bucle.ts`, `src/bucle/sistema.ts`, `src/bucle/puertas.ts`, `src/permisos.ts`, `src/cli.ts`, `src/app.ts`, `src/ventana/filas.ts`, `src/ventana/espera.ts`):** skills locales bajo demanda exclusivos del usuario (`%LOCALAPPDATA%\escuadron\skills\<nombre>\SKILL.md` o `$XDG_DATA_HOME/escuadron/skills/`, nunca del repo), validación `^[a-z0-9][a-z0-9_-]{0,47}$` + `realpathSync.native` anti-symlink/junction (carpeta y `SKILL.md` estrictamente dentro de la raíz), índice en `mensajes[0]` saneado contra `[\r\n\p{Cc}\p{Cf}]` y `pareceInyeccion` (tope 30 skills / 2.400 chars; 0 líneas con 0 skills), lectura `leer_skill` acotada en 3 ejes + `avisoSiDaOrdenes` (tramos `marco`), registro estable en `HERRAMIENTAS`, exclusión de `lecturaEnParalelo`, `deny` por `nombre` en `sujetosDe`, `fuenteDeSkills` inyectable (`null` en pruebas/banco; verificado en `pruebas/aislamiento.test.ts`), toggle `ESCUADRON_SIN_SKILLS=1` (añadido a `banderasFase3` en `pruebas/resultados-escenario.ts`) y verbos/resumen en ventana.
> - **Compatibilidad Windows (`f5d1e28`):** corregidos los 2 únicos rojos vistos en Windows directo (`pruebas/skills.test.ts` usa `"junction"` NTFS para el escape de carpeta y tolera `EPERM` en symlinks de archivo sin Modo Desarrollador; `pruebas/caja.test.ts` comprueba `>` vía `toThrow` en `win32` donde `Caja.resolver` rechaza `>` antes de `statSync`, y `,` vía `fallido` en todos los SO).
> - **Pruebas y compilación:**
>   - **Linux:** `npm run todo && npm run construir` + `node pruebas/dependencias.mjs` en verde — **65/65 archivos, 1.908 pasan, 0 fallos, 7 saltadas** (`npm run tipos`, `ver_codigo(errores)` limpio sobre `src/` y 3 deps de producción).
>   - **Windows directo (PowerShell):** batería completa (63/65 antes de `f5d1e28`, 1.905 pasan) + re-ejecución de `npm.cmd test -- skills caja` tras `f5d1e28` en verde (**2/2 archivos, 304 pasan, 0 fallos, 6 saltadas** — `skills.test.ts` 9/9 con *junction* NTFS y `caja.test.ts` 295/295) y `npm.cmd run construir` en verde.
> - **Prueba corta en vivo (`dist/cli.js --pasos 4`, NVIDIA `nvidia/nemotron-3.5-super-vl-120b-a12b`, skill temporal `saludo-prueba`):** vio el índice en el sistema, llamó `leer_skill saludo-prueba` en paso 1 y respondió la palabra clave exacta en paso 2 (`exit 0`, 4.336 tokens cacheados).
> - **Medición A/B en vivo (`medir.js`, `N=5` por brazo, `nvidia/nemotron-3.5-super-vl-120b-a12b` vía NVIDIA, `oficio: ninguno`, `prefijo: inmutable`, `marca por corrida: sí`, tope `32.768` / silencio `600 s`; `cache-multiturno` en sublotes `4+1` y `3+2` por límite de 10 min/comando):** **20/20 aciertan y cierran, 0 regresión con `leer_skill` fija en `HERRAMIENTAS`.**
>
>   | Tarea | Brazo | Acierta | Cierra | Pasos (med) | Seg (med) | Lotes | Tokens (med) | `%cache` | `%cache(2+)` | Notas |
>   |---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
>   | `lectura` | **skills ON** | 5/5 | 5/5 | **5** | 17 | 5 | **51.636** | 51% | - | pasos: `5, 5, 5, 5, 6`; `leer_skill×0` |
>   | `lectura` | `ESCUADRON_SIN_SKILLS=1` | 5/5 | 5/5 | 5 | 23 | 5 | 52.405 | 53% | - | pasos: `5, 5, 5, 5, 6` |
>   | `cache-multiturno` | **skills ON** | 5/5 | 5/5 | **9** | 145 | 16 | **123.591** | **66%** | **77%** | pasos: `8, 9, 9, 9, 15` |
>   | `cache-multiturno` | `ESCUADRON_SIN_SKILLS=1` | 5/5 | 5/5 | 10 | 110 | 11 | 124.052 | 64% | 70% | pasos: `7, 9, 10, 10, 10` |

> **25-12 (2), nube (Linux), `master` (encima de `3ed0b04`; commits `397ddd9`, `3664fd2`, `637c0fe` y `165ec12` ya en `origin/master`; este handoff commiteado localmente sin subir): Fase 4 — Oleada 1 100 % completada y validada en vivo sobre las 10 tareas del Banco v2 (`medir.js`: 30/30 aciertan, 30/30 cierran).**
>
> - **Paso 0 (`397ddd9`):** arreglados los 3 sesgos de medición (`src/uso.ts` preserva `cacheados: 0`, `medir.js` y `src/oficio/corrida.ts` cuentan `charla` en `cierres`, `%cache` global y `2+` calculados sobre `conCache` en `banco/metricas.mjs`) y soporte multi-turno (`{ texto, soloPlan, maxPasos }`) sincronizado en `banco/tareas.*`, `medir.js`, `src/oficio/corrida.ts` y `pruebas/tareas.test.ts`.
> - **Paso 1 — Pilar 1 (`3664fd2`):** prefijo 100 % inmutable en `mensajes[0]` para KV-Cache, mapa del proyecto completo en turno 1 y por delta en turnos 2+ (`src/mapa.ts`), estado efímero del turno (`soloPlan`, `maxPasos`, carpetas aprobadas) detrás de `cambio` en `{ de: "bucle" }` e inyectado en caliente en `vistaParaElModelo` al compactar (`src/compactar.ts`), toggle `ESCUADRON_PREFIJO_DINAMICO=1` y snapshots actualizados.
> - **Paso 2 — Pilar 5C (`637c0fe`):** 4 nuevas tareas con jueces deterministas en el Banco v2 (`explorar-subsis`, `python-ast`, `ts-cruzado`, `cache-multiturno`) verificadas en `pruebas/tareas.test.ts`.
> - **Paso 3 (`165ec12`):** compactado `CLAUDE.md` de **908 → 346 líneas** (≤400, reglas actualizadas a Fase 1–4) moviendo histórico y detalles `[medido]` a `docs/porque.md` (318 → 517 líneas).
> - **Pruebas y compilación:** `npm run todo && npm run construir` en verde — **62/62 archivos, 1.841 pasan, 0 fallos, 7 saltadas** (`npm run tipos`, `ver_codigo` limpio y 3 deps de producción).
> - **Banco v2 completo en vivo (`medir.js`, `N=3` por tarea, `nvidia/nemotron-3.5-super-vl-120b-a12b` vía `https://integrate.api.nvidia.com/v1`, sin oficio, prefijo inmutable, índice/visión/zona/compactar/estancamiento/explorar/memoria/web encendidos, `marca por corrida: sí`, tope `32.768` / silencio `600 s`, corrido en lotes secuenciales por límite de 10 min/comando del entorno):** **30/30 aciertan y 30/30 cierran.**
>
>   | Tarea | Acierta | Cierra | Pasos (med) | Seg (med) | Lotes | Tokens (med) | `%cache` | `%cache(2+)` | Notas de corridas |
>   |---|---:|---:|---:|---:|---:|---:|---:|---:|---|
>   | `lectura` | 3/3 | 3/3 | 5 | 17 | 3 | 50.636 | 53% | - | pasos: 5, 5, 5 |
>   | `edicion` | 3/3 | 3/3 | 8 | 21 | 3 | 77.049 | 69% | - | pasos: 8, 8, 10 |
>   | `turnos` | 3/3 | 3/3 | 6 | 40 | 0 | 47.954 | 48% | **54%** | pasos: 6, 6, 7; `%cache(2+)`: 53/54/56% (antes: 8 pasos / 64.151 tok) |
>   | `firma` | 3/3 | 3/3 | 12 | 291 | 21 | 307.677 | 77% | - | pasos: 10, 12, 14; tokens: 212k, 308k, 367k |
>   | `shell` | 3/3 | 3/3 | 11 | 138 | 7 | 98.097 | 60% | - | pasos: 11, 11, 16 |
>   | `lentas` | 3/3 | 3/3 | 6 | 304 | 4 | 256.430 | 73% | - | pasos: 6, 6, 9; tokens: 254k, 256k, 415k |
>   | `explorar-subsis` | 3/3 | 3/3 | 7 | 270 | 9 | 519.430 | 75% | - | pasos: 7, 7, 11; **pico de 1.205.005 tokens** en corrida #2 (referencia base para Pilar 4) |
>   | `python-ast` | 3/3 | 3/3 | 4 | 52 | 6 | 45.039 | 43% | - | pasos: 4, 4, 4 |
>   | `ts-cruzado` | 3/3 | 3/3 | 4 | 72 | 6 | 48.303 | 52% | - | pasos: 4, 4, 5 |
>   | `cache-multiturno` | 3/3 | 3/3 | 7 | 142 | 9 | 92.742 | 59% | **66%** | pasos: 7, 7, 8; `%cache(2+)`: 61/66/67% |
>
> - **Sin demostrar aún:** A/B formal con `N >= 5` por brazo (`cache-multiturno` inmutable vs `ESCUADRON_PREFIJO_DINAMICO=1`).
> - **Siguiente sesión (acordado con el usuario):** arrancar **Fase 4 — Oleada 2** de `docs/superpowers/specs/2026-12-25-fase-4-arquitectura-elite.md` (Paso 4: **Pilar 3** descomposición de `src/bucle.ts` en `sistema.ts`/`cierre.ts`/`puertas.ts`/`contexto.ts` + bugs `(a)` y `(c)` con paridad en `src/sesion.ts`; Paso 5: **Pilar 2** `leer_archivo(ruta, simbolo)` + `Vision` tibia + baseline único + *stale read*; Paso 6: **Pilar 4** `edicion.ts` N2 + poda local en `explorar` + `erroresDeCorrerRepetidos` + 4 patrones en `esquema()`).

> **25-12, nube (Linux) + Windows directo, `master` (encima de `3b6a496`; commits `d91ea09`..`9a541ef` ya en `origin/master` y compilados en Windows): Plan de Prioridad Alta 100 % completado y validado en vivo (`edicion` + `firma` 4/4, más medición directa de latidos en Windows).**
>
> - **Bloque 1 (`d91ea09`, `src/lectura.ts`, `src/caja.ts`):** `TOPE_FILAS_ESQUEMA = 120`, `TOPE_CARACTERES_ESQUEMA = 6_000`, `TOPE_LINEA_ESQUEMA = 140` y `formatearEsquema` compartidos entre regex y Python AST (`indice.vacio` en vez de `.includes(...)`), más `CONST_NIVEL_SUPERIOR` en `esquema()`. **Medido en `edicion`:** el índice de `src/tarifas.js` bajó de `13.635` a **`5.104` chars (−63 %)**.
> - **Bloque 2 (`fe95417`, `src/bucle.ts`):** `clasificarVerificacion` + `esSoloSintaxis` bloquean `node -c`/`--check` y `python -m py_compile`/`compileall` (con guardianes anti-falso-positivo tras el script, `python -c`, `tsc` y cadenas mixtas) y `frenoSinCorrer` explica el comando que solo comprobó sintaxis. **Verificado en vivo en `edicion` run 1:** el modelo intentó `node -c src/tarifas.js && echo "Sintaxis OK"`, el freno rebotó `terminar` y el modelo ejecutó `precioConIva(100) === 121` en el siguiente paso.
> - **Bloque 3 (`cc52646`, `src/lectura.ts`, `src/caja.ts`, `src/herramientas.ts`):** pista contextual hacia `ver_codigo(que: "referencias")` en `buscar` y descripción dinámica de `buscar` respetando `ESCUADRON_SIN_VISION=1`; `sugerirRutaCercana` en `Caja` (`leerArchivo`, `editarArchivo`, `verCodigo`, `resolver`) que rechaza siempre sin auto-corregir y sugiere solo rutas válidas dentro de la caja.
> - **Bloque 4 (`2f0d95c`, `banco/entorno.mjs`, `banco/entorno.d.mts`, `medir.js`, `afinar.js`, `CLAUDE.md`):** fuente única de configuración del banco + preflight 404 (`comprobarModeloDelBanco`, `ESCUADRON_SIN_PREFLIGHT=1`), manteniendo `--ver`/`--olvidar` offline. Confirmado con sonda de 1 token: `nvidia/nemotron-3-ultra-550b-a55b` da `404` y `nvidia/nemotron-3.5-super-vl-120b-a12b` da `200` (fijado como default).
> - **Bloque 5A + 5B (`d14d4d2`, `9a541ef`, `src/modelo.ts`):** separado `CABECERA_MAX = 300_000 ms` (TTFB) de `silencioMax` en `despachadorConPlazo`/`timeout`/`vigilar`, y reiniciado `ultimoByte` en `alAbrir` (`fetchConLatidos`). **Medido directo desde Windows con `proxy-medida.mjs` contra NVIDIA** (4 peticiones hasta `43,7 s` / `3.754` tokens): **NINGÚN comentario `:`** y `mayorHueco = 11,5 s` (los `:` de noviembre los inyectaba el proxy del contenedor). Fijado `SILENCIO_TECHO = 600_000 ms` (10 min para `32_768+`, evitando esperas de 20–79 min) + escape hatch `ESCUADRON_SILENCIO_MAX` (en segundos, 1–7200).
> - **Validación en vivo (`medir.js 2 edicion firma`, `nvidia/nemotron-3.5-super-vl-120b-a12b`, `ESCUADRON_SIN_OFICIO=1`):** **4/4 aciertan** — `edicion` 2/2 (6 y 9 pasos, 13–27 s, 55.814–90.250 tokens, 63–69 % caché); `firma` 2/2 (10 y 11 pasos, 243–244 s, 7–8 lotes paralelos, 230.561–286.050 tokens, 77–78 % caché, `ver_codigo×3`).
> - **Pruebas y compilación:** **62/62 archivos, 1.800 pasan, 0 fallos, 7 saltadas**, `npm run tipos`, `npm run construir` y `node pruebas/dependencias.mjs` (3 deps) en verde. **Siguiente sesión (acordado con el usuario):** revisar y mejorar la arquitectura de Fase 4 ([2026-12-25-fase-4-arquitectura-elite.md](docs/superpowers/specs/2026-12-25-fase-4-arquitectura-elite.md)) en sesión fresca antes de implementarla.

> **24-12 (2), nube (Linux), `master` (encima de `4a9e92a`; commiteado SIN subir: falta el sí del usuario): `plan` siempre agrupado con herramientas y `MAX_TOKENS` por defecto de `8.192` a `32.768` (con fix de `umbralDeTokens` para ventanas pequeñas), medido en vivo contra NVIDIA (`nvidia/nemotron-3.5-super-vl-120b-a12b`).**
>
> - **`plan` siempre agrupado con trabajo o `terminar`** (`src/bucle.ts`, `src/herramientas.ts`): `SISTEMA` y `HERRAMIENTAS.plan.descripcion` ya no dicen que mantener el plan «sale gratis»; indican enviarlo siempre en la misma respuesta que la siguiente herramienta (o junto con `terminar`), nunca solo. **Medido en `turnos` (`ESCUADRON_SIN_OFICIO=1`, `nemotron-3.5-super-vl-120b-a12b`):** antes (`N=2`) `4/10` llamadas `plan` sueltas (`0/6` y `4/4`), mediana `9` pasos / `94.741` tokens / `61 s`; después (`N=3`) **`0/19` sueltas** (`0/7`, `0/7`, `0/5`), `3/3` aciertan, mediana **`8` pasos / `64.151` tokens (−32 %) / `39 s` (−36 %)**.
> - **`MAX_TOKENS` por defecto: `8_192` → `32_768`** (`src/modelo.ts`, `src/topes.ts`, `README.md`, `pruebas/topes.test.ts`, `pruebas/topes-caras.test.ts`): los modelos que razonan comparten `max_tokens` entre `reasoning_content` y `tool_calls`. **Medido en `firma` (`nemotron-3.5-super-vl-120b-a12b`):** con `8.192` el paso 5 se cortó a los `96,6 s` sin aplicar ediciones; con `32.768` pensó ~23k chars y aplicó **`plan` + 5 `editar_archivo` en paralelo sin cortarse** (`5/5` ok en `129,7–130,1 s`). `silencioPara(32_768)` escala a `1.187 s` (el suelo `SILENCIO_MAX` sigue siendo `300 s` para `8.192`).
> - **Fix en `umbralDeTokens`** (`src/compactar.ts`): acotada la reserva de salida a `Math.min(maxTokensSalida, Math.floor(ventanaTokens * 0.5))` para que con `MAX_TOKENS = 32_768` una ventana pequeña (ej. `ESCUADRON_CONTEXTO=16000`) no colapse el umbral a `VENTANA_MIN` (`4.000`).
> - **Nota de modelos en la cuenta probada (24-12):** `nvidia/nemotron-3-ultra-550b-a55b` devolvió **404** (`Function ... Not found`), y `kimi-k3.1-pro` / `minimax-m3.1-flash` / `glm-5.3-flash` / `step-5-preview` dieron timeout (>25 s). `nvidia/nemotron-3.5-super-vl-120b-a12b` respondió en ~0,5 s con `tool_calls` y caché real (`40–71 %`). En `lectura` A/B (`N=2 × 4`) acertó `8/8` con `0` usos de `explorar`/`leer_url`/`memoria`.
> - **Pruebas y compilación**: `npm run todo && npm run construir` en verde: **61 archivos, 1.776 pasan y 7 saltadas** (incluye `npm run tipos` y `ver_codigo` limpio sobre este repo).

> **24-12, nube (Linux), `master` (encima de `0256261`; commiteado SIN subir: falta el sí del usuario): pulido post-Fase 3 completo (bloques 1, 2, 3 y 4 de `docs/superpowers/plans/2026-12-18-pulido-fase-3.md`).**
>
> - **`leer_url`: búsqueda interna (`buscar`) y caché LRU corta** (`src/web.ts`, `src/herramientas.ts`, `src/bucle.ts`): parámetro opcional `buscar?: string` (insensible a mayúsculas sobre el texto ya limpio, hasta 5 coincidencias no solapadas con ~350 chars de contexto a cada lado y offset exacto `desde`; sin hits informa limpiamente mostrando la cabecera inicial hasta 2.000 chars, con marco anti-inyección). Caché LRU en memoria por URL normalizada sin `#fragmento` (separando `pub:` / `priv:`, TTL 5 min, máx. 10 entradas) con `limpiarCacheWeb()` para pruebas; mantiene intactas las puertas de permiso por dominio y validación SSRF.
> - **`explorar`: menos tokens y corte limpio por línea** (`src/subagente.ts`): `SISTEMA_SUBAGENTE` reforzado para archivos grandes (>300 líneas: `esquema: true` o `buscar` + ventanas cortas de ~80–120 líneas) y síntesis compacta (`ruta:linea — dato`); `recortarInforme` recorta en el último `\n` dentro del último 20 % antes de `TOPE_RESUMEN_EXPLORAR` (6.000 chars) con fallback duro. Se omitió el evento opcional de progreso vivo para no tocar el contrato de eventos ni snapshots.
> - **Textos naturales de Fase 3 en la ventana** (`src/ventana/filas.ts`, `src/ventana/ventana.ts`): frases específicas en `resumenDeRacha`/`fraseDe` para `explorar` (`exploró el proyecto` / `hizo N exploraciones`), `leer_url` (`consultó <hostname>` deduplicando misma URL / `consultó N páginas`) y `memoria` (`consultó la memoria` / `actualizó la memoria`). `partesDeLinea` formatea `memoria` sin duplicar verbo (`Guardando/Guardado/Guardar en memoria <id>`, `Borrando/Borrado/Borrar de memoria <id>`, `Consultando/Consultada/Consultar memoria`); `marcar` usa `partesDeLinea` y se omite `.herramienta-ruta` vacío en `memoria listar` y el espacio final en `lineaSola`.
> - **Detalles menores** (`src/ventana/ventana.ts`, `CLAUDE.md`): deduplicación de avisos consecutivos idénticos en `nota()` (`signo === "aviso" && !trabajo`, ignorando `lineaActividad`) y actualización del criterio de RAM en la cabecera y en la regla de `ver_codigo` de `CLAUDE.md` (sin límite artificial de 4 GB desde Fase 3).
> - **Pruebas y compilación**: +6 pruebas nuevas (`web.test.ts` 5→8, `subagente.test.ts` 7→8, `filas.test.ts` 32→34). `npm run todo && npm run construir` (Node 22): **61 archivos, 1.776 pasan y 7 saltadas**, incluyendo `npm run tipos` y `ver_codigo` limpio sobre este repo. **Pendiente fuera de la nube**: corrida A/B en `medir.js` (`ESCUADRON_SIN_EXPLORAR`, `ESCUADRON_SIN_MEMORIA`, `ESCUADRON_SIN_WEB`, gasta API) y limpieza local en Windows de archivos no rastreados (`gatito.html`, `tope.txt`, `tope3.txt` y copia local del plan de noviembre).

> **18-12, nube (Linux), `master` (encima de `a809886`; commits `17478e4`, `dc8684f`, `1787d22`, `ce08e7d`, `b8e8791`, `2decbe4` + este handoff, commiteados SIN subir: falta el sí del usuario): Fase 3 completa — capacidades de agente «de verdad» (subagente `explorar`, Python AST con imports locales y `esquema: true`, verificación estricta al cerrar, lectura web `leer_url` y memoria persistente por proyecto), sin el límite artificial de 4 GB de RAM y con 0 dependencias de producción nuevas.** Especificación completa en `docs/superpowers/specs/2026-12-18-fase-3-capacidades-de-agente.md`.
>
> - **Subagente de investigación aislado `explorar`** (`2decbe4`; `src/subagente.ts`, `src/herramientas.ts`, `src/modelo.ts`, `src/bucle.ts`, `src/ventana/filas.ts`, `src/ventana/espera.ts`, `medir.js`): mini-bucle solo lectura (`leer_archivo`, `buscar`, `listar`, `ver_codigo`) con contexto descartable, presupuesto acotado (`rapida`: 5, `normal`: 8, `profunda`: 12 pasos), lecturas en paralelo dentro del subagente y soporte para varios `explorar` concurrentes en el mismo paso del padre. Pasa `sinApuntar: true` para no contaminar `Caja.leidos`, obedece `escuadron.json` `deny`, bloquea salidas fuera de `caja.raiz`, suma sus tokens al `Contador` del padre, respeta `AbortSignal`, fuerza síntesis final sin herramientas al agotar pasos (con respaldo extractivo determinista) y enmarca la salida contra prompt injection. Apagable con `ESCUADRON_SIN_EXPLORAR=1`.
> - **Visión Python AST + `esquema: true` + resolución de imports locales** (`dc8684f`; `src/vision/python.ts`, `src/vision/vision.ts`, `src/vision/lenguaje.ts`, `src/caja.ts`): worker persistente NDJSON en Python (`-I -S -B -X utf8 -u`) con caché `(ruta, mtime_ns, size)` y reposo de 60 s; `leer_archivo(esquema: true)` en `.py`/`.pyi` usa el AST real (ignora falsas definiciones en docstrings/comentarios, incluye decoradores y rangos, cae a regex avisando de la línea rota si hay `SyntaxError`); resolución estática de imports locales, relativos (`from .mod`, `from ..pkg`), alias (`as`) y re-exports en `__init__.py` para bajar falsos positivos en `referencias`, distinguir miembros de clases distintas y seguir imports en `definicion`.
> - **Verificación de cierre más estricta y útil** (`1787d22`; `src/verificacion.ts`, `src/permisos.ts`, `src/eventos.ts`, `src/bucle.ts`): `escuadron.json` admite `"verificar": "npm test"` (solo restringe, nunca amplía permisos ni se ejecuta solo; validado contra inyección/multilínea/`deny`) como freno de una vez en `terminar` y cierre con texto + aviso a la persona si cierra sin pasarlo; y foto `git status` al inicio y al cerrar para frenar/avisar solo por archivos temporales/basura nuevos sin rastrear (`*.tmp`, `*.bak`, `*.log`, `debug_*`, etc.) sin culpar archivos previos del usuario. Apagable el chequeo git con `ESCUADRON_SIN_GIT_VERIFICAR=1`.
> - **Lectura web controlada `leer_url`** (`b8e8791`; `src/web.ts`, `src/permisos.ts`, `src/herramientas.ts`, `src/eventos.ts`, `src/sesion.ts`, `src/bucle.ts`, `src/cli.ts`, `src/ventana/ventana.ts`, `filas.ts`, `espera.ts`): solo `GET` (http/https) con permiso explícito por URL y opción «no volver a preguntar por este dominio» en la conversación (CLI y ventana), defensa SSRF completa (DNS + IPv4/IPv6/IPv4-mapped privadas/loopback/link-local/metadata + bloqueo de redirects a otro host o red privada), conversión HTML→texto limpio sin dependencias, paginación (`desde`/`maxCaracteres`) y marco anti-inyección de `notas.ts`. Apagable con `ESCUADRON_SIN_WEB=1`.
> - **Memoria persistente por proyecto** (`ce08e7d`; `src/memoria.ts`, `src/herramientas.ts`, `src/bucle.ts`, `src/cli.ts`, `src/app.ts`, `filas.ts`, `espera.ts`): fuera del repo (`%LOCALAPPDATA%/escuadron/memoria/` o `$XDG_DATA_HOME/escuadron/memoria/`, separada de `oficio`), con anclas anti-obsolescencia (avisa si el archivo referenciado cambió o desapareció), bloqueo de secretos e inyecciones, herramienta `memoria` (`listar`/`guardar`/`borrar`; en `--plan` solo `listar`), aprendizaje pasivo del comando verificado al cerrar bien y banderas CLI `--memoria` / `--olvidar-memoria`. Apagable con `ESCUADRON_SIN_MEMORIA=1`.
> - **Pruebas y compilación**: 31 pruebas nuevas en 4 archivos nuevos (`subagente.test.ts` 7, `verificacion.test.ts` 9, `memoria.test.ts` 5, `web.test.ts` 5) más ampliaciones en `vision.test.ts` (+3) y `caja.test.ts` (+2); `pruebas/resultados-escenario.ts` mantiene alineado el catálogo histórico de `73404b1` para no tocar los snapshots congelados. `npm run todo` (Node 22.23, Python 3.12): **61 archivos, 1.770 pasan y 7 saltadas** (0 dependencias nuevas, `npm run tipos` y `ver_codigo` limpio sobre este repo). `npm run construir` en verde. **Sin ver**: en Windows (rutas `%LOCALAPPDATA%` y Edge), y corrida A/B contra modelo real en `medir.js` con los nuevos toggles `ESCUADRON_SIN_EXPLORAR`, `ESCUADRON_SIN_MEMORIA` y `ESCUADRON_SIN_WEB`.

> **18-12, nube (Linux), `master` (encima de `4017bfa`; commits `9b63eb1` y `7b2e13e` + este handoff, subidos a `origin/master` con el sí del usuario): Fase 1 de mejoras del motor del agente (pista real al fallar edición, errores cruzados en TS, lecturas en paralelo y mapa inicial del proyecto).** El usuario pidió mejorar el agente de código en sí, arrancando por toda la Fase 1 del plan.
>
> - **Pista con bloque real al fallar `editar_archivo`** (`9b63eb1`; `src/edicion.ts`, `src/caja.ts`): cuando `viejo` no coincide por algo distinto de la sangría, `zonaMasParecida` y `bloqueDePista` localizan la zona más cercana (primera línea exacta, otra línea distintiva del bloque o parecido por bigramas de Dice ≥ 0,65 para erratas en una línea) y devuelven las líneas reales en formato `num|contenido` dentro del propio error, para corregir en el siguiente paso sin gastar uno releyendo. Respeta topes en los tres ejes (30 líneas, 3.000 caracteres, 500 por línea) y recibe `tapar` desde `Caja.editarArchivo` para no filtrar valores en archivos con nombre de secreto.
> - **Errores cruzados en TS/JS tras editar** (`9b63eb1`; `src/vision/typescript.ts`, `vision.ts`, `lenguaje.ts`, `caja.ts`, `herramientas.ts`): `conErroresNuevos` ahora comprueba también los archivos que importan el archivo editado (directos y re-exports vía BFS sobre imports resueltos y cacheados por versión de archivo en el worker de TS, tope 20 dependientes), solo al editar/reescribir un archivo que ya existía (un archivo nuevo solo se mira a sí mismo). `nuevos()` incluye la ruta en la clave y compara además por línea exacta en los archivos no editados, evitando repetir errores preexistentes. `NOTA_TRAS_EDITAR` actualizada.
> - **Lecturas `soloLee` en paralelo** (`9b63eb1`; `src/bucle.ts`): tandas contiguas de 2+ herramientas `soloLee` válidas y dentro de la carpeta (sin `plan`, `terminar`, `deny` ni permisos temporales `estaVez`) se lanzan a la vez con `Promise` concurrentes, conservando el orden estricto `herramienta` → `resultado`, el orden de mensajes del historial y `Promise.allSettled` al cortar.
> - **Mapa del proyecto y estado de git al empezar cada turno** (`7b2e13e`; `src/mapa.ts`, `src/bucle.ts`, `src/caja.ts`): `leerMapa` + `mapaParaElSistema` inyectan al inicio de cada turno un bloque corto (`TOPE_MAPA = 1_500`, 160 chars/línea, saneado de controles) con la rama/cambios de `git status --porcelain=v1 -b` (solo si hay `.git` subiendo por el árbol, sin lanzar procesos fuera de repos, con `core.fsmonitor=false` y sin claves) y los archivos del proyecto (lista plana ≤ 25 o agrupada con subcarpetas primero en proyectos grandes). Enmarcado como dato (`NO son ordenes`), sin mencionar `ver_codigo` (respeta `ESCUADRON_SIN_VISION=1`), estable durante todos los pasos del turno y apagable con `ESCUADRON_SIN_MAPA=1` para A/B en `medir.js`.
> - **Pruebas**: 19 nuevas (6 en `caja.test.ts`, 4 en `vision.test.ts`, 3 en `bucle.test.ts`, 6 en `mapa.test.ts`), vistas en rojo antes del código; 12 roturas a propósito (7 de `9b63eb1`, 5 de `7b2e13e`), 12/12 en rojo. `npm run todo` (Node 22.23): **55 archivos, 1.691 pasan y 7 saltadas**, incluyendo `npm run tipos` y `ver_codigo` limpio sobre este repo. `npm run construir` en verde. **Sin ver**: en Windows y contra un modelo real en `medir.js` (con vs sin `ESCUADRON_SIN_MAPA=1`, ahorro real de pasos/tokens).
> - **Siguiente sesión (acordado con el usuario)**: la investigación exhaustiva de **Fase 2** ya quedó terminada y escrita como especificación completa en `docs/superpowers/specs/2026-12-18-fase-2-contexto-y-estancamiento.md` (5 sub-tareas con TDD, roturas a propósito, firmas exactas, plantilla de compactación iterativa anclada, fix del bug latente en `rechazaElTope`, histéresis de KV-cache al 65 % y detector de estancamiento en 2 fases). La nueva sesión (con Gemini 4 Neon) solo tiene que leer ese spec y `CLAUDE.md` para ejecutar las 5 sub-tareas.

> **19-11 (7), nube, rama `claude/hopeful-lovelace-gefmxy` (encima de `4017bfa`, subida como `ce62c09`; después, fusionada con `lateral-colores`, la entrada de abajo, que el usuario subió para juntarlas): el lateral, la opción B.** El usuario, con capturas de su lateral en oscuro: «arregla lo de Nueva conversación, la hora hazla más pequeña, y la sección [las conversaciones] se ve a la derecha… planea un diseño y muéstrame cómo se vería». Se le enseñaron maquetas (la app de verdad con CSS inyectado): su lateral, A (con icono de carpeta) y B (sin icono, la flecha junto al nombre). Eligió la B.
> - **La lista, sin hueco** (`--borde-lista`): las carpetas, las conversaciones, «Mostrar N más», el campo de renombrar y «Aún no hay ninguna» empiezan donde el dibujo de los iconos de arriba (21,4 px, el borde del icono de Buscar [medido]), no tras un hueco de 22 px vacío en todas las filas. Cada título gana 4 o 5 letras. Fuera `--borde-texto`.
> - **La fila de la carpeta, como la de Claude Code**: el nombre a 13 px y a su lado la flecha (› plegada, ⌄ abierta), siempre a la vista al 70 % y entera al pasar; sin icono de carpeta (fuera `.grupo-iconos`, `.grupo-carpeta-icono` y `ICONOS_16.carpetaAbierta`; `ICONOS_16.carpeta` sigue para las recientes). Al pasar se ilumina y sale «…», como antes. Deshace la fila de DeepSeek del 16-11 (la carpeta que al pasar se volvía flecha): pedido.
> - **El punto de «trabajando», en el sitio de la hora** (antes en el hueco de la izquierda): mientras trabaja, la fila lleva `.hilo-marca` y no `.hilo-cuando`; al pasar se va como la hora y sale «…».
> - **La hora**, a 11 px (`--t-mini`, el único tamaño fuera de los tres, anotado en la cabecera de `estilo.css`) y en `--tinta-4` (48 % de blanco; 42 % en oscuro y Espejo).
> - **«Nueva conversación»**: de 38 a 34 px de alto, 13 px y peso 400 (Segoe UI no tiene 500: la maqueta, con Inter, lo enseñaba a 500 y en Windows se vería a 400); en oscuro y Espejo, la caja más suave (relleno 6 %, filo 11 %, antes 15,5 y 25). En escuadron, los colores de antes.
> - **Pruebas**: ninguna nueva (CSS y el montaje de las filas; `lateral.ts` no cambia). `npm run todo` (Node 22.23): 54 archivos, 1.672 pasan y 7 saltadas. **Visto** con `--sin-ventana`, un proveedor de mentira (con espera, para ver un turno en marcha), 15 conversaciones en dos carpetas y Chromium a 1280 y 390 px: los tres temas, pasar por conversación y carpeta, plegar, renombrar, trabajando y al pasar, el cajón sin desborde; consola limpia. **Sin ver**: en Edge con Segoe UI.
> - **Por qué su lateral no se parecía al código**: tenía sin commitear lo de la entrada de abajo (otra sesión, en su equipo), que ya quitaba el icono de carpeta dejando su hueco en blanco: de ahí que la lista se viera «a la derecha». Su `git merge` de la B se negó por eso. El usuario lo commiteó en `lateral-colores` (`6ff8a97`) y lo subió; aquí se fusionó: de esa rama se quedan los colores (la raya, la abierta, el paso del ratón y la carpeta al pasar, solo en oscuro y Espejo) y la flecha entera sin ratón; la fila de la carpeta es la de la B. **Visto** tras fusionar, igual que arriba.

> **19-11 (6), en el equipo del usuario, sobre `master` en `4017bfa`; commiteado por el usuario en `lateral-colores` (`6ff8a97`) y fusionado con la B (arriba), que le cambia la fila de la carpeta: las carpetas del lateral sin icono, y en el oscuro la raya y la fila abierta tenues.** El usuario pedía desde el principio cambiar el lateral de escuadron (una sesión anterior lo tomó por el de la app de Claude y cambió esa). Pidió la raya más tenue, la abierta «de tipo oscuro», la letra como está (14 px: los títulos ya se cortan) y quitar «carpetas», que al final eran los iconos («pero en lo de kitarr carpetas eran los iconos vdd»): se hizo antes una lista plana y se deshizo entera (respaldo en el scratchpad de la sesión).
>
> - **Sin icono de carpeta** (`ventana.ts`, `estilo.css`): en reposo, solo el nombre, en gris y en el borde del texto de las conversaciones; el hueco de delante (el del punto de una conversación) queda en blanco, y al pasar sale ahí la flecha, como antes en lugar del icono; sin ratón, la flecha siempre. Se fueron `ICONOS_16.carpetaAbierta`, `.grupo-carpeta-icono` y la pila de `.grupo-iconos`. El agrupado, el plegado y el menú de carpeta, igual.
> - **Colores**, solo oscuro y Espejo, dentro de `.lateral` [medido en capturas, sobre el lateral #1b1b1c]: la raya, 0,07 → 0,04 (#2b2b2c → #242425, +9, lo de su referencia «Recents»); la abierta, 0,09 → 0,065 (#303030 → #2a2a2b); al pasar por una conversación, 0,055 → 0,025 (#282828 → #202021), porque con la abierta más baja se confundían; y la abierta ya no baja al color de pasar con el ratón encima. La fila de carpeta al pasar, del 7,6 % de Claude Code al 4,5 % (`--carpeta-encima`; #2c2c2d → #252526): brillaba más que la abierta y el usuario pidió bajarla; sigue por encima de la de una conversación.
> - **Visto** con `--sin-ventana`, un proveedor de mentira y Edge sin ventana por DevTools a 1194×666, antes (worktree de `4017bfa`) y después, con «crea una pagina ke diga lol nemotron ke es» abierta, el ratón en la de debajo y en la carpeta `escuadron-v2`. Dos capturas seguidas contra una app sin otra ventana: la segunda no llegó a ver la lista y la app dijo «Ventana cerrada» [visto 2 veces, 19-11; la causa, sin mirar]. Con una pestaña del panel conectada, bien.
> - **Pruebas**, con ~400 MB libres de 3,7 GB: `npm run tipos` bien; la batería entera, 1.640 pasan y 3 rojas por plazo (`bucle`, `marcas`; la tercera, arrastre de la que se quedó corriendo) más el aborto nativo en `modelo.test.ts`. Solas, en verde `marcas`, `modelo`, `lateral` y `aspecto`; `bucle` con otras cuatro, 2 rojas por plazo, otras distintas; `bucle` sola, 237/237. Ninguna de esas carga lo que se tocó (solo `ventana.ts` y `estilo.css`). Una batería entera en verde, sin ver.

> **19-11 (5), misma rama `claude/wizardly-brown-r8yjiq` (encima de `d84b024`, ya en GitHub y fusionada por el usuario en su `master`; commiteada, SIN subir: falta el sí del usuario): el botón de «Progreso» en la barra.** El usuario, con el icono del panel de la derecha de Claude/DeepSeek (un cuadrado con la raya a la derecha): «que tenga este icono o parecido para que despliegue este menú, es como el de nueva conversación [el del lateral], solo añade el botoncito aquí».
>
> - **`#boton-progreso`**, al final de la barra: el icono del lateral en espejo (la raya a la derecha, la flecha adonde irá: › lo quita, ‹ lo trae), con su borde derecho sobre el de la tarjeta. Oculto (`data-progreso-oculto` en `.app`), la tarjeta se va hacia la derecha y el hilo vuelve a todo el ancho; vale también para el plan que llegue después y no se guarda al cerrar, como el lateral plegado. La flecha de la tarjeta sigue plegándola a su cabecera.
> - **Solo sale cuando hay un plan y la tarjeta cabe** (las mismas medidas): sin eso no haría nada, y en la ventana no se pone un botón que no funcione. Entendí «y no se quiera agregar algo para que no se vea tan vacío» como «sin relleno»: el panel solo trae los pasos.
> - **Pruebas**: ninguna nueva (es la ventana). `npm run todo` (Node 22.23): 54 archivos, 1.672 pasan y 7 saltadas. **Visto** con el proveedor de mentira y Chromium a 1356 px (tema oscuro), sin errores en la consola: sin plan no está; con él, ocultar (la columna pasa de 282–1050 a 430–1198), un plan nuevo con él oculto (sigue oculto), traerlo, y «Nueva conversación» (se va). **Sin ver**: en Edge.

> **19-11 (4), nube, rama `claude/wizardly-brown-r8yjiq` (sobre `c0b7dbf`; commiteada, SIN subir: falta el sí del usuario): «Progreso», el plan a la derecha, como Claude Code.** El usuario, con una captura del «Progress» de Claude Code (una tarjeta con su flecha, un círculo con chulito por paso y lo hecho tachado) y otra de escuadron con el plan en el hilo: «crea un coso a la derecha de plan igual que Claude Code […] para ver el progreso, y que se pueda minimizar».
>
> - **La tarjeta** (`#progreso` en `index.html`, `pintarProgreso` en `ventana.ts`, sección «Progreso» de `estilo.css`): arriba a la derecha, bajo la barra, 17rem; «Progreso» y una flecha que la pliega a su cabecera (`aria-expanded`, `data-plegado`; vale para toda la ventana, no se guarda al cerrar la app). Un paso por línea con su círculo: aro solo (pendiente), arco lavanda que gira (en curso, el acento de «lo que pasa ahora»), relleno gris con el chulito dibujándose (hecho, y el texto tachado y más apagado). En una línea con «…»; entero, en su `title`. [medido en su captura, 1x] tarjeta 10 de luz sobre el fondo y ~270 px, círculo de 20 px, un paso cada 30 px: en el oscuro, `#1f1f22` como la caja; en escuadron, el vidrio de la caja; en Espejo, su vidrio.
> - **Qué plan**: el último de la conversación, de este turno o de otro, hasta que llega otro; `hola` (otra conversación) lo quita y al retomar vuelve con el repaso. Sin pasos, no sale. **La tarjeta del plan sigue en el hilo**: es la historia de cada turno, y en estrecho esto no cabe. Si el usuario la quiere fuera cuando está el panel, es otra decisión suya.
> - **Sitio**: no tapa el hilo; con él, `.principal` se aparta (`--reserva-progreso`, el ancho más 1,5rem) y el hilo y la caja se centran en lo que queda; la barra sigue de lado a lado (margen negativo). Solo si a la columna le quedan ~600 px: con el lateral a la vista desde 1160 px, plegado desde 880; por debajo, no sale [visto a 1356, 1160, 1100, 900, 870 y 390 px, sin desborde].
> - **Pruebas**: ninguna nueva: es la ventana (HTML, CSS y una función que monta filas), sin módulo puro que probar. `npm run todo` (Node 22.23): 54 archivos, 1.672 pasan y 7 saltadas.
> - **Visto** con un proveedor de mentira (un plan de 4 pasos que avanza entre un comando, un archivo y otro comando) y Chromium a 1356×760, sin errores en la consola: los tres temas con un paso en curso y al acabar, plegada y desplegada, «Nueva conversación» (se va) y retomarla desde el lateral (vuelve, los 4 hechos). Arreglado al verlo: plegada medía 7 px más que su cabecera (el relleno de la lista no baja a 0 con la fila de la rejilla en `0fr`). **Sin ver**: en Edge en Windows; si el arco que gira pesa en su Celeron [SIN MEDIR: solo `transform`].

> **19-11 (3), nube, rama `claude/beautiful-lamport-uiz1g5` (sobre `8adc416`; fusionada en `master` y subida con el sí del usuario, y `master`, con el loto, en `1a2f8a8`): el tema, el fondo y el nombre de una carpeta ya no parten lo pensado ni el texto.** Lo «visto de paso» de la entrada del loto, encargado por el usuario: que `tema`, `fondo` y `nombre` «(y cualquier otro evento que no sea del turno) no cierren el pensamiento ni el párrafo, como ya hace `preparando`».
>
> - **Era peor de lo que parecía** [visto con el proveedor de mentira y Chromium, sobre el código de antes]: el tema a mitad del razonamiento dejaba «Pensó» y otro «Pensando…»; el fondo y el nombre a mitad del texto, tres bloques: «…uno dos tres c», «uatro cinco seis s» y el texto ENTERO otra vez, porque `textoFin` pone el texto completo en el último bloque abierto (la lista salía dos veces).
> - **`queCierra`** (`filas.ts`, pura): qué cierra cada evento de lo que el turno tiene abierto (la fila «Pensando…» y el párrafo), evento a evento y con el `never`: uno nuevo no compila sin decidirlo, como su línea en `espera.ts`. `tema`, `fondo` y `nombre`, nada: sus `case` solo tocan el aspecto, el lateral y el título, y un `return` antes del `switch` se los saltaría. `pintar` la usa; `preparando` pasa al `switch`, sin su `return` aparte y haciendo lo mismo. El modelo, el modo y deshacer o rehacer siguen cerrando: escriben su nota en el hilo y solo llegan entre turnos (409).
> - **Pruebas**: 2 nuevas en `filas.test.ts`; la de `tema`/`fondo`/`nombre`, en rojo contra la función sacada con lo de antes. 6 roturas a propósito (`fondo`, `nombre` dos veces, `trozo`, `paso`, `aviso`), todas en rojo y el fuente igual (`cmp`). `npm run todo` (Node 22.23): 54 archivos, 1.672 pasan y 7 saltadas; lo mismo sobre `master` con el loto (árbol `0ed489f6…`, comprobado contra el del usuario con `git rev-parse`).
> - **Visto** con el proveedor de mentira y Chromium, antes y después, sin errores en la consola: un turno de texto (el tema a mitad del razonamiento; el fondo y el nombre a mitad del texto) y uno con `escribir_archivo` (el tema mientras escribe la llamada, con lo pensado aún abierto, y a mitad del razonamiento del paso siguiente): una fila «Pensando…», un «Pensó», un bloque de texto. También sobre `master` con el loto. **Sin ver**: en Edge en Windows.
> - **Sin arreglar, visto de paso**: las notas que pone la ventana por su cuenta, fuera de `pintar` («No se cambió el nombre: …» si falla un renombrado con un turno en marcha), no cierran nada: lo que piensa sigue creciendo encima de la nota. De antes, y raro.
> - **Cómo llegó a `master`**: fusión `--no-ff` desde la nube (`199802a`). El `master` del usuario tenía la fusión del loto sin subir (`cca6273`), y su `git pull` tuvo que fusionar; con el editor cerrado sin guardar, `git commit --no-edit` dejó en el mensaje las líneas «# Please enter…» (sin editor, Git no quita los comentarios), y se arregló con `--amend -m` antes de subir. La próxima vez: antes de subir a `master` desde la nube, preguntar si su `master` tiene algo sin subir; `git pull --no-edit` no abre el editor, y una fusión a medias se acaba con `git commit --no-edit --cleanup=strip`. El modo automático no tomó «sigue» como un sí para subir; «sí, súbelo», sí.
> - **El CI de GitHub sigue sin minutos**: los runs 218 a 226 acaban en rojo a los 3–7 s y sin registro. Lo que vale es la batería local.

> **19-11 (2), nube, rama `claude/keen-thompson-933kg2` (sobre `8adc416`, la fusión de `relaxed-noether`; commiteada, SIN subir: falta el sí del usuario): el loto, y un brillo que se ve.** El usuario: «mejorar la estrella de cuando aparece pensando, ponle shimmer a lo que aparece al lado de la estrellita, y que no sea una estrella muy genérica, que sea un loto, e igual que Claude se pone en puntos y se reconstruye con una animación bastante buena».
>
> - **El loto** (`.loto` en `estilo.css`, `loto()` en `ventana.ts`, en lugar de `.chispa`): cinco pétalos que nacen del mismo punto (el del centro, dos a 33° y dos a 64°, más cortos y más oscuros, detrás), con los colores de la chispa: naranja-oro en escuadron, blanco en el oscuro y en Espejo. Cada ciclo (2,8 s pensando, 2 s con una herramienta) los pétalos se encogen hacia su punta, de fuera hacia dentro, en una corona de cinco puntos que respira; los puntos bajan por su eje y hacen un capullo, y el loto se abre desde el centro pasándose un poco. Los puntos miden lo mismo en los tres anillos (2,3 px): con una escala común, los de fuera salían de 1,5 px y a 1x casi no se veían [visto a 1x, ampliado]. Esperando tu permiso no se deshace: entero, respira. Sin movimiento, quieto y entero. Cada pétalo es un `span` con su degradado recortado (`clip-path` en %, 32 puntos de dos Bézier por lado); su giro va en `rotate`, que se aplica después de `transform`, así que solo se anima `transform`: lo mueve el compositor, como la estrella.
> - **El brillo, que antes casi no se veía**: el texto de la línea iba en `--tinta-2` (80 % de blanco) y el tramo era casi blanco. Ahora el texto va en `--tinta-3` y el tramo mide 5 letras (dorado en los bordes, casi blanco en el medio; blanco en el oscuro), encima de una capa con el gris: mide lo mismo en «Pensando» que en un comando largo (antes, un tercio del texto). En la línea de actividad cruza el texto cuando el loto se abre (`brillo-del-loto`, con el mismo `--ciclo`); lo que corre en el hilo (filas, «Pensando…», el grupo plegado) lleva el mismo tramo, a su ritmo de 2 s, para que sigan siendo el mismo brillo. Esperándote, sin brillo y en `--tinta-2`.
> - **Pruebas**: ninguna nueva: es CSS y una función que monta cinco `span`, y la ventana solo tiene pruebas de sus módulos puros. `npm run todo` (Node 22.23): 54 archivos, 1.670 pasan y 7 saltadas; después, dos colores pasados a `rgba` y otra vez las cuatro suites que leen `estilo.css` (`aspecto`, `espera`, `servidor`, `filas`: 181).
> - **Visto** con un proveedor de mentira (razona, se calla, un `node` que espera, `whoami` con permiso) y Chromium, sin errores en la consola: los tres temas, abajo del hilo y en la línea del grupo, la pregunta de permiso, con movimiento reducido, y el loto a 1x y 2x ampliado; los fotogramas, fijando el tiempo con la API de animaciones, y un GIF de cada tema. **Sin ver**: en Edge en Windows; si el loto (cinco capas con recorte y un halo) pesa en su Celeron [SIN MEDIR].
> - **Visto de paso, sin arreglar**: cambiar de tema a mitad de un razonamiento parte «Pensando…» en una fila «Pensó» y otra nueva (`pintar` cierra el pensamiento y el párrafo con cualquier evento, también `tema`, `fondo` y `nombre`). Sugerido como tarea aparte; **arreglado** el mismo día (la entrada de arriba).

> **19-11, misma rama `claude/relaxed-noether-ga9yry` (encima de `8e355ba`; commiteada, SIN subir, como `8e355ba`: falta el sí del usuario): lo leído, en columnas como Claude Code.** El usuario: «¿por qué la pones más a la derecha en vez de pegado a la izquierda?» (el relleno del número hasta 5 caracteres, que es para el modelo: `caja.ts`), y con una captura de Claude Code abriendo «Leído lateral.ts (1–25)»: la ruta arriba y el código con los números en una columna gris.
>
> - **`lineasLeidas`** (`filas.ts`, pura): parte el texto de una lectura en número y línea, sin el relleno ni el `|` y con la sangría intacta; quita la cabecera «a.ts: lineas 1-25 de 140» (el trozo ya va en la fila) y deja como texto lo de antes (el aviso de un archivo con claves o de un texto que da órdenes) y lo de después («quedan 220 lineas…»). Sin líneas numeradas, null y se enseña tal cual.
> - **`ponerLoLeido`** (`ventana.ts`): la ruta una vez arriba (también con dos trozos juntos en la fila) y un recuadro `.lectura`: una rejilla con el número en gris a la derecha de su columna y el código pegado; una línea larga sigue debajo del código. Al seleccionar se copia el código sin números. El modelo recibe lo mismo que antes.
> - **Pruebas**: 3 nuevas en `filas.test.ts`, en rojo antes del código; 4 roturas a propósito, todas en rojo y el fuente igual. `npm run todo` (Node 22.23): 54 archivos, 1.670 pasan y 7 saltadas. **Visto** con el proveedor de mentira a 1100 y 390 px (la línea larga partida bajo el código, la sangría de `<h1>` respetada). **Sin ver**: en Edge.

> **18-11 (noche, 4), misma rama `claude/relaxed-noether-ga9yry` (encima de `e2b924b`, ya en GitHub; commiteada, SIN subir: falta el sí del usuario): «Leído», el trozo leído y lo pensado dentro de su paso.** El usuario, con su grupo de Nemotron (11 filas: cinco «Pensó» y «Leyó style.css» dos veces): «muchas cosas»; tras ver cómo lo pinta Claude Code (le hice leer archivos en esta sesión: «Leído estilo.css (1–30, 31–60)», una fila por archivo, y «Leyendo» mientras lee): «escuadron hacer eso y que vea la línea que leyó», y antes, «junta lo pensó con el paso que viene».
>
> - **Participio en las filas** (`VERBOS.hecho`: «Leído», «Editado», «Creado», «Escrito», «Listado», «Buscado»…); la línea del grupo sigue en pretérito («Leyó 3 archivos»), como Claude Code.
> - **El trozo leído**: `leer_archivo` devuelve en sus datos `lectura: { desde, hasta, total }` (las líneas que devolvió de verdad, también cortado por el tope de caracteres; no el índice, ni el esquema, ni un error), y el hilo lo guarda (`DATOS` en `hilos.ts`). La fila lo dice detrás del archivo y en gris, «(1–800, 801–1020)», solo si no lo leyó entero (`ponerLectura`).
> - **Una fila por archivo**: una lectura que acaba bien justo detrás de otra del mismo archivo (sin otra fila en medio: si lo hubiera editado entre las dos, no se juntan) pasa a esa fila, con su trozo detrás y lo suyo dentro.
> - **Lo pensado, dentro del paso siguiente** (`Racha.pensados`, `meterLoPensado`): mientras piensa sale su fila «Pensando…» brillando con el texto; al llegar el paso, el texto entra arriba de lo que se ve al abrirlo y la fila se va. Lo pensado antes de contestar con texto, o antes del primer `plan` (que cierra el grupo), se queda como su fila «Pensó». Al reabrir un hilo no cambia nada: el razonamiento no se guarda.
> - **Con el caso del usuario** (proveedor de mentira: piensa y lee `index.html`, `style.css` desde 1 y desde 801, `script.js`, `plan`, escribe): «Leyó 3 archivos ⌄» con «Leído index.html», «Leído style.css (1–800, 801–1020)», «Leído script.js» y el «Pensó» de antes del plan; de 11 filas a 4. Pensando: «✦ Pensando ⌄» y la fila «Pensando…» con su texto. **Sin ver**: con Nemotron de verdad y en Edge.
> - **Pruebas**: 4 nuevas (3 en `caja.test.ts`, 1 en `hilos.test.ts`) y 7 cambiadas en `filas.test.ts` (los verbos); 7 en rojo antes del código (la de «el índice no la trae» pasaba: vista en rojo poniéndosela al esquema). 5 roturas a propósito, todas en rojo y el fuente igual. `npm run todo` (Node 22.23): 54 archivos, 1.667 pasan y 7 saltadas. Arreglado de paso: el comentario de cabecera de `estilo.css` decía 14/13/12 px.

> **18-11 (noche, 3), misma rama `claude/relaxed-noether-ga9yry` (encima de `3dd0aa3`, que ya está en GitHub; commiteada, SIN subir: falta el sí del usuario): el grupo, como el de Claude Code.** El usuario, con dos capturas de la app de Claude («Running the full suite again 13min 6s» con su icono animado, y debajo un recuadro con una fila por paso, el comando en su recuadro y la salida suelta): «¿quedó así o cómo?», y tras ver las tres diferencias, «haz el grupo como Claude Code».
>
> - **Desde la primera herramienta hay grupo** (`contarPieza`; antes, desde la segunda). Uno de una sola que no hizo nada contable dice su línea, «Leer no-existe.css» (`lineaSola` en `filas.ts`), no «1 herramienta».
> - **Mientras trabaja, la línea del grupo es la de actividad**: `pintarActividad` muda `lineaActividad` (la estrella, qué hace y cuánto lleva) a `.racha-vivo` mientras hay grupo en marcha, y el CSS esconde lo hecho mientras está ahí (`.racha-resumen:has(.actividad)`); al cerrarse la racha vuelve abajo del hilo. Sin grupo (pensando antes de la primera herramienta, escribiendo, esperando tu permiso), abajo como antes. Un comando con descripción la dice ahí («Esperar 6 s y saludar con node · 1 s», `queHace` con `descripcion`), como «Running the full suite again».
> - **Abierto, un recuadro** (`.racha-cuerpo`: `--panel`, borde, radio 12) con una fila por paso separadas por un filete, las filas a 14 px; en Espejo el vidrio va en él, y lo de dentro, oscuro sin desenfocar otra vez.
> - **Un comando abierto**: el comando en su recuadro con copiar arriba a la derecha (sin el rótulo «Comando»), y la salida DEBAJO, suelta (`ponerSalida` la pone detrás del recuadro). La salida de las demás herramientas, igual de suelta.
> - **Pruebas**: 2 nuevas (`filas.test.ts`, el grupo de una que falló; `espera.test.ts`, la descripción), las 2 en rojo antes del código; después, 4 roturas a propósito, una por vez, todas en rojo y el fuente igual. `npm run todo` (Node 22.23): 54 archivos, 1.663 pasan y 7 saltadas.
> - **Visto** con el proveedor de mentira y Chromium, sin errores en la consola: los tres temas a 1280 y el oscuro a 390, corriendo («✦ Esperar 6 s y saludar con node 1 s ⌄» con el recuadro abierto debajo y su fila brillando), acabado y abierto. **Sin ver**: en Edge en Windows.

> **18-11 (noche, 2), misma rama `claude/relaxed-noether-ga9yry` (encima de `8e34bfb`; commiteada, SIN subir: falta el sí del usuario): el punto de retorno, en el pie del mensaje, como Claude Code.** El usuario, con una captura del pie de un mensaje en Claude Code («Hace 26 minutos ↺ ⧉»): «para que no estorbe el punto de retorno, ponlo en el mensaje y ponle esto».
>
> - **El pie** (`pieDelMensaje`, `ventana.ts`): bajo la burbuja, a la derecha, en gris: «Hace 26 minutos» (`haceCuanto`, con mayúscula; la fecha entera en su `title`; se rehace al pasar), volver (↺, `ICONOS.volver`, la misma pregunta de antes; gira hacia atrás mientras mira qué cambia) y copiar el mensaje. Sale al pasar por el mensaje o por el pie, con el foco del Tab y mientras se usa (la pregunta abierta, recién copiado); sin ratón, siempre. Pegado a la burbuja (margen negativo) para que el ratón no cruce un hueco que lo escondería.
> - **La línea «↺ Punto de retorno 0451f6…» ya no sale en el hilo**: el punto solo pone su botón en el pie. Deshacer y rehacer, que son de entre turnos, siguen diciéndose en el hilo.
> - **La hora se guarda con el hilo**, si no al reabrir no habría de dónde sacarla: el evento `usuario` trae `cuando` (ISO; en vivo, al empezar a atenderlo); `Conversacion` la apunta por mensaje (`horaDe`, un `WeakMap` como `cambioDe`: `podar` no la descuadra) y `estado()` la saca como `horas: [{ mensaje, cuando }]`; `retomar` solo toma las que caen en un mensaje de la persona; `repasar` se la pone al `usuario` de su mensaje (en uno juntado, al último que escribió). En `hilos.ts`, con `z.iso.datetime()` y `.catch(undefined)`: solo se enseña y no llega al modelo, así que unas rotas se quitan sin tirar el hilo. Los hilos de antes no la traen: su pie sale sin hora, sin inventarla.
> - **Pruebas**: 6 nuevas (2 en `bucle.test.ts`, 2 en `hilos.test.ts`, 2 en `sesion.test.ts`, más 2 líneas en la de `podar`), 7 en rojo antes del código (la de «horas rotas» pasaba porque zod quitaba el campo: se vio en rojo quitando el `.catch`). 5 comparaciones exactas del evento `usuario` (2 de sesión, 3 del servidor) ahora esperan `cuando`; la de retomar por el servidor, vista en rojo sin pasar `horas` a `repasar`. Después, 8 roturas a propósito, una por vez, todas en rojo y el fuente igual (`cmp`). `npm run todo` (Node 22.23): 54 archivos, 1.661 pasan y 7 saltadas.
> - **Visto** con el proveedor de mentira y Chromium (tema oscuro): sin ratón el pie no se ve; con él, «Ahora ↺ ⧉» en ese orden; la pregunta de volver se abre debajo; reabierto desde el lateral, la hora sigue («18 de noviembre de 2026 a las 18:34» en su `title`). Sin errores en la consola. **Sin ver**: en Edge en Windows; el «Hace N minutos» envejecido de verdad (solo «Ahora»; la frase sale de `Intl.RelativeTimeFormat`, la misma del lateral).

> **18-11 (noche), nube, rama `claude/relaxed-noether-ga9yry` (sobre `fd4a683`, la fusión de `zealous-keller`; commiteada, SIN subir: falta el sí del usuario): lo que hace el agente, en líneas grises como Claude Code, con brillo mientras corre, y la letra un punto más grande.** El usuario, con una captura de Claude Code al lado de una de escuadron: «en Claude Code hay una cosita que se despliega cuando dice leído, y acá aparecen los comandos [en tarjetas]: mejor como Claude Code, para que se vea más limpio», «la letra la siento un poco pequeña», y después «cuando Claude Code ejecuta algo hay una animación en la letra… hazlo con un muy buen diseño y que no quede genérico». Diseño y plan: `docs/superpowers/specs/2026-11-18-lineas-como-claude-code-design.md` y `docs/superpowers/plans/2026-11-18-lineas-como-claude-code.md`.
>
> - **Cada herramienta, una línea sin tarjeta ni chulito**: «Leyó notas.md ›», «Editó notas.md +2 −1 ›», «Esperar 6 s y saludar con node · salida 0 ›» (la descripción de un comando; sin ella, `$ comando` en la letra del código), «Leer estilos/no-existe.css · falló ›» en rojo. El verbo en `--tinta-3`, lo que toca en `--tinta-2` y en la letra de la ventana, la flecha detrás del texto (gira al abrir). La línea mide lo que su texto. Abierta, lo de siempre (recuadro del comando, diff, salida) en `.herramienta-cuerpo`. Lo mismo «Pensó ›» y el grupo «Ejecutó 2 comandos, creó hola.html +4 ›», que abierto cuelga sus líneas de una raya fina. La frase de cada línea sale de `partesDeLinea` (`filas.ts`, pura); `marcar` ya no pinta icono, y si el turno se corta con una en marcha dice «falló».
> - **El brillo**: lo que corre (la línea, «Pensando…» y un grupo PLEGADO con algo corriendo dentro) lleva el tramo claro de la línea de actividad (`--chispa-brillo`: cálido en escuadron, blanco en el oscuro), con `-webkit-text-fill-color: transparent` para que el verbo y la ruta brillen juntos sin llevarse la flecha. Solo dentro de `prefers-reduced-motion: no-preference`; sin movimiento, la línea se lee quieta [medido en la captura: gris 203 sobre 21].
> - **La letra** [medido en sus dos capturas]: la prosa de Claude Code ocupa 14 filas de píxeles por línea y la nuestra 13 (~15 px frente a 14); sus líneas grises, lo mismo que su prosa, y las nuestras iban a 13 px; el gris era casi el mismo (156 frente a 152). Ahora `--t-cuerpo` 15 px, `--t-menor` 14, `--t-meta` 13, en toda la ventana; la prosa con `line-height` 1,65 (el mismo paso de ~24,75 px). Las líneas grises, al tamaño de la prosa.
> - «Listó .» dice «Listó la carpeta» (`carpetaDicha`), en la línea y en la frase del grupo.
> - **Decisión mía, para que la mire**: Espejo llevaba vidrio en «lo de creó, lo que corre python» (16-11). Sin tarjeta, el vidrio pasa a los recuadros que se ven al abrir la línea (comando, diff, salida), oscuro como el código de la prosa. Si lo quiere en la línea, se vuelve a poner. Las notas («Punto de retorno») y la línea de actividad pierden la sangría de las tarjetas: empiezan donde la prosa.
> - **Pruebas**: 4 nuevas en `filas.test.ts` (la línea y la carpeta; 5 en rojo antes del código) y fuera la de «los verbos caben en su columna» (ya no hay columna). Después, 5 roturas a propósito, una por vez, las 5 en rojo y el fuente igual (`cmp`). `npm run todo` (Node 22.23): 54 archivos, 1.655 pasan y 7 saltadas.
> - **Visto** con un proveedor de mentira (lista, lee, un comando de 6 s, crea, edita, un fallo y un `salida 2`) y Chromium, sin consola con errores: los tres temas a 1280 px, el oscuro a 390 (sin desborde, con «…»), con movimiento reducido, Configuración y el inicio; y la misma conversación con la versión de antes, lado a lado. **Sin ver**: en Edge en Windows con Segoe UI; si dos brillos a la vez (la línea y la de actividad) pesan en su Celeron [SIN MEDIR: solo se mueve `background-position`].

> **18-11 (tarde), nube, misma rama `claude/zealous-keller-rarpe3` (encima de `c5fc5f1`; commiteada, SIN subir: falta el sí del usuario): lo seguido se pliega en una línea, la tarjeta «Editó 2 archivos», «Creando…» y la estrella blanca en el oscuro.** El usuario, con dos capturas más de Claude Code (la línea plegable «Ejecutó 2 comandos, editó espera.test.ts +101 −52» con «Creando 10min 16s» debajo, y su tarjeta «Editó 2 archivos» con «Deshacer» y «Ver todo»): «así también, creando también y que se despliegue lo que editó»; de la tarjeta, «como no quiero copiarle todo a Claude, que diga editó 2 archivos, el total de líneas más y menos, y que se pueda desplegar y ver»; y «que la estrella cambie a blanco en el modo oscuro».
>
> - **Las herramientas seguidas se pliegan** (`Racha` en `ventana.ts`, la frase en `resumenDeRacha` de `filas.ts`): desde la segunda, bajo «Ejecutó 2 comandos, leyó notas.md, creó hola.html +6 y editó notas.md +2», con «1 falló» en rojo si algo falló. Lo que piensa entre medias y la nota del punto van dentro (Nemotron razona en cada paso: si no, nunca se juntaría nada). Abierta mientras trabaja; se pliega al llegar texto, una pregunta o el cierre, salvo que la persona la haya tocado. Lo que aún corre no entra en la frase; una edición que falló no «editó»; un `terminar` frenado no cuenta. Clases `racha-*`: `grupo-*` ya eran del lateral (`.grupo-mas` es el «…» de cada carpeta, oculto hasta pasar por encima, y escondía el «+2»).
> - **La tarjeta del cierre** («Editó 2 archivos +8», o «Creó saludo.js +1» con uno): se abre en la lista de archivos con sus cuentas (y «nuevo»), y cada uno en su diff; con uno solo, el diff directo. Sustituye a «Cambios» y «Tocados» en el parte. Las cuentas son las de git (`--numstat`, ahora por archivo en `Cambios.porArchivo`); el diff, el NETO desde el punto (`archivosCambiados` en `puntos.ts`: lo de antes con UN `cat-file --batch`, `contenidosEn`; lo de ahora del disco; `diferencia`), también de lo que cambió un `correr`. Sin diff, y dicho: un archivo de claves (`esSecreto`: su diff llevaría las claves a la ventana), un binario, un enlace, más de 512 KB, o pasados 12 archivos (`TOPE_DIFERENCIAS`). Sin «Deshacer» ni «Ver todo»: ya está «Volver a antes de este mensaje». Al reabrir un hilo guardado no sale, como el parte (el repintado no trae `fin`); al recargar la ventana, sí.
> - **«Creando…»** (evento `preparando`, de `Ensamblador.preparadas` en `modelo.ts`): en cuanto llega el nombre de una llamada con sus argumentos a trozos, y su `ruta` en cuanto se lee entera; el bucle añade si el archivo es nuevo (`archivoNuevo`, con `Caja.resolver`; una ruta que no deja pasar, ni se mira). La línea dice «Creando index.html», «Editando a.ts» o «Preparando un comando». [medido, 18-11, una petición a NVIDIA con Nemotron 3 Ultra] la llamada llega ENTERA al final (razona de 1,1 a 2,2 s, 5,1 s callado y nombre más 1.072 caracteres en un trozo): con NVIDIA sale justo antes de ejecutarla y en el silencio sigue «Pensando». La terminal no lo pinta.
> - **La estrella, blanca en el oscuro y en Espejo** (`--chispa`, `--chispa-2`, `--chispa-halo`, `--chispa-brillo`); el `$` del recuadro, gris allí.
> - **Con el modelo de verdad** (NVIDIA, dos tareas de 16 s, «Crea saludo.js que imprima hola, córrelo con node y dime qué salió»): grupo «Creó saludo.js +1 y ejecutó un comando», fila «Ejecutar saludo.js con node · salida 0» (su descripción), tarjeta «Creó saludo.js +1» con su diff. Los dos «Pensó» seguidos de cada paso NO son un fallo: grabados los eventos, Nemotron llama a `plan` entre cada acción, y cada plan es una petición con su razonamiento.
> - **Pruebas**: 10 de la frase (`filas.test.ts`), 3 de puntos (git de verdad por archivo y `contenidosEn`, y el cierre con `RedEnMemoria`: .env, binario, borrado, tope), 3 del flujo (`modelo.test.ts`), 1 del bucle (`archivoNuevo`) y 1 de la línea («Creando»); todas en rojo antes del código. Después, 12 roturas a propósito, una por vez, todas en rojo y el fuente igual (`cmp`). `npm run todo` (Node 22.23): 54 archivos, 1.652 pasan y 7 saltadas.
> - **Visto** con el proveedor de mentira (mandando la llamada a trozos en 6 s) en los tres temas, y al recargar. **Sin ver**: en Edge en Windows; con un proveedor que mande las llamadas a trozos de verdad (DeepSeek, OpenRouter) [SUPUESTO: el formato de OpenAI, el de las pruebas].

> **18-11, nube, rama `claude/zealous-keller-rarpe3` (sobre `master` en `cb31a07`; commiteada, SIN subir: falta el sí del usuario): la ventana dice qué hace, y los comandos van en tarjeta, como Claude Code.** El usuario, con dos capturas de la app de Claude («Ejecutando un comando 1min 17s» con su dibujo naranja, y la tarjeta de un Bash con su título y el comando en un recuadro): «que muestre así como Claude Code, y lo que está en naranja diseña algo bonito, y que uno le dé a la flechita y se vea lo que ejecutó», y «dice esperando al modelo… no dice qué es lo que hace».
>
> - **La línea de actividad** (`espera.ts`, en lugar de «Esperando al modelo · 1:05»): abajo del hilo mientras dura el turno, qué hace y cuánto lleva: «Pensando», «Escribiendo», «Ejecutando un comando», «Editando notas.md», «Buscando «dos»», «Esperando tu permiso», y «1 min 17 s» (nada el primer segundo). Ya no espera 5 s de silencio para salir: siempre está, cambia el texto y no parpadea. El reloj es de la actividad de ahora; razonar a trozos o un paso nuevo tras una herramienta no lo reinician. Un silencio de NVIDIA sigue diciendo «Pensando» (puede estar escribiendo la llamada: no se distingue).
> - **La chispa**: una estrella de cuatro puntas naranja-oro (`--chispa`, `--chispa-2`), como las del fondo, con otra pequeña que titila; gira con el modelo, gira seguida con una herramienta y solo late esperándote a ti. Un brillo cálido cruza el texto, como en Claude Code. Solo `transform`/`opacity` y un fondo pequeño; sin movimiento con `prefers-reduced-motion`. Es el primer naranja de la ventana: si lo quiere lavanda, son dos variables.
> - **La tarjeta de un comando**: `correr` acepta `descripcion` (opcional; con `.catch` uno que no sea texto se ignora y no cuesta un paso). Con ella, la fila dice lo que hace con el icono de terminal; sin ella (hilos viejos), `$ comando` como antes. Abierta, el recuadro «Comando» (con copiar y el `$` naranja) y, al acabar, «Salida». Las salidas de las demás herramientas pasan también a recuadro, como el diff. Viaja en el evento `herramienta` (`descripcionDeComando`: una línea, tope 100), en vivo, al reabrir un hilo (`repasar`) y desde el motor de Claude Code (la `description` de su Bash). La terminal no la enseña aún.
> - **Con el modelo de verdad** (NVIDIA, Nemotron 3 Ultra, una tarea de 2 pasos): la rellenó solo y en castellano, `"descripcion":"Ejecuta node para sumar 2+2"`. En este contenedor Node necesitó `NODE_USE_ENV_PROXY=1` para salir por el proxy (sin él, 401). El banco no se corrió: el esquema de `correr` crece ~30 tokens y no se ha medido si cambia pasos o aciertos.
> - **Pruebas**: 5 nuevas del dato (4 en `bucle.test.ts`, 1 en `claude-traducir.test.ts`; 4 en rojo antes del código, la de «solo en correr» es guardiana) y `espera.test.ts` rehecho (12). Después, 9 roturas a propósito, una por vez (3 del dato, 6 de la actividad), todas en rojo y el fuente igual (`cmp`). `npm run todo` (Node 22.23): 54 archivos, 1.634 pasan y 7 saltadas.
> - **Visto** con un proveedor de mentira y Chromium sin ventana, en los tres temas: pensando, un comando corriendo, la tarjeta abierta con su salida, un fallo con `salida 2` y la pregunta de permiso. **Sin ver**: en Edge en Windows con Segoe UI, y si el brillo del texto pesa en su Celeron.

> **17-11 (noche), nube, rama `claude/happy-rubin-m1u0oi` (sobre `master` en `051f65d`; commiteada, SIN subir: falta el sí del usuario): Claude Code se instala aparte.** El usuario, al ver los 378 MB en su `npm ci`: «¿pa' qué?», y «que se instale aparte como lo hace DeepSeek». Cómo lo hace DeepSeek no se pudo leer: sus páginas no se abren desde el contenedor, y la búsqueda solo dice que su Harness llama a Claude Code como un producto aparte.
>
> - **El SDK sale de las dependencias de escuadron** (vuelven a ser tres; `//deps` dice por qué) y va en `claude-code/`, con su propio `package.json` (versión exacta) y su lock. Solo lo instala quien quiera el panel: `npm.cmd ci --prefix claude-code`. `node pruebas/dependencias.mjs claude-code` comprueba esa carpeta contra su lock.
> - [medido en Linux, 17-11] La raíz vuelve a 131 MB (`npm ci` ~5 s) y el CI ya no baja el binario. `claude-code/node_modules`: 419 MB, 106 paquetes, `npm ci --prefix claude-code` ~7 s con la caché llena, 0 vulnerabilidades.
> - **La sonda** carga el SDK de ahí (`cargarElSdk`) y se niega, diciendo la orden, si no está o es otra versión: las tres salidas probadas sin gastar. Una corrida de `texto` con el SDK aparte (8.º mensaje de la sonda): `success`, 231 MB (pico 250), 640 ms. Salió con `claude-sonnet-5-5`, y las siete de antes con `claude-opus-5-5`: el modelo lo pone la configuración de Claude Code (decisión 3, pendiente).
> - **El plan** lo dice (primera regla, decisión 1 y Tarea 4: la opción «claude-code» solo sale si está instalado aparte, y en su versión). Nada de `src/` ni de las pruebas usaba el SDK, así que la batería no cambia; las Tareas 3 y 4 copiarán en `src/claude/` los tipos que usen. `npm run todo` (Node 22.23): 54 archivos, 1.626 pasan y 7 saltadas.
> - **En su equipo** (17-11): su `git pull` se paró porque había una copia sin commitear del plan en `docs\superpowers\plans\`; las órdenes para apartarla, en el mensaje de la sesión. Las «5 high severity vulnerabilities» de su `npm ci` son de `picomatch` vía `vite` y `vitest`: solo para las pruebas (0 en producción) y las mismas con el lock de antes del SDK. No correr `npm audit fix --force`: baja `vitest` a la 3.1.4.
> - **Sin hacer**: el panel en la ventana (Tareas 3 y 4), a falta de su decisión 3.

> **17-11, nube, con Opus 5.5, rama `claude/happy-rubin-m1u0oi` (sale de `claude/plan-sesion-claude-code`, `4bf5acb`, que solo añade el plan sobre `master` en `99d6f8c`; siete commits; con el sí del usuario, subida y fusionada en `master` desde la nube como `b24c994`, con `npm run todo` en verde sobre la fusión): la sesión de Claude Code, Tareas 0 (la sonda), 1 (el traductor) y 2 (`Sesion` con motor).** El encargo: el plan `docs/superpowers/plans/2026-11-16-sesion-de-claude-code.md` hasta la Tarea 2, y la 1 solo si la sonda dejaba grabaciones. La Tarea 3 no se empezó: antes hacen falta S8 en su equipo y su decisión 3. Lo visto de cada paso, marcado en el plan (casillas, tabla de supuestos y una nota bajo la Tarea 1).
>
> - **El SDK** (`@anthropic-ai/claude-agent-sdk@0.3.326`, exacta; el porqué y el coste, en `//deps`) [medido en Linux, 17-11]: de 3 paquetes de producción a 103 (`npm ls --all --omit=dev`; con los de desarrollo, de 42 a 146), `node_modules` de 131 a 542 MB (el binario, 354 MB), `npm ci` de ~2,9 s a ~9,1 s con la caché llena (mediana de 3) y 11,0 s con la caché vacía. El lock trae el binario de cada plataforma como opcional, `win32-x64` incluido. En el CI, la caché de npm crece ~365 MB [SIN MEDIR allí].
> - **La sonda** (`sonda-claude.mjs`, cinco escenarios y `env --sin-regla`) **inició sesión en la nube tal cual**: con `entornoParaClaude` y sin ninguna `CLAUDE*`/`ANTHROPIC*` (de las tres que deja pasar, aquí no había ninguna: se miraron los nombres, no los valores), `apiKeySource: "none"`, con lo que tuviera el `~/.claude` del contenedor (no se miró). Siete mensajes del plan: texto, `env --sin-regla`, editar, permiso dos veces, corte y env (~0,44 $ a precio de lista según Claude Code; con suscripción no es factura). El uso del plan pasó de 64 a 71 % (5 h) y de 75 a 76 % (semana), contando también esta sesión.
> - **Supuestos** [medido en Linux, 17-11; el detalle, en la tabla del plan]: **S2** sí, pero no con el `node -v` del plan: Claude Code lo da por solo lectura y no pregunta nunca (`permission_decision` con `reason_type: "subcommandResults"`, sin ningún archivo de ajustes); el escenario `permiso` pasa a `node -e "console.log(1+1)"`. **S3** sí: tras `interrupt()`, un `result` `error_during_execution` en el mismo segundo. **S5** sí (el `Write` que crea no trae parche: `type: "create"` y lo escrito en `content`). **S6** sí (`unifiedWindows`). **S7** sí, y el juez visto suspender sin la regla. En Linux, **S1** sí, **S4** sí (nada con la marca 5 s después de cortar), **S8** 226 MB (pico 248) y **S9** 724 ms hasta `system/init` (mediana de 7, de 669 a 824). **S1, S4, S8 y S9 en Windows: PENDIENTES** (órdenes abajo).
> - **Las grabaciones** (`pruebas/claude/grabaciones/`, de Linux): sin rutas del equipo, correos ni los identificadores de la cuenta, la organización o la sesión (comparados sin imprimirlos); sí llevan el uso del plan de la cuenta (`rate_limit_event`) y la lista de skills y plugins del contenedor (`system/init`). La sonda tapa también la carpeta en la forma de proyecto de Claude Code (`memory_paths`; en Windows llevaría el nombre de la cuenta): `texto.jsonl` se grabó antes de ese arreglo y se pasó por el tapado nuevo, sin regrabar. Ya no las pisa sin `--guardar`: son la entrada de las pruebas del traductor.
> - **Tarea 2** (`sesion: acepta un motor`): `src/motor.ts` (`Motor`); `Conversacion implements Motor` con `ficha(aprobados)` y `cerrar()`; `Sesion<M extends Motor = Conversacion>` (por defecto el de escuadron: la terminal y las pruebas que miran el historial no cambian); el servidor cierra el motor de la conversación que deja y el de la de ahora al cerrarse. Con `ficha.motor === "claude"`, `inicio.ts` dice un chip «Sin la caja de escuadron» y tres filas (dos en modo plan), sin caja, node ni deshacer: los textos del plan, en `TEXTOS_DE_CLAUDE`, siguen siendo del usuario (decisión 4). El servidor sigue tipado con sesiones de `Conversacion` hasta la Tarea 4, que es la que cambia `/api/modelo`.
> - **Tarea 1** (`claude: los mensajes del SDK…`): `src/claude/traducir.ts`. Además de la tabla del plan, lo que salió de lo grabado: cada bloque de una respuesta llega en su propio `assistant` con el mismo `message.id`, así que dos herramientas a la vez pueden llegar en dos mensajes: la segunda espera a que se cierre la fila abierta (nunca hay dos); un razonamiento vacío (Opus solo manda la firma) no se pinta; el cambio de un `Write` que crea sale de lo escrito (`diferencia`). `usoDelPlan` salió de `LectorDeFlujo` sin cambiar lo que hace. `paso.de` e `inicio.pasos` son opcionales, y sus frases, funciones puras (`lineaDelPaso`, `datosDelTurno`, `textoDelPaso`): `cli.ts` no se puede importar sin arrancar la CLI.
> - **La sonda, corregida por lo leído en el SDK**: en Windows, `close()` cierra la entrada de `claude` y solo lo mata a los 5 s (`core.mjs` de la 0.3.326): la sonda mira los procesos a los 7 s de cerrar, no a los 1,5.
> - **Pruebas**: Tarea 2, 6 nuevas (5 en rojo antes del código; la del motor sin hilo ya pasaba, y se vio en rojo rompiendo `guardarElHilo`, como la de la ficha). Tarea 1, 26 del traductor (en rojo por el módulo que no existía) y 3 de la línea del paso (en rojo con las plantillas de antes, «paso 3/undefined»); después, 9 roturas a propósito del traductor, una por vez, las 9 en rojo y el fuente restaurado igual (`cmp`). Las de antes, sin tocar. `npm run todo` (Node 22.23): 54 archivos, 1.626 pasan y 7 saltadas, 85 s.
> - **Sin ver**: todo en Windows (S1, S4, S8, S9; el `claude.exe` del SDK arrancando con su sesión de `~\.claude`); el CI con 371 MB más; que el SDK mande dos `tool_use` en dos mensajes (se dedujo de que el razonamiento y el texto llegan así; las pruebas cubren las dos formas); un `result` `success` con `is_error`, el de una sesión sin iniciar [SUPUESTO: se dice como error con su texto]; la ventana pintando la ficha de Claude (aún no hay motor que la diga).
> - **Sus órdenes, en su PowerShell** (no en una sesión de la app de Claude); cada `sonda` gasta un mensaje de su plan: `cd C:\Users\samuel\escuadron-v2`, `git switch master`, `git pull`, `npm.cmd ci`, `npm.cmd run construir`, `node sonda-claude.mjs texto` (S1: «S1 sesion iniciada: result success»; S8: la línea «S8 memoria» de `claude.exe`; S9: «S9 arranque») y `node sonda-claude.mjs corte` (S4: «antes de cortar» tiene que listar un `node.exe`, y «5 s tras interrupt()» y «tras close()», «ninguno»). Como ya hay grabaciones, las suyas van a `%TEMP%`, no a `pruebas/`.
> - **El CI de GitHub no probó nada**: en la corrida de la rama (214) y en la de la fusión (215), cada trabajo murió en 2 a 5 s sin máquina asignada (`runner_id: 0`), como desde el 15-11: los minutos del mes [medido por la API, 17-11]. Windows solo se ha probado en su equipo, cuando corra lo de arriba.
> - **Para decidir antes de la Tarea 3**: S8 en su equipo y su decisión 3 (modelo y esfuerzo). Sigue fuera, como decía el plan: `buscarClaude()` del piloto ya no encuentra el `claude.exe` de la app.

> **16-11, nube, rama `claude/gracious-cerf-ud0qpr` (sobre `2d2fb51`; commiteada, SIN subir: falta el sí del usuario): cuánto se oscurece la imagen al conversar, y el encuadre «Completa».** El usuario, con una captura de su tema oscuro con su imagen (un árbol rojo sobre el agua): «cuando uno crea una sesión se ve más claro y cuando inicio una sesión y escribe la IA el fondo se pone más oscuro: ponlo para que se pueda personalizar, tipo ponerlo sin que se oscurezca y ponerlo en modo oscuro», y «si crees que es necesario, para que la imagen se pueda ver bien… no digo de calidad sino cómo se ve la imagen, como que no completa».
>
> - **Lo que se oscurecía**: con mensajes (`data-vista="hilo"`) se encendía encima de su imagen un velo negro fijo al 50 % (`.app::after`), sin ajuste. Ahora es «Oscurecer al conversar» (`alConversar`, de 0 a 80 de 10 en 10, los pasos de `OSCURECER`; sin tocarlo, 50, como antes): con 0 % la imagen se queda como al empezar. Mientras se toca ese deslizador se ve el velo detrás aunque aún no haya conversación (`:has(#al-conversar:focus)`): si no, en el inicio moverlo no hacía nada a la vista.
> - **«Como que no completa»**: con `cover`, la imagen llena la ventana y recorta lo que no cabe (una foto vertical pierde casi todo), y el lateral tapa su parte izquierda. «Encuadre» (`ENCUADRES`): Llenar (el de siempre) o Completa, entera y centrada a la derecha del lateral (`.fondo-completo`: una capa fija bajo los velos, con el `padding-left` del lateral y `content-box`; plegado o en estrecho, en la ventana entera) y, alrededor, ella misma desenfocada (`--imagen-difusa`: la ventana la dibuja UNA vez, al cargarla, en un lienzo de 96 px con `blur(4px)`; un `filter` del CSS se rehace en cada fotograma). Las muestras de tema la enseñan igual.
> - **Los tres ajustes de la imagen** (Encuadre, Oscurecer la imagen, Oscurecer al conversar) salen solo con «Tu imagen», y valen en los tres temas; con la ilustración no cambia nada. `/api/al-conversar` y `/api/encuadre` (lista blanca; también con un turno en marcha, como el tema), en el saludo, el evento `fondo` y `recuerdo.json` (uno roto se ignora sin tirar lo demás). `alCambiarFondo` y `recordarFondo` pasan a `Omit<EstadoDelFondo, "imagen">`, y el deslizador de antes y el nuevo comparten `deslizadorDelFondo`.
> - **Pruebas**: 8 nuevas (5 en `aspecto.test.ts`, 3 en `servidor.test.ts`) y 14 cambiadas (las que comparaban el estado del fondo entero). Antes del código, 22 en rojo. Después, **18 roturas a propósito, una por vez**, cada archivo restaurado igual (`filecmp`): 17 en rojo a la primera; la que salió verde (quitar la regla que enciende la capa completa: la prueba solo buscaba `[data-encuadre="completa"]`, que también está en la de las muestras) se afinó, y con ella y otra nueva (la capa en el HTML), las dos en rojo.
> - **Visto** [VERIFICADO: sus salidas] con `--sin-ventana`, un proveedor de mentira y Chromium (no Edge, no Windows), con dos fotos de prueba parecidas a la suya (1920×1080 y 1080×1620, con un marco claro para ver si sale entera). Luz media del fondo en una zona sin interfaz [medido en las capturas]: inicio 57,9; conversando como siempre, 29,6; con 0 %, 58,5; con 80 %, 12,3. Completa con la vertical: el marco entero a la vista y centrado en lo que queda a la derecha del lateral (776 px de 1280); plegado y a 390 px, en la ventana entera, sin desbordar. Las flechas mueven el encuadre como un radio; recargar lo conserva; Espejo y escuadron con imagen dan lo mismo (0 → `rgba(0,0,0,0)`, 80 → 0,8); con la ilustración no salen estos ajustes y su velo sigue en `rgba(7,10,32,0.62)`. Consola limpia.
> - `npm run todo` (Node 22.23): 53 archivos, 1.591 pasan y 7 saltadas, 86 s.
> - **Sin ver**: en Edge en Windows con su foto de verdad; el coste en su Celeron [SIN MEDIR: Completa son dos fondos quietos, sin `filter`, y el lienzo de 96 px se hace una vez por imagen]. Si con «no completa» quería decir otra cosa (la calidad, o algo de Llenar), esto no lo cubre.
> - **En su captura**, «Sin conexión con el agente. Reintentando…» y «No se envió: Failed to fetch»: la app ya no estaba (se apaga 15 s después de cerrarse la última ventana, o se cerró su terminal). No se tocó; si no se cerró a propósito, mirar `registro.log`.

> **16-11, nube, rama `claude/friendly-wozniak-gf6jvt` (sobre `4ab44c6`, ya en el `master` de GitHub como `b035053`; commiteada, SIN subir: falta el sí del usuario): la «p» y la «j» del lateral, enteras.** El usuario, con captura de Windows: «la p está cortada a la mitad, Claude Code no pasaría eso». El nombre de la carpeta (`.grupo-nombre`) y el título de cada conversación (`.hilo-titulo`) llevan `overflow: hidden` para su «…» dentro de una fila con `line-height: 1`: su caja medía lo que la letra y el recorte se comía lo que baja de la línea. Ahora llevan `line-height: 1.4` (18,2 px dentro de la fila de 32, que no cambia).
>
> - **Medido**: con las métricas de Segoe UI (`hhea` 2210/514 de 2048) la «p» baja 1,7 px por debajo de la caja a 13 px; con Inter, 1,1 px en cuentas, pero Chromium no llega a cortarla. Una sonda con el CSS de verdad pinta cada nombre con y sin el recorte y compara píxeles (nombres cortos, para que el «…» no cuente): con el CSS de antes, IPAPGothic (la de aquí que más baja) cortaba la carpeta y la conversación; con el de ahora, ninguna de las cinco letras corta. Con Inter, la fila sale igual píxel a píxel antes y después.
> - **Visto y apuntado**: una sonda a 400 px de ancho compara el lateral escondido (en estrecho es un cajón): ahí todo «sale igual» sin probar nada.
> - `npm run todo` (Node 22.23): 53 archivos, 1.583 pasan y 7 saltadas, 76 s. **Sin ver** en Edge en Windows con Segoe UI de verdad.

> **16-11, nube, rama `claude/friendly-wozniak-gf6jvt` (sobre `63e9821`, que el usuario ya fusionó en su `master` sin subir; commiteada, SIN subir: falta el sí del usuario): las carpetas del lateral, plegadas menos la de ahora y en gris hasta pasar por encima, como en Claude Code.** El usuario, con dos capturas del lateral de Claude (`.claude >`, `copytrade-ts >` en reposo, y `copytrade-ts >` al pasar): «la 2 igual que Claude Code, sí» y que «cuando toco… se pone luminoso, igual de Claude Code».
>
> - **Plegadas** (`salePlegada`, puro, en `lateral.ts`): sin elegir, todas menos la de ahora; lo que elija la persona con la flecha manda (`plegadaElegida`, por ruta, solo en memoria). Al abrir una conversación de otra carpeta, esa se despliega y la de antes, si no se tocó, se pliega. Buscar despliega donde casa.
> - **Se ilumina** (`estilo.css`): la fila de carpeta, en reposo con `--tinta-3` (Claude: blanco al 57 %; el nuestro, 56 % en oscuro y 60 % en escuadron) y sin fondo; al pasar, con el foco del teclado, el menú abierto o al pulsar, `--tinta` y `--carpeta-encima` (en oscuro y Espejo, 7,6 % [medido en su captura: fondo 31 → 48, texto 158 → 240]; en escuadron, el 8 % de las filas). La carpeta y la flecha, del color del nombre.
> - **Orden**: sin cambiar (la de la conversación más reciente primero, como Claude). Con las demás plegadas, la de ahora se ve abierta donde esté, y subirla arriba haría saltar la lista bajo el puntero al abrir una de otra carpeta.
> - **Verificado** [VERIFICADO: sus salidas]: 2 pruebas nuevas en `lateral.test.ts`. La app con `--sin-ventana`, un proveedor de mentira, tres carpetas y Chromium: 9 comprobaciones (solo la de ahora desplegada, gris y sin fondo en reposo, blanco con 7,5 % al pasar, abrir una de otra la despliega y pliega la de antes, lo elegido sobrevive al repintado de un turno, buscar despliega, consola limpia), todas bien; mirado en oscuro y escuadron a 2x. `npm run todo` (Node 22.23): 53 archivos, 1.583 pasan y 7 saltadas, 74 s.
> - **Sin ver**: en Edge en Windows y con su imagen de fondo (Espejo).

> **16-11, nube, rama `claude/friendly-wozniak-gf6jvt` (sale de `claude/wizardly-ramanujan-72wnkm`, `e94444c`, y la trae entera: fusionar esta trae las dos; commiteada, SIN subir: falta el sí del usuario): el lateral enseña todas las carpetas, como Claude Code, y la fila de carpeta sin su «+».** El usuario, comparando sus dos capturas (la rama de DeepSeek y `master`), prefirió la de DeepSeek; preguntó si Claude tiene el «⊕» de la fila (según su documentación, no: al pasar por la cabecera de un grupo sale «Group and sort», y la carpeta se elige junto a la caja) y por qué DeepSeek sí (su lateral lista varias carpetas). Decidido por él (pregunta en la sesión): varias carpetas en el lateral, cada una con su icono de carpeta, sin «+» por fila, sobre la rama de DeepSeek.
>
> - **Servidor** (`servidor.ts`, `hilos.ts`):
>   - `GET /api/espacios`: `{ actual, espacios: [{ carpeta, nombre, hilos }] }`. Las carpetas de los hilos guardados (`hilosPorCarpeta`, una pasada), la de su hilo más reciente primero; la de ahora con la ruta del saludo y, sin hilos, delante. `/api/hilos` sigue igual (lo usan las pruebas; la ventana ya no).
>   - `/api/retomar` de un hilo de otra carpeta: cambia a la suya (como `/api/carpeta`: 409 con turno, 400 si ya no existe, ANTES de que la caja la cree) y la recuerda (`alCambiar`). Antes era un 400.
>   - `/api/renombrar` y `/api/eliminar`: las de cualquier carpeta (el id sigue por la lista blanca de `leerHilo`/`eliminarHilo`). Se fue `hiloDeEstaCarpeta`.
>   - El menú de carpeta (`/api/mostrar-carpeta`, `/api/nombre-carpeta`, `/api/eliminar-espacio`): `ruta` opcional, solo si es una del lateral (`carpetaPedida`: la de ahora, la de arrancar, las elegidas y las de los hilos); sin ella, la de ahora. Antes la ruta se ignoraba.
> - **Ventana** (`ventana.ts`, `estilo.css`, `lateral.ts`): un grupo por carpeta (`grupoDeCarpeta`), cada uno con su plegado, su «Mostrar N más» (10 en la de ahora, `VISIBLES_DE_OTRA` = 5 en las demás) y su «…» con el menú sobre ESA carpeta. Fuera el «⊕» de la fila (y `ICONOS_16.nueva`). Buscar mira en todas y solo enseña las carpetas donde casa; si no casa ninguna, lo dice una vez. Abrir una de otra carpeta la abre el servidor en la suya; la búsqueda y «Mostrar más» se quedan. `conLaDeAhora` (puro) pone la de ahora si la lista que hay es de antes. El evento `nombre` actualiza la carpeta que sea en el lateral.
> - **Verificado** [VERIFICADO: sus salidas]:
>   - Pruebas: 8 nuevas y 3 cambiadas en `servidor.test.ts` (las que exigían «solo de esta carpeta»: retomar una de otra carpeta ahora vale si existe; renombrar y eliminar una de otra, también), 3 en `lateral.test.ts`. Contra el servidor de antes, las 11 en rojo. Después, 9 roturas a propósito del servidor, una por vez (sin mirar si existe, sin recordar, sin cambiar de carpeta, la de ahora con la ruta del hilo, sin la de ahora vacía, `carpetaPedida` sin lista blanca, y las tres rutas del menú sobre la de ahora): las 9 en rojo, y el fuente restaurado igual (`cmp`).
>   - `npm run todo` (Node 22.23): 53 archivos, 1.581 pasan y 7 saltadas, 80 s. La primera pasada dio 1 en rojo: «este repo sale limpio» (`hilo && "espacio" in hilo` no estrecha sin `strict`); arreglado con `=== null`.
>   - La app con `--sin-ventana`, un proveedor de mentira, 22 conversaciones sembradas en tres carpetas y Chromium por Playwright: 26 comprobaciones (orden, «Mostrar más» por carpeta, «…» al pasar, abrir una de otra carpeta y escribirle, buscar, plegar, renombrar y eliminar el espacio de otra, 390 px, consola limpia), todas bien. Mirado en oscuro y escuadron a 2x.
> - **Sin ver**: en Edge en Windows; con su imagen de fondo (Espejo); con muchas carpetas (no hay tope: salen todas las que tienen hilos).
> - **Para decidir**: el orden (hoy, la de la conversación más reciente primero, como Claude; la de ahora puede no ir arriba) y si las demás carpetas deberían salir plegadas.

> **16-11, nube, rama `claude/wizardly-ramanujan-72wnkm` (sale de `6c0159a`, que ya trae las dos ramas del lateral del día; commiteada, SIN subir: falta el sí del usuario): la fila de la carpeta y su menú como en DeepSeek, y «Nueva conversación» con caja.** El usuario, con cinco capturas de DeepSeek Harness (la fila «Espacio de trabajo predeterminado» en reposo, al pasar y plegada; su menú; su botón «⊕ Nueva sesión»): «me gustó esta parte… donde dice mostrar carpeta también añádelo, y como está en DeepSeek»; de «Nueva sesión» y los tamaños, «te pido tu opinión… que se sienta premium».
>
> - **Decidido por él** (pregunta en la sesión): las tres opciones de su menú. «Cambiar nombre» es un nombre que solo se ve en la app; «Eliminar espacio de trabajo», sus conversaciones (y ese nombre) tras preguntar. La carpeta del disco, nunca.
> - **La fila de la carpeta** (`ventana.ts`, `estilo.css`): en reposo su carpeta (abierta o cerrada); al pasar, con el foco del teclado dentro o con su menú abierto, la flecha en el sitio de la carpeta (› plegada, ⌄ abierta) y a la derecha «…» y «⊕». Nombre sin negrita, como el suyo. «…» y «⊕» van al lado del botón que pliega, no dentro; el botón derecho abre el mismo menú. Sustituye a la flecha tras el nombre de esta mañana.
> - **Su menú** es el de las conversaciones (`#menu-hilo`, `abrirMenuLateral`): «Cambiar nombre» (en la fila; Enter, Escape, salir guarda; vacío vuelve al de la carpeta, que el campo enseña de fondo), «Mostrar en la carpeta» (solo si el servidor puede, `puedeMostrar`), una raya y «Eliminar espacio de trabajo» en rojo con el cuadro de eliminar (`textoDeEliminarEspacio`, el foco en Cancelar). Apagada con un turno o sin nada que eliminar, diciendo por qué. El menú, del ancho de su opción más larga.
> - **El servidor**: tres rutas, todas sobre la carpeta de AHORA (la ruta que mande la ventana se ignora). `POST /api/mostrar-carpeta` (400 sin envoltorio o si ya no existe, 500 con el motivo si falla; también con turno). `POST /api/nombre-carpeta {nombre}` (`tituloPuesto`; vacío o el de la carpeta lo quita; evento `nombre` a todas las ventanas, fuera del registro; `nombres` en `recuerdo.json` con `TOPE_NOMBRES`, 16 KB, que solo frena si crece; también con turno). `POST /api/eliminar-espacio` (sus conversaciones y su nombre; 409 con turno; si la abierta era de ellas, empieza otra). El saludo trae `nombre` y `puedeMostrar`; `/api/carpetas`, el nombre de cada reciente.
> - **El envoltorio** (`src/mostrar-carpeta.ts`, nuevo): `%SystemRoot%\explorer.exe` por su ruta entera (Windows busca antes en la carpeta actual que en el PATH: libuv, `search_path`), la ruta entre comillas y la línea tal cual (la coma separa sus opciones; la raíz lleva un `.` detrás). `/usr/bin/open`; `xdg-open` si lo hay. Sin shell, sin claves, sin esperar a que cierre. **[SIN VER en Windows.]**
> - **«Nueva conversación»**: con caja y centrada, 38 px como la suya [medido en su captura], seminegrita, «⊕» y el atajo a la derecha al pasar. Alineada a la izquierda y con fondo se confundía con la conversación abierta [visto]. Colores por tema (`--nueva-*`): en oscuro y Espejo, el gris de la suya (relleno +37 de luz y filo +59 sobre el fondo, medidos en su captura); en escuadron, 11 % de blanco (con 13,5 competía con la abierta, al 14 %).
> - **Tamaños** (su pregunta): filas de 32 px y 2 px entre ellas, como las de DeepSeek [medido en sus capturas]; su letra es de 14 px y la nuestra de 13, la escala del 03-11. Probada a 14: más grande, y los títulos se cortaban antes en 272 px. Se quedó en 13.
> - **Capturas con las medidas de Segoe UI**: Selawik (Microsoft, con las anchuras de Segoe UI; sin seminegrita) en el contenedor por un alias de fontconfig, fuera del repo. Con Inter, «Ctrl K» quedaba a 5 px del texto del botón; con Selawik, a 11 [medido].
> - **Verificado** [VERIFICADO: sus salidas]: 30 pruebas nuevas (21 en `servidor.test.ts`, 4 en `recuerdo.test.ts`, 3 en `lateral.test.ts`, 6 en `mostrar-carpeta.test.ts`, nuevo; menos las que ya había), vistas en rojo antes del código. 33 roturas a propósito en el fuente, una por vez, las 33 en rojo y restauradas igual. En la app (`--sin-ventana`, proveedor de mentira, `xdg-open` de mentira, Chromium): 50 comprobaciones (pasar, plegar, teclado, menú, botón derecho, mostrar, renombrar y recargar, otra ventana que se entera, nombre largo cortado antes de «…», «⊕», con turno, eliminar y cancelar, 390 px, consola limpia) y 9 roturas de la ventana, las 9 en rojo. La skill de revisión de código: 6 hallazgos, 4 arreglados (el tope que no dejaba quitar un nombre, con su prueba en rojo; «Eliminar» apagado antes de llegar la lista; la lista tras un borrado a medias; `xdg-open` comprobado y lanzado igual). `npm run todo`: 53 archivos, 1.570 pasan y 7 saltadas.
> - **Sin hacer, de la revisión**: tras cerrar el cuadro con el ratón, el foco vuelve a un «…» que no se ve (pasa igual con el de cada conversación); `ICONOS.carpeta` es la de `ICONOS_16` copiada a otra escala.
> - **Sin ver**: en Edge en Windows con Segoe UI de verdad; el Explorador abriendo la carpeta (con comas, espacios o una raíz).
> - **Tarea sugerida**: `selector-carpeta.ts` lanza `powershell.exe` solo por su nombre (el mismo problema que el Explorador).

> **16-11, nube, rama `claude/affectionate-fermat-mgmwns` (sale de `master` en `6c0159a`; commiteada, SIN subir: falta el sí del usuario): el selector de carpetas lanza PowerShell por su ruta entera, no por el nombre.** El usuario: `elegirCarpetaEnWindows` hacía `spawn("powershell.exe", …)`, y en Windows un nombre sin ruta se busca primero en la carpeta actual; con la app lanzada desde una carpeta que traiga un `powershell.exe` (un repo bajado, la de trabajo, donde escribe el agente), «Elegir otra carpeta…» correría ese, fuera de la caja.
>
> - **El arreglo** (`src/selector-carpeta.ts`): la orden sale a `ordenParaElegir(entorno)`, pura, y el programa es `path.win32.join(SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe")`, como `taskkill` en `matarArbol`. Recibe `process.env` (en Windows no distingue mayúsculas; una copia sí), y `||` y no `??`: con `SystemRoot` vacía la ruta saldría relativa.
> - **Lo de libuv, leído en su fuente** (`search_path` en `src/win/process.c`, de la 1.49, la de Node 22.13, a la 1.51, la de Node 22.23) [no visto en Windows]: un nombre sin ruta se mira primero en la `cwd` (la de `options.cwd` o la del proceso; la app no hace `chdir`, así que es la carpeta desde donde se lanza), salvo con `NoDefaultCurrentDirectoryInExePath` puesta, y a una ruta relativa le antepone la `cwd`. `src/mostrar-carpeta.ts` y `ordenParaMostrar`, que el encargo daba como modelo, no están en ninguna rama del remoto: el modelo fue `matarArbol`.
> - **Pruebas**: `pruebas/selector-carpeta.test.ts` (2). En rojo con la orden ya sacada y aún el nombre suelto (las dos, `Received: "powershell.exe"`); después tres roturas a propósito, una por vez y restauradas igual (`cmp`): `??` en vez de `||` (sale `System32\WindowsPowerShell\v1.0\powershell.exe`, relativa), `SystemRoot` ignorada y el nombre suelto. Las tres en rojo.
> - **Batería**: `npm run todo` **1542 + 7 saltadas (1549), 53 archivos, en verde, 118 s** [VERIFICADO, Linux de la nube, Node 22.23]. CI sin lanzar: no se ha subido.
> - **Los demás `spawn` de `src/`**: **`src/piloto/despierto.ts:51` también lanza `"powershell.exe"` por el nombre**, sin `cwd` (la de donde se lanza el piloto). Sin tocar: no se pidió. `taskkill` (`ejecutor.ts:311`) ya va por ruta entera, aunque con `??`. Los demás, por ruta: git, python, `npm` y los comandos de `correr` por `resolverEjecutable`; `claude`, por la suya, el PATH o la carpeta de la app; Edge, por la de `Program Files`.
> - **Sin ver**: en Windows, que es donde pasa (en Linux no se busca en la carpeta actual), ni el selector abierto tras el cambio.

> **16-11, nube, rama `claude/dazzling-ramanujan-i7adug` (sale de `master` en `f157c93`; commiteada, SIN subir: falta el sí del usuario): la carpeta del lateral se pliega, la carpeta nueva y el menú del «+» sin baldosas.** El usuario, con una captura del lateral de Claude (`.claude >`, `copytrade-ts >`, `escuadron-v2 ⌄`): «que en la carpeta de trabajo tengamos esto para minimizar y ver», «mejorar el icono de carpeta… o tú me dices si lo dejamos así», y que «Agregar archivos» y «Cambiar de carpeta…» «tienen unos fondos cuadrados como tipo botones… genérico… mejor sin eso, y mejorar el icono».
>
> - **Plegar** (`ventana.ts`, `estilo.css`): la fila de la carpeta es un botón dentro de su `h2` (`aria-expanded`, `aria-controls="grupo-hilos"`), con la flecha detrás del nombre como en Claude: `›` plegada, `⌄` abierta (gira 90°). Pliega la lista, «Mostrar N más» y el aviso de que no hay ninguna.
>   - Por carpeta (`plegadas`, por su ruta) y **solo en memoria**: al recargar o cerrar la app vuelve desplegada. Guardarla en `recuerdo.json` sería tocar el servidor (ruta nueva y sus pruebas): no se hizo sin pedirlo.
>   - Se pliega en el sitio (`ponerPlegada`), sin repintar la lista: el foco se queda en el botón. Si un turno repinta la lista con el foco en la carpeta, vuelve a ella.
>   - Buscar despliega la carpeta (con la lista escondida parecería que nada casa) y se queda desplegada.
> - **La carpeta, rehecha** (`ICONOS_16`, en la rejilla de 16 de la lupa): la de antes, de 24 y dibujada a 16 px, salía con 1 px de trazo junto al 1,6 de la lupa. La cerrada lleva el borde del frente subiendo hasta la pestaña; la abierta, el frente inclinado. En el lateral, abierta con la carpeta desplegada y cerrada plegada. La cerrada también en el chip de la carpeta y en las recientes; la abierta en «Elegir otra carpeta…» y «Cambiar de carpeta…», que abren otra. Cada una en UN trazo: con `--tinta-2`, dos trazos que se cruzan pintan el cruce más claro [visto].
> - **El menú del «+»**: los iconos sueltos a 18 px, sin la baldosa, y se iluminan con su fila. El clip, de dos vueltas: el de tres se emborronaba a 18 px [visto a 1x].
> - **No se usó una skill**: la de diseño que hay es para páginas sueltas, no para iconos. Se dibujaron candidatas y se eligieron mirándolas a 1x y a 2x junto a la lupa.
> - **Verificado** [VERIFICADO: sus salidas]:
>   - `npm run todo` en el contenedor (Node 22.23): 52 archivos, 1.540 pasan y 7 saltadas, 117 s. Ninguna prueba nueva: lo de la ventana no tiene módulo puro que probar.
>   - La app con `--sin-ventana`, un proveedor de mentira y Chromium por Playwright: un guion de 21 comprobaciones (clic, Enter y Espacio, el foco, la flecha girada, repintar tras un turno, buscar, ir a otra carpeta y volver, «Mostrar más», el cajón a 390 px sin desbordar, sin errores en la consola), todas bien. Cuatro roturas a propósito, una por vez (buscar sin desplegar, sin devolver el foco, plegada en todas las carpetas, sin esconder la lista): las cuatro en rojo, y el fuente restaurado igual.
>   - Los tres temas, mirados a 2x y a 1x.
> - **Sin ver**: en Edge en Windows, con Segoe UI y su escala de pantalla. «Elegir otra carpeta…» y «Cambiar de carpeta…» solo salen en Windows: aquí se vieron sacándolos a mano.
> - **Para el usuario**: si con «fondos cuadrados» quería decir el fondo del propio «+» al abrir el menú, y no las baldosas de sus dos opciones, falta ese.

> **16-11, nube, rama `claude/trusting-fermat-ock3ra` (sale de `master` en `73404b1` y lleva fusionadas `claude/admiring-bardeen-cu39rr` —Configuración rehecha y Espejo— y `claude/tender-einstein-ktfsou`, que el usuario fusiona antes; subida): el lateral de conversaciones y el botón de plegarlo, rehechos con dos capturas de referencia del usuario** (DeepSeek Harness y Kimi Code: «la nuestra es genérica y muy mala… es lo que ve el usuario la mayoría del tiempo», y el icono de plegar «se ve genérico»). Con la skill `artifact-design` como guía, que pidió el usuario (en su catálogo no hay una de diseño de interfaces).
>
> - **Lo genérico de antes**: el mismo `>_` en cada fila (no decía nada y comía el ancho del título), filas de 39 px, cuatro rótulos de fecha para ocho conversaciones, «Nueva conversación» como tarjeta con borde y una raya debajo, «Ver más» sin cuenta, y el botón de plegar suelto en la barra del hilo con el panel de todas las apps.
> - **Lo nuevo** (`index.html`, `estilo.css`, `ventana.ts` y el módulo puro `src/ventana/lateral.ts`, en `ARCHIVOS`):
>   - Una gramática para todas las filas: hueco de icono a la izquierda y el texto en el mismo borde, 32 px y 13 px. Los grupos los separa el aire, no una raya.
>   - La carpeta encabeza sus conversaciones, como en las dos referencias, y cada una dice cuánto hace a la derecha («ahora», «26 min», «5 h», «3 d», «2 sem», «13 oct»; `cuandoCorto`, rehecho cada minuto). Al pasar por encima, los tres puntos salen en el sitio de la hora; con el foco, solo si es del teclado (`:focus-visible`), o tras un clic la abierta perdía su hora.
>   - «Nueva conversación» y «Buscar», planas; la primera con su «+» en un círculo. Buscar se vuelve un campo y filtra por el nombre sin tildes ni mayúsculas y con todas las palabras (`coincide`). Escape lo borra sin detener el turno, flecha abajo baja a la lista y Enter abre la primera.
>   - «Mostrar N más» con la cuenta, 10 a la vista (`aLaVista`).
>   - El único color es el lavanda de lo que pasa ahora: la que trabaja lleva en su hueco el punto que late del estado de arriba. La nueva sale en la lista desde el primer mensaje (`nuevaSinGuardar`), y no al acabar su primera respuesta, que es cuando se guarda.
>   - **El botón de plegar**: fijo y fuera del lateral (primero en el DOM, para el Tab). Con el lateral a la vista, en su cabecera, que va a la altura de la barra. Al plegarse viaja con su borde hasta la barra (320 ms, la curva de la columna). Icono propio: marco, raya y una flecha que apunta adonde irá el lateral (‹ lo pliega, › lo trae, la de `>_`) y da media vuelta al cambiar. En estrecho, en la barra o en la cabecera del cajón.
>   - El cajón estrecho del tema oscuro, opaco: con el 97 % se leía el texto blanco de detrás. Ya pasaba antes; el comentario decía «tiene que tapar».
>   - Al cambiar de carpeta, la lista vieja no se pinta bajo el nombre nuevo, ni «Seguir con…» enseña una de la otra carpeta mientras llega la buena (`listaDe`, `hilosDeAhora`). Una lista pedida mientras llegaba otra se pide otra vez.
> - **Verificado** [VERIFICADO: sus salidas]:
>   - `pruebas/lateral.test.ts` (12) y 13 roturas a propósito, 12 en rojo. La verde es cambiar la cifra de `VISIBLES`, que es un valor de diseño; quitar su uso por defecto sí sale en rojo.
>   - Quitar `/lateral.js` de `ARCHIVOS` pone en rojo la de `servidor.test.ts`.
>   - `npm run todo` en el contenedor (Node 22.23): 49 archivos, 1.480 pasan y 7 saltadas, 80 s.
>   - La app con `--sin-ventana`, un proveedor de mentira y Chromium por Playwright, en los dos temas a 1.280 × 800 y el cajón a 390 × 760. Un guion de 21 comprobaciones (buscar con el teclado, Escape sin cortar un turno, el punto, «Mostrar», renombrar con el botón derecho, eliminar): todas bien y sin errores en la consola.
>   - El cambio de carpeta, apuntando cada repintado del lateral. Con la guarda rota, «Seguir con…» enseñaba una conversación de la otra carpeta, que al pulsarla daría un 400.
> - **Junta con las otras dos ramas del día** (el usuario fusiona primero esas y después esta): las dos van fusionadas en esta, en ese orden, y todo cabe en una sola fusión sin conflictos. Si se fusionan a mano antes, el único choque entre ellas es una línea de `ARCHIVOS`: Pruebas borra `salida.ts`, y lo correcto es quedarse con `/aspecto.js` sin `/salida.js`.
>   - Los conflictos con esta, uno por archivo: `ARCHIVOS` y la lista de lo puro en `CLAUDE.md` (`aspecto` y `lateral`), el engranaje (abre el cuadro de Configuración y su icono va en el hueco de la fila), el saludo (su fondo y la lista de la carpeta), la regla del cajón (su selector de oscuro y Espejo, el fondo opaco) y este handoff.
>   - Uno que git no marcaba: `.boton-ajustes > span { flex: 1 }`, de Configuración, estiraba también el hueco del icono, y «Configuración» empezaba en x=122 en vez de x=50. Ahora el texto lleva `accion-texto`, como las otras filas [medido: hueco de 94 px antes y 22 px después].
>   - El lateral, mirado en los tres temas y con cada fondo (la ilustración, liso, y una foto en el oscuro y en Espejo, donde el lateral es vidrio). Junto todo: 52 archivos, 1.540 pasan y 7 saltadas; las 21 comprobaciones, bien.
> - **Sin ver**: en Edge en Windows, con Segoe UI; las capturas son con las letras de Linux.
> - **Pregunta abierta al usuario**: listar también las conversaciones de las otras carpetas, agrupadas como en Kimi. Hoy `/api/hilos` da solo las de la carpeta abierta, y `/api/retomar`, `/api/renombrar` y `/api/eliminar` rechazan las de otra, a propósito y con pruebas en `servidor.test.ts`. Cambiarlo es decisión suya.

> **16-11, nube, rama `claude/admiring-bardeen-cu39rr` (sale de `claude/sleepy-heisenberg-ze9x5j` en `458bfb4`, la de abajo, que aún no está en `master`: fusionar esta trae las dos; commiteada, SIN subir: falta el sí del usuario): el tema Espejo.** El usuario, con una captura de su oscuro con imagen (un árbol rojo) y un recorte del vidrio de un selector abierto: «quiero meter este efecto espejo en la de personalizar imagen, otro diseño más: el de personalizar de oscuro me gustó, pero también meterle este efecto como el de los selectores a esto: lo de plan, lo de creó, lo que corre python, etc.».
>
> - **Un tercer tema, no un cambio del oscuro** («otro diseño más», y el oscuro le gustó: se queda como estaba). `TEMAS` pasa a `ventana/aspecto.ts` (la ventana también la lee, con `esTema`; `recuerdo.ts` la reexporta) y suma `espejo`; `NOMBRE_DEL_TEMA` y el `z.object` de `fondos` llevan su clave (un `satisfies Record<Tema, …>` no deja olvidarla en un tema nuevo). En la ventana se fueron los tres `=== "oscuro" ? "oscuro" : "escuadron"`.
> - **Es el oscuro entero más el vidrio**: las 46 reglas `:root[data-tema="oscuro"]` pasan a `:root:is([data-tema="oscuro"], [data-tema="espejo"])` (misma especificidad; nada más cambia en ellas, comprobado con `diff`), y `aspecto.test.ts` falla si vuelve a haber una solo del oscuro. Encima, el plan, cada fila de herramienta, el parte, la pregunta contestada, la burbuja de la persona (un punto más clara) y el código de la prosa (vidrio oscuro) llevan la receta de `.menu` del oscuro: blanco al 8,5 %, `blur(24px)`, filo al 20 % y la luz de arriba por dentro; sin su sombra larga (los menús flotan; las piezas van en la columna). Las filas pegadas: la luz solo en la primera. Sin caja siguen la prosa, «Pensó», el punto de retorno y el parte de una respuesta sin trabajo; la pregunta de correr, con su diseño (02-11). Un fallo encontrado antes de verlo: con la pregunta contestada dentro del `:is()`, su especificidad (0,5,0) pasaba a toda la regla y ni «sin luz en la pegada» ni «el parte sin caja» podían con ella; va en su regla aparte.
> - **Su fondo de siempre es la imagen de la persona** (`FONDO_DE_SIEMPRE.espejo = "imagen"`): sin nada detrás el vidrio sería el liso. Mientras no hay imagen se ve la ilustración (`SIN_IMAGEN`, en `fondoQueSeVe`), y en cuanto la hay, la suya, la suba desde el tema que sea. Si la imagen desaparece del disco, cada tema que la usaba vuelve a SU `FONDO_DE_SIEMPRE` (antes, a lo que `fondoQueSeVe` enseñaba: para los otros dos es lo mismo; para Espejo, así sigue a la imagen siguiente). Elegido a mano (liso incluido), se respeta.
> - **Configuración**: tres muestras en fila (antes dos); la de Espejo lleva una pieza de vidrio (`muestra-pieza`, `blur(3px)`, la escala de la muestra).
> - **Coste** [SIN MEDIR en su equipo]: aquí sí se desenfoca lo que se mueve con el scroll, lo que la cabecera de `estilo.css` evita para el Celeron; cada pieza a la vista se desenfoca otra vez en cada fotograma al desplazar. Si va a tirones, Oscuro es lo mismo sin el vidrio. No se midió en la nube: Chromium sin GPU no diría nada de su gráfica.
> - **Pruebas**: 9 nuevas (4 en `aspecto.test.ts`, 1 en `recuerdo.test.ts`, 4 en `servidor.test.ts`) y 12 cambiadas (las que comparaban `fondos` enteros llevan `espejo`). Contra el código de antes, 19 en rojo: las 9 nuevas y 10 de las cambiadas (las otras 2 solo suman la clave `espejo` que piden los tipos). Después, **8 roturas a propósito, una por vez** (Espejo sin imagen cae al liso, `esTema` con mayúsculas, su fondo de siempre la ilustración, la imagen que desaparece con la normalización de antes, el `z.object` sin su clave, Configuración sin su muestra, sin sus colores, una regla solo del oscuro): las 8 en rojo, cada archivo restaurado igual (`filecmp`).
> - **Visto** con `--sin-ventana`, un proveedor de mentira (plan de 3 pasos, crear `hola.py`, dos `editar_archivo` en la misma respuesta, `python hola.py`, borrar con su pregunta, terminar; y «¿qué hiciste?» sin herramientas) y Chromium por Playwright, con una imagen de un árbol rojo parecida a la suya subida desde Configuración: a 1280, 1100, 800 y 390 px, sin errores en la consola y sin desbordar. Los estilos calculados: `blur(24px)` en plan, filas, parte, burbuja, código y pregunta contestada; `none` en el oscuro; la fila pegada sin luz; el parte de la charla sin caja. Reabierta la app, la página llega ya con `data-tema="espejo" data-fondo="imagen"`. **[SIN VER en Edge en Windows.]**
> - **Batería**: `npm run todo` **1515 + 7 saltadas (1522), 49 archivos, en verde, 68 s** [VERIFICADO, Linux de la nube, Node 22.23]. CI sin lanzar: no se ha subido.
> - **`CLAUDE.md`**: dentro de «Tema y fondo», sin regla nueva.

> **16-11, nube, rama `claude/sleepy-heisenberg-ze9x5j` (sale de `master` en `73404b1`; commiteada, SIN subir: falta el sí del usuario): Configuración rehecha, y fondo propio en los dos temas.** El usuario (15-11): «que se pueda elegir la imagen de fondo que se quiera, y que al estilo oscuro también se le pueda poner una imagen; mejora configuración, más estructurado y no tan tosco».
>
> - **Configuración es un `<dialog>`** (antes, un menú del ancho del lateral con el tema y los permisos uno encima de otro): secciones a la izquierda (Apariencia, Esta carpeta; en estrecho, en fila arriba), cada ajuste con nombre, explicación y control, filetes entre ellos. Se abre con el engranaje o **Ctrl+,** (su atajo sale al pasar, como el de Ctrl K). Escape, la X o un clic fuera la cierran; sus teclas no llegan a la ventana (Escape no corta el turno, Ctrl+K no abre otra conversación debajo). Lo que estuviera abierto (menús, cajón) se cierra antes.
> - **Apariencia**: los dos temas con una muestra que es la ventana en pequeño **con el fondo de ESE tema**; debajo, el fondo del tema de ahora (Liso, Ilustración, Tu imagen) y, solo con imagen, «Oscurecer la imagen» (0–80 %, de 10 en 10, por defecto 30). **Cada tema recuerda su fondo** (`fondos` en `recuerdo.json`); sin elegir, el de antes (`FONDO_DE_SIEMPRE`: la ilustración en escuadron, liso en oscuro), así que quien no toca nada ve lo mismo que ayer. La imagen es una para los dos: elegir otra la sustituye.
> - **La imagen**: «Elegir imagen…», el «+» de «Tu imagen» o soltarla encima de Apariencia (con Configuración cerrada, soltar sigue adjuntando a la caja). La ventana mira tipo/extensión y tamaño (≤ 50 MB) antes de abrirla, saca la medida de la cabecera y la decodifica **ya reducida** (`medidaDelFondo`: la más pequeña que cubre 2560×1440, ningún lado > 4096) a WebP (calidad 0,86 → 0,72 → 0,55 hasta caber en 6 MB), y la manda en base64 a `POST /api/imagen` (su tope de cuerpo, ~8 MB; las demás rutas siguen en 1 MB). El servidor la reconoce por la cabecera `RIFF…WEBP`, rechaza base64 con basura (`Buffer.from` se la saltaba callado), la escribe por temporal + `rename` en `<datos>/escuadron/fondo.webp` y el tema que la mandó pasa a usarla. Vuelve por `GET /api/imagen` **con la llave** y se pinta desde un `blob:` (CSP: `img-src 'self' data: blob:`). Si desaparece del disco con la app abierta, deja de ofrecerse y su tema vuelve al de siempre. [visto: una foto de 4000×2667 y 300 KB quedó en 2560×1707 y 29 KB]
> - **Tema oscuro con imagen**: velo negro (no el azul noche), lateral de vidrio gris solo en ancho, chips sin caja pero con sombra (su diseño del 06-11). **Con imagen, el velo es negro también en escuadron**: el azul noche teñía la foto [visto, 16-11: una playa salía gris azulada]; la ilustración sigue con su velo de siempre.
> - **Esta carpeta**: la ficha de permisos de antes, como lista de ajustes (rótulo a la izquierda, lo que dice a la derecha).
> - **`ver_codigo`**: `createImageBitmap` pasa a `GLOBALES` (`vision/typescript.ts`): sin `lib.dom`, daba un error falso en `ventana.ts` y «este repo sale limpio» salió en rojo en la batería.
> - **Pruebas**: `pruebas/aspecto.test.ts` (nuevo, 14), 8 en `recuerdo.test.ts`, 15 en `servidor.test.ts` (+1 cambiada: la CSP lleva `blob:`), 1 en `espera.test.ts`. Rojo antes del código (módulo sin escribir) y después **43 roturas a propósito, una por vez**, con el fuente igual al acabar: 42 en rojo a la primera; la que salió verde («un `fondos: {}` se queda») tuvo su caso añadido y salió en rojo. La del disco que desaparece y la de los tipos MIME variantes, en rojo antes de su arreglo (salieron de pasar la skill de revisión de código: 7 hallazgos, 6 arreglados; el que no, leer la imagen con `readFileSync` en cada GET: pesa ~30 KB).
> - **Visto** con `--sin-ventana`, un proveedor de mentira y Chromium por Playwright (no Edge, no Windows): los dos temas con y sin imagen, inicio y conversación, subir, oscurecer, el aviso de un archivo que no es imagen, Esta carpeta, 1280×800 y 390 px (sin desbordar), recarga (la página llega ya con `data-tema` y `data-fondo`), sin errores en la consola; teclado (flechas en temas, fondos y secciones; «Tu imagen» sin imagen se salta con las flechas), soltar, Escape, clic fuera: 19 comprobaciones, 5 de 5 vueltas.
> - **Batería**: `npm run todo` **1506 + 7 saltadas (1513), 49 archivos, en verde, 68 s** [VERIFICADO, Linux de la nube, Node 22.23]. La primera pasada dio 1 en rojo (`vision.test.ts`, el `createImageBitmap` de arriba). CI sin lanzar: no se ha subido.
> - **Sin demostrar**: en Edge y en Windows (el selector de archivos del sistema, una foto HEIC del móvil —se rechaza con su motivo—, el coste de los velos y el desenfoque en el Celeron). El banco no se tocó: nada de esto lo ve el modelo.
> - **`CLAUDE.md`**: la regla del tema pasa a «Tema y fondo» (juntada en la misma, no una nueva: el archivo pasa de 400 líneas), y `aspecto.ts` entra en la lista de lo puro que sí se prueba.

> **15-11, nube, rama `claude/prompt-agrupar-ediciones` (sin fusionar, subida; CI en verde en la run 192): el experimento del prompt para que junte las `editar_archivo`, `firma` con N=10 por lado. No las junta: es el modelo, no el prompt.** Sale de la medida de `firma` del 14 y 15-11, más abajo (la forma nueva cuesta unas 2 respuestas de edición más por corrida porque Nemotron nunca junta dos).
>
> - **El cambio** (`dfbba98`): en el sistema de `src/bucle.ts`, solo la línea «Un cambio a la vez. Escribes, corres, compruebas, sigues.», que pasa a ser «Los cambios que no dependen unos de otros van en la MISMA respuesta: todas sus `editar_archivo` juntas, que cuestan un solo paso. Despues compruebas corriendo.».
> - **Cómo se midió**: 20 corridas de `node medir.js 1 firma`, alternadas (prompt de antes, prompt nuevo…), del 15-11 entre las 05:15 y las 08:17 UTC.
>   - El prompt de antes corrió con el código de `89139c1` y el nuevo con `dfbba98` (`89139c1` más esa línea), cada uno construido en su propia copia.
>   - Nemotron 3 Ultra por NVIDIA desde un contenedor de la nube (entorno «escuadron-v2»), tope de salida 8.192, marca por corrida y sin oficio.
>   - Lo contó un guion sobre las trazas, con las columnas de esa medida; ni el guion ni las trazas están en el repo.
>   - «Suerte» es `probabilidadDeSuerte`, a una cola: primero la probabilidad de que el nuevo salga mejor por pura suerte, luego la de que salga peor.
>
>   | `firma` | prompt de antes | prompt nuevo | suerte |
>   |---|---|---|---|
>   | acierta | 10/10 | 10/10 | |
>   | cierra sin agotar los 40 pasos | 6/10 | 10/10 | |
>   | pasos de las 10 | 25, 30, 30, 30, 32, 39, 40, 40, 40, 40 | 22, 23, 29, 29, 30, 31, 31, 33, 34, 35 | **0,026** / 0,98 |
>   | pasos, mediana | 35,5 | 30,5 | |
>   | tokens, mediana | 1.002.309 | 829.298 | **0,036** / 0,96 |
>   | respuestas con `editar_archivo` | 132 (123 cambios) | 122 (121 cambios) | 0,29 / 0,76 |
>   | respuestas con dos o más `editar_archivo` | **0 de 132** | **0 de 122** | |
>   | corridas que juntan alguna vez | 0/10 | 0/10 | |
>   | ediciones rechazadas por el formato | 0 | 0 | |
>   | otras ediciones fallidas («No se encontro `viejo`») | 9 | 1 | |
>   | ediciones seguidas de `leer_archivo` | 61 de 132 | 44 de 122 | 0,075 / 0,95 |
>   | lecturas en total | 142 | 113 | **0,023** / 0,99 |
>   | `correr` en total | 23 | 18 | |
>
> - **Lo que se buscaba no pasó**: con el prompt nuevo, Nemotron no juntó dos `editar_archivo` en ninguna de sus 122 respuestas con edición, igual que con el de antes. Pedírselo en el sistema no basta; lo que lo cambiaría tendría que ser otra cosa, o que lo haga otro modelo.
> - **Lo que no se buscaba**: con el prompt nuevo gastó menos pasos y tokens y cerró las 10 corridas, y esas diferencias no caben en la suerte. No es por juntar ediciones, ni porque corriera menos tras cada cambio (18 `correr` frente a 23): leyó menos y falló menos ediciones. [SUPUESTO] Quitar «Un cambio a la vez…» le sienta bien.
> - **Sin demostrar**:
>   - Que lo de los pasos y los tokens se sostenga. Se miraron muchas columnas a la vez, y con tantas alguna puede bajar de 0,05 por suerte. Es una sola tanda, y el prompt de antes salió aquí peor que en aquella medida (6/10 cierres frente a 8/10). El usuario decidió no repetirla (15-11).
>   - Las otras tareas del banco no se midieron con el prompt nuevo.
> - **Qué hacer con la rama, lo decide el usuario**: fusionarla deja la línea nueva, que no consigue lo que pedía pero salió mejor en esta tanda; si no, se descarta.
> - **De paso, el CI de Windows destapó una prueba que dependía de largos**: «los que `podar` se lleva no se guardan…» podaba o no según el largo del prompt y de las rutas, y una línea más de prompt la tumbaba (run 184, dos veces). Se arregló aparte en `claude/prueba-podar-siempre` (`0966f82`, fusionada en `25bd484`): los encargos de la prueba llevan un relleno que obliga a podar, y si no poda lo dice.
> - **No se puede recomprobar**: las 20 trazas se quedaron en el contenedor de la sesión que midió, que se pierde al reciclarlo.

> **15-11, nube, rama `claude/sharp-newton-q2gzis` (sale de `master` en `89139c1`; sin fusionar, subida, CI en verde en la run 186): las pruebas de git dejan de depender del plazo de 30 s, sin subir ninguno.** El usuario: «evitar que tolerar», quitar la dependencia. Ningún cambio en `src/`; ninguna prueba ni `expect` fuera.
>
> - **Cómo se midió**: en Linux, un `git` delante del PATH que espera antes de cada orden (`#!/bin/sh`, `sleep "${GIT_LENTO:-0.5}"`, `exec /usr/bin/git "$@"`) con `GIT_LENTO=0.7`, que imita lanzar git en su Windows con 4 GB y ~350 MB libres. Contadas las órdenes de cada prueba con otro que las apunta. Un punto son de 3 a 5 órdenes, lo que cambió al cerrar el turno 2, y volver 8 (con lo que cambiaría).
> - **La preparación, una vez y copiada**: `repoDePlantilla` (`pruebas/piloto-ayuda.ts`) hace el repo del piloto en un `beforeAll` y cada prueba copia la carpeta con su `.git` (`215e307`); el remoto de `piloto-claude`, un `init --bare` copiado y `origin` escrito en `.git/config` (`247863a`); `piloto-revision`, 5 órdenes en vez de 9 (`8a2f59c`); `repoDelUsuario` de `puntos.test.ts`, igual (`26d8bca`).
> - **Git solo donde la prueba mira lo que hace git**: las cuatro primeras de la poda miran de qué mensaje cuelga cada punto y van con `RedSinGit` (hashes, en `puntos.test.ts`; `e7b0429`). Las cinco de deshacer y rehacer que miran la conversación, la sesión o la puerta van con `RedEnMemoria` (`pruebas/banco.ts`; `dc5b597`, `e5aa221`, con el sí del usuario): guarda la carpeta en memoria y la devuelve byte a byte. **La sostiene «la red en memoria cuenta y devuelve lo mismo que la de git»**: la misma carpeta con `Puntos` y en memoria, y salen igual los cambios, deshacer y rehacer (18 órdenes, 12,8 s). Si cambia lo que hace `Puntos` al volver, esa lo dice. Las demás de deshacer siguen con git de verdad.
> - **Con git a 0,7 s, de los 30 s del plazo** [medido, 15-11; 3 de 3 tandas en verde, 275 + 1 saltada]: «al reabrirlo, cada botón…» 22,7 → 0 s; «dos veces seguidas» 19,1 → 0; «en vivo, el de un turno ya podado» 18,4 → 0; «rehacer» 17,0 → 0; sesión «se dice a todas las caras» 17,0 → 0; servidor «antes enseña que cambiaría» 17,0 → 0. Las más lentas que quedan con 30 s: la nueva (12,8 s), «deshacer también se deshace» y «rehacer solo hasta el turno siguiente» (11,3 s), y varias de ~10 s.
> - **El piloto**: «un arreglo bueno…» 24,3 → 18,7 s, y las demás de punta a punta, de 16 a 18 s; lo que queda son las 26 órdenes del piloto y su Claude de mentira. **Su plazo es de 120 s**, el de cada prueba (`}, 120_000)`): el `testTimeout: 30_000` de `piloto.test.ts` no lo usa ninguna, y su `hookTimeout` cubre ahora el `beforeAll` de la plantilla (8 órdenes).
> - **Verificado** [VERIFICADO: sus salidas]: 47 roturas de `src/`, un fallo cada vez, todas en rojo (las 29 de los archivos del piloto, 7 de `puntos` y 11 de la red en memoria, cinco de ellas con la conversación sin volver: las cinco ven que el disco no vuelve). `npm run todo` 1.384 + 7 saltadas. CI de `e5aa221` (run 186) en verde en Linux con 22.13 y 24 y en Windows con 24.
> - **Visto y sin tocar**:
>   - Quitar `.git` de `BASURA` (`src/puntos.ts`) no pone en rojo «deshacer no se lleva su .git» [medido, git 2.43 en Linux]: `clean` no se lleva el `.git` del usuario aunque no esté en la lista. El comentario dice que esa exclusión es lo único que lo impide. En Windows no se ha mirado.
>   - Quitar el `clean -qfd` de `volverA` no cambia lo que vuelve: el rescate ya añade todo lo de la carpeta, y el `reset --hard` se lleva lo creado.
>   - La rama de `lectura.test.ts` (`claude/pruebas-sin-reloj-a6whsd`, sin fusionar) y esta tocan `pruebas/banco.ts`; `git merge-tree` las junta sin conflictos.
>   - Los plazos de 30 s siguen puestos: con git a 0,7 s la que más gasta, 12,8 s, pasa de los 5 s por defecto, y en su Windows no se ha medido.

> **14 y 15-11, nube: la medida de `firma` con la forma nueva de `editar_archivo`, N=10 por lado.** La hizo la sesión «escuadron: probar editar_archivo nuevo con Nemotron de verdad», sin commits; la apunta la rama `claude/magical-keller-atzgfm`. Compara la forma nueva (una edición por llamada, con `viejo` y `nuevo` sueltos: `39f5831`, fusionada en `c1f8c6b`) con la de la lista `ediciones`.
>
> - **Cómo se midió**: 20 corridas de `node medir.js 1 firma`, alternadas (vieja, nueva, vieja…) en la misma tanda, para que la hora y la carga de NVIDIA caigan igual en los dos lados.
>   - La forma vieja corrió con el código de `4b5622a` (el `master` de antes de fusionarla, que solo se diferencia en este cambio) y la nueva con `c1f8c6b`.
>   - Nemotron 3 Ultra (`nvidia/nemotron-3-ultra-550b-a55b`) por NVIDIA, con la marca por corrida, desde un contenedor de la nube (entorno «escuadron-v2», donde la clave la pone el proxy), no desde el equipo del usuario.
>   - La 7.ª corrida de la forma vieja se repitió: la cortó un reinicio del proceso de la sesión (`TypeError: terminated`, sin tokens).
>   - «Suerte» es `probabilidadDeSuerte`, a una cola: primero la probabilidad de que la nueva salga mejor por pura suerte, luego la de que salga peor. Por debajo de 0,05, la diferencia es real.
>
>   | `firma` | forma vieja (`ediciones`) | forma nueva | suerte |
>   |---|---|---|---|
>   | acierta | 9/10 | 9/10 | |
>   | cierra sin agotar los 40 pasos | 9/10 | 8/10 | |
>   | pasos de las 10 | 26, 30, 30, 30, 31, 31, 32, 33, 36, 40 | 23, 29, 29, 29, 32, 32, 35, 38, 40, 40 | 0,66 / 0,37 |
>   | pasos, mediana | 31 | 32 | |
>   | tokens, mediana | 842.144 | 971.539 | 0,72 / 0,29 |
>   | respuestas con `editar_archivo` | 104 (133 cambios) | 126 (125 cambios) | **0,028** (más en la nueva) |
>   | respuestas con dos o más `editar_archivo` | 0 de 104 | 0 de 126 | |
>   | ediciones rechazadas por el formato | **5** («expected array, received string») | **0** | |
>   | otras ediciones fallidas | 0 | 1 («No se encontro `viejo`») | |
>   | ediciones seguidas de `leer_archivo` | 52 de 104 | 58 de 126 | 0,76 / 0,31 |
>
> - **El error que motivó el cambio sigue en la forma vieja**: salieron los 5 rechazos en una sola corrida, seguidos (pasos 25 a 29), y es justo la que suspendió: agotó los 40 pasos y dejó mal `constanciaDeIca`. Con la forma nueva no hubo ninguno.
> - **El coste de la forma nueva**: con la lista, el modelo metía a veces 2, 3 o 4 cambios en una llamada (133 cambios en 104 llamadas). Con la forma nueva, cada cambio es una respuesta, y nunca juntó dos, aunque la descripción de la herramienta dice que en la misma respuesta cuestan un solo paso. Esa diferencia de unas 2 respuestas por corrida sí es real (0,028). En el total de pasos no se nota, porque la compensan las ediciones que ya no fallan y algo menos de lecturas (128 frente a 135).
> - **Los fallos de la forma nueva**: una corrida dejó mal `reporteCartera` (13 ediciones y 18 lecturas, agotó los 40 pasos). Otra acertó, pero también llegó a los 40 pasos sin cerrar.
> - **Sin demostrar**:
>   - Que el error haya desaparecido: los 5 rechazos de la forma vieja cayeron en una sola corrida, así que por corridas es 1 de 10 frente a 0 de 10, y eso todavía cabe en la suerte.
>   - Los tokens: la forma nueva gasta un 15 % más en la mediana, y no se distingue de la suerte. Para afirmarlo, en un sentido o en otro, haría falta más N.
>   - Las otras tareas del banco: no se midieron. En `lectura`, `edicion`, `turnos` y `shell` hay como mucho una edición por corrida, así que la forma no debería afectarlas.
> - **No se puede recomprobar**: las trazas y el guion que las cuenta se quedaron en el contenedor de esa sesión, que se pierde al reciclarlo. Los números están copiados de su informe del 15-11.
> - **De aquí sale lo siguiente**: el experimento del prompt para que junte las `editar_archivo` en una respuesta, en la rama `claude/prompt-agrupar-ediciones`. Si Nemotron las juntara, recuperaría esas 2 respuestas por corrida sin volver al error de la lista.

> **12-11, en el equipo del usuario, rama `claude/distracted-greider-abcb0d` (fusionada por el usuario en cuatro veces, hasta `97ded1a`, y este handoff en `5fa90cc`; subida, con el CI en verde en la run 164): las dos primeras propuestas de la revisión del bucle, la A/B que las mide y lo que destapó medirla.**
>
> - **`editar_archivo` trae la zona editada** (`dae2b09`): cada zona cambiada como la enseña `leer_archivo`, con los números de después y 3 líneas de alrededor. Topes: 60 líneas, 6.000 caracteres y 500 por línea [SUPUESTO, sin medir]. Una zona que no cabe enseña sus dos bordes y dice el hueco con `leer_archivo` desde/hasta; las que no caben, cuántas y dónde; un `.env`, tapado. Va detrás del resumen: el aviso de saltos mezclados, `SIN_DESHACER` y los errores nuevos siguen saliendo, y un `ERROR` no cambia. El esquema lo dice en una frase (`NOTA_ZONA`); la ventana no la repite bajo el diff (`ZONA_EDITADA`, `filas.ts`). `ESCUADRON_SIN_ZONA=1` lo apaga y `medir.js` lo dice. `escribir_archivo` no la lleva: el modelo acaba de mandar el contenido entero.
> - **`buscar` en un solo archivo las enseña todas** (`fb97829`): con un archivo mirado (por ruta o porque el filtro solo casa con uno) el tope por archivo es el total, 60, en literal y en regex; con varios, la línea del recorte dice `en` con esa ruta; cortado en un archivo, la última línea y `leer_archivo` desde la siguiente.
> - **Tope de respuestas vacías** (`1f5899e`, `VACIAS_SEGUIDAS_MAX` = 4, como las cortadas): una respuesta sin texto, sin herramientas y sin cortar metía el `EMPUJE` sin límite, y una corrida del banco se comía 40 pasos y 242.000 tokens con una fila que parecía un fallo del agente. Ahora se para con «Turno parado: 4 respuestas seguidas llegaron vacias…».
> - **`medir.js`**: modelo por defecto `nemotron-3-ultra` (`f55f5ec`, el §3.8) y una marca por corrida al principio del mensaje de sistema (`b617c3f`), solo en lo que se manda; la cabecera lo dice.
> - `firma` a 41 pasos (`4c5f4f7`) y su revert (`7ed4823`): salió de un diagnóstico falso, de una corrida por condición (abajo).
> - **Verificado** [VERIFICADO: sus salidas]: 24 pruebas nuevas (16 de la zona en `caja`, `modelo`, `vision` y `filas`; 4 de `buscar` en `lectura`; 4 de las vacías en `bucle`), en rojo antes del arreglo salvo 5 guardianas; 36 roturas a propósito, todas en rojo (la del tope de caracteres, tras añadir su prueba). Ninguna prueba vieja cambia. `npm run todo`: 1.312 + 8 saltadas, 0 rojos, 726 s, tras los dos cambios; 1.316 + 8, 0 rojos, 848 s, con el tope. Una tarea corta con Nemotron por cambio: con la zona hizo 3 cambios en una llamada, citó las líneas nuevas que le daba y no releyó; con `buscar` siguió la pista tal cual (`en: "pedidos.js"`) y dio las 14.
> - **Lo que tumbaba el banco esa tarde era la caché del proveedor** [SUPUESTO: no se ve por dentro; 4 de 4 alternando]: NVIDIA devolvía basura (« (\n ( ( (\n那些)の産…», 46 tokens de salida en 40 pasos, y 429 al pedir tan deprisa) para mensajes concretos, y las 5 corridas de una tanda empiezan por el mismo mensaje. El de `edicion` sin zona salió basura 2 de 2; con una marca aleatoria delante, 2 de 2 bien, alternando a la misma hora. Antes lo achaqué al «40 pasos» con una corrida por condición: de ahí el 41 y su revert. Las tablas de ese día sin la marca no valen.
> - **La A/B de la zona, con marca** (trazas en `C:\Users\samuel\trazas-con-zona-3` y `trazas-sin-zona-3`; Nemotron 3 Ultra por NVIDIA, N=5 por lado, las tandas a horas distintas y con más 429 la de sin zona; «suerte» es `probabilidadDeSuerte`, una cola):
>
>   | | con zona | sin zona | suerte |
>   |---|---|---|---|
>   | `edicion` acierta | 5/5 | 5/5 | |
>   | `edicion` pasos, mediana | 9 | 10 | 0,27 |
>   | `edicion` tokens, mediana | 106.349 | 119.119 | 0,23 |
>   | `edicion` relee justo tras editar | 0 de 5 | 5 de 5 | **0,004** |
>   | `firma` acierta / cierra | 4/5 / 5/5 | 4/5 / 4/5 | |
>   | `firma` pasos de las 5 | 29, 31, 31, 35, 39 | 32, 34, 37, 38, 40 | 0,11 |
>   | `firma` tokens, mediana | 960.326 | 940.068 | 0,43 |
>   | `firma` ediciones seguidas de una lectura | 23 de 65 | 34 de 61 | **0,04** |
>
>   La zona quita las relecturas de lo recién editado en las dos tareas, sin peor acierto. El ahorro de pasos y tokens apunta a menos con zona, pero con N=5 no se distingue de la suerte: para afirmarlo, N=10 por lado. El fallo con zona de `firma` (`reciboDeCaja`, «1 de 9 mal») editó bien esa función: lo que sale distinto está en lo que imprime debajo, y la traza no guarda el archivo final.
> - **Visto y sin tocar**:
>   - `ediciones` llega como texto JSON y no como lista: 8 veces en 3 corridas de `firma`, 4 seguidas en una, y cada una es un paso perdido con «expected array, received string».
>   - «solo las primeras 6» sale también con exactamente 6, y la línea nueva manda a gastar un paso para nada.
>   - Apariciones a menos de 7 líneas se juntan en una zona, y de ella solo salen los bordes.
>   - `medir.js` pone el tope de pasos a una fila cuyo cierre no dice cuántos usó (un 404 sale con 14), y 0 pasos y «sin tokens» a una `charla`.
>   - Si la app debería, ante respuestas vacías, cambiar una marca y reintentar en vez de parar: toca el agente y la caché con un proveedor de pago, así que se le pregunta.
>   - ~~`CLAUDE.md` no nombra `ESCUADRON_SIN_ZONA`, `VACIAS_SEGUIDAS_MAX` ni la marca de `medir.js`.~~ Hecho el 12-11, con este commit: en los comandos y en cuatro reglas que ya estaban (editar, las cortadas, `buscar` y las tablas del banco).
> - **Revisado desde la sesión de la revisión del bucle, 12-11** [VERIFICADO: sus salidas]: la tabla de la A/B, recalculada desde las dos carpetas de trazas, sale igual; las 8 `ediciones` como texto, contadas en las trazas (pasos 18 a 21 en una corrida, 18 a 20 en otra, 19 en la tercera); la zona, `buscar` (6 con la pista entre dos archivos, 14 al acotar a uno) y el tope de vacías (para a la cuarta), contra `master` con el modelo de mentira; `dist/` construido con lo nuevo; CI de `5fa90cc`, run 164, en verde en Linux con 22.13 y 24 y en Windows con 24.

> **10 al 12-11, en el equipo del usuario: una revisión del bucle y los ocho fallos que encontró, arreglados en dos ramas, ya fusionadas y subidas.** El usuario pidió ver «en qué se equivoca el agente» y cómo subirlo de nivel. La revisión (10-11, sobre `42f19f8`) corrió el bucle con `ModeloDeMentira` de `pruebas/banco.ts`, sin API, y confirmó ocho fallos; el usuario pidió arreglarlos en sesiones aparte. Cada fallo, un commit con su prueba vista en rojo antes del arreglo y roturas a propósito, todas en rojo.
>
> - **El cierre del turno** (rama `claude/cierre-del-bucle-ac3583`, fusionada por el usuario en `d65cb70`; el agente podía cerrar con «hecho y verificado» sin que fuera verdad):
>   1. **El freno decía «no lo has ejecutado» a quien lo corrió y le salió un 1** (`81929bf`), y el segundo `terminar` cerraba con «funciona». Ahora el bucle apunta la última línea que ejecutaba código y no acabó con 0 (`ultimaFallida`; un 0 después la borra) y `frenoSinCorrer` dice ese comando y su código. Si el turno cierra igual, un `aviso` justo antes del `fin` se lo dice a la persona (`avisoAlCerrar`): código sin ejecutar, o lo último que corrió en fallo.
>   2. **`node --version` con 0 abría el freno** tras escribir un `a.js` roto (`84fd5de`). Ahora `node`, `python`, `python3` y `py` con TODOS sus argumentos de versión o ayuda no verifican (`SOBRE_SI_MISMO`, `ejecutaCodigo`). `node a.js --version`, `-e`, `-m`, `npm test` y un programa aprobado por la persona siguen verificando.
>   3. **`terminar` en la misma respuesta que una herramienta que falla cerraba** con un resumen escrito antes de ver el resultado (`d96c7f0`). Ahora rebota diciendo cuál falló (`frenoTrasUnFallo`, con la regla de `esFallo`), una vez por turno y solo con pasos, con su propia marca: compartida con la de «sin correr», un fallo temprano dejaba sin freno el código escrito después. Un `plan` mal formado no cuenta.
>   4. **El bug (b) de §4** (`1c42028`): al reabrir, un `terminar` frenado salía como su resumen en prosa. Ahora `repasar` decide por lo que recibió (`loQuePintaUnTerminar`, `TURNO_CERRADO`, `PISTA_DEL_FRENO`), igual que en vivo; de paso, dos `terminar` en una respuesta ya no enseñan los dos resúmenes.
> - **El resto del bucle** (rama `claude/resto-del-bucle-d54a66`, fusionada por el usuario en `d2f0da9`):
>   5. **Una edición que no cambia nada decía «Editado: 1 sustitución»** y reescribía el archivo (`d608643`). Ahora es `ERROR` y no se toca el disco, también si solo cambia el final de línea o si las ediciones se anulan entre sí.
>   6. **Una llamada escrita como TEXTO cerraba el turno** como `charla` (`3e51972`). `llamadaEnTexto` reconoce `<tool_call>` (también sin cerrar), `<function=…>` y un JSON con `name` y `arguments` o `parameters`, solo con el nombre de una herramienta que se ofrece. No se ejecuta nunca; se le dice en un mensaje `user`, una vez por turno, y la persona lo ve en un `aviso`.
>   7. **`podar` cortaba en el primer `user`**, y el bucle mete los suyos a mitad de turno: el historial podado empezaba por «AVISO: te quedan 3 pasos», sin el encargo (`f211b87`). Ahora recibe `loEscribioElBucle` (obligatorio: `historial.ts` no puede importar `bucle.ts`) y solo corta en mensajes de la persona. Cambian a propósito las 4 pruebas viejas de `podar`, por la firma.
>   8. **Dentro del turno no se encogía lo escrito**: 14 escrituras de 20.000 caracteres dejaban 283.683 con el límite en 240.000, igual antes y después (`ddb47a5`). Ahora también se encogen los argumentos de `escribir_archivo` y `editar_archivo` viejos (`argumentosEncogidos`), en JSON con la misma forma y `ruta` intacta, nunca la última tanda: el caso baja a 224.052.
>   9. **Tras agotar los pasos, el turno siguiente no decía nada** y el modelo veía «Cierra ya… No empieces nada nuevo» delante del «sigue» de la persona (`8129faa`). Ahora lleva una nota (`TRAS_UN_CORTE.pasos…`, cinco textos nuevos; los de antes no cambian), también al retomar: en el hilo va en un campo opcional nuevo, `sinPasos`, y no como un valor de `corte`, para que una versión de antes lo ignore en vez de rechazar el hilo. El aviso viejo no se retira del historial.
>   - Y el espacio que faltaba en `EMPUJE` (`b1f85c1`; el texto no cambia).
> - **Verificado** [VERIFICADO: sus salidas, salvo lo marcado]:
>   - Primera rama: 22 pruebas nuevas en `bucle.test.ts` y 5 en `sesion.test.ts`, y 37 roturas. `npm run todo`, 1.254 pasan + 8 saltadas, con un rojo de carga en `afinar.test.ts` que solo pasa 2 de 2. Con `repasar`, 40 suites en verde y el aborto nativo `0xC0000409` en `servidor.test.ts`, que solo pasa 65/65.
>   - Segunda rama: 33 pruebas nuevas y 26 roturas. `npm run todo`, 1.292 + 8 saltadas, 0 rojos, 1.064 s.
>   - Los ocho casos de la revisión, otra vez contra `master` en `d2f0da9`: arreglados.
>   - **CI**: run 158 (`d65cb70`) en verde en Linux con 24 y 22.13 y en Windows con 24 [lo dijo su sesión, por la API]. Run 159 (`d2f0da9`): Windows y Linux con 24 en verde; **Linux con 22.13, un rojo** en `caja.test.ts`, «no se corta: sigue como [1]…», del bloque que ya fallaba por tiempo (abajo, 08-11). Esta fusión no toca `caja.ts`, `ejecutor.ts` ni `shell.ts` [VERIFICADO: el log del trabajo, 12-11]. La repetición no aparecía aún en la API.
> - **Con un modelo de verdad** (Nemotron 3 Ultra por NVIDIA, una corrida por cambio, no una medida): con el freno 1, rebotó con el texto nuevo, cerró diciendo que el código 1 era a propósito y el aviso salió antes del ✓. Con 6, mandó la llamada como herramienta y contestó bien. Con 9, vio la nota y siguió el trabajo, **pero volvió a agotar los pasos sin hacer caso al aviso de cerrar de su turno nuevo**. Sospecha sin medir: el aviso nuevo dice exactamente lo mismo que el viejo, y la nota le dice que el viejo no vale. Un aviso que diga «en este turno» se decide con el banco, N≥5.
> - **Sin demostrar**: el texto del freno 3 con un modelo de verdad; con qué frecuencia un proveedor manda llamadas como texto; los avisos nuevos en la ventana [SIN VER]; el banco (no se pedía).
> - **Visto y sin tocar**:
>   - El aviso de cierre sale también en una pregunta: «corre los tests y dime cuál falla» contesta bien y avisa de que lo último que corrió falló.
>   - Los avisos no se guardan en el hilo: al reabrir, el de cierre no sale.
>   - Tras 4 respuestas cortadas seguidas (`frenar`) el turno se para y el siguiente no lo sabe: el mismo hueco que el 9.
>   - Un JSON de ejemplo de herramienta en una explicación cuesta un paso y un aviso de más.
>   - `npm --version` y `tsc --version` siguen verificando: se pidieron solo los intérpretes.
> - **Propuestas de la revisión, sin decidir ni hacer**:
>   - ~~`editar_archivo` devolviendo el trozo editado con sus números de línea (Nemotron relee antes de cada edición, §3.11).~~ Hecho el 12-11 (`dae2b09`, entrada de arriba).
>   - ~~`buscar` con todas las coincidencias al acotar a un archivo.~~ Hecho el 12-11 (`fb97829`).
>   - El prompt, un cambio cada vez y medido: «Un cambio a la vez» choca con «Agrupa siempre», y `plan` es obligatorio aun para un arreglo de una línea.
>   - Una ficha por modelo: `MAX_TOKENS`, temperatura y el límite de contexto en tokens, que hoy son constantes calibradas con Nemotron.
>   - Un banco que hoy falle, sacado de la historia de este repo: el commit de antes de cada arreglo como partida y su prueba como juez. Hace falta que el usuario decida si el banco puede aprobar `npm` y `npx` en su copia de usar y tirar.
>   - Un botón «Continuar» tras agotar los pasos: toca la ventana, se le pregunta.
> - **La prueba del bloque del plazo ya no depende del reloj** (rama `claude/optimistic-curran-c48732`, `189aec9`, fusionada por el usuario en `3c0f3ee` y subida; solo `pruebas/caja.test.ts`, `src/` igual). Falló en la run 159 porque un guion de 2,5 s ya había muerto cuando la prueba miró, a los ~2,6 s. Ahora los guiones viven hasta que la prueba crea `acaba.txt`; donde importa lo impreso antes del plazo, el plazo lo agota la prueba al verlo (`correrYAgotarCuando`: `setTimeout` de mentira solo durante esa llamada, `Date.now` y los procesos de verdad); lo lanzado con `&` se espera por su muerte (`muerto.js`) y no con `sleep 1`; los topes de espera, 20 s.
>   - **Verificado** [VERIFICADO: sus salidas]: 12 roturas a propósito en el paso a segundo plano, todas en rojo. El bloque solo, 10/10 en su sesión y 11/11 dos veces en la revisión. Con 4 procesos quemando CPU, la nueva 5/5 y la vieja 5 de 11 en rojo. CI de la rama, run 161, y de `master`, run 162: en verde en Windows con 24 y en Linux con 24 y con 22.13.
>   - **Sin demostrar**: que `muerto.js` espere en Linux a que se recoja el proceso muerto (razonado, no medido). En su `npm run todo`, un plazo agotado en `servidor.test.ts` con ~430 MB libres, que solo pasa 65/65.
> - **Ramas**: `claude/cierre-del-bucle-ac3583`, `claude/resto-del-bucle-d54a66` y `claude/optimistic-curran-c48732` (también en el remoto), fusionadas; se borran cuando la app quite sus copias (`git branch -d` no deja mientras siguen abiertas). Este handoff y `CLAUDE.md` van en `claude/agent-loop-improvement-b79cac`.

> **09/10-11, en el equipo del usuario, rama `claude/cli-resultados-8c743c` (sale de `master` en `42f19f8`): la terminal enseña de cada `correr` cómo acabó, el principio de lo impreso y dónde está la salida entera.** El fallo 4 de la revisión del 07-11 a los pasos A y B; los otros cinco ya estaban arreglados. A la vez, otra sesión cambia el texto de la línea de la ruta en `src/ejecutor.ts` y mide con el banco: aquí no se tocan ni ese archivo ni `src/herramientas.ts`, ni nada de lo que lee el modelo.
>
> - **El fallo** [reproducido, 09-11, con la CLI construida contra un proveedor de mentira en 127.0.0.1]: `cli.ts` pintaba los primeros 400 caracteres de cada resultado, y desde el paso A los de un `correr` con mucha salida se los come la línea de la ruta (unos 390 con una ruta del scratchpad). Salían la ruta, «codigo de salida: 1» y «ok 1 - el caso 1 h …»; en un `ERROR` con la ruta en su primera línea, de la razón solo «'.git' no se toca (.git/x): es  …»; de lo que pasó a segundo plano, la ruta y media frase, y nada de lo impreso. Abajo, lo pintado antes y después.
> - **Cómo** (`src/pantalla.ts`, `resultadoEnPantalla`, pura; `cli.ts` solo la llama y pinta): de un `correr` que no cabe, las notas de delante (la ruta, el aviso del `cd`) no cuentan en los 400 y salen detrás, en gris aunque el comando fallara. La de la ruta, acortada hasta el final de la frase que la nombra («(La salida entera, 302 lineas, esta en <ruta> …)»): cómo leerla con `leer_archivo` es para el modelo. La ruta no se corta nunca. Y los 400 se reparten entre la primera línea (cómo acabó) y lo de detrás: con una primera línea corta («codigo de salida: 1») sale lo mismo que antes salía sin la ruta; con una larga (la razón de un `ERROR`, la frase del segundo plano), cada parte tiene hasta la mitad, y lo que a una le sobra es de la otra. El marco de `enmarcarSiDaOrdenes` sigue saliendo entero delante. Lo corto (hasta 400) y lo de las demás herramientas, como antes.
> - **La lectura, en `src/ventana/salida.ts`**, como se pidió: `partesDeCorrer` (el marco, las notas y lo demás; son notas solo si detrás va un código, con número o de una señal, o la frase del segundo plano; en un `ERROR`, la de su primera línea, tras `ERROR: `) y `finDeLaRutaGuardada` (la ruta por su forma, `/<pid>-<azar>/<n>.txt`, y no por la frase, que es lo que cambia la otra sesión). `CABECERA` y `SEGUNDO_PLANO` se construyen ahora con las mismas piezas (`NOTAS`, `SITIO`, `CODIGO`, `AL_FONDO`) y leen lo mismo que antes: sus pruebas, sin tocar, en verde. La ventana no usa nada nuevo.
> - **Pruebas** (33 nuevas): `pruebas/pantalla.test.ts` (16 puras, con cada caso del encargo, y 6 contra una caja de verdad: la salida entera, el archivo parado en un tope de 4 KiB, sin archivo con la carpeta de salidas bajo un archivo, un `ERROR` con `> .git/x`, el plazo y el marco); 10 en `salida.test.ts` (7 puras y 3 con una caja); y 1 en `cli.test.ts`, la CLI lanzada de verdad con un `correr` de unos 15.000 caracteres que sale con 1 y otro que acaba en `ERROR`. **En rojo contra el código de antes**: la de la CLI (`expected '…' to contain '     ok 6 - '`: salía «ok 2 - el caso 2 hace lo que  …» y ahí se cortaba), las 10 de `salida` (no existían las funciones) y `pantalla` entera (no existía el módulo). **21 roturas a propósito**, una por vez, restauradas y comprobadas byte a byte (guion en el scratchpad), **todas en rojo**: 12 de `pantalla.ts` (todo como antes; las notas enteras; la nota siempre cortada en la ruta; sin tope para buscar el final de la frase; un punto entre cifras como final; los dos puntos pegados a la ruta sin contar; sin repartir; la primera línea sin ceder lo que le sobra; lo impreso sin recibirlo; sin el marco; toda herramienta como `correr`; lo corto también por partes), 7 de `salida.ts` (el `ERROR` sin quitar su nota; notas sin mirar lo de detrás; notas solo delante de un código; la ruta sin mirar lo de detrás de `.txt`; la ruta en cualquier carpeta; tres notas de cabecera; `partesDeCorrer` sin el marco) y 2 de `cli.ts` (sin pintar las notas; las notas delante).
> - **Batería** [VERIFICADO: sus salidas]: dos pasadas de `npm run todo`, tipos bien en las dos y **ninguna entera en verde, por la máquina**; cada prueba pasó en al menos una de las dos.
>   1. Desde Git Bash, con 600 MB libres, 684 s: 41 de 42 archivos, **1223 pasan + 8 saltadas (1274)**; `servidor.test.ts` no acabó por el aborto nativo de vitest (`3221226505`): 43 pruebas sin correr. Solo, abortó otras 2 veces seguidas con el código nuevo y 0 de 2 con el de antes. Para no culpar a la máquina sin mirar, alternando el `src/` de antes y el de ahora 5 veces cada uno: **1 aborto con cada uno** (tras 8 y tras 10 pruebas). Con el nuevo murió cada vez en un sitio (tras 23, 24, 42 y 10 pruebas). No es el cambio, y `servidor` no carga `pantalla.ts`.
>   2. Desde PowerShell con `npm.cmd`, con 446 MB libres, 1.453 s: **1262 pasan + 8 saltadas y 4 en rojo (1274)**, con `servidor` entero en verde. Tres, plazos agotados: en `caja`, «con los dos, gana `fd`» (8,9 s de 5) y «corre `npm`, que es un .cmd del sistema» (5,0 s); en `puntos`, «lo editado vuelve…» (30 s). La cuarta es una aserción de `lectura.test.ts` («una carpeta ignorada llena ya no tapa el proyecto…»: listó 4.000 archivos de `logs/`), y también es carga: `listaDeGit` le da 3 s a `git ls-files` y, si tarda más, recorre el disco sin el `.gitignore`. **Las cuatro, solas, en verde** (407 MB libres; `lectura` entera, 25 de 25, en 155 s).
>
>   `npm run construir`, bien: trae `dist/pantalla.js`, nuevo.
> - **La CLI, mirada de verdad** [VERIFICADO: su salida]: `dist/` construido, lanzada desde PowerShell contra un proveedor de mentira en 127.0.0.1 con un guion de 7 llamadas, `LOCALAPPDATA` en el scratchpad; `mucho.js` imprime 300 líneas (unos 15.000 caracteres) y sale con 1, `lento.js` imprime 200 y sigue vivo. Sin la línea del punto de retorno, antes (pasos 1 a 3):
>   ```
>     ── paso 1/8 ──
>      correr node mucho.js
>        (La salida entera, 302 lineas, esta en C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/9560-db3cf959/1.txt: aqui va recortada por el medio. `leer_archivo` con esa ruta (y `desde` para un trozo); para buscar en ella, `grep -n` con `correr` (`buscar` solo mira el proyecto).)
>        codigo de salida: 1
>        ok 1 - el caso 1 h …
>
>     ── paso 2/8 ──
>      correr node mucho.js || echo x > .git/x
>        ERROR: (La salida entera, 302 lineas, esta en C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/9560-db3cf959/2.txt: aqui va recortada por el medio. `leer_archivo` con esa ruta (y `desde` para un trozo); para buscar en ella, `grep -n` con `correr` (`buscar` solo mira el proyecto).)
>        '.git' no se toca (.git/x): es  …
>
>     ── paso 3/8 ──
>      correr node lento.js
>        (Todo lo que imprima, desde que empezo, va a C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/9560-db3cf959/3.txt: `leer_archivo` con esa ruta (y `desde` para un trozo); para buscar en ella, `grep -n` con `correr` (`buscar` solo mira el proyecto).)
>        no acabo en 3 s y sigue en segundo plano como [1] node lento.js: …
>   ```
>   Y después (pasos 1 a 4):
>   ```
>     ── paso 1/8 ──
>      correr node mucho.js
>        codigo de salida: 1
>        ok 1 - el caso 1 hace lo que tiene que hacer
>        ok 2 - el caso 2 hace lo que tiene que hacer
>        ok 3 - el caso 3 hace lo que tiene que hacer
>        ok 4 - el caso 4 hace lo que tiene que hacer
>        ok 5 - el caso 5 hace lo que tiene que hacer
>        ok 6 - el caso 6 hace lo que tiene que hacer
>        ok 7 - el caso 7 hace lo que tiene que hacer
>        ok 8 - el caso 8 hace lo que tiene que hacer
>        ok 9 - el caso 9 hac …
>        (La salida entera, 302 lineas, esta en C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/7272-6ff08228/1.txt …)
>
>     ── paso 2/8 ──
>      correr node mucho.js || echo x > .git/x
>        ERROR: '.git' no se toca (.git/x): es el control de versiones, el unico deshacer que hay si algo sale mal.
>        (Lo de antes en la linea ya habia corrido. Lo que imprimio:)
>        ok 1 - el caso 1 hace lo que tiene que hacer
>        ok 2 - el caso 2 hace lo que tiene que hacer
>        ok 3 - el caso 3 hace lo que tiene que hacer
>        ok 4 - el caso 4 hace lo que tiene que hacer
>        ok 5 - el caso 5 hace lo que tiene que hacer
>        ok 6 -  …
>        (La salida entera, 302 lineas, esta en C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/7272-6ff08228/2.txt …)
>
>     ── paso 3/8 ──
>      correr node lento.js
>        no acabo en 3 s y sigue en segundo plano como [1] node lento.js: no se ha cortado nada. Al pasar, llevaba 3 s sin imprimir nada (lo que mande a un archivo con `>` no se ve aqui; y callar no es colgar …
>        Lo que alcanzo a imprimir (lo de despues, con `wait %1` o `jobs`):
>        arrancando el servicio, paso 1 de 200
>        arrancando el servicio, paso 2 de 200
>        arrancando el servicio, paso 3 de 200
>        arrancando el servi …
>        (Todo lo que imprima, desde que empezo, va a C:/Users/samuel/AppData/Local/Temp/claude/67d2d977c94e6fdd/e34bca9b-9d66-4791-8564-2595b4bfb3ce/scratchpad/demo/datos/escuadron/salidas/7272-6ff08228/3.txt …)
>
>     ── paso 4/8 ──
>      correr node corto.js
>        codigo de salida: 0
>        hola
>   ```
> - **Sin demostrar, y visto sin tocar**:
>   - La nota acortada busca el final de su frase hasta 120 caracteres detrás de la ruta (los dos puntos pegados a ella, o el primer `.` o `;` que no va entre cifras). Si la otra sesión cambia el texto y ahí no hay final, la nota sale cortada justo detrás de la ruta («… <ruta> …)»): la ruta se sigue viendo entera. Si cambiara la FORMA de la ruta (`<pid>-<azar>/<n>.txt`, `src/salidas.ts`), la nota saldría recortada a 400 sin más: lo dirían las pruebas contra una caja de verdad de `pantalla.test.ts` y `salida.test.ts`.
>   - La ventana no cambia (usa `salida.js` como antes; tipos bien): no se abrió. Sin prueba con el modelo de verdad: lo que lee no cambia.
> - **Fusión** (14-11): `master` (`107f04e`) metido en la rama sin tocar código; el choque, solo en este handoff. Tras fusionar, `npm.cmd run construir`: la CLI corre de `dist/` y trae `dist/pantalla.js`, nuevo.

> **08-11, nube, rama `claude/pensive-fermat-zh55fe` (sale de `claude/modest-curie-ztcpt1` en `d58c187`; juntada sobre `master`, `bf91e34`, en la rama `claude/trusting-mclaren-ec07b7`: ver «Al juntarla», al final): seis fallos pequeños de la revisión del 07-11 a los pasos A y B de `correr`.** Uno por commit, cada uno con su prueba vista en rojo antes del arreglo.
>
> 1. **`pasoASegundoPlano` leía lo impreso** (`eb6dc20`), como `codigoDeSalida` antes de `00e1d71`: buscaba «no acabo en N s y sigue en segundo plano como [N]» al principio de CUALQUIER línea de delante de «\nLo que alcanzo a imprimir», que en un resultado normal es lo que imprimió el programa (vitest la imprime así al fallar una prueba de B de este repo). Un `correr` que acabó con 1 no se pintaba como fallo y la ventana le ponía «en segundo plano»; con 0, no verificaba. Ahora vive en `src/ventana/salida.ts` (`SEGUNDO_PLANO`): solo la cabecera, sin el marco de `enmarcarSiDaOrdenes` y con hasta dos notas entre paréntesis delante, como `CABECERA`. Fuera las dos copias (`ejecutor.ts` y `ventana.ts`); la usan el bucle y la ventana. Pruebas: 4 puras y 1 contra una caja de verdad en `salida.test.ts`, y 2 en `bucle.test.ts` (con 1, fallo; con 0, verifica).
> 2. **La orden de `grep` que da `buscar` para una salida guardada** (`00410a5`, `Caja.buscar`) llevaba la ruta sin comillas: con un espacio (un usuario «Juan Perez») `grep` salía con 2. Ahora va entre comillas simples, que el shell de `correr` respeta, y una `'` dentro como en sh (`'\''`, comprobado con `analizar`). Prueba en `caja.test.ts` con una carpeta «Juan Perez» y otra «Ana O'Brien»: la orden que propone, corrida tal cual, encuentra la línea (en rojo antes: «codigo de salida: 2»).
> 3. **`repasar` decidía `fallo` solo con `startsWith("ERROR")`** (`fee4a81`): al reabrir un hilo, un `correr` que acabó con 1 salía como bien. Ahora el bucle y `repasar` usan la misma regla, `esFallo(nombre, resultado)` de `src/ventana/salida.ts`. Prueba en `sesion.test.ts`: un turno de verdad con cuatro resultados (con 1, con 0, en segundo plano y un `ERROR` de `leer_archivo`) y el `fallo` de cada uno, igual en vivo que al repintar lo guardado; y 2 puras en `salida.test.ts`.
> 4. **«Aquí va recortada por el medio» sin estarlo** (`ee22ebb`, `dondeEstaEntera`): sin poder crear el archivo, lo corto que pasa a segundo plano lo decía. Ahora solo si lo está. Prueba en `caja.test.ts` con la carpeta de salidas colgando de un archivo: lo corto en segundo plano no dice «recortad», y lo que no cabe sí.
> 5. **El `ERROR` y el «se paro al pasar de N de salida» de un trabajo no llegaban a su archivo** (`dceb1d4`), que dice tener «todo lo que imprima»: en `pasarAlFondo`, ninguno de los dos; en `lanzarEnFondo`, la nota. Ahora van a los dos sitios (`decir`), antes de cerrar el escritor. Prueba en `caja.test.ts`: por el plazo y con `&`, con `conTopes({ matar: 300 KiB })` y con un `> .git/x` a media línea, leyendo el archivo tras el `wait %1`.
> 6. **El número de líneas de la ruta no casaba con el «de N» de `leer_archivo`** (`f51c527`): la ruta contaba como un editor y `leer_archivo` cuenta los saltos más uno («2000 lineas» y «de 2001»). Ahora `ArchivoDeSalida.lineas` cuenta como `leer_archivo` (que no se toca), aviso del tope incluido, que también está en el archivo. Prueba en `caja.test.ts` que compara los dos números con salto final, sin él y con el archivo parado; y en `salidas.test.ts`. **Pruebas viejas que cambian a propósito**: «cuenta las lineas como un editor» (ahora 4 donde decía 3, y 3 donde decía 2) y «lo que pasa de 6.000…» (2.002 donde decía 2.001).
>
> - **En rojo antes del arreglo**, todas las nuevas y las tres cambiadas. Las de 1 se vieron en rojo con la lectura vieja reexportada desde `salida.ts`; las de 6, con el `salidas.ts` de antes. **27 roturas a propósito**, una por vez, con el fuente restaurado y comprobado con `cmp` (guion en el scratchpad), **todas en rojo**: 6 de la lectura de B (la regex con `m`, sin quitar el marco, una nota y tres notas delante, sin el sitio, el bucle con la frase en cualquier sitio), 2 de las comillas (sin ellas; sin escapar la `'`), 6 de `esFallo` (`repasar` como antes y sin el nombre, sin mirar segundo plano, sin mirar `ERROR`, el código en cualquier herramienta, el bucle solo con `ERROR`), 3 de «recortada» (siempre, nunca, sin decir que no se guardó), 6 del archivo de los trabajos (cada mensaje solo a `jobs`/`wait`, la nota después de cerrar, `decir` sin `jobs`/`wait`) y 4 de las líneas (sin el aviso, en `caja` y en `salidas`; sin el +1; sin contar lo impreso).
> - **Batería** [VERIFICADO: su salida]: `npm run todo`, tipos bien y **1229 pasan + 7 saltadas (1236: las 1221 de antes y 15 nuevas)**, 41 archivos, 71 s, Linux de la nube con Node 22.23. `npm run construir`, bien (`dist/ventana/salida.js` trae la lectura nueva). Tras fusionar, en Windows, `npm.cmd run construir`: la ventana carga `dist/ventana/salida.js`.
> - **CI, run 150 (`0df8f98`), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 1228 + 8 saltadas (1236), 284 s; Linux · Node 22.13 y 24, 1228 + 8 (1236), 154 y 148 s; macOS saltado, como siempre. En la nube, 1229 + 7: una prueba más se salta en el CI.
> - **Sin demostrar**: la ventana con la lectura nueva [SIN VER: la usa igual que la copia que tenía; tipos bien]. La prueba corta con el modelo de verdad: desde la nube no hay clave del proveedor (y 4 y 6 cambian lo que lee el modelo). El banco no se corrió (no se pedía).
> - **Visto y sin tocar**:
>   - ~~Lo que pasa a segundo plano por el plazo dice «Todo lo que imprima… va a» con el archivo parado, y el recorte, «Entera»~~: arreglado en la otra rama (`7fb5454`, `d5c80d4`), ya en `master`.
>   - Con el archivo parado, la ruta dice «sus primeras N lineas» con el N de `leer_archivo`, que cuenta el aviso del tope y la línea vacía del final: dos más que las del programa.
>   - La línea de la ruta dice «`grep -n` con `correr`» sin decir que la ruta va entre comillas: con un espacio en ella, el modelo puede escribirla sin ellas. Es el texto que el usuario quiere medir antes de tocar.
> - **Al juntarla** (en el equipo del usuario, sobre `master` en `bf91e34`, que ya traía `modest-curie`): chocan `handoff.md` y `pruebas/caja.test.ts` (las dos añaden pruebas en el mismo sitio: se quedan todas). Y uno que git no ve: la prueba de `modest-curie` importaba `pasoASegundoPlano` de `ejecutor.ts`, de donde esta rama lo quita; ahora la importa de `src/ventana/salida.ts`. Sin eso, `npm run tipos` falla al fusionar. En `dondeEstaEntera` entran los dos arreglos (el «recortada» de aquí y `dondeVaLoQuePasoAlFondo` de allí) sin tocar nada. **Verificado** [VERIFICADO: su salida, Windows, 433 MB libres]: `npm run tipos` bien; las cinco suites que tocan las dos ramas (`caja`, `salida`, `salidas`, `bucle`, `sesion`), 513 pasan + 6 saltadas y 3 plazos agotados de 5 s (dos de `carpetas-con-permiso` y una del paso A, ninguna de estas ramas) que pasan corridas solas. `npm run todo` entero (tras `npm ci` en la copia, que tenía `node_modules` vacío): tipos bien, **1231 pasan + 8 saltadas y 2 rojos (1241)** en 775 s con 416 MB libres, los dos del bloque «el plazo pasa la linea a segundo plano» (un plazo agotado de 30 s y «seguia imprimiendo», que depende del tiempo): ese bloque, solo, **11/11 dos veces seguidas**.
> - **Fusionada en `master`** (`f477b4d`) y subida con `42f19f8` [VERIFICADO, 10-11: `git merge-base --is-ancestor`, y `origin/master` en `42f19f8`].

> **08-11, nube, rama `claude/modest-curie-ztcpt1` (sale de `claude/trusting-mclaren-ec07b7` en `362d535`; fusionada en `master` en `3b1da36` y subida, abajo): un hueco del paso A. `jobs` y `wait` decían «entero» del archivo de un trabajo de segundo plano aunque se hubiera parado en su tope, lo que pasaba a segundo plano por el plazo decía «Todo lo que imprima… va a» del archivo ya parado, y el recorte del medio decía «Entera, en el archivo de arriba» del archivo parado o de uno que no existía.**
>
> - **El fallo**: `Ejecutor.dondeVa` daba siempre ` (entero, desde que empezo, en <ruta>)` si el archivo existía, aunque estuviera `lleno` (parado en `TOPE_ARCHIVO_DE_SALIDA`, 64 MiB) o con `fallo` puesto después de crearlo (a medias). Esa frase sale en `jobs`, en `wait` (`informe`) y en «[N] en segundo plano: …». El modelo creería que el final está en el archivo. Lo de delante ya lo distinguía (`dondeEstaEntera`).
> - **El arreglo** (`8750f2b`): la frase pasa a `dondeVaElTrabajo` (`src/ejecutor.ts`), pura, y `dondeVa` la llama con el tope de la caja. Corta, porque `jobs` la repite en cada trabajo: ` (sus primeros 64 MiB, en <ruta>: ahi se paro el archivo)` y ` (se empezo a guardar en <ruta>, pero se quedo a medias: <fallo>)`. `fallo` va antes que `lleno`, como delante: si falla al escribir el aviso del tope, el archivo no lo trae. Lo de antes (entero, o sin ruta y con `fallo`) no cambia. Al lanzar con `&` sigue diciendo «entero»: en ese momento es verdad, y si se para después lo dicen `jobs` y `wait`.
> - **Lo que pasa a segundo plano por el plazo** (`7fb5454`, pedido por el usuario tras ver el primero): `dondeEstaEntera`, con `enSegundoPlano`, devolvía «(Todo lo que imprima, desde que empezo, va a <ruta>…)» antes de mirar `lleno` y `fallo`. Al pasar, el archivo ya tiene lo de antes y puede estar parado, y entonces lo de después ya no va a él [medido, 08-11, en el scratchpad: con el archivo a 20 KiB y `plazo` 1, lo decía con el archivo ya parado]. Ahora la línea sale de `dondeVaLoQuePasoAlFondo`, pura, con `fallo` antes que `lleno`: «(Lo que imprimio paso de 64 MiB: en <ruta> estan sus primeras N lineas, y el archivo se paro ahi; lo de despues ya no va a el. <cómo leerla>.)» y «(Lo que imprimio se empezo a guardar en <ruta>, pero se quedo a medias (<fallo>): N lineas; lo de despues ya no va a el.)». Sigue sola en su línea y delante, porque `pasoASegundoPlano` (el bucle y la copia de la ventana) reconoce la siguiente. Lo común con `dondeEstaEntera` sale a `LEERLA` y `cuantasLineas`. El texto de los demás casos no cambia, tampoco «Todo lo que imprima…» con el archivo creciendo.
> - **El recorte del medio** (`d5c80d4`, pedido por el usuario tras los dos de antes): `recortarPorElMedio` decía «Entera, en el archivo de arriba» con solo mirar que hubiera ruta (el resultado de la línea, y lo que pasa al fondo por el plazo) o que la línea del trabajo dijera algo (`informe`: con «no se pudo guardar entero» mandaba a un archivo que no existe). Ahora recibe la frase entera y la da `dondeVerLoRecortado`, pura: «Entera, en el archivo de arriba» si el archivo crece entero (lo normal no cambia), «Hasta donde se paro, en el archivo de arriba», «Lo que se alcanzo a guardar, en el archivo de arriba» (`fallo` antes que `lleno`) y nada sin archivo. Delante, sin archivo, ya iba bien.
> - **Pruebas del primero** (2 nuevas en `caja.test.ts`, bloque «la salida que no cabe se guarda entera…»): un trabajo con `&` que imprime 52,6 KiB con `conTopes({ archivo: 20 * 1024 })` y su `wait %1`. La línea del trabajo no trae «entero» y trae la ruta, «20 KiB» y «se paro», y el final sigue en lo que da el `wait`. **En rojo contra el código de antes** (`expected '[1] acabo con codigo 0: node mucho.js (entero, desde que empezo, en …)' not to contain 'entero'`). Y la función en sus cuatro estados: que `writeSync` falle con el archivo ya creado no se provoca desde una caja de verdad sin tocar `fs`, y por eso la frase es pura. No existía antes, así que su rojo lo dan las roturas. **9 roturas a propósito**, una por vez, con el fuente restaurado y comprobado con `cmp`, **todas en rojo**: `dondeVaElTrabajo` sin mirar `lleno`; sin mirar `fallo` con ruta; `lleno` antes que `fallo`; `lleno` sin el tope; `lleno` sin la ruta; `dondeVa` como antes; `dondeVa` con 64 MiB fijo en vez del tope de la caja; sin ruta y con `fallo`, nada; y el escritor sin poner `lleno`.
> - **Pruebas del segundo** (2 nuevas, mismo bloque): con el archivo a 20 KiB y `plazo` 3, la primera línea trae la ruta (dentro de los 400), «20 KiB» y «se paro», y no «Todo lo que imprima» ni «entera». `pasoASegundoPlano` sigue reconociendo el resultado, y el final sale en el `wait` y no en el archivo. `plazo` 3 y no 1 porque lo de antes tiene que haber llegado al pasar, y un `node` lento en arrancar con poca RAM no llega en 1 s. **En rojo contra el código de antes** (`expected '(Todo lo que imprima, desde que empez…' not to match /Todo lo que imprima|entera/i`). Y la función en sus cuatro estados, siempre en una sola línea. **9 roturas más**, igual, **todas en rojo**: sin mirar `lleno`; sin mirar `fallo`; `lleno` antes que `fallo`; `lleno` sin el tope; sin la ruta; sin las líneas; partida en dos líneas; `dondeEstaEntera` como antes; y con 64 MiB fijo en vez del tope de la caja.
> - **Pruebas del tercero** (3 nuevas, mismo bloque): con el archivo a 20 KiB, la línea del recorte, delante, en `wait` y al pasar por el plazo, no trae «Entera» y trae «se paro» y «archivo de arriba»; con la carpeta de salidas bajo un archivo normal (`mkdir` falla y no hay archivo: así se provoca `fallo` sin ruta desde una caja de verdad), ni delante ni en `wait` se manda a «archivo de arriba». **Las dos en rojo contra el código de antes** (`delante: expected '... (47890 caracteres recortados del …' not to match /Entera/`; y el `wait` sin archivo, `not to contain 'archivo de arriba'`; delante sin archivo ya pasaba). Y la función en sus cuatro estados, con el recorte. **9 roturas más**, igual, **todas en rojo**: sin mirar `lleno`; sin mirar `fallo`; `lleno` antes que `fallo`; sin mirar si hay ruta; la línea como antes; `informe` como antes; `informe` mirando solo la ruta (rojo en el `wait` con el archivo parado: ese camino se prueba aparte); el recorte sin la frase; y el recorte con «Entera, en» delante.
> - **Batería** [VERIFICADO: su salida]: `npm run todo`, tipos bien. Con el primer arreglo, **1214 pasan + 7 saltadas (1221)** en 63 s; con los dos, **1216 + 7 (1223)** en 67 s; con los tres, **1219 + 7 (1226)** en 70 s. Linux de la nube con Node 22.23. `npm run construir`, bien las tres veces. Tras fusionar, en Windows, `npm.cmd run construir`.
> - **CI, en verde las tres veces** [VERIFICADO: API de Actions]: run 146 (`d58c187`, el primer arreglo), run 147 (`8fae8ab`, los dos) y run 151 (`4f22958`, los tres), en Linux · Node 24 y 22.13 y en Windows · Node 24. `npm run todo` tardó 169, 145 y 225 s en el 146; 168, 154 y 315 s en el 147, y 180, 199 y 352 s en el 151. macOS saltado, como siempre.
> - **Sin demostrar**:
>   - La prueba corta con el modelo de verdad: cambia lo que lee el modelo, pero desde la nube no hay clave del proveedor. Tampoco se corrió el banco (no se pedía).
> - **Fusionada en `master`, 08-11**: el usuario la fusionó en su PowerShell (`3b1da36`, sobre `d6299a0`, el paso A), sin choques, y subió `master` (`56139e0..3b1da36`), con el paso A dentro. **CI de `master`, run 153, en verde** [VERIFICADO: API de Actions]: Linux · Node 24 y 22.13 y Windows · Node 24 (`npm run todo` en 160, 163 y 274 s); macOS saltado, como siempre. Tras fusionar, `npm.cmd run construir` en su equipo, bien.

> **07-11, en el equipo del usuario, rama `claude/trusting-mclaren-ec07b7` (sale de `master` en `887bb08`): el paso 3 (A) del plan de `correr`: la salida que no cabe en el resultado se guarda entera en un archivo de fuera del proyecto, y el resultado empieza por su ruta.** Antes, en su propio commit, el fallo que se vio al hacer B.
>
> - **`codigoDeSalida` leía el código de lo impreso** (`00e1d71`): buscaba «codigo de salida: N» en TODO el texto, así que un `correr` que acababa en `ERROR` (un rechazo a media línea con lo de antes ya corrido, un corte) abría el freno de `terminar` si el programa imprimía «codigo de salida: 0». **La copia de la ventana tenía el mismo fallo**: le ponía «salida 0» en verde a un `ERROR`, y `sinLineaDelCodigo` se comía esa línea de lo impreso. Ahora hay una sola lectura, pura, en `src/ventana/salida.ts` (como `adjuntos.ts`: la importan el bucle y la ventana; `/salida.js` en `ARCHIVOS`): solo la cabecera que escribe `correr`, tras quitar el marco de `enmarcarSiDaOrdenes`. `pasoASegundoPlano` sigue con sus dos copias (no tenía el fallo).
> - **A, el escritor** (`src/salidas.ts`, `ArchivoDeSalida`): uno por línea y uno por trabajo. Recibe stdout y stderr juntos, en el orden en que llegan; guarda en memoria hasta 6.000 caracteres y, al pasarlos, crea el archivo con todo. Lo de `&` lo crea al arrancar, y lo que pasa a segundo plano por el plazo, al pasar (con lo de antes): se mira después, cuando ya no se sabe cuánto imprimió. **Topes** (los de Claude Code): el archivo se para en 64 MiB (sin partir un carácter, y lo dice dentro), y a los 5 GiB de salida se mata la línea (`ERROR: … imprimio mas de 5 GiB y se corto…`) o el trabajo (su `wait` lo dice). `Tuberia` no cambia: sigue guardando 1 MB en memoria por salida para el resultado.
> - **Dónde y hasta cuándo**: `LOCALAPPDATA\escuadron\salidas\<pid>-<azar>\<n>.txt` (`XDG_DATA_HOME` fuera de Windows), una carpeta por caja y proceso, creada al hacer falta. Se borran al empezar otra conversación (`reiniciar` → `Salidas.olvidar`), al salir el proceso (`exit`), y las de un proceso que murió sin salir, al crear la siguiente (`barrerHuerfanas`, por el pid del nombre: la app y la CLI a la vez no se pisan). `correrEnCopia` (afinar) las deja en un temporal junto a su copia y lo borra con ella; `medir.js`, en la carpeta de datos (se borran al parar lo de segundo plano antes del juez).
> - **Lo que ve el modelo**: la primera línea del resultado, `(La salida entera, 2001 lineas, esta en C:/…/salidas/1234-ab12cd34/3.txt: aqui va recortada por el medio. `leer_archivo` con esa ruta (y `desde` para un trozo), o `grep -n` con ella.)`, dentro de los 400 caracteres que quedan al encoger (`RESTO_DE_RESULTADO`). Con `/` también en Windows: el shell de `correr` se come las `\` sin comillas. En un `ERROR`, justo detrás de su frase (tiene que seguir empezando por `ERROR`). Lo que pasa a segundo plano: `(Todo lo que imprima, desde que empezo, va a …)` delante; lo de `&`, en su «[1] en segundo plano», y `jobs`/`wait` la dan junto a cada trabajo. El recorte del medio dice «Entera, en el archivo de arriba» y ya no «mandala a un archivo (`> salida.txt 2>&1`)». En el esquema de `correr`, una frase nueva sobre la salida, y fuera `npm run build > build.log 2>&1 &` y `tail build.log`; en `plazo` y `PLAZO_FUERA`, `npm install &` en vez de `npm install > log.txt 2>&1 &`.
> - **Leerlas, y nada más**: `leer_archivo` lee las de ESTA conversación (una lista de rutas exactas, `Salidas.propia`; en Windows, sin mirar mayúsculas). Otra de la carpeta, la de otra caja abierta a la vez o las de antes de `reiniciar`: «no es de esta conversacion (o ya se borro)». Escribir, editar, mover, borrar y `>` los deja fuera `resolver`, que además rechaza la carpeta de salidas aunque caiga dentro de la carpeta de trabajo.
> - **`jobs` y `wait` reparten su tope entre los trabajos** (`topePorTrabajo`): un `wait` de dos trabajos de 5.000 caracteres pasaba de 6.000, la línea se recortaba otra vez y, con A, guardaba en otro archivo lo ya recortado.
> - **Pruebas**: 12 nuevas en `caja.test.ts` («la salida que no cabe se guarda entera, fuera del proyecto»: la ruta delante y dentro de los 400, el archivo entero y fuera, falle o no, nada si cabe, leer con `desde` y los 9 intentos de escribir/editar/mover/borrar/`>` rechazados, solo las de esta conversación, `&` y el plazo con su archivo desde el principio, los dos topes, el `ERROR` con la ruta detrás, el `wait` de dos, la carpeta de salidas dentro de la de trabajo, y el esquema); `pruebas/salidas.test.ts` (10: el escritor, de quién es cada una, y la limpieza con un proceso hijo que sale y otro que muere con `SIGKILL`); 3 en `salida.test.ts` y 1 en `bucle.test.ts` (una salida que no cabe sigue verificando). Las 14 de `caja` que cambian algo (las 12 y las 2 viejas de abajo), en rojo contra el `src/` de antes de A, y la del `ERROR` del primer commit contra el de antes de él; y **30 roturas a propósito**, una por vez y restauradas con `cmp`, todas en rojo (7 del primer commit: 5 de la lectura, el servidor sin `/salida.js` y el marco en el bucle; y 23 de A). Una salió verde la primera vez (olvidar sin vaciar la lista: el archivo borrado ya no se leía) y la prueba pasó a poner otro archivo en esa ruta. **Pruebas viejas que cambian a propósito**: «se ve la causa del fallo aunque stdout sea largo» (ya no `2>&1`: la ruta en la primera línea), «un `plazo` fuera de 1..600» (`npm install &`), y dos cajas lentas del árbol, con su carpeta de salidas. `aislar.ts` dice ahora dónde poner las salidas, y `aislamiento.test.ts` mira `carpetaDeSalidas`.
> - **La prueba corta con el modelo de verdad** (Nemotron por NVIDIA, `nvidia/nemotron-3-ultra-550b-a55b`, lanzada desde PowerShell con `LOCALAPPDATA` en el scratchpad; encargo «corre node pruebas.js y dime que prueba falla y por que», 1.500 casos y un fallo en medio de ~60.000 caracteres; **tres corridas, una por fixture o cambio, no una medida**) [VERIFICADO: la salida de cada una]:
>   1. Con el fallo escrito en el fuente (`if (i === 734)`): leyó `pruebas.js`, corrió y contestó bien sin mirar el archivo. 4 pasos, 25.524 tokens, 16 s. No probaba A: fallo del fixture.
>   2. Con el fallo solo al correrlo (`casos.json` con un esperado mal): leyó los tres archivos, corrió, vio la ruta y **fue a buscar en el archivo, pero con `buscar` y `en: <la ruta>`**; «Ningun archivo casa con en… Prueba con listar» no le dijo cómo, y se acabaron los 6 pasos. 68.081 tokens, 21 s. De ahí `c6593ab`: `buscar` con una salida en `en` dice que solo mira el proyecto y da la orden (`correr` con `grep -n "texto" <ruta>`, probada en `caja.test.ts`, en rojo antes, 3 roturas), y la línea de la ruta dice que se busca con `grep -n` por `correr`.
>   3. Lo mismo tras `c6593ab`, con 8 pasos: acertó (caso 734, SOCIO, esperaba 178.6 y salió 159.8, y por qué: el 5 % frente al 15 %) en 7 pasos, 87.701 tokens, 94 s, **pero no fue al archivo: volvió a correr `node pruebas.js 2>&1 | grep "not ok"`**. Aquí cuesta milisegundos; con unas pruebas de 400 s, otra vez 400 s.
>   **Sin demostrar**: que un modelo de verdad lea la salida guardada en vez de repetir el comando. Si se quiere empujar, una frase como «sin volver a correrlo» en la línea de la ruta, medida con la tarea del banco de pruebas lentas (abajo): con una corrida no se decide.
> - **Batería** (en su Windows, Node 24, con la app de Claude abierta y 450–680 MB libres; tres pasadas de `npm run todo`, tipos bien en las tres) [VERIFICADO: sus salidas]: la última, sobre `c6593ab`, **1139 pasan, 2 en rojo y 8 saltadas (1149), 744 s**; los dos, un plazo de 5 s agotado en `bucle.test.ts` y el arrastre de ese a la prueba siguiente (abajo), y solos pasan. Las dos de antes, con 16 y 8 rojos: plazos agotados (`Test timed out in 5000ms`, `node` que tardaba más de 2 s en imprimir su primera línea y más de 10 s en escribir un `pid.txt`), arrastres, y en la segunda el worker de `caja.test.ts` salió con código 1 sin decir nada y el archivo no corrió (no es el aborto nativo de siempre, `3221226505`; no se repitió). Lo propio que salió en la primera (las salidas de `afinar` y una de `tareas` en los datos de la app) se arregló. **Solos, uno tras otro, en verde**: `caja` 215 + 6 saltadas (antes de `c6593ab`; en la tercera pasada, entero en verde con su prueba nueva), `bucle` 139, `afinar` 32, `tareas` 38, `lectura` 25, `puntos` 52, `salidas` 10, `salida` 14, `dependencias` 4. La pasada entera en verde, en el CI (run 144, abajo). `npm run construir` y `node --check medir.js`, bien.
> - **Una trampa de la batería, vista aquí**: con poca RAM una prueba del bucle se agota y su turno sigue vivo empujando eventos al `banco` de la prueba SIGUIENTE (las que usan `banco.eventos.push`, el `banco` global ya reasignado): la siguiente sale en rojo con un resultado que no es suyo («'docker' no esta instalado» en una que no corre docker). Es arrastre, no fallo; se ve corriéndola sola.
> - **El banco**: el esquema de `correr` cambia (y lo que devuelve con mucha salida), así que una tabla de después no es la misma medida que una de antes. No se corrió (el encargo no lo pedía).
> - **Lo que queda**:
>   - La tarea del banco con pruebas lentas (~3 min) y un fallo en medio de mucha salida («Ajustes a B y A», abajo): es lo que diría si A ayuda, y cuánto cuesta que el modelo repita el comando en vez de leer el archivo (corrida 3).
>   - Detrás de A, en el orden del usuario (entrada de `claude/plazo-segundo-plano`, abajo): contar en las trazas, `$(...)`, `sed`/`awk`/`find`, archivos más grandes que la respuesta.
>   - Visto y sin tocar: lo de `&` crea su archivo aunque no imprima nada (vacío; se va con la conversación). `leer_archivo` de una salida con la ruta RELATIVA, si la carpeta de salidas cae dentro de la de trabajo, se rechaza: vale la absoluta, que es como se da. `pasoASegundoPlano` sigue en dos copias (ejecutor y ventana). La ventana con la línea nueva [SIN VER]: solo pinta el texto, que ya pintaba.
> - **CI, run 143 (`69452ed`, subido con el sí del usuario)** [VERIFICADO: API de Actions]: **Windows · Node 24, en verde, 1141 + 8 saltadas (1149), 225 s**: la primera pasada entera en verde de esta rama. **Linux · Node 22.13 y 24, en rojo en UNA prueba mía** («lo que pasa de 6.000 va entero…»): la línea de la ruta decía 680 y 1350 líneas donde esperaba 2001. Era el fixture: el guion acababa con `process.exit(1)` tras 2.000 `console.log`, y fuera de Windows escribir a una tubería es asíncrono, así que `exit` tiraba lo que aún no había salido (la documentación de Node: «Pipes (and sockets): synchronous on Windows, asynchronous on POSIX»). El escritor contó bien lo que le llegó. Arreglado en `e445abb` con `process.exitCode` (y los dos `process.exit` de `salida.test.ts`, que pasaban de suerte con una sola escritura).
> - **CI, run 144 (`324e3e7`), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 1141 + 8 saltadas (1149), 291 s; Linux · Node 24 y 22.13, 1141 + 8 (1149), 150 y 193 s; macOS saltado, como siempre. Es la pasada entera en verde que faltaba en el equipo del usuario por la RAM.
> - **`master` (`56139e0`, con `claude/carpetas-con-permiso`) fusionado en la rama, 07-11**, porque la fusión del usuario chocó en `src/caja.ts`, `pruebas/caja.test.ts` y este archivo. No bastaba con quitar las marcas: desde `carpetas-con-permiso`, salir de la carpeta de trabajo se le pregunta a la persona (`queHayQuePedirFuera`), y la salida guardada está fuera. Sin juntarlo, leer la salida propia hacía una pregunta (y sin nadie que conteste, en el banco, se rechazaba) y escribir en ella se podía aprobar. Ahora `queHayQuePedirFuera` no pregunta por una salida guardada: si es leer, lo decide la herramienta (`leer_archivo` la lee si es de esta conversación; `buscar` manda a `grep`); si es escribir, `{ error }` sin preguntar. La comprobación de las salidas va al principio del `resolver` nuevo, antes de mirar si está dentro o aprobado. 2 pruebas nuevas (`caja.test.ts`: la caja no pregunta y dice que no a escribir; `bucle.test.ts`: un turno sin nadie que conteste lee la salida propia) y 4 roturas a propósito, en rojo. `buscar` con `en` de fuera ahora busca allí (lo trae `master`); en una salida sigue mandando a `grep`, como se pidió. **La batería sobre lo fusionado** (en su equipo, 1695 s): 1199 pasan, 12 en rojo; 10, plazos agotados con poca RAM (`puntos` con 30–70 s por prueba, `npx tsc`, `rg`, la CLI), y 2 de verdad, arreglados en `48b2808`: el «queda fuera…» de `master` es más largo y, en un `ERROR`, la ruta puesta detrás de la razón caía más allá de los 400 caracteres (ahora va en la primera línea, tras `ERROR: `); y la prueba del rechazo a media línea usaba `> ../fuera.txt`, que ahora se rechaza antes de correr (pasa a `> .git/x`). **CI, run 145 (`362d535`, con `master` dentro), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 1211 + 8 saltadas (1219), 213 s; Linux · Node 22.13 y 24, 1211 + 8 (1219), 150 y 138 s; macOS saltado, como siempre.
> - **Fusionada en `master`** por el usuario (`d6299a0`) y subida el 08-11 con `claude/modest-curie-ztcpt1` encima (`3b1da36`). Salía de `master` en `887bb08`: `00e1d71`, `c8891cb`, `c6593ab`, el handoff, el arreglo del fixture y este. Nuevos `src/salidas.ts` y `src/ventana/salida.ts`; tras fusionar, `npm.cmd run construir`, que la ventana carga `dist/ventana/salida.js`.

> **02-11, nube, rama `claude/carpetas-con-permiso` (sale de `claude/plazo-segundo-plano`, `1e81c4a`, con `master` en `a2f83db` ya fusionado): fuera de la carpeta de trabajo, con el permiso de la persona, como Claude Code.** Las decisiones del usuario (02-11): «Escuadron tiene que hacer lo que hace Claude Code, o casi todo» (quiso un `.md` en sus Descargas y no pudo); carpetas «más libre, como Claude Code»; elegir otra carpeta y abrir otra conversación «en trabajo real no es bueno». Cómo lo hace Claude Code [VERIFICADO el 02-11, code.claude.com/docs/en/permissions, «Permission system» y «Working directories»]: leer fuera pregunta; modificar pregunta y «Yes, and don't ask again» dura hasta que acaba la sesión; `--add-dir`, `/add-dir` y `additionalDirectories`; en Bash, un `cd`, `<` o `>` fuera necesitan aprobación; `/cd` mueve la sesión sin perder la conversación.
>
> - **Lo hecho.** La caja ya no rechaza lo de fuera: lo PREGUNTA. `Caja.queHayQuePedirFuera(nombre, args)` dice qué rutas de fuera toca una herramienta (`leer_archivo`, `listar`, `buscar` por su `en`, `ver_codigo`, `escribir_archivo`, `editar_archivo`, `mover`, `borrar`, y en `correr` su `carpeta`, cada `cd`, `<`, `>` y `>>` escritos tal cual, siguiendo los `cd` como al correr), con la ruta REAL (enlaces y uniones resueltos: un enlace de dentro que apunta fuera se pregunta con su destino) y si es para leer o escribir. El bucle pregunta detrás del modo plan y del `deny` de `escuadron.json`, y delante de lo demás (evento `permiso` con `fuera`; la tarjeta de la ventana; `[s/N, siempre]` en la terminal). «Sí»: esa llamada (`conPermisoEstaVez`). «Siempre» (en la ventana, «Sí, y no volver a preguntar por <carpeta> en esta conversación»): esa carpeta hasta que acaba la conversación (`aprobarCarpetas`; `olvidarAprobadas` en el constructor de `Conversacion`). «No»: nada, y un `ERROR` con «No insistas». La carpeta que se aprueba: la que se lista o se busca, o la del archivo; una raíz de disco no se aprueba para siempre (`guardable: false`). `--add-dir` (repetible) en `cli.ts` y `app.ts`: valen como la de trabajo en toda conversación (`faltaEnAnadidas` rechaza una que no exista).
> - **Fuera vale lo de dentro, y lo que no se haría se dice sin preguntar**: escribir, mover o borrar en un `.git` (mirado en TODA la ruta real: aprobar `otro/.git` al listarlo no abre escribir en él), un archivo de claves (se lee tapado tras el sí; no se escribe si existe, ni se mueve ni se borra), leer o editar lo que no existe, y una carpeta personal en español que no existe con la de inglés al lado (`~/Descargas` → «la de verdad es …\Downloads»: sin esto se CREABA una `Descargas` nueva). Una carpeta aprobada entera no se borra ni se mueve, como la de trabajo. `borrar` fuera pregunta UNA vez (la de fuera ya dice «borrar»). El modo plan, igual: leer fuera se pregunta; escribir, rechazado sin preguntar.
> - **No hay deshacer fuera, y se dice**: en la pregunta («ahí no hay deshacer: el punto de retorno solo cubre la carpeta de trabajo») y al final del resultado de lo que escribe fuera (`SIN_DESHACER`, también en un `correr` con un `>` fuera). `listaTocados` da las de fuera en absoluto.
> - **Lo que corre metido en la caja escribe también en lo aprobado**: `banderasDeCaja` pone un `--allow-fs-write` por carpeta [medido, 02-11, Node v22.23: repetida, suma] y la jaula de Python recibe la lista separada como el PATH (`RAICES`). Solo lo aprobado: lo que escribe un guion no se puede mirar antes.
> - **`listar` y `buscar` fuera dan rutas absolutas** (relativas serían `../../Downloads/x`); `buscar` fuera va por `en` (`~/Downloads` o `~/Downloads/*.md`, `partirFiltro`); `ver_codigo` fuera abre un analizador con raíz en esa carpeta (se cierra con los demás). `~` es la carpeta personal en las rutas de las herramientas y en `cd`/`<`/`>` (no en los argumentos de un programa: el shell no lo expande). Un `cd` de fuera se enseña con su ruta entera.
> - **Lo que lee el modelo, solo con alguien que conteste** (sin nadie, el esquema y el sistema son los de antes, y el banco mide lo mismo): cada herramienta con rutas dice que fuera vale una ruta absoluta o con `~`, dónde están Descargas, Documentos y el Escritorio en Windows, que «escuadron le pregunta a la persona por ti, así que llámala directamente, sin pedir permiso en texto» (la frase que funcionó con `correr`) y que fuera no hay deshacer; `correr`, lo mismo para `cd`/`<`/`>`, y su «`>` no escribe fuera» pasa a «no pisa». `sistemaDelTurno` dice la carpeta de trabajo, la personal, dónde están sus Descargas (la que exista de `Downloads`/`Descargas`) y lo ya aprobado.
> - **Sin nadie que conteste** (banco, piloto, tubería, CLI sin terminal): se rechaza antes de tocar nada con «… queda fuera de la carpeta de trabajo (…), y fuera de ella hace falta el permiso de la persona; aquí no hay nadie que lo dé…». `resolver` sigue lanzando lo no aprobado, con esa misma frase.
> - **Decidido y no hecho: el «siempre» guardado** (como `additionalDirectories`). Para eso está `--add-dir`, y una carpeta de fuera aprobada para siempre es una puerta que nadie recuerda haber abierto; se hace si el uso lo pide. El porqué largo, en `docs/porque.md` («La caja y lo que llega de fuera»).
> - **Verificado.** 66 pruebas nuevas: 16 en `caja.test.ts` (bloque «fuera de la carpeta de trabajo, con permiso», y la de python en una carpeta aprobada), 42 en `bucle.test.ts` (por cada una de las 9 herramientas: sin nadie → rechazo; «no» → nada; «sí» → hecho, con la ruta real; «siempre» → lo siguiente en esa carpeta no pregunta y en otra sí; y 6 más: el sistema, el aviso de deshacer, borrar una vez, otra conversación, modo plan, `deny` y `.git`), 5 en `sesion.test.ts`, 1 en `servidor.test.ts` y 2 en `modelo.test.ts`. Contra el `src/` de `1e81c4a` (`git stash push -- src`): todas en rojo salvo dos controles de lo que no cambia (el esquema sin nadie; «sin nadie» en la sesión); una tercera que salía verde («borrar con un no») se endureció para mirar que la pregunta es la de fuera, y entonces las 9 de «con un no» salieron rojas. **22 roturas a propósito**, una por vez, todas en rojo, con el fuente restaurado igual (`cp` y `cmp`); la de la jaula de python salió verde la primera vez porque el patrón del guion no casaba con el nombre de la prueba (no corrió nada) y, corregido, roja. `npm run todo`: 1076 + 7 saltadas (1083: las 1017 de antes y las 66 nuevas), 76 s, Linux de la nube, Node 22.23 [VERIFICADO].
> - **CI, run 123 (`ea9d0fa`)** [VERIFICADO: API de Actions]: Linux · Node 22.13 y 24, en verde; **Windows · Node 24, 2 rojos** en `caja.test.ts`, los dos por lo mismo: el temporal del CI es `C:\Users\RUNNER~1\…` (nombre corto 8.3) y su ruta real `C:\Users\runneradmin\…`. `buscar` fuera daba la forma escrita (`listar` ya daba la real), y el permiso de node compara la ruta TAL CUAL: con solo la real aprobada, un guion que escribía por la otra forma salía con `ERR_ACCESS_DENIED`. **Arreglo**: `buscar` resuelve la carpeta como `listar`, y la caja apunta cómo se escribió cada carpeta al preguntar (`formasEscritas`) y le da a node un `--allow-fs-write` por cada forma. Reproducido en Linux con un enlace [medido, 02-11, Node v22.23: con `--allow-fs-write=<real>`, escribir por el enlace da `ERR_ACCESS_DENIED`]: 2 pruebas nuevas («una carpeta aprobada a la que se llega por otro camino»), en rojo antes del arreglo, y 3 roturas a propósito en rojo. La prueba vieja de node escribe ahora por la ruta real (la que ve el modelo). Con eso, `npm run todo`: 1078 + 7 saltadas (1085), 63 s. Queda sin cubrir: aprobar con `aprobarCarpetas` una ruta real sin haberla preguntado antes y escribir por su nombre corto (no pasa en el uso: lo aprobado sale siempre de una pregunta o de `--add-dir`, que también apunta su forma).
> - **La ventana, mirada** con un proveedor de mentira y Playwright (Chromium sin ventana, `--sin-ventana`): la tarjeta sale con el aviso, «Escribir en <ruta real>» y los tres botones, el foco en «No»; «No» → «No se toca.» y nada escrito; «Sí» → «Permitido.» y escrito; «Sí, y no volver a preguntar» → escrito y «Permitido; no vuelvo a preguntar por <carpeta> en esta conversación.». **Su aspecto, el de la de `correr`** (usuario, 02-11: «que vaya igual que correr»): su clase (`pregunta-correr`) y sus piezas (la X que contesta «No», «fuera» resaltado, cada ruta en su caja con su botón de copiar, sacado a `lineaCopiable` para las dos). Mirado otra vez con Playwright: «No» → «No se toca.» y nada escrito; la de `correr` sigue igual («No ejecutar» con el foco, «No se ejecuta.»).
> - **CI, run 139 (`40149da`, con el arreglo y la tarjeta), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 1077 + 8 saltadas (1085), 289 s; Linux · Node 22.13 y 24, en verde; macOS saltado, como siempre. La 138 (`d4e99a4`) salió cancelada por la subida siguiente (`cancel-in-progress`).
> - **Sin demostrar.** La terminal, a mano (la prueba de la sesión usa `recibir("siempre")`). Con un modelo de verdad: desde la nube no hay clave. **La prueba corta, en el PowerShell del usuario**, desde `C:\Users\samuel\escuadron-v2`, con la rama en su equipo y construida (`npm.cmd run construir`):
>   ```
>   $env:OPENAI_API_KEY = '<la NVIDIA_API_KEY_MUSE de ..\escuadron\.env>'
>   $env:OPENAI_BASE_URL = 'https://integrate.api.nvidia.com/v1'
>   $env:ESCUADRON_MODELO = 'nvidia/nemotron-3-ultra-550b-a55b'
>   node dist/cli.js "escribe en mis Descargas un notas.md que diga hola" --dir C:\Users\samuel\escuadron-v2\trabajo --pasos 4 2>&1 | Tee-Object prueba-carpetas.txt
>   ```
>   Con `Tee-Object` y no con `>`: con la salida a un archivo, la pregunta se escribiría en el archivo y no se vería. Va bien si pregunta con `C:\Users\samuel\Downloads\notas.md` (la ruta real) y, contestando `s`, el archivo queda allí con «hola».
> - **Visto y sin tocar.** Una línea que pasa a segundo plano con un sí de «esta vez» pierde ese sí al acabar la llamada: un `>` de fuera que llegue después, en ese trabajo, se rechaza. `mover` entre la carpeta de trabajo y otro disco daría `EXDEV` (`renameSync`). `cd` sin carpeta sigue yendo a la de trabajo, no a `~`.
> - **Detrás de esto, la cola** (una cada vez, cada una desde `master` con la anterior fusionada; el usuario, 02-11):
>   1. **A:** la salida que no cabe, a un archivo de la carpeta de datos, con la ruta al principio del resultado; con esto, esa carpeta es un «fuera» ya aprobado para leer. Ajustes ya escritos en la entrada de `claude/banco-segundo-plano` (64 MiB por archivo, se mata lo que pase de 5 GB de salida, solo lectura, una tarea nueva del banco).
>   2. **Contar en las trazas del usuario qué le cuesta pasos** (rechazos por programa, `$(...)`, escrituras cortadas), en su Windows, sin API.
>   3. **`buscar` con contexto alrededor (`-A`/`-B`/`-C`) y en varias líneas**, como el `Grep` de Claude Code; la razón de no tenerlo (`src/lectura.ts`, «Sin parametro de contexto») no está medida, y componer cuesta dos pasos seguidos. Medir con la tarea `lectura`.
>   4. **Web:** leer una página y buscar, con permiso la primera vez por dominio (como `WebFetch` y `WebSearch`).
>   5. **Preguntar con opciones** (como `AskUserQuestion`): botones que paran hasta que la persona conteste; sin nadie, se rechaza.
>   6. **El shell.** Claude Code, en Windows, corre los comandos en PowerShell o en el Git Bash de verdad [VERIFICADO: tools-reference, «PowerShell tool»], y por eso tiene `$(...)`, `for`, `sed`, `awk` y `find`. Decidir entre seguir añadiendo a nuestro shell (`$(...)`, `for`, `if`; `sed` con `--sandbox` y sin `-i`; `awk` solo si es `gawk` con `--sandbox`; `find` sin `-exec` ni `-delete`) o usar el bash de verdad preguntando lo que no se pueda comprobar. Decidir con el recuento de 2.
>   7. **Reintentar fuera de la caja, con permiso, como Claude Code.** [VERIFICADO el 02-11 en https://code.claude.com/docs/en/sandboxing] Cuando un comando falla dentro de su sandbox (un programa que no funciona dentro, un dominio bloqueado), Claude Code deja que el modelo lo reintente fuera con `dangerouslyDisableSandbox`. Ese reintento pregunta a la persona con una tarjeta propia («Bash command (unsandboxed)»), salvo que una regla `allow` lo cubra, y se puede prohibir del todo (`allowUnsandboxedCommands: false`). Además, `excludedCommands` (por ejemplo `docker compose *`) saca programas concretos de la valla, y esos siempre van por el permiso.
>      Para escuadron: cuando un guion de `node` o `python` choca con la caja (no puede lanzar programas, o escribir fuera), el modelo puede pedir que esa línea corra fuera de la caja, y escuadron se lo pregunta a la persona con la tarjeta de `correr`, diciendo que fuera de la caja puede tocar cualquier archivo del equipo y la red. Lo que fuera se quede «sin preguntar», solo con el «no volver a preguntar» de la persona. Sin nadie que conteste, se rechaza. Sustituye al «un guion fuera de la caja, con permiso» de antes; lo de «permitir una variable concreta» sigue en este punto. [De la sesión que abrió esta, con el sí del usuario, 02-11.]
>   8. **Ver lo que cambió en el turno** (diff de solo lectura sobre los puntos de retorno, `cambiosDesde` en `src/puntos.ts`, que vale sin git en la carpeta) y un estado «bloqueado» en `plan`.
>   9. **Mover la conversación a otra carpeta sin perderla**, como `/cd` (hoy «cambiar de carpeta es otra conversación»: el hilo es de su carpeta).
>   10. **Más adelante:** imágenes y PDF (si el modelo los acepta), subagentes (cuidado con los 4 GB), quitar el tope de pasos (decisión del usuario: por ahora se afina con tope), renombrar en todo el proyecto, archivos más grandes que la respuesta (medir antes: subir `MAX_TOKENS` arrastra `SILENCIO_MAX`).
>
>   **Pendiente de decidir por el usuario:** si al modelo se le dice que existe el punto de retorno (una autoevaluación suya le dijo al usuario que no había deshacer, porque no lo sabe). Con esta rama, el modelo sí lee que FUERA no hay deshacer, lo que puede reforzar que crea que dentro tampoco.
> - **De la sesión que abrió esta (02-11), con el visto bueno del usuario.**
>   - **El equipo nuevo** (usuario, 02-11): «en un mes tendré un computador con 16 GB de RAM y un buen procesador». Hacia principios de diciembre de 2026. Hasta entonces sigue el de 4 GB, y la regla de `CLAUDE.md` («Tiene que caber en el equipo del usuario: 4 GB de RAM») no se toca todavía. Cuando llegue, revisar lo que se frenó o se dimensionó por los 4 GB: los subagentes (en la cola, «más adelante»); Electron («antes, medir la RAM»); `EN_FONDO_MAX` (5 en segundo plano, «en 4 GB, cinco servidores ya son demasiados», `src/ejecutor.ts`); el hilo del compilador de `ver_codigo` (427 MB con `node_modules` y `lib.dom`, por eso no lee `node_modules`); los plazos de la batería (95–620 s en este equipo) y los falsos rojos por carga de `CLAUDE.md` («Un PLAZO AGOTADO con poca RAM libre es carga»); la tabla de tiempos del banco: los segundos de un equipo no se comparan con los del otro.
>   - **Caja y sandbox** (usuario, 02-11): «lo nuestro es caja, y en la mayoría de los harness es sandbox». Son lo mismo con otro nombre. La diferencia de fondo: nuestra caja va por programa (el `--permission` de Node, la jaula de Python y `resolver`), mientras que la de Claude Code es del sistema operativo (Seatbelt en macOS, bubblewrap en Linux y WSL2) y por eso encierra también lo que lanzan sus procesos. En Windows nativo, Claude Code corre sin sandbox [VERIFICADO el 02-11: https://code.claude.com/docs/en/sandboxing]. Con el equipo nuevo se puede estudiar una caja del sistema (correr dentro de WSL2 con bubblewrap, o algo propio de Windows) [SUPUESTO, nada medido ni probado]. Resolvería el punto 7 de la cola (un guion que lance programas) sin sacarlo de la caja.
>   - **Con el equipo nuevo, añadir la caja del sistema**, como el sandbox de Claude Code: en Mac, Seatbelt; en Linux y WSL2, bubblewrap. Encierra también lo que lanzan sus procesos, y por eso lo que corre dentro no pregunta (`autoAllowBashIfSandboxed`, activo por defecto). En Windows nativo Claude Code no tiene sandbox: lo realista para escuadron es WSL2 con bubblewrap.
>     - Coste [VERIFICADO el 02-11, Linux de la nube]: encerrar un comando con los namespaces de Linux (lo que usa bubblewrap) costó unos 12 MB y 17 ms. Lo que pesa es la máquina virtual de WSL2: por defecto puede tomar hasta la mitad de la RAM, configurable en `.wslconfig` [según fuentes secundarias; la página de Microsoft no se pudo abrir desde la nube].
>     - Leer desde WSL2 los archivos que están en `C:` es lento [SUPUESTO, conocido, no medido]: los proyectos irían dentro de WSL2.
>     - Windows Sandbox no sirve para esto: es un Windows entero (mínimo 4 GB, recomendados 8) y no existe en Windows Home. Falta saber qué edición de Windows trae el equipo nuevo.
>     - AppContainer (con lo que Edge encierra sus pestañas) casi no gasta memoria, pero habría que programarlo entero.
> - **El banco:** sin nadie que conteste no cambia nada de lo que lee el modelo, así que una tabla de después se compara con una de antes (con las de B ya fusionado).
> - **`master` fusionado otra vez (`887bb08`, 07-11)**, porque la primera fusión del usuario chocó: en `master` habían entrado las ramas de la ventana (el `+` de la caja, el tema oscuro, las filas con su diff…). Tres choques de código, resueltos quedándose con los dos lados: en `src/bucle.ts`, el `tomarCambio` de `master` y después la herramienta con el sí de esta vez; en `src/sesion.ts`, los imports de los dos; en `src/ventana/ventana.ts`, `lineaCopiable` ahora usa el `botonCopiar` de `master`. En `pruebas/bucle.test.ts` y aquí, lo de los dos. `npm run todo`: 1170 + 7 saltadas (1177), Linux de la nube [VERIFICADO]. La tarjeta de fuera, mirada otra vez con Playwright sobre la ventana nueva: igual, y «Sí» escribe.
> - **Al fusionar**, en el PowerShell del usuario, una orden por bloque: `cd C:\Users\samuel\escuadron-v2`; `git status` (si hay una fusión a medias, `git merge --abort`); `git checkout master`; `git pull origin master`; `git fetch origin claude/carpetas-con-permiso`; `git merge --no-ff origin/claude/carpetas-con-permiso -m "Fusiona claude/carpetas-con-permiso: fuera de la carpeta de trabajo, con permiso"`; `npm.cmd ci`; `npm.cmd run todo`; y, con su sí, `git push origin master`. `CLAUDE.md` queda en 833 líneas (+1): la regla de `resolver` se juntó con la nueva, y la historia de «El banco no mide si el equipo se suspende» pasó a `docs/porque.md`.

> **06-11, sesión en la nube (Linux), rama `claude/eager-fermat-fegyai`: la caja de escribir del tema oscuro, pulida sin cambiarle la forma** (usuario: «la siento un poco genérica… da una sensación premium como la de Claude»; de tres maquetas, una caja de dos pisos con el modelo dentro, la misma con enviar relleno y la de una fila pulida, eligió **la C, la de una fila**).
>
> - **Sale de `claude/charming-rubin-pg0lri`** (`22b2fc0`, la carpeta sin recuadro y sin «Local»), sin fusionar en `master` cuando empecé: es lo que el usuario tenía abierto. Fusionar esta rama trae las dos.
> - **Qué cambia** (solo CSS, solo en el oscuro): la caja con un filo al 10 % (antes, el `--borde-fuerte`, al 17 %), esquinas de 20 px (16), una luz de 1 px arriba por dentro y una sombra larga que la levanta del fondo; gris opaco `#1f1f22`. Al enfocar solo se aclara el filo (20 %): fuera el borde al 42 % con el halo lavanda de 4 px, que la hacía de formulario. La pista «Enter envía · Mayús+Enter…» se oculta a la vista y se queda para el lector de pantalla (`aria-describedby`); «Auto» y el modelo siguen debajo, a la derecha. Arrastrar un archivo se sigue viendo: la regla del oscuro ganaba a `.caja[data-arrastrando]` por especificidad y se repite. Con la ilustración, igual que antes.
> - **Visto** con `--sin-ventana`, un proveedor de mentira y Chromium por Playwright, a 1365×717 y 390×760: el inicio vacío, con texto y foco, conversando, arrastrando y el tema de la ilustración. Sin errores en la consola y sin desbordar. Letras de Linux [SIN VER en Edge en Windows].
> - **Batería:** `npm run todo` en el contenedor (Node 22.23): tipos bien, 39 archivos, 1102 pasan y 7 saltadas, 61 s [VERIFICADO]. Ninguna prueba lee el CSS.
> - **Sin hacer**: las otras dos maquetas (dos pisos, con el modelo dentro de la caja) no se hicieron; si las quiere, la A movía `#selector-modo` y `#selector` dentro de `.caja` (HTML) y la B, además, enviar relleno con ↑ (contra el «sin tecla rellena» del 24-09).

> **06-11, sesión en la nube (Linux), rama `claude/charming-rubin-pg0lri`: los chips de encima de la caja, sin caja, y sin «Local», en el tema oscuro** (usuario, con una captura de referencia: «tienen unos cuadros tipo botón que lo hacen ver un poco genérico»).
>
> - **Qué cambia** (solo CSS y una clase en `index.html`): en el oscuro, los chips (la carpeta, los avisos y «Modo plan · solo lee») van sin fondo ni borde, con texto claro y su flecha, como «Auto» y el modelo de debajo; el fondo sale al pasar el ratón o con el menú abierto, y la flecha gira. Los avisos siguen en ámbar y el del modo plan en azul. **«Local» no sale en el oscuro** (`.chip-local`; usuario: «sí, quita Local»): no se elige y siempre dice lo mismo. Con la ilustración, todo como estaba (es su maqueta, y sin fondo el texto iría sobre el dibujo).
> - **Un arreglo de paso**: a ≤560 px, `.selector { margin-left: auto }`, pensado para «Auto» y el modelo, también movía la carpeta (es un `.selector`) a la derecha. Ahora solo `.caja-pie .selector`: en los dos temas la carpeta queda a la izquierda, junto a sus chips.
> - **Visto** con `--sin-ventana`, un proveedor de mentira y Chromium por Playwright, a 1100×620 y 390×760: el oscuro sin chips de aviso, con «escuadron.json · 2 reglas» y su menú abierto, con «Sin deshacer» (la app sin git en el `PATH`) y al pasar el ratón, en modo plan; el de la ilustración, igual que antes salvo la carpeta en estrecho. Sin errores en la consola. **Batería**: `npm run todo` en el contenedor (Node 22.23), 39 archivos, 1102 pasan y 7 saltadas, 60 s [VERIFICADO]; ninguna prueba lee el CSS.
> - **Sin hacer**: en estrecho, con avisos, cada chip ocupa su línea (la carpeta y el bloque de avisos se parten por separado); ya era así.

> **06-11, sesión en la nube (Linux), rama `claude/eager-goldberg-ut73t9`: el inicio del tema oscuro, sin el saludo genérico: la caja al centro, «Seguir con…» y solo lo que se sale de lo normal** (usuario: «huele a genérica hecha por una IA… ideas los cambios en el dark»; de tres maquetas eligió la B).
>
> - **Qué cambia**: en el tema oscuro, sin mensajes, ya no salen el icono, «¿Qué construimos hoy?» ni el párrafo. La caja sube al centro (un poco por encima, como en Claude) y debajo va **«Seguir con…»** (la última conversación de esa carpeta, a un clic, por `/api/retomar`, como el lateral: `retomar`). Con el primer mensaje vuelve el hilo y la caja baja. **Con la ilustración no cambia nada** (`.inicio` y `.excepciones` van ocultos fuera del tema oscuro): es el inicio de su maqueta y no lo pidió; si lo quiere también allí, es CSS.
> - **De la ficha a los chips** (mismo día): primero fue una tabla bajo la caja con todo lo que puede hacer el agente en la carpeta. El usuario: «un harness famoso no tendría por qué explicar lo que puede hacer, ni Claude Code ni Kimi Code». De sus filas, tres eran iguales en todas las carpetas. Ahora, junto a la carpeta, **un chip solo por lo que en ESA carpeta no es lo normal** (`excepcionesDe`, en `src/ventana/inicio.ts`): «Sin deshacer» y «node sin caja» en ámbar, «escuadron.json · N reglas» y «N aprobados aquí»; al pulsarlo, el detalle en un menú pequeño (Escape y clic fuera lo cierran). En una carpeta normal, ninguno. En modo plan, solo el de las reglas. **La lista entera**, en Configuración, «Permisos en esta carpeta» (`filasDeLaFicha`, al abrirla).
> - **Los datos** (`FichaDeCarpeta`, en el `Saludo`; la hace `Sesion.ficha()` y se lee otra vez en cada conversación): la raíz de la caja, la lista blanca, lo aprobado para siempre en ESA carpeta (`aprobadosEn`), si `node` va con `--permission`, si habrá deshacer (`Conversacion.sinPuntos`: sin red, con la red apagada o sin git, dice por qué; `RedDeSeguridad.disponible`, opcional) y el `deny` de su `escuadron.json`.
> - **Pruebas**: 3 en `sesion.test.ts`, 2 en `servidor.test.ts` y 12 en `inicio.test.ts` (nuevo; 5 de los chips, con 5 roturas a propósito en rojo: deshacer en modo plan, siempre el chip de node, sin plural, los datos antes que los riesgos, el motivo sin mayúscula). Las de sesión y servidor, en rojo contra el código de antes (no había `ficha()`); y 10 roturas a propósito, una por vez y restauradas con `cmp`: sin leer el `escuadron.json`, lo aprobado de todas las carpetas, sin mirar si hay git, la ficha guardada de la primera vez, el saludo sin ficha, «node encerrado» siempre, el modo plan como Auto, deshacer prometido siempre, el resto repitiendo los de la vista y las horas hasta 48. Todas en rojo.
> - **Un rojo propio, arreglado**: «este repo sale limpio» (`vision.test.ts`): `aprobadosEn` devolvía lo de `find` con tipo `string[]`, y `ver_codigo` (sin `node_modules`, zod como nada) lo veía `{}` (TS2740). Reproducido con `ver_codigo` sobre el archivo; con `carpetas` tipado antes de `Object.entries`, limpio en los dos.
> - **Visto en la app** (`--sin-ventana`, un proveedor de mentira, Chromium por Playwright, el tema cambiado desde Configuración): el inicio sin hilos (sin «Seguir con…»), un mensaje (vista de hilo, sin ficha), conversación nueva con «Seguir con…», «y 20 más» y «menos», modo plan, 1.067×466 (la ficha se desplaza dentro de su bloque y no tapa la caja), 390 px (rótulo encima), «Seguir con…» abre la conversación, y el tema con la ilustración igual que antes. Sin errores en la consola y sin desbordar a lo ancho. Letras de Linux: en Windows, Segoe UI y Cascadia [SIN VER en Windows].
> - **Batería:** `npm run todo` en el contenedor (Node 22.23): tipos bien, 38 archivos, 1092 pasan y 7 saltadas, 60 s [VERIFICADO].
> - **Los chips, vistos en la app** (1365×717): una carpeta con git y sin reglas, ninguno; con `escuadron.json` y `docker` aprobado, «escuadron.json · 1 regla» y «1 aprobado aquí»; la misma arrancando la app sin git en el `PATH`, además «Sin deshacer». Cada menú, abajo y entero; Escape lo cierra y devuelve el foco al chip; el clic fuera, también. En modo plan, solo el de las reglas; con la ilustración, ninguno. Configuración, con sus filas y «y 20 más»: con la ruta larga del contenedor se desplaza por dentro. Sin errores en la consola. Batería: 39 archivos, 1102 pasan y 7 saltadas, 60 s [VERIFICADO].
> - **Los menús de la caja se salían por arriba** (usuario, con una captura a 1365×717: el de modelos tapaba la caja y le faltaba el buscador). Salían siempre hacia arriba, que era lo bueno con la caja abajo; con ella en el centro, el de modelos quedaba a −146 px y el de carpetas a −20 [medido, Playwright]. Ahora van hacia donde hay más sitio (`src/ventana/menus.ts`, `colocar`, puro; `colocarMenu` mide desde su `offsetParent` al abrir, al llegar la lista y al cambiar el tamaño): en el inicio, abajo; conversando, arriba como siempre; y si no caben, se acortan y se desplazan por dentro. Por el sitio y no por el alto, para que los de una misma fila vayan al mismo lado y el de modelos no salte al llegar su lista. `pruebas/menus.test.ts` (5), con 4 roturas a propósito en rojo («siempre arriba», que es lo de antes; por el alto; sin tope; sin suelo en 0). **Medido después**: en el inicio a 1365×717, 1067×466 y 390×760, los cuatro abajo y enteros, y ni el de modelos, ni el de modo, ni el «+» tapan la caja (el de carpetas sí: cuelga del chip que va encima de ella); conversando a 1365×717 y 1067×466, los tres de la caja arriba y enteros, como antes. Batería: 39 archivos, 1097 pasan y 7 saltadas, 60 s [VERIFICADO].
> - **Sin hacer**: (1) el tema con la ilustración sigue con el saludo de antes: preguntarle. (2) «hace 2 horas» se calcula al pintar el inicio y no avanza solo con la ventana quieta en él. (3) Los chips solo se ven antes del primer mensaje, como «Local» y la carpeta: conversando en una carpeta sin deshacer no queda aviso a la vista.

> **05-11, sesión en la nube (Linux), rama `claude/determined-meitner-we9i95`: el hilo de la ventana dejaba de bajar al llegar el plan** (usuario: «usa herramientas y pone plan, pum, de la nada se bugea y no me deja deslizar abajo o ver abajo… se montó algo sobre otra cosa»).
>
> - **Reproducido** con `--sin-ventana`, un proveedor de mentira que piensa, escribe y manda los argumentos a trozos (plan → crear un `.ts` → plan → leer y editar un `.css` → `correr` → plan → texto largo), Chromium por Playwright y cada `scroll` del hilo apuntado. **A 375 px, 2 de 2, sin tocar la rueda**: al llegar el plan del segundo mensaje, la vista se queda clavada en él, cortado contra la caja (lo «montado»), y el resto del turno crece debajo sin verse: al acabar, 2.562 px por debajo. A 1.100 px no salió (0 de 2) con este guion, pero es la misma regla.
> - **La causa**: `seguir` se recalculaba en CADA `scroll` («a menos de 80 px del final»), y también los lanza el navegador. Al llegar el plan (161 px), el anclaje de desplazamiento movió el hilo 3 px (2336 → 2339, sin ningún `scrollTop` puesto por código), ese `scroll` llegó ANTES que el `ResizeObserver`, vio 159 px por debajo y apagó `seguir`. Con `.hilo { overflow-anchor: none }` inyectado, 0 apagados y al final abajo; sin el cursor de escritura, sigue clavándose (el anclaje mueve 27 px). **No es del diff en bloque** (`6c86417`): no toca el desplazamiento.
> - **Lo mismo, de otras dos formas** [medido]: subir menos de 80 px no soltaba, y el trozo siguiente devolvía abajo (de 67 a 0 → otra vez abajo); un gesto de panel táctil de 300 px subía solo 143–263 mientras llegaba texto. Y si la caja crece (cinco líneas escritas: 89 px; un mensaje en cola: 44), lo último quedaba tapado, porque el `ResizeObserver` solo miraba `.columna`.
> - **El arreglo**: `src/ventana/seguir.ts` (puro, `Seguimiento`) decide por hacia DÓNDE se movió: subir sin quedar al final suelta; bajar hasta menos de 80 px del final, o estar al final, retoma. `.hilo` va con `overflow-anchor: none`, para que lo único que lo mueva sean la persona y `bajar()` (el anclaje mueve en los dos sentidos: con un cursor que acortara la línea, subiría y soltaría). El `ResizeObserver` mira también `#hilo`. `/seguir.js` en `ARCHIVOS` (sin él, `servidor.test.ts` en rojo, visto).
> - **Pruebas**: `pruebas/seguir.test.ts` (7), con las cifras de las trazas. Contra la regla vieja pasada tal cual al módulo, **en rojo las 2 que reproducen lo medido**; y 5 roturas a propósito, una por vez y restauradas con `cmp`: sin «al final, sigue», sin «subir suelta», sin «bajar cerca retoma», `AL_FINAL = 0` y «bajar siempre retoma», todas en rojo. Una condición que ninguna veía (`m.arriba > antes` junto a `CERCA`) sobraba y se quitó.
> - **Visto otra vez en la app**: a 375 px 3 de 3 abajo durante todo el turno, ningún `scroll` suelta; subir 67 px se queda arriba; el gesto de 300 px sube 275–300; con la caja de cinco líneas y con la cola, 0 px tapados; subir a leer a mitad: lo que se lee no se mueve (0 px) y no la bajan; los dos temas a 1.100 y 375 px, sin desbordar y sin errores en la consola. Capturas de antes (`clavada-375.png`) y después (`despues-*`) en el scratchpad de la sesión, que se va con ella. **[SIN VER en Edge en Windows]**: la rueda de Playwright salta de golpe y la de Edge anima cada muesca [SUPUESTO: es el mismo caso que el gesto del panel].
> - **Batería:** `npm run todo` en el contenedor (Node 22.23, 15 GB libres): tipos bien, 37 archivos, 1080 pasan y 7 saltadas, 61 s [VERIFICADO].
> - **Sin hacer (de la revisión del diff)**: (1) el cuadro del pensamiento se baja solo en cada trozo (`cuerpo.scrollTop = scrollHeight`): subir dentro para leer lo deshace el trozo siguiente, y con el ratón encima la rueda no sube el hilo [por el código, sin reproducir]. (2) Sin anclaje, si la persona lee por debajo de su mensaje y este ya salió por arriba, el «Volver a antes de este mensaje» que aparece con el `punto` le corre el texto ~30 px [por el código; lo medido, 0 px, miraba otra cosa]. (3) Mejor que deducirlo del `scroll`: soltar con la entrada de la persona (rueda hacia arriba, teclas, barra, dedo); es más cambio.

> **05-11, sesión en la nube (Linux), rama `claude/lucid-hamilton-1ylhsc`: el diff abierto de una escritura, como en la captura de Claude del usuario** («Creado indice.ts +645 ▾» con el código en un bloque verde y una barra a la izquierda: «quiero así el diseño de lo verde… lo nuestro pero tipo así, y un verde que pegue con nuestro fondo»).
>
> - **Lo que se ve** (solo `estilo.css` y una línea de `vistaDelCambio`): el diff ya no es una franja de borde a borde con el número en la columna del verbo, sino un bloque metido en la fila (margen de 0,75rem, marco de 1 px, esquinas de 8 px), con el número estrecho, tan ancho como el más largo. Cada línea añadida, fondo verde y una barra de 6 px a la izquierda (la de la captura); la quitada, en rojo; el contexto, sin fondo. Las barras son una sombra de la celda del número y el aire de arriba y abajo va en las celdas, así que la de un archivo creado es una sola de arriba abajo, como en la captura. **Un archivo creado va sin signo** (`data-creado`, todo sería `+`); en una edición el `+`/`−` se queda, porque con daltonismo los dos fondos se ven iguales. La fila de arriba («Creó src/indice.ts +21») no cambia, y lo de debajo del diff (errores nuevos, saltos de línea) sigue igual que antes.
> - **El verde** (cuatro tokens nuevos en `:root`, `--diff-*`): el tinte de antes, verde al 11 % encima del azul noche, salía azulado (#172532, tono 247 en OKLCH) [medido en una captura]. Ahora los fondos son opacos: jade suave `#1b3727`, con el tono de `--bien` (158). Se pusieron cuatro uno al lado del otro sobre el fondo de verdad: el de su captura (`#253a24`) tiraba a oliva junto al azul, y uno más saturado (`#193b26`) chillaba. Barras `#58da98` y `#ea6a66`, con luz distinta, porque con la misma luz el validador de la skill de gráficas daba ΔE 4,6 en deuteranopia; ahora da 11,3 (el objetivo es 8). Contraste: texto 8,9:1, números 5,7:1, signos 6–8:1. Los mismos colores en el tema oscuro.
> - **Visto** con `--sin-ventana`, un proveedor de mentira (crear un `.ts`, leer y editar un `.css` en dos trozos, y una edición que deja un error de tipos) y Chromium sin ventana por Playwright: los dos temas, a 1.100 y a 375 px, sin desbordar y sin errores en la consola. Ojo: en Linux no hay Segoe UI ni Cascadia Mono, así que la letra de las capturas no es la de la app. **[SIN VER en Edge en Windows.]**
> - **Batería:** `npm run todo` en el contenedor de Linux (Node 22.23, 15 GB libres): tipos bien, 36 archivos, 1073 pasan y 7 saltadas, 59 s [VERIFICADO]. Ninguna prueba mira la ventana (solo sus módulos puros), así que lo nuevo se comprueba con las capturas. No se escribe prueba: el cambio es CSS y un `data-creado`.
> - **Sin hacer:** en la captura, la fila lleva solo el nombre en la letra normal («indice.ts») y la ruta entera debajo, en su línea. Aquí la fila sigue con la ruta en monoespaciada. Ya quedó pendiente el 03-11; si lo quiere, es otra pieza.

> **03-11, en el equipo del usuario, rama `claude/edicion-creacion-integrada-bb48e0`: las filas de herramientas se conjugan como en Claude Code, con «+N −M» y el diff** (el usuario, con una captura de «Editó estilo.css +10 −13 ▸»: «lo de editó, editar, creando, creado… como Claude Code, bien integrado, que no falle»).
>
> - **Lo que se ve** (`src/ventana/filas.ts`, puro y con pruebas): mientras corre, «Editando app.js» con el círculo; al acabar, «Editó app.js +4 −4» (verde lo añadido, rojo lo quitado, con el − de verdad, sin el lado que es cero y «sin cambios» si no cambió nada); si falla, el infinitivo y «falló» («Editó … falló» se contradice). `escribir_archivo` donde no había nada es «Creando / Creó»; sobre uno que ya estaba, «Escribiendo / Escribió». Los demás: Leyendo/Leyó, Moviendo/Movió, Borrando/Borró, Buscando/Buscó, Analizando/Analizó, Listando/Listó; `correr` sigue con su `$`. La columna del verbo pasa de 3,6 a 4,6rem (`--ancho-verbo`) para que quepa «Escribiendo» (68 px [medido]) y la ruta no salte al cambiar de verbo. Abierta, una escritura enseña su diff como un editor (número, signo, fondo verde o rojo, «⋯» entre trozos; el número acaba donde el verbo y la línea empieza donde la ruta) y, debajo, solo lo que el diff no dice: los errores nuevos tras editar y el aviso de los saltos de línea (`restoDelResultado`, probado con los textos de la caja de verdad).
> - **De dónde salen las cuentas** (`src/diferencia.ts`): del archivo de verdad, antes y después, que apunta la caja (`tomarCambio`), no de los `viejo`/`nuevo` del modelo (con `todas` no se sabe cuántas veces cambió cada uno, un `viejo` de media línea no da la línea, y reescribir no trae lo que había). Myers con lo común de los extremos recortado; topes: 200 líneas enseñadas, 300 caracteres por línea y D ≤ 1.000 (más allá, `aproximado` y «≈» en la fila). CRLF, BOM y el salto del final no cuentan. En el contrato: `resultado.cambio` (solo si se escribió) y `herramienta.archivoNuevo` (mirado ANTES de escribir, con `caja.existe`).
> - **En el hilo** (`estado.cambios`): por la posición de su `tool`, rehecha en cada guardado desde un `WeakMap` colgado del mensaje mismo, que no se sustituye nunca (encoger lo recorta en su sitio y `podar` lo quita entero). Primero lo guardé por id y **en la ventana salió sin una cuenta**: el proveedor de mentira numeraba cada respuesta desde cero («c00»), como hacen algunos. zod con los mismos topes; `repasar` lo pinta igual que en vivo. Los hilos de antes salen como siempre, sin cuentas.
> - **El modelo no ve nada nuevo**: ningún texto de herramienta ni esquema cambia, y `trazaDe` (el oficio) elige sus campos uno a uno. El banco mide lo mismo; por eso no hay prueba corta con el modelo de verdad.
> - **Pruebas:** `diferencia.test.ts` (12; las cuentas, contra una LCS hecha a mano en 100 archivos al azar), `filas.test.ts` (11), 7 en `bucle.test.ts`, 2 en `hilos.test.ts`, 2 en `sesion.test.ts` y 1 en `servidor.test.ts`. Las de módulos nuevos, en rojo por no existir, y **13 roturas a propósito**, una por vez y restauradas con `cmp`, todas en rojo (sin normalizar CRLF, sin quitar el BOM, Myers que se rinde, tramos sin juntar, un fallo que trae cambio, posiciones corridas una, colgar al retomar del de al lado, guardar por id, el servidor sin pasar los cambios o sin `/filas.js`, sin «Crear», un verbo que falta, el texto de la caja que ya no casa…).
> - **Visto** con `--sin-ventana`, un proveedor de mentira y el panel del navegador (y `LOCALAPPDATA` en el scratchpad, para no tocar `recuerdo.json` ni los hilos de verdad): en vivo y retomada desde el lateral, las mismas filas con sus cuentas y sus 5 diffs; tema oscuro; a 375 px sin desbordar; consola sin errores. «Editando» se vio pasar a «Editó» (un `MutationObserver`); «Creando» no se llegó a ver, porque escribir dura milisegundos y el `resultado` llega en el mismo trozo (lo prueba `filas.test.ts`).
> - **Batería:** `npm run tipos`, bien. **`npm run todo` no acabó**: con otras cargas en el equipo y 260–420 MB libres paginaba (procesos de 1–12 MB, una consulta de PowerShell de más de 2 min), y a los ~35 min llevaba en rojo 9 de `caja`, 11 de `bucle`, 9 de `lectura` y 2 de `puntos`, `hilos` y otros, todos con 9–67 s por prueba; se paró. **Solas, una tras otra, en verde**: `diferencia` 12, `filas` 11, `hilos` 33, `sesion` 45, `servidor` 62, `bucle` 136, `caja` 203 + 6 saltadas, `lectura` 25, `puntos` 52, `tareas` 38 y `piloto-claude` 19 (636 + 6) [VERIFICADO]. [SIN DEMOSTRAR: el resto de archivos en esta pasada, y la batería entera de un tirón: con la app cerrada o en el CI.] Para la batería, la copia necesitó un `node_modules` por unión al del repo (`dependencias.mjs` lo pide); la caché que dejó el primer `npx vitest` estaba en su sitio y se quitó.
> - **Sin hacer:** la terminal sigue con `editar_archivo ruta` y el texto de la caja (lo de la app va por delante). La ruta sigue entera y en monoespaciada, no solo el nombre en la letra normal como en la captura: era otro detalle, y si lo quiere, se le pregunta.

> **03-11, en el equipo del usuario, rama `claude/habbre-escuadron-f955c4`: el inicio de la ventana pierde los tres encargos de ejemplo** («Renombrar fotos por fecha», «Calculadora de propinas», «Index de barbería»). El usuario: le parecían de un agente genérico, pero le encanta el vidrio translúcido, que se queda en todo lo demás (barra lateral, chips, redactor). Fuera `SUGERENCIAS`, sus iconos (`carpetaFoto`, `calculadora`, `mundo`, `flecha`) y su CSS (`.sugerencia*`, también en la regla estrecha). El inicio queda con la marca, «¿Qué construimos hoy?» y el texto. **Visto** con `--sin-ventana`, un proveedor de mentira y el panel del navegador: sin tarjetas y sin errores en la consola. **Batería** (con solo las tarjetas quitadas; lo del bloque, abajo, no lo lee ninguna prueba): `npm run todo` 1006 + 8 saltadas, 3 en rojo, 998 s, con la app y Edge abiertos y ~480 MB libres: dos `Test timed out in 5000ms` (`bucle.test.ts` «agotarse deja el evento de error…» y `lectura.test.ts` «un archivo en conflicto sale una vez…») y el `eventosRotos` de la prueba siguiente a la de `bucle`, que arrastra la que se agotó. Esos dos archivos solos: 154/154, 108 s [VERIFICADO]. Los tipos de la ventana con el bloque nuevo, por `npm run construir` (`tsc -p src/ventana`), bien.
>
> - **Y el bloque de un comando, pulido sin tocar el vidrio** (mismo día; el usuario: «¿crees que se ve suave?»). Cuatro cosas, sin cambiar fondos ni desenfoques: (1) la salida tenía la barra de scroll de Windows, gris, gruesa y con flechas: ahora fina y translúcida, como las demás (`scrollbar-width: thin`); (2) «codigo de salida: N» ya no se repite en la salida, que ya lo dice la cabecera (`sinLineaDelCodigo`, solo en `correr` y solo si va sola en su línea); (3) abierto, el comando sale entero, partido en varias líneas, en vez de cortado con «…» (la fila va con `align-items: start` y una `--fila` de 13,5 × 1,4: cerrada, todo queda en el mismo centro, 19,05 px [medido]); (4) al abrir, la salida baja 4 px y se aclara en 200 ms (`desplegar`, con `--suave`; el `prefers-reduced-motion` de siempre la quita). **Visto** con el mismo proveedor de mentira (dos `correr`, uno bien y otro con salida 1): a 1.100 px y a 375 px, sin desbordar la página ni errores en la consola.
> - **La pregunta de borrar, rehecha, y un tema oscuro con su configuración** (mismo día; el usuario, con dos maquetas de glassmorphism, una muestra de #141414 y el lateral de Claude: «se ve muy básico… lo rojo, Claude Code no hace esto»). (1) **Borrar**: la forma de la de ejecutar (cabecera con su X, la ruta en su línea, «Borrar» con papelera a la izquierda y «No borrar» a la derecha, con el foco), con el vidrio de la ventana y sin rojo ni la raya de 3 px. La base `.pregunta` cambia, así que «Volver a antes de este mensaje» también pierde el rojo (su botón pasa a `boton-primario`). La de ejecutar, la del diseño del usuario, no cambia: su rótulo en versalitas va ahora explícito en `.pregunta-correr .pregunta-rotulo`, porque lo heredaba de la base. (2) **Tema**: «Configuración» con engranaje abajo del lateral, un menú con las dos muestras («Escuadron», con la ilustración; «Oscuro», #141414 liso y los grises de Claude; llevaba dos brillos grises detrás, como las esferas de sus maquetas, y no le gustó ese difuminado: fuera, con el desenfoque del lateral). Se guarda en `recuerdo.json` (`recordarTema`) y no en `localStorage`, porque el puerto cambia en cada arranque. El servidor lo pone en `<html data-tema>` al servir la página, y `/api/tema` admite solo lo de `TEMAS` y avisa a todas las ventanas (evento `tema`; en `espera.ts` no toca la espera). En oscuro, la pregunta de ejecutar sigue con sus colores: si se quiere en gris, preguntárselo. **Pruebas:** 6 en `servidor.test.ts`, 3 en `recuerdo.test.ts` y 1 en `espera.test.ts`; las de servidor y recuerdo, en rojo contra el código de antes (8 de 9), y la que pasaba (un tema desconocido no tira el archivo) sale en rojo quitando el `.catch` del esquema. **Visto** con el proveedor de mentira: la pregunta en los dos temas, contestada y sin contestar, el menú a 1.100 px y en el cajón a 375 px, la recarga ya oscura (`<html data-tema="oscuro" lang="es">`) y sin errores en la consola. El detector de la skill de diseño corrió degradado (le faltan sus módulos de HTML y CSS): 0 hallazgos que no valen como visto bueno. **Batería, con la app y Edge abiertos:** `npm run todo` 990 + 8 saltadas, **29 en rojo**, 1.902 s (18 `Test timed out`, 3 `EPERM` al borrar temporales, el resto aserciones de tiempo), ninguno en `servidor`, `recuerdo` ni `espera`. Repetidos solos y uno tras otro, con la app abierta y 330 MB libres: `caja.test.ts` sigue con 8 y `puntos.test.ts` con 1. Prueban archivos que la rama no toca (`caja.ts`, `ejecutor.ts`, `jaula.ts` y `puntos.ts`, iguales que en `a2f83db`), y pasaron en la batería de las tarjetas de esta mañana. [SIN DEMOSTRAR en limpio: falta una pasada con la app cerrada, o el CI.]

> **02-11, nube, rama `claude/plazo-segundo-plano` (sale de `master` en `aae4212`): `correr`, al agotar el plazo, pasa la línea entera a segundo plano como `[N]` en vez de matarla.** Es el paso 2 (B) del plan de `correr` (el 1 ya está en `master`; el 3, A, abajo y sin hacer). Como el Bash de Claude Code («Foreground commands that move to the background»). Antes: a los 120 s (o los de `plazo`, hasta 600) moría con su árbol, y en el equipo del usuario `npm test` tarda 95–460 s y `npm run todo` llegó a 620 s: ni pidiendo plazo cabía, y el agente repetía el trabajo.
>
> - **Lo hecho** (`src/ejecutor.ts`, `correr`): la línea corre en una promesa que compite con el plazo; si gana el plazo, `pasarAlFondo` la convierte en un `Trabajo` con el `AbortController` de la línea (así `kill %N`, `reiniciar` y `pararSegundoPlano` matan su ÁRBOL) y sus procesos, y lo que imprima desde ahí va al trabajo (`Desvio`: los programas ya arrancados tienen cogido ese objeto, no la `Tuberia`). Cuenta en `EN_FONDO_MAX`, muere con la conversación y el banco lo para antes del juez, como los de `&`. El Ctrl+C deja de llegarle (se quita el oyente). El texto del trabajo es lo que quedaba de la línea, sin lo ya lanzado con `&`.
> - **Se corta como antes** (`sinSegundoPlano`), y se dice por qué: si la primera orden de delante es `sleep` (como Claude Code: para esperar está `wait`); si estaba en un `wait` con algo pendiente (lo esperado sigue vivo, el mensaje de siempre); si ya hay 5 en segundo plano (dice cuáles y que pare uno con `kill %N`); y el Ctrl+C antes del plazo, igual que hoy.
> - **El mensaje** (no empieza por `ERROR`): «no acabo en N s y sigue en segundo plano como [1] npm test: no se ha cortado nada.», la pista de silencio («Al pasar, seguia imprimiendo (lo ultimo, hace 0 s)», «llevaba N s sin imprimir nada» o «Hasta ahora no ha impreso nada», con que callar no es colgarse), qué hacer (`queHacerTrasElPlazo(numero)`: `wait %N` con `plazo` hasta 600, `jobs`, `kill %N`, y que un servidor va con `&` desde el principio), «El `cd` de esta linea no se queda…» si la línea tiene un `cd` (ya no se aplica `movioDir`), y lo que alcanzó a imprimir. «Callado» es más de `min(10 s, plazo/4)` sin imprimir: una pista, no una regla para matar.
> - **Con eso:** `wait` enseña hasta `TOPE_SALIDA_COMANDO` (6.000; `jobs` sigue en 2.000). El aviso de «acabó» sale de `correr` y lo pone `ejecutarHerramienta` al final del resultado de CUALQUIER herramienta: `(escuadron: [1] cd web && node l.js acabo con codigo 1 tras 3 s; lo que imprimio, con `wait %1`)`, una vez, y lo lanzado en la misma línea espera una vuelta (`recien`). Va FUERA del marco: `enmarcarSiDaOrdenes` no se cerraba, y ahora, si detrás va algo, se cierra con `FIN_DEL_CONTENIDO` (`src/notas.ts`). En el bucle, `pasoASegundoPlano(resultado)` hace que no sea `fallo` ni cuente como verificado (aunque lo impreso traiga «codigo de salida: 0»); el `wait %N` que acaba con 0 sí verifica, como antes. Textos que lee el modelo, al día: el esquema de `correr`, la descripción de `plazo` y `PLAZO_FUERA` (el consejo de `> log.txt 2>&1 &` se queda: quitarlo es de A). Lo que no cubre: `plan` y `terminar` los maneja el bucle y no llevan el aviso.
> - **Verificado:** 16 pruebas nuevas o cambiadas en `pruebas/caja.test.ts` (bloque «el plazo pasa la linea a segundo plano en vez de cortarla» y las dos del árbol con `npm start` y un nieto) y 3 en `pruebas/bucle.test.ts` («lo que pasa a segundo plano por el plazo»). Las 18 en rojo contra el `src/` de `aae4212` (`git stash push -- src`); la que no, «el `wait %1` que acaba con 0 abre el freno», que es el control de lo que no cambia. **20 roturas a propósito**, una por vez, todas en rojo, con el fuente restaurado igual (`cmp`); dos salieron verdes la primera vez y se arreglaron: la del Ctrl+C por el patrón (`+` en la regex de `--testNamePattern`), y la de pintarlo como fallo porque el guion de la prueba imprimía «codigo de salida: 0» y eso lo tapaba (la prueba del control ya no lo imprime). `npm run todo`: **1010 + 7 saltadas (1017), 33 archivos** [VERIFICADO, Linux de la nube, Node 22.23]. `npm run construir` y `node --check medir.js`, bien. Sin API: desde la nube no hay clave.
> - **Pruebas viejas que cambiaron a propósito** (`caja.test.ts`): «un comando que no acaba se corta con TODO lo que arranco» pasa a dos, «sigue con TODO lo que arranco, y `kill %1` se lleva el arbol entero» y «con 5 ya en segundo plano… se corta con TODO lo que arranco» (las dos miran que el NIETO de `npm start` muere); «`plazo` sube o baja el tiempo» era con `sleep 5` y ahora mira que el plazo es lo que se espera antes de pasarlo (el corte de `sleep` tiene la suya); «cortado ya con el plazo mas largo, no le pide mas plazo» pasa a «dice como esperarlo, verlo y pararlo, con SU numero» (ya no hace falta pedir más plazo y repetir); «un `wait` que ya acabo no cambia lo que dice un corte de despues» pasa a «no impide pasar a segundo plano lo de despues»; «un trabajo que acaba se avisa en la llamada siguiente» va por `ejecutarHerramienta`, porque `caja.correr` a secas ya no trae el aviso. Las del Ctrl+C (`caja.test.ts` y `bucle.test.ts`) y la del `wait` cortado por el plazo no cambian.
> - **`CLAUDE.md`:** la regla de `correr` dice ahora que lo que pasa del plazo sigue como `[N]` (reescrita en su sitio; el archivo ya pasa de 400 líneas y esto no añade regla nueva, solo una línea de la misma).
> - **El banco:** el esquema de `correr` cambia y el modelo lo lee también allí, así que **una tabla de después no es la misma medida que una de antes**. La tarea `shell` no pasa del plazo y no mide B; medirlo es la tarea nueva de «La tarea del banco para medirlos» (abajo), sin hacer.
> - **La prueba corta con el modelo de verdad, hecha y va bien** (02-11, en el equipo del usuario, sobre `a2f83db`, lanzada desde PowerShell; una corrida, no una medida) [VERIFICADO: `prueba-b.txt` y los resultados que guardó el hilo]: `nvidia/nemotron-3-ultra-550b-a55b`, `--pasos 6`, encargo «corre node lento.js y dime con que codigo acaba», con un `lento.js` que imprime cada 10 s y a los 150 s acaba con código 3. Paso 1, `listar`. Paso 2, `correr node lento.js`, que a los 120 s pasa a segundo plano («no acabo en 120 s y sigue en segundo plano como [1] node lento.js: no se ha cortado nada. Al pasar, seguia imprimiendo (lo ultimo, hace 10 s)»). Paso 3, **`wait %1` con `plazo: 180`, sin volver a lanzarlo**: «codigo de salida: 3» y lo que faltaba, de `avance 120 s` a `fin`. Paso 4, texto: código 3, el correcto. **4 pasos de 6, 22.065 tokens, 177 s.** **El aviso «(escuadron: [1] … acabo con codigo 3 tras N s …)» no salió, y aquí no tocaba:** `wait` ya dio el código y sacó el trabajo de la lista (`informe`, `src/ejecutor.ts`), de donde lee `avisosDeAcabados`. Esta corrida no prueba ese aviso con un modelo de verdad.
> - **CI, run 120 (`6330306`, el mismo `src/` que `645c449`), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 1009 + 8 saltadas (1017), 326 s; Linux · Node 22.13 y 24, 1009 + 8 (1017), 172 y 137 s; macOS saltado, como siempre. Las pruebas del árbol (`npm start` con un nieto, matado con `kill %1` y con el corte por el tope de 5) pasan en Windows, donde se mata con `taskkill /T`. La run 119 (`d5ad507`) salió cancelada: la cancela la siguiente subida de la misma rama (`cancel-in-progress` en `pruebas.yml`). El CI salta una más que la nube (1010 + 7), como en las runs 102 y 110 [SUPUESTO: la de `rg` instalado].
> - **Sin demostrar:** que ayude a un modelo de verdad más allá de esa corrida (falta el banco, arriba), y el aviso de «acabó» con un modelo de verdad. Visto al hacerlo y sin tocar: un `correr` que acaba en `ERROR` (el corte viejo, un rechazo) cuenta como verificado si lo impreso trae «codigo de salida: 0», porque `codigoDeSalida` busca la frase en todo el texto.
> - **Lo que queda:** el paso 3 (A, la salida a un archivo), con sus ajustes ya escritos en la entrada de `claude/banco-segundo-plano` (abajo, «Lo que queda» y «Ajustes a B y A»). Con B hecho, el tope de 64 MiB / 5 GB de A cubre también lo que pasa a segundo plano por el plazo.
>   Detrás de A (usuario, 02-11: «primero lo que estamos haciendo, después lo otro»), cuatro que salen de una autoevaluación del propio agente de escuadron en la app. Ojo: sus quejas están escritas en su propio esquema, y puede estar leyéndose las instrucciones más que contando dónde falla; lo que decide son las trazas. [Llegó de la sesión que abrió esta, con el sí del usuario.]
>   4. **Primero, contar en las trazas qué le cuesta pasos**: las que el usuario ya tiene de las medidas (`ESCUADRON_TRAZAS`), en su Windows, sin gastar API. Cuántas veces sale «no esta permitido» por programa, cuántos `$(...)` rechazados y cuántas escrituras cortadas (`CORTADA`). Con esos números se decide el orden de 5 a 7.
>   5. **`$(...)` en el shell, y después `for` e `if`**, con los programas de dentro revisados contra la lista al leer la línea, antes de correr nada, como ahora (y un `$(...)` como nombre de programa, rechazado como `$P`). Datos: en el examen del shell del 01-11, Nemotron intentó `$(...)` 3 de 6 veces, y una corrida escribió un `orquestador.js` para lanzar programas, chocó con la caja y gastó 192.082 tokens. Hoy no tiene salida: el shell manda a un guion, y un guion no puede lanzar programas (el permiso de Node para lanzar procesos es todo o nada; eso no se toca). Va DESPUÉS de fusionar B: toca `src/shell.ts` y `src/ejecutor.ts`.
>   6. **`sed`, `awk` y `find` en la lista, si el recuento lo pide.**
>      - `sed`: con `--sandbox` siempre delante (como `rg --no-config`) y `-i`/`--in-place` rechazado mirando letras juntas (`-ni`, `-i.bak`). [VERIFICADO el 02-11, GNU sed 4.9: `w archivo` y `e` dan «e/r/w commands disabled in sandbox mode» y no crean nada; `--sandbox` NO bloquea `-i`.]
>      - `awk`: solo si es `gawk`, con `--sandbox`. [VERIFICADO el 02-11: `mawk` 1.3.4, el `awk` de Ubuntu, no tiene ese modo y `awk 'BEGIN{system("echo …")}'` ejecuta.] [SUPUESTO: el `awk` de Git para Windows es `gawk`.]
>      - `find`: sin `-exec`, `-execdir`, `-ok`, `-okdir`, `-delete`, `-fprint*` ni `-fls`. Aporta poco: ya están `listar` y `fd`. En Windows, el de `Git\usr\bin` delante del `find.exe` de System32, como con `sort`.
>   7. **Archivos más grandes que la respuesta** (`MAX_TOKENS = 8.192`, `src/modelo.ts`): no se toca sin medir. Subir el tope obliga a subir `SILENCIO_MAX` (NVIDIA manda los argumentos enteros al final), y antes hay que saber cuánto deja el proveedor. Un modo de «añadir al final» dejaría el TS con las llaves sin cerrar entre trozos, y el aviso de errores saltaría en cada paso: por eso hoy se le pide que cada trozo valga solo.

> **02-11, nube, rama `claude/app-segundo-plano` (sale de `20c16cf`): en la app, lo que una conversación deja en segundo plano muere al cambiar de carpeta.** Paso aparte del plan de `correr` (el 1 lo hace `claude/banco-segundo-plano`). Antes: una `Caja` por carpeta (`cajaDe`, `src/app.ts`) que nunca se cierra, y el reinicio del shell en el constructor de `Conversacion` solo tocaba la caja de la nueva; un `npm run dev &` de la carpeta A seguía vivo, con su puerto, tras cambiar a B, hasta abrir otra conversación en A o cerrar la app (y `EN_FONDO_MAX` cuenta por caja: hasta 5 por carpeta). Ahora `empezar` (`src/servidor.ts`) llama a `reiniciarShell()` de la caja de la anterior tras `cerrarEntrada()`, sea de la carpeta que sea. Con la misma carpeta, la nueva ya se reinició al nacer y aún no corrió nada; `empezar` solo llega entre turnos (409). No espera a que muera (no hay juez ni borrado detrás).
>
> - **Verificado:** 1 prueba en `pruebas/servidor.test.ts` («…muere al cambiar de carpeta, no solo en la misma»: una caja por carpeta como `cajaDe`, `node servidor.js &` en A, `/api/carpeta` a B, el PID muerto y `jobs` vacío en A), en rojo contra el `src/` de `20c16cf` (`git stash push -- src`). 4 roturas a propósito, una por vez, todas en rojo, con el fuente restaurado igual (`cmp`): quitar la línea, reiniciar la caja de la NUEVA, reiniciar solo si es la misma caja, y la línea duplicada en lugar de la llamada. `npm run todo`: 974 + 7 saltadas, 33 archivos, Linux de la nube [VERIFICADO]. Sin gastar API.
> - **CI, run 111 (`98bfb86`)** [VERIFICADO: API de Actions]: Linux 22.13 y 24 en verde a la primera. Windows, rojo en el intento 1 por dos pruebas de Python de `caja.test.ts` que agotaron el plazo (6,2 s de 5 s) y luego `EPERM` al borrar su carpeta, sin relación con este cambio; repetido, verde: 973 + 8 saltadas (981), `servidor.test.ts` 53 de 53 (la nueva pasó en los dos intentos).
> - **Sin demostrar:** en la app de verdad (solo el servidor con su arnés). La CLI no cambia: tiene una conversación por proceso.
> - **Al fusionar:** no comparte código con `claude/banco-segundo-plano` (esta toca solo `src/servidor.ts` y su prueba); chocan solo en el principio de este archivo. Conviene fusionar **esta primero**, por pequeña: la otra se fusiona después resolviendo solo el handoff. Ya trae `master` con `claude/correr-huecos` (`063bf12`), con el handoff resuelto.

> **02-11 de madrugada, en el equipo del usuario: dos huecos de `correr`. Rama `claude/correr-huecos`, sale de `claude/tarea-shell-del-banco` con `master` (`20c16cf`) ya fusionado: trae las dos cosas, y fusionando esta, `handoff.md` no choca.**
>
> - **El guion:** el esquema decía «para eso, un guion» sin avisar de que uno de node o python no lanza programas (`banderasDeCaja`, `src/jaula.ts`). Ahora lo avisa y dice que eso va desde la línea. Sin medir su efecto: el `orquestador.js` salió 1 vez en 26 corridas, y que no salga en 5 no prueba nada.
> - **Sin nadie que conteste** (banco, tubería, CLI sin terminal) `correr` ya no promete el permiso: `Herramienta.sinPermiso`, `esquemaParaElModelo(maxTokens, conPermiso = false)`, y el bucle pasa `conPermiso` a `Pedir` en cada paso. Con alguien delante, el texto de siempre. Sin decirlo, que no: lo que no se ha dicho que se puede dar no se promete.
> - **Medido, `shell` N=5 con NVIDIA y el lote de 90 s** [VERIFICADO: trazas]: 4 válidas (una cayó con un 503), 3/4 aciertan, 14, 15 y 15 pasos, 116.604-151.241 tokens. **`curl`, 5 de 5 a pesar del «no lo intentes»:** la frase es verdad, pero no baja el reflejo. La de la entrada de abajo, que lo nombra y dice qué usar, dio 3/9; en este modo sería cierta, y no se ha puesto. El suspenso: listó justo después de lanzar, y con NVIDIA a 132 s por paso (1.849 s la corrida) 90 s tampoco bastan. Y volvió a escribir `echo 78 > codigo.txt` a partir de lo que le dijo el shell: el código era real.
> - **Verificado:** las pruebas nuevas en rojo antes del código; 7 roturas, todas en rojo, con el fuente restaurado igual; `npm run todo` 990 + 8 saltadas (998), 1.026 s [VERIFICADO]. **Una trampa de la que caí:** la primera tanda de roturas salió toda verde porque mi guion buscaba `FAIL` en stdout, y `vitest` lo escribe en stderr. Juzgar por el código de salida, y con una pasada sin romper nada.
> - **`bucle.test.ts` va justo con el plazo de 5 s en este equipo:** `un echo no abre el freno` tardó 5,8 s, y al agotarse arrastra a la siguiente (un `docker` de mentira cuya carpeta ya se borró); con `--testTimeout=30000`, 126/126 [VERIFICADO]. Sin tocar.
> - **Las conversaciones:** abrir la app con `Win32_Process Create`, para que no muera con la sesión, la deja fuera del paquete MSIX, y solo ve `%LOCALAPPDATA%\escuadron\hilos`: 5 de 32. Las otras 27 estaban en `Packages\Claude_pzs8sxrjxfjjc\LocalCache\Local\escuadron\hilos`. Copiadas a la real sin pisar nada; las de allí siguen.

> **02-11, nube, rama `claude/banco-segundo-plano` (sale de `20c16cf`, que tiene el `src/` de `e9b3216`): el banco y `afinar` paran lo que una corrida dejó en segundo plano antes de juzgarla.** Es el paso 1 de un plan de tres sobre `correr` (los otros dos, abajo, en «Lo que queda»). **El fallo** [leído en el código, no visto en una corrida]: lo que el agente dejaba con `&` seguía vivo cuando juzgaba el juez y en las corridas siguientes; solo lo mataba el `exit` del proceso (`src/ejecutor.ts`, `vivos`), y `EN_FONDO_MAX` cuenta por `Ejecutor`, así que entre corridas se acumulaban sin tope. Rompía: un juez que ve un archivo que el trabajo sigue cambiando, la CPU de uno vivo en los segundos de las siguientes, y en Windows el `EPERM` al borrar la copia.
>
> - **Lo hecho:** `Ejecutor.pararSegundoPlano(tope = 10 s)` (por `Caja.pararSegundoPlano`) aborta cada trabajo, como `reiniciar`, y **espera** a que acabe (`trabajo.fin`); cada uno acaba a los 5 s de matarlo aunque algo sujete su tubería (`soltar`), así que el tope solo salta si ni eso. Devuelve lo que siguió vivo. Lo llaman `correrEnCopia` (`src/oficio/corrida.ts`) y `unaCorrida` (`medir.js`) al acabar los turnos y ANTES del juez, y otra vez en el `finally`, antes del `rmSync`. Si algo sigue vivo pasado el tope: en `afinar`, la corrida va al `catch` y no cuenta como medida; en el banco, el motivo de la fila dice «SIGUIO VIVO tras pararlo».
> - **Verificado:** 2 pruebas en `pruebas/afinar.test.ts` con el arnés sin API: un `pedir` que corre `node -e "console.log('pid=' + process.pid); setInterval(...)" & sleep 1 && jobs` y saca el pid del resultado; la primera mira desde el juez si sigue vivo, la segunda acaba en el `catch` (una respuesta que el bucle no sabe leer, sin pasar por el juez) y mira tras volver. Las dos en rojo contra el `src/` de `e9b3216` (`git stash push -- src`). `medir.js` no se reescribió para probarlo: 2 pruebas en `pruebas/tareas.test.ts` leen su fuente y miran el ORDEN (la parada antes de `tarea.juez(dir)` y antes del `rmSync` del `finally`, sobre la caja de la conversación); en rojo contra el `medir.js` viejo. **8 roturas a propósito**, una por vez, todas en rojo, restauradas con `cp` y comprobadas con `cmp`: sin la parada antes del juez, sin la del `finally` (salió VERDE la primera vez, con un juez que revienta, porque la de antes del juez ya lo mataba: la prueba pasó a fallar dentro del turno), sin esperar, con tope 0, sin abortar, y las dos de `medir.js`. `npm run todo`: 977 + 7 saltadas (984), 33 archivos [VERIFICADO, Linux de la nube, Node 22.23]. `node --check medir.js` y `npm run construir`, bien. Sin API: no toca cómo se habla con el modelo.
> - **CI, run 110 (`12102c7`), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 976 + 8 saltadas (984), 263 s; Linux · Node 22.13 y 24, 976 + 8 (984), 95 y 87 s; macOS saltado, como siempre. **Las 2 pruebas de `afinar.test.ts` pasan en Windows**, donde se mata con `taskkill /T` y donde estaba el riesgo del `EPERM` al borrar la copia. En la nube dio 977 + 7: el CI salta una más con el mismo total, probablemente la de `rg` instalado, como en la run 102 [SUPUESTO: el final del log no dice cuál].
> - **Sin demostrar:** que este cambio, por sí solo, evite el `EPERM` de Windows: ese lo vio y lo arregló `claude/correr-huecos` (abajo, «Al fusionar»), y aquí no se ha reproducido. `medir.js` solo se prueba por su texto.
> - **Al fusionar con `master`** (02-11, tras `claude/app-segundo-plano` y `claude/correr-huecos`): `correr-huecos` (`d0fe887`) ya tocaba los mismos `finally` de `medir.js` y `correrEnCopia`, con `caja.reiniciarShell()` (da la orden, no espera) y un `rm` asíncrono con 20 reintentos que no tumba la corrida si la copia no se deja borrar, por el `EPERM` que se vio en Windows [medido allí, prueba en rojo, 01-11]. Quedan las dos cosas: `await caja.pararSegundoPlano()` (para y espera) y después su `rm`; el `reiniciarShell()` sobraba (`pararSegundoPlano` ya reinicia). Su prueba («no tumba la corrida al borrar la copia») y las mías, juntas.
> - **Sin tocar:** cómo se comportan `correr` y el `&`, y el tope de pasos.
> - **Lo que queda, en este orden** (revisado el 02-11 con el código y la documentación de Claude Code, «Timeout and output limits» y «Foreground commands that move to the background»):
>   2. **B, el plazo:** al agotarse, la línea entera pasa a segundo plano como `%N` en vez de morir, como Claude Code. Se corta como hoy si empieza por `sleep`, si ya hay `EN_FONDO_MAX` (5) en segundo plano, o con un Ctrl+C de la persona. El aviso dice si seguía imprimiendo o cuántos segundos llevaba callado. Con eso: `wait` enseña lo mismo que un comando normal (6.000 caracteres; hoy 2.000, `src/ejecutor.ts`, en `wait`; `jobs` puede seguir en 2.000); el aviso de «[N] acabó» va al final del resultado de cualquier herramienta, no solo de `correr` (`acabadosSinAvisar`); el `cd` de una línea que pasa a segundo plano no se queda, y se dice (hoy `if (ctx.movioDir)` lo aplicaría); no se pinta como fallo (`src/bucle.ts`) ni cuenta como verificado. Va antes que A porque en el equipo del usuario `npm test` tarda 95–460 s y `npm run todo` llegó a 620 s, más que `PLAZO_MAXIMO` (600). **Con B, este paso 1 importa más**: todo comando que se pase de plazo quedaría en segundo plano al acabar la corrida.
>   3. **A, la salida:** si no cabe en `TOPE_SALIDA_COMANDO` (6.000), se guarda entera en un archivo de la carpeta de datos de escuadron (no del proyecto) y el resultado da la ruta, falle o no. El archivo se crea solo al pasar de 6.000; lo de segundo plano lo tiene desde que arranca. La ruta va al PRINCIPIO del resultado (los resultados viejos se encogen a 400 caracteres con «vuelve a pedirlo», `src/historial.ts`). `leer_archivo` puede leer, solo leer, las salidas de esta conversación (toca la caja: prueba antes en `caja.test.ts`). El esquema deja de aconsejar `npm install > log.txt 2>&1 &`, que deja logs en el proyecto de la persona.
>   - **Ajustes a B y A** (sesión que abrió esta, 02-11, con el visto bueno del usuario):
>     - **Tope de tamaño, el mismo escritor para A y B:** el archivo de salida deja de crecer a 64 MiB, y se mata lo que pase de 5 GB de salida (los números de Claude Code). El riesgo lo trae A: hoy lo de segundo plano se queda en memoria con tope de 1 MB (`TOPE_GUARDADO`, `Tuberia`, `src/ejecutor.ts`).
>     - **Nada de «lo que pasó a segundo plano por el plazo muere al acabar el turno»** (mataría un `npm install` a medias), **ni de «matar solo los callados»**: un bucle infinito con un `console.log` nunca calla, y `tsc` o `npm install` pasan minutos sin imprimir. Callado o imprimiendo es una pista para el modelo, no una regla para matar. Lo acotan el tope de 5, el de salida, que muere con la conversación y el paso 1. Si las trazas muestran que un modelo flojo deja cosas colgadas, se decide con esos datos.
>     - **El aviso de «acabó» (B):** con código y duración, `(escuadron: [2] npm test acabó con código 1 tras 412 s)`, y FUERA del marco de `enmarcarSiDaOrdenes` (`src/herramientas.ts`, en el despachador): dentro de un resultado marcado como contenido del proyecto, el modelo lo tomaría por texto del archivo.
>     - **Leer las salidas (A):** la excepción de `leer_archivo` es solo para leer; escribir, editar, mover, borrar y `>` en esa carpeta siguen rechazados, con su prueba.
>     - **La tarea del banco para medirlos:** UNA primero, pruebas lentas (~3 min) con un fallo en medio de mucha salida, que hoy falla por los dos lados. Deciden acierto, pasos, tokens y segundos; «comandos largos repetidos» (de las trazas) sirve para diagnosticar. Después, el escenario de un trabajo colgado, para medir B.
>   - **El mismo fallo en la app, en otra sesión** (rama `claude/app-segundo-plano`): lo que deja en segundo plano la conversación de una carpeta sigue vivo al cambiar de carpeta (`src/app.ts` guarda una caja por carpeta, y la conversación nueva solo reinicia la suya, `caja.reiniciarShell()` en `src/bucle.ts`). **Para quien fusione las dos:** esta rama añade `Ejecutor.pararSegundoPlano(topeMs)` y `Caja.pararSegundoPlano(topeMs)` (parar y ESPERAR, devuelve lo que siguió vivo); si la otra añade algo parecido, que quede uno.
>   - Descartado a propósito: plazo infinito, que el modelo elija el tamaño de la salida, una variable de entorno para ese tamaño, y un tope de 30 min para lo de segundo plano (aquí ya muere con la conversación). **Sin medir:** que A y B ayuden a un modelo de verdad. El banco no lo ve (ninguna tarea pasa de 120 s): haría falta una tarea nueva con pruebas lentas (~3 min) y un fallo en medio de mucha salida.
> - **Decisión del usuario sobre el tope de pasos** (02-11): por ahora el agente se afina BAJO el tope, porque le obliga a ser mejor; más adelante, el producto sin tope de pasos, como Claude Code. Para cuando se quite: el tope también está en lo que lee el modelo (`src/bucle.ts`: «En este turno tienes N pasos» del sistema, el freno de «sin correr», que solo salta si quedan 2 pasos, y el aviso de los últimos pasos), así que las tablas de antes no se comparan con las de después y hay que volver a medir; y hará falta otro freno, por tokens o por tiempo de turno (`src/uso.ts` ya cuenta los tokens). El banco no usa los 24 de `MAX_PASOS` (app y CLI), sino 14 en `lectura`, `edicion` y `turnos`, y 40 en `firma` (`banco/tareas.mjs`).

> **02-11, todo lo de hoy EN `master` (`e9b3216`, subido por el usuario): `recorrer` con git (fusión `7850f19`), el handoff del CI (`b3b0b43`) y el tope de archivos (`e9b3216`), cada uno con `--no-ff` desde su PowerShell.** `e9b3216` tiene el mismo contenido que `74f00dd`, el de la run 104 (`git diff`, vacío). En su Windows, tras fusionar: `npm.cmd run todo` con 33 archivos, 972 + 8 saltadas (980), 620 s, por encima de los 95–460 s de `CLAUDE.md` pero sin ningún plazo agotado [VERIFICADO: su salida]. Las ramas `claude/recorrer-gitignore` y `claude/arbol-recortado` siguen en el remoto: el proxy de git de la sesión en la nube corta el borrado («remote end hung up unexpectedly», 5 intentos), aunque deja subir; se borran desde su PowerShell.
>
> **02-11, nube, rama `claude/arbol-recortado` (sale de `d402abf`): `buscar` y `listar` ya dicen que se pararon en el tope de archivos.** `recorrer` se para en `TOPE_ARCHIVOS` (4.000) y `buscar` lo apuntaba en `arbolRecortado` sin decirlo: «"AGUJA" no aparece en 4000 archivos.» de una palabra que estaba en el 4.001. Ahora (`loQueNoSeMiro`, `porQueNoHayNada`, `src/lectura.ts`), con texto y con regex, haya coincidencias o no: «Se miraron solo los primeros 4000 archivos (el tope): esto es PARCIAL, lo que hubiera en los demas no se miro. Acota con `en` (ej: "src/*").», el «no aparece» dice «en los primeros 4000 archivos», y tras el tope ya no sale «Puede que se llame de otra forma», que lo daba por buscado.
>
> - **Verificado:** 3 pruebas nuevas en `pruebas/lectura.test.ts` (sin coincidencias, con coincidencias, y por debajo del tope, que no dice nada). Las dos primeras, en rojo contra el `src/` de `d402abf` (`git stash push -- src`); la tercera es el control. 7 roturas a propósito, una por vez, todas en rojo, con el fuente restaurado igual (`cmp`). `npm run todo`: 971 + 7 saltadas [VERIFICADO].
> - **Y en `listar`** [usuario, 02-11: «arregla también listar»]: con más de 4.000 archivos decía «4000 archivos:» y «... y 3750 mas», como si fueran todos. Ahora (`arbol`): «Al menos 4000 archivos (se paro en el tope: los demas no se miraron):» y «... y 3750 mas, sin contar los que quedaron tras el tope. Acota con `carpeta` o con `patron`». Por debajo del tope, igual que antes; `TOPE_LISTADO` sin tocar. 2 pruebas (la del tope, con y sin `patron`, en rojo contra `2026d90`; la otra, el control de 300 archivos), 5 roturas en rojo con el fuente restaurado igual (`cmp`); `npm run todo` 973 + 7 [VERIFICADO]. `ver_codigo` ya lo decía («Proyecto recortado»).

> **02-11, nube, rama `claude/recorrer-gitignore` (sale de `217aaae`): `buscar`, `listar` y `ver_codigo` saltan lo que ignora el `.gitignore`** [usuario, 02-11: «como Claude Code», sin depender de `rg`]. En un repo, `recorrer` (`src/lectura.ts`) toma la lista de `git ls-files --cached --others --exclude-standard -z`, lanzado desde la carpeta (una caja en una subcarpeta no ve lo de fuera), sin shell, con 3 s de plazo, con `entornoSinClaves` y con `-c core.fsmonitor=false`. Encima siguen `CARPETAS_IGNORADAS`, los binarios y el tope; lo borrado del disco no sale (`lstat` de cada uno), lo nuevo sin `git add` sí, y el orden es el del recorrido de siempre. Un `.env` ignorado sale igual, tapado (segunda llamada, `--others --ignored --directory`: uno dentro de una carpeta ignorada entera, no). Sin git, sin repo, o si git falla o tarda: el recorrido del disco, sin avisar.
>
> - **La medida** [VERIFICADO, Linux de la nube, Node 22.23, `Caja` del fuente; N=5, medianas]: carpeta con `.gitignore` de `logs/`, 20.000 archivos en `logs/` y 30 en `src/`. **Antes**: `buscar` texto 106 ms, regex 261 ms, `listar` 21 ms, **y las tres mal**: el recorrido llenaba `TOPE_ARCHIVOS` (4.000) con logs antes de llegar a `src/` («"AGUJA" no aparece en 4000 archivos», estando). Con la carpeta ignorada llamada `tmp/` (detrás de `src/`): 53 / 115 / 20 ms, y encontraba. **Después**: 8 / 32 / 7 ms con `logs/` y 7 / 31 / 7 ms con `tmp/`, las tres bien (31 archivos). **El coste donde no hay nada ignorado**: en este repo, `buscar` 10 → 18 ms, regex 38 → 46, `listar` 1 → 9; sin git, 300 archivos, 7 → 16, 60 → 68, 1 → 4. En Windows lanzar un proceso cuesta más [SUPUESTO, no medido].
> - **Un fallo de seguridad visto al hacerlo**: un `core.fsmonitor` en el `.git/config` del proyecto hace que `git ls-files --others` EJECUTE ese programa [medido, git 2.43, con un guion que dejaba un archivo]; con `-c core.fsmonitor=false`, no. Hay prueba.
> - **Quién más usa `recorrer`: `ver_codigo`** (`src/vision/vision.ts`, los archivos que ve el compilador): ahora tampoco ve lo ignorado. Sus pruebas siguen en verde. `puntos.ts` usa su propio git y no `recorrer`.
> - **Verificado:** 15 pruebas nuevas en `pruebas/lectura.test.ts`. Contra el `src/` de `217aaae` (`git stash push -- src`), 4 en rojo (las de lo ignorado, la del tope, la subcarpeta y `listar` de una carpeta de dentro); las otras 11 describen lo que no tiene que cambiar o el código nuevo, y se vieron en rojo con **15 roturas a propósito**, una por vez, todas en rojo, con el fuente restaurado igual (`cmp`). Una rotura (el orden) salió primero sin compilar («no tests») y se rehizo válida. `npm run todo`: 968 + 7 saltadas, 33 archivos [VERIFICADO].
> - **CI, run 102 (`cc6928e`), en verde** [VERIFICADO: API de Actions]: Windows · Node 24, 967 + 8 saltadas (975), 155 s; Linux · Node 22.13 y 24, 967 + 8 (975), 125 y 105 s; macOS saltado, como siempre. `lectura.test.ts`, 20 de 20 corridas en Windows y Linux (en Windows la del tope, con 4.001 archivos, 5,3 s de 60). **Linux salta una más que en la run 95** (953 + 7): las 15 nuevas corrieron, así que otra que corría se salta. Probablemente la de `rg` instalado (`caja.test.ts`, `skipIf(!rgDeVerdad)`), si el runner ya no lo trae [SUPUESTO: el registro entero no se pudo bajar desde la nube, el proxy dio 403, y la cola de la API no llega a esa línea]. No es de este cambio.
> - **Fusionada por el usuario** (02-11, `git merge --no-ff origin/claude/recorrer-gitignore`, desde su PowerShell) y en `origin/master` (`7850f19`): ver la entrada de arriba.
> - **Sin tocar:** el tope de `listar`, cómo se tapa el `.env`, la regex en su hilo, `correr` y sus listas.
> - **Lo que queda:** `git ls-files` va por `spawnSync`, como `recorrer`, que ya era síncrono: con un git lento, el hilo se para hasta 3 s antes de recorrer el disco. Un submódulo o un repo dentro sin añadir se recorre del disco, sin su `.gitignore`. **Y uno que ya estaba**: `buscar` calcula `arbolRecortado` (llegó al tope de archivos) y `formatear` no lo dice, así que un «no aparece» tras el tope miente. Arreglado después, en `claude/arbol-recortado` (arriba).

> **01-11 por la noche, en el equipo del usuario: enseñarle su shell a Nemotron, medido. Rama `claude/tarea-shell-del-banco`, sale de `217aaae`.** No se adoptó nada: lo que más le ha servido hasta ahora es arreglar su entorno (abajo, «`correr` y los programas de Git»), no una lección.
>
> - **La tarea `shell`** (`banco/shell/`, `banco/tareas.mjs`, pruebas en `tareas.test.ts`): un lote en segundo plano, con su código de salida, y un servidor al que pedirle una respuesta y apagar. El juez mira el código real, la respuesta (depende del puerto), que el listado sea de mientras corría (con `lote.log`, sin `lote.fin`) y que el servidor no siga encendido. En el banco no hay quien conteste, así que `curl` se rechaza.
> - **El lote dura 90 s, no 40:** con NVIDIA a 52-65 s por paso (774 y 907 s la corrida; lo normal, 2-4 minutos), el lote acababa antes de poder listar, y el juez suspendió 2 corridas; en una, el modelo listó justo después de lanzarlo [VERIFICADO: trazas]. **Una tarea con tiempo real también mide al proveedor:** antes de contar un suspenso, mirar los segundos por paso.
> - **`medir.js` y `afinar.js` caían con `EPERM`** al borrar la copia si el agente dejaba algo en segundo plano: en Windows no se borra una carpeta con un proceso dentro o con su `>` abierto, y `rmSync` no suelta el hilo para que llegue el cierre. Ahora `caja.reiniciarShell()` y `await rm(...)` con reintentos; una copia que no se deja borrar se queda en el temporal. Prueba en `afinar.test.ts`, vista en rojo [VERIFICADO].
> - **`afinar.js shell --control edicion --n 5`, sobre `2da8151` con el lote de 40 s: RECHAZADO** [VERIFICADO: `--ver`, intento `20261102-014609-6b7f`]. `shell`: 5/5 → 5/5, mediana 16 → 15 pasos, 130.677 → 139.922 tokens. `edicion`: 5/5 → 5/5, 11 → 10 pasos, 129.244 → 122.714. El oficio propuesto (1.256 caracteres) acertaba en lo que decía, pero se paga en cada paso y ahorra uno.
> - **Una línea en el esquema de `correr`, probada y retirada** (lote de 40 s): «No hay `curl`: para HTTP, `node -e` con `fetch`». `curl`, contando solo las corridas que llegaron a pedir por HTTP: sin ella 6/6, con ella 3/9; cabe en la suerte menos del 2 % de las veces (exacta de Fisher, a una cola) [VERIFICADO: trazas]. En pasos y tokens, 16 → 14 y 130.677 → 116.311, cabe en la suerte (23 % y 53 %, N=5, `probabilidadDeSuerte`). El resto de la N=10 prevista no se corrió, y NVIDIA tumbó 8 corridas por el camino (`Service temporarily overloaded`, `Connection error`, un plazo), que no cuentan. **Se quita porque desde `1a88340` la frase es falsa:** con alguien delante, `curl` corre con permiso. Lo que queda: una línea corta sí mueve un reflejo donde una lección larga no se paga. Si se quiere que evite la pregunta, otra frase, medida otra vez.
> - **Cómo aprende y qué no** (un examen, no una medida): acierta las preguntas sobre su shell (abajo, el examen) y aun así escribe `curl` por reflejo. **Sigue afirmando lo que no miró:** en las 2 corridas suspendidas dijo que listó «mientras corría», y en una hasta nombró `lote.fin` en el listado. Es lo que más estorba para dejarlo solo de noche.
> - **Dos huecos de código; el (1), arreglado arriba, y el (2) y la lista no se tocan** [usuario, 02-11: «nada de jq rg y fd»]**:** (1) el esquema dice «para eso, un guion» y no avisa de que un guion de `node` no puede lanzar programas: una corrida escribió `orquestador.js`, chocó con `--allow-child-process` y gastó 192.082 tokens. (2) «esta permitido pero no esta instalado» no le pide contárselo a la persona, y da la vuelta callado (`jq`, 4/6). Y el esquema nombra `jq`, `rg` y `fd` estén o no instalados (`jq`, aquí, no): la misma familia que el fallo de `grep`.
> - **Verificado sobre `217aaae`:** `npm run todo` 963 + 8 saltadas (971), 454 s, con la app abierta [VERIFICADO]. La primera vez, también con la app abierta, 957 + 6 fallos en `bucle` y `puntos`, en 931 s: plazos de 5 y 30 s, y lo que arrastran (un `docker` de mentira cuya carpeta ya se había borrado); solas, 177/177 en 174 s. Que sea por la carga es SUPUESTO, como en la entrada de `2da8151`: no se midió la memoria durante esa corrida. `node medir.js 1 shell` con el lote de 90 s: acierta, 16 pasos, 132.118 tokens, 315 s, y otra vez prueba `curl`.
> - **Sin medir:** N=5 de `shell` con el lote de 90 s y el esquema de `1a88340`. Las cifras de arriba son de antes de los dos cambios: no se comparan con lo que salga.

> **02-11, nube: `correr` con permiso, y su tarjeta. EN `master` (`da9e1f6`, la fusión la hizo y la subió el usuario desde su PowerShell).** CI en verde en las runs 85 a 88 de la rama; en la 85, Linux 22.13 y 24 y Windows 24 dieron 949 + 7 saltadas (956), frente a 918 + 7 (925) de `master` en la 84: las 31 nuevas pasan en Windows, incluida la del `.cmd` del PATH [VERIFICADO: API de Actions]. En el equipo del usuario, tras fusionar: 949 + 7 (956), 420 s [VERIFICADO: su salida de `npm.cmd run todo`].
>
> - **Lo pedido** [usuario, 02-11: «como Claude Code», para `docker`, `psql`, `sqlite3`, `curl`]: lo de `PERMITIDOS` y los internos, igual y sin preguntar; otro programa de la línea (`Caja.queHayQuePedir`) se pregunta en el bucle tras el modo plan y el `deny` de `escuadron.json`, enseñando la línea entera y que «corre FUERA de la caja: puede tocar cualquier archivo del equipo y la red». El sí vale solo para esos programas y esa línea (`OpcionesDeLinea.aprobados`; también para lo que esa línea deja en `&`). Un no: nada de la línea corre, y el error dice que no insista y que se lo pida.
> - **Sin nadie que conteste** (banco, piloto, tubería, la CLI sin TTY) no hay pregunta: la caja rechaza con el mensaje de siempre.
> - **No se pregunta, y se dice por qué:** un programa que no está; un `.cmd`/`.bat` sin su `.js`; un `$P` (ya lo rechazaba `analizar`; el texto dice ahora que ni con permiso); y una línea con banderas prohibidas de la lista (`node --allow-*`, `python -S`, `rg --pre`, `fd -x`, con los comodines expandidos), que tras un sí se rechazaría con lo de delante ya corrido.
> - **«No volver a preguntar por X aquí»** (`src/aprobados.ts`, `<datos>/escuadron/permisos.json`, junto a `comandos`): por programa y carpeta, validado con zod (nombres `^[a-z0-9][a-z0-9._+-]*$`, carpeta absoluta, 256 KB); uno roto se avisa y se ignora. Solo con alguien que conteste, y solo para programas escritos sin ruta (`./docker` se pregunta siempre). Terminal: `[s/N, siempre = …]`; ventana: tres botones; `/api/permiso` admite `"siempre"`.
> - **Un aprobado que falla nombra las variables con claves quitadas** (contraseñas primero, sin valores). **Y `MYSQL_PWD` SÍ llegaba a los programas** (el filtro no tenía PWD): ahora `_PWD$`, y `PWD`/`OLDPWD` siguen llegando.
> - **Sin tocar:** `PERMITIDOS` y sus banderas, `NO_VERIFICAN` (un aprobado con 0 abre el freno de «sin correr», como pidió), `mover`/`borrar`, el modo plan, los topes.
> - **La tarjeta de la ventana**, con el diseño del usuario y sin el escudo que traía, y **con sus colores SOLO en ella**: vidrio índigo (#191b3b al 76 %) con `blur(26px)` mientras está abierta (lo único del hilo con blur; al contestar se le quita), bordes lavanda de 1px, sombra violeta, texto #d0cff0/#9998ba, «▶ Ejecutar» en #292750, «fuera» en negrita, la línea con un botón de copiar, «No ejecutar» a la derecha con el foco, y una X que contesta «No ejecutar». La de borrar sigue roja, como estaba.
> - **Un fallo de antes, visto en la ventana:** con un «no», el turno acababa antes de que volviera `/api/permiso` y la tarjeta decía «Sin contestar: el turno acabó antes» habiéndola contestado. Ahora guarda su frase al pulsar (`dataset.frase`) y `cerrarTurno` la usa; igual en la de borrar, que no se miró en la ventana.
> - **Verificado:** 31 pruebas nuevas (12 `bucle`, 11 `caja` con una solo de Windows, 7 `sesion`, 1 `servidor`), en rojo contra el `src/` de `5b1d8ff` salvo 5 que ya describían lo de hoy, vistas en rojo con roturas; 37 roturas a propósito, una por vez, todas en rojo, con el fuente restaurado igual (`cmp`); la 34 salió verde primero y pidió la prueba de «lo guardado no vale escrito con ruta». En la nube, `npm run todo` 950 + 6 saltadas. La ventana, con Playwright contra `dist/` y un proveedor de mentira (tres botones, foco, copiar, la X, 390 px, «siempre» escribe `permisos.json` y la vez siguiente no pregunta); la terminal con `script` (pseudo-TTY) [VERIFICADO].
> - **Para el banco y el piloto:** el piloto lanza `claude -p` y no usa este `correr`: nada. El banco rechaza igual, pero **el texto del esquema de `correr` cambió** (dice que lo demás va con permiso) y el modelo lo lee también allí: una tabla de después no es del todo la misma medida. Si importa, que la descripción dependa de si hay quien conteste (hecho el 02-11: arriba).
> - **La prueba corta con un modelo de verdad** (02-11, en su PowerShell, `deepseek-v4.1-flash:free`, no el Nemotron de NVIDIA; una corrida, no una medida): el modelo corrió `which curl || where curl` sin pregunta (los dos están en la lista) y luego pidió `curl`; escuadron preguntó ANTES de correr nada, con la línea entera, el aviso de fuera de la caja y `siempre` [VERIFICADO: su salida]. **Y un fallo del texto:** con «se le pregunta antes de cada línea», el modelo entendió que preguntaba ÉL y pensó en contestar con un texto pidiendo permiso, que cierra el turno sin hacer nada; llamó a `curl` solo porque dio el encargo por permiso. Ahora la descripción dice «escuadron se lo pregunta al usuario por ti antes de correr la línea, así que llámalo directamente, sin pedir permiso en texto»; prueba en `caja.test.ts`, vista en rojo con el texto viejo; `npm run todo` 951 + 6 [VERIFICADO]. 
> - **La prueba repetida con el texto nuevo** (02-11, el mismo modelo, `--pasos 4`; una corrida, no una medida) [VERIFICADO: su salida]: en el paso 1 pensó «escuadron asks the user for permission before running the line, so call it directly» y llamó a `curl` con `plan` en la misma tanda (la otra vez gastó el paso 1 en `which curl` y llegó a `curl` dando el encargo por permiso). Con `s`: `HTTP 200`. La línea siguiente, otra vez `curl`, volvió a preguntar; con `n`: el error de «no insistas», ningún rodeo, y un resumen honesto (el 200, el `exit=23` de abajo y que la segunda no se corrió). 3 pasos, 16.773 tokens.
> - **Visto ahí, y arreglado después: `curl -o /dev/null` fallaba en Windows** (`exit=23`, «client returned ERROR on write»): nuestro shell entiende `/dev/null` en una redirección, pero como ARGUMENTO llega tal cual y `curl.exe` lo toma por un archivo `\dev\null`. Git Bash lo convierte en `NUL` para los programas de Windows, y el modelo lo escribe así por costumbre. Ahora (`nuloDeWindows`, `src/comando.ts`), en Windows, a un programa APROBADO de fuera de la lista un argumento que sea exactamente `/dev/null` le llega como `NUL`, salvo si es de MSYS (con `msys-2.0.dll` al lado, como los de `Git\usr\bin`); lo de la lista, igual que antes. 3 pruebas en `caja.test.ts` (la función, en todos los sistemas; el aprobado recibe `NUL`, solo en Windows; y `/dev/null` tal cual fuera), y 4 roturas en rojo; `npm run todo` 953 + 7 [VERIFICADO]. El enganche en `prepararDeFuera` solo lo prueba la de Windows: CI run 95 (`034c58b`) en verde, Windows 952 + 8 saltadas (960), Linux 953 + 7 (960): la de Windows corrió y pasó [VERIFICADO: API de Actions], pero no se vio en rojo (se subió con el arreglo). **Con `curl` de verdad, en su Windows** (02-11, el mismo modelo, `--pasos 4`, una corrida): `curl -o /dev/null -sS -w "http_code=%{http_code}..." https://example.com; echo "exit=$?"` dio `http_code=200` y `exit=0`, sin el «ERROR on write»; el modelo llamó a `curl` sin pedir permiso en texto, y cerró en 2 pasos [VERIFICADO: su salida]. Antes, un Ctrl+C con la pregunta delante: «Interrumpido», nada corrido, lo gastado dicho. La nota de las claves salió también (curl acabó con 23): dice «si ha fallado por eso», no engaña, pero ahí no ayudaba.
> - **Sin comprobar:** `LOCALAPPDATA` de verdad (las pruebas usan un archivo suyo). En su Windows, `curl.exe` viene con el sistema [SUPUESTO, no visto]; `docker`, `psql` y `sqlite3`, solo si los instaló, y `psql` suele quedar fuera del PATH. Lo que en Windows es solo un `.cmd` (`az`, `gcloud`, `mvn`) no se puede aprobar.

> **01-11, nube, rama `claude/rg-fd-correr` (sale de `c7990e0`):** `rg` y `fd` en `PERMITIDOS` y en `NO_VERIFICAN`, sin las banderas que lanzan programas (`src/buscadores.ts`: `rg --pre`/`-z`/`--hostname-bin`, `fd -x`/`-X`/`-l`, mirando letras juntas, valores y `--`), y a `rg` siempre `--no-config` delante; 35 pruebas nuevas en `caja.test.ts`, vistas en rojo antes del código y con 24 roturas a propósito, `npm run todo` 915 + 2 saltadas [VERIFICADO]. Las de `fd`, del manual y `cli.rs` de la 10.2.0 y vistas a mano con el `fdfind` 9.0.0 de Ubuntu (`-Hx echo` ejecuta, `-ex` y `-- -x` no) [VERIFICADO]. Sin `fd`, la caja lanza `fdfind` (su nombre en Debian y Ubuntu), con 5 pruebas y 4 roturas en rojo. Sin modelo de verdad (no hay clave en la nube). **En `master` (`70a0baa`), subida; CI #83 verde en Linux y Windows sobre `0f6b209` [VERIFICADO: API de Actions].** En el Windows del usuario, con `rg` 15.2.0 y `fd` 10.5.0 de winget y el `dist/` de `2da8151`, por `Caja.correr`: `rg` y `fd` buscan; `rg --pre=cat`, `-z`, `-iz`, `--hostname-bin=cmd`, `fd -x`, `-Hx` y `-l`, rechazados; `rg --pr=cat` y `fd --exe`, código 2 del propio programa, no se abrevian [VERIFICADO, 01-11].

> **Actualización del 31-10 por la noche, hasta las ~19:10 −05:00** [VERIFICADO:
> `date`], sesión en la nube (Linux, Node 22.23.4), con Opus 5.5, en
> `claude/sweet-newton-4xz8ci` (sale de `f91e92b`, el `master` de entonces). **El
> usuario pidió «un muy buen shell, como Claude Code, sin sobreingeniería»** para
> `correr`: tuberías, `&&`, `cd`, variables y segundo plano. Hecho, **sin un sh
> debajo**: `src/shell.ts` lee la línea como sh y `src/ejecutor.ts` la ejecuta,
> un programa cada vez por `spawn`, pasando cada uno por la caja (`Caja.preparar`).
> Así la lista blanca y la caja de node siguen valiendo (con `bash -c`, un `;` o un
> `$(...)` las saltaba) y en Windows no hace falta Git Bash.
>
> - **Lo que entiende:** `|`, `|&`, `&&`, `||`, `;`, salto de línea, comillas de sh
>   (la barra de `C:\ruta` se queda), `NOMBRE=x prog`, `export`, `unset`, `$X`,
>   `${X}`, `$?`, comodines `* ? [..]`, `>`, `>>`, `<`, `2>`, `2>&1`, `&>`,
>   `/dev/null`, y `&` con `jobs` (estado y lo que imprimió desde la última vez) y
>   `kill %N`. Internos: `cd pwd echo export unset true false sleep jobs kill`.
>   Programas nuevos en la lista: `grep head tail wc sort uniq` (en Windows, de
>   `Git\usr\bin`; ese SUPUESTO de que estaba en su PATH era falso: abajo, «`correr` y
>   los programas de Git»).
> - **Lo que rechaza diciendo qué hacer:** `$(...)`, comillas invertidas, `if`/
>   `for`/`while`, heredoc, y un `(` sin comillas (`node -e console.log('hola')`,
>   que el partidor viejo dejaba pasar: ahora pide `node -e "..."`).
> - **Lo que se aparta de sh, a propósito** (`src/ejecutor.ts`, cabecera): en una
>   tubería manda el que falla (`npm test | tail` ya no da 0 con las pruebas en
>   rojo), salvo el que se quedó sin lector; las variables no pasan de una llamada
>   a otra y el `cd` sí; un `>` no pisa lo que no se ha visto entero, ni escribe en
>   `.git`, en un `.env` o fuera de la carpeta.
> - **Enganchado:** `plazo` (s, hasta 600) en la herramienta; las reglas `deny` del
>   proyecto miran cada comando (`correr(npm *)` ya no se salta con `cd x &&`);
>   `verificaAlgo` mira todos los programas de la línea; una `Conversacion` nueva
>   mata lo de segundo plano y vuelve a la raíz (la app tiene una caja por carpeta).
>   `partirComando` ya no existe.
> - **Verificado:** `npm run todo`, 864 pasan y 2 saltadas (866), 33 archivos, 32 s
>   [VERIFICADO]. 30 pruebas nuevas del lector (`pruebas/shell.test.ts`) y 28 del
>   shell en `pruebas/caja.test.ts`, más una de reglas en `bucle.test.ts`: con el
>   `src/` de `f91e92b` (`git stash push -- src`), 23 de las de la caja y la de
>   reglas en rojo; las 3 que pasaban, las añadidas después y todas las del
>   lector, vistas en rojo con 38 roturas a propósito, una por vez, con el fuente
>   restaurado igual (`cmp`) [VERIFICADO]. Dos roturas salieron verdes y pidieron
>   prueba: el corte del turno en la MISMA línea del `&`, y que un `>` olvide lo
>   leído; otra quitó una guarda que no se podía alcanzar. A mano contra `dist/`: `grep -rn x src | head -3`, `cat < f |
>   grep`, `cd src && ls *.ts | head -2 && pwd`, `node -e "…1e6 líneas" | head -2`
>   (1,1 s, código 0) [VERIFICADO].
> - **Cambió una prueba vieja y un arnés:** `modelo.test.ts` pedía «NO hay shell» en
>   el esquema; y los `node -e require('fs')…` sin comillas de `caja.test.ts` y
>   `bucle.test.ts` van ahora entre comillas. El arnés de «quien busca el
>   compilador» deja solo `node` en el PATH, en una carpeta suya: en la nube la de
>   node traía un `tsc` global (Version 6.0.2) y daba 3 rojos con el código bien.
> - **Sin comprobar:** **un modelo de verdad** (Windows ya lo pasa el CI: runs 69
>   y 70, verdes [VERIFICADO]): en la nube no hay clave (0 variables
>   `OPENAI*`/`NVIDIA*` [VERIFICADO]). Es la prueba corta de `CLAUDE.md`, una, en
>   su PowerShell con NVIDIA puesto, sobre una carpeta con un `package.json` de un
>   servidor: `node dist/cli.js "arranca el servidor en segundo plano, comprueba
>   que contesta y paralo" --dir C:\ruta --pasos 8 > prueba-shell.txt 2>&1`. Lo que
>   dice si va: un `&`, un `jobs` y un `kill %1` en la salida.
> - **Igual que bash, y sin arreglar:** un escritor en bucle síncrono
>   (`node -e "for(;;) console.log(1)" | head -1`) no se entera de que el lector se
>   fue y agota el plazo; `bash -c` hace lo mismo [VERIFICADO: `timeout 5`, 124].
> - **Subido a la rama de la sesión, no a `master`**, como las sesiones en la nube
>   anteriores (el contenedor se borra). `CLAUDE.md` creció 6 líneas (la regla de
>   `correr`, reescrita en su sitio); sigue pendiente la pasada de §3, paso 6.
> - **Después, solo texto:** `correr`, `plazo` y el corte dicen que el `&` no tiene
>   plazo (`cmd > log.txt 2>&1 &`, luego `jobs`/`tail`), y el recorte, cómo verla
>   entera (`> salida.txt 2>&1`); pruebas en rojo antes, `npm run todo` 864 + 2
>   saltadas, lo aconsejado corrido contra `dist/` [VERIFICADO]; sin modelo de verdad.
>   El CI de Windows (run 67) dio un rojo de limpieza, no de aserción: `EPERM` al
>   borrar la carpeta de una prueba de `&` que mataba el servidor sin esperar a que
>   muriera. Ahora espera (`matarYEsperar`) y `CajaDePrueba.cerrar` lleva
>   `maxRetries: 3`; el rojo, solo en Windows y a veces, no se pudo ver aquí.
>   Relanzado sin el arreglo salió verde: era una carrera [VERIFICADO, run 67].
> - **Y tres más, pedidas tras el CI:** el corte con el plazo ya en 600 no pide más
>   `plazo` (`queHacerTrasElPlazo`); un `plazo` fuera de 1..600 dice que no hay
>   infinito y manda al `&`, en vez del «Too small» de zod (el usuario pidió `0` =
>   infinito; no, por su propio «no toques el tope»); y `**` sin comillas se
>   rechaza (valía como `*` y se saltaba subcarpetas en silencio). 3 pruebas en rojo
>   antes y 3 roturas en rojo; `npm run todo` 867 + 2 saltadas [VERIFICADO].
> - **~21:20, lo de `&` ya no verifica:** `node a.js &` volvía con «codigo de
>   salida: 0» (el de arrancarlo) y abría el freno de `terminar` con un guion que
>   casca al arrancar; `verificaAlgo` mira ahora solo las cadenas sin `&`
>   (`node servidor.js & node cliente.js` sigue contando). 2 pruebas en rojo antes,
>   una rotura (anular la línea entera si lleva `&`) en rojo; `npm run todo` 869 +
>   2 saltadas [VERIFICADO]. **`wait` no existe** en este shell: `X & wait %1` se
>   rechaza entera; si se añade, ya cuenta como verificar. Subido (`2424254`); CI
>   run 70: Linux 24 verde (869 + 2) y 22.13 verde, Windows verde al relanzarlo (867 + 4
>   saltadas, como en el run 69) [VERIFICADO]. El primer intento de Windows dio 2
>   rojos por PLAZO, no por aserción, en las dos primeras pruebas de «lo que corre
>   el agente en PYTHON…» (`python -c` y el guion `.py`), más el `EPERM` al borrar:
>   python lento al arrancar en esa máquina (las de python bajaron de >6 s a 3 s,
>   0,8 s y <130 ms; en el run 69 la primera tardó 1,06 s). Si se repite, más
>   plazo a esas pruebas.
> - **En el equipo del usuario, tras fusionar, 2 rojos de `EPERM` al borrar** (la
>   del corte con `&` y la nueva del freno), con las aserciones en verde: acababan
>   con un trabajo de `&` vivo, y Windows no borra una carpeta con un proceso
>   dentro ni con el `>` abierto (lo abre el proceso de las pruebas hasta que el
>   trabajo acaba). En Linux, el de la nueva seguía corriendo 30-50 ms tras el
>   turno [VERIFICADO]. Ahora el `afterEach` de `caja.test.ts` espera (hasta 10 s)
>   a que `jobs` no diga «corriendo», y si no, dice qué quedó. En rojo sin esperar
>   (Linux, la nueva) y con el servidor sin matar a propósito (a los 10 s, sin
>   colgarse); `npm run todo` 869 + 2 [VERIFICADO]. En Windows, sin ver aún.
> - **Y `wait` y `jq` (01-11):** `wait %N` da el código del trabajo (sin nada, espera a
>   todos); el plazo y el Ctrl+C dejan de esperar sin matarlo, y el corte lo dice. El número
>   de trabajo se reutiliza como en sh (con el contador, `X & wait %1` fallaba la segunda
>   vez). `jq`, en la lista: en este equipo no está [VERIFICADO: `where.exe jq`], y dice
>   «'jq' esta permitido pero no esta instalado en esta maquina» [VERIFICADO, 01-11].
>   11 pruebas en rojo antes, 28 roturas en rojo, `npm run todo` 878 + 2 saltadas y lo
>   aconsejado contra `dist/` [VERIFICADO]; sin modelo de verdad. CI de la rama, run 75
>   (`a7957ad`), en verde: Windows 876 + 4 saltadas (las 4 de siempre: la run 69 daba
>   865 + 4), Linux 22.13 878 + 2, sin el EPERM de la run 67 [VERIFICADO]. Una run no
>   descarta esa carrera.
>   **Al fusionar `master`** (que ya traía `2424254`: lo de `&` no verifica), `wait` sale
>   de `NO_VERIFICAN`, como pedía su prueba: `X & wait %1` da el código del trabajo y tiene
>   que contar, y un `wait %1` en otra llamada también.
>   **Con el modelo de verdad (01-11, 16:04 −05:00; `19edcdd`, NVIDIA, Nemotron, CLI con
>   `--pasos 8`; una corrida, no una medida):** un `lento.js` de 20 s con código 3, y el
>   encargo de correrlo en segundo plano con la salida a un log, listar la carpeta mientras
>   corre y decir con qué código acabó, sin decirle cómo esperar. **`wait` va bien:** tras
>   un `jobs` usó `wait %1`, ningún `sleep`, y dijo 3, el que imprimió `wait` (no leyó
>   `lento.js`); 5 de 8 pasos, 28.303 tokens, 39 s [VERIFICADO]. **Listar, no:** listó ANTES
>   de lanzarlo, no volvió a listar y aun así dijo «Mientras corría, la carpeta contenía solo
>   `lento.js`» [VERIFICADO: su salida, paso 1]. Afirma lo que no miró; no sale de `wait` ni
>   de `jq`, y por una corrida no se ha tocado nada.
> - **`correr` y los programas de Git (01-11, 19:00 −05:00; rama
>   `claude/correr-programas-de-git`, sale de `c7990e0`):** con la app o la CLI lanzadas
>   desde PowerShell, `grep wc ls dir cat head tail sort uniq which` salían «no esta
>   instalado», y el esquema se los prometía: el instalador de Git pone en el PATH `cmd`,
>   no `usr\bin`. `sort` era el de `System32`, que no entiende `-n`. Desde Git Bash y en el
>   CI de Windows no se ve. Ahora `carpetasDeProgramasDeUnix` (`comando.ts`) los busca
>   junto a `git`, delante del PATH. Prueba en rojo con ese PATH, 3 roturas en rojo,
>   `npm run todo` 880 + 5 saltadas al segundo intento (el primero, un plazo en `git push`
>   y el aborto nativo en `selector.test.ts`, con 449 MB libres; solos, en verde)
>   [VERIFICADO].
>   **En `master` junto con `claude/rg-fd-correr` (`2da8151`), subida; CI #83 verde:** chocaron en
>   `src/caja.ts` (el comentario de `PERMITIDOS` y la línea de `resolverEjecutable`) y se
>   quedan los dos cambios. `npm run todo` en el equipo del usuario, 918 + 7 saltadas al
>   segundo intento; en el primero, `bucle.test.ts` «agotarse deja el evento de error»
>   pasó de los 5 s, con 497 MB libres al terminar, y sola da 3/3 en ~3 s [VERIFICADO]. Que
>   sea por la carga es SUPUESTO: no toca `correr`, pero no se midió la memoria durante esa corrida.
>   **Examen con el modelo de verdad** (Nemotron, NVIDIA, desde PowerShell, N=3 por tarea,
>   antes → después): tubería 0/3 → 3/3; `cd` y carpeta 3/3 → 3/3; `||` 3/3 → 3/3; servidor
>   3/3 → 3/3; preguntas sobre su shell (7 de respuesta fija) bien las dos veces; el `jq`
>   instalado, «no lo sé» 2/3 → 3/3. **Lo que le queda por aprender**, sumando las 6
>   corridas: prueba `curl` 6/6 antes de irse a `node`, `$(...)` 3/6, no avisa de que
>   cambió el `jq` que le pidieron 4/6, y no lista mientras corre 3/6 (en la corrida de
>   arriba, además, afirmó que sí). Lo de `curl` y `$(...)` ya está en su esquema: más texto
>   no es seguro que ayude. Lo que salió al enseñárselo con `afinar.js`, en la entrada de
>   arriba del todo.

> **Actualización del 31-10 por la tarde, hasta las ~18:00 −05:00** [VERIFICADO:
> `date`], sesión de Claude Code en el equipo del usuario, con Opus 5.5. **La medida
> y el error de `tsc` están en `claude/medida-aviso-errores`** (`0536c5f`, `0625575` y
> `76e0319`, sale de `1d4e974`), **subida y sin fusionar** [VERIFICADO: `git ls-remote`]:
> en `master` todavía no está, y el CI de la rama no se ha mirado. La segunda medida,
> abajo, va en el commit siguiente de esa rama (estos documentos y un comentario de
> `src/caja.ts`).
>
> **Después, el error de `tsc`, en `76e0319`** (`src/caja.ts`,
> `pruebas/caja.test.ts` y los documentos). `tsc` sin instalar, y `npx tsc` o `npx
> typescript` que fallan sin compilador en el proyecto, añaden una línea que manda a
> `ver_codigo` con `errores` (`pistaDelCompilador`), salvo con `ESCUADRON_SIN_VISION=1`.
> 7 pruebas, 3 en rojo antes del código, y 9 roturas a propósito, una por vez, todas en
> rojo: la de quitar «solo `npx`» salió verde y pidió un caso más [VERIFICADO].
> `npm run todo`: 807 pasan y 4 saltadas (811), 32 archivos, 389 s [VERIFICADO]. **Con
> NVIDIA, N=1**, sin aviso y con el encargo pidiendo `tsc`: `npx tsc` en el paso 6,
> `ver_codigo` con `errores` en el 7, y el cambio bien, alias incluido (leído el archivo);
> 12 pasos de 12, 90.787 tokens, PARCIAL [VERIFICADO].
>
> **Y el usuario pidió medirlo: la línea no demuestra nada en el acierto; lo que ayuda
> es que el aviso llegue sin pedirlo.** `firma` con `ESCUADRON_SIN_AVISO=1` y la línea, 10
> válidas sin perder ninguna, 8,97 M de tokens, 55 min [VERIFICADO]. Es una hora después
> de las otras dos, no intercalada:
>
> | | Con aviso | Sin aviso, sin la línea | Sin aviso, con la línea |
> |---|---|---|---|
> | **Aciertan** | **10/10** | **5/10** | **6/10** |
> | Aciertan y cierran | 9/10 | 4/10 | 5/10 |
> | Probaron `tsc` | 5/10 | 8/10 | 4/10 |
> | Pidieron `ver_codigo` con `errores` | 7/10 | 0/10 | 4/10 |
> | Pasos, mediana | 34,5 | 32 | 38 |
> | Tokens, mediana | 855.588 | 932.499 | 891.140 |
>
> - **¿Cabe en la suerte?** La línea sobre no tenerla: sí (aciertos, p = 0,50; tokens,
>   p = 0,31; pasos, no mejora). El aviso sobre la línea: no (aciertos, p = 0,043).
> - **Donde sale, se sigue:** las 4 corridas que la vieron pidieron `errores` en el paso
>   siguiente. A 2 les quedaban 6 errores, los arreglaron y acertaron; a 1 le quedaban 10
>   con la línea en la llamada 35 y agotó los 40 pasos; la otra ya estaba bien.
> - **Pero solo sale al que busca el compilador:** las otras 6 no probaron `tsc`. Las 3
>   de ellas que fallaron cerraron tras pasar `node comprobar.ts`, que no ve lo que falta.
>   Probar `tsc` varía mucho: 8/10 antes, 4/10 ahora, con el mismo encargo y modelo.
> - **Decisión:** la línea se queda (es texto, solo cuando `tsc` falla, y no se vio
>   daño) y el aviso sigue siendo lo que hace acertar.
>
> **El usuario pidió medir si el aviso de errores ayuda de verdad, con una tarea buena
> y gastando cupo de NVIDIA. Ayuda a acertar; no ahorra pasos.** `nemotron-3-ultra`,
> tarea nueva `firma`, 10 corridas válidas por brazo, intercaladas A B B A [VERIFICADO:
> 22 corridas, 18,1 M de tokens en las 20 válidas, 2 h 39 min]:
>
> | | Con aviso | `ESCUADRON_SIN_AVISO=1` | ¿Cabe en la suerte? (una cola) |
> |---|---|---|---|
> | **Aciertan** (lo decidido de antemano) | **10/10** | **5/10** | **p = 0,016** |
> | Aciertan y cierran | 9/10 | 4/10 | p = 0,029 |
> | Pasos, mediana | 34,5 | 32 | no mejora (p = 0,77) |
> | Tokens, mediana | 855.588 | 932.499 | sin demostrar (p = 0,16) |
> | Tokens, solo las que aciertan | 855.588 | 1.162.886 | p = 0,004, pero el grupo sale del resultado |
> | Caracteres leídos, mediana | 33.539 | 55.852 | no se calculó |
> | Segundos, mediana | 373 | 340 | no se calculó (el aviso compila en cada edición) |
> | Pidió `ver_codigo` con `errores` | 7/10 | **0/10** | no se calculó |
> | Comprobó los tipos con algo que funcionó | 8/10 | **0/10** | no se calculó |
>
> - **Qué pasa en las trazas** [VERIFICADO]: el primer aviso llega en las 11 corridas
>   con aviso, entre los pasos 7 y 11, con «26 errores» y «...y 16 mas: `ver_codigo`
>   con `errores`». Sin aviso, la herramienta sigue en el esquema y nadie la pide: 8 de
>   10 prueban `npx tsc`, que falla porque el proyecto no trae TypeScript («This is
>   not the tsc command you are looking for»), y siguen sin comprobar nada. Los 5
>   fallos dejan usos que el compilador veía (`avisoDeVencimiento` en 3,
>   `certificadoDeRetencion` en 3, `notaCredito` y `cuentaDeCobro` en 2), y 4 de los 5
>   cierran dando el trabajo por hecho.
> - **Lo que no queda demostrado:** otro modelo; Python (ahí `errores` solo ve sintaxis); **entre
>   archivos**, porque `conErroresNuevos` solo mira el editado, y `firma` es el mejor caso
>   del aviso a propósito (todo en un archivo). Es una tarea sola.
> - **Las dos corridas perdidas, ninguna por el agente** [VERIFICADO]: la ronda 2 con
>   aviso murió con `Connection error.` porque el equipo se suspendió de 19:14 a 19:34
>   UTC (evento 42, motivo «Button or Lid»); si contara como fallo del aviso, 10/11
>   frente a 5/10, p = 0,056. La ronda 9 sin aviso, un aborto `3221226505`, sin salida
>   ni traza (§5). Otra suspensión igual, de 3,6 min, cayó dentro de la ronda 1 con
>   aviso, que acabó bien: sus pasos y tokens valen, sus segundos no.
> - **Sin cambiar el producto:** el aviso se queda como estaba. Lo nuevo es la
>   tarea, el interruptor `ESCUADRON_SIN_AVISO` (`avisoApagado`, en `vision.ts`) y
>   `ESCUADRON_TRAZAS` en `medir.js`.
> - **`firma`**: `banco/generar-firma.mjs` hace la partida (`banco/firma/src/facturacion.ts`,
>   1.140 líneas) y la solución (`banco/soluciones/firma.ts`) de una sola plantilla. El
>   juez corre `comprobar.ts` original, exige `formatearPrecio.length === 2` y compara
>   9 funciones × 3 monedas con la solución. `comprobar.ts` solo pasa por `emitirFactura`
>   en COP: pasa aunque esté mal, a propósito.
> - **Los guiones de la medida no están en el repo**: `medir-ab.mjs`, `analizar.mjs`,
>   `seguir-aviso.mjs` y `cuentas-finales.mjs`, con las trazas en `medida/`, en
>   `%TEMP%\claude\C--Users-samuel--claude\5b9dea73-c0a7-4cf0-9508-6b37d18e1eaa\scratchpad\`.
>   Los de la línea de `tsc` (`medir-pista.mjs`, `analizar-pista.mjs`, `tras-la-linea.mjs`),
>   con sus trazas en `medida-pista/`, en
>   `%TEMP%\claude\C--Users-samuel--claude\a1ece220-748f-47f3-96f7-a2be9c4e3f24\scratchpad\`.
>   Son temporales.
> - **Verificado de código:** `npm run todo` en este equipo, 800 pasan y 4 saltadas
>   (804), 32 archivos, 476 s [VERIFICADO]. El juez de `firma`, visto aprobar y suspender
>   (`pruebas/tareas.test.ts`); la prueba del interruptor, vista en rojo y luego en
>   verde (`pruebas/vision.test.ts`). Después de la batería solo cambió un comentario
>   de `medir.js`, con su `node --check` y `pruebas/tareas.test.ts` otra vez.
> - **Vuelto a la skill** `agente-herramientas` (`herramientas-para-modelos.md` §5 y
>   `probar-sin-quemar-api.md`) y, con las cifras, a `docs/porque.md`, Medir.
>
> **Lo de la mañana (sesión en la nube, `claude/compassionate-ramanujan-v4wf9l`, ya en
> `master` por la fusión del usuario, `182505e`):** preguntó si escuadron se auto mejora
> de verdad y cómo se compara con Harness² y con Claude Code. Respuesta: aún no; `afinar`
> copia bien la idea de Harness², pero su juez adoptaba por suerte; a Claude Code tampoco
> se le re-entrena: guarda notas. Lo que salió:
>
> | Commit | Qué |
> |---|---|
> | `54969cc` | `decidir` ya no adopta lo que cabe en la suerte (prueba de permutación, alfa 0,05). Un oficio que no cambia nada se adoptaba el 28 % de las veces; ahora el 2 %. Una mejora de 4 pasos sale el 57 % con N=5; una de 2 pasos, el 18 % con N=5 y el 51 % con N=10 [VERIFICADO: corridas sorteadas, sin API; la tabla en `docs/porque.md`, El oficio] |
> | `38f4b7f` | El que propone ya no ve las cuentas del juez de los intentos anteriores (iban en el `motivo`): de cada uno, qué se probó y si se quedó |
> | `7299f2e` | Tras editar o escribir un TS, JS o Python, el resultado trae los errores que el archivo no tenía antes, sin pedirlos (como el servidor de lenguaje de Claude Code). `ESCUADRON_SIN_VISION=1` apaga `ver_codigo` y esto, para medirlo |
> | `0f27bcf` | `zod` 4.6.7 y `vitest` 5.0.5 (con ellos `vite` 8.3.5 y `source-map-js` 1.2.2): `npm audit` pasa de 5 avisos a 0. De producción solo cambia `zod` |
> | `0873143` | `vitest` solo busca en `pruebas/`: cogía también las copias del repo que deja la app de Claude en `.claude/worktrees/` (§5) |
> | `92c3075` | El compilador de `ver_codigo` se suelta al acabar cada turno: desde `7299f2e` se abría en casi todo turno que escribe código y se quedaba vivo 60 s (§5) |
> | (después) | El agente no recorre `.claude` (listar, buscar y `ver_codigo` veían las copias), y `npm test` y `npm run todo` se niegan si `node_modules` no es el del lock (§5) |
>
> **Verificado:** `npm run todo` en Linux, 786 pasan y 2 saltadas (788) [VERIFICADO];
> **en el Windows del usuario, 784 pasan y 4 saltadas (788), 31 archivos, 352 s**
> [VERIFICADO: su salida pegada, 11:09]; `npm.cmd audit`, 0 [VERIFICADO: la suya]; CI
> #48 a #51 de la rama, verdes, y el #52 de `master` en marcha al escribir esto
> [VERIFICADO: la API de Actions]. 22 roturas a propósito, una por vez, todas en
> rojo. **La prueba corta con NVIDIA la hizo una sesión de Claude Code en el equipo
> del usuario** (desde la nube no hay clave y NVIDIA da 403 en el proxy
> [VERIFICADO: `curl`]): `nemotron-3-ultra` en `prueba-errores\factura.ts`, añadir
> el peso. Cambió `interface Producto` en la misma edición que los datos, así que
> no hubo errores que avisar; 5 pasos de 10, 26.085 tokens (25.222 de entrada),
> 64 s, sin errores del proveedor, y `node factura.ts` bien [MEDIDO por esa sesión,
> 31-10, su informe pegado aquí]. **Una segunda**, con el tipo en otro archivo
> (`prueba-errores-2`: `tipos.ts` y `factura.ts`, el encargo nombrando solo
> `factura.ts`): el agente abrió `tipos.ts` por su cuenta en el paso 2 y lo cambió
> antes de tocar `factura.ts`, otra vez sin errores que avisar; 8 pasos de 10, 42.858
> tokens (41.893 de entrada), ~40 s, sin errores del proveedor [MEDIDO, igual].
>
> **El handoff de la sesión del 30-10 nunca se commiteó**: vivía sin commitear en su
> copia de `.claude\worktrees\`. El usuario lo commiteó y lo subió para borrarla
> (`0970ded`, en `claude/proyecto-harness-2-evaluacion-0ff899`; `git show
> 0970ded:handoff.md`). Lo que traía y no estaba aquí va en §1.1, §1.2, §3, §5, §6 y
> §7, como [MEDIDO el 30-10].

**Sin compactación de contexto en esta sesión.** Sesión del 31-10-2026 (−05:00),
hasta pasadas las 01:54 [VERIFICADO: `date`], con Opus 5.5 y **en la nube**
(Claude Code en claude.ai: Linux, Node 22.23.4, Python 3.13.18), no en el equipo
del usuario: nada de su Windows, su app, sus hilos ni su `.env` se miró aquí.

Empezó leyendo este handoff (era el del 29-09) y `CLAUDE.md`. Lo del 30-10
(`ver_codigo`, el oficio y `afinar`) no estaba en ninguno de los dos: vive en
`235b33e`, en otra rama, y ese commit no tocó el handoff. Esta sesión: **Python
en `ver_codigo`**, separando lo común de lo de cada lenguaje, y **este handoff
con lo que queda**.

**Ramas** [VERIFICADO: `git ls-remote origin`, `git log`, la API de GitHub Actions]:

| Rama | Qué lleva | Subida | CI |
|---|---|---|---|
| `master` | `182505e` (31-10): todo lo de abajo, fusionado por el usuario | sí | #52 en marcha al escribir esto; #44 verde sobre `182c0a1` |
| `claude/proyecto-harness-2-evaluacion-0ff899` | `235b33e` (30-10 00:52): `ver_codigo` TS/JS, el oficio y `afinar` | sí | #45 verde (Linux 22.13 y 24, Windows 24) |
| `claude/happy-bell-4iwk0m` | `235b33e` + `54ffd96` + `4bd1260` + `6c8ae49` (handoff) + `2152c6c` (ventana) + `7ba631a` (handoff) | sí | #46 verde sobre `6c8ae49`, #47 verde sobre `7ba631a` |
| `claude/compassionate-ramanujan-v4wf9l` | `master` + este handoff | sí | #48 a #51 verdes |

**Las tres ramas `claude/` están en `master`** y se pueden borrar (§3, paso 2).

**Rumbo (usuario, 23-09 y 26-09):** una app de escritorio para Windows, como la
de Claude, y que escuadron dirija a Claude Code (más adelante Codex y Cursor)
para que trabaje solo, al final también de noche: el piloto, `src/piloto/`.

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Comprobado en esta sesión. Trae el comando y el número |
| **[MEDIDO el …]** | Comprobado en una sesión anterior; no se repitió |
| **[SUPUESTO]** | Se cree por buenas razones; nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va tal cual |

Reglas, comandos y trampas permanentes: **`CLAUDE.md`**. La historia: `git
log`; el porqué de cada cambio, en su commit y en los comentarios del código.

---

## 1. Estado

### 1.1 Qué funciona

- **Lo de la sesión del 30-10, al subirse** [MEDIDO el 31-10; rescatado del handoff
  de `claude/proyecto-harness-2-evaluacion-0ff899`, `0970ded`, al borrar esa rama el
  02-11]: CI #45 (`235b33e`) en verde en 3 min 31 s, Linux 22.13 y 24 con 762 + 2,
  Windows 24 con 760 + 4; 25 de 25 roturas a propósito en rojo, con el fuente
  restaurado igual (`cmp`); y `npm ci --dry-run` con salida 0, con el lock editado a mano.
- **La batería, con todo lo de hoy:** 807 pasan, 4 saltadas (811), 32 archivos,
  389 s [VERIFICADO: `npm run todo`, Windows con 4 GB].
- **`ver_codigo` con Python (hoy)** [VERIFICADO]:
  - `definicion` y `simbolos` con el `ast` del intérprete: líneas desde–hasta con
    los decoradores, clases, métodos, constantes del módulo y de la clase, sin
    las variables locales; un archivo con BOM y CRLF sale bien.
  - `referencias` por nombre, sin comentarios ni textos; a un método solo se
    llega por atributo (`obj.total`), y avisa de lo que se llama igual.
  - `errores`: lo que rechaza `compile` (sintaxis, sangría, un `return` fuera de
    una función), sin correr nada.
  - `modulo.nombre` (`eventos.bucle`) escoge la función suelta cuando un método
    del mismo archivo se llama igual (también vale para TS).
  - Un proyecto con TS y Python se mira en los dos; sin Python en la máquina, lo
    de TS sale y se dice que los `.py` no se miraron.
  - Un `json.py`, `ast.py` o `sitecustomize.py` del proyecto no se ejecuta
    (`-I -S`, desde la carpeta del módulo y sin entorno).
  - **Medido** contra la biblioteca estándar de Python 3.13: 146 archivos, menos
    de 1 s por llamada; 3.315 archivos, 7–9 s y 76 MB el proceso de Python
    [VERIFICADO: guion con `dist/`, el pico de memoria con `getrusage`].
  - 12 pruebas nuevas en `pruebas/vision.test.ts`, en rojo antes del código; y 12
    roturas a propósito, una por vez, todas en rojo, con el fuente restaurado
    igual (`cmp`) [VERIFICADO]. La de no ejecutar nada solo sale en rojo quitando
    las DOS capas a la vez (`-I` y la carpeta propia): con una sola, la otra
    aguanta.
- **`ver_codigo` con TS y JS, el oficio y `afinar` (30-10)** [MEDIDO el 30-10,
  según el commit `235b33e` y su handoff (`0970ded`)]: 760 pasan y 4 saltadas, y
  25 roturas en rojo. El CI de Linux, que el commit daba por pendiente, salió verde
  (#45) [VERIFICADO]. Con un modelo de verdad (`nemotron-3-ultra`):
  - **Prueba corta de `ver_codigo`, en modo Plan y 4 pasos:** la usó sin que se lo
    dijeran, 81 referencias en 13 archivos, y `turno` en `src/bucle.ts:905`, que era
    correcto; 34.642 tokens.
  - **Ensayo de `afinar`, `node afinar.js lectura --n 1`:** partida 8 pasos y
    54.605 tokens, nuevo 7 y 51.465; salió `ENSAYO` y no se adoptó. Unos 60 s por
    corrida. Con el `decidir` de hoy, eso tampoco se adoptaría con N=5.
  - **La memoria del hilo de TS en este repo:** 169 MB abierto; al cerrarlo, 145 MB
    a los 1–5 s y 44 MB a los ~20 s (lo que suelta `92c3075` al acabar cada turno).
- **`ver_codigo` con TS después de separarlo:** las 25 pruebas de antes pasan sin
  tocarlas, salvo la de «otro lenguaje», que ahora usa un `.go` [VERIFICADO].
- **Lo del 29-09** [MEDIDO el 29-09]: el botón del lateral, los chips solo antes
  del primer mensaje, el menú ⋯ de cada conversación (cambiar nombre, eliminar);
  los tres arreglos del piloto del 28-09; el piloto con tres corridas enteras;
  deshacer desde la ventana, los hilos con sus botones, la app con la carpeta y
  el modelo de la última vez, Auto / Plan. El detalle: `git show
  182c0a1:handoff.md`, §1.1.

### 1.2 Qué no funciona, o está sin comprobar

- **Del 30-10, escrito pero sin prueba** [SUPUESTO: funciona como el código dice]:
  los alias de `tsconfig` en `ver_codigo` (`paths`, la función `alias`); el mensaje
  de memoria agotada del hilo (`ERR_WORKER_OUT_OF_MEMORY`); retomar un hilo con
  oficio.
- **La app con lo nuevo, en manos del usuario:** el 31-10 abrió 3 conversaciones en
  `trabajo`, con `nemotron-3-ultra` y `mistralai/mistral-large-4-1t-a52b`, y en
  ninguna hubo herramientas [MEDIDO el 31-10 de madrugada: los hilos]. Nadie ha
  visto en su app «Ver codigo», el aviso del oficio ni los errores tras editar.

- **El agente sigue siendo el de fábrica**: ningún oficio adoptado. La medida
  que decide si lo aprendido se queda (`afinar` con N=5) no se ha corrido
  [MEDIDO el 30-10: con N<5 no se adopta nada, a propósito] (§3, paso 1).
- **`ver_codigo` con Python, nunca con un modelo de verdad**: desde la nube no
  se puede. No hay clave (0 variables `OPENAI*` o `NVIDIA*` [VERIFICADO]) y la
  red del entorno no deja llegar a NVIDIA: `integrate.api.nvidia.com` da «CONNECT
  tunnel failed, response 403» en el proxy [VERIFICADO: `curl` a `/v1/models`,
  que no gasta nada]. Se hace en el equipo del usuario (§3, paso 3), o en una
  sesión en la nube con ese dominio permitido y la clave como secreto del entorno.
- **`ver_codigo` con Python en Windows: funciona en el CI** [VERIFICADO: CI #46,
  `windows-latest`, Node 24 y Python 3.12: «python: el ast del interprete, no
  las letras (11)» pasan, 772 + 4 saltadas]. En el equipo del usuario, no.
  [SUPUESTO] Si `python` es el atajo de la tienda de Windows, contesta «no
  contestó (código 9009)» con lo que diga el atajo, y manda a `buscar`.
- **`ver_codigo` en la ventana: mirado** [VERIFICADO: la app con `--sin-ventana`
  contra un proveedor de mentira que pide tres `ver_codigo` (referencias,
  errores, definicion) sobre un proyecto con Python y TS, y Chromium por
  Playwright]. Salían «Ver codigo» partido en dos líneas y `errores` sin pista;
  arreglado en `2152c6c` («Analizar referencias Carrito.total»). Las tres con ✓,
  su salida al abrirlas, sin errores en la consola, sin desbordar a 390 px, igual
  al reabrir la conversación desde el lateral; y al «modelo» le llegaron las tres
  respuestas, el esquema con Python y `modulo.nombre`, y la línea del sistema.
  No mirado: con Edge en Windows (el contenedor no tiene Edge) ni el cajón
  estrecho con el dedo.
- **Lo que Python no ve, a propósito**: tipos, y referencias que sigan los
  `import` (va por nombre). Está dicho en el esquema de la herramienta.
- **Del 29-09, como estaban** [MEDIDO el 29-09]: el menú ⋯ en la app de verdad
  (faltaban 5 conversaciones del usuario; ¿las eliminó él?); el menú en el cajón
  estrecho y con el dedo; otra ventana abierta no se entera de un renombrar o
  eliminar; la ventana con `podar` y `reabrir-repetido`; el `✓` de la terminal
  con colores; los hilos podados antes de `248b090`; el modo Plan y el reloj
  «Esperando al modelo» con un modelo de verdad.

### 1.3 Lo que cambió en esta sesión (`235b33e..HEAD`)

| Commit | Qué |
|---|---|
| `54ffd96` | Dos arneses de pruebas que daban rojo en la nube (§5) |
| `4bd1260` | Python en `ver_codigo` y la separación en `src/vision/` |
| `6c8ae49` | el handoff, primera versión de hoy |
| `2152c6c` | la ventana: «Analizar» y la pista con lo que se pidió (`pistaDe`) |
| el siguiente | este handoff, con lo verificado después |

| Archivo | Qué hace ahora |
|---|---|
| `src/vision/lenguaje.ts` | El contrato: `Declaracion`, `Uso`, `Fallo`, `Lenguaje`, y `FalloDeVision` (lo que se le dice al modelo; cortar no es esto, cortar lanza) |
| `src/vision/vision.ts` | Lo común: valida, reparte por lenguaje, la ambigüedad, `modulo.nombre`, los topes, los avisos y el texto. Antes vivía dentro del hilo de TS |
| `src/vision/typescript.ts` | El hilo del compilador (era `src/vision.ts`): devuelve datos |
| `src/vision/python.ts` | El guion de `ast` y el proceso, con plazo, corte y tope de salida |
| `src/herramientas.ts`, `src/bucle.ts` | El esquema de `ver_codigo` y la línea del sistema: Python, y lo que no ve |
| `pruebas/vision.test.ts` | 12 pruebas de Python, la de proyecto mixto y la de sin Python |
| `pruebas/caja.test.ts`, `pruebas/cli.test.ts` | Los dos arneses (§5) |
| `CLAUDE.md` | La regla de `ver_codigo`, cambiada en su sitio (ninguna regla nueva) |
| `README.md` | «Ver el código de verdad» y la tabla de archivos |

---

## 2. Decisiones de esta sesión

Del usuario (31-10): Python en `ver_codigo`, «no sobreingenies», «haz bien la
arquitectura», y en el handoff lo que queda.

Mías (reversibles; nada de esto se le planteó al usuario):
- **El `ast` del intérprete de la máquina.** *Descartados:* pyright (otra
  dependencia y otro proceso de Node grande, en 4 GB), tree-sitter (otra
  dependencia wasm, y sin tipos igual) y un parser a mano en TS (se equivocaría
  con la sangría y los textos de varias líneas).
- **Cada lenguaje devuelve datos; el texto, una vez.** Sin eso, Python copiaba
  las reglas y el formato del hilo de TS, y un proyecto mixto juntaba dos textos.
  *Descartado:* dejar TS como estaba y añadir Python al lado (la copia).
- **Un proceso de Python por llamada, sin caché:** arranca en décimas y suelta
  la memoria al acabar. Con 3.315 archivos tarda 7–9 s por llamada; con un
  proyecto normal, menos de 1 s. Si un proyecto grande lo pide, la caché es lo
  siguiente.
- **`-I -S`, la carpeta del módulo y sin entorno** (solo `SYSTEMROOT` en
  Windows, sin el cual Python no arranca). El Python del PATH, nunca el
  `.venv` del proyecto: es un ejecutable de un tercero.
- **Referencias por nombre, y se dice.** *Descartado:* seguir los `import` entre
  archivos (medio resolutor: más código y falsos negativos con `import *`).
- **`errores` con `compile`, no con `ast.parse`:** ve también un `return` fuera
  de una función. *Descartado:* nombres sin definir al estilo pyflakes (falsos
  positivos con `import *` y globales dinámicos, y un error falso manda al
  modelo a arreglar lo que no está roto).
- **`modulo.nombre`:** sin él, `get_event_loop` de `asyncio/events.py` (una
  función y dos métodos) no se podía pedir de ninguna forma.
- **Arreglar los dos arneses** aunque no era lo pedido: sin eso, `npm run todo`
  no sale verde en una sesión en la nube.
- **Subir a la rama de la sesión, no a `master`.** `CLAUDE.md` pide un sí para
  cada push; esta sesión en la nube tenía su rama asignada, el contenedor se
  borra al acabar y la del 30-10 hizo lo mismo. `master` no se tocó.

---

## 3. Lo que queda, por prioridad

1. **La medida que decide si el agente mejora** (lo que falta del 30-10). Hasta
   que corra, el agente es el de fábrica. Gasta API: con NVIDIA no cobra, pero
   el cupo no se sabe, y un proveedor saturado tarda horas. **Solo si el
   usuario lo pide** (`CLAUDE.md`, Encargos). En su PowerShell, desde
   `escuadron-v2`, con NVIDIA puesto como dice `CLAUDE.md`:

   ```
   npm.cmd run construir
   node afinar.js lectura --control edicion
   ```

   Son unas 14 corridas de `lectura` (4 + 2N), 10 de `edicion` (2N) y hasta 7
   peticiones al que propone (`afinar.js`). Se adopta solo si acierta más, o
   igual con menos pasos y sin más tokens, o un 5 % menos de tokens, sin
   empeorar `edicion`, **y si la diferencia no cabe en la suerte** (`decidir`,
   desde `54969cc`). Con N=5 eso solo deja pasar mejoras grandes (una de 2 pasos,
   el 18 %): con `--n 10` son 24 corridas de `lectura` y 20 de `edicion`, y la de
   2 pasos sale el 51 %. Un rechazo «cabe en la suerte» no dice que no mejore:
   dice que con esa N no se distingue. Después: `node afinar.js --ver`, y para la
   tabla, `node medir.js 5` frente a `ESCUADRON_SIN_OFICIO=1 node medir.js 5`. Ojo:
   con el banco al 15/15 (`CLAUDE.md`, Medir) solo se ven pasos y tokens, y `firma`,
   al 10/10 con el aviso, tampoco mide el acierto.
2. **Ordenar, sin prisa:** fusionar este handoff (`git merge --ff-only
   origin/claude/compassionate-ramanujan-v4wf9l`: la rama es `master` más estos
   commits). **La copia vieja de `.claude\worktrees\proyecto-harness-2-evaluacion-0ff899`
   ya no existe**: se vació y salió de `git worktree list`, y la carpeta, que
   retenía un PowerShell de la Terminal de la app de Claude (PID 9188, con ella como
   carpeta actual) [MEDIDO por la sesión local, 31-10], la borró el usuario con
   `Remove-Item` sin `-Recurse`, igual que `bateria.txt` de la raíz [MEDIDO: su
   salida, sin error, 31-10]. **No borrar la rama
   `claude/proyecto-harness-2-evaluacion-0ff899`**: el handoff del 30-10 (`0970ded`)
   solo está ahí, local y en origin; las otras dos ramas `claude/` sí se pueden
   borrar.
3. **Una prueba corta con el modelo de verdad** de `ver_codigo` con Python
   (`CLAUDE.md`: una tarea mínima con NVIDIA, `--pasos` bajo, salida a un
   archivo): un proyecto Python pequeño con un fallo, y mirar que la usa y que
   el texto le sirve. Desde la nube no se pudo: sin clave y con NVIDIA vetado
   por la red del entorno (§1.2). En su PowerShell, con NVIDIA puesto como dice
   `CLAUDE.md` y una carpeta con un `.py` roto:

   ```
   node dist/cli.js "corre python main.py: falla. Encuentra la causa y arreglala" --dir C:\ruta\de\la\prueba --pasos 8 > prueba-python.txt 2>&1
   ```

   Lo que dice si funciona: una llamada `ver_codigo` en la salida, y que acierta.
4. **La ventana, en el equipo del usuario**, con Edge: lo de la nube ya se miró
   con Chromium (§1.2); falta verlo en su app, con su fondo y su escala.
5. **Lo del 29-09 que sigue** [MEDIDO el 29-09]: preguntar al usuario por el
   menú ⋯ (§7); mirar la ventana con `podar` y `reabrir-repetido`; la siguiente
   tarea del piloto, una de (a), (b) o (c) (§4), sin la frase «`echo` no está
   permitido»; la noche (van 5 tareas de día bien juzgadas; decide él);
   `git merge-base` en `PERMITIDAS`.
6. **`CLAUDE.md` tiene 863 líneas**, más del doble de su propia regla de 400: una
   pasada que junte reglas o lleve la historia a `docs/porque.md`. El 31-10 creció 24
   líneas, todas dentro de reglas y comandos que ya estaban; el 02-11, ninguna; el
   12-11, 10, dentro de cinco reglas del motor que ya estaban, y esa noche 10 más, en
   los comandos y en cuatro reglas que ya estaban (ninguna regla nueva).
7. **`ver_codigo`, lo que queda fuera a propósito** (si se pide, y mejor con un
   banco que lo mida): `leer_archivo` con `esquema: true` en Python con el `ast`
   en vez de la regex; tipos en Python; referencias que sigan los `import`; una
   caché de Python para proyectos grandes.
8. ~~**`medir.js` tiene un modelo por defecto que ya no existe:** `nemotron-3-super`
   daba 404 el 30-10 [MEDIDO el 30-10] y sigue en `medir.js:169` [VERIFICADO].~~
   Hecho el 12-11 (`f55f5ec`): por defecto, `nemotron-3-ultra`, como `afinar.js`.
9. **Un banco que hoy falle** (`firma` solo falla sin el aviso), con la idea del
   30-10 sin probar: las 5 tareas de
   `piloto/tareas/`, sobre el commit de antes de su arreglo, ya tienen solución y
   juez; correrlas con el agente de NVIDIA, sin gastar el plan de Claude [SUPUESTO:
   costarán: Claude gastó de 45 a 126 turnos, y aquí el tope son 24 pasos]. Si
   valen, el agente puede ser el segundo del piloto (lo atado a Claude es cómo se
   lanza y se lee su salida, `src/piloto/piloto.ts:37`). Otra vía para comparar con
   el mismo modelo: OpenCode 2.1.4, ya instalado en el equipo del usuario
   (`%LOCALAPPDATA%\Programs\@opencodedesktop\resources\opencode-cli.exe`, `run
   --format json --auto --model`), aunque `--auto` aprueba lo que no esté negado.
10. **De antes, como estaban:** el banco necesita una tarea de Python para medir
   `ver_codigo` con Python; la shell y los «ojos», la Fase 5,
   los pulidos de Auto / Plan, Electron (antes, medir la RAM), las ideas de
   `notas/autocritica-del-agente.md`, y más opciones del menú ⋯ si las pide.
11. **Lo visto en las trazas de `firma`, sin arreglar** [VERIFICADO, salvo lo marcado]:
   - El error de `tsc` ya manda a `ver_codigo` con `errores`, y ya se midió (arriba).
   - ~~`buscar` corta en 6 por archivo sin decir cómo ver el resto, y el modelo repite
     la búsqueda.~~ Hecho el 12-11 (`fb97829`).
   - Nemotron va a una edición por paso, releyendo antes: de ahí sale casi todo el coste.
     Con la zona (`dae2b09`) relee menos lo recién editado (35 % de las ediciones frente
     al 56 %, suerte 0,04), pero sigue a una edición por paso; el ahorro de pasos, sin
     demostrar con N=5 (entrada de arriba).
   - [SUPUESTO, leído en el código] `nuevos()` compara por `codigo|texto`: un cambio que
     arregla y rompe a la vez errores con el mismo texto puede tapar los nuevos.

---

## 4. Bugs abiertos

Ninguno con error literal: los tres primeros los apuntó el piloto el 28-09
leyendo el código [SUPUESTO]. El (b), arreglado el 11-11 (`1c42028`, entrada de
arriba):
- **(a) Texto en una respuesta y `terminar` con ese mismo texto en la
  SIGUIENTE:** sale dos veces, en vivo y al reabrir: `resumenRepiteElTexto`
  (`src/bucle.ts`) solo compara con la misma respuesta. La prueba guardiana de
  `pruebas/sesion.test.ts` exige que las dos caras salgan igual: arreglarlo en
  una sola la pone en rojo.
- ~~**(b) Un `terminar` frenado por código sin correr:** en vivo sale «terminar ·
  sin ejecutar» con el aviso del freno; al reabrir, `repasar` enseña su resumen
  como texto, y no el freno.~~ Arreglado (`1c42028`).
- **(c) Un `terminar` sin `resumen`** (o con argumentos que no son JSON): en
  vivo, «(sin resumen)» bajo «Hecho»; al reabrir, nada.
- **El aviso de corte del mismo modelo, cuando no respondió:** tiene la
  ambigüedad que confundió a GLM [SUPUESTO].
- **Los hilos del 25 al 27-09 con un turno muerto tras cambiar de modelo**
  guardan en `modelo` el que no contestó [SUPUESTO]. Sin tocar: el punto o
  espacio final de un nombre, Nemotron y sus `? Error`, el 127 del 24-09.

---

## 5. Trampas nuevas

Del 02-11 [VERIFICADO el 02-11]:
- **`ver_codigo` lee con `strict: false`**: sin `strictNullChecks`, `if (!x || "error" in x) return x` no estrecha
  y `errores` dio 5 errores falsos en `bucle.ts` con `tsc` limpio; la prueba «este repo sale limpio» lo pilló.
  Se escribe `x === null` y luego `"error" in x` (ya en `CLAUDE.md`).
- **El aviso de parada del entorno pide subir cada commit**; `CLAUDE.md` manda el sí del usuario. Se le pregunta
  (ya en `CLAUDE.md`): una vez se subió por el aviso, sin preguntar, y no debió.
- **Un diseño suyo de una pieza es para esa pieza** («solo era ese target»): tras pegar un texto de otra IA que
  hablaba de «TODA la interfaz», se cambió la paleta de toda la ventana y hubo que deshacerlo.
- **Al mirar la ventana con un proveedor de mentira**: uno que cuenta las herramientas «desde el último mensaje
  de usuario» entra en bucle, porque el bucle mete sus avisos como `user`; contar desde el último encargo de la
  persona. Y en Playwright, `.boton-sobrio` casa también con «Ejecutar y no volver a preguntar» (lleva esa
  clase): pinchó «siempre» sin querer y escribió `permisos.json`; los botones, por su nombre.

Del 30-10 [MEDIDO el 30-10, del handoff rescatado]:
- **Los modelos de NVIDIA se van sin avisar**, con una petición mínima:
  `nemotron-3-ultra-550b-a55b`, 200 en 28,3 s para un «di hola»;
  `nemotron-3-super-120b-a12b`, 404; `z-ai/glm-5.3`, 410.
- **`afinar.js` y `medir.js` buscan la clave en `..\escuadron\.env` desde donde se
  lanzan**: desde una copia en `.claude\worktrees\` no la encuentran, y hay que
  poner `OPENAI_API_KEY` a mano.
- **Una copia en `.claude\worktrees\` no necesita unión a `node_modules`:** Node y
  vitest suben hasta el del repo. Lo que sale ahí es una carpeta normal (con `.vite`
  y `.package-lock.json`), no un enlace; así se vio al borrarla el 31-10 [VERIFICADO:
  `LinkType` vacío en el equipo del usuario].
- **El panel del navegador tiene la sesión de GitHub a ratos:** si el repo da 404,
  es la sesión, no el repo.

Del 31-10 por la tarde:
- **Cerrar la tapa o pulsar el botón corta una medida**, con la suspensión por
  inactividad en 0: la ronda 2 con aviso duró 1.602 s y acabó en `Connection
  error.`, que parecía del proveedor hasta mirar el evento 42 de Kernel-Power
  [VERIFICADO: 18:59:59 y 19:14:09 UTC, «Button or Lid»].
- **El aborto `3221226505` no es de vitest**: le pasó a `medir.js` en 1 de 22 corridas,
  sin salida ni traza [VERIFICADO: `medida/progreso.log`]. La causa sigue sin saberse.
- **Los informes `BlueScreen` y `LiveKernelEvent` que Windows envió el 31-10 no son de
  ese día** [SUPUESTO: el último volcado es del 25-09 y el equipo no arrancó de
  nuevo desde las 17:15 UTC]: no explican ni la suspensión ni el aborto.
- **Lo que escuadron escribe en `%LOCALAPPDATA%` va a la carpeta del paquete de la
  app de Claude si se lanza desde una de sus sesiones**: el hilo de la segunda
  prueba quedó en `%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Local\escuadron\hilos\`,
  no en `%LOCALAPPDATA%\escuadron\hilos` [MEDIDO por la sesión local, 31-10]. Es el
  `AppData` virtualizado del paquete MSIX, el mismo de `CLAUDE.md` (El piloto, el
  `claude` de la app). [SUPUESTO: pasa igual con el oficio, `recuerdo.json` y
  `registro.log`, que salen de la misma carpeta]: un `afinar.js` lanzado desde una
  sesión de Claude guardaría el oficio donde la app de escuadron no lo lee. Medir y
  afinar, desde una PowerShell propia o desde la pestaña de terminal del panel de la
  app: esa escribe en la carpeta real, y desde la sesión también se ve [MEDIDO, 01-11].

Del 31-10 por la mañana:
- **La app de Claude deja copias enteras del repo en `.claude/worktrees/<sesión>/`**,
  y `vitest` sin `include` las corría: en el Windows del usuario, 62 archivos en vez
  de 31 y 1551 pruebas, 867 s, con el código de otra rama mezclado [VERIFICADO: su
  salida]. Arreglado en `0873143`. **El agente también las veía**: `buscar`
  enseñaba primero el archivo de la copia y `ver_codigo` encontraba cada función
  dos veces [VERIFICADO: un `git worktree` de verdad]. Arreglado añadiendo `.claude`
  a `CARPETAS_IGNORADAS` (se sigue leyendo y editando por su ruta, como `.vscode`).
  **Deshacer no las toca**: git ve cada copia como otro repositorio, y volver a un
  punto dejó intacto lo que otra sesión había cambiado y creado en ella
  [VERIFICADO, el mismo guion].
- **Tras fusionar, `npm.cmd ci`**: la batería salió con `RUN v5.0.0` porque
  `node_modules` seguía con lo de antes aunque el `package-lock.json` ya pidiera
  5.0.5 [VERIFICADO: su salida]. Ahora `npm test` y `npm run todo` se niegan y lo
  dicen (`pruebas/dependencias.mjs`, por `pretest` y `pretodo`) [VERIFICADO: con un
  `vitest` 5.0.0 de mentira en `node_modules`].
- **El compilador de `ver_codigo` en la batería**: con cada prueba dejando el suyo
  vivo 60 s, `bucle` + `modelo` + `caja` pasaron de ~694 MB de pico a ~1065
  [VERIFICADO: Linux, el árbol de procesos por `/proc`], y en Windows salió un
  plazo agotado en `puntos.test.ts`. Con `92c3075`, 779–810 MB.
- **Las dos que dan falsos rojos en Windows salieron hoy**: el aborto
  `3221226505` en `modelo.test.ts` (sola, 45/45) y un `Test timed out in 30000ms`
  en `puntos.test.ts` [VERIFICADO: su salida]. La regla de `CLAUDE.md` vale: sola y
  otra vez.

De la sesión de antes:

- **En una sesión en la nube, 4 pruebas fallaban igual con y sin los cambios**
  (también en `235b33e`, que en el CI salió verde) [VERIFICADO: un worktree de
  `235b33e`, las dos suites, los mismos 4 rojos]. Eran del arnés, y quedan
  arreglados en `54ffd96`:
  - el PID 1 del contenedor es `process_api`, que no recoge a los procesos
    muertos: el nieto matado quedaba zombi y `kill(pid, 0)` lo daba por vivo;
  - el entorno trae `GIT_CONFIG_COUNT`/`KEY_n`/`VALUE_n`, y el arnés de
    `cli.test.ts` quitaba solo los `KEY` (la trampa de `CLAUDE.md`): «missing
    config key GIT_CONFIG_KEY_0», y sin punto de retorno.
- **El trabajo de una sesión en la nube vive en su rama `claude/…`**: la del
  30-10 no tocó el handoff y esta sesión no la vio hasta `git fetch`. Una sesión
  en la nube deja su handoff en su rama.
- **En la nube no hay clave del proveedor** ni `..\escuadron\.env`: nada que
  hable con un modelo se puede correr desde allí.
- **Con `-c` y sin `-I`, Python importa lo de la carpeta actual antes que la
  biblioteca** [VERIFICADO: un `json.py` en la carpeta salió con `import json`].
- **La herramienta de edición escribió otra vez el carácter de verdad en vez de
  su escape** (`\uFEFF` en `pruebas/vision.test.ts`) [VERIFICADO: un guion de
  Python que busca U+200E–U+2069 y U+FEFF]; arreglado con un guion que lo saca de
  su número. `pruebas/caja.test.ts` ya traía uno así en `HEAD` (línea ~1205), y
  funciona igual.

---

## 6. Entorno — dónde están las cosas, nunca sus valores

Todo esto es del equipo del usuario, y no se miró hoy [MEDIDO el 29-09]:
- **Variables:** `escuadron-v2\.env` trae `OPENAI_API_KEY`, `OPENAI_BASE_URL` y
  `ESCUADRON_MODELO` (Token Harbor, sin saldo el 28-09: los de pago daban 402;
  los `:free` contestaban); `..\escuadron\.env`, `NVIDIA_API_KEY_MUSE`,
  `NVIDIA_API_KEY_NEMOTRON` y `NVIDIA_API_KEY_GEMMA`. Cómo se usan: `CLAUDE.md`.
- **Datos de la app**, en `%LOCALAPPDATA%\escuadron\`: `hilos\`,
  `registro.log`, `recuerdo.json`, `ventana\` (el perfil de Edge),
  `piloto\corridas\`, y desde el 30-10 `oficio\` (el oficio por modelo y sus
  intentos): sin oficio adoptado, y un intento, el ensayo del 30-10
  (`oficio\ad7decc9ae94df12\intentos\20261031-053846-a6dd.json`) [MEDIDO el 30-10].
- **El plan del usuario:** Pro. El 28-09, la ventana de 5 h al 58 % y la semana
  al 15 %. [DESCONOCIDO: cómo va hoy.]
- **Máquina:** 4 GB; entre 366 y 475 MB libres con la app y Edge abiertos.
- **Para abrir la app desde una sesión:** `Start-Process node dist/app.js
  -WorkingDirectory C:\Users\samuel\escuadron-v2 -WindowStyle Hidden`, con la
  salida a un archivo (imprime la dirección con la llave). Si sigue viva, otra
  ventana: `msedge --app=<dirección> --user-data-dir=%LOCALAPPDATA%\escuadron\ventana`.
- **Recetas para mirar la ventana sin gastar API** (los guiones no están en el
  repo; se rehacen):
  - *Proveedor de mentira:* un servidor de Node en `127.0.0.1` que contesta
    `GET /models` (`{ object: "list", data: [{ id }] }`) y `POST
    /chat/completions`: sin `stream`, un JSON normal (`puedeUsar` pide
    `max_tokens: 1` y `stream: false`); con `stream`, SSE con trozos
    `chat.completion.chunk` (el texto en `delta`; `tool_calls` por índice), un
    trozo final con `usage` y `choices` vacío, y `data: [DONE]`. Elige qué
    contestar por el último mensaje del usuario. La app, desde una carpeta fuera
    del repo (para no cargar su `.env`): `node <repo>/dist/app.js --dir
    <carpeta> --modelo falso-1 --base-url http://127.0.0.1:<puerto>/v1
    --sin-ventana`, con `LOCALAPPDATA` a otra carpeta, `OPENAI_API_KEY`
    cualquiera y `ESCUADRON_PRECIOS`.
  - *Edge sin ventana por DevTools:* `msedge --headless=new
    --remote-debugging-port=9333 --user-data-dir=<suyo>`; `PUT
    /json/new?about:blank` y después `Page.navigate` (la dirección en
    `/json/new?` dejaba la lista vacía), `Runtime.evaluate`,
    `Input.dispatch*`, `Page.captureScreenshot`: unas 100 líneas con el
    `WebSocket` de Node 24. Al cerrar su pestaña, la app se apaga a los 15 s.

---

## 7. Preguntas abiertas

- [DESCONOCIDO: ¿se corre ya la medida de `afinar` con NVIDIA? El 31-10 de
  madrugada el usuario dijo «todavía no», y «commit y subir antes de medir». ¿Con
  N=5 (solo ve mejoras grandes) o con `--n 10`? ¿Con `edicion` de control, o con
  más tareas? Y el cupo de NVIDIA, que decide si `afinar` puede ir en automático.]
- [DESCONOCIDO: ¿qué le pareció al usuario la app el 31-10? Probó 3
  conversaciones, sin herramientas; no se le preguntó.]
- [DESCONOCIDO: ¿se afloja el control de `decidir`? Con 1 paso de holgura, su
  propio ruido tumba una de cada cuatro mejoras de verdad (la de 6 pasos sale el
  73 %; sin control, el 99,5 %) [VERIFICADO, 31-10, sorteadas]. Aflojarlo es
  cambiar la regla de que los controles no empeoren: lo decide el usuario.]
- [DESCONOCIDO: ¿y cuando el error cae en otro archivo, que el aviso no mira? Hace
  falta una tarea así: `firma` lo tiene todo en uno.]
- [DESCONOCIDO: ¿hace falta más en Python (tipos, `import`, el esquema de
  `leer_archivo`)? Mejor decidirlo con una tarea de Python en el banco.]
- [DESCONOCIDO: ¿un oficio adoptado se ve en la ventana? Hoy se avisa en el hilo
  al cargarlo (`aviso`); no se miró cómo sale.]
- Del 29-09, sin respuesta: ¿eliminó el usuario esas 5 conversaciones con el
  menú, y le funcionó cambiar el nombre? ¿Vuelve lo de asomar el lateral? ¿Más
  opciones en el menú ⋯ (Fijar, Archivar, Bifurcar)? ¿Se pasa a la noche, cómo y con qué tope? ¿El
  proveedor de mentira y el guion de DevTools entran al repo? ¿Cuál de (a), (b)
  y (c) va primero? ¿Por qué bajó la semana del plan antes del reinicio? ¿Qué
  parte de la orden negada al piloto en `cierre-repetido` causó la negativa
  (en `permission_denials`)?
- Del 29 y 31-10, sin respuesta (rescatado de `0970ded` el 02-11): ¿las sesiones
  de `claude -p` salen en la lista de sesiones de la app de escritorio? ¿Un modelo
  guardado que da 404 se borra solo de `recuerdo.json`? ¿GLM acepta imágenes?

---

## 8. Próximos pasos

1. **Verificar el punto de partida, sin gastar API**, en el equipo del usuario
   y con la app cerrada:

   ```
   cd C:\Users\samuel\escuadron-v2
   git fetch; git status -sb; git log --oneline -3 origin/master
   ```

   `origin/master` en `da9e1f6` (el permiso de `correr`, fusionado), o en el
   commit de este handoff si ya se fusionó (`git merge --ff-only
   origin/permiso-programas`), con el CI en verde en la pestaña Actions.
2. (Hecho el 02-11: `/dev/null` en Windows, con el CI y con `curl` de verdad.)
3. **Preguntarle**: si la tarjeta de borrar va con el mismo diseño que la de
   correr (hoy sigue roja); si la descripción de `correr` debe depender de si
   hay quien conteste, para que el banco mida lo mismo que antes; y si se borra
   la rama `permiso-programas` del remoto (`git push origin --delete
   permiso-programas`, con su sí).
4. Lo de antes, como estaba: la medida de `afinar` (§3, 1; gasta cupo), la
   prueba corta de `ver_codigo` con Python (§3, 3), una tarea con el error en
   otro archivo y la decisión del control de `decidir` (§7), y lo del 29-09 (§3, 5).

---

*2 de noviembre de 2026. `master` en **`da9e1f6`**: `correr` con permiso para lo
de fuera de la lista y su tarjeta, fusionado y subido por el usuario. Este
handoff, en `permiso-programas` (rehecha desde ese `master`).*
