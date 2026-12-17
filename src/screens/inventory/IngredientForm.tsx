import { useState } from "react";
import { View } from "react-native";
import { errorMessage, post, put } from "../../api/client";
import type { Ingredient, IngredientCategory, Presentation, Supplier } from "../../api/types";
import { unitNames, type Unit } from "../../lib/units";
import { Button, c, Choice, Field, Notice, Picker, radius, Row, Section, Sheet, space, Stack, T, Toggle, useFieldErrors } from "../../ui";

type Props = { ingredient: Ingredient | null; categories: IngredientCategory[]; suppliers: Supplier[]; onClose: () => void; onSaved: (i: Ingredient) => void };
type PresRow = { id?: number; name: string; content: string; supplier_id: number | null; active?: boolean };

const unitHelp: Record<Unit, string> = { g: "Se pesa (queso, harina). 1 kg = 1000 g.", ml: "Se mide en volumen (salsa, aceite). 1 L = 1000 ml.", pza: "Se cuenta por pieza (cajas, latas, refrescos)." };

/** Alta y edición de un insumo con sus presentaciones de compra (ej. "Bolsa de 5 kg"). */
export function IngredientForm({ ingredient, categories, suppliers, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    name: ingredient?.name ?? "", category_id: ingredient?.category_id ?? null as number | null, unit: (ingredient?.unit ?? "g") as Unit,
    min_stock: ingredient ? String(Number(ingredient.min_stock)) : "", shelf_life_days: ingredient?.shelf_life_days ? String(ingredient.shelf_life_days) : "",
    is_produced: ingredient?.is_produced ?? false, active: ingredient?.active ?? true,
  });
  const [pres, setPres] = useState<PresRow[]>(ingredient?.presentations?.map((p: Presentation) => ({ id: p.id, name: p.name, content: String(Number(p.content_quantity)), supplier_id: p.supplier_id, active: p.active })) ?? []);
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((cur) => ({ ...cur, ...patch }));

  const save = async () => {
    const bad = pres.findIndex((p) => p.name.trim() && !(Number(p.content) > 0));
    if (bad >= 0) { f.setErrors({ [`presentations.${bad}.content_quantity`]: "Escribe cuánto trae." }); return; }
    setBusy(true);
    const body = {
      name: form.name.trim(), category_id: form.category_id, unit: form.unit, min_stock: Number(form.min_stock || 0),
      shelf_life_days: form.shelf_life_days ? Number(form.shelf_life_days) : null, is_produced: form.is_produced, ...(ingredient ? { active: form.active } : {}),
    };
    const rows = pres.filter((p) => p.name.trim());
    try {
      let saved: Ingredient;
      if (ingredient) {
        saved = await put<Ingredient>(`/ingredients/${ingredient.id}`, body);
        for (const p of rows) {
          const data = { name: p.name.trim(), content_quantity: Number(p.content), supplier_id: p.supplier_id };
          if (p.id) await put(`/presentations/${p.id}`, { ...data, active: p.active !== false }); else await post(`/ingredients/${ingredient.id}/presentations`, data);
        }
      } else {
        saved = await post<Ingredient>("/ingredients", { ...body, presentations: rows.map((p) => ({ name: p.name.trim(), content_quantity: Number(p.content), supplier_id: p.supplier_id })) });
      }
      onSaved(saved);
    } catch (e) { if (!f.fromError(e, ["name", "unit", "min_stock"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };

  return (
    <Sheet visible wide title={ingredient ? `Editar ${ingredient.name}` : "Insumo nuevo"} onClose={onClose} footer={<Button label="Guardar insumo" onPress={save} loading={busy} />}>
      <Row wrap gap={space.md}>
        <Field ref={f.register("name")} label="Nombre" required placeholder="Ej. Queso mozzarella" value={form.name} maxLength={120} onChangeText={(name) => { set({ name }); f.clear("name"); }} error={f.errors.name} />
        <Picker label="Categoría" allowClear value={form.category_id} items={categories.map((x) => ({ value: x.id, label: x.name }))} onChange={(category_id) => set({ category_id })} />
      </Row>
      <Choice label="¿Cómo se mide?" required value={form.unit} onChange={(unit) => set({ unit })} error={f.errors.unit}
        options={(["g", "ml", "pza"] as Unit[]).map((u) => ({ value: u, label: unitNames[u][0].toUpperCase() + unitNames[u].slice(1), hint: unitHelp[u] }))} />
      {ingredient ? <T v="caption">Si el insumo ya tiene movimientos, la unidad no se puede cambiar.</T> : null}
      <Row wrap gap={space.md}>
        <Field ref={f.register("min_stock")} label="Avisar cuando queden menos de" keyboard="decimal-pad" suffix={form.unit} value={form.min_stock} onChangeText={(min_stock) => set({ min_stock })} error={f.errors.min_stock} hint="Es el mínimo. 0 = no avisar." />
        <Field label="Días que dura" keyboard="number-pad" suffix="días" value={form.shelf_life_days} onChangeText={(v) => set({ shelf_life_days: v.replace(/\D/g, "") })} hint="Opcional. Para calcular la caducidad." />
      </Row>
      <Toggle label="Lo preparamos aquí (salsa, masa…)" hint="Se produce en Producción a partir de otros insumos." value={form.is_produced} onChange={(is_produced) => set({ is_produced })} />
      {ingredient ? <Toggle label="Insumo activo" hint="Desactívalo si ya no se usa; su historial se conserva." value={form.active} onChange={(active) => set({ active })} /> : null}
      <Section title="Presentaciones de compra" subtitle={`Cómo lo compras. Ej. "Bolsa 5 kg" = 5000 ${form.unit}.`}>
        {pres.map((p, i) => (
          <View key={p.id ?? `n${i}`} style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.raised, opacity: p.active === false ? 0.5 : 1 }}>
            <Row wrap gap={space.md}>
              <Field label="Nombre" placeholder="Bolsa 5 kg" value={p.name} maxLength={80} onChangeText={(name) => setPres(pres.map((x, j) => (j === i ? { ...x, name } : x)))} error={f.errors[`presentations.${i}.name`]} />
              <Field label="Trae" compact keyboard="decimal-pad" suffix={form.unit} value={p.content} onChangeText={(content) => setPres(pres.map((x, j) => (j === i ? { ...x, content } : x)))} error={f.errors[`presentations.${i}.content_quantity`]} />
              <Picker label="Proveedor" allowClear value={p.supplier_id} items={suppliers.map((s) => ({ value: s.id, label: s.name }))} onChange={(supplier_id) => setPres(pres.map((x, j) => (j === i ? { ...x, supplier_id } : x)))} />
            </Row>
            {p.id ? <Button size="sm" variant="ghost" label={p.active === false ? "Volver a usar" : "Ya no se compra así"} onPress={() => setPres(pres.map((x, j) => (j === i ? { ...x, active: x.active === false } : x)))} />
              : <Button size="sm" variant="ghost" label="Quitar" onPress={() => setPres(pres.filter((_, j) => j !== i))} />}
          </View>
        ))}
        <Button variant="secondary" label="Agregar presentación" onPress={() => setPres([...pres, { name: "", content: "", supplier_id: null }])} />
      </Section>
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar el insumo">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}
