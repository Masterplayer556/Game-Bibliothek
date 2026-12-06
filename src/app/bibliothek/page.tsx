"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { GameCard, GameListRow } from "@/components/game-ui";
import { LibraryGate } from "@/components/LibraryGate";
import { Icon } from "@/components/Icon";
import { Card, fieldClass, Notice, Segmented } from "@/components/ui";
import { DEVICE_LABEL, PLATFORM_LABEL, STATUS_LABEL } from "@/core/labels";
import {
  allGenres,
  filterLibrary,
  PLAYTIME_BANDS,
  readStoredFilter,
  type LibraryFilter,
  type LibraryGame,
  type PlaytimeBand,
  type SortKey,
} from "@/core/library";
import { DEVICE_KINDS, GAME_STATUSES, PLATFORM_IDS, type DeviceKind, type GameStatus, type PlatformId } from "@/core/types";
import { backupSoon } from "@/lib/device-backup";
import { LIBRARY_VIEW_EVENT, readLibraryView, saveLibraryView, type LibraryView } from "@/lib/library-view";

type View = LibraryView;
/** Search, filters and sort order: kept for this visit (back from a game finds them again). */
const FILTER_KEY = "gb-library-filter";

function storedFilter(): LibraryFilter {
  try {
    return readStoredFilter(typeof window !== "undefined" ? sessionStorage.getItem(FILTER_KEY) : null);
  } catch {
    return readStoredFilter(null);
  }
}

const SORT_LABEL: Record<SortKey, string> = {
  lastPlayed: "Zuletzt gespielt",
  playtime: "Spielzeit",
  name: "Name",
  achievements: "Erfolge (Fortschritt)",
  releaseYear: "Erscheinungsjahr",
  rating: "Bewertung",
  short: "Kurze Spiele zuerst",
};
const PLAYTIME_LABEL: Record<PlaytimeBand, string> = {
  never: "Nie gespielt",
  under1: "Unter 1 Std.",
  "1to10": "1 bis 10 Std.",
  "10to50": "10 bis 50 Std.",
  "50to100": "50 bis 100 Std.",
  over100: "Über 100 Std.",
};
const VIEWS: { id: View; label: string }[] = [
  { id: "shelf", label: "Raster" },
  { id: "list", label: "Liste" },
];

function SortHead({ label, sortKey, current, onSort }: { label: string; sortKey: SortKey; current: SortKey; onSort: (key: SortKey) => void }) {
  const active = current === sortKey;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onSort(sortKey)}
      className={`rounded-full px-2 py-0.5 uppercase tracking-wider ${active ? "bg-section-soft font-bold text-section" : "hover:text-text"}`}
    >
      {label}
      {active ? " ▾" : ""}
    </button>
  );
}

export default function LibraryPage() {
  return <LibraryGate>{({ library }) => <LibraryView all={library.games} />}</LibraryGate>;
}

function LibraryView({ all }: { all: readonly LibraryGame[] }) {
  const [filter, setFilter] = useState<LibraryFilter>(storedFilter);
  const set = (patch: Partial<LibraryFilter>) => setFilter((f) => ({ ...f, ...patch }));
  useEffect(() => {
    try {
      sessionStorage.setItem(FILTER_KEY, JSON.stringify(filter));
    } catch {
      // Without storage the filter holds until the page is left.
    }
  }, [filter]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [filter.platform, filter.device, filter.genre, filter.status, filter.playtime, filter.favorite].filter(Boolean).length;
  // Shelf or list: remembered in this browser (and in the device backup).
  const [view, setView] = useState<View>(readLibraryView);
  useEffect(() => {
    const onRestored = () => setView(readLibraryView());
    window.addEventListener(LIBRARY_VIEW_EVENT, onRestored);
    return () => window.removeEventListener(LIBRARY_VIEW_EVENT, onRestored);
  }, []);
  const chooseView = (next: View) => {
    setView(next);
    saveLibraryView(next);
    backupSoon();
  };
  // Filtering and sorting run only when the games or the filter change; while typing, the
  // shelf follows the search box a moment later so the input stays responsive.
  const deferred = useDeferredValue(filter);
  // The same for shelf ↔ list: the switch answers at once, the games follow without freezing it.
  const shownView = useDeferredValue(view);
  const games = useMemo(() => filterLibrary(all, deferred), [all, deferred]);
  const genres = useMemo(() => allGenres(all), [all]);
  const hiddenCount = useMemo(() => all.filter((g) => g.hidden).length, [all]);

  return (
    <>
      <section className="flex flex-col gap-stack" aria-label="Suche und Filter">
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
          <input
            type="search"
            className={`${fieldClass} w-full !rounded-full !pl-10`}
            placeholder="Spiel suchen …"
            aria-label="Spiel suchen"
            value={filter.search ?? ""}
            onChange={(e) => set({ search: e.target.value })}
          />
          </label>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="filter"
            onClick={() => setFiltersOpen((o) => !o)}
            className={`btn shrink-0 ${filtersOpen || activeFilters > 0 ? "btn-primary" : "btn-secondary"}`}
          >
            <Icon name="filter" className="h-4 w-4" />
            Filter
            {activeFilters > 0 ? (
              <span className="num rounded-full bg-black/20 px-1.5 text-sm leading-tight">{activeFilters}</span>
            ) : null}
          </button>
        </div>
        {/* The filters fold away so the shelf starts right below the search. */}
        <div
          id="filter"
          hidden={!filtersOpen}
          className="card anim-drop-in grid grid-cols-2 gap-2 !rounded-[1.4rem] p-3 sm:grid-cols-3"
        >
          <select className={fieldClass} aria-label="Plattform" value={filter.platform ?? ""} onChange={(e) => set({ platform: e.target.value as PlatformId | "" })}>
            <option value="">Alle Plattformen</option>
            {PLATFORM_IDS.map((p) => (
              <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>
            ))}
          </select>
          <select className={fieldClass} aria-label="Gerät" value={filter.device ?? ""} onChange={(e) => set({ device: e.target.value as DeviceKind | "" })}>
            <option value="">Alle Geräte</option>
            {DEVICE_KINDS.map((d) => (
              <option key={d} value={d}>{DEVICE_LABEL[d]}</option>
            ))}
          </select>
          <select className={fieldClass} aria-label="Genre" value={filter.genre ?? ""} onChange={(e) => set({ genre: e.target.value })} disabled={genres.length === 0}>
            <option value="">{genres.length === 0 ? "Genres ab IGDB" : "Alle Genres"}</option>
            {genres.map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select className={fieldClass} aria-label="Status" value={filter.status ?? ""} onChange={(e) => set({ status: e.target.value as GameStatus | "none" | "" })}>
            <option value="">Jeder Status</option>
            {GAME_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
            <option value="none">Ohne Status</option>
          </select>
          <select className={fieldClass} aria-label="Spielzeit" value={filter.playtime ?? ""} onChange={(e) => set({ playtime: e.target.value as PlaytimeBand | "" })}>
            <option value="">Jede Spielzeit</option>
            {PLAYTIME_BANDS.map((b) => (
              <option key={b} value={b}>{PLAYTIME_LABEL[b]}</option>
            ))}
          </select>
          <select className={fieldClass} aria-label="Sortierung" value={filter.sort} onChange={(e) => set({ sort: e.target.value as SortKey })}>
            {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
              <option key={k} value={k}>{SORT_LABEL[k]}</option>
            ))}
          </select>
          <label className="col-span-2 flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" checked={filter.favorite ?? false} onChange={(e) => set({ favorite: e.target.checked })} />
            Nur Favoriten
          </label>
        </div>
        {filtersOpen && activeFilters > 0 ? (
          <button
            type="button"
            className="link self-start text-sm"
            onClick={() => set({ platform: "", device: "", genre: "", status: "", playtime: "", favorite: false })}
          >
            Filter zurücksetzen
          </button>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span className="flex items-center gap-3">
            <span className="w-40">
              <Segmented label="Ansicht" options={VIEWS} value={view} onChange={chooseView} />
            </span>
            <span>
              <span className="num text-base text-text">{games.length}</span> Spiele
            </span>
          </span>
          {hiddenCount > 0 ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={filter.showHidden ?? false} onChange={(e) => set({ showHidden: e.target.checked })} />
              {hiddenCount} ausgeblendete zeigen
            </label>
          ) : null}
        </div>
      </section>
      {games.length === 0 ? (
        <Notice>Keine Spiele für diese Auswahl.</Notice>
      ) : shownView === "list" ? (
        <Card>
          {/* Column heads: tapping one sorts the list by it. */}
          <div className="flex items-center gap-3 px-2 text-[11px] font-medium uppercase tracking-wider text-muted">
            <span className="w-12 shrink-0" />
            <span className="min-w-0 flex-1">
              <SortHead label="Name" sortKey="name" current={filter.sort ?? "lastPlayed"} onSort={(sort) => set({ sort })} />
            </span>
            <span className="flex shrink-0 gap-3">
              <SortHead label="Zuletzt" sortKey="lastPlayed" current={filter.sort ?? "lastPlayed"} onSort={(sort) => set({ sort })} />
              <SortHead label="Spielzeit" sortKey="playtime" current={filter.sort ?? "lastPlayed"} onSort={(sort) => set({ sort })} />
            </span>
          </div>
          <ul className="-mx-1.5 flex flex-col">
            {games.map((g) => (
              <li key={g.id} className="skip-offscreen [--skip-size:4rem]">
                <GameListRow game={g} />
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5">
          {games.map((g) => (
            <li key={g.id} className="skip-offscreen [--skip-size:13rem]">
              <GameCard game={g} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
