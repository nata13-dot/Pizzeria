import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Platform } from "react-native";

/** Rutas con "#/modulo/id" para que el botón Atrás del navegador y de Android funcionen. */
export type Route = { name: string; id?: string; query: Record<string, string> };

export function parseHash(hash: string): Route {
  const [path, qs = ""] = hash.replace(/^#\/?/, "").split("?");
  const [name = "", id] = path.split("/").filter(Boolean);
  return { name, id, query: Object.fromEntries(new URLSearchParams(qs)) };
}

const current = () => (Platform.OS === "web" && typeof window !== "undefined" ? parseHash(window.location.hash) : { name: "", query: {} });

type RouterValue = { route: Route; go: (path: string, options?: { replace?: boolean }) => void; back: () => void };
const Ctx = createContext<RouterValue>({ route: { name: "", query: {} }, go: () => {}, back: () => {} });
export const useRouter = () => useContext(Ctx);

export function RouterProvider({ children }: { children: ReactNode }) {
  const [route, setRoute] = useState<Route>(current);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onChange = () => setRoute(current());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const go = useCallback((path: string, options?: { replace?: boolean }) => {
    const hash = `#/${path.replace(/^[#/]+/, "")}`;
    if (Platform.OS === "web") {
      if (options?.replace) window.history.replaceState(null, "", hash); else window.history.pushState(null, "", hash);
    }
    setRoute(parseHash(hash));
  }, []);
  const back = useCallback(() => { if (Platform.OS === "web" && window.history.length > 1) window.history.back(); }, []);
  const value = useMemo(() => ({ route, go, back }), [route, go, back]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
