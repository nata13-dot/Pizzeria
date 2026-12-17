import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type InstalledInfo = { versionCode: number; versionName: string; canInstall: boolean; downloadedVersionCode: number };
export type UpdateBridge = {
  getInfo(): Promise<InstalledInfo>;
  fetchManifest(options: { url: string }): Promise<{ body: string }>;
  download(options: { url: string; sha256: string; versionCode: number }): Promise<{ versionCode: number }>;
  cancel(): Promise<void>;
  install(): Promise<{ started: boolean; needsPermission: boolean }>;
  openInstallSettings(): Promise<void>;
  addListener(event: "progress", listener: (progress: { downloaded: number; total: number }) => void): Promise<PluginListenerHandle>;
};

const AppUpdate = registerPlugin<UpdateBridge>("AppUpdate");

/** Only the Android app can install updates; the web is updated on the server. */
export function getUpdateBridge(): UpdateBridge | null {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android" ? AppUpdate : null;
}
