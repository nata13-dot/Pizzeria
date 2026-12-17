import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { ApiError, errorMessage, post } from "../../api/client";
import type { Order, PaymentInput } from "../../api/types";
import { centsToDecimal, money, parseMoneyInput, toCents } from "../../lib/money";
import { Button, c, Choice, Field, Line, Notice, radius, Rail, Row, Sheet, space, T } from "../../ui";
import { OpenCashSheet } from "../Cash";

type Props = {
  order: Pick<Order, "id" | "daily_number" | "pending_amount"> | null; onClose: () => void; onDone: (order: Order) => void;
  /** "complete": cobra y marca como entregado en la misma operación. */
  action?: "pay" | "complete";
  amount?: string;
};

/** Cobrar lo pendiente de un pedido (efectivo, transferencia o ambos), con el cambio en grande. */
export function PaySheet({ order, onClose, onDone, action = "pay", amount }: Props) {
  const pending = toCents(amount ?? order?.pending_amount);
  const [method, setMethod] = useState<"cash" | "transfer" | "mixed">("cash");
  const [received, setReceived] = useState("");
  const [cashPart, setCashPart] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cashClosed, setCashClosed] = useState(false);
  const [openCash, setOpenCash] = useState(false);
  useEffect(() => { setMethod("cash"); setReceived(""); setCashPart(""); setReference(""); setError(""); setCashClosed(false); }, [order?.id]);
  const bills = useMemo(() => [...new Set([pending, ...[100, 200, 500, 1000].map((b) => Math.ceil(pending / (b * 100)) * b * 100)])].filter((v) => v >= pending).sort((a, b) => a - b).slice(0, 4), [pending]);
  if (!order) return null;

  const cashAmount = method === "cash" ? pending : method === "mixed" ? Math.min(parseMoneyInput(cashPart) ?? 0, pending) : 0;
  const receivedCents = parseMoneyInput(received);
  const change = receivedCents !== null ? receivedCents - cashAmount : 0;

  const submit = async () => {
    let payments: PaymentInput[] = [];
    if (pending > 0) {
      if (method === "mixed") {
        const part = parseMoneyInput(cashPart);
        if (!part || part >= pending) { setError(`Escribe la parte en efectivo (menos de ${money(pending)}).`); return; }
        payments = [{ method: "cash", amount: centsToDecimal(part), received_amount: centsToDecimal(receivedCents ?? part) }, { method: "transfer", amount: centsToDecimal(pending - part), reference: reference.trim() || undefined }];
      } else if (method === "cash") {
        payments = [{ method: "cash", amount: centsToDecimal(pending), received_amount: centsToDecimal(receivedCents ?? pending) }];
      } else payments = [{ method: "transfer", amount: centsToDecimal(pending), reference: reference.trim() || undefined }];
      if (method !== "transfer" && receivedCents !== null && receivedCents < cashAmount) { setError("Recibiste menos de lo que hay que cobrar en efectivo."); return; }
    }
    setBusy(true); setError("");
    try {
      const result = action === "complete"
        ? await post<Order>(`/orders/${order.id}/status`, { status: "completed", payments })
        : await post<Order>(`/orders/${order.id}/payments`, { payments });
      onDone(result);
    } catch (e) {
      if (e instanceof ApiError && e.code === "cash_closed") setCashClosed(true);
      setError(errorMessage(e));
    } finally { setBusy(false); }
  };

  const title = action === "complete" ? `Cobrar y entregar #${order.daily_number}` : `Cobrar pedido #${order.daily_number}`;
  return (
    <Sheet visible title={title} onClose={onClose} footer={<Button size="lg" variant="success" label={pending > 0 ? `Cobrar ${money(pending)}` : "Marcar como entregado"} onPress={submit} loading={busy} />}>
      <Line label="Por cobrar" value={money(pending)} strong />
      {pending > 0 ? (
        <>
          <Choice label="Forma de pago" value={method} onChange={(m) => { setMethod(m); setError(""); }} options={[{ value: "cash", label: "Efectivo" }, { value: "transfer", label: "Transferencia" }, { value: "mixed", label: "Efectivo y transferencia" }]} />
          {method === "mixed" ? <Field label="Parte en efectivo" required keyboard="decimal-pad" prefix="$" value={cashPart} onChangeText={setCashPart} /> : null}
          {method !== "transfer" ? (
            <>
              <Field label="¿Con cuánto paga en efectivo?" keyboard="decimal-pad" prefix="$" value={received} placeholder={centsToDecimal(cashAmount)} onChangeText={setReceived} />
              {method === "cash" ? <Rail>{bills.map((b) => <Button key={b} size="sm" variant="secondary" label={b === pending ? "Exacto" : money(b)} onPress={() => setReceived(centsToDecimal(b))} />)}</Rail> : null}
              {receivedCents !== null && change >= 0 ? (
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: space.md, borderRadius: radius.md, backgroundColor: c.successSoft }}>
                  <T v="sub">Cambio</T><T v="big" color={c.success} tabular>{money(change)}</T>
                </View>
              ) : null}
            </>
          ) : null}
          {method !== "cash" ? <Field label="Referencia de la transferencia" hint="Opcional." value={reference} maxLength={100} onChangeText={setReference} /> : null}
        </>
      ) : null}
      {error ? <Notice tone="danger" title="No se pudo cobrar" action={cashClosed ? <Button label="Abrir caja" onPress={() => setOpenCash(true)} /> : undefined}>{error}</Notice> : null}
      <OpenCashSheet visible={openCash} onClose={() => setOpenCash(false)} onOpened={() => { setOpenCash(false); setCashClosed(false); setError(""); }} />
    </Sheet>
  );
}
