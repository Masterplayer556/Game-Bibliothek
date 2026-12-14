import { describe, expect, it } from "vitest";
import { applyDelta, DELTA_MARGIN_MS, deltaSince } from "./delta";

const row = (id: number, updated_at: string, value = "a") => ({ id, updated_at, value });

describe("deltaSince", () => {
  it("starts an hour before the newest change", () => {
    const since = deltaSince([row(1, "2026-12-14T10:00:00Z"), row(2, "2026-12-14T12:00:00.000+00:00")]);
    expect(since).toBe(new Date(Date.parse("2026-12-14T12:00:00Z") - DELTA_MARGIN_MS).toISOString());
  });

  it("asks for a full read without ids or times (old cached copy) or without rows", () => {
    expect(deltaSince([{ platform_game_id: "x" }])).toBeNull();
    expect(deltaSince([])).toBeNull();
    expect(deltaSince(undefined)).toBeNull();
  });
});

describe("applyDelta", () => {
  const before = [row(1, "t1"), row(2, "t1"), row(3, "t1")];

  it("replaces changed rows, adds new ones and drops removed ones, in id order", () => {
    const after = applyDelta(before, [row(2, "t2", "b"), row(4, "t2", "new")], [1, 2, 4]);
    expect(after?.map((r) => [r.id, r.value])).toEqual([
      [1, "a"],
      [2, "b"],
      [4, "new"],
    ]);
  });

  it("gives up when an id is unknown (changed before the margin)", () => {
    expect(applyDelta(before, [], [1, 2, 3, 9])).toBeNull();
  });
});
