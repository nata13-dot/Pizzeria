import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { errorMessage, get, post } from "../api/client";
import type { KitchenItem, KitchenOrder } from "../api/types";
import { ago, minutesSince, time } from "../lib/dates";
import { playSound, useKeepAwake } from "../lib/sound";
import { load } from "../lib/storage";
import { printOrder } from "../print/tickets";
import { onAppEvent } from "../session/events";
import { useSession } from "../session/Session";
import { Badge, Button, c, Empty, Notice, radius, Row, space, Stack, T, useFeedback } from "../ui";
import { kbd } from "../ui/theme";
import type { ScreenProps } from "./modules";

const POLL_MS = 7000;

function Item({ item, depth = 0 }: { item: KitchenItem; depth?: number }) {
  const flavors = item.flavors.length === 2 ? `½ ${item.flavors[0].name} / ½ ${item.flavors[1].name}` : item.flavors.map((f) => f.name).join(", ");
  const adds = item.extras.filter((e) => e.kind === "add").map((e) => `+ ${e.name}`);
  const removes = item.extras.filter((e) => e.kind !== "add").map((e) => e.name);
  return (
    <View style={{ paddingLeft: depth * space.md, gap: 2 }}>
      <T v={depth ? "strong" : "sub"}>{item.quantity > 1 ? `${item.quantity} × ` : ""}{item.name}</T>
      {flavors ? <T v="strong" color={c.text}>{flavors}</T> : null}
      {adds.length ? <T color={c.success}>{adds.join(", ")}</T> : null}
      {removes.length ? <T color={c.warning} style={{ fontWeight: "800" }}>{removes.join(", ")}</T> : null}
      {item.notes ? <T color={c.info}>Nota: {item.notes}</T> : null}
      {item.parts?.map((p) => <Item key={p.id} item={p} depth={depth + 1} />)}
    </View>
  );
}

/** Tablero de cocina: lo nuevo suena, lo viejo se marca. Botones grandes para usar con las manos ocupadas. */
export function KitchenScreen(_: ScreenProps) {
  const { profile } = useSession();
  const { toast } = useFeedback();
  const { width } = useWindowDimensions();
  const [orders, setOrders] = useState<KitchenOrder[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const known = useRef<Set<number> | null>(null);
  const pager = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);
  const [boardHeight, setBoardHeight] = useState(0);
  const soundsOn = profile?.user.preferences.sounds !== false;
  useKeepAwake(true);

  const refresh = async () => {
    try {
      const r = await get<{ data: KitchenOrder[] }>("/kitchen/orders");
      const ids = new Set(r.data.filter((o) => o.status === "confirmed").map((o) => o.id));
      if (known.current && [...ids].some((id) => !known.current!.has(id)) && soundsOn) playSound(load("pz2.sound", "default"));
      known.current = new Set([...(known.current ?? []), ...ids]);
      setOrders(r.data); setError(""); setNow(Date.now());
    } catch (e) { setError(errorMessage(e)); }
  };
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    const off = onAppEvent((d) => { if (d.type === "push") void refresh(); });
    return () => { clearInterval(timer); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = async (o: KitchenOrder, status: "preparing" | "ready") => {
    setBusy(o.id);
    try {
      await post(`/orders/${o.id}/status`, { status });
      setOrders((cur) => cur?.map((x) => (x.id === o.id ? { ...x, status } : x)) ?? null);
      void refresh();
    } catch (e) { toast("danger", `No se pudo actualizar el pedido #${o.daily_number}`, errorMessage(e)); void refresh(); }
    finally { setBusy(null); }
  };

  const columns = [
    { key: "confirmed", title: "Por hacer", list: orders?.filter((o) => o.status === "confirmed") ?? [] },
    { key: "preparing", title: "Preparando", list: orders?.filter((o) => o.status === "preparing") ?? [] },
    { key: "ready", title: "Listos", list: orders?.filter((o) => o.status === "ready") ?? [] },
  ];
  const wide = width >= 1000;
  const pageWidth = width - space.lg * 2 - 24; // se asoma la siguiente columna para indicar que se puede deslizar
  const goTo = (i: number) => { setPage(i); pager.current?.scrollTo({ x: i * (pageWidth + space.md), animated: true }); };
  const onPage = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (pageWidth + space.md));
    if (i !== page && i >= 0 && i < 3) setPage(i);
  };

  const card = (o: KitchenOrder) => {
    const mins = minutesSince(o.confirmed_at, now);
    const late = o.status !== "ready" && mins >= 25;
    return (
      <View key={o.id} style={[styles.ticket, late && styles.late, o.status === "ready" && styles.ready]}>
        <Row>
          <T style={styles.num}>#{o.daily_number}</T>
          <View style={{ flex: 1 }} />
          <Stack gap={4} style={{ alignItems: "flex-end" }}>
            <Badge tone={o.type === "delivery" ? "primary" : "neutral"} label={o.type === "delivery" ? "A domicilio" : "Para llevar"} />
            <T v="caption" color={late ? c.danger : c.textMuted}>{o.status === "ready" ? `Listo ${time(o.ready_at)}` : cap(ago(o.confirmed_at, now))}</T>
          </Stack>
        </Row>
        {o.scheduled_for ? <Badge tone="info" label={`Para las ${time(o.scheduled_for)}`} /> : null}
        {o.contact_name ? <T v="caption">{o.contact_name}</T> : null}
        <View style={styles.items}>{o.items.map((i) => <Item key={i.id} item={i} />)}</View>
        {o.notes ? <Notice tone="info" title="Nota">{o.notes}</Notice> : null}
        {o.status === "confirmed" ? <Button size="lg" label="Empezar" loading={busy === o.id} onPress={() => move(o, "preparing")} /> : null}
        {o.status !== "ready" ? <Button size="lg" variant="success" label="Listo" loading={busy === o.id} onPress={() => move(o, "ready")} /> : null}
        <Button size="sm" variant="ghost" label="Imprimir comanda" onPress={() => printOrder(o.id, "kitchen").catch((e) => toast("danger", "No se pudo imprimir", errorMessage(e)))} />
      </View>
    );
  };

  return (
    <View style={styles.fill}>
      <View style={styles.head}>
        <T v="title">Cocina</T>
        <T v="caption">Se actualiza solo cada {POLL_MS / 1000} segundos{soundsOn ? " · suena con cada pedido nuevo" : ""}</T>
      </View>
      {error ? <View style={{ paddingHorizontal: space.lg }}><Notice tone="warning" title="Sin conexión con el servidor" action={<Button size="sm" variant="secondary" label="Intentar de nuevo" onPress={refresh} />}>{`${error} Se muestran los últimos pedidos recibidos.`}</Notice></View> : null}
      {wide && orders && orders.length === 0 ? <View style={{ padding: space.lg }}><Empty title="No hay pedidos por preparar">Los pedidos nuevos aparecen aquí y suenan.</Empty></View> : null}
      {wide ? (
        <ScrollView horizontal style={styles.fill} contentContainerStyle={styles.board}>
          {columns.map((col) => (
            <View key={col.key} style={[styles.column, { width: Math.max(320, (width - 320) / 3) }]}>
              <T v="heading">{col.title} ({col.list.length})</T>
              <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.xl }}>{col.list.map(card)}</ScrollView>
            </View>
          ))}
        </ScrollView>
      ) : (
        // En el teléfono cada columna es una página: se desliza a los lados (o se toca la pestaña) en vez de bajar por las tres.
        <>
          <View style={styles.tabs} accessibilityRole="tablist">
            {columns.map((col, i) => (
              <Pressable key={col.key} accessibilityRole="tab" accessibilityState={{ selected: page === i }} onPress={() => goTo(i)}
                style={({ pressed, focused }: { pressed: boolean; focused?: boolean }) => [styles.tab, pressed && { opacity: 0.8 }, page === i && styles.tabOn, focused && kbd() && { borderColor: c.focus }]}>
                <View style={[styles.count, col.list.length > 0 && col.key === "confirmed" && { backgroundColor: c.primary }]}><T v="caption" color={c.text} style={{ fontWeight: "700" }}>{col.list.length}</T></View>
                <T v="label" center numberOfLines={1} color={page === i ? c.text : c.textMuted}>{col.title}</T>
              </Pressable>
            ))}
          </View>
          <ScrollView ref={pager} horizontal style={styles.fill} onLayout={(e) => setBoardHeight(e.nativeEvent.layout.height)}
            snapToInterval={pageWidth + space.md} decelerationRate="fast" disableIntervalMomentum showsHorizontalScrollIndicator={false}
            onScroll={onPage} scrollEventThrottle={32} contentContainerStyle={{ gap: space.md, paddingHorizontal: space.lg }}>
            {columns.map((col) => (
              <ScrollView key={col.key} style={{ width: pageWidth, height: boardHeight || undefined }} contentContainerStyle={{ gap: space.md, paddingTop: space.sm, paddingBottom: 96 }}>
                {col.list.length ? col.list.map(card) : <Empty title={`Nada en «${col.title}»`}>{col.key === "confirmed" ? "Los pedidos nuevos aparecen aquí y suenan." : "Desliza para ver las otras columnas."}</Empty>}
              </ScrollView>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  head: { padding: space.lg, paddingBottom: space.sm, gap: 2 },
  board: { gap: space.md, padding: space.lg, paddingTop: space.sm },
  tabs: { flexDirection: "row", gap: 4, marginHorizontal: space.lg, marginBottom: space.sm, padding: 3, borderRadius: radius.md, backgroundColor: c.surface },
  tab: { flex: 1, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4, paddingVertical: 4, borderRadius: radius.sm, borderWidth: 2, borderColor: "transparent" },
  tabOn: { backgroundColor: c.segment },
  count: { minWidth: 24, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: c.muted },
  column: { gap: space.md, minHeight: 0 },
  ticket: { gap: space.sm, padding: space.md + 2, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 2, borderColor: "transparent" },
  late: { borderColor: c.danger, backgroundColor: c.dangerSoft },
  ready: { borderColor: c.success, opacity: 0.85 },
  num: { fontSize: 40, lineHeight: 46, fontWeight: "900", color: c.text },
  items: { gap: space.sm, paddingVertical: space.sm, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.border },
});

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
