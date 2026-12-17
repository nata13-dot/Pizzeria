import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { api, del, errorMessage } from "../../api/client";
import { pickPhoto } from "../../lib/photo";
import { Button, c, Icon, radius, Row, space, Stack, T, useFeedback } from "../../ui";
import { useFill } from "../../ui/theme";

type Props = {
  /** Qué se está fotografiando, para los textos: "el producto", "la especialidad", "el paquete". */
  what: string;
  imageUrl: string | null;
  /** Ruta de la API: POST {path} sube, DELETE {path} quita. */
  path: string;
  onChanged: (url: string | null) => void;
};

/**
 * Foto de algo del menú: vista previa con la misma proporción que en el punto de venta (4:3),
 * agregar/cambiar (se reduce en el equipo) y quitar con confirmación.
 */
export function PhotoEditor({ what, imageUrl, path, onChanged }: Props) {
  const { toast, confirm } = useFeedback();
  const fill = useFill();
  const [busy, setBusy] = useState<"" | "up" | "remove">("");
  const [url, setUrl] = useState(imageUrl);

  const upload = async () => {
    let photo: Blob | null;
    try { photo = await pickPhoto(); } catch (e) { toast("danger", "No se pudo usar la foto", errorMessage(e)); return; }
    if (!photo) return;
    setBusy("up");
    try {
      const data = new FormData();
      data.append("image", photo, "foto.jpg");
      const r = await api<{ image_url: string }>(path, { method: "POST", body: data });
      setUrl(r.image_url); onChanged(r.image_url);
      toast("success", "Foto guardada", `Ya se ve en el punto de venta.`);
    } catch (e) { toast("danger", "No se pudo subir la foto", errorMessage(e)); } finally { setBusy(""); }
  };
  const remove = async () => {
    const r = await confirm({ title: "Quitar foto", body: `${what[0].toUpperCase()}${what.slice(1)} se verá con su inicial en el punto de venta.`, confirmLabel: "Quitar foto", cancelLabel: "Conservar" });
    if (!r.ok) return;
    setBusy("remove");
    try { await del(path); setUrl(null); onChanged(null); toast("success", "Foto quitada"); }
    catch (e) { toast("danger", "No se pudo quitar la foto", errorMessage(e)); } finally { setBusy(""); }
  };

  return (
    <Row wrap gap={space.md} style={{ alignItems: "center" }}>
      <View style={[styles.frame, { backgroundColor: fill }]}>
        {url ? <Image source={{ uri: url }} style={styles.image} resizeMode="cover" accessibilityLabel={`Foto de ${what}`} />
          : <Stack gap={4} style={{ alignItems: "center" }}><Icon name="image-outline" size={32} color={c.textSubtle} /><T v="caption">Sin foto</T></Stack>}
      </View>
      <Stack gap={space.sm} style={{ flex: 1, minWidth: 180 }}>
        <T v="caption">Se ve en el punto de venta. Puedes tomarla con la cámara o elegirla de la galería; se reduce sola.</T>
        <Button variant="secondary" icon="camera-outline" label={url ? "Cambiar foto" : "Agregar foto"} onPress={upload} loading={busy === "up"} disabled={!!busy} />
        {url ? <Button variant="ghost" icon="trash-outline" label="Quitar foto" onPress={remove} loading={busy === "remove"} disabled={!!busy} /> : null}
      </Stack>
    </Row>
  );
}

const styles = StyleSheet.create({
  frame: { width: 160, aspectRatio: 4 / 3, borderRadius: radius.md, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  image: { width: "100%", height: "100%" },
});
