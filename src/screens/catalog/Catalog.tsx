import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { PhotoEditor } from "./PhotoEditor";
import { api, errorMessage, get, post, put } from "../../api/client";
import type { Zone } from "../../api/types";
import { money, parseMoneyInput, centsToDecimal } from "../../lib/money";
import { useRouter } from "../../session/router";
import { Badge, Button, c, Icon, RowButton, Card, Choice, Empty, ErrorState, Field, Loading, Notice, Picker, radius, Rail, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, useResource, fetchAll } from "../../ui";
import type { ScreenProps } from "../modules";
import { CombosTab } from "./Combos";
import type { AdminCategory, AdminExtra, AdminFlavor, AdminProduct, AdminSize } from "./types";

type Tab = "products" | "combos" | "extras" | "zones" | "categories";

export function CatalogScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const tab = (route.query.tab as Tab) || "products";
  return (
    <Screen title="Menú y precios" subtitle="Lo que se vende en el punto de venta">
      <Choice value={tab} onChange={(t) => go(`menu?tab=${t}`, { replace: true })} options={[
        { value: "products", label: "Productos" }, { value: "combos", label: "Paquetes" }, { value: "extras", label: "Extras" }, { value: "zones", label: "Zonas de envío" }, { value: "categories", label: "Categorías" },
      ]} />
      {tab === "products" ? <ProductsTab productId={route.id ? Number(route.id) : null} /> : null}
      {tab === "combos" ? <CombosTab /> : null}
      {tab === "extras" ? <ExtrasTab /> : null}
      {tab === "zones" ? <ZonesTab /> : null}
      {tab === "categories" ? <CategoriesTab /> : null}
    </Screen>
  );
}

const numOr = (v: string, d = 0) => (v.trim() === "" ? d : Number(v));

function ProductsTab({ productId }: { productId: number | null }) {
  const { go } = useRouter();
  const { toast } = useFeedback();
  const products = useResource<AdminProduct[]>((s) => fetchAll<AdminProduct>("/products", {}, s), []);
  const categories = useResource<{ data: AdminCategory[] }>((s) => get("/product-categories", undefined, s), []);
  const [creating, setCreating] = useState(false);
  const cats = categories.data?.data ?? [];
  const groups = cats.map((cat) => ({ cat, items: (products.data ?? []).filter((p) => p.category_id === cat.id) }));
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Producto nuevo" onPress={() => setCreating(true)} disabled={!cats.length} /></Row>
      {!cats.length && categories.data ? <Notice tone="info" title="Primero crea una categoría">Por ejemplo "Pizzas" o "Bebidas", en la pestaña Categorías.</Notice> : null}
      {products.error ? <ErrorState where="los productos" message={products.error} onRetry={products.reload} /> : !products.data ? <Loading /> : null}
      {groups.map(({ cat, items }) => items.length ? (
        <Section key={cat.id} title={cat.name}>
          {items.map((p) => (
            <RowButton key={p.id} onPress={() => go(`menu/${p.id}?tab=products`)} style={[styles.row, !p.active && { opacity: 0.5 }]}>
              {p.image_url ? <Image source={{ uri: p.image_url }} style={styles.thumb} /> : <View style={[styles.thumb, styles.noThumb]}><T v="sub" color={c.primaryInk}>{p.name.slice(0, 1).toUpperCase()}</T></View>}
              <View style={{ flex: 1, minWidth: 180 }}>
                <T v="strong">{p.name}{!p.active ? " (no se vende)" : ""}</T>
                <T v="caption">{p.sizes.filter((s) => s.active).map((s) => `${s.name} ${money(s.price)}`).join(" · ")}</T>
                {p.flavors.length ? <T v="caption">{p.flavors.filter((f) => f.active).length} sabores</T> : null}
              </View>
            </RowButton>
          ))}
        </Section>
      ) : null)}
      {creating ? <NewProduct categories={cats} onClose={() => setCreating(false)} onSaved={(p) => { setCreating(false); toast("success", "Producto creado", "Ahora arma su receta en Recetas."); void products.reload(); go(`menu/${p.id}?tab=products`); }} /> : null}
      {productId ? <ProductEditor id={productId} categories={cats} onClose={() => go("menu?tab=products")} onChanged={products.reload} /> : null}
    </Stack>
  );
}

type SizeDraft = { name: string; price: string; min: string; max: string; included: string; extraFlavor: string; half: boolean };
const sizeDefaults = (kind: "pizza" | "simple" | "multi"): SizeDraft[] => kind === "pizza"
  ? [{ name: "Chica", price: "", min: "1", max: "2", included: "1", extraFlavor: "0", half: true }, { name: "Mediana", price: "", min: "1", max: "2", included: "1", extraFlavor: "0", half: true }, { name: "Grande", price: "", min: "1", max: "2", included: "1", extraFlavor: "0", half: true }]
  : kind === "multi" ? [{ name: "Orden", price: "", min: "1", max: "3", included: "1", extraFlavor: "0", half: false }] : [{ name: "Única", price: "", min: "0", max: "0", included: "1", extraFlavor: "0", half: false }];

/** Alta guiada: ¿qué es? → tamaños y precios → sabores. */
function NewProduct({ categories, onClose, onSaved }: { categories: AdminCategory[]; onClose: () => void; onSaved: (p: AdminProduct) => void }) {
  const [kind, setKind] = useState<"pizza" | "simple" | "multi">("pizza");
  const [categoryId, setCategoryId] = useState<number | null>(categories[0]?.id ?? null);
  const [name, setName] = useState("");
  const [sizes, setSizes] = useState<SizeDraft[]>(sizeDefaults("pizza"));
  const [flavors, setFlavors] = useState("");
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const errors: Record<string, string> = {};
    if (!name.trim()) errors.name = "Escribe el nombre del producto.";
    if (!categoryId) errors.category_id = "Elige una categoría.";
    sizes.forEach((s, i) => {
      if (!s.name.trim()) errors[`sizes.${i}.name`] = "Escribe el tamaño.";
      if (parseMoneyInput(s.price) === null) errors[`sizes.${i}.price`] = "Escribe el precio.";
    });
    if (kind !== "simple" && !flavors.split(/[\n,]/).some((x) => x.trim())) errors.flavors = "Escribe al menos un sabor.";
    if (Object.keys(errors).length) { f.setErrors(errors); return; }
    setBusy(true);
    try {
      const p = await post<AdminProduct>("/products", {
        category_id: categoryId, name: name.trim(),
        sizes: sizes.map((s) => ({ name: s.name.trim(), price: centsToDecimal(parseMoneyInput(s.price) as number), min_flavors: numOr(s.min), max_flavors: numOr(s.max), included_flavors: Math.max(1, numOr(s.included, 1)), extra_flavor_price: centsToDecimal(parseMoneyInput(s.extraFlavor) ?? 0), allows_half_and_half: s.half })),
        flavors: kind === "simple" ? [] : flavors.split(/[\n,]/).map((x) => x.trim()).filter(Boolean).map((x) => ({ name: x })),
      });
      onSaved(p);
    } catch (e) { if (!f.fromError(e, ["name"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  const setSize = (i: number, patch: Partial<SizeDraft>) => setSizes(sizes.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <Sheet visible wide title="Producto nuevo" onClose={onClose} footer={<Button label="Crear producto" onPress={save} loading={busy} />}>
      <Choice label="1. ¿Qué tipo de producto es?" value={kind} onChange={(k) => { setKind(k); setSizes(sizeDefaults(k)); }} columns options={[
        { value: "pizza", label: "Pizza (tamaños y sabores, mitad y mitad)" }, { value: "multi", label: "Con sabores sin mitad y mitad (alitas, papas)" }, { value: "simple", label: "Sencillo, un solo precio (refresco, postre)" },
      ]} />
      <Row wrap gap={space.md}>
        <Field ref={f.register("name")} label="2. Nombre" required placeholder={kind === "pizza" ? "Pizza tradicional" : kind === "multi" ? "Alitas" : "Refresco 600 ml"} value={name} maxLength={120} onChangeText={setName} error={f.errors.name} />
        <Picker label="Categoría" required value={categoryId} items={categories.map((x) => ({ value: x.id, label: x.name }))} onChange={setCategoryId} error={f.errors.category_id} />
      </Row>
      <Section title="3. Tamaños y precios" subtitle={kind === "simple" ? "Precio de venta (con IVA incluido)." : "Agrega o quita tamaños. Los precios incluyen IVA."}>
        {sizes.map((s, i) => (
          <View key={i} style={styles.box}>
            <Row wrap gap={space.md}>
              <Field label="Tamaño" required value={s.name} maxLength={80} onChangeText={(v) => setSize(i, { name: v })} error={f.errors[`sizes.${i}.name`]} compact />
              <Field label="Precio" required keyboard="decimal-pad" prefix="$" value={s.price} onChangeText={(v) => setSize(i, { price: v })} error={f.errors[`sizes.${i}.price`]} compact />
              {kind !== "simple" ? <Field label="Sabores máx." keyboard="number-pad" value={s.max} onChangeText={(v) => setSize(i, { max: v.replace(/\D/g, "") })} error={f.errors[`sizes.${i}.max_flavors`]} compact /> : null}
              {kind === "multi" ? <Field label="Sabores incluidos" hint="Ej. 24 alitas = 3" keyboard="number-pad" value={s.included} onChangeText={(v) => setSize(i, { included: v.replace(/\D/g, "") })} error={f.errors[`sizes.${i}.included_flavors`]} compact /> : null}
              {kind === "multi" ? <Field label="Cobro por sabor de más" keyboard="decimal-pad" prefix="$" value={s.extraFlavor} onChangeText={(v) => setSize(i, { extraFlavor: v })} compact /> : null}
            </Row>
            {sizes.length > 1 ? <Button size="sm" variant="ghost" label="Quitar tamaño" onPress={() => setSizes(sizes.filter((_, j) => j !== i))} /> : null}
          </View>
        ))}
        {kind !== "simple" ? <Button variant="secondary" label="Agregar tamaño" onPress={() => setSizes([...sizes, { ...sizes[sizes.length - 1], name: "", price: "" }])} /> : null}
        {kind === "pizza" ? <T v="caption">Con 2 sabores se cobra el precio fijo de mitad y mitad (Ajustes del negocio).</T> : null}
      </Section>
      {kind !== "simple" ? <Field error={f.errors.flavors} required label="4. Sabores" hint="Uno por renglón o separados por comas. Puedes agregar más después." multiline value={flavors} onChangeText={setFlavors} placeholder={"Hawaiana\nPepperoni\nMexicana"} /> : null}
      {f.errors.general || f.errors.sizes ? <Notice tone="danger" title="No se pudo crear el producto">{f.errors.general ?? f.errors.sizes}</Notice> : null}
    </Sheet>
  );
}

function ProductEditor({ id, categories, onClose, onChanged }: { id: number; categories: AdminCategory[]; onClose: () => void; onChanged: () => void }) {
  const { toast } = useFeedback();
  const res = useResource<AdminProduct>((s) => get(`/products/${id}`, undefined, s), [id]);
  const extras = useResource<{ data: AdminExtra[] }>((s) => get("/extras", undefined, s), []);
  const [form, setForm] = useState<{ name: string; description: string; category_id: number | null; active: boolean } | null>(null);
  const [size, setSize] = useState<AdminSize | "new" | null>(null);
  const [flavor, setFlavor] = useState<AdminFlavor | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const f = useFieldErrors();
  const p = res.data;
  useEffect(() => { if (p) setForm({ name: p.name, description: p.description ?? "", category_id: p.category_id, active: p.active }); }, [p]);
  const saveProduct = async () => {
    if (!form) return;
    setBusy(true);
    try { await put(`/products/${id}`, { ...form, description: form.description || null }); toast("success", "Producto guardado"); void res.reload(); onChanged(); }
    catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Sheet visible wide title={p?.name ?? "Producto"} onClose={onClose} footer={form ? <Button label="Guardar producto" onPress={saveProduct} loading={busy} /> : undefined}>
      {res.error ? <ErrorState where="el producto" message={res.error} onRetry={res.reload} /> : !p || !form ? <Loading /> : (
        <>
          <PhotoEditor what="el producto" imageUrl={p.image_url} path={`/products/${p.id}/image`} onChanged={() => { void res.reload(); onChanged(); }} />
          <Row wrap gap={space.md}>
            <Field label="Nombre" required value={form.name} maxLength={120} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
            <Picker label="Categoría" value={form.category_id} items={categories.map((x) => ({ value: x.id, label: x.name }))} onChange={(category_id) => setForm({ ...form, category_id })} />
          </Row>
          <Field label="Descripción (opcional)" value={form.description} maxLength={500} onChangeText={(description) => setForm({ ...form, description })} />
          <Toggle label="Se vende" hint="Si lo apagas, desaparece del punto de venta." value={form.active} onChange={(active) => setForm({ ...form, active })} />
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
          <Section title="Tamaños y precios" action={<Button size="sm" variant="secondary" label="Agregar tamaño" onPress={() => setSize("new")} />}>
            {p.sizes.map((s) => (
              <RowButton key={s.id} onPress={() => setSize(s)} style={[styles.row, !s.active && { opacity: 0.5 }]}>
                <View style={{ flex: 1 }}>
                  <T v="strong">{s.name} · {money(s.price)}{!s.active ? " (no se vende)" : ""}</T>
                  <T v="caption">{s.max_flavors ? `${s.min_flavors}–${s.max_flavors} sabores${s.allows_half_and_half ? " · mitad y mitad" : ""}` : "Sin sabores"} · {s.size_extras?.filter((e) => e.active).length ?? 0} extras</T>
                </View>
              </RowButton>
            ))}
          </Section>
          <Section title="Sabores" action={<Button size="sm" variant="secondary" label="Agregar sabor" onPress={() => setFlavor("new")} />}>
            {p.flavors.length ? <Rail rows={2} bleed={space.lg + 4}>{p.flavors.map((fl) => (
              <Pressable key={fl.id} accessibilityRole="button" accessibilityLabel={`Editar ${fl.name}`} onPress={() => setFlavor(fl)} style={({ pressed }) => [styles.chip, styles.flavorChip, !fl.active && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}>
                {fl.image_url ? <Image source={{ uri: fl.image_url }} style={styles.flavorThumb} /> : <View style={[styles.flavorThumb, styles.noThumb]}><Icon name="image-outline" size={16} color={c.textSubtle} /></View>}
                <View><T v="strong">{fl.name}</T>{fl.base_only ? <T v="caption">Solo base</T> : null}</View>
              </Pressable>
            ))}</Rail> : <T color={c.textMuted}>Este producto no tiene sabores.</T>}
          </Section>
        </>
      )}
      {size && p ? <SizeSheet productId={p.id} size={size === "new" ? null : size} extras={extras.data?.data ?? []} onClose={() => setSize(null)} onSaved={() => { setSize(null); toast("success", "Tamaño guardado"); void res.reload(); onChanged(); }} /> : null}
      {flavor && p ? <FlavorSheet productId={p.id} flavor={flavor === "new" ? null : flavor} onClose={() => setFlavor(null)} onPhoto={() => { void res.reload(); onChanged(); }} onSaved={() => { setFlavor(null); toast("success", "Sabor guardado"); void res.reload(); onChanged(); }} /> : null}
    </Sheet>
  );
}

function SizeSheet({ productId, size, extras, onClose, onSaved }: { productId: number; size: AdminSize | null; extras: AdminExtra[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ name: size?.name ?? "", price: size ? String(Number(size.price)) : "", min: String(size?.min_flavors ?? 1), max: String(size?.max_flavors ?? 1), included: String(size?.included_flavors ?? 1), extraFlavor: size ? String(Number(size.extra_flavor_price)) : "0", half: size?.allows_half_and_half ?? false, active: size?.active ?? true });
  const [chosen, setChosen] = useState<Record<number, string>>(Object.fromEntries((size?.size_extras ?? []).filter((e) => e.active).map((e) => [e.extra_id, String(Number(e.price))])));
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const price = parseMoneyInput(form.price);
    if (price === null || !form.name.trim()) { f.setErrors({ ...(price === null ? { price: "Escribe el precio." } : {}), ...(!form.name.trim() ? { name: "Escribe el tamaño." } : {}) }); return; }
    setBusy(true);
    const body = { name: form.name.trim(), price: centsToDecimal(price), min_flavors: numOr(form.min), max_flavors: numOr(form.max), included_flavors: Math.max(1, numOr(form.included, 1)), extra_flavor_price: centsToDecimal(parseMoneyInput(form.extraFlavor) ?? 0), allows_half_and_half: form.half, ...(size ? { active: form.active } : {}) };
    try {
      const saved = size ? await put<AdminSize>(`/sizes/${size.id}`, body) : await post<AdminSize>(`/products/${productId}/sizes`, body);
      await put(`/sizes/${saved.id}/extras`, { extras: Object.entries(chosen).map(([extra_id, p]) => ({ extra_id: Number(extra_id), price: centsToDecimal(parseMoneyInput(p) ?? 0) })) });
      onSaved();
    } catch (e) { if (!f.fromError(e, ["name", "price", "min_flavors", "max_flavors"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  const active = extras.filter((e) => e.active);
  return (
    <Sheet visible wide title={size ? `Tamaño ${size.name}` : "Tamaño nuevo"} onClose={onClose} footer={<Button label="Guardar tamaño" onPress={save} loading={busy} />}>
      <Row wrap gap={space.md}>
        <Field ref={f.register("name")} label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
        <Field ref={f.register("price")} label="Precio" required keyboard="decimal-pad" prefix="$" value={form.price} onChangeText={(price) => setForm({ ...form, price })} error={f.errors.price} />
      </Row>
      <Row wrap gap={space.md}>
        <Field label="Sabores mínimo" compact keyboard="number-pad" value={form.min} onChangeText={(min) => setForm({ ...form, min: min.replace(/\D/g, "") })} error={f.errors.min_flavors} />
        <Field label="Sabores máximo" compact keyboard="number-pad" value={form.max} onChangeText={(max) => setForm({ ...form, max: max.replace(/\D/g, "") })} error={f.errors.max_flavors} hint="0 = no lleva sabor" />
        <Field label="Sabores incluidos en el precio" compact keyboard="number-pad" value={form.included} onChangeText={(included) => setForm({ ...form, included: included.replace(/\D/g, "") })} error={f.errors.included_flavors} hint="Ej. 24 alitas = 3 sabores" />
        <Field label="Cobro por sabor de más" compact keyboard="decimal-pad" prefix="$" value={form.extraFlavor} onChangeText={(extraFlavor) => setForm({ ...form, extraFlavor })} hint="Cada sabor después de los incluidos. No aplica en mitad y mitad." />
      </Row>
      <Toggle label="Permite mitad y mitad" hint="Con más de 1 sabor cobra el precio fijo de mitad y mitad (en Ajustes del negocio)." value={form.half} onChange={(half) => setForm({ ...form, half })} />
      {size ? <Toggle label="Se vende" value={form.active} onChange={(a) => setForm({ ...form, active: a })} /> : null}
      <Section title="Extras de este tamaño" subtitle="Marca los que se ofrecen y su precio (0 = sin costo).">
        {!active.length ? <T color={c.textMuted}>No hay extras. Créalos en la pestaña Extras.</T> : active.map((e) => {
          const on = e.id in chosen;
          return (
            <Row key={e.id} wrap gap={space.md}>
              <View style={{ flex: 1, minWidth: 200 }}><Toggle label={e.name} hint={e.kind === "add" ? "Agregar" : e.kind === "remove" ? "Quitar" : "Indicación"} value={on}
                onChange={(v) => setChosen((cur) => { const n = { ...cur }; if (v) n[e.id] = "0"; else delete n[e.id]; return n; })} /></View>
              {on ? <Field label="Precio" compact keyboard="decimal-pad" prefix="$" value={chosen[e.id]} onChangeText={(p) => setChosen({ ...chosen, [e.id]: p })} /> : null}
            </Row>
          );
        })}
      </Section>
      {f.errors.general || f.errors.extras ? <Notice tone="danger" title="No se pudo guardar el tamaño">{f.errors.general ?? f.errors.extras}</Notice> : null}
    </Sheet>
  );
}

function FlavorSheet({ productId, flavor, onClose, onSaved, onPhoto }: { productId: number; flavor: AdminFlavor | null; onClose: () => void; onSaved: () => void; onPhoto: () => void }) {
  const [form, setForm] = useState({ name: flavor?.name ?? "", description: flavor?.description ?? "", base_only: flavor?.base_only ?? false, active: flavor?.active ?? true });
  const f = useFieldErrors();
  const save = async () => {
    try {
      const body = { ...form, description: form.description || null };
      if (flavor) await put(`/flavors/${flavor.id}`, body); else await post(`/products/${productId}/flavors`, { name: body.name, description: body.description, base_only: body.base_only });
      onSaved();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); }
  };
  return (
    <Sheet visible title={flavor ? `Sabor ${flavor.name}` : "Sabor nuevo"} onClose={onClose} footer={<Button label="Guardar sabor" onPress={save} />}>
      {flavor ? <PhotoEditor what="la especialidad" imageUrl={flavor.image_url ?? null} path={`/flavors/${flavor.id}/image`} onChanged={onPhoto} />
        : <T v="caption">Después de guardarla podrás agregarle foto.</T>}
      <Field label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
      <Field label="Descripción (opcional)" hint="Lo que lleva, para que el cliente la reconozca. Se ve al elegirla." value={form.description} maxLength={255} onChangeText={(description) => setForm({ ...form, description })} />
      <Toggle label="Solo lleva la base" hint="Ej. pizza de queso: no tiene ingredientes propios, usa la receta base del tamaño." value={form.base_only} onChange={(base_only) => setForm({ ...form, base_only })} />
      {flavor ? <Toggle label="Se vende" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
      {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
    </Sheet>
  );
}

function ExtrasTab() {
  const { toast } = useFeedback();
  const res = useResource<{ data: AdminExtra[] }>((s) => get("/extras", undefined, s), []);
  const [edit, setEdit] = useState<AdminExtra | "new" | null>(null);
  const [form, setForm] = useState({ name: "", kind: "add" as AdminExtra["kind"], active: true });
  const f = useFieldErrors();
  const open = (e: AdminExtra | "new") => { setEdit(e); f.clear(); setForm(e === "new" ? { name: "", kind: "add", active: true } : { name: e.name, kind: e.kind, active: e.active }); };
  const save = async () => {
    try {
      if (edit === "new") await post("/extras", { name: form.name.trim(), kind: form.kind }); else if (edit) await put(`/extras/${edit.id}`, form);
      setEdit(null); toast("success", "Extra guardado"); void res.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); }
  };
  const kindLabel = { add: "Agregar (ej. orilla rellena)", remove: "Quitar (ej. sin cebolla)", note: "Indicación (ej. bien dorada)" };
  return (
    <Stack>
      <T color={c.textMuted}>Los extras se activan y se les pone precio en cada tamaño (Productos → tamaño).</T>
      <Row><View style={{ flex: 1 }} /><Button label="Extra nuevo" onPress={() => open("new")} /></Row>
      {res.error ? <ErrorState where="los extras" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : !res.data.data.length ? <Empty title="Sin extras" /> : res.data.data.map((e) => (
        <RowButton key={e.id} onPress={() => open(e)} style={[styles.row, !e.active && { opacity: 0.5 }]}>
          <T v="strong" style={{ flex: 1 }}>{e.name}</T><Badge label={e.kind === "add" ? "Agregar" : e.kind === "remove" ? "Quitar" : "Indicación"} />
        </RowButton>
      ))}
      {edit ? (
        <Sheet visible title={edit === "new" ? "Extra nuevo" : `Editar ${edit.name}`} onClose={() => setEdit(null)} footer={<Button label="Guardar extra" onPress={save} />}>
          <Field label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          <Choice label="Tipo" columns value={form.kind} onChange={(kind) => setForm({ ...form, kind })} options={(["add", "remove", "note"] as const).map((k) => ({ value: k, label: kindLabel[k] }))} />
          {edit !== "new" ? <Toggle label="Activo" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}

function ZonesTab() {
  const { toast } = useFeedback();
  const res = useResource<{ data: Zone[] }>((s) => get("/delivery-zones", undefined, s), []);
  const [edit, setEdit] = useState<Zone | "new" | null>(null);
  const [form, setForm] = useState({ name: "", fee: "", active: true });
  const f = useFieldErrors();
  const open = (z: Zone | "new") => { setEdit(z); f.clear(); setForm(z === "new" ? { name: "", fee: "", active: true } : { name: z.name, fee: String(Number(z.fee)), active: z.active !== false }); };
  const save = async () => {
    const fee = parseMoneyInput(form.fee);
    if (fee === null) { f.setErrors({ fee: "Escribe el costo de envío (puede ser 0)." }); return; }
    try {
      const body = { name: form.name.trim(), fee: centsToDecimal(fee), ...(edit !== "new" ? { active: form.active } : {}) };
      if (edit === "new") await post("/delivery-zones", body); else if (edit) await put(`/delivery-zones/${edit.id}`, body);
      setEdit(null); toast("success", "Zona guardada"); void res.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Zona nueva" onPress={() => open("new")} /></Row>
      {res.error ? <ErrorState where="las zonas" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : !res.data.data.length ? <Empty title="Sin zonas de envío">Crea zonas (colonias o rangos) con su costo de envío.</Empty> : res.data.data.map((z) => (
        <RowButton key={z.id} onPress={() => open(z)} style={[styles.row, z.active === false && { opacity: 0.5 }]}>
          <T v="strong" style={{ flex: 1 }}>{z.name}</T><T tabular>{money(z.fee)}</T>
        </RowButton>
      ))}
      {edit ? (
        <Sheet visible title={edit === "new" ? "Zona nueva" : `Editar ${edit.name}`} onClose={() => setEdit(null)} footer={<Button label="Guardar zona" onPress={save} />}>
          <Field label="Nombre" required placeholder="Ej. Centro" value={form.name} maxLength={100} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          <Field label="Costo de envío" required keyboard="decimal-pad" prefix="$" value={form.fee} onChangeText={(fee) => setForm({ ...form, fee })} error={f.errors.fee} />
          {edit !== "new" ? <Toggle label="Activa" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}

function CategoriesTab() {
  const { toast } = useFeedback();
  const res = useResource<{ data: AdminCategory[] }>((s) => get("/product-categories", undefined, s), []);
  const [edit, setEdit] = useState<AdminCategory | "new" | null>(null);
  const [form, setForm] = useState({ name: "", sort_order: "0", active: true });
  const f = useFieldErrors();
  const open = (x: AdminCategory | "new") => { setEdit(x); f.clear(); setForm(x === "new" ? { name: "", sort_order: String(res.data?.data.length ?? 0), active: true } : { name: x.name, sort_order: String(x.sort_order), active: x.active }); };
  const save = async () => {
    try {
      const body = { name: form.name.trim(), sort_order: Number(form.sort_order || 0), ...(edit !== "new" ? { active: form.active } : {}) };
      if (edit === "new") await post("/product-categories", body); else if (edit) await put(`/product-categories/${edit.id}`, body);
      setEdit(null); toast("success", "Categoría guardada"); void res.reload();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Categoría nueva" onPress={() => open("new")} /></Row>
      {res.error ? <ErrorState where="las categorías" message={res.error} onRetry={res.reload} /> : !res.data ? <Loading /> : !res.data.data.length ? <Empty title="Sin categorías">Crea categorías como "Pizzas", "Bebidas" o "Postres".</Empty> : res.data.data.map((x) => (
        <RowButton key={x.id} onPress={() => open(x)} style={[styles.row, !x.active && { opacity: 0.5 }]}>
          <T v="strong" style={{ flex: 1 }}>{x.name}</T><T v="caption">{x.products_count ?? 0} productos · orden {x.sort_order}</T>
        </RowButton>
      ))}
      {edit ? (
        <Sheet visible title={edit === "new" ? "Categoría nueva" : `Editar ${edit.name}`} onClose={() => setEdit(null)} footer={<Button label="Guardar categoría" onPress={save} />}>
          <Field label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          <Field label="Orden en el punto de venta" hint="Las de número menor salen primero." keyboard="number-pad" value={form.sort_order} onChangeText={(v) => setForm({ ...form, sort_order: v.replace(/\D/g, "") })} />
          {edit !== "new" ? <Toggle label="Se muestra en el punto de venta" value={form.active} onChange={(active) => setForm({ ...form, active })} /> : null}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}

export const catalogStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md, padding: space.md, borderRadius: radius.lg },
  thumb: { width: 48, height: 48, borderRadius: radius.md },
  noThumb: { backgroundColor: c.muted, alignItems: "center", justifyContent: "center" },
});
const styles = StyleSheet.create({
  row: catalogStyles.row,
  thumb: catalogStyles.thumb,
  box: { gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.raised },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: c.raised, minHeight: 44, justifyContent: "center" },
  flavorChip: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: 6 },
  flavorThumb: { width: 40, height: 40, borderRadius: 8 },
  noThumb: { backgroundColor: c.muted, alignItems: "center", justifyContent: "center" },
});
