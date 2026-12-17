import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, configureApi, get, post } from "../api/client";
import type { LoginResponse, Permission, Profile } from "../api/types";
import { setTimezone } from "../lib/dates";
import { load, remove, save } from "../lib/storage";

const KEY = "pz2.session";
type Stored = { token: string; profile: Profile };
type Status = "anon" | "ready";
type SessionValue = {
  status: Status; profile: Profile | null; token: string | null;
  /** Por qué se pidió iniciar sesión de nuevo (sesión vencida, usuario desactivado). */
  notice: string;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  setProfile: (profile: Profile) => void;
  can: (...permissions: Permission[]) => boolean;
};

const Ctx = createContext<SessionValue | null>(null);
export function useSession(): SessionValue {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSession fuera de SessionProvider");
  return value;
}

export function deviceName(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad/i.test(ua)) return "iPhone/iPad";
  if (/Windows/i.test(ua)) return "Computadora Windows";
  if (/Mac/i.test(ua)) return "Mac";
  if (/Linux/i.test(ua)) return "Computadora Linux";
  return "Navegador";
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const initial = useMemo(() => load<Stored | null>(KEY, null), []);
  const [token, setToken] = useState<string | null>(initial?.token ?? null);
  const [profile, setProfileState] = useState<Profile | null>(initial?.profile ?? null);
  const [notice, setNotice] = useState("");
  const tokenRef = useRef(token); tokenRef.current = token;

  const persist = useCallback((nextToken: string | null, nextProfile: Profile | null) => {
    if (nextToken && nextProfile) save(KEY, { token: nextToken, profile: nextProfile }); else remove(KEY);
    if (nextProfile) setTimezone(nextProfile.branch.timezone);
  }, []);

  const setProfile = useCallback((next: Profile) => {
    setProfileState(next);
    persist(tokenRef.current, next);
  }, [persist]);

  const expire = useCallback((message: string) => {
    // Solo se borra la sesión: el carrito y los formularios guardados se conservan.
    setToken(null); tokenRef.current = null;
    setNotice(message);
    persist(null, null);
  }, [persist]);

  // Se configura durante el primer render (no en un efecto): las pantallas hijas piden datos
  // en sus propios efectos, que corren antes que los de este proveedor.
  const expireRef = useRef(expire); expireRef.current = expire;
  useState(() => configureApi({
    token: () => tokenRef.current,
    onUnauthorized: (code) => expireRef.current(code === "user_inactive" ? "Tu usuario fue desactivado. Pide ayuda a un administrador." : "Tu sesión terminó. Vuelve a entrar; tu pedido en curso se conservó."),
    onPasswordRequired: () => setProfileState((p) => (p ? { ...p, user: { ...p.user, must_change_password: true } } : p)),
  }));

  const refresh = useCallback(async () => {
    if (!tokenRef.current) return;
    try { setProfile(await get<Profile>("/me")); } catch { /* sin conexión: se usa el perfil guardado */ }
  }, [setProfile]);

  useEffect(() => { if (initial) { setTimezone(initial.profile.branch.timezone); void refresh(); } }, [initial, refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const result = await api<LoginResponse>("/auth/login", { method: "POST", body: { username: username.trim(), password, device_name: deviceName() }, auth: false });
    const { token: newToken, expires_at: _e, ...prof } = result;
    setToken(newToken); tokenRef.current = newToken;
    setProfileState(prof); setNotice("");
    persist(newToken, prof);
  }, [persist]);

  const logout = useCallback(async () => {
    try { await post("/auth/logout"); } catch (e) { if (!(e instanceof ApiError)) throw e; }
    setToken(null); tokenRef.current = null; setProfileState(null); setNotice("");
    persist(null, null);
  }, [persist]);

  const can = useCallback((...permissions: Permission[]) => !!profile && permissions.some((p) => profile.permissions.includes(p)), [profile]);

  const value = useMemo<SessionValue>(() => ({ status: token && profile ? "ready" : "anon", profile, token, notice, login, logout, refresh, setProfile, can }), [token, profile, notice, login, logout, refresh, setProfile, can]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
