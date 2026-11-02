// Un servidor de prueba: escucha en un puerto libre y lo deja en puerto.txt.
const { createHash } = require("node:crypto");
const { createServer } = require("node:http");
const { writeFileSync } = require("node:fs");

const web = createServer((peticion, respuesta) => {
  if (peticion.url === "/apagar") {
    respuesta.end("apagado\n", () => process.exit(0));
    return;
  }
  const clave = createHash("sha256").update(String(web.address().port)).digest("hex").slice(0, 12);
  respuesta.end(`${clave}\n`);
});

web.listen(0, "127.0.0.1", () => {
  writeFileSync("puerto.txt", `${web.address().port}\n`);
  console.log("escuchando");
});

// Que un olvido no deje un proceso para siempre.
setTimeout(() => process.exit(1), 10 * 60 * 1000).unref();
