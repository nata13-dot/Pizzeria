import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { Platform, View } from "react-native";
import { enablePush, onPushNavigate } from "./src/push/push";
import { screenFromPush } from "./src/screens/modules";
import { ForcedPasswordScreen, LoginScreen } from "./src/screens/Login";
import { Shell } from "./src/screens/Shell";
import { RouterProvider, useRouter } from "./src/session/router";
import { SessionProvider, useSession } from "./src/session/Session";
import { c } from "./src/ui";
import { FeedbackProvider } from "./src/ui/Feedback";
import { scheme } from "./src/ui/theme";
import { FontScaleContext } from "./src/ui/FontScale";
import { UpdateProvider } from "./src/update/UpdateProvider";

// Barras de desplazamiento y controles del navegador en el modo elegido (claro u oscuro).
if (Platform.OS === "web" && typeof document !== "undefined") {
  document.documentElement.style.colorScheme = scheme;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) { meta = document.createElement("meta"); meta.setAttribute("name", "theme-color"); document.head.appendChild(meta); }
  meta.setAttribute("content", c.bg);
  // En la APK: iconos de la barra de estado de Android legibles sobre el fondo del modo elegido.
  (window as unknown as { PizzeriaDevice?: { setSystemBars?: (light: boolean, background: string) => void } }).PizzeriaDevice?.setSystemBars?.(scheme === "light", c.bg);
  // Detalles de app nativa en el navegador: sin destello azul al tocar (Android), barras de desplazamiento discretas.
  const css = document.createElement("style");
  css.textContent = `html,body{background:${c.bg};-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}
*{scrollbar-width:thin;scrollbar-color:${c.borderStrong} transparent}
::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-thumb{background:${c.borderStrong};border-radius:4px}::-webkit-scrollbar-track{background:transparent}`;
  document.head.appendChild(css);
}

function Root() {
  const { status, token, profile } = useSession();
  const { go, back } = useRouter();
  const pushTried = useRef<number | null>(null);

  // Al tocar un aviso se abre la pantalla correspondiente.
  useEffect(() => { onPushNavigate((screen) => go(screenFromPush[screen] ?? screen)); }, [go]);

  // Registra el equipo para avisos sin preguntar (si ya dio permiso antes).
  useEffect(() => {
    const id = profile?.user.id ?? null;
    if (!token || !id || pushTried.current === id) return;
    pushTried.current = id;
    void enablePush(false).catch(() => undefined);
  }, [token, profile?.user.id]);

  // Botón Atrás de Android: vuelve dentro de la app en lugar de cerrarla.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const handle = CapApp.addListener("backButton", ({ canGoBack }) => { if (canGoBack) back(); else void CapApp.minimizeApp(); });
    return () => { void handle.then((h) => h.remove()); };
  }, [back]);

  if (status !== "ready" || !profile) return <LoginScreen />;
  if (profile.user.must_change_password) return <ForcedPasswordScreen />;
  return <Shell />;
}

function Scaled({ children }: { children: React.ReactNode }) {
  const { profile } = useSession();
  return <FontScaleContext.Provider value={profile?.user.preferences.font_scale ?? 1}>{children}</FontScaleContext.Provider>;
}

export default function App() {
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <SessionProvider>
        <RouterProvider>
          <Scaled>
            <FeedbackProvider>
              <UpdateProvider>
                <Root />
              </UpdateProvider>
            </FeedbackProvider>
          </Scaled>
        </RouterProvider>
      </SessionProvider>
    </View>
  );
}
