import type { Unit } from "../lib/units.ts";

export type Money = string;
export type Permission =
  | "pos.sell" | "orders.view" | "orders.cancel" | "orders.discount" | "orders.courtesy" | "orders.stock_override"
  | "kitchen.use" | "delivery.use" | "delivery.assign" | "cash.operate" | "cash.history" | "customers.manage"
  | "loyalty.adjust" | "catalog.manage" | "recipes.manage" | "inventory.view" | "inventory.adjust"
  | "ingredients.manage" | "purchases.manage" | "production.manage" | "reports.view" | "users.manage" | "settings.manage";

export type HomeModule = "dashboard" | "pos" | "orders" | "kitchen" | "delivery" | "cash" | "inventory";

export type Profile = {
  user: { id: number; name: string; username: string; must_change_password: boolean; preferences: { font_scale?: number; receipt_font_size?: "small" | "medium" | "large"; sounds?: boolean }; role: { id: number; slug: string; name: string; home_module: HomeModule } };
  permissions: Permission[];
  branch: { id: number; name: string; timezone: string };
  features: { loyalty: boolean };
};
export type LoginResponse = Profile & { token: string; expires_at: string | null };

export type Page<T> = { data: T[]; current_page: number; last_page: number; total: number; per_page: number };

// ---------- Punto de venta ----------
export type ExtraKind = "add" | "remove" | "note";
export type PosExtra = { id: number; name: string; kind: ExtraKind; price: Money };
export type PosSize = { id: number; name: string; price: Money; min_flavors: number; max_flavors: number; included_flavors: number; extra_flavor_price: Money; allows_half_and_half: boolean; extras: PosExtra[] };
export type PosFlavor = { id: number; name: string; description: string | null; image_url?: string | null };
export type PosProduct = { id: number; name: string; description: string | null; image_url: string | null; sizes: PosSize[]; flavors: PosFlavor[] };
export type PosCategory = { id: number; name: string; products: PosProduct[] };
export type PosComboItem = { id: number; size_id: number; quantity: number; allows_extras: boolean; name: string; flavor_ids: number[] | null };
export type PosCombo = { id: number; name: string; description: string | null; price: Money; image_url: string | null; available_days: string[]; available_today: boolean; items: PosComboItem[] };
export type Zone = { id: number; name: string; fee: Money; active?: boolean; sort_order?: number };
export type PosCatalog = {
  categories: PosCategory[]; combos: PosCombo[]; zones: Zone[];
  settings: { half_and_half_price: Money; loyalty_enabled: boolean; loyalty_point_value: Money; allow_sale_without_stock: boolean };
  version: number | string; business_date: string;
};

export type Address = { id: number; customer_id: number; label: string | null; address: string; references: string | null; map_url: string | null; delivery_zone_id: number | null; is_default: boolean; zone?: { id: number; name: string; fee: Money } | null };
export type Customer = { id: number; phone: string; name: string; notes: string | null; points_balance: Money; orders_count: number; last_order_at: string | null; active: boolean; addresses?: Address[] };

// ---------- Pedidos ----------
export type OrderStatus = "confirmed" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";
export type PaymentStatus = "unpaid" | "partial" | "paid" | "courtesy";
export type OrderType = "pickup" | "delivery";
export type Channel = "counter" | "phone" | "whatsapp" | "other";

export type OrderItem = {
  id: number; line_type: "product" | "combo" | "combo_part"; name: string; quantity: number; unit_price: Money;
  half_and_half_price: Money; extra_flavors_price: Money; extras_price: Money; line_total: Money; notes: string | null;
  flavors: { name: string; fraction: string }[]; extras: { name: string; kind: ExtraKind; price: Money }[]; parts: OrderItem[];
};
export type Payment = { id: number; method: "cash" | "transfer" | "courtesy"; amount: Money; received_amount: Money | null; change_amount: Money | null; reference: string | null; voided_at: string | null; created_at: string; user?: { id: number; name: string } };
export type OrderDelivery = { address: string; references: string | null; map_url: string | null; zone_name: string | null; collect_on_delivery: boolean; cash_to_bring: Money | null; driver_id: number | null; driver?: { id: number; name: string } | null; dispatched_at: string | null; delivered_at: string | null };
export type Order = {
  id: number; business_date: string; daily_number: number; type: OrderType; channel: Channel; status: OrderStatus; status_label: string;
  payment_status: PaymentStatus; scheduled_for: string | null; contact_name: string | null; contact_phone: string | null;
  subtotal: Money; discount: Money; discount_reason?: string | null; points_discount: Money; delivery_fee: Money; total: Money; paid_total: Money; pending_amount: Money;
  notes: string | null; confirmed_at: string; preparing_at: string | null; ready_at: string | null; completed_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
  items: OrderItem[]; payments?: Payment[]; delivery: OrderDelivery | null; customer: { id: number; name: string; phone: string; points_balance: Money } | null;
  user?: { id: number; name: string }; history?: { id: number; from_status: string | null; to_status: string; note: string | null; created_at: string; user?: { name: string } | null }[];
  can: { cancel: boolean; pay: boolean }; replayed?: boolean;
};
export type OrderListItem = Pick<Order, "id" | "daily_number" | "type" | "status" | "payment_status" | "scheduled_for" | "contact_name" | "contact_phone" | "total" | "paid_total" | "confirmed_at" | "business_date" | "channel"> & {
  customer: { id: number; name: string; phone: string } | null; delivery: { order_id: number; zone_name: string | null; driver_id: number | null; address: string; driver?: { id: number; name: string } | null } | null;
};

export type KitchenItem = { id: number; name: string; quantity: number; notes?: string | null; flavors: { name: string; fraction: string }[]; extras: { name: string; kind: ExtraKind }[]; parts: KitchenItem[]; line_total?: Money };
export type KitchenOrder = { id: number; daily_number: number; status: OrderStatus; type: OrderType; scheduled_for: string | null; confirmed_at: string; preparing_at: string | null; ready_at: string | null; contact_name: string | null; notes: string | null; items: KitchenItem[] };
export type DeliveryOrder = {
  id: number; daily_number: number; status: OrderStatus; contact_name: string | null; contact_phone: string | null; address: string; references: string | null; map_url: string | null;
  zone: string | null; driver: { id: number; name: string } | null; collect_on_delivery: boolean; amount_to_collect: Money; cash_to_bring: Money | null; items: string[]; notes: string | null; ready_at: string | null; dispatched_at: string | null;
};

export type PaymentInput = { method: "cash" | "transfer"; amount: string; received_amount?: string; reference?: string };
export type Approval = { username: string; password: string };

// ---------- Caja ----------
export type CashSummary = { opening_amount: Money; cash_sales: Money; cash_sales_count: number; transfer_sales: Money; transfer_sales_count: number; cash_in: Money; cash_out: Money; expected_cash: Money; orders_count: number; cancelled_count: number; courtesy_count: number; unpaid_orders: number };
export type CashMovement = { id: number; direction: "in" | "out"; category: "purchase" | "expense" | "withdrawal" | "deposit" | "other"; amount: Money; description: string; purchase_id: number | null; voided_at: string | null; created_at: string; user?: { id: number; name: string } };
export type CashSession = { id: number; business_date: string; status: "open" | "closed"; opened_at: string; opening_amount: Money; closed_at: string | null; expected_cash: Money | null; counted_cash: Money | null; difference: Money | null; closing_notes: string | null; opener?: { name: string }; closer?: { name: string } | null; summary?: CashSummary; movements?: CashMovement[] };

// ---------- Inventario ----------
export type StockRow = { id: number; name: string; unit: Unit; category: string | null; category_id: number | null; is_produced: boolean; stock: string; min_stock: string; status: "ok" | "low" | "out"; stock_value: Money; next_expiry: string | null; expired: boolean };
export type Presentation = { id: number; ingredient_id: number; name: string; content_quantity: string; supplier_id: number | null; last_price: Money | null; active: boolean; supplier?: { id: number; name: string } | null };
export type Ingredient = { id: number; name: string; unit: Unit; category_id: number | null; min_stock: string; shelf_life_days: number | null; expiry_alert_days: number | null; is_produced: boolean; last_unit_cost: string; active: boolean; category?: { id: number; name: string } | null; presentations?: Presentation[] };
export type IngredientCategory = { id: number; name: string; expiry_alert_days: number; sort_order: number; active: boolean };
export type Supplier = { id: number; name: string; phone: string | null; notes: string | null; active: boolean };
export type Batch = { id: number; source: string; received_at: string; expires_on: string | null; initial_quantity: string; remaining_quantity: string; unit_cost: string };
export type Movement = { id: number; type: string; quantity: string; stock_after: string; unit_cost: string; note: string | null; created_at: string; ingredient?: { id: number; name: string; unit: Unit }; user?: { name: string } | null };
export type Suggestion = { ingredient_id: number; name: string; unit: Unit; stock: string; min_stock: string; status: "out" | "low"; suggested_quantity: string; presentation: { id: number; name: string; content_quantity: string; suggested_count: number; last_price: Money | null; supplier: string | null } | null };
export type Purchase = { id: number; purchased_on: string; paid_with: "cash_register" | "owner" | "transfer" | "credit"; total: Money; notes: string | null; status: "registered" | "cancelled"; cancel_reason: string | null; supplier?: { id: number; name: string } | null; user?: { name: string }; items_count?: number; items?: { id: number; quantity: string; total_cost: Money; presentation_quantity: string | null; expires_on: string | null; ingredient: { id: number; name: string; unit: Unit }; presentation?: { name: string } | null }[] };
export type ProductionRecipe = { id: number; name: string; output_ingredient_id: number; yield_quantity: string; shelf_life_days: number | null; instructions: string | null; active: boolean; output: { id: number; name: string; unit: Unit }; items: { ingredient_id: number; quantity: string; ingredient: { id: number; name: string; unit: Unit } }[] };
