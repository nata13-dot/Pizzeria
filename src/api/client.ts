/**
 * Cliente de la API v2. Toda falla se convierte en ApiError con un mensaje en
 * español apto para mostrarse; nunca se muestra el texto técnico del servidor.
 */
const configured = (process.env.EXPO_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
export const API_URL = configured || "/api/v2";

export class ApiError extends Error {
  status: number;
  code: string;
  errors: Record<string, string[]>;
  details: Record<string, unknown>;
  constructor(status: number, code: string, message: string, errors: Record<string, string[]> = {}, details: Record<string, unknown> = {}) {
    super(message);
    this.status = status; this.code = code; this.errors = errors; this.details = details;
  }
  /** Primer mensaje por campo ("items.0.flavors" → "Elige un sabor…"). */
  field(name: string): string | undefined { return this.errors[name]?.[0]; }
}

const GENERIC: Record<number, string> = {
  0: "No hay conexión con el servidor. Revisa el internet o el wifi e intenta de nuevo.",
  401: "Tu sesión terminó. Vuelve a iniciar sesión.",
  403: "No tienes permiso para hacer esto. Pide ayuda a un administrador.",
  404: "No encontramos lo que buscas. Puede que alguien lo haya borrado; actualiza la pantalla.",
  413: "El archivo es demasiado grande.",
  429: "Hiciste demasiados intentos. Espera un minuto e intenta de nuevo.",
  500: "Algo falló en el servidor. Intenta de nuevo; si se repite, avisa al administrador.",
  502: "El servidor no respondió bien. Intenta de nuevo en unos segundos.",
  503: "El sistema está ocupado. Intenta de nuevo en unos segundos.",
};
const genericFor = (status: number) => GENERIC[status] ?? (status >= 500 ? GENERIC[500] : "No se pudo completar. Revisa los datos e intenta de nuevo.");

type Handlers = { token: () => string | null; onUnauthorized: (code: string) => void; onPasswordRequired: () => void };
let handlers: Handlers = { token: () => null, onUnauthorized: () => {}, onPasswordRequired: () => {} };
export function configureApi(next: Handlers): void { handlers = next; }

export type RequestOptions = { method?: string; body?: unknown; query?: Record<string, string | number | boolean | null | undefined>; idempotencyKey?: string; signal?: AbortSignal; timeoutMs?: number; auth?: boolean };

export function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  const qs = params.toString();
  return `${API_URL}${path.startsWith("/") ? path : `/${path}`}${qs ? `?${qs}` : ""}`;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const isForm = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (options.body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  const token = options.auth === false ? null : handlers.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);
  options.signal?.addEventListener("abort", () => controller.abort());
  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch {
    if (options.signal?.aborted) throw new ApiError(0, "aborted", "Se canceló la consulta.");
    throw new ApiError(0, "network", GENERIC[0]);
  } finally {
    clearTimeout(timeout);
  }

  let payload: unknown = null;
  const text = await response.text().catch(() => "");
  if (text) { try { payload = JSON.parse(text); } catch { payload = null; } }

  if (response.ok) return payload as T;

  const body = (payload && typeof payload === "object" ? payload : {}) as { message?: unknown; code?: unknown; errors?: unknown; details?: unknown };
  const code = typeof body.code === "string" ? body.code : `http_${response.status}`;
  // Los mensajes de la API v2 ya están escritos para el usuario; si la respuesta no es
  // de la API (proxy, HTML de error), se usa un texto genérico.
  const message = typeof body.message === "string" && typeof body.code === "string" ? body.message : genericFor(response.status);
  const errors = body.errors && typeof body.errors === "object" ? (body.errors as Record<string, string[]>) : {};
  const details = body.details && typeof body.details === "object" ? (body.details as Record<string, unknown>) : {};
  const error = new ApiError(response.status, code, message, errors, details);

  if (response.status === 401 && token && code !== "invalid_credentials") handlers.onUnauthorized(code);
  if (response.status === 403 && code === "password_change_required") handlers.onPasswordRequired();
  throw error;
}

/** Error con un mensaje ya escrito para la persona (impresora, permisos del equipo…). */
export class UserError extends Error {}

/** Mensaje apto para el usuario a partir de cualquier error. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof UserError) return error.message;
  return GENERIC[500];
}

export const get = <T>(path: string, query?: RequestOptions["query"], signal?: AbortSignal) => api<T>(path, { query, signal });
export const post = <T>(path: string, body?: unknown, extra: Omit<RequestOptions, "body" | "method"> = {}) => api<T>(path, { ...extra, method: "POST", body: body ?? {} });
export const put = <T>(path: string, body?: unknown) => api<T>(path, { method: "PUT", body: body ?? {} });
export const del = <T>(path: string) => api<T>(path, { method: "DELETE" });
