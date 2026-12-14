"use client";

import Link from "next/link";
import { DEVICE_LABEL, formatHours, formatMinutes, PLATFORM_LABEL, STATUS_LABEL } from "@/core/labels";
import { deviceTotals } from "@/core/library";
import { formatRating } from "@/core/my-data";
import { toLocalDate } from "@/core/time";
import type { DeviceKind, PlatformId } from "@/core/types";
import { ShareBars } from "./charts";
import { PlaytimeHistory } from "./PlaytimeHistory";
import { CoverBackdrop, DEVICE_ICON, formatDay, GameCover, PLATFORM_ICON, PlatformBadge, shelfMark, STATUS_LOOK } from "./game-ui";
import { LibraryGate } from "./LibraryGate";
import { Card, Notice } from "./ui";
import { Achievements } from "./game-detail/Achievements";
import { Entries } from "./game-detail/Entries";
import { IgdbCard } from "./game-detail/IgdbCard";
import { Journal } from "./game-detail/Journal";
import { MyData } from "./game-detail/MyData";
import { TimeToBeat } from "./game-detail/TimeToBeat";

// The game page; each card of «my data», achievements, entries and IGDB has its own file.
export function GameDetail({ id }: { id: string }) {
  return (
    <LibraryGate>
      {({ library, raw, reload, userId }) => {
        const game = library.byId.get(id);
        if (!game) {
          return (
            <Card title="Spiel nicht gefunden" icon="search">
              <Notice>
                Vielleicht wurde es zusammengeführt oder gelöscht.{" "}
                <Link className="link" href="/bibliothek/">Zur Bibliothek</Link>
              </Notice>
            </Card>
          );
        }
        const today = toLocalDate(new Date());
        const gameDays = (game.hidden ? library.appDays : library.days).filter((d) => d.gameId === game.id);
        const totals = deviceTotals(game, game.hidden ? library.appDays : library.days);
        // Days with a date only: time from before the first sync has none.
        const playedDays = new Set(gameDays.map((d) => d.date)).size;
        const perDay = playedDays > 0 ? Math.round(gameDays.reduce((sum, d) => sum + d.minutes, 0) / playedDays) : 0;

        return (
          <>
            <section className="relative overflow-hidden rounded-card bg-[#1a1438] text-white shadow-[0_24px_48px_-24px_rgb(20_10_60/0.7)]">
              <CoverBackdrop game={game} />
              <div className="relative flex gap-4 p-4 sm:gap-6 sm:p-6">
                <GameCover game={game} favorite={game.favorite} className="w-32 shrink-0 self-start shadow-[0_18px_30px_-12px_rgb(0_0_0/0.7)] sm:w-44" eager />
                <div className="flex min-w-0 flex-col gap-2">
                  <span
                    className="self-start rounded-full border border-white/25 bg-white/12 px-2 py-0.5 font-mono text-[10.5px] tracking-wide text-white/85"
                    title="Signatur: Plattform, Erscheinungsjahr, Titel"
                  >
                    <span className="sr-only">Signatur </span>
                    {shelfMark(game)}
                  </span>
                  <h2 className="font-display text-[1.6rem] font-extrabold leading-[1.05] tracking-tight wrap-anywhere sm:text-4xl">
                    {game.favorite ? <span className="sr-only">Favorit: </span> : null}
                    {game.title}
                  </h2>
                  <div className="flex flex-wrap gap-1">
                    {game.platforms.map((p) => <PlatformBadge key={p} platform={p} onDark />)}
                  </div>
                  {game.status ? (
                    <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-bold text-white ${STATUS_LOOK[game.status]}`}>{STATUS_LABEL[game.status]}</span>
                  ) : null}
                  {game.rating != null || game.completedOn ? (
                    <span className="text-sm text-white/85">
                      {game.rating != null ? (
                        <span aria-label={`Bewertung ${formatRating(game.rating)}`}>
                          <span className="text-highlight-fill [text-shadow:0_0_10px_rgb(255_184_31/0.55)]">★</span>{" "}
                          <span className="num font-semibold text-white">{formatRating(game.rating)}</span>
                        </span>
                      ) : null}
                      {game.rating != null && game.completedOn ? " · " : ""}
                      {game.completedOn ? `durchgespielt am ${formatDay(game.completedOn)}` : ""}
                    </span>
                  ) : null}
                </div>
              </div>
              <dl className="stage-facts relative mx-4 mb-4 grid grid-cols-3 gap-x-3 gap-y-4 rounded-[1.25rem] border border-white/15 bg-white/10 p-4 shadow-[inset_0_1px_0_rgb(255_255_255/0.2)] sm:mx-6 sm:mb-6">
                <div>
                  <dt>Spielzeit</dt>
                  <dd className="num text-[1.4rem] leading-none sm:text-2xl" title={formatMinutes(game.totalMinutes)}>
                    {game.totalMinutes >= 60 ? formatHours(game.totalMinutes) : formatMinutes(game.totalMinutes)}
                  </dd>
                </div>
                <div>
                  <dt>Spieltage</dt>
                  <dd className="num text-[1.4rem] leading-none sm:text-2xl">{playedDays > 0 ? playedDays : "–"}</dd>
                </div>
                <div>
                  <dt title="Durchschnitt pro Tag, an dem gespielt wurde">Ø pro Tag</dt>
                  <dd className="num text-[1.4rem] leading-none sm:text-2xl" title={playedDays > 0 ? formatMinutes(perDay) : undefined}>
                    {playedDays > 0 ? (perDay >= 60 ? formatHours(perDay) : formatMinutes(perDay)) : "–"}
                  </dd>
                </div>
                <div>
                  <dt>Erstmals</dt>
                  <dd className="text-sm font-semibold">{formatDay(game.firstPlayedAt)}</dd>
                </div>
                <div>
                  <dt>Zuletzt</dt>
                  <dd className="text-sm font-semibold">{formatDay(game.lastPlayedAt)}</dd>
                </div>
                {game.achievements ? (
                  <div>
                    <dt>Erfolge</dt>
                    <dd className="num text-[1.4rem] leading-none sm:text-2xl">
                      {game.achievements.unlocked}
                      <span className="text-sm text-white/70"> / {game.achievements.total}</span>
                    </dd>
                    <dd aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20">
                      <span
                        className={`block h-full rounded-full bg-linear-to-r ${
                          game.achievements.unlocked >= game.achievements.total ? "from-platinum-1 via-platinum-2 to-platinum-3" : "from-white to-highlight-fill"
                        }`}
                        style={{ width: `${(game.achievements.unlocked / Math.max(1, game.achievements.total)) * 100}%` }}
                      />
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>

            <Card title="Spielzeit nach Gerät" subtitle="Plattform und Konsole" icon="gamepad" tone="stats">
              {totals.length === 0 ? (
                <Notice>Noch keine Spielzeit erfasst.</Notice>
              ) : (
                <ShareBars
                  shares={totals.map((t) => ({ key: `${t.platform}|${t.deviceKind ?? ""}`, minutes: t.minutes }))}
                  label={(k) => {
                    const [platform, device] = k.split("|") as [PlatformId, DeviceKind | ""];
                    return device ? DEVICE_LABEL[device] : PLATFORM_LABEL[platform];
                  }}
                  color={(k) => {
                    const [platform, device] = k.split("|");
                    return device ? `var(--color-device-${device})` : `var(--color-platform-${platform})`;
                  }}
                  icon={(k) => {
                    const [platform, device] = k.split("|") as [PlatformId, DeviceKind | ""];
                    return device ? DEVICE_ICON[device] : PLATFORM_ICON[platform];
                  }}
                />
              )}
            </Card>

            <TimeToBeat game={game} />

            <Card title="Verlauf" icon="stats">
              {gameDays.length === 0 ? (
                <Notice>Noch kein Verlauf: Er beginnt mit dem ersten Sync nach dem Spielen.</Notice>
              ) : (
                <PlaytimeHistory key={game.id} days={gameDays} today={today} title={`Spielzeit von ${game.title}`} />
              )}
            </Card>

            <MyData key={game.id} game={game} userId={userId} reload={() => reload(["userData"])} />
            <Journal key={`journal-${game.id}`} game={game} raw={raw} userId={userId} reload={() => reload(["journal"])} />
            <Achievements game={game} raw={raw} />
            <Entries game={game} games={library.games} userId={userId} reload={() => reload(["games", "platformGames", "snapshots", "userData", "journal"])} />
            <IgdbCard game={game} reload={() => reload(["games", "platformGames", "userData", "journal"])} />
          </>
        );
      }}
    </LibraryGate>
  );
}
