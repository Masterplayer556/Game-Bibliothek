// PS4 and PS5 versions of one game. Sony lists each version as its own entry (often with its
// own trophy list), also one that was only downloaded or opened for a moment by mistake.
import type { PlatformId } from "../types";
import type { RawData } from "./rows";

export type GameVersion = "ps4" | "ps5";

/** The version from a PlayStation product id: «CUSA…» = PS4, «PPSA…» = PS5; otherwise null. */
export function gameVersion(platform: PlatformId, externalId: string): GameVersion | null {
  if (platform !== "psn") return null;
  if (externalId.startsWith("CUSA")) return "ps4";
  if (externalId.startsWith("PPSA")) return "ps5";
  return null;
}

export const VERSION_LABEL: Record<GameVersion, string> = { ps4: "PS4", ps5: "PS5" };

/**
 * A PlayStation version without playtime and without a trophy, while another PlayStation
 * version of the same game was played, is left out: no entry, no trophy list, no device.
 * It comes back by itself once it is played. Done on the whole data, like the trophy lists.
 */
export function dropUnplayedVersions(raw: RawData): RawData {
  const unplayed = (e: RawData["platformGames"][number]) =>
    e.total_playtime_minutes <= 0 && (e.achievements_unlocked ?? 0) === 0;
  const psnByGame = new Map<string, RawData["platformGames"]>();
  for (const e of raw.platformGames) {
    if (e.platform !== "psn" || !e.game_id) continue;
    psnByGame.set(e.game_id, [...(psnByGame.get(e.game_id) ?? []), e]);
  }
  const drop = new Set<string>();
  for (const entries of psnByGame.values()) {
    if (entries.length < 2 || !entries.some((e) => !unplayed(e))) continue;
    for (const e of entries) if (unplayed(e)) drop.add(e.id);
  }
  if (drop.size === 0) return raw;
  const keep = <T extends { platform_game_id: string }>(rows: T[]) => rows.filter((r) => !drop.has(r.platform_game_id));
  return {
    ...raw,
    platformGames: raw.platformGames.filter((e) => !drop.has(e.id)),
    achievements: keep(raw.achievements),
    snapshots: keep(raw.snapshots),
    daily: keep(raw.daily),
  };
}
