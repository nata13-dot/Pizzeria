import type { OrderStatus, PaymentStatus } from "../../api/types";
import type { Tone } from "../../ui";

export const statusLabel: Record<OrderStatus, string> = { confirmed: "Recibido", preparing: "Preparando", ready: "Listo", out_for_delivery: "En camino", completed: "Entregado", cancelled: "Cancelado" };
export const statusTone: Record<OrderStatus, Tone> = { confirmed: "info", preparing: "warning", ready: "success", out_for_delivery: "primary", completed: "neutral", cancelled: "danger" };
export const paymentLabel: Record<PaymentStatus, string> = { unpaid: "Sin cobrar", partial: "Pago parcial", paid: "Pagado", courtesy: "Cortesía" };
export const paymentTone: Record<PaymentStatus, Tone> = { unpaid: "warning", partial: "warning", paid: "success", courtesy: "info" };
export const channelLabel = { counter: "Mostrador", phone: "Teléfono", whatsapp: "WhatsApp", other: "Otro" } as const;
