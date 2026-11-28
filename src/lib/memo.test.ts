import { describe, expect, it, vi } from "vitest";
import { memoPerObject } from "./memo";

describe("memoPerObject", () => {
  it("computes again only for a new object or other arguments", () => {
    const fn = vi.fn((o: { n: number }, k: number) => o.n * k);
    const memo = memoPerObject(fn);
    const a = { n: 2 };
    expect(memo(a, 3)).toBe(6);
    expect(memo(a, 3)).toBe(6);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(memo(a, 4)).toBe(8);
    expect(memo({ n: 2 }, 4)).toBe(8);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("keeps the same result object, so React sees no change", () => {
    const memo = memoPerObject((o: object) => ({ of: o }));
    const a = {};
    expect(memo(a)).toBe(memo(a));
  });
});
