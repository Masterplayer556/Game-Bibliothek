"use client";

// A year of play days as a grid of pixels: one square per day, one colour step per hour played.
// Tapping a square shows what was played that day. Narrow screens scroll the weeks sideways;
// the newest week (today) starts in view on the right. A dashed ring marks a day a platform
// reported play on without booking the time yet («Zeit folgt»).
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { formatMinutes, PLATFORM_LABEL } from "@/core/labels";
import { recordDay, type GameDay, type LibraryGame, type PendingGameDay } from "@/core/library";
import { addDays, weekStart } from "@/core/time";
import type { LocalDate } from "@/core/types";
import { gameHref, GameCover } from "./game-ui";
import { Icon } from "./Icon";
import { IconButton } from "./ui";

const MONTHS = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const WEEKDAYS = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

/**
 * Where each colour step starts, in hours: under 1 h is step 1, then one step per hour up to the
 * full colour at 4 h; past that it turns white (5 h a little, 7 h more, 10 h pure white).
 */
const STEP_HOURS = [0, 1, 2, 3, 4, 5, 7, 10] as const;

export function heatLevel(minutes: number): number {
  if (minutes <= 0) return 0;
  let step = 0;
  while (step < STEP_HOURS.length && minutes >= STEP_HOURS[step]! * 60) step++;
  return step;
}

function stepLabel(step: number): string {
  const from = STEP_HOURS[step - 1]!;
  const to = STEP_HOURS[step];
  if (to === undefined) return `${from} Std. und mehr`;
  return from === 0 ? `unter ${to} Std.` : `${from} bis unter ${to} Std.`;
}

function heatStyle(step: number) {
  return { background: `var(--color-heat-${step})` };
}

function label(date: LocalDate): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y}`;
}

/** How far from a square's centre a tap still picks it (a square plus the gap, and more). */
const TAP_REACH_PX = 14;

function weekday(date: LocalDate): string {
  return WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
}

export function PlayCalendar({
  days,
  today,
  byId,
  pending = [],
  weeks = 53,
}: {
  days: readonly GameDay[];
  today: LocalDate;
  byId: ReadonlyMap<string, LibraryGame>;
  /** Days with play reported but no time booked yet. */
  pending?: readonly PendingGameDay[];
  weeks?: number;
}) {
  const [selected, setSelected] = useState<LocalDate | null>(null);
  // How many windows back from today: 0 shows the weeks up to today, 1 the weeks before those …
  const [back, setBack] = useState(0);
  // The day with the most playtime of all: it wears a crown, wherever the window is.
  const record = useMemo(() => recordDay(days), [days]);
  // Set by «Rekordtag»: the day to bring into view after the next render (instead of today).
  const jumpTo = useRef<LocalDate | null>(null);
  const [jumps, setJumps] = useState(0);

  const windowEnd = (n: number) => (n === 0 ? today : addDays(weekStart(today), -n * weeks * 7 + 6));
  const windowStart = (n: number) => addDays(weekStart(windowEnd(n)), -(weeks - 1) * 7);
  const last = windowEnd(back);
  const first = windowStart(back);
  const earliest = days.reduce<LocalDate>((min, d) => (d.date < min ? d.date : min), today);
  const canGoBack = earliest < first;
  const minutesOn = new Map<LocalDate, number>();
  for (const d of days) {
    if (d.date >= first && d.date <= last) minutesOn.set(d.date, (minutesOn.get(d.date) ?? 0) + d.minutes);
  }
  const pendingOn = new Map<LocalDate, PendingGameDay[]>();
  for (const p of pending) {
    if (p.date < first || p.date > last) continue;
    pendingOn.set(p.date, [...(pendingOn.get(p.date) ?? []), p]);
  }
  const dayText = (date: LocalDate) =>
    minutesOn.has(date)
      ? `${formatMinutes(minutesOn.get(date)!)}${pendingOn.has(date) ? " und mehr, Zeit folgt" : ""}`
      : pendingOn.has(date)
        ? "gespielt, Zeit folgt"
        : "nicht gespielt";
  // Show the newest week first: scrolled to the right end, also after «Früher» / «Später».
  // After «Rekordtag» the record day is brought to the middle instead.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const cell = jumpTo.current ? el.querySelector<HTMLElement>(`[data-date="${jumpTo.current}"]`) : null;
    jumpTo.current = null;
    if (!cell) {
      el.scrollLeft = el.scrollWidth;
      return;
    }
    const box = el.getBoundingClientRect();
    const at = cell.getBoundingClientRect();
    el.scrollLeft += at.left + at.width / 2 - (box.left + box.width / 2);
  }, [back, weeks, today, jumps]);
  const showRecord = () => {
    if (!record) return;
    let n = 0;
    while (n < 100 && windowStart(n) > record.date) n++;
    jumpTo.current = record.date;
    setBack(n);
    setSelected(record.date);
    setJumps((j) => j + 1);
  };
  const move = (by: number) => {
    setBack((b) => Math.max(0, b + by));
    setSelected(null);
  };
  const toggle = (date: LocalDate) => setSelected((s) => (s === date ? null : date));

  // The squares are 12 px: too small to hit with a finger. A tap in the gaps or just beside
  // the grid picks the nearest day, so the whole area is a target without a dead pixel; the
  // detail box then steps day by day with large buttons.
  const pickNearest = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("[data-date]")) return;
    let best: { date: string; distance: number } | null = null;
    for (const cell of event.currentTarget.querySelectorAll<HTMLElement>("[data-date]")) {
      const r = cell.getBoundingClientRect();
      const distance = Math.hypot(event.clientX - (r.left + r.width / 2), event.clientY - (r.top + r.height / 2));
      if (!best || distance < best.distance) best = { date: cell.dataset.date!, distance };
    }
    if (best && best.distance <= TAP_REACH_PX) toggle(best.date);
  };
  const step = (by: number) => {
    if (!selected) return;
    const next = addDays(selected, by);
    if (next >= first && next <= last) setSelected(next);
  };

  // Oldest week first, left to right.
  const columns = Array.from({ length: weeks }, (_, w) => {
    const monday = addDays(first, w * 7);
    const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    // Name a month above the first week that starts in it.
    const month = Number(monday.slice(8, 10)) <= 7 ? MONTHS[Number(monday.slice(5, 7)) - 1] : null;
    return { monday, dates, month };
  });

  const played = new Map<string, { minutes: number; estimated: boolean }>();
  if (selected) {
    for (const d of days) {
      if (d.date !== selected) continue;
      const entry = played.get(d.gameId) ?? { minutes: 0, estimated: false };
      entry.minutes += d.minutes;
      entry.estimated ||= d.estimated;
      played.set(d.gameId, entry);
    }
  }
  const playedGames = [...played].sort((a, b) => b[1].minutes - a[1].minutes);
  // Games reported on the selected day whose time has not been booked yet.
  const waiting = selected ? (pendingOn.get(selected) ?? []) : [];
  const waitingPlatforms = [...new Set(waiting.map((p) => PLATFORM_LABEL[p.platform]))];

  return (
    <figure className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <IconButton icon="back" label="Früher" disabled={!canGoBack} onClick={() => move(1)} />
        <div className="text-center text-sm font-semibold" aria-live="polite">
          {label(first)} – {label(last)}
        </div>
        <IconButton icon="forward" label="Später" disabled={back === 0} onClick={() => move(-1)} />
      </div>
      {/*
        All weeks of the window, scrolling sideways where they do not fit (a phone shows about
        19): the dates above and the count below always match what can be seen by scrolling.
        In the light theme the grid sits on a dark «screen», so the white steps glow as at night.
      */}
      <div className="heat-screen" onClick={pickNearest}>
        <div ref={scroller} className="overflow-x-auto overscroll-x-contain">
        <div
          role="group"
          aria-label={`Spieltage vom ${label(first)} bis ${label(last)}: an ${minutesOn.size} Tagen gespielt`}
          className="flex w-max flex-row gap-x-[3px] pb-1"
        >
        {columns.map((column) => (
          <div key={column.monday} className="flex flex-col gap-[3px]">
            <div className="relative h-4 w-3">
              {column.month ? <span className="heat-month absolute left-0 top-0 whitespace-nowrap text-[10px]">{column.month}</span> : null}
            </div>
            {column.dates.map((date) =>
              date > last ? (
                <span key={date} className="h-3 w-3" />
              ) : (
                <button
                  key={date}
                  type="button"
                  data-date={date}
                  aria-pressed={selected === date}
                  onClick={() => toggle(date)}
                  className={`h-3 w-3 rounded-[3.5px] ${selected === date ? "heat-selected outline-2 outline-offset-1" : ""} ${date === record?.date ? "heat-record" : ""} ${pendingOn.has(date) ? "heat-pending" : ""}`}
                  style={heatStyle(heatLevel(minutesOn.get(date) ?? 0))}
                  title={`${label(date)}: ${dayText(date)}${date === record?.date ? " · Rekordtag" : ""}`}
                  aria-label={`${label(date)}: ${dayText(date)}${date === record?.date ? ", Rekordtag" : ""}`}
                >
                  {date === record?.date ? <Icon name="crown" className="heat-crown" /> : null}
                </button>
              ),
            )}
          </div>
        ))}
        </div>
        </div>
      </div>

      <div aria-live="polite">
        {selected ? (
          <div className="anim-drop-in flex flex-col gap-2 rounded-2xl border border-border bg-section-soft p-3">
            <div className="flex items-center justify-between gap-2">
              <IconButton icon="back" label="Vortag" disabled={selected <= first} onClick={() => step(-1)} />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-display font-bold">
                  {weekday(selected)}, {label(selected)}
                </span>
                <span className="num text-lg leading-none">{minutesOn.has(selected) ? formatMinutes(minutesOn.get(selected)!) : "–"}</span>
              </span>
              <IconButton icon="forward" label="Nächster Tag" disabled={selected >= last} onClick={() => step(1)} />
            </div>
            {selected === record?.date ? (
              <p className="flex items-center gap-2 text-xs text-muted">
                <span className="record-chip">
                  <Icon name="crown" className="h-3 w-3" />
                  Rekordtag
                </span>
                An keinem Tag hast du länger gespielt.
              </p>
            ) : null}
            {playedGames.length === 0 && waiting.length === 0 ? (
              <p className="text-sm text-muted">An diesem Tag ist keine Spielzeit erfasst.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {playedGames.map(([gameId, entry]) => {
                  const game = byId.get(gameId);
                  if (!game) return null;
                  return (
                    <li key={gameId}>
                      <Link href={gameHref(gameId)} className="flex items-center gap-3 rounded-xl p-1 hover:bg-surface">
                        <GameCover game={game} className="w-9 shrink-0 !rounded-md" />
                        <span className="min-w-0 flex-1 truncate text-sm">{game.title}</span>
                        <span className="shrink-0 text-sm tabular-nums text-muted">
                          {formatMinutes(entry.minutes)}
                          {entry.estimated ? "*" : ""}
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {waiting
                  .filter((p) => !played.has(p.gameId))
                  .map((p) => {
                    const game = byId.get(p.gameId);
                    if (!game) return null;
                    return (
                      <li key={`pending-${p.gameId}`}>
                        <Link href={gameHref(p.gameId)} className="flex items-center gap-3 rounded-xl p-1 hover:bg-surface">
                          <GameCover game={game} className="w-9 shrink-0 !rounded-md" />
                          <span className="min-w-0 flex-1 truncate text-sm">{game.title}</span>
                          <span className="shrink-0 text-sm text-muted">Zeit folgt</span>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            )}
            {waiting.length > 0 ? (
              <p className="text-xs text-muted">
                {waitingPlatforms.join(" und ")} {waitingPlatforms.length > 1 ? "melden" : "meldet"}, dass du an diesem Tag gespielt
                hast, aber noch ohne Spielzeit{waiting.some((p) => played.has(p.gameId)) ? " (sie fehlt in der Zeit oben)" : ""}. Sie
                kommt mit einem späteren Sync, bei der PlayStation meist, sobald das Spiel ganz geschlossen ist.
              </p>
            ) : null}
            {playedGames.some(([, entry]) => entry.estimated) ? <p className="text-xs text-muted">* geschätzt</p> : null}
          </div>
        ) : null}
      </div>

      <figcaption className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
        <span>
          An <span className="num text-sm text-text">{minutesOn.size}</span> Tagen gespielt · Tag antippen für Details
        </span>
        {pendingOn.size > 0 ? (
          <span className="flex basis-full items-center gap-1.5">
            <span className="heat-screen heat-legend flex items-center">
              <span className="heat-pending h-3 w-3 rounded-[3.5px]" style={heatStyle(0)} />
            </span>
            gespielt, Zeit folgt mit einem späteren Sync
          </span>
        ) : null}
        {record ? (
          <button type="button" onClick={showRecord} className="record-link basis-full" title="Zum Tag mit der meisten Spielzeit">
            <Icon name="crown" className="record-link-crown h-4 w-4" />
            <span>
              Rekordtag: <span className="font-semibold text-text">{weekday(record.date)}, {label(record.date)}</span> ·{" "}
              <span className="num text-sm text-text">{formatMinutes(record.minutes)}</span>
            </span>
          </button>
        ) : null}
        <span className="flex items-center gap-1.5">
          0
          <span className="heat-screen heat-legend flex items-center gap-1">
            {Array.from({ length: STEP_HOURS.length + 1 }, (_, step) => (
              <span key={step} className="h-3 w-3 rounded-[3.5px]" style={heatStyle(step)} title={step === 0 ? "nicht gespielt" : stepLabel(step)} />
            ))}
          </span>
          10 Std.+
        </span>
      </figcaption>
    </figure>
  );
}
