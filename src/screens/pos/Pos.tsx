import { useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import type { PosCatalog, PosCombo, PosProduct } from "../../api/types";
import { money, toCents } from "../../lib/money";
import { cartProblems, describeLine, indexCatalog, isCustomizable, lineKey, lineTotal, totals, type CartLine, type ComboLine, type Index, type ProductLine } from "../../pos/cart";
import { cachedCatalog, fetchCatalog } from "../../pos/catalogCache";
import { comboHint, countInCart, menuSections, normalize, productHint, type MenuFilter, type MenuHit } from "../../pos/menu";
import { resetDraft, updateDraft, useCart } from "../../pos/store";
import { Button, c, Empty, ErrorState, Field, grid as gridFor, Icon, Loading, Notice, radius, Rail, Row, Sheet, space, Stack, T, useCompact, useFeedback, useResource } from "../../ui";
import { brandGradient, kbd, useFill, webOnly } from "../../ui/theme";
import { Stepper, ComboSheet, ProductSheet, type ProductStart } from "./ProductSheet";
import { DeliveryStep, DoneStep, PaymentStep } from "./Checkout";

const fromPrice = (p: PosProduct) => Math.min(...p.sizes.map((s) => toCents(s.price)));

export function PosScreen() {
  const cached = useMemo(cachedCatalog, []);
  const catalog = useResource<PosCatalog>((signal) => fetchCatalog(signal), []);
  const data = catalog.data ?? cached;
  const step = useCart((s) => s.step);

  if (!data) {
    if (catalog.error) return <View style={styles.pad}><ErrorState where="el menú" message={catalog.error} onRetry={catalog.reload} /></View>;
    return <Loading label="Cargando el menú…" />;
  }
  const index = indexCatalog(data);
  return (
    <View style={styles.fill}>
      {catalog.error && cached ? <View style={styles.banner}><Notice tone="warning" title="Usando el menú guardado en este equipo">{"No se pudo actualizar el menú. Los precios se confirman al registrar el pedido."}</Notice></View> : null}
      <Steps />
      {step === "order" ? <OrderStep catalog={data} index={index} /> : null}
      {step === "delivery" ? <DeliveryStep catalog={data} index={index} /> : null}
      {step === "payment" ? <PaymentStep catalog={data} index={index} onCatalogStale={catalog.reload} /> : null}
      {step === "done" ? <DoneStep /> : null}
    </View>
  );
}

function Steps() {
  const step = useCart((s) => s.step);
  const lines = useCart((s) => s.lines.length);
  const steps = [{ key: "order", label: "1. Pedido" }, { key: "delivery", label: "2. Entrega" }, { key: "payment", label: "3. Cobro" }, { key: "done", label: "4. Listo" }] as const;
  const at = steps.findIndex((s) => s.key === step);
  return (
    <View style={styles.steps} accessibilityRole="progressbar" accessibilityLabel={`Paso ${at + 1} de 4`}>
      {steps.map((s, i) => {
        const reachable = s.key !== "done" && i < at && step !== "done" && lines > 0;
        return (
          <Pressable key={s.key} disabled={!reachable} onPress={() => updateDraft({ step: s.key })} accessibilityRole="button" accessibilityLabel={s.label} accessibilityState={{ selected: i === at, disabled: !reachable }}
            style={({ pressed }) => [styles.stepItem, pressed && { opacity: 0.6 }]}>
            <View style={[styles.stepBar, i <= at && styles.stepBarOn]} />
            <Row gap={4} style={{ justifyContent: "center" }}>
              {i < at ? <Icon name="checkmark-circle" size={16} color={c.primaryInk} /> : null}
              <T v="label" color={i === at ? c.text : i < at ? c.textMuted : c.textSubtle} numberOfLines={1} style={i === at ? { fontWeight: "700" } : undefined}>{s.label.replace(/^\d\. /, "")}</T>
            </Row>
          </Pressable>
        );
      })}
    </View>
  );
}

function OrderStep({ catalog, index }: { catalog: PosCatalog; index: Index }) {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const lines = useCart((s) => s.lines);
  const uncertain = useCart((s) => s.uncertain);
  const { toast, confirm } = useFeedback();
  const [category, setCategory] = useState<MenuFilter>("all");
  const [search, setSearch] = useState("");
  const [gridWidth, setGridWidth] = useState(0);
  const [product, setProduct] = useState<PosProduct | null>(null);
  const [start, setStart] = useState<ProductStart | null>(null);
  const [combo, setCombo] = useState<PosCombo | null>(null);
  const [editing, setEditing] = useState<CartLine | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const combos = catalog.combos;
  const compact = useCompact();
  const q = normalize(search);
  const sections = menuSections(catalog, category, search);
  const inCart = countInCart(lines);

  const blocked = () => {
    if (!uncertain) return false;
    toast("warning", "Primero termina el cobro anterior", "No sabemos si el último pedido se registró. Ve a Cobro y toca Reintentar.");
    return true;
  };
  /** Guarda lo armado. Al cambiar una línea, la primera ocupa su lugar y las demás (piezas distintas) quedan junto a ella. */
  const addLines = (added: CartLine[]) => {
    if (blocked()) return;
    const [line] = added;
    updateDraft((s) => ({ lines: s.lines.some((l) => l.key === line.key) ? s.lines.flatMap((l) => (l.key === line.key ? added : [l])) : [...s.lines, ...added] }));
    toast("success", editing ? "Producto actualizado" : "Agregado al pedido", line.kind === "product" ? `${added.reduce((n, l) => n + l.quantity, 0)} × ${line.productName} ${line.sizeName}` : line.name);
    setProduct(null); setCombo(null); setEditing(null); setSearch("");
  };
  const tapProduct = ({ product: p, flavors }: MenuHit) => {
    if (blocked()) return;
    const only = p.sizes.length === 1 ? p.sizes[0] : null;
    // Producto simple (ej. refresco): se agrega directo, sin preguntas.
    if (only && only.max_flavors === 0 && only.extras.length === 0) {
      const same = lines.find((l): l is ProductLine => l.kind === "product" && l.sizeId === only.id && !l.flavors.length && !l.extras.length && !l.notes.trim());
      if (same && same.quantity < 99) { addLines([{ ...same, quantity: same.quantity + 1 }]); return; }
      addLines([{ key: lineKey(), kind: "product", productId: p.id, productName: p.name, sizeId: only.id, sizeName: only.name, quantity: 1, flavors: [], extras: [], notes: "" }]);
      return;
    }
    setEditing(null); setStart(flavors.length === 1 ? { flavors } : null); setProduct(p);
  };
  const open = (line: CartLine, change: boolean) => {
    if (blocked()) return;
    setCartOpen(false);
    setEditing(change ? line : null);
    setStart(!change && line.kind === "product" ? { sizeId: line.sizeId } : null);
    if (line.kind === "product") setProduct(catalog.categories.flatMap((x) => x.products).find((p) => p.id === line.productId) ?? null);
    else setCombo(combos.find((cb) => cb.id === line.comboId) ?? null);
  };
  const repeat = (line: CartLine) => {
    if (blocked()) return;
    updateDraft((s) => ({ lines: s.lines.flatMap((l) => (l.key === line.key ? [l, { ...l, key: lineKey() }] : [l])) }));
  };
  const discard = async () => {
    const r = await confirm({ title: "Descartar el pedido", body: `Se quitarán ${lines.length} productos del pedido en curso.`, confirmLabel: "Descartar pedido", cancelLabel: "Conservar" });
    if (r.ok) { resetDraft(); setCartOpen(false); }
  };

  const tileWidth = gridWidth > 0 ? gridFor(gridWidth, 160, space.sm, 6).item : 160;
  // "Todo" y la búsqueda usan tarjetas bajas para que el menú completo quepa con poco desplazamiento.
  const dense = category === "all" || !!q;
  const rowWidth = gridFor(gridWidth || 540, 260, space.sm, 4).item;
  const tilesOf = (section: (typeof sections)[number], layout: { width: number; row?: boolean }) => [
    ...section.hits.map((hit) => {
      const p = hit.product;
      return <Tile key={p.id} {...layout} title={p.name} price={p.sizes.length > 1 ? `Desde ${money(fromPrice(p))}` : money(p.sizes[0].price)} image={p.image_url} count={inCart.products.get(p.id)}
        hint={hit.flavors.length ? `Con ${hit.flavors.map((f) => f.name).join(", ")}` : productHint(p)} onPress={() => tapProduct(hit)} />;
    }),
    ...section.combos.map((cb) => (
      <Tile key={`c${cb.id}`} {...layout} title={cb.name} price={cb.available_today ? money(cb.price) : "No disponible hoy"} hint={comboHint(cb)} image={cb.image_url} count={inCart.combos.get(cb.id)} disabled={!cb.available_today}
        onPress={() => { if (!blocked()) { setEditing(null); setCombo(cb); } }} />
    )),
  ];
  const grid = (
    <ScrollView style={styles.fill} contentContainerStyle={styles.gridContent} keyboardShouldPersistTaps="handled">
      <Field label="Buscar producto o sabor" search value={search} onChangeText={setSearch} placeholder="Buscar producto o sabor" returnKeyType="search" />
      {!q ? (
        <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          <Tab label="Todo" active={category === "all"} onPress={() => setCategory("all")} />
          {catalog.categories.filter((cat) => cat.products.length > 0).map((cat) => <Tab key={cat.id} label={cat.name} active={category === cat.id} onPress={() => setCategory(cat.id)} />)}
          {combos.length ? <Tab label="Paquetes" active={category === "combos"} onPress={() => setCategory("combos")} /> : null}
        </ScrollView>
      ) : null}
      {catalog.categories.length === 0 && combos.length === 0 ? <Empty title="El menú está vacío">Un administrador debe agregar productos en "Menú y precios".</Empty> : null}
      {q && sections.length === 0 ? <Empty title={`No hay productos con "${search}"`}>Revisa cómo lo escribiste o busca por otra palabra.</Empty> : null}
      {/* Las secciones cortas (una pizza, un cono) comparten renglón; en el teléfono cada una se desliza a los lados. */}
      <View style={styles.sections} onLayout={(e) => setGridWidth(e.nativeEvent.layout.width)}>
        {sections.map((section) => {
          const n = section.hits.length + section.combos.length;
          const width = !dense ? tileWidth : !compact ? rowWidth : n === 1 ? gridWidth : Math.min(gridWidth - 40, 300);
          const tiles = tilesOf(section, { width, row: dense });
          return (
            <View key={section.key} style={[styles.section, dense && !compact ? { maxWidth: "100%", width: n * width + (n - 1) * space.sm } : styles.sectionFull]}>
              <T v="sub" accessibilityRole="header">{section.title}</T>
              {dense ? <Rail bleed={space.md} rows={n > 6 ? 3 : 2}>{tiles}</Rail> : <View style={styles.grid}>{tiles}</View>}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );

  const cart = <CartPanel index={index} onEdit={(l) => open(l, true)} onAnother={(l) => open(l, false)} onRepeat={repeat} onDiscard={discard} />;

  return (
    <View style={[styles.fill, wide && styles.row]}>
      {grid}
      {wide ? <View style={styles.side}>{cart}</View> : (
        lines.length > 0 ? (
          <View style={styles.bottomBar}>
            <Button size="lg" full label={`Ver pedido (${lines.reduce((n, l) => n + l.quantity, 0)}) · ${money(totals(lines, index).subtotal)}`} onPress={() => setCartOpen(true)} />
          </View>
        ) : null
      )}
      <Sheet visible={cartOpen && !wide} title="Pedido en curso" onClose={() => setCartOpen(false)}>{cart}</Sheet>
      <ProductSheet product={product} start={start} editing={editing?.kind === "product" ? (editing as ProductLine) : null} index={index} onClose={() => { setProduct(null); setEditing(null); }} onSave={addLines} />
      <ComboSheet combo={combo} editing={editing?.kind === "combo" ? (editing as ComboLine) : null} index={index} onClose={() => { setCombo(null); setEditing(null); }} onSave={(line) => addLines([line])} />
    </View>
  );
}

export function CartPanel({ index, onEdit, onAnother, onRepeat, onDiscard, readOnly }: { index: Index; onEdit?: (l: CartLine) => void; /** Otro del mismo, pero eligiendo de nuevo. */ onAnother?: (l: CartLine) => void; onRepeat?: (l: CartLine) => void; onDiscard?: () => void; readOnly?: boolean }) {
  const lines = useCart((s) => s.lines);
  const problems = cartProblems(lines, index);
  const t = totals(lines, index);
  const setQty = (key: string, quantity: number) => updateDraft((s) => ({ lines: s.lines.map((l) => (l.key === key && l.kind === "product" ? { ...l, quantity } : l)) }));
  const removeLine = (key: string) => updateDraft((s) => ({ lines: s.lines.filter((l) => l.key !== key) }));
  const fill = useFill();
  /** Línea a la que se le pidió "otra" y falta saber si va igual o diferente. */
  const [asking, setAsking] = useState<string | null>(null);
  const canDiffer = (line: CartLine) => {
    if (!onAnother) return false;
    if (line.kind === "combo") return true;
    const entry = index.sizes.get(line.sizeId);
    return !!entry && isCustomizable(entry.product, entry.size);
  };
  const changeQty = (line: ProductLine, n: number) => { if (n > line.quantity && canDiffer(line)) setAsking(line.key); else { setAsking(null); setQty(line.key, n); } };
  const same = (line: CartLine) => { setAsking(null); if (line.kind === "product") setQty(line.key, line.quantity + 1); else onRepeat?.(line); };
  if (!lines.length) return <Empty title="El pedido está vacío" icon="cart-outline">Toca un producto del menú para agregarlo.</Empty>;
  return (
    <Stack gap={space.md} style={styles.fill}>
      <ScrollView style={styles.fill} contentContainerStyle={{ gap: space.sm }}>
        {lines.map((line) => (
          <View key={line.key} style={[styles.line, { backgroundColor: fill }]}>
            <Row>
              <T v="strong" style={styles.fill}>{line.kind === "product" ? `${line.productName} ${line.sizeName}` : line.name}</T>
              <T v="strong" tabular>{money(lineTotal(line, index))}</T>
            </Row>
            {describeLine(line) ? <T v="caption">{describeLine(line)}</T> : null}
            {!readOnly ? (
              <Row wrap gap={space.sm}>
                {line.kind === "product" ? <Stepper value={line.quantity} onChange={(n) => changeQty(line, n)} label={line.productName} /> : null}
                <View style={styles.fill} />
                {onRepeat && line.kind === "combo" ? <Button size="sm" variant="ghost" label="Agregar otro" accessibilityLabel={`Agregar otro ${line.name}`} onPress={() => setAsking(line.key)} /> : null}
                {onEdit ? <Button size="sm" variant="ghost" label="Cambiar" accessibilityLabel={`Cambiar ${line.kind === "product" ? line.productName : line.name}`} onPress={() => onEdit(line)} /> : null}
                <Button size="sm" variant="ghost" label="Quitar" accessibilityLabel={`Quitar ${line.kind === "product" ? line.productName : line.name}`} onPress={() => removeLine(line.key)} />
              </Row>
            ) : null}
            {asking === line.key ? (
              <View style={styles.ask} accessibilityLiveRegion="polite">
                <T v="label">{line.kind === "combo" ? "¿Cómo va el otro paquete?" : "¿Cómo va la otra pieza?"}</T>
                <Row wrap gap={space.sm}>
                  <Button size="sm" label="Igual" onPress={() => same(line)} />
                  <Button size="sm" variant="secondary" label={line.kind === "product" && line.flavors.length ? "Con otro sabor" : "Diferente"} onPress={() => { setAsking(null); onAnother?.(line); }} />
                  <Button size="sm" variant="ghost" label="Cancelar" onPress={() => setAsking(null)} />
                </Row>
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      {problems.length ? <Notice tone="warning" title="Revisa el pedido">{problems.join("\n")}</Notice> : null}
      <View style={styles.total}><T v="sub">Total</T><T v="big" tabular>{money(t.subtotal)}</T></View>
      {!readOnly ? (
        <Stack gap={space.sm}>
          <Button size="lg" label="Continuar a la entrega" disabled={problems.length > 0} onPress={() => updateDraft({ step: "delivery" })} />
          {onDiscard ? <Button variant="ghost" label="Descartar pedido" onPress={onDiscard} /> : null}
        </Stack>
      ) : null}
    </Stack>
  );
}

function Tab({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={onPress} style={({ focused, pressed }: { pressed: boolean; focused?: boolean }) => [styles.tab, active && styles.tabActive, pressed && { opacity: 0.75 }, focused && kbd() && { borderColor: c.focus }]}>
      <T v="label" color={active ? c.onPrimary : c.text}>{label}</T>
    </Pressable>
  );
}

type TileProps = { title: string; price: string; hint?: string; image: string | null; count?: number; onPress: () => void; disabled?: boolean; width: number; /** Tarjeta baja, con la foto a la izquierda. */ row?: boolean };

function Tile({ title, price, hint, image, count, onPress, disabled, width, row }: TileProps) {
  const photo = [styles.image, row && styles.imageRow];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={[title, price, hint, count ? `${count} en el pedido` : ""].filter(Boolean).join(", ")} disabled={disabled} onPress={onPress}
      style={({ pressed, hovered, focused }: { pressed: boolean; hovered?: boolean; focused?: boolean }) => [styles.tile, { width }, row && styles.tileRow, count ? styles.tileInCart : null, (pressed || hovered) && styles.tileHover, pressed && styles.tilePressed, focused && kbd() && { borderColor: c.focus }, disabled && { opacity: 0.4 }]}>
      {image ? <Image source={{ uri: image }} style={photo} resizeMode="cover" /> : <View style={[photo, styles.noImage]}><T v="title" color={c.primaryInk}>{title.slice(0, 1).toUpperCase()}</T></View>}
      <View style={[styles.tileText, row && styles.tileTextRow]}>
        <View style={styles.tileInfo}>
          <T v="strong" numberOfLines={2}>{title}</T>
          {hint ? <T v="caption" numberOfLines={row ? 2 : 3}>{hint}</T> : null}
        </View>
        <Row gap={space.sm}>
          <T v="label" color={disabled ? c.textMuted : c.accentInk} tabular style={styles.fill}>{price}</T>
          {disabled ? null : <View style={styles.add}><Icon name="add" size={20} color={c.onPrimary} /></View>}
        </Row>
      </View>
      {count ? <View style={styles.count}><T v="label" color={c.onPrimary} tabular>{count}</T></View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  pad: { padding: space.lg },
  row: { flexDirection: "row" },
  banner: { padding: space.md, paddingBottom: 0 },
  steps: { flexDirection: "row", gap: 6, paddingHorizontal: space.md, paddingTop: space.md },
  stepItem: { flex: 1, minHeight: 40, gap: 6, paddingHorizontal: 2 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: c.raised },
  stepBarOn: { backgroundColor: c.primary },
  gridContent: { padding: space.md, gap: space.md, paddingBottom: 120 },
  tabs: { gap: space.sm, paddingVertical: 2 },
  tab: { minHeight: 42, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 2, borderColor: "transparent", backgroundColor: c.surface },
  tabActive: { backgroundColor: c.primary },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  sections: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm, rowGap: space.lg },
  section: { gap: space.sm },
  sectionFull: { width: "100%" },
  tile: { borderRadius: radius.lg, borderWidth: 2, borderColor: "transparent", backgroundColor: c.surface, overflow: "hidden" },
  tileHover: { backgroundColor: c.raised },
  tilePressed: { transform: [{ scale: 0.97 }] },
  tileRow: { flexDirection: "row" },
  tileInCart: { borderColor: c.primary },
  tileText: { flex: 1, gap: space.sm, padding: space.md, paddingTop: space.sm, justifyContent: "space-between" },
  tileTextRow: { gap: 2, paddingVertical: space.sm },
  tileInfo: { gap: 2 },
  count: { position: "absolute", top: 6, right: 6, minWidth: 28, height: 28, paddingHorizontal: 6, borderRadius: 14, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
  add: { width: 30, height: 30, borderRadius: 15, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", ...webOnly({ backgroundImage: brandGradient } as object) },
  image: { width: "100%", aspectRatio: 4 / 3, backgroundColor: c.raised },
  imageRow: { width: 84, height: "auto", minHeight: 96, aspectRatio: undefined, alignSelf: "stretch" },
  noImage: { alignItems: "center", justifyContent: "center", backgroundColor: c.primarySoft },
  side: { width: 380, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: c.separator, padding: space.md, backgroundColor: c.bg },
  bottomBar: { position: "absolute", left: 0, right: 0, bottom: 0, padding: space.md, backgroundColor: c.chrome, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator, ...webOnly({ backdropFilter: "saturate(180%) blur(20px)" } as object) },
  line: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface },
  ask: { gap: space.sm, paddingTop: space.sm, marginTop: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
  total: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator },
});
