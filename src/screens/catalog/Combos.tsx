import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { api, errorMessage, post, put } from "../../api/client";
import { centsToDecimal, money, parseMoneyInput } from "../../lib/money";
import { Badge, Button, c, RowButton, Card, Empty, ErrorState, Field, Loading, Notice, Picker, Rail, Row, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, useResource, fetchAll } from "../../ui";
import { catalogStyles } from "./Catalog";
import { PhotoEditor } from "./PhotoEditor";
import type { AdminCombo, AdminProduct } from "./types";

const DAYS = [["mon", "Lun"], ["tue", "Mar"], ["wed", "Mié"], ["thu", "Jue"], ["fri", "Vie"], ["sat", "Sáb"], ["sun", "Dom"]] as const;
type ItemDraft = { size_id: number | null; quantity: string; allows_extras: boolean; flavor_ids: number[] };

export function CombosTab() {
  const { toast } = useFeedback();
  const combos = useResource<AdminCombo[]>((s) => fetchAll<AdminCombo>("/combos", {}, s), []);
  const products = useResource<AdminProduct[]>((s) => fetchAll<AdminProduct>("/products", { active: 1 }, s), []);
  const [edit, setEdit] = useState<AdminCombo | "new" | null>(null);
  return (
    <Stack>
      <T color={c.textMuted}>Paquetes con precio fijo, por ejemplo "2 pizzas grandes por $320". Se pueden limitar a ciertos días.</T>
      <Row><View style={{ flex: 1 }} /><Button label="Paquete nuevo" onPress={() => setEdit("new")} disabled={!products.data?.length} /></Row>
      {combos.error ? <ErrorState where="los paquetes" message={combos.error} onRetry={combos.reload} /> : !combos.data ? <Loading /> : !combos.data.length ? <Empty title="Sin paquetes" /> : combos.data.map((cb) => (
        <RowButton key={cb.id} onPress={() => setEdit(cb)} style={[catalogStyles.row, !cb.active && { opacity: 0.5 }]}>
          {cb.image_url ? <Image source={{ uri: cb.image_url }} style={catalogStyles.thumb} /> : <View style={[catalogStyles.thumb, catalogStyles.noThumb]}><T v="sub" color={c.primaryInk}>{cb.name.slice(0, 1).toUpperCase()}</T></View>}
          <View style={{ flex: 1, minWidth: 200 }}>
            <T v="strong">{cb.name} · {money(cb.price)}</T>
            <T v="caption">{cb.items.map((i) => `${i.quantity} × ${i.size.product.name} ${i.size.name}`).join(" + ")}</T>
          </View>
          <Badge label={cb.available_days.split(",").length === 7 ? "Todos los días" : cb.available_days.split(",").map((d) => DAYS.find((x) => x[0] === d)?.[1]).join(", ")} />
        </RowButton>
      ))}
      {edit ? <ComboForm combo={edit === "new" ? null : edit} products={products.data ?? []} onClose={() => setEdit(null)} onPhoto={() => void combos.reload()} onSaved={() => { setEdit(null); toast("success", "Paquete guardado"); void combos.reload(); }} /> : null}
    </Stack>
  );
}

function ComboForm({ combo, products, onClose, onSaved, onPhoto }: { combo: AdminCombo | null; products: AdminProduct[]; onClose: () => void; onSaved: () => void; onPhoto: () => void }) {
  const { toast } = useFeedback();
  const [form, setForm] = useState({ name: combo?.name ?? "", description: combo?.description ?? "", price: combo ? String(Number(combo.price)) : "", days: combo ? combo.available_days.split(",") : DAYS.map((d) => d[0] as string), starts_on: combo?.starts_on ?? "", ends_on: combo?.ends_on ?? "", active: combo?.active ?? true });
  const [items, setItems] = useState<ItemDraft[]>(combo?.items.map((i) => ({ size_id: i.size_id, quantity: String(i.quantity), allows_extras: i.allows_extras, flavor_ids: i.restrict_flavors ? i.flavors.map((f) => f.id) : [] })) ?? [{ size_id: null, quantity: "1", allows_extras: true, flavor_ids: [] }]);
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const sizes = products.flatMap((p) => p.sizes.filter((s) => s.active).map((s) => ({ size: s, product: p })));
  const productOf = (sizeId: number | null) => sizes.find((x) => x.size.id === sizeId)?.product;
  const save = async () => {
    const price = parseMoneyInput(form.price);
    if (price === null) { f.setErrors({ price: "Escribe el precio del paquete." }); return; }
    if (!form.days.length) { f.setErrors({ available_days: "Elige al menos un día." }); return; }
    setBusy(true);
    const body = {
      name: form.name.trim(), description: form.description || null, price: centsToDecimal(price), available_days: form.days, starts_on: form.starts_on || null, ends_on: form.ends_on || null,
      ...(combo ? { active: form.active } : {}),
      items: items.filter((i) => i.size_id).map((i) => ({ size_id: i.size_id, quantity: Number(i.quantity || 1), allows_extras: i.allows_extras, flavor_ids: i.flavor_ids })),
    };
    try {
      try { if (combo) await put(`/combos/${combo.id}`, body); else await post("/combos", body); }
      catch (e) {
        // Paquete ya vendido: su contenido no cambia, pero precio y días sí.
        if (combo && e instanceof Error && (e as { code?: string }).code === "combo_sold") {
          const { items: _i, ...rest } = body;
          await put(`/combos/${combo.id}`, rest);
          toast("warning", "El contenido no se cambió", "Este paquete ya se vendió; se guardaron precio, días y estado.");
        } else throw e;
      }
      onSaved();
    } catch (e) { if (!f.fromError(e, ["name", "price"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible wide title={combo ? `Editar ${combo.name}` : "Paquete nuevo"} onClose={onClose} footer={<Button label="Guardar paquete" onPress={save} loading={busy} />}>
      <Row wrap gap={space.md}>
        <Field ref={f.register("name")} label="Nombre" required placeholder="Ej. Martes de 2×1" value={form.name} maxLength={120} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
        <Field ref={f.register("price")} label="Precio del paquete" required keyboard="decimal-pad" prefix="$" value={form.price} onChangeText={(price) => setForm({ ...form, price })} error={f.errors.price} />
      </Row>
      <Field label="Descripción (opcional)" value={form.description} maxLength={500} onChangeText={(description) => setForm({ ...form, description })} />
      <Stack gap={space.xs}>
        <T v="label">Días en que se vende</T>
        <Rail>{DAYS.map(([key, label]) => {
          const on = form.days.includes(key);
          return <Button key={key} size="sm" variant={on ? "primary" : "secondary"} label={label} onPress={() => setForm({ ...form, days: on ? form.days.filter((d) => d !== key) : [...form.days, key] })} />;
        })}</Rail>
        {f.errors.available_days ? <T v="caption" color={c.danger}>{f.errors.available_days}</T> : null}
      </Stack>
      <Row wrap gap={space.md}>
        <Field label="Desde (opcional)" placeholder="AAAA-MM-DD" value={form.starts_on} maxLength={10} onChangeText={(starts_on) => setForm({ ...form, starts_on })} error={f.errors.starts_on} />
        <Field label="Hasta (opcional)" placeholder="AAAA-MM-DD" value={form.ends_on} maxLength={10} onChangeText={(ends_on) => setForm({ ...form, ends_on })} error={f.errors.ends_on} />
      </Row>
      <Section title="¿Qué incluye?">
        {items.map((it, n) => {
          const product = productOf(it.size_id);
          return (
            <Card key={n}><Stack gap={space.sm}>
              <Row wrap gap={space.md}>
                <Picker label="Producto y tamaño" value={it.size_id} items={sizes.map((x) => ({ value: x.size.id, label: `${x.product.name} ${x.size.name}` }))} onChange={(size_id) => setItems(items.map((x, j) => (j === n ? { ...x, size_id, flavor_ids: [] } : x)))} error={f.errors[`items.${n}.size_id`]} />
                <Field label="Cantidad" compact keyboard="number-pad" value={it.quantity} onChangeText={(q) => setItems(items.map((x, j) => (j === n ? { ...x, quantity: q.replace(/\D/g, "") } : x)))} />
              </Row>
              {product?.flavors.length ? (
                <Stack gap={space.xs}>
                  <T v="label">Sabores permitidos <T v="caption">(ninguno marcado = todos)</T></T>
                  <Rail rows={2}>{product.flavors.filter((fl) => fl.active).map((fl) => {
                    const on = it.flavor_ids.includes(fl.id);
                    return <Button key={fl.id} size="sm" variant={on ? "primary" : "secondary"} label={fl.name} onPress={() => setItems(items.map((x, j) => (j === n ? { ...x, flavor_ids: on ? x.flavor_ids.filter((id) => id !== fl.id) : [...x.flavor_ids, fl.id] } : x)))} />;
                  })}</Rail>
                </Stack>
              ) : null}
              <Toggle label="Se le pueden agregar extras (se cobran aparte)" value={it.allows_extras} onChange={(v) => setItems(items.map((x, j) => (j === n ? { ...x, allows_extras: v } : x)))} />
              {items.length > 1 ? <Button size="sm" variant="ghost" label="Quitar" onPress={() => setItems(items.filter((_, j) => j !== n))} /> : null}
            </Stack></Card>
          );
        })}
        <Button variant="secondary" label="Agregar producto al paquete" onPress={() => setItems([...items, { size_id: null, quantity: "1", allows_extras: true, flavor_ids: [] }])} />
        {f.errors.items ? <Notice tone="warning" title="Contenido del paquete">{f.errors.items}</Notice> : null}
      </Section>
      {combo ? <PhotoEditor what="el paquete" imageUrl={combo.image_url} path={`/combos/${combo.id}/image`} onChanged={onPhoto} /> : <T v="caption">Después de guardar el paquete podrás agregarle foto.</T>}
      {combo ? <Toggle label="Se vende" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar el paquete">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}
