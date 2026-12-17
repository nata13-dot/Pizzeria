import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { errorMessage, get, post, put } from "../../api/client";
import type { Order, OrderItem, OrderListItem, OrderStatus } from "../../api/types";
import { addDays, businessDate, dateTime, time, todayLocal } from "../../lib/dates";
import { money, toCents } from "../../lib/money";
import { printOrder } from "../../print/tickets";
import { onAppEvent } from "../../session/events";
import { useRouter } from "../../session/router";
import { useSession } from "../../session/Session";
import { Badge, Button, c, RowButton, Card, Choice, Divider, Empty, ErrorState, Field, Line, Loading, Notice, Picker, radius, Row, Screen, Sheet, space, Stack, T, useFeedback, usePaged, useResource } from "../../ui";
import { withApproval } from "../../ui/approval";
import type { ScreenProps } from "../modules";
import { channelLabel, paymentLabel, paymentTone, statusLabel, statusTone } from "./labels";
import { PaySheet } from "./PaySheet";

type Filter = "active" | "unpaid" | "completed" | "cancelled" | "all";
const filterQuery: Record<Filter, { status?: string; payment_status?: string }> = {
  active: { status: "confirmed,preparing,ready,out_for_delivery" },
  unpaid: { payment_status: "unpaid", status: "confirmed,preparing,ready,out_for_delivery,completed" },
  completed: { status: "completed" },
  cancelled: { status: "cancelled" },
  all: {},
};

export function OrdersScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const [filter, setFilter] = useState<Filter>("active");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [date, setDate] = useState(todayLocal());
  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const list = usePaged<OrderListItem>("/orders", { ...filterQuery[filter], date, search: query || undefined }, 30);
  useEffect(() => onAppEvent((d) => { if (d.type === "push" || d.type === "order-changed") void list.reload(); }), [list.reload]);

  return (
    <Screen title="Pedidos" subtitle={query ? `Buscando "${query}" en todos los días` : businessDate(date)} onRefresh={list.reload} refreshing={list.loading}>
      <Card><Stack>
        <Field label="Buscar" search placeholder="Número, nombre o teléfono" value={search} onChangeText={setSearch} returnKeyType="search" />
        <Choice value={filter} onChange={setFilter} options={[
          { value: "active", label: "En curso" }, { value: "unpaid", label: "Sin cobrar" }, { value: "completed", label: "Entregados" }, { value: "cancelled", label: "Cancelados" }, { value: "all", label: "Todos" },
        ]} />
        {!query ? (
          <Row gap={space.sm} wrap>
            <Button size="sm" variant="secondary" icon="chevron-back" label="Día anterior" onPress={() => setDate(addDays(date, -1))} />
            {date !== todayLocal() ? <Button size="sm" variant="secondary" icon="today-outline" label="Hoy" onPress={() => setDate(todayLocal())} /> : null}
            {date < todayLocal() ? <Button size="sm" variant="secondary" icon="chevron-forward" label="Día siguiente" onPress={() => setDate(addDays(date, 1))} /> : null}
          </Row>
        ) : null}
      </Stack></Card>
      {list.error ? <ErrorState where="los pedidos" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.error && !list.items.length ? <Empty title="No hay pedidos aquí">{query ? "Prueba con otro número, nombre o teléfono." : "Cambia el filtro o el día."}</Empty> : null}
      <Stack gap={space.sm}>
        {list.items.map((o) => (
          <RowButton key={o.id} accessibilityLabel={`Pedido ${o.daily_number}, ${statusLabel[o.status]}, ${money(o.total)}`} onPress={() => go(`pedidos/${o.id}`)}
            style={styles.row}>
            <T v="heading" style={styles.num}>#{o.daily_number}</T>
            <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
              <T v="strong" numberOfLines={1}>{o.contact_name || "Cliente sin nombre"}</T>
              <T v="caption" numberOfLines={1}>{time(o.confirmed_at)} · {o.type === "delivery" ? `A domicilio${o.delivery?.zone_name ? ` · ${o.delivery.zone_name}` : ""}` : "Para llevar"}{o.scheduled_for ? ` · Para las ${time(o.scheduled_for)}` : ""}{query ? ` · ${businessDate(o.business_date)}` : ""}</T>
            </View>
            <Stack gap={4} style={{ alignItems: "flex-end" }}>
              <T v="strong" tabular>{money(o.total)}</T>
              <Row gap={4}><Badge tone={statusTone[o.status]} label={statusLabel[o.status]} />{o.status !== "cancelled" ? <Badge tone={paymentTone[o.payment_status]} label={paymentLabel[o.payment_status]} /> : null}</Row>
            </Stack>
          </RowButton>
        ))}
      </Stack>
      {list.hasMore ? <Button variant="secondary" label={`Ver más (${list.items.length} de ${list.total})`} onPress={list.loadMore} loading={list.loadingMore} /> : null}
      {route.id ? <OrderDetail id={Number(route.id)} onClose={() => go("pedidos")} onChanged={list.reload} /> : null}
    </Screen>
  );
}

function ItemView({ item, depth = 0 }: { item: OrderItem; depth?: number }) {
  const flavors = item.flavors.length === 2 ? `Mitad ${item.flavors[0].name} / mitad ${item.flavors[1].name}` : item.flavors.map((f) => f.name).join(", ");
  const extras = item.extras.map((e) => (e.kind === "add" ? `+ ${e.name}` : e.name)).join(", ");
  return (
    <View style={{ paddingLeft: depth * space.lg, gap: 2 }}>
      <Row>
        <T v={depth ? "body" : "strong"} style={{ flex: 1 }}>{item.quantity > 1 ? `${item.quantity} × ` : ""}{item.name}</T>
        {!depth ? <T tabular>{money(item.line_total)}</T> : null}
      </Row>
      {flavors || extras || item.notes ? <T v="caption">{[flavors, extras, item.notes].filter(Boolean).join(" · ")}</T> : null}
      {item.parts?.map((p) => <ItemView key={p.id} item={p} depth={depth + 1} />)}
    </View>
  );
}

export function OrderDetail({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged?: () => void }) {
  const { can } = useSession();
  const { toast, confirm, askApproval } = useFeedback();
  const res = useResource<Order>((signal) => get(`/orders/${id}`, undefined, signal), [id]);
  const [pay, setPay] = useState<"pay" | "complete" | null>(null);
  const [busy, setBusy] = useState("");
  const [drivers, setDrivers] = useState<{ id: number; name: string }[] | null>(null);
  const order = res.data;

  const changed = (o: Order, message?: string) => { res.setData(() => o); onChanged?.(); if (message) toast("success", message); };
  const act = async (label: string, run: () => Promise<Order>, message: string) => {
    setBusy(label);
    try { changed(await run(), message); } catch (e) { toast("danger", "No se pudo completar", errorMessage(e)); void res.reload(); } finally { setBusy(""); }
  };
  const cancel = async () => {
    if (!order) return;
    const willReturn = order.status === "confirmed";
    const r = await confirm({ title: `Cancelar pedido #${order.daily_number}`, confirmLabel: "Cancelar pedido", cancelLabel: "No cancelar",
      body: `${willReturn ? "Los insumos regresan al inventario." : "Cocina ya lo empezó: los insumos no regresan."}${toCents(order.paid_total) > 0 ? ` Se anulan los pagos (${money(order.paid_total)}): devuelve el dinero al cliente.` : ""}`,
      reason: { label: "¿Por qué se cancela?", placeholder: "Ej. el cliente ya no lo quiso" } });
    if (!r.ok) return;
    setBusy("cancel");
    try {
      const result = await withApproval(askApproval, (approval) => post<Order>(`/orders/${order.id}/cancel`, { reason: r.reason, approval }));
      if (result) changed(result, `Pedido #${order.daily_number} cancelado`);
    } catch (e) { toast("danger", "No se pudo cancelar", errorMessage(e)); } finally { setBusy(""); }
  };
  const print = async (kind: "customer" | "kitchen") => {
    setBusy(kind);
    try { await printOrder(id, kind); } catch (e) { toast("danger", "No se pudo imprimir", errorMessage(e)); } finally { setBusy(""); }
  };
  const loadDrivers = async () => {
    try { setDrivers((await get<{ drivers: { id: number; name: string }[] }>("/delivery/orders")).drivers); }
    catch (e) { toast("danger", "No se pudo cargar la lista de repartidores", errorMessage(e)); }
  };

  const pending = order ? toCents(order.pending_amount) : 0;
  const active = order && !["completed", "cancelled"].includes(order.status);
  return (
    <Sheet visible wide title={order ? `Pedido #${order.daily_number}` : "Pedido"} subtitle={order ? `${businessDate(order.business_date)} · ${time(order.confirmed_at)} · ${channelLabel[order.channel]}${order.user ? ` · ${order.user.name}` : ""}` : undefined} onClose={onClose}
      footer={order ? (
        <Row wrap gap={space.sm}>
          {order.can.pay && pending > 0 ? <Button variant="success" label={`Cobrar ${money(pending)}`} onPress={() => setPay("pay")} /> : null}
          {order.type === "pickup" && order.status === "ready" && can("pos.sell") ? <Button label="Entregar al cliente" loading={busy === "complete"}
            onPress={() => (pending > 0 ? setPay("complete") : void act("complete", () => post(`/orders/${order.id}/status`, { status: "completed" }), "Pedido entregado"))} /> : null}
          <Button variant="secondary" label="Imprimir ticket" loading={busy === "customer"} onPress={() => print("customer")} />
          <Button variant="secondary" label="Imprimir comanda" loading={busy === "kitchen"} onPress={() => print("kitchen")} />
          {order.can.cancel && can("pos.sell", "orders.cancel") ? <Button variant="danger" label="Cancelar pedido" loading={busy === "cancel"} onPress={cancel} /> : null}
        </Row>
      ) : undefined}>
      {res.error && !order ? <ErrorState where="el pedido" message={res.error} onRetry={res.reload} /> : null}
      {!order && !res.error ? <Loading /> : null}
      {order ? (
        <>
          <Row wrap gap={space.sm}>
            <Badge tone={statusTone[order.status]} label={statusLabel[order.status as OrderStatus]} />
            {order.status !== "cancelled" ? <Badge tone={paymentTone[order.payment_status]} label={paymentLabel[order.payment_status]} /> : null}
            <Badge label={order.type === "delivery" ? "A domicilio" : "Para llevar"} />
            {order.scheduled_for ? <Badge tone="info" label={`Para ${dateTime(order.scheduled_for)}`} /> : null}
          </Row>
          {order.status === "cancelled" ? <Notice tone="danger" title="Pedido cancelado">{order.cancel_reason ?? ""}</Notice> : null}
          {order.contact_name || order.contact_phone ? <T>{[order.contact_name, order.contact_phone].filter(Boolean).join(" · ")}</T> : null}
          {order.delivery ? (
            <Card><Stack gap={space.xs}>
              <T v="strong">{order.delivery.address}</T>
              {order.delivery.references ? <T v="caption">{order.delivery.references}</T> : null}
              <T v="caption">{[order.delivery.zone_name, order.delivery.driver ? `Repartidor: ${order.delivery.driver.name}` : "Sin repartidor asignado", order.delivery.collect_on_delivery ? "Cobra al entregar" : null].filter(Boolean).join(" · ")}</T>
              {active && can("delivery.assign") ? (
                drivers ? <Picker label="Repartidor" allowClear value={order.delivery.driver_id} items={drivers.map((d) => ({ value: d.id, label: d.name }))}
                  onChange={(driverId) => void act("driver", () => put(`/orders/${order.id}/driver`, { driver_id: driverId }), driverId ? "Repartidor asignado" : "Repartidor quitado")} />
                  : <Button size="sm" variant="secondary" label="Asignar repartidor" onPress={loadDrivers} />
              ) : null}
            </Stack></Card>
          ) : null}
          <Card><Stack gap={space.sm}>{order.items.map((i) => <ItemView key={i.id} item={i} />)}</Stack></Card>
          {order.notes ? <Notice tone="info" title="Nota del pedido">{order.notes}</Notice> : null}
          <Card><Stack gap={space.xs}>
            <Line label="Productos" value={money(order.subtotal)} />
            {toCents(order.discount) ? <Line label={`Descuento${order.discount_reason ? ` (${order.discount_reason})` : ""}`} value={`−${money(order.discount)}`} tone="success" /> : null}
            {toCents(order.points_discount) ? <Line label="Puntos" value={`−${money(order.points_discount)}`} tone="success" /> : null}
            {toCents(order.delivery_fee) ? <Line label="Envío" value={money(order.delivery_fee)} /> : null}
            <Divider />
            <Line label="Total" value={money(order.total)} strong />
            {order.payments?.map((p) => (
              <Line key={p.id} label={`${p.method === "cash" ? "Efectivo" : p.method === "transfer" ? `Transferencia${p.reference ? ` (${p.reference})` : ""}` : "Cortesía"} · ${time(p.created_at)}${p.voided_at ? " · anulado" : ""}`}
                value={`${money(p.amount)}${toCents(p.change_amount) ? ` (cambio ${money(p.change_amount)})` : ""}`} />
            ))}
            {pending > 0 ? <Line label="Pendiente" value={money(pending)} tone="warning" strong /> : null}
          </Stack></Card>
          {order.history?.length ? (
            <Stack gap={4}>
              <T v="label">Historial</T>
              {order.history.map((h) => <T key={h.id} v="caption">{time(h.created_at)} · {statusLabel[h.to_status as OrderStatus] ?? h.to_status}{h.user ? ` · ${h.user.name}` : ""}{h.note ? ` · ${h.note}` : ""}</T>)}
            </Stack>
          ) : null}
        </>
      ) : null}
      <PaySheet order={pay ? order : null} action={pay ?? "pay"} onClose={() => setPay(null)} onDone={(o) => { setPay(null); changed(o, pay === "complete" ? "Pedido cobrado y entregado" : "Cobro registrado"); }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface, flexWrap: "wrap" },
  num: { minWidth: 56 },
});
