import { useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { ApiError, errorMessage, put } from "../api/client";
import type { Profile } from "../api/types";
import { useSession } from "../session/Session";
import { Button, c, Card, Field, Notice, space, Stack, T } from "../ui";

export function LoginScreen() {
  const { login, notice } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ field?: "username" | "password"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  const userRef = useRef<TextInput>(null);

  const submit = async () => {
    if (!username.trim()) { setError({ field: "username", text: "Escribe tu usuario." }); userRef.current?.focus(); return; }
    if (!password) { setError({ field: "password", text: "Escribe tu contraseña." }); passwordRef.current?.focus(); return; }
    setBusy(true); setError(null);
    try { await login(username, password); }
    catch (e) {
      const text = errorMessage(e);
      setError({ field: e instanceof ApiError && e.code === "invalid_credentials" ? "password" : undefined, text });
      if (e instanceof ApiError && e.code === "invalid_credentials") { setPassword(""); passwordRef.current?.focus(); }
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.center} keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <Stack gap={space.lg}>
            <View style={styles.brand}>
              <Image source={require("../../assets/brand-mark.png")} style={styles.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
              <T v="title" center>El Espinazo del Diablo</T>
              <T center color={c.textMuted}>Entra con el usuario que te dio el administrador.</T>
            </View>
            {notice ? <Notice tone="warning" title="Vuelve a entrar">{notice}</Notice> : null}
            <Field ref={userRef} label="Usuario" required autoCapitalize="none" autoCorrect={false} autoComplete="username" value={username}
              onChangeText={(v) => { setUsername(v); setError(null); }} onSubmitEditing={() => passwordRef.current?.focus()} returnKeyType="next" error={error?.field === "username" ? error.text : undefined} />
            <Field ref={passwordRef} label="Contraseña" required secureTextEntry autoComplete="current-password" value={password}
              onChangeText={(v) => { setPassword(v); setError(null); }} onSubmitEditing={submit} returnKeyType="go" error={error?.field === "password" ? error.text : undefined} />
            {error && !error.field ? <Notice tone="danger" title="No se pudo entrar">{error.text}</Notice> : null}
            <Button label="Entrar" size="lg" onPress={submit} loading={busy} full />
            <T v="caption" center>¿Olvidaste tu contraseña? Pide a un administrador que te dé una temporal.</T>
          </Stack>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function ChangePasswordForm({ forced, onDone }: { forced?: boolean; onDone?: () => void }) {
  const { setProfile } = useSession();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async () => {
    const local: Record<string, string> = {};
    if (!form.current) local.current_password = forced ? "Escribe la contraseña temporal que te dieron." : "Escribe tu contraseña actual.";
    if (form.next.length < 8 || !/[a-zA-Z]/.test(form.next) || !/\d/.test(form.next)) local.password = "Usa al menos 8 caracteres, con letras y números.";
    else if (form.next !== form.confirm) local.password_confirmation = "Las dos contraseñas nuevas no son iguales.";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const result = await put<Profile & { message: string }>("/me/password", { current_password: form.current, password: form.next, password_confirmation: form.confirm });
      const { message: _m, ...profile } = result;
      setProfile(profile); setDone(true); setForm({ current: "", next: "", confirm: "" });
      onDone?.();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.errors).length) setErrors(Object.fromEntries(Object.entries(e.errors).map(([k, v]) => [k, v[0]])));
      else setErrors({ general: errorMessage(e) });
    } finally { setBusy(false); }
  };

  return (
    <Stack>
      {done && !forced ? <Notice tone="success" title="Contraseña cambiada">Se cerró tu sesión en los demás equipos.</Notice> : null}
      <Field label={forced ? "Contraseña temporal" : "Contraseña actual"} required secureTextEntry autoComplete="current-password" value={form.current} onChangeText={(v) => setForm({ ...form, current: v })} error={errors.current_password} />
      <Field label="Contraseña nueva" required secureTextEntry autoComplete="new-password" hint="Al menos 8 caracteres, con letras y números." value={form.next} onChangeText={(v) => setForm({ ...form, next: v })} error={errors.password} />
      <Field label="Repite la contraseña nueva" required secureTextEntry autoComplete="new-password" value={form.confirm} onChangeText={(v) => setForm({ ...form, confirm: v })} onSubmitEditing={submit} error={errors.password_confirmation} />
      {errors.general ? <Notice tone="danger" title="No se pudo cambiar la contraseña">{errors.general}</Notice> : null}
      <Button label="Guardar contraseña nueva" onPress={submit} loading={busy} />
    </Stack>
  );
}

export function ForcedPasswordScreen() {
  const { profile, logout } = useSession();
  return (
    <ScrollView contentContainerStyle={styles.center} keyboardShouldPersistTaps="handled">
      <Card style={styles.card}>
        <Stack gap={space.lg}>
          <T v="title">Hola, {profile?.user.name}</T>
          <T color={c.textMuted}>Antes de empezar, cambia la contraseña temporal por una que solo tú conozcas.</T>
          <ChangePasswordForm forced />
          <Button label="Salir" variant="ghost" onPress={() => void logout()} />
        </Stack>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: space.lg },
  card: { width: "100%", maxWidth: 440, padding: space.xl },
  brand: { alignItems: "center", gap: space.sm },
  logo: { width: 96, height: 96 },
});
