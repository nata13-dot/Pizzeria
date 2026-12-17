import { Fragment, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Empty } from "./Blocks";
import { Field } from "./Field";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { T } from "./T";
import { c, kbd, radius, space, touch, useFill } from "./theme";

export type PickerItem<V> = { value: V; label: string; hint?: string };
type Props<V> = {
  label: string; placeholder?: string; items: PickerItem<V>[]; value: V | null; onChange: (value: V | null) => void;
  required?: boolean; error?: string; allowClear?: boolean; emptyText?: string;
};

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Selector con buscador. Busca en toda la lista, no solo en lo visible. */
export function Picker<V extends string | number>({ label, placeholder = "Elegir…", items, value, onChange, required, error, allowClear, emptyText }: Props<V>) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const fill = useFill();
  const selected = items.find((i) => i.value === value);
  const filtered = useMemo(() => {
    const q = normalize(search.trim());
    return q ? items.filter((i) => normalize(`${i.label} ${i.hint ?? ""}`).includes(q)) : items;
  }, [items, search]);
  const shown = filtered.slice(0, 200);
  return (
    <View style={styles.wrap}>
      <T v="label">{label}{required ? <T v="label" color={c.primaryInk}> *</T> : null}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${selected?.label ?? "sin elegir"}. Cambiar`} onPress={() => { setSearch(""); setOpen(true); }}
        style={({ focused, pressed }: { pressed: boolean; focused?: boolean }) => [styles.box, { backgroundColor: pressed ? c.muted : fill, borderColor: error ? c.danger : focused && kbd() ? c.focus : "transparent" }]}>
        <T style={{ flex: 1 }} color={selected ? c.text : c.textSubtle} numberOfLines={1}>{selected?.label ?? placeholder}</T>
        <Icon name="chevron-expand" size={18} color={c.textSubtle} />
      </Pressable>
      {error ? <T v="caption" color={c.danger} role="alert">{error}</T> : null}
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <Field label="Buscar" search value={search} onChangeText={setSearch} autoFocus placeholder="Escribe para buscar" />
        {allowClear && value !== null ? <ClearButton onPress={() => { onChange(null); setOpen(false); }} /> : null}
        {filtered.length === 0 ? <Empty title="Sin resultados" icon="search">{emptyText ?? "Revisa cómo lo escribiste."}</Empty> : (
          <View style={styles.list}>
            {shown.map((item, i) => (
              <Fragment key={String(item.value)}>
                {i > 0 ? <View style={styles.separator} /> : null}
                <Pressable accessibilityRole="button" accessibilityState={{ selected: item.value === value }} onPress={() => { onChange(item.value); setOpen(false); }}
                  style={({ pressed }) => [styles.item, pressed && { backgroundColor: c.muted }]}>
                  <View style={{ flex: 1 }}>
                    <T v="strong">{item.label}</T>
                    {item.hint ? <T v="caption">{item.hint}</T> : null}
                  </View>
                  {item.value === value ? <Icon name="checkmark" size={22} color={c.primaryInk} /> : null}
                </Pressable>
              </Fragment>
            ))}
          </View>
        )}
        {filtered.length > 200 ? <T v="caption">Hay más resultados: escribe más letras para encontrarlo.</T> : null}
      </Sheet>
    </View>
  );
}

function ClearButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.clear, pressed && { opacity: 0.6 }]}>
      <Icon name="close-circle" size={20} color={c.danger} />
      <T v="strong" color={c.danger}>Quitar selección</T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, flexGrow: 1, flexShrink: 1, minWidth: 200 },
  box: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: touch, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.md + 2 },
  list: { borderRadius: radius.md, overflow: "hidden", backgroundColor: c.raised },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: space.lg },
  item: { minHeight: touch, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm + 2 },
  clear: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 44 },
});
