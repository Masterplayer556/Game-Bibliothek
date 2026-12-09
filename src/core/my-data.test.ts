import { describe, expect, it } from "vitest";
import { formatRating, isFinished, nextRating, statusChange, validRating } from "./my-data";

describe("rating", () => {
  it("accepts whole numbers from 1 to 10 only", () => {
    expect([1, 5, 10].map(validRating)).toEqual([1, 5, 10]);
    expect([0, 11, 2.5, "3", null].map(validRating)).toEqual([null, null, null, null, null]);
  });

  it("is shown out of 10", () => {
    expect(formatRating(8)).toBe("8/10");
  });

  it("sets the tapped star, or removes the rating when it is tapped again", () => {
    expect(nextRating(null, 4)).toBe(4);
    expect(nextRating(2, 4)).toBe(4);
    expect(nextRating(4, 4)).toBeNull();
  });
});

describe("statusChange", () => {
  it("fills in today when a game is marked as finished without a day", () => {
    expect(statusChange("completed", null, "2026-11-27")).toEqual({ status: "completed", completed_on: "2026-11-27" });
  });

  it("keeps a day entered before", () => {
    expect(statusChange("completed", "2026-05-01", "2026-11-27")).toEqual({ status: "completed" });
    expect(statusChange("playing", "2026-05-01", "2026-11-27")).toEqual({ status: "playing" });
    expect(statusChange(null, null, "2026-11-27")).toEqual({ status: null });
  });

  it("counts «Post-Game» as finished: it fills in today too", () => {
    expect(isFinished("postgame")).toBe(true);
    expect(isFinished("playing")).toBe(false);
    expect(statusChange("postgame", null, "2026-12-09")).toEqual({ status: "postgame", completed_on: "2026-12-09" });
    expect(statusChange("postgame", "2026-05-01", "2026-12-09")).toEqual({ status: "postgame" });
  });
});
