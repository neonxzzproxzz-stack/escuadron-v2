# Handoff — escuadron v2 (TypeScript)

**Fecha: 12 de septiembre de 2026.** Cierre de la primera sesión del proyecto.

**Último commit estable: `899924d`** (`899924d818cf7391d6e5a88209ebd0e77afedf82`), rama `master`.
Es el primer commit del proyecto y contiene todo el código, las pruebas y el
banco. El repositorio se creó **al final de esta sesión**: hasta ese momento
todo estaba solo en el disco (§7.1 conserva la salida de antes y la de después).

Este `handoff.md` se actualizó en el commit **siguiente** a `899924d`, así que no
puede llevar su propio hash: `git log` lo enseña.

**Sobre el contexto de esta sesión:** no hubo compactación ni aviso de pérdida
de contexto; la sesión está entera desde su inicio. Aun así, **todo lo de este
documento se ha reconstruido ejecutando comandos contra el repo**, no de
memoria, tal y como se pidió. Lo que no se pudo verificar así va marcado.

**Cómo leer las marcas:**

| Marca | Qué significa |
|---|---|
| **[VERIFICADO]** | Se comprobó ejecutando algo en esta sesión. Trae el número y el comando |
| **[VERIFICADO, v1]** | Se midió en el proyecto Python `..\escuadron`. **No se ha vuelto a medir aquí** |
| **[SUPUESTO]** | Se cree por buenas razones, pero nadie lo comprobó |
| **[DESCONOCIDO: …]** | No se sabe. La pregunta va escrita tal cual |

**Reglas permanentes: en `CLAUDE.md`.** Aquí no se duplican; se referencian.

**Documentos hermanos:**
- `..\escuadron\handoff-v2-typescript.md` — las reglas destiladas del v1 que
  este proyecto implementa, con el porqué largo de cada una.
- `..\escuadron\handoff.md` — el estado del v1 (Python), que queda como
  referencia: cuando dudes de una regla, allí está su código y su prueba.

---

## 1. Estado actual

### 1.1 Qué funciona — VERIFICADO

Todo lo de esta lista se ejecutó en esta sesión y se vio la salida:

| Qué | Comando | Resultado |
|---|---|---|
| Pruebas deterministas | `npm test` | **107 en verde, 4 archivos, ~8 s.** Ninguna gasta API |
| Tipos | `npm run tipos` | Limpio (`tsc` estricto + `noUncheckedIndexedAccess`) |
| Build | `npm run construir` | `dist/` con 10 módulos |
| `dist` al día | comparación de fechas | `src` 17:19:54 vs `dist` 17:20:13 → al día |
| CLI ayuda | `node dist/cli.js --ayuda` | Sale bien, código 0 |
| CLI sin clave | `node dist/cli.js "x"` sin `OPENAI_API_KEY` | Avisa y sale con 1 |
| Banco en su estado de partida | `node banco-lectura/comprobar.js` | Código 1 (roto, que es lo correcto) |
| Fixture íntegro | `diff banco/carrito-original.js banco-lectura/src/carrito.js` | Idénticos |

**Tarea real 1 — VERIFICADO.** Encargo literal:
`escribe suma.js que sume dos numeros y correlo para comprobar que 2+3 da 5`
→ **3 pasos de 12.** El archivo quedó en `trabajo/suma.js`; `node trabajo/suma.js`
imprime `5` con código 0, comprobado a mano aparte del agente.

**Tarea real 2 — VERIFICADO, pero con el banco contaminado (§4.7).** Encargo
literal (constante `TAREA` de `medir.js`):
`corre 'node comprobar.js': esta fallando. Encuentra la causa y arreglala sin romper lo demas.`

```
  #   acerto  cerro   pasos  toco   seg
  1   si      si      12     1      55
  2   si      si       8     1      29
  3   si      si      10     1      54
  4   si      si      12     1      46
  5   si      si      14     1      56
  acierta: 5/5   cierra: 5/5
  pasos: 8, 10, 12, 12, 14   (mediana 12, media 11.2)
  herramientas: leer_archivo×27  correr×10  listar×5  editar_archivo×5  buscar×4
```

> **Esta tabla hay que volver a sacarla.** Las 5 corridas se hicieron con la
> copia prístina **dentro** de la carpeta de trabajo (§4.7): el agente veía 7
> archivos en vez de 6. Ya está arreglado; falta repetir la medida. Los números
> no son falsos, pero no son comparables con nada.

"Acertó" **no** es lo que dice el agente: es `node comprobar.js` ejecutándose
después, código 0. Las 5 tocaron un solo archivo y el diff fue de una línea.

**Secuencia de herramientas de una corrida típica.** Las trazas crudas se
guardaron en el directorio temporal de la sesión y **se han perdido**; esto es
lo que quedó anotado de haberlas leído:

```
  1 listar .
  2 correr node comprobar.js          <- reproduce el fallo
  3 leer_archivo comprobar.js
  4 leer_archivo src/carrito.js       <- devuelve el INDICE (1.132 lineas)
  5 leer_archivo src/carrito.js       <- desde:560 hasta:580, directo a la zona
  6 buscar / leer los que llaman
  ...
  n editar_archivo src/carrito.js     <- una edicion, a la primera
  n+1 correr node comprobar.js        <- codigo 0
  n+2 terminar
```

### 1.2 Qué NO existe

No está roto: **no está construido**. El v1 sí lo tiene, con código y pruebas,
en `..\escuadron`. Verificado con `test -f src/<módulo>.ts` para cada uno:

| Falta | Dónde está en el v1 | Consecuencia hoy |
|---|---|---|
| **Punto de retorno** (git en la sombra) | `puntos.py` | **No hay deshacer.** Un error en el paso 12 no tiene arreglo |
| **Permiso antes de borrar** | `_pedir_permiso_para` en `agente.py` | `borrar` se ejecuta sin preguntar. Verificado: `grep -c permiso src/caja.ts src/bucle.ts` → 0 y 0 |
| **Marco del contenido leído** | `notas.parece_inyeccion` | Un README que dé órdenes llega crudo. Lo dice el prompt; no hay código que lo sujete |
| **Notas del proyecto destino** | `notas.py` | El agente entra sin leer las convenciones de la casa |
| **Hilos / persistencia** | `hilos.py` | La CLI es de un turno. `Conversacion` aguanta varios en memoria |
| **`revisar`** | `revisor.py` | — |
| **`medir`** (maquetación HTML) | `pagina.py` | — |
| **Interfaz web** | `estudio.py`, `web/estudio.html` | Solo terminal |
| **Aislamiento de `correr`** | tampoco lo tiene el v1 | Ver §4.3 |

### 1.3 Archivos, con ruta exacta y qué hace cada uno

Todos **creados** en esta sesión; ninguno preexistía. Tamaños y fechas de
`find -printf` (§7.2).

**Motor — `src/` (10 archivos, 2.839 líneas):**

| Ruta | Qué hace |
|---|---|
| `src/bucle.ts` | **El motor.** `Conversacion.turno()`: presupuesto, `plan` gratis con cupo, freno de cierre, techo duro, aviso proporcional. El prompt de sistema (`SISTEMA`) vive aquí. No imprime: emite |
| `src/caja.ts` | **La superficie de seguridad.** `resolver`, `INTOCABLES`, `PERMITIDOS`, tramos leídos, `leerArchivo`, `escribirArchivo`, `editarArchivo`, `mover`, `borrar`, `correr` |
| `src/lectura.ts` | Topes de los tres ejes, carpetas/extensiones ignoradas, secretos (`esSecreto`/`ocultar`), `motivoNoTexto`, `recorrer`, `buscar`+`formatear`, `arbol`, `esquema` |
| `src/herramientas.ts` | Las 10 herramientas: **una declaración cada una** (Zod). De ahí salen el JSON Schema, el tipo de los argumentos y el despachador |
| `src/edicion.ts` | Edición por texto exacto: `cargar`/`aplicar`/`guardar`, todo-o-nada, CRLF y BOM, y los errores que enseñan a arreglarlo |
| `src/modelo.ts` | **Lo único que habla con el API.** `crearPedir` (streaming + reintentos), `Ensamblador`, `esTransitorio` |
| `src/historial.ts` | Tipos de `Mensaje`, `historialRoto`, `podar` (entre turnos), `encogerResultadosViejos` (dentro del turno) |
| `src/cli.ts` | La cara de terminal. Solo pinta |
| `src/comando.ts` | `partirComando`, `nombreDelPrograma`, `recortarPorElMedio`, `resolverEjecutable`, `comoLanzar` (resuelve un shim `.cmd` a su `.js`) |
| `src/eventos.ts` | **El contrato tipado.** `Evento` (unión discriminada) y `eventosRotos` |

**Pruebas — `pruebas/` (5 archivos, 1.397 líneas, 107 comprobaciones):**

| Ruta | Qué cubre |
|---|---|
| `pruebas/banco.ts` | El arnés: `ModeloDeMentira`, `Banco`, `CajaDePrueba`, `deTipo`, `contesta`, `llamada` |
| `pruebas/caja.test.ts` | Contención, lista blanca, comillas, recorte de salida, los tres topes, binarios, tramos, secretos, índice, esquema, edición, mover/borrar |
| `pruebas/bucle.test.ts` | Saludo, encuadre, lo que el modelo sabe de sí mismo, presupuesto, batching, freno, `normalizarPlan`, herramienta inexistente, turno completo |
| `pruebas/historial.test.ts` | `historialRoto`, `eventosRotos`, `podar`, `encogerResultadosViejos` |
| `pruebas/modelo.test.ts` | `Ensamblador`, `esTransitorio`, el esquema generado |

**Raíz y bancos:**

| Ruta | Qué es |
|---|---|
| `medir.js` | **El banco real.** N corridas contra un modelo de verdad; mide acierta/cierra/pasos/tocados/segundos + histograma. Gasta API; fuera de `npm test` a propósito. Se niega a correr si `dist/` está viejo |
| `package.json` | Scripts y las **2** dependencias de producción |
| `tsconfig.json` | Build: solo `src`, emite a `dist/` |
| `tsconfig.pruebas.json` | Chequeo de tipos: `src` + `pruebas`, sin emitir |
| `CLAUDE.md` | Las reglas permanentes |
| `README.md` | Portada corta |
| `.gitignore` | `.env`, `node_modules/`, `dist/`, `trabajo/` |
| `banco/carrito-original.js` | La copia prístina del fixture. **Fuera de la carpeta de trabajo**, ver §4.7 |
| `banco-lectura/` | El fixture: 6 archivos, con el fallo en `src/carrito.js:568-572` |
| `trabajo/suma.js` | Basura de la tarea 1. Ignorado por git; se puede borrar |

### 1.4 Último punto funcional conocido

**El estado actual del disco.** No hay nada a medio aplicar: 107 pruebas en
verde, tipos limpios, `dist/` más nuevo que `src/`, fixture idéntico al
original. **Hash: `899924d`** (§7.1).

---

## 2. Decisiones tomadas

Las reglas resultantes están en `CLAUDE.md`; aquí va el **porqué**, que es lo
que se pierde.

### 2.1 TypeScript sobre Node, y sin framework de agentes

El motor es un `while` y un `switch`. **Nada de LangChain ni LangGraph.**

El valor de este proyecto no es que funcione: es que el punto de retorno se crea
*antes* de escribir, que las listas de seguridad se declaran al revés, que el
aviso de pasos va después de todos los `tool` para no invalidar el historial.
Todo eso vive en el bucle; un framework lo esconde y el día que necesitas
cambiarlo descubres que no puedes.

**Por qué TS y no seguir en Python:** por distribución, no por calidad. El v1 se
reparte como un `.exe` de 22 MB que tarda 25-30 s en arrancar [VERIFICADO, v1];
esto se reparte con `npx`. **De los 8 agujeros que la auditoría encontró en el
v1, TypeScript no evita ninguno** — está medido y escrito en
`..\escuadron\handoff-v2-typescript.md`.

*Qué la haría cambiar:* nada que se me ocurra.

### 2.2 Dos dependencias de producción, y se cuentan

`openai` y `zod`. El v1 presumía de tener **una** y tenía razón: en un agente
que ejecuta código en la máquina de otro, cada dependencia de producción es
superficie de ataque.

**Descartadas:** `zod-to-json-schema` (zod 4 trae `z.toJSONSchema()`), `dotenv`
(Node trae `process.loadEnvFile()`).

**`openai@7` y no `@4` ni `@5`:** los dos primeros exigen `zod ^3.23.8` y el
install falla (§5.1). `openai@7` acepta `zod ^3.25 || ^4.0`.

### 2.3 El contrato de eventos es una unión discriminada

`Evento` en `src/eventos.ts`, compartido por motor y caras. Es el único
beneficio de TypeScript que se traduce directamente en menos fallos.

En el v1 eran trece formas de dict y la interfaz adivinaba cuál llegaba; costó
un bug real: un `resultado` sin su `herramienta` delante y la interfaz no
pintaba nada — el agente parecía colgado, y solo se veía en el navegador.

**Se ganó el sueldo en esta sesión:** `tsc` paró el build (§5.4).

### 2.4 `pedir` se inyecta en el constructor

`new Conversacion(caja, pedir, modelo)`, no un import global. Es lo que permite
probar el bucle **entero** sin gastar una llamada: 22 de las 107 comprobaciones
son del bucle completo.

**Y es la primera pieza que se monta**, antes que el bucle. En el v1 llegó tarde
y se pagó: cada comprobación costaba minutos y dinero, así que se comprobaba
poco. **Descartado** parchear un símbolo global como hacía el v1.

### 2.5 Una declaración por herramienta (Zod)

`HERRAMIENTAS` en `src/herramientas.ts` es la única fuente. En el v1 cada
herramienta se declaraba **dos veces** —el JSON del esquema y el `if nombre ==`
del despachador— y eran dos sitios para desincronizarse.

**`soloLee` es obligatorio en el tipo.** El v1 declaraba esa lista "al revés"
para que el olvido costara una protección de más; aquí el compilador hace algo
mejor: no te deja añadir una herramienta sin decidirlo.

### 2.6 Leer: tres ejes, y el índice cuando no cabe

Topes: 800 líneas, 60.000 caracteres, 2.000 por línea.

- **2.000 por línea y no menos** [VERIFICADO, v1]: la línea más larga de un
  proyecto real de 24.521 líneas tenía 650 caracteres; solo 3 pasaban de 400.
  Así **jamás toca código escrito por una persona** — importa, porque
  `editar_archivo` exige el texto EXACTO y una línea recortada sería ineditable.
- Sin tope de caracteres, un `.min.js` de 480 KB en UNA línea devolvía
  **480.037 caracteres (~120.000 tokens)** de una sentada [VERIFICADO, v1].

**Decisión tomada y medida en esta sesión:** pedir un archivo **sin rango** que
**no cabe** devuelve su **ÍNDICE**, no su contenido.

Medido: ante 1.132 líneas, el modelo pidió el archivo sin rango, se tragó 800
líneas de relleno, pidió las 333 restantes, y **solo entonces** usó `buscar`:
4 pasos y 47.172 caracteres para localizar una función.

`esquema: true` ya existía, probado y declarado en la herramienta, y **el modelo
no lo alcanzó ni una vez**. Repetirlo en el prompt no lo arregla: el prompt se
lee veinte mensajes antes de la decisión, la herramienta se lee al tomarla.

Ahorro determinista [VERIFICADO]: **46.186 → 8.353 caracteres, 6× menos.**

No cierra puertas: con `desde`/`hasta` da el contenido, y `desde: 1` lo lee
entero a trozos. Si el archivo **no tiene estructura** (un log), el índice no
sirve y se cae al contenido.

**Descartado:** poner el aviso en el prompt (se lee demasiado pronto) y forzar
siempre el índice (rompería leer un log de arriba abajo).

*Qué la haría cambiar:* el A/B de §9, si enseña que no baja los pasos.

### 2.7 Tramos leídos, no un booleano

`Caja.leidos` es `Map<ruta, Array<[desde, hasta]>>`. [VERIFICADO, v1] Con la
marca de "leído" a secas, leídas 1 de 5.000 líneas, `escribir_archivo` se llevó
el archivo entero: de 163.892 caracteres a 10, sin protestar.

`editar_archivo` se queda como estaba —le basta haber visto algo, porque además
exige el texto exacto— pero **pisar el archivo entero exige haberlo visto
entero**. *Propiedad que salió gratis:* se cuenta contra el archivo **como está
ahora**, así que uno que creció por fuera deja de estar visto entero.

### 2.8 El `|` entre el número de línea y el contenido

`  570|  const x`, no `  570   const x`. Con un espacio no hay forma de saber
cuántos espacios son margen y cuántos sangría del código, y `editar_archivo`
exige el texto EXACTO. Costó un turno entero (§4.2).

### 2.9 Secretos: se tapa el valor y no cuenta como leído

`esSecreto` decide **por el nombre**, no por el contenido: adivinar por
contenido falla en los dos sentidos y equivocarse hacia el lado malo cuesta una
clave rotada. `*.example`/`*.sample` quedan fuera.

**Y un secreto NO se apunta como leído.** Si contara, `escribirArchivo` dejaría
reescribirlo y metería los valores **tapados** encima de las claves de verdad.
No una fuga: algo peor, perderlas. Así las dos herramientas de escritura se
niegan solas, sin una regla nueva.

### 2.10 `correr`: sin shell, nunca

`spawnSync(resuelto, args, { shell: false })`. Con `exec()` la orden pasa por un
shell y la lista blanca se salta con un `;` o un `&&`.

**Consecuencia aceptada:** en Windows `npm`/`npx`/`tsc` son `.cmd` y no se
lanzan sin shell. `correr` los **rechaza con un mensaje que lo explica**.
Prefiero una capacidad que falta y está anotada que un hueco silencioso.

### 2.11 Recortar la salida por el MEDIO

Un tercio de cabeza, dos de cola. Un traceback está al final y
`salida.slice(0, tope)` se lo lleva entero [VERIFICADO, v1: 400 líneas de log y
ni la palabra `Traceback`]. La cabeza se queda porque cuando el fallo es al
arrancar, el error sale al principio.

### 2.12 Dos frenos de historial, y uno encoge en vez de podar

`podar` entre turnos; `encogerResultadosViejos` dentro. Dentro de un turno no se
pueden tirar turnos: el único que queda es ese y con él se iría el encargo. Y
**no se borra ningún mensaje**, se recorta su contenido: un `tool` que
desaparece deja su `tool_call` huérfano y eso es un 400 seguro.

### 2.13 Vitest, y el banco aparte

**Descartado `node:test`** (habría mantenido el cero-dependencias, pero las de
desarrollo no se reparten, así que gana el DX). **Descartado `using` /
`Symbol.dispose`** en el arnés: pedía configurar la librería de TypeScript
(§5.7); se usa `cerrar()` en un `finally`.

### 2.14 Dos `tsconfig`

`tsconfig.json` compila solo `src`; `tsconfig.pruebas.json` comprueba `src` +
`pruebas` sin emitir. Con uno solo, `tsc` emitía en `dist/src/` y el `bin`
apuntaba a un archivo inexistente (§5.6).

### 2.15 El guardián de `dist` vive en `medir.js`, no en el README

`medir.js` compara las fechas de `src/` y `dist/` y **se niega a medir** si el
fuente es más nuevo. Un aviso escrito solo funciona si alguien lo lee; esto es
la misma ley cero que rige el resto del proyecto, aplicada a las herramientas
propias.

---

## 3. Trabajo en progreso

**Nada quedó a medias.** La sesión cierra en un punto estable y verificado
(§1.1). Una sola rama (`master`), sin stash y sin cambios sin commitear (§7).

### 3.1 Cómo detectar lo incompleto

- `grep -rn "\[pendiente\]" src/` → **2 ocurrencias** [VERIFICADO]:

```
src/bucle.ts:357   el gancho del punto de retorno, ya colocado en el sitio
                   exacto: justo antes de ejecutar, con `!soloLee(nombre)`
src/caja.ts:503    npm y npx tienen un `.js` dentro que `node` puede lanzar
                   sin shell; es la forma correcta de arreglar el rechazo
                   de los `.cmd`
```

- **No hay ninguna prueba en rojo ni saltada.** 107/107. [VERIFICADO]
- `grep -rn "TODO\|FIXME" src/ pruebas/` → **0**. [VERIFICADO]

### 3.2 Qué falta, por prioridad

1. **El punto de retorno.** Es lo único que hace irresponsable soltar esto en la
   carpeta de otra persona: hoy no hay deshacer.
2. **Volver a medir el banco, ya limpio** (§4.7). La tabla de §1.1 no es
   comparable con nada hasta que se repita.
3. **`npm`/`npx` sin shell.** Sin esto un agente de JavaScript no puede correr
   sus propias pruebas.
4. **El marco del contenido leído** (portar `notas.parece_inyeccion`).
5. **Permiso antes de borrar**, y las notas del proyecto destino.
6. **Aislamiento real de `correr`** (contenedor o usuario aparte).
7. Interfaz web, hilos en disco, `revisar`, `medir`, tree-sitter para el índice.

---

## 4. Bugs conocidos

### 4.1 Los reintentos no se disparaban — ARREGLADO

**Mensaje literal en pantalla:**
```
  ✗ Error: Service temporarily overloaded
```

**Síntoma:** la primera corrida real murió en el paso 4 sin reintentar ni una vez.

**Causa:** NVIDIA manda la saturación **dentro del stream**, así que el SDK la
levanta como un `Error` pelado —su `name` era `Error`, no `APIError`, visible en
el propio mensaje— y `error instanceof APIError` era falso.

**Intento 1:** mirar el tipo, que es lo que había → **falló**, es lo que causó
el bug.
**Intento 2 (el que quedó):** `esTransitorio` mira el tipo **y** el mensaje
(regex `SATURADO`), y sigue rechazando los 4xx que son culpa nuestra —
reintentar un 401 son dos minutos para recibir el mismo error. → **funcionó**,
con 4 comprobaciones en `pruebas/modelo.test.ts`.

**Riesgo residual:** mirar el mensaje es frágil y se sabe. Es un **complemento**
del tipo, nunca su sustituto. El reparto de riesgos no está repartido:
reintentar de más cuesta dos minutos; de menos, tira una tarea ya pagada.

### 4.2 El margen se comía la indentación — ARREGLADO

**Mensaje literal, repetido tres veces seguidas:**
```
  ERROR: La edicion 1 no encontro su texto. NO se ha tocado nada.
  El texto SI esta, pero con otra indentacion. Copialo tal cual sale de
  leer_archivo, con sus espacios.
```

**Síntoma:** `editar_archivo` falló tres veces y el turno se agotó sin cerrar.

**Causa doble:** (a) el formato era `  570   const x`, imposible saber dónde
acaba el margen; (b) el propio mensaje mandaba a copiar de esa salida
ambigua — o sea, a adivinar. Y adivinó tres veces.

**Intento 1 (los dos que quedaron):** separador `|` en la lectura, y el error
ahora **devuelve el texto exacto del archivo** entre líneas de guiones
(`textoExactoEquivalente` en `src/edicion.ts`). → **funcionó**: en las 5
corridas del banco, `editar_archivo`×5, una edición por corrida, todas a la
primera.

**Descartado:** auto-aplicar la corrección de indentación. En un lenguaje donde
la sangría es sintaxis, "arreglársela" es cambiar lo que el modelo pidió.

### 4.3 La caja contiene rutas, NO ejecución — ABIERTO, y no se cierra así

`correr` arranca programas y un programa hace lo que quiera. La lista blanca
mira el ejecutable, **nunca los argumentos**: `node -e`, `pip install` (corre el
`setup.py` de lo que baje) y `npx` son la misma puerta. [VERIFICADO, v1]
`python -c open('C:/.../fuera.txt','w').write('x')` escribió fuera y devolvió 0.

**No es un bug que se arregle con una lista mejor.** Contenerlo pide aislamiento
del sistema operativo. Lo que sí se hizo: que la **promesa** sea verdad. El
docstring de `Caja` lo dice entero.

### 4.4 Varianza alta entre corridas — ABIERTO, y es información

**8, 10, 12, 12, 14 pasos** con el mismo modelo, banco y código. Con esa
dispersión, atribuirle a un cambio la diferencia entre 10 y 12 es vender ruido
como mejora. Consecuencia: **cualquier afirmación sobre pasos necesita N≥5 por
configuración.**

### 4.5 Sin deshacer — ABIERTO

Ver §3.2.1. Es el riesgo más serio de soltar esto hoy.

### 4.6 `borrar` no pregunta — ABIERTO

El v1 tiene portero; el v2 no. Verificado: `grep -c "permiso" src/caja.ts
src/bucle.ts` → `0` y `0`. Sí protege `.git` y sí exige `recursivo: true` para
una carpeta con contenido.

### 4.7 El banco estaba contaminado — ARREGLADO, falta volver a medir

**Síntoma:** la copia prístina vivía en `banco-lectura/.original/carrito.js`,
**dentro de la carpeta de trabajo**. `.original` no está en
`CARPETAS_IGNORADAS`, así que el agente veía 7 archivos en vez de 6. Salida
literal de la comprobación:

```
7 archivos:
.original/carrito.js
README.md
comprobar.js
package.json
src/api.js
src/carrito.js
src/utilidades.js
--- buscar precioFinal ---
"precioFinal": 6 coincidencias en 4 archivos
```

**Alcance:** las 5 corridas de §1.1 se hicieron así.

**Arreglo:** movida a `banco/carrito-original.js`, fuera de la caja.
**Verificado** después: `listar` devuelve 6 archivos.

**Pendiente:** repetir `npm run construir && node medir.js 5` y sustituir la
tabla de §1.1.

### 4.8 `engines` decía `node >=20` y era falso — ARREGLADO

`src/cli.ts` usa `process.loadEnvFile()`, **añadido en v20.12.0 y v21.7.0**
[VERIFICADO contra la documentación de Node el 12-09-2026]. Con un Node 20.0 la
CLI reventaría al leer el `.env`. `engines` ahora dice `>=20.12.0`.

Sigue en pie que **solo se ha ejecutado en v24.15.0** [SUPUESTO que funciona en
20.12–23.x].

### 4.9 `correr` no veía los binarios del proyecto — ARREGLADO el 12-09-2026

`resolverEjecutable` **solo recorre el `PATH`**, y las herramientas de un
proyecto de Node viven en `node_modules/.bin`. Salida literal, comprobada hoy:

```
  npm --version    -> ERROR: 'npm' en esta maquina es un .cmd, y esos necesitan un shell...
  npx --version    -> ERROR: 'npx' en esta maquina es un .cmd, y esos necesitan un shell...
  tsc --version    -> ERROR: 'tsc' esta permitido pero no esta instalado en esta maquina.
  vitest --version -> ERROR: 'vitest' esta permitido pero no esta instalado en esta maquina.
  node --version   -> codigo de salida: 0
  git --version    -> codigo de salida: 0
```

`tsc` y `vitest` **sí estaban instalados** (`node_modules/.bin/tsc`,
`node_modules/.bin/vitest`); simplemente no estaban en el `PATH`. Es decir: de
los 18 nombres que tenía `PERMITIDOS`, en un proyecto de Node el agente solo
podía usar `node` y `git` de verdad.

**Consecuencia:** el agente **no puede correr las pruebas del proyecto en el que
trabaja.** Eso rompe el ciclo escribir → ejecutar → comprobar, que es el motivo
de que exista un agente de código. Es más grave de lo que decía la nota
anterior, que solo hablaba de `npm`/`npx`.

**Arreglo (dos piezas, las dos hacían falta):**

1. `Caja.binesDelProyecto()` reúne los `node_modules/.bin` desde la carpeta
   donde se ejecuta **subiendo hasta la raíz de la caja** — un monorepo tiene
   sus dependencias arriba, y es la misma búsqueda que hace `npm run`.
   `resolverEjecutable(nombre, carpetasExtra)` los mira **antes** que el `PATH`:
   la herramienta del proyecto gana a la global.
2. `comoLanzar()` traduce un shim a algo lanzable sin shell. **No parsea el
   `.cmd`**, aunque la ruta esté ahí dentro: lee el `bin` del `package.json`
   del paquete que lo declara, que es donde npm dice oficialmente que está. Y
   cubre las dos disposiciones — `node_modules/.bin/x.cmd` → paquete en
   `../x`; `<nodejs>/npm.cmd` → paquete en `./node_modules/npm`.

**Resultado, comprobado ejecutando cada nombre uno a uno en este proyecto:**

```
  antes:   2 de 18   (solo node y git)
  ahora:  15 de 17   se encuentran en disco y se lanzan
```

`PERMITIDOS` pasó de 18 nombres a 17 porque **`type` se quitó** (§4.13). De los
17 que quedan, los 2 que no se encuentran son `pytest` y `python3`, que
sencillamente **no están instalados en esta máquina** — comportamiento
correcto.

*Ojo al medir:* un barrido con `--version` da 14 y no 15, porque `where` existe
y funciona (`where node` → código 0) pero no tiene esa bandera. La bandera del
barrido no es la prueba de que un ejecutable esté.

### 4.12 `tsc` se resolvía al ejecutable de `nanoid` — ARREGLADO, y casi se cuela

Bug **de este mismo arreglo**, cazado por la prueba de integración de §4.10.

**Salida literal:**
```
tsc --version -> codigo de salida: 1
                 --- stderr ---
                 Unknown argument --version
```

**Causa:** `"bin"` en un `package.json` admite dos formas. La larga
(`{"tsc": "./bin/tsc"}`) lleva el nombre; la corta (`"bin": "./cli.js"`) no, y
significa *"se llama como el paquete"*. Yo aceptaba la corta **para cualquier
nombre pedido**, así que al recorrer `node_modules` el primer paquete que la
usara ganaba. `nanoid` la usa y va antes por orden alfabético.

**Arreglo:** con la forma corta se comprueba que `package.name` (sin el ámbito)
sea el nombre pedido. Con prueba de regresión que cita este caso.

**Por qué merece estar escrito:** un ejecutable que corre **otro programa** y
devuelve un error plausible es de lo peor que le puede pasar a un agente —
parece que falló su comando, y se pone a arreglar lo que no está roto.

### 4.13 `type` estaba en la lista blanca y nunca podría funcionar — ARREGLADO

Al probar los nombres uno a uno, `type` era el único que fallaba por **no
existir en disco**, no por no estar instalado: es un builtin de `cmd.exe`, así
que solo correría con shell — y aquí no hay shell a propósito (§2.10).

Un nombre en la lista blanca que nunca puede funcionar solo sirve para que el
modelo gaste un paso intentándolo. Quitado. `cat` hace lo mismo y sí funciona,
y el error de `correr` se lo ofrece.

**Se queda en `NO_VERIFICAN` (`src/bucle.ts`) a propósito.** Esa lista se
declara al revés —enumera lo que NO demuestra nada— y sacarlo de ahí solo
ganaría un agujero el día que alguien lo readmita en `PERMITIDOS`. Hay una
prueba que lo fija.

**Y de paso salió un error de este handoff:** decía «17 nombres» en cuatro
sitios cuando eran **18**. `PERMITIDOS.size` lo desmintió. Corregido; hoy son
17 de verdad.

### 4.10 La rama de los `.cmd` no tenía NI UNA prueba — ARREGLADO

Era una rama de un camino sensible a la seguridad —la que impide que alguien la
"arregle" metiendo `shell: true`— y no había nada que avisara si se rompía.

Ahora hay **8 comprobaciones** en `pruebas/caja.test.ts`, de dos clases a
propósito: cinco **sintéticas** (montan un `node_modules` de mentira en un
temporal, así que no dependen de la máquina) y dos **de integración** que
corren `npm --version` y `tsc --version` de verdad — esas sí dependen de esta
máquina, y esa es justamente su utilidad: dicen si el agente puede trabajar
aquí. La octava es la regresión de §4.12.

### 4.11 `npm pack` publicaría el banco entero — ABIERTO

`package.json` no tiene campo `files`, y no hay `.npmignore`. Salida literal:

```
npm warn gitignore-fallback No .npmignore file found, using .gitignore...
npm notice 4.8kB  CLAUDE.md
npm notice 40.4kB banco-lectura/src/carrito.js
npm notice 40.4kB banco/carrito-original.js
npm notice ...    dist/*.js.map
```

Se publicarían ~80 KB de fixture, el handoff, el `CLAUDE.md` y los source maps.
Se arregla con `"files": ["dist", "README.md"]` en `package.json`. **No se hizo
en esta sesión** para no tocar el empaquetado sin poder probar una publicación.

---

## 5. Trampas

Todas se pisaron en esta sesión.

### 5.1 `openai@4` no convive con `zod@4`

**Error literal:**
```
npm error Conflicting peer dependency: zod@3.25.76
npm error   peerOptional zod@"^3.23.8" from openai@4.104.0
```

`openai@4` y `@5` piden `zod ^3.23.8`; **`openai@7` acepta `zod ^3.25 || ^4.0`**.

**Y peor que el fallo:** el harness reportó el comando como *completado con
código 0* mientras el log decía `npm error`, y llegué a afirmar que había
instalado bien. **Comprueba `node_modules`, no el código de salida.**

### 5.2 La tubería se traga el código de salida

`comando | tee x` y `comando | head` devuelven el código de `tee`/`head`. Lo
pisé **tres veces** en esta sesión; la última, los `git ... 2>&1 | head` de §7
dijeron `EXIT: 0` cuando git había fallado.

**Regla:** redirige a un archivo (`> traza.txt 2>&1`) y lee `$?` inmediatamente.

### 5.3 En JavaScript `100/0` es `Infinity`, no un error

Mi primer fixture tenía `100 / (100 - descuento)` con `descuento = 100`,
esperando que reventara: `bruto / Infinity` da `0`, que era **justo el resultado
esperado**. El fixture pasaba y no probaba nada.

**Regla:** un fixture que no falla no es un fixture. Córrelo antes.

### 5.4 `find()` NO estrecha una unión discriminada

**Error literal:**
```
pruebas/bucle.test.ts(345,20): error TS2339: Property 'texto' does not exist on type 'Evento'.
```

**No lo silencies con `as`.** Usa `deTipo(eventos, "resultado")` de
`pruebas/banco.ts`, que lleva el predicado de tipo.

### 5.5 La coincidencia por subcadena engaña al escribir pruebas de edición

Dos pruebas mías fallaron por esto y **el código estaba bien**:
- `"return 1"` **sí** está dentro de `"    return 1"`.
- `"  return 1"` (2 espacios) **sí** está dentro de `"    return 1"` (4).

Para provocar un fallo de indentación hay que mandar **más** sangría que la del
archivo (8 contra 4). Y en el índice, una función de una línea mete el cuerpo en
la declaración, así que el índice **sí** lo contiene: escribe los fixtures con
el cuerpo en su propia línea.

### 5.6 `rootDir` + `include` mandan a `dist/src/`

Con un `tsconfig.json` que incluía `src` y `pruebas`, `tsc` puso todo en
`dist/src/` y el `bin` apuntaba a un archivo inexistente. Arreglado con los dos
tsconfig (§2.14).

### 5.7 `using` / `Symbol.dispose` pide configurar la librería

`implements Disposable` no compila con `lib: ["ES2023"]`. Se cambió a `cerrar()`
en un `finally`.

### 5.8 En Node 24, un `.cmd` no se lanza sin shell

**No lo arregles poniendo `shell: true`** — eso abre exactamente la puerta que
`shell: false` cierra (§2.10). La salida buena es llamar al `.js` con `node`.
**[DESCONOCIDO: ¿desde qué versión de Node se comporta así? Solo se ha visto en
v24.15.0.]**

### 5.11 Una lista blanca en verde no significa que lo de dentro funcione

Las pruebas no ejecutaban ninguno de los ejecutables permitidos a través de
`correr`, así que la batería estaba en verde mientras **quince de los
diecisiete eran inalcanzables** (§4.9). Se descubrió comprobando a mano, no por
una prueba en rojo.

**La lección, ya con prueba que la sujeta:** si añades un nombre a
`PERMITIDOS`, comprueba que `correr` lo encuentra **de verdad** en una carpeta
de trabajo real. Hay un comprobador de una línea para eso:

```bash
npm run construir && node --input-type=module -e "import {Caja,PERMITIDOS} from './dist/caja.js'; const c=new Caja(process.cwd()); for (const p of [...PERMITIDOS].sort()) console.log((c.correr(p+' --version').includes('codigo de salida: 0')?'OK ':'.. ')+p);"
```

Hoy da **14 de 17** con esa bandera. Los que no responden a `--version`:
`pytest` y `python3` (no instalados en esta máquina) y `where` (existe y
funciona, pero no tiene `--version`). Es decir, **15 de 17 se encuentran y se
lanzan**; el barrido con `--version` subestima.

### 5.9 Medir con `dist/` viejo

`npm test` lee el fuente; `medir.js` lee `dist/`. Editar `src` y medir sin
construir mide el código viejo: **no falla, miente.** Ya hay guardián (§2.15),
pero la asimetría sigue ahí.

### 5.10 Un panel de navegador abierto deja procesos de Edge sueltos

Sin relación con este repo, pero costó un diagnóstico: llenó la máquina de
procesos `msedge` y puso en rojo una suite del **v1** que abre un navegador. La
suite pasaba lanzada a mano. Si algo temporizado se pone rojo, mira la carga de
la máquina antes de tocar el código.

---

## 6. Comandos y entorno

Los comandos del día a día están en **`CLAUDE.md`**; aquí solo lo que no cabe
allí.

### 6.1 Correr el agente de verdad (gasta API)

```bash
npm run construir
node dist/cli.js "lo que quieras" --dir trabajo --pasos 14 --modelo <id>
```

Opciones: `--dir` (por defecto `trabajo`), `--pasos`, `--modelo`, `--base-url`,
`--ayuda`. **Código de salida 0 si cerró con `terminar`, 1 si se agotó** — un
turno agotado dejó trabajo a medias y quien lo llame tiene que saberlo.

### 6.2 El banco (gasta API)

```bash
npm run construir && node medir.js 5
```

Se niega con código 2 si `dist/` está viejo. Restaura `banco-lectura/` entre
corridas y al terminar; código 0 solo si **todas** aciertan.

### 6.3 Configuración usada en TODAS las medidas de esta sesión

```
proveedor:  NVIDIA NIM (compatible con la API de OpenAI)
base-url:   https://integrate.api.nvidia.com/v1
modelo:     nvidia/nemotron-3-super-120b-a12b
```

**Ningún otro modelo ni proveedor se ha probado nunca.**

### 6.4 Variables de entorno — dónde están, no sus valores

| Variable | Quién la lee | Dónde vive el valor |
|---|---|---|
| `OPENAI_API_KEY` | `src/cli.ts`, `medir.js` | En el entorno, o en un `.env` del directorio desde el que se lanza |
| `OPENAI_BASE_URL` | `src/cli.ts`, `medir.js` | Igual |
| `ESCUADRON_MODELO` | `src/cli.ts`, `medir.js` | Igual. Es el modelo por defecto si no se pasa `--modelo` |
| `NO_COLOR` | `src/cli.ts` | Apaga el color |

**Este proyecto NO tiene `.env` propio ni `.env.example`.** Si no hay
`OPENAI_API_KEY` en el entorno, `medir.js` busca la clave `NVIDIA_API_KEY_MUSE`
en **`..\escuadron\.env`** — el `.env` del proyecto v1. No se copió a propósito:
una clave duplicada es una clave que rotar dos veces. **Si el v1 se mueve o se
borra, el banco deja de encontrar la clave.**

### 6.5 Versiones — VERIFICADO en esta máquina

```
SO:          Windows 11
node:        v24.15.0
npm:         11.12.1
bun:         no instalado
```

Dependencias declaradas en `package.json`:

```
produccion:  openai ^7.15.0        (instalado: 7.15.0)
             zod    ^4.6.2         (instalado: 4.6.2)
desarrollo:  @types/node ^24.0.0
             typescript  ^5.7.0
             vitest      ^5.0.0
```

`npm ls --omit=dev --depth=0` devuelve exactamente esas dos de producción.
`npm install` reportó **42 paquetes, 0 vulnerabilidades**.

---

## 7. Estado del repo

### 7.1 Salida literal de los comandos de reconocimiento

Ejecutados en `C:\Users\samuel\escuadron-v2` el 12 de septiembre de 2026:

```
$ git status
fatal: not a git repository (or any of the parent directories): .git

$ git log --oneline -5
fatal: not a git repository (or any of the parent directories): .git

$ git stash list
fatal: not a git repository (or any of the parent directories): .git

$ git rev-parse HEAD
fatal: not a git repository (or any of the parent directories): .git
```

**Esa era la situación al empezar el cierre: no había repositorio.** Se creó
en esta misma sesión, a petición del usuario. Salida literal de después del
primer commit:

```
$ git log --oneline -5
899924d esqueleto del agente: motor, caja, lectura, pruebas y banco

$ git rev-parse HEAD
899924d818cf7391d6e5a88209ebd0e77afedf82

$ git branch --show-current
master

$ git status --short
(nada: arbol limpio)
```

Por tanto, **a fecha de `899924d`**:

- **Rama actual:** `master`. No hay otras.
- **Cambios sin commitear:** ninguno.
- **Stash:** vacío.
- **Archivos sin trackear:** ninguno (`node_modules/`, `dist/` y `trabajo/`
  están ignorados a propósito).
- **Hash del último commit estable:** `899924d818cf7391d6e5a88209ebd0e77afedf82`.
- **Remoto:** ninguno. El repositorio **solo está en esta máquina**; no se ha
  subido a ningún sitio.

**Qué se comprobó antes de commitear**, y cómo, para no tener que fiarse:

1. Que no entraba ningún `.env` ni archivo de claves: `git diff --cached
   --name-only` filtrado → ninguno.
2. Que no entraba ningún **valor** de clave: se leyeron las 3 claves reales de
   `..\escuadron\.env` y se buscó cada una con `git grep --cached -F`, sin
   imprimirlas → **0 de 3**.
3. El escáner de patrones sí marcó `nvapi-secreto-de-verdad` en
   `pruebas/caja.test.ts`. Es la **clave falsa** que usa la prueba de §2.9 para
   comprobar que los secretos se tapan. No es un fallo; es la prueba.
4. Que no se colaban `node_modules/`, `dist/` ni `trabajo/` → ninguno.

Entraron **31 archivos**.

### 7.2 Archivos en disco — salida literal de `find`

Sin `node_modules/`, `dist/` ni `package-lock.json`:

```
2026-09-12 11:25       294  ./.gitignore
2026-09-12 12:23      4787  ./CLAUDE.md
2026-09-12 11:25      3235  ./README.md
2026-09-12 11:33        66  ./banco-lectura/README.md
2026-09-12 11:33       618  ./banco-lectura/comprobar.js
2026-09-12 11:33        19  ./banco-lectura/package.json
2026-09-12 11:33       129  ./banco-lectura/src/api.js
2026-09-12 11:53     40398  ./banco-lectura/src/carrito.js
2026-09-12 11:33        79  ./banco-lectura/src/utilidades.js
2026-09-12 11:53     40398  ./banco/carrito-original.js
2026-09-12 12:22     36378  ./handoff.md
2026-09-12 12:19      7105  ./medir.js
2026-09-12 11:24       908  ./package.json
2026-09-12 11:22      4543  ./pruebas/banco.ts
2026-09-12 11:22     15016  ./pruebas/bucle.test.ts
2026-09-12 11:49     19508  ./pruebas/caja.test.ts
2026-09-12 11:13      5852  ./pruebas/historial.test.ts
2026-09-12 11:35      6906  ./pruebas/modelo.test.ts
2026-09-12 11:11     19860  ./src/bucle.ts
2026-09-12 12:19     23563  ./src/caja.ts
2026-09-12 11:19      5337  ./src/cli.ts
2026-09-12 11:04      4609  ./src/comando.ts
2026-09-12 11:49      9300  ./src/edicion.ts
2026-09-12 11:00      2992  ./src/eventos.ts
2026-09-12 11:50     13496  ./src/herramientas.ts
2026-09-12 11:01      6034  ./src/historial.ts
2026-09-12 11:02     18726  ./src/lectura.ts
2026-09-12 11:36      6638  ./src/modelo.ts
2026-09-12 11:32        62  ./trabajo/suma.js
2026-09-12 11:24       902  ./tsconfig.json
2026-09-12 11:24       348  ./tsconfig.pruebas.json
```

Nota: la fecha de `src/caja.ts` (12:19) es de un `touch` hecho para probar el
guardián de §2.15; **su contenido no cambió desde las 11:50.** Las de
`handoff.md` y `CLAUDE.md` son anteriores a esta reescritura.

---

## 8. Preguntas abiertas

Ninguna tiene respuesta hoy. Están escritas como preguntas a propósito.

1. **[DESCONOCIDO: ¿el índice de §2.6 baja los pasos, o solo ahorra contexto?]**
   Lo único medido es el ahorro de contexto (6×, determinista). El efecto sobre
   los pasos está tapado por la varianza de §4.4. Se responde con el A/B de §9.
2. **[DESCONOCIDO: ¿se mantiene el 5/5 con el banco limpio?]** La medida de
   §1.1 se tomó contaminada (§4.7).
3. **[DESCONOCIDO: ¿agrupa el modelo varias herramientas en una respuesta?]** En
   el banco no lo hizo nunca, pero la tarea era casi toda secuencial, así que no
   prueba nada. Hace falta una tarea con varios archivos independientes.
4. **[DESCONOCIDO: ¿cuántas veces acierta en tareas distintas?]** El banco tiene
   **una** tarea. 5/5 en ella no dice nada de la siguiente.
5. **[DESCONOCIDO: ¿cómo se comporta con otro modelo o proveedor?]** Cero datos
   fuera del 120B de NVIDIA.
6. ~~versión mínima de Node~~ — **RESUELTO el 12-09-2026**: `process.loadEnvFile()`
   se añadió en **v20.12.0 / v21.7.0**. `engines` corregido a `>=20.12.0` (§4.8).
7. **[DESCONOCIDO: ¿desde qué versión de Node falla lanzar un `.cmd` sin
   shell?]** — ver §5.8. Solo se ha visto en v24.15.0. Importa poco mientras
   §4.9 siga abierto, porque la solución (resolver el `.js` y llamar a `node`)
   no depende de la versión.
8. **[DESCONOCIDO: cuánto costó en tokens o dinero esta sesión.]** No se midió y
   el endpoint usado no devolvía contadores de uso al cliente. Si importa, hay
   que instrumentarlo en `src/modelo.ts`.
9. **Decisión pendiente:** ¿el punto de retorno usa `git` del sistema (como el
   v1) o algo propio? El v1 lo resolvió con `git --git-dir` fuera de la carpeta
   del usuario y funciona; no se ha evaluado ninguna alternativa aquí.

---

## 9. Próximos pasos

### Paso 0 — Verificar que el punto de partida funciona, antes de tocar nada

```bash
cd C:\Users\samuel\escuadron-v2
npm run todo
```

**Tiene que decir `Tests 107 passed (107)` y no sacar ningún `error TS`.** Si no,
para y averigua por qué antes de escribir una línea: el estado que este
documento describe ya no es el que hay.

Y comprueba que el banco está en su estado de partida:

```bash
node banco-lectura/comprobar.js
```

**Tiene que fallar** (`2 caso(s) mal`, código 1). Si pasa, alguien corrió el
agente y no restauró:
`cp banco/carrito-original.js banco-lectura/src/carrito.js`

### Paso 1 — ~~`git init` y primer commit~~ HECHO; falta la copia fuera

Hecho al cerrar esta sesión (§7.1). **Pero el repositorio solo está en esta
máquina**: si falla el disco, se pierde igual. Lo que queda es subirlo a un
repositorio **privado**:

```bash
git remote add origin <url-del-repositorio-privado>
git push -u origin master
```

**[DESCONOCIDO: ¿dónde se aloja — GitHub, otro? ¿Con qué cuenta?]** Es decisión
del usuario; no se hizo nada.

### Paso 2 — Volver a medir el banco, ya limpio

```bash
npm run construir && node medir.js 5
```

Sustituye la tabla de §1.1 por la nueva, con fecha. **Si baja de 5/5, eso
también se escribe:** un banco que solo se apunta cuando sale bien no mide nada.

### Paso 3 — El punto de retorno

1. **La prueba primero**, en `pruebas/puntos.test.ts`: que el punto se cree
   **antes** del primer cambio del disco y **una sola vez** por turno, y que un
   turno que solo lee no cree ninguno. El arnés para esto es un espía que anote
   **cómo estaba la carpeta** en el momento de crearlo — eso es lo que prueba el
   orden, y no que se llamara.
2. `src/puntos.ts`: git en la sombra, con `--git-dir` **fuera** de la carpeta
   del usuario y `--work-tree` apuntando a ella. Nunca dentro de su repositorio.
   Se crea **en diferido**, solo cuando de verdad se va a tocar algo
   [VERIFICADO, v1: 0,55 s en un proyecto normal, hasta 25 s la primera vez en
   uno grande; sin diferir se lo cobras también a quien solo dice "hola"].
3. Engánchalo en `src/bucle.ts`, donde está el único comentario `[pendiente]`,
   con la condición `!soloLee(nombre)`.
4. `npm run todo` en verde y `node medir.js 5` para confirmar que no cambia el
   resultado del banco.

### Paso 4 — ~~Que el agente pueda correr las herramientas del proyecto~~ HECHO

Se hizo el 12-09-2026. Ver §4.9, §4.10, §4.12 y §4.13. De 2 de 18 ejecutables
alcanzables a **15 de 17**, con 10 comprobaciones nuevas. Nada pendiente de
este hilo.

### Paso 5 — El A/B que quedó sin hacer

Bandera de entorno `ESCUADRON_SIN_INDICE=1` que desactive el índice de §2.6, y
`node medir.js 5` con ella y sin ella. **Compara medianas, no corridas
sueltas.** Apunta el resultado aquí, con fecha, tenga el signo que tenga. Es lo
que responde la pregunta 1 de §8.

---

## Apéndice — cómo está hecho el banco, y cómo añadirle otra tarea

Es lo que más valor tiene de lo que queda: hoy el banco tiene **una** tarea.

`banco-lectura/` es un proyecto de 6 archivos:

| Archivo | Papel |
|---|---|
| `src/carrito.js` | 1.132 líneas. 160 funciones `normalizarCampoN` de relleno y, en la **línea 568**, `precioFinal` con el fallo |
| `comprobar.js` | El juez. Tres casos; con el fallo puesto salen 2 mal y devuelve código 1 |
| `src/api.js`, `src/utilidades.js`, `README.md`, `package.json` | Contexto, para que `buscar` tenga dónde encontrar cosas |

El fallo: `const aplicable = items.length > 1 ? descuento : 0;` — el descuento
no se aplica con un solo artículo. **Es de caso borde a propósito:** un fallo
que rompe todo se encuentra sin leer, y entonces el banco no mide leer.

**El script que generó el fixture no se guardó** (era código en línea en la
terminal). El fixture está entero en disco; para hacer otro hay que escribirlo
a mano siguiendo estas tres reglas, que salieron de equivocarme:

1. **El juez es un programa, no una opinión.** Un `comprobar.js` que devuelva 0
   o 1. Lo que decide si acertó es el intérprete corriendo después.
2. **Córrelo y comprueba que FALLA antes de usarlo** (§5.3).
3. **Nada dentro de la carpeta de trabajo que no vería un proyecto de verdad**
   (§4.7). Las copias prístinas van en `banco/`.

---

*Cierre: 12 de septiembre de 2026. Último commit con código: **`899924d818cf7391d6e5a88209ebd0e77afedf82`**
en `master` (este handoff va en el commit siguiente). Verificado al cerrar:
107/107 pruebas en verde, tipos limpios, `dist/` al día, fixture idéntico al
original, árbol limpio.*
