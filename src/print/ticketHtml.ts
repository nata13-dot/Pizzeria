import type { Order, OrderItem } from "../api/types.ts";
import { money, toCents } from "../lib/money.ts";

/** Diseño del ticket del cliente y de la comanda de cocina (HTML), sin nada de impresión. */
export type PaperWidth = 58 | 80;

export type Receipt = {
  business: { display_name: string; phone: string | null; whatsapp: string | null; address: string | null; receipt_footer: string | null; logo_url?: string | null };
  order: Order; timezone: string;
};
export type TicketSize = "small" | "medium" | "large";
export type TicketOptions = { size?: TicketSize; paper?: PaperWidth; logo?: string | null };

const esc = (s: string | null | undefined) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] as string);
const fmt = (iso: string | null, tz: string, o: Intl.DateTimeFormatOptions) => (iso ? new Date(iso).toLocaleString("es-MX", { timeZone: tz, ...o }) : "");
const longDate = (iso: string | null, tz: string) => fmt(iso, tz, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const hour = (iso: string | null, tz: string) => fmt(iso, tz, { hour: "2-digit", minute: "2-digit", hour12: false });
const shortDate = (iso: string | null, tz: string) => fmt(iso, tz, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
const methodName: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia", courtesy: "Cortesía" };
const scales: Record<TicketSize, number> = { small: 0.88, medium: 1, large: 1.15 };

/** Ancho del ticket en puntos de la impresora (8 puntos por mm): 58 mm → 384, 80 mm → 576. */
export const ticketDots = (paper: PaperWidth) => (paper === 58 ? 384 : 576);

/** Sabores, extras y nota de una línea, en el orden en que se prepara. */
function details(item: OrderItem, forKitchen: boolean): string[] {
  const out: string[] = [];
  if (item.flavors.length > 1) out.push(`${toCents(item.half_and_half_price) > 0 ? "Mitad y mitad: " : ""}${item.flavors.map((f) => esc(f.name)).join(" / ")}`);
  else if (item.flavors.length === 1 && !forKitchen) out.push(esc(item.flavors[0].name));
  else if (item.flavors.length === 1) out.push(`<b>${esc(item.flavors[0].name)}</b>`);
  for (const e of item.extras) out.push(e.kind === "add" ? `+ ${esc(e.name)}` : e.kind === "remove" ? `${forKitchen ? "<b>SIN</b>" : "Sin"} ${esc(e.name.replace(/^sin\s+/i, ""))}` : esc(e.name));
  if (item.notes) out.push(`<i>Nota: ${esc(item.notes)}</i>`);
  return out;
}

function customerItem(item: OrderItem): string {
  const parts = (item.parts ?? []).map((p) => `<div class="part"><span class="q">${p.quantity}×</span> ${esc(p.name)}${details(p, false).map((d) => `<div class="det">${d}</div>`).join("")}</div>`).join("");
  return `<div class="item"><div class="row"><span class="q">${item.quantity}×</span><div class="grow"><b>${esc(item.name)}</b></div><div class="amt">${money(item.line_total)}</div></div>
    ${details(item, false).map((d) => `<div class="det">${d}</div>`).join("")}${parts}</div>`;
}

function kitchenItem(item: OrderItem): string {
  const parts = (item.parts ?? []).map((p) => `<div class="kpart">▸ ${p.quantity > 1 ? `${p.quantity}× ` : ""}${esc(p.name)}${details(p, true).map((d) => `<div class="kdet">${d}</div>`).join("")}</div>`).join("");
  return `<div class="kitem"><div class="kname"><span class="kq">${item.quantity}</span>${esc(item.name)}</div>${details(item, true).map((d) => `<div class="kdet">${d}</div>`).join("")}${parts}</div>`;
}

const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#fff}
.t{font-family:Roboto,"Helvetica Neue",Arial,"Liberation Sans",sans-serif;color:#000;background:#fff;width:var(--w);padding:calc(var(--f)*.7) calc(var(--f)*.55);font-size:var(--f);line-height:1.3}
b,.b{font-weight:700} .muted{font-weight:400} .c{text-align:center} .r{text-align:right}
.row{display:flex;align-items:flex-start;gap:calc(var(--f)*.5)} .grow{flex:1;min-width:0} .amt{white-space:nowrap;font-weight:700}
.head{display:flex;align-items:center;justify-content:space-between;gap:calc(var(--f)*.6)}
.logo{max-width:46%;max-height:calc(var(--f)*5.2);object-fit:contain}
.num{font-size:calc(var(--f)*1.9);font-weight:900;letter-spacing:-.02em;line-height:1;text-align:right}
.lbl{font-size:calc(var(--f)*.72);font-weight:800;letter-spacing:.12em;text-transform:uppercase}
.biz{font-size:calc(var(--f)*1.15);font-weight:800;margin-top:calc(var(--f)*.6)}
.small{font-size:calc(var(--f)*.85)}
.box{border:3px solid #000;border-radius:calc(var(--f)*.7);padding:calc(var(--f)*.55) calc(var(--f)*.7);margin:calc(var(--f)*.7) 0;font-weight:700}
.box div+div{margin-top:calc(var(--f)*.35)}
.count{font-weight:800;margin:calc(var(--f)*.6) 0 calc(var(--f)*.25)}
.rule{border-top:4px solid #000;margin:calc(var(--f)*.2) 0 0}
.item{border-bottom:2px solid #9a9a9a;padding:calc(var(--f)*.45) 0}
.det{font-size:calc(var(--f)*.86);padding-left:calc(var(--f)*1.9)}
.part{font-size:calc(var(--f)*.9);padding-left:calc(var(--f)*1.9);margin-top:calc(var(--f)*.2)}
.part .det{padding-left:calc(var(--f)*1.1)}
.q{display:inline-block;flex:none;min-width:calc(var(--f)*1.4);font-weight:400}
.blank{height:calc(var(--f)*1.3);border-bottom:2px solid #9a9a9a}
.sum{margin-top:calc(var(--f)*.6)} .sum .row{padding:calc(var(--f)*.1) 0}
.total{font-size:calc(var(--f)*1.45);font-weight:900;text-align:right;margin-top:calc(var(--f)*.35)}
.owe{border:3px solid #000;border-radius:calc(var(--f)*.5);text-align:center;font-weight:900;padding:calc(var(--f)*.3);margin-top:calc(var(--f)*.5);font-size:calc(var(--f)*1.1)}
.note{border:2px dashed #000;border-radius:calc(var(--f)*.5);padding:calc(var(--f)*.45) calc(var(--f)*.6);margin-top:calc(var(--f)*.7)}
.foot{border-top:3px solid #000;margin-top:calc(var(--f)*.9);padding-top:calc(var(--f)*.6);text-align:center}
.k-top{background:#000;color:#fff;border-radius:calc(var(--f)*.6);padding:calc(var(--f)*.4) calc(var(--f)*.7);display:flex;align-items:center;justify-content:space-between}
.k-num{font-size:calc(var(--f)*2.6);font-weight:900;line-height:1}
.k-type{font-size:calc(var(--f)*1.05);font-weight:900;text-align:right;line-height:1.15}
.k-when{border:3px solid #000;border-radius:calc(var(--f)*.6);text-align:center;font-weight:900;font-size:calc(var(--f)*1.25);padding:calc(var(--f)*.25);margin-top:calc(var(--f)*.5)}
.kitem{border-bottom:2px solid #9a9a9a;padding:calc(var(--f)*.5) 0}
.kname{font-size:calc(var(--f)*1.3);font-weight:900;line-height:1.2;display:flex;gap:calc(var(--f)*.5)}
.kq{display:inline-flex;align-items:center;justify-content:center;min-width:calc(var(--f)*1.7);height:calc(var(--f)*1.6);border:3px solid #000;border-radius:calc(var(--f)*.4);font-size:calc(var(--f)*1.1)}
.kdet{font-size:calc(var(--f)*1.1);padding-left:calc(var(--f)*2.2);line-height:1.3}
.kpart{font-size:calc(var(--f)*1.15);font-weight:800;padding-left:calc(var(--f)*2.2);margin-top:calc(var(--f)*.3)}
.kpart .kdet{padding-left:calc(var(--f)*1.3);font-weight:400}
`;

/** Documento completo: el mismo HTML se usa para la ventana de impresión y para convertirlo en imagen para la térmica. */
function documentFor(body: string, paper: PaperWidth, scale: number): string {
  const w = ticketDots(paper);
  const f = Math.round((paper === 58 ? 21 : 25) * scale);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Ticket</title><style>:root{--w:${w}px;--f:${f}px}${CSS}</style></head><body><div class="t">${body}</div></body></html>`;
}

function contactBox(o: Order): string {
  const lines = [
    o.contact_name ? `<div>${esc(o.contact_name)}</div>` : "",
    o.delivery ? `<div>${esc(o.delivery.address)}${o.delivery.references ? `<br>${esc(o.delivery.references)}` : ""}</div>` : "",
    o.delivery?.zone_name ? `<div class="small">Zona: ${esc(o.delivery.zone_name)}</div>` : "",
    o.contact_phone ? `<div>${esc(o.contact_phone)}</div>` : "",
  ].filter(Boolean);
  return lines.length ? `<div class="box">${lines.join("")}</div>` : "";
}

function totalsBlock(o: Order): string {
  const pays = (o.payments ?? []).filter((p) => !p.voided_at);
  const change = pays.reduce((s, p) => s + toCents(p.change_amount), 0);
  const line = (label: string, value: string) => `<div class="row"><div class="grow">${label}</div><div class="amt">${value}</div></div>`;
  const hasAdjust = toCents(o.discount) || toCents(o.points_discount) || toCents(o.delivery_fee);
  return `<div class="sum">
    ${hasAdjust ? line("Productos", money(o.subtotal)) : ""}
    ${toCents(o.discount) ? line(`Descuento${o.discount_reason ? ` (${esc(o.discount_reason)})` : ""}`, `-${money(o.discount)}`) : ""}
    ${toCents(o.points_discount) ? line("Puntos", `-${money(o.points_discount)}`) : ""}
    ${toCents(o.delivery_fee) ? line("Envío", money(o.delivery_fee)) : ""}
    <div class="total">Total: ${money(o.total)}</div>
    <div class="r muted">${pays.map((p) => `<div>${methodName[p.method]}: ${money(p.method === "cash" && p.received_amount ? p.received_amount : p.amount)}</div>`).join("")}${change ? `<div>Cambio: ${money(change)}</div>` : ""}</div>
    ${o.payment_status === "courtesy" ? `<div class="owe">CORTESÍA</div>` : toCents(o.pending_amount) ? `<div class="owe">POR COBRAR ${money(o.pending_amount)}</div>` : ""}
  </div>`;
}

/** Ticket del cliente con renglones de libreta (logo a la izquierda, número a la derecha). */
export function customerTicket(r: Receipt, opts: TicketOptions = {}): string {
  const o = r.order; const b = r.business; const logo = opts.logo ?? null;
  const phones = [b.phone && `Tel. ${b.phone}`, b.whatsapp && `WhatsApp ${b.whatsapp}`].filter(Boolean).map((x) => esc(x as string)).join(" · ");
  const contact = [b.address ? esc(b.address) : "", phones].filter(Boolean).join("<br>");
  const pieces = o.items.reduce((n, i) => n + i.quantity, 0);
  const kind = `${o.type === "delivery" ? "A domicilio" : "Para llevar"}${o.scheduled_for ? ` · Programado ${shortDate(o.scheduled_for, r.timezone)}` : ""}`;

  // Estilo «libreta»: logo a la izquierda y número grande a la derecha, como el recibo de referencia.
  const header = `<div class="head">${logo ? `<img class="logo" src="${esc(logo)}">` : `<div class="biz" style="margin-top:0">${esc(b.display_name)}</div>`}
         <div><div class="lbl r">Pedido</div><div class="num">#${o.daily_number}</div></div></div>
         ${logo ? `<div class="biz">${esc(b.display_name)}</div>` : ""}${contact ? `<div class="muted">${contact}</div>` : ""}<div class="small" style="margin-top:4px"><b>${kind}</b></div>`;

  const body = `${header}
    ${contactBox(o)}
    <div class="count">${o.items.length} ${o.items.length === 1 ? "producto" : "productos"} (Ctd.: ${pieces})</div>
    <div class="rule"></div>
    ${o.items.map(customerItem).join("")}
    <div class="blank"></div>
    ${totalsBlock(o)}
    ${o.notes ? `<div class="note"><b>Nota:</b> ${esc(o.notes)}</div>` : ""}
    <div class="foot"><b>${esc(b.receipt_footer || "¡Gracias por su compra!")}</b><div class="muted" style="margin-top:4px">${longDate(o.confirmed_at, r.timezone)}</div></div>`;
  return documentFor(body, opts.paper ?? 80, scales[opts.size ?? "medium"]);
}

/** Comanda de cocina: número enorme, cuándo sale y cada producto en su renglón con letra grande. */
export function kitchenTicket(r: Receipt, opts: TicketOptions = {}): string {
  const o = r.order;
  const body = `<div class="k-top"><div class="k-num">#${o.daily_number}</div><div class="k-type">${o.type === "delivery" ? "A DOMICILIO" : "PARA LLEVAR"}<div style="font-size:.8em;font-weight:700">${hour(o.confirmed_at, r.timezone)}</div></div></div>
    ${o.scheduled_for ? `<div class="k-when">SALE A LAS ${hour(o.scheduled_for, r.timezone)}</div>` : ""}
    ${o.contact_name ? `<div class="biz" style="margin-top:8px">${esc(o.contact_name)}</div>` : ""}
    <div class="count">${o.items.reduce((n, i) => n + i.quantity, 0)} productos</div><div class="rule"></div>
    ${o.items.map(kitchenItem).join("")}
    ${o.notes ? `<div class="note" style="font-size:1.1em"><b>NOTA DEL PEDIDO:</b> ${esc(o.notes)}</div>` : ""}
    <div class="c small muted" style="margin-top:10px">${o.user?.name ? `Tomó: ${esc(o.user.name)} · ` : ""}${shortDate(o.confirmed_at, r.timezone)}</div>`;
  return documentFor(body, opts.paper ?? 80, scales[opts.size ?? "medium"]);
}
