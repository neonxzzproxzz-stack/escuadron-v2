# Plan siguiente sesión — Navegador visual en la web app, pulido de `ver_pagina`, Fase 4 y diseño web

> **Fecha:** 2026-12-30  
> **Base ya en `origin/master`:** `2da99d2` (`ver_pagina` multimodal Fases 1–3), `129103a` (fix `UnhandledPromiseRejection` en `cargaLista` + arranque en frío separado), `bbfd3f0` (`handoff.md`).  
> **Spec de referencia:** [2026-12-30-ver-pagina-multimodal.md](../specs/2026-12-30-ver-pagina-multimodal.md).  
> **Restricciones invariables:** 0 dependencias de producción nuevas (`openai`, `typescript`, `zod`); 0 base64 en `hilos.json` ni `vistaParaElModelo`; 0 procesos Chrome/Edge residuales; pasar `npm run todo`, `npm run construir` y `ver_codigo(errores)`; cada `git push` con sí explícito del usuario.

---

## Estado actual (qué ya funciona en Linux y Windows)

- `ver_pagina` funciona con Chromium/Edge headless sobre CDP nativo (`WebSocket` de Node 22), servidor estático efímero confinado a `caja.raiz`, defensa anti-SSRF en `Fetch.enable`, `prefers-reduced-motion: reduce`, cambio de viewports en caliente y `captureBeyondViewport: true` acotado a 2.400 px.
- Soporte multimodal efímero por `WeakMap` (solo en el paso `k`, sin contaminar `ultimoUsoEntrada` ni `hilos.json`) y degradación automática a solo texto (`rechazaImagenes`, incluyendo errores SSE sin `status` de vLLM/NVIDIA).
- Probado en Windows PowerShell (`21/21` pruebas del navegador con Edge/Chrome real) y en vivo en `npm run app` sobre `cafe.html` con `nvidia/nemotron-3-ultra-550b-a55b` (solo texto).

---

## Bloque 1 — Ver el navegador desde la web app (`src/ventana/` + `src/servidor.ts`)

**Objetivo:** que el usuario pueda ver visualmente lo que inspecciona el agente sin salir de la app (`npm run app`).

Definir con el usuario al arrancar cuál opción implementar primero (o en orden A → B):

1. **Opción A — Capturas en las tarjetas del chat + lightbox (rápida y liviana):**
   - Al terminar `ver_pagina`, guardar las capturas JPEG en un almacén efímero en memoria en el servidor local (`src/servidor.ts`, LRU acotado por sesión/conversación, nunca en `hilos.json`) y exponerlas vía endpoint autenticado por el token de sesión (`GET /api/captura/:id`).
   - Emitir metadatos ligeros (IDs, vista, ancho/alto) junto al resultado en la UI para pintar miniaturas clicables (`escritorio` / `movil`) dentro de la fila `Visto <archivo>` con visor ampliado (lightbox).
   - Sin romper el contrato de `hilos.json` ni los snapshots de `pruebas/resultados.test.ts`.
2. **Opción B — Panel lateral en vivo estilo harness (`Page.startScreencast`):**
   - Cuando `ver_pagina` (y más adelante las acciones de Fase 4) está activo, transmitir frames JPEG de baja latencia vía CDP `Page.startScreencast` / `Page.screencastFrameAck` hacia el SSE de la ventana y renderizarlos en un panel lateral acoplable/plegable con URL actual y viewport activo.

---

## Bloque 2 — Rendimiento, timeouts y auditoría DOM de `ver_pagina`

**Motivación (observado en vivo en Windows sobre `cafe.html`):**
- En la primera llamada con 2 vistas (`escritorio`, `movil`) sobre una página de `5787 px` con Google Fonts en frío, venció el plazo de 10 s durante `Page.loadEventFired` (el agente se recuperó solo reintentando con 1 vista).
- `HTTP 404 .../favicon.ico` aparece siempre en `Red (1)` como ruido en páginas locales simples.
- `p.product-card__notes` con CSS `-webkit-line-clamp: 2` se reportó igual que un texto accidentalmente cortado por `overflow: hidden`.

**Mejoras concretas (`src/navegador/ver-pagina.ts`, `src/navegador/auditoria.ts`):**
1. **No colgarse en `Page.loadEventFired` por fuentes/subrecursos externos lentos:**
   - Esperar `Page.domContentEventFired` y dar una ventana acotada (p. ej. 2–3 s) a `Page.loadEventFired` antes de continuar con la auditoría y captura (reportando si algún subrecurso tardó demasiado), y acotar el `lookup` DNS en `evaluarPeticionDeRed` con timeout corto para que un DNS lento nunca trabe `Fetch.requestPaused`.
2. **Ruido de `favicon.ico`:**
   - Evaluar omitir `HTTP 404 /favicon.ico` de `fallosRed` en servidor estático local (o marcarlo aparte sin contar como error real de red).
3. **Auditoría DOM más útil incluso para modelos sin visión (`scriptAuditoriaDom`):**
   - Distinguir truncamiento intencional (`-webkit-line-clamp` / `text-overflow: ellipsis`) de recortes accidentales por `overflow: hidden`.
   - Detectar **elementos interactivos o bloques de texto solapados** (intersección real de bounding boxes entre hermanos/elementos visibles no ancestros).
   - Detectar **contraste insuficiente** básico (luminancia WCAG entre `color` y `backgroundColor` efectivo cuando es opaco) en encabezados, párrafos y botones visibles.

---

## Bloque 3 — Interacción real con la página (Fase 4 del spec)

**Objetivo:** pasar de inspección estática de carga inicial a verificación de flujos interactivos reales (filtros, carritos, modales, pestañas, formularios).

- Implementar la extensión opcional de Fase 4 descrita en [2026-12-30-ver-pagina-multimodal.md](../specs/2026-12-30-ver-pagina-multimodal.md):
  - Acciones mínimas post-carga dentro del mismo `BrowserContext` efímero: `click` (por selector o texto accesible), `rellenar` (selector + valor), `desplazar` (selector o `y`), con `esperar_ms` acotado tras cada acción.
  - Re-capturar consola/excepciones JS, red, auditoría DOM y captura JPEG tras ejecutar la secuencia de acciones para verificar que la interactividad no rompe el estado ni el layout.
  - Mantener `ver_pagina` segura (solo orígenes locales permitidos, sin navegación externa, plazo total acotado y 0 procesos residuales).

---

## Bloque 4 — Mejor calidad visual de webs generadas + validación VL en vivo

1. **Skill local de diseño web (`leer_skill`):**
   - Aprovechar el sistema de skills locales ya implementado (`%LOCALAPPDATA%\escuadron\skills\<nombre>\SKILL.md`) para crear un skill de diseño frontend reutilizable (design tokens centralizados, tipografía/espaciado fluidos, `@layer`, container queries, accesibilidad de teclado/ARIA/`prefers-reduced-motion`, anti-patrones visuales como SVGs genéricos improvisados o gradientes repetitivos, y checklist obligatorio de verificación con `ver_pagina` en escritorio y móvil).
   - Se carga solo bajo demanda en tareas web sin inflar `mensajes[0]` en tareas de backend/CLI.
2. **Validación en vivo de `image_url` con modelo multimodal:**
   - Repetir la prueba corta en vivo contra `nvidia/nemotron-3.5-super-vl-120b-a12b` (u otro modelo VL compatible disponible en la cuenta) cuando la pasarela de NVIDIA deje de devolver `503 content safety screening is temporarily unavailable` con bloques `image_url`, confirmando recepción de capturas reales y corrección visual guiada por visión.

---

## Orden recomendado para la próxima sesión

1. **Bloque 1 (Opción A primero)** — capturas clicables/lightbox en la web app (`src/servidor.ts` + `src/ventana/`), o directo Opción B si el usuario quiere el panel en vivo desde el inicio.
2. **Bloque 2** — robustez de carga con fuentes externas + mejoras de `scriptAuditoriaDom` (solapamiento, contraste, `line-clamp`).
3. **Bloque 3** — acciones interactivas (`click`, `rellenar`, `desplazar`) en `ver_pagina`.
4. **Bloque 4** — skill local de diseño web + prueba en vivo con modelo VL.
