import { useEffect, useState } from "react";
import { Image, Platform } from "react-native";
import { api, errorMessage, get, post, put } from "../api/client";
import { centsToDecimal, money, parseMoneyInput } from "../lib/money";
import { Button, c, Card, ErrorState, Field, Loading, Notice, Row, Screen, Section, space, Stack, T, Toggle, useFeedback, useFieldErrors, useResource } from "../ui";
import type { ScreenProps } from "./modules";

type SettingsData = {
  settings: { half_and_half_price: string; kitchen_lead_minutes: number; delivery_lead_minutes: number; show_prices_in_kitchen: boolean; courtesy_requires_admin: boolean; allow_sale_without_stock: boolean; loyalty_enabled: boolean; loyalty_amount_per_point: string; loyalty_point_value: string; loyalty_points_expire_days: number | null };
  profile: { display_name: string; phone: string | null; whatsapp: string | null; address: string | null; receipt_footer: string | null; logo_url: string | null };
};

export function SettingsScreen(_: ScreenProps) {
  const { toast } = useFeedback();
  const res = useResource<SettingsData>((s) => get("/settings", undefined, s), []);
  const [s, setS] = useState<Record<string, string | boolean> | null>(null);
  const [p, setP] = useState<Record<string, string> | null>(null);
  const f = useFieldErrors();
  const [busy, setBusy] = useState<"" | "settings" | "profile">("");
  useEffect(() => {
    if (!res.data) return;
    const x = res.data.settings;
    setS({ half: String(Number(x.half_and_half_price)), kitchen: String(x.kitchen_lead_minutes), delivery: String(x.delivery_lead_minutes), showPrices: x.show_prices_in_kitchen, courtesyAdmin: x.courtesy_requires_admin,
      noStock: x.allow_sale_without_stock, loyalty: x.loyalty_enabled, perPoint: String(Number(x.loyalty_amount_per_point)), pointValue: String(Number(x.loyalty_point_value)), expireDays: x.loyalty_points_expire_days ? String(x.loyalty_points_expire_days) : "" });
    const y = res.data.profile;
    setP({ display_name: y.display_name, phone: y.phone ?? "", whatsapp: y.whatsapp ?? "", address: y.address ?? "", receipt_footer: y.receipt_footer ?? "" });
  }, [res.data]);

  const saveSettings = async () => {
    if (!s) return;
    const half = parseMoneyInput(String(s.half));
    if (half === null) { f.setErrors({ half_and_half_price: "Escribe el precio de mitad y mitad (puede ser 0)." }); return; }
    setBusy("settings");
    try {
      await put("/settings", {
        half_and_half_price: centsToDecimal(half), kitchen_lead_minutes: Number(s.kitchen || 0), delivery_lead_minutes: Number(s.delivery || 0), show_prices_in_kitchen: s.showPrices,
        courtesy_requires_admin: s.courtesyAdmin, allow_sale_without_stock: s.noStock, loyalty_enabled: s.loyalty,
        loyalty_amount_per_point: Number(s.perPoint || 1), loyalty_point_value: Number(s.pointValue || 0),
        loyalty_points_expire_days: String(s.expireDays ?? "").trim() ? Number(s.expireDays) : null,
      });
      toast("success", "Ajustes guardados", "El punto de venta usa los precios nuevos desde ahora."); void res.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(""); }
  };
  const saveProfile = async () => {
    if (!p) return;
    setBusy("profile");
    try { await post("/settings/profile", { ...p, phone: p.phone || null, whatsapp: p.whatsapp || null, address: p.address || null, receipt_footer: p.receipt_footer || null }); toast("success", "Datos del negocio guardados"); void res.reload(); }
    catch (e) { if (!f.fromError(e)) f.setErrors({ profile: errorMessage(e) }); } finally { setBusy(""); }
  };
  const uploadLogo = () => {
    if (Platform.OS !== "web") return;
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/png,image/jpeg,image/webp";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > 1024 * 1024) { toast("warning", "El logo pesa demasiado", "Usa una imagen de menos de 1 MB."); return; }
      const data = new FormData(); data.append("logo", file);
      try { await api("/settings/profile", { method: "POST", body: data }); toast("success", "Logo actualizado"); void res.reload(); }
      catch (e) { toast("danger", "No se pudo subir el logo", errorMessage(e)); }
    };
    input.click();
  };

  return (
    <Screen title="Ajustes del negocio" subtitle="Precios generales, reglas de venta y datos del ticket">
      {res.error ? <ErrorState where="los ajustes" message={res.error} onRetry={res.reload} /> : !s || !p ? <Loading /> : (
        <>
          <Section title="Venta">
            <Card><Stack>
              <Field label="Precio de mitad y mitad" hint="Se suma a la pizza cuando lleva 2 sabores, sin importar el tamaño." keyboard="decimal-pad" prefix="$" value={String(s.half)} onChangeText={(v) => setS({ ...s, half: v })} error={f.errors.half_and_half_price} />
              <Toggle label="Las cortesías necesitan autorización de un administrador" value={!!s.courtesyAdmin} onChange={(v) => setS({ ...s, courtesyAdmin: v })} />
              <Toggle label="Permitir vender aunque falten insumos" hint="Si está apagado, el sistema avisa y pide confirmar o autorizar." value={!!s.noStock} onChange={(v) => setS({ ...s, noStock: v })} />
            </Stack></Card>
          </Section>
          <Section title="Cocina y pedidos programados">
            <Card><Stack>
              <Row wrap gap={space.md}>
                <Field label="Minutos que tarda cocina" hint="Los programados para llevar aparecen en cocina con este tiempo de anticipación." keyboard="number-pad" suffix="min" value={String(s.kitchen)} onChangeText={(v) => setS({ ...s, kitchen: v.replace(/\D/g, "") })} error={f.errors.kitchen_lead_minutes} />
                <Field label="Minutos extra para reparto" hint="Se suman en los programados a domicilio." keyboard="number-pad" suffix="min" value={String(s.delivery)} onChangeText={(v) => setS({ ...s, delivery: v.replace(/\D/g, "") })} error={f.errors.delivery_lead_minutes} />
              </Row>
              <Toggle label="Mostrar precios en cocina" value={!!s.showPrices} onChange={(v) => setS({ ...s, showPrices: v })} />
            </Stack></Card>
          </Section>
          <Section title="Puntos para clientes">
            <Card><Stack>
              <Toggle label="Usar programa de puntos" hint="Los clientes con teléfono juntan puntos y los canjean como descuento." value={!!s.loyalty} onChange={(v) => setS({ ...s, loyalty: v })} />
              {s.loyalty ? (
                <Row wrap gap={space.md}>
                  <Field label="Un punto por cada" keyboard="decimal-pad" prefix="$" value={String(s.perPoint)} onChangeText={(v) => setS({ ...s, perPoint: v })} error={f.errors.loyalty_amount_per_point} hint="Ej. 10 = 1 punto por cada $10." />
                  <Field label="Cada punto vale" keyboard="decimal-pad" prefix="$" value={String(s.pointValue)} onChangeText={(v) => setS({ ...s, pointValue: v })} error={f.errors.loyalty_point_value} hint={`Ej. 100 puntos = ${money(Math.round(Number(s.pointValue || 0) * 100 * 100))}.`} />
                  <Field label="Los puntos vencen a los" keyboard="number-pad" suffix="días" value={String(s.expireDays ?? "")} onChangeText={(v) => setS({ ...s, expireDays: v.replace(/\D/g, "") })} error={f.errors.loyalty_points_expire_days} hint="Déjalo vacío para que no venzan. Se usan primero los que vencen antes." />
                </Row>
              ) : null}
            </Stack></Card>
          </Section>
          {f.errors.general ? <Notice tone="danger" title="No se pudieron guardar los ajustes">{f.errors.general}</Notice> : null}
          <Button label="Guardar ajustes de venta" onPress={saveSettings} loading={busy === "settings"} />

          <Section title="Datos del negocio (ticket)">
            <Card><Stack>
              <Row wrap gap={space.md}>
                {res.data?.profile.logo_url ? <Image source={{ uri: res.data.profile.logo_url }} style={{ width: 120, height: 72, borderRadius: 12, backgroundColor: "#fff" }} resizeMode="contain" accessibilityLabel="Logo del negocio" /> : null}
                <Stack gap={space.xs} style={{ flex: 1, minWidth: 200 }}>
                  <Button variant="secondary" icon="image-outline" label={res.data?.profile.logo_url ? "Cambiar logo" : "Agregar logo"} onPress={uploadLogo} />
                  <T v="caption">Sale arriba del ticket del cliente. En la impresora térmica se imprime en blanco y negro: funciona mejor un logo con fondo blanco y trazos oscuros.</T>
                </Stack>
              </Row>
              <Field label="Nombre del negocio" required value={p.display_name} maxLength={120} onChangeText={(v) => setP({ ...p, display_name: v })} error={f.errors.display_name} />
              <Row wrap gap={space.md}>
                <Field label="Teléfono" keyboard="phone-pad" value={p.phone} maxLength={20} onChangeText={(v) => setP({ ...p, phone: v })} />
                <Field label="WhatsApp" keyboard="phone-pad" value={p.whatsapp} maxLength={20} onChangeText={(v) => setP({ ...p, whatsapp: v })} />
              </Row>
              <Field label="Dirección" value={p.address} maxLength={255} onChangeText={(v) => setP({ ...p, address: v })} />
              <Field label="Mensaje al final del ticket" placeholder="Ej. ¡Gracias! Síguenos en Facebook" value={p.receipt_footer} maxLength={500} multiline onChangeText={(v) => setP({ ...p, receipt_footer: v })} />
              {f.errors.profile ? <Notice tone="danger" title="No se pudo guardar">{f.errors.profile}</Notice> : null}
              <Button label="Guardar datos del negocio" onPress={saveProfile} loading={busy === "profile"} />
            </Stack></Card>
          </Section>
          <T v="caption" color={c.textMuted}>Las zonas de envío y sus costos se configuran en Menú y precios → Zonas de envío.</T>
        </>
      )}
    </Screen>
  );
}
