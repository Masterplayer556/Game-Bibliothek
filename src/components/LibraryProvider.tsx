"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { dedupeSharedTrophyLists } from "@/core/achievements";
import { buildLibrary, dropUnplayedVersions, type Library, type RawData } from "@/core/library";
import { loadRawData, loadRawParts, ReloadOrder, type RawPart } from "@/lib/library-data";
import { startDeviceBackup } from "@/lib/device-backup";
import { readCache, writeCache } from "@/lib/offline-cache";
import { getSupabase } from "@/lib/supabase";
import { errorMessage } from "@/lib/errors";
import { useSyncRun, type SyncRunState } from "./sync-run";

/** Coming back to the app (other tab, phone unlocked) reloads the data if it is older than this. */
const RELOAD_ON_RETURN_AFTER_MS = 60_000;
/** How long the start waits for the copy kept in the browser before it reads everything. */
const CACHE_WAIT_MS = 1500;

interface LibraryContextValue {
  session: Session;
  raw: RawData | null;
  library: Library | null;
  error: string | null;
  /**
   * Reload after a change: only the tables given (what the change touched), or everything.
   * Resolves when the new data is shown.
   */
  reload: (parts?: readonly RawPart[]) => Promise<void>;
  /** The sync run started (or seen) under «Synchronisieren»; kept while browsing other pages. */
  sync: SyncRunState;
  /**
   * Set while the data shown is the copy kept in the browser (start, or no connection): when it
   * was read from the database. null once fresh data has arrived.
   */
  cachedAt: string | null;
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ session, children }: { session: Session; children: ReactNode }) {
  const [raw, setRaw] = useState<RawData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const userId = session.user.id;

  const loadedAt = useRef(0);
  /** Set from the sync hook below (it needs `reload`, so it comes after it). */
  const syncFollowing = useRef<() => boolean>(() => false);
  // Answers can arrive out of order (a slow full reload after a quick one): only newer tables
  // are shown. `shownRef` mirrors `raw` so the decision is made outside the state updater.
  const order = useRef(new ReloadOrder());
  const shownRef = useRef<RawData | null>(null);
  const show = useCallback((ticket: number, fresh: Partial<RawData>) => {
    const next = order.current.take(ticket, fresh, shownRef.current);
    if (!next) return;
    shownRef.current = next;
    setRaw(next);
  }, []);

  const reload = useCallback(
    async (parts?: readonly RawPart[]) => {
      const ticket = order.current.begin();
      try {
        if (parts) {
          show(ticket, await loadRawParts(getSupabase(), parts));
        } else {
          show(ticket, await loadRawData(getSupabase(), shownRef.current));
          loadedAt.current = Date.now();
          setCachedAt(null);
        }
        setError(null);
      } catch (e) {
        setError(errorMessage(e));
      }
    },
    [show],
  );

  useEffect(() => {
    let active = true;
    // The copy kept in the browser gets the older ticket: it is shown only while nothing fresher
    // is there, and never replaces data from the database.
    const cacheTicket = order.current.begin();
    const ticket = order.current.begin();
    // The copy kept in the browser is shown first, and the database is asked only for what
    // changed since (the big tables); reading the copy takes a moment, not a round trip.
    // A storage that does not answer must not hold up the database: after a moment it is skipped.
    const cache = Promise.race([readCache(userId), new Promise<null>((resolve) => setTimeout(() => resolve(null), CACHE_WAIT_MS))]);
    const cachedCopy = cache.then((cached) => {
      if (active && cached && !shownRef.current) {
        show(cacheTicket, cached.raw);
        if (shownRef.current) setCachedAt(cached.savedAt);
      }
      return cached?.raw ?? null;
    });
    cachedCopy.then((known) => loadRawData(getSupabase(), shownRef.current ?? known)).then(
      (data) => {
        if (!active) return;
        show(ticket, data);
        loadedAt.current = Date.now();
        setCachedAt(null);
      },
      (e: unknown) => {
        if (active) setError(errorMessage(e));
      },
    );
    // A scheduled sync may have run while the app was in the background. Not while a run is
    // followed: its check on return reloads everything once it is done (two full loads else).
    const onVisible = () => {
      if (document.visibilityState !== "visible" || syncFollowing.current()) return;
      if (Date.now() - loadedAt.current > RELOAD_ON_RETURN_AFTER_MS) void reload();
    };
    // Back online: read again (the cached copy or an old state is on screen).
    const onOnline = () => void reload();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
    };
  }, [reload, show, userId]);

  // Light/dark and shelf/list: kept in the database too, brought back after a fresh install.
  useEffect(() => {
    startDeviceBackup(getSupabase(), userId);
  }, [userId]);

  // A login refreshed after a failed load (e.g. it had expired while offline): try again.
  const failedRef = useRef(false);
  useEffect(() => {
    failedRef.current = error !== null;
  }, [error]);
  useEffect(() => {
    if (failedRef.current) void reload();
  }, [session.access_token, reload]);

  // Keep what is shown for the next start, once it came from the database (not the cached copy).
  // Storing copies all the data at once, so it waits for a moment without scrolling or tapping
  // (where the browser can tell; otherwise after the pause).
  useEffect(() => {
    if (!raw || cachedAt) return;
    let idle = 0;
    const save = () => void writeCache(userId, raw, new Date(loadedAt.current || Date.now()));
    const timer = setTimeout(() => {
      if (typeof requestIdleCallback === "function") idle = requestIdleCallback(save, { timeout: 10_000 });
      else save();
    }, 1500);
    return () => {
      clearTimeout(timer);
      if (idle && typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
    };
  }, [raw, cachedAt, userId]);

  const sync = useSyncRun(useCallback(() => void reload(), [reload]));
  useEffect(() => {
    syncFollowing.current = sync.isFollowing;
  }, [sync.isFollowing]);

  // A trophy list shared by two versions counts once, and a PlayStation version never played
  // (only downloaded) is left out when another version was played. Done here, on the whole
  // data, so a partial reload never joins a list twice.
  const shown = useMemo(() => (raw ? dedupeSharedTrophyLists(dropUnplayedVersions(raw)) : null), [raw]);
  const library = useMemo(() => (shown ? buildLibrary(shown) : null), [shown]);
  const value = useMemo(
    () => ({ session, raw: shown, library, error, reload, sync, cachedAt }),
    [session, shown, library, error, reload, sync, cachedAt],
  );
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibraryContext(): LibraryContextValue {
  const value = useContext(LibraryContext);
  if (!value) throw new Error("useLibraryContext outside LibraryProvider");
  return value;
}
