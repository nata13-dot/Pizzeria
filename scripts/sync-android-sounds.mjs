// Copia los tonos de pedido a res/raw para los canales de notificación de Android.
// El nombre del archivo (sin extensión) es el que envía la API en "sound".
import { copyFile, mkdir, readdir } from "node:fs/promises";

const source = new URL("../assets/sounds/", import.meta.url);
const destination = new URL("../android/app/src/main/res/raw/", import.meta.url);
await mkdir(destination, { recursive: true });
const files = (await readdir(source)).filter((f) => /^[a-z0-9_]+\.(wav|mp3|ogg)$/.test(f));
for (const file of files) await copyFile(new URL(file, source), new URL(file, destination));
console.log(`Tonos copiados a Android: ${files.join(", ")}`);
