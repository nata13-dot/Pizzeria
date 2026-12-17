import { ApiError, get, UserError } from "../api/client";
import { load } from "../lib/storage";
import { logoDataUrl } from "./logo";
import { printHtml, ticketPaperWidth } from "./device";
import { customerTicket, kitchenTicket, type Receipt, type TicketSize } from "./ticketHtml";

/** Descarga los datos del pedido e imprime el ticket del cliente o la comanda de cocina. */
export async function printOrder(orderId: number, kind: "customer" | "kitchen"): Promise<void> {
  const receipt = await get<Receipt>(`/orders/${orderId}/receipt`);
  const size = load<{ profile?: { user?: { preferences?: { receipt_font_size?: TicketSize } } } }>("pz2.session", {}).profile?.user?.preferences?.receipt_font_size ?? "medium";
  const paper = await ticketPaperWidth();
  const logo = kind === "customer" ? await logoDataUrl(receipt.business.logo_url ?? null) : null;
  try {
    const html = kind === "customer" ? customerTicket(receipt, { size, paper, logo }) : kitchenTicket(receipt, { size, paper });
    await printHtml(html, `Pedido ${receipt.order.daily_number}`, paper);
  } catch (e) {
    if (e instanceof ApiError || e instanceof UserError) throw e;
    throw new UserError("No se pudo imprimir. Revisa que la impresora esté encendida, con papel y conectada (Mi cuenta → Impresora).");
  }
}
