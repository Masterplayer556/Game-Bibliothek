import { describe, expect, it } from "vitest";
import { BACKUP_KEYS, deviceClass, isFreshInstall, restorable, snapshotOf, withDevice } from "./device-backup";
import { LIBRARY_VIEW_KEY } from "./library-view";
import { AUTH_STORAGE_KEY } from "./supabase";
import { THEME_STORAGE_KEY } from "./theme";

const store = (values: Record<string, string>) => (key: string) => values[key] ?? null;

describe("device backup", () => {
  it("tells the kind of device", () => {
    expect(deviceClass("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", "iPhone", 5)).toBe("iphone");
    expect(deviceClass("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 5)).toBe("ipad");
    expect(deviceClass("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "MacIntel", 0)).toBe("mac");
    expect(deviceClass("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", "Win32", 0)).toBe("windows");
    expect(deviceClass("Mozilla/5.0 (Linux; Android 14; Pixel 8)", "Linux armv8l", 5)).toBe("android");
  });

  it("keeps only known, valid choices", () => {
    expect(BACKUP_KEYS).toEqual([THEME_STORAGE_KEY, LIBRARY_VIEW_KEY]);
    expect(snapshotOf(store({ [THEME_STORAGE_KEY]: "dark", [LIBRARY_VIEW_KEY]: "grid", other: "x" }))).toEqual({ [THEME_STORAGE_KEY]: "dark" });
  });

  it("brings back only valid choices this device has not set", () => {
    const backup = { [THEME_STORAGE_KEY]: "dark", [LIBRARY_VIEW_KEY]: "list", other: "x" };
    expect(restorable(backup, () => false)).toEqual({ [THEME_STORAGE_KEY]: "dark", [LIBRARY_VIEW_KEY]: "list" });
    expect(restorable(backup, (key) => key === THEME_STORAGE_KEY)).toEqual({ [LIBRARY_VIEW_KEY]: "list" });
    expect(restorable({ [THEME_STORAGE_KEY]: "neon" }, () => false)).toEqual({});
    expect(restorable(null, () => false)).toEqual({});
  });

  it("is a fresh install only without a choice and without a stored login", () => {
    expect(isFreshInstall(store({}))).toBe(true);
    expect(isFreshInstall(store({ [AUTH_STORAGE_KEY]: "{}" }))).toBe(false);
    expect(isFreshInstall(store({ [LIBRARY_VIEW_KEY]: "shelf" }))).toBe(false);
  });

  it("replaces only this device's entry", () => {
    const stored = { windows: { [THEME_STORAGE_KEY]: "light" }, iphone: { [THEME_STORAGE_KEY]: "dark" } };
    expect(withDevice(stored, "iphone", {})).toEqual({ windows: { [THEME_STORAGE_KEY]: "light" }, iphone: {} });
    expect(withDevice(null, "mac", { [LIBRARY_VIEW_KEY]: "list" })).toEqual({ mac: { [LIBRARY_VIEW_KEY]: "list" } });
  });
});
