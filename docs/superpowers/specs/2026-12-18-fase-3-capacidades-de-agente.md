# Fase 3 — Capacidades de agente «de verdad» (`escuadron-v2`)

> **Fecha:** 18-12-2026. Especificación técnica y arquitectura completa tras auditoría del código actual (`master` en `62c90fc`, con Fases 1 y 2 completas) e investigación SOTA 2025–2026.
> **Directriz explícita del usuario:** diseñar la mejor arquitectura posible de agente de código para Fase 3 **sin la restricción artificial de 4 GB de RAM**, manteniendo las garantías de ingeniería y seguridad de `escuadron-v2`: **0 dependencias de producción nuevas** (siguen siendo solo `openai`, `typescript`, `zod`), 100 % compatible con `historialRoto`, `eventosRotos`, `marcasRotas`, `resultadosRotos`, `AbortSignal`, `soloPlan`, `escuadron.json` (solo restringe), `ver_codigo` limpio sobre este repo (`strict: false`) y toggles A/B (`ESCUADRON_SIN_*`) en `medir.js`.

---

## 1. Diagnóstico de brechas tras Fases 1 y 2

Con Fase 1 (pista real al fallar edición, errores cruzados en TS, lecturas paralelas, mapa inicial) y Fase 2 (micro-compactación por épocas con histéresis de KV-cache, auto-compactación iterativa anclada, recuperación ante 400 de contexto lleno, detector de estancamiento en 2 fases), el bucle base ya es robusto. Lo que aún separa este bucle de un agente capaz de resolver features completos y bugs profundos de forma autónoma son cinco capacidades estructurales:

1. **Contaminación del contexto al investigar (`bucle.ts`):** rastrear un bug a través de 15 archivos inyecta miles de líneas de exploración en el historial principal, degrada la atención y fuerza compactaciones prematuras. Falta un **subagente de investigación aislado (`explorar`)** con presupuesto corto, herramientas solo lectura en paralelo y contexto descartable que devuelva solo un informe denso con rutas y líneas exactas.
2. **Visión estática superficial en Python (`src/vision/python.ts`, `src/lectura.ts`):**
   - `leer_archivo(esquema: true)` en `.py`/`.pyi` todavía usa una regex (`DEF_PYTHON`), vulnerable a docstrings/cadenas multilínea, sin decoradores ni rangos `desde-hasta`.
   - `ver_codigo` en Python busca referencias por nombre plano en todos los archivos: un `from pkg.mod import fn as alias` no rastrea `alias`, dos módulos con funciones homónimas se mezclan, y `definicion` con `ruta` no sigue imports locales.
3. **Cierre permisivo (`src/bucle.ts`, `src/permisos.ts`):**
   - Cualquier comando fuera de `NO_VERIFICAN` que devuelva 0 desbloquea `terminar`, incluso si el proyecto tiene una suite estándar (`npm test`, `pytest`, `npm run todo`) declarada en `escuadron.json`.
   - El agente puede dejar archivos basura/temporales (`*.tmp`, `debug_*.py`, `salida.log`, etc.) sin limpiar en el árbol de trabajo al cerrar.
4. **Sin consulta web segura y controlada (`src/web.ts`):** consultar documentación oficial o un issue hoy obliga a aprobar `curl` (fuera de la caja, con capacidad arbitraria de red/disco) o a que la persona copie y pegue texto. Falta `leer_url` de solo lectura (`GET`), con defensa SSRF completa, conversión limpia HTML → texto/Markdown, paginación/tope, permiso explícito por dominio y marco anti-inyección.
5. **Amnesia entre sesiones por proyecto (`src/memoria.ts`):** `oficio` guarda cómo trabaja un *modelo* a través de proyectos; falta una **memoria persistente por proyecto** (en `%LOCALAPPDATA%/escuadron/memoria/` o `$XDG_DATA_HOME/escuadron/memoria/`, fuera del repo) para recordar comandos de build/test verificados, trampas del repo y decisiones arquitectónicas sin pudrirse con hechos obsoletos.

---

## 2. Arquitectura de los 5 pilares

### Pilar 1 — Subagente de investigación aislado (`src/subagente.ts` + herramienta `explorar`)

**Principio:** *muchos pasos internos de lectura en contexto desechable → un solo resumen denso y verificable al contexto principal.*

- **Herramienta `explorar` (`src/herramientas.ts`):**
  - `soloLee: true` (funciona tanto en modo normal como en modo `--plan`).
  - Argumentos (`zod`):
    - `pregunta: string` — pregunta concreta o bug a rastrear.
    - `enfoque?: string` — carpeta, archivos o símbolos por donde empezar.
    - `profundidad?: "rapida" | "normal" | "profunda"` (por defecto `"normal"`):
      - `"rapida"`: 5 pasos
      - `"normal"`: 8 pasos
      - `"profunda"`: 12 pasos
  - **Restricción estricta de herramientas del subagente:** `["leer_archivo", "buscar", "listar", "ver_codigo"]` (sin `ver_codigo` si `ESCUADRON_SIN_VISION=1`). Jamás recibe herramientas de escritura, `correr`, `plan`, `terminar`, `leer_url`, `memoria` ni `explorar` (sin recursión).
  - **Soporte limpio de subconjunto de herramientas en `Pedir` (`src/modelo.ts`, `src/bucle.ts`):**
    - `Pedir` acepta `herramientas?: readonly NombreDeHerramienta[]` en su contexto.
    - `esquemaParaElModelo(maxTokens, conPermiso, soloNombres?)` filtra al subconjunto pedido; `crearPedir` cachea por clave para preservar rendimiento y **KV-cache estable del subagente** (prompt de sistema + herramientas fijos en todo el mini-bucle).
- **Aislamiento total del estado del padre:**
  - El subagente usa una vista solo lectura de `Caja` (`Caja.leerArchivo(..., { sinApuntar: true })`): **nunca modifica `this.caja.leidos` ni `this.caja.tocados`** del agente principal (así el padre no puede sobreescribir a ciegas un archivo que solo leyó el subagente).
  - Respeta `escuadron.json` `deny` (`reglaQueBloquea`) y **no sale de la carpeta de trabajo** (rechaza rutas de fuera sin interrumpir con diálogos de permiso).
  - Dentro del subagente, todas las herramientas pedidas en un paso corren **en paralelo** (`Promise.all`), respetando `AbortSignal`.
  - Desde el agente principal, múltiples llamadas a `explorar` en la misma tanda pueden correr **en paralelo** (ej. investigar frontend y backend a la vez) porque son puras y aisladas.
- **Cierre determinista, presupuesto y contabilidad:**
  - El subagente termina en cuanto responde texto sin llamadas a herramientas (sin desperdiciar un paso en `terminar`).
  - En el penúltimo/último paso inyecta una instrucción de síntesis sin herramientas; si el modelo aun así pide herramientas en el paso límite, ejecuta una síntesis final (o fallback extractivo determinista listando archivos y hallazgos inspeccionados) para garantizar que el padre siempre reciba señal útil.
  - **Tope de salida:** `TOPE_RESUMEN_EXPLORAR = 6_000` caracteres (~1.500 tokens máximo; el prompt instruye ~400–600 tokens con rutas y líneas exactas `archivo:linea`).
  - **Seguridad:** tanto los resultados internos como el resumen final pasan por `avisoSiDaOrdenes` (`notas.ts`).
  - **Contabilidad y cancelación:** cada petición del subagente suma su `uso` al `Contador` del turno padre y recibe `opciones.senal` (`AbortSignal`); los eventos `trozo`/`pensando`/`preparando` internos se suprimen para no ensuciar la UI principal.
  - **Toggle A/B:** `ESCUADRON_SIN_EXPLORAR=1` (`explorarApagado()`).

---

### Pilar 2 — Visión Python con AST real, esquema AST y resolución de imports locales (`src/vision/python.ts`, `src/vision/vision.ts`, `src/caja.ts`)

1. **`leer_archivo(esquema: true)` respaldado por AST de Python:**
   - Nueva función `esquemaPythonAst(ruta, opciones?)` en `src/vision/python.ts` (ejecuta Python aislado `-I -S -B -X utf8`, `cwd: AQUI`, entorno mínimo sin claves, plazo corto).
   - Devuelve declaraciones reales con rangos exactos `desde-hasta` (incluyendo decoradores `@dataclass`, `@property`, etc.), jerarquía de clases/métodos, funciones `async`, constantes de módulo y `TypeAlias`, **100 % inmune a docstrings, comentarios y cadenas multilínea**.
   - `Caja.esqueleto` usa `esquemaPythonAst` para `.py`/`.pyi` (tanto con `esquema: true` como en el auto-índice de archivos grandes). Si Python no está disponible o el archivo tiene `SyntaxError`, cae de forma transparente al fallback de `lectura.esquema` avisando del error de sintaxis si lo hubo.
2. **Resolución estática de imports locales en `VisionPython` (`src/vision/python.ts`):**
   - Índice de módulos del proyecto construido a partir de `raiz` (y `src/` si existe layout `src/`):
     - Mapea `pkg/mod.py` → `pkg.mod`, `pkg/__init__.py` → `pkg`, `src/pkg/mod.py` → `src.pkg.mod` y `pkg.mod`.
   - Análisis de imports por archivo (incluidos `if TYPE_CHECKING:` y `try:`):
     - Absolutos: `from pkg.mod import fn`, `from pkg.mod import fn as alias`, `import pkg.mod`, `import pkg.mod as m`, `from pkg.mod import *`.
     - Relativos: `from .mod import fn`, `from ..utils import helper`, `from . import mod as m`.
     - **Cadena de re-exports transitivos** (con guarda de ciclos, profundidad ≤ 6): `app.py` (`from pkg import fn`) → `pkg/__init__.py` (`from .mod import fn`) → `pkg/mod.py` (`def fn`).
   - **Bajada real de falsos positivos en `referencias`:**
     - **Símbolos de módulo (`!miembro`):**
       - En `de_archivo`: usos locales no sombreados por parámetros/definiciones locales.
       - En otros archivos: solo si importan `(de_archivo, nombre)` (directo o re-exportado, siguiendo **alias** `as f`!), importan el módulo `de_archivo` (rastreando `m.fn` / `pkg.mod.fn`), o hacen `from ... import *` sobre `de_archivo`. Archivos no relacionados con un homónimo local quedan **excluidos**.
     - **Miembros de clase (`miembro`):**
       - Excluye definiciones homónimas de otras clases no relacionadas (ej. `Factura.total` ya no se cuenta como referencia de `Carrito.total`), excluye `self.m` / `cls.m` dentro de clases no relacionadas que definen su propio `m`, y excluye archivos que importan exclusivamente otra clase homónima de otro módulo. Mantiene `Clase.metodo`, subclases, instancias y accesos duck-typed plausibles.
   - **Resolución de `definicion` a través de imports locales y rutas de módulo:**
     - `ver_codigo(que: "definicion", simbolo: "alias", ruta: "app.py")` resuelve el import local en `app.py` hacia el archivo donde realmente se define (`pkg/mod.py`), incluso a través de alias y re-exports en `__init__.py`.
     - `ver_codigo(que: "definicion", simbolo: "pkg.mod.fn")` desambigua por ruta de módulo completa (`a/utils.py` vs `b/utils.py`).
3. **Worker persistente de Python (sin límite artificial de 4 GB RAM):**
   - `VisionPython` mantiene un proceso hijo persistente (protocolo NDJSON línea a línea por stdin/stdout) con caché de AST por `(ruta, mtime_ns, size)`, reinicio automático ante fallo/timeout/corte y cierre limpio por inactividad (`reposoMs`, por defecto 60 s) o `cerrar()` al acabar el turno.

---

### Pilar 3 — Verificación de cierre más estricta y útil (`src/verificacion.ts`, `src/permisos.ts`, `src/bucle.ts`)

1. **Comando de verificación del proyecto en `escuadron.json` (`"verificar"`):**
   - `Reglas` (`src/permisos.ts`) añade `verificar: string | null` (validado: 1 línea, ≤ 200 chars, sin caracteres de control ni `pareceInyeccion`, y no contradictorio con `permisos.deny`).
   - **Invariante de seguridad preservado:** `"verificar"` **nunca** se auto-ejecuta ni amplía `PERMITIDOS`; es exclusivamente una **restricción de cierre** que exige que el agente corra ese comando por `correr` (sujeto a lista blanca, `deny`, caja y permisos de usuario) y obtenga salida 0 tras su último cambio.
   - Se anuncia en `sistemaDelTurno` (para no perder un paso descubriéndolo tarde) y en `FichaDeCarpeta.verificar`.
   - Coincidencia inteligente (`comandoCumpleVerificacion(ejecutado, requerido)`): compara cadenas normalizadas por espacios o segmentos de una línea encadenada (`&&` / `;`), permitiendo ej. `npm run tipos && npm test` para cumplir `"verificar": "npm test"`.
   - Si tras editar archivos se intenta cerrar sin haber pasado `reglas.verificar` con salida 0 (aunque haya corrido otro comando menor): frena una vez indicando el comando exacto; si insiste al segundo intento, emite `aviso` claro al usuario antes de `fin`.
2. **Revisión de `git status` al intentar cerrar (`src/verificacion.ts`):**
   - Al empezar un turno (solo si `estaEnGit(raiz)` y `plazoGitMs > 0`, con `core.fsmonitor=false` y `entornoSinClaves()`), toma una foto ligera de los archivos sin rastrear previos (`?? `) para **jamás culpar al agente por archivos que el usuario ya tenía antes del turno**.
   - Al intentar cerrar tras trabajar (`trabajando === true`), compara los nuevos archivos sin rastrear contra la foto inicial y detecta archivos temporales/basura (`esBasuraTemporal`: `.tmp`, `.temp`, `.bak`, `.orig`, `.rej`, `.swp`, `.swo`, `.log`, `.out`, `.pid`, `.pyc`, `.pyo`, `.tsbuildinfo`, `*~`, `.DS_Store`, `Thumbs.db`, prefijos `tmp_`/`temp_`/`debug_`/`scratch`/`basura`/`repro_`, carpetas `tmp/`/`.tmp/`/`.borrador/`/`__pycache__/`, y artefactos sueltos creados solo por `correr` fuera de `caja.tocados`).
   - Si detecta basura nueva y quedan pasos (`maxPasos - paso >= 2`), frena **una vez** pidiendo limpiarla con `borrar` (o confirmar por qué se queda). Al cerrar igualmente, emite un `aviso` visible a la persona listando los archivos dejados atrás.
   - Toggle: `ESCUADRON_SIN_VERIFICACION_GIT=1`.

---

### Pilar 4 — Lectura web controlada (`src/web.ts`, herramienta `leer_url`, permisos en `bucle.ts`/`sesion.ts`/`cli.ts`/`ventana.ts`)

1. **Defensa en profundidad contra SSRF y abuso de red (`src/web.ts`):**
   - Solo `http:` y `https:`; rechaza credenciales embebidas en la URL (`user:pass@`).
   - Resolución DNS previa (`dns.lookup(host, { all: true })`) + validación IPv4/IPv6 (incluyendo IPv4-mapped IPv6 `::ffff:...`): bloquea loopback (`127.0.0.0/8`, `::1`, `localhost`, `*.localhost`), RFC1918 (`10/8`, `172.16/12`, `192.168/16`), link-local/metadata (`169.254/16`, `fe80::/10`), CGNAT (`100.64/10`), `0.0.0.0/8`, ULA (`fc00::/7`), multicast (`ff00::/8`).
   - **Redirecciones manuales (`redirect: "manual"`, máx. 5):** re-valida esquema y SSRF en cada salto, y **bloquea saltos a otro dominio** distinto al aprobado por el usuario (informando la URL destino para que el modelo la pida explícitamente y la persona decida).
   - Solo `GET`, sin cookies ni claves del entorno, timeout 15 s enlazado a `AbortSignal`, tope estricto de descarga por streaming (`TOPE_BYTES_WEB = 2 * 1024 * 1024`), lista blanca de `Content-Type` textuales (`text/*`, `application/json`, `application/xml`, `application/xhtml+xml`, `application/javascript`, `application/yaml`, `application/toml`).
2. **Conversor limpio HTML → texto estructurado (`htmlATexto`, 0 dependencias):**
   - Extrae `<title>`.
   - Elimina subárboles no informativos (`<script>`, `<style>`, `<noscript>`, `<svg>`, `<template>`, `<iframe>`, `<canvas>`, `<head>`, comentarios HTML `<!-- ... -->`) y boilerplates (`<nav>`, `<footer>`, `<aside>`) cuando existe `<main>`/`<article>` sustancial.
   - Preserva estructura útil para código: encabezados (`#`–`######`), bloques `<pre><code>` con sangría intacta, inline `` `code` ``, listas `-`, tablas con `|`, enlaces legibles.
   - Decodifica entidades HTML (nombradas, decimales y hex), elimina caracteres invisibles/bidi de control (`\u202E`, etc.), aplica tope de caracteres (`TOPE_CARACTERES_WEB = 24_000`) con paginación `desde` y marco obligatorio de dato externo + `avisoSiDaOrdenes` de `notas.ts`.
3. **Flujo de permisos integrado de extremo a extremo:**
   - Nueva variante `herramienta: "web"` en `PeticionDePermiso` y `web?` en `EventoDeSesion("permiso")`.
   - Orden en `bucle.ts`: `escuadron.json` `deny` (con `sujetosDe` mirando `"url"`) → sin `opciones.permiso` se rechaza cleanly → si el dominio ya fue aprobado `"siempre"` en esta conversación (`dominiosAprobados`), pasa → si no, pregunta a la persona en terminal (`cli.ts`) y en ventana (`ventana.ts`) con foco en «No abrir» y opción de aprobar ese dominio durante la conversación.
   - Toggle: `ESCUADRON_SIN_WEB=1`.

---

### Pilar 5 — Memoria persistente por proyecto (`src/memoria.ts`, herramienta `memoria`, integración en `bucle.ts`/`cli.ts`/`app.ts`)

1. **Almacenamiento fuera del repo, separado de `oficio`:**
   - Carpeta: `%LOCALAPPDATA%\escuadron\memoria\` en Windows, `$XDG_DATA_HOME/escuadron/memoria/` (o `~/.local/share/escuadron/memoria/`) fuera de Windows.
   - Clave de proyecto: SHA-256 (16 hex) de la ruta real normalizada (`realpath` o `resolve`, minúsculas en Windows), guardando `proyecto: raiz` dentro del JSON para inspeccionabilidad.
2. **Esquema estructurado anti-obsolescencia (`zod` estricto en lectura y escritura):**
   - Categorías: `"comando" | "trampa" | "arquitectura" | "entorno"`.
   - Cada nota: `{ id, categoria, texto (≤ 240 chars), ancla? (ruta relativa verificada contra disco al cargar!), actualizado (ISO), origen ("agente" | "automatico" | "usuario") }`.
   - Si una nota tiene `ancla` y el archivo ya no existe en disco, al inyectarla en el sistema se marca `[verificar: ya no existe <ancla>]` para que el agente la actualice o borre en lugar de confiar en un dato caducado.
   - **Topes y seguridad:** `MAX_NOTAS_MEMORIA = 24`, `TOPE_MEMORIA_SISTEMA = 2_400` chars, `TOPE_ARCHIVO_MEMORIA = 64 KB`, escrituras atómicas (`tmp` + `rename`), rechazo de caracteres de control/bidi, rechazo de `pareceInyeccion`, y **rechazo de patrones de secretos/tokens** (`sk-`, `ghp_`, `nvapi-`, `Bearer`, `BEGIN ... KEY`, etc.).
3. **Herramienta `memoria` + aprendizaje pasivo de comandos verificados + CLI:**
   - Herramienta `memoria`: `accion: "guardar" | "borrar" | "listar"` (en modo `--plan` solo permite `"listar"`; no toca archivos del proyecto ni crea puntos de retorno).
   - Al cerrar un turno con éxito (`fin`), si `almacenDeMemoria` está activo y se verificó con salida 0 un comando estándar de test/build/tipo del proyecto, se puede registrar automáticamente (origen `"automatico"`, sin pisar notas `"agente"` ni `"usuario"`).
   - Inyección opt-in en `Conversacion(..., almacenDeMemoria)` (por defecto `null` para pruebas aisladas; conectada en `cli.ts` y `app.ts` salvo `ESCUADRON_SIN_MEMORIA=1`).
   - Banderas CLI para control del usuario: `--memoria` (ver notas del proyecto) y `--olvidar-memoria` (borrar memoria del proyecto).

---

## 3. Mapa de archivos y cambios

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `src/vision/python.ts` | Modificar | Worker persistente NDJSON + caché AST + `esquemaPythonAst` + resolución de imports locales/relativos/alias/re-exports en `usos` y `resolverImport`. |
| `src/vision/lenguaje.ts` | Modificar | Opcional `resolverImport?` y `modulo` en `Declaracion` / `Lenguaje`. |
| `src/vision/vision.ts` | Modificar | Uso de `resolverImport` en `definicion`, desambiguación por módulo punteado (`pkg.mod.fn`), actualización de mensajes de referencias Python. |
| `src/caja.ts` | Modificar | `esqueleto` usa AST Python para `.py`/`.pyi` con fallback; `leerArchivo` soporta `sinApuntar` para subagente aislado. |
| `src/verificacion.ts` | Crear | Foto de `git status --porcelain=v1 -uall`, detección de basura/temporales nuevos (`esBasuraTemporal`, `basuraNueva`), y `comandoCumpleVerificacion`. |
| `src/permisos.ts` | Modificar | Campo `"verificar"` validado en `escuadron.json`; `sujetosDe` soporta `"url"` para `leer_url`. |
| `src/memoria.ts` | Crear | Almacén persistente por proyecto fuera del repo, validación anti-inyección/anti-secretos, verificación de anclas y formateo para el sistema. |
| `src/web.ts` | Crear | `validarUrlPublica` (anti-SSRF DNS + IPv4/IPv6), `leerUrl` (redirect manual, tope bytes/tiempo, content-type), `htmlATexto` limpio, paginación y marco anti-inyección. |
| `src/subagente.ts` | Crear | Mini-bucle aislado `ejecutarExplorar`, herramientas solo lectura en paralelo, síntesis al agotar pasos, contabilidad de tokens y `AbortSignal`. |
| `src/herramientas.ts` | Modificar | Declarar `explorar`, `leer_url` y `memoria`; `esquemaParaElModelo(..., soloNombres?)`; toggles `ESCUADRON_SIN_*`. |
| `src/modelo.ts` | Modificar | Soportar `contexto.herramientas` con caché de esquemas en `crearPedir`. |
| `src/bucle.ts` | Modificar | Integrar `explorar` (con paralelismo y `Contador`), `leer_url` (permiso por dominio), `memoria` (carga + herramienta + registro automático), `verificacion` (`git status` + `reglas.verificar`). |
| `src/eventos.ts` | Modificar | `permiso.web`, `FichaDeCarpeta.verificar`. |
| `src/sesion.ts` | Modificar | Reenviar `permiso.web` (permiso de dominio por conversación, como `fuera`). |
| `src/ventana/filas.ts` | Modificar | `VERBOS` y `resumenDeRacha` para `explorar`, `leer_url`, `memoria`. |
| `src/ventana/espera.ts` | Modificar | `queHace` para `explorar`, `leer_url`, `memoria`. |
| `src/ventana/ventana.ts` | Modificar | Diálogo `preguntarWeb` con URL copiable y foco en «No abrir». |
| `src/cli.ts` | Modificar | Conectar `almacenDeMemoria`, `--memoria` / `--olvidar-memoria`, `preguntaDeWeb`. |
| `src/app.ts` | Modificar | Conectar `almacenDeMemoria` en las conversaciones de la ventana. |
| `medir.js` | Modificar | Cabecera A/B con `ESCUADRON_SIN_EXPLORAR`, `ESCUADRON_SIN_MEMORIA`, `ESCUADRON_SIN_WEB`. |

---

## 4. Plan de ejecución (TDD + commits atómicos)

Cada pilar se implementa con pruebas en rojo primero, verificación de roturas a propósito, `npm run todo` en verde y 1 commit local limpio (sin `git push` hasta confirmación del usuario):

1. **Commit 1:** Spec completo de Fase 3 (`docs/superpowers/specs/2026-12-18-fase-3-capacidades-de-agente.md`).
2. **Commit 2:** Visión Python AST (`esquema: true` por AST, resolución de imports locales/relativos/alias/re-exports en `referencias` y `definicion`, worker persistente).
3. **Commit 3:** Verificación de cierre estricta (`src/verificacion.ts`, `git status` anti-basura y `"verificar"` en `escuadron.json`).
4. **Commit 4:** Memoria persistente por proyecto (`src/memoria.ts`, herramienta `memoria`, inyección en `bucle.ts`, CLI `--memoria`/`--olvidar-memoria`).
5. **Commit 5:** Lectura web controlada (`src/web.ts`, herramienta `leer_url`, SSRF, `htmlATexto`, permisos `web` en `bucle.ts`/`sesion.ts`/`cli.ts`/`ventana.ts`).
6. **Commit 6:** Subagente de investigación aislado (`src/subagente.ts`, herramienta `explorar`, subconjunto de herramientas en `modelo.ts`, paralelismo y UI en `filas.ts`/`espera.ts` + `medir.js`).
7. **Commit 7:** Verificación integral (`npm run todo`, `npm run construir`, `ver_codigo` limpio sobre este repo) y actualización de `handoff.md`.
