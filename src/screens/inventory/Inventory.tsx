import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { errorMessage, get, post, put } from "../../api/client";
import type { Batch, Ingredient, IngredientCategory, Movement, StockRow, Supplier } from "../../api/types";
import { businessDate, dateTime, todayLocal } from "../../lib/dates";
import { money } from "../../lib/money";
import { parseQtyInput, qty, type Unit } from "../../lib/units";
import { useRouter } from "../../session/router";
import { useSession } from "../../session/Session";
import { Badge, Button, c, RowButton, Card, Choice, Empty, ErrorState, Field, Loading, Notice, radius, Rail, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, usePaged, useResource, fetchAll } from "../../ui";
import type { ScreenProps } from "../modules";
import { IngredientForm } from "./IngredientForm";

type Overview = { data: StockRow[]; current_page: number; last_page: number; total: number; summary: { out: number; low: number; expiring: number } };
const statusText = { ok: "Suficiente", low: "Por acabarse", out: "Agotado" } as const;
const statusTone = { ok: "success", low: "warning", out: "danger" } as const;
const movementNames: Record<string, string> = {
  purchase: "Compra", purchase_cancel: "Compra cancelada", sale: "Venta", sale_cancel: "Venta cancelada", production_use: "Usado en producción", production_output: "Producido",
  waste: "Merma", expired: "Caducado", internal_use: "Uso interno", count_correction: "Ajuste por conteo", initial: "Existencia inicial", adjustment: "Ajuste",
};

type Tab = "stock" | "ingredients" | "suppliers" | "categories";

export function InventoryScreen({ route }: ScreenProps) {
  const { can } = useSession();
  const { go } = useRouter();
  const tab = (route.query.tab as Tab) || (can("inventory.view") ? "stock" : "ingredients");
  const tabs: { value: Tab; label: string }[] = [
    ...(can("inventory.view") ? [{ value: "stock" as Tab, label: "¿Qué tengo?" }] : []),
    ...(can("ingredients.manage") ? [{ value: "ingredients" as Tab, label: "Insumos" }, { value: "suppliers" as Tab, label: "Proveedores" }, { value: "categories" as Tab, label: "Categorías" }] : []),
  ];
  return (
    <Screen title="Inventario" subtitle="Qué tienes, qué te falta y qué caduca">
      {tabs.length > 1 ? <Choice value={tab} onChange={(t) => go(`inventario?tab=${t}`, { replace: true })} options={tabs} /> : null}
      {tab === "stock" ? <StockTab ingredientId={route.id ? Number(route.id) : null} /> : null}
      {tab === "ingredients" ? <IngredientsTab /> : null}
      {tab === "suppliers" ? <SuppliersTab /> : null}
      {tab === "categories" ? <CategoriesTab /> : null}
    </Screen>
  );
}

function StockTab({ ingredientId }: { ingredientId: number | null }) {
  const { go } = useRouter();
  const [status, setStatus] = useState<"" | "attention" | "out">("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockRow[]>([]);
  const res = useResource<Overview>((s) => get("/inventory", { status: status || undefined, search: query || undefined, page, per_page: 50 }, s), [status, query, page]);
  useEffect(() => { if (res.data) setRows((cur) => (res.data!.current_page === 1 ? res.data!.data : [...cur, ...res.data!.data])); }, [res.data]);
  useEffect(() => setPage(1), [status, query]);
  const summary = res.data?.summary;
  const selected = rows.find((r) => r.id === ingredientId) ?? null;
  return (
    <Stack>
      {summary ? (
        <Rail bleed={space.lg}>
          <SummaryCard label="Agotados" value={summary.out} tone="danger" onPress={() => setStatus("out")} />
          <SummaryCard label="Por acabarse" value={summary.low} tone="warning" onPress={() => setStatus("attention")} />
          <SummaryCard label="Caducan en 3 días" value={summary.expiring} tone="info" />
        </Rail>
      ) : null}
      <Field label="Buscar insumo" search value={search} onChangeText={setSearch} />
      <Choice value={status} onChange={setStatus} options={[{ value: "", label: "Todo" }, { value: "attention", label: "Lo que me falta" }, { value: "out", label: "Agotados" }]} />
      {res.error ? <ErrorState where="el inventario" message={res.error} onRetry={res.reload} /> : null}
      {res.loading && !rows.length ? <Loading /> : null}
      {!res.loading && !rows.length && !res.error ? <Empty title={status ? "No falta nada" : "No hay insumos"}>{status ? "Todo está por encima del mínimo." : "Agrega insumos en la pestaña Insumos."}</Empty> : null}
      {rows.map((r) => (
        <RowButton key={r.id} onPress={() => go(`inventario/${r.id}`)} style={styles.row}>
          <View style={{ flex: 1, minWidth: 160 }}>
            <T v="strong">{r.name}</T>
            <T v="caption">{r.category ?? "Sin categoría"}{Number(r.min_stock) > 0 ? ` · mínimo ${qty(r.min_stock, r.unit)}` : ""}{r.next_expiry ? ` · caduca ${businessDate(r.next_expiry)}` : ""}</T>
          </View>
          <Stack gap={4} style={{ alignItems: "flex-end" }}>
            <T v="sub" tabular>{qty(r.stock, r.unit)}</T>
            <Row gap={4}>{r.expired ? <Badge tone="danger" label="Hay caducado" /> : null}<Badge tone={statusTone[r.status]} label={statusText[r.status]} /></Row>
          </Stack>
        </RowButton>
      ))}
      {res.data && res.data.current_page < res.data.last_page ? <Button variant="secondary" label={`Ver más (${rows.length} de ${res.data.total})`} loading={res.loading} onPress={() => setPage(res.data!.current_page + 1)} /> : null}
      {ingredientId ? <StockDetail id={ingredientId} row={selected} onClose={() => go("inventario")} onChanged={() => { setPage(1); void res.reload(); }} /> : null}
    </Stack>
  );
}

function SummaryCard({ label, value, tone, onPress }: { label: string; value: number; tone: "danger" | "warning" | "info"; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : undefined} style={{ flexGrow: 1, flexBasis: 150 }}>
      <Card tone={value > 0 ? tone : undefined}><T v="big" tabular>{value}</T><T v="label">{label}</T></Card>
    </Pressable>
  );
}

function StockDetail({ id, row, onClose, onChanged }: { id: number; row: StockRow | null; onClose: () => void; onChanged: () => void }) {
  const { can } = useSession();
  const batches = useResource<{ data: Batch[] }>((s) => get(`/inventory/ingredients/${id}/batches`, undefined, s), [id]);
  const moves = usePaged<Movement>("/inventory/movements", { ingredient_id: id }, 20);
  const [adjust, setAdjust] = useState(false);
  const unit = (row?.unit ?? moves.items[0]?.ingredient?.unit ?? "g") as Unit;
  const name = row?.name ?? moves.items[0]?.ingredient?.name ?? "Insumo";
  return (
    <Sheet visible wide title={name} subtitle={row ? `Hay ${qty(row.stock, unit)} · ${statusText[row.status]}` : undefined} onClose={onClose}
      footer={can("inventory.adjust") ? <Button label="Registrar salida, conteo o existencia" onPress={() => setAdjust(true)} /> : undefined}>
      <Section title="Lotes" subtitle="Se usan primero los que caducan antes">
        {batches.error ? <ErrorState where="los lotes" message={batches.error} onRetry={batches.reload} /> : !batches.data ? <Loading /> : batches.data.data.length ? batches.data.data.map((b) => (
          <Row key={b.id} wrap>
            <T style={{ flex: 1 }}>{qty(b.remaining_quantity, unit)} de {qty(b.initial_quantity, unit)} · {movementNames[b.source] ?? b.source} {dateTime(b.received_at)}</T>
            <Badge tone={b.expires_on && b.expires_on < todayLocal() ? "danger" : "neutral"} label={b.expires_on ? `Caduca ${businessDate(b.expires_on)}` : "Sin caducidad"} />
          </Row>
        )) : <T color={c.textMuted}>No hay existencias en lotes.</T>}
      </Section>
      <Section title="Movimientos" subtitle="Entradas y salidas, del más reciente al más antiguo">
        {moves.error ? <ErrorState where="los movimientos" message={moves.error} onRetry={moves.reload} /> : null}
        {moves.items.map((m) => (
          <Row key={m.id} wrap>
            <View style={{ flex: 1, minWidth: 180 }}>
              <T v="strong">{movementNames[m.type] ?? m.type}</T>
              <T v="caption">{dateTime(m.created_at)}{m.user ? ` · ${m.user.name}` : ""}{m.note ? ` · ${m.note}` : ""}</T>
            </View>
            <T v="strong" tabular color={Number(m.quantity) >= 0 ? c.success : c.danger}>{Number(m.quantity) >= 0 ? "+" : ""}{qty(m.quantity, unit)}</T>
            <T v="caption" tabular style={{ minWidth: 90, textAlign: "right" }}>queda {qty(m.stock_after, unit)}</T>
          </Row>
        ))}
        {!moves.loading && !moves.items.length && !moves.error ? <T color={c.textMuted}>Sin movimientos todavía.</T> : null}
        {moves.hasMore ? <Button size="sm" variant="secondary" label="Ver más movimientos" onPress={moves.loadMore} loading={moves.loadingMore} /> : null}
      </Section>
      {adjust ? <AdjustSheet ingredientId={id} name={name} unit={unit} batches={batches.data?.data ?? []} onClose={() => setAdjust(false)} onDone={() => { setAdjust(false); void batches.reload(); void moves.reload(); onChanged(); }} /> : null}
    </Sheet>
  );
}

function AdjustSheet({ ingredientId, name, unit, batches, onClose, onDone }: { ingredientId: number; name: string; unit: Unit; batches: Batch[]; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [type, setType] = useState<"waste" | "expired" | "internal_use" | "count" | "initial">("waste");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [cost, setCost] = useState("");
  const [expires, setExpires] = useState("");
  const [batchId, setBatchId] = useState<number | null>(null);
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const value = parseQtyInput(amount);
    if (value === null || (type !== "count" && value <= 0)) { f.setErrors({ amount: "Escribe una cantidad válida." }); return; }
    setBusy(true);
    try {
      const body = type === "count" ? { ingredient_id: ingredientId, type, counted_quantity: value, note: note || null }
        : { ingredient_id: ingredientId, type, quantity: value, note: note || null, ...(type === "initial" ? { unit_cost: cost ? Number(cost) : null, expires_on: expires || null } : {}), ...(type === "expired" && batchId ? { batch_id: batchId } : {}) };
      const r = await post<{ message: string; stock: string }>("/inventory/adjustments", body);
      toast("success", r.message, `Ahora hay ${qty(r.stock, unit)}.`);
      onDone();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  const label = { waste: "¿Cuánto se tiró?", expired: "¿Cuánto caducó?", internal_use: "¿Cuánto se usó?", count: "¿Cuánto hay físicamente?", initial: "¿Cuánto entra?" }[type];
  return (
    <Sheet visible title={`Ajustar ${name}`} onClose={onClose} footer={<Button label="Guardar ajuste" onPress={save} loading={busy} />}>
      <Choice label="¿Qué pasó?" value={type} onChange={(t) => { setType(t); f.clear(); }} columns options={[
        { value: "waste", label: "Se tiró o se echó a perder (merma)" }, { value: "expired", label: "Caducó" }, { value: "internal_use", label: "Uso interno (comida del personal)" },
        { value: "count", label: "Lo conté y no coincide", hint: "Se ajusta a lo que contaste." }, { value: "initial", label: "Existencia inicial", hint: "Lo que ya tenías al empezar a usar el sistema." },
      ]} />
      <Field label={label} required keyboard="decimal-pad" suffix={unit} value={amount} onChangeText={(v) => { setAmount(v); f.clear("amount"); }} error={f.errors.amount ?? f.errors.quantity ?? f.errors.counted_quantity} hint={unit !== "pza" ? `En ${unit}. 1 ${unit === "g" ? "kg" : "L"} = 1000 ${unit}.` : undefined} />
      {type === "expired" && batches.length ? <Choice label="¿De qué lote?" value={batchId ?? 0} onChange={(v) => setBatchId(v || null)} columns
        options={[{ value: 0, label: "El que caduca primero" }, ...batches.map((b) => ({ value: b.id, label: `${qty(b.remaining_quantity, unit)} · ${b.expires_on ? `caduca ${businessDate(b.expires_on)}` : "sin caducidad"}` }))]} /> : null}
      {type === "initial" ? (
        <Row wrap gap={space.md}>
          <Field label="Costo por unidad" hint={`Por 1 ${unit}. Opcional.`} keyboard="decimal-pad" prefix="$" value={cost} onChangeText={setCost} />
          <Field label="Caduca (AAAA-MM-DD)" placeholder="2026-12-31" value={expires} maxLength={10} onChangeText={setExpires} error={f.errors.expires_on} />
        </Row>
      ) : null}
      <Field label="Nota" required={type === "waste" || type === "internal_use"} placeholder="Ej. se quemó una pizza" value={note} maxLength={255} onChangeText={(v) => { setNote(v); f.clear("note"); }} error={f.errors.note} />
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar el ajuste">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}

function IngredientsTab() {
  const { toast } = useFeedback();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const list = usePaged<Ingredient>("/ingredients", { search: query || undefined }, 50);
  const lookups = useResource((s) => Promise.all([get<{ data: IngredientCategory[] }>("/ingredient-categories", undefined, s), fetchAll<Supplier>("/suppliers", {}, s)]), []);
  const [editing, setEditing] = useState<Ingredient | null | "new">(null);
  return (
    <Stack>
      <Row wrap gap={space.sm}>
        <View style={{ flex: 1, minWidth: 220 }}><Field label="Buscar insumo" search value={search} onChangeText={setSearch} /></View>
        <Button label="Insumo nuevo" onPress={() => setEditing("new")} style={{ alignSelf: "flex-end" }} />
      </Row>
      {list.error ? <ErrorState where="los insumos" message={list.error} onRetry={list.reload} /> : null}
      {lookups.error ? <ErrorState where="categorías y proveedores" message={lookups.error} onRetry={lookups.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title="Todavía no hay insumos">Agrega lo que usas para preparar: queso, harina, salsa, cajas…</Empty> : null}
      {list.items.map((i) => (
        <RowButton key={i.id} onPress={() => setEditing(i)} style={[styles.row, !i.active && { opacity: 0.5 }]}>
          <View style={{ flex: 1, minWidth: 160 }}>
            <T v="strong">{i.name}{!i.active ? " (inactivo)" : ""}</T>
            <T v="caption">{i.category?.name ?? "Sin categoría"} · se mide en {i.unit}{i.is_produced ? " · se prepara aquí" : ""}{i.presentations?.length ? ` · ${i.presentations.filter((p) => p.active).map((p) => p.name).join(", ")}` : ""}</T>
          </View>
          <T v="caption">Costo {money(Number(i.last_unit_cost) * (i.unit === "pza" ? 1 : 1000) * 100)}/{i.unit === "pza" ? "pza" : i.unit === "g" ? "kg" : "L"}</T>
        </RowButton>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más insumos" onPress={list.loadMore} loading={list.loadingMore} /> : null}
      {editing ? <IngredientForm ingredient={editing === "new" ? null : editing} categories={lookups.data?.[0].data ?? []} suppliers={lookups.data?.[1] ?? []}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); toast("success", "Insumo guardado"); void list.reload(); }} /> : null}
    </Stack>
  );
}

function SuppliersTab() {
  const { toast } = useFeedback();
  const list = usePaged<Supplier>("/suppliers", {}, 50);
  const [editing, setEditing] = useState<Supplier | null | "new">(null);
  const [form, setForm] = useState({ name: "", phone: "", notes: "", active: true });
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const open = (s: Supplier | "new") => { setEditing(s); f.clear(); setForm(s === "new" ? { name: "", phone: "", notes: "", active: true } : { name: s.name, phone: s.phone ?? "", notes: s.notes ?? "", active: s.active }); };
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: form.name.trim(), phone: form.phone || null, notes: form.notes || null, ...(editing !== "new" ? { active: form.active } : {}) };
      if (editing === "new") await post("/suppliers", body); else if (editing) await put(`/suppliers/${editing.id}`, body);
      setEditing(null); toast("success", "Proveedor guardado"); void list.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Proveedor nuevo" onPress={() => open("new")} /></Row>
      {list.error ? <ErrorState where="los proveedores" message={list.error} onRetry={list.reload} /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title="Sin proveedores">Agrega a quién le compras para llevar el registro.</Empty> : null}
      {list.items.map((s) => (
        <RowButton key={s.id} onPress={() => open(s)} style={[styles.row, !s.active && { opacity: 0.5 }]}>
          <View style={{ flex: 1 }}><T v="strong">{s.name}</T><T v="caption">{[s.phone, s.notes].filter(Boolean).join(" · ") || "Sin datos de contacto"}</T></View>
        </RowButton>
      ))}
      {editing ? (
        <Sheet visible title={editing === "new" ? "Proveedor nuevo" : `Editar ${editing.name}`} onClose={() => setEditing(null)} footer={<Button label="Guardar proveedor" onPress={save} loading={busy} />}>
          <Field label="Nombre" required value={form.name} maxLength={120} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          <Field label="Teléfono" keyboard="phone-pad" value={form.phone} maxLength={20} onChangeText={(phone) => setForm({ ...form, phone })} />
          <Field label="Notas" value={form.notes} maxLength={500} multiline onChangeText={(notes) => setForm({ ...form, notes })} />
          {editing !== "new" ? <Toggle label="Proveedor activo" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}

function CategoriesTab() {
  const { toast } = useFeedback();
  const res = useResource<{ data: IngredientCategory[] }>((s) => get("/ingredient-categories", undefined, s), []);
  const [editing, setEditing] = useState<IngredientCategory | null | "new">(null);
  const [form, setForm] = useState({ name: "", expiry_alert_days: "2", active: true });
  const f = useFieldErrors();
  const open = (x: IngredientCategory | "new") => { setEditing(x); f.clear(); setForm(x === "new" ? { name: "", expiry_alert_days: "2", active: true } : { name: x.name, expiry_alert_days: String(x.expiry_alert_days), active: x.active }); };
  const save = async () => {
    try {
      const body = { name: form.name.trim(), expiry_alert_days: Number(form.expiry_alert_days || 0), ...(editing !== "new" ? { active: form.active } : {}) };
      if (editing === "new") await post("/ingredient-categories", body); else if (editing) await put(`/ingredient-categories/${editing.id}`, body);
      setEditing(null); toast("success", "Categoría guardada"); void res.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Categoría nueva" onPress={() => open("new")} /></Row>
      {res.error ? <ErrorState where="las categorías" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : res.data.data.map((x) => (
        <RowButton key={x.id} onPress={() => open(x)} style={[styles.row, !x.active && { opacity: 0.5 }]}>
          <T v="strong" style={{ flex: 1 }}>{x.name}</T><T v="caption">Avisa {x.expiry_alert_days} días antes de caducar</T>
        </RowButton>
      ))}
      {editing ? (
        <Sheet visible title={editing === "new" ? "Categoría nueva" : `Editar ${editing.name}`} onClose={() => setEditing(null)} footer={<Button label="Guardar categoría" onPress={save} />}>
          <Field label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          <Field label="Avisar antes de caducar" keyboard="number-pad" suffix="días" value={form.expiry_alert_days} onChangeText={(v) => setForm({ ...form, expiry_alert_days: v.replace(/\D/g, "") })} />
          {editing !== "new" ? <Toggle label="Categoría activa" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface },
});
