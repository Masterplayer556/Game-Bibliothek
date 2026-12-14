"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDay, formatPercent, gameHref, GameCover } from "@/components/game-ui";
import { Icon } from "@/components/Icon";
import { LibraryGate } from "@/components/LibraryGate";
import {
  Button,
  Card,
  fieldClass,
  isRare,
  Medal,
  Notice,
  ProgressRing,
  RankBadge,
  RARE_LIMITS,
  RareBadge,
  rareLimitLabel,
  readRareLimit,
  Segmented,
  SegmentedProgress,
  StatTile,
  type RareLimit,
} from "@/components/ui";
import {
  achievementPlatforms,
  achievementSummary,
  rareUnlocks,
  recentUnlocks,
  shownEntries,
  TROPHY_TIERS,
  trophyCabinet,
  type AchievementFilter,
} from "@/core/achievements";
import { ACHIEVEMENT_PLATFORM_LABEL, PLATFORM_LABEL } from "@/core/labels";
import { errorMessage } from "@/lib/errors";
import { saveSettings } from "@/lib/library-data";
import { getSupabase } from "@/lib/supabase";

/** Games in the progress list before «Alle zeigen». */
const GAMES_SHOWN = 12;

export default function AchievementsPage() {
  const [filter, setFilter] = useState<AchievementFilter>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allRare, setAllRare] = useState(false);
  const [allGames, setAllGames] = useState(false);

  return (
    <LibraryGate>
      {({ library, raw, reload, userId }) => {
        const platforms = achievementPlatforms(library.games);
        // A platform that disappeared (e.g. after a merge) falls back to «all».
        const active: AchievementFilter = filter === "all" || platforms.includes(filter) ? filter : "all";
        const { rows, unlocked, total, games } = achievementSummary(library.games, active, raw.achievements);
        const nintendoOnly = library.games.filter((g) => !g.hidden && g.platforms.every((p) => p === "nintendo")).length;
        const shown = shownEntries(rows, active);
        const recent = recentUnlocks(raw.achievements, shown, 8);
        const rareLimit = readRareLimit(raw.settings);
        const cabinet = trophyCabinet(raw.achievements, shown);
        // Rare ones I have, rarest first. In «Zusammen» the same achievement on PC and PlayStation
        // appears once, with the lower share.
        const rare = rareUnlocks(raw.achievements, shown, (p) => isRare(p, rareLimit));
        const rareUnlocked = rare.length;
        const rareShown = allRare ? rare : rare.slice(0, 10);
        const saveRareLimit = async (next: RareLimit) => {
          setBusy(true);
          setError(null);
          try {
            await saveSettings(getSupabase(), userId, { ...raw.settings, rareLimit: next });
            await reload(["settings"]);
          } catch (e) {
            setError(errorMessage(e));
          }
          setBusy(false);
        };
        const options = [
          { id: "all" as AchievementFilter, label: "Zusammen" },
          ...platforms.map((p) => ({ id: p as AchievementFilter, label: ACHIEVEMENT_PLATFORM_LABEL[p] ?? PLATFORM_LABEL[p] })),
        ];

        return (
          <>
            {platforms.length > 1 ? (
              <section className="flex flex-col gap-1">
                <Segmented label="Plattform" options={options} value={active} onChange={setFilter} />
                <span className="text-xs text-muted">
                  {active === "all"
                    ? "Gleiche Erfolge auf PC und PlayStation zählen einmal und gelten als geschafft, wenn sie auf einer der beiden freigeschaltet sind."
                    : "Nur diese Plattform: Eine Trophäe schaltet den Steam-Erfolg nicht frei und umgekehrt."}
                </span>
              </section>
            ) : null}

            <Card
              title="Fortschritt pro Spiel"
              subtitle={rows.length > 0 ? `${games} Spiele · ein Abschnitt pro Erfolg` : undefined}
              icon="trophy"
              action={
                total > 0 ? (
                  <span className="num shrink-0 text-right text-xl leading-none">
                    {Math.round((unlocked / total) * 100)}
                    <span className="text-sm text-muted"> %</span>
                  </span>
                ) : null
              }
            >
              {rows.length === 0 ? (
                <Notice>Noch keine Erfolge erfasst. Sie kommen mit dem Sync von Steam und PlayStation.</Notice>
              ) : (
                <>
                  <ul className="-mx-1.5 flex flex-col gap-1">
                    {(allGames ? rows : rows.slice(0, GAMES_SHOWN)).map(({ key, game, platforms: on, unlocked: done, total: of }) => (
                      <li key={key} className="skip-offscreen [--skip-size:4rem]">
                        <Link href={gameHref(game.id)} className="group flex items-center gap-3 rounded-2xl p-1.5 transition-colors hover:bg-section-soft">
                          <GameCover game={game} className="w-12 shrink-0 !rounded-lg" />
                          <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-semibold group-hover:text-section">{game.title}</span>
                              <span className="num shrink-0 text-base leading-none">
                                {done}
                                <span className="text-xs text-muted"> / {of}</span>
                              </span>
                            </span>
                            <SegmentedProgress value={done} max={of} label={`Erfolge ${game.title}`} />
                            <span className="flex justify-between gap-2 text-[11px] text-muted">
                              <span className="truncate">{on.map((p) => ACHIEVEMENT_PLATFORM_LABEL[p] ?? PLATFORM_LABEL[p]).join(" + ")}</span>
                              <span className={`shrink-0 font-semibold ${done >= of ? "text-platinum-ink" : ""}`}>
                                {done >= of ? "Komplett" : `${Math.floor((done / of) * 100)} % · ${of - done} offen`}
                              </span>
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {rows.length > GAMES_SHOWN ? (
                    <div>
                      <Button onClick={() => setAllGames((v) => !v)}>{allGames ? "Weniger zeigen" : `Alle ${rows.length} Spiele zeigen`}</Button>
                    </div>
                  ) : null}
                </>
              )}
            </Card>

            <section className="grid grid-cols-2 gap-stack sm:grid-cols-4">
              <div className="card card-glow col-span-2 flex items-center gap-4 rounded-tile p-4">
                <ProgressRing value={unlocked} max={total} label="Erfolge freigeschaltet" />
                <div className="min-w-0">
                  <div className="eyebrow">Freigeschaltet</div>
                  <div className="num whitespace-nowrap text-4xl leading-tight">
                    {unlocked}
                    <span className="text-xl text-muted"> / {total}</span>
                  </div>
                </div>
              </div>
              <StatTile label="Spiele" value={String(games)} icon="gamepad" hint="mit Erfolgen" tone="stats" />
              <a href="#selten" className="lift rounded-tile">
                <StatTile label="Seltene" value={String(rareUnlocked)} icon="star" hint="Liste ansehen ↓" tone="review" />
              </a>
            </section>
            {cabinet ? (
              <Card
                title="Trophäenschrank"
                subtitle="PlayStation-Trophäen nach Stufe"
                icon="medal"
                tone="achievements"
                action={
                  <span className="num shrink-0 text-right text-xl leading-none" title="Punkte, die PlayStation für die Trophäenstufe zählt">
                    {cabinet.points.toLocaleString("de-CH")}
                    <span className="text-sm text-muted"> Pkt.</span>
                  </span>
                }
              >
                <ul className="grid grid-cols-4 gap-2 text-center">
                  {TROPHY_TIERS.map((tier) => (
                    <li key={tier} className="flex flex-col items-center gap-1 rounded-2xl bg-section-soft px-1 py-2.5">
                      <span className="scale-150">
                        <Medal tier={tier} />
                      </span>
                      <span className="num mt-1 text-2xl leading-none">{cabinet.tiers[tier].unlocked}</span>
                      <span className="text-[11px] text-muted">von {cabinet.tiers[tier].total}</span>
                    </li>
                  ))}
                </ul>
                {cabinet.platinums.length > 0 ? (
                  <>
                    <p className="text-sm font-semibold">Platin-Regal</p>
                    <ul className="-mx-card flex snap-x gap-3 overflow-x-auto px-card pb-1 sm:-mx-5 sm:px-5" style={{ scrollbarWidth: "none" }}>
                      {cabinet.platinums.map(({ game, unlockedAt }) => (
                        <li key={game.id} className="w-[5.5rem] shrink-0 snap-start">
                          <Link href={gameHref(game.id)} className="group flex flex-col gap-1 rounded-control">
                            <GameCover game={game} className="tilt !rounded-lg" />
                            <span className="line-clamp-2 text-xs font-semibold leading-tight group-hover:text-section">{game.title}</span>
                            <span className="text-[11px] text-muted">{formatDay(unlockedAt)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <Notice>Noch keine Platin-Trophäe.</Notice>
                )}
              </Card>
            ) : null}
            {nintendoOnly > 0 && active === "all" ? (
              <Notice>
                {nintendoOnly === 1 ? "1 Nintendo-Spiel ist" : `${nintendoOnly} Nintendo-Spiele sind`} nicht aufgeführt: Nintendo hat keine Erfolge.
              </Notice>
            ) : null}

            <section className="flex flex-col gap-1">
              <label className="flex flex-wrap items-center gap-2 text-sm">
                Als «Selten» gilt ein Erfolg, den
                <select
                  className={fieldClass}
                  value={rareLimit}
                  disabled={busy}
                  onChange={(e) => saveRareLimit(e.target.value as RareLimit)}
                >
                  {RARE_LIMITS.map((l) => (
                    <option key={l} value={l}>{rareLimitLabel(l)}</option>
                  ))}
                </select>
                der Spieler haben.
              </label>
              {error ? <Notice tone="danger">{error}</Notice> : null}
            </section>

            <section id="selten" className="scroll-mt-20">
              <Card title="Deine seltensten Erfolge" icon="star" tone="review">
                {rare.length === 0 ? (
                  <Notice>Noch kein Erfolg, den {rareLimitLabel(rareLimit)} der Spieler haben. Die Grenze stellst du oben ein.</Notice>
                ) : (
                  <>
                    <p className="text-sm text-muted">
                      {rare.length} Erfolge, die {rareLimitLabel(rareLimit)} der Spieler haben, der seltenste zuerst.
                    </p>
                    <ol className="flex flex-col gap-1">
                      {rareShown.map((a, i) => {
                        const row = shown.get(a.platform_game_id)!;
                        const percent = a.rarity_percent ?? 0;
                        return (
                          <li key={`${a.platform_game_id}-${a.external_id}`} className="flex items-center gap-3 rounded-2xl p-1.5 hover:bg-section-soft">
                            <RankBadge place={i + 1} className="!h-7 !w-7 !text-sm" />
                            {a.icon_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={a.icon_url} alt="" loading="lazy" decoding="async" className="h-11 w-11 shrink-0 rounded-xl shadow-[var(--shadow-cover)]" />
                            ) : (
                              <span className="icon-tile h-11 w-11 rounded-xl">
                                <Icon name="trophy" className="h-6 w-6" />
                              </span>
                            )}
                            <Link href={gameHref(row.game.id)} className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-sm font-medium">
                                <Medal tier={a.tier} />
                                <span className="truncate">{a.name}</span>
                              </span>
                              <span className="block truncate text-xs text-muted">
                                {row.game.title} · {ACHIEVEMENT_PLATFORM_LABEL[row.platform] ?? PLATFORM_LABEL[row.platform]}
                                {a.unlocked_at ? ` · ${formatDay(a.unlocked_at)}` : ""}
                              </span>
                            </Link>
                            <span className="flex shrink-0 flex-col items-end">
                              <span className="num text-xl leading-none text-section">{formatPercent(percent)} %</span>
                              <span className="text-[10px] text-muted">der Spieler</span>
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                    {rare.length > 10 ? (
                      <div>
                        <Button onClick={() => setAllRare((v) => !v)}>{allRare ? "Weniger zeigen" : `Alle ${rare.length} zeigen`}</Button>
                      </div>
                    ) : null}
                  </>
                )}
              </Card>
            </section>

            {recent.length > 0 ? (
              <Card title="Zuletzt freigeschaltet" icon="medal" tone="chronicle">
                <ul className="flex flex-col gap-2 text-sm">
                  {recent.map((a) => {
                    const row = shown.get(a.platform_game_id)!;
                    return (
                      <li key={`${a.platform_game_id}-${a.external_id}`} className="flex justify-between gap-2">
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <Medal tier={a.tier} />
                            <span className="truncate">{a.name}</span>
                            <RareBadge percent={a.rarity_percent} limit={rareLimit} />
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {row.game.title}
                            {active === "all" ? ` · ${ACHIEVEMENT_PLATFORM_LABEL[row.platform] ?? PLATFORM_LABEL[row.platform]}` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">{formatDay(a.unlocked_at)}</span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ) : null}

          </>
        );
      }}
    </LibraryGate>
  );
}
