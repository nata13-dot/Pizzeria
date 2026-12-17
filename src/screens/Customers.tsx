import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { errorMessage, get, post, put } from "../api/client";
import type { Address, Customer, Zone } from "../api/types";
import { businessDate, dateTime } from "../lib/dates";
import { money } from "../lib/money";
import { useRouter } from "../session/router";
import { useSession } from "../session/Session";
import { Badge, Button, c, RowButton, Card, Empty, ErrorState, Field, Loading, Notice, Picker, radius, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, usePaged, useResource } from "../ui";
import type { ScreenProps } from "./modules";
import { statusLabel } from "./orders/labels";

type CustomerDetail = Customer & { addresses: Address[]; recent_orders: { id: number; daily_number: number; business_date: string; status: keyof typeof statusLabel; total: string; type: string }[] };

function CustomerForm({ customer, onSaved, onClose }: { customer: Customer | null; onSaved: (c: Customer) => void; onClose: () => void }) {
  const [form, setForm] = useState({ phone: customer?.phone ?? "", name: customer?.name ?? "", notes: customer?.notes ?? "" });
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const [general, setGeneral] = useState("");
  const save = async () => {
    setBusy(true); setGeneral("");
    try {
      const saved = customer ? await put<Customer>(`/customers/${customer.id}`, form) : await post<Customer>("/customers", form);
      onSaved(saved);
    } catch (e) { if (!f.fromError(e, ["phone", "name"])) setGeneral(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible title={customer ? `Editar ${customer.name}` : "Cliente nuevo"} onClose={onClose} footer={<Button label="Guardar cliente" onPress={save} loading={busy} />}>
      <Field ref={f.register("phone")} label="Teléfono" required keyboard="phone-pad" value={form.phone} maxLength={16} onChangeText={(phone) => { setForm({ ...form, phone }); f.clear("phone"); }} error={f.errors.phone} />
      <Field ref={f.register("name")} label="Nombre" required value={form.name} maxLength={120} onChangeText={(name) => { setForm({ ...form, name }); f.clear("name"); }} error={f.errors.name} />
      <Field label="Notas" hint="Ej. le gusta bien dorada, cliente frecuente" value={form.notes} maxLength={500} multiline onChangeText={(notes) => setForm({ ...form, notes })} />
      {general ? <Notice tone="danger" title="No se pudo guardar">{general}</Notice> : null}
    </Sheet>
  );
}

function AddressForm({ customerId, address, zones, onSaved, onClose }: { customerId: number; address: Address | null; zones: Zone[]; onSaved: () => void; onClose: () => void }) {
  const [form, setForm] = useState({ label: address?.label ?? "Casa", address: address?.address ?? "", references: address?.references ?? "", delivery_zone_id: address?.delivery_zone_id ?? null as number | null, is_default: address?.is_default ?? false });
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (address) await put(`/customers/${customerId}/addresses/${address.id}`, form); else await post(`/customers/${customerId}/addresses`, form);
      onSaved();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible title={address ? "Editar dirección" : "Dirección nueva"} onClose={onClose} footer={<Button label="Guardar dirección" onPress={save} loading={busy} />}>
      <Field label="Nombre de la dirección" placeholder="Casa, trabajo…" value={form.label} maxLength={40} onChangeText={(label) => setForm({ ...form, label })} />
      <Field ref={f.register("address")} label="Calle, número y colonia" required value={form.address} maxLength={255} onChangeText={(v) => setForm({ ...form, address: v })} error={f.errors.address} />
      <Field label="Referencias" value={form.references} maxLength={255} onChangeText={(references) => setForm({ ...form, references })} />
      <Picker label="Zona de entrega" allowClear value={form.delivery_zone_id} items={zones.filter((z) => z.active !== false).map((z) => ({ value: z.id, label: z.name, hint: `Envío ${money(z.fee)}` }))} onChange={(delivery_zone_id) => setForm({ ...form, delivery_zone_id })} />
      <Toggle label="Usar como dirección principal" value={form.is_default} onChange={(is_default) => setForm({ ...form, is_default })} />
      {address ? <Button variant="danger" label="Quitar esta dirección" onPress={async () => { try { await put(`/customers/${customerId}/addresses/${address.id}`, { active: false }); onSaved(); } catch (e) { f.setErrors({ general: errorMessage(e) }); } }} /> : null}
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}

function PointsSheet({ customer, onDone, onClose }: { customer: Customer; onDone: () => void; onClose: () => void }) {
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await post(`/customers/${customer.id}/loyalty`, { points: Number(points), note }); onDone(); }
    catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible title={`Ajustar puntos de ${customer.name}`} subtitle={`Tiene ${Number(customer.points_balance)} puntos`} onClose={onClose} footer={<Button label="Guardar ajuste" onPress={save} loading={busy} />}>
      <Field label="Puntos" hint="Positivo para sumar, negativo para quitar (ej. -10)." keyboard="numbers-and-punctuation" value={points} onChangeText={setPoints} error={f.errors.points} />
      <Field label="Motivo" required value={note} maxLength={255} onChangeText={setNote} error={f.errors.note} />
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}

function CustomerDetailSheet({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { can, profile } = useSession();
  const { toast } = useFeedback();
  const res = useResource<CustomerDetail>((s) => get(`/customers/${id}`, undefined, s), [id]);
  const zones = useResource<{ data: Zone[] }>((s) => get("/delivery-zones", undefined, s), []);
  const [edit, setEdit] = useState(false);
  const [address, setAddress] = useState<Address | null | "new">(null);
  const [points, setPoints] = useState(false);
  const cu = res.data;
  return (
    <Sheet visible wide title={cu?.name ?? "Cliente"} subtitle={cu?.phone} onClose={onClose}
      footer={cu ? <Row wrap gap={space.sm}>
        <Button variant="secondary" label="Editar datos" onPress={() => setEdit(true)} />
        <Button variant="secondary" label="Agregar dirección" onPress={() => setAddress("new")} />
        {profile?.features.loyalty && can("loyalty.adjust") ? <Button variant="secondary" label="Ajustar puntos" onPress={() => setPoints(true)} /> : null}
      </Row> : undefined}>
      {res.error ? <ErrorState where="el cliente" message={res.error} onRetry={res.reload} /> : !cu ? <Loading /> : (
        <>
          <Row wrap gap={space.sm}>
            <Badge label={`${cu.orders_count} pedidos`} />
            {profile?.features.loyalty ? <Badge tone="info" label={`${Number(cu.points_balance)} puntos`} /> : null}
            {cu.last_order_at ? <Badge label={`Último: ${dateTime(cu.last_order_at)}`} /> : null}
          </Row>
          {cu.notes ? <Notice tone="info" title="Notas">{cu.notes}</Notice> : null}
          <Section title="Direcciones">
            {cu.addresses.length ? cu.addresses.map((a) => (
              <Pressable key={a.id} accessibilityRole="button" onPress={() => setAddress(a)} style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.raised }}>
                <T v="strong">{a.label ? `${a.label}: ` : ""}{a.address}{a.is_default ? " (principal)" : ""}</T>
                <T v="caption">{[a.references, a.zone?.name].filter(Boolean).join(" · ") || "Sin referencias"}</T>
              </Pressable>
            )) : <T color={c.textMuted}>Sin direcciones guardadas.</T>}
          </Section>
          {profile?.features.loyalty ? <PointsHistory customerId={cu.id} version={cu.points_balance} /> : null}
          <Section title="Últimos pedidos">
            {cu.recent_orders.length ? cu.recent_orders.map((o) => (
              <Row key={o.id}><T style={{ flex: 1 }}>#{o.daily_number} · {businessDate(o.business_date)} · {statusLabel[o.status]}</T><T tabular>{money(o.total)}</T></Row>
            )) : <T color={c.textMuted}>Todavía no tiene pedidos.</T>}
          </Section>
        </>
      )}
      {edit && cu ? <CustomerForm customer={cu} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); toast("success", "Cliente guardado"); void res.reload(); onChanged(); }} /> : null}
      {address && cu ? <AddressForm customerId={cu.id} address={address === "new" ? null : address} zones={zones.data?.data ?? []} onClose={() => setAddress(null)} onSaved={() => { setAddress(null); toast("success", "Dirección guardada"); void res.reload(); }} /> : null}
      {points && cu ? <PointsSheet customer={cu} onClose={() => setPoints(false)} onDone={() => { setPoints(false); toast("success", "Puntos ajustados"); void res.reload(); }} /> : null}
    </Sheet>
  );
}

type PointMovement = { id: number; type: "earn" | "redeem" | "reverse_earn" | "reverse_redeem" | "expire" | "adjust"; points: string; balance_after: string; expires_on: string | null; note: string | null; created_at: string };
const pointLabels: Record<PointMovement["type"], string> = {
  earn: "Ganó", redeem: "Canjeó", reverse_earn: "Se quitaron (pedido cancelado)", reverse_redeem: "Se devolvieron (pedido cancelado)", expire: "Vencieron", adjust: "Ajuste",
};

function PointsHistory({ customerId, version }: { customerId: number; version: string }) {
  const res = useResource<{ data: PointMovement[] }>((s) => get(`/customers/${customerId}/loyalty`, { per_page: 10 }, s), [customerId, version]);
  return (
    <Section title="Movimientos de puntos">
      {res.error ? <ErrorState where="los puntos" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : res.data.data.length ? res.data.data.map((m) => {
        const pts = Number(m.points);
        return (
          <Row key={m.id}>
            <View style={{ flex: 1 }}>
              <T>{pointLabels[m.type]}{m.note && m.type !== "expire" ? ` · ${m.note}` : ""}</T>
              <T v="caption">{dateTime(m.created_at)}{m.type === "earn" && m.expires_on ? ` · vencen ${businessDate(m.expires_on)}` : ""}</T>
            </View>
            <T tabular color={pts < 0 ? c.danger : c.success}>{pts > 0 ? "+" : ""}{pts}</T>
          </Row>
        );
      }) : <T color={c.textMuted}>Todavía no tiene movimientos de puntos.</T>}
    </Section>
  );
}

export function CustomersScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const { toast } = useFeedback();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const list = usePaged<Customer>("/customers", { search: query || undefined, active: 1 }, 30);
  return (
    <Screen title="Clientes" subtitle={list.total ? `${list.total} clientes` : undefined} actions={<Button label="Cliente nuevo" onPress={() => setCreating(true)} />}>
      <Field label="Buscar por nombre o teléfono" search value={search} onChangeText={setSearch} returnKeyType="search" />
      {list.error ? <ErrorState where="los clientes" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title={query ? "Sin resultados" : "Todavía no hay clientes"}>{query ? "Revisa el nombre o el teléfono." : "Se agregan solos al vender con teléfono, o con \"Cliente nuevo\"."}</Empty> : null}
      {list.items.map((cu) => (
        <RowButton key={cu.id} onPress={() => go(`clientes/${cu.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg, borderRadius: radius.lg }}>
          <Row wrap style={{ flex: 1 }}>
            <View style={{ flex: 1, minWidth: 180 }}><T v="strong">{cu.name}</T><T v="caption">{cu.phone}</T></View>
            <T v="caption">{cu.orders_count} pedidos{cu.last_order_at ? ` · último ${dateTime(cu.last_order_at)}` : ""}</T>
          </Row>
        </RowButton>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más clientes" onPress={list.loadMore} loading={list.loadingMore} /> : null}
      {creating ? <CustomerForm customer={null} onClose={() => setCreating(false)} onSaved={(cu) => { setCreating(false); toast("success", "Cliente guardado"); void list.reload(); go(`clientes/${cu.id}`); }} /> : null}
      {route.id ? <CustomerDetailSheet id={Number(route.id)} onClose={() => go("clientes")} onChanged={list.reload} /> : null}
    </Screen>
  );
}

