import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { AUTO_CHECK_MS, clearPostpone, isNewer, isPostponed, isRequired, parseManifest, postpone as savePostpone, UPDATE_MANIFEST_URL, type UpdateManifest } from "./manifest";
import { getUpdateBridge, type UpdateBridge } from "./updateBridge";

export type UpdateStatus = "unsupported" | "idle" | "checking" | "upToDate" | "available" | "downloading" | "ready" | "permission" | "error";
export type UpdateState = {
  status: UpdateStatus;
  installed: { versionCode: number; versionName: string } | null;
  latest: UpdateManifest | null;
  /** 0–1 while downloading; null when the size is unknown. */
  progress: number | null;
  error: string;
  /** The user chose "Más tarde" for this version. */
  postponed: boolean;
  required: boolean;
  /** The Android installer was opened at least once for this download. */
  installerOpened: boolean;
};
type UpdateActions = { check: (manual?: boolean) => Promise<void>; download: () => Promise<void>; install: () => Promise<void>; postpone: () => void; cancel: () => Promise<void> };

const initial: UpdateState = { status: "unsupported", installed: null, latest: null, progress: null, error: "", postponed: false, required: false, installerOpened: false };
const UpdateContext = createContext<UpdateState & UpdateActions>({ ...initial, check: async () => {}, download: async () => {}, install: async () => {}, postpone: () => {}, cancel: async () => {} });

const errorText: Record<string, string> = {
  network: "No pudimos descargar la actualización. Revisa la conexión a internet e intenta de nuevo.",
  storage: "No hay espacio suficiente en el equipo para la actualización. Libera espacio (fotos o apps que no uses) e intenta de nuevo.",
  checksum: "La descarga llegó incompleta y la descartamos. Intenta de nuevo; si se repite, avisa al administrador.",
  package: "El archivo de la actualización no es válido y lo descartamos. Avisa al administrador.",
  invalid: "La información de la actualización no es válida. Avisa al administrador.",
  missing: "La actualización descargada ya no está en el equipo. Descárgala de nuevo.",
  install: "No pudimos abrir el instalador de Android. Intenta de nuevo.",
  settings: "No pudimos abrir el permiso de instalación. Ábrelo en Ajustes de Android → Apps → Pizzería POS → Instalar apps desconocidas.",
};
const friendly = (error: unknown) => errorText[(error as { code?: string })?.code ?? ""] ?? errorText.network;

export function UpdateProvider({ children, bridge: injected }: { children: ReactNode; bridge?: UpdateBridge | null }) {
  const bridge = useMemo(() => injected === undefined ? getUpdateBridge() : injected, [injected]);
  const [state, setState] = useState<UpdateState>(() => ({ ...initial, status: bridge ? "idle" : "unsupported" }));
  const stateRef = useRef(state); stateRef.current = state;
  const lastCheck = useRef(0);
  const live = useRef(true);
  const update = useCallback((patch: Partial<UpdateState>) => { if (live.current) setState((current) => ({ ...current, ...patch })); }, []);

  const check = useCallback(async (manual = false) => {
    if (!bridge || ["checking", "downloading"].includes(stateRef.current.status)) return;
    lastCheck.current = Date.now();
    update({ status: "checking", error: "" });
    try {
      const info = await bridge.getInfo();
      const installed = { versionCode: info.versionCode, versionName: info.versionName };
      const manifest = parseManifest((await bridge.fetchManifest({ url: UPDATE_MANIFEST_URL })).body);
      if (!manifest) { update({ installed, status: manual ? "error" : "idle", error: manual ? "No pudimos leer la información de la versión nueva. Intenta más tarde." : "" }); return; }
      if (!isNewer(manifest, info.versionCode)) { update({ installed, latest: manifest, status: "upToDate", postponed: false, required: false }); return; }
      if (manual) clearPostpone();
      update({
        installed, latest: manifest, required: isRequired(manifest, info.versionCode), installerOpened: false, progress: null,
        postponed: !manual && isPostponed(manifest.versionCode),
        status: info.downloadedVersionCode === manifest.versionCode ? "ready" : "available",
      });
    } catch {
      // An automatic check that fails (no internet) stays silent; a manual one explains why.
      update({ status: manual ? "error" : "idle", error: manual ? "No pudimos consultar si hay una versión nueva. Revisa la conexión a internet e intenta de nuevo." : "" });
    }
  }, [bridge, update]);

  const install = useCallback(async () => {
    if (!bridge) return;
    try {
      const result = await bridge.install();
      update(result.needsPermission ? { status: "permission", error: "" } : { status: "ready", installerOpened: true, error: "" });
    } catch (error) {
      update({ status: (error as { code?: string })?.code === "missing" ? "available" : "error", error: friendly(error) });
    }
  }, [bridge, update]);

  const download = useCallback(async () => {
    const latest = stateRef.current.latest;
    if (!bridge || !latest || stateRef.current.status === "downloading") return;
    update({ status: "downloading", progress: 0, error: "", postponed: false });
    const listener = await bridge.addListener("progress", ({ downloaded, total }) => update({ progress: total > 0 ? Math.min(1, downloaded / total) : null })).catch(() => null);
    try {
      await bridge.download({ url: latest.apkUrl, sha256: latest.sha256, versionCode: latest.versionCode });
      update({ status: "ready", progress: 1 });
      await install();
    } catch (error) {
      const code = (error as { code?: string })?.code;
      if (code === "installed") update({ status: "upToDate" });
      else if (code === "cancelled") update({ status: "available", progress: null });
      else update({ status: "error", progress: null, error: friendly(error) });
    } finally { void listener?.remove(); }
  }, [bridge, install, update]);

  const postpone = useCallback(() => {
    const latest = stateRef.current.latest;
    if (!latest || stateRef.current.required) return;
    savePostpone(latest.versionCode);
    update({ postponed: true });
  }, [update]);

  const cancel = useCallback(async () => { await bridge?.cancel().catch(() => {}); }, [bridge]);

  useEffect(() => {
    live.current = true;
    if (!bridge) return () => { live.current = false; };
    const first = setTimeout(() => void check(), 3000);
    const timer = setInterval(() => void check(), 6 * AUTO_CHECK_MS);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      // Back from Android's permission screen: continue straight to the installer.
      if (stateRef.current.status === "permission") {
        void bridge.getInfo().then((info) => { if (info.canInstall) void install(); }).catch(() => {});
      } else if (Date.now() - lastCheck.current > AUTO_CHECK_MS) void check();
    });
    return () => { live.current = false; clearTimeout(first); clearInterval(timer); subscription.remove(); };
  }, [bridge, check, install]);

  const value = useMemo(() => ({ ...state, check, download, install, postpone, cancel }), [state, check, download, install, postpone, cancel]);
  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}

export const useAppUpdate = () => useContext(UpdateContext);
