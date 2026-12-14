// Numbers of one game.
import type { DeviceKind, PlatformId } from "../types";
import type { GameDay, LibraryGame } from "./model";

export interface DeviceTotal {
  platform: PlatformId;
  deviceKind: DeviceKind | null;
  minutes: number;
}

/**
 * Playtime per platform and device. Platforms with per-day data are split by console;
 * the others report one lifetime total for their fixed device.
 */
export function deviceTotals(game: LibraryGame, days: readonly GameDay[]): DeviceTotal[] {
  const out: DeviceTotal[] = [];
  for (const entry of game.entries) {
    const entryDays = days.filter((d) => d.platformGameId === entry.id && d.origin === "daily");
    if (entryDays.length === 0) {
      if (entry.totalMinutes > 0) {
        out.push({ platform: entry.platform, deviceKind: entry.deviceKind, minutes: entry.totalMinutes });
      }
      continue;
    }
    const byKind = new Map<DeviceKind, number>();
    for (const d of entryDays) byKind.set(d.deviceKind, (byKind.get(d.deviceKind) ?? 0) + d.minutes);
    for (const [kind, minutes] of byKind) out.push({ platform: entry.platform, deviceKind: kind, minutes });
    // Time from before the per-day data (the platform's total is higher than the days add up to).
    const rest = entry.totalMinutes - entryDays.reduce((sum, d) => sum + d.minutes, 0);
    if (rest > 0) out.push({ platform: entry.platform, deviceKind: entry.deviceKind, minutes: rest });
  }
  // Same platform and device from two entries (e.g. base game and Switch 2 Edition): merge.
  const merged = new Map<string, DeviceTotal>();
  for (const t of out) {
    const key = `${t.platform}|${t.deviceKind ?? ""}`;
    const existing = merged.get(key);
    if (existing) existing.minutes += t.minutes;
    else merged.set(key, { ...t });
  }
  return [...merged.values()].sort((a, b) => b.minutes - a.minutes);
}

export type TimeToBeatKind = "hastily" | "normally" | "completely";

export interface TimeToBeatSummary {
  /** The values IGDB has, shortest first. */
  steps: { kind: TimeToBeatKind; minutes: number }[];
  /** The usual length: normal, else rushed, else everything. */
  mainMinutes: number;
  /** My playtime on all platforms. */
  mineMinutes: number;
  /** Mine compared with the usual length, 0 to 1 (capped). */
  progress: number;
}

/** Shorter answers are typos or jokes, and 0 minutes would break every comparison. */
export const MIN_TIME_TO_BEAT_MINUTES = 10;

type Times = Pick<NonNullable<LibraryGame["timeToBeat"]>, TimeToBeatKind>;

/**
 * IGDB averages each value over whoever answered it, so a rushed run can come out longer than
 * a normal one. A value that breaks the order rushed ≤ normal ≤ everything is dropped (normal
 * wins; without it, everything wins), never shown.
 */
function plausibleTimes(t: Times): Times {
  // Rows saved before the sync dropped tiny answers can still hold 0 minutes.
  const real = (v: number | null | undefined) => (v != null && v >= MIN_TIME_TO_BEAT_MINUTES ? v : null);
  const hastily = real(t.hastily);
  const normally = real(t.normally);
  const completely = real(t.completely);
  if (normally != null) {
    return {
      hastily: hastily != null && hastily <= normally ? hastily : null,
      normally,
      completely: completely != null && completely >= normally ? completely : null,
    };
  }
  return { hastily: hastily != null && completely != null && hastily > completely ? null : hastily, normally, completely };
}

/** The usual length of a game in minutes (normal, else rushed, else everything); null = unknown. */
export function mainLength(game: Pick<LibraryGame, "timeToBeat">): number | null {
  if (!game.timeToBeat) return null;
  const t = plausibleTimes(game.timeToBeat);
  return t.normally ?? t.hastily ?? t.completely ?? null;
}

/** «Hauptstory ca. 12 Std., du: 8 Std.»: null if IGDB knows no length. */
export function timeToBeatSummary(game: Pick<LibraryGame, "timeToBeat" | "totalMinutes">): TimeToBeatSummary | null {
  const main = mainLength(game);
  if (!game.timeToBeat || main === null) return null;
  const t = plausibleTimes(game.timeToBeat);
  const steps = (["hastily", "normally", "completely"] as const)
    .filter((kind) => t[kind] != null)
    .map((kind) => ({ kind, minutes: t[kind]! }));
  return { steps, mainMinutes: main, mineMinutes: game.totalMinutes, progress: Math.min(1, game.totalMinutes / main) };
}
