import { Fragment } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useFontScale } from "./FontScale";
import { Icon } from "./Icon";
import { Rail } from "./Rail";
import { T } from "./T";
import { c, kbd, radius, space, touch, useFill } from "./theme";

export type Option<V> = { value: V; label: string; hint?: string; disabled?: boolean };
type Props<V> = { label?: string; options: Option<V>[]; value: V | null; onChange: (value: V) => void; required?: boolean; error?: string; columns?: boolean };
type Pressed = { pressed: boolean; focused?: boolean };

/**
 * Opciones siempre visibles (mejor que un select escondido), con la forma que mejor se lee en cada caso:
 * - pocas opciones cortas → control segmentado;
 * - opciones con explicación (o `columns`) → lista con palomita;
 * - el resto → cápsulas: en el teléfono se deslizan a los lados en un solo renglón; en pantallas anchas se acomodan en renglones.
 */
export function Choice<V extends string | number | boolean>({ label, options, value, onChange, required, error, columns }: Props<V>) {
  const fill = useFill();
  const { width } = useWindowDimensions();
  const scale = useFontScale();
  const withHints = columns || options.some((o) => o.hint);
  // Segmentado solo si cada opción cabe completa en su parte (segmentos iguales); si no, cápsulas que se acomodan.
  const available = Math.min(width, 1100) - 72;
  const longest = Math.max(...options.map((o) => o.label.length));
  const segmented = !withHints && options.length >= 2 && options.length <= 4 && options.length * (longest * 8.8 * scale + 26) <= available;
  const item = (option: Option<V>) => ({
    accessibilityRole: "radio" as const,
    accessibilityLabel: option.hint ? `${option.label}. ${option.hint}` : option.label,
    accessibilityState: { checked: option.value === value, disabled: option.disabled },
    disabled: option.disabled,
    onPress: () => onChange(option.value),
  });
  return (
    <View style={styles.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {label ? <T v="label">{label}{required ? <T v="label" color={c.primaryInk}> *</T> : null}</T> : null}
      {withHints ? (
        <View style={[styles.list, { backgroundColor: fill }]}>
          {options.map((option, i) => {
            const selected = option.value === value;
            return (
              <Fragment key={String(option.value)}>
                {i > 0 ? <View style={styles.separator} /> : null}
                <Pressable {...item(option)} style={({ pressed, focused }: Pressed) => [styles.row, pressed && { backgroundColor: c.muted }, focused && kbd() && styles.focused, option.disabled && styles.disabled]}>
                  <View style={{ flex: 1 }}>
                    <T v="strong" color={c.text}>{option.label}</T>
                    {option.hint ? <T v="caption">{option.hint}</T> : null}
                  </View>
                  <View style={[styles.check, selected && styles.checkOn]}>{selected ? <Icon name="checkmark" size={17} color="#fff" /> : null}</View>
                </Pressable>
              </Fragment>
            );
          })}
        </View>
      ) : segmented ? (
        <View style={[styles.segments, { backgroundColor: fill }]}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable key={String(option.value)} {...item(option)} style={({ pressed, focused }: Pressed) => [styles.segment, selected && styles.segmentOn, pressed && !selected && { backgroundColor: c.muted }, focused && kbd() && styles.focused, option.disabled && styles.disabled]}>
                <T v="label" center numberOfLines={1} color={selected ? c.text : c.textMuted}>{option.label}</T>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Rail gap={space.sm} bleed={space.lg} accessibilityLabel={label}>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Pressable key={String(option.value)} {...item(option)} style={({ pressed, focused }: Pressed) => [styles.pill, { backgroundColor: selected ? c.primary : fill }, pressed && { opacity: 0.75 }, focused && kbd() && styles.focused, option.disabled && styles.disabled]}>
                <T v="label" color={selected ? c.onPrimary : c.text}>{option.label}</T>
              </Pressable>
            );
          })}
        </Rail>
      )}
      {error ? <T v="caption" color={c.danger} role="alert">{error}</T> : null}
    </View>
  );
}

/** Interruptor sí/no de iOS con texto que explica qué hace. */
export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value, disabled }} disabled={disabled} onPress={() => onChange(!value)}
      style={({ focused }: Pressed) => [styles.toggle, focused && kbd() && styles.focused, disabled && styles.disabled]}>
      <View style={{ flex: 1 }}>
        <T v="strong">{label}</T>
        {hint ? <T v="caption">{hint}</T> : null}
      </View>
      <View style={[styles.track, value && styles.trackOn]}><View style={[styles.thumb, value && styles.thumbOn]} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  list: { borderRadius: radius.md, overflow: "hidden" },
  row: { minHeight: touch + 4, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm + 2, borderWidth: 2, borderColor: "transparent" },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: space.lg },
  check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: c.borderStrong, alignItems: "center", justifyContent: "center" },
  checkOn: { backgroundColor: c.primary, borderColor: c.primary },
  segments: { flexDirection: "row", padding: 3, borderRadius: radius.sm + 2, gap: 2 },
  segment: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm, borderRadius: radius.sm, borderWidth: 2, borderColor: "transparent" },
  segmentOn: { backgroundColor: c.segment, shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  pill: { minHeight: 42, justifyContent: "center", paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 2, borderColor: "transparent" },
  focused: { borderColor: c.focus },
  disabled: { opacity: 0.4 },
  toggle: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: touch, paddingVertical: space.xs, borderRadius: radius.md, borderWidth: 2, borderColor: "transparent" },
  track: { width: 51, height: 31, borderRadius: 16, backgroundColor: c.muted, justifyContent: "center", padding: 2 },
  trackOn: { backgroundColor: c.success },
  thumb: { width: 27, height: 27, borderRadius: 14, backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 2 } },
  thumbOn: { alignSelf: "flex-end" },
});
