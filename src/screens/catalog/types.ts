import type { ExtraKind } from "../../api/types";

export type AdminSize = { id: number; product_id: number; name: string; price: string; min_flavors: number; max_flavors: number; included_flavors: number; extra_flavor_price: string; allows_half_and_half: boolean; active: boolean; sort_order: number;
  size_extras?: { id: number; extra_id: number; price: string; active: boolean; extra: AdminExtra }[] };
export type AdminFlavor = { id: number; product_id: number; name: string; description: string | null; base_only: boolean; active: boolean; image_url?: string | null };
export type AdminProduct = { id: number; category_id: number; name: string; description: string | null; active: boolean; image_url: string | null; category?: { id: number; name: string }; sizes: AdminSize[]; flavors: AdminFlavor[] };
export type AdminCategory = { id: number; name: string; active: boolean; sort_order: number; products_count?: number };
export type AdminExtra = { id: number; name: string; kind: ExtraKind; active: boolean; sort_order: number };
export type AdminCombo = { id: number; name: string; description: string | null; price: string; available_days: string; starts_on: string | null; ends_on: string | null; active: boolean; image_url: string | null;
  items: { id: number; size_id: number; quantity: number; allows_extras: boolean; restrict_flavors: boolean; size: { id: number; name: string; product: { id: number; name: string } }; flavors: { id: number; name: string }[] }[] };
