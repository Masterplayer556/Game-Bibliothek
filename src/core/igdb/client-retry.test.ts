import { afterEach, describe, expect, it, vi } from "vitest";
import { IgdbPartialError, searchMany, type IgdbSession } from "./client";

const game = (id: number) => ({ id, name: `Game ${id}`, cover: { image_id: "x" }, genres: [], platforms: [], first_release_date: 0 });
function session(statuses: number[]): IgdbSession & { calls: number } {
  const s = {
    clientId: "c",
    accessToken: "t",
    calls: 0,
    fetch: (async () => {
      const status = statuses[Math.min(s.calls, statuses.length - 1)]!;
      s.calls++;
      return new Response(status === 200 ? JSON.stringify([game(s.calls)]) : "{}", { status });
    }) as typeof fetch,
  };
  return s;
}

afterEach(() => vi.useRealTimers());

describe("IGDB requests", () => {
  it("waits and repeats after 429, then answers", async () => {
    vi.useFakeTimers();
    const s = session([429, 200]);
    const done = searchMany(s, [{ key: "a", title: "A" }], 10, 0);
    await vi.runAllTimersAsync();
    expect((await done).get("a")).toHaveLength(1);
    expect(s.calls).toBe(2);
  });

  it("keeps the searches that came when a later one keeps failing", async () => {
    vi.useFakeTimers();
    const s = session([200, 200, 500]);
    const done = searchMany(s, ["a", "b", "c"].map((k) => ({ key: k, title: k })), 10, 0).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const error = await done;
    expect(error).toBeInstanceOf(IgdbPartialError);
    expect([...(error as IgdbPartialError).partial.keys()]).toEqual(["a", "b"]);
  });
});
