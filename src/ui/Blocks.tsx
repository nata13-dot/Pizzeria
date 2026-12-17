import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Button } from "./Button";
import { Icon, type IconName } from "./Icon";
import { T } from "./T";
import { c, radius, shared, space, SurfaceLevel, toneColors, useFill, type Tone } from "./theme";

/** Tarjeta: un bloque sobre el fondo, sin bordes. Lo que va dentro se dibuja un tono más claro. */
export function Card({ children, style, tone }: { children: ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  const fill = useFill();
  return (
    <View style={[shared.card, { backgroundColor: tone ? toneColors[tone].bg : fill }, style]}>
      <SurfaceLevel.Provider value={1}>{children}</SurfaceLevel.Provider>
    </View>
  );
}

export function Stack({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap }, style]}>{children}</View>;
}

export function Row({ children, gap = space.sm, wrap, style }: { children: ReactNode; gap?: number; wrap?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[shared.row, { gap }, wrap && { flexWrap: "wrap" }, style]}>{children}</View>;
}

export function Section({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={shared.flex}>
          <T v="heading" role="heading">{title}</T>
          {subtitle ? <T v="caption">{subtitle}</T> : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Badge({ label, tone = "neutral" }: { label: string; tone?: Tone }) {
  return <View style={[styles.badge, { backgroundColor: toneColors[tone].bg }]}><T v="caption" color={toneColors[tone].fg} style={styles.badgeText}>{label}</T></View>;
}

const toneIcon: Record<Tone, IconName> = {
  neutral: "information-circle", primary: "information-circle", accent: "flame", info: "information-circle",
  success: "checkmark-circle", warning: "warning", danger: "alert-circle",
};

/** Aviso dentro de la pantalla: explica qué pasó y qué hacer. */
export function Notice({ tone = "info", title, children, action }: { tone?: Tone; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <View style={[styles.notice, { backgroundColor: toneColors[tone].bg }]} role={tone === "danger" ? "alert" : "status"}>
      <Icon name={toneIcon[tone]} size={22} color={toneColors[tone].fg} />
      <View style={styles.noticeBody}>
        <T v="strong" color={toneColors[tone].fg}>{title}</T>
        {typeof children === "string" ? <T>{children}</T> : children}
        {action ? <View style={{ marginTop: space.sm, alignSelf: "flex-start" }}>{action}</View> : null}
      </View>
    </View>
  );
}

export function Loading({ label = "Cargando…" }: { label?: string }) {
  return <View style={styles.center} accessibilityLiveRegion="polite"><ActivityIndicator color={c.textMuted} size="large" /><T color={c.textMuted}>{label}</T></View>;
}

/** Error de una sección con su botón para reintentar; el resto de la pantalla sigue funcionando. */
export function ErrorState({ message, onRetry, where }: { message: string; onRetry?: () => void; where?: string }) {
  return (
    <Notice tone="danger" title={where ? `No se pudo cargar ${where}` : "No se pudo cargar esta parte"} action={onRetry ? <Button label="Intentar de nuevo" icon="refresh" variant="secondary" size="sm" onPress={onRetry} /> : undefined}>
      {message}
    </Notice>
  );
}

export function Empty({ title, children, action, icon = "file-tray-outline" }: { title: string; children?: ReactNode; action?: ReactNode; icon?: IconName }) {
  const fill = useFill();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: fill }]}><Icon name={icon} size={30} color={c.textSubtle} /></View>
      <T v="sub" center>{title}</T>
      {typeof children === "string" ? <T center color={c.textMuted}>{children}</T> : children}
      {action}
    </View>
  );
}

export function Divider() { return <View style={styles.divider} />; }

/** Fila "concepto ........ valor" para resúmenes de dinero. */
export function Line({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: Tone }) {
  const color = tone ? toneColors[tone].fg : undefined;
  return (
    <View style={styles.line}>
      <T v={strong ? "sub" : "body"} color={color ?? (strong ? c.text : c.textMuted)} style={shared.flex}>{label}</T>
      <T v={strong ? "sub" : "strong"} color={color} tabular>{value}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap" },
  badge: { alignSelf: "flex-start", borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontWeight: "600" },
  notice: { flexDirection: "row", alignItems: "flex-start", borderRadius: radius.md, padding: space.md + 2, gap: space.md },
  noticeBody: { flex: 1, gap: 2 },
  center: { alignItems: "center", justifyContent: "center", padding: space.xl, gap: space.md },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: space.xs },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginVertical: space.sm },
  line: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 2 },
});
