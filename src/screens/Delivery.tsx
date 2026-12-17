import { useEffect, useState } from "react";
import { Linking, View } from "react-native";
import { errorMessage, get, post, put } from "../api/client";
import type { DeliveryOrder } from "../api/types";
import { ago, minutesSince, time } from "../lib/dates";
import { money, toCents } from "../lib/money";
import { onAppEvent } from "../session/events";
import { useSession } from "../session/Session";
import { Badge, Button, c, Card, Empty, ErrorState, Loading, Notice, Picker, Row, Screen, space, Stack, T, useFeedback } from "../ui";
import type { ScreenProps } from "./modules";
import { statusLabel, statusTone } from "./orders/labels";
import { PaySheet } from "./orders/PaySheet";

type Data = { data: DeliveryOrder[]; drivers: { id: number; name: string }[] };

/** Reparto: qué sale, a dónde y cuánto cobrar. */
export function DeliveryScreen(_: ScreenProps) {
  const { can, profile } = useSession();
  const { toast } = useFeedback();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [collect, setCollect] = useState<DeliveryOrder | null>(null);

  const refresh = async () => {
    try { setData(await get<Data>("/delivery/orders")); setError(""); } catch (e) { setError(errorMessage(e)); }
  };
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 10000);
    const off = onAppEvent((d) => { if (d.type === "push") void refresh(); });
    return () => { clearInterval(timer); off(); };
  }, []);

  const run = async (o: DeliveryOrder, call: () => Promise<unknown>, message: string) => {
    setBusy(o.id);
    try { await call(); toast("success", message); await refresh(); }
    catch (e) { toast("danger", `No se pudo actualizar el pedido #${o.daily_number}`, errorMessage(e)); await refresh(); }
    finally { setBusy(null); }
  };
  const openMap = (o: DeliveryOrder) => void Linking.openURL(o.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(o.address)}`);

  const mine = (o: DeliveryOrder) => !o.driver || o.driver.id === profile?.user.id;
  const list = data?.data ?? [];
  return (
    <Screen title="Reparto" subtitle="Se actualiza solo cada 10 segundos" onRefresh={refresh}>
      {error ? <ErrorState where="los pedidos de reparto" message={error} onRetry={refresh} /> : null}
      {!data && !error ? <Loading /> : null}
      {data && !list.length ? <Empty title="No hay pedidos a domicilio pendientes">Cuando cocina termine uno, aparece aquí y te llega un aviso.</Empty> : null}
      {list.map((o) => {
        const due = toCents(o.amount_to_collect);
        return (
          <Card key={o.id} tone={o.status === "ready" ? "success" : undefined}><Stack gap={space.sm}>
            <Row wrap>
              <T v="title">#{o.daily_number}</T>
              <Badge tone={statusTone[o.status]} label={statusLabel[o.status]} />
              <View style={{ flex: 1 }} />
              {o.ready_at && o.status === "ready" ? <T v="caption">Listo {ago(o.ready_at)}</T> : null}
              {o.dispatched_at && o.status === "out_for_delivery" ? <T v="caption">Salió {time(o.dispatched_at)}</T> : null}
            </Row>
            <T v="sub">{o.address}</T>
            {o.references ? <T color={c.textMuted}>{o.references}</T> : null}
            <T>{[o.contact_name, o.contact_phone, o.zone].filter(Boolean).join(" · ")}</T>
            <T v="caption">{o.items.join(" · ")}</T>
            {o.notes ? <Notice tone="info" title="Nota">{o.notes}</Notice> : null}
            {due > 0 ? <Notice tone="warning" title={`Cobrar ${money(due)}`}>{o.cash_to_bring ? `Paga con ${money(o.cash_to_bring)}: lleva ${money(toCents(o.cash_to_bring) - due)} de cambio.` : "El cliente paga al recibir."}</Notice> : <Badge tone="success" label="Ya está pagado" />}
            {can("delivery.assign") && data ? (
              <Picker label="Repartidor" allowClear value={o.driver?.id ?? null} items={data.drivers.map((d) => ({ value: d.id, label: d.name }))}
                onChange={(driverId) => void run(o, () => put(`/orders/${o.id}/driver`, { driver_id: driverId }), driverId ? "Repartidor asignado" : "Repartidor quitado")} />
            ) : o.driver ? <T v="caption">Repartidor: {o.driver.name}</T> : null}
            <Row wrap gap={space.sm}>
              <Button variant="secondary" label="Ver en el mapa" onPress={() => openMap(o)} />
              {o.contact_phone ? <Button variant="secondary" label="Llamar" onPress={() => void Linking.openURL(`tel:${o.contact_phone}`)} /> : null}
              {o.status === "ready" && can("delivery.use") && mine(o) ? <Button size="lg" label="Salir a entregar" loading={busy === o.id} onPress={() => run(o, () => post(`/orders/${o.id}/status`, { status: "out_for_delivery" }), `Pedido #${o.daily_number} en camino`)} /> : null}
              {o.status === "out_for_delivery" && can("delivery.use") && mine(o) ? <Button size="lg" variant="success" label={due > 0 ? `Cobrar y entregar` : "Entregado"} loading={busy === o.id}
                onPress={() => (due > 0 ? setCollect(o) : void run(o, () => post(`/orders/${o.id}/status`, { status: "completed" }), `Pedido #${o.daily_number} entregado`))} /> : null}
            </Row>
          </Stack></Card>
        );
      })}
      <PaySheet order={collect ? { id: collect.id, daily_number: collect.daily_number, pending_amount: collect.amount_to_collect } : null} action="complete"
        onClose={() => setCollect(null)} onDone={() => { toast("success", `Pedido #${collect?.daily_number} cobrado y entregado`); setCollect(null); void refresh(); }} />
    </Screen>
  );
}
