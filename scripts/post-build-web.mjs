// Revisa que el build web tenga lo necesario para funcionar en nginx.
import { readFile, stat } from "node:fs/promises";

const dist = new URL("../dist/", import.meta.url);
const required = ["index.html", "service-worker.js", "favicon.ico"];
const missing = [];
for (const file of required) if (!(await stat(new URL(file, dist)).catch(() => null))) missing.push(file);
// expo export no siempre genera favicon.ico; no es crítico.
const critical = missing.filter((f) => f !== "favicon.ico");
if (critical.length) {
  console.error(`Faltan archivos en dist/: ${critical.join(", ")}`);
  process.exit(1);
}
const html = await readFile(new URL("index.html", dist), "utf8");
if (!html.includes("<script")) { console.error("dist/index.html no carga la app."); process.exit(1); }
console.log("Build web listo en dist/ (sube su contenido a la carpeta pública de nginx).");
