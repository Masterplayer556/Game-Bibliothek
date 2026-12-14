// After the platform adapters: adds cover, genres and release year from a metadata provider
// and joins games that turn out to be the same (same provider id).
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeTitle } from "../../src/core/normalize-title";
import type { DeviceKind, PlatformId } from "../../src/core/types";
import { fetchAll, recomputeDailyTotals } from "../../src/data/persist";
import { ADAPTER_CATALOG } from "../../src/core/adapter-catalog";
import { mergeUserData, USER_DATA_COLUMNS } from "../../src/core/user-data";
import type { UserDataRow } from "../../src/core/library/rows";
import type { Logger } from "../types";
import { searchTitle } from "../../src/core/igdb/match";
import { PartialLookupError, type GameMetadata, type LookupRequest, type MetadataProvider } from "./types";

/** Lookups per run (IGDB: one request each, 4 per second, so about a minute). */
export const MAX_LOOKUPS_PER_RUN = 200;
/** A title without a match is asked again after this many days. */
export const RETRY_MISSES_AFTER_DAYS = 30;
/** How long a game takes is asked again after this many days (players keep answering). */
export const RECHECK_TIME_TO_BEAT_AFTER_DAYS = 30;
/** Games whose time is looked up per run (IGDB: 500 per request). */
export const MAX_TIME_TO_BEAT_PER_RUN = 500;

const PLATFORM_DEVICE: Partial<Record<PlatformId, DeviceKind>> = { steam: "pc", psn: "ps5", nintendo: "switch2" };

interface GameRow {
  id: string;
  title: string;
  igdb_id: number | null;
  igdb_locked: boolean;
  cover_url: string | null;
}

interface EntryRow {
  id: string;
  game_id: string | null;
  platform: PlatformId;
  device_kind: DeviceKind | null;
  game_link_locked: boolean;
  source: string;
}

export interface EnrichSummary {
  looked: number;
  fromCache: number;
  matched: number;
  merged: number;
  /** Games that got a time to beat in this run. */
  timeToBeat: number;
}

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export function cacheKey(title: string): string {
  return normalizeTitle(searchTitle(title));
}

export async function enrichMetadata(options: {
  db: SupabaseClient;
  userId: string;
  provider: MetadataProvider;
  env: Readonly<Record<string, string | undefined>>;
  fetch: typeof fetch;
  now: Date;
  log: Logger;
}): Promise<EnrichSummary> {
  const { db, userId, provider } = options;
  const summary: EnrichSummary = { looked: 0, fromCache: 0, matched: 0, merged: 0, timeToBeat: 0 };

  const games = await fetchAll<GameRow>((from, to) =>
    db.from("games").select("id, title, igdb_id, igdb_locked, cover_url").eq("user_id", userId).order("id").range(from, to),
  );
  const entries = await fetchAll<EntryRow>((from, to) =>
    db.from("platform_games").select("id, game_id, platform, device_kind, game_link_locked, source").eq("user_id", userId).order("id").range(from, to),
  );
  const kindsByGame = new Map<string, Set<DeviceKind>>();
  for (const e of entries) {
    if (!e.game_id) continue;
    const kind = e.device_kind ?? PLATFORM_DEVICE[e.platform];
    if (!kind) continue;
    const set = kindsByGame.get(e.game_id) ?? new Set<DeviceKind>();
    set.add(kind);
    kindsByGame.set(e.game_id, set);
  }

  // 1. What is still missing, and what does the cache already know?
  const open = games.filter((g) => g.igdb_id == null && !g.igdb_locked);
  const cache = new Map<string, { result: GameMetadata | null; fetchedAt: string }>();
  const cached = await fetchAll<{ query_key: string; result: GameMetadata | null; fetched_at: string }>((from, to) =>
    db.from("metadata_cache").select("query_key, result, fetched_at").eq("user_id", userId).eq("provider", provider.id).order("query_key").range(from, to),
  );
  for (const c of cached) cache.set(c.query_key, { result: c.result, fetchedAt: c.fetched_at });

  const retryBefore = options.now.getTime() - RETRY_MISSES_AFTER_DAYS * 86_400_000;
  const requests: LookupRequest[] = [];
  const results = new Map<string, GameMetadata | null>();
  for (const g of open) {
    const key = cacheKey(g.title);
    if (!key || results.has(key) || requests.some((r) => r.key === key)) continue;
    const hit = cache.get(key);
    if (hit && (hit.result || new Date(hit.fetchedAt).getTime() > retryBefore)) {
      results.set(key, hit.result);
      summary.fromCache++;
      continue;
    }
    if (requests.length < MAX_LOOKUPS_PER_RUN) {
      requests.push({ key, title: g.title, deviceKinds: [...(kindsByGame.get(g.id) ?? [])] });
    }
  }

  // 2. Ask the provider and remember every answer, also misses
  let stopped: Error | null = null;
  if (requests.length > 0) {
    let found: Map<string, GameMetadata | null>;
    try {
      found = await provider.findMany(options.env, options.fetch, requests);
    } catch (error) {
      // Stopped part-way: keep (and cache) what came, report the error after applying it
      if (!(error instanceof PartialLookupError)) throw error;
      found = error.partial;
      stopped = error;
    }
    summary.looked = found.size;
    // Only answers are remembered – a request that was never asked is no miss
    const rows = requests.filter((r) => found.has(r.key)).map((r) => ({
      user_id: userId,
      provider: provider.id,
      query_key: r.key,
      result: found.get(r.key) ?? null,
      fetched_at: options.now.toISOString(),
    }));
    const { error } = await db.from("metadata_cache").upsert(rows, { onConflict: "user_id,provider,query_key" });
    fail(error);
    for (const [key, value] of found) results.set(key, value);
  }

  // 3. Apply to the games (never to games corrected by hand)
  for (const g of open) {
    const meta = results.get(cacheKey(g.title));
    if (!meta) continue;
    const { error } = await db
      .from("games")
      .update({
        igdb_id: meta.providerGameId,
        cover_url: meta.coverUrl ?? g.cover_url,
        genres: meta.genres,
        release_year: meta.releaseYear,
      })
      .eq("id", g.id)
      .eq("igdb_locked", false);
    fail(error);
    g.igdb_id = meta.providerGameId;
    summary.matched++;
  }

  // 4. Same IGDB id = same game: join them
  summary.merged = await mergeByProviderId(db, userId, games, entries);

  // 5. How long the games take. Optional: when it fails, covers and genres still count.
  if (provider.timeToBeat) {
    try {
      summary.timeToBeat = await refreshTimeToBeat(options);
    } catch {
      options.log.warn(`${provider.id}: time to beat failed, asked again with the next sync`);
    }
  }
  options.log.info(
    `${provider.id}: ${summary.looked} looked up, ${summary.fromCache} from cache, ${summary.matched} matched, ${summary.merged} merged, ${summary.timeToBeat} times to beat`,
  );
  // The lookup stopped part-way: what came is saved and applied; the run still reports the problem
  if (stopped) throw stopped;
  return summary;
}

/**
 * Looks up how long the games with a provider id take: those never asked and those asked
 * longer than RECHECK_TIME_TO_BEAT_AFTER_DAYS ago. A game the provider knows nothing about
 * keeps what it had and is asked again later. Returns how many games got a time.
 */
async function refreshTimeToBeat(options: {
  db: SupabaseClient;
  userId: string;
  provider: MetadataProvider;
  env: Readonly<Record<string, string | undefined>>;
  fetch: typeof fetch;
  now: Date;
}): Promise<number> {
  const { db, userId, provider } = options;
  const rows = await fetchAll<{ id: string; igdb_id: number | null; time_to_beat_checked_at: string | null }>((from, to) =>
    db.from("games").select("id, igdb_id, time_to_beat_checked_at").eq("user_id", userId).order("id").range(from, to),
  );
  const recheckBefore = options.now.getTime() - RECHECK_TIME_TO_BEAT_AFTER_DAYS * 86_400_000;
  const due = rows
    .filter((r) => r.igdb_id != null && (!r.time_to_beat_checked_at || new Date(r.time_to_beat_checked_at).getTime() < recheckBefore))
    // never asked first, then the longest ago
    .sort((a, b) => (a.time_to_beat_checked_at ?? "").localeCompare(b.time_to_beat_checked_at ?? ""))
    .slice(0, MAX_TIME_TO_BEAT_PER_RUN);
  if (due.length === 0 || !provider.timeToBeat) return 0;
  const times = await provider.timeToBeat(options.env, options.fetch, due.map((r) => Number(r.igdb_id)));
  const checkedAt = options.now.toISOString();
  let found = 0;
  const unknown: string[] = [];
  for (const r of due) {
    const time = times.get(Number(r.igdb_id));
    if (!time) {
      unknown.push(r.id);
      continue;
    }
    const { error } = await db
      .from("games")
      .update({ time_to_beat: time, time_to_beat_checked_at: checkedAt })
      .eq("id", r.id)
      .eq("user_id", userId);
    fail(error);
    found++;
  }
  for (let i = 0; i < unknown.length; i += 100) {
    const { error } = await db
      .from("games")
      .update({ time_to_beat_checked_at: checkedAt })
      .in("id", unknown.slice(i, i + 100))
      .eq("user_id", userId);
    fail(error);
  }
  return found;
}

async function mergeByProviderId(
  db: SupabaseClient,
  userId: string,
  games: readonly GameRow[],
  entries: readonly EntryRow[],
): Promise<number> {
  const byId = new Map<number, GameRow[]>();
  for (const g of games) {
    if (g.igdb_id == null) continue;
    const list = byId.get(g.igdb_id) ?? [];
    list.push(g);
    byId.set(g.igdb_id, list);
  }
  const entryCount = (gameId: string) => entries.filter((e) => e.game_id === gameId).length;
  // A game holding entries linked by hand (split off or merged by the user) never takes in other games.
  const handLinked = (gameId: string) => entries.some((e) => e.game_id === gameId && e.game_link_locked);
  let merged = 0;
  const touched = new Set<string>();
  for (const group of byId.values()) {
    if (group.length < 2) continue;
    const [target, ...others] = [...group].sort(
      (a, b) =>
        Number(handLinked(a.id)) - Number(handLinked(b.id)) ||
        Number(b.igdb_locked) - Number(a.igdb_locked) ||
        entryCount(b.id) - entryCount(a.id) ||
        a.id.localeCompare(b.id),
    );
    if (handLinked(target!.id)) continue; // every game here was linked by hand
    for (const other of others) {
      const movable = entries.filter((e) => e.game_id === other.id && !e.game_link_locked);
      for (const e of movable) {
        const { error } = await db.from("platform_games").update({ game_id: target!.id }).eq("id", e.id).eq("user_id", userId);
        fail(error);
        (e as { game_id: string | null }).game_id = target!.id;
      }
      if (entries.some((e) => e.game_id === other.id)) continue; // entries split off by hand stay
      // Keep my own entries: move them over, or fill the target's gaps (same rule as «Hierher holen»).
      const [mine, theirs] = await Promise.all([
        db.from("game_user_data").select(USER_DATA_COLUMNS).eq("game_id", target!.id).maybeSingle(),
        db.from("game_user_data").select(USER_DATA_COLUMNS).eq("game_id", other.id).maybeSingle(),
      ]);
      fail(mine.error);
      fail(theirs.error);
      if (theirs.data && !mine.data) {
        const moved = await db.from("game_user_data").update({ game_id: target!.id }).eq("game_id", other.id);
        fail(moved.error);
      } else if (theirs.data && mine.data) {
        const filled = await db
          .from("game_user_data")
          .update(mergeUserData(mine.data as UserDataRow, theirs.data as UserDataRow))
          .eq("game_id", target!.id);
        fail(filled.error);
      }
      // The diary entries go along (deleting the game would delete them).
      const journal = await db.from("game_journal").update({ game_id: target!.id }).eq("game_id", other.id).eq("user_id", userId);
      fail(journal.error);
      touched.add(target!.id);
      const removed = await db.from("games").delete().eq("id", other.id).eq("user_id", userId);
      fail(removed.error);
      merged++;
    }
  }
  // Totals of entries without their own total (Nintendo import and console) are derived per game
  // (rule 5: an import day counts only if the console has no row that day). After a merge the game has
  // other entries, so the stored totals are recomputed – otherwise the time showed up twice.
  const derived = ADAPTER_CATALOG.filter((a) => !a.capabilities.totalPlaytime).map((a) => a.id as string);
  const recompute = entries
    .filter((e) => e.game_id && touched.has(e.game_id) && derived.includes(e.source))
    .map((e) => e.id);
  if (recompute.length > 0) await recomputeDailyTotals(db, userId, recompute);
  return merged;
}

export async function setMetadataStatus(
  db: SupabaseClient,
  userId: string,
  provider: MetadataProvider,
  patch: { status: "ok" | "error" | "not_connected"; configured: boolean; error?: string | null; details?: Record<string, unknown>; success?: boolean },
  now: Date,
): Promise<void> {
  const row: Record<string, unknown> = {
    user_id: userId,
    adapter_id: provider.id,
    platform: provider.id,
    status: patch.status,
    configured: patch.configured,
    last_error: patch.error ?? null,
    last_sync_at: now.toISOString(),
  };
  if (patch.success) row.last_success_at = now.toISOString();
  if (patch.details) row.details = patch.details;
  const { error } = await db.from("platform_connections").upsert(row, { onConflict: "user_id,adapter_id" });
  fail(error);
}
