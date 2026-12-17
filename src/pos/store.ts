import { useSyncExternalStore } from "react";
import type { Channel, Order, OrderType } from "../api/types";
import { load, save, uuid } from "../lib/storage";
import type { CartLine } from "./cart";

/**
 * Pedido en curso. Vive fuera de las pantallas y se guarda en el equipo:
 * cambiar de módulo, recargar o volver a iniciar sesión no lo pierde.
 */
export type Step = "order" | "delivery" | "payment" | "done";
export type PosDraft = {
  step: Step;
  lines: CartLine[];
  type: OrderType; channel: Channel;
  phone: string; name: string; customerId: number | null; customerPoints: string | null;
  addressId: number | null; address: string; references: string; zoneId: number | null; saveAddress: boolean;
  collectOnDelivery: boolean; cashToBring: string;
  scheduled: boolean; scheduledTime: string;
  notes: string;
  discount: string; discountReason: string; redeemPoints: string; courtesy: boolean;
  /** Clave de la operación: se crea al llegar al cobro y se reusa en cada reintento. */
  idempotencyKey: string | null;
  /** Hubo un error de conexión al confirmar: no se sabe si el pedido se registró. */
  uncertain: boolean;
  lastOrder: Order | null;
};

const KEY = "pz2.pos";
export const emptyDraft = (): PosDraft => ({
  step: "order", lines: [], type: "pickup", channel: "counter",
  phone: "", name: "", customerId: null, customerPoints: null,
  addressId: null, address: "", references: "", zoneId: null, saveAddress: true,
  collectOnDelivery: false, cashToBring: "", scheduled: false, scheduledTime: "", notes: "",
  discount: "", discountReason: "", redeemPoints: "", courtesy: false,
  idempotencyKey: null, uncertain: false, lastOrder: null,
});

let state: PosDraft = { ...emptyDraft(), ...load<Partial<PosDraft>>(KEY, {}) };
const listeners = new Set<() => void>();

function emit() { save(KEY, state); for (const l of listeners) l(); }

export function getDraft(): PosDraft { return state; }

export function updateDraft(patch: Partial<PosDraft> | ((s: PosDraft) => Partial<PosDraft>)): void {
  const next = typeof patch === "function" ? patch(state) : patch;
  const changesOrder = "lines" in next || "type" in next || "zoneId" in next || "discount" in next || "redeemPoints" in next || "courtesy" in next;
  // Si cambia el pedido después de un intento fallido "seguro", se usa una clave nueva.
  state = { ...state, ...next, ...(changesOrder && !state.uncertain && !("idempotencyKey" in next) ? { idempotencyKey: null } : {}) };
  emit();
}

export function ensureKey(): string {
  if (!state.idempotencyKey) { state = { ...state, idempotencyKey: uuid() }; emit(); }
  return state.idempotencyKey as string;
}

/** Empieza un pedido nuevo (después de confirmar o al descartar). */
export function resetDraft(keepLastOrder = false): void {
  state = { ...emptyDraft(), lastOrder: keepLastOrder ? state.lastOrder : null };
  emit();
}

export function useCart<T>(selector: (s: PosDraft) => T): T {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => selector(state),
    () => selector(state),
  );
}
