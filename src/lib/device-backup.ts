// Device backup: the choices that live in this browser only (light/dark, shelf/list) are also
// kept in the database (app_settings.device_prefs, one entry per kind of device).
//
// Why: iOS deletes a home-screen app's storage when it is removed. After adding it again and
// logging in, the app brings them back. Every device keeps its own choices day to day (the phone
// can be dark while the computer is light); they are brought back only once, on a freshly set up
// device, only from the same kind of device (iPhone from iPhone), and only where nothing is set.
import type { SupabaseClient } from "@supabase/supabase-js";
import { LIBRARY_VIEW_EVENT, LIBRARY_VIEW_KEY } from "./library-view";
import { AUTH_STORAGE_KEY } from "./supabase";
import { saveThemeChoice, THEME_CHANGE_EVENT, THEME_STORAGE_KEY } from "./theme";

/** What is kept, and which values are valid. */
const KEPT: Record<string, readonly string[]> = {
  [THEME_STORAGE_KEY]: ["light", "dark"],
  [LIBRARY_VIEW_KEY]: ["shelf", "list"],
};
export const BACKUP_KEYS = Object.keys(KEPT);

/** "restore" = freshly set up, backup not read yet · "done" = this device has its own state */
const STATE_KEY = "gb-device-backup";
/** The last state sent (user, device, values): nothing is sent while it is unchanged. */
const SENT_KEY = "gb-device-backup-sent";

export type DeviceClass = "iphone" | "ipad" | "android" | "mac" | "windows" | "linux" | "other";

/** The kind of device (an iPad says it is a Mac, but it has a touch screen). */
export function deviceClass(ua: string, platform = "", touchPoints = 0): DeviceClass {
  if (/iPhone|iPod/.test(ua)) return "iphone";
  if (/iPad/.test(ua) || (/Mac/.test(platform || ua) && touchPoints > 1)) return "ipad";
  if (/Android/.test(ua)) return "android";
  if (/Windows/.test(ua)) return "windows";
  if (/Mac/.test(platform || ua)) return "mac";
  if (/Linux|CrOS/.test(ua)) return "linux";
  return "other";
}

const thisDevice = (): DeviceClass => deviceClass(navigator.userAgent, navigator.platform, navigator.maxTouchPoints ?? 0);

/** The kept choices as they are now (a missing one is the default). */
export function snapshotOf(get: (key: string) => string | null): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of BACKUP_KEYS) {
    const value = get(key);
    if (value !== null && KEPT[key]?.includes(value)) out[key] = value;
  }
  return out;
}

/** What to bring back: valid choices this device has not set. */
export function restorable(backup: unknown, has: (key: string) => boolean): Record<string, string> {
  if (!isObject(backup)) return {};
  const out: Record<string, string> = {};
  for (const key of BACKUP_KEYS) {
    const value = backup[key];
    if (typeof value === "string" && KEPT[key]?.includes(value) && !has(key)) out[key] = value;
  }
  return out;
}

/** Freshly set up: no choice of its own and no stored login. */
export function isFreshInstall(get: (key: string) => string | null): boolean {
  return get(AUTH_STORAGE_KEY) === null && BACKUP_KEYS.every((key) => get(key) === null);
}

/** The stored entries of all devices with this one replaced. */
export function withDevice(stored: unknown, device: DeviceClass, values: Record<string, string>): Record<string, unknown> {
  return { ...(isObject(stored) ? stored : {}), [device]: values };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const ls = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // no storage: nothing to keep either
    }
  },
};

/** Call at the start, before anything is chosen: is this a freshly set up device? */
export function initDeviceBackup(): void {
  if (ls.get(STATE_KEY)) return;
  ls.set(STATE_KEY, isFreshInstall(ls.get) ? "restore" : "done");
}

let ctx: { db: SupabaseClient; userId: string } | null = null;

async function restoreIfFresh(): Promise<void> {
  if (!ctx || ls.get(STATE_KEY) !== "restore") return;
  const { data, error } = await ctx.db.from("app_settings").select("device_prefs").eq("user_id", ctx.userId).maybeSingle();
  if (error) throw new Error(error.message);
  const stored: unknown = data?.device_prefs;
  const put = restorable(isObject(stored) ? stored[thisDevice()] : null, (key) => ls.get(key) !== null);
  ls.set(STATE_KEY, "done");
  if (put[LIBRARY_VIEW_KEY]) {
    ls.set(LIBRARY_VIEW_KEY, put[LIBRARY_VIEW_KEY]);
    window.dispatchEvent(new Event(LIBRARY_VIEW_EVENT));
  }
  const theme = put[THEME_STORAGE_KEY];
  if (theme === "light" || theme === "dark") saveThemeChoice(theme);
}

let sending: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function send(): Promise<void> {
  // Only after the backup was read: a fresh device would otherwise overwrite it with defaults.
  if (!ctx || ls.get(STATE_KEY) !== "done") return Promise.resolve();
  const { db, userId } = ctx;
  sending ??= (async () => {
    const device = thisDevice();
    const values = snapshotOf(ls.get);
    const sent = `${userId}|${device}|${JSON.stringify(values)}`;
    if (ls.get(SENT_KEY) === sent) return;
    const { data, error } = await db.from("app_settings").select("device_prefs").eq("user_id", userId).maybeSingle();
    if (error) throw new Error(error.message);
    const { error: saveError } = await db
      .from("app_settings")
      .upsert({ user_id: userId, device_prefs: withDevice(data?.device_prefs, device, values) }, { onConflict: "user_id" });
    if (saveError) throw new Error(saveError.message);
    ls.set(SENT_KEY, sent);
  })()
    .catch((e: unknown) => console.warn("Device backup: could not save", e))
    .finally(() => {
      sending = null;
    });
  return sending;
}

/** After a choice changed: save it shortly. */
export function backupSoon(delay = 1500): void {
  clearTimeout(timer);
  timer = setTimeout(() => void send(), delay);
}

let listening = false;

/** Once logged in: bring the choices back on a fresh device, then keep every change. */
export function startDeviceBackup(db: SupabaseClient, userId: string): void {
  ctx = { db, userId };
  if (!listening) {
    listening = true;
    window.addEventListener(THEME_CHANGE_EVENT, () => backupSoon());
    // Leaving the app: save at once (iOS often ends it in the background without warning).
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void send();
    });
  }
  void restoreIfFresh()
    .catch((e: unknown) => console.warn("Device backup: could not read", e))
    .finally(() => backupSoon(0));
}
