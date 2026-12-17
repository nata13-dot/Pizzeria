import { Pressable, View } from "react-native";
import { errorMessage, post } from "../api/client";
import { dateTime } from "../lib/dates";
import { emitAppEvent } from "../session/events";
import { useRouter } from "../session/router";
import { Button, c, Empty, ErrorState, Loading, radius, Row, Screen, space, T, useFeedback, usePaged } from "../ui";
import type { ScreenProps } from "./modules";
import { screenFromPush } from "./modules";

type Item = { id: number; event: string; title: string; body: string; data: Record<string, string> | null; read_at: string | null; created_at: string };

export function NotificationsScreen(_: ScreenProps) {
  const { go } = useRouter();
  const { toast } = useFeedback();
  const list = usePaged<Item>("/notifications", {}, 30);
  const markAll = async () => {
    try { await post("/notifications/read"); emitAppEvent({ type: "notifications-read" }); void list.reload(); } catch (e) { toast("danger", "No se pudo marcar como leído", errorMessage(e)); }
  };
  const open = async (n: Item) => {
    if (!n.read_at) { void post("/notifications/read", { ids: [n.id] }).then(() => emitAppEvent({ type: "notifications-read" })).catch(() => undefined); }
    const screen = n.data?.screen ? screenFromPush[n.data.screen] : undefined;
    if (screen) go(screen); else void list.reload();
  };
  return (
    <Screen title="Avisos" actions={<Button variant="secondary" label="Marcar todo como leído" onPress={markAll} />}>
      {list.error ? <ErrorState where="los avisos" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {!list.loading && !list.items.length && !list.error ? <Empty title="Sin avisos">Aquí aparecen pedidos nuevos, insumos por acabarse y cierres de caja.</Empty> : null}
      {list.items.map((n) => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => open(n)}
          style={({ pressed }) => ({ flexDirection: "row", gap: space.md, padding: space.md + 2, borderRadius: radius.lg, backgroundColor: pressed ? c.raised : c.surface })}>
          <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 7, backgroundColor: n.read_at ? "transparent" : c.primary }} accessibilityLabel={n.read_at ? undefined : "Sin leer"} />
          <View style={{ flex: 1, gap: 2 }}>
            <Row><T v="strong" style={{ flex: 1 }}>{n.title}</T><T v="caption">{dateTime(n.created_at)}</T></Row>
            <T color={c.textMuted}>{n.body}</T>
          </View>
        </Pressable>
      ))}
      {list.hasMore ? <Button variant="secondary" label="Ver más avisos" onPress={list.loadMore} loading={list.loadingMore} /> : null}
      <View />
    </Screen>
  );
}
