import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Ninguna prueba escribe en los datos de la app del usuario: ver el archivo.
    setupFiles: ["pruebas/aislar.ts"],
  },
});
