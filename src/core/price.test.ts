import { describe, expect, it } from "vitest";
import { chfPerHour, paidChf, parsePrice, spending } from "./price";

describe("parsePrice", () => {
  it("reads Swiss ways of writing a price", () => {
    expect(parsePrice("59.90")).toBe(59.9);
    expect(parsePrice("59,90")).toBe(59.9);
    expect(parsePrice("CHF 59.–")).toBe(59);
    expect(parsePrice("Fr. 1'200")).toBe(1200);
    expect(parsePrice("  ")).toBeNull();
    expect(parsePrice("gratis")).toBeUndefined();
    expect(parsePrice("-5")).toBeUndefined();
    expect(parsePrice("1.999")).toBeUndefined();
  });
});

const g = (priceChf: number | null, acquiredVia: "bought" | "gift" | "subscription" | "free" | null, totalMinutes: number, hidden = false) => ({
  priceChf,
  acquiredVia,
  totalMinutes,
  hidden,
});

describe("price per hour", () => {
  it("divides the price by the hours played; gifts and subscriptions cost nothing", () => {
    expect(chfPerHour(g(60, "bought", 600))).toBe(6);
    expect(chfPerHour(g(60, null, 120))).toBe(30);
    expect(chfPerHour(g(60, "gift", 600))).toBe(0);
    expect(paidChf(g(70, "subscription", 0))).toBe(0);
    expect(chfPerHour(g(60, "bought", 0))).toBeNull();
    expect(chfPerHour(g(null, "bought", 600))).toBeNull();
  });

  it("adds up what was paid and ranks the cheapest hours", () => {
    const cheap = g(20, "bought", 1200);
    const dear = g(70, "bought", 300);
    const s = spending([cheap, dear, g(50, "gift", 600), g(null, "bought", 999), g(10, "bought", 60, true)]);
    expect(s.totalChf).toBe(90);
    expect(s.pricedGames).toBe(3);
    expect(s.perHour).toBeCloseTo(90 / 35);
    expect(s.bestValue.map((v) => [v.game, v.perHour])).toEqual([
      [cheap, 1],
      [dear, 14],
    ]);
  });
});
