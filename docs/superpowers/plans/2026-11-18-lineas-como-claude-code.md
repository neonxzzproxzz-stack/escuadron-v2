# Líneas como Claude Code: plan

> Se ejecuta en esta misma sesión (el usuario: «hazlo»), tarea a tarea, sin subagentes.

**Objetivo:** las herramientas del hilo pasan de tarjetas a líneas grises que se despliegan, con brillo mientras corren, y la letra de la ventana sube un punto.

**Cómo:** la frase de cada línea sale de una función pura nueva en `filas.ts` (con pruebas); `ventana.ts` monta la línea y un cuerpo para lo de dentro; el aspecto entero, en `estilo.css`.

**Diseño:** `docs/superpowers/specs/2026-11-18-lineas-como-claude-code-design.md`.

## Restricciones

- La ventana sin `innerHTML` y sin APIs de Edge (CLAUDE.md); todo texto con `textContent`.
- Toda regla del oscuro nombra también a Espejo (`:root:is([data-tema="oscuro"], [data-tema="espejo"])`, lo vigila `aspecto.test.ts`).
- Animar solo `background-position`, `transform` y `opacity`; nada con `prefers-reduced-motion`.
- Tamaños: `--t-cuerpo` 0.9375rem (15 px), `--t-menor` 0.875rem (14), `--t-meta` 0.8125rem (13); la prosa con `line-height: 1.65`.

## Lo que más puede fallar sin que lo vea una prueba

1. Una ruta o una descripción larga a 390 px: la línea se corta con «…», sin scroll horizontal.
2. `prefers-reduced-motion`: el texto que corre se lee (no transparente) y quieto.
3. Un turno cortado con una herramienta corriendo: la línea deja de brillar y dice «falló».
4. Un hilo reabierto o una ventana recargada: las líneas, iguales, sin brillo pegado.
5. Los tres temas: en Espejo el vidrio va en los recuadros de dentro; en el oscuro el brillo es blanco.

---

### Tarea 1: la frase de una línea (`filas.ts`)

**Archivos:** `src/ventana/filas.ts`, `pruebas/filas.test.ts`.

**Produce:** `carpetaDicha(pista: string): string` y
`partesDeLinea(h: { nombre: string; pista: string; descripcion?: string }, estado: EstadoDeFila, nuevo: boolean): { verbo: string | null; objeto: string; codigo: boolean }`.

- [x] Pruebas en rojo: `carpetaDicha` da «la carpeta» con `.`, `./`, `.\`, `` y espacios, y deja `src` igual; la frase de grupo con `listar(".")` dice «listó la carpeta»; `partesDeLinea` de `leer_archivo` → `{ verbo: "Leyó", objeto: ruta, codigo: false }` (y «Leyendo» corriendo, «Leer» al fallar); de `listar(".")` → objeto «la carpeta»; de `correr` con descripción → `{ verbo: null, objeto: descripción, codigo: false }`; sin ella → `{ verbo: null, objeto: comando, codigo: true }`; `escribir_archivo` nuevo → «Creó».
- [x] Código: `carpetaDicha` en `fraseDe` (listados) y `partesDeLinea` sobre `verbo`.
- [x] `npx vitest run pruebas/filas.test.ts` en verde; romper cada función a propósito y verla en rojo.

### Tarea 2: la línea en el DOM (`ventana.ts`)

**Archivos:** `src/ventana/ventana.ts`.

**Consume:** `partesDeLinea`.

- [x] `herramienta`: `summary` = `.herramienta-linea` (`.herramienta-nombre` + `.herramienta-ruta`, o `$ ` y el comando con `.es-comando`), `.herramienta-cuentas` (al acabar), `.herramienta-meta`, copiar (comandos). Lo de dentro va a `.herramienta-cuerpo` (recuadro del comando, diff, salida). Fuera `.herramienta-marca` y sus iconos.
- [x] `marcar`: cambia el verbo con `partesDeLinea`, sin icono; las cuentas entran animadas.
- [x] `pensando`: `data-vivo` mientras piensa; `cerrarPensamiento` lo quita.
- [x] `npm run tipos` en verde.

### Tarea 3: el aspecto (`estilo.css`)

**Archivos:** `src/ventana/estilo.css`.

- [x] Tamaños de `:root` y la prosa (restricciones).
- [x] `.herramienta`: sin caja; `summary` en línea del ancho de su texto; verbo `--tinta-3`, objeto `--tinta-2` en `--letra` (comando sin descripción en `--mono`), al pasar se aclaran; la flecha detrás, gira 90° al abrir.
- [x] Brillo: `.herramienta[data-estado="corriendo"] .herramienta-linea`, `.pensamiento[data-vivo] summary` y `.racha:has(.herramienta[data-estado="corriendo"]) > .racha-resumen .racha-texto`, con el `brillo` de la línea de actividad; quieto y legible con `prefers-reduced-motion`.
- [x] `.racha-resumen` y `.pensamiento summary` con la misma flecha detrás; `.racha-cuerpo` con raya a la izquierda; `.pensamiento-texto` alineado con ella.
- [x] `.nota` y `.actividad` sin la sangría de las tarjetas (empiezan donde la prosa).
- [x] Espejo: el vidrio sale de `.herramienta` y va a `.herramienta-cuerpo > :is(.terminal, .cambio, .herramienta-salida)`.

### Tarea 4: verlo y cerrarlo

- [x] `npm run construir`; la app con `--sin-ventana` y un proveedor de mentira que lea, liste, corra un comando lento, edite y falle; capturas con Chromium en los tres temas, a 1280 y 390 px, con `prefers-reduced-motion`, y recargando.
- [x] `npm run todo` en verde.
- [x] `handoff.md` y, si cambia una regla, `CLAUDE.md`; commit.
