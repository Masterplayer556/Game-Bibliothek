"use client";

import Link from "next/link";
import { formatHours, formatMinutes } from "@/core/labels";
import type { Library } from "@/core/library";
import type { MonthRecap as Recap } from "@/core/wrapped";
import { formatDay, gameHref, GameCover } from "./game-ui";
import { Card, Notice, RankBadge, StatTile } from "./ui";

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/** «November 2026» */
export function monthName(month: string): string {
  return `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
}

function GameRow({ ids, library }: { ids: readonly string[]; library: Library }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {ids.map((id) => {
        const game = library.byId.get(id);
        if (!game) return null;
        return (
          <li key={id} className="w-14">
            <Link href={gameHref(id)} className="block rounded-control" title={game.title}>
              <GameCover game={game} className="!rounded-md" />
              <span className="sr-only">{game.title}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** «Monatsrückblick»: one month on a few cards. */
export function MonthRecap({ recap, library }: { recap: Recap; library: Library }) {
  const change = recap.previousMonth ? recap.totalMinutes - recap.previousMonth.minutes : null;
  if (recap.totalMinutes === 0) return <Notice>In diesem Monat wurde nichts gespielt.</Notice>;
  return (
    <>
      {recap.running ? <Notice>Der Monat läuft noch: Stand heute.</Notice> : null}
      <section className="grid grid-cols-2 gap-stack sm:grid-cols-4">
        <StatTile
          label="Spielzeit"
          value={formatHours(recap.totalMinutes)}
          hint={recap.estimated ? "teilweise geschätzt" : undefined}
          trend={
            change == null
              ? null
              : change === 0
                ? { direction: "same", amount: "gleich", label: "wie Vormonat" }
                : { direction: change > 0 ? "up" : "down", amount: formatHours(Math.abs(change)), label: "zum Vormonat" }
          }
          icon="clock"
          tone="stats"
        />
        <StatTile label="Spieltage" value={String(recap.playDays)} icon="calendar" tone="chronicle" />
        <StatTile
          label="Längste Serie"
          value={recap.longestStreak ? `${recap.longestStreak.days} ${recap.longestStreak.days === 1 ? "Tag" : "Tage"}` : "–"}
          icon="flame"
          tone="achievements"
        />
        <StatTile label="Erfolge" value={String(recap.achievements.unlocked)} hint="freigeschaltet" icon="trophy" tone="review" />
      </section>

      <Card title="Am meisten gespielt" subtitle={monthName(recap.month)} icon="trophy" tone="achievements">
        <ol className="-mx-1.5 flex flex-col gap-0.5 text-sm">
          {recap.top.map((t, i) => {
            const game = library.byId.get(t.gameId);
            if (!game) return null;
            return (
              <li key={t.gameId}>
                <Link href={gameHref(game.id)} className="group flex items-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-section-soft">
                  <RankBadge place={i + 1} crown />
                  <GameCover game={game} className="w-10 shrink-0 !rounded-md" />
                  <span className="min-w-0 flex-1 truncate font-semibold group-hover:text-section">{game.title}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-muted">
                    {formatMinutes(t.minutes)}
                    {t.estimated ? "*" : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </Card>

      {recap.bestDay ? (
        <Card title="Bester Tag" subtitle={formatDay(recap.bestDay.date)} icon="crown" tone="chronicle">
          <p className="text-sm">
            <span className="num text-2xl">{formatHours(recap.bestDay.minutes)}</span>
            {recap.bestDay.estimated ? " (teilweise geschätzt)" : ""}
          </p>
          <GameRow ids={recap.bestDay.gameIds.slice(0, 6)} library={library} />
        </Card>
      ) : null}

      {recap.newGames.length > 0 || recap.finished.length > 0 ? (
        <Card title="Neu und geschafft" icon="flag" tone="add">
          {recap.newGames.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">Zum ersten Mal gespielt: {recap.newGames.length}</p>
              <GameRow ids={recap.newGames.slice(0, 12)} library={library} />
            </div>
          ) : null}
          {recap.finished.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-semibold">Durchgespielt: {recap.finished.length}</p>
              <GameRow ids={recap.finished} library={library} />
            </div>
          ) : null}
        </Card>
      ) : null}

      {recap.journalEntries > 0 ? (
        <Notice>
          {recap.journalEntries === 1 ? "1 Tagebuch-Eintrag" : `${recap.journalEntries} Tagebuch-Einträge`} in diesem Monat – nachzulesen in der{" "}
          <Link className="link" href="/chronik/">Chronik</Link>.
        </Notice>
      ) : null}
    </>
  );
}
