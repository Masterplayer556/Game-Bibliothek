// «Nur Änderungen laden»: the two big tables (achievements, per-day playtime) are read again
// only where rows changed since the copy already shown. Rows removed meanwhile are found by
// their ids: the list of ids is small next to the rows themselves.

/** A row that can be read again by change: its id and when it last changed (server time). */
export interface Versioned {
  id: number | string;
  updated_at: string;
}

/**
 * Rows are read again from this long before the newest change already known. A sync writes in
 * several requests, and a row of an earlier request can become visible after a later one: its
 * time is the start of its own transaction.
 */
export const DELTA_MARGIN_MS = 60 * 60_000;

const versioned = (row: unknown): row is Versioned => {
  const r = row as Partial<Versioned> | null;
  return !!r && (typeof r.id === "number" || typeof r.id === "string") && typeof r.updated_at === "string";
};

/** From when to read changes; null when the rows cannot be updated by change (then read all). */
export function deltaSince(rows: readonly unknown[] | undefined): string | null {
  if (!rows || rows.length === 0 || !rows.every(versioned)) return null;
  let newest = 0;
  for (const r of rows as Versioned[]) {
    const t = Date.parse(r.updated_at);
    if (!Number.isFinite(t)) return null;
    if (t > newest) newest = t;
  }
  return new Date(newest - DELTA_MARGIN_MS).toISOString();
}

/**
 * The rows as they are now: the known ones, replaced by their changed version, in the order of
 * `ids` (all ids the table has now, ordered as a full read would be). null when an id is in
 * neither list (then read everything).
 */
export function applyDelta<T extends Versioned>(previous: readonly T[], changed: readonly T[], ids: readonly (number | string)[]): T[] | null {
  const byId = new Map<string, T>();
  for (const r of previous) byId.set(String(r.id), r);
  for (const r of changed) byId.set(String(r.id), r);
  const out: T[] = [];
  for (const id of ids) {
    const row = byId.get(String(id));
    if (!row) return null;
    out.push(row);
  }
  return out;
}
