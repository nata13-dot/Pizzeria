import { useState } from "react";
import { Pressable, View } from "react-native";
import { errorMessage, get, post, put } from "../api/client";
import type { HomeModule } from "../api/types";
import { dateTime } from "../lib/dates";
import { useRouter } from "../session/router";
import { useSession } from "../session/Session";
import { Badge, Button, c, RowButton, Card, Choice, Empty, ErrorState, Field, Loading, Notice, Picker, Row, Screen, Section, Sheet, space, Stack, T, Toggle, useFeedback, useFieldErrors, usePaged, useResource } from "../ui";
import type { ScreenProps } from "./modules";
import { catalogStyles } from "./catalog/Catalog";

type User = { id: number; name: string; username: string; active: boolean; must_change_password: boolean; last_login_at: string | null; role: { id: number; name: string; slug: string } };
type Role = { id: number; slug: string; name: string; description: string | null; home_module: HomeModule; is_system: boolean; users_count: number; permissions: string[]; notification_events: string[] };
type RolesData = { roles: Role[]; permissions: { slug: string; module: string; name: string }[]; notification_events: { event: string; label: string }[] };

const homeOptions: { value: HomeModule; label: string }[] = [
  { value: "pos", label: "Vender" }, { value: "orders", label: "Pedidos" }, { value: "kitchen", label: "Cocina" }, { value: "delivery", label: "Reparto" },
  { value: "cash", label: "Caja" }, { value: "inventory", label: "Inventario" }, { value: "dashboard", label: "Inicio" },
];

export function UsersScreen({ route }: ScreenProps) {
  const { go } = useRouter();
  const tab = (route.query.tab as "users" | "roles") || "users";
  const roles = useResource<RolesData>((s) => get("/roles", undefined, s), []);
  return (
    <Screen title="Usuarios" subtitle="Quién entra al sistema y qué puede hacer">
      <Choice value={tab} onChange={(t) => go(`usuarios?tab=${t}`, { replace: true })} options={[{ value: "users", label: "Personas" }, { value: "roles", label: "Puestos y permisos" }]} />
      {roles.error ? <ErrorState where="los puestos" message={roles.error} onRetry={roles.reload} /> : null}
      {tab === "users" ? <UsersTab roles={roles.data?.roles ?? []} /> : roles.data ? <RolesTab data={roles.data} onChanged={roles.reload} /> : <Loading />}
    </Screen>
  );
}

function TempPassword({ password, message, onClose }: { password: string; message: string; onClose: () => void }) {
  return (
    <Sheet visible title="Contraseña temporal" onClose={onClose} footer={<Button label="Ya la anoté" onPress={onClose} />}>
      <T>{message}</T>
      <Card tone="info"><T center style={{ fontSize: 34, lineHeight: 42, fontWeight: "900", letterSpacing: 2 }} selectable>{password}</T></Card>
      <T v="caption">No se volverá a mostrar. Si se pierde, genera otra con "Dar contraseña temporal".</T>
    </Sheet>
  );
}

function UsersTab({ roles }: { roles: Role[] }) {
  const { profile } = useSession();
  const { toast, confirm } = useFeedback();
  const list = usePaged<User>("/users", {}, 50);
  const [edit, setEdit] = useState<User | "new" | null>(null);
  const [form, setForm] = useState({ name: "", username: "", role_id: null as number | null, active: true });
  const [temp, setTemp] = useState<{ password: string; message: string } | null>(null);
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const open = (u: User | "new") => { setEdit(u); f.clear(); setForm(u === "new" ? { name: "", username: "", role_id: roles.find((r) => r.slug === "cajero")?.id ?? null, active: true } : { name: u.name, username: u.username, role_id: u.role.id, active: u.active }); };
  const save = async () => {
    setBusy(true);
    try {
      if (edit === "new") {
        const r = await post<{ temporary_password: string; message: string }>("/users", { name: form.name.trim(), username: form.username.trim(), role_id: form.role_id });
        setTemp({ password: r.temporary_password, message: r.message });
      } else if (edit) {
        await put(`/users/${edit.id}`, { name: form.name.trim(), role_id: form.role_id, active: form.active });
        toast("success", "Usuario guardado");
      }
      setEdit(null); void list.reload();
    } catch (e) { if (!f.fromError(e, ["name", "username", "role_id"])) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  const reset = async (u: User) => {
    const r = await confirm({ title: `Dar contraseña temporal a ${u.name}`, body: "Su contraseña actual deja de funcionar y se cierra su sesión en todos sus equipos.", confirmLabel: "Dar contraseña temporal" });
    if (!r.ok) return;
    try { const res = await post<{ temporary_password: string; message: string }>(`/users/${u.id}/reset-password`); setEdit(null); setTemp({ password: res.temporary_password, message: res.message }); }
    catch (e) { toast("danger", "No se pudo generar la contraseña", errorMessage(e)); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Usuario nuevo" onPress={() => open("new")} disabled={!roles.length} /></Row>
      {list.error ? <ErrorState where="los usuarios" message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.items.length ? <Loading /> : null}
      {list.items.map((u) => (
        <RowButton key={u.id} onPress={() => open(u)} style={[catalogStyles.row, !u.active && { opacity: 0.5 }]}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <T v="strong">{u.name}{u.id === profile?.user.id ? " (tú)" : ""}</T>
            <T v="caption">@{u.username} · {u.last_login_at ? `entró ${dateTime(u.last_login_at)}` : "nunca ha entrado"}</T>
          </View>
          <Row gap={4}>{!u.active ? <Badge tone="danger" label="Desactivado" /> : null}{u.must_change_password && u.active ? <Badge tone="warning" label="Contraseña temporal" /> : null}<Badge label={u.role.name} /></Row>
        </RowButton>
      ))}
      {edit ? (
        <Sheet visible title={edit === "new" ? "Usuario nuevo" : edit.name} onClose={() => setEdit(null)}
          footer={<Row wrap gap={space.sm}>
            {edit !== "new" ? <Button variant="secondary" label="Dar contraseña temporal" onPress={() => reset(edit)} /> : null}
            <Button label={edit === "new" ? "Crear usuario" : "Guardar"} onPress={save} loading={busy} style={{ flex: 1 }} />
          </Row>}>
          <Field ref={f.register("name")} label="Nombre" required value={form.name} maxLength={120} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
          {edit === "new" ? <Field ref={f.register("username")} label="Usuario para entrar" required hint="Sin espacios. Ej. ana o ana.lopez" autoCapitalize="none" value={form.username} maxLength={50} onChangeText={(username) => setForm({ ...form, username })} error={f.errors.username} /> : <T v="caption">Usuario: @{edit.username}</T>}
          <Picker label="Puesto" required value={form.role_id} items={roles.map((r) => ({ value: r.id, label: r.name, hint: r.description ?? undefined }))} onChange={(role_id) => setForm({ ...form, role_id })} error={f.errors.role_id} />
          {edit !== "new" ? <Toggle label="Puede entrar al sistema" hint="Al desactivarlo se cierra su sesión y deja de recibir avisos." value={form.active} onChange={(active) => setForm({ ...form, active })} /> : <T v="caption">Al crearlo verás una contraseña temporal para entregársela.</T>}
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
      {temp ? <TempPassword password={temp.password} message={temp.message} onClose={() => setTemp(null)} /> : null}
    </Stack>
  );
}

function RolesTab({ data, onChanged }: { data: RolesData; onChanged: () => void }) {
  const { toast } = useFeedback();
  const [edit, setEdit] = useState<Role | "new" | null>(null);
  const [form, setForm] = useState({ name: "", description: "", home_module: "pos" as HomeModule, permissions: [] as string[], events: [] as string[] });
  const f = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const modules = [...new Set(data.permissions.map((p) => p.module))];
  const open = (r: Role | "new") => { setEdit(r); f.clear(); setForm(r === "new" ? { name: "", description: "", home_module: "pos", permissions: ["pos.sell"], events: [] } : { name: r.name, description: r.description ?? "", home_module: r.home_module, permissions: r.permissions, events: r.notification_events }); };
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const save = async () => {
    setBusy(true);
    try {
      const body = { name: form.name.trim(), description: form.description || null, home_module: form.home_module, permissions: form.permissions, notification_events: form.events };
      if (edit === "new") await post("/roles", body); else if (edit) await put(`/roles/${edit.id}`, body);
      setEdit(null); toast("success", "Puesto guardado", "Los cambios aplican la próxima vez que cada persona abra la app."); onChanged();
    } catch (e) { if (!f.fromError(e)) f.setErrors({ general: errorMessage(e) }); } finally { setBusy(false); }
  };
  return (
    <Stack>
      <Row><View style={{ flex: 1 }} /><Button label="Puesto nuevo" onPress={() => open("new")} /></Row>
      {data.roles.map((r) => (
        <RowButton key={r.id} onPress={() => open(r)} style={catalogStyles.row}>
          <View style={{ flex: 1, minWidth: 180 }}><T v="strong">{r.name}</T><T v="caption">{r.description ?? `${r.permissions.length} permisos`}</T></View>
          <Badge label={`${r.users_count} personas`} />
        </RowButton>
      ))}
      {!data.roles.length ? <Empty title="Sin puestos" /> : null}
      {edit ? (
        <Sheet visible wide title={edit === "new" ? "Puesto nuevo" : `Puesto ${edit.name}`} onClose={() => setEdit(null)} footer={<Button label="Guardar puesto" onPress={save} loading={busy} />}>
          <Row wrap gap={space.md}>
            <Field label="Nombre" required value={form.name} maxLength={80} onChangeText={(name) => setForm({ ...form, name })} error={f.errors.name} />
            <Field label="Descripción" value={form.description} maxLength={255} onChangeText={(description) => setForm({ ...form, description })} />
          </Row>
          <Choice label="Pantalla al entrar" value={form.home_module} onChange={(home_module) => setForm({ ...form, home_module })} options={homeOptions} />
          <Section title="¿Qué puede hacer?">
            {modules.map((m) => (
              <Card key={m}><Stack gap={space.xs}>
                <T v="label" color={c.textMuted}>{m.toUpperCase()}</T>
                {data.permissions.filter((p) => p.module === m).map((p) => <Toggle key={p.slug} label={p.name} value={form.permissions.includes(p.slug)} onChange={() => setForm({ ...form, permissions: toggle(form.permissions, p.slug) })} />)}
              </Stack></Card>
            ))}
            {f.errors.permissions ? <Notice tone="danger" title="Permisos">{f.errors.permissions}</Notice> : null}
          </Section>
          <Section title="Avisos que recibe" subtitle="Notificaciones en el celular o la computadora.">
            {data.notification_events.map((e) => <Toggle key={e.event} label={e.label} value={form.events.includes(e.event)} onChange={() => setForm({ ...form, events: toggle(form.events, e.event) })} />)}
          </Section>
          {f.errors.general ? <Notice tone="danger" title="No se pudo guardar el puesto">{f.errors.general}</Notice> : null}
        </Sheet>
      ) : null}
    </Stack>
  );
}
