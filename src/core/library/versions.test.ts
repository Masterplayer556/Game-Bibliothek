import { describe, expect, it } from "vitest";
import type { AchievementRow, PlatformGameRow, RawData } from "./rows";
import { buildLibrary } from "./model";
import { dropUnplayedVersions, gameVersion } from "./versions";

const entry = (id: string, externalId: string, minutes: number, unlocked: number, platform: PlatformGameRow["platform"] = "psn"): PlatformGameRow => ({
  id, game_id: "g", platform, source: platform, external_id: externalId, title: "Hollow Knight", cover_url: null, device_kind: "ps5",
  owned: true, first_played_at: null, last_played_at: null, total_playtime_minutes: minutes, achievements_unlocked: unlocked, achievements_total: 35,
});
const trophy = (entryId: string, n: number, unlocked: boolean): AchievementRow => ({
  platform_game_id: entryId, external_id: `NPWR_${entryId}:${n}`, name: `T${n}`, description: null, icon_url: null,
  unlocked_at: unlocked ? "2026-05-01T10:00:00Z" : null, rarity_percent: 10, tier: "bronze",
});
const raw = (platformGames: PlatformGameRow[], achievements: AchievementRow[] = []): RawData => ({
  games: [{ id: "g", title: "Hollow Knight", cover_url: null, genres: [], release_year: null, igdb_id: null, time_to_beat: null }],
  platformGames, devices: [], daily: [], snapshots: [], achievements, userData: [], connections: [], settings: {},
});

describe("gameVersion", () => {
  it("reads PS4 and PS5 from the PlayStation product id", () => {
    expect(gameVersion("psn", "CUSA13285_00")).toBe("ps4");
    expect(gameVersion("psn", "PPSA34971_00")).toBe("ps5");
    expect(gameVersion("psn", "NPUB30001_00")).toBeNull();
    expect(gameVersion("steam", "CUSA1")).toBeNull();
  });
});

describe("dropUnplayedVersions", () => {
  // The real case: Hollow Knight played on PS4 (35/35), the PS5 version only downloaded.
  const ps4 = entry("ps4", "CUSA13285_00", 9115, 35);
  const ps5 = entry("ps5", "PPSA34971_00", 0, 0);
  const steam = entry("pc", "367520", 16, 0, "steam");

  it("leaves out a PlayStation version never played when another one was", () => {
    const input = raw([steam, ps4, ps5], [trophy("ps4", 1, true), trophy("ps5", 1, false)]);
    const out = dropUnplayedVersions(input);
    expect(out.platformGames.map((e) => e.id)).toEqual(["pc", "ps4"]);
    expect(out.achievements.map((a) => a.platform_game_id)).toEqual(["ps4"]);
    const game = buildLibrary(out).games[0]!;
    expect(game.entries.map((e) => [e.platform, e.version])).toEqual([["steam", null], ["psn", "ps4"]]);
  });

  it("keeps both versions when both were played, or when none was", () => {
    const played = raw([ps4, entry("ps5", "PPSA34971_00", 30, 0)]);
    expect(dropUnplayedVersions(played)).toBe(played);
    const neither = raw([entry("ps4", "CUSA1_00", 0, 0), entry("ps5", "PPSA1_00", 0, 0)]);
    expect(dropUnplayedVersions(neither)).toBe(neither);
  });

  it("counts a trophy as played, also without playtime", () => {
    const input = raw([ps4, entry("ps5", "PPSA34971_00", 0, 1)]);
    expect(dropUnplayedVersions(input)).toBe(input);
  });

  it("never drops the only entry of a platform", () => {
    const input = raw([steam, ps5]);
    expect(dropUnplayedVersions(input)).toBe(input);
  });
});
