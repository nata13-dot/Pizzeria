import { Capacitor, registerPlugin } from "@capacitor/core";
import { load, save } from "../lib/storage";
import { UserError } from "../api/client";
import { rasterToBase64, renderTicket, toMonochrome } from "./raster";

/** Puente con el plugin nativo DevicePrint (impresora térmica Bluetooth o de red) de la APK. */
import type { PaperWidth } from "./ticketHtml";
export type { PaperWidth };
export type SavedPrinter = { configured?: boolean; name: string; type?: "bluetooth" | "tcp"; address?: string; port?: number; paperWidth?: PaperWidth };
type DevicePrintPlugin = {
  configurePrinter(): Promise<SavedPrinter>;
  getConfiguredPrinter(): Promise<SavedPrinter>;
  setPaperWidth(options: { paperWidth: PaperWidth }): Promise<SavedPrinter>;
  printEscPos(options: { html: string; paperWidth: PaperWidth }): Promise<{ printed: boolean; printer: string }>;
  printRaster(options: { data: string; widthBytes: number; height: number; paperWidth: PaperWidth }): Promise<{ printed: boolean; printer: string }>;
  printHtml(options: { html: string; jobName: string }): Promise<{ opened: boolean }>;
};
const DevicePrint = registerPlugin<DevicePrintPlugin>("DevicePrint");
export const isAndroidApp = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

const PAPER_KEY = "pz2.paper";
export function webPaperWidth(): PaperWidth { return load<PaperWidth>(PAPER_KEY, 80); }

/** Ancho de papel con el que se arma el ticket: el de la impresora térmica o el elegido para este navegador. */
export async function ticketPaperWidth(): Promise<PaperWidth> {
  return (await configuredPrinter().catch(() => null))?.paperWidth ?? webPaperWidth();
}

export async function configuredPrinter(): Promise<SavedPrinter | null> {
  if (!isAndroidApp()) return null;
  const printer = await DevicePrint.getConfiguredPrinter();
  return printer.configured ? printer : null;
}
export async function choosePrinter(): Promise<SavedPrinter | null> {
  return isAndroidApp() ? DevicePrint.configurePrinter() : null;
}
export async function setPaperWidth(paperWidth: PaperWidth): Promise<void> {
  save(PAPER_KEY, paperWidth);
  if (isAndroidApp()) await DevicePrint.setPaperWidth({ paperWidth }).catch(() => undefined);
}

/** El ticket está medido en puntos de la térmica (8 por mm); para la ventana de impresión se ajusta al papel. */
function withPageStyle(html: string, width: PaperWidth): string {
  const dots = width === 58 ? 384 : 576;
  const zoom = ((width * 96) / 25.4 / dots).toFixed(4);
  const css = `<style>@page{size:${width}mm auto;margin:0}html{zoom:${zoom}}body{margin:0}</style>`;
  return html.replace("</head>", `${css}</head>`);
}

/**
 * Imprime un ticket. En la APK usa la impresora térmica configurada (ESC/POS);
 * si no hay una, abre el diálogo de impresión de Android. En el navegador abre la ventana de impresión.
 */
export async function printHtml(html: string, jobName: string, width: PaperWidth): Promise<void> {
  if (isAndroidApp()) {
    const printer = await configuredPrinter().catch(() => null);
    try {
      if (printer) { await printThermal(html, width); return; }
      await DevicePrint.printHtml({ html: withPageStyle(html, width), jobName });
    } catch (e) {
      throw new UserError(nativePrintMessage(e, printer?.name));
    }
    return;
  }
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  if (!doc || !frame.contentWindow) { frame.remove(); throw new Error("print"); }
  doc.open(); doc.write(withPageStyle(html, width)); doc.close();
  await new Promise((r) => setTimeout(r, 200));
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60000);
}

/**
 * En la térmica el ticket se manda como imagen para que salga con el diseño completo.
 * Si no se pudiera dibujar la imagen, se manda como texto simple (como antes) para no dejar el pedido sin ticket.
 */
async function printThermal(html: string, width: PaperWidth): Promise<void> {
  let raster;
  try { raster = toMonochrome(await renderTicket(html, width === 58 ? 384 : 576)); } catch { raster = null; }
  if (raster) await DevicePrint.printRaster({ data: rasterToBase64(raster), widthBytes: raster.widthBytes, height: raster.height, paperWidth: width });
  else await DevicePrint.printEscPos({ html, paperWidth: width });
}

/** El plugin explica qué revisar y agrega un "Detalle:" técnico; a la persona solo se le muestra lo primero. */
function nativePrintMessage(error: unknown, printerName?: string): string {
  const raw = error instanceof Error ? error.message : "";
  const useful = raw.split(/\s*Detalle:/)[0].trim();
  const where = printerName ? ` Impresora: «${printerName}».` : "";
  if (useful && /[áéíóúñ]|impresora|Verifica/i.test(useful)) return `${useful}${where} Para cambiarla: Mi cuenta → Impresora.`;
  return `No se pudo imprimir el ticket.${where} Revisa que la impresora esté encendida, con papel y conectada (Mi cuenta → Impresora).`;
}
