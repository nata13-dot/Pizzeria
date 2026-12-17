import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ApiError, errorMessage, get, post } from "../../api/client";
import type { Ingredient, Purchase, Suggestion, Supplier } from "../../api/types";
import { businessDate, todayLocal } from "../../lib/dates";
import { centsToDecimal, money, parseMoneyInput, toCents } from "../../lib/money";
import { load, remove, save, uuid } from "../../lib/storage";
import { parseQtyInput, qty } from "../../lib/units";
import { useRouter } from "../../session/router";
import { Badge, Button, c, RowButton, Card, Choice, Divider, Empty, ErrorState, Field, Line, Loading, Notice, Picker, radius, Row, Screen, Section, Sheet, space, Stack, T, useFeedback, usePaged, useResource, fetchAll } from "../../ui";
import type { ScreenProps } from "../modules";

type Item = { key: string; ingredientId: number | null; presentationId: number | null; count: string; quantity: string; total: string; expires: string };
type Draft = { supplierId: number | null; paidWith: Purchase["paid_with"]; date: string; notes: string; items: Item[]; key: string };
const DRAFT_KEY = "pz2.purchase";
const emptyItem = (): Item => ({ key: uuid(), ingredientId: null, presentationId: null, count: "", quantity: "", total: "", expires: "" });
const newDraft = (): Draft => ({ supplierId: null, paidWith: "cash_register", date: todayLocal(), notes: "", items: [emptyItem()], key: uuid() });
const paidWithLabel: Record<Purchase["paid_with"], string> = { cash_register: "Con dinero de la caja", owner: "Lo pagó el dueño", transfer: "Transferencia", credit: "A crédito (se debe)" };

export function PurchasesScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const tab = (route.query.tab as "suggest" | "new" | "history") || "suggest";
  return (
    <Screen title="Compras" subtitle="¿Qué necesito comprar? Registra lo que compras y entra al inventario.">
      <Choice value={tab} onChange={(t) => go(`compras?tab=${t}`, { replace: true })} options={[{ value: "suggest", label: "Lo que falta" }, { value: "new", label: "Registrar compra" }, { value: "history", label: "Compras anteriores" }]} />
      {tab === "suggest" ? <SuggestTab onUse={() => go("compras?tab=new", { replace: true })} /> : null}
      {tab === "new" ? <NewPurchase onDone={() => go("compras?tab=history", { replace: true })} /> : null}
      {tab === "history" ? <History /> : null}
    </Screen>
  );
}

function SuggestTab({ onUse }: { onUse: () => void }) {
  const res = useResource<{ data: Suggestion[] }>((s) => get("/purchases/suggestions", undefined, s), []);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const list = res.data?.data ?? [];
  const use = () => {
    const chosen = list.filter((s) => picked.has(s.ingredient_id));
    const draft: Draft = { ...newDraft(), items: chosen.map((s) => ({ ...emptyItem(), ingredientId: s.ingredient_id, presentationId: s.presentation?.id ?? null,
      count: s.presentation ? String(s.presentation.suggested_count) : "", quantity: s.presentation ? "" : String(Number(s.suggested_quantity)),
      total: s.presentation?.last_price ? centsToDecimal(toCents(s.presentation.last_price) * s.presentation.suggested_count) : "" })) };
    save(DRAFT_KEY, draft);
    onUse();
  };
  if (res.error) return <ErrorState where="la lista de compras" message={res.error} onRetry={res.reload} />;
  if (!res.data) return <Loading />;
  if (!list.length) return <Empty title="No falta nada">Todos los insumos están por encima de su mínimo.</Empty>;
  return (
    <Stack>
      <T color={c.textMuted}>Para llegar al doble del mínimo de cada insumo. Marca lo que vas a comprar.</T>
      {list.map((s) => {
        const on = picked.has(s.ingredient_id);
        return (
          <Pressable key={s.ingredient_id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => setPicked((cur) => { const n = new Set(cur); if (n.has(s.ingredient_id)) n.delete(s.ingredient_id); else n.add(s.ingredient_id); return n; })}
            style={[styles.row, on && { borderColor: c.primary, backgroundColor: c.primarySoft }]}>
            <T v="sub">{on ? "☑" : "☐"}</T>
            <View style={{ flex: 1, minWidth: 180 }}>
              <T v="strong">{s.name}</T>
              <T v="caption">Hay {qty(s.stock, s.unit)} · mínimo {qty(s.min_stock, s.unit)}{s.presentation?.supplier ? ` · ${s.presentation.supplier}` : ""}</T>
            </View>
            <Stack gap={4} style={{ alignItems: "flex-end" }}>
              <T v="strong">{s.presentation ? `${s.presentation.suggested_count} × ${s.presentation.name}` : qty(s.suggested_quantity, s.unit)}</T>
              <Badge tone={s.status === "out" ? "danger" : "warning"} label={s.status === "out" ? "Agotado" : "Por acabarse"} />
            </Stack>
          </Pressable>
        );
      })}
      <Row wrap gap={space.sm}>
        <Button variant="secondary" label={picked.size === list.length ? "Desmarcar todo" : "Marcar todo"} onPress={() => setPicked(picked.size === list.length ? new Set() : new Set(list.map((s) => s.ingredient_id)))} />
        <Button label={picked.size ? `Registrar compra de ${picked.size} ${picked.size === 1 ? "insumo" : "insumos"}` : "Marca lo que vas a comprar"} disabled={!picked.size} onPress={use} />
      </Row>
    </Stack>
  );
}

function NewPurchase({ onDone }: { onDone: () => void }) {
  const { toast, confirm } = useFeedback();
  const [draft, setDraftState] = useState<Draft>(() => load<Draft | null>(DRAFT_KEY, null) ?? newDraft());
  const setDraft = (next: Draft) => { setDraftState(next); save(DRAFT_KEY, next); };
  const lookups = useResource((s) => Promise.all([fetchAll<Ingredient>("/ingredients", { active: 1 }, s), fetchAll<Supplier>("/suppliers", { }, s)]), []);
  const ingredients = lookups.data?.[0] ?? [];
  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [general, setGeneral] = useState("");
  const [busy, setBusy] = useState(false);
  const total = draft.items.reduce((s, i) => s + (parseMoneyInput(i.total) ?? 0), 0);
  const setItem = (key: string, patch: Partial<Item>) => setDraft({ ...draft, items: draft.items.map((i) => (i.key === key ? { ...i, ...patch } : i)) });

  const submit = async () => {
    const e: Record<string, string> = {};
    const rows = draft.items.filter((i) => i.ingredientId);
    if (!rows.length) e.items = "Agrega al menos un insumo.";
    draft.items.forEach((i, n) => {
      if (!i.ingredientId) return;
      if (i.presentationId ? !(parseQtyInput(i.count) ?? 0) : !(parseQtyInput(i.quantity) ?? 0)) e[`items.${n}.qty`] = "Escribe cuánto compraste.";
      if (parseMoneyInput(i.total) === null) e[`items.${n}.total`] = "Escribe cuánto pagaste.";
    });
    setErrors(e); setGeneral("");
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const body = {
        supplier_id: draft.supplierId, purchased_on: draft.date, paid_with: draft.paidWith, notes: draft.notes.trim() || null,
        items: rows.map((i) => ({ ingredient_id: i.ingredientId, ...(i.presentationId ? { presentation_id: i.presentationId, presentation_quantity: parseQtyInput(i.count) } : { quantity: parseQtyInput(i.quantity) }),
          total_cost: centsToDecimal(parseMoneyInput(i.total) as number), expires_on: i.expires || null })),
      };
      const r = await post<Purchase & { replayed: boolean }>("/purchases", body, { idempotencyKey: draft.key });
      remove(DRAFT_KEY); setDraftState(newDraft());
      toast("success", r.replayed ? "Esta compra ya estaba registrada" : "Compra registrada", `Total ${money(r.total)}. Ya entró al inventario.`);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(Object.fromEntries(Object.entries(err.errors).map(([k, v]) => [k.replace(/\.(presentation_quantity|quantity)$/, ".qty").replace(/\.total_cost$/, ".total"), v[0]])));
      }
      setGeneral(errorMessage(err));
    } finally { setBusy(false); }
  };
  const discard = async () => {
    const r = await confirm({ title: "Descartar la compra", body: "Se borra lo que llevas capturado.", confirmLabel: "Descartar compra", cancelLabel: "Conservar" });
    if (r.ok) { remove(DRAFT_KEY); setDraftState(newDraft()); }
  };

  if (lookups.error) return <ErrorState where="los insumos" message={lookups.error} onRetry={lookups.reload} />;
  if (!lookups.data) return <Loading />;
  return (
    <Stack>
      <Card><Stack>
        <Row wrap gap={space.md}>
          <Picker label="Proveedor" allowClear value={draft.supplierId} items={(lookups.data[1] ?? []).filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} onChange={(supplierId) => setDraft({ ...draft, supplierId })} />
          <Field label="Fecha (AAAA-MM-DD)" value={draft.date} maxLength={10} onChangeText={(date) => setDraft({ ...draft, date })} error={errors.purchased_on} />
        </Row>
        <Choice label="¿Cómo se pagó?" value={draft.paidWith} onChange={(paidWith) => setDraft({ ...draft, paidWith })} options={(Object.keys(paidWithLabel) as Purchase["paid_with"][]).map((k) => ({ value: k, label: paidWithLabel[k] }))} />
        {draft.paidWith === "cash_register" ? <T v="caption">El total sale de la caja abierta como un gasto.</T> : null}
      </Stack></Card>
      <Section title="¿Qué compraste?">
        {draft.items.map((item, n) => {
          const ing = item.ingredientId ? byId.get(item.ingredientId) : undefined;
          const presentations = ing?.presentations?.filter((p) => p.active) ?? [];
          const pres = presentations.find((p) => p.id === item.presentationId);
          const units = pres ? (parseQtyInput(item.count) ?? 0) * Number(pres.content_quantity) : parseQtyInput(item.quantity) ?? 0;
          return (
            <Card key={item.key}><Stack gap={space.sm}>
              <Picker label="Insumo" required value={item.ingredientId} items={ingredients.map((i) => ({ value: i.id, label: i.name, hint: i.category?.name }))}
                onChange={(ingredientId) => { const p = ingredientId ? byId.get(ingredientId)?.presentations?.find((x) => x.active) : undefined; setItem(item.key, { ingredientId, presentationId: p?.id ?? null }); }} error={errors[`items.${n}.ingredient_id`]} />
              {ing ? (
                <>
                  {presentations.length ? <Choice label="¿Cómo lo compraste?" value={item.presentationId ?? 0} onChange={(v) => setItem(item.key, { presentationId: v || null })}
                    options={[...presentations.map((p) => ({ value: p.id, label: p.name, hint: qty(p.content_quantity, ing.unit) })), { value: 0, label: `Suelto (${ing.unit})` }]} /> : null}
                  <Row wrap gap={space.md}>
                    {pres ? <Field label={`¿Cuántas ${pres.name}?`} required keyboard="decimal-pad" value={item.count} onChangeText={(count) => setItem(item.key, { count })} error={errors[`items.${n}.qty`]} compact />
                      : <Field label="Cantidad" required keyboard="decimal-pad" suffix={ing.unit} value={item.quantity} onChangeText={(quantity) => setItem(item.key, { quantity })} error={errors[`items.${n}.qty`]} compact />}
                    <Field label="Total pagado" required keyboard="decimal-pad" prefix="$" value={item.total} onChangeText={(total) => setItem(item.key, { total })} error={errors[`items.${n}.total`]} compact />
                    <Field label="Caduca (opcional)" placeholder="AAAA-MM-DD" value={item.expires} maxLength={10} onChangeText={(expires) => setItem(item.key, { expires })} error={errors[`items.${n}.expires_on`]} compact />
                  </Row>
                  {units > 0 ? <T v="caption">Entran {qty(units, ing.unit)} al inventario{parseMoneyInput(item.total) ? ` · ${money(Math.round((parseMoneyInput(item.total) as number) / (ing.unit === "pza" ? units : units / 1000)))} por ${ing.unit === "pza" ? "pieza" : ing.unit === "g" ? "kg" : "L"}` : ""}</T> : null}
                </>
              ) : null}
              {draft.items.length > 1 ? <Button size="sm" variant="ghost" label="Quitar este insumo" onPress={() => setDraft({ ...draft, items: draft.items.filter((i) => i.key !== item.key) })} /> : null}
            </Stack></Card>
          );
        })}
        {errors.items ? <T color={c.danger}>{errors.items}</T> : null}
        <Button variant="secondary" label="Agregar otro insumo" onPress={() => setDraft({ ...draft, items: [...draft.items, emptyItem()] })} />
      </Section>
      <Field label="Nota (opcional)" value={draft.notes} maxLength={500} onChangeText={(notes) => setDraft({ ...draft, notes })} />
      <Card><Line label="Total de la compra" value={money(total)} strong /></Card>
      {general ? <Notice tone="danger" title="No se pudo registrar la compra">{general}</Notice> : null}
      <Row wrap gap={space.sm}>
        <Button variant="ghost" label="Descartar" onPress={discard} />
        <Button size="lg" label="Registrar compra" onPress={submit} loading={busy} style={{ flex: 1 }} />
      </Row>
    </Stack>
  );
}

function History() {
  const { toast, confirm } = useFeedback();
  const list = usePaged<Purchase>("/purchases", {}, 20);
  const [open, setOpen] = useState<number | null>(null);
  const detail = useResource<Purchase>(open ? (s) => get(`/purchases/${open}`, undefined, s) : null, [open]);
  const cancel = async (p: Purchase) => {
    const r = await confirm({ title: "Cancelar compra", body: "Solo se puede si no se ha usado nada de lo comprado. Lo comprado sale del inventario.", confirmLabel: "Cancelar compra", cancelLabel: "No cancelar", reason: { label: "¿Por qué se cancela?" } });
    if (!r.ok) return;
    try { await post(`/purchases/${p.id}/cancel`, { reason: r.reason }); toast("success", "Compra cancelada"); setOpen(null); void list.reload(); }
    catch (e) { toast("danger", "No se pudo cancelar la compra", errorMessage(e)); }
  };
  return (
    <Stack>
      {list.error ? <ErrorState where="las compras" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title="Todavía no hay compras" /> : null}
      {list.items.map((p) => (
        <RowButton key={p.id} onPress={() => setOpen(p.id)} style={[styles.row, p.status === "cancelled" && { opacity: 0.5 }]}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <T v="strong">{p.supplier?.name ?? "Sin proveedor"} · {businessDate(p.purchased_on)}</T>
            <T v="caption">{p.items_count} {p.items_count === 1 ? "insumo" : "insumos"} · {paidWithLabel[p.paid_with]} · {p.user?.name}</T>
          </View>
          <T v="strong" tabular>{money(p.total)}</T>
          {p.status === "cancelled" ? <Badge tone="danger" label="Cancelada" /> : null}
        </RowButton>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más compras" onPress={list.loadMore} loading={list.loadingMore} /> : null}
      {open ? (
        <Sheet visible title="Compra" subtitle={detail.data ? `${businessDate(detail.data.purchased_on)} · ${detail.data.supplier?.name ?? "Sin proveedor"}` : undefined} onClose={() => setOpen(null)}
          footer={detail.data?.status === "registered" ? <Button variant="danger" label="Cancelar compra" onPress={() => cancel(detail.data as Purchase)} /> : undefined}>
          {detail.error ? <ErrorState where="la compra" message={detail.error} onRetry={detail.reload} /> : !detail.data ? <Loading /> : (
            <>
              {detail.data.status === "cancelled" ? <Notice tone="danger" title="Compra cancelada">{detail.data.cancel_reason ?? ""}</Notice> : null}
              {detail.data.items?.map((i) => <Line key={i.id} label={`${i.ingredient.name} · ${i.presentation ? `${Number(i.presentation_quantity)} × ${i.presentation.name}` : qty(i.quantity, i.ingredient.unit)}`} value={money(i.total_cost)} />)}
              <Divider /><Line label="Total" value={money(detail.data.total)} strong />
              <T v="caption">{paidWithLabel[detail.data.paid_with]}{detail.data.notes ? ` · ${detail.data.notes}` : ""}</T>
            </>
          )}
        </Sheet>
      ) : null}
    </Stack>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface },
});
