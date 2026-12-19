# Pulido post-Fase 3 (hallazgos de pruebas reales en Windows)

Fecha: 2026-12-18  
Estado base verificado: `master` en `ab8f8a9` — los 5 pilares de Fase 3 (`explorar`, Python AST + imports locales, `verificar` + `git status` anti-basura, `leer_url` con SSRF/permisos y `memoria` persistente) pasaron **369/369 pruebas en Windows** y fueron validados en vivo en Edge contra NVIDIA (`nemotron-3-ultra-550b-a55b` y `nemotron-3.5-super-vl-120b-a12b`).

Este documento recoge únicamente lo que quedó por pulir a partir de lo observado en esas corridas reales, ordenado por impacto.

---

## 1. Prioridad alta — `leer_url`: búsqueda interna (`buscar`) y caché corta por URL

**Evidencia medida en vivo (Windows + Edge):**
- Consulta real: `https://nodejs.org/api/fs.html` (~273.000 caracteres) buscando `fs.writeFileSync`.
- Como `leer_url` solo pagina linealmente con `desde`, el agente tuvo que dar **10 pasos** y gastar **447.833 tokens** (444.830 entrada, 307.856 caché) recorriendo la página bloque por bloque hasta llegar a la sección Synchronous API, re-descargando la misma URL en cada paso.

**Mejora propuesta:**
- **Parámetro opcional `buscar?: string` en `leer_url`** ([src/web.ts](../../../src/web.ts), [src/herramientas.ts](../../../src/herramientas.ts), [src/bucle.ts](../../../src/bucle.ts)):
  - Búsqueda insensible a mayúsculas sobre el texto ya convertido (`htmlATexto`).
  - Devuelve hasta 5 coincidencias no solapadas con ~600–800 caracteres de contexto alrededor de cada una y su offset exacto `desde` (para poder leer más alrededor si hace falta).
  - Si no hay coincidencias, lo dice claramente y muestra la cabecera/índice inicial de la página.
- **Caché LRU corta en memoria por URL** ([src/web.ts](../../../src/web.ts)):
  - TTL de 5 minutos, máximo 10 URLs normalizadas.
  - Al paginar con `desde` o buscar con `buscar` sobre la misma URL dentro del mismo turno/conversación, no repite la descarga HTTP ni la conversión HTML→texto.
  - La puerta de permiso por dominio y la validación SSRF siguen intactas.

**Impacto esperado:** pasar consultas en documentación larga de ~10 pasos / 447k tokens a **1–2 pasos / ~20k tokens**.

**Pruebas a añadir** ([pruebas/web.test.ts](../../../pruebas/web.test.ts)):
- `buscar` encuentra texto en medio de un documento largo y devuelve sus offsets `desde`.
- `buscar` sin coincidencias informa limpiamente sin fallar.
- Dos lecturas seguidas de la misma URL (distinto `desde` o distinto `buscar`) hacen **1 sola petición HTTP** gracias a la caché (verificado con contador en servidor local de prueba).

---

## 2. Prioridad alta — `explorar`: menos tokens y corte limpio del informe

**Evidencia medida en vivo (Windows + Edge):**
- Investigación real sobre cierre de turno y compactación de contexto (`src/bucle.ts`, `src/compactar.ts`, `src/historial.ts`, `src/sesion.ts`).
- El subagente funcionó con gran precisión (25+ rutas y líneas exactas), pero consumió **390.463 tokens** (381.714 entrada, 273.168 caché) porque leyó tramos muy largos de `src/bucle.ts` (3.100 líneas), y el informe tocó `TOPE_RESUMEN_EXPLORAR` (6.000 caracteres) recortándose al final.

**Mejora propuesta** ([src/subagente.ts](../../../src/subagente.ts)):
- Reforzar `SISTEMA_SUBAGENTE`:
  - En archivos grandes (>300 líneas), pedir `leer_archivo(..., esquema: true)` o `buscar` primero y luego leer ventanas cortas (`desde`/`hasta` de ~80–120 líneas) en lugar de bloques completos de 800 líneas.
  - Pedir síntesis compacta (listas cortas `ruta:linea — dato` en vez de tablas largas repetitivas) para no tocar el tope de 6.000 caracteres.
- **Corte limpio por salto de línea** al aplicar `TOPE_RESUMEN_EXPLORAR`:
  - Buscar el último `\n` dentro del último 20 % antes del tope para no partir una línea o tabla por la mitad.
- **Opcional (UX estilo Claude Code):** emitir un evento ligero de progreso mientras `explorar` corre (ej. `Explorando · paso 3/8 (4 archivos)`) para mostrar actividad viva en la barra de espera ([src/ventana/espera.ts](../../../src/ventana/espera.ts)) durante investigaciones de 15–30 s.

**Pruebas a añadir** ([pruebas/subagente.test.ts](../../../pruebas/subagente.test.ts)):
- Un informe mayor que `TOPE_RESUMEN_EXPLORAR` se recorta en salto de línea limpio cuando existe uno cercano al tope.

---

## 3. Prioridad media — Textos naturales en la ventana para herramientas de Fase 3

**Evidencia vista en vivo (Windows + Edge):**
- En los grupos plegados salió **`Usó explorar`**, **`Usó leer_url`** y **`Usó memoria`** porque las 3 herramientas caen en el `default` (`{ es: "otras" }`) de `resumenDeRacha` en [src/ventana/filas.ts](../../../src/ventana/filas.ts).
- En la fila interna de `memoria` salió **`Actualizada memoria guardar npm-cmd-windows`**, duplicando la acción (*Actualizada* + *guardar*).

**Mejora propuesta** ([src/ventana/filas.ts](../../../src/ventana/filas.ts)):
- Añadir casos específicos en `Hecho`, `resumenDeRacha` y `fraseDe`:
  - `explorar` → `exploró el proyecto` (1) / `hizo N exploraciones` (varias).
  - `leer_url` → `consultó <dominio>` (1 URL, extrayendo el hostname de la pista) / `consultó N páginas` (varias).
  - `memoria` → `consultó la memoria` (si solo `listar`) / `actualizó la memoria` (si `guardar` o `borrar`).
- Limpiar `partesDeLinea` para `memoria` según el prefijo de la pista (`guardar <id>` → `Guardado en memoria` + `<id>`, `borrar <id>` → `Borrado de memoria` + `<id>`, `listar` → `Consultada memoria`), evitando la redundancia `Actualizada memoria guardar ...`.

**Pruebas a añadir** ([pruebas/filas.test.ts](../../../pruebas/filas.test.ts)):
- `resumenDeRacha` produce frases naturales para `explorar`, `leer_url` (1 y varias URLs) y `memoria` (`listar` y `guardar`/`borrar`).
- `partesDeLinea` formatea limpiamente las 3 acciones de `memoria` sin duplicar verbo.

---

## 4. Prioridad baja — Detalles menores y mediciones pendientes

- **Aviso duplicado al hacer clic en «Nueva conversación» durante un turno:**
  - En la prueba de `gatito.html` apareció dos veces seguidas `! Hay un turno en marcha: detenlo antes de empezar otra conversacion.` (comportamiento preexistente en `src/ventana/ventana.ts`; se puede deduplicar o deshabilitar el botón mientras `ocupada`).
- **Alineación de `CLAUDE.md` con el criterio actual de RAM:**
  - `CLAUDE.md` aún menciona la restricción de 4 GB de RAM en su cabecera; confirmar con el usuario si desea actualizar esa línea ahora que Fase 3 eliminó esa restricción artificial.
- **Medición A/B real en `medir.js` (gasta API):**
  - Correr comparativa con y sin `ESCUADRON_SIN_EXPLORAR=1`, `ESCUADRON_SIN_MEMORIA=1` y `ESCUADRON_SIN_WEB=1` para medir con datos reales el impacto en aciertos, pasos y tokens.
- **Limpieza local del usuario (fuera de Git):**
  - En el repo local de Windows quedaron archivos sin rastrear de pruebas anteriores (`gatito.html`, `tope.txt`, `tope3.txt` y una copia local de `docs/superpowers/plans/2026-11-16-herramientas-y-motor.md`) que pueden borrarse cuando no se necesiten.

---

## Orden sugerido de ejecución

1. **Bloque 1 (`leer_url`: `buscar` + caché LRU)** + pruebas en `pruebas/web.test.ts`.
2. **Bloque 2 (`explorar`: prompt de lecturas cortas + corte limpio por línea)** + prueba en `pruebas/subagente.test.ts`.
3. **Bloque 3 (`filas.ts`: frases naturales de racha y fila limpia de `memoria`)** + pruebas en `pruebas/filas.test.ts`.
4. Correr `npm run todo && npm run construir` y verificar `ver_codigo` limpio sobre todo `src/`.
