/**
 * El Markdown de la ventana. Lo que importa de verdad es lo primero: que nada
 * de lo que escriba el modelo salga como HTML. El resto es que se lea bien lo
 * que los modelos escriben de verdad, tambien a medias mientras llega.
 */

import { describe, expect, it } from "vitest";

import { bloques, partes } from "../src/ventana/marcado.js";

describe("nada se convierte en HTML", () => {
  it("una etiqueta es texto, tal cual, dentro y fuera del codigo", () => {
    const ataque = `<img src=x onerror="fetch('/api/mensaje')"> y <script>alert(1)</script>`;
    expect(bloques(ataque)).toEqual([{ tipo: "parrafo", partes: [{ tipo: "texto", texto: ataque }] }]);
    expect(bloques("```html\n<script>alert(1)</script>\n```")).toEqual([
      { tipo: "codigo", lengua: "html", texto: "<script>alert(1)</script>" },
    ]);
  });
});

describe("bloques", () => {
  it("los parrafos se separan por una linea en blanco; un salto suelto se conserva", () => {
    expect(bloques("uno\ndos\n\ntres")).toEqual([
      { tipo: "parrafo", partes: [{ tipo: "texto", texto: "uno\ndos" }] },
      { tipo: "parrafo", partes: [{ tipo: "texto", texto: "tres" }] },
    ]);
  });

  it("el codigo es literal, con sus asteriscos y sus lineas en blanco", () => {
    expect(bloques("mira:\n```js\nconst a = 2 ** 3;\n\n// *no* es cursiva\n```\nya")).toEqual([
      { tipo: "parrafo", partes: [{ tipo: "texto", texto: "mira:" }] },
      { tipo: "codigo", lengua: "js", texto: "const a = 2 ** 3;\n\n// *no* es cursiva" },
      { tipo: "parrafo", partes: [{ tipo: "texto", texto: "ya" }] },
    ]);
  });

  it("un bloque de codigo sin cerrar (la respuesta aun llega) es codigo hasta el final", () => {
    expect(bloques("```py\nprint(1)\nprint(2")).toEqual([{ tipo: "codigo", lengua: "py", texto: "print(1)\nprint(2" }]);
  });

  it("se cierra con una valla igual o mas larga, no con una mas corta", () => {
    expect(bloques("````\n```\ndentro\n````")).toEqual([{ tipo: "codigo", lengua: "", texto: "```\ndentro" }]);
  });

  it("titulos: de seis tamanos se quedan tres", () => {
    expect(bloques("# Uno\n## Dos\n#### Cuatro")).toEqual([
      { tipo: "titulo", nivel: 1, partes: [{ tipo: "texto", texto: "Uno" }] },
      { tipo: "titulo", nivel: 2, partes: [{ tipo: "texto", texto: "Dos" }] },
      { tipo: "titulo", nivel: 3, partes: [{ tipo: "texto", texto: "Cuatro" }] },
    ]);
  });

  it("listas con vinetas y numeradas, con su numero de inicio y sus continuaciones", () => {
    const [vinetas, numeros] = bloques("- leer `a.ts`\n- editar\n  con cuidado\n\n3. tres\n4. cuatro");
    expect(vinetas).toEqual({
      tipo: "lista",
      ordenada: false,
      inicio: 1,
      elementos: [
        [{ tipo: "texto", texto: "leer " }, { tipo: "codigo", texto: "a.ts" }],
        [{ tipo: "texto", texto: "editar con cuidado" }],
      ],
    });
    expect(numeros).toMatchObject({ tipo: "lista", ordenada: true, inicio: 3 });
  });

  it("una cita junta sus lineas", () => {
    expect(bloques("> uno\n> dos\nfuera")).toEqual([
      { tipo: "cita", partes: [{ tipo: "texto", texto: "uno\ndos" }] },
      { tipo: "parrafo", partes: [{ tipo: "texto", texto: "fuera" }] },
    ]);
  });

  it("los finales de linea de Windows no dejan un \\r pegado a nada", () => {
    expect(JSON.stringify(bloques("uno\r\n\r\n- dos\r\n"))).not.toContain("\\r");
  });
});

describe("dentro de una linea", () => {
  it("negrita, cursiva y codigo", () => {
    expect(partes("es **muy** *facil* con `npm test`")).toEqual([
      { tipo: "texto", texto: "es " },
      { tipo: "negrita", texto: "muy" },
      { tipo: "texto", texto: " " },
      { tipo: "cursiva", texto: "facil" },
      { tipo: "texto", texto: " con " },
      { tipo: "codigo", texto: "npm test" },
    ]);
  });

  it("dentro del codigo en linea los asteriscos son literales", () => {
    expect(partes("`a **b** c`")).toEqual([{ tipo: "codigo", texto: "a **b** c" }]);
  });

  it("un marcador sin pareja se queda como texto, y 2 * 3 * 4 no es cursiva", () => {
    expect(partes("**sin cerrar")).toEqual([{ tipo: "texto", texto: "**sin cerrar" }]);
    expect(partes("2 * 3 * 4")).toEqual([{ tipo: "texto", texto: "2 * 3 * 4" }]);
    expect(partes("mi_variable_larga")).toEqual([{ tipo: "texto", texto: "mi_variable_larga" }]);
  });
});
