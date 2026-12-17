import { forwardRef, useState } from "react";
import { StyleSheet, TextInput, View, type KeyboardTypeOptions, type TextInputProps } from "react-native";
import { Icon } from "./Icon";
import { T } from "./T";
import { c, fontFamily, radius, space, touch, useFill } from "./theme";
import { useFontScale } from "./FontScale";

type Props = Omit<TextInputProps, "style"> & {
  label: string; required?: boolean; error?: string; hint?: string; prefix?: string; suffix?: string; keyboard?: KeyboardTypeOptions; compact?: boolean;
  /** Campo de búsqueda: lleva lupa y la etiqueta queda solo para lectores de pantalla. */
  search?: boolean;
};

/**
 * Campo de texto con etiqueta visible, marca de obligatorio y error debajo del campo.
 * El error se anuncia a lectores de pantalla.
 */
export const Field = forwardRef<TextInput, Props>(function Field({ label, required, error, hint, prefix, suffix, keyboard, compact, multiline, search, ...input }, ref) {
  const [focused, setFocused] = useState(false);
  const scale = useFontScale();
  const fill = useFill();
  return (
    <View style={[styles.wrap, compact && styles.compact]}>
      {search ? null : <T v="label" nativeID={`${label}-label`}>{label}{required ? <T v="label" color={c.primaryInk}> *</T> : null}</T>}
      {hint ? <T v="caption">{hint}</T> : null}
      <View style={[styles.box, search && styles.searchBox, multiline && styles.multi, { backgroundColor: fill, borderColor: error ? c.danger : focused ? c.primary : "transparent" }]}>
        {search ? <Icon name="search" size={19} color={c.textSubtle} /> : null}
        {prefix ? <T v="strong" color={c.textMuted}>{prefix}</T> : null}
        <TextInput
          ref={ref}
          {...input}
          multiline={multiline}
          keyboardType={keyboard ?? input.keyboardType}
          accessibilityLabel={required ? `${label} (obligatorio)` : label}
          aria-invalid={!!error}
          placeholder={input.placeholder ?? (search ? label : undefined)}
          placeholderTextColor={c.textSubtle}
          onFocus={(e) => { setFocused(true); input.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); input.onBlur?.(e); }}
          style={[styles.input, { fontFamily, fontSize: 17 * scale }, multiline && { minHeight: 76, textAlignVertical: "top" }]}
        />
        {suffix ? <T v="strong" color={c.textMuted}>{suffix}</T> : null}
      </View>
      {error ? <T v="caption" color={c.danger} accessibilityLiveRegion="polite" role="alert">{error}</T> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { gap: 6, flexGrow: 1, flexShrink: 1, minWidth: 200 },
  compact: { minWidth: 110 },
  box: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: touch, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: space.md + 2 },
  searchBox: { minHeight: 46, borderRadius: radius.md },
  multi: { alignItems: "flex-start", paddingVertical: space.sm },
  input: { flex: 1, minWidth: 0, color: c.text, paddingVertical: space.sm, outlineStyle: "none" } as object,
});
