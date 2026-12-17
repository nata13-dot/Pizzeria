import { useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { errorMessage, get, post, put } from "../../api/client";
import type { Ingredient } from "../../api/types";
import { parseQtyInput, qty, type Unit } from "../../lib/units";
import { useRouter } from "../../session/router";
import { Badge, Button, c, RowButton, Card, Choice, Empty, ErrorState, Field, Loading, Notice, Picker, Rail, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useResource, fetchAll } from "../../ui";
import type { ScreenProps } from "../modules";
import { catalogStyles } from "./Catalog";

type Status = { product_id: number; name: string; complete: boolean; missing: { size_id: number; flavor_id: number | null; text: string }[] };
type Item = { ingredient_id: number; name: string; unit: Unit; quantity: string };
type Detail = {
  product: { id: number; name: string };
  sizes: { id: number; name: string; max_flavors: number; base: Item[]; extras: { size_extra_id: number; name: string; kind: string; items: Item[] }[] }[];
  flavors: { id: number; name: string; base_only: boolean; active: boolean; by_size: Record<string, Item[]> }[];
};

export function RecipesScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const res = useResource<{ data: Status[] }>((s) => get("/recipes", undefined, s), []);
  const ingredients = useResource<Ingredient[]>((s) => fetchAll<Ingredient>("/ingredients", { active: 1 }, s), []);
  const pending = res.data?.data.filter((p) => !p.complete) ?? [];
  const done = res.data?.data.filter((p) => p.complete) ?? [];
  return (
    <Screen title="Recetas" subtitle="Qué ingredientes lleva cada producto. Con esto se descuenta el inventario al vender.">
      {res.error ? <ErrorState where="las recetas" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : null}
      {ingredients.error ? <ErrorState where="los insumos" message={ingredients.error} onRetry={ingredients.reload} /> : null}
      {res.data && !res.data.data.length ? <Empty title="No hay productos">Primero crea productos en "Menú y precios".</Empty> : null}
      {pending.length ? (
        <Section title={`Les falta receta (${pending.length})`} subtitle="Sin receta, al vender no se descuenta inventario.">
          {pending.map((p) => (
            <RowButton key={p.product_id} onPress={() => go(`recetas/${p.product_id}`)} style={catalogStyles.row}>
              <View style={{ flex: 1, minWidth: 200 }}>
                <T v="strong">{p.name}</T>
                <T v="caption" numberOfLines={2}>{p.missing.slice(0, 4).map((m) => m.text).join(" · ")}{p.missing.length > 4 ? ` y ${p.missing.length - 4} más` : ""}</T>
              </View>
              <Badge tone="warning" label={`Faltan ${p.missing.length}`} />
            </RowButton>
          ))}
        </Section>
      ) : res.data?.data.length ? <Notice tone="success" title="Todas las recetas están completas" /> : null}
      {done.length ? (
        <Section title="Completas">
          {done.map((p) => (
            <RowButton key={p.product_id} onPress={() => go(`recetas/${p.product_id}`)} style={catalogStyles.row}>
              <T v="strong" style={{ flex: 1 }}>{p.name}</T><Badge tone="success" label="Completa" />
            </RowButton>
          ))}
        </Section>
      ) : null}
      {route.id ? <RecipeEditor productId={Number(route.id)} ingredients={ingredients.data ?? []} status={res.data?.data.find((p) => p.product_id === Number(route.id))} onClose={() => go("recetas")} onChanged={res.reload} /> : null}
    </Screen>
  );
}

type Row_ = { ingredient_id: number; quantity: string };

/** Lista de ingredientes con cantidades. El buscador encuentra cualquier insumo, sin importar la página. */
function ItemsEditor({ items, onChange, ingredients, title, hint }: { items: Row_[]; onChange: (rows: Row_[]) => void; ingredients: Ingredient[]; title: string; hint?: string }) {
  const byId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  const available = ingredients.filter((i) => !items.some((r) => r.ingredient_id === i.id));
  return (
    <Stack gap={space.sm}>
      <T v="sub">{title}</T>
      {hint ? <T v="caption">{hint}</T> : null}
      {items.length === 0 ? <T color={c.textMuted}>Sin ingredientes todavía.</T> : null}
      {items.map((r, n) => {
        const ing = byId.get(r.ingredient_id);
        const bad = r.quantity !== "" && !(parseQtyInput(r.quantity) ?? 0);
        return (
          <Row key={r.ingredient_id} wrap gap={space.md}>
            <View style={{ flex: 1, minWidth: 180 }}><T v="strong">{ing?.name ?? "Insumo"}</T>{ing ? <T v="caption">Se mide en {ing.unit}</T> : null}</View>
            <View style={{ width: 160 }}><Field label="Cantidad" compact keyboard="decimal-pad" suffix={ing?.unit} value={r.quantity} onChangeText={(quantity) => onChange(items.map((x, j) => (j === n ? { ...x, quantity } : x)))} error={bad ? "Cantidad no válida" : undefined} /></View>
            <Button size="sm" variant="ghost" label="Quitar" accessibilityLabel={`Quitar ${ing?.name ?? "insumo"}`} onPress={() => onChange(items.filter((_, j) => j !== n))} style={{ alignSelf: "flex-end" }} />
          </Row>
        );
      })}
      <Picker label="Agregar ingrediente" placeholder="Buscar insumo…" value={null} items={available.map((i) => ({ value: i.id, label: i.name, hint: `${i.unit}${i.category?.name ? ` · ${i.category.name}` : ""}` }))}
        onChange={(id) => { if (id) onChange([...items, { ingredient_id: id, quantity: "" }]); }} emptyText="Si no existe, créalo en Inventario → Insumos." />
    </Stack>
  );
}

const toRows = (items: Item[]): Row_[] => items.map((i) => ({ ingredient_id: i.ingredient_id, quantity: String(Number(i.quantity)) }));
const valid = (rows: Row_[]) => rows.every((r) => (parseQtyInput(r.quantity) ?? 0) > 0);
const payload = (rows: Row_[]) => ({ items: rows.map((r) => ({ ingredient_id: r.ingredient_id, quantity: parseQtyInput(r.quantity) })) });

/** Flujo guiado: tamaño → base → sabor → ingredientes → revisión. */
function RecipeEditor({ productId, ingredients, status, onClose, onChanged }: { productId: number; ingredients: Ingredient[]; status?: Status; onClose: () => void; onChanged: () => void }) {
  const { toast, confirm } = useFeedback();
  const res = useResource<Detail>((s) => get(`/recipes/products/${productId}`, undefined, s), [productId]);
  const [sizeId, setSizeId] = useState<number | null>(null);
  const [part, setPart] = useState<"base" | "flavors" | "extras" | "copy" | "review">("base");
  const [flavorId, setFlavorId] = useState<number | null>(null);
  const [rows, setRows] = useState<Row_[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [extraId, setExtraId] = useState<number | null>(null);
  const d = res.data;
  const size = d?.sizes.find((s) => s.id === sizeId) ?? null;
  const usesFlavors = !!size && size.max_flavors > 0 && (d?.flavors.length ?? 0) > 0;
  const flavor = d?.flavors.find((f) => f.id === flavorId) ?? null;
  const extra = size?.extras.find((e) => e.size_extra_id === extraId) ?? null;

  useEffect(() => { if (d && sizeId === null) setSizeId(d.sizes[0]?.id ?? null); }, [d, sizeId]);
  useEffect(() => {
    if (!size || !d) return;
    if (part === "base") setRows(toRows(size.base));
    if (part === "flavors") setRows(flavor ? toRows(flavor.by_size[String(size.id)] ?? []) : []);
    if (part === "extras") setRows(extra ? toRows(extra.items) : []);
    setDirty(false);
  }, [size, part, flavor, extra, d]);

  const guard = async (action: () => void) => {
    if (dirty) {
      const r = await confirm({ title: "Hay cambios sin guardar", body: "Si sigues, se pierden los cambios de esta parte de la receta.", confirmLabel: "Seguir sin guardar", cancelLabel: "Volver" });
      if (!r.ok) return;
    }
    action();
  };
  const change = (next: Row_[]) => { setRows(next); setDirty(true); };
  const save = async () => {
    if (!size || !valid(rows)) { toast("warning", "Revisa las cantidades", "Todas deben ser mayores que cero."); return; }
    setBusy(true);
    try {
      if (part === "base") await put(`/recipes/sizes/${size.id}/base`, payload(rows));
      else if (part === "flavors" && flavor) await put(`/recipes/flavors/${flavor.id}/sizes/${size.id}`, payload(rows));
      else if (part === "extras" && extra) await put(`/recipes/size-extras/${extra.size_extra_id}`, payload(rows));
      toast("success", "Receta guardada"); setDirty(false); await res.reload(); onChanged();
    } catch (e) { toast("danger", "No se pudo guardar la receta", errorMessage(e)); } finally { setBusy(false); }
  };

  const missingHere = status?.missing.filter((m) => m.size_id === sizeId) ?? [];
  return (
    <Sheet visible wide title={d ? `Receta de ${d.product.name}` : "Receta"} onClose={() => void guard(onClose)}
      footer={["base", "flavors", "extras"].includes(part) && (part !== "flavors" || flavor) && (part !== "extras" || extra) ? <Button label="Guardar esta parte" onPress={save} loading={busy} disabled={!dirty} /> : undefined}>
      {res.error ? <ErrorState where="la receta" message={res.error} onRetry={res.reload} /> : !d ? <Loading /> : (
        <>
          <Choice label="1. Tamaño" value={sizeId} onChange={(id) => void guard(() => { setSizeId(id); setFlavorId(null); setExtraId(null); })} options={d.sizes.map((s) => ({ value: s.id, label: s.name }))} />
          {size ? (
            <Choice label="2. ¿Qué parte vas a editar?" value={part} onChange={(p) => void guard(() => setPart(p))} options={[
              { value: "base", label: usesFlavors ? "Base del tamaño" : "Ingredientes", hint: usesFlavors ? "Lo que llevan todas (masa, queso, caja)" : undefined },
              ...(usesFlavors ? [{ value: "flavors" as const, label: "Sabores", hint: "Lo que agrega cada sabor" }] : []),
              ...(size.extras.length ? [{ value: "extras" as const, label: "Extras", hint: "Orilla rellena, extra queso…" }] : []),
              ...(d.sizes.length > 1 ? [{ value: "copy" as const, label: "Copiar a otros tamaños" }] : []),
              { value: "review", label: "Revisión" },
            ]} />
          ) : null}
          {missingHere.length && part !== "review" ? <Notice tone="warning" title={`Falta en ${size?.name}`}>{missingHere.map((m) => m.text).join("\n")}</Notice> : null}
          {size && part === "base" ? <ItemsEditor title={usesFlavors ? `Base de ${size.name}` : `Ingredientes de ${size.name}`} hint={usesFlavors ? "Se descuenta una vez por pizza, sin importar el sabor." : undefined} items={rows} onChange={change} ingredients={ingredients} /> : null}
          {size && part === "flavors" ? (
            <>
              <Choice label="3. Sabor" value={flavorId} onChange={(id) => void guard(() => setFlavorId(id))} options={d.flavors.filter((f) => f.active).map((f) => {
                const has = (f.by_size[String(size.id)] ?? []).length > 0;
                return { value: f.id, label: `${has ? "✓ " : ""}${f.name}`, hint: f.base_only ? "Solo base" : has ? undefined : "Sin ingredientes" };
              })} />
              {flavor ? (flavor.base_only && !rows.length ? (
                <Notice tone="info" title={`${flavor.name} solo lleva la base`}>Si quieres que lleve algo más, agrégalo abajo.</Notice>
              ) : null) : null}
              {flavor ? <ItemsEditor title={`4. Ingredientes de ${flavor.name} (${size.name})`} hint="Además de la base. En mitad y mitad se usa la mitad de cada sabor." items={rows} onChange={change} ingredients={ingredients} /> : <T color={c.textMuted}>Elige un sabor para ver y editar sus ingredientes.</T>}
            </>
          ) : null}
          {size && part === "extras" ? (
            <>
              <Choice label="3. Extra" value={extraId} onChange={(id) => void guard(() => setExtraId(id))} options={size.extras.map((e) => ({ value: e.size_extra_id, label: `${e.items.length ? "✓ " : ""}${e.name}` }))} />
              {extra ? <ItemsEditor title={`Ingredientes de ${extra.name} (${size.name})`} hint={extra.kind === "remove" ? "Los extras para quitar normalmente no llevan ingredientes." : undefined} items={rows} onChange={change} ingredients={ingredients} /> : null}
            </>
          ) : null}
          {size && part === "copy" ? <CopySheet productId={productId} from={size} sizes={d.sizes.filter((s) => s.id !== size.id)} flavors={d.flavors} onDone={async () => { await res.reload(); onChanged(); }} /> : null}
          {size && part === "review" ? <Review detail={d} sizeId={size.id} missing={missingHere} /> : null}
        </>
      )}
    </Sheet>
  );
}

function CopySheet({ productId, from, sizes, flavors, onDone }: { productId: number; from: Detail["sizes"][number]; sizes: Detail["sizes"]; flavors: Detail["flavors"]; onDone: () => Promise<void> }) {
  const { toast, confirm } = useFeedback();
  const [targets, setTargets] = useState<number[]>([]);
  const [factor, setFactor] = useState("1");
  const [includeBase, setIncludeBase] = useState(true);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const n = parseQtyInput(factor);
    if (!targets.length || !n) { toast("warning", "Elige los tamaños y el factor"); return; }
    const r = await confirm({ title: "Copiar receta", body: `La receta de ${from.name} reemplaza la de ${sizes.filter((s) => targets.includes(s.id)).map((s) => s.name).join(", ")}, multiplicada por ${n}.`, confirmLabel: "Copiar receta", tone: "primary" });
    if (!r.ok) return;
    setBusy(true);
    try { await post(`/recipes/products/${productId}/copy`, { from_size_id: from.id, to_size_ids: targets, factor: n, include_base: includeBase, flavor_ids: flavors.map((f) => f.id) }); toast("success", "Receta copiada", "Revisa las cantidades de cada tamaño."); await onDone(); }
    catch (e) { toast("danger", "No se pudo copiar", errorMessage(e)); } finally { setBusy(false); }
  };
  return (
    <Card><Stack>
      <T>Copia la receta de <T v="strong">{from.name}</T> (base y sabores) a otros tamaños, ajustando las cantidades.</T>
      <Stack gap={space.xs}>
        <T v="label">¿A qué tamaños?</T>
        <Rail>{sizes.map((s) => { const on = targets.includes(s.id); return <Button key={s.id} size="sm" variant={on ? "primary" : "secondary"} label={s.name} onPress={() => setTargets(on ? targets.filter((x) => x !== s.id) : [...targets, s.id])} />; })}</Rail>
      </Stack>
      <Field label="Multiplicar cantidades por" hint="Ej. de mediana a grande: 1.3. Igual: 1." keyboard="decimal-pad" value={factor} onChangeText={setFactor} />
      <Toggle label="Incluir la base del tamaño" value={includeBase} onChange={setIncludeBase} />
      <Button label="Copiar receta" onPress={run} loading={busy} />
    </Stack></Card>
  );
}

function Review({ detail, sizeId, missing }: { detail: Detail; sizeId: number; missing: Status["missing"] }) {
  const size = detail.sizes.find((s) => s.id === sizeId)!;
  const line = (items: Item[]) => items.map((i) => `${i.name} ${qty(i.quantity, i.unit)}`).join(" · ") || "—";
  return (
    <Stack>
      {missing.length ? <Notice tone="warning" title="Falta completar">{missing.map((m) => m.text).join("\n")}</Notice> : <Notice tone="success" title={`${size.name} está completo`} />}
      <Card><Stack gap={space.xs}><T v="strong">Base</T><T v="caption">{line(size.base)}</T></Stack></Card>
      {size.max_flavors > 0 ? detail.flavors.filter((f) => f.active).map((f) => (
        <Card key={f.id}><Stack gap={space.xs}>
          <T v="strong">{f.name}</T>
          <T v="caption">Base + {line(f.by_size[String(sizeId)] ?? [])}</T>
        </Stack></Card>
      )) : null}
      {size.extras.map((e) => <T key={e.size_extra_id} v="caption">{e.name}: {line(e.items)}</T>)}
    </Stack>
  );
}
