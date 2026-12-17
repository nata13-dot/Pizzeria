import { Children, type ReactNode } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { space } from "./theme";

/** Ancho a partir del cual hay espacio para acomodar en renglones en vez de deslizar. */
export const RAIL_BREAKPOINT = 700;
export const useCompact = () => useWindowDimensions().width < RAIL_BREAKPOINT;

type Props = {
  children: ReactNode;
  gap?: number;
  /** Renglones del riel: con 2, las tarjetas se acomodan de arriba abajo y luego a la derecha (se ven el doble sin bajar). */
  rows?: number;
  /** Cuánto se sale del margen del contenedor, para que la tarjeta cortada en la orilla indique que hay más. */
  bleed?: number;
  /** En pantallas anchas también desliza (por ejemplo, las columnas de cocina se acomodan solas). */
  always?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
};

/**
 * Riel horizontal: en el teléfono las opciones se deslizan a los lados en lugar de apilarse hacia abajo,
 * así se ve más contenido a la vez y la pantalla no se vuelve una lista larga.
 * En tableta y computadora se acomodan en renglones porque ya caben.
 */
export function Rail({ children, gap = space.sm, rows = 1, bleed = 0, always, style, accessibilityLabel }: Props) {
  const compact = useCompact();
  const items = Children.toArray(children).filter(Boolean);
  if (!compact && !always) return <View style={[styles.wrap, { gap }, style]} accessibilityLabel={accessibilityLabel}>{items}</View>;
  const lines = Math.max(1, Math.min(rows, items.length));
  const columns: ReactNode[][] = [];
  if (lines > 1) items.forEach((it, i) => { (columns[Math.floor(i / lines)] ??= []).push(it); });
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityLabel={accessibilityLabel}
      style={[{ flexGrow: 0, marginHorizontal: -bleed }, style]} contentContainerStyle={[styles.row, { gap, paddingHorizontal: bleed }]}>
      {lines > 1 ? columns.map((col, i) => <View key={i} style={{ gap }}>{col}</View>) : items}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: "row", flexWrap: "wrap" },
  row: { flexDirection: "row", alignItems: "flex-start" },
});
