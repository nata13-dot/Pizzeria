import { Text, type TextProps, type TextStyle } from "react-native";
import { c, font, fontFamily } from "./theme";
import { useFontScale } from "./FontScale";

type Variant = keyof typeof font;
type Props = TextProps & { v?: Variant; color?: string; center?: boolean; tabular?: boolean };

/** Texto con la escala tipográfica del sistema y el tamaño de letra elegido por la persona. */
export function T({ v = "body", color, center, tabular, style, ...rest }: Props) {
  const scale = useFontScale();
  const base = font[v];
  const sized: TextStyle = { fontFamily, fontSize: base.fontSize * scale, lineHeight: base.lineHeight * scale, fontWeight: base.fontWeight, letterSpacing: base.letterSpacing };
  return <Text {...rest} style={[{ color: color ?? (v === "caption" ? c.textMuted : c.text) }, sized, center && { textAlign: "center" }, tabular && { fontVariant: ["tabular-nums"] }, style]} />;
}
