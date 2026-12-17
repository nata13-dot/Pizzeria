// Compila una versión Android de la v2 y (opcional) la publica para el actualizador integrado.
//
//   npm run release:android -- --notes "Nueva caja|Recetas guiadas"   (solo compila)
//   npm run release:android -- --skip-build --publish                 (publica el APK ya compilado)
//
// IMPORTANTE: publicar en el mismo repositorio que la v1 hace que TODOS los equipos con la v1
// se actualicen a la v2. Hazlo solo el día del cambio, con la API v2 ya en producción.
//
// Opciones: --notes "a|b|c"   qué cambió, en palabras simples
//           --min <code>      versiones menores a <code> deben actualizar (sin "Más tarde")
//           --publish         crea el release en GitHub (gh) con el APK y version.json
//           --skip-build      reutiliza el APK ya compilado para el versionCode actual
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const gradlePath = join(root, "android/app/build.gradle");
const repo = process.env.UPDATE_REPO ?? "nata13-dot/Pizzeria";
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const run = (command, list) => execFileSync(command, list, { cwd: root, stdio: "inherit" });

// Gradle 8 no corre con el Java más nuevo del sistema: se prefiere un JDK 21 en .tools/ (de la v1 o de aquí).
if (!process.env.JAVA_HOME) {
  for (const dir of [join(root, ".tools"), join(root, "../../Pizzeria/.tools")]) {
    const jdk = (await readdir(dir).catch(() => [])).filter((name) => name.startsWith("jdk-21")).sort().at(-1);
    if (jdk) { process.env.JAVA_HOME = join(dir, jdk); break; }
  }
}
if (!process.env.ANDROID_HOME) {
  const sdk = join(homedir(), "Android/Sdk");
  if (await stat(sdk).catch(() => null)) process.env.ANDROID_HOME = sdk;
}

// La APK habla con el servidor de producción salvo que se indique otro (p. ej. pruebas con adb reverse).
process.env.EXPO_PUBLIC_API_URL ||= "https://api.espinazodeldiablo.site/api/v2";
console.log(`API de esta versión: ${process.env.EXPO_PUBLIC_API_URL}`);

const gradle = await readFile(gradlePath, "utf8");
const current = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
if (!current) throw new Error("No encontré versionCode en android/app/build.gradle");
const skipBuild = flag("--skip-build");
// La v2 empieza en 100 para quedar siempre por encima de la v1 (que llegó a 2).
const versionCode = skipBuild ? current : Math.max(current + 1, 100);
const versionName = `2.${versionCode - 100}`;
const tag = `android-v${versionCode}`;

if (!skipBuild) {
  await writeFile(gradlePath, gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`).replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`));
  console.log(`Versión ${current} → ${versionCode} (${versionName})`);
  try { run("npm", ["run", "cap:apk"]); }
  catch (error) { await writeFile(gradlePath, gradle); throw error; }
}

const built = join(root, "android/app/build/outputs/apk/debug/app-debug.apk");
const outDir = join(root, "release/android");
await mkdir(outDir, { recursive: true });
const apkName = `pizzeria-${versionCode}.apk`;
const apkPath = join(outDir, apkName);
await copyFile(built, apkPath);
const bytes = await readFile(apkPath);
const notes = (option("--notes")?.split("|") ?? ["Nueva versión del sistema: más sencilla y rápida."]).map((n) => n.trim()).filter(Boolean).slice(0, 8);
const manifest = {
  versionCode, versionName,
  apkUrl: `https://github.com/${repo}/releases/download/${tag}/${apkName}`,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  size: (await stat(apkPath)).size,
  minVersionCode: Number(option("--min") ?? 1),
  notes,
  publishedAt: new Date().toISOString(),
};
const manifestPath = join(outDir, "version.json");
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`\nAPK:      ${apkPath}\nManifest: ${manifestPath}`);

if (flag("--publish")) {
  const body = `${notes.map((note) => `- ${note}`).join("\n")}\n\nLa app instalada detecta esta versión sola. Para instalarla a mano, descarga ${apkName}.`;
  run("gh", ["release", "create", tag, apkPath, manifestPath, "--repo", repo, "--title", `Pizzería POS ${versionName}`, "--notes", body, "--target", "v2", "--latest"]);
  console.log(`\nPublicada ${tag}. Los equipos la verán en menos de una hora.`);
} else {
  console.log("\nNo se publicó. Para publicarla (solo el día del cambio): npm run release:android -- --skip-build --publish");
}
