/**
 * Convierte el HTML del ticket en una imagen de 1 bit para impresoras térmicas (comando ESC/POS «GS v 0»).
 * Así el ticket sale igual que en pantalla (logo, recuadros, letras grandes) y no como texto simple.
 * Se dibuja con un SVG <foreignObject>, que funciona en Chrome y en el WebView de Android.
 */
export type Raster = { widthBytes: number; height: number; data: Uint8Array };

/** Mide el alto real del ticket dibujándolo fuera de la vista con el mismo ancho. */
async function measure(html: string, width: number): Promise<number> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: `${width}px`, height: "100px", border: "0", visibility: "hidden" });
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument;
    if (!doc) throw new Error("No se pudo preparar el ticket.");
    doc.open(); doc.write(html); doc.close();
    await Promise.all(Array.from(doc.images).map((img) => (img.complete ? null : img.decode().catch(() => null))));
    await (doc.fonts?.ready ?? Promise.resolve());
    return Math.ceil((doc.body.firstElementChild as HTMLElement | null)?.getBoundingClientRect().height ?? doc.body.scrollHeight);
  } finally { frame.remove(); }
}

/** XHTML válido para meterlo dentro del SVG. */
function toXhtml(html: string): { css: string; body: string } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const css = Array.from(doc.querySelectorAll("style")).map((s) => s.textContent ?? "").join("\n");
  const body = new XMLSerializer().serializeToString(doc.body.firstElementChild ?? doc.body);
  return { css, body };
}

export async function renderTicket(html: string, width: number): Promise<HTMLCanvasElement> {
  const height = Math.max(40, await measure(html, width));
  const { css, body } = toXhtml(html);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">`
    + `<div xmlns="http://www.w3.org/1999/xhtml"><style>${css.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c] as string)}</style>${body}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar el ticket.");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0);
  return canvas;
}

/**
 * Blanco y negro: el texto queda nítido y el logo o los grises (los renglones) se convierten
 * en puntitos con difusión de Atkinson, que es lo que la térmica puede imprimir.
 */
export function toMonochrome(canvas: HTMLCanvasElement): Raster {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo preparar el ticket.");
  const px = ctx.getImageData(0, 0, width, height).data;
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const widthBytes = Math.ceil(width / 8);
  const data = new Uint8Array(widthBytes * height);
  const spread = (x: number, y: number, err: number) => { if (x >= 0 && x < width && y < height) lum[y * width + x] += err; };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const old = lum[y * width + x];
      const black = old < 128;
      // Casi negro o casi blanco (texto y fondo): sin difusión, para que las letras salgan nítidas.
      const crisp = old < 70 || old > 215;
      if (black) data[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
      if (crisp) continue;
      const err = (old - (black ? 0 : 255)) / 8;
      spread(x + 1, y, err); spread(x + 2, y, err); spread(x - 1, y + 1, err); spread(x, y + 1, err); spread(x + 1, y + 1, err); spread(x, y + 2, err);
    }
  }
  return { widthBytes, height, data };
}

export function rasterToBase64(r: Raster): string {
  let s = "";
  for (let i = 0; i < r.data.length; i += 0x8000) s += String.fromCharCode(...r.data.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Vista previa de cómo saldrá en la térmica (para revisar el diseño en pantalla). */
export function rasterPreview(r: Raster): string {
  const canvas = document.createElement("canvas");
  canvas.width = r.widthBytes * 8; canvas.height = r.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < r.height; y++) for (let x = 0; x < canvas.width; x++) {
    const on = r.data[y * r.widthBytes + (x >> 3)] & (0x80 >> (x & 7));
    const i = (y * canvas.width + x) * 4; const v = on ? 20 : 255;
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}
