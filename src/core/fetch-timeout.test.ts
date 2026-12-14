import { describe, expect, it } from "vitest";
import { withTimeout } from "./fetch-timeout";

describe("withTimeout", () => {
  it("adds a signal and keeps the other options", async () => {
    let seen: RequestInit | undefined;
    const f = withTimeout((async (_url: unknown, init?: RequestInit) => {
      seen = init;
      return new Response("ok");
    }) as typeof fetch);
    await f("https://example.test", { method: "POST" });
    expect(seen?.method).toBe("POST");
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps a signal the caller gave", async () => {
    const own = new AbortController().signal;
    let seen: AbortSignal | null | undefined;
    const f = withTimeout((async (_url: unknown, init?: RequestInit) => {
      seen = init?.signal;
      return new Response("ok");
    }) as typeof fetch);
    await f("https://example.test", { signal: own });
    expect(seen).toBe(own);
  });

  it("aborts a request that hangs", async () => {
    const hang = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof fetch;
    await expect(withTimeout(hang, 5)("https://example.test")).rejects.toThrow();
  });
});
