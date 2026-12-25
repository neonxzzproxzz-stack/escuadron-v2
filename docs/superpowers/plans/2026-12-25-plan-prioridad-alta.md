# Plan de Arquitectura e Implementación — Prioridad Alta (post-24-12-2026)

Fecha: 2026-12-25  
Base analizada: `master` en `9b91644` (código en `c420641`, hallazgos en [2026-12-24-pendientes-y-pulidos.md](./2026-12-24-pendientes-y-pulidos.md)).  
Objetivo: dejar diseñada la **mejor arquitectura, contratos, bordes y pruebas TDD** para los **5 bloques de Prioridad Alta**, lista para ejecutar de principio a fin en la próxima sesión sin re-investigar el código.

---

## Principios arquitectónicos que gobiernan este plan

Todo bloque de este documento respeta las invariantes del repositorio (`CLAUDE.md`):

1. **Cero dependencias de producción nuevas** (mantener estrictamente 3: `openai`, `typescript`, `zod`).
2. **Una sola fuente de verdad por regla**: el formato/recorte de esquemas en `src/lectura.ts` (consumido por regex y Python AST); la clasificación de comandos solo-sintaxis en `src/bucle.ts`; la configuración/preflight del banco en un módulo compartido bajo `banco/`.
3. **Topes en los tres ejes** (entradas/líneas, caracteres totales, largo por línea) para todo lo que entra al contexto del modelo.
4. **No se limpia ni se adivina, se rechaza con el comando exacto**: ante rutas mal formadas o comandos que no verifican, rechazar sin corregir en silencio y decir qué llamar en el siguiente paso.
5. **Toggles A/B intactos**: con `ESCUADRON_SIN_VISION=1` no puede filtrarse ninguna mención a `ver_codigo` en prompts, esquemas ni pistas de `buscar`.
6. **Compatibilidad con `ver_codigo` (`strict: false`)**: usar comprobaciones explícitas `x === null` / `x !== null` (nunca `!x || "e" in x`), identificadores en español sin acentos, y sin `as` innecesarios.
7. **TDD estricto y medidas reales**: cada cambio lógico nace con prueba en rojo en `pruebas/`; cualquier cambio a umbrales de red (`silencioPara`) se apoya en medición real con `proxy-medida.mjs` antes de mover constantes.

---

## Mapa general y orden de ejecución

```
Bloque 1 (esqueleto en 3 ejes + constantes top-level)  ──► 100% local, mayor ahorro de tokens
       │
Bloque 2 (freno anti solo-sintaxis: node -c / py_compile) ─► 100% local, cierra hueco de verificación
       │
Bloque 3 (pista ver_codigo en buscar + rutas mal formadas) ► 100% local, mejora directa sobre `firma`
       │
Bloque 4 (config única del banco + preflight 404)       ──► local + 1 probe de 1 token (opcional/bajo coste)
       │
Bloque 5 (auditoría de silencioPara(32_768) y latidos)  ──► fix TTFB local + protocolo medido en vivo
```

Se recomienda **1 commit atómico por bloque**, corriendo `npm run todo` (en PowerShell: `npm.cmd run todo`) después de cada uno. Los Bloques 1, 2, 3 y la parte estructural de los Bloques 4 y 5 **no gastan API**.

---

## Bloque 1 — `esqueleto()` acotado en los tres ejes + constantes de nivel superior

### 1.1 Diagnóstico
- **Archivos implicados:** `src/lectura.ts:795-822`, `src/caja.ts:711-749` y `src/caja.ts:823-857`, `src/vision/python.ts:690-751`.
- **Problema medido (24-12, `edicion`):** sobre `banco/edicion/src/tarifas.js` (2.118 líneas, 351 funciones), `Caja.esqueleto()` devolvió **13.635 caracteres** sin límite en ninguno de los tres ejes. Además:
  - La rama Python AST (`src/caja.ts:826-841`) solo corta el largo de cada cabecera en Python (`[:140]`), pero **no** limita número de filas ni caracteres totales.
  - La rama regex (`src/caja.ts:847-856`) **no** limita número de filas, **no** limita caracteres totales y solo salta líneas `> 800` chars (dejando pasar líneas de 799 chars).
  - `DEF_LLAVES` (`src/lectura.ts:797-806`) no reconoce constantes de nivel superior (`const IVA = 0.16`, `export const MAX_TOKENS = 32_768`), a diferencia de `DEF_PYTHON` (`src/lectura.ts:795`) y `GUION_ESQUEMA` (`src/vision/python.ts:739`).
  - `src/caja.ts:741` detecta si un archivo no tiene estructura buscando la subcadena `.includes("no se le ve estructura")` (acoplamiento frágil al texto).

### 1.2 Arquitectura y diseño

#### A. Constantes de los tres ejes en `src/lectura.ts`
Exportarlas junto a los demás topes (`src/lectura.ts:38-55`):

```ts
export const TOPE_FILAS_ESQUEMA = 120;
export const TOPE_CARACTERES_ESQUEMA = 6_000;
export const TOPE_LINEA_ESQUEMA = 140;
```

**Justificación de las cifras:**
- `120` filas: cubre completos casi todos los módulos reales de código bien modularizados, mientras reduce `tarifas.js` (351 funciones) de 13.635 chars a **~4.500 chars** (~3× menos contexto).
- `6_000` caracteres: alineado con el tope de salida de `correr` (`6.000`) y `TOPE_RESUMEN_EXPLORAR` (`6.000`); es 10× menor que `TOPE_CARACTERES_LECTURA` (`60.000`), preservando la razón de ser del índice.
- `140` caracteres por línea: exactamente el mismo corte que ya usa `cab(num)` en `src/vision/python.ts:707`.

#### B. Formateador único `formatearEsquema` en `src/lectura.ts`
Igual que `src/vision/vision.ts` centraliza formato y topes para todos los lenguajes, `src/lectura.ts` expone una función pura que usan **tanto** la rama regex **como** la rama Python AST de `Caja.esqueleto()`:

```ts
export interface FilaDeEsquema {
  /** Linea de inicio (para saber hasta que linea llego el indice al recortar). */
  desde: number;
  /** Etiqueta izquierda ya construida: "   42" o "    11-13". */
  margen: string;
  /** Sangria estructural (ej. "  " para metodos en AST Python; "" en regex). */
  sangria?: string;
  /** Texto de la declaracion (sin recortar; `formatearEsquema` aplica `TOPE_LINEA_ESQUEMA`). */
  texto: string;
}

export interface ResultadoEsquemaFormateado {
  texto: string;
  vacio: boolean;
  recortado: boolean;
  mostradas: number;
  total: number;
}

export function formatearEsquema(
  filas: readonly FilaDeEsquema[],
  opciones: {
    ruta: string;
    totalLineas: number;
    etiqueta: "esquema" | "esquema AST";
    pistaRango: string;
    nota?: string;
    topeFilas?: number;
    topeCaracteres?: number;
    topeLinea?: number;
  },
): ResultadoEsquemaFormateado
```

**Reglas exactas del formateador:**
1. Si `filas.length === 0`: devuelve `vacio: true` con el mensaje actual (`"${ruta}: ${totalLineas} lineas, y no se le ve estructura que resumir..."`) + `nota` si existe. Así `src/caja.ts:737-741` comprueba `if (!indice.vacio)` en lugar de `.includes("no se le ve estructura")`, manteniendo además la frase exacta esperada por `pruebas/caja.test.ts:2909`.
2. Recorre `filas` en orden aplicando **presupuesto por línea entera** (misma regla que `Caja.leerArchivo` en `src/caja.ts:757`):
   - Recorta `fila.texto` a `topeLinea` (`140`): si excede, `texto.slice(0, topeLinea) + " …"`.
   - Construye la línea `${margen}|${sangria}${textoRecortado}`.
   - Si ya entró al menos 1 fila (`cuerpo.length > 0`) y (`cuerpo.length >= topeFilas` o `gastado + linea.length + 1 > topeCaracteres`), detiene el bucle. *(La primera fila entra siempre para nunca devolver un índice vacío si hay definiciones.)*
3. **Cola accionable cuando `mostradas < filas.length`:**
   - Calcula `ultimaLinea = filas[mostradas - 1]!.desde` y `faltan = filas.length - mostradas`.
   - Añade:
     ```
     ... y ${faltan} definicion(es) mas (mostradas ${mostradas} de ${filas.length}, hasta la linea ${ultimaLinea} de ${totalLineas}).
     Para localizar un simbolo concreto usa `buscar` con `en: "${ruta}"`, o `leer_archivo` con `desde: ${ultimaLinea + 1}`.
     ```
   - La cabecera también refleja el corte honestamente: `${ruta}: ${etiqueta}, ${mostradas} de ${filas.length} definicion(es) (archivo de ${totalLineas} lineas)...` (cuando no hay corte, conserva el texto actual `${filas.length} definicion(es) de ${totalLineas} lineas`).

#### C. Constantes de nivel superior en `DEF_LLAVES` (`src/lectura.ts:797-806`)
Añadir detección de constantes **solo a nivel superior (sin sangría)** en mayúsculas de al menos 2 caracteres (simetría con `src/vision/python.ts:739`):

```ts
/** Constantes de modulo en MAYUSCULAS (sin sangria, para no recoger locales dentro de funciones). */
const CONST_NIVEL_SUPERIOR = /^(?:export\s+)?(?:const|readonly)\s+[A-Z][A-Z0-9_]+\s*(?::[^=]+)?=/;
```

En `esquema(lineas, ruta)`:
- Para lenguajes de llaves (`patron === DEF_LLAVES`), acepta la línea si `DEF_LLAVES.test(linea) || CONST_NIVEL_SUPERIOR.test(linea)`.
- **Por qué anclada a `^` sin `\s*`:** evita ruido de `  const OK = true;` dentro de funciones, capturando solo constantes reales de módulo (`const IVA = 0.16;`, `export const MAX_TOKENS = 32_768;`, `const FORMATOS_DE_MONEDA: Record<...> = {`).
- **Nota sobre `banco/edicion` (`banco/generar-tarifas.mjs:18`):**
  - En `tarifas.js`, `const RETENCION = 0.16` está en la línea 5 (aparece en el índice) y `const IVA = 0.16` está en la línea 885 (detrás de 175 funciones).
  - Con `TOPE_FILAS_ESQUEMA = 120`, el índice se detiene alrededor de la línea ~600 (`tarifaZona119`), por lo que **`edicion` sigue midiendo búsqueda quirúrgica con `buscar`** sin trivializar la tarea, pero ahora paga ~4,5 KB en lugar de 13,6 KB y recibe el hint exacto `buscar` con `en: "src/tarifas.js"`.

### 1.3 Plan TDD (Bloque 1)
- **`pruebas/lectura.test.ts`:**
  1. `formatearEsquema` corta en `TOPE_FILAS_ESQUEMA` (ej. 200 filas → devuelve 120 + aviso con faltantes, última línea y `buscar` con `en: "<ruta>"`).
  2. `formatearEsquema` corta en `TOPE_CARACTERES_ESQUEMA` antes de alcanzar `TOPE_FILAS_ESQUEMA` (respetando línea entera y metiendo siempre al menos la primera fila).
  3. `formatearEsquema` recorta líneas que superan `TOPE_LINEA_ESQUEMA` con ` …` sin descartar la definición.
  4. `esquema()` incluye `const IVA = 0.16`, `export const MAX_TOKENS = 32_768`, `export const MAPA: Record<string, number> = {}` en nivel superior, e **ignora** `  const LOCAL = 1` indentada dentro de una función y `const X = 1` (1 sola letra).
- **`pruebas/caja.test.ts`:**
  5. Archivo `.js` con 300 funciones (como `tarifas.js`): `leerArchivo(ruta)` sin rango y `leerArchivo(ruta, { esquema: true })` devuelven índice acotado (`<= TOPE_CARACTERES_ESQUEMA + margen de cabecera/cola`, con aviso de recorte y sin marcar como leído).
  6. Archivo `.py` con 200 `def`: la rama **Python AST** también se acota por los mismos tres ejes y conserva rangos `desde-hasta`.

---

## Bloque 2 — Blindar `verificaAlgo` / `ejecutaCodigo` contra chequeos solo-sintaxis

### 2.1 Diagnóstico
- **Archivo implicado:** `src/bucle.ts:143-167`, `src/bucle.ts:396-424`, `src/bucle.ts:517-530`, `src/bucle.ts:3030-3048`.
- **Problema medido (24-12, `edicion` run 2):** el modelo ejecutó `node -c src/tarifas.js && echo "Sintaxis OK"`. `ejecutaCodigo` devolvió `true` porque `src/tarifas.js` no estaba en `DE_NODE`, abriendo el freno de `terminar` sin ejecutar ninguna línea del código.
- Además, el comentario actual en `src/bucle.ts:157` agrupa incorrectamente `-c` de Node con `-c` de Python (`"-e, -c y -m ejecutan"`): en Python `-c` ejecuta código, pero en Node `-c` / `--check` **solo parsea sintaxis** (verificado localmente: `node -c -e "throw new Error()"` sale con código 9 `either --check or --eval can be used, not both`, y `node -c archivo.js` nunca ejecuta el módulo).

### 2.2 Arquitectura y diseño

#### A. Clasificación explícita del comando en `src/bucle.ts`
En lugar de mezclar «consulta sobre sí mismo» (`--version`) con «solo sintaxis» (`-c`, `py_compile`), introducir una función pura y dedicada **`esSoloSintaxis(comando: Comando): boolean`**, y un clasificador ligero **`clasificarVerificacion(comando: string): "ejecuta" | "solo_sintaxis" | "no_verifica"`** (manteniendo `export function verificaAlgo(comando: string): boolean` como `clasificarVerificacion(comando) === "ejecuta"` para compatibilidad 100 % con pruebas y llamadores existentes).

#### B. Reglas exactas de `esSoloSintaxis(comando)` (sin falsos positivos)

1. **Node (`node`):**
   - Recorrer `comando.palabras.slice(1)` de izquierda a derecha mientras se leen opciones del intérprete:
     - Si el argumento no es literal (`literal(p) === null`): parar (no podemos afirmar que es solo sintaxis → conservador: no bloquear).
     - Si es `"--"`: parar (lo que sigue es el script y sus args).
     - Si es `"-c"` o `"--check"`: devuelve `true`.
     - Si es una opción de Node que consume el siguiente argumento (ej. `"-r"`, `"--require"`, `"--import"`, `"-C"`, `"--conditions"`, `"--env-file"`, `"--env-file-if-exists"`, `"--loader"`, `"--experimental-loader"`, `"--input-type"`, `"--title"`, `"--redirect-warnings"`, `"--diagnostic-dir"`, `"--cpu-prof-dir"`, `"--heap-prof-dir"`): saltar el valor (`i++`) si no trae `=`.
     - Si es `"-e"`, `"--eval"`, `"-p"`, `"--print"`: parar y devolver `false` (ejecuta código; si además llevara `-c`, Node falla con exit 9 de todas formas).
     - Si NO empieza por `"-"` (primer argumento posicional = el script, ej. `a.js`): **parar y devolver `false`**. Así `node a.js -c` o `node a.js --check` pasan `-c` al script del usuario y **SÍ verifican**.
2. **Python (`python`, `python3`, `py`):**
   - `python -c "codigo"` → **SÍ verifica** (al encontrar `-c` o cualquier grupo corto con `c` como `-Bc`, parar y devolver `false`).
   - Recorrer `comando.palabras.slice(1)` antes del primer posicional, `"--"` o `"-c"`:
     - Si es `"-m"`: mirar el siguiente token literal; si es `"py_compile"` o `"compileall"`, devuelve `true`; en cualquier otro módulo (`pytest`, `unittest`, `http.server`, etc.), parar y devolver `false` (porque `-m <mod>` consume el resto como args del módulo).
     - Si empieza por `"-m"` pegado (`"-mpy_compile"` o `"-mcompileall"`): devuelve `true`.
     - Banderas con valor antes de `-m`: `"-W"`, `"-X"`, `"--check-hash-based-pycs"` (saltar valor si sin `=`).
     - Banderas sin valor (incluyendo lanzador Windows `py -3`, `py -3.12`, `-B`, `-O`, `-OO`, `-u`, `-s`, `-S`, `-E`, `-I`, `-v`, `-q`, `-b`, `-bb`): continuar.
     - Primer posicional (script `.py`): parar y devolver `false` (`python a.py -m py_compile` pasa `-m` a `a.py` → **SÍ verifica**).
3. **Qué NO se bloquea (a propósito):**
   - `tsc`, `npx tsc --noEmit`, `npm run tipos`: verifican tipos del proyecto completo y pueden ser el `"verificar"` oficial en `escuadron.json`.
   - Cadenas mixtas: `node -c src/tarifas.js && node -e "require('./src/tarifas.js')"` → el segundo comando devuelve `"ejecuta"`, por lo que la línea entera devuelve `"ejecuta"` (gana `"ejecuta"` sobre `"solo_sintaxis"`, igual que `node --version && node a.js` hoy).
   - Solo devuelve `"solo_sintaxis"` si **ningún** comando en primer plano ejecuta código y **al menos uno** es solo-sintaxis.

#### C. Mensaje accionable en `frenoSinCorrer` sin romper tareas de solo-sintaxis
- En el estado del turno (`src/bucle.ts`): añadir `let ultimoSoloSintaxis: string | null = null;`.
  - Si `nombre === "correr"` y `clasificarVerificacion(comando) === "solo_sintaxis"` con `codigo === 0` y `!enSegundoPlano`: guardar `ultimoSoloSintaxis = comando`.
  - Si luego ejecuta algo real con código 0, o edita un archivo nuevo: limpiar `ultimoSoloSintaxis = null`.
- Actualizar `frenoSinCorrer(archivos, fallida, soloSintaxis)`:
  - Cuando `!fallida && soloSintaxis !== null`:
    ```
    ERROR: todavia no. Escribiste ${escritos}, pero `${enCorto(soloSintaxis)}` solo comprueba la sintaxis sin ejecutar el codigo.
    Ejecutalo con `correr` (probando su salida o sus pruebas) y mira el codigo de salida; si el encargo solo pedia revisar sintaxis, vuelve a llamar a `terminar` explicandolo.
    ```
- **Por qué este diseño es superior:**
  1. Cumple `CLAUDE.md:409`: el modelo sabe exactamente *por qué* rebotó en vez de recibir un genérico «no lo has ejecutado».
  2. Como el freno de `terminar` es de **una sola vez** (`frenoSinCorrer` ya tiene ese límite), una tarea cuyo único propósito fuera revisar sintaxis puede cerrar limpiamente en el siguiente paso explicándolo, sin quedarse atrapada.
  3. No rompe ningún test existente (`PREFIJO_SIN_CORRER` se mantiene idéntico).

### 2.3 Plan TDD (Bloque 2)
- **`pruebas/bucle.test.ts`:**
  1. `verificaAlgo` devuelve `false` para:
     - `node -c src/tarifas.js`, `node --check src/tarifas.js`, `node.exe -c a.js`
     - `node --experimental-strip-types -c a.ts`
     - `node -c src/tarifas.js && echo "Sintaxis OK"`
     - `python -m py_compile app.py`, `python3 -B -m py_compile app.py`, `py -3 -m py_compile app.py`, `python -mpy_compile app.py`, `python -m compileall src/`
  2. `verificaAlgo` devuelve `true` (guardianes anti-falso-positivo) para:
     - `node a.js -c`, `node a.js --check`
     - `node -c a.js && node a.js`
     - `python -c "import app; assert app.ok()"`
     - `python -m pytest`, `python -m unittest`
     - `python a.py -m py_compile`
     - `npx tsc --noEmit`
  3. Prueba de flujo completo con `ModeloDeMentira`: escribe `a.js`, corre `node -c a.js` (sale con 0), llama `terminar` → rebota con mensaje mencionando que solo comprueba sintaxis; si vuelve a llamar `terminar` cierra con aviso, o si corre `node a.js` cierra limpio.

---

## Bloque 3 — Impulsar `ver_codigo` en el momento de decisión + errores accionables de rutas mal formadas

### 3.1 Diagnóstico
- **Evidencia medida (24-12, `firma`):**
  1. Teniendo `ver_codigo` disponible, el modelo llamó `buscar("formatearPrecio")` en `banco/firma/src/facturacion.ts` (1.139 líneas, 16 coincidencias literales + usos indirectos mediante alias `const pintar = formatearPrecio`, `monto: formatearPrecio`, `pinta: formatearPrecio`).
  2. Al topar con `TOPE_POR_ARCHIVO = 6`, `src/lectura.ts:640` le imprimió:
     `(solo las primeras 6 de este archivo; para verlas todas, \`buscar\` con \`en\`: "src/facturacion.ts")`
     — es decir, la propia herramienta `buscar` empujó al modelo a repetir `buscar` en vez de recomendar `ver_codigo(que: "referencias", simbolo: "formatearPrecio")`.
  3. En `src/herramientas.ts:466-471`, la descripción de `buscar` no menciona `ver_codigo` en absoluto (y `CLAUDE.md:298` establece que lo que guía la elección va en el esquema/salida de la herramienta, no solo en el prompt).
  4. En un paso de `firma` (Linux), el modelo mandó `leer_archivo({ ruta: "src/facturacion.ts>" })` y recibió `ERROR: no existe src/facturacion.ts>` sin pista de que `src/facturacion.ts` sí existe justo al lado.

### 3.2 Arquitectura y diseño

#### A. Pista contextual de `ver_codigo` en la salida de `buscar` (`src/lectura.ts` + `src/caja.ts`)
Agregar una opción booleana limpia a `formatear(...)` en `src/lectura.ts:615`:
`sugerirVerCodigo?: boolean` (que `Caja.buscar()` pasa como `!visionApagada() && !opciones.regex`).

**Condiciones estrictas para añadir UNA línea de pista (cero ruido en búsquedas normales):**
1. `opciones.sugerirVerCodigo === true` (apagado automáticamente si `ESCUADRON_SIN_VISION=1` o `regex: true`).
2. `patron` parece un identificador de símbolo de código: `/^[A-Za-z_$][A-Za-z0-9_$]{1,}$/.test(patron)` (descarta frases con espacios, URLs, operadores como `saludar(`, o letras sueltas).
3. Al menos una coincidencia está en un archivo soportado por `ver_codigo` (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.py`, `.pyi`).
4. **Umbral de relevancia:** se alcanzó el recorte (`resultado.cortado` o algún archivo alcanzó `TOPE_POR_ARCHIVO`) **o** hay `>= 4` coincidencias en archivos soportados.

**Texto de la pista (una sola línea al final de `formatear`):**
```
Pista: para ver TODAS las referencias reales de `${patron}` (incluidos alias y llamadas indirectas, sin comentarios), usa `ver_codigo` con `que: "referencias", simbolo: "${patron}"`.
```
- **Por qué funciona:** aparece **justo** cuando el modelo acaba de buscar un símbolo repetido en TS/JS/Python —el instante exacto en que decide su siguiente paso— y le da la llamada literal lista para copiar.

#### B. Esquema dinámico de `buscar` en `src/herramientas.ts`
Hacer `descripcion` de `buscar` consciente de `visionApagada()` (igual que `escribir_archivo` usa función en `src/herramientas.ts:375`):
- Cuando `!visionApagada()`: añadir al final de la descripción de `buscar`:
  `" Para rastrear donde se define o quien usa un simbolo en TS/JS/Python (especialmente antes de cambiar una firma), usa \`ver_codigo\` en vez de \`buscar\`."`
- Cuando `ESCUADRON_SIN_VISION=1`: la descripción queda **idéntica a la actual**, sin mencionar `ver_codigo` (mantiene limpio el A/B de `ESCUADRON_SIN_VISION=1`).

*(Nota: revisar `SISTEMA` en `src/bucle.ts:303` — ya dice `"Antes de cambiar la firma de algo, mira sus \`referencias\`."`. No hace falta inflar `SISTEMA`, porque la mejora real vive en el esquema de `buscar` y en su salida.)*

#### C. Sugerencia de ruta ante puntuación basura en `Caja` (`src/caja.ts`)
Principio estricto (`CLAUDE.md:411`): **NO auto-limpiar ni ejecutar sobre la ruta limpia** — siempre rechazar con error, pero dar la ruta válida si existe dentro de la caja.

Helper privado puro en `src/caja.ts`:
```ts
/**
 * Si `ruta` lleva puntuacion suelta al principio o al final que suele colarse del
 * formato del modelo (`src/a.ts>`, `` `src/a.ts` ``, `src/a.ts,`), devuelve la ruta
 * limpia SOLO si existe dentro de la carpeta de trabajo (o aprobadas) y es distinta.
 * Nunca se usa para ejecutar en silencio: solo para sugerirla en el mensaje de ERROR.
 */
private sugerirRutaCercana(ruta: string): string | null
```
**Reglas de seguridad del helper:**
1. Limpia únicamente bordes: `const limpia = ruta.trim().replace(/^[\s`'"]+/, "").replace(/[\s`'",;>)\]]+$/, "");`
2. Si `!limpia || limpia === ruta`: devuelve `null`.
3. Envuelve `this.resolver(limpia)` en `try/catch`: si queda fuera de la caja, tiene otro carácter inválido, o `!existsSync(destino)`: devuelve `null` (nunca filtra información de archivos fuera de la caja!).
4. Si existe dentro de la caja: devuelve `limpia`.

**Puntos de uso en `src/caja.ts`:**
- `leerArchivo` (`src/caja.ts:691`): cuando `!existsSync(destino)` → si hay `sug = this.sugerirRutaCercana(ruta)`:
  `ERROR: no existe ${ruta} (¿quisiste decir \`${sug}\`? Revisa los caracteres sobrantes en la ruta).`
- `editarArchivo`, `verCodigo` y `resolver` (en el error de `caracterQueWindowsNoAdmite` en Windows, `src/caja.ts:380-383`): añadir el mismo `¿Quisiste decir \`${sug}\`?` cuando aplique.

### 3.3 Plan TDD (Bloque 3)
- **`pruebas/lectura.test.ts`:**
  1. `formatear` con `sugerirVerCodigo: true`, `patron: "formatearPrecio"` y `>= 6` coincidencias en `src/facturacion.ts` incluye la pista con `ver_codigo` y `simbolo: "formatearPrecio"`.
  2. `formatear` NO añade la pista si: `sugerirVerCodigo` es `false` (`ESCUADRON_SIN_VISION=1`), o `patron` no es un identificador (`"formatearPrecio("`, `"hola mundo"`), o las coincidencias solo están en `.md`/`.txt`, o hay `< 4` coincidencias sin recorte.
- **`pruebas/caja.test.ts`:**
  3. Con `ESCUADRON_SIN_VISION=1`, `caja.buscar("formatearPrecio")` NO menciona `ver_codigo` y `esquemaParaElModelo` de `buscar` tampoco lo menciona.
  4. `caja.leerArchivo("src/facturacion.ts>")` **falla** (`datos.fallo === true`, nunca lee en silencio) y sugiere `` `src/facturacion.ts` `` porque existe dentro de la caja.
  5. `caja.leerArchivo("../secreto.txt>")` falla SIN sugerir rutas de fuera de la caja.

---

## Bloque 4 — Fuente única del banco (`medir.js` / `afinar.js`) + preflight 404 y actualización del modelo por defecto

### 4.1 Diagnóstico
- **Archivos implicados:** `medir.js:211-225`, `afinar.js:40-46, 74-75, 108-120`, `src/modelos.ts:63-83` (`puedeUsar`).
- **Problemas:**
  1. `MODELO_POR_DEFECTO` (`"nvidia/nemotron-3-ultra-550b-a55b"`), `URL_POR_DEFECTO`, `clave()` y `distAlDia()` están duplicados entre `medir.js` y `afinar.js`.
  2. `"nvidia/nemotron-3-ultra-550b-a55b"` dio **404** el 24-12-2026 (igual que ocurrió antes con `nemotron-3-super` el 30-10 y 12-11).
  3. Ni `medir.js` ni `afinar.js` hacen un preflight con `puedeUsar()` antes de lanzar las corridas: cuando un modelo cae en 404, `medir.js` ejecuta todas las tareas × N corridas y produce una tabla entera de fallos `NO NO`.
- **Restricción crítica de pruebas existentes (`pruebas/topes-caras.test.ts:209-230`, `pruebas/tareas.test.ts:545-580`):**
  - Esas pruebas leen el código fuente de `medir.js` y `afinar.js` directamente para verificar que ambos llaman a `topeDeSalida`, pasan `maxTokens` y `comoBajarElTope` a `crearPedir`, imprimen `lineaDeTope` en cabecera, paran segundo plano y reportan toggles de Fase 2/`%cache`. **Esas líneas deben quedarse en `medir.js` y `afinar.js` sin moverlas fuera.**

### 4.2 Arquitectura y diseño

#### A. Nuevo módulo ligero `banco/entorno.mjs`
Extrae únicamente la configuración compartida y el preflight (sin tocar `topeDeSalida` / `crearPedir` / cabeceras de `medir.js` y `afinar.js`):

```js
// banco/entorno.mjs
export const URL_BANCO_POR_DEFECTO = "https://integrate.api.nvidia.com/v1";
export const MODELO_BANCO_POR_DEFECTO = "nvidia/nemotron-3.5-super-vl-120b-a12b"; // solo tras confirmar 404 de ultra-550b

export function configuracionDelBanco(env = process.env) {
  return {
    modelo: env.ESCUADRON_MODELO ?? MODELO_BANCO_POR_DEFECTO,
    baseURL: env.OPENAI_BASE_URL ?? URL_BANCO_POR_DEFECTO,
  };
}

export function claveDelBanco(env = process.env) { ... }

/**
 * Preflight de 1 token usando `puedeUsar` de `dist/modelos.js`.
 * - `false` (404): devuelve error claro para abortar antes de lanzar corridas muertas.
 * - `true`: ok.
 * - `null` (429/503/red): devuelve aviso no bloqueante, igual que la ventana.
 * - `ESCUADRON_SIN_PREFLIGHT=1`: omite la comprobacion (para proxies/mocks).
 */
export async function comprobarModeloDelBanco({ apiKey, baseURL, modelo, comprobar }) { ... }
```

*(Nótese la inyección opcional de `comprobar` para poder probar `comprobarModeloDelBanco` unitariamente sin tocar red ni API!)*

#### B. Decisión sobre el modelo por defecto (en la sesión de ejecución)
1. Antes de cambiar la constante, hacer **1 sola comprobación `puedeUsar`** (1 token) contra:
   - `nvidia/nemotron-3-ultra-550b-a55b`
   - `nvidia/nemotron-3.5-super-vl-120b-a12b`
2. Si `nemotron-3-ultra-550b-a55b` sigue en 404: fijar `MODELO_BANCO_POR_DEFECTO = "nvidia/nemotron-3.5-super-vl-120b-a12b"` con comentario `[medido, fecha]` y actualizar la mención de ejemplo en `CLAUDE.md:48, 432` (NO tocar fixtures de pruebas unitarias como `pruebas/recuerdo.test.ts` o `pruebas/modelos.test.ts`).
3. Si `nemotron-3-ultra-550b-a55b` volvió a 200: mantenerlo como default, pero **quedarse igualmente** con `banco/entorno.mjs` + preflight 404 (protege para siempre contra cualquier baja futura de NVIDIA).

#### C. Comportamiento de `afinar.js` con `--ver` / `--olvidar`
- `afinar.js --ver` y `afinar.js --olvidar` **NO** ejecutan el preflight ni piden API key (siguen funcionando 100 % offline, tal como hoy en `afinar.js:76-83`).
- El preflight corre justo después de `clave()` y `distAlDia()`, antes de `crearPedir` y del bucle de tareas.

### 4.3 Plan TDD (Bloque 4)
- **`pruebas/tareas.test.ts` (o `pruebas/banco-entorno.test.ts`):**
  1. `comprobarModeloDelBanco` con mock devolviendo `false` (404) devuelve `{ ok: false, error }` mencionando `modelo`, `404` y `ESCUADRON_MODELO`.
  2. Con mock devolviendo `null` (429/red) devuelve `{ ok: true, aviso }` sin bloquear.
  3. Con `ESCUADRON_SIN_PREFLIGHT=1` no llama al mock y devuelve `{ ok: true }`.
  4. Prueba guardiana sobre `medir.js` y `afinar.js`: ambos importan `banco/entorno.mjs` y llaman a `comprobarModeloDelBanco`, y siguen pasando todas las aserciones de `pruebas/topes-caras.test.ts` y `pruebas/tareas.test.ts`.

---

## Bloque 5 — Auditoría de `silencioPara(32_768) = 1.187 s`, separación TTFB y hardening de latidos

### 5.1 Diagnóstico profundo del código actual
Revisando `src/modelo.ts:75-190` y `src/modelo.ts:610-755`:

1. **Silencio por defecto en 1.187 s (~20 min):**
   - Al subir `MAX_TOKENS` de `8_192` a `32_768` (`c420641`), `silencioPara(32_768)` pasó de `300 s` a `1.187 s` (fórmula lineal basada en Nemotron-3-ultra-550b reteniendo 8.192 tokens de tool calls durante 197,7 s × 1,5).
   - Además, `plazoDeFetch` (`src/modelo.ts:618`) ahora se activa en **todas** las llamadas por defecto (`1.187 s > PLAZO_DE_NODE = 300 s`), pasando `headersTimeout: 1.217 s` y `bodyTimeout: 1.217 s` al despachador undici.
2. **Dos debilidades estructurales independientes de si NVIDIA late o no:**
   - **Debilidad A — TTFB (cabeceras HTTP) comparte el mismo techo de 20 minutos que el cuerpo del stream (`src/modelo.ts:186, 634, 727`):**
     Si el proveedor se queda colgado **antes** de devolver los headers HTTP 200 (cola muerta, TCP half-open al conectar), el vigilante de latidos **todavía no existe** (no ha llegado ningún byte), y el agente esperará **19 min 47 s** antes de reintentar. Ningún proveedor sano en streaming tarda 20 minutos en enviar cabeceras HTTP; incluso con prefill largo, `SILENCIO_MAX` (`300 s` = 5 min) ya es generosísimo para cabeceras.
   - **Debilidad B — `ultimoByte` arranca ANTES de recibir cabeceras (`src/modelo.ts:704`):**
     ```ts
     let ultimoByte = Date.now(); // línea 704: antes de await cliente.chat.completions.create(...)
     ```
     Si un proveedor tarda 40 s en responder cabeceras (prefill largo) y el primer chunk del body es un latido `:`, entonces `alLlegar(true)` calcula `mayorHueco = 40 s` → `plazoDeLatido = 4 * 40 s = 160 s` en vez de `60 s`! Reiniciar `ultimoByte` en el instante en que llegan las cabeceras (`alCabeceras` en `fetchConLatidos`, justo tras `await fetch(...)`) hace que `mayorHueco` mida **solo** el ritmo real del cuerpo del stream, no el tiempo de prefill.
3. **Incógnita empírica pendiente (`[SUPUESTO]` en `src/modelo.ts:128-130` y `proxy-medida.mjs:8-10`):**
   - Los latidos `:` cada 15 s se midieron el 14-11-2026 desde un contenedor con proxy TLS intermedio. Aún **no está verificado directamente desde Windows** (sin proxy del contenedor) si `integrate.api.nvidia.com` emite `:` con `nemotron-3.5-super-vl-120b-a12b`, ni cuál es el mayor silencio real entre trozos durante un `escribir_archivo` / múltiples `editar_archivo`.

### 5.2 Arquitectura y diseño en dos fases

#### Fase 5A — Hardening arquitectónico inmediato (local, sin romper `pruebas/topes.test.ts` ni gastar API)
1. **Separar plazo de cabeceras (`CABECERA_MAX = SILENCIO_MAX = 300_000` ms) del plazo de cuerpo (`silencioMax`):**
   - En `despachadorConPlazo(headersMs, bodyMs)`: aceptar `{ headersTimeout: headersMs, bodyTimeout: bodyMs }` en lugar de pasar `1.217 s` a ambos.
   - En `crearPedir`:
     - `cabeceraMax = Math.min(silencioMax, CABECERA_MAX)` (en pruebas con `silencioMaxMs: 500`, sigue siendo `500 ms`; con `silencioPara(32_768) = 1.187 s`, las cabeceras vencen a los `300 s`, nunca a los 20 min).
     - `timeout` del cliente OpenAI (`src/modelo.ts:634`, que **solo** cubre hasta cabeceras, como documenta el propio comentario en `631-633`) pasa a `cabeceraMax`.
     - El reloj `vigilar()` arranca con `cabeceraMax` antes de `create(...)`, y una vez recibidas las cabeceras (al entrar en `for await` o en `alCabeceras`) pasa a `silencioMax` para el cuerpo.
     - Nota sobre `pruebas/topes.test.ts:325`: ese test afirma `expect(opciones?.["headersTimeout"]).toBeGreaterThan(silencioPara(16_384))`. **Antes de tocar `headersTimeout`, decidir explícitamente** si se actualiza ese test (porque `headersTimeout` NO debería ser > 10–20 min) o si un proveedor sí puede tardar > 5 min en prefill antes de cabeceras.
       - *Recomendación:* un modelo razonador con contexto grande (100k tokens) o cola de NVIDIA puede tardar 1–2 min en cabeceras, pero **no** 20 min; `Math.min(silencioMax, 300_000)` para cabeceras es la decisión sana, actualizando `pruebas/topes.test.ts:325` con su porqué documentado.
2. **Reiniciar `ultimoByte` al llegar cabeceras (`src/modelo.ts:146-168, 704-720`):**
   - Añadir callback opcional `alAbrir?: () => void` en `ConLatidos`, invocado en `fetchConLatidos` inmediatamente después de `const respuesta = await fetch(url, resto)`.
   - Al ejecutarse `alAbrir()`, poner `ultimoByte = Date.now()` y cambiar el reloj de `cabeceraMax` a `silencioMax`.
   - Así un prefill lento jamás infla `mayorHueco` del vigilante de latidos.
3. **Respetar `silencioPara` hasta tener el dato `[medido]` de Fase 5B** (no bajar `HOLGURA_DEL_SILENCIO` a ciegas).

#### Fase 5B — Protocolo de medición en vivo (con permiso del usuario, 1–2 llamadas reales)
Usar el `proxy-medida.mjs` que ya existe en la raíz del repo (idealmente desde Windows directo contra NVIDIA, para eliminar cualquier proxy intermedio):

1. Ventana 1 (PowerShell):
   ```powershell
   node proxy-medida.mjs --puerto 18765
   ```
2. Ventana 2 (PowerShell, 1 llamada de `firma` o un `escribir_archivo` largo con `nemotron-3.5-super-vl-120b-a12b`):
   ```powershell
   $env:OPENAI_BASE_URL='http://127.0.0.1:18765/v1'
   $env:ESCUADRON_MODELO='nvidia/nemotron-3.5-super-vl-120b-a12b'
   node dist\cli.js "Crea demo.ts con 150 lineas de utilidades con tipos y ejecutalo." --dir $env:TEMP\prueba-latido --pasos 4
   ```
3. Inspeccionar el `.jsonl` generado por `proxy-medida.mjs` (busca eventos `comentario` `:` y `mayorHueco`):
   - **Caso A — NVIDIA SÍ manda `:` directamente cada ~15 s:**
     - `relojDeLatido` ya corta caídas reales en **60 s** incluso con `silencioPara(32_768) = 1.187 s`.
     - Confirmar con `node proxy-medida.mjs --corte muda` que corta en ~60 s y reintenta.
     - **Acción:** dejar `silencioPara` tal cual, documentar `[medido, fecha, directo desde Windows]` en `src/modelo.ts:128`, y cerrar el ítem.
   - **Caso B — NVIDIA NO manda `:` directamente (los ponía el proxy del contenedor):**
     - `silencioMax` es el único detector de cuelgue en Windows.
     - Medir el `mayorHueco` real en el paso que genera el archivo largo / las 5 ediciones de `firma` (el 24-12 el paso completo con `reasoning_content` en streaming tardó 130 s).
     - **Acción:** introducir un techo configurable `SILENCIO_TECHO` (ej. `600_000` ms = 10 min para el default de `32_768`, o curva sublineal documentada con el `[medido]` nuevo) y añadir escape hatch `ESCUADRON_SILENCIO_MAX` en segundos para proveedores extraordinariamente lentos, actualizando `pruebas/topes.test.ts` en consecuencia.

### 5.3 Plan TDD (Bloque 5A)
- **`pruebas/latido.test.ts`:**
  1. Servidor que retrasa las cabeceras HTTP `400 ms` y luego envía latidos `:` cada `50 ms` y enmudecer: comprobar que `mayorHueco` mide ~`50 ms` (NO `400 ms`), por lo que el vigilante corta cerca de `latidoMinMs` y NO espera `4 * 400 ms = 1.600 ms`.
  2. Servidor que nunca responde cabeceras con `silencioMaxMs: 10_000` y `cabeceraMaxMs: 300`: corta a los ~300 ms en vez de esperar `silencioMaxMs`, y reintenta.
- **`pruebas/topes.test.ts`:**
  3. Verificar la nueva firma de `despachadorConPlazo` (`headersTimeout` acotado a `cabeceraMax + 30_000`, `bodyTimeout` en `silencioMax + 30_000`).

---

## Criterio de cierre de la próxima sesión

Al completar los bloques acordados:

1. **Verificación de pruebas y tipos (sin API):**
   ```powershell
   npm.cmd run todo
   npm.cmd run construir
   ```
   - Verificar `0` fallos, sin aumentar pruebas saltadas (`7` actuales).
2. **Verificación de `ver_codigo(errores)` limpio sobre todo `src/`** (sin falsos errores bajo `strict: false`).
3. **Verificación de regresiones en A/B:**
   - Correr pruebas de `caja`, `lectura`, `bucle`, `topes`, `latido`, `tareas` y `topes-caras` confirmando rojo antes del fix y verde después.
4. **Prueba corta real (1 sola llamada, si el usuario aprueba gasto de NVIDIA gratis):**
   - Confirmar `puedeUsar` sobre el modelo default.
   - Opcional: medir latidos con `proxy-medida.mjs` (Fase 5B) y correr `node medir.js 2 edicion firma` con `ESCUADRON_TRAZAS` para comprobar:
     - índice de `tarifas.js` < 5 KB (antes: 13.635 chars),
     - `edicion` ejecutando código real (no `node -c`),
     - `firma` usando `ver_codigo(referencias)` tras `buscar`.
5. **Documentación y Git:**
   - Actualizar [2026-12-24-pendientes-y-pulidos.md](./2026-12-24-pendientes-y-pulidos.md) tachando/moviendo lo resuelto.
   - **No hacer `git push`** sin un sí explícito del usuario.

---

## Checklist rápida de archivos a tocar

| Bloque | Archivos de código | Archivos de prueba |
|---|---|---|
| **1. `esqueleto()` en 3 ejes + constantes** | `src/lectura.ts`, `src/caja.ts` | `pruebas/lectura.test.ts`, `pruebas/caja.test.ts` |
| **2. Anti solo-sintaxis (`node -c`, `py_compile`)** | `src/bucle.ts` | `pruebas/bucle.test.ts` |
| **3. Pista `ver_codigo` en `buscar` + rutas con basura** | `src/lectura.ts`, `src/caja.ts`, `src/herramientas.ts` | `pruebas/lectura.test.ts`, `pruebas/caja.test.ts` |
| **4. Config única del banco + preflight 404** | `banco/entorno.mjs` *(nuevo)*, `medir.js`, `afinar.js`, `CLAUDE.md` *(si cambia default)* | `pruebas/tareas.test.ts` *(o `pruebas/banco-entorno.test.ts`)*, `pruebas/topes-caras.test.ts` |
| **5. Hardening TTFB/latidos + medición `silencioPara`** | `src/modelo.ts` | `pruebas/latido.test.ts`, `pruebas/topes.test.ts` |
