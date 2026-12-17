import { Pressable, StyleSheet, View } from "react-native";
import { get } from "../api/client";
import { businessDate, time } from "../lib/dates";
import { money, toCents } from "../lib/money";
import { useRouter } from "../session/router";
import { Button, c, Card, ErrorState, Icon, Loading, Notice, radius, Row, Screen, Section, space, Stack, T, useResource } from "../ui";
import { brand, brandGradient, webOnly } from "../ui/theme";
import type { ScreenProps } from "./modules";

type Dash = {
  date: string; sales: string; orders: number; active_orders: number; unpaid_orders: number; cancelled_orders: number;
  cash: { open: boolean; expected_cash?: string; opened_at?: string };
  alerts: Record<string, number>; last_7_days: { date: string; total: string }[];
};

/** Cómo va el día, con lo que necesita atención primero. */
export function DashboardScreen(_: ScreenProps) {
  const { go } = useRouter();
  const res = useResource<Dash>((s) => get("/dashboard", undefined, s), []);
  const d = res.data;
  const max = Math.max(1, ...(d?.last_7_days.map((x) => toCents(x.total)) ?? [1]));
  const low = (d?.alerts.low ?? 0) + (d?.alerts.out ?? 0);
  const expiring = (d?.alerts.expiring ?? 0) + (d?.alerts.expired ?? 0);
  return (
    <Screen title="Inicio" subtitle={d ? businessDate(d.date) : undefined} onRefresh={res.reload} refreshing={res.loading}>
      {res.error ? <ErrorState where="el resumen del día" message={res.error} onRetry={res.reload} /> : !d ? <Loading /> : (
        <>
          {/* Lo más importante del día, con los colores del logo. */}
          <View style={styles.hero} accessibilityLabel={`Vendido hoy: ${money(d.sales)}, ${d.orders} pedidos`}>
            <Row gap={space.sm}>
              <View style={styles.heroIcon}><Icon name="flame" size={18} color={brand.deepRed} /></View>
              <T v="label" color="rgba(255,255,255,0.9)">Vendido hoy</T>
            </Row>
            <T style={styles.heroValue} tabular numberOfLines={1} adjustsFontSizeToFit>{money(d.sales)}</T>
            <T v="label" color="rgba(255,255,255,0.9)">{d.orders === 1 ? "1 pedido" : `${d.orders} pedidos`}</T>
          </View>
          <Row wrap gap={space.md}>
            <Kpi label="En curso" value={String(d.active_orders)} onPress={() => go("pedidos")} />
            <Kpi label="Sin cobrar" value={String(d.unpaid_orders)} tone={d.unpaid_orders ? "warning" : undefined} onPress={() => go("pedidos")} />
          </Row>
          <Stack gap={space.sm}>
            {!d.cash.open ? <Notice tone="warning" title="La caja está cerrada" action={<Button size="sm" label="Ir a Caja" onPress={() => go("caja")} />}>Ábrela para cobrar en efectivo.</Notice>
              : <Notice tone="success" title={`Caja abierta desde las ${time(d.cash.opened_at)}`}>{`Debe haber ${money(d.cash.expected_cash)} en efectivo.`}</Notice>}
            {low ? <Notice tone="warning" title={low === 1 ? "1 insumo por acabarse o agotado" : `${low} insumos por acabarse o agotados`} action={<Button size="sm" label="Ver qué comprar" onPress={() => go("compras")} />} /> : null}
            {expiring ? <Notice tone="danger" title={`${expiring} lotes por caducar o caducados`} action={<Button size="sm" variant="secondary" label="Ver inventario" onPress={() => go("inventario")} />} /> : null}
            {d.cancelled_orders ? <Notice tone="info" title={d.cancelled_orders === 1 ? "1 pedido cancelado hoy" : `${d.cancelled_orders} pedidos cancelados hoy`} /> : null}
          </Stack>
          <Section title="Últimos 7 días">
            <Card>
              <View style={styles.chart} accessibilityLabel={`Ventas de los últimos 7 días: ${d.last_7_days.map((x) => `${businessDate(x.date)} ${money(x.total)}`).join(", ")}`}>
                {d.last_7_days.map((x) => (
                  <View key={x.date} style={styles.barCol}>
                    <T v="caption" tabular>{toCents(x.total) ? money(x.total).replace(/\.00$/, "") : ""}</T>
                    <View style={[styles.bar, { height: Math.max(4, (toCents(x.total) / max) * 140) }]} />
                    <T v="caption">{businessDate(x.date).split(" ")[0]}</T>
                  </View>
                ))}
              </View>
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}

function Kpi({ label, value, tone, onPress }: { label: string; value: string; tone?: "warning"; onPress?: () => void }) {
  const body = <Card tone={tone} style={{ flexGrow: 1 }}><T v="caption">{label}</T><T v="big" tabular numberOfLines={1} adjustsFontSizeToFit>{value}</T>{onPress ? <Row gap={2}><T v="label" color={c.primaryInk}>Ver</T><Icon name="chevron-forward" size={16} color={c.primaryInk} /></Row> : null}</Card>;
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Ver`} onPress={onPress} style={{ flexGrow: 1, flexBasis: 160 }}>{body}</Pressable>
    : <View style={{ flexGrow: 1, flexBasis: 160 }}>{body}</View>;
}

const styles = StyleSheet.create({
  chart: { flexDirection: "row", alignItems: "flex-end", gap: space.sm, height: 190 },
  barCol: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 4 },
  bar: { width: "70%", maxWidth: 48, backgroundColor: c.primary, borderTopLeftRadius: 6, borderTopRightRadius: 6, ...webOnly({ backgroundImage: `linear-gradient(180deg, ${brand.flame} 0%, ${brand.red} 45%, ${brand.deepRed} 100%)` } as object) },
  hero: { gap: 4, padding: space.lg + 4, borderRadius: radius.xl, backgroundColor: brand.red, overflow: "hidden", ...webOnly({ backgroundImage: `radial-gradient(circle at 100% 0%, ${brand.flame}55 0%, transparent 45%), ${brandGradient}`, boxShadow: "0 10px 30px rgba(216,30,44,0.30)" } as object) },
  heroIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: brand.gold },
  heroValue: { fontSize: 44, lineHeight: 50, fontWeight: "800", letterSpacing: -1, color: "#FFFFFF" },
});
