import { useEffect, useState } from "react";
import { errorMessage, put } from "../api/client";
import type { Profile } from "../api/types";
import { playSound, SOUNDS } from "../lib/sound";
import { load, save } from "../lib/storage";
import { choosePrinter, configuredPrinter, isAndroidApp, setPaperWidth, webPaperWidth, type PaperWidth, type SavedPrinter } from "../print/device";
import { enablePush, permissionState, pushSupport, savedDevice, testDevice, updateDevice, type DeviceRecord } from "../push/push";
import { useSession } from "../session/Session";
import { Badge, Button, c, Card, Choice, Notice, Row, Screen, Section, space, Stack, T, Toggle, useFeedback } from "../ui";
import { setThemePreference, themePreference } from "../ui/theme";
import { UpdateSettings } from "../update/UpdatePanel";
import { APP_VERSION } from "../version";
import { ChangePasswordForm } from "./Login";
import type { ScreenProps } from "./modules";

const EVENT_LABELS: Record<string, string> = {
  order_to_kitchen: "Pedido nuevo para cocina", order_ready_for_delivery: "Pedido listo para repartir", order_ready_for_pickup: "Pedido listo para entregar en mostrador",
  stock_low: "Insumo por acabarse", stock_expiring: "Insumo por caducar", order_cancelled: "Pedido cancelado", cash_difference: "Diferencia al cerrar caja", cash_closed: "Caja cerrada",
};

export function AccountScreen(_: ScreenProps) {
  const { profile, setProfile, logout } = useSession();
  const { toast, confirm } = useFeedback();
  const prefs = profile?.user.preferences ?? {};
  const savePrefs = async (patch: Partial<Profile["user"]["preferences"]>) => {
    try { setProfile(await put<Profile>("/me/preferences", patch)); } catch (e) { toast("danger", "No se pudo guardar la preferencia", errorMessage(e)); }
  };
  const exit = async () => {
    const r = await confirm({ title: "Cerrar sesión", body: "Tendrás que escribir tu usuario y contraseña para volver a entrar.", confirmLabel: "Cerrar sesión", cancelLabel: "Seguir aquí" });
    if (r.ok) await logout().catch(() => undefined);
  };
  return (
    <Screen title="Mi cuenta y equipo" subtitle={`${profile?.user.name} · ${profile?.user.role.name} · @${profile?.user.username}`}>
      <Section title="Avisos en este equipo"><NotificationsCard /></Section>
      <Section title="Impresora de tickets"><PrinterCard /></Section>
      <Section title="Pantalla">
        <Card><Stack>
          <Choice label="Apariencia en este equipo" value={themePreference} onChange={setThemePreference} options={[
            { value: "system", label: "Automática", hint: "Igual que el teléfono o la computadora (se aplica al abrir la app)." },
            { value: "light", label: "Clara", hint: "Fondo blanco: se lee mejor con mucha luz o en el mostrador." },
            { value: "dark", label: "Oscura", hint: "Fondo negro: cansa menos la vista de noche y ahorra batería." },
          ]} />
          <T v="caption">Al cambiarla la pantalla se recarga; el pedido en curso no se pierde.</T>
          <Choice label="Tamaño de letra" value={prefs.font_scale ?? 1} onChange={(font_scale) => void savePrefs({ font_scale })} options={[{ value: 0.9, label: "Chica" }, { value: 1, label: "Normal" }, { value: 1.15, label: "Grande" }, { value: 1.3, label: "Muy grande" }]} />
          <Choice label="Letra del ticket" value={prefs.receipt_font_size ?? "medium"} onChange={(receipt_font_size) => void savePrefs({ receipt_font_size })} options={[{ value: "small", label: "Chica" }, { value: "medium", label: "Normal" }, { value: "large", label: "Grande" }]} />
          <Toggle label="Sonidos en cocina y reparto" hint="Suena cuando llega un pedido nuevo mientras la pantalla está abierta." value={prefs.sounds !== false} onChange={(sounds) => void savePrefs({ sounds })} />
        </Stack></Card>
      </Section>
      <Section title="Contraseña"><Card><ChangePasswordForm /></Card></Section>
      <Section title="Versión de la app">
        <Card><Stack gap={space.sm}>
          <T color={c.textMuted}>Pizzería POS {APP_VERSION}</T>
          <UpdateSettings />
        </Stack></Card>
      </Section>
      <Button variant="danger" label="Cerrar sesión" onPress={exit} />
    </Screen>
  );
}

function NotificationsCard() {
  const { toast } = useFeedback();
  const support = pushSupport();
  const [device, setDevice] = useState<DeviceRecord | null>(savedDevice());
  const [busy, setBusy] = useState("");
  const [state, setState] = useState(permissionState());
  const [sound, setSound] = useState<string>(device?.sound ?? load("pz2.sound", "default"));

  const activate = async () => {
    setBusy("enable");
    try {
      const d = await enablePush(true);
      setState(permissionState());
      if (d) { setDevice(d); toast("success", "Avisos activados en este equipo"); }
      else toast("warning", "No se activaron los avisos", support === "native" ? "Permite las notificaciones de Pizzería POS en Ajustes de Android → Apps." : "El navegador no dio permiso. Revisa el candado junto a la dirección → Notificaciones → Permitir.");
    } catch (e) { toast("danger", "No se pudieron activar los avisos", errorMessage(e)); } finally { setBusy(""); }
  };
  const changeSound = async (key: string) => {
    setSound(key); save("pz2.sound", key); playSound(key);
    try { const d = await updateDevice({ sound: key }); if (d) setDevice(d); } catch (e) { toast("danger", "No se pudo guardar el tono", errorMessage(e)); }
  };
  const mute = async (event: string, on: boolean) => {
    const muted = new Set(device?.muted_events ?? []);
    if (on) muted.delete(event); else muted.add(event);
    try { const d = await updateDevice({ muted_events: [...muted] }); if (d) setDevice(d); } catch (e) { toast("danger", "No se pudo guardar", errorMessage(e)); }
  };
  const test = async () => {
    setBusy("test");
    try { toast("success", await testDevice()); } catch (e) { toast("danger", "El aviso de prueba falló", errorMessage(e)); } finally { setBusy(""); }
  };
  useEffect(() => { setState(permissionState()); }, []);

  if (support === "unsupported") return <Notice tone="info" title="Este equipo no puede recibir avisos">Usa la app de Android, o Chrome/Edge en una computadora con conexión segura (https).</Notice>;
  if (support === "web-unconfigured") return <Notice tone="info" title="Avisos del navegador sin configurar">El administrador del sistema debe agregar la configuración web de Firebase. Mientras tanto, cocina y reparto se actualizan solos y suenan con la pantalla abierta.</Notice>;
  return (
    <Card><Stack>
      <Row wrap gap={space.sm}>
        {device ? <Badge tone="success" label="Este equipo recibe avisos" /> : <Badge tone="warning" label="Avisos desactivados" />}
        {state === "denied" ? <Badge tone="danger" label="Bloqueados en el navegador" /> : null}
      </Row>
      {!device || state !== "granted" ? <Button label={device ? "Volver a activar avisos" : "Activar avisos en este equipo"} onPress={activate} loading={busy === "enable"} /> : null}
      {state === "denied" ? <T v="caption">El navegador los bloqueó: toca el candado junto a la dirección → Notificaciones → Permitir, y recarga.</T> : null}
      <Choice label="Tono de los pedidos" value={sound} onChange={(k) => void changeSound(k)} options={SOUNDS.map((s) => ({ value: s.key, label: s.label }))} />
      {device ? (
        <>
          <T v="label">Qué avisos recibir en este equipo</T>
          <T v="caption">Solo llegan los que corresponden a tu puesto. Aquí puedes silenciar algunos.</T>
          {Object.entries(EVENT_LABELS).map(([event, label]) => <Toggle key={event} label={label} value={!(device.muted_events ?? []).includes(event)} onChange={(on) => void mute(event, on)} />)}
          <Button variant="secondary" label="Enviar aviso de prueba" onPress={test} loading={busy === "test"} />
        </>
      ) : null}
    </Stack></Card>
  );
}

function PrinterCard() {
  const { toast } = useFeedback();
  const [printer, setPrinter] = useState<SavedPrinter | null>(null);
  const [width, setWidth] = useState<PaperWidth>(webPaperWidth());
  useEffect(() => { void configuredPrinter().then((p) => { setPrinter(p); if (p?.paperWidth) setWidth(p.paperWidth); }).catch(() => undefined); }, []);
  const choose = async () => {
    try { const p = await choosePrinter(); if (p?.configured) { setPrinter(p); toast("success", `Impresora: ${p.name}`); } }
    catch (e) { toast("danger", "No se pudo configurar la impresora", errorMessage(e) === "" ? "" : "Revisa que esté encendida y emparejada por Bluetooth."); }
  };
  return (
    <Card><Stack>
      {isAndroidApp() ? (
        <>
          <T>{printer ? `Impresora: ${printer.name}` : "Sin impresora térmica. Se usará la impresión de Android."}</T>
          <Button variant="secondary" label={printer ? "Cambiar impresora" : "Elegir impresora"} onPress={choose} />
        </>
      ) : <T color={c.textMuted}>En la computadora se abre la ventana de impresión del navegador. Elige ahí tu impresora de tickets.</T>}
      <Choice label="Ancho del papel" value={width} onChange={(w) => { setWidth(w); void setPaperWidth(w); }} options={[{ value: 58, label: "58 mm" }, { value: 80, label: "80 mm" }]} />
    </Stack></Card>
  );
}
