"use client";

// The longest play days as a leaderboard: the top five with their games, the rest (up to 100)
// folded away below them. A bar per day shows its length next to the longest day, split into
// its games in the colour of the platform they were played on.
import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { formatMinutes } from "@/core/labels";
import type { LibraryGame, TopDay } from "@/core/library";
import type { LocalDate } from "@/core/types";
import { gameHref, GameCover } from "./game-ui";
import { Icon } from "./Icon";
import { RankBadge } from "./ui";

/** Shown before «Alle anzeigen». */
export const TOP_DAYS_SHOWN = 5;
/** Games named in a short row (place 6 and on); the others are counted. */
const GAMES_IN_ROW = 3;

const DATE = new Intl.DateTimeFormat("de-CH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("de-CH", { weekday: "long", timeZone: "UTC" });
const SHORT_DATE = new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function dateOf(date: LocalDate): Date {
  return new Date(`${date}T12:00:00Z`);
}

function platformColor(platform: string): string {
  return `var(--color-platform-${platform})`;
}

/** The day's length next to the longest day, one segment per game (lighter where estimated). */
function DayBar({ day, longest }: { day: TopDay; longest: number }) {
  return (
    <div className="day-bar" style={{ width: `${Math.max(4, (day.minutes / longest) * 100)}%` }} aria-hidden>
      {day.games.map((g) => (
        <span key={g.gameId} style={{ flexGrow: g.minutes, backgroundColor: platformColor(g.platform), opacity: g.estimated ? 0.45 : 1 }} />
      ))}
    </div>
  );
}

function Mark({ estimated }: { estimated: boolean }) {
  return estimated ? "*" : null;
}

export function TopDays({
  days,
  byId,
  recordDate,
}: {
  /** Longest first, as `topDays` gives them. */
  days: readonly TopDay[];
  byId: ReadonlyMap<string, LibraryGame>;
  /** The record day over everything: it wears the crown when it leads the list. */
  recordDate: LocalDate | null;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const top = useRef<HTMLDivElement>(null);
  const longest = days[0]?.minutes ?? 1;
  const shown = open ? days : days.slice(0, TOP_DAYS_SHOWN);
  const rest = days.length - TOP_DAYS_SHOWN;

  // Folding the long list away from its end would leave the page far below, among the cards
  // after it: back to the top of the card once the list is short again.
  const folded = useRef(false);
  useLayoutEffect(() => {
    if (open || !folded.current) return;
    folded.current = false;
    // The whole card, title included (its scroll margin keeps it clear of the top bar).
    const card = top.current?.closest("section");
    if (card && card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: "start" });
  }, [open]);
  const toggle = () => {
    folded.current = open;
    setOpen(!open);
  };

  return (
    <div ref={top} className="flex flex-col gap-3">
      <ol id={listId} className="flex flex-col gap-2.5">
        {shown.map((day, i) => {
          const place = i + 1;
          const podium = place <= TOP_DAYS_SHOWN;
          const when = dateOf(day.date);
          return (
            <li key={day.date} className={podium ? "rounded-2xl border border-border bg-section-soft p-3" : "skip-offscreen [--skip-size:6rem]"}>
              {place === TOP_DAYS_SHOWN + 1 ? (
                <div className="mb-3 mt-1 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                  Platz {place} bis {days.length}
                </div>
              ) : null}
              <div className="flex items-center gap-3">
                <RankBadge place={place} crown={day.date === recordDate} className={`!h-7 !w-7 ${place >= 100 ? "!text-[0.7rem]" : "!text-sm"}`} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  {podium ? (
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-display font-bold leading-tight">{DATE.format(when)}</span>
                        <span className="num shrink-0 text-lg leading-tight">
                          {formatMinutes(day.minutes)}
                          <Mark estimated={day.estimated} />
                        </span>
                      </div>
                      <div className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                        {WEEKDAY.format(when)} · {day.games.length === 1 ? "1 Spiel" : `${day.games.length} Spiele`}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-semibold">{SHORT_DATE.format(when)}</span>
                      <span className="num shrink-0 text-sm">
                        {formatMinutes(day.minutes)}
                        <Mark estimated={day.estimated} />
                      </span>
                    </div>
                  )}
                  <DayBar day={day} longest={longest} />
                </div>
              </div>
              {podium ? (
                <ul className="mt-2 flex flex-col sm:pl-10">
                  {day.games.map((g) => {
                    const game = byId.get(g.gameId);
                    if (!game) return null;
                    return (
                      <li key={g.gameId}>
                        <Link href={gameHref(g.gameId)} className="group flex items-center gap-2.5 rounded-xl p-1 transition-colors hover:bg-surface">
                          <GameCover game={game} className="w-7 shrink-0 !rounded-md" />
                          <span className="min-w-0 flex-1 truncate text-sm group-hover:text-section">{game.title}</span>
                          <span className="flex shrink-0 items-center gap-1.5 text-sm tabular-nums text-muted">
                            <span className="h-2 w-2 rounded-full" style={{ background: platformColor(g.platform) }} aria-hidden />
                            {formatMinutes(g.minutes)}
                            <Mark estimated={g.estimated} />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 pl-10 text-xs text-muted">
                  {day.games.slice(0, GAMES_IN_ROW).map((g) => {
                    const game = byId.get(g.gameId);
                    if (!game) return null;
                    return (
                      <Link key={g.gameId} href={gameHref(g.gameId)} className="flex min-w-0 max-w-full items-center gap-1.5 hover:text-section">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: platformColor(g.platform) }} aria-hidden />
                        <span className="truncate text-text">{game.title}</span>
                        <span className="shrink-0 tabular-nums">
                          {formatMinutes(g.minutes)}
                          <Mark estimated={g.estimated} />
                        </span>
                      </Link>
                    );
                  })}
                  {day.games.length > GAMES_IN_ROW ? (
                    <span title={day.games.slice(GAMES_IN_ROW).map((g) => byId.get(g.gameId)?.title).filter(Boolean).join(", ")}>
                      +{day.games.length - GAMES_IN_ROW} weitere
                    </span>
                  ) : null}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {rest > 0 ? (
        <button type="button" className="btn btn-secondary self-center" aria-expanded={open} aria-controls={listId} onClick={toggle}>
          {open ? "Nur die Top 5 zeigen" : `Alle ${days.length} Tage zeigen`}
          <Icon name="forward" className={`h-4 w-4 transition-transform ${open ? "-rotate-90" : "rotate-90"}`} />
        </button>
      ) : null}
      {shown.some((d) => d.estimated) ? <p className="text-xs text-muted">* teilweise geschätzt</p> : null}
    </div>
  );
}
