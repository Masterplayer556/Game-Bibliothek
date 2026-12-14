// «Kaufpreis» and «CHF pro Stunde»: what a game cost and what an hour of it cost.
import type { AcquiredVia } from "./library/rows";

export const ACQUIRED_LABEL: Record<AcquiredVia, string> = {
  bought: "Gekauft",
  gift: "Geschenkt",
  subscription: "Im Abo (PS Plus, Game Pass …)",
  free: "Gratis",
};

/**
 * A price as typed: «59.90», «59,90», «CHF 59.–», «Fr. 20». undefined = not a price; null = empty
 * (no price). Rounded to the rappen.
 */
export function parsePrice(text: string): number | null | undefined {
  const cleaned = text
    .trim()
    .replace(/^(chf|fr\.?|sfr\.?)\s*/i, "")
    .replace(/[.,]–$/, "")
    .replace(/['’\s]/g, "")
    .replace(",", ".");
  if (cleaned === "") return null;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100) / 100;
}

const CHF = new Intl.NumberFormat("de-CH", { style: "currency", currency: "CHF" });
export function formatChf(value: number): string {
  return CHF.format(value);
}

interface Priced {
  priceChf: number | null;
  acquiredVia: AcquiredVia | null;
  totalMinutes: number;
}

/** What I paid: a price counts unless the game was a gift, free or in a subscription. */
export function paidChf(game: Pick<Priced, "priceChf" | "acquiredVia">): number | null {
  if (game.priceChf == null) return null;
  return game.acquiredVia === "gift" || game.acquiredVia === "free" || game.acquiredVia === "subscription" ? 0 : game.priceChf;
}

/** CHF per hour played; null without a price or without playtime. */
export function chfPerHour(game: Priced): number | null {
  const paid = paidChf(game);
  if (paid == null || game.totalMinutes <= 0) return null;
  return paid / (game.totalMinutes / 60);
}

export interface Spending<G> {
  /** Paid for all games with a price. */
  totalChf: number;
  /** Games with a price (also 0 for gifts). */
  pricedGames: number;
  /** All the money divided by all the hours of those games; null without playtime. */
  perHour: number | null;
  /** Bought games with playtime, cheapest hour first. */
  bestValue: { game: G; perHour: number }[];
}

export function spending<G extends Priced & { hidden: boolean }>(games: readonly G[]): Spending<G> {
  let totalChf = 0;
  let minutes = 0;
  let pricedGames = 0;
  const value: { game: G; perHour: number }[] = [];
  for (const game of games) {
    const paid = paidChf(game);
    if (game.hidden || paid == null) continue;
    pricedGames++;
    totalChf += paid;
    minutes += game.totalMinutes;
    const perHour = chfPerHour(game);
    if (perHour != null && paid > 0) value.push({ game, perHour });
  }
  value.sort((a, b) => a.perHour - b.perHour);
  return { totalChf: Math.round(totalChf * 100) / 100, pricedGames, perHour: minutes > 0 ? totalChf / (minutes / 60) : null, bestValue: value };
}
