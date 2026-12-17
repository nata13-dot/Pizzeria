import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon, type IconName } from "./Icon";
import { T } from "./T";
import { c, kbd, radius, space, touch, brandGradient, webOnly } from "./theme";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Props = {
  label: string; onPress?: () => void; variant?: ButtonVariant; disabled?: boolean; loading?: boolean;
  size?: "md" | "lg" | "sm"; full?: boolean; hint?: string; style?: StyleProp<ViewStyle>; accessibilityLabel?: string; testID?: string;
  icon?: IconName;
};

/** Botones en forma de cápsula, como en iOS: el rojo de la marca solo para la acción principal. */
const palette: Record<ButtonVariant, { bg: string; pressed: string; fg: string }> = {
  primary: { bg: c.primary, pressed: c.primaryPressed, fg: c.onPrimary },
  secondary: { bg: c.raised, pressed: c.muted, fg: c.text },
  ghost: { bg: "transparent", pressed: c.raised, fg: c.primaryInk },
  danger: { bg: c.dangerSoft, pressed: c.dangerPressed, fg: c.danger },
  success: { bg: c.successSolid, pressed: c.successPressed, fg: "#FFFFFF" },
};

export function Button({ label, onPress, variant = "primary", disabled, loading, size = "md", full, hint, style, accessibilityLabel, testID, icon }: Props) {
  const p = palette[variant];
  const inactive = disabled || loading;
  const height = size === "lg" ? 58 : size === "sm" ? 40 : touch;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed, hovered, focused }: { pressed: boolean; hovered?: boolean; focused?: boolean }) => [
        styles.base,
        { minHeight: height, backgroundColor: pressed || hovered ? p.pressed : p.bg, borderColor: focused && kbd() ? c.focus : "transparent", paddingHorizontal: size === "sm" ? space.md + 2 : size === "lg" ? space.xl : space.lg + 4 },
        variant === "primary" && !(pressed || hovered) && styles.brand,
        pressed && styles.pressed,
        full && styles.full,
        inactive && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? <ActivityIndicator color={p.fg} size="small" /> : icon ? <Icon name={icon} size={size === "sm" ? 17 : 20} color={p.fg} /> : null}
        <T v={size === "lg" ? "sub" : size === "sm" ? "label" : "strong"} color={p.fg} center numberOfLines={2} style={styles.label}>{label}</T>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, borderWidth: 2, alignItems: "center", justifyContent: "center", paddingVertical: space.sm },
  content: { flexDirection: "row", alignItems: "center", gap: space.sm, flexShrink: 1 },
  label: { flexShrink: 1 },
  pressed: { transform: [{ scale: 0.98 }] },
  full: { alignSelf: "stretch", width: "100%" },
  disabled: { opacity: 0.4 },
  // La acción principal lleva el degradado rojo del logo.
  brand: webOnly({ backgroundImage: brandGradient, boxShadow: "0 4px 14px rgba(216,30,44,0.28)" } as object) ?? {},
});
