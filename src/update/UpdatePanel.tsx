import { View } from "react-native";
import { Button, c, Notice, radius, Row, space, Stack, T } from "../ui";
import { megabytes } from "./manifest";
import { useAppUpdate } from "./UpdateProvider";

const percent = (value: number) => `${Math.round(value * 100)} %`;

/** Qué hacer con una versión nueva, en pasos sencillos. Lo usan el aviso superior y Mi cuenta. */
function UpdateActions() {
  const update = useAppUpdate();
  const { status, latest, progress, required, installerOpened } = update;
  if (!latest) return null;
  const later = !required ? <Button size="sm" variant="secondary" label="Más tarde" onPress={update.postpone} /> : null;
  if (status === "downloading") return (
    <Stack gap={space.sm}>
      <T accessibilityLiveRegion="polite">{progress === null ? "Descargando la actualización…" : `Descargando la actualización… ${percent(progress)}`}</T>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: c.muted, overflow: "hidden" }}><View style={{ height: "100%", borderRadius: radius.sm, backgroundColor: c.primary, width: progress === null ? "35%" : `${Math.max(3, progress * 100)}%` }} /></View>
      <T v="caption">Puedes seguir trabajando mientras termina.</T>
      <Row><Button size="sm" variant="secondary" label="Cancelar descarga" onPress={update.cancel} /></Row>
    </Stack>
  );
  if (status === "permission") return (
    <Stack gap={space.sm}>
      <T>Android necesita tu permiso para instalar la actualización.</T>
      <T v="caption">1. Toca «Dar permiso». 2. Activa «Permitir de esta fuente». 3. Regresa a la app: el instalador se abrirá solo.</T>
      <Row wrap><Button size="sm" label="Dar permiso" onPress={update.install} />{later}</Row>
    </Stack>
  );
  if (status === "ready") return (
    <Stack gap={space.sm}>
      <T>{installerOpened ? "Se abrió el instalador. Toca «Actualizar» en la ventana de Android." : "La actualización ya está descargada."}</T>
      <T v="caption">La app se cerrará y volverá a abrir. Tu pedido en curso se conserva.</T>
      <Row wrap><Button size="sm" label={installerOpened ? "Abrir el instalador otra vez" : "Instalar ahora"} onPress={update.install} />{later}</Row>
    </Stack>
  );
  return (
    <Stack gap={space.sm}>
      {latest.notes.slice(0, 4).map((note) => <T key={note} v="caption">• {note}</T>)}
      {status === "error" && update.error ? <Notice tone="danger" title="No se pudo actualizar">{update.error}</Notice> : null}
      <T v="caption">{latest.size ? `Descarga de ${megabytes(latest.size)}. ` : ""}Tu pedido en curso se conserva al instalar.</T>
      <Row wrap><Button size="sm" label={status === "error" ? "Intentar de nuevo" : "Descargar e instalar"} onPress={update.download} />{later}</Row>
    </Stack>
  );
}

const pending = ["available", "downloading", "ready", "permission"];

/** Se muestra arriba de cada pantalla mientras espera una versión nueva (salvo que se pospuso). */
export function UpdateBanner() {
  const update = useAppUpdate();
  const visible = update.latest && (pending.includes(update.status) || (update.status === "error" && update.installed && update.latest.versionCode > update.installed.versionCode));
  if (!visible || (update.postponed && !update.required && update.status !== "downloading")) return null;
  return (
    <View style={{ padding: space.md, paddingBottom: 0 }}>
      <Notice tone={update.required ? "warning" : "info"} title={update.required ? `Actualización necesaria: versión ${update.latest!.versionName}` : `Nueva versión disponible: ${update.latest!.versionName}`}>
        {update.required ? <T>Esta versión de la app ya no es compatible. Actualízala para seguir trabajando.</T> : null}
        <UpdateActions />
      </Notice>
    </View>
  );
}

/** Sección "Actualizaciones" en Mi cuenta: versión instalada y búsqueda manual. */
export function UpdateSettings() {
  const update = useAppUpdate();
  if (update.status === "unsupported") return null;
  const newer = update.latest && update.installed && update.latest.versionCode > update.installed.versionCode;
  return (
    <Stack gap={space.sm}>
      <T color={c.textMuted}>{update.installed ? `Tienes la versión ${update.installed.versionName}.` : "Consultando la versión instalada…"}</T>
      {update.status === "upToDate" ? <Notice tone="success" title="La app está al día" /> : null}
      {update.status === "error" && !newer ? <Notice tone="danger" title="No se pudo consultar">{update.error}</Notice> : null}
      {newer ? <><T>Versión {update.latest!.versionName} disponible.</T><UpdateActions /></> : <Row><Button variant="secondary" label="Buscar actualizaciones" loading={update.status === "checking"} onPress={() => update.check(true)} /></Row>}
    </Stack>
  );
}
