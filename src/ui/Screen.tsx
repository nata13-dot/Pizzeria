import type { ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { T } from "./T";
import { c, space } from "./theme";

type Props = { title: string; subtitle?: string; actions?: ReactNode; children: ReactNode; scroll?: boolean; wide?: boolean; onRefresh?: () => void; refreshing?: boolean };

/** Estructura común de cada pantalla: título claro, acciones a la derecha y contenido con ancho legible. */
export function Screen({ title, subtitle, actions, children, scroll = true, wide, onRefresh, refreshing }: Props) {
  const head = (
    <View style={styles.head}>
      <View style={styles.titles}>
        <T v="title" role="heading" aria-level={1}>{title}</T>
        {subtitle ? <T color={c.textMuted}>{subtitle}</T> : null}
      </View>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
  if (!scroll) return <View style={[styles.fill, styles.pad]}>{head}<View style={styles.fill}>{children}</View></View>;
  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.pad, styles.content, !wide && styles.narrow]} keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.primary} /> : undefined}>
      {head}
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  pad: { padding: space.lg, gap: space.lg },
  content: { paddingBottom: 96, width: "100%", alignSelf: "center" },
  narrow: { maxWidth: 1100 },
  head: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md },
  titles: { flexGrow: 1, flexBasis: 240, gap: 2 },
  actions: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
});
