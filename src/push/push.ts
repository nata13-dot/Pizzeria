/**
 * Avisos push con Firebase Cloud Messaging.
 * - APK (Capacitor): token nativo, canales de Android y notificación local cuando la app está abierta.
 * - Navegador: token web con la llave VAPID; el service worker muestra el aviso.
 * El token se registra en POST /devices; el servidor decide a quién le llega cada evento.
 */
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { Platform } from "react-native";
import { post, put } from "../api/client";
import { load, save } from "../lib/storage";
import { SOUNDS } from "../lib/sound";
import { emitAppEvent } from "../session/events";
import { deviceName } from "../session/Session";
import { APP_VERSION } from "../version";
import { brand } from "../ui/theme";

export type DeviceRecord = { id: number; fcm_token: string; sound: string; muted_events: string[] | null; platform: string; name: string };
const DEVICE_KEY = "pz2.device";
export const savedDevice = () => load<DeviceRecord | null>(DEVICE_KEY, null);
const URGENT = ["order_to_kitchen", "order_ready_for_delivery", "order_ready_for_pickup"];

const isNative = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "",
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_SENDER_ID ?? "",
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? "",
};
// Opcional: sin clave propia, Firebase usa su clave VAPID pública por defecto.
const vapidKey = process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY || undefined;

export type PushSupport = "native" | "web" | "web-unconfigured" | "unsupported";
export function pushSupport(): PushSupport {
  if (isNative()) return "native";
  if (Platform.OS !== "web" || typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator) || !window.isSecureContext) return "unsupported";
  return firebaseConfig.apiKey && firebaseConfig.appId && firebaseConfig.messagingSenderId ? "web" : "web-unconfigured";
}

export function permissionState(): "granted" | "denied" | "default" | "unknown" {
  if (isNative()) return "unknown";
  if (typeof Notification === "undefined") return "unknown";
  return Notification.permission;
}

let navigate: (screen: string) => void = () => {};
export function onPushNavigate(handler: (screen: string) => void): void { navigate = handler; }

async function register(token: string, platform: "android" | "web"): Promise<DeviceRecord> {
  const current = savedDevice();
  const device = await post<DeviceRecord>("/devices", { fcm_token: token, platform, name: deviceName(), app_version: APP_VERSION, sound: current?.sound ?? "default" });
  save(DEVICE_KEY, device);
  return device;
}

// ---------- Android ----------
let nativeReady = false;
let tokenWaiter: { resolve: (t: string) => void; reject: (e: unknown) => void } | null = null;
async function createChannels(): Promise<void> {
  // Canales de la v1 que ya no se usan: se quitan para no confundir en Ajustes de Android.
  const existing = await PushNotifications.listChannels().catch(() => ({ channels: [] as { id: string }[] }));
  for (const ch of existing.channels) if (ch.id.startsWith("orders_arrival")) await PushNotifications.deleteChannel({ id: ch.id }).catch(() => undefined);
  for (const s of SOUNDS) {
    await PushNotifications.createChannel({ id: `pedidos_${s.key}`, name: `Pedidos · ${s.label}`, description: "Pedidos nuevos para cocina y pedidos listos.", importance: 5, visibility: 1, sound: s.file, vibration: true, lights: true, lightColor: brand.red });
  }
  await PushNotifications.createChannel({ id: "avisos", name: "Avisos", description: "Inventario, cancelaciones y caja.", importance: 3, visibility: 1, vibration: true });
}

async function initNative(): Promise<DeviceRecord | null> {
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === "prompt" || permission.receive === "prompt-with-rationale") permission = await PushNotifications.requestPermissions();
  if (permission.receive !== "granted") return null;
  await createChannels();
  if (!nativeReady) {
    nativeReady = true;
    await PushNotifications.addListener("pushNotificationReceived", (n) => {
      const data = Object.fromEntries(Object.entries(n.data ?? {}).map(([k, v]) => [k, String(v)]));
      emitAppEvent({ type: "push", ...data });
      // Con la app abierta Android no muestra el aviso solo: se muestra como notificación local en su canal.
      const sound = savedDevice()?.sound ?? "default";
      void LocalNotifications.schedule({ notifications: [{ id: Number(data.notification_id) || Date.now() % 2147483647, title: n.title ?? "Pizzería", body: n.body ?? "", extra: data,
        channelId: URGENT.includes(data.event) ? `pedidos_${sound}` : "avisos" }] }).catch(() => undefined);
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", (a) => { const s = a.notification.data?.screen; if (s) navigate(String(s)); });
    await LocalNotifications.addListener("localNotificationActionPerformed", (a) => { const s = a.notification.extra?.screen; if (s) navigate(String(s)); });
    await PushNotifications.addListener("registration", ({ value }) => { tokenWaiter?.resolve(value); tokenWaiter = null; });
    await PushNotifications.addListener("registrationError", (e) => { tokenWaiter?.reject(e); tokenWaiter = null; });
  }
  const token = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => { tokenWaiter = null; reject(new Error("timeout")); }, 20000);
    tokenWaiter = { resolve: (t) => { clearTimeout(timer); resolve(t); }, reject: (e) => { clearTimeout(timer); reject(e); } };
    void PushNotifications.register();
  });
  return register(token, "android");
}

// ---------- Navegador ----------
let swListener = false;
async function initWeb(): Promise<DeviceRecord | null> {
  const registration = await navigator.serviceWorker.register("/service-worker.js");
  if (!swListener) {
    swListener = true;
    navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
      const data = (event.data ?? {}) as Record<string, string>;
      if (data.kind === "push") emitAppEvent({ type: "push", ...(data.payload as unknown as Record<string, string>) });
      if (data.kind === "open" && data.screen) navigate(data.screen);
    });
  }
  const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
  if (permission !== "granted") return null;
  const [{ initializeApp, getApps }, { getMessaging, getToken }] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: await navigator.serviceWorker.ready.then(() => registration) });
  return register(token, "web");
}

/**
 * Activa los avisos en este equipo. En el navegador solo pide permiso si la persona
 * lo pidió (interactive) o si ya lo había concedido.
 */
export async function enablePush(interactive: boolean): Promise<DeviceRecord | null> {
  const support = pushSupport();
  if (support === "native") return initNative();
  if (support === "web" && (interactive || Notification.permission === "granted")) return initWeb();
  return null;
}

export async function updateDevice(patch: { sound?: string; muted_events?: string[] }): Promise<DeviceRecord | null> {
  const device = savedDevice();
  if (!device) return null;
  const updated = await put<DeviceRecord>(`/devices/${device.id}`, patch);
  save(DEVICE_KEY, updated);
  return updated;
}

export async function testDevice(): Promise<string> {
  const device = savedDevice();
  if (!device) throw new Error("no-device");
  const r = await post<{ message: string }>(`/devices/${device.id}/test`);
  return r.message;
}
