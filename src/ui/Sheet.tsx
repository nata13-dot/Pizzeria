import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Icon } from "./Icon";
import { T } from "./T";
import { c, radius, space, SurfaceLevel } from "./theme";

type Props = { visible: boolean; title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; closeLabel?: string };

/** Ventanas abiertas, de la más vieja a la más nueva: Escape cierra solo la de arriba. */
const openStack: object[] = [];

/** Ventana encima de la pantalla. En celular ocupa casi todo el alto; en computadora queda centrada. */
export function Sheet({ visible, title, subtitle, onClose, children, footer, wide, closeLabel = "Cerrar" }: Props) {
  const { width } = useWindowDimensions();
  const compact = width < 700;
  const overlay = useRef<View>(null);
  const token = useRef({});
  // La ventana que se abre al último va encima (p. ej. una confirmación sobre otra ventana).
  useLayoutEffect(() => {
    if (!visible || Platform.OS !== "web") return;
    let node = overlay.current as unknown as HTMLElement | null;
    while (node?.parentElement && node.parentElement !== document.body) node = node.parentElement;
    if (node?.parentElement === document.body && document.body.lastElementChild !== node) document.body.appendChild(node);
    const me = token.current;
    openStack.push(me);
    return () => { const i = openStack.lastIndexOf(me); if (i >= 0) openStack.splice(i, 1); };
  }, [visible]);
  useEffect(() => {
    if (!visible || Platform.OS !== "web") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && openStack[openStack.length - 1] === token.current) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, onClose]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View ref={overlay} style={[styles.overlay, compact && styles.overlayCompact]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={closeLabel} />
        <View style={[styles.panel, compact ? styles.panelCompact : { width: wide ? Math.min(920, width - 48) : Math.min(560, width - 48) }]} role="dialog" aria-modal accessibilityLabel={title}>
          {compact ? <View style={styles.grabber} aria-hidden /> : null}
          <View style={styles.head}>
            <View style={{ flex: 1 }}>
              <T v="heading" role="heading">{title}</T>
              {subtitle ? <T v="caption">{subtitle}</T> : null}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} onPress={onClose} hitSlop={8}
              style={({ pressed }) => [styles.close, pressed && { backgroundColor: c.borderStrong }]}><Icon name="close" size={20} color={c.textMuted} /></Pressable>
          </View>
          <SurfaceLevel.Provider value={1}>
            <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </SurfaceLevel.Provider>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: c.overlay, alignItems: "center", justifyContent: "center", padding: space.lg },
  overlayCompact: { justifyContent: "flex-end", padding: 0 },
  panel: { maxHeight: "92%", backgroundColor: c.surface, borderRadius: radius.xl, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 30, shadowOffset: { width: 0, height: 10 } },
  panelCompact: { width: "100%", maxHeight: "94%", borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  grabber: { alignSelf: "center", width: 38, height: 5, borderRadius: 3, backgroundColor: c.borderStrong, marginTop: space.sm },
  head: { flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingHorizontal: space.lg + 4, paddingTop: space.lg, paddingBottom: space.sm },
  close: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: c.muted },
  body: { flexGrow: 0 },
  bodyContent: { paddingHorizontal: space.lg + 4, paddingTop: space.sm, paddingBottom: space.lg + 4, gap: space.md },
  footer: { paddingHorizontal: space.lg + 4, paddingTop: space.md, paddingBottom: space.lg + 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator, gap: space.sm },
});
