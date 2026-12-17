import { useMemo, useState } from "react";
import { View } from "react-native";
import { errorMessage, get, post, put } from "../../api/client";
import type { Ingredient, ProductionRecipe } from "../../api/types";
import { dateTime } from "../../lib/dates";
import { money } from "../../lib/money";
import { uuid } from "../../lib/storage";
import { parseQtyInput, qty } from "../../lib/units";
import { useRouter } from "../../session/router";
import { Button, c, Card, Choice, Empty, ErrorState, Field, Line, Loading, Notice, Picker, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, usePaged, useResource, fetchAll } from "../../ui";
import type { ScreenProps } from "../modules";

type BatchRow = { id: number; batches: string; output_quantity: string; unit_cost: string; produced_at: string; expires_on: string | null; notes: string | null; recipe: { name: string; output: { name: string; unit: "g" | "ml" | "pza" } }; user?: { name: string } };

export function ProductionScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const tab = (route.query.tab as "make" | "history") || "make";
  return (
    <Screen title="Producción" subtitle="Lo que preparas aquí (salsa, masa…) a partir de otros insumos">
      <Choice value={tab} onChange={(t) => go(`produccion?tab=${t}`, { replace: true })} options={[{ value: "make", label: "Preparar" }, { value: "history", label: "Lo que se ha preparado" }]} />
      {tab === "make" ? <Recipes /> : <History />}
    </Screen>
  );
}

function Recipes() {
  const { toast } = useFeedback();
  const res = useResource<{ data: ProductionRecipe[] }>((s) => get("/production/recipes", { all: 1 }, s), []);
  const ingredients = useResource<Ingredient[]>((s) => fetchAll<Ingredient>("/ingredients", { active: 1 }, s), []);
  const [produce, setProduce] = useState<ProductionRecipe | null>(null);
  const [edit, setEdit] = useState<ProductionRecipe | "new" | null>(null);
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Receta de producción nueva" onPress={() => setEdit("new")} /></Row>
      {res.error ? <ErrorState where="las recetas de producción" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : !res.data.data.length ? (
        <Empty title="Sin recetas de producción">Crea una para cada cosa que preparas: por ejemplo "Salsa de tomate" que rinde 2000 ml.</Empty>
      ) : res.data.data.map((r) => (
        <Card key={r.id} style={!r.active ? { opacity: 0.5 } : undefined}><Stack gap={space.sm}>
          <Row wrap>
            <View style={{ flex: 1, minWidth: 200 }}>
              <T v="sub">{r.name}</T>
              <T v="caption">Cada tanda rinde {qty(r.yield_quantity, r.output.unit)} de {r.output.name}{r.shelf_life_days ? ` · dura ${r.shelf_life_days} días` : ""}</T>
            </View>
            <Button variant="secondary" size="sm" label="Editar" onPress={() => setEdit(r)} />
            {r.active ? <Button label="Preparar" onPress={() => setProduce(r)} /> : null}
          </Row>
          <T v="caption">{r.items.map((i) => `${i.ingredient.name} ${qty(i.quantity, i.ingredient.unit)}`).join(" · ")}</T>
        </Stack></Card>
      ))}
      {produce ? <ProduceSheet recipe={produce} onClose={() => setProduce(null)} onDone={() => { setProduce(null); toast("success", "Producción registrada", "Ya entró al inventario."); }} /> : null}
      {edit ? <RecipeForm recipe={edit === "new" ? null : edit} ingredients={ingredients.data ?? []} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); toast("success", "Receta guardada"); void res.reload(); }} /> : null}
    </Stack>
  );
}

function ProduceSheet({ recipe, onClose, onDone }: { recipe: ProductionRecipe; onClose: () => void; onDone: () => void }) {
  const [batches, setBatches] = useState("1");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const key = useMemo(uuid, []);
  const n = parseQtyInput(batches) ?? 0;
  const submit = async () => {
    if (!(n > 0)) { setError("Escribe cuántas tandas hiciste (ej. 1 o 0.5)."); return; }
    setBusy(true); setError("");
    try { await post("/production/batches", { production_recipe_id: recipe.id, batches: n, notes: notes || null }, { idempotencyKey: key }); onDone(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Sheet visible title={`Preparar ${recipe.name}`} onClose={onClose} footer={<Button label="Registrar lo que preparé" onPress={submit} loading={busy} />}>
      <Field label="¿Cuántas tandas?" required keyboard="decimal-pad" value={batches} onChangeText={(v) => { setBatches(v); setError(""); }} error={error && !(n > 0) ? error : undefined} />
      {n > 0 ? (
        <Card><Stack gap={space.xs}>
          <Line label={`Entra a inventario: ${recipe.output.name}`} value={qty(Number(recipe.yield_quantity) * n, recipe.output.unit)} tone="success" />
          <T v="label">Se descuenta:</T>
          {recipe.items.map((i) => <Line key={i.ingredient_id} label={i.ingredient.name} value={qty(Number(i.quantity) * n, i.ingredient.unit)} />)}
        </Stack></Card>
      ) : null}
      {recipe.instructions ? <Notice tone="info" title="Cómo se prepara">{recipe.instructions}</Notice> : null}
      <Field label="Nota (opcional)" value={notes} maxLength={500} onChangeText={setNotes} />
      {error && n > 0 ? <Notice tone="danger" title="No se pudo registrar">{error}</Notice> : null}
    </Sheet>
  );
}

function RecipeForm({ recipe, ingredients, onClose, onSaved }: { recipe: ProductionRecipe | null; ingredients: Ingredient[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: recipe?.name ?? "", output: recipe?.output_ingredient_id ?? null as number | null, yield: recipe ? String(Number(recipe.yield_quantity)) : "", shelf: recipe?.shelf_life_days ? String(recipe.shelf_life_days) : "", instructions: recipe?.instructions ?? "", active: recipe?.active ?? true });
  const [items, setItems] = useState<{ ingredient_id: number | null; quantity: string }[]>(recipe?.items.map((i) => ({ ingredient_id: i.ingredient_id, quantity: String(Number(i.quantity)) })) ?? [{ ingredient_id: null, quantity: "" }]);
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const output = form.output ? byId.get(form.output) : undefined;
  const save = async () => {
    setBusy(true);
    const body = {
      name: form.name.trim(), ...(recipe ? {} : { output_ingredient_id: form.output }), yield_quantity: parseQtyInput(form.yield), shelf_life_days: form.shelf ? Number(form.shelf) : undefined,
      instructions: form.instructions || null, ...(recipe ? { active: form.active } : {}),
      items: items.filter((i) => i.ingredient_id).map((i) => ({ ingredient_id: i.ingredient_id, quantity: parseQtyInput(i.quantity) })),
    };
    try { if (recipe) await put(`/production/recipes/${recipe.id}`, body); else await post("/production/recipes", body); onSaved(); }
    catch (e) { if (!f.fromError(e, ["name", "output_ingredient_id", "yield_quantity"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible wide title={recipe ? `Editar ${recipe.name}` : "Receta de producción nueva"} onClose={onClose} footer={<Button label="Guardar receta" onPress={save} loading={busy} />}>
      <Field label="Nombre" required placeholder="Ej. Salsa de tomate" value={form.name} maxLength={120} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
      {recipe ? <T>Produce: <T v="strong">{recipe.output.name}</T></T> : (
        <Picker label="¿Qué insumo se obtiene?" required value={form.output} items={ingredients.map((i) => ({ value: i.id, label: i.name, hint: i.is_produced ? "Se prepara aquí" : undefined }))} onChange={(output) => setForm({ ...form, output })} error={f.errors.output_ingredient_id} />
      )}
      <Row wrap gap={space.md}>
        <Field label="Cada tanda rinde" required keyboard="decimal-pad" suffix={output?.unit ?? recipe?.output.unit} value={form.yield} onChangeText={(v) => setForm({ ...form, yield: v })} error={f.errors.yield_quantity} />
        <Field label="Dura" keyboard="number-pad" suffix="días" value={form.shelf} onChangeText={(v) => setForm({ ...form, shelf: v.replace(/\D/g, "") })} />
      </Row>
      <Section title="Ingredientes de una tanda">
        {items.map((it, n) => {
          const ing = it.ingredient_id ? byId.get(it.ingredient_id) : undefined;
          return (
            <Row key={n} wrap gap={space.md}>
              <Picker label="Insumo" value={it.ingredient_id} items={ingredients.filter((i) => i.id !== form.output).map((i) => ({ value: i.id, label: i.name }))} onChange={(ingredient_id) => setItems(items.map((x, j) => (j === n ? { ...x, ingredient_id } : x)))} error={f.errors[`items.${n}.ingredient_id`]} />
              <Field label="Cantidad" compact keyboard="decimal-pad" suffix={ing?.unit} value={it.quantity} onChangeText={(quantity) => setItems(items.map((x, j) => (j === n ? { ...x, quantity } : x)))} error={f.errors[`items.${n}.quantity`]} />
              <Button size="sm" variant="ghost" label="Quitar" onPress={() => setItems(items.filter((_, j) => j !== n))} style={{ alignSelf: "flex-end" }} />
            </Row>
          );
        })}
        {f.errors.items ? <T color={c.danger}>{f.errors.items}</T> : null}
        <Button variant="secondary" label="Agregar ingrediente" onPress={() => setItems([...items, { ingredient_id: null, quantity: "" }])} />
      </Section>
      <Field label="Cómo se prepara (opcional)" multiline value={form.instructions} maxLength={5000} onChangeText={(instructions) => setForm({ ...form, instructions })} />
      {recipe ? <Toggle label="Receta activa" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar la receta">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}

function History() {
  const list = usePaged<BatchRow>("/production/batches", {}, 20);
  return (
    <Stack>
      {list.error ? <ErrorState where="el historial" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title="Todavía no se ha preparado nada" /> : null}
      {list.items.map((b) => (
        <Card key={b.id}><Row wrap>
          <View style={{ flex: 1, minWidth: 200 }}>
            <T v="strong">{b.recipe.name} · {Number(b.batches)} {Number(b.batches) === 1 ? "tanda" : "tandas"}</T>
            <T v="caption">{dateTime(b.produced_at)}{b.user ? ` · ${b.user.name}` : ""}{b.notes ? ` · ${b.notes}` : ""}</T>
          </View>
          <T v="strong">{qty(b.output_quantity, b.recipe.output.unit)}</T>
          <T v="caption">costo {money(Math.round(Number(b.unit_cost) * Number(b.output_quantity) * 100))}</T>
        </Row></Card>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más" onPress={list.loadMore} loading={list.loadingMore} /> : null}
    </Stack>
  );
}
