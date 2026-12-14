"use client";

import { useState } from "react";
import { STATUS_LABEL } from "@/core/labels";
import type { LibraryGame } from "@/core/library";
import { formatRating, nextRating, RATING_MAX, statusChange } from "@/core/my-data";
import { toLocalDate } from "@/core/time";
import { GAME_STATUSES, type GameStatus } from "@/core/types";
import { saveUserData, type UserDataPatch } from "@/lib/library-data";
import { getSupabase } from "@/lib/supabase";
import { Icon } from "../Icon";
import { Button, Card, fieldClass, Notice } from "../ui";
import { useAction } from "./use-action";

export function MyData({ game, userId, reload }: { game: LibraryGame; userId: string; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction(reload);
  const [note, setNote] = useState(game.note);
  // Saved values that changed (after saving, or from another device): take them over – but never over
  // a draft that is still being typed. (The card used to be rebuilt instead, which threw the draft away
  // whenever the status or the day changed.)
  const [savedNote, setSavedNote] = useState(game.note);
  if (savedNote !== game.note) {
    setSavedNote(game.note);
    if (note === savedNote) setNote(game.note);
  }
  const current = {
    status: game.status,
    favorite: game.favorite,
    note: game.note || null,
    hide_from_pile: game.hideFromPile,
    hidden: game.hidden,
    rating: game.rating,
    completed_on: game.completedOn,
  };
  const save = (patch: UserDataPatch) => run(() => saveUserData(getSupabase(), userId, game.id, current, patch));
  const today = toLocalDate(new Date());
  // The day is saved when the field is left: typing a date must not save half of it.
  const [completedOn, setCompletedOn] = useState(game.completedOn ?? "");
  const [savedCompletedOn, setSavedCompletedOn] = useState(game.completedOn ?? "");
  if (savedCompletedOn !== (game.completedOn ?? "")) {
    setSavedCompletedOn(game.completedOn ?? "");
    if (completedOn === savedCompletedOn) setCompletedOn(game.completedOn ?? "");
  }
  const saveCompletedOn = () => {
    if (completedOn !== (game.completedOn ?? "")) void save({ completed_on: completedOn || null });
  };

  return (
    <Card title="Meine Angaben" icon="pencil" tone="review">
      <div className="grid grid-cols-1 gap-stack sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Status
          <select
            className={fieldClass}
            value={game.status ?? ""}
            disabled={busy}
            onChange={(e) => save(statusChange((e.target.value || null) as GameStatus | null))}
          >
            <option value="">Kein Status</option>
            {GAME_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-col justify-end gap-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={game.favorite} disabled={busy} onChange={(e) => save({ favorite: e.target.checked })} />
            Favorit
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={game.hidden} disabled={busy} onChange={(e) => save({ hidden: e.target.checked })} />
            Kein Spiel (App): zählt nicht als Spielzeit, erscheint separat unter Statistiken
          </label>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-stack sm:grid-cols-2">
        <div className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
          <span id={`rating-${game.id}`}>Bewertung</span>
          <div role="group" aria-labelledby={`rating-${game.id}`} className="flex flex-wrap items-center gap-0.5">
            {Array.from({ length: RATING_MAX }, (_, i) => i + 1).map((n) => {
              const on = game.rating != null && n <= game.rating;
              return (
                <button
                  key={n}
                  type="button"
                  disabled={busy}
                  aria-pressed={game.rating === n}
                  aria-label={`${n} von ${RATING_MAX}${game.rating === n ? " (nochmals tippen entfernt die Bewertung)" : ""}`}
                  onClick={() => save({ rating: nextRating(game.rating, n) })}
                  className={`grid h-8 w-8 place-items-center rounded-full transition-colors ${on ? "text-highlight" : "text-muted opacity-50 hover:opacity-100"}`}
                >
                  <Icon name="star" className="h-5 w-5" />
                </button>
              );
            })}
            {game.rating == null ? (
              <span className="ml-1 text-xs font-normal text-muted">noch keine</span>
            ) : (
              <span className="num ml-1.5 text-base font-semibold">{formatRating(game.rating)}</span>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-1 text-sm font-medium">
          <label htmlFor={`completed-${game.id}`}>Durchgespielt am</label>
          <div className="flex items-center gap-2">
            <input
              id={`completed-${game.id}`}
              type="date"
              className={`${fieldClass} min-w-0 flex-1`}
              value={completedOn}
              max={today}
              disabled={busy}
              onChange={(e) => setCompletedOn(e.target.value)}
              onBlur={saveCompletedOn}
            />
            {completedOn ? (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCompletedOn("");
                  void save({ completed_on: null });
                }}
              >
                Kein Datum
              </Button>
            ) : (
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCompletedOn(today);
                  void save({ completed_on: today });
                }}
              >
                Heute
              </Button>
            )}
          </div>
          <span className="text-xs font-normal text-muted">Freiwillig – leer lassen, wenn du es nicht mehr weisst.</span>
        </div>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Notiz
        <textarea className={`${fieldClass} min-h-20`} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div>
        <Button disabled={busy || note === game.note} onClick={() => save({ note: note.trim() || null })}>
          Notiz speichern
        </Button>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </Card>
  );
}
