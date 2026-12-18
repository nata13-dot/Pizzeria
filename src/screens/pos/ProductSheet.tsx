import { useEffect, useState } from "react";
import { Image, type LayoutChangeEvent, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import type { PosCombo, PosFlavor, PosProduct, PosSize } from "../../api/types";
import { money, toCents } from "../../lib/money";
import { comboPartProblem, emptyParts, flavorProblem, flavorSurcharge, includedFlavors, isHalfAndHalf, lineKey, lineTotal, productUnitPrice, type ComboLine, type ComboPart, type ExtraPick, type Index, type Pick, type ProductLine } from "../../pos/cart";
import { fillSameParts } from "../../pos/menu";
import { Button, c, Field, grid, Icon, Line, Notice, Rail, radius, Row, Sheet, space, Stack, T, useCompact } from "../../ui";
import { kbd } from "../../ui/theme";

type PressState = { pressed: boolean; focused?: boolean };
/** Margen interno de la ventana: los rieles se extienden hasta la orilla para que se note que hay más a los lados. */
const SHEET_PAD = space.lg + 4;

/**
 * Medidas de la ventana: en celular ocupa todo el ancho; en tableta horizontal o computadora
 * se divide en dos columnas (foto y resumen a la izquierda, opciones a la derecha).
 */
function useSheetLayout() {
  const { width } = useWindowDimensions();
  const sheet = width < 700 ? width : Math.min(920, width - 48);
  const inner = sheet - 48; // márgenes internos de la ventana y la barra de desplazamiento
  const twoCol = sheet >= 820;
  const side = 300;
  return { twoCol, side, options: twoCol ? inner - side - space.xl : inner };
}

function Chip({ label, hint, selected, onPress, disabled }: { label: string; hint?: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={hint ? `${label}, ${hint}` : label} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed, focused }: PressState) => [styles.chip, selected && styles.chipOn, pressed && { opacity: 0.8 }, focused && kbd() && { borderColor: c.focus }, disabled && { opacity: 0.35 }]}>
      <Row gap={6}>
        {selected ? <Icon name="checkmark-circle" size={18} color={c.onPrimary} /> : null}
        <T v="strong" color={selected ? c.onPrimary : c.text}>{label}</T>
      </Row>
      {hint ? <T v="caption" color={selected ? "rgba(255,255,255,0.85)" : c.textMuted}>{hint}</T> : null}
    </Pressable>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  return (
    <View style={styles.stepper}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Quitar uno de ${label}`} disabled={value <= 1} onPress={() => onChange(value - 1)}
        style={({ pressed }) => [styles.step, pressed && { backgroundColor: c.borderStrong }, value <= 1 && { opacity: 0.35 }]}><Icon name="remove" size={22} /></Pressable>
      <T v="sub" tabular accessibilityLabel={`Cantidad: ${value}`} style={{ minWidth: 36, textAlign: "center" }}>{value}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`Agregar uno de ${label}`} disabled={value >= 99} onPress={() => onChange(value + 1)}
        style={({ pressed }) => [styles.step, pressed && { backgroundColor: c.borderStrong }, value >= 99 && { opacity: 0.35 }]}><Icon name="add" size={22} /></Pressable>
    </View>
  );
}
export { Stepper };

/** Ancho real del contenedor (el estimado sirve solo para el primer dibujo). */
function useMeasured(estimate: number) {
  const [measured, setMeasured] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => { const w = Math.floor(e.nativeEvent.layout.width); if (w > 0 && w !== measured) setMeasured(w); };
  return { width: measured || estimate, onLayout };
}

/** Foto grande del producto o paquete; si no tiene, no se muestra nada (no ocupa espacio). */
function Hero({ url, label, ratio, width }: { url: string | null; label: string; ratio: number; width: number }) {
  const compact = useCompact();
  if (!url) return null;
  // En una sola columna no pasa de 220 px de alto, para que las opciones se vean sin desplazarse tanto.
  const height = Math.round(ratio < 1.5 ? width / ratio : Math.min(width / ratio, compact ? 150 : 220));
  return <Image source={{ uri: url }} style={[styles.hero, { height }]} resizeMode="cover" accessibilityLabel={`Foto de ${label}`} />;
}

/** Tamaños en tarjetas iguales con su precio. */
function SizePicker({ sizes, value, onChange, width, step, bleed }: { sizes: PosSize[]; value: number | null; onChange: (s: PosSize) => void; width: number; step: string; bleed: number }) {
  const box = useMeasured(width);
  const compact = useCompact();
  // En el teléfono los tamaños van en un riel que se desliza; en pantallas anchas, columnas iguales.
  const item = compact ? 128 : grid(box.width, 120, space.sm, 4).item;
  return (
    <Stack gap={space.sm}>
      <T v="label">{step} Tamaño</T>
      <View onLayout={box.onLayout} accessibilityRole="radiogroup" accessibilityLabel="Tamaño">
       <Rail bleed={bleed}>
        {sizes.map((s) => {
          const selected = s.id === value;
          return (
            <Pressable key={s.id} accessibilityRole="radio" accessibilityLabel={`${s.name}, ${money(s.price)}`} accessibilityState={{ checked: selected }} onPress={() => onChange(s)}
              style={({ pressed, focused }: PressState) => [styles.sizeCard, { width: item }, selected && styles.chipOn, pressed && { opacity: 0.8 }, focused && kbd() && { borderColor: c.focus }]}>
              <T v="strong" color={selected ? c.onPrimary : c.text} numberOfLines={2}>{s.name}</T>
              <T v="label" color={selected ? "rgba(255,255,255,0.9)" : c.textMuted} tabular>{money(s.price)}</T>
            </Pressable>
          );
        })}
       </Rail>
      </View>
    </Stack>
  );
}

/**
 * Especialidades en tarjetas iguales. Con fotos se ven como menú ilustrado; sin fotos, como tarjetas de texto.
 * Se guarda solo {id, name} en el pedido.
 */
function FlavorPicker({ size, flavors, value, onChange, allowed, halfPrice, width, step, bleed }: {
  size: PosSize; flavors: PosFlavor[]; value: Pick[]; onChange: (v: Pick[]) => void; allowed?: number[] | null; halfPrice?: number; width: number; step?: string; bleed: number;
}) {
  const compact = useCompact();
  const max = size.max_flavors;
  const list = allowed ? flavors.filter((f) => allowed.includes(f.id)) : flavors;
  const withPhotos = list.some((f) => f.image_url);
  const box = useMeasured(width);
  // Teléfono: riel de 2 renglones que se desliza a los lados (se ven el doble de sabores sin bajar). Ancho: columnas iguales.
  const item = compact ? (withPhotos ? 148 : 156) : grid(box.width, withPhotos ? 140 : 150, space.sm, 5).item;
  const toggle = (f: PosFlavor) => {
    const has = value.some((v) => v.id === f.id);
    const pick = { id: f.id, name: f.name };
    if (has) onChange(value.filter((v) => v.id !== f.id));
    else if (max === 1) onChange([pick]);
    else if (value.length < max) onChange([...value, pick]);
  };
  const help = size.min_flavors === size.max_flavors ? `Elige ${size.max_flavors} ${size.max_flavors === 1 ? "sabor" : "sabores"}.` : `Elige de ${size.min_flavors} a ${size.max_flavors} sabores.`;
  const included = includedFlavors(size);
  const extraNote = size.allows_half_and_half ? ` Con 2 sabores o más es mitad y mitad${(halfPrice ?? 0) > 0 ? ` (+${money(halfPrice ?? 0)})` : ""}.`
    : toCents(size.extra_flavor_price) > 0 ? (included > 1 ? ` Incluye ${included} sabores; cada sabor de más: +${money(size.extra_flavor_price)}.` : ` Cada sabor extra: +${money(size.extra_flavor_price)}.`) : "";
  return (
    <Stack gap={space.sm}>
      <View>
        <T v="label">{step ? `${step} ` : ""}{max === 1 ? "Especialidad" : "Especialidades"}</T>
        <T v="caption">{help}{extraNote}</T>
      </View>
      <View onLayout={box.onLayout}>
       <Rail bleed={bleed} rows={list.length > 3 ? 2 : 1}>
        {list.map((f) => {
          const at = value.findIndex((v) => v.id === f.id);
          const selected = at >= 0;
          const disabled = !selected && max > 1 && value.length >= max;
          return (
            <Pressable key={f.id} accessibilityRole="checkbox" accessibilityLabel={f.description ? `${f.name}. ${f.description}` : f.name} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={() => toggle(f)}
              style={({ pressed, focused }: PressState) => [styles.flavor, { width: item }, selected && styles.flavorOn, pressed && { transform: [{ scale: 0.97 }] }, focused && kbd() && { borderColor: c.focus }, disabled && { opacity: 0.35 }]}>
              {withPhotos ? (
                f.image_url ? <Image source={{ uri: f.image_url }} style={styles.flavorImage} resizeMode="cover" />
                  : <View style={[styles.flavorImage, styles.noImage]}><T v="heading" color={c.primaryInk}>{f.name.slice(0, 1).toUpperCase()}</T></View>
              ) : null}
              <View style={styles.flavorText}>
                <T v="strong" numberOfLines={2}>{f.name}</T>
                {f.description ? <T v="caption" numberOfLines={2}>{f.description}</T> : null}
              </View>
              {selected ? <View style={styles.badge}>{max > 1 && value.length > 1 ? <T v="caption" color="#fff" style={{ fontWeight: "800" }}>{at + 1}</T> : <Icon name="checkmark" size={16} color="#fff" />}</View> : null}
            </Pressable>
          );
        })}
       </Rail>
      </View>
    </Stack>
  );
}

function ExtrasPicker({ size, value, onChange, step, bleed }: { size: PosSize; value: ExtraPick[]; onChange: (v: ExtraPick[]) => void; step?: string; bleed: number }) {
  if (!size.extras.length) return null;
  const groups: { kind: "add" | "remove" | "note"; title: string }[] = [{ kind: "add", title: "Agregar" }, { kind: "remove", title: "Quitar" }, { kind: "note", title: "Indicaciones" }];
  return (
    <Stack gap={space.sm}>
      {step ? <T v="label">{step} Extras <T v="caption">(opcional)</T></T> : null}
      {groups.map((g) => {
        const extras = size.extras.filter((e) => e.kind === g.kind);
        if (!extras.length) return null;
        return (
          <Stack key={g.kind} gap={space.xs}>
            <T v="caption">{g.title}</T>
            <Rail bleed={bleed} rows={extras.length > 4 ? 2 : 1}>
              {extras.map((e) => {
                const selected = value.some((v) => v.id === e.id);
                return <Chip key={e.id} label={e.name} hint={toCents(e.price) > 0 ? `+${money(e.price)}` : undefined} selected={selected}
                  onPress={() => onChange(selected ? value.filter((v) => v.id !== e.id) : [...value, { id: e.id, name: e.name, kind: e.kind, price: e.price }])} />;
              })}
            </Rail>
          </Stack>
        );
      })}
    </Stack>
  );
}

type ProductProps = { product: PosProduct | null; /** Sabor ya elegido al abrir (viene de la búsqueda). */ preset?: Pick[]; editing?: ProductLine | null; index: Index; onClose: () => void; onSave: (line: ProductLine) => void };

/** Armar un producto: tamaño → especialidad → extras → cantidad, con la foto y el total siempre a la vista. */
export function ProductSheet({ product, preset, editing, index, onClose, onSave }: ProductProps) {
  const layout = useSheetLayout();
  const [sizeId, setSizeId] = useState<number | null>(null);
  const [flavors, setFlavors] = useState<Pick[]>([]);
  const [extras, setExtras] = useState<ExtraPick[]>([]);
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState("");
  const [showError, setShowError] = useState(false);

  useEffect(() => {
    if (!product) return;
    setSizeId(editing?.sizeId ?? (product.sizes.length === 1 ? product.sizes[0].id : null));
    setFlavors(editing?.flavors ?? (product.flavors.length === 1 ? [{ id: product.flavors[0].id, name: product.flavors[0].name }] : preset ?? []));
    setExtras(editing?.extras ?? []); setQuantity(editing?.quantity ?? 1); setNotes(editing?.notes ?? ""); setShowError(false);
  }, [product, preset, editing]);

  if (!product) return null;
  const size = product.sizes.find((s) => s.id === sizeId) ?? null;
  const unit = size ? productUnitPrice(size, flavors.length, extras, index.halfPrice) : 0;
  const problem = !size ? "Elige el tamaño." : flavorProblem(size, flavors.length, `${product.name} ${size.name.toLowerCase()}`);
  const hasFlavors = !!size && size.max_flavors > 0 && product.flavors.length > 0;
  const save = () => {
    if (problem || !size) { setShowError(true); return; }
    onSave({ key: editing?.key ?? lineKey(), kind: "product", productId: product.id, productName: product.name, sizeId: size.id, sizeName: size.name, quantity, flavors, extras, notes });
  };
  const pickSize = (s: PosSize) => { setSizeId(s.id); setExtras((cur) => cur.filter((e) => s.extras.some((x) => x.id === e.id))); setFlavors((cur) => cur.slice(0, Math.max(s.max_flavors, 0))); };
  const surcharge = size && flavors.length > 1 ? flavorSurcharge(size, flavors.length, index.halfPrice) : 0;
  let n = 0;
  const step = () => `${++n}.`;

  const options = (
    <Stack gap={space.lg}>
      {product.sizes.length > 1 ? <SizePicker sizes={product.sizes} value={sizeId} onChange={pickSize} width={layout.options} step={step()} bleed={SHEET_PAD} /> : null}
      {hasFlavors && size ? <FlavorPicker size={size} flavors={product.flavors} value={flavors} onChange={setFlavors} halfPrice={index.halfPrice} width={layout.options} step={step()} bleed={SHEET_PAD} /> : null}
      {size && isHalfAndHalf(size, flavors.length) ? (
        <Notice tone="info" title={flavors.length === 2 ? `Mitad ${flavors[0].name} / mitad ${flavors[1].name}` : `${flavors.length} sabores: ${flavors.map((f) => f.name).join(" / ")}`}>
          {index.halfPrice > 0 ? `Se suma ${money(index.halfPrice)} por mitad y mitad.` : undefined}
        </Notice>
      ) : size && surcharge > 0 ? (
        <Notice tone="info" title={`${flavors.length} sabores: ${flavors.map((f) => f.name).join(", ")}`}>
          {`Se suma ${money(surcharge)} por ${flavors.length - includedFlavors(size) === 1 ? "1 sabor de más" : `${flavors.length - includedFlavors(size)} sabores de más`}.`}
        </Notice>
      ) : null}
      {size ? <ExtrasPicker size={size} value={extras} onChange={setExtras} step={size.extras.length ? step() : undefined} bleed={SHEET_PAD} /> : null}
      <Field label="Nota para cocina" placeholder="Ej. bien dorada" value={notes} onChangeText={setNotes} maxLength={255} />
    </Stack>
  );

  const summary = (
    <Stack gap={space.md}>
      <Hero url={product.image_url} label={product.name} ratio={4 / 3} width={layout.side} />
      {product.description ? <T color={c.textMuted}>{product.description}</T> : null}
      <View style={styles.summary}>
        <T v="label">Tu selección</T>
        <Line label={size ? `${product.name} ${size.name}` : "Tamaño sin elegir"} value={size ? money(size.price) : "—"} />
        {flavors.length ? <T v="caption">{flavors.map((f) => f.name).join(isHalfAndHalf(size ?? product.sizes[0], flavors.length) ? " / " : ", ")}</T> : null}
        {surcharge > 0 ? <Line label={size && isHalfAndHalf(size, flavors.length) ? "Mitad y mitad" : "Sabores de más"} value={`+${money(surcharge)}`} /> : null}
        {extras.filter((e) => toCents(e.price) > 0).map((e) => <Line key={e.id} label={e.name} value={`+${money(e.price)}`} />)}
        {quantity > 1 ? <Line label="Cantidad" value={`× ${quantity}`} /> : null}
      </View>
    </Stack>
  );

  return (
    <Sheet visible title={editing ? `Cambiar ${product.name}` : product.name} subtitle={!layout.twoCol && !product.image_url ? product.description ?? undefined : undefined} onClose={onClose} wide
      footer={<Stack gap={space.sm}>
        {showError && problem ? <Notice tone="warning" title="Falta elegir">{problem}</Notice> : null}
        <Row gap={space.md}>
          <Stepper value={quantity} onChange={setQuantity} label={product.name} />
          <Button size="lg" style={{ flex: 1 }} label={!size ? "Elige el tamaño" : flavors.length < size.min_flavors ? (size.min_flavors - flavors.length === 1 ? "Elige el sabor" : `Elige ${size.min_flavors - flavors.length} sabores`) : `${editing ? "Guardar" : "Agregar"} · ${money(unit * quantity)}`} onPress={save} />
        </Row>
      </Stack>}>
      {layout.twoCol ? (
        <View style={styles.columns}>
          <View style={{ width: layout.side }}>{summary}</View>
          <View style={{ flex: 1 }}>{options}</View>
        </View>
      ) : (
        <Stack gap={space.lg}>
          <Hero url={product.image_url} label={product.name} ratio={16 / 9} width={layout.options} />
          {product.image_url && product.description ? <T color={c.textMuted}>{product.description}</T> : null}
          {options}
        </Stack>
      )}
    </Sheet>
  );
}

type ComboProps = { combo: PosCombo | null; editing?: ComboLine | null; index: Index; onClose: () => void; onSave: (line: ComboLine) => void };

/** Paquete: elegir las especialidades de cada pieza, con la foto del paquete arriba. */
export function ComboSheet({ combo, editing, index, onClose, onSave }: ComboProps) {
  const layout = useSheetLayout();
  const [parts, setParts] = useState<ComboPart[]>([]);
  const [showError, setShowError] = useState(false);
  useEffect(() => { if (combo) { setParts(editing?.parts ?? emptyParts(combo)); setShowError(false); } }, [combo, editing]);
  if (!combo) return null;
  const problems = parts.map((p) => { const e = index.sizes.get(p.sizeId); return e ? comboPartProblem(p, e.size) : "Ya no está a la venta."; });
  const firstProblem = problems.find(Boolean);
  const update = (i: number, patch: Partial<ComboPart>) => setParts((cur) => cur.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const save = () => {
    if (firstProblem) { setShowError(true); return; }
    onSave({ key: editing?.key ?? lineKey(), kind: "combo", comboId: combo.id, name: combo.name, quantity: 1, parts });
  };
  const total = lineTotal({ key: "", kind: "combo", comboId: combo.id, name: combo.name, quantity: 1, parts }, index);
  const partWidth = layout.options - space.md * 2;

  const pieces = (
    <Stack gap={space.md}>
      {parts.map((part, i) => {
        const entry = index.sizes.get(part.sizeId);
        const item = combo.items.find((it) => it.id === part.comboItemId);
        if (!entry || !item) return <Notice key={i} tone="danger" title={part.name}>Este producto ya no está a la venta.</Notice>;
        const count = item.quantity;
        const nth = parts.slice(0, i + 1).filter((p) => p.comboItemId === part.comboItemId).length;
        const done = !problems[i];
        return (
          <View key={i} style={styles.part}>
            <Row>
              <T v="sub" style={{ flex: 1 }}>{part.name}{count > 1 ? ` (${nth} de ${count})` : ""}</T>
              {done && entry.size.max_flavors > 0 ? <Icon name="checkmark-circle" size={22} color={c.success} /> : null}
            </Row>
            {entry.size.max_flavors > 0 ? <FlavorPicker size={entry.size} flavors={entry.product.flavors} value={part.flavors} onChange={(f) => update(i, { flavors: f })} allowed={item.flavor_ids} halfPrice={index.halfPrice} width={partWidth} bleed={space.md} /> : null}
            {part.flavors.length > 0 && !problems[i] && parts.some((p, j) => j !== i && p.comboItemId === part.comboItemId && p.flavors.length === 0)
              ? <Button size="sm" variant="secondary" label={`Poner ${part.flavors.map((f) => f.name).join(" / ")} en las que faltan`} onPress={() => setParts((cur) => fillSameParts(cur, i))} /> : null}
            {item.allows_extras ? <ExtrasPicker size={entry.size} value={part.extras} onChange={(e) => update(i, { extras: e })} bleed={space.md} /> : null}
            {showError && problems[i] ? <T v="caption" color={c.danger}>{problems[i]}</T> : null}
          </View>
        );
      })}
    </Stack>
  );
  const about = (
    <Stack gap={space.md}>
      <Hero url={combo.image_url} label={combo.name} ratio={layout.twoCol ? 4 / 3 : 16 / 9} width={layout.twoCol ? layout.side : layout.options} />
      {combo.description ? <T color={c.textMuted}>{combo.description}</T> : null}
      <View style={styles.summary}>
        <Line label="Precio del paquete" value={money(combo.price)} />
        {total > toCents(combo.price) ? <Line label="Sabores de más y extras" value={`+${money(total - toCents(combo.price))}`} /> : null}
        <T v="caption">{parts.length - problems.filter(Boolean).length} de {parts.length} listos</T>
      </View>
    </Stack>
  );
  return (
    <Sheet visible title={editing ? `Cambiar ${combo.name}` : combo.name} onClose={onClose} wide
      footer={<Stack gap={space.sm}>
        {showError && firstProblem ? <Notice tone="warning" title="Falta elegir">{firstProblem}</Notice> : null}
        <Button size="lg" label={`${editing ? "Guardar cambios" : "Agregar al pedido"} · ${money(total)}`} onPress={save} />
      </Stack>}>
      {layout.twoCol ? (
        <View style={styles.columns}>
          <View style={{ width: layout.side }}>{about}</View>
          <View style={{ flex: 1 }}>{pieces}</View>
        </View>
      ) : <Stack gap={space.lg}>{about}{pieces}</Stack>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  columns: { flexDirection: "row", gap: space.xl, alignItems: "flex-start" },
  hero: { width: "100%", borderRadius: radius.lg, backgroundColor: c.raised },
  summary: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: c.raised },
  chip: { minHeight: 50, minWidth: 96, justifyContent: "center", paddingHorizontal: space.md + 2, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent", backgroundColor: c.raised },
  chipOn: { backgroundColor: c.primary },
  sizeCard: { minHeight: 64, justifyContent: "center", gap: 2, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent", backgroundColor: c.raised },
  flavor: { borderRadius: radius.md, overflow: "hidden", backgroundColor: c.raised, borderWidth: 3, borderColor: "transparent" },
  flavorOn: { borderColor: c.primary, backgroundColor: c.primarySoft },
  flavorImage: { width: "100%", aspectRatio: 4 / 3, backgroundColor: c.muted },
  noImage: { alignItems: "center", justifyContent: "center", backgroundColor: c.primarySoft },
  flavorText: { padding: space.sm + 2, gap: 2, minHeight: 56 },
  badge: { position: "absolute", top: 6, right: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#fff" },
  stepper: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", borderRadius: radius.pill, backgroundColor: c.muted, padding: 3 },
  step: { width: 44, height: 44, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  part: { gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.bg },
});
