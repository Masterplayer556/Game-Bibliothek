// Habits over played days: what was played on this day in earlier years, which weekdays are
// gaming days, and how many days in a row were played.
import { addDays, diffDays } from "../time";
import type { LocalDate } from "../types";
import type { GameDay } from "./model";
import { inRange, topDays, type Range, type TopDay } from "./stats";

/** One earlier year on today's calendar day, with the games played then (longest first). */
export interface OnThisDay extends TopDay {
  yearsAgo: number;
}

/**
 * «Heute vor X Jahren»: the same calendar day in every earlier year that has playtime, the
 * most recent year first. On 29 February only leap years match; a leap day is never shown on
 * 28 February.
 */
export function onThisDay(days: readonly GameDay[], today: LocalDate): OnThisDay[] {
  const monthDay = today.slice(4);
  const year = Number(today.slice(0, 4));
  const earlier = days.filter((d) => d.date.slice(4) === monthDay && d.date < today);
  if (earlier.length === 0) return [];
  const dates = new Set(earlier.map((d) => d.date));
  return topDays(earlier, { from: "0000-01-01", to: today }, dates.size)
    .map((day) => ({ ...day, yearsAgo: year - Number(day.date.slice(0, 4)) }))
    .sort((a, b) => a.yearsAgo - b.yearsAgo);
}

/** Monday first. */
export const WEEKDAY_NAMES = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] as const;

export interface WeekdayShare {
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
  minutes: number;
  /** Days of this weekday with any playtime. */
  playedDays: number;
  /** Average over the days of this weekday that were played. */
  averageMinutes: number;
}

/** Monday = 0 … Sunday = 6 */
export function weekdayOf(date: LocalDate): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Playtime per weekday in a range, Monday first. */
export function weekdayProfile(days: readonly GameDay[], range: Range): WeekdayShare[] {
  const minutes = Array.from({ length: 7 }, () => 0);
  const played = Array.from({ length: 7 }, () => new Set<LocalDate>());
  for (const d of days) {
    if (d.minutes <= 0 || !inRange(d.date, range)) continue;
    const w = weekdayOf(d.date);
    minutes[w]! += d.minutes;
    played[w]!.add(d.date);
  }
  return minutes.map((m, weekday) => ({
    weekday,
    minutes: m,
    playedDays: played[weekday]!.size,
    averageMinutes: played[weekday]!.size > 0 ? Math.round(m / played[weekday]!.size) : 0,
  }));
}

export interface Streaks {
  /**
   * Days in a row up to today. A day not played yet today does not break it: then it counts up
   * to yesterday.
   */
  current: number;
  /** The first day of the current streak; null without one. */
  currentSince: LocalDate | null;
  longest: number;
  /** The last day of the longest streak (the most recent one if several are as long). */
  longestEnd: LocalDate | null;
}

export function streaks(days: readonly GameDay[], today: LocalDate): Streaks {
  const played = [...new Set(days.filter((d) => d.minutes > 0 && d.date <= today).map((d) => d.date))].sort();
  let longest = 0;
  let longestEnd: LocalDate | null = null;
  let run = 0;
  for (let i = 0; i < played.length; i++) {
    run = i > 0 && diffDays(played[i - 1]!, played[i]!) === 1 ? run + 1 : 1;
    if (run >= longest) {
      longest = run;
      longestEnd = played[i]!;
    }
  }
  const last = played.at(-1);
  const alive = last !== undefined && (last === today || last === addDays(today, -1));
  return {
    current: alive ? run : 0,
    currentSince: alive ? addDays(last, -(run - 1)) : null,
    longest,
    longestEnd,
  };
}
