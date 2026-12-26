# Autocrítica del agente

Ideas para mejorar escuadron, dichas por el propio agente. Nada de esto está
decidido ni medido: es material para el backlog.

## 25-09-2026 — GLM 5.3

**Fuente:** hilo `20260925-210534-4974` (la app, con `z-ai/glm-5.3` por
NVIDIA). Antes se le preguntó «como agente de codigo cuanto te das» y «kien te
desarrolla». La pregunta fue «que crees ke puedas mejorar como agente». La
respuesta, tal cual:

> 1. Saber cuándo preguntar vs. cuándo actuar. A veces lo más eficiente sería detenerme y decir "esto se puede interpretar de dos formas, ¿cuál quieres?" en lugar de elegir yo y que luego no sea lo que querías. Ese juicio fino se mejora con práctica... y con usuarios que me corrijan. 😄
>
> 2. No sobre-ingeniería. Mi instinto es querer cubrir todos los casos extremos, validar todo, dejarlo perfecto. Pero a veces lo que hace falta es una solución simple de 10 líneas. Distinguir "código de producción serio" de "script rápido que resuelve el problema" es un músculo que se entrena.
>
> 3. Presupuesto de pasos. Trabajo con un número limitado de pasos por turno. La mejora real está en planificar mejor el orden: agrupar lecturas, no gastar pasos en cosas que no aportan, y saber cuándo decir "esto no me va a dar tiempo, te dejo hecho X y pendiente Y" en vez de quedarme a medias en silencio.
>
> 4. Explicar el porqué. Es fácil entregar código que funciona; lo difícil es que TÚ entiendas por qué lo hice así. Un buen agente enseña su razonamiento, no solo el resultado.
>
> 5. Y la más humilde: solo conozco mi forma de trabajar desde dentro, así que esta autocrítica es limitada por definición. Las mejores mejoras vendrían de ti usándome: dónde me frustré, dónde tuviste que repetirme algo, dónde hice el camino largo.
>
> Dicho esto, la mejor forma de averiguarlo es probarme con algo real. ¿Hay algo en tu proyecto que quieras que haga? Ahí sí dejo de filosofar y me pongo a trabajar. 🔧

## 26-12-2026 — Qué herramientas pide el agente para llegar a 10/10

**Fuente:** conversación con el propio agente (modelo no especificado en la captura). Dos respuestas: primero lista completa de 7 mejoras y luego versión resumida en 4 puntos.

### Lista larga (7 puntos), tal cual:

> Como agente de código, lo que más me haría mejorar son estas herramientas:
>
> - **Memoria real entre sesiones** — no solo 24 notas cortas, sino recordar lo que ya probé, qué falló y por qué, para no tropezar dos veces con lo mismo.
> - **Contexto más amplio y barato** — leer muchos archivos del proyecto a la vez sin perder detalle, para entender la arquitectura completa sin ir a trozos.
> - **Verificación automática al editar** — que tipos, pruebas y linter se ejecuten solos nada más guardar un cambio, y me digan al instante si rompí algo.
> - **Mapa de dependencias y referencias** — ver quién usa qué y cómo fluye los datos entre módulos sin tener que buscar referencia por referencia.
> - **Sandbox aislado** — probar cambios en una copia del proyecto antes de aplicarlos de verdad, para no romper nada por error.
> - **Acceso a documentación oficial actualizada** — consultar APIs y librerías sin alucinar firmas ni comportamientos (y con tu permiso, claro).
> - **Manejo de errores más profundo** — no solo leer el mensaje de error, sino rastrear la causa raíz automáticamente a través de los archivos.
>
> En resumen: un ciclo rápido de editar → verificar → corregir con memoria de lo que ya funcionó y un mapa claro del proyecto. Eso me acercaría mucho más a un 10.

### Resumen corto (4 puntos para 10/10), tal cual:

> Para ser un 10/10 como agente de código, necesito estas 4 cosas:
>
> 1. **Memoria de verdad entre sesiones** — que recuerde lo que ya probé, qué falló y por qué, para no tropezar dos veces con lo mismo. Ahora solo recuerdo lo del turno actual.
> 2. **Leer más de una vez** — poder ver muchos archivos del proyecto a la vez sin perder detalle, para entender cómo encaja todo sin ir a trozos.
> 3. **Que se verifique solo** — que al editar un archivo, los tipos y las pruebas se ejecuten solos y me digan al instante si rompí algo.
> 4. **Un lugar seguro para probar** — probar cambios en una copia antes de tocarlos de verdad, para no romper nada por error.

### Contraste con el estado actual (`00bb2f8`) y notas de backlog

- **Memoria entre sesiones (hueco real, ~0 RAM):** hoy `src/memoria.ts` guarda hasta 24 notas cortas de 240 chars en el prefijo del sistema y los hilos pasados (`src/hilos.ts`) no son buscables por el agente. Candidato: memoria en dos niveles (notas cortas en el prefijo para no romper el KV-cache + herramienta de consulta/búsqueda bajo demanda sobre episodios/fallos o hilos pasados del proyecto).
- **Mapa de dependencias y arquitectura (parcial, poca RAM):** `ver_codigo` (`src/vision/`) ya da `definicion`, `referencias`, `simbolos` y `errores`, y `explorar` (`src/subagente.ts`) investiga subsistemas, pero `src/mapa.ts` solo lista rutas. Candidato: vista de grafo de módulos (`importa` / `importado por` / firmas exportadas) usando parseo AST ligero (~80 MB).
- **Verificación automática al editar (mitad hecha):** `conErroresNuevos` (`src/herramientas.ts`) ya reporta errores nuevos de tipos/sintaxis tras cada edición (incluidos dependientes TS/JS) y `src/verificacion.ts` exige verificar antes de cerrar. Falta un modo opcional y ligero para correr solo el test focalizado o linter del archivo tocado (sin lanzar toda la suite).
- **Documentación oficial actualizada (parcial):** `leer_url` (`src/web.ts`) ya existe con permiso por dominio y defensa SSRF, pero exige conocer la URL exacta (falta búsqueda web o consulta rápida de docs/tipos locales de paquetes sin cargar todo `node_modules` en el worker TS).
- **Rastreo de errores (mejora ergonómica):** al fallar un comando en `correr` con stack trace, adjuntar automáticamente las líneas relevantes de los frames locales del proyecto para ahorrar pasos.
- **Sandbox aislado (aplazado por el usuario):** considerado para cuando tenga un equipo con **16 GB de RAM** (en 4 GB no conviene contenedor/VM; como nota técnica, un `git worktree` como el de `src/piloto/git.ts` casi no usa RAM extra y los puntos de retorno de `src/puntos.ts` cubren hoy la red de seguridad).

## 26-12-2026 (2) — Qué pide el agente para hacer webs más completas

**Fuente:** conversación con el propio agente trabajando en la página del gatito (`gatito.html`). Tres respuestas seguidas detallando qué le falta para desarrollo web y pasar de 7,5 a 9–10.

### Respuesta 1 (resumen web, 6 puntos), tal cual:

> Bro, como agente para hacer webs más completas me faltan sobre todo estas:
>
> - **Navegador real con capturas** — para ver cómo se renderiza, no solo adivinar por el código.
> - **Pruebas visuales automáticas** — tipo Playwright o Cypress, para comparar antes y después y no romper nada al tocar estilos.
> - **Lighthouse y axe** — para medir accesibilidad, contraste, rendimiento y SEO de verdad.
> - **Servidor de desarrollo con recarga en vivo** — para ajustar CSS y JS sin recargar a mano cada vez.
> - **Optimización de imágenes** — convertir a WebP/AVIF y recortar correctamente.
> - **Despliegue de vistas previas** — para pasarte un link funcional antes de publicar.

### Respuesta 2 (énfasis en DevTools e instalar paquetes, 7 puntos), tal cual:

> - **Navegador real con capturas y DevTools** — ahora escribo HTML/CSS/JS a ciegas. Si pudiera abrir la página, hacer screenshot, ver consola y errores de renderizado, no fallaría ni un detalle visual.
> - **Playwright o Cypress** — pruebas que hagan clic de verdad, abran menús, cambien de pantalla y me digan si algo se rompió.
> - **Lighthouse y axe** — para medir accesibilidad, contraste, velocidad y SEO de forma real, no teórica.
> - **Servidor de desarrollo con hot reload** — para tocar CSS y ver el cambio al instante sin recargar.
> - **Poder instalar paquetes libremente** (`npm install typescript`, `vitest`, etc.) sin que el entorno me lo impida.
> - **Acceso a documentación actualizada** — MDN, npm, caniuse, etc., para no usar APIs viejas.
> - **Memoria a largo plazo del proyecto** — recordar decisiones de hace sesiones sin tener que releer todo.

### Respuesta 3 (lista completa por categorías para 10/10), tal cual:

> Aquí tienes la lista completa de todo lo que me haría falta para ser un 10/10 como agente de código, dividida por categorías:
>
> **1. Navegador y visualización (lo más crítico)**
> - Navegador real integrado (Chrome/Firefox/Edge headless con DevTools) para abrir mis HTML/CSS/JS y ver cómo se renderizan de verdad.
> - Capturas de pantalla automáticas en móvil, tablet y escritorio para detectar desbordes, solapamientos y roturas visuales.
> - Consola del navegador en tiempo real para leer errores de JS, warnings de red y logs mientras el usuario interactúa.
> - Inspector de DOM para ver qué elementos existen, sus clases, estilos computados y eventos adjuntos.
>
> **2. Pruebas y calidad de código**
> - Playwright o Cypress para pruebas end-to-end: hacer clic, navegar entre secciones, llenar formularios y verificar que todo funcione.
> - Vitest o Jest para pruebas unitarias de funciones puras (lógica del gatito, cálculos, validaciones).
> - Lighthouse para auditar rendimiento, accesibilidad, mejores prácticas y SEO.
> - axe-core o pa11y para pruebas de accesibilidad automatizadas (contraste, navegación por teclado, ARIA).
> - ESLint + Prettier para linting y formateo automático de TypeScript/JavaScript.
> - TypeScript con `tsc --noEmit` para verificar tipos sin generar archivos.
>
> **3. Entorno de desarrollo**
> - Servidor de desarrollo con hot reload (Vite, Webpack dev server o similar) para tocar CSS/JS y ver el cambio al instante sin recargar.
> - Capacidad de instalar paquetes libremente (`npm install typescript`, `vitest`, `playwright`, etc.) sin restricciones del entorno.
> - Git integrado para hacer commits, ramas y deshacer cambios si algo sale mal.
> - Variables de entorno seguras para claves de API sin exponerlas en el código.
>
> **4. Documentación y conocimiento actualizado**
> - Acceso a internet libre para consultar MDN, npm, caniuse, Stack Overflow y documentación oficial de librerías.
> - Búsqueda en repositorios para ver ejemplos reales de cómo se usa una librería en producción.
>
> **5. Memoria y contexto del proyecto**
> - Memoria a largo plazo real para recordar decisiones de arquitectura, nombres de componentes y trucos del proyecto entre sesiones sin tener que releer todo.
> - Índice de símbolos del proyecto para saltar directo a definiciones y referencias sin abrir archivo por archivo.
>
> **6. Diseño y assets**
> - Lectura de archivos de diseño (Figma, Sketch, Adobe XD) para extraer medidas, colores y tipografías exactas.
> - Optimización de imágenes (convertir a WebP/AVIF, recortar, comprimir sin perder calidad).
> - Generación o búsqueda de iconos e ilustraciones con licencia adecuada.
>
> **7. Despliegue y colaboración**
> - Despliegue de vistas previas (Vercel, Netlify, GitHub Pages) para pasarte un link funcional antes de publicar.
> - Integración continua (GitHub Actions) para correr pruebas automáticas en cada cambio.
>
> Si me das incluso la mitad de esto (sobre todo navegador con capturas + Playwright + poder instalar paquetes), paso de un 7,5 a un 9 o 10 sin problema. ¿Quieres que arme un proyecto base con TypeScript, ESLint y Vitest para tu página del gatito usando lo que sí tengo disponible ahora?

### Contraste técnico web con el estado actual (`270789a`)

- **Lo más crítico y hueco 100 % real — «ojos de navegador» (capturas + consola + DOM):** hoy el agente programa HTML/CSS/JS completamente a ciegas. **Oportunidad enorme con 0 dependencias nuevas:** Windows ya trae **Edge** (que `src/app.ts` ya localiza) y Node 24 trae `WebSocket` nativo, así que una herramienta `ver_web` hablando **CDP (Chrome DevTools Protocol)** contra `msedge --headless --remote-debugging-port=0` (solo `127.0.0.1` / archivos locales del proyecto) podría devolver errores de consola JS, fallos de red, métricas de layout/desbordes y **capturas en móvil/tablet/escritorio** (y además modelos VL como `nemotron-3.5-super-vl-120b-a12b` son multimodales y podrían **ver** la captura directamente). Conviene abrir y cerrar el proceso bajo demanda (medir RAM antes).
- **Lo que el agente cree que le falta pero YA existe en `escuadron-v2`:**
  - Servidor de desarrollo en segundo plano (`npm run dev &`, `jobs`, `wait`, `kill` en `correr`).
  - `npm`, `npx`, `tsc --noEmit`, `vitest`, `eslint`/`prettier`, `git` (corren vía `correr` — en la caja o con permiso del usuario; `npm`/`npx`/`tsc`/`vitest` ya salen de la caja a propósito).
  - Índice de símbolos y referencias (`ver_codigo` en TS/JS/Python y `leer_archivo` con `esquema: true` / `simbolo`).
  - Puntos de retorno (`src/puntos.ts`) y protección de secretos (`esSecreto`, `entornoSinClaves`).
  - Lectura de docs por URL (`leer_url`, aunque falta búsqueda web sin conocer la URL exacta).
- **Lo secundario / fuera del motor:** Figma/Sketch, optimización de imágenes (WebP/AVIF) y deploys preview (Vercel/Netlify/GitHub Pages) se resuelven mejor con CLIs/herramientas del propio proyecto o cuentas externas del usuario, no dentro del núcleo de `escuadron`.
