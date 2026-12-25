# Fase 4 — Arquitectura de Agente de Élite v3 (`escuadron-v2`)

> **Fecha:** 25-12-2026 (revisión v3 tras auditoría exhaustiva contra `src/` y `pruebas/`)  
> **Base analizada:** `master` en `5fdc2e4` (código en `34f2e12`; Fases 1, 2, 3 y Plan de Prioridad Alta 100 % completos; 62 suites, 1.800 pruebas en verde, validación en vivo 4/4).  
> **Principio rector:** llevar `escuadron-v2` al nivel de arquitectura de los mejores agentes de código (Claude Code / Codex / OpenCode) **sin sobreingenierizar**, preservando sus 5 garantías no negociables:
> 1. **0 dependencias de producción nuevas** (`openai`, `typescript`, `zod`).
> 2. **Seguridad estricta en código:** ningún repo bajado puede ampliar permisos, eludir `deny` (tampoco vía imports/símbolos o symlinks), inyectar instrucciones sin marco ni ejecutar código al solo leer (`escuadron.json` solo restringe, sin `bash -c`, sin `build.rs`/MSBuild silenciosos).
> 3. **Paridad vivo / reabierto / compactado:** `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos` y `repasar` (`src/sesion.ts`) siempre en verde.
> 4. **`ver_codigo` limpio sobre este repo** (`strict: false`) y **0 fugas de procesos** en Windows y Linux (incluyendo `Ctrl+C` y suites de pruebas).
> 5. **Decisiones medidas, no supuestas:** cada mejora que cambia comportamiento o coste se valida A/B con `medir.js` (`N >= 5`) sobre métricas sin sesgos.

---

## 1. Diagnóstico estructural real (evidencia en `34f2e12`)

Al auditar `src/` y `pruebas/` línea por línea, los cuellos de botella reales de `escuadron-v2` son **8**:

| # | Cuello de botella real (archivo y línea) | Impacto medido / real |
|---|---|---|
| 1 | **Invalidación silenciosa del KV-Cache entre turnos (`src/bucle.ts:1735`, `1621`, `1992`, `2812`, `2831`):** `this.mapa` se recalcula en **cada turno** con `git status` + árbol de archivos dentro de `mensajes[0]`; además `reglas.verificar` cambia con `soloPlan` y guardar `memoria` invalida `this.memoriaProyecto`. *(Nota: en tareas de 1 solo turno `mensajes[0]` ya era fijo; el desplome real al `42 %` ocurre en multi-turno como `turnos` y el chat de escritorio.)* | Destruye el KV-cache al empezar el turno 2, 3, 4… cada vez que se edita un archivo o se cambia de modo. |
| 2 | **Redacción desalineada de `plan` en el prompt del turno (`src/bucle.ts:1604-1605`):** `sistemaDelTurno` dice *"MENOS `plan`: mantener el plan al dia es gratis"*. El motor (`src/bucle.ts:3226`, `planesGratis`) **sí** sigue regalando pasos de `plan` útil, pero la frase contradice el tono restrictivo de `SISTEMA` (`307`) y `HERRAMIENTAS.plan` (`327`). | Riesgo de fomentar llamadas `plan` sueltas en tareas cortas; hay que alinear el texto exactamente con la regla real de `HERRAMIENTAS.plan` sin dejar divergencia con `planesGratis`. |
| 3 | **Baseline redundante en lotes de edición (`src/herramientas.ts:150-214`, `src/bucle.ts:3115`):** en una tanda con 5 `editar_archivo` sobre el mismo archivo, `conErroresNuevos` recalcula el baseline `antes` en cada llamada (`2 × 5 = 10` chequeos de TS). *(Diferir el `despues` al final de la tanda perdería errores si una edición posterior falla o se corta y rompería `c3`/`c4` de `pruebas/resultados.test.ts`; capturar `antes` una sola vez por tanda ya corta el sobrecoste sin perder diagnósticos.)* | Latencia duplicada en lotes sobre el mismo archivo. |
| 4 | **`Vision` fría entre turnos (`src/bucle.ts:1671`) y lectura por símbolo en 2 pasos (`src/caja.ts`, `src/vision/vision.ts`):** `cerrarVision()` mata TS/Python al terminar cada turno por el viejo incidente de RAM en pruebas (`bucle.ts:1667-1670`); y leer una función concreta exige `ver_codigo(definicion)` + `leer_archivo(desde, hasta)`. | Cold start de ~3,9 s en cada turno y 1 paso extra por símbolo buscado. |
| 5 | **Sin detección de lecturas obsoletas (*stale read*) en `Caja.leidos` (`src/caja.ts:316, 972`):** `editarArchivo` solo mira `leidos.has(destino)`, no si un comando `correr`, un formateador o la persona modificó el archivo en disco después de leerlo. | Ediciones contra contenido viejo o sobreescrituras silenciosas. |
| 6 | **Monolito `src/bucle.ts` (3.292 líneas) con lógica de cierre duplicada (`2418-2433` y `2687-2707`):** kernel, prompts, permisos, cierres y compactación viven juntos; `explorar` (`src/subagente.ts`) no poda resultados viejos (se midió una corrida de `390.463` tokens) y `estancamiento.ts:113` resetea fallos ante cualquier mutación (no corta bucles `editar → mismo error → editar → mismo error`). | Alto acoplamiento, explosiones de contexto en `explorar` y bucles con parches repetidos. |
| 7 | **Cierre sin freno determinista de tipos/sintaxis:** `conErroresNuevos` solo corre tras ediciones individuales; si el modelo edita A (rompiendo B), renombra/borra un módulo o pasa un test parcial y cierra, no hay ningún chequeo final agrupado de `ver_codigo(errores)` sobre tocados + dependientes. | Regresiones de tipos/sintaxis que se cuelan al cerrar pudiendo evitarse con 0 tokens. |
| 8 | **Banco saturado en 1 turno JS/TS (`banco/tareas.mjs`) y sesgos en la medición (`src/uso.ts:104-105`, `medir.js:112, 129-132`, `src/oficio/corrida.ts:118`):** `Contador.anadir` descarta `cacheados: 0` (vuelve `-` un `0 %` real), `cierres` ignora eventos `charla` (pierde turnos `soloPlan` que cierran sin `terminar`) y `pctCache` divide `cacheadosTotal` entre `entradaTotal` de otro subconjunto. | Sin arreglar la medición y ampliar el banco no se puede demostrar empíricamente Pilar 1 ni ninguna mejora multi-turno. |

---

## 2. Disciplina anti-sobreingeniería: qué entra vs. qué se simplifica o poda

Para que la arquitectura sea **sólida, segura y medible** sin capas frágiles:

| Pieza | Decisión en v3 | Por qué (evidencia en `src/` y `pruebas/`) |
|---|---|---|
| **Pilar 1: Prefijo inmutable KV-Cache** | **ENTRA (blindado)** | Saca `this.mapa`, `soloPlan`, `maxPasos` y `carpetasPermitidas` de `mensajes[0]`; mantiene `cambio` primero para `retirarAvisoSinContestar` (`bucle.ts:1778-1789`); inyecta `soloPlan`/`maxPasos` **en caliente** en `vistaParaElModelo` (nunca congelados en `compactacion.resumen`) y refresca memoria al compactar. |
| **Pilar 2: `leer_archivo(ruta, simbolo)` + `Vision` tibia + *stale read*** | **ENTRA (blindado)** | `ruta` obligatoria y **estrictamente en el mismo archivo** (sin seguir `resolverImport` a otros archivos → 0 bypass de `deny`); une sobrecargas TS; `pistaDe(nombre, crudos)` propagada a `bucle.ts` y `sesion.ts`; `Vision` tibia con cierre en `pruebas/banco.ts`, `process.on("exit")` en `VisionPython` y `Promise.allSettled` en `enCada`; `conErroresNuevos` con baseline `antes` único por tanda (sin diferir errores); *stale read* con `${size}:${mtimeMs}:${ino}` e invalidación de `tramos` al cambiar firma. |
| **Pilar 3: Descomposición de `src/bucle.ts`** | **ENTRA (adelantado)** | Sin framework de middlewares. 4 módulos funcionales puros (`sistema`, `cierre`, `puertas`, `contexto`). Se ejecuta **antes** de Capa A y de tocar `conErroresNuevos`, alineando también `src/sesion.ts` (`repasar`) para los bugs `(a)` y `(c)`. |
| **Pilar 4: `edicion.ts` + motor (`explorar`, `estancamiento`, `esquema`)** | **ENTRA (simplificado)** | **Solo Nivel 1 + Nivel 2 (`trimEnd`)** (~15 líneas seguras). **Nivel 3 (`Δ` uniforme) PODADO**: `pistaDeNoEncontrado` (`edicion.ts:438-460`) ya muestra las líneas exactas y no hay evidencia que justifique el riesgo sobre literales multilínea. En `subagente.ts`, poda local sobre `Mensaje[]` (no `encogerResultadosViejos`, que exige `MensajeDelHistorial`). En `estancamiento.ts`, corregir `alertaActiva`, distinguir `codigo === 0` de segundo plano y actualizar `pruebas/estancamiento.test.ts:163`. En `esquema()`, añadir solo los 4 patrones que faltan en `DEF_LLAVES` (~10 líneas). |
| **Pilar 5A: Verificación al cerrar** | **SOLO CAPA A (Capa B → Fase 5)** | **Capa A entra** (0 tokens, <1 s, 1 llamada agrupada `errores(todosTocados, ..., true)`, cubre `mover`/`borrar`, blinda `AbortSignal` para no romper `historialRoto`). **Capa B (`revisar_cambios` + `emitir_veredicto`) APLAZADA a Fase 5:** metía alta fontanería (`Pedir`, `HERRAMIENTAS`, `VERBOS`, diff sin git con riesgo de filtrar secretos vía `this.cambioDe`) antes de medir si Capa A + Banco v2 dejan algún hueco real. |
| **Pilar 5B: Skills del usuario** | **ENTRA (blindado)** | Solo `%LOCALAPPDATA%\escuadron\skills\` (nunca del repo), con validación `realpathSync` anti-symlink, saneamiento `[\r\n\p{Cc}\p{Cf}]`, `avisoSiDaOrdenes`, `fuenteDeSkills` inyectable en `Conversacion` (+ `pruebas/aislamiento.test.ts`), exclusión de `lecturaEnParalelo` y registro fijo en `HERRAMIENTAS` (sin romper el caché de `crearPedir` ni `modelo.test.ts:808`). |
| **Pilar 5C: Métricas limpias + Banco v2** | **ENTRA (Paso 0 + Oleada 1)** | Primero arregla `uso.ts:104-105`, `medir.js:112, 129-132` y `corrida.ts:118`; luego extiende `tarea.turnos` en `medir.js`, `banco/tareas.d.mts`, `src/oficio/corrida.ts` y `pruebas/tareas.test.ts`, añadiendo las 4 tareas nuevas (`python-ast` con salto limpio sin Python). |
| **`implementador` (worktrees), LSP y MCP** | **PODADOS → Fase 5** | Igual que en v2: riesgo de seguridad (`build.rs`/MSBuild), conflictos con cambios sin commit / permiso único en `Sesion` / bloqueo de carpetas en Windows y alta superficie de mantenimiento. |

---

## 3. Arquitectura objetivo (Vista de alto nivel)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                     Caras (CLI / Ventana Web / Electron)                    │
│              ↑ EventoDeSesion ↓ Sesion (`repasar` alineado)                 │
└────────────────────────────────────┬────────────────────────────────────────┘
                                     │
┌────────────────────────────────────▼────────────────────────────────────────┐
│              Motor (`src/bucle.ts` + 4 módulos funcionales puros)           │
│                                                                             │
│  bucle/sistema.ts   → prefijo inmutable (mensajes[0]) + bloque de turno     │
│  bucle/puertas.ts   → pipeline explícito: soloPlan → deny → permiso → punto │
│  bucle/cierre.ts    → lógica única de cierre (texto y terminar) + Capa A    │
│  bucle/contexto.ts  → encogerActivo + compactarContexto (modo efímero)      │
└──────────────┬───────────────────────────────────────┬──────────────────────┘
               │                                       │
┌──────────────▼────────────────────┐   ┌──────────────▼──────────────────────┐
│  Capacidades de Código (Caja)     │   │  Verificación, Estancamiento y      │
│ • leer_archivo(ruta, simbolo)     │   │  Extensiones seguras                │
│   estricto al archivo + fallback  │   │ • explorar (poda local 80 KB)       │
│ • Caja.leidos firma size:mtime:ino│   │ • estancamiento (+mismoErrorCorrer) │
│ • Vision tibia (exit + banco.ts)  │   │ • Capa A: ver_codigo(errores) final │
│ • conErroresNuevos: 1 `antes`/lote│   │   agrupado + blindado a AbortSignal │
│ • edicion.ts (N1 + N2 trimEnd)    │   │ • leer_skill (solo usuario,         │
│ • esquema() (+4 patrones falt.)   │   │   realpath + saneamiento + aislado) │
└───────────────────────────────────┘   └─────────────────────────────────────┘
```

---

## 4. Los 5 Pilares de Fase 4 v3 (Diseño detallado)

### Pilar 1 — Prefijo 100 % inmutable para KV-Cache + Anti-amnesia sin estado obsoleto

**Objetivo:** que `mensajes[0]` y el array `tools` sean **byte a byte idénticos** en todos los turnos y pasos de una conversación (mientras no cambie el modelo activo), elevando `%cache` en sesiones multi-turno de ~42 % hacia **80–92 %**.

#### Diseño técnico
1. **Qué vive congelado en `mensajes[0]` (se construye UNA vez al abrir el primer turno o al cambiar de modelo):**
   - `sistemaBase()` (reglas invariantes del agente).
   - Identidad fija (`escuadron`, modelo activo).
   - Regla incondicional de `reglas.verificar` (si existe en `escuadron.json`): redactada de forma invariante (*"Cuando modifiques archivos fuera del modo plan, corre `<cmd>` con `correr` antes de cerrar"*) → **ya no depende de `soloPlan`**.
   - Rutas base estáticas si `conPermiso` (carpeta de trabajo, `~`, Descargas — **sin** la lista dinámica `carpetasPermitidas`).
   - `this.oficio`, snapshot inicial de `this.memoriaProyecto`, índice saneado de skills del usuario (Pilar 5B) y `this.notas` (`CLAUDE.md`/`AGENTS.md`).
   - **Alineación en `src/bucle.ts:1604-1605`:** ajustar la frase de `plan` para que refleje exactamente `HERRAMIENTAS.plan` (`327`) y `planesGratis` (`3226`) (*"Un `plan` útil no consume presupuesto de pasos, pero no lo llames en tareas cortas ni suelto si no aporta"*), eliminando contradicción sin mentir sobre el contador real.
2. **Qué SALE de `mensajes[0]` hacia el borde append-only del turno actual (como trozo `{ de: "bucle", texto }` en el mensaje `user`, nunca como segundo `user` consecutivo):**
   - **Orden estricto del encabezado (`retirarAvisoSinContestar`):** `cambio` (`notaDeCambioDeModelo`) debe seguir siendo **siempre el primer trozo** (`desde: 0` o `ultimo.content.length + 2` si `juntado`), tal como exige `src/bucle.ts:1687-1697, 1761-1790`. El estado del turno y el delta del mapa van **detrás** de `cambio`.
   - **Estado del turno:** modo activo (`Auto` / `Plan`) y presupuesto (`maxPasos`). `repasar` (`src/sesion.ts`) lo oculta limpiamente gracias a `marcas.ts`, y `historialRoto()`/`marcasRotas()` siguen 100 % en verde.
   - **Mapa del proyecto (`this.mapa`):**
     - En el **turno 1** se incluye en el bloque de apertura `{ de: "bucle" }` del mensaje del turno (junto a `Carpeta de trabajo: ...`).
     - En **turnos 2+** se calcula en memoria `this.mapa` completo (para que `correrExplorar` en `bucle.ts:2548` siga recibiendo el mapa al día), pero al mensaje del turno solo se añade un micro-delta de git/archivos si cambió la huella respecto al turno anterior.
     - En `retomar(estado)` (donde no hay huella git persistida del proceso anterior), se reinicia la huella limpiamente al abrir el primer turno retomado.
     - Si `compactar: false` (`podar` en `bucle.ts:1798-1805`) poda el Turno 1, incluir una nota corta o re-anclar el mapa en el turno siguiente para no perder la estructura del proyecto.
   - **Carpetas externas aprobadas con «siempre» (`carpetasPermitidas`):** anunciarlas **únicamente** en el bloque `{ de: "bucle" }` del turno siguiente (y nunca en el tramo `nota` del resultado `tool`, para no colisionar con `src/pantalla.ts:103-112`, `src/ventana/filas.ts:230` ni `pruebas/resultados.test.ts`).
   - **Actualizaciones de `memoria` en la misma sesión:** eliminar `this.memoriaProyecto = null` en `src/bucle.ts:1992, 2812, 2831` para turnos normales (el resultado de `memoria` sigue visible en el historial), y **solo al compactar** refrescar `this.memoriaProyecto` (o incluir el cambio en el bloque post-compactación) para evitar que reaparezcan notas borradas en `mensajes[0]` una vez que la compactación recorte las llamadas `memoria`.
3. **Anclaje anti-amnesia efímero al compactar (`src/compactar.ts` / `vistaParaElModelo`):**
   - **No persistir `soloPlan` ni `maxPasos` dentro de `EstadoVerificadoPorLaMaquina` (`compactacion.resumen`)**: ese resumen se guarda en disco (`estado.compactacion.resumen`) y se reutiliza en turnos posteriores; sellar ahí «Modo Plan, 6 pasos» contradeciría un Turno 2 en modo Auto (`soloPlan: false, maxPasos: 24`).
   - En su lugar, inyectar el modo activo y presupuesto **en caliente** dentro de `vistaParaElModelo` cuando haya compactación activa (así siempre refleja el turno actual tras reabrir o cambiar de modo).
4. **Impacto en snapshots y pruebas:** actualizar `pruebas/marcas/enviado.json`, `pruebas/resultados/enviado.json` (comparan `user` byte a byte) y las aserciones directas sobre `mensajes[0]` en `pruebas/bucle.test.ts:3354-3370` y `pruebas/mapa.test.ts:124-146`.
5. **Toggle A/B:** `ESCUADRON_PREFIJO_DINAMICO=1` para comparar `%cache` de turnos 2+ en `medir.js`.

---

### Pilar 2 — Lectura quirúrgica por símbolo, `Vision` tibia sin fugas, baseline único y *stale read*

**Objetivo:** ahorrar pasos en archivos grandes sin abrir brechas de seguridad, eliminar el cold start de ~3,9 s sin fugas en Windows/Linux/CI, reducir llamadas redundantes a TypeScript sin perder diagnósticos y frenar ediciones sobre archivos cambiados externamente.

#### Diseño técnico
1. **Lectura directa por símbolo (`leer_archivo` con `ruta` obligatoria + `simbolo?: string`):**
   - **Seguridad estricta — sin escape por imports:**
     - `ruta` sigue obligatoria para que `sujetosDe` (`src/permisos.ts:148`), `reglaQueBloquea` (`src/bucle.ts:2513`), `queHayQuePedirFuera` (`src/caja.ts:499`) y `rutasEnCola` (`src/compactar.ts:324`) validen exactamente el archivo leído.
     - **`Caja.leerSimbolo` NO sigue `resolverImport` (`src/vision/vision.ts:292-304`) hacia otro archivo:** solo acepta declaraciones donde `mismoArchivo(d.archivo, destino)`. Si el símbolo en `ruta` es un import local definido en otro archivo `otro.py`, rechaza con mensaje accionable indicando ese archivo para que el modelo llame a `leer_archivo(ruta: "otro.py", simbolo: ...)` pasando todas las puertas de seguridad (`deny` y fuera de caja).
   - **Paridad de pista (`pistaDe`):** cambiar `pistaDe(crudos)` (`src/bucle.ts:516-537`) a `pistaDe(crudos, nombre?)` para que en `leer_archivo` priorice `ruta` (conservando `simbolo ?? ruta` en `ver_codigo`, probado en `pruebas/vision.test.ts:583-586`) y propagarlo tanto en `src/bucle.ts` como en `repasar` (`src/sesion.ts:507`).
   - **Reglas de validación y sobrecargas:**
     - Rechazar combinaciones contradictorias (`simbolo` junto a `esquema: true`, `desde` o `hasta`).
     - **Sobrecargas TypeScript:** si hay varias declaraciones con el mismo `(archivo, contenedor, nombre)` (firmas overload + implementación), unir su rango a `[min(desde), max(hasta)]` en vez de devolver solo la 1.ª línea o rechazarla como ambigua. Si son símbolos distintos con el mismo nombre (ej. método en dos clases), rechazar listando las variantes (`Clase.metodo`).
   - **Implementación limpia sin romper pruebas síncronas ni caché de herramientas:**
     - `Caja.leerArchivo(...)` permanece **síncrono** (0 pruebas rotas).
     - Nuevo `async Caja.leerSimbolo(ruta, simbolo, opciones)` (recibiendo siempre `corte?: AbortSignal`), que delega la lectura final `[desde - 2, hasta + 2]` a `this.leerArchivo(ruta, { desde, hasta, sinApuntar })` heredando topes en 3 ejes, ocultación de secretos, `datos.lectura` y `Caja.leidos`.
     - **Fallback unificado sin `Vision` (Go, Rust, Markdown o `ESCUADRON_SIN_VISION=1`):** mantener `simbolo` siempre en el esquema (evita contradicciones con el fallback y no rompe el caché de `crearPedir` ni `pruebas/modelo.test.ts:808`); sin `Vision`, buscar coincidencia única en `lectura.esquema()` tomando como `hasta` la línea anterior a la siguiente entrada del esquema de sangría menor o igual (con tope `120` líneas), o indicar usar `esquema: true` / `buscar`.
2. **`Vision` tibia entre turnos SIN fugas de procesos ni cuelgues en Windows/Linux/CI:**
   - Eliminar `this.caja.cerrarVision()` del `finally` de `Conversacion.turno()` (`src/bucle.ts:1671`) y dejar que `reposoMs = 60_000` cierre por inactividad.
   - **6 blindajes obligatorios en el mismo commit:**
     1. **`src/vision/python.ts`:** registro de procesos vivos `Set<ChildProcess>` + `process.on("exit", ...)` (mismo patrón que `src/ejecutor.ts:329-332`) para que un `Ctrl+C` / `process.exit(130)` desde `cli.ts:305` o `app.ts:264` nunca deje `python.exe` huérfano en Windows; además gestionar `unref()` del proceso y de los pipes mientras esté en reposo (y `ref()` mientras haya una petición en vuelo) para que el CLI no cuelgue 60 s al terminar.
     2. **`src/bucle.ts:1378` (`Conversacion.cerrar()`):** añadir `this.caja.cerrarVision()`.
     3. **`src/app.ts:256` (`cerrar()`):** iterar `for (const caja of cajas.values()) caja.cerrarVision()`.
     4. **`src/cli.ts` y `medir.js`:** envolver **tanto** `chatear` (hoy retorna directo en `cli.ts:702`) como el turno único (`cli.ts:709`) y `medir.js` en `try/finally { caja.cerrarVision(); }`.
     5. **`pruebas/banco.ts` y pruebas con `new Caja`:** añadir `this.caja.cerrarVision()` en `Banco.cerrar()` (`banco.ts:156`), `CajaDePrueba.cerrar()` (`banco.ts:184`) y las pruebas que instancien `new Caja(...)` sueltas (`oficio.test.ts`, `servidor.test.ts`, `tareas.test.ts`, etc.), evitando la regresión de ~1 GB de RAM y timeout en Windows CI documentada en `bucle.ts:1667-1670`.
     6. **Cola por lenguaje determinista en `src/vision/vision.ts`:** `Map<Lenguaje, Promise<unknown>>` + **`Promise.allSettled`** (no `Promise.all`) en `enCada()` (`vision.ts:217-231`), recomponiendo resultados, `c.avisos` y `rotos` en el orden fijo de `c.enJuego` y propagando cualquier error que no sea `FalloDeVision` (p. ej. `AbortError`).
   - Actualizar `pruebas/vision.test.ts:759` al nuevo contrato explícito (permanece tibia tras `turno()`, cierra en `conversacion.cerrar()` y por `reposoMs`).
3. **Baseline `antes` único por tanda en `conErroresNuevos` (`src/bucle.ts` + `src/herramientas.ts`):**
   - Cuando una misma tanda contiene 2+ `editar_archivo`/`escribir_archivo` sobre un archivo soportado por `Vision`, capturar el baseline `antes` **una sola vez** antes de la primera edición de ese archivo en la tanda y reutilizarlo al comprobar cada edición.
   - **No diferir `despues` al final de la tanda:** así ninguna edición fallida o abortada posterior hace perder diagnósticos, se preserva el caso `c3`/`c4` del snapshot congelado `pruebas/resultados-escenario.ts:88-93`, y los errores cruzados entre archivos quedan cubiertos por Capa A al cerrar.
4. **Detección de *stale read* en `Caja.leidos` (`src/caja.ts`):**
   - Guardar `{ tramos: Tramo[]; firma: string }` con `firma = "${size}:${mtimeMs}:${ino}"` (criterio de `src/hilos.ts:482-489` para evitar colisiones por timestamps gruesos o ediciones rápidas del mismo tamaño).
   - **Invalidación en lectura por tramos (`apuntarLeido`, `caja.ts:638-642`):** si la `firma` en disco cambió respecto a la guardada, **vaciar los `tramos` anteriores** antes de registrar el tramo nuevo (evita que `vistoEntero` apruebe sobrescribir el archivo entero combinando mitades de versiones distintas).
   - **Actualización tras mutaciones:** `editarArchivo` actualiza `firma` (y recalcula/conserva `tramos` tras guardar para no disparar falso *stale read* en la 2.ª edición consecutiva), `escribirArchivo` guarda la nueva `firma`, y `mover()` (`caja.ts:1053-1061`) migra `{ tramos, firma }`.
   - Si en `editarArchivo` o `escribirArchivo` (sobre archivo existente) la `firma` en disco cambió respecto a la última vista por la caja, rechazar con error accionable pidiendo releer con `leer_archivo`.

---

### Pilar 3 — Descomposición funcional limpia de `src/bucle.ts` (adelantado en la hoja de ruta)

**Objetivo:** bajar `src/bucle.ts` de 3.292 líneas a un núcleo claro (~850 líneas) con módulos cohesivos y unitariamente testeables, **eliminando la duplicación real de frenos de cierre** y **sin crear frameworks de middlewares**. Se ejecuta **antes** de Pilar 2.3 y Capa A para no modificar dos veces el bucle ni los cierres.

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
- **Paso 2 (limpieza de paridad en `cierre.ts` + `src/sesion.ts`):** arreglar los 2 bugs menores de `pendientes-y-pulidos.md §5`:
  - `(a)` texto + `terminar` repetido en pasos consecutivos: aplicar **exactamente la misma regla** en `cierre.ts` y en `repasar` (`src/sesion.ts`) para mantener en verde `pruebas/sesion.test.ts:844-850`.
  - `(c)` `terminar` sin `resumen` / JSON cortado: validar `argsRotos` **antes** del cierre de `terminar` (`bucle.ts:2678` hoy corre antes de `bucle.ts:2734`), evitando cerrar con `"(sin resumen)"` ante argumentos truncados y manteniéndolo alineado con `sesion.ts:505`.

---

### Pilar 4 — Edición resiliente segura + Blindaje del motor (`explorar`, `estancamiento`, `esquema`)

Mejoras quirúrgicas de alta relación valor/código (~80–110 líneas totales en 4 archivos existentes):

1. **`src/edicion.ts` — Nivel 1 + Nivel 2 (`trimEnd`, ~15 líneas seguras):**
   - Añadir `ruta` como parámetro de `edicion.aplicar()` para las guardias por extensión.
   - **Nivel 1 (actual):** coincidencia exacta literal. Si hay `>= 2` coincidencias y `!todas`, **rechaza inmediatamente**.
   - **Nivel 2 (`trimEnd`, solo si Nivel 1 dio 0 y `!todas`):** compara ventanas de líneas completas normalizando solo espacios al final de línea (`trimEnd()`, preservando la sangría inicial intacta). Excluido en `.md`/`.markdown` (donde 2 espacios finales son `<br>`). Solo aplica si existe **exactamente 1** coincidencia.
   - Si aplica N2, añadir nota corta de `ajuste` en tramo `{ es: "texto" }` — **nunca** dentro de `{ es: "loDiceElDiff" }` (`src/caja.ts:1004`), o `filas.ts:192` la descartaría en la ventana.
   - *(Nivel 3 `Δ` uniforme se poda: `pistaDeNoEncontrado` en `edicion.ts:438-460` ya entrega al modelo el bloque exacto y no compensa el riesgo de corrupción silenciosa dentro de `String.raw`, docstrings, YAML `|`/`>` o `Makefile`.)*
   - Toggle A/B: `ESCUADRON_EDICION_ESTRICTA=1`.
2. **Poda interna en `explorar` (`src/subagente.ts`, ~20 líneas):**
   - Implementar un recorte local sobre `Mensaje[]` (`LIMITE_SUBAGENTE = 80_000` chars) dentro del mini-bucle de `explorar` tras cada paso — **sin** llamar a `encogerResultadosViejos()` (`src/historial.ts:244`) sobre mensajes planos, ya que `datosDe()` (`src/resultado.ts:146-152`) lanza `Error("un resultado sin sus datos")`.
   - Añadir contador simple de repetición exacta dentro de `explorar` (si repite la misma llamada 2 veces sin novedad, inyectar aviso de sintetizar).
3. **Estancamiento ante bucles de parches fallidos (`src/estancamiento.ts`, ~35 líneas):**
   - Ampliar `LlamadaRegistrada` (`estancamiento.ts:17-25`) con `codigoCorrer?: number | null` (o `enSegundoPlano?: boolean`) para distinguir un comando terminado con `0` de uno pasado a segundo plano (`fallo: false`, sin código).
   - Mantener `erroresDeCorrerRepetidos` por `(pistaNormalizada, hashSalida)` que se resetea solo cuando `correr` devuelve código `0` o un error **distinto** (nuevo `hashSalida`).
   - **Arreglo de Fase 2 (`estancamiento.ts:144`):** no limpiar la alerta activa de `erroresDeCorrerRepetidos` cuando un paso intermedio (`editar_archivo`) no dispara detección; así `editar → error X → editar → error X` acumula correctamente Fase 1 (al 3.er error idéntico) y luego Fase 2 si persiste.
   - Actualizar la prueba guardiana `pruebas/estancamiento.test.ts:163-186` para que el ciclo legítimo de progreso varíe el mensaje de error entre ediciones, y añadir prueba dedicada para el bucle de mismo error repetido.
4. **Completar los 4 huecos reales de `esquema()` (`src/lectura.ts`, ~10 líneas):**
   - `DEF_LLAVES` (`src/lectura.ts:822-831`) ya cubre `func`, `fn`, `struct`, `trait`, `impl`, `enum`, `class`, `interface` y modificadores de Java/C#. Añadir solo los 4 patrones faltantes:
     - **Go:** métodos con receptor (`func (r *T) Nombre(`).
     - **Rust:** declaraciones con visibilidad/async (`pub(...) async fn`, `pub struct/enum/trait`).
     - **C++:** definiciones fuera de clase (`Clase::metodo(`).
     - **Java/C#:** `record`.

---

### Pilar 5 — Freno determinista de cierre (Capa A) + Skills del usuario + Métricas limpias y Banco v2

#### A. Freno determinista de compilador al cerrar (Capa A — 0 tokens, <1 s)
- Siempre activo salvo `ESCUADRON_SIN_VISION=1` o `ESCUADRON_SIN_AVISO=1`.
- **Cobertura completa de mutaciones:** registrar el baseline de errores preexistentes al primer cambio sobre archivos soportados por `Vision`, incluyendo no solo `editar_archivo`/`escribir_archivo` sino también **`mover` y `borrar`** (p. ej. borrar o renombrar un módulo importado).
- **1 sola llamada agrupada al cerrar:** al intentar cerrar (`terminar` o texto tras trabajar), si hay archivos TS/JS/Python tocados y `maxPasos - paso >= 2`, ejecutar **un único chequeo agrupado** (`errores(todosTocados, proyecto, corte, true)` en TS/JS y lote único en Python) comparado contra el baseline del turno.
- **Protección obligatoria de `AbortSignal` (anti-`historialRoto`):** todo `await` dentro de `evaluarFrenoDeCierre()` (tanto en cierre por texto como dentro de `if (nombre === "terminar")`) captura el corte y sale hacia el bloque `if (cortado())` (`src/bucle.ts:3210-3222`) para rellenar el `tool` pendiente y no provocar HTTP 400 en el siguiente turno.
- Si persisten errores **nuevos** introducidos en este turno, rebota **una sola vez** con `archivo:linea codigo: mensaje` (y si cierra a la segunda, emite `aviso` a la persona igual que `avisoAlCerrar`).

#### B. Skills bajo demanda del usuario (`src/skills.ts`)
- **Ubicación exclusiva de la persona:** `%LOCALAPPDATA%\escuadron\skills\<nombre>\SKILL.md` (o `$XDG_DATA_HOME/escuadron/skills/`), misma garantía de confianza que `src/comandos.ts` (`/fallo`).
- **Seguridad y aislamiento obligatorios:**
  - Validar `nombre` contra `^[a-z0-9][a-z0-9_-]{0,47}$` **y** verificar con `realpathSync` que tanto la carpeta del skill como `SKILL.md` resuelven estrictamente dentro de la raíz de skills (sin escapes por symlink/junction).
  - Sanear `nombre` y descripción del índice con `[\r\n\p{Cc}\p{Cf}]` (como `memoria.ts:151`, `mapa.ts:49` e `hilos.ts:385`) antes de inyectarlos en `mensajes[0]` (tope 30 skills / 2.400 chars).
  - Pasar el contenido de `leer_skill` por `avisoSiDaOrdenes` y acotar en los 3 ejes.
  - Aceptar `fuenteDeSkills` inyectable en `Conversacion` (igual que `fuenteDeOficio` y `almacenDeMemoria`) y verificar aislamiento en `pruebas/aislamiento.test.ts` para que ni las pruebas ni `medir.js` lean los skills locales del desarrollador.
- **Integración limpia en el motor y caras:**
  - Excluir `leer_skill` de `lecturaEnParalelo` (`src/bucle.ts:2502`, igual que `memoria`).
  - Mantener `leer_skill` registrada de forma estable en `HERRAMIENTAS` (si hay 0 skills, no añade líneas a `mensajes[0]` y responde con aviso claro; así no rompe el caché de `crearPedir` en `src/modelo.ts:671` ni `pruebas/modelo.test.ts:808`), añadirla a `VERBOS`/`resumenDeRacha` (`src/ventana/filas.ts`), `queHace` (`src/ventana/espera.ts`) y `banderasFase3` en `pruebas/resultados-escenario.ts:57` (con `ESCUADRON_SIN_SKILLS=1`).

#### C. Reparación de métricas + Banco de evaluación v2 (`banco/tareas.mjs` + `medir.js` + `src/oficio/corrida.ts`)
- **Paso 0 — Arreglar los 3 sesgos de medición antes de correr A/B:**
  1. **`src/uso.ts:104-105`:** preservar `cacheados: 0` cuando el proveedor reporta cero tokens cacheados (`if (this.suma.cacheados !== undefined || uso.cacheados !== undefined)` en lugar de `if (cacheados)`).
  2. **`medir.js:112` y `src/oficio/corrida.ts:118`:** incluir eventos `charla` en `cierres` para no descartar tokens/pasos/`%cache` de turnos `soloPlan: true` que cierran hablando sin `terminar`.
  3. **`medir.js:129-132`:** dividir `cacheadosTotal` entre la suma de `entrada` de `conCache` (no de `conUso`), reportar `%cache` global y de **turnos 2+**, y mostrar en la cabecera de `medir.js` los nuevos toggles (`ESCUADRON_PREFIJO_DINAMICO`, `ESCUADRON_EDICION_ESTRICTA`, `ESCUADRON_SIN_SKILLS`).
- **Formato multi-turno sincronizado en todos los consumidores:**
  - Soportar en `tarea.turnos` `string | { texto: string; soloPlan?: boolean; maxPasos?: number }` actualizando a la vez `medir.js`, `banco/tareas.d.mts`, `src/oficio/corrida.ts` (`paraAfinar` y `correrEnCopia`) y `pruebas/tareas.test.ts`.
- **4 nuevas tareas con jueces deterministas** (verificados en `pruebas/tareas.test.ts` aprobando solución buena y suspendiendo partida + malas típicas; `python-ast` con salto limpio cuando no haya Python disponible):

| Nueva tarea | Qué mide realmente | Toggle A/B asociado |
|---|---|---|
| `explorar-subsis` | Bug distribuido en 14 archivos (~4.500 líneas) con pista indirecta | `ESCUADRON_SIN_EXPLORAR=1` |
| `python-ast` | Refactor de firma + alias (`from pkg import fn as f`) + `@dataclass` en 6 archivos `.py` | `ESCUADRON_SIN_VISION=1` |
| `ts-cruzado` | Cambio de interfaz/tipo en `tipos.ts` que rompe 4 consumidores en subcarpetas distintas | `ESCUADRON_SIN_AVISO=1`, `ESCUADRON_SIN_VISION=1` |
| `cache-multiturno` | 3 turnos seguidos (`soloPlan: true` → Auto implementando → ampliación de otro módulo) midiendo `%cache` turnos 2+ y consistencia | `ESCUADRON_PREFIJO_DINAMICO=1` |

---

## 5. Fuera de Fase 4 a propósito (Candidatos para Fase 5 solo bajo evidencia medida)

Se dejan explícitamente fuera para no meter complejidad ni deuda antes de demostrar su necesidad:

1. **Subagente `revisor` (Capa B / `revisar_cambios`):** solo considerar en Fase 5 si las corridas de Capa A + Banco v2 demuestran bugs de lógica frecuentes que el compilador no atrapa. Si entra entonces: salida en markdown estructurado (como `explorar`, **sin** herramienta privada `emitir_veredicto` fuera de `HERRAMIENTAS`), diff desde `Puntos` (o lista por turno filtrada con `esSecreto`, **jamás** `this.cambioDe` que contiene secretos sin tapar), exclusión de `lecturaEnParalelo` y protección de `AbortSignal`.
2. **Nivel 3 de `edicion.ts` (re-indentación uniforme `Δ`):** descartado frente a `pistaDeNoEncontrado`, que ya devuelve las líneas exactas del archivo sin riesgo de corromper literales multilínea.
3. **`PoliticaDeBucle` (framework de middlewares):** descartado permanentemente; los módulos explícitos (`puertas.ts`, `cierre.ts`) preservan el orden de seguridad visible.
4. **Subagente `implementador` en worktrees paralelos:** requiere resolver antes cambios sin commit, cola multi-permiso en `Sesion` y bloqueos de `worktree remove` en Windows.
5. **Cliente LSP (`gopls`/`rust-analyzer`/`clangd`/`csharp-ls`):** solo opt-in explícito por proyecto confiable (nunca auto-arrancado sobre repos descargados, con `procMacro`/`buildScripts` apagados por defecto).
6. **Cliente MCP del usuario (`src/mcp.ts`):** `stdio`-only desde `%LOCALAPPDATA%\escuadron\mcp.json` y herramienta meta única `usar_mcp` (protegiendo KV-cache y `VERBOS`).
7. **Skills del proyecto (`.escuadron/skills/`):** pospuestos hasta que `CLAUDE.md`/`AGENTS.md` se queden cortos; si algún día entran, con namespace separado (`proyecto:*`), aviso visible y prohibición de *shadowing*.

---

## 6. Hoja de ruta recomendada (3 oleadas por dependencias reales y retorno)

Cada oleada se cierra con `npm run todo && npm run construir` en verde y medición A/B con `medir.js` (cuando el usuario apruebe gasto de API) antes de avanzar:

### Oleada 1 — Medición fiable + KV-Cache + Banco v2
0. **Paso 0 (arreglos de medición y consumidores):** `src/uso.ts:104-105` (`cacheados: 0`), `medir.js` (`charla`, denominador `conCache`, `%cache` turnos 2+, toggles en cabecera) y soporte multi-turno en `banco/tareas.d.mts` + `src/oficio/corrida.ts`.
1. **Pilar 1 (Prefijo 100 % inmutable + `this.mapa` por delta + `soloPlan`/`maxPasos` efímeros en `vistaParaElModelo` + `cambio` primero para `retirarAvisoSinContestar` + alinear `bucle.ts:1604-1605` + actualizar snapshots).**
2. **Pilar 5C (4 tareas del Banco v2 en `banco/tareas.mjs` + `pruebas/tareas.test.ts`).**
3. **Higiene paralela recomendada:** compactar `CLAUDE.md` (908 → ≤400 líneas) moviendo histórico a `docs/porque.md`.

### Oleada 2 — Núcleo limpio + Velocidad de código y precisión quirúrgica
4. **Pilar 3 (Descomponer `src/bucle.ts` en `sistema.ts`, `cierre.ts`, `puertas.ts`, `contexto.ts` + arreglar bugs `(a)` y `(c)` con paridad en `src/sesion.ts`)** — *antes de Pilar 2.3 y Capa A para no tocar dos veces el bucle ni los cierres*.
5. **Pilar 2 (`leer_archivo(ruta, simbolo)` restringido al archivo + sobrecargas TS + `pistaDe(crudos, nombre)` en `bucle.ts`/`sesion.ts` + `Vision` tibia con `pruebas/banco.ts`, `process.on("exit")` y `Promise.allSettled` + baseline `antes` único por tanda + *stale read* con `${size}:${mtimeMs}:${ino}` e invalidación de `tramos`).**
6. **Pilar 4 (`edicion.ts` N2 `trimEnd` + poda local en `explorar` + `erroresDeCorrerRepetidos` en `estancamiento.ts` + 4 patrones en `esquema()`).**

### Oleada 3 — Freno determinista de cierre + Skills del usuario
7. **Pilar 5A (Capa A: freno determinista agrupado `ver_codigo(errores)` al cerrar, cubriendo `mover`/`borrar` y blindado ante `AbortSignal`).**
8. **Pilar 5B (Skills del usuario en `%LOCALAPPDATA%\escuadron\skills\` + `leer_skill` con `realpathSync`, saneamiento, aislamiento en tests y exclusión de `lecturaEnParalelo`).**

---

## 7. Invariantes de verificación para cualquier PR de Fase 4

Ningún pilar de Fase 4 se da por cerrado sin pasar las **7 puertas**:

1. **Dependencias:** `package.json` mantiene exactamente 3 dependencias de producción (`openai`, `typescript`, `zod`).
2. **Pruebas y tipos:** `npm run todo && npm run construir` en verde (Windows y Linux), con cada prueba nueva vista en rojo antes de implementarla.
3. **Visión limpia:** `ver_codigo(que: "errores")` sobre todo `src/` devuelve 0 errores bajo `strict: false`.
4. **Paridad intacta (vivo, reabierto y compactado):** `historialRoto` (incluyendo cortes `AbortSignal` en cierre async), `eventosRotos`, `marcasRotas`, `resultadosRotos`, `pruebas/sesion.test.ts`, `pruebas/hilos.test.ts` y `pruebas/compactar.test.ts` en verde.
5. **Seguridad intacta:** ningún archivo del repositorio objetivo puede conceder permisos, eludir `escuadron.json` `deny` (tampoco vía `simbolo`/`resolverImport`), escapar de skills por symlink, ejecutar código al leer ni inyectar instrucciones sin `avisoSiDaOrdenes` / saneamiento bidi.
6. **Cero fugas de procesos:** tras cerrar `Conversacion`, `cli.js`, `app.js`, `medir.js`, `pruebas/banco.ts` o tras `Ctrl+C` (`process.on("exit")`), ningún worker de TS ni proceso hijo de Python queda vivo ni bloqueando `rm(dir)` en Windows.
7. **Medición A/B sin sesgos con `N >= 5`:** toda afirmación de mejora en acierto, pasos, tokens o `%cache` (turnos 2+, preservando `cacheados: 0` y eventos `charla`) se demuestra con `medir.js` antes de consolidarla por defecto.
