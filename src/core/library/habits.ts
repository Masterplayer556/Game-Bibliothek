// Habits over played days: what was played on this day in earlier years.
import type { LocalDate } from "../types";
import type { GameDay } from "./model";
import { topDays, type TopDay } from "./stats";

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
