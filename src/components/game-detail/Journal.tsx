"use client";

import { useState } from "react";
import type { LibraryGame, RawData } from "@/core/library";
import { toLocalDate } from "@/core/time";
import { addJournalEntry, deleteJournalEntry } from "@/lib/library-data";
import { getSupabase } from "@/lib/supabase";
import { formatDay } from "../game-ui";
import { Button, Card, fieldClass, Notice } from "../ui";
import { useAction } from "./use-action";

const MAX_LENGTH = 2000;

/** «Spieltagebuch»: short dated notes for one game; they also appear in the Chronik. */
export function Journal({ game, raw, userId, reload }: { game: LibraryGame; raw: RawData; userId: string; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction(reload);
  const today = toLocalDate(new Date());
  const [date, setDate] = useState(today);
  const [text, setText] = useState("");
  const entries = (raw.journal ?? [])
    .filter((j) => j.game_id === game.id)
    .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || a.id.localeCompare(b.id));

  const add = () =>
    run(async () => {
      await addJournalEntry(getSupabase(), userId, game.id, date || today, text);
      setText("");
    });

  return (
    <Card title="Tagebuch" subtitle="Was war heute los? Erscheint auch in der Chronik." icon="pencil" tone="chronicle">
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void add();
        }}
      >
        <textarea
          className={`${fieldClass} min-h-20`}
          aria-label={`Neuer Tagebuch-Eintrag zu ${game.title}`}
          placeholder="z. B. Endlich den ersten Boss besiegt"
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Tag des Eintrags"
            className={`${fieldClass} min-w-0`}
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
          />
          <Button type="submit" disabled={busy || !text.trim()}>
            Eintragen
          </Button>
        </div>
      </form>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {entries.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {entries.map((entry) => (
            <li key={entry.id} className="flex items-start gap-3 rounded-2xl bg-section-soft p-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-muted">{formatDay(entry.entry_date)}</span>
                <span className="block whitespace-pre-line wrap-anywhere">{entry.body}</span>
              </span>
              <button
                type="button"
                className="shrink-0 rounded-full px-2 py-1 text-xs font-semibold text-muted hover:text-danger"
                disabled={busy}
                aria-label={`Eintrag vom ${formatDay(entry.entry_date)} löschen`}
                onClick={() => {
                  if (window.confirm("Diesen Eintrag löschen?")) void run(() => deleteJournalEntry(getSupabase(), entry.id));
                }}
              >
                Löschen
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </Card>
  );
}
