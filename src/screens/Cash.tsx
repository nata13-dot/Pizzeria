import { useState } from "react";
import { View } from "react-native";
import { errorMessage, get, post, del } from "../api/client";
import type { CashMovement, CashSession } from "../api/types";
import { businessDate, dateTime, time } from "../lib/dates";
import { centsToDecimal, money, parseMoneyInput, toCents } from "../lib/money";
import { useSession } from "../session/Session";
import { Badge, Button, c, Card, Choice, Divider, Empty, ErrorState, Field, Line, Loading, Notice, Row, Screen, Section, Sheet, space, Stack, T, useFeedback, usePaged, useResource } from "../ui";
import type { ScreenProps } from "./modules";

/** Abrir caja con el efectivo inicial. Se usa aquí y desde el cobro del punto de venta. */
export function OpenCashSheet({ visible, onClose, onOpened }: { visible: boolean; onClose: () => void; onOpened: (s: CashSession) => void }) {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const cents = parseMoneyInput(amount || "0");
    if (cents === null) { setError("Escribe una cantidad válida, por ejemplo 500."); return; }
    setBusy(true);
    try {
      const r = await post<{ session: CashSession }>("/cash/open", { opening_amount: centsToDecimal(cents) });
      setAmount(""); setError(""); onOpened(r.session);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="Abrir caja" onClose={onClose} footer={<Button label="Abrir caja" onPress={submit} loading={busy} />}>
      <T color={c.textMuted}>Cuenta el efectivo con el que empieza la caja (el fondo para dar cambio).</T>
      <Field label="Efectivo inicial" required keyboard="decimal-pad" prefix="$" value={amount} placeholder="0.00" onChangeText={(v) => { setAmount(v); setError(""); }} onSubmitEditing={submit} error={error} autoFocus />
    </Sheet>
  );
}

const categoryNames: Record<CashMovement["category"], string> = { purchase: "Compra", expense: "Gasto", withdrawal: "Retiro", deposit: "Depósito", other: "Otro" };

function MovementSheet({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ direction: "out" as "in" | "out", category: "expense" as "expense" | "withdrawal" | "deposit" | "other", amount: "", description: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  const submit = async () => {
    const cents = parseMoneyInput(form.amount);
    const e: Record<string, string> = {};
    if (!cents) e.amount = "Escribe la cantidad.";
    if (form.description.trim().length < 3) e.description = "Escribe para qué fue (ej. \"gas\", \"cambio al banco\").";
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await post("/cash/movements", { ...form, amount: centsToDecimal(cents as number), description: form.description.trim() });
      toast("success", form.direction === "in" ? "Entrada registrada" : "Salida registrada");
      setForm({ ...form, amount: "", description: "" }); onSaved();
    } catch (err) { setErrors({ general: errorMessage(err) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="Entrada o salida de efectivo" onClose={onClose} footer={<Button label={form.direction === "in" ? "Registrar entrada" : "Registrar salida"} onPress={submit} loading={busy} />}>
      <Choice label="¿Entra o sale dinero?" value={form.direction} onChange={(direction) => setForm({ ...form, direction, category: direction === "in" ? "deposit" : "expense" })}
        options={[{ value: "out", label: "Sale dinero" }, { value: "in", label: "Entra dinero" }]} />
      <Choice label="Tipo" value={form.category} onChange={(category) => setForm({ ...form, category })} options={form.direction === "out"
        ? [{ value: "expense", label: "Gasto" }, { value: "withdrawal", label: "Retiro del dueño" }, { value: "other", label: "Otro" }]
        : [{ value: "deposit", label: "Se agrega cambio" }, { value: "other", label: "Otro" }]} />
      <Field label="Cantidad" required keyboard="decimal-pad" prefix="$" value={form.amount} onChangeText={(amount) => setForm({ ...form, amount })} error={errors.amount} />
      <Field label="¿Para qué fue?" required value={form.description} maxLength={255} onChangeText={(description) => setForm({ ...form, description })} error={errors.description} />
      <T v="caption">Las compras de insumos se registran en Compras y salen de la caja solas.</T>
      {errors.general ? <Notice tone="danger" title="No se pudo registrar">{errors.general}</Notice> : null}
    </Sheet>
  );
}

function CloseSheet({ session, visible, onClose, onClosed }: { session: CashSession; visible: boolean; onClose: () => void; onClosed: (s: CashSession) => void }) {
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { confirm } = useFeedback();
  const expected = toCents(session.summary?.expected_cash);
  const countedCents = parseMoneyInput(counted);
  const diff = countedCents === null ? null : countedCents - expected;
  const submit = async () => {
    if (countedCents === null) { setError("Cuenta el efectivo y escribe el total."); return; }
    if (diff !== 0 && !notes.trim()) {
      const r = await confirm({ title: diff! < 0 ? `Faltan ${money(-diff!)}` : `Sobran ${money(diff!)}`, body: "El efectivo contado no coincide con lo esperado. Puedes volver a contar o cerrar así.", confirmLabel: "Cerrar caja con diferencia", cancelLabel: "Volver a contar", reason: { label: "¿Qué pasó?", placeholder: "Ej. se dio cambio de más" } });
      if (!r.ok) return;
      setNotes(r.reason);
      return doClose(r.reason);
    }
    return doClose(notes);
  };
  const doClose = async (note: string) => {
    setBusy(true);
    try {
      const r = await post<{ session: CashSession }>(`/cash/${session.id}/close`, { counted_cash: centsToDecimal(countedCents as number), notes: note.trim() || null });
      onClosed(r.session);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible={visible} title="Cerrar caja" onClose={onClose} footer={<Button label="Cerrar caja" variant="danger" onPress={submit} loading={busy} />}>
      <T color={c.textMuted}>Cuenta todo el efectivo de la caja (billetes y monedas) y escribe el total.</T>
      <Field label="Efectivo contado" required keyboard="decimal-pad" prefix="$" value={counted} onChangeText={(v) => { setCounted(v); setError(""); }} error={error} autoFocus />
      {diff !== null ? (
        <Card tone={diff === 0 ? "success" : "warning"}><Stack gap={space.xs}>
          <Line label="Debería haber" value={money(expected)} />
          <Line label="Contaste" value={money(countedCents as number)} />
          <Line label={diff === 0 ? "Cuadra exacto" : diff < 0 ? "Faltan" : "Sobran"} value={money(Math.abs(diff))} strong tone={diff === 0 ? "success" : "warning"} />
        </Stack></Card>
      ) : null}
      <Field label="Nota (opcional)" value={notes} maxLength={500} onChangeText={setNotes} multiline />
      {session.summary && session.summary.unpaid_orders > 0 ? <Notice tone="warning" title={`Hay ${session.summary.unpaid_orders} pedidos sin cobrar`}>Revísalos en Pedidos antes de cerrar.</Notice> : null}
    </Sheet>
  );
}

function SessionSummary({ session }: { session: CashSession }) {
  const s = session.summary;
  if (!s) return null;
  return (
    <Stack gap={space.xs}>
      <Line label="Efectivo inicial" value={money(s.opening_amount)} />
      <Line label={`Ventas en efectivo (${s.cash_sales_count})`} value={money(s.cash_sales)} />
      <Line label="Entradas" value={money(s.cash_in)} />
      <Line label="Salidas" value={`−${money(s.cash_out)}`} />
      <Divider />
      <Line label="Efectivo que debe haber" value={money(s.expected_cash)} strong />
      <Line label={`Transferencias (${s.transfer_sales_count})`} value={money(s.transfer_sales)} tone="info" />
      <T v="caption">{s.orders_count} pedidos · {s.unpaid_orders} sin cobrar · {s.courtesy_count} cortesías · {s.cancelled_count} cancelados</T>
    </Stack>
  );
}

export function CashScreen(_: ScreenProps) {
  const { can } = useSession();
  const { toast, confirm } = useFeedback();
  const current = useResource<{ session: CashSession | null }>(can("cash.operate") ? (signal) => get("/cash/current", undefined, signal) : null, []);
  const [sheet, setSheet] = useState<"open" | "move" | "close" | null>(null);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const history = usePaged<CashSession>(can("cash.history") ? "/cash/sessions" : null, {}, 15);
  const session = current.data?.session ?? null;

  const voidMovement = async (m: CashMovement) => {
    const r = await confirm({ title: "Anular movimiento", body: `${m.direction === "in" ? "Entrada" : "Salida"} de ${money(m.amount)}: ${m.description}`, confirmLabel: "Anular movimiento" });
    if (!r.ok) return;
    try { await del(`/cash/movements/${m.id}`); toast("success", "Movimiento anulado"); void current.reload(); }
    catch (e) { toast("danger", "No se pudo anular", errorMessage(e)); }
  };

  return (
    <Screen title="Caja" subtitle={session ? `Abierta desde las ${time(session.opened_at)} por ${session.opener?.name ?? ""}` : "Efectivo del día"} onRefresh={current.reload} refreshing={current.loading}>
      {can("cash.operate") ? (
        current.loading && !current.data ? <Loading /> : current.error && !current.data ? <ErrorState where="la caja" message={current.error} onRetry={current.reload} /> : session ? (
          <>
            <Card><Stack>
              <SessionSummary session={session} />
              <Row wrap gap={space.sm}>
                <Button label="Entrada o salida de efectivo" variant="secondary" onPress={() => setSheet("move")} />
                <Button label="Cerrar caja" variant="danger" onPress={() => setSheet("close")} />
              </Row>
            </Stack></Card>
            <Section title="Movimientos" subtitle="Entradas y salidas de efectivo que no son ventas">
              {session.movements?.length ? session.movements.map((m) => (
                <Card key={m.id}><Row wrap>
                  <View style={{ flex: 1, minWidth: 200 }}>
                    <T v="strong" style={m.voided_at ? { textDecorationLine: "line-through" } : undefined}>{m.description}</T>
                    <T v="caption">{categoryNames[m.category]} · {time(m.created_at)} · {m.user?.name}{m.voided_at ? " · Anulado" : ""}</T>
                  </View>
                  <T v="strong" tabular color={m.direction === "in" ? c.success : c.danger}>{m.direction === "in" ? "+" : "−"}{money(m.amount)}</T>
                  {!m.voided_at && !m.purchase_id ? <Button size="sm" variant="ghost" label="Anular" onPress={() => voidMovement(m)} /> : null}
                </Row></Card>
              )) : <Empty title="Sin movimientos">Aquí aparecen gastos, retiros y cambio agregado.</Empty>}
            </Section>
          </>
        ) : (
          <Stack>
            {closed ? (
              <Card tone={toCents(closed.difference) === 0 ? "success" : "warning"}><Stack gap={space.xs}>
                <T v="sub">Caja cerrada</T>
                <Line label="Esperado" value={money(closed.expected_cash)} />
                <Line label="Contado" value={money(closed.counted_cash)} />
                <Line label={toCents(closed.difference) === 0 ? "Cuadró exacto" : toCents(closed.difference) < 0 ? "Faltaron" : "Sobraron"} value={money(Math.abs(toCents(closed.difference)))} strong />
              </Stack></Card>
            ) : null}
            <Empty title="La caja está cerrada" action={<Button label="Abrir caja" size="lg" onPress={() => setSheet("open")} />}>Ábrela al empezar el turno para poder cobrar en efectivo.</Empty>
          </Stack>
        )
      ) : null}

      {can("cash.history") ? (
        <Section title="Cierres anteriores">
          {history.error ? <ErrorState where="los cierres" message={history.error} onRetry={history.reload} /> : null}
          {history.loading ? <Loading /> : history.items.filter((s) => s.status === "closed").map((s) => (
            <Card key={s.id}><Row wrap>
              <View style={{ flex: 1, minWidth: 200 }}>
                <T v="strong">{businessDate(s.business_date)}</T>
                <T v="caption">{dateTime(s.opened_at)} – {dateTime(s.closed_at)} · {s.closer?.name}</T>
              </View>
              <Badge tone={toCents(s.difference) === 0 ? "success" : "warning"} label={toCents(s.difference) === 0 ? "Cuadró" : `${toCents(s.difference) < 0 ? "Faltaron" : "Sobraron"} ${money(Math.abs(toCents(s.difference)))}`} />
            </Row></Card>
          ))}
          {!history.loading && !history.items.some((s) => s.status === "closed") && !history.error ? <Empty title="Todavía no hay cierres">Al cerrar la caja aparecerá aquí, con lo que sobró o faltó.</Empty> : null}
          {history.hasMore ? <Button variant="secondary" label="Ver más cierres" onPress={history.loadMore} loading={history.loadingMore} /> : null}
        </Section>
      ) : null}

      <OpenCashSheet visible={sheet === "open"} onClose={() => setSheet(null)} onOpened={() => { setSheet(null); setClosed(null); toast("success", "Caja abierta"); void current.reload(); }} />
      <MovementSheet visible={sheet === "move"} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); void current.reload(); }} />
      {session ? <CloseSheet session={session} visible={sheet === "close"} onClose={() => setSheet(null)} onClosed={(s) => { setSheet(null); setClosed(s); toast("success", "Caja cerrada"); void current.reload(); void history.reload(); }} /> : null}
    </Screen>
  );
}
