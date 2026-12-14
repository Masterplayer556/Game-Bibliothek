import { describe, expect, it } from "vitest";
import type { GameDay } from "./model";
import { onThisDay } from "./habits";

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
