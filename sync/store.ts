// SyncStore backed by Supabase (secret key: bypasses row level security).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AdapterInfo } from "../src/core/adapter-catalog";
import { decryptSecret, encryptSecret } from "../src/core/crypto";
import { DB_SCHEMA, type SyncBatch } from "../src/core/types";
import { fetchAll, persistBatch, type PersistSummary } from "../src/data/persist";
import { AdapterError } from "./types";
import type {
  AdapterRunResult,
  ConnectionPatch,
  CredentialUpdate,
  PreviousGameState,
  RunMode,
  SyncStore,
} from "./types";

/** The workflow stops a sync after 20 minutes; a run still open after this is dead. */
const STALE_RUN_MINUTES = 30;

export function createServiceClient(env: Readonly<Record<string, string | undefined>>): SupabaseClient {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set (see .env.example)");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: DB_SCHEMA },
  }) as unknown as SupabaseClient;
}

const USERS_PER_PAGE = 1000;

/**
 * The single user all data belongs to: the account on the allow list (allowed_user_ids, migration 0010).
 * The Supabase project is shared with other apps, so anyone may register there – counting the project's
 * users broke the sync as soon as a stranger signed up. ALLOWED_EMAIL still picks one if the list has
 * several accounts. Without the function (migration not run yet) the user list is used as before;
 * anonymous accounts do not count there.
 */
export async function resolveUserId(
  db: Pick<SupabaseClient, "auth" | "rpc">,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const listed = await db.rpc("allowed_user_ids");
  if (!listed.error && Array.isArray(listed.data)) {
    const ids = (listed.data as unknown[]).map((r) => (typeof r === "string" ? r : String(Object.values(r as object)[0])));
    if (ids.length === 1) return ids[0]!;
    if (ids.length === 0) throw new Error("No account is on the allow list. Add yours (see docs/SECURITY.md).");
    // Several accounts on the list: ALLOWED_EMAIL decides (below, among those)
    return pickByEmail(await realUsers(db), env, new Set(ids));
  }
  return pickByEmail(await realUsers(db), env);
}

async function realUsers(db: Pick<SupabaseClient, "auth">) {
  // Guests pile up over time: read every page, not only the first.
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: USERS_PER_PAGE });
    if (error) throw new Error(`Could not list users: ${error.message}`);
    users.push(...data.users.filter((u) => !u.is_anonymous));
    if (data.users.length < USERS_PER_PAGE) break;
  }
  return users;
}

function pickByEmail(
  all: { id: string; email?: string }[],
  env: Readonly<Record<string, string | undefined>>,
  only?: Set<string>,
): string {
  const users = only ? all.filter((u) => only.has(u.id)) : all;
  const wanted = env.ALLOWED_EMAIL?.trim().toLowerCase();
  if (wanted) {
    const user = users.find((u) => u.email?.toLowerCase() === wanted);
    if (!user) throw new Error("No user with the e-mail from ALLOWED_EMAIL exists in this project");
    return user.id;
  }
  if (users.length === 1) return users[0]!.id;
  if (users.length === 0) throw new Error("The project has no user yet. Create your user first.");
  throw new Error("The project has several users. Set ALLOWED_EMAIL to choose one.");
}

/**
 * Marks a run started from the app as failed when the sync could not even begin (no user found):
 * the app would otherwise show «wartet auf GitHub» until the run counts as stale.
 */
export async function failRunEarly(db: SupabaseClient, runId: string): Promise<void> {
  const { error } = await db
    .from("sync_runs")
    .update({ status: "error", results: [], finished_at: new Date().toISOString() })
    .eq("id", runId)
    .in("status", ["queued", "running"]);
  if (error) throw new Error(`Could not mark sync run as failed: ${error.message}`);
}

export class SupabaseSyncStore implements SyncStore {
  constructor(
    private readonly db: SupabaseClient,
    private readonly userId: string,
    private readonly encryptionKey: string | undefined,
  ) {}

  private key(): string {
    if (!this.encryptionKey) throw new Error("CREDENTIALS_ENCRYPTION_KEY is not set");
    return this.encryptionKey;
  }

  async isEnabled(adapterId: string): Promise<boolean> {
    const { data, error } = await this.db
      .from("platform_connections")
      .select("enabled")
      .eq("user_id", this.userId)
      .eq("adapter_id", adapterId)
      .maybeSingle();
    if (error) throw new Error(`Could not read connection: ${error.message}`);
    return data?.enabled ?? true;
  }

  async getCredentials(adapterId: string): Promise<Record<string, string>> {
    const { data, error } = await this.db
      .from("platform_credentials")
      .select("kind, ciphertext")
      .eq("user_id", this.userId)
      .eq("adapter_id", adapterId);
    if (error) throw new Error(`Could not read credentials: ${error.message}`);
    const out: Record<string, string> = {};
    for (const row of data ?? []) {
      try {
        out[row.kind] = await decryptSecret(row.ciphertext, this.key());
      } catch {
        // Almost always a changed CREDENTIALS_ENCRYPTION_KEY: the stored login is lost for good
        // with this key, so it counts as an expired login (the app then offers to reconnect).
        throw new AdapterError(
          "auth_expired",
          "Gespeicherte Anmeldung nicht lesbar: CREDENTIALS_ENCRYPTION_KEY wurde geändert. Den alten Schlüssel wieder eintragen oder neu verbinden.",
        );
      }
    }
    return out;
  }

  async saveCredentials(adapterId: string, updates: readonly CredentialUpdate[]): Promise<void> {
    for (const update of updates) {
      if (update.value === null) {
        const { error } = await this.db
          .from("platform_credentials")
          .delete()
          .eq("user_id", this.userId)
          .eq("adapter_id", adapterId)
          .eq("kind", update.kind);
        if (error) throw new Error(`Could not delete credential: ${error.message}`);
        continue;
      }
      // Never overwrite a stored login with nothing (an empty value would count as «not configured»)
      if (typeof update.value !== "string" || update.value === "") continue;
      const { error } = await this.db.from("platform_credentials").upsert(
        {
          user_id: this.userId,
          adapter_id: adapterId,
          kind: update.kind,
          ciphertext: await encryptSecret(update.value, this.key()),
        },
        { onConflict: "user_id,adapter_id,kind" },
      );
      if (error) throw new Error(`Could not save credential: ${error.message}`);
    }
  }

  async getPreviousGames(adapter: AdapterInfo): Promise<Map<string, PreviousGameState>> {
    const rows = await fetchAll<{
      external_id: string;
      total_playtime_minutes: number;
      last_played_at: string | null;
      achievements_total: number | null;
    }>((from, to) =>
      this.db
        .from("platform_games")
        .select("external_id, total_playtime_minutes, last_played_at, achievements_total")
        .eq("user_id", this.userId)
        .eq("platform", adapter.platform)
        .eq("source", adapter.id)
        .order("id")
        .range(from, to),
    );
    return new Map(
      rows.map((r) => [
        r.external_id,
        {
          totalPlaytimeMinutes: r.total_playtime_minutes,
          lastPlayedAt: r.last_played_at,
          achievementsTotal: r.achievements_total,
        },
      ]),
    );
  }

  async getConnectionDetails(adapterId: string): Promise<Record<string, unknown>> {
    const { data, error } = await this.db
      .from("platform_connections")
      .select("details")
      .eq("user_id", this.userId)
      .eq("adapter_id", adapterId)
      .maybeSingle();
    if (error) throw new Error(`Could not read connection: ${error.message}`);
    const details: unknown = data?.details;
    return details !== null && typeof details === "object" && !Array.isArray(details) ? (details as Record<string, unknown>) : {};
  }

  saveBatch(batch: SyncBatch, now: Date): Promise<PersistSummary> {
    return persistBatch(this.db, this.userId, batch, now);
  }

  async setConnection(adapter: AdapterInfo, patch: ConnectionPatch): Promise<void> {
    const row: Record<string, unknown> = {
      user_id: this.userId,
      adapter_id: adapter.id,
      platform: adapter.platform,
      status: patch.status,
      configured: patch.configured,
    };
    if (patch.lastSyncAt !== undefined) row.last_sync_at = patch.lastSyncAt;
    if (patch.lastSuccessAt !== undefined) row.last_success_at = patch.lastSuccessAt;
    if (patch.lastError !== undefined) row.last_error = patch.lastError;
    if (patch.dataSince != null) {
      // Keep the earliest day ever seen: the window a source reports moves forward.
      const { data: current } = await this.db
        .from("platform_connections")
        .select("data_since")
        .eq("user_id", this.userId)
        .eq("adapter_id", adapter.id)
        .maybeSingle();
      const known = (current?.data_since as string | null | undefined) ?? null;
      row.data_since = known && known < patch.dataSince ? known : patch.dataSince;
    }
    if (patch.tokenExpiresAt !== undefined) row.token_expires_at = patch.tokenExpiresAt;
    if (patch.details !== undefined) row.details = patch.details;
    const { error } = await this.db
      .from("platform_connections")
      .upsert(row, { onConflict: "user_id,adapter_id" });
    if (error) throw new Error(`Could not save connection status: ${error.message}`);
  }

  /**
   * Housekeeping for the run log: runs that never reported back (cancelled workflow) are
   * closed, runs older than `keepDays` are removed. Returns how many rows were touched.
   */
  async tidyRuns(now: Date, keepDays = 90): Promise<{ closed: number; removed: number }> {
    const staleBefore = new Date(now.getTime() - STALE_RUN_MINUTES * 60_000).toISOString();
    const closed = await this.db
      .from("sync_runs")
      .update({
        status: "error",
        finished_at: now.toISOString(),
        results: [{ adapterId: "github", outcome: "error", message: "Abgebrochen: Der Lauf hat sich nicht zurückgemeldet." }],
      })
      .eq("user_id", this.userId)
      .in("status", ["queued", "running"])
      .lt("created_at", staleBefore)
      .select("id");
    if (closed.error) throw new Error(`Could not close old sync runs: ${closed.error.message}`);
    const removeBefore = new Date(now.getTime() - keepDays * 86_400_000).toISOString();
    const removed = await this.db
      .from("sync_runs")
      .delete()
      .eq("user_id", this.userId)
      .lt("created_at", removeBefore)
      .select("id");
    if (removed.error) throw new Error(`Could not remove old sync runs: ${removed.error.message}`);
    return { closed: (closed.data ?? []).length, removed: (removed.data ?? []).length };
  }

  /** Marks a run as started. Reuses the row created by the trigger-sync function if given. */
  async startRun(input: {
    runId?: string;
    mode: RunMode;
    adapterId?: string;
    trigger: "schedule" | "manual" | "local";
  }): Promise<string> {
    const startedAt = new Date().toISOString();
    if (input.runId) {
      const { data, error } = await this.db
        .from("sync_runs")
        .update({ status: "running", started_at: startedAt })
        .eq("id", input.runId)
        .eq("user_id", this.userId)
        .select("id");
      if (error) throw new Error(`Could not update sync run: ${error.message}`);
      if (data && data.length > 0) return input.runId;
    }
    const { data, error } = await this.db
      .from("sync_runs")
      .insert({
        user_id: this.userId,
        mode: input.mode,
        adapter_id: input.adapterId ?? null,
        trigger: input.trigger,
        status: "running",
        started_at: startedAt,
      })
      .select("id")
      .single();
    if (error) throw new Error(`Could not create sync run: ${error.message}`);
    return data.id;
  }

  async finishRun(
    runId: string,
    status: "success" | "partial" | "error",
    results: readonly AdapterRunResult[],
  ): Promise<void> {
    const { error } = await this.db
      .from("sync_runs")
      .update({ status, results, finished_at: new Date().toISOString() })
      .eq("id", runId)
      .eq("user_id", this.userId);
    if (error) throw new Error(`Could not finish sync run: ${error.message}`);
  }
}
