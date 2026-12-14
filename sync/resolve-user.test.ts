import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { resolveUserId } from "./store";

type FakeUser = { id: string; email?: string; is_anonymous?: boolean };
// Without the allow-list function (migration 0010 not run): the project's user list decides
const noList = async () => ({ data: null, error: { message: "function not found" } });
const db = (users: FakeUser[], rpc: () => Promise<unknown> = noList) =>
  ({ rpc, auth: { admin: { listUsers: async () => ({ data: { users }, error: null }) } } }) as unknown as Pick<SupabaseClient, "auth" | "rpc">;

describe("resolveUserId", () => {
  it("takes the only real user and ignores anonymous guests of another app", async () => {
    const users = [{ id: "guest-1", is_anonymous: true }, { id: "me", email: "me@example.com" }, { id: "guest-2", is_anonymous: true }];
    await expect(resolveUserId(db(users), {})).resolves.toBe("me");
  });

  it("asks for ALLOWED_EMAIL when there are several real users, and uses it", async () => {
    const users = [{ id: "a", email: "a@example.com" }, { id: "b", email: "B@example.com" }];
    await expect(resolveUserId(db(users), {})).rejects.toThrow(/ALLOWED_EMAIL/);
    await expect(resolveUserId(db(users), { ALLOWED_EMAIL: " b@example.com " })).resolves.toBe("b");
  });

  it("reads past the first page of users", async () => {
    const guests = Array.from({ length: 1000 }, (_, i) => ({ id: `guest-${i}`, is_anonymous: true }));
    const paged = {
      rpc: noList,
      auth: { admin: { listUsers: async ({ page }: { page: number }) => ({ data: { users: page === 1 ? guests : [{ id: "me" }] }, error: null }) } },
    } as unknown as Pick<SupabaseClient, "auth" | "rpc">;
    await expect(resolveUserId(paged, {})).resolves.toBe("me");
  });

  it("fails without a real user", async () => {
    await expect(resolveUserId(db([{ id: "guest", is_anonymous: true }]), {})).rejects.toThrow(/no user/);
  });

  it("takes the account on the allow list, however many others registered in the shared project", async () => {
    const users = [{ id: "me", email: "me@example.com" }, { id: "stranger", email: "x@example.com" }];
    const listed = async () => ({ data: ["me"], error: null });
    await expect(resolveUserId(db(users, listed), {})).resolves.toBe("me");
  });

  it("fails clearly when the allow list is empty", async () => {
    await expect(resolveUserId(db([{ id: "me" }], async () => ({ data: [], error: null })), {})).rejects.toThrow(/allow list/);
  });
});
