import { Fragment, useEffect, useMemo, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { get } from "../api/client";
import { useCart } from "../pos/store";
import { onAppEvent } from "../session/events";
import { useRouter } from "../session/router";
import { useSession } from "../session/Session";
import { UpdateBanner } from "../update/UpdatePanel";
import { c, Icon, radius, Sheet, space, T, type IconName } from "../ui";
import { ScreenBoundary } from "../ui/Boundary";
import { brand, brandGradient, flameGradient, kbd, webOnly } from "../ui/theme";
import { homeKey, modules, type ModuleDef } from "./modules";

function useUnread(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => get<{ unread_count: number }>("/notifications", { unread: 1, per_page: 1 }).then((r) => alive && setCount(r.unread_count)).catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    const off = onAppEvent((d) => { if (d.type === "push" || d.type === "notifications-read") load(); });
    return () => { alive = false; clearInterval(timer); off(); };
  }, []);
  return count;
}

const GROUPS = ["Día a día", "Administración", "Cuenta"] as const;
const iconOf = (name: string, active: boolean) => (active ? name : `${name}-outline`) as IconName;
const countLabel = (n: number) => (n > 99 ? "99+" : String(n));

/**
 * Estructura de la app.
 * - Teléfono y tableta vertical: barra de pestañas abajo (al alcance del pulgar) con lo más usado del puesto,
 *   Avisos y "Más" con todo lo demás.
 * - Tableta horizontal y computadora: barra lateral con todos los módulos.
 */
export function Shell() {
  const { profile, can } = useSession();
  const { route, go } = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 1000;
  const [moreOpen, setMoreOpen] = useState(false);
  const unread = useUnread();
  const cartCount = useCart((s) => s.lines.length);

  const allowed = useMemo(() => modules.filter((m) => !m.perms || can(...m.perms)), [can]);
  const fallback = useMemo(() => {
    const home = profile ? homeKey(profile.user.role.home_module) : "vender";
    return allowed.find((m) => m.key === home && !m.hidden) ?? allowed.find((m) => !m.hidden) ?? allowed[0];
  }, [allowed, profile]);
  const active = allowed.find((m) => m.key === route.name) ?? fallback;

  // Pestañas: la pantalla de inicio del puesto y lo siguiente del día a día (máximo 3), luego Avisos y Más.
  const tabs = useMemo(() => {
    const daily = allowed.filter((m) => m.group === "Día a día" && !m.hidden);
    const first = allowed.find((m) => m.key === fallback.key && !m.hidden);
    return [...(first ? [first] : []), ...daily.filter((m) => m.key !== first?.key)].slice(0, 3);
  }, [allowed, fallback]);
  const inMore = !tabs.some((t) => t.key === active.key) && active.key !== "avisos";

  useEffect(() => { if (route.name !== active.key) go(active.key, { replace: true }); }, [route.name, active.key, go]);

  const Component = active.component;
  const open = (m: ModuleDef) => { setMoreOpen(false); go(m.key); };
  const cartBadge = (m: ModuleDef) => (m.key === "vender" && cartCount > 0 && active.key !== "vender" ? cartCount : 0);

  const list = (sidebar: boolean) => (
    <View style={sidebar ? styles.sideList : styles.moreList}>
      {GROUPS.map((group) => {
        const items = allowed.filter((m) => m.group === group && !m.hidden);
        if (!items.length) return null;
        return (
          <View key={group} style={styles.navGroup}>
            <T v="caption" color={c.textSubtle} style={styles.groupLabel}>{group.toUpperCase()}</T>
            <View style={sidebar ? null : styles.groupBox}>
              {items.map((m, i) => {
                const selected = m.key === active.key;
                const badge = cartBadge(m);
                return (
                  <Fragment key={m.key}>
                    {!sidebar && i > 0 ? <View style={styles.separator} /> : null}
                    <Pressable accessibilityRole="link" accessibilityState={{ selected }} accessibilityLabel={badge ? `${m.label}, pedido en curso con ${badge} productos` : m.label} onPress={() => open(m)}
                      style={({ pressed, hovered, focused }: { pressed: boolean; hovered?: boolean; focused?: boolean }) => [
                        sidebar ? styles.sideItem : styles.moreItem,
                        sidebar && selected && styles.sideActive,
                        (pressed || hovered) && !(sidebar && selected) && { backgroundColor: c.muted },
                        focused && kbd() && styles.focus,
                      ]}>
                      <View style={[styles.iconTile, { backgroundColor: sidebar ? "transparent" : c.primary }, !sidebar && selected && styles.flameTile]}>
                        <Icon name={iconOf(m.icon, selected)} size={sidebar ? 22 : 19} color={sidebar ? (selected ? c.onPrimary : c.primaryInk) : "#fff"} />
                      </View>
                      <T v="strong" color={sidebar && selected ? c.onPrimary : c.text} style={{ flex: 1 }} numberOfLines={1}>{m.label}</T>
                      {badge ? <View style={styles.count}><T v="caption" color="#fff" style={styles.countText}>{badge}</T></View> : null}
                      {!sidebar ? <Icon name="chevron-forward" size={18} color={c.textSubtle} /> : null}
                    </Pressable>
                  </Fragment>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );

  const content = (
    <View style={styles.main}>
      <UpdateBanner />
      <ScreenBoundary name={active.label}><Component route={route} /></ScreenBoundary>
    </View>
  );

  if (wide) {
    return (
      <View style={[styles.root, styles.rootWide]}>
        <View style={styles.sidebar}>
          <View style={styles.sideHead}>
            <Image source={require("../../assets/brand-mark.png")} style={styles.sideLogo} accessibilityLabel="El Espinazo del Diablo" />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="sub" color="#FFFFFF" numberOfLines={1}>Punto de venta</T>
              <T v="caption" color="rgba(255,255,255,0.85)" numberOfLines={1}>{profile?.user.name} · {profile?.user.role.name}</T>
            </View>
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: space.xl }}>
            <Pressable accessibilityRole="link" accessibilityState={{ selected: active.key === "avisos" }} accessibilityLabel={unread ? `Avisos: ${unread} sin leer` : "Avisos"} onPress={() => go("avisos")}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.sideItem, styles.sideBell, active.key === "avisos" && styles.sideActive, (pressed || hovered) && active.key !== "avisos" && { backgroundColor: c.muted }]}>
              <View style={styles.iconTile}><Icon name={iconOf("notifications", active.key === "avisos")} size={22} color={active.key === "avisos" ? c.onPrimary : c.primaryInk} /></View>
              <T v="strong" color={active.key === "avisos" ? c.onPrimary : c.text} style={{ flex: 1 }}>Avisos</T>
              {unread > 0 ? <View style={styles.count}><T v="caption" color="#fff" style={styles.countText}>{countLabel(unread)}</T></View> : null}
            </Pressable>
            {list(true)}
          </ScrollView>
        </View>
        {content}
      </View>
    );
  }

  const tab = (key: string, label: string, icon: string, selected: boolean, onPress: () => void, badge = 0, a11y?: string) => (
    <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={a11y ?? label} onPress={onPress}
      style={({ pressed, focused }: { pressed: boolean; focused?: boolean }) => [styles.tab, pressed && { opacity: 0.6 }, focused && kbd() && styles.focus]}>
      <View>
        <Icon name={iconOf(icon, selected)} size={25} color={selected ? c.primaryInk : c.textSubtle} />
        {badge > 0 ? <View style={[styles.count, styles.tabBadge]}><T v="caption" color="#fff" style={styles.countText}>{countLabel(badge)}</T></View> : null}
      </View>
      <T v="caption" color={selected ? c.primaryInk : c.textSubtle} style={styles.tabLabel} numberOfLines={1}>{label}</T>
    </Pressable>
  );

  return (
    <View style={styles.root}>
      {content}
      <View style={styles.tabbar} accessibilityRole="tablist">
        {tabs.map((m) => tab(m.key, m.label, m.icon, m.key === active.key, () => go(m.key), cartBadge(m), cartBadge(m) ? `${m.label}, pedido en curso con ${cartBadge(m)} productos` : undefined))}
        {tab("avisos", "Avisos", "notifications", active.key === "avisos", () => go("avisos"), unread, unread ? `Avisos: ${unread} sin leer` : "Avisos")}
        {tab("mas", "Más", "grid", inMore || moreOpen, () => setMoreOpen(true), 0, "Más: todos los módulos")}
      </View>
      <Sheet visible={moreOpen} title="Todos los módulos" subtitle={`${profile?.user.name} · ${profile?.user.role.name}`} onClose={() => setMoreOpen(false)}>{list(false)}</Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  rootWide: { flexDirection: "row" },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  sidebar: { width: 272, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.separator, backgroundColor: c.sidebar },
  sideHead: { flexDirection: "row", alignItems: "center", gap: space.md, margin: space.sm, marginBottom: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: brand.deepRed, ...webOnly({ backgroundImage: brandGradient } as object) },
  sideLogo: { width: 52, height: 52, borderRadius: 12 },
  flameTile: webOnly({ backgroundImage: flameGradient } as object) ?? { backgroundColor: c.accent },
  sideList: { gap: space.md, paddingHorizontal: space.sm },
  sideBell: { marginHorizontal: space.sm, marginBottom: space.xs },
  sideItem: { minHeight: 46, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm, borderWidth: 2, borderColor: "transparent" },
  sideActive: { backgroundColor: c.primary, ...webOnly({ backgroundImage: brandGradient } as object) },
  moreList: { gap: space.lg },
  navGroup: { gap: 6 },
  groupLabel: { paddingHorizontal: space.md, paddingTop: space.xs, letterSpacing: 0.6 },
  groupBox: { borderRadius: radius.md, overflow: "hidden", backgroundColor: c.raised },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginLeft: 58 },
  moreItem: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.md, borderWidth: 2, borderColor: "transparent" },
  iconTile: { width: 32, height: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  focus: { borderColor: c.focus },
  count: { minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 5 },
  countText: { fontWeight: "700", fontSize: 12, lineHeight: 16 },
  tabbar: {
    flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.separator, backgroundColor: c.chrome, paddingTop: 6,
    paddingBottom: 6, ...webOnly({ backdropFilter: "saturate(180%) blur(20px)", paddingBottom: "max(6px, env(safe-area-inset-bottom))" } as object),
  },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: "transparent" },
  tabLabel: { fontSize: 11, lineHeight: 13, fontWeight: "600" },
  tabBadge: { position: "absolute", top: -4, right: -12, borderWidth: 2, borderColor: c.chromeSolid },
});
