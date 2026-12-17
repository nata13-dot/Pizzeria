import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { get } from "../api/client";
import { addDays, businessDate, dateTime, todayLocal } from "../lib/dates";
import { money, toCents } from "../lib/money";
import { useRouter } from "../session/router";
import { Button, c, Card, Choice, Divider, Empty, ErrorState, Field, Line, Loading, Rail, Row, Screen, Section, space, Stack, T, useCompact, usePaged, useResource } from "../ui";
import type { ScreenProps } from "./modules";
import { channelLabel } from "./orders/labels";

type Sales = {
  from: string; to: string; orders: number; sales: string; average_ticket: string; discounts: string; delivery_fees: string; estimated_cost: string; estimated_profit: string;
  courtesy: { count: number; value: string }; cancelled: { count: number; value: string };
  by_day: { date: string; orders: number; total: string }[]; by_hour: { hour: number; orders: number; total: string }[];
  by_type: { type: "pickup" | "delivery"; orders: number; total: string }[]; by_channel: { channel: keyof typeof channelLabel; orders: number; total: string }[];
  by_payment_method: { method: "cash" | "transfer" | "courtesy"; count: number; total: string }[]; top_products: { name: string; quantity: number; total: string }[];
};
type Audit = { id: number; action: string; entity_type: string | null; entity_id: number | null; user_name: string | null; created_at: string; new_values?: unknown };

const auditNames: Record<string, string> = {
  "order.created": "Registró un pedido", "order.cancelled": "Canceló un pedido", "size.price_changed": "Cambió un precio", "settings.updated": "Cambió los ajustes",
  "inventory.adjusted": "Ajustó inventario", "user.created": "Creó un usuario", "user.updated": "Modificó un usuario", "user.password_reset": "Dio una contraseña temporal",
  "role.created": "Creó un puesto", "role.updated": "Modificó un puesto", "cash.opened": "Abrió caja", "cash.closed": "Cerró caja", "purchase.created": "Registró una compra", "purchase.cancelled": "Canceló una compra",
  "recipe.base_updated": "Cambió una receta", "recipe.flavor_updated": "Cambió una receta", "recipe.extra_updated": "Cambió una receta", "recipe.copied": "Copió una receta", "loyalty.adjusted": "Ajustó puntos",
};

export function ReportsScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const tab = (route.query.tab as "sales" | "audit") || "sales";
  return (
    <Screen title="Reportes" subtitle="Cuánto se vendió, qué se vendió y quién hizo cambios">
      <Choice value={tab} onChange={(t) => go(`reportes?tab=${t}`, { replace: true })} options={[{ value: "sales", label: "Ventas" }, { value: "audit", label: "Cambios importantes" }]} />
      {tab === "sales" ? <SalesTab /> : <AuditTab />}
    </Screen>
  );
}

function SalesTab() {
  const today = todayLocal();
  const compact = useCompact();
  const [range, setRange] = useState<{ from: string; to: string }>({ from: today, to: today });
  const [custom, setCustom] = useState({ from: today, to: today });
  const preset = (days: number) => setRange({ from: addDays(today, -days + 1), to: today });
  const res = useResource<Sales>((s) => get("/reports/sales", range, s), [range.from, range.to]);
  const r = res.data;
  const maxProduct = Math.max(1, ...(r?.top_products.map((p) => toCents(p.total)) ?? [1]));
  return (
    <Stack>
      <Card><Stack>
        <Rail>
          <Button size="sm" variant={range.from === today && range.to === today ? "primary" : "secondary"} label="Hoy" onPress={() => preset(1)} />
          <Button size="sm" variant="secondary" label="Ayer" onPress={() => setRange({ from: addDays(today, -1), to: addDays(today, -1) })} />
          <Button size="sm" variant="secondary" label="7 días" onPress={() => preset(7)} />
          <Button size="sm" variant="secondary" label="30 días" onPress={() => preset(30)} />
        </Rail>
        {/* Desde y Hasta lado a lado también en el teléfono, en vez de uno debajo del otro. */}
        <Row gap={space.sm} style={{ alignItems: "flex-end" }}>
          <View style={{ flex: 1, minWidth: 0 }}><Field label="Desde" placeholder="AAAA-MM-DD" value={custom.from} maxLength={10} onChangeText={(from) => setCustom({ ...custom, from })} compact /></View>
          <View style={{ flex: 1, minWidth: 0 }}><Field label="Hasta" placeholder="AAAA-MM-DD" value={custom.to} maxLength={10} onChangeText={(to) => setCustom({ ...custom, to })} compact /></View>
          {compact ? null : <Button variant="secondary" icon="search" label="Ver periodo" onPress={() => setRange(custom)} />}
        </Row>
        {compact ? <Button variant="secondary" icon="search" label="Ver periodo" onPress={() => setRange(custom)} /> : null}
      </Stack></Card>
      {res.error ? <ErrorState where="el reporte" message={res.error} onRetry={res.reload} /> : !r ? <Loading /> : (
        <>
          <T v="caption">{r.from === r.to ? businessDate(r.from) : `Del ${businessDate(r.from)} al ${businessDate(r.to)}`}</T>
          {!r.orders ? <Empty title="Sin ventas en este periodo" /> : null}
          <Rail gap={space.md} bleed={space.lg}>
            <Kpi label="Ventas" value={money(r.sales)} />
            <Kpi label="Pedidos" value={String(r.orders)} />
            <Kpi label="Ticket promedio" value={money(r.average_ticket)} />
            <Kpi label="Utilidad estimada" value={money(r.estimated_profit)} />
          </Rail>
          <Card><Stack gap={space.xs}>
            <Line label="Ventas (incluye envíos)" value={money(r.sales)} />
            <Line label="Envíos cobrados" value={money(r.delivery_fees)} />
            <Line label="Costo estimado de insumos" value={`−${money(r.estimated_cost)}`} />
            <Divider />
            <Line label="Utilidad estimada" value={money(r.estimated_profit)} strong />
            <T v="caption">La utilidad no incluye renta, sueldos ni otros gastos. El costo sale de las recetas y del precio de compra.</T>
            <Line label="Descuentos dados" value={money(r.discounts)} />
            <Line label={`Cortesías (${r.courtesy.count})`} value={money(r.courtesy.value)} />
            <Line label={`Cancelados (${r.cancelled.count})`} value={money(r.cancelled.value)} />
          </Stack></Card>
          <Section title="Formas de pago">
            <Card><Stack gap={space.xs}>{r.by_payment_method.map((p) => <Line key={p.method} label={`${p.method === "cash" ? "Efectivo" : p.method === "transfer" ? "Transferencia" : "Cortesía"} (${p.count})`} value={money(p.total)} />)}</Stack></Card>
          </Section>
          <Section title="Lo más vendido">
            <Card><Stack gap={space.sm}>{r.top_products.map((p) => (
              <View key={p.name} style={{ gap: 4 }}>
                <Row><T style={{ flex: 1 }}>{p.name} · {p.quantity}</T><T tabular>{money(p.total)}</T></Row>
                <View style={[styles.bar, { width: `${(toCents(p.total) / maxProduct) * 100}%` }]} />
              </View>
            ))}{!r.top_products.length ? <T color={c.textMuted}>Sin datos.</T> : null}</Stack></Card>
          </Section>
          <Row wrap gap={space.md}>
            <View style={{ flex: 1, minWidth: 260 }}><Section title="Por tipo"><Card><Stack gap={space.xs}>{r.by_type.map((t) => <Line key={t.type} label={`${t.type === "delivery" ? "A domicilio" : "Para llevar"} (${t.orders})`} value={money(t.total)} />)}</Stack></Card></Section></View>
            <View style={{ flex: 1, minWidth: 260 }}><Section title="Por canal"><Card><Stack gap={space.xs}>{r.by_channel.map((t) => <Line key={t.channel} label={`${channelLabel[t.channel]} (${t.orders})`} value={money(t.total)} />)}</Stack></Card></Section></View>
          </Row>
          {r.by_hour.length ? (
            <Section title="Horas con más venta">
              <Card><Stack gap={space.xs}>{[...r.by_hour].sort((a, b) => toCents(b.total) - toCents(a.total)).slice(0, 6).map((h) => <Line key={h.hour} label={`${h.hour}:00 – ${h.hour + 1}:00 (${h.orders} pedidos)`} value={money(h.total)} />)}</Stack></Card>
            </Section>
          ) : null}
          {r.by_day.length > 1 ? (
            <Section title="Por día">
              <Card><Stack gap={space.xs}>{r.by_day.map((d) => <Line key={d.date} label={`${businessDate(d.date)} (${d.orders})`} value={money(d.total)} />)}</Stack></Card>
            </Section>
          ) : null}
        </>
      )}
    </Stack>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return <Card style={{ flexGrow: 1, flexBasis: 160 }}><T v="caption">{label}</T><T v="heading" tabular>{value}</T></Card>;
}

function AuditTab() {
  const list = usePaged<Audit>("/audit", {}, 50);
  return (
    <Stack>
      <T color={c.textMuted}>Precios, cancelaciones, ajustes de inventario, usuarios y cierres de caja.</T>
      {list.error ? <ErrorState where="el historial de cambios" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {list.items.map((a) => (
        <Row key={a.id} wrap>
          <T style={{ flex: 1, minWidth: 200 }}><T v="strong">{a.user_name ?? "Sistema"}</T> · {auditNames[a.action] ?? a.action}{a.entity_id ? ` (#${a.entity_id})` : ""}</T>
          <T v="caption">{dateTime(a.created_at)}</T>
        </Row>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más" onPress={list.loadMore} loading={list.loadingMore} /> : null}
    </Stack>
  );
}

const styles = StyleSheet.create({ bar: { height: 8, borderRadius: 4, backgroundColor: c.primary } });
