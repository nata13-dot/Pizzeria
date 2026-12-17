/** Published next to each APK release; see scripts/release-android.mjs. */
export type UpdateManifest = {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  sha256: string;
  size: number | null;
  /** Installed versions below this one must update (no "Más tarde"). */
  minVersionCode: number;
  notes: string[];
  publishedAt: string | null;
};

export const UPDATE_MANIFEST_URL = process.env.EXPO_PUBLIC_UPDATE_MANIFEST_URL
  ?? "https://github.com/nata13-dot/Pizzeria/releases/latest/download/version.json";

export const POSTPONE_MS = 12 * 60 * 60 * 1000;
export const AUTO_CHECK_MS = 60 * 60 * 1000;
const SNOOZE_KEY = "pizzeria-update-snooze";

const positiveInt = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0;

function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try { return new URL(value).protocol === "https:" ? value : null; } catch { return null; }
}

/** Accepts only a complete, well-formed manifest; anything else counts as "no update info". */
export function parseManifest(raw: unknown): UpdateManifest | null {
  let data = raw;
  if (typeof raw === "string") { try { data = JSON.parse(raw); } catch { return null; } }
  if (!data || typeof data !== "object") return null;
  const value = data as Record<string, unknown>;
  const apkUrl = httpsUrl(value.apkUrl);
  if (!positiveInt(value.versionCode) || !apkUrl || typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(value.sha256)) return null;
  const versionCode = value.versionCode as number;
  return {
    versionCode,
    versionName: typeof value.versionName === "string" && value.versionName.trim() ? value.versionName.trim().slice(0, 40) : String(versionCode),
    apkUrl,
    sha256: value.sha256.toLowerCase(),
    size: positiveInt(value.size) ? value.size as number : null,
    minVersionCode: positiveInt(value.minVersionCode) ? value.minVersionCode as number : 1,
    notes: Array.isArray(value.notes) ? value.notes.filter((note): note is string => typeof note === "string" && !!note.trim()).map((note) => note.trim().slice(0, 200)).slice(0, 8) : [],
    publishedAt: typeof value.publishedAt === "string" ? value.publishedAt : null,
  };
}

export const isNewer = (manifest: UpdateManifest, installed: number) => manifest.versionCode > installed;
export const isRequired = (manifest: UpdateManifest, installed: number) => isNewer(manifest, installed) && installed < manifest.minVersionCode;
export const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toLocaleString("es-MX", { maximumFractionDigits: 1 })} MB`;

function storage(): Storage | null { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } }

/** "Más tarde" hides that one version for a while; a newer release shows up right away. */
export function postpone(versionCode: number, now = Date.now()): void {
  try { storage()?.setItem(SNOOZE_KEY, JSON.stringify({ versionCode, until: now + POSTPONE_MS })); } catch { /* Only lasts this session. */ }
}

export function isPostponed(versionCode: number, now = Date.now()): boolean {
  try {
    const saved = JSON.parse(storage()?.getItem(SNOOZE_KEY) ?? "null") as { versionCode?: number; until?: number } | null;
    return !!saved && saved.versionCode === versionCode && typeof saved.until === "number" && saved.until > now;
  } catch { return false; }
}

export function clearPostpone(): void { try { storage()?.removeItem(SNOOZE_KEY); } catch { /* nothing to clear */ } }
