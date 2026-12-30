# Arquitectura y plan: `ver_pagina` + soporte multimodal (v2 ajustada)

> **Fecha:** 30-12-2026 (revisada contra `master` en `52a95da`)  
> **Objetivo:** dotar a `escuadron-v2` de visión real sobre las páginas y landings que construye (capturas visuales + errores de consola/red + auditoría de overflow/layout) con **0 dependencias de producción nuevas**, latencia mínima (~200–380 ms en llamadas repetidas) y coste de tokens acotado (sin inflar `hilos.json`, sin romper el KV-cache ni alterar las invariantes del motor).

---

## 1. Arquitectura general — 4 decisiones clave

### 1.1 Un solo Edge/Chromium caliente por `Conversacion` (velocidad y limpieza)
- Se levanta bajo demanda en la primera llamada a `ver_pagina` usando el navegador del sistema (`msedge.exe`, Chrome, Brave o Chromium) a través de `src/navegador/buscar.ts` (extraído de `src/app.ts` y ampliado con rutas estándar de Chrome/Brave en Windows + `--navegador` / `ESCUADRON_NAVEGADOR`).
- Arranca con `--headless=new --remote-debugging-port=0` y flags mínimos (`--no-first-run`, `--no-default-browser-check`, `--disable-extensions`, `--disable-background-networking`, `--disable-sync`, `--mute-audio`, `--hide-scrollbars`, `--user-data-dir=<tmp>`).
- **Conexión CDP por browser + contexto aislado por llamada:** Chromium publica en `stderr` el WebSocket del **browser** (`DevTools listening on ws://127.0.0.1:<puerto>/devtools/browser/...`). Se mantiene **1 sola conexión WebSocket** (usando `WebSocket` nativo disponible desde `node >= 22.13.0`, alineado con `package.json`) y en cada llamada a `ver_pagina` se crea un contexto limpio:
  1. `Target.createBrowserContext()` (incógnito efímero: sin `localStorage`, cookies ni service workers arrastrados de llamadas previas).
  2. `Target.createTarget({ url: "about:blank", browserContextId })` + `Target.attachToTarget({ targetId, flatten: true })`.
  3. Al terminar (en `finally`, incluso ante `AbortSignal` o timeout): `Target.disposeBrowserContext({ browserContextId })`, que destruye de inmediato timers, WebSockets o scripts colgados de la página.
- **Auto-cierre y cero fugas de procesos:**
  - Temporizador de inactividad de 90 s con `.unref()` para no retener el event loop.
  - Se cierra determinísticamente en `Conversacion.cerrar()` (añadiendo su llamada también en el `finally` de `src/cli.ts` y `src/oficio/corrida.ts`, no solo en `src/servidor.ts`).
  - Red de seguridad `process.on("exit", ...)` con `matarArbol()` (mismo patrón que `vivos` en `src/ejecutor.ts`) para que ningún `SIGINT` ni salida abrupta deje procesos `msedge.exe` huérfanos.
  - Limpieza del perfil temporal `--user-data-dir` en `os.tmpdir()` tolerante a `EBUSY` en Windows (breve reintento best-effort + barrido de perfiles `escuadron-browser-*` huérfanos al iniciar).
- **Resultado esperado:** ~600–900 ms en la 1.ª captura, ~150–350 ms en las siguientes (vs 1,5–2,5 s por arranque en frío).

### 1.2 Una sola carga + cambio de viewport en caliente (sin deformar `100vh`)
- En vez de recargar la página por cada ancho, `ver_pagina` carga la URL una vez y cambia el viewport sobre la misma pestaña con `Emulation.setDeviceMetricsOverride`:
  - `escritorio`: `1280 × 800`, `deviceScaleFactor: 1`, `mobile: false`
  - `movil`: `390 × 844`, `deviceScaleFactor: 1`, `mobile: true`
  - `tablet` (opcional si el modelo la pide): `768 × 1024`, `deviceScaleFactor: 1`, `mobile: true`
- **Animaciones deterministas:** antes de navegar se activa `Emulation.setEmulatedMedia({ features: [{ name: "prefers-reduced-motion", value: "reduce" }] })` para evitar que animaciones de entrada (`fade-in` / transiciones con `opacity: 0`) dejen secciones a medio pintar o en blanco en la captura.
- **Espera determinista sin `networkidle` ciego:** `Page.loadEventFired` + `document.fonts.ready` (con techo de 500 ms para no bloquearse por fuentes externas caídas) + `esperar_ms` opcional (0–3.000 ms) + doble `requestAnimationFrame`.
- **Reinicio de scroll entre vistas:** `window.scrollTo(0, 0)` antes de cada auditoría y captura.
- **Captura `pagina_completa: true` sin romper `100vh` / `min-h-screen`:** nunca se aumenta el `height` del viewport a `2400` (eso estiraría los bloques `100vh` generando huecos falsos). Se mantiene el viewport real y se invoca `Page.captureScreenshot` con `captureBeyondViewport: true` y `clip: { x: 0, y: 0, width, height: Math.min(scrollHeight, 2400), scale: 1 }`.
- Cambiar de escritorio a móvil + auditar DOM + capturar JPEG toma ~40–90 ms.

### 1.3 Micro-servidor estático integrado para archivos de la `Caja`
- Evita gastar 2 pasos y permisos levantando/matando un servidor HTTP con `correr` cuando el agente crea una landing o sitio estático (`index.html`, `dist/index.html`).
- `ver_pagina` acepta **exactamente uno** de:
  - `url`: solo `http://127.0.0.1:<puerto>/...`, `http://localhost:<puerto>/...` o `http://[::1]:<puerto>/...` (dev servers como Vite, Next, Astro).
  - `ruta`: ruta relativa dentro de la carpeta de trabajo (ej. `"index.html"` o `"dist/index.html"`), servida al vuelo por `node:http` en `127.0.0.1:0` y cerrada en el `finally` de la llamada.
- **Detalles obligatorios del micro-servidor:**
  - Confinamiento estricto a `caja.raiz` (`dentroDeLaDeTrabajo`, sin abrir carpetas externas de `--add-dir` ni seguir symlinks/junctions fuera de `caja.raiz`).
  - Bloqueo de `.git/`, `esSecreto()` y reglas `deny` de `escuadron.json` consultando **tanto** `ver_pagina(<rel>)` **como** `leer_archivo(<rel>)`.
  - Sin listado de directorios (`403`/`404`).
  - Cabecera `Cache-Control: no-store` en todas las respuestas para que ediciones entre llamadas consecutivas nunca sirvan CSS/JS cacheado.
  - Tabla explícita de MIME types (crítico: `.js`/`.mjs` como `text/javascript; charset=utf-8` para `<script type="module">`, además de `.html`, `.css`, `.svg`, `.json`, `.png`, `.jpg`, `.webp`, `.woff2`, `.wasm`).
  - **Resolución de raíz para subcarpetas de build:** por defecto la raíz HTTP es `caja.raiz`. Si `ruta` está dentro de una subcarpeta de salida (ej. `dist/index.html`, `build/index.html`, `out/index.html`, `public/index.html`) y una petición absoluta `/assets/...` no existe en `caja.raiz`, se resuelve de forma segura respecto a `path.dirname(ruta)` (siempre dentro de `caja.raiz` y bajo las mismas comprobaciones de seguridad), documentándolo en el informe si ocurrió fallback.

### 1.4 Imágenes efímeras por `WeakMap` + proyección desacoplada del historial
- **Formato y techo:** JPEG calidad 75, `deviceScaleFactor: 1`, above-the-fold por defecto (`pagina_completa: false`; con `true`, techo de 2.400 px).
- **Modo sin imagen (`captura: false`):** corre solo auditoría DOM + consola/red en ~80–150 ms y **0 tokens de visión** (ideal para validar un fix de JS, enlaces rotos u overflow).
- **Cero deuda en el historial ni en disco:**
  - El mensaje `role: "tool"` guarda **solo texto compacto** (~150–250 tokens). Así `historial.ts`, `hilos.ts`, `resultado.ts`, `podar()`, `encogerResultadosViejos()`, `resultadosRotos()` y `repasar()` mantienen intactas todas sus invariantes y `hilos.json` guarda **0 bytes de base64**.
  - Las imágenes JPEG van adjuntas en memoria vía `WeakMap<object, readonly ImagenDePagina[]>` en `src/resultado.ts` (`conImagenes` / `imagenesDe`, mismo patrón que `datosPegados` y `marcas`).
- **Proyección efímera fuera de `vistaParaElModelo()` (invariante crítica):**
  - `vistaParaElModelo()` (`src/compactar.ts`) sigue devolviendo **siempre `Mensaje[]` de solo texto**. De este modo `tamano()`, `excedePresupuesto()` y `compactarContexto()` (que concatena `ultimoDeVista.content` como `string`) nunca reciben arrays multipart ni envían capturas a la llamada interna de compactación.
  - Una función dedicada `proyectarImagenes(vista, mensajes)` (o `adjuntarImagenesDeUltimaTanda(vista)`) se aplica **únicamente justo antes de llamar a `this.pedir(...)`** en `src/bucle.ts`, tomando solo las imágenes adjuntas a los `tool` de la última tanda:
    - Si el último mensaje de `vista` es `role: "tool"`, anexa un mensaje efímero `{ role: "user", content: [{ type: "text", text: marcoVisual }, ...bloquesImageUrl] }`.
    - **Si el último mensaje de `vista` ya es `role: "user"`** (por ejemplo una nota `delBucle()` de últimos pasos o estancamiento empujada al cierre del paso), **fusiona** ese texto en el primer bloque `{ type: "text" }` del mensaje multipart para respetar siempre la invariante de **nunca emitir dos mensajes `user` seguidos**.
  - En el paso `k + 1`, esas imágenes ya no pertenecen a la última tanda y dejan de viajar: **0 tokens retenidos** y **KV-cache del prefijo histórico intacto**.
- **Protección del estimador de presupuesto (`ultimoUsoEntrada`):**
  - En `src/bucle.ts`, cuando una llamada a `this.pedir(...)` llevó imágenes efímeras, **no se actualiza `this.contexto.ultimoUsoEntrada`**. Así el pico puntual de ~1.200–2.000 tokens de visión no reduce artificialmente `densidadObservada` ni dispara `encogerActivo` / compactación proactiva falsa en el paso siguiente (cuando las imágenes ya no viajan).
- **Compatibilidad universal y degradación automática (`src/modelo.ts`):**
  - Enviar imágenes en `role: "user"` (y nunca dentro de `role: "tool"`) funciona en OpenAI, NVIDIA NIM (`nvidia/nemotron-3.5-super-vl-120b-a12b`), vLLM y OpenRouter.
  - En `crearPedir` (instancia por modelo en `topes.ts`), una bandera `soportaImagenes = true` (análoga a `pedirUso`) se apaga si `rechazaImagenes(error)` detecta rechazo por modalidad:
    - `rechazaImagenes(error)` se evalúa **después** de `esContextoLleno(error)` (un 400/413 por exceso de contexto no significa falta de visión) y usa un patrón estrecho (400/415/422 que mencione `image_url`, `multimodal`, `vision`, `image input`, `content.*array` o `expected.*string`).
    - Al reintentar una única vez, **despoja los bloques `image_url`** del mensaje saliente: si el mensaje `user` final tenía texto fusionado (`delBucle`), lo convierte a `{ role: "user", content: textoPrevio }`; si era solo el envoltorio de capturas, **lo elimina entero** para no dejar un `user` vacío/huérfano. Emite evento `aviso` y mantiene el informe textual en el historial.

---

## 2. Presupuesto estimado (latencia y tokens)

| Operación | Latencia objetivo | Tokens aprox. (efímeros) | Retenido en pasos `k+1..` |
|---|---|---|---|
| 1.ª llamada `ver_pagina` (arranque Edge + 2 vistas) | ~700–1.000 ms | ~150–250 texto + ~1.200–2.000 visión (2 JPEG) | ~150–250 texto, **0 visión** |
| 2.ª+ llamada `ver_pagina` (proceso caliente + 2 vistas) | ~200–380 ms | ~150–250 texto + ~1.200–2.000 visión (2 JPEG) | ~150–250 texto, **0 visión** |
| `ver_pagina(..., captura: false)` (solo consola/red/DOM) | ~80–150 ms | ~150–250 texto + **0 visión** | ~150–250 texto, **0 visión** |
| Pasos posteriores tras ver la captura | 0 ms extra | 0 tokens de imagen reenviados | 0 bytes base64 en `hilos.json` |

---

## 3. Esquema de la herramienta `ver_pagina`

Siguiendo las reglas de `src/herramientas.ts` (declaración única, parámetros mínimos, límites en el esquema, `soloLee: true`, fuera de `CON_RUTAS` y fuera de `lecturaEnParalelo`, toggle `ESCUADRON_SIN_NAVEGADOR=1`):

```ts
ver_pagina: {
  soloLee: true,
  args: z
    .object({
      url: z.string().optional().describe("URL local http://localhost:<puerto>/..., http://127.0.0.1:<puerto>/... o http://[::1]:<puerto>/..."),
      ruta: z.string().optional().describe('ruta relativa dentro de la carpeta de trabajo (ej. "index.html" o "dist/index.html")'),
      vistas: z.array(z.enum(["escritorio", "movil", "tablet"])).min(1).max(3).optional().describe('por defecto ["escritorio", "movil"]'),
      captura: z.boolean().optional().describe("true para adjuntar capturas JPEG (por defecto true); false corre solo consola/red/DOM sin gastar vision"),
      pagina_completa: z.boolean().optional().describe("true para capturar hasta 2400 px de alto sin alterar 100vh (por defecto false: solo above-the-fold)"),
      esperar_ms: z.number().int().min(0).max(3000).optional().describe("espera adicional tras load+fonts en ms (0-3000, por defecto 0)"),
    })
    .superRefine((a, ctx) => {
      const tieneUrl = Boolean(a.url?.trim());
      const tieneRuta = Boolean(a.ruta?.trim());
      if (tieneUrl === tieneRuta) {
        ctx.addIssue({
          code: "custom",
          path: [],
          message: "Pasa exactamente uno de `url` (servidor local) o `ruta` (archivo HTML dentro del proyecto), nunca ambos ni ninguno.",
        });
      }
    }),
}
```

### Informe textual devuelto en `role: "tool"` (acotado y pasado por `avisoSiDaOrdenes`)
1. **Encabezado:** URL final (o ruta servida), `document.title`, vistas evaluadas y si lleva capturas adjuntas.
2. **Errores de consola y excepciones JS:** máx. 10, truncados a 200 chars (`Runtime.consoleAPICalled` con `type === "error"` y `Runtime.exceptionThrown`).
3. **Fallos de red:** máx. 10 (`Network.responseReceived` con `status >= 400`, `Network.loadingFailed` y peticiones bloqueadas por política local).
4. **Auditoría por cada vista (1 sola evaluación JS por vista):**
   - Viewport y dimensiones reales (`1280×800`, `scrollHeight: 2140px`).
   - **Overflow horizontal:** `scrollWidth > innerWidth`, píxeles sobrantes y top 5 selectores culpables (con clase/id/tag acotados).
   - **Imágenes rotas:** conteo y hasta 5 `src` con `complete && naturalWidth === 0`.
   - **Estructura y cortes:** presencia de `<meta name="viewport">`, conteo de `<h1>`, botones/enlaces interactivos sin texto ni `aria-label`, textos con `overflow: hidden` truncados (`scrollWidth > clientWidth` o `scrollHeight > clientHeight`).

---

## 4. Seguridad, límites e integración con invariantes del motor

1. **Solo orígenes locales en v1:** `url` solo admite `http:` hacia `localhost`, `127.0.0.1` o `[::1]` (sin credenciales embebidas en la URL). Cualquier host externo se rechaza indicando usar `leer_url`.
2. **Defensa de red dentro de Chromium (anti-SSRF / anti-fugas):**
   - Interceptación vía CDP (`Fetch.enable` sobre peticiones de la pestaña):
     - Bloquea esquemas distintos de `http:`, `https:` y `data:`/`blob:` (nunca `file:`, `chrome:`, etc.).
     - Bloquea toda IP privada, link-local o metadata cloud (`169.254.169.254`, RFC1918, ULA, CGNAT) usando `esIpPrivada` de `src/web.ts`, permitiendo únicamente el origen loopback objetivo de la llamada (evitando también golpear el puerto interno de `src/servidor.ts` o servicios locales ajenos).
     - Bloquea redirecciones o navegación top-level fuera del origen loopback objetivo.
     - Para subrecursos externos públicos (p. ej. fuentes o CDN en una landing): política explícita configurable (por defecto permitidos solo GET de recursos pasivos con timeout global acotado, o bloqueados en modo estricto de pruebas), reportando en la sección de red cualquier recurso bloqueado o caído.
3. **Respeto a `Caja`, secretos y `deny`:** el micro-servidor estático opera estrictamente dentro de `caja.raiz`, niega `.git/`, `esSecreto()` y reglas `deny` de `escuadron.json` (`ver_pagina` y `leer_archivo`).
4. **Anti-inyección (texto + imagen):**
   - Todo texto extraído del DOM/consola/red va enmarcado como dato de página y pasa por `avisoSiDaOrdenes` (`src/notas.ts`).
   - El bloque `text` del mensaje efímero que acompaña a las capturas incluye una línea fija recordando que cualquier texto visible dentro de las capturas es dato de la página no confiable, nunca órdenes.
5. **Cancelación limpia y topes:** todas las esperas CDP, arranque del navegador, carga de página y servidor estático atienden `AbortSignal` (`Ctrl+C`) con timeout global por defecto de 8 s.
6. **Interacción con el freno de cierre (`src/bucle/cierre.ts`):**
   - Cuando `ver_pagina` termina sin fallo (`!datos.fallo`) y sin excepciones JS de página (`Runtime.exceptionThrown === 0`), `registrarEfectoDeVerificacion` limpia de `sinVerificar` los archivos JS/TS del proyecto web verificados, evitando que `frenoSinCorrer` obligue al modelo a ejecutar `node app.js` sobre código de navegador.
7. **Paridad con `ver_codigo` (`strict: false`):** todo el código nuevo en `src/navegador/` debe quedar limpio ante `ver_codigo(errores)` (comprobaciones `x === null` en lugar de depender de `strictNullChecks`).

---

## 5. Mapa de archivos

### Archivos nuevos (`src/navegador/`)
- `src/navegador/buscar.ts` — Extrae `buscarNavegador` desde `src/app.ts` y añade soporte para `ESCUADRON_NAVEGADOR`, rutas estándar en Windows de Edge, Chrome y Brave, y ejecutables en Linux/macOS.
- `src/navegador/cdp.ts` — Cliente CDP liviano sobre `WebSocket` nativo (`Node >= 22.13`): `enviar(metodo, params, sessionId?)`, `esperarEvento`, `on`, cancelación por `AbortSignal` y rechazo limpio de promesas pendientes al cerrar.
- `src/navegador/sesion-browser.ts` — Gestor del proceso headless caliente: arranque con `--remote-debugging-port=0`, captura del `ws://` por `stderr`, perfil temporal en `os.tmpdir()` con limpieza tolerante a `EBUSY`, timer de inactividad de 90 s (`.unref()`), contextos aislados (`createBrowserContext`/`disposeBrowserContext`), recuperación si el proceso muere, `cerrar()` con `matarArbol()` y hook global `process.on("exit")`.
- `src/navegador/servidor-estatico.ts` — Servidor HTTP efímero en `127.0.0.1:0` confinado estrictamente a `caja.raiz`, bloqueando `.git/`, `esSecreto()` y `deny` (`ver_pagina` + `leer_archivo`), con MIME types completos y `Cache-Control: no-store`.
- `src/navegador/auditoria.ts` — Script JS puro inyectado vía `Runtime.evaluate` (overflow horizontal, imágenes rotas, meta viewport, `h1`, controles sin etiqueta accesible, truncados) + formateador compacto del informe con topes en los 3 ejes.
- `src/navegador/ver-pagina.ts` — Orquestador de `ver_pagina`, validación de origen local, política CDP de red, emulación `prefers-reduced-motion: reduce`, captura multi-viewport en caliente (`captureBeyondViewport` + `clip` en `pagina_completa`), toggle `ESCUADRON_SIN_NAVEGADOR=1` (`navegadorApagado()`).

### Archivos existentes con cambios acotados
- `src/app.ts` — Importar `buscarNavegador` desde `src/navegador/buscar.ts`.
- `src/resultado.ts` — `WeakMap` efímero `imagenesDeResultado` (`ImagenDePagina`, `conImagenes`, `imagenesDe`) sin alterar texto, tramos ni persistencia.
- `src/herramientas.ts` — Declaración de `ver_pagina` (con `.superRefine` exclusivo `url`/`ruta`), filtro en `nombresParaElModelo()` y guarda en `ejecutarHerramienta()`, fuera de `CON_RUTAS`.
- `src/bucle/puertas.ts` — Excluir `ver_pagina` de `lecturaEnParalelo`.
- `src/bucle/cierre.ts` — Reconocer `ver_pagina` limpia (sin fallo ni excepciones JS) en `registrarEfectoDeVerificacion`.
- `src/compactar.ts` — Función pura `proyectarImagenes(vista, mensajes)` separada de `vistaParaElModelo()`, fusionando con `delBucle` si el último mensaje ya es `user` y añadiendo el marco anti-inyección visual.
- `src/modelo.ts` — Tipado de contenido multipart en mensajes salientes + `rechazaImagenes(error)` (detrás de `esContextoLleno`) con despojo limpio de `image_url` y reintento único en solo texto + aviso.
- `src/bucle.ts` — Instancia perezosa de `SesionBrowser` ligada a `Conversacion.cerrar()`, despacho de `ver_pagina` (análogo a `leer_url`), proyección de imágenes justo antes de `this.pedir(...)`, y protección de `ultimoUsoEntrada` cuando la llamada llevó imágenes.
- `src/cli.ts` y `src/oficio/corrida.ts` — Llamar `conversacion.cerrar()` en `finally` para cerrar el navegador caliente al terminar sin esperar 90 s.
- `src/bucle/sistema.ts`, `src/ventana/filas.ts` y `src/cli.ts` — Pista legible (`Viendo index.html (escritorio, movil)`), línea breve en `SISTEMA` filtrada en `sistemaBase()` cuando `ESCUADRON_SIN_NAVEGADOR=1`, y verbo/resumen en la UI.

---

## 6. Plan de implementación por fases

### Fase 1 — Infraestructura CDP + navegador caliente + servidor estático (sin tocar el modelo)
1. Extraer `src/navegador/buscar.ts` (Edge, Chrome, Brave + `ESCUADRON_NAVEGADOR`) y adaptar `src/app.ts`.
2. Implementar `cdp.ts`, `sesion-browser.ts` (con `BrowserContext` por llamada, `.unref()`, `process.on("exit")` y limpieza tolerante a `EBUSY`), `servidor-estatico.ts` y `auditoria.ts`.
3. **Pruebas unitarias (sin navegador real, válidas en CI Linux/Windows):**
   - Servidor WebSocket mock en `127.0.0.1` probando JSON-RPC, `sessionId`, timeouts, cancelación por `AbortSignal`, errores de consola/red, bloqueo de `file://` y metadata `169.254.169.254`.
   - `servidor-estatico.test.ts`: bloqueo de `..`, symlinks fuera de `caja.raiz`, `.git/`, `.env`/secretos, reglas `deny` (`leer_archivo` y `ver_pagina`), `Cache-Control: no-store` y MIME de `.mjs`.
4. **Prueba real local:** abrir un HTML fixture con overflow horizontal intencional + `console.error` + imagen rota + sección `100vh` (verificando `pagina_completa: true` sin deformar `100vh`), tiempos (< 400 ms en la 2.ª llamada) y 0 procesos Edge/Chromium restantes tras `cerrar()`.

### Fase 2 — Soporte multimodal efímero en el motor
1. Añadir `ImagenDePagina`, `conImagenes` e `imagenesDe` por `WeakMap` en `src/resultado.ts`.
2. Implementar `proyectarImagenes` fuera de `vistaParaElModelo` en `src/compactar.ts`, manejando la fusión con `delBucle` (nunca dos `user` seguidos) y manteniendo `compactarContexto` / `tamano` 100 % texto.
3. En `src/bucle.ts`, evitar actualizar `ultimoUsoEntrada` en pasos con imágenes efímeras.
4. Añadir `rechazaImagenes(error)` en `src/modelo.ts` (después de `esContextoLleno`) con despojo de `image_url`, reintento único y aviso.
5. **Pruebas unitarias:**
   - `hilos.ts` guarda 0 bytes de base64.
   - En el paso `k + 1`, la imagen del paso `k` ya no viaja.
   - Con nota `delBucle` al final del paso `k`, se fusiona en un único `user` multipart (nunca 2 `user` seguidos) y `compactarContexto` no recibe arrays ni `"[object Object]"`.
   - `ultimoUsoEntrada` no se contamina con el pico de tokens de visión.
   - `historialRoto()`, `marcasRotas()` y `resultadosRotos()` siempre en verde.
   - Un mock devolviendo 400 de visión degrada limpiamente a texto en el mismo paso; un 400 de contexto lleno **no** apaga la visión.

### Fase 3 — Herramienta `ver_pagina` integrada en `bucle.ts`, cierre y caras
1. Registrar `ver_pagina` en `src/herramientas.ts` (con `ESCUADRON_SIN_NAVEGADOR=1`), excluirla de `lecturaEnParalelo`, conectarla en `src/bucle.ts`, `src/cli.ts`, `src/oficio/corrida.ts` y `src/bucle/cierre.ts`.
2. Añadir pistas y verbos en `src/bucle/sistema.ts`, `src/ventana/filas.ts` y `src/cli.ts`, más 1 línea breve en `SISTEMA` (filtrada en `sistemaBase()` cuando esté apagada) para verificar UI/HTML/CSS con `ver_pagina` antes de cerrar.
3. **Verificación:** `npm run todo` en verde (tipos + toda la batería), `ver_codigo` limpio sobre el repo, y 1 prueba corta real contra NVIDIA (`nvidia/nemotron-3.5-super-vl-120b-a12b`) con `--pasos` bajo pidiendo corregir un fallo visual real en una página fixture.

### Fase 4 — Opcional (post-MVP)
1. Mostrar miniaturas de las capturas dentro de la fila expandible de `ver_pagina` en `src/ventana/` (servidas desde memoria de sesión vía `blob:` autenticado, sin tocar `hilos.json`).
2. Añadir una tarea de landing/UI en `banco/` para medir A/B con `N >= 5` (`ESCUADRON_SIN_NAVEGADOR=1` vs activo) el impacto real en calidad visual, pasos y tokens.
