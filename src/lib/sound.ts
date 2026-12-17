import { useEffect } from "react";
import { Platform } from "react-native";

/** Tonos de aviso (los mismos archivos que usan los canales de Android). */
export const SOUNDS = [
  { key: "default", label: "Aviso original", file: "pedido.wav", src: require("../../assets/sounds/pedido.wav") },
  { key: "campana", label: "Campanilla", file: "campana.wav", src: require("../../assets/sounds/campana.wav") },
  { key: "cocina", label: "Aviso de cocina", file: "cocina.mp3", src: require("../../assets/sounds/cocina.mp3") },
  { key: "suave", label: "Aviso suave", file: "suave.mp3", src: require("../../assets/sounds/suave.mp3") },
  { key: "ding", label: "Ding corto", file: "ding.mp3", src: require("../../assets/sounds/ding.mp3") },
] as const;
export type SoundKey = (typeof SOUNDS)[number]["key"];

const uri = (src: unknown): string | null => (typeof src === "string" ? src : (src as { uri?: string; default?: string })?.uri ?? (src as { default?: string })?.default ?? null);

/** Reproduce un tono dentro de la app (tableros de cocina y reparto). El navegador puede bloquearlo hasta que se toque la pantalla. */
export function playSound(key: string = "default"): void {
  if (Platform.OS !== "web" || typeof Audio === "undefined") return;
  const sound = SOUNDS.find((s) => s.key === key) ?? SOUNDS[0];
  const src = uri(sound.src);
  if (src) void new Audio(src).play().catch(() => undefined);
}

/** Mantiene la pantalla encendida (tablero de cocina). */
export function useKeepAwake(active: boolean): void {
  // Wake Lock API cuando existe; se libera al salir de la pantalla.
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    const request = () => (navigator as unknown as { wakeLock: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen").then((l) => { lock = l; }).catch(() => undefined);
    void request();
    const onVisible = () => { if (document.visibilityState === "visible") void request(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { document.removeEventListener("visibilitychange", onVisible); void lock?.release().catch(() => undefined); };
  }, [active]);
}
