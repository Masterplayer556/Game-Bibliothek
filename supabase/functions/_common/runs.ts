// Is a sync run open for this user? Used to refuse a second run and to refuse new logins
// while a run would write its old tokens back at its end.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

/**
 * A run counts as open while it is queued or running and gave news less than this long ago:
 * its start, or its creation while it still waits. GitHub stops the sync job after 20 minutes
 * and a run can wait that long behind the scheduled one. Same window as RUN_STALE_AFTER_MS in
 * the app.
 */
export const BUSY_WINDOW_MINUTES = 25;

/** The open run's id, null when none is open, or "error" when sync_runs cannot be read. */
export async function openRunId(admin: SupabaseClient, userId: string): Promise<string | null | "error"> {
  const since = Date.now() - BUSY_WINDOW_MINUTES * 60_000;
  const open = await admin
    .from("sync_runs")
    .select("id, created_at, started_at")
    .eq("user_id", userId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(20);
  if (open.error) return "error";
  const busy = ((open.data ?? []) as { id: string; created_at: string; started_at: string | null }[]).find(
    (r) => new Date(r.started_at ?? r.created_at).getTime() >= since,
  );
  return busy?.id ?? null;
}
