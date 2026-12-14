// My own entries for a game (status, rating, «Durchgespielt am», note …) when two games become one.
// Pure; used by the app («Hierher holen») and by the sync (IGDB merge). Tested in library-data.test.ts.
import type { UserDataRow } from "./library/rows";

export type UserDataFields = Omit<UserDataRow, "game_id">;

/** The target's entries win, gaps are filled from the source, two different notes are kept both. */
export function mergeUserData(target: UserDataFields | UserDataRow, source: UserDataFields | UserDataRow): UserDataFields {
  const note =
    target.note && source.note && target.note.trim() !== source.note.trim()
      ? `${target.note.trim()}\n\n${source.note.trim()}`
      : (target.note ?? source.note);
  return {
    status: target.status ?? source.status,
    favorite: target.favorite || source.favorite,
    note,
    hide_from_pile: target.hide_from_pile || source.hide_from_pile,
    hidden: target.hidden && source.hidden,
    rating: target.rating ?? source.rating,
    completed_on: target.completed_on ?? source.completed_on,
    price_chf: target.price_chf ?? source.price_chf ?? null,
    acquired_via: target.acquired_via ?? source.acquired_via ?? null,
  };
}

export const USER_DATA_COLUMNS = "game_id, status, favorite, note, hide_from_pile, hidden, rating, completed_on, price_chf, acquired_via";
