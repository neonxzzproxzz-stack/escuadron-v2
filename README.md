# escuadron

Agente de código: el modelo pide herramientas y **tu máquina las ejecuta**,
dentro de una carpeta y solo ahí.

```bash
npx escuadron "arregla el bug de bot.js, falla al leer un JSON vacío" --dir mi-proyecto

# y si prefieres ver qué haría antes de dejarle tocar nada:
npx escuadron "arregla el bug de bot.js" --dir mi-proyecto --plan
```

Con `--plan` solo puede leer, buscar y listar: no escribe, no borra y no ejecuta
programas. Termina contándote el plan que seguiría, y lo ejecutas tú quitando la
bandera.

## Poner límites al agente en tu proyecto

Un `escuadron.json` en la carpeta de trabajo:

```json
{ "permisos": { "deny": ["correr(npm publish*)", "escribir_archivo(migraciones/*)"] } }
```

Lo prohibido no se pregunta: se niega, y al agente se le dice de qué regla viene
para que no lo intente por otro lado. La forma corta `"borrar"` equivale a
`"borrar(*)"`, y el `*` cruza las barras (`migraciones/*` también tapa
`migraciones/2026/01.sql`).

**Este archivo solo puede restringir.** Si trae `allow` o `ask`, se ignoran y se
te avisa. Es a propósito: la carpeta de trabajo puede ser un repositorio que
acabas de descargar, y un `allow` de ahí sería la forma de que un tercero se
autorice solo. Lo peor que consigue un repo ajeno con esto es que el agente haga
menos cosas.

## Lo que cuesta cada turno

Al cerrar, el agente dice cuántos tokens gastó. Si le pones los precios de tu
proveedor, también te dice el dinero:

```bash
# por millón de tokens, como los publica tu proveedor
ESCUADRON_PRECIOS='{"deepseek-v4.1-flash":{"entrada":0.14,"salida":0.28}}'
```

No hay tabla de precios por defecto **a propósito**: las tarifas cambian y son
distintas en cada proveedor, así que un precio escrito aquí caducaría sin avisar
y saldría en tus tablas con cara de dato medido. El nombre casa por prefijo, así
que `deepseek-v4.1-flash` vale también para `deepseek-v4.1-flash:free`.

Dos cosas que **no** hace: si el proveedor no manda el gasto, lo dice en vez de
enseñar un cero; y si lo mandó en unos pasos y en otros no, marca el total como
`PARCIAL`. El banco (`node medir.js`) trae la misma columna, que es lo que
permite comparar dos proveedores por dinero y no solo por pasos.

## Respuestas más largas

Cada respuesta del modelo lleva un tope de tokens (32.768 si no pones otro), y un
archivo que no cabe en una respuesta hay que escribirlo en trozos. Si tu modelo
admite respuestas más largas (o necesitas uno más bajo), ponle el suyo en `topes.json`, junto a
`recuerdo.json` (`%LOCALAPPDATA%\escuadron\topes.json` en Windows,
`~/.local/share/escuadron/topes.json` en el resto), por proveedor y modelo:

```json
{"version":1,"maxTokens":{"https://integrate.api.nvidia.com/v1":{"nvidia/nemotron-3-ultra-550b-a55b":16384}}}
```

Entre 1.024 y 131.072. `ESCUADRON_MAX_TOKENS=16384` manda sobre el archivo, para
todos los modelos: es para probar. Lo que no vale se dice y no se usa. Con un
tope mayor, también se espera más a un proveedor que no manda nada (algunos
guardan la respuesta entera hasta el final): 300 s con 8.192, 594 s con 16.384,
1.187 s con 32.768.
Si el proveedor rechaza el tope, el error dice dónde bajarlo.

## Comandos guardados

Los encargos que repites, escritos una vez. Pon un `.md` en tu carpeta de
comandos (`%LOCALAPPDATA%\escuadron\comandos` en Windows,
`~/.local/share/escuadron/comandos` en el resto) — por ejemplo `fallo.md`:

```
Corrí $ARGS. Esperaba que pasara. Arréglalo con una prueba en rojo primero,
y sin gastar API.
```

Y se usa así:

```bash
npx escuadron /fallo "npm test, y peta en tarifas.js"
```

Donde esté `$ARGS` entra lo que escribas detrás. Si la plantilla no lo lleva, se
añade al final: lo que teclees no se pierde nunca. Si pides uno que no existe, te
dice cuáles tienes.

Son **tuyos, no del proyecto**: el texto de un comando se convierte en tu
encargo, así que leerlo de un repositorio descargado sería dejar que un tercero
hable con tu voz.

El modelo nunca ejecuta nada por su cuenta: solo dice qué quiere hacer. Este
código lo ejecuta, comprueba que esté permitido, y le devuelve el resultado.
Ese bucle es lo que convierte un modelo en un agente; el modelo es el mismo.

## Empezar

```bash
npm install
npm run todo                      # tipos + todas las comprobaciones; ninguna gasta API
npm run construir
node dist/cli.js "lo que quieras" --dir trabajo
```

La clave sale de `OPENAI_API_KEY` o de un `.env` al lado. Con `--base-url`
apunta a cualquier proveedor compatible con la API de OpenAI.

## Ver el código de verdad

En proyectos TypeScript, JavaScript y Python, la herramienta `ver_codigo` le da al
agente lo que un texto no puede: dónde se declara **ese** símbolo, quién lo usa y
qué errores hay, sin correr nada y sin confundir un comentario con código.

- **TypeScript y JavaScript**: el compilador, en otro hilo. Referencias y errores de
  tipos de verdad; gasta unos 170 MB y los suelta si nadie lo usa. Lo de
  `node_modules` no lo mira.
- **Python**: el `ast` de tu intérprete (3.8 o más nuevo), sin instalar nada. Como
  Python no tiene tipos sin correrlo, las referencias van por nombre (y avisa de lo
  que se llama igual) y los errores son los de sintaxis y sangría.

Después de editar uno de esos archivos, el agente recibe sin pedirlo los errores que
el cambio dejó en él (solo los nuevos). En ninguno de los dos `errores` sustituye a
correr el código. `ESCUADRON_SIN_VISION=1` lo apaga, para medir con y sin;
`ESCUADRON_SIN_AVISO=1`, solo los errores tras editar.

## Afinar: el agente mejora con el trabajo

El modelo no cambia; lo que cambia es su **oficio**, un texto corto con costumbres
de trabajo que va en el prompt de sistema. Con `afinar`, el agente corre una tarea,
propone cambios a su oficio mirando lo que hizo, los prueba, compone el mejor, y un
programa decide si se queda:

```bash
node afinar.js lectura --control edicion   # con N=5; gasta API
node afinar.js --ver                       # lo aprendido y lo que se intentó
node afinar.js --olvidar                   # vuelve al agente de fábrica
```

Se queda solo si acierta más o gasta menos, sin empeorar las tareas de control, y
si esa diferencia no se explica por la suerte: los modelos varían de una corrida a
otra, y con N=5 solo se ven las mejoras grandes.
Solo puede cambiar **texto**: ni la caja ni los permisos, y no puede decir quién es
el agente ni quitarle comprobaciones. Hay un oficio por modelo, vive en tu carpeta
de datos y al arrancar se avisa de que se cargó. `ESCUADRON_SIN_OFICIO=1` lo apaga.

## Deshacer

Antes del primer cambio de cada turno se guarda un **punto de retorno** en un
git aparte, fuera de tu carpeta: tu repositorio, si lo tienes, no se toca. La
orden para volver sale en pantalla en cuanto el punto existe.

```bash
node dist/cli.js --puntos --dir trabajo              # los puntos guardados
node dist/cli.js --deshacer <punto> --dir trabajo    # volver; deja otro punto para rehacer
```

Lo que no entra en un punto: `node_modules`, `dist`, `build` y demás cosas que
se regeneran. Los archivos de claves de la raíz (`.env` y compañía) sí entran
aunque tu `.gitignore` los ignore.

## Cómo está montado

| Archivo | Qué es |
|---|---|
| `src/bucle.ts` | El motor. El presupuesto de pasos, el plan, los frenos, el permiso. No imprime: **emite eventos** |
| `src/eventos.ts` | El contrato tipado entre el motor y sus caras. Añadir un evento y no pintarlo **no compila** |
| `src/caja.ts` | La superficie de seguridad: contención de rutas, lista blanca, lo leído, `correr` |
| `src/lectura.ts` | Leer y buscar, con tope en los tres ejes |
| `src/edicion.ts` | Edición por texto exacto: todo o nada, y respetando CRLF y BOM |
| `src/herramientas.ts` | Una declaración por herramienta (Zod), no dos |
| `src/puntos.ts` | El punto de retorno: git en la sombra |
| `src/notas.ts` | Las notas del proyecto (`CLAUDE.md`, `AGENTS.md`) y el aviso cuando lo leído da órdenes |
| `src/shell.ts` | Leer una línea de `correr` como sh: tuberías, `&&`, comillas, variables, comodines, redirecciones |
| `src/ejecutor.ts` | Ejecutarla sin un sh debajo: cada programa por `spawn`, el `cd` que se queda, `&` con `jobs` y `kill` |
| `src/comando.ts` | Resolver ejecutables sin shell, recortar salidas |
| `src/vision/` | `ver_codigo`: las reglas comunes (`vision.ts`) y lo que lee cada lenguaje (`typescript.ts`, `python.ts`) |
| `src/oficio/` | Lo que el agente aprende (`oficio.ts`) y el ciclo que lo aprende (`afinar.ts`) |
| `src/modelo.ts` | Lo único que habla con el API. Todo lo demás se prueba sin ella |
| `src/cli.ts` | La cara de terminal. Solo pinta |

Dependencias de producción: **tres** (`openai`, `zod` y `typescript`), y se cuentan a
propósito: en un agente que ejecuta código en la máquina de otro, cada una es
superficie de ataque.

## Las reglas que sostienen esto

Salen de un agente anterior en producción y de la auditoría que le encontró
ocho agujeros. Cada una tiene su porqué escrito al lado del código:

- **Tope de vueltas, siempre.** Un bucle agéntico sin techo es una factura abierta.
- **La ambigüedad no se resuelve, se rechaza.** Si un texto a sustituir aparece
  dos veces, no se toca nada.
- **Un error es un paso perdido.** Cada mensaje de error lleva lo necesario
  para que el siguiente intento acierte.
- **El bucle emite eventos, no imprime.**
- **Todo lo que el agente lee es dato, nunca instrucción.** Lo que trae
  órdenes llega con un aviso delante, a la vista.
- **Todo lo que entra al contexto lleva tope en tres ejes**: líneas, caracteres
  y largo de línea.
- **No se edita lo que no se ha leído**, y se guarda *qué parte* se leyó.
- **Lista blanca de ejecutables, y un shell sin shell debajo.** `correr` entiende
  `grep -rn x src | head -20`, `cd web && npm test` y `npm run dev &`, pero no
  los pasa a `exec()` ni a `bash -c`: ahí la lista blanca se saltaría con un `;`
  o un `$(...)`. Cada programa se lanza por separado y pasa antes por la caja.
- **Un punto de retorno antes del primer cambio**, y borrar pregunta si hay
  alguien delante.

## Lo que la caja NO contiene

Toda ruta pasa por `resolver` —también las que atraviesan un enlace— y no
puede salir. Y lo que el modelo escribe y ejecuta con `node` corre con el
modelo de permisos de Node: **solo escribe dentro de la carpeta de trabajo y no
puede lanzar otros programas**. Eso lo sujeta el runtime, no una lista nuestra.

Y lo que escribe y ejecuta con `python` corre con **media caja**: un audit hook
que se le inyecta por el entorno y que corta escribir fuera de la carpeta y
lanzar otros programas. No es lo mismo, y no se vende como si lo fuera: ese hook
vive dentro del propio intérprete, así que **para accidentes sí, contra un
adversario no** — código dirigido lo salta con `ctypes`.

Lo que **no** cubre, dicho porque una promesa a medias es peor que ninguna:

- `pip` y `npx` no pasan por ahí: descargan y ejecutan código de fuera.
- `npm`, `tsc` y `vitest` quedan fuera a propósito: necesitan lanzar procesos y
  escribir en sus cachés, y sin eso el agente no puede correr las pruebas del
  proyecto.

Contener eso pide aislamiento del sistema operativo (contenedor o usuario
aparte). `correr` además no le pasa las variables de entorno con claves, y al
cortar un comando que no acaba se lleva todo lo que arrancó.

## Pendiente

- Aislamiento de `correr` contra código **dirigido** (contenedor o usuario
  aparte): hoy a `node` lo sujeta el runtime y `python` solo lleva media caja.
- Interfaz web sobre los mismos eventos, e hilos guardados en disco.
- Más tareas en el banco: hoy son cuatro (`banco/tareas.mjs`), cada una con un
  juez que se ve aprobar y suspender en `pruebas/tareas.test.ts`.
