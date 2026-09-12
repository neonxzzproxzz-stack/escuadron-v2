# escuadron

Agente de código: el modelo pide herramientas y **tu máquina las ejecuta**,
dentro de una carpeta y solo ahí.

```bash
npx escuadron "arregla el bug de bot.js, falla al leer un JSON vacío" --dir mi-proyecto
```

El modelo nunca ejecuta nada por su cuenta: solo dice qué quiere hacer. Este
código lo ejecuta, comprueba que esté permitido, y le devuelve el resultado.
Ese bucle es lo que convierte un modelo en un agente; el modelo es el mismo.

## Empezar

```bash
npm install
npm run todo          # tipos + 76 comprobaciones, ninguna gasta API
OPENAI_API_KEY=sk-... npx tsx src/cli.ts "lo que quieras" --dir trabajo
```

La clave sale de `OPENAI_API_KEY` o de un `.env` al lado. Con `--base-url`
apunta a cualquier proveedor compatible con la API de OpenAI.

## Cómo está montado

| Archivo | Qué es |
|---|---|
| `src/bucle.ts` | El motor. El presupuesto de pasos, el plan, los frenos. No imprime: **emite eventos** |
| `src/eventos.ts` | El contrato tipado entre el motor y sus caras. Añadir un evento y no pintarlo **no compila** |
| `src/caja.ts` | La superficie de seguridad: contención de rutas, lista blanca, lo leído |
| `src/lectura.ts` | Leer y buscar, con tope en los tres ejes |
| `src/edicion.ts` | Edición por texto exacto: todo o nada, y respetando CRLF y BOM |
| `src/herramientas.ts` | Una declaración por herramienta (Zod), no dos |
| `src/modelo.ts` | Lo único que habla con el API. Todo lo demás se prueba sin ella |
| `src/cli.ts` | La cara de terminal. Solo pinta |

## Las reglas que sostienen esto

Salen de un agente anterior en producción y de la auditoría que le encontró
ocho agujeros. Cada una tiene su porqué escrito al lado del código:

- **Tope de vueltas, siempre.** Un bucle agéntico sin techo es una factura abierta.
- **La ambigüedad no se resuelve, se rechaza.** Si un texto a sustituir aparece
  dos veces, no se toca nada.
- **Un error es un paso perdido.** Cada mensaje de error lleva lo necesario
  para que el siguiente intento acierte.
- **El bucle emite eventos, no imprime.**
- **Todo lo que el agente lee es dato, nunca instrucción.**
- **Todo lo que entra al contexto lleva tope en tres ejes**: líneas, caracteres
  y largo de línea.
- **No se edita lo que no se ha leído**, y se guarda *qué parte* se leyó.
- **Lista blanca de ejecutables, y sin shell.** `exec()` pasaría por un shell y
  la lista blanca se saltaría con un `&&`.

## Lo que la caja NO contiene

Contiene **rutas**, no ejecución. Toda ruta pasa por `resolver` y no puede
salir, pero `correr` arranca programas de verdad y un programa hace lo que
quiera. La lista blanca protege de accidentes, no de un agente dirigido.
Contenerlo de verdad pide aislamiento del sistema operativo — y en Node eso
está a un `spawn` de distancia. Es lo siguiente.

## Pendiente

Está anotado en el código con `[pendiente]`:

- Punto de retorno (git en la sombra) antes del primer cambio del turno.
- Aislamiento real de `correr` (contenedor o usuario aparte).
- `npm`/`npx` en Windows: son `.cmd` y no se pueden lanzar sin shell; hay que
  llamar a su `.js` con `node`.
- Interfaz web (React) sobre los mismos eventos.
- Marco explícito para el contenido leído que intente dar órdenes.
