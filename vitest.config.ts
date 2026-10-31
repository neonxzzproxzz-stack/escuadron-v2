import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Solo las de `pruebas/` de ESTE arbol. Sin esto, vitest busca `*.test.ts` en
    // todo, y la app de Claude deja copias enteras del repo en `.claude/worktrees/`:
    // [medido por el usuario, 31-10] 62 archivos en vez de 31, y a los 582 s iba
    // por el 17, con las pruebas del codigo de otra rama mezcladas con las de aqui.
    include: ["pruebas/**/*.test.ts"],
    // Ninguna prueba escribe en los datos de la app del usuario: ver el archivo.
    setupFiles: ["pruebas/aislar.ts"],
  },
});
