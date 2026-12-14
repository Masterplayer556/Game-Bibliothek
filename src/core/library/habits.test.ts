import { describe, expect, it } from "vitest";
import type { GameDay } from "./model";
import { onThisDay, streaks, weekdayOf, weekdayProfile } from "./habits";

const day = (date: string, minutes: number, gameId = "g1"): GameDay =>
  ({ date, minutes, gameId, estimated: false, platform: "steam", deviceKind: "pc", platformGameId: `p-${gameId}` }) as GameDay;

describe("onThisDay", () => {
  it("lists the same day of earlier years, the most recent first", () => {
    const days = [day("2024-12-14", 30), day("2024-12-14", 90, "g2"), day("2022-12-14", 20), day("2025-12-13", 50), day("2026-12-14", 10)];
    const out = onThisDay(days, "2026-12-14");
    expect(out.map((d) => [d.date, d.yearsAgo, d.minutes])).toEqual([
      ["2024-12-14", 2, 120],
      ["2022-12-14", 4, 20],
    ]);
    expect(out[0]!.games.map((g) => g.gameId)).toEqual(["g2", "g1"]);
  });

  it("shows a leap day only on a leap day", () => {
    const days = [day("2024-02-29", 30)];
    expect(onThisDay(days, "2027-02-28")).toEqual([]);
    expect(onThisDay(days, "2028-02-29")).toHaveLength(1);
  });
});

describe("weekdayProfile", () => {
  it("adds up minutes per weekday, Monday first", () => {
    expect(weekdayOf("2026-12-14")).toBe(0); // Monday
    const profile = weekdayProfile(
      [day("2026-12-14", 60), day("2026-12-14", 30, "g2"), day("2026-12-07", 30), day("2026-12-13", 45), day("2026-11-01", 999)],
      { from: "2026-12-01", to: "2026-12-14" },
    );
    expect(profile[0]).toEqual({ weekday: 0, minutes: 120, playedDays: 2, averageMinutes: 60 });
    expect(profile[6]).toEqual({ weekday: 6, minutes: 45, playedDays: 1, averageMinutes: 45 });
    expect(profile[2]!.minutes).toBe(0);
  });
});

describe("streaks", () => {
  it("counts the days in a row up to today and keeps yesterday's streak alive", () => {
    const days = [day("2026-12-01", 10), day("2026-12-02", 10), day("2026-12-03", 10), day("2026-12-10", 5), day("2026-12-12", 5), day("2026-12-13", 5)];
    expect(streaks(days, "2026-12-14")).toEqual({ current: 2, currentSince: "2026-12-12", longest: 3, longestEnd: "2026-12-03" });
    expect(streaks([...days, day("2026-12-14", 1)], "2026-12-14")).toMatchObject({ current: 3, longest: 3, longestEnd: "2026-12-14" });
    expect(streaks(days, "2026-12-15").current).toBe(0);
    expect(streaks([], "2026-12-15")).toEqual({ current: 0, currentSince: null, longest: 0, longestEnd: null });
  });
});
