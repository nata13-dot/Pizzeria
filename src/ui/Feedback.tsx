import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { StyleSheet, View } from "react-native";
import type { Approval } from "../api/types";
import { Button, type ButtonVariant } from "./Button";
import { Notice } from "./Blocks";
import { Field } from "./Field";
import { Sheet } from "./Sheet";
import { T } from "./T";
import { c, radius, space, webOnly, type Tone } from "./theme";

type Toast = { id: number; tone: Tone; title: string; body?: string };
type ConfirmOptions = {
  /** Título específico: "Cancelar pedido #12", "Cerrar caja". */
  title: string; body?: string; confirmLabel: string; cancelLabel?: string; tone?: "danger" | "primary";
  /** Pide un motivo obligatorio antes de confirmar. */
  reason?: { label: string; placeholder?: string; minLength?: number };
};
type Feedback = {
  toast: (tone: Tone, title: string, body?: string) => void;
  confirm: (options: ConfirmOptions) => Promise<{ ok: boolean; reason: string }>;
  /** Pide usuario y contraseña de un administrador; null si se cancela. */
  askApproval: (why: string) => Promise<Approval | null>;
};

const Ctx = createContext<Feedback>({ toast: () => {}, confirm: async () => ({ ok: false, reason: "" }), askApproval: async () => null });
export const useFeedback = () => useContext(Ctx);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirm] = useState<(ConfirmOptions & { resolve: (r: { ok: boolean; reason: string }) => void }) | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [approval, setApproval] = useState<{ why: string; resolve: (a: Approval | null) => void } | null>(null);
  const [admin, setAdmin] = useState({ username: "", password: "" });
  const [adminError, setAdminError] = useState("");
  const seq = useRef(0);

  const toast = useCallback((tone: Tone, title: string, body?: string) => {
    const id = ++seq.current;
    setToasts((list) => [...list.slice(-2), { id, tone, title, body }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === "danger" ? 7000 : 4000);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<{ ok: boolean; reason: string }>((resolve) => {
    setReason(""); setReasonError("");
    setConfirm({ ...options, resolve });
  }), []);

  const askApproval = useCallback((why: string) => new Promise<Approval | null>((resolve) => {
    setAdmin({ username: "", password: "" }); setAdminError("");
    setApproval({ why, resolve });
  }), []);

  const closeConfirm = (ok: boolean) => {
    if (!confirmState) return;
    if (ok && confirmState.reason && reason.trim().length < (confirmState.reason.minLength ?? 3)) {
      setReasonError(`Escribe el motivo (al menos ${confirmState.reason.minLength ?? 3} letras).`);
      return;
    }
    confirmState.resolve({ ok, reason: reason.trim() });
    setConfirm(null);
  };
  const closeApproval = (ok: boolean) => {
    if (!approval) return;
    if (ok && (!admin.username.trim() || !admin.password)) { setAdminError("Escribe el usuario y la contraseña del administrador."); return; }
    approval.resolve(ok ? { username: admin.username.trim(), password: admin.password } : null);
    setApproval(null);
  };

  const value = useMemo(() => ({ toast, confirm, askApproval }), [toast, confirm, askApproval]);
  const confirmVariant: ButtonVariant = confirmState?.tone === "primary" ? "primary" : "danger";

  return (
    <Ctx.Provider value={value}>
      {children}
      {toastLayer(
      <View pointerEvents="box-none" style={[styles.toasts, { position: "fixed" as "absolute" }]} accessibilityLiveRegion="polite">
        {toasts.map((t) => <View key={t.id} pointerEvents="none" style={styles.toast}><Notice tone={t.tone} title={t.title}>{t.body}</Notice></View>)}
      </View>
      )}
      <Sheet visible={!!confirmState} title={confirmState?.title ?? ""} onClose={() => closeConfirm(false)} closeLabel={confirmState?.cancelLabel ?? "Volver"}
        footer={<View style={styles.actions}>
          <Button label={confirmState?.cancelLabel ?? "Volver"} variant="secondary" onPress={() => closeConfirm(false)} style={styles.action} />
          <Button label={confirmState?.confirmLabel ?? ""} variant={confirmVariant} onPress={() => closeConfirm(true)} style={styles.action} />
        </View>}>
        {confirmState?.body ? <T>{confirmState.body}</T> : null}
        {confirmState?.reason ? <Field label={confirmState.reason.label} required value={reason} onChangeText={(v) => { setReason(v); setReasonError(""); }} placeholder={confirmState.reason.placeholder} error={reasonError} autoFocus maxLength={255} /> : null}
      </Sheet>
      <Sheet visible={!!approval} title="Autorización de un administrador" subtitle={approval?.why} onClose={() => closeApproval(false)}
        footer={<View style={styles.actions}>
          <Button label="Volver" variant="secondary" onPress={() => closeApproval(false)} style={styles.action} />
          <Button label="Autorizar" onPress={() => closeApproval(true)} style={styles.action} />
        </View>}>
        <T color={c.textMuted}>Pide a un administrador que escriba su usuario y contraseña en este equipo.</T>
        <Field label="Usuario del administrador" required autoCapitalize="none" autoComplete="off" value={admin.username} onChangeText={(v) => setAdmin((a) => ({ ...a, username: v }))} />
        <Field label="Contraseña del administrador" required secureTextEntry autoComplete="off" value={admin.password} onChangeText={(v) => setAdmin((a) => ({ ...a, password: v }))} onSubmitEditing={() => closeApproval(true)} error={adminError} />
      </Sheet>
    </Ctx.Provider>
  );
}

/** Los avisos van en el <body>, encima de cualquier ventana abierta (los modales también son portales). */
function toastLayer(node: ReactNode) {
  return typeof document === "undefined" ? node : createPortal(<View style={{ zIndex: 100000 }}>{node}</View>, document.body);
}

const styles = StyleSheet.create({
  // Arriba, como los avisos de iOS: abajo tapaban los botones principales (Continuar, Cobrar) y las pestañas.
  toasts: { position: "absolute", top: space.md, right: space.lg, left: space.lg, alignItems: "center", gap: space.sm, zIndex: 1000, ...webOnly({ top: "max(12px, env(safe-area-inset-top))" } as object) },
  toast: { width: "100%", maxWidth: 440, shadowColor: "#000", shadowOpacity: 0.55, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, backgroundColor: c.raised, borderRadius: radius.md },
  actions: { flexDirection: "row", gap: space.sm, flexWrap: "wrap" },
  action: { flexGrow: 1, flexBasis: 160 },
});
