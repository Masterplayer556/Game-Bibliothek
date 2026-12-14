// Loader and actions against the real schema (in-memory Postgres).
import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestClient, createTestDatabase } from "../../supabase/testing/database";
import { buildLibrary } from "../core/library";
import { persistBatch } from "../data/persist";
import { buildSampleBatches } from "../testing/sample-library";
import {
  addManualGame,
  deleteManualEntry,
  loadRawData,
  loadRawParts,
  mergeGames,
  addJournalEntry,
  deleteJournalEntry,
  mergeUserData,
  saveSettings,
  saveUserData,
  splitEntry,
} from "./library-data";

const USER = "11111111-1111-1111-1111-111111111111";
let pg: PGlite;
let db: SupabaseClient;

const library = async () => buildLibrary(await loadRawData(db));
const find = async (title: string) => (await library()).games.find((g) => g.title === title)!;

beforeAll(async () => {
  pg = await createTestDatabase();
  await pg.query("insert into auth.users (id, email) values ($1, 'owner@example.com')", [USER]);
  db = createTestClient(pg);
  const now = new Date();
  for (const batch of buildSampleBatches(now)) await persistBatch(db, USER, batch, now);
}, 60_000);

describe("loadRawData", () => {
  it("loads the sample library", async () => {
    const raw = await loadRawData(db);
    expect(raw.platformGames).toHaveLength(41);
    expect(raw.achievements.length).toBeGreaterThan(800);
    expect(typeof raw.achievements[0]!.rarity_percent).toBe("number");
    const lib = buildLibrary(raw);
    expect(lib.games.length).toBe(37);
    expect(lib.days.length).toBeGreaterThan(300);
  });

  it("loads only the tables asked for", async () => {
    const queried: string[] = [];
    const spy = { from: (table: string) => (queried.push(table), db.from(table)) } as unknown as SupabaseClient;
    const part = await loadRawParts(spy, ["userData", "settings"]);
    expect(Object.keys(part).sort()).toEqual(["settings", "userData"]);
    expect(queried.sort()).toEqual(["app_settings", "game_user_data"]);
    expect(part.settings).toEqual({});
  });

  it("reads only changed achievements and days when it knows the shown data, and ends up the same", async () => {
    const before = await loadRawData(db);
    // Rows the shown copy already has are older than the margin.
    for (const table of ["achievements", "daily_playtime"]) {
      // (the trigger would set the time to now)
      await pg.query(`alter table game_bibliothek.${table} disable trigger set_updated_at`);
      await pg.query(`update game_bibliothek.${table} set updated_at = now() - interval '3 hours' - id * interval '1 hour'`);
      await pg.query(`alter table game_bibliothek.${table} enable trigger set_updated_at`);
    }
    const known = await loadRawData(db);
    // Meanwhile: one achievement unlocked, one day removed, one day changed.
    const ach = known.achievements[5]!;
    await pg.query("update game_bibliothek.achievements set unlocked_at = '2026-12-14T10:00:00Z' where id = $1", [ach.id]);
    await pg.query("delete from game_bibliothek.daily_playtime where id = $1", [known.daily[0]!.id]);
    await pg.query("update game_bibliothek.daily_playtime set minutes = minutes + 7 where id = $1", [known.daily[1]!.id]);

    const rows: Record<string, number> = {};
    const counting = {
      from: (table: string) => {
        const query = db.from(table);
        return new Proxy(query, {
          get(target, key, receiver) {
            const value = Reflect.get(target, key, receiver);
            if (key !== "select" || typeof value !== "function") return value;
            return (...args: unknown[]) => {
              const builder = (value as (...a: unknown[]) => PromiseLike<{ data: unknown[] | null }>).apply(target, args);
              const then = builder.then.bind(builder);
              (builder as { then: unknown }).then = (ok: (r: { data: unknown[] | null }) => unknown, bad: unknown) =>
                then((r) => {
                  if (String(args[0]).includes("updated_at")) rows[table] = (rows[table] ?? 0) + (r.data?.length ?? 0);
                  return ok(r);
                }, bad as never);
              return builder;
            };
          },
        });
      },
    } as unknown as SupabaseClient;

    const fresh = await loadRawData(counting, known);
    const full = await loadRawData(db);
    expect(fresh.achievements).toEqual(full.achievements);
    expect(fresh.daily).toEqual(full.daily);
    expect(fresh.daily).toHaveLength(known.daily.length - 1);
    // Only the changed rows (and the few of the last hour before) came again, not the whole tables.
    expect(rows.achievements).toBeLessThan(5);
    expect(rows.daily_playtime).toBeLessThan(5);
    expect(before.achievements.length).toBe(full.achievements.length);
  });
});

describe("actions", () => {
  it("saves my own data and settings", async () => {
    const game = await find("Cuphead");
    const current = { status: null, favorite: false, note: null, hide_from_pile: false, hidden: false, rating: null, completed_on: null, price_chf: null, acquired_via: null };
    await saveUserData(db, USER, game.id, current, { status: "completed", note: "Alle Bosse" });
    await saveUserData(db, USER, game.id, { ...current, status: "completed", note: "Alle Bosse" }, { favorite: true });
    const after = await find("Cuphead");
    expect([after.status, after.note, after.favorite]).toEqual(["completed", "Alle Bosse", true]);
    await saveUserData(db, USER, game.id, { ...current, status: "completed", note: "Alle Bosse", favorite: true }, { rating: 4, completed_on: "2026-11-20" });
    const rated = await find("Cuphead");
    expect([rated.rating, rated.completedOn, rated.note]).toEqual([4, "2026-11-20", "Alle Bosse"]);
    await saveUserData(db, USER, game.id, { ...current, status: "completed", note: "Alle Bosse", favorite: true }, { price_chf: 19.9, acquired_via: "bought" });
    const priced = await find("Cuphead");
    expect([priced.priceChf, priced.acquiredVia, priced.status]).toEqual([19.9, "bought", "completed"]);

    await saveSettings(db, USER, { rareLimit: "5" });
    expect((await loadRawData(db)).settings).toEqual({ rareLimit: "5" });
  });

  it("adds a game by hand and links it to an existing game by title", async () => {
    const before = await find("Peggle Deluxe");
    const id = await addManualGame(db, USER, { title: "Peggle Deluxe", deviceKind: "xbox360", minutes: 300, owned: false });
    expect(id).toBe(before.id);
    const after = await find("Peggle Deluxe");
    expect(after.platforms).toEqual(["steam", "manual"]);
    expect(after.totalMinutes).toBe(before.totalMinutes + 300);
    // the starting value is not counted as played on a day
    expect((await library()).days.filter((d) => d.gameId === id && d.platform === "manual")).toHaveLength(0);
  });

  it("adds a new game without playtime", async () => {
    const id = await addManualGame(db, USER, { title: "Rayman 2", deviceKind: "other", minutes: null, owned: true });
    const game = (await library()).byId.get(id)!;
    expect([game.title, game.totalMinutes, game.owned, game.deviceKinds]).toEqual(["Rayman 2", 0, true, ["other"]]);
  });

  it("splits an entry into its own game and merges it back", async () => {
    const minecraft = await find("Minecraft");
    const java = minecraft.entries.find((e) => e.platform === "manual")!;
    const newId = await splitEntry(db, USER, java);
    let lib = await library();
    expect(lib.byId.get(newId)!.title).toBe("Minecraft: Java Edition");
    expect(lib.byId.get(minecraft.id)!.platforms).toEqual(["psn", "nintendo"]);

    await mergeGames(db, minecraft.id, newId);
    lib = await library();
    expect(lib.byId.has(newId)).toBe(false);
    expect(lib.byId.get(minecraft.id)!.platforms).toEqual(["psn", "nintendo", "manual"]);
    const locked = await pg.query("select 1 from game_bibliothek.platform_games where game_id = $1 and not game_link_locked", [minecraft.id]);
    expect(locked.rows).toHaveLength(0);
  });

  it("keeps the rating, status, date and note of the game that is merged in («Hierher holen»)", async () => {
    const minecraft = await find("Minecraft");
    const java = minecraft.entries.find((e) => e.platform === "manual")!;
    const newId = await splitEntry(db, USER, java);
    await pg.query(
      `insert into game_bibliothek.game_user_data (game_id, user_id, status, rating, completed_on, note)
       values ($1, $2, 'completed', 9, '2025-05-03', 'Endlich geschafft')
       on conflict (game_id) do update set status = excluded.status, rating = excluded.rating, completed_on = excluded.completed_on, note = excluded.note`,
      [newId, USER],
    );
    await mergeGames(db, minecraft.id, newId);
    const row = await pg.query<{ status: string; rating: number; completed_on: string; note: string }>(
      "select status, rating, completed_on::text, note from game_bibliothek.game_user_data where game_id = $1",
      [minecraft.id],
    );
    expect(row.rows[0]).toMatchObject({ status: "completed", rating: 9, completed_on: "2025-05-03", note: "Endlich geschafft" });
  });

  it("writes and deletes diary entries, and carries them along when games are merged", async () => {
    const minecraft = await find("Minecraft");
    const java = minecraft.entries.find((e) => e.platform === "manual")!;
    const newId = await splitEntry(db, USER, java);
    await addJournalEntry(db, USER, newId, "2026-12-14", "  Erste Nacht überlebt  ");
    await expect(addJournalEntry(db, USER, newId, "2026-12-14", "   ")).rejects.toThrow(/leer/);
    await mergeGames(db, minecraft.id, newId);
    const journal = (await loadRawParts(db, ["journal"])).journal!;
    expect(journal.map((j) => [j.game_id, j.entry_date, j.body])).toEqual([[minecraft.id, "2026-12-14", "Erste Nacht überlebt"]]);
    await deleteJournalEntry(db, journal[0]!.id);
    expect((await loadRawParts(db, ["journal"])).journal).toEqual([]);
  });

  it("deletes a manual entry and its now empty game, and nothing else", async () => {
    const before = (await library()).games.length;
    const rayman = await find("Rayman 2");
    await deleteManualEntry(db, rayman.entries[0]!.id);
    const lib = await library();
    expect(lib.byId.has(rayman.id)).toBe(false);
    expect(lib.games.length).toBe(before - 1);
    // a game that keeps other entries survives
    const peggle = await find("Peggle Deluxe");
    await deleteManualEntry(db, peggle.entries.find((e) => e.platform === "manual")!.id);
    expect((await find("Peggle Deluxe")).platforms).toEqual(["steam"]);
    // entries from a sync cannot be deleted this way
    await deleteManualEntry(db, peggle.entries.find((e) => e.platform === "steam")!.id);
    expect((await find("Peggle Deluxe")).platforms).toEqual(["steam"]);
    await addManualGame(db, USER, { title: "Peggle Deluxe", deviceKind: "xbox360", minutes: 300, owned: false });
  });
});

describe("mergeUserData", () => {
  const base = { status: null, favorite: false, note: null, hide_from_pile: false, hidden: false, rating: null, completed_on: null, price_chf: null, acquired_via: null };
  it("keeps the target's entries and fills gaps from the other game", () => {
    expect(
      mergeUserData({ ...base, status: "playing", rating: 7 }, { ...base, status: "completed", rating: 9, completed_on: "2025-05-03", favorite: true }),
    ).toEqual({ ...base, status: "playing", rating: 7, completed_on: "2025-05-03", favorite: true });
  });
  it("keeps two different notes", () => {
    expect(mergeUserData({ ...base, note: "A" }, { ...base, note: "B" }).note).toBe("A\n\nB");
    expect(mergeUserData({ ...base, note: "A" }, { ...base, note: " A " }).note).toBe("A");
  });
});

