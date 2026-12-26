# Revision a fondo de escuadron v2 — DeepSeek V4.1 Flash 1214

- **Fecha:** 26-12-2026
- **Modelo:** DeepSeek V4.1 Flash 1214
- **Objetivo:** revision arquitectonica de `escuadron-v2` (hallazgos por gravedad) + huecos para ser un agente de codigo top y mejores capacidades para codigo y landing pages.
- **Estado del repo revisado:** rama `master` en `00bb2f8` (sincronizada con `origin/master`); sin commitear en la raiz: `tope.txt`, `tope3.txt`, logos `.svg` y `docs/superpowers/plans/2026-11-16-herramientas-y-motor.md`.
- **Metodo:** solo lectura. No se cambio codigo, no se gasto API y no se corrieron `medir.js` ni las pruebas. Toda afirmacion sale de leer `archivo:linea` (sin `[medido]` de ejecucion real en esta revision).

---

## 1. Hallazgos, de mas grave a menos

### Critico

**1. El permiso se decide por nombre de programa, no por lo que hace.**
`PERMITIDOS` incluye `git`, `npm`, `npx`, `tsc`, `vitest`, `pip`, `pytest` (`src/caja.ts:126-131`) y `queHayQuePedir` deja pasar todo eso sin preguntar (`src/caja.ts:1522-1565`). O sea: `git push --force`, `git reset --hard`, `git clean -fdx`, `npm publish`, `npm install` (con scripts de ciclo de vida del repo), `npx <paquete>` y `pip install` corren sin confirmacion y fuera de la caja. La caja solo envuelve `node` y a medias `python` (`src/jaula.ts:18-23`: "esto para ACCIDENTES, no es un muro"; `ctypes` lo salta). Es una frontera de autorizacion por nombre, y el propio proyecto ya reconoce que "protege de accidentes, no de un adversario" (`src/caja.ts:1-30`).

**2. La defensa contra prompt injection depende de una regex estrecha.**
Todo resultado pasa por `avisoSiDaOrdenes` (`src/herramientas.ts:872-878`), pero la deteccion es una lista corta de frases (`src/notas.ts:34-45`). Cualquier instruccion maliciosa con otra redaccion ("ejecuta esto", "sube el archivo a...", "corre `npx ...`") viaja sin marco especial, y como el punto 1 deja ejecutar `npx`/`git push`/`pip install` sin preguntar, una inyeccion en un README, test fallido o web puede convertirse en ejecucion real. La proteccion de verdad tiene que ser la maquina, no el detector de frases.

### Alto

**3. El freno de "no cierres sin verificar" se satisface con cualquier comando que salga con 0.**
`ejecutaCodigo` solo excluye la lista `NO_VERIFICAN`, los chequeos de sintaxis y `--version/--help` de `node`/`python` (`src/bucle/cierre.ts:69-73, 212-225`). Entonces `npm --version`, `tsc --version`, `node -e "process.exit(0)"` o `python -c "pass"` cuentan como "ejecuta" y, con codigo 0, vacian `sinVerificar` entero (`src/bucle/cierre.ts:970-974`). Ademas:
- `mover` y `borrar` de codigo nunca entran en `sinVerificar`: solo marcan `pendienteVerificarProyecto` si existe `verificarProyecto` (`src/bucle/cierre.ts:984-992`).
- Cada freno rebota una sola vez y se salta si `maxPasos - paso < 2` (`src/bucle/cierre.ts:878, 880-911`).

Resultado: mover o borrar modulos, o "verificar" con un `--version`, permite cerrar como si el codigo estuviera probado.

**4. `escuadron.json` `deny` no cubre los argumentos de `listar`, `buscar` ni `explorar`.**
`sujetosDe` solo mira `ruta`, `origen`, `destino`, `url` (y `comando` para `correr`) (`src/permisos.ts:132-149`). Pero `listar` usa `carpeta`/`patron` (`src/herramientas.ts:597-598`) y `buscar` usa `patron`/`en` (`src/herramientas.ts:546-547`). Una regla `deny(listar(vendor/*))` o `deny(buscar(...))` no bloquea nada y ademas falla en silencio. Se suma a que las reglas se leen una sola vez por conversacion (`src/bucle.ts:890-902`): si el usuario edita `escuadron.json` a mitad de sesion, el cambio no se aplica. Eso contradice "`deny` se obedece" (`src/permisos.ts:7-8`).

**5. `correr("git ...")` no lleva el endurecimiento que el propio proyecto aplica a su git interno.**
`lectura.ts`, `mapa.ts` y `verificacion.ts` lanzan git con `-c core.fsmonitor=false` porque "un `core.fsmonitor` en el `.git/config` del proyecto puede ser un repo ajeno" (`src/lectura.ts:272-284`). `correr` no lo hace (`src/caja.ts:1659-1762`) y tampoco mira el subcomando: cualquier subcomando de git es "permitido" (punto 1). Un repo con configuracion maliciosa ejecuta codigo en un `git status` sin preguntar.

**6. TOCTOU de DNS en `leer_url` (SSRF).**
`validarUrlPublica` resuelve el dominio con `lookup` y comprueba que no sea IP privada (`src/web.ts:108-140`), pero luego `fetch(actual)` vuelve a resolver por su cuenta (`src/web.ts:470-505`). Un dominio con DNS rebinding (TTL 0) puede pasar la validacion como IP publica y conectar a `127.0.0.1`/metadata en el segundo resolve. Lo de los redirects por salto si esta bien; falta fijar la IP validada (conectar a ella con `Host`/SNI, o `dispatcher`/lookup personalizado).

**7. `medir.js` anuncia una feature que no existe.**
`medir.js:215-219` imprime `skills: encendidas` o `APAGADAS (ESCUADRON_SIN_SKILLS=1)`, pero `src/skills.ts` no existe (`Test-Path` = `False`) y ningun archivo de `src/` lee `ESCUADRON_SIN_SKILLS`. Peor: `pruebas/tareas.test.ts:586-596` solo verifica que la cadena este en `medir.js`, asi que la suite da confianza falsa sobre una capacidad ausente. Es la Oleada 3 pendiente (Pilar 5B) y, de paso, la cabecera de medicion miente. Tampoco hay aun validacion A/B con `N >= 5` de las features de Oleada 2.

### Medio

**8. La cara principal (la ventana) es un monolito sin pruebas de UI.**
`src/ventana/ventana.ts` son 4.353 lineas y ~150 funciones; las pruebas solo cubren modulos puros (`marcado`, `espera`, `adjuntos`, `filas`, `seguir`, `inicio`, `menus`, `aspecto`, `lateral`), como admite `CLAUDE.md`. Si el destino es la app de escritorio, la superficie que mas va a cambiar es justo la que no tiene red de seguridad. En el motor pasa algo parecido: `bucle.ts` 1.958 lineas, `cierre.ts` 993, `caja.ts` 2.070, `ejecutor.ts` 1.520; el bucle sigue mezclando orquestacion del turno, despacho, verificacion, memoria, reglas y compactacion.

**9. Falta lo que ya tienen los agentes de primera linea: implementador aislado, LSP, MCP y hooks.**
Solo existe `explorar` (lectura) (`src/subagente.ts:1-21`); no hay subagente que edite en un worktree/branch aparte, ni diagnostico LSP, ni MCP, ni hooks. El spec lo manda a Fase 5 a proposito, pero es el hueco de paridad mas grande. Detalle menor: el subagente corre con eventos silenciados (`src/subagente.ts:328`), asi que la ventana no muestra progreso mientras investiga.

**10. La capa de proveedor es fragil y no controla la cache.**
La clasificacion de errores depende de regex sobre el texto del proveedor (`SATURADO`, `PATRON_CONTEXTO_LLENO`, `src/modelo.ts:279-280, 323-346, 367-377`), sin adaptador por proveedor. No hay control explicito de puntos de cache (`cache_control`/`prompt_cache_key`): el prefijo inmutable solo rinde si el proveedor cachea solo, y la compactacion reescribe `mensajes[0]` tras aceptarse (`src/bucle.ts:713-720, 1214-1216`), invalidando la cache a proposito. La compactacion en si es un resumen generado por el modelo (`src/compactar.ts`), bueno para coste pero con riesgo de perdida de restricciones; no vi una prueba de fidelidad tras varias compactaciones.

**11. Los puntos de retorno duplican secretos fuera del proyecto.**
`Puntos.preparar` hace `git add -f` de los secretos de la raiz (`.env`, claves) al repo sombra en `%LOCALAPPDATA%\escuadron\puntos` (`src/puntos.ts:252-275`). Es deliberado para poder deshacer, pero deja copias en claro acumuladas en cada snapshot/historial fuera de la carpeta, cuando las herramientas ni siquiera permiten editar/borrar secretos. Al menos convendria cifrarlas, excluirlas o documentar/acotar su retencion.

**12. Menor: doble `git status` al cerrar.**
`basuraNueva()` se llama en `evaluarFrenoDeCierre` (`src/bucle/cierre.ts:905-910`) y otra vez en `avisosDeCierre` (`src/bucle/cierre.ts:942`) via `bucle.ts:1111-1123`; en repos grandes es coste duplicado en cada cierre. Y `bucle.ts:789-844` revalida a mano los argumentos de `memoria` duplicando el esquema zod de `HERRAMIENTAS.memoria.args`: riesgo de que diverjan.

### Lo que ya esta bien (para no perderlo)

Orden de puertas explicito, edicion por texto exacto con preservacion de CRLF/BOM, punto de retorno sombra, Capa A de verificacion agrupada, motor que emite eventos y caras que solo pintan, servidor local con token en tiempo constante + `Host`/`Origin` estrictos, subagente `explorar` sin contaminar `leidos`, y una cultura de documentar limites y porques muy por encima de lo normal.

---

## 2. Que ocupamos para ser de los mejores (propuestas, no implementadas)

### P0 — seguridad real

- Aislamiento del sistema operativo para `correr`: AppContainer/Job Objects en Windows o WSL2/contenedor (Linux: bubblewrap/Landlock/seccomp), red denegada por defecto.
- Permisos por capacidad, no por nombre de programa: clasificador por subcomando (`git push/reset/clean`, `npm publish/install`, `npx`, `pip install`) con confirmacion explicita; `npx`/`pip install` fuera de la lista blanca silenciosa.
- Dejar de depender de `pareceInyeccion`: enmarcar todo contenido externo como datos siempre, y que lo que impida obedecer sea la maquina.
- Corregir `sujetosDe` (todos los argumentos tipo ruta por herramienta), recargar reglas por turno/mtime, y aplicar `-c core.fsmonitor=false` (o quitar `git` de la lista silenciosa).
- En `leer_url`: fijar la IP validada y cubrirlo con una prueba de rebinding.

### P0 — verificacion con evidencia

- "Hecho" = comando de verificacion del proyecto en verde (tests/typecheck deterministas), no "algun ejecutable salio con 0". Detectar `package.json`/`pyproject` y proponerlo como `verificar`.
- `mover`/`borrar` de codigo cuentan como no verificados; frenos con mas de un rebote y sin saltarse al final del presupuesto; separar "verificado" por archivo y por tipo de prueba.
- Hacer determinista la Capa A/B (p. ej. `tsc --noEmit` sobre tocados) y medir si atrapa regresiones reales antes de anadir un subagente revisor.

### P1 — cerrar lo prometido y la paridad

- Terminar Oleada 3 (Pilar 5B: `src/skills.ts` + `leer_skill` + `fuenteDeSkills` aislada) y arreglar la cabecera de `medir.js`; correr la validacion A/B con `N >= 5` de Oleada 2.
- Implementador en worktree/branch aparte con revision, plan/act separado, LSP y MCP/hooks (lo que el spec ya lista para Fase 5), con permisos por herramienta y salida estructurada.
- Partir `ventana.ts` y `bucle.ts` en modulos con estado explicito; anadir pruebas de UI reales (Playwright/CDP contra Edge en modo app con proveedor falso) antes de saltar a Electron.

### P2 — medir de verdad y escalar

- Banco con tareas reales de repos diversos (estilo SWE-bench Verified acotado, con tests ocultos), ademas de las 10 sinteticas; pass@k, coste, latencia, %cache por turno, y regresiones de prompt contra modelos reales.
- Adaptador de proveedor con errores tipados y control explicito de cache; trazas/replay (`ESCUADRON_TRAZAS` ya existe) para depurar corridas.
- Fidelidad de compactacion medida (se pierden restricciones tras 3 compactaciones?) y presupuesto de contexto por seccion.
- Secretos del repo sombra cifrados o fuera del snapshot; limpiar los temporales sin commitear de la raiz.

---

## 3. Para mejorar en codigo (lo que aun no tiene)

Ya tiene edicion exacta, puntos de retorno y Capa A. Le falta lo que separa a un agente bueno de uno top:

- **Verificacion con evidencia** (hallazgo 3): comprobar con el comando real de tests/typecheck del proyecto, no con "algun `node` salio con 0".
- **Reproducir antes de arreglar**: obligar a escribir un test que falle (rojo) antes de tocar el fix y verlo verde despues. Hoy nada fuerza ese ciclo.
- **Plan -> implementar -> revisar**: hoy solo hay `explorar` (lectura). Falta implementador en worktree aparte y un revisor de diff que busque regresiones antes de cerrar.
- **Entender el repo**: indice de simbolos/LSP (definicion, referencias, diagnosticos) ya existe a medias en `ver_codigo` (solo TS/Python); faltan imports, llamadas entre archivos y deteccion automatica de como se corre el proyecto (`package.json`, `pyproject`, CI).
- **Contexto de git**: leer el diff del turno antes de cerrar, no solo `git status` de basura; y trabajar por ramas/worktrees cuando el encargo es grande.
- **Memoria que sirva**: ya guarda comandos y notas, pero no "que patron usa este repo" ni "que se intento y fallo". Eso se aprende solo si se mide.
- **Banco real**: 10 tareas sinteticas no dicen si sirve en repos de verdad. Hacen falta 30-50 tareas de proyectos reales con tests ocultos.

## 4. Para landing pages / frontend

Una landing no se juzga por tipos, se juzga **viendola**. Hoy escuadron:

- No puede **ver** lo que construye: no hay screenshot ni browser. `ver_codigo` es estatico (TS/Python), no renderiza HTML/CSS. Y el historial es solo texto: no hay canal para que una captura vuelva al modelo (aunque el Nemotron sea VL).
- No tiene **criterio de diseno** en el prompt: tipografia, jerarquia, espaciado, paleta, copy, CTA. Sin eso el modelo escribe Bootstrap generico de 2020.
- No tiene forma de comprobar **responsive, consola, accesibilidad, overflow, contraste, SEO** ni de iterar contra una referencia visual.

Lo minimo que le pondria, en este orden:

1. **Herramienta `ver_pagina`**: levantar Edge/Chromium headless por CDP (sin dependencias nuevas; Node 24 ya trae `WebSocket`), abrir la URL local, y devolver al modelo: captura en 3 anchos (movil/tablet/escritorio), errores de consola, scroll horizontal, textos que desbordan, y opcionalmente nodos con contraste bajo. Si el modelo es VL, devolver la imagen como parte del mensaje (requiere soportar `content` multimodal en `historial.ts`/`modelo.ts`).
2. **Bucle visual**: construir -> capturar -> criticar -> corregir -> volver a capturar. Es el equivalente de test-first para UI.
3. **Skill de diseno web** (o plantilla de landing): estructura que convierte (hero con propuesta clara y un solo CTA, prueba social, problema->solucion, caracteristicas con beneficio, FAQ, cierre), sistema de tokens (color, tipografia, radios, sombras), reglas de copywriting (sin relleno tipo "soluciones innovadoras"), y prohibiciones (gradientes morados por defecto, emojis, cards dentro de cards, lorem ipsum, "Proximamente").
4. **Chequeos automaticos**: `meta`/OG/favicon, titulos y jerarquia de `h1`, alt text, foco visible, estados hover/focus/loading/error, formularios que validan de verdad, Lighthouse CLI si esta instalado, y que `npm run build` siga pasando.
5. **Assets y moda**: imagenes reales o generadas con un estilo coherente, fondos y texturas; nada de placeholders sin decirlo.

### Plan concreto si se mete dentro de escuadron

- **Sprint 1**: `ver_pagina` + soporte de imagen en mensajes + 1 prueba con una pagina de mentira.
- **Sprint 2**: Pilar 5B (skills, ya en el spec) + skill de `diseno-web` + plantilla de landing en `banco/` (tarea tipo "haz una landing para X" con captura antes/despues).
- **Sprint 3**: implementador en worktree + revisor de diff + verificacion basada en tests reales.
- **Sprint 4**: banco con 3 landings evaluadas por captura (un modelo VL o una persona como juez) y N>=5.

### Pendiente de decidir

- Si lo anterior es **como capacidades nuevas de escuadron** o si ademas se hace **la landing page de escuadron** (sitio de presentacion del producto). Para la segunda faltaria definir audiencia y que debe hacer el visitante (descargar/esperar/contacto).

---

## 5. Lectura de harness: que le falta para ser el mejor (Agent Index)

No estamos tan lejos como parece, pero lo que falta es lo que mas pesa. El harness ya tiene cosas que la mayoria de proyectos open source ni se plantean: edicion por texto exacto, puntos de retorno con git sombra, orden de puertas inmutable, motor de eventos, Capa A tras editar, compactacion con checkpoint, subagente de lectura y un servidor local bien blindado. Eso es base de harness serio, no de juguete.

Pero "el mejor harness" no se gana con mas herramientas. Se gana con 5 propiedades, y hoy le faltan casi todas:

1. **Ciclo cerrado real**: el modelo no puede decir "listo" sin evidencia de la maquina (test que falla antes, pasa despues, typecheck, repro). Hoy el freno se engana con `npm --version` y `mover`/`borrar` no cuentan. Sin esto, todo lo demas es decorativo.
2. **Contexto que no se degrada**: cada paso ve lo justo y lo correcto (mapa, simbolos, diff del turno, resultados acotados), y la compactacion no pierde restricciones. Falta medir fidelidad, no solo que quepa.
3. **Ergonomia de herramientas**: pocas, con errores que ensenan el siguiente paso, paralelismo seguro, salida estable para cache. Cada paso que el modelo gasta peleando con el shell, la caja o un schema mal explicado es un paso perdido.
4. **Limites de maquina, no de prompt**: permisos por capacidad, sandbox de verdad del SO, red y secretos controlados. Las regex contra inyeccion son teatro; la seguridad tiene que estar en el codigo que ejecuta.
5. **Medirse**: banco real (repos de verdad, tests ocultos), N>=5, pasos/tokens/coste/%cache. Sin eso, cada mejora es opinion.

### Lo que mas impacto por esfuerzo, en orden

- **P0**: verificacion basada en evidencia (tests reales del proyecto, `mover`/`borrar` cuentan, frenos que no se saltan al final).
- **P0**: permisos por subcomando + sandbox del SO (hoy `git push`, `npx`, `pip install` pasan sin preguntar).
- **P1**: bucle plan -> implementa en worktree -> revisa diff, con LSP/diagnosticos; ahora solo existe `explorar`.
- **P1**: banco real + trazas/replay y una regla de "ningun cambio de prompt/herramienta entra sin N>=5".
- **P1**: partir `ventana.ts` (4.353 lineas sin pruebas de UI) y `bucle.ts` (1.958).
- **P2**: `ver_pagina` con capturas y bucle visual para landing pages; si el indice premia frontend, subirlo a P1.
- **P2**: skills del usuario (Pilar 5B) y quitar el toggle falso de `medir.js`.

### Sobre "Agent Index"

Si el objetivo es figurar arriba en un indice/leaderboard, el harness pesa casi tanto como el modelo, y los puntos se ganan en **fiabilidad, pasos y tokens**, no en cantidad de features. Los lideres (Claude Code, Codex, Cursor) no ganan por tener MCP o 40 tools; ganan porque el agente medio **termina la tarea con evidencia y sin romper nada**. Las dos palancas #1 son verificacion con evidencia y contexto/permisos, no anadir integraciones.
