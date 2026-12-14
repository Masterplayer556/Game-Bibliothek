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
  it("saves only the status: «Durchgespielt» needs no day (older games)", () => {
    expect(statusChange("completed")).toEqual({ status: "completed" });
    expect(statusChange("postgame")).toEqual({ status: "postgame" });
    expect(statusChange(null)).toEqual({ status: null });
  });
});
