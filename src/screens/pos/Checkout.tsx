import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ApiError, errorMessage, get, post } from "../../api/client";
import type { Approval, Customer, Order, PaymentInput, PosCatalog } from "../../api/types";
import { addDays, localTimeIn, todayLocal } from "../../lib/dates";
import { centsToDecimal, money, parseMoneyInput, toCents } from "../../lib/money";
import { cartProblems, toOrderItems, totals, type Index } from "../../pos/cart";
import { ensureKey, getDraft, resetDraft, updateDraft, useCart, type PosDraft } from "../../pos/store";
import { printOrder } from "../../print/tickets";
import { useSession } from "../../session/Session";
import { Badge, Button, c, Card, Choice, Divider, Field, Icon, Line, Notice, Picker, radius, Rail, Row, space, Stack, T, Toggle, useFeedback } from "../../ui";
import { OpenCashSheet } from "../Cash";

const digits = (s: string) => s.replace(/\D/g, "");
export function normalizePhone(s: string): string {
  const d = digits(s);
  if (d.length === 12 && d.startsWith("52")) return d.slice(2);
  if (d.length === 13 && d.startsWith("521")) return d.slice(3);
  return d;
}

function Shell({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <View style={styles.fill}>
      <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      <View style={styles.footer}><View style={styles.footerInner}>{footer}</View></View>
    </View>
  );
}

/** Paso 2: cómo se entrega (para llevar o a domicilio), quién es el cliente y cuándo. */
export function DeliveryStep({ catalog }: { catalog: PosCatalog; index: Index }) {
  const d = useCart((s) => s);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [matches, setMatches] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [lookupError, setLookupError] = useState("");
  const phone = normalizePhone(d.phone);

  useEffect(() => {
    if (phone.length < 4 || (selected && selected.phone === phone)) { setMatches([]); return; }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      get<{ data: Customer[] }>("/pos/customers", { phone }, ctrl.signal)
        .then((r) => { setMatches(r.data); setLookupError(""); })
        .catch((e) => { if (!ctrl.signal.aborted) setLookupError(errorMessage(e)); });
    }, 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [phone, selected]);

  const choose = (customer: Customer) => {
    setSelected(customer); setMatches([]);
    const address = customer.addresses?.find((a) => a.is_default) ?? customer.addresses?.[0];
    updateDraft({ phone: customer.phone, name: customer.name, customerId: customer.id, customerPoints: customer.points_balance,
      ...(address ? { addressId: address.id, address: address.address, references: address.references ?? "", zoneId: address.delivery_zone_id } : { addressId: null }) });
  };
  const addresses = selected?.addresses ?? [];
  const zone = catalog.zones.find((z) => z.id === d.zoneId);
  const scheduledFor = scheduledText(d);

  const next = () => {
    const e: Record<string, string> = {};
    if (d.phone && phone.length !== 10) e.phone = "El teléfono debe tener 10 dígitos.";
    if (d.type === "delivery") {
      if (!d.name.trim()) e.name = "Escribe a nombre de quién va el pedido.";
      if (phone.length !== 10) e.phone = "Para entregar a domicilio escribe el teléfono (10 dígitos).";
      if (!d.addressId && d.address.trim().length < 5) e.address = "Escribe la dirección completa.";
      if (catalog.zones.length && !d.zoneId && !d.addressId) e.zone = "Elige la zona para calcular el envío.";
    }
    if (d.scheduled && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.scheduledTime)) e.time = "Escribe la hora como 20:30.";
    setErrors(e);
    if (!Object.keys(e).length) updateDraft({ step: "payment" });
  };

  return (
    <Shell footer={<Row gap={space.sm}>
      <Button variant="secondary" label="Volver al pedido" onPress={() => updateDraft({ step: "order" })} />
      <Button size="lg" label="Continuar al cobro" onPress={next} style={styles.fill} />
    </Row>}>
      <Card><Stack>
        <Choice label="¿Cómo se entrega?" value={d.type} onChange={(type) => updateDraft({ type })}
          options={[{ value: "pickup", label: "Para llevar", hint: "El cliente lo recoge" }, { value: "delivery", label: "A domicilio", hint: "Lo lleva un repartidor" }]} />
        <Choice label="¿Por dónde llegó el pedido?" value={d.channel} onChange={(channel) => updateDraft({ channel })}
          options={[{ value: "counter", label: "Mostrador" }, { value: "phone", label: "Teléfono" }, { value: "whatsapp", label: "WhatsApp" }, { value: "other", label: "Otro" }]} />
      </Stack></Card>

      <Card><Stack>
        <T v="sub">Cliente {d.type === "pickup" ? <T v="caption">(opcional)</T> : null}</T>
        <Row wrap gap={space.md}>
          <Field label="Teléfono" required={d.type === "delivery"} keyboard="phone-pad" value={d.phone} maxLength={16} placeholder="10 dígitos"
            onChangeText={(v) => { updateDraft({ phone: v, customerId: null, customerPoints: null, addressId: null }); setSelected(null); setErrors({ ...errors, phone: "" }); }} error={errors.phone} />
          <Field label="Nombre" required={d.type === "delivery"} value={d.name} maxLength={120} onChangeText={(v) => { updateDraft({ name: v }); setErrors({ ...errors, name: "" }); }} error={errors.name} />
        </Row>
        {lookupError ? <T v="caption" color={c.warning}>No se pudo buscar el cliente: {lookupError}</T> : null}
        {matches.length ? (
          <Stack gap={space.xs}>
            <T v="caption">Clientes con ese teléfono. Toca uno para usar sus datos:</T>
            {matches.map((m) => (
              <Pressable key={m.id} accessibilityRole="button" onPress={() => choose(m)} style={({ pressed }) => [styles.match, pressed && { opacity: 0.7 }]}>
                <T v="strong">{m.name}</T>
                <T v="caption">{m.phone}{m.addresses?.[0] ? ` · ${m.addresses[0].address}` : ""}</T>
              </Pressable>
            ))}
          </Stack>
        ) : null}
        {selected ? <Row><Badge tone="success" label={`Cliente: ${selected.name}${Number(selected.points_balance) > 0 ? ` · ${Number(selected.points_balance)} puntos` : ""}`} /></Row> : null}
      </Stack></Card>

      {d.type === "delivery" ? (
        <Card><Stack>
          <T v="sub">Dirección de entrega</T>
          {addresses.length ? (
            <Choice columns value={d.addressId ?? 0} onChange={(id) => {
              const a = addresses.find((x) => x.id === id);
              updateDraft(a ? { addressId: a.id, address: a.address, references: a.references ?? "", zoneId: a.delivery_zone_id } : { addressId: null, address: "", references: "" });
            }} options={[...addresses.map((a) => ({ value: a.id, label: a.address, hint: [a.references, a.zone?.name].filter(Boolean).join(" · ") || undefined })), { value: 0, label: "Otra dirección" }]} />
          ) : null}
          {!d.addressId ? (
            <>
              <Field label="Calle, número y colonia" required value={d.address} maxLength={255} onChangeText={(v) => { updateDraft({ address: v }); setErrors({ ...errors, address: "" }); }} error={errors.address} />
              <Field label="Referencias" placeholder="Ej. portón negro, frente a la tienda" value={d.references} maxLength={255} onChangeText={(v) => updateDraft({ references: v })} />
              {d.phone ? <Toggle label="Guardar esta dirección en el cliente" value={d.saveAddress} onChange={(v) => updateDraft({ saveAddress: v })} /> : null}
            </>
          ) : null}
          {catalog.zones.length ? (
            <Picker label="Zona de entrega" required={!d.addressId} value={d.zoneId} onChange={(id) => { updateDraft({ zoneId: id }); setErrors({ ...errors, zone: "" }); }}
              items={catalog.zones.map((z) => ({ value: z.id, label: z.name, hint: `Envío ${money(z.fee)}` }))} error={errors.zone} />
          ) : null}
          {zone ? <T v="caption">Costo de envío: {money(zone.fee)}</T> : null}
          <Toggle label="El repartidor cobra al entregar" hint="Actívalo si el cliente paga cuando recibe el pedido." value={d.collectOnDelivery} onChange={(v) => updateDraft({ collectOnDelivery: v })} />
          {d.collectOnDelivery ? <Field label="¿Con cuánto va a pagar?" hint="Para que el repartidor lleve cambio." keyboard="decimal-pad" prefix="$" value={d.cashToBring} onChangeText={(v) => updateDraft({ cashToBring: v })} /> : null}
        </Stack></Card>
      ) : null}

      <Card><Stack>
        <Toggle label="Es para más tarde (programado)" hint="Cocina lo verá con tiempo antes de la hora indicada." value={d.scheduled} onChange={(v) => updateDraft({ scheduled: v, scheduledTime: v && !d.scheduledTime ? localTimeIn(60) : d.scheduledTime })} />
        {d.scheduled ? (
          <>
            <Row wrap gap={space.sm}>
              {[30, 60, 120].map((m) => <Button key={m} size="sm" variant="secondary" label={m < 60 ? `En ${m} min` : `En ${m / 60} h`} onPress={() => updateDraft({ scheduledTime: localTimeIn(m) })} />)}
            </Row>
            <Field label="Hora" keyboard="numbers-and-punctuation" placeholder="20:30" value={d.scheduledTime} maxLength={5} onChangeText={(v) => { updateDraft({ scheduledTime: v }); setErrors({ ...errors, time: "" }); }} error={errors.time} hint={scheduledFor ?? undefined} />
          </>
        ) : null}
        <Field label="Nota del pedido" placeholder="Ej. tocar el timbre, sin servilletas" value={d.notes} maxLength={500} onChangeText={(v) => updateDraft({ notes: v })} multiline />
      </Stack></Card>
    </Shell>
  );
}

function scheduledDate(d: PosDraft): string | null {
  if (!d.scheduled || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.scheduledTime)) return null;
  const today = todayLocal();
  const now = localTimeIn(0);
  return `${d.scheduledTime < now ? addDays(today, 1) : today} ${d.scheduledTime}`;
}
function scheduledText(d: PosDraft): string | null {
  const when = scheduledDate(d);
  if (!when) return null;
  return `${when.startsWith(todayLocal()) ? "Hoy" : "Mañana"} a las ${d.scheduledTime}`;
}

type PayMode = "now" | "later";
type Method = "cash" | "transfer" | "mixed";

/** Paso 3: cobro. El total siempre visible; el cambio en grande. */
export function PaymentStep({ catalog, index, onCatalogStale }: { catalog: PosCatalog; index: Index; onCatalogStale: () => void }) {
  const d = useCart((s) => s);
  const { can } = useSession();
  const { askApproval, toast } = useFeedback();
  const zone = d.type === "delivery" ? catalog.zones.find((z) => z.id === d.zoneId) : undefined;
  const discountCents = parseMoneyInput(d.discount) ?? 0;
  const pointValue = toCents(catalog.settings.loyalty_point_value);
  const redeem = Math.max(0, Math.floor(Number(d.redeemPoints) || 0));
  const t = totals(d.lines, index, { discount: discountCents, points: redeem * pointValue, deliveryFee: zone ? toCents(zone.fee) : 0 });
  const [mode, setMode] = useState<PayMode>(d.type === "delivery" && d.collectOnDelivery ? "later" : "now");
  const [method, setMethod] = useState<Method>("cash");
  const [received, setReceived] = useState("");
  const [cashPart, setCashPart] = useState("");
  const [reference, setReference] = useState("");
  const [showDiscount, setShowDiscount] = useState(!!(d.discount || d.courtesy || d.redeemPoints));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ title: string; text: string; missing?: string[]; shortage?: "override" | "approval"; cash?: boolean; retry?: boolean } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [openCash, setOpenCash] = useState(false);
  const approvalRef = useRef<Approval | undefined>(undefined);
  const shortageRef = useRef(false);

  const total = d.courtesy ? 0 : t.total;
  const receivedCents = parseMoneyInput(received);
  const cashAmount = method === "mixed" ? Math.min(parseMoneyInput(cashPart) ?? 0, total) : method === "cash" ? total : 0;
  const change = receivedCents !== null && method !== "transfer" ? receivedCents - cashAmount : 0;
  const bills = useMemo(() => [...new Set([total, ...[100, 200, 500, 1000].map((b) => Math.ceil(total / (b * 100)) * b * 100)])].filter((v) => v >= total).sort((a, b) => a - b).slice(0, 4), [total]);
  const loyalty = catalog.settings.loyalty_enabled && d.customerId && Number(d.customerPoints) > 0;

  const payments = (): PaymentInput[] | null => {
    if (d.courtesy || mode === "later" || total === 0) return [];
    const errs: Record<string, string> = {};
    let list: PaymentInput[] = [];
    if (method === "cash") {
      const r = receivedCents ?? total;
      if (r < total) errs.received = `Recibiste menos del total (${money(total)}).`;
      list = [{ method: "cash", amount: centsToDecimal(total), received_amount: centsToDecimal(r) }];
    } else if (method === "transfer") {
      list = [{ method: "transfer", amount: centsToDecimal(total), reference: reference.trim() || undefined }];
    } else {
      const part = parseMoneyInput(cashPart);
      if (!part || part <= 0 || part >= total) errs.cashPart = `Escribe cuánto paga en efectivo (menos de ${money(total)}).`;
      else {
        const r = receivedCents ?? part;
        if (r < part) errs.received = "Recibiste menos de la parte en efectivo.";
        list = [{ method: "cash", amount: centsToDecimal(part), received_amount: centsToDecimal(r) }, { method: "transfer", amount: centsToDecimal(total - part), reference: reference.trim() || undefined }];
      }
    }
    setFieldErrors(errs);
    return Object.keys(errs).length ? null : list;
  };

  const submit = async () => {
    const draft = getDraft();
    const problems = cartProblems(draft.lines, index);
    if (problems.length) { updateDraft({ step: "order" }); toast("warning", "Revisa el pedido", problems[0]); return; }
    if (discountCents > 0 && !d.discountReason.trim()) { setFieldErrors({ discount_reason: "Escribe por qué se hace el descuento." }); setShowDiscount(true); return; }
    const pays = payments();
    if (!pays) return;
    const phone = normalizePhone(draft.phone);
    const body = {
      type: draft.type, channel: draft.channel,
      scheduled_for: scheduledDate(draft),
      notes: draft.notes.trim() || null,
      ...(draft.customerId ? { customer_id: draft.customerId } : phone ? { customer: { phone, name: draft.name.trim() || null } } : {}),
      contact_name: draft.name.trim() || null, contact_phone: phone || null,
      delivery: draft.type === "delivery" ? (draft.addressId ? { address_id: draft.addressId, collect_on_delivery: draft.collectOnDelivery, cash_to_bring: parseMoneyInput(draft.cashToBring) !== null ? centsToDecimal(parseMoneyInput(draft.cashToBring) as number) : null }
        : { address: draft.address.trim(), references: draft.references.trim() || null, zone_id: draft.zoneId, collect_on_delivery: draft.collectOnDelivery, save_address: !!phone && draft.saveAddress,
          cash_to_bring: parseMoneyInput(draft.cashToBring) !== null ? centsToDecimal(parseMoneyInput(draft.cashToBring) as number) : null }) : null,
      items: toOrderItems(draft.lines),
      discount: discountCents > 0 ? centsToDecimal(discountCents) : null, discount_reason: draft.discountReason.trim() || null,
      redeem_points: redeem > 0 ? redeem : null,
      courtesy: draft.courtesy,
      allow_shortage: shortageRef.current,
      payments: pays,
      ...(approvalRef.current ? { approval: approvalRef.current } : {}),
    };
    setBusy(true); setProblem(null);
    const key = ensureKey();
    try {
      const order = await post<Order>("/orders", body, { idempotencyKey: key, timeoutMs: 30000 });
      approvalRef.current = undefined; shortageRef.current = false;
      resetDraft();
      updateDraft({ step: "done", lastOrder: order });
      if (order.replayed) toast("info", "Este pedido ya estaba registrado", "No se duplicó.");
    } catch (e) {
      await handleError(e);
    } finally { setBusy(false); }
  };

  const handleError = async (e: unknown) => {
    if (!(e instanceof ApiError)) { setProblem({ title: "No se pudo registrar el pedido", text: errorMessage(e), retry: true }); return; }
    if (e.status === 0 || e.code === "network") {
      updateDraft({ uncertain: true });
      setProblem({ title: "Sin conexión al confirmar", text: "No sabemos si el pedido se registró. Toca Reintentar: si ya se había registrado, no se duplica.", retry: true });
      return;
    }
    updateDraft({ uncertain: false });
    if (e.code === "busy") { setProblem({ title: "El sistema está ocupado", text: e.message, retry: true }); return; }
    if (e.code === "approval_required" || e.code === "approval_invalid" || e.code === "approval_forbidden") {
      approvalRef.current = undefined;
      const approval = await askApproval(e.message);
      if (approval) { approvalRef.current = approval; await submit(); }
      return;
    }
    if (e.code === "insufficient_stock") {
      const missing = ((e.details.missing as { text: string }[] | undefined) ?? []).map((m) => m.text);
      setProblem({ title: "No alcanza el inventario", text: e.message, missing, shortage: e.details.can_override ? "override" : "approval" });
      return;
    }
    if (e.code === "cash_closed") { setProblem({ title: "La caja está cerrada", text: "Para cobrar en efectivo primero abre la caja. También puedes elegir \"Cobrar después\".", cash: true }); return; }
    const keys = Object.keys(e.errors);
    if (keys.some((k) => k.startsWith("items"))) { onCatalogStale(); updateDraft({ step: "order" }); toast("warning", "Revisa el pedido", e.message); return; }
    if (keys.some((k) => /^(customer|contact|delivery|scheduled_for|notes)/.test(k))) { updateDraft({ step: "delivery" }); toast("warning", "Revisa los datos de entrega", e.message); return; }
    if (["combo_unavailable", "invalid_flavor"].includes(e.code)) onCatalogStale();
    setFieldErrors(Object.fromEntries(keys.map((k) => [k.replace(/^payments\.\d+\./, ""), e.errors[k][0]])));
    setProblem({ title: "No se pudo registrar el pedido", text: e.message });
  };

  const confirmLabel = d.courtesy ? "Confirmar cortesía" : mode === "later" ? `Confirmar pedido sin cobrar · ${money(total)}` : `Cobrar y confirmar · ${money(total)}`;

  return (
    <Shell footer={<Stack gap={space.sm}>
      {problem ? (
        <Notice tone={problem.retry ? "warning" : "danger"} title={problem.title}>
          <T>{problem.text}</T>
          {problem.missing?.length ? <T v="caption">{problem.missing.map((m) => `• ${m}`).join("\n")}</T> : null}
          <Row wrap gap={space.sm} style={{ marginTop: space.sm }}>
            {problem.retry ? <Button label="Reintentar" onPress={submit} loading={busy} /> : null}
            {problem.shortage ? <Button variant="danger" label={problem.shortage === "override" ? "Vender de todas formas" : "Vender con autorización"} onPress={() => { shortageRef.current = true; void submit(); }} /> : null}
            {problem.shortage ? <Button variant="secondary" label="Cambiar el pedido" onPress={() => updateDraft({ step: "order" })} /> : null}
            {problem.cash && can("cash.operate") ? <Button label="Abrir caja" onPress={() => setOpenCash(true)} /> : null}
          </Row>
        </Notice>
      ) : null}
      <Row gap={space.sm}>
        <Button variant="secondary" label="Volver" onPress={() => updateDraft({ step: "delivery" })} disabled={busy || d.uncertain} />
        <Button size="lg" variant="success" label={confirmLabel} onPress={submit} loading={busy} style={styles.fill} />
      </Row>
    </Stack>}>
      <Card><Stack gap={space.xs}>
        <Line label="Productos" value={money(t.subtotal)} />
        {t.discount ? <Line label="Descuento" value={`−${money(t.discount)}`} tone="success" /> : null}
        {t.points ? <Line label={`Puntos (${redeem})`} value={`−${money(t.points)}`} tone="success" /> : null}
        {t.deliveryFee ? <Line label={`Envío · ${zone?.name}`} value={money(t.deliveryFee)} /> : null}
        <Divider />
        <Line label={d.courtesy ? "Total (cortesía)" : "Total a cobrar"} value={money(total)} strong />
        {d.courtesy ? <T v="caption">Valor del pedido: {money(t.total)}. No se cobra.</T> : null}
      </Stack></Card>

      {!d.courtesy && total > 0 ? (
        <Card><Stack>
          <Choice label="¿Cuándo paga?" value={mode} onChange={setMode} options={[
            { value: "now", label: "Paga ahora" },
            { value: "later", label: d.type === "delivery" ? "Paga al recibir" : "Paga al recoger" },
          ]} />
          {mode === "now" ? (
            <>
              <Choice label="Forma de pago" value={method} onChange={(m) => { setMethod(m); setFieldErrors({}); }} options={[
                { value: "cash", label: "Efectivo" }, { value: "transfer", label: "Transferencia" }, { value: "mixed", label: "Efectivo y transferencia" },
              ]} />
              {method === "mixed" ? <Field label="Parte en efectivo" required keyboard="decimal-pad" prefix="$" value={cashPart} onChangeText={(v) => { setCashPart(v); setFieldErrors({}); }} error={fieldErrors.cashPart}
                hint={parseMoneyInput(cashPart) ? `Transferencia: ${money(total - Math.min(parseMoneyInput(cashPart) ?? 0, total))}` : undefined} /> : null}
              {method !== "transfer" ? (
                <>
                  <Field label="¿Con cuánto paga en efectivo?" keyboard="decimal-pad" prefix="$" value={received} placeholder={money(cashAmount).replace("$", "")} onChangeText={(v) => { setReceived(v); setFieldErrors({}); }} error={fieldErrors.received ?? fieldErrors.received_amount} />
                  {method === "cash" ? <Rail>{bills.map((b) => <Button key={b} size="sm" variant="secondary" label={b === total ? "Exacto" : money(b)} onPress={() => setReceived(centsToDecimal(b))} />)}</Rail> : null}
                  {receivedCents !== null && change >= 0 ? (
                    <View style={styles.change} accessibilityLiveRegion="polite"><T v="sub">Cambio</T><T v="big" tabular color={c.success}>{money(change)}</T></View>
                  ) : null}
                </>
              ) : null}
              {method !== "cash" ? <Field label="Referencia de la transferencia" hint="Opcional. Ayuda a encontrarla después." value={reference} maxLength={100} onChangeText={setReference} /> : null}
            </>
          ) : <T color={c.textMuted}>El pedido queda pendiente de pago. Se cobra en Pedidos {d.type === "delivery" ? "o lo cobra el repartidor" : "cuando lo recojan"}.</T>}
        </Stack></Card>
      ) : null}

      <Card><Stack>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDiscount }} onPress={() => setShowDiscount(!showDiscount)} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 }, pressed && { opacity: 0.6 }]}>
          <Icon name="pricetag-outline" size={20} color={c.primaryInk} />
          <T v="strong" style={{ flex: 1 }}>Descuento, puntos o cortesía</T>
          <Icon name={showDiscount ? "chevron-up" : "chevron-down"} size={20} color={c.textSubtle} />
        </Pressable>
        {showDiscount ? (
          <>
            {!can("orders.discount") ? <T v="caption">Los descuentos piden la autorización de un administrador.</T> : null}
            <Row wrap gap={space.md}>
              <Field label="Descuento" keyboard="decimal-pad" prefix="$" value={d.discount} onChangeText={(v) => updateDraft({ discount: v })} compact />
              <Field label="Motivo del descuento" required={discountCents > 0} value={d.discountReason} maxLength={255} onChangeText={(v) => { updateDraft({ discountReason: v }); setFieldErrors({}); }} error={fieldErrors.discount_reason} />
            </Row>
            {loyalty ? <Field label={`Canjear puntos (tiene ${Number(d.customerPoints)})`} hint={`Cada punto vale ${money(pointValue)}.`} keyboard="number-pad" value={d.redeemPoints} onChangeText={(v) => updateDraft({ redeemPoints: v.replace(/\D/g, "") })} error={fieldErrors.redeem_points} /> : null}
            <Toggle label="Es cortesía (no se cobra)" hint={can("orders.courtesy") ? "Los insumos sí se descuentan del inventario." : "Pide la autorización de un administrador."} value={d.courtesy} onChange={(v) => updateDraft({ courtesy: v })} />
          </>
        ) : null}
      </Stack></Card>
      <OpenCashSheet visible={openCash} onClose={() => setOpenCash(false)} onOpened={() => { setOpenCash(false); setProblem(null); void submit(); }} />
    </Shell>
  );
}

/** Paso 4: número del pedido en grande, cambio y opciones para imprimir o empezar otro. */
export function DoneStep() {
  const order = useCart((s) => s.lastOrder);
  const { toast } = useFeedback();
  const [printing, setPrinting] = useState(false);
  if (!order) return <View style={styles.content}><Button label="Nuevo pedido" onPress={() => updateDraft({ step: "order" })} /></View>;
  const change = (order.payments ?? []).reduce((s, p) => s + toCents(p.change_amount), 0);
  const print = async () => {
    setPrinting(true);
    try { await printOrder(order.id, "customer"); } catch (e) { toast("danger", "No se pudo imprimir", errorMessage(e)); } finally { setPrinting(false); }
  };
  return (
    <Shell footer={<Row gap={space.sm}>
      <Button variant="secondary" label="Imprimir ticket" onPress={print} loading={printing} />
      <Button size="lg" label="Nuevo pedido" onPress={() => updateDraft({ step: "order", lastOrder: null })} style={styles.fill} />
    </Row>}>
      <Card tone="success"><Stack gap={space.sm} style={{ alignItems: "center" }}>
        <T v="sub" center>Pedido registrado</T>
        <T center style={styles.number} accessibilityLabel={`Pedido número ${order.daily_number}`}>#{order.daily_number}</T>
        <T center color={c.textMuted}>{order.type === "delivery" ? "A domicilio" : "Para llevar"}{order.contact_name ? ` · ${order.contact_name}` : ""}{order.scheduled_for ? " · Programado" : ""}</T>
      </Stack></Card>
      <Card><Stack gap={space.xs}>
        <Line label="Total" value={money(order.total)} strong />
        {order.payment_status === "courtesy" ? <Line label="Cortesía" value="No se cobra" tone="info" /> : null}
        {toCents(order.pending_amount) > 0 ? <Line label="Pendiente de cobro" value={money(order.pending_amount)} tone="warning" /> : null}
        {change > 0 ? <View style={styles.change}><T v="sub">Entrega de cambio</T><T v="big" tabular color={c.success}>{money(change)}</T></View> : null}
      </Stack></Card>
    </Shell>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  content: { padding: space.md, gap: space.md, paddingBottom: 48, width: "100%", maxWidth: 760, alignSelf: "center" },
  footer: { borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.bg, padding: space.md },
  footerInner: { width: "100%", maxWidth: 760, alignSelf: "center" },
  match: { padding: space.md, borderRadius: radius.md, backgroundColor: c.raised },
  change: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: space.md, borderRadius: radius.md, backgroundColor: c.successSoft },
  number: { fontSize: 72, lineHeight: 80, fontWeight: "900", color: c.text },
});
