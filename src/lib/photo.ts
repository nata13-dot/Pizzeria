import { UserError } from "../api/client";

/** Las fotos del celular pesan 3–8 MB: se reducen en el equipo antes de subirlas (más rápido y sin rechazos). */
const MAX_SIDE = 1280;
const MAX_BYTES = 2.5 * 1024 * 1024;

/**
 * Abre el selector de fotos (galería o cámara) y devuelve la foto ya reducida a JPG,
 * o null si la persona cancela.
 */
export function pickPhoto(): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") { resolve(null); return; }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    let settled = false;
    const done = (value: Blob | null, error?: unknown) => {
      if (settled) return;
      settled = true;
      input.remove();
      if (error) reject(error); else resolve(value);
    };
    input.addEventListener("cancel", () => done(null));
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) { done(null); return; }
      try { done(await shrink(file)); } catch (e) { done(null, e); }
    };
    input.style.display = "none";
    document.body.appendChild(input);
    input.click();
  });
}

async function shrink(file: File): Promise<Blob> {
  const image = await decode(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new UserError("Este equipo no pudo preparar la foto. Intenta con otra foto.");
  ctx.fillStyle = "#fff"; // fondo blanco para PNG con transparencia
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image as CanvasImageSource, 0, 0, width, height);
  if ("close" in image && typeof image.close === "function") image.close();
  for (const quality of [0.85, 0.75, 0.6]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new UserError("La foto pesa demasiado aun reducida. Intenta con otra foto.");
}

/** createImageBitmap respeta la orientación de la cámara; si no existe, se usa <img>. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  const unreadable = new UserError("No se pudo abrir esa foto. Usa una foto JPG o PNG (las fotos HEIC del iPhone a veces no se pueden leer: haz una captura de pantalla de la foto y súbela).");
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* se intenta con <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(unreadable);
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
