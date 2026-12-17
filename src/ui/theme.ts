import { createContext, useContext } from "react";
import { Platform, StyleSheet } from "react-native";

/**
 * Colores de la marca El Espinazo del Diablo: rojo diablo del logo, rojo oscuro, negro y el naranja/amarillo
 * de las flamas como acento. Hay modo oscuro y claro, con el estilo de iOS: sin bordes gruesos, las capas
 * se distinguen por el tono del fondo (fondo → tarjeta → campo). Contraste revisado para textos.
 */
export const brand = { red: "#D81E2C", deepRed: "#A3141C", flame: "#FF8A1F", gold: "#FFC531", ink: "#0B0B0B" };

const dark = {
  bg: "#0A0707",
  surface: "#1B1314",
  raised: "#2A1E1F",
  muted: "#3D2C2D",
  border: "#3D2C2D",
  borderStrong: "#55403F",
  separator: "rgba(140,96,96,0.35)",
  text: "#FFFFFF",
  textMuted: "#CDBDBC",
  textSubtle: "#9E8B8A",
  primary: "#E3242F",
  primaryPressed: "#B81A23",
  primarySoft: "#43131A",
  primaryInk: "#FF7B70",
  onPrimary: "#FFFFFF",
  accent: "#FFB020",
  accentSoft: "#3C2A08",
  accentInk: "#FFC94D",
  segment: "#5E4747",
  success: "#30D158",
  successSoft: "#0F2A18",
  successSolid: "#248A3D",
  successPressed: "#1D7032",
  warning: "#FFD60A",
  warningSoft: "#332B06",
  danger: "#FF6961",
  dangerSoft: "#3A1614",
  dangerPressed: "#4E1C1A",
  info: "#64B5FF",
  infoSoft: "#0E2238",
  focus: "#FFC531",
  overlay: "rgba(0,0,0,0.6)",
  /** Barras de pestañas y de pedido, translúcidas sobre el contenido. */
  chrome: "rgba(24,16,17,0.88)",
  chromeSolid: "#181011",
  sidebar: "#120C0D",
};

const light: typeof dark = {
  bg: "#F5F0EE",
  surface: "#FFFFFF",
  raised: "#F2EBE9",
  muted: "#E5DAD8",
  border: "#E5DAD8",
  borderStrong: "#CDBDBA",
  separator: "rgba(70,30,30,0.16)",
  text: "#1A1112",
  textMuted: "#5C4C4D",
  textSubtle: "#857574",
  primary: "#D81E2C",
  primaryPressed: "#B0151F",
  primarySoft: "#FCE3E4",
  primaryInk: "#B3141E",
  onPrimary: "#FFFFFF",
  accent: "#F08A00",
  accentSoft: "#FFF0D6",
  accentInk: "#9C5300",
  segment: "#FFFFFF",
  success: "#1E8E3E",
  successSoft: "#DFF5E6",
  successSolid: "#248A3D",
  successPressed: "#1D7032",
  warning: "#8F6A00",
  warningSoft: "#FFF4CC",
  danger: "#D70015",
  dangerSoft: "#FDE2E2",
  dangerPressed: "#F8C9C9",
  info: "#0A62C2",
  infoSoft: "#E0EFFD",
  focus: "#F08A00",
  overlay: "rgba(30,12,12,0.45)",
  chrome: "rgba(255,255,255,0.9)",
  chromeSolid: "#FFFFFF",
  sidebar: "#FFFFFF",
};

/** Apariencia elegida en este equipo: automática (como el teléfono), clara u oscura. */
export type ThemePreference = "system" | "light" | "dark";
const THEME_KEY = "pz2.theme";
function readPreference(): ThemePreference {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(THEME_KEY) : null;
    const v = raw ? (JSON.parse(raw) as string) : "system";
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}
function systemScheme(): "light" | "dark" {
  try { return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark"; } catch { return "dark"; }
}
export const themePreference = readPreference();
/** Se decide una vez al abrir la app: los estilos se crean con estos colores. */
export const scheme: "light" | "dark" = themePreference === "system" ? systemScheme() : themePreference;
export const c = scheme === "light" ? light : dark;

/**
 * Cambia la apariencia. Los estilos se arman al abrir la app, así que se recarga la pantalla;
 * el pedido en curso y la sesión están guardados y no se pierden.
 */
export function setThemePreference(next: ThemePreference): void {
  try { localStorage.setItem(THEME_KEY, JSON.stringify(next)); } catch { /* sin espacio */ }
  const resolved = next === "system" ? systemScheme() : next;
  if (resolved !== scheme && typeof window !== "undefined") window.location.reload();
}

/** Degradado de la marca (rojo del logo al rojo oscuro) para lo que debe llamar la atención. */
export const brandGradient = `linear-gradient(135deg, ${brand.red} 0%, ${brand.deepRed} 100%)`;
/** Degradado de las flamas para acentos (etiquetas, totales destacados). */
export const flameGradient = `linear-gradient(135deg, ${brand.gold} 0%, ${brand.flame} 100%)`;

export type Tone = "neutral" | "primary" | "accent" | "success" | "warning" | "danger" | "info";
export const toneColors: Record<Tone, { fg: string; bg: string }> = {
  neutral: { fg: c.textMuted, bg: c.raised },
  primary: { fg: c.primaryInk, bg: c.primarySoft },
  accent: { fg: c.accentInk, bg: c.accentSoft },
  success: { fg: c.success, bg: c.successSoft },
  warning: { fg: c.warning, bg: c.warningSoft },
  danger: { fg: c.danger, bg: c.dangerSoft },
  info: { fg: c.info, bg: c.infoSoft },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 10, md: 14, lg: 18, xl: 26, pill: 999 };
/** Alto mínimo de lo que se toca (iOS recomienda 44; aquí un poco más para dedos con prisa). */
export const touch = 50;

/** Letra del sistema: San Francisco en Apple, Roboto en Android. */
export const fontFamily = Platform.OS === "web" ? '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", system-ui, sans-serif' : undefined;

export const font = {
  big: { fontSize: 36, lineHeight: 42, fontWeight: "700" as const, letterSpacing: -0.6 },
  title: { fontSize: 32, lineHeight: 38, fontWeight: "700" as const, letterSpacing: -0.5 },
  heading: { fontSize: 22, lineHeight: 28, fontWeight: "700" as const, letterSpacing: -0.3 },
  sub: { fontSize: 18, lineHeight: 24, fontWeight: "600" as const, letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22, fontWeight: "400" as const, letterSpacing: 0 },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: "600" as const, letterSpacing: 0 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" as const, letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "400" as const, letterSpacing: 0 },
};

export const webOnly = <T,>(style: T): T | undefined => (Platform.OS === "web" ? style : undefined);

/**
 * Nivel de la superficie donde se dibuja un componente: 0 = fondo de la pantalla, 1 = dentro de una tarjeta o ventana.
 * Los campos y listas usan un tono más claro que lo que tienen detrás para que siempre se distingan.
 */
export const SurfaceLevel = createContext(0);
export const useFill = () => (useContext(SurfaceLevel) > 0 ? c.raised : c.surface);

export const shared = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  wrap: { flexDirection: "row", flexWrap: "wrap" },
  flex: { flex: 1, minWidth: 0 },
  card: { backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg },
});

/**
 * El marco de foco solo se muestra al navegar con teclado: al tocar la pantalla un marco
 * alrededor de cada botón tocado confunde. Así se comporta :focus-visible en los navegadores.
 */
let keyboardNav = false;
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) keyboardNav = true; }, true);
  window.addEventListener("pointerdown", () => { keyboardNav = false; }, true);
}
export const kbd = () => keyboardNav;
