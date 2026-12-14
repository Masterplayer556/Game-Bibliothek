"use client";

import Link from "next/link";
import { CoverBackdrop, formatDay, gameHref, GameCover, PLATFORM_ICON, PlatformBadge, PlatformDots, relativeAge } from "@/components/game-ui";
import { ShareBars } from "@/components/charts";
import { LibraryGate } from "@/components/LibraryGate";
import { PlayCalendar } from "@/components/PlayCalendar";
import { SyncStatusBar } from "@/components/SyncStatusBar";
import { Card, Figure, Notice, RankBadge, StatTile, type Trend } from "@/components/ui";
import { formatHours, formatMinutes, PLATFORM_LABEL } from "@/core/labels";
import { countsAppsInTotal, lifetimeByPlatform, onThisDay, playTrend, previousStretch, rangeEndingToday, topGames, totalInRange, type Range } from "@/core/library";
import { addDays, dateRange, monthKey, toLocalDate, weekStart } from "@/core/time";
import { isFinished } from "@/core/my-data";
import { previousMonthKey } from "@/core/wrapped";
import { monthName } from "@/components/MonthRecap";
import type { PlatformId } from "@/core/types";

/** Sunday first, as Date.getUTCDay counts. */
const WEEKDAY_LETTER = ["S", "M", "D", "M", "D", "F", "S"];

export default function DashboardPage() {
  return (
    <LibraryGate>
      {({ library, raw }) => {
        const now = new Date();
        const today = toLocalDate(now);
        // «App-Zeit mitzählen» (Statistiken): the time figures add the time in apps.
        const withApps = countsAppsInTotal(raw.settings);
        const timeDays = withApps ? [...library.days, ...library.appDays] : library.days;
        const weekRange = { from: weekStart(today), to: today };
        const monthRange = { from: `${monthKey(today)}-01`, to: today };
        const week = totalInRange(timeDays, weekRange);
        const month = totalInRange(timeDays, monthRange);
        // Compared with the same stretch before, when every platform already had day data then.
        const dataSince = Object.values(library.dataSince).sort().at(-1);
        const trend = (now: number, range: Range, period: "week" | "month"): Trend | null => {
          const before = previousStretch(range, period);
          if (!dataSince || dataSince > before.from) return null;
          const change = playTrend(now, totalInRange(timeDays, before).minutes);
          if (!change) return null;
          const unit = period === "week" ? "Vorwoche" : "Vormonat";
          if (change.direction === "same") return { direction: "same", amount: "gleich", label: `wie ${unit}` };
          return { direction: change.direction, amount: formatHours(Math.abs(change.minutes)), label: `zur ${unit}` };
        };
        const completed = library.games.filter((g) => !g.hidden && isFinished(g.status)).length;
        const visible = library.games.filter((g) => !g.hidden);
        const totalMinutes = library.games.filter((g) => withApps || !g.hidden).reduce((s, g) => s + g.totalMinutes, 0);
        const top = topGames(library.days, rangeEndingToday(today, 30), 5);
        const recent = visible
          .filter((g) => g.lastPlayedAt)
          .sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? ""))
          .slice(0, 9);
        // The game played last gets the stage; the others follow in a row below.
        const featured = recent[0];
        const fortnightStart = addDays(today, -13);
        const featuredMinutes = new Map<string, number>();
        for (const d of library.days) {
          if (d.gameId === featured?.id && d.date >= fortnightStart) featuredMinutes.set(d.date, (featuredMinutes.get(d.date) ?? 0) + d.minutes);
        }
        const fortnight = dateRange(fortnightStart, today).map((date) => ({ date, minutes: featuredMinutes.get(date) ?? 0 }));
        const fortnightMax = Math.max(1, ...fortnight.map((d) => d.minutes));
        const topMax = Math.max(1, ...top.map((t) => t.minutes));
        const memories = onThisDay(library.days, today);
        // In the first week of a month the start page points to the review of the month before.
        const lastMonth = previousMonthKey(monthKey(today));
        const recapReady = Number(today.slice(8, 10)) <= 7 && library.days.some((d) => d.minutes > 0 && d.date.startsWith(lastMonth));

        if (visible.length === 0) {
          return (
            <>
              <SyncStatusBar connections={raw.connections} now={now} />
              <Card title="Noch keine Spiele" icon="gamepad">
                <Notice>
                  Verbinde eine Plattform unter{" "}
                  <Link className="link" href="/plattformen/">
                    Plattformen
                  </Link>
                  .
                </Notice>
              </Card>
            </>
          );
        }

        return (
          <>
            <SyncStatusBar connections={raw.connections} now={now} />
            {featured ? (
              <section aria-label="Zuletzt gespielt" className="relative overflow-hidden rounded-card bg-[#1a1438] text-white shadow-[0_24px_48px_-24px_rgb(20_10_60/0.7)]">
                <CoverBackdrop game={featured} />
                <div className="relative flex flex-col gap-4 p-4 sm:p-6">
                  <div className="flex gap-4 sm:gap-6">
                    <Link href={gameHref(featured.id)} aria-label={featured.title} className="group w-28 shrink-0 self-start rounded-control sm:w-40">
                      <GameCover game={featured} favorite={featured.favorite} className="tilt shadow-[0_18px_30px_-12px_rgb(0_0_0/0.7)]" eager />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
                      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white/80">
                        <span className="h-2 w-2 rounded-full bg-[#3dff9a] shadow-[0_0_10px_#3dff9a] motion-safe:animate-[pulse-dot_1.6s_ease-in-out_infinite]" aria-hidden />
                        Zuletzt gespielt
                      </p>
                      <h2 className="font-display text-[1.65rem] font-extrabold leading-[1.05] tracking-tight wrap-anywhere sm:text-4xl">
                        <Link href={gameHref(featured.id)} className="rounded-control">
                          {featured.title}
                        </Link>
                      </h2>
                      <p className="text-sm text-white/75" title={formatDay(featured.lastPlayedAt)}>
                        {relativeAge(featured.lastPlayedAt, now)}
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {featured.platforms.map((p) => (
                          <PlatformBadge key={p} platform={p} onDark />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 rounded-[1.25rem] border border-white/15 bg-white/10 p-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]">
                    <div className="flex flex-wrap gap-x-6 gap-y-3">
                      <Figure label="Spielzeit" value={formatHours(featured.totalMinutes).replace(" Std.", "")} unit="Std." />
                      <Figure label="14 Tage" value={formatHours(fortnight.reduce((s, d) => s + d.minutes, 0)).replace(" Std.", "")} unit="Std." />
                      {featured.achievements ? (
                        <Figure label="Erfolge" value={featured.achievements.unlocked} unit={`/ ${featured.achievements.total}`} />
                      ) : null}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex h-12 items-end gap-[3px]" role="img" aria-label={`Spielzeit von ${featured.title} in den letzten 14 Tagen`}>
                        {fortnight.map((d) => (
                          <span
                            key={d.date}
                            className={`w-2.5 rounded-full sm:w-3.5 ${d.minutes > 0 ? "bg-linear-to-t from-[var(--section)] to-[#ffffff]" : "bg-white/25"} ${
                              d.date === today ? "shadow-[0_0_0_1.5px_rgb(255_255_255/0.85),0_0_12px_rgb(255_255_255/0.45)]" : ""
                            }`}
                            style={{ height: d.minutes > 0 ? `${Math.max(14, (d.minutes / fortnightMax) * 100)}%` : "4px" }}
                            title={`${formatDay(d.date)}: ${d.minutes > 0 ? formatMinutes(d.minutes) : "nicht gespielt"}`}
                          />
                        ))}
                      </div>
                      {/* The weekday under each bar; today bright, Sundays a little apart. */}
                      <div aria-hidden className="flex gap-[3px] text-center text-[8.5px] font-bold leading-none">
                        {fortnight.map((d) => {
                          const weekday = new Date(`${d.date}T12:00:00Z`).getUTCDay();
                          return (
                            <span key={d.date} className={`w-2.5 sm:w-3.5 ${d.date === today ? "text-white" : weekday === 0 ? "text-white/75" : "text-white/45"}`}>
                              {WEEKDAY_LETTER[weekday]}
                            </span>
                          );
                        })}
                      </div>
                      <div className="text-[11px] font-medium text-white/70">Letzte 14 Tage</div>
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            <section className="grid grid-cols-2 gap-stack sm:grid-cols-4">
              <StatTile label="Spiele" value={String(visible.length)} hint={completed > 0 ? `${completed} durchgespielt` : undefined} icon="library" tone="library" />
              <StatTile
                label="Diese Woche"
                value={formatHours(week.minutes)}
                trend={trend(week.minutes, weekRange, "week")}
                hint={week.estimated ? "teilweise geschätzt" : undefined}
                icon="calendar"
                tone="stats"
              />
              <StatTile
                label="Diesen Monat"
                value={formatHours(month.minutes)}
                trend={trend(month.minutes, monthRange, "month")}
                hint={month.estimated ? "teilweise geschätzt" : undefined}
                icon="stats"
                tone="review"
              />
              <StatTile
                icon="clock"
                label="Gesamt"
                value={formatHours(totalMinutes)}
                hint={withApps ? "inkl. Apps und Zeit vor dem ersten Sync" : "inkl. Zeit vor dem ersten Sync"}
                tone="achievements"
              />
            </section>
            {(() => {
              const apps = library.games.filter((g) => g.hidden && g.totalMinutes > 0);
              if (apps.length === 0) return null;
              const minutes = apps.reduce((s, g) => s + g.totalMinutes, 0);
              return (
                <Notice>
                  {withApps ? "Darin" : "Dazu"} {formatHours(minutes)} in Apps wie {apps.slice(0, 2).map((a) => a.title).join(" und ")} (
                  {withApps ? "zählen mit" : "zählen nicht als Spielzeit"}, umstellen unter{" "}
                  <Link className="link" href="/statistiken/">Statistiken</Link>).
                </Notice>
              );
            })()}

            {recent.length > 1 ? (
              <Card title="Davor gespielt" icon="play" tone="library">
                {/* A row to swipe through, like a shelf in a game store. */}
                <ul className="-mx-card -my-1 flex snap-x snap-mandatory scroll-px-card gap-3 overflow-x-auto px-card py-1 sm:-mx-5 sm:scroll-px-5 sm:px-5" style={{ scrollbarWidth: "none" }}>
                  {recent.slice(1).map((g) => (
                    <li key={g.id} className="w-[6.6rem] shrink-0 snap-start">
                      <Link href={gameHref(g.id)} className="group flex flex-col gap-1.5 rounded-control">
                        <GameCover game={g} favorite={g.favorite} status={g.status} className="tilt" />
                        <span className="line-clamp-2 text-xs font-semibold leading-tight group-hover:text-section">{g.title}</span>
                        <span className="text-[11px] text-muted" title={formatDay(g.lastPlayedAt)}>
                          {relativeAge(g.lastPlayedAt, now)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {recapReady ? (
              <Link href={`/rueckblick/?month=${lastMonth}`} className="lift block rounded-tile">
                <Notice>Dein Monatsrückblick {monthName(lastMonth)} ist da – antippen zum Ansehen.</Notice>
              </Link>
            ) : null}

            {memories.length > 0 ? (
              <Card title="Heute vor …" subtitle="Was du an diesem Tag früher gespielt hast" icon="calendar" tone="chronicle">
                <ul className="flex flex-col gap-3">
                  {memories.map((m) => (
                    <li key={m.date} className="flex flex-col gap-1.5">
                      <p className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-semibold">
                          {m.yearsAgo === 1 ? "Vor einem Jahr" : `Vor ${m.yearsAgo} Jahren`}
                          <span className="font-normal text-muted"> · {formatDay(m.date)}</span>
                        </span>
                        <span className="shrink-0 font-semibold tabular-nums text-muted">
                          {formatMinutes(m.minutes)}
                          {m.estimated ? "*" : ""}
                        </span>
                      </p>
                      <ul className="flex flex-wrap gap-2">
                        {m.games.slice(0, 6).map((g) => {
                          const game = library.byId.get(g.gameId);
                          if (!game) return null;
                          return (
                            <li key={g.gameId} className="w-14">
                              <Link href={gameHref(game.id)} className="flex flex-col gap-1 rounded-control" title={`${game.title}: ${formatMinutes(g.minutes)}`}>
                                <GameCover game={game} className="!rounded-md" />
                                <span className="sr-only">
                                  {game.title}, {formatMinutes(g.minutes)}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            <Card title="Top 5" subtitle="Die letzten 30 Tage" icon="trophy" tone="achievements">
              {top.length === 0 ? (
                <Notice>In den letzten 30 Tagen wurde nichts gespielt.</Notice>
              ) : (
                <ol className="-mx-1.5 flex flex-col gap-1">
                  {top.map((t, i) => {
                    const game = library.byId.get(t.gameId)!;
                    return (
                      <li key={t.gameId}>
                        <Link href={gameHref(game.id)} className="group flex items-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-section-soft">
                          <RankBadge place={i + 1} crown />
                          <GameCover game={game} className={`shrink-0 !rounded-lg ${i === 0 ? "w-14" : "w-11"}`} />
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="flex items-baseline justify-between gap-3">
                              <span className={`truncate group-hover:text-section ${i === 0 ? "font-display text-lg font-bold" : "text-sm font-semibold"}`}>{game.title}</span>
                              <span className="shrink-0 text-sm font-semibold tabular-nums text-muted">
                                {formatMinutes(t.minutes)}
                                {t.estimated ? "*" : ""}
                              </span>
                            </span>
                            {/* How far behind the first place. */}
                            <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--color-text)_8%,transparent)]">
                              <span className="block h-full rounded-full bg-section" style={{ width: `${Math.max(4, (t.minutes / topMax) * 100)}%` }} />
                            </span>
                            <PlatformDots platforms={game.platforms} />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              )}
              {top.some((t) => t.estimated) ? <Notice>* enthält geschätzte Werte</Notice> : null}
            </Card>

            <Card title="Spieltage" subtitle="Ein Feld pro Tag, dunkler = länger gespielt" icon="calendar">
              <PlayCalendar days={library.days} today={today} byId={library.byId} pending={library.pendingDays} />
            </Card>

            <Card title="Plattformen" subtitle="Gesamte Spielzeit" icon="gamepad" tone="platforms">
              <ShareBars
                shares={lifetimeByPlatform(visible)}
                label={(k) => PLATFORM_LABEL[k as PlatformId] ?? k}
                color={(k) => `var(--color-platform-${k})`}
                icon={(k) => PLATFORM_ICON[k as PlatformId] ?? "gamepad"}
              />
            </Card>
          </>
        );
      }}
    </LibraryGate>
  );
}
